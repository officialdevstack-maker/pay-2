import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AmountDisplay } from './amount-display';

const render = (props: Parameters<typeof AmountDisplay>[0]) =>
  renderToStaticMarkup(createElement(AmountDisplay, props));

describe('AmountDisplay', () => {
  it('exposes the spoken amount as text and hides the visual one', () => {
    const html = render({ kobo: 125050n, size: 'lg' });
    expect(html).toContain('<span class="sr-only">1,250 naira 50 kobo</span>');
    expect(html).toContain('aria-hidden="true"');
  });

  it('never leaks the amount when hidden', () => {
    const html = render({ kobo: 125050n, hidden: true });
    expect(html).toContain('Balance hidden');
    expect(html).not.toContain('1,250');
  });
});
