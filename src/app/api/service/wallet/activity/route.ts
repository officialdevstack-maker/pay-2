import { AppError } from '@/lib/errors';
import {
  parseBody,
  parseIdempotencyKey,
  readJson,
  listUnifiedWalletActivity,
  recordWalletActivity,
  parseUnifiedActivityQuery,
  serviceRoute,
  walletActivityBody,
} from '@/modules/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = serviceRoute(async (request, { caller }) => {
  const { sub, limit } = parseUnifiedActivityQuery(new URL(request.url).searchParams);
  return Response.json(await listUnifiedWalletActivity(caller, sub, limit));
});

export const POST = serviceRoute(async (request, { caller }) => {
  const body = parseBody(walletActivityBody, await readJson(request));
  const idempotencyKey = parseIdempotencyKey(request.headers.get('idempotency-key'));
  if (idempotencyKey !== body.reference) {
    throw new AppError('BAD_REQUEST', 'Idempotency-Key must match the Wallet transaction reference.', 400);
  }
  const result = await recordWalletActivity(caller, body);
  return Response.json(result, { status: result.recorded ? 201 : 200 });
});
