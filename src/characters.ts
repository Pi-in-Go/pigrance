// Legacy voxel character heads (3D Three.js Group + matching 2D badge portrait).
// Provenance: Voxel head designs adapted from Pi-in-Go/PiG-platform
// games/legacy/js/bodies.js & voxels.js (Copyright Michael Kinsy, MIT License;
// see assets/legacy-LICENSE.txt).

import type * as ThreeNS from "three";
import { PIG_HEAD, type GlassesFit, type VoxelHeadSpec } from "./character-data";

// Base, cheeks, brow, snout. Keep the eye and ear ink independent of coat color.
export const coats = {
  Jade: ["#48a482", "#82dbba", "#65bf9f", "#33785f"],
  Rose: ["#e9909b", "#ffbbc0", "#ffadad", "#bf526b"],
  Honey: ["#e1a74c", "#ffdc90", "#faca76", "#b36a37"],
  Azure: ["#639ccd", "#9ddaf6", "#82bdec", "#375e9c"],
  Lilac: ["#9985c9", "#e4bcf6", "#cabbef", "#69528b"],
  Copper: ["#bf6940", "#ffa575", "#e8966b", "#91432f"],
  Cream: ["#ede4c7", "#ecad93", "#fff7df", "#cd8c77"],
  Magenta: ["#d9559b", "#ff9fcb", "#ea78b3", "#9c2f6c"],
  Graphite: ["#565964", "#a79989", "#9798a0", "#887877"],
} as const;
// What a pig wears on its head, and the color of it. The bowler is for people, the antenna for other vendors' agents.
const trims = {
  Classic: "#d7ae65",
  Patches: "#d7ae65",
  Headset: "#d7ae65",
  Beanie: "#d7ae65",
  Visor: "#3dffa8",
  Cap: "#3b5cf6",
  Wings: "#e3b64f",
  Beret: "#33233f",
  Antenna: "#ff7a45",
  Bowler: "#2c2523",
} as const;
export type Style = keyof typeof trims;
export const isCoat = (value: unknown): value is Coat =>
  typeof value === "string" && Object.hasOwn(coats, value);
export const isStyle = (value: unknown): value is Style =>
  typeof value === "string" && Object.hasOwn(trims, value);
export type Coat = keyof typeof coats;
export interface Look {
  coat: Coat;
  style: Style;
  suit: string;
  glasses: boolean;
}

interface FaceDef {
  readonly n: readonly [number, number, number];
  readonly u: readonly [number, number, number];
  readonly v: readonly [number, number, number];
  readonly corners: readonly [
    readonly [number, number, number, number, number],
    readonly [number, number, number, number, number],
    readonly [number, number, number, number, number],
    readonly [number, number, number, number, number],
  ];
}

// Six cube faces with CCW right-handed winding and tangent signs (du, dv) for voxel AO.
const FACES: readonly FaceDef[] = [
  {
    n: [1, 0, 0],
    u: [0, 0, -1],
    v: [0, 1, 0],
    corners: [
      [1, 0, 1, -1, -1],
      [1, 0, 0, 1, -1],
      [1, 1, 0, 1, 1],
      [1, 1, 1, -1, 1],
    ],
  },
  {
    n: [-1, 0, 0],
    u: [0, 0, 1],
    v: [0, 1, 0],
    corners: [
      [0, 0, 0, -1, -1],
      [0, 0, 1, 1, -1],
      [0, 1, 1, 1, 1],
      [0, 1, 0, -1, 1],
    ],
  },
  {
    n: [0, 1, 0],
    u: [1, 0, 0],
    v: [0, 0, -1],
    corners: [
      [0, 1, 1, -1, -1],
      [1, 1, 1, 1, -1],
      [1, 1, 0, 1, 1],
      [0, 1, 0, -1, 1],
    ],
  },
  {
    n: [0, -1, 0],
    u: [1, 0, 0],
    v: [0, 0, 1],
    corners: [
      [0, 0, 0, -1, -1],
      [1, 0, 0, 1, -1],
      [1, 0, 1, 1, 1],
      [0, 0, 1, -1, 1],
    ],
  },
  {
    n: [0, 0, 1],
    u: [1, 0, 0],
    v: [0, 1, 0],
    corners: [
      [0, 0, 1, -1, -1],
      [1, 0, 1, 1, -1],
      [1, 1, 1, 1, 1],
      [0, 1, 1, -1, 1],
    ],
  },
  {
    n: [0, 0, -1],
    u: [-1, 0, 0],
    v: [0, 1, 0],
    corners: [
      [1, 0, 0, -1, -1],
      [0, 0, 0, 1, -1],
      [0, 1, 0, 1, 1],
      [1, 1, 0, -1, 1],
    ],
  },
];

let decoded: Uint8Array | undefined;
function decodeGrid(): Uint8Array {
  if (decoded) return decoded;
  const [nx, ny, nz] = PIG_HEAD.size;
  const grid = new Uint8Array(nx * ny * nz);
  let out = 0;
  // Runs of one letter: "." is empty, "a" the first color.
  for (const [, count, letter] of PIG_HEAD.rle.matchAll(/(\d*)([.a-z])/g)) {
    const end = out + Number(count || 1);
    if (letter !== ".") grid.fill(letter.charCodeAt(0) - 96, out, end);
    out = end;
  }
  return (decoded = grid);
}

function voxelHash(x: number, y: number, z: number): number {
  const h = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
  return h - Math.floor(h);
}

// Both the ID photo and the voxel mesh consume exactly the same styled grid.
const styledGrids = new Map<Style, Uint8Array>();
function styledHead(look: Look) {
  const { style } = look;
  const [base, cheek, brow, snout] = coats[look.coat];
  const palette = [
    base,
    "#17141c",
    cheek,
    "#fefefe",
    brow,
    snout,
    "#f5eacd",
    look.suit,
    "#d7ae65",
    trims[style],
  ];
  const INK = 2,
    CREAM = 7,
    SUIT = 8,
    GOLD = 9,
    TRIM = 10;
  if (style === "Classic") return { spec: { ...PIG_HEAD, palette }, grid: decodeGrid() };
  const [w, h, d] = PIG_HEAD.size;
  const width = w + 4,
    height = h + 3;
  let cells = styledGrids.get(style);
  if (!cells) {
    const made = (cells = new Uint8Array(width * height * d));
    const grid = decodeGrid();
    const index = (x: number, y: number, z: number) => x + 2 + width * (y + height * z);
    const fill = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, v: number) => {
      for (let z = z0; z <= z1; z++)
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) made[index(x, y, z)] = v;
    };
    for (let z = 0; z < d; z++)
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          let v = grid[x + w * (y + h * z)];
          if (style === "Patches" && (v === 1 || v === 5)) {
            if (
              (x - 2) ** 2 + (y - 7) ** 2 < 11 ||
              (x - 10) ** 2 + (y - 2) ** 2 < 9 ||
              (z < 3 && (x - 7) ** 2 + (y - 6) ** 2 < 10)
            )
              v = CREAM;
          }
          made[index(x, y, z)] = v;
        }
    if (style === "Headset") {
      fill(-1, 12, 11, 11, 3, 5, INK);
      for (const x of [-1, 12]) fill(x, x, 6, 10, 3, 5, INK);
      for (const x of [-2, -1, 12, 13])
        for (let z = 2; z <= 6; z++)
          for (let y = 3; y <= 7; y++)
            if ((z - 4) ** 2 + (y - 5) ** 2 <= 6) made[index(x, y, z)] = z === 4 && y === 5 ? GOLD : INK;
    } else if (style === "Beanie") {
      for (let y = 8; y <= 12; y++)
        for (let z = 0; z < 8; z++)
          for (let x = -1; x <= 12; x++) {
            const edge = Math.min(x + 1, 12 - x, z + 1, 8 - z);
            if (edge >= Math.max(0, y - 10)) made[index(x, y, z)] = SUIT;
          }
      fill(0, 11, 8, 8, 8, 8, SUIT);
      fill(8, 9, 8, 8, 8, 8, GOLD);
    } else if (style === "Visor") {
      fill(0, 11, 5, 8, 8, 8, INK);
      fill(1, 10, 6, 7, 8, 8, TRIM);
      for (const x of [-1, 12]) fill(x, x, 6, 7, 3, 8, INK);
    } else if (style === "Cap") {
      fill(0, 11, 9, 9, 0, 7, TRIM);
      fill(1, 10, 10, 10, 0, 7, TRIM);
      fill(2, 9, 11, 11, 1, 6, TRIM);
      fill(1, 10, 9, 9, 8, 9, TRIM);
      fill(5, 6, 10, 10, 7, 7, CREAM);
    } else if (style === "Wings") {
      fill(0, 11, 9, 9, 0, 7, TRIM);
      fill(1, 10, 10, 10, 1, 6, TRIM);
      fill(3, 8, 11, 11, 2, 5, TRIM);
      for (const [near, far] of [
        [-1, -2],
        [12, 13],
      ]) {
        fill(near, near, 7, 11, 3, 5, CREAM);
        fill(far, far, 8, 13, 2, 3, CREAM);
        fill(far, far, 9, 11, 4, 4, CREAM);
      }
    } else if (style === "Beret") {
      fill(-1, 11, 9, 9, 0, 7, TRIM);
      fill(-2, 9, 10, 10, 0, 7, TRIM);
      fill(-1, 7, 11, 11, 1, 6, TRIM);
      fill(3, 3, 12, 12, 3, 4, TRIM);
    } else if (style === "Antenna") {
      fill(4, 7, 9, 9, 3, 5, INK);
      fill(5, 6, 10, 11, 4, 4, INK);
      fill(4, 7, 12, 13, 3, 5, TRIM);
    } else if (style === "Bowler") {
      fill(-1, 12, 9, 9, 0, 8, TRIM);
      fill(2, 9, 10, 10, 1, 7, GOLD);
      fill(2, 9, 11, 12, 1, 7, TRIM);
      fill(3, 8, 13, 13, 2, 6, TRIM);
    }
    styledGrids.set(style, cells);
  }
  const spec: VoxelHeadSpec = {
    ...PIG_HEAD,
    palette,
    glow: style === "Visor" || style === "Antenna" ? [TRIM - 1] : [],
    size: [width, height, d],
    center: [PIG_HEAD.center[0] + 2, PIG_HEAD.center[1], PIG_HEAD.center[2]],
  };
  return { spec, grid: cells };
}

interface MeshBuffers {
  pos: number[];
  norm: number[];
  col: number[];
}

function appendBox(
  buf: MeshBuffers,
  cx: number,
  cy: number,
  cz: number,
  w: number,
  h: number,
  d: number,
  r: number,
  g: number,
  b: number,
): void {
  const hx = w * 0.5;
  const hy = h * 0.5;
  const hz = d * 0.5;
  for (const face of FACES) {
    const [nx, ny, nz] = face.n;
    const pts = face.corners;
    const emit = (idx: number): void => {
      const c = pts[idx];
      buf.pos.push(cx + (c[0] - 0.5) * 2 * hx, cy + (c[1] - 0.5) * 2 * hy, cz + (c[2] - 0.5) * 2 * hz);
      buf.norm.push(nx, ny, nz);
      buf.col.push(r, g, b);
    };
    emit(0);
    emit(1);
    emit(2);
    emit(0);
    emit(2);
    emit(3);
  }
}

function buildBufferGeometry(THREE: typeof ThreeNS, buf: MeshBuffers): ThreeNS.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(buf.pos), 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(buf.norm), 3));
  geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(buf.col), 3));
  geo.computeBoundingSphere();
  return geo;
}

function buildVoxelBuffers(
  THREE: typeof ThreeNS,
  spec: VoxelHeadSpec,
  grid: Uint8Array,
): { main: MeshBuffers; glow: MeshBuffers } {
  const [nx, ny, nz] = spec.size;
  const [cx, cy, cz] = spec.center;
  const unit = spec.unit;
  const strideZ = nx * ny;
  const glowSet = new Set<number>(spec.glow);

  const tmpColor = new THREE.Color();
  const paletteRgb: [number, number, number][] = spec.palette.map((hex) => {
    tmpColor.set(hex);
    return [tmpColor.r, tmpColor.g, tmpColor.b];
  });

  const isSolid = (x: number, y: number, z: number): number => {
    if (x < 0 || x >= nx || y < 0 || y >= ny || z < 0 || z >= nz) return 0;
    return grid[x + y * nx + z * strideZ] !== 0 ? 1 : 0;
  };

  const main: MeshBuffers = { pos: [], norm: [], col: [] };
  const glow: MeshBuffers = { pos: [], norm: [], col: [] };

  for (let z = 0; z < nz; z++) {
    for (let y = 0; y < ny; y++) {
      for (let x = 0; x < nx; x++) {
        const cell = grid[x + y * nx + z * strideZ];
        if (cell === 0) continue;
        const palIdx = cell - 1;
        const isGlow = glowSet.has(palIdx);
        const target = isGlow ? glow : main;
        const [br, bg, bb] = paletteRgb[palIdx];
        // Subtle Legacy-style per-voxel tonal grain (skipped on pure white/black accents for crispness)
        const lum = br * 0.299 + bg * 0.587 + bb * 0.114;
        const grain = lum > 0.85 || lum < 0.02 || isGlow ? 1.0 : 0.94 + 0.12 * voxelHash(x, y, z);

        for (const face of FACES) {
          const [fnx, fny, fnz] = face.n;
          if (isSolid(x + fnx, y + fny, z + fnz)) continue;
          const [ux, uy, uz] = face.u;
          const [vx, vy, vz] = face.v;

          const ao: [number, number, number, number] = [1, 1, 1, 1];
          if (!isGlow) {
            for (let ci = 0; ci < 4; ci++) {
              const [, , , du, dv] = face.corners[ci];
              const s1 = isSolid(x + fnx + du * ux, y + fny + du * uy, z + fnz + du * uz);
              const s2 = isSolid(x + fnx + dv * vx, y + fny + dv * vy, z + fnz + dv * vz);
              const cr = isSolid(
                x + fnx + du * ux + dv * vx,
                y + fny + du * uy + dv * vy,
                z + fnz + du * uz + dv * vz,
              );
              const occ = s1 && s2 ? 3 : s1 + s2 + cr;
              ao[ci] = 1 - occ * 0.13;
            }
          }

          const emit = (ci: number): void => {
            const c = face.corners[ci];
            target.pos.push((x + c[0] - cx) * unit, (y + c[1] - cy) * unit, (z + c[2] - cz) * unit);
            target.norm.push(fnx, fny, fnz);
            const s = grain * ao[ci];
            target.col.push(br * s, bg * s, bb * s);
          };

          // Flip quad diagonal to keep AO interpolation symmetric across corners
          if (ao[0] + ao[2] >= ao[1] + ao[3]) {
            emit(0);
            emit(1);
            emit(2);
            emit(0);
            emit(2);
            emit(3);
          } else {
            emit(1);
            emit(2);
            emit(3);
            emit(1);
            emit(3);
            emit(0);
          }
        }
      }
    }
  }

  return { main, glow };
}

function buildGlassesMeshes(THREE: typeof ThreeNS, g: GlassesFit): [ThreeNS.Mesh, ThreeNS.Mesh] {
  const frameBuf: MeshBuffers = { pos: [], norm: [], col: [] };
  const lensBuf: MeshBuffers = { pos: [], norm: [], col: [] };

  const fc = new THREE.Color(g.frame);
  const lc = new THREE.Color("#cbeeff");
  const t = 0.017;
  const d = 0.017;

  for (const s of [-1, 1] as const) {
    const ex = s * g.eyeX;
    // Top & bottom rims
    appendBox(frameBuf, ex, g.y + g.lensH * 0.5, g.z, g.lensW + t, t, d, fc.r, fc.g, fc.b);
    appendBox(frameBuf, ex, g.y - g.lensH * 0.5, g.z, g.lensW + t, t, d, fc.r, fc.g, fc.b);
    // Left & right rims
    appendBox(frameBuf, ex - g.lensW * 0.5, g.y, g.z, t, g.lensH, d, fc.r, fc.g, fc.b);
    appendBox(frameBuf, ex + g.lensW * 0.5, g.y, g.z, t, g.lensH, d, fc.r, fc.g, fc.b);
    // Temple arm
    const armLen = Math.abs(g.z - g.templeZ);
    appendBox(
      frameBuf,
      s * g.templeX,
      g.y + g.lensH * 0.18,
      (g.z + g.templeZ) * 0.5,
      t * 0.8,
      t * 0.85,
      armLen,
      fc.r,
      fc.g,
      fc.b,
    );
    // Translucent lens
    appendBox(lensBuf, ex, g.y, g.z - 0.002, g.lensW - t * 0.4, g.lensH - t * 0.4, 0.005, lc.r, lc.g, lc.b);
  }

  // Nose bridge
  const bridgeW = Math.max(0.01, (g.eyeX - g.lensW * 0.5) * 2);
  appendBox(frameBuf, 0, g.y + g.lensH * 0.12, g.z, bridgeW, t * 0.9, d, fc.r, fc.g, fc.b);

  const frameMesh = new THREE.Mesh(
    buildBufferGeometry(THREE, frameBuf),
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.35,
      metalness: 0.25,
    }),
  );
  frameMesh.castShadow = true;

  const lensMesh = new THREE.Mesh(
    buildBufferGeometry(THREE, lensBuf),
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.08,
      metalness: 0.15,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    }),
  );

  return [frameMesh, lensMesh];
}

/**
 * Builds a centered 3D Legacy voxel head facing POSITIVE Z (+Z), approx. 0.48 m wide/tall.
 * Allocates fresh geometry & material instances per call so caller traversal disposal is safe.
 */
export function head(THREE: typeof ThreeNS, look: Look): ThreeNS.Group {
  const { spec, grid } = styledHead(look);
  const { main, glow } = buildVoxelBuffers(THREE, spec, grid);

  const group = new THREE.Group();
  group.name = "legacy-pig-head";

  const mainMesh = new THREE.Mesh(
    buildBufferGeometry(THREE, main),
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.72,
      metalness: 0.04,
    }),
  );
  mainMesh.castShadow = true;
  mainMesh.receiveShadow = true;
  group.add(mainMesh);

  if (glow.pos.length > 0) {
    const glowHex = spec.palette[spec.glow[0]] ?? "#4fd39a";
    const glowMesh = new THREE.Mesh(
      buildBufferGeometry(THREE, glow),
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        emissive: new THREE.Color(glowHex),
        emissiveIntensity: 0.48,
        roughness: 0.4,
        metalness: 0.05,
      }),
    );
    group.add(glowMesh);
  }

  if (look.glasses) {
    const [frameMesh, lensMesh] = buildGlassesMeshes(THREE, spec.glasses);
    group.add(frameMesh, lensMesh);
  }

  return group;
}

// --- 2D Matching Portrait Renderer (transparent square canvas, default 72x72) ---

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  const full = clean.length === 3 ? clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2] : clean;
  const n = Number.parseInt(full, 16);
  if (Number.isNaN(n)) return [40, 60, 56];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbStr(r: number, g: number, b: number, a = 1): string {
  const cr = Math.max(0, Math.min(255, Math.round(r)));
  const cg = Math.max(0, Math.min(255, Math.round(g)));
  const cb = Math.max(0, Math.min(255, Math.round(b)));
  return a >= 0.999 ? `rgb(${cr},${cg},${cb})` : `rgba(${cr},${cg},${cb},${a.toFixed(3)})`;
}

interface DrawQuad {
  depth: number;
  pts: readonly [number, number][];
  fill: string;
}

/**
 * Renders a matching 2D voxel head portrait on a transparent square HTMLCanvasElement.
 * Suitable for ~72px badges and character pickers.
 */
export function portrait(look: Look, size = 72): HTMLCanvasElement {
  const dim = Math.max(16, Math.round(size));
  const canvas = document.createElement("canvas");
  canvas.width = dim;
  canvas.height = dim;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  const { spec, grid } = styledHead(look);
  const [nx, ny, nz] = spec.size;
  const [cx, cy, cz] = spec.center;
  const unit = spec.unit;
  const strideZ = nx * ny;
  const glowSet = new Set<number>(spec.glow);
  const paletteRgb = spec.palette.map(parseHexRgb);

  const isSolid = (x: number, y: number, z: number): boolean => {
    if (x < 0 || x >= nx || y < 0 || y >= ny || z < 0 || z >= nz) return false;
    return grid[x + y * nx + z * strideZ] !== 0;
  };

  // Subtle 3/4 portrait angle so snout, headgear and glasses read clearly
  const yaw = (18 * Math.PI) / 180;
  const pitch = (8 * Math.PI) / 180;
  const cyaw = Math.cos(yaw);
  const syaw = Math.sin(yaw);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);

  const spanM = Math.max(nx * unit, ny * unit, nz * unit * 0.92);
  const scale = (dim * 0.72) / spanM;
  const originX = dim * 0.5;
  const originY = dim * 0.48;

  const proj = (x: number, y: number, z: number): [number, number, number] => {
    const x1 = x * cyaw - z * syaw;
    const z1 = x * syaw + z * cyaw;
    const y2 = y * cp - z1 * sp;
    const z2 = y * sp + z1 * cp;
    return [originX + x1 * scale, originY - y2 * scale, z2];
  };

  // Directional key light
  const lx = 0.34;
  const ly = 0.74;
  const lz = 0.58;

  const quads: DrawQuad[] = [];

  for (let z = 0; z < nz; z++) {
    for (let y = 0; y < ny; y++) {
      for (let x = 0; x < nx; x++) {
        const cell = grid[x + y * nx + z * strideZ];
        if (cell === 0) continue;
        const palIdx = cell - 1;
        const [br, bg, bb] = paletteRgb[palIdx];
        const isGlow = glowSet.has(palIdx);
        const lum = (br * 0.299 + bg * 0.587 + bb * 0.114) / 255;
        const grain = lum > 0.85 || lum < 0.08 || isGlow ? 1.0 : 0.95 + 0.1 * voxelHash(x, y, z);

        for (const face of FACES) {
          const [fnx, fny, fnz] = face.n;
          if (isSolid(x + fnx, y + fny, z + fnz)) continue;
          const rnz = fny * sp + (fnx * syaw + fnz * cyaw) * cp;
          if (rnz <= 0.001) continue;

          const p0 = proj(
            (x + face.corners[0][0] - cx) * unit,
            (y + face.corners[0][1] - cy) * unit,
            (z + face.corners[0][2] - cz) * unit,
          );
          const p1 = proj(
            (x + face.corners[1][0] - cx) * unit,
            (y + face.corners[1][1] - cy) * unit,
            (z + face.corners[1][2] - cz) * unit,
          );
          const p2 = proj(
            (x + face.corners[2][0] - cx) * unit,
            (y + face.corners[2][1] - cy) * unit,
            (z + face.corners[2][2] - cz) * unit,
          );
          const p3 = proj(
            (x + face.corners[3][0] - cx) * unit,
            (y + face.corners[3][1] - cy) * unit,
            (z + face.corners[3][2] - cz) * unit,
          );

          const ndotl = Math.max(0, fnx * lx + fny * ly + fnz * lz);
          const shade = isGlow ? 1.05 : (0.58 + 0.44 * ndotl) * grain;

          quads.push({
            depth: (p0[2] + p1[2] + p2[2] + p3[2]) * 0.25,
            pts: [
              [p0[0], p0[1]],
              [p1[0], p1[1]],
              [p2[0], p2[1]],
              [p3[0], p3[1]],
            ],
            fill: rgbStr(br * shade, bg * shade, bb * shade),
          });
        }
      }
    }
  }

  // Optional matching eyeglasses in 2D portrait
  if (look.glasses) {
    const g = spec.glasses;
    const fc = parseHexRgb(g.frame);
    const lc: [number, number, number] = [203, 238, 255];
    const t = 0.018;
    const d = 0.018;
    const pushBox = (
      bx: number,
      by: number,
      bz: number,
      bw: number,
      bh: number,
      bd: number,
      rgb: [number, number, number],
      alpha: number,
    ): void => {
      for (const face of FACES) {
        const [fnx, fny, fnz] = face.n;
        const rnz = fny * sp + (fnx * syaw + fnz * cyaw) * cp;
        if (rnz <= 0.001) continue;
        const pts: [number, number][] = [];
        let depth = 0;
        for (const c of face.corners) {
          const p = proj(bx + (c[0] - 0.5) * bw, by + (c[1] - 0.5) * bh, bz + (c[2] - 0.5) * bd);
          pts.push([p[0], p[1]]);
          depth += p[2];
        }
        const ndotl = Math.max(0, fnx * lx + fny * ly + fnz * lz);
        const shade = 0.65 + 0.35 * ndotl;
        quads.push({
          depth: depth * 0.25,
          pts,
          fill: rgbStr(rgb[0] * shade, rgb[1] * shade, rgb[2] * shade, alpha),
        });
      }
    };

    for (const s of [-1, 1] as const) {
      const ex = s * g.eyeX;
      pushBox(ex, g.y + g.lensH * 0.5, g.z, g.lensW + t, t, d, fc, 1);
      pushBox(ex, g.y - g.lensH * 0.5, g.z, g.lensW + t, t, d, fc, 1);
      pushBox(ex - g.lensW * 0.5, g.y, g.z, t, g.lensH, d, fc, 1);
      pushBox(ex + g.lensW * 0.5, g.y, g.z, t, g.lensH, d, fc, 1);
      pushBox(
        s * g.templeX,
        g.y + g.lensH * 0.18,
        (g.z + g.templeZ) * 0.5,
        t * 0.8,
        t * 0.85,
        Math.abs(g.z - g.templeZ),
        fc,
        1,
      );
      pushBox(ex, g.y, g.z - 0.002, g.lensW - t * 0.4, g.lensH - t * 0.4, 0.005, lc, 0.32);
    }
    const bridgeW = Math.max(0.01, (g.eyeX - g.lensW * 0.5) * 2);
    pushBox(0, g.y + g.lensH * 0.12, g.z, bridgeW, t * 0.9, d, fc, 1);
  }

  quads.sort((a, b) => a.depth - b.depth);

  // Subtle suit collar hint at bottom center so suit color reads in character pickers
  if (look.suit) {
    const [sr, sg, sb] = parseHexRgb(look.suit);
    const colY = dim * 0.84;
    const colH = dim * 0.14;
    const colW = dim * 0.46;
    ctx.fillStyle = rgbStr(sr, sg, sb);
    ctx.beginPath();
    ctx.moveTo(dim * 0.5 - colW * 0.5, dim * 0.98);
    ctx.lineTo(dim * 0.5 - colW * 0.38, colY);
    ctx.lineTo(dim * 0.5 + colW * 0.38, colY);
    ctx.lineTo(dim * 0.5 + colW * 0.5, dim * 0.98);
    ctx.closePath();
    ctx.fill();
    // Crisp white shirt V
    ctx.fillStyle = "#e8eff0";
    ctx.beginPath();
    ctx.moveTo(dim * 0.5 - colW * 0.16, colY);
    ctx.lineTo(dim * 0.5 + colW * 0.16, colY);
    ctx.lineTo(dim * 0.5, colY + colH * 0.85);
    ctx.closePath();
    ctx.fill();
  }

  // Soft silhouette outline pass so the portrait pops on both light and dark UI badges
  ctx.lineJoin = "round";
  ctx.lineWidth = Math.max(1.2, dim * 0.028);
  ctx.strokeStyle = "rgba(12, 16, 18, 0.72)";
  for (const q of quads) {
    if (q.fill.startsWith("rgba")) continue;
    ctx.beginPath();
    ctx.moveTo(q.pts[0][0], q.pts[0][1]);
    ctx.lineTo(q.pts[1][0], q.pts[1][1]);
    ctx.lineTo(q.pts[2][0], q.pts[2][1]);
    ctx.lineTo(q.pts[3][0], q.pts[3][1]);
    ctx.closePath();
    ctx.stroke();
  }

  // Fill voxel faces back-to-front
  for (const q of quads) {
    ctx.fillStyle = q.fill;
    ctx.beginPath();
    ctx.moveTo(q.pts[0][0], q.pts[0][1]);
    ctx.lineTo(q.pts[1][0], q.pts[1][1]);
    ctx.lineTo(q.pts[2][0], q.pts[2][1]);
    ctx.lineTo(q.pts[3][0], q.pts[3][1]);
    ctx.closePath();
    ctx.fill();
  }

  return canvas;
}
