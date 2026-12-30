'use strict';

/**
 * Facet LLM bridge.
 *
 * Reads the effective provider settings from the env object it receives (the
 * AI settings store merged over process env). The key never leaves this module,
 * never reaches the renderer, and is never logged.
 * Works with OpenAI-compatible /models and /chat/completions endpoints.
 */

const KEY_ENV_NAMES = ['Free_llm_api_key', 'Free_llm_api_keys'];
const BASE_ENV = 'Free_llm_api_base_url';
const MODEL_ENV = 'Free_llm_model';
const TONE_KEYS = ['exposure', 'contrast', 'warmth', 'vibrance', 'sharpen'];
const FALLBACK_MODEL = 'gpt-4o-mini';
const EDIT_TIMEOUT_MS = 45000;
const STATUS_TIMEOUT_MS = 4500;

// AI results are clamped to the same ranges as the editor sliders.
const LIMITS = {
  exposure: [-100, 100],
  contrast: [-100, 100],
  warmth: [-100, 100],
  vibrance: [-100, 100],
  sharpen: [0, 100],
};

const CURRENT_LIMITS = LIMITS;

const SYSTEM_PROMPT = `You are the edit planner for Facet, a photo editor. You turn a plain-language photo edit request into careful global tone adjustments. You cannot see the photo. Never claim to add, remove, move, or replace objects, people, or backgrounds.
Return ONE JSON object and nothing else. Use exactly this shape:
{"title":"two to four word look name","reply":"one short sentence about what changed","adjustments":{"exposure":0,"contrast":0,"warmth":0,"vibrance":0,"sharpen":0}}
Rules:
- adjustments are complete new absolute values, not deltas.
- Use integers only.
- exposure: -100 to 100. Positive is brighter.
- contrast: -100 to 100. Negative is softer.
- warmth: -100 to 100. Positive warms the light; negative cools it.
- vibrance: -100 to 100. -100 gives black and white. Positive makes color richer.
- sharpen: 0 to 100. Use small values for portraits, larger values only for crisp detail requests.
- Keep changes natural and restrained. Use small steps (usually within about 40 for exposure, contrast, warmth, and vibrance, and below 50 for sharpen) unless the user asks for a strong look. Keep all unspecified values at the currentAdjustments value.
- If the request is not about light, color, tone, or detail, return currentAdjustments unchanged and say in reply that only tone edits are supported.
- No markdown, no comments, no extra keys.`;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function readKey(env) {
  for (const name of KEY_ENV_NAMES) {
    const raw = env[name];
    if (typeof raw === 'string' && raw.trim()) {
      // Supports a single key or a comma/space separated list. Use the first.
      return raw.trim().split(/[\s,]+/)[0];
    }
  }
  return '';
}

function readConfig(env) {
  const rawBase = String(env[BASE_ENV] || '').trim().replace(/\/+$/, '');
  let baseUrl = '';
  try {
    const parsed = new URL(rawBase);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') baseUrl = rawBase;
  } catch {
    baseUrl = '';
  }
  const key = readKey(env);
  const model = String(env[MODEL_ENV] || '').trim();
  const missing = [];
  if (!key) missing.push('Free_llm_api_key');
  if (!baseUrl) missing.push(BASE_ENV);
  return { key, baseUrl, model, missing };
}

function extractModels(data) {
  const list = Array.isArray(data?.data) ? data.data : Array.isArray(data?.models) ? data.models : [];
  const ids = [];
  for (const item of list) {
    const id = typeof item === 'string' ? item : item && (item.id || item.name);
    if (typeof id === 'string' && id.trim() && !ids.includes(id.trim())) ids.push(id.trim());
  }
  return ids.slice(0, 50);
}

async function requestJson(url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    const text = await response.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    return { ok: response.ok, status: response.status, data };
  } catch (error) {
    return {
      ok: false,
      status: 0,
      networkError: error && error.name === 'AbortError' ? 'timeout' : 'unreachable',
    };
  } finally {
    clearTimeout(timer);
  }
}

function statusFromConfig(config, state, detail, extra = {}) {
  return {
    state,
    model: extra.model || null,
    models: Array.isArray(extra.models) ? extra.models : [],
    detail,
    configured: config.missing.length === 0,
  };
}

async function getStatus(env = process.env) {
  const config = readConfig(env);
  if (config.missing.length > 0) {
    return statusFromConfig(
      config,
      'not-configured',
      'Add the AI key and base URL in AI settings, project secrets, or facet.env, then refresh.',
    );
  }

  const result = await requestJson(
    `${config.baseUrl}/models`,
    { method: 'GET', headers: { Authorization: `Bearer ${config.key}` } },
    STATUS_TIMEOUT_MS,
  );

  if (result.networkError) {
    return statusFromConfig(
      config,
      'unreachable',
      result.networkError === 'timeout'
        ? 'The AI gateway did not answer in time. Local editing still works.'
        : 'The AI gateway is not reachable. Local editing still works.',
    );
  }
  if (result.status === 401 || result.status === 403) {
    return statusFromConfig(config, 'error', 'The AI provider rejected the API key.');
  }
  if (result.ok) {
    const models = extractModels(result.data);
    const model = config.model || models[0] || FALLBACK_MODEL;
    return statusFromConfig(
      config,
      'connected',
      models.length > 0
        ? `Connected to ${models.length} available ${models.length === 1 ? 'model' : 'models'}.`
        : 'The provider is reachable.',
      { model, models: models.length > 0 ? models : [model] },
    );
  }
  if (result.status === 404 || result.status === 405) {
    // Some compatible providers do not implement /models. Only trust the URL
    // when the operator has set the model name explicitly.
    if (config.model) {
      return statusFromConfig(
        config,
        'connected',
        `The provider does not list models. Using the configured model ${config.model}.`,
        { model: config.model, models: [config.model] },
      );
    }
    return statusFromConfig(
      config,
      'error',
      'The provider has no model list at this base URL. Check the base URL, or set Free_llm_model.',
    );
  }
  return statusFromConfig(config, 'error', `The AI provider returned HTTP ${result.status}.`);
}

function textFromContent(content) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === 'string') return part;
        if (part && typeof part.text === 'string') return part.text;
        return '';
      })
      .join('');
  }
  return '';
}

function parseEditPayload(rawText, rawCurrent) {
  const current = {};
  for (const key of TONE_KEYS) {
    const value = Number(rawCurrent && rawCurrent[key]);
    const limits = CURRENT_LIMITS[key];
    current[key] = Number.isFinite(value) ? clamp(Math.round(value), limits[0], limits[1]) : 0;
  }

  let text = String(rawText || '').trim();
  if (!text) throw new Error('empty');
  text = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end <= start) throw new Error('empty');
  let parsed;
  try {
    parsed = JSON.parse(text.slice(start, end + 1));
  } catch {
    throw new Error('empty');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('empty');

  const source =
    parsed.adjustments && typeof parsed.adjustments === 'object' && !Array.isArray(parsed.adjustments)
      ? parsed.adjustments
      : parsed;
  let provided = 0;
  const adjustments = {};
  for (const key of TONE_KEYS) {
    const value = Number(source[key]);
    if (source[key] !== undefined && source[key] !== null && Number.isFinite(value)) {
      adjustments[key] = clamp(Math.round(value), LIMITS[key][0], LIMITS[key][1]);
      provided += 1;
    } else {
      adjustments[key] = clamp(current[key], LIMITS[key][0], LIMITS[key][1]);
    }
  }
  if (provided === 0) throw new Error('empty');

  let title = typeof parsed.title === 'string' ? parsed.title.trim().slice(0, 48) : '';
  if (!title) title = 'AI edit';
  let reply = typeof parsed.reply === 'string' ? parsed.reply.trim().slice(0, 240) : '';
  if (!reply) reply = 'Applied the suggested adjustments.';
  return { title, reply, adjustments };
}

function fail(code, error, extra = {}) {
  return { ok: false, code, error, ...extra };
}

// When no model is set, the first listed model is remembered for a short time
// so each edit does not make an extra /models request.
const MODEL_CACHE_TTL_MS = 60000;
const MODEL_CACHE_MAX = 8;
const modelCache = new Map();

async function resolveModel(config, env) {
  if (config.model) return { model: config.model };
  const cacheKey = `${config.baseUrl}\n${config.key}`;
  const cached = modelCache.get(cacheKey);
  if (cached && Date.now() - cached.at < MODEL_CACHE_TTL_MS) {
    return { model: cached.model };
  }
  const status = await getStatus(env);
  if (status.state !== 'connected' || !status.model) {
    return {
      error:
        status.state === 'unreachable'
          ? 'unreachable'
          : status.state === 'not-configured'
            ? 'not_configured'
            : 'provider_error',
      detail: status.detail,
    };
  }
  modelCache.set(cacheKey, { at: Date.now(), model: status.model });
  while (modelCache.size > MODEL_CACHE_MAX) {
    const oldest = modelCache.keys().next().value;
    if (oldest === undefined) break;
    modelCache.delete(oldest);
  }
  return { model: status.model };
}

async function generateEdit(payload, env = process.env) {
  const prompt = String(payload && payload.prompt ? payload.prompt : '').trim();
  if (prompt.length < 2) return fail('bad_request', 'Describe the edit in a few words.');
  if (prompt.length > 600) return fail('bad_request', 'Keep the edit request under 600 characters.');

  const config = readConfig(env);
  if (config.missing.length > 0) {
    return fail(
      'not_configured',
      'AI is not set up. Add the key and base URL in AI settings, then try again.',
      { missing: config.missing },
    );
  }

  const resolved = await resolveModel(config, env);
  if (resolved.error) {
    return fail(
      resolved.error,
      resolved.detail || 'The AI gateway is not reachable. Local editing still works.',
    );
  }
  const model = resolved.model;

  const current = {};
  for (const key of TONE_KEYS) {
    const value = Number(payload && payload.current && payload.current[key]);
    current[key] = Number.isFinite(value) ? Math.round(value) : 0;
  }

  const body = {
    model,
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      {
        role: 'user',
        content: JSON.stringify({
          request: prompt,
          currentAdjustments: current,
          note: 'Return the complete new adjustment values as one JSON object.',
        }),
      },
    ],
    temperature: 0.2,
  };

  const result = await requestJson(
    `${config.baseUrl}/chat/completions`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    },
    EDIT_TIMEOUT_MS,
  );

  if (result.networkError) {
    return fail(
      'unreachable',
      result.networkError === 'timeout'
        ? 'The AI provider did not answer in time. Try again.'
        : 'The AI gateway is not reachable. Local editing still works.',
    );
  }
  if (result.status === 401 || result.status === 403) {
    return fail('provider_error', 'The AI provider rejected the API key.');
  }
  if (result.status === 404) {
    return fail('provider_error', 'The selected AI model or chat endpoint was not found.');
  }
  if (result.status === 429) {
    return fail('provider_error', 'The AI provider is busy. Try again in a moment.');
  }
  if (!result.ok) {
    return fail('provider_error', `The AI provider returned HTTP ${result.status}.`);
  }

  const choice = result.data && Array.isArray(result.data.choices) ? result.data.choices[0] : null;
  const rawText =
    textFromContent(choice && choice.message && choice.message.content) ||
    (choice && typeof choice.text === 'string' ? choice.text : '') ||
    (result.data && typeof result.data.output_text === 'string' ? result.data.output_text : '');

  try {
    const edit = parseEditPayload(rawText, current);
    return { ok: true, model, ...edit };
  } catch {
    return fail('bad_response', 'The AI reply was not a usable edit. Try rephrasing the request.');
  }
}

module.exports = {
  KEY_ENV_NAMES,
  BASE_ENV,
  MODEL_ENV,
  TONE_KEYS,
  getStatus,
  generateEdit,
  parseEditPayload,
  readConfig,
};
