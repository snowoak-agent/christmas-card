// 把 src/ 打包成單一檔 index.html: 文字、程式、樣式、字型全部內嵌,不連外部網路。
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import fontverter from 'fontverter';
import { Blob as FontBlob, Face } from 'harfbuzzjs';
import subsetFont from 'subset-font';
import card from './src/card.config.js';

// 用 fileURLToPath 而不是 .pathname: Windows 與含中文的路徑才對得上
const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const read = (p) => readFile(here(p), 'utf8');
const FONT = 'node_modules/@fontsource/';

// ---- 文字直接寫進 HTML: 不執行 JavaScript 的檔案預覽也讀得到 ----
const safe = (text) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const fields = {
  title: safe(card.title),
  message: card.message.map((line) => `<span>${safe(line)}</span>`).join(''),
  to: safe(card.to),
  toHidden: card.to ? '' : ' hidden',
  from: safe([card.from, card.date].filter(Boolean).join(' · ')),
};
const page = (await read('src/index.html')).replace(/\{\{(\w+)\}\}/g, (_, name) => fields[name]);

// ---- 字型: Noto Serif TC 分成一百多片,逐字找出它在哪一片,只留用到的字 ----
const slices = Object.entries(JSON.parse(await read(FONT + 'noto-serif-tc/unicode.json'))).map(([name, ranges]) => ({
  file: name.replace(/[[\]]/g, ''),
  numbered: name.startsWith('['),
  ranges: ranges.split(',').map((r) => r.replace(/u\+/i, '').split('-').map((n) => parseInt(n, 16))),
}));
const sliceFile = (slice, weight) => `noto-serif-tc/files/noto-serif-tc-${slice}-${weight}-normal.woff2`;
const missing = new Set();
const covered = new Map();
// unicode.json 列的範圍比實際多,所以打開字型檔確認真的有這個字
async function has(slice, code) {
  if (!covered.has(slice)) {
    const data = await fontverter.convert(await readFile(here(FONT + sliceFile(slice, 500))), 'sfnt');
    covered.set(slice, new Set(new Face(new FontBlob(new Uint8Array(data))).collectUnicodes()));
  }
  return covered.get(slice).has(code);
}
async function sliceOf(char) {
  const code = char.codePointAt(0);
  // 西文字母先找西文片;中文標點(例如破折號)先找中文片
  const hits = slices.filter((s) => s.ranges.some(([from, to = from]) => code >= from && code <= to))
    .sort((a, b) => (b.numbered === code >= 0x2000) - (a.numbered === code >= 0x2000));
  for (const { file } of hits) if (await has(file, code)) return file;
  missing.add(char);
}
async function face(family, weight, file, chars, ranged) {
  const data = await subsetFont(await readFile(here(FONT + file)), chars.join(''), { targetFormat: 'woff2' });
  const range = ranged ? `unicode-range:${chars.map((c) => 'U+' + c.codePointAt(0).toString(16)).join()};` : '';
  return `@font-face{font-family:"${family}";font-weight:${weight};${range}src:url(data:font/woff2;base64,${data.toString('base64')}) format("woff2")}`;
}
async function serif(weight, text) {
  // 空格要留: 瀏覽器用有空格的那套字型決定行高
  const groups = new Map();
  for (const char of new Set(text.replace(/[^\S ]/g, ''))) {
    const slice = await sliceOf(char);
    if (slice) groups.set(slice, [...(groups.get(slice) ?? []), char]);
  }
  return Promise.all([...groups].sort(([a], [b]) => (a < b ? -1 : 1)).map(([slice, chars]) =>
    face('Card Serif', weight, sliceFile(slice, weight), chars.sort(), true)));
}
const ascii = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i));
const decoded = page.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n));
const shown = decoded.slice(decoded.indexOf('<body>')).replace(/<!--.*?-->/gs, '');
const fonts = [
  ...await serif(500, shown + ascii.join('')),
  ...await serif(900, card.words.join('')),
  await face('Card Script', 400, 'pinyon-script/files/pinyon-script-latin-400-normal.woff2', ascii, true),
];
if (missing.size) console.warn(`注意: 字型裡沒有這些字,會改用手機或電腦自己的字型: ${[...missing].join(' ')}`);

const bundled = await build({
  entryPoints: [here('src/main.js')], bundle: true, minify: true, format: 'esm', target: ['es2022', 'safari15'], write: false, legalComments: 'none',
});
const script = bundled.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');

const comment = (text) => text.trim().replace(/--/g, '- -');
const licenses = `<!--
這個檔案由 build.mjs 產生,不要直接改;要改字請改 src/card.config.js。

three.js
${comment(await read('node_modules/three/LICENSE'))}

Noto Serif TC (subset)
${comment(await read(FONT + 'noto-serif-tc/LICENSE'))}

Pinyon Script (subset)
${comment(await read(FONT + 'pinyon-script/LICENSE'))}
-->`;

const css = await read('src/style.css');
// 用函式當取代值,內容裡的 $ 才不會被當成特殊記號
const html = page
  .replace('<!--LICENSES-->', () => licenses)
  .replace('/*STYLE*/', () => fonts.join('\n') + '\n' + css)
  .replace('/*SCRIPT*/', () => script);
await writeFile(here('index.html'), html);
console.log(`index.html ${(Buffer.byteLength(html) / 1024).toFixed(0)} KB`);
