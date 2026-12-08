// packages/features/crud/src/utils/__tests__/privateFiles.test.tsx

/**
 * @fileoverview Private files (field `fieldSpecific.private`, security audit F4
 * 2026-11-28): upload to the adapter's private store (path, no URL), delete by path,
 * signed URL on open, display without a permanent link. Public files unchanged.
 */

import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { configureProviders, resetProviders } from '@donotdev/core';
import type {
  EntityField,
  IStorageAdapter,
  PrivateFileAsset,
} from '@donotdev/core';

import { formatValue } from '../../components/DisplayFieldRenderer';
import {
  PRIVATE_FILE_URL_TTL_SECONDS,
  deleteFile,
  isPrivateFileAsset,
  resolveFileUrl,
  uploadFile,
} from '../fileStorage';

const SIGNED = 'https://x.supabase.co/storage/v1/object/sign/private/stock/p.pdf?token=t';

function fakeStorage() {
  return {
    upload: vi.fn(async (_file: File | Blob, options?: { storagePath?: string; filename?: string }) => ({
      url: `https://x.supabase.co/storage/v1/object/public/uploads/${options?.storagePath}/${options?.filename}`,
      path: `${options?.storagePath}/${options?.filename}`,
    })),
    delete: vi.fn(async () => undefined),
    getUrl: vi.fn(async (path: string) => path),
    uploadPrivate: vi.fn(async (_file: File | Blob, options?: { storagePath?: string; filename?: string }) => ({
      path: `${options?.storagePath}/${options?.filename}`,
    })),
    deletePrivate: vi.fn(async () => undefined),
    getSignedUrl: vi.fn(async () => SIGNED),
  } satisfies IStorageAdapter;
}

let storage: ReturnType<typeof fakeStorage>;

beforeEach(() => {
  resetProviders();
  storage = fakeStorage();
  // why: only the storage provider is exercised; crud is never called here
  configureProviders({ storage } as unknown as Parameters<typeof configureProviders>[0]);
});

afterEach(() => {
  cleanup();
  resetProviders();
  vi.restoreAllMocks();
});

const PRIVATE: PrivateFileAsset = {
  private: true,
  path: 'stock/1_p.pdf',
  filename: 'p.pdf',
  size: 2048,
  mimeType: 'application/pdf',
};

describe('uploadFile', () => {
  it('private: uploads to the private store and keeps the path, no URL', async () => {
    const file = new File(['%PDF'], 'Proof 1.pdf', { type: 'application/pdf' });

    const asset = await uploadFile(file, { storagePath: 'stock', private: true });

    expect(storage.uploadPrivate).toHaveBeenCalledTimes(1);
    expect(storage.upload).not.toHaveBeenCalled();
    expect(asset).toMatchObject({ private: true, filename: 'Proof 1.pdf', size: 4, mimeType: 'application/pdf' });
    expect(asset).not.toHaveProperty('url');
    expect(isPrivateFileAsset(asset) && asset.path.startsWith('stock/')).toBe(true);
  });

  it('public (default): permanent URL, as before', async () => {
    const file = new File(['x'], 'a.pdf', { type: 'application/pdf' });

    const asset = await uploadFile(file, { storagePath: 'docs' });

    expect(storage.upload).toHaveBeenCalledTimes(1);
    expect(storage.uploadPrivate).not.toHaveBeenCalled();
    expect(asset.private).toBeUndefined();
    expect(asset.url).toContain('/object/public/uploads/docs/');
  });
});

describe('deleteFile / resolveFileUrl', () => {
  it('deletes a private file by path from the field bucket', async () => {
    await deleteFile(PRIVATE, 'docs-private');
    expect(storage.deletePrivate).toHaveBeenCalledWith('stock/1_p.pdf', { bucket: 'docs-private' });
    expect(storage.delete).not.toHaveBeenCalled();
  });

  it('deletes a public file by URL', async () => {
    await deleteFile({ url: 'https://cdn/a.pdf', filename: 'a.pdf', size: 1 });
    expect(storage.delete).toHaveBeenCalledWith('https://cdn/a.pdf');
  });

  it('signs a private file for a short lifetime; returns a public URL as is', async () => {
    await expect(resolveFileUrl(PRIVATE, 'docs-private')).resolves.toBe(SIGNED);
    expect(storage.getSignedUrl).toHaveBeenCalledWith('stock/1_p.pdf', PRIVATE_FILE_URL_TTL_SECONDS, { bucket: 'docs-private' });
    expect(PRIVATE_FILE_URL_TTL_SECONDS).toBeLessThanOrEqual(300);

    await expect(resolveFileUrl({ url: 'https://cdn/a.pdf', filename: 'a.pdf', size: 1 })).resolves.toBe('https://cdn/a.pdf');
    expect(storage.getSignedUrl).toHaveBeenCalledTimes(1);
  });

  it('isPrivateFileAsset needs private: true and a path', () => {
    expect(isPrivateFileAsset(PRIVATE)).toBe(true);
    expect(isPrivateFileAsset({ url: 'u', filename: 'a', size: 1 })).toBe(false);
    expect(isPrivateFileAsset({ private: true, filename: 'a', size: 1 })).toBe(false);
    expect(isPrivateFileAsset('stock/a.pdf')).toBe(false);
    expect(isPrivateFileAsset(null)).toBe(false);
  });
});

describe('display of a private file', () => {
  const t = (key: string) => key;
  const field = (type: string) =>
    ({ name: 'f', label: 'f', type, visibility: 'admin', options: { fieldSpecific: { private: true, bucket: 'docs-private' } } }) as EntityField;
  const show = (result: string | ReactElement) => render(<div data-testid="cell">{result}</div>).getByTestId('cell');

  for (const type of ['document', 'file'] as const) {
    it(`${type}: no permanent link; a click opens the signed URL in a new tab`, async () => {
      const tab = { opener: {} as unknown, location: { href: '' }, close: vi.fn() };
      const open = vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window);

      const cell = show(formatValue(PRIVATE, field(type), t, {}));

      expect(cell.querySelector('a')).toBeNull();
      expect(cell.innerHTML).not.toContain('stock/1_p.pdf');
      const button = cell.querySelector('button');
      expect(button?.textContent).toContain('p.pdf');
      expect(storage.getSignedUrl).not.toHaveBeenCalled();

      fireEvent.click(button!);

      expect(open).toHaveBeenCalledWith('', '_blank');
      await waitFor(() => expect(tab.location.href).toBe(SIGNED));
      expect(tab.opener).toBeNull();
      expect(storage.getSignedUrl).toHaveBeenCalledWith('stock/1_p.pdf', PRIVATE_FILE_URL_TTL_SECONDS, { bucket: 'docs-private' });
    });
  }

  for (const type of ['documents', 'files'] as const) {
    it(`${type}: private items are buttons, public items stay links`, () => {
      const cell = show(
        formatValue([PRIVATE, { url: 'https://cdn/a.pdf', filename: 'a.pdf', size: 1024 }], field(type), t, {})
      );
      expect(cell.querySelectorAll('button')).toHaveLength(1);
      const links = cell.querySelectorAll('a');
      expect(links).toHaveLength(1);
      expect(links[0]?.getAttribute('href')).toBe('https://cdn/a.pdf');
    });
  }

  it('a refused signature closes the tab (no URL leaks)', async () => {
    storage.getSignedUrl.mockRejectedValueOnce(new Error('Object not found'));
    const tab = { opener: {} as unknown, location: { href: '' }, close: vi.fn() };
    vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window);

    const cell = show(formatValue(PRIVATE, field('document'), t, {}));
    fireEvent.click(cell.querySelector('button')!);

    await waitFor(() => expect(tab.close).toHaveBeenCalled());
    expect(tab.location.href).toBe('');
  });
});
