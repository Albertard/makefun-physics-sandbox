// Tumbleworks: every tuning number and colour in one place. The playfield is a fixed
// 1280x720 logical area; the renderer scales it to the window, so no rule below depends
// on the screen size.

export const FIELD = { width: 1280, height: 720, groundY: 660 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Solver passes per step: more passes make stacks steadier. */
export const SOLVER_ITERATIONS = 8;

/** Weld-joint passes per step (welds converge faster than contacts, so fewer suffice). */
export const WELD_ITERATIONS = 4;

export const GRAVITY = 1400;
export const MAX_BODIES = 120;
export const MAX_PARTICLES = 240;

export const TOOLS = {
  ball: { key: '1', label: 'Ball', hint: 'Bouncy ball' },
  box: { key: '2', label: 'Box', hint: 'Wooden crate' },
  plank: { key: '3', label: 'Plank', hint: 'Long beam' },
  wheel: { key: '4', label: 'Wheel', hint: 'Big rolling wheel' },
  bomb: { key: '5', label: 'Bomb', hint: 'Boom! Knocks everything flying' },
  weld: { key: '6', label: 'Weld', hint: 'Click two parts to bolt them together' },
  wind: { key: '7', label: 'Wind', hint: 'Drag to blow a gust that way (or hold W)' },
};

export const SPAWN = {
  ballRadius: 22,
  boxSize: 56,
  plankWidth: 132,
  plankHeight: 16,
  wheelRadius: 34,
  bombRadius: 18,
  bombFuse: 0.9,
  bombRadiusPx: 230,
  bombPower: 5200,
  bombLift: 2400,
};

/** Wind: how hard a gust pushes, as acceleration (px/s^2) at full drag. */
export const WIND = {
  maxAccel: 2600,
  keyAccel: 1800,
  minDrag: 24,
  maxDrag: 260,
};

/** Weld: how far apart two parts may be and still bolt together. */
export const WELD = {
  maxCentreDistance: 420,
  anchorSpread: 40,
};

export const PALETTE = {
  skyTop: '#1d2b4a',
  skyBottom: '#3d5a80',
  sun: '#ffd166',
  ground: '#5b4636',
  groundTop: '#7ec850',
  dirt: '#4a382c',
  platform: '#b08954',
  platformEdge: '#8a6a3e',
  ball: '#ef476f',
  ballAlt: '#06d6a0',
  box: '#f4a261',
  boxAlt: '#e76f51',
  plank: '#c98f4e',
  wheel: '#2b2d42',
  wheelHub: '#ffd166',
  bomb: '#22223b',
  bombFuse: '#ff9f1c',
  weld: '#ffd166',
  wind: '#a8d8ff',
  particle: '#d9c9a3',
  panel: 'rgba(16, 20, 32, 0.82)',
  panelBorder: '#3d5a80',
  text: '#f4f1de',
  muted: '#a8b2c1',
  accent: '#ffd166',
  danger: '#ef476f',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'tumbleworks.best';
