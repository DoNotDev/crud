/**
 * @fileoverview GDPR Consent Field Component
 * @description Renders a GDPR-compliant consent checkbox with automatic label generation including links to privacy policy and terms.
 * Opens legal documents in Sheet with iframe when links are clicked.
 *
 * @version 0.1.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */

import { useId, useState } from 'react';
import type {
  ChangeEvent,
  ComponentType,
  CSSProperties,
  MouseEvent,
} from 'react';

import {
  Checkbox,
  Label,
  Sheet,
  Text,
  FieldMessage,
  fieldMessageAria,
  Stack,
} from '@donotdev/components';
import { useTranslation } from '@donotdev/core';

import { InlineFieldRow } from './internal/InlineFieldRow';

type LegalDocument = 'privacy' | 'terms';

const LABEL_STYLE: CSSProperties = { cursor: 'pointer' };

const TEXT_STYLE: CSSProperties = { fontSize: 'var(--font-size-input)' };

const LINK_STYLE: CSSProperties = {
  textDecoration: 'underline',
  cursor: 'pointer',
};

const SHEET_STYLE: CSSProperties = {
  width: '100%',
  height: '90%',
  maxHeight: '90dvh',
  display: 'flex',
  flexDirection: 'column',
  overflow: 'hidden',
};

const FRAME_STYLE: CSSProperties = {
  width: '100%',
  height: '100%',
  border: 'none',
  flex: 1,
  minHeight: 0,
};

export interface GdprConsentFieldComponentProps {
  /** Whether the checkbox is checked */
  checked?: boolean;
  /** Change handler for the checkbox */
  onChange?: (event: ChangeEvent<HTMLInputElement>) => void;
  /** Whether the field is required */
  required?: boolean;
  /** Path to privacy policy page (default: '/legal/privacy') */
  privacyPolicyPath?: string;
  /** Path to terms of use page (default: '/legal/terms') */
  termsPath?: string;
  /** Validation error (translated): shown in place of `helperText` (FieldMessage) */
  error?: string;
  /** Helper text under the field while there is no error */
  helperText?: string;
}

/**
 * GDPR Consent Field Component - Renders a consent checkbox with automatic label generation.
 * Opens privacy policy and terms in Sheet with iframe when links are clicked.
 *
 * @version 0.1.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 * @param props - GdprConsentFieldComponentProps
 * @returns JSX.Element
 */
const GdprConsentFieldComponent: ComponentType<
  GdprConsentFieldComponentProps
> = ({
  checked = false,
  onChange,
  required,
  privacyPolicyPath = '/legal/privacy',
  termsPath = '/legal/terms',
  error,
  helperText,
}) => {
  const id = useId();
  const { t } = useTranslation('crud');
  const [openDocument, setOpenDocument] = useState<LegalDocument | null>(null);

  const handleChange = (checked: boolean) => {
    if (onChange) {
      onChange({
        target: { checked },
      } as ChangeEvent<HTMLInputElement>);
    }
  };

  const handleLabelClick = (e: MouseEvent<HTMLLabelElement>) => {
    if ((e.target as HTMLElement).tagName === 'A') {
      return;
    }
    if ((e.target as HTMLElement).closest('[data-type="checkbox"]')) {
      return;
    }
    handleChange(!checked);
  };

  const handleLinkClick = (
    e: MouseEvent<HTMLAnchorElement>,
    type: LegalDocument
  ) => {
    e.preventDefault();
    setOpenDocument(type);
  };

  const consentText = t('gdprConsent.consent');
  const privacyPolicyText = t('gdprConsent.privacyPolicy');
  const termsText = t('gdprConsent.terms');
  const andText = t('gdprConsent.and');
  const legalDocuments = [
    { type: 'privacy', path: privacyPolicyPath, title: privacyPolicyText },
    { type: 'terms', path: termsPath, title: termsText },
  ] as const;

  return (
    <>
      <Stack gap="tight">
        <InlineFieldRow>
          <Checkbox
            checked={checked}
            onCheckedChange={handleChange}
            {...fieldMessageAria({
              id: `${id}-message`,
              error,
              helperText,
            })}
          />
          <Label
            required={required}
            plain
            onClick={handleLabelClick}
            style={LABEL_STYLE}
          >
            <Text level="body" style={TEXT_STYLE}>
              {consentText}{' '}
              <a
                href={privacyPolicyPath}
                onClick={(e) => handleLinkClick(e, 'privacy')}
                style={LINK_STYLE}
              >
                {privacyPolicyText}
              </a>
              {' / '}
              <a
                href={termsPath}
                onClick={(e) => handleLinkClick(e, 'terms')}
                style={LINK_STYLE}
              >
                {termsText}
              </a>{' '}
              {andText}
            </Text>
          </Label>
        </InlineFieldRow>
        <FieldMessage
          id={`${id}-message`}
          error={error}
          helperText={helperText}
        />
      </Stack>
      {legalDocuments.map(({ type, path, title }) => (
        <Sheet
          key={type}
          open={openDocument === type}
          onOpenChange={(open) => setOpenDocument(open ? type : null)}
          side="bottom"
          title={title}
          style={SHEET_STYLE}
        >
          <iframe src={path} style={FRAME_STYLE} title={title} />
        </Sheet>
      ))}
    </>
  );
};

export default GdprConsentFieldComponent;
