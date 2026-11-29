import 'server-only';

import { createHash } from 'node:crypto';
import { and, count, desc, eq, gt, inArray, or } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { z } from 'zod';
import { REQUESTS } from '@/config/requests';
import { env } from '@/env';
import { AppError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { formatNaira } from '@/lib/money';
import { rateLimit } from '@/lib/rate-limit';
import { checkTag } from '@/lib/tag';
import { notify } from '@/modules/notifications';
import type { CreateIntentInput } from '@/modules/send';
import { transferBetweenUsers } from '@/modules/transfers';
import { findWallet } from '@/modules/wallet';
import { db } from '@/server/db/client';
import { paymentRequests, payUsers } from '@/server/db/schema';
import { assertUserActive } from './deps';

export type RequestRow = typeof paymentRequests.$inferSelect;
export type RequestStatus = 'requested' | 'paid' | 'declined' | 'cancelled' | 'expired';

export interface PersonView {
  name: string;
  tag: string | null;
}

const requester = alias(payUsers, 'requester');
const payer = alias(payUsers, 'payer');

const notFound = () => new AppError('REQUEST_NOT_FOUND', 'We could not find that request.', 404);
const unavailable = (message = 'This request is no longer open.') =>
  new AppError('REQUEST_UNAVAILABLE', message, 409);

const personOf = (row: { tag: string | null; displayName: string | null }): PersonView => ({
  name: row.displayName ?? (row.tag ? `@${row.tag}` : 'A Spurs user'),
  tag: row.tag,
});

export const statusOf = (row: RequestRow, now = new Date()): RequestStatus =>
  row.status === 'requested' && row.expiresAt <= now ? 'expired' : row.status;

export function approvalUrl(id: string): string | null {
  if (!env.WALLET_REQUEST_APPROVAL_URL) return null;
  const url = new URL(env.WALLET_REQUEST_APPROVAL_URL);
  url.searchParams.set('request', id);
  return url.toString();
}

export function serializeRequest(row: RequestRow, from: PersonView, to: PersonView) {
  return {
    id: row.id,
    status: statusOf(row),
    amountKobo: row.amount.toString(),
    currency: 'NGN' as const,
    note: row.note,
    requester: from,
    payer: to,
    expiresAt: row.expiresAt.toISOString(),
  };
}

export async function getRequestFor(userId: string, id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const [found] = await db
    .select({
      row: paymentRequests,
      requesterTag: requester.tag,
      requesterName: requester.displayName,
      payerTag: payer.tag,
      payerName: payer.displayName,
    })
    .from(paymentRequests)
    .innerJoin(requester, eq(requester.id, paymentRequests.requesterId))
    .innerJoin(payer, eq(payer.id, paymentRequests.payerId))
    .where(and(eq(paymentRequests.id, id), or(eq(paymentRequests.requesterId, userId), eq(paymentRequests.payerId, userId))))
    .limit(1);
  if (!found) return null;
  return {
    row: found.row,
    status: statusOf(found.row),
    side: found.row.payerId === userId ? ('payer' as const) : ('requester' as const),
    requester: personOf({ tag: found.requesterTag, displayName: found.requesterName }),
    payer: personOf({ tag: found.payerTag, displayName: found.payerName }),
  };
}

export async function listRequests(userId: string, limit = 20) {
  const run = async (side: 'incoming' | 'outgoing') => {
    const mine = side === 'incoming' ? paymentRequests.payerId : paymentRequests.requesterId;
    const other = side === 'incoming' ? requester : payer;
    const rows = await db
      .select({ row: paymentRequests, tag: other.tag, displayName: other.displayName })
      .from(paymentRequests)
      .innerJoin(requester, eq(requester.id, paymentRequests.requesterId))
      .innerJoin(payer, eq(payer.id, paymentRequests.payerId))
      .where(eq(mine, userId))
      .orderBy(desc(paymentRequests.createdAt))
      .limit(limit);
    return rows.map(({ row, tag, displayName }) => ({
      id: row.id,
      status: statusOf(row),
      amount: row.amount,
      createdAt: row.createdAt,
      counterparty: personOf({ tag, displayName }),
    }));
  };
  const [incoming, outgoing] = await Promise.all([run('incoming'), run('outgoing')]);
  return { incoming, outgoing };
}

async function findByRequester(requesterId: string, key: string) {
  const [row] = await db
    .select()
    .from(paymentRequests)
    .where(and(eq(paymentRequests.requesterId, requesterId), eq(paymentRequests.idempotencyKey, key)))
    .limit(1);
  return row;
}

async function safely(label: string, work: () => Promise<void>) {
  try {
    await work();
  } catch (error) {
    logger.error(label, { error });
  }
}

export async function createPaymentRequest(from: { id: string; name?: string | null }, input: CreateIntentInput) {
  if (!env.WALLET_REQUEST_APPROVAL_URL) {
    throw new AppError('SERVICE_UNAVAILABLE', 'Requesting money is not available right now.', 503);
  }
  await rateLimit('send_intent', from.id);

  const checked = checkTag(input.recipientTag);
  if (!checked.ok) throw new AppError('RECIPIENT_NOT_FOUND', 'We could not find that tag.', 404);
  const [found] = await db
    .select({ id: payUsers.id, tag: payUsers.tag, displayName: payUsers.displayName })
    .from(payUsers)
    .where(eq(payUsers.tag, checked.tag))
    .limit(1);
  if (!found?.tag) throw new AppError('RECIPIENT_NOT_FOUND', 'We could not find that tag.', 404);
  if (found.id === from.id) throw new AppError('SELF_REQUEST', 'You cannot request money from yourself.', 422);

  const payerView = personOf(found);
  const requesterView: PersonView = { name: from.name ?? 'A Spurs user', tag: null };
  const requestHash = createHash('sha256')
    .update(JSON.stringify([found.id, input.amount.toString(), input.note]))
    .digest('hex');
  const replay = (row: RequestRow) => {
    if (row.requestHash !== requestHash) {
      throw new AppError('IDEMPOTENCY_MISMATCH', 'This request key was already used for a different request.', 409);
    }
    return { request: serializeRequest(row, requesterView, payerView), replayed: true };
  };

  const existing = await findByRequester(from.id, input.idempotencyKey);
  if (existing) return replay(existing);

  const [mine, theirs] = await Promise.all([findWallet(from.id, 'wallet'), findWallet(found.id, 'wallet')]);
  if (!mine || mine.status !== 'active') {
    throw new AppError('WALLET_UNAVAILABLE', 'Your wallet is unavailable right now.', 403);
  }
  if (!theirs || theirs.status !== 'active') {
    throw new AppError('PAYER_UNAVAILABLE', 'This person cannot pay right now.', 422);
  }

  const now = new Date();
  const open = and(eq(paymentRequests.status, 'requested'), gt(paymentRequests.expiresAt, now));
  const [[total], [pair]] = await Promise.all([
    db.select({ n: count() }).from(paymentRequests).where(and(eq(paymentRequests.requesterId, from.id), open)),
    db.select({ n: count() }).from(paymentRequests).where(and(eq(paymentRequests.requesterId, from.id), eq(paymentRequests.payerId, found.id), open)),
  ]);
  if ((total?.n ?? 0) >= REQUESTS.maxOpenPerRequester || (pair?.n ?? 0) >= REQUESTS.maxOpenPerPair) {
    throw new AppError('TOO_MANY_REQUESTS', 'You have too many open requests. Wait for a reply or cancel one.', 429);
  }

  const [created] = await db
    .insert(paymentRequests)
    .values({
      requesterId: from.id,
      payerId: found.id,
      amount: input.amount,
      note: input.note,
      idempotencyKey: input.idempotencyKey,
      requestHash,
      expiresAt: new Date(now.getTime() + REQUESTS.ttlSeconds * 1000),
    })
    .onConflictDoNothing({ target: [paymentRequests.requesterId, paymentRequests.idempotencyKey] })
    .returning();
  if (!created) {
    const raced = await findByRequester(from.id, input.idempotencyKey);
    if (!raced) throw new AppError('INTERNAL', 'Could not create this request.');
    return replay(raced);
  }

  await safely('request notification failed', () =>
    notify(found.id, {
      type: 'request.received',
      title: `${requesterView.name} requested ${formatNaira(input.amount, { hideZeroKobo: true })}`,
      body: 'Review the request',
    }),
  );
  return { request: serializeRequest(created, requesterView, payerView), replayed: false };
}

async function closeRequest(userId: string, id: string, side: 'payer' | 'requester', to: 'declined' | 'cancelled') {
  const found = await getRequestFor(userId, id);
  if (!found || found.side !== side) throw notFound();
  if (found.row.status === to) return found;
  if (found.row.status === 'paid') throw unavailable('This request has already been paid.');
  if (found.status !== 'requested') throw unavailable();

  const [updated] = await db
    .update(paymentRequests)
    .set({ status: to, resolvedAt: new Date() })
    .where(and(eq(paymentRequests.id, id), eq(paymentRequests.status, 'requested')))
    .returning();
  if (!updated) throw unavailable();

  if (to === 'declined') {
    await safely('decline notification failed', () =>
      notify(updated.requesterId, {
        type: 'request.declined',
        title: `${found.payer.name} declined your request for ${formatNaira(updated.amount, { hideZeroKobo: true })}`,
        body: 'No money was moved.',
      }),
    );
  }
  return { ...found, row: updated };
}

export const declineRequest = (userId: string, id: string) => closeRequest(userId, id, 'payer', 'declined');
export const cancelRequest = (userId: string, id: string) => closeRequest(userId, id, 'requester', 'cancelled');

async function userForSub(sub: string) {
  const [user] = await db
    .select({ id: payUsers.id, displayName: payUsers.displayName })
    .from(payUsers)
    .where(eq(payUsers.accountsSub, sub))
    .limit(1);
  if (!user) throw new AppError('USER_NOT_FOUND', 'We could not find that user.', 404);
  return user;
}

export async function getRequestSummaryForWallet(input: { product: string; sub: string; id: string }) {
  if (input.product !== 'wallet') throw new AppError('FORBIDDEN', 'This client cannot use Wallet requests.', 403);
  const user = await userForSub(input.sub);
  const found = await getRequestFor(user.id, input.id);
  if (!found || found.side !== 'payer') throw notFound();
  return serializeRequest(found.row, found.requester, found.payer);
}

function serializeTransfer(row: RequestRow, to: PersonView) {
  return {
    reference: row.transferReference,
    amountKobo: row.amount.toString(),
    currency: 'NGN' as const,
    note: row.note,
    recipient: to,
    completedAt: row.resolvedAt?.toISOString() ?? null,
  };
}

export async function approvePaymentRequest(input: { product: string; sub: string; id: string; pin: string }) {
  if (input.product !== 'wallet') throw new AppError('FORBIDDEN', 'This client cannot use Wallet requests.', 403);
  const user = await userForSub(input.sub);
  const found = await getRequestFor(user.id, input.id);
  if (!found || found.side !== 'payer') throw notFound();

  const { row, status } = found;
  if (status === 'paid') return { transfer: serializeTransfer(row, found.requester), replayed: true };
  if (status === 'declined') throw unavailable('This request was declined.');
  if (status === 'cancelled') throw unavailable('The requester cancelled this request.');
  if (status === 'expired') throw unavailable('This request has expired.');

  await assertUserActive(input.sub);
  const outcome = await transferBetweenUsers({
    product: 'wallet',
    sender: { id: user.id, name: user.displayName },
    recipient: { id: row.requesterId, name: found.requester.name },
    amount: row.amount,
    note: row.note,
    pin: input.pin,
    idempotency: { scope: user.id, key: `request:${row.id}` },
    sideEffects: true,
  });

  const [done] = await db
    .update(paymentRequests)
    .set({ status: 'paid', transferReference: outcome.reference, resolvedAt: new Date() })
    .where(and(eq(paymentRequests.id, row.id), inArray(paymentRequests.status, ['requested', 'declined', 'cancelled'])))
    .returning();
  const final = done ?? (await getRequestFor(user.id, row.id))?.row ?? row;
  return {
    transfer: serializeTransfer({ ...final, transferReference: final.transferReference ?? outcome.reference }, found.requester),
    replayed: outcome.replayed,
  };
}
