import { z } from 'zod';
import { SERVICE_API } from '@/config/service';
import { AppError } from '@/lib/errors';

const sub = z.string().regex(/^[A-Za-z0-9._:-]{1,128}$/, 'Invalid user reference.');
const pin = z.string().min(1).max(32);
const KEY = /^[A-Za-z0-9_-]{16,128}$/;

// strictObject: unknown keys are rejected, so a caller can never smuggle in `product`.
export const subBody = z.strictObject({ sub });
export const pinBody = z.strictObject({ sub, pin });
export const fundingBody = z.strictObject({
  sub,
  amountKobo: z.string().regex(/^[1-9]\d{0,14}$/, 'Amount must be whole kobo above zero.'),
});
export const fundingAccountBody = z.strictObject({
  sub,
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().email().max(254),
});
export const walletCheckoutBody = z.strictObject({
  sub,
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().email().max(254),
  amountKobo: z.string().regex(/^[1-9]\d{0,14}$/, 'Amount must be whole kobo above zero.'),
  method: z.enum(['card', 'ussd']),
});
export const walletActivityBody = z.strictObject({
  sub,
  reference: z.string().regex(/^wtx_[a-f0-9]{20}$/),
  asset: z.string().regex(/^[A-Z0-9]{2,12}$/),
  decimals: z.number().int().min(0).max(18),
  direction: z.enum(['credit', 'debit']),
  amountMinor: z.string().regex(/^[1-9]\d{0,37}$/),
  source: z.enum([
    'top_up',
    'gift_card',
    'crypto_deposit',
    'payment',
    'withdrawal',
    'transfer_in',
    'transfer_out',
    'conversion',
    'task_reward',
    'referral_bonus',
    'signup_bonus',
  ]),
  relatedRef: z.string().max(200).nullish(),
  description: z.string().max(500).nullish(),
  occurredAt: z.string().datetime({ offset: true }),
});
export const transferBody = z.strictObject({
  fromSub: sub,
  toSub: sub,
  amountKobo: z.string().regex(/^[1-9]\d{0,14}$/, 'Amount must be whole kobo above zero.'),
  note: z.string().max(200).nullish(),
  pin,
});

const invalid = (message: string, fields?: string[]) =>
  new AppError('VALIDATION_FAILED', message, 422, fields ? { fields } : undefined);

export async function readJson(request: Request): Promise<unknown> {
  return request.json().catch(() => {
    throw new AppError('BAD_REQUEST', 'Invalid request.', 400);
  });
}

export function parseBody<S extends z.ZodType>(schema: S, raw: unknown): z.output<S> {
  const parsed = schema.safeParse(raw);
  if (parsed.success) return parsed.data;
  const fields = [
    ...new Set(
      parsed.error.issues.flatMap((issue) =>
        'keys' in issue ? issue.keys : [String(issue.path[0] ?? 'body')],
      ),
    ),
  ];
  throw invalid('Check the details and try again.', fields);
}

export function parseIdempotencyKey(value: string | null): string {
  if (!value || !KEY.test(value)) {
    throw new AppError('BAD_REQUEST', 'A valid Idempotency-Key header is required.', 400);
  }
  return value;
}

export function parseUnifiedActivityQuery(params: URLSearchParams) {
  const subValue = parseSub(params.get('sub'));
  const limitRaw = params.get('limit');
  if (limitRaw !== null && !/^\d{1,3}$/.test(limitRaw)) throw invalid('Invalid limit.', ['limit']);
  return {
    sub: subValue,
    limit: limitRaw === null ? 200 : Math.min(Math.max(Number(limitRaw), 1), 200),
  };
}

export function parseSub(value: string | null): string {
  const parsed = sub.safeParse(value);
  if (!parsed.success) throw invalid('Provide a valid sub.', ['sub']);
  return parsed.data;
}

export function parseActivityQuery(params: URLSearchParams) {
  const cursorRaw = params.get('cursor');
  if (cursorRaw !== null && !/^\d{1,18}$/.test(cursorRaw)) throw invalid('Invalid cursor.', ['cursor']);
  const limitRaw = params.get('limit');
  if (limitRaw !== null && !/^\d{1,3}$/.test(limitRaw)) throw invalid('Invalid limit.', ['limit']);
  const { default: fallback, max } = SERVICE_API.activityPageSize;
  return {
    sub: parseSub(params.get('sub')),
    cursor: cursorRaw === null ? null : BigInt(cursorRaw),
    limit: limitRaw === null ? fallback : Math.min(Math.max(Number(limitRaw), 1), max),
  };
}
