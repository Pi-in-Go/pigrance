import type * as Three from "three";

export type Engine = typeof Three;
export interface RoomSpec {
  depth: number;
  name: string;
  west?: string;
  east?: string;
  main: boolean;
}
type Node = Three.Object3D;
type Paint = CanvasRenderingContext2D;
let shadeCanvas: HTMLCanvasElement | undefined;

// Static joinery is batched per room or desk, including the individual keyboard keys.
export function furniture(T: Engine, root: Node) {
  const transforms: Three.Matrix4[] = [];
  const colors: Three.Color[] = [];
  const item = new T.Object3D();
  function box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: string,
    angle = 0,
    tilt = 0,
  ) {
    item.position.set(x, y, z);
    item.scale.set(w, h, d);
    item.rotation.set(tilt, angle, 0, "YXZ");
    item.updateMatrix();
    transforms.push(item.matrix.clone());
    colors.push(new T.Color(color));
  }
  function finish() {
    const batch = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshLambertMaterial(), transforms.length);
    transforms.forEach((matrix, i) => {
      batch.setMatrixAt(i, matrix);
      batch.setColorAt(i, colors[i]);
    });
    root.add(batch);
  }
  return { box, finish };
}

export function surface(T: Engine, width: number, height: number, paint: (ctx: Paint) => void) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  paint(canvas.getContext("2d")!);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

export function print(
  T: Engine,
  parent: Node,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  map: Three.Texture,
  angle = 0,
) {
  const panel = new T.Mesh(
    new T.PlaneGeometry(w, h),
    new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false }),
  );
  panel.position.set(x, y, z);
  panel.rotation.y = angle;
  parent.add(panel);
  return panel;
}

export function shade(
  T: Engine,
  parent: Node,
  x: number,
  z: number,
  w: number,
  d: number,
  opacity = 0.5,
  y = 0.008,
) {
  if (!shadeCanvas) {
    shadeCanvas = document.createElement("canvas");
    shadeCanvas.width = 64;
    shadeCanvas.height = 64;
    const c = shadeCanvas.getContext("2d")!;
    const g = c.createRadialGradient(32, 32, 2, 32, 32, 32);
    g.addColorStop(0, "#071915");
    g.addColorStop(0.55, "#0719159c");
    g.addColorStop(1, "#07191500");
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 64);
  }
  const map = new T.CanvasTexture(shadeCanvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  const shadow = print(T, parent, x, y, z, w, d, map);
  shadow.rotation.x = -Math.PI / 2;
  shadow.material.opacity = opacity;
}

export function sign(
  T: Engine,
  parent: Node,
  text: string,
  x: number,
  y: number,
  z: number,
  width: number,
  angle = 0,
) {
  const map = surface(T, 768, 112, (c) => {
    c.fillStyle = "#163a35";
    c.fillRect(0, 0, 768, 112);
    c.fillStyle = "#f7f6e8";
    c.textAlign = "center";
    c.font = "bold 46px sans-serif";
    c.fillText(text, 384, 72, 715);
  });
  return print(T, parent, x, y, z, width, (width * 112) / 768, map, angle);
}

function plant(T: Engine, parent: Node, x: number, z: number, scale: number) {
  const g = new T.Group();
  g.position.set(x, 0, z);
  g.scale.setScalar(scale);
  parent.add(g);
  const pot = new T.Mesh(
    new T.CylinderGeometry(0.32, 0.26, 0.52, 20),
    new T.MeshLambertMaterial({ color: 0xe0d7bc }),
  );
  pot.position.y = 0.26;
  g.add(pot);
  const dirt = new T.Mesh(
    new T.CylinderGeometry(0.31, 0.31, 0.03, 20),
    new T.MeshBasicMaterial({ color: 0x453727 }),
  );
  dirt.position.y = 0.52;
  g.add(dirt);
  const leaves = new T.InstancedMesh(new T.SphereGeometry(1, 6, 5), new T.MeshLambertMaterial(), 22);
  const leaf = new T.Object3D();
  for (let i = 0; i < 22; i++) {
    const tilt = 0.15 + i * 0.047,
      length = 0.82 - i * 0.017,
      angle = i * 2.4;
    const reach = length * Math.sin(tilt);
    leaf.position.set(-Math.sin(angle) * reach, 0.5 + length * Math.cos(tilt), -Math.cos(angle) * reach);
    leaf.rotation.set(-tilt, angle, 0.12, "YXZ");
    leaf.scale.set(0.095, length, 0.036);
    leaf.updateMatrix();
    leaves.setMatrixAt(i, leaf.matrix);
    leaves.setColorAt(i, new T.Color(["#28553b", "#608049", "#387051", "#759858"][i % 4]));
  }
  g.add(leaves);
  shade(T, g, 0, 0, 1.6, 1.6, 0.68);
}

function pad(n: number) {
  return String(n).padStart(2, "0");
}

function cloneMap(base: Three.CanvasTexture) {
  const map = base.clone();
  map.needsUpdate = true;
  return map;
}

function neighborPlaque(
  T: Engine,
  parent: Node,
  label: string,
  side: -1 | 1,
  x: number,
  y: number,
  z: number,
) {
  const text = label.toUpperCase();
  const map = surface(T, 768, 132, (c) => {
    c.fillStyle = "#163a35";
    c.fillRect(0, 0, 768, 132);
    c.strokeStyle = "#d7dec9";
    c.lineWidth = 3;
    c.strokeRect(10, 10, 748, 112);
    c.fillStyle = "#c9a85c";
    c.fillRect(side === -1 ? 18 : 738, 18, 12, 96);
    c.fillStyle = "#f7f6e8";
    c.textAlign = "center";
    c.font = "bold 46px sans-serif";
    c.fillText(side === -1 ? `←   ${text}` : `${text}   →`, 384, 83, 668);
  });
  return print(T, parent, x, y, z, 2.45, 0.42, map, -side * (Math.PI / 2));
}

function corridorHeader(
  T: Engine,
  parent: Node,
  spec: RoomSpec,
  banks: number,
  x: number,
  y: number,
  z: number,
) {
  const kicker = `${spec.main ? "MAIN STUDIO" : "PROJECT SUITE"}  •  FLOOR B2${
    banks > 1 ? `  •  DESKS 01–${pad(banks * 4)}` : ""
  }`;
  const front = surface(T, 1024, 164, (c) => {
    c.fillStyle = "#163a35";
    c.fillRect(0, 0, 1024, 164);
    c.strokeStyle = "#d7dec9";
    c.lineWidth = 3;
    c.strokeRect(10, 10, 1004, 144);
    c.fillStyle = "#c9a85c";
    c.fillRect(28, 22, 968, 4);
    c.textAlign = "center";
    c.fillStyle = "#c8d9ca";
    c.font = "bold 24px monospace";
    c.fillText(kicker, 512, 58, 940);
    c.fillStyle = "#f7f6e8";
    c.font = "bold 56px Georgia, serif";
    c.fillText(spec.name.toUpperCase(), 512, 124, 940);
  });
  print(T, parent, x, y, z + 0.046, 3.42, 0.54, front, 0);

  const west = spec.west?.toUpperCase();
  const east = spec.east?.toUpperCase();
  const back = surface(T, 1024, 164, (c) => {
    c.fillStyle = "#163a35";
    c.fillRect(0, 0, 1024, 164);
    c.strokeStyle = "#d7dec9";
    c.lineWidth = 3;
    c.strokeRect(10, 10, 1004, 144);
    c.fillStyle = "#c9a85c";
    c.fillRect(28, 22, 968, 4);
    c.fillStyle = "#c8d9ca";
    c.textAlign = "center";
    c.font = "bold 22px monospace";
    c.fillText("EAST–WEST CORRIDOR  •  FLOOR B2", 512, 56);
    c.fillStyle = "#f7f6e8";
    c.font = "bold 40px sans-serif";
    if (west && east) {
      c.textAlign = "left";
      c.fillText(`←  ${east}`, 42, 118, 440);
      c.fillStyle = "#c9a85c";
      c.fillRect(510, 76, 4, 54);
      c.fillStyle = "#f7f6e8";
      c.textAlign = "right";
      c.fillText(`${west}  →`, 982, 118, 440);
    } else if (east) {
      c.fillText(`←  ${east}`, 512, 118, 920);
    } else if (west) {
      c.fillText(`${west}  →`, 512, 118, 920);
    } else {
      c.fillText("SOUTH CORRIDOR  •  PORTALS", 512, 118, 920);
    }
  });
  print(T, parent, x, y, z - 0.046, 3.42, 0.54, back, Math.PI);
}

function wingSign(
  T: Engine,
  parent: Node,
  wing: number,
  x: number,
  y: number,
  z: number,
  width: number,
  angle: number,
) {
  const first = pad((wing - 1) * 4 + 1);
  const last = pad(wing * 4);
  const map = surface(T, 768, 112, (c) => {
    c.fillStyle = "#163a35";
    c.fillRect(0, 0, 768, 112);
    c.strokeStyle = "#d7dec9";
    c.lineWidth = 3;
    c.strokeRect(8, 8, 752, 96);
    c.fillStyle = "#c9a85c";
    c.fillRect(16, 16, 8, 80);
    c.fillRect(744, 16, 8, 80);
    c.fillStyle = "#f7f6e8";
    c.textAlign = "center";
    c.font = "bold 40px sans-serif";
    c.fillText(`WING ${pad(wing)}    •    DESKS ${first}–${last}`, 384, 71, 690);
  });
  return print(T, parent, x, y, z, width, (width * 112) / 768, map, angle);
}

export function office(T: Engine, room: Three.Scene) {
  room.background = new T.Color("#ebece0");
  room.fog = new T.FogExp2("#e4ecdf", 0.024);
  room.add(new T.HemisphereLight(0xfffdf3, 0xbccbbd, 1.95));
  const key = new T.DirectionalLight(0xfff9ed, 1.58);
  key.position.set(-4, 8, 4);
  room.add(key);
  const fill = new T.DirectionalLight(0xf1ffff, 0.55);
  fill.position.set(3, 3, -4);
  room.add(fill);

  // Wool fleck with baked soft pools from the suspended ceiling fixtures.
  const carpetBase = surface(T, 1024, 1024, (c) => {
    const pixels = c.createImageData(1024, 1024);
    let seed = 91;
    for (let i = 0; i < pixels.data.length; i += 4) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const noise = (seed / 4294967296) * 34 - 17;
      pixels.data[i] = 47 + noise;
      pixels.data[i + 1] = 106 + noise;
      pixels.data[i + 2] = 83 + noise;
      pixels.data[i + 3] = 255;
    }
    c.putImageData(pixels, 0, 0);
    const pool = c.createRadialGradient(512, 512, 0, 512, 512, 680);
    pool.addColorStop(0, "#c4e5ad26");
    pool.addColorStop(1, "#00241538");
    c.fillStyle = pool;
    c.fillRect(0, 0, 1024, 1024);
  });
  carpetBase.wrapS = carpetBase.wrapT = T.RepeatWrapping;

  const gridBase = surface(T, 768, 768, (c) => {
    c.fillStyle = "#999e92";
    c.fillRect(0, 0, 768, 768);
    for (let x = 0; x < 768; x += 192)
      for (let y = 0; y < 768; y += 192) {
        c.fillStyle = "#d1d4c9";
        c.fillRect(x + 2, y + 2, 188, 188);
        c.fillStyle = "#e1e4d9";
        c.fillRect(x + 2, y + 2, 188, 2);
      }
    c.shadowBlur = 65;
    c.shadowColor = "#fffef8";
    c.fillStyle = "#fffff7";
    c.fillRect(192, 192, 384, 384);
    c.shadowBlur = 0;
    c.fillStyle = "#f6f7ed";
    c.fillRect(382, 192, 4, 384);
    c.strokeStyle = "#abb0a9";
    c.lineWidth = 4;
    c.strokeRect(192, 192, 384, 384);
  });
  gridBase.wrapS = gridBase.wrapT = T.RepeatWrapping;

  const insigniaBase = surface(T, 1536, 760, (c) => {
    c.lineWidth = 10;
    c.strokeStyle = c.fillStyle = "#164c4a";
    for (const r of [55, 125, 174]) {
      c.beginPath();
      c.ellipse(768, 235, r, 169, 0, 0, 2 * Math.PI);
      c.stroke();
    }
    for (let i = -1; i <= 1; i++) {
      c.beginPath();
      c.moveTo(768 - (i ? 150 : 174), 235 + i * 85);
      c.lineTo(768 + (i ? 150 : 174), 235 + i * 85);
      c.stroke();
    }
    c.textAlign = "center";
    c.font = "bold 116px Georgia, serif";
    c.fillText("Studio Operations", 768, 563);
    c.font = "bold 38px sans-serif";
    c.fillText("D E V E L O P M E N T     •     B 2", 768, 662);
  });

  const clockBase = surface(T, 512, 512, (c) => {
    c.fillStyle = "#243d36";
    c.beginPath();
    c.arc(256, 256, 256, 0, 2 * Math.PI);
    c.fill();
    c.fillStyle = "#fffef0";
    c.beginPath();
    c.arc(256, 256, 229, 0, 2 * Math.PI);
    c.fill();
    c.translate(256, 256);
    c.fillStyle = "#20342d";
    for (let i = 0; i < 12; i++) {
      c.rotate(Math.PI / 6);
      c.fillRect(-6, -211, 12, 34);
    }
    c.rotate(-1.1);
    c.fillRect(-10, -122, 20, 128);
    c.rotate(2.15);
    c.fillRect(-7, -176, 14, 192);
  });

  const artBase = surface(T, 600, 760, (c) => {
    c.fillStyle = "#73452b";
    c.fillRect(0, 0, 600, 760);
    c.fillStyle = "#e9e4cf";
    c.fillRect(15, 15, 570, 730);
    c.fillStyle = "#cc7244";
    c.beginPath();
    c.arc(300, 260, 155, 0, 2 * Math.PI);
    c.fill();
    for (let i = 0; i < 5; i++) {
      c.fillStyle = ["#6f9980", "#487f6d", "#275e56", "#1f4a43", "#103933"][i];
      c.beginPath();
      c.moveTo(54, 350 + 42 * i);
      c.quadraticCurveTo(300, 225 + i * 92, 546, 425 + i * 36);
      c.lineTo(546, 691);
      c.lineTo(54, 691);
      c.fill();
    }
  });

  return function build(spec: RoomSpec): Three.Group {
    const group = new T.Group();
    const { box, finish } = furniture(T, group);
    const depth = Math.max(0, spec.depth);
    const length = 20 + depth;
    const centerZ = -depth / 2;
    const banks = 1 + Math.round(depth / 8.96);

    const carpet = cloneMap(carpetBase);
    carpet.repeat.set(6, length / 4);
    const floor = new T.Mesh(new T.PlaneGeometry(24, length), new T.MeshBasicMaterial({ map: carpet }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.z = centerZ;
    group.add(floor);

    const grid = cloneMap(gridBase);
    grid.repeat.set(8, (7 * length) / 20);
    grid.offset.set(0.5, -(7 * depth) / 20);
    const ceiling = new T.Mesh(new T.PlaneGeometry(24, length), new T.MeshBasicMaterial({ map: grid }));
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.set(0, 3.75, centerZ);
    group.add(ceiling);

    const wall = "#eeefe0",
      base = "#295249",
      rail = "#a5b0a2",
      wood = "#965c35";

    // South and north perimeter walls.
    box(0, 1.88, 10, 24, 3.76, 0.1, wall);
    box(0, 0.08, 9.92, 24, 0.16, 0.08, base);
    box(0, 1.88, -10 - depth, 24, 3.76, 0.1, wall);
    box(0, 0.08, -9.92 - depth, 24, 0.16, 0.08, base);

    // East-west corridor framing at z = 7.65 (opening 6.25..9.05).
    for (const cz of [6.25, 9.05]) {
      box(0, 0.003, cz, 24, 0.006, 0.07, "#204940");
      box(0, 3.7, cz, 24, 0.1, 0.12, wall);
      box(0, 3.645, cz, 24, 0.015, 0.13, base);
    }

    // Suspended room nameplate facing the corridor and directional bar facing the desks.
    box(0, 3.22, 6.25, 3.5, 0.56, 0.08, "#163a35");
    box(0, 3.515, 6.25, 3.52, 0.03, 0.095, "#b47b51");
    for (const s of [-1, 1] as const) box(s * 1.45, 3.63, 6.25, 0.035, 0.24, 0.035, rail);
    corridorHeader(T, group, spec, banks, 0, 3.22, 6.25);

    for (const s of [-1, 1] as const) {
      const neighbor = s === -1 ? spec.west : spec.east;
      if (neighbor) {
        // Side wall split around the seamless east-west corridor opening (z = 6.25..9.05).
        const northLen = 16.25 + depth;
        const northZ = -1.875 - depth / 2;
        box(s * 11.95, 1.88, northZ, 0.1, 3.76, northLen, wall);
        const bbNorthLen = 16.15 + depth;
        box(s * 11.86, 0.085, -1.925 - depth / 2, 0.08, 0.17, bbNorthLen, base);

        box(s * 11.95, 1.88, 9.525, 0.1, 3.76, 0.95, wall);
        box(s * 11.86, 0.085, 9.575, 0.08, 0.17, 0.85, base);

        // Header wall above corridor opening and dark-green portal casing.
        box(s * 11.95, 3.3, 7.65, 0.1, 0.92, 2.8, wall);
        box(s * 11.91, 1.42, 6.2, 0.18, 2.84, 0.1, base);
        box(s * 11.91, 1.42, 9.1, 0.18, 2.84, 0.1, base);
        box(s * 11.91, 2.84, 7.65, 0.18, 0.09, 3.0, base);

        // Overhead directional sign mounted above the neighbor opening.
        box(s * 11.87, 3.28, 7.65, 0.06, 0.44, 2.48, "#163a35");
        neighborPlaque(T, group, neighbor, s, s * 11.835, 3.28, 7.65);
      } else {
        // Closed side wall end with architectural corridor end-panel detailing.
        box(s * 11.95, 1.88, centerZ, 0.1, 3.76, length, wall);
        box(s * 11.86, 0.085, centerZ, 0.08, 0.17, length, base);
        box(s * 11.88, 1.42, 7.65, 0.05, 2.6, 2.5, "#dde3d5");
        box(s * 11.86, 2.75, 7.65, 0.07, 0.07, 2.62, base);
        box(s * 11.86, 1.05, 7.65, 0.07, 0.06, 2.62, base);
      }

      // Two lit passageways flank the records wall, shifted north by depth.
      box(s * 8.32, 1.88, -6.25 - depth, 7.4, 3.76, 0.18, wall);
      box(s * 8.32, 0.085, -6.13 - depth, 7.4, 0.17, 0.1, base);
      box(s * 8.32, 3.65, -6.13 - depth, 7.4, 0.2, 0.1, rail);
      for (const a of [2.67, 4.62]) {
        box(s * a, 1.84, -6.14 - depth, 0.1, 3.68, 0.14, base);
        box(s * a, 1.85, -8.1 - depth, 0.1, 3.7, 3.8, "#fffff5");
        box(s * a, 0.08, -8.1 - depth, 0.17, 0.16, 3.8, base);
      }
      box(s * 3.65, 3.29, -6.21 - depth, 1.95, 0.92, 0.23, wall);
      box(s * 3.65, 2.84, -6.13 - depth, 2, 0.09, 0.13, base);
      box(s * 3.65, 1.24, -9.87 - depth, 1.54, 2.48, 0.13, "#41685d");
      box(s * 3.65, 1.65, -9.79 - depth, 0.45, 0.55, 0.03, "#c7e3d6");
      sign(T, group, s === 1 ? "02    CONFERENCE" : "01    PROJECTS", s * 3.65, 3.15, -6.06 - depth, 1.56);
      plant(T, group, s * 2.19, -5.55 - depth, 0.89);
      plant(T, group, s * 6.4, 5.3, 1.08);
      for (let i = 0; i < 6; i++) box(s * (5 + i * 1.16), 1.9, -6.145 - depth, 0.016, 3.4, 0.017, "#c8cbbd");
      // Mid-century tambour storage and steel drawer pulls.
      box(s * 7.1, 0.43, -5.75 - depth, 3.65, 0.8, 0.71, wood);
      box(s * 7.1, 0.87, -5.74 - depth, 3.79, 0.065, 0.8, "#653e27");
      for (let j = 0; j < 4; j++)
        for (let k = 0; k < 3; k++) {
          const x = s * (5.75 + j * 0.9),
            y = 0.19 + 0.25 * k;
          box(x, y, -5.38 - depth, 0.88, 0.23, 0.04, "#b47b51");
          box(x, y + 0.04, -5.34 - depth, 0.24, 0.028, 0.06, "#3e372a");
        }
      plant(T, group, s * 9.65, -5.1 - depth, 1.14);
      shade(T, group, s * 7, -5.48 - depth, 6, 1.55, 0.65);
    }

    // Center records wall (shifted north by depth).
    box(0, 1.88, -6.25 - depth, 5.35, 3.76, 0.18, wall);
    box(0, 0.085, -6.12 - depth, 5.4, 0.17, 0.1, base);
    for (let i = -2; i <= 2; i++) box(i * 1.07, 1.88, -6.15 - depth, 0.012, 3.76, 0.016, "#d2d5c8");
    if (spec.main) print(T, group, 0, 2.39, -6.115 - depth, 4.35, 2.16, cloneMap(insigniaBase));

    // Expanding wings for additional banks of four desks (each bank adds 8.96m north).
    for (let b = 1; b < banks; b++) {
      const bz = 3.37 - b * 8.96;
      const bayZ = -1.11 - b * 8.96;

      // Overhead structural bay beam and flat floor transition stripe.
      box(0, 3.64, bz, 24, 0.22, 0.24, wall);
      box(0, 3.52, bz, 24, 0.03, 0.26, base);
      box(0, 0.003, bz, 9.6, 0.006, 0.055, "#204940");

      // Double-sided suspended wing/desk-range sign at the bay boundary.
      box(0, 3.16, bz, 2.56, 0.36, 0.06, "#163a35");
      for (const s of [-1, 1] as const) box(s * 1.05, 3.43, bz, 0.03, 0.2, 0.03, rail);
      wingSign(T, group, b + 1, 0, 3.16, bz + 0.035, 2.5, 0);
      wingSign(T, group, b, 0, 3.16, bz - 0.035, 2.5, Math.PI);

      // Outer wall pilasters, wainscot bays, cove rails, credenzas and bay plaques.
      for (const s of [-1, 1] as const) {
        box(s * 11.87, 1.88, bz, 0.16, 3.76, 0.3, wall);
        box(s * 11.85, 0.085, bz, 0.18, 0.17, 0.34, base);

        box(s * 11.87, 0.56, bayZ, 0.06, 0.94, 7.4, "#dde3d5");
        box(s * 11.85, 1.05, bayZ, 0.09, 0.06, 7.5, base);
        box(s * 11.86, 2.95, bayZ, 0.08, 0.07, 7.5, wood);
        box(s * 11.88, 2.89, bayZ, 0.04, 0.05, 7.4, "#fafbe9");
        for (let k = -2; k <= 2; k++) box(s * 11.87, 1.98, bayZ + k * 1.8, 0.05, 1.84, 0.06, wood);

        // Low midcentury side credenza tucked against the outer wall (abs(x) = 11.11..11.78).
        box(s * 11.45, 0.39, bayZ, 0.6, 0.72, 3.1, wood);
        box(s * 11.44, 0.78, bayZ, 0.66, 0.06, 3.24, "#653e27");
        for (let j = -1; j <= 1; j++) {
          box(s * 11.14, 0.42, bayZ + j * 0.98, 0.03, 0.56, 0.9, "#b47b51");
          box(s * 11.11, 0.58, bayZ + j * 0.98, 0.05, 0.03, 0.24, "#3e372a");
        }
        wingSign(T, group, b + 1, s * 11.83, 2.15, bayZ, 1.65, -s * (Math.PI / 2));
      }
    }

    // Glass conference suite, with an opening at its south end.
    const glass = new T.Mesh(
      new T.BoxGeometry(0.04, 3.5, 6),
      new T.MeshBasicMaterial({ color: 0x7fa9a3, transparent: true, opacity: 0.16, depthWrite: false }),
    );
    glass.position.set(5.45, 1.8, 0.15);
    group.add(glass);
    for (let j = 0; j <= 4; j++) box(5.45, 1.85, -2.85 + j * 1.5, 0.085, 3.7, 0.085, base);
    for (const y of [0.12, 1, 3.57]) box(5.45, y, 0.15, 0.095, 0.095, 6, base);
    for (let i = 0; i < 3; i++) box(5.45, 1.4 + i * 0.085, 0.15, 0.052, 0.048, 6, "#cfdbd2");
    sign(T, group, "CONFERENCE    /    02", 5.38, 2.65, 0.15, 2.4, -Math.PI / 2);
    box(8.45, 0.76, 0, 1.68, 0.11, 4.7, wood);
    box(8.45, 0.38, 0, 0.8, 0.76, 3.5, base);
    shade(T, group, 8.45, 0, 5, 7, 0.58);
    for (const x of [7.18, 9.72])
      for (const z of [-1.55, 0, 1.55]) {
        box(x, 0.46, z, 0.56, 0.1, 0.56, base);
        box(x + (x < 8 ? -0.25 : 0.25), 0.72, z, 0.09, 0.62, 0.56, base);
        box(x, 0.23, z, 0.07, 0.46, 0.07, rail);
        box(x, 0.04, z, 0.44, 0.06, 0.44, rail);
      }

    // Equipment niche with a warm wood slat wall.
    box(-6.8, 1.875, 0.2, 0.18, 3.75, 4.85, "#533823");
    for (let j = 0; j < 38; j++) box(-6.68, 1.875, -2.15 + j * 0.127, 0.1, 3.75, 0.103, "#a06f47");
    sign(T, group, "HR   /   EQUIPMENT", -6.58, 2.45, 0.2, 2, Math.PI / 2);
    box(-6.34, 0.38, 0.2, 0.7, 0.76, 1.9, base);
    const bat = new T.Mesh(
      new T.CylinderGeometry(0.082, 0.037, 1.04, 16),
      new T.MeshStandardMaterial({ color: 0xe6ae58 }),
    );
    bat.position.set(-6.3, 1.29, 0.2);
    bat.rotation.x = 0.3;
    group.add(bat);

    print(T, group, -6.35, 2.38, -6.08 - depth, 0.96, 0.96, cloneMap(clockBase));
    print(T, group, 6.35, 2.28, -6.08 - depth, 1.22, 1.54, cloneMap(artBase));
    finish();
    return group;
  };
}
