'use strict';

/**
 * Local AI settings store.
 *
 * Keeps the provider base URL, model, and API key in one small JSON file on
 * this PC. The key is never sent to the renderer: callers only receive a
 * masked hint. Stored values override environment variables so the in-app
 * settings panel always wins; when nothing is stored, env vars are the
 * fallback. Every AI request resolves its config through resolveEnv(), so all
 * AI tools share the same connection.
 */

const fs = require('node:fs');
const path = require('node:path');

const KEY_ENV_NAMES = ['Free_llm_api_key', 'Free_llm_api_keys'];
const BASE_ENV = 'Free_llm_api_base_url';
const MODEL_ENV = 'Free_llm_model';
const IMAGE_MODEL_ENV = 'Free_llm_image_model';
const MAX_BASE = 500;
const MAX_KEY = 500;
const MAX_MODEL = 120;

function cleanBaseUrl(raw) {
  const value = String(raw == null ? '' : raw).trim().replace(/\/+$/, '');
  if (!value) return '';
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
  } catch {
    return '';
  }
  return value;
}

function readStored(file) {
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { baseUrl: '', apiKey: '', model: '', imageModel: '' };
    }
    return {
      baseUrl: cleanBaseUrl(raw.baseUrl),
      apiKey: typeof raw.apiKey === 'string' ? raw.apiKey.trim() : '',
      model: typeof raw.model === 'string' ? raw.model.trim() : '',
      imageModel: typeof raw.imageModel === 'string' ? raw.imageModel.trim() : '',
    };
  } catch {
    return { baseUrl: '', apiKey: '', model: '', imageModel: '' };
  }
}

function writeStored(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(data, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(temp, file);
  try {
    fs.chmodSync(file, 0o600);
  } catch {
    // Some file systems (for example FAT/exFAT) do not support chmod.
  }
}

function readEnvValue(env, names) {
  for (const name of names) {
    const raw = env && env[name];
    if (typeof raw === 'string' && raw.trim()) return raw.trim();
  }
  return '';
}

function effective(file, env) {
  const safeEnv = env || process.env;
  const stored = readStored(file);
  const envKey = readEnvValue(safeEnv, KEY_ENV_NAMES).split(/[\s,]+/)[0] || '';
  const envBase = cleanBaseUrl(safeEnv[BASE_ENV]);
  const envModel = String((safeEnv && safeEnv[MODEL_ENV]) || '').trim();
  const envImageModel = String((safeEnv && safeEnv[IMAGE_MODEL_ENV]) || '').trim();
  return {
    stored,
    envKey,
    envBase,
    envModel,
    envImageModel,
    apiKey: stored.apiKey || envKey,
    baseUrl: stored.baseUrl || envBase,
    model: stored.model || envModel,
    imageModel: stored.imageModel || envImageModel,
  };
}

function maskKey(key) {
  if (!key) return null;
  return key.length >= 8 ? `••••${key.slice(-4)}` : '••••';
}

function publicSettings(file, env) {
  const info = effective(file, env);
  const saved = Boolean(
    info.stored.baseUrl || info.stored.apiKey || info.stored.model || info.stored.imageModel,
  );
  return {
    baseUrl: info.baseUrl,
    model: info.model,
    imageModel: info.imageModel,
    hasKey: Boolean(info.apiKey),
    keyHint: info.stored.apiKey ? maskKey(info.stored.apiKey) : info.envKey ? '••••' : null,
    keySource: info.stored.apiKey ? 'saved' : info.envKey ? 'env' : 'none',
    saved,
    configured: Boolean(info.apiKey && info.baseUrl),
  };
}

function resolveEnv(file, env) {
  const info = effective(file, env);
  const merged = { ...(env || process.env) };
  if (info.baseUrl) merged[BASE_ENV] = info.baseUrl;
  if (info.apiKey) merged[KEY_ENV_NAMES[0]] = info.apiKey;
  if (info.model) merged[MODEL_ENV] = info.model;
  if (info.imageModel) merged[IMAGE_MODEL_ENV] = info.imageModel;
  return merged;
}

function saveSettings(file, input, env) {
  const body = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const rawBase = typeof body.baseUrl === 'string' ? body.baseUrl.trim() : '';
  const baseUrl = cleanBaseUrl(rawBase);
  if (!baseUrl) {
    return {
      ok: false,
      code: 'bad_base_url',
      error: 'Enter a valid http:// or https:// base URL, such as http://127.0.0.1:31415/v1.',
    };
  }
  if (baseUrl.length > MAX_BASE) {
    return { ok: false, code: 'bad_base_url', error: 'The base URL is too long.' };
  }

  const stored = readStored(file);
  let apiKey = body.clearKey === true ? '' : stored.apiKey;
  if (typeof body.apiKey === 'string' && body.apiKey.trim()) {
    apiKey = body.apiKey.trim().split(/[\s,]+/)[0];
    if (apiKey.length > MAX_KEY) {
      return { ok: false, code: 'bad_key', error: 'The API key is too long.' };
    }
  }

  // An omitted model field keeps the saved model; an empty string clears it.
  const model = typeof body.model === 'string' ? body.model.trim() : stored.model;
  if (model.length > MAX_MODEL) {
    return { ok: false, code: 'bad_model', error: 'The model name is too long.' };
  }
  const imageModel = typeof body.imageModel === 'string' ? body.imageModel.trim() : stored.imageModel;
  if (imageModel.length > MAX_MODEL) {
    return { ok: false, code: 'bad_model', error: 'The image model name is too long.' };
  }

  try {
    writeStored(file, { baseUrl, apiKey, model, imageModel });
  } catch {
    return { ok: false, code: 'write_failed', error: 'The settings file could not be saved on this PC.' };
  }
  return { ok: true, settings: publicSettings(file, env) };
}

function clearSettings(file, env) {
  try {
    if (fs.existsSync(file)) fs.unlinkSync(file);
  } catch {
    return { ok: false, code: 'clear_failed', error: 'The saved settings file could not be removed.' };
  }
  return { ok: true, settings: publicSettings(file, env) };
}

module.exports = {
  publicSettings,
  resolveEnv,
  saveSettings,
  clearSettings,
};
