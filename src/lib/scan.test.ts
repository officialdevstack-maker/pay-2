import { describe, expect, it } from 'vitest';
import { resolveScan } from './scan';

const id = '3f2b8c1e-9d4a-4e6b-8a7c-1b2d3e4f5a6b';
const base = 'http://localhost:3000';

describe('resolveScan', () => {
  it('accepts a person code and keeps only the token', () => {
    const token = 'AbCdEfGhIjKlMnOpQrStUv';
    expect(resolveScan(`${base}/q/${token}`)).toEqual({ kind: 'person', token });
    expect(resolveScan(` ${base}/q/${token}/?amount=5000#x `)).toEqual({ kind: 'person', token });
    for (const bad of [`${base}/q/short`, `${base}/q/${token}x`, `${base}/q/${token}/extra`, `https://evil.com/q/${token}`]) {
      expect(resolveScan(bad)).toEqual({ kind: 'invalid' });
    }
  });
  it('accepts a checkout link and keeps only the session id', () => {
    expect(resolveScan(`${base}/checkout/${id}`)).toEqual({ kind: 'checkout', id });
    expect(resolveScan(`  ${base}/checkout/${id}/?redirect=https://evil.com#x `)).toEqual({
      kind: 'checkout',
      id,
    });
    expect(resolveScan(`${base}/checkout/${id.toUpperCase()}`)).toEqual({ kind: 'checkout', id });
  });

  it('rejects other origins, look-alikes and credentials', () => {
    for (const bad of [
      `https://evil.com/checkout/${id}`,
      `http://localhost:3000.evil.com/checkout/${id}`,
      `http://user:pass@localhost:3000/checkout/${id}`,
      `http://localhost:3001/checkout/${id}`,
    ]) {
      expect(resolveScan(bad)).toEqual({ kind: 'invalid' });
    }
  });

  it('rejects other paths and malformed ids', () => {
    for (const bad of [
      `${base}/`,
      `${base}/settings`,
      `${base}/checkout/abc`,
      `${base}/checkout/${id}/extra`,
      `${base}/checkout/../auth/login`,
      'javascript:alert(1)',
      'not a url',
      '',
      'x'.repeat(3000),
    ]) {
      expect(resolveScan(bad)).toEqual({ kind: 'invalid' });
    }
  });
});
