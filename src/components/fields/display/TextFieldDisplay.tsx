/**
 * @fileoverview TextFieldDisplay component
 * @description Enhanced text field display with modern UX features
 *
 * @version 0.1.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */

import { Mail, Calendar, Clock } from 'lucide-react';
import type { ComponentType } from 'react';

import {
  Skeleton,
  Badge,
  BADGE_VARIANT,
  Text,
  cn,
  CopyToClipboard,
  Stack,
} from '@donotdev/components';
import type { EntityField } from '@donotdev/core';
import { dateTimeFormat, formatFieldText, getI18nInstance } from '@donotdev/core';

import { translateFieldLabel } from '../../../forms/utils';

export interface TextFieldDisplayProps {
  /** Field configuration */
  config: EntityField<'text' | 'email' | 'month' | 'week' | 'time'>;
  /** Value to display */
  value: string;
  /** Translation function */
  t: (key: string, options?: Record<string, unknown>) => string;
  /** Additional CSS classes */
  className?: string;
  /** Whether the field is loading */
  loading?: boolean;
  /** Show copy button */
  showCopy?: boolean;
  /** Show as badge */
  asBadge?: boolean;
  /** Truncate long text */
  truncate?: boolean;
  /** Maximum length before truncation */
  maxLength?: number;
  /** Show field label */
  showLabel?: boolean;
}

const EMAIL_LINK_STYLE = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 'var(--gap-sm)',
} as const;

/**
 * Enhanced TextFieldDisplay with modern UX features
 *
 * Features:
 * - Smart formatting based on field type
 * - Copy to clipboard functionality
 * - Truncation with tooltips
 * - Badge display option
 * - Loading states
 * - Responsive design
 *
 * @version 0.1.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */
export const TextFieldDisplay: ComponentType<TextFieldDisplayProps> = ({
  config,
  value,
  t,
  className,
  loading = false,
  showCopy = false,
  asBadge = false,
  truncate = false,
  maxLength = 50,
  showLabel = false,
}) => {
  const getFieldIcon = () => {
    switch (config.type) {
      case 'email':
        return <Mail />;
      case 'month':
      case 'week':
        return <Calendar />;
      case 'time':
        return <Clock />;
      default:
        return null;
    }
  };

  const getTruncatedValue = (val: string) => {
    if (!truncate || val.length <= maxLength) return val;
    return `${val.substring(0, maxLength)}...`;
  };

  if (loading) {
    return (
      <Stack gap="tight">
        {showLabel && <Skeleton style={{ height: '1rem', width: '6rem' }} />}
        <Skeleton className="dndev-w-full" style={{ height: '1.5rem' }} />
      </Stack>
    );
  }

  if (!value) {
    return (
      <Stack gap="tight">
        {showLabel && (
          <Text as="span" variant="muted">
            {translateFieldLabel(config.name, config, t)}
          </Text>
        )}
        <Text
          as="span"
          variant="muted"
          className={cn(className)}
          style={{ fontStyle: 'italic' }}
        >
          {t('common.noValue', { defaultValue: 'No value' })}
        </Text>
      </Stack>
    );
  }

  const locale = getI18nInstance()?.language;
  const text =
    config.type === 'month'
      ? dateTimeFormat(locale, {
          year: 'numeric',
          month: 'long',
          timeZone: 'UTC',
        }).format(new Date(value))
      : (formatFieldText(value, config, t, { locale }) ?? '');
  const truncatedValue = getTruncatedValue(text);

  if (asBadge) {
    return (
      <Stack direction="row" align="center" gap="tight">
        {getFieldIcon()}
        <Badge variant={BADGE_VARIANT.SECONDARY} className={className}>
          {truncatedValue}
        </Badge>
        {showCopy && (
          <CopyToClipboard
            text={value}
            tooltipText={t('copyToClipboard') || 'Copy to clipboard'}
            copiedTooltipText={t('copied') || 'Copied!'}
            ariaLabel={t('copyToClipboard') || 'Copy to clipboard'}
          />
        )}
      </Stack>
    );
  }

  return (
    <Stack gap="tight">
      {showLabel && (
        <Text as="span" variant="muted">
          {translateFieldLabel(config.name, config, t)}
        </Text>
      )}
      <Stack direction="row" align="center" gap="tight">
        <div
          className={cn('dndev-flex-1', className)}
          title={truncate && text.length > maxLength ? text : undefined}
        >
          {config.type === 'email' ? (
            <a href={`mailto:${value}`} style={EMAIL_LINK_STYLE}>
              {getFieldIcon()}
              {truncatedValue}
            </a>
          ) : (
            <Text as="span">{truncatedValue}</Text>
          )}
        </div>
        {showCopy && (
          <CopyToClipboard
            text={value}
            tooltipText={t('copyToClipboard') || 'Copy to clipboard'}
            copiedTooltipText={t('copied') || 'Copied!'}
            ariaLabel={t('copyToClipboard') || 'Copy to clipboard'}
          />
        )}
      </Stack>
    </Stack>
  );
};

export default TextFieldDisplay;
