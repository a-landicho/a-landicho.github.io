// The evening light of the 3D models, the same look as the pictures in the booklet: a gloomy dusk outside, warm and strong light inside, and only a part of the rooms lit.
// Every window knows which room it belongs to (stored in the model files, see tools/pack3d.html): so its light, its curtains and its blind stay the same while the building turns.
// What stands behind the glass is really there (floors, columns, cores): it is lit where the room is lit. A simple room with a ceiling, walls, and some furniture is added in front of it.
// The settings for each project are in js/models-config.js under `rooms` and `lamps`.
import * as THREE from './vendor/three.module.min.js';
import { FINISH } from './light.js?v=6';

export const evening = { value: 1 }; // 1 on the first screen, a little lower in the model window
const GLSL_HASH = 'float rnd(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }';
export const WORLD = m => sh => { m?.(sh); sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec3 vAt;\nvoid main() {').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = (modelMatrix * vec4(position, 1.)).xyz;'); };

// rooms: { floors: [heights], split: x or null, left: [kinds], right: [kinds] }. A kind: { to: up to this height, on: how many are lit, bay: width of a room behind a long glass wall,
// own: 1 = the rooms are lit as set here, not by the light stored in the model (for continuous glass without real rooms behind it)
// open: 1 = one large space, 2 = the same, evenly lit (offices), veil: how much the simple room covers what stands behind the glass, hang: how many windows have curtains (1 = normal) or blinds (offices), power }
export function roomTable(rooms) { // one small picture that tells for every height which floor it is on and what kind of rooms are there
  const n = 2048, lv = rooms.floors, y0 = lv[0] - 2, y1 = lv[lv.length - 1] + 8, d = new Float32Array(n * 4 * 4);
  [rooms.left, rooms.right || rooms.left].forEach((kinds, w) => { for (let i = 0; i < n; i++) {
    const y = y0 + (y1 - y0) * (i + 0.5) / n; let f = 0; while (f + 1 < lv.length && y >= lv[f + 1]) f++;
    const k = kinds.find(q => lv[f] < q.to) || kinds[kinds.length - 1], h = (lv[f + 1] ?? lv[f] + 4) - lv[f];
    d.set([lv[f], h, k.on + (k.own ? 4 : 0), k.bay || 4], (w * 2 * n + i) * 4); d.set([k.veil ?? 0.6, k.hang ?? 0, k.power ?? 1, k.open || 0], ((w * 2 + 1) * n + i) * 4);
  } });
  const t = new THREE.DataTexture(d, n, 4, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true;
  return { table: { value: t }, tall: { value: new THREE.Vector3(y0, 1 / (y1 - y0), rooms.split ?? 1e6) }, home: { value: new THREE.Matrix4() }, evening };
}

const ROOM = `uniform sampler2D table; uniform vec3 tall; uniform mat4 home; uniform float evening; varying vec3 vAt; varying vec4 vRoom; ${GLSL_HASH}
  struct Room { float x, y, H, W, w, seed, on, veil, hang, power, open, lit, own; vec2 t; };
  Room room(vec3 p, vec3 n){ // which room is behind this point of the glass
    Room r; bool ax = abs(n.z) >= abs(n.x); vec2 h = normalize(n.xz + 1e-6); r.t = vec2(-h.y, h.x); r.t *= ax ? (r.t.x < 0. ? -1. : 1.) : (r.t.y < 0. ? -1. : 1.);
    int wing = p.x > tall.z ? 2 : 0, i = clamp(int((p.y - tall.x) * tall.y * 2048.), 0, 2047); vec4 a = texelFetch(table, ivec2(i, wing), 0), b = texelFetch(table, ivec2(i, wing + 1), 0);
    r.y = p.y - a.x; r.H = a.y; r.own = step(2., a.z); r.on = a.z - 4. * r.own; r.veil = b.x; r.hang = b.y; r.power = b.z; r.open = b.w; float w = floor(vRoom.w * 65535. + .5) * .01;
    if (w > .02) { r.w = w; r.x = (vRoom.x - .5) * w; r.seed = floor(vRoom.z * 65535. + .5) / 65535.; r.W = max(w + 1.3, 3.3); }
    else { float s = (ax ? p.x : p.z) / a.w; r.w = 0.; r.x = (fract(s) - .5) * a.w; r.seed = rnd(vec3(floor(s) + (ax ? 3. : 71.), floor(a.x * 3.), 5.)); r.W = r.open > .5 ? 60. : a.w; }
    float luck = rnd(vec3(r.seed * 911., 2., 7.)); if (r.open > .5 && w <= .02) luck = mix(luck, rnd(vec3(floor(((ax ? p.x : p.z) / a.w + 40.) / 3.), floor(a.x * 3.), ax ? 9. : 13.)), r.own > .5 ? .9 : .62); // offices: a whole stretch of a floor is on or off
    r.lit = step(luck, r.on); return r; }`;
const vertex = sh => { sh.vertexShader = sh.vertexShader.replace('void main() {', 'attribute vec4 _room; varying vec4 vRoom; varying vec3 vAt;\nvoid main() {').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoom = _room; vAt = (modelMatrix * vec4(position, 1.)).xyz;'); };

const LIGHT_IN = 'vec3 inside(){ vec3 c = pow(max(vLight.rgb, 0.), vec3(2.5)) * 12.; return c; }'; // the light of the room behind this window, as measured in the rendered picture
export function lightRooms(mesh, u) { // the glass becomes two layers: the light on what stands behind it, then the room itself with its curtains and the soft mirror of the sky
  const planes = mesh.material.clippingPlanes, g = mesh.geometry; if (!g.attributes._room) g.setAttribute('_room', new THREE.BufferAttribute(new Uint16Array(g.attributes.position.count * 4), 4, true));
  const lit_ = !!g.attributes._light; mesh.material.dispose();
  const behind = new THREE.MeshBasicMaterial({ side: THREE.FrontSide, transparent: true, depthWrite: false, clippingPlanes: planes, toneMapped: false,
    blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.SrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }); // what is behind x (this colour + this alpha): warm and brighter in a lit room, darker in the others
  behind.onBeforeCompile = sh => { Object.assign(sh.uniforms, u); vertex(sh);
    if (lit_) { sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', 'gl_FragColor = vec4(0., 0., 0., .97);'); return; } // the rooms carry their own light; the glass only takes a little of it
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', ROOM + '\nvoid main() {').replace('#include <opaque_fragment>', `
      vec3 p = (home * vec4(vAt, 1.)).xyz; Room r = room(p, normalize(cross(dFdx(p), dFdy(p))));
      gl_FragColor = r.lit > .5 ? vec4(vec3(1., .52, .17) * 1.2 * evening * mix(.6, 1., fract(r.seed * 57.)), .6) : vec4(vec3(.16, .11, .07) * step(.6, fract(r.seed * 293.)), .55); // some of the dark ones have a lamp on somewhere at the back`); };
  behind.customProgramCacheKey = () => 'behind-glass' + lit_;
  const front = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false, clippingPlanes: planes, toneMapped: false, premultipliedAlpha: true,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor });
  front.onBeforeCompile = sh => { Object.assign(sh.uniforms, u); vertex(sh); if (lit_) { sh.vertexShader = sh.vertexShader.replace('void main() {', 'attribute vec4 _light; varying vec4 vLight;\nvoid main() {').replace('#include <begin_vertex>', 'vLight = _light;\n#include <begin_vertex>'); sh.fragmentShader = '#define LIT\nvarying vec4 vLight;\n' + FINISH + LIGHT_IN + sh.fragmentShader; }
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', ROOM + `
      vec3 sky(vec3 d){ float y = clamp(d.y, -.2, 1.); vec3 c = mix(vec3(.17, .17, .23), vec3(.09, .105, .155), smoothstep(-.05, .75, y)); return c * mix(.35, 1., smoothstep(-.2, .02, y)); } // a gloomy evening sky, mirrored softly
      void main() {`).replace('#include <opaque_fragment>', `
      vec3 p = (home * vec4(vAt, 1.)).xyz, eye = (home * vec4(cameraPosition, 1.)).xyz, d = normalize(p - eye), n = normalize(cross(dFdx(p), dFdy(p))); if (dot(n, d) > 0.) n = -n;
      float face = abs(dot(n, d)), fres = .055 + .75 * pow(1. - face, 4.); vec3 mirror = sky(reflect(d, n)) * fres;
      #ifdef LIT
      mirror = sky(reflect(d, n)) * vec3(1.12, 1.02, 1.) * (fres + .17); // the soft mirror of the pictures: grey-violet evening air in the dark windows
      #endif
      if (!gl_FrontFacing) { gl_FragColor = vec4(mirror * .4, fres * .3 + .02); } // the inside of the glass on the far side
      else {
        Room r = room(p, n);
        #ifdef LIT
        vec3 in_light = inside(); float glow_ = dot(in_light, vec3(.35, .5, .15)); if (r.own < .5) r.lit = smoothstep(.035, .16, glow_);
        #endif
        float px = max(length(dFdx(p)), length(dFdy(p))); vec3 a; float veil;
        vec3 v = vec3(dot(d.xz, r.t), d.y, max(.06, abs(dot(d.xz, normalize(n.xz + 1e-6))))), o = vec3(r.x, r.y, 0.);
        float D = r.open > .5 ? 11. : 5.2, top = r.H - .38, tx = ((v.x > 0. ? .5 : -.5) * r.W - o.x) / (abs(v.x) < 1e-4 ? 1e-4 : v.x), ty = ((v.y > 0. ? top : .05) - o.y) / (abs(v.y) < 1e-4 ? 1e-4 : v.y), tz = D / v.z, t = max(0., min(tx, min(ty, tz)));
        vec3 q = o + v * t; float k = fract(r.seed * 131.), k2 = fract(r.seed * 733.), k3 = fract(r.seed * 1733.);
        vec3 lamp = mix(vec3(1., .475, .19), vec3(1., .60, .31), k); // each home has its own lamps: warm to very warm
        vec2 c = r.open > .5 ? vec2(fract(q.x / 3.2 + .5) - .5, fract(q.z / 3.2) - .5) * 3.2 : vec2(q.x - (k2 - .5) * r.W * .4, q.z - D * .46); float far_ = dot(c, c) + pow(top - q.y, 2.) * .8, light = r.open > .5 ? .26 + 1.5 / (1. + far_ * .6) : .20 + 1.75 / (1. + far_ * .75);
        if (t == ty && v.y > 0.) { light = .62 + 1.1 * exp(-dot(c, c) * 1.1); a = vec3(1.); } // ceiling, with its lamp
        else if (t == ty) { a = mix(vec3(.74, .66, .56), vec3(.62, .50, .38), step(.5, k3)); light = light * .5 + .6 * exp(-dot(c, c) * .16) + .16; } // floor, with the light of the lamp on it
        else { a = t == tx ? vec3(.86, .82, .76) : mix(vec3(.92, .88, .80), vec3(.70, .58, .46), step(.62, k3) * step(r.open, 1.5)); // walls: brighter where a lamp hangs, one part of a large space differs from the next
          if (r.open > .5) light = r.open > 1.5 ? mix(light, .78, .55) * mix(.82, 1.12, rnd(vec3(floor((q.x + 60.) / 4.3), r.seed * 71., 3.))) * mix(.78, 1.12, smoothstep(0., top, q.y)) : light * mix(.36, 1.3, rnd(vec3(floor((q.x + 60.) / 4.3), r.seed * 71., 3.))); }
        float near_ = 1. - smoothstep(.16, .5, px), zf = D * .5 / v.z; if (zf < t) { vec3 f = o + v * zf; float cell = r.open > .5 ? floor(f.x / 1.9) : 0., m = rnd(vec3(r.seed * 97., cell, 1.)), fx = r.open > .5 ? (fract(f.x / 1.9) - .5) * 1.9 : f.x - (m - .5) * 1.6, e = max(px * 1.1, .02);
          float who = step(.80, m), wide = who > .5 ? .23 : .40 + .55 * m, high = who > .5 ? 1.55 + .2 * fract(m * 9.) : .55 + .5 * fract(m * 9.); // a person, a table, a sofa, a shelf: dark shapes against the light
          float in_ = (1. - smoothstep(wide - e, wide + e, abs(fx))) * (1. - smoothstep(high - e, high + e, f.y)) * step(.22, fract(m * 31.)); a *= 1. - .70 * in_ * mix(r.open > 1.5 ? .12 : .30, 1., near_); }
        float lit = r.lit, power = r.power * (r.open > .5 ? mix(.62, 1.05, k2) : mix(.6, 1.25, k2)); a *= mix(.80, light, max(near_, .7)); vec3 plain = a; a = lamp * a * power * 1.45;
        a = mix(a, .55 + .45 * (1. - exp(-(a - .55) / .45)), step(.55, a)); a = mix(a, vec3(1., .65, .33), .7 * smoothstep(.75, 1.9, light * power)); // the bright spots turn pale, never burnt
        #ifdef LIT
        if (r.own < .5) a = finish(in_light * plain * 2.1); else a = mix(a, dot(a, vec3(.3, .59, .11)) * vec3(1.42, .77, .33), .75); // the pale peach tone of the pictures
        #endif
        vec3 dim = vec3(.018, .024, .044) + r.own * vec3(.038, .031, .030); veil = mix(r.open > .5 ? .38 : .66, r.veil, lit); a = mix(dim, a, lit); float drop_ = exp(-dot(vec2(r.x - (k2 - .5) * r.W * .3, (r.y - r.H * .62) * .8), vec2(r.x - (k2 - .5) * r.W * .3, (r.y - r.H * .62) * .8)) * .32);
        // curtains and blinds: some open, some half open, some closed, each by a different amount
        if (r.hang > .01) { float h = rnd(vec3(r.seed * 517., 11., 3.)), cloth = 0., thin = 1.; vec3 tone = mix(vec3(.80, .74, .66), vec3(.62, .58, .56), k3);
          if (r.w > .02) { float u_ = r.x / r.w + .5, up = vRoom.y; 
            if (h > 1. - .74 * r.hang) { float s = (h - 1. + .74 * r.hang) / (.74 * r.hang), e = px / r.w + .004;
              if (s < .46) { float l = .10 + .34 * k2, g = .06 + .30 * k3; cloth = max(1. - smoothstep(l - e, l + e, u_), smoothstep(1. - g - e, 1. - g + e, u_)); } // partly drawn, left and right differently
              else if (s < .67) { cloth = 1.; thin = .5; } // a thin one
              else if (s < .88) { float b = .18 + .62 * k2; cloth = smoothstep(1. - b - .01, 1. - b + .01, up); thin = .86; } // a blind at any height
              else cloth = 1.; // closed
            } }
          else { float run = r.x + 40., b = floor(run / 1.6), j = rnd(vec3(r.seed * 41., b, 9.)); if (j < r.hang) { float drop = .15 + .6 * fract(j * 71.); cloth = smoothstep(r.H - .5 - drop * (r.H - 1.2) - .02, r.H - .5 - drop * (r.H - 1.2) + .02, r.y); thin = .55; } } // office blinds
          float fold = r.w > .02 ? mix(1., .86 + .14 * sin(r.x * 38. + sin(r.x * 11.) * 2.), near_) : mix(1., .88 + .12 * sin(r.y * 60.), 1. - smoothstep(.02, .08, px));
          vec3 hung = mix(tone * vec3(.125, .128, .160), min(vec3(1.), lamp * vec3(1., 1.06, 1.2) * tone * 1.35 * power * mix(.62, 1.12, drop_)), lit) * fold;
          #ifdef LIT
          if (r.own < .5) hung = mix(tone * vec3(.125, .128, .160), finish(in_light * tone * mix(1.2, 1.9, drop_)), lit) * fold;
          #endif
          #ifdef LIT
          if (r.own > .5) hung = mix(hung, mix(hung, dot(hung, vec3(.3, .59, .11)) * vec3(1.42, .77, .33), .75), lit);
          #endif
          a = mix(a, hung, cloth * thin); veil = mix(veil, .96, cloth * thin); }
        if (r.open > .5) { // large spaces: the window frames, and the edge of the floor above
          float e = max(px, .012), post = abs(fract(r.x / 1.5 + .5) - .5) * 1.5, rail = abs(r.y - r.H * .36), bar = max(1. - smoothstep(.035 - e * .5, .035 + e, post), 1. - smoothstep(.03 - e * .5, .03 + e, rail)) * min(1., .09 / e), slab = smoothstep(r.H - .74 - e, r.H - .74 + e, r.y) + 1. - smoothstep(.10, .10 + e * 2., r.y);
          a = mix(a, vec3(.045, .042, .052), .56 * bar); veil = mix(veil, max(veil, .9), .56 * bar); a = mix(a, vec3(.135, .128, .145) + lamp * .05 * lit, min(1., slab) * .92); veil = mix(veil, .92, min(1., slab)); }
        a *= mix(1., evening, lit); // warm and strong, never burnt
        #ifdef LIT
        if (r.own > .5) { veil *= mix(.8, 1., lit);
          if (r.open < .5) { float e = max(px, .012), post = (1. - smoothstep(.05 - e * .5, .05 + e, r.W * .5 - abs(r.x))) * min(1., .16 / e); a = mix(a, vec3(.17, .165, .19), post); veil = mix(veil, .96, post); } // the thin posts between the rooms
          if (r.on <= 0.) { a = dim; veil = r.veil; } } // no rooms at all: only glass
        else if (r.open > .5) veil *= mix(.4, .24, lit); else veil *= mix(.55, 1., lit); // large spaces: what really stands behind the glass is lit as well, so it may be seen
        #endif
        gl_FragColor = vec4(a * veil + mirror, min(1., veil + fres * .5));
      }`); };
  front.customProgramCacheKey = () => 'rooms' + lit_;
  mesh.material = front; const layer = new THREE.Mesh(g, behind); layer.renderOrder = 1; mesh.renderOrder = 2; mesh.add(layer);
}

// lamps: [x, y, z, half size x, y, z, reach, strength]: long lamps below a canopy, along a wall or behind a counter. They light the walls and floors near them
export function outdoorLamps(lamps, off) {
  const n = (lamps || []).length; if (!n) return null;
  return { n, u: { lampA: { value: lamps.map(l => new THREE.Vector4(l[0], l[1], l[2], l[6])) }, lampB: { value: lamps.map(l => new THREE.Vector4(l[3], l[4], l[5], l[7])) }, evening } };
}
export function lampCode(L) { // two pieces for the shader of the solid parts
  if (!L) return ['', ''];
  return [`uniform vec4 lampA[${L.n}], lampB[${L.n}]; uniform mat4 home; uniform float evening;`, `{ vec3 p = (home * vec4(vAt, 1.)).xyz, n = normalize(cross(dFdx(p), dFdy(p))), eye_ = (home * vec4(cameraPosition, 1.)).xyz; if (dot(n, p - eye_) > 0.) n = -n; float sum = 0.;
      vec3 cool = vec3(0.); for (int i = 0; i < ${L.n}; i++) { vec3 c = lampA[i].xyz, h = lampB[i].xyz, l = c + clamp(p - c, -h, h) - p; float reach = lampA[i].w, d2 = dot(l, l), k = max(0., 1. - d2 / (reach * reach)); if (k > 0.) { float w = abs(lampB[i].w) * k * k / (1. + d2 * 5. / (reach * reach)) * (.22 + .78 * max(0., dot(n, l) / sqrt(d2 + .02))); if (lampB[i].w < 0.) cool += vec3(.10, .62, .58) * w; else sum += w; } } // a strength below 0: the light of a pool
      vec3 glow = vec3(1., .55, .21) * sum * 1.25 * evening; outgoingLight = outgoingLight * (1. - .5 * min(1., sum * .8)) + diffuseColor.rgb * (glow / (1. + .5 * sum) + cool * evening); }`];
}

// surfaces that shine by themselves
export const SHINE = { sign: [1.0, 0.66, 0.34, 0.86], pillow: [1.0, 0.80, 0.55, 1], signback: [0.40, 0.235, 0.11, 0.55], signbox: [0.10, 0.075, 0.055, 0.25], edge: [0.42, 0.95, 0.92, 0.95], pool: [0.10, 0.52, 0.56, 0.62] };
