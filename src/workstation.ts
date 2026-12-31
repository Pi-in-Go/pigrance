import { harnessName } from "./casting";
import type * as Three from "three";
import { head, type Look } from "./characters";
import { furniture, print, shade, surface, type Engine } from "./office";

export interface Desk {
  id: string;
  name: string;
  role: string;
  harness: string;
  look: Look;
  status: "Running" | "Approval" | "Blocked" | "Idle" | "Available" | "Vacant";
  summary: string;
  tool: string;
  tokens: string;
  passed?: boolean;
  // Latest picture of this worker's game, shown on the monitor.
  shot?: ImageBitmap;
}

const HALF_PI = Math.PI / 2;
const HIP_TO_KNEE = 0.31;

function swivelChair(T: Engine, parent: Three.Group) {
  const { box, finish } = furniture(T, parent);
  const steel = "#52635e";
  // Five-point swivel chair and upholstered back.
  for (let i = 0; i < 5; i++) {
    const a = (i * 2 * Math.PI) / 5;
    box(0.18 * Math.sin(a), 0.095, 0.18 * Math.cos(a), 0.055, 0.045, 0.36, steel, a);
    box(0.33 * Math.sin(a), 0.045, 0.33 * Math.cos(a), 0.08, 0.09, 0.06, "#14221f", a);
  }
  box(0, 0.29, 0, 0.065, 0.38, 0.065, steel);
  box(0, 0.48, 0, 0.61, 0.12, 0.54, "#214741");
  box(0, 0.83, -0.24, 0.075, 0.7, 0.05, steel);
  box(0, 1, -0.285, 0.57, 0.58, 0.13, "#30554f", 0, -0.1);
  finish();
}

type BoxFn = (
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  color: string,
  angle?: number,
  tilt?: number,
) => void;

function addTorso(box: BoxFn, suit: string) {
  box(0, 0.859, 0, 0.48, 0.62, 0.31, suit);
  box(0, 1.01, 0.16, 0.21, 0.33, 0.03, "#f6f1df");
  box(0, 0.97, 0.182, 0.062, 0.29, 0.02, "#9b4c31");
  box(0, 1.11, 0.18, 0.09, 0.075, 0.04, "#b46238");
  box(0.158, 0.98, 0.17, 0.11, 0.14, 0.015, "#f2eee0");
  box(0.158, 1.03, 0.18, 0.11, 0.03, 0.01, "#258273");
}

function operator(T: Engine, seat: Three.Group, look: Look, side: number) {
  const body = new T.Group();
  seat.add(body);
  const { box, finish } = furniture(T, body);
  const suit = look.suit;
  for (const s of [-1, 1]) {
    box(s * 0.123, 0.56, 0.17, 0.19, 0.165, 0.52, suit);
    box(s * 0.123, 0.32, 0.39, 0.18, 0.44, 0.16, suit);
    box(s * 0.123, 0.09, 0.47, 0.19, 0.15, 0.32, "#342b24");
  }
  addTorso(box, suit);
  const face = head(T, look);
  face.position.y = 1.437;
  face.rotation.y = -side * 0.12;
  body.add(face);
  const arms = [-1, 1].map((s) => {
    box(s * 0.27, 1, 0.014, 0.125, 0.31, 0.19, suit, 0, -0.25);
    const arm = new T.Group();
    arm.position.set(s * 0.27, 0.875, 0.04);
    arm.rotation.y = -s * 0.29;
    const pieces = furniture(T, arm);
    pieces.box(0, 0, 0.178, 0.135, 0.14, 0.34, suit);
    pieces.box(0, 0, 0.37, 0.132, 0.13, 0.055, "#fcf9ee");
    pieces.box(0, -0.012, 0.46, 0.139, 0.106, 0.13, "#443a30");
    pieces.finish();
    body.add(arm);
    return arm;
  });
  finish();
  return { body, face, arms };
}

function nameTag(T: Engine, name: string) {
  const map = surface(T, 512, 96, (c) => {
    c.fillStyle = "rgba(18, 58, 52, 0.9)";
    c.fillRect(4, 4, 504, 88);
    c.strokeStyle = "#eed397";
    c.lineWidth = 4;
    c.strokeRect(4, 4, 504, 88);
    c.fillStyle = "#ffffef";
    c.font = "bold 42px sans-serif";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText(name, 256, 50, 464);
  });
  const sprite = new T.Sprite(new T.SpriteMaterial({ map, transparent: true, depthWrite: false }));
  sprite.scale.set(0.92, 0.172, 1);
  sprite.position.set(0, 1.98, 0);
  return sprite;
}

// A label over a seated worker, so the state of the whole room reads at a glance.
function statusTag(T: Engine, name: string) {
  const map = surface(T, 640, 112, () => {});
  const sprite = new T.Sprite(new T.SpriteMaterial({ map, transparent: true, depthWrite: false }));
  sprite.scale.set(1.12, 0.196, 1);
  sprite.position.set(0, 2.02, 0);
  const words: Partial<Record<Desk["status"], [string, string]>> = {
    Running: ["Working", "#7bffb0"],
    Approval: ["Needs you", "#ffc36b"],
    Blocked: ["Question", "#ffc36b"],
    Idle: ["Idle", "#9db3aa"],
    Available: ["Available", "#9db3aa"],
  };
  function draw(status: Desk["status"]) {
    const c: CanvasRenderingContext2D = map.image.getContext("2d");
    const [word, color] = words[status] ?? ["", "#9db3aa"];
    c.clearRect(0, 0, 640, 112);
    c.font = "bold 44px sans-serif";
    const left = Math.min(300, c.measureText(name).width);
    c.font = "38px sans-serif";
    const width = left + c.measureText(word).width + 118;
    const x = (640 - width) / 2;
    c.fillStyle = "#123a34f0";
    c.beginPath();
    c.roundRect(x, 12, width, 84, 20);
    c.fill();
    c.textBaseline = "middle";
    c.fillStyle = "#fffef1";
    c.font = "bold 44px sans-serif";
    c.fillText(name, x + 30, 56, 300);
    c.fillStyle = color;
    c.beginPath();
    c.arc(x + left + 56, 55, 9, 0, Math.PI * 2);
    c.fill();
    c.font = "38px sans-serif";
    c.fillText(word, x + left + 78, 56);
    map.needsUpdate = true;
  }
  return { sprite, draw };
}

// How long a line stays up, in milliseconds.
export const spoken = (line: string) => 1800 + line.length * 55;
// What a worker says out loud, above the name tag.
function speech(T: Engine) {
  const map = surface(T, 768, 256, () => {});
  const sprite = new T.Sprite(new T.SpriteMaterial({ map, transparent: true, depthWrite: false }));
  sprite.scale.set(1.5, 0.5, 1);
  sprite.position.set(0, 2.4, 0);
  sprite.renderOrder = 2;
  sprite.visible = false;
  function say(line: string) {
    const c: CanvasRenderingContext2D = map.image.getContext("2d");
    c.clearRect(0, 0, 768, 256);
    c.font = "600 40px sans-serif";
    c.textAlign = "center";
    c.textBaseline = "middle";
    const lines: string[] = [];
    for (const word of line.split(/\s+/)) {
      const last = lines.at(-1);
      if (last !== undefined && c.measureText(`${last} ${word}`).width < 670)
        lines[lines.length - 1] = `${last} ${word}`;
      else lines.push(word);
    }
    if (lines.length > 4) lines.splice(4, lines.length, lines[3] + "…");
    const width = Math.min(740, Math.max(...lines.map((l) => c.measureText(l).width)) + 60);
    const height = lines.length * 48 + 32,
      top = 226 - height;
    c.fillStyle = "#fffef4";
    c.strokeStyle = "#163c36";
    c.lineWidth = 5;
    c.beginPath();
    c.roundRect(384 - width / 2, top, width, height, 22);
    c.fill();
    c.stroke();
    c.beginPath();
    c.moveTo(366, 223);
    c.lineTo(384, 250);
    c.lineTo(402, 223);
    c.fill();
    c.stroke();
    c.fillRect(368, 218, 32, 7);
    c.fillStyle = "#163c36";
    lines.forEach((l, i) => c.fillText(l, 384, top + 40 + i * 48, 690));
    map.needsUpdate = true;
    sprite.visible = Boolean(line);
  }
  return { sprite, say };
}

export interface Pedestrian {
  group: Three.Group;
  pose(phase: number, stand: number): void;
}

export function pedestrian(T: Engine, desk: Pick<Desk, "name" | "look">): Pedestrian {
  const group = new T.Group();
  shade(T, group, 0, 0, 0.9, 0.9, 0.36, 0.014);
  const suit = desk.look.suit;
  const torso = new T.Group();
  group.add(torso);
  const { box, finish } = furniture(T, torso);
  addTorso(box, suit);
  finish();
  const face = head(T, desk.look);
  face.position.y = 1.437;
  torso.add(face);
  const tag = nameTag(T, desk.name);
  torso.add(tag);

  const arms = [-1, 1].map((side) => {
    const shoulder = new T.Group();
    shoulder.position.set(side * 0.275, 1.12, 0);
    torso.add(shoulder);
    const upper = furniture(T, shoulder);
    upper.box(0, -0.13, 0, 0.125, 0.31, 0.19, suit);
    upper.finish();
    const elbow = new T.Group();
    elbow.position.set(0, -0.25, 0);
    shoulder.add(elbow);
    const lower = furniture(T, elbow);
    lower.box(0, -0.178, 0, 0.135, 0.34, 0.14, suit);
    lower.box(0, -0.37, 0, 0.132, 0.055, 0.13, "#fcf9ee");
    lower.box(0, -0.46, -0.012, 0.139, 0.13, 0.106, "#443a30");
    lower.finish();
    return { side, shoulder, elbow };
  });

  const legs = [-1, 1].map((side) => {
    const hip = new T.Group();
    hip.position.set(side * 0.123, 0.56, 0.05);
    torso.add(hip);
    const thigh = furniture(T, hip);
    thigh.box(0, -0.13, 0, 0.19, 0.46, 0.165, suit);
    thigh.finish();
    const knee = new T.Group();
    knee.position.set(0, -HIP_TO_KNEE, 0);
    hip.add(knee);
    const lower = furniture(T, knee);
    lower.box(0, -0.24, 0, 0.18, 0.44, 0.16, suit);
    lower.box(0, -0.47, 0.08, 0.19, 0.15, 0.32, "#342b24");
    lower.finish();
    return { hip, knee };
  });

  function pose(phase: number, stand: number) {
    const s = stand < 0 ? 0 : stand > 1 ? 1 : stand;
    const sit = 1 - s;
    const fold = sit * HALF_PI;
    const gait = s * s * (3 - 2 * s);
    const sinP = Math.sin(phase);
    const cosP = Math.cos(phase);
    const bob = (Math.cos(phase * 2) - 1) * 0.02 * gait;

    torso.position.y = HIP_TO_KNEE * Math.cos(fold) - 0.015 * s + bob;
    torso.rotation.y = sinP * 0.05 * gait;
    face.rotation.y = -sinP * 0.03 * gait;

    tag.visible = s > 0.05;
    tag.material.opacity = s < 0.5 ? s * 2 : 1;

    for (let i = 0; i < 2; i++) {
      const sign = i === 0 ? 1 : -1;
      const swing = sign * sinP;
      const forwardLift = Math.max(0, sign * cosP);
      legs[i].hip.rotation.x = -fold - swing * 0.52 * gait;
      legs[i].knee.rotation.x = fold + forwardLift * 0.55 * gait;

      const walkShoulder = swing * 0.48;
      const walkElbow = -0.22 - Math.max(0, -swing) * 0.35;
      arms[i].shoulder.rotation.x = -0.25 * sit + walkShoulder * s;
      arms[i].elbow.rotation.x = -1.3208 * sit + walkElbow * s;
      arms[i].elbow.rotation.y = -arms[i].side * 0.29 * sit;
    }
  }

  pose(0, 1);
  return { group, pose };
}

export interface Rig {
  group: Three.Group;
  update(desk: Desk): void;
  occupied(value: boolean): void;
  // Knock the worker about. `line` is said over their head.
  bonk(line: string): void;
  say(line: string): void;
  tick(time: number, delta: number): void;
}

export function workstation(T: Engine, index: number, desk: Desk): Rig {
  const group = new T.Group();
  const side = index % 2 === 0 ? -1 : 1;
  group.position.set(side * 1.325, 0, 1.13 - Math.floor(index / 2) * 4.48);
  const { box, finish } = furniture(T, group);
  const trim = "#30594f",
    ivory = "#e2dfc8",
    beige = "#bbbca9",
    cloth = "#739b8b";
  // Half-height fabric dividers, aluminium caps and kick panels.
  box(0, 0.59, -1.04, 2.62, 1.17, 0.088, cloth);
  box(0, 1.19, -1.04, 2.65, 0.042, 0.11, trim);
  box(-side * 1.286, 0.59, -0.07, 0.064, 1.17, 2.01, cloth);
  box(-side * 1.286, 1.19, -0.07, 0.086, 0.04, 2.01, trim);
  box(-side * 1.286, 0.6, 0.93, 0.09, 1.21, 0.06, trim);
  box(0, 0.754, 0.63, 2.56, 0.076, 0.79, ivory);
  box(0, 0.719, 1.021, 2.56, 0.026, 0.012, "#675039");
  box(0, 0.473, 0.846, 2.39, 0.46, 0.045, "#85a79b");
  for (const s of [-1, 1]) box(s * 1.18, 0.36, 0.625, 0.057, 0.72, 0.685, trim);
  box(side * 1, 0.36, 0.61, 0.41, 0.67, 0.66, beige);
  for (let i = 0; i < 3; i++) {
    box(side * 1, 0.157 + i * 0.21, 0.953, 0.378, 0.196, 0.032, ivory);
    box(side * 1, 0.201 + i * 0.21, 0.978, 0.16, 0.022, 0.03, trim);
  }
  shade(T, group, 0, 0.14, 4.5, 3.55, 0.69);
  shade(T, group, side * 0.47, -0.08, 1.75, 1.8, 0.62, 0.013);
  // Two-tone deep CRT, inset phosphor screen, vents, selector knob, separate keycaps.
  const mx = -side * 0.615;
  shade(T, group, mx, 0.66, 1.3, 0.86, 0.58, 0.793);
  shade(T, group, side * 1.014, 0.69, 0.42, 0.38, 0.61, 0.794);
  shade(T, group, side * 0.24, 0.54, 1.03, 0.45, 0.46, 0.794);
  box(mx, 0.827, 0.656, 0.67, 0.072, 0.44, beige);
  box(mx, 1.14, 0.626, 0.68, 0.506, 0.49, ivory);
  box(mx, 1.147, 0.846, 0.785, 0.603, 0.183, ivory);
  box(mx, 1.18, 0.947, 0.691, 0.469, 0.035, trim);
  box(mx, 1.18, 0.972, 0.648, 0.43, 0.02, "#0b2724");
  for (let i = 0; i < 16; i++) box(mx - 0.296 + i * 0.023, 0.893, 0.94, 0.012, 0.037, 0.01, "#7c7e6a");
  box(mx + 0.305, 0.89, 0.953, 0.049, 0.049, 0.036, "#697268");
  box(mx + 0.21, 0.89, 0.943, 0.039, 0.013, 0.012, "#e79d46");
  for (let i = 0; i < 8; i++) box(mx - 0.232 + i * 0.064, 1.395, 0.671, 0.027, 0.005, 0.19, "#575d52");
  box(side * 0.24, 0.81, 0.535, 0.64, 0.036, 0.25, beige);
  for (let i = 0; i < 12; i++)
    for (let j = 0; j < 4; j++)
      box(
        side * 0.24 - 0.27 + 0.049 * i,
        0.838,
        0.455 + j * 0.049,
        0.043,
        0.027,
        0.04,
        (i + j) % 11 ? "#eae6d4" : trim,
      );
  // Coffee mug, bound notebook and papers.
  box(side * 0.64, 0.803, 0.861, 0.37, 0.018, 0.24, "#fbfaed", -0.08);
  box(side * 0.665, 0.834, 0.855, 0.267, 0.044, 0.186, "#bd693c", 0.08);
  const mug = new T.Mesh(
    new T.CylinderGeometry(0.077, 0.068, 0.176, 24),
    new T.MeshLambertMaterial({ color: 0xfff7df }),
  );
  mug.position.set(side * 1.014, 0.885, 0.69);
  group.add(mug);
  const handle = new T.Mesh(new T.TorusGeometry(0.05, 0.012, 8, 16), mug.material);
  handle.position.set(side * 1.09, 0.89, 0.69);
  group.add(handle);
  const coffee = new T.Mesh(
    new T.CylinderGeometry(0.064, 0.064, 0.003, 24),
    new T.MeshLambertMaterial({ color: 0x5e3927 }),
  );
  coffee.position.set(side * 1.014, 0.974, 0.69);
  group.add(coffee);
  // Brass, desk-mounted employee directory plate.
  const signX = side * 0.41;
  box(signX, 0.635, 1.032, 1.22, 0.19, 0.028, "#98784f");
  const plate = surface(T, 960, 128, (c) => {
    c.fillStyle = "#123a34";
    c.fillRect(0, 0, 960, 128);
    const num = String(index + 1).padStart(2, "0");
    c.fillStyle = "#eed397";
    c.font = num.length > 2 ? "bold 36px monospace" : "bold 48px monospace";
    c.textAlign = "center";
    c.fillText(num, 58, num.length > 2 ? 77 : 81, 90);
    c.textAlign = "left";
    c.fillStyle = "#809b89";
    c.fillRect(114, 23, 2, 82);
    c.fillStyle = "#ffffef";
    c.font = "bold 48px sans-serif";
    c.fillText(desk.name, 145, 58, 777);
    c.fillStyle = "#c1d9c9";
    c.font = "29px sans-serif";
    c.fillText(desk.role.toUpperCase(), 145, 102, 770);
  });
  print(T, group, signX, 0.635, 1.048, 1.195, 0.161, plate);
  const screen = surface(T, 512, 336, () => {});
  print(T, group, mx, 1.18, 0.985, 0.633, 0.412, screen);
  const lamp = new T.Mesh(new T.SphereGeometry(0.033, 10, 8), new T.MeshBasicMaterial());
  lamp.position.set(mx + 0.319, 1.45, 0.806);
  group.add(lamp);
  const seat = new T.Group();
  seat.position.set(side * 0.46, 0, -0.17);
  seat.rotation.y = -side * 0.4;
  group.add(seat);
  swivelChair(T, seat);
  const worker = desk.status === "Vacant" ? null : operator(T, seat, desk.look, side);
  finish();
  const tag = worker && statusTag(T, desk.name);
  const voice = worker && speech(T);
  if (worker && tag && voice) worker.body.add(tag.sprite, voice.sprite);
  let recoil = 0,
    quiet = 0;
  function say(line: string) {
    voice?.say(line);
    quiet = performance.now() + spoken(line);
  }
  function update(next: Desk) {
    desk = next;
    tag?.draw(desk.status);
    const c: CanvasRenderingContext2D = screen.image.getContext("2d");
    const warning = desk.status === "Approval" || desk.status === "Blocked";
    const color = warning ? "#ffbe6c" : desk.status === "Running" ? "#7bffc2" : "#a0e3da";
    lamp.material.color.set(desk.status === "Idle" || desk.status === "Vacant" ? "#4f7062" : color);
    c.fillStyle = "#092724";
    c.fillRect(0, 0, 512, 336);
    c.fillStyle = color;
    c.font = "bold 31px monospace";
    c.fillText(desk.status.toUpperCase(), 24, 52);
    c.font = "22px monospace";
    c.textAlign = "right";
    c.fillText(harnessName(desk.harness), 488, 50, 225);
    c.textAlign = "left";
    c.fillRect(24, 70, 464, 2);
    if (desk.shot) {
      const { width, height } = desk.shot;
      const scale = Math.max(512 / width, 236 / height);
      const w = 512 / scale,
        h = 236 / scale;
      c.drawImage(desk.shot, (width - w) / 2, (height - h) / 2, w, h, 0, 72, 512, 236);
      c.fillStyle = "#092724e0";
      c.fillRect(0, 268, 512, 68);
      c.fillStyle = color;
      c.font = "21px monospace";
      c.fillText(desk.summary.replace(/\s+/g, " "), 24, 310, 464);
      screen.needsUpdate = true;
      return;
    }
    c.font = "24px monospace";
    const lines = desk.summary.replace(/\s+/g, " ").match(/.{1,30}(?:\s|$)|.{30}/g) ?? [];
    lines.slice(0, 4).forEach((line, i) => c.fillText(line, 24, 112 + i * 34));
    c.fillStyle = "#76b5ac";
    c.font = "20px monospace";
    c.fillText(desk.tool, 24, 265, 355);
    if (desk.passed !== undefined) c.fillText(desk.passed ? "PASS" : "FAIL", 399, 265);
    c.fillText(desk.tokens || "B2   /   STUDIO OPERATIONS", 24, 307, 464);
    c.fillStyle = "#04171340";
    for (let i = 0; i < 336; i += 5) c.fillRect(0, i, 512, 2);
    screen.needsUpdate = true;
  }
  update(desk);
  return {
    group,
    update,
    occupied(value: boolean) {
      if (!worker) return;
      worker.body.visible = value;
      if (!value && recoil > 0) {
        recoil = 0;
        seat.rotation.x = 0;
        worker.face.rotation.z = 0;
      }
    },
    bonk(line: string) {
      if (!worker?.body.visible) return;
      recoil = 1;
      say(line);
    },
    say,
    tick(t: number, dt: number) {
      if (!worker) return;
      if (quiet && performance.now() > quiet) {
        quiet = 0;
        voice?.say("");
      }
      const waiting = desk.status === "Approval" || desk.status === "Blocked";
      if (waiting) lamp.scale.setScalar(1.5 + 0.45 * Math.sin(t * 4));
      else lamp.scale.setScalar(1);
      if (!worker.body.visible) return;
      const typing = desk.status === "Running";
      worker.arms[0].rotation.x = typing ? 0.08 * Math.sin(t * 15) : 0;
      worker.arms[1].rotation.x = waiting ? -1.65 : typing ? 0.08 * Math.cos(t * 15) : 0;
      worker.face.rotation.x = typing ? 0.14 + Math.sin(t * 3) * 0.03 : 0;
      if (recoil > 0) {
        recoil = Math.max(0, recoil - dt * 1.9);
        seat.rotation.x = -Math.sin(recoil * Math.PI) * 0.42;
        worker.face.rotation.z = Math.sin(recoil * 19) * recoil * 0.3;
      }
    },
  };
}
