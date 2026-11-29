import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { newReference } from '@/lib/ids';
import { db } from '@/server/db/client';
import { paymentRequests, payUsers, transferIntents } from '@/server/db/schema';
import { getActivityReceipt, listActivity } from './index';

const hasTestDatabase =
  process.env.LEDGER_TEST_DATABASE_URL && process.env.LEDGER_TEST_DATABASE_URL === process.env.DATABASE_URL;
const integration = hasTestDatabase ? describe : describe.skip;

integration('activity feed', () => {
  afterAll(async () => {
    await db.$client.end();
  });

  async function person() {
    const tag = `t${randomBytes(6).toString('hex')}`;
    const [user] = await db
      .insert(payUsers)
      .values({ accountsSub: `act-${randomUUID()}`, tag, displayName: `Person ${tag}` })
      .returning({ id: payUsers.id });
    if (!user) throw new Error('User fixture failed.');
    return { id: user.id, name: `Person ${tag}` };
  }

  async function transfer(from: { id: string }, to: { id: string }, amount: bigint) {
    const reference = newReference();
    await db.insert(transferIntents).values({
      senderId: from.id,
      recipientId: to.id,
      amount,
      note: 'lunch',
      idempotencyKey: randomUUID(),
      requestHash: 'a'.repeat(64),
      status: 'completed',
      expiresAt: new Date(Date.now() + 600_000),
      transferReference: reference,
      completedAt: new Date(),
    });
    return reference;
  }

  async function request(from: { id: string }, to: { id: string }, amount: bigint, paid = false) {
    const reference = paid ? newReference() : null;
    const [row] = await db
      .insert(paymentRequests)
      .values({
        requesterId: from.id,
        payerId: to.id,
        amount,
        idempotencyKey: randomUUID(),
        requestHash: 'b'.repeat(64),
        expiresAt: new Date(Date.now() + 600_000),
        ...(paid ? { status: 'paid' as const, transferReference: reference, resolvedAt: new Date() } : {}),
      })
      .returning({ id: paymentRequests.id });
    if (!row) throw new Error('Request fixture failed.');
    return { id: row.id, reference };
  }

  it('shows a transfer to both sides with the right sign and counterparty', async () => {
    const a = await person();
    const b = await person();
    const reference = await transfer(a, b, 2_500n);

    const [sent] = await listActivity(a.id);
    expect(sent).toMatchObject({ source: 'transfer', reference, title: b.name, label: 'Sent', kind: 'out' });
    const [received] = await listActivity(b.id);
    expect(received).toMatchObject({ source: 'transfer', reference, title: a.name, label: 'Received', kind: 'in' });
  });

  it('shows a paid request once and an open request with a link', async () => {
    const a = await person();
    const b = await person();
    const paid = await request(a, b, 1_000n, true);
    const open = await request(a, b, 3_000n);

    const items = await listActivity(b.id);
    expect(items.filter((item) => item.reference === paid.reference)).toHaveLength(1);
    expect(items.find((item) => item.reference === paid.reference)).toMatchObject({ kind: 'out', label: 'Paid' });
    expect(items.find((item) => item.reference === open.id)).toMatchObject({
      label: 'Needs your reply',
      href: `/request/${open.id}`,
      kind: undefined,
    });
    expect((await listActivity(a.id)).find((item) => item.reference === open.id)?.label).toBe('Waiting for reply');
  });

  it('filters pending and paid activity', async () => {
    const a = await person();
    const b = await person();
    await transfer(a, b, 100n);
    await request(a, b, 200n, true);
    const open = await request(a, b, 300n);

    expect((await listActivity(b.id, 'pending')).map((item) => item.reference)).toEqual([open.id]);
    const paid = await listActivity(b.id, 'paid');
    expect(paid).toHaveLength(2);
    expect(paid.every((item) => item.kind !== undefined)).toBe(true);
  });

  it('serves receipts to participants only', async () => {
    const a = await person();
    const b = await person();
    const outsider = await person();
    const sent = await transfer(a, b, 750n);
    const paid = await request(a, b, 900n, true);

    expect(await getActivityReceipt(a.id, sent)).toMatchObject({ method: 'Spurs Wallet', description: 'lunch', kind: 'out' });
    expect((await getActivityReceipt(b.id, sent))?.kind).toBe('in');
    expect((await getActivityReceipt(b.id, paid.reference!))?.source).toBe('request');
    expect(await getActivityReceipt(outsider.id, sent)).toBeNull();
    expect(await getActivityReceipt(outsider.id, paid.reference!)).toBeNull();
  });
});
