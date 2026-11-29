import { payCheckoutWithWallet } from '@/modules/checkout';
import { parseBody, parseIdempotencyKey, pinBody, readJson, serviceRoute } from '@/modules/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = serviceRoute<{ params: Promise<{ id: string }> }>(async (request, { caller, params }) => {
  const { id } = await params;
  const idempotencyKey = parseIdempotencyKey(request.headers.get('idempotency-key'));
  const { sub, pin } = parseBody(pinBody, await readJson(request));
  const { payment, replayed } = await payCheckoutWithWallet({
    product: caller.product,
    sessionId: id,
    sub,
    pin,
    idempotencyKey,
  });
  return Response.json({ payment }, { status: replayed ? 200 : 201 });
});
