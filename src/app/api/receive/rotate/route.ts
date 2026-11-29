import { assertSameOrigin } from '@/lib/csrf';
import { AppError } from '@/lib/errors';
import { route } from '@/lib/request';
import { requireApiUser } from '@/modules/identity';
import { rotateReceiveCode } from '@/modules/receive';
import { getPayPolicyConfig } from '@/server/admin-config';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = route(async (request) => {
  assertSameOrigin(request);
  const user = await requireApiUser();
  const { features } = await getPayPolicyConfig();
  if (!features.scan) throw new AppError('NOT_FOUND', 'Not found.', 404);
  await rotateReceiveCode(user.id);
  return Response.json({ ok: true }, { headers: { 'cache-control': 'no-store' } });
});
