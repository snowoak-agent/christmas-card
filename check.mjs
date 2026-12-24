// 用 Playwright 開 index.html,逐個尺寸檢查並擷圖。用法: node check.mjs <輸出目錄>
// Playwright 不列為相依: 用環境裡已經裝好的那一份。
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import card from './src/card.config.js';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const out = process.argv[2];
if (!out) { console.error('用法: node check.mjs <輸出目錄>'); process.exit(2); }
await mkdir(out, { recursive: true });

const only = process.argv[3];
const sizes = [
  ['phone', 390, 844, 2], ['small', 360, 640, 2], ['pane', 720, 900, 1],
  ['desktop', 1440, 900, 1], ['landscape', 844, 390, 2],
].filter(([name]) => !only || only.split(',').includes(name));
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let bad = 0;

// 從檔案或信件的預覽點開時常常不執行 JavaScript,祝福語仍要讀得到
{
  const context = await browser.newContext({ javaScriptEnabled: false, offline: true });
  const page = await context.newPage();
  await page.goto(new URL('index.html', import.meta.url).href);
  const text = await page.innerText('main');
  const lost = [card.title, ...card.message, card.to, card.from].filter((t) => !text.includes(t));
  if (lost.length || /變成花圈/.test(text)) { bad++; console.log(`不執行 JavaScript: 少了 ${lost.join('、')} 或按鈕還在`); }
  else console.log('不執行 JavaScript: 沒有問題');
  await context.close();
}

for (const [name, width, height, deviceScaleFactor] of sizes) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor, offline: true });
  const page = await context.newPage();
  const problems = [];
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall|ReadPixels/.test(m.text()) && problems.push(m.text()));
  page.on('pageerror', (e) => problems.push(String(e)));
  page.on('request', (r) => !/^(file|data|blob):/.test(r.url()) && problems.push(`連外: ${r.url()}`));
  // 容器用 CPU 算圖,很慢: 固定畫質,每格的時間固定成 1/15 秒,擷圖之外的影格只推進動畫、不繪圖
  await page.addInitScript(() => {
    window.__holdQuality = true;
    window.__frames = 0;
    window.__draw = true;
    for (const f of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
      const real = WebGL2RenderingContext.prototype[f];
      WebGL2RenderingContext.prototype[f] = function (...a) { if (window.__draw) real.apply(this, a); };
    }
    const raf = window.requestAnimationFrame.bind(window);
    let t = 0;
    // 暫停時把下一格留著,擷圖期間就不必重算同一個畫面
    const run = (f) => raf(() => {
      if (window.__pause) { window.__resume = () => run(f); return; }
      window.__frames++; f((t += 1000 / 15));
    });
    window.requestAnimationFrame = run;
  });
  await page.goto(new URL('index.html', import.meta.url).href);
  const frames = async (n) => {
    const from = await page.evaluate(() => window.__frames);
    await page.waitForFunction((k) => window.__frames >= k, from + n, { timeout: 280000, polling: 50 });
  };
  const draw = (on) => page.evaluate((v) => { window.__draw = v; }, on);
  const shot = async (step) => {
    await draw(true); await frames(2);
    await page.evaluate(() => { window.__pause = true; });
    await page.waitForFunction(() => window.__resume, null, { polling: 50 });
    await page.screenshot({ path: `${out}/${name}-${step}.png`, timeout: 120000 });
    await draw(false);
    await page.evaluate(() => { window.__pause = false; const go = window.__resume; window.__resume = null; go(); });
  };
  const fits = async (state) => {
    const overflow = await page.evaluate(() => {
      const r = [...document.querySelectorAll('main > *:not([hidden]), button, #volume')].map((e) => e.getBoundingClientRect());
      return document.documentElement.scrollWidth > innerWidth || r.some((b) => b.left < 0 || b.right > innerWidth || b.top < 0 || b.bottom > innerHeight);
    });
    if (overflow) problems.push(`文字或按鈕超出畫面(${state})`);
  };
  await frames(3); await draw(false); await page.click('#music'); await frames(95);
  if (await page.getAttribute('#music', 'aria-pressed') !== 'true') problems.push('音樂沒有開始');
  if (!(await page.isVisible('#volume'))) problems.push('沒有音量滑桿');
  await shot('1-tree');
  await page.click('#toggle'); await frames(18); await shot('2-burst');
  await frames(60); await shot('3-wreath'); await fits('花圈');
  await page.mouse.click(width * (width >= height ? 0.72 : 0.5), height * 0.3);
  await page.waitForFunction(() => document.getElementById('toggle').textContent === '變成花圈', null, { timeout: 60000 })
    .catch(() => problems.push('點畫面沒有變回樹'));
  await fits('樹');
  console.log(`${name} ${width}x${height}: ${problems.length ? problems.join(' | ') : '沒有問題'}`);
  bad += problems.length;
  await context.close();
}
await browser.close();
process.exit(bad ? 1 : 0);
