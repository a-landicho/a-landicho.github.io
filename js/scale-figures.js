// A few people and cars around each building, at true size (metres), so the eye can read how big it is. Kept simple and grey, like figures in a card model.
// Where they stand is in js/models-config.js under `scale`: people [x, height of the ground, z, turn in degrees, pose], cars [x, height of the ground, z, turn in degrees, shade].
// They are not part of the building model, so they never change its framing or its size on screen.
import * as THREE from './vendor/three.module.min.js';

const M = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));

function person(pose) { // 1.72 m tall. 0 = walking, 1 = standing
  const s = pose ? 0.04 : 0.3, a = pose ? 0.06 : 0.34, P = [];
  for (const k of [-1, 1]) {
    P.push([new THREE.CylinderGeometry(0.085, 0.05, 0.86, 7), M(k * 0.085, 0.43, k * s * 0.42, -k * s, 0, 0)]);
    P.push([new THREE.CylinderGeometry(0.048, 0.034, 0.62, 6), M(k * 0.225, 1.12, -k * a * 0.26, k * a, 0, k * 0.1)]);
  }
  P.push([new THREE.LatheGeometry([[0, 0.76], [0.15, 0.78], [0.165, 0.95], [0.15, 1.1], [0.195, 1.34], [0.17, 1.42], [0.06, 1.48], [0.05, 1.56], [0, 1.56]].map(p => new THREE.Vector2(...p)), 12), M(0, 0, 0, 0, 0, 0, 1, 1, 0.62)]);
  P.push([new THREE.SphereGeometry(0.105, 12, 9), M(0, 1.61, 0.01, 0, 0, 0, 0.9, 1.1, 1)]);
  return P;
}
const side = (pts, wide, bevel) => { // a shape seen from the side, given its width
  const sh = new THREE.Shape(); sh.moveTo(...pts[0]); for (const p of pts.slice(1)) p.length === 4 ? sh.quadraticCurveTo(...p) : sh.lineTo(...p); sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth: wide - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: 6 }); g.translate(0, 0, -(wide - bevel * 2) / 2); return g;
};
function car() { // 4.5 m long, 1.8 m wide, 1.46 m high. Its front points along +x
  const I = M(0, 0, 0), dark = '#1d2125', P = [
    [side([[-2.2, 0.28], [-2.28, 0.6], [-2.26, 0.9, -2.05, 0.95], [-1.0, 0.98], [0.95, 0.95], [1.9, 0.86, 2.18, 0.68], [2.26, 0.5], [2.2, 0.26]], 1.8, 0.07), I],
    [side([[-1.95, 0.93], [-1.5, 1.36, -1.0, 1.41], [0.1, 1.42], [0.5, 1.38, 1.2, 0.92]], 1.52, 0.09), I, '#2b3036'],
    [side([[-1.32, 1.36], [-1.0, 1.44, -0.7, 1.45], [0.0, 1.46], [0.25, 1.44, 0.42, 1.35]], 1.4, 0.03), I]];
  for (const x of [-1.38, 1.4]) for (const z of [-1, 1]) P.push([new THREE.CylinderGeometry(0.33, 0.33, 0.22, 18), M(x, 0.33, z * 0.81, Math.PI / 2), dark], [new THREE.CylinderGeometry(0.19, 0.19, 0.02, 12), M(x, 0.33, z * 0.925, Math.PI / 2), '#8b8f92']);
  for (const z of [-0.62, 0.62]) P.push([new THREE.BoxGeometry(0.08, 0.1, 0.36), M(2.2, 0.66, z), '#fff1d6'], [new THREE.BoxGeometry(0.08, 0.1, 0.36), M(-2.25, 0.76, z), '#a8432a']);
  return P;
}

const PEOPLE = ['#3f454c', '#6c6a66', '#2f3439', '#7d5a48', '#565d63'], CARS = { light: '#c9c6be', dark: '#4a5057' };
export function scaleFigures(spec, planes) { // everything in one mesh, so it costs one drawing step
  const pos = [], nor = [], col = [], c = new THREE.Color(), RAD = Math.PI / 180;
  const put = (parts, at, shade) => { for (const [g, m, own] of parts) {
    const f = (g.index ? g.toNonIndexed() : g.clone()).applyMatrix4(m).applyMatrix4(at); c.set(own || shade); pos.push(...f.attributes.position.array); nor.push(...f.attributes.normal.array);
    for (let i = 0; i < f.attributes.position.count; i++) col.push(c.r, c.g, c.b); g.dispose(); f.dispose(); } };
  (spec.people || []).forEach(([x, y, z, turn = 0, pose = 0], i) => { const k = 0.95 + (i * 37 % 10) / 100; put(person(pose), M(x, y, z, 0, turn * RAD, 0, k, k, k), PEOPLE[i % PEOPLE.length]); });
  (spec.cars || []).forEach(([x, y, z, turn = 0, shade = 'light']) => put(car(), M(x, y, z, 0, turn * RAD, 0), CARS[shade]));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0, clippingPlanes: planes, clipShadows: true })); mesh.castShadow = mesh.receiveShadow = true; return mesh;
}

// One figure as a single shape, for the ones that move through the streets (js/site-context.js). kind: 'car' or 'person'.
// part: for legs and arms, how far they swing and the height they swing from. For the lamps of a car, how bright: above 0 in front, below 0 at the back
export function movingFigure(kind) {
  const pos = [], nor = [], col = [], part = [], c = new THREE.Color(), list = kind === 'car' ? car() : person(1);
  list.forEach(([g, m, own], n) => {
    const f = (g.index ? g.toNonIndexed() : g.clone()).applyMatrix4(m), k = f.attributes.position.count, lamp = own === '#fff1d6' ? 1 : own === '#a8432a' ? -1 : 0;
    const limb = kind === 'person' && n < 4 ? [[-0.46, 0.86], [0.42, 1.4], [0.46, 0.86], [-0.42, 1.4]][n] : [0, 0];
    c.set(own || '#ffffff'); pos.push(...f.attributes.position.array); nor.push(...f.attributes.normal.array); for (let i = 0; i < k; i++) { col.push(c.r, c.g, c.b); part.push(...limb, lamp); } g.dispose(); f.dispose();
  });
  const g = new THREE.BufferGeometry(); for (const [n, a] of [['position', pos], ['normal', nor], ['color', col], ['part', part]]) g.setAttribute(n, new THREE.Float32BufferAttribute(a, 3)); return g;
}
