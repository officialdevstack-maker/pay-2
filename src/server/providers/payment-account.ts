import 'server-only';
import { eq } from 'drizzle-orm';
import { AppError } from '@/lib/errors';
import type { Kobo } from '@/lib/money';
import { getVerifiedAccountDetails } from '@/server/accounts/identity';
import { db } from '@/server/db/client';
import { payUsers } from '@/server/db/schema';
import { getProvider } from './index';
import type { FundingAccount, IdentityField } from './types';

const LABEL: Record<IdentityField, string> = { bvn: 'BVN', name: 'name', phone: 'phone number' };

export async function createPaymentAccount(input: {
  userId: string;
  reference: string;
  amount: Kobo;
  name: string;
  expiresAt: Date;
}): Promise<FundingAccount> {
  const provider = await getProvider();
  const base = {
    reference: input.reference,
    amount: input.amount,
    name: input.name,
    expiresAt: input.expiresAt,
  };
  if (provider.requiredIdentity.length === 0) return provider.createCheckoutAccount(base);

  const [user] = await db
    .select({ accountsSub: payUsers.accountsSub })
    .from(payUsers)
    .where(eq(payUsers.id, input.userId))
    .limit(1);
  if (!user) throw new AppError('USER_NOT_FOUND', 'We could not find that user.', 404);

  const identity = await getVerifiedAccountDetails(user.accountsSub);
  const have: Record<IdentityField, string | null> = {
    bvn: identity.bvn,
    name: identity.name,
    phone: identity.phoneNumber,
  };
  const missing = provider.requiredIdentity.filter((field) => !have[field]);
  if (missing.length > 0) {
    throw new AppError(
      'VALIDATION_FAILED',
      `Verify your ${missing.map((field) => LABEL[field]).join(' and ')} in Spurs Accounts before requesting bank transfer instructions.`,
      422,
    );
  }

  const needs = (field: IdentityField) => provider.requiredIdentity.includes(field);
  return provider.createCheckoutAccount({
    ...base,
    ...(needs('bvn') && have.bvn ? { bvn: have.bvn } : {}),
    ...(needs('name') && have.name ? { customerName: have.name } : {}),
    ...(needs('phone') && have.phone ? { phoneNumber: have.phone } : {}),
  });
}
