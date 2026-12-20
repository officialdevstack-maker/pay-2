import 'server-only';
import { createHash } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { AppError } from '@/lib/errors';
import { db } from '@/server/db/client';
import { walletActivityEvents } from '@/server/db/schema';
import { provisionUser } from './users';

export interface WalletActivityInput {
  sub: string;
  reference: string;
  asset: string;
  decimals: number;
  direction: 'credit' | 'debit';
  amountMinor: string;
  source: string;
  relatedRef?: string | null;
  description?: string | null;
  occurredAt: string;
}

function hashPayload(input: WalletActivityInput): string {
  return createHash('sha256')
    .update(JSON.stringify([
      input.sub,
      input.reference,
      input.asset,
      input.decimals,
      input.direction,
      input.amountMinor,
      input.source,
      input.relatedRef ?? null,
      input.description ?? null,
      input.occurredAt,
    ]))
    .digest('hex');
}

export async function recordWalletActivity(
  clientId: string,
  input: WalletActivityInput,
): Promise<{ recorded: boolean }> {
  const { id: userId } = await provisionUser(input.sub);
  const payloadHash = hashPayload(input);
  const key = and(
    eq(walletActivityEvents.clientId, clientId),
    eq(walletActivityEvents.externalReference, input.reference),
  );
  const [existing] = await db
    .select({ payloadHash: walletActivityEvents.payloadHash })
    .from(walletActivityEvents)
    .where(key)
    .limit(1);

  if (existing) {
    if (existing.payloadHash !== payloadHash) {
      throw new AppError('CONFLICT', 'This Wallet reference was already recorded with different details.');
    }
    return { recorded: false };
  }

  await db
    .insert(walletActivityEvents)
    .values({
      clientId,
      userId,
      externalReference: input.reference,
      asset: input.asset,
      decimals: input.decimals,
      direction: input.direction,
      amountMinor: input.amountMinor,
      source: input.source,
      relatedReference: input.relatedRef ?? null,
      description: input.description ?? null,
      occurredAt: new Date(input.occurredAt),
      payloadHash,
    })
    .onConflictDoNothing({
      target: [walletActivityEvents.clientId, walletActivityEvents.externalReference],
    });

  const [saved] = await db
    .select({ payloadHash: walletActivityEvents.payloadHash })
    .from(walletActivityEvents)
    .where(key)
    .limit(1);
  if (!saved) throw new AppError('INTERNAL', 'Wallet activity could not be recorded.');
  if (saved.payloadHash !== payloadHash) {
    throw new AppError('CONFLICT', 'This Wallet reference was already recorded with different details.');
  }
  return { recorded: true };
}
