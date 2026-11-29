import { approvePaymentRequest } from '@/modules/requests';
import { parseBody, pinBody, readJson, serviceRoute } from '@/modules/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = serviceRoute<{ params: Promise<{ id: string }> }>(async (request, { caller, params }) => {
  const { id } = await params;
  const { sub, pin } = parseBody(pinBody, await readJson(request));
  const { transfer, replayed } = await approvePaymentRequest({ product: caller.product, sub, id, pin });
  return Response.json({ transfer }, { status: replayed ? 200 : 201 });
});
