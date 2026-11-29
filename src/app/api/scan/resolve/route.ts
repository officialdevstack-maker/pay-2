import { z } from 'zod';
import { assertSameOrigin } from '@/lib/csrf';
import { AppError } from '@/lib/errors';
import { route } from '@/lib/request';
import { resolveScan } from '@/lib/scan';
import { requireApiUser } from '@/modules/identity';
import { getPayPolicyConfig } from '@/server/admin-config';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const body = z.object({ value: z.string().min(1).max(2048) });

export const POST = route(async (request) => {
  assertSameOrigin(request);
  await requireApiUser();
  const { features } = await getPayPolicyConfig();
  if (!features.scan) throw new AppError('NOT_FOUND', 'Scan QR is unavailable.', 404);

  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) throw new AppError('VALIDATION_FAILED', 'Scan a payment code or paste the link.', 422);

  const target = resolveScan(parsed.data.value);
  if (target.kind === 'invalid') throw new AppError('SCAN_INVALID', 'This code is not a Spurs payment.', 422);

  const href = target.kind === 'checkout' ? `/checkout/${target.id}` : `/q/${target.token}`;
  return Response.json({ href }, { headers: { 'cache-control': 'no-store' } });
});
