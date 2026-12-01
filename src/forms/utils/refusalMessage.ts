// packages/features/crud/src/forms/utils/refusalMessage.ts

/**
 * @fileoverview Message of a write the backend refused
 * @description One rule for refused cells (`useChildRows`) and the form's message
 * (`useEntityForm`): the backend's i18n key, else the app rule's code in the app's errors
 * namespace, else the generic failure. Never the backend's raw text.
 *
 * @version 0.1.0
 * @since 0.3.10
 * @author AMBROISE PARK Consulting
 */

/** What a refusal carries (`BulkFailure`, refused cells). */
export interface Refusal {
  /** i18n key of the client message (a generated CHECK violation). */
  i18nKey?: string;
  /** Code of an app rule the database refused the write with (`publish_blocked`). */
  reason?: string;
}

/** A translation function (`useTranslation().t`). */
type Translate = (key: string, options?: Record<string, unknown>) => string;

/**
 * Translated message of a refused write: `t(i18nKey, options)` when the backend gave a key;
 * else `t('<errorsNamespace>:<reason>')` for an app rule when the app names its errors
 * namespace (`AppConfig.crud.errorsNamespace`) and has that key; else `crud:form.saveFailed`.
 *
 * @param t - Translation function (its hook loads `crud` and the errors namespace)
 * @param refusal - The refusal (`undefined`: the generic failure)
 * @param errorsNamespace - The app's errors namespace, if any
 * @param options - Interpolation of the backend's key (`field`: the field label)
 * @returns The message
 *
 * @example
 * ```typescript
 * refusalMessage(t, { reason: 'publish_blocked' }, 'adminErrors'); // t('adminErrors:publish_blocked')
 * ```
 *
 * @version 0.1.0
 * @since 0.3.10
 * @author AMBROISE PARK Consulting
 */
export function refusalMessage(
  t: Translate,
  refusal: Refusal | undefined,
  errorsNamespace: string | undefined,
  options?: Record<string, unknown>
): string {
  const generic = t('crud:form.saveFailed');
  if (refusal?.i18nKey) return t(refusal.i18nKey, options);
  if (refusal?.reason && errorsNamespace) {
    return t(`${errorsNamespace}:${refusal.reason}`, { defaultValue: generic });
  }
  return generic;
}
