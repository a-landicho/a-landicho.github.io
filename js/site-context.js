// The surroundings of a building once its project is open, as in the booklet pictures: plain white card neighbours without windows, a planted garden around the building,
// trees in beds, lawns between the blocks, and streets with markings, lights, cars and people. A grey-violet dusk, so the building with its warm windows leads.
// Everything here is invented. The street plan and the heights come from a fixed random seed, so no real site or neighbour can be recognised.
//
// How it works: one picture as wide as the screen, drawn with the same camera as the building in front of it, so both turn together. It is only drawn again when
// something moves. Blocks between the reader and the building sink into the ground, so the building is always in full view.
// The building stands in it, not on top of it: its own shadow falls on the streets and neighbours (cast), and whatever is really nearer to the reader than the building
// is cut out of the building's picture (holes), so the ground hides its foundation and a neighbour in front stays in front.
// Cars and people: they are at true size. Cars drive in loops around the block, on the right, so they never meet at a crossing. People keep to the pavements. They only move
// in the model window (go in seat), and stand still for readers who prefer no movement.
// The light: when a project opens, a ring of lamp light runs outward from the building. The blocks rise, and the street lamps come on as it passes.
import * as THREE from './vendor/three.module.min.js';
import { movingFigure } from './scale-figures.js?v=2';
import { pose, slide, FLOOR } from './camera.js?v=2';
import { sitePlan } from './site-plan.js?v=3';

// metres. half: half the size of the building with its base. front: how far its front lies before the middle. lift: the height of the pavement in the building's own model, so its foundation is below the ground. block: the usual size of a city block.
// top: how high the usual neighbours get, tall: the few towers, towers: from how far away (in widths of the building's picture). green: how many blocks are parks. tree, floor, lamp: usual height of a tree, of a storey, and the distance of the street lights. drive: how fast the cars go, in metres a second
const CITY = { block: [58, 92], tall: [40, 64], towers: 0.95, top: 30, green: 0.2, floor: 3.4, tree: 8, lamp: 26, drive: 7.5 };
const SITES = {
  '01': { ...CITY, seed: 11, lift: -0.04, half: [22, 34] },
  '02': { ...CITY, seed: 24, lift: -0.04, half: [47, 37], block: [64, 100], tall: [24, 34], towers: 1.3, top: 19, green: 0.26, tree: 8.5 },
  '03': { ...CITY, seed: 35, lift: FLOOR['03'], half: [37, 27], block: [54, 84], tall: [30, 44], towers: 1.15, top: 24, green: 0.26, tree: 9 },
  '04': { ...CITY, seed: 47, lift: 0.4, half: [70, 32], block: [66, 112], tall: [58, 104], towers: 0.85, top: 40, tree: 10.5, lamp: 32 },
  '05': { ...CITY, seed: 58, lift: FLOOR['05'], half: [7.6, 8], block: [10.5, 14], top: 6, green: 0.1, floor: 2.9, tree: 3.1, small: 0.5, calm: 1, lamp: 22, drive: 4.2 },
};
const KERB = 0.0028; // how far the streets lie below the plots, in widths of the building's picture
const REACH = 2.3; // how far the streets go, in widths of the building's picture

const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/* ---------- shapes, all one metre in size and standing on the ground ---------- */
function boxShape() { const g = new THREE.BoxGeometry(1, 1, 1); g.translate(0, 0.5, 0); return g; }
function roofShape() { // a pitched roof, the ridge along x
  const p = [[-0.5, 0, 0.5], [0.5, 0, 0.5], [0.5, 1, 0], [-0.5, 1, 0], [0.5, 0, -0.5], [-0.5, 0, -0.5]], f = [[0, 1, 2], [0, 2, 3], [4, 5, 3], [4, 3, 2], [1, 4, 2], [5, 0, 3]], g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(f.flat().flatMap(i => p[i]), 3)); g.computeVertexNormals(); return g;
}
function areaShape(parts) { // flat pieces: { pts } = an outline, { a, b } = a strip between two lines
  const p = [], put = (q, y) => p.push(q[0], y, q[1]), face = (a, b, c, y) => { const up = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]) > 0; put(a, y); put(up ? b : c, y); put(up ? c : b, y); };
  for (const { pts, a, b, y } of parts) if (pts) { const V = pts.map(q => new THREE.Vector2(...q)); for (const t of THREE.ShapeUtils.triangulateShape(THREE.ShapeUtils.isClockWise(V) ? V.reverse() : V, [])) face(...t.map(i => [V[i].x, V[i].y]), y); } else for (let i = 1; i < a.length; i++) { face(a[i - 1], b[i - 1], a[i], y); face(b[i - 1], b[i], a[i], y); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(p.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); return g;
}
function merge(list) { const g = new THREE.BufferGeometry(); for (const n of ['position', 'normal']) g.setAttribute(n, new THREE.Float32BufferAttribute(list.flatMap(q => [...(q.index ? q.toNonIndexed() : q).attributes[n].array]), 3)); return g; }
function treeShape(kind, fine = 2) { // a full crown of several rounded parts on a trunk. kind: 0 round, 1 wide, 2 slim
  const P = [[[0, 0.62, 0, 0.36], [0.2, 0.54, 0.08, 0.27], [-0.19, 0.57, 0.12, 0.26], [0.03, 0.52, -0.21, 0.28], [-0.05, 0.79, 0.02, 0.24], [0.14, 0.74, -0.1, 0.2]], [[0, 0.66, 0, 0.31], [0.27, 0.6, 0.05, 0.24], [-0.27, 0.62, 0.05, 0.25], [0.05, 0.6, 0.26, 0.23], [-0.02, 0.61, -0.27, 0.24], [0.1, 0.76, 0.04, 0.22]], [[0, 0.42, 0, 0.38], [0.1, 0.56, 0.08, 0.34], [-0.1, 0.62, -0.06, 0.33], [0, 0.76, 0.02, 0.27], [0, 0.89, 0, 0.17]]][kind], hi = kind === 1 ? 0.8 : 0.95, all = [];
  P.forEach(([x, y, z, q], n) => { const g = new THREE.IcosahedronGeometry(q, fine), a = g.attributes.position; for (let i = 0; i < a.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(a, i), k = 1 + 0.13 * Math.sin(v.x * 31 + n) * Math.sin(v.y * 27 + n * 2) * Math.sin(v.z * 29); a.setXYZ(i, v.x * k, v.y * k * (kind === 2 ? 0.62 : hi * 0.62), v.z * k); } g.translate(x, y, z); all.push(g); });
  const t = new THREE.CylinderGeometry(0.014, 0.024, 0.5, 5); t.translate(0, 0.25, 0); all.push(t); return merge(all);
}
function shrubShape(fine = 1) { const g = new THREE.IcosahedronGeometry(0.5, fine), a = g.attributes.position; for (let i = 0; i < a.count; i++) { const x = a.getX(i), y = a.getY(i), z = a.getZ(i), k = 1 + 0.18 * Math.sin(x * 17) * Math.sin(z * 19 + 1) * Math.cos(y * 13); a.setXYZ(i, x * k, y * k + 0.42, z * k); } g.computeVertexNormals(); return g; }
function postShape() { // a street light: a post with an arm. Its head is the part that shines
  const a = new THREE.CylinderGeometry(0.05, 0.09, 7, 5); a.translate(0, 3.5, 0); const b = new THREE.BoxGeometry(1.7, 0.07, 0.07); b.translate(0.8, 6.98, 0); const c = new THREE.BoxGeometry(0.7, 0.1, 0.24); c.translate(1.5, 7.1, 0); return merge([a, b, c]);
}

/* ---------- the look ---------- */
const HEAD = `varying vec3 vAt, vIn, vBig, vFace; varying vec2 vOwn;
  uniform float span, ring, warm, wide, live; uniform vec2 toward;
  float rnd(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
  float seen(vec3 w){ // clear near the building, then it dissolves: with distance behind it, and towards the sides of the screen
    float back = -dot(w.xz, toward) / span, side = abs(dot(w.xz, vec2(toward.y, -toward.x))) / span;
    return exp(-pow(max(0., back - .1) / 1.12, 2.)) * (1. - smoothstep(wide * .62, wide * 1.12, side)) * (1. - smoothstep(1.9, 2.25, length(w.xz) / span)); }
  float lamp_(float d){ return .30 + .70 * exp(-d * d / .62); } // the light is a little stronger around the building
  float fine(vec2 q){ q = fract(q * vec2(.1031, .1130)); q += dot(q, q.yx + 33.33); return fract((q.x + q.y) * q.x); }
  float soft(vec2 q){ vec2 i = floor(q), f = fract(q); f = f * f * (3. - 2. * f); return mix(mix(fine(i), fine(i + vec2(1., 0.)), f.x), mix(fine(i + vec2(0., 1.)), fine(i + vec2(1.)), f.x), f.y); }
  vec3 ringLight(float d){ float e = (d - ring) / .13; return vec3(1., .66, .36) * exp(-e * e) * warm; }
  vec3 screenColour(vec3 l){ l = clamp(l, 0., 1.); return mix(l * 12.92, 1.055 * pow(l, vec3(1. / 2.4)) - .055, step(.0031308, l)); }`;
const CAST = `uniform sampler2D castMap, foot; uniform mat4 castAt; uniform float castOn, footWide;
  float castShade(vec3 w){ // the building's own shadow, taken from the shadow picture of its model. A few samples, so its edge is soft
    vec4 q = castAt * vec4(w, 1.); vec3 p = q.xyz / q.w; if (castOn < .5 || min(min(p.x, p.y), min(1. - p.x, 1. - p.y)) < 0. || p.z > 1.) return 1.;
    float s = 0.; for (int i = 0; i < 12; i++) { float r = sqrt((float(i) + .5) / 12.), a = float(i) * 2.39996; s += step(p.z, unpackRGBAToDepth(textureLod(castMap, p.xy + vec2(cos(a), sin(a)) * r * .003, 0.))); }
    return s / 12.; }
  float footShade(vec3 w){ return castOn < .5 ? 1. : 1. - .62 * smoothstep(0., .9, textureLod(foot, vec2(w.x, -w.z) / footWide + .5, 0.).a); } // darker where the building meets the ground`;
const TINT = { box: 0xe6e5e4, roof: 0xdedddd, tree: 0x56694a, pad: 0x85868e, lawn: 0x4c5c3c, bed: 0x5d6a44, mark: 0xb9b9bd, post: 0x4d5056, stone: 0xb4afaa, water: 0x2b3440, road: 0x3f4148, floor: 0x3f4148, mover: 0xffffff };
function look(uniforms, kind) { // plain white card in the dusk. kind: box, roof, tree, pad (paving), lawn, bed, mark (on the road), post (street light), floor (the streets), mover
  const m = new THREE.MeshLambertMaterial({ color: TINT[kind], vertexColors: kind === 'mover', blending: THREE.NoBlending, side: THREE.FrontSide });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, uniforms); const many = kind !== 'floor';
    sh.vertexShader = sh.vertexShader.replace('void main() {', `varying vec3 vAt, vIn, vBig, vFace; varying vec2 vOwn; ${many ? 'attribute vec4 own;' : ''} ${kind === 'mover' ? 'attribute vec3 part; uniform float walk; varying float vGlow;' : ''}\nvoid main() {`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvIn = position; vFace = normal; ${kind === 'mover' ? 'vGlow = part.z; { float a = part.x * sin(walk * 6. + own.w) * own.z, c = cos(a), n = sin(a); vec2 q = vec2(position.y - part.y, position.z); if (part.y > 0.) transformed.yz = vec2(part.y + q.x * c - q.y * n, q.x * n + q.y * c); }' : ''} ${many ? 'vAt = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).xyz; vOwn = own.xy; vBig = vec3(length(instanceMatrix[0].xyz), own.z, length(instanceMatrix[2].xyz));' : 'vAt = (modelMatrix * vec4(position, 1.)).xyz; vOwn = vec2(1., -1.); vBig = vec3(1.);'}`);
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', HEAD + '\n' + CAST + (kind === 'mover' ? '\nvarying float vGlow;' : '') + '\nvoid main() {').replace('#include <opaque_fragment>', `
      float d = length(vAt.xz) / span, see = seen(vAt) * live, near_ = lamp_(d), on = smoothstep(0., .12, ring - d);
      vec3 c = (reflectedLight.directDiffuse * near_ * castShade(vAt) + reflectedLight.indirectDiffuse) * vOwn.x${['floor', 'road', 'pad', 'stone', 'water', 'lawn', 'bed', 'mark'].includes(kind) ? ' * footShade(vAt)' : ''}; float px = max(length(dFdx(vAt)), length(dFdy(vAt)));
      ${kind === 'box' ? `
      if (abs(vFace.y) < .5) {
        c *= .70 + .30 * smoothstep(0., 9., vAt.y); // darker towards the street
        vec2 e = abs(vFace.x) > .5 ? vec2((.5 - abs(vIn.z)) * vBig.z, min(vIn.y, 1. - vIn.y) * vBig.y) : vec2((.5 - abs(vIn.x)) * vBig.x, min(vIn.y, 1. - vIn.y) * vBig.y);
        c *= 1. - .16 * (1. - smoothstep(.2, 1.1, min(e.x, e.y) / px)); // a thin, quiet outline
      } else { vec2 e = (.5 - abs(vIn.xz)) * vBig.xz; c *= 1. - .16 * (1. - smoothstep(.2, 1.1, min(e.x, e.y) / px)); }` : ''}
      ${kind === 'tree' ? 'float leaf = soft(vIn.xz * vBig.xz * 2.3 + vIn.y * vBig.y * 1.7 + vOwn.y * 90.) * .6 + soft(vIn.xy * vBig.xy * 5.1 + vIn.z * 9.) * .4; c *= mix(1., .45 + 1.1 * leaf, 1. - smoothstep(.15, .7, px)) * (.55 + .6 * smoothstep(.25, .85, vIn.y)); c = mix(c, c.ggg * vec3(1.05, 1., .82), .25 * fract(vOwn.y * 7.));' : ''}
      ${kind === 'lawn' ? 'c *= mix(1., .72 + .56 * soft(vAt.xz * .35) * soft(vAt.xz * 1.9 + 7.) * 1.7, 1. - smoothstep(.5, 2.5, px));' : ''}
      ${kind === 'bed' ? 'float g_ = soft(vAt.xz * 1.6), h_ = soft(vAt.xz * 3.7 + 11.); c *= mix(1., .45 + 1.1 * g_ * (.5 + h_), 1. - smoothstep(.3, 1.4, px)); c = mix(c, c.ggg * vec3(1.5, 1.15, .8), .55 * smoothstep(.62, .8, h_) * (1. - smoothstep(.2, .9, px))); // low planting, with a few flowers' : ''}
      ${kind === 'pad' || kind === 'stone' ? 'vec2 j_ = abs(fract(vAt.xz / 2.4) - .5) * 2.4; c *= 1. - .13 * (1. - smoothstep(.0, 1., (1.2 - max(j_.x, j_.y)) / px)) * (1. - smoothstep(.12, .5, px)); c *= .93 + .14 * soft(vAt.xz * .22); // paving with joints' : ''}
      ${kind === 'water' ? 'c = mix(c, vec3(.070, .080, .108), .72) * (.94 + .12 * soft(vAt.xz * vec2(.10, .32))); // still water: the evening sky in it' : ''}
      ${kind === 'floor' || kind === 'road' ? 'c *= .86 + .28 * soft(vAt.xz * .11);' : ''}
      ${kind === 'post' ? 'c = mix(c, vec3(1., .80, .52) * 1.1 * smoothstep(0., .1, ring - d), step(7.04, vIn.y));' : ''}
      ${kind === 'mover' ? 'c += vGlow > 0. ? vec3(1., .84, .58) * vGlow * 1.3 : vec3(.85, .06, .02) * -vGlow;' : ''}
      c = mix(c, vec3(.050, .050, .064), .55 * smoothstep(.35, 1.7, d)); // evening air
      c += ringLight(d) * ${['floor', 'road', 'pad', 'stone', 'water', 'lawn', 'bed'].includes(kind) ? '.085' : '.065'} * (.35 + .65 * max(0., vFace.y));
      gl_FragColor = vec4(screenColour(c) * see, see);`).replace('#include <tonemapping_fragment>', '').replace('#include <colorspace_fragment>', '');
  };
  m.customProgramCacheKey = () => 'site-' + kind; return m;
}

export class SiteContext {
  constructor(R, quad, { small = false, still = false } = {}) { // small: a phone or tablet. still: the reader prefers no movement
    this.R = R; this.small = small; this.still = still; this.shown = -1; this.alpha = 0; this.k = 0; this.key = ''; this.made = new Map(); this.busyStreets = true; // busyStreets: with cars and people
    this.mesh = new THREE.Mesh(quad, new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, premultipliedAlpha: true,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      uniforms: { t: { value: null }, alpha: { value: 0 }, size: { value: new THREE.Vector2(1, 1) }, at: { value: new THREE.Vector4(0, 0, 1, 0) }, on: { value: 0 }, head: { value: 68 } },
      vertexShader: 'uniform vec2 size; varying vec2 p, uv_; void main(){ uv_ = vec2(position.x + .5, .5 - position.y); p = (position.xy + .5) * size; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `uniform sampler2D t; uniform float alpha, on, head; uniform vec2 size; uniform vec4 at; varying vec2 p, uv_; // at: the middle of the building, its size in pixels, and where its foot stands
        void main(){
          vec4 c = texture2D(t, uv_) * smoothstep(head * .55, head * 1.7, p.y) * (1. - smoothstep(size.y - 30., size.y - 1., p.y));
          float up = clamp((at.w - p.y) / at.w, 0., 1.), x = (p.x - at.x) / at.z;
          vec2 q = vec2(x / .62, (p.y - (at.w - at.z * .34)) / at.z / .46); float glow = exp(-dot(q, q) * 1.5) * .085; // evening air behind the building, so its outline stands out
          float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5;
          vec3 air = max(vec3(0.), vec3(.70, .67, .80) * glow * 1.15 * on + n / 255.); float a = max(air.r, air.b) * .8;
          gl_FragColor = vec4(c.rgb + air * (1. - c.a * .55), c.a + a * (1. - c.a)) * alpha;
        }` }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = -1; this.mesh.visible = false;
    this.cam = new THREE.PerspectiveCamera(20, 1, 1, 10);
    this.rt = new THREE.WebGLRenderTarget(4, 4, { samples: 4, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); this.mesh.material.uniforms.t.value = this.rt.texture;
  }
  make(it) {
    if (this.made.has(it.i)) return this.made.get(it.i);
    const cfg = SITES[it.d.id], { h, span } = it.ext; if (!cfg || !span) return null;
    const u = { span: { value: span }, ring: { value: 0 }, warm: { value: 1 }, wide: { value: 1 }, live: { value: 1 }, toward: { value: new THREE.Vector2(0, 1) },
      castMap: { value: null }, foot: { value: null }, castAt: { value: new THREE.Matrix4() }, castOn: { value: 0 }, footWide: { value: 1 }, walk: { value: 0 } };
    const s = { time: 0, kerb: KERB * span, u, h, span, dist: span / 2 / Math.tan(Math.PI / 18), scene: new THREE.Scene(), place: new THREE.Group(), holes: new THREE.Group(), sets: [] }, list = sitePlan(it.d.id, cfg, span, REACH, KERB);
    const hole = new THREE.ShaderMaterial({ blending: THREE.NoBlending, side: THREE.DoubleSide, vertexShader: 'void main(){ mat4 m = modelMatrix;\n#ifdef USE_INSTANCING\nm = m * instanceMatrix;\n#endif\ngl_Position = projectionMatrix * viewMatrix * m * vec4(position, 1.); }', fragmentShader: 'void main(){ gl_FragColor = vec4(0.); }' });
    s.place.position.y = s.holes.position.y = cfg.lift; s.scene.add(s.place);
    const shapes = { box: boxShape, roof: roofShape, pad: boxShape, lawn: boxShape, bed: boxShape, stone: boxShape, water: boxShape, mark: boxShape, shrub: shrubShape }, FLAT = ['pad', 'lawn', 'bed', 'stone', 'water', 'mark'];
    const away = o => Math.hypot(o.x, o.z) / span, small = this.small; list.shrub = list.shrub.filter((o, i) => away(o) < (small ? 0.62 : 0.9) && (!small || i % 2)); // small plants only where they can be seen
    for (const [kind, sort, far] of [['pad'], ['lawn'], ['bed'], ['stone'], ['water'], ['mark'], ['box'], ['roof'], ['shrub'], ...[0, 1, 2].flatMap(k => [['tree', k, 0], ['tree', k, 1]])]) { // trees far away have a simpler shape
      const all = sort === undefined ? list[kind] : list.tree.filter(o => o.kind === sort && +(away(o) * span > (small ? 60 : 75)) === far), n = all.length; if (!n) continue;
      const g = sort === undefined ? shapes[kind](kind === 'shrub' && small ? 0 : undefined) : treeShape(sort, (small ? 1 : 2) - far), own = new Float32Array(n * 4), mesh = new THREE.InstancedMesh(g, look(u, kind === 'shrub' ? 'tree' : kind), n); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.castShadow = !FLAT.includes(kind) && kind !== 'shrub' && !far;
      all.forEach((o, i) => { own.set([o.tone, o.seed, o.h, 0], i * 4); o.away = Math.hypot((o.hull || o).x, (o.hull || o).z) / span; o.sin = Math.sin(o.turn); o.cos = Math.cos(o.turn); });
      g.setAttribute('own', new THREE.InstancedBufferAttribute(own, 4)); s.place.add(mesh); s.sets.push({ kind, all, mesh, flat: FLAT.includes(kind) });
      if (!far && kind !== 'mark') { const cut = new THREE.InstancedMesh(g, hole, n); cut.instanceMatrix = mesh.instanceMatrix; cut.frustumCulled = false; s.holes.add(cut); }
    }
    for (const [kind, parts] of Object.entries(list.area)) { // paths, water and beds with a free outline: one flat piece for each kind
      const g = areaShape(parts), mesh = new THREE.InstancedMesh(g, look(u, kind === 'line' ? 'mark' : kind), 1); mesh.setMatrixAt(0, new THREE.Matrix4()); g.setAttribute('own', new THREE.InstancedBufferAttribute(new Float32Array([1, 0.5, 1, 0]), 4)); mesh.frustumCulled = false; mesh.receiveShadow = true; s.place.add(mesh);
      if (kind !== 'line') { const cut = new THREE.InstancedMesh(g, hole, 1); cut.instanceMatrix = mesh.instanceMatrix; cut.frustumCulled = false; s.holes.add(cut); }
    }
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(span * REACH * 2.4, span * REACH * 2.4), look(u, 'floor')); floor.rotation.x = -Math.PI / 2; floor.position.y = -KERB * span; floor.receiveShadow = true; floor.renderOrder = -1; s.place.add(floor);
    { const cut = new THREE.Mesh(floor.geometry, hole); cut.rotation.copy(floor.rotation); cut.position.copy(floor.position); s.holes.add(cut); }
    { // the street lights themselves
      const near = list.lamp.filter(o => Math.hypot(o.x, o.z) < span * (this.small ? 0.9 : 1.5)), n = near.length, g = postShape(), own = new Float32Array(n * 4), mesh = new THREE.InstancedMesh(g, look(u, 'post'), n), k = cfg.calm ? 0.72 : 1, m = new THREE.Matrix4(), q = new THREE.Matrix4();
      near.forEach((o, i) => { own.set([1, -1, 1, 0], i * 4); mesh.setMatrixAt(i, m.makeRotationY(o.way || 0).premultiply(q.makeScale(k, k, k)).setPosition(o.x, -s.kerb * 0.5, o.z)); }); s.posts = { near, mesh, k }; g.setAttribute('own', new THREE.InstancedBufferAttribute(own, 4)); mesh.frustumCulled = false; s.place.add(mesh);
      const cut = new THREE.InstancedMesh(g, hole, n); cut.instanceMatrix = mesh.instanceMatrix; cut.frustumCulled = false; s.holes.add(cut);
    }
    { // street lamps and the small lamps in the garden: a soft pool of light on the ground under each
      list.lamp.push(...list.glim.map(o => ({ ...o, small: 1 }))); const n = list.lamp.length, r = cfg.lamp * 0.3, g = new THREE.PlaneGeometry(1, 1); g.rotateX(-Math.PI / 2);
      const mat = new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
        vertexShader: 'varying vec3 vAt; varying vec2 q; varying float d0; void main(){ q = position.xz * 2.; vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.); vAt = w.xyz; d0 = length(instanceMatrix[3].xz); gl_Position = projectionMatrix * viewMatrix * w; }',
        fragmentShader: HEAD.replace('varying vec3 vAt, vIn, vBig, vFace; varying vec2 vOwn;', 'varying vec3 vAt; varying vec2 q; varying float d0;') + ' void main(){ float r = dot(q, q), g = exp(-r * 4.) * .17 + exp(-r * 40.) * .10; gl_FragColor = vec4(vec3(1., .72, .42) * g * (1. - smoothstep(.7, 1., r)) * smoothstep(0., .08, ring - d0 / span) * seen(vAt) * live, 0.); }' });
      const mesh = new THREE.InstancedMesh(g, mat, n), m = new THREE.Matrix4(); mesh.frustumCulled = false; mesh.renderOrder = 5;
      list.lamp.forEach((o, i) => mesh.setMatrixAt(i, m.makeScale(r * (o.small ? 0.8 : 2), 1, r * (o.small ? 0.8 : 2)).setPosition(o.x, 0.0024 * span, o.z))); s.place.add(mesh);
    }
    { // cars and people, and under each a soft shadow and the light of its lamps
      const all = [];
      for (const kind of ['car', 'person']) {
        let set = list[kind]; if (this.small) set = set.filter((o, i) => !o.near || i % 2); const n = set.length; if (!n) continue;
        const g = movingFigure(kind), own = new Float32Array(n * 4), mesh = new THREE.InstancedMesh(g, look(u, 'mover'), n), c = new THREE.Color(); mesh.frustumCulled = false; mesh.receiveShadow = true;
        set.forEach((o, i) => { own.set([1, -1, o.still ? 0 : 1, o.phase], i * 4); mesh.setColorAt(i, c.set(o.paint)); }); g.setAttribute('own', new THREE.InstancedBufferAttribute(own, 4)); s.place.add(mesh);
        const h = new THREE.InstancedMesh(g, hole, n); h.instanceMatrix = mesh.instanceMatrix; h.frustumCulled = false; s.holes.add(h); all.push({ kind, set, mesh, cut: h });
      }
      const n = all.reduce((k, a) => k + a.set.length, 0), g = new THREE.PlaneGeometry(1, 1); g.rotateX(-Math.PI / 2);
      const kinds = new Float32Array(n); let i = 0; for (const a of all) for (const _ of a.set) kinds[i++] = a.kind === 'car' ? 1 : 0; g.setAttribute('kind', new THREE.InstancedBufferAttribute(kinds, 1));
      const mat = new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
        vertexShader: 'attribute float kind; varying vec3 vAt; varying vec2 q; varying float car; void main(){ car = kind; q = position.xz * mix(vec2(1.5), vec2(26., 9.), kind) + vec2(kind * 6., 0.); vec4 w = modelMatrix * instanceMatrix * vec4(q.x, 0., q.y, 1.); vAt = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
        fragmentShader: HEAD.replace('varying vec3 vAt, vIn, vBig, vFace; varying vec2 vOwn;', 'varying vec3 vAt; varying vec2 q; varying float car;') + ` void main(){ float a; vec3 c = vec3(0.);
          if (car < .5) a = .5 * exp(-dot(q, q) * 9.);
          else { vec2 e = max(abs(q) - vec2(1.9, .55), 0.); a = .62 * exp(-dot(e, e) * 3.);
            float f = q.x - 2.2, w = .75 + f * .2, y = (abs(q.y) - .3) / w, b = q.x + 2.2; // the light ahead spreads and fades, and there is a red one behind
            c = vec3(1., .78, .5) * .3 * smoothstep(0., 1.2, f) * exp(-f / 5.5) * exp(-y * y) * smoothstep(16.8, 11., f) + vec3(.8, .05, .02) * .16 * smoothstep(0., -.4, b) * exp(b * 1.1) * exp(-q.y * q.y * 1.1); }
          float see = seen(vAt) * live; gl_FragColor = vec4(c * see, a); }` });
      const under = new THREE.InstancedMesh(g, mat, n); under.frustumCulled = false; under.renderOrder = 6; s.place.add(under); s.moving = { all, under, roads: list.roads };
    }
    // the same lamp as the building's own: high on the left, seen from its best side
    const cs = Math.cos(it.face), sn = Math.sin(it.face), rad = span * 1.25, sun = new THREE.DirectionalLight(0xefece9, 1.0);
    sun.position.set(-0.6 * cs + 0.5 * sn, 1.15, 0.6 * sn + 0.5 * cs).normalize().multiplyScalar(rad * 2.4); sun.castShadow = true; sun.shadow.mapSize.set(this.small ? 1024 : 2048, this.small ? 1024 : 2048); sun.shadow.radius = 5; sun.shadow.bias = -0.0006; sun.shadow.normalBias = span * 0.002; sun.shadow.autoUpdate = false;
    Object.assign(sun.shadow.camera, { left: -rad, right: rad, top: rad, bottom: -rad, near: rad * 0.2, far: rad * 5 }); sun.shadow.camera.updateProjectionMatrix(); s.scene.add(sun, sun.target, new THREE.HemisphereLight(0xcdd1de, 0x626066, 0.8));
    s.sun = sun; s.half = cfg.half; this.made.set(it.i, s); return s;
  }
  stand(s, ring, yaw, pitch = 0.28) { // how high everything stands right now: rising as the ring passes, and flat between the reader and the building (not needed when looking down on it)
    const cx = Math.sin(yaw), cz = Math.cos(yaw), m = this.m ||= new THREE.Matrix4(), e = m.elements, [hx, hz] = s.half, front = Math.abs(cx) * hx + Math.abs(cz) * hz, wide = Math.abs(cz) * hx + Math.abs(cx) * hz, tan = Math.tan(Math.min(1.4, Math.max(0.03, pitch)));
    const free = (o, h, w, d) => { // 1 = it stands. Before the building only what stays below the line of sight to its foot, so nothing covers it. Low things may stand at its sides
      const f = o.x * cx + o.z * cz; if (f <= 0) return 1; const deep = (Math.abs(cx) * w + Math.abs(cz) * d) / 2, side = Math.abs(o.x * cz - o.z * cx) - (Math.abs(cz) * w + Math.abs(cx) * d) / 2 - wide, before = Math.max(0.3, f - deep - front * 0.8);
      const see = 1 - smooth(0.62, 0.95, h / (before * tan)), beside = smooth(-wide * 0.02, wide * 0.22, side) * (1 - smooth(s.h * 0.2 + 3, s.h * 0.34 + 8, h + Math.max(0, f - front) * 0.16)), k = Math.max(see, beside), t = smooth(front * 0.15, front * 0.7, f); return 1 - t + t * k; };
    const behind = o => o.x * cx + o.z * cz > 0 && Math.abs(o.x * cz - o.z * cx) < wide; // from the street the building's picture stands before these small plants: they would only peep out under it
    for (const { kind, all, mesh, flat } of s.sets) {
      if (flat && s.laid) continue;
      all.forEach((o, i) => {
        let k = 1; if (!flat) { const t = Math.min(1, Math.max(0, (ring - o.away) / 0.3)); k = (1 - Math.pow(1 - t, 2.4)) * (o.low ? 1 : (o.hull ? free(o.hull, o.hull.h, o.hull.w, o.hull.d) : free(o, o.y + o.h, o.w, o.d))); if (kind === 'shrub' && pitch < 0.02 && behind(o)) k = 0; }
        const own = flat ? 1 : smooth(0.06, 0.4, k), w = o.w * own, d = o.d * own, // the last bit shrinks away, so no flat plates are left behind
          h = Math.max(0.0001, o.h * k);
        e[0] = w * o.cos; e[1] = 0; e[2] = -w * o.sin; e[3] = 0; e[4] = 0; e[5] = h; e[6] = 0; e[7] = 0; e[8] = d * o.sin; e[9] = 0; e[10] = d * o.cos; e[11] = 0; e[12] = o.x; e[13] = o.y * k; e[14] = o.z; e[15] = 1; mesh.setMatrixAt(i, m);
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
    if (s.posts) { const { near, mesh, k } = s.posts, q = this.q ||= new THREE.Matrix4(); // no street light stands in front of the building
      near.forEach((o, i) => { const t = Math.max(0.0001, k * free(o, 7 * k, 1, 1)); mesh.setMatrixAt(i, m.makeRotationY(o.way || 0).premultiply(q.makeScale(t, t, t)).setPosition(o.x, -s.kerb * 0.5, o.z)); }); mesh.instanceMatrix.needsUpdate = true; }
    s.laid = true; s.count = (s.count || 0) + 1; if (ring < REACH || !s.busy || s.count % 3 === 0) s.sun.shadow.needsUpdate = true; // while it turns by itself every third step is enough
  }
  walk(s, ring, yaw = 0, street = false) { // put the cars and the people where they are now. street: seen from the street nobody stands before the building, and no car half behind it
    const cx = Math.sin(yaw), cz = Math.cos(yaw), edge = Math.abs(cz) * s.half[0] + Math.abs(cx) * s.half[1], id = [s.time.toFixed(3), Math.min(ring, REACH).toFixed(3), this.busyStreets, street && yaw.toFixed(3)].join(); if (!s.moving || s.walked === id) return; s.walked = id; s.u.walk.value = s.time;
    for (const x of [...s.moving.all.flatMap(a => [a.mesh, a.cut]), s.moving.under]) x.visible = this.busyStreets; if (!this.busyStreets) return;
    const { all, under, roads } = s.moving, o = this.o ||= {}, m = this.m ||= new THREE.Matrix4(), e = m.elements, on = (v, l) => { let k = 0; for (const [a, b] of l) k = Math.max(k, smooth(a - 0.25, a + 0.25, v) * (1 - smooth(b - 0.25, b + 0.25, v))); return k; }; let n = 0;
    for (const { kind, set, mesh } of all) {
      set.forEach((p, i) => {
        p.way.at(p.s + p.dir * p.v * s.time, o); const dx = o.dx * p.dir, dz = o.dz * p.dir, k = Math.max(0.0001, smooth(0, 0.22, ring - Math.hypot(o.x, o.z) / s.span) * (street && (kind === 'car' || o.x * cx + o.z * cz > 0) ? smooth(edge + 3, edge + 5, Math.abs(o.x * cz - o.z * cx)) : 1)), y = p.down ? -s.kerb : p.flat ? 0 : -s.kerb * Math.max(on(o.x, roads.x), on(o.z, roads.z));
        const fx = kind === 'car' ? dx : -dz, fz = kind === 'car' ? dz : dx; // a car looks along its x, a person along its z
        e[0] = fx * k; e[1] = 0; e[2] = fz * k; e[3] = 0; e[4] = 0; e[5] = k; e[6] = 0; e[7] = 0; e[8] = -fz * k; e[9] = 0; e[10] = fx * k; e[11] = 0; e[12] = o.x; e[13] = y; e[14] = o.z; e[15] = 1; mesh.setMatrixAt(i, m);
        e[13] = y + 0.0004 * s.span; under.setMatrixAt(n++, m);
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
    under.instanceMatrix.needsUpdate = true;
  }
  // called right before the building's own picture is drawn. on: it stands in its surroundings. Off: on the first row, and when only a part of the building is shown.
  // go: how fast time passes for the cars and the people, 0 = they stand still. They move in step with the building's picture, so what drives past in front of it is cut out in the right place
  seat(it, yaw, pitch, on, go = 0) {
    const s = on ? this.make(it) : this.made.get(it.i); if (!s) return false;
    if (on) { if (s.holes.parent !== it.scene) it.scene.add(s.holes); const now = performance.now(), ring = this.shown === it.i ? this.ring() : 0; s.busy = go > 0; if (go > 0 && !this.still) s.time += Math.min(0.1, (now - (s.at || now)) / 1000) * go; s.at = now; this.settle(s, ring, yaw, pitch * (1 - it.low.v), it.low.v); }
    s.holes.visible = on; return on;
  }
  ring() { return (1 - Math.pow(1 - Math.max(0, this.k), 1.5)) * (REACH + 0.5); }
  settle(s, ring, yaw, pitch, low = 0) { const stood = [ring.toFixed(4), yaw.toFixed(4), pitch.toFixed(3)].join(); if (s.stood !== stood) { s.stood = stood; this.stand(s, ring, yaw, pitch); } this.walk(s, ring, yaw, low > 0.5); }
  // called for every frame. it: the open building (or null). Gives back true when the screen has to be drawn again
  step(dt, it, W, T, ratio, head) {
    const want = it ? it.i : -1, was = this.alpha;
    if (want !== this.shown) { // the old place goes dark first
      this.alpha = this.still ? 0 : Math.max(0, this.alpha - dt / 0.12);
      if (this.alpha <= 0) { this.shown = want; this.k = this.still ? 1 : -0.12; this.key = ''; } // a short wait, so the building is nearly in its place before the light runs out
    } else if (it) { this.alpha = this.still ? 1 : Math.min(1, this.alpha + dt / 0.22); this.k = Math.min(1, this.k + dt / 1.05); }
    this.mesh.visible = this.alpha > 0 && this.shown >= 0; if (!this.mesh.visible) return was > 0;
    const v = this.mesh.material.uniforms; v.alpha.value = this.alpha; let again = was !== this.alpha;
    if (it && it.i === this.shown) again = this.draw(it, W, T, ratio, head) || again;
    return again;
  }
  draw(it, W, T, ratio, head) {
    const s = this.make(it); if (!s) { this.mesh.visible = false; return false; }
    const x = it.mesh.position.x, y = it.mesh.position.y, size = it.mesh.scale.x, [yaw, pitch, , low = 0] = it.drawn || [it.face, 0.28, 1, 1] /* before the 3D model has arrived its picture shows the street view */, k = Math.max(0, this.k), ring = this.ring(), sun = it.model && it.sun?.shadow, cast = sun && sun.map ? sun.map.texture : null;
    const most = (this.small ? (s.busy ? 1.2e6 : 1.7e6) : 5e6) * (s.busy ? [1, 0.5, 0.3][this.pace || 0] : 1) /* a slow computer: a little softer while things move */, pr = Math.min(ratio, 2, Math.sqrt(most / (W * T))), w = Math.round(W * pr), h = Math.round(T * pr);
    const key = [x.toFixed(1), y.toFixed(1), size.toFixed(1), yaw.toFixed(4), pitch.toFixed(4), low.toFixed(4), ring.toFixed(4), s.time.toFixed(3), this.busyStreets, w, h, cast ? cast.id : 0].join(); if (key === this.key) return false; this.key = key;
    if (this.rt.width !== w || this.rt.height !== h) this.rt.setSize(w, h);
    this.settle(s, ring, yaw, pitch * (1 - low), low); const near = Math.min(ring, 1.6); if (s.near !== near) { s.near = near; it.redo = true; } // the blocks around the building are still rising: its picture needs new cut-outs
    const c = this.cam, u = s.u, d = pose(c, s.h, it.high.span + ((it.flat.span || it.high.span) - it.high.span) * low, yaw, pitch, low, FLOOR[it.d.id]); c.near = d * 0.12; c.far = d * 4; c.setViewOffset(size, size, size / 2 - x, size / 2 - y, W, T); slide(c, size / T); c.updateMatrixWorld(); // the same camera as the building
    u.ring.value = ring; u.warm.value = Math.pow(1 - k, 0.8) * Math.min(1, k * 2.5); u.wide.value = Math.max(0.9, W / 2 / size); u.toward.value.set(Math.sin(yaw), Math.cos(yaw));
    u.castOn.value = cast && it.contact ? 1 : 0; if (u.castOn.value) { const f = it.contact.material.uniforms; u.castMap.value = cast; u.castAt.value.copy(sun.matrix); u.foot.value = f.t.value; u.footWide.value = f.s.value; }
    const R = this.R; R.setRenderTarget(this.rt); R.clear(); R.render(s.scene, c); R.setRenderTarget(null);
    const v = this.mesh.material.uniforms; v.size.value.set(W, T); v.head.value = head; v.at.value.set(x, y, size, y + (0.5 - it.ext.foot) * size); v.on.value = 1 - Math.pow(1 - k, 3);
    this.mesh.position.set(W / 2, T / 2, 0); this.mesh.scale.set(W, T, 1); return true;
  }
  async warm(it, quiet) { // the graphics card gets ready while the row rests, so opening the first project does not stutter
    if (this.warmed) return; this.warmed = true; const s = this.make(it), R = this.R; if (!s) return;
    this.stand(s, 0.01, it.face); s.stood = ''; R.setRenderTarget(this.rt); const ready = R.compileAsync(s.scene, this.cam); R.setRenderTarget(null); await ready; await quiet();
    if (this.shown < 0) { R.setRenderTarget(this.rt); R.render(s.scene, this.cam); R.setRenderTarget(null); this.key = ''; }
  }
  clear() { this.alpha = 0; this.shown = -1; this.mesh.visible = false; } // gone at once, without fading
  forget() { this.key = ''; this.warmed = false; for (const s of this.made.values()) s.scene.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); o.shadow?.dispose?.(); }); this.made.clear(); this.rt.dispose(); } // the phone took the 3D away: make it again when needed
}
