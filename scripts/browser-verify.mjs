// Real-browser verification: local recognition, the app's own UI flow, a network
// capture, and the exhibit screenshot. Chromium is driven over the DevTools
// protocol, and every non-loopback hostname is made unresolvable.
import { execFileSync, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, createServer, preview } from 'vite';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const exhibit = path.join(root, 'exhibit');
const sha256 = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

function findChromium() {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;
  const base = path.join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  for (const dir of fs.readdirSync(base).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse()) {
    for (const sub of ['chrome-win64', 'chrome-win']) {
      const exe = path.join(base, dir, sub, 'chrome.exe');
      if (fs.existsSync(exe)) return exe;
    }
  }
  throw new Error('No Chromium found. Set CHROMIUM_PATH.');
}

const requests = [];
const rendered = "document.querySelector('#summaryBody tr') && [...document.images].every((i) => i.complete && i.naturalWidth)";
const pageErrors = [];

async function launch() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ocr-verify-'));
  const child = spawn(findChromium(), [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
    '--disable-background-networking', '--no-first-run', '--hide-scrollbars', 'about:blank',
  ]);
  const url = await new Promise((resolve, reject) => {
    let stderr = '';
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
      const match = stderr.match(/DevTools listening on (ws:\/\/\S+)/);
      if (match) resolve(match[1]);
    });
    child.on('exit', () => reject(new Error(`Chromium exited early: ${stderr}`)));
  });

  const socket = new WebSocket(url);
  await new Promise((resolve) => socket.addEventListener('open', resolve, { once: true }));
  const pending = new Map();
  let nextId = 0;
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    nextId += 1;
    pending.set(nextId, { resolve, reject });
    socket.send(JSON.stringify({ id: nextId, method, params, sessionId }));
  });

  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) reject(new Error(message.error.message));
      else resolve(message.result);
    } else if (message.method === 'Target.attachedToTarget') {
      // Workers start paused so their requests are captured from the first one.
      const { sessionId } = message.params;
      send('Network.enable', {}, sessionId).catch(() => {});
      send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true }, sessionId).catch(() => {});
      send('Runtime.runIfWaitingForDebugger', {}, sessionId).catch(() => {});
    } else if (message.method === 'Network.requestWillBeSent') {
      const { request } = message.params;
      requests.push({ method: request.method, url: request.url, hasBody: Boolean(request.hasPostData) });
    } else if (message.method === 'Network.webSocketCreated') {
      requests.push({ method: 'WS', url: message.params.url, hasBody: false });
    } else if (message.method === 'Runtime.exceptionThrown') {
      pageErrors.push(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text);
    }
  });

  return { child, send, close: () => { socket.close(); child.kill(); } };
}

async function openPage(browser, url) {
  const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await browser.send('Target.attachToTarget', { targetId, flatten: true });
  const send = (method, params) => browser.send(method, params, sessionId);
  await send('Network.enable');
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true });
  await send('Emulation.setDeviceMetricsOverride', { width: 1100, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url });

  const evaluate = async (expression) => {
    const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  const waitFor = async (expression, timeoutMs = 180000) => {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const value = await evaluate(expression).catch(() => null);
      if (value) return value;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error(`Timed out waiting for ${expression}; page errors: ${pageErrors.join(' | ')}`);
  };
  return { send, evaluate, waitFor };
}

const devServer = await createServer({ root, logLevel: 'error', server: { host: '127.0.0.1', port: 0, hmr: false } });
await devServer.listen();
const devUrl = `http://127.0.0.1:${devServer.httpServer.address().port}`;
await build({ root, logLevel: 'error' });
const previewServer = await preview({ root, logLevel: 'error', preview: { host: '127.0.0.1', port: 0 } });
const previewUrl = `http://127.0.0.1:${previewServer.httpServer.address().port}`;
const browser = await launch();

try {
  // 1. Recognition on the fixtures.
  const bench = await openPage(browser, `${devUrl}/exhibit/ocr-bench.html`);
  const result = await bench.waitFor('window.benchResult', 500000);
  if (result.error) throw new Error(result.error);
  fs.writeFileSync(path.join(exhibit, 'recognition.json'), JSON.stringify({ measured_at: new Date().toISOString(), ...result }, null, 2) + '\n');
  execFileSync(process.execPath, [path.join(exhibit, 'benchmark.mjs')], { stdio: 'inherit' });

  // 2. The production build's own drop-and-process flow, in code mode.
  const app = await openPage(browser, `${previewUrl}/`);
  await app.waitFor("document.getElementById('processBtn') && document.readyState === 'complete'");
  const png = fs.readFileSync(path.join(exhibit, 'fixtures', 'code-clean.png')).toString('base64');
  await app.evaluate(`(() => {
    document.querySelector('.ocr-mode-btn[data-mode="code"]').click();
    const bytes = Uint8Array.from(atob('${png}'), (c) => c.charCodeAt(0));
    const transfer = new DataTransfer();
    transfer.items.add(new File([bytes], 'code-clean.png', { type: 'image/png' }));
    document.getElementById('dropZone').dispatchEvent(new DragEvent('drop', { dataTransfer: transfer, bubbles: true, cancelable: true }));
  })()`);
  await app.waitFor("!document.getElementById('processBtn').disabled");
  await app.evaluate("document.getElementById('processBtn').click()");
  await app.waitFor("document.getElementById('progressText').textContent.includes('complete')");
  const appOutput = await app.evaluate("document.getElementById('outputText').value");
  if (!/CalcSum/.test(appOutput)) throw new Error(`App flow did not recognize the fixture: ${appOutput}`);

  // 3. Network boundary, written before the exhibit so the page can show it.
  // Loopback by hostname; Vite's dev client opens its own websocket on a second port.
  const page = await openPage(browser, `${devUrl}/exhibit/index.html`);
  await page.waitFor(rendered);
  const local = (u) => u.startsWith('data:') || u.startsWith('blob:') || u === 'about:blank'
    || new URL(u).hostname === '127.0.0.1';
  const withoutQuery = (u) => u.split('?')[0];
  const http = requests.filter((r) => /^https?:/.test(r.url));
  const report = {
    captured_at: new Date().toISOString(),
    method: 'Chromium DevTools Network domain on pages and workers; all non-loopback hostnames unresolvable',
    http_requests: http.length,
    external_requests: requests.filter((r) => !local(r.url)).map((r) => withoutQuery(r.url)),
    dev_server_websockets: [...new Set(requests.filter((r) => r.method === 'WS').map((r) => withoutQuery(r.url)))],
    non_get_or_body_requests: http.filter((r) => r.method !== 'GET' || r.hasBody).map((r) => `${r.method} ${r.url}`),
    ocr_asset_paths: [...new Set(http.map((r) => new URL(r.url).pathname).filter((p) => p.startsWith('/ocr/')))].sort(),
    page_errors: pageErrors,
    app_flow: { build: 'vite preview of dist', mode: 'code', fixture: 'code-clean.png (uncropped)', output: appOutput },
  };
  fs.writeFileSync(path.join(exhibit, 'network.json'), JSON.stringify(report, null, 2) + '\n');

  // 4. Exhibit render and screenshot.
  await page.send('Page.reload');
  await new Promise((resolve) => setTimeout(resolve, 500));
  await page.waitFor(`${rendered} && !document.getElementById('networkPill').textContent.includes('Loading')`);
  const { cssContentSize } = await page.send('Page.getLayoutMetrics');
  const shot = await page.send('Page.captureScreenshot', {
    captureBeyondViewport: true,
    clip: { x: 0, y: 0, width: cssContentSize.width, height: cssContentSize.height, scale: 1 },
  });
  const screenshot = path.join(exhibit, 'exhibit-screenshot.png');
  fs.writeFileSync(screenshot, Buffer.from(shot.data, 'base64'));

  console.log(JSON.stringify(report, null, 2));
  console.log(`screenshot ${screenshot}\nsha256 ${sha256(screenshot)}`);
  // Re-check everything, including the reload that happened after the report was written.
  const strays = requests.filter((r) => !local(r.url) || (/^https?:/.test(r.url) && (r.method !== 'GET' || r.hasBody)));
  if (strays.length || pageErrors.length) {
    console.error('Boundary or page failure', strays, pageErrors);
    process.exitCode = 1;
  }
  if (!report.ocr_asset_paths.includes('/ocr/languages/eng.traineddata')) process.exitCode = 1;
} finally {
  browser.close();
  await devServer.close();
  previewServer.httpServer.close();
}
