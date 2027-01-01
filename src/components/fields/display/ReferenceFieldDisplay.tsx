/**
 * @fileoverview ReferenceFieldDisplay component
 * @description Displays reference values as badges
 *
 * @version 0.1.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */

import type { ComponentType } from 'react';

import { Badge, BADGE_VARIANT, Text } from '@donotdev/components';
import type { EntityField } from '@donotdev/core';

export interface ReferenceFieldDisplayProps {
  /** Field configuration */
  config: EntityField<'reference'>;
  /** Value to display */
  value: unknown;
  /** Translation function */
  t: (key: string, options?: Record<string, unknown>) => string;
  /** Additional CSS classes */
  className?: string;
}

/**
 * ReferenceFieldDisplay - Displays reference values as badges
 *
 * @version 0.1.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */
export const ReferenceFieldDisplay: ComponentType<
  ReferenceFieldDisplayProps
> = ({ value, className }) => {
  if (!value) {
    return (
      <Text as="span" variant="muted" className={className}>
        -
      </Text>
    );
  }

  const reference: { displayName?: unknown; name?: unknown; id?: unknown } =
    typeof value === 'object' ? value : {};
  const displayValue =
    reference.displayName || reference.name || reference.id || value;

  return (
    <Badge variant={BADGE_VARIANT.OUTLINE} className={className}>
      {String(displayValue)}
    </Badge>
  );
};

export default ReferenceFieldDisplay;
