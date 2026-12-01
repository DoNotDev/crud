// packages/features/crud/src/components/__tests__/DisplayFieldRenderer.colon.test.tsx

/**
 * @fileoverview Read-only field label colon
 * @description A read-only form row ends its label with the locale's colon
 * (`crud:form.labelColon`): "SIRET :" in French (no-break space), "SIRET:" in English.
 * Regression (S29c, 2026-12-01): the colon was hardcoded, French rows read "SIRET:".
 *
 * @version 0.1.0
 * @since 0.3.10
 * @author AMBROISE PARK Consulting
 */

import { cleanup, getDefaultNormalizer, render, screen } from '@testing-library/react';
import { createInstance } from 'i18next';
import { afterEach, describe, it, expect, vi } from 'vitest';

import type { EntityField } from '@donotdev/core';

import en from '../../../../../core/i18n/locales/lazy/crud_en.json';
import fr from '../../../../../core/i18n/locales/lazy/crud_fr.json';
import ja from '../../../../../core/i18n/locales/lazy/crud_ja.json';

const state = vi.hoisted(() => ({ language: 'fr' }));

const i18n = createInstance();
await i18n.init({
  lng: 'fr',
  fallbackLng: false,
  interpolation: { escapeValue: false },
  resources: { fr: { crud: fr }, en: { crud: en }, ja: { crud: ja } },
});

vi.mock('@donotdev/core', async (orig) => ({
  ...(await orig<object>()),
  useTranslation: () => ({ t: i18n.getFixedT(state.language, 'crud') }),
}));

import { DisplayFieldRenderer } from '../DisplayFieldRenderer';

const siret: EntityField = { name: 'siret', label: 'SIRET', type: 'text', visibility: 'user' };
const identity = (key: string) => key;

afterEach(cleanup);

describe('DisplayFieldRenderer label colon', () => {
  it.each([
    ['fr', 'SIRET :'],
    ['en', 'SIRET:'],
    ['ja', 'SIRET：'],
  ])('ends the label with the %s colon', (language, label) => {
    state.language = language;
    render(<DisplayFieldRenderer name="siret" config={siret} value="94418616200011" t={identity} />);
    // Kept as written: the default normalizer turns the no-break space into a space.
    const asWritten = getDefaultNormalizer({ collapseWhitespace: false, trim: false });
    expect(screen.getByText(label, { normalizer: asWritten })).toBeTruthy();
    expect(screen.getByText('94418616200011')).toBeTruthy();
  });
});
