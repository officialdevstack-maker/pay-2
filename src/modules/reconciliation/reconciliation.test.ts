import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { getBalance } from '@/modules/ledger';
import { ensureWallet } from '@/modules/wallet';
import { db } from '@/server/db/client';
import { fundingRequests, payUsers } from '@/server/db/schema';

const mocked = vi.hoisted(() => ({
  verdict: { status: 'not_found' } as
    | { status: 'paid'; amount: bigint }
    | { status: 'not_found' },
}));

vi.mock('@/server/providers', async (original) => ({
  ...(await original()),
  getProvider: async () => ({
    driver: 'mock',
    requiredIdentity: [],
    verifyPayment: async () => mocked.verdict,
  }),
}));

import { reconcileFunding } from './index';

const hasTestDatabase =
  process.env.LEDGER_TEST_DATABASE_URL && process.env.LEDGER_TEST_DATABASE_URL === process.env.DATABASE_URL;
const integration = hasTestDatabase ? describe : describe.skip;

integration('reconciliation', () => {
  afterAll(async () => {
    await db.$client.end();
  });

  async function pendingFunding(amount: bigint) {
    const [user] = await db.insert(payUsers).values({ accountsSub: `rc-${randomUUID()}` }).returning();
    if (!user) throw new Error('User fixture failed.');
    const wallet = await ensureWallet(user.id, 'wallet');
    const [funding] = await db
      .insert(fundingRequests)
      .values({
        userId: user.id,
        clientId: 'reconciliation-test',
        product: 'wallet',
        amount,
        reference: `SPY_${randomUUID().replace(/-/g, '').slice(0, 16).toUpperCase()}`,
        idempotencyKey: randomUUID().replace(/-/g, ''),
        requestHash: 'a'.repeat(64),
        accountNumber: `97${Math.floor(Math.random() * 1e8).toString().padStart(8, '0')}`,
        accountName: 'Spurs Wallet',
        bankName: 'Sample Bank',
        providerRef: `mock_${randomUUID()}`,
        status: 'pending',
        expiresAt: new Date(Date.now() + 60_000),
        createdAt: new Date(Date.now() - 10 * 60_000),
      })
      .returning();
    if (!funding) throw new Error('Funding fixture failed.');
    return { wallet, funding };
  }

  it('credits a request the provider reports as paid, exactly once across sweeps', async () => {
    const { wallet, funding } = await pendingFunding(50_000n);
    mocked.verdict = { status: 'paid', amount: 50_000n };

    await reconcileFunding(500);
    await reconcileFunding(500);

    expect(await getBalance(wallet.ledgerAccountId)).toBe(50_000n);
    const [row] = await db.select().from(fundingRequests).where(eq(fundingRequests.id, funding.id));
    expect(row?.status).toBe('credited');
  });

  it('does nothing when the provider amount differs', async () => {
    const { wallet, funding } = await pendingFunding(50_000n);
    mocked.verdict = { status: 'paid', amount: 40_000n };

    const result = await reconcileFunding(500);

    expect(result.review).toBeGreaterThanOrEqual(1);
    expect(await getBalance(wallet.ledgerAccountId)).toBe(0n);
    const [row] = await db.select().from(fundingRequests).where(eq(fundingRequests.id, funding.id));
    expect(row?.status).toBe('pending');
  });

  it('closes an unpaid request past expiry plus the grace window', async () => {
    const { funding } = await pendingFunding(50_000n);
    mocked.verdict = { status: 'not_found' };
    await db
      .update(fundingRequests)
      .set({ expiresAt: new Date(Date.now() - 48 * 3_600_000) })
      .where(eq(fundingRequests.id, funding.id));

    await reconcileFunding(500);

    const [row] = await db.select().from(fundingRequests).where(eq(fundingRequests.id, funding.id));
    expect(row?.status).toBe('failed');
  });
});
