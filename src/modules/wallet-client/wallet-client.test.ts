import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';
import { post, systemAccountId } from '@/modules/ledger';
import { ensureWallet } from '@/modules/wallet';
import { db } from '@/server/db/client';
import { payUsers, wallets } from '@/server/db/schema';
import { checkWalletFunds, getWalletBalance } from './index';

const hasTestDatabase =
  process.env.LEDGER_TEST_DATABASE_URL && process.env.LEDGER_TEST_DATABASE_URL === process.env.DATABASE_URL;
const integration = hasTestDatabase ? describe : describe.skip;

describe('getWalletBalance', () => {
  it('reports disabled without touching the database', async () => {
    await expect(getWalletBalance({ userId: randomUUID(), enabled: false })).resolves.toEqual({ status: 'disabled' });
  });
});

integration('getWalletBalance (postgres)', () => {
  afterAll(async () => {
    await db.$client.end();
  });

  it('never creates a wallet and reflects status', async () => {
    const [user] = await db.insert(payUsers).values({ accountsSub: `wc-${randomUUID()}` }).returning();
    if (!user) throw new Error('User fixture failed.');
    await expect(getWalletBalance({ userId: user.id, enabled: true })).resolves.toEqual({ status: 'not_opened' });
    expect(await db.select().from(wallets).where(eq(wallets.userId, user.id))).toHaveLength(0);

    const wallet = await ensureWallet(user.id, 'wallet');
    await expect(getWalletBalance({ userId: user.id, enabled: true })).resolves.toEqual({ status: 'ok', balance: 0n });
    await db.update(wallets).set({ status: 'frozen' }).where(eq(wallets.id, wallet.id));
    await expect(getWalletBalance({ userId: user.id, enabled: true })).resolves.toEqual({ status: 'inactive' });
  });

  it('checks funds without ever creating a wallet', async () => {
    const [user] = await db.insert(payUsers).values({ accountsSub: `wc-${randomUUID()}` }).returning();
    if (!user) throw new Error('User fixture failed.');
    await expect(checkWalletFunds({ userId: user.id, amount: 1n })).resolves.toEqual({ status: 'unknown' });
    expect(await db.select().from(wallets).where(eq(wallets.userId, user.id))).toHaveLength(0);

    const wallet = await ensureWallet(user.id, 'wallet');
    await post({
      type: 'funding',
      idempotency: { scope: user.id, key: randomUUID() },
      entries: [
        { accountId: await systemAccountId('suspense'), direction: 'debit', amount: 500n },
        { accountId: wallet.ledgerAccountId, direction: 'credit', amount: 500n },
      ],
    });
    await expect(checkWalletFunds({ userId: user.id, amount: 500n })).resolves.toEqual({ status: 'sufficient' });
    await expect(checkWalletFunds({ userId: user.id, amount: 501n })).resolves.toEqual({
      status: 'insufficient',
      balance: 500n,
    });
  });
});
