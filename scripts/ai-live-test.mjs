import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

/**
 * Live AI provider test.
 *
 * Uses the same AI settings as the app: saved .facet-ai.json (or FACET_AI_SETTINGS),
 * then process environment, then .env.local / .env in the project folder. It sends
 * a tiny 320x240 test photo to your provider to check the real connection.
 *
 * Run: npm run test:ai
 * Full test with one image-model call: FACET_TEST_IMAGE=1 npm run test:ai
 */

const require = createRequire(import.meta.url);
const llm = require('../electron/llm.cjs');
const aiStore = require('../electron/ai-store.cjs');

const root = process.cwd();
const photoPath = path.join(root, 'scripts', 'fixtures', 'ai-test-photo.jpg');
const settingsPath = process.env.FACET_AI_SETTINGS || path.join(root, '.facet-ai.json');

function loadEnvFile(filePath, env) {
  if (!fs.existsSync(filePath)) return;
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const match = trimmed.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!match) continue;
    if (env[match[1]] !== undefined) continue;
    env[match[1]] = match[2].trim().replace(/^(['"])(.*)\1$/, '$2');
  }
}

const baseEnv = { ...process.env };
loadEnvFile(path.join(root, '.env.local'), baseEnv);
loadEnvFile(path.join(root, '.env'), baseEnv);
const env = aiStore.resolveEnv(settingsPath, baseEnv);
const config = llm.readConfig(env);

const results = [];
let failed = 0;

function pass(name, detail = '') {
  results.push(`PASS  ${name}${detail ? ` — ${detail}` : ''}`);
}

function fail(name, detail) {
  failed += 1;
  results.push(`FAIL  ${name} — ${detail}`);
}

function skip(name, detail) {
  results.push(`SKIP  ${name} — ${detail}`);
}

function within(value, key) {
  const limits = llm.LIMITS[key];
  const number = Number(value);
  return Number.isFinite(number) && number >= limits[0] && number <= limits[1];
}

function checkTones(adjustments) {
  const missing = llm.TONE_KEYS.filter((key) => !within(adjustments?.[key], key));
  if (missing.length > 0) throw new Error(`Tone values out of range or missing: ${missing.join(', ')}`);
}

async function main() {
  if (!fs.existsSync(photoPath)) {
    throw new Error(`Test photo is missing: ${photoPath}`);
  }
  if (config.missing.length > 0) {
    throw new Error(
      `AI is not configured (${config.missing.join(', ')}). Set Free_llm_api_base_url and Free_llm_api_key, or save AI settings in the app.`,
    );
  }
  const dataUrl = `data:image/jpeg;base64,${fs.readFileSync(photoPath).toString('base64')}`;
  const current = {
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
  };

  // 1. Connection and models.
  const status = await llm.getStatus(env);
  if (status.state !== 'connected') {
    throw new Error(`Provider status is "${status.state}": ${status.detail}`);
  }
  pass('Connection', `model ${status.model}; listed ${status.models.length} model(s)`);

  // 2. Edit AI with vision input.
  const edit = await llm.generateEdit(
    { prompt: 'Warm golden hour light, keep it natural', current, image: dataUrl },
    env,
  );
  if (!edit.ok) fail('Edit AI', edit.error || edit.code || 'unknown error');
  else {
    try {
      checkTones(edit.adjustments);
      pass('Edit AI', `${edit.title} — 10 tone controls returned`);
    } catch (error) {
      fail('Edit AI', error instanceof Error ? error.message : String(error));
    }
  }

  // 3. Tool plans.
  for (const tool of [
    'enhance',
    'retouch',
    'colorize',
    'sky',
    'style',
    'expand',
    'canvas',
    'restore',
    'upscale',
    'background',
    'face',
  ]) {
    const payload = {
      tool,
      image: dataUrl,
      images: tool === 'face' ? [dataUrl, dataUrl] : undefined,
      current,
      settings: {},
      prompt: tool === 'canvas' ? 'Make the background softer and warmer' : '',
    };
    const plan = await llm.planTool(payload, env);
    if (!plan.ok) {
      fail(`${tool} plan`, plan.error || plan.code || 'unknown error');
      continue;
    }
    if (tool === 'enhance') {
      try {
        checkTones(plan.adjustments);
        pass('enhance plan', plan.title || 'ok');
      } catch (error) {
        fail('enhance plan', error instanceof Error ? error.message : String(error));
      }
    } else if (!plan.settings || typeof plan.settings !== 'object') {
      fail(`${tool} plan`, 'no settings returned');
    } else {
      pass(`${tool} plan`, plan.title || 'ok');
    }
  }

  // 4. Optional real image-model call. This may use paid provider credits.
  if (process.env.FACET_TEST_IMAGE !== '1') {
    skip('Image model', 'set FACET_TEST_IMAGE=1 to run one real image edit');
  } else {
    const image = await llm.generateImage(
      {
        prompt:
          'Replace the background with a warm sand studio backdrop. Keep the subject and its shape the same.',
        images: [dataUrl],
        width: 320,
        height: 240,
      },
      env,
    );
    if (image.ok && typeof image.image === 'string' && image.image.startsWith('data:image/')) {
      pass('Image model', `${image.model} returned an image`);
    } else if (image.code === 'no_image_model') {
      skip('Image model', image.error || 'provider has no image model');
    } else {
      fail('Image model', image.error || image.code || 'no image returned');
    }
  }
}

try {
  await main();
} catch (error) {
  fail('Setup', error instanceof Error ? error.message : String(error));
}

const host = (() => {
  try {
    return new URL(config.baseUrl).host;
  } catch {
    return '(no base URL)';
  }
})();

console.log(`Facet live AI provider test — ${host}`);
console.log(`Chat model: ${config.model || '(auto)'} · Image model: ${config.imageModel || '(auto)'}`);
for (const line of results) console.log(line);
console.log(failed === 0 ? 'Result: PASSED' : `Result: FAILED (${failed} failed)`);
process.exitCode = failed === 0 ? 0 : 1;
