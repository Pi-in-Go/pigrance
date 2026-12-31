import type { Desk } from "./workstation";
import type { Room } from "./rooms";
import { store } from "./store";

export const WIDTH = 24,
  HALL = 7.65,
  ROW = 4.48,
  BANK = 4;
export interface Wing {
  id: string;
  name: string;
  plan?: Room;
  x: number;
  depth: number;
  seats: Desk[];
  count: number;
}
export interface Position {
  x: number;
  z: number;
}
export interface Seat extends Position {
  wing: Wing;
  index: number;
}

// Slot identity is independent of Roam's most-recently-used conversation ordering.
// Keep vacancies in the middle so moving one worker never shifts their neighbors.
export class Seating {
  private cwd = "";
  private capacity = new Map<string, number>();
  layout(cwd: string, rooms: Room[], workers: Desk[], vacancy: (index: number, main: boolean) => Desk) {
    if (this.cwd !== cwd) {
      this.cwd = cwd;
      this.capacity.clear();
    }
    const wings: Wing[] = [];
    const homes = new Map<string, Wing>();
    for (const plan of [undefined, ...rooms]) {
      if (plan && plan.cwd !== cwd) continue;
      const wing: Wing = {
        id: plan?.id ?? "",
        name: plan?.name ?? "Main office",
        plan,
        x: wings.length * WIDTH,
        depth: 0,
        seats: [],
        count: 0,
      };
      wings.push(wing);
      if (plan) for (const id of plan.members) homes.set(id, wing);
    }
    const newcomers: Desk[] = [];
    for (const desk of workers) {
      const wing = homes.get(desk.id) ?? wings[0];
      wing.count++;
      const slot = store.get("seat:" + desk.id);
      if (typeof slot !== "number" || slot < 0 || slot > 400 || wing.seats[slot]) newcomers.push(desk);
      else wing.seats[slot] = desk;
    }
    const next = new Map<Wing, number>();
    for (const desk of newcomers) {
      const wing = homes.get(desk.id) ?? wings[0];
      let i = next.get(wing) ?? 0;
      while (wing.seats[i]) i++;
      wing.seats[i] = desk;
      if (store.ready && store.mine) store.set("seat:" + desk.id, i);
      next.set(wing, i + 1);
    }
    for (const wing of wings) {
      // Never pull a wall through a player or a worker leaving the last bay.
      const banks = Math.max(this.capacity.get(wing.id) ?? 1, Math.ceil(wing.seats.length / BANK));
      this.capacity.set(wing.id, banks);
      wing.depth = (banks - 1) * 2 * ROW;
      for (let i = 0; i < banks * BANK; i++) wing.seats[i] ??= vacancy(i, !wing.plan);
    }
    return wings;
  }
  release(id: string) {
    store.set("seat:" + id, undefined);
  }
}

export function locate(wing: Wing, index: number): Seat {
  return { wing, index, x: wing.x + (index % 2 ? 1 : -1) * 1.325, z: 1.13 - Math.floor(index / 2) * ROW };
}
export function route(from: Seat, to: Seat) {
  function exit(seat: Seat) {
    const side = seat.index % 2 ? 1 : -1;
    const x = seat.wing.x + side * 3.12,
      z = seat.z - 0.17;
    return [
      { x: seat.x + side * 0.46, z },
      { x, z },
      { x, z: HALL },
    ];
  }
  const points = [...exit(from), ...exit(to).reverse()];
  let length = 0;
  const stops = points.map((p, i) => {
    if (i) length += Math.hypot(p.x - points[i - 1].x, p.z - points[i - 1].z);
    return length;
  });
  return {
    length,
    at(distance: number, out: Position) {
      let i = 1;
      while (i < points.length - 1 && stops[i] < distance) i++;
      const f = Math.max(0, Math.min(1, (distance - stops[i - 1]) / (stops[i] - stops[i - 1])));
      const a = points[i - 1],
        b = points[i];
      out.x = a.x + (b.x - a.x) * f;
      out.z = a.z + (b.z - a.z) * f;
    },
  };
}

export function obstructed(wing: Wing, x: number, z: number) {
  x -= wing.x;
  const north = z + wing.depth;
  if (north < -9.45 || z > 9.45) return true;
  if (Math.abs(x) > 11.6 && Math.abs(z - HALL) > 1.05) return true;
  if (Math.abs(x) > 10.8) {
    const bay = Math.round((-1.11 - z) / (2 * ROW));
    if (bay > 0 && bay * 2 * ROW <= wing.depth && Math.abs(z + 1.11 + bay * 2 * ROW) < 1.95) return true;
  }
  if (north < -5.82 && (Math.abs(x) < 2.93 || Math.abs(x) > 4.35)) return true;
  if (north < -4.98 && Math.abs(x) > 4.96 && Math.abs(x) < 9.28) return true;
  if (Math.abs(x - 5.45) < 0.24 && z > -3.05 && z < 3.36) return true;
  if (Math.abs(x - 8.45) < 1.62 && Math.abs(z) < 2.6) return true;
  if (Math.abs(x + 6.55) < 0.78 && Math.abs(z - 0.2) < 2.65) return true;
  if (wing.plan && Math.abs(Math.abs(x) - 4.27) < 0.84 && Math.abs(z - 4.77) < 1.16) return true;
  const row = Math.round((1.13 - z) / ROW);
  return (
    Math.abs(x) < 2.785 && row >= 0 && row < wing.seats.length / 2 && Math.abs(z - (1.13 - row * ROW)) < 1.19
  );
}
