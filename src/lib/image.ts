import type {
  Edits,
  ExportFormat,
  ExportResolution,
  HistogramData,
  Photo,
} from '../types';

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/**
 * Warmth uses a sepia lift plus a small hue rotation. A negative value cools
 * the frame, a positive value warms it. The same string feeds CSS previews and
 * the 2D canvas exporter, so the saved file matches the screen.
 */
export function buildCssFilter(edits: Edits): string {
  // Neutral tone values need no filter pass at all. Tint, fade, and vignette
  // are drawn as overlays in both the preview and the exporter.
  if (
    !edits.exposure &&
    !edits.contrast &&
    !edits.highlights &&
    !edits.shadows &&
    !edits.warmth &&
    !edits.vibrance
  ) {
    return 'none';
  }
  const exposureBase = 1 + (edits.exposure / 100) * 0.42;
  const shadowsBase = 1 + ((edits.shadows || 0) / 100) * 0.14;
  const highlightsBase = 1 + ((edits.highlights || 0) / 100) * 0.1;
  const exposure = Math.max(0.1, exposureBase * shadowsBase * highlightsBase);
  const contrast = clamp(
    1 +
      (edits.contrast / 100) * 0.48 +
      ((edits.highlights || 0) / 100) * 0.12 -
      ((edits.shadows || 0) / 100) * 0.1,
    0.2,
    2.5,
  );
  // Negative vibrance reaches true black and white at -100; positive vibrance is gentler.
  const vibrance = Math.max(0, 1 + (edits.vibrance / 100) * (edits.vibrance >= 0 ? 0.65 : 1));
  const warmth = clamp(edits.warmth / 100, -1, 1);
  const sepia = Math.abs(warmth) * 0.2;
  const hue = warmth >= 0 ? -warmth * 5 : -warmth * 16;
  const warmSaturation = 1 + Math.max(0, warmth) * 0.12;

  return [
    `brightness(${exposure.toFixed(4)})`,
    `contrast(${contrast.toFixed(4)})`,
    `saturate(${(vibrance * warmSaturation).toFixed(4)})`,
    sepia > 0.001 ? `sepia(${sepia.toFixed(4)})` : '',
    Math.abs(hue) > 0.01 ? `hue-rotate(${hue.toFixed(2)}deg)` : '',
  ]
    .filter(Boolean)
    .join(' ');
}

export function hasVisibleEdits(edits: Edits): boolean {
  return Boolean(
    edits.exposure ||
      edits.contrast ||
      edits.highlights ||
      edits.shadows ||
      edits.warmth ||
      edits.tint ||
      edits.vibrance ||
      edits.fade ||
      edits.vignette ||
      edits.sharpen,
  );
}

/** True when a tool result image is currently shown for this photo. */
export function hasToolResult(edits: Edits): boolean {
  return Boolean(
    edits.restored ||
      edits.upscaled ||
      edits.faceSwapPreview ||
      edits.bgPreset !== 'original' ||
      edits.effect,
  );
}

export function resultSource(photo: Photo, includeEdits: boolean): string {
  if (includeEdits && photo.aiSrc && hasToolResult(photo.edits)) return photo.aiSrc;
  return photo.src;
}

/** Overlay settings derived from fade, tint, and vignette. */
export interface OverlaySettings {
  fadeAlpha: number;
  tintColor: string;
  tintAlpha: number;
  vignetteAlpha: number;
}

export function overlaySettings(edits: Edits): OverlaySettings {
  const fade = clamp((edits.fade || 0) / 100, 0, 1);
  const tint = clamp((edits.tint || 0) / 100, -1, 1);
  const vignette = clamp((edits.vignette || 0) / 100, 0, 1);
  return {
    fadeAlpha: fade * 0.2,
    tintColor: tint >= 0 ? 'rgb(255, 60, 190)' : 'rgb(40, 230, 140)',
    tintAlpha: Math.abs(tint) * 0.34,
    vignetteAlpha: vignette * 0.55,
  };
}

/** Applies fade, tint, and vignette overlays to a canvas context. */
export function applyOverlays(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  edits: Edits,
): void {
  const overlay = overlaySettings(edits);
  const previous = ctx.globalCompositeOperation;
  if (overlay.fadeAlpha > 0.001) {
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = `rgba(255, 246, 232, ${overlay.fadeAlpha.toFixed(4)})`;
    ctx.fillRect(0, 0, width, height);
  }
  if (overlay.tintAlpha > 0.001) {
    ctx.globalCompositeOperation = 'soft-light';
    ctx.fillStyle = overlay.tintColor.replace('rgb', 'rgba').replace(')', `, ${overlay.tintAlpha.toFixed(4)})`);
    ctx.fillRect(0, 0, width, height);
  }
  if (overlay.vignetteAlpha > 0.001) {
    ctx.globalCompositeOperation = 'source-over';
    const radius = Math.hypot(width, height) / 2;
    const gradient = ctx.createRadialGradient(
      width / 2,
      height / 2,
      radius * 0.4,
      width / 2,
      height / 2,
      radius,
    );
    gradient.addColorStop(0, 'rgba(0, 0, 0, 0)');
    gradient.addColorStop(0.65, `rgba(0, 0, 0, ${(overlay.vignetteAlpha * 0.35).toFixed(4)})`);
    gradient.addColorStop(1, `rgba(0, 0, 0, ${overlay.vignetteAlpha.toFixed(4)})`);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
  }
  ctx.globalCompositeOperation = previous;
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('The image could not be opened.'));
    image.src = src;
  });
}

const IMAGE_CACHE_MAX = 10;
const imageCache = new Map<string, HTMLImageElement>();

/**
 * Decoded images are reused by the live histogram so slider changes do not
 * fetch and decode the same photo again. The map is small and bounded.
 */
function loadCachedImage(src: string): Promise<HTMLImageElement> {
  const cached = imageCache.get(src);
  if (cached) {
    imageCache.delete(src);
    imageCache.set(src, cached);
    return Promise.resolve(cached);
  }
  return loadImage(src).then((image) => {
    imageCache.set(src, image);
    while (imageCache.size > IMAGE_CACHE_MAX) {
      const oldest = imageCache.keys().next().value;
      if (oldest === undefined) break;
      imageCache.delete(oldest);
    }
    return image;
  });
}

let histogramCanvas: HTMLCanvasElement | null = null;

export async function computeHistogram(src: string, filter = 'none'): Promise<HistogramData | null> {
  try {
    const image = await loadCachedImage(src);
    const size = 120;
    const canvas = (histogramCanvas ??= document.createElement('canvas'));
    const ratio = image.naturalWidth / image.naturalHeight;
    canvas.width = ratio >= 1 ? size : Math.max(1, Math.round(size * ratio));
    canvas.height = ratio >= 1 ? Math.max(1, Math.round(size / ratio)) : size;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.filter = filter;
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    ctx.filter = 'none';
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;

    const bins = 44;
    const r = new Array<number>(bins).fill(0);
    const g = new Array<number>(bins).fill(0);
    const b = new Array<number>(bins).fill(0);

    for (let i = 0; i < data.length; i += 16) {
      r[Math.min(bins - 1, (data[i] / 256) * bins | 0)] += 1;
      g[Math.min(bins - 1, (data[i + 1] / 256) * bins | 0)] += 1;
      b[Math.min(bins - 1, (data[i + 2] / 256) * bins | 0)] += 1;
    }

    const peak = Math.max(...r, ...g, ...b, 1);
    const smooth = (values: number[]) =>
      values.map((value, index) => {
        const left = values[Math.max(0, index - 1)];
        const right = values[Math.min(values.length - 1, index + 1)];
        return (left + value * 2 + right) / 4 / peak;
      });

    return { r: smooth(r), g: smooth(g), b: smooth(b) };
  } catch {
    return null;
  }
}

export interface TargetSize {
  width: number;
  height: number;
}

export interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Reads the crop rectangle. Missing or invalid values fall back to full frame. */
export function getCrop(edits: Edits): CropRect {
  const rawW = Number.isFinite(edits.cropW) ? edits.cropW : 1;
  const rawH = Number.isFinite(edits.cropH) ? edits.cropH : 1;
  const w = clamp(rawW, 0.05, 1);
  const h = clamp(rawH, 0.05, 1);
  const x = clamp(Number.isFinite(edits.cropX) ? edits.cropX : 0, 0, 1 - w);
  const y = clamp(Number.isFinite(edits.cropY) ? edits.cropY : 0, 0, 1 - h);
  return { x, y, w, h };
}

export function hasCrop(edits: Edits): boolean {
  const crop = getCrop(edits);
  return crop.x > 0.0005 || crop.y > 0.0005 || crop.w < 0.9995 || crop.h < 0.9995;
}

const MAX_LONG_EDGE = 6144;

export function targetDimensions(
  width: number,
  height: number,
  resolution: ExportResolution,
): TargetSize {
  const longEdge = Math.max(width, height);
  let scale = 1;
  if (resolution === '4k') scale = 3840 / longEdge;
  if (resolution === '2x') scale = 2;

  // The cap only applies to upscales. Original export keeps the source size.
  if (resolution !== 'original' && longEdge * scale > MAX_LONG_EDGE) {
    scale = MAX_LONG_EDGE / longEdge;
  }

  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** Output size after the crop, then the export resolution scale. */
export function photoDimensions(photo: Photo, resolution: ExportResolution): TargetSize {
  const crop = getCrop(photo.edits);
  const baseW = Math.max(1, Math.round(photo.width * crop.w));
  const baseH = Math.max(1, Math.round(photo.height * crop.h));
  return targetDimensions(baseW, baseH, resolution);
}

const MIME: Record<ExportFormat, string> = {
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

const EXTENSION: Record<ExportFormat, string> = {
  jpeg: 'jpg',
  png: 'png',
  webp: 'webp',
};

function applySharpen(ctx: CanvasRenderingContext2D, width: number, height: number, amount: number) {
  if (amount <= 0 || width < 3 || height < 3) return;
  // Same weight as the on-screen SVG filter in Stage.tsx, so the saved file
  // matches the preview.
  const k = (amount / 100) * 0.55;
  const center = 1 + 4 * k;
  const source = ctx.getImageData(0, 0, width, height);
  const input = source.data;
  const output = new Uint8ClampedArray(input);
  const row = width * 4;
  const lastX = width - 1;

  for (let y = 1; y < height - 1; y += 1) {
    const rowStart = y * row;
    const end = rowStart + lastX * 4;
    for (let i = rowStart + 4; i < end; i += 4) {
      const up = i - row;
      const down = i + row;
      output[i] = center * input[i] - k * (input[up] + input[down] + input[i - 4] + input[i + 4]);
      output[i + 1] =
        center * input[i + 1] -
        k * (input[up + 1] + input[down + 1] + input[i - 3] + input[i + 5]);
      output[i + 2] =
        center * input[i + 2] -
        k * (input[up + 2] + input[down + 2] + input[i - 2] + input[i + 6]);
    }
  }

  source.data.set(output);
  ctx.putImageData(source, 0, 0);
}

export interface RenderOptions {
  format: ExportFormat;
  quality: number;
  resolution: ExportResolution;
  includeEdits: boolean;
}

export interface RenderResult {
  blob: Blob;
  width: number;
  height: number;
  filename: string;
}

function slugify(value: string): string {
  const slug = value
    .toLowerCase()
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'photo';
}

export async function renderExport(photo: Photo, options: RenderOptions): Promise<RenderResult> {
  const src = resultSource(photo, options.includeEdits);
  const image = await loadImage(src);
  const editable = options.includeEdits;
  const imageW = image.naturalWidth || photo.width;
  const imageH = image.naturalHeight || photo.height;
  const crop = editable ? getCrop(photo.edits) : { x: 0, y: 0, w: 1, h: 1 };
  const baseW = Math.max(1, Math.round(photo.width * crop.w));
  const baseH = Math.max(1, Math.round(photo.height * crop.h));
  const { width, height } = targetDimensions(baseW, baseH, options.resolution);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Your device could not create the export canvas.');

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  if (options.format === 'jpeg') {
    ctx.fillStyle = '#11120f';
    ctx.fillRect(0, 0, width, height);
  }

  const sx = crop.x * imageW;
  const sy = crop.y * imageH;
  const sw = Math.max(1, crop.w * imageW);
  const sh = Math.max(1, crop.h * imageH);

  ctx.save();
  if (editable) ctx.filter = buildCssFilter(photo.edits);
  if (editable && photo.edits.flipH) {
    ctx.translate(width, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(image, sx, sy, sw, sh, 0, 0, width, height);
  ctx.restore();
  ctx.filter = 'none';

  if (editable && photo.edits.sharpen > 0) {
    applySharpen(ctx, width, height, photo.edits.sharpen);
  }

  if (editable) applyOverlays(ctx, width, height, photo.edits);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (value) => (value ? resolve(value) : reject(new Error('The image could not be encoded.'))),
      MIME[options.format],
      options.format === 'png' ? undefined : options.quality,
    );
  });

  const filename = `facet-${slugify(photo.name)}-${width}x${height}.${EXTENSION[options.format]}`;
  return { blob, width, height, filename };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
