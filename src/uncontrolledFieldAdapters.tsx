'use client';
// packages/features/crud/src/uncontrolledFieldAdapters.tsx

/**
 * @fileoverview Built-in uncontrolled field adapters
 * @description The components behind `FormFieldRenderer`'s uncontrolled mode (the caller owns
 * `value` / `onChange`) and the submit / reset buttons. Each translates the configured label
 * with the supplied `t` before rendering the visual component; custom adapters are unchanged.
 *
 * Loaded on demand, never statically: `lazyFieldEditors` names them in its table (one lazy
 * chunk), so a page that only displays values does not import the form field components.
 *
 * @version 0.1.0
 * @since 0.5.0
 * @author AMBROISE PARK Consulting
 */

import type { ChangeEvent, ComponentType, ReactElement } from 'react';

import type { EntityField } from '@donotdev/core';

import {
  AvatarFieldComponent,
  BadgeFieldComponent,
  ButtonFieldComponent,
  HiddenFieldComponent,
  RichTextComponent,
  TextAreaComponent,
  TextFieldComponent,
} from './components/form/fields';
import type { UncontrolledFieldProps } from './FieldRegistry';
import { translateLabel } from './forms/utils/translateFieldLabel';

/** Type guard to check if config is for avatar field */
function isAvatarConfig(config: EntityField): config is EntityField<'avatar'> {
  return config.type === 'avatar';
}

/** Type guard to check if config is for badge field */
function isBadgeConfig(config: EntityField): config is EntityField<'badge'> {
  return config.type === 'badge';
}

/**
 * Adapter over `TextFieldComponent` for the string-valued text types.
 *
 * @param inputType - HTML input type of the field (omitted for `text` and `iban`)
 * @param normalize - Applied to the typed string before `onChange` (iban: no spaces, upper case)
 */
function textAdapter(
  inputType?: 'email' | 'url' | 'color',
  normalize: (value: string) => string = (value) => value
): ComponentType<UncontrolledFieldProps> {
  return function UncontrolledTextField(
    props: UncontrolledFieldProps
  ): ReactElement {
    const { value, onChange, label, error, config } = props;
    const stringValue = typeof value === 'string' ? value : '';
    return (
      <TextFieldComponent
        label={translateLabel(label || '', props.t)}
        value={stringValue}
        onChange={(e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
          onChange(normalize(e.target.value))
        }
        error={error}
        type={inputType}
        {...config.options}
      />
    );
  };
}

/** `text` field, uncontrolled. */
export const UncontrolledText = textAdapter();
/** `email` field, uncontrolled. */
export const UncontrolledEmail = textAdapter('email');
/** `url` field, uncontrolled. */
export const UncontrolledUrl = textAdapter('url');
/** `color` field, uncontrolled. */
export const UncontrolledColor = textAdapter('color');
/** `iban` field, uncontrolled: spaces stripped, upper case. */
export const UncontrolledIban = textAdapter(undefined, (value) =>
  value.replace(/\s/g, '').toUpperCase()
);

/** `textarea` field, uncontrolled. */
export function UncontrolledTextarea(
  props: UncontrolledFieldProps
): ReactElement {
  const { value, onChange, label, error, config } = props;
  const stringValue = typeof value === 'string' ? value : '';
  return (
    <TextAreaComponent
      label={translateLabel(label || '', props.t)}
      value={stringValue}
      onChange={(e: ChangeEvent<HTMLTextAreaElement>) =>
        onChange(e.target.value)
      }
      error={error}
      {...config.options}
    />
  );
}

/** `richtext` field, uncontrolled. */
export function UncontrolledRichText(
  props: UncontrolledFieldProps
): ReactElement {
  const { value, onChange, label, error, config } = props;
  const stringValue = typeof value === 'string' ? value : '';
  return (
    <RichTextComponent
      label={translateLabel(label || '', props.t)}
      value={stringValue}
      onChange={(e: ChangeEvent<HTMLTextAreaElement>) =>
        onChange(e.target.value)
      }
      error={error}
      {...config.options}
    />
  );
}

/** `hidden` field, uncontrolled. */
export function UncontrolledHidden(
  props: UncontrolledFieldProps
): ReactElement {
  const { name, value } = props;
  return (
    <HiddenFieldComponent
      name={name}
      value={typeof value === 'string' ? value : ''}
    />
  );
}

/** `avatar` field, uncontrolled. */
export function UncontrolledAvatar(
  props: UncontrolledFieldProps
): ReactElement {
  const { value, onChange, error, config, t } = props;
  if (!isAvatarConfig(config)) {
    throw new Error('Invalid config type for avatar field');
  }
  const stringValue = typeof value === 'string' ? value : '';
  return (
    <AvatarFieldComponent
      config={config}
      value={stringValue}
      onChange={(newValue: string) => onChange(newValue)}
      error={error || undefined}
      t={t}
      {...config.options}
    />
  );
}

/** `badge` field, uncontrolled. */
export function UncontrolledBadge(props: UncontrolledFieldProps): ReactElement {
  const { value, onChange, error, config, t } = props;
  if (!isBadgeConfig(config)) {
    throw new Error('Invalid config type for badge field');
  }
  const stringValue = typeof value === 'string' ? value : '';
  return (
    <BadgeFieldComponent
      config={config}
      value={stringValue}
      onChange={(newValue: string) => onChange(newValue)}
      error={error || undefined}
      t={t}
      {...config.options}
    />
  );
}

/**
 * Adapter over `ButtonFieldComponent` for the action buttons (not form fields: no value).
 *
 * @param type - Button type
 */
function buttonAdapter(
  type: 'submit' | 'reset'
): ComponentType<UncontrolledFieldProps> {
  return function UncontrolledButton(
    props: UncontrolledFieldProps
  ): ReactElement {
    const { name, label, config } = props;
    return (
      <ButtonFieldComponent
        label={translateLabel(label || name, props.t)}
        type={type}
        onClick={() => {}}
        {...config.options}
      />
    );
  };
}

/** `submit` action button. */
export const UncontrolledSubmit = buttonAdapter('submit');
/** `reset` action button. */
export const UncontrolledReset = buttonAdapter('reset');
