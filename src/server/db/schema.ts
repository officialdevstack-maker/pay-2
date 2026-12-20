import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';

export const payUsers = pgTable(
  'pay_users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    accountsSub: text('accounts_sub').notNull().unique(),
    tag: text('tag').unique(),
    displayName: text('display_name'),
    email: text('email'),
    emailHash: text('email_hash'),
    phoneHash: text('phone_hash'),
    discoverable: boolean('discoverable').notNull().default(false),
    emailNotifications: boolean('email_notifications').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      'pay_users_tag_chk',
      sql`${t.tag} is null or (${t.tag} ~ '^[a-z][a-z0-9]*(_[a-z0-9]+)*$' and length(${t.tag}) between 3 and 20)`,
    ),
    check('pay_users_email_hash_chk', sql`${t.emailHash} is null or ${t.emailHash} ~ '^[a-f0-9]{64}$'`),
    check('pay_users_phone_hash_chk', sql`${t.phoneHash} is null or ${t.phoneHash} ~ '^[a-f0-9]{64}$'`),
    index('pay_users_email_hash_idx').on(t.emailHash),
    index('pay_users_phone_hash_idx').on(t.phoneHash),
  ],
);

export const walletActivityEvents = pgTable(
  'wallet_activity_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    clientId: text('client_id').notNull(),
    userId: uuid('user_id').notNull().references(() => payUsers.id, { onDelete: 'cascade' }),
    externalReference: text('external_reference').notNull(),
    asset: text('asset').notNull(),
    decimals: integer('decimals').notNull(),
    direction: text('direction').$type<'credit' | 'debit'>().notNull(),
    amountMinor: numeric('amount_minor', { precision: 38, scale: 0 }).notNull(),
    source: text('source').notNull(),
    relatedReference: text('related_reference'),
    description: text('description'),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
    payloadHash: text('payload_hash').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('wallet_activity_client_reference_uq').on(t.clientId, t.externalReference),
    index('wallet_activity_user_occurred_idx').on(t.userId, t.occurredAt),
    check('wallet_activity_asset_chk', sql`${t.asset} ~ '^[A-Z0-9]{2,12}$'`),
    check('wallet_activity_decimals_chk', sql`${t.decimals} between 0 and 18`),
    check('wallet_activity_direction_chk', sql`${t.direction} in ('credit', 'debit')`),
    check('wallet_activity_amount_chk', sql`${t.amountMinor} > 0`),
    check('wallet_activity_payload_hash_chk', sql`${t.payloadHash} ~ '^[a-f0-9]{64}$'`),
  ],
);

export const receiveCodes = pgTable(
  'receive_codes',
  {
    userId: uuid('user_id')
      .primaryKey()
      .references(() => payUsers.id, { onDelete: 'cascade' }),
    token: text('token').notNull().unique(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    rotatedAt: timestamp('rotated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check('receive_codes_token_chk', sql`${t.token} ~ '^[A-Za-z0-9_-]{22}$'`)],
);

export const oidcAuthRequests = pgTable(
  'oidc_auth_requests',
  {
    stateHash: text('state_hash').primaryKey(),
    encryptedContext: text('encrypted_context').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('oidc_auth_requests_expires_idx').on(t.expiresAt)],
);

export const authSessions = pgTable(
  'auth_sessions',
  {
    id: text('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => payUsers.id, { onDelete: 'cascade' }),
    user: jsonb('user')
      .$type<{
        sub: string;
        name?: string;
        username?: string;
        email?: string;
        picture?: string;
        email_verified?: boolean;
        auth_time?: number;
      }>()
      .notNull(),
    encryptedTokens: text('encrypted_tokens').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('auth_sessions_user_idx').on(t.userId),
    index('auth_sessions_expires_idx').on(t.expiresAt),
    check('auth_sessions_id_chk', sql`${t.id} ~ '^[a-f0-9]{64}$'`),
  ],
);

export const ledgerAccounts = pgTable(
  'ledger_accounts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    kind: text('kind').$type<'wallet' | 'system'>().notNull(),
    /** Set for system accounts only (provider_clearing, fees, ...). */
    code: text('code').unique(),
    currency: text('currency').notNull().default('NGN'),
    normalSide: text('normal_side').$type<'debit' | 'credit'>().notNull(),
    balance: bigint('balance', { mode: 'bigint' }).notNull().default(sql`0`),
    version: bigint('version', { mode: 'number' }).notNull().default(0),
    allowNegative: boolean('allow_negative').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('ledger_accounts_kind_chk', sql`${t.kind} in ('wallet', 'system')`),
    check('ledger_accounts_side_chk', sql`${t.normalSide} in ('debit', 'credit')`),
    check('ledger_accounts_currency_chk', sql`${t.currency} ~ '^[A-Z]{3}$'`),
    check(
      'ledger_accounts_code_kind_chk',
      sql`(${t.kind} = 'system' and ${t.code} is not null) or (${t.kind} = 'wallet' and ${t.code} is null)`,
    ),
    check(
      'ledger_accounts_system_code_chk',
      sql`${t.code} is null or ${t.code} in ('provider_clearing', 'fees', 'suspense', 'settlement')`,
    ),
    check(
      'ledger_accounts_negative_balance_chk',
      sql`${t.allowNegative} or ${t.balance} >= 0`,
    ),
    check(
      'ledger_accounts_wallet_allow_negative_chk',
      sql`${t.kind} = 'system' or not ${t.allowNegative}`,
    ),
  ],
);

export const wallets = pgTable(
  'wallets',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => payUsers.id),
    product: text('product').$type<'pay' | 'wallet'>().notNull().default('pay'),
    ledgerAccountId: uuid('ledger_account_id')
      .notNull()
      .unique()
      .references(() => ledgerAccounts.id),
    status: text('status').notNull().default('active'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('wallets_user_product_uq').on(t.userId, t.product),
    check('wallets_product_chk', sql`${t.product} in ('pay', 'wallet')`),
  ],
);

export const transactions = pgTable(
  'transactions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** Our reference, SPY_XXXXXXXXXXXXXXXX. Safe to show users. */
    reference: text('reference').notNull().unique(),
    type: text('type').notNull(),
    currency: text('currency').notNull(),
    reversesTransactionId: uuid('reverses_transaction_id').references(
      (): AnyPgColumn => transactions.id,
    ),
    metadata: jsonb('metadata').$type<Record<string, string | number | boolean | null>>().notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('transactions_reverses_uq').on(t.reversesTransactionId),
    check('transactions_reference_chk', sql`${t.reference} ~ '^SPY_[A-Z0-9]{16}$'`),
    check('transactions_type_chk', sql`length(trim(${t.type})) > 0`),
    check('transactions_currency_chk', sql`${t.currency} ~ '^[A-Z]{3}$'`),
  ],
);

export const ledgerEntries = pgTable(
  'ledger_entries',
  {
    id: bigint('id', { mode: 'bigint' }).primaryKey().generatedAlwaysAsIdentity(),
    transactionId: uuid('transaction_id')
      .notNull()
      .references(() => transactions.id),
    accountId: uuid('account_id')
      .notNull()
      .references(() => ledgerAccounts.id),
    direction: text('direction').$type<'debit' | 'credit'>().notNull(),
    amount: bigint('amount', { mode: 'bigint' }).notNull(),
    balanceAfter: bigint('balance_after', { mode: 'bigint' }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('ledger_entries_direction_chk', sql`${t.direction} in ('debit', 'credit')`),
    check('ledger_entries_amount_chk', sql`${t.amount} > 0`),
    index('ledger_entries_account_idx').on(t.accountId, t.id),
    index('ledger_entries_txn_idx').on(t.transactionId),
  ],
);

export const idempotencyKeys = pgTable(
  'idempotency_keys',
  {
    scope: text('scope').notNull(),
    key: text('key').notNull(),
    requestHash: text('request_hash').notNull(),
    transactionId: uuid('transaction_id').references(() => transactions.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.scope, t.key] }),
    check('idempotency_scope_chk', sql`length(trim(${t.scope})) between 1 and 128`),
    check('idempotency_key_chk', sql`length(trim(${t.key})) between 1 and 200`),
    check('idempotency_hash_chk', sql`${t.requestHash} ~ '^[a-f0-9]{64}$'`),
  ],
);

export const webhookEvents = pgTable(
  'webhook_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    driver: text('driver').notNull(),
    /** The provider's own event id. Internal only, never serialised to a client. */
    eventId: text('event_id').notNull(),
    type: text('type').notNull(),
    rawBody: text('raw_body').notNull(),
    status: text('status').$type<'received' | 'processed' | 'failed'>().notNull().default('received'),
    attempts: integer('attempts').notNull().default(0),
    lastError: text('last_error'),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
    processedAt: timestamp('processed_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('webhook_events_driver_event_uq').on(t.driver, t.eventId),
    index('webhook_events_pending_idx').on(t.status, t.receivedAt),
    check('webhook_events_status_chk', sql`${t.status} in ('received', 'processed', 'failed')`),
  ],
);

export const transferIntents = pgTable(
  'transfer_intents',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    senderId: uuid('sender_id').notNull().references(() => payUsers.id),
    recipientId: uuid('recipient_id').notNull().references(() => payUsers.id),
    amount: bigint('amount', { mode: 'bigint' }).notNull(),
    note: text('note'),
    idempotencyKey: text('idempotency_key').notNull(),
    requestHash: text('request_hash').notNull(),
    status: text('status').$type<'open' | 'completed' | 'cancelled'>().notNull().default('open'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    transferReference: text('transfer_reference'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp('completed_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('transfer_intents_sender_key_uq').on(t.senderId, t.idempotencyKey),
    index('transfer_intents_sender_created_idx').on(t.senderId, t.createdAt),
    check('transfer_intents_amount_chk', sql`${t.amount} > 0`),
    check('transfer_intents_status_chk', sql`${t.status} in ('open', 'completed', 'cancelled')`),
    check('transfer_intents_not_self_chk', sql`${t.senderId} <> ${t.recipientId}`),
    check(
      'transfer_intents_completed_chk',
      sql`(${t.status} <> 'completed') or (${t.transferReference} is not null and ${t.completedAt} is not null)`,
    ),
  ],
);

export const paymentRequests = pgTable(
  'payment_requests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    requesterId: uuid('requester_id').notNull().references(() => payUsers.id),
    payerId: uuid('payer_id').notNull().references(() => payUsers.id),
    amount: bigint('amount', { mode: 'bigint' }).notNull(),
    note: text('note'),
    idempotencyKey: text('idempotency_key').notNull(),
    requestHash: text('request_hash').notNull(),
    status: text('status').$type<'requested' | 'paid' | 'declined' | 'cancelled'>().notNull().default('requested'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    transferReference: text('transfer_reference'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('payment_requests_requester_key_uq').on(t.requesterId, t.idempotencyKey),
    index('payment_requests_payer_idx').on(t.payerId, t.createdAt),
    index('payment_requests_requester_idx').on(t.requesterId, t.createdAt),
    check('payment_requests_amount_chk', sql`${t.amount} > 0`),
    check('payment_requests_status_chk', sql`${t.status} in ('requested', 'paid', 'declined', 'cancelled')`),
    check('payment_requests_not_self_chk', sql`${t.requesterId} <> ${t.payerId}`),
    check(
      'payment_requests_paid_chk',
      sql`(${t.status} <> 'paid') or (${t.transferReference} is not null and ${t.resolvedAt} is not null)`,
    ),
  ],
);

export const beneficiaries = pgTable(
  'beneficiaries',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ownerId: uuid('owner_id')
      .notNull()
      .references(() => payUsers.id),
    recipientId: uuid('recipient_id')
      .notNull()
      .references(() => payUsers.id),
    lastSentAt: timestamp('last_sent_at', { withTimezone: true }).notNull().defaultNow(),
    sendCount: integer('send_count').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('beneficiaries_owner_recipient_uq').on(t.ownerId, t.recipientId),
    index('beneficiaries_owner_recent_idx').on(t.ownerId, t.lastSentAt),
    check('beneficiaries_not_self_chk', sql`${t.ownerId} <> ${t.recipientId}`),
  ],
);

export const walletPins = pgTable(
  'wallet_pins',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => payUsers.id, { onDelete: 'cascade' }),
    product: text('product').$type<'pay' | 'wallet'>().notNull(),
    salt: text('salt').notNull(),
    hash: text('hash').notNull(),
    failedAttempts: integer('failed_attempts').notNull().default(0),
    lockedUntil: timestamp('locked_until', { withTimezone: true }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.product] }),
    check('wallet_pins_product_chk', sql`${t.product} in ('pay', 'wallet')`),
    check('wallet_pins_attempts_chk', sql`${t.failedAttempts} >= 0`),
  ],
);

export const rateLimits = pgTable(
  'rate_limits',
  {
    rule: text('rule').notNull(),
    keyHash: text('key_hash').notNull(),
    windowStartedAt: timestamp('window_started_at', { withTimezone: true }).notNull(),
    count: integer('count').notNull().default(1),
  },
  (t) => [
    primaryKey({ columns: [t.rule, t.keyHash] }),
    check('rate_limits_key_hash_chk', sql`${t.keyHash} ~ '^[a-f0-9]{64}$'`),
    check('rate_limits_count_chk', sql`${t.count} > 0`),
  ],
);

export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => payUsers.id, { onDelete: 'cascade' }),
    type: text('type').notNull(),
    title: text('title').notNull(),
    body: text('body').notNull(),
    reference: text('reference'),
    readAt: timestamp('read_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('notifications_user_recent_idx').on(t.userId, t.createdAt),
    index('notifications_user_unread_idx').on(t.userId).where(sql`${t.readAt} is null`),
  ],
);

export const merchants = pgTable(
  'merchants',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    clientId: text('client_id').notNull().unique(),
    ledgerAccountId: uuid('ledger_account_id')
      .notNull()
      .unique()
      .references(() => ledgerAccounts.id),
    returnUrl: text('return_url').notNull(),
    status: text('status').$type<'pending' | 'active' | 'suspended'>().notNull().default('pending'),
    createdBy: integer('created_by'),
    approvedBy: integer('approved_by'),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('merchants_status_chk', sql`${t.status} in ('pending', 'active', 'suspended')`),
    check('merchants_return_url_chk', sql`${t.returnUrl} ~ '^https?://'`),
  ],
);

export const merchantEvents = pgTable(
  'merchant_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    merchantId: uuid('merchant_id').notNull().references(() => merchants.id),
    action: text('action').notNull(),
    fromStatus: text('from_status'),
    toStatus: text('to_status').notNull(),
    actorId: integer('actor_id').notNull(),
    actorEmail: text('actor_email').notNull(),
    reason: text('reason').notNull(),
    requestId: text('request_id').notNull(),
    ip: text('ip').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('merchant_events_merchant_idx').on(t.merchantId, t.createdAt)],
);

export const merchantWebhookConfigs = pgTable(
  'merchant_webhook_configs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    merchantId: uuid('merchant_id').notNull().unique().references(() => merchants.id),
    url: text('url').notNull(),
    signingSecretEncrypted: text('signing_secret_encrypted').notNull(),
    eventTypes: jsonb('event_types').$type<string[]>().notNull(),
    maxAttempts: integer('max_attempts').notNull().default(8),
    enabled: boolean('enabled').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check('merchant_webhook_max_attempts_chk', sql`${t.maxAttempts} between 1 and 8`)],
);

export const merchantWebhookDeliveries = pgTable(
  'merchant_webhook_deliveries',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    merchantId: uuid('merchant_id').notNull().references(() => merchants.id),
    eventKey: text('event_key').notNull().unique(),
    eventType: text('event_type').notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
    status: text('status').$type<'pending' | 'sending' | 'delivered' | 'failed'>().notNull().default('pending'),
    attempts: integer('attempts').notNull().default(0),
    nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true }).notNull().defaultNow(),
    lockedUntil: timestamp('locked_until', { withTimezone: true }),
    lastAttemptAt: timestamp('last_attempt_at', { withTimezone: true }),
    lastStatusCode: integer('last_status_code'),
    lastError: text('last_error'),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('merchant_webhook_deliveries_due_idx').on(t.status, t.nextAttemptAt),
    index('merchant_webhook_deliveries_merchant_idx').on(t.merchantId, t.createdAt),
    check('merchant_webhook_deliveries_status_chk', sql`${t.status} in ('pending', 'sending', 'delivered', 'failed')`),
    check('merchant_webhook_deliveries_attempts_chk', sql`${t.attempts} >= 0`),
  ],
);

export const merchantWebhookAttempts = pgTable(
  'merchant_webhook_attempts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    deliveryId: uuid('delivery_id').notNull().references(() => merchantWebhookDeliveries.id),
    attemptNumber: integer('attempt_number').notNull(),
    status: text('status').$type<'pending' | 'delivered' | 'failed'>().notNull().default('pending'),
    responseStatus: integer('response_status'),
    error: text('error'),
    attemptedAt: timestamp('attempted_at', { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp('completed_at', { withTimezone: true }),
  },
  (t) => [
    index('merchant_webhook_attempts_delivery_idx').on(t.deliveryId, t.attemptedAt),
    check('merchant_webhook_attempts_number_chk', sql`${t.attemptNumber} > 0`),
    check('merchant_webhook_attempts_status_chk', sql`${t.status} in ('pending', 'delivered', 'failed')`),
  ],
);

export const merchantOnboarding = pgTable(
  'merchant_onboarding',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    merchantId: uuid('merchant_id').notNull().unique().references(() => merchants.id),
    checklist: jsonb('checklist')
      .$type<{ registrationVerified: boolean; ownershipVerified: boolean; settlementAccountVerified: boolean; riskReviewComplete: boolean }>()
      .notNull()
      .default({
        registrationVerified: false,
        ownershipVerified: false,
        settlementAccountVerified: false,
        riskReviewComplete: false,
      }),
    dueDiligenceNotes: text('due_diligence_notes').notNull().default(''),
    updatedBy: integer('updated_by').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('merchant_onboarding_merchant_idx').on(t.merchantId, t.updatedAt)],
);

export const checkoutSessions = pgTable(
  'checkout_sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    reference: text('reference').notNull().unique(),
    merchantId: uuid('merchant_id')
      .notNull()
      .references(() => merchants.id),
    userId: uuid('user_id').references(() => payUsers.id),
    merchantReference: text('merchant_reference').notNull(),
    description: text('description'),
    amount: bigint('amount', { mode: 'bigint' }).notNull(),
    currency: text('currency').notNull().default('NGN'),
    feeBps: integer('fee_bps').notNull().default(250),
    flatFeeKobo: bigint('flat_fee_kobo', { mode: 'bigint' }).notNull().default(sql`0`),
    feeAmount: bigint('fee_amount', { mode: 'bigint' }).notNull().default(sql`0`),
    netAmount: bigint('net_amount', { mode: 'bigint' }).notNull().default(sql`0`),
    status: text('status').$type<'open' | 'paid' | 'cancelled' | 'expired'>().notNull().default('open'),
    idempotencyKey: text('idempotency_key').notNull(),
    requestHash: text('request_hash').notNull(),
    transactionId: uuid('transaction_id').references(() => transactions.id),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    paidAt: timestamp('paid_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('checkout_sessions_merchant_key_uq').on(t.merchantId, t.idempotencyKey),
    index('checkout_sessions_merchant_idx').on(t.merchantId, t.createdAt),
    check('checkout_sessions_reference_chk', sql`${t.reference} ~ '^SPY_[A-Z0-9]{16}$'`),
    check('checkout_sessions_amount_chk', sql`${t.amount} > 0`),
    check('checkout_sessions_currency_chk', sql`${t.currency} = 'NGN'`),
    check('checkout_sessions_status_chk', sql`${t.status} in ('open', 'paid', 'cancelled', 'expired')`),
    check('checkout_sessions_paid_chk', sql`(${t.status} = 'paid') = (${t.transactionId} is not null)`),
  ],
);

export const checkoutAttempts = pgTable(
  'checkout_attempts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sessionId: uuid('session_id')
      .notNull()
      .references(() => checkoutSessions.id),
    userId: uuid('user_id')
      .notNull()
      .references(() => payUsers.id),
    method: text('method').$type<'wallet' | 'card' | 'bank_transfer'>().notNull(),
    status: text('status').$type<'pending' | 'succeeded' | 'failed' | 'unknown'>().notNull().default('pending'),
    idempotencyKey: text('idempotency_key').notNull(),
    requestHash: text('request_hash').notNull(),
    failureCode: text('failure_code'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('checkout_attempts_session_key_uq').on(t.sessionId, t.idempotencyKey),
    uniqueIndex('checkout_attempts_active_uq')
      .on(t.sessionId)
      .where(sql`${t.status} in ('pending', 'unknown')`),
    uniqueIndex('checkout_attempts_succeeded_uq')
      .on(t.sessionId)
      .where(sql`${t.status} = 'succeeded'`),
    check('checkout_attempts_method_chk', sql`${t.method} in ('wallet', 'card', 'bank_transfer')`),
    check('checkout_attempts_status_chk', sql`${t.status} in ('pending', 'succeeded', 'failed', 'unknown')`),
    check('checkout_attempts_hash_chk', sql`${t.requestHash} ~ '^[a-f0-9]{64}$'`),
    check(
      'checkout_attempts_resolved_chk',
      sql`(${t.status} in ('pending', 'unknown')) = (${t.resolvedAt} is null)`,
    ),
  ],
);

export const checkoutTransfers = pgTable(
  'checkout_transfers',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sessionId: uuid('session_id')
      .notNull()
      .unique()
      .references(() => checkoutSessions.id),
    accountNumber: text('account_number').notNull().unique(),
    accountName: text('account_name').notNull(),
    bankName: text('bank_name').notNull(),
    providerRef: text('provider_ref').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check('checkout_transfers_account_chk', sql`${t.accountNumber} ~ '^[0-9]{10}$'`)],
);

export const fundingRequests = pgTable(
  'funding_requests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => payUsers.id),
    clientId: text('client_id').notNull(),
    product: text('product').$type<'wallet'>().notNull().default('wallet'),
    amount: bigint('amount', { mode: 'bigint' }).notNull(),
    reference: text('reference').notNull().unique(),
    idempotencyKey: text('idempotency_key').notNull(),
    requestHash: text('request_hash').notNull(),
    accountNumber: text('account_number').unique(),
    accountName: text('account_name'),
    bankName: text('bank_name'),
    providerRef: text('provider_ref'),
    status: text('status')
      .$type<'creating' | 'pending' | 'credited' | 'failed' | 'unknown'>()
      .notNull()
      .default('creating'),
    transactionId: uuid('transaction_id').references(() => transactions.id),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('funding_requests_client_user_key_uq').on(t.clientId, t.userId, t.idempotencyKey),
    index('funding_requests_user_status_idx').on(t.userId, t.status, t.createdAt),
    check('funding_requests_product_chk', sql`${t.product} = 'wallet'`),
    check('funding_requests_amount_chk', sql`${t.amount} > 0`),
    check('funding_requests_reference_chk', sql`${t.reference} ~ '^SPY_[A-Z0-9]{16}$'`),
    check('funding_requests_idempotency_key_chk', sql`${t.idempotencyKey} ~ '^[A-Za-z0-9_-]{16,128}$'`),
    check('funding_requests_request_hash_chk', sql`${t.requestHash} ~ '^[a-f0-9]{64}$'`),
    check('funding_requests_account_number_chk', sql`${t.accountNumber} is null or ${t.accountNumber} ~ '^[0-9]{8,20}$'`),
    check(
      'funding_requests_status_chk',
      sql`${t.status} in ('creating', 'pending', 'credited', 'failed', 'unknown')`,
    ),
  ],
);

export const walletFundingAccounts = pgTable(
  'wallet_funding_accounts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull().references(() => payUsers.id, { onDelete: 'cascade' }),
    clientId: text('client_id').notNull(),
    provider: text('provider').$type<'flutterwave' | 'paymentpoint'>().notNull(),
    accountNumber: text('account_number').unique(),
    accountName: text('account_name'),
    bankName: text('bank_name'),
    providerRef: text('provider_ref'),
    status: text('status').$type<'creating' | 'active' | 'failed' | 'unknown'>().notNull().default('creating'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('wallet_funding_accounts_user_provider_uq').on(t.userId, t.provider),
    index('wallet_funding_accounts_user_idx').on(t.userId, t.createdAt),
    check('wallet_funding_accounts_provider_chk', sql`${t.provider} in ('flutterwave', 'paymentpoint')`),
    check(
      'wallet_funding_accounts_status_chk',
      sql`${t.status} in ('creating', 'active', 'failed', 'unknown')`,
    ),
    check(
      'wallet_funding_accounts_number_chk',
      sql`${t.accountNumber} is null or ${t.accountNumber} ~ '^[0-9]{8,20}$'`,
    ),
  ],
);

export const walletCheckoutAttempts = pgTable(
  'wallet_checkout_attempts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull().references(() => payUsers.id, { onDelete: 'cascade' }),
    clientId: text('client_id').notNull(),
    provider: text('provider').$type<'flutterwave'>().notNull(),
    method: text('method').$type<'card' | 'ussd'>().notNull(),
    amount: bigint('amount', { mode: 'bigint' }).notNull(),
    reference: text('reference').notNull().unique(),
    idempotencyKey: text('idempotency_key').notNull(),
    requestHash: text('request_hash').notNull(),
    checkoutUrl: text('checkout_url'),
    status: text('status').$type<'creating' | 'pending' | 'credited' | 'failed' | 'unknown'>().notNull().default('creating'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('wallet_checkout_attempts_client_user_key_uq').on(t.clientId, t.userId, t.idempotencyKey),
    index('wallet_checkout_attempts_user_idx').on(t.userId, t.createdAt),
    check('wallet_checkout_attempts_amount_chk', sql`${t.amount} > 0`),
    check('wallet_checkout_attempts_reference_chk', sql`${t.reference} ~ '^SPY_[A-Z0-9]{16}$'`),
    check('wallet_checkout_attempts_idempotency_chk', sql`${t.idempotencyKey} ~ '^[A-Za-z0-9_-]{16,128}$'`),
    check('wallet_checkout_attempts_hash_chk', sql`${t.requestHash} ~ '^[a-f0-9]{64}$'`),
    check('wallet_checkout_attempts_method_chk', sql`${t.method} in ('card', 'ussd')`),
    check(
      'wallet_checkout_attempts_status_chk',
      sql`${t.status} in ('creating', 'pending', 'credited', 'failed', 'unknown')`,
    ),
    check(
      'wallet_checkout_attempts_url_chk',
      sql`${t.checkoutUrl} is null or ${t.checkoutUrl} ~ '^https://[^[:space:]]+$'`,
    ),
  ],
);

export const bankAccounts = pgTable(
  'bank_accounts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => payUsers.id, { onDelete: 'cascade' }),
    bankCode: text('bank_code').notNull(),
    bankName: text('bank_name').notNull(),
    accountNumber: text('account_number').notNull(),
    accountName: text('account_name').notNull(),
    status: text('status').$type<'active' | 'needs_attention'>().notNull().default('active'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('bank_accounts_user_account_uq').on(t.userId, t.bankCode, t.accountNumber),
    index('bank_accounts_user_idx').on(t.userId),
    check('bank_accounts_code_chk', sql`${t.bankCode} ~ '^[A-Za-z0-9_-]{2,20}$'`),
    check('bank_accounts_number_chk', sql`${t.accountNumber} ~ '^[0-9]{8,20}$'`),
    check('bank_accounts_status_chk', sql`${t.status} in ('active', 'needs_attention')`),
  ],
);

export const paymentMethods = pgTable(
  'payment_methods',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => payUsers.id, { onDelete: 'cascade' }),
    kind: text('kind').$type<'card'>().notNull().default('card'),
    brand: text('brand').$type<'visa' | 'mastercard' | 'verve'>().notNull(),
    last4: text('last4').notNull(),
    expMonth: integer('exp_month').notNull(),
    expYear: integer('exp_year').notNull(),
    status: text('status').$type<'active' | 'needs_attention'>().notNull().default('active'),
    token: text('token').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('payment_methods_user_token_uq').on(t.userId, t.token),
    index('payment_methods_user_idx').on(t.userId),
    check('payment_methods_kind_chk', sql`${t.kind} in ('card')`),
    check('payment_methods_brand_chk', sql`${t.brand} in ('visa', 'mastercard', 'verve')`),
    check('payment_methods_last4_chk', sql`${t.last4} ~ '^[0-9]{4}$'`),
    check('payment_methods_exp_chk', sql`${t.expMonth} between 1 and 12 and ${t.expYear} between 2000 and 2100`),
    check('payment_methods_status_chk', sql`${t.status} in ('active', 'needs_attention')`),
  ],
);
