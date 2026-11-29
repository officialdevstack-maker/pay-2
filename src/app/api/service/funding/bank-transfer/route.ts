import { parseBody, parseIdempotencyKey, readJson, serviceRoute, fundingBody, startFunding } from '@/modules/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = serviceRoute(async (request, { caller }) => {
  const idempotencyKey = parseIdempotencyKey(request.headers.get('idempotency-key'));
  const body = parseBody(fundingBody, await readJson(request));
  const result = await startFunding({
    clientId: caller.clientId,
    product: caller.product,
    sub: body.sub,
    amount: BigInt(body.amountKobo),
    idempotencyKey,
  });
  const { replayed, ...response } = result;
  return Response.json(response, { status: replayed ? 200 : 201 });
});
