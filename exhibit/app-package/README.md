# Browser OCR App — Private Static Local Build

Independent static build of the original Browser OCR app from commit `fb69bef` (`f8aa736` conservative cleanup, unchanged UI), bundled with hash-pinned local runtime/model assets so it runs completely offline with zero external requests.

## Serve Locally
From this directory:
```sh
python -m http.server 8000 --bind 127.0.0.1
```
Open `http://127.0.0.1:8000/`. (Must be served from the origin root `/` because `src/ocr.js` loads `/ocr/...`.)

## Bundled Runtime Assets (Verified SHA-256)
| File | Source | Version | License | Bytes | SHA-256 |
| --- | --- | --- | --- | --- | --- |
| `ocr/worker.min.js` | npm `tesseract.js` | 4.1.4 | Apache-2.0 | 125479 | `c1c22bcc747e414ed95e12c99a2480740bfd6ba038836edc8f28df836825fdcf` |
| `ocr/core/tesseract-core.wasm.js` | npm `tesseract.js-core` | 4.0.4 | Apache-2.0 | 4738329 | `c7309ce105c085c6afffc18090d29a271c4991526a179b0a78b61ee708f5a09d` |
| `ocr/core/tesseract-core-simd.wasm.js` | npm `tesseract.js-core` | 4.0.4 | Apache-2.0 | 4738901 | `747cc0ffb4ba10a4ef2c6c82fca5c969742c26cb06c7607f8fd4d5f4a285ab6b` |
| `ocr/lang/eng.traineddata` | `tesseract-ocr/tessdata_fast` | tag `4.1.0` | Apache-2.0 | 4113088 | `7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2` |

## License Notices
- `licenses/tesseract.js-LICENSE.md` — `tesseract.js` (Apache-2.0)
- `licenses/tesseract.js-core-LICENSE` — `tesseract.js-core` (Apache-2.0)
- `ocr/lang/eng.traineddata` — `tesseract-ocr/tessdata_fast` tag `4.1.0` (Apache-2.0, repository `LICENSE` SHA-256 `cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30`).

## Privacy & Verification
All image decoding, Tesseract WASM recognition, and `src/format.js` cleanup stay inside the browser. Verified on loopback with all non-loopback hostnames blocked: 12 loopback GET requests, 0 external requests, 0 uploads, 0 page errors.
