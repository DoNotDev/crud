'use client';

/**
 * @fileoverview Dropzone shared by the image, file and document fields
 * @description Click, keyboard or drop to pick files. It only hands them over: checks and
 * upload are in `useFileUpload`.
 *
 * @version 0.5.3
 * @since 0.5.3
 * @author AMBROISE PARK Consulting
 */

import { Upload } from 'lucide-react';
import { useState } from 'react';
import type { CSSProperties, RefObject } from 'react';

import { Stack, Text } from '@donotdev/components';

/** Props of {@link UploadDropzone} */
export interface UploadDropzoneProps {
  /** The hidden file input, for the field's own `focus` */
  inputRef: RefObject<HTMLInputElement | null>;
  onFiles: (files: File[]) => void;
  /** Accessible name (translated) */
  label: string;
  /** Line under the icon (translated) */
  hint: string;
  /** Second line, naming the accepted types */
  typesHint?: string;
  /** Id of the field's message, when it shows one */
  describedBy?: string;
  /** The field has an error */
  invalid?: boolean;
  /** HTML `accept` of the picker */
  accept?: string;
  multiple?: boolean;
  /** Camera capture mode of the picker */
  capture?: 'environment' | 'user';
}

const ZONE_STYLE: CSSProperties = {
  border: 'var(--border-width) dashed',
  borderColor: 'var(--border)',
  borderRadius: 'var(--radius-surface)',
  padding: 'var(--gap-lg)',
  backgroundColor: 'var(--surface)',
  transition: 'border-color var(--dur-fast), background-color var(--dur-fast)',
  cursor: 'pointer',
  outline: 'none',
};
const ZONE_INVALID_STYLE: CSSProperties = {
  ...ZONE_STYLE,
  borderColor: 'var(--destructive)',
};
const ZONE_ACTIVE_STYLE: CSSProperties = {
  ...ZONE_STYLE,
  borderColor: 'var(--primary)',
  backgroundColor: 'color-mix(in oklab, var(--primary) 5%, transparent)',
};
const HIDDEN_STYLE: CSSProperties = { display: 'none' };
const ICON_STYLE: CSSProperties = { color: 'var(--muted-foreground)' };

/** Drop area of an upload field, with its hidden file input. */
export function UploadDropzone({
  inputRef,
  onFiles,
  label,
  hint,
  typesHint,
  describedBy,
  invalid = false,
  accept,
  multiple,
  capture,
}: UploadDropzoneProps) {
  const [active, setActive] = useState(false);

  return (
    <div
      role="button"
      tabIndex={0}
      aria-describedby={describedBy}
      aria-label={label}
      className="dndev-surface"
      data-variant={invalid ? 'destructive' : 'default'}
      style={
        active ? ZONE_ACTIVE_STYLE : invalid ? ZONE_INVALID_STYLE : ZONE_STYLE
      }
      onDragOver={(e) => {
        e.preventDefault();
        setActive(true);
      }}
      onDragLeave={() => setActive(false)}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setActive(false);
        onFiles(Array.from(e.dataTransfer.files));
      }}
      onClick={() => inputRef.current?.click()}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          inputRef.current?.click();
        }
      }}
    >
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        capture={capture}
        multiple={multiple}
        style={HIDDEN_STYLE}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => {
          onFiles(Array.from(e.target.files ?? []));
          e.target.value = '';
        }}
      />
      <Stack align="center" justify="center">
        <Upload className="dndev-size-lg" style={ICON_STYLE} />
        <Text as="p" variant="muted" level="small" textAlign="center">
          {hint}
        </Text>
        {typesHint && (
          <Text as="p" variant="muted" level="caption" textAlign="center">
            {typesHint}
          </Text>
        )}
      </Stack>
    </div>
  );
}
