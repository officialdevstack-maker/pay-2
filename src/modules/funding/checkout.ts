import 'server-only';
import { createHash } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { AppError } from '@/lib/errors';
import { newReference } from '@/lib/ids';
import { FUNDING } from '@/config/funding';
import { assertUserActive } from '@/modules/service/deps';
import { findUser, provisionUser } from '@/modules/service/users';
import { getVerifiedAccountDetails } from '@/server/accounts/identity';
import { db } from '@/server/db/client';
import { walletCheckoutAttempts } from '@/server/db/schema';
import { getAdminPayConfig, getPayPolicyConfig } from '@/server/admin-config';
import { getProvider, getProvidersForMethod, ProviderError } from '@/server/providers';

type CheckoutMethod = 'card' | 'ussd';

const requestHash = (amount: bigint, method: CheckoutMethod) =>
  createHash('sha256').update(JSON.stringify([amount.toString(), method])).digest('hex');

export async function startWalletCheckout(input: {
  clientId: string;
  product: 'pay' | 'wallet';
  sub: string;
  name: string;
  email: string;
  amount: bigint;
  method: CheckoutMethod;
  idempotencyKey: string;
}) {
  if (input.product !== 'wallet') {
    throw new AppError('FORBIDDEN', 'This client cannot create Wallet top-ups.', 403);
  }
  if (input.amount < FUNDING.minAmountKobo || input.amount > FUNDING.maxAmountKobo) {
    throw new AppError('VALIDATION_FAILED', 'This amount is outside the funding limits.', 422, {
      fields: ['amountKobo'],
    });
  }
  const { checkout } = await getPayPolicyConfig();
  if (input.amount > checkout.maxAmountKobo) {
    throw new AppError('VALIDATION_FAILED', 'This amount is outside the checkout limits.', 422, {
      fields: ['amountKobo'],
    });
  }
  await assertUserActive(input.sub);
  const user = await provisionUser(input.sub);
  const hash = requestHash(input.amount, input.method);

  const [created] = await db
    .insert(walletCheckoutAttempts)
    .values({
      userId: user.id,
      clientId: input.clientId,
      provider: 'flutterwave',
      method: input.method,
      amount: input.amount,
      reference: newReference(),
      idempotencyKey: input.idempotencyKey,
      requestHash: hash,
    })
    .onConflictDoNothing({
      target: [
        walletCheckoutAttempts.clientId,
        walletCheckoutAttempts.userId,
        walletCheckoutAttempts.idempotencyKey,
      ],
    })
    .returning();

  if (!created) {
    const [existing] = await db
      .select()
      .from(walletCheckoutAttempts)
      .where(and(
        eq(walletCheckoutAttempts.clientId, input.clientId),
        eq(walletCheckoutAttempts.userId, user.id),
        eq(walletCheckoutAttempts.idempotencyKey, input.idempotencyKey),
      ))
      .limit(1);
    if (!existing || existing.requestHash !== hash) {
      throw new AppError('IDEMPOTENCY_MISMATCH', 'This request key was already used for a different request.', 409);
    }
    if (existing.status === 'pending' && existing.checkoutUrl) {
      return { reference: existing.reference, checkoutUrl: existing.checkoutUrl, replayed: true };
    }
    if (existing.status === 'creating') {
      throw new AppError('FUNDING_IN_PROGRESS', 'Your checkout is still being prepared.', 409, {
        reference: existing.reference,
      });
    }
    throw new AppError('FUNDING_ATTEMPT_UNKNOWN', 'Check this top-up status before starting another checkout.', 409, {
      reference: existing.reference,
    });
  }

  try {
    const assigned = await getProvidersForMethod(input.method);
    if (!assigned.includes('flutterwave')) {
      throw new AppError('SERVICE_UNAVAILABLE', 'No provider is enabled for this payment method.', 503);
    }
    const provider = await getProvider('flutterwave');
    if (!provider.createHostedCheckout) {
      throw new AppError('SERVICE_UNAVAILABLE', 'Hosted checkout is not available for this provider.', 503);
    }
    const config = await getAdminPayConfig();
    const walletUrl = config.PAY_WALLET_APP_URL?.trim();
    if (!walletUrl) throw new AppError('SERVICE_UNAVAILABLE', 'Wallet return URL is not configured.', 503);
    const identity = await getVerifiedAccountDetails(input.sub);
    const returnUrl = new URL('/dashboard/topup/return', walletUrl);
    returnUrl.searchParams.set('ref', created.reference);
    const checkout = await provider.createHostedCheckout({
      reference: created.reference,
      amount: input.amount,
      method: input.method,
      name: identity.name ?? input.name,
      email: input.email,
      returnUrl: returnUrl.toString(),
    });
    const [saved] = await db
      .update(walletCheckoutAttempts)
      .set({ checkoutUrl: checkout.checkoutUrl, status: 'pending' })
      .where(eq(walletCheckoutAttempts.id, created.id))
      .returning();
    if (!saved) throw new AppError('INTERNAL', 'Could not save this checkout.');
    return { reference: saved.reference, checkoutUrl: saved.checkoutUrl!, replayed: false };
  } catch (error) {
    const unknown =
      error instanceof ProviderError && ['TIMEOUT', 'UNAVAILABLE', 'UNKNOWN'].includes(error.kind);
    await db
      .update(walletCheckoutAttempts)
      .set({ status: unknown ? 'unknown' : 'failed', resolvedAt: new Date() })
      .where(eq(walletCheckoutAttempts.id, created.id));
    throw error;
  }
}

export async function getWalletCheckoutStatus(input: {
  clientId: string;
  product: 'pay' | 'wallet';
  sub: string;
  reference: string;
}) {
  if (input.product !== 'wallet') {
    throw new AppError('FORBIDDEN', 'This client cannot inspect Wallet top-ups.', 403);
  }
  const user = await findUser(input.sub);
  const [attempt] = await db
    .select({
      amount: walletCheckoutAttempts.amount,
      status: walletCheckoutAttempts.status,
    })
    .from(walletCheckoutAttempts)
    .where(and(
      eq(walletCheckoutAttempts.clientId, input.clientId),
      eq(walletCheckoutAttempts.userId, user.id),
      eq(walletCheckoutAttempts.reference, input.reference),
    ))
    .limit(1);
  if (!attempt) return { status: 'not_found' as const };
  return { status: attempt.status, amountKobo: attempt.amount.toString() };
}
