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
  await call('Page.navigate',{url:`http://127.0.0.1:${server.httpServer.address().port}/evidence/harness/bench.html`});
  let result; const deadline = Date.now()+300000;
  while (Date.now()<deadline) {
    const r = await call('Runtime.evaluate',{expression:'window.benchResult',returnByValue:true});
    if (r.result.value) {result=r.result.value; break;}
    await new Promise(resolve => setTimeout(resolve,250));
  }
  if (!result || result.error) throw Error(result?.error ?? 'Recognition timed out');
  const external = requests.filter(({url}) => /^https?:/.test(url) && new URL(url).hostname !== '127.0.0.1');
  if (external.length || errors.length) throw Error(`Unexpected network or browser errors: ${JSON.stringify({external,errors})}`);
  const distance = (a,b) => {let prev=Array.from({length:b.length+1},(_,i)=>i); for (let i=1;i<=a.length;i++){const row=[i]; for(let j=1;j<=b.length;j++) row[j]=Math.min(row[j-1]+1,prev[j]+1,prev[j-1]+(a[i-1]===b[j-1]?0:1)); prev=row;} return prev[b.length];};
  const measure = (ref,hyp) => {const words = s => s.trim().split(/\s+/).filter(Boolean); const rw=words(ref),hw=words(hyp); const ce=distance([...ref],[...hyp]),we=distance(rw,hw); return {char_edits:ce,ref_chars:[...ref].length,cer:ce/[...ref].length,word_edits:we,ref_words:rw.length,wer:we/rw.length};};
  const rows = result.rows.map(row => {const f=manifest.fixtures.find(x=>x.file===row.file); return {...row,reference:f.ground_truth_text,raw_metrics:measure(f.ground_truth_text,row.cleanup_input),cleaned_metrics:measure(f.ground_truth_text,row.cleaned)};});
  const pooled = key => {const sum = k => rows.reduce((n,r)=>n+r[key][k],0); return {char_edits:sum('char_edits'),ref_chars:sum('ref_chars'),cer:sum('char_edits')/sum('ref_chars'),word_edits:sum('word_edits'),ref_words:sum('ref_words'),wer:sum('word_edits')/sum('ref_words')};};
  const localPaths = requests.filter(r=>/^http:/.test(r.url)).map(r=>new URL(r.url).pathname.replace(/^\/@fs\/.*\/node_modules\//, '/@fs/[local-dependencies]/'));
  const out = {measured_at:new Date().toISOString(), browser:result.userAgent, method:'Full PNG; one browser run per fixture; text mode except code fixture. Outer blank lines trimmed before cleanup and scoring.', asset_sha256:pins, network:{external_http_requests:external.length, observed_local_paths:[...new Set(localPaths)].sort()}, totals:{raw:pooled('raw_metrics'),cleaned:pooled('cleaned_metrics')}, rows};
  fs.writeFileSync('evidence/new/results.json',JSON.stringify(out,null,2)+'\n');
  console.log(JSON.stringify({totals:out.totals,rows:rows.map(r=>({file:r.file,raw:r.raw_metrics,cleaned:r.cleaned_metrics})),network:out.network},null,2));
} finally { if(socket) socket.close(); child.kill(); await server.close(); }
