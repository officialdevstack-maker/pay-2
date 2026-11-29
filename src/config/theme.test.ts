import { describe, expect, it } from 'vitest';
import { parseTheme } from './theme';

describe('parseTheme', () => {
  it('accepts known choices and falls back to system', () => {
    expect(parseTheme('dark')).toBe('dark');
    expect(parseTheme('light')).toBe('light');
    for (const bad of [undefined, null, '', 'sepia', 'DARK']) expect(parseTheme(bad)).toBe('system');
  });
});
