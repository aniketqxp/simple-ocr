# OCR Web App

A browser-based OCR app built with Vite and vanilla JavaScript. It converts images into extracted text and offers a code mode for noisy OCR code transcripts.

## Features

- Drag & drop or paste images from the clipboard
- Text extraction mode for clean text output
- Code mode for OCR'd code with conservative local cleanup
- Progress indicator while processing images
- Copy and download extracted text
- Light / dark theme switch

## Getting started

```bash
npm install
npm run setup:ocr -- --download   # once; see docs/ocr-assets.md
npm run dev
```

Open the local server URL shown by Vite.

## Build

```bash
npm run build
```

## Privacy

Recognition runs in the browser. The worker, WASM core and English model are served by the app itself, and no image or recognized text is sent anywhere. See `docs/ocr-assets.md`.

## Tests

```bash
npm test                 # cleanup regression tests
npm run verify:browser   # real recognition, network capture and exhibit screenshot (needs a local Chromium)
```

## Design

Styling is intentionally subtle and functional, with open-source interface patterns used as inspiration. The design prioritizes readable layouts, reserved contrast, and minimal visual noise.

## Project structure

- `index.html` — Vite entry point and app markup
- `src/main.js` — application bootstrap
- `src/app.js` — app state, UI wiring, and workflow logic
- `src/ocr.js` — Tesseract OCR integration
- `src/format.js` — text/code formatting helpers
- `src/styles.css` — app styling

## Notes

Legacy files have been cleaned up so the repo stays focused on the Vite-powered app.
