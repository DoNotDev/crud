/**
 * @fileoverview TimestampFieldDisplay component
 * @description Displays timestamp values in read-only mode
 *
 * @version 0.1.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */

import type { ComponentType } from 'react';

import { Text } from '@donotdev/components';
import { dateTimeFormat, formatTimeZoneFor, getI18nInstance } from '@donotdev/core';
import type { EntityField } from '@donotdev/core';

export interface TimestampFieldDisplayProps {
  /** Field configuration */
  config: EntityField<'timestamp'>;
  /** Value to display */
  value: string | number;
  /** Translation function */
  t: (key: string, options?: Record<string, unknown>) => string;
  /** Additional CSS classes */
  className?: string;
}

/**
 * TimestampFieldDisplay - Displays timestamp values in read-only mode
 *
 * @version 0.1.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */
export const TimestampFieldDisplay: ComponentType<
  TimestampFieldDisplayProps
> = ({ value, className }) => {
  if (!value) {
    return (
      <Text as="span" variant="muted" className={className}>
        -
      </Text>
    );
  }

  try {
    const date = new Date(value);
    const locale = getI18nInstance()?.language;
    const timeZone = formatTimeZoneFor(value);
    const formattedDate = dateTimeFormat(locale, { timeZone }).format(date);
    const formattedTime = dateTimeFormat(locale, {
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
      timeZone,
    }).format(date);

    return (
      <div className={className}>
        <Text as="span">{formattedDate}</Text>
        <Text as="span" variant="muted" level="small">
          {formattedTime}
        </Text>
      </div>
    );
  } catch {
    return (
      <Text as="span" variant="muted" className={className}>
        -
      </Text>
    );
  }
};

export default TimestampFieldDisplay;
