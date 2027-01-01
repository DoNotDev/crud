/**
 * @fileoverview An edited image takes the place of the original
 * @description The image editor's crop and rotation were only logged: the original was uploaded.
 */

import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { UploadProvider } from '../../contexts/UploadContext';
import { useFileUpload } from '../useFileUpload';

const file = (name: string) => new File([name], name, { type: 'image/webp' });
const wrapper = ({ children }: { children: ReactNode }) => (
  <UploadProvider formId="edit-form">{children}</UploadProvider>
);

describe('useFileUpload replaceFile', () => {
  beforeEach(() => {
    let count = 0;
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:${++count}`);
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  });

  it('keeps the position, waits for the form and frees the old preview', () => {
    const onChange = vi.fn();
    const { result } = renderHook(
      () => useFileUpload({ name: 'images', value: null, onChange, multiple: true }),
      { wrapper }
    );
    act(() => result.current.addFiles([file('a'), file('b')]));
    const [first] = result.current.files;
    act(() => result.current.replaceFile(first!.id, file('a-cropped')));

    expect(result.current.files.map((f) => f.file.name)).toEqual(['a-cropped', 'b']);
    expect(result.current.files[0]).toMatchObject({ status: 'pending', uploaded: null });
    expect(URL.revokeObjectURL).toHaveBeenCalledWith(first!.previewURL);
  });

  it('outside a form, uploads the edited file at once', async () => {
    const uploadFn = vi.fn(async (f: File) => ({ fullUrl: `https://x/${f.name}`, thumbUrl: '' }));
    const onChange = vi.fn();
    const { result } = renderHook(() =>
      useFileUpload({ name: 'image', value: null, onChange, uploadFn })
    );
    act(() => result.current.addFiles([file('a')]));
    await waitFor(() => expect(result.current.files[0]?.status).toBe('complete'));
    act(() => result.current.replaceFile(result.current.files[0]!.id, file('b')));

    await waitFor(() =>
      expect(onChange).toHaveBeenLastCalledWith({ fullUrl: 'https://x/b', thumbUrl: '' })
    );
  });
});
