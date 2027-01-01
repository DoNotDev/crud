'use client';

/**
 * @fileoverview Text Area Component
 * @description Enhanced textarea component with ARIA, auto-resize, and modern UX. Form field component for textarea inputs in CRUD forms.
 *
 * @version 0.1.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */

import { useEffect, useId, useImperativeHandle, useRef } from 'react';
import type { ChangeEvent, ComponentProps, ComponentType } from 'react';

import {
  Textarea,
  FloatingLabel,
  Spinner,
  cn,
  Stack,
  FieldMessage,
  fieldMessageAria,
} from '@donotdev/components';
import { useTranslation } from '@donotdev/core';

import { CharCount } from './internal/CharCount';

const SPINNER_STYLE = {
  insetInlineEnd: 'var(--gap-md)',
  top: 'var(--gap-md)',
} as const;

const AUTO_RESIZE_STYLE = { resize: 'none' } as const;

export interface TextAreaComponentProps extends Omit<
  ComponentProps<typeof Textarea>,
  'value' | 'onChange'
> {
  /** Field label */
  label: string;
  /** Help text (entity field `hint`): an (i) after the label shows it */
  info?: string;
  /** Current value */
  value?: string;
  /** Change handler */
  onChange: (event: ChangeEvent<HTMLTextAreaElement>) => void;
  /** Validation error (translated): shown in place of `helperText` (FieldMessage) */
  error?: string;
  /** Helper text under the field while there is no error */
  helperText?: string;
  /** Number of rows (default: 3) */
  rows?: number;
  /** Loading state */
  loading?: boolean;
  /** Maximum character count */
  maxLength?: number;
  /** Show character count */
  showCharCount?: boolean;
  /** Auto-resize based on content */
  autoResize?: boolean;
  /** Required field indicator */
  required?: boolean;
  /** Disabled state */
  disabled?: boolean;
}

/**
 * Enhanced TextAreaComponent with modern UX features
 *
 * @version 0.1.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 *
 * Features:
 * - Full ARIA compliance
 * - Auto-resize functionality
 * - Loading states with spinner
 * - Character counting
 * - Error handling
 * - Required field indicators
 * - Responsive design
 *
 * @param props - TextAreaComponentProps
 * @returns JSX.Element
 */
const TextAreaComponent: ComponentType<TextAreaComponentProps> = ({
  label,
  info,
  value = '',
  onChange,
  error,
  helperText,
  rows = 3,
  loading = false,
  maxLength,
  showCharCount = false,
  autoResize = false,
  required = false,
  disabled = false,
  className,
  ref,
  ...props
}) => {
  const id = useId();
  const { t } = useTranslation('crud');
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  // why: the textarea is mounted before the handle is read; RHF focuses it through this ref
  useImperativeHandle(
    ref,
    () => textareaRef.current as HTMLTextAreaElement,
    []
  );

  const hasError = !!error;

  useEffect(() => {
    if (autoResize && textareaRef.current) {
      const textarea = textareaRef.current;
      textarea.style.height = 'auto';
      textarea.style.height = `${textarea.scrollHeight}px`;
    }
  }, [value, autoResize]);

  return (
    <Stack gap="tight">
      <FloatingLabel
        htmlFor={id}
        label={label}
        info={info}
        disabled={disabled || loading}
        required={required}
      >
        <div className="dndev-relative">
          <Textarea
            ref={textareaRef}
            id={id}
            value={value}
            onChange={onChange}
            disabled={disabled || loading}
            maxLength={maxLength}
            rows={autoResize ? 1 : rows}
            bare
            {...fieldMessageAria({
              id: `${id}-message`,
              error,
              helperText,
              describedBy:
                showCharCount && maxLength ? `${id}-count` : undefined,
            })}
            className={cn(
              'dndev-w-full',
              autoResize && 'dndev-overflow-hidden',
              className
            )}
            data-variant={hasError ? 'destructive' : undefined}
            style={autoResize ? AUTO_RESIZE_STYLE : undefined}
            {...props}
          />

          {loading && (
            <div className="dndev-absolute" style={SPINNER_STYLE}>
              <Spinner aria-label={t('messages.loading')} />
            </div>
          )}
        </div>
      </FloatingLabel>

      {showCharCount && maxLength && (
        <CharCount id={`${id}-count`} count={value.length} max={maxLength} />
      )}

      <FieldMessage
        id={`${id}-message`}
        error={error}
        helperText={helperText}
      />
    </Stack>
  );
};

export default TextAreaComponent;
