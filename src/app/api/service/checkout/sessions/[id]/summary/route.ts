import { getCheckoutSummaryForWallet } from '@/modules/checkout';
import { parseSub, serviceRoute } from '@/modules/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = serviceRoute<{ params: Promise<{ id: string }> }>(async (request, { caller, params }) => {
  const { id } = await params;
  const sub = parseSub(new URL(request.url).searchParams.get('sub'));
  return Response.json({
    summary: await getCheckoutSummaryForWallet({ product: caller.product, sessionId: id, sub }),
  });
});
