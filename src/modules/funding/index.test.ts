import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it, vi } from 'vitest';

const mocked = vi.hoisted(() => ({
  requestFundingAccount: vi.fn(async () => ({
    accountNumber: `98${Math.floor(Math.random() * 1e8).toString().padStart(8, '0')}`,
    accountName: 'Spurs Wallet',
    bankName: 'Sample Bank',
    providerRef: 'provider-ref',
  })),
}));

vi.mock('./account', () => ({ requestFundingAccount: mocked.requestFundingAccount }));
vi.mock('@/modules/service/deps', () => ({ assertUserActive: vi.fn(async () => {}) }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: vi.fn(async () => {}) }));

import { ensureWallet } from '@/modules/wallet';
import { db } from '@/server/db/client';
import { payUsers } from '@/server/db/schema';
import { getFundingStatus, startFunding } from './index';

const hasTestDatabase =
  process.env.LEDGER_TEST_DATABASE_URL && process.env.LEDGER_TEST_DATABASE_URL === process.env.DATABASE_URL;
const integration = hasTestDatabase ? describe : describe.skip;

integration('Wallet funding requests', () => {
  afterAll(async () => {
    await db.$client.end();
  });

  async function person() {
    const sub = `funding-test-${randomUUID()}`;
    const [user] = await db.insert(payUsers).values({ accountsSub: sub }).returning();
    if (!user) throw new Error('Test user could not be created.');
    await ensureWallet(user.id, 'wallet');
    return user;
  }

  it('creates an amount-bound request once and scopes status to its owner and client', async () => {
    mocked.requestFundingAccount.mockClear();
    const user = await person();
    const input = {
      clientId: 'wallet-funding-test',
      product: 'wallet' as const,
      sub: user.accountsSub,
      amount: 12_500n,
      idempotencyKey: randomUUID().replace(/-/g, ''),
    };

    const first = await startFunding(input);
    const replay = await startFunding(input);

    expect(first.fundingId).toBe(replay.fundingId);
    expect(replay.replayed).toBe(true);
    expect(first.transfer).toMatchObject({
      accountName: 'Spurs Wallet',
      bankName: 'Sample Bank',
    });
    expect(first.transfer.accountNumber).toMatch(/^\d{10}$/);
    expect(mocked.requestFundingAccount).toHaveBeenCalledTimes(1);
    expect(mocked.requestFundingAccount).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 12_500n, reference: expect.stringMatching(/^SPY_[A-Z0-9]{16}$/) }),
    );

    expect(
      await getFundingStatus({
        clientId: input.clientId,
        product: 'wallet',
        sub: user.accountsSub,
        fundingId: first.fundingId,
      }),
    ).toEqual({ status: 'pending' });
    expect(
      await getFundingStatus({
        clientId: 'another-client',
        product: 'wallet',
        sub: user.accountsSub,
        fundingId: first.fundingId,
      }),
    ).toEqual({ status: 'unknown' });
  });

  it('rejects reusing a request key for a different amount', async () => {
    const user = await person();
    const idempotencyKey = randomUUID().replace(/-/g, '');
    const base = {
      clientId: 'wallet-funding-test',
      product: 'wallet' as const,
      sub: user.accountsSub,
      idempotencyKey,
    };
    await startFunding({ ...base, amount: 12_500n });

    await expect(startFunding({ ...base, amount: 13_000n })).rejects.toMatchObject({
      code: 'IDEMPOTENCY_MISMATCH',
    });
  });

  it('rejects amounts outside the funding limits', async () => {
    const user = await person();
    const base = {
      clientId: 'wallet-funding-test',
      product: 'wallet' as const,
      sub: user.accountsSub,
      idempotencyKey: randomUUID().replace(/-/g, ''),
    };

    await expect(startFunding({ ...base, amount: 9_999n })).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    });
    await expect(startFunding({ ...base, amount: 5_000_001n })).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    });
  });
});
