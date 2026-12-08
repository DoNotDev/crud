'use client';
// packages/features/crud/src/components/fields/display/PrivateFileLink.tsx

/**
 * @fileoverview PrivateFileLink component
 * @description Opens a private file (field `fieldSpecific.private`) through a
 * short-lived signed URL requested on click: no permanent URL is ever rendered.
 *
 * @version 0.1.0
 * @since 0.3.9
 * @author AMBROISE PARK Consulting
 */

import type { CSSProperties, MouseEvent, ReactNode } from 'react';

import { handleError, useTranslation } from '@donotdev/core';
import type { PrivateFileAsset } from '@donotdev/core';

import { resolveFileUrl } from '../../../utils/fileStorage';

/** Link look of the button (same as the public file links of the display formatters) */
const BUTTON_RESET: CSSProperties = {
  background: 'none',
  border: 'none',
  padding: 0,
  font: 'inherit',
  cursor: 'pointer',
  textAlign: 'start',
  color: 'var(--primary)',
  textDecoration: 'none',
};

const LAYOUT_STYLES: Record<'list' | 'inline', CSSProperties> = {
  list: {
    ...BUTTON_RESET,
    display: 'flex',
    alignItems: 'center',
    fontSize: 'var(--font-size-sm)',
  },
  inline: BUTTON_RESET,
};

export interface PrivateFileLinkProps {
  /** Private file value */
  asset: PrivateFileAsset;
  /** Bucket of the field (`fieldSpecific.bucket`); omit for the adapter's default private bucket */
  bucket?: string;
  /** `list`: one line of a multi-file value; `inline`: single file value */
  layout: 'list' | 'inline';
  /** Link content (file name, size) */
  children: ReactNode;
}

/**
 * Opens a private file in a new tab. The tab opens synchronously on click (not blocked
 * as a popup), then navigates to the signed URL once the backend has issued it; a
 * refused or failed signature closes the tab and notifies the user.
 *
 * @version 0.1.0
 * @since 0.3.9
 * @author AMBROISE PARK Consulting
 */
export function PrivateFileLink({
  asset,
  bucket,
  layout,
  children,
}: PrivateFileLinkProps) {
  const { t } = useTranslation('crud');

  async function open(event: MouseEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.stopPropagation();
    const tab = window.open('', '_blank');
    if (!tab) {
      handleError(new Error('The browser blocked the new tab'), {
        userMessage: t('file.open.failed'),
        severity: 'warning',
        showNotification: true,
      });
      return;
    }
    tab.opener = null;
    try {
      tab.location.href = await resolveFileUrl(asset, bucket);
    } catch (error) {
      tab.close();
      handleError(error, {
        userMessage: t('file.open.failed'),
        severity: 'error',
        showNotification: true,
        context: { path: asset.path },
      });
    }
  }

  return (
    <button
      type="button"
      style={LAYOUT_STYLES[layout]}
      onClick={(event) => void open(event)}
    >
      {children}
    </button>
  );
}
