// main.js — game loop, input and rules for Night Shift. Owner: Astrid.
// Talks to art.js, audio.js and levels.js only through their exported functions.
// window.game is plain JSON, rewritten every frame, and is read-only in practice:
// tests read a copy of it and never change it.

import * as art from './art.js';
import * as audio from './audio.js';
import * as levels from './levels.js';

const T = levels.TUNING;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
let W = 1;
let H = 1;
let DPR = 1;

function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  W = Math.max(1, window.innerWidth);
  H = Math.max(1, window.innerHeight);
  canvas.width = Math.floor(W * DPR);
  canvas.height = Math.floor(H * DPR);
  canvas.style.width = `${W}px`;
  canvas.style.height = `${H}px`;
}
addEventListener('resize', resize);
resize();

// Input: actions, not raw keys, so arrows and WASD both work.
const ACTIONS = {
  ArrowLeft: 'left', a: 'left', A: 'left',
  ArrowRight: 'right', d: 'right', D: 'right',
  ArrowUp: 'up', w: 'up', W: 'up',
  ArrowDown: 'down', s: 'down', S: 'down',
};
const held = new Set();
const touchHeld = new Set(); // actions from touch zones, see pointer handling below
const isHeld = (action) => held.has(action) || touchHeld.has(action);
addEventListener('keydown', (e) => {
  const action = ACTIONS[e.key];
  if (action) {
    held.add(action);
    e.preventDefault();
  }
  if (e.key === 'Enter' && !e.repeat) onEnter();
  if (!e.repeat && (e.key === 'p' || e.key === 'P')) togglePause();
  if (!e.repeat && (e.key === 'r' || e.key === 'R')) restartRun();
});
addEventListener('keyup', (e) => {
  const action = ACTIONS[e.key];
  if (action) held.delete(action);
});
addEventListener('blur', () => {
  held.clear();
  touchHeld.clear();
  if (state === 'playing') paused = true; // leaving the window pauses the shift
});

// Touch and mouse: the left third steers left, the right third steers right, the middle pushes
// and the bottom of the middle eases off. Tapping the title or an end screen starts or restarts.
const pointers = new Map(); // pointerId -> action
function zoneAction(x, y) {
  if (x < W / 3) return 'left';
  if (x > (2 * W) / 3) return 'right';
  return y > H * 0.75 ? 'down' : 'up';
}
function refreshTouch() {
  touchHeld.clear();
  for (const action of pointers.values()) touchHeld.add(action);
}
canvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (state === 'playing') {
    pointers.set(e.pointerId, zoneAction(e.clientX, e.clientY));
    refreshTouch();
  } else {
    onEnter();
  }
});
addEventListener('pointermove', (e) => {
  if (!pointers.has(e.pointerId)) return;
  pointers.set(e.pointerId, zoneAction(e.clientX, e.clientY));
  refreshTouch();
});
const releasePointer = (e) => {
  if (!pointers.delete(e.pointerId)) return;
  refreshTouch();
};
addEventListener('pointerup', releasePointer);
addEventListener('pointercancel', releasePointer);

// Game state.
let state = 'title'; // 'title' | 'playing' | 'won' | 'lost'
let reason = null; // null | 'energy' | 'sunrise' | 'roof'
let clock = 0; // animation clock, always running
let runTime = 0; // seconds of the current run
let score = 0;
let energy = T.energyStart;
let sunrise = T.sunriseSeconds;
let player = { x: 0, pos: 0, speed: T.cruise };
let employees = [];
let spills = [];
let cups = [];
let spawnedTo = 0;
let floor = 0;
let combo = 0;
let comboLeft = 0;
let cleaned = 0;
let bumps = 0;
let cupsTaken = 0;
let boostLeft = 0;
let stunLeft = 0;
let sprinting = false;
let banner = null; // { text, t }
let flash = 0;
let shake = 0;
let endT = 0;
let endBonus = 0;
let lastTick = -1;
let paused = false;

function togglePause() {
  if (state === 'playing') paused = !paused;
}

// R starts the shift again from the beginning, while a shift is running.
function restartRun() {
  if (state === 'playing') begin();
}

function spawn(from, to) {
  for (const item of levels.spawnWave(from, to, Math.random)) {
    if (item.kind === 'employee') employees.push(item);
    else if (item.kind === 'spill') spills.push(item);
    else if (item.kind === 'cup') cups.push(item);
  }
  spawnedTo = to;
}

function begin() {
  state = 'playing';
  paused = false;
  reason = null;
  runTime = 0;
  score = 0;
  energy = T.energyStart;
  sunrise = T.sunriseSeconds;
  player = { x: 0, pos: 0, speed: T.cruise };
  employees = [];
  spills = [];
  cups = [];
  spawnedTo = 0;
  floor = 0;
  combo = 0;
  comboLeft = 0;
  cleaned = 0;
  bumps = 0;
  cupsTaken = 0;
  boostLeft = 0;
  stunLeft = 0;
  sprinting = false;
  banner = { text: levels.floorInfo(0).name, t: 2.2 };
  flash = 0;
  shake = 0;
  endT = 0;
  endBonus = 0;
  lastTick = -1;
  spawn(0, T.spawnAhead);
  audio.setHum(true, 0);
}

function finish(kind, why) {
  state = kind;
  reason = why;
  endT = 0;
  sprinting = false;
  if (kind === 'won') {
    endBonus = Math.round(Math.max(0, sunrise)) * 10;
    score += endBonus;
    audio.playSfx('win');
  } else {
    audio.playSfx('lose');
  }
  audio.setHum(false);
}

function onEnter() {
  if (state === 'title') {
    audio.initAudio();
    audio.playSfx('start');
    begin();
  } else if ((state === 'won' || state === 'lost') && endT >= 0.8) {
    audio.initAudio();
    audio.playSfx('start');
    begin();
  }
}

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const multiplier = () => 1 + Math.min(3, Math.floor(combo / 3));

function update(dt) {
  clock += dt;
  if (flash > 0) flash = Math.max(0, flash - dt * 2);
  if (shake > 0) shake = Math.max(0, shake - dt * 2);
  if (banner) {
    banner.t -= dt;
    if (banner.t <= 0) banner = null;
  }
  if (state === 'won' || state === 'lost') {
    endT += dt;
    return;
  }
  if (state !== 'playing' || paused) return;

  runTime += dt;
  const steer = (isHeld('right') ? 1 : 0) - (isHeld('left') ? 1 : 0);
  sprinting = isHeld('up') && energy > 0 && stunLeft <= 0;
  const braking = isHeld('down') && !sprinting;

  let want = sprinting ? T.sprint : braking ? T.brake : T.cruise;
  if (stunLeft > 0) want = T.cruise * T.stunSpeed;
  else if (boostLeft > 0) want *= T.boostMult;
  player.speed += (want - player.speed) * Math.min(1, dt * 4);
  const step = player.speed * dt;
  player.pos += step;
  score += step;
  player.x = clamp(player.x + steer * T.lateral * dt, -T.wallLimit, T.wallLimit);

  const drain = sprinting ? T.drainSprint : braking ? T.drainBrake : T.drainCruise;
  energy = Math.max(0, energy - drain * dt);
  boostLeft = Math.max(0, boostLeft - dt);
  stunLeft = Math.max(0, stunLeft - dt);
  if (combo > 0) {
    comboLeft -= dt;
    if (comboLeft <= 0) combo = 0;
  }
  sunrise -= dt;
  if (sunrise > 0 && sunrise <= 10 && Math.ceil(sunrise) !== lastTick) {
    lastTick = Math.ceil(sunrise);
    audio.playSfx('warn');
  }

  if (player.pos + T.spawnAhead > spawnedTo) spawn(spawnedTo, player.pos + T.spawnAhead);

  // Sleepwalkers wander sideways and drift forward slowly.
  for (const e of employees) {
    e.x = clamp(e.x + Math.cos(runTime * e.freq + e.phase) * e.amp * dt * 2, -T.wallLimit, T.wallLimit);
    e.pos += e.walk * dt;
  }

  // Contacts. Each item is handled once and then removed.
  const reachAhead = (pos, reach) => Math.abs(pos - player.pos) < reach;
  for (const s of spills) {
    if (s.done || !reachAhead(s.pos, T.cleanReach) || Math.abs(s.x - player.x) > T.cleanWidth) continue;
    s.done = true;
    combo += 1;
    comboLeft = T.comboWindow;
    score += s.value * multiplier();
    energy = Math.min(T.energyMax, energy + T.spillEnergy);
    cleaned += 1;
    audio.playSfx('clean');
  }
  for (const c of cups) {
    if (c.done || !reachAhead(c.pos, T.cleanReach) || Math.abs(c.x - player.x) > T.cleanWidth) continue;
    c.done = true;
    cupsTaken += 1;
    boostLeft = T.boostTime;
    energy = Math.min(T.energyMax, energy + T.coffeeEnergy);
    score += 25;
    audio.playSfx('coffee');
  }
  for (const e of employees) {
    if (e.done || !reachAhead(e.pos, T.bumpReach) || Math.abs(e.x - player.x) > T.bumpWidth) continue;
    e.done = true;
    bumps += 1;
    energy = Math.max(0, energy - T.bumpCost);
    stunLeft = T.stunTime;
    combo = 0;
    comboLeft = 0;
    flash = 1;
    shake = 1;
    audio.playSfx('bump');
  }
  employees = employees.filter((e) => !e.done && e.pos - player.pos > -3);
  spills = spills.filter((s) => !s.done && s.pos - player.pos > -3);
  cups = cups.filter((c) => !c.done && c.pos - player.pos > -3);

  const fi = levels.floorIndexAt(player.pos);
  if (fi !== floor) {
    floor = fi;
    banner = { text: levels.floorInfo(fi).name, t: 2.2 };
    audio.playSfx('floor');
    audio.setHum(true, fi / 3);
  }

  if (player.pos >= levels.trackLength()) finish('won', 'roof');
  else if (energy <= 0) finish('lost', 'energy');
  else if (sunrise <= 0) {
    sunrise = 0;
    finish('lost', 'sunrise');
  }
}

// The nearest thing worth steering toward: a spill ahead, or a coffee when energy is low.
function target() {
  const ahead = (o) => o.pos - player.pos;
  const spill = spills.filter((s) => ahead(s) > -0.5).sort((a, b) => ahead(a) - ahead(b))[0];
  const cup = cups.filter((c) => ahead(c) > -0.5).sort((a, b) => ahead(a) - ahead(b))[0];
  const pick = energy < 35 && cup ? cup : spill || cup;
  if (!pick) return { kind: 'none', x: player.x, z: 0 };
  return { kind: pick.kind === 'cup' ? 'cup' : 'spill', x: round(pick.x), z: round(ahead(pick)) };
}

const round = (n) => Math.round(n * 1000) / 1000;
const visibleZ = (o) => o.pos - player.pos > -2 && o.pos - player.pos < T.spawnAhead + 4;

// Plain JSON snapshot for tests and the director. Rebuilt every frame.
function publish() {
  const fl = levels.floorInfo(floor);
  window.game = {
    state,
    reason,
    score: Math.floor(score),
    level: floor + 1,
    floorName: fl.name,
    dark: fl.dark,
    energy: round(energy),
    energyMax: T.energyMax,
    sunrise: round(sunrise),
    sunriseTotal: T.sunriseSeconds,
    time: round(runTime),
    distance: round(player.pos),
    trackLength: levels.trackLength(),
    speed: round(player.speed),
    combo,
    multiplier: multiplier(),
    cleaned,
    bumps,
    cupsTaken,
    boost: boostLeft > 0,
    stunned: stunLeft > 0,
    sprinting,
    paused,
    muted: audio.isMuted(),
    player: {
      x: round(player.x),
      z: 0,
      pos: round(player.pos),
      speed: round(player.speed),
      sprinting,
      boost: boostLeft > 0,
      stunned: stunLeft > 0,
    },
    target: target(),
    employees: employees.filter(visibleZ).map((e) => ({ x: round(e.x), z: round(e.pos - player.pos) })),
    spills: spills.filter(visibleZ).map((s) => ({ x: round(s.x), z: round(s.pos - player.pos), value: s.value })),
    cups: cups.filter(visibleZ).map((c) => ({ x: round(c.x), z: round(c.pos - player.pos) })),
  };
}

function view() {
  const fl = levels.floorInfo(floor);
  return {
    clock,
    camDepth: T.camDepth,
    corridorHalf: T.corridorHalf,
    trackLength: levels.trackLength(),
    distance: player.pos,
    floor: { index: floor, name: fl.name, dark: fl.dark },
    dark: fl.dark,
    sunrise,
    sunriseTotal: T.sunriseSeconds,
    sunProgress: 1 - sunrise / T.sunriseSeconds,
    energy,
    energyMax: T.energyMax,
    score: Math.floor(score),
    combo,
    multiplier: multiplier(),
    boost: boostLeft > 0,
    boostLeft,
    sprint: sprinting,
    stunned: stunLeft > 0,
    paused,
    muted: audio.isMuted(),
    shake,
    flash,
    banner,
    player: { x: player.x, speed: player.speed },
    employees: employees.filter(visibleZ).map((e) => ({ x: e.x, z: e.pos - player.pos, phase: e.phase })),
    spills: spills.filter(visibleZ).map((s) => ({ x: s.x, z: s.pos - player.pos, size: s.size, value: s.value })),
    cups: cups.filter(visibleZ).map((c) => ({ x: c.x, z: c.pos - player.pos })),
  };
}

function endView() {
  return {
    state,
    reason,
    score: Math.floor(score),
    level: floor + 1,
    cleaned,
    bonus: endBonus,
    endT,
    clock,
  };
}

function draw() {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  if (state === 'title') {
    art.drawTitle(ctx, W, H, clock);
    return;
  }
  art.drawGame(ctx, W, H, view());
  if (state === 'won' || state === 'lost') art.drawEnd(ctx, W, H, endView());
}

let last = performance.now();
function frame(now) {
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  update(dt);
  draw();
  publish();
  requestAnimationFrame(frame);
}

publish();
requestAnimationFrame((now) => {
  last = now;
  requestAnimationFrame(frame);
});
