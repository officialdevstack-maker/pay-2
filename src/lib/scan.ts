import { env } from '@/env';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ScanTarget = { kind: 'checkout'; id: string } | { kind: 'invalid' };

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

  const id = /^\/checkout\/([^/]+)\/?$/.exec(url.pathname)?.[1];
  if (!id || !UUID.test(id)) return { kind: 'invalid' };
  return { kind: 'checkout', id: id.toLowerCase() };
}
