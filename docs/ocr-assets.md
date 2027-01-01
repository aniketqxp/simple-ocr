# OCR runtime assets

`npm run setup:ocr` writes these to `public/ocr/` (gitignored) and refuses any file whose SHA-256 differs.

| File | Source | Version | License | Bytes | SHA-256 |
| --- | --- | --- | --- | --- | --- |
| `worker.min.js` | npm `tesseract.js` | 4.1.4 | Apache-2.0 | 125479 | `c1c22bcc747e414ed95e12c99a2480740bfd6ba038836edc8f28df836825fdcf` |
| `core/tesseract-core.wasm.js` | npm `tesseract.js-core` | 4.0.4 | Apache-2.0 | 4738329 | `c7309ce105c085c6afffc18090d29a271c4991526a179b0a78b61ee708f5a09d` |
| `core/tesseract-core-simd.wasm.js` | npm `tesseract.js-core` | 4.0.4 | Apache-2.0 | 4738901 | `747cc0ffb4ba10a4ef2c6c82fca5c969742c26cb06c7607f8fd4d5f4a285ab6b` |
| `languages/eng.traineddata` | [`tesseract-ocr/tessdata_fast`](https://github.com/tesseract-ocr/tessdata_fast/blob/4.1.0/eng.traineddata) | tag `4.1.0` | Apache-2.0 | 4113088 | `7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2` |

The model's git blob SHA-1 is `bbef4675053b5b468cdb477053e28b1c698ba08e`, which matched the GitHub contents API for tag `4.1.0` when it was fetched. The repository's `LICENSE` at that tag (Apache-2.0) has SHA-256 `cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30`.

`tessdata_fast` models are LSTM-only, so `src/ocr.js` initializes with `OEM.LSTM_ONLY`.
