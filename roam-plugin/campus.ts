import type * as Three from "three";
import { office, type Engine } from "./office";
import { mountPedestalGun } from "./hands";
import { suite } from "./rooms";
import { workstation, type Desk, type Rig } from "./workstation";
import { locate, WIDTH, ROW, BANK, type Seat, type Wing } from "./floor-plan";
import { depart, type Journey } from "./transit";
import type { Target } from "./scene";

interface Station {
  key: string;
  rig: Rig;
  desk: Desk;
  mesh: Three.Mesh;
}
interface Interior {
  key: string;
  group: Three.Group;
  targets: Three.Mesh[];
  stations: Map<number, Station>;
}
export interface Transfer {
  id: string;
  name: string;
  destination: string;
  number: number;
}

export function campus(
  T: Engine,
  room: Three.Scene,
  hit: (
    parent: Three.Object3D,
    target: Target,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) => Three.Mesh,
  targets: Map<Three.Mesh, Target>,
  release: (root: Three.Object3D) => void,
  arrived: (id: string) => void,
) {
  const build = office(T, room);
  const interiors = new Map<string, Interior>();
  const travelers = new Map<string, Journey>();
  const locations = new Map<string, Seat>();
  let wings: Wing[] = [],
    workspace = "",
    center = -1,
    bank = -1;
  function dispose(interior: Interior) {
    for (const mesh of interior.targets) targets.delete(mesh);
    for (const s of interior.stations.values()) targets.delete(s.mesh);
    release(interior.group);
  }
  function finish(journey: Journey) {
    const { id, worker, to } = journey;
    travelers.delete(id);
    release(worker.group);
    const station = interiors.get(to.wing.id)?.stations.get(to.index);
    if (station?.desk.id === id) station.rig.occupied(true);
    arrived(id);
  }
  function sync(cwd: string, next: Wing[], moving?: string) {
    const origin = moving ? locations.get(moving) : undefined;
    const reset = workspace !== cwd;
    if (reset) {
      for (const interior of interiors.values()) dispose(interior);
      interiors.clear();
      workspace = cwd;
    }
    wings = next;
    locations.clear();
    for (const wing of wings)
      wing.seats.forEach((desk, i) => {
        if (!desk.id.startsWith("seat:")) locations.set(desk.id, locate(wing, i));
      });
    for (const j of travelers.values()) {
      const dest = locations.get(j.id);
      if (
        reset ||
        dest?.x !== j.to.x ||
        dest.z !== j.to.z ||
        dest.wing.id !== j.to.wing.id ||
        wings[j.from.wing.x / WIDTH]?.id !== j.from.wing.id
      )
        finish(j);
    }
    center = -1;
    if (origin && moving && !reset) {
      const dest = locations.get(moving);
      if (dest && dest.wing.id !== origin.wing.id) {
        const desk = dest.wing.seats[dest.index];
        const journey = depart(T, desk, origin, dest);
        room.add(journey.worker.group);
        travelers.set(moving, journey);
        return { id: moving, name: desk.name, destination: dest.wing.name, number: dest.index + 1 };
      }
    }
  }
  function furnish(wing: Wing, index: number) {
    const spec = {
      depth: wing.depth,
      name: wing.name,
      west: wings[index - 1]?.name,
      east: wings[index + 1]?.name,
      main: !wing.plan,
    };
    const key = JSON.stringify([spec, wing.x, wing.plan?.kind]);
    const old = interiors.get(wing.id);
    if (old?.key === key) return old;
    if (old) dispose(old);
    const group = build(spec);
    group.position.x = wing.x;
    room.add(group);
    mountPedestalGun(T, group);
    const meeting = { kind: "meeting", label: "Call a meeting", id: "meeting" } as const;
    const meshes = [
      hit(group, meeting, 7.7, 1.36, 0.15, 4.6, 2.72, 6.1),
      hit(group, meeting, 3.65, 1.55, -6.2 - wing.depth, 1.95, 3.3, 0.15),
      hit(group, { kind: "armory", label: "HR equipment", id: "armory" }, -6.28, 1.4, 0.2, 0.82, 2.8, 2),
      hit(
        group,
        { kind: "portal", label: "Project portals", id: "" },
        -3.65,
        1.55,
        -6.2 - wing.depth,
        1.95,
        3.3,
        0.15,
      ),
    ];
    if (wing.plan) {
      group.add(suite(T, wing.plan, wing.depth));
      if (wing.plan.kind === "Game")
        for (const s of [-1, 1])
          meshes.push(
            hit(
              group,
              { kind: "portal", id: wing.id, label: `Playtest ${wing.name}` },
              s * 4.27,
              1,
              4.77,
              1.3,
              2,
              1.8,
            ),
          );
    }
    const interior: Interior = { key, group, targets: meshes, stations: new Map() };
    interiors.set(wing.id, interior);
    return interior;
  }
  function seat(interior: Interior, desk: Desk, i: number) {
    const { stations, group } = interior;
    const key = JSON.stringify([desk.id, desk.name, desk.role, desk.look]);
    let current = stations.get(i);
    if (current?.key !== key) {
      if (current) {
        targets.delete(current.mesh);
        release(current.rig.group);
      }
      const rig = workstation(T, i, desk);
      group.add(rig.group);
      const label = desk.status === "Vacant" ? "Hire worker" : `${desk.name}  /  ${desk.role}`;
      const mesh = hit(rig.group, { kind: "desk", id: desk.id, label }, 0, 0.95, 0, 2.57, 1.9, 2.12);
      current = { key, rig, desk, mesh };
      stations.set(i, current);
    } else {
      const prev = current.desk;
      if (
        prev.status !== desk.status ||
        prev.tokens !== desk.tokens ||
        prev.tool !== desk.tool ||
        prev.passed !== desk.passed ||
        prev.summary !== desk.summary ||
        prev.harness !== desk.harness ||
        prev.shot !== desk.shot
      )
        current.rig.update(desk);
      current.desk = desk;
    }
    current.rig.occupied(!travelers.has(desk.id));
  }
  // Only the player's shell and immediate neighbors can be seen through a doorway.
  // Stream distant desk banks independently, never swap out a visible row.
  function show(index: number, z: number) {
    const section = Math.max(0, Math.floor((3 - z) / (ROW * 2)));
    if (center === index && bank === section) return;
    center = index;
    bank = section;
    for (const [id, interior] of interiors) {
      const i = interior.group.position.x / WIDTH;
      if (wings[i]?.id !== id || Math.abs(i - center) > 1) {
        dispose(interior);
        interiors.delete(id);
      }
    }
    for (let i = Math.max(0, center - 1); i <= Math.min(wings.length - 1, center + 1); i++) {
      const wing = wings[i],
        interior = furnish(wing, i);
      const first = i === center ? Math.max(0, bank - 3) * BANK : 0;
      const last = Math.min(wing.seats.length, i === center ? (bank + 4) * BANK : BANK);
      for (const [slot, s] of interior.stations)
        if (slot < first || slot >= last) {
          targets.delete(s.mesh);
          release(s.rig.group);
          interior.stations.delete(slot);
        }
      for (let slot = first; slot < last; slot++) seat(interior, wing.seats[slot], slot);
    }
  }
  function tick(now: number, dt: number) {
    let animate = false;
    for (const j of travelers.values()) {
      animate = true;
      if (j.tick(dt)) finish(j);
    }
    const here = interiors.get(wings[center]?.id);
    if (here)
      for (const { rig, desk } of here.stations.values()) {
        if (desk.status === "Running" || desk.status === "Approval" || desk.status === "Blocked")
          animate = true;
        rig.tick(now * 0.001, dt);
      }
    return animate;
  }
  return {
    sync,
    show,
    tick,
    locations,
    travelers,
    bonk(id: string) {
      const seat = locations.get(id);
      if (seat) interiors.get(seat.wing.id)?.stations.get(seat.index)?.rig.bonk();
    },
  };
}
