// Small repairs and additions on a model while it loads. The model files stay as they are; the list for each project is `mend` in js/models-config.js. Metres of the model file.
//   { from, box: [x, y, z, x, y, z], facing: [x, y, z], to, light: [sky, evening light, lamps, pool] }  takes the faces of the material `from` inside the box (all, or only those that face one way),
//                                        gives them the material `to` and the stored light written here: for faces that lay hidden in the booklet scene and so got none. sky: 1 = fully open
//   { drop, box }                        leaves the faces of this material inside the box away
//   { pillow: [x, y, z], size: [w, h], turn, glow }  a lit sign in the shape of a pillow. turn: degrees, 0 = faces the front (+z), 90 = the right side (+x)
//   { frame: [x, y, z], size: [w, h, d], turn }      the box a sign hangs in
import * as THREE from './vendor/three.module.min.js';

const inside = (v, b) => v.x >= b[0] && v.x <= b[3] && v.y >= b[1] && v.y <= b[4] && v.z >= b[2] && v.z <= b[5];
function split(mesh, box, facing) { // the faces inside the box leave the mesh. Gives back their corners, three by three
  const g = mesh.geometry, P = g.attributes.position, ix = g.index, stay = [], go = [], v = [0, 1, 2].map(() => new THREE.Vector3()), n = new THREE.Vector3(), e = new THREE.Vector3(), way = facing && new THREE.Vector3(...facing);
  for (let i = 0; i < ix.count; i += 3) {
    const t = [ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)]; let ok = true;
    for (let k = 0; k < 3 && ok; k++) ok = inside(v[k].fromBufferAttribute(P, t[k]).applyMatrix4(mesh.matrixWorld), box);
    if (ok && way) ok = n.subVectors(v[1], v[0]).cross(e.subVectors(v[2], v[0])).normalize().dot(way) > 0.9;
    (ok ? go : stay).push(...t);
  }
  if (go.length) { const a = ix.array.constructor; g.setIndex(new THREE.BufferAttribute(new a(stay), 1)); }
  return go;
}
function part(mesh, corners, material, light) { // these faces as a mesh of their own, in metres
  const P = mesh.geometry.attributes.position, L = mesh.geometry.attributes._light, S = mesh.geometry.attributes._spot, n = corners.length, p = new Float32Array(n * 3), l = new Float32Array(n * 4), s = new Float32Array(n * 2), v = new THREE.Vector3();
  corners.forEach((c, i) => { v.fromBufferAttribute(P, c).applyMatrix4(mesh.matrixWorld).toArray(p, i * 3); if (light) l.set([Math.sqrt(light[0] / 1.5), light[1], light[2], light[3]], i * 4); else if (L) { l.set([L.getX(c), L.getY(c), L.getZ(c), L.getW(c)], i * 4); s.set([S.getX(c), S.getY(c)], i * 2); } });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); if (L) { g.setAttribute('_light', new THREE.BufferAttribute(l, 4)); g.setAttribute('_spot', new THREE.BufferAttribute(s, 2)); }
  g.setIndex([...Array(n).keys()]); g.computeVertexNormals(); const m = new THREE.Mesh(g, material); m.name = material.name; return m;
}
function pillow(w, h) { // four pointed corners, sides that curve in, a soft belly
  const N = 20, p = [], c = [], ix = [], at = (u, v) => { const k = 0.135; return [u * w / 2 * (1 - k * (1 - v * v)), v * h / 2 * (1 - k * (1 - u * u)), 0.05 * w * Math.pow(Math.max(0, (1 - u * u) * (1 - v * v)), 0.45)]; };
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const u = i / N * 2 - 1, v = j / N * 2 - 1; p.push(...at(u, v)); const e = Math.max(Math.abs(u), Math.abs(v)), b = 1 - 0.16 * Math.pow(e, 6) - 0.05 * (v < 0 ? -v : 0); c.push(b, b, b); }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i; ix.push(a, a + 1, a + N + 2, a, a + N + 2, a + N + 1); }
  const rim = [...Array(N + 1).keys()], loop = [...rim, ...rim.slice(1).map(j => j * (N + 1) + N), ...rim.slice(0, -1).reverse().map(i => N * (N + 1) + i), ...rim.slice(1, -1).reverse().map(j => j * (N + 1))], b0 = p.length / 3; // the edge, back to the wall
  loop.forEach(k => { p.push(p[k * 3], p[k * 3 + 1], p[k * 3 + 2], p[k * 3], p[k * 3 + 1], -0.09 * w); c.push(0.62, 0.62, 0.62, 0.42, 0.42, 0.42); });
  loop.forEach((k, i) => { const a = b0 + i * 2, d = b0 + (i + 1) % loop.length * 2; ix.push(a, a + 1, d, d, a + 1, d + 1); });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(ix); g.computeVertexNormals(); return g;
}
export function mend(obj, list) {
  obj.updateMatrixWorld(true); const find = n => { const L = []; obj.traverse(o => { if (o.isMesh && o.material.name === n) L.push(o); }); return L; }, add = (g, name, at, turn, look) => { const m = new THREE.Mesh(g, Object.assign(new THREE.MeshStandardMaterial({ roughness: 0.8 }), { name }, look)); m.name = name; m.position.set(...at); m.rotation.y = (turn || 0) * Math.PI / 180; obj.add(m); return m; };
  for (const q of list) {
    if (q.drop) for (const m of find(q.drop)) split(m, q.box, q.facing);
    else if (q.from) { const M = find(q.from), as = find(q.to || q.from)[0]; for (const m of M) { const c = split(m, q.box, q.facing); if (c.length) obj.add(part(m, c, as.material, q.light)); } }
    else if (q.pillow) add(pillow(...q.size), 'pillow', q.pillow, q.turn, { vertexColors: true });
    else if (q.frame) { const [w, h, d] = q.size, t = 0.22, box = (x, y, z, a, b, c) => new THREE.BoxGeometry(a, b, c).translate(x, y, z), g = [box(0, h / 2 - t / 2, 0, w, t, d), box(0, t / 2 - h / 2, 0, w, t, d), box(w / 2 - t / 2, 0, 0, t, h - 2 * t, d), box(t / 2 - w / 2, 0, 0, t, h - 2 * t, d)];
      for (const b of g) add(b, 'signbox', q.frame, q.turn); add(box(0, 0, -d / 2 + 0.06, w - 2 * t, h - 2 * t, 0.08), 'signback', q.frame, q.turn); }
  }
}
