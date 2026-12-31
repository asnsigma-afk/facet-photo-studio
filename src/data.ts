import {
  Brush,
  CloudSun,
  Expand,
  History,
  Image as ImageIcon,
  Maximize2,
  MessageSquareText,
  Palette,
  ScanFace,
  SlidersHorizontal,
  Sparkles,
  WandSparkles,
  type LucideIcon,
} from 'lucide-react';
import type { BackgroundPresetId, Edits, FaceSource, Photo, ToneSettings, ToolId } from './types';

const asset = (file: string) => `${import.meta.env.BASE_URL}samples/${file}`;

export function neutralEdits(): Edits {
  return {
    exposure: 0,
    contrast: 0,
    highlights: 0,
    shadows: 0,
    warmth: 0,
    tint: 0,
    vibrance: 0,
    fade: 0,
    vignette: 0,
    sharpen: 0,
    restored: false,
    enhanced: false,
    upscaled: false,
    faceSwapPreview: false,
    bgPreset: 'original',
    effect: null,
    cropX: 0,
    cropY: 0,
    cropW: 1,
    cropH: 1,
    flipH: false,
  };
}

export interface CropPreset {
  id: string;
  label: string;
  /** Width / height. null means the original photo aspect. */
  ratio: number | null;
}

export const CROP_PRESETS: CropPreset[] = [
  { id: 'original', label: 'Original', ratio: null },
  { id: 'square', label: '1:1', ratio: 1 },
  { id: 'portrait', label: '4:5', ratio: 0.8 },
  { id: 'classic', label: '3:2', ratio: 1.5 },
  { id: 'wide', label: '16:9', ratio: 16 / 9 },
];

export const SAMPLE_PHOTOS: Photo[] = [
  {
    id: 'anya',
    name: 'Anya at golden hour',
    subtitle: 'Golden hour · portrait',
    src: asset('anya.jpg'),
    width: 880,
    height: 1184,
    kind: 'portrait',
    edits: {
      ...neutralEdits(),
      exposure: 4,
      contrast: 7,
      warmth: 5,
      vibrance: 8,
      sharpen: 18,
    },
  },
  {
    id: 'elias',
    name: 'Elias, 1948',
    subtitle: 'Archive print · damaged',
    src: asset('elias-1948.jpg'),
    width: 880,
    height: 1184,
    kind: 'archive',
    edits: neutralEdits(),
  },
  {
    id: 'amara',
    name: 'Amara, studio test',
    subtitle: 'Source identity · terracotta',
    src: asset('amara.jpg'),
    width: 880,
    height: 1184,
    kind: 'source',
    edits: neutralEdits(),
  },
];

export const FACE_SOURCES: FaceSource[] = [
  {
    id: 'amara-face',
    name: 'Amara',
    subtitle: 'Studio reference',
    src: asset('amara.jpg'),
  },
];

export type ToolStatus = 'local' | 'ai' | 'hybrid';

export interface ToolDefinition {
  id: ToolId;
  label: string;
  title: string;
  blurb: string;
  icon: LucideIcon;
  status: ToolStatus;
  statusLabel: string;
}

export const TOOLS: ToolDefinition[] = [
  {
    id: 'edit',
    label: 'Edit',
    title: 'Shape the frame.',
    blurb: 'Refine light and color by hand, try a saved look, or describe the change you want.',
    icon: SlidersHorizontal,
    status: 'local',
    statusLabel: 'Local + AI',
  },
  {
    id: 'enhance',
    label: 'Enhance',
    title: 'Bring the frame to life.',
    blurb: 'Balance light, color, and detail. Fine skin texture stays protected.',
    icon: Sparkles,
    status: 'hybrid',
    statusLabel: 'AI + local',
  },
  {
    id: 'retouch',
    label: 'Retouch',
    title: 'Clean skin. Keep the texture.',
    blurb: 'Soften skin, calm blemishes, brighten eyes, and even tone without changing identity.',
    icon: WandSparkles,
    status: 'hybrid',
    statusLabel: 'AI + local',
  },
  {
    id: 'canvas',
    label: 'Prompt',
    title: 'Ask for any change.',
    blurb: 'Describe anything: remove an object, add light, change clothes, or build a new scene.',
    icon: MessageSquareText,
    status: 'ai',
    statusLabel: 'AI image model',
  },
  {
    id: 'style',
    label: 'Style',
    title: 'Turn the photo into art.',
    blurb: 'Restyle the whole frame as oil paint, watercolor, anime, noir, vintage, or cyberpunk.',
    icon: Brush,
    status: 'hybrid',
    statusLabel: 'AI + local',
  },
  {
    id: 'sky',
    label: 'Sky',
    title: 'Change the sky. Keep the ground.',
    blurb: 'Swap the sky for clear blue, sunset, a storm, or a starry night with matched edges.',
    icon: CloudSun,
    status: 'hybrid',
    statusLabel: 'AI + local',
  },
  {
    id: 'colorize',
    label: 'Colorize',
    title: 'Bring old prints into color.',
    blurb: 'Add natural, restrained color to black-and-white and faded photos while keeping detail.',
    icon: Palette,
    status: 'hybrid',
    statusLabel: 'AI + local',
  },
  {
    id: 'expand',
    label: 'Expand',
    title: 'Open up the frame.',
    blurb: 'Extend the scene to a wider or taller ratio with matched light, edges, and background.',
    icon: Expand,
    status: 'hybrid',
    statusLabel: 'AI + local',
  },
  {
    id: 'face',
    label: 'Face swap',
    title: 'Swap the face. Keep the person.',
    blurb: 'Bring in a new identity while the pose, expression, and head shape stay put.',
    icon: ScanFace,
    status: 'ai',
    statusLabel: 'AI image model',
  },
  {
    id: 'restore',
    label: 'Restore',
    title: 'Give old photos another life.',
    blurb: 'Repair creases, scratches, and fading. Then bring back natural facial detail.',
    icon: History,
    status: 'hybrid',
    statusLabel: 'AI + local',
  },
  {
    id: 'upscale',
    label: 'Upscale',
    title: 'More pixels. Real detail.',
    blurb: 'Resize to 4K with edge-aware detail reconstruction for print and large screens.',
    icon: Maximize2,
    status: 'hybrid',
    statusLabel: 'AI + local',
  },
  {
    id: 'background',
    label: 'Background',
    title: 'Change the scene. Keep the subject.',
    blurb: 'Lift the subject off the original backdrop and set it in a new space.',
    icon: ImageIcon,
    status: 'hybrid',
    statusLabel: 'AI + local',
  },
];

export interface LookPreset {
  id: string;
  name: string;
  note: string;
  swatch: string;
  edits: ToneSettings;
}

export const LOOK_PRESETS: LookPreset[] = [
  {
    id: 'natural',
    name: 'Natural',
    note: 'True to the capture',
    swatch: 'linear-gradient(135deg, #6f7461 0%, #d8c7a8 55%, #5a4b3f 100%)',
    edits: {
      exposure: 0,
      contrast: 0,
      highlights: 0,
      shadows: 0,
      warmth: 0,
      tint: 0,
      vibrance: 0,
      fade: 0,
      vignette: 0,
      sharpen: 8,
    },
  },
  {
    id: 'golden',
    name: 'Golden hour',
    note: 'Warm, open light',
    swatch: 'linear-gradient(135deg, #8a542a 0%, #f2b35e 55%, #5e3a36 100%)',
    edits: {
      exposure: 4,
      contrast: 8,
      highlights: 5,
      shadows: 8,
      warmth: 18,
      tint: 3,
      vibrance: 12,
      fade: 5,
      vignette: 8,
      sharpen: 10,
    },
  },
  {
    id: 'soft',
    name: 'Soft portrait',
    note: 'Gentle contrast, quiet color',
    swatch: 'linear-gradient(135deg, #b99a8a 0%, #f0d3c0 55%, #78635e 100%)',
    edits: {
      exposure: 5,
      contrast: -8,
      highlights: -6,
      shadows: 10,
      warmth: 7,
      tint: 2,
      vibrance: -4,
      fade: 8,
      vignette: 6,
      sharpen: 0,
    },
  },
  {
    id: 'moody',
    name: 'Moody film',
    note: 'Deep shadows, cool cast',
    swatch: 'linear-gradient(135deg, #1d2a2f 0%, #53636a 55%, #2c2522 100%)',
    edits: {
      exposure: -6,
      contrast: 18,
      highlights: -8,
      shadows: -10,
      warmth: -8,
      tint: -3,
      vibrance: -10,
      fade: 4,
      vignette: 24,
      sharpen: 12,
    },
  },
  {
    id: 'mono',
    name: 'Clean mono',
    note: 'Neutral black and white',
    swatch: 'linear-gradient(135deg, #1c1c1c 0%, #c9c9c4 55%, #3a3a38 100%)',
    edits: {
      exposure: 2,
      contrast: 14,
      highlights: 4,
      shadows: 0,
      warmth: 0,
      tint: 0,
      vibrance: -100,
      fade: 0,
      vignette: 10,
      sharpen: 12,
    },
  },
  {
    id: 'crisp',
    name: 'Studio crisp',
    note: 'Clean contrast and detail',
    swatch: 'linear-gradient(135deg, #273a45 0%, #b8c8d2 55%, #4d5860 100%)',
    edits: {
      exposure: 2,
      contrast: 10,
      highlights: 4,
      shadows: -2,
      warmth: -2,
      tint: 0,
      vibrance: 6,
      fade: 0,
      vignette: 4,
      sharpen: 26,
    },
  },
];

export interface BackgroundPreset {
  id: BackgroundPresetId;
  label: string;
  note: string;
  image?: string;
  color?: string;
  /** Three gradient stops used by the canvas compositor. */
  stops?: [string, string, string];
}

export const BACKGROUND_PRESETS: BackgroundPreset[] = [
  {
    id: 'original',
    label: 'Original',
    note: 'Keep the current scene',
  },
  {
    id: 'sand',
    label: 'Sand studio',
    note: 'Warm plaster, leaf shadow',
    image: asset('backdrop-sand.jpg'),
  },
  {
    id: 'olive',
    label: 'Deep olive',
    note: 'Quiet, painterly green',
    color: 'radial-gradient(circle at 35% 28%, #5a6450 0%, #343d2e 58%, #1d241a 100%)',
    stops: ['#5a6450', '#343d2e', '#1d241a'],
  },
  {
    id: 'clay',
    label: 'Fired clay',
    note: 'Soft terracotta sweep',
    color: 'radial-gradient(circle at 50% 34%, #b8755b 0%, #8d5341 62%, #5f352a 100%)',
    stops: ['#b8755b', '#8d5341', '#5f352a'],
  },
  {
    id: 'dusk',
    label: 'Blue hour',
    note: 'Cool twilight gradient',
    color: 'linear-gradient(160deg, #7085a4 0%, #33435f 55%, #1a2236 100%)',
    stops: ['#7085a4', '#33435f', '#1a2236'],
  },
];

export const ENHANCE_PRESET: ToneSettings = {
  exposure: 4,
  contrast: 10,
  highlights: -4,
  shadows: 6,
  warmth: 3,
  tint: 0,
  vibrance: 12,
  fade: 0,
  vignette: 4,
  sharpen: 28,
};

export interface EnhanceSettings {
  protectSkin: boolean;
}

export interface FaceSettings {
  identity: number;
  blend: number;
  skinTone: number;
  texture: number;
  matchLight: boolean;
}

export interface RestoreSettings {
  scratches: number;
  faceRecovery: number;
  sharpening: number;
  fade: number;
  colorize: boolean;
  texture: number;
}

export interface UpscaleSettings {
  detail: number;
  denoise: number;
  faceEnhance: boolean;
}

export interface BackgroundSettings {
  preset: BackgroundPresetId;
  feather: number;
  shadow: boolean;
}

export interface RetouchSettings {
  skin: number;
  blemish: number;
  eyes: number;
  tone: number;
}

export interface ColorizeSettings {
  strength: number;
  warmth: number;
  mood: 'natural' | 'warm' | 'cool';
}

export type SkyPresetId = 'blue' | 'sunset' | 'dramatic' | 'starry';

export interface SkySettings {
  preset: SkyPresetId;
  opacity: number;
}

export type StylePresetId = 'oil' | 'watercolor' | 'anime' | 'noir' | 'vintage' | 'cyberpunk';

export interface StyleSettings {
  preset: StylePresetId;
  strength: number;
}

export type ExpandRatio = '16:9' | '1:1' | '4:5' | '3:2';

export interface ExpandSettings {
  ratio: ExpandRatio;
}

export interface CanvasSettings {
  prompt: string;
}

export interface ToolSettings {
  enhance: EnhanceSettings;
  face: FaceSettings;
  restore: RestoreSettings;
  upscale: UpscaleSettings;
  background: BackgroundSettings;
  retouch: RetouchSettings;
  colorize: ColorizeSettings;
  sky: SkySettings;
  style: StyleSettings;
  expand: ExpandSettings;
  canvas: CanvasSettings;
}

export const DEFAULT_FACE_SETTINGS: FaceSettings = {
  identity: 82,
  blend: 64,
  skinTone: 84,
  texture: 90,
  matchLight: true,
};

export const RESTORE_PRESET: RestoreSettings = {
  scratches: 78,
  faceRecovery: 70,
  sharpening: 55,
  fade: 64,
  colorize: false,
  texture: 86,
};

export const DEFAULT_UPSCALE_SETTINGS: UpscaleSettings = {
  detail: 68,
  denoise: 35,
  faceEnhance: true,
};

export const SKY_PRESETS: Array<{
  id: SkyPresetId;
  label: string;
  note: string;
  stops: [string, string, string];
}> = [
  { id: 'blue', label: 'Clear day', note: 'Soft blue and light clouds', stops: ['#6da7de', '#9dc4e8', '#dce8f3'] },
  { id: 'sunset', label: 'Sunset', note: 'Orange and pink glow', stops: ['#f0a05a', '#d86a63', '#6b3e66'] },
  { id: 'dramatic', label: 'Storm', note: 'Dark clouds, bright breaks', stops: ['#3a4350', '#68727e', '#c3c9cf'] },
  { id: 'starry', label: 'Starry night', note: 'Deep blue with stars', stops: ['#0b1530', '#14264d', '#27406e'] },
];

export const STYLE_PRESETS: Array<{ id: StylePresetId; label: string; note: string }> = [
  { id: 'oil', label: 'Oil paint', note: 'Thick brush strokes' },
  { id: 'watercolor', label: 'Watercolor', note: 'Soft washes and paper' },
  { id: 'anime', label: 'Anime', note: 'Clean illustrated still' },
  { id: 'noir', label: 'Film noir', note: 'Hard light and deep shadow' },
  { id: 'vintage', label: 'Vintage', note: 'Warm faded analog print' },
  { id: 'cyberpunk', label: 'Cyberpunk', note: 'Neon teal and magenta' },
];

export const EXPAND_RATIOS: ExpandRatio[] = ['16:9', '1:1', '4:5', '3:2'];

export const DEFAULT_RETOUCH_SETTINGS: RetouchSettings = {
  skin: 55,
  blemish: 45,
  eyes: 40,
  tone: 45,
};

export const DEFAULT_COLORIZE_SETTINGS: ColorizeSettings = {
  strength: 70,
  warmth: 20,
  mood: 'natural',
};

export const DEFAULT_SKY_SETTINGS: SkySettings = { preset: 'blue', opacity: 75 };

export const DEFAULT_STYLE_SETTINGS: StyleSettings = { preset: 'oil', strength: 70 };

export const DEFAULT_EXPAND_SETTINGS: ExpandSettings = { ratio: '16:9' };

export const DEFAULT_TOOL_SETTINGS: ToolSettings = {
  enhance: { protectSkin: true },
  face: DEFAULT_FACE_SETTINGS,
  restore: RESTORE_PRESET,
  upscale: DEFAULT_UPSCALE_SETTINGS,
  background: { preset: 'original', feather: 55, shadow: true },
  retouch: DEFAULT_RETOUCH_SETTINGS,
  colorize: DEFAULT_COLORIZE_SETTINGS,
  sky: DEFAULT_SKY_SETTINGS,
  style: DEFAULT_STYLE_SETTINGS,
  expand: DEFAULT_EXPAND_SETTINGS,
  canvas: { prompt: '' },
};
