// packages/features/crud/src/forms/utils/__tests__/refusalMessage.test.ts

import { describe, expect, it } from 'vitest';

import { refusalMessage } from '../refusalMessage';

// A catalogue with one app error; a missing key returns its defaultValue, else the key (i18next).
const KEYS: Record<string, string> = {
  'crud:form.saveFailed': 'Save failed',
  'crud:checks.min': '{{field}} too small',
  'shopErrors:publish_blocked': 'Cannot publish',
};
const t = (key: string, options?: Record<string, unknown>) => {
  const text = KEYS[key];
  if (text === undefined) return typeof options?.defaultValue === 'string' ? options.defaultValue : key;
  return text.replace('{{field}}', String(options?.field ?? ''));
};

describe('refusalMessage', () => {
  it('uses the backend i18n key first, with its interpolation', () => {
    expect(refusalMessage(t, { i18nKey: 'crud:checks.min', reason: 'publish_blocked' }, 'shopErrors', { field: 'Weight' })).toBe('Weight too small');
  });

  it('translates an app rule code from the app errors namespace', () => {
    expect(refusalMessage(t, { reason: 'publish_blocked' }, 'shopErrors')).toBe('Cannot publish');
  });

  it('falls back to the generic failure: no namespace, unknown code, nothing given', () => {
    expect(refusalMessage(t, { reason: 'publish_blocked' }, undefined)).toBe('Save failed');
    expect(refusalMessage(t, { reason: 'unknown_rule' }, 'shopErrors')).toBe('Save failed');
    expect(refusalMessage(t, {}, 'shopErrors')).toBe('Save failed');
    expect(refusalMessage(t, undefined, 'shopErrors')).toBe('Save failed');
  });
});
