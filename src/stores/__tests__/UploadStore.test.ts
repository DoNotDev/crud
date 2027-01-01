/**
 * @fileoverview Upload of a form's fields: progress, stalled uploads, cancel, retries
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useUploadStore } from '../UploadStore';
import type { UploadFunction } from '../UploadStore';

const store = () => useUploadStore.getState();

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  store().cleanup('form');
  vi.useRealTimers();
});

describe('uploadAll', () => {
  it('keeps an upload that progresses and leaves no timer behind', async () => {
    const upload = vi.fn<UploadFunction>(async (onProgress) => {
      for (const progress of [25, 50, 75]) {
        await new Promise((resolve) => setTimeout(resolve, 20_000));
        onProgress?.(progress);
      }
    });
    store().registerUpload('form', 'file', upload);
    const done = store().uploadAll('form');
    await vi.advanceTimersByTimeAsync(40_000);
    expect(store().getTotalProgress('form')).toBe(50);
    await vi.advanceTimersByTimeAsync(20_000);
    await done;
    expect(upload).toHaveBeenCalledOnce();
    expect(store().getStatus('form', 'file')).toBe('complete');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('cancels a stalled upload, then tries it again', async () => {
    let stalled: AbortSignal | undefined;
    const upload = vi
      .fn<UploadFunction>()
      .mockImplementationOnce((_, signal) => {
        stalled = signal;
        return new Promise(() => {});
      })
      .mockResolvedValueOnce();
    store().registerUpload('form', 'file', upload);
    const done = store().uploadAll('form');
    await vi.advanceTimersByTimeAsync(31_000);
    await done;
    expect(upload).toHaveBeenCalledTimes(2);
    expect(stalled?.aborted).toBe(true);
  });

  it('gives a new submit all its retries after a failed one', async () => {
    const upload = vi
      .fn<UploadFunction>()
      .mockRejectedValue(new Error('offline'));
    store().registerUpload('form', 'file', upload);
    for (const calls of [4, 8]) {
      const done = expect(store().uploadAll('form')).rejects.toThrow('offline');
      await vi.advanceTimersByTimeAsync(7_000);
      await done;
      expect(upload).toHaveBeenCalledTimes(calls);
      expect(store().getError('form', 'file')).toBe('offline');
    }
  });

  it('passes the cancel to the upload and does not retry', async () => {
    let received: AbortSignal | undefined;
    const upload = vi.fn<UploadFunction>((_, signal) => {
      received = signal;
      return new Promise(() => {});
    });
    const controller = new AbortController();
    store().registerUpload('form', 'file', upload);
    const done = store().uploadAll('form', controller.signal);
    controller.abort();
    await done;
    expect(received?.aborted).toBe(true);
    expect(upload).toHaveBeenCalledOnce();
    expect(store().getError('form', 'file')).toBe('Upload cancelled');
  });
});

describe('file entries', () => {
  it('a late error does not undo a file that is uploaded', () => {
    const file = {
      id: 'a',
      file: new File([], 'a'),
      previewURL: '',
      status: 'pending' as const,
      progress: null,
      uploaded: null,
      error: null,
    };
    store().setFieldFiles('form', 'file', [file]);
    store().updateFileResult('form', 'file', 'a', {
      fullUrl: 'https://x/a',
      thumbUrl: '',
    });
    store().updateFileError('form', 'file', 'a', 'Upload cancelled');
    expect(store().getFieldFiles('form', 'file')[0]).toMatchObject({
      status: 'complete',
      error: null,
    });
  });
});
