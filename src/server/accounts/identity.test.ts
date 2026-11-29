import { afterEach, describe, expect, it, vi } from 'vitest';

describe('verified Accounts identity lookup', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('fetches BVN and verified contact details from the Accounts internal endpoint', async () => {
    vi.stubEnv('ACCOUNTS_ISSUER', 'https://accounts.test/api/oidc');
    vi.stubEnv('ADMIN_CONFIG_URL', 'https://admin.test/api/config');
    vi.stubEnv('ADMIN_BOOTSTRAP_SECRET', 'b'.repeat(32));
    const fetchMock = vi.fn((input: URL | RequestInfo, _options?: RequestInit) => {
      if (String(input).startsWith('https://admin.test/')) {
        return Promise.resolve(Response.json({
          app: 'pay',
          config: { PAY_ACCOUNTS_INTERNAL_SECRET: 'test-internal-secret' },
        }));
      }
      return Promise.resolve(
        Response.json({ bvn: '12345678901', fullName: 'Test User', phone: '+2348012345678' }),
      );
    });
    vi.stubGlobal('fetch', fetchMock);
    vi.resetModules();

    const { getVerifiedAccountDetails } = await import('./identity');
    await expect(getVerifiedAccountDetails('42')).resolves.toEqual({
      bvn: '12345678901',
      name: 'Test User',
      phoneNumber: '+2348012345678',
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const accountsCall = fetchMock.mock.calls.find(([input]) =>
      String(input).startsWith('https://accounts.test/'),
    );
    expect(accountsCall).toBeDefined();
    const [url, options] = accountsCall!;
    expect(String(url)).toBe('https://accounts.test/api/internal/users/42/bvn');
    expect(options?.headers).toEqual({
      accept: 'application/json',
      'x-internal-secret': 'test-internal-secret',
    });
  });

  it('does not request Accounts identity details for a non-numeric subject', async () => {
    vi.stubEnv('ACCOUNTS_ISSUER', 'https://accounts.test/api/oidc');
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    vi.resetModules();

    const { getVerifiedAccountDetails } = await import('./identity');
    await expect(getVerifiedAccountDetails('not-an-account-id')).rejects.toMatchObject({
      code: 'SERVICE_UNAVAILABLE',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
