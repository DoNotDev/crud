'use client';
// packages/features/crud/src/components/controlled/select/ControlledReferenceField.tsx

import { useMemo } from 'react';
import type { ReactElement } from 'react';
import { Controller } from 'react-hook-form';

import { fromInputValue } from '../../../forms/utils';
import { useCrudList } from '../../../useCrudList';
import { buildReferenceLabel } from '../../../utils/referenceLabel';
import { resolveReferenceEntity } from '../../../utils/referenceEntity';
import ReferenceFieldComponent from '../../form/fields/ReferenceFieldComponent';
import { fieldInfo, fieldSpecificOf } from '../fieldOptions';
import { convertValidationRules, type ControlledFieldProps } from '../types';

/**
 * ControlledReferenceField — Controlled component for `type: 'reference'` fields.
 *
 * Reads `validation.reference` to determine the collection, auto-fetches items
 * via `useCrudList`, and renders the existing `ReferenceFieldComponent` (Combobox).
 */
export function ControlledReferenceField(
  props: ControlledFieldProps
): ReactElement {
  const { control, fieldConfig, t, placeholder, required } = props;

  const { name, label, validation, options: fieldOptions = {} } = fieldConfig;

  const collectionName = validation?.reference;

  const fieldSpecific = fieldSpecificOf<'reference'>(fieldConfig);

  // Fetch referenced collection with its entity (registered by defineEntity)
  const referencedEntity = collectionName
    ? resolveReferenceEntity(collectionName, name)
    : undefined;
  const { items, loading } = useCrudList<{ id: string }>(
    referencedEntity ? referencedEntity.collection : '__disabled__',
    { enabled: !!referencedEntity, entity: referencedEntity }
  );

  // Build combobox options
  const referenceOptions = useMemo(() => {
    return items.map((item) => ({
      id: item.id,
      label: buildReferenceLabel(
        item,
        fieldSpecific?.labelFields,
        fieldSpecific?.displayField
      ),
    }));
  }, [items, fieldSpecific?.labelFields, fieldSpecific?.displayField]);

  return (
    <Controller
      name={name}
      control={control}
      rules={validation ? convertValidationRules(validation) : undefined}
      render={({ field, fieldState }) => (
        <ReferenceFieldComponent
          label={t(label)}
          info={fieldInfo(fieldConfig, t)}
          value={field.value ?? ''}
          onChange={(value) => field.onChange(fromInputValue(value))}
          onBlur={field.onBlur}
          options={referenceOptions}
          isLoading={loading}
          error={fieldState.error?.message}
          required={required}
          placeholder={placeholder || fieldOptions.placeholder}
        />
      )}
    />
  );
}
