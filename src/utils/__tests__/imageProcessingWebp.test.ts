/**
 * @fileoverview processImage writes real WebP bytes (Safari regression)
 * @description Safari's `canvas.toBlob('image/webp')` returns PNG; uploads then stored PNG
 *   bytes under `.webp`. processImage now encodes with the real `@jsquash/webp` WASM encoder
 *   (loaded here from its .wasm file, as the browser would fetch it), and rejects any output
 *   that lacks the RIFF/WEBP signature. Canvas and Image are stubbed (happy-dom has no 2D
 *   canvas); the pixels and the encoder are real.
 */

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { matchesFileSignature } from '@donotdev/core';

import { processImage } from '../imageProcessing';

vi.mock('@jsquash/webp/encode', async (importOriginal) => {
  const real = await importOriginal<typeof import('@jsquash/webp/encode')>();
  return { ...real, default: vi.fn(real.default) };
});

const encodeModule = await import('@jsquash/webp/encode');

/** Source photo size the stubbed Image reports */
const SOURCE = { width: 400, height: 300 };

class FakeImage {
  width = SOURCE.width;
  height = SOURCE.height;
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  set src(_value: string) {
    queueMicrotask(() => this.onload?.());
  }
}

/** A 2D canvas whose pixels are an opaque gradient (what drawImage would leave) */
function fakeCanvas() {
  const canvas = { width: 0, height: 0, getContext: () => ctx };
  const ctx = {
    fillStyle: '',
    fillRect: () => {},
    drawImage: () => {},
    translate: () => {},
    rotate: () => {},
    getImageData: (_x: number, _y: number, width: number, height: number) => {
      const data = new Uint8ClampedArray(width * height * 4);
      for (let i = 0; i < data.length; i += 4) {
        data[i] = (i / 4) % 256;
        data[i + 1] = 128;
        data[i + 2] = 64;
        data[i + 3] = 255;
      }
      return { data, width, height, colorSpace: 'srgb' } as ImageData;
    },
  };
  return canvas;
}

async function bytesOf(blob: Blob): Promise<Uint8Array> {
  return new Uint8Array(await blob.arrayBuffer());
}

function photo(): File {
  return new File([new Uint8Array([1, 2, 3])], 'photo.jpg', {
    type: 'image/jpeg',
  });
}

beforeAll(async () => {
  const require = createRequire(import.meta.url);
  const wasm = readFileSync(
    require.resolve('@jsquash/webp/codec/enc/webp_enc_simd.wasm')
  );
  await encodeModule.init(await WebAssembly.compile(wasm));
});

describe('processImage WebP output', () => {
  const createElement = document.createElement.bind(document);

  function stubBrowser() {
    vi.stubGlobal('Image', FakeImage);
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string) =>
      tag === 'canvas'
        ? fakeCanvas()
        : createElement(tag)) as typeof document.createElement);
  }

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('full and thumbnail are real WebP (RIFF/WEBP), typed image/webp', async () => {
    stubBrowser();
    const result = await processImage(photo());

    expect(result.width).toBe(400);
    expect(result.height).toBe(300);
    for (const blob of [result.fullBlob, result.thumbBlob]) {
      expect(blob.type).toBe('image/webp');
      expect(matchesFileSignature(await bytesOf(blob), 'image/webp')).toBe(
        true
      );
    }
  });

  it('a quarter turn swaps the sides; a full turn changes nothing', async () => {
    stubBrowser();
    const turned = await processImage(photo(), { rotation: 90 });
    expect([turned.width, turned.height]).toEqual([300, 400]);

    const full = await processImage(photo(), { rotation: 360 });
    expect([full.width, full.height]).toEqual([400, 300]);
  });

  it('passes quality on the encoder scale (0-100)', async () => {
    stubBrowser();
    await processImage(photo(), { quality: 0.85, thumbQuality: 0.65 });

    const qualities = vi
      .mocked(encodeModule.default)
      .mock.calls.slice(-2)
      .map(([, options]) => options?.quality);
    expect(qualities).toEqual([85, 65]);
  });

  it('rejects when the encoder output is not WebP (never uploads a PNG as .webp)', async () => {
    stubBrowser();
    const png = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d,
    ]);
    vi.mocked(encodeModule.default).mockResolvedValueOnce(png.buffer);

    await expect(processImage(photo())).rejects.toThrow(/not WebP/);
  });
});
