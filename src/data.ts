import {
  History,
  Image as ImageIcon,
  Maximize2,
  ScanFace,
  SlidersHorizontal,
  Sparkles,
  type LucideIcon,
} from 'lucide-react';
import type { BackgroundPresetId, Edits, FaceSource, Photo, ToolId } from './types';

const asset = (file: string) => `${import.meta.env.BASE_URL}samples/${file}`;

export function neutralEdits(): Edits {
  return {
    exposure: 0,
    contrast: 0,
    warmth: 0,
    vibrance: 0,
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
  {
    id: 'adjust',
    label: 'Adjust',
    title: 'Tune it by hand.',
    blurb: 'Shape light, color, and crispness with a live, on-device preview.',
    icon: SlidersHorizontal,
    status: 'local',
    statusLabel: 'Works offline',
  },
];

export interface BackgroundPreset {
  id: BackgroundPresetId;
  label: string;
  note: string;
  image?: string;
  color?: string;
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
  },
  {
    id: 'clay',
    label: 'Fired clay',
    note: 'Soft terracotta sweep',
    color: 'radial-gradient(circle at 50% 34%, #b8755b 0%, #8d5341 62%, #5f352a 100%)',
  },
  {
    id: 'dusk',
    label: 'Blue hour',
    note: 'Cool twilight gradient',
    color: 'linear-gradient(160deg, #7085a4 0%, #33435f 55%, #1a2236 100%)',
  },
];

export const ENHANCE_PRESET = {
  exposure: 4,
  contrast: 10,
  warmth: 3,
  vibrance: 12,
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
