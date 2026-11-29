import 'server-only';
import { createHash } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { FUNDING } from '@/config/funding';
import { AppError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { newReference } from '@/lib/ids';
import { rateLimit } from '@/lib/rate-limit';
import { assertUserActive } from '@/modules/service/deps';
import { findWallet } from '@/modules/wallet';
import { db } from '@/server/db/client';
import { fundingRequests, payUsers } from '@/server/db/schema';
import { isBrandSafe, ProviderError } from '@/server/providers';
import { requestFundingAccount } from './account';

type Product = 'pay' | 'wallet';
type FundingRow = typeof fundingRequests.$inferSelect;
type FundingStatus = 'pending' | 'credited' | 'failed' | 'unknown';

const requestHash = (product: Product, amount: bigint) =>
  createHash('sha256').update(JSON.stringify([product, amount.toString()])).digest('hex');

const unavailable = (fundingId: string) =>
  new AppError('FUNDING_UNAVAILABLE', 'Bank transfer funding is unavailable right now. Start a new request.', 409, {
    fundingId,
  });

function transferOf(row: FundingRow) {
  if (!row.accountNumber || !row.accountName || !row.bankName) {
    throw unavailable(row.id);
  }
  return {
    fundingId: row.id,
    transfer: {
      accountNumber: row.accountNumber,
      accountName: row.accountName,
      bankName: row.bankName,
      expiresAt: row.expiresAt.toISOString(),
    },
  };
}

function existingRequest(row: FundingRow, hash: string) {
  if (row.requestHash !== hash) {
    throw new AppError('IDEMPOTENCY_MISMATCH', 'This request key was already used for a different request.', 409);
  }
  if (row.status === 'creating') {
    throw new AppError('FUNDING_IN_PROGRESS', 'Your bank transfer details are still being prepared.', 409, {
      fundingId: row.id,
    });
  }
  if (row.status === 'unknown') {
    throw new AppError(
      'FUNDING_ATTEMPT_UNKNOWN',
      'We could not confirm whether your bank transfer details were created. Check the funding status before retrying.',
      409,
      { fundingId: row.id },
    );
  }
  if (row.status === 'failed' || row.expiresAt <= new Date()) throw unavailable(row.id);
  return { ...transferOf(row), replayed: true };
}

export async function startFunding(input: {
  clientId: string;
  product: Product;
  sub: string;
  amount: bigint;
  idempotencyKey: string;
}) {
  if (input.product !== 'wallet') {
    throw new AppError('FORBIDDEN', 'This client cannot use Wallet funding.', 403);
  }
  if (input.amount <= 0n) {
    throw new AppError('VALIDATION_FAILED', 'Funding amount must be positive whole kobo.', 422, {
      fields: ['amountKobo'],
    });
  }
  if (input.amount < FUNDING.minAmountKobo || input.amount > FUNDING.maxAmountKobo) {
    throw new AppError('VALIDATION_FAILED', 'This amount is outside the funding limits.', 422, {
      fields: ['amountKobo'],
    });
  }

  const [user] = await db
    .select({ id: payUsers.id })
    .from(payUsers)
    .where(eq(payUsers.accountsSub, input.sub))
    .limit(1);
  if (!user) throw new AppError('USER_NOT_FOUND', 'We could not find that user.', 404);
  await assertUserActive(input.sub);

  const wallet = await findWallet(user.id, 'wallet');
  if (!wallet || wallet.status !== 'active') {
    throw new AppError('WALLET_UNAVAILABLE', 'Your wallet is unavailable right now.', 403);
  }
  await rateLimit('funding_create', user.id);

  const hash = requestHash(input.product, input.amount);
  const [created] = await db
    .insert(fundingRequests)
    .values({
      userId: user.id,
      clientId: input.clientId,
      product: 'wallet',
      amount: input.amount,
      reference: newReference(),
      idempotencyKey: input.idempotencyKey,
      requestHash: hash,
      expiresAt: new Date(Date.now() + FUNDING.accountTtlSeconds * 1000),
    })
    .onConflictDoNothing({
      target: [fundingRequests.clientId, fundingRequests.userId, fundingRequests.idempotencyKey],
    })
    .returning();

  if (!created) {
    const [existing] = await db
      .select()
      .from(fundingRequests)
      .where(
        and(
          eq(fundingRequests.clientId, input.clientId),
          eq(fundingRequests.userId, user.id),
          eq(fundingRequests.idempotencyKey, input.idempotencyKey),
        ),
      )
      .limit(1);
    if (!existing) throw new AppError('INTERNAL', 'Could not start this funding request.');
    return existingRequest(existing, hash);
  }

  let account;
  try {
    account = await requestFundingAccount({
      userId: user.id,
      reference: created.reference,
      amount: created.amount,
      expiresAt: created.expiresAt,
    });
  } catch (error) {
    const unknown =
      error instanceof ProviderError && ['TIMEOUT', 'UNAVAILABLE', 'UNKNOWN'].includes(error.kind);
    await db
      .update(fundingRequests)
      .set({ status: unknown ? 'unknown' : 'failed', resolvedAt: new Date() })
      .where(and(eq(fundingRequests.id, created.id), eq(fundingRequests.status, 'creating')));

    if (error instanceof AppError) throw error;
    logger.error('funding account creation failed', {
      fundingId: created.id,
      kind: error instanceof ProviderError ? error.kind : 'UNKNOWN',
      error,
    });
    if (unknown) {
      throw new AppError(
        'FUNDING_ATTEMPT_UNKNOWN',
        'We could not confirm whether your bank transfer details were created. Check the funding status before retrying.',
        503,
        { fundingId: created.id },
      );
    }
    throw new AppError('FUNDING_UNAVAILABLE', 'Bank transfer funding is unavailable right now.', 503, {
      fundingId: created.id,
    });
  }

  if (
    !/^\d{8,20}$/.test(account.accountNumber) ||
    !account.accountName.trim() ||
    !account.bankName.trim() ||
    !isBrandSafe(account.accountName) ||
    !isBrandSafe(account.bankName)
  ) {
    logger.error('funding account refused: unsafe or invalid display fields', { fundingId: created.id });
    await db
      .update(fundingRequests)
      .set({ status: 'failed', resolvedAt: new Date() })
      .where(and(eq(fundingRequests.id, created.id), eq(fundingRequests.status, 'creating')));
    throw new AppError('SERVICE_UNAVAILABLE', 'This service is temporarily unavailable. Try again shortly.', 503);
  }

  const [saved] = await db
    .update(fundingRequests)
    .set({
      status: 'pending',
      accountNumber: account.accountNumber,
      accountName: account.accountName,
      bankName: account.bankName,
      providerRef: account.providerRef,
    })
    .where(and(eq(fundingRequests.id, created.id), eq(fundingRequests.status, 'creating')))
    .returning();
  if (!saved) throw unavailable(created.id);
  return { ...transferOf(saved), replayed: false };
}

export async function getFundingStatus(input: {
  clientId: string;
  product: Product;
  sub: string;
  fundingId: string;
}): Promise<{ status: FundingStatus }> {
  if (input.product !== 'wallet') {
    throw new AppError('FORBIDDEN', 'This client cannot use Wallet funding.', 403);
  }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.fundingId)) {
    return { status: 'unknown' };
  }

  const [user] = await db
    .select({ id: payUsers.id })
    .from(payUsers)
    .where(eq(payUsers.accountsSub, input.sub))
    .limit(1);
  if (!user) return { status: 'unknown' };

  const [row] = await db
    .select({ status: fundingRequests.status, expiresAt: fundingRequests.expiresAt })
    .from(fundingRequests)
    .where(
      and(
        eq(fundingRequests.id, input.fundingId),
        eq(fundingRequests.userId, user.id),
        eq(fundingRequests.clientId, input.clientId),
        eq(fundingRequests.product, 'wallet'),
      ),
    )
    .limit(1);
  if (!row) return { status: 'unknown' };
  if (row.status === 'creating') return { status: 'pending' };
  if (row.status === 'pending' && row.expiresAt <= new Date()) return { status: 'failed' };
  return { status: row.status };
}
