import { z } from 'zod';
import { AppError } from '@/lib/errors';
import { parseNairaToKobo } from '@/lib/money';
import { cleanNote } from '@/modules/transfers';

const KEY = /^[A-Za-z0-9_-]{16,128}$/;

const body = z.object({
  recipient: z.string().min(1).max(40),
  amount: z.string().min(1).max(24),
  note: z.string().max(200).nullish(),
});

const invalid = (message: string, fields?: string[]) =>
  new AppError('VALIDATION_FAILED', message, 422, fields ? { fields } : undefined);

export interface CreateIntentInput {
  recipientTag: string;
  amount: bigint;
  note: string | null;
  idempotencyKey: string;
}

export function parseCreateIntent(raw: unknown, idempotencyKey: string | null): CreateIntentInput {
  if (!idempotencyKey || !KEY.test(idempotencyKey)) {
    throw new AppError('BAD_REQUEST', 'A valid Idempotency-Key header is required.', 400);
  }
  const parsed = body.safeParse(raw);
  if (!parsed.success) {
    const fields = [...new Set(parsed.error.issues.map((issue) => String(issue.path[0] ?? '')))];
    throw invalid('Check the details and try again.', fields);
  }
  const amount = parseNairaToKobo(parsed.data.amount);
  if (amount === null) throw invalid('Enter a valid amount.', ['amount']);
  if (amount <= 0n) throw invalid('Enter an amount above ₦0.', ['amount']);
  return {
    recipientTag: parsed.data.recipient,
    amount,
    note: cleanNote(parsed.data.note),
    idempotencyKey,
  };
}
