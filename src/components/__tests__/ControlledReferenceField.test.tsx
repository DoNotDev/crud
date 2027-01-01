// @vitest-environment happy-dom

/**
 * @fileoverview Choices of a reference picker
 * @description Every row one read allows, plus the stored record when it is outside them.
 */

import { cleanup, render, screen } from '@testing-library/react';
import { useForm } from 'react-hook-form';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ControlledReferenceField } from '../controlled/select/ControlledReferenceField';

const calls = vi.hoisted(() => ({ list: vi.fn(), doc: vi.fn() }));

vi.mock('../../utils/referenceEntity', async (orig) => ({
  ...(await orig<object>()),
  resolveReferenceEntity: () => ({ collection: 'clients' }),
}));
vi.mock('../../useCrudList', () => ({
  useCrudList: (_collection: string, options: unknown) => {
    calls.list(options);
    return { items: [{ id: 'a', name: 'Ada' }], loading: false };
  },
}));
vi.mock('../../useCrudDoc', () => ({
  useCrudDoc: (_collection: string, id: string | null) => {
    calls.doc(id);
    return { data: id ? { id, name: 'Zoe' } : null, loading: false };
  },
}));
vi.mock('../form/fields/ReferenceFieldComponent', () => ({
  default: ({ options }: { options: { label: string }[] }) => (
    <p>{options.map((option) => option.label).join(',')}</p>
  ),
}));

afterEach(cleanup);

function Harness({ value }: { value: string }) {
  const { control } = useForm({ defaultValues: { client: value } });
  return (
    <ControlledReferenceField
      control={control}
      fieldConfig={{
        name: 'client',
        label: 'client',
        type: 'reference',
        visibility: 'guest',
        validation: { reference: 'clients' },
        options: { fieldSpecific: { displayField: 'name' } },
      }}
      t={(key: string) => key}
    />
  );
}

describe('ControlledReferenceField', () => {
  it('reads all the rows one read allows', () => {
    render(<Harness value="a" />);

    expect(screen.getByText('Ada')).toBeTruthy();
    expect(calls.list).toHaveBeenLastCalledWith(
      expect.objectContaining({
        pagination: 'client',
        queryOptions: { limit: 1000 },
      })
    );
    expect(calls.doc).toHaveBeenLastCalledWith(null);
  });

  it('adds the stored record that is not among them', () => {
    render(<Harness value="z" />);

    expect(screen.getByText('Ada,Zoe')).toBeTruthy();
  });
});
