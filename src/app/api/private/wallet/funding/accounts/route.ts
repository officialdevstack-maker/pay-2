import { timingSafeEqual } from 'node:crypto';
import { AppError } from '@/lib/errors';
import { route } from '@/lib/request';
import { ensureWalletFundingAccounts } from '@/modules/funding/accounts';
import { fundingAccountBody, parseBody, readJson } from '@/modules/service/input';
import { getAdminPayConfig } from '@/server/admin-config';
import { env } from '@/env';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function matchesSecret(provided: string, expected: string): boolean {
  const providedBytes = Buffer.from(provided);
  const expectedBytes = Buffer.from(expected);
  return providedBytes.length > 0
    && providedBytes.length === expectedBytes.length
    && timingSafeEqual(providedBytes, expectedBytes);
}

export const POST = route(async (request) => {
  const config = await getAdminPayConfig();
  const expectedSecret = config.PAY_WALLET_INTERNAL_SECRET?.trim()
    || (env.NODE_ENV === 'production' ? '' : env.INTERNAL_API_SECRET.trim());
  if (!expectedSecret) {
    throw new AppError('SERVICE_UNAVAILABLE', 'Wallet internal API is not configured.', 503);
  }

  const providedSecret = request.headers.get('x-internal-secret') ?? '';
  if (!matchesSecret(providedSecret, expectedSecret)) {
    throw new AppError('FORBIDDEN', 'Forbidden.', 403);
  }

  const body = parseBody(fundingAccountBody, await readJson(request));
  const accounts = await ensureWalletFundingAccounts({
    clientId: 'wallet-internal',
    product: 'wallet',
    ...body,
  });
  return Response.json({ accounts });
});
