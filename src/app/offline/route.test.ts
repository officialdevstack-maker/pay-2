import { describe, expect, it } from 'vitest';
import { GET } from './route';

describe('offline page', () => {
  it('is self-contained, honest and free of user data', async () => {
    const response = GET();
    const html = await response.text();
    expect(response.headers.get('content-type')).toContain('text/html');
    expect(html).toContain('You appear to be offline.');
    expect(html).not.toMatch(/<script|₦|SPY_/);
  });
});
