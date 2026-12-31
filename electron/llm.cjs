'use strict';

/**
 * Facet LLM bridge.
 *
 * Reads the effective provider settings from the env object it receives (the
 * AI settings store merged over process env). The key never leaves this module,
 * never reaches the renderer, and is never logged.
 * Works with OpenAI-compatible /models, /chat/completions, and /images/edits
 * endpoints. All AI tools share this one connection.
 */

const KEY_ENV_NAMES = ['Free_llm_api_key', 'Free_llm_api_keys'];
const BASE_ENV = 'Free_llm_api_base_url';
const MODEL_ENV = 'Free_llm_model';
const IMAGE_MODEL_ENV = 'Free_llm_image_model';
const TONE_KEYS = [
  'exposure',
  'contrast',
  'highlights',
  'shadows',
  'warmth',
  'tint',
  'vibrance',
  'fade',
  'vignette',
  'sharpen',
];
const FALLBACK_MODEL = 'gpt-4o-mini';
const EDIT_TIMEOUT_MS = 45000;
const IMAGE_TIMEOUT_MS = 150000;
const STATUS_TIMEOUT_MS = 4500;
const MAX_IMAGE_CHARS = 8 * 1024 * 1024;
const MAX_RESULT_CHARS = 24 * 1024 * 1024;

// AI results are clamped to the same ranges as the editor sliders.
const LIMITS = {
  exposure: [-100, 100],
  contrast: [-100, 100],
  highlights: [-100, 100],
  shadows: [-100, 100],
  warmth: [-100, 100],
  tint: [-100, 100],
  vibrance: [-100, 100],
  fade: [0, 100],
  vignette: [0, 100],
  sharpen: [0, 100],
};

const CURRENT_LIMITS = LIMITS;

const TONE_GUIDE = `Tone controls (integers, complete absolute values, not deltas):
- exposure: -100 to 100. Positive is brighter.
- contrast: -100 to 100. Negative is softer.
- highlights: -100 to 100. Negative recovers bright areas; positive lifts them.
- shadows: -100 to 100. Positive lifts dark areas; negative deepens them.
- warmth: -100 to 100. Positive warms the light; negative cools it.
- tint: -100 to 100. Positive adds magenta; negative adds green.
- vibrance: -100 to 100. -100 gives black and white. Positive makes color richer.
- fade: 0 to 100. Lifts blacks for a matte film finish.
- vignette: 0 to 100. Darkens the corners.
- sharpen: 0 to 100. Small values for portraits, larger only for crisp detail requests.`;

const EDIT_PROMPT = `You are the edit planner for Facet, a photo editor. You turn a plain-language photo edit request into careful global tone adjustments. When a photo is attached, look at it and choose settings that suit its light, color, and subject. Never claim to add, remove, move, or replace objects, people, or backgrounds. If the user asks for that, explain briefly that the Prompt tool or the other tools (Background, Face swap, Restore, Upscale, Retouch, Sky, Style) handle it.
Return ONE JSON object and nothing else. Use exactly this shape:
{"title":"two to four word look name","reply":"one short sentence about what changed","adjustments":{"exposure":0,"contrast":0,"highlights":0,"shadows":0,"warmth":0,"tint":0,"vibrance":0,"fade":0,"vignette":0,"sharpen":0}}
Rules:
- adjustments are complete new absolute values, not deltas.
- Use integers only.
- ${TONE_GUIDE}
- Keep changes natural and restrained unless the user asks for a strong look. Keep unspecified values at the currentAdjustments value.
- If the request is not about light, color, tone, or detail, return currentAdjustments unchanged and say in reply that only tone edits are supported here.
- No markdown, no comments, no extra keys.`;

const TOOL_PROMPTS = {
  enhance: `You are the auto-enhance planner for Facet, a photo editor. Look at the attached photo and choose natural tone adjustments that improve it without an artificial look. Keep skin tones believable. Return ONE JSON object and nothing else:
{"title":"two to four word look name","reply":"one short sentence about what you improved","adjustments":{"exposure":0,"contrast":0,"highlights":0,"shadows":0,"warmth":0,"tint":0,"vibrance":0,"fade":0,"vignette":0,"sharpen":0}}
Use integers only and complete absolute values, not deltas. ${TONE_GUIDE} No markdown, no comments, no extra keys.`,
  restore: `You are the restoration planner for Facet, a photo editor. Look at the attached old or damaged photo. Choose restoration settings. Return ONE JSON object and nothing else:
{"title":"two to four word name","reply":"one short sentence about what you repaired","settings":{"scratches":0,"faceRecovery":0,"sharpening":0,"fade":0,"texture":0,"colorize":false},"adjustments":{"exposure":0,"contrast":0,"highlights":0,"shadows":0,"warmth":0,"tint":0,"vibrance":0,"fade":0,"vignette":0,"sharpen":0}}
All settings are 0 to 100 integers, except texture which is 30 to 100 (higher keeps more grain). colorize is a boolean: true only for faded black-and-white prints that would suit natural color. adjustments are optional tone values using the same tone ranges: ${TONE_GUIDE} No markdown, no comments, no extra keys.`,
  upscale: `You are the upscale planner for Facet, a photo editor. Look at the attached photo and choose settings for a 4K upscale. Return ONE JSON object and nothing else:
{"title":"two to four word name","reply":"one short sentence about the plan","settings":{"detail":0,"denoise":0,"faceEnhance":true}}
detail and denoise are 0 to 100 integers. Use more denoise for noisy or soft photos and less for clean photos. faceEnhance is a boolean. No markdown, no comments, no extra keys.`,
  background: `You are the background planner for Facet, a photo editor. Look at the attached photo and choose the best new backdrop from the allowed presets. Allowed presets: sand (warm plaster studio), olive (quiet painterly green), clay (soft terracotta sweep), dusk (cool blue twilight). Return ONE JSON object and nothing else:
{"title":"two to four word name","reply":"one short sentence about the choice","settings":{"preset":"sand","feather":0,"shadow":true},"imagePrompt":"a short image-edit instruction for replacing the background"}
feather is 0 to 100. shadow is a boolean. imagePrompt must tell an image model to replace the background of the photo with the chosen backdrop while keeping the subject, pose, lighting on the subject, and natural edges. No markdown, no comments, no extra keys.`,
  face: `You are the face swap planner for Facet, a photo editor. Two photos are attached: first the target photo, second the source identity. Choose natural blending settings. Return ONE JSON object and nothing else:
{"title":"two to four word name","reply":"one short sentence about the plan","settings":{"identity":0,"blend":0,"skinTone":0,"texture":0,"matchLight":true},"imagePrompt":"a short image-edit instruction for the swap"}
identity is 40 to 100. blend, skinTone are 0 to 100. texture is 30 to 100. matchLight is a boolean. imagePrompt must tell an image model to swap the face of the person in the first image with the face of the person in the second image, keeping pose, expression, hair, clothing, lighting, and background of the first image. No markdown, no comments, no extra keys.`,
  retouch: `You are the portrait retouch planner for Facet, a photo editor. Look at the attached photo and choose natural retouch settings. Keep skin texture real and do not change identity. Return ONE JSON object and nothing else:
{"title":"two to four word name","reply":"one short sentence about the retouch","settings":{"skin":0,"blemish":0,"eyes":0,"tone":0},"imagePrompt":"a short image-edit instruction for natural portrait retouch"}
skin, blemish, eyes, and tone are 0 to 100 integers. imagePrompt must ask an image model to soften skin, reduce temporary blemishes, brighten eyes, and even skin tone while keeping pores, face shape, and identity the same. No markdown, no comments, no extra keys.`,
  colorize: `You are the colorize planner for Facet, a photo editor. Look at the attached photo and choose natural colorization settings. Return ONE JSON object and nothing else:
{"title":"two to four word name","reply":"one short sentence about the color plan","settings":{"strength":0,"warmth":0,"mood":"natural"},"imagePrompt":"a short image-edit instruction to colorize the photo"}
strength and warmth are 0 to 100 integers. mood is natural, warm, or cool. imagePrompt must ask an image model to add realistic, restrained color to a black-and-white or faded photo while keeping detail and identity. No markdown, no comments, no extra keys.`,
  sky: `You are the sky replacement planner for Facet, a photo editor. Look at the attached photo and choose the best sky preset. Allowed presets: blue (clear day with soft clouds), sunset (warm orange and pink glow), dramatic (dark storm clouds with bright breaks), starry (deep blue night with stars). Return ONE JSON object and nothing else:
{"title":"two to four word name","reply":"one short sentence about the sky choice","settings":{"preset":"blue","opacity":0},"imagePrompt":"a short image-edit instruction for replacing the sky"}
opacity is 0 to 100. imagePrompt must ask an image model to replace only the sky with the chosen sky, keeping the subject, buildings, land, horizon, lighting direction, and realistic edges. No markdown, no comments, no extra keys.`,
  style: `You are the style transfer planner for Facet, a photo editor. Look at the attached photo and choose an art style. Allowed presets: oil (rich oil painting), watercolor (soft watercolor wash), anime (clean illustrated animation still), noir (high contrast black and white film noir), vintage (warm faded analog print), cyberpunk (neon night with teal and magenta light). Return ONE JSON object and nothing else:
{"title":"two to four word name","reply":"one short sentence about the style","settings":{"preset":"oil","strength":0},"imagePrompt":"a short image-edit instruction for the chosen style"}
strength is 0 to 100. imagePrompt must ask an image model to restyle the whole photo while keeping the main subject, pose, and composition clear. No markdown, no comments, no extra keys.`,
  expand: `You are the expand planner for Facet, a photo editor. Look at the attached photo and choose an output aspect ratio. Allowed ratios: 16:9, 1:1, 4:5, 3:2. Return ONE JSON object and nothing else:
{"title":"two to four word name","reply":"one short sentence about the expansion","settings":{"ratio":"16:9"},"imagePrompt":"a short image-edit instruction for outpainting"}
imagePrompt must ask an image model to extend the scene outward to the chosen aspect ratio, continuing the existing background and lighting naturally and keeping the original subject unchanged in the center. No markdown, no comments, no extra keys.`,
  canvas: `You are the free-form photo editor for Facet. Look at the attached photo and the user request. Decide how an image model should edit the photo to satisfy the request. Return ONE JSON object and nothing else:
{"title":"two to four word name","reply":"one short sentence about the plan","settings":{},"imagePrompt":"a clear image-edit instruction"}
imagePrompt must be a direct instruction for an image model. Preserve identity and composition unless the user asks to change them. Keep the instruction under 500 characters. No markdown, no comments, no extra keys.`,
};

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function cleanNumber(value, min, max, fallback, integer = true) {
  const number = Number(value);
  if (value === undefined || value === null || !Number.isFinite(number)) return fallback;
  const rounded = integer ? Math.round(number) : number;
  return clamp(rounded, min, max);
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
  const imageModel = String(env[IMAGE_MODEL_ENV] || '').trim();
  const missing = [];
  if (!key) missing.push('Free_llm_api_key');
  if (!baseUrl) missing.push(BASE_ENV);
  return { key, baseUrl, model, imageModel, missing };
}

function cleanImage(raw) {
  if (typeof raw !== 'string') return '';
  const value = raw.trim();
  if (!value || value.length > MAX_IMAGE_CHARS) return '';
  if (!/^data:image\/(png|jpe?g|webp);base64,[A-Za-z0-9+/=]+$/i.test(value)) return '';
  return value;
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

function isImageModel(id) {
  return /(image|dall-?e|flux|stable|diffusion|imagen|gpt-image|seedream|kolors|wanx|midjourney|ideogram|recraft|photon|sdxl|sd[-_]?3|playground|kandinsky|janus|hunyuan|qwen-image|grok.*image|edit-model)/i.test(
    String(id || ''),
  );
}

// Embedding, speech, audio, moderation, and rerank models cannot plan edits.
function isNonChatModel(id) {
  return /(embed|embedding|tts|whisper|transcribe|speech|audio|moderation|rerank|realtime|dall-?e|flux|stable|diffusion|imagen|gpt-image|seedream|kolors|wanx|midjourney|ideogram|recraft|photon|sdxl|sd[-_]?3|playground|kandinsky|janus|hunyuan|qwen-image|grok.*image|edit-model|bge-|text-embedding)/i.test(
    String(id || ''),
  );
}

function pickChatModel(models) {
  const candidates = (Array.isArray(models) ? models : []).filter((id) => !isNonChatModel(id));
  if (candidates.length === 0) return '';
  const preferred = /(gpt-4o|gpt-4\.1|gpt-4\.5|gpt-5|gemini.*(flash|pro)|claude.*(sonnet|haiku|opus)|qwen.*(vl|chat)|llama.*(vision|instruct)|mistral.*(large|medium)|vision|vl)/i;
  const avoid = /(realtime|audio|search|o1-mini|o3-mini|mini-audio|codex)/i;
  const ranked = candidates
    .map((id, index) => {
      let score = index * -0.01;
      if (preferred.test(id)) score += 10;
      if (/vision|vl/i.test(id)) score += 3;
      if (/mini|flash|haiku/i.test(id)) score += 2;
      if (avoid.test(id)) score -= 5;
      return { id, score };
    })
    .sort((a, b) => b.score - a.score);
  return ranked[0].id;
}

function pickImageModel(models) {
  const candidates = (Array.isArray(models) ? models : []).filter((id) => isImageModel(id));
  return candidates[0] || '';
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
    const model = config.model || pickChatModel(models) || models[0] || FALLBACK_MODEL;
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

function parseJsonObject(rawText) {
  let text = String(rawText || '').trim();
  if (!text) return null;
  // Strip markdown fences anywhere in the reply and pull out balanced objects.
  text = text.replace(/```(?:json)?/gi, '').replace(/```/g, '').trim();
  const candidates = [];
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] !== '{') continue;
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let j = i; j < text.length; j += 1) {
      const ch = text[j];
      if (inString) {
        if (escaped) escaped = false;
        else if (ch === '\\') escaped = true;
        else if (ch === '"') inString = false;
        continue;
      }
      if (ch === '"') inString = true;
      else if (ch === '{') depth += 1;
      else if (ch === '}') {
        depth -= 1;
        if (depth === 0) {
          candidates.push(text.slice(i, j + 1));
          i = j;
          break;
        }
      }
    }
  }
  for (const candidate of candidates) {
    const variants = [candidate, candidate.replace(/,\s*([}\]])/g, '$1')];
    for (const variant of variants) {
      try {
        const parsed = JSON.parse(variant);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
      } catch {
        // Try the next candidate or repaired variant.
      }
    }
  }
  return null;
}

function sanitizeTones(raw) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const tones = {};
  for (const key of TONE_KEYS) {
    const value = Number(source[key]);
    const limits = LIMITS[key];
    tones[key] = Number.isFinite(value) ? clamp(Math.round(value), limits[0], limits[1]) : 0;
  }
  return tones;
}

/**
 * Reads adjustments from a parsed JSON object. Returns null when the object
 * has no usable tone field. Unspecified fields fall back to current values.
 */
function parseAdjustments(source, current, requireAny) {
  if (!source || typeof source !== 'object' || Array.isArray(source)) {
    return requireAny ? null : { ...current };
  }
  let provided = 0;
  const adjustments = {};
  for (const key of TONE_KEYS) {
    const limits = LIMITS[key];
    const value = Number(source[key]);
    if (source[key] !== undefined && source[key] !== null && Number.isFinite(value)) {
      adjustments[key] = clamp(Math.round(value), limits[0], limits[1]);
      provided += 1;
    } else {
      adjustments[key] = clamp(current[key], limits[0], limits[1]);
    }
  }
  if (requireAny && provided === 0) return null;
  return adjustments;
}

function parseEditPayload(rawText, rawCurrent) {
  const current = sanitizeTones(rawCurrent);
  const parsed = parseJsonObject(rawText);
  if (!parsed) throw new Error('empty');
  const source =
    parsed.adjustments && typeof parsed.adjustments === 'object' && !Array.isArray(parsed.adjustments)
      ? parsed.adjustments
      : parsed;
  const adjustments = parseAdjustments(source, current, true);
  if (!adjustments) throw new Error('empty');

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

async function resolveModels(config, env) {
  if (config.model) return { models: [config.model] };
  const cacheKey = `${config.baseUrl}\n${config.key}`;
  const cached = modelCache.get(cacheKey);
  if (cached && Date.now() - cached.at < MODEL_CACHE_TTL_MS) {
    return { models: cached.models || [cached.model] };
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
  const chatModels = (status.models || [status.model]).filter((id) => !isNonChatModel(id));
  const ordered = [
    status.model,
    ...chatModels.filter((id) => id !== status.model),
    ...(status.models || []).filter((id) => id !== status.model && chatModels.includes(id)),
  ].filter((id, index, list) => list.indexOf(id) === index);
  const models = ordered.length > 0 ? ordered : [status.model];
  modelCache.set(cacheKey, { at: Date.now(), model: models[0], models });
  while (modelCache.size > MODEL_CACHE_MAX) {
    const oldest = modelCache.keys().next().value;
    if (oldest === undefined) break;
    modelCache.delete(oldest);
  }
  return { models };
}

async function resolveModel(config, env) {
  const resolved = await resolveModels(config, env);
  if (resolved.error) return resolved;
  return { model: resolved.models[0] };
}

function providerDetail(result) {
  try {
    const data = result && result.data;
    const raw =
      (data && data.error && (data.error.message || data.error)) ||
      (data && typeof data.message === 'string' ? data.message : '') ||
      (data && typeof data.detail === 'string' ? data.detail : '');
    const text = typeof raw === 'string' ? raw.trim() : '';
    return text ? ` Provider said: ${text.slice(0, 180)}` : '';
  } catch {
    return '';
  }
}

function errorFromResult(result) {
  if (result.networkError) {
    return fail(
      'unreachable',
      result.networkError === 'timeout'
        ? 'The AI provider did not answer in time. Try again.'
        : 'The AI gateway is not reachable. Local editing still works.',
    );
  }
  const detail = providerDetail(result);
  if (result.status === 401 || result.status === 403) {
    return fail('provider_error', `The AI provider rejected the API key.${detail}`);
  }
  if (result.status === 404) {
    return fail('provider_error', `The selected AI model or endpoint was not found.${detail}`);
  }
  if (result.status === 429) {
    return fail('provider_error', `The AI provider is busy. Try again in a moment.${detail}`);
  }
  return fail('provider_error', `The AI provider returned HTTP ${result.status}.${detail}`);
}

/**
 * Sends a chat request. When an image is given it is sent as an image_url part
 * for vision models. Providers that reject image input get a text-only retry.
 */
function chatTextFromResult(result) {
  const choice = result.data && Array.isArray(result.data.choices) ? result.data.choices[0] : null;
  return (
    textFromContent(choice && choice.message && choice.message.content) ||
    (choice && typeof choice.text === 'string' ? choice.text : '') ||
    (result.data && typeof result.data.output_text === 'string' ? result.data.output_text : '') ||
    ''
  );
}

async function requestChatWithImages(config, env, options, imageList) {
  const { system, userText, timeoutMs = EDIT_TIMEOUT_MS, temperature = 0.2 } = options;
  const resolved = await resolveModels(config, env);
  if (resolved.error) {
    return fail(
      resolved.error,
      resolved.detail || 'The AI gateway is not reachable. Local editing still works.',
    );
  }
  const candidates = resolved.models.slice(0, config.model ? 1 : 3);
  const call = async (model, withImages) => {
    const content =
      withImages && imageList.length > 0
        ? [
            { type: 'text', text: userText },
            ...imageList.map((url) => ({ type: 'image_url', image_url: { url } })),
          ]
        : userText;
    const body = {
      model,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content },
      ],
      temperature,
    };
    return requestJson(
      `${config.baseUrl}/chat/completions`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.key}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      },
      timeoutMs,
    );
  };

  let result = null;
  let lastError = null;
  for (const model of candidates) {
    result = await call(model, imageList.length > 0);
    // Some providers or models do not accept image parts. Retry as text only.
    if (
      imageList.length > 0 &&
      !result.ok &&
      !result.networkError &&
      [400, 404, 415, 422].includes(result.status)
    ) {
      const retry = await call(model, false);
      if (retry.ok || ![400, 404, 422].includes(retry.status)) result = retry;
    }
    if (result.ok) {
      const text = chatTextFromResult(result);
      if (text.trim()) return { ok: true, model, text };
      result = { ...result, ok: false, status: 502 };
    }
    lastError = errorFromResult(result);
    // Stop immediately on auth, rate limit, timeout, or a reachable gateway error
    // that is not a model-name problem.
    if (
      result.networkError ||
      [401, 403, 429].includes(result.status) ||
      ![400, 404, 422].includes(result.status) ||
      /context|too long|safety|policy|content/i.test(String(providerDetail(result)))
    ) {
      break;
    }
  }
  return lastError || fail('provider_error', 'The AI provider did not return a usable reply.');
}

async function requestChat(config, env, options) {
  const image = options.image || '';
  return requestChatWithImages(config, env, options, image ? [image] : []);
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

  const current = sanitizeTones(payload && payload.current);
  const image = cleanImage(payload && payload.image);
  const userText = JSON.stringify({
    request: prompt,
    currentAdjustments: current,
    photoAttached: Boolean(image),
    note: 'Return the complete new adjustment values as one JSON object.',
  });

  const chat = await requestChat(config, env, {
    system: EDIT_PROMPT,
    userText,
    image,
    timeoutMs: EDIT_TIMEOUT_MS,
  });
  if (!chat.ok) return chat;

  try {
    const edit = parseEditPayload(chat.text, current);
    return { ok: true, model: chat.model, ...edit };
  } catch {
    return fail('bad_response', 'The AI reply was not a usable edit. Try rephrasing the request.');
  }
}

function parseToolSettings(tool, parsed, rawSettings) {
  const input = rawSettings && typeof rawSettings === 'object' && !Array.isArray(rawSettings) ? rawSettings : {};
  const source =
    parsed.settings && typeof parsed.settings === 'object' && !Array.isArray(parsed.settings)
      ? parsed.settings
      : parsed;

  if (tool === 'restore') {
    return {
      scratches: cleanNumber(source.scratches, 0, 100, cleanNumber(input.scratches, 0, 100, 78)),
      faceRecovery: cleanNumber(source.faceRecovery, 0, 100, cleanNumber(input.faceRecovery, 0, 100, 70)),
      sharpening: cleanNumber(source.sharpening, 0, 100, cleanNumber(input.sharpening, 0, 100, 55)),
      fade: cleanNumber(source.fade, 0, 100, cleanNumber(input.fade, 0, 100, 64)),
      texture: cleanNumber(source.texture, 30, 100, cleanNumber(input.texture, 30, 100, 86)),
      colorize:
        typeof source.colorize === 'boolean'
          ? source.colorize
          : typeof input.colorize === 'boolean'
            ? input.colorize
            : false,
    };
  }
  if (tool === 'upscale') {
    return {
      detail: cleanNumber(source.detail, 0, 100, cleanNumber(input.detail, 0, 100, 68)),
      denoise: cleanNumber(source.denoise, 0, 100, cleanNumber(input.denoise, 0, 100, 35)),
      faceEnhance:
        typeof source.faceEnhance === 'boolean'
          ? source.faceEnhance
          : typeof input.faceEnhance === 'boolean'
            ? input.faceEnhance
            : true,
    };
  }
  if (tool === 'background') {
    const presets = ['original', 'sand', 'olive', 'clay', 'dusk'];
    const candidate = typeof source.preset === 'string' ? source.preset.trim().toLowerCase() : '';
    const fallback = typeof input.preset === 'string' ? input.preset.trim().toLowerCase() : '';
    // A backdrop the user picked in the panel wins over the AI choice.
    const userPicked = presets.includes(fallback) && fallback !== 'original' ? fallback : '';
    const preset = userPicked || (presets.includes(candidate) && candidate !== 'original' ? candidate : 'sand');
    return {
      preset,
      feather: cleanNumber(source.feather, 0, 100, cleanNumber(input.feather, 0, 100, 55)),
      shadow:
        typeof source.shadow === 'boolean'
          ? source.shadow
          : typeof input.shadow === 'boolean'
            ? input.shadow
            : true,
    };
  }
  if (tool === 'face') {
    return {
      identity: cleanNumber(source.identity, 40, 100, cleanNumber(input.identity, 40, 100, 82)),
      blend: cleanNumber(source.blend, 0, 100, cleanNumber(input.blend, 0, 100, 64)),
      skinTone: cleanNumber(source.skinTone, 0, 100, cleanNumber(input.skinTone, 0, 100, 84)),
      texture: cleanNumber(source.texture, 30, 100, cleanNumber(input.texture, 30, 100, 90)),
      matchLight:
        typeof source.matchLight === 'boolean'
          ? source.matchLight
          : typeof input.matchLight === 'boolean'
            ? input.matchLight
            : true,
    };
  }
  if (tool === 'retouch') {
    return {
      skin: cleanNumber(source.skin, 0, 100, cleanNumber(input.skin, 0, 100, 55)),
      blemish: cleanNumber(source.blemish, 0, 100, cleanNumber(input.blemish, 0, 100, 45)),
      eyes: cleanNumber(source.eyes, 0, 100, cleanNumber(input.eyes, 0, 100, 40)),
      tone: cleanNumber(source.tone, 0, 100, cleanNumber(input.tone, 0, 100, 45)),
    };
  }
  if (tool === 'colorize') {
    const moods = ['natural', 'warm', 'cool'];
    const moodCandidate = typeof source.mood === 'string' ? source.mood.trim().toLowerCase() : '';
    const moodFallback = typeof input.mood === 'string' ? input.mood.trim().toLowerCase() : '';
    return {
      strength: cleanNumber(source.strength, 0, 100, cleanNumber(input.strength, 0, 100, 70)),
      warmth: cleanNumber(source.warmth, -100, 100, cleanNumber(input.warmth, -100, 100, 20)),
      // The panel pick wins over the AI pick, like the background panel.
      mood: moods.includes(moodFallback)
        ? moodFallback
        : moods.includes(moodCandidate)
          ? moodCandidate
          : 'natural',
    };
  }
  if (tool === 'sky') {
    const presets = ['blue', 'sunset', 'dramatic', 'starry'];
    const candidate = typeof source.preset === 'string' ? source.preset.trim().toLowerCase() : '';
    const fallback = typeof input.preset === 'string' ? input.preset.trim().toLowerCase() : '';
    return {
      preset: presets.includes(fallback)
        ? fallback
        : presets.includes(candidate)
          ? candidate
          : 'blue',
      opacity: cleanNumber(source.opacity, 0, 100, cleanNumber(input.opacity, 0, 100, 75)),
    };
  }
  if (tool === 'style') {
    const presets = ['oil', 'watercolor', 'anime', 'noir', 'vintage', 'cyberpunk'];
    const candidate = typeof source.preset === 'string' ? source.preset.trim().toLowerCase() : '';
    const fallback = typeof input.preset === 'string' ? input.preset.trim().toLowerCase() : '';
    return {
      preset: presets.includes(fallback)
        ? fallback
        : presets.includes(candidate)
          ? candidate
          : 'oil',
      strength: cleanNumber(source.strength, 0, 100, cleanNumber(input.strength, 0, 100, 70)),
    };
  }
  if (tool === 'expand') {
    const ratios = ['16:9', '1:1', '4:5', '3:2'];
    const candidate = typeof source.ratio === 'string' ? source.ratio.trim() : '';
    const fallback = typeof input.ratio === 'string' ? input.ratio.trim() : '';
    return {
      ratio: ratios.includes(fallback) ? fallback : ratios.includes(candidate) ? candidate : '16:9',
    };
  }
  if (tool === 'canvas') return {};
  return null;
}

async function planTool(payload, env = process.env) {
  const tool = String((payload && payload.tool) || '').trim().toLowerCase();
  const system = TOOL_PROMPTS[tool];
  if (!system) return fail('bad_request', 'Unknown AI tool.');
  if (tool === 'face' && !Array.isArray(payload.images)) {
    return fail('bad_request', 'The target and face photos are required.');
  }

  const config = readConfig(env);
  if (config.missing.length > 0) {
    return fail(
      'not_configured',
      'AI is not set up. Add the key and base URL in AI settings, then try again.',
      { missing: config.missing },
    );
  }

  const current = sanitizeTones(payload.current);
  const image = cleanImage(payload.image);
  const extraImages = Array.isArray(payload.images)
    ? payload.images.map(cleanImage).filter(Boolean).slice(0, 2)
    : [];
  const primaryImage = image || extraImages[0] || '';

  const userText = JSON.stringify({
    request: String(payload.prompt || '').slice(0, 600),
    currentSettings: payload.settings && typeof payload.settings === 'object' ? payload.settings : {},
    currentAdjustments: current,
    photoAttached: Boolean(primaryImage),
    photoCount: Math.max(primaryImage ? 1 : 0, extraImages.length),
    note: 'Return one JSON object that matches the requested shape.',
  });

  // For face plans the first image is the target and the second is the identity.
  let chat;
  if (tool === 'face' && extraImages.length > 1) {
    chat = await requestChatMulti(config, env, {
      system,
      userText,
      images: extraImages,
      timeoutMs: EDIT_TIMEOUT_MS,
    });
  } else {
    chat = await requestChat(config, env, {
      system,
      userText,
      image: primaryImage,
      timeoutMs: EDIT_TIMEOUT_MS,
    });
  }
  if (!chat.ok) return chat;

  const parsed = parseJsonObject(chat.text);
  if (!parsed) return fail('bad_response', 'The AI reply was not a usable plan. Try again.');

  let title = typeof parsed.title === 'string' ? parsed.title.trim().slice(0, 48) : '';
  if (!title) title = 'AI plan';
  let reply = typeof parsed.reply === 'string' ? parsed.reply.trim().slice(0, 300) : '';
  if (!reply) reply = 'The AI planned this step.';

  const settings = parseToolSettings(tool, parsed, payload.settings);
  const adjustmentSource =
    parsed.adjustments && typeof parsed.adjustments === 'object' && !Array.isArray(parsed.adjustments)
      ? parsed.adjustments
      : tool === 'enhance' && !parsed.settings
        ? parsed
        : null;
  let adjustments = adjustmentSource ? parseAdjustments(adjustmentSource, current, false) : null;
  if (tool === 'enhance') {
    const required = parseAdjustments(adjustmentSource, current, true);
    if (!required) return fail('bad_response', 'The AI reply was not a usable edit. Try again.');
    adjustments = required;
  } else if (adjustments) {
    // Only keep tone changes when the model actually supplied tone values.
    const hasAny = TONE_KEYS.some(
      (key) => adjustmentSource && adjustmentSource[key] !== undefined && adjustmentSource[key] !== null,
    );
    if (!hasAny) adjustments = null;
  }

  const imagePrompt =
    typeof parsed.imagePrompt === 'string' ? parsed.imagePrompt.trim().slice(0, 1200) : '';
  return {
    ok: true,
    model: chat.model,
    tool,
    title,
    reply,
    settings,
    adjustments,
    imagePrompt,
  };
}

/** Chat helper with multiple image parts (used for the face swap planner). */
async function requestChatMulti(config, env, options) {
  const images = Array.isArray(options.images) ? options.images : [];
  return requestChatWithImages(config, env, options, images);
}

async function resolveImageModel(config, env) {
  if (config.imageModel) return { model: config.imageModel };
  if (config.model && isImageModel(config.model)) return { model: config.model };

  const cacheKey = `image\n${config.baseUrl}\n${config.key}`;
  const cached = modelCache.get(cacheKey);
  if (cached && Date.now() - cached.at < MODEL_CACHE_TTL_MS) {
    if (cached.model) return { model: cached.model };
    return {
      error: 'no_image_model',
      detail:
        'The AI provider has no image model. Set an image model in AI settings, or use the local tool instead.',
    };
  }

  const result = await requestJson(
    `${config.baseUrl}/models`,
    { method: 'GET', headers: { Authorization: `Bearer ${config.key}` } },
    STATUS_TIMEOUT_MS,
  );
  if (result.networkError) {
    return {
      error: 'unreachable',
      detail:
        result.networkError === 'timeout'
          ? 'The AI gateway did not answer in time.'
          : 'The AI gateway is not reachable.',
    };
  }
  if (result.status === 401 || result.status === 403) {
    return { error: 'provider_error', detail: 'The AI provider rejected the API key.' };
  }
  if (!result.ok) {
    return {
      error: 'provider_error',
      detail: 'The provider did not list models, so no image model could be found.',
    };
  }
  const models = extractModels(result.data);
  const found = models.find(isImageModel) || '';
  modelCache.set(cacheKey, { at: Date.now(), model: found });
  while (modelCache.size > MODEL_CACHE_MAX) {
    const oldest = modelCache.keys().next().value;
    if (oldest === undefined) break;
    modelCache.delete(oldest);
  }
  if (!found) {
    return {
      error: 'no_image_model',
      detail:
        'The AI provider has no image model. Set an image model in AI settings, or use the local tool instead.',
    };
  }
  return { model: found };
}

function dataUrlToBlob(dataUrl) {
  const match = /^data:(image\/(?:png|jpe?g|webp));base64,([A-Za-z0-9+/=]+)$/i.exec(dataUrl);
  if (!match) return null;
  const mime = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  const buffer = Buffer.from(match[2], 'base64');
  const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
  return { buffer, mime, ext };
}

function pickSize(width, height) {
  const ratio = Number(width) > 0 && Number(height) > 0 ? Number(width) / Number(height) : 1;
  if (ratio > 1.15) return '1536x1024';
  if (ratio < 0.87) return '1024x1536';
  return '1024x1024';
}

async function urlToDataUrl(url, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) return '';
    const type = (response.headers.get('content-type') || 'image/png').split(';')[0].trim();
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length === 0 || buffer.length > 18 * 1024 * 1024) return '';
    const mime = /^image\/(png|jpe?g|webp)$/i.test(type) ? type.toLowerCase() : 'image/png';
    return `data:${mime === 'image/jpg' ? 'image/jpeg' : mime};base64,${buffer.toString('base64')}`;
  } catch {
    return '';
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Calls the provider's OpenAI-compatible image edit endpoint with one or more
 * source photos and a text instruction. Returns a data URL for the result.
 */
async function generateImage(payload, env = process.env) {
  let prompt = String((payload && payload.prompt) || '').trim();
  if (prompt.length < 2) return fail('bad_request', 'Describe the image change.');
  if (prompt.length > 1200) prompt = prompt.slice(0, 1200);

  const config = readConfig(env);
  if (config.missing.length > 0) {
    return fail(
      'not_configured',
      'AI is not set up. Add the key and base URL in AI settings, then try again.',
      { missing: config.missing },
    );
  }

  const sources = Array.isArray(payload && payload.images) ? payload.images : [];
  const images = sources.map(cleanImage).filter(Boolean).slice(0, 3);
  if (images.length === 0) return fail('bad_request', 'A source photo is required.');
  const blobs = images.map(dataUrlToBlob).filter(Boolean);
  if (blobs.length === 0) return fail('bad_request', 'The source photo is not a valid image.');

  const resolved = await resolveImageModel(config, env);
  if (resolved.error) {
    return fail(resolved.error, resolved.detail, { imageModelRequired: resolved.error === 'no_image_model' });
  }
  const model = resolved.model;
  const preferred = pickSize(payload && payload.width, payload && payload.height);
  // Some gateways reject non-square sizes, and some reject the size field
  // itself. Try a short list of supported shapes until one is accepted.
  const sizes = [preferred];
  if (preferred !== '1024x1024') sizes.push('1024x1024');
  sizes.push('');

  let result = null;
  for (const size of sizes) {
    const form = new FormData();
    form.append('model', model);
    form.append('prompt', prompt);
    if (size) form.append('size', size);
    form.append('n', '1');
    blobs.forEach((blob, index) => {
      const field = blobs.length === 1 ? 'image' : 'image[]';
      form.append(
        field,
        new Blob([blob.buffer], { type: blob.mime }),
        `photo-${index + 1}.${blob.ext}`,
      );
    });
    result = await requestJson(
      `${config.baseUrl}/images/edits`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${config.key}` },
        body: form,
      },
      IMAGE_TIMEOUT_MS,
    );
    if (result.ok || result.networkError) break;
    // Only size-related rejections are worth retrying.
    if (!(result.status === 400 || result.status === 422)) break;
  }

  if (!result.ok) {
    if (result.networkError) {
      return fail(
        'unreachable',
        result.networkError === 'timeout'
          ? 'The AI image model did not answer in time. Try again.'
          : 'The AI gateway is not reachable.',
      );
    }
    if (result.status === 404 || result.status === 405) {
      return fail(
        'no_image_model',
        'The AI provider does not support image edits at this base URL.',
        { imageModelRequired: true },
      );
    }
    return errorFromResult(result);
  }

  const first =
    result.data && Array.isArray(result.data.data) && result.data.data.length > 0
      ? result.data.data[0]
      : null;
  let imageData = '';
  if (first && typeof first.b64_json === 'string' && first.b64_json.length > 0) {
    if (first.b64_json.length > MAX_RESULT_CHARS) {
      return fail('bad_response', 'The AI image result was too large.');
    }
    imageData = `data:image/png;base64,${first.b64_json}`;
  } else if (first && typeof first.url === 'string' && first.url) {
    imageData = await urlToDataUrl(first.url, EDIT_TIMEOUT_MS);
  }
  if (!imageData) {
    return fail('bad_response', 'The AI image reply did not contain an image. Try again.');
  }
  return { ok: true, model, image: imageData };
}

module.exports = {
  KEY_ENV_NAMES,
  BASE_ENV,
  MODEL_ENV,
  IMAGE_MODEL_ENV,
  TONE_KEYS,
  LIMITS,
  getStatus,
  generateEdit,
  generateImage,
  planTool,
  parseEditPayload,
  readConfig,
  isImageModel,
};
