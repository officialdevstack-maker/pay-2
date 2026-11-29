import 'server-only';
import { and, asc, eq } from 'drizzle-orm';
import { AppError } from '@/lib/errors';
import { isBrandSafe, mapProviderError, getProvider } from '@/server/providers';
import { db } from '@/server/db/client';
import { bankAccounts } from '@/server/db/schema';

export interface BankAccountView {
  id: string;
  bankCode: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
  status: 'active' | 'needs_attention';
}

export async function listBankAccounts(userId: string): Promise<BankAccountView[]> {
  const rows = await db
    .select()
    .from(bankAccounts)
    .where(eq(bankAccounts.userId, userId))
    .orderBy(asc(bankAccounts.createdAt));
  return rows.map((row) => ({
    id: row.id,
    bankCode: row.bankCode,
    bankName: row.bankName,
    accountNumber: row.accountNumber,
    accountName: row.accountName,
    status: row.status,
  }));
}

export async function linkBankAccount(input: {
  userId: string;
  bankCode: string;
  accountNumber: string;
}): Promise<BankAccountView> {
  if (!/^[A-Za-z0-9_-]{2,20}$/.test(input.bankCode) || !/^[0-9]{8,20}$/.test(input.accountNumber)) {
    throw new AppError('VALIDATION_FAILED', 'Enter a valid bank and account number.', 422);
  }

  let resolved;
  try {
    const provider = await getProvider();
    resolved = await provider.resolveAccount(input);
  } catch (error) {
    throw mapProviderError(error);
  }

  if (
    resolved.bankCode !== input.bankCode ||
    resolved.accountNumber !== input.accountNumber ||
    !isBrandSafe(resolved.accountName)
  ) {
    throw new AppError('ACCOUNT_NOT_FOUND', 'We could not verify that account.', 404);
  }

  const provider = await getProvider();
  const banks = await provider.listBanks();
  const bank = banks.find((item) => item.code === resolved.bankCode);
  if (!bank || !isBrandSafe(bank.name)) {
    throw new AppError('ACCOUNT_NOT_FOUND', 'We could not identify that bank.', 404);
  }

  const [linked] = await db
    .insert(bankAccounts)
    .values({
      userId: input.userId,
      bankCode: resolved.bankCode,
      bankName: bank.name,
      accountNumber: resolved.accountNumber,
      accountName: resolved.accountName,
    })
    .onConflictDoUpdate({
      target: [bankAccounts.userId, bankAccounts.bankCode, bankAccounts.accountNumber],
      set: { bankName: bank.name, accountName: resolved.accountName, status: 'active' },
    })
    .returning();
  if (!linked) throw new AppError('INTERNAL', 'Could not save this bank account.');

  return {
    id: linked.id,
    bankCode: linked.bankCode,
    bankName: linked.bankName,
    accountNumber: linked.accountNumber,
    accountName: linked.accountName,
    status: linked.status,
  };
}

export async function unlinkBankAccount(userId: string, accountId: string): Promise<boolean> {
  if (!/^[0-9a-f-]{36}$/i.test(accountId)) return false;
  const deleted = await db
    .delete(bankAccounts)
    .where(and(eq(bankAccounts.id, accountId), eq(bankAccounts.userId, userId)))
    .returning({ id: bankAccounts.id });
  return deleted.length > 0;
}
