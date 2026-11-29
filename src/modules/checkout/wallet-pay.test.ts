import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { getBalance, openAccount, post, systemAccountId } from '@/modules/ledger';
import { ensureWallet, setPin } from '@/modules/wallet';
import { db } from '@/server/db/client';
import { checkoutAttempts, checkoutSessions, merchants, payUsers } from '@/server/db/schema';

vi.mock('./deps', () => ({ assertUserActive: vi.fn(async () => {}) }));

import { createSession } from './create';
import { payCheckoutWithWallet } from './wallet-pay';

const hasTestDatabase =
  process.env.LEDGER_TEST_DATABASE_URL && process.env.LEDGER_TEST_DATABASE_URL === process.env.DATABASE_URL;
const integration = hasTestDatabase ? describe : describe.skip;

integration('wallet checkout payment', () => {
  afterAll(async () => {
    await db.$client.end();
  });

  async function setup(funds: bigint, amount: bigint) {
    const sub = `wp-${randomUUID()}`;
    const [user] = await db.insert(payUsers).values({ accountsSub: sub }).returning();
    if (!user) throw new Error('User fixture failed.');
    await setPin(user.id, 'wallet', '1234');
    const wallet = await ensureWallet(user.id, 'wallet');
    if (funds > 0n) {
      await post({
        type: 'funding',
        idempotency: { scope: user.id, key: randomUUID() },
        entries: [
          { accountId: await systemAccountId('suspense'), direction: 'debit', amount: funds },
          { accountId: wallet.ledgerAccountId, direction: 'credit', amount: funds },
        ],
      });
    }
    const merchantAccount = await openAccount({ kind: 'wallet', normalSide: 'credit' });
    const [merchant] = await db
      .insert(merchants)
      .values({
        name: 'Test Store',
        clientId: `client-${randomUUID()}`,
        ledgerAccountId: merchantAccount,
        returnUrl: 'https://store.example.test/return',
        status: 'active',
      })
      .returning();
    if (!merchant) throw new Error('Merchant fixture failed.');
    const { session } = await createSession(merchant, {
      amount,
      merchantReference: `order_${randomUUID().slice(0, 8)}`,
      description: null,
      idempotencyKey: randomUUID(),
    });
    return { sub, user, wallet, merchantAccount, session };
  }

  const pay = (f: Awaited<ReturnType<typeof setup>>, over: Partial<{ pin: string; key: string }> = {}) =>
    payCheckoutWithWallet({
      product: 'wallet',
      sessionId: f.session.id,
      sub: f.sub,
      pin: over.pin ?? '1234',
      idempotencyKey: over.key ?? randomUUID(),
    });

  it('debits the customer, credits the merchant and marks the session paid', async () => {
    const f = await setup(50_000n, 12_500n);
    const result = await pay(f);
    expect(result.replayed).toBe(false);
    expect(await getBalance(f.wallet.ledgerAccountId)).toBe(37_500n);
    expect(await getBalance(f.merchantAccount)).toBe(12_500n);
    const [row] = await db.select().from(checkoutSessions).where(eq(checkoutSessions.id, f.session.id));
    expect(row?.status).toBe('paid');
  });

  it('applies the same key once, however many arrive together', async () => {
    const f = await setup(50_000n, 10_000n);
    const key = randomUUID();
    const results = await Promise.all(Array.from({ length: 5 }, () => pay(f, { key })));
    expect(results.filter((r) => !r.replayed)).toHaveLength(1);
    expect(await getBalance(f.wallet.ledgerAccountId)).toBe(40_000n);
    expect(await getBalance(f.merchantAccount)).toBe(10_000n);
  });

  it('declines on insufficient funds, keeps the session open and lets the customer retry', async () => {
    const f = await setup(1_000n, 5_000n);
    await expect(pay(f)).rejects.toMatchObject({ code: 'INSUFFICIENT_FUNDS' });
    const [attempt] = await db.select().from(checkoutAttempts).where(eq(checkoutAttempts.sessionId, f.session.id));
    expect(attempt?.status).toBe('failed');
    const [row] = await db.select().from(checkoutSessions).where(eq(checkoutSessions.id, f.session.id));
    expect(row?.status).toBe('open');
    expect(await getBalance(f.wallet.ledgerAccountId)).toBe(1_000n);
  });

  it('refuses a wrong PIN without creating an attempt', async () => {
    const f = await setup(50_000n, 5_000n);
    await expect(pay(f, { pin: '0000' })).rejects.toMatchObject({ code: 'PIN_INVALID' });
    const attempts = await db.select().from(checkoutAttempts).where(eq(checkoutAttempts.sessionId, f.session.id));
    expect(attempts).toHaveLength(0);
    expect(await getBalance(f.wallet.ledgerAccountId)).toBe(50_000n);
  });

  it('enforces the per-payment limit', async () => {
    const f = await setup(10_000_000n, 5_000_001n);
    await expect(pay(f)).rejects.toMatchObject({ code: 'TRANSFER_LIMIT_EXCEEDED' });
    expect(await getBalance(f.wallet.ledgerAccountId)).toBe(10_000_000n);
  });

  it('refuses a customer who does not own the session', async () => {
    const f = await setup(50_000n, 5_000n);
    await pay(f);
    const other = await setup(50_000n, 5_000n);
    await expect(
      payCheckoutWithWallet({ product: 'wallet', sessionId: f.session.id, sub: other.sub, pin: '1234', idempotencyKey: randomUUID() }),
    ).rejects.toMatchObject({ code: 'CHECKOUT_NOT_FOUND' });
  });
});
