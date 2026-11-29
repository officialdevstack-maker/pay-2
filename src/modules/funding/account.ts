import 'server-only';
import { eq } from 'drizzle-orm';
import type { Kobo } from '@/lib/money';
import { AppError } from '@/lib/errors';
import { getVerifiedAccountDetails } from '@/server/accounts/identity';
import { db } from '@/server/db/client';
import { payUsers } from '@/server/db/schema';
import { getProvider } from '@/server/providers';

export interface FundingAccount {
  accountNumber: string;
  accountName: string;
  bankName: string;
  providerRef: string;
}

export async function requestFundingAccount(input: {
  reference: string;
  userId: string;
  amount: Kobo;
  expiresAt: Date;
}): Promise<FundingAccount> {
  const [user] = await db
    .select({ accountsSub: payUsers.accountsSub })
    .from(payUsers)
    .where(eq(payUsers.id, input.userId))
    .limit(1);
  if (!user) throw new AppError('USER_NOT_FOUND', 'We could not find that user.', 404);

  const provider = await getProvider();
  const accountDetails = {
    reference: input.reference,
    amount: input.amount,
    name: 'Spurs Wallet',
    expiresAt: input.expiresAt,
  };

  if (provider.driver === 'flutterwave' || provider.driver === 'paymentpoint') {
    const identity = await getVerifiedAccountDetails(user.accountsSub);
    if (provider.driver === 'flutterwave' && (!identity.bvn || !identity.name)) {
      throw new AppError(
        'VALIDATION_FAILED',
        'Verify your BVN and name in Spurs Accounts before requesting bank transfer instructions.',
        422,
      );
    }
    if (provider.driver === 'paymentpoint' && (!identity.name || !identity.phoneNumber)) {
      throw new AppError(
        'VALIDATION_FAILED',
        'Complete your verified name and phone number in Spurs Accounts before requesting bank transfer instructions.',
        422,
      );
    }
    return provider.createCheckoutAccount({
      ...accountDetails,
      bvn: identity.bvn ?? undefined,
      customerName: identity.name ?? undefined,
      phoneNumber: identity.phoneNumber ?? undefined,
    });
  }

  return provider.createCheckoutAccount(accountDetails);
}
