export type ToolId =
  | 'edit'
  | 'enhance'
  | 'retouch'
  | 'canvas'
  | 'style'
  | 'sky'
  | 'colorize'
  | 'expand'
  | 'face'
  | 'restore'
  | 'upscale'
  | 'background';

export type BackgroundPresetId = 'original' | 'sand' | 'olive' | 'clay' | 'dusk';

export interface ToneSettings {
  exposure: number;
  contrast: number;
  highlights: number;
  shadows: number;
  warmth: number;
  tint: number;
  vibrance: number;
  fade: number;
  vignette: number;
  sharpen: number;
}

export interface Edits extends ToneSettings {
  restored: boolean;
  enhanced: boolean;
  upscaled: boolean;
  faceSwapPreview: boolean;
  bgPreset: BackgroundPresetId;
  /** Label for a result from an AI image tool (Retouch, Style, Sky, etc.). */
  effect: string | null;
  /** Crop rectangle in normalized source coordinates (0 to 1). */
  cropX: number;
  cropY: number;
  cropW: number;
  cropH: number;
  flipH: boolean;
}

export type PhotoKind = 'portrait' | 'archive' | 'source' | 'import';

export interface Photo {
  id: string;
  name: string;
  subtitle: string;
  src: string;
  /** Result image from an AI image model or a local tool render. */
  aiSrc?: string;
  width: number;
  height: number;
  kind: PhotoKind;
  edits: Edits;
}

export interface FaceSource {
  id: string;
  name: string;
  subtitle: string;
  src: string;
}

export interface HistogramData {
  r: number[];
  g: number[];
  b: number[];
}

export type ExportFormat = 'jpeg' | 'png' | 'webp';
export type ExportResolution = 'original' | '4k' | '2x';

export type ModalId = 'phone' | 'export' | 'settings' | null;

export interface ToastMessage {
  id: number;
  tone: 'ok' | 'info' | 'warn';
  text: string;
}

export interface JobState {
  title: string;
  step: string;
  progress: number;
  kicker: string;
  hint: string;
}
