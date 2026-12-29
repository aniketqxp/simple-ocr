import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { formatTextMode, formatCodeMode, trimOuterBlankLines } from '../src/format.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'manifest.json'), 'utf-8'));
const recognition = JSON.parse(fs.readFileSync(path.join(__dirname, 'recognition.json'), 'utf-8'));
const challenge = JSON.parse(fs.readFileSync(path.join(__dirname, 'challenge-set.json'), 'utf-8'));

// Load the exact c73a292 cleaner from git for paired before/after comparison.
const baseRef = 'c73a292';
const baseSource = execFileSync('git', ['show', `${baseRef}:src/format.js`], { cwd: __dirname, encoding: 'utf-8' });
const base = await import(`data:text/javascript,${encodeURIComponent(baseSource)}`);

function levenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i += 1) dp[i][0] = i;
  for (let j = 0; j <= n; j += 1) dp[0][j] = j;
  for (let i = 1; i <= m; i += 1) {
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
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

function pooled(items) {
  const sum = (key) => items.reduce((acc, m) => acc + m[key], 0);
  const charEdits = sum('char_edits');
  const refChars = sum('ref_chars');
  const wordEdits = sum('word_edits');
  const refWords = sum('ref_words');
  return {
    char_edits: charEdits,
    ref_chars: refChars,
    cer: Number((charEdits / refChars).toFixed(4)),
    word_edits: wordEdits,
    ref_words: refWords,
    wer: Number((wordEdits / refWords).toFixed(4)),
  };
}

const existingRows = manifest.fixtures.map((f) => {
  const isCode = f.mode === 'code';
  const curFn = isCode ? formatCodeMode : formatTextMode;
  const baseFn = isCode ? base.formatCodeMode : base.formatTextMode;
  const rec = trimOuterBlankLines(recognition.fixtures.find((r) => r.id === f.id).runs[0].text);

  return {
    id: f.id,
    mode: f.mode,
    recognition_recorded: measure(f.cleanup_input_text, rec),
    cleanup_raw: measure(f.target_text, f.cleanup_input_text),
    cleanup_c73a292: measure(f.target_text, baseFn(f.cleanup_input_text)),
    cleanup_current: measure(f.target_text, curFn(f.cleanup_input_text)),
    e2e_recognized_only: measure(f.target_text, rec),
    e2e_c73a292: measure(f.target_text, baseFn(rec)),
    e2e_current: measure(f.target_text, curFn(rec)),
  };
});

const challengeRows = challenge.cases.map((c) => {
  const isCode = c.mode === 'code';
  const curFn = isCode ? formatCodeMode : formatTextMode;
  const baseFn = isCode ? base.formatCodeMode : base.formatTextMode;
  const baseOut = baseFn(c.input_text);
  const curOut = curFn(c.input_text);
  return {
    id: c.id,
    category: c.category,
    mode: c.mode,
    changed_from_c73a292: baseOut !== curOut,
    raw: measure(c.target_text, c.input_text),
    c73a292: measure(c.target_text, baseOut),
    current: measure(c.target_text, curOut),
  };
});

const report = {
  base_ref: baseRef,
  recognition_source: 'cached exhibit/recognition.json from c73a292 (not re-run offline; public/ocr and node_modules absent in this worktree)',
  existing_totals: {
    recognition_recorded: pooled(existingRows.map((r) => r.recognition_recorded)),
    cleanup_raw: pooled(existingRows.map((r) => r.cleanup_raw)),
    cleanup_c73a292: pooled(existingRows.map((r) => r.cleanup_c73a292)),
    cleanup_current: pooled(existingRows.map((r) => r.cleanup_current)),
    e2e_recognized_only: pooled(existingRows.map((r) => r.e2e_recognized_only)),
    e2e_c73a292: pooled(existingRows.map((r) => r.e2e_c73a292)),
    e2e_current: pooled(existingRows.map((r) => r.e2e_current)),
  },
  existing_fixtures: existingRows,
  challenge_totals: {
    raw: pooled(challengeRows.map((r) => r.raw)),
    c73a292: pooled(challengeRows.map((r) => r.c73a292)),
    current: pooled(challengeRows.map((r) => r.current)),
  },
  challenge_cases: challengeRows,
};

const args = new Set(process.argv.slice(2));
if (args.has('--write')) {
  const outPath = path.join(__dirname, 'evaluation-results.json');
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2) + '\n', 'utf-8');
  console.log(`Wrote ${outPath}`);
}

const fmt = (m) => `CER=${(m.cer * 100).toFixed(2)}% (${m.char_edits}/${m.ref_chars}) WER=${(m.wer * 100).toFixed(2)}% (${m.word_edits}/${m.ref_words})`;

console.log('=== EXISTING 4 FIXTURES (POOLED) ===');
console.log(`Recognition (cached c73a292): ${fmt(report.existing_totals.recognition_recorded)}`);
console.log(`Cleanup raw input:            ${fmt(report.existing_totals.cleanup_raw)}`);
console.log(`Cleanup c73a292:              ${fmt(report.existing_totals.cleanup_c73a292)}`);
console.log(`Cleanup current:              ${fmt(report.existing_totals.cleanup_current)}`);
console.log(`E2E recognized only:          ${fmt(report.existing_totals.e2e_recognized_only)}`);
console.log(`E2E c73a292:                  ${fmt(report.existing_totals.e2e_c73a292)}`);
console.log(`E2E current:                  ${fmt(report.existing_totals.e2e_current)}`);
console.log('');
console.log('=== CHALLENGE SET (10 AUTHORED CASES, POOLED) ===');
console.log(`Raw input:  ${fmt(report.challenge_totals.raw)}`);
console.log(`c73a292:    ${fmt(report.challenge_totals.c73a292)}`);
console.log(`Current:    ${fmt(report.challenge_totals.current)}`);
for (const c of report.challenge_cases) {
  const tag = c.changed_from_c73a292 ? ' [CHANGED]' : '';
  console.log(`  ${c.id} (${c.category})${tag}: c73a292 ${fmt(c.c73a292)} -> current ${fmt(c.current)}`);
}
