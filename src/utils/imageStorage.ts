/**
 * @fileoverview Image Storage Utilities
 * @description Handle image uploads to storage with progress tracking, WebP conversion, and thumbnails.
 * Provider-agnostic: uses getProvider('storage'). Consumer must configure a storage
 * provider at app startup via configureProviders({ storage: adapter }).
 *
 * @version 0.1.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */

import { handleError, getProvider } from '@donotdev/core';
import type { Picture } from '@donotdev/core';

import { sanitizeFilename } from './fileStorage';
import type { UploadProgress, UploadProgressCallback } from './fileStorage';

export type { Picture };

export type { UploadProgress };

export interface UploadImageOptions {
  /** Folder path within the storage bucket (optional, uploads to bucket root if omitted) */
  storagePath?: string;
  /** Bucket of a public upload (field `fieldSpecific.bucket`); omit for the adapter's default */
  bucket?: string;
  /** Custom filename (default: timestamp_originalname) */
  filename?: string;
  /** Progress callback */
  onProgress?: UploadProgressCallback;
  /** AbortSignal to cancel the upload */
  signal?: AbortSignal;
}

/**
 * Upload full and thumbnail images to storage with progress tracking.
 * Goes to the configured storage provider; what was stored is removed when it fails.
 */
export async function uploadImage(
  fullBlob: Blob,
  thumbBlob: Blob,
  originalFilename: string,
  options: UploadImageOptions = {}
): Promise<Picture> {
  const { storagePath, bucket, filename, onProgress, signal } = options;

  const timestamp = Date.now();
  const baseName =
    filename || `${timestamp}_${sanitizeFilename(originalFilename)}`;
  const baseNameWithoutExt = baseName.replace(/\.[^/.]+$/, '');

  const fullName = `${baseNameWithoutExt}_full.webp`;
  const thumbName = `${baseNameWithoutExt}_thumb.webp`;
  const fullPath = storagePath ? `${storagePath}/${fullName}` : fullName;
  const thumbPath = storagePath ? `${storagePath}/${thumbName}` : thumbName;

  try {
    const fullFile = new File([fullBlob], fullName, {
      type: 'image/webp',
    });
    const thumbFile = new File([thumbBlob], thumbName, { type: 'image/webp' });

    const storage = getProvider('storage');

    const fullResult = await storage.upload(fullFile, {
      storagePath,
      bucket,
      filename: fullName,
      onProgress: onProgress
        ? (pct) =>
            onProgress({
              bytesTransferred: 0,
              totalBytes: 0,
              progress: pct * 0.5,
            })
        : undefined,
      signal,
    });

    if (signal?.aborted) {
      try {
        await storage.delete(fullResult.url);
      } catch {}
      throw new Error('Upload cancelled');
    }

    const thumbResult = await storage.upload(thumbFile, {
      storagePath,
      bucket,
      filename: thumbName,
      onProgress: onProgress
        ? (pct) =>
            onProgress({
              bytesTransferred: 0,
              totalBytes: 0,
              progress: 50 + pct * 0.5,
            })
        : undefined,
      signal,
    });

    return { fullUrl: fullResult.url, thumbUrl: thumbResult.url };
  } catch (error) {
    try {
      const s = getProvider('storage');
      await s.delete(fullPath, { bucket }).catch(() => {});
      await s.delete(thumbPath, { bucket }).catch(() => {});
    } catch {}

    throw error;
  }
}

/**
 * Delete an image and its thumbnail from the configured storage provider.
 */
export async function deleteImage(picture: Picture): Promise<void> {
  try {
    const storage = getProvider('storage');
    const deletions = [storage.delete(picture.fullUrl)];
    if (picture.thumbUrl) deletions.push(storage.delete(picture.thumbUrl));
    await Promise.all(deletions);
  } catch (error) {
    handleError(error, {
      userMessage: 'Failed to delete image',
      severity: 'error',
      context: { fullUrl: picture.fullUrl, thumbUrl: picture.thumbUrl },
    });
    throw error;
  }
}
