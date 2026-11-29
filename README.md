# Tumbleworks — a physics sandbox

![Tumbleworks](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)
![Rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/Albertard/makefun-physics-sandbox/rank.svg)
![Reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/Albertard/makefun-physics-sandbox/reward.svg)

Entry for [Make the best physics sandbox game](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300) — build it, then break it.

## Play

Open `game/index.html` in a desktop browser (or `node serve.ts` and visit
http://localhost:8080). No network request, no build step, no library: the physics
engine is written for this game.

- **Spawn parts** from the toolbar (or keys 1–5): bouncy balls, wooden crates, long
  planks, big rolling wheels, and bombs.
- **Drag** any part to move it; **Shift-click** (or right-click) deletes it.
- **Weld (6):** click one part, then click a second part to bolt them together —
  the pair moves as one rigid lump. Great for carts and catapults.
- **Wind (7):** press and drag in the direction you want the gust to blow (longer
  drag, harder gust), or just hold **W** to blow toward the mouse.
- **G** flips gravity — the ceiling becomes the floor. **Space** pauses,
  **R** rebuilds the room, **C** clears it.
- **Goal:** topple the tower. Every gold-starred block you knock down scores 25;
  hard impacts add chaos points. Topple the whole tower and the results screen
  shows your score.

## How it works

- `game/src/physics.js` — a small 2D rigid-body engine: circles and rotating boxes,
  warm-started sequential-impulse solver with friction and restitution, positional
  correction, sleep for stable stacks, and weld joints that pin two bodies rigidly.
- `game/src/contacts.js` — the narrow phase: circle–circle / circle–box / box–box
  (SAT with face clipping) contact points the solver consumes.
- `game/src/world.js` — the room, the starter tower, bombs, dust, welds, wind, and
  the score.
- `game/src/input.js` — mouse (spawn / drag / delete) and keyboard.
- `game/src/render.js` — canvas drawing: sky, platforms, bodies, particles, ghost
  preview, and the title / paused / results screens.
- `game/src/shots.js` — the `?shot=start|play|end` scenes used for the screenshots.
- `game/src/config.js` — tuning and palette. `game/src/random.js` — seeded RNG.
- `game/src/main.js` — boot and the fixed 1/60 s loop.

Screenshots are staged deterministically: `?shot=start&seed=1` is the title over the
standing tower, `?shot=play&seed=1` is the tower mid-collapse, `?shot=end&seed=1`
is the results screen after a cart is launched skyward.
