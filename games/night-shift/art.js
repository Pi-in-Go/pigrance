// art.js — all drawing for Night Shift. Owner: Zora.
// Exports (keep these names; main.js calls only these):
//   drawTitle(ctx, W, H, clock)   title screen with the corridor running behind a control panel
//   drawGame(ctx, W, H, view)     corridor, sprites, effects and HUD during play (view fields in DESIGN.md)
//   drawEnd(ctx, W, H, view)      win / lose overlay (view.state is 'won' or 'lost')
// Everything is drawn in CSS pixels. Nothing in here changes game state.
// Effects (mop sparks, bump shards, coffee steam, floor wipe) are read from changes in the view
// between frames, so main.js does not need to send any extra events.

const CAM_H = 2.0; // eye height, metres
const CEIL_H = 3.4; // ceiling height, metres
const NEAR = 0.6; // nearest drawn depth, metres
const FAR = 75; // farthest drawn depth, metres
const TILE = 2; // floor tile length, metres
const SEAM = 3; // wall panel seams, metres
const DOOR_GAP = 12; // doors, metres
const LIGHT_GAP = 6; // ceiling light panels, metres
const TAU = Math.PI * 2;

// One palette, monochrome green, with warm accents only for warnings.
const RGB = {
  ink: [1, 8, 3],
  wall: [6, 28, 15],
  wallLow: [3, 18, 9],
  ceil: [2, 16, 8],
  floor: [5, 34, 19],
  floorHi: [9, 50, 28],
  line: [28, 122, 64],
  dark: [13, 84, 40],
  mid: [47, 191, 90],
  bright: [109, 255, 142],
  glow: [212, 255, 224],
  warn: [214, 255, 58],
  low: [255, 138, 90],
};
const FONT = 'ui-monospace, "Courier New", Menlo, monospace';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const hash = (n) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const font = (px, bold) => `${bold ? 'bold ' : ''}${Math.max(6, Math.round(px))}px ${FONT}`;
const rgba = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${clamp(a, 0, 1).toFixed(3)})`;
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// Distance fog: far surfaces melt into the ink colour.
const fogAmt = (d) => clamp((d - 8) / (FAR - 8), 0, 1) ** 1.2 * 0.9;
const fogC = (c, d, a = 1) => rgba(mix(c, RGB.ink, fogAmt(d)), a);
const fogA = (d) => 1 - fogAmt(d) * 0.8;

// Depth bands for the perspective floor, ceiling and walls, spaced evenly on screen.
const BANDS = (() => {
  const out = [];
  for (let d = NEAR; d < FAR; d *= 1.05) out.push(d);
  out.push(FAR);
  return out;
})();

function geom(W, H) {
  return { W, H, f: H * 0.85, hz: H * 0.36, cx: W / 2 };
}

// World point on a corridor wall or floor. xu is -1..1 across the corridor, depth and height in metres.
function P(g, half, xu, depth, height) {
  return [g.cx + (xu * half * g.f) / depth, g.hz + ((CAM_H - height) * g.f) / depth];
}

function poly(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
}

function seg(ctx, a, b) {
  ctx.beginPath();
  ctx.moveTo(a[0], a[1]);
  ctx.lineTo(b[0], b[1]);
  ctx.stroke();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Calls fn(depth, k) for every repeating element (every gap metres of track) that is in front of the eye.
function slices(gap, dist, camD, fn) {
  for (let k = Math.floor((dist - camD + NEAR) / gap); ; k++) {
    const d = k * gap - dist + camD;
    if (d > FAR) break;
    if (d >= NEAR) fn(d, k);
  }
}

// ---------------------------------------------------------------- effects state
const fx = {
  clock: null,
  parts: [],
  prev: null,
  wipe: 0,
  emitT: 0,
  W: 1,
  H: 1,
};

// Advances particles by the clock difference. Called once per frame from every draw entry point.
function tick(clock) {
  let dt = fx.clock === null ? 0 : clock - fx.clock;
  fx.clock = clock;
  dt = clamp(dt, 0, 0.1);
  for (let i = fx.parts.length - 1; i >= 0; i--) {
    const p = fx.parts[i];
    p.t += dt;
    if (p.t >= p.life) {
      fx.parts.splice(i, 1);
      continue;
    }
    p.vx *= 1 - (p.drag || 0) * dt;
    p.vy *= 1 - (p.drag || 0) * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += (p.g || 0) * dt;
  }
  fx.wipe = Math.max(0, fx.wipe - dt * 0.8);
  return dt;
}

function part(o) {
  if (fx.parts.length >= 420) return;
  fx.parts.push({ t: 0, life: 0.6, vx: 0, vy: 0, g: 0, drag: 0, a: 1, c: RGB.glow, size: 2, ...o });
}

function resetFx(clock) {
  tick(clock);
  fx.parts.length = 0;
  fx.prev = null;
  fx.wipe = 0;
}

// ---------------------------------------------------------------- world
function drawWorld(ctx, g, v) {
  const { W, H, hz, cx } = g;
  const half = v.corridorHalf;
  const camD = v.camDepth;
  const dist = v.distance;
  const dark = v.dark || 0;
  const clock = v.clock || 0;

  ctx.fillStyle = rgba(RGB.ink);
  ctx.fillRect(0, 0, W, H);

  // Ceiling and floor, banded so that they fade with depth.
  for (let i = 0; i < BANDS.length - 1; i++) {
    const d0 = BANDS[i];
    const d1 = BANDS[i + 1];
    const dm = (d0 + d1) / 2;
    ctx.fillStyle = fogC(RGB.ceil, dm);
    poly(ctx, [P(g, half, -1, d0, CEIL_H), P(g, half, 1, d0, CEIL_H), P(g, half, 1, d1, CEIL_H), P(g, half, -1, d1, CEIL_H)]);
    ctx.fill();
    ctx.fillStyle = fogC(RGB.floor, dm);
    poly(ctx, [P(g, half, -1, d0, 0), P(g, half, 1, d0, 0), P(g, half, 1, d1, 0), P(g, half, -1, d1, 0)]);
    ctx.fill();
  }

  // Walls: wainscot, main panel, and a dark cornice.
  for (let i = 0; i < BANDS.length - 1; i++) {
    const d0 = BANDS[i];
    const d1 = BANDS[i + 1];
    const dm = (d0 + d1) / 2;
    for (const s of [-1, 1]) {
      const strip = (h0, h1, c) => {
        ctx.fillStyle = fogC(c, dm);
        poly(ctx, [P(g, half, s, d0, h0), P(g, half, s, d1, h0), P(g, half, s, d1, h1), P(g, half, s, d0, h1)]);
        ctx.fill();
      };
      strip(0, 1.05, RGB.wallLow);
      strip(1.05, CEIL_H - 0.25, RGB.wall);
      strip(CEIL_H - 0.25, CEIL_H, RGB.dark);
    }
  }

  ctx.lineWidth = 1;
  // Wall rails and seams.
  for (const s of [-1, 1]) {
    ctx.lineWidth = 1.5;
    for (let i = 0; i < BANDS.length - 1; i++) {
      const d = BANDS[i];
      ctx.strokeStyle = fogC(RGB.line, d, 0.9);
      seg(ctx, P(g, half, s, d, 1.05), P(g, half, s, BANDS[i + 1], 1.05));
    }
    ctx.lineWidth = 1;
  }
  slices(SEAM, dist, camD, (d) => {
    for (const s of [-1, 1]) {
      ctx.strokeStyle = fogC(RGB.line, d, 0.85);
      seg(ctx, P(g, half, s, d, 0), P(g, half, s, d, CEIL_H - 0.25));
    }
  });

  // Ceiling tile grid.
  slices(2, dist, camD, (d) => {
    ctx.strokeStyle = fogC(RGB.line, d, 0.45);
    seg(ctx, P(g, half, -1, d, CEIL_H), P(g, half, 1, d, CEIL_H));
  });

  // Floor tiles: alternating lighter tiles, then the grout lines.
  slices(TILE, dist, camD, (d, k) => {
    if (k % 2 === 0) {
      ctx.fillStyle = fogC(RGB.floorHi, d, 0.35);
      poly(ctx, [P(g, half, -1, d, 0), P(g, half, 1, d, 0), P(g, half, 1, d + TILE, 0), P(g, half, -1, d + TILE, 0)]);
      ctx.fill();
    }
    ctx.strokeStyle = fogC(RGB.line, d, 0.7);
    seg(ctx, P(g, half, -1, d, 0), P(g, half, 1, d, 0));
  });
  for (const xu of [-0.5, 0.5]) {
    ctx.strokeStyle = fogC(RGB.mid, 10, 0.25);
    ctx.setLineDash([6, 6]);
    seg(ctx, P(g, half, xu, NEAR, 0), P(g, half, xu, FAR, 0));
    ctx.setLineDash([]);
  }

  // Doors with frames, glass panels, handles and ROOM signs.
  slices(DOOR_GAP, dist, camD, (d, k) => {
    const s = k % 2 ? -1 : 1;
    if (d > FAR - 2) return;
    ctx.fillStyle = fogC(RGB.dark, d, 0.85);
    poly(ctx, [P(g, half, s, d - 0.15, 0), P(g, half, s, d - 0.15, 2.5), P(g, half, s, d + 1.35, 2.5), P(g, half, s, d + 1.35, 0)]);
    ctx.fill();
    ctx.fillStyle = fogC([3, 22, 11], d);
    poly(ctx, [P(g, half, s, d, 0), P(g, half, s, d, 2.25), P(g, half, s, d + 1.2, 2.25), P(g, half, s, d + 1.2, 0)]);
    ctx.fill();
    ctx.fillStyle = rgba(RGB.bright, (0.1 + 0.05 * Math.sin(clock * 0.8 + k)) * (1 - dark * 0.5));
    poly(ctx, [P(g, half, s, d + 0.25, 1.2), P(g, half, s, d + 0.95, 1.2), P(g, half, s, d + 0.95, 1.9), P(g, half, s, d + 0.25, 1.9)]);
    ctx.fill();
    ctx.strokeStyle = fogC(RGB.mid, d, 0.9);
    seg(ctx, P(g, half, s, d + 1.1, 1.0), P(g, half, s, d + 1.1, 1.3));
    // Sign plate with ROOM number.
    ctx.fillStyle = fogC(RGB.ink, d, 0.9);
    poly(ctx, [P(g, half, s, d + 0.05, 2.32), P(g, half, s, d + 1.15, 2.32), P(g, half, s, d + 1.15, 2.7), P(g, half, s, d + 0.05, 2.7)]);
    ctx.fill();
    ctx.strokeStyle = fogC(RGB.mid, d, 0.9);
    ctx.stroke();
    if (d < 45) {
      const [tx, ty] = P(g, half, s, d + 0.6, 2.51);
      ctx.fillStyle = fogC(RGB.bright, d);
      ctx.font = font((0.16 * g.f) / d, true);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`ROOM ${100 + k * 7}`, tx, ty);
    }
  });

  // Wall decorations between doors: posters, filing cabinets and a clock.
  slices(6, dist, camD, (d, k) => {
    if (k % 2 === 0 || d > FAR - 2) return;
    for (const s of [-1, 1]) {
      const kind = Math.floor(hash(k * 3 + (s > 0 ? 1 : 0)) * 3);
      if (kind === 0) {
        // Poster: a bright header bar and three text lines.
        ctx.fillStyle = fogC(RGB.dark, d, 0.7);
        poly(ctx, [P(g, half, s, d, 1.2), P(g, half, s, d + 1.1, 1.2), P(g, half, s, d + 1.1, 2.1), P(g, half, s, d, 2.1)]);
        ctx.fill();
        ctx.fillStyle = fogC(RGB.mid, d, 0.9);
        poly(ctx, [P(g, half, s, d, 1.95), P(g, half, s, d + 1.1, 1.95), P(g, half, s, d + 1.1, 2.1), P(g, half, s, d, 2.1)]);
        ctx.fill();
        ctx.strokeStyle = fogC(RGB.bright, d, 0.4);
        for (let i = 0; i < 3; i++) seg(ctx, P(g, half, s, d + 0.15, 1.75 - i * 0.2), P(g, half, s, d + 0.95 - (i % 2) * 0.3, 1.75 - i * 0.2));
      } else if (kind === 1) {
        // Filing cabinet with drawers.
        ctx.fillStyle = fogC(RGB.dark, d, 0.9);
        poly(ctx, [P(g, half, s, d, 0), P(g, half, s, d + 1.2, 0), P(g, half, s, d + 1.2, 1.6), P(g, half, s, d, 1.6)]);
        ctx.fill();
        ctx.strokeStyle = fogC(RGB.line, d, 0.9);
        for (const hgt of [0.55, 1.05]) seg(ctx, P(g, half, s, d + 0.1, hgt), P(g, half, s, d + 1.1, hgt));
        seg(ctx, P(g, half, s, d + 0.6, 1.3), P(g, half, s, d + 0.6, 1.36));
      } else {
        // Clock: a ring, with hands that turn slowly.
        const [cxp, cyp] = P(g, half, s, d + 0.6, 2.7);
        const r = (0.22 * g.f) / d;
        ctx.strokeStyle = fogC(RGB.bright, d, 0.85);
        ctx.lineWidth = Math.max(1, r * 0.12);
        ctx.beginPath();
        ctx.arc(cxp, cyp, r, 0, TAU);
        ctx.stroke();
        ctx.lineWidth = Math.max(1, r * 0.08);
        const a1 = clock * 0.3 + k;
        seg(ctx, [cxp, cyp], [cxp + Math.cos(a1) * r * 0.7, cyp + Math.sin(a1) * r * 0.7]);
        seg(ctx, [cxp, cyp], [cxp + Math.cos(a1 * 12) * r * 0.9, cyp + Math.sin(a1 * 12) * r * 0.9]);
        ctx.lineWidth = 1;
      }
    }
  });

  // Ceiling light panels: the glow, the bloom, and their reflections on the floor are drawn after the darkness.
  const lights = [];
  slices(LIGHT_GAP, dist, camD, (d, k) => {
    const dead = hash(k + 0.5) < dark * 0.45;
    const flicker = dark > 0.25 && hash(k * 7 + Math.floor(clock * 6)) < dark * 0.25;
    lights.push({ d, on: !dead && !flicker });
  });

  // Office darkness for each floor.
  if (dark > 0) {
    ctx.fillStyle = `rgba(0,0,0,${(0.6 * dark).toFixed(3)})`;
    ctx.fillRect(0, 0, W, H);
  }

  // Floor reflections of the lit panels, and the light panels themselves.
  for (const L of lights) {
    const d = L.d;
    if (L.on) {
      ctx.fillStyle = rgba(RGB.glow, 0.05 * fogA(d));
      poly(ctx, [P(g, half, -0.6, d - 0.2, 0), P(g, half, 0.6, d - 0.2, 0), P(g, half, 0.6, d + 1.4, 0), P(g, half, -0.6, d + 1.4, 0)]);
      ctx.fill();
      // Bloom around the panel.
      const [bx, by] = P(g, half, 0, d + 0.6, CEIL_H);
      const br = (1.9 * g.f) / d;
      const grd = ctx.createRadialGradient(bx, by, 0, bx, by, br);
      grd.addColorStop(0, rgba(RGB.glow, 0.28 * fogA(d)));
      grd.addColorStop(1, rgba(RGB.glow, 0));
      ctx.fillStyle = grd;
      ctx.fillRect(bx - br, by - br, br * 2, br * 2);
    }
    ctx.fillStyle = L.on ? rgba(RGB.glow, fogA(d)) : rgba([10, 42, 22], fogA(d));
    poly(ctx, [P(g, half, -0.4, d, CEIL_H), P(g, half, 0.4, d, CEIL_H), P(g, half, 0.4, d + 1.2, CEIL_H), P(g, half, -0.4, d + 1.2, CEIL_H)]);
    ctx.fill();
  }

  // The window at the end of the corridor brightens as sunrise gets close.
  const p = clamp(v.sunProgress || 0, 0, 1);
  const glow = ctx.createRadialGradient(cx, hz, 2, cx, hz, H * (0.16 + 0.32 * p));
  glow.addColorStop(0, rgba(RGB.glow, 0.2 + 0.7 * p));
  glow.addColorStop(0.45, rgba(RGB.bright, 0.1 + 0.35 * p));
  glow.addColorStop(1, rgba(RGB.bright, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
  if (p > 0.05) {
    ctx.fillStyle = rgba(RGB.glow, 0.15 + 0.6 * p);
    poly(ctx, [P(g, half, -0.45, FAR, 0.7), P(g, half, 0.45, FAR, 0.7), P(g, half, 0.45, FAR, 2.9), P(g, half, -0.45, FAR, 2.9)]);
    ctx.fill();
  }

  // Dust in the light, drifting slowly.
  for (let i = 0; i < 34; i++) {
    const y = (hash(i * 5 + 1) + clock * (0.012 + hash(i) * 0.02)) % 1;
    const x = W * hash(i * 7 + 3) + Math.sin(clock * 0.6 + i) * 10;
    ctx.fillStyle = rgba(RGB.bright, (0.1 + 0.25 * hash(i * 9)) * (0.5 + 0.5 * (1 - Math.abs(x - cx) / W)));
    ctx.fillRect(x, y * H * 0.9, 1.5, 1.5);
  }
}

// ---------------------------------------------------------------- sprites
function drawPerson(ctx, g, half, xu, d, phase, clock) {
  const [x, y] = P(g, half, xu, d, 0);
  const h = (1.75 * g.f) / d;
  const w = h * 0.25;
  const step = Math.sin(clock * 4.6 + phase);
  const sway = Math.sin(clock * 1.7 + phase * 2) * w * 0.12;
  const bob = Math.abs(step) * h * 0.01;
  ctx.save();
  ctx.globalAlpha = fogA(d);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // Warning ring on the floor when close.
  if (d < 16) {
    const pulse = 0.5 + 0.5 * Math.sin(clock * 6 + phase);
    ctx.strokeStyle = rgba(RGB.warn, 0.2 + 0.4 * pulse);
    ctx.lineWidth = Math.max(1, h * 0.02);
    ctx.beginPath();
    ctx.ellipse(x, y, w * (1.4 + pulse * 0.4), h * 0.06, 0, 0, TAU);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.beginPath();
  ctx.ellipse(x, y, w * 0.9, h * 0.04, 0, 0, TAU);
  ctx.fill();

  // Each limb is drawn twice: a bright rim underneath, then the dark silhouette on top.
  const limb = (x0, y0, x1, y1, lw) => {
    ctx.strokeStyle = rgba(RGB.bright, 0.95);
    ctx.lineWidth = lw * 1.5;
    seg(ctx, [x0, y0], [x1, y1]);
    ctx.strokeStyle = '#05321a';
    ctx.lineWidth = lw;
    seg(ctx, [x0, y0], [x1, y1]);
  };
  // Legs shuffle, arms are out in front like a sleepwalker.
  limb(x - w * 0.2, y - h * 0.44, x - w * 0.24 + step * w * 0.22, y - bob, w * 0.26);
  limb(x + w * 0.2, y - h * 0.44, x + w * 0.24 - step * w * 0.22, y - bob, w * 0.26);
  limb(x - w * 0.42, y - h * 0.74, x - w * 0.9 + sway, y - h * 0.58, w * 0.2);
  limb(x + w * 0.42, y - h * 0.74, x + w * 0.9 - sway, y - h * 0.58, w * 0.2);

  // Torso.
  const tx = x - w * 0.5;
  const ty = y - h * 0.8;
  ctx.beginPath();
  ctx.moveTo(tx, ty + h * 0.06);
  ctx.lineTo(tx + w * 0.1, ty);
  ctx.lineTo(tx + w * 0.9, ty);
  ctx.lineTo(tx + w, ty + h * 0.06);
  ctx.lineTo(tx + w * 0.92, ty + h * 0.42);
  ctx.lineTo(tx + w * 0.08, ty + h * 0.42);
  ctx.closePath();
  ctx.strokeStyle = rgba(RGB.bright, 0.95);
  ctx.lineWidth = Math.max(1.2, h * 0.02);
  ctx.fillStyle = '#05321a';
  ctx.fill();
  ctx.stroke();

  // Head, tipped forward, eyes closed.
  const hx = x + sway * 0.3;
  const hy = y - h * 0.9 + bob;
  ctx.beginPath();
  ctx.arc(hx, hy, h * 0.085, 0, TAU);
  ctx.fillStyle = '#05321a';
  ctx.fill();
  ctx.strokeStyle = rgba(RGB.bright, 0.95);
  ctx.lineWidth = Math.max(1, h * 0.018);
  ctx.stroke();
  ctx.strokeStyle = rgba(RGB.bright, 0.8);
  ctx.lineWidth = Math.max(1, h * 0.012);
  seg(ctx, [hx - h * 0.04, hy + h * 0.01], [hx - h * 0.01, hy + h * 0.012]);
  seg(ctx, [hx + h * 0.01, hy + h * 0.012], [hx + h * 0.04, hy + h * 0.01]);

  // Sleep "z" that rises and fades, for the nearer walkers.
  if (d < 34) {
    const k = (clock * 0.55 + phase / TAU) % 1;
    ctx.fillStyle = rgba(RGB.warn, 0.9 * (1 - k));
    ctx.font = font(h * (0.1 + 0.08 * k), true);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('z', hx + h * 0.12, hy - h * 0.12 - k * h * 0.28);
  }
  ctx.restore();
}

function drawSpill(ctx, g, half, xu, d, size, clock, phase) {
  const [x, y] = P(g, half, xu, d, 0);
  const r = (0.42 * size * g.f) / d;
  const ry = r * 0.36;
  ctx.save();
  ctx.globalAlpha = fogA(d);
  // Glow on the floor.
  const halo = ctx.createRadialGradient(x, y, r * 0.2, x, y, r * 1.7);
  halo.addColorStop(0, rgba(RGB.glow, 0.32));
  halo.addColorStop(0.6, rgba(RGB.bright, 0.12));
  halo.addColorStop(1, rgba(RGB.bright, 0));
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.ellipse(x, y, r * 1.7, ry * 1.7, 0, 0, TAU);
  ctx.fill();
  // The puddle: an irregular, slowly wobbling blob.
  ctx.beginPath();
  for (let i = 0; i <= 26; i++) {
    const a = (i / 26) * TAU;
    const wob = 1 + 0.12 * Math.sin(a * 3 + phase) + 0.07 * Math.sin(a * 5 - phase * 2 + clock * 1.2);
    const px = x + Math.cos(a) * r * wob;
    const py = y + Math.sin(a) * ry * wob;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  const body = ctx.createRadialGradient(x, y - ry * 0.2, r * 0.05, x, y, r);
  body.addColorStop(0, rgba(RGB.glow, 0.95));
  body.addColorStop(0.55, rgba(RGB.mid, 0.75));
  body.addColorStop(1, rgba(RGB.dark, 0.6));
  ctx.fillStyle = body;
  ctx.fill();
  ctx.strokeStyle = rgba(RGB.bright, 0.95);
  ctx.lineWidth = Math.max(1, r * 0.05);
  ctx.stroke();
  // Light glints.
  ctx.fillStyle = rgba(RGB.glow, 1);
  for (let k = 0; k < 3; k++) {
    const a = clock * 1.6 + k * 2.1 + phase;
    const tw = 0.5 + 0.5 * Math.sin(clock * 5 + k * 3);
    const sx = x + Math.cos(a) * r * 0.55;
    const sy = y + Math.sin(a) * ry * 0.55;
    ctx.globalAlpha = fogA(d) * tw;
    ctx.fillRect(sx - r * 0.03, sy - r * 0.03, Math.max(1.5, r * 0.06), Math.max(1.5, r * 0.06));
  }
  ctx.restore();
}

function drawCup(ctx, g, half, xu, d, clock, phase) {
  const [x, y] = P(g, half, xu, d, 0);
  const u = (1.3 * g.f) / d;
  ctx.save();
  ctx.globalAlpha = fogA(d);
  const pulse = 0.5 + 0.5 * Math.sin(clock * 4 + phase);
  // Halo on the floor, pulsing.
  const halo = ctx.createRadialGradient(x, y - 0.1 * u, 0, x, y - 0.1 * u, 0.9 * u);
  halo.addColorStop(0, rgba(RGB.glow, 0.35 + 0.2 * pulse));
  halo.addColorStop(1, rgba(RGB.bright, 0));
  ctx.fillStyle = halo;
  ctx.fillRect(x - u, y - 1.1 * u, 2 * u, 1.2 * u);
  // Cup: a tapered body, a lid and a band.
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(x - 0.075 * u, y - 0.26 * u);
  ctx.lineTo(x + 0.075 * u, y - 0.26 * u);
  ctx.lineTo(x + 0.06 * u, y - 0.02 * u);
  ctx.lineTo(x - 0.06 * u, y - 0.02 * u);
  ctx.closePath();
  ctx.fillStyle = rgba(RGB.glow, 0.95);
  ctx.fill();
  ctx.strokeStyle = rgba(RGB.mid, 1);
  ctx.lineWidth = Math.max(1, u * 0.012);
  ctx.stroke();
  ctx.fillStyle = rgba(RGB.mid, 1);
  ctx.fillRect(x - 0.085 * u, y - 0.29 * u, 0.17 * u, 0.04 * u);
  ctx.fillStyle = rgba(RGB.ink, 0.8);
  ctx.fillRect(x - 0.07 * u, y - 0.18 * u, 0.14 * u, 0.06 * u);
  // Steam.
  ctx.strokeStyle = rgba(RGB.bright, 0.8);
  ctx.lineWidth = Math.max(1, u * 0.018);
  ctx.beginPath();
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const sx = x + Math.sin(clock * 3 + t * 6 + phase) * 0.05 * u;
    const sy = y - (0.36 + t * 0.4) * u;
    if (i === 0) ctx.moveTo(sx, sy);
    else ctx.lineTo(sx, sy);
  }
  ctx.globalAlpha = fogA(d) * (0.5 + 0.4 * pulse);
  ctx.stroke();
  ctx.restore();
}

// The mop cart, seen from behind. Wheels roll with distance; the mop strands sway with speed.
function drawCart(ctx, g, v) {
  const { hz, cx } = g;
  const d = v.camDepth;
  const s = g.f / d;
  const x = cx + (v.player.x * v.corridorHalf * g.f) / d;
  const yb = hz + (CAM_H * g.f) / d;
  const spd = v.player.speed || 0;
  const bob = Math.sin(v.clock * (7 + spd * 0.35)) * s * 0.006;
  const flick = v.stunned && Math.floor(v.clock * 14) % 2;
  ctx.save();
  if (flick) ctx.globalAlpha = 0.4;

  // Floor shadow and a pool of light under the cart.
  const pool = ctx.createRadialGradient(x, yb, 0, x, yb, 1.2 * s);
  pool.addColorStop(0, rgba(RGB.glow, 0.16));
  pool.addColorStop(1, rgba(RGB.glow, 0));
  ctx.fillStyle = pool;
  ctx.fillRect(x - 1.3 * s, yb - 0.6 * s, 2.6 * s, 1.2 * s);
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.beginPath();
  ctx.ellipse(x, yb + 0.02 * s, 0.85 * s, 0.14 * s, 0, 0, TAU);
  ctx.fill();

  // Boost and sprint aura.
  if (v.boost || v.sprint) {
    const aura = ctx.createRadialGradient(x, yb - 0.6 * s, 0.1 * s, x, yb - 0.6 * s, 1.1 * s);
    aura.addColorStop(0, rgba(RGB.glow, v.boost ? 0.32 : 0.14));
    aura.addColorStop(1, rgba(RGB.glow, 0));
    ctx.fillStyle = aura;
    ctx.fillRect(x - 1.2 * s, yb - 1.7 * s, 2.4 * s, 1.8 * s);
  }

  // Wheels.
  const rot = (v.distance || 0) * 3.2;
  for (const wx of [-0.34, 0.34]) {
    const cxw = x + wx * s;
    const cyw = yb - 0.08 * s;
    const r = 0.09 * s;
    ctx.fillStyle = '#010803';
    ctx.beginPath();
    ctx.arc(cxw, cyw, r, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = rgba(RGB.bright, 0.9);
    ctx.lineWidth = Math.max(1, s * 0.02);
    ctx.stroke();
    ctx.strokeStyle = rgba(RGB.mid, 0.9);
    for (let i = 0; i < 3; i++) {
      const a = rot + (i * TAU) / 3;
      seg(ctx, [cxw, cyw], [cxw + Math.cos(a) * r * 0.85, cyw + Math.sin(a) * r * 0.85]);
    }
  }

  // Mop head and strands. The strands swing with speed.
  const swing = Math.sin(v.clock * (5 + spd * 0.3)) * (0.03 + spd / 16 * 0.09) * s;
  ctx.fillStyle = rgba(RGB.dark, 1);
  ctx.strokeStyle = rgba(RGB.mid, 1);
  ctx.lineWidth = Math.max(1, s * 0.02);
  poly(ctx, [
    [x - 0.46 * s, yb - 0.2 * s],
    [x + 0.46 * s, yb - 0.2 * s],
    [x + 0.4 * s, yb - 0.11 * s],
    [x - 0.4 * s, yb - 0.11 * s],
  ]);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = rgba(RGB.glow, 0.85);
  ctx.lineWidth = Math.max(1, s * 0.012);
  for (let i = 0; i < 10; i++) {
    const bx = x - 0.4 * s + (i / 9) * 0.8 * s;
    const sway = swing * (0.5 + 0.5 * Math.sin(i * 1.7));
    seg(ctx, [bx, yb - 0.12 * s], [bx + sway, yb + 0.01 * s]);
  }

  // Bucket: a tapered tub with water and a bright rim.
  ctx.beginPath();
  ctx.moveTo(x - 0.38 * s, yb - 0.6 * s + bob);
  ctx.lineTo(x + 0.38 * s, yb - 0.6 * s + bob);
  ctx.lineTo(x + 0.29 * s, yb - 0.24 * s + bob);
  ctx.lineTo(x - 0.29 * s, yb - 0.24 * s + bob);
  ctx.closePath();
  ctx.fillStyle = rgba(RGB.dark, 1);
  ctx.fill();
  ctx.strokeStyle = rgba(RGB.bright, 1);
  ctx.lineWidth = Math.max(1, s * 0.022);
  ctx.stroke();
  ctx.fillStyle = rgba(RGB.mid, 0.85);
  ctx.beginPath();
  ctx.ellipse(x, yb - 0.6 * s + bob, 0.36 * s, 0.07 * s, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = rgba(RGB.glow, 0.7);
  const glint = (Math.sin(v.clock * 3) * 0.5 + 0.5) * 0.2 * s;
  ctx.fillRect(x - 0.22 * s + glint, yb - 0.62 * s + bob, 0.1 * s, 0.02 * s);

  // Handle and grip, with a small lamp at the top.
  ctx.strokeStyle = rgba(RGB.glow, 1);
  ctx.lineWidth = Math.max(1.5, s * 0.045);
  seg(ctx, [x + 0.28 * s, yb - 0.6 * s + bob], [x + 0.5 * s, yb - 1.52 * s]);
  seg(ctx, [x + 0.42 * s, yb - 1.52 * s], [x + 0.62 * s, yb - 1.46 * s]);
  ctx.fillStyle = rgba(RGB.warn, 0.95);
  ctx.beginPath();
  ctx.arc(x + 0.5 * s, yb - 1.6 * s, 0.05 * s, 0, TAU);
  ctx.fill();
  const lampGlow = ctx.createRadialGradient(x + 0.5 * s, yb - 1.6 * s, 0, x + 0.5 * s, yb - 1.6 * s, 0.35 * s);
  lampGlow.addColorStop(0, rgba(RGB.warn, 0.35));
  lampGlow.addColorStop(1, rgba(RGB.warn, 0));
  ctx.fillStyle = lampGlow;
  ctx.fillRect(x + 0.1 * s, yb - 2.0 * s, 0.8 * s, 0.8 * s);

  // Stunned: little stars circle the handle.
  if (v.stunned) {
    ctx.fillStyle = rgba(RGB.low, 1);
    ctx.font = font(s * 0.22, true);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < 3; i++) {
      const a = v.clock * 6 + (i * TAU) / 3;
      ctx.fillText('*', x + 0.5 * s + Math.cos(a) * 0.3 * s, yb - 1.65 * s + Math.sin(a) * 0.1 * s);
    }
  }
  ctx.restore();
}

function drawSprites(ctx, g, v) {
  const half = v.corridorHalf;
  const camD = v.camDepth;
  const list = [];
  for (const s of v.spills) {
    const d = s.z + camD;
    if (d > NEAR && d < FAR) list.push([d, () => drawSpill(ctx, g, half, s.x, d, s.size, v.clock, s.x * 13)]);
  }
  for (const c of v.cups) {
    const d = c.z + camD;
    if (d > NEAR && d < FAR) list.push([d, () => drawCup(ctx, g, half, c.x, d, v.clock, c.x * 7)]);
  }
  for (const e of v.employees) {
    const d = e.z + camD;
    if (d > NEAR && d < FAR) list.push([d, () => drawPerson(ctx, g, half, e.x, d, e.phase, v.clock)]);
  }
  list.push([camD, () => drawCart(ctx, g, v)]);
  list.sort((a, b) => b[0] - a[0]);
  for (const [, draw] of list) draw();
}

// Speed streaks from the vanishing point while pushing or boosted.
function drawSpeed(ctx, g, v) {
  if (!v.sprint && !v.boost) return;
  const k0 = v.boost ? 0.55 : 0.35;
  ctx.save();
  ctx.lineWidth = 1.3;
  for (let i = 0; i < 30; i++) {
    const seed = i * 1.37;
    const k = (v.clock * 1.8 + seed) % 1;
    const a = seed * 2.4;
    const r0 = 0.05 + k * 0.6;
    const r1 = r0 + 0.05 + k * 0.1;
    ctx.strokeStyle = rgba(RGB.glow, k0 * k);
    seg(ctx, [g.cx + Math.cos(a) * r0 * g.W * 0.55, g.hz + Math.sin(a) * r0 * g.H * 0.9], [g.cx + Math.cos(a) * r1 * g.W * 0.55, g.hz + Math.sin(a) * r1 * g.H * 0.9]);
  }
  ctx.restore();
}

// ---------------------------------------------------------------- effects
function cartAnchor(g, v) {
  const d = v.camDepth;
  return { x: g.cx + (v.player.x * v.corridorHalf * g.f) / d, y: g.hz + (CAM_H * g.f) / d, s: g.f / d };
}

function screenOf(g, v, z, x) {
  const d = Math.max(NEAR, z + v.camDepth);
  const [px, py] = P(g, v.corridorHalf, x, d, 0);
  return { x: px, y: py, s: g.f / d };
}

// How many floating texts are still alive, so a new one can stack above them instead of on top.
function textSlot() {
  let n = 0;
  for (const p of fx.parts) if (p.kind === 'text') n++;
  return Math.min(n, 4);
}

function mopFx(a, multiplier, value) {
  const { x, y, s } = a;
  part({ kind: 'ring', x, y, r0: 0.1 * s, r1: 0.7 * s, w: 2.5, c: RGB.glow, life: 0.45 });
  for (let i = 0; i < 16; i++) {
    const ang = -Math.PI + Math.random() * Math.PI;
    const sp = 90 + Math.random() * 220;
    part({
      kind: 'spark',
      x: x + (Math.random() - 0.5) * 0.6 * s,
      y,
      vx: Math.cos(ang) * sp,
      vy: Math.sin(ang) * sp,
      g: 300,
      drag: 1.2,
      life: 0.5 + Math.random() * 0.4,
      c: Math.random() < 0.5 ? RGB.glow : RGB.bright,
    });
  }
  // The popup shows the points this mop was worth, and the chain when it multiplies.
  const pts = Math.round((value || 50) * multiplier);
  const text = multiplier > 1 ? `+${pts}  CHAIN x${multiplier}` : `+${pts}`;
  const fsz = clamp(s * 0.2, 13, 24);
  part({ kind: 'text', text, x, y: y - 0.9 * s - textSlot() * fsz * 1.35, fs: fsz, vy: -60, life: 0.9, c: multiplier > 1 ? RGB.warn : RGB.glow });
}

function bumpFx(a) {
  const { x, y, s } = a;
  part({ kind: 'ring', x, y, r0: 0.2 * s, r1: 1.4 * s, w: 4, c: RGB.low, life: 0.55 });
  part({ kind: 'ring', x, y, r0: 0.1 * s, r1: 0.9 * s, w: 2, c: RGB.warn, life: 0.4 });
  const cols = [RGB.low, RGB.warn, RGB.glow];
  for (let i = 0; i < 22; i++) {
    const ang = Math.random() * TAU;
    const sp = 120 + Math.random() * 260;
    part({
      kind: 'spark',
      x,
      y: y - 0.3 * s,
      vx: Math.cos(ang) * sp,
      vy: Math.sin(ang) * sp - 80,
      g: 520,
      drag: 0.6,
      life: 0.5 + Math.random() * 0.5,
      c: cols[i % 3],
    });
  }
  const fsz = clamp(s * 0.3, 16, 34);
  part({ kind: 'text', text: 'OUCH!', x, y: y - 1.2 * s - textSlot() * fsz * 1.35, fs: fsz, vy: -40, life: 1.0, c: RGB.low });
}

function coffeeFx(a) {
  const { x, y, s } = a;
  part({ kind: 'ring', x, y, r0: 0.3 * s, r1: 1.1 * s, w: 3, c: RGB.warn, life: 0.6 });
  for (let i = 0; i < 8; i++) {
    part({
      kind: 'steam',
      x: x + (Math.random() - 0.5) * 0.5 * s,
      y: y - 0.4 * s,
      vx: (Math.random() - 0.5) * 20,
      vy: -40 - Math.random() * 30,
      size: (0.08 + Math.random() * 0.06) * s,
      life: 1.3 + Math.random() * 0.5,
      c: RGB.glow,
      a: 0.6,
    });
  }
  const fsz = clamp(s * 0.2, 13, 24);
  part({ kind: 'text', text: 'COFFEE! BOOST', x, y: y - 1.2 * s - textSlot() * fsz * 1.35, fs: fsz, vy: -50, life: 1.1, c: RGB.warn });
}

function floorFx() {
  fx.wipe = 1;
  for (let i = 0; i < 40; i++) {
    part({
      kind: 'dot',
      x: Math.random() * fx.W,
      y: -4 - Math.random() * fx.H * 0.3,
      vx: (Math.random() - 0.5) * 20,
      vy: 80 + Math.random() * 160,
      size: 1 + Math.random() * 1.5,
      life: 1.6 + Math.random() * 0.8,
      c: RGB.bright,
      a: 0.8,
    });
  }
}

// Works out what happened since the last frame from changes in the view: a spill or cup that
// vanished near the cart was collected, and a jump in flash means a bump.
function senseEvents(v, g) {
  const prev = fx.prev;
  const newRun = !prev || v.distance < prev.distance - 2;
  if (newRun) {
    fx.parts.length = 0;
    fx.wipe = 0;
  } else {
    const gone = (before, now) =>
      before.filter((o) => !now.some((n) => Math.abs(n.x - o.x) < 1e-3 && n.z <= o.z + 0.05 && n.z >= o.z - 1.2));
    for (const s of gone(prev.spills, v.spills)) {
      const p = screenOf(g, v, s.z, s.x);
      mopFx(p, v.multiplier, s.value);
    }
    for (const c of gone(prev.cups, v.cups)) {
      const p = screenOf(g, v, c.z, c.x);
      coffeeFx(p);
    }
    if (v.flash > prev.flash + 0.3) bumpFx(cartAnchor(g, v));
    if (v.floor.index > prev.floor) floorFx();
  }
  const near = (o) => o.z > -0.9 && o.z < 1.7;
  fx.prev = {
    distance: v.distance,
    flash: v.flash,
    floor: v.floor.index,
    spills: v.spills.filter(near).map((s) => ({ x: s.x, z: s.z, value: s.value })),
    cups: v.cups.filter(near).map((c) => ({ x: c.x, z: c.z })),
  };
}

function drawParts(ctx) {
  for (const p of fx.parts) {
    const k = p.t / p.life;
    const e = 1 - k;
    const x = p.x;
    const y = p.y;
    switch (p.kind) {
      case 'dot':
        ctx.fillStyle = rgba(p.c, e * p.a);
        ctx.fillRect(x, y, p.size, p.size);
        break;
      case 'spark':
        ctx.strokeStyle = rgba(p.c, e * p.a);
        ctx.lineWidth = 1.6;
        seg(ctx, [x, y], [x - p.vx * 0.05, y - p.vy * 0.05]);
        break;
      case 'ring': {
        const r = p.r0 + (p.r1 - p.r0) * (1 - (1 - k) * (1 - k));
        ctx.strokeStyle = rgba(p.c, e * 0.9);
        ctx.lineWidth = p.w * e + 0.5;
        ctx.beginPath();
        ctx.ellipse(x, y, r, r * 0.45, 0, 0, TAU);
        ctx.stroke();
        break;
      }
      case 'steam':
        ctx.fillStyle = rgba(p.c, e * p.a * 0.5);
        ctx.beginPath();
        ctx.arc(x, y, p.size * (1 + k * 1.5), 0, TAU);
        ctx.fill();
        break;
      case 'text':
        ctx.font = font(p.fs, true);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.shadowColor = rgba(p.c, 0.8);
        ctx.shadowBlur = 10;
        ctx.fillStyle = rgba(p.c, Math.min(1, e * 1.6));
        ctx.fillText(p.text, x, y);
        ctx.shadowBlur = 0;
        break;
      default:
        break;
    }
  }
  ctx.shadowBlur = 0;
}

// A green band sweeps down the screen when a new floor starts.
function drawWipe(ctx, g) {
  if (fx.wipe <= 0) return;
  const { W, H } = g;
  const t = fx.wipe;
  const y = H * (1 - t) * 1.1 - H * 0.05;
  const grd = ctx.createLinearGradient(0, y - H * 0.12, 0, y + 6);
  grd.addColorStop(0, rgba(RGB.bright, 0));
  grd.addColorStop(1, rgba(RGB.glow, 0.35 * t));
  ctx.fillStyle = grd;
  ctx.fillRect(0, y - H * 0.12, W, H * 0.12 + 6);
}

// ---------------------------------------------------------------- post and HUD
function drawPost(ctx, W, H, clock, warn) {
  ctx.fillStyle = 'rgba(0,0,0,0.2)';
  for (let y = 0; y < H; y += 3) ctx.fillRect(0, y, W, 1);
  // A slow roll of brightness down the screen.
  const by = ((clock * 0.16) % 1) * (H + 160) - 80;
  const roll = ctx.createLinearGradient(0, by - 80, 0, by + 80);
  roll.addColorStop(0, rgba(RGB.bright, 0));
  roll.addColorStop(0.5, rgba(RGB.bright, 0.035));
  roll.addColorStop(1, rgba(RGB.bright, 0));
  ctx.fillStyle = roll;
  ctx.fillRect(0, by - 80, W, 160);
  const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.38, W / 2, H / 2, Math.max(W, H) * 0.78);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,0.8)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);
  if (warn > 0) {
    const pulse = 0.6 + 0.4 * Math.sin(clock * 5);
    const rg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.4, W / 2, H / 2, Math.max(W, H) * 0.75);
    rg.addColorStop(0, rgba(RGB.low, 0));
    rg.addColorStop(1, rgba(RGB.low, 0.22 * warn * pulse));
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, W, H);
  }
}

function panel(ctx, x, y, w, h, accent = RGB.mid, alpha = 0.8) {
  ctx.fillStyle = `rgba(1,14,6,${alpha})`;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = rgba(accent, 0.55);
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  const c = Math.min(w, h) * 0.16;
  ctx.strokeStyle = rgba(accent, 1);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x, y + c);
  ctx.lineTo(x, y);
  ctx.lineTo(x + c, y);
  ctx.moveTo(x + w - c, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + c);
  ctx.moveTo(x + w, y + h - c);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x + w - c, y + h);
  ctx.moveTo(x + c, y + h);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x, y + h - c);
  ctx.stroke();
}

const css = (c) => (Array.isArray(c) ? rgba(c) : c);

function bar(ctx, x, y, w, h, ratio, color) {
  ctx.fillStyle = 'rgba(1,20,8,0.9)';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = css(color);
  ctx.fillRect(x, y, w * clamp(ratio, 0, 1), h);
  ctx.strokeStyle = rgba(RGB.line, 1);
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
}

// A row of square segments: the retro energy meter.
function segBar(ctx, x, y, w, h, ratio, n, color) {
  const gap = Math.max(2, w * 0.01);
  const sw = (w - gap * (n - 1)) / n;
  for (let i = 0; i < n; i++) {
    const on = i + 0.5 < ratio * n;
    ctx.fillStyle = on ? css(color) : rgba(RGB.line, 0.22);
    ctx.fillRect(x + i * (sw + gap), y, sw, h);
  }
}

function mmss(sec) {
  const s = Math.max(0, Math.ceil(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

// Shrinks the font until text fits maxW. Sets ctx.font and returns the size used.
function fit(ctx, text, px, bold, maxW) {
  let size = Math.max(6, Math.round(px));
  ctx.font = font(size, bold);
  while (size > 6 && ctx.measureText(text).width > maxW) {
    size -= 1;
    ctx.font = font(size, bold);
  }
  return size;
}

function drawHud(ctx, g, v) {
  const { W, H } = g;
  // Scale to the smaller side so portrait phones keep every panel on screen.
  const narrow = W < 640;
  const fs = clamp(Math.min(H / 34, W / (narrow ? 30 : 40)), 10, 24);
  const m = fs * 0.9;
  // Each side panel gets at most half the width, so left and right never overlap.
  const half = (W - 2 * m - fs) / 2;
  const blink = Math.floor(v.clock * 4) % 2;
  ctx.save();
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';

  // Top left: floor, score and chain.
  const lw = Math.min(fs * 21, half);
  const lh = fs * 7.2;
  panel(ctx, m, m, lw, lh, RGB.mid);
  const inner = lw - fs * 2;
  fit(ctx, 'NIGHT SHIFT / CURRENT FLOOR', fs * 0.8, true, inner);
  ctx.fillStyle = rgba(RGB.mid);
  ctx.fillText('NIGHT SHIFT / CURRENT FLOOR', m + fs, m + fs * 1.0);
  fit(ctx, v.floor.name, fs * 1.1, true, inner);
  ctx.fillStyle = rgba(RGB.bright);
  ctx.fillText(v.floor.name, m + fs, m + fs * 2.3);
  fit(ctx, 'SCORE', fs * 0.8, true, inner);
  ctx.fillStyle = rgba(RGB.mid);
  ctx.fillText('SCORE', m + fs, m + fs * 3.9);
  fit(ctx, String(v.score).padStart(6, '0'), fs * 1.8, true, inner);
  ctx.fillStyle = rgba(RGB.glow);
  ctx.fillText(String(v.score).padStart(6, '0'), m + fs, m + fs * 5.3);
  // Chain pips: three per multiplier step.
  const px = m + lw - fs * 1;
  const pips = v.combo === 0 ? 0 : ((v.combo - 1) % 3) + 1;
  ctx.textAlign = 'right';
  fit(ctx, v.multiplier > 1 ? `CHAIN x${v.multiplier}` : 'CHAIN', fs * 0.8, true, lw * 0.4);
  ctx.fillStyle = v.multiplier > 1 ? rgba(RGB.warn) : rgba(RGB.mid);
  ctx.fillText(v.multiplier > 1 ? `CHAIN x${v.multiplier}` : 'CHAIN', px, m + fs * 3.9);
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = i < pips ? (v.multiplier > 1 ? rgba(RGB.warn) : rgba(RGB.bright)) : rgba(RGB.line, 0.3);
    ctx.fillRect(px - fs * 1.1 - i * fs * 1.2 - fs * 0.6, m + fs * 4.7, fs * 0.9, fs * 0.9);
  }

  // Top right: sunrise clock.
  const rw = Math.min(fs * 16, half);
  const rh = fs * 6.2;
  const rx = W - m - rw;
  const left = Math.max(0, v.sunrise);
  const low = left < 15;
  panel(ctx, rx, m, rw, rh, low ? RGB.low : RGB.mid);
  ctx.textAlign = 'left';
  fit(ctx, 'SUNRISE IN', fs * 0.8, true, rw - fs * 2);
  ctx.fillStyle = low ? rgba(RGB.low) : rgba(RGB.mid);
  ctx.fillText('SUNRISE IN', rx + fs, m + fs * 1.0);
  ctx.textAlign = 'right';
  fit(ctx, mmss(left), fs * 1.8, true, rw - fs * 2);
  ctx.fillStyle = low ? (blink ? rgba(RGB.low) : rgba(RGB.warn)) : rgba(RGB.warn);
  ctx.fillText(mmss(left), rx + rw - fs, m + fs * 2.6);
  const bx = rx + fs;
  const bw = rw - fs * 2;
  const by = m + fs * 4.5;
  bar(ctx, bx, by, bw, fs * 0.7, left / v.sunriseTotal, low ? RGB.low : RGB.warn);
  // Ticks every 10 seconds of the remaining clock.
  ctx.fillStyle = rgba(RGB.glow, 0.5);
  for (let t = 10; t < v.sunriseTotal; t += 10) ctx.fillRect(bx + bw * (t / v.sunriseTotal), by - fs * 0.3, 1, fs * 1.3);

  // Bottom left: energy in segments.
  const ew = Math.min(fs * 17, half);
  const eh = fs * 5.2;
  const ey = H - m - eh;
  const elow = v.energy < 25;
  panel(ctx, m, ey, ew, eh, elow ? RGB.low : RGB.mid);
  ctx.textAlign = 'left';
  fit(ctx, 'ENERGY', fs * 0.8, true, ew - fs * 2);
  ctx.fillStyle = elow ? rgba(RGB.low) : rgba(RGB.mid);
  ctx.fillText('ENERGY', m + fs, ey + fs * 1.0);
  ctx.textAlign = 'right';
  fit(ctx, String(Math.ceil(v.energy)).padStart(3, ' '), fs * 1.4, true, ew * 0.4);
  ctx.fillStyle = elow && blink ? rgba(RGB.low) : rgba(RGB.glow);
  ctx.fillText(String(Math.ceil(v.energy)).padStart(3, ' '), m + ew - fs, ey + fs * 1.1);
  segBar(ctx, m + fs, ey + fs * 2.6, ew - fs * 2, fs * 1.3, v.energy / v.energyMax, 20, elow ? (blink ? RGB.low : RGB.warn) : RGB.mid);

  // Bottom right: roof progress with the floor marks.
  const rfw = Math.min(fs * 17, half);
  const rfy = H - m - eh;
  const rfx = W - m - rfw;
  const ratio = clamp(v.distance / v.trackLength, 0, 1);
  panel(ctx, rfx, rfy, rfw, eh, RGB.mid);
  ctx.textAlign = 'left';
  fit(ctx, 'ROOF', fs * 0.8, true, rfw - fs * 2);
  ctx.fillStyle = rgba(RGB.mid);
  ctx.fillText('ROOF', rfx + fs, rfy + fs * 1.0);
  ctx.textAlign = 'right';
  fit(ctx, `${Math.floor(ratio * 100)}%`, fs * 1.4, true, rfw * 0.4);
  ctx.fillStyle = rgba(RGB.glow);
  ctx.fillText(`${Math.floor(ratio * 100)}%`, rfx + rfw - fs, rfy + fs * 1.1);
  const tx0 = rfx + fs;
  const tx1 = rfx + rfw - fs;
  const ty = rfy + fs * 3.4;
  bar(ctx, tx0, ty - fs * 0.35, tx1 - tx0, fs * 0.7, ratio, RGB.mid);
  ctx.font = font(fs * 0.7, true);
  ctx.textAlign = 'center';
  for (let i = 1; i <= 4; i++) {
    const fxp = tx0 + (tx1 - tx0) * (i / 4);
    ctx.fillStyle = rgba(RGB.glow, 0.6);
    ctx.fillRect(fxp - 0.5, ty - fs * 0.6, 1, fs * 1.2);
  }
  // The cart marker on the track.
  const mxp = tx0 + (tx1 - tx0) * ratio;
  ctx.fillStyle = rgba(RGB.warn);
  ctx.beginPath();
  ctx.moveTo(mxp, ty - fs * 0.85);
  ctx.lineTo(mxp + fs * 0.35, ty - fs * 1.35);
  ctx.lineTo(mxp - fs * 0.35, ty - fs * 1.35);
  ctx.closePath();
  ctx.fill();

  // Status row, centred and kept below the top panels.
  const sy = m + Math.max(lh, rh) + fs * 1.3;
  ctx.textAlign = 'center';
  ctx.font = font(fs * 1.1, true);
  if (v.stunned) {
    ctx.fillStyle = rgba(RGB.low);
    fit(ctx, 'OUCH! CART STUNNED', fs * 1.1, true, W * 0.5);
    ctx.fillText('OUCH! CART STUNNED', W / 2, sy);
  } else if (v.boost) {
    ctx.fillStyle = rgba(RGB.warn);
    const label = `COFFEE BOOST ${v.boostLeft.toFixed(1)}s`;
    fit(ctx, label, fs * 1.1, true, W * 0.5);
    ctx.fillText(label, W / 2, sy);
    bar(ctx, W / 2 - fs * 7, sy + fs * 1.1, fs * 14, fs * 0.5, v.boostLeft / 3, RGB.warn);
  } else if (v.sprint) {
    ctx.fillStyle = rgba(RGB.glow);
    const n = 1 + (Math.floor(v.clock * 8) % 3);
    fit(ctx, `PUSH ${'>'.repeat(n)}`, fs * 1.1, true, W * 0.5);
    ctx.fillText(`PUSH ${'>'.repeat(n)}`, W / 2, sy);
  }
  if (v.muted) {
    ctx.textAlign = 'right';
    ctx.fillStyle = rgba(RGB.mid);
    fit(ctx, 'SOUND OFF (M)', fs * 0.8, true, W * 0.3);
    ctx.fillText('SOUND OFF (M)', W - m, sy);
  }

  // Floor banner: fades in, holds, then fades out. Shrinks to fit the width.
  if (v.banner) {
    const elapsed = 2.2 - v.banner.t;
    const a = clamp(Math.min(elapsed / 0.3, v.banner.t / 0.6), 0, 1);
    const size = fit(ctx, v.banner.text, clamp(H / 9, 20, 60), true, W * 0.92);
    ctx.globalAlpha = a;
    ctx.textAlign = 'center';
    ctx.shadowColor = rgba(RGB.bright, 0.9);
    ctx.shadowBlur = 18;
    ctx.fillStyle = rgba(RGB.glow);
    const by2 = H * 0.4;
    ctx.fillText(v.banner.text, W / 2, by2);
    ctx.shadowBlur = 0;
    const sub = v.floor.index === 0 ? 'FIRST SHIFT. KEEP THE CART MOVING.' : 'THE LIGHTS ARE DIMMER. THE DESKS ARE BUSIER.';
    fit(ctx, sub, fs * 0.9, true, W * 0.92);
    ctx.fillStyle = rgba(RGB.warn);
    ctx.fillText(sub, W / 2, by2 + size * 0.9);
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

// ---------------------------------------------------------------- public API
export function drawGame(ctx, W, H, v) {
  const g = geom(W, H);
  fx.W = W;
  fx.H = H;
  tick(v.clock);
  senseEvents(v, g);

  ctx.save();
  if (v.shake > 0) {
    const a = v.shake * 6;
    ctx.translate((Math.random() * 2 - 1) * a, (Math.random() * 2 - 1) * a);
  }
  drawWorld(ctx, g, v);
  drawSpeed(ctx, g, v);
  drawSprites(ctx, g, v);
  drawParts(ctx);
  drawWipe(ctx, g);
  ctx.restore();
  if (v.flash > 0) {
    ctx.fillStyle = `rgba(220,255,200,${(v.flash * 0.3).toFixed(3)})`;
    ctx.fillRect(0, 0, W, H);
  }
  drawPost(ctx, W, H, v.clock, v.energy < 25 ? 1 : v.sunrise < 10 ? 0.5 : 0);
  drawHud(ctx, g, v);
  if (v.paused) drawPaused(ctx, W, H);
}

function drawPaused(ctx, W, H) {
  const fs = clamp(Math.min(H / 24, W / 30), 12, 36);
  ctx.save();
  ctx.fillStyle = rgba(RGB.ink, 0.72);
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = rgba(RGB.bright, 0.9);
  ctx.shadowBlur = 18;
  ctx.fillStyle = rgba(RGB.glow);
  fit(ctx, 'PAUSED', fs * 2.4, true, W * 0.9);
  ctx.fillText('PAUSED', W / 2, H * 0.45);
  ctx.shadowBlur = 0;
  ctx.fillStyle = rgba(RGB.mid);
  fit(ctx, 'P RESUMES  ·  R RESTARTS THE SHIFT', fs * 0.9, true, W * 0.9);
  ctx.fillText('P RESUMES  ·  R RESTARTS THE SHIFT', W / 2, H * 0.45 + fs * 2.2);
  ctx.restore();
}

function keycap(ctx, x, y, label, fs) {
  ctx.font = font(fs * 0.9, true);
  const w = ctx.measureText(label).width + fs * 1.2;
  const h = fs * 1.7;
  roundRect(ctx, x, y - h / 2, w, h, fs * 0.3);
  ctx.fillStyle = rgba(RGB.mid, 0.16);
  ctx.fill();
  ctx.strokeStyle = rgba(RGB.mid, 1);
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = rgba(RGB.warn);
  ctx.textAlign = 'center';
  ctx.fillText(label, x + w / 2, y + 0.5);
  return w;
}

// Little pictures for the title: a spill, a sleepwalker, a coffee cup and the roof.
function icon(ctx, kind, x, y, s, clock) {
  ctx.save();
  if (kind === 'spill') {
    const pulse = 0.85 + 0.15 * Math.sin(clock * 4);
    ctx.fillStyle = rgba(RGB.glow, 0.25);
    ctx.beginPath();
    ctx.ellipse(x, y, s * 0.9 * pulse, s * 0.4 * pulse, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = rgba(RGB.mid, 0.9);
    ctx.beginPath();
    ctx.ellipse(x, y, s * 0.6, s * 0.26, 0, 0, TAU);
    ctx.fill();
  } else if (kind === 'walker') {
    ctx.strokeStyle = rgba(RGB.bright, 1);
    ctx.lineWidth = s * 0.16;
    ctx.lineCap = 'round';
    seg(ctx, [x - s * 0.3, y + s * 0.1], [x - s * 0.36, y + s * 0.8]);
    seg(ctx, [x + s * 0.3, y + s * 0.1], [x + s * 0.36, y + s * 0.8]);
    seg(ctx, [x - s * 0.4, y - s * 0.3], [x - s * 0.8, y - s * 0.05]);
    seg(ctx, [x + s * 0.4, y - s * 0.3], [x + s * 0.8, y - s * 0.05]);
    ctx.fillStyle = rgba(RGB.dark, 1);
    ctx.fillRect(x - s * 0.3, y - s * 0.4, s * 0.6, s * 0.55);
    ctx.strokeStyle = rgba(RGB.bright, 1);
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x - s * 0.3, y - s * 0.4, s * 0.6, s * 0.55);
    ctx.beginPath();
    ctx.arc(x, y - s * 0.6, s * 0.2, 0, TAU);
    ctx.fillStyle = rgba(RGB.dark, 1);
    ctx.fill();
    ctx.stroke();
  } else if (kind === 'cup') {
    const pulse = 0.5 + 0.5 * Math.sin(clock * 4);
    ctx.fillStyle = rgba(RGB.warn, 0.15 + 0.15 * pulse);
    ctx.beginPath();
    ctx.arc(x, y - s * 0.1, s * 0.9, 0, TAU);
    ctx.fill();
    ctx.fillStyle = rgba(RGB.glow, 1);
    poly(ctx, [[x - s * 0.36, y - s * 0.5], [x + s * 0.36, y - s * 0.5], [x + s * 0.28, y + s * 0.5], [x - s * 0.28, y + s * 0.5]]);
    ctx.fill();
    ctx.fillStyle = rgba(RGB.mid, 1);
    ctx.fillRect(x - s * 0.42, y - s * 0.6, s * 0.84, s * 0.16);
  } else if (kind === 'roof') {
    ctx.strokeStyle = rgba(RGB.warn, 1);
    ctx.lineWidth = 2;
    poly(ctx, [[x - s * 0.7, y + s * 0.4], [x, y - s * 0.5], [x + s * 0.7, y + s * 0.4]]);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawTitle(ctx, W, H, clock) {
  resetFx(clock);
  const g = geom(W, H);
  // A fake view for the corridor and a few props drifting toward the camera.
  const speed = 9;
  const z = (base) => (((base - clock * speed) % 40) + 40) % 40 + 4;
  const view = {
    clock,
    camDepth: 3,
    corridorHalf: 2.2,
    distance: clock * speed,
    dark: 0.2,
    sunProgress: 0.25,
    player: { x: Math.sin(clock * 0.6) * 0.45, speed: speed },
    boost: false,
    sprint: false,
    stunned: false,
    employees: [
      { x: -0.5, z: z(0), phase: 1 },
      { x: 0.45, z: z(18), phase: 2.5 },
      { x: 0.1, z: z(31), phase: 4 },
    ],
    spills: [
      { x: 0.2, z: z(9), size: 1, value: 50 },
      { x: -0.25, z: z(24), size: 0.9, value: 50 },
    ],
    cups: [{ x: -0.1, z: z(14) }],
  };
  drawWorld(ctx, g, view);
  drawSprites(ctx, g, view);
  drawPost(ctx, W, H, clock, 0);
  // Darken around the text, keeping the centre a little clearer.
  const veil = ctx.createRadialGradient(W / 2, H * 0.5, Math.min(W, H) * 0.2, W / 2, H * 0.5, Math.max(W, H) * 0.7);
  veil.addColorStop(0, rgba(RGB.ink, 0.45));
  veil.addColorStop(1, rgba(RGB.ink, 0.9));
  ctx.fillStyle = veil;
  ctx.fillRect(0, 0, W, H);

  const narrow = W < 720;
  const fs = clamp(narrow ? Math.min(H / 30, W / 34) : H / 30, 11, 24);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Small header line.
  ctx.font = font(fs * 0.75, true);
  ctx.fillStyle = rgba(RGB.mid);
  ctx.fillText('VOCATIONAL OFFICE  ·  NIGHT CREW', W / 2, H * 0.09);

  // Logotype with glow and a thin bright outline.
  const size = clamp(Math.min(W * 0.095, H * 0.17), 28, 120);
  ctx.font = font(size, true);
  ctx.shadowColor = rgba(RGB.bright, 0.9);
  ctx.shadowBlur = 26;
  ctx.fillStyle = rgba(RGB.glow);
  ctx.fillText('NIGHT SHIFT', W / 2, H * 0.2);
  ctx.shadowBlur = 0;
  ctx.strokeStyle = rgba(RGB.bright, 0.7);
  ctx.lineWidth = 1;
  ctx.strokeText('NIGHT SHIFT', W / 2, H * 0.2);

  // A rule with a little sun in the middle.
  const ruleY = H * 0.3;
  const rw = Math.min(W * 0.36, 420);
  const rg = ctx.createLinearGradient(W / 2 - rw, 0, W / 2 + rw, 0);
  rg.addColorStop(0, rgba(RGB.mid, 0));
  rg.addColorStop(0.5, rgba(RGB.mid, 1));
  rg.addColorStop(1, rgba(RGB.mid, 0));
  ctx.fillStyle = rg;
  ctx.fillRect(W / 2 - rw, ruleY, rw * 2, 2);
  ctx.fillStyle = rgba(RGB.warn);
  ctx.beginPath();
  ctx.arc(W / 2, ruleY + 1, fs * 0.45, Math.PI, 0);
  ctx.fill();

  ctx.font = font(fs * 0.85, false);
  ctx.fillStyle = rgba(RGB.glow, 0.9);
  ctx.fillText('A JANITOR, A MOP CART, ONE RUN BEFORE SUNRISE', W / 2, H * 0.36);

  // Two panels: controls on the left, what is on the floor on the right.
  // Wide screens put the panels side by side; narrow ones stack them.
  const pw = narrow ? W * 0.9 : Math.min(W * 0.46, fs * 25);
  const ph = fs * 13.5;
  const py = H * 0.42;
  const lx = narrow ? (W - pw) / 2 : W / 2 - pw - fs * 0.6;
  const rx = narrow ? lx : W / 2 + fs * 0.6;
  const ry = narrow ? py + ph + fs : py;
  panel(ctx, lx, py, pw, ph, RGB.mid);
  panel(ctx, rx, ry, pw, ph, RGB.mid);
  ctx.textAlign = 'left';
  ctx.font = font(fs * 0.8, true);
  ctx.fillStyle = rgba(RGB.mid);
  ctx.fillText('CONTROLS', lx + fs, py + fs * 1.1);
  ctx.fillText('ON THE FLOOR', rx + fs, ry + fs * 1.1);

  const row = (base, i) => base + fs * (2.9 + i * 2.1);
  const controls = [
    ['← → / A D', 'steer across the corridor'],
    ['↑ / W', 'push: faster, costs energy'],
    ['↓ / S', 'ease off, saves energy'],
    ['ENTER', 'start or start a new shift'],
    ['P R M', 'pause, restart, mute'],
  ];
  controls.forEach(([k, text], i) => {
    const yy = row(py, i);
    keycap(ctx, lx + fs, yy, k, fs);
    ctx.textAlign = 'left';
    fit(ctx, text, fs * 0.85, false, pw - fs * 9.4);
    ctx.fillStyle = rgba(RGB.glow);
    ctx.fillText(text, lx + fs * 8.6, yy);
  });

  const floor = [
    ['spill', 'mop glowing spills for points'],
    ['walker', 'sleepwalkers cost energy if hit'],
    ['cup', 'coffee refills energy, adds a boost'],
    ['roof', 'reach the roof before sunrise'],
  ];
  floor.forEach(([kind, text], i) => {
    const yy = row(ry, i);
    icon(ctx, kind, rx + fs * 1.4, yy, fs * 0.9, clock);
    ctx.textAlign = 'left';
    fit(ctx, text, fs * 0.85, false, pw - fs * 3.6);
    ctx.fillStyle = rgba(RGB.glow);
    ctx.fillText(text, rx + fs * 2.8, yy);
  });

  // Blinking prompt.
  ctx.textAlign = 'center';
  ctx.font = font(fs * 1.1, true);
  const on = Math.sin(clock * 4) > -0.3;
  if (on) {
    ctx.shadowColor = rgba(RGB.bright, 0.9);
    ctx.shadowBlur = 14;
    ctx.fillStyle = rgba(RGB.bright);
    ctx.fillText('PRESS ENTER TO START', W / 2, H * 0.9);
    ctx.shadowBlur = 0;
  }
  ctx.font = font(fs * 0.7, true);
  ctx.fillStyle = rgba(RGB.mid, 0.8);
  const foot = narrow ? 'FOUR FLOORS  ·  ONE ROOF  ·  ONE SUNRISE  ·  TOUCH: SIDES STEER, MIDDLE PUSHES' : 'FOUR FLOORS  ·  ONE ROOF  ·  ONE SUNRISE';
  fit(ctx, foot, fs * 0.7, true, W * 0.94);
  ctx.fillStyle = rgba(RGB.mid, 0.8);
  ctx.fillText(foot, W / 2, H * 0.965);
  ctx.textBaseline = 'alphabetic';
}

export function drawEnd(ctx, W, H, v) {
  tick(v.clock);
  const g = geom(W, H);
  const won = v.state === 'won';
  const t = v.endT || 0;
  const appear = clamp(t / 0.5, 0, 1);
  const fs = clamp(Math.min(H / 24, W / 30), 12, 36);

  ctx.fillStyle = rgba(RGB.ink, 0.74 * appear);
  ctx.fillRect(0, 0, W, H);

  if (won) {
    // Dawn: a sun at the bottom with rays, and sparks rising off it.
    const sx = W / 2;
    const sy = H * (1.02 - 0.28 * clamp(t / 2.5, 0, 1));
    const rays = 18;
    for (let i = 0; i < rays; i++) {
      const a0 = (i / rays) * TAU + v.clock * 0.05;
      const a1 = a0 + TAU / rays / 2;
      ctx.fillStyle = rgba(RGB.glow, 0.05 * appear);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + Math.cos(a0) * H * 1.6, sy + Math.sin(a0) * H * 1.6);
      ctx.lineTo(sx + Math.cos(a1) * H * 1.6, sy + Math.sin(a1) * H * 1.6);
      ctx.closePath();
      ctx.fill();
    }
    const sun = ctx.createRadialGradient(sx, sy, H * 0.02, sx, sy, H * 0.38);
    sun.addColorStop(0, rgba(RGB.glow, 0.95 * appear));
    sun.addColorStop(0.35, rgba(RGB.warn, 0.4 * appear));
    sun.addColorStop(1, rgba(RGB.warn, 0));
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, W, H);
    fx.emitT += 0.05;
    while (fx.emitT > 0 && appear > 0.2) {
      fx.emitT -= 0.05;
      part({ kind: 'dot', x: sx + (Math.random() - 0.5) * W * 0.5, y: sy - H * 0.1, vx: (Math.random() - 0.5) * 30, vy: -60 - Math.random() * 80, size: 1.5 + Math.random() * 2, life: 2 + Math.random(), c: RGB.warn, a: 0.9 });
    }
  } else if (v.reason === 'sunrise') {
    // The sun came up first: a hard, low sun climbing through the screen.
    const sy = H * (1.1 - 0.5 * clamp(t / 1.2, 0, 1));
    const sun = ctx.createRadialGradient(W / 2, sy, 4, W / 2, sy, H * 0.3);
    sun.addColorStop(0, rgba(RGB.warn, 0.7 * appear));
    sun.addColorStop(0.4, rgba(RGB.low, 0.3 * appear));
    sun.addColorStop(1, rgba(RGB.low, 0));
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, W, H);
  } else {
    // Energy spent: power drains to a band of static.
    const band = H * 0.5;
    for (let y = 0; y < H; y += 4) {
      const n = hash(y * 0.13 + Math.floor(v.clock * 14));
      if (n < 0.2 * appear) {
        ctx.fillStyle = rgba(RGB.mid, 0.12 * appear);
        ctx.fillRect(0, y, W * n * 2, 2);
      }
    }
    const collapse = clamp(1 - t / 0.9, 0, 1);
    ctx.fillStyle = rgba(RGB.glow, 0.6 * appear * collapse);
    ctx.fillRect(0, band - 1, W, 2);
  }

  drawPost(ctx, W, H, v.clock, 0);

  // The results panel slides up as it appears.
  const pw = W < 720 ? W * 0.92 : Math.min(W * 0.6, fs * 34);
  const ph = fs * 15.4;
  const px = W / 2 - pw / 2;
  const py = H / 2 - ph / 2 + (1 - appear) * fs * 2;
  ctx.save();
  ctx.globalAlpha = appear;
  panel(ctx, px, py, pw, ph, won ? RGB.warn : RGB.low, 0.97);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const head = won ? 'SUNRISE HOLDS' : v.reason === 'energy' ? 'ENERGY SPENT' : 'THE SUN CAME UP FIRST';
  const sub = won
    ? 'YOU REACHED THE ROOF BEFORE THE SUN.'
    : v.reason === 'energy'
      ? 'THE CART STOPS. SHIFT OVER.'
      : 'YOU NEVER REACHED THE ROOF DOOR.';
  const headCol = won ? RGB.warn : RGB.low;
  fit(ctx, head, fs * 1.7, true, pw - fs * 2);
  ctx.shadowColor = rgba(headCol, 0.9);
  ctx.shadowBlur = 20;
  ctx.fillStyle = rgba(headCol);
  ctx.fillText(head, W / 2, py + fs * 2.6);
  ctx.shadowBlur = 0;
  fit(ctx, sub, fs * 0.9, false, pw - fs * 2);
  ctx.fillStyle = rgba(RGB.glow);
  ctx.fillText(sub, W / 2, py + fs * 4.4);

  const rows = [
    ['SCORE', String(v.score).padStart(6, '0')],
    ['SPILLS MOPPED', String(v.cleaned)],
    ['FLOOR REACHED', `${v.level} OF 4`],
  ];
  if (won && v.bonus) rows.push(['DAWN BONUS', `+${v.bonus}`]);
  const rx0 = px + fs * 3;
  const rx1 = px + pw - fs * 3;
  rows.forEach(([k, val], i) => {
    const y = py + fs * (6.4 + i * 1.8);
    ctx.font = font(fs * 0.9, true);
    ctx.textAlign = 'left';
    ctx.fillStyle = rgba(RGB.mid);
    ctx.fillText(k, rx0, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = rgba(RGB.glow);
    ctx.fillText(val, rx1, y);
    ctx.fillStyle = rgba(RGB.line, 0.5);
    ctx.fillRect(rx0, y + fs * 0.7, rx1 - rx0, 1);
  });

  if (t > 0.8 && Math.sin(v.clock * 4) > -0.3) {
    ctx.textAlign = 'center';
    ctx.font = font(fs * 1.05, true);
    ctx.fillStyle = rgba(RGB.bright);
    const prompt = won ? 'PRESS ENTER FOR A NEW SHIFT' : 'PRESS ENTER TO TRY AGAIN';
    fit(ctx, prompt, fs * 1.05, true, pw - fs * 2);
    ctx.fillStyle = rgba(RGB.bright);
    ctx.fillText(prompt, W / 2, py + ph - fs * 1.6);
  }
  ctx.restore();
  ctx.textBaseline = 'alphabetic';
}
