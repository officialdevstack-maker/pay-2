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
  });
});
