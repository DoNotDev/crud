/**
 * @fileoverview RadioFieldDisplay component
 * @description Displays radio values as badges
 *
 * @version 0.1.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */

import type { ComponentType } from 'react';

import { Badge, BADGE_VARIANT, Text } from '@donotdev/components';
import type { EntityField } from '@donotdev/core';

export interface RadioFieldDisplayProps {
  /** Field configuration */
  config: EntityField<'radio'>;
  /** Value to display */
  value: string;
  /** Translation function */
  t: (key: string, options?: Record<string, unknown>) => string;
  /** Additional CSS classes */
  className?: string;
}

/**
 * RadioFieldDisplay - Displays radio values as badges
 *
 * @version 0.1.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */
export const RadioFieldDisplay: ComponentType<RadioFieldDisplayProps> = ({
  value,
  className,
}) => {
  if (!value) {
    return (
      <Text as="span" variant="muted" className={className}>
        -
      </Text>
    );
  }

  return (
    <Badge variant={BADGE_VARIANT.OUTLINE} className={className}>
      {value}
    </Badge>
  );
};

export default RadioFieldDisplay;
