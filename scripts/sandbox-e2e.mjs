#!/usr/bin/env node
import nextEnv from '@next/env';
import { createHmac, randomUUID } from 'node:crypto';

nextEnv.loadEnvConfig(process.cwd());

const base = process.env.APP_URL ?? 'http://localhost:3000';
const { SERVICE_TOKEN, MERCHANT_TOKEN, SUB_A, SUB_B, TAG_B, COOKIE_A, PAYMENTS_WEBHOOK_TOKEN } = process.env;
const PIN = process.env.E2E_PIN ?? '1234';

if (!SERVICE_TOKEN || !SUB_A || !SUB_B || !PAYMENTS_WEBHOOK_TOKEN) {
  console.error('Need SERVICE_TOKEN, SUB_A, SUB_B and PAYMENTS_WEBHOOK_TOKEN in .env.local.');
  process.exit(1);
}

let failures = 0;
const pass = (label) => console.log(`  ok    ${label}`);
const fail = (label, detail) => {
  failures += 1;
  console.log(`  FAIL  ${label}${detail === undefined ? '' : `\n          ${JSON.stringify(detail)}`}`);
};
const skip = (label, why) => console.log(`  skip  ${label} (${why})`);
const expect = (label, condition, detail) => (condition ? pass(label) : fail(label, detail));
const section = (title) => console.log(`\n${title}`);

async function call(method, path, { token = SERVICE_TOKEN, body, key, headers = {} } = {}) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: {
      accept: 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...(key ? { 'idempotency-key': key } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await response.json().catch(() => null);
  return { status: response.status, json };
}

const balanceOf = async (sub) =>
  (await call('GET', `/api/service/wallets/balance?sub=${encodeURIComponent(sub)}`)).json?.wallet?.balanceKobo;

async function deliverFunding(accountNumber, kobo) {
  const body = JSON.stringify({
    id: `evt_${randomUUID()}`,
    type: 'funding.received',
    accountNumber,
    amountKobo: String(kobo),
    senderName: 'Test Sender',
  });
  const signature = createHmac('sha256', 'mock-webhook-secret').update(body).digest('hex');
  return fetch(`${base}/api/hooks/payments/${PAYMENTS_WEBHOOK_TOKEN}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-signature': signature },
    body,
  });
}

section('1. Wallets and PINs');
for (const [name, sub] of [['A', SUB_A], ['B', SUB_B]]) {
  const opened = await call('POST', '/api/service/wallets', { body: { sub } });
  expect(`open wallet ${name}`, opened.status === 200 && opened.json?.wallet?.status === 'active', opened);
  const pin = await call('POST', '/api/service/pin', { body: { sub, pin: PIN } });
  expect(`set PIN ${name} (201, or 409 if already set)`, pin.status === 201 || pin.json?.error?.code === 'PIN_ALREADY_SET', pin);
}
const wrong = await call('POST', '/api/service/pin/verify', { body: { sub: SUB_A, pin: PIN === '0000' ? '1111' : '0000' } });
expect('wrong PIN is refused', wrong.json?.error?.code === 'PIN_INVALID', wrong);
const right = await call('POST', '/api/service/pin/verify', { body: { sub: SUB_A, pin: PIN } });
expect('right PIN verifies', right.status === 200 && right.json?.verified === true, right);

section('2. Wallet funding (bank transfer)');
const startA = (await balanceOf(SUB_A)) ?? '0';
const fundKey = randomUUID();
const funding = await call('POST', '/api/service/funding/bank-transfer', {
  body: { sub: SUB_A, amountKobo: '500000' },
  key: fundKey,
});
expect('funding request created', funding.status === 201 && funding.json?.funding?.transfer?.accountNumber, funding);
const replay = await call('POST', '/api/service/funding/bank-transfer', { body: { sub: SUB_A, amountKobo: '500000' }, key: fundKey });
expect('same key replays (200, same id)', replay.status === 200 && replay.json?.funding?.id === funding.json?.funding?.id, replay);
const mismatch = await call('POST', '/api/service/funding/bank-transfer', { body: { sub: SUB_A, amountKobo: '600000' }, key: fundKey });
expect('reused key with another amount is refused', mismatch.json?.error?.code === 'IDEMPOTENCY_MISMATCH', mismatch);

const account = funding.json?.funding?.transfer?.accountNumber;
if (account) {
  const hook = await deliverFunding(account, 500000);
  expect('webhook accepted', hook.status === 200, hook.status);
  const status = await call('GET', `/api/service/funding/${funding.json.funding.id}?sub=${encodeURIComponent(SUB_A)}`);
  expect('funding is credited', status.json?.funding?.status === 'credited', status);
  expect('balance rose by 500000', BigInt(await balanceOf(SUB_A)) === BigInt(startA) + 500000n);
  await deliverFunding(account, 500000);
  expect('a second delivery of a new event for a credited request does not double-credit', BigInt(await balanceOf(SUB_A)) === BigInt(startA) + 500000n);
}

section('3. Wallet transfer A to B');
const beforeA = BigInt(await balanceOf(SUB_A));
const beforeB = BigInt(await balanceOf(SUB_B));
const transferKey = randomUUID();
const transferBody = { fromSub: SUB_A, toSub: SUB_B, amountKobo: '100000', note: 'e2e', pin: PIN };
const sent = await call('POST', '/api/service/transfers', { body: transferBody, key: transferKey });
expect('transfer created (201)', sent.status === 201 && /^SPY_[0-9A-Z]{16}$/.test(sent.json?.transfer?.reference ?? ''), sent);
const sentAgain = await call('POST', '/api/service/transfers', { body: transferBody, key: transferKey });
expect('same key replays (200, same reference)', sentAgain.status === 200 && sentAgain.json?.transfer?.reference === sent.json?.transfer?.reference, sentAgain);
expect('A down 100000', BigInt(await balanceOf(SUB_A)) === beforeA - 100000n);
expect('B up 100000', BigInt(await balanceOf(SUB_B)) === beforeB + 100000n);
const tooMuch = await call('POST', '/api/service/transfers', {
  body: { ...transferBody, amountKobo: '900000000' },
  key: randomUUID(),
});
expect('overspend is refused', ['INSUFFICIENT_FUNDS', 'TRANSFER_LIMIT_EXCEEDED'].includes(tooMuch.json?.error?.code), tooMuch);
const activity = await call('GET', `/api/service/activity?sub=${encodeURIComponent(SUB_A)}&limit=5`);
expect('activity lists the transfer as out', activity.json?.items?.some((item) => item.kind === 'out' && item.type === 'transfer'), activity.json?.items);

section('4. Hosted checkout paid with Wallet');
if (!MERCHANT_TOKEN) {
  skip('checkout flow', 'MERCHANT_TOKEN not set');
} else {
  const created = await call('POST', '/api/service/checkout/sessions', {
    token: MERCHANT_TOKEN,
    key: randomUUID(),
    body: { amountKobo: '25000', merchantReference: `order_${randomUUID().slice(0, 8)}`, description: 'e2e order' },
  });
  expect('session created', created.status === 201 && created.json?.session?.status === 'open', created);
  const session = created.json?.session;
  if (session) {
    const summary = await call('GET', `/api/service/checkout/sessions/${session.id}/summary?sub=${encodeURIComponent(SUB_A)}`);
    expect('Wallet reads merchant and amount from Pay', summary.json?.summary?.amountKobo === '25000', summary);
    const stranger = await call('GET', `/api/service/checkout/sessions/${session.id}/summary?sub=${encodeURIComponent(SUB_B)}`);
    expect('another customer cannot read the bound session', stranger.json?.error?.code === 'CHECKOUT_NOT_FOUND', stranger);

    const before = BigInt(await balanceOf(SUB_A));
    const payKey = randomUUID();
    const paid = await call('POST', `/api/service/checkout/sessions/${session.id}/pay`, { body: { sub: SUB_A, pin: PIN }, key: payKey });
    expect('payment succeeds (201)', paid.status === 201 && paid.json?.payment?.status === 'paid', paid);
    const paidAgain = await call('POST', `/api/service/checkout/sessions/${session.id}/pay`, { body: { sub: SUB_A, pin: PIN }, key: payKey });
    expect('same key replays (200)', paidAgain.status === 200, paidAgain);
    expect('customer debited exactly once', BigInt(await balanceOf(SUB_A)) === before - 25000n);

    const status = await call('GET', `/api/merchant/checkout-sessions/${session.reference}`, { token: MERCHANT_TOKEN });
    expect('merchant sees paid', status.json?.status === 'paid', status);
  }
}

section('5. Send via transfer intent');
const asUser = { token: null, headers: { cookie: `spurs_pay_session=${COOKIE_A ?? ''}`, origin: base } };
if (!COOKIE_A || !TAG_B) {
  skip('intent and request flows', 'COOKIE_A and TAG_B not set');
} else {
  const intent = await call('POST', '/api/send/intents', { ...asUser, key: randomUUID(), body: { recipient: `@${TAG_B}`, amount: '250.00' } });
  expect('intent created', intent.status === 201 && intent.json?.intent?.status === 'open', intent);
  const intentId = intent.json?.intent?.id;
  if (intentId) {
    const summary = await call('GET', `/api/service/transfer-intents/${intentId}/summary?sub=${encodeURIComponent(SUB_A)}`);
    expect('Wallet reads the intent summary', summary.json?.summary?.amountKobo === '25000', summary);
    const approved = await call('POST', `/api/service/transfer-intents/${intentId}/approve`, { body: { sub: SUB_A, pin: PIN } });
    expect('approval moves the money (201)', approved.status === 201, approved);
    const again = await call('POST', `/api/service/transfer-intents/${intentId}/approve`, { body: { sub: SUB_A, pin: PIN } });
    expect('second approval replays (200)', again.status === 200 && again.json?.transfer?.reference === approved.json?.transfer?.reference, again);
  }

  section('6. Request money from B');
  const request = await call('POST', '/api/requests', { ...asUser, key: randomUUID(), body: { recipient: `@${TAG_B}`, amount: '100.00' } });
  expect('request created', request.status === 201 && request.json?.request?.status === 'requested', request);
  const requestId = request.json?.request?.id;
  if (requestId) {
    const summary = await call('GET', `/api/service/payment-requests/${requestId}/summary?sub=${encodeURIComponent(SUB_B)}`);
    expect('payer reads the request', summary.json?.summary?.amountKobo === '10000', summary);
    const approved = await call('POST', `/api/service/payment-requests/${requestId}/approve`, { body: { sub: SUB_B, pin: PIN } });
    expect('payer approval moves the money (201)', approved.status === 201, approved);
    const again = await call('POST', `/api/service/payment-requests/${requestId}/approve`, { body: { sub: SUB_B, pin: PIN } });
    expect('second approval replays (200)', again.status === 200, again);
  }
}

console.log(failures === 0 ? '\nAll checks passed.' : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
