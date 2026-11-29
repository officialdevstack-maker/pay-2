import { getFundingStatus, parseSub, serviceRoute } from '@/modules/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = serviceRoute<{ params: Promise<{ fundingId: string }> }>(
  async (request, { caller, params }) => {
    const { fundingId } = await params;
    const sub = parseSub(new URL(request.url).searchParams.get('sub'));
    return Response.json(
      await getFundingStatus({
        clientId: caller.clientId,
        product: caller.product,
        sub,
        fundingId,
      }),
    );
  },
);
