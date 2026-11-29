import 'server-only';
import { sql } from 'drizzle-orm';
import { AppError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { hasClaim, post } from '@/modules/ledger';
import { ensureWallet } from '@/modules/wallet';
import { db, type Tx } from '@/server/db/client';
import { beneficiaries } from '@/server/db/schema';
import { assertCanSend, notifyTransfer, verifyTransactionPin } from './deps';
import type { TransferCommand, TransferOutcome } from './types';

async function rememberRecipient(tx: Tx, ownerId: string, recipientId: string): Promise<void> {
  await tx
    .insert(beneficiaries)
    .values({ ownerId, recipientId })
    .onConflictDoUpdate({
      target: [beneficiaries.ownerId, beneficiaries.recipientId],
      set: { lastSentAt: new Date(), sendCount: sql`${beneficiaries.sendCount} + 1` },
    });
}

export async function transferBetweenUsers(command: TransferCommand): Promise<TransferOutcome> {
  const { product, sender, recipient, amount, idempotency } = command;
  if (amount <= 0n) throw new AppError('VALIDATION_FAILED', 'Enter an amount above ₦0.', 422);
  if (recipient.id === sender.id) {
    throw new AppError('SELF_TRANSFER', 'You cannot send money to yourself.', 422);
  }

  await verifyTransactionPin(sender.id, command.pin, product);
  const [from, to] = await Promise.all([
    ensureWallet(sender.id, product),
    ensureWallet(recipient.id, product),
  ]);
  if (from.status !== 'active') {
    throw new AppError('WALLET_UNAVAILABLE', 'Your wallet is unavailable right now.', 403);
  }
  if (to.status !== 'active') {
    throw new AppError('RECIPIENT_UNAVAILABLE', 'This person cannot receive money right now.', 422);
  }

  const posted = await db.transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${idempotency.scope}), hashtext(${idempotency.key}))`,
    );
    const alreadyApplied = await hasClaim(idempotency.scope, idempotency.key, tx);
    if (!alreadyApplied) {
      await assertCanSend(tx, {
        userId: sender.id,
        recipientUserId: recipient.id,
        product,
        amount,
      });
    }

    const result = await post(
      {
        type: 'transfer',
        idempotency,
        entries: [
          { accountId: from.ledgerAccountId, direction: 'debit', amount },
          { accountId: to.ledgerAccountId, direction: 'credit', amount },
        ],
        metadata: { sender: sender.id, recipient: recipient.id, note: command.note },
      },
      tx,
    );
    if (!result.replayed && command.sideEffects) await rememberRecipient(tx, sender.id, recipient.id);
    return result;
  });

  if (command.sideEffects && !posted.replayed) {
    try {
      await notifyTransfer({
        reference: posted.reference,
        amount,
        senderId: sender.id,
        senderName: sender.name,
        recipientId: recipient.id,
        recipientName: recipient.name ?? 'a Spurs Pay user',
      });
    } catch (error) {
      logger.error('transfer notification failed', { reference: posted.reference, error });
    }
  }

  return { reference: posted.reference, createdAt: posted.createdAt, replayed: posted.replayed };
}
