import 'server-only';
import { and, asc, count, eq, inArray, lt, min } from 'drizzle-orm';
import { RECONCILE } from '@/config/reconcile';
import { AppError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import type { Kobo } from '@/lib/money';
import { resolveCheckoutAttempt } from '@/modules/checkout/attempts';
import { handleCheckoutFunding } from '@/modules/checkout/transfer-handler';
import { handleWalletFunding } from '@/modules/funding/handler';
import { reconcileStaleFunding } from '@/modules/funding/reconcile';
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

export async function reconcileCheckoutTransfers(limit = 25) {
  const provider = await getProvider();
  if (!provider.verifyPayment) return { checked: 0, settled: 0, review: 0 };
  let settled = 0;
  let review = 0;

  const rows = await db
    .select({
      attemptId: checkoutAttempts.id,
      reference: checkoutSessions.reference,
      amount: checkoutSessions.amount,
      accountNumber: checkoutTransfers.accountNumber,
    })
    .from(checkoutAttempts)
    .innerJoin(checkoutSessions, eq(checkoutSessions.id, checkoutAttempts.sessionId))
    .innerJoin(checkoutTransfers, eq(checkoutTransfers.sessionId, checkoutSessions.id))
    .where(
      and(
        eq(checkoutAttempts.method, 'bank_transfer'),
        inArray(checkoutAttempts.status, [...ACTIVE]),
        lt(checkoutAttempts.createdAt, ageCutoff(RECONCILE.minAgeSeconds)),
      ),
    )
    .orderBy(asc(checkoutAttempts.createdAt))
    .limit(limit);

  for (const row of rows) {
    try {
      const check = await provider.verifyPayment(row.reference);
      if (check.status !== 'paid') continue;
      if (check.amount !== row.amount) {
        logger.warn('reconcile: checkout amount differs from provider, needs review', { reference: row.reference });
        review += 1;
        continue;
      }
      const matched = await db.transaction((tx) =>
        handleCheckoutFunding(syntheticEvent(row.reference, row.accountNumber, row.amount), tx),
      );
      if (matched === 'matched') settled += 1;
    } catch (error) {
      logger.error('reconcile: checkout transfer failed', { reference: row.reference, error });
    }
  }
  return { checked: rows.length, settled, review };
}

/**
 * A wallet payment posts the ledger entries and marks the session paid in ONE transaction,
 * so the idempotency claim is the proof of whether money moved. No provider is involved.
 */
export async function reconcileWalletAttempts(limit = 50) {
  let succeeded = 0;
  let failed = 0;

  const rows = await db
    .select({
      id: checkoutAttempts.id,
      sessionId: checkoutAttempts.sessionId,
      sessionStatus: checkoutSessions.status,
    })
    .from(checkoutAttempts)
    .innerJoin(checkoutSessions, eq(checkoutSessions.id, checkoutAttempts.sessionId))
    .where(
      and(
        eq(checkoutAttempts.method, 'wallet'),
        eq(checkoutAttempts.status, 'unknown'),
        lt(checkoutAttempts.createdAt, ageCutoff(RECONCILE.walletUnknownAgeSeconds)),
      ),
    )
    .orderBy(asc(checkoutAttempts.createdAt))
    .limit(limit);

  for (const row of rows) {
    try {
      const debited = await hasClaim(`checkout:${row.sessionId}`, `wallet:${row.id}`);
      if (debited && row.sessionStatus === 'paid') {
        await resolveCheckoutAttempt(row.id, { status: 'succeeded' });
        succeeded += 1;
      } else if (!debited) {
        await resolveCheckoutAttempt(row.id, { status: 'failed', failureCode: 'NO_DEBIT_POSTED' });
        failed += 1;
      } else {
        logger.error('reconcile: wallet debit exists but the session is not paid', { attemptId: row.id });
      }
    } catch (error) {
      if (error instanceof AppError && error.code === 'CHECKOUT_ATTEMPT_RESOLVED') continue;
      logger.error('reconcile: wallet attempt failed', { attemptId: row.id, error });
    }
  }
  return { checked: rows.length, succeeded, failed };
}

export async function runReconciliation() {
  const [funding, transfers, wallet, stale] = await Promise.all([
    reconcileFunding(),
    reconcileCheckoutTransfers(),
    reconcileWalletAttempts(),
    reconcileStaleFunding(),
  ]);
  return { funding, transfers, wallet, stale };
}

const ageSeconds = (date: Date | null) => (date ? Math.floor((Date.now() - date.getTime()) / 1000) : null);

/** Numbers an alarm can act on. `healthy` is false when anything is stuck or the ledger is off. */
export async function getReconciliationReport() {
  const [[webhooks], [funding], [attempts], invariants, suspense] = await Promise.all([
    db
      .select({ n: count(), oldest: min(webhookEvents.receivedAt) })
      .from(webhookEvents)
      .where(inArray(webhookEvents.status, ['received', 'failed'])),
    db
      .select({ n: count(), oldest: min(fundingRequests.createdAt) })
      .from(fundingRequests)
      .where(inArray(fundingRequests.status, [...ACTIVE])),
    db
      .select({ n: count(), oldest: min(checkoutAttempts.createdAt) })
      .from(checkoutAttempts)
      .where(inArray(checkoutAttempts.status, [...ACTIVE])),
    checkInvariants(),
    systemAccountId('suspense').then((id) => getBalance(id)),
  ]);

  const stuck = (row: { n: number; oldest: Date | null } | undefined) =>
    (ageSeconds(row?.oldest ?? null) ?? 0) > RECONCILE.stuckAfterSeconds;

  return {
    healthy: invariants.ok && !stuck(webhooks) && !stuck(funding) && !stuck(attempts),
    ledger: { ok: invariants.ok, mismatches: invariants.mismatches.length },
    webhooks: { backlog: webhooks?.n ?? 0, oldestSeconds: ageSeconds(webhooks?.oldest ?? null) },
    funding: { open: funding?.n ?? 0, oldestSeconds: ageSeconds(funding?.oldest ?? null) },
    attempts: { open: attempts?.n ?? 0, oldestSeconds: ageSeconds(attempts?.oldest ?? null) },
    suspenseKobo: suspense.toString(),
  };
}
