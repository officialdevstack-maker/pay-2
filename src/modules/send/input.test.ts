import { describe, expect, it } from 'vitest';
import { parseCreateIntent } from './input';

const key = 'intent-0123456789abcdef';
const valid = { recipient: '@ada', amount: '1,250.50', note: '  lunch\n money ' };

describe('parseCreateIntent', () => {
  it('parses Naira into kobo and cleans the note', () => {
    expect(parseCreateIntent(valid, key)).toEqual({
      recipientTag: '@ada',
      amount: 125050n,
      note: 'lunch money',
      idempotencyKey: key,
    });
  });

  it('turns a blank note into null', () => {
    expect(parseCreateIntent({ ...valid, note: '   ' }, key).note).toBeNull();
  });

  it('needs a well-formed idempotency key', () => {
    for (const bad of [null, '', 'short', 'has spaces in it for sure']) {
      expect(() => parseCreateIntent(valid, bad)).toThrow(/Idempotency-Key/);
    }
  });

  it('rejects invalid or zero amounts and a missing recipient', () => {
    for (const amount of ['0', '0.00', 'abc', '-5', '1.234']) {
      expect(() => parseCreateIntent({ ...valid, amount }, key)).toThrow();
    }
    expect(() => parseCreateIntent({ ...valid, recipient: '' }, key)).toThrow();
  });
});
