// Tumbleworks input: mouse and keyboard. Left-click spawns the selected tool where it
// lands, or grabs a body to drag it; Shift-click or right-click deletes a body; keys
// 1-7 pick a tool, G flips gravity, Space or P pauses, R resets, C clears the room.
//
// Two tools behave differently from the spawners:
// - Weld (6): click one part to pick it up in the bolt gun, then click a second part
//   to bolt the two together rigidly. Clicking the same part again cancels.
// - Wind (7): press and drag in the direction you want the gust to blow; the longer
//   the drag, the harder it blows. Holding W blows toward the mouse instead.

import { FIELD, TOOLS, WIND } from './config.js';
import { bodyAt, isWelded, removeBody, spawnBody, flipGravity, startWind, stopWind, weldBodies } from './world.js';

export const ACTION_PAUSE = 1;
export const ACTION_RESET = 2;
export const ACTION_CLEAR = 4;
export const ACTION_FLIP = 8;

export function createInput(canvas, world, hooks) {
  const input = {
    tool: 'ball',
    actions: 0,
    mouse: { x: 0, y: 0, down: false },
    windKey: false,
    windDrag: null,
  };

  function toLogical(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * FIELD.width,
      y: ((event.clientY - rect.top) / rect.height) * FIELD.height,
    };
  }

  function setTool(tool) {
    if (!TOOLS[tool]) return;
    input.tool = tool;
    world.weldPending = null;
    hooks.onTool(tool);
  }

  /** Weld click: first click arms the bolt gun, second click bolts the pair. */
  function clickWeld(p) {
    const hit = bodyAt(world, p.x, p.y);
    if (!hit) {
      world.weldPending = null;
      return;
    }
    if (!world.weldPending) {
      world.weldPending = hit;
      hooks.onNotice?.(`Weld: picked ${hit.label}. Click a second part to bolt them together.`);
      return;
    }
    const first = world.weldPending;
    world.weldPending = null;
    if (hit === first) return;
    if (isWelded(world, first, hit)) {
      hooks.onNotice?.('Those two are already welded together.');
      return;
    }
    const mx = (first.x + hit.x) / 2;
    const my = (first.y + hit.y) / 2;
    const joint = weldBodies(world, first, hit, mx, my);
    hooks.onNotice?.(joint ? 'Welded! The two parts now move as one.' : 'Too far apart to weld — drag them closer first.');
  }

  function updateDragWind(p) {
    const start = input.windDrag;
    if (!start) return;
    const dx = p.x - start.x;
    const dy = p.y - start.y;
    const len = Math.hypot(dx, dy);
    if (len < WIND.minDrag) {
      stopWind(world);
      return;
    }
    const strength = Math.min(1, len / WIND.maxDrag);
    startWind(world, dx, dy, WIND.maxAccel * (0.35 + 0.65 * strength));
  }

  canvas.addEventListener('mousedown', (event) => {
    const p = toLogical(event);
    input.mouse = { x: p.x, y: p.y, down: true };
    if (event.button === 2) {
      const hit = bodyAt(world, p.x, p.y);
      if (hit) removeBody(world, hit);
      return;
    }
    if (event.button !== 0) return;
    if (event.shiftKey) {
      const hit = bodyAt(world, p.x, p.y);
      if (hit) removeBody(world, hit);
      return;
    }
    if (input.tool === 'weld') {
      clickWeld(p);
      return;
    }
    if (input.tool === 'wind') {
      input.windDrag = { x: p.x, y: p.y };
      return;
    }
    const hit = bodyAt(world, p.x, p.y);
    if (hit) {
      world.grabbed = hit;
      world.grabTarget = { x: p.x, y: p.y };
    } else {
      spawnBody(world, input.tool, p.x, p.y);
    }
  });

  canvas.addEventListener('mousemove', (event) => {
    const p = toLogical(event);
    input.mouse = { x: p.x, y: p.y, down: input.mouse.down };
    if (world.grabbed) world.grabTarget = { x: p.x, y: p.y };
    if (input.windDrag) updateDragWind(p);
  });

  window.addEventListener('mouseup', () => {
    input.mouse.down = false;
    world.grabbed = null;
    world.grabTarget = null;
    if (input.windDrag) {
      input.windDrag = null;
      if (!input.windKey) stopWind(world);
    }
  });

  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  window.addEventListener('keydown', (event) => {
    if (event.repeat) return;
    const key = event.key.toLowerCase();
    if (key === '1') setTool('ball');
    else if (key === '2') setTool('box');
    else if (key === '3') setTool('plank');
    else if (key === '4') setTool('wheel');
    else if (key === '5') setTool('bomb');
    else if (key === '6') setTool('weld');
    else if (key === '7') setTool('wind');
    else if (key === 'w') {
      // Hold W: a gust toward the mouse's side of the room.
      input.windKey = true;
      startWind(world, input.mouse.x >= FIELD.width / 2 ? 1 : -1, 0, WIND.keyAccel);
    } else if (key === 'g') input.actions |= ACTION_FLIP;
    else if (key === ' ') {
      event.preventDefault();
      input.actions |= ACTION_PAUSE;
    } else if (key === 'p' || key === 'escape') input.actions |= ACTION_PAUSE;
    else if (key === 'r') input.actions |= ACTION_RESET;
    else if (key === 'c') input.actions |= ACTION_CLEAR;
  });

  window.addEventListener('keyup', (event) => {
    if (event.key.toLowerCase() === 'w') {
      input.windKey = false;
      if (!input.windDrag) stopWind(world);
    }
  });

  input.setTool = setTool;

  /** Actions queued since the last call, as a bit mask. */
  input.takeActions = () => {
    const taken = input.actions;
    input.actions = 0;
    return taken;
  };

  return input;
}
