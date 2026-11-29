import { env } from '@/env';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ScanTarget =
  | { kind: 'checkout'; id: string }
  | { kind: 'person'; token: string }
  | { kind: 'invalid' };

export function resolveScan(raw: string): ScanTarget {
  const value = raw.trim();
  if (!value || value.length > 2048) return { kind: 'invalid' };

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return { kind: 'invalid' };
  }

  if (url.origin !== new URL(env.APP_URL).origin || url.username || url.password) {
    return { kind: 'invalid' };
  }

  const checkout = /^\/checkout\/([^/]+)\/?$/.exec(url.pathname)?.[1];
  if (checkout) {
    return UUID.test(checkout) ? { kind: 'checkout', id: checkout.toLowerCase() } : { kind: 'invalid' };
  }

  const token = /^\/q\/([A-Za-z0-9_-]{22})\/?$/.exec(url.pathname)?.[1];
  return token ? { kind: 'person', token } : { kind: 'invalid' };
}
