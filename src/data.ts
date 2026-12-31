import {
  History,
  Image as ImageIcon,
  Maximize2,
  ScanFace,
  SlidersHorizontal,
  Sparkles,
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
  };
}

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
    restoredSrc: asset('elias-restored.jpg'),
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

export type ToolStatus = 'local' | 'placeholder';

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
    status: 'local',
    statusLabel: 'Local preview',
  },
  {
    id: 'face',
    label: 'Face swap',
    title: 'Swap the face. Keep the person.',
    blurb: 'Bring in a new identity while the pose, expression, and head shape stay put.',
    icon: ScanFace,
    status: 'placeholder',
    statusLabel: 'Model placeholder',
  },
  {
    id: 'restore',
    label: 'Restore',
    title: 'Give old photos another life.',
    blurb: 'Repair creases, scratches, and fading. Then bring back natural facial detail.',
    icon: History,
    status: 'local',
    statusLabel: 'Demo restore ready',
  },
  {
    id: 'upscale',
    label: 'Upscale',
    title: 'More pixels. Real detail.',
    blurb: 'Resize to 4K with edge-aware detail reconstruction for print and large screens.',
    icon: Maximize2,
    status: 'placeholder',
    statusLabel: 'Preview resize',
  },
  {
    id: 'background',
    label: 'Background',
    title: 'Change the scene. Keep the subject.',
    blurb: 'Lift the subject off the original backdrop and set it in a new space.',
    icon: ImageIcon,
    status: 'placeholder',
    statusLabel: 'Model placeholder',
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

export interface ToolSettings {
  enhance: EnhanceSettings;
  face: FaceSettings;
  restore: RestoreSettings;
  upscale: UpscaleSettings;
  background: BackgroundSettings;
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

export const DEFAULT_TOOL_SETTINGS: ToolSettings = {
  enhance: { protectSkin: true },
  face: DEFAULT_FACE_SETTINGS,
  restore: RESTORE_PRESET,
  upscale: DEFAULT_UPSCALE_SETTINGS,
  background: { preset: 'original', feather: 55, shadow: true },
};
