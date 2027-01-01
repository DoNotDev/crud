// @vitest-environment happy-dom

/**
 * @fileoverview The map field's JSON editor
 * @description It used to reset to `{}` on every keystroke that left invalid JSON; now the text
 * is the editor's own: invalid JSON (or JSON that is not an object) keeps the text and says so,
 * valid JSON of an object updates the form.
 */

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useForm, type UseFormReturn } from 'react-hook-form';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ControlledMapField } from '../controlled/complex/ControlledMapField';
import MapFieldComponent from '../form/fields/MapFieldComponent';

vi.mock('@donotdev/core', async (orig) => ({
  ...(await orig<object>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));

afterEach(cleanup);

describe('MapFieldComponent', () => {
  it('shows the object as JSON; invalid text stays and says so; a valid object is sent', () => {
    const onChange = vi.fn();
    render(<MapFieldComponent label="Texts" value={{ fr: 'Bonjour' }} onChange={onChange} />);
    const area = screen.getByRole('textbox') as HTMLTextAreaElement;
    expect(JSON.parse(area.value)).toEqual({ fr: 'Bonjour' });

    fireEvent.change(area, { target: { value: '{"fr": "Bon' } });
    expect(area.value).toBe('{"fr": "Bon');
    expect(screen.getByText('form.invalidJson')).toBeTruthy();
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.change(area, { target: { value: '["not", "an object"]' } });
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.change(area, { target: { value: '{"fr": "Salut"}' } });
    expect(onChange).toHaveBeenCalledWith({ fr: 'Salut' });
    expect(screen.queryByText('form.invalidJson')).toBeNull();
  });

  it('shows a value set elsewhere (record loaded, form reset) in place of the text', () => {
    const view = render(<MapFieldComponent label="Texts" value={{}} onChange={vi.fn()} />);
    const area = screen.getByRole('textbox') as HTMLTextAreaElement;
    fireEvent.change(area, { target: { value: '{"a": ' } });

    view.rerender(<MapFieldComponent label="Texts" value={{}} onChange={vi.fn()} />);
    expect(area.value).toBe('{"a": ');

    view.rerender(
      <MapFieldComponent label="Texts" value={{ fr: 'Salut' }} onChange={vi.fn()} />
    );
    expect(JSON.parse(area.value)).toEqual({ fr: 'Salut' });
  });
});

describe('ControlledMapField', () => {
  it('stores a map with a `target` key as it is', () => {
    let form!: UseFormReturn<{ map: Record<string, unknown> }>;
    function Harness() {
      form = useForm({ defaultValues: { map: {} } });
      return (
        <ControlledMapField
          control={form.control as never}
          fieldConfig={{ name: 'map', label: 'map', type: 'map', visibility: 'guest' }}
          t={(key: string) => key}
        />
      );
    }
    render(<Harness />);

    fireEvent.change(screen.getByRole('textbox'), {
      target: { value: '{"target": {"value": "x"}}' },
    });

    expect(form.getValues('map')).toEqual({ target: { value: 'x' } });
  });
});
