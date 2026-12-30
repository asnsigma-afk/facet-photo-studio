# Facet

Facet is a free, open-source photo editor for Windows 11. It combines fast on-device photo editing with clearly marked slots for AI models. The desktop app uses Electron, React, and TypeScript.

## Version 1

This tag is a backup of the first working version of Facet.

### Working on this PC

- Import JPG, PNG, and WebP photos from local storage, including drag and drop.
- Adjust brightness, contrast, warmth, vibrance, and sharpness with live preview.
- View a live color histogram.
- Undo and redo edits with the mouse or Ctrl+Z / Ctrl+Shift+Z.
- Compare before and after with a draggable divider.
- Export JPEG, PNG, or WebP at original size, 2x, or 4K.
- The bundled damaged archive photo has a demo restored frame.

### Placeholders

These parts are visible in the interface and clearly marked as placeholders:

- AI face swap, identity preservation, skin-tone matching, and texture blending.
- AI background removal and replacement.
- AI detail recovery for 4K upscaling, AI face recovery, and colorization.
- The phone pairing relay, QR code, and pairing code.

The current 4K export uses high-quality interpolation. It does not add AI detail yet.

## Run from source

```bash
npm install
npm run dev       # browser preview at http://localhost:3000
npm run desktop   # Electron window on Windows
npm run build     # typecheck and production renderer build
npm run dist:win  # Windows installer (run on Windows)
```

The portable Windows build is produced in `release/win-unpacked` and can be zipped for use without an installer.

## Project layout

- `src/` React interface, tools, and image export engine.
- `electron/` Electron main process and secure preload bridge.
- `public/samples/` bundled demo photos.
- `build/` app icons.
- `release/` local build output, excluded from git.

## License

MIT. See [LICENSE](LICENSE).
