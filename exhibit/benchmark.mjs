import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { formatTextMode, formatCodeMode } from '../src/format.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const manifestPath = path.join(__dirname, 'fixtures', 'manifest.json');
const outPath = path.join(__dirname, 'results.json');

function levenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i += 1) dp[i][0] = i;
  for (let j = 0; j <= n; j += 1) dp[0][j] = j;
  for (let i = 1; i <= m; i += 1) {
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
    }
  }
  return dp[m][n];
}

function tokenizeWords(text) {
  return text.trim().split(/\s+/).filter(Boolean);
}

function measure(reference, hypothesis) {
  const refChars = reference.length;
  const charEdits = levenshtein(reference, hypothesis);
  const refWords = tokenizeWords(reference);
  const hypWords = tokenizeWords(hypothesis);
  const wordEdits = levenshtein(refWords, hypWords);
  return {
    exact_match: reference === hypothesis,
    char_edits: charEdits,
    ref_chars: refChars,
    cer: refChars === 0 ? (hypothesis.length === 0 ? 0 : 1) : Number((charEdits / refChars).toFixed(4)),
    word_edits: wordEdits,
    ref_words: refWords.length,
    wer: refWords.length === 0 ? (hypWords.length === 0 ? 0 : 1) : Number((wordEdits / refWords.length).toFixed(4)),
  };
}

const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));

// Warm up JS engine briefly? No, keep honest cold/single-run + 200-iter median timing.
const rows = manifest.fixtures.map((fixture) => {
  const runner = fixture.mode === 'code' ? formatCodeMode : formatTextMode;

  const t0 = performance.now();
  const output = runner(fixture.cleanup_input_text);
  const singleMs = Number((performance.now() - t0).toFixed(4));

  const iters = 200;
  const samples = [];
  for (let i = 0; i < iters; i += 1) {
    const s0 = performance.now();
    runner(fixture.cleanup_input_text);
    samples.push(performance.now() - s0);
  }
  samples.sort((a, b) => a - b);
  const medianMs = Number(samples[Math.floor(samples.length / 2)].toFixed(4));

  const before = measure(fixture.target_text, fixture.cleanup_input_text);
  const after = measure(fixture.target_text, output);

  return {
    id: fixture.id,
    filename: fixture.filename,
    title: fixture.title,
    mode: fixture.mode,
    input_kind: fixture.input_kind,
    description: fixture.description,
    target_text: fixture.target_text,
    cleanup_input_text: fixture.cleanup_input_text,
    cleanup_output_text: output,
    image: {
      width: fixture.width,
      height: fixture.height,
      bytes: fixture.bytes,
      sha256: fixture.sha256,
    },
    extraction: {
      status: 'blocked',
      reason: 'eng.traineddata(.gz) is not cached locally and worktree has no node_modules; CDN download was not performed.',
      output_text: null,
      metrics: null,
      duration_ms: null,
    },
    cleanup: {
      fn: fixture.mode === 'code' ? 'formatCodeMode -> cleanOCRText' : 'formatTextMode',
      source: 'src/format.js',
      single_run_ms: singleMs,
      median_200_ms: medianMs,
      before_metrics: before,
      after_metrics: after,
      cer_delta: Number((after.cer - before.cer).toFixed(4)),
      wer_delta: Number((after.wer - before.wer).toFixed(4)),
    },
  };
});

const report = {
  generated_at: new Date().toISOString(),
  node_version: process.version,
  fixture_set_note: 'Small authored synthetic fixture set only. Results measure deterministic src/format.js cleanup on authored inputs and do NOT measure live Tesseract OCR or claim generalization.',
  engine_audit: {
    package_dependency: 'tesseract.js@^4.1.1',
    worktree_node_modules_present: fs.existsSync(path.join(__dirname, '..', 'node_modules')),
    parent_repo_tesseract_assets: [
      { path: 'node_modules/tesseract.js/dist/worker.min.js', bytes: 125479, present_in_parent_repo: true },
      { path: 'node_modules/tesseract.js-core/tesseract-core.wasm', bytes: 3458346, present_in_parent_repo: true },
      { path: 'node_modules/tesseract.js-core/tesseract-core-simd.wasm', bytes: 3458774, present_in_parent_repo: true },
      { path: 'eng.traineddata / eng.traineddata.gz', bytes: null, present_in_parent_repo: false },
    ],
    default_network_origins_in_source: [
      {
        origin: 'https://cdn.jsdelivr.net/npm/tesseract.js@v4.1.4/dist/worker.min.js',
        kind: 'model/runtime asset CDN (not user document upload)',
        source: 'tesseract.js default workerPath (src/ocr.js does not override)',
      },
      {
        origin: 'https://tessdata.projectnaptha.com/4.0.0/eng.traineddata.gz',
        kind: 'model asset CDN (not user document upload)',
        source: 'tesseract.js default langPath (src/ocr.js does not override)',
      },
      {
        origin: 'https://fonts.googleapis.com/css2?family=Inter:...',
        kind: 'font CDN (not user document upload)',
        source: 'src/styles/base.css line 1',
      },
      {
        origin: 'https://router.huggingface.co/v1/chat/completions',
        kind: 'optional remote text API (disabled unless VITE_HF_API_TOKEN is set; sends OCR text, not image bytes)',
        source: 'src/llm.js line 7',
      },
    ],
    user_image_bytes_boundary: 'Image files are read locally via FileReader.readAsDataURL() in src/app.js and passed to Tesseract.recognize() in src/ocr.js. No user image bytes are uploaded by any source file.',
  },
  fixtures: rows,
};

fs.writeFileSync(outPath, JSON.stringify(report, null, 2) + '\n', 'utf-8');
console.log(`Wrote ${outPath}`);
for (const r of rows) {
  console.log(
    `${r.id} [${r.mode}] before CER=${r.cleanup.before_metrics.cer} WER=${r.cleanup.before_metrics.wer} -> after CER=${r.cleanup.after_metrics.cer} WER=${r.cleanup.after_metrics.wer} (delta CER=${r.cleanup.cer_delta}) median=${r.cleanup.median_200_ms}ms`
  );
}
