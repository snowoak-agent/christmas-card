// 樹與花圈的形狀: 只算位置,不碰畫面。單位: 樹高約 6,樹底在 y=0。
import { Vector3 } from 'three';

export const CENTER = 3;          // 花圈中心的高度
export const RING = 2.25;         // 花圈半徑
const TUBE = 0.5;

// 固定種子的亂數,每次開都長一樣
export function random(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// t: 0 樹底,1 樹頂
export const heightAt = (t) => 0.75 + t * 5.05;
export const radiusAt = (t) => 2.2 * Math.pow(1 - t, 0.88) + 0.06;

export function growTree(count, rnd) {
  const branches = [];
  const whorls = 27;
  let turn = 0;
  for (let i = 0; i < whorls; i++) {
    const t = i / (whorls - 1);
    const n = Math.round(6 + 15 * (1 - t));
    const tier = 0.86 + 0.2 * (1 - (i % 4) / 3);   // 每四層收一次,輪廓才有層次
    for (let k = 0; k < n; k++) {
      turn += 2.39996;
      branches.push({ t, a: turn, len: radiusAt(t) * tier * (0.88 + rnd() * 0.2), y: heightAt(t) + (rnd() - 0.5) * 0.12 });
    }
  }
  const point = (b, s, side) => {
    const c = Math.cos(b.a), n = Math.sin(b.a), r = s * b.len;
    const y = b.y + b.len * (-0.42 * s + 0.2 * s * s * s) - Math.abs(side) * 0.25;
    return new Vector3(c * r - n * side, y, n * r + c * side);
  };
  const total = branches.reduce((sum, b) => sum + b.len + 0.12, 0);
  const needles = [];
  for (const b of branches) {
    const n = Math.round((count * (b.len + 0.12)) / total);
    for (let i = 0; i < n; i++) {
      const s = 0.04 + 0.96 * Math.pow(rnd(), 0.7);
      const wide = Math.min(0.34, b.len * 0.3) * (1.08 - s);
      const side = (rnd() * 2 - 1) * wide;
      const c = Math.cos(b.a), z = Math.sin(b.a);
      const l = Math.sign(side) * (0.35 + rnd() * 0.6);
      const dir = new Vector3(c - z * l, -0.15 + (rnd() - 0.35) * 0.9, z + c * l).normalize();
      needles.push({ p: point(b, s, side), dir, out: s, snow: rnd() < 0.11 * s && dir.y > 0 });
    }
  }
  // 靠近樹幹的針葉: 把樹心填滿
  for (let i = 0; i < count * 0.09; i++) {
    const t = 0.25 + 0.73 * rnd(), a = rnd() * Math.PI * 2, r = 0.03 + rnd() * 0.1;
    const dir = new Vector3(Math.cos(a), 0.1 + rnd() * 0.9, Math.sin(a)).normalize();
    needles.push({ p: new Vector3(Math.cos(a) * r, heightAt(t), Math.sin(a) * r), dir, out: 0.35 + rnd() * 0.35, snow: false });
  }
  return { needles, tips: branches.filter((b) => b.t < 0.95).map((b) => ({ p: point(b, 0.97, 0), t: b.t })) };
}

export function wreathPoint(rnd, fill = 1, front = false) {
  const a = rnd() * Math.PI * 2;
  const f = front ? (rnd() - 0.5) * 2.4 : rnd() * Math.PI * 2;
  return onWreath(a, f, TUBE * (fill === 1 ? 1 : Math.sqrt(fill + (1 - fill) * rnd())));
}

// a: 繞花圈的角度; f: 繞管子的角度,0 朝前
export function onWreath(a, f, r) {
  const ring = RING + Math.sin(f) * r;
  const p = new Vector3(Math.cos(a) * ring, CENTER + Math.sin(a) * ring, Math.cos(f) * r);
  const out = new Vector3(Math.cos(a) * Math.sin(f), Math.sin(a) * Math.sin(f), Math.cos(f));
  const along = new Vector3(-Math.sin(a), Math.cos(a), 0);
  return { p, out, along };
}

// 從候選點挑出彼此夠遠的
export function spread(points, gap, max) {
  const kept = [];
  for (const c of points) {
    if (kept.length >= max) break;
    if (kept.every((k) => k.p.distanceTo(c.p) > gap)) kept.push(c);
  }
  return kept;
}

export function shuffle(list, rnd) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// 把字畫在畫布上再取樣,回傳 count 個點
export function wordPoints(lines, count, rnd, font) {
  if (!lines.join('').trim()) return [];
  const size = 160, cv = document.createElement('canvas');
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const face = `900 ${size}px ${font}`;
  cx.font = face;
  const w = Math.ceil(Math.max(...lines.map((l) => cx.measureText(l).width))) + 20;
  const h = Math.ceil(lines.length * size * 1.08) + 20;
  cv.width = w; cv.height = h;
  cx.font = face; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillStyle = '#fff';
  lines.forEach((l, i) => cx.fillText(l, w / 2, 10 + size * 1.08 * (i + 0.5)));
  const data = cx.getImageData(0, 0, w, h).data, hits = [];
  for (let i = 3; i < data.length; i += 4) if (data[i] > 128) hits.push((i - 3) / 4);
  if (!hits.length) return [];
  const scale = (2 * (RING - TUBE) * 0.93) / Math.hypot(w, h);
  return Array.from({ length: count }, (_, i) => {
    const at = hits[Math.floor(((i + rnd()) / count) * hits.length)];
    return new Vector3(
      ((at % w) + rnd() - w / 2) * scale,
      CENTER - (Math.floor(at / w) + rnd() - h / 2) * scale,
      (rnd() - 0.5) * 0.1,
    );
  });
}
