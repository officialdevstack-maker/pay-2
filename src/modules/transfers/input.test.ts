import { describe, expect, it } from 'vitest';
import { cleanNote } from './input';

describe('cleanNote', () => {
  it('collapses whitespace and control characters', () => {
    expect(cleanNote('  lunch\n money ')).toBe('lunch money');
  });

  it('turns blank input into null and caps the length', () => {
    expect(cleanNote('   ')).toBeNull();
    expect(cleanNote(null)).toBeNull();
    expect(cleanNote('x'.repeat(300))).toHaveLength(100);
  });
});
