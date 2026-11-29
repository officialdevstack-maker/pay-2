import { afterEach, describe, expect, it, vi } from 'vitest';

describe('verified Accounts identity lookup', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('fetches BVN and verified contact details from the Accounts internal endpoint', async () => {
    vi.stubEnv('ACCOUNTS_ISSUER', 'https://accounts.test/api/oidc');
    vi.stubEnv('ACCOUNTS_INTERNAL_SECRET', 'test-internal-secret');
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({ bvn: '12345678901', name: 'Test User', phoneNumber: '+2348012345678' }),
    );
    vi.stubGlobal('fetch', fetchMock);
    vi.resetModules();

    const { getVerifiedAccountDetails } = await import('./identity');
    await expect(getVerifiedAccountDetails('42')).resolves.toEqual({
      bvn: '12345678901',
      name: 'Test User',
      phoneNumber: '+2348012345678',
    });

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, options] = fetchMock.mock.calls[0] as [URL, RequestInit];
    expect(String(url)).toBe('https://accounts.test/api/internal/users/42/bvn');
    expect(options.headers).toEqual({
      accept: 'application/json',
      'x-internal-secret': 'test-internal-secret',
    });
  });

  it('does not request Accounts identity details for a non-numeric subject', async () => {
    vi.stubEnv('ACCOUNTS_ISSUER', 'https://accounts.test/api/oidc');
    vi.stubEnv('ACCOUNTS_INTERNAL_SECRET', 'test-internal-secret');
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
