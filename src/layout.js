import { cleanOCRText } from './conservative-code.js';

const median = values => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

// A character pitch is observed within OCR words, not inferred from syntax.
function linePitch(line) {
  const steps = [];
  for (const word of line.words ?? []) {
    const symbols = word.symbols ?? [];
    for (let i = 1; i < symbols.length; i += 1) {
      const a = symbols[i - 1], b = symbols[i];
      if (a.text?.length !== 1 || b.text?.length !== 1) continue;
      const step = b.bbox?.x0 - a.bbox?.x0;
      if (Number.isFinite(step) && step > 0) steps.push(step);
    }
  }
  if (steps.length < 4) return null; // Insufficient evidence, distinct from contradictory evidence.
  const pitch = median(steps);
  // Proportional fonts and malformed boxes do not support character columns.
  if (median(steps.map(step => Math.abs(step - pitch))) > pitch * 0.2 ||
      steps.filter(step => Math.abs(step - pitch) <= pitch * 0.25).length / steps.length < 0.8) return NaN;
  return pitch;
}

/** Reconstruct relative columns only when OCR text and geometry agree. */
export function reconstructCodeLayout(text, lines) {
  if (typeof text !== 'string' || !Array.isArray(lines) || lines.length < 3) return text;
  const parts = text.split(/(\r\n|\n|\r)/);
  const indexes = [];
  for (let i = 0; i < parts.length; i += 2) if (parts[i].trim()) indexes.push(i);
  if (indexes.length !== lines.length) return text;
  // Existing whitespace may contain information that a crop-relative origin cannot recover.
  if (indexes.some(i => /^[ \t]/.test(parts[i]))) return text;

  let previousY = -Infinity;
  const pitches = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i], box = line?.bbox;
    if (!box || ![box.x0, box.x1, box.y0, box.y1].every(Number.isFinite) ||
        box.x1 <= box.x0 || box.y1 <= box.y0 || box.y0 < previousY ||
        typeof line.text !== 'string' || line.text.trim() !== parts[indexes[i]].trim()) return text;
    previousY = box.y1;
    pitches.push(linePitch(line));
  }
  const known = pitches.filter(Number.isFinite);
  if (known.length < 3) return text;
  const pitch = median(known);
  const eligible = pitches.map(p => Number.isFinite(p) && Math.abs(p - pitch) <= pitch * 0.15);
  if (eligible.filter(Boolean).length < 3) return text;
  const origin = Math.min(...lines.filter((_, i) => eligible[i]).map(line => line.bbox.x0));
  const firstSymbolX = line => line.words?.[0]?.symbols?.[0]?.bbox?.x0;
  if (lines.some((line, i) => eligible[i] && (!Number.isFinite(firstSymbolX(line)) ||
      Math.abs(firstSymbolX(line) - line.bbox.x0) > pitch * 0.3))) return text;
  // A shorter unmeasured line left of the proposed origin makes that origin ambiguous.
  if (lines.some((line, i) => pitches[i] === null && Number.isFinite(firstSymbolX(line)) &&
      Math.abs(firstSymbolX(line) - line.bbox.x0) <= pitch * 0.3 &&
      line.bbox.x0 < origin - pitch * 0.3)) return text;
  const indents = lines.map((line, i) => {
    if (!eligible[i]) return null;
    const column = (line.bbox.x0 - origin) / pitch;
    const rounded = Math.round(column);
    return rounded <= 32 && Math.abs(column - rounded) <= 0.3 ? rounded : NaN;
  });
  if (indents.some(Number.isNaN)) return text;
  // Short lines may not contain enough adjacent glyphs to estimate a pitch.
  // Place them only on a column already observed on a measured line.
  const observedColumns = new Set(indents.filter(value => value !== null));
  for (let i = 0; i < lines.length; i += 1) {
    if (pitches[i] !== null || !Number.isFinite(firstSymbolX(lines[i])) ||
        Math.abs(firstSymbolX(lines[i]) - lines[i].bbox.x0) > pitch * 0.3) continue;
    const column = (lines[i].bbox.x0 - origin) / pitch;
    const rounded = Math.round(column);
    if (observedColumns.has(rounded) && Math.abs(column - rounded) <= 0.3) indents[i] = rounded;
  }
  for (let i = 0; i < lines.length; i += 1) {
    if (indents[i] !== null) parts[indexes[i]] = ' '.repeat(indents[i]) + parts[indexes[i]].replace(/^[ \t]*/, '');
  }
  return parts.join('');
}

export function formatCodeWithLayout(text, lines) {
  return cleanOCRText(reconstructCodeLayout(text, lines))
    .replace(/^(?:[ \t]*(?:\r\n|\r|\n))+/, '')
    .replace(/(?:\r\n|\r|\n)(?:[ \t]*(?:\r\n|\r|\n))*$/, '');
}
