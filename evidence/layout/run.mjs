// Offline browser recognition. Requires existing Vite/Tesseract dependencies,
// pinned local assets, and Chromium; never downloads or sets up prerequisites.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { createServer } from 'vite';

const root = process.cwd();
const publicDir = process.env.OCR_PUBLIC_DIR;
const chromium = process.env.CHROMIUM_PATH;
if (!publicDir || !chromium) throw Error('Set OCR_PUBLIC_DIR to the existing public directory and CHROMIUM_PATH to Chromium.');
const sha = p => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const pins = {
  'worker.min.js': 'c1c22bcc747e414ed95e12c99a2480740bfd6ba038836edc8f28df836825fdcf',
  'core/tesseract-core.wasm.js': 'c7309ce105c085c6afffc18090d29a271c4991526a179b0a78b61ee708f5a09d',
  'core/tesseract-core-simd.wasm.js': '747cc0ffb4ba10a4ef2c6c82fca5c969742c26cb06c7607f8fd4d5f4a285ab6b',
  'lang/eng.traineddata': '7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2'
};
for (const [file, hash] of Object.entries(pins)) if (sha(path.join(publicDir, 'ocr', file)) !== hash) throw Error(`Asset hash mismatch: ${file}`);
const manifest = JSON.parse(fs.readFileSync('evidence/new/manifest.json'));
const authored = JSON.parse(fs.readFileSync('evidence/layout/manifest.json'));
for (const f of authored.fixtures) if (sha(path.join('evidence/layout', f.file)) !== f.sha256) throw Error(`Fixture hash mismatch: ${f.file}`);
for (const f of manifest.fixtures) if (sha(path.join('evidence/new', f.file)) !== f.sha256) throw Error(`Fixture hash mismatch: ${f.file}`);
const server = await createServer({root, publicDir, logLevel:'error', server:{host:'127.0.0.1', port:0, hmr:false}});
await server.listen();
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ocr-evidence-'));
const child = spawn(chromium, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
  '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1', '--proxy-server=direct://', '--proxy-bypass-list=*',
  '--disable-background-networking', '--no-first-run', 'about:blank']);
let socket;
try {
  const wsUrl = await new Promise((resolve, reject) => {
    let stderr = '';
    child.stderr.on('data', b => { stderr += b; const m = stderr.match(/DevTools listening on (ws:\/\/\S+)/); if (m) resolve(m[1]); });
    child.on('error', reject); child.on('exit', () => reject(Error('Chromium exited before startup')));
  });
  socket = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {socket.addEventListener('open', resolve, {once:true}); socket.addEventListener('error', reject, {once:true});});
  let id = 0; const pending = new Map(); const requests = []; const errors = [];
  const send = (method, params = {}, sessionId) => new Promise((resolve,reject) => { const n = ++id; pending.set(n,{resolve,reject}); socket.send(JSON.stringify({id:n,method,params,sessionId})); });
  socket.addEventListener('message', ({data}) => {
    const msg = JSON.parse(data);
    if (msg.id) {const p = pending.get(msg.id); pending.delete(msg.id); if (p) msg.error ? p.reject(Error(msg.error.message)) : p.resolve(msg.result);}
    else if (msg.method === 'Target.attachedToTarget') {
      const s = msg.params.sessionId;
      send('Network.enable', {}, s).then(() => send('Target.setAutoAttach', {autoAttach:true,waitForDebuggerOnStart:true,flatten:true}, s)).finally(() => send('Runtime.runIfWaitingForDebugger', {}, s)).catch(() => {});
    } else if (msg.method === 'Network.requestWillBeSent') requests.push({url:msg.params.request.url, method:msg.params.request.method});
    else if (msg.method === 'Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails.text);
  });
  const {targetId} = await send('Target.createTarget',{url:'about:blank'});
  const {sessionId} = await send('Target.attachToTarget',{targetId,flatten:true});
  const call = (m,p) => send(m,p,sessionId);
  await call('Network.enable'); await call('Runtime.enable'); await call('Page.enable');
  await call('Target.setAutoAttach',{autoAttach:true,waitForDebuggerOnStart:true,flatten:true});
  await call('Page.navigate',{url:`http://127.0.0.1:${server.httpServer.address().port}/evidence/layout/bench.html`});
  let result; const deadline = Date.now()+300000;
  while (Date.now()<deadline) {
    const r = await call('Runtime.evaluate',{expression:'window.benchResult',returnByValue:true});
    if (r.result.value) {result=r.result.value; break;}
    await new Promise(resolve => setTimeout(resolve,250));
  }
  if (!result || result.error) throw Error(result?.error ?? 'Recognition timed out');
  // Load the real app DOM and module without its remote font stylesheet.
  await call('Page.navigate',{url:`http://127.0.0.1:${server.httpServer.address().port}/evidence/layout/ui.html`});
  let uiReady = false;
  for (let attempt = 0; attempt < 50 && !uiReady; attempt += 1) {
    try {
      const probe = await call('Runtime.evaluate',{expression:'window.appReady === true',returnByValue:true});
      uiReady = probe.result.value === true;
    } catch { /* Navigation can replace the execution context. */ }
    if (!uiReady) await new Promise(resolve => setTimeout(resolve,100));
  }
  if (!uiReady) throw Error('App UI did not load');
  const ui = await call('Runtime.evaluate',{expression:`(() => {
    const label = document.querySelector('#layoutOption');
    const box = document.querySelector('#preserveCodeLayout');
    const initial = label.hidden && !box.checked;
    document.querySelector('.ocr-mode-btn[data-mode="code"]').click();
    const code = !label.hidden && !box.checked;
    document.querySelector('.ocr-mode-btn[data-mode="text"]').click();
    return {initial, code, text: label.hidden};
  })()`,returnByValue:true});
  if (!ui.result.value?.initial || !ui.result.value?.code || !ui.result.value?.text) throw Error('Layout checkbox UI check failed');
  const external = requests.filter(({url}) => /^https?:/.test(url) && new URL(url).hostname !== '127.0.0.1');
  if (external.length || errors.length) throw Error(`Unexpected network or browser errors: ${JSON.stringify({external,errors})}`);
  const distance = (a,b) => {let p=Array.from({length:b.length+1},(_,i)=>i); for(let i=1;i<=a.length;i++){const q=[i]; for(let j=1;j<=b.length;j++)q[j]=Math.min(q[j-1]+1,p[j]+1,p[j-1]+(a[i-1]===b[j-1]?0:1)); p=q;} return p[b.length];};
  const references = new Map([...manifest.fixtures.map(f=>[f.file,f.ground_truth_text]),...authored.fixtures.map(f=>[f.file,f.reference])]);
  const rows=result.rows.map(r=>{const reference=references.get(r.file); const edits={}; for(const key of ['default_output','frozen_cleanup','layout']) if(key in r) edits[key]=distance([...reference],[...r[key]]); return {...r,reference,char_edits:edits,reference_chars:[...reference].length};});
  const frozen = JSON.parse(fs.readFileSync('evidence/new/results.json')).rows.find(r => r.file === '02_code.png');
  const code = rows.find(r => r.file === '02_code.png');
  if (code.raw !== frozen.raw || code.frozen_cleanup !== frozen.cleaned) throw Error('Frozen code recognition or cleanup differs from recorded baseline');
  for (const row of rows.filter(r => r.layout !== undefined)) {
    const indentation = s => s.split(/\r?\n/).filter(line => line.trim()).map(line => line.match(/^ */)[0].length);
    if (JSON.stringify(indentation(row.layout)) !== JSON.stringify(indentation(row.reference))) throw Error(`Indentation differs: ${row.file}`);
  }
  const output={method:'Local static Tesseract.recognize through src/ocr.js; one run per image; only runtime asset paths supplied as options. Default and layout use the same recognition result.',userAgent:result.userAgent,asset_sha256:pins,external_http_requests:external.length,rows};
  fs.writeFileSync('evidence/layout/results.json',JSON.stringify(output,null,2)+'\n');
  console.log(JSON.stringify(rows.map(({file,char_edits,reference_chars})=>({file,char_edits,reference_chars})),null,2));
} finally { if(socket) socket.close(); child.kill(); await server.close(); }
