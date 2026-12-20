import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ensureWalletFundingAccounts } from '@/modules/funding/accounts';
import { getAdminPayConfig } from '@/server/admin-config';
import { POST } from './route';

vi.mock('@/modules/funding/accounts', () => ({
  ensureWalletFundingAccounts: vi.fn(),
}));
vi.mock('@/server/admin-config', () => ({
  getAdminPayConfig: vi.fn(),
}));
vi.mock('@/env', () => ({
  env: { NODE_ENV: 'test', INTERNAL_API_SECRET: '' },
}));

const secret = 'wallet-shared-secret';
const body = { sub: 'account-123', name: 'Wallet User', email: 'user@example.com' };
const accounts = [{
  provider: 'flutterwave' as const,
  status: 'active' as const,
  accountNumber: '0123456789',
  accountName: 'Wallet User',
  bankName: 'Example Bank',
}];

function request(withSecret = true) {
  return new Request('https://pay.test/api/private/wallet/funding/accounts', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(withSecret ? { 'x-internal-secret': secret } : {}),
    },
    body: JSON.stringify(body),
  });
}

describe('POST /api/private/wallet/funding/accounts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getAdminPayConfig).mockResolvedValue({
      PAY_WALLET_INTERNAL_SECRET: secret,
    });
    vi.mocked(ensureWalletFundingAccounts).mockResolvedValue(accounts);
  });

  it('provisions accounts only with the configured shared secret', async () => {
    const response = await POST(request(), {});

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ accounts });
    expect(ensureWalletFundingAccounts).toHaveBeenCalledWith({
      clientId: 'wallet-internal',
      product: 'wallet',
      ...body,
    });
  });

  it('rejects missing or incorrect secrets', async () => {
    for (const req of [request(false), new Request('https://pay.test/api/private/wallet/funding/accounts', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-internal-secret': 'incorrect' },
      body: JSON.stringify(body),
    })]) {
      const response = await POST(req, {});
      expect(response.status).toBe(403);
    }

    expect(ensureWalletFundingAccounts).not.toHaveBeenCalled();
  });

  it('fails closed when no shared secret is configured', async () => {
    vi.mocked(getAdminPayConfig).mockResolvedValue({});

    const response = await POST(request(), {});

    expect(response.status).toBe(503);
    expect(ensureWalletFundingAccounts).not.toHaveBeenCalled();
  });
});
