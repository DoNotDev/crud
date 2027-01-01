// @vitest-environment happy-dom

/**
 * @fileoverview Amounts typed in a currency field
 * @description A separator followed by three digits separates thousands.
 */

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import CurrencyFieldComponent from '../form/fields/CurrencyFieldComponent';

vi.mock('@donotdev/core', async (orig) => ({
  ...(await orig<object>()),
  useTranslation: () => ({ t: (key: string) => key, language: 'en' }),
}));

afterEach(cleanup);

/** Cents reported for a typed text. */
function cents(typed: string, currency = 'EUR', locale?: string): unknown {
  const onChange = vi.fn();
  render(
    <CurrencyFieldComponent
      label="Price"
      currency={currency}
      locale={locale}
      onChange={onChange}
    />
  );
  fireEvent.change(screen.getByRole('textbox'), { target: { value: typed } });
  const value = onChange.mock.lastCall?.[0].target.value;
  cleanup();
  return value;
}

describe('CurrencyFieldComponent', () => {
  it('reads thousands separators', () => {
    expect(cents('1,000')).toBe(100000);
    expect(cents('1.000', 'EUR', 'fr-FR')).toBe(100000);
    expect(cents('1,234,567')).toBe(123456700);
    expect(cents('1.234,5', 'EUR', 'de-DE')).toBe(123450);
  });

  it('keeps one or two digits as decimals in every locale', () => {
    for (const locale of ['en', 'fr', 'de']) {
      expect(cents('1,50', 'EUR', locale)).toBe(150);
      expect(cents('1.50', 'EUR', locale)).toBe(150);
    }
    expect(cents('0.125')).toBe(13);
  });

  it('keeps the decimals of a currency that has three', () => {
    expect(cents('1.250', 'KWD', 'en')).toBe(125);
    expect(cents('1,250', 'KWD', 'en')).toBe(125000);
  });
});
