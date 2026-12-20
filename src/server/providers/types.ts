import 'server-only';
import type { Kobo } from '@/lib/money';

export type IdentityField = 'bvn' | 'name' | 'phone';

export interface Bank {
  code: string;
  name: string;
}

export interface ResolvedAccount {
  bankCode: string;
  accountNumber: string;
  accountName: string;
}

export interface FundingAccount {
  accountNumber: string;
  accountName: string;
  bankName: string;
  /** Internal provider reference. Never serialise to the client. */
  providerRef: string;
}

export interface HostedCheckout {
  checkoutUrl: string;
}

export interface TransferRequest {
  /** Our own reference (SPY_...), also the idempotency handle at the provider. */
  reference: string;
  amount: Kobo;
  bankCode: string;
  accountNumber: string;
  accountName: string;
  narration?: string;
}

export type TransferStatus = 'pending' | 'success' | 'failed';

export interface TransferResult {
  status: TransferStatus;
  providerRef: string | null;
}

export type PaymentCheck = { status: 'paid'; amount: Kobo } | { status: 'not_found' };

interface BaseEvent {
  /** Unique per provider event. Used for dedupe and as the ledger idempotency key. */
  eventId: string;
  occurredAt: Date;
  provider?: string;
}

export type ProviderEvent =
  | (BaseEvent & {
      type: 'funding.received';
      /** Virtual account that received the money, when the provider reports it. */
      accountNumber: string | null;
      /** Our own session reference, when the provider echoes it back. */
      reference?: string | null;
      amount: Kobo;
      senderName: string | null;
    })
  | (BaseEvent & { type: 'payout.succeeded'; reference: string })
  | (BaseEvent & { type: 'payout.failed'; reference: string })
  | (BaseEvent & { type: 'payout.reversed'; reference: string });

export type ProviderEventType = ProviderEvent['type'];

export interface PaymentProvider {
  readonly driver: string;
  /** Verified Accounts details this provider needs before it can issue a payment account. */
  readonly requiredIdentity: readonly IdentityField[];
  listBanks(): Promise<Bank[]>;
  resolveAccount(input: { bankCode: string; accountNumber: string }): Promise<ResolvedAccount>;
  createFundingAccount(input: {
    userRef: string;
    name: string;
    email: string;
    bvn: string;
    phoneNumber: string;
  }): Promise<FundingAccount>;
  createHostedCheckout?(input: {
    reference: string;
    amount: Kobo;
    method: 'card' | 'ussd';
    name: string;
    email: string;
    returnUrl: string;
  }): Promise<HostedCheckout>;
  createCheckoutAccount(input: {
    reference: string;
    amount: Kobo;
    name: string;
    expiresAt: Date;
    bvn?: string;
    customerName?: string;
    phoneNumber?: string;
  }): Promise<FundingAccount>;
  initiateTransfer(input: TransferRequest): Promise<TransferResult>;
  getTransferStatus(reference: string): Promise<TransferResult>;
  /** Must use constant-time comparison. Receives the exact raw body. */
  verifyWebhook(rawBody: string, headers: Headers): boolean;
  /** Returns null for events we do not care about. */
  parseWebhook(rawBody: string): ProviderEvent | null;
  /**
   * Optional. Re-checks an event with the provider's own API before we act on it.
   * Return false to drop a forged or inconsistent event. Throw a ProviderError
   * (TIMEOUT / UNAVAILABLE) to make the provider retry the webhook later.
   */
  confirmEvent?(event: ProviderEvent): Promise<boolean>;
  /**
   * Optional. Asks the provider whether the account issued for `reference` has received a
   * successful payment. Throws a ProviderError (TIMEOUT / UNAVAILABLE) when it cannot tell.
   */
  verifyPayment?(reference: string): Promise<PaymentCheck>;
}
