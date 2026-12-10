import { render } from '@testing-library/react';
import { useForm } from 'react-hook-form';
import { describe, expect, it } from 'vitest';

import { ControlledPasswordField } from '../ControlledPasswordField';

function Form() {
  const { control } = useForm({ defaultValues: { secret: '' } });
  return (
    <ControlledPasswordField
      control={control}
      fieldConfig={{
        name: 'secret',
        label: 'fields.secret',
        type: 'password',
        visibility: 'user',
      }}
      t={(key: string) => key}
    />
  );
}

describe('ControlledPasswordField', () => {
  it('asks the browser for a new password, never a saved sign-in one', () => {
    const { container } = render(<Form />);
    expect(
      container.querySelector('input[type="password"]')?.getAttribute('autocomplete')
    ).toBe('new-password');
  });
});
