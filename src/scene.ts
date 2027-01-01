import type * as Three from "three";
import type { PiGRoamShell } from "@pig-roam/app/v1/web";
import { print, surface, type Engine } from "./office";
import { hands, type Gear } from "./hands";
import { campus, type Transfer } from "./campus";
import { obstructed, WIDTH, type Wing } from "./floor-plan";
import { pedestrian, spoken, type Pedestrian } from "./workstation";
import { play, wakeSound } from "./sound";
import type { Spot, Walker } from "./party";

export type Target = { kind: "desk" | "meeting" | "portal" | "armory"; id: string; label: string };
export interface Portal {
  path: string;
  label: string;
  // For a game: what the wall screen says and shows.
  action?: string;
  shot?: ImageBitmap;
  shotPath?: string;
}
export interface StudioScene {
  jump(kind: "desk" | "spawn", id?: string): void;
  sync(cwd: string, wings: Wing[], active: string, moving?: string): Transfer | undefined;
  follow(id: string): void;
  portals(items: Portal[]): void;
  equip(gear: Gear): void;
  walk(): void;
  syncInput(): void;
  // Hit a worker with what is in hand. They say `line`.
  bonk(id: string, line: string): void;
  say(id: string, line: string): void;
  // Where this window's director stands, and the other directors on the floor.
  spot(): Spot | undefined;
  people(walkers: Iterable<Walker>): void;
  visit(page: string): void;
}

// The Roam compiler rewrites dynamic imports to require(). Load the local IIFE instead.
let library: Promise<Engine> | undefined;
async function load(shell: PiGRoamShell) {
  const globals: typeof globalThis & { LUMON_THREE?: Engine } = globalThis;
  if (globals.LUMON_THREE) return globals.LUMON_THREE;
  if (!library) {
    const { promise, resolve, reject } = Promise.withResolvers<Engine>();
    const script = document.createElement("script");
    script.src = shell.pluginAssetUrl("@pi-in-go/pigrance", "three.min.js") + "?v=170-1";
    script.onload = () =>
      globals.LUMON_THREE ? resolve(globals.LUMON_THREE) : script.onerror?.(new Event("error"));
    script.onerror = () => {
      library = undefined;
      reject(new Error("Three.js could not load."));
    };
    library = promise;
    document.head.append(script);
  }
  return library;
}

function release(root: Three.Object3D) {
  const materials = new Set<Three.Material>();
  root.traverse((node) => {
    if ("isInstancedMesh" in node && "dispose" in node && typeof node.dispose === "function") node.dispose();
    if ("isSprite" in node) {
      materials.add((node as Three.Sprite).material);
      return;
    }
    if (!("isMesh" in node)) return;
    // Three's runtime mesh marker discriminates across script realms.
    const mesh = node as Three.Mesh;
    mesh.geometry.dispose();
    if (Array.isArray(mesh.material)) mesh.material.forEach((m) => materials.add(m));
    else materials.add(mesh.material);
  });
  for (const m of materials) {
    if (
      "map" in m &&
      m.map &&
      typeof m.map === "object" &&
      "dispose" in m.map &&
      typeof m.map.dispose === "function"
    )
      m.map.dispose();
    m.dispose();
  }
  root.removeFromParent();
}

export async function createScene(
  canvas: HTMLCanvasElement,
  drawer: HTMLElement,
  shell: PiGRoamShell,
  signal: AbortSignal,
  callbacks: {
    interact: (target: Target, hit: boolean) => void;
    // Whether somebody sits there who can be hit.
    seated: (id: string) => boolean;
    // What the middle of the view is on, and the worker when it is one.
    hover: (text: string, worker: string) => void;
    locked: (active: boolean) => void;
    paused: () => boolean;
    crossed: (id: string) => void;
    arrived: (id: string) => void;
    following: (id: string) => void;
  },
): Promise<StudioScene | undefined> {
  const T = await load(shell);
  if (signal.aborted) return;
  const renderer = new T.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  const room = new T.Scene();
  const camera = new T.PerspectiveCamera(52, 1, 0.045, 55);
  camera.rotation.order = "YXZ";
  room.add(camera);
  let dirty = true,
    animateUntil = 0;
  const size = new ResizeObserver(() => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    camera.aspect = w / h;
    // Fit the desk into the area left clear by the inspection drawer.
    const inset = drawer.offsetWidth && w >= 840 ? (drawer.offsetWidth + 20) / 2 : 0;
    camera.fov = Math.max(52, Math.min(84, ((inset ? 54 : 70) * h) / (w - 2 * inset)));
    camera.setViewOffset(w, h, inset, 0, w, h);
    renderer.setSize(w, h, false);
    dirty = true;
  });
  size.observe(canvas);
  size.observe(drawer);
  const targets = new Map<Three.Mesh, Target>();
  const hitMaterial = new T.MeshBasicMaterial({ visible: false });
  function hit(
    parent: Three.Object3D,
    target: Target,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) {
    const mesh = new T.Mesh(new T.BoxGeometry(w, h, d), hitMaterial);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    targets.set(mesh, target);
    return mesh;
  }
  const screens = new T.Group();
  room.add(screens);
  let lastPortals = "";
  function portals(items: Portal[]) {
    const key = JSON.stringify(items);
    if (key === lastPortals) return;
    lastPortals = key;
    dirty = true;
    for (const mesh of targets.keys()) if (mesh.parent === screens) targets.delete(mesh);
    while (screens.children.length) release(screens.children[0]);
    items.forEach(({ path, label, action, shot }, i) => {
      const x = (items.length - 1 - i * 2) * 3.5;
      const map = surface(T, 1024, 576, (c) => {
        c.fillStyle = "#092820";
        c.fillRect(0, 0, 1024, 576);
        if (shot) {
          c.drawImage(shot, 0, 0, 1024, 576);
          c.fillStyle = "#092820d9";
          c.fillRect(0, 392, 1024, 184);
        }
        c.strokeStyle = "#aad3bb";
        c.lineWidth = 2;
        c.strokeRect(24, 24, 976, 528);
        c.fillStyle = "#d5e8cd";
        if (!shot) {
          c.font = "30px monospace";
          c.fillText(`GAME   /   0${i + 1}`, 78, 106);
        }
        c.font = "64px Georgia";
        c.fillText(label, 78, shot ? 470 : 272, 860);
        c.font = "32px sans-serif";
        c.fillText(action || "Walk in   →", 78, shot ? 530 : 460, 860);
      });
      print(T, screens, x, 1.73, 9.8, 3.27, 1.84, map, Math.PI);
      hit(screens, { kind: "portal", id: path, label }, x, 1.73, 9.8, 3.27, 1.84, 0.05);
    });
  }
  const view = hands(T, camera, room);
  let gear: Gear = "hands",
    wings: Wing[] = [],
    active = 0,
    following = "";
  const building = campus(T, room, hit, targets, release, (id) => {
    if (following === id) stopFollowing();
    callbacks.arrived(id);
  });
  function sync(cwd: string, next: Wing[], current: string, moving?: string) {
    const old = wings[active];
    wings = next;
    active = Math.max(
      0,
      wings.findIndex((w) => w.id === current),
    );
    const transfer = building.sync(cwd, next, moving);
    const wing = wings[active];
    screens.position.x = wing.x;
    if (!old || old.id !== wing.id || old.x !== wing.x) jump("spawn");
    building.show(active, camera.position.z);
    dirty = true;
    return transfer;
  }
  interface Visitor {
    key: string;
    walker: Walker;
    body: Pedestrian;
    phase: number;
    placed: boolean;
  }
  const visitors = new Map<string, Visitor>();
  function people(walkers: Iterable<Walker>) {
    const here = new Set<string>();
    for (const walker of walkers) {
      here.add(walker.page);
      const name = walker.away ? `${walker.name}  ·  away` : walker.name;
      const key = JSON.stringify([name, walker.look]);
      let v = visitors.get(walker.page);
      if (v?.key !== key) {
        const body = pedestrian(T, { name, look: walker.look });
        if (v) {
          body.group.position.copy(v.body.group.position);
          body.group.rotation.copy(v.body.group.rotation);
          release(v.body.group);
        }
        room.add(body.group);
        v = { key, walker, body, phase: v?.phase ?? 0, placed: v?.placed ?? false };
        visitors.set(walker.page, v);
      }
      v.walker = walker;
    }
    for (const [page, v] of visitors)
      if (!here.has(page)) {
        release(v.body.group);
        visitors.delete(page);
      }
    dirty = true;
  }
  // Positions arrive a few times a second. Walk between them instead of jumping.
  function stroll(dt: number) {
    let moving = false;
    for (const v of visitors.values()) {
      const wing = wings.findIndex((w) => w.id === v.walker.room);
      const { position, rotation } = v.body.group;
      v.body.group.visible = wing >= 0 && Math.abs(wing - active) <= 1;
      if (wing < 0) continue;
      const dx = wings[wing].x + v.walker.x - position.x,
        dz = v.walker.z - position.z,
        far = Math.hypot(dx, dz);
      const k = !v.placed || far > 9 ? 1 : 1 - Math.exp(-5 * dt);
      v.placed = true;
      position.x += dx * k;
      position.z += dz * k;
      // A camera at yaw 0 looks along -z, a character faces +z.
      const angle = v.walker.yaw + Math.PI - rotation.y;
      // Walking through somebody must not fill the view with the inside of their head.
      if (Math.hypot(position.x - camera.position.x, position.z - camera.position.z) < 0.75)
        v.body.group.visible = false;
      const turn = Math.atan2(Math.sin(angle), Math.cos(angle));
      rotation.y += turn * (1 - Math.exp(-9 * dt));
      if (far > 0.04 && k < 1) v.phase += far * k * 4.2;
      else v.phase += (Math.round(v.phase / Math.PI) * Math.PI - v.phase) * (1 - Math.exp(-8 * dt));
      v.body.pose(v.phase, 1);
      if (far > 0.01 || Math.abs(turn) > 0.01) moving = true;
    }
    return moving;
  }
  let yaw = 0,
    pitch = -0.064,
    targetYaw = 0,
    targetPitch = -0.064,
    wantsLook = true,
    lookActive = false,
    captured = false,
    paused = false,
    pointerDown = false,
    startX = 0,
    startY = 0,
    lastPointerX: number | null = null,
    lastPointerY: number | null = null,
    steerX = 0,
    steerY = 0,
    steerUntil = Infinity;
  const move = new Set<string>();
  function resetInput() {
    move.clear();
    pointerDown = false;
    lastPointerX = lastPointerY = null;
    steerX = steerY = 0;
    targetYaw = yaw;
    targetPitch = pitch;
  }
  function applyCamera() {
    camera.rotation.set(pitch, yaw, 0, "YXZ");
    camera.updateMatrixWorld();
  }
  // A panel temporarily borrows the cursor. Only a deliberate exit from the floor
  // cancels walk mode. Native lock can be denied after an async dialog close.
  function syncInput() {
    if (signal.aborted) return;
    const blocked = callbacks.paused();
    const active = wantsLook && !blocked;
    if (active === lookActive && blocked === paused) return;
    paused = blocked;
    lookActive = active;
    resetInput();
    dirty = true;
    canvas.classList.toggle("b2-look", active);
    callbacks.locked(active);
    if (!active) {
      captured = false;
      if (document.pointerLockElement === canvas) document.exitPointerLock();
      return;
    }
    canvas.focus({ preventScroll: true });
    requestCapture();
  }
  function requestCapture() {
    if (document.pointerLockElement || !canvas.requestPointerLock) return;
    try {
      canvas.requestPointerLock()?.catch(() => {
        /* Keep centered mouse-look without native capture. */
      });
    } catch {
      /* Older webviews throw synchronously when capture isn't available. */
    }
  }
  function walk() {
    wantsLook = true;
    syncInput();
  }
  function jump(kind: "desk" | "spawn", id?: string) {
    dirty = true;
    yaw = 0;
    pitch = -0.092;
    stopFollowing();
    // Enter beside anybody already standing there.
    const middle = wings[active]?.x ?? 0;
    const free = [0, 1.3, -1.3, 2.6, -2.6].find((dx) =>
      [...visitors.values()].every(
        ({ walker: w }) => w.room !== wings[active]?.id || Math.hypot(w.x - dx, w.z - 7.35) > 1,
      ),
    );
    camera.position.set(middle + (free ?? 0), 1.72, 7.35);
    const destination = kind === "desk" && id ? building.locations.get(id) : undefined;
    if (destination) {
      const { x, z, wing } = destination;
      camera.position.set(x - Math.sign(x - wing.x) * 0.08, 1.58, z + 3.12);
      pitch = -0.16;
    }
    targetYaw = yaw;
    targetPitch = pitch;
    applyCamera();
  }
  const trail = { x: 0, z: 0 };
  function stopFollowing() {
    if (!following) return;
    following = "";
    callbacks.following("");
    resetInput();
    const p = camera.position;
    if (blocked(p.x, p.z)) {
      const origin = wings[active].x;
      p.x = origin + (p.x >= origin ? 3.12 : -3.12);
      p.z = Math.max(-5.5 - wings[active].depth, Math.min(8, p.z));
    }
    camera.position.y = 1.68;
    dirty = true;
  }
  function follow(id: string) {
    if (!building.travelers.has(id)) {
      stopFollowing();
      return;
    }
    resetInput();
    following = id;
    callbacks.following(id);
    dirty = true;
  }
  function track(dt: number) {
    const journey = building.travelers.get(following);
    if (!journey) return;
    journey.trail(trail);
    const p = camera.position,
      actor = journey.worker.group.position;
    const k = 1 - Math.exp(-10 * dt);
    p.x += (trail.x - p.x) * k;
    p.z += (trail.z - p.z) * k;
    p.y += (2.07 - p.y) * k;
    const angle = Math.atan2(p.x - actor.x, p.z - actor.z) - yaw;
    targetYaw = yaw + Math.atan2(Math.sin(angle), Math.cos(angle));
    targetPitch = -Math.atan2(p.y - 1.2, Math.max(1.5, Math.hypot(actor.x - p.x, actor.z - p.z)));
  }
  // How far a fist reaches. A click from farther away inspects.
  const REACH = 2.6;
  const ray = new T.Raycaster(),
    coords = new T.Vector2(),
    hits: Three.Intersection[] = [];
  let distance = Infinity; // to what the last pick found
  ray.far = 13;
  function pick(x = 0, y = 0) {
    coords.set(x, y);
    applyCamera();
    ray.setFromCamera(coords, camera);
    let closest = Infinity,
      result: Target | undefined;
    for (const [mesh, target] of targets) {
      if (Math.round(mesh.matrixWorld.elements[12] / WIDTH) !== active) continue;
      hits.length = 0;
      ray.intersectObject(mesh, false, hits);
      if (hits.length && hits[0].distance < closest) {
        closest = hits[0].distance;
        result = target;
      }
    }
    distance = closest;
    return result;
  }
  const inReach = (target?: Target) =>
    gear === "hands" &&
    lookActive &&
    target?.kind === "desk" &&
    callbacks.seated(target.id) &&
    distance < REACH;
  function blocked(x: number, z: number) {
    const wing = wings[Math.round(x / WIDTH)];
    return !wing || x < -11.65 || x > wings[wings.length - 1].x + 11.65 || obstructed(wing, x, z);
  }
  document.addEventListener(
    "pointerlockchange",
    () => {
      const now = document.pointerLockElement === canvas;
      if (now && !lookActive) {
        document.exitPointerLock();
        return;
      }
      // Browsers can consume Escape themselves. Losing window focus is not Escape.
      if (!now && captured && document.hasFocus() && !document.hidden && !callbacks.paused()) {
        wantsLook = false;
        syncInput();
      }
      captured = now;
      lastPointerX = lastPointerY = null;
    },
    { signal },
  );
  window.addEventListener(
    "blur",
    () => {
      resetInput();
      captured = false;
      if (document.pointerLockElement === canvas) document.exitPointerLock();
    },
    { signal },
  );
  window.addEventListener("focus", resetInput, { signal });
  document.addEventListener("visibilitychange", resetInput, { signal });
  window.addEventListener("pagehide", resetInput, { signal });
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) {
        resetInput();
        return;
      }
      const at = e.target instanceof HTMLElement ? e.target : undefined;
      if (at?.closest("input,textarea,select,[contenteditable=true]")) return;
      const taken = e.defaultPrevented,
        paused = callbacks.paused();
      // The PiG Roam app lets macOS beep for every key, and every repeat of a held one, that the page does not claim.
      // Space and the arrows still press buttons and scroll while something is open.
      const letter = e.key.length === 1 && e.key !== " ";
      if (letter || (!paused && (e.code.startsWith("Arrow") || (e.key === " " && !at?.closest("button,a")))))
        e.preventDefault();
      if (taken || paused) return;
      if (e.repeat) return;
      wakeSound();
      if (e.code === "Escape") {
        stopFollowing();
        wantsLook = false;
        resetInput();
        syncInput();
        return;
      }
      if (e.code === "KeyE") {
        const target = pick();
        if (target) callbacks.interact(target, false);
        return;
      }
      if (
        [
          "KeyW",
          "KeyA",
          "KeyS",
          "KeyD",
          "ArrowUp",
          "ArrowDown",
          "ArrowLeft",
          "ArrowRight",
          "ShiftLeft",
          "KeyQ",
          "KeyF",
        ].includes(e.code)
      ) {
        // Walking always restores mouse tracking and retries pointer capture.
        // Never make a shot or inspection double as a capture request.
        stopFollowing();
        if (!wantsLook) walk();
        else if (lookActive && !captured) requestCapture();
        move.add(e.code);
      }
    },
    { signal },
  );
  window.addEventListener(
    "keyup",
    (e) => {
      if (e.key === "Meta" || e.key === "Control" || e.key === "Alt") resetInput();
      else move.delete(e.code);
    },
    { signal, capture: true },
  );
  // Where the last pick ray lands. Aim assist sends a shot at a desk to its worker.
  const strike = new T.Vector3();
  function impact(id?: string) {
    const seat = id ? building.locations.get(id) : undefined;
    if (seat) return strike.set(seat.x + (seat.index % 2 ? 0.46 : -0.46), 1.4, seat.z + 0.05);
    const reach = ray.far;
    ray.far = 60;
    const surface = ray
      .intersectObjects(
        room.children.filter((child) => child !== camera),
        true,
      )
      .find(({ object }) => {
        if (object instanceof T.Mesh && targets.has(object)) return false;
        for (let node: Three.Object3D | null = object; node; node = node.parent)
          if (!node.visible) return false;
        return true;
      });
    ray.far = reach;
    return ray.ray.at(surface ? Math.max(0.3, surface.distance - 0.04) : 40, strike);
  }
  function use(target?: Target) {
    const worker = target?.kind === "desk" && callbacks.seated(target.id) ? target : undefined;
    if (gear === "hands" && !inReach(target)) {
      if (target) callbacks.interact(target, false);
      return;
    }
    dirty = true;
    if (gear === "gun") {
      play("shot");
      view.fire(impact(worker?.id), worker && (() => callbacks.interact(worker, true)));
      return;
    }
    play("swing");
    view.fire();
    if (worker) callbacks.interact(worker, true);
  }
  canvas.addEventListener(
    "pointerdown",
    (e) => {
      wakeSound();
      if (e.button !== 0 || callbacks.paused()) return;
      if (lookActive) {
        use(pick());
        // The click still counts when capture is refused. Opening a panel clears lookActive.
        if (lookActive && !captured) requestCapture();
        return;
      }
      pointerDown = true;
      startX = e.clientX;
      startY = e.clientY;
    },
    { signal },
  );
  canvas.addEventListener(
    "pointerup",
    (e) => {
      if (!pointerDown || callbacks.paused()) return;
      pointerDown = false;
      if (Math.hypot(e.clientX - startX, e.clientY - startY) > 6) return;
      const r = canvas.getBoundingClientRect();
      const target = pick(((e.clientX - r.left) * 2) / r.width - 1, 1 - ((e.clientY - r.top) * 2) / r.height);
      if (target || gear !== "hands") use(target);
      else walk();
    },
    { signal },
  );
  canvas.addEventListener("pointercancel", () => (pointerDown = false), { signal });
  // Without native capture the cursor stops at the window edge. Holding it near an
  // edge keeps turning, so every direction stays reachable.
  function steer(x: number, y: number) {
    const r = canvas.getBoundingClientRect();
    const zone = 0.14;
    const push = (at: number) => {
      const p = Math.max(0, Math.min(1, at));
      return p < zone ? 1 - p / zone : p > 1 - zone ? (1 - p) / zone - 1 : 0;
    };
    steerX = push((x - r.left) / r.width);
    steerY = push((y - r.top) / r.height);
  }
  document.documentElement.addEventListener(
    "mouseleave",
    (e) => {
      lastPointerX = lastPointerY = null;
      if (!lookActive || captured || following) return;
      // Leaving the window finishes about half a turn, then rests.
      steer(e.clientX, e.clientY);
      steerUntil = performance.now() + 1200;
    },
    { signal },
  );
  window.addEventListener(
    "mousemove",
    (e) => {
      if (!lookActive || callbacks.paused() || following) return;
      let dx = e.movementX,
        dy = e.movementY;
      let k = 0.0022;
      if (document.pointerLockElement !== canvas) {
        k = 0.0034;
        steer(e.clientX, e.clientY);
        steerUntil = Infinity;
        if (lastPointerX === null || lastPointerY === null) {
          lastPointerX = e.clientX;
          lastPointerY = e.clientY;
          return;
        }
        dx = e.clientX - lastPointerX;
        dy = e.clientY - lastPointerY;
        lastPointerX = e.clientX;
        lastPointerY = e.clientY;
      } else if (lastPointerX === null) {
        // The first event after a lock reports the cursor's warp to the center as movement.
        lastPointerX = lastPointerY = 0;
        return;
      }
      if (dx === 0 && dy === 0) return;
      // Only reject browser glitches. A fast flick can exceed 100px in one event.
      dx = Math.max(-500, Math.min(500, dx));
      dy = Math.max(-500, Math.min(500, dy));
      targetYaw -= dx * k;
      targetPitch = Math.max(-1.15, Math.min(1.15, targetPitch - dy * k));
      dirty = true;
    },
    { signal },
  );
  let time = performance.now(),
    label = "",
    focus = "",
    frame = 0;
  function draw(now: number) {
    const dt = Math.min(0.05, (now - time) / 1000);
    time = now;
    if ((steerX || steerY) && !captured && !following) {
      if (now > steerUntil) steerX = steerY = 0;
      targetYaw += steerX * dt * 2.8;
      targetPitch = Math.max(-1.15, Math.min(1.15, targetPitch + steerY * dt * 1.4));
    }
    const turn = Number(move.has("KeyQ")) - Number(move.has("KeyF"));
    if (turn) targetYaw += turn * dt * 1.9;
    if (following && !callbacks.paused()) track(dt);
    const ease = 1 - Math.exp(-42 * dt);
    if (Math.abs(targetYaw - yaw) > 0.0001 || Math.abs(targetPitch - pitch) > 0.0001) {
      yaw += (targetYaw - yaw) * ease;
      pitch += (targetPitch - pitch) * ease;
      dirty = true;
    }
    const forward =
      Number(move.has("KeyW") || move.has("ArrowUp")) - Number(move.has("KeyS") || move.has("ArrowDown"));
    const right =
      Number(move.has("KeyD") || move.has("ArrowRight")) - Number(move.has("KeyA") || move.has("ArrowLeft"));
    frame = requestAnimationFrame(draw);
    if (!dirty && !forward && !right && now > animateUntil) return;
    dirty = false;
    if (forward || right) {
      const speed = (dt * (move.has("ShiftLeft") ? 6 : 3.15)) / Math.hypot(forward, right);
      const { x, z } = camera.position;
      const nx = x + (Math.cos(yaw) * right - Math.sin(yaw) * forward) * speed;
      const nz = z - (Math.cos(yaw) * forward + Math.sin(yaw) * right) * speed;
      if (!blocked(nx, z)) camera.position.x = nx;
      if (!blocked(camera.position.x, nz)) camera.position.z = nz;
    }
    if (wings.length) {
      const index = Math.round(camera.position.x / WIDTH);
      if (index !== active) {
        active = index;
        screens.position.x = wings[active].x;
        callbacks.crossed(wings[active].id);
      }
      building.show(active, camera.position.z);
      if (building.tick(now, dt)) dirty = true;
    }
    if (stroll(dt)) dirty = true;
    applyCamera();
    if (view.tick(dt, Boolean(forward || right))) dirty = true;
    renderer.render(room, camera);
    const seen = lookActive ? pick() : undefined;
    const text = seen ? (inReach(seen) ? "Click  Punch   ·   " : "") + `E   ${seen.label}` : "";
    const worker = seen?.kind === "desk" && !seen.id.startsWith("seat:") ? seen.id : "";
    if (text !== label || worker !== focus) {
      label = text;
      focus = worker;
      callbacks.hover(text, worker);
    }
  }
  function say(id: string, line: string) {
    building.rig(id)?.say(line);
    // The bubble goes away by itself only while frames are drawn.
    animateUntil = Math.max(animateUntil, performance.now() + spoken(line) + 200);
  }
  syncInput();
  frame = requestAnimationFrame(draw);
  signal.addEventListener(
    "abort",
    () => {
      if (document.pointerLockElement === canvas) document.exitPointerLock();
      cancelAnimationFrame(frame);
      size.disconnect();
      release(room);
      renderer.dispose();
    },
    { once: true },
  );
  return {
    jump,
    sync,
    portals,
    follow,
    walk,
    syncInput,
    equip(value: Gear) {
      gear = value;
      view.equip(value);
      dirty = true;
    },
    bonk(id: string, line: string) {
      play(gear);
      play("squeal");
      building.rig(id)?.bonk(line);
      say(id, line);
    },
    say,
    people,
    spot() {
      const wing = wings[active];
      if (!wing) return;
      const round = (n: number) => Math.round(n * 100) / 100;
      const { x, z } = camera.position;
      return { room: wing.id, x: round(x - wing.x), z: round(z), yaw: round(yaw) };
    },
    visit(page: string) {
      const walker = visitors.get(page)?.walker;
      const wing = wings.find((w) => w.id === walker?.room);
      if (!walker || !wing) return;
      stopFollowing();
      // Face them from a few steps away, or from the nearest side with room to stand.
      const x = wing.x + walker.x;
      for (const [turn, far] of [0, 0.6, -0.6, 1.2, -1.2, 2, -2, Math.PI].flatMap((a) => [
        [a, 2.4],
        [a, 1.5],
      ])) {
        const dx = -Math.sin(walker.yaw + turn) * far,
          dz = -Math.cos(walker.yaw + turn) * far;
        if (blocked(x + dx, walker.z + dz)) continue;
        camera.position.set(x + dx, 1.68, walker.z + dz);
        yaw = targetYaw = Math.atan2(dx, dz);
        break;
      }
      pitch = targetPitch = -0.09;
      dirty = true;
    },
  };
}
