import { describe, expect, it } from 'vitest';
import { parseUnifiedActivityQuery, walletActivityBody } from '@/modules/service/input';

const validEvent = {
  sub: 'account-user-123',
  reference: 'wtx_0123456789abcdefabcd',
  asset: 'BTC',
  decimals: 8,
  direction: 'credit',
  amountMinor: '12345678901234567890',
  source: 'crypto_deposit',
  relatedRef: 'chain-tx-reference',
  description: 'Deposit confirmed',
  occurredAt: '2026-12-19T10:20:30.000Z',
};

describe('Wallet activity input', () => {
  it('accepts precise crypto amounts and rejects extra fields', () => {
    expect(walletActivityBody.safeParse(validEvent).success).toBe(true);
    expect(walletActivityBody.safeParse({ ...validEvent, product: 'pay' }).success).toBe(false);
  });

  it('rejects invalid stable references, decimals, and zero amounts', () => {
    expect(walletActivityBody.safeParse({ ...validEvent, reference: 'wtx_not-stable' }).success).toBe(false);
    expect(walletActivityBody.safeParse({ ...validEvent, decimals: 19 }).success).toBe(false);
    expect(walletActivityBody.safeParse({ ...validEvent, amountMinor: '0' }).success).toBe(false);
  });

  it('requires a valid subject and clamps the unified-history page size', () => {
    expect(parseUnifiedActivityQuery(new URLSearchParams({ sub: 'abc', limit: '999' }))).toEqual({
      sub: 'abc',
      limit: 200,
    });
    expect(() => parseUnifiedActivityQuery(new URLSearchParams({ limit: '20' }))).toThrow();
  });
});
