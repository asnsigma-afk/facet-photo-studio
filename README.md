# Facet — Photo Studio

Facet is a free, open-source AI photo editor for Windows 11. It pairs a warm, local darkroom workspace with an optional AI edit assistant.

**Version:** v2.1 (package `2.1.0`) · **License:** MIT · **Platform:** Windows 11 x64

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
  - **Manual:** live histogram, six look presets, five tone controls, an Edit stack that lets you remove single adjustments, copy/paste settings between photos, reset, and auto enhance.
  - **AI assist:** describe the change in plain words, pick an example prompt, then apply the result with one click. You can fine-tune the result in Manual.
- **AI edit assistant** — connected to any OpenAI-compatible chat provider through project secrets. The model returns careful global tone values (exposure, contrast, warmth, vibrance, sharpness), never image content. Your photo is **not** sent to the AI service.
- **AI settings panel** — change the API base URL, API key, and model in the app. All AI tools share the same saved connection.
- **Security** — the API key is read only by the Electron main process or the Vite dev server. The browser and renderer never receive the key, and the key is never bundled into the app, logged, or committed.
- **UI polish** — live AI status in the header and status bar, AI result cards, smoother look tiles, edit chips, updated v2 labels, and better small-screen behavior.

## Download

Get the latest Windows build from [Releases](https://github.com/asnsigma-afk/facet-photo-studio/releases):

- `Facet-2.1.0-Setup-x64.exe` — installer for Windows 11.
- `Facet-2.1.0-win-x64-portable.zip` — portable folder build. Unzip and run `Facet.exe`.

The Windows builds are produced and smoke-tested on a Windows runner by the [Windows build & release workflow](.github/workflows/windows-release.yml). The release tag follows the `package.json` version.

> Earlier versions remain available at tag [`v2.0.0`](https://github.com/asnsigma-afk/facet-photo-studio/releases/tag/v2.0.0) and tag [`v1.0.0`](https://github.com/asnsigma-afk/facet-photo-studio/releases/tag/v1.0.0).

## AI provider setup

Facet reads these environment variables:

| Variable | Required | Purpose |
| --- | --- | --- |
| `Free_llm_api_key` | Yes | API key for the provider. `Free_llm_api_keys` is also accepted. |
| `Free_llm_api_base_url` | Yes | OpenAI-compatible base URL, including `/v1` (for example `http://127.0.0.1:<port>/v1`). |
| `Free_llm_model` | No | Model name. If unset, Facet uses the first model returned by `GET <base>/models`. |

Never put real values in source files or commits. Choose one of these safe places:

1. **In-app AI settings panel** — open the gear button in the top bar (or the gear in the Edit panel's AI card), enter the API base URL, API key, and optional model, then save. Every AI tool uses this connection. Values are stored on this PC only: `%APPDATA%\Facet\facet-ai.json` in the desktop app, or `.facet-ai.json` on the local dev server. Saved values take priority over environment variables. The key is never shown again or sent to the renderer.
2. **Project secrets / environment** — set the names above in your project settings or shell. `npm run dev` and the Electron app read them at runtime.
3. **Desktop env file** — the packaged app also reads optional values from `%APPDATA%\Facet\facet.env`. Copy `.env.example` there and fill in your own values. Environment variables take priority over this file.

The AI bridge calls `GET <base>/models` to check the connection and `POST <base>/chat/completions` to plan an edit. If the gateway is offline or not configured, Facet keeps working as a local editor and shows the AI status clearly in the Edit panel, header, and status bar.

## Editor features

- Import JPG, PNG, and WebP photos by file picker or drag and drop.
- Live on-device tone engine: exposure, contrast, warmth, vibrance (including true black and white at -100), and sharpening.
- Six ready looks: Natural, Golden hour, Soft portrait, Moody film, Clean mono, Studio crisp.
- Undo/redo history (up to 24 steps), compare wipe, zoom, filmstrip, histogram, reset, copy/paste settings.
- Export JPEG, PNG, or WebP at original size, 2×, or 4K, with edits, sharpening, and resizing applied on-device.

## Placeholders and limits

These parts are clearly marked in the UI and do not fully process pixels yet:

- Face swap and background replacement are model placeholders. No face or scene pixels change.
- Restore works only as a bundled demo for the archive sample; imported photos need a restore model.
- Upscale marks a 4K export preview; export resizing is real interpolation, not AI detail reconstruction.
- Phone import uses a static QR placeholder plus local file picking.
- Real AI editing requires the configured provider gateway to be running.

## Develop

Requirements: Node.js 22+ (Node 24 recommended), npm, and Windows 11 for building and testing the Windows installer.

```bash
npm ci
npm run dev          # browser preview at http://localhost:3000
npm run desktop      # Vite dev server + Electron shell
npm run typecheck
npm run build
```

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
electron/          Electron main, preload, and shared LLM bridge (llm.cjs)
src/               React renderer (App, Stage, Inspector, EditPanel, Modals)
src/lib/           Image engine (image.ts) and AI renderer client (ai.ts)
src/data.ts        Tools, looks, presets, sample definitions
scripts/           Desktop smoke test
build/             App icons
public/samples/    Bundled demo photos
vite.config.ts     Vite dev/preview server + /api/ai middleware
```

## Privacy and security

- Tone edits and exports stay on your PC.
- AI requests send only your text prompt and current tone values. Photos are never sent.
- The key never reaches the renderer: Electron uses IPC through a sandboxed preload; browser preview uses the same-origin `/api/ai` route on the Vite server.
- The Electron window uses `contextIsolation`, disabled `nodeIntegration`, and `sandbox: true`.
- `.env` files are ignored by git. Use `.env.example` as a template.

## License

MIT © Facet contributors. See [LICENSE](LICENSE).
