'use client';

import { useMemo } from 'react';
import type { ReactElement } from 'react';
import { Controller, useWatch } from 'react-hook-form';

import { fromInputValue } from '../../../forms/utils';
import { useCrudDoc } from '../../../useCrudDoc';
import { useCrudList } from '../../../useCrudList';
import {
  REFERENCE_LIST_OPTIONS,
  resolveReferenceEntity,
} from '../../../utils/referenceEntity';
import { buildReferenceLabel } from '../../../utils/referenceLabel';
import ReferenceFieldComponent from '../../form/fields/ReferenceFieldComponent';
import { fieldInfo, fieldSpecificOf } from '../fieldOptions';
import { convertValidationRules, type ControlledFieldProps } from '../types';

/**
 * ControlledReferenceField — Controlled component for `type: 'reference'` fields.
 *
 * Reads `validation.reference` to determine the collection, auto-fetches items
 * via `useCrudList`, and renders the existing `ReferenceFieldComponent` (Combobox). The
 * choices are what one read holds; a stored reference outside them is read on its own.
 */
export function ControlledReferenceField(
  props: ControlledFieldProps
): ReactElement {
  const { control, fieldConfig, t, placeholder, required } = props;

  const { name, label, validation, options: fieldOptions = {} } = fieldConfig;

  const collectionName = validation?.reference;

  const fieldSpecific = fieldSpecificOf<'reference'>(fieldConfig);

  const referencedEntity = collectionName
    ? resolveReferenceEntity(collectionName, name)
    : undefined;
  const { items, loading } = useCrudList<{ id: string }>(
    referencedEntity ? referencedEntity.collection : '__disabled__',
    {
      ...REFERENCE_LIST_OPTIONS,
      enabled: !!referencedEntity,
      entity: referencedEntity,
    }
  );

  const value: unknown = useWatch({ control, name });
  const unlisted =
    !loading &&
    typeof value === 'string' &&
    value !== '' &&
    !items.some((item) => item.id === value)
      ? value
      : null;
  const { data: stored, loading: storedLoading } = useCrudDoc<{ id: string }>(
    referencedEntity ? referencedEntity.collection : '__disabled__',
    referencedEntity ? unlisted : null,
    { enabled: !!referencedEntity, entity: referencedEntity }
  );

  const referenceOptions = useMemo(() => {
    const labelOf = (item: { id: string }) =>
      buildReferenceLabel(
        item,
        fieldSpecific?.labelFields,
        fieldSpecific?.displayField
      );
    const options = items.map((item) => ({
      id: item.id,
      label: labelOf(item),
    }));
    if (unlisted && !storedLoading) {
      // why: a deleted or unreadable record still shows its id
      options.push({
        id: unlisted,
        label: stored ? labelOf({ ...stored, id: unlisted }) : unlisted,
      });
    }
    return options;
  }, [
    items,
    unlisted,
    stored,
    storedLoading,
    fieldSpecific?.labelFields,
    fieldSpecific?.displayField,
  ]);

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
