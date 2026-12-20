import 'server-only';
import { and, eq, or } from 'drizzle-orm';
import { getBalance, post, systemAccountId } from '@/modules/ledger';
import { getPayPolicyConfig } from '@/server/admin-config';
import type { Tx } from '@/server/db/client';
import { fundingRequests, payUsers, walletCheckoutAttempts, walletFundingAccounts, wallets } from '@/server/db/schema';
import type { ProviderEvent } from '@/server/providers';
import { getAdminPayConfig } from '@/server/admin-config';

type Funding = Extract<ProviderEvent, { type: 'funding.received' }>;

async function creditPermanentWalletAccount(event: Funding, tx: Tx): Promise<boolean> {
  if (
    !event.accountNumber ||
    (event.provider !== 'flutterwave' && event.provider !== 'paymentpoint')
  ) return false;
  const [account] = await tx
    .select()
    .from(walletFundingAccounts)
    .where(and(
      eq(walletFundingAccounts.accountNumber, event.accountNumber),
      eq(walletFundingAccounts.provider, event.provider),
      eq(walletFundingAccounts.status, 'active'),
    ))
    .for('update');
  if (!account) return false;

  const config = await getAdminPayConfig();
  const baseUrl = config.PAY_WALLET_API_URL?.trim();
  const secret = config.PAY_WALLET_INTERNAL_SECRET?.trim();
  if (!baseUrl || !secret) {
    throw new Error('Wallet virtual-account deposit delivery is not configured.');
  }
  const response = await fetch(new URL('/api/private/wallet/va-deposit', baseUrl), {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-internal-secret': secret,
    },
    body: JSON.stringify({
      accountNumber: event.accountNumber,
      amount: event.amount.toString(),
      reference: `pay2_${event.provider}_${event.eventId}`,
    }),
    signal: AbortSignal.timeout(8_000),
    cache: 'no-store',
  });
  if (!response.ok) {
    throw new Error(`Wallet deposit service returned HTTP ${response.status}.`);
  }
  return true;
}

async function creditWalletCheckout(event: Funding, tx: Tx): Promise<boolean> {
  if (!event.reference || event.provider !== 'flutterwave') return false;
  const [attempt] = await tx
    .select({
      id: walletCheckoutAttempts.id,
      amount: walletCheckoutAttempts.amount,
      method: walletCheckoutAttempts.method,
      status: walletCheckoutAttempts.status,
      sub: payUsers.accountsSub,
    })
    .from(walletCheckoutAttempts)
    .innerJoin(payUsers, eq(payUsers.id, walletCheckoutAttempts.userId))
    .where(eq(walletCheckoutAttempts.reference, event.reference))
    .for('update');
  if (!attempt) return false;
  if (attempt.status === 'credited') return true;
  if (attempt.amount !== event.amount || attempt.status !== 'pending') {
    await tx
      .update(walletCheckoutAttempts)
      .set({ status: 'failed', resolvedAt: new Date() })
      .where(eq(walletCheckoutAttempts.id, attempt.id));
    return true;
  }

  const config = await getAdminPayConfig();
  const baseUrl = config.PAY_WALLET_API_URL?.trim();
  const secret = config.PAY_WALLET_INTERNAL_SECRET?.trim();
  if (!baseUrl || !secret) throw new Error('Wallet checkout settlement is not configured.');
  const response = await fetch(new URL('/api/private/wallet/credit', baseUrl), {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-internal-secret': secret,
    },
    body: JSON.stringify({
      user: attempt.sub,
      asset: 'NGN',
      amount: event.amount.toString(),
      source: 'top_up',
      reference: `pay2_${event.provider}_${event.eventId}`,
      description: `Flutterwave ${attempt.method.toUpperCase()} top-up`,
    }),
    signal: AbortSignal.timeout(8_000),
    cache: 'no-store',
  });
  if (!response.ok) throw new Error(`Wallet checkout settlement returned HTTP ${response.status}.`);
  await tx
    .update(walletCheckoutAttempts)
    .set({ status: 'credited', resolvedAt: new Date() })
    .where(eq(walletCheckoutAttempts.id, attempt.id));
  return true;
}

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
  if (matches.length === 0) {
    if (await creditPermanentWalletAccount(event, tx)) return true;
    return creditWalletCheckout(event, tx);
  }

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
