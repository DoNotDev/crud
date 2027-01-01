'use client';

/**
 * @fileoverview AddressFieldComponent
 * @description Address field with Google Places autocomplete (new AutocompleteSuggestion API).
 *
 * @version 0.2.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */

import { useEffect, useId, useRef, useState } from 'react';

import {
  Combobox,
  FieldMessage,
  Stack,
  fieldMessageAria,
} from '@donotdev/components';
import { useTranslation, getPlatformEnvVar } from '@donotdev/core';

import { loadPlaces, PlaceSearch } from './internal/googlePlaces';

const SUGGEST_AFTER_MS = 300;
const MIN_SEARCH_LENGTH = 3;

const NOTICE_STYLE = {
  fontSize: 'var(--font-size-xs)',
  color: 'var(--muted-foreground)',
} as const;

/**
 * Address field component props
 */
export interface AddressFieldComponentProps {
  /** Field label */
  label: string;
  /** Help text (entity field `hint`): an (i) after the label shows it */
  info?: string;
  /** Address value with formatted address and coordinates */
  value?: {
    formatted_address: string;
    latitude?: number;
    longitude?: number;
    [key: string]: unknown;
  };
  /** Change handler */
  onChange: (value: unknown) => void;
  /**
   * Whether to enable Google Maps autocomplete (default: false).
   * Requires env var: VITE_GOOGLE_MAPS_API_KEY (Vite) or NEXT_PUBLIC_GOOGLE_MAPS_API_KEY (Next.js).
   */
  enableGoogleMaps?: boolean;
  /**
   * Whether to extract district_code (last 2 digits of postal code, "92" prefix → 92)
   * onto the address value.
   */
  extractDistrictCode?: boolean;
  /** Validation error (translated): shown in place of `helperText` (FieldMessage) */
  error?: string;
  /** Helper text under the field while there is no error */
  helperText?: string;
  /** Whether the field is required */
  required?: boolean;
}

/**
 * Address field component with Google Places autocomplete (new API).
 *
 * Modes:
 * - Manual (no API key or `enableGoogleMaps=false`): free-text via Combobox `creatable`.
 * - Google: AutocompleteSuggestion + Place.fetchFields() with Geocoder fallback for coords.
 *
 * Env vars:
 * - Vite: VITE_GOOGLE_MAPS_API_KEY
 * - Next.js: NEXT_PUBLIC_GOOGLE_MAPS_API_KEY
 */
const AddressFieldComponent = ({
  label,
  info,
  value,
  onChange,
  enableGoogleMaps = false,
  extractDistrictCode = false,
  error,
  helperText,
  required,
}: AddressFieldComponentProps) => {
  const { t } = useTranslation('crud');
  const id = useId();

  const storedAddress = value?.formatted_address ?? '';
  const [inputValue, setInputValue] = useState(storedAddress);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [search, setSearch] = useState<PlaceSearch | null>(null);
  const latestSelection = useRef(0);

  const apiKey = getPlatformEnvVar('GOOGLE_MAPS_API_KEY') || '';
  const withGoogle = enableGoogleMaps && !!apiKey;

  useEffect(() => {
    setInputValue(storedAddress);
  }, [value, storedAddress]);

  useEffect(() => {
    if (!withGoogle) return;
    let cancelled = false;
    loadPlaces(apiKey).then(
      (places) => {
        if (!cancelled) setSearch(new PlaceSearch(places));
      },
      (loadError) => {
        console.error('[Address] Google Maps did not load:', loadError);
        if (!cancelled) setUnavailable(true);
      }
    );
    return () => {
      cancelled = true;
    };
  }, [withGoogle, apiKey]);

  useEffect(() => {
    if (!search || resolving || inputValue === storedAddress) return;
    if (inputValue.length < MIN_SEARCH_LENGTH) {
      setSuggestions([]);
      return;
    }
    const cached = search.cached(inputValue);
    if (cached) {
      setSuggestions(cached);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const found = await search.suggest(inputValue);
        if (cancelled) return;
        setSuggestions(found);
        setUnavailable(false);
      } catch (suggestError) {
        console.warn('[Address] No suggestions from Google:', suggestError);
        if (cancelled) return;
        setSuggestions([]);
        setUnavailable(true);
      }
      setLoading(false);
    }, SUGGEST_AFTER_MS);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      setLoading(false);
    };
  }, [search, resolving, inputValue, storedAddress]);

  const handleSelect = async (selected: string | string[]) => {
    const address = Array.isArray(selected) ? selected[0] : selected;
    if (!address) return;

    const selection = ++latestSelection.current;
    setInputValue(address);
    setResolving(!!search);
    const place = search
      ? await search
          .resolve(address, extractDistrictCode)
          .catch((resolveError) => {
            console.error('[Address] Address details failed:', resolveError);
            return null;
          })
      : null;
    if (selection !== latestSelection.current) return;

    setResolving(false);
    setInputValue(place?.formatted_address ?? address);
    onChange(place ?? { formatted_address: address });
  };

  const busy = loading || resolving;

  return (
    <Stack gap="tight">
      <Combobox
        {...fieldMessageAria({ id: `${id}-message`, error, helperText })}
        label={label}
        info={info}
        value={inputValue}
        onValueChange={handleSelect}
        onSearchChange={setInputValue}
        placeholder={t('address.placeholder')}
        emptyMessage={
          withGoogle
            ? t(busy ? 'messages.loading' : 'address.noResults')
            : undefined
        }
        options={suggestions.map((address) => ({
          value: address,
          label: address,
        }))}
        required={required}
        variant={error ? 'destructive' : undefined}
        isLoading={busy}
        creatable
        createLabel={t('actions.use')}
        disabled={withGoogle && !search && !unavailable}
      />
      {unavailable && <p style={NOTICE_STYLE}>{t('address.apiUnavailable')}</p>}
      <FieldMessage
        id={`${id}-message`}
        error={error}
        helperText={helperText}
      />
    </Stack>
  );
};

export default AddressFieldComponent;
