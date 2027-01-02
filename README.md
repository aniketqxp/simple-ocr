# OCR Web App

A browser-based OCR app built with Vite and vanilla JavaScript. It runs [Tesseract.js](https://github.com/naptha/tesseract.js) (`eng` LSTM model) locally in the browser to extract text from images, with conservative local cleanup for code screenshots.

**Live tool:** [ocr.aniketshinde.dev](https://ocr.aniketshinde.dev)

![OCR Web App running on the synthetic code-clean fixture in Code mode](exhibit/original-app-result.png)

*Existing capture of the app running on the synthetic `code-clean` fixture (`exhibit/fixtures/code-clean.png`, no personal data). Captured prior to adding the optional `Preserve code layout (experimental)` checkbox to Code mode.*

## What it does

- Drag & drop, click to select, or paste images from the clipboard (`Ctrl + V`, `Enter` to process)
- **Text mode** — standard recognition with conservative formatting (preserves blank lines, indentation, and CRLF; converts spaced `O ` option bullets to `A. `, `B. `, etc., without relabeling words like `Only` or `O(n)`)
- **Code mode** — runs Tesseract with `SINGLE_BLOCK` segmentation and `preserve_interword_spaces`, then applies conservative local cleanup (`cleanOCRText`) that repairs unambiguous confusions (such as `@`/`©` for `0` in operator positions, curly quote delimiters, and fullwidth operators outside strings) while leaving strings, comments, identifiers, and valid syntax untouched
- Progress indicator during processing, copy/download (`.txt`) output, and light / dark theme toggle
- Output is raw/conservatively cleaned OCR text, not a verified or guaranteed executable transcription

## Optional: Preserve code layout (experimental)

In **Code mode**, the `Preserve code layout (experimental)` checkbox is **off by default**. When enabled, it runs `formatCodeWithLayout` (`src/layout.js`) using Tesseract's observed line and symbol bounding boxes to estimate a dominant monospaced character pitch and reconstruct relative indentation before applying conservative cleanup.

**Scope and limits:**

- Does not use source language keywords or code semantics to infer nesting
- Does not invent blank lines, repair OCR reading order, or fix character/punctuation errors
- Origin is relative to the visible crop (a fragment where every line was originally indented cannot recover its absolute leading offset)
- Falls back to the recognized text (still running conservative cleanup) when spacing evidence is insufficient, lines overlap, text/geometry mismatches, line starts are off-grid, or indentation is already present
- Proportional fonts, skew, mixed font sizes, tabs, and short lines can be ambiguous
- Reconstructed indentation does **not** guarantee valid or executable code

See [`evidence/layout/REPORT.md`](evidence/layout/REPORT.md) for the algorithm summary and local evidence.

## Getting started

```bash
npm install
npm run dev   # the first start downloads the 4 MB English language file; see docs/ocr-assets.md
```

Open the local server URL shown by Vite.

## Build

```bash
npm run build
```

## Privacy

Recognition runs in the browser. The worker, WASM core, and English model are served by the app itself from `public/ocr/` (gitignored, SHA-256 verified by `scripts/setup-ocr-assets.mjs`), and no image or recognized text is sent anywhere. There is no AI/cloud formatting step. See [`docs/ocr-assets.md`](docs/ocr-assets.md).

## Tests and checks

```bash
npm test                 # cleanup regression tests (test/format.test.js)
npm run verify:browser   # real recognition, network capture and exhibit screenshot (needs a local Chromium)
node scripts/check.mjs   # full check: builds, runs tests, and reads two fixture images in a real browser
```

## Recorded OCR evidence (synthetic fixtures only)

These committed numbers are from small, synthetic screenshot fixtures — not general accuracy estimates for photographs, scans, handwriting, or other languages:

- **Frozen 4-image challenge** ([`evidence/REPORT.md`](evidence/REPORT.md), [`evidence/new/results.json`](evidence/new/results.json); Tesseract.js 4.1.4, core 4.0.4, `tessdata_fast` 4.1.0 English LSTM): pooled CER `13.55% → 13.14%` (`196 → 190` / `1446` ref chars) and WER `12.27% → 9.55%` (`27 → 21` / `220` ref words) from raw OCR to conservative cleanup.
- **Opt-in code layout** ([`evidence/layout/REPORT.md`](evidence/layout/REPORT.md), [`evidence/layout/results.json`](evidence/layout/results.json); 4 clean monospaced synthetic images, character edits including spaces/line breaks, lower is better):
  - Frozen code (`408` ref chars): `55` (original app) → `44` (frozen conservative cleanup) → `4` (opt-in layout)
  - Nested and dedented (`180` ref chars): `44` → `41` → `1`
  - Two-space and braces (`137` ref chars): `16` → `13` → `1`
  - Continuation alignment (`97` ref chars): `17` → `15` → `3`

## Project structure

- `index.html` — Vite entry point and app markup
- `src/main.js` — application bootstrap
- `src/app.js` — app state, UI wiring, and workflow logic
- `src/ocr.js` — Tesseract OCR integration
- `src/format.js` — text/code formatting helpers
- `src/layout.js` — opt-in bounding-box indentation reconstruction
- `src/styles.css` — app styling (`src/styles/` partials)
- `docs/ocr-assets.md` — pinned OCR runtime asset provenance and SHA-256 hashes
- `evidence/` — frozen synthetic fixtures, harnesses, and recorded evaluation reports
