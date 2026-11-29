// Tumbleworks boot and the one loop: input is read every frame, the world advances in
// fixed 1/60 s steps (several in a slow frame, none in a fast one), and the renderer
// paints what is there. The game moves between four screens: title, play, paused and
// results. The HUD (toolbar and stats) lives in the page; the canvas draws the world.
//
// ?seed=N fixes the tower and the autopilot. ?shot=start|play|end (with &seed=N) stages
// that scene instead of running the loop, paints it twice and sets window.__shotReady
// for a screenshot.

import { BEST_KEY, FIELD, STEP, TOOLS } from './config.js';
import { createRandom } from './random.js';
import { clearScene, createWorld, dynamicCount, flipGravity, resetWorld, stepWorld } from './world.js';
import { ACTION_CLEAR, ACTION_FLIP, ACTION_PAUSE, ACTION_RESET, createInput } from './input.js';
import { createRenderer, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_RESULTS, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);

const toolButtons = [...document.querySelectorAll('[data-tool]')];
const partsEl = document.getElementById('stat-parts');
const fpsEl = document.getElementById('stat-fps');
const scoreEl = document.getElementById('stat-score');
const towerEl = document.getElementById('stat-tower');
const gravityEl = document.getElementById('stat-gravity');

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function markTool(tool) {
  for (const button of toolButtons) {
    const active = button.dataset.tool === tool;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  }
  const label = TOOLS[tool] ? TOOLS[tool].label : tool;
  status.textContent = `Tool: ${label}.`;
}

function updateHud(fps) {
  partsEl.textContent = String(dynamicCount(world));
  fpsEl.textContent = String(Math.round(fps));
  scoreEl.textContent = String(world.score);
  towerEl.textContent = `${world.toppled}/${world.towerTotal}`;
  gravityEl.textContent = world.gravitySign < 0 ? 'UP' : 'DOWN';
}

function runShot(name) {
  const scene = stageShot(name, world, seed);
  markTool('ball');
  updateHud(60);
  let painted = 0;
  function paint() {
    renderer.draw(world, scene.screen, { tool: 'ball', mouse: null, best: readBest(), grabbed: null });
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas, world, {
    onTool: (tool) => markTool(tool),
    onNotice: (message) => announce(message),
  });
  // The title promises "click or press Space to start": a canvas click starts
  // the game from the title (or results) screen, as Space does.
  canvas.addEventListener('mousedown', () => {
    if (screen === SCREEN_TITLE || screen === SCREEN_RESULTS) startGame();
  });
  for (const button of toolButtons) {
    button.addEventListener('click', () => input.setTool(button.dataset.tool));
  }
  document.getElementById('btn-flip').addEventListener('click', () => {
    flipGravity(world);
    status.textContent = `Gravity ${world.gravitySign < 0 ? 'up' : 'down'}.`;
  });
  document.getElementById('btn-pause').addEventListener('click', () => {
    input.actions |= ACTION_PAUSE;
  });
  document.getElementById('btn-clear').addEventListener('click', () => {
    input.actions |= ACTION_CLEAR;
  });

  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let fps = 60;
  let hudTimer = 0;

  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    screen = SCREEN_PLAY;
    announce('Playing. Build something, then break it.');
  }

  function showResults() {
    screen = SCREEN_RESULTS;
    if (world.score > best) {
      best = world.score;
      saveBest(best);
    }
    announce(`Results. Chaos score ${world.score}. Tower ${world.toppled} of ${world.towerTotal} down.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_FLIP) {
      flipGravity(world);
      announce(`Gravity ${world.gravitySign < 0 ? 'up' : 'down'}.`);
    }
    if (actions & ACTION_RESET) {
      resetWorld(world, createRandom(seed));
      screen = SCREEN_PLAY;
      announce('Fresh room. Build something, then break it.');
    }
    if (actions & ACTION_CLEAR) {
      clearScene(world);
      announce('Room cleared and rebuilt.');
    }
    if (actions & ACTION_PAUSE) {
      if (screen === SCREEN_TITLE || screen === SCREEN_RESULTS) startGame();
      else if (screen === SCREEN_PLAY) {
        screen = SCREEN_PAUSED;
        announce('Paused.');
      } else if (screen === SCREEN_PAUSED) {
        screen = SCREEN_PLAY;
        announce('Playing.');
      }
    }
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      // The tower settles behind the title while the player reads.
      stepWorld(world, STEP);
      return;
    }
    if (screen !== SCREEN_PLAY) return;
    stepWorld(world, STEP);
    if (world.toppled >= world.towerTotal && world.towerTotal > 0) showResults();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    fps = fps * 0.9 + (dt > 0 ? (1 / dt) * 0.1 : 60);
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      accumulator += dt;
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    hudTimer += dt;
    if (hudTimer > 0.25) {
      hudTimer = 0;
      updateHud(fps);
    }
    renderer.draw(world, screen, { tool: input.tool, mouse: input.mouse, best, grabbed: world.grabbed });
    if (screen === SCREEN_RESULTS && world.score > best) {
      best = world.score;
      saveBest(best);
    }
  }

  // Leaving the tab pauses a running game rather than letting the tower fall unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  markTool('ball');
  updateHud(60);
  announce('Tumbleworks. Click or press Space to start.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
