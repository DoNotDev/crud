/**
 * @fileoverview CrudCard component
 * @description Presentational card built from entity + item + field slots.
 * Platform-agnostic: no routing. Parent (EntityCardList in ui) handles
 * Link wrapping for navigation.
 *
 * @version 0.1.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */

import { Fragment, useMemo } from 'react';
import type { CSSProperties } from 'react';

import { Card, Stack, Text, ActionButton } from '@donotdev/components';
import { useTranslation, getListCardFieldNames } from '@donotdev/core';
import type { CrudCardProps, Picture } from '@donotdev/core';

import { formatValue } from './DisplayFieldRenderer';
import { DisplayThumbnail } from './DisplayThumbnail';
import { translateFieldLabel } from '../forms/utils/translateFieldLabel';
import { useCrud } from '../useCrud';

const ACTIONS_STYLE: CSSProperties = {
  display: 'flex',
  alignItems: 'flex-start',
  gap: 'var(--gap-sm)',
  pointerEvents: 'auto',
};

function isImageType(type: string | undefined): boolean {
  return type === 'image' || type === 'images';
}

/** The texts of these fields, joined; images and empty values are left out. */
function joinFieldTexts(
  names: readonly (string | undefined)[] | undefined,
  item: CrudCardProps['item'],
  entity: CrudCardProps['entity'],
  t: (key: string, options?: Record<string, unknown>) => string,
  separator: string
): string {
  return (names ?? [])
    .flatMap((name) => {
      if (name === undefined) return [];
      const config = entity.fields[name];
      if (isImageType(config?.type)) return [];
      const text = config
        ? formatValue(item[name], config, t, {
            compact: true,
            asString: true,
            item,
          })
        : item[name];
      return text == null || text === '' ? [] : [String(text)];
    })
    .join(separator);
}

/**
 * Resolve slot fields: from listCardFields object, or infer from array/listFields.
 */
function useResolvedSlots(entity: CrudCardProps['entity']) {
  return useMemo(() => {
    const l = entity.listCardFields;
    if (l && !Array.isArray(l)) {
      return {
        titleFields: l.title ?? [],
        subtitleFields: l.subtitle ?? [],
        contentFields: l.content ?? [],
        footerFields: l.footer ?? [],
      };
    }
    const fieldsToShow = getListCardFieldNames(entity);
    const other = fieldsToShow.filter(
      (name) => !isImageType(entity.fields[name]?.type)
    );
    const imageInList = fieldsToShow.filter((name) =>
      isImageType(entity.fields[name]?.type)
    );
    const titleFields = other.length > 0 ? [other[0]] : [];
    const contentFields = [...other.slice(1, 4), ...imageInList];
    return {
      titleFields,
      subtitleFields: [] as string[],
      contentFields,
      footerFields: [] as string[],
    };
  }, [entity]);
}

/**
 * CrudCard — Presentational card from entity + item + field slots.
 * Navigation: `href` renders a real link (router-aware); `onClick` for other interactions.
 */
export function CrudCard({
  item,
  entity,
  onClick,
  href,
  titleFields: titleFieldsProp,
  subtitleFields: subtitleFieldsProp,
  contentFields: contentFieldsProp,
  footerFields: footerFieldsProp,
  showDelete = false,
  renderActions,
  renderOverlay,
  className,
}: CrudCardProps) {
  const { t } = useTranslation([entity.namespace, 'crud']);
  const { t: tCrud } = useTranslation('crud');
  const resolved = useResolvedSlots(entity);

  const titleFields = titleFieldsProp ?? resolved.titleFields;
  const subtitleFields = subtitleFieldsProp ?? resolved.subtitleFields;
  const contentFields = contentFieldsProp ?? resolved.contentFields;
  const footerFields = footerFieldsProp ?? resolved.footerFields;

  const fvItem: Record<string, unknown> = item;

  const listCardFields = entity.listCardFields;
  const titleSeparator =
    (Array.isArray(listCardFields)
      ? undefined
      : listCardFields?.titleSeparator) ?? ' ';

  const title = useMemo(
    () =>
      joinFieldTexts(titleFields, item, entity, t, titleSeparator) ||
      String(item.id ?? ''),
    [item, entity, titleFields, titleSeparator, t]
  );

  const subtitle = useMemo(
    () => joinFieldTexts(subtitleFields, item, entity, t, ' ') || undefined,
    [item, entity, subtitleFields, t]
  );

  const contentNode = useMemo(() => {
    if (!contentFields?.length) return null;
    const nodes = contentFields.map((fieldName) => {
      const config = entity.fields[fieldName];
      if (!config) return null;
      if (config.options?.displayValue?.(item[fieldName], fvItem, t) === null)
        return null;
      if (isImageType(config.type)) {
        const value = item[fieldName];
        if (value == null) return null;
        return (
          <DisplayThumbnail
            key={fieldName}
            // why: isImageType(config.type) fixes the stored shape; AnyFieldValue cannot be narrowed by the field config
            pictures={value as Picture | Picture[] | string}
            alt={String(title)}
            aspectRatio="16/9"
          />
        );
      }
      return (
        <div key={fieldName}>
          <Text level="small" variant="muted">
            {translateFieldLabel(fieldName, config, t)}
          </Text>
          <Text>
            {formatValue(item[fieldName], config, t, {
              compact: true,
              item: fvItem,
            })}
          </Text>
        </div>
      );
    });
    const filtered = nodes.filter(Boolean);
    return filtered.length > 0 ? (
      <Stack direction="column" gap="tight">
        {filtered}
      </Stack>
    ) : null;
  }, [item, entity.fields, contentFields, title, t]);

  const footerNode = useMemo(() => {
    if (!footerFields?.length) return undefined;
    const hasImage = footerFields.some((name) =>
      isImageType(entity.fields[name]?.type)
    );
    if (hasImage) {
      const nodes = footerFields.map((fieldName) => {
        const config = entity.fields[fieldName];
        if (!config) return null;
        if (isImageType(config.type)) {
          const value = item[fieldName];
          if (value == null) return null;
          return (
            <DisplayThumbnail
              key={fieldName}
              // why: isImageType(config.type) fixes the stored shape; AnyFieldValue cannot be narrowed by the field config
            pictures={value as Picture | Picture[] | string}
              alt=""
              aspectRatio="1"
            />
          );
        }
        const formatted = formatValue(item[fieldName], config, t, {
          compact: true,
          item: fvItem,
        });
        return <span key={fieldName}>{formatted}</span>;
      });
      return (
        <Stack direction="row" gap="tight" align="center">
          {nodes.filter(Boolean)}
        </Stack>
      );
    }
    const parts = footerFields.map((name) => {
      const config = entity.fields[name];
      return config
        ? formatValue(item[name], config, t, { compact: true, item: fvItem })
        : String(item[name] ?? '');
    });
    return (
      <Text level="small">
        {parts.map((part, index) => (
          <Fragment key={footerFields[index]}>
            {index > 0 && ' · '}
            {part}
          </Fragment>
        ))}
      </Text>
    );
  }, [item, entity.fields, footerFields, t]);

  const removeItem = useCrud(entity).remove;

  const actionsNode =
    renderActions || showDelete ? (
      <div
        style={ACTIONS_STYLE}
        onClick={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
      >
        {renderActions}
        {showDelete && (
          <ActionButton
            action={async () => {
              await removeItem(item.id);
            }}
            confirmText={tCrud('delete.confirm')}
            confirmTitle={tCrud('delete.title')}
            loadingText={tCrud('delete.loading')}
            confirmLabel={tCrud('actions.delete')}
            cancelLabel={tCrud('actions.cancel')}
            intent="remove"
            aria-label={tCrud('actions.delete')}
          >
            {tCrud('actions.delete')}
          </ActionButton>
        )}
      </div>
    ) : null;

  return (
    <Card
      title={String(title ?? '')}
      subtitle={subtitle}
      content={contentNode ?? undefined}
      footer={footerNode}
      clickable
      elevated
      href={href}
      onClick={onClick ? () => onClick(item.id) : undefined}
      className={className}
      topEnd={actionsNode}
      fullOverlay={renderOverlay ?? undefined}
    />
  );
}

export default CrudCard;
