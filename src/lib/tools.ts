import type { BackgroundPresetId, Edits, Photo, ToneSettings } from '../types';
import { buildCssFilter, loadImage, resultSource } from './image';

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Copies the ten tone values out of a photo's full edit state. */
export function toneOf(edits: Edits): ToneSettings {
  return {
    exposure: edits.exposure,
    contrast: edits.contrast,
    highlights: edits.highlights,
    shadows: edits.shadows,
    warmth: edits.warmth,
    tint: edits.tint,
    vibrance: edits.vibrance,
    fade: edits.fade,
    vignette: edits.vignette,
    sharpen: edits.sharpen,
  };
}

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('This device could not create the image canvas.');
  return [canvas, ctx];
}

function canvasToBlobUrl(
  canvas: HTMLCanvasElement,
  type = 'image/jpeg',
  quality = 0.93,
): Promise<string> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('The image could not be encoded.'));
          return;
        }
        resolve(URL.createObjectURL(blob));
      },
      type,
      type === 'image/png' ? undefined : quality,
    );
  });
}

async function srcToDataUrl(
  src: string,
  maxEdge: number,
  quality = 0.84,
): Promise<string> {
  const image = await loadImage(src);
  const srcW = image.naturalWidth || 1;
  const srcH = image.naturalHeight || 1;
  const scale = Math.min(1, maxEdge / Math.max(srcW, srcH));
  const w = Math.max(1, Math.round(srcW * scale));
  const h = Math.max(1, Math.round(srcH * scale));
  const [canvas, ctx] = makeCanvas(w, h);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, 0, 0, w, h);
  return canvas.toDataURL('image/jpeg', quality);
}

/** Small JPEG copy of the current photo for the AI provider. */
export async function downscaleForAi(photo: Photo, maxEdge = 768): Promise<string> {
  return srcToDataUrl(resultSource(photo, true), maxEdge);
}

/** Small JPEG copy of any image source, such as the face identity photo. */
export async function imageSrcForAi(src: string, maxEdge = 768): Promise<string> {
  return srcToDataUrl(src, maxEdge);
}

/** Turns a data URL from the image model into a local object URL. */
export async function dataUrlToBlobUrl(dataUrl: string): Promise<string> {
  const match = /^data:([^;,]+);base64,(.*)$/i.exec(dataUrl);
  if (!match) {
    const response = await fetch(dataUrl);
    return URL.createObjectURL(await response.blob());
  }
  const binary = atob(match[2]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return URL.createObjectURL(new Blob([bytes], { type: match[1] }));
}

/* ---------- Pixel helpers for local tool renders ---------- */

function autoLevels(data: Uint8ClampedArray, amount: number) {
  if (amount <= 0.01) return;
  const hist = new Uint32Array(256);
  const pixels = data.length / 4;
  for (let i = 0; i < data.length; i += 4) {
    const luma = (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8;
    hist[luma] += 1;
  }
  const lowTarget = pixels * 0.012;
  const highTarget = pixels * 0.988;
  let lo = 0;
  let hi = 255;
  let sum = 0;
  for (let i = 0; i < 256; i += 1) {
    sum += hist[i];
    if (sum >= lowTarget) {
      lo = i;
      break;
    }
  }
  sum = 0;
  for (let i = 0; i < 256; i += 1) {
    sum += hist[i];
    if (sum >= highTarget) {
      hi = i;
      break;
    }
  }
  if (hi - lo < 18) return;
  const span = 255 / (hi - lo);
  const mix = clamp(amount, 0, 1);
  for (let i = 0; i < data.length; i += 3) {
    for (let c = 0; c < 3; c += 1) {
      const value = data[i + c];
      const stretched = clamp((value - lo) * span, 0, 255);
      data[i + c] = value + (stretched - value) * mix;
    }
  }
}

/** Reduces isolated specks and thin scratches that stand out from neighbors. */
function despeckle(data: Uint8ClampedArray, width: number, height: number, mix: number) {
  if (mix <= 0.01) return;
  const src = new Uint8ClampedArray(data);
  const row = width * 4;
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const i = (y * width + x) * 4;
      for (let c = 0; c < 3; c += 1) {
        const value = src[i + c];
        const avg = (src[i - row + c] + src[i + row + c] + src[i - 4 + c] + src[i + 4 + c]) / 4;
        if (Math.abs(value - avg) > 24) {
          data[i + c] = value + (avg - value) * mix;
        }
      }
    }
  }
}

function smoothNoise(data: Uint8ClampedArray, width: number, height: number, mix: number) {
  if (mix <= 0.01) return;
  const src = new Uint8ClampedArray(data);
  const row = width * 4;
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const i = (y * width + x) * 4;
      for (let c = 0; c < 3; c += 1) {
        const value = src[i + c];
        const avg =
          (src[i - row + c] + src[i + row + c] + src[i - 4 + c] + src[i + 4 + c] + value * 2) / 6;
        data[i + c] = value + (avg - value) * mix;
      }
    }
  }
}

function sharpenPixels(data: Uint8ClampedArray, width: number, height: number, amount: number) {
  if (amount <= 0.01) return;
  const src = new Uint8ClampedArray(data);
  const row = width * 4;
  for (let y = 1; y < height - 1; y += 1) {
    const start = y * width + 1;
    const end = y * width + width - 1;
    for (let p = start; p < end; p += 1) {
      const i = p * 4;
      for (let c = 0; c < 3; c += 1) {
        const value = src[i + c];
        const avg = (src[i - row + c] + src[i + row + c] + src[i - 4 + c] + src[i + 4 + c]) / 4;
        data[i + c] = value + (value - avg) * amount;
      }
    }
  }
}

/** Warms faded black-and-white prints toward natural skin and paper tones. */
function colorizePixels(data: Uint8ClampedArray, mix: number) {
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const luma = 0.299 * r + 0.587 * g + 0.114 * b;
    const tr = clamp(luma * 1.08 + 14, 0, 255);
    const tg = clamp(luma * 1.01 + 6, 0, 255);
    const tb = clamp(luma * 0.86 + 2, 0, 255);
    data[i] = r + (tr - r) * mix;
    data[i + 1] = g + (tg - g) * mix;
    data[i + 2] = b + (tb - b) * mix;
  }
}

/* ---------- Local restore ---------- */

export interface RestorePlan {
  scratches: number;
  faceRecovery: number;
  sharpening: number;
  fade: number;
  colorize: boolean;
  texture: number;
}

export async function applyLocalRestore(
  photo: Photo,
  settings: RestorePlan,
  adjustments?: ToneSettings | null,
): Promise<{ url: string; width: number; height: number }> {
  const image = await loadImage(resultSource(photo, true));
  const srcW = image.naturalWidth || photo.width;
  const srcH = image.naturalHeight || photo.height;
  const scale = Math.min(1, 2048 / Math.max(srcW, srcH));
  const w = Math.max(1, Math.round(srcW * scale));
  const h = Math.max(1, Math.round(srcH * scale));
  const [canvas, ctx] = makeCanvas(w, h);

  if (adjustments) {
    const filterEdits = {
      ...adjustments,
      restored: false,
      enhanced: false,
      upscaled: false,
      faceSwapPreview: false,
      bgPreset: 'original',
    } as Edits;
    ctx.filter = buildCssFilter(filterEdits);
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, 0, 0, w, h);
  ctx.filter = 'none';

  const imageData = ctx.getImageData(0, 0, w, h);
  const data = imageData.data;

  autoLevels(data, (clamp(settings.fade, 0, 100) / 100) * 0.9);
  despeckle(data, w, h, (clamp(settings.scratches, 0, 100) / 100) * 0.8);
  smoothNoise(data, w, h, (clamp(100 - settings.texture, 0, 100) / 100) * 0.75);
  if (settings.colorize) colorizePixels(data, 0.6);
  sharpenPixels(
    data,
    w,
    h,
    (clamp(settings.sharpening, 0, 100) / 100) * 1.05 +
      (clamp(settings.faceRecovery, 0, 100) / 100) * 0.35,
  );

  ctx.putImageData(imageData, 0, 0);
  const url = await canvasToBlobUrl(canvas, 'image/jpeg', 0.93);
  return { url, width: w, height: h };
}

/* ---------- Local upscale ---------- */

export interface UpscalePlan {
  detail: number;
  denoise: number;
  faceEnhance: boolean;
}

export async function applyLocalUpscale(
  photo: Photo,
  settings: UpscalePlan,
): Promise<{ url: string; width: number; height: number }> {
  const image = await loadImage(resultSource(photo, true));
  const srcW = image.naturalWidth || photo.width;
  const srcH = image.naturalHeight || photo.height;
  const longEdge = Math.max(srcW, srcH);
  const scale = Math.min(Math.max(1, 3840 / longEdge), 6144 / longEdge);
  const w = Math.max(1, Math.round(srcW * scale));
  const h = Math.max(1, Math.round(srcH * scale));
  const [canvas, ctx] = makeCanvas(w, h);
  const detail = clamp(settings.detail, 0, 100);
  const denoise = clamp(settings.denoise, 0, 100);

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.filter = `contrast(${(1 + (detail / 100) * 0.06).toFixed(3)}) saturate(${(
    1 +
    (detail / 100) * 0.04
  ).toFixed(3)})`;
  ctx.drawImage(image, 0, 0, w, h);
  ctx.filter = 'none';

  if (denoise > 0.5) {
    const [blurCanvas, blurCtx] = makeCanvas(w, h);
    blurCtx.filter = `blur(${(0.6 + (denoise / 100) * 2).toFixed(2)}px)`;
    blurCtx.drawImage(canvas, 0, 0);
    ctx.globalAlpha = (denoise / 100) * 0.4;
    ctx.drawImage(blurCanvas, 0, 0);
    ctx.globalAlpha = 1;
  }

  if (detail > 0 || settings.faceEnhance) {
    const amount = (detail / 100) * 0.8 + (settings.faceEnhance ? 0.18 : 0);
    const imageData = ctx.getImageData(0, 0, w, h);
    sharpenPixels(imageData.data, w, h, amount);
    ctx.putImageData(imageData, 0, 0);
  }

  const url = await canvasToBlobUrl(canvas, 'image/jpeg', 0.95);
  return { url, width: w, height: h };
}

/* ---------- Local background replacement ---------- */

export interface BackgroundPlan {
  preset: BackgroundPresetId;
  feather: number;
  shadow: boolean;
}

export interface BackgroundBackdrop {
  label: string;
  image?: string;
  stops?: [string, string, string];
}

/** A soft oval mask that keeps the central subject. Used when the scene has
 * no clear backdrop edge to separate. */
function ellipseMask(w: number, h: number): Uint8Array {
  const mask = new Uint8Array(w * h);
  const cx = w * 0.5;
  const cy = h * 0.47;
  const rx = w * 0.37;
  const ry = h * 0.49;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const dx = (x - cx) / rx;
      const dy = (y - cy) / ry;
      mask[y * w + x] = dx * dx + dy * dy < 1 ? 0 : 255;
    }
  }
  return mask;
}

function buildBackgroundMask(data: Uint8ClampedArray, w: number, h: number): Uint8Array {
  // Sample border colors into a small palette (4x4x4 color buckets). A border
  // pixel that matches the palette can start the backdrop flood fill.
  const buckets = new Map<number, { count: number; r: number; g: number; b: number }>();
  const addSample = (idx: number) => {
    const p = idx * 4;
    const r = data[p];
    const g = data[p + 1];
    const b = data[p + 2];
    const key = ((r >> 6) << 4) | ((g >> 6) << 2) | (b >> 6);
    const entry = buckets.get(key);
    if (entry) {
      entry.count += 1;
      entry.r += r;
      entry.g += g;
      entry.b += b;
    } else {
      buckets.set(key, { count: 1, r, g, b });
    }
  };
  for (let x = 0; x < w; x += 2) {
    addSample(x);
    addSample((h - 1) * w + x);
  }
  for (let y = 0; y < h; y += 2) {
    addSample(y * w);
    addSample(y * w + w - 1);
  }
  const palette = [...buckets.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, 14)
    .map((entry) => ({
      r: entry.r / entry.count,
      g: entry.g / entry.count,
      b: entry.b / entry.count,
    }));

  const paletteToleranceSq = 54 * 54;
  const isBackdropColor = (p: number): boolean => {
    const r = data[p];
    const g = data[p + 1];
    const b = data[p + 2];
    for (const color of palette) {
      const dr = r - color.r;
      const dg = g - color.g;
      const db = b - color.b;
      if (dr * dr + dg * dg + db * db <= paletteToleranceSq) return true;
    }
    return false;
  };

  const mask = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0;
  let tail = 0;
  const stepToleranceSq = 24 * 24;

  const push = (idx: number) => {
    if (mask[idx] === 0) {
      mask[idx] = 255;
      queue[tail] = idx;
      tail += 1;
    }
  };

  for (let x = 0; x < w; x += 1) {
    if (isBackdropColor(x * 4)) push(x);
    if (isBackdropColor(((h - 1) * w + x) * 4)) push((h - 1) * w + x);
  }
  for (let y = 1; y < h - 1; y += 1) {
    if (isBackdropColor(y * w * 4)) push(y * w);
    if (isBackdropColor((y * w + w - 1) * 4)) push(y * w + w - 1);
  }

  while (head < tail) {
    const idx = queue[head];
    head += 1;
    const x = idx % w;
    const y = (idx / w) | 0;
    const p = idx * 4;
    const r = data[p];
    const g = data[p + 1];
    const b = data[p + 2];

    const check = (nx: number, ny: number) => {
      const nIdx = ny * w + nx;
      if (mask[nIdx] !== 0) return;
      const np = nIdx * 4;
      const dr = data[np] - r;
      const dg = data[np + 1] - g;
      const db = data[np + 2] - b;
      if (dr * dr + dg * dg + db * db > stepToleranceSq) return;
      if (!isBackdropColor(np)) return;
      push(nIdx);
    };

    if (x > 0) check(x - 1, y);
    if (x < w - 1) check(x + 1, y);
    if (y > 0) check(x, y - 1);
    if (y < h - 1) check(x, y + 1);
  }

  // If the flood fill removed too little or too much, fall back to a centered
  // oval subject mask. This keeps the result usable on busy scenes.
  const ratio = tail / (w * h);
  if (ratio < 0.04 || ratio > 0.72) return ellipseMask(w, h);
  return mask;
}

function featherMask(mask: Uint8Array, w: number, h: number, passes: number) {
  const temp = new Uint8Array(mask.length);
  for (let pass = 0; pass < passes; pass += 1) {
    for (let y = 0; y < h; y += 1) {
      const row = y * w;
      for (let x = 0; x < w; x += 1) {
        const left = mask[row + (x > 0 ? x - 1 : 0)];
        const right = mask[row + (x < w - 1 ? x + 1 : w - 1)];
        temp[row + x] = ((left + mask[row + x] + right) / 3) | 0;
      }
    }
    for (let y = 0; y < h; y += 1) {
      const up = (y > 0 ? y - 1 : 0) * w;
      const down = (y < h - 1 ? y + 1 : h - 1) * w;
      const row = y * w;
      for (let x = 0; x < w; x += 1) {
        const i = row + x;
        mask[i] = ((temp[up + x] + temp[i] + temp[down + x]) / 3) | 0;
      }
    }
  }
}

function drawCover(
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement,
  w: number,
  h: number,
) {
  const iw = image.naturalWidth || w;
  const ih = image.naturalHeight || h;
  const scale = Math.max(w / iw, h / ih);
  const dw = iw * scale;
  const dh = ih * scale;
  ctx.drawImage(image, (w - dw) / 2, (h - dh) / 2, dw, dh);
}

export async function applyLocalBackground(
  photo: Photo,
  settings: BackgroundPlan,
  backdrop: BackgroundBackdrop,
): Promise<{ url: string; width: number; height: number }> {
  const image = await loadImage(resultSource(photo, true));
  const srcW = image.naturalWidth || photo.width;
  const srcH = image.naturalHeight || photo.height;
  const scale = Math.min(1, 1600 / Math.max(srcW, srcH));
  const w = Math.max(1, Math.round(srcW * scale));
  const h = Math.max(1, Math.round(srcH * scale));

  const [, sourceCtx] = makeCanvas(w, h);
  sourceCtx.imageSmoothingEnabled = true;
  sourceCtx.imageSmoothingQuality = 'high';
  sourceCtx.drawImage(image, 0, 0, w, h);
  const sourceData = sourceCtx.getImageData(0, 0, w, h);

  const mask = buildBackgroundMask(sourceData.data, w, h);
  const passes = 1 + Math.round((clamp(settings.feather, 0, 100) / 100) * 3);
  featherMask(mask, w, h, passes);

  // Subject layer: source pixels with background alpha removed.
  const [subjectCanvas, subjectCtx] = makeCanvas(w, h);
  const subjectData = subjectCtx.createImageData(w, h);
  const src = sourceData.data;
  const out = subjectData.data;
  for (let i = 0; i < w * h; i += 1) {
    const p = i * 4;
    out[p] = src[p];
    out[p + 1] = src[p + 1];
    out[p + 2] = src[p + 2];
    out[p + 3] = 255 - mask[i];
  }
  subjectCtx.putImageData(subjectData, 0, 0);

  const [canvas, ctx] = makeCanvas(w, h);

  // New backdrop.
  if (backdrop.image) {
    try {
      const backdropImage = await loadImage(backdrop.image);
      drawCover(ctx, backdropImage, w, h);
    } catch {
      ctx.fillStyle = '#343d2e';
      ctx.fillRect(0, 0, w, h);
    }
  } else if (backdrop.stops) {
    const [c0, c1, c2] = backdrop.stops;
    const gradient = ctx.createRadialGradient(w * 0.4, h * 0.3, 0, w * 0.4, h * 0.3, Math.max(w, h) * 0.9);
    gradient.addColorStop(0, c0);
    gradient.addColorStop(0.58, c1);
    gradient.addColorStop(1, c2);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);
  } else {
    ctx.fillStyle = '#3a3a36';
    ctx.fillRect(0, 0, w, h);
  }

  if (settings.shadow) {
    const blur = Math.max(4, Math.round(Math.max(w, h) * 0.012));
    ctx.save();
    ctx.globalAlpha = 0.3;
    ctx.filter = `brightness(0) blur(${blur}px)`;
    ctx.drawImage(subjectCanvas, w * 0.008, h * 0.02);
    ctx.restore();
    ctx.filter = 'none';
  }

  ctx.drawImage(subjectCanvas, 0, 0);
  const url = await canvasToBlobUrl(canvas, 'image/jpeg', 0.93);
  return { url, width: w, height: h };
}
