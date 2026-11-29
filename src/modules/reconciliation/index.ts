import 'server-only';
import { and, asc, count, eq, inArray, lt, min } from 'drizzle-orm';
import { RECONCILE } from '@/config/reconcile';
import { AppError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import type { Kobo } from '@/lib/money';
import { resolveCheckoutAttempt } from '@/modules/checkout/attempts';
import { handleCheckoutFunding } from '@/modules/checkout/transfer-handler';
import { handleWalletFunding } from '@/modules/funding/handler';
import { checkInvariants, getBalance, hasClaim, systemAccountId } from '@/modules/ledger';
import { getPayPolicyConfig } from '@/server/admin-config';
import { db } from '@/server/db/client';
import {
  checkoutAttempts,
  checkoutSessions,
  checkoutTransfers,
  fundingRequests,
  webhookEvents,
} from '@/server/db/schema';
import { getProvider, type ProviderEvent } from '@/server/providers';

type Funding = Extract<ProviderEvent, { type: 'funding.received' }>;

const syntheticEvent = (reference: string, accountNumber: string | null, amount: Kobo): Funding => ({
  type: 'funding.received',
  eventId: `reconcile:${reference}`,
  occurredAt: new Date(),
  accountNumber,
  reference,
  amount,
  senderName: null,
});

const ACTIVE = ['pending', 'unknown'] as const;
const ageCutoff = (seconds: number) => new Date(Date.now() - seconds * 1000);

export async function reconcileFunding(limit = 25) {
  const provider = await getProvider();
  const { checkout } = await getPayPolicyConfig();
  const closeBefore = ageCutoff(checkout.attemptGraceSeconds);
  let credited = 0;
  let closed = 0;
  let review = 0;

  const rows = await db
    .select()
    .from(fundingRequests)
    .where(
      and(inArray(fundingRequests.status, [...ACTIVE]), lt(fundingRequests.createdAt, ageCutoff(RECONCILE.minAgeSeconds))),
    )
    .orderBy(asc(fundingRequests.createdAt))
    .limit(limit);

  for (const row of rows) {
    try {
      if (provider.verifyPayment && row.accountNumber) {
        const check = await provider.verifyPayment(row.reference);
        if (check.status === 'paid') {
          if (check.amount !== row.amount) {
            logger.warn('reconcile: funding amount differs from provider, needs review', { reference: row.reference });
            review += 1;
            continue;
          }
          const matched = await db.transaction((tx) =>
            handleWalletFunding(syntheticEvent(row.reference, row.accountNumber, row.amount), tx),
          );
          if (matched) credited += 1;
        }
      }
      if (row.expiresAt < closeBefore) {
        const [updated] = await db
          .update(fundingRequests)
          .set({ status: 'failed', resolvedAt: new Date() })
          .where(and(eq(fundingRequests.id, row.id), inArray(fundingRequests.status, [...ACTIVE])))
          .returning({ id: fundingRequests.id });
        if (updated) closed += 1;
      }
    } catch (error) {
      logger.error('reconcile: funding request failed', { reference: row.reference, error });
    }
  }
  return { checked: rows.length, credited, closed, review };
}
