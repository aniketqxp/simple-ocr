// Conservative post-OCR cleanup.
//
// The cleaner cannot tell a misread glyph from an intended one, so it only edits
// text where the original is very unlikely to be valid source. Everything else,
// including every space, tab and newline, is passed through unchanged.

const OPTION_LINE = /^([ \t]*)O[ \t]+(?=\S)/;

export function formatTextMode(text) {
  // Capturing split keeps the original line terminators at the odd indexes.
  const parts = text.split(/(\r\n|\n|\r)/);
  const optionIndexes = [];
  for (let i = 0; i < parts.length; i += 2) {
    if (OPTION_LINE.test(parts[i])) optionIndexes.push(i);
  }

  // A lone "O ..." line is more likely prose ("O Canada") than a radio bullet.
  if (optionIndexes.length < 2 || optionIndexes.length > 26) {
    return text;
  }

  optionIndexes.forEach((partIndex, n) => {
    const label = String.fromCharCode(65 + n);
    parts[partIndex] = parts[partIndex].replace(OPTION_LINE, `$1${label}. `);
  });
  return parts.join('');
}

/** Drop blank lines around OCR output without touching first-line indentation. */
export function trimOuterBlankLines(text) {
  return text.replace(/^(?:[ \t]*\r?\n)+/, '').trimEnd();
}

export function formatCodeMode(text) {
  return cleanOCRText(text);
}

const DOUBLE_QUOTES = '"“”„';
const SINGLE_QUOTES = "'‘’‚";

function isEscaped(text, index) {
  let slashes = 0;
  for (let i = index - 1; i >= 0 && text[i] === '\\'; i -= 1) slashes += 1;
  return slashes % 2 === 1;
}

function lineEnd(text, from) {
  let i = from;
  while (i < text.length && text[i] !== '\n' && text[i] !== '\r') i += 1;
  return i;
}

function findUnescaped(text, needle, from, limit) {
  for (let i = text.indexOf(needle, from); i !== -1 && i < limit; i = text.indexOf(needle, i + 1)) {
    if (!isEscaped(text, i)) return i;
  }
  return -1;
}

/**
 * Curly closer for an opener: same quote family, same line, and not followed by a
 * letter or digit, so the apostrophe in ‘it’s’ is not mistaken for the end.
 */
function findLooseCloser(text, from, limit, family) {
  for (let i = from; i < limit; i += 1) {
    if (family.includes(text[i]) && !isEscaped(text, i) && !/[\p{L}\p{N}]/u.test(text[i + 1] ?? '')) {
      return i;
    }
  }
  return -1;
}

/**
 * Marks which characters are code (editable). Strings and comments are protected.
 * The only edit made here is turning a curly delimiter pair into straight quotes.
 */
function scan(text) {
  const chars = text.split('');
  const isCode = new Array(text.length).fill(true);
  const protect = (start, end) => {
    isCode.fill(false, start, end);
    return end;
  };

  let i = 0;
  while (i < text.length) {
    const char = text[i];
    const triple = text.slice(i, i + 3);

    if (char === '#' || (char === '/' && text[i + 1] === '/')) {
      i = protect(i, lineEnd(text, i));
    } else if (char === '/' && text[i + 1] === '*' && text.indexOf('*/', i + 2) !== -1) {
      i = protect(i, text.indexOf('*/', i + 2) + 2);
    } else if (triple === '"""' || triple === "'''") {
      const close = text.indexOf(triple, i + 3);
      i = protect(i, close === -1 ? text.length : close + 3);
    } else if (char === '`') {
      const close = findUnescaped(text, '`', i + 1, text.length);
      i = protect(i, close === -1 ? text.length : close + 1);
    } else if (DOUBLE_QUOTES.includes(char) || SINGLE_QUOTES.includes(char)) {
      const family = DOUBLE_QUOTES.includes(char) ? DOUBLE_QUOTES : SINGLE_QUOTES;
      const straight = family[0];
      const limit = lineEnd(text, i);
      let close = char === straight ? findUnescaped(text, straight, i + 1, limit) : -1;
      if (close === -1) close = findLooseCloser(text, i + 1, limit, family);

      if (close === -1) {
        // Unpaired quote: leave the rest of this line exactly as recognized.
        i = protect(i, limit);
      } else {
        // Normalizing would break the literal if it already contains the straight quote.
        if (findUnescaped(text, straight, i + 1, close) === -1) {
          chars[i] = straight;
          chars[close] = straight;
        }
        i = protect(i, close + 1);
      }
    } else {
      i += 1;
    }
  }

  return { text: chars.join(''), isCode };
}

// "@" or "©" standing alone where a value is expected is a misread zero. Requiring
// an operator before and an operator, closer or line end after keeps decorators,
// matrix multiplication, @"verbatim" strings and @@vars intact.
const MISREAD_ZERO =
  /(?<=(?:[=<>+\-*/%([,:]|\breturn)[ \t]*)[@©](?=[ \t]*(?:$|[:;,)\]}#]|[=<>!+\-*/%&|^])|[ \t]+(?:and|or|is|in|not)(?![\p{L}\p{N}_$]))/gmu;

// Whole tokens where "1" for "l" produces a non-word. Deliberately short.
const MISREAD_WORDS = { tota1: 'total', e1se: 'else', e1if: 'elif', whi1e: 'while', Fa1se: 'False' };
const MISREAD_WORD = new RegExp(
  `(?<![\\p{L}\\p{N}_$.])(?:${Object.keys(MISREAD_WORDS).join('|')})(?![\\p{L}\\p{N}_$])`,
  'gu'
);

const FULLWIDTH = {
  '﹦': '=',
  '＝': '=',
  '＋': '+',
  '－': '-',
  '＊': '*',
  '／': '/',
  '＜': '<',
  '＞': '>',
  '！': '!',
  '：': ':',
  '；': ';',
  '，': ',',
};
const FULLWIDTH_PATTERN = new RegExp(`[${Object.keys(FULLWIDTH).join('')}]`, 'g');

export function cleanOCRText(input) {
  const { text, isCode } = scan(input);
  const inCode = (replace) => (match, offset) => (isCode[offset] ? replace(match) : match);

  // Every replacement is either same-length or applied last, so offsets stay valid.
  return text
    .replace(FULLWIDTH_PATTERN, inCode((match) => FULLWIDTH[match]))
    .replace(MISREAD_ZERO, inCode(() => '0'))
    .replace(MISREAD_WORD, inCode((match) => MISREAD_WORDS[match]));
}

export function streamText(text, targetElement) {
  return new Promise((resolve) => {
    const words = text.split(/(\s+)/);
    let currentIndex = 0;

    function appendNext() {
      if (currentIndex < words.length) {
        targetElement.value += words[currentIndex];
        targetElement.scrollTop = targetElement.scrollHeight;
        currentIndex += 1;
        const count = targetElement.value.length;
        document.getElementById('charCount').textContent = `${count.toLocaleString()} character${count !== 1 ? 's' : ''}`;
        setTimeout(appendNext, 1);
      } else {
        resolve();
      }
    }

    appendNext();
  });
}
