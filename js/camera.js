// The camera of the 3D models. low 1 = seen from the street with a long lens, upright lines stay upright (the contents page of the booklet). low 0 = from above, in the surroundings.
// span: how many metres the square picture shows at the middle of the building. Between the two the camera rises without a jump.
// floor: the height of the pavement in the model. The street view stands on it. Below it the ground would be seen from underneath, and the building would float.
export const FLOOR = { '03': 3.1, '05': 0.13 };
export function pose(c, h, span, yaw, pitch, low = 0, floor = 0, lens = 20, far = 9) {
  const half = (lens + (far - lens) * low) * Math.PI / 360, d = span / 2 / Math.tan(half), eye = floor + Math.max(1.6, h * 0.035), street = Math.asin((eye - h / 2) / d), up = pitch + (street - pitch) * low, tilt = pitch * (1 - low);
  const y = h / 2 + Math.sin(up) * d, r = Math.cos(up) * d; c.fov = half * 360 / Math.PI; c.position.set(Math.sin(yaw) * r, y, Math.cos(yaw) * r);
  c.lookAt(c.position.x - Math.sin(yaw) * Math.cos(tilt), y - Math.sin(tilt), c.position.z - Math.cos(yaw) * Math.cos(tilt)); c.far_ = d; c.rise = Math.tan(tilt - up) / Math.tan(half); return d;
}
export function slide(c, k = 1) { if (!c.rise) return; c.projectionMatrix.elements[9] += c.rise * k; c.projectionMatrixInverse.copy(c.projectionMatrix).invert(); } // moves the picture, not the camera, so the middle of the building stays in the middle
