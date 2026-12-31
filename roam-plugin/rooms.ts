import type * as Three from "three";
import { furniture, print, shade, sign, surface, type Engine } from "./office";
import { store } from "./store";

export type RoomKind = "Game" | "Team" | "Project";
export interface Room {
  id: string;
  name: string;
  kind: RoomKind;
  cwd: string;
  play: string;
  members: string[];
}
const prefix = "room:";
export function valid(r: unknown): r is Room {
  return (
    !!r &&
    typeof r === "object" &&
    "name" in r &&
    typeof r.name === "string" &&
    "id" in r &&
    typeof r.id === "string" &&
    "kind" in r &&
    (r.kind === "Game" || r.kind === "Project" || r.kind === "Team") &&
    "cwd" in r &&
    typeof r.cwd === "string" &&
    "play" in r &&
    typeof r.play === "string" &&
    "members" in r &&
    Array.isArray(r.members) &&
    r.members.every((m) => typeof m === "string")
  );
}
export function playable(raw: string) {
  try {
    const u = new URL(raw);
    if (
      ["http:", "https:"].includes(u.protocol) &&
      ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname) &&
      !u.username &&
      !u.password
    )
      return u.href;
  } catch {
    return;
  }
}
export class Directory {
  active = "";
  get entries() {
    return store
      .entries()
      .filter(([key]) => key.startsWith(prefix))
      .map(([, room]) => room)
      .filter(valid);
  }
  // Which room this window shows. Everything else is shared.
  open(cwd: string) {
    this.active = localStorage.getItem("studio.active:" + cwd) ?? "";
  }
  enter(id: string) {
    this.active = id;
    localStorage.setItem("studio.active:" + store.cwd, id);
  }
  current() {
    return this.entries.find((r) => r.id === this.active);
  }
  put(room: Room) {
    store.set(prefix + room.id, room);
  }
  remove(room: Room) {
    store.set(prefix + room.id, undefined);
  }
  assign(id: string, room?: Room) {
    for (const r of this.entries) {
      const members = r.members.filter((m) => m !== id);
      if (r.id === room?.id) members.push(id);
      if (members.length !== r.members.length) this.put({ ...r, members });
    }
  }
}

// Use the room id so the decor survives desk expansion and roster changes.
export function suite(T: Engine, r: Room, depth: number) {
  const group = new T.Group();
  let seed = 6941;
  for (const c of r.id) seed = Math.imul(seed ^ c.charCodeAt(0), 16777619);
  function pick(n: number) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed % n;
  }
  const accent = ["#136456", "#314c66", "#724636", "#576240", "#574755", "#2d6571"][pick(6)];
  const { box, finish } = furniture(T, group);
  const label = surface(T, 1536, 760, (c) => {
    c.fillStyle = "#e7e9d9";
    c.fillRect(0, 0, 1536, 760);
    c.fillStyle = accent;
    c.textAlign = "center";
    c.strokeStyle = accent;
    c.lineWidth = 6;
    c.strokeRect(18, 18, 1500, 724);
    c.font = "bold 46px monospace";
    c.fillText(`B2    /    ${r.kind.toUpperCase()}    /    ${r.id.slice(0, 4).toUpperCase()}`, 768, 146);
    c.font = "bold 135px Georgia";
    c.fillText(r.name, 768, 418, 1380);
    for (let i = 0; i < 15; i++) c.fillRect(476 + i * 40, 535 - pick(40), 25, 65 + pick(53));
  });
  print(T, group, 0, 2.39, -6.06 - depth, 4.4, 2.2, label);
  for (const s of [-1, 1]) {
    box(0, 0.008, s * 3.92 - (s < 0 ? depth : 0), 10, 0.009, 0.057, accent);
    box(s * 4.97, 0.008, -depth / 2, 0.057, 0.009, 7.86 + depth, accent);
    // A game gets two arcade kiosks, a project gets archive stacks, a team gets pinboards.
    const x = s * 4.27,
      z = 4.35 + pick(3) * 0.42;
    shade(T, group, x, z, 2.4, 1.8, 0.45);
    if (r.kind === "Game") {
      box(x, 0.96, z, 1.12, 1.92, 0.79, accent);
      box(x, 1.31, z + 0.415, 0.99, 0.8, 0.09, "#152926");
      box(x, 0.87, z + 0.52, 1.11, 0.105, 0.41, "#e2c487");
      box(x - 0.28, 0.988, z + 0.61, 0.055, 0.16, 0.055, "#343434");
      box(x - 0.28, 1.07, z + 0.61, 0.095, 0.095, 0.095, "#cf5132");
      for (let j = 0; j < 3; j++) box(x + 0.11 + j * 0.12, 0.953, z + 0.61, 0.082, 0.05, 0.082, "#d75635");
      sign(T, group, "PLAY    /    " + r.name, x, 1.78, z + 0.48, 1.1);
      for (let j = 0; j < 10; j++)
        box(
          x - 0.39 + j * 0.085,
          1.2 + pick(7) * 0.057,
          z + 0.47,
          0.06,
          0.06,
          0.025,
          j % 2 ? "#eaab53" : "#90cfab",
        );
    } else if (r.kind === "Project") {
      const levels = 3 + pick(3);
      for (let i = 0; i < levels; i++) {
        box(x, 0.21 + i * 0.41, z, 1.15, 0.4, 0.73, accent);
        box(x, 0.26 + i * 0.41, z + 0.38, 0.27, 0.044, 0.045, "#e9e3cc");
      }
    } else {
      for (const k of [-1, 1]) box(x + k * 0.56, 0.95, z, 0.055, 1.9, 0.07, accent);
      box(x, 1.46, z, 1.48, 1.05, 0.09, accent);
      box(x, 1.46, z + 0.06, 1.41, 0.98, 0.03, "#e3d8b8");
      for (let i = 0; i < 10; i++)
        box(
          x - 0.48 + 0.24 * (i % 5),
          1.23 + Math.floor(i / 5) * 0.41 + pick(4) * 0.03,
          z + 0.09,
          0.19,
          0.23,
          0.02,
          ["#f4f3de", "#ce8d63", "#68a997"][pick(3)],
        );
    }
  }
  finish();
  return group;
}
