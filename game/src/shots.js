// The screenshot scenes behind ?shot=start|play|end. Each one plays the real rules
// forward from a fresh world for a fixed number of steps, steered by a simple autopilot
// (drop balls on the tower, light a bomb under it, launch a cart), so the frame is what
// a short game really looks like — and the same seed always gives the same frame.

import { STEP } from './config.js';
import { createRandom } from './random.js';
import { detonateBomb, resetWorld, spawnBody, spawnCart, startWind, stepWorld, stopWind, weldBodies } from './world.js';
import { SCREEN_PLAY, SCREEN_RESULTS, SCREEN_TITLE } from './render.js';

const START_SECONDS = 5;
const PLAY_SECONDS = 11;
const END_SECONDS = 21.95;

/** Drop a ball from the sky over the tower, alternating sides so the hits spread out. */
function dropBall(world, stepIndex) {
  const side = stepIndex % 2 === 0 ? -1 : 1;
  const x = 640 + side * (60 + world.random() * 160);
  spawnBody(world, 'ball', x, 50);
}

/** Light a bomb at the tower's foot; it goes off on its own fuse. */
function plantBomb(world, x, y) {
  spawnBody(world, 'bomb', x, y);
}

function runSeconds(world, seconds, pilot) {
  const steps = Math.round(seconds / STEP);
  for (let index = 0; index < steps; index += 1) {
    if (pilot) pilot(index * STEP);
    stepWorld(world, STEP);
  }
}

/**
 * Set `world` to the named scene (start, play or end; any other name is start) and
 * return the screen to draw over it.
 */
export function stageShot(name, world, seed) {
  resetWorld(world, createRandom(seed));
  if (name !== 'play' && name !== 'end') {
    runSeconds(world, START_SECONDS, null);
    return { screen: SCREEN_TITLE };
  }
  const playSeconds = name === 'end' ? END_SECONDS : PLAY_SECONDS;
  let ballCount = 0;
  let bombAt8 = false;
  let bombAt14 = false;
  let bombAt17 = false;
  let cartLaunched = false;
  let welded = false;
  let windOn = false;
  let windOff = false;
  runSeconds(world, playSeconds, (t) => {
    if (t > 1 && t < 11 && Math.floor(t / 1.2) > ballCount) {
      ballCount = Math.floor(t / 1.2);
      dropBall(world, ballCount);
    }
    if (!welded && t >= 2) {
      welded = true;
      // Bolt the two starter balls together: they roll off as one welded pair.
      const balls = world.bodies.filter((b) => b.label === 'ball').slice(0, 2);
      if (balls.length === 2) weldBodies(world, balls[0], balls[1], (balls[0].x + balls[1].x) / 2, (balls[0].y + balls[1].y) / 2);
    }
    if (!windOn && t >= 6) {
      windOn = true;
      // A gust from the left shoves everything right for three seconds.
      startWind(world, 1, 0, 1800);
    }
    if (!windOff && t >= 9) {
      windOff = true;
      stopWind(world);
    }
    if (!bombAt8 && t >= 8) {
      bombAt8 = true;
      plantBomb(world, 640, 600);
    }
    if (!bombAt14 && t >= 14) {
      bombAt14 = true;
      plantBomb(world, 560, 520);
    }
    if (!bombAt17 && t >= 17) {
      bombAt17 = true;
      // A third charge at the tower's other foot: the base row goes too.
      plantBomb(world, 720, 600);
    }
    if (name === 'end' && !cartLaunched && t >= 21) {
      cartLaunched = true;
      // Launch the cart on the far right, clear of the results panel and the
      // platform above it: a plank with two wheels parked on the ground, blown
      // skyward by a bomb underneath it. The bomb's fuse fires at ~21.9 s and
      // the frame lands ~0.25 s after the blast, with the cart just airborne.
      const cart = spawnCart(world, 1050, 600);
      void cart;
      plantBomb(world, 1050, 645);
    }
  });
  // Any bomb still ticking when the curtain falls goes off now, so the end frame
  // catches the cart mid-flight instead of a fuse still burning.
  for (const bomb of [...world.bodies].filter((b) => b.label === 'bomb')) detonateBomb(world, bomb);
  if (name === 'end') {
    // A short breath after the last blast: the cart is near its apex, the tower down.
    runSeconds(world, 0.2, null);
    return { screen: SCREEN_RESULTS };
  }
  return { screen: SCREEN_PLAY };
}
