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

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 50000);
  try {
    const response = await fetch('/api/ai/edit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const data = await readJsonResponse(response);
    if (data && typeof data.ok === 'boolean') return data as unknown as AiEditResult;
    return {
      ok: false,
      code: 'unreachable',
      error: 'The AI bridge is not available. Local editing still works.',
    };
  } catch {
    return {
      ok: false,
      code: 'unreachable',
      error: 'The AI service did not answer. Local editing still works.',
    };
  } finally {
    window.clearTimeout(timer);
  }
}
