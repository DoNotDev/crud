/**
 * @fileoverview LinkFieldDisplay component
 * @description Displays URL/email/tel values as clickable links
 *
 * @version 0.1.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */

import type { ComponentType } from 'react';

import { Text } from '@donotdev/components';
import type { EntityField } from '@donotdev/core';
import { sanitizeHref } from '@donotdev/core';

export interface LinkFieldDisplayProps {
  /** Field configuration */
  config: EntityField<'url' | 'email' | 'tel'>;
  /** Value to display */
  value: string;
  /** Translation function */
  t: (key: string, options?: Record<string, unknown>) => string;
  /** Additional CSS classes */
  className?: string;
}

/**
 * LinkFieldDisplay - Displays URL/email/tel values as clickable links
 *
 * @version 0.1.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */
export const LinkFieldDisplay: ComponentType<LinkFieldDisplayProps> = ({
  config,
  value,
  t,
  className,
}) => {
  if (!value) {
    return (
      <Text as="span" variant="muted" className={className}>
        -
      </Text>
    );
  }

  const safeUrl = config.type === 'url' ? sanitizeHref(value) : value;
  if (!safeUrl) {
    return (
      <Text as="span" className={className}>
        {value}
      </Text>
    );
  }

  const getLinkProps = () => {
    switch (config.type) {
      case 'email':
        return {
          href: `mailto:${value}`,
          'aria-label': t('common.sendEmailTo', { email: value }),
        };
      case 'tel':
        return {
          href: `tel:${value}`,
          'aria-label': t('common.callNumber', { number: value }),
        };
      case 'url':
      default:
        return {
          href: safeUrl,
          target: '_blank',
          rel: 'noopener noreferrer',
          'aria-label': t('common.openLink'),
        };
    }
  };

  const linkProps = getLinkProps();

  return (
    <a
      {...linkProps}
      className={className || ''}
      style={{ color: 'var(--primary)', textDecoration: 'none' }}
      onMouseEnter={(e) => (e.currentTarget.style.textDecoration = 'underline')}
      onMouseLeave={(e) => (e.currentTarget.style.textDecoration = 'none')}
    >
      {value}
    </a>
  );
};

export default LinkFieldDisplay;
