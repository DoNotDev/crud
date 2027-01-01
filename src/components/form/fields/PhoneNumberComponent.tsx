'use client';

/**
 * @fileoverview Phone Number Component
 * @description Single phone number input with country code selector and flag. Form field component for phone number inputs in CRUD forms.
 * Value: `<dial code> <number>`, separators stripped (`+33 612345678`), `''` when no
 * number is typed (see {@link toPhoneValue}).
 *
 * @version 0.1.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */

import { useId, useState } from 'react';
import type {
  ChangeEvent,
  ComponentProps,
  ComponentType,
  CSSProperties,
} from 'react';

import {
  Input,
  FloatingLabel,
  Button,
  BUTTON_VARIANT,
  DropdownMenu,
  Stack,
  FieldMessage,
  fieldMessageAria,
} from '@donotdev/components';
import type { DropdownMenuItemData } from '@donotdev/components';
import { Flag, getCountries, useTranslation } from '@donotdev/core';
import type { CountryData } from '@donotdev/core';

import { valueEvent } from './internal/valueEvent';

/** Separators allowed between digits: spaces, dots, dashes. */
const PHONE_SEPARATORS = /[\s.-]/g;

/**
 * Stored value of a typed number with the selected dial code: `<dial code> <number>`,
 * separators stripped, national trunk `0` dropped. The dial code is never added twice:
 * a number typed with it (`+33…`, `0033…`) keeps one, a number typed with another
 * `+` code is kept as typed (`+447911123456`). Nothing after the dial code (`+33`, `''`):
 * `''` (the controlled field stores `null`: the field is empty, not invalid).
 *
 * @param typed - What the input holds
 * @param dialCode - Selected country's dial code (`+33`)
 * @returns `+33 612345678`, or `''` when no number is typed
 *
 * @example
 * ```ts
 * toPhoneValue('06.12.34.56.78', '+33'); // '+33 612345678'
 * toPhoneValue('+33 6 12 34 56 78', '+33'); // '+33 612345678'
 * toPhoneValue('+33', '+33'); // ''
 * ```
 */
export function toPhoneValue(typed: string, dialCode: string): string {
  let number = typed.replace(PHONE_SEPARATORS, '');
  if (number.startsWith('00')) number = `+${number.slice(2)}`;
  if (number.startsWith(dialCode)) number = number.slice(dialCode.length);
  else if (number.startsWith('+')) return number;
  if (number.startsWith('0')) number = number.slice(1);
  return number ? `${dialCode} ${number}` : '';
}

/** The countries with these codes, in this order; unknown codes are left out. */
function pickCountries(
  codes: readonly string[],
  from: readonly CountryData[]
): CountryData[] {
  return codes.flatMap((code) => from.find((c) => c.code === code) ?? []);
}

/** `countries` (else all of them), the `preferred` ones first. */
function listCountries(
  countries: readonly string[] | undefined,
  preferred: readonly string[] | undefined,
  all: readonly CountryData[]
): readonly CountryData[] {
  const available = countries?.length ? pickCountries(countries, all) : all;
  if (!preferred?.length) return available;
  return [
    ...pickCountries(preferred, available),
    ...available.filter((c) => !preferred.includes(c.code)),
  ];
}

/**
 * Country of a stored number: the longest dial code it starts with. Countries that
 * share it (`+1`, `+44`, `+7`): `current` when it is one of them, else the first listed.
 */
function countryOf(
  value: string,
  countries: readonly CountryData[],
  current: CountryData
): CountryData | undefined {
  let found: CountryData | undefined;
  for (const country of [current, ...countries]) {
    if (
      value.startsWith(country.dialCode) &&
      country.dialCode.length > (found?.dialCode.length ?? 0)
    ) {
      found = country;
    }
  }
  return found;
}

/** What the input shows of a stored number: no dial code, no trunk `0`. */
function nationalNumber(value: string, country: CountryData | undefined) {
  if (!country && value.startsWith('+')) return value;
  return value
    .slice(country?.dialCode.length ?? 0)
    .trim()
    .replace(/^0/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const ROW_STYLE: CSSProperties = { display: 'flex', gap: 0 };

const TRIGGER_STYLE: CSSProperties = {
  minWidth: 'fit-content',
  padding: '0 var(--gap-md)',
};

const INPUT_STYLE: CSSProperties = {
  borderStartStartRadius: 0,
  borderEndStartRadius: 0,
  borderStartEndRadius: 'var(--radius-md)',
  borderEndEndRadius: 'var(--radius-md)',
};

const COUNTRY_NAME_STYLE: CSSProperties = {
  color: 'var(--muted-foreground)',
  fontSize: 'var(--font-size-xs)',
};

/** Props for the phone input, including native form identity, blur, and ref wiring. */
export interface PhoneNumberComponentProps {
  /** Name of the telephone input in the form */
  name?: ComponentProps<typeof Input>['name'];
  /** Blur handler for the telephone input */
  onBlur?: ComponentProps<typeof Input>['onBlur'];
  /** React 19 native ref targeting the telephone input */
  ref?: ComponentProps<typeof Input>['ref'];
  /** Field label */
  label: string;
  /** Help text (entity field `hint`): an (i) after the label shows it */
  info?: string;
  /** Current phone number value (full number with country code) */
  value?: string;
  /** Change handler */
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
  /** Validation error (translated): shown in place of `helperText` (FieldMessage) */
  error?: string;
  /** Helper text under the field while there is no error */
  helperText?: string;
  /** Required field indicator */
  required?: boolean;
  /** Disabled state */
  disabled?: boolean;
  /** Default country code (e.g., 'FR' for +33) */
  defaultCountry?: string;
  /** Whether to show country flags */
  showFlags?: boolean;
  /** Preferred country codes to show at the top (e.g., ['FR', 'US', 'GB']) */
  preferredCountries?: string[];
  /** Custom list of country codes to show (if provided, only these countries are shown) */
  countries?: string[];
  /** Example number in the input (the field's `placeholder`); none when not given */
  placeholder?: string;
}

/**
 * PhoneNumberComponent renders a single phone number input with country code selector.
 *
 * @version 0.1.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */
const PhoneNumberComponent: ComponentType<PhoneNumberComponentProps> = ({
  label,
  info,
  value = '',
  onChange,
  name,
  onBlur,
  ref,
  error,
  helperText,
  required = false,
  disabled = false,
  defaultCountry = 'FR',
  showFlags = true,
  preferredCountries,
  countries,
  placeholder,
}) => {
  const id = useId();

  const { t, language } = useTranslation('crud');

  const all = getCountries(language);
  const byName = [...all].sort((a, b) => a.name.localeCompare(b.name, language));
  const listed = listCountries(countries, preferredCountries, byName);
  // why: countries sharing a dial code (+1, +7) are detected in LANGUAGES order, not by name
  const ranked = listCountries(countries, preferredCountries, all);
  const [picked, setPicked] = useState<string | null>(null);
  // why: getCountries is a non-empty list built from LANGUAGES; its type does not say so
  const fallbackCountry = (ranked.find((c) => c.code === defaultCountry) ??
    ranked[0] ??
    all[0]) as CountryData;
  const currentCountry =
    ranked.find((c) => c.code === picked) ?? fallbackCountry;
  const detectedCountry = countryOf(value, ranked, currentCountry);
  const selectedCountry = detectedCountry ?? currentCountry;
  const phoneNumber = nationalNumber(value, detectedCountry);

  const handleCountryChange = (country: CountryData) => {
    setPicked(country.code);
    onChange(valueEvent(toPhoneValue(phoneNumber, country.dialCode)));
  };

  const handlePhoneChange = (event: ChangeEvent<HTMLInputElement>) => {
    setPicked(selectedCountry.code);
    onChange(
      valueEvent(toPhoneValue(event.target.value, selectedCountry.dialCode))
    );
  };

  const countryMenuItems: DropdownMenuItemData[] = listed.map((country) => ({
    label: country.dialCode,
    onClick: () => handleCountryChange(country),
    checked: country.code === selectedCountry.code,
    children: showFlags ? (
      <Stack direction="row" align="center" gap="tight">
        <Flag code={country.flagCode} title={country.name} />
        <span>{country.dialCode}</span>
        <span style={COUNTRY_NAME_STYLE}>{country.name}</span>
      </Stack>
    ) : (
      <span>
        {country.dialCode} {country.name}
      </span>
    ),
  }));

  return (
    <Stack gap="tight">
      <FloatingLabel
        htmlFor={id}
        label={label}
        info={info}
        disabled={disabled}
        required={required}
      >
        <div className="dndev-relative" style={ROW_STYLE}>
          <DropdownMenu
            trigger={
              <Button
                type="button"
                variant={BUTTON_VARIANT.GHOST}
                disabled={disabled}
                style={TRIGGER_STYLE}
                aria-label={`${t('phone.countryCode')}: ${selectedCountry.dialCode}`}
              >
                <Stack direction="row" align="center" gap="tight">
                  {showFlags && (
                    <Flag
                      code={selectedCountry.flagCode}
                      title={selectedCountry.name}
                    />
                  )}
                  <span>{selectedCountry.dialCode}</span>
                </Stack>
              </Button>
            }
            items={countryMenuItems}
            contentWidth="16rem"
          />
          <Input
            ref={ref}
            name={name}
            onBlur={onBlur}
            id={id}
            type="tel"
            inputMode="tel"
            autoComplete="tel-national"
            value={phoneNumber}
            onChange={handlePhoneChange}
            disabled={disabled}
            placeholder={placeholder}
            bare
            data-variant={error ? 'destructive' : undefined}
            className="dndev-flex-1"
            style={INPUT_STYLE}
            {...fieldMessageAria({
              id: `${id}-message`,
              error,
              helperText,
            })}
          />
        </div>
      </FloatingLabel>

      <FieldMessage
        id={`${id}-message`}
        error={error}
        helperText={helperText}
      />
    </Stack>
  );
};

export default PhoneNumberComponent;
