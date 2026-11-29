import 'server-only';
import { env } from '@/env';
import { AppError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { getAdminPayConfig } from '@/server/admin-config';

export interface VerifiedAccountDetails {
  bvn: string | null;
  name: string | null;
  phoneNumber: string | null;
}

const unavailable = () =>
  new AppError('SERVICE_UNAVAILABLE', 'We could not verify your account. Try again shortly.', 503);

export async function getVerifiedAccountDetails(accountsSub: string): Promise<VerifiedAccountDetails> {
  if (!/^\d+$/.test(accountsSub)) throw unavailable();
  const config = await getAdminPayConfig();
  const internalSecret = config.PAY_ACCOUNTS_INTERNAL_SECRET?.trim();
  if (!internalSecret) throw unavailable();

  let response: Response;
  try {
    const url = new URL(
      `/api/internal/users/${encodeURIComponent(accountsSub)}/bvn`,
      env.ACCOUNTS_ISSUER,
    );
    response = await fetch(url, {
      headers: {
        accept: 'application/json',
        'x-internal-secret': internalSecret,
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(5_000),
    });
  } catch {
    logger.error('Accounts identity lookup failed');
    throw unavailable();
  }

  if (!response.ok) {
    logger.error('Accounts identity lookup was rejected', { status: response.status });
    throw unavailable();
  }

  const body: unknown = await response.json().catch(() => null);
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    logger.error('Accounts identity lookup returned an invalid response');
    throw unavailable();
  }

  const record = body as Record<string, unknown>;
  const bvn = record.bvn;
  const name = record.name;
  const phoneNumber = record.phoneNumber;
  if (
    (bvn !== null && (typeof bvn !== 'string' || !/^\d{11}$/.test(bvn))) ||
    (name !== null && typeof name !== 'string') ||
    (phoneNumber !== null && typeof phoneNumber !== 'string')
  ) {
    logger.error('Accounts identity lookup returned invalid identity fields');
    throw unavailable();
  }

  return {
    bvn: typeof bvn === 'string' ? bvn : null,
    name: typeof name === 'string' && name.trim() ? name.trim() : null,
    phoneNumber: typeof phoneNumber === 'string' && phoneNumber.trim() ? phoneNumber.trim() : null,
  };
}
