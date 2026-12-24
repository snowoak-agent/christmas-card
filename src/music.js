// The First Noel(英國傳統耶誕頌歌,1833 年出版,公有領域)。編曲與音色都在這裡現場合成,沒有音檔。
// 以 D 大調記譜,整首再升 TRANSPOSE 個半音,讓旋律落在鋼琴最溫潤的音區。
import { random } from './shapes.js';

const TRANSPOSE = 6;
const BEAT = 0.82;          // 一拍幾秒,三拍一小節
const PITCH = { D: 62, E: 64, F: 66, G: 67, A: 69, B: 71, C: 73, d: 74 };   // F 與 C 都是升的

// 音名後面是拍數。每段 8 小節,從弱起之後的第一個重拍算起
const PICKUP = 'F.5 E.5';
const VERSE = 'D1.5 E.5 F.5 G.5  A2 B.5 C.5  d1 C1 B1  A2 B.5 C.5  d1 C1 B1  A1 B1 C1  d1 A1 G1  F2';
const REFRAIN = 'D1.5 E.5 F.5 G.5  A2 d.5 C.5  B2 B1  A3  d1 C1 B1  A1 B1 C1  d1 A1 G1  F3';

// 和弦: [低音, 組成音(以 12 取餘數)]。低音一路級進下行: D C# B A G F# E A
const D = [2, 6, 9], Em = [4, 7, 11], Fm = [6, 9, 1], G = [7, 11, 2], A = [9, 1, 4], A7 = [9, 1, 4, 7], Bm = [11, 2, 6];
const bar = (...c) => (c.length === 1 ? [c[0], c[0], c[0]] : c);
const VERSE_CHORDS = [
  bar([50, D]), bar([49, A]), bar([47, Bm]), bar([45, D], [45, D], [45, A]),
  bar([43, G]), bar([42, D], [40, Em], [45, A]), bar([50, D], [50, D], [45, A7]), bar([50, D]),
].flat();
const REFRAIN_CHORDS = [
  bar([50, D]), bar([42, Fm]), bar([43, G]), bar([42, D]),
  bar([47, Bm]), bar([45, D], [43, Em], [45, A]), bar([50, D], [50, D], [45, A7]), bar([50, D]),
].flat();

// 前奏 2 小節、主歌兩次、副歌、尾奏 2 小節
const CHORDS = [
  ...bar([50, D]), [50, D], [50, D], [45, A],
  ...VERSE_CHORDS, ...VERSE_CHORDS, ...REFRAIN_CHORDS,
  ...bar([50, G]), ...bar([38, D]),
];
const BEATS = CHORDS.length;
const SECTIONS = [
  { from: 5, notes: `${PICKUP} ${VERSE} ${PICKUP}`, loud: 0.8 },
  { from: 30, notes: `${VERSE} ${PICKUP}`, loud: 0.86, second: true },
  { from: 54, notes: REFRAIN, loud: 1, second: true, strings: true },
];

// 每半拍的時間: 樂句之間換一口氣,最後慢慢收
const clock = [0];
for (let i = 0; i < BEATS * 2; i++) {
  const b = i / 2;
  const breath = b === 28.5 || b === 52.5 ? 0.14 : 0;
  const slowing = Math.max(0, (b - 74) / 10) * 0.45;
  clock.push(clock[i] + (BEAT / 2) * (1 + slowing) + breath);
}
const time = (beat) => clock[Math.round(beat * 2)];
export const LENGTH = clock[clock.length - 1] + 1.5;   // 整首幾秒,含結尾的餘韻

export const score = compose();

function compose() {
  const events = [];
  const add = (voice, from, to, note, loud, late = 0) =>
    events.push({ voice, at: time(from) + late, hold: time(to) - time(from), midi: note + TRANSPOSE, loud });

  for (const { from, notes, loud, second, strings } of SECTIONS) {
    let beat = from;
    for (const token of notes.split(/\s+/)) {
      const note = PITCH[token[0]], end = beat + Number(token.slice(1));
      const phrase = ((beat - 6 + 24) % 12) / 12;
      const level = loud * (0.8 + 0.2 * Math.sin(Math.PI * phrase)) * (beat % 3 === 0 ? 1.06 : 1);
      add('piano', beat, end, note, level * 0.5);
      if (strings) add('bow', beat, end, note, 0.05);
      // 第二聲部: 拍點上,旋律下方最近的和弦音
      if (second && Number.isInteger(beat)) {
        const tones = CHORDS[beat][1];
        let below = note - 3;
        while (!tones.includes(below % 12)) below--;
        add('piano', beat, end, below, level * 0.2, 0.012);
      }
      beat = end;
    }
  }

  // 左手分解和弦與弦樂鋪底: 換和弦才換音
  for (let from = 0; from < BEATS;) {
    const [bass, tones] = CHORDS[from];
    let to = from + 1;
    while (to % 3 && CHORDS[to][0] === bass && CHORDS[to][1] === tones) to++;
    const lowest = bass + (bass >= 49 ? 3 : 5), rolled = [];
    for (let n = lowest; n <= 62; n++) if (tones.includes(n % 12)) rolled.push(n);
    const last = to === BEATS;
    for (let i = 0; i < (last ? 4 : (to - from) * 2); i++) {
      const step = i === 0 ? bass : rolled[Math.min(i <= 3 ? i - 1 : 5 - i, rolled.length - 1)];
      add('piano', from + i / 2, last ? BEATS : to, step, i === 0 ? 0.3 : 0.17 + (i % 2) * 0.02, 0.008 * (i % 3));
    }
    const swell = from < 6 ? 0.35 : from < 30 ? 0.6 : from < 54 ? 0.8 : from < 78 ? 1 : 0.6;
    for (const n of rolled.slice(-3)) add('bow', from, to, n, 0.032 * swell);
    from = to;
  }
  return events.sort((a, b) => a.at - b.at);
}

// 音色。測試時也用同一份,接到離線的 AudioContext
export function instruments(ctx, to = ctx.destination) {
  const soft = ctx.createBiquadFilter(), room = ctx.createConvolver(), dry = ctx.createGain(), wet = ctx.createGain(), out = ctx.createGain();
  soft.type = 'lowpass'; soft.frequency.value = 5200; soft.Q.value = 0.3;
  dry.gain.value = 0.85; wet.gain.value = 0.42; out.gain.value = 0.33;
  room.buffer = hall(ctx);
  soft.connect(dry).connect(out);
  soft.connect(room).connect(wet).connect(out);
  out.connect(to);

  // 弦樂共用一個濾波器,把鋸齒波磨圓
  const bowed = ctx.createBiquadFilter();
  bowed.type = 'lowpass'; bowed.frequency.value = 1100; bowed.Q.value = 0.2;
  bowed.connect(soft);

  const wave = (...parts) => ctx.createPeriodicWave(new Float32Array(parts.length + 1), new Float32Array([0, ...parts]));
  const body = wave(1, 0.28, 0.09, 0.035), bright = wave(0, 0.5, 0.4, 0.24, 0.14, 0.08, 0.04);
  const saw = wave(...Array.from({ length: 12 }, (_, i) => 1 / (i + 1)));

  function sound(shape, f, cents, at, end, to) {
    const osc = ctx.createOscillator(), env = ctx.createGain();
    osc.setPeriodicWave(shape);
    osc.frequency.value = f; osc.detune.value = cents;
    osc.connect(env).connect(to);
    osc.start(at); osc.stop(end);
    env.gain.setValueAtTime(0, at);
    return env.gain;
  }

  const voices = {
    // 柔和的本體撐住音,亮的泛音只在觸鍵時閃一下。兩者音準要完全相同,錯開一點就會互相抵消、忽大忽小
    piano(at, f, loud, hold) {
      const ring = Math.min(1.8, 1.1 * Math.sqrt(330 / f)), off = at + hold + 0.03, end = off + 0.8;
      const core = sound(body, f, 0, at, end, soft);
      core.linearRampToValueAtTime(loud, at + 0.014);
      core.setTargetAtTime(loud * 0.12, at + 0.014, ring);
      core.setTargetAtTime(0, off, 0.12);
      const spark = sound(bright, f, 0, at, Math.min(end, at + 1.4), soft);
      spark.linearRampToValueAtTime(loud * loud * 0.42, at + 0.01);
      spark.setTargetAtTime(0, at + 0.01, 0.2);
    },
    // 兩把琴略微不準,一強一弱,有合奏的厚度又不會抵消
    bow(at, f, loud, hold) {
      const rise = Math.min(0.6, hold * 0.45), off = at + hold;
      for (const [cents, level] of [[0, 1], [6, 0.4]]) {
        const env = sound(saw, f, cents, at, off + 0.8, bowed);
        env.linearRampToValueAtTime(loud * level, at + rise);
        env.setValueAtTime(loud * level, off);
        env.linearRampToValueAtTime(0, off + 0.75);
      }
    },
  };

  return ({ voice, midi, loud, hold }, at) => voices[voice](at, 440 * 2 ** ((midi - 69) / 12), loud, hold);
}

// 小音樂廳的殘響: 逐漸變暗的雜訊
function hall(ctx) {
  const n = Math.floor(ctx.sampleRate * 2.8), wait = Math.floor(ctx.sampleRate * 0.018);
  const buffer = ctx.createBuffer(2, n, ctx.sampleRate), rnd = random(1833);   // 固定種子: 每次的音量高點才一樣
  for (let side = 0; side < 2; side++) {
    const data = buffer.getChannelData(side);
    let smooth = 0;
    for (let i = wait; i < n; i++) {
      const t = i / n;
      smooth += (rnd() * 2 - 1 - smooth) * (0.45 - 0.38 * t);
      data[i] = smooth * Math.exp(-6.2 * t);
    }
  }
  return buffer;
}

export function musicPlayer() {
  let ctx, play, master, timer, next = 0, start = 0, playing = false, level = 1;

  function schedule() {
    while (true) {
      const event = score[next % score.length];
      const at = start + Math.floor(next / score.length) * LENGTH + event.at;
      if (at > ctx.currentTime + 1.5) return;
      if (at >= ctx.currentTime) play(event, at);
      next++;
    }
  }

  const fade = (to) => master.gain.setTargetAtTime(to, ctx.currentTime, 0.025);

  function open() {
    // iPhone 開靜音時也要有聲音;沒有這個 API 的瀏覽器略過
    if (navigator.audioSession) navigator.audioSession.type = 'playback';
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    play = instruments(ctx, master);
    start = ctx.currentTime + 0.15;
  }

  return {
    async toggle() {
      if (!ctx) open();
      playing = !playing;
      clearInterval(timer);
      if (playing) {
        try { await ctx.resume(); } catch (error) { playing = false; throw error; }
        if (!playing) return false;   // 等待時又被按了停止
        fade(level);
        schedule();
        clearInterval(timer);
        timer = setInterval(schedule, 400);
      } else {
        fade(0);   // 先淡出再停,才不會「啪」一聲
        setTimeout(() => { if (!playing) ctx.suspend(); }, 120);
      }
      return playing;
    },
    // 滑桿位置 0–1。用次方才符合耳朵的感覺;0.75 是原本的音量,推到底約 1.6 倍,還不到破音
    volume(position) {
      level = (position / 0.75) ** 1.6;
      if (playing) fade(level);
    },
    // 頁面切到背景時停下,回來再繼續
    hush(hidden) { if (playing) hidden ? ctx.suspend() : ctx.resume(); },
  };
}
