import 'server-only';
import { eq } from 'drizzle-orm';
import type { Kobo } from '@/lib/money';
import { createPaymentAccount } from '@/server/providers/payment-account';
import type { FundingAccount } from '@/server/providers/types';

export type { FundingAccount };

export async function requestFundingAccount(input: {
  reference: string;
  userId: string;
  amount: Kobo;
  expiresAt: Date;
}): Promise<FundingAccount> {
  return createPaymentAccount({ ...input, name: 'Spurs Wallet' });
}
