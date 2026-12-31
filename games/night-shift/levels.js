// levels.js — all levels, waves and tuning. Owner: Wilma.
// Exports (keep these names and shapes; main.js uses nothing else):
//   TUNING                      plain object of numbers (speeds, energy, timers, reaches)
//   floorCount()                number of floors before the roof (4)
//   floorInfo(index)            { index, name, length, start, end, dark, people, rush, walk, wander,
//                                 spills, spillValue, cups }  (index is clamped to the floor range)
//   floorIndexAt(pos)           floor index for a track position in metres (clamped)
//   trackLength()               total metres from the lobby to the roof (600)
//   spawnWave(fromPos, toPos, rand)
//                               returns new entities whose pos is in [fromPos, toPos):
//                               { kind:'employee', pos, x, amp, freq, phase, walk }
//                               { kind:'spill', pos, x, size, value }
//                               { kind:'cup', pos, x }
//                               rand is a function returning numbers in [0, 1).
// Extra (not used by main.js, used by the tests and the director):
//   waveInfo(pos)               { index, name, from, to, teaches } for a track position
//
// Layout. The track is 4 floors x 150 m. Six waves cut across the floors; each wave adds
// one new thing. The whole layout is built once from a fixed seed, so every run is the same
// and every spill, gap and cup can be checked before it ships. Because the plan is fixed, a
// bump-free path can be searched for offline: see the notes in the report for what was checked.

export const TUNING = {
  cruise: 10, // m/s, normal push (600 m at this speed takes 60 s)
  sprint: 16, // m/s while ArrowUp / W is held (costs energy)
  brake: 5, // m/s while ArrowDown / S is held
  boostMult: 1.3, // speed multiplier while coffee boost is active
  boostTime: 3, // seconds of boost per coffee
  stunSpeed: 0.4, // fraction of cruise speed right after a bump
  stunTime: 0.6, // seconds of stun after a bump
  lateral: 1.8, // corridor units per second sideways
  wallLimit: 0.9, // cart and sleepwalkers stay within +- this (corridor is -1..1)
  energyStart: 100,
  energyMax: 100,
  drainCruise: 1.4, // energy per second
  drainSprint: 2.8,
  drainBrake: 0.6,
  bumpCost: 16, // energy lost when the cart hits a sleepwalker
  spillEnergy: 0.5, // energy regained per spill mopped
  coffeeEnergy: 18, // energy regained per coffee
  sunriseSeconds: 50, // real seconds until sunrise (losing condition); cruising alone cannot make 600 m
  cleanReach: 0.9, // metres ahead / behind the cart for mopping
  cleanWidth: 0.36, // corridor units for mopping
  bumpReach: 0.8, // metres for a bump
  bumpWidth: 0.3, // corridor units for a bump
  comboWindow: 3, // seconds between mops that keeps the combo alive
  spawnAhead: 70, // metres spawned ahead of the cart
  camDepth: 3, // metres from the eye to the cart
  corridorHalf: 2.2, // metres from corridor centre to wall
};

// Per-floor tuning. "people", "rush", "spills" and "cups" are chances per 100 m.
// Floors set how dark and how fast; waves below decide what actually appears where.
const FLOORS = [
  { name: 'FLOOR 1 · SALES', length: 150, dark: 0.0, people: 1.4, rush: 0, walk: 0.8, wander: 0.15, spills: 9, spillValue: 50, cups: 0.9 },
  { name: 'FLOOR 2 · ACCOUNTS', length: 150, dark: 0.2, people: 2.2, rush: 0.2, walk: 1.1, wander: 0.22, spills: 10, spillValue: 75, cups: 0.7 },
  { name: 'FLOOR 3 · ARCHIVE', length: 150, dark: 0.4, people: 3.0, rush: 0.4, walk: 1.4, wander: 0.3, spills: 11, spillValue: 100, cups: 0.6 },
  { name: 'FLOOR 4 · EXECUTIVE', length: 150, dark: 0.6, people: 3.6, rush: 0.7, walk: 1.8, wander: 0.38, spills: 12, spillValue: 125, cups: 0.6 },
];

// Six waves on the 600 m track. "teaches" is what the player learns or has to use there.
const WAVES = [
  { name: 'LOBBY', from: 25, to: 110, teaches: 'steer, mop spills, first coffee' },
  { name: 'SPILL TRAIL', from: 110, to: 200, teaches: 'chain mops in a sweeping diagonal for combos' },
  { name: 'GAUNTLET', from: 200, to: 270, teaches: 'rush lines: find the one gap and take it' },
  { name: 'COFFEE RUN', from: 270, to: 340, teaches: 'thread a coffee between two sleepwalkers' },
  { name: 'WANDERERS', from: 340, to: 420, teaches: 'sleepwalkers sway wide; time your lane' },
  { name: 'ZIGZAG', from: 420, to: 520, teaches: 'gaps swap sides every 16 m; cross the corridor on time' },
  { name: 'ROOF RUN', from: 520, to: 600, teaches: 'dense crowd, last coffee, final spill trail' },
];

// Nothing spawns in the first metres so the first steps are calm.
const SAFE_START = 25;
const LANE_LIMIT = 0.85;
const SEED = 20240611;

const starts = [];
{
  let s = 0;
  for (const f of FLOORS) {
    starts.push(s);
    s += f.length;
  }
}

export function floorCount() {
  return FLOORS.length;
}

export function trackLength() {
  const last = FLOORS.length - 1;
  return starts[last] + FLOORS[last].length;
}

export function floorIndexAt(pos) {
  let index = 0;
  for (let i = 0; i < FLOORS.length; i++) if (pos >= starts[i]) index = i;
  return index;
}

export function floorInfo(index) {
  const i = Math.max(0, Math.min(FLOORS.length - 1, Math.floor(index)));
  const f = FLOORS[i];
  return { index: i, ...f, start: starts[i], end: starts[i] + f.length };
}

export function waveInfo(pos) {
  let index = 0;
  for (let i = 0; i < WAVES.length; i++) if (pos >= WAVES[i].from) index = i;
  return { index, ...WAVES[index] };
}

// Small seeded generator (mulberry32). Only used while the plan is built.
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clampLane = (x) => Math.max(-LANE_LIMIT, Math.min(LANE_LIMIT, x));

// Builds the whole fixed layout once. Entries are plain objects; spawnWave hands out copies.
function buildPlan() {
  const R = seeded(SEED);
  const out = [];
  const at = (p) => FLOORS[floorIndexAt(p)];
  const lane = () => (R() * 2 - 1) * LANE_LIMIT;

  // A sleepwalker. amp is how far it sways; freq is kept at 1.4 or more so the sway is readable.
  const walker = (pos, x, amp) => {
    const f = at(pos);
    out.push({
      kind: 'employee',
      pos,
      x: clampLane(x),
      amp: amp ?? f.wander * (0.7 + R() * 0.6),
      freq: 1.4 + R() * 1.2,
      phase: R() * Math.PI * 2,
      walk: f.walk * (0.8 + R() * 0.4),
    });
  };
  const spill = (pos, x) => {
    out.push({ kind: 'spill', pos, x: clampLane(x), size: 0.7 + R() * 0.5, value: at(pos).spillValue });
  };
  // Coffee sits off the centre line (|x| 0.4 to 0.5), out of the 0.36 reach from the middle lane.
  const cup = (pos, x) => {
    out.push({ kind: 'cup', pos, x: clampLane(x) });
  };

  // Random singles. rate(p) is chances per 100 m at p; minGap keeps neighbours apart.
  const scatter = (from, to, rate, minGap, make) => {
    let p = from + R() * 10;
    while (p < to) {
      const r = rate(p);
      if (r > 0) make(p);
      const mean = Math.max(minGap, 100 / Math.max(r, 1e-6));
      p += minGap + R() * 2 * (mean - minGap);
    }
  };

  // Four spills in a sweeping diagonal, 2.5 m apart, moving 0.4 lane units per step.
  const trail = (p, dir) => {
    for (let i = 0; i < 4; i++) spill(p + i * 2.5, -0.6 * dir + i * 0.4 * dir);
  };

  // A rush: sleepwalkers in a loose line with one gap. Every slot is at least 0.55 from the gap centre,
  // so the gap is at least 0.6 wide with the 0.3 bump margin on each side.
  const rush = (p, gap) => {
    const slots = [-0.75, -0.3, 0.3, 0.75].filter((s) => Math.abs(s - gap) >= 0.55);
    slots.forEach((s, i) => walker(p + i * 0.5, s, 0.04));
  };

  // A coffee bait: a sleepwalker on each side of the cup, with room to pass between them.
  const pair = (p, c) => {
    walker(p, c - 0.6, 0.03);
    walker(p + 0.2, c + 0.35, 0.03);
    cup(p + 0.1, c);
  };

  // 1 LOBBY. Calm. A few sleepwalkers, lots of spill, one coffee early.
  walker(50, 0.5, 0.1);
  scatter(25, 110, (p) => at(p).people * 3, 12, (p) => walker(p, lane()));
  scatter(25, 110, (p) => at(p).spills, 3, (p) => spill(p, lane()));
  cup(72, 0.5);

  // 2 SPILL TRAIL. Diagonal sweeps for combos; a few singles in between.
  [118, 140, 162, 184].forEach((p, i) => trail(p, i % 2 === 0 ? 1 : -1));
  scatter(110, 200, (p) => at(p).people * 0.3, 12, (p) => walker(p, lane()));
  cup(178, -0.5);

  // 3 GAUNTLET. Rush lines, one gap each. No random sleepwalkers here, so the gaps stay clean.
  [203, 224, 245, 264].forEach((p, i) => rush(p, [0.35, -0.45, 0.1, -0.2][i]));
  scatter(200, 270, (p) => at(p).spills * 0.5, 4, (p) => spill(p, lane()));

  // 4 COFFEE RUN. Each cup sits between two sleepwalkers. Take it or leave it.
  pair(288, 0.5);
  scatter(270, 340, (p) => at(p).people * 0.4, 16, (p) => walker(p, lane()));

  // 5 WANDERERS. Random sleepwalkers, and they sway further than before.
  scatter(340, 420, (p) => at(p).people * 4.6, 6, (p) => walker(p, lane()));
  scatter(340, 420, (p) => at(p).spills * 2.2, 4, (p) => spill(p, lane()));
  cup(384, -0.5);

  // 6 ZIGZAG. A rush every 16 m; the gap swaps sides every time.
  for (let i = 0; i < 6; i++) {
    const side = i % 2 === 0 ? 0.5 : -0.5;
    rush(424 + i * 16, side);
  }
  scatter(420, 520, (p) => at(p).spills * 0.6, 4, (p) => spill(p, lane()));
  cup(442, -0.5); // in the gap of the rush at 440
  cup(497, 0.5); // in the gap of the rush at 488

  // 7 ROOF RUN. Dense crowd, a rush before the last stretch, a last coffee and a final trail.
  rush(530, -0.4);
  rush(552, 0.4);
  cup(562, 0.5);
  trail(575, 1);
  trail(588, -1);
  scatter(520, 600, (p) => at(p).people * 1.5, 6, (p) => walker(p, lane()));
  scatter(520, 600, (p) => at(p).spills * 1.3, 4, (p) => spill(p, lane()));

  return out.filter((e) => e.pos >= SAFE_START && e.pos < trackLength()).sort((a, b) => a.pos - b.pos);
}

const PLAN = buildPlan();

// Entities whose track position is in [fromPos, toPos). The layout is fixed, so rand is not used
// for placement; it is accepted to keep the contract with main.js.
export function spawnWave(fromPos, toPos, rand = Math.random) { // eslint-disable-line no-unused-vars
  const out = [];
  for (const item of PLAN) {
    if (item.pos >= fromPos && item.pos < toPos) out.push({ ...item });
  }
  return out;
}

// Plan entries are read through spawnWave(0, trackLength()).
