import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { PLAN_DEFINITIONS } from '../src/config/plans';
import { billingRoutes } from '../worker/routes/billing';

const secret = 'whsec_fixture';
const created = Math.floor(Date.now() / 1000);
const env = {
  DEPLOYMENT_ENV: 'staging',
  STRIPE_SECRET_KEY: 'sk_test_fixture',
  STRIPE_WEBHOOK_SECRET: secret,
  STRIPE_PRICE_PROFESSIONAL: 'price_fixture',
};
const headers = { authorization: 'Bearer synthetic-fixture', 'content-type': 'application/json' };
const sessionRequest = { method: 'POST', headers, body: '{"planId":"professional"}' };

function webhook(livemode: unknown, handled: boolean, isSigned = true) {
  const body = JSON.stringify({
    id: 'evt_fixture', created, type: handled ? 'invoice.paid' : 'fixture.ignored', livemode,
    data: { object: {} },
  });
  const signature = createHmac('sha256', secret).update(`${created}.${body}`).digest('hex');
  return {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'stripe-signature': `t=${created},v1=${isSigned ? signature : '0'.repeat(64)}` },
    body,
  };
}

const noDb = { prepare() { throw Error('staging guard must run before D1'); } };
let fetchCalls = 0;
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input) => {
  fetchCalls++;
  const url = String(input);
  if (url.endsWith('/prices/price_fixture')) {
    return Response.json({
      id: 'price_fixture', active: true, livemode: false, type: 'recurring',
      currency: 'thb', recurring: { interval: 'month', interval_count: 1 },
      unit_amount: Number(PLAN_DEFINITIONS.professional.monthlyPriceThb) * 100,
    });
  }
  if (url.endsWith('/checkout/sessions') || url.endsWith('/billing_portal/sessions')) {
    return Response.json({ url: 'https://example.invalid/stripe-fixture' });
  }
  throw Error('Unexpected fixture Stripe call');
}) as typeof fetch;

try {
  for (const key of [undefined, '   ', 'unknown_fixture', 'sk_live_fixture', 'rk_live_fixture']) {
    for (const path of ['create-checkout-session', 'create-portal-session', 'webhook']) {
      const response = await billingRoutes.request('/api/billing/' + path,
        path === 'webhook' ? webhook(false, true) : sessionRequest,
        { ...env, STRIPE_SECRET_KEY: key, DB: noDb } as any);
      assert.equal(response.status, 503, path + ' must fail closed before D1 or Stripe');
      assert.deepEqual(await response.json(), { error: 'STRIPE_TEST_MODE_REQUIRED' });
    }
  }

  for (const value of [undefined, null, true, 'false', 0]) {
    assert.equal((await billingRoutes.request('/api/billing/webhook', webhook(value, true), { ...env, DB: noDb } as any)).status, 400);
  }
  assert.equal((await billingRoutes.request('/api/billing/webhook', webhook(false, true, false), { ...env, DB: noDb } as any)).status, 400);
  assert.equal((await billingRoutes.request('/api/billing/webhook', webhook(false, false), { ...env, DB: noDb } as any)).status, 200);
  assert.equal(fetchCalls, 0);

  const verifiedMemberDb = {
    prepare(query: string) {
      return {
        bind() { return this; },
        first() {
          if (query.includes('FROM sessions')) return {
            user_id: 'u-fixture', email: 'fixture@example.invalid', is_guest: 0,
            user_role: 'user', user_plan_id: 'free', expires_at: Date.now() + 300_000,
          };
          if (query.includes('FROM users')) return { stripe_customer_id: 'cus_fixture', stripe_subscription_id: null };
          throw Error('Unexpected fixture D1 read');
        },
      };
    },
  };
  for (const path of ['create-checkout-session', 'create-portal-session']) {
    const response = await billingRoutes.request('/api/billing/' + path, sessionRequest, { ...env, DB: verifiedMemberDb } as any);
    assert.equal(response.status, 200, path + ' allows configured test mode with valid auth');
  }
  assert.equal(fetchCalls, 3, 'all Stripe calls stayed in the in-process fake');
  console.log('Staging Stripe isolation passed: 3 routes, invalid keys, signed test-mode events, mocked checkout and portal.');
} finally {
  globalThis.fetch = realFetch;
}
