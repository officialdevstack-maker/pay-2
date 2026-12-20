import 'server-only';
import { and, eq } from 'drizzle-orm';
import { AppError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { assertUserActive } from '@/modules/service/deps';
import { db } from '@/server/db/client';
import { walletFundingAccounts } from '@/server/db/schema';
import { getVerifiedAccountDetails } from '@/server/accounts/identity';
import { getProvidersForMethod, isBrandSafe, ProviderError } from '@/server/providers';
import { getProvider } from '@/server/providers';
import { provisionUser } from '@/modules/service/users';

type ProviderId = 'flutterwave' | 'paymentpoint';

export async function ensureWalletFundingAccounts(input: {
  clientId: string;
  product: 'pay' | 'wallet';
  sub: string;
  name: string;
  email: string;
}) {
  if (input.product !== 'wallet') {
    throw new AppError('FORBIDDEN', 'This client cannot provision Wallet funding accounts.', 403);
  }
  try {
    await assertUserActive(input.sub);
  } catch (error) {
    if (error instanceof AppError && error.status === 503) {
      throw new AppError(
        'SERVICE_UNAVAILABLE',
        'Accounts could not verify account status.',
        503,
        { stage: 'account_status' },
        { cause: error },
      );
    }
    throw error;
  }
  const user = await provisionUser(input.sub);
  const providers = await getProvidersForMethod('bank_transfer');
  if (providers.length === 0) {
    throw new AppError('SERVICE_UNAVAILABLE', 'No bank-transfer provider is enabled.', 503);
  }

  const existingAccounts = await db
    .select()
    .from(walletFundingAccounts)
    .where(eq(walletFundingAccounts.userId, user.id));
  const existingByProvider = new Map(existingAccounts.map((account) => [account.provider, account]));
  const needsCreation = providers.filter((providerId) => {
    const existing = existingByProvider.get(providerId);
    return !existing || existing.status === 'failed';
  });

  if (needsCreation.length === 0) {
    return providers.map((providerId) => {
      const account = existingByProvider.get(providerId);
      if (!account) throw new AppError('INTERNAL', 'Could not load a funding account.');
      return publicAccount(account);
    });
  }

  let identity: Awaited<ReturnType<typeof getVerifiedAccountDetails>>;
  try {
    identity = await getVerifiedAccountDetails(input.sub);
  } catch (error) {
    if (error instanceof AppError && error.status === 503) {
      logger.error('Wallet funding verified-identity lookup failed.', { error });
      throw new AppError(
        'SERVICE_UNAVAILABLE',
        'Accounts could not provide verified identity details.',
        503,
        { stage: 'verified_identity' },
        { cause: error },
      );
    }
    throw error;
  }
  const name = identity.name ?? input.name.trim();
  const bvn = identity.bvn;
  if (!bvn || !name || !input.email.trim()) {
    throw new AppError(
      'VALIDATION_FAILED',
      'Verify your name and BVN in Spurs Accounts and add an email before creating funding accounts.',
      422,
    );
  }

  return Promise.all(providers.map(async (providerId: ProviderId) => {
    const [created] = await db
      .insert(walletFundingAccounts)
      .values({
        userId: user.id,
        clientId: input.clientId,
        provider: providerId,
      })
      .onConflictDoNothing({
        target: [walletFundingAccounts.userId, walletFundingAccounts.provider],
      })
      .returning();

    let reserved = created;
    if (!reserved) {
      const [existing] = await db
        .select()
        .from(walletFundingAccounts)
        .where(and(
          eq(walletFundingAccounts.userId, user.id),
          eq(walletFundingAccounts.provider, providerId),
        ))
        .limit(1);
      if (!existing) throw new AppError('INTERNAL', 'Could not load a funding account.');
      if (existing.status === 'failed') {
        const existingId = existing.id;
        const [reclaimed] = await db
          .update(walletFundingAccounts)
          .set({ status: 'creating', clientId: input.clientId, updatedAt: new Date() })
          .where(and(
            eq(walletFundingAccounts.id, existingId),
            eq(walletFundingAccounts.status, 'failed'),
          ))
          .returning();
        if (!reclaimed) {
          const [current] = await db
            .select()
            .from(walletFundingAccounts)
            .where(eq(walletFundingAccounts.id, existingId))
            .limit(1);
          if (!current) throw new AppError('INTERNAL', 'Could not reload a funding account.');
          return publicAccount(current);
        }
        reserved = reclaimed;
      } else {
        return publicAccount(existing);
      }
    }

    try {
      const account = await (await getProvider(providerId)).createFundingAccount({
        userRef: input.sub,
        name,
        email: input.email.trim(),
        bvn,
        phoneNumber: identity.phoneNumber ?? '',
      });
      if (
        !/^\d{8,20}$/.test(account.accountNumber) ||
        !account.accountName.trim() ||
        !account.bankName.trim() ||
        !isBrandSafe(account.accountName) ||
        !isBrandSafe(account.bankName)
      ) {
        throw new ProviderError('REJECTED', 'provider returned unsafe or invalid account details');
      }
      const [saved] = await db
        .update(walletFundingAccounts)
        .set({
          accountNumber: account.accountNumber,
          accountName: account.accountName,
          bankName: account.bankName,
          providerRef: account.providerRef,
          status: 'active',
          updatedAt: new Date(),
        })
        .where(eq(walletFundingAccounts.id, reserved.id))
        .returning();
      if (!saved) throw new AppError('INTERNAL', 'Could not save the funding account.');
      return publicAccount(saved);
    } catch (error) {
      const unknown =
        error instanceof ProviderError && ['TIMEOUT', 'UNAVAILABLE', 'UNKNOWN'].includes(error.kind);
      await db
        .update(walletFundingAccounts)
        .set({ status: unknown ? 'unknown' : 'failed', updatedAt: new Date() })
        .where(eq(walletFundingAccounts.id, reserved.id));
      logger.error('permanent Wallet funding account creation failed', {
        provider: providerId,
        userId: user.id,
        error,
      });
      return {
        provider: providerId,
        status: unknown ? 'unknown' as const : 'failed' as const,
        accountNumber: null,
        accountName: null,
        bankName: null,
      };
    }
  }));
}

function publicAccount(account: typeof walletFundingAccounts.$inferSelect) {
  return {
    provider: account.provider,
    status: account.status,
    accountNumber: account.accountNumber,
    accountName: account.accountName,
    bankName: account.bankName,
  };
}
