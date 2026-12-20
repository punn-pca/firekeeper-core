import { Hono, type MiddlewareHandler } from 'hono';
import { PLAN_DEFINITIONS, type PlanId } from '../../src/config/plans';
import { bytesToHex, constantTimeEquals } from '../lib/crypto';
import { findUserById, isoNow } from '../lib/db';
import { requireAuth } from '../middleware/auth';
import type { WorkerAppEnv, WorkerEnv } from '../types';

const STRIPE_API_BASE = 'https://api.stripe.com/v1';
const WEBHOOK_TOLERANCE_SECONDS = 300;

function getPriceMap(env: WorkerEnv): Record<string, string | undefined> {
  return {
    byok: env.STRIPE_PRICE_BYOK,
    professional: env.STRIPE_PRICE_PROFESSIONAL,
    team: env.STRIPE_PRICE_TEAM,
    business: env.STRIPE_PRICE_BUSINESS,
  };
}

function resolveAppOrigin(env: WorkerEnv, requestUrl: string): string {
  const configured = env.APP_ORIGIN?.trim().replace(/\/$/, '');
  if (configured && configured.startsWith('https://')) return configured;
  return new URL(requestUrl).origin;
}

async function stripeFormPost(secretKey: string, path: string, params: Record<string, string>): Promise<any> {
  const res = await fetch(`${STRIPE_API_BASE}${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${secretKey}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams(params),
  });
  const data = (await res.json().catch(() => ({}))) as any;
  if (!res.ok) {
    throw new Error(data?.error?.message || `Stripe error (${res.status})`);
  }
  return data;
}

async function stripeGet(secretKey: string, path: string): Promise<any> {
  const res = await fetch(`${STRIPE_API_BASE}${path}`, {
    headers: { Authorization: `Bearer ${secretKey}` },
  });
  const data = (await res.json().catch(() => ({}))) as any;
  if (!res.ok) {
    throw new Error(data?.error?.message || `Stripe error (${res.status})`);
  }
  return data;
}

function stripeObjectId(value: unknown): string | undefined {
  const id = typeof value === 'string'
    ? value
    : value && typeof value === 'object' && 'id' in value ? value.id : undefined;
  return typeof id === 'string' && id ? id : undefined;
}

async function hasLatestSubscriptionPaymentFailure(
  secretKey: string,
  subscription: { id: string; customer: unknown; latest_invoice?: unknown },
): Promise<boolean> {
  if (subscription.latest_invoice == null) return false;
  const invoiceId = stripeObjectId(subscription.latest_invoice);
  if (!invoiceId) throw new Error('Invalid latest invoice reference');

  // The signed event is a trigger, not the current invoice state.
  const invoice = await stripeGet(secretKey, `/invoices/${encodeURIComponent(invoiceId)}`);
  const invoiceSubscription = stripeObjectId(invoice.subscription)
    ?? stripeObjectId(invoice.parent?.subscription_details?.subscription);
  const customerId = stripeObjectId(subscription.customer);
  if (invoice.id !== invoiceId || (invoiceSubscription && invoiceSubscription !== subscription.id) ||
      (invoice.customer != null && stripeObjectId(invoice.customer) !== customerId) ||
      !['draft', 'open', 'paid', 'uncollectible', 'void'].includes(invoice.status)) {
    throw new Error('Invalid latest invoice for subscription');
  }

  if (invoice.status === 'open' && (typeof invoice.attempted !== 'boolean' ||
      !Number.isSafeInteger(invoice.amount_due) || invoice.amount_due < 0)) {
    throw new Error('Incomplete latest invoice payment state');
  }
  return invoice.status === 'uncollectible' ||
    (invoice.status === 'open' && invoice.attempted && invoice.amount_due > 0);
}

function getStripeKeyLiveMode(secretKey: string): boolean | null {
  if (secretKey.startsWith('sk_live_') || secretKey.startsWith('rk_live_')) return true;
  if (secretKey.startsWith('sk_test_') || secretKey.startsWith('rk_test_')) return false;
  return null;
}

function isStagingBilling(env: WorkerEnv): boolean {
  return env.DEPLOYMENT_ENV?.trim() === 'staging';
}

const requireStagingTestStripe: MiddlewareHandler<WorkerAppEnv> = async (c, next) => {
  if (isStagingBilling(c.env) &&
      getStripeKeyLiveMode(c.env.STRIPE_SECRET_KEY?.trim() ?? '') !== false) {
    return c.json({ error: 'STRIPE_TEST_MODE_REQUIRED' }, 503);
  }
  await next();
};

async function isValidMonthlyPrice(
  secretKey: string,
  priceId: string,
  planId: Exclude<PlanId, 'free' | 'enterprise'>,
): Promise<boolean> {
  const expectedMonthlyThb = PLAN_DEFINITIONS[planId].monthlyPriceThb;
  const expectedLiveMode = getStripeKeyLiveMode(secretKey);
  if (expectedMonthlyThb === null || expectedLiveMode === null) return false;

  const price = await stripeGet(secretKey, `/prices/${encodeURIComponent(priceId)}`);
  return (
    price.id === priceId &&
    price.active === true &&
    price.livemode === expectedLiveMode &&
    price.type === 'recurring' &&
    price.currency === 'thb' &&
    price.recurring?.interval === 'month' &&
    (price.recurring?.interval_count ?? 1) === 1 &&
    Number(price.unit_amount) === expectedMonthlyThb * 100
  );
}

async function verifyStripeWebhookSignature(
  rawBody: string,
  signatureHeader: string,
  webhookSecret: string,
): Promise<boolean> {
  const parts = signatureHeader.split(',').map((p) => p.trim());
  const timestampPart = parts.find((p) => p.startsWith('t='));
  const signatures = parts.filter((p) => p.startsWith('v1=')).map((p) => p.slice(3));

  if (!timestampPart || signatures.length === 0) return false;
  const timestamp = Number(timestampPart.slice(2));
  if (!Number.isFinite(timestamp)) return false;

  const ageSeconds = Math.abs(Math.floor(Date.now() / 1000) - timestamp);
  if (ageSeconds > WEBHOOK_TOLERANCE_SECONDS) return false;

  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(webhookSecret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signed = await crypto.subtle.sign('HMAC', key, encoder.encode(`${timestamp}.${rawBody}`));
  const expectedHex = bytesToHex(new Uint8Array(signed));

  for (const sig of signatures) {
    if (await constantTimeEquals(sig, expectedHex)) {
      return true;
    }
  }
  return false;
}

const HANDLED_BILLING_EVENTS = new Set([
  'checkout.session.completed',
  'checkout.session.async_payment_succeeded',
  'customer.subscription.updated',
  'customer.subscription.paused',
  'customer.subscription.resumed',
  'customer.subscription.deleted',
  'invoice.paid',
  'invoice.payment_failed',
]);

type BillingEventIdentity = { id: string; type: string; created: number };

function getBillingEventIdentity(event: any): BillingEventIdentity | null {
  if (!event || typeof event.id !== 'string' || !event.id.startsWith('evt_')) return null;
  if (typeof event.type !== 'string' || !HANDLED_BILLING_EVENTS.has(event.type)) return null;
  if (!Number.isInteger(event.created) || event.created <= 0) return null;
  return { id: event.id, type: event.type, created: event.created };
}

async function hasProcessedBillingEvent(db: WorkerEnv['DB'], eventId: string): Promise<boolean> {
  const row = await db.prepare('SELECT event_id FROM stripe_webhook_events WHERE event_id = ? LIMIT 1')
    .bind(eventId)
    .first<{ event_id: string }>();
  return Boolean(row?.event_id);
}

async function recordProcessedBillingEvent(
  db: WorkerEnv['DB'],
  event: BillingEventIdentity,
  processedAt: string,
  userId?: string | null,
): Promise<void> {
  await db.prepare(
    `INSERT OR IGNORE INTO stripe_webhook_events
       (event_id, event_type, event_created_at, user_id, processed_at)
     VALUES (?, ?, ?, ?, ?)`,
  )
    .bind(event.id, event.type, event.created, userId ?? null, processedAt)
    .run();
}

export const billingRoutes = new Hono<WorkerAppEnv>();

billingRoutes.post('/api/billing/create-checkout-session', requireStagingTestStripe, requireAuth, async (c) => {
  const user = c.get('authUser')!;
  if (user.role === 'admin') {
    return c.json({ currentPlan: 'enterprise', isAdmin: true, checkoutRequired: false });
  }

  const body: { planId?: string } = await c.req.json().catch(() => ({}));
  const planId = String(body.planId || '').toLowerCase();
  const prices = getPriceMap(c.env);
  const priceId = prices[planId];
  const secretKey = c.env.STRIPE_SECRET_KEY?.trim();

  if (!secretKey || !priceId) {
    return c.json(
      { error: 'BILLING_NOT_CONFIGURED', message: 'ระบบชำระเงินยังไม่ได้ตั้งค่าแพ็กเกจนี้' },
      503,
    );
  }

  if (!['byok', 'professional', 'team', 'business'].includes(planId)) {
    return c.json({ error: 'INVALID_PLAN' }, 400);
  }

  try {
    const validPrice = await isValidMonthlyPrice(
      secretKey,
      priceId,
      planId as Exclude<PlanId, 'free' | 'enterprise'>,
    );
    if (!validPrice) {
      return c.json(
        { error: 'STRIPE_PRICE_CONFIGURATION_MISMATCH', message: 'ราคา Stripe หรือโหมดบัญชีไม่ตรงกับแพ็กเกจที่กำหนด' },
        503,
      );
    }
  } catch (err) {
    console.error(JSON.stringify({ message: 'stripe price validation failed', error: err instanceof Error ? err.message : String(err) }));
    return c.json({ error: 'STRIPE_PRICE_VALIDATION_FAILED' }, 503);
  }

  const dbUser = await findUserById(c.env.DB, user.userId);
  if (!dbUser) {
    return c.json({ error: 'USER_NOT_FOUND' }, 404);
  }
  if (dbUser.stripe_subscription_id) {
    return c.json(
      { error: 'SUBSCRIPTION_EXISTS', message: 'ใช้ปุ่มจัดการสมาชิกเพื่อเปลี่ยนหรือยกเลิกแพ็กเกจ' },
      409,
    );
  }

  const origin = resolveAppOrigin(c.env, c.req.url);
  const formParams: Record<string, string> = {
    mode: 'subscription',
    'line_items[0][price]': priceId,
    'line_items[0][quantity]': '1',
    success_url: `${origin}/plans?checkout=success`,
    cancel_url: `${origin}/plans?checkout=cancelled`,
    client_reference_id: user.userId,
    'metadata[userId]': user.userId,
    'metadata[planId]': planId,
    'subscription_data[metadata][userId]': user.userId,
    'subscription_data[metadata][planId]': planId,
  };
  if (dbUser.stripe_customer_id?.startsWith('cus_')) {
    formParams.customer = dbUser.stripe_customer_id;
  } else {
    formParams.customer_email = user.email;
  }

  try {
    const session = await stripeFormPost(secretKey, '/checkout/sessions', formParams);
    return c.json({ url: session.url });
  } catch (err) {
    console.error(JSON.stringify({ message: 'stripe checkout error', error: err instanceof Error ? err.message : String(err) }));
    return c.json({ error: 'CHECKOUT_FAILED', message: 'ไม่สามารถสร้างหน้าชำระเงินได้' }, 500);
  }
});

billingRoutes.post('/api/billing/create-portal-session', requireStagingTestStripe, requireAuth, async (c) => {
  const user = c.get('authUser')!;
  const secretKey = c.env.STRIPE_SECRET_KEY?.trim();
  if (!secretKey) {
    return c.json({ error: 'BILLING_NOT_CONFIGURED' }, 503);
  }

  const dbUser = await findUserById(c.env.DB, user.userId);
  if (!dbUser?.stripe_customer_id || !dbUser.stripe_customer_id.startsWith('cus_')) {
    return c.json({ error: 'BILLING_CUSTOMER_NOT_FOUND' }, 404);
  }

  const origin = resolveAppOrigin(c.env, c.req.url);
  try {
    const portal = await stripeFormPost(secretKey, '/billing_portal/sessions', {
      customer: dbUser.stripe_customer_id,
      return_url: `${origin}/plans`,
    });
    return c.json({ url: portal.url });
  } catch (err) {
    console.error(JSON.stringify({ message: 'stripe portal error', error: err instanceof Error ? err.message : String(err) }));
    return c.json({ error: 'BILLING_PORTAL_UNAVAILABLE' }, 503);
  }
});

billingRoutes.post('/api/billing/webhook', requireStagingTestStripe, async (c) => {
  const secretKey = c.env.STRIPE_SECRET_KEY?.trim();
  const webhookSecret = c.env.STRIPE_WEBHOOK_SECRET?.trim();
  const signature = c.req.header('stripe-signature');

  if (!secretKey || !webhookSecret || !signature) {
    return c.text('Webhook is not configured', 400);
  }

  const rawBody = await c.req.text();
  const valid = await verifyStripeWebhookSignature(rawBody, signature, webhookSecret);
  if (!valid) {
    return c.text('Invalid webhook signature', 400);
  }

  let event: any;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return c.text('Invalid webhook payload', 400);
  }

  if (isStagingBilling(c.env) && event?.livemode !== false) {
    return c.text('Staging accepts Stripe sandbox events only', 400);
  }

  if (!HANDLED_BILLING_EVENTS.has(event?.type)) {
    return c.json({ received: true });
  }

  const eventIdentity = getBillingEventIdentity(event);
  if (!eventIdentity) {
    return c.text('Invalid billing event identity', 400);
  }

  const prices = getPriceMap(c.env);
  const now = isoNow();

  try {
    if (await hasProcessedBillingEvent(c.env.DB, eventIdentity.id)) {
      return c.json({ received: true, duplicate: true });
    }

    if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
      const session = event.data?.object || {};
      const userId = session.metadata?.userId || session.client_reference_id;
      const planId = session.metadata?.planId as PlanId | undefined;
      const customerId = typeof session.customer === 'string' ? session.customer : session.customer?.id;
      const subscriptionId = typeof session.subscription === 'string' ? session.subscription : session.subscription?.id;

      if (session.mode !== 'subscription' || session.payment_status !== 'paid' || !userId || !planId || !prices[planId] || !customerId || !subscriptionId || !session.id) {
        return c.text('Invalid checkout session', 400);
      }

      const [sub, lineItems] = await Promise.all([
        stripeGet(secretKey, `/subscriptions/${encodeURIComponent(subscriptionId)}`),
        stripeGet(secretKey, `/checkout/sessions/${encodeURIComponent(session.id)}/line_items?limit=100`),
      ]);
      const items = sub.items?.data;
      const lines = lineItems.data;
      const subCustomer = typeof sub.customer === 'string' ? sub.customer : sub.customer?.id;
      if (sub.id !== subscriptionId || subCustomer !== customerId ||
          sub.metadata?.userId !== userId || sub.metadata?.planId !== planId ||
          items?.length !== 1 || sub.items?.has_more || items[0].quantity !== 1 || items[0].price?.id !== prices[planId] ||
          lines?.length !== 1 || lineItems.has_more || lines[0].quantity !== 1 || lines[0].price?.id !== prices[planId]) {
        return c.text('Subscription price does not match checkout plan', 400);
      }

      if (sub.status === 'active' || sub.status === 'trialing') {
        await c.env.DB.prepare(
          `UPDATE users
           SET plan_id = ?, stripe_customer_id = ?, stripe_subscription_id = ?,
               billing_event_created_at = ?, billing_event_id = ?, billing_status = ?,
               billing_past_due = 0, billing_cancel_at_period_end = ?, updated_at = ?
           WHERE id = ? AND billing_event_created_at < ?`,
        )
          .bind(
            planId,
            customerId,
            subscriptionId,
            eventIdentity.created,
            eventIdentity.id,
            sub.status,
            sub.cancel_at_period_end ? 1 : 0,
            now,
            userId,
            eventIdentity.created,
          )
          .run();
      }
      await recordProcessedBillingEvent(c.env.DB, eventIdentity, now, userId);
      return c.json({ received: true });
    }

    if (event.type === 'customer.subscription.deleted') {
      const sub = event.data?.object || {};
      const userId = sub.metadata?.userId;
      if (!userId || typeof sub.id !== 'string') return c.text('Missing subscription owner', 400);

      await c.env.DB.prepare(
        `UPDATE users
         SET plan_id = 'free', stripe_subscription_id = NULL,
             billing_event_created_at = ?, billing_event_id = ?, billing_status = 'canceled',
             billing_past_due = 0, billing_cancel_at_period_end = 0, updated_at = ?
         WHERE id = ? AND stripe_subscription_id = ? AND billing_event_created_at < ?`,
      )
        .bind(eventIdentity.created, eventIdentity.id, now, userId, sub.id, eventIdentity.created)
        .run();
      await recordProcessedBillingEvent(c.env.DB, eventIdentity, now, userId);
      return c.json({ received: true });
    }

    const obj = event.data?.object || {};
    const subId = event.type.startsWith('invoice.')
      ? typeof obj.subscription === 'string'
        ? obj.subscription
        : obj.parent?.subscription_details?.subscription
      : obj.id;

    if (!subId) {
      await recordProcessedBillingEvent(c.env.DB, eventIdentity, now);
      return c.json({ received: true });
    }

    if (typeof subId !== 'string') return c.text('Invalid subscription reference', 400);
    const sub = await stripeGet(secretKey, `/subscriptions/${encodeURIComponent(subId)}`);
    const userId = sub.metadata?.userId;
    const customerId = stripeObjectId(sub.customer);
    if (sub.id !== subId || typeof userId !== 'string' || !userId || !customerId) {
      return c.text('Missing subscription owner', 400);
    }

    const items = sub.items?.data;
    const validSingleItem = Array.isArray(items) && items.length === 1 && !sub.items?.has_more && items[0]?.quantity === 1;
    const priceId = validSingleItem ? items[0]?.price?.id : undefined;
    const matchedPlan = Object.entries(prices).find(([, p]) => p && p === priceId)?.[0] as PlanId | undefined;
    const latestPaymentFailed = await hasLatestSubscriptionPaymentFailure(secretKey, sub);
    const isActive = (sub.status === 'active' || sub.status === 'trialing') &&
      Boolean(matchedPlan) && !latestPaymentFailed;
    const isPastDue = latestPaymentFailed || sub.status === 'past_due' || sub.status === 'unpaid';

    await c.env.DB.prepare(
      `UPDATE users
       SET plan_id = ?, billing_event_created_at = ?, billing_event_id = ?,
           billing_status = ?, billing_past_due = ?, billing_cancel_at_period_end = ?, updated_at = ?
       WHERE id = ? AND stripe_subscription_id = ? AND stripe_customer_id = ?
         AND billing_event_created_at < ?`,
    )
      .bind(
        isActive ? matchedPlan : 'free',
        eventIdentity.created,
        eventIdentity.id,
        String(sub.status || 'inactive'),
        isPastDue ? 1 : 0,
        sub.cancel_at_period_end ? 1 : 0,
        now,
        userId,
        sub.id,
        customerId,
        eventIdentity.created,
      )
      .run();

    await recordProcessedBillingEvent(c.env.DB, eventIdentity, now, userId);
    return c.json({ received: true });
  } catch (err) {
    console.error(JSON.stringify({ message: 'stripe webhook error', error: err instanceof Error ? err.message : String(err) }));
    return c.text('Webhook processing failed', 500);
  }
});
