// The rendered light of the booklet, stored in the model files. The renderer of the booklet pictures measured at every corner of a model how much sky, evening light and lamp light arrives there
// (soft shadows, dark corners, the warm glow of the rooms: tools/lit5.py). This file reads it and gives it the same finish as the printed pictures, so the turning model looks like them.
import * as THREE from './vendor/three.module.min.js';

// the finish of the pictures: exposure, soft shoulder, film curve and colour grading (as fin8.py, with the settings of the contents pages)
export const FINISH = `
  float lum_(vec3 c){ return dot(c, vec3(.2126, .7152, .0722)); }
  vec3 film_(vec3 x){ return clamp((x * (2.35 * x + .03)) / (x * (2.23 * x + .57) + .12), 0., 1.); }
  vec3 finish(vec3 C){ C = max(C * 2.5, 0.); float l = max(lum_(C), 1e-6), o = max(l - .55, 0.); C *= (min(l, .55) + o / (1. + o / .8525)) / l; l = max(lum_(C), 1e-6); C *= .62 * (1. + .8 * exp(-l / .10));
    vec3 X = film_(C); float lc = max(lum_(C), 1e-5), fl = film_(vec3(lc)).x; vec3 Y = C / lc * fl; float m = max(Y.r, max(Y.g, Y.b)); if (m > 1.) Y = fl + (Y - fl) * (max(1. - fl, 0.) / max(m - fl, 1e-5)); X = clamp(X * .4 + Y * .6, 0., 1.);
    vec3 q = pow(max(vec3(dot(X, vec3(.4122214708, .5363325363, .0514459929)), dot(X, vec3(.2119034982, .6806995451, .1073969566)), dot(X, vec3(.0883024619, .2817188376, .6299787005))), 0.), vec3(1. / 3.));
    float L = dot(q, vec3(.2104542553, .7936177850, -.0040720468)), a = dot(q, vec3(1.9779984951, -2.4285922050, .4505937099)), b = dot(q, vec3(.0259040371, .7827717662, -.8086757660)), e = (L - .56) / .5;
    L = .56 + (L - .56) * (1. + .20 * clamp(1. - e * e, 0., 1.)); if (L < .30) L = .30 * pow(max(L, 1e-5) / .30, .70);
    float s = 1. - smoothstep(.16, .62, L), h = smoothstep(.60, .96, L), wm = smoothstep(.012, .055, b) * smoothstep(-.02, .012, a), mid = smoothstep(.30, .55, L) * (1. - smoothstep(.86, .98, L));
    a += (.0035 * s + .0045 * h) * (1. - wm); b += (-.020 * s + .0055 * h) * (1. - wm); float t = -wm * mid * .0698, k = 1. + .22 * wm * mid; vec2 ab = vec2(a * cos(t) - b * sin(t), a * sin(t) + b * cos(t)) * k + wm * smoothstep(.74, .93, L) * .7 * vec2(.007, .024);
    vec3 r = vec3(L + .3963377774 * ab.x + .2158037573 * ab.y, L - .1055613458 * ab.x - .0638541728 * ab.y, L - .0894841775 * ab.x - 1.2914855480 * ab.y); r *= r * r;
    return clamp(vec3(dot(r, vec3(4.0767416621, -3.3077115913, .2309699292)), dot(r, vec3(-1.2684380046, 2.6097574011, -.3413193965)), dot(r, vec3(-.0041960863, -.7034186147, 1.7076147010))), 0., 1.); }`;

export const hasLight = o => !!o.geometry?.attributes._light;
export function lightTable(d, picture, site = -1e3) { // site: ground surfaces below this height that got no light at all (covered in the booklet scene) lie under the open sky here // d: the open sky (how bright a white surface is, for every direction) and the evening light, from the model file
  return { sky_: { value: d.sky.map(c => new THREE.Vector3(...c)) }, sunD_: { value: new THREE.Vector3(...d.sun) }, sunC_: { value: d.sunC }, dots_: { value: picture }, site_: { value: site } };
}
export const LIT_VERT = ['attribute vec4 _light; attribute vec2 _spot; varying vec4 vLight; varying vec2 vSpot;', 'vLight = _light; vSpot = _spot;'];
// the light on the solid parts. cutAt: where the Section slider cuts, daylight falls in from above and gets less one or two floors down
export const LIT = [`uniform vec3 sky_[9]; uniform vec3 sunD_; uniform float sunC_; uniform sampler2D dots_; uniform float site_; uniform mat4 home; uniform float evening; varying vec4 vLight; varying vec2 vSpot; ${FINISH}
  vec3 openSky(vec3 n){ return max(sky_[0] + sky_[1] * n.y + sky_[2] * n.z + sky_[3] * n.x + sky_[4] * n.x * n.y + sky_[5] * n.y * n.z + sky_[6] * (3. * n.y * n.y - 1.) + sky_[7] * n.x * n.z + sky_[8] * (n.x * n.x - n.z * n.z), vec3(.02)); }`,
`{ vec3 p_ = (home * vec4(vAt, 1.)).xyz, e_ = (home * vec4(cameraPosition, 1.)).xyz, n_ = normalize(cross(dFdx(p_), dFdy(p_))); if (dot(n_, p_ - e_) > 0.) n_ = -n_;
      float open_ = cutAt < 1e5 ? .62 * exp(-max(0., cutAt - vAt.y) / 5.5) : 0.; vec3 sum_;
      if (vSpot.x > 0.) sum_ = max((exp2(texture2D(dots_, vSpot).rgb * 7.6510518) - 1.) / 40., openSky(n_) * open_); // large surfaces: from the light picture
      else { float part = vLight.x * vLight.x * 1.5, lr = pow(max(vLight.z, 0.), 2.5) * 12., lb = pow(max(vLight.w, 0.), 2.5) * 12.;
        sum_ = openSky(n_) * max(part, open_) + vec3(1.035, 1., .965) * sunC_ * vLight.y * max(dot(n_, sunD_), 0.) + vec3(lr, .35 * lr + .85 * lb, lb); }
      if (p_.y < site_ && n_.y > .5) sum_ = max(sum_, openSky(n_) * vec3(1.45, 1.34, 1.18) * (1. - smoothstep(.004, .022, sum_.g)));
      if (cutAt < 1e5) sum_ = mix(sum_, sum_ / (1. + .9 * max(sum_.r - .35, 0.)), .8); // opened by the section: calmer floors, never burnt
      outgoingLight = finish(diffuseColor.rgb * sum_ * mix(1., evening, .6)); float q_ = lum_(outgoingLight); outgoingLight = mix(q_ * vec3(1.02, .99, 1.10), outgoingLight, .30 + .70 * smoothstep(.006, .05, q_)); } // the darkest parts stay grey-violet, not blue`];
