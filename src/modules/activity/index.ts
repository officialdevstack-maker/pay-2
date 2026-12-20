import 'server-only';
import { and, desc, eq, gt, or, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { getCheckoutStatus, type PublicCheckoutStatus } from '@/modules/checkout';
import { statusOf as requestStatusOf, type RequestStatus } from '@/modules/requests';
import { db } from '@/server/db/client';
import {
  checkoutAttempts,
  checkoutSessions,
  merchants,
  paymentRequests,
  payUsers,
  transferIntents,
  walletActivityEvents,
} from '@/server/db/schema';

export const ACTIVITY_FILTERS = ['all', 'paid', 'pending'] as const;
export type ActivityFilter = (typeof ACTIVITY_FILTERS)[number];

export const ACTIVITY_SOURCES = ['checkout', 'transfer', 'request', 'funding', 'reward', 'wallet'] as const;
export type ActivitySource = (typeof ACTIVITY_SOURCES)[number];

export const parseFilter = (value: string | undefined): ActivityFilter =>
  (ACTIVITY_FILTERS as readonly string[]).includes(value ?? '') ? (value as ActivityFilter) : 'all';

export type ActivityStatus = PublicCheckoutStatus | 'completed' | 'requested' | 'declined';

const STATUS_LABEL: Record<PublicCheckoutStatus, string> = {
  open: 'Not completed',
  pending: 'Processing',
  paid: 'Paid',
  reversed: 'Reversed',
  cancelled: 'Cancelled',
  expired: 'Expired',
};

const METHOD_LABEL = { wallet: 'Spurs Wallet', card: 'Card', bank_transfer: 'Bank transfer' } as const;

export interface ActivityItem {
  source: ActivitySource;
  reference: string;
  title: string;
  status: ActivityStatus;
  label: string;
  amount: bigint;
  createdAt: Date;
  kind?: 'in' | 'out';
  entryId?: bigint;
  href?: string;
  currency?: string;
  decimals?: number;
  description?: string | null;
}

export interface Receipt extends ActivityItem {
  method: string | null;
  description: string | null;
}

export const activityHref = (item: Pick<ActivityItem, 'reference' | 'href'>) =>
  item.href ?? `/activity/${encodeURIComponent(item.reference)}`;

type Person = { tag: string | null; displayName: string | null };
const nameOf = (person: Person) => person.displayName ?? (person.tag ? `@${person.tag}` : 'A Spurs user');
const SPY_REFERENCE = /^SPY_[A-Z0-9]{16}$/;
const WALLET_TITLE: Record<string, string> = {
  top_up: 'Wallet top-up',
  gift_card: 'Gift card',
  crypto_deposit: 'Crypto deposit',
  payment: 'Wallet payment',
  withdrawal: 'Wallet withdrawal',
  transfer_in: 'Wallet transfer',
  transfer_out: 'Wallet transfer',
  conversion: 'Currency conversion',
  task_reward: 'Wallet reward',
  referral_bonus: 'Referral reward',
  signup_bonus: 'Signup reward',
};

function walletEventLabel(source: string, direction: 'credit' | 'debit'): string {
  if (source === 'top_up' || source === 'crypto_deposit' || source === 'gift_card') {
    return source === 'top_up' ? 'Added money' : source === 'crypto_deposit' ? 'Crypto deposit' : 'Gift card';
  }
  if (source === 'transfer_in') return 'Received';
  if (source === 'transfer_out') return 'Sent';
  if (source === 'conversion') return direction === 'credit' ? 'Converted in' : 'Converted out';
  if (source.endsWith('_bonus') || source === 'task_reward') return 'Reward';
  return direction === 'credit' ? 'Received' : 'Paid';
}

function walletEventItem(row: typeof walletActivityEvents.$inferSelect): ActivityItem {
  return {
    source: 'wallet',
    reference: row.externalReference,
    title: WALLET_TITLE[row.source] ?? 'Wallet activity',
    status: 'completed',
    label: walletEventLabel(row.source, row.direction),
    amount: BigInt(row.amountMinor),
    currency: row.asset,
    decimals: row.decimals,
    description: row.description,
    createdAt: row.occurredAt,
    kind: row.direction === 'credit' ? 'in' : 'out',
  };
}

const sender = alias(payUsers, 'sender');
const recipient = alias(payUsers, 'recipient');
const requester = alias(payUsers, 'requester');
const payer = alias(payUsers, 'payer');

/* Checkout */

const hasAttempt = sql`exists (select 1 from ${checkoutAttempts} where ${checkoutAttempts.sessionId} = ${checkoutSessions.id})`;
const hasActiveAttempt = sql`exists (select 1 from ${checkoutAttempts} where ${checkoutAttempts.sessionId} = ${checkoutSessions.id} and ${checkoutAttempts.status} in ('pending', 'unknown'))`;

function filterClause(filter: ActivityFilter): SQL {
  switch (filter) {
    case 'paid':
      return sql`${checkoutSessions.status} = 'paid'`;
    case 'pending':
      return sql`${checkoutSessions.status} = 'open' and ${hasActiveAttempt}`;
    default:
      return sql`(${checkoutSessions.status} = 'paid' or ${hasAttempt})`;
  }
}

async function listCheckout(userId: string, filter: ActivityFilter, limit: number): Promise<ActivityItem[]> {
  const rows = await db
    .select({ session: checkoutSessions, merchantName: merchants.name })
    .from(checkoutSessions)
    .innerJoin(merchants, eq(merchants.id, checkoutSessions.merchantId))
    .where(and(eq(checkoutSessions.userId, userId), filterClause(filter)))
    .orderBy(desc(checkoutSessions.createdAt))
    .limit(limit);

  return Promise.all(
    rows.map(async ({ session, merchantName }) => {
      const status = await getCheckoutStatus(session);
      return {
        source: 'checkout',
        reference: session.reference,
        title: merchantName,
        status,
        label: STATUS_LABEL[status],
        amount: session.amount,
        createdAt: session.paidAt ?? session.createdAt,
        kind: 'out',
      } satisfies ActivityItem;
    }),
  );
}

/* Transfers */

const transferFields = {
  row: transferIntents,
  sTag: sender.tag,
  sName: sender.displayName,
  rTag: recipient.tag,
  rName: recipient.displayName,
};
type TransferFound = {
  row: typeof transferIntents.$inferSelect;
  sTag: string | null;
  sName: string | null;
  rTag: string | null;
  rName: string | null;
};

function transferItem(userId: string, found: TransferFound): ActivityItem | null {
  if (!found.row.transferReference) return null;
  const out = found.row.senderId === userId;
  return {
    source: 'transfer',
    reference: found.row.transferReference,
    title: out
      ? nameOf({ tag: found.rTag, displayName: found.rName })
      : nameOf({ tag: found.sTag, displayName: found.sName }),
    status: 'completed',
    label: out ? 'Sent' : 'Received',
    amount: found.row.amount,
    createdAt: found.row.completedAt ?? found.row.createdAt,
    kind: out ? 'out' : 'in',
  };
}

async function listTransfers(userId: string, limit: number): Promise<ActivityItem[]> {
  const rows = await db
    .select(transferFields)
    .from(transferIntents)
    .innerJoin(sender, eq(sender.id, transferIntents.senderId))
    .innerJoin(recipient, eq(recipient.id, transferIntents.recipientId))
    .where(
      and(
        eq(transferIntents.status, 'completed'),
        or(eq(transferIntents.senderId, userId), eq(transferIntents.recipientId, userId)),
      ),
    )
    .orderBy(desc(transferIntents.completedAt))
    .limit(limit);
  return rows.flatMap((found) => transferItem(userId, found) ?? []);
}

/* Requests */

const requestFields = {
  row: paymentRequests,
  reqTag: requester.tag,
  reqName: requester.displayName,
  payTag: payer.tag,
  payName: payer.displayName,
};
type RequestFound = {
  row: typeof paymentRequests.$inferSelect;
  reqTag: string | null;
  reqName: string | null;
  payTag: string | null;
  payName: string | null;
};

function requestLabel(status: RequestStatus, asPayer: boolean): string {
  switch (status) {
    case 'requested':
      return asPayer ? 'Needs your reply' : 'Waiting for reply';
    case 'paid':
      return 'Paid';
    case 'declined':
      return 'Declined';
    case 'cancelled':
      return 'Cancelled';
    default:
      return 'Expired';
  }
}

function requestItem(userId: string, found: RequestFound): ActivityItem {
  const asPayer = found.row.payerId === userId;
  const status = requestStatusOf(found.row);
  const paid = status === 'paid';
  return {
    source: 'request',
    reference: found.row.transferReference ?? found.row.id,
    title: asPayer
      ? nameOf({ tag: found.reqTag, displayName: found.reqName })
      : nameOf({ tag: found.payTag, displayName: found.payName }),
    status,
    label: requestLabel(status, asPayer),
    amount: found.row.amount,
    createdAt: paid ? (found.row.resolvedAt ?? found.row.createdAt) : found.row.createdAt,
    ...(paid ? { kind: asPayer ? ('out' as const) : ('in' as const) } : { href: `/request/${found.row.id}` }),
  };
}

async function listRequestItems(userId: string, filter: ActivityFilter, limit: number): Promise<ActivityItem[]> {
  const byFilter =
    filter === 'paid'
      ? eq(paymentRequests.status, 'paid')
      : filter === 'pending'
        ? and(eq(paymentRequests.status, 'requested'), gt(paymentRequests.expiresAt, new Date()))
        : undefined;

  const rows = await db
    .select(requestFields)
    .from(paymentRequests)
    .innerJoin(requester, eq(requester.id, paymentRequests.requesterId))
    .innerJoin(payer, eq(payer.id, paymentRequests.payerId))
    .where(and(or(eq(paymentRequests.requesterId, userId), eq(paymentRequests.payerId, userId)), byFilter))
    .orderBy(desc(paymentRequests.createdAt))
    .limit(limit);
  return rows.map((found) => requestItem(userId, found));
}

async function listWalletItems(userId: string, filter: ActivityFilter, limit: number): Promise<ActivityItem[]> {
  if (filter === 'pending') return [];
  const rows = await db
    .select()
    .from(walletActivityEvents)
    .where(eq(walletActivityEvents.userId, userId))
    .orderBy(desc(walletActivityEvents.occurredAt), desc(walletActivityEvents.id))
    .limit(limit);
  return rows.map(walletEventItem);
}

/* Feed and receipts */

export async function listActivity(userId: string, filter: ActivityFilter = 'all', limit = 20): Promise<ActivityItem[]> {
  const [checkout, transfers, requests, walletItems] = await Promise.all([
    listCheckout(userId, filter, limit),
    filter === 'pending' ? Promise.resolve([]) : listTransfers(userId, limit),
    listRequestItems(userId, filter, limit),
    listWalletItems(userId, filter, limit),
  ]);
  return [...checkout, ...transfers, ...requests, ...walletItems]
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .slice(0, limit);
}

export async function getActivityReceipt(userId: string, reference: string): Promise<Receipt | null> {
  const [row] = await db
    .select({ session: checkoutSessions, merchantName: merchants.name })
    .from(checkoutSessions)
    .innerJoin(merchants, eq(merchants.id, checkoutSessions.merchantId))
    .where(and(eq(checkoutSessions.userId, userId), eq(checkoutSessions.reference, reference)))
    .limit(1);

  if (row) {
    const [attempt] = await db
      .select({ method: checkoutAttempts.method })
      .from(checkoutAttempts)
      .where(eq(checkoutAttempts.sessionId, row.session.id))
      .orderBy(desc(checkoutAttempts.createdAt), desc(checkoutAttempts.id))
      .limit(1);
    const status = await getCheckoutStatus(row.session);
    return {
      source: 'checkout',
      reference: row.session.reference,
      title: row.merchantName,
      status,
      label: STATUS_LABEL[status],
      amount: row.session.amount,
      createdAt: row.session.paidAt ?? row.session.createdAt,
      method: attempt ? METHOD_LABEL[attempt.method] : null,
      description: row.session.description,
      kind: 'out',
    } satisfies Receipt;
  }

  const [walletEvent] = await db
    .select()
    .from(walletActivityEvents)
    .where(and(
      eq(walletActivityEvents.userId, userId),
      eq(walletActivityEvents.externalReference, reference),
    ))
    .limit(1);
  if (walletEvent) {
    const item = walletEventItem(walletEvent);
    return {
      ...item,
      method: 'Spurs Wallet',
      description: walletEvent.description,
    };
  }

  if (!SPY_REFERENCE.test(reference)) return null;

  const [transfer] = await db
    .select(transferFields)
    .from(transferIntents)
    .innerJoin(sender, eq(sender.id, transferIntents.senderId))
    .innerJoin(recipient, eq(recipient.id, transferIntents.recipientId))
    .where(
      and(
        eq(transferIntents.transferReference, reference),
        or(eq(transferIntents.senderId, userId), eq(transferIntents.recipientId, userId)),
      ),
    )
    .limit(1);
  const transferReceipt = transfer ? transferItem(userId, transfer) : null;
  if (transfer && transferReceipt) {
    return { ...transferReceipt, method: METHOD_LABEL.wallet, description: transfer.row.note };
  }

  const [request] = await db
    .select(requestFields)
    .from(paymentRequests)
    .innerJoin(requester, eq(requester.id, paymentRequests.requesterId))
    .innerJoin(payer, eq(payer.id, paymentRequests.payerId))
    .where(
      and(
        eq(paymentRequests.transferReference, reference),
        or(eq(paymentRequests.requesterId, userId), eq(paymentRequests.payerId, userId)),
      ),
    )
    .limit(1);
  if (!request) return null;
  return { ...requestItem(userId, request), method: METHOD_LABEL.wallet, description: request.row.note };
}
