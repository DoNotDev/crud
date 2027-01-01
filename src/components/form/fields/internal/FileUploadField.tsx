'use client';

/**
 * @fileoverview Upload field shared by the file and document fields
 * @description Dropzone (`UploadDropzone`), file list with progress, and deletion. Upload state is in the
 * UploadStore (`useFileUpload`).
 *
 * @version 0.5.3
 * @since 0.5.3
 * @author AMBROISE PARK Consulting
 */

import {
  File as FileIcon,
  FileArchive,
  FileAudio,
  FileCode,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  Loader2,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useId, useImperativeHandle, useRef } from 'react';
import type { CSSProperties, ReactNode, Ref } from 'react';

import {
  Button,
  BUTTON_VARIANT,
  FieldMessage,
  Progress,
  Stack,
  Text,
  fieldMessageAria,
} from '@donotdev/components';
import { handleError } from '@donotdev/core';

import { UploadDropzone } from './UploadDropzone';
import { useUploadFolder } from '../../../../contexts/UploadContext';
import { useFileUpload } from '../../../../hooks/useFileUpload';
import type { FileEntry } from '../../../../stores/UploadStore';
import {
  deleteFile,
  formatFileSize,
  getFileIcon,
  uploadFile,
} from '../../../../utils/fileStorage';
import type { FileAsset } from '../../../../utils/fileStorage';

/** Props of a file or document field */
export interface UploadFieldProps {
  /** Field name (for upload registration) */
  name?: string;
  /** Field label */
  label: string;
  /** Current value - FileAsset for single, FileAsset[] for multiple */
  value?: FileAsset | FileAsset[] | null;
  /** Change handler */
  onChange: (value: FileAsset | FileAsset[] | null) => void;
  /** Validation error (translated): shown in place of `helperText` (FieldMessage) */
  error?: string;
  /** Helper text under the field while there is no error */
  helperText?: string;
  /** Accepted types, HTML `accept` syntax (e.g. 'image/*,application/pdf'; field `fieldSpecific.accept`) */
  accept?: string;
  /** Multiple files mode */
  multiple?: boolean;
  /** Maximum number of files (multiple mode only) */
  maxFiles?: number;
  /** Maximum file size in bytes */
  maxSize?: number;
  /**
   * Folder of the uploads: inside an entity form (`UploadProvider formId` of its
   * `useEntityForm`), a sub-folder of the entity's `<collection>/[<tenant>/][<owner>/]`
   * (`useUploadFolder`); elsewhere within the bucket. Omit for the entity's folder (or the
   * bucket root).
   */
  storagePath?: string;
  /** Bucket of the uploads (field `fieldSpecific.bucket`). Omit for the adapter's default. */
  bucket?: string;
  /**
   * Upload to the private bucket `bucket` (field `fieldSpecific.private`): the
   * value keeps the storage path, no URL. Default: public.
   */
  private?: boolean;
  /** Whether the field is required */
  required?: boolean;
}

/** What differs between the file and the document field */
interface FileUploadFieldProps<Handle> extends UploadFieldProps {
  ref?: Ref<Handle>;
  /** What the ref exposes */
  handle: (files: FileEntry[]) => Handle;
  name: string;
  maxSize: number;
  /** Texts, already translated */
  texts: {
    upload: string;
    hint: string;
    delete: string;
    deleteFailed: string;
  };
  /** Line under the hint naming the accepted types */
  typesHint?: string;
  /** Extra action of a file row, before its delete button */
  renderAction?: (file: FileEntry) => ReactNode;
}

/** Icon and colour per kind of file (`getFileIcon`) */
const FILE_ICONS: Record<string, [icon: LucideIcon, style?: CSSProperties]> = {
  pdf: [FileText, { color: 'var(--destructive)' }],
  doc: [FileText, { color: 'var(--primary)' }],
  xls: [FileSpreadsheet, { color: 'var(--success)' }],
  ppt: [FileText, { color: 'var(--warning)' }],
  image: [FileImage],
  video: [FileVideo],
  audio: [FileAudio],
  archive: [FileArchive],
  html: [FileCode],
  text: [FileCode],
};

const ROW_STYLE: CSSProperties = {
  padding: 'var(--gap-md)',
  borderRadius: 'var(--radius-md)',
  display: 'flex',
  alignItems: 'center',
  gap: 'var(--gap-md)',
};
const ROW_TEXT_STYLE: CSSProperties = { flex: 1, minWidth: 0 };
const NAME_STYLE: CSSProperties = {
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
};
const ERROR_STYLE: CSSProperties = { color: 'var(--destructive)' };
const PROGRESS_STYLE: CSSProperties = { marginTop: 'var(--gap-sm)' };
const SPINNER_STYLE: CSSProperties = { animation: 'spin 1s linear infinite' };

/**
 * Upload field: a dropzone (while the field takes another file) and the list of its files.
 * Files upload with the form's submit, or at once outside a form.
 */
export function FileUploadField<Handle>({
  ref,
  handle,
  name,
  label,
  value,
  onChange,
  error,
  helperText,
  accept,
  multiple = false,
  maxFiles = 10,
  maxSize,
  storagePath,
  bucket,
  private: isPrivate = false,
  required,
  texts,
  typesHint,
  renderAction,
}: FileUploadFieldProps<Handle>) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const uploadFolder = useUploadFolder(name, storagePath);
  const messageId = `${useId()}-message`;

  const { files, addFiles, removeFile } = useFileUpload({
    name,
    value,
    onChange: onChange as (value: unknown) => void,
    multiple,
    maxFiles,
    maxSize,
    accept: accept ? [accept] : [],
    storagePath,
    uploadFn: (file, onProgress, signal) =>
      uploadFile(file, {
        storagePath: uploadFolder(),
        bucket,
        private: isPrivate,
        onProgress: ({ progress }) => onProgress(progress),
        signal,
      }),
  });

  useImperativeHandle(ref, () => handle(files), [files, handle]);

  const handleDelete = async ({ id, uploaded }: FileEntry) => {
    try {
      if (uploaded && 'filename' in uploaded) {
        await deleteFile(uploaded, bucket);
      }
      removeFile(id);
    } catch (err) {
      handleError(err, {
        userMessage: texts.deleteFailed,
        severity: 'error',
        showNotification: true,
      });
    }
  };

  return (
    <Stack gap="tight">
      <Text level="body" textAlign="start">
        {label}
        {required ? '*' : ''}
      </Text>

      {(multiple || files.length === 0) && (
        <UploadDropzone
          inputRef={fileInputRef}
          onFiles={addFiles}
          label={texts.upload}
          hint={texts.hint}
          typesHint={typesHint}
          describedBy={
            fieldMessageAria({ id: messageId, error, helperText })[
              'aria-describedby'
            ]
          }
          invalid={Boolean(error)}
          accept={accept}
          multiple={multiple}
        />
      )}

      {files.length > 0 && (
        <Stack gap="tight">
          {files.map((entry) => (
            <FileRow
              key={entry.id}
              entry={entry}
              deleteLabel={texts.delete}
              action={renderAction?.(entry)}
              onDelete={() => void handleDelete(entry)}
            />
          ))}
        </Stack>
      )}

      <FieldMessage id={messageId} error={error} helperText={helperText} />
    </Stack>
  );
}

/** One file of the list: icon, name, size, error, progress, actions. */
function FileRow({
  entry,
  deleteLabel,
  action,
  onDelete,
}: {
  entry: FileEntry;
  deleteLabel: string;
  action: ReactNode;
  onDelete: () => void;
}) {
  const { file, uploaded, error, progress, status } = entry;
  const asset = uploaded && 'mimeType' in uploaded ? uploaded : null;
  const [Icon, iconStyle] = FILE_ICONS[
    getFileIcon(asset?.mimeType ?? file.type, file.name)
  ] ?? [FileIcon];

  return (
    <div className="dndev-surface" data-variant="muted" style={ROW_STYLE}>
      <Icon className="dndev-size-md" style={iconStyle} />

      <Stack gap="none" style={ROW_TEXT_STYLE}>
        <Text level="small" style={NAME_STYLE}>
          {file.name}
        </Text>
        <Text level="caption" variant="muted">
          {formatFileSize(asset?.size ?? file.size)}
          {error && <span style={ERROR_STYLE}> · {error}</span>}
        </Text>
        {status === 'uploading' && (
          <Progress value={progress ?? 0} max={100} style={PROGRESS_STYLE} />
        )}
      </Stack>

      <Stack direction="row" gap="tight">
        {action}
        {status === 'uploading' ? (
          <Loader2 className="dndev-size-sm" style={SPINNER_STYLE} />
        ) : (
          <Button
            variant={BUTTON_VARIANT.GHOST}
            onClick={onDelete}
            aria-label={deleteLabel}
          >
            <X className="dndev-size-sm" />
          </Button>
        )}
      </Stack>
    </div>
  );
}
