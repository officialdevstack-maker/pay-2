import { createHmac } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPaymentPointProvider } from './index';

const credentials = {
  apiKey: 'test-api-key',
  apiSecret: 'test-api-secret',
  businessId: 'test-business-id',
  webhookSecret: 'test-webhook-secret',
};

describe('PaymentPoint provider', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('creates a dynamic checkout account using the verified Accounts contact details', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({
        bankAccounts: [{
          accountNumber: '1234567890',
          accountName: 'Test User',
          bankName: 'Sample Bank',
          Reserved_Account_Id: 'reserved-1',
        }],
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const provider = createPaymentPointProvider(credentials);
    await expect(provider.createCheckoutAccount({
      reference: 'SPY_TEST_REFERENCE',
      amount: 12_500n,
      name: 'Spurs Pay Shop',
      expiresAt: new Date(),
      customerName: 'Test User',
      phoneNumber: '+2348012345678',
    })).resolves.toMatchObject({
      accountNumber: '1234567890',
      accountName: 'Test User',
      bankName: 'Sample Bank',
      providerRef: 'reserved-1',
    });

    it('creates a permanent Wallet account from verified details without adding a payment amount', async () => {
      const fetchMock = vi.fn().mockResolvedValue(
        Response.json({
          bankAccounts: [{
            accountNumber: '1234567890',
            accountName: 'Test User',
            bankName: 'Sample Bank',
            Reserved_Account_Id: 'reserved-permanent',
          }],
        }),
      );
      vi.stubGlobal('fetch', fetchMock);
      const provider = createPaymentPointProvider(credentials);

      await expect(provider.createFundingAccount({
        userRef: 'accounts-sub-1',
        name: 'Test User',
        email: 'test@example.com',
        bvn: '12345678901',
        phoneNumber: '+2348012345678',
      })).resolves.toMatchObject({
        accountNumber: '1234567890',
        providerRef: 'reserved-permanent',
      });

      const [, options] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(JSON.parse(String(options.body))).toMatchObject({
        email: 'test@example.com',
        idType: 'bvn',
        idNumber: '12345678901',
        businessId: 'test-business-id',
      });
      expect(JSON.parse(String(options.body))).not.toHaveProperty('amount');
    });

    const [url, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.paymentpoint.co/api/v1/createVirtualAccount');
    expect(JSON.parse(String(options.body))).toMatchObject({
      name: 'Test User',
      phoneNumber: '+2348012345678',
      accountType: 'dynamic',
      amount: 125,
    });
  });

  it('verifies PaymentPoint signatures and parses successful funding events', () => {
    const body = JSON.stringify({
      notification_status: 'payment_successful',
      transaction_status: 'success',
      transaction_id: 'transaction-1',
      receiver: { account_number: '1234567890', sender_name: 'Sender' },
      amount_paid: 125,
    });
    const signature = createHmac('sha256', credentials.webhookSecret).update(body).digest('hex');
    const provider = createPaymentPointProvider(credentials);

    expect(provider.verifyWebhook(body, new Headers({ 'paymentpoint-signature': signature }))).toBe(true);
    expect(provider.verifyWebhook(`${body} `, new Headers({ 'paymentpoint-signature': signature }))).toBe(false);
    expect(provider.parseWebhook(body)).toMatchObject({
      type: 'funding.received',
      eventId: 'transaction-1',
      accountNumber: '1234567890',
      amount: 12_500n,
      senderName: 'Sender',
    });
    expect(provider.parseWebhook('not json')).toBeNull();
  });
});
