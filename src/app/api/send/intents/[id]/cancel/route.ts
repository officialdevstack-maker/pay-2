import { assertSameOrigin } from '@/lib/csrf';
import { route } from '@/lib/request';
import { requireApiUser } from '@/modules/identity';
import { cancelTransferIntent } from '@/modules/send';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = route<{ params: Promise<{ id: string }> }>(async (request, { params }) => {
  assertSameOrigin(request);
  const user = await requireApiUser();
  const { id } = await params;
  await cancelTransferIntent(user.id, id);
  return Response.json({ ok: true }, { headers: { 'cache-control': 'no-store' } });
});
