'use client';

/**
 * @fileoverview File Field Component
 * @description Upload field for any type of file, with storage.
 *
 * @version 0.5.3
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */

import type { Ref } from 'react';

import { UPLOAD_MAX_SIZE_DEFAULTS, useTranslation } from '@donotdev/core';

import { FileUploadField } from './internal/FileUploadField';
import type { UploadFieldProps } from './internal/FileUploadField';
import type { FileEntry } from '../../../stores/UploadStore';

/** Props of {@link FileFieldComponent}: every type is accepted by default, 50MB at most. */
export type FileFieldComponentProps = UploadFieldProps;

/** Ref of {@link FileFieldComponent} */
export interface FileFieldComponentRef {
  /** Resolves at once: files upload with the form's submit, or when picked outside a form */
  upload: () => Promise<void>;
  /** Get current files */
  getFiles: () => FileEntry[];
}

const fileHandle = (files: FileEntry[]): FileFieldComponentRef => ({
  upload: async () => {},
  getFiles: () => files,
});

/**
 * File upload with storage: deferred to the form's submit, progress, several files, drag and drop.
 */
export default function FileFieldComponent({
  name = 'file',
  maxSize = UPLOAD_MAX_SIZE_DEFAULTS.file,
  ref,
  ...props
}: FileFieldComponentProps & { ref?: Ref<FileFieldComponentRef> }) {
  const { t } = useTranslation('crud');
  return (
    <FileUploadField
      {...props}
      ref={ref}
      handle={fileHandle}
      name={name}
      maxSize={maxSize}
      texts={{
        upload: t(
          props.multiple
            ? 'file.upload.ariaLabelMultiple'
            : 'file.upload.ariaLabelSingle'
        ),
        hint: t(
          props.multiple
            ? 'file.upload.dragDropMultiple'
            : 'file.upload.dragDropSingle'
        ),
        delete: t('file.delete.ariaLabel'),
        deleteFailed: t('file.delete.failed'),
      }}
    />
  );
}
