import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { cleanOCRText, formatTextMode, trimOuterBlankLines } from '../src/format.js';

// Valid source and text the cleaner must return byte for byte.
const UNTOUCHED_CODE = {
  'uppercase C D L J S B Z I identifiers': 'class DataList(Base):\n    CDLJ = SBZI[C] + D * L - J',
  'identifiers containing keywords': 'definition = format(android, inside, notify, classic, forward)',
  'subtraction and hyphenated flags': 'n = total - count\nrun --dry-run -x',
  'letters before punctuation': 'all: List[str] = [o, O, l, I, i]\nif ok | B: pass',
  'indentation, tabs and blank lines': 'def f(a):\n\tif a:\n\n\t\treturn   a\n\n',
  'CRLF line endings': 'a = 1\r\nb = 2\r\n',
  'compact operators': 'if a<=b and c!=d:\n    x+=1; y**=2; z=-1',
  'comparison with negative': 'x = -5',
  'strings with look-alike content': 'msg = "C D L J @ © tota1 O: it’s “quoted”"',
  'escaped quote and trailing backslash': [
    String.raw`s = "a\"b = @"`,
    String.raw`t = "c\\"`,
    String.raw`u = 'd\'= @'`,
  ].join('\n'),
  'apostrophe in a comment': "# don't touch = @ tota1\nvalue = 1  # it's = ©",
  'line and block comments': '// x = @ tota1\n/* y = ©\n   tota1 */',
  'triple-quoted block': 'doc = """\n  = @ tota1\n  “kept”\n"""',
  'template literal': 'const s = `\n  = @ ${tota1}\n`;',
  decorators: '@property\ndef x(self):\n    pass\n\n  @functools.cache\n',
  'matrix multiply and instance variables': 'c = a @ b\n@count = @@total + @x',
  'at-identifier after operator': 'x = @and_flag\ny = @or_val',
  'verbatim string and suppression': 'var p = @"C:\dir";\n$h = @$map["k"];\n$f = @fopen($p);',
  'longer names containing tota1': 'subtota1 = tota12 + obj.tota1 + $tota1',
  'unpaired quote': "fn f<'a>(x = @) {}",
  'variable named O': 'O = 3\nprint(O)',
  'curly quotes that would break the literal': 's = “say "hi" now”',
};

for (const [name, source] of Object.entries(UNTOUCHED_CODE)) {
  test(`code mode leaves ${name} unchanged`, () => {
    assert.equal(cleanOCRText(source), source);
  });
}

const REPAIRS = [
  ['misread zero at line end', 'count = @\nnext = ©', 'count = 0\nnext = 0'],
  ['misread zero between operators', 'if n==©:\n    f(@, ©)\n    return @', 'if n==0:\n    f(0, 0)\n    return 0'],
  ['misread zero before keyword operator', 'if n == @ and m >= © or k == @:', 'if n == 0 and m >= 0 or k == 0:'],
  ['misread zero keeps CRLF', 'a = @\r\nb = 1', 'a = 0\r\nb = 1'],
  ['non-word keyword confusions', 'whi1e x:\n    e1se = Fa1se', 'while x:\n    else = False'],
  ['curly delimiters only', 'print(“it’s OK”, ‘a’)', 'print("it’s OK", \'a\')'],
  ['curly apostrophe inside curly pair', 'x = ‘it’s’', "x = 'it’s'"],
  ['mixed straight and curly pair', 'return "OK” + tota1', 'return "OK" + total'],
  ['fullwidth operators outside strings', 'a ﹦ b ＋ "＋"', 'a = b + "＋"'],
  ['fullwidth ASCII operators and punctuation outside strings', 'if a ＜＝ b and c ＞ 0：\n    total ＝ a ＋ b # “＝”', 'if a <= b and c > 0:\n    total = a + b # “＝”'],
];

for (const [name, input, expected] of REPAIRS) {
  test(`code mode repairs ${name}`, () => {
    assert.equal(cleanOCRText(input), expected);
  });
}

test('every fixture-independent cleanup is idempotent', () => {
  for (const [, input] of REPAIRS) {
    assert.equal(cleanOCRText(cleanOCRText(input)), cleanOCRText(input));
  }
});

test('text mode does not relabel words that start with O', () => {
  const prose = 'Only one output.\nOCR is local.\nO(n log n) sorting\nO Canada';
  assert.equal(formatTextMode(prose), prose);
});

test('text mode leaves glued option labels unchanged', () => {
  const glued = 'Choose one:\nOFirst item\nOSecond item\nOThird item';
  assert.equal(formatTextMode(glued), glued);
});

test('text mode preserves blank lines, indentation and CRLF while relabelling', () => {
  assert.equal(
    formatTextMode('Question:\r\n\r\n  O first\r\n  wrapped\r\n\r\n  O second'),
    'Question:\r\n\r\n  A. first\r\n  wrapped\r\n\r\n  B. second'
  );
});

test('outer blank lines are trimmed but first-line indentation stays', () => {
  assert.equal(trimOuterBlankLines('\n  \n    return x\n\n'), '    return x');
});

test('the four authored fixtures have the documented cleanup results', () => {
  const manifest = JSON.parse(fs.readFileSync(new URL('../exhibit/fixtures/manifest.json', import.meta.url)));
  const output = Object.fromEntries(manifest.fixtures.map((f) => [
    f.id,
    (f.mode === 'code' ? cleanOCRText : formatTextMode)(f.cleanup_input_text),
  ]));
  const target = Object.fromEntries(manifest.fixtures.map((f) => [f.id, f.target_text]));

  for (const id of ['clean-prose', 'mcq-options', 'code-clean']) assert.equal(output[id], target[id], id);
  // Spacing around "==" is deliberately left as recognized.
  assert.equal(output['code-noisy'], 'total = 0\nif total==0:\n    return "OK"');
});
