# Browser OCR: frozen recognition challenge

Four new synthetic screenshot-style images were authored and their PNG hashes and ground truth fixed in `new/manifest.json` before recognition. They contain no real user material. This is a small, deliberately varied challenge, not an accuracy estimate for photographs, scans, handwriting, other languages, or the general web.

The run used the existing local browser pipeline and conservative formatter from `f8aa736` (byte-identical snapshots in `harness/`), Tesseract.js 4.1.4, core 4.0.4 and the pinned English `tessdata_fast` 4.1.0 model. The current branch's initial app source is not changed by this evidence. Each entire PNG was recognized once in Chromium, with code mode only for the Python image. The exact raw OCR is saved in `new/results.json`. Following the earlier pipeline's convention, outer blank lines are trimmed before scoring and cleanup; internal whitespace remains. The cleaner receives that actual OCR, not the authored reference.

Character error rate (CER) is Levenshtein edits divided by reference characters, including whitespace; word error rate (WER) uses whitespace-separated tokens. Totals pool edit counts and reference lengths. Lower is better. The reference is the visible authored text in drawing order, with line breaks and indentation. Values below are percentages.

| New fixture | Raw CER / WER | Cleaned CER / WER | Character edits, raw → cleaned |
| --- | ---: | ---: | ---: |
| Wrapped prose | 1.01 / 0.00 | 1.01 / 0.00 | 5 → 5 |
| Indented code | 12.25 / 15.56 | 10.78 / 2.22 | 50 → 44 |
| Lettered MCQ | 4.72 / 0.00 | 4.72 / 0.00 | 10 → 10 |
| Small table | 39.82 / 40.00 | 39.82 / 40.00 | 131 → 131 |
| **Pooled** | **13.55 / 12.27** | **13.14 / 9.55** | **196 → 190** |

There is no increase in CER or WER from cleanup on these four examples; this does not rule out regressions elsewhere. In code, cleanup repaired two `@`-for-zero errors and several quote errors, but could not restore the indentation stripped by recognition; the resulting Python is not a faithful executable transcription. Prose and MCQ word content matched despite whitespace differences. The table reference is column-major (the authored drawing order), whereas OCR read rows across: the 131 edits therefore include a large reading-order penalty, not just wrong glyphs. Its words and values are mostly visible in the saved output. The lettered MCQ does not exercise the cleaner's `O ` radio-bullet conversion.

## Earlier evidence preserved

`baseline/recognition.json`, `results.json`, `challenge-set.json`, `evaluation-results.json` and the four original fixture PNGs/manifest are copied unchanged from `f8aa736`. The original four-image pooled recognition CER was 7.65% (30/392 characters); its end-to-end CER was 8.56% raw versus 7.05% cleaned (34 → 28 edits against 397 target characters). The separate ten-case challenge consists of authored text transcripts, not ten OCR images: its recorded pooled CER was 6.32% raw versus 3.56% with the `f8aa736` cleaner (32 → 18 edits over 506 characters). These sets and targets differ from the new ones, so their percentages are not a controlled before/after comparison with this challenge.

## Reproduction and boundary

With the existing dependencies, Chromium and verified assets already available, from the repository root set `OCR_PUBLIC_DIR` to the directory containing `ocr/worker.min.js`, `ocr/core/` and `ocr/lang/eng.traineddata`, and `CHROMIUM_PATH` to the local Chromium executable, then run `node evidence/harness/run.mjs`. The harness verifies all four fixture hashes and all four runtime asset hashes before starting; it does not install or download anything. It uses a loopback Vite server, disables background networking and makes non-loopback hostnames unresolvable in Chromium. DevTools observed zero external HTTP requests in this run. This is a browser-level observation, not an independent operating-system network audit. Runtime assets and dependencies are not committed. Generator output can vary with local fonts and Pillow versions; the committed PNGs and manifest hashes are the frozen evaluation inputs.
