'use client';

/**
 * @fileoverview Document Field Component
 * @description Upload field for documents (PDF, Word, Excel, etc.) with storage and PDF preview.
 *
 * @version 0.5.3
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */

import { Eye } from 'lucide-react';
import { useState } from 'react';
import type { Ref } from 'react';

import {
  Button,
  BUTTON_VARIANT,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@donotdev/components';
import {
  handleError,
  UPLOAD_MAX_SIZE_DEFAULTS,
  useTranslation,
} from '@donotdev/core';

import { FileUploadField } from './internal/FileUploadField';
import type { UploadFieldProps } from './internal/FileUploadField';
import type { FileEntry } from '../../../stores/UploadStore';
import {
  getDocumentAcceptString,
  resolveFileUrl,
} from '../../../utils/fileStorage';
import type { FileAsset } from '../../../utils/fileStorage';

/**
 * Props of {@link DocumentFieldComponent}: 25MB at most by default. `accept` replaces the
 * default document types (PDF, Word, Excel, PowerPoint, text, Markdown, HTML, CSV) for the
 * picker and the validation; previews of private files open a short-lived signed URL.
 */
export interface DocumentFieldComponentProps extends UploadFieldProps {
  /** Enable PDF preview */
  enablePreview?: boolean;
}

/** Ref of {@link DocumentFieldComponent} */
export interface DocumentFieldComponentRef {
  /** Resolves at once: files upload with the form's submit, or when picked outside a form */
  upload: () => Promise<void>;
  /** Get current documents */
  getDocuments: () => FileEntry[];
}

const documentHandle = (files: FileEntry[]): DocumentFieldComponentRef => ({
  upload: async () => {},
  getDocuments: () => files,
});

const PREVIEW_DIALOG_STYLE = {
  maxWidth: '90vw',
  maxHeight: '90vh',
  width: '900px',
  height: '80vh',
} as const;
const PREVIEW_FRAME_STYLE = {
  width: '100%',
  height: '100%',
  border: 'none',
  borderRadius: 'var(--radius-md)',
} as const;

/**
 * Document upload with storage: restricted to document types (or `accept`), PDF preview,
 * deferred to the form's submit.
 */
export default function DocumentFieldComponent({
  name = 'document',
  maxSize = UPLOAD_MAX_SIZE_DEFAULTS.document,
  accept,
  enablePreview = true,
  ref,
  ...props
}: DocumentFieldComponentProps & { ref?: Ref<DocumentFieldComponentRef> }) {
  const { t } = useTranslation('crud');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const handlePreview = async (asset: FileAsset) => {
    try {
      setPreviewUrl(await resolveFileUrl(asset, props.bucket));
    } catch (err) {
      handleError(err, {
        userMessage: t('file.open.failed'),
        severity: 'error',
        showNotification: true,
      });
    }
  };

  return (
    <>
      <FileUploadField
        {...props}
        ref={ref}
        handle={documentHandle}
        name={name}
        maxSize={maxSize}
        accept={accept ?? getDocumentAcceptString()}
        typesHint={
          accept === undefined
            ? 'PDF, Word, Excel, PowerPoint, TXT, Markdown, HTML, CSV'
            : undefined
        }
        texts={{
          upload: t('document.upload.ariaLabel'),
          hint: t('document.upload.hint'),
          delete: t('document.delete.ariaLabel'),
          deleteFailed: t('document.delete.failed'),
        }}
        renderAction={({ uploaded }) =>
          enablePreview &&
          uploaded &&
          'mimeType' in uploaded &&
          uploaded.mimeType === 'application/pdf' && (
            <Button
              variant={BUTTON_VARIANT.GHOST}
              onClick={() => void handlePreview(uploaded)}
              aria-label={t('document.preview.ariaLabel')}
            >
              <Eye className="dndev-size-sm" />
            </Button>
          )
        }
      />

      {previewUrl && (
        <Dialog open onOpenChange={() => setPreviewUrl(null)}>
          <DialogContent style={PREVIEW_DIALOG_STYLE}>
            <DialogHeader>
              <DialogTitle>{t('document.preview.title')}</DialogTitle>
            </DialogHeader>
            <iframe
              src={previewUrl}
              sandbox="allow-same-origin"
              style={PREVIEW_FRAME_STYLE}
              title={t('document.preview.title')}
            />
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
