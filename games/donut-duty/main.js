// main.js: loop, input, rules, state. Owner: Milo.
// Reaches art.js, audio.js and levels.js only through their exported functions.
import { drawFrame } from "./art.js";
import { play, unlock } from "./audio.js";
import { LIVES, TUNING, WIN_SCORE, waveConfig, waveFor } from "./levels.js";
import { createImpacts } from "./vendor/impacts.js";

// World units. Everything is drawn in a 960 x 540 world, letterboxed into the window.
const W = 960;
const H = 540;
const FLOOR = 520;
const EDGE = 72; // tray centre never closer than this to a side
const PIG_Y = 480; // pig centre
const PIG_W = 72;
const PIG_H = 80;
const TRAY_Y = 418; // tray centre
const TRAY_W = 124;
const TRAY_H = 12;
const TRAY_TOP = TRAY_Y - TRAY_H / 2;
const TRAY_BOT = TRAY_Y + TRAY_H / 2;
const DONUT_R = 18;
const STAPLER_W = 46;
const STAPLER_H = 26;

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const fx = createImpacts({ gravity: 1400, floor: FLOOR, scale: 40, max: 400, maxStains: 120 });
const view = { dpr: 1, scale: 1, ox: 0, oy: 0 };
const held = new Set();
const GAME_KEYS = new Set(["ArrowLeft", "ArrowRight", "KeyA", "KeyD", "Space", "ArrowUp", "ArrowDown"]);
let blood = true; // title setting: blood on, or goo
let s = run("title");

function run(state) {
  return {
    state,
    t: 0,
    score: 0,
    wave: 1,
    lives: LIVES,
    px: W / 2,
    donuts: [],
    staplers: [],
    spawnD: 0.6,
    spawnS: 1.4,
    hurt: 0,
    hitstop: 0,
    shake: 0,
    banner: "",
    bannerT: 0,
  };
}

const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

function announce(wave) {
  s.banner = `WAVE ${wave} · ${waveConfig(wave).name}`;
  s.bannerT = TUNING.bannerSeconds;
}

function start() {
  if (s.state === "playing") return;
  unlock();
  s = run("playing");
  announce(1);
  play("start");
}

function hitStapler(st) {
  s.lives -= 1;
  s.hurt = 0.25;
  s.shake = TUNING.shake;
  s.hitstop = TUNING.hitStopMs / 1000;
  play("hit");
  fx.burst(blood ? "blood" : "goo", { x: st.x, y: st.y }, { count: 40, toward: { x: st.x < s.px ? -1 : 1, y: -1 }, speed: 6 });
  if (s.lives <= 0) {
    s.state = "lost";
    play("lose");
  }
}

function update(dt) {
  s.t += dt;
  s.hurt = Math.max(0, s.hurt - dt);
  s.bannerT = Math.max(0, s.bannerT - dt);
  s.shake *= Math.exp(-dt * 14);
  if (s.shake < 0.05) s.shake = 0;
  if (s.state !== "playing") return;

  const dir =
    (held.has("ArrowRight") || held.has("KeyD") ? 1 : 0) - (held.has("ArrowLeft") || held.has("KeyA") ? 1 : 0);
  s.px = clamp(s.px + dir * TUNING.pigSpeed * dt, EDGE, W - EDGE);

  const cfg = waveConfig(s.wave);
  s.spawnD -= dt;
  if (s.spawnD <= 0) {
    s.donuts.push({ x: rand(EDGE, W - EDGE), y: -DONUT_R, vy: rand(cfg.donutSpeed[0], cfg.donutSpeed[1]) });
    s.spawnD = cfg.donutEvery * rand(0.8, 1.2);
  }
  s.spawnS -= dt;
  if (s.spawnS <= 0) {
    s.staplers.push({ x: rand(EDGE, W - EDGE), y: -STAPLER_H, vy: rand(cfg.staplerSpeed[0], cfg.staplerSpeed[1]) });
    s.spawnS = cfg.staplerEvery * rand(0.8, 1.2);
  }

  for (const d of s.donuts) d.y += d.vy * dt;
  for (const st of s.staplers) st.y += st.vy * dt;

  const donuts = [];
  for (const d of s.donuts) {
    if (d.y + DONUT_R >= TRAY_TOP && d.y <= TRAY_BOT && Math.abs(d.x - s.px) <= TRAY_W / 2) {
      s.score += 1;
      play("catch");
      fx.burst("sparks", { x: d.x, y: TRAY_TOP }, { count: 8, toward: { x: 0, y: -1 }, speed: 4 });
    } else if (d.y - DONUT_R <= H) donuts.push(d); // a missed donut just falls away
  }
  s.donuts = donuts;

  const staplers = [];
  let hit = null;
  for (const st of s.staplers) {
    const reachesTray = st.y + STAPLER_H / 2 >= TRAY_TOP && st.y - STAPLER_H / 2 <= FLOOR;
    if (!hit && reachesTray && Math.abs(st.x - s.px) <= PIG_W / 2 + STAPLER_W / 2 - 4) hit = st;
    else if (st.y - STAPLER_H / 2 <= H) staplers.push(st);
  }
  s.staplers = staplers;
  if (hit) hitStapler(hit);

  if (s.state !== "playing") return;
  if (s.score >= WIN_SCORE) {
    s.state = "won";
    play("win");
    return;
  }
  const wave = waveFor(s.score);
  if (wave !== s.wave) {
    s.wave = wave;
    announce(wave);
    play("wave");
  }
}

// The read-only state for tests: plain JSON, rebuilt every frame.
function snapshot() {
  let low = null;
  // The donut the tray can still reach: lowest one not yet past the tray.
  for (const d of s.donuts) if (d.y <= TRAY_BOT && (!low || d.y > low.y)) low = d;
  return {
    state: s.state,
    t: s.t,
    score: s.score,
    level: s.wave,
    wave: s.wave,
    goal: waveConfig(s.wave).goal,
    winScore: WIN_SCORE,
    lives: s.lives,
    maxLives: LIVES,
    blood,
    banner: s.bannerT > 0 ? s.banner : "",
    hurt: s.hurt,
    shake: s.shake,
    hitstop: s.hitstop,
    player: { x: s.px, y: PIG_Y, w: PIG_W, h: PIG_H },
    tray: { x: s.px, y: TRAY_Y, w: TRAY_W, h: TRAY_H },
    target: low ? { x: low.x, y: low.y } : { x: s.px, y: PIG_Y },
    donuts: s.donuts.map((d) => ({ x: d.x, y: d.y, r: DONUT_R })),
    staplers: s.staplers.map((st) => ({ x: st.x, y: st.y, w: STAPLER_W, h: STAPLER_H })),
  };
}

function layout() {
  view.dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(window.innerWidth * view.dpr);
  canvas.height = Math.round(window.innerHeight * view.dpr);
  view.scale = Math.min(window.innerWidth / W, window.innerHeight / H);
  view.ox = (window.innerWidth - W * view.scale) / 2;
  view.oy = (window.innerHeight - H * view.scale) / 2;
}

function render() {
  const snap = snapshot();
  window.game = snap;
  const d = view.dpr;
  ctx.setTransform(d, 0, 0, d, 0, 0);
  ctx.fillStyle = "#0d140f";
  ctx.fillRect(0, 0, window.innerWidth, window.innerHeight);
  const k = view.scale * d;
  ctx.setTransform(k, 0, 0, k, view.ox * d, view.oy * d);
  const sh = s.shake;
  ctx.translate(sh ? (Math.random() * 2 - 1) * sh : 0, sh ? (Math.random() * 2 - 1) * sh : 0);
  drawFrame(ctx, snap, fx);
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (s.hitstop > 0) s.hitstop = Math.max(0, s.hitstop - dt); // freeze the simulation, keep drawing
  else {
    update(dt);
    fx.update(dt);
  }
  render();
  requestAnimationFrame(frame);
}

window.addEventListener("keydown", (e) => {
  if (GAME_KEYS.has(e.code)) {
    e.preventDefault();
    held.add(e.code);
  }
  unlock();
  if (e.code === "Enter" || e.code === "NumpadEnter") {
    if (!e.repeat) start();
  } else if (e.code === "KeyB" && s.state === "title") blood = !blood;
});
window.addEventListener("keyup", (e) => held.delete(e.code));
window.addEventListener("blur", () => held.clear());
window.addEventListener("pointerdown", () => {
  unlock();
  // A click starts from the title only. End screens need Enter, so a stray click cannot skip them.
  if (s.state === "title") start();
});
window.addEventListener("resize", layout);

layout();
window.game = snapshot();
requestAnimationFrame(frame);
