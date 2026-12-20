import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { billingRoutes } from '../worker/routes/billing';

const sqlite = new DatabaseSync(':memory:');
sqlite.exec(readFileSync(new URL('../migrations/0001_init.sql', import.meta.url), 'utf8'));
sqlite.exec(readFileSync(new URL('../migrations/0009_billing_webhook_integrity.sql', import.meta.url), 'utf8'));

const db = {
  prepare(query: string) {
    let values: SQLInputValue[] = [];
    return {
      bind(...next: SQLInputValue[]) {
        values = next;
        return this;
      },
      first<T>() {
        return sqlite.prepare(query).get(...values) as T | null;
      },
      run() {
        return sqlite.prepare(query).run(...values);
      },
      all<T>() {
        return { results: sqlite.prepare(query).all(...values) as T[] };
      },
    };
  },
};

sqlite.prepare(
  `INSERT INTO users
   (id, email, display_name, password_hash, password_salt, role, plan_id, created_at, updated_at)
   VALUES (?, ?, NULL, 'hash', 'salt', 'user', 'free', ?, ?)`,
).run('u1', 'billing@example.com', new Date().toISOString(), new Date().toISOString());

const env = {
  DB: db,
  STRIPE_SECRET_KEY: 'sk_test_worker_billing',
  STRIPE_WEBHOOK_SECRET: 'whsec_worker_billing',
  STRIPE_PRICE_PROFESSIONAL: 'price-pro',
};

let stripeFetchCount = 0;
const originalFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL) => {
  stripeFetchCount += 1;
  const url = String(input);
  if (url.includes('/subscriptions/sub1')) {
    return new Response(JSON.stringify({
      id: 'sub1',
      customer: 'cus_1',
      status: 'active',
      cancel_at_period_end: false,
      metadata: { userId: 'u1', planId: 'professional' },
      items: { data: [{ quantity: 1, price: { id: 'price-pro' } }], has_more: false },
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  }
  if (url.includes('/checkout/sessions/cs1/line_items')) {
    return new Response(JSON.stringify({
      data: [{ quantity: 1, price: { id: 'price-pro' } }],
      has_more: false,
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  }
  return new Response(JSON.stringify({ error: { message: 'unexpected Stripe request' } }), {
    status: 404,
    headers: { 'content-type': 'application/json' },
  });
}) as typeof fetch;

function checkout(id: string, created: number) {
  return {
    id,
    type: 'checkout.session.completed',
    created,
    data: { object: {
      id: 'cs1',
      mode: 'subscription',
      payment_status: 'paid',
      metadata: { userId: 'u1', planId: 'professional' },
      client_reference_id: 'u1',
      customer: 'cus_1',
      subscription: 'sub1',
    } },
  };
}

function deleted(id: string, created: number) {
  return {
    id,
    type: 'customer.subscription.deleted',
    created,
    data: { object: { id: 'sub1', metadata: { userId: 'u1' } } },
  };
}

async function deliver(event: unknown) {
  const raw = JSON.stringify(event);
  const timestamp = Math.floor(Date.now() / 1000);
  const digest = createHmac('sha256', env.STRIPE_WEBHOOK_SECRET)
    .update(`${timestamp}.${raw}`)
    .digest('hex');
  return billingRoutes.request('/api/billing/webhook', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'stripe-signature': `t=${timestamp},v1=${digest}`,
    },
    body: raw,
  }, env as any);
}

function userState() {
  return sqlite.prepare(
    `SELECT plan_id, stripe_subscription_id, billing_event_created_at,
            billing_event_id, billing_status
     FROM users WHERE id = 'u1'`,
  ).get() as Record<string, unknown>;
}

try {
  let response = await deliver(checkout('evt_checkout_100', 100));
  assert.equal(response.status, 200);
  assert.equal(userState().plan_id, 'professional');
  assert.equal(userState().billing_event_created_at, 100);
  assert.equal(stripeFetchCount, 2);

  response = await deliver(checkout('evt_checkout_100', 100));
  assert.equal(response.status, 200);
  assert.equal((await response.json() as any).duplicate, true);
  assert.equal(stripeFetchCount, 2, 'replayed event must not call Stripe again');

  response = await deliver(deleted('evt_delete_090', 90));
  assert.equal(response.status, 200);
  assert.equal(userState().plan_id, 'professional', 'older deletion cannot revoke the current plan');

  response = await deliver(deleted('evt_delete_110', 110));
  assert.equal(response.status, 200);
  assert.equal(userState().plan_id, 'free');
  assert.equal(userState().stripe_subscription_id, null);
  assert.equal(userState().billing_status, 'canceled');

  response = await deliver(checkout('evt_checkout_same_second', 110));
  assert.equal(response.status, 200);
  assert.equal(userState().plan_id, 'free', 'same-second event cannot reverse a cancellation');
  assert.equal(userState().billing_event_id, 'evt_delete_110');

  const ledgerCount = sqlite.prepare('SELECT COUNT(*) AS count FROM stripe_webhook_events').get() as { count: number };
  assert.equal(ledgerCount.count, 4, 'unique handled events are recorded once');
  console.log('Worker billing replay and ordering tests passed.');
} finally {
  globalThis.fetch = originalFetch;
  sqlite.close();
}
