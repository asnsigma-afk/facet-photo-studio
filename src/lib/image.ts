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
  const exposure = 1 + (edits.exposure / 100) * 0.42;
  const contrast = 1 + (edits.contrast / 100) * 0.48;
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
  return (
    edits.exposure !== 0 ||
    edits.contrast !== 0 ||
    edits.warmth !== 0 ||
    edits.vibrance !== 0 ||
    edits.sharpen !== 0
  );
}

export function resultSource(photo: Photo, includeEdits: boolean): string {
  if (includeEdits && photo.edits.restored && photo.restoredSrc) return photo.restoredSrc;
  return photo.src;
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

export async function computeHistogram(src: string, filter = 'none'): Promise<HistogramData | null> {
  try {
    const image = await loadImage(src);
    const size = 120;
    const canvas = document.createElement('canvas');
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

  if (longEdge * scale > MAX_LONG_EDGE) scale = MAX_LONG_EDGE / longEdge;

  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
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
  const k = (amount / 100) * 0.5;
  const center = 1 + 4 * k;
  const source = ctx.getImageData(0, 0, width, height);
  const input = source.data;
  const output = new Uint8ClampedArray(input);

  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const i = (y * width + x) * 4;
      const up = i - width * 4;
      const down = i + width * 4;
      for (let c = 0; c < 3; c += 1) {
        output[i + c] = clamp(
          center * input[i + c] -
            k * (input[up + c] + input[down + c] + input[i - 4 + c] + input[i + 4 + c]),
          0,
          255,
        );
      }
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
  const { width, height } = targetDimensions(photo.width, photo.height, options.resolution);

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

  const editable = options.includeEdits;
  if (editable) ctx.filter = buildCssFilter(photo.edits);
  ctx.drawImage(image, 0, 0, width, height);
  ctx.filter = 'none';

  if (editable && photo.edits.sharpen > 0) {
    applySharpen(ctx, width, height, photo.edits.sharpen);
  }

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
