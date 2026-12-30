# Browser OCR Exhibit — Independent Local Review Package

Self-contained static review bundle for the private Browser OCR exhibit (`f8aa736` cleanup + `98238ae` exhibit UI).
No build step, no `npm install`, no external requests, no private text, and no credentials.

## Serve Locally
From this directory:
```sh
python -m http.server 8000 --bind 127.0.0.1
```
Open `http://127.0.0.1:8000/exhibit/index.html`.

## Provenance & Scope
- **Actual recognition (`exhibit/recognition.json`, `exhibit/results.json`)**: Cached real Chromium/Tesseract runs captured at commit `c73a292` on four authored synthetic PNGs (`exhibit/fixtures/`). **Not re-run** here because `public/ocr` model assets are absent in both this worktree and the original repo.
- **Conservative cleanup (`src/format.js`)**: Runs live in the browser tab for the Stage 2 sandbox and challenge cards (commit `f8aa736`).
- **Authored 10-case challenge (`exhibit/challenge-set.json`, `exhibit/evaluation-results.json`)**: Pure text/code inputs evaluated directly against `src/format.js` (no Tesseract runs, no images, not independent generalization):
  - Raw: `CER 6.32% (32/506)` · `WER 13.21% (14/106)`
  - Baseline `c73a292`: `CER 4.74% (24/506)` · `WER 6.60% (7/106)`
  - Current `f8aa736`: `CER 3.56% (18/506)` · `WER 1.89% (2/106)`

## Engine Attribution
Cached recognition runs used `tesseract.js` 4.1.4 / `tesseract.js-core` 4.0.4 and `tessdata_fast` 4.1.0 `eng` (Apache-2.0). No model files are bundled in this package.
