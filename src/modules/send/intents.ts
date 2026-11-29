import 'server-only';
import { createHash } from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { SEND } from '@/config/send';
import { env } from '@/env';
import { AppError } from '@/lib/errors';
import { rateLimit } from '@/lib/rate-limit';
import { checkTag } from '@/lib/tag';
import { transferBetweenUsers } from '@/modules/transfers';
import { checkWalletFunds } from '@/modules/wallet-client';
import { findWallet } from '@/modules/wallet';
import { db } from '@/server/db/client';
import { payUsers, transferIntents } from '@/server/db/schema';
import { assertUserActive } from './deps';
import type { CreateIntentInput } from './input';

export type IntentRow = typeof transferIntents.$inferSelect;
export type IntentStatus = 'open' | 'completed' | 'cancelled' | 'expired';
export interface RecipientView {
  name: string;
  tag: string;
}

const intentNotFound = () => new AppError('INTENT_NOT_FOUND', 'We could not find that transfer.', 404);
const recipientNotFound = () => new AppError('RECIPIENT_NOT_FOUND', 'We could not find that tag.', 404);
const displayName = (row: { tag: string; displayName: string | null }) => row.displayName ?? `@${row.tag}`;

export const statusOf = (row: IntentRow, now = new Date()): IntentStatus =>
  row.status === 'open' && row.expiresAt <= now ? 'expired' : row.status;

export function approvalUrl(id: string): string {
  const url = new URL(env.WALLET_SEND_APPROVAL_URL);
  url.searchParams.set('intent', id);
  return url.toString();
}

export function serializeIntent(row: IntentRow, recipient: RecipientView) {
  return {
    id: row.id,
    status: statusOf(row),
    amountKobo: row.amount.toString(),
    currency: 'NGN' as const,
    note: row.note,
    recipient,
    expiresAt: row.expiresAt.toISOString(),
    approvalUrl: approvalUrl(row.id),
  };
}

function serializeTransfer(row: IntentRow, recipient: RecipientView) {
  return {
    reference: row.transferReference,
    amountKobo: row.amount.toString(),
    currency: 'NGN' as const,
    note: row.note,
    recipient,
    completedAt: row.completedAt?.toISOString() ?? null,
  };
}

async function findBySender(senderId: string, key: string) {
  const [row] = await db
    .select()
    .from(transferIntents)
    .where(and(eq(transferIntents.senderId, senderId), eq(transferIntents.idempotencyKey, key)))
    .limit(1);
  return row;
}

export async function createTransferIntent(sender: { id: string }, input: CreateIntentInput) {
  if (!env.WALLET_SEND_APPROVAL_URL) {
    throw new AppError('SERVICE_UNAVAILABLE', 'Sending money is not available right now.', 503);
  }
  await rateLimit('send_intent', sender.id);

  const checked = checkTag(input.recipientTag);
  if (!checked.ok) throw recipientNotFound();
  const [found] = await db
    .select({ id: payUsers.id, tag: payUsers.tag, displayName: payUsers.displayName })
    .from(payUsers)
    .where(eq(payUsers.tag, checked.tag))
    .limit(1);
  if (!found?.tag) throw recipientNotFound();
  if (found.id === sender.id) throw new AppError('SELF_TRANSFER', 'You cannot send money to yourself.', 422);
  const recipient: RecipientView = { name: displayName({ tag: found.tag, displayName: found.displayName }), tag: found.tag };

  const requestHash = createHash('sha256')
    .update(JSON.stringify([found.id, input.amount.toString(), input.note]))
    .digest('hex');
  const replay = (row: IntentRow) => {
    if (row.requestHash !== requestHash) {
      throw new AppError('IDEMPOTENCY_MISMATCH', 'This request key was already used for a different request.', 409);
    }
    return { intent: serializeIntent(row, recipient), replayed: true };
  };

  const existing = await findBySender(sender.id, input.idempotencyKey);
  if (existing) return replay(existing);

  const [senderWallet, recipientWallet] = await Promise.all([
    findWallet(sender.id, 'wallet'),
    findWallet(found.id, 'wallet'),
  ]);
  if (!senderWallet || senderWallet.status !== 'active') {
    throw new AppError('WALLET_UNAVAILABLE', 'Your wallet is unavailable right now.', 403);
  }
  if (!recipientWallet || recipientWallet.status !== 'active') {
    throw new AppError('RECIPIENT_UNAVAILABLE', 'This person cannot receive money right now.', 422);
  }

  const funds = await checkWalletFunds({ userId: sender.id, amount: input.amount });
  if (funds.status === 'insufficient') {
    throw new AppError('INSUFFICIENT_FUNDS', 'Insufficient balance.', 422, { fields: ['amount'] });
  }

  const [created] = await db
    .insert(transferIntents)
    .values({
      senderId: sender.id,
      recipientId: found.id,
      amount: input.amount,
      note: input.note,
      idempotencyKey: input.idempotencyKey,
      requestHash,
      expiresAt: new Date(Date.now() + SEND.intentTtlSeconds * 1000),
    })
    .onConflictDoNothing({ target: [transferIntents.senderId, transferIntents.idempotencyKey] })
    .returning();
  if (created) return { intent: serializeIntent(created, recipient), replayed: false };

  const raced = await findBySender(sender.id, input.idempotencyKey);
  if (!raced) throw new AppError('INTERNAL', 'Could not start this transfer.');
  return replay(raced);
}

export async function getIntentForSender(userId: string, id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const [found] = await db
    .select({ row: transferIntents, tag: payUsers.tag, displayName: payUsers.displayName })
    .from(transferIntents)
    .innerJoin(payUsers, eq(payUsers.id, transferIntents.recipientId))
    .where(and(eq(transferIntents.id, id), eq(transferIntents.senderId, userId)))
    .limit(1);
  if (!found?.tag) return null;
  const recipient: RecipientView = { name: displayName({ tag: found.tag, displayName: found.displayName }), tag: found.tag };
  return { row: found.row, recipient, status: statusOf(found.row) };
}

export async function cancelTransferIntent(userId: string, id: string): Promise<void> {
  const found = await getIntentForSender(userId, id);
  if (!found) throw intentNotFound();
  if (found.status === 'cancelled') return;
  if (found.status === 'completed') {
    throw new AppError('INTENT_UNAVAILABLE', 'This transfer has already been sent.', 409);
  }
  await db
    .update(transferIntents)
    .set({ status: 'cancelled' })
    .where(
      and(eq(transferIntents.id, id), eq(transferIntents.senderId, userId), eq(transferIntents.status, 'open')),
    );
}

async function userIdForSub(sub: string) {
  const [user] = await db
    .select({ id: payUsers.id, displayName: payUsers.displayName })
    .from(payUsers)
    .where(eq(payUsers.accountsSub, sub))
    .limit(1);
  if (!user) throw new AppError('USER_NOT_FOUND', 'We could not find that user.', 404);
  return user;
}

export async function getIntentSummaryForWallet(input: { product: string; sub: string; id: string }) {
  if (input.product !== 'wallet') throw new AppError('FORBIDDEN', 'This client cannot use Wallet transfers.', 403);
  const user = await userIdForSub(input.sub);
  const found = await getIntentForSender(user.id, input.id);
  if (!found) throw intentNotFound();
  const intent = serializeIntent(found.row, found.recipient);
  return {
    id: intent.id,
    status: intent.status,
    amountKobo: intent.amountKobo,
    currency: intent.currency,
    note: intent.note,
    recipient: intent.recipient,
    expiresAt: intent.expiresAt,
  };
}

export async function approveTransferIntent(input: { product: string; sub: string; id: string; pin: string }) {
  if (input.product !== 'wallet') throw new AppError('FORBIDDEN', 'This client cannot use Wallet transfers.', 403);
  const user = await userIdForSub(input.sub);
  const found = await getIntentForSender(user.id, input.id);
  if (!found) throw intentNotFound();

  const { row, recipient, status } = found;
  if (status === 'completed') return { transfer: serializeTransfer(row, recipient), replayed: true };
  if (status === 'cancelled') throw new AppError('INTENT_UNAVAILABLE', 'This transfer was cancelled.', 409);
  if (status === 'expired') {
    throw new AppError('INTENT_UNAVAILABLE', 'This transfer has expired. Start a new one.', 409);
  }

  await assertUserActive(input.sub);

  const outcome = await transferBetweenUsers({
    product: 'wallet',
    sender: { id: user.id, name: user.displayName },
    recipient: { id: row.recipientId, name: recipient.name },
    amount: row.amount,
    note: row.note,
    pin: input.pin,
    idempotency: { scope: user.id, key: `intent:${row.id}` },
    sideEffects: true,
  });

  const [done] = await db
    .update(transferIntents)
    .set({ status: 'completed', transferReference: outcome.reference, completedAt: new Date() })
    .where(and(eq(transferIntents.id, row.id), inArray(transferIntents.status, ['open', 'cancelled'])))
    .returning();
  const final = done ?? (await getIntentForSender(user.id, row.id))?.row ?? row;

  return {
    transfer: serializeTransfer(
      { ...final, transferReference: final.transferReference ?? outcome.reference },
      recipient,
    ),
    replayed: outcome.replayed,
  };
}
