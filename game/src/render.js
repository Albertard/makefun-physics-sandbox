// Tumbleworks renderer: paints the room, every body, dust and sparks, weld bolts and
// wind streaks, the ghost preview of the tool under the mouse, and the title / paused /
// results screens. One canvas, one fixed 1280x720 logical field scaled to the window.

import { FIELD, FONT, PALETTE } from './config.js';
import { boxCorners } from './physics.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_RESULTS = 'results';

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawSky(ctx, time) {
  const grad = ctx.createLinearGradient(0, 0, 0, FIELD.height);
  grad.addColorStop(0, PALETTE.skyTop);
  grad.addColorStop(1, PALETTE.skyBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);
  // Sun and sleepy hills, far behind the action.
  ctx.fillStyle = PALETTE.sun;
  ctx.beginPath();
  ctx.arc(1120, 90, 42, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 209, 102, 0.25)';
  ctx.beginPath();
  ctx.arc(1120, 90, 58, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(20, 30, 55, 0.55)';
  ctx.beginPath();
  ctx.moveTo(0, FIELD.groundY);
  ctx.quadraticCurveTo(320, 520, 640, FIELD.groundY);
  ctx.quadraticCurveTo(960, 560, 1280, FIELD.groundY);
  ctx.lineTo(1280, FIELD.height);
  ctx.lineTo(0, FIELD.height);
  ctx.closePath();
  ctx.fill();
  // Faint dotted grid, for judging distances while building.
  ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
  for (let x = 40; x < FIELD.width; x += 80) {
    for (let y = 40; y < FIELD.groundY; y += 80) {
      ctx.fillRect(x, y, 2, 2);
    }
  }
  void time;
}

function drawStatics(ctx, world) {
  for (const b of world.bodies) {
    if (!b.static) continue;
    if (b.label === 'ground') {
      ctx.fillStyle = PALETTE.dirt;
      ctx.fillRect(0, FIELD.groundY, FIELD.width, FIELD.height - FIELD.groundY);
      ctx.fillStyle = PALETTE.groundTop;
      ctx.fillRect(0, FIELD.groundY, FIELD.width, 10);
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      for (let x = 20; x < FIELD.width; x += 90) ctx.fillRect(x, FIELD.groundY + 22, 26, 6);
      continue;
    }
    if (b.label === 'wall' || b.label === 'ceiling') continue;
    if (b.label === 'platform') {
      ctx.fillStyle = PALETTE.platform;
      ctx.fillRect(b.x - b.w / 2, b.y - b.h / 2, b.w, b.h);
      ctx.fillStyle = PALETTE.platformEdge;
      ctx.fillRect(b.x - b.w / 2, b.y + b.h / 2 - 4, b.w, 4);
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      for (let x = b.x - b.w / 2 + 18; x < b.x + b.w / 2; x += 46) {
        ctx.beginPath();
        ctx.arc(x, b.y, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

function drawWheel(ctx, b) {
  ctx.fillStyle = b.color;
  ctx.beginPath();
  ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.strokeStyle = PALETTE.wheelHub;
  ctx.lineWidth = 4;
  for (let i = 0; i < 4; i += 1) {
    const a = b.angle + (i * Math.PI) / 2;
    ctx.beginPath();
    ctx.moveTo(b.x + Math.cos(a) * 8, b.y + Math.sin(a) * 8);
    ctx.lineTo(b.x + Math.cos(a) * (b.r - 6), b.y + Math.sin(a) * (b.r - 6));
    ctx.stroke();
  }
  ctx.fillStyle = PALETTE.wheelHub;
  ctx.beginPath();
  ctx.arc(b.x, b.y, 8, 0, Math.PI * 2);
  ctx.fill();
}

function drawBomb(ctx, b, time) {
  ctx.fillStyle = b.color;
  ctx.beginPath();
  ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 2;
  ctx.stroke();
  // Fuse with a flickering spark.
  const fx = b.x + b.r * 0.55;
  const fy = b.y - b.r * 0.75;
  ctx.strokeStyle = PALETTE.bombFuse;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(b.x + b.r * 0.3, b.y - b.r * 0.55);
  ctx.quadraticCurveTo(fx + 4, fy - 8, fx, fy);
  ctx.stroke();
  const flicker = 3 + Math.sin(time * 22) * 2;
  ctx.fillStyle = '#ffe66d';
  ctx.beginPath();
  ctx.arc(fx, fy, flicker, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = `bold 13px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('!', b.x, b.y + 1);
}

function drawBall(ctx, b) {
  const grad = ctx.createRadialGradient(b.x - b.r * 0.35, b.y - b.r * 0.4, b.r * 0.15, b.x, b.y, b.r);
  grad.addColorStop(0, 'rgba(255,255,255,0.55)');
  grad.addColorStop(0.35, b.color);
  grad.addColorStop(1, 'rgba(0,0,0,0.35)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.4)';
  ctx.lineWidth = 2;
  ctx.stroke();
}

function drawBoxBody(ctx, b) {
  const corners = boxCorners(b);
  ctx.beginPath();
  ctx.moveTo(corners[0].x, corners[0].y);
  for (let i = 1; i < 4; i += 1) ctx.lineTo(corners[i].x, corners[i].y);
  ctx.closePath();
  ctx.fillStyle = b.color;
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 2;
  ctx.stroke();
  if (b.label === 'plank') {
    // Wood grain along the plank.
    ctx.strokeStyle = 'rgba(0,0,0,0.25)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(corners[0].x + (corners[3].x - corners[0].x) * 0.5, corners[0].y + (corners[3].y - corners[0].y) * 0.5);
    ctx.lineTo(corners[1].x + (corners[2].x - corners[1].x) * 0.5, corners[1].y + (corners[2].y - corners[1].y) * 0.5);
    ctx.stroke();
  } else {
    // Crate cross.
    ctx.strokeStyle = 'rgba(0,0,0,0.22)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(corners[0].x, corners[0].y);
    ctx.lineTo(corners[2].x, corners[2].y);
    ctx.moveTo(corners[1].x, corners[1].y);
    ctx.lineTo(corners[3].x, corners[3].y);
    ctx.stroke();
  }
  // Tower parts carry a gold star so the goal reads at a glance.
  if (b.tower) {
    ctx.fillStyle = PALETTE.accent;
    ctx.beginPath();
    ctx.arc(b.x, b.y, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.font = `bold 8px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('★', b.x, b.y + 0.5);
  }
}

function drawBodies(ctx, world, time) {
  for (const b of world.bodies) {
    if (b.static) continue;
    if (b.kind === 'circle' && b.label === 'wheel') drawWheel(ctx, b);
    else if (b.label === 'bomb') drawBomb(ctx, b, time);
    else if (b.kind === 'circle') drawBall(ctx, b);
    else drawBoxBody(ctx, b);
    if (world.grabbed === b || world.weldPending === b) {
      ctx.strokeStyle = world.weldPending === b ? PALETTE.weld : PALETTE.accent;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(b.x, b.y, (b.kind === 'circle' ? b.r : Math.hypot(b.w, b.h) / 2) + 8, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}

/** A gold bolt between every welded pair, plus a dot at each anchor. */
function drawWelds(ctx, world) {
  for (const joint of world.joints) {
    const { a, b } = joint;
    ctx.strokeStyle = PALETTE.weld;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.fillStyle = PALETTE.weld;
    for (const anchor of joint.anchors) {
      const c = Math.cos(a.angle);
      const s = Math.sin(a.angle);
      const px = a.x + anchor.la.x * c - anchor.la.y * s;
      const py = a.y + anchor.la.x * s + anchor.la.y * c;
      ctx.beginPath();
      ctx.arc(px, py, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/** Fast pale streaks while a gust is blowing, drifting with the wind. */
function drawWind(ctx, world) {
  const wind = world.wind;
  if (!wind.active) return;
  const t = world.time;
  ctx.strokeStyle = 'rgba(168, 216, 255, 0.55)';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  for (let i = 0; i < 14; i += 1) {
    // A cheap deterministic drift: each streak's seed is its index, not the clock.
    const seed = (i * 97 + 13) % 100;
    const y = 60 + ((seed * 53 + t * 40) % 560);
    const span = 900;
    const x = ((seed * 211 + t * 620 * wind.dx) % span + span) % span + 40;
    const len = 46 + (seed % 5) * 12;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + len * wind.dx, y + len * wind.dy);
    ctx.stroke();
  }
  ctx.lineCap = 'butt';
}

function drawParticles(ctx, world) {
  for (const p of world.particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawGhost(ctx, ui) {
  if (!ui.mouse || ui.screen !== 'play' || ui.grabbed) return;
  const { x, y } = ui.mouse;
  if (y > FIELD.groundY - 4) return;
  ctx.globalAlpha = 0.45;
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  if (ui.tool === 'ball') {
    ctx.beginPath();
    ctx.arc(x, y, 22, 0, Math.PI * 2);
    ctx.fill();
  } else if (ui.tool === 'wheel') {
    ctx.beginPath();
    ctx.arc(x, y, 34, 0, Math.PI * 2);
    ctx.stroke();
  } else if (ui.tool === 'bomb') {
    ctx.beginPath();
    ctx.arc(x, y, 18, 0, Math.PI * 2);
    ctx.fill();
  } else if (ui.tool === 'box') {
    ctx.strokeRect(x - 28, y - 28, 56, 56);
  } else if (ui.tool === 'plank') {
    ctx.strokeRect(x - 66, y - 8, 132, 16);
  } else if (ui.tool === 'weld') {
    // A little gold bolt under the cursor: this tool joins, it never spawns.
    ctx.strokeStyle = PALETTE.weld;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(x - 9, y - 9);
    ctx.lineTo(x + 9, y + 9);
    ctx.moveTo(x + 9, y - 9);
    ctx.lineTo(x - 9, y + 9);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, 13, 0, Math.PI * 2);
    ctx.stroke();
  } else if (ui.tool === 'wind') {
    ctx.fillStyle = PALETTE.wind;
    ctx.font = `bold 22px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('»', x, y);
  }
  ctx.globalAlpha = 1;
}

function veil(ctx, alpha) {
  ctx.fillStyle = `rgba(10, 14, 26, ${alpha})`;
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = PALETTE.panel;
  roundRect(ctx, x, y, w, h, 16);
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelBorder;
  ctx.lineWidth = 2;
  ctx.stroke();
}

function centerText(ctx, text, y, font, color) {
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, FIELD.width / 2, y);
}

function drawTitle(ctx, world, best) {
  veil(ctx, 0.55);
  panel(ctx, 300, 40, 680, 300);
  centerText(ctx, 'TUMBLEWORKS', 100, `900 64px ${FONT}`, PALETTE.accent);
  centerText(ctx, 'A physics sandbox — build it, then break it.', 150, `20px ${FONT}`, PALETTE.text);
  centerText(ctx, `GOAL: topple the tower — ${world.toppled}/${world.towerTotal} blocks down`, 190, `bold 20px ${FONT}`, '#7ec850');
  centerText(ctx, '1-5 spawn parts  •  6 welds two parts  •  7 blows wind', 228, `17px ${FONT}`, PALETTE.muted);
  centerText(ctx, 'G flips gravity  •  Space pauses  •  R resets  •  C clears', 254, `17px ${FONT}`, PALETTE.muted);
  centerText(ctx, 'Bombs launch everything. Wheels roll. Planks stack.', 282, `17px ${FONT}`, PALETTE.muted);
  if (best > 0) centerText(ctx, `Best chaos score: ${best}`, 308, `bold 18px ${FONT}`, PALETTE.text);
  centerText(ctx, '— click or press Space to start —', best > 0 ? 330 : 318, `bold 20px ${FONT}`, PALETTE.accent);
}

function drawPaused(ctx) {
  veil(ctx, 0.5);
  centerText(ctx, 'PAUSED', 330, `900 56px ${FONT}`, PALETTE.text);
  centerText(ctx, 'Space or P to keep playing', 400, `20px ${FONT}`, PALETTE.muted);
}

function drawResults(ctx, world, best) {
  veil(ctx, 0.45);
  panel(ctx, 340, 150, 600, 330);
  const done = world.toppled >= world.towerTotal;
  centerText(ctx, done ? 'TOWER TOPPLED!' : 'RESULTS', 205, `900 44px ${FONT}`, done ? '#7ec850' : PALETTE.accent);
  centerText(ctx, `Chaos score: ${world.score}`, 268, `bold 26px ${FONT}`, PALETTE.text);
  centerText(ctx, `Tower blocks down: ${world.toppled} / ${world.towerTotal}`, 312, `20px ${FONT}`, PALETTE.text);
  centerText(ctx, `Parts in the room: ${world.bodies.filter((b) => !b.static).length}`, 348, `20px ${FONT}`, PALETTE.text);
  centerText(ctx, `Best chaos score: ${Math.max(best, world.score)}`, 384, `20px ${FONT}`, PALETTE.muted);
  centerText(ctx, 'Press R to build it again — and break it better.', 436, `17px ${FONT}`, PALETTE.accent);
}

export function createRenderer(canvas) {
  canvas.width = FIELD.width;
  canvas.height = FIELD.height;
  const ctx = canvas.getContext('2d');

  function fitCanvas() {
    const stage = canvas.parentElement;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const scale = Math.min(rect.width / FIELD.width, rect.height / FIELD.height);
    canvas.style.width = `${Math.floor(FIELD.width * scale)}px`;
    canvas.style.height = `${Math.floor(FIELD.height * scale)}px`;
  }

  function draw(world, screen, ui) {
    fitCanvas();
    ctx.save();
    if (world.shake > 0.5) {
      ctx.translate((Math.random() - 0.5) * world.shake, (Math.random() - 0.5) * world.shake);
    }
    drawSky(ctx, world.time);
    drawStatics(ctx, world);
    drawParticles(ctx, world);
    drawBodies(ctx, world, world.time);
    drawWelds(ctx, world);
    drawWind(ctx, world);
    drawGhost(ctx, { ...ui, screen });
    ctx.restore();

    // Gravity indicator, so a flipped world never confuses.
    if (world.gravitySign < 0) {
      ctx.fillStyle = PALETTE.danger;
      ctx.font = `bold 18px ${FONT}`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      ctx.fillText('GRAVITY: UP  (G to flip back)', FIELD.width - 16, 12);
    }
    // Wind indicator, so a gust never feels like a bug.
    if (world.wind.active) {
      ctx.fillStyle = PALETTE.wind;
      ctx.font = `bold 18px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(world.wind.dx >= 0 ? 'WIND: »»»' : 'WIND: «««', 16, 12);
    }
    if (screen === SCREEN_TITLE) drawTitle(ctx, world, ui.best);
    else if (screen === SCREEN_PAUSED) drawPaused(ctx);
    else if (screen === SCREEN_RESULTS) drawResults(ctx, world, ui.best);
    else if (screen === SCREEN_PLAY && world.time < 12) {
      ctx.fillStyle = 'rgba(244, 241, 222, 0.75)';
      ctx.font = `16px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillText('Click empty space to spawn • drag a part to move it • Shift-click deletes it', 16, FIELD.height - 12);
    }
  }

  return { draw };
}
