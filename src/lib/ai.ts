import type { ToneSettings } from '../types';

export type AiServiceState = 'checking' | 'connected' | 'not-configured' | 'unreachable' | 'error';

export interface AiStatus {
  state: AiServiceState;
  model: string | null;
  models: string[];
  detail: string;
  configured?: boolean;
  missing?: string[];
}

export interface AiEditPayload {
  prompt: string;
  current: ToneSettings;
  /** A small JPEG copy of the photo for vision models. Optional. */
  image?: string;
}

export interface AiEditResult {
  ok: boolean;
  title?: string;
  reply?: string;
  adjustments?: ToneSettings;
  model?: string;
  code?: string;
  error?: string;
  missing?: string[];
  applied?: boolean;
}

export interface AiPlanPayload {
  tool: string;
  prompt?: string;
  image?: string;
  images?: string[];
  current?: Partial<ToneSettings>;
  settings?: Record<string, unknown>;
}

export interface AiPlanResult {
  ok: boolean;
  tool?: string;
  title?: string;
  reply?: string;
  adjustments?: ToneSettings;
  settings?: Record<string, unknown>;
  imagePrompt?: string;
  model?: string;
  code?: string;
  error?: string;
  missing?: string[];
}

export interface AiImagePayload {
  prompt: string;
  images: string[];
  width?: number;
  height?: number;
}

export interface AiImageResult {
  ok: boolean;
  image?: string;
  model?: string;
  code?: string;
  error?: string;
  imageModelRequired?: boolean;
  missing?: string[];
}

export interface AiSettings {
  baseUrl: string;
  model: string;
  imageModel: string;
  hasKey: boolean;
  keyHint: string | null;
  keySource: 'saved' | 'env' | 'none';
  saved: boolean;
  configured: boolean;
}

export interface AiSettingsInput {
  baseUrl: string;
  apiKey?: string;
  model?: string;
  imageModel?: string;
  clearKey?: boolean;
}

export interface AiSettingsResult {
  ok: boolean;
  settings?: AiSettings;
  error?: string;
  code?: string;
}

export const AI_SETTINGS_EMPTY: AiSettings = {
  baseUrl: '',
  model: '',
  imageModel: '',
  hasKey: false,
  keyHint: null,
  keySource: 'none',
  saved: false,
  configured: false,
};

export const AI_CHECKING: AiStatus = {
  state: 'checking',
  model: null,
  models: [],
  detail: 'Checking the AI service.',
};

export const AI_DEFAULT_OFFLINE: AiStatus = {
  state: 'unreachable',
  model: null,
  models: [],
  detail: 'The AI bridge is not available. Local editing still works.',
};

function offlineStatus(): AiStatus {
  return { ...AI_DEFAULT_OFFLINE };
}

async function readJsonResponse(response: Response): Promise<Record<string, unknown> | null> {
  try {
    const data: unknown = await response.json();
    return data && typeof data === 'object' ? (data as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export async function fetchAiStatus(): Promise<AiStatus> {
  if (window.facet?.ai) {
    try {
      return await window.facet.ai.status();
    } catch {
      return offlineStatus();
    }
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 9000);
  try {
    const response = await fetch('/api/ai/status', {
      method: 'GET',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    const data = await readJsonResponse(response);
    if (!response.ok || !data || typeof data.state !== 'string') return offlineStatus();
    return data as unknown as AiStatus;
  } catch {
    return offlineStatus();
  } finally {
    window.clearTimeout(timer);
  }
}

export async function fetchAiSettings(): Promise<AiSettings> {
  if (window.facet?.ai) {
    try {
      return await window.facet.ai.settings();
    } catch {
      return { ...AI_SETTINGS_EMPTY };
    }
  }

  try {
    const response = await fetch('/api/ai/settings', {
      method: 'GET',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    const data = await readJsonResponse(response);
    if (!response.ok || !data || typeof data.baseUrl !== 'string') {
      return { ...AI_SETTINGS_EMPTY };
    }
    return data as unknown as AiSettings;
  } catch {
    return { ...AI_SETTINGS_EMPTY };
  }
}

export async function saveAiSettings(input: AiSettingsInput): Promise<AiSettingsResult> {
  if (window.facet?.ai) {
    try {
      return await window.facet.ai.saveSettings(input);
    } catch {
      return { ok: false, error: 'AI settings could not be saved on this PC.' };
    }
  }

  try {
    const response = await fetch('/api/ai/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(input),
    });
    const data = await readJsonResponse(response);
    if (data && typeof data.ok === 'boolean') return data as unknown as AiSettingsResult;
    return { ok: false, error: 'AI settings could not be saved.' };
  } catch {
    return { ok: false, error: 'AI settings could not be saved.' };
  }
}

export async function clearAiSettings(): Promise<AiSettingsResult> {
  if (window.facet?.ai) {
    try {
      return await window.facet.ai.clearSettings();
    } catch {
      return { ok: false, error: 'Saved AI settings could not be cleared.' };
    }
  }

  try {
    const response = await fetch('/api/ai/settings', {
      method: 'DELETE',
      headers: { Accept: 'application/json' },
    });
    const data = await readJsonResponse(response);
    if (data && typeof data.ok === 'boolean') return data as unknown as AiSettingsResult;
    return { ok: false, error: 'Saved AI settings could not be cleared.' };
  } catch {
    return { ok: false, error: 'Saved AI settings could not be cleared.' };
  }
}

async function postAiJson<T extends { ok: boolean }>(
  url: string,
  payload: unknown,
  timeoutMs: number,
  fallbackError: string,
): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const data = await readJsonResponse(response);
    if (data && typeof data.ok === 'boolean') return data as unknown as T;
    return { ok: false, code: 'unreachable', error: fallbackError } as unknown as T;
  } catch {
    return { ok: false, code: 'unreachable', error: fallbackError } as unknown as T;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function generateAiEdit(payload: AiEditPayload): Promise<AiEditResult> {
  if (window.facet?.ai) {
    try {
      return await window.facet.ai.edit(payload);
    } catch {
      return {
        ok: false,
        code: 'unreachable',
        error: 'The AI service could not be reached. Local editing still works.',
      };
    }
  }
  return postAiJson<AiEditResult>(
    '/api/ai/edit',
    payload,
    55000,
    'The AI service did not answer. Local editing still works.',
  );
}

export async function generateAiPlan(payload: AiPlanPayload): Promise<AiPlanResult> {
  if (window.facet?.ai) {
    try {
      return await window.facet.ai.plan(payload);
    } catch {
      return {
        ok: false,
        code: 'unreachable',
        error: 'The AI service could not be reached. Local processing still works.',
      };
    }
  }
  return postAiJson<AiPlanResult>(
    '/api/ai/plan',
    payload,
    55000,
    'The AI service did not answer. Local processing still works.',
  );
}

export async function generateAiImage(payload: AiImagePayload): Promise<AiImageResult> {
  if (window.facet?.ai) {
    try {
      return await window.facet.ai.image(payload);
    } catch {
      return {
        ok: false,
        code: 'unreachable',
        error: 'The AI image service could not be reached.',
      };
    }
  }
  return postAiJson<AiImageResult>(
    '/api/ai/image',
    payload,
    160000,
    'The AI image service did not answer.',
  );
}
