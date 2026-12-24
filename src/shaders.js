// 每個點各自從「樹」移到「花圈」: 出發時間錯開,中途往外炸開並旋轉。
// main.js 的 travel() 是同一套算法的 JS 版,給吊飾用;改一邊就要改另一邊。
export const TRAVEL = /* glsl */ `
uniform float uMorph, uIntro, uTime;
float stepFor(float lag) { float m = clamp(uMorph * 1.6 - lag * 0.6, 0.0, 1.0); return m * m * (3.0 - 2.0 * m); }
vec3 travel(vec3 a, vec3 b, vec4 r, float m) {
  vec3 p = mix(a, b, m) - vec3(0.0, 3.0, 0.0);
  float k = 4.0 * m * (1.0 - m);
  vec3 away = normalize(r.yzw - 0.5 + vec3(1e-4));
  p += (normalize(p + vec3(1e-4)) + away * 0.8) * k * (0.8 + r.x * 1.6);
  float e = clamp(uIntro * 1.7 - (1.0 - clamp(a.y / 6.0, 0.0, 1.0)) * 0.7, 0.0, 1.0);
  e *= e;
  p.xz *= 1.0 + e * (2.0 + r.y * 3.0);
  p.y += e * (r.z - 0.5) * 9.0;
  float turn = k * 1.3 + e * 4.0, c = cos(turn), s = sin(turn);
  p.xz = mat2(c, -s, s, c) * p.xz;
  return p + vec3(0.0, 3.0, 0.0);
}`;

export const needleVertex = /* glsl */ `
${TRAVEL}
attribute vec3 iTree, iTreeDir, iWreath, iWreathDir, iColor;
attribute vec4 iRnd;
attribute float iOut;
varying vec3 vColor, vNormal2;
varying float vOut, vAlong;
void main() {
  float m = stepFor(iRnd.x);
  float k = 4.0 * m * (1.0 - m);
  vec3 dir = normalize(mix(iTreeDir, iWreathDir, m) + (iRnd.yzw - 0.5) * k * 2.0 + vec3(1e-4));
  vec3 side = normalize(cross(dir, abs(dir.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0)));
  mat3 basis = mat3(side, dir, cross(side, dir));
  float size = 0.8 + iRnd.w * 0.5;
  vec3 p = travel(iTree, iWreath, iRnd, m) + basis * (position * size);
  vNormal2 = normalize(mat3(modelMatrix) * basis * normal);
  vColor = iColor; vOut = mix(iOut, 0.55 + 0.45 * iOut, m); vAlong = position.y;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

export const needleFragment = /* glsl */ `
varying vec3 vColor, vNormal2;
varying float vOut, vAlong;
void main() {
  vec3 n = normalize(vNormal2);
  float moon = max(dot(n, normalize(vec3(-0.5, 0.75, 0.55))), 0.0);
  float fire = max(dot(n, normalize(vec3(0.5, -0.35, 0.7))), 0.0);
  float shade = vOut * vOut;
  vec3 light = vec3(0.10, 0.17, 0.17) * (0.15 + shade)
    + vec3(0.85, 1.05, 1.05) * moon * shade * 1.15
    + vec3(1.35, 0.72, 0.3) * fire * (0.2 + 0.55 * shade);
  gl_FragColor = vec4(vColor * light * (0.75 + vAlong * 2.2), 1.0);
}`;

export const glitterVertex = /* glsl */ `
${TRAVEL}
uniform float uScale;
attribute vec3 iWreath, iColor;
attribute vec4 iRnd;
attribute vec2 iSize;
varying vec3 vColor;
varying float vGlow;
void main() {
  float m = stepFor(iRnd.x);
  vec3 p = travel(position, iWreath, iRnd, m);
  p += 0.03 * sin(uTime * (0.5 + iRnd.yzw) + iRnd.wyz * 40.0) * (1.0 - m * 0.75);
  vec4 view = modelViewMatrix * vec4(p, 1.0);
  float blink = 0.5 + 0.5 * sin(uTime * (1.2 + 3.0 * iRnd.y) + iRnd.z * 90.0);
  vGlow = mix(0.07 + 0.75 * pow(blink, 5.0), 0.5 + 0.16 * blink + step(0.94, iRnd.w) * blink * 1.2, m);
  vColor = iColor;
  gl_PointSize = max(mix(iSize.x, iSize.y, m) * uScale / -view.z, 1.0);
  gl_Position = projectionMatrix * view;
}`;

export const softPoint = /* glsl */ `
varying vec3 vColor;
varying float vGlow;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = smoothstep(1.0, 0.1, d);
  gl_FragColor = vec4(vColor * vGlow, a);
}`;

export const snowVertex = /* glsl */ `
uniform float uTime, uScale;
attribute vec4 iRnd;
varying vec3 vColor;
varying float vGlow;
void main() {
  vec3 p = position;
  p.y = mod(p.y - uTime * (0.35 + iRnd.x * 0.45), 12.0) - 1.5;
  p.x += sin(uTime * (0.3 + iRnd.y * 0.5) + iRnd.z * 30.0) * 0.35;
  p.z += cos(uTime * (0.2 + iRnd.w * 0.4) + iRnd.x * 30.0) * 0.3;
  vec4 view = modelViewMatrix * vec4(p, 1.0);
  vColor = vec3(0.8, 0.92, 0.95);
  vGlow = 0.5 * smoothstep(3.0, 7.0, -view.z) * smoothstep(-1.5, 0.3, p.y);
  gl_PointSize = max((0.025 + iRnd.w * 0.05) * uScale / -view.z, 1.0);
  gl_Position = projectionMatrix * view;
}`;

export const skyVertex = /* glsl */ `
varying vec3 vDir;
void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

export const skyFragment = /* glsl */ `
uniform float uTime, uWarm, uMorph;
varying vec3 vDir;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
// 一排松樹的剪影: 回傳該方位的樹頂高度
float pines(float x, float seed) {
  float h = 0.12;
  for (int i = -1; i <= 1; i++) {
    float cell = floor(x) + float(i), r = hash(vec2(cell, seed));
    float d = abs(x - cell - 0.5 - (r - 0.5) * 0.5), top = 0.5 + r * 0.7;
    // 一層一層的枝: 每層往外斜,層與層之間收回
    float y = top - d * 1.2 - 0.09 * fract(d * 7.0 + r);
    // 兩棵之間補一棵矮的
    h = max(h, max(y, 0.42 + 0.25 * r - abs(x - cell - 1.0) * 1.1 - 0.06 * fract(abs(x - cell - 1.0) * 9.0)));
  }
  return h;
}
void main() {
  vec3 d = normalize(vDir);
  float az = atan(d.x, -d.z), h = d.y;
  vec3 col = mix(vec3(0.016, 0.075, 0.08), vec3(0.002, 0.014, 0.022), smoothstep(-0.02, 0.42, h));
  col += vec3(0.022, 0.019, 0.01) * uWarm * (1.0 - 0.75 * uMorph) * exp(-(az * az * 14.0 + (h - 0.03) * (h - 0.03) * 30.0));
  vec2 grid = vec2(az, h) * 70.0, id = floor(grid);
  float r = hash(id);
  float star = smoothstep(0.13, 0.0, length(fract(grid) - 0.5 - (vec2(hash(id + 3.0), hash(id + 7.0)) - 0.5) * 0.6));
  col += vec3(0.75, 0.88, 1.0) * star * step(0.9, r) * (0.35 + 0.3 * sin(uTime * (0.6 + r * 9.0 - 8.0) + r * 500.0)) * smoothstep(0.03, 0.2, h);
  col = mix(col, vec3(0.009, 0.045, 0.047), smoothstep(0.0, 0.004, pines(az * 29.0, 2.0) * 0.085 - 0.01 - h));
  col = mix(col, vec3(0.004, 0.024, 0.026), smoothstep(0.0, 0.003, pines(az * 19.0 + 4.0, 5.0) * 0.115 - 0.06 - h));
  float mist = (h + 0.13) * 16.0;   // 不用 pow: 底數是負的,GLSL 沒有定義結果
  col += vec3(0.012, 0.05, 0.052) * exp(-mist * mist);
  col += (hash(gl_FragCoord.xy) - 0.5) * 0.0025;
  gl_FragColor = vec4(max(col, 0.0), 1.0);
}`;

export const groundVertex = /* glsl */ `
varying vec2 vAt;
void main() { vAt = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

export const groundFragment = /* glsl */ `
uniform float uWarm;
varying vec2 vAt;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  float r = length(vAt);
  float bump = noise(vAt * 1.3) * 0.6 + noise(vAt * 3.7) * 0.3 + noise(vAt * 40.0) * 0.1;
  vec3 col = vec3(0.045, 0.13, 0.145) * (0.55 + bump * 0.8);
  col += vec3(0.85, 0.42, 0.16) * exp(-r * r * 0.16) * (0.2 + bump * 0.42) * uWarm;
  col *= 1.0 - 0.6 * exp(-r * r * 1.1);
  float glint = step(0.9975, hash(floor(vAt * 34.0)));
  col += vec3(0.8, 0.8, 0.7) * glint * exp(-r * 0.35) * uWarm;
  gl_FragColor = vec4(col, smoothstep(9.0, 2.5, r));
}`;
