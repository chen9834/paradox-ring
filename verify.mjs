// verify.mjs — plays PARADOX in headless Chrome: full-loop smoke test + screenshots.
import { chromium } from '/home/hatch/workspace/makefun/tools/node_modules/playwright/index.mjs';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const ROOT = '/home/hatch/workspace/makefun/paradox-v1/game';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const file = path.join(ROOT, url.pathname === '/' ? 'index.html' : url.pathname);
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
});
await new Promise((r) => server.listen(8931, r));

const GAME = 'http://localhost:8931/index.html';
const SHOTDIR = '/home/hatch/workspace/makefun/paradox-v1/screenshots';
fs.mkdirSync(SHOTDIR, { recursive: true });

const browser = await chromium.launch({ executablePath: '/home/hatch/workspace/makefun/tools/chrome-linux64/chrome', args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message));

let fails = 0;
const check = (name, ok) => { console.log((ok ? 'PASS' : 'FAIL') + ' ' + name); if (!ok) fails++; };

await page.goto(GAME + '?seed=42');
await page.waitForTimeout(700);
check('title shows', await page.evaluate(() => document.querySelector('#titleScr').classList.contains('show')));

// start level 1, place a card, run, resolve
await page.click('#playBtn');
await page.waitForTimeout(400);
const handCount = await page.evaluate(() => document.querySelectorAll('#hand .card').length);
check('hand dealt (5)', handCount === 5);
const oppHand = await page.evaluate(() => document.querySelectorAll('#oppHand .card').length);
check('opponent hand visible (5)', oppHand === 5);

// pick first usable card and place on first empty slot
const placed = await page.evaluate(() => {
  const P = window.__PARADOX__;
  const idx = P.state.handP.findIndex((t) => t !== 'anchor' && t !== 'sever' && t !== 'rewind');
  if (idx < 0) return false;
  P.onPickCard(idx);
  const slot = P.state.ring.slots.findIndex((s) => !s);
  P.onSlot(slot);
  return true;
});
await page.waitForTimeout(900);
check('placement + AI reply', placed && await page.evaluate(() => window.__PARADOX__.state.ring.slots.filter(Boolean).length >= 2));

// run the loop
await page.click('#phaseBtn');
await page.waitForTimeout(4500);
const phase = await page.evaluate(() => window.__PARADOX__.state.phase);
check('reaches intervene phase', phase === 'intervene');

// resolve
await page.click('#phaseBtn');
await page.waitForTimeout(3200);
const after = await page.evaluate(() => ({ phase: window.__PARADOX__.state.phase, loop: window.__PARADOX__.state.loop }));
check('loop advances after resolve', after.phase === 'place' && after.loop === 1);

// fast-forward: force a win and check the victory screen
await page.evaluate(() => {
  const P = window.__PARADOX__;
  P.state.lifeO = 1;
  // give the player a stasis+paradox combo the warden cannot answer
  const { placeEvent } = P.engine;
  placeEvent(P.state.ring, 0, 'P', 'stasis');
  placeEvent(P.state.ring, 1, 'P', 'paradox');
  placeEvent(P.state.ring, 2, 'P', 'split');
});
await page.click('#phaseBtn');
await page.waitForTimeout(5000);
await page.click('#phaseBtn');
await page.waitForTimeout(4000);
const endState = await page.evaluate(() => ({
  win: document.querySelector('#winScr').classList.contains('show'),
  lose: document.querySelector('#loseScr').classList.contains('show'),
  lifeO: window.__PARADOX__.state.lifeO,
}));
console.log('end state:', JSON.stringify(endState));
check('victory screen shows', endState.win);

// screenshots (staged, deterministic)
const shots = [['run', '01-run'], ['title', '02-title'], ['victory', '03-victory'], ['defeat', '04-defeat']];
for (const [shot, name] of shots) {
  await page.goto(`${GAME}?shot=${shot}&seed=42`);
  await page.waitForTimeout(1000);
  await page.screenshot({ path: `${SHOTDIR}/${name}.jpg`, type: 'jpeg', quality: 74 });
  const sz = fs.statSync(`${SHOTDIR}/${name}.jpg`).size;
  console.log(`shot ${name}: ${sz} bytes ${sz <= 262144 ? 'OK' : 'OVER 256KiB'}`);
  if (sz > 262144) fails++;
}

console.log('console/page errors:', errors.length ? errors : 'none');
if (errors.length) fails++;
console.log(fails === 0 ? 'ALL CHECKS PASSED' : `FAILURES: ${fails}`);
await browser.close();
server.close();
process.exit(fails ? 1 : 0);
