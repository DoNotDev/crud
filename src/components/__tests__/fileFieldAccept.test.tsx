// packages/features/crud/src/components/__tests__/fileFieldAccept.test.tsx

/**
 * @fileoverview Regression (owner order 2026-11-29): `fieldSpecific.accept` was ignored by
 * the file and document fields. The document field took its fixed document list only (a
 * stock proof photo, accept 'image/*,application/pdf', was refused); file fields dropped
 * the option, and a comma-separated accept passed to the upload hook matched nothing.
 * Now one HTML `accept` matcher (isFileAccepted) serves the picker and the validation.
 */

import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { useForm } from 'react-hook-form';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { configureProviders, resetProviders } from '@donotdev/core';
import type { EntityField, IStorageAdapter } from '@donotdev/core';

import { acceptTokens, isFileAccepted } from '../../utils/fileStorage';
import { ControlledDocumentField } from '../controlled/file/ControlledDocumentField';
import { ControlledFileField } from '../controlled/file/ControlledFileField';
import { ControlledMultiFileField } from '../controlled/file/ControlledMultiFileField';

function fakeStorage() {
  return {
    upload: vi.fn(async (_file: File | Blob, options?: { storagePath?: string; filename?: string }) => ({
      url: `https://cdn/${options?.storagePath}/${options?.filename}`,
      path: `${options?.storagePath}/${options?.filename}`,
    })),
    delete: vi.fn(async () => undefined),
    getUrl: vi.fn(async (path: string) => path),
    uploadPrivate: vi.fn(async (_file: File | Blob, options?: { storagePath?: string; filename?: string }) => ({
      path: `${options?.storagePath}/${options?.filename}`,
    })),
    deletePrivate: vi.fn(async () => undefined),
    getSignedUrl: vi.fn(async () => 'https://signed'),
  } satisfies IStorageAdapter;
}

let storage: ReturnType<typeof fakeStorage>;

beforeEach(() => {
  resetProviders();
  storage = fakeStorage();
  // why: only the storage provider is exercised
  configureProviders({ storage } as unknown as Parameters<typeof configureProviders>[0]);
});

afterEach(() => {
  cleanup();
  resetProviders();
});

const JPG = () => new File(['jpg'], 'proof.jpg', { type: 'image/jpeg' });
const PDF = () => new File(['%PDF'], 'proof.pdf', { type: 'application/pdf' });
const ZIP = () => new File(['zip'], 'proof.zip', { type: 'application/zip' });

type Controlled = typeof ControlledDocumentField;

function mount(Component: Controlled, fieldConfig: EntityField) {
  function Harness() {
    const { control } = useForm();
    return <Component control={control} fieldConfig={fieldConfig} t={(key: string) => key} />;
  }
  const { container } = render(<Harness />);
  const input = container.querySelector('input[type="file"]') as HTMLInputElement;
  return { input, pick: (file: File) => fireEvent.change(input, { target: { files: [file] } }) };
}

const field = (type: string, fieldSpecific?: Record<string, unknown>) =>
  ({ name: 'proofUrl', label: 'proof', type, visibility: 'admin', options: fieldSpecific ? { fieldSpecific } : undefined }) as EntityField;

describe('isFileAccepted (HTML accept semantics)', () => {
  it('splits comma lists and matches extensions, MIME families and exact types', () => {
    expect(acceptTokens([' image/*, application/PDF ', '.CSV'])).toEqual(['image/*', 'application/pdf', '.csv']);
    expect(isFileAccepted(JPG(), 'image/*,application/pdf')).toBe(true);
    expect(isFileAccepted(PDF(), 'image/*,application/pdf')).toBe(true);
    expect(isFileAccepted(ZIP(), 'image/*,application/pdf')).toBe(false);
    expect(isFileAccepted(new File([''], 'a.MD', { type: '' }), '.md')).toBe(true);
    expect(isFileAccepted(new File([''], 'a.txt', { type: 'imagex/png' }), 'image/*')).toBe(false);
    expect(isFileAccepted(ZIP(), undefined)).toBe(true);
    expect(isFileAccepted(ZIP(), [])).toBe(true);
  });
});

describe('document field', () => {
  it('takes an image proof when fieldSpecific.accept allows it (shopkb stock proof, private)', async () => {
    const { input, pick } = mount(ControlledDocumentField, field('document', { storagePath: 'stock', accept: 'image/*,application/pdf', private: true }));
    expect(input.getAttribute('accept')).toBe('image/*,application/pdf');

    pick(JPG());

    await waitFor(() => expect(storage.uploadPrivate).toHaveBeenCalledTimes(1));
    expect(storage.upload).not.toHaveBeenCalled();
  });

  it('refuses a type outside fieldSpecific.accept', async () => {
    const { pick } = mount(ControlledDocumentField, field('document', { accept: 'image/*,application/pdf' }));
    pick(ZIP());
    await Promise.resolve();
    expect(storage.upload).not.toHaveBeenCalled();
    expect(storage.uploadPrivate).not.toHaveBeenCalled();
  });

  it('keeps the document types by default (a PDF in, a photo out)', async () => {
    const { input, pick } = mount(ControlledDocumentField, field('document'));
    expect(input.getAttribute('accept')).toContain('.pdf');

    pick(JPG());
    await Promise.resolve();
    expect(storage.upload).not.toHaveBeenCalled();

    pick(PDF());
    await waitFor(() => expect(storage.upload).toHaveBeenCalledTimes(1));
  });
});

describe('file fields', () => {
  for (const [name, Component] of [
    ['file', ControlledFileField],
    ['files', ControlledMultiFileField],
  ] as const) {
    it(`${name}: honours a comma-separated fieldSpecific.accept`, async () => {
      const { input, pick } = mount(Component, field(name, { accept: 'image/*,application/pdf' }));
      expect(input.getAttribute('accept')).toBe('image/*,application/pdf');

      pick(ZIP());
      await Promise.resolve();
      expect(storage.upload).not.toHaveBeenCalled();

      pick(JPG());
      await waitFor(() => expect(storage.upload).toHaveBeenCalledTimes(1));
    });
  }

  it('file: no accept takes any type', async () => {
    const { pick } = mount(ControlledFileField, field('file'));
    pick(ZIP());
    await waitFor(() => expect(storage.upload).toHaveBeenCalledTimes(1));
  });
});
