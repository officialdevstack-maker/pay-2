import { randomBytes, randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { getBalance, post, systemAccountId } from '@/modules/ledger';
import { ensureWallet } from '@/modules/wallet';
import { db } from '@/server/db/client';
import { payUsers, transferIntents } from '@/server/db/schema';

vi.mock('./deps', () => ({ assertUserActive: vi.fn(async () => {}) }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: vi.fn(async () => {}) }));
vi.mock('@/modules/transfers/deps', () => ({
  enforceRate: vi.fn(async () => {}),
  verifyTransactionPin: vi.fn(async () => {}),
  assertCanSend: vi.fn(async () => {}),
  notifyTransfer: vi.fn(async () => {}),
}));

import { notifyTransfer, verifyTransactionPin } from '@/modules/transfers/deps';
import {
  approveTransferIntent,
  cancelTransferIntent,
  createTransferIntent,
  getIntentSummaryForWallet,
} from './index';

const hasTestDatabase =
  process.env.LEDGER_TEST_DATABASE_URL && process.env.LEDGER_TEST_DATABASE_URL === process.env.DATABASE_URL;
const integration = hasTestDatabase ? describe : describe.skip;

integration('send via transfer intents', () => {
  afterAll(async () => {
    await db.$client.end();
  });

  beforeEach(() => vi.clearAllMocks());

  async function person(options: { wallet?: boolean } = {}) {
    const tag = `t${randomBytes(6).toString('hex')}`;
    const sub = `send-${randomUUID()}`;
    const [user] = await db
      .insert(payUsers)
      .values({ accountsSub: sub, tag, displayName: `Person ${tag}` })
      .returning();
    if (!user) throw new Error('User fixture failed.');
    const wallet = options.wallet === false ? null : await ensureWallet(user.id, 'wallet');
    return { id: user.id, sub, tag, wallet };
  }

  async function fund(userId: string, product: 'pay' | 'wallet', amount: bigint) {
    const wallet = await ensureWallet(userId, product);
    await post({
      type: 'funding',
      idempotency: { scope: userId, key: randomUUID() },
      entries: [
        { accountId: await systemAccountId('suspense'), direction: 'debit', amount },
        { accountId: wallet.ledgerAccountId, direction: 'credit', amount },
      ],
    });
    return wallet;
  }

  const start = (from: { id: string }, to: { tag: string }, amount = 2_500n, key = randomUUID()) =>
    createTransferIntent(from, { recipientTag: `@${to.tag}`, amount, note: null, idempotencyKey: key });
  const approve = (from: { sub: string }, id: string, pin = '1234') =>
    approveTransferIntent({ product: 'wallet', sub: from.sub, id, pin });

  it('creates an intent and replays the same key', async () => {
    const a = await person();
    const b = await person();
    const key = randomUUID();
    const first = await start(a, b, 2_500n, key);
    const second = await start(a, b, 2_500n, key);
    expect(first.replayed).toBe(false);
    expect(second.replayed).toBe(true);
    expect(second.intent.id).toBe(first.intent.id);
    expect(first.intent.status).toBe('open');
    await expect(start(a, b, 9_999n, key)).rejects.toMatchObject({ code: 'IDEMPOTENCY_MISMATCH' });
  });

  it('refuses self, unknown tags and unavailable wallets', async () => {
    const a = await person();
    const noWallet = await person({ wallet: false });
    await expect(start(a, a)).rejects.toMatchObject({ code: 'SELF_TRANSFER' });
    await expect(start(a, { tag: 'nobody_here_x' })).rejects.toMatchObject({ code: 'RECIPIENT_NOT_FOUND' });
    await expect(start(a, noWallet)).rejects.toMatchObject({ code: 'RECIPIENT_UNAVAILABLE' });
    await expect(start(noWallet, a)).rejects.toMatchObject({ code: 'WALLET_UNAVAILABLE' });
  });

  it('refuses an amount above the balance and creates no intent', async () => {
    const a = await person();
    const b = await person();
    await fund(a.id, 'wallet', 1_000n);

    await expect(start(a, b, 1_001n)).rejects.toMatchObject({
      code: 'INSUFFICIENT_FUNDS',
      details: { fields: ['amount'] },
    });
    expect(await db.select().from(transferIntents).where(eq(transferIntents.senderId, a.id))).toHaveLength(0);
  });

  it('allows an amount equal to the balance', async () => {
    const a = await person();
    const b = await person();
    await fund(a.id, 'wallet', 1_000n);

    const result = await start(a, b, 1_000n);
    expect(result.replayed).toBe(false);
  });

  it('replays an existing intent even after the balance has dropped', async () => {
    const a = await person();
    const b = await person();
    const sender = await fund(a.id, 'wallet', 1_000n);
    const key = randomUUID();
    await start(a, b, 800n, key);

    await post({
      type: 'transfer',
      idempotency: { scope: a.id, key: randomUUID() },
      entries: [
        { accountId: sender.ledgerAccountId, direction: 'debit', amount: 900n },
        { accountId: await systemAccountId('suspense'), direction: 'credit', amount: 900n },
      ],
    });
    const replay = await start(a, b, 800n, key);
    expect(replay.replayed).toBe(true);
  });

  it('moves Wallet funds once and replays a completed intent', async () => {
    const a = await person();
    const b = await person();
    const sender = await fund(a.id, 'wallet', 10_000n);
    const { intent } = await start(a, b, 2_500n);

    const first = await approve(a, intent.id);
    const second = await approve(a, intent.id);

    expect(first.replayed).toBe(false);
    expect(second.replayed).toBe(true);
    expect(second.transfer.reference).toBe(first.transfer.reference);
    expect(first.transfer.reference).toMatch(/^SPY_[0-9A-Z]{16}$/);
    expect(await getBalance(sender.ledgerAccountId)).toBe(7_500n);
    expect(await getBalance(b.wallet!.ledgerAccountId)).toBe(2_500n);
    expect(verifyTransactionPin).toHaveBeenCalledTimes(1);
    expect(notifyTransfer).toHaveBeenCalledTimes(1);
  });

  it('applies concurrent approvals once', async () => {
    const a = await person();
    const b = await person();
    const sender = await fund(a.id, 'wallet', 10_000n);
    const { intent } = await start(a, b, 1_000n);

    const results = await Promise.all(Array.from({ length: 5 }, () => approve(a, intent.id)));
    expect(new Set(results.map((r) => r.transfer.reference)).size).toBe(1);
    expect(await getBalance(sender.ledgerAccountId)).toBe(9_000n);
    expect(await getBalance(b.wallet!.ledgerAccountId)).toBe(1_000n);
    const [row] = await db.select().from(transferIntents).where(eq(transferIntents.id, intent.id));
    expect(row?.status).toBe('completed');
  });

  it('keeps the intent open when the transfer is declined', async () => {
    const a = await person();
    const b = await person();
    await fund(a.id, 'pay', 5_000_000n);
    const { intent } = await start(a, b, 1_000n);

    await expect(approve(a, intent.id)).rejects.toMatchObject({ code: 'INSUFFICIENT_FUNDS' });
    const [row] = await db.select().from(transferIntents).where(eq(transferIntents.id, intent.id));
    expect(row?.status).toBe('open');
  });

  it('hides intents and refuses the wrong product', async () => {
    const a = await person();
    const b = await person();
    const other = await person();
    await fund(a.id, 'wallet', 5_000n);
    const { intent } = await start(a, b);

    await expect(approve(other, intent.id)).rejects.toMatchObject({ code: 'INTENT_NOT_FOUND' });
    await expect(getIntentSummaryForWallet({ product: 'wallet', sub: other.sub, id: intent.id }))
      .rejects.toMatchObject({ code: 'INTENT_NOT_FOUND' });
    await expect(approveTransferIntent({ product: 'pay', sub: a.sub, id: intent.id, pin: '1234' }))
      .rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('refuses expired and cancelled intents', async () => {
    const a = await person();
    const b = await person();
    await fund(a.id, 'wallet', 10_000n);

    const expired = (await start(a, b)).intent;
    await db.update(transferIntents).set({ expiresAt: new Date(Date.now() - 1_000) }).where(eq(transferIntents.id, expired.id));
    await expect(approve(a, expired.id)).rejects.toMatchObject({ code: 'INTENT_UNAVAILABLE' });

    const cancelled = (await start(a, b)).intent;
    await cancelTransferIntent(a.id, cancelled.id);
    await expect(approve(a, cancelled.id)).rejects.toMatchObject({ code: 'INTENT_UNAVAILABLE' });

    const sent = (await start(a, b)).intent;
    await approve(a, sent.id);
    await expect(cancelTransferIntent(a.id, sent.id)).rejects.toMatchObject({ code: 'INTENT_UNAVAILABLE' });
  });
});
