// The project's basic check.
//   node scripts/check.mjs           everything
//   node scripts/check.mjs builds    the app builds
//   node scripts/check.mjs tests     the automated tests pass
//   node scripts/check.mjs reads     the built app reads two images in a real browser
// Works on a fresh copy: it installs what is missing and removes what it starts.
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const inRoot = (...parts) => path.join(root, ...parts);
const DEADLINE_MS = 240_000; // below the orchestrator's limit, so this script cleans up after itself

const IMAGES = [
  {
    mode: 'text',
    file: 'text.png',
    words: 'Browser OCR keeps user image bytes local Recognition runs inside a client worker No document upload happens by default',
  },
  { mode: 'code', file: 'code.png', words: 'def for in return' },
];

function node(...args) {
  execFileSync(process.execPath, args, { cwd: root, stdio: 'inherit' });
}

function installDependencies() {
  const installed = inRoot('node_modules', '.package-lock.json');
  const fresh = fs.existsSync(installed)
    && fs.statSync(installed).mtimeMs >= fs.statSync(inRoot('package-lock.json')).mtimeMs;
  if (!fresh) execFileSync('npm ci --prefer-offline --no-audit --no-fund', { cwd: root, stdio: 'inherit', shell: true });
}

// The language model is 4 MB and git-ignored; keep one copy per computer. The setup script verifies its hash.
function prepareAssets() {
  if (!fs.existsSync(inRoot('scripts', 'setup-ocr-assets.mjs'))) return;
  const model = inRoot('public', 'ocr', 'languages', 'eng.traineddata');
  const cached = path.join(os.tmpdir(), 'ocr-check-eng-4.1.0.traineddata');
  const source = !fs.existsSync(model) && fs.existsSync(cached) ? ['--eng', cached] : ['--download'];
  node('scripts/setup-ocr-assets.mjs', ...source);
  if (!fs.existsSync(cached)) fs.copyFileSync(model, cached);
}

function build() {
  prepareAssets();
  node('node_modules/vite/bin/vite.js', 'build', '--logLevel', 'warn');
}

function findBrowser() {
  const local = process.env.LOCALAPPDATA ?? '';
  const playwright = path.join(local, 'ms-playwright');
  const bundled = fs.existsSync(playwright)
    ? fs.readdirSync(playwright).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse()
      .flatMap((d) => ['chrome-win64', 'chrome-win'].map((s) => path.join(playwright, d, s, 'chrome.exe')))
    : [];
  const found = [
    process.env.CHROMIUM_PATH,
    ...bundled,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    path.join(local, 'Google/Chrome/Application/chrome.exe'),
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ].find((p) => p && fs.existsSync(p));
  if (!found) throw new Error('No Chrome, Edge or Chromium found. Set CHROMIUM_PATH.');
  return found;
}

async function startBrowser() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ocr-check-'));
  const child = spawn(findBrowser(), [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] });
  const stop = () => {
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore' });
    else child.kill('SIGKILL');
    try {
      fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    } catch { /* a leftover temp folder is not a failure */ }
  };
  const address = await new Promise((resolve, reject) => {
    let log = '';
    child.stderr.on('data', (chunk) => {
      log += chunk;
      const match = log.match(/DevTools listening on (ws:\/\/\S+)/);
      if (match) resolve(match[1]);
    });
    child.on('error', reject);
    child.on('exit', () => reject(new Error(`The browser closed early: ${log.slice(-400)}`)));
  });

  const socket = new WebSocket(address);
  await new Promise((resolve) => socket.addEventListener('open', resolve, { once: true }));
  const waiting = new Map();
  const errors = [];
  let id = 0;
  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) {
      const { resolve, reject } = waiting.get(message.id);
      waiting.delete(message.id);
      if (message.error) reject(new Error(message.error.message));
      else resolve(message.result);
    } else if (message.method === 'Runtime.exceptionThrown') {
      const { exceptionDetails } = message.params;
      errors.push(exceptionDetails.exception?.description ?? exceptionDetails.text);
    }
  });
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    id += 1;
    waiting.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params, sessionId }));
  });
  return { send, errors, stop: () => { socket.close(); stop(); } };
}

async function readImage(browser, url, { mode, file, words }) {
  const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await browser.send('Target.attachToTarget', { targetId, flatten: true });
  await browser.send('Runtime.enable', {}, sessionId);
  await browser.send('Page.enable', {}, sessionId);
  await browser.send('Page.navigate', { url }, sessionId);
  const evaluate = async (expression) => {
    const { result, exceptionDetails } = await browser.send(
      'Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId);
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  const until = async (what, expression, timeoutMs) => {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
      if (await evaluate(expression).catch(() => false)) return;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error(`Timed out waiting for ${what}. Page errors: ${browser.errors.join(' | ') || 'none'}`);
  };

  await until('the page', "document.readyState === 'complete' && document.querySelector('[data-mode]')", 30_000);
  const image = fs.readFileSync(inRoot('scripts', 'check-images', file)).toString('base64');
  await evaluate(`(() => {
    document.querySelector('[data-mode="${mode}"]').click();
    const bytes = Uint8Array.from(atob('${image}'), (c) => c.charCodeAt(0));
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File([bytes], '${file}', { type: 'image/png' }));
    document.getElementById('dropZone').dispatchEvent(new DragEvent('drop', { dataTransfer, bubbles: true, cancelable: true }));
  })()`);
  await until('the image to load', "!document.getElementById('processBtn').disabled", 15_000);
  await evaluate("document.getElementById('processBtn').click()");
  await until('the result', "document.getElementById('outputText').value && !document.getElementById('processBtn').disabled", 90_000);

  const output = await evaluate("document.getElementById('outputText').value");
  const seen = new Set(output.toLowerCase().match(/[a-z]+/g) ?? []);
  const expected = words.toLowerCase().split(' ');
  const missing = expected.filter((w) => !seen.has(w));
  if (missing.length > expected.length * 0.1) {
    throw new Error(`${mode} mode did not read ${file}. Missing: ${missing.join(', ')}. Got:\n${output.slice(0, 600)}`);
  }
  if (browser.errors.length) throw new Error(`The page raised an error: ${browser.errors.join(' | ')}`);
  console.log(`ok ${mode} mode read ${file}`);
}

async function reads() {
  build();
  const { preview } = await import('vite');
  const server = await preview({ root, logLevel: 'error', preview: { host: '127.0.0.1', port: 0 } });
  const url = `http://127.0.0.1:${server.httpServer.address().port}/`;
  let browser;
  const late = setTimeout(() => {
    console.error('The check took too long.');
    browser?.stop();
    process.exit(1);
  }, DEADLINE_MS);
  try {
    browser = await startBrowser();
    for (const image of IMAGES) await readImage(browser, url, image);
  } finally {
    clearTimeout(late);
    browser?.stop();
    server.httpServer.closeAllConnections?.();
    server.httpServer.close();
  }
}

const steps = { builds: build, tests: () => node('--test'), reads };
const wanted = process.argv[2] ? [process.argv[2]] : Object.keys(steps);
try {
  if (!wanted.every((name) => steps[name])) throw new Error(`Choose one of: ${Object.keys(steps).join(', ')}`);
  installDependencies();
  for (const name of wanted) await steps[name]();
  console.log(`check passed: ${wanted.join(', ')}`);
  process.exit(0);
} catch (error) {
  console.error(`check failed: ${error.message}`);
  process.exit(1);
}
