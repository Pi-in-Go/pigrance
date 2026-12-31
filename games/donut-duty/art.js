// art.js: all drawing. Owner: Hank.
// Export (keep this name and signature): drawFrame(ctx, view, fx).
// Draws in world units (960 x 540). `view` is the window.game snapshot; `fx` is the impacts sim.
// Flat cartoon style: one dark ink outline, one light direction, soft shades. Everything is drawn in code.
import { draw2d } from "./vendor/impacts.js";

const W = 960;
const H = 540;
const FLOOR_Y = 380; // wall meets carpet
const FONT = 'system-ui, -apple-system, "Segoe UI", Helvetica, Arial, sans-serif';
const INK = "#241d2e";
const CREAM = "#fff6e6";
const PIG = "#f7a8c0";
const PIG_SHADE = "#e98aa6";
const PIG_HURT = "#ff8f9c";
const TRAY_Y = 418; // must match main.js
const HAND_DX = 46;

const memo = {
  t: 0,
  state: "",
  stateT: 0,
  score: 0,
  lives: 3,
  banner: "",
  bannerT: -9,
  x: 480,
  speed: 0,
  walk: 0,
  popups: [],
  catchT: -9,
  catchX: 480,
  hitT: -9,
  kickT: -9,
  confetti: [],
};

export function drawFrame(ctx, v, fx) {
  track(v);
  const m = memo;
  drawWall(ctx, v.t);
  drawWindow(ctx, v.t);
  drawWallDecor(ctx, v.t);
  drawCarpet(ctx);
  drawDesk(ctx, 400, v.t, 0);
  drawDesk(ctx, 650, v.t, 1);
  drawPlant(ctx, 902, 340);
  draw2d(ctx, fx, "stains");
  drawStaplers(ctx, v.staplers, v.t);
  drawDonuts(ctx, v.donuts);
  drawPigShadow(ctx, v.player.x);
  drawPigScene(ctx, v, m);
  draw2d(ctx, fx, "particles");
  drawRings(ctx, v, m);
  drawPopups(ctx, v, m);
  drawVignette(ctx, v);
  if (v.state === "title") {
    drawTitle(ctx, v);
    return;
  }
  drawHud(ctx, v);
  drawBanner(ctx, v, m);
  if (v.state === "won") drawEnd(ctx, v, m, true);
  else if (v.state === "lost") drawEnd(ctx, v, m, false);
}

// ---------- state tracking: turn snapshot changes into effects ----------

function track(v) {
  const m = memo;
  if (v.t < m.t - 1e-6) {
    // A new run started: the clock went backwards. Forget the last run's effects.
    m.catchT = m.hitT = m.kickT = m.bannerT = -9;
    m.speed = 0;
    m.walk = 0;
    m.x = v.player.x;
  }
  const dt = clamp(v.t - m.t, 0, 0.05);
  m.t = v.t;
  if (v.state !== m.state) {
    m.state = v.state;
    m.stateT = v.t;
    if (v.state === "won") m.confetti = makeConfetti();
  }
  if (v.score > m.score) {
    m.popups.push({ text: `+${v.score - m.score}`, x: v.tray.x, y: TRAY_Y - 30, t: v.t, color: "#ffd166" });
    m.catchT = v.t;
    m.catchX = v.tray.x;
    m.kickT = v.t;
  }
  if (v.lives < m.lives) {
    m.popups.push({ text: "OUCH", x: v.player.x, y: 420, t: v.t, color: "#ff8a96" });
    m.hitT = v.t;
  }
  m.score = v.score;
  m.lives = v.lives;
  if (v.banner && v.banner !== m.banner) m.bannerT = v.t;
  m.banner = v.banner;
  if (dt > 0) {
    const vx = (v.player.x - m.x) / dt;
    m.speed += (vx - m.speed) * Math.min(1, dt * 10);
    m.walk += Math.abs(m.speed) * dt * 0.04;
  }
  m.x = v.player.x;
  m.popups = m.popups.filter((p) => v.t >= p.t && v.t - p.t < 0.9);
}

// ---------- helpers ----------

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const easeOut = (p) => 1 - Math.pow(1 - clamp(p, 0, 1), 3);

function rr(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Fills and/or strokes the current path.
function paint(ctx, fill, stroke, lw = 3) {
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.lineWidth = lw;
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}

function circle(ctx, x, y, r, fill, stroke, lw) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  paint(ctx, fill, stroke, lw);
}

function seg(ctx, x1, y1, x2, y2, color, lw) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.lineCap = "round";
  ctx.stroke();
}

// Chunky label. outline = null for plain text.
function label(ctx, str, x, y, size, fill = "#fff", { align = "center", outline = null, weight = 800 } = {}) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  if (outline) {
    ctx.lineWidth = Math.max(2, size * 0.16);
    ctx.strokeStyle = outline;
    ctx.strokeText(str, x, y);
  }
  ctx.fillStyle = fill;
  ctx.fillText(str, x, y);
}

function measure(ctx, str, size, weight = 800) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  return ctx.measureText(str).width;
}

function pill(ctx, x, y, w, h, fill = "rgba(22,34,27,0.78)") {
  rr(ctx, x, y, w, h, h / 2);
  paint(ctx, fill, "rgba(255,255,255,0.16)", 1.5);
}

// ---------- the room ----------

function drawWall(ctx, t) {
  const g = ctx.createLinearGradient(0, 0, 0, FLOOR_Y);
  g.addColorStop(0, "#c6eed5");
  g.addColorStop(1, "#b0dfc0");
  ctx.fillStyle = g;
  ctx.fillRect(-200, -200, W + 400, FLOOR_Y + 200);
  // soft wallpaper stripes
  ctx.fillStyle = "rgba(255,255,255,0.09)";
  for (let x = -200; x < W + 200; x += 64) ctx.fillRect(x, -200, 22, FLOOR_Y + 200);
  // ceiling and light
  ctx.fillStyle = "#eef9f2";
  ctx.fillRect(-200, -200, W + 400, 58);
  ctx.fillStyle = "#c9e6d3";
  ctx.fillRect(-200, 56, W + 400, 5);
  for (const x of [330, 480, 630]) {
    const glow = ctx.createRadialGradient(x, 30, 4, x, 30, 190);
    glow.addColorStop(0, "rgba(255,250,215,0.30)");
    glow.addColorStop(1, "rgba(255,250,215,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(x - 200, -200, 400, 260);
    rr(ctx, x - 58, 22, 116, 12, 6);
    paint(ctx, "#fffbe0", INK, 2);
  }
  // wainscot and skirting
  ctx.fillStyle = "#9ad2af";
  ctx.fillRect(-200, 318, W + 400, FLOOR_Y - 318);
  ctx.fillStyle = "#86c59f";
  ctx.fillRect(-200, 318, W + 400, 6);
  ctx.fillStyle = "#6fb08a";
  ctx.fillRect(-200, FLOOR_Y - 8, W + 400, 8);
}

function drawWindow(ctx, t) {
  rr(ctx, 46, 60, 230, 190, 10);
  paint(ctx, "#f6fbf7", INK, 4);
  // sky
  ctx.save();
  rr(ctx, 60, 74, 202, 162, 4);
  ctx.clip();
  const sky = ctx.createLinearGradient(0, 74, 0, 236);
  sky.addColorStop(0, "#7fd0ff");
  sky.addColorStop(1, "#dcf6ff");
  ctx.fillStyle = sky;
  ctx.fillRect(60, 74, 202, 162);
  // clouds drifting
  for (const [base, y, s] of [
    [0, 110, 1],
    [140, 150, 0.7],
  ]) {
    const cx = 60 + ((base + t * 9) % 260) - 30;
    ctx.fillStyle = "#ffffff";
    circle(ctx, cx, y, 14 * s);
    circle(ctx, cx + 16 * s, y - 6 * s, 18 * s);
    circle(ctx, cx + 36 * s, y, 13 * s);
    ctx.fillRect(cx - 12 * s, y, 48 * s, 14 * s);
  }
  // distant city
  let bx = 60;
  const heights = [40, 62, 34, 70, 48, 56, 38, 66, 44];
  heights.forEach((hgt, i) => {
    ctx.fillStyle = i % 2 ? "#8cc6ad" : "#9fd4bb";
    ctx.fillRect(bx, 236 - hgt, 26, hgt);
    bx += 28;
  });
  ctx.restore();
  // mullions
  ctx.fillStyle = "#f6fbf7";
  ctx.fillRect(160, 74, 6, 162);
  ctx.fillRect(60, 152, 202, 6);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.strokeRect(60.5, 74.5, 201, 161);
  // sill and succulent
  rr(ctx, 38, 246, 246, 12, 5);
  paint(ctx, "#fbfffc", INK, 2.5);
  rr(ctx, 232, 220, 28, 26, 6);
  paint(ctx, "#d9825a", INK, 2.5);
  for (const [dx, dy, a] of [
    [-10, -22, -0.5],
    [0, -30, 0],
    [10, -22, 0.5],
  ]) {
    ctx.save();
    ctx.translate(246 + dx * 0.4, 220 + dy * 0.4);
    ctx.rotate(a);
    ctx.beginPath();
    ctx.ellipse(0, -10, 6, 14, 0, 0, Math.PI * 2);
    paint(ctx, "#4fae72", INK, 2);
    ctx.restore();
  }
}

function drawWallDecor(ctx, t) {
  // poster
  rr(ctx, 300, 96, 84, 108, 6);
  paint(ctx, "#ffd1e3", INK, 3);
  circle(ctx, 342, 134, 17, "#e9a25a", INK, 2);
  circle(ctx, 342, 134, 11, "#ff8cc0");
  circle(ctx, 342, 134, 3.5, "#dff3e4");
  label(ctx, "DONUT", 342, 170, 13, INK, { weight: 800 });
  label(ctx, "FRIDAY", 342, 186, 13, INK, { weight: 800 });

  // shelf with binders
  rr(ctx, 560, 168, 170, 8, 3);
  paint(ctx, "#b98a5a", INK, 2);
  const binders = ["#4cc9f0", "#ffd166", "#ff7fb8", "#80ed99", "#f4f1de", "#4cc9f0", "#ffd166"];
  binders.forEach((c, i) => {
    rr(ctx, 572 + i * 22, 134 + (i % 3) * 3, 16, 34 - (i % 3) * 3, 2);
    paint(ctx, c, INK, 2);
  });
  // water cooler
  rr(ctx, 306, 300, 50, 80, 6);
  paint(ctx, "#f4fbff", INK, 3);
  rr(ctx, 312, 246, 38, 56, 12);
  paint(ctx, "#6ec3f0", INK, 3);
  rr(ctx, 322, 360, 18, 6, 2);
  paint(ctx, "#2c3e33", null);
  // clock
  const cx = 850;
  const cy = 176;
  circle(ctx, cx, cy, 42, "#ffffff", INK, 4);
  for (let k = 0; k < 12; k++) {
    const a = (k * Math.PI) / 6;
    seg(ctx, cx + Math.cos(a) * 32, cy + Math.sin(a) * 32, cx + Math.cos(a) * 37, cy + Math.sin(a) * 37, INK, 2.5);
  }
  const hand = (len, angle, color, lw) => seg(ctx, cx, cy, cx + Math.cos(angle) * len, cy + Math.sin(angle) * len, color, lw);
  hand(20, t * 0.02 - Math.PI / 2, INK, 4.5);
  hand(30, t * 0.12 - Math.PI / 2, INK, 3);
  hand(34, t * 1.0 - Math.PI / 2, "#ff5c6c", 1.8);
  circle(ctx, cx, cy, 3, INK);
}

function drawCarpet(ctx) {
  const g = ctx.createLinearGradient(0, FLOOR_Y, 0, H + 200);
  g.addColorStop(0, "#4fa572");
  g.addColorStop(1, "#2e8453");
  ctx.fillStyle = g;
  ctx.fillRect(-200, FLOOR_Y, W + 400, H + 200 - FLOOR_Y);
  // perspective lines converging to the back wall
  ctx.strokeStyle = "rgba(18,70,40,0.22)";
  ctx.lineWidth = 2;
  for (let i = -6; i <= 6; i++) {
    ctx.beginPath();
    ctx.moveTo(W / 2, FLOOR_Y);
    ctx.lineTo(W / 2 + i * 210, H + 10);
    ctx.stroke();
  }
  for (let k = 1; k <= 7; k++) {
    const y = FLOOR_Y + (H - FLOOR_Y + 40) * Math.pow(k / 7, 1.8);
    ctx.beginPath();
    ctx.moveTo(-200, y);
    ctx.lineTo(W + 200, y);
    ctx.stroke();
  }
  ctx.fillStyle = "rgba(0,0,0,0.16)";
  ctx.fillRect(-200, FLOOR_Y, W + 400, 6);
}

function drawDesk(ctx, x0, t, variant) {
  // drawer unit and legs
  ctx.fillStyle = "#3a4a40";
  ctx.fillRect(x0 + 12, 276, 10, 104);
  rr(ctx, x0 + 102, 276, 50, 104, 4);
  paint(ctx, "#b07a4b", INK, 2.5);
  for (let i = 0; i < 3; i++) {
    seg(ctx, x0 + 108, 300 + i * 30, x0 + 146, 300 + i * 30, INK, 1.5);
    circle(ctx, x0 + 127, 288 + i * 30, 2.5, "#f2d7a8");
  }
  // top
  rr(ctx, x0, 262, 160, 14, 4);
  paint(ctx, "#d69a62", INK, 2.5);
  ctx.fillStyle = "#b97f4b";
  ctx.fillRect(x0 + 6, 274, 148, 3);
  // monitor
  ctx.fillStyle = "#2c3e33";
  ctx.fillRect(x0 + 74, 250, 12, 12);
  rr(ctx, x0 + 56, 258, 48, 6, 2);
  paint(ctx, "#2c3e33", null);
  rr(ctx, x0 + 40, 196, 80, 58, 6);
  paint(ctx, "#2c3e33", INK, 2.5);
  rr(ctx, x0 + 46, 202, 68, 44, 3);
  paint(ctx, variant ? "#b9ecd0" : "#9fe0b8");
  // animated bar chart on screen
  for (let i = 0; i < 5; i++) {
    const h = 10 + 16 * (0.5 + 0.5 * Math.sin(t * 2.2 + i * 1.3 + variant));
    ctx.fillStyle = i % 2 ? "#ff7fb8" : "#4cc9f0";
    ctx.fillRect(x0 + 52 + i * 12, 240 - h, 7, h);
  }
  // mug and papers
  rr(ctx, x0 + 14, 238, 18, 24, 3);
  paint(ctx, "#ff9f7a", INK, 2);
  rr(ctx, x0 + 118, 244, 30, 18, 2);
  paint(ctx, "#fffdf7", INK, 2);
  seg(ctx, x0 + 122, 250, x0 + 144, 250, "#b8c2bd", 1.5);
  seg(ctx, x0 + 122, 255, x0 + 140, 255, "#b8c2bd", 1.5);
}

function drawPlant(ctx, x, y0) {
  rr(ctx, x - 26, y0 - 40, 52, 42, 6);
  paint(ctx, "#d9825a", INK, 3);
  const leaves = [
    [-0.75, 52, "#3f9a5a"],
    [-0.3, 70, "#4fae72"],
    [0.1, 84, "#3f9a5a"],
    [0.5, 66, "#4fae72"],
    [0.9, 50, "#3f9a5a"],
  ];
  for (const [a, len, c] of leaves) {
    ctx.save();
    ctx.translate(x, y0 - 40);
    ctx.rotate(a);
    ctx.beginPath();
    ctx.ellipse(0, -len / 2, 12, len / 2, 0, 0, Math.PI * 2);
    paint(ctx, c, INK, 2.5);
    ctx.restore();
  }
}

// ---------- hazards and food ----------

function drawDonuts(ctx, donuts) {
  for (const d of donuts) {
    ctx.save();
    ctx.translate(d.x, d.y);
    ctx.rotate(d.y * 0.02);
    circle(ctx, 0, 0, d.r, "#e7a65c", INK, 2.5);
    circle(ctx, 0, 0, d.r * 0.82, "#ff8cc0");
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      circle(ctx, Math.cos(a) * d.r * 0.82, Math.sin(a) * d.r * 0.82, d.r * 0.17, "#ff8cc0");
    }
    const sprinkles = ["#4cc9f0", "#ffd166", "#80ed99", "#ffffff", "#7a5cff"];
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + 0.3;
      const r0 = d.r * 0.42;
      const r1 = d.r * 0.66;
      seg(ctx, Math.cos(a) * r0, Math.sin(a) * r0, Math.cos(a) * r1, Math.sin(a) * r1, sprinkles[i % sprinkles.length], 2.6);
    }
    circle(ctx, 0, 0, d.r * 0.28, "#dff3e4", INK, 1.5);
    ctx.beginPath();
    ctx.arc(0, 0, d.r * 0.62, -2.4, -1.9);
    ctx.strokeStyle = "rgba(255,255,255,0.7)";
    ctx.lineWidth = 2.5;
    ctx.lineCap = "round";
    ctx.stroke();
    ctx.restore();
  }
}

function drawStaplers(ctx, staplers, t) {
  for (const st of staplers) {
    // speed streaks above: it is falling fast
    for (const dx of [-14, 0, 14]) seg(ctx, st.x + dx, st.y - st.h / 2 - 8, st.x + dx, st.y - st.h / 2 - 22, "rgba(255,255,255,0.45)", 2);
    ctx.save();
    ctx.translate(st.x, st.y);
    ctx.rotate(Math.sin(t * 5 + st.x) * 0.06);
    const x = -st.w / 2;
    const y = -st.h / 2;
    // pale halo so the grey stapler reads against the brown desks
    rr(ctx, x - 3, y - 3, st.w + 6, st.h + 6, 9);
    paint(ctx, "rgba(255,248,225,0.85)", null);
    // silver staples below the jaws
    rr(ctx, -15, st.h / 2 - 2, 30, 5, 2);
    paint(ctx, "#d8dee4", INK, 1.5);
    rr(ctx, x, y, st.w, st.h, 6);
    const body = ctx.createLinearGradient(0, y, 0, y + st.h);
    body.addColorStop(0, "#c9d0d8");
    body.addColorStop(1, "#8b949e");
    paint(ctx, body, INK, 3);
    rr(ctx, x + 3, y + 3, st.w - 6, 9, 4);
    paint(ctx, "#e0463a", null);
    ctx.fillStyle = "rgba(255,255,255,0.5)";
    ctx.fillRect(x + 6, y + 5, st.w - 12, 2);
    rr(ctx, -10, -1, 20, 5, 2);
    paint(ctx, "#2b2b33", null);
    ctx.restore();
  }
}

function drawPigShadow(ctx, x) {
  ctx.beginPath();
  ctx.ellipse(x, 520, 44, 9, 0, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(0,30,15,0.28)";
  ctx.fill();
}

// The pig in game. Arms, body, then tray on top.
function drawPigScene(ctx, v, m) {
  const x = v.player.x;
  const hurt = v.hurt > 0;
  const moving = clamp(Math.abs(m.speed) / 300, 0, 1);
  const kick = v.t - m.kickT < 0.35 ? Math.sin((v.t - m.kickT) * 30) * 0.07 * Math.exp(-(v.t - m.kickT) * 9) : 0;
  const happy = v.t - m.catchT < 0.22;
  drawPig(ctx, x, 482, {
    t: v.t,
    lean: clamp(m.speed / 1500, -0.18, 0.18),
    step: Math.sin(m.walk) * 7 * moving,
    bob: moving > 0.1 ? -Math.abs(Math.sin(m.walk)) * 4 * moving : Math.sin(v.t * 2.5) * 1.2,
    hurt,
    happy,
    hands: { x, y: TRAY_Y + 8, dx: HAND_DX },
  });
  drawTray(ctx, v.tray.x, TRAY_Y, kick);
  // the pig's hit ring
  const p = (v.t - m.hitT) / 0.5;
  if (p >= 0 && p < 1) {
    ctx.beginPath();
    ctx.arc(x, 470, 30 + 80 * p, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(255,70,90,${1 - p})`;
    ctx.lineWidth = 7 * (1 - p) + 1;
    ctx.stroke();
  }
}

// Pig drawn at (x, y) with body centre at (x, y). opts.hands = {x, y, dx} draws the arms to the tray.
function drawPig(ctx, x, y, o = {}) {
  const t = o.t ?? 0;
  const bob = o.bob ?? 0;
  const cy = y + bob;
  ctx.save();
  // arms behind the body
  if (o.hands) {
    const { x: hx, y: hy, dx } = o.hands;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(x + s * 30, cy + 6);
      ctx.quadraticCurveTo(x + s * (dx + 12), cy - 10, x + s * dx, hy);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 13;
      ctx.lineCap = "round";
      ctx.stroke();
      ctx.strokeStyle = o.hurt ? PIG_HURT : PIG;
      ctx.lineWidth = 8;
      ctx.stroke();
    }
  }
  ctx.translate(x, cy);
  ctx.rotate(o.lean ?? 0);
  const step = o.step ?? 0;
  // legs and shoes
  for (const [lx, s] of [
    [-17, step],
    [3, -step],
  ]) {
    rr(ctx, lx + s, 20, 14, 12, 5);
    paint(ctx, PIG_SHADE, INK, 2.5);
    rr(ctx, lx + s - 2, 29, 18, 7, 3);
    paint(ctx, "#c4577a", INK, 2);
  }
  // ears
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(s * 20, -16);
    ctx.lineTo(s * 40, -34);
    ctx.lineTo(s * 8, -26);
    ctx.closePath();
    paint(ctx, o.hurt ? PIG_HURT : PIG_SHADE, INK, 2.5);
    ctx.beginPath();
    ctx.moveTo(s * 20, -21);
    ctx.lineTo(s * 31, -31);
    ctx.lineTo(s * 13, -25);
    ctx.closePath();
    paint(ctx, "#ffc7d9", null);
  }
  // body
  ctx.beginPath();
  ctx.ellipse(0, 0, 34, 31, 0, 0, Math.PI * 2);
  paint(ctx, o.hurt ? PIG_HURT : PIG, INK, 3);
  // shade along the bottom and a light top-left
  ctx.beginPath();
  ctx.ellipse(2, 8, 28, 22, 0, 0, Math.PI);
  paint(ctx, "rgba(190,80,120,0.12)", null);
  ctx.beginPath();
  ctx.ellipse(-12, -16, 11, 6, -0.5, 0, Math.PI * 2);
  paint(ctx, "rgba(255,255,255,0.45)", null);
  // tie
  ctx.beginPath();
  ctx.moveTo(-4, 18);
  ctx.lineTo(4, 18);
  ctx.lineTo(0, 31);
  ctx.closePath();
  paint(ctx, "#4f7cf0", INK, 1.8);
  rr(ctx, -4, 13, 8, 6, 2);
  paint(ctx, "#3a63d0", INK, 1.5);
  // cheeks
  circle(ctx, -21, 4, 5, "rgba(255,80,120,0.35)");
  circle(ctx, 21, 4, 5, "rgba(255,80,120,0.35)");
  // snout
  ctx.beginPath();
  ctx.ellipse(0, 7, 14, 10, 0, 0, Math.PI * 2);
  paint(ctx, PIG_SHADE, INK, 2);
  circle(ctx, -5, 6, 2, "#7a3b4f");
  circle(ctx, 5, 6, 2, "#7a3b4f");
  // eyes
  const blink = t % 3.3 < 0.12;
  for (const ex of [-12, 12]) {
    if (o.hurt) {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.4;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(ex - 4, -10);
      ctx.lineTo(ex + 4, -2);
      ctx.moveTo(ex + 4, -10);
      ctx.lineTo(ex - 4, -2);
      ctx.stroke();
    } else if (o.happy) {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.6;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(ex, -4, 4.5, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
    } else if (blink) {
      seg(ctx, ex - 4, -6, ex + 4, -6, INK, 2.4);
    } else {
      ctx.beginPath();
      ctx.ellipse(ex, -6, 3.6, 4.8, 0, 0, Math.PI * 2);
      paint(ctx, INK, null);
      circle(ctx, ex + 1.2, -8, 1.3, "#ffffff");
    }
  }
  ctx.restore();
  // hands on the tray edge
  if (o.hands) {
    const { x: hx, y: hy, dx } = o.hands;
    for (const s of [-1, 1]) circle(ctx, x + s * dx, hy, 7, PIG, INK, 2.2);
  }
}

function drawTray(ctx, x, y, kick = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(kick);
  // shadow under the tray
  ctx.beginPath();
  ctx.ellipse(0, 22, 58, 5, 0, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(0,0,0,0.12)";
  ctx.fill();
  rr(ctx, -62, -6, 124, 14, 7);
  paint(ctx, "#c58a55", INK, 3);
  rr(ctx, -56, -6, 112, 4, 2);
  paint(ctx, "#ecb67c", null);
  ctx.restore();
}

function drawRings(ctx, v, m) {
  const p = (v.t - m.catchT) / 0.4;
  if (p >= 0 && p < 1) {
    ctx.beginPath();
    ctx.ellipse(m.catchX, TRAY_Y - 4, 16 + 50 * p, 6 + 12 * p, 0, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(255,209,102,${1 - p})`;
    ctx.lineWidth = 4 * (1 - p) + 1;
    ctx.stroke();
  }
}

function drawPopups(ctx, v, m) {
  for (const p of m.popups) {
    const age = v.t - p.t;
    const k = age / 0.9;
    const pop = age < 0.12 ? 1 + 0.4 * Math.sin((age / 0.12) * Math.PI) : 1;
    ctx.save();
    ctx.globalAlpha = 1 - k * k;
    ctx.translate(p.x, p.y - 60 * easeOut(k * 1.2));
    ctx.scale(pop, pop);
    label(ctx, p.text, 0, 0, 30, p.color, { outline: INK });
    ctx.restore();
  }
}

function drawVignette(ctx, v) {
  const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.45, W / 2, H / 2, W * 0.72);
  g.addColorStop(0, "rgba(8,20,12,0)");
  g.addColorStop(1, "rgba(8,20,12,0.42)");
  ctx.fillStyle = g;
  ctx.fillRect(-200, -200, W + 400, H + 400);
  if (v.hurt > 0) {
    // red screen flash on a stapler hit, fading with the hurt timer
    const a = clamp(v.hurt / 0.25, 0, 1);
    const r = ctx.createRadialGradient(W / 2, H / 2, H * 0.2, W / 2, H / 2, W * 0.7);
    r.addColorStop(0, `rgba(255,40,60,${0.12 * a})`);
    r.addColorStop(1, `rgba(255,40,60,${0.5 * a})`);
    ctx.fillStyle = r;
    ctx.fillRect(-200, -200, W + 400, H + 400);
  }
}

// ---------- HUD ----------

function donutIcon(ctx, x, y, r) {
  circle(ctx, x, y, r, "#e7a65c", INK, 2);
  circle(ctx, x, y, r * 0.8, "#ff8cc0");
  circle(ctx, x, y, r * 0.28, "#dff3e4");
}

function heart(ctx, x, y, s, fill) {
  ctx.beginPath();
  ctx.moveTo(x, y + s * 0.9);
  ctx.bezierCurveTo(x - s * 1.3, y + s * 0.1, x - s * 0.9, y - s * 0.9, x, y - s * 0.35);
  ctx.bezierCurveTo(x + s * 0.9, y - s * 0.9, x + s * 1.3, y + s * 0.1, x, y + s * 0.9);
  ctx.closePath();
  paint(ctx, fill, INK, 2);
}

function drawHud(ctx, v) {
  // score
  pill(ctx, 16, 14, 252, 50);
  donutIcon(ctx, 40, 39, 13);
  label(ctx, `${v.score} / ${v.winScore}`, 62, 40, 24, "#ffffff", { align: "left" });
  rr(ctx, 150, 33, 100, 12, 6);
  ctx.fillStyle = "rgba(255,255,255,0.2)";
  ctx.fill();
  if (v.score > 0) {
    rr(ctx, 150, 33, Math.max(12, 100 * clamp(v.score / v.winScore, 0, 1)), 12, 6);
    paint(ctx, "#ff8cc0", null);
  }
  // wave
  pill(ctx, W - 16 - 230, 14, 230, 50);
  label(ctx, `WAVE ${v.wave}`, W - 16 - 214, 40, 22, "#ffffff", { align: "left" });
  for (let i = 0; i < 3; i++) {
    circle(ctx, W - 16 - 40 - (2 - i) * 22, 39, 7, i < v.wave ? "#ffd166" : "rgba(255,255,255,0.22)");
  }
  // lives
  for (let i = 0; i < v.maxLives; i++) {
    heart(ctx, W - 30 - i * 36, 88, 11, i < v.lives ? "#ff7b8a" : "rgba(40,55,46,0.55)");
  }
}

function drawBanner(ctx, v, m) {
  if (!v.banner) return;
  const age = v.t - m.bannerT;
  const p = easeOut(age / 0.4);
  ctx.save();
  ctx.globalAlpha = clamp(age / 0.15, 0, 1);
  ctx.font = `800 30px ${FONT}`;
  const w = ctx.measureText(v.banner).width + 56;
  ctx.translate(W / 2, 128 - 26 * (1 - p));
  ctx.scale(0.9 + 0.1 * p, 0.9 + 0.1 * p);
  pill(ctx, -w / 2, -28, w, 56, "rgba(22,34,27,0.85)");
  label(ctx, v.banner, 0, 1, 30, "#ffd166");
  ctx.restore();
}

// ---------- title and end screens ----------

function card(ctx, x, y, w, h) {
  rr(ctx, x + 0, y + 8, w, h, 26);
  paint(ctx, "rgba(10,30,18,0.45)", null);
  rr(ctx, x, y, w, h, 26);
  paint(ctx, CREAM, INK, 5);
}

function keycap(ctx, x, y, text) {
  rr(ctx, x, y + 3, 34, 34, 8);
  paint(ctx, "#c9b99b", INK, 2);
  rr(ctx, x, y, 34, 34, 8);
  paint(ctx, "#fffdf6", INK, 2);
  label(ctx, text, x + 17, y + 18, 18, INK);
}

function miniStapler(ctx, x, y) {
  rr(ctx, x - 23, y - 13, 46, 26, 6);
  paint(ctx, "#b5bdc6", INK, 2.5);
  rr(ctx, x - 20, y - 10, 40, 8, 4);
  paint(ctx, "#e0463a", null);
}

function drawTitle(ctx, v) {
  const t = v.t;
  ctx.fillStyle = "rgba(12,32,20,0.72)";
  ctx.fillRect(-200, -200, W + 400, H + 400);

  // title with two-tone letters and a hard shadow
  const size = 96;
  const full = "DONUT DUTY";
  const tw = measure(ctx, full, size);
  const x0 = W / 2 - tw / 2;
  const wDonut = measure(ctx, "DONUT ", size);
  ctx.save();
  ctx.translate(W / 2, 112);
  ctx.rotate(-0.04);
  ctx.translate(-W / 2, -112);
  label(ctx, "DONUT", x0 + 6, 118 + 8, size, "#0d2216", { align: "left" });
  label(ctx, "DUTY", x0 + wDonut + 6, 118 + 8, size, "#0d2216", { align: "left" });
  label(ctx, "DONUT", x0, 118, size, "#ff8cc0", { align: "left", outline: INK });
  label(ctx, "DUTY", x0 + wDonut, 118, size, "#ffd166", { align: "left", outline: INK });
  ctx.restore();

  // tagline pill
  const tag = "A pig, a tray, a very bad week.";
  const tagW = measure(ctx, tag, 20, 700) + 44;
  pill(ctx, W / 2 - tagW / 2, 170, tagW, 36, "rgba(255,246,230,0.95)");
  label(ctx, tag, W / 2, 188, 20, INK, { weight: 700 });

  // characters: the pig holds a tray, a donut falls in, a stapler hovers
  const px = 176;
  const pigY = 418;
  const fall = (t * 130) % 260;
  const dY = 150 + fall;
  if (dY < TRAY_Y - 10) drawDonutAt(ctx, px, dY, 18);
  drawPig(ctx, px, pigY, { t, bob: Math.sin(t * 2.5) * 1.5, hands: { x: px, y: pigY - 64 + 8, dx: HAND_DX }, happy: Math.sin(t * 1.3) > 0.9 });
  drawTray(ctx, px, pigY - 64, Math.sin(t * 2) * 0.02);
  const sx = 790;
  const sy = 300 + Math.sin(t * 2.2) * 14;
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(Math.sin(t * 2.2) * 0.12);
  for (const dx of [-14, 0, 14]) seg(ctx, dx, -22, dx, -36, "rgba(255,255,255,0.5)", 2.5);
  rr(ctx, -23, -13, 46, 26, 6);
  paint(ctx, "#b5bdc6", INK, 3);
  rr(ctx, -20, -10, 40, 8, 4);
  paint(ctx, "#e0463a", null);
  rr(ctx, -10, -1, 20, 5, 2);
  paint(ctx, "#2b2b33", null);
  ctx.restore();

  // control card
  const cx = 290;
  const cy = 218;
  card(ctx, cx, cy, 380, 182);
  const rows = [250, 286, 322, 358];
  // row 1: move
  keycap(ctx, cx + 26, rows[0] - 17, "←");
  keycap(ctx, cx + 64, rows[0] - 17, "→");
  label(ctx, "or A  D", cx + 110, rows[0], 15, "#5b6b60", { align: "left", weight: 700 });
  label(ctx, "Move the tray", cx + 190, rows[0], 20, INK, { align: "left" });
  // row 2: goal
  donutIcon(ctx, cx + 42, rows[1], 14);
  label(ctx, "Catch 15 donuts to win", cx + 70, rows[1], 20, INK, { align: "left" });
  // row 3: danger
  miniStapler(ctx, cx + 42, rows[2]);
  label(ctx, "3 staplers and you're out", cx + 70, rows[2], 20, INK, { align: "left" });
  // row 4: blood toggle
  keycap(ctx, cx + 26, rows[3] - 17, "B");
  label(ctx, "Splatter", cx + 74, rows[3], 20, INK, { align: "left" });
  const onBlood = v.blood;
  rr(ctx, cx + 170, rows[3] - 15, 180, 30, 15);
  paint(ctx, "#e6dccb", INK, 2);
  rr(ctx, onBlood ? cx + 172 : cx + 260, rows[3] - 13, 86, 26, 13);
  paint(ctx, onBlood ? "#b3202b" : "#3f9a2a", null);
  label(ctx, "Blood", cx + 215, rows[3], 17, onBlood ? "#ffffff" : INK);
  label(ctx, "Goo", cx + 303, rows[3], 17, onBlood ? INK : "#ffffff");

  // start button
  const pulse = 1 + 0.035 * Math.sin(t * 4);
  ctx.save();
  ctx.translate(W / 2, 462);
  ctx.scale(pulse, pulse);
  rr(ctx, -150, -26 + 5, 300, 52, 26);
  paint(ctx, "#1f6b3c", null);
  rr(ctx, -150, -26, 300, 52, 26);
  paint(ctx, "#80ed99", INK, 3);
  label(ctx, "ENTER to start", 0, 1, 26, INK);
  ctx.restore();
  label(ctx, "or click or tap", W / 2, 508, 17, "#d8f5e0", { outline: "rgba(0,0,0,0.5)", weight: 700 });
}

function drawDonutAt(ctx, x, y, r) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(y * 0.02);
  circle(ctx, 0, 0, r, "#e7a65c", INK, 2.5);
  circle(ctx, 0, 0, r * 0.82, "#ff8cc0");
  circle(ctx, 0, 0, r * 0.28, "#dff3e4", INK, 1.5);
  ctx.restore();
}

function makeConfetti() {
  const cols = ["#ff5d73", "#ffd166", "#4cc9f0", "#80ed99", "#ffffff"];
  return Array.from({ length: 120 }, () => ({
    x: rand(0, W),
    y: rand(-260, -10),
    vx: rand(-30, 30),
    vy: rand(120, 230),
    s: rand(6, 11),
    r: rand(0, 6.28),
    vr: rand(-7, 7),
    c: pick(cols),
    ph: rand(0, 6.28),
  }));
}

function drawConfetti(ctx, m, t) {
  const age = t - m.stateT;
  if (age < 0) return;
  for (const p of m.confetti) {
    const x = p.x + p.vx * age + Math.sin(age * 2.5 + p.ph) * 18;
    const y = p.y + p.vy * age;
    if (y > H + 20) continue;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(p.r + p.vr * age);
    ctx.fillStyle = p.c;
    ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2);
    ctx.restore();
  }
}

function drawEnd(ctx, v, m, won) {
  ctx.fillStyle = won ? "rgba(12,32,20,0.45)" : "rgba(40,8,14,0.5)";
  ctx.fillRect(-200, -200, W + 400, H + 400);
  if (won) drawConfetti(ctx, m, v.t);
  const age = v.t - m.stateT;
  const pop = easeOut(age / 0.35);
  ctx.save();
  ctx.translate(W / 2, 280);
  ctx.scale(0.92 + 0.08 * pop, 0.92 + 0.08 * pop);
  ctx.translate(-W / 2, -280);
  card(ctx, 230, 170, 500, 222);
  const title = won ? "DONUTS SAVED" : "STAPLED";
  const titleSize = Math.min(64, (64 * 440) / measure(ctx, title, 64));
  label(ctx, title, W / 2, 222, titleSize, won ? "#ffd166" : "#ff7b8a", { outline: INK });
  const n = v.score;
  const sub = won ? `${n} donut${n === 1 ? "" : "s"} caught. Lunch is served.` : "Three hits. Back to the inbox.";
  label(ctx, sub, W / 2, 276, 22, INK, { weight: 700 });
  rr(ctx, W / 2 - 160, 316 + 4, 320, 48, 24);
  paint(ctx, "#1f6b3c", null);
  rr(ctx, W / 2 - 160, 316, 320, 48, 24);
  paint(ctx, "#80ed99", INK, 3);
  label(ctx, "ENTER to play again", W / 2, 341, 22, INK);
  ctx.restore();
  // the pig sits on top of the card
  drawPig(ctx, W / 2, 130, {
    t: v.t,
    bob: Math.sin(v.t * 3) * 2,
    hurt: !won,
    happy: won,
  });
}
