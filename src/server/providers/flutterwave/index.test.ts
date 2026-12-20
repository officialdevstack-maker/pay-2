import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFlutterwaveProvider } from './index';

describe('Flutterwave provider', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('uses the verified Accounts BVN and name when creating a checkout account', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({
        status: 'success',
        data: {
          account_number: '1234567890',
          bank_name: 'Sample Bank',
          flw_ref: 'flw-ref-1',
        },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const provider = createFlutterwaveProvider({
      secretKey: 'test-secret',
      webhookHash: 'test-webhook',
    });
    await provider.createCheckoutAccount({
      reference: 'SPY_TEST_REFERENCE',
      amount: 12_500n,
      name: 'Spurs Pay Shop',
      expiresAt: new Date(),
      bvn: '12345678901',
      customerName: 'Test Account Holder',
    });

    const [, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(String(options.body))).toMatchObject({
      bvn: '12345678901',
      firstname: 'Test',
      lastname: 'Account Holder',
    });

    it('creates a hosted checkout for the selected method without collecting card data', async () => {
      const fetchMock = vi.fn().mockResolvedValue(
        Response.json({
          status: 'success',
          data: { link: 'https://checkout.flutterwave.com/v3/hosted/pay/session' },
        }),
      );
      vi.stubGlobal('fetch', fetchMock);
      const provider = createFlutterwaveProvider({
        secretKey: 'test-secret',
        webhookHash: 'test-webhook',
      });

      await expect(provider.createHostedCheckout?.({
        reference: 'SPY_0123456789ABCDEF',
        amount: 12_500n,
        method: 'ussd',
        name: 'Test User',
        email: 'test@example.com',
        returnUrl: 'https://wallet.example.com/dashboard/topup/return?ref=SPY_0123456789ABCDEF',
      })).resolves.toEqual({
        checkoutUrl: 'https://checkout.flutterwave.com/v3/hosted/pay/session',
      });
      const [, options] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(JSON.parse(String(options.body))).toMatchObject({
        tx_ref: 'SPY_0123456789ABCDEF',
        payment_options: 'ussd',
        currency: 'NGN',
      });
      expect(JSON.stringify(options.body)).not.toContain('card_number');
    });
  });
});
