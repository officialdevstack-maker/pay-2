import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const GOOD = {
  NODE_ENV: 'development',
  APP_URL: 'http://localhost:3000',
  DATABASE_URL: 'postgres://u:p@localhost/db',
  SESSION_SECRET: 'x'.repeat(32),
  PIN_PEPPER: 'y'.repeat(32),
  ACCOUNTS_ISSUER: 'https://accounts.test/api/oidc',
  ACCOUNTS_CLIENT_ID: 'id',
  ACCOUNTS_CLIENT_SECRET: 'secret',
  ADMIN_IDENTITY_PUBLIC_KEY: '',
  SERVICE_CLIENTS: '',
};

function load(overrides: Record<string, string> = {}) {
  vi.resetModules();
  for (const [key, value] of Object.entries({ ...GOOD, ...overrides })) vi.stubEnv(key, value);
  return import('./env');
}

describe('env', () => {
  beforeEach(() => vi.unstubAllEnvs());
  afterEach(() => vi.unstubAllEnvs());

  it(
    'accepts a valid configuration',
    async () => {
      const { env } = await load();
      expect(env.ADMIN_CONFIG_URL).toBe('');
      expect(env.WALLET_APP_URL).toBe('');
    },
    15_000,
  );

  it('allows a blank database URL in local test runs', async () => {
    const { env } = await load({ DATABASE_URL: '' });
    expect(env.DATABASE_URL).toBe('');
  });

  it('fails boot on a short session secret', async () => {
    await expect(load({ SESSION_SECRET: 'short' })).rejects.toThrow(/SESSION_SECRET/);
  });

  it('requires both notification service credentials together', async () => {
    await expect(load({ NOTIFICATIONS_SERVICE_URL: 'https://admin.test' })).rejects.toThrow(
      /Configure both notification service URL and API key/,
    );
  });

  it('requires an Accounts client secret', async () => {
    await expect(load({ ACCOUNTS_CLIENT_SECRET: '' })).rejects.toThrow(/ACCOUNTS_CLIENT_SECRET/);
  });

  it('does not require a separate SMTP configuration in production', async () => {
    const { env } = await load({
      NODE_ENV: 'production',
      PIN_PEPPER: 'p'.repeat(32),
      CONTACT_PEPPER: 'c'.repeat(32),
      ADMIN_CONFIG_URL: 'https://admin.test/api/config',
      ADMIN_BOOTSTRAP_SECRET: 'b'.repeat(32),
      ADMIN_IDENTITY_PUBLIC_KEY: 'test public key',
      PAYMENTS_WEBHOOK_TOKEN: 'w'.repeat(24),
    });

    expect(env).not.toHaveProperty('SMTP_URL');
    expect(env).not.toHaveProperty('EMAIL_DRIVER');
  });

  it('requires the Admin config endpoint and bootstrap secret in production', async () => {
    await expect(load({ NODE_ENV: 'production' })).rejects.toThrow(/ADMIN_CONFIG_URL/);
  });

  it('requires the Admin identity verification key in production', async () => {
    await expect(load({ NODE_ENV: 'production' })).rejects.toThrow(/ADMIN_IDENTITY_PUBLIC_KEY/);
  });

  it('refuses a service client that would act as pay', async () => {
    await expect(load({ SERVICE_CLIENTS: 'spurs-wallet=pay' })).rejects.toThrow(/SERVICE_CLIENTS/);
  });

  it("refuses Pay's own client as a service client", async () => {
    await expect(load({ SERVICE_CLIENTS: 'id=wallet' })).rejects.toThrow(/SERVICE_CLIENTS/);
  });
});
