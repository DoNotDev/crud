import { render, screen } from '@testing-library/react';
import { useForm, FormProvider } from 'react-hook-form';
import { describe, it, expect, vi } from 'vitest';

import { ControlledTextField } from '../ControlledTextField';

// Mock @donotdev/components to provide Input and other primitives
vi.mock('@donotdev/components', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@donotdev/components')>()),
  Input: ({ value, label, info, ref: _ref, ...props }: any) => (
    // Same default as the real Input: one-time-code unless the caller sets one
    <input
      data-testid="text-input"
      autoComplete="one-time-code"
      value={value}
      aria-label={label}
      data-info={info}
      {...props}
    />
  ),
  Label: ({ children, ...props }: any) => <label {...props}>{children}</label>,
  Spinner: () => null,
  Stack: ({ children }: any) => <div>{children}</div>,
  cn: (...args: unknown[]) => args.filter(Boolean).join(' '),
}));

/**
 * Regression test: ControlledTextField must pass RHF default values to the input.
 *
 * When register() was used instead of Controller, TextFieldComponent rendered
 * with value="" (controlled-empty) because its default prop overrode the DOM value.
 * This test ensures the input displays the RHF default value, not empty string.
 */

function Wrapper({
  defaultValue,
  hint,
  type = 'text',
}: {
  defaultValue: string;
  hint?: string;
  type?: 'text' | 'email' | 'url';
}) {
  const methods = useForm({ defaultValues: { reference: defaultValue } });
  return (
    <FormProvider {...methods}>
      <ControlledTextField
        control={methods.control}
        fieldConfig={{
          name: 'reference',
          label: 'fields.reference',
          type,
          visibility: 'guest',
          editable: 'admin',
          validation: { required: true, minLength: 1 },
          hint,
        }}
        t={(key: string) => `t:${key}`}
      />
    </FormProvider>
  );
}

describe('ControlledTextField', () => {
  it('renders default value from RHF (not empty string)', () => {
    render(<Wrapper defaultValue="APT-001" />);
    const input = screen.getByTestId('text-input');
    expect((input as HTMLInputElement).value).toBe('APT-001');
  });

  it('passes the translated entity hint as info, only when declared', () => {
    render(<Wrapper defaultValue="" hint="hints.reference" />);
    expect(screen.getByTestId('text-input').getAttribute('data-info')).toBe(
      't:hints.reference'
    );
  });

  it('passes no info without a hint', () => {
    render(<Wrapper defaultValue="" />);
    expect(screen.getByTestId('text-input').hasAttribute('data-info')).toBe(
      false
    );
  });

  it('renders empty string when default value is empty', () => {
    render(<Wrapper defaultValue="" />);
    const input = screen.getByTestId('text-input');
    expect((input as HTMLInputElement).value).toBe('');
  });

  it.each([
    ['email', 'email'],
    ['url', 'url'],
  ] as const)('sets the %s autofill token by field type', (type, token) => {
    render(<Wrapper defaultValue="" type={type} />);
    expect(screen.getByTestId('text-input').getAttribute('autocomplete')).toBe(
      token
    );
  });

  it("drops Input's one-time-code on a plain text field so the browser can guess it", () => {
    render(<Wrapper defaultValue="" />);
    expect(
      screen.getByTestId('text-input').hasAttribute('autocomplete')
    ).toBe(false);
  });
});
