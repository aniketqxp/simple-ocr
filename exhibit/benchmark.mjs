import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { formatTextMode, formatCodeMode, trimOuterBlankLines } from '../src/format.js';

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

const readJson = (name) => JSON.parse(fs.readFileSync(path.join(__dirname, name), 'utf-8'));
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
const recognition = readJson('recognition.json');
const baseline = readJson('baseline-f4e25f3.json');

// The cleaner as it was at f4e25f3, loaded from git so old and new run on identical input.
const oldSource = execFileSync('git', ['show', 'f4e25f3:src/format.js'], { cwd: __dirname, encoding: 'utf-8' });
const old = await import(`data:text/javascript,${encodeURIComponent(oldSource)}`);

const median = (values) => Number([...values].sort((a, b) => a - b)[Math.floor(values.length / 2)].toFixed(4));
const unindented = (text) => text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).join('\n');

const rows = manifest.fixtures.map((fixture) => {
  const isCode = fixture.mode === 'code';
  const runner = isCode ? formatCodeMode : formatTextMode;
  const oldRunner = isCode ? old.formatCodeMode : old.formatTextMode;
  const output = runner(fixture.cleanup_input_text);

  const samples = [];
  for (let i = 0; i < 200; i += 1) {
    const s0 = performance.now();
    runner(fixture.cleanup_input_text);
    samples.push(performance.now() - s0);
  }

  const { runs } = recognition.fixtures.find((f) => f.id === fixture.id);
  const recognized = trimOuterBlankLines(runs[0].text);
  // The PNG renders cleanup_input_text, so that is the recognition ground truth.
  const rendered = fixture.cleanup_input_text;

  const before = measure(fixture.target_text, fixture.cleanup_input_text);
  const after = measure(fixture.target_text, output);
  const previous = baseline.fixtures.find((f) => f.id === fixture.id).cleanup;

  return {
    id: fixture.id,
    filename: fixture.filename,
    title: fixture.title,
    mode: fixture.mode,
    input_kind: fixture.input_kind,
    description: fixture.description,
    target_text: fixture.target_text,
    rendered_text: rendered,
    cleanup_input_text: fixture.cleanup_input_text,
    cleanup_output_text: output,
    image: { width: fixture.width, height: fixture.height, bytes: fixture.bytes, sha256: fixture.sha256 },
    recognition: {
      output_text: recognized,
      metrics: measure(rendered, recognized),
      metrics_ignoring_indentation: measure(unindented(rendered), unindented(recognized)),
      identical_across_runs: runs.every((r) => r.text === runs[0].text),
      median_init_ms: median(runs.map((r) => r.initMs)),
      median_recognize_ms: median(runs.map((r) => r.recognizeMs)),
    },
    cleanup: {
      fn: isCode ? 'formatCodeMode -> cleanOCRText' : 'formatTextMode',
      source: 'src/format.js',
      median_200_ms: median(samples),
      before_metrics: before,
      after_metrics: after,
      cer_delta: Number((after.cer - before.cer).toFixed(4)),
      wer_delta: Number((after.wer - before.wer).toFixed(4)),
      f4e25f3_output_text: previous ? oldRunner(fixture.cleanup_input_text) : null,
      f4e25f3_after_metrics: previous.after_metrics,
    },
    end_to_end: {
      output_text: runner(recognized),
      recognized_only_metrics: measure(fixture.target_text, recognized),
      metrics: measure(fixture.target_text, runner(recognized)),
      f4e25f3_metrics: measure(fixture.target_text, oldRunner(recognized)),
    },
  };
});

function pooled(pick) {
  const all = rows.map(pick);
  const sum = (key) => all.reduce((total, m) => total + m[key], 0);
  return {
    cer: Number((sum('char_edits') / sum('ref_chars')).toFixed(4)),
    wer: Number((sum('word_edits') / sum('ref_words')).toFixed(4)),
    char_edits: sum('char_edits'),
    ref_chars: sum('ref_chars'),
  };
}

const report = {
  generated_at: new Date().toISOString(),
  node_version: process.version,
  browser: recognition.userAgent,
  runs_per_fixture: recognition.runsPerFixture,
  crop: recognition.crop,
  fixture_set_note: 'Four authored synthetic images in clean system fonts. Too small and too easy to say anything about scans, photos, handwriting or real screenshots.',
  engine: 'tesseract.js 4.1.4, tesseract.js-core 4.0.4, tessdata_fast 4.1.0 eng (LSTM only); see docs/ocr-assets.md',
  totals: {
    recognition: pooled((r) => r.recognition.metrics),
    cleanup_before: pooled((r) => r.cleanup.before_metrics),
    cleanup_after: pooled((r) => r.cleanup.after_metrics),
    cleanup_after_f4e25f3: pooled((r) => r.cleanup.f4e25f3_after_metrics),
    end_to_end_recognized_only: pooled((r) => r.end_to_end.recognized_only_metrics),
    end_to_end: pooled((r) => r.end_to_end.metrics),
    end_to_end_f4e25f3: pooled((r) => r.end_to_end.f4e25f3_metrics),
  },
  fixtures: rows,
};

fs.writeFileSync(outPath, JSON.stringify(report, null, 2) + '\n', 'utf-8');
console.log(`Wrote ${outPath}`);
for (const r of rows) {
  console.log(
    `${r.id}: recognition CER=${r.recognition.metrics.cer} WER=${r.recognition.metrics.wer} ${r.recognition.median_recognize_ms}ms | ` +
    `cleanup ${r.cleanup.before_metrics.cer}->${r.cleanup.after_metrics.cer} | end-to-end ${r.end_to_end.metrics.cer} (old ${r.end_to_end.f4e25f3_metrics.cer})`
  );
  console.log(JSON.stringify(r.recognition.output_text));
}
console.log(report.totals);
