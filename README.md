# Facet — Photo Studio

Facet is a free, open-source AI photo editor for Windows 11. It pairs a warm, local darkroom workspace with AI tools that share one provider connection.

**Version:** v2.2 (package `2.2.0`) · **License:** MIT · **Platform:** Windows 11 x64

## AI toolkit v2.2

- **All AI tools use one connection.** Edit AI, Enhance, Retouch, Prompt, Style, Sky, Colorize, Expand, Face swap, Restore, Upscale, and Background share the base URL, key, and models from AI settings or environment values.
- **Prompt tool (free-form):** describe any change in plain words, such as removing an object, changing clothes, adding light, or building a new scene. AI plans it and the provider image model changes the pixels.
- **Retouch:** soften skin and temporary blemishes, brighten eyes, and even tone while keeping pores and identity. AI image model first, local render fallback.
- **Style:** oil paint, watercolor, anime, film noir, vintage, or cyberpunk. AI image model first, local style filter fallback.
- **Sky:** clear day, sunset, storm, or starry night. AI image model first, local sky blend fallback.
- **Colorize:** natural, warm, or cool color for black-and-white and faded prints. AI image model first, local tone colorize fallback.
- **Expand:** extend the frame to 16:9, 1:1, 4:5, or 3:2. AI image model first, local blurred-edge extend fallback. The new size becomes the working frame.
- **Edit AI sets ten controls:** exposure, contrast, highlights, shadows, warmth, tint, vibrance, fade, vignette, and sharpness. All ten work in the preview, histogram, undo, and export.
- **Enhance** asks AI for a natural tone plan when connected, or uses the local preset.
- **Restore** works on every photo, including the archive sample. AI plans the repair. If the provider has an image model, AI restores the pixels. Otherwise a local repair runs on this PC: fade levels, dust cleanup, denoise, colorize, and sharpening.
- **Upscale** asks AI for detail and noise settings, then renders a real 4K result on this PC and makes it the working frame.
- **Background** asks AI for a backdrop and uses the provider's image model when one is available. Otherwise an on-device cutout (subject/backdrop color models plus smoothing) and backdrop composite runs on this PC.
- **Face swap** asks AI to plan the blend, then swaps faces with the provider's image model. It needs an image model on the same API; without one it shows a clear message and changes nothing.
- **Phone import** uses a real local-network relay. Open the shown address on a phone on the same Wi-Fi, pick photos, and they arrive in the filmstrip. No cloud account and no placeholder code.

### AI connection fixes

- **Chat model choice:** when no model is set, Facet skips embedding, speech, audio, moderation, and image models and picks a chat or vision model from the provider list.
- **Automatic retry:** if an auto-selected model returns 400, 404, or 422, Facet tries the next chat model from the list.
- **Robust plan parsing:** replies with code fences, extra text, or trailing commas still parse as JSON.
- **Clear provider errors:** errors include the provider's own message so a wrong model, key, or endpoint is easy to see.
- **Image model detection:** image model names cover more families (Flux, DALL-E, gpt-image, Imagen, Stable Diffusion, SDXL, Seedream, Recraft, Ideogram, and more). Image edits retry with supported sizes and then with no size field.
- **Vision fallback:** if the chat model rejects image input, Facet retries as text only, so the edit still works.
- **Image model setting:** set it in AI settings (optional field) or `Free_llm_image_model`. If empty, Facet finds a listed image model automatically.
- **Local fallbacks:** Enhance, Retouch, Style, Sky, Colorize, Expand, Restore, Upscale, and Background still work when AI is offline. Prompt and Face swap need an image model and say so clearly.
- **Live provider test:** `npm run test:ai` checks your real provider with a tiny test photo.

## What is new in v2.2

- **Twelve tool tabs:** Edit, Enhance, Retouch, Prompt, Style, Sky, Colorize, Expand, Face swap, Restore, Upscale, Background.
- **No placeholder features:** the old phone QR placeholder is replaced by a working local relay, the archive sample no longer uses a bundled restored frame, and every tool badge shows real local/AI behavior.
- **Manual frame and slider tools:** crop presets, crop zoom and position, horizontal flip, double-click slider reset.
- **Better local background cutout** with color models, smoothing, connected regions, and hole filling.
- **Accurate AI privacy docs** in the app and README.

## Manual editing update

- **Frame controls in Manual:** crop presets (Original, 1:1, 4:5, 3:2, 16:9), crop zoom (100–300%), crop horizontal and vertical position, and horizontal flip. The preview, histogram, and export all use the same crop and flip.
- **Double-click any slider** to reset it to its default value.
- **Clear crop and flip** with one button or the Frame chip in the Edit stack. Single adjustments can still be removed from the stack as before.
- **Improved local background:** the on-device fallback separates subject from backdrop with color models, smoothing, and connected regions instead of a fixed oval, giving cleaner edges when AI is offline.

## What is new in v2.1

- **Bug fixes**
  - Desktop settings now live in the documented `%APPDATA%\Facet\` folder. Old `facet.env` and `facet-ai.json` files are copied there once.
  - Ctrl+Z inside the AI prompt or a settings field edits the text only. It no longer undoes the photo.
  - The histogram stays visible while you drag a slider.
  - Saved files use the same sharpness as the preview.
  - AI edits accept the full slider range (±100 instead of ±40).
  - Saving AI settings with an empty model no longer erases the saved model.
  - Photo drops from Windows file managers with no MIME type now import by file extension.
  - A drag that ends on the same value no longer adds a useless undo step.
- **Performance**
  - Slider drags update once per screen frame.
  - The histogram reuses decoded images instead of loading the photo again on each change.
  - The top bar, tool rail, and filmstrip thumbnails skip re-renders while you drag a slider.
  - Photo batches decode in parallel.
  - The AI bridge remembers the listed model for 60 seconds, so each edit makes one fewer request.

## What is new in v2

- **Dedicated Edit panel** — the first tool in the rail. It has two tabs:
  - **Manual:** live histogram, six look presets, ten tone controls, an Edit stack that lets you remove single adjustments, copy/paste settings between photos, reset, and auto enhance.
  - **AI assist:** describe the change in plain words, pick an example prompt, then apply the result with one click. You can fine-tune the result in Manual.
- **AI edit assistant** — connected to any OpenAI-compatible chat provider through project secrets. When the model accepts image input, Facet sends a small preview copy of the photo so the model can judge its light and color. The model returns careful global tone values; it never returns image content.
- **AI settings panel** — change the API base URL, API key, chat model, and optional image model in the app. All AI tools share the same saved connection.
- **Security** — the API key is read only by the Electron main process or the Vite dev server. The browser and renderer never receive the key, and the key is never bundled into the app, logged, or committed.
- **UI polish** — live AI status in the header and status bar, AI result cards, smoother look tiles, edit chips, updated v2 labels, and better small-screen behavior.

## Download

Get the latest Windows build from [Releases](https://github.com/asnsigma-afk/facet-photo-studio/releases):

- `Facet-2.2.0-Setup-x64.exe` — installer for Windows 11.
- `Facet-2.2.0-win-x64-portable.zip` — portable folder build. Unzip and run `Facet.exe`.

The Windows builds are produced and smoke-tested on a Windows runner by the [Windows build & release workflow](.github/workflows/windows-release.yml). The release tag follows the `package.json` version.

> Earlier versions remain available at tag [`v2.1.0`](https://github.com/asnsigma-afk/facet-photo-studio/releases/tag/v2.1.0), [`v2.0.0`](https://github.com/asnsigma-afk/facet-photo-studio/releases/tag/v2.0.0), and [`v1.0.0`](https://github.com/asnsigma-afk/facet-photo-studio/releases/tag/v1.0.0).

## AI provider setup

Facet reads these environment variables:

| Variable | Required | Purpose |
| --- | --- | --- |
| `Free_llm_api_key` | Yes | API key for the provider. `Free_llm_api_keys` is also accepted. |
| `Free_llm_api_base_url` | Yes | OpenAI-compatible base URL, including `/v1` (for example `http://127.0.0.1:<port>/v1`). |
| `Free_llm_model` | No | Chat or vision model name. If unset, Facet picks a chat or vision model from `GET <base>/models` and skips non-chat models. |
| `Free_llm_image_model` | No | Image model for Prompt, Retouch, Style, Sky, Colorize, Expand, Face swap, Background, and AI Restore. If unset, Facet chooses an image model listed by the provider. |

Never put real values in source files or commits. Choose one of these safe places:

1. **In-app AI settings panel** — open the gear button in the top bar (or the gear in the Edit panel's AI card), enter the API base URL, API key, optional chat model, and optional image model, then save. Every AI tool uses this connection. Values are stored on this PC only: `%APPDATA%\Facet\facet-ai.json` in the desktop app, or `.facet-ai.json` on the local dev server. Saved values take priority over environment variables. The key is never shown again or sent to the renderer.
2. **Project secrets / environment** — set the names above in your project settings or shell. `npm run dev` and the Electron app read them at runtime.
3. **Desktop env file** — the packaged app also reads optional values from `%APPDATA%\Facet\facet.env`. Copy `.env.example` there and fill in your own values. Environment variables take priority over this file.

The AI bridge calls `GET <base>/models` to check the connection, `POST <base>/chat/completions` to plan edits and tool settings (with an optional image part for vision models), and `POST <base>/images/edits` for Prompt, Retouch, Style, Sky, Colorize, Expand, Face swap, Background, and AI Restore when an image model exists. If the gateway is offline or not configured, Facet keeps working as a local editor and shows the AI status clearly in the Edit panel, header, and status bar.

## Editor features

- Import JPG, PNG, and WebP photos by file picker, drag and drop, or the local-network phone relay.
- Live on-device tone engine: exposure, contrast, highlights, shadows, warmth, tint, vibrance (including true black and white at -100), fade, vignette, and sharpening.
- Frame tools: crop presets (Original, 1:1, 4:5, 3:2, 16:9), crop zoom and position sliders, horizontal flip, and reset.
- Double-click any slider to reset it to its default value.
- Six ready looks: Natural, Golden hour, Soft portrait, Moody film, Clean mono, Studio crisp.
- Undo/redo history (up to 24 steps), compare wipe, zoom, filmstrip, histogram, reset, copy/paste settings.
- Export JPEG, PNG, or WebP at original size, 2×, or 4K, with crop, flip, edits, sharpening, and resizing applied on-device.

## Limits and fallbacks

- Prompt and Face swap need an image model on the configured API. If the provider has none, Facet tells you and leaves the photo unchanged.
- Background, Restore, Retouch, Style, Sky, Colorize, and Expand use AI image edits when an image model is available. Without one they run on-device: the background fallback builds a subject cutout from color models and smoothing, and the other fallbacks use local canvas renders.
- Upscale renders a real 4K frame on this PC with interpolation, noise control, and detail sharpening. AI chooses the settings; the model does not repaint pixels.
- Phone import runs a small local HTTP relay. The phone and computer must be on the same network, and the computer firewall must allow the local port. The desktop app shows its LAN address; the browser preview shows the current dev-server address.
- AI tools need the configured provider gateway to be running. Local fallbacks need no AI connection.

## Develop

Requirements: Node.js 22+ (Node 24 recommended), npm, and Windows 11 for building and testing the Windows installer.

```bash
npm ci
npm run dev          # browser preview at http://localhost:3000
npm run desktop      # Vite dev server + Electron shell
npm run typecheck
npm run build
npm run test:ai     # live check against your real AI provider
```

### Test with your real provider

`npm run test:ai` uses the same saved settings as the app: `.facet-ai.json` (or `FACET_AI_SETTINGS`), then environment variables, then `.env.local` / `.env` in the project folder. It sends the tiny 320×240 test photo in `scripts/fixtures/ai-test-photo.jpg` and checks:

1. Connection and model listing.
2. Edit AI with vision input (all ten tone controls).
3. Plans for Enhance, Retouch, Prompt, Style, Sky, Colorize, Expand, Restore, Upscale, Background, and Face swap.
4. Optional image-model call — skipped unless you set `FACET_TEST_IMAGE=1`. That call can use provider credits.

```bash
npm run test:ai
FACET_TEST_IMAGE=1 npm run test:ai
```

The script never prints your API key. It prints `PASS`, `SKIP`, or `FAIL` for each check and exits with code 1 if any check fails. With a provider that has no image model, the image check reports `SKIP`.

### Package for Windows

```bash
npm run dist:win     # NSIS installer + unpacked app in release/ (run on Windows)
npm run pack:win     # unpacked app only; works on Linux for the win-unpacked folder
npm run smoke:desktop # launch the packaged app and check the Edit panel
```

`npm run smoke:desktop` launches the packaged app with `playwright-core` and checks the first screen, the Edit panel, look presets, sliders, and the AI tab. On Windows it expects `release/win-unpacked/Facet.exe` unless `FACET_SMOKE_EXE` points to another executable.

On Linux, NSIS installer creation needs Wine. The GitHub Windows workflow uses a real Windows runner, so no Wine is needed there.

## Project layout

```
electron/          Electron main, preload, shared LLM bridge, AI settings store, and phone relay
src/               React renderer (App, Stage, Inspector, EditPanel, Modals)
src/lib/           Image engine (image.ts), local tool renders (tools.ts), AI client (ai.ts), phone client (phone.ts)
src/data.ts        Tools, looks, presets, sample definitions
scripts/           Desktop smoke test and live AI provider test
build/             App icons
public/samples/    Bundled demo photos
vite.config.ts     Vite dev/preview server + /api/ai and /api/phone middleware
```

## Privacy and security

- Manual edits (tone controls, crop, flip), local tool fallbacks, and exports run on your PC and make no network requests.
- AI requests run only when AI is connected and you start an AI action (Edit AI, Enhance, Retouch, Prompt, Style, Sky, Colorize, Expand, Restore, Upscale, Background, or Face swap).
- What leaves your PC in an AI request:

| Data | Sent? | Details |
| --- | --- | --- |
| Text prompt and current settings | Yes | Your prompt, slider values, and tool settings needed to plan or apply the change. |
| Photo preview | Yes, resized JPEG copy | All AI plans (Edit AI, Enhance, Retouch, Prompt, Style, Sky, Colorize, Expand, Restore, Upscale, Background, Face swap) use a 768 px long-edge preview. AI image edits use up to 1400 px for Prompt, Retouch, Style, Sky, Colorize, Expand, and Restore; up to 1200 px for Background; and two previews up to 1200 px each for Face swap. The Upscale 4K render stays local. |
| Original photo file and file name | No | Facet never uploads the original file bytes or its file name. |
| API key | No | The key is used only as the `Authorization` header from the Electron main process or Vite dev server to your configured provider. It is never sent to the renderer or to any other service. |

- The provider you configure receives the preview and settings under its own privacy policy. Choose a provider you trust. Facet does not operate an intermediary server.
- Without an image model, Background, Restore, Retouch, Style, Sky, Colorize, and Expand stay local; Prompt and Face swap change nothing and show a message.
- Phone photos travel only through the local relay between your phone and this computer. They are not uploaded to the internet.
- The key never reaches the renderer: Electron uses IPC through a sandboxed preload; browser preview uses the same-origin `/api/ai` route on the Vite server.
- The Electron window uses `contextIsolation`, disabled `nodeIntegration`, and `sandbox: true`.
- `.env` files are ignored by git. Use `.env.example` as a template.

## License

MIT © Facet contributors. See [LICENSE](LICENSE).
