import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import card from './card.config.js';
import * as S from './shapes.js';
import * as G from './shaders.js';
import { musicPlayer } from './music.js';

const $ = (id) => document.getElementById(id);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const NEEDLES = 26000, GLITTER = 14000, SNOW = 900;

// 按鈕有兩種字,正反面輪流用;字都在 index.html
function label(button) {
  const off = button.textContent, on = button.dataset.other;
  return (is) => { button.textContent = is ? on : off; };
}

const music = musicPlayer(), musicLabel = label($('music')), toggleLabel = label($('toggle'));
$('music').addEventListener('click', async () => {
  let on = false;
  try { on = await music.toggle(); } catch { /* 瀏覽器不給播就維持靜音 */ }
  musicLabel(on);
  $('music').setAttribute('aria-pressed', String(on));
  $('level').hidden = !on;
});

// 音量記在這個瀏覽器裡;存不了就每次從預設開始
const slider = $('volume');
function setVolume() {
  slider.style.setProperty('--at', `${slider.value}%`);
  music.volume(slider.value / slider.max);
}
try {
  const saved = parseFloat(localStorage.getItem('card-volume'));
  if (saved >= 0 && saved <= 100) slider.value = saved;
} catch { /* 沒有儲存空間 */ }
setVolume();
slider.addEventListener('input', () => {
  setVolume();
  try { localStorage.setItem('card-volume', slider.value); } catch { /* 沒有儲存空間 */ }
});
document.addEventListener('visibilitychange', () => music.hush(document.hidden));

try {
  const renderer = new THREE.WebGLRenderer({ canvas: $('scene'), antialias: false, powerPreference: 'high-performance' });
  await document.fonts.load('900 160px "Card Serif"', card.words.join('')).catch(() => {});
  start(renderer);
} catch (error) {
  // 畫不出 3D: 祝福語與音樂還在
  console.warn(error);
  $('scene').hidden = true;
  $('toggle').hidden = true;
}

function start(renderer) {
  const rnd = S.random(20261225);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.5, 120);
  const root = new THREE.Group();
  scene.add(root);

  const shared = {
    uTime: { value: 0 }, uMorph: { value: 0 }, uIntro: { value: calm ? 0 : 1 },
    uScale: { value: 1 }, uWarm: { value: 0 },
  };
  const shader = (vertexShader, fragmentShader, extra = {}) =>
    new THREE.ShaderMaterial({ uniforms: shared, vertexShader, fragmentShader, ...extra });
  const glowing = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };

  scene.environment = studio(renderer);
  scene.environmentIntensity = 0.9;
  // 手機切到背景可能丟失繪圖環境;three 會自己重建其餘的,只有這張反射貼圖要重畫
  renderer.domElement.addEventListener('webglcontextrestored', () => { scene.environment = studio(renderer); });
  const moon = new THREE.DirectionalLight(0xbfe0e6, 1.4);
  moon.position.set(-4, 7, 6);
  const fire = new THREE.PointLight(0xffb066, 14, 9);
  fire.position.set(1.4, 1.2, 3.4);
  scene.add(moon, fire);

  // ---- 天空與雪地 ----
  const sky = new THREE.Mesh(new THREE.SphereGeometry(60, 48, 24), shader(G.skyVertex, G.skyFragment, { side: THREE.BackSide, depthWrite: false }));
  sky.renderOrder = -2;
  const ground = new THREE.Mesh(new THREE.CircleGeometry(9, 64), shader(G.groundVertex, G.groundFragment, { transparent: true, depthWrite: false }));
  ground.rotation.x = -Math.PI / 2;
  ground.renderOrder = -1;
  scene.add(sky, ground);

  // ---- 針葉 ----
  const tree = S.growTree(NEEDLES, rnd);
  {
    const n = tree.needles.length;
    const cone = new THREE.ConeGeometry(0.013, 0.2, 3, 1, true).translate(0, 0.1, 0);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = cone.index;
    geo.setAttribute('position', cone.attributes.position);
    geo.setAttribute('normal', cone.attributes.normal);
    geo.instanceCount = n;
    const put = attributes(geo, n, { iTree: 3, iTreeDir: 3, iWreath: 3, iWreathDir: 3, iColor: 3, iRnd: 4, iOut: 1 }, THREE.InstancedBufferAttribute);
    const deep = new THREE.Color('#07472a'), tip = new THREE.Color('#3f9650'), blue = new THREE.Color('#1d6a62'), snow = new THREE.Color('#dff0f0');
    const col = new THREE.Color();
    tree.needles.forEach((leaf, i) => {
      const w = S.wreathPoint(rnd, 0.15);
      const dir = w.along.multiplyScalar(0.9).addScaledVector(w.out, 0.45 + rnd() * 0.6);
      dir.x += (rnd() - 0.5) * 0.6; dir.y += (rnd() - 0.5) * 0.6;
      col.copy(deep).lerp(tip, leaf.out * leaf.out * (0.35 + rnd() * 0.65)).lerp(blue, rnd() * 0.45);
      if (leaf.snow) col.copy(snow);
      put.iTree(i, ...leaf.p); put.iTreeDir(i, ...leaf.dir);
      put.iWreath(i, ...w.p); put.iWreathDir(i, ...dir.normalize());
      put.iColor(i, col.r, col.g, col.b); put.iRnd(i, rnd(), rnd(), rnd(), rnd()); put.iOut(i, leaf.out);
    });
    add(root, new THREE.Mesh(geo, shader(G.needleVertex, G.needleFragment, { side: THREE.DoubleSide })));
  }

  // ---- 金粉: 樹上是繞樹的緞帶與閃光,花圈時排成字 ----
  {
    const inWords = Math.floor(GLITTER * 0.86);
    const words = S.shuffle(S.wordPoints(card.words, inWords, rnd, '"Card Serif", "Noto Serif TC", "Songti TC", serif'), rnd);
    const geo = new THREE.BufferGeometry();
    const put = attributes(geo, GLITTER, { position: 3, iWreath: 3, iColor: 3, iRnd: 4, iSize: 2 }, THREE.BufferAttribute);
    const gold = new THREE.Color('#ffa938'), pale = new THREE.Color('#ffdf9e'), col = new THREE.Color();
    for (let i = 0; i < GLITTER; i++) {
      const kind = rnd();
      let p, size = 0.028 + rnd() * 0.024;
      if (kind < 0.55) {
        const t = Math.pow(rnd(), 1.35) * 0.97, a = t * Math.PI * 2 * 5 + 0.6;
        const r = S.radiusAt(t) * 1.08 + 0.06 + (rnd() - 0.5) * 0.08;
        p = [Math.cos(a) * r, S.heightAt(t) - 0.5 * S.radiusAt(t) * 0.4 + (rnd() + rnd() - 1) * 0.1, Math.sin(a) * r];
      } else if (kind < 0.8) {
        const leaf = tree.needles[Math.floor(rnd() * tree.needles.length)];
        p = [leaf.p.x * 1.04, leaf.p.y + 0.03, leaf.p.z * 1.04];
      } else {
        const a = rnd() * Math.PI * 2, r = 1.2 + rnd() * 2.6;
        p = [Math.cos(a) * r, 0.05 + Math.pow(rnd(), 2.5) * 6, Math.sin(a) * r];
        size *= 0.8;
      }
      const word = words[i];
      let w;
      if (word) w = [word.x, word.y, word.z + 0.15];
      else {
        const f = S.wreathPoint(rnd);
        f.p.addScaledVector(f.out, 0.05 + rnd() * rnd() * 0.9);
        w = [f.p.x, f.p.y, f.p.z];
      }
      col.copy(gold).lerp(pale, rnd() * 0.7);
      put.position(i, ...p); put.iWreath(i, ...w); put.iColor(i, col.r, col.g, col.b);
      put.iRnd(i, rnd(), rnd(), rnd(), rnd()); put.iSize(i, size, word ? 0.025 : 0.034);
    }
    add(root, new THREE.Points(geo, shader(G.glitterVertex, G.softPoint, glowing)));
  }

  // ---- 飄雪與遠處的光斑 ----
  {
    const geo = new THREE.BufferGeometry();
    const put = attributes(geo, SNOW, { position: 3, iRnd: 4 }, THREE.BufferAttribute);
    for (let i = 0; i < SNOW; i++) {
      put.position(i, (rnd() - 0.5) * 17, rnd() * 12, (rnd() - 0.5) * 14 + 1);
      put.iRnd(i, rnd(), rnd(), rnd(), rnd());
    }
    add(scene, new THREE.Points(geo, shader(G.snowVertex, G.softPoint, glowing)));
  }
  const bokeh = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 32), new THREE.MeshBasicMaterial({ ...glowing, map: discTexture(), opacity: 0.13 }), 26);
  for (let i = 0; i < bokeh.count; i++) {
    const s = 0.2 + rnd() * 0.5, side = rnd() - 0.5;
    bokeh.setMatrixAt(i, new THREE.Matrix4().makeScale(s, s, s).setPosition(side * 32, -0.5 + rnd() * rnd() * 11, -16 - rnd() * 6));
    bokeh.setColorAt(i, new THREE.Color(['#ff9d4d', '#d23b4a', '#4fae9d', '#ffd28a'][i % 4]).multiplyScalar(0.4 + rnd() * 0.6));
  }
  scene.add(bokeh);

  // ---- 吊飾、燈串、星星 ----
  const inst = (geo, mat, items) => {
    const mesh = new THREE.InstancedMesh(geo, mat, items.length);
    mesh.frustumCulled = false;
    items.forEach((it, i) => mesh.setColorAt(i, it.color));
    root.add(mesh);
    return mesh;
  };
  const four = () => [rnd(), rnd(), rnd(), rnd()];
  const tones = ['#b3122b', '#d9a441', '#b3122b', '#efe3cf', '#0f6b62', '#7d0f2a'].map((c) => new THREE.Color(c));
  const tips = S.shuffle(tree.tips.filter((b) => b.p.y > 0.62), rnd);
  const ballsOnTree = S.spread(tips, 0.52, 62);
  const ringSpots = S.spread(Array.from({ length: 3000 }, () => S.wreathPoint(rnd, 1, true)), 0.36, ballsOnTree.length);
  const balls = ballsOnTree.map((b, i) => {
    const size = 0.085 + (1 - b.t) * 0.055 + rnd() * 0.03;
    const w = ringSpots[i % ringSpots.length];
    return { a: b.p.clone().setY(b.p.y - size - 0.05), b: w.p, r: four(), size, small: 0.85, color: tones[i % tones.length] };
  });
  const ballMesh = inst(new THREE.SphereGeometry(1, 28, 20), new THREE.MeshPhysicalMaterial({ metalness: 0.75, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.06 }), balls);
  const capMesh = inst(new THREE.CylinderGeometry(0.2, 0.24, 0.24, 12).translate(0, 1.06, 0), new THREE.MeshStandardMaterial({ metalness: 1, roughness: 0.3 }), balls.map(() => ({ color: tones[1] })));

  const warm = new THREE.Color('#ffb45e'), red = new THREE.Color('#ff5a4a');
  const bulbs = Array.from({ length: 190 }, (_, i, { length } = { length: 190 }) => {
    const t = Math.pow(i / length, 1.25) * 0.96, a = -t * Math.PI * 2 * 8;
    const r = S.radiusAt(t) * (0.96 + rnd() * 0.08);
    const w = S.onWreath((i / length) * Math.PI * 2, Math.sin(i * 0.7) * 1.15, 0.53);
    return {
      a: new THREE.Vector3(Math.cos(a) * r, S.heightAt(t) - r * 0.2 + (rnd() - 0.5) * 0.08, Math.sin(a) * r),
      b: w.p, r: four(), size: 0.032, small: 0.9, color: i % 5 === 2 ? red : warm,
    };
  });
  const bulbMesh = inst(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshBasicMaterial(), bulbs);

  const starMat = new THREE.MeshStandardMaterial({ color: '#ffc45e', metalness: 0.9, roughness: 0.28, emissive: '#ff9a2e', emissiveIntensity: 0 });
  const star = new THREE.Mesh(starGeometry(), starMat);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTexture(), ...glowing, color: '#ffc983', opacity: 0 }));
  halo.renderOrder = -1;
  root.add(star, halo);

  // ---- 樹幹與禮物: 變成花圈時收起來 ----
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.17, 4.6, 10).translate(0, 2.3, 0), new THREE.MeshStandardMaterial({ color: '#20140d', roughness: 0.95 }));
  root.add(trunk);
  const gifts = [
    [-1.35, 0.95, 0.72, 0.5, 0.72, 0.35, '#8f1027', '#e0b25a'],
    [-0.55, 1.5, 0.5, 0.36, 0.5, -0.3, '#eadfca', '#a3152c'],
    [0.62, 1.42, 0.62, 0.62, 0.62, 0.25, '#0d5a50', '#e0b25a'],
    [1.5, 0.75, 0.56, 0.4, 0.8, -0.5, '#d2a04a', '#8f1027'],
    [0.2, -1.6, 0.8, 0.55, 0.7, 0.2, '#8f1027', '#eadfca'],
    [-1.4, -0.9, 0.55, 0.7, 0.55, -0.2, '#0d5a50', '#eadfca'],
  ].map((g) => add(root, gift(...g)));

  // ---- 狀態 ----
  let goal = 0, morph = 0, intro = shared.uIntro.value, time = 0, lit = calm ? 1 : 0;
  let yaw = 0.35, spin = 0, tilt = 0, drag = null;
  const matrix = new THREE.Matrix4(), at = new THREE.Vector3(), away = new THREE.Vector3(), tint = new THREE.Color();

  function flip() {
    goal = goal ? 0 : 1;
    toggleLabel(goal);
    if (goal) spin = 0;
  }
  $('toggle').addEventListener('click', flip);

  const canvas = renderer.domElement;
  canvas.addEventListener('pointerdown', (e) => {
    if (drag || e.button !== 0) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0, at: performance.now() };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (drag?.id !== e.pointerId) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.moved += Math.abs(dx) + Math.abs(dy);
    drag.x = e.clientX; drag.y = e.clientY;
    yaw += dx * 0.008; spin = dx * 0.008 * 60;
    tilt = THREE.MathUtils.clamp(tilt + dy * 0.003, -0.12, 0.4);
  });
  const release = (e) => {
    if (drag?.id !== e.pointerId) return;
    if (e.type === 'pointerup' && drag.moved < 10 && performance.now() - drag.at < 450) flip();
    drag = null;
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);

  // ---- 畫面大小 ----
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.36, 0.5, 1);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  // 畫布最多約 400 萬像素,大螢幕才不會吃光顯示記憶體; quality 由下面的迴圈依速度調
  let quality = 1, distance = 14;
  const sharpness = () => quality * Math.min(devicePixelRatio || 1, 2, Math.sqrt(4e6 / (innerWidth * innerHeight)));
  function resize() {
    const w = innerWidth, h = innerHeight;
    if (!w || !h) return;
    const ratio = sharpness();
    renderer.setPixelRatio(ratio); renderer.setSize(w, h, false);
    composer.setPixelRatio(ratio); composer.setSize(w, h);
    // 樹要落在這塊區域的正中央
    const wide = w >= h;
    const top = $('to').hidden ? $('title') : $('to');
    const box = wide ? { x: w * 0.5, y: h * 0.02, w: w * 0.49, h: h * 0.96 } : { x: 0, y: 8, w, h: Math.max(top.offsetTop + document.querySelector('main').offsetTop, h * 0.4) - 4 };
    const unit = Math.max(7.6 / box.h, 5.9 / box.w);
    camera.aspect = w / h;
    distance = (unit * h) / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    camera.setViewOffset(w, h, w / 2 - (box.x + box.w / 2), h / 2 - (box.y + box.h / 2), w, h);
    camera.updateProjectionMatrix();
    shared.uScale.value = (h * ratio) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
  }
  addEventListener('resize', resize);
  new ResizeObserver(resize).observe(document.querySelector('main'));
  resize();

  // shaders.js 的 travel() 的 JS 版
  const ease = (x) => { const m = THREE.MathUtils.clamp(x, 0, 1); return m * m * (3 - 2 * m); };
  function travel(it, out) {
    const [r0, r1, r2, r3] = it.r;
    const m = ease(morph * 1.6 - r0 * 0.6), k = 4 * m * (1 - m);
    out.lerpVectors(it.a, it.b, m); out.y -= 3;
    away.set(r1 - 0.5, r2 - 0.5, r3 - 0.5).normalize().multiplyScalar(0.8);
    const push = k * (0.8 + r0 * 1.6), len = out.length() || 1;
    out.multiplyScalar(1 + push / len).addScaledVector(away, push);
    let e = THREE.MathUtils.clamp(intro * 1.7 - (1 - THREE.MathUtils.clamp(it.a.y / 6, 0, 1)) * 0.7, 0, 1);
    e *= e;
    out.x *= 1 + e * (2 + r1 * 3); out.z *= 1 + e * (2 + r1 * 3);
    out.y += e * (r2 - 0.5) * 9;
    const turn = k * 1.3 + e * 4, c = Math.cos(turn), s = Math.sin(turn), x = out.x;
    out.x = c * x + s * out.z; out.z = -s * x + c * out.z; out.y += 3;
    return it.size * (1 + (it.small - 1) * m) * (1 - e * 0.5);
  }

  const starItem = { a: new THREE.Vector3(0, 6.24, 0), b: new THREE.Vector3(0, S.CENTER + S.RING + 0.16, 0.78), r: [0.9, 0.5, 1, 0.5], size: 1, small: 0.95 };

  function update(dt) {
    time += calm ? dt * 0.25 : dt;
    intro = Math.max(0, intro - dt / 4.2);
    if (intro < 0.15) lit = Math.min(1, lit + dt / 1.6);
    const pace = calm ? 60 : 1 / 2.6;
    morph += THREE.MathUtils.clamp(goal - morph, -dt * pace, dt * pace);
    const wreath = ease(morph * 1.3 - 0.15);

    // 花圈時轉回正面,字才讀得到;拖曳後會慢慢彈回
    if (!drag) {
      if (goal) {
        const front = Math.round(yaw / (Math.PI * 2)) * Math.PI * 2;
        const sway = calm ? 0 : Math.sin(time * 0.5) * 0.16;
        yaw += (front + sway - yaw) * (1 - Math.exp(-dt * 2.6));
      } else {
        spin += ((calm ? 0 : 0.16) - spin) * (1 - Math.exp(-dt * 1.4));
        yaw += spin * dt;
      }
      if (goal) tilt += -tilt * (1 - Math.exp(-dt * 2));
    }
    root.rotation.y = yaw;
    sky.rotation.y = Math.sin(yaw * 0.5) * 0.12;
    const lift = tilt + 0.06 * (1 - wreath);
    camera.position.set(0, 3.1 + Math.sin(lift) * distance, Math.cos(lift) * distance);
    camera.lookAt(0, 3.1, 0);

    shared.uTime.value = time; shared.uMorph.value = morph; shared.uIntro.value = intro;
    shared.uWarm.value = 0.25 + lit * 0.75;

    balls.forEach((it, i) => {
      const s = travel(it, at);
      matrix.makeScale(s, s, s).setPosition(at);
      ballMesh.setMatrixAt(i, matrix); capMesh.setMatrixAt(i, matrix);
    });
    bulbs.forEach((it, i) => {
      const s = travel(it, at);
      bulbMesh.setMatrixAt(i, matrix.makeScale(s, s, s).setPosition(at));
      const blink = 0.55 + 0.45 * Math.sin(time * 1.6 + it.r[1] * 6.28 + i * 0.4);
      bulbMesh.setColorAt(i, tint.copy(it.color).multiplyScalar((0.5 + blink * 3) * (0.15 + lit * 0.85)));
    });
    for (const m of [ballMesh, capMesh, bulbMesh]) m.instanceMatrix.needsUpdate = true;
    bulbMesh.instanceColor.needsUpdate = true;

    star.scale.setScalar(travel(starItem, star.position));
    star.rotation.y = -yaw + Math.sin(time * 0.8) * 0.4;   // 一直面向觀看者,側面不好看
    starMat.emissiveIntensity = lit * (0.62 + 0.1 * Math.sin(time * 2));
    halo.position.copy(star.position);
    halo.scale.setScalar(2.5 + Math.sin(time * 2) * 0.12);
    halo.material.opacity = lit * 0.5;

    const stay = (1 - ease(morph * 2.2)) * ease(1.6 - intro * 2);
    trunk.visible = stay > 0.01; trunk.scale.setScalar(Math.max(stay, 0.01));
    gifts.forEach((g, i) => {
      const s = ease(stay * 1.6 - i * 0.1);
      g.visible = s > 0.01; g.scale.setScalar(Math.max(s, 0.01));
    });
  }

  // ---- 迴圈: 連續太慢就降解析度 ----
  const began = performance.now();
  let last = began, stalled = false, slow = 0, seen = 0, before = 0, settled = false;
  renderer.setAnimationLoop((now) => {
    const gap = (now - last) / 1000;
    last = now;
    update(Math.min(Math.max(gap, 0), 0.1));
    composer.render();
    if (window.__holdQuality || settled || now - began < 2000) return;
    // 單獨一格很久是剛從背景回來,不算;連續都很久才是真的慢
    const long = gap > 0.5;
    if (long && !stalled) { stalled = true; return; }
    stalled = long;
    slow += gap;
    if (++seen < 45 && slow < 3) return;
    const mean = slow / seen;
    slow = seen = 0;
    if (before && mean > before * 0.92) {
      // 降了也沒變快: 是系統限制了更新率(例如省電模式),調回去
      quality /= 0.8; settled = true; resize();
    } else if (mean > 0.024 && quality > 0.5 && innerWidth * innerHeight * sharpness() ** 2 > 3e5) {
      before = mean; quality *= 0.8; resize();
    } else settled = true;
  });
}

// ---- 小工具 ----
function add(parent, mesh) { mesh.frustumCulled = false; parent.add(mesh); return mesh; }

// 建立多個屬性,回傳各自的「寫入第 i 筆」函式
function attributes(geo, count, sizes, Type) {
  return Object.fromEntries(Object.entries(sizes).map(([name, size]) => {
    const data = new Float32Array(count * size);
    geo.setAttribute(name, new Type(data, size));
    return [name, (i, ...v) => data.set(v, i * size)];
  }));
}

// 吊飾反射的環境: 暗房裡的幾片燈
function studio(renderer) {
  const room = new THREE.Scene();
  room.background = new THREE.Color('#06191b');
  const panel = (color, power, w, h, x, y, z) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); room.add(m);
  };
  panel('#d8f2f5', 7, 4, 5, -6, 5, 5);
  panel('#ffb66b', 9, 2, 5, 7, 0, 4);
  panel('#ff8a4a', 4, 8, 1.5, 0, -6, 3);
  panel('#9fd0d0', 3, 6, 2, 0, 4, -7);
  for (let i = 0; i < 14; i++) panel('#ffd08a', 14, 0.35, 0.35, Math.cos(i * 1.7) * 6, Math.sin(i * 2.3) * 4, Math.sin(i * 1.7) * 6);
  const gen = new THREE.PMREMGenerator(renderer);
  const map = gen.fromScene(room, 0.01).texture;
  gen.dispose();
  return map;
}

function starGeometry() {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 0.14 : 0.32;
    shape[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
  }
  shape.closePath();
  return new THREE.ExtrudeGeometry(shape, { depth: 0.02, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.05, bevelSegments: 1 }).center();
}

// 失焦的光斑: 邊緣柔、外圈略亮
function discTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, '#777'); g.addColorStop(0.75, '#999'); g.addColorStop(0.88, '#ddd'); g.addColorStop(1, '#000');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

function haloTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, 'rgba(255,255,255,.75)'); g.addColorStop(0.15, 'rgba(255,255,255,.22)');
  g.addColorStop(0.45, 'rgba(255,255,255,.05)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}

function gift(x, z, w, h, d, turn, paper, ribbon) {
  const g = new THREE.Group();
  const wrap = new THREE.MeshPhysicalMaterial({ color: paper, roughness: 0.45, clearcoat: 0.4, envMapIntensity: 0.7 });
  const band = new THREE.MeshPhysicalMaterial({ color: ribbon, roughness: 0.3, metalness: 0.35, clearcoat: 0.6 });
  const box = (a, b, c, m, y) => { const k = new THREE.Mesh(new THREE.BoxGeometry(a, b, c), m); k.position.y = y; g.add(k); };
  const lid = 0.1;
  box(w, h - lid, d, wrap, (h - lid) / 2);
  box(w + 0.05, lid, d + 0.05, wrap, h - lid / 2);
  box(w * 0.15, h + 0.008, d + 0.062, band, h / 2 + 0.004);
  box(w + 0.062, h + 0.008, d * 0.15, band, h / 2 + 0.004);
  const loop = new THREE.TorusGeometry(0.11, 0.03, 8, 24).scale(1, 0.7, 1.5);
  for (const a of [0.5, 2.1, 3.7, 5.2]) {
    const k = new THREE.Mesh(loop, band);
    k.position.set(Math.cos(a) * 0.1, h + 0.07, Math.sin(a) * 0.1);
    k.rotation.set(0, -a, 0.35);
    g.add(k);
  }
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 10), band);
  knot.position.y = h + 0.08;
  g.add(knot);
  g.position.set(x, 0, z);
  g.rotation.y = turn;
  return g;
}
