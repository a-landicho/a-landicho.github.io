// The website (option G, chosen 23 Dec 2026): the look of option C with the five buildings as the project picker, in a row that slides sideways.
// They are the first screen and the block under them always tells about the building in front (in the row: the large, lit one). Opening a project adds its full
// information right below, in option C's layout. The 3D picture is one layer: it stands behind the first screen, and moves down to the
// "Explore the model" window when the reader gets there, so there is never more than one 3D view to draw.
//
// How it stays smooth: while anything travels (row, panel, title), no 3D model is redrawn. The buildings move as sharp pictures of
// themselves. Once still, the front (or open) building is drawn live again. Every movement is a spring, so a new click can take over at once.
import * as THREE from './vendor/three.module.min.js'; // by its path, so the 3D also works in browsers without import maps (iPhones before iOS 16.4)
import { MODELS } from './models-config.js?v=21';
import { scaleFigures } from './scale-figures.js?v=2';
import { SiteContext } from './site-context.js?v=22';
import { pose, slide, FLOOR } from './camera.js?v=2';
import { evening, WORLD, roomTable, lightRooms, outdoorLamps, lampCode, SHINE } from './evening.js?v=29';
import { LIT, LIT_VERT, lightTable, hasLight } from './light.js?v=6';
import { facadeOf } from './facade.js?v=1';
import { mend } from './mend.js?v=2';

const ADDONS = 'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/'; // must match js/vendor/three.module.min.js (r170)
const DATA = JSON.parse(document.getElementById('data').textContent);
const N = DATA.length, ROOT = new URL('../', import.meta.url).href, MADE = '?v=' + (document.body.dataset.models || 1); // the website folder, and the version of the models and their pictures: a browser never shows an older one it had kept
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const coarse = matchMedia('(hover: none) and (pointer: coarse)').matches;
const params = new URLSearchParams(location.search);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t;
const mod = (a, n) => ((a % n) + n) % n;
const TAU = Math.PI * 2;
const YAW0 = 0.7, PITCH0 = 0.28, FOV = 20, LENS = 9; // in the row the buildings are seen from the street with a long lens (LENS), like on the contents page of the booklet. An open one is seen from above, in its surroundings

/* ================================================================== springs */
// response = seconds for one swing. TIGHT shortens them all, and damping never goes below 1, so nothing overshoots or wobbles
const TIGHT = 0.68;
const springs = new Set();
class Spring {
  constructor(v = 0, response = 0.5, damping = 0.9) { this.v = this.to = v; this.vel = 0; this.set(response, damping); springs.add(this); }
  set(response, damping) { const w = this.w = TAU / (response > 0.2 ? response * TIGHT : response); this.k = w * w; this.c = 2 * Math.max(1, damping) * w; return this; }
  jump(v) { this.v = this.to = v; this.vel = 0; }
  get rest() { return Math.abs(this.v - this.to) < 1e-3 && Math.abs(this.vel) < 1e-3; }
  tick(dt) {
    if (this.held || this.v === this.to && !this.vel) return;
    if (reduce) { this.v = this.to; this.vel = 0; return; }
    for (let n = Math.ceil(dt * 240), h = dt / n; n--;) { this.vel += (-this.k * (this.v - this.to) - this.c * this.vel) * h; this.v += this.vel * h; }
    if (this.rest) { this.v = this.to; this.vel = 0; }
  }
}
// text and panels: a quick start and a firm stop
const springEase = 'cubic-bezier(.2, 0, 0, 1)';
document.documentElement.style.setProperty('--spring', springEase);
const play = (el, from, to, o = {}) => el.animate([from, to], { duration: reduce ? 1 : 300, easing: springEase, fill: 'both', ...o });

/* ================================================================== state */
// open: the project being read (-1 = the row), part: where the 3D stands ('overview' = first screen, 'model' = its own window), sec: which section of the page
const S = { open: -1, part: 'overview', sec: '', hover: -1, paused: reduce, intro: false };
let W = innerWidth, H = innerHeight, phone = W < 760, T = H * 0.6, MH = 600; // T: height of the row's part of the first screen, MH: height of the model window
let HDR = 68, BAR = 56, low = false, tall = false; // the header, and the bar with the five projects
const pos = new Spring(0, 0.62, 1); // which project is in front, counted in steps
// the notches: the row leans into its place at every project, like a gear. GEAR 1 = no notches
const GEAR = 1.9;
const geared = v => { const r = Math.round(v), f = v - r; return r + Math.sign(f) * 0.5 * Math.pow(Math.abs(f) * 2, GEAR); };
const turned = () => lerp(pos.v, geared(pos.v), 0.35); // the row slides freely under the finger and only leans into its places
const front = () => mod(Math.round(pos.to), N);
const active = () => (S.open >= 0 ? S.open : front());
let lastTouch = 0; const touched = () => { lastTouch = performance.now(); };

/* ================================================================== items */
const hits = $('#hits');
const items = DATA.map((d, i) => {
  const b = document.createElement('button');
  b.className = 'hit'; b.type = 'button'; b.setAttribute('aria-label', `${d.id} ${d.short}`);
  b.innerHTML = `<span class="tag"><i>${d.id}</i>${d.short}</span><span class="cap"><i>${d.id}</i><b>${d.short}</b><small>${d.meta}</small></span>`;
  hits.appendChild(b);
  return {
    i, d, b, face: d.face ?? YAW0, flat: d.ext || { w: 0.6, top: 0.8, foot: 0.2 }, high: d.ext?.open || d.ext || { w: 0.6, top: 0.8, foot: 0.2 }, // how much of its picture it fills: from the street, and from above
    low: new Spring(1, 0.75, 1), get ext() { const k = this.low.v, a = this.flat, b = this.high; return k > 0.999 ? a : k < 0.001 ? b : { w: lerp(b.w, a.w, k), top: lerp(b.top, a.top, k), foot: lerp(b.foot, a.foot, k), h: a.h, span: lerp(b.span, a.span, k) }; }, // low: 1 = seen from the street, 0 = from above
    // offsets from the layout: a layout change is absorbed here and springs back to zero
    ox: new Spring(0, 0.62, 0.86), oy: new Spring(0, 0.62, 0.86), os: new Spring(0, 0.62, 0.9), oz: new Spring(0, 0.5, 1),
    blur: new Spring(0, 0.45, 1), fog: new Spring(0, 0.5, 1), alpha: new Spring(0, 0.5, 1), hov: new Spring(0, 0.38, 0.78), live: new Spring(0, 0.35, 1),
    spin: 0, yaw: new Spring(0, 0.7, 0.92), pitch: new Spring(PITCH0, 0.6, 0.95), cut: new Spring(1, 0.35, 1), amp: d.amp ?? 0.5, zoom: new Spring(1, 0.45, 0.95), px: new Spring(0, 0.4, 1), py: new Spring(0, 0.4, 1), // px, py: how far the view is moved while it is zoomed in, in widths of the picture
    drawn: null, cur: null, model: null, state: 'idle',
  };
});

/* ---------- layouts: where each building should stand, in screen pixels ---------- */
function box(it, x, foot, bw, bh, o = {}) { // fit the building in a box, standing on `foot`
  const e = it.ext, s = Math.min(bw / e.w, bh / (e.top - e.foot));
  return { x, y: foot - (0.5 - e.foot) * s, s, z: 0, blur: 0, fog: 0, alpha: 1, ...o };
}
// sizes in relation to each other. True scale would make the house a dot beside the towers, so the difference is softened:
// SOFT 0 = true scale, 1 = all the same height
const SOFT = 0.64, big = DATA.reduce((a, b) => ((b.ext?.h || 0) > (a.ext?.h || 0) ? b : a)).ext;
const rel = e => (e.h && big?.h ? e.span * Math.pow(e.h / big.h, -SOFT) / (big.span * (big.top - big.foot)) : 1 / (e.top - e.foot));
const widest = Math.max(...DATA.map(d => (d.ext ? d.ext.w * rel(d.ext) : 1)));
function stand(it, x, foot, bw, bh, o = {}) { // bw and bh: room for the widest and the tallest, so all share one scale
  const e = it.ext, s = rel(e) * Math.min(bh, bw / widest);
  return { x, y: foot - (0.5 - e.foot) * s, s, z: 0, blur: 0, fog: 0, alpha: 1, ...o };
}
function mix(it, x, foot, bw, bh, m, o) { // between filling the box (m = 0) and the shared scale (m = 1)
  const a = box(it, x, foot, bw, bh, o), s = a.s * Math.pow(stand(it, x, foot, 1e6, bh).s / a.s, m);
  return { ...a, s, y: foot - (0.5 - it.ext.foot) * s };
}
/* ---------- the row: a rack that slides sideways and has no end, like looking through clothes on a rail. All five are always in view: the one in the middle stands
   large in full light, the next two smaller and half in the dark, the last two smallest and almost only an outline (DARK: 0 = lit, 1 = silhouette). An outer one leaves on one side and comes back on the other ---------- */
const focus = new Spring(1, 0.7, 1); // the spotlight: 0 = off, 1 = on
const steps3 = (d, a) => { const n = Math.min(a.length - 2, Math.floor(d)), f = Math.min(1, d - n); return lerp(a[n], a[n + 1], f * f * (3 - 2 * f)); }; // between the values for the middle, the next and the outer places
const SIZE = () => (phone ? [1, 0.52, 0.36, 0.3] : [1, 0.62, 0.44, 0.36]), DARK = [0, 0.6, 0.92, 1], BACK = [0, 0, 0, 0];
const fill = e => Math.pow(1 / (rel(e) * (e.top - e.foot)), 0.5); // the smaller buildings come closer to the full height, but stay smaller than the towers
const broad = e => e.w * rel(e) * fill(e) * 0.85; // how wide it looks, for a height of 1
let rackMemo = { key: '' }, rowMemo = { key: '' };
function rack() { // the size and the gap that let all five fit, whichever one is in the middle
  const key = [W, T, HDR, phone, low].join(); if (rackMemo.key === key) return rackMemo;
  const foot = T - (phone || low ? 30 : 74), room = foot - HDR - (phone || low ? 8 : 14), z = SIZE(), b = items.map(it => broad(it.flat)); let side = 0;
  for (let i = 0; i < N; i++) for (const k of [1, -1]) side = Math.max(side, b[i] / 2 + b[mod(i + k, N)] * z[1] + b[mod(i + 2 * k, N)] * z[2]);
  const half = W / 2 - (phone ? 2 : Math.max(24, W * 0.035)), least = phone ? -10 : 6, S0 = Math.min(room, (half - 2 * least) / side), gap = Math.min((half - side * S0) / 2, W * 0.06);
  let close = 1e6; for (let i = 0; i < N; i++) for (const k of [1, -1]) close = Math.min(close, (b[i] * z[1] + b[mod(i + k, N)] * z[2]) * S0 / 2 + gap); document.body.classList.toggle('tight', close < 156); // no room for the names side by side: only the numbers, and the name of the one in the middle
  return (rackMemo = { key, foot, room, S0, gap, z, P: S0 * 0.62 + gap });
}
function row() {
  const key = [turned().toFixed(5), focus.v.toFixed(4), W, T, HDR].join(); if (rowMemo.key === key) return rowMemo;
  const { foot, room, S0, gap, z, P } = rack();
  const at = items.map((it, i) => { const d = mod(i - turned() + N / 2, N) - N / 2, a = Math.abs(d), most = S0 * fill(it.flat); return { i, d, a, w: 1 - steps3(a, [0, 1, 1, 1]), most, size: most * steps3(a, z), dark: steps3(a, DARK), foot: foot - S0 * steps3(a, BACK) }; });
  const line = [...at].sort((p, q) => p.d - q.d); let x = 0; // side by side with equal gaps, then moved so that the place in front is in the middle of the screen
  for (const p of line) { const h = p.size / p.most * S0 * broad(items[p.i].flat) / 2; p.x = x + h; x += h * 2 + gap; }
  const n = Math.max(0, line.findIndex(p => p.d >= 0)), q = line[n], o = line[Math.max(0, n - 1)], mid = q.d > 1e-6 && o !== q ? lerp(o.x, q.x, -o.d / (q.d - o.d)) : q.x;
  for (const p of at) p.x += W / 2 - mid;
  return (rowMemo = { key, at, foot, room, S0, P });
}
function inWindow(it) { // the model window. When there is room above, it stands a little higher, with some street in front of it
  const foot = MH - (phone ? 30 : 48), room = MH - (phone ? 64 : 100), wide = W * (phone ? 0.86 : 0.62), b = box(it, W / 2, foot, wide, room, { z: 5 });
  return { ...b, y: b.y - Math.max(0, room - b.s * (it.ext.top - it.ext.foot)) * 0.32 };
}
function target(it) {
  const { i } = it;
  if (S.open >= 0 && i === S.open) return S.part === 'model'
    ? inWindow(it)
    : mix(it, W / 2, T - 30, W * 0.72, T - HDR - 46, 0.15, { z: 5 });
  const a = row().at[i], k = rel(it.ext), aside = S.open >= 0 ? Math.sign(a.d) * W * 0.2 : 0; // when one opens, the others step aside
  return { x: a.x + aside, y: a.foot - (0.5 - it.ext.foot) * k * a.size, s: k * a.size, full: k * a.most, z: 1 - a.a, blur: 0, fog: a.dark, alpha: S.open >= 0 ? 0 : clamp((2.5 - a.a) / 0.4, 0, 1) }; // it slides out of the light and turns into a silhouette
}
// call `change` to alter the state; every building keeps its place on screen and then springs to its new one
// zoomed in, the view can be moved, but only until an edge of the building is back where it stands at 100 %. At 100 % and further away there is nothing to move
function room(it, z = it.zoom.v) { const e = it.ext, k = Math.max(0, 1 - 1 / z), up = (0.5 - e.foot) * k; return { x: e.w * k / 2, up: up * 0.6, down: (e.top - 0.5) * k + up * 0.4 }; }
function relayout(change) {
  change && change();
  for (const it of items) {
    const t = target(it), c = it.cur; if (!c) continue;
    it.ox.v = c.x - t.x; it.oy.v = c.y - t.y; it.os.v = Math.log(c.s / t.s); it.oz.v = c.z - t.z;
    it.b.tabIndex = t.alpha > 0.5 ? 0 : -1;
  }
}

/* ================================================================== 3D */
const canvas = $('#gl');
let R, screen, cam2, quad, copyScene, copyMat, loader, ground, site, repaint = true; const earth = new Spring(0, 0.5, 1), canvases = new Map();
// a building's picture is always larger than it appears on screen, so it is never soft
const SIZES = [768, 1080, 1440, 2048], SIZE_MAX = coarse ? 1440 : 2048;
const sizeFor = (it, t = target(it)) => { const px = (t.full || t.s) * (it.i === S.open ? Math.max(1, it.zoom.to) : 1) * R.getPixelRatio() * 1.2; return Math.min(SIZE_MAX, SIZES.find(n => n >= px) || SIZE_MAX); };
const sharpness = () => Math.min(devicePixelRatio || 1, coarse ? 2.5 : 3);
const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1); blank.needsUpdate = true;
const FS_VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';

function initGL() {
  R = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false, powerPreference: 'high-performance' });
  R.setPixelRatio(sharpness()); R.setClearColor(0, 0);
  R.localClippingEnabled = true; R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
  screen = new THREE.Scene(); cam2 = new THREE.OrthographicCamera(0, 1, 0, 1, -10, 10);
  quad = new THREE.PlaneGeometry(1, 1); const tall_ = new THREE.PlaneGeometry(1, 1.24).translate(0, 0.12, 0); // the pictures of the buildings have room for the reflection below them
  // finished picture -> snapshot texture, in screen colours
  copyMat = new THREE.ShaderMaterial({ uniforms: { t: { value: null } }, depthTest: false, depthWrite: false, blending: THREE.NoBlending, vertexShader: FS_VERT,
    fragmentShader: `uniform sampler2D t; varying vec2 vUv; void main(){ vec4 c = texture2D(t, vUv); vec3 l = c.a > 0. ? c.rgb / c.a : vec3(0.); l = clamp(l, 0., 1.);
      l = mix(l * 12.92, 1.055 * pow(l, vec3(1. / 2.4)) - .055, step(.0031308, l)); gl_FragColor = vec4(l * c.a, c.a); }` });
  copyScene = new THREE.Scene(); const fs = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), copyMat); fs.frustumCulled = false; copyScene.add(fs);

  for (const it of items) {
    it.mat = new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, premultipliedAlpha: true,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      uniforms: { map: { value: blank }, poster: { value: blank }, live: { value: 0 }, blur: { value: 0 }, fog: { value: 0 }, alpha: { value: 0 }, size: { value: 1080 }, rise: { value: 1 }, wet: { value: 0 }, deep: { value: 0.06 }, ends: { value: new THREE.Vector2(it.ext.foot, it.ext.top) }, bg: { value: new THREE.Vector3(0.027, 0.032, 0.041) } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = vec2(position.x + .5, .5 - position.y); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `uniform sampler2D map, poster; uniform float live, blur, fog, alpha, size, rise, wet, deep; uniform vec2 ends; uniform vec3 bg; varying vec2 vUv;
        vec4 at(vec2 u, float l){ return live > .999 ? textureLod(map, u, l) : live < .001 ? textureLod(poster, u, l) : mix(textureLod(poster, u, l), textureLod(map, u, l), live); }
        void main(){
          vec4 c;
          if (blur < .0006) c = mix(texture2D(poster, vUv, -.5), texture2D(map, vUv, -.5), live);
          else { // soft lens blur: a spiral of samples from a lower mip level
            float l = max(0., log2(blur * size * .5)), w = 0.; c = vec4(0.);
            for (int i = 0; i < 16; i++) { float r = sqrt((float(i) + .5) / 16.), a = float(i) * 2.39996, g = exp(-1.6 * r * r);
              c += at(vUv + vec2(cos(a), sin(a)) * r * blur, l) * g; w += g; }
            c /= w;
          }
          if (vUv.y < 0.) c = vec4(0.);
          float lit = c.a > .01 ? smoothstep(.10, .34, (c.r - c.b) / c.a) * smoothstep(.42, .75, c.r / c.a) : 0.;
          vec4 h = vUv.y < 0. ? vec4(0.) : live > .5 ? textureLod(map, vUv, 4.5) : textureLod(poster, vUv, 4.5); c.rgb += vec3(1., .62, .28) * max(0., h.r - h.b - .1 * h.a) * .12; // light spilling out of the windows
          if (wet > .001 && vUv.y < ends.x + .004) { // the building stands on a dark, wet ground: a soft reflection, longer and softer further down
            float d = clamp((ends.x - vUv.y) / deep, 0., 1.); vec2 u = vec2(vUv.x, 2. * ends.x - vUv.y + .003); float l = max(0., log2(size * (.002 + .010 * d))); vec4 m = (at(u, l) * 2. + at(u + vec2(0., .022 * d), l) + at(u + vec2(.004 * d, .044 * d), l)) * .25;
            float k = pow(1. - d, 1.6) * .34 * wet * smoothstep(-.004, .002, ends.x - vUv.y) * step(u.y, mix(ends.x, ends.y + .1, rise)); c += vec4(m.rgb, m.a * .75) * k * (1. - c.a); }
          c.rgb = mix(c.rgb, bg * c.a, fog * (1. - .5 * lit * (1. - .8 * fog)));
          if (rise < .999) { // being built: nothing above the line yet, and the line itself is lit
            float d = (mix(ends.x, ends.y, rise) - vUv.y) / max(fwidth(vUv.y), 1e-6);
            c.rgb = mix(c.rgb, vec3(.878, .416, .227) * c.a, (1. - smoothstep(1.5, 3.5, d)) * .9); c *= clamp(d + .5, 0., 1.);
          }
          gl_FragColor = c * alpha;
        }` });
    it.mesh = new THREE.Mesh(tall_, it.mat); it.mesh.frustumCulled = false; screen.add(it.mesh);
    new THREE.TextureLoader().load(`${ROOT}images/models/evening/${it.d.id}.webp${MADE}`, t => {
      t.colorSpace = THREE.NoColorSpace; t.premultiplyAlpha = true; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true; it.pic = t;
      if (!it.model) it.mat.uniforms.poster.value = t; it.ready = repaint = true;
    }, undefined, () => {});
  }
  // the room of the row, as on the contents page of the booklet: a plain dark page, a faint light behind each building, and a rule along the front that slides with them
  ground = new THREE.Mesh(quad, new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, premultipliedAlpha: true,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    uniforms: { size: { value: new THREE.Vector2(1, 1) }, mid: { value: 0 }, floor_: { value: 0 }, halo: { value: items.map(() => new THREE.Vector4(0, 0, 1, 1)) }, rule: { value: 0 }, stops: { value: items.map(() => new THREE.Vector2()) }, turn: { value: 0 }, pitch: { value: 1 }, lamp: { value: 0 }, alpha: { value: 0 }, built: { value: 1 }, px: { value: 1 } },
    vertexShader: 'uniform vec2 size; varying vec2 p; void main(){ p = (position.xy + .5) * size; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform vec2 size; uniform vec4 halo[${N}]; uniform vec2 stops[${N}]; uniform float mid, floor_, rule, turn, pitch, lamp, alpha, built, px; varying vec2 p;
      float ink(float d){ return clamp(max(1., px) * .5 + .5 - abs(d) * px, 0., 1.); }
      void main(){
        // a faint light behind every building, so its outline stands clear of the page, and a trace of it on the ground
        float g = 0., edge = smoothstep(0., .1, p.x / size.x) * smoothstep(1., .9, p.x / size.x);
        for (int i = 0; i < ${N}; i++) { vec2 q = (p - vec2(halo[i].x, floor_ - halo[i].w * .36)) / vec2(halo[i].z + 46., halo[i].w * .66 + 34.); g = max(g, exp(-dot(q, q) * 1.5) * stops[i].y); }
        g *= .105 * (1. - smoothstep(floor_ - 6., floor_ + 26., p.y)); float y_ = (p.y - floor_) / (p.y < floor_ ? 18. : 32.); g = (g + exp(-y_ * y_) * .032 * edge) * lamp;
        float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5; // noise keeps the light free of visible steps
        g = max(0., g + n / 255.); vec4 c = vec4(vec3(1., .97, 1.02) * g, g * .3);
        // the rule
        float x = p.x - mid, u = x / pitch + turn, side = smoothstep(0., .16, p.x / size.x) * smoothstep(1., .84, p.x / size.x) * step(p.x / size.x, built);
        float m = abs(fract(u * 6. + .5) - .5) * pitch / 6., y = p.y - rule, mark = max(ink(y) * .22, ink(m) * step(0., y) * step(y, 5.) * .3) * side;
        for (int i = 0; i < ${N}; i++) mark = max(mark, ink(p.x - stops[i].x) * step(0., y) * step(y, 11.) * .8 * stops[i].y * built);
        c = mix(c, vec4(.92, .915, .895, 1.), mark);
        gl_FragColor = c * alpha;
      }` }));
  ground.frustumCulled = false; ground.renderOrder = -2; screen.add(ground); watchContext();
  site = new SiteContext(R, quad, { small: coarse, still: reduce }); screen.add(site.mesh); // the surroundings and the light of the open building
  resize();
}
function canvasOf(size) { // where a model is drawn, with smooth edges, before it becomes a picture. One per size, made when first needed
  if (!canvases.has(size)) canvases.set(size, new THREE.WebGLRenderTarget(size, size, { samples: 4, colorSpace: THREE.SRGBColorSpace }));
  return canvases.get(size);
}

async function getLoader() {
  if (loader) return loader;
  const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([import(ADDONS + 'loaders/GLTFLoader.js'), import(ADDONS + 'libs/meshopt_decoder.module.js')]);
  try { MeshoptDecoder.useWorkers && MeshoptDecoder.useWorkers(2); } catch { /* decodes on the main thread instead */ }
  return (loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder));
}
let turnNo = 0;
const load = it => { it.used = ++turnNo; return (it.job ??= loadModel(it)); };
// phones have little memory for 3D: only the two models used last stay loaded. The others go back to their picture until they are opened again
const tidy = () => { if (coarse) items.filter(it => it.state === 'ready' && it.i !== S.open).sort((a, b) => b.used - a.used).slice(S.open >= 0 ? 1 : 2).forEach(release); };
function release(it) {
  if (!it.whole) return; const u = it.mat.uniforms;
  u.map.value = blank; u.poster.value = it.pic || blank; it.live.jump(0);
  for (const m of new Set([it.whole, it.part])) if (m) {
    m.scene.traverse(o => { o.geometry?.dispose(); o.shadow?.map?.dispose(); if (o.material) { o.material.uniforms?.t?.value?.dispose?.(); o.material.dispose(); } }); m.rt.dispose(); m.lightPicture?.dispose();
  }
  it.whole = it.part = it.raw = it.model = it.rt = it.scene = it.drawn = it.job = null; it.state = 'idle'; repaint = true;
}
function watchContext() { // a phone may take the 3D away while another app is open. It comes back by itself, without loading the page again
  canvas.addEventListener('webglcontextlost', () => { items.forEach(release); site.forget(); canvases.clear(); setTimeout(() => { if (!document.hidden && R.getContext().isContextLost()) document.body.classList.add('no-gl'); }, 6000); });
  canvas.addEventListener('webglcontextrestored', () => { document.body.classList.remove('no-gl'); repaint = true; resize(); chart(); load(items[active()]); });
}
async function loadModel(it) {
  it.state = 'loading'; busy();
  try {
    const cfg = MODELS[it.d.id], L = await getLoader();
    const obj = (await L.loadAsync(ROOT + cfg.files[0] + MADE)).scene; if (cfg.mend) mend(obj, cfg.mend); if (cfg.facade) it.raw = obj.clone(true); // as loaded, for "Facade only"
    await still(); // sending a model to the graphics card takes a moment, so wait until nothing moves
    await prepare(it, obj, cfg); it.state = 'ready'; tidy();
  } catch (err) { console.warn('Model did not load, keeping the picture:', it.d.id, err); it.state = 'failed'; }
  busy();
}
const busy = () => document.body.classList.toggle('busy3d', S.open >= 0 && items[S.open].state === 'loading');
const still = async () => { while (moving() && !params.has('bake')) await new Promise(r => setTimeout(r, 90)); };
async function prepare(it, obj, cfg, main) { // main: take the position and framing of this model instead of working them out
  const m = {}, scene = m.scene = new THREE.Scene();
  if (cfg.turn) obj.rotation.y = cfg.turn * Math.PI / 180;
  obj.updateMatrixWorld(true);
  let bb = new THREE.Box3().setFromObject(obj); const c = bb.getCenter(new THREE.Vector3());
  const off = m.off = cfg.shift ? new THREE.Vector3(...cfg.shift) : main ? main.off : new THREE.Vector3(-c.x, -(cfg.ground ?? bb.min.y), -c.z);
  obj.position.add(off); obj.updateMatrixWorld(true);
  bb = new THREE.Box3().setFromObject(obj); const size = main ? main.size : cfg.size ? new THREE.Vector3(...cfg.size) : bb.getSize(new THREE.Vector3()), h = main ? main.h : cfg.size ? cfg.size[1] - (cfg.below || 0) : bb.max.y;
  m.size = size; m.h = h; m.span = main ? main.span : it.flat.span || 2.18 * Math.max(h / 2, Math.hypot(size.x, size.z) / 2); m.clip = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1e6);
  const below = m.below = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.01), planes = [m.clip, below]; m.belowAt = [cfg.ground === undefined ? 1e6 : 0.01, cfg.base === undefined ? (cfg.ground === undefined ? 1e6 : 0.01) : -cfg.base]; below.constant = m.belowAt[0]; // from above, from the street
  const panes = [], home = { value: obj.matrixWorld.clone().invert() }, lamps = outdoorLamps(cfg.lamps), table = main ? main.table : obj.userData.sky ? lightTable(obj.userData, await lightPicture(ROOT + cfg.files[0].replace('.glb', '-light.webp') + MADE), cfg.site) : null; m.table = table; m.cutAt = { value: 1e6 }; m.lightPicture = table?.dots_.value; // home: back to the heights and places of the model file
  obj.traverse(o => { if (!o.isMesh) return;
    if (!o.geometry.attributes.normal) o.geometry.computeVertexNormals();
    o.material = o.material.clone(); if (cfg.tint?.[o.material.name]) o.material.color.set(cfg.tint[o.material.name]); o.material.clippingPlanes = planes; o.material.clipShadows = true; o.material.side = THREE.DoubleSide;
    const name = o.material.name; o.receiveShadow = true; o.castShadow = !o.material.transparent;
    if (SHINE[name]) { const [r, g, b, e] = SHINE[name]; o.material.color.setRGB(r * 0.1, g * 0.1, b * 0.1); o.material.emissive.setRGB(r, g, b); o.material.emissiveIntensity = e; if (name === 'pillow') { o.material = new THREE.MeshBasicMaterial({ name, vertexColors: true, toneMapped: false, side: THREE.DoubleSide, clippingPlanes: planes }); o.material.color.setRGB(r, g, b); o.castShadow = false; } }
    if (name === 'glass' && cfg.rooms) panes.push(o); else if (o.material.transparent) { o.material.color.set(0x8c93a3); o.material.opacity = 0.14; o.material.roughness = 0.25; o.material.depthWrite = false; o.renderOrder = 3; } else if (table && hasLight(o)) { const old = o.material; o.material = new THREE.MeshBasicMaterial({ name, color: old.color, side: THREE.DoubleSide, clippingPlanes: planes, clipShadows: true }); old.dispose(); cutFill(o.material, m.cutAt, null, home, table); } // nothing to work out live: quicker, above all on phones
    else cutFill(o.material, m.cutAt, lamps, home); });
  if (panes.length) { const u = roomTable(cfg.rooms); u.home = home; for (const o of panes) lightRooms(o, u); }
  scene.add(obj); m.folk = null; if (cfg.scale) { const f = scaleFigures(cfg.scale, [m.clip]); scene.add(f); if (cfg.scale.street === false) m.folk = f; } // people and cars, outside the building model
  // light: a warm lamp from high on the left, seen from the building's best side, and a cool, low light all round. So one side is bright, the other in shade, and
  // the shadow falls on the floor to the right. The lamp stays with the building and the camera goes around, so shadows are worked out only once
  const ext = Math.max(size.x, size.z), rad = 0.5 * Math.hypot(size.x, size.z, h), cs = Math.cos(it.face), sn = Math.sin(it.face);
  scene.add(new THREE.HemisphereLight(0xaab6e6, 0x5a5766, 0.62)); // a gloomy dusk: grey with a touch of violet. The windows are the only warm light
  m.fill = new THREE.DirectionalLight(0xdfe4f6, 0.35); scene.add(m.fill); // travels with the camera, so no side is ever black
  const sun = new THREE.DirectionalLight(0xf8ebe2, 1.5); sun.position.set(-0.6 * cs + 0.5 * sn, 1.15, 0.6 * sn + 0.5 * cs).normalize().multiplyScalar(rad * 3).add(new THREE.Vector3(0, h / 2, 0)); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 3; sun.shadow.bias = -0.0004; sun.shadow.normalBias = ext * 0.0025; sun.shadow.autoUpdate = false; sun.shadow.needsUpdate = true;
  Object.assign(sun.shadow.camera, { left: -rad, right: rad, top: rad, bottom: -rad, near: 0.1, far: rad * 7 }); sun.shadow.camera.updateProjectionMatrix();
  sun.target.position.set(0, h / 2, 0); scene.add(sun, sun.target);
  m.cam = new THREE.PerspectiveCamera(FOV, 1, 1, 10); m.dist = rad / Math.sin(FOV * Math.PI / 360) * 1.02;
  m.cam.near = Math.max(0.1, m.dist - rad * 2.2); m.cam.far = m.dist + rad * 3; m.cam.updateProjectionMatrix();
  m.contact = contactShadow(scene, ext, h, planes); scene.add(m.contact); m.shade = floorShadow(rad); m.pool = floorLight(rad, ext); m.sun = sun; scene.add(m.shade, m.pool); // in this order: the first one photographs the scene from above
  R.setRenderTarget(canvasOf(768)); const ready = R.compileAsync(scene, m.cam); R.setRenderTarget(null); await ready; await still(); // no stop while the card gets ready
  const n = sizeFor(it); m.rt = new THREE.WebGLRenderTarget(n, n, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  m.model = obj;
  if (main) return m;
  Object.assign(it, m); it.whole = m; if (!it.d.ext) { it.flat = measure(it, obj, 1); it.high = measure(it, obj, 0); }
  draw(it, it.yawNow ?? it.face, PITCH0); it.mat.uniforms.map.value = it.rt.texture; it.ready = true;
}
// 03: swap between the whole building and its facade. The last picture of one fades into the other.
// The facade is cut out of the same model (facade.js), so nothing else has to load
let wanted = '';
async function showPart(name) {
  const it = items[S.open]; wanted = name; seg($('#parts'), name || 'whole'); document.body.classList.remove('nopart'); if (!it || !it.d.part) return;
  try {
    if (name && !it.part) {
      await load(it); if (!it.whole) throw new Error('main model missing');
      $('#parts').classList.add('busy'); await still(); const { files, shift, facade } = MODELS[it.d.id];
      const m = await prepare(it, facadeOf(it.raw, facade), { files, shift }, it.whole); it.part ||= m;
    }
    if (wanted === name && S.open === it.i) usePart(it, name ? it.part : it.whole);
  } catch (err) { console.warn('The facade could not be shown', err); if (wanted === name && S.open === it.i) { wanted = ''; seg($('#parts'), 'whole'); document.body.classList.add('nopart'); } }
  $('#parts').classList.remove('busy');
}
function usePart(it, m) {
  it.back = false;
  if (!m || it.model === m.model) return;
  const u = it.mat.uniforms; u.poster.value = it.rt.texture; Object.assign(it, m); draw(it, it.yawNow ?? it.face, it.pitch.v ?? PITCH0); u.map.value = it.rt.texture; it.live.jump(0); it.live.to = 1;
}
const lightPicture = async url => { const t = await new THREE.TextureLoader().loadAsync(url); t.colorSpace = THREE.NoColorSpace; t.flipY = false; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; return t; };
function cutFill(mat, at, lamps, home, table) { // where the Section slider cuts, the inside of walls and floors is orange, like the filled cut in a section drawing. It fades out one storey down
  const [head, body] = table ? LIT : lampCode(lamps); // table: the light is stored in the model
  mat.onBeforeCompile = WORLD(sh => { sh.uniforms.cutAt = at; if (table) { Object.assign(sh.uniforms, table, { home, evening }); sh.vertexShader = sh.vertexShader.replace('void main() {', LIT_VERT[0] + '\nvoid main() {').replace('#include <begin_vertex>', LIT_VERT[1] + '\n#include <begin_vertex>'); } else if (lamps) Object.assign(sh.uniforms, lamps.u, { home });
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', `uniform float cutAt; varying vec3 vAt; ${head}\nvoid main() {`).replace('#include <opaque_fragment>', `${body}
      if (!gl_FrontFacing && cutAt < 1e5) {
        float flat_ = step(.7, abs(normalize(cross(dFdx(vAt), dFdy(vAt))).y)) * step(cutAt - .9, vAt.y); // a cut right through a floor slab stays white, or the whole plan would turn orange
        outgoingLight = mix(outgoingLight, vec3(.74, .15, .045), smoothstep(cutAt - 4.6, cutAt - 1.2, vAt.y) * (1. - flat_)); }
      #include <opaque_fragment>`); });
  mat.customProgramCacheKey = () => 'cut' + (table ? 'lit' : lamps?.n || 0);
}
function floorShadow(rad) { // the shadow the building throws on the floor. It fades out before the edge of the picture
  const mat = new THREE.ShadowMaterial({ color: 0x07080a, opacity: 0.72 });
  mat.onBeforeCompile = WORLD(sh => { sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'varying vec3 vAt;\nvoid main() {').replace('#include <fog_fragment>', `gl_FragColor.a *= 1. - smoothstep(${(rad * 0.62).toFixed(2)}, ${(rad * 0.98).toFixed(2)}, length(vAt.xz));\n#include <fog_fragment>`); });
  mat.customProgramCacheKey = () => 'floor' + rad.toFixed(2);
  const p = new THREE.Mesh(new THREE.PlaneGeometry(rad * 2, rad * 2), mat); p.rotation.x = -Math.PI / 2; p.position.y = -0.04; p.receiveShadow = true; p.renderOrder = -2; return p;
}
function floorLight(rad, ext) { // the pool of warm light under the building in the model window. On the first screen the whole floor has its own
  const far = rad * 0.97, wide = Math.min(far * 0.62, ext * 0.8);
  const p = new THREE.Mesh(new THREE.PlaneGeometry(rad * 2, rad * 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { on: { value: 0 }, size: { value: 1 } },
    vertexShader: 'varying vec2 at; void main(){ at = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform float on, size; varying vec2 at; void main(){ vec2 e = min(gl_FragCoord.xy, size - gl_FragCoord.xy) / size; float d = length(at), a = smoothstep(0., .13, min(e.x, e.y)) * exp(-d * d / ${(wide * wide).toFixed(3)}) * (1. - smoothstep(${(far * 0.55).toFixed(3)}, ${far.toFixed(3)}, d)); gl_FragColor = vec4(.50, .47, .47, a * .42 * on); }` }));
  p.rotation.x = -Math.PI / 2; p.position.y = -0.05; p.renderOrder = -3; return p;
}
function contactShadow(scene, ext, h, planes) { // soft footprint shadow, made once from above
  const S2 = ext * 1.7, o = { type: THREE.HalfFloatType, depthBuffer: false }, a = new THREE.WebGLRenderTarget(512, 512, { ...o, depthBuffer: true }), b = new THREE.WebGLRenderTarget(512, 512, o);
  const cam = new THREE.OrthographicCamera(-S2 / 2, S2 / 2, S2 / 2, -S2 / 2, 0.1, h * 2 + 10); cam.position.set(0, h + 5, 0); cam.up.set(0, 0, -1); cam.lookAt(0, 0, 0);
  const shOn = R.shadowMap.enabled; R.shadowMap.enabled = false;
  scene.overrideMaterial = new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.DoubleSide, clippingPlanes: planes });
  R.setRenderTarget(a); R.render(scene, cam); scene.overrideMaterial.dispose(); scene.overrideMaterial = null; R.shadowMap.enabled = shOn;
  const m = new THREE.ShaderMaterial({ uniforms: { t: { value: null }, d: { value: new THREE.Vector2() } }, depthTest: false, depthWrite: false, blending: THREE.NoBlending, vertexShader: FS_VERT,
    fragmentShader: 'uniform sampler2D t; uniform vec2 d; varying vec2 vUv; void main(){ float s = 0., w = 0.; for (int i = -12; i <= 12; i++) { float g = exp(-float(i * i) / 60.); s += texture2D(t, vUv + d * float(i)).a * g; w += g; } gl_FragColor = vec4(0., 0., 0., s / w); }' });
  const mesh = copyScene.children[0]; mesh.material = m;
  for (const r of [1.2, 2.4]) { // two passes, tight then wide
    m.uniforms.t.value = a.texture; m.uniforms.d.value.set(r / 512, 0); R.setRenderTarget(b); R.render(copyScene, cam2);
    m.uniforms.t.value = b.texture; m.uniforms.d.value.set(0, r / 512); R.setRenderTarget(a); R.render(copyScene, cam2);
  }
  mesh.material = copyMat; m.dispose(); b.dispose(); R.setRenderTarget(null);
  const p = new THREE.Mesh(new THREE.PlaneGeometry(S2, S2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: { value: a.texture }, s: { value: S2 } },
    vertexShader: 'uniform float s; varying vec2 vUv; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vUv = vec2(w.x / s + .5, .5 - w.z / s); gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: 'uniform sampler2D t; varying vec2 vUv; void main(){ float a = texture2D(t, vUv).a; gl_FragColor = vec4(.03, .035, .045, smoothstep(0., 1.05, a) * .5); }' }));
  p.rotation.x = -Math.PI / 2; p.position.y = -0.03; p.renderOrder = -1; p.updateMatrixWorld(); return p;
}
function aim(it, yaw, pitch, low = it.low.v) {
  it.below.constant = it.belowAt[low > 0.02 ? 1 : 0]; if (it.folk) it.folk.visible = low < 0.02; // nothing stands in front of the house
  const c = it.cam, rad = it.dist * Math.sin(FOV * Math.PI / 360) / 1.02; pose(c, it.h, lerp(2 * it.dist * Math.tan(FOV * Math.PI / 360), it.span, low), yaw, pitch, low, FLOOR[it.d.id]);
  c.near = Math.max(0.1, c.far_ - rad * 2.2); c.far = c.far_ + rad * 3; c.updateProjectionMatrix(); slide(c); c.updateMatrixWorld(); it.fill.position.copy(c.position);
}
function measure(it, obj, low = 1) { // how much of its square picture the building fills, all the way round
  const pts = [], v = new THREE.Vector3(); let w = 0, top = -1, foot = 1;
  obj.traverse(o => { if (!o.isMesh) return; const p = o.geometry.attributes.position, k = Math.max(1, Math.floor(p.count / 1500));
    for (let i = 0; i < p.count; i += k) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); if (v.y > Math.max(-0.05, low && it.belowAt[1] < 0 ? -it.belowAt[1] : -0.05)) pts.push(v.clone()); } });
  for (let a = 0; a < 16; a++) { aim(it, low ? it.face + (a / 15 - 0.5) * 0.7 : a / 16 * TAU, PITCH0, low); for (const p of pts) { v.copy(p).project(it.cam); w = Math.max(w, Math.abs(v.x)); top = Math.max(top, v.y); foot = Math.min(foot, v.y); } }
  return { w: +w.toFixed(3), top: +((top + 1) / 2).toFixed(3), foot: +((foot + 1) / 2).toFixed(3), h: +it.h.toFixed(1), span: +(low ? it.span : 2 * it.dist * Math.tan(FOV * Math.PI / 360)).toFixed(1) };
}
const life = $('#life'); // the switch for cars and people. It rests while there is no street
const seated = it => S.open === it.i && it.whole?.model === it.model; // open, and standing in its surroundings. The facade on its own stands on an empty floor
const alive = it => (S.part === 'model' && streets && !reduce && seated(it) ? it.go || 0 : 0); // the cars and the people around it move, in the model window only
function draw(it, yaw, pitch, size = it.rt.width) {
  if (it.rt.width !== size) it.rt.setSize(size, size);
  evening.value = S.part === 'model' ? 0.92 : 1; it.fill.intensity = S.part !== 'model' ? 0.22 : seated(it) ? 0.42 : 1.7; aim(it, yaw, pitch); // the facade on its own has no lit rooms behind it, so it gets more light
  const at = it.cut.v > 0.995 ? 1e6 : Math.max(0.15, it.cut.v * it.h); if (at !== it.clip.constant) { it.clip.constant = it.cutAt.value = at; it.late = true; }
  if (it.late && (it.cut.rest || !coarse && beat < 11 && performance.now() - (it.sunAt || 0) > 200)) { it.sun.shadow.needsUpdate = true; it.sunAt = performance.now(); it.late = false; } // the shadow is cut with the building: when the slider stops, and also now and then while it moves if the computer has time to spare
  it.pool.material.uniforms.size.value = size; it.pool.material.uniforms.on.value = S.part === 'model' && !seated(it) ? lerp(1, 0.5, clamp((pitch - 0.4) / 1.1, 0, 1)) : 0; it.shade.material.opacity = S.part === 'model' ? lerp(0.55, 0.32, clamp((pitch - 0.4) / 1.1, 0, 1)) : 0.72; // seen from above the shadow is lighter, so the plan stays the main thing
  it.seated = site.seat(it, yaw, pitch, seated(it), alive(it)); it.shade.visible = it.contact.visible = !it.seated; if (S.open === it.i && life.disabled === it.seated) life.disabled = !it.seated; it.redo = false; // in its surroundings the shadow falls on the real ground (site-context.js)
  const c = canvasOf(size); R.setRenderTarget(c); R.clear(); R.render(it.scene, it.cam);
  copyMat.uniforms.t.value = c.texture; R.setRenderTarget(it.rt); R.render(copyScene, cam2); R.setRenderTarget(null);
  it.mat.uniforms.size.value = size; it.drawn = [yaw, pitch, it.cut.v, it.low.v]; it.at = performance.now(); drew = repaint = true;
}

/* ================================================================== frame loop */
const near = (s, e) => Math.abs(s.v - s.to) < e && Math.abs(s.vel) < e * 12;
const moving = () => !!pos.held || !!rising || !near(pos, 0.004) || !near(focus, 0.01) || performance.now() - lastScroll < 140 || items.some(it => !near(it.os, 0.01) || !near(it.ox, 1) || !near(it.oy, 1));
let scrolled = false, lastScroll = -1e4, covered = false; // covered: text hides the buildings, so they rest
let last = 0, slow = 0, base = 50, pace = 0, calmAt = 0, retries = 0, autoAt = 0, drew = false, lively = true;
// first open, the row: the buildings rise from the ground, left to right, then the lamp comes on and the rack starts to slide.
// `eager` = nobody has used the page yet, so it does not wait for quiet, and a mouse that only happens to lie there does not stop it
let beat = 30, opening = 0, rising = 0, eager = !reduce, used = false;
for (const ev of ['pointerdown', 'wheel', 'keydown', 'touchmove']) addEventListener(ev, () => { eager = false; used = true; }, { capture: true, passive: true });
addEventListener('pointermove', e => { if (eager && (e.movementX || e.movementY) && e.target.closest?.('.hit, #blocks')) eager = false; }, { passive: true });
const RISE = 0.75, NEXT = 0.12; // seconds: for one building, and between two
function openRow(now) {
  const all = v => items.forEach((it, i) => { it.mat.uniforms.rise.value = v(i); });
  if (drag || S.open >= 0) { all(() => 1); ground.material.uniforms.built.value = 1; opening = rising = 0; focus.to = 1; return; } // the reader takes over
  if (rising < 2) { if (S.intro || !(items.every(it => it.ready) || now - opening > 4000)) return; rising = now; }
  const t = (now - rising) / 1000; repaint = true;
  all(i => { const k = clamp((t - i * NEXT) / RISE, 0, 1); return 1 - Math.pow(1 - k, 2.4); });
  ground.material.uniforms.built.value = clamp(t / 0.7, 0, 1);
  if (t >= RISE + NEXT * (N - 1)) { all(() => 1); opening = rising = 0; focus.to = 1; autoAt = now + 3200; }
}
const in3D = it => !!it.model && S.open === it.i && S.part === 'model';
function show3D(it, now_) { // the first screen shows the rendered pictures of the booklet, seen from the street. The model that turns takes over in the model window, seen from above
  const m = in3D(it), u = it.mat.uniforms; if (!m && !now_ && S.part === 'model' && it.live.v > 0.5 && it.alpha.v > 0.02) return; // on its way out it stays as it is
  it.low.to = m ? 0 : 1; it.live.to = m ? 1 : 0; if (now_ || !it.model || it.alpha.v < 0.35 || S.part !== 'model') { it.low.jump(it.low.to); it.live.jump(it.live.to); }
  if (it.pic && u.poster.value !== it.pic && (it.live.v > 0.999 || it.live.v < 0.001 && !it.live.to)) { u.poster.value = it.pic; repaint = true; }
}
function frame(now) {
  requestAnimationFrame(frame);
  const raw = now - last, dt = clamp(raw / 1000, 0.001, 0.05); last = now;
  if (scrolled) follow();
  beat += (Math.min(raw, 100) - beat) * 0.12; adapt(raw, now); drew = false;
  if (opening) openRow(now);
  const mv = moving(), orbit = !!(drag && drag.orbit);
  for (const it of items) { it.yaw.held = it.pitch.held = it.cut.held = it.low.held = mv && !orbit; show3D(it); } // first it travels, then it turns
  let awake = false; for (const s of springs) { if (s.v !== s.to || s.vel) awake = true; s.tick(dt); }

  // turn to the next project every few seconds, unless someone is using the page
  const idle = S.open < 0 && !covered && !S.paused && !S.intro && !opening && !drag && scrollY < T * 0.5 && !document.activeElement?.closest?.('.hit, .block') && (eager || S.hover < 0 && now - lastTouch > 6000 && !$('#blocks:hover'));
  if (!idle) autoAt = now + 2000; else if (now > autoAt) { pos.set(1.15, 1); pos.to = Math.round(pos.to) + 1; autoAt = now + 6000; onFront(); }

  const act = active(), stale = [];
  for (const it of items) {
    const t = target(it), lifted = it.hov.v, me = it.i === act;
    const someone = S.hover >= 0 && S.hover !== it.i && S.open < 0;
    it.hov.to = S.hover === it.i && !(S.open === it.i) ? 1 : 0;
    it.blur.to = lerp(t.blur, 0, it.hov.to); it.fog.to = Math.max(lerp(t.fog, Math.min(t.fog, 0.22), it.hov.to), S.intro ? 0.5 : someone ? 0.14 : 0); it.alpha.to = t.alpha * (it.ready ? 1 : 0);
    const s = t.s * Math.exp(it.os.v) * (1 + lifted * 0.035) * (it.i === S.open ? it.zoom.v : 1);
    const grow = (0.5 - it.ext.foot) * (s - t.s * Math.exp(it.os.v)); // hovering grows from the ground up
    it.cur = { x: t.x + it.ox.v, y: t.y + it.oy.v, s: t.s * Math.exp(it.os.v), z: t.z + it.oz.v };
    const at = it.i === S.open && it.zoom.v > 1 ? room(it) : null, x = it.cur.x + (at ? clamp(it.px.v, -at.x, at.x) * s : 0), y = it.cur.y - (it.i === S.open ? grow * 0.4 : grow) + (at ? clamp(it.py.v, -at.up, at.down) * s : 0);
    it.mesh.position.set(x, y, 0); it.mesh.scale.set(s, s, 1); it.mesh.renderOrder = Math.round((it.cur.z + 5) * 100) + it.i;
    const u = it.mat.uniforms; u.blur.value = it.blur.v / s; u.fog.value = it.fog.v; u.alpha.value = clamp(it.alpha.v, 0, 1); u.live.value = clamp(it.live.v, 0, 1); u.ends.value.set(it.ext.foot, it.ext.top); u.wet.value = it.low.v * clamp(earth.v, 0, 1); u.deep.value = (phone || low ? 26 : 46) / s;
    it.mesh.visible = it.alpha.v > 0.004;

    // the matching invisible button follows the building, so it can be hovered, clicked, tabbed to and read out
    const e = it.ext, bw = e.w * s * 0.92, bh = (e.top - e.foot) * s, bx = x - bw / 2, by = y + (0.5 - e.top) * s;
    const css = `transform:translate3d(${bx.toFixed(1)}px,${by.toFixed(1)}px,0);width:${Math.round(bw)}px;height:${Math.round(bh)}px;--dy:${Math.round(row().foot - by - bh)}px;z-index:${it.mesh.renderOrder};${it.alpha.v < 0.5 ? 'visibility:hidden' : ''}`;
    if (css !== it.css) it.b.style.cssText = it.css = css;

    // which way it faces: its best side. In the row it turns a little, in the model window all the way round
    it.go = me && !mv ? Math.min(1, (it.go || 0) + dt / 1.2) : 0;
    if (it.go && spinning && !orbit && !covered) {
      if (S.open >= 0 && S.part === 'model') it.spin += dt * 0.2 * it.go; // all the way round
    }
    if (it.model && !mv && it.back) usePart(it, it.whole);
    if (!me && !mv) for (const q of [it.yaw, it.pitch, it.cut, it.low]) if (q.v !== q.to) q.jump(q.to);
    const yaw = it.yawNow = it.face + it.spin + it.yaw.v, pitch = it.pitch.v;
    if (in3D(it) && !covered && !!it.seated !== !!seated(it)) draw(it, yaw, pitch); // it opens or closes: with or without its surroundings, at once
    if (it.model && it.mesh.visible && !mv && !covered && (in3D(it) || it.live.v > 0.002)) {
      const need = sizeFor(it, t), size = me ? need : Math.max(need, it.rt.width), q = it.drawn;
      const diff = q && size === it.rt.width ? Math.abs(q[0] - yaw) + Math.abs(q[1] - pitch) + Math.abs(q[2] - it.cut.v) * 3 + Math.abs(q[3] - it.low.v) * 2 + (it.late && it.cut.rest ? 9 : 0) + (it.redo || alive(it) ? 4 : 0) : 9;
      const asked = orbit || !it.yaw.rest || !it.pitch.rest || !it.cut.rest || !it.low.rest || diff > 8; // turned by hand or by the Story: every frame. By itself: less often
      if (me) { if (diff > 1e-4 && (asked || now - it.at > (pace ? 28 : 12))) draw(it, yaw, pitch, size); } else if (diff > 0.004) stale.push([diff, it, yaw, pitch, size]);
    }
  }
  if (stale.length && !drew) { const [, it, yaw, pitch, size] = stale.sort((p, q) => q[0] - p[0])[0]; draw(it, yaw, pitch, size); } // never more than one model in a frame
  earth.to = S.open < 0 ? 1 : 0; ground.visible = earth.v > 0.002;
  if (ground.visible) {
    const { at, foot, P } = row(), u = ground.material.uniforms;
    ground.position.set(W / 2, T / 2, 0); ground.scale.set(W, T, 1); u.size.value.set(W, T); u.mid.value = W / 2; u.floor_.value = foot; items.forEach((it, i) => u.halo.value[i].set(it.cur?.x ?? 0, 0, it.flat.w * (it.cur?.s ?? 1) / 2, (it.flat.top - it.flat.foot) * (it.cur?.s ?? 1)));
    u.rule.value = foot + (phone || low ? 14 : 26);
    u.turn.value = mod(turned(), N); u.pitch.value = P; at.forEach((a, i) => u.stops.value[i].set(a.x, clamp((2.5 - a.a) / 0.4, 0, 1))); u.px.value = R.getPixelRatio(); u.alpha.value = earth.v; u.lamp.value = focus.v;
  }
  site.pace = pace; if (!covered && site.step(dt, S.open >= 0 && !(items[S.open].model && !seated(items[S.open])) ? items[S.open] : null, W, S.part === 'model' ? MH : T, R.getPixelRatio(), S.part === 'model' ? 16 : HDR)) repaint = true;
  if (!covered && (awake || lively || repaint)) { R.render(screen, cam2); repaint = false; } lively = awake; // nothing changed: nothing to do
  document.body.classList.toggle('arrived', near(pos, 0.05) && !pos.held);
  layoutDom();
}
// a computer that is busy with something else: the front building turns by itself less often, or stands still. The picture stays sharp
function adapt(ms, now) {
  if (ms > 200 || document.hidden) return; base = Math.min(ms, base + (ms - base) * 0.002);
  if (pace === 2 && now - calmAt > 20000 && retries < 2) { pace = 1; retries++; }
  if (!drew) return;
  if (ms > Math.max(24, base * 2)) slow++; else slow = Math.max(0, slow - 0.25);
  if (slow > 10) { slow = 0; pace = Math.min(2, pace + 1); calmAt = now; }
}
let spinning = !reduce, streets = true; // streets: cars and people around the building, chosen with the switch

/* ================================================================== parts of the page that move with springs */
const put = (el, k, v) => { const c = el.was ||= {}; if (c[k] !== v) el.style[k] = c[k] = v; }; // touch the page only when something changed
function layoutDom() {
  if (lb.on) lb.img.style.transform = `translate3d(${lb.px.v.toFixed(1)}px,${lb.py.v.toFixed(1)}px,0) scale(${lb.z.v.toFixed(4)})`;
  for (const s of segs) if (!s.x.rest || !s.w.rest || s.dirty) { s.dirty = false; const st = s.thumb.style; if (s.vert) { st.transform = `translate3d(0,${s.x.v}px,0)`; st.height = s.w.v + 'px'; } else { st.transform = `translate3d(${s.x.v}px,0,0)`; st.width = s.w.v + 'px'; } }
}

/* ---------- sliding switches ---------- */
const segs = $$('.seg').map(el => {
  const thumb = document.createElement('i'); thumb.className = 'thumb'; el.prepend(thumb);
  return { el, thumb, vert: false, x: new Spring(0, 0.38, 0.82), w: new Spring(0, 0.38, 0.9), dirty: true };
});
function seg(el, value, jump) {
  if (!el || !segs.some(q => q.el === el)) return;
  const s = segs.find(q => q.el === el); let on = null;
  $$('button', el).forEach(b => { const y = b.dataset.v === value; b.setAttribute('aria-pressed', y); if (y) on = b; });
  const shown = s.thumb.style.opacity === '1'; s.vert = getComputedStyle(el).flexDirection === 'column'; s.thumb.style.opacity = on ? 1 : 0; if (!on) return;
  if (!s.dirtyOnce || !shown) { jump = true; s.dirtyOnce = true; }
  s.x.to = s.vert ? on.offsetTop : on.offsetLeft; s.w.to = s.vert ? on.offsetHeight : on.offsetWidth;
  s.thumb.style[s.vert ? 'width' : 'height'] = ''; if (jump) { s.x.jump(s.x.to); s.w.jump(s.w.to); } s.dirty = true;
}

/* ---------- swapping text in place ---------- */
function swap(out, into, dir = 1, dist = 22) { // it moves with the row: sliding to the next one pushes the text the same way
  if (out === into) return;
  for (const b of blocks) if (b !== out && b !== into) { b.getAnimations({ subtree: true }).forEach(a => a.cancel()); b.hidden = true; } // fast clicks never pile up
  if (out?.getAnimations().length) { out.getAnimations({ subtree: true }).forEach(a => a.cancel()); out.hidden = true; }
  const f = (n, o) => ({ transform: `translateX(${n}px)`, opacity: o });
  if (out && !out.hidden) {
    out.getAnimations({ subtree: true }).forEach(a => a.cancel());
    const an = play(out, f(0, 1), f(-dist * dir, 0), { duration: reduce ? 1 : 90, easing: 'ease-in' });
    an.onfinish = () => { out.hidden = true; an.cancel(); };
  }
  into.getAnimations({ subtree: true }).forEach(a => a.cancel()); into.hidden = false;
  $$(':scope > *', into).forEach(p => play(p, f(dist * dir, 0), f(0, 1), { duration: reduce ? 1 : 220, delay: reduce ? 0 : 70, fill: 'backwards' }));
}

/* ---------- the block under the row tells about the building in front ---------- */
let shown = -1; const blocks = $$('.block'), tabs = $$('#tabs button');
function onFront(dir = 1) {
  const i = active(); if (i === shown) return;
  const from = shown; shown = i;
  tabs.forEach((t, k) => { t.classList.toggle('on', k === i); t.setAttribute('aria-pressed', k === i); });
  for (const [d, small] of [[-1, '#prev'], [1, '#next']]) { // the small arrows in the bar, and the large ones beside the page on a computer
    const p = DATA[mod(i + d, N)], say = `${d < 0 ? 'Previous' : 'Next'} project: ${p.short}`, large = $(`.turn[data-turn="${d}"]`); $(small).setAttribute('aria-label', say); large.setAttribute('aria-label', say); $('b', large).textContent = `${p.id} ${p.short}`;
  }
  items.forEach(it => { const k = mod(it.i - i, N); it.b.classList.toggle('front', !k); it.b.classList.toggle('side', k === 1 || k === N - 1); it.b.classList.toggle('back', k > 1 && k < N - 1); });
  if (from < 0) blocks.forEach((b, k) => { b.hidden = k !== i; }); else swap(blocks[from], blocks[i], dir, 18);
}

/* ================================================================== the page */
const SECTIONS = ['process', 'about', 'contact'], page = $('#page'), tools = $('#tools');
let marks = null, chosen = -1; // chosen: the project whose information is on the page
const topOf = el => el.getBoundingClientRect().top + scrollY;
function showOnly(i) { chosen = i; document.body.classList.toggle('has', i >= 0); DATA.forEach((d, k) => $(`#p-${d.id}`).classList.toggle('shown', k === i)); }
function chart() { // note where everything is, once, so scrolling never has to ask the page
  marks = { end: document.documentElement.scrollHeight - innerHeight, read: T - HDR, model: 1e9, drawings: 0 };
  for (const s of SECTIONS) marks[s] = topOf($('#' + s));
  if (chosen >= 0) { const p = $(`#p-${DATA[chosen].id}`), w = $('.window', p), g = $('.dwg', p); marks.model = topOf(w); MH = w.offsetHeight; if (g) marks.drawings = topOf(g); if (S.part === 'model') place('model'); }
  scrolled = true;
}
function place(part) { // the 3D layer stands on the first screen or in the model window. It only moves while neither is in view
  const same = part === S.part; S.part = part; document.body.dataset.part = part; stage.style.height = (part === 'model' ? MH : T) + 'px'; stage.style.transform = part === 'model' ? `translateY(${Math.round(marks.model)}px)` : ''; if (same) return;
  for (const it of items) { for (const q of [it.ox, it.oy, it.os, it.oz]) q.jump(0); show3D(it, true); }
  const it = items[S.open]; if (it) { it.drawn = null; resetModel(it); for (const q of [it.yaw, it.pitch, it.cut, it.zoom, it.px, it.py]) q.jump(q.to); seg($('#views'), 'persp', true); seg($('#parts'), 'whole', true); }
  repaint = true;
}
function follow() {
  scrolled = false; if (!marks) return; const y = scrollY;
  if (S.open >= 0) { const m = y + H > marks.model - 60 && y > Math.min(T, marks.model - H); if (m !== (S.part === 'model')) place(m ? 'model' : 'overview'); }
  let sec = ''; for (const s of SECTIONS) if (marks[s] <= y + H * 0.4) sec = s; if (y > H && y >= marks.end - 4) sec = 'contact';
  if (sec !== S.sec) { S.sec = sec; refresh(); }
  document.body.classList.toggle('stuck', y >= marks.read - 1); $('.site-header').classList.toggle('is-solid', y > 30);
  if (Math.abs(y - lastY) > 4) { document.body.classList.toggle('downward', phone && y > lastY && y < marks.end - 40); lastY = y; }
  const from = S.part === 'model' ? marks.model : 0, hid = y > from + (S.part === 'model' ? MH : T) || y + H < from; // the 3D is out of view: rest
  if (covered && !hid) repaint = true; covered = hid;
}
let settle = 0, lastY = 0, glide = 0, spot = null; // spot: the line at the top of the screen, noted when scrolling stops
const lines = () => $$('.proj.shown :is(h2, h3, p, dl, .shot, .window), :is(#process, #about, #contact) :is(h2, h3, p, li, tr, dl)');
function mark() {
  const top = HDR + (S.open >= 0 ? BAR : 0) + 12; spot = null;
  for (const el of lines()) { const b = el.getBoundingClientRect(); if (b.height && b.bottom > top) { spot = { el, off: Math.max(b.top, top - 12), part: Math.max(0, top - 12 - b.top) / b.height }; return; } }
}
addEventListener('scroll', () => { scrolled = true; lastScroll = performance.now(); touched(); clearTimeout(settle); settle = setTimeout(() => { if (!lb.on) save(); }, 260); }, { passive: true });
for (const ev of ['wheel', 'touchstart', 'keydown']) addEventListener(ev, () => clearTimeout(glide), { passive: true }); // the reader takes over

let loadT = 0;
function setOpen(i, dir = 1) {
  const was = S.open, close = S.part === 'model'; if (close) place('overview'); document.body.classList.remove('nopart');
  relayout(() => { S.open = i; hover(-1); if (i >= 0) pos.to = nearest(i); }); onFront(dir);
  if (was >= 0) resetModel(items[was]); if (close && was >= 0 && i !== was) { items[was].alpha.jump(0); site.clear(); } // from the model window the old building and its streets are gone at once. They never stand there as a flat picture
  if (i >= 0) {
    $('.slot3d', $(`#p-${DATA[i].id}`)).append(tools); $('#parts').hidden = !DATA[i].part; seg($('#views'), 'persp', true); seg($('#parts'), 'whole', true);
    clearTimeout(loadT); loadT = setTimeout(() => { if (S.open === i) { load(items[i]); busy(); } }, 0);
  }
  refresh();
}

/* ---------- getting around: every place has its own link, without loading a page ---------- */
const here = () => S.sec || (S.open >= 0 ? DATA[S.open].slug : '');
const link = r => r ? '#' + r : location.pathname + location.search;
/* the exact place is kept with every step in the browser's history: the open project, the line at the top of the screen and where that line stood. Back, Forward and a reload return to it */
let home = null; // where the reader was when a project was opened
function save() {
  mark(); const st = { p: chosen >= 0 ? DATA[chosen].slug : '', r: here(), y: Math.round(scrollY), w: W, h: H };
  if (spot) Object.assign(st, { n: lines().indexOf(spot.el), d: topOf(spot.el) - scrollY, part: spot.part, off: spot.off });
  try { history.replaceState(st, '', link(st.r)); } catch { } // some browsers limit how often this may be done
  return st;
}
function restore(st) {
  const i = DATA.findIndex(d => d.slug === st.p); touched(); clearTimeout(glide); document.body.classList.remove('nav-open'); $('.nav-toggle').setAttribute('aria-expanded', false);
  if (i !== chosen) { if (i >= 0) { showOnly(i); setOpen(i, Math.sign(nearest(i) - Math.round(pos.to)) || 1); } else { setOpen(-1); showOnly(-1); } }
  chart(); const el = st.y > T * 0.3 ? lines()[st.n] : null, same = st.w === W && st.h === H;
  land(() => Math.round(clamp(!el ? st.y : same ? topOf(el) - st.d : topOf(el) + st.part * el.offsetHeight - Math.min(st.off, H * 0.55), 0, document.documentElement.scrollHeight - innerHeight)), true);
}
const far = () => !!home && home.y > T * 0.5; // the project was opened from further down the page, not from the row
function goHome() { if (!far()) return goTo(''); save(); history.pushState(home, '', link(home.r)); restore(home); }
let gliding = null, hold = 0;
const smooth = y => { cancelAnimationFrame(hold); gliding = y; scrollTo({ top: y, behavior: reduce ? 'instant' : 'smooth' }); };
function land(to, keep = false) { // go there at once. The place is held for a moment when a glide is still under way (some browsers carry on with it), or when returning to an exact place while the page is still settling
  const late = keep || gliding !== null && Math.abs(scrollY - gliding) > 2, end = performance.now() + 1200; gliding = null; cancelAnimationFrame(hold);
  const put = () => { const y = keep ? to() : to; if (Math.abs(scrollY - y) > 1) scrollTo({ top: y, behavior: 'instant' }); if (late && performance.now() < end) hold = requestAnimationFrame(put); };
  put(); follow();
}
for (const ev of ['pointerdown', 'wheel', 'touchstart', 'keydown']) addEventListener(ev, () => { cancelAnimationFrame(hold); gliding = null; }, { capture: true, passive: true }); // the reader's own scrolling always wins
function goTo(addr, { push = true, quick = false } = {}) {
  const [a, part] = addr.split('/'), i = DATA.findIndex(d => d.slug === a), was = chosen, y0 = scrollY, el = i < 0 && /^(process|about|contact|stage-\w+)$/.test(a) ? document.getElementById(a) : null;
  const dir = i >= 0 ? Math.sign(nearest(i) - Math.round(pos.to)) || 1 : 1, fresh = i >= 0 && i !== was;
  if (push) { const st = save(); if (fresh && was < 0) home = st; }
  touched(); clearTimeout(glide); document.body.classList.remove('nav-open'); $('.nav-toggle').setAttribute('aria-expanded', false);
  if (fresh) { showOnly(i); setOpen(i, dir); }
  else if (i < 0 && !el) { // the row
    if (was >= 0) { setOpen(-1); showOnly(-1); } if (a && !push) history.replaceState(null, '', location.pathname + location.search); // an old or mistyped address
  }
  chart();
  const y = Math.round(clamp(i >= 0 ? (part === 'model' ? marks.model - HDR - BAR - 20 : part === 'drawings' && marks.drawings ? marks.drawings - HDR - BAR + 40 : quick ? 0 : marks.read) : el ? topOf($('.brk .c-kicker', el) || el) - HDR - (a.startsWith('stage-') ? 16 : low ? 20 : 44) : 0, 0, marks.end));
  if (push && '#' + addr !== (location.hash || '#')) history.pushState(null, '', link(addr));
  const jump = () => land(y);
  if (quick) return jump();
  if (fresh && !part) {
    if (was < 0 && y0 < T) { follow(); return y0 > T * 0.2 ? smooth(0) : undefined; } // from the row: the others step aside and the building stands in its surroundings. The page stays here, with the information right below
    if (y0 > marks.read) jump(); else follow(); // from another project: the page stays where it is and the information changes in place
    play($(`#p-${DATA[i].id}`), { transform: `translateX(${24 * dir}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }, { duration: reduce ? 1 : 240, fill: 'none' }); return;
  }
  if (i < 0 && !el && was >= 0) return jump(); // back to the row at once; the other buildings step back in
  if (Math.abs(y - y0) < H * 1.5) return smooth(y);
  jump(); if (el) play($('.wrap', el) || el, { transform: 'translateY(16px)', opacity: 0 }, { transform: 'none', opacity: 1 }, { duration: reduce ? 1 : 240, fill: 'none' });
}
const fromAddress = quick => goTo(decodeURIComponent(location.hash.slice(1)), { push: false, quick });
const arrive = quick => { const st = history.state; if (st && st.y >= 0) restore(st); else fromAddress(quick); };
addEventListener('popstate', () => { closeShot(); arrive(); }); // an open photo closes, and the page stays where it was
addEventListener('pagehide', () => { if (!lb.on) save(); });
history.scrollRestoration = 'manual';

/* ================================================================== actions */
const explore = i => goTo(DATA[i].slug);
function chooseProject(i) { // a pick brings the building to the front, and the block tells about it. Picking the one in front opens it
  if (S.open >= 0) return; if (i === front()) return explore(i);
  turnTo(nearest(i));
  onFront(); refresh(); hover(-1); lastTouch = performance.now() + 15000; load(items[i]); // it stays there for a while
}
const step = d => { const i = mod(active() + d, N); if (S.open >= 0) explore(i); else chooseProject(i); }; // the next or previous project, in the row or while reading
const nearest = i => { const r = Math.round(pos.to), d = mod(i - r + Math.floor(N / 2), N) - Math.floor(N / 2); return r + d; };
function resetModel(it) {
  it.amp = it.d.amp ?? 0.5; it.cut.set(0.35, 1); it.yaw.set(0.7, 0.92); it.pitch.set(0.6, 0.95); wanted = ''; it.back = true; it.spin -= Math.round(it.spin / TAU) * TAU; if (S.part !== 'model' && Math.abs(it.spin) > 0.6) it.spin = 0; it.sway = null;
  closer(it, 1); it.cut.to = 1; it.pitch.to = PITCH0; it.yaw.to = Math.round(it.yaw.to / TAU) * TAU; $('#cut').value = 100; setSpin(true);
}
const zoomed = it => S.open >= 0 && S.part === 'model' && it.zoom.to > 1.02;
let hand = 'move'; // what a drag does while zoomed in: 'move' the view or 'turn' the building. At 100 % it always turns
function markHand() { const it = items[S.open], on = !!it && zoomed(it), B = document.body; if (on !== B.classList.contains('zoomed')) { B.classList.toggle('zoomed', on); $('#hand').inert = !on; if (on) { hand = 'move'; seg($('#hand'), hand, true); } } B.classList.toggle('moves', on && hand === 'move'); }
function closer(it, z) { // z: 1 = the whole building
  it.zoom.to = z; $('#near').value = Math.round(z * 100); if (z <= 1.02) it.px.to = it.py.to = 0; else { const at = room(it, z); it.px.to = clamp(it.px.to, -at.x, at.x); it.py.to = clamp(it.py.to, -at.up, at.down); } markHand();
}
function moveTo(it, x, y) { const at = room(it, it.zoom.to); it.px.jump(clamp(x, -at.x, at.x)); it.py.jump(clamp(y, -at.up, at.down)); repaint = true; } // under the finger, with a firm stop at the edge
function setSpin(on) { spinning = on && !reduce; $('#spin').setAttribute('aria-pressed', spinning); }

function refresh() {
  const B = document.body, open = S.open >= 0;
  B.dataset.part = S.part; B.classList.toggle('open', open); B.classList.toggle('elsewhere', !!S.sec);
  items.forEach(it => { it.b.classList.toggle('cur', it.i === S.open); it.b.setAttribute('aria-label', `${it.d.id} ${it.d.short}`); });
  onFront(); $$('#nav a[href^="#"]').forEach(x => x.classList.toggle('on', x.getAttribute('href') === '#' + (S.sec || 'work')));
  $('#play').setAttribute('aria-label', S.paused ? 'Play: go through the projects by itself' : 'Pause: stay on this project'); $('#play').classList.toggle('paused', S.paused);
  $('.left .back').lastChild.data = far() ? 'Back' : 'All projects';
  const name = S.sec ? S.sec[0].toUpperCase() + S.sec.slice(1) : open ? DATA[S.open].short : ''; document.title = (name ? name + ' | ' : '') + B.dataset.title;
}

/* ================================================================== input */
let drag = null; const stage = $('#stage'), touches = new Map();
stage.addEventListener('pointerdown', e => {
  if (e.button || e.target.closest('#hand')) return; touched(); touches.set(e.pointerId, e);
  if (touches.size === 2 && S.open >= 0) { const [a, b] = [...touches.values()], it = items[S.open]; drag = { pinch: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), z: it.zoom.to, mx: (a.clientX + b.clientX) / 2, my: (a.clientY + b.clientY) / 2, px: it.px.v, py: it.py.v, moved: true }; return; }
  const open = S.open >= 0, it = open ? items[S.open] : null;
  const pan = !!it && hand === 'move' && zoomed(it);
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, lx: e.clientX, t: performance.now(), v: 0, p: pos.v, moved: false, pan, px: it && it.px.v, py: it && it.py.v, orbit: !!it && !pan, it, yaw: it && it.yaw.v, pitch: it && it.pitch.v, row: !open };
});
addEventListener('pointermove', e => {
  if (touches.has(e.pointerId)) touches.set(e.pointerId, e);
  if (!drag) return;
  if (drag.pinch) { // two fingers: closer and further, and the view moves along with them
    const [a, b] = [...touches.values()], it = items[S.open]; if (!b || !it) return; closer(it, clamp(drag.z * Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) / drag.pinch, 0.7, 2.6));
    if (zoomed(it)) { const s = it.mesh.scale.x; moveTo(it, drag.px + ((a.clientX + b.clientX) / 2 - drag.mx) / s, drag.py + ((a.clientY + b.clientY) / 2 - drag.my) / s); } return;
  }
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (!drag.moved && Math.hypot(dx, dy) < 6) return;
  if (!drag.moved) { drag.moved = true; pos.set(0.62, 1); stage.classList.add('dragging'); hover(-1); }
  touched();
  const now = performance.now(), per = Math.max(rack().P, W * (phone ? 0.36 : 0)); // in the row the buildings stay under the finger
  if (drag.row) {
    drag.v = lerp(drag.v, -(e.clientX - drag.lx) / per / Math.max(0.004, (now - drag.t) / 1000), 0.4); drag.lx = e.clientX; drag.t = now;
    pos.held = true; pos.v = drag.p - dx / per; const r = Math.round(pos.v); if (r !== Math.round(pos.to)) { const d = Math.sign(r - pos.to); pos.to = r; onFront(d); if (coarse) navigator.vibrate?.(6); }
  } else if (drag.pan) { const it = drag.it, s = it.mesh.scale.x; if (spinning) setSpin(false); moveTo(it, drag.px + dx / s, drag.py + dy / s); // looking at one spot: it stops turning by itself
  } else if (drag.orbit) { drag.it.yaw.to = drag.yaw - dx * 0.008; drag.it.pitch.to = clamp(drag.pitch + dy * 0.006, 0.02, 1.5); drag.it.yaw.set(0.18, 1); drag.it.pitch.set(0.18, 1); markView(''); }
});
const drop = e => {
  touches.delete(e.pointerId); if (!drag) return; const d = drag; if (d.pinch && touches.size) return; drag = null; stage.classList.remove('dragging');
  if (d.row && d.moved) { pos.held = false; const v = performance.now() - d.t > 80 ? 0 : clamp(d.v, -9, 9); const n = Math.round(pos.v), r = clamp(Math.round(pos.v + v * 0.15), n - 1, n + 1), dir = Math.sign(r - pos.to), left = r - pos.v; pos.to = r;
    pos.vel = v * left > 0 ? Math.sign(v) * Math.min(Math.abs(v), pos.w * Math.abs(left)) : 0; // a flick goes one place further and never past it
    if (dir) onFront(dir); refresh(); }
  if (d.it) { d.it.yaw.set(0.7, 0.92); d.it.pitch.set(0.6, 0.95); }
  if (d.moved) { swallow = performance.now(); }
};
let swallow = 0; addEventListener('pointerup', drop); addEventListener('pointercancel', drop);
function under(e) { // the building at this point. Where two overlap, the one whose middle is nearest
  const top = stage.getBoundingClientRect().top; let best = -1, near = 1;
  for (const it of items) {
    if (!it.cur || it.alpha.v < 0.5) continue; const { x, y, s } = it.cur, m = it.ext, dx = Math.abs(e.clientX - x) / (m.w * s * 0.5), py = (y - (e.clientY - top)) / s + 0.5;
    if (py > m.foot - 0.02 && py < m.top + 0.02 && dx < near) { near = dx; best = it.i; }
  }
  return best;
}
const hover = i => { if (i === S.hover) return; S.hover = i; items.forEach(it => it.b.classList.toggle('hov', it.i === i)); };
stage.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && !drag && (!eager || e.movementX || e.movementY)) hover(e.target.closest('.hit') ? under(e) : -1); });
stage.addEventListener('pointerleave', () => hover(-1));
stage.addEventListener('click', e => {
  if (performance.now() - swallow < 60) return; const b = e.target.closest('.hit'); if (!b) return;
  const i = e.detail ? under(e) : items.findIndex(it => it.b === b); if (i >= 0 && i !== S.open) chooseProject(i); // detail 0: chosen with the keyboard
});
items.forEach(it => {
  it.b.addEventListener('focus', () => { if (it.b.matches(':focus-visible')) { hover(it.i); if (S.open < 0) turnTo(nearest(it.i)); } });
  it.b.addEventListener('blur', () => { if (S.hover === it.i) hover(-1); });
});
function turnTo(p) { touched(); pos.set(0.72, 1); const dir = Math.sign(p - pos.to); if (!dir) return; pos.to = p; onFront(dir); refresh(); }
let wheelT = 0;
stage.addEventListener('wheel', e => { // up and down scrolls the page. Sideways goes through the projects
  if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) || S.open >= 0) return;
  e.preventDefault(); touched(); pos.held = true; pos.v += clamp(e.deltaX, -160, 160) * 0.0038; const r = Math.round(pos.v); if (r !== pos.to) { const dir = Math.sign(r - pos.to); pos.to = r; onFront(dir); }
  clearTimeout(wheelT); wheelT = setTimeout(() => { pos.held = false; pos.to = Math.round(pos.v); refresh(); }, 110);
}, { passive: false });
addEventListener('keydown', e => {
  if (e.target.matches?.('input')) return;
  if (e.key === 'Escape') { if (lb.on) hideShot(); else if (S.open >= 0) goHome(); return; }
  const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!d) return; if (lb.on) return stepShot(d);
  if (!S.sec) { e.preventDefault(); step(d); }
});

/* ---------- buttons ---------- */
document.addEventListener('click', e => {
  const b = e.target.closest('button, a'); if (!b) return;
  const to = b.getAttribute('href');
  if (b.classList.contains('nav-toggle')) { const on = document.body.classList.toggle('nav-open'); b.setAttribute('aria-expanded', on); }
  else if (b.dataset.close) goHome();
  else if (b.id === 'prev' || b.id === 'next') step(b.id === 'next' ? 1 : -1);
  else if (b.dataset.turn) step(+b.dataset.turn);
  else if (b.closest('#tabs')) { const i = tabs.indexOf(b); if (S.open < 0) chooseProject(i); else explore(i); }
  else if (b.classList.contains('skip')) { e.preventDefault(); $('#main').focus(); }
  else if (to && to[0] === '#') { e.preventDefault(); goTo(['#top', '#work', '#'].includes(to) ? '' : to.slice(1)); }
  else if (b.id === 'play') { S.paused = !S.paused; refresh(); }
  else if (b.classList.contains('shot')) openShot(shotsOf(b).indexOf(b), b);
  else if (b.closest('#views')) { const it = items[S.open], v = b.dataset.v, k = Math.round((it.yaw.to + it.spin) / TAU) * TAU; setSpin(false);
    const y = { persp: 0, top: -it.face, front: -it.face, side: Math.PI / 2 - it.face }[v]; it.yaw.to = k + y - it.spin; it.pitch.to = { persp: PITCH0, top: 1.5, front: 0.06, side: 0.06 }[v]; closer(it, 1); markView(v); }
  else if (b.closest('#hand')) { hand = b.dataset.v; seg($('#hand'), hand); markHand(); }
  else if (b.closest('#parts')) showPart(b.dataset.v === 'facade' ? 'facade' : '');
  else if (b.id === 'spin') { setSpin(!spinning); if (spinning) markView(''); }
  else if (b.id === 'life') { streets = site.busyStreets = !streets; b.setAttribute('aria-pressed', streets); const it = items[S.open]; if (it) it.redo = true; }
  else if (b.dataset.copy) (navigator.clipboard ? navigator.clipboard.writeText(b.dataset.copy) : Promise.reject()).then(() => { const t = b.textContent; b.textContent = 'Copied'; setTimeout(() => { b.textContent = t; }, 1500); }, () => { location.href = 'mailto:' + b.dataset.copy; });
});
{ // on a phone, a swipe over the text turns to the next or previous project too
  let t0 = null; const area = $('#blocks');
  area.addEventListener('touchstart', e => { t0 = e.touches.length === 1 ? e.touches[0] : null; }, { passive: true });
  area.addEventListener('touchend', e => { const t = e.changedTouches[0], dx = t0 ? t.clientX - t0.clientX : 0, dy = t0 ? t.clientY - t0.clientY : 0; t0 = null; if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.8) step(dx < 0 ? 1 : -1); }, { passive: true });
}
const markView = v => seg($('#views'), v);
$('#cut').addEventListener('input', e => { items[S.open].cut.set(0.35, 1); items[S.open].cut.to = e.target.value / 100; });
$('#near').addEventListener('input', e => { closer(items[S.open], e.target.value / 100); });

/* ---------- drawings: on a computer the one being read about fills the building's place ---------- */
const shotsOf = b => $$('.shot', b.closest('.proj'));

/* ---------- a drawing full size: it grows out of its place and returns to it. Click or pinch to zoom, swipe for the next ---------- */
const lb = { el: $('#shot'), frame: $('#shot .frame'), img: $('#shot img'), cap: $('#shot p'), on: false, from: null, k: 0, all: [], z: new Spring(1, 0.42, 0.95), px: new Spring(0, 0.42, 0.95), py: new Spring(0, 0.42, 0.95) };
const inset = r => { const w = lb.frame.offsetWidth, h = lb.frame.offsetHeight, k = Math.min(r.width / w, r.height / h) || 0.1; return `translate(${r.left + r.width / 2 - (lb.x0 + w / 2)}px,${r.top + r.height / 2 - (lb.y0 + h / 2)}px) scale(${k})`; };
const atRest = () => { lb.frame.getAnimations().forEach(a => a.cancel()); const r = lb.frame.getBoundingClientRect(); lb.x0 = r.left; lb.y0 = r.top; };
function zoomTo(z, x = 0, y = 0) { const mx = (z - 1) * lb.frame.offsetWidth / 2, my = (z - 1) * lb.frame.offsetHeight / 2; lb.z.to = z; lb.px.to = clamp(x, -mx, mx); lb.py.to = clamp(y, -my, my); lb.el.classList.toggle('zoomed', z > 1.02); }
async function fillShot(k, from) {
  const all = lb.all, b = all[k], im = $('img', b); if (lb.from) lb.from.style.visibility = ''; lb.k = k;
  lb.from = from || im; lb.from.style.visibility = 'hidden'; const now = im.currentSrc || im.src, big = now.includes('%20phone.jpg') && $('source', b)?.dataset.big; lb.img.src = now; lb.img.alt = im.alt; lb.cap.textContent = b.dataset.cap;
  $('#shot .n').textContent = all.length > 1 ? `${k + 1} / ${all.length}` : ''; $$('#shot .step').forEach(x => { x.hidden = all.length < 2; }); try { await lb.img.decode(); } catch { } const fit = i => { lb.img.style.setProperty('--r', (i.naturalWidth / i.naturalHeight || 1.6).toFixed(4)); lb.img.style.setProperty('--w', b.classList.contains('small') ? Math.round(i.naturalWidth / Math.min(devicePixelRatio, 2)) + 'px' : '1500px'); }; fit(lb.img); // a small photo never opens larger than its own pixels
  if (big) { const l = new Image(); l.src = big; l.decode().then(() => { if (lb.on && lb.k === k && lb.from === (from || im)) lb.img.src = l.src; }, () => { }); } // phones: the large picture takes over as soon as it is ready, at the same size
}
const behind = on => { $$('header, #page').forEach(x => { x.inert = on; }); document.documentElement.classList.toggle('held', on); };
async function openShot(k, b) {
  lb.all = shotsOf(b); if (!lb.all[k] || lb.on) return; lb.back = b; history.pushState({ ...save(), shot: 1 }, '', location.href); // its own step, so Back closes the photo
  lb.el.hidden = false; lb.on = true; lb.px.jump(0); lb.py.jump(0); lb.z.jump(1); lb.el.classList.remove('zoomed'); behind(true);
  await fillShot(k); if (!lb.on) return;
  atRest(); lb.el.classList.add('on'); play(lb.frame, { transform: inset(lb.from.getBoundingClientRect()) }, { transform: 'none' }); $('.x', lb.el).focus({ preventScroll: true });
}
async function stepShot(d) {
  const n = lb.all.length, f = lb.frame; if (n < 2) return; zoomTo(1);
  await play(f, { transform: 'none', opacity: 1 }, { transform: `translateX(${-90 * d}px)`, opacity: 0 }, { duration: reduce ? 1 : 170, easing: 'ease-in' }).finished.catch(() => { }); if (!lb.on) return;
  lb.px.jump(0); await fillShot(mod(lb.k + d, n)); if (!lb.on) return;
  atRest(); play(f, { transform: `translateX(${90 * d}px)`, opacity: 0 }, { transform: 'none', opacity: 1 });
}
const hideShot = () => { closeShot(); if (history.state?.shot) history.back(); }; // closed by hand: its step goes too
function closeShot() {
  if (!lb.on) return; const now = getComputedStyle(lb.frame).transform, im = lb.from, zoomed = lb.img.style.transform; lb.on = false; lb.el.classList.remove('on', 'zoomed'); behind(false);
  lb.frame.getAnimations().forEach(a => a.cancel()); lb.img.style.transform = ''; if (lb.z.v > 1.02) play(lb.img, { transform: zoomed }, { transform: 'none' }, { duration: reduce ? 1 : 420, fill: 'none' });
  const done = () => { if (lb.on) return; if (im) im.style.visibility = ''; lb.el.hidden = true; lb.from = null; };
  if (!im || lb.x0 === undefined) return done();
  const a = play(lb.frame, { transform: now }, { transform: inset(im.getBoundingClientRect()) }, { duration: reduce ? 1 : 480 }); a.onfinish = () => { done(); a.cancel(); };
  lb.back?.focus({ preventScroll: true });
}
const lp = new Map(); let ld = null;
lb.el.addEventListener('pointerdown', e => {
  if (e.target.closest('button')) return; lp.set(e.pointerId, e); lb.el.setPointerCapture(e.pointerId); const [a, b] = [...lp.values()];
  ld = { x: a.clientX, y: a.clientY, px: lb.px.to, py: lb.py.to, z: lb.z.to, img: e.target === lb.img, moved: !!b, gap: b && Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) };
});
lb.el.addEventListener('pointermove', e => {
  if (!ld || !lp.has(e.pointerId)) return; lp.set(e.pointerId, e); const [a, b] = [...lp.values()];
  if (b && ld.gap) { const z = clamp(ld.z * Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) / ld.gap, 1, 5); zoomTo(z, ld.px * z / ld.z, ld.py * z / ld.z); return; }
  const dx = a.clientX - ld.x, dy = a.clientY - ld.y; if (!ld.moved && Math.hypot(dx, dy) < 7) return; ld.moved = true; if (ld.gap) return;
  if (ld.z > 1.02) { zoomTo(ld.z, ld.px + dx, ld.py + dy); lb.px.v = lb.px.to; lb.py.v = lb.py.to; } else { lb.px.v = lb.px.to = ld.dx = dx; }
});
const lbUp = e => {
  lp.delete(e.pointerId); if (!ld || lp.size) return; const d = ld; ld = null;
  if (d.moved) { if (Math.abs(d.dx || 0) > 60 && lb.all.length > 1) stepShot(d.dx < 0 ? 1 : -1); else if (lb.z.to < 1.02) zoomTo(1); return; }
  if (e.type === 'pointercancel') return; if (!d.img) return hideShot(); if (lb.z.to > 1.02) return zoomTo(1);
  const r = lb.frame.getBoundingClientRect(), z = phone ? 3 : 2; zoomTo(z, -(d.x - r.left - r.width / 2) * (z - 1), -(d.y - r.top - r.height / 2) * (z - 1));
};
lb.el.addEventListener('pointerup', lbUp); lb.el.addEventListener('pointercancel', lbUp);
lb.el.addEventListener('wheel', e => { e.preventDefault(); const z = clamp(lb.z.to * Math.exp(-e.deltaY * 0.0015), 1, 5), k = z / lb.z.to; zoomTo(z, lb.px.to * k, lb.py.to * k); }, { passive: false });
$('#shot .x').addEventListener('click', hideShot); $$('#shot .step').forEach(b => b.addEventListener('click', () => stepShot(+b.dataset.d)));

/* ---------- opening line: said once, then out of the way ---------- */
function intro() {
  let seen = reduce || location.hash.length > 1; try { seen ||= sessionStorage.seen; sessionStorage.seen = 1; } catch { }
  if (seen) return; S.intro = true; document.body.classList.add('intro');
  const end = () => { if (!S.intro) return; S.intro = false; document.body.classList.remove('intro'); touched(); };
  setTimeout(end, 1900); for (const ev of ['pointerdown', 'keydown', 'wheel', 'scroll']) addEventListener(ev, end, { once: true, capture: true, passive: true });
}

/* ---------- clocks ---------- */
const hm = tz => new Intl.DateTimeFormat('en-AU', { hour: 'numeric', minute: '2-digit', timeZone: tz }).format(new Date());
const tick = () => $$('[data-tz]').forEach(c => { c.textContent = hm(c.dataset.tz === 'local' ? undefined : c.dataset.tz); }); tick(); setInterval(tick, 20000);

/* ================================================================== start */
const probe = $('#probe');
function resize() {
  phone = innerWidth < 760; document.body.classList.toggle('phone', phone); W = probe.clientWidth; H = probe.clientHeight; document.documentElement.style.setProperty('--H', H + 'px'); // this height stays the same when a phone hides its address bar
  if (R) { R.setPixelRatio(sharpness()); R.setSize(W, H, false); const n = R.getPixelRatio(); canvas.style.width = canvas.width / n + 'px'; canvas.style.height = canvas.height / n + 'px'; repaint = true; cam2.right = W; cam2.bottom = H; cam2.updateProjectionMatrix(); }
  const B = document.body.classList, was = B.contains('open'); B.remove('open'); // measured as on the first screen, where the block is at its fullest
  HDR = $('.site-header').offsetHeight; BAR = $('#bar').offsetHeight; low = H < 500 && W > H; tall = !phone && H > W; // low: a phone held sideways, tall: a tablet held upright
  const need = $('#blocks').offsetHeight + BAR; B.toggle('open', was);
  T = Math.round(Math.max(Math.min(H - need, tall ? W * 0.82 : 1e5), H * (phone ? 0.42 : 0.48), low ? H * 0.74 : 0)); document.documentElement.style.setProperty('--top', T + 'px'); B.toggle('low', low); if (S.part !== 'model') stage.style.height = T + 'px';
  { const w = $('#bar .wrap'), edge = w.getBoundingClientRect().left + parseFloat(getComputedStyle(w).paddingLeft); document.documentElement.style.setProperty('--edge', Math.floor(edge) + 'px'); B.toggle('wide-edge', edge >= 150); } // the empty margin, where the large arrows stand
}
let size0 = '';
addEventListener('resize', () => {
  const w = probe.clientWidth, h = probe.clientHeight, s = w + 'x' + h; if (s === size0) return;
  if (matchMedia('(pointer: coarse)').matches && w === W && Math.abs(h - H) < H * 0.28) return; // an address bar coming and going is not a new screen size: nothing moves
  size0 = s; const read = scrollY > T * 0.6 ? spot : null; resize(); segs.forEach(q => { q.dirtyOnce = false; }); refresh(); chart();
  if (read && read.el.getClientRects().length) { scrollTo({ top: Math.round(topOf(read.el) + read.part * read.el.offsetHeight - Math.min(read.off, H * 0.55)), behavior: 'instant' }); follow(); } // a turned phone or a new window size: the same line stays in view
});

try {
  initGL();
  resize(); size0 = W + 'x' + H; pos.jump(Math.max(0, DATA.findIndex(d => d.id === document.body.dataset.first))); refresh(); arrive(true);
  if (!reduce && S.open < 0 && !S.sec) { focus.jump(0); opening = performance.now(); rising = 1; ground.material.uniforms.built.value = 0; for (const it of items) it.mat.uniforms.rise.value = 0; }
  for (const it of items) { const t = target(it); it.cur = { ...t }; if (!rising) { it.oy.v = 30; it.os.v = -0.08; } } // opening: the buildings settle into place
  window.__d = { row, site, copyScene, copyMat, cam2, S, items, pos, springs, draw, measure, load, goTo, get marks() { return marks; }, get covered() { return covered; }, get R() { return R; }, get pace() { return pace; }, moving, sizeFor, frame, place, get T() { return T; }, YAW0, PITCH0 }; // for checking in the console
  requestAnimationFrame(t => { last = t; frame(t); }); document.body.classList.add('ready');
  new ResizeObserver(chart).observe(page);
  document.fonts.ready.then(() => { segs.forEach(s => { s.dirtyOnce = false; }); resize(); refresh(); chart(); if ((location.hash.length > 1 || history.state?.y > 0) && performance.now() < 5000 && !used) arrive(true); });
  intro();
  (async () => { // the front building first, then the rest. Phones load a model only when its project is opened
    if (coarse && navigator.connection?.saveData) return; await load(items[active()]); await still(); await site.warm(items[active()], still); if (!coarse && !navigator.connection?.saveData) for (const it of items) await load(it);
  })();
} catch (err) { console.warn('3D is not available, showing the simple list', err); document.body.classList.add('no-gl', 'ready'); blocks.forEach(b => { b.hidden = false; }); chart(); }
