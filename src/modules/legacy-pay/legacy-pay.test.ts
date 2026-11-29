import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { getBalance, post, systemAccountId } from '@/modules/ledger';
import { ensureWallet } from '@/modules/wallet';
import { db } from '@/server/db/client';
import { payUsers } from '@/server/db/schema';
import { migrateLegacyPayBalances } from './index';

const hasTestDatabase =
  process.env.LEDGER_TEST_DATABASE_URL && process.env.LEDGER_TEST_DATABASE_URL === process.env.DATABASE_URL;
const integration = hasTestDatabase ? describe : describe.skip;

integration('legacy pay migration', () => {
  afterAll(async () => {
    await db.$client.end();
  });

  it('moves the balance to the wallet product once and leaves history intact', async () => {
    const [user] = await db.insert(payUsers).values({ accountsSub: `lp-${randomUUID()}` }).returning();
    if (!user) throw new Error('User fixture failed.');
    const legacy = await ensureWallet(user.id, 'pay');
    await post({
      type: 'funding',
      idempotency: { scope: user.id, key: randomUUID() },
      entries: [
        { accountId: await systemAccountId('suspense'), direction: 'debit', amount: 7_500n },
        { accountId: legacy.ledgerAccountId, direction: 'credit', amount: 7_500n },
      ],
    });

    const run = () => migrateLegacyPayBalances({ userId: user.id, requestId: 'test' });
    expect(await run()).toMatchObject({ moved: 1, totalKobo: '7500', failed: [] });
    expect(await run()).toMatchObject({ moved: 0 });

    const target = await ensureWallet(user.id, 'wallet');
    expect(await getBalance(legacy.ledgerAccountId)).toBe(0n);
    expect(await getBalance(target.ledgerAccountId)).toBe(7_500n);
  });
});
