import type * as Three from "three";
import type { Engine } from "./office";
import { pedestrian, type Desk, type Pedestrian } from "./workstation";
import { route, type Seat, type Position } from "./floor-plan";

export interface Journey {
  id: string;
  worker: Pedestrian;
  from: Seat;
  to: Seat;
  tick(dt: number): boolean;
  trail(out: Position): void;
}

// Seat changes are already durable before the actor stands up. Only the visual
// journey depends on the render clock, so a reload can't orphan a worker.
export function depart(T: Engine, desk: Desk, from: Seat, to: Seat): Journey {
  const path = route(from, to);
  const worker = pedestrian(T, desk);
  const body = worker.group;
  const next = { x: 0, z: 0 },
    prev = { x: 0, z: 0 };
  const rise = 0.45,
    speed = 3.8,
    duration = path.length / speed;
  let elapsed = 0,
    distance = 0;
  const start = from.index % 2 ? -0.4 : 0.4,
    end = to.index % 2 ? -0.4 : 0.4;
  path.at(0, body.position);
  body.rotation.y = start;
  worker.pose(0, 0);
  function turn(angle: number, weight: number) {
    const delta = angle - body.rotation.y;
    body.rotation.y += Math.atan2(Math.sin(delta), Math.cos(delta)) * weight;
  }
  return {
    id: desk.id,
    worker,
    from,
    to,
    tick(dt) {
      elapsed += dt;
      const standing = Math.min(1, elapsed / rise, Math.max(0, (duration + 2 * rise - elapsed) / rise));
      const blend = standing * standing * (3 - 2 * standing);
      distance = Math.min(path.length, Math.max(0, (elapsed - rise) * speed));
      path.at(distance, body.position);
      path.at(distance + 0.32, next);
      path.at(distance - 0.25, prev);
      if (elapsed > duration + rise) turn(end, 1 - blend);
      else turn(Math.atan2(next.x - prev.x, next.z - prev.z), 1 - Math.exp(-14 * dt));
      worker.pose(distance * 4.2, blend);
      return elapsed >= duration + rise * 2;
    },
    trail(out) {
      // Track along the actual route rather than cutting the corner through a wall.
      path.at(distance - 2.35, out);
      if (distance < 2.35) out.z += 2.35 - distance;
      if (path.length - distance < 1.5) {
        const p = 1 - (path.length - distance) / 1.5;
        out.x += (to.x - out.x) * p;
        out.z += (to.z + 3.12 - out.z) * p;
      }
    },
  };
}
