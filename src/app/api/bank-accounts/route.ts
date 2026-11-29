import { z } from 'zod';
import { assertSameOrigin } from '@/lib/csrf';
import { AppError } from '@/lib/errors';
import { route } from '@/lib/request';
import { requireMoneyUser } from '@/modules/identity';
import { linkBankAccount, listBankAccounts } from '@/modules/bank-accounts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const inputSchema = z.object({
  bankCode: z.string(),
  accountNumber: z.string(),
});

export const GET = route(async () => {
  const user = await requireMoneyUser();
  return Response.json({ accounts: await listBankAccounts(user.id) });
});

export const POST = route(async (request) => {
  assertSameOrigin(request);
  const user = await requireMoneyUser();
  const parsed = inputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    throw new AppError('VALIDATION_FAILED', 'Enter a valid bank and account number.', 422);
  }
  const account = await linkBankAccount({
    userId: user.id,
    bankCode: parsed.data.bankCode,
    accountNumber: parsed.data.accountNumber,
  });
  return Response.json({ account }, { status: 201 });
});
