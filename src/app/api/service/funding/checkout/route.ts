import { getWalletCheckoutStatus, startWalletCheckout } from '@/modules/funding/checkout';
import {
  parseBody,
  parseIdempotencyKey,
  parseSub,
  readJson,
  serviceRoute,
  walletCheckoutBody,
} from '@/modules/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = serviceRoute(async (request, { caller }) => {
  const body = parseBody(walletCheckoutBody, await readJson(request));
  const idempotencyKey = parseIdempotencyKey(request.headers.get('idempotency-key'));
  const amount = BigInt(body.amountKobo);
  const result = await startWalletCheckout({
    clientId: caller.clientId,
    product: caller.product,
    ...body,
    amount,
    idempotencyKey,
  });
  return Response.json(result);
});

export const GET = serviceRoute(async (request, { caller }) => {
  const url = new URL(request.url);
  const sub = parseSub(url.searchParams.get('sub'));
  const reference = url.searchParams.get('reference') ?? '';
  if (!/^SPY_[A-Z0-9]{16}$/.test(reference)) {
    return Response.json({ error: 'Invalid reference.' }, { status: 400 });
  }
  const status = await getWalletCheckoutStatus({
    clientId: caller.clientId,
    product: caller.product,
    sub,
    reference,
  });
  return Response.json(status);
});
