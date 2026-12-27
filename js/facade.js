// Project 03, "Facade only": the facade is cut out of the model of the whole building when the button is pressed. There is no separate file,
// so it always has the shape and the light of the current model and can never fall behind.
import * as THREE from './vendor/three.module.min.js';

// what belongs to the facade, by material. d: how deep a part reaches behind the outer wall, o: how far it stands in front of it, size: its longest diagonal, top: its upper edge (metres)
const KEEP = {
  metal: p => p.o < 0.25 && p.top > 4 && p.d < (p.size > 6.5 || p.top > 8 && p.top < 17.5 ? 0.85 : 0.35), // the grid, the lattice, and the folded panels over the entrance
  solid: p => p.o < 0.25 && p.d < 0.35 && p.size > 9, // the large diagonals
  dark: p => p.o < 0.4 && p.d < 0.4 && p.size > 3 && p.top > 6,
  glass: p => p.o < 0.25 && p.d < 0.35,
  clear: p => p.o < 0.25 && p.d < 0.35 && p.top > 6,
};

// building: the model as loaded. walls: the corners of the building on plan, in order around it ([x, z] in metres of the model file)
export function facadeOf(building, walls) {
  const sides = walls.map((a, i) => { const b = walls[(i + 1) % walls.length], x = b[0] - a[0], z = b[1] - a[1], w = Math.hypot(x, z); return [a[0], a[1], -z / w, x / w]; }); // a corner, and the direction that points outward
  const obj = building.clone(true), drop = [], v = new THREE.Vector3(); obj.updateMatrixWorld(true);
  obj.traverse(o => { if (!o.isMesh) return; const keep = KEEP[o.material.name], g = o.geometry; if (!keep) return drop.push(o);
    const at = g.attributes.position, ix = g.index.array, n = at.count, up = new Int32Array(n), first = new Map();
    const root = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, join = (a, b) => { a = root(a); b = root(b); if (a !== b) up[b] = a; };
    const P = new Float32Array(n * 3); for (let i = 0; i < n; i++) { v.fromBufferAttribute(at, i).applyMatrix4(o.matrixWorld).toArray(P, i * 3); const k = Math.round(v.x * 200) + ',' + Math.round(v.y * 200) + ',' + Math.round(v.z * 200), f = first.get(k); if (f === undefined) first.set(k, up[i] = i); else up[i] = f; } // corners at the same place are one corner
    for (let t = 0; t < ix.length; t += 3) { join(ix[t], ix[t + 1]); join(ix[t], ix[t + 2]); }
    const parts = new Map(); for (let i = 0; i < n; i++) { const r = root(i), x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; let p = parts.get(r); if (!p) parts.set(r, p = { a: [x, y, z], b: [x, y, z], d: -1e9, o: -1e9 });
      p.a[0] = Math.min(p.a[0], x); p.a[1] = Math.min(p.a[1], y); p.a[2] = Math.min(p.a[2], z); p.b[0] = Math.max(p.b[0], x); p.b[1] = Math.max(p.b[1], y); p.b[2] = Math.max(p.b[2], z);
      let s = -1e9; for (const q of sides) s = Math.max(s, (x - q[0]) * q[2] + (z - q[1]) * q[3]); p.d = Math.max(p.d, -s); p.o = Math.max(p.o, s); }
    for (const p of parts.values()) { p.top = p.b[1]; p.size = Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1], p.b[2] - p.a[2]); p.on = keep(p); }
    const out = []; for (let t = 0; t < ix.length; t += 3) if (parts.get(root(ix[t])).on) out.push(ix[t], ix[t + 1], ix[t + 2]); if (!out.length) return drop.push(o);
    const cut = new THREE.BufferGeometry(); for (const k in g.attributes) cut.setAttribute(k, g.attributes[k]); cut.setIndex(new THREE.BufferAttribute(new ix.constructor(out), 1)); o.geometry = cut; }); // the corners are shared with the whole building, so it takes hardly any extra memory
  drop.forEach(o => o.removeFromParent());
  return obj;
}
