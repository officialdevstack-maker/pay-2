import {
  parseBody,
  parseIdempotencyKey,
  readJson,
  recordWalletActivity,
  serviceRoute,
  walletActivityBody,
} from '@/modules/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = serviceRoute(async (request, { caller }) => {
  const body = parseBody(walletActivityBody, await readJson(request));
  const idempotencyKey = parseIdempotencyKey(request.headers.get('idempotency-key'));
  if (idempotencyKey !== body.reference) {
    return Response.json(
      { error: { code: 'BAD_REQUEST', message: 'Idempotency-Key must match the Wallet transaction reference.' } },
      { status: 400 },
    );
  }
  const result = await recordWalletActivity(caller.clientId, body);
  return Response.json(result, { status: result.recorded ? 201 : 200 });
});
