import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { env } from '@/env';
import { parseNairaToKobo, type Kobo } from '@/lib/money';
import { ProviderError } from '../errors';
import type { PaymentProvider, ProviderEvent } from '../types';

const BASE = 'https://api.paymentpoint.co/api/v1';

const accountSchema = z.object({
  accountNumber: z.string().regex(/^\d{8,20}$/),
  bankName: z.string().min(1),
  accountName: z.string().nullable().optional(),
  Reserved_Account_Id: z.union([z.string(), z.number()]).optional(),
});

const nairaNumber = (kobo: Kobo) => Number(`${kobo / 100n}.${(kobo % 100n).toString().padStart(2, '0')}`);

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function accountsFrom(value: unknown): unknown[] {
  const root = asRecord(value);
  const data = asRecord(root?.data);
  const bankAccounts = root?.bankAccounts ?? data?.bankAccounts;
  return Array.isArray(bankAccounts) ? bankAccounts : bankAccounts ? [bankAccounts] : [];
}

function safeNumber(value: unknown): string | null {
  if (typeof value === 'string') return value.trim() || null;
  if (typeof value === 'number' && Number.isSafeInteger(value)) return String(value);
  return null;
}

export function createPaymentPointProvider(credentials: {
  apiKey: string;
  apiSecret: string;
  businessId: string;
  webhookSecret: string;
}): PaymentProvider {
  async function createAccount(input: {
    reference: string;
    amount?: Kobo;
    customerName: string;
    email?: string;
    phoneNumber: string;
    bvn?: string;
    permanent?: boolean;
  }) {
    const host = new URL(env.APP_URL).hostname;
    const domain = host.includes('.') ? host : 'example.com';
    const response = await fetch(`${BASE}/createVirtualAccount`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${credentials.apiSecret}`,
        'api-key': credentials.apiKey,
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({
        email: input.email ?? `pay+${input.reference.toLowerCase()}@${domain}`,
        name: input.customerName,
        phoneNumber: input.phoneNumber,
        bankCode: input.permanent ? ['20946', '20897'] : ['20897'],
        businessId: credentials.businessId,
        ...(input.permanent
          ? { idType: 'bvn', idNumber: input.bvn }
          : { accountType: 'dynamic', amount: nairaNumber(input.amount!) }),
      }),
      signal: AbortSignal.timeout(15_000),
    }).catch((error: unknown) => {
      if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
        throw new ProviderError('TIMEOUT', 'upstream timed out');
      }
      throw new ProviderError('UNAVAILABLE', 'upstream request failed');
    });

    const payload: unknown = await response.json().catch(() => null);
    if (response.status >= 500) throw new ProviderError('UNAVAILABLE', `upstream ${response.status}`);
    if (response.status === 401 || response.status === 403) {
      throw new ProviderError('UNAVAILABLE', `upstream auth ${response.status}`);
    }

    const account = accountsFrom(payload)
      .map((candidate) => {
        const parsed = accountSchema.safeParse(candidate);
        if (!parsed.success) return null;
        const details = parsed.data;
        return {
          accountNumber: details.accountNumber,
          accountName: details.accountName?.trim() || input.customerName,
          bankName: details.bankName.trim(),
          providerRef: safeNumber(details.Reserved_Account_Id) ?? details.accountNumber,
        };
      })
      .find((candidate) => candidate !== null);
    if (!response.ok || !account) {
      throw new ProviderError('REJECTED', `upstream rejected (${response.status})`);
    }
    return account;
  }

  const notEnabled = (): never => {
    throw new ProviderError('UNAVAILABLE', 'not enabled for the checkout-only launch');
  };

  return {
    driver: 'paymentpoint',
    requiredIdentity: ['bvn', 'name', 'phone'],
    listBanks: async () => notEnabled(),
    resolveAccount: async () => notEnabled(),
    async createFundingAccount({ userRef, name, email, bvn, phoneNumber }) {
      if (!/^\d{11}$/.test(bvn) || !name.trim() || !email.trim() || !phoneNumber.trim()) {
        throw new ProviderError('REJECTED', 'verified Accounts identity details are required');
      }
      return createAccount({
        reference: userRef,
        customerName: name.trim(),
        email: email.trim(),
        phoneNumber: phoneNumber.trim(),
        bvn,
        permanent: true,
      });
    },
    initiateTransfer: async () => notEnabled(),
    getTransferStatus: async () => notEnabled(),

    async createCheckoutAccount({ amount, customerName, phoneNumber, reference }) {
      if (!customerName?.trim() || !phoneNumber?.trim()) {
        throw new ProviderError('REJECTED', 'verified Accounts contact details are required');
      }
      return createAccount({
        reference,
        amount,
        customerName: customerName.trim(),
        phoneNumber: phoneNumber.trim(),
      });
    },

    verifyWebhook(rawBody, headers) {
      const received = headers.get('paymentpoint-signature');
      if (!received || !/^[a-f\d]{64}$/i.test(received)) return false;
      const expected = createHmac('sha256', credentials.webhookSecret).update(rawBody).digest();
      const actual = Buffer.from(received, 'hex');
      return actual.length === expected.length && timingSafeEqual(expected, actual);
    },

    parseWebhook(rawBody): ProviderEvent | null {
      let payload: unknown;
      try {
        payload = JSON.parse(rawBody);
      } catch {
        return null;
      }

      const event = asRecord(payload);
      if (
        event?.notification_status !== 'payment_successful' ||
        event.transaction_status !== 'success'
      ) {
        return null;
      }

      const transactionId = safeNumber(event.transaction_id);
      const receiver = asRecord(event.receiver);
      const accountNumber = receiver?.account_number;
      const amount = parseNairaToKobo(String(event.amount_paid));
      if (
        !transactionId ||
        transactionId.length > 200 ||
        typeof accountNumber !== 'string' ||
        !/^\d{8,20}$/.test(accountNumber) ||
        amount === null ||
        amount <= 0n
      ) {
        return null;
      }

      const referenceValue = event.reference ?? event.transaction_reference;
      const sender = receiver?.sender_name ?? event.sender_name;
      return {
        eventId: transactionId,
        occurredAt: new Date(),
        type: 'funding.received',
        accountNumber,
        reference: typeof referenceValue === 'string' ? referenceValue : null,
        amount,
        senderName: typeof sender === 'string' ? sender : null,
      };
    },
  };
}
