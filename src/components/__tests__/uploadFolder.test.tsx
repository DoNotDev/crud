// packages/features/crud/src/components/__tests__/uploadFolder.test.tsx

/**
 * @fileoverview Entity files are stored at `<collection>/[<tenant>/][<owner>/][<storagePath>/]<file>`
 * (decision 2026-12-14 A3, scope folders): every segment is known before the row is
 * inserted, so a create form uploads like an edit form and the row keeps its
 * database-generated id. `useEntityForm` registers its entity, values and caller under its `formId`;
 * the upload fields inside `UploadProvider formId` build their folder from it
 * (`useUploadFolder`), in `EntityFormRenderer` and in an app's custom form alike. Outside an
 * entity form the folder is the field's `storagePath` as before.
 */

import { act, cleanup, fireEvent, render, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { clearScopeProviders, configureProviders, defineEntity, registerScopeProvider, resetProviders } from '@donotdev/core';
import type { AnyEntity, EntityField, IStorageAdapter } from '@donotdev/core';

import { callerAs } from '../../__tests__/fixtures/callers';
import { UploadProvider, useUploadFolder } from '../../contexts/UploadContext';
import { useEntityForm } from '../../forms/hooks/useEntityForm';
import { useFormStore } from '../../stores/FormStore';
import { useUploadStore } from '../../stores/UploadStore';
import { ControlledDocumentField } from '../controlled/file/ControlledDocumentField';
import { ControlledMultiImageField } from '../controlled/file/ControlledMultiImageField';

// why: the WebP encoder (wasm) is not under test; the upload path is
vi.mock('../../utils/imageProcessing', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/imageProcessing')>()),
  processImage: vi.fn(async () => ({
    fullBlob: new Blob(['full'], { type: 'image/webp' }),
    thumbBlob: new Blob(['thumb'], { type: 'image/webp' }),
  })),
}));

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
  useFormStore.setState({ uploadTargets: {} });
});

afterEach(() => {
  cleanup();
  resetProviders();
  clearScopeProviders();
  useFormStore.setState({ uploadTargets: {} });
});

const doc = (storagePath?: string) =>
  ({
    name: 'proof',
    label: 'proof',
    type: 'document',
    visibility: 'admin',
    options: { fieldSpecific: { private: true, accept: 'image/*,application/pdf', ...(storagePath && { storagePath }) } },
  }) as EntityField;

/** shopkb's stock movements: admin-only, unscoped, proofs in `stock` */
const stockMovements = defineEntity({ name: 'StockMove', collection: 'stock_movements', fields: { proof: doc('stock') } });
/** shopkb's products: admin-only, unscoped, images in `products` */
const products = defineEntity({
  name: 'Prod',
  collection: 'products',
  fields: {
    images: { name: 'images', label: 'images', type: 'images', visibility: 'guest', options: { fieldSpecific: { accept: 'image/*', storagePath: 'products', multiple: true } } },
  },
});
/** Owner rows: the row owner's folder */
const notes = defineEntity({
  name: 'UpNote',
  collection: 'up_notes',
  access: { create: 'user', read: 'user', update: 'user', delete: 'user' },
  ownership: { ownerFields: ['createdById'] },
  fields: { proof: doc() },
});
/** Tenant rows: the current tenant's folder */
const siteDocs = defineEntity({
  name: 'UpSiteDoc',
  collection: 'up_site_docs',
  scope: { field: 'siteId', provider: 'up-site' },
  access: { create: { tenantRole: 'editor' }, read: { tenantRole: true }, update: { tenantRole: 'editor' }, delete: 'admin' },
  fields: { proof: doc('proofs') },
});

const admin = callerAs('admin', { uid: 'a1' });
const user = callerAs('user', { uid: 'u1' });

function target(
  formId: string,
  entity: AnyEntity,
  caller = admin,
  extensions: Record<string, AnyEntity> = {},
  values: Record<string, unknown> = {}
) {
  act(() => useFormStore.getState().setUploadTarget(formId, { entity, caller, extensions, getValue: (path) => values[path] }));
}

const wrap = (formId: string | undefined) =>
  function Wrapper({ children }: { children: ReactNode }) {
    return <UploadProvider formId={formId}>{children}</UploadProvider>;
  };

const folderOf = (formId: string | undefined, name: string, storagePath?: string) =>
  renderHook(() => useUploadFolder(name, storagePath), { wrapper: wrap(formId) }).result.current();

describe('useUploadFolder', () => {
  it('unscoped entity: <collection>/<storagePath>, no row id (create and edit alike)', () => {
    target('f', stockMovements);
    expect(folderOf('f', 'proof', 'stock')).toBe('stock_movements/stock');
    target('p', products);
    expect(folderOf('p', 'images', 'products')).toBe('products/products');
  });

  it("owner entity: <collection>/<row owner's id>/…: the form's owner field, else the caller (a create)", () => {
    // create: no owner value yet, the caller will own the row
    target('f', notes, user);
    expect(folderOf('f', 'proof')).toBe('up_notes/u1');
    // an admin filling a user's row: the row owner's folder, not the admin's
    target('a', notes, admin, {}, { createdById: 'u7' });
    expect(folderOf('a', 'proof')).toBe('up_notes/u7');
    // no owner value and no signed-in caller
    target('g', notes, callerAs('guest'));
    expect(() => folderOf('g', 'proof')).toThrow(/neither that value nor a signed-in caller/);
  });

  it("tenant entity: <collection>/<tenant>/…, the scope provider's tenant; none selected fails at upload", () => {
    registerScopeProvider('up-site', () => 's1');
    target('f', siteDocs, user);
    expect(folderOf('f', 'proof', 'proofs')).toBe('up_site_docs/s1/proofs');
    clearScopeProviders();
    registerScopeProvider('up-site', () => null);
    expect(() => folderOf('f', 'proof', 'proofs')).toThrow(/no tenant is selected/);
  });

  it("an extension's field (key.field) stores under the extension's entity", () => {
    target('f', products, admin, { move: stockMovements });
    expect(folderOf('f', 'move.proof', 'stock')).toBe('stock_movements/stock');
    expect(folderOf('f', 'images', 'products')).toBe('products/products');
  });

  it('outside an entity form the folder is the field storagePath as given', () => {
    expect(folderOf(undefined, 'proof', 'stock')).toBe('stock');
    expect(folderOf('unregistered', 'proof', 'stock')).toBe('stock');
  });
});

describe('useEntityForm registers its upload target under its formId', () => {
  it("an edit form reads the owner from the stored row when the form does not hold it", () => {
    renderHook(() =>
      useEntityForm(notes, { formId: 'note-edit', operation: 'edit', caller: admin, defaultValues: { id: 'n1', createdById: 'u7', status: 'available' } as never })
    );
    expect(folderOf('note-edit', 'proof')).toBe('up_notes/u7');
  });

  it('entity and caller while mounted, removed on unmount', () => {
    const { unmount } = renderHook(() => useEntityForm(stockMovements, { formId: 'move-form', operation: 'create', caller: admin }));
    const registered = useFormStore.getState().uploadTargets['move-form'];
    expect(registered?.entity).toBe(stockMovements);
    expect(registered?.caller.uid).toBe('a1');
    unmount();
    expect(useFormStore.getState().uploadTargets['move-form']).toBeUndefined();
  });
});

type Controlled = typeof ControlledDocumentField;

/** A custom form's field: deferred upload inside `UploadProvider formId`, uploaded on submit. */
function mountDeferred(Component: Controlled, fieldConfig: EntityField, formId: string) {
  function Harness() {
    const { control } = useForm();
    return <Component control={control} fieldConfig={fieldConfig} t={(key: string) => key} />;
  }
  const { container } = render(
    <UploadProvider formId={formId}>
      <Harness />
    </UploadProvider>
  );
  const input = container.querySelector('input[type="file"]') as HTMLInputElement;
  return (file: File) => fireEvent.change(input, { target: { files: [file] } });
}

const JPG = () => new File(['jpg'], 'proof.jpg', { type: 'image/jpeg' });

describe('upload fields in a create form (deferred, uploaded on submit)', () => {
  it('private document: stock_movements/stock/<file>', async () => {
    target('move', stockMovements);
    const pick = mountDeferred(ControlledDocumentField, stockMovements.fields.proof as EntityField, 'move');
    pick(JPG());
    await act(async () => {
      await useUploadStore.getState().uploadAll('move');
    });
    await waitFor(() => expect(storage.uploadPrivate).toHaveBeenCalledTimes(1));
    expect(storage.uploadPrivate.mock.calls[0]?.[1]?.storagePath).toBe('stock_movements/stock');
  });

  it('images: full and thumb under products/products', async () => {
    target('prod', products);
    const pick = mountDeferred(ControlledMultiImageField as unknown as Controlled, products.fields.images as EntityField, 'prod');
    pick(JPG());
    await act(async () => {
      await useUploadStore.getState().uploadAll('prod');
    });
    await waitFor(() => expect(storage.upload).toHaveBeenCalledTimes(2));
    for (const [, options] of storage.upload.mock.calls) {
      expect(options?.storagePath).toBe('products/products');
    }
  });
});
