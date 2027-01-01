import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import CurrencyFieldComponent from '../CurrencyFieldComponent';
import DurationFieldComponent from '../DurationFieldComponent';
import GeoPointFieldComponent from '../GeoPointFieldComponent';
import NumberFieldComponent from '../NumberFieldComponent';
import PhoneNumberComponent from '../PhoneNumberComponent';

const i18n = vi.hoisted(() => ({ language: 'en' }));
vi.mock('@donotdev/core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@donotdev/core')>()),
  useTranslation: () => ({ t: (key: string) => key, language: i18n.language }),
}));

afterEach(() => {
  i18n.language = 'en';
});

function type(input: HTMLElement, text: string) {
  fireEvent.change(input, { target: { value: text } });
}

function NumberHost({
  onValue,
  ...props
}: {
  mask: 'currency' | 'mileage';
  onValue: (value: number | null) => void;
}) {
  const [value, setValue] = useState<number | undefined>();
  return (
    <NumberFieldComponent
      label="Amount"
      value={value}
      onChange={(event) => {
        const number = parseFloat(event.target.value);
        setValue(Number.isNaN(number) ? undefined : number);
        onValue(Number.isNaN(number) ? null : number);
      }}
      {...props}
    />
  );
}

describe('masked number', () => {
  it('leaves the text alone while typing and formats it on blur', () => {
    const onValue = vi.fn();
    render(<NumberHost mask="currency" onValue={onValue} />);
    const input = screen.getByRole('textbox') as HTMLInputElement;

    type(input, '1');
    expect(input.value).toBe('1');
    type(input, '12');
    expect(input.value).toBe('12');
    expect(onValue).toHaveBeenLastCalledWith(12);

    fireEvent.blur(input);
    expect(input.value).toBe('12.00');
  });

  it.each(['es', 'pl', 'pt', 'fr', 'de'])(
    'reads a decimal comma in %s',
    (locale) => {
      const onValue = vi.fn();
      i18n.language = locale;
      render(<NumberHost mask="currency" onValue={onValue} />);
      type(screen.getByRole('textbox'), '12,5');
      expect(onValue).toHaveBeenLastCalledWith(12.5);
    }
  );
});

describe('currency', () => {
  it.each([
    ['1,234.56', 123456],
    ['1.234,56', 123456],
    ['12,5', 1250],
    ['', null],
  ])('reads %s', (text, cents) => {
    const onChange = vi.fn();
    render(
      <CurrencyFieldComponent label="Price" value={100} onChange={onChange} />
    );
    type(screen.getByRole('textbox'), text);
    expect(onChange.mock.lastCall?.[0].target.value).toBe(cents);
  });
});

describe('duration', () => {
  it('keeps the current value in the custom slider', () => {
    const onChange = vi.fn();
    render(
      <DurationFieldComponent
        label="Duration"
        value={90}
        onChange={onChange}
        t={(key) => key}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: /duration\.custom/ }));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('slider').getAttribute('aria-valuenow')).toBe('90');
  });
});

describe('geopoint', () => {
  function GeoHost({ onValue }: { onValue: (value: unknown) => void }) {
    const [value, setValue] = useState({ lat: 0, lng: 0 });
    return (
      <GeoPointFieldComponent
        label="Place"
        value={value}
        onChange={(event) => {
          const next = JSON.parse(event.target.value);
          setValue(next);
          onValue(next);
        }}
      />
    );
  }

  it('accepts a negative coordinate and refuses one out of range', () => {
    const onValue = vi.fn();
    render(<GeoHost onValue={onValue} />);
    const [latitude] = screen.getAllByRole('spinbutton');
    if (!latitude) throw new Error('No latitude input');

    type(latitude, '-33.5');
    expect(onValue).toHaveBeenLastCalledWith({ lat: -33.5, lng: 0 });
    type(latitude, '-133.5');
    expect(onValue).toHaveBeenCalledTimes(1);
  });
});

describe('phone', () => {
  it('keeps the picked country when another one shares its dial code', () => {
    render(
      <PhoneNumberComponent
        label="Phone"
        value="+16135550123"
        defaultCountry="CA"
        countries={['US', 'CA', 'FR']}
        onChange={vi.fn()}
      />
    );
    expect((screen.getByRole('textbox') as HTMLInputElement).value).toBe(
      '6135550123'
    );
    expect(screen.getByRole('button').textContent).toContain('+1');
  });
});
