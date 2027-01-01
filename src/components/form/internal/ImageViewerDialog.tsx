'use client';

/**
 * @fileoverview Image Viewer Sheet Component
 * @description Side sheet for image editing with smooth crop, rotation, and navigation.
 * Modern UX with real-time preview and intuitive controls.
 *
 * @version 0.1.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */

import {
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  RotateCw,
  Trash2,
  Check,
  Undo2,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Grid3X3,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import Cropper from 'react-easy-crop';
import type { Area, Point } from 'react-easy-crop';

import {
  Button,
  BUTTON_VARIANT,
  Sheet,
  Stack,
  Text,
  Slider,
  ToggleGroup,
} from '@donotdev/components';
import { handleError, useTranslation } from '@donotdev/core';

import type { FileEntry } from '../../../stores/UploadStore';
import { processImage } from '../../../utils/imageProcessing';
import type { ProcessImageOptions } from '../../../utils/imageProcessing';

export interface ImageViewerDialogProps {
  /** Array of images */
  images: FileEntry[];
  /** Selected image index */
  selectedIndex: number;
  /** Open state */
  open: boolean;
  /** Close callback */
  onClose: () => void;
  /** Called with the cropped and rotated image, to put in place of image `id` */
  onReplace: (id: string, file: File) => void;
  /** The field's processing settings: the edit keeps its size limit and background */
  processing?: Pick<
    ProcessImageOptions,
    'maxWidth' | 'maxHeight' | 'background'
  >;
  /** Delete callback */
  onDelete: (index: number) => void;
  /** Navigate callback */
  onNavigate: (index: number) => void;
  /** Multiple mode */
  multiple?: boolean;
}

type AspectRatioOption = 'free' | '1:1' | '4:3' | '16:9' | '3:2';

const ASPECT_RATIOS: Record<AspectRatioOption, number | undefined> = {
  free: undefined,
  '1:1': 1,
  '4:3': 4 / 3,
  '16:9': 16 / 9,
  '3:2': 3 / 2,
};

const CENTER: Point = { x: 0, y: 0 };

/** The image's own bytes: the picked file, or a download when only the stored picture is known */
async function sourceFile({ file, uploaded }: FileEntry): Promise<File> {
  if (file.size > 0 || !uploaded || !('fullUrl' in uploaded)) return file;

  const response = await fetch(uploaded.fullUrl);
  if (!response.ok) {
    throw new Error(`Image download failed (${response.status})`);
  }
  const blob = await response.blob();
  return new File([blob], file.name, { type: blob.type });
}

/**
 * ImageViewerDialog - Side sheet for image viewing and editing
 * Uses react-easy-crop for smooth, touch-friendly cropping
 */
export function ImageViewerDialog({
  images,
  selectedIndex,
  open,
  onClose,
  onReplace,
  processing,
  onDelete,
  onNavigate,
  multiple = false,
}: ImageViewerDialogProps) {
  const { t } = useTranslation('crud');

  const [crop, setCrop] = useState<Point>(CENTER);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [croppedAreaPixels, setCroppedAreaPixels] = useState<Area | null>(null);
  const [aspectRatio, setAspectRatio] = useState<AspectRatioOption>('free');
  const [showGrid, setShowGrid] = useState(true);

  const [isEditing, setIsEditing] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const currentImage = images[selectedIndex];
  const canGoPrev = multiple && selectedIndex > 0;
  const canGoNext = multiple && selectedIndex < images.length - 1;

  const currentId = currentImage?.id;

  const handleReset = useCallback(() => {
    setCrop(CENTER);
    setZoom(1);
    setRotation(0);
  }, []);

  useEffect(() => {
    handleReset();
    setCroppedAreaPixels(null);
    setAspectRatio('free');
    setIsEditing(false);
    setConfirmDelete(false);
  }, [currentId, handleReset]);

  const onCropComplete = useCallback((_: Area, croppedPixels: Area) => {
    setCroppedAreaPixels(croppedPixels);
  }, []);

  const handleRotateLeft = useCallback(() => {
    setRotation((r) => (r - 90 + 360) % 360);
  }, []);

  const handleRotateRight = useCallback(() => {
    setRotation((r) => (r + 90) % 360);
  }, []);

  const handleZoomIn = useCallback(() => {
    setZoom((z) => Math.min(z + 0.25, 3));
  }, []);

  const handleZoomOut = useCallback(() => {
    setZoom((z) => Math.max(z - 0.25, 1));
  }, []);

  const handleFitToView = useCallback(() => {
    setZoom(1);
    setCrop(CENTER);
  }, []);

  const handleApply = async () => {
    if (!currentImage || !croppedAreaPixels) return;
    setIsProcessing(true);

    try {
      const file = await sourceFile(currentImage);
      const { fullBlob } = await processImage(file, {
        rotation,
        crop: croppedAreaPixels,
        maxWidth: processing?.maxWidth ?? 2048,
        maxHeight: processing?.maxHeight ?? 2048,
        background: processing?.background,
        quality: 0.95,
      });

      onReplace(
        currentImage.id,
        new File([fullBlob], file.name, { type: fullBlob.type })
      );
      setIsEditing(false);
    } catch (error) {
      handleError(error, {
        userMessage: t('image.editor.failed'),
        context: { operation: 'image_edit' },
        severity: 'error',
        showNotification: true,
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDelete = useCallback(() => {
    onDelete(selectedIndex);
    setConfirmDelete(false);
    if (images.length === 1) {
      onClose();
    } else if (selectedIndex >= images.length - 1) {
      onNavigate(selectedIndex - 1);
    }
  }, [selectedIndex, images.length, onDelete, onClose, onNavigate]);

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' && canGoPrev) {
        onNavigate(selectedIndex - 1);
      } else if (e.key === 'ArrowRight' && canGoNext) {
        onNavigate(selectedIndex + 1);
      } else if (e.key === 'Escape' && isEditing) {
        setIsEditing(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, canGoPrev, canGoNext, selectedIndex, onNavigate, isEditing]);

  if (!currentImage) return null;

  const { uploaded, previewURL } = currentImage;
  const isUploading = currentImage.status === 'uploading';
  const imageUrl =
    (uploaded && 'fullUrl' in uploaded && uploaded.fullUrl) || previewURL;

  const sheetTitle = multiple
    ? t('image.editor.titleWithIndex', {
        current: selectedIndex + 1,
        total: images.length,
      })
    : t('image.editor.title');

  return (
    <Sheet
      open={open}
      onOpenChange={(isOpen) => !isOpen && onClose()}
      side="right"
      title={sheetTitle}
      description={t('image.editor.description')}
      noSwipe={isEditing}
    >
      <Stack gap="large" style={{ height: '100%' }}>
        <div
          style={{
            position: 'relative',
            flex: 1,
            minHeight: 300,
            backgroundColor: 'var(--surface-muted)',
            borderRadius: 'var(--radius-surface)',
            overflow: 'hidden',
          }}
        >
          {isEditing ? (
            <Cropper
              image={imageUrl}
              crop={crop}
              zoom={zoom}
              rotation={rotation}
              aspect={ASPECT_RATIOS[aspectRatio]}
              onCropChange={setCrop}
              onCropComplete={onCropComplete}
              onZoomChange={setZoom}
              showGrid={showGrid}
              style={{
                containerStyle: {
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  right: 0,
                  bottom: 0,
                },
                cropAreaStyle: {
                  border: '2px solid var(--primary)',
                  boxShadow: '0 0 0 9999px rgba(0,0,0,0.5)',
                },
              }}
            />
          ) : (
            <>
              {canGoPrev && (
                <Button
                  variant={BUTTON_VARIANT.GHOST}
                  icon={ChevronLeft}
                  onClick={() => onNavigate(selectedIndex - 1)}
                  aria-label={t('image.editor.previousImage')}
                  style={{
                    position: 'absolute',
                    left: 'var(--gap-sm)',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    zIndex: 10,
                    backgroundColor: 'rgba(0,0,0,0.3)',
                    color: 'white',
                  }}
                />
              )}
              <img
                src={imageUrl}
                alt={`Image ${selectedIndex + 1}`}
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'contain',
                  transform: `rotate(${rotation}deg)`,
                  transition: 'transform var(--dur-normal) var(--ease-out)',
                }}
              />
              {canGoNext && (
                <Button
                  variant={BUTTON_VARIANT.GHOST}
                  icon={ChevronRight}
                  onClick={() => onNavigate(selectedIndex + 1)}
                  aria-label={t('image.editor.nextImage')}
                  style={{
                    position: 'absolute',
                    right: 'var(--gap-sm)',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    zIndex: 10,
                    backgroundColor: 'rgba(0,0,0,0.3)',
                    color: 'white',
                  }}
                />
              )}
            </>
          )}
        </div>

        {isEditing ? (
          <Stack>
            <Stack gap="tight">
              <Text level="small" variant="muted">
                {t('image.editor.aspectRatio')}
              </Text>
              <ToggleGroup
                type="single"
                value={aspectRatio}
                onValueChange={(v) =>
                  v && setAspectRatio(v as AspectRatioOption)
                }
                items={[
                  { value: 'free', label: t('image.editor.aspectFree') },
                  { value: '1:1', label: '1:1' },
                  { value: '4:3', label: '4:3' },
                  { value: '16:9', label: '16:9' },
                ]}
              />
            </Stack>

            <Stack gap="tight">
              <Stack direction="row" justify="between" align="center">
                <Text level="small" variant="muted">
                  {t('image.editor.zoom')}
                </Text>
                <Text level="small" variant="muted">
                  {Math.round(zoom * 100)}%
                </Text>
              </Stack>
              <Stack direction="row" gap="tight" align="center">
                <Button
                  variant={BUTTON_VARIANT.OUTLINE}
                  icon={ZoomOut}
                  display="compact"
                  onClick={handleZoomOut}
                  disabled={zoom <= 1}
                />
                <Slider
                  value={[zoom]}
                  min={1}
                  max={3}
                  step={0.05}
                  onValueChange={(v) => setZoom(v[0] ?? 1)}
                  style={{ flex: 1 }}
                />
                <Button
                  variant={BUTTON_VARIANT.OUTLINE}
                  icon={ZoomIn}
                  display="compact"
                  onClick={handleZoomIn}
                  disabled={zoom >= 3}
                />
              </Stack>
            </Stack>

            <Stack gap="tight">
              <Stack direction="row" justify="between" align="center">
                <Text level="small" variant="muted">
                  {t('image.editor.rotation')}
                </Text>
                <Text level="small" variant="muted">
                  {rotation}°
                </Text>
              </Stack>
              <Stack direction="row" gap="tight" align="center">
                <Button
                  variant={BUTTON_VARIANT.OUTLINE}
                  icon={RotateCcw}
                  display="compact"
                  onClick={handleRotateLeft}
                  tooltip={t('image.editor.rotateLeft')}
                />
                <Slider
                  value={[rotation]}
                  min={0}
                  max={360}
                  step={1}
                  onValueChange={(v) => setRotation(v[0] ?? 0)}
                  style={{ flex: 1 }}
                />
                <Button
                  variant={BUTTON_VARIANT.OUTLINE}
                  icon={RotateCw}
                  display="compact"
                  onClick={handleRotateRight}
                  tooltip={t('image.editor.rotateRight')}
                />
              </Stack>
            </Stack>

            <Stack direction="row" gap="tight">
              <Button
                variant={BUTTON_VARIANT.OUTLINE}
                icon={Maximize2}
                display="compact"
                onClick={handleFitToView}
                tooltip={t('image.editor.fitToView')}
              />
              <Button
                variant={BUTTON_VARIANT.OUTLINE}
                icon={Grid3X3}
                display="compact"
                onClick={() => setShowGrid(!showGrid)}
                tooltip={
                  showGrid
                    ? t('image.editor.hideGrid')
                    : t('image.editor.showGrid')
                }
                data-active={showGrid || undefined}
              />
              <Button
                variant={BUTTON_VARIANT.OUTLINE}
                icon={Undo2}
                display="compact"
                onClick={handleReset}
                tooltip={t('image.editor.reset')}
              />
            </Stack>

            <Stack direction="row" style={{ marginTop: 'var(--gap-md)' }}>
              <Button
                variant={BUTTON_VARIANT.OUTLINE}
                onClick={() => setIsEditing(false)}
                fullWidth
              >
                {t('image.editor.cancel')}
              </Button>
              <Button
                variant={BUTTON_VARIANT.PRIMARY}
                icon={Check}
                onClick={handleApply}
                disabled={isProcessing}
                fullWidth
              >
                {isProcessing
                  ? t('image.editor.processing')
                  : t('image.editor.apply')}
              </Button>
            </Stack>
          </Stack>
        ) : (
          <Stack>
            <Stack direction="row" gap="tight" justify="center">
              <Button
                variant={BUTTON_VARIANT.OUTLINE}
                icon={RotateCcw}
                display="compact"
                onClick={handleRotateLeft}
                tooltip={t('image.editor.rotateLeft')}
              />
              <Button
                variant={BUTTON_VARIANT.PRIMARY}
                onClick={() => setIsEditing(true)}
                disabled={isUploading}
              >
                {t('image.editor.editButton')}
              </Button>
              <Button
                variant={BUTTON_VARIANT.OUTLINE}
                icon={RotateCw}
                display="compact"
                onClick={handleRotateRight}
                tooltip={t('image.editor.rotateRight')}
              />
            </Stack>

            {confirmDelete ? (
              <Stack
                style={{
                  border: '1px solid var(--destructive)',
                  padding: 'var(--gap-md)',
                  borderRadius: 'var(--radius-md)',
                }}
              >
                <Text variant="destructive" level="small" textAlign="center">
                  {t('image.editor.deleteConfirm')}
                </Text>
                <Stack direction="row" gap="tight">
                  <Button
                    variant={BUTTON_VARIANT.OUTLINE}
                    onClick={() => setConfirmDelete(false)}
                    fullWidth
                  >
                    {t('image.editor.cancel')}
                  </Button>
                  <Button
                    variant={BUTTON_VARIANT.DESTRUCTIVE}
                    onClick={handleDelete}
                    fullWidth
                  >
                    {t('actions.delete')}
                  </Button>
                </Stack>
              </Stack>
            ) : (
              <Button
                variant={BUTTON_VARIANT.GHOST}
                icon={Trash2}
                onClick={() => setConfirmDelete(true)}
                disabled={isUploading}
                style={{ color: 'var(--destructive)' }}
              >
                {t('image.editor.deleteImage')}
              </Button>
            )}
          </Stack>
        )}
      </Stack>
    </Sheet>
  );
}

export default ImageViewerDialog;
