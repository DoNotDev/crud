'use client';

/**
 * @fileoverview Upload Store - Per-field upload progress tracking
 * @description Zustand store for tracking file upload progress per field.
 * Replaces FormUploadContext with store-based approach.
 *
 * @version 0.1.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */

import { createDoNotDevStore } from '@donotdev/core';
import type { FileAsset, Picture } from '@donotdev/core';

import { setLoadedUploadStore } from './uploadStoreRef';

/**
 * Upload status for a single field
 */
export type UploadStatus = 'idle' | 'uploading' | 'complete' | 'error';

/**
 * Per-file upload result type - either an image (Picture) or a generic file (FileAsset)
 */
export type UploadResult = Picture | FileAsset;

/**
 * Status of a single file in the upload queue
 */
export type FileEntryStatus = 'pending' | 'uploading' | 'complete' | 'error';

/**
 * Per-file state entry - SSOT for all file upload state.
 * Stored in UploadStore, consumed by useFileUpload hook via selector.
 */
export interface FileEntry {
  /** Unique ID for React keys and store lookups */
  id: string;
  /** Original File object (placeholder for existing uploads) */
  file: File;
  /** Local preview URL (blob: for new, https: for existing) */
  previewURL: string;
  /** Upload status */
  status: FileEntryStatus;
  /** Upload progress 0-100 (null = not started) */
  progress: number | null;
  /** Uploaded result (null = pending) */
  uploaded: UploadResult | null;
  /** Error message if upload failed */
  error: string | null;
}

/**
 * Individual field upload state
 */
interface FieldUploadState {
  status: UploadStatus;
  progress: number;
  error: string | null;
}

/**
 * Upload function signature
 * Called with progress callback and optional abort signal for cancellation
 */
export type UploadFunction = (
  onProgress?: (progress: number) => void,
  signal?: AbortSignal
) => Promise<void>;

/**
 * Check pending function signature
 * Returns true if the upload function has pending files to upload
 */
export type CheckPendingFunction = () => boolean;

/**
 * Upload store state interface
 */
export interface UploadStoreState {
  /** Upload states: formId -> fieldName -> state */
  uploads: Record<string, Record<string, FieldUploadState>>;
  /** Registered upload functions: formId -> fieldName -> uploadFn */
  uploadFunctions: Record<string, Record<string, UploadFunction>>;
  /** Check pending functions: formId -> fieldName -> checkPendingFn */
  checkPendingFunctions: Record<string, Record<string, CheckPendingFunction>>;
  /** Upload results: formId -> fieldName -> final value (e.g. Picture[]) */
  results: Record<string, Record<string, unknown>>;
  /** Retry attempts: formId -> fieldName -> attempts */
  retryAttempts: Record<string, Record<string, number>>;
  /** Active abort controllers: formId -> AbortController */
  abortControllers: Record<string, AbortController>;
  /** Max retries per field (default: 3) */
  maxRetries: number;
  /** Base retry delay in ms (default: 1000) */
  retryDelay: number;
  /** A field's upload without any progress for this long (ms) is tried again (default: 30000) */
  uploadTimeout: number;

  /** File entries: formId -> fieldName -> files */
  fileEntries: Record<string, Record<string, FileEntry[]>>;
}

/**
 * Upload store actions interface
 */
export interface UploadStoreActions {
  /** Register an upload function for a field */
  registerUpload: (
    formId: string,
    fieldName: string,
    uploadFn: UploadFunction,
    checkPending?: CheckPendingFunction
  ) => void;
  /** Unregister upload function when field unmounts */
  unregisterUpload: (formId: string, fieldName: string) => void;

  /** Start upload for a field */
  startUpload: (formId: string, fieldName: string) => void;
  /** Set progress for a field */
  setProgress: (formId: string, fieldName: string, progress: number) => void;
  /** Mark upload as complete */
  completeUpload: (formId: string, fieldName: string) => void;
  /** Mark upload as failed */
  failUpload: (formId: string, fieldName: string, error: string) => void;
  /** Reset upload state for a field */
  resetUpload: (formId: string, fieldName: string) => void;
  /** Reset all uploads for a form */
  resetForm: (formId: string) => void;
  /** Clean up form state (on unmount) */
  cleanup: (formId: string) => void;

  /** Store the final upload result for a field (e.g. Picture[]) */
  setResult: (formId: string, fieldName: string, value: unknown) => void;
  /** Get all upload results for a form: fieldName → value */
  getResults: (formId: string) => Record<string, unknown>;

  /** Upload all registered files for a form */
  uploadAll: (formId: string, signal?: AbortSignal) => Promise<void>;
  /** Abort all in-flight uploads for a form */
  abortAll: (formId: string) => void;
  /** Check if any uploads are pending for a form */
  hasPendingUploads: (formId: string) => boolean;

  /** Get upload status for a field */
  getStatus: (formId: string, fieldName: string) => UploadStatus;
  /** Get upload progress for a field */
  getProgress: (formId: string, fieldName: string) => number;
  /** Get total progress across all fields in a form */
  getTotalProgress: (formId: string) => number;
  /** Check if any field is currently uploading */
  isUploading: (formId: string) => boolean;
  /** Get error for a field */
  getError: (formId: string, fieldName: string) => string | null;

  /** Add file entries to a field */
  addFileEntries: (
    formId: string,
    fieldName: string,
    entries: FileEntry[]
  ) => void;
  /** Set all file entries for a field (replaces existing) */
  setFieldFiles: (
    formId: string,
    fieldName: string,
    entries: FileEntry[]
  ) => void;
  /** Remove a file entry by ID, revokes blob URL */
  removeFileEntry: (formId: string, fieldName: string, fileId: string) => void;
  /** Reorder file entries by ordered IDs */
  reorderFileEntries: (
    formId: string,
    fieldName: string,
    orderedIds: string[]
  ) => void;
  /** Update upload progress for a single file (throttled externally) */
  updateFileProgress: (
    formId: string,
    fieldName: string,
    fileId: string,
    progress: number
  ) => void;
  /** Set upload result for a single file */
  updateFileResult: (
    formId: string,
    fieldName: string,
    fileId: string,
    result: UploadResult
  ) => void;
  /** Set error for a single file */
  updateFileError: (
    formId: string,
    fieldName: string,
    fileId: string,
    error: string
  ) => void;
  /** Mark a file as uploading */
  markFileUploading: (
    formId: string,
    fieldName: string,
    fileId: string
  ) => void;
  /** Clear all file entries for a field, revokes all blob URLs */
  clearFieldFiles: (formId: string, fieldName: string) => void;
  /** Get file entries for a field (synchronous) */
  getFieldFiles: (formId: string, fieldName: string) => FileEntry[];
}

/** Revoke a blob preview URL to free memory */
export function revokePreviewURL(url: string): void {
  if (url.startsWith('blob:')) {
    URL.revokeObjectURL(url);
  }
}

/**
 * Progress throttle map: fileId -> last update timestamp.
 * Lives outside store state (not serializable, not needed for selectors).
 */
const progressThrottleMap = new Map<string, number>();
const PROGRESS_THROTTLE_MS = 100;

/** Counter for standalone mode synthetic formIds */
let standaloneCounter = 0;

/** Generate a synthetic formId for standalone mode (no EntityFormRenderer) */
export function generateStandaloneFormId(): string {
  standaloneCounter += 1;
  return `__standalone_${standaloneCounter}`;
}

/** Stable empty array for selector fallback (avoids re-renders) */
const EMPTY_FILES: FileEntry[] = [];

const initialFieldState: FieldUploadState = {
  status: 'idle',
  progress: 0,
  error: null,
};

/** `map` with one field's value of one form replaced. */
const withField = <T>(
  map: Record<string, Record<string, T>>,
  formId: string,
  fieldName: string,
  value: T
): Record<string, Record<string, T>> => ({
  ...map,
  [formId]: { ...map[formId], [fieldName]: value },
});

/** A progress within 0-100. */
const percent = (progress: number): number =>
  Math.min(100, Math.max(0, progress));

/** Mean progress of a form's fields (100 without any upload). */
const totalProgress = (
  fields: Record<string, FieldUploadState> = {}
): number => {
  const states = Object.values(fields);
  if (states.length === 0) return 100;
  return Math.round(
    states.reduce((sum, field) => sum + field.progress, 0) / states.length
  );
};

/** Whether one of a form's fields is uploading. */
const anyUploading = (fields: Record<string, FieldUploadState> = {}): boolean =>
  Object.values(fields).some((field) => field.status === 'uploading');

/**
 * Run an upload until it ends, `signal` aborts, or `timeout` ms pass without progress.
 * The last two abort the upload itself, so it never runs beside its next attempt.
 *
 * @param timeout - Time allowed without progress (ms)
 * @param signal - Cancels the upload
 * @param upload - The upload; it calls its first argument at each progress
 */
async function untilStalled(
  timeout: number,
  signal: AbortSignal,
  upload: (onProgress: () => void, signal: AbortSignal) => Promise<void>
): Promise<void> {
  const attempt = new AbortController();
  const stall = () => attempt.abort(new Error('Upload timed out'));
  const cancel = () => attempt.abort(new Error('Upload cancelled'));
  const stopped = new Promise<never>((_, reject) => {
    attempt.signal.addEventListener('abort', () =>
      reject(attempt.signal.reason)
    );
  });
  let timer = setTimeout(stall, timeout);
  signal.addEventListener('abort', cancel, { once: true });
  let over = false;
  try {
    await Promise.race([
      upload(() => {
        if (over) return;
        clearTimeout(timer);
        timer = setTimeout(stall, timeout);
      }, attempt.signal),
      stopped,
    ]);
  } finally {
    over = true;
    clearTimeout(timer);
    signal.removeEventListener('abort', cancel);
  }
}

/**
 * Upload store for managing file upload progress
 *
 * @example
 * ```tsx
 * const formId = useId();
 * const totalProgress = useUploadStore((s) => s.getTotalProgress(formId));
 * const isUploading = useUploadStore((s) => s.isUploading(formId));
 * ```
 */
export const useUploadStore = createDoNotDevStore<
  UploadStoreState & UploadStoreActions
>({
  name: 'upload-store',

  createStore: (set, get) => {
    /** Set fields of a form field's upload state (created idle when missing). */
    const patchField = (
      formId: string,
      fieldName: string,
      fields: Partial<FieldUploadState>
    ) =>
      set((state) => ({
        uploads: withField(state.uploads, formId, fieldName, {
          ...(state.uploads[formId]?.[fieldName] ?? initialFieldState),
          ...fields,
        }),
      }));

    /** Set fields of one file entry; `null` or an entry that is gone changes nothing. */
    const patchFile = (
      formId: string,
      fieldName: string,
      fileId: string,
      change: (file: FileEntry) => Partial<FileEntry> | null
    ) =>
      set((state) => {
        const files = state.fileEntries[formId]?.[fieldName];
        const file = files?.find((f) => f.id === fileId);
        const fields = file && change(file);
        if (!files || !fields) return state;
        return {
          fileEntries: withField(
            state.fileEntries,
            formId,
            fieldName,
            files.map((f) => (f === file ? { ...f, ...fields } : f))
          ),
        };
      });

    return {
      uploads: {},
      uploadFunctions: {},
      checkPendingFunctions: {},
      results: {},
      retryAttempts: {},
      abortControllers: {},
      fileEntries: {},
      maxRetries: 3,
      retryDelay: 1000,
      uploadTimeout: 30_000,

      registerUpload: (
        formId: string,
        fieldName: string,
        uploadFn: UploadFunction,
        checkPending?: CheckPendingFunction
      ) => {
        set((state) => ({
          uploadFunctions: withField(
            state.uploadFunctions,
            formId,
            fieldName,
            uploadFn
          ),
          checkPendingFunctions: withField(
            state.checkPendingFunctions,
            formId,
            fieldName,
            checkPending ?? (() => false)
          ),
        }));
      },

      unregisterUpload: (formId: string, fieldName: string) => {
        set((state) => {
          const formFunctions = state.uploadFunctions[formId];
          const formCheckPending = state.checkPendingFunctions[formId];
          if (!formFunctions) return state;

          const { [fieldName]: _, ...remainingFunctions } = formFunctions;
          const { [fieldName]: __, ...remainingCheckPending } =
            formCheckPending || {};

          const { [fieldName]: ___, ...remainingRetries } =
            state.retryAttempts[formId] || {};

          return {
            uploadFunctions: {
              ...state.uploadFunctions,
              [formId]: remainingFunctions,
            },
            checkPendingFunctions: {
              ...state.checkPendingFunctions,
              [formId]: remainingCheckPending,
            },
            retryAttempts: {
              ...state.retryAttempts,
              [formId]: remainingRetries,
            },
          };
        });
      },

      startUpload: (formId, fieldName) =>
        patchField(formId, fieldName, {
          status: 'uploading',
          progress: 0,
          error: null,
        }),

      setProgress: (formId, fieldName, progress) =>
        patchField(formId, fieldName, { progress: percent(progress) }),

      completeUpload: (formId, fieldName) =>
        patchField(formId, fieldName, { status: 'complete', progress: 100 }),

      failUpload: (formId, fieldName, error) =>
        patchField(formId, fieldName, { status: 'error', error }),

      resetUpload: (formId, fieldName) =>
        patchField(formId, fieldName, initialFieldState),

      resetForm: (formId: string) => {
        const formFiles = get().fileEntries[formId];
        if (formFiles) {
          Object.values(formFiles).forEach((fieldFiles) => {
            fieldFiles.forEach((f) => revokePreviewURL(f.previewURL));
          });
        }

        set((state) => ({
          uploads: {
            ...state.uploads,
            [formId]: {},
          },
          results: {
            ...state.results,
            [formId]: {},
          },
          fileEntries: {
            ...state.fileEntries,
            [formId]: {},
          },
        }));
      },

      cleanup: (formId: string) => {
        set((state) => {
          const controller = state.abortControllers[formId];
          if (controller) controller.abort();

          const formFiles = state.fileEntries[formId];
          if (formFiles) {
            Object.values(formFiles).forEach((fieldFiles) => {
              fieldFiles.forEach((f) => revokePreviewURL(f.previewURL));
            });
          }

          const { [formId]: _uploads, ...remainingUploads } = state.uploads;
          const { [formId]: _functions, ...remainingFunctions } =
            state.uploadFunctions;
          const { [formId]: _checkPending, ...remainingCheckPending } =
            state.checkPendingFunctions;
          const { [formId]: _results, ...remainingResults } = state.results;
          const { [formId]: _retries, ...remainingRetries } =
            state.retryAttempts;
          const { [formId]: _controllers, ...remainingControllers } =
            state.abortControllers;
          const { [formId]: _fileEntries, ...remainingFileEntries } =
            state.fileEntries;
          return {
            uploads: remainingUploads,
            uploadFunctions: remainingFunctions,
            checkPendingFunctions: remainingCheckPending,
            results: remainingResults,
            retryAttempts: remainingRetries,
            abortControllers: remainingControllers,
            fileEntries: remainingFileEntries,
          };
        });
      },

      setResult: (formId: string, fieldName: string, value: unknown) => {
        set((state) => ({
          results: withField(state.results, formId, fieldName, value),
        }));
      },

      getResults: (formId: string) => {
        return get().results[formId] || {};
      },

      uploadAll: async (formId, externalSignal) => {
        const entries = Object.entries(get().uploadFunctions[formId] ?? {});
        if (entries.length === 0 || externalSignal?.aborted) return;

        const controller = new AbortController();
        const { signal } = controller;
        const cancel = () => controller.abort();
        externalSignal?.addEventListener('abort', cancel, { once: true });

        set((s) => ({
          abortControllers: { ...s.abortControllers, [formId]: controller },
        }));

        const uploadField = async (
          fieldName: string,
          uploadFn: UploadFunction
        ) => {
          const { maxRetries, retryDelay, uploadTimeout } = get();
          for (let attempt = 0; ; attempt++) {
            set((s) => ({
              retryAttempts: withField(
                s.retryAttempts,
                formId,
                fieldName,
                attempt
              ),
            }));
            get().startUpload(formId, fieldName);
            try {
              await untilStalled(
                uploadTimeout,
                signal,
                (onProgress, attemptSignal) =>
                  uploadFn((progress) => {
                    if (attemptSignal.aborted) return;
                    onProgress();
                    get().setProgress(formId, fieldName, progress);
                  }, attemptSignal)
              );
              get().completeUpload(formId, fieldName);
              return;
            } catch (error) {
              if (!signal.aborted && attempt < maxRetries) {
                await new Promise((resolve) =>
                  setTimeout(resolve, retryDelay * 2 ** attempt)
                );
              }
              if (signal.aborted) {
                get().failUpload(formId, fieldName, 'Upload cancelled');
                return;
              }
              if (attempt >= maxRetries) {
                get().failUpload(
                  formId,
                  fieldName,
                  error instanceof Error ? error.message : 'Upload failed'
                );
                throw error;
              }
            }
          }
        };

        try {
          await Promise.all(
            entries.map(([fieldName, uploadFn]) =>
              uploadField(fieldName, uploadFn)
            )
          );
        } finally {
          externalSignal?.removeEventListener('abort', cancel);
          set((s) => {
            const { [formId]: _, ...remaining } = s.abortControllers;
            return { abortControllers: remaining };
          });
        }
      },

      abortAll: (formId: string) => {
        const controller = get().abortControllers[formId];
        if (controller) {
          controller.abort();
        }
        const formUploads = get().uploads[formId];
        if (formUploads) {
          Object.entries(formUploads).forEach(([fieldName, field]) => {
            if (field.status === 'uploading') {
              get().failUpload(formId, fieldName, 'Upload cancelled');
            }
          });
        }
      },

      hasPendingUploads: (formId: string) => {
        const state = get();
        const formFunctions = state.uploadFunctions[formId];
        const formCheckPending = state.checkPendingFunctions[formId];

        if (!formFunctions) return false;

        return Object.entries(formFunctions).some(([fieldName, _uploadFn]) => {
          const checkPending = formCheckPending?.[fieldName];
          return checkPending ? checkPending() : true;
        });
      },

      getStatus: (formId: string, fieldName: string) => {
        return get().uploads[formId]?.[fieldName]?.status ?? 'idle';
      },

      getProgress: (formId: string, fieldName: string) => {
        return get().uploads[formId]?.[fieldName]?.progress ?? 0;
      },

      getTotalProgress: (formId) => totalProgress(get().uploads[formId]),

      isUploading: (formId) => anyUploading(get().uploads[formId]),

      getError: (formId: string, fieldName: string) => {
        return get().uploads[formId]?.[fieldName]?.error ?? null;
      },

      addFileEntries: (
        formId: string,
        fieldName: string,
        entries: FileEntry[]
      ) => {
        set((state) => {
          const existing = state.fileEntries[formId]?.[fieldName] ?? [];
          return {
            fileEntries: withField(state.fileEntries, formId, fieldName, [
              ...existing,
              ...entries,
            ]),
          };
        });
      },

      setFieldFiles: (
        formId: string,
        fieldName: string,
        entries: FileEntry[]
      ) => {
        set((state) => ({
          fileEntries: withField(state.fileEntries, formId, fieldName, entries),
        }));
      },

      removeFileEntry: (formId: string, fieldName: string, fileId: string) => {
        const files = get().fileEntries[formId]?.[fieldName];
        if (!files) return;

        const file = files.find((f) => f.id === fileId);
        if (file) revokePreviewURL(file.previewURL);

        set((state) => ({
          fileEntries: {
            ...state.fileEntries,
            [formId]: {
              ...(state.fileEntries[formId] || {}),
              [fieldName]: (
                state.fileEntries[formId]?.[fieldName] ?? []
              ).filter((f) => f.id !== fileId),
            },
          },
        }));
      },

      reorderFileEntries: (
        formId: string,
        fieldName: string,
        orderedIds: string[]
      ) => {
        set((state) => {
          const files = state.fileEntries[formId]?.[fieldName];
          if (!files) return state;

          const fileMap = new Map(files.map((f) => [f.id, f]));
          const reordered = orderedIds
            .map((id) => fileMap.get(id))
            .filter((f): f is FileEntry => f != null);

          return {
            fileEntries: withField(
              state.fileEntries,
              formId,
              fieldName,
              reordered
            ),
          };
        });
      },

      updateFileProgress: (formId, fieldName, fileId, progress) => {
        const now = Date.now();
        const lastUpdate = progressThrottleMap.get(fileId) ?? 0;
        if (progress < 100 && now - lastUpdate < PROGRESS_THROTTLE_MS) return;
        progressThrottleMap.set(fileId, now);
        patchFile(formId, fieldName, fileId, () => ({
          progress: percent(progress),
        }));
      },

      updateFileResult: (formId, fieldName, fileId, result) => {
        progressThrottleMap.delete(fileId);
        patchFile(formId, fieldName, fileId, () => ({
          uploaded: result,
          status: 'complete',
          progress: 100,
          error: null,
        }));
      },

      updateFileError: (formId, fieldName, fileId, error) => {
        progressThrottleMap.delete(fileId);
        patchFile(formId, fieldName, fileId, (file) =>
          file.status === 'complete'
            ? null
            : { error, status: 'error', progress: null }
        );
      },

      markFileUploading: (formId, fieldName, fileId) =>
        patchFile(formId, fieldName, fileId, () => ({
          status: 'uploading',
          progress: 0,
          error: null,
        })),

      clearFieldFiles: (formId: string, fieldName: string) => {
        const files = get().fileEntries[formId]?.[fieldName];
        if (files) {
          files.forEach((f) => revokePreviewURL(f.previewURL));
        }

        set((state) => {
          const formEntries = state.fileEntries[formId];
          if (!formEntries) return state;

          const { [fieldName]: _, ...remainingFields } = formEntries;
          return {
            fileEntries: {
              ...state.fileEntries,
              [formId]: remainingFields,
            },
          };
        });
      },

      getFieldFiles: (formId: string, fieldName: string) => {
        return get().fileEntries[formId]?.[fieldName] ?? EMPTY_FILES;
      },
    };
  },
});

setLoadedUploadStore(useUploadStore);

/**
 * Hook to get total upload progress for a form
 */
export const useTotalProgress = (formId: string): number =>
  useUploadStore((state) => totalProgress(state.uploads[formId]));

/**
 * Hook to check if any field is currently uploading
 */
export const useIsUploading = (formId: string): boolean =>
  useUploadStore((state) => anyUploading(state.uploads[formId]));

/**
 * Hook to get upload progress for a specific field
 */
export const useFieldProgress = (formId: string, fieldName: string): number =>
  useUploadStore((state) => state.uploads[formId]?.[fieldName]?.progress ?? 0);

/**
 * Hook to get upload status for a specific field
 */
export const useFieldUploadStatus = (
  formId: string,
  fieldName: string
): UploadStatus =>
  useUploadStore(
    (state) => state.uploads[formId]?.[fieldName]?.status ?? 'idle'
  );

/**
 * Hook to get per-file entries for a specific field.
 * Returns the stored array reference directly (stable when unchanged).
 * Falls back to EMPTY_FILES constant to avoid re-renders.
 */
export const useFieldFiles = (formId: string, fieldName: string): FileEntry[] =>
  useUploadStore(
    (state) => state.fileEntries[formId]?.[fieldName] ?? EMPTY_FILES
  );
