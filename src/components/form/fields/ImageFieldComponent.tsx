'use client';

/**
 * @fileoverview Image Field Component
 * @description Image upload field with drag-to-reorder (touch + mouse), crop, rotate via ImageViewerDialog.
 * Supports single (Picture) and multiple (Picture[]) images.
 *
 * @version 0.1.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */

import {
  DndContext,
  closestCenter,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import type { DragEndEvent } from '@dnd-kit/core';
import {
  SortableContext,
  useSortable,
  rectSortingStrategy,
  arrayMove,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { X, Loader2, GripVertical } from 'lucide-react';
import {
  forwardRef,
  useId,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import type { CSSProperties } from 'react';

import {
  FieldMessage,
  Text,
  Stack,
  Progress,
  fieldMessageAria,
  handleImageError,
} from '@donotdev/components';
import { useTranslation } from '@donotdev/core';
import type { Picture } from '@donotdev/core';

import { UploadDropzone } from './internal/UploadDropzone';
import { useUploadFolder } from '../../../contexts/UploadContext';
import { useFileUpload } from '../../../hooks/useFileUpload';
import type { FileEntry } from '../../../stores/UploadStore';
import { processImage } from '../../../utils/imageProcessing';
import type { ProcessImageOptions } from '../../../utils/imageProcessing';
import { uploadImage } from '../../../utils/imageStorage';
import { ImageViewerDialog } from '../internal/ImageViewerDialog';

const IMAGE_ACCEPT = 'image/*';
const IMAGE_ACCEPT_TYPES = [IMAGE_ACCEPT];

const TILE_STYLE: CSSProperties = {
  position: 'relative',
  width: 100,
  height: 100,
  borderRadius: 'var(--radius-md)',
  border: 'var(--border-width) solid var(--border)',
  overflow: 'hidden',
  backgroundColor: 'var(--surface)',
  userSelect: 'none',
};
const TILE_STATUS_STYLE: CSSProperties = { width: '100%', height: '100%' };
const SPINNER_STYLE: CSSProperties = { animation: 'spin 1s linear infinite' };
const PROGRESS_STYLE: CSSProperties = { width: '80%' };
const ERROR_ICON_STYLE: CSSProperties = { color: 'var(--destructive)' };
const OVERLAY_STYLE: CSSProperties = {
  position: 'absolute',
  top: 4,
  background: 'rgba(0,0,0,0.5)',
  borderRadius: 'var(--radius-interactive)',
  display: 'flex',
  zIndex: 2,
};
const GRIP_STYLE: CSSProperties = {
  ...OVERLAY_STYLE,
  insetInlineStart: 4,
  padding: 2,
  pointerEvents: 'none',
};
const GRIP_ICON_STYLE: CSSProperties = {
  color: 'white',
  width: 14,
  height: 14,
};
const REMOVE_STYLE: CSSProperties = {
  ...OVERLAY_STYLE,
  insetInlineEnd: 4,
  padding: 4,
  border: 'none',
  cursor: 'pointer',
};
const REMOVE_ICON_STYLE: CSSProperties = {
  color: 'white',
  width: 16,
  height: 16,
};
const IMAGE_STYLE: CSSProperties = {
  width: '100%',
  height: '100%',
  objectFit: 'cover',
  pointerEvents: 'none',
  userSelect: 'none',
};
const PENDING_STYLE: CSSProperties = {
  position: 'absolute',
  bottom: 0,
  insetInline: 0,
  padding: 4,
  background: 'rgba(0,0,0,0.7)',
  textAlign: 'center',
  pointerEvents: 'none',
};
const PENDING_TEXT_STYLE: CSSProperties = { color: 'white' };
const TILES_STYLE: CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  gap: 'var(--gap-md)',
};

export interface ImageFieldComponentProps {
  /** Field name (for upload registration) */
  name?: string;
  /** Field label */
  label: string;
  /** Current value - Picture for single, Picture[] for multiple */
  value?: Picture | Picture[] | null;
  /** Change handler */
  onChange: (value: Picture | Picture[] | null) => void;
  /** Validation error (translated): shown in place of `helperText` (FieldMessage) */
  error?: string;
  /** Helper text under the field while there is no error */
  helperText?: string;
  /** Multiple images mode */
  multiple?: boolean;
  /** Maximum number of images (multiple mode only) */
  maxFiles?: number;
  /** Maximum file size in bytes (default: 10MB) */
  maxSize?: number;
  /**
   * Folder of the uploads: inside an entity form (`UploadProvider formId` of its
   * `useEntityForm`), a sub-folder of the entity's `<collection>/[<tenant>/][<owner>/]`
   * (`useUploadFolder`); elsewhere within the bucket. Omit for the entity's folder (or the
   * bucket root).
   */
  storagePath?: string;
  /** Bucket of the uploads (field `fieldSpecific.bucket`). Omit for the adapter's default. */
  bucket?: string;
  /** Whether the field is required */
  required?: boolean;
  /** Camera capture mode: 'environment' (back), 'user' (front), or undefined (browser decides) */
  capture?: 'environment' | 'user';
  /**
   * WebP processing applied before upload (sizes, ratio, quality, background).
   * Omit for the defaults: 1920x1440 full + 300x225 thumb boxes, source ratio kept (no crop),
   * quality 0.85 / 0.65, white background. Entity fields set it through
   * `options.fieldSpecific.image`.
   */
  processing?: Omit<ProcessImageOptions, 'crop' | 'rotation'>;
}

export interface ImageFieldComponentRef {
  upload: () => Promise<void>;
  focus: () => void;
}

interface SortableImageItemProps {
  file: FileEntry;
  index: number;
  multiple: boolean;
  onImageClick: (index: number) => void;
  onRemove: (id: string) => void;
  t: (key: string, options?: Record<string, unknown>) => string;
}

function SortableImageItem({
  file,
  index,
  multiple,
  onImageClick,
  onRemove,
  t,
}: SortableImageItemProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: file.id });

  const isFileUploading = file.progress !== null && file.progress < 100;
  const canDrag = multiple && !isFileUploading;

  const style: CSSProperties = {
    ...TILE_STYLE,
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
    cursor: canDrag ? 'grab' : 'pointer',
    touchAction: canDrag ? 'none' : 'auto',
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...(canDrag ? listeners : {})}
      onClick={() => {
        if (!isDragging) onImageClick(index);
      }}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onImageClick(index);
        }
      }}
    >
      {isFileUploading ? (
        <Stack align="center" justify="center" style={TILE_STATUS_STYLE}>
          <Loader2 style={SPINNER_STYLE} />
          <Progress value={file.progress || 0} style={PROGRESS_STYLE} />
        </Stack>
      ) : file.error ? (
        <Stack align="center" justify="center" style={TILE_STATUS_STYLE}>
          <X style={ERROR_ICON_STYLE} />
          <Text variant="destructive" level="small">
            {file.error}
          </Text>
        </Stack>
      ) : (
        <>
          {multiple && (
            <div style={GRIP_STYLE}>
              <GripVertical style={GRIP_ICON_STYLE} />
            </div>
          )}

          <img
            src={file.previewURL}
            alt={t('image.alt.upload', { index: index + 1 })}
            draggable={false}
            onError={handleImageError}
            style={IMAGE_STYLE}
          />

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onRemove(file.id);
            }}
            onPointerDown={(e) => e.stopPropagation()}
            aria-label={t('image.delete.ariaLabel', { index: index + 1 })}
            style={REMOVE_STYLE}
          >
            <X style={REMOVE_ICON_STYLE} />
          </button>

          {!file.uploaded && (
            <div style={PENDING_STYLE}>
              <Text variant="muted" level="small" style={PENDING_TEXT_STYLE}>
                {t('image.upload.pending')}
              </Text>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/**
 * ImageFieldComponent - Image upload with viewer dialog for crop/rotate and drag-to-reorder
 */
const ImageFieldComponent = forwardRef<
  ImageFieldComponentRef,
  ImageFieldComponentProps
>(
  (
    {
      name = 'image',
      label,
      value,
      onChange,
      error,
      helperText,
      multiple = false,
      maxFiles = 10,
      maxSize = 10 * 1024 * 1024,
      storagePath,
      bucket,
      required,
      capture,
      processing,
    },
    ref
  ) => {
    const { t } = useTranslation('crud');
    const fileInputRef = useRef<HTMLInputElement>(null);

    const [viewerOpen, setViewerOpen] = useState(false);
    const [selectedIndex, setSelectedIndex] = useState(0);

    const sensors = useSensors(
      useSensor(PointerSensor, {
        activationConstraint: {
          distance: 8,
        },
      }),
      useSensor(TouchSensor, {
        activationConstraint: {
          delay: 200,
          tolerance: 5,
        },
      })
    );

    const uploadFolder = useUploadFolder(name, storagePath);

    const uploadFn = async (
      file: File,
      onProgress: (progress: number) => void,
      signal?: AbortSignal
    ): Promise<Picture> => {
      const { fullBlob, thumbBlob } = await processImage(file, processing);
      return uploadImage(fullBlob, thumbBlob, file.name, {
        storagePath: uploadFolder(),
        bucket,
        onProgress: (p) => onProgress(p.progress),
        signal,
      });
    };

    const { files, addFiles, replaceFile, removeFile, reorderFiles } =
      useFileUpload({
        name,
        value,
        onChange: onChange as (value: unknown) => void,
        multiple,
        maxFiles,
        maxSize,
        accept: IMAGE_ACCEPT_TYPES,
        storagePath,
        uploadFn,
      });

    const handleDragEnd = ({ active, over }: DragEndEvent) => {
      if (!over || active.id === over.id) return;
      const ids = files.map((f) => f.id);
      const from = ids.indexOf(String(active.id));
      const to = ids.indexOf(String(over.id));
      if (from !== -1 && to !== -1) reorderFiles(arrayMove(ids, from, to));
    };

    const handleImageClick = (index: number) => {
      setSelectedIndex(index);
      setViewerOpen(true);
    };

    const handleViewerDelete = (index: number) => {
      const fileToRemove = files[index];
      if (fileToRemove) {
        removeFile(fileToRemove.id);
      }
    };

    const messageId = `${useId()}-message`;
    const showDropzone = multiple || files.length === 0;

    useImperativeHandle(
      ref,
      () => ({
        upload: async () => {},
        focus: () => fileInputRef.current?.focus(),
      }),
      []
    );

    return (
      <Stack gap="tight">
        <Text level="body" textAlign="start">
          {label}
          {required && '*'}
        </Text>

        {showDropzone && (
          <UploadDropzone
            inputRef={fileInputRef}
            onFiles={addFiles}
            label={t(
              multiple
                ? 'image.upload.ariaLabelMultiple'
                : 'image.upload.ariaLabelSingle'
            )}
            hint={t(
              multiple
                ? 'image.upload.dropzoneMultiple'
                : 'image.upload.dropzoneSingle'
            )}
            describedBy={
              fieldMessageAria({ id: messageId, error, helperText })[
                'aria-describedby'
              ]
            }
            invalid={Boolean(error)}
            accept={IMAGE_ACCEPT}
            capture={capture}
            multiple={multiple}
          />
        )}

        {files.length > 0 && (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
          >
            <SortableContext
              items={files.map((f) => f.id)}
              strategy={rectSortingStrategy}
            >
              <div style={TILES_STYLE}>
                {files.map((file, index) => (
                  <SortableImageItem
                    key={file.id}
                    file={file}
                    index={index}
                    multiple={multiple}
                    onImageClick={handleImageClick}
                    onRemove={removeFile}
                    t={t}
                  />
                ))}
              </div>
            </SortableContext>
          </DndContext>
        )}

        <FieldMessage id={messageId} error={error} helperText={helperText} />

        <ImageViewerDialog
          images={files}
          selectedIndex={selectedIndex}
          open={viewerOpen}
          onClose={() => setViewerOpen(false)}
          onReplace={replaceFile}
          processing={processing}
          onDelete={handleViewerDelete}
          onNavigate={setSelectedIndex}
          multiple={multiple}
        />
      </Stack>
    );
  }
);

ImageFieldComponent.displayName = 'ImageFieldComponent';

export default ImageFieldComponent;
