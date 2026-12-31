import type {
  ColorizeSettings,
  ExpandSettings,
  RetouchSettings,
  SkyPresetId,
  SkySettings,
  StylePresetId,
  StyleSettings,
} from '../data';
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

interface ColorCluster {
  r: number;
  g: number;
  b: number;
  count: number;
}

/** Groups sampled pixels into coarse color buckets and keeps the common ones. */
function buildPalette(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  pick: (x: number, y: number) => boolean,
  maxClusters: number,
): ColorCluster[] {
  const buckets = new Map<number, { count: number; r: number; g: number; b: number }>();
  for (let y = 0; y < h; y += 2) {
    for (let x = 0; x < w; x += 2) {
      if (!pick(x, y)) continue;
      const p = (y * w + x) * 4;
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
    }
  }
  return [...buckets.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, maxClusters)
    .map((entry) => ({
      r: entry.r / entry.count,
      g: entry.g / entry.count,
      b: entry.b / entry.count,
      count: entry.count,
    }));
}

function nearestColorDistanceSq(
  r: number,
  g: number,
  b: number,
  palette: ColorCluster[],
): number {
  let best = Number.POSITIVE_INFINITY;
  for (const color of palette) {
    const dr = r - color.r;
    const dg = g - color.g;
    const db = b - color.b;
    const dist = dr * dr + dg * dg + db * db;
    if (dist < best) best = dist;
  }
  return best;
}

/**
 * Separates subject from backdrop using color models from the border and the
 * center, a mild center prior, majority smoothing, and connected regions.
 * Returns a mask where 255 is backdrop and 0 is subject.
 */
function buildBackgroundMask(data: Uint8ClampedArray, w: number, h: number): Uint8Array {
  const total = w * h;
  const margin = Math.max(2, Math.round(Math.min(w, h) * 0.05));
  // Backdrop colors come from the top and upper side edges. The bottom edge
  // is skipped because portraits often touch it with shoulders or clothing.
  const backgroundPalette = buildPalette(
    data,
    w,
    h,
    (x, y) =>
      y < margin || ((x < margin || x >= w - margin) && y < h * 0.78),
    14,
  );
  // Subject colors come from a tight center oval (usually the face or object).
  const foregroundPalette = buildPalette(
    data,
    w,
    h,
    (x, y) => {
      const dx = (x - w * 0.5) / (w * 0.26);
      const dy = (y - h * 0.44) / (h * 0.34);
      return dx * dx + dy * dy < 1;
    },
    14,
  );
  if (backgroundPalette.length === 0 || foregroundPalette.length === 0) {
    return ellipseMask(w, h);
  }

  let labels = new Uint8Array(total);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const p = (y * w + x) * 4;
      const r = data[p];
      const g = data[p + 1];
      const b = data[p + 2];
      const fgDist = nearestColorDistanceSq(r, g, b, foregroundPalette);
      const bgDist = nearestColorDistanceSq(r, g, b, backgroundPalette);
      const nx = (x - w * 0.5) / (w * 0.5);
      const ny = (y - h * 0.46) / (h * 0.54);
      const radius = Math.min(1, Math.hypot(nx, ny));
      const centerPull = (1 - radius) * (1 - radius) * 6500;
      const borderPull = radius * radius * 3200;
      // A center column that reaches the bottom keeps neck, torso, and clothing
      // even when their colors are close to the backdrop.
      const bottomRamp = Math.min(1, Math.max(0, (y / h - 0.55) / 0.45));
      // The protective column starts narrow (neck) and widens near the bottom
      // (torso), so it does not pull in backdrop gaps beside the neck.
      const offset = Math.abs(x - w * 0.5) / w;
      const bandHalf = 0.13 + 0.38 * bottomRamp * bottomRamp * bottomRamp;
      const bottomBand = Math.max(0, 1 - offset / bandHalf);
      const bottomPull = bottomRamp * bottomBand * 8000;
      labels[y * w + x] = fgDist + borderPull <= bgDist + centerPull + bottomPull ? 1 : 0;
    }
  }

  // Majority smoothing closes speckles and small gaps.
  for (let pass = 0; pass < 2; pass += 1) {
    const next = new Uint8Array(total);
    for (let y = 1; y < h - 1; y += 1) {
      for (let x = 1; x < w - 1; x += 1) {
        const row = y * w + x;
        const votes =
          labels[row - w - 1] +
          labels[row - w] +
          labels[row - w + 1] +
          labels[row - 1] +
          labels[row] +
          labels[row + 1] +
          labels[row + w - 1] +
          labels[row + w] +
          labels[row + w + 1];
        next[row] = votes >= 5 ? 1 : 0;
      }
    }
    labels = next;
  }

  // Keep the connected foreground region that covers the center.
  const visited = new Uint8Array(total);
  let bestComp: number[] = [];
  let centerComp: number[] | null = null;
  const centerIdx = Math.floor(h * 0.48) * w + Math.floor(w * 0.5);
  const stack = new Int32Array(total);
  for (let start = 0; start < total; start += 1) {
    if (labels[start] !== 1 || visited[start]) continue;
    let top = 0;
    stack[top] = start;
    top += 1;
    visited[start] = 1;
    const comp: number[] = [];
    let touchesCenter = false;
    while (top > 0) {
      top -= 1;
      const idx = stack[top];
      comp.push(idx);
      if (idx === centerIdx) touchesCenter = true;
      const x = idx % w;
      const y = (idx / w) | 0;
      const push = (nextIdx: number) => {
        if (labels[nextIdx] === 1 && !visited[nextIdx]) {
          visited[nextIdx] = 1;
          stack[top] = nextIdx;
          top += 1;
        }
      };
      if (x > 0) push(idx - 1);
      if (x < w - 1) push(idx + 1);
      if (y > 0) push(idx - w);
      if (y < h - 1) push(idx + w);
    }
    if (touchesCenter) centerComp = comp;
    if (comp.length > bestComp.length) bestComp = comp;
  }
  const chosen =
    centerComp && centerComp.length >= bestComp.length * 0.35 ? centerComp : bestComp;
  const fg = new Uint8Array(total);
  for (const idx of chosen) fg[idx] = 1;

  // Fill holes inside the subject: non-subject pixels not connected to border.
  const outside = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;
  const markBackdrop = (idx: number) => {
    if (fg[idx] === 0 && outside[idx] === 0) {
      outside[idx] = 1;
      queue[tail] = idx;
      tail += 1;
    }
  };
  for (let x = 0; x < w; x += 1) {
    markBackdrop(x);
    markBackdrop((h - 1) * w + x);
  }
  for (let y = 1; y < h - 1; y += 1) {
    markBackdrop(y * w);
    markBackdrop(y * w + w - 1);
  }
  while (head < tail) {
    const idx = queue[head];
    head += 1;
    const x = idx % w;
    const y = (idx / w) | 0;
    if (x > 0) markBackdrop(idx - 1);
    if (x < w - 1) markBackdrop(idx + 1);
    if (y > 0) markBackdrop(idx - w);
    if (y < h - 1) markBackdrop(idx + w);
  }
  let fgCount = 0;
  for (let i = 0; i < total; i += 1) {
    if (fg[i] === 0 && outside[i] === 0) fg[i] = 1;
    if (fg[i] === 1) fgCount += 1;
  }
  const ratio = fgCount / total;
  if (ratio < 0.035 || ratio > 0.95) return ellipseMask(w, h);

  const mask = new Uint8Array(total);
  for (let i = 0; i < total; i += 1) mask[i] = fg[i] === 1 ? 0 : 255;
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

  // Segment at a low resolution for speed, then scale the mask up smoothly.
  const segScale = Math.min(1, 224 / Math.max(w, h));
  const segW = Math.max(8, Math.round(w * segScale));
  const segH = Math.max(8, Math.round(h * segScale));
  const [, segCtx] = makeCanvas(segW, segH);
  segCtx.imageSmoothingEnabled = true;
  segCtx.imageSmoothingQuality = 'high';
  segCtx.drawImage(image, 0, 0, segW, segH);
  const segData = segCtx.getImageData(0, 0, segW, segH).data;
  const lowMask = buildBackgroundMask(segData, segW, segH);

  const [maskSmall, maskSmallCtx] = makeCanvas(segW, segH);
  const maskImage = maskSmallCtx.createImageData(segW, segH);
  for (let i = 0; i < segW * segH; i += 1) {
    const p = i * 4;
    const value = lowMask[i];
    maskImage.data[p] = value;
    maskImage.data[p + 1] = value;
    maskImage.data[p + 2] = value;
    maskImage.data[p + 3] = 255;
  }
  maskSmallCtx.putImageData(maskImage, 0, 0);
  const [, maskCtx] = makeCanvas(w, h);
  maskCtx.imageSmoothingEnabled = true;
  maskCtx.imageSmoothingQuality = 'high';
  maskCtx.drawImage(maskSmall, 0, 0, w, h);
  const maskPixels = maskCtx.getImageData(0, 0, w, h).data;
  const mask = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i += 1) mask[i] = maskPixels[i * 4];
  const passes = 1 + Math.round((clamp(settings.feather, 0, 100) / 100) * 2);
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

/* ---------- Local portrait retouch ---------- */

export async function applyLocalRetouch(
  photo: Photo,
  settings: RetouchSettings,
): Promise<{ url: string; width: number; height: number }> {
  const image = await loadImage(resultSource(photo, true));
  const srcW = image.naturalWidth || photo.width;
  const srcH = image.naturalHeight || photo.height;
  const scale = Math.min(1, 1600 / Math.max(srcW, srcH));
  const w = Math.max(1, Math.round(srcW * scale));
  const h = Math.max(1, Math.round(srcH * scale));
  const [canvas, ctx] = makeCanvas(w, h);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.filter = `brightness(${(1 + (settings.tone / 100) * 0.05).toFixed(3)}) contrast(${(
    1 + (settings.eyes / 100) * 0.04
  ).toFixed(3)})`;
  ctx.drawImage(image, 0, 0, w, h);
  ctx.filter = 'none';

  const skin = clamp(settings.skin, 0, 100) / 100;
  if (skin > 0.01) {
    const [softCanvas, softCtx] = makeCanvas(w, h);
    softCtx.filter = `blur(${(1 + skin * 2.4).toFixed(2)}px) brightness(1.02)`;
    softCtx.drawImage(canvas, 0, 0);
    ctx.globalAlpha = skin * 0.42;
    ctx.drawImage(softCanvas, 0, 0);
    ctx.globalAlpha = 1;
  }

  const data = ctx.getImageData(0, 0, w, h);
  const pixels = data.data;
  const blemish = clamp(settings.blemish, 0, 100) / 100;
  if (blemish > 0.01) despeckle(pixels, w, h, blemish * 0.35);
  const clarity = (clamp(settings.eyes, 0, 100) / 100) * 0.45 + skin * 0.12;
  if (clarity > 0.01) sharpenPixels(pixels, w, h, clarity);
  ctx.putImageData(data, 0, 0);
  const url = await canvasToBlobUrl(canvas, 'image/jpeg', 0.94);
  return { url, width: w, height: h };
}

/* ---------- Local colorize ---------- */

export async function applyLocalColorize(
  photo: Photo,
  settings: ColorizeSettings,
): Promise<{ url: string; width: number; height: number }> {
  const image = await loadImage(resultSource(photo, true));
  const srcW = image.naturalWidth || photo.width;
  const srcH = image.naturalHeight || photo.height;
  const scale = Math.min(1, 1800 / Math.max(srcW, srcH));
  const w = Math.max(1, Math.round(srcW * scale));
  const h = Math.max(1, Math.round(srcH * scale));
  const [canvas, ctx] = makeCanvas(w, h);
  ctx.drawImage(image, 0, 0, w, h);
  const imageData = ctx.getImageData(0, 0, w, h);
  const data = imageData.data;
  const mix = clamp(settings.strength, 0, 100) / 100;
  const warm = clamp(settings.warmth, -100, 100) / 100;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const luma = 0.299 * r + 0.587 * g + 0.114 * b;
    const shadow = (1 - luma / 255) * 16;
    let tr = luma * 1.06 + 10;
    let tg = luma * 1.0 + 5;
    let tb = luma * 0.9 + 3;
    if (settings.mood === 'warm') {
      tr += 14;
      tg += 4;
      tb -= 10;
    } else if (settings.mood === 'cool') {
      tr -= 10;
      tg += 3;
      tb += 16;
    }
    tr += shadow * (0.35 + warm * 0.5);
    tg += shadow * 0.12;
    tb -= shadow * (0.25 + warm * 0.35);
    data[i] = clamp(r + (clamp(tr + warm * 12, 0, 255) - r) * mix, 0, 255);
    data[i + 1] = clamp(g + (clamp(tg + warm * 3, 0, 255) - g) * mix, 0, 255);
    data[i + 2] = clamp(b + (clamp(tb - warm * 10, 0, 255) - b) * mix, 0, 255);
  }
  ctx.putImageData(imageData, 0, 0);
  const url = await canvasToBlobUrl(canvas, 'image/jpeg', 0.94);
  return { url, width: w, height: h };
}

/* ---------- Local sky replacement ---------- */

const SKY_STOPS: Record<SkyPresetId, [string, string, string]> = {
  blue: ['#6da7de', '#9dc4e8', '#dce8f3'],
  sunset: ['#f0a05a', '#d86a63', '#6b3e66'],
  dramatic: ['#3a4350', '#68727e', '#c3c9cf'],
  starry: ['#0b1530', '#14264d', '#27406e'],
};

function hexToRgb(hex: string): [number, number, number] {
  const value = hex.replace('#', '');
  return [
    parseInt(value.slice(0, 2), 16),
    parseInt(value.slice(2, 4), 16),
    parseInt(value.slice(4, 6), 16),
  ];
}

export async function applyLocalSky(
  photo: Photo,
  settings: SkySettings,
): Promise<{ url: string; width: number; height: number }> {
  const image = await loadImage(resultSource(photo, true));
  const srcW = image.naturalWidth || photo.width;
  const srcH = image.naturalHeight || photo.height;
  const scale = Math.min(1, 1600 / Math.max(srcW, srcH));
  const w = Math.max(1, Math.round(srcW * scale));
  const h = Math.max(1, Math.round(srcH * scale));
  const [canvas, ctx] = makeCanvas(w, h);
  ctx.drawImage(image, 0, 0, w, h);
  const imageData = ctx.getImageData(0, 0, w, h);
  const data = imageData.data;
  const [c0, c1, c2] = SKY_STOPS[settings.preset].map(hexToRgb);
  const opacity = clamp(settings.opacity, 0, 100) / 100;
  const horizon = 0.58;
  for (let y = 0; y < h; y += 1) {
    const t = clamp(y / (h * horizon), 0, 1);
    const a = t < 0.55 ? c0 : t < 0.82 ? c1 : c2;
    const b = t < 0.55 ? c1 : c2;
    const local = t < 0.55 ? t / 0.55 : t < 0.82 ? (t - 0.55) / 0.27 : (t - 0.82) / 0.18;
    const sr = a[0] + (b[0] - a[0]) * local;
    const sg = a[1] + (b[1] - a[1]) * local;
    const sb = a[2] + (b[2] - a[2]) * local;
    for (let x = 0; x < w; x += 1) {
      const i = (y * w + x) * 4;
      const r = data[i];
      const g = data[i + 1];
      const blue = data[i + 2];
      const luma = 0.299 * r + 0.587 * g + 0.114 * blue;
      const heightFade = clamp((horizon - y / h) / 0.22, 0, 1);
      const colorMatch = clamp((luma - 60) / 130, 0, 1) * 0.65 + clamp((blue - r + 30) / 120, 0, 1) * 0.35;
      let alpha = opacity * heightFade * Math.pow(colorMatch, 0.75);
      let tr = sr;
      let tg = sg;
      let tb = sb;
      if (settings.preset === 'starry') {
        const hash = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
        const star = hash - Math.floor(hash);
        if (star > 0.996) {
          tr = 245;
          tg = 247;
          tb = 255;
          alpha = Math.min(1, alpha + 0.5 * heightFade);
        }
      }
      data[i] = clamp(r + (tr - r) * alpha, 0, 255);
      data[i + 1] = clamp(g + (tg - g) * alpha, 0, 255);
      data[i + 2] = clamp(blue + (tb - blue) * alpha, 0, 255);
    }
  }
  ctx.putImageData(imageData, 0, 0);
  const url = await canvasToBlobUrl(canvas, 'image/jpeg', 0.93);
  return { url, width: w, height: h };
}

/* ---------- Local art styles ---------- */

function posterize(data: Uint8ClampedArray, levels: number) {
  const step = 255 / Math.max(1, levels - 1);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = Math.round(data[i] / step) * step;
    data[i + 1] = Math.round(data[i + 1] / step) * step;
    data[i + 2] = Math.round(data[i + 2] / step) * step;
  }
}

const STYLE_FILTERS: Record<StylePresetId, string> = {
  oil: 'saturate(1.3) contrast(1.12) brightness(1.02)',
  watercolor: 'saturate(1.18) contrast(0.95) brightness(1.06)',
  anime: 'saturate(1.55) contrast(1.18) brightness(1.03)',
  noir: 'grayscale(1) contrast(1.5) brightness(0.96)',
  vintage: 'sepia(0.55) contrast(0.92) saturate(0.82) brightness(1.04)',
  cyberpunk: 'saturate(1.5) contrast(1.2) hue-rotate(-18deg)',
};

export async function applyLocalStyle(
  photo: Photo,
  settings: StyleSettings,
): Promise<{ url: string; width: number; height: number }> {
  const image = await loadImage(resultSource(photo, true));
  const srcW = image.naturalWidth || photo.width;
  const srcH = image.naturalHeight || photo.height;
  const scale = Math.min(1, 1600 / Math.max(srcW, srcH));
  const w = Math.max(1, Math.round(srcW * scale));
  const h = Math.max(1, Math.round(srcH * scale));
  const [base, baseCtx] = makeCanvas(w, h);
  baseCtx.drawImage(image, 0, 0, w, h);
  const [styled, styledCtx] = makeCanvas(w, h);
  styledCtx.imageSmoothingEnabled = true;
  styledCtx.imageSmoothingQuality = 'high';
  styledCtx.filter = STYLE_FILTERS[settings.preset];
  if (settings.preset === 'watercolor' || settings.preset === 'oil') {
    styledCtx.filter += ` blur(${settings.preset === 'watercolor' ? 1.6 : 0.8}px)`;
  }
  styledCtx.drawImage(image, 0, 0, w, h);
  styledCtx.filter = 'none';
  if (settings.preset === 'anime') {
    const imageData = styledCtx.getImageData(0, 0, w, h);
    posterize(imageData.data, 7);
    styledCtx.putImageData(imageData, 0, 0);
  } else if (settings.preset === 'oil') {
    const imageData = styledCtx.getImageData(0, 0, w, h);
    posterize(imageData.data, 18);
    styledCtx.putImageData(imageData, 0, 0);
  } else if (settings.preset === 'cyberpunk') {
    const gradient = styledCtx.createLinearGradient(0, 0, w, h);
    gradient.addColorStop(0, 'rgba(0, 220, 255, 0.16)');
    gradient.addColorStop(1, 'rgba(255, 0, 170, 0.18)');
    styledCtx.fillStyle = gradient;
    styledCtx.fillRect(0, 0, w, h);
  } else if (settings.preset === 'vintage') {
    const gradient = styledCtx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.25, w / 2, h / 2, Math.max(w, h) * 0.72);
    gradient.addColorStop(0, 'rgba(0,0,0,0)');
    gradient.addColorStop(1, 'rgba(20, 12, 4, 0.3)');
    styledCtx.fillStyle = gradient;
    styledCtx.fillRect(0, 0, w, h);
  }
  const strength = clamp(settings.strength, 0, 100) / 100;
  baseCtx.globalAlpha = strength;
  baseCtx.drawImage(styled, 0, 0);
  baseCtx.globalAlpha = 1;
  const url = await canvasToBlobUrl(base, 'image/jpeg', 0.93);
  return { url, width: w, height: h };
}

/* ---------- Local expand (outpaint) ---------- */

const EXPAND_RATIO_VALUES: Record<ExpandSettings['ratio'], number> = {
  '16:9': 16 / 9,
  '1:1': 1,
  '4:5': 0.8,
  '3:2': 1.5,
};

export function expandDimensions(width: number, height: number, ratio: ExpandSettings['ratio']) {
  const target = EXPAND_RATIO_VALUES[ratio];
  const srcRatio = width / Math.max(1, height);
  let w = width;
  let h = height;
  if (target > srcRatio) w = Math.round(height * target);
  else h = Math.round(width / target);
  const long = Math.max(w, h);
  if (long > 3200) {
    const scale = 3200 / long;
    w = Math.round(w * scale);
    h = Math.round(h * scale);
  }
  return { width: Math.max(1, w), height: Math.max(1, h) };
}

export async function applyLocalExpand(
  photo: Photo,
  settings: ExpandSettings,
): Promise<{ url: string; width: number; height: number }> {
  const image = await loadImage(resultSource(photo, true));
  const srcW = image.naturalWidth || photo.width;
  const srcH = image.naturalHeight || photo.height;
  const { width: w, height: h } = expandDimensions(srcW, srcH, settings.ratio);
  const [canvas, ctx] = makeCanvas(w, h);
  // Fill the new area with a blurred, darkened copy of the photo, then place
  // the full sharp photo centered and contained so no source pixel is cropped.
  ctx.save();
  ctx.filter = 'blur(22px) brightness(0.72) saturate(0.9)';
  drawCover(ctx, image, w, h);
  ctx.restore();
  ctx.filter = 'none';
  const scale = Math.min(w / srcW, h / srcH);
  const dw = srcW * scale;
  const dh = srcH * scale;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, (w - dw) / 2, (h - dh) / 2, dw, dh);
  // Soft edge blend around the original frame.
  const edge = 0.04;
  const gradient = ctx.createLinearGradient(0, 0, w, 0);
  gradient.addColorStop(0, 'rgba(0,0,0,0.18)');
  gradient.addColorStop(edge, 'rgba(0,0,0,0)');
  gradient.addColorStop(1 - edge, 'rgba(0,0,0,0)');
  gradient.addColorStop(1, 'rgba(0,0,0,0.18)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, w, h);
  const url = await canvasToBlobUrl(canvas, 'image/jpeg', 0.93);
  return { url, width: w, height: h };
}
