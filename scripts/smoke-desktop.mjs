import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { _electron as electron } from 'playwright-core';

/**
 * Desktop smoke test. Runs the packaged app and checks the first screen,
 * the new Edit panel, and the AI tab. Uses no provider secrets.
 */
const executablePath = resolve(
  process.env.FACET_SMOKE_EXE || 'release/win-unpacked/Facet.exe',
);

if (!existsSync(executablePath)) {
  console.error(`Smoke test could not find the app: ${executablePath}`);
  process.exit(1);
}

let app;
try {
  app = await electron.launch({ executablePath, args: [], timeout: 60000 });
  const page = await app.firstWindow({ timeout: 45000 });
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error') pageErrors.push(message.text());
  });

  await page.waitForSelector('.app', { timeout: 20000 });
  await page.waitForSelector('.edit-panel', { timeout: 15000 });

  const title = await page.title();
  const railItems = await page.locator('.rail-item').count();
  const looks = await page.locator('.look-tile').count();
  const sliderLabels = await page
    .locator('.edit-manual input[type="range"]')
    .evaluateAll((items) => items.map((item) => item.getAttribute('aria-label') || ''));
  const toneNames = [
    'Exposure',
    'Contrast',
    'Highlights',
    'Shadows',
    'Warmth',
    'Tint',
    'Vibrance',
    'Fade',
    'Vignette',
    'Sharpness',
  ];
  const sliders = sliderLabels.filter((label) => toneNames.includes(label)).length;
  const cropSliders = sliderLabels.filter((label) => label.startsWith('Crop ')).length;

  if (railItems !== 12) throw new Error(`Expected 12 tool tabs, found ${railItems}.`);
  if (looks !== 6) throw new Error(`Expected 6 look presets, found ${looks}.`);
  if (sliders !== 10) throw new Error(`Expected 10 tone sliders, found ${sliders}.`);
  if (cropSliders !== 3) throw new Error(`Expected 3 crop sliders, found ${cropSliders}.`);

  // Apply a look and check the edit stack updates.
  await page.locator('.look-tile', { hasText: 'Moody film' }).click();
  await page.waitForSelector('.edit-chip');
  const selectedLook = await page.locator('.look-tile.active').innerText();
  if (!selectedLook.includes('Moody film')) throw new Error('Look preset did not apply.');

  // Open the AI tab and check the prompt controls are present.
  await page.locator('#edit-tab-ai').click();
  await page.waitForSelector('#ai-edit-prompt');
  const applyLabel = await page.locator('.ai-apply').innerText();
  if (!applyLabel.includes('Apply with AI')) throw new Error('AI apply button is missing.');

  // Switch to new tools and back, to catch broken panel wiring.
  await page.locator('.rail-item', { hasText: 'Prompt' }).click();
  await page.waitForSelector('#canvas-prompt');
  await page.locator('.rail-item', { hasText: 'Style' }).click();
  await page.waitForSelector('.preset-grid');
  await page.locator('.rail-item', { hasText: 'Enhance' }).click();
  await page.waitForSelector('.inspector');
  await page.locator('.rail-item', { hasText: 'Edit' }).click();
  await page.waitForSelector('.edit-panel');

  if (pageErrors.length > 0) {
    throw new Error(`Renderer errors: ${pageErrors.join(' | ')}`);
  }

  console.log(
    JSON.stringify({
      ok: true,
      title,
      railItems,
      looks,
      sliders,
      executablePath,
    }),
  );
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  if (app) await app.close().catch(() => {});
}
