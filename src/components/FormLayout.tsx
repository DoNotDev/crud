'use client';

/**
 * @fileoverview FormLayout component
 * @description Enhanced form layout with modern UX features
 *
 * @version 0.1.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */

import { useId, useState } from 'react';
import type {
  CSSProperties,
  FormEvent,
  FormEventHandler,
  ReactNode,
} from 'react';
import { FormProvider } from 'react-hook-form';
import type { UseFormReturn, FieldValues } from 'react-hook-form';

import {
  Button,
  BUTTON_VARIANT,
  cn,
  Stack,
  Grid,
} from '@donotdev/components';
import { useTranslation } from '@donotdev/core';

const SURFACE_STYLE: CSSProperties = { padding: 'var(--gap-lg)' };

const TITLE_STYLE: CSSProperties = {
  fontSize: 'var(--font-size-2xl)',
  fontWeight: 600,
  color: 'var(--foreground)',
};

const DESCRIPTION_STYLE: CSSProperties = { color: 'var(--muted-foreground)' };

const ACTIONS_STYLE: CSSProperties = {
  paddingTop: 'var(--gap-md)',
  borderTop: '1px solid var(--border)',
};

const SUBMIT_STYLE: CSSProperties = { minWidth: '120px' };

/** Props for {@link FormLayout}, wraps a form with submit button, loading state, and layout grid. */
export interface FormDnDevLayoutProps<T extends FieldValues> {
  /** The title of the form */
  title: string;
  /** The submit handler for the form */
  onSubmit: FormEventHandler<HTMLFormElement>;
  /** The form fields (children) */
  children: ReactNode;
  /** The methods returned by useForm */
  formMethods: UseFormReturn<T>;
  /** Loading state */
  loading?: boolean;
  /** Submit button text */
  submitText?: string;
  /** Cancel button text */
  cancelText?: string;
  /** Show cancel button */
  showCancel?: boolean;
  /** Cancel handler */
  onCancel?: () => void;
  /** Form layout variant */
  variant?: 'default' | 'card' | 'minimal';
  /** Responsive columns */
  columns?: 1 | 2 | 3 | 4;
  /** Form description */
  description?: string;
}

/**
 * Enhanced FormLayout with modern UX features
 *
 * Features:
 * - Responsive design
 * - Loading states
 * - ARIA compliance
 * - Multiple variants
 *
 * @version 0.1.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 * - Action buttons
 * - Error handling
 */
const FormLayout = <T extends FieldValues>({
  title,
  onSubmit,
  children,
  formMethods,
  loading = false,
  submitText,
  cancelText,
  showCancel = false,
  onCancel,
  variant = 'default',
  columns = 1,
  description,
}: FormDnDevLayoutProps<T>) => {
  const { t } = useTranslation('crud');
  const titleId = useId();
  const [isSubmitting, setIsSubmitting] = useState(false);

  const defaultSubmitText = submitText || t('form.submit');
  const defaultCancelText = cancelText || t('form.cancel');

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    setIsSubmitting(true);
    try {
      await onSubmit(e);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <FormProvider {...formMethods}>
      <form
        onSubmit={handleSubmit}
        className={cn('dndev-mx-auto', variant !== 'minimal' && 'dndev-surface')}
        style={variant !== 'minimal' ? SURFACE_STYLE : undefined}
        role="form"
        aria-labelledby={titleId}
        noValidate
      >
        <Stack gap="large">
          <Stack gap="tight">
            <h2
              id={titleId}
              style={TITLE_STYLE}
            >
              {title}
            </h2>
            {description && (
              <p style={DESCRIPTION_STYLE}>{description}</p>
            )}
          </Stack>

          <Grid cols={columns} className="dndev-w-full dndev-min-w-0">
            {children}
          </Grid>

          <Stack
            direction="row"
            align="center"
            justify="end"
            style={ACTIONS_STYLE}
          >
            {showCancel && (
              <Button
                type="button"
                intent="cancel"
                variant={BUTTON_VARIANT.OUTLINE}
                onClick={onCancel}
                disabled={loading || isSubmitting}
              >
                {defaultCancelText}
              </Button>
            )}
            <Button
              type="submit"
              intent="save"
              loading={loading || isSubmitting}
              loadingText={
                isSubmitting ? t('form.submitting') : t('form.loading')
              }
              style={SUBMIT_STYLE}
            >
              {defaultSubmitText}
            </Button>
          </Stack>
        </Stack>
      </form>
    </FormProvider>
  );
};

export default FormLayout;
