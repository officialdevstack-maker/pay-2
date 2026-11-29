import 'server-only';
import { and, eq, or } from 'drizzle-orm';
import { getBalance, post, systemAccountId } from '@/modules/ledger';
import { getPayPolicyConfig } from '@/server/admin-config';
import type { Tx } from '@/server/db/client';
import { fundingRequests, wallets } from '@/server/db/schema';
import type { ProviderEvent } from '@/server/providers';

type Funding = Extract<ProviderEvent, { type: 'funding.received' }>;

async function toSuspense(tx: Tx, event: Funding, reason: string, fundingId?: string): Promise<void> {
  await post(
    {
      type: 'suspense_funding',
      idempotency: { scope: 'provider', key: event.eventId },
      entries: [
        { accountId: await systemAccountId('provider_clearing', tx), direction: 'debit', amount: event.amount },
        { accountId: await systemAccountId('suspense', tx), direction: 'credit', amount: event.amount },
      ],
      metadata: { event: event.eventId, reason, fundingId: fundingId ?? null },
    },
    tx,
  );
}

export async function handleWalletFunding(event: Funding, tx: Tx): Promise<boolean> {
  const where =
    event.accountNumber || event.reference
      ? or(
          event.accountNumber ? eq(fundingRequests.accountNumber, event.accountNumber) : undefined,
          event.reference ? eq(fundingRequests.reference, event.reference) : undefined,
        )
      : undefined;
  if (!where) return false;

  const matches = await tx.select().from(fundingRequests).where(where).for('update');
  if (matches.length === 0) return false;

  const byReference = event.reference ? matches.find((row) => row.reference === event.reference) : undefined;
  const byAccount = event.accountNumber
    ? matches.find((row) => row.accountNumber === event.accountNumber)
    : undefined;
  if (byReference && byAccount && byReference.id !== byAccount.id) {
    await toSuspense(tx, event, 'identifier_mismatch');
    return true;
  }
  const row = byReference ?? byAccount;
  if (!row) return false;
  if (
    (event.reference && row.reference !== event.reference) ||
    (event.accountNumber && row.accountNumber !== event.accountNumber)
  ) {
    await toSuspense(tx, event, 'identifier_mismatch', row.id);
    if (row.status === 'creating') {
      await tx
        .update(fundingRequests)
        .set({ status: 'failed', resolvedAt: new Date() })
        .where(eq(fundingRequests.id, row.id));
    }
    return true;
  }

  if (row.amount !== event.amount) {
    await toSuspense(tx, event, 'amount_mismatch', row.id);
    if (row.status === 'pending' || row.status === 'creating') {
      await tx
        .update(fundingRequests)
        .set({ status: 'failed', resolvedAt: new Date() })
        .where(eq(fundingRequests.id, row.id));
    }
    return true;
  }

  if (row.status !== 'pending') {
    await toSuspense(tx, event, row.status === 'credited' ? 'already_credited' : 'request_not_pending', row.id);
    if (row.status === 'creating') {
      await tx
        .update(fundingRequests)
        .set({ status: 'failed', resolvedAt: new Date() })
        .where(eq(fundingRequests.id, row.id));
    }
    return true;
  }

  if (row.expiresAt <= new Date()) {
    await toSuspense(tx, event, 'request_expired', row.id);
    await tx
      .update(fundingRequests)
      .set({ status: 'failed', resolvedAt: new Date() })
      .where(eq(fundingRequests.id, row.id));
    return true;
  }

  const [wallet] = await tx
    .select({ ledgerAccountId: wallets.ledgerAccountId, status: wallets.status })
    .from(wallets)
    .where(and(eq(wallets.userId, row.userId), eq(wallets.product, 'wallet')))
    .limit(1);
  if (!wallet || wallet.status !== 'active') {
    await toSuspense(tx, event, 'wallet_unavailable', row.id);
    await tx
      .update(fundingRequests)
      .set({ status: 'failed', resolvedAt: new Date() })
      .where(eq(fundingRequests.id, row.id));
    return true;
  }

  const { walletLimits } = await getPayPolicyConfig();
  if ((await getBalance(wallet.ledgerAccountId, tx)) + event.amount > walletLimits.wallet.maxBalanceKobo) {
    await toSuspense(tx, event, 'balance_limit', row.id);
    await tx
      .update(fundingRequests)
      .set({ status: 'failed', resolvedAt: new Date() })
      .where(eq(fundingRequests.id, row.id));
    return true;
  }

  const posted = await post(
    {
      type: 'funding',
      idempotency: { scope: 'provider', key: event.eventId },
      entries: [
        { accountId: await systemAccountId('provider_clearing', tx), direction: 'debit', amount: event.amount },
        { accountId: wallet.ledgerAccountId, direction: 'credit', amount: event.amount },
      ],
      metadata: { event: event.eventId, fundingId: row.id, reference: row.reference },
    },
    tx,
  );
  await tx
    .update(fundingRequests)
    .set({ status: 'credited', transactionId: posted.id, resolvedAt: new Date() })
    .where(eq(fundingRequests.id, row.id));
  return true;
}
