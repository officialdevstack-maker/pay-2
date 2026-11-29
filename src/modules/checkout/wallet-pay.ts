import 'server-only';
import { createHash } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { AppError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { hasClaim } from '@/modules/ledger';
import { assertDebitAllowed, verifyPin, type Product } from '@/modules/wallet';
import { db } from '@/server/db/client';
import { payUsers } from '@/server/db/schema';
import { beginCheckoutAttempt, resolveCheckoutAttempt } from './attempts';
import { assertUserActive } from './deps';
import { settleSession } from './settle';
import { getCheckoutStatus, getSessionForCheckout } from './view';

async function requireWalletCustomer(product: Product, sub: string) {
  if (product !== 'wallet') throw new AppError('FORBIDDEN', 'This client cannot pay from Wallet.', 403);
  const [user] = await db.select({ id: payUsers.id }).from(payUsers).where(eq(payUsers.accountsSub, sub)).limit(1);
  if (!user) throw new AppError('USER_NOT_FOUND', 'We could not find that user.', 404);
  await assertUserActive(sub);
  return user;
}

/** What Wallet shows the customer before asking for a PIN. Merchant and amount come from Pay. */
export async function getCheckoutSummaryForWallet(input: { product: Product; sessionId: string; sub: string }) {
  const user = await requireWalletCustomer(input.product, input.sub);
  const found = await getSessionForCheckout(input.sessionId, user.id);
  if (!found) throw new AppError('CHECKOUT_NOT_FOUND', 'We could not find that checkout session.', 404);
  const { session, merchant } = found;
  return {
    reference: session.reference,
    merchantName: merchant.name,
    description: session.description,
    amountKobo: session.amount.toString(),
    currency: 'NGN' as const,
    status: await getCheckoutStatus(session),
    expiresAt: session.expiresAt.toISOString(),
  };
}

export async function payCheckoutWithWallet(input: {
  product: Product;
  sessionId: string;
  sub: string;
  pin: string;
  idempotencyKey: string;
}): Promise<{ payment: { reference: string; status: 'paid' }; replayed: boolean }> {
  const user = await requireWalletCustomer(input.product, input.sub);

  const found = await getSessionForCheckout(input.sessionId, user.id);
  if (!found) throw new AppError('CHECKOUT_NOT_FOUND', 'We could not find that checkout session.', 404);
  const { session } = found;
  const status = await getCheckoutStatus(session);
  if (status !== 'open' && status !== 'pending' && status !== 'paid') {
    throw new AppError('CHECKOUT_UNAVAILABLE', 'This checkout is no longer available.', 409);
  }

  await verifyPin(user.id, 'wallet', input.pin);

  const { attempt, replayed } = await beginCheckoutAttempt({
    sessionId: session.id,
    userId: user.id,
    method: 'wallet',
    idempotencyKey: input.idempotencyKey,
    requestHash: createHash('sha256').update(`wallet:${session.id}`).digest('hex'),
  });
  const payment = { reference: session.reference, status: 'paid' as const };
  if (attempt.status === 'succeeded') return { payment, replayed: true };
  if (attempt.status === 'failed') {
    throw new AppError('CHECKOUT_PAYMENT_FAILED', 'This payment attempt could not be completed. Start a new attempt.', 422);
  }

  const scope = `checkout:${session.id}`;
  const key = `wallet:${attempt.id}`;
  try {
    const settled = await db.transaction(async (tx) => {
      const alreadyApplied = await hasClaim(scope, key, tx);
      const { ledgerAccountId } = await assertDebitAllowed(tx, {
        userId: user.id,
        product: 'wallet',
        amount: session.amount,
        enforceLimits: !alreadyApplied,
      });
      const result = await settleSession(session.id, key, tx, 'wallet', { sourceAccountId: ledgerAccountId });
      await resolveCheckoutAttempt(attempt.id, { status: 'succeeded' }, tx);
      return result;
    });
    return { payment, replayed: replayed || settled.replayed };
  } catch (error) {
    const declined = error instanceof AppError && error.status < 500;
    try {
      await resolveCheckoutAttempt(
        attempt.id,
        declined
          ? { status: 'failed', failureCode: (error as AppError).code }
          : { status: 'unknown', failureCode: 'WALLET_DEBIT_ERROR' },
      );
    } catch (resolveError) {
      logger.error('could not resolve wallet checkout attempt', { attemptId: attempt.id, error: resolveError });
    }
    throw error;
  }
}
