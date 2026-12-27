// Model files for each project's 3D viewer.
// Drop a file into the models/ folder with one of the names below. The first one that exists is used.
// GLB is listed first because it is usually much smaller than FBX. FBX works too.
// No file yet? The viewer shows a placeholder massing instead.
//
// units:     'auto' guesses from the size (mm, cm or m). Set 'mm', 'cm' or 'm' if the model looks huge or tiny.
// up:        'y' for most exports. Set 'z' if the model appears lying on its side.
// materials: 'clay' shows a white study-model look (consistent and light). 'original' keeps the exported colours/textures.
// ground:    street level in the model's own heights (m). Everything below it is hidden. Leave out to stand the model on its lowest point.
// turn:      degrees to turn the model, so its main facade shows in the Front view.
// shift:     metres to move the model. [0, 0, 0] = it already stands in the middle, on the street. size: its width, height, depth for the framing. below: how much of it is under the street.
// tint:      other colours for named materials in the model file. The file itself stays as exported.
// rooms:     the rooms behind the glass: height of every floor, how many rooms are lit, curtains and blinds (see js/evening.js).
// lamps:     lamps outside the building: [x, y, z, half size x, y, z, reach, strength], in metres of the model file.
// site:      ground surfaces below this height that carry no stored light at all get the open evening sky (see js/light.js).
// base:      seen from the street: the height below which nothing of the site is shown.
// facade:    the corners of the building on plan, in order around it: [x, z] in metres of the model file. For "Facade only" (see js/facade.js).
// mend:      small repairs and additions while the model loads (see js/mend.js).
// scale:     a few people and cars at true size (see js/scale-figures.js). Metres, measured from the middle of the model as it stands on screen.
export const MODELS = {
  '01': { files: ['models/01-residential-tower.glb', 'models/01-residential-tower.fbx'], units: 'm', up: 'y', materials: 'original', edges: false, explode: false, ground: 0, shift: [0, 0, 0], size: [49.02, 123.1, 66.426], below: 6.65,
    rooms: { floors: [0.2, 5.55, 8.75, 12.55, 15.75, 18.95, 22.15, 25.35, 30.75, 36.75, 41.75, 44.95, 48.15, 51.35, 54.55, 57.75, 60.95, 64.15, 67.35, 70.55, 73.75, 76.95, 80.15, 83.35, 86.55, 89.75, 92.95, 96.15, 99.35, 102.55, 105.85], left: [{ to: 12, on: 0.96, bay: 4.4, open: 1, veil: 0.84, power: 1.45 }, { to: 30, on: 0.84, bay: 3.4, open: 1, veil: 0.84, power: 1.3 }, { to: 105, on: 0.62, veil: 0.94, hang: 1, power: 1.2 }, { to: 200, on: 1, bay: 5, open: 1, veil: 0.6, power: 1.05 }] },
    lamps: [[-3, 5, 19.6, 11, 0.1, 0.5, 5, 1.1], [14.9, 3.2, 10, 0.1, 0.2, 5, 3.5, 0.12], [-9, 32.6, 15.6, 10, 0.1, 1.6, 7, -2.6], [-5, 36.2, 14, 7.5, 0.1, 3, 4.5, 0.7], [0, 111, 15, 6, 0.1, 2, 5, 0.8]],
    scale: { people: [[-5, 0.2, 22.6, 20, 0], [-4.1, 0.2, 22.2, 25, 0], [9.6, 0.05, 23.4, 200, 1]], cars: [[-11, 0.05, 23, -90, 'light']] } },
  '02': { files: ['models/02-hotel.glb', 'models/02-hotel.fbx'],
    mend: [{ from: 'solid', box: [1.9, 0, -42, 4.2, 24, 1], facing: [-1, 0, 0], light: [1, 0.9, 0, 0] }, { from: 'dark', box: [1.5, 53.7, 2.9, 1.9, 55.2, 19.7], to: 'solid', light: [0.6, 0, 0, 0] }, // the closed back wall, the inside of the parapet
      { drop: 'sign', box: [38, 6, 14, 40, 11.2, 20] }, { drop: 'dark', box: [38, 6, 14, 40, 11.2, 20] }, { frame: [39.62, 8.6, 16.85], size: [5.6, 5.2, 0.62], turn: 90 }, { pillow: [39.86, 8.6, 16.85], size: [3.7, 3.9], turn: 90 }, { pillow: [4.1, 51.25, 20.0], size: [3.8, 3.9] }], // two lit signs, plain: no name on them
    units: 'm', up: 'y', materials: 'original', edges: false, explode: false, shift: [0, 0, 0], site: 1.2, size: [90.313, 56.6, 69.961],
    rooms: { floors: [0.5, 5.5, 8.5, 11.5, 14.5, 17.55, 20.9, 24.2, 27.5, 30.8, 34.05, 37.4, 40.7, 43.95, 47.3, 50.55], left: [{ to: 5, on: 0.95, bay: 6, open: 1, veil: 0.7, power: 1.15 }, { to: 20, on: 0.85, bay: 5, open: 1, veil: 0.6 }, { to: 50, on: 0.62, veil: 0.94, hang: 0.4, power: 1.25 }, { to: 99, on: 0.9, bay: 5, open: 1, veil: 0.7 }] },
    lamps: [[16, 54.6, 20.4, 14, 0.05, 0.3, 3.4, 0.35], [39.8, 50.2, -1, 0.1, 0.05, 21, 3, 0.3], [35.5, 50.2, 20.2, 4, 0.05, 0.1, 3, 0.3], [16, 18, 20.2, 14, 0.1, 0.4, 3.6, 1.2], [16, 13.8, 21.8, 14, 0.05, 0.3, 7, 3.2], [-20.7, 14, 17.1, 17, 0.05, 0.2, 7, 0.9], [36.8, 17.2, -10.8, 0.2, 0.05, 20, 3.6, 1.6], [37.4, 13.9, -10.8, 0.4, 0.05, 20, 7, 3.2], [16, 5.4, 17, 15, 0.1, 5, 5.5, 2.2], [-20, 5.4, 12, 16, 0.1, 4, 5.5, 2]],
    scale: { people: [[17, 0.5, 24.9, 90, 0], [23, 0.5, 24.8, 0, 1], [23.9, 0.5, 25, -60, 1], [-13, 0.5, 23.4, -90, 0]], cars: [[27, 0, 31, 0, 'dark'], [4, 0, 30, 180, 'light']] } },
  '03': { files: ['models/03-institutional-hq.glb', 'models/03-institutional-hq.fbx'],
    mend: [{ from: 'solid', box: [-60, 2, -24.4, 60, 60, -24.2], facing: [0, 0, 1], light: [0.55, 0.3, 0, 0] }], // the inner side of the back wall
    units: 'm', up: 'y', materials: 'original', edges: false, explode: false, shift: [0, 0, 0], base: 3, site: 4.7, facade: [[-23.213, -20.775], [-23.213, 13.025], [10.287, 3.725], [20.987, -20.775]],
    rooms: { floors: [4.15, 9.2, 12.95, 17.65, 21.4, 25.25, 29.05, 32.8, 36.65, 40.4, 44.4, 48.4], left: [{ to: 9, on: 0.97, bay: 6, open: 1, veil: 0.8, power: 1.45 }, { to: 99, on: 0.76, bay: 6, open: 1, veil: 0.84, hang: 0.04, power: 1.35 }] },
    lamps: [[0, 8.6, 12, 22, 0.1, 4, 5, 0.6]],
    scale: { people: [[1.5, 3.31, 17.3, 80, 0], [2.6, 3.3, 17.6, 80, 0], [-9.4, 3.38, 17.6, -90, 0], [-17.6, 4.2, 14.6, 160, 1], [10.6, 3.11, 14.2, 40, 1]], cars: [[-13, 3.19, 21.6, 0, 'dark'], [5, 3.11, 22, 180, 'light']] } },
  '03-facade': { files: ['models/03-facade-shell.glb'], units: 'm', up: 'y', materials: 'original', edges: false, explode: false, shift: [-28.213, 4.25, -24.775], tint: { solid: '#e1dfdb', metal: '#dadad8' } }, // the old facade file: only the copies of options D, E and F use it. The website cuts the facade out of the model of 03 (js/facade.js)
  '04': { files: ['models/04-mixed-use.glb', 'models/04-mixed-use.fbx'], units: 'm', up: 'y', materials: 'original', edges: false, explode: false, shift: [0, 0, 0], site: 1.2,
    rooms: { floors: [0.5, 6.7, 11.2, 15.7, 20.2, 26.2, 30.2, 34.2, 38.2, 42.2, 46.2, 50.2, 54.2, 58.2, 62.2, 66.2, 70.2, 74.2, 78.2, 82.2, 86.2, 90.2, 94.2, 98.2, 102.2, 106.2, 110.2, 114.2, 120.1, 124.1, 128.1, 132.1, 136.1, 140.1, 144.1, 148.1, 152.1, 156.1, 160.1, 164.1], split: 1.5, left: [{ to: 25, on: 0.88, bay: 8, open: 1, veil: 0.6, power: 1.1 }, { own: 1, to: 34, on: 0.1, bay: 6.4, open: 2, veil: 0.6 }, { own: 1, to: 162, on: 0.93, bay: 6.4, open: 2, veil: 0.62, hang: 0.05, power: 1.05 }, { own: 1, to: 999, on: 0, bay: 6.4, open: 2, veil: 0.08 }], right: [{ to: 25, on: 0.78, bay: 8, open: 1, veil: 0.6, power: 1.1 }, { own: 1, to: 40, on: 0.35, bay: 7, open: 1, veil: 0.3 }, { own: 1, to: 113, on: 0.44, bay: 3.5, veil: 0.86, hang: 0.6, power: 1.1 }, { own: 1, to: 199, on: 0.8, bay: 6, open: 1, veil: 0.5 }] },
    lamps: [[-8, 6, -2, 46, 0.1, 15, 6.5, 3], [-8, 10.6, -2, 46, 0.1, 15, 4.6, 2.4], [-8, 15, -2, 46, 0.1, 15, 4.6, 2.4], [-8, 19.5, -2, 46, 0.1, 15, 4.6, 2.4], [-8, 25.4, -2, 44, 0.1, 13, 6, 1.6], [20, 115.4, 2, 14, 0.1, 6, 4.5, 0.8]],
    scale: { people: [[31, 0.5, 21.6, 90, 0], [32.2, 0.5, 22, 90, 0], [4, 0.5, 21.4, -90, 0], [47, 0.5, 20.4, 30, 1], [47.9, 0.5, 21, 210, 1]], cars: [[18, 0.5, 26.6, 0, 'light'], [-22, 0.5, 26.6, 0, 'dark']] } },
  '05': { files: ['models/05-house-extension.glb', 'models/05-house-extension.fbx'],
    mend: [{ from: 'metal', box: [-3.7, 3.1, -7.1, 2.95, 3.95, -2], to: 'wall', light: [0.95, 0.1, 0, 0] }, { from: 'metal', box: [-9, -0.2, 6.5, 9, 0.3, 10], to: 'tan', light: [0.8, 0.1, 0, 0] }], // the lower roof: the same off-white as the main roof. The pavement before the fence: no black strip
    units: 'm', up: 'y', materials: 'original', edges: false, explode: false, shift: [0, 0, 0],
    rooms: { floors: [0.3, 3.3], left: [{ to: 99, on: 0.8, bay: 3, veil: 0.94, hang: 0.7, power: 1.2 }] },
    lamps: [[-1.4, 3, 5.4, 2.6, 0.05, 0.2, 3.2, 1.5], [1.6, 5.4, 5.7, 0.9, 0.05, 0.1, 3, 1.7], [-1.6, 2.2, 7.9, 3.4, 0.05, 0.05, 1.8, 0.9], [4.2, 2.6, 0, 0.1, 0.05, 3.2, 3, 1.2]],
    scale: { street: false, people: [[3.6, 0.14, 7.75, 180, 1], [5.6, 0.14, 7.8, 100, 0]], cars: [[-2.4, 0.06, 9.5, 0, 'light']] } },
};
