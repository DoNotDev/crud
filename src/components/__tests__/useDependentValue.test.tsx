// @vitest-environment happy-dom

/**
 * @fileoverview The one rule of dependent choice fields
 * @description A parent changed by the user empties a child value that is no longer offered;
 * loading a record or options that arrive later never empty a stored value.
 */

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import {
  Controller,
  FormProvider,
  useForm,
  type UseFormReturn,
} from 'react-hook-form';
import { afterEach, describe, expect, it } from 'vitest';

import { useDependentValue } from '../controlled/select/useDependentValue';

afterEach(cleanup);

const CITIES: Record<string, string[]> = { fr: ['paris', 'lyon'], it: ['rome'] };
const options = (values: Record<string, unknown>) =>
  (CITIES[values.country as string] ?? []).map((value) => ({ value }));

function Children() {
  useDependentValue('city', 'country', options);
  useDependentValue('visited', 'country', options);
  return null;
}

let form!: UseFormReturn<{ country: string; city: string; visited: string[] }>;

function Harness() {
  form = useForm({
    defaultValues: { country: '', city: '', visited: [] as string[] },
  });
  return (
    <FormProvider {...form}>
      <Controller
        name="country"
        control={form.control}
        render={({ field }) => <input aria-label="country" {...field} />}
      />
      <Children />
    </FormProvider>
  );
}

const pick = (country: string) =>
  fireEvent.change(screen.getByLabelText('country'), {
    target: { value: country },
  });

describe('useDependentValue', () => {
  it('empties what the new parent no longer offers, and keeps the rest', () => {
    render(<Harness />);
    act(() =>
      form.reset({ country: 'fr', city: 'paris', visited: ['lyon', 'rome'] })
    );

    pick('it');

    expect(form.getValues('city')).toBeNull();
    expect(form.getValues('visited')).toEqual(['rome']);
  });

  it('keeps stored values on load and on a parent set by code', () => {
    render(<Harness />);

    act(() => form.reset({ country: 'fr', city: 'nice', visited: ['nice'] }));
    act(() => form.setValue('country', 'it'));

    expect(form.getValues('city')).toBe('nice');
    expect(form.getValues('visited')).toEqual(['nice']);
  });
});
