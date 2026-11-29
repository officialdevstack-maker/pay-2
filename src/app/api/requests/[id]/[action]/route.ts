import { assertSameOrigin } from '@/lib/csrf';
import { AppError } from '@/lib/errors';
import { route } from '@/lib/request';
import { requireApiUser } from '@/modules/identity';
import { cancelRequest, declineRequest } from '@/modules/requests';
import { getPayPolicyConfig } from '@/server/admin-config';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = route<{ params: Promise<{ id: string; action: string }> }>(async (request, { params }) => {
  assertSameOrigin(request);
  const user = await requireApiUser();
  const { features } = await getPayPolicyConfig();
  if (!features.request) throw new AppError('NOT_FOUND', 'Not found.', 404);

  const { id, action } = await params;
  if (action === 'decline') await declineRequest(user.id, id);
  else if (action === 'cancel') await cancelRequest(user.id, id);
  else throw new AppError('NOT_FOUND', 'Not found.', 404);
  return Response.json({ ok: true }, { headers: { 'cache-control': 'no-store' } });
});
