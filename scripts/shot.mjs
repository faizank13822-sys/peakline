// node scripts/shot.mjs "<park or - for menu>" name "<js using P = window.__peakline>" ...
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
mkdirSync('.shots', { recursive: true });
const [park, ...rest] = process.argv.slice(2);
const port = Number(process.env.PORT ?? 5199), srv = spawn('npx', ['vite', '--port', String(port), '--strictPort'], { stdio: 'ignore', detached: true });
const b = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const size = (process.env.SIZE ?? '1280x720').split('x').map(Number);
const p = await b.newPage({ viewport: { width: size[0], height: size[1] }, hasTouch: !!process.env.TOUCH, isMobile: !!process.env.TOUCH });
p.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|swiftshader|GL Driver/i.test(m.text())) console.log(`[${m.type()}]`, m.text().slice(0, 1800)); });
p.on('pageerror', (e) => console.log('[pageerror]', e.stack?.slice(0, 1200)));
const save = process.env.SAVE; if (save) await p.addInitScript((s) => { if (!localStorage.getItem('peakline.save')) localStorage.setItem('peakline.save', s); }, save);
for (let i = 0; i < 40; i++) { try { await p.goto(`http://localhost:${port}/?${process.env.QUERY ?? ''}`); break; } catch { await new Promise((r) => setTimeout(r, 300)); } }
await p.waitForFunction(() => document.body.dataset.ready === '1', null, { timeout: 120000 });
await p.evaluate(() => { window.P = window.__peakline; window.P.game.stepMode = true; });
let t = Date.now();
if (park !== '-') { await p.evaluate((id) => window.P.load(id), park); console.log('park loaded in', Date.now() - t, 'ms'); }
for (let i = 0; i < rest.length; i += 2) {
  t = Date.now();
  try { const out = await p.evaluate(rest[i + 1]); await p.waitForTimeout(320); await p.screenshot({ path: `.shots/${rest[i]}.png`, timeout: 120000 }); console.log(rest[i], Date.now() - t, 'ms', out === undefined ? '' : JSON.stringify(out)); } catch (e) { console.log(rest[i], 'FAILED', String(e).slice(0, 600)); }
}
await b.close();
try { process.kill(-srv.pid); } catch {}
