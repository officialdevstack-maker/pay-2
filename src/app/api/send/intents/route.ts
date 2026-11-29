import { assertSameOrigin } from '@/lib/csrf';
import { AppError } from '@/lib/errors';
import { route } from '@/lib/request';
import { requireMoneyUser } from '@/modules/identity';
import { createTransferIntent, parseCreateIntent } from '@/modules/send';
import { getPayPolicyConfig } from '@/server/admin-config';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = route(async (request) => {
  assertSameOrigin(request);
  const user = await requireMoneyUser();
  const { features } = await getPayPolicyConfig();
  if (!features.send) throw new AppError('NOT_FOUND', 'Not found.', 404);

  const raw = await request.json().catch(() => {
    throw new AppError('BAD_REQUEST', 'Invalid request.', 400);
  });
  const input = parseCreateIntent(raw, request.headers.get('idempotency-key'));
  const { intent, replayed } = await createTransferIntent({ id: user.id }, input);
  return Response.json({ intent }, { status: replayed ? 200 : 201, headers: { 'cache-control': 'no-store' } });
});
