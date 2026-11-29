import { assertSameOrigin } from '@/lib/csrf';
import { route } from '@/lib/request';
import { requireMoneyUser } from '@/modules/identity';
import { unlinkBankAccount } from '@/modules/bank-accounts';
import { AppError } from '@/lib/errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const DELETE = route<{ params: Promise<{ id: string }> }>(async (request, { params }) => {
  assertSameOrigin(request);
  const user = await requireMoneyUser();
  const { id } = await params;
  if (!(await unlinkBankAccount(user.id, id))) {
    throw new AppError('NOT_FOUND', 'We could not find that bank account.', 404);
  }
  return Response.json({ ok: true });
});
