import { AppError } from '@/lib/errors';
import { getProvidersForMethod } from '@/server/providers';
import { serviceRoute } from '@/modules/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = serviceRoute(async (_request, { caller }) => {
  if (caller.product !== 'wallet') {
    throw new AppError('FORBIDDEN', 'This client cannot inspect Wallet payment methods.', 403);
  }
  const [card, ussd] = await Promise.all([
    getProvidersForMethod('card'),
    getProvidersForMethod('ussd'),
  ]);
  return Response.json({
    methods: [
      ...(card.length ? [{ id: 'card' as const, providers: card }] : []),
      ...(ussd.length ? [{ id: 'ussd' as const, providers: ussd }] : []),
    ],
  });
});
