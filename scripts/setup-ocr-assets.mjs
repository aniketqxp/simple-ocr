// Populates public/ocr (gitignored) with the hash-pinned assets the app serves.
//   node scripts/setup-ocr-assets.mjs --download          fetch the model from GitHub
//   node scripts/setup-ocr-assets.mjs --eng <path>        use an existing local copy
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'public', 'ocr');
const MODEL_URL = 'https://github.com/tesseract-ocr/tessdata_fast/raw/4.1.0/eng.traineddata';
const MODEL_MAX_BYTES = 15 * 1024 * 1024;

export const ASSETS = [
  { to: 'worker.min.js', from: 'node_modules/tesseract.js/dist/worker.min.js', sha256: 'c1c22bcc747e414ed95e12c99a2480740bfd6ba038836edc8f28df836825fdcf' },
  { to: 'core/tesseract-core.wasm.js', from: 'node_modules/tesseract.js-core/tesseract-core.wasm.js', sha256: 'c7309ce105c085c6afffc18090d29a271c4991526a179b0a78b61ee708f5a09d' },
  { to: 'core/tesseract-core-simd.wasm.js', from: 'node_modules/tesseract.js-core/tesseract-core-simd.wasm.js', sha256: '747cc0ffb4ba10a4ef2c6c82fca5c969742c26cb06c7607f8fd4d5f4a285ab6b' },
  { to: 'languages/eng.traineddata', model: true, sha256: '7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2' },
];

const args = process.argv.slice(2);
const engFlag = args.indexOf('--eng');

async function readModel(target) {
  if (engFlag !== -1) return fs.readFileSync(args[engFlag + 1]);
  if (fs.existsSync(target)) return fs.readFileSync(target);
  if (!args.includes('--download')) {
    throw new Error('eng.traineddata is missing. Pass --eng <path> or --download.');
  }
  const response = await fetch(MODEL_URL);
  if (!response.ok) throw new Error(`Model download failed: HTTP ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length > MODEL_MAX_BYTES) throw new Error('Model is larger than the 15 MB limit.');
  return bytes;
}

for (const asset of ASSETS) {
  const target = path.join(outDir, asset.to);
  const bytes = asset.model ? await readModel(target) : fs.readFileSync(path.join(root, asset.from));
  const actual = crypto.createHash('sha256').update(bytes).digest('hex');
  if (actual !== asset.sha256) {
    throw new Error(`Hash mismatch for ${asset.to}: expected ${asset.sha256}, got ${actual}`);
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, bytes);
  console.log(`ok ${asset.to} (${bytes.length} bytes)`);
}
