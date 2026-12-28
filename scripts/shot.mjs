// node scripts/shot.mjs "<query>" name "<js>" [name "<js>" ...]
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
mkdirSync('.shots', { recursive: true });
const [query, ...rest] = process.argv.slice(2);
const port = 5199, srv = spawn('npx', ['vite', '--port', String(port), '--strictPort'], { stdio: 'ignore', detached: true });
const b = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const size = (process.env.SIZE ?? '1280x720').split('x').map(Number);
const p = await b.newPage({ viewport: { width: size[0], height: size[1] } });
p.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|swiftshader|GL Driver/i.test(m.text())) console.log(`[${m.type()}]`, m.text().slice(0, 1500)); });
p.on('pageerror', (e) => console.log('[pageerror]', e.stack?.slice(0, 1200)));
let ok = false;
for (let i = 0; i < 40 && !ok; i++) { try { await p.goto(`http://localhost:${port}/?${query}`); ok = true; } catch { await new Promise((r) => setTimeout(r, 300)); } }
const t = Date.now();
await p.waitForFunction(() => document.body.dataset.ready === '1', null, { timeout: 240000 });
console.log('ready in', Date.now() - t, 'ms');
for (let i = 0; i < rest.length; i += 2) {
  const t1 = Date.now();
  const out = await p.evaluate(rest[i + 1]);
  await p.screenshot({ path: `.shots/${rest[i]}.png`, timeout: 120000 });
  console.log(rest[i], Date.now() - t1, 'ms', out === undefined ? '' : JSON.stringify(out));
}
await b.close();
try { process.kill(-srv.pid); } catch {}
