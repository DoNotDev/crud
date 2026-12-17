'use client';
// packages/features/crud/src/contexts/UploadContext.tsx

/**
 * @fileoverview Upload Context
 * @description Provides formId to upload components via context instead of prop drilling,
 * and the folder an entity form's upload field stores its files in.
 *
 * **Why we need this:**
 * - Enables deferred uploads: Components inside EntityFormRenderer automatically get formId
 * - No prop drilling: Upload components don't need formId passed as prop
 * - Standalone mode: Components outside EntityFormRenderer work without formId (immediate upload)
 * - Easy for consumers: Just use `useUploadContext()` in custom upload components
 * - Entity folder: an entity file is stored at `<collection>/[<tenant>/][<owner>/][<storagePath>/]<file>`
 *   (`uploadFolder` of @donotdev/core: the path the CRUD service's `upload_<bucket>` and the
 *   bucket policies check), every segment known before the row exists, so a create form
 *   uploads like an edit form. The form (`useEntityForm` with this `formId`) registers its
 *   entity, values and caller; the upload fields inside build their folder from it
 *   ({@link useUploadFolder}). Custom forms (`useEntityForm` + `FormFieldRenderer` +
 *   `UploadProvider formId`) get it with no extra prop.
 *
 * **Usage for consumers:**
 * ```tsx
 * function MyCustomUploadComponent() {
 *   const formId = useUploadContext();
 *   // formId is undefined = standalone mode (upload immediately)
 *   // formId is defined = deferred mode (upload on form submit)
 *   // Your component works automatically in both modes!
 * }
 * ```
 *
 * EntityFormRenderer wraps forms with this provider automatically.
 *
 * @version 0.3.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */

import { createContext, useCallback, useContext } from 'react';
import type { ReactNode } from 'react';

import { describeEntity, getScopeValue, uploadFolder } from '@donotdev/core';
import type { AnyEntity } from '@donotdev/core';

import { useFormStore } from '../stores/FormStore';
import type { FormUploadTarget } from '../stores/FormStore';

// Simple string context - no object wrapper, no state needed
const UploadContext = createContext<string | undefined>(undefined);

/** Props for the {@link UploadProvider} component. */
export interface UploadProviderProps {
  /**
   * The form's id: the `formId` of its `useEntityForm` (deferred uploads, and the entity and
   * caller its upload fields store their files under)
   */
  formId: string | undefined;
  children: ReactNode;
}

/**
 * UploadProvider - Provides formId to upload components via context
 * Used by EntityFormRenderer to enable deferred uploads
 */
export function UploadProvider({ formId, children }: UploadProviderProps) {
  return (
    <UploadContext.Provider value={formId}>{children}</UploadContext.Provider>
  );
}

/**
 * useUploadContext - Get formId for upload components
 * Returns undefined if not inside an UploadProvider (standalone usage)
 */
export function useUploadContext(): string | undefined {
  return useContext(UploadContext);
}

/** The entity a form field belongs to and its fields' path prefix: an extension's for `key.field`, else the form's. */
function entityOfField(target: FormUploadTarget, name: string | undefined): { entity: AnyEntity; prefix: string } {
  const dot = name?.indexOf('.') ?? -1;
  if (name !== undefined && dot > 0) {
    const key = name.slice(0, dot);
    const extension = target.extensions[key];
    if (extension) return { entity: extension, prefix: `${key}.` };
  }
  return { entity: target.entity, prefix: '' };
}

/**
 * The row owner's id, the owner folder: the form's value of the entity's first owner field
 * (an admin may set another owner; on edit the stored row's), else the caller (a create, before
 * the database stamps the owner).
 */
function ownerIdOf(target: FormUploadTarget, ownerField: string | undefined, prefix: string): string | null {
  const value = ownerField === undefined ? undefined : target.getValue(`${prefix}${ownerField}`);
  return typeof value === 'string' && value !== '' ? value : target.caller.uid;
}

/**
 * The folder of an upload field's files, read when a file is uploaded: inside an entity form
 * (`UploadProvider formId` of a mounted `useEntityForm`), `<collection>/[<tenant>/][<owner>/][<storagePath>]`
 * of the field's entity (`uploadFolder` of @donotdev/core: the tenant is the entity's scope
 * provider value, the one a create writes; the owner the row owner's id, the form's value of
 * the entity's first owner field, else the caller's uid); elsewhere the field's
 * `storagePath` as given (within the bucket).
 *
 * @param name - The field's form name (`key.field` for a 1:1 extension's field)
 * @param storagePath - The field's sub-folder (`fieldSpecific.storagePath`), if any
 * @returns A function giving the folder to pass to the storage adapter
 *   (`UploadOptions.storagePath`); it throws when the entity's scope folder has no value (no
 *   tenant selected, no owner id), so the upload fails naming why
 *
 * @version 0.1.0
 * @since 0.6.0
 */
export function useUploadFolder(
  name: string | undefined,
  storagePath: string | undefined
): () => string | undefined {
  const formId = useContext(UploadContext);
  return useCallback(() => {
    const target = formId ? useFormStore.getState().uploadTargets[formId] : undefined;
    if (!target) return storagePath;
    const { entity, prefix } = entityOfField(target, name);
    const descriptor = describeEntity(entity);
    const tenantId = entity.scope ? getScopeValue(entity.scope.provider) : null;
    return uploadFolder(descriptor, { ownerId: ownerIdOf(target, descriptor.access.owners[0], prefix), tenantId }, storagePath);
  }, [formId, name, storagePath]);
}
