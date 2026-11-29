import { describe, expect, it } from 'vitest';
import { ACTIVITY_SOURCES, parseFilter } from './index';

it('lists every owning service a feed item can come from', () => {
  expect(ACTIVITY_SOURCES).toEqual(['checkout', 'transfer', 'request', 'funding', 'reward']);
});

describe('parseFilter', () => {
  it('falls back to all for removed filter values', () => {
    expect(parseFilter('added')).toBe('all');
  });
});
