'use client';

/**
 * @fileoverview useFileUpload Hook
 * @description Thin wrapper over UploadStore for file upload components (Image, File, Document).
 * Store is SSOT for per-file state. Hook provides dispatch functions + selector.
 *
 * @version 0.2.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */

import { useEffect, useRef } from 'react';

import { handleError, useTranslation } from '@donotdev/core';
import type { Picture } from '@donotdev/core';

import { useUploadContext } from '../contexts/UploadContext';
import {
  useUploadStore,
  useFieldFiles,
  generateStandaloneFormId,
  revokePreviewURL,
} from '../stores/UploadStore';
import type { FileEntry, UploadResult } from '../stores/UploadStore';
import { acceptTokens, isFileAccepted } from '../utils/fileStorage';

/** Backwards-compatible alias */
export type FileMetadata = FileEntry;

export interface UseFileUploadOptions {
  /** Field name for UploadStore registration */
  name: string;
  /** Current value from form (Picture or FileAsset based) */
  value: unknown;
  /** Change handler to update form */
  onChange: (value: unknown) => void;
  /** Allow multiple files */
  multiple?: boolean;
  /** Max number of files (multiple mode) */
  maxFiles?: number;
  /** Max file size in bytes (default: 10MB) */
  maxSize?: number;
  /**
   * Accepted types, HTML `accept` syntax: MIME types, `type/*` families and `.ext`
   * extensions; an entry may hold several, comma-separated (e.g. ['image/*,application/pdf']).
   * Empty: every type.
   */
  accept?: string[];
  /** Storage path prefix */
  storagePath?: string;
  /**
   * Upload function - injected to avoid coupling to specific storage. `signal` aborts
   * when the form's submit is cancelled.
   */
  uploadFn?: (
    file: File,
    onProgress: (progress: number) => void,
    signal?: AbortSignal
  ) => Promise<UploadResult>;
}

let fileIdCounter = 0;

/**
 * Generate stable ID from URL or unique random.
 */
function generateStableId(url?: string): string {
  if (url) {
    const filename = url.split('/').pop()?.split('?')[0];
    if (filename) return `file-${filename}`;
  }
  fileIdCounter += 1;
  const timestamp =
    typeof performance !== 'undefined' ? performance.now() : Date.now();
  const random = Math.random().toString(36).slice(2, 11);
  return `file-${fileIdCounter}-${timestamp}-${random}`;
}

/** Entry of a file that is not uploaded yet */
function pendingEntry(file: File): FileEntry {
  return {
    id: generateStableId(),
    file,
    previewURL: URL.createObjectURL(file),
    status: 'pending',
    progress: null,
    uploaded: null,
    error: null,
  };
}

/**
 * Extract URL signature from a value for comparison.
 * Works with Picture (fullUrl), FileAsset (public `url`, private `path`), or arrays of either.
 */
function getValueSignature(value: unknown): string | null {
  if (!value) return null;
  const items = Array.isArray(value) ? value : [value];
  const urls = items
    .map((item) => {
      if (typeof item === 'object' && item !== null) {
        return (
          (item as Record<string, string>).fullUrl ??
          (item as Record<string, string>).url ??
          (item as Record<string, string>).path ??
          ''
        );
      }
      return '';
    })
    .filter(Boolean);
  return urls.length > 0 ? urls.join(',') : null;
}

/**
 * Convert a value (Picture/FileAsset or array) to FileEntry[] for store initialization.
 */
function valueToFileEntries(value: unknown): FileEntry[] {
  if (!value) return [];
  const items = Array.isArray(value) ? value : [value];
  return items
    .filter((item) => {
      if (typeof item !== 'object' || item === null) return false;
      const record = item as Record<string, string>;
      return record.fullUrl || record.url || record.path;
    })
    .map((item, index) => {
      const record = item as Record<string, string>;
      const url = record.fullUrl ?? record.url ?? '';
      const key = url || record.path || '';
      const thumbUrl = record.thumbUrl ?? url;
      const filename =
        record.filename ?? key.split('/').pop()?.split('?')[0] ?? 'existing';
      return {
        id: `${generateStableId(key)}-existing-${index}`,
        file: new File([], filename),
        previewURL: thumbUrl || url,
        status: 'complete' as const,
        progress: 100,
        uploaded: item as UploadResult,
        error: null,
      };
    });
}

/**
 * Compute the onChange value from file entries.
 * Returns Picture[] / Picture / FileAsset[] / FileAsset / null depending on mode.
 */
function filesToValue(
  files: FileEntry[],
  multiple: boolean,
  isOptimistic: boolean
): unknown {
  const filesToEmit = isOptimistic
    ? files.filter((f) => !f.error)
    : files.filter((f) => f.uploaded && !f.error);

  const results = filesToEmit
    .map((f) => {
      if (f.uploaded) return f.uploaded;
      if (isOptimistic) {
        return { fullUrl: f.previewURL, thumbUrl: f.previewURL } as Picture;
      }
      return null;
    })
    .filter((r): r is UploadResult => r !== null);

  if (multiple) {
    return results.length > 0 ? results : null;
  }
  return results[0] ?? null;
}

/**
 * useFileUpload - Thin wrapper over UploadStore
 *
 * Store is SSOT. Hook provides:
 * - Selector (useFieldFiles) for React re-renders
 * - Plain dispatch functions (addFiles, replaceFile, removeFile, reorderFiles)
 * - 4 effects: init, RHF sync, registration, cleanup
 */
export function useFileUpload({
  name,
  value,
  onChange,
  multiple = false,
  maxFiles = 10,
  maxSize = 10 * 1024 * 1024,
  accept = [],
  uploadFn,
}: UseFileUploadOptions) {
  const { t } = useTranslation('crud');
  const contextFormId = useUploadContext();

  const standaloneIdRef = useRef<string | null>(null);
  if (!contextFormId && !standaloneIdRef.current) {
    standaloneIdRef.current = generateStandaloneFormId();
  }
  const formId = contextFormId ?? standaloneIdRef.current!;

  const shouldDeferUpload = !!contextFormId;

  const files = useFieldFiles(formId, name);

  const lastSyncedSignature = useRef<string | null>(null);

  const latest = useRef({ uploadFn, t });
  useEffect(() => {
    latest.current = { uploadFn, t };
  });

  useEffect(() => {
    const currentSignature = getValueSignature(value);

    if (currentSignature === lastSyncedSignature.current) return;
    lastSyncedSignature.current = currentSignature;

    const entries = valueToFileEntries(value);
    useUploadStore.getState().setFieldFiles(formId, name, entries);
  }, [value, formId, name]);

  useEffect(() => {
    if (files.length === 0 && !value) return;

    const newValue = filesToValue(files, multiple, shouldDeferUpload);
    const newSignature = getValueSignature(newValue);

    if (newSignature !== lastSyncedSignature.current) {
      lastSyncedSignature.current = newSignature;
      onChange(newValue);

      if (contextFormId) {
        const completedValue = filesToValue(files, multiple, false);
        useUploadStore
          .getState()
          .setResult(contextFormId, name, completedValue);
      }
    }
  }, [
    files,
    multiple,
    shouldDeferUpload,
    onChange,
    name,
    contextFormId,
    value,
  ]);

  useEffect(() => {
    if (!contextFormId || !name) return;

    const store = useUploadStore.getState();

    store.registerUpload(
      contextFormId,
      name,
      async (onProgress, signal) => {
        const { uploadFn: upload, t: translate } = latest.current;
        if (!upload || signal?.aborted) return;

        const currentFiles = useUploadStore
          .getState()
          .getFieldFiles(contextFormId, name);
        const pending = currentFiles.filter((f) => f.status !== 'complete');
        if (pending.length === 0) return;

        for (const f of pending) {
          useUploadStore
            .getState()
            .markFileUploading(contextFormId, name, f.id);
        }

        signal?.addEventListener(
          'abort',
          () => {
            const { message } = signal.reason as Error;
            for (const f of pending) {
              useUploadStore
                .getState()
                .updateFileError(contextFormId, name, f.id, message);
            }
          },
          { once: true }
        );

        const progressById = new Map(pending.map((f) => [f.id, 0]));
        const report = (id: string, progress: number) => {
          progressById.set(id, progress);
          const total = [...progressById.values()].reduce(
            (sum, value) => sum + value,
            0
          );
          onProgress?.(total / progressById.size);
        };

        const results = await Promise.all(
          pending.map(async (f) => {
            try {
              const result = await upload(
                f.file,
                (progress) => {
                  report(f.id, progress);
                  useUploadStore
                    .getState()
                    .updateFileProgress(contextFormId, name, f.id, progress);
                },
                signal
              );
              report(f.id, 100);
              useUploadStore
                .getState()
                .updateFileResult(contextFormId, name, f.id, result);
              return true;
            } catch (err) {
              if (signal?.aborted) return false;
              const error =
                err instanceof Error
                  ? err.message
                  : translate('form.uploadFailed');
              useUploadStore
                .getState()
                .updateFileError(contextFormId, name, f.id, error);
              return false;
            }
          })
        );

        signal?.throwIfAborted();

        const updatedFiles = useUploadStore
          .getState()
          .getFieldFiles(contextFormId, name);
        const completedValue = filesToValue(updatedFiles, multiple, false);
        useUploadStore
          .getState()
          .setResult(contextFormId, name, completedValue);

        if (results.includes(false)) {
          throw new Error(translate('form.uploadFailed'));
        }
      },
      () => {
        const currentFiles = useUploadStore
          .getState()
          .getFieldFiles(contextFormId, name);
        return currentFiles.some((f) => f.status !== 'complete');
      }
    );

    return () => {
      store.unregisterUpload(contextFormId, name);
    };
  }, [contextFormId, name, multiple]);

  useEffect(() => {
    return () => {
      const id = contextFormId ?? standaloneIdRef.current;
      if (id) {
        useUploadStore.getState().clearFieldFiles(id, name);
      }
      if (standaloneIdRef.current) {
        useUploadStore.getState().cleanup(standaloneIdRef.current);
        standaloneIdRef.current = null;
      }
    };
  }, [contextFormId, name]);

  /** Tell the user why a file is not taken. */
  function refuse(message: string) {
    handleError(new Error(message), {
      userMessage: message,
      severity: 'warning',
      showNotification: true,
    });
  }

  function addFiles(newFiles: File[]) {
    if (newFiles.length === 0) return;
    const store = useUploadStore.getState();
    const currentFiles = store.getFieldFiles(formId, name);
    const maxAllowed = multiple ? maxFiles : 1;
    const remainingSlots = maxAllowed - currentFiles.length;

    if (remainingSlots <= 0) {
      refuse(t('file.errors.maxFiles', { max: maxAllowed }));
      return;
    }

    const filesToAdd = newFiles.slice(0, remainingSlots);
    const validEntries: FileEntry[] = [];

    for (const file of filesToAdd) {
      const refusal = !isFileAccepted(file, accept)
        ? t('file.type', { types: acceptTokens(accept).join(', ') })
        : file.size > maxSize
          ? t('file.errors.exceedsSize', {
              fileName: file.name,
              size: Math.floor(maxSize / (1024 * 1024)),
            })
          : null;
      if (refusal) refuse(refusal);
      else validEntries.push(pendingEntry(file));
    }

    if (validEntries.length === 0) return;

    if (multiple) {
      store.addFileEntries(formId, name, validEntries);
    } else {
      const existing = store.getFieldFiles(formId, name);
      existing.forEach((f) => revokePreviewURL(f.previewURL));
      store.setFieldFiles(formId, name, validEntries);
    }

    if (!shouldDeferUpload && uploadFn) {
      for (const entry of validEntries) {
        uploadFileImmediately(entry);
      }
    }
  }

  function replaceFile(id: string, file: File) {
    const store = useUploadStore.getState();
    const currentFiles = store.getFieldFiles(formId, name);
    const replaced = currentFiles.find((f) => f.id === id);
    if (!replaced) return;

    const entry = pendingEntry(file);
    store.setFieldFiles(
      formId,
      name,
      currentFiles.map((f) => (f.id === id ? entry : f))
    );
    revokePreviewURL(replaced.previewURL);

    if (!shouldDeferUpload) uploadFileImmediately(entry);
  }

  function removeFile(id: string) {
    useUploadStore.getState().removeFileEntry(formId, name, id);
  }

  function reorderFiles(orderedIds: string[]) {
    useUploadStore.getState().reorderFileEntries(formId, name, orderedIds);
  }

  async function uploadFileImmediately(entry: FileEntry) {
    if (!uploadFn) return;

    const store = useUploadStore.getState();
    store.markFileUploading(formId, name, entry.id);

    try {
      const result = await uploadFn(entry.file, (progress) => {
        useUploadStore
          .getState()
          .updateFileProgress(formId, name, entry.id, progress);
      });
      useUploadStore
        .getState()
        .updateFileResult(formId, name, entry.id, result);
    } catch (err) {
      const error =
        err instanceof Error ? err.message : t('form.uploadFailed');
      useUploadStore.getState().updateFileError(formId, name, entry.id, error);
    }
  }

  const hasPending = files.some((f) => f.status === 'pending');
  const isUploading = files.some((f) => f.status === 'uploading');
  const totalProgress =
    files.length > 0
      ? files.reduce((sum, f) => sum + (f.progress ?? 0), 0) / files.length
      : 0;

  return {
    /** Current files (pending + uploaded) */
    files,
    /** Add new files (from drop/paste/input) */
    addFiles,
    /** Put an edited file in place of another, at the same position; it uploads like a new one */
    replaceFile,
    /** Remove a file by ID */
    removeFile,
    /** Reorder files by ID array (for drag-and-drop) */
    reorderFiles,
    /** Whether any files are pending upload */
    hasPending,
    /** Whether upload is in progress */
    isUploading,
    /** Overall progress 0-100 */
    progress: totalProgress,
    /** Form ID (from context or synthetic for standalone) */
    formId,
    /** Whether uploads are deferred (true inside EntityFormRenderer, false standalone) */
    isDeferred: shouldDeferUpload,
  };
}
