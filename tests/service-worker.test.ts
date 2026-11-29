import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const sw = readFileSync('public/sw.js', 'utf8');

describe('service worker', () => {
  it('precaches only the offline page and only handles navigations', () => {
    expect(sw).not.toMatch(/\.put\(|addAll\(/);
    expect(sw.match(/cache\.add\(/g)).toHaveLength(1);
    expect(sw).toContain("request.mode !== 'navigate'");
    expect(sw).not.toContain('/api/');
  });
});
