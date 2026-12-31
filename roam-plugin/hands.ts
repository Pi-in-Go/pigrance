import type * as Three from "three";

export type Gear = "hands" | "bat" | "gun";

export interface HandsController {
  equip(gear: Gear): void;
  // The gun sends a dart to `target` and calls `hit` when it lands on a worker.
  fire(target?: Three.Vector3, hit?: () => void): void;
  tick(dt: number, moving: boolean): boolean;
}

type Engine = typeof Three;

interface VoxelEntry {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  color: string;
  rx: number;
  ry: number;
  rz: number;
  metal: boolean;
}

interface Dart {
  group: Three.Group;
  from: Three.Vector3;
  to: Three.Vector3;
  vel: Three.Vector3;
  age: number;
  duration: number;
  size: number;
  state: "flying" | "falling" | "resting";
  expires: number;
  hit?: () => void;
}

// Retro-corporate Severance-inspired Lumon palette harmonized with office.ts & ink/paper theme.
const PAL = {
  suit: "#163c36",
  suitShade: "#0e2925",
  suitHi: "#215048",
  shirt: "#faf9f2",
  shirtShade: "#e7e4d4",
  glove: "#ddd5c4",
  gloveHi: "#ece6d8",
  gloveShade: "#beb49f",
  gloveTrim: "#254a42",
  glovePad: "#335e54",
  leather: "#4f3220",
  leatherDark: "#362115",
  brass: "#d5aa53",
  brassDark: "#9c742b",
  dial: "#f7f4e4",
  dialInk: "#163c36",
  batTape: "#223f37",
  batTapeRib: "#182e28",
  batFoam: "#f2ae57",
  batFoamHi: "#f8c47a",
  batFoamShade: "#d48a34",
  batBand: "#fcf0c8",
  gunBody: "#f4f1e4",
  gunShade: "#dcd6c4",
  gunTeal: "#1f4c44",
  gunTealDark: "#13332d",
  gunTealHi: "#356d63",
  gunOrange: "#e86431",
  gunOrangeHi: "#ff8552",
  gunOrangeDark: "#b84319",
  gunYellow: "#f0b84b",
  dartBody: "#e86431",
  dartTip: "#1d443d",
  dartBand: "#faf9f2",
  flashCore: "#fffbe6",
  flashMid: "#ffd166",
  flashOuter: "#ff7838",
} as const;

function createVoxelBuilder(T: Engine) {
  const entries: VoxelEntry[] = [];
  function box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: string,
    rx = 0,
    ry = 0,
    rz = 0,
    metal = false,
  ) {
    entries.push({ x, y, z, w, h, d, color, rx, ry, rz, metal });
  }
  function finish(parent: Three.Object3D) {
    const matte: VoxelEntry[] = [];
    const metallic: VoxelEntry[] = [];
    for (const e of entries) {
      if (e.metal) metallic.push(e);
      else matte.push(e);
    }
    const dummy = new T.Object3D();
    const color = new T.Color();
    const emit = (list: VoxelEntry[], roughness: number, metalness: number) => {
      if (!list.length) return;
      const geo = new T.BoxGeometry(1, 1, 1);
      const mat = new T.MeshStandardMaterial({ roughness, metalness });
      const mesh = new T.InstancedMesh(geo, mat, list.length);
      mesh.frustumCulled = false;
      for (let i = 0; i < list.length; i++) {
        const e = list[i];
        dummy.position.set(e.x, e.y, e.z);
        dummy.rotation.set(e.rx, e.ry, e.rz, "YXZ");
        dummy.scale.set(e.w, e.h, e.d);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        color.set(e.color);
        mesh.setColorAt(i, color);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      parent.add(mesh);
    };
    emit(matte, 0.78, 0.06);
    emit(metallic, 0.28, 0.78);
  }
  return { box, finish };
}

// Builds a gloved forearm + suit cuff + shirt cuff + brass cufflink + optional wristwatch.
// Origin (0,0,0) is at the wrist joint; arm extends toward +Z, palm/fingers toward -Z.
function buildForearm(T: Engine, side: -1 | 1, withWatch: boolean): Three.Group {
  const g = new T.Group();
  const v = createVoxelBuilder(T);

  // Tailored suit jacket sleeve (extends back toward +Z, stays safely in front of near=0.045)
  v.box(0, -0.004, 0.126, 0.088, 0.072, 0.116, PAL.suit);
  v.box(0, 0.032, 0.126, 0.076, 0.008, 0.114, PAL.suitHi);
  v.box(0, -0.039, 0.126, 0.076, 0.008, 0.114, PAL.suitShade);
  v.box(side * 0.044, -0.004, 0.126, 0.008, 0.06, 0.114, PAL.suitShade);
  // Sleeve cuff vent & two tiny tailored suit buttons on outer wrist edge
  v.box(side * 0.046, -0.006, 0.095, 0.007, 0.011, 0.011, PAL.suitShade);
  v.box(side * 0.046, -0.006, 0.114, 0.007, 0.011, 0.011, PAL.suitShade);

  // Crisp paper-cream French shirt cuff peeking past the suit sleeve
  v.box(0, -0.002, 0.059, 0.078, 0.062, 0.026, PAL.shirt);
  v.box(0, -0.032, 0.059, 0.072, 0.007, 0.025, PAL.shirtShade);
  // Outer brass cufflink
  v.box(side * 0.042, -0.004, 0.058, 0.008, 0.014, 0.014, PAL.brass, 0, 0, 0, true);
  v.box(side * 0.045, -0.004, 0.058, 0.004, 0.008, 0.008, PAL.brassDark, 0, 0, 0, true);

  // Wristwatch on the left wrist, angled slightly up so the dial reads clearly
  if (withWatch) {
    // Leather strap wrapping around the wrist
    v.box(0, 0.027, 0.036, 0.068, 0.009, 0.02, PAL.leather);
    v.box(0, -0.027, 0.036, 0.068, 0.009, 0.02, PAL.leatherDark);
    v.box(-0.034, 0, 0.036, 0.009, 0.056, 0.02, PAL.leather);
    v.box(0.034, 0, 0.036, 0.009, 0.056, 0.02, PAL.leatherDark);
    // Brass buckle on underside
    v.box(0, -0.031, 0.036, 0.018, 0.006, 0.016, PAL.brass, 0, 0, 0, true);
    // Watch case & stepped bezel on top of wrist
    v.box(0.004, 0.033, 0.034, 0.038, 0.009, 0.038, PAL.brass, 0, 0, -0.14, true);
    v.box(0.004, 0.038, 0.034, 0.032, 0.005, 0.032, PAL.dial, 0, 0, -0.14);
    // Crown knob on outer rim
    v.box(0.025, 0.031, 0.034, 0.006, 0.006, 0.007, PAL.brassDark, 0, 0, -0.14, true);
    // Voxel hour markers (12, 3, 6, 9) and minute/hour hands
    v.box(0.004, 0.041, 0.022, 0.003, 0.002, 0.005, PAL.dialInk, 0, 0, -0.14);
    v.box(0.004, 0.041, 0.046, 0.003, 0.002, 0.005, PAL.dialInk, 0, 0, -0.14);
    v.box(-0.008, 0.042, 0.034, 0.005, 0.002, 0.003, PAL.dialInk, 0, 0, -0.14);
    v.box(0.016, 0.04, 0.034, 0.005, 0.002, 0.003, PAL.dialInk, 0, 0, -0.14);
    // Watch hands (10:10 corporate precision)
    v.box(0.001, 0.042, 0.03, 0.003, 0.002, 0.011, PAL.dialInk, 0, 0.55, -0.14);
    v.box(0.008, 0.041, 0.031, 0.0025, 0.002, 0.014, PAL.gunOrange, 0, -0.7, -0.14);
  }

  // Gloved wrist collar & dark-teal wrist strap
  v.box(0, 0, 0.014, 0.066, 0.048, 0.028, PAL.gloveTrim);
  v.box(0, 0.024, 0.014, 0.052, 0.006, 0.018, PAL.glovePad);

  // Gloved palm / metacarpal block
  v.box(0, 0.002, -0.028, 0.072, 0.036, 0.066, PAL.glove);
  v.box(0, 0.021, -0.026, 0.064, 0.006, 0.056, PAL.gloveHi);
  v.box(0, -0.017, -0.028, 0.064, 0.006, 0.058, PAL.gloveShade);
  // Subtle knuckle guard ridge across back of glove
  v.box(0, 0.023, -0.054, 0.068, 0.009, 0.015, PAL.glovePad);
  // Three dorsal seam ribs
  for (const dx of [-0.018, 0, 0.018]) {
    v.box(dx, 0.024, -0.026, 0.005, 0.004, 0.038, PAL.gloveShade);
  }

  v.finish(g);
  return g;
}

// Open/relaxed fingers for unarmed hands (left hand always, right hand when gear === "hands")
function buildOpenFingers(T: Engine, side: -1 | 1): Three.Group {
  const g = new T.Group();
  const v = createVoxelBuilder(T);

  // Four articulated fingers curling gently forward and inward
  const specs: readonly [number, number, number, number][] = [
    [-side * 0.025, 0.003, 0.028, 0.024], // index
    [-side * 0.008, 0.005, 0.032, 0.026], // middle
    [side * 0.009, 0.003, 0.03, 0.024], // ring
    [side * 0.025, -0.001, 0.024, 0.02], // pinky
  ];
  for (const [fx, fy, len1, len2] of specs) {
    // Proximal phalanx
    v.box(fx, fy - 0.002, -0.062 - len1 * 0.45, 0.0135, 0.015, len1, PAL.glove, -0.22);
    // Knuckle joint highlight
    v.box(fx, fy + 0.004, -0.062 - len1 * 0.85, 0.012, 0.006, 0.008, PAL.gloveHi, -0.22);
    // Distal phalanx curled slightly further down
    v.box(fx, fy - 0.014, -0.062 - len1 - len2 * 0.4, 0.012, 0.013, len2, PAL.gloveShade, -0.58);
  }

  // Opposable thumb on the inner edge (-side)
  const inner = -side;
  v.box(inner * 0.041, -0.006, -0.03, 0.018, 0.018, 0.028, PAL.glove, -0.1, inner * 0.42);
  v.box(inner * 0.052, -0.01, -0.052, 0.015, 0.015, 0.024, PAL.gloveHi, -0.24, inner * 0.55);

  v.finish(g);
  return g;
}

// Gripping fingers for right hand when holding bat or gun
function buildGripFingers(T: Engine, triggerIndex: boolean): Three.Group {
  const g = new T.Group();
  const v = createVoxelBuilder(T);

  // Curled fingers wrapping around handle
  const fingerXs = [-0.025, -0.008, 0.009, 0.025];
  for (let i = 0; i < fingerXs.length; i++) {
    const fx = fingerXs[i];
    if (i === 0 && triggerIndex) {
      // Index finger extended forward toward the trigger
      v.box(fx - 0.002, 0.004, -0.075, 0.013, 0.014, 0.03, PAL.glove, -0.14, 0.12);
      v.box(fx - 0.005, -0.004, -0.097, 0.0115, 0.013, 0.02, PAL.gloveHi, -0.55, 0.2);
    } else {
      // Tightly curled finger wrapping around grip
      v.box(fx, -0.006, -0.068, 0.0135, 0.016, 0.022, PAL.glove, -0.65);
      v.box(fx, -0.024, -0.069, 0.0125, 0.014, 0.02, PAL.gloveShade, -1.35);
    }
  }
  // Thumb braced across the top-inner side of the grip
  v.box(-0.04, 0.005, -0.034, 0.018, 0.017, 0.028, PAL.glove, 0.08, -0.35);
  v.box(-0.046, 0.008, -0.056, 0.015, 0.014, 0.024, PAL.gloveHi, -0.1, -0.5);

  v.finish(g);
  return g;
}

// Detailed voxel HR foam bat. Origin (0,0,0) is at the grip center; barrel rises along +Y.
function buildFoamBat(T: Engine): Three.Group {
  const g = new T.Group();
  const v = createVoxelBuilder(T);

  // Pommel knob at bottom of handle
  v.box(0, -0.115, 0, 0.042, 0.022, 0.042, PAL.batTape);
  v.box(0, -0.126, 0, 0.032, 0.008, 0.032, PAL.brass, 0, 0, 0, true);

  // Ribbed dark-teal grip handle
  v.box(0, -0.035, 0, 0.03, 0.145, 0.03, PAL.batTape);
  for (let i = 0; i < 6; i++) {
    v.box(0, -0.092 + i * 0.023, 0, 0.033, 0.008, 0.033, PAL.batTapeRib, 0, 0, 0.14);
  }

  // Cream collar ring between handle and foam barrel
  v.box(0, 0.048, 0, 0.039, 0.02, 0.039, PAL.batBand);

  // Stepped voxel taper from neck to full foam barrel
  const taper: readonly [number, number, number, string][] = [
    [0.075, 0.044, 0.036, PAL.batFoamShade],
    [0.11, 0.052, 0.038, PAL.batFoam],
    [0.148, 0.06, 0.042, PAL.batFoam],
    [0.19, 0.068, 0.046, PAL.batFoam],
  ];
  for (const [y, w, h, c] of taper) {
    v.box(0, y, 0, w, h, w, c);
    v.box(0, y, 0, w * 0.78, h, w * 1.12, c);
    v.box(0, y, 0, w * 1.12, h, w * 0.78, c);
  }

  // Chunky octagonal-voxel foam barrel with alternating highlight & shadow ribs
  v.box(0, 0.295, 0, 0.076, 0.175, 0.076, PAL.batFoam);
  v.box(0, 0.295, 0, 0.058, 0.175, 0.088, PAL.batFoamHi);
  v.box(0, 0.295, 0, 0.088, 0.175, 0.058, PAL.batFoamShade);

  // Cushion ribs along barrel
  for (let i = 0; i < 4; i++) {
    const ry = 0.225 + i * 0.042;
    v.box(0, ry, 0, 0.082, 0.01, 0.082, PAL.batFoamShade);
  }

  // Crisp cream HR compliance band + dark teal stripe near tip
  v.box(0, 0.378, 0, 0.084, 0.032, 0.084, PAL.batBand);
  v.box(0, 0.378, 0, 0.064, 0.032, 0.094, PAL.batBand);
  v.box(0, 0.378, 0, 0.094, 0.032, 0.064, PAL.batBand);
  v.box(0, 0.378, 0, 0.086, 0.008, 0.086, PAL.suit);

  // Rounded voxel foam tip cap
  v.box(0, 0.408, 0, 0.074, 0.028, 0.074, PAL.batFoamHi);
  v.box(0, 0.425, 0, 0.054, 0.016, 0.054, PAL.batFoam);

  v.finish(g);
  return g;
}

interface DartGunBuild {
  root: Three.Group;
  slide: Three.Group;
  muzzle: Three.Object3D;
  flash: Three.Group;
}

// Detailed voxel HR foam dart gun.
// Origin (0,0,0) is at the grip center; barrel points along -Z, top along +Y.
function buildDartGun(T: Engine, includeFlash: boolean): DartGunBuild {
  const root = new T.Group();
  const body = createVoxelBuilder(T);

  // Angled ergonomic dark-teal grip + textured panels + cream baseplate
  body.box(0, -0.02, 0.006, 0.034, 0.095, 0.042, PAL.gunTeal, 0.24);
  body.box(0, -0.018, 0.006, 0.038, 0.066, 0.026, PAL.gunTealDark, 0.24);
  body.box(0, -0.068, 0.018, 0.04, 0.013, 0.048, PAL.gunBody, 0.24);
  body.box(0, -0.073, 0.02, 0.026, 0.006, 0.028, PAL.brass, 0.24, 0, 0, true);

  // Trigger guard & safety-orange trigger
  body.box(0, 0.004, -0.042, 0.014, 0.007, 0.056, PAL.gunTealDark);
  body.box(0, 0.024, -0.068, 0.014, 0.042, 0.008, PAL.gunTealDark);
  body.box(0, 0.024, -0.032, 0.011, 0.024, 0.01, PAL.gunOrange, -0.25);

  // Main two-tone receiver housing (paper-cream shell + teal lower frame)
  body.box(0, 0.048, -0.046, 0.046, 0.03, 0.17, PAL.gunTeal);
  body.box(0, 0.074, -0.06, 0.052, 0.042, 0.205, PAL.gunBody);
  // Subtle recessed lower bevel
  body.box(0, 0.057, -0.145, 0.044, 0.024, 0.075, PAL.gunShade);
  // Rear hammer / stock cap
  body.box(0, 0.072, 0.048, 0.046, 0.042, 0.022, PAL.gunTealDark);
  body.box(0, 0.088, 0.055, 0.022, 0.018, 0.016, PAL.gunOrange);

  // Side cooling vent louvers & brass HR badge plate on both sides
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      body.box(s * 0.027, 0.076, -0.095 - i * 0.014, 0.004, 0.018, 0.007, PAL.gunTealDark);
    }
    body.box(s * 0.027, 0.074, -0.028, 0.005, 0.02, 0.034, PAL.gunTealHi);
    body.box(s * 0.029, 0.074, -0.028, 0.003, 0.011, 0.02, PAL.brass, 0, 0, 0, true);
  }

  // Under-barrel 4-dart revolving amber foam drum
  body.box(0, 0.036, -0.118, 0.054, 0.046, 0.054, PAL.gunTealDark);
  const drumOffsets: readonly [number, number][] = [
    [-0.015, 0.012],
    [0.015, 0.012],
    [-0.015, -0.012],
    [0.015, -0.012],
  ];
  for (const [dx, dy] of drumOffsets) {
    body.box(dx, 0.036 + dy, -0.118, 0.018, 0.018, 0.058, PAL.gunYellow);
    body.box(dx, 0.036 + dy, -0.148, 0.013, 0.013, 0.008, PAL.gunOrange);
  }
  // Under-barrel tactical foam rail
  body.box(0, 0.042, -0.172, 0.03, 0.014, 0.052, PAL.gunTeal);

  // Extended barrel shroud + high-visibility safety-orange muzzle tip
  body.box(0, 0.076, -0.184, 0.04, 0.038, 0.054, PAL.gunTeal);
  body.box(0, 0.076, -0.222, 0.044, 0.042, 0.03, PAL.gunOrange);
  body.box(0, 0.076, -0.236, 0.034, 0.034, 0.01, PAL.gunOrangeHi);
  // Dark bore recess at tip
  body.box(0, 0.076, -0.24, 0.018, 0.018, 0.006, PAL.gunTealDark);

  body.finish(root);

  // Animated top priming slide (kicks back on fire)
  const slide = new T.Group();
  const sv = createVoxelBuilder(T);
  sv.box(0, 0.102, -0.068, 0.046, 0.018, 0.195, PAL.gunTeal);
  sv.box(0, 0.112, -0.068, 0.038, 0.006, 0.186, PAL.gunTealHi);
  // Rear cocking serrations
  for (let i = 0; i < 4; i++) {
    sv.box(0, 0.103, 0.004 - i * 0.011, 0.05, 0.014, 0.005, PAL.gunTealDark);
  }
  // Rear U-notch iron sight
  sv.box(-0.014, 0.119, 0.022, 0.008, 0.012, 0.008, PAL.gunBody);
  sv.box(0.014, 0.119, 0.022, 0.008, 0.012, 0.008, PAL.gunBody);
  // Front safety-orange post sight
  sv.box(0, 0.121, -0.156, 0.008, 0.015, 0.01, PAL.gunOrangeHi);
  // Top chamber ready indicator
  sv.box(0, 0.115, -0.072, 0.016, 0.005, 0.024, PAL.gunYellow);
  sv.finish(slide);
  root.add(slide);

  const muzzle = new T.Object3D();
  muzzle.position.set(0, 0.076, -0.248);
  root.add(muzzle);

  // Voxel muzzle flash burst (only needed on first-person viewmodel)
  const flash = new T.Group();
  flash.position.copy(muzzle.position);
  flash.visible = false;
  if (includeFlash) {
    const coreMat = new T.MeshBasicMaterial({ color: PAL.flashCore });
    const midMat = new T.MeshBasicMaterial({ color: PAL.flashMid });
    const outerMat = new T.MeshBasicMaterial({ color: PAL.flashOuter });
    const unit = new T.BoxGeometry(1, 1, 1);

    const addFlashBox = (
      mat: Three.MeshBasicMaterial,
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      d: number,
      rz = 0,
    ) => {
      const m = new T.Mesh(unit, mat);
      m.position.set(x, y, z);
      m.scale.set(w, h, d);
      m.rotation.z = rz;
      m.frustumCulled = false;
      flash.add(m);
    };
    // Crisp star-burst voxel flash
    addFlashBox(coreMat, 0, 0, -0.015, 0.026, 0.026, 0.036);
    addFlashBox(midMat, 0, 0, -0.035, 0.068, 0.016, 0.024);
    addFlashBox(midMat, 0, 0, -0.035, 0.016, 0.068, 0.024);
    addFlashBox(outerMat, 0, 0, -0.048, 0.056, 0.012, 0.018, Math.PI / 4);
    addFlashBox(outerMat, 0, 0, -0.048, 0.012, 0.056, 0.018, Math.PI / 4);
    addFlashBox(outerMat, 0, 0, -0.065, 0.016, 0.016, 0.044);
  }
  root.add(flash);

  return { root, slide, muzzle, flash };
}

// Builds a single flying voxel foam dart (aligned along -Z).
function buildFoamDart(T: Engine): Three.Group {
  const g = new T.Group();
  const v = createVoxelBuilder(T);
  // Orange foam body
  v.box(0, 0, 0.018, 0.018, 0.018, 0.072, PAL.dartBody);
  // Cream stripe band
  v.box(0, 0, 0.036, 0.02, 0.02, 0.012, PAL.dartBand);
  // Rubber dark-teal suction tip at front (-Z)
  v.box(0, 0, -0.026, 0.022, 0.022, 0.02, PAL.dartTip);
  v.box(0, 0, -0.039, 0.016, 0.016, 0.008, PAL.gunTealHi);
  // Stabilizer tail fins
  v.box(0, 0, 0.052, 0.03, 0.005, 0.014, PAL.gunYellow);
  v.box(0, 0, 0.052, 0.005, 0.03, 0.014, PAL.gunYellow);
  v.finish(g);
  return g;
}

// Places a matching HR foam dart gun on a display cradle on the armory pedestal
// next to the existing bat at (-6.3, 1.29, 0.2). Pedestal top is at y = 0.76.
export function mountPedestalGun(T: Engine, room: Three.Group) {
  const stand = new T.Group();
  stand.position.set(-6.28, 0.76, 0.72);
  room.add(stand);

  const sv = createVoxelBuilder(T);
  // Pedestal display plaque & cradle
  sv.box(0, 0.014, 0, 0.24, 0.028, 0.38, PAL.suitShade);
  sv.box(0, 0.03, 0, 0.21, 0.006, 0.35, PAL.brass, 0, 0, 0, true);
  // Two angled cradle risers supporting receiver and grip
  sv.box(0, 0.085, 0.09, 0.055, 0.11, 0.04, PAL.suit);
  sv.box(0, 0.11, -0.095, 0.055, 0.16, 0.04, PAL.suit);
  sv.box(0, 0.143, 0.09, 0.068, 0.014, 0.048, PAL.brassDark, 0, 0, 0, true);
  sv.box(0, 0.193, -0.095, 0.068, 0.014, 0.048, PAL.brassDark, 0, 0, 0, true);
  sv.finish(stand);

  const display = buildDartGun(T, false);
  display.root.scale.setScalar(1.48);
  display.root.position.set(0.01, 0.22, 0.11);
  // Angled slightly toward the studio floor so the profile is unmistakably readable
  display.root.rotation.set(0.14, 0.24, -0.08, "YXZ");
  stand.add(display.root);
}

function disposeGroup(root: Three.Object3D) {
  const mats = new Set<Three.Material>();
  root.traverse((node) => {
    if ("isInstancedMesh" in node && "dispose" in node && typeof node.dispose === "function") {
      node.dispose();
    }
    if ("isMesh" in node) {
      const mesh = node as Three.Mesh;
      mesh.geometry.dispose();
      if (Array.isArray(mesh.material)) {
        for (const m of mesh.material) mats.add(m);
      } else {
        mats.add(mesh.material);
      }
    }
  });
  for (const m of mats) m.dispose();
  root.removeFromParent();
}

export function hands(T: Engine, camera: Three.PerspectiveCamera, room: Three.Scene): HandsController {
  // 2. First-person viewmodel rig attached directly to the existing camera (no extra render loop)
  const rig = new T.Group();
  camera.add(rig);

  // Left hand (always visible: gloved hand + wristwatch + suit cuff)
  const leftPivot = new T.Group();
  rig.add(leftPivot);
  leftPivot.add(buildForearm(T, -1, true));
  leftPivot.add(buildOpenFingers(T, -1));

  // Right hand (always visible; finger pose switches between open, bat grip, and gun trigger grip)
  const rightPivot = new T.Group();
  rig.add(rightPivot);
  rightPivot.add(buildForearm(T, 1, false));

  const rightOpen = buildOpenFingers(T, 1);
  const rightBatGrip = buildGripFingers(T, false);
  const rightGunGrip = buildGripFingers(T, true);
  rightPivot.add(rightOpen, rightBatGrip, rightGunGrip);

  // Equipable HR foam bat mounted in right hand grip
  const batMount = new T.Group();
  batMount.position.set(-0.008, -0.006, -0.048);
  batMount.rotation.set(-0.42, 0.05, -0.22, "YXZ");
  batMount.scale.setScalar(0.68);
  batMount.add(buildFoamBat(T));
  rightPivot.add(batMount);

  // Equipable HR foam dart gun mounted in right hand grip
  const gunBuild = buildDartGun(T, true);
  const gunMount = new T.Group();
  gunMount.position.set(-0.004, 0.012, -0.042);
  gunMount.rotation.set(-0.04, 0.08, 0.04, "YXZ");
  gunMount.scale.setScalar(0.82);
  gunMount.add(gunBuild.root);
  rightPivot.add(gunMount);

  // Active foam darts in world space (added to room)
  const darts: Dart[] = [];
  const muzzleWorld = new T.Vector3();

  // Animation state
  let current: Gear = "hands";
  let equipAnim = 0; // 1 -> 0 quick dip & rise on gear change
  let actionAnim = 0; // 1 -> 0 swing (bat), recoil (gun), or gesture (hands)
  let flashTimer = 0;
  let bobPhase = 0;
  let bobAmp = 0;

  // Cached camera projection state for responsive framing (FOV, aspect, drawer setViewOffset)
  let lastFov = -1;
  let lastAspect = -1;
  let lastOffsetX = -1;
  let lastFullW = -1;
  let baseSpreadX = 0.155;
  let baseShiftX = 0;
  let baseY = -0.132;
  let baseZ = -0.34;
  let rigScale = 1;

  function syncGearVisibility() {
    rightOpen.visible = current === "hands";
    rightBatGrip.visible = current === "bat";
    rightGunGrip.visible = current === "gun";
    batMount.visible = current === "bat";
    gunMount.visible = current === "gun";
    if (current !== "gun") {
      gunBuild.flash.visible = false;
      flashTimer = 0;
    }
  }

  // Computes unobtrusive bottom framing (15-22% height, clearing center HUD and bottom-corner buttons)
  // across FOV 52..84, dynamic resize, and drawer camera.setViewOffset.
  function syncProjection(): boolean {
    const view = camera.view;
    const offsetX = view && view.enabled ? view.offsetX : 0;
    const fullW = view && view.enabled ? view.fullWidth : 0;
    const fov = camera.fov;
    const aspect = camera.aspect || 1.9;
    if (fov === lastFov && aspect === lastAspect && offsetX === lastOffsetX && fullW === lastFullW) {
      return false;
    }
    lastFov = fov;
    lastAspect = aspect;
    lastOffsetX = offsetX;
    lastFullW = fullW;

    const zRef = 0.34;
    const tanHalfFov = Math.tan((fov * Math.PI) / 360);
    const halfH = zRef * tanHalfFov;
    const halfW = halfH * aspect;

    // Normalize scale relative to the nominal 52deg FOV so screen-space size stays steady.
    const nominalHalfH = zRef * Math.tan((52 * Math.PI) / 360);
    rigScale = Math.max(0.76, Math.min(1.22, halfH / nominalHalfH));

    // When the right-hand inspection drawer is open, camera.setViewOffset shifts the frustum
    // center right by offsetX pixels (shifting world NDC left by 2 * offsetX / fullW).
    // Pull the rig slightly left and narrow spread so the right hand stays clear of the drawer.
    const drawerRatio = fullW > 0 ? Math.max(0, Math.min(0.45, offsetX / fullW)) : 0;
    const visibleAspect = Math.max(0.85, aspect * (1 - drawerRatio * 1.15));
    const spreadFrac = Math.max(0.36, Math.min(0.48, 0.46 * (visibleAspect / 1.9)));

    baseZ = -zRef;
    baseY = -halfH * 0.9;
    baseSpreadX = Math.max(0.115 * rigScale, Math.min(halfW * 0.56, halfW * spreadFrac));
    baseShiftX = -halfW * drawerRatio * 0.28;

    rig.scale.setScalar(rigScale);
    return true;
  }

  function applyPose() {
    // Smooth figure-8 walking bob (decays cleanly to 0 when stopped)
    const bobX = Math.sin(bobPhase) * 0.0085 * bobAmp;
    const bobY = Math.abs(Math.cos(bobPhase)) * 0.0095 * bobAmp;
    const bobRoll = Math.sin(bobPhase) * 0.028 * bobAmp;

    // Equip dip curve (quick drop and crisp rise)
    const equipDrop = Math.sin(equipAnim * Math.PI) * 0.095;
    const equipPitch = -Math.sin(equipAnim * Math.PI) * 0.45;

    // Unscale world offsets by rigScale since rig itself carries rigScale
    const invS = 1 / rigScale;
    const spread = baseSpreadX * invS;
    const shift = baseShiftX * invS;
    const yBase = baseY * invS;
    const zBase = baseZ * invS;

    // --- Left hand pose (always visible, subtle counter-balance during actions) ---
    let lx = -spread + shift - bobX * 0.9;
    let ly = yBase - bobY * 0.85;
    let lz = zBase + 0.015;
    let lrx = 0.13 + bobY * 1.6;
    let lry = -0.32;
    let lrz = -0.16 + bobRoll;

    if (current === "bat" && actionAnim > 0) {
      const f = Math.sin(actionAnim * Math.PI);
      lx -= f * 0.022;
      ly -= f * 0.015;
      lrz -= f * 0.14;
    } else if (current === "gun" && actionAnim > 0) {
      const f = Math.sin(actionAnim * Math.PI);
      ly -= f * 0.008;
      lrx += f * 0.06;
    } else if (current === "hands" && actionAnim > 0) {
      const f = Math.sin(actionAnim * Math.PI);
      ly += f * 0.014;
      lz -= f * 0.018;
      lrx += f * 0.14;
    }

    leftPivot.position.set(lx, ly, lz);
    leftPivot.rotation.set(lrx, lry, lrz, "YXZ");

    // --- Right hand pose (depends on equipped gear + active animation) ---
    let rx = spread + shift + bobX;
    let ry = yBase - bobY - equipDrop;
    let rz = zBase;
    let rrx = 0.13 + bobY * 1.6 + equipPitch;
    let rry = 0.32;
    let rrz = 0.16 - bobRoll;

    if (current === "bat") {
      // Ready stance: bat tilted diagonally up-inward, clearly readable yet unobtrusive
      rx += 0.024;
      ry -= 0.012;
      rz -= 0.01;
      rrx = 0.12 + bobY * 1.4 + equipPitch;
      rry = 0.18;
      rrz = 0.12 - bobRoll;

      if (actionAnim > 0) {
        // Two-phase swing: brief wind-up (1.0 -> 0.78), fast diagonal bonk arc (0.78 -> 0.35), smooth return
        const p = 1 - actionAnim;
        let wind = 0;
        let strike = 0;
        if (p < 0.22) {
          wind = Math.sin((p / 0.22) * (Math.PI / 2));
        } else if (p < 0.62) {
          const t = (p - 0.22) / 0.4;
          wind = 1 - t;
          strike = Math.sin(t * Math.PI);
        } else {
          const t = (p - 0.62) / 0.38;
          strike = Math.sin((1 - t) * (Math.PI / 2)) * 0.18;
        }
        rx += wind * 0.045 - strike * 0.14;
        ry += wind * 0.038 - strike * 0.022;
        rz += wind * 0.02 - strike * 0.055;
        rrx += wind * 0.35 - strike * 1.15;
        rry -= wind * 0.22 - strike * 0.62;
        rrz -= wind * 0.32 - strike * 0.95;
      }
    } else if (current === "gun") {
      // Ready stance: HR foam dart gun tucked neatly at lower-right, barrel aimed downrange
      rx += 0.014;
      ry += 0.008;
      rz -= 0.015;
      rrx = 0.06 + bobY * 1.2 + equipPitch;
      rry = 0.1;
      rrz = 0.04 - bobRoll;

      if (actionAnim > 0) {
        // Snappy recoil kick back + muzzle climb + damped recovery
        const kick = Math.pow(actionAnim, 1.5);
        const settle = Math.sin(actionAnim * Math.PI);
        rz += kick * 0.044;
        ry += kick * 0.016 - settle * 0.006;
        rrx += kick * 0.34;
        rrz -= kick * 0.09;
        // Priming slide cycles backward and snaps forward
        gunBuild.slide.position.z = kick * 0.042;
      } else {
        gunBuild.slide.position.z = 0;
      }
    } else {
      // A straight punch: out fast, back slowly.
      if (actionAnim > 0) {
        const p = 1 - actionAnim;
        const f = p < 0.3 ? Math.sin((p / 0.3) * (Math.PI / 2)) : Math.cos(((p - 0.3) / 0.7) * (Math.PI / 2));
        rx -= f * 0.15;
        ry += f * 0.075;
        rz -= f * 0.2;
        rrx -= f * 0.42;
        rrz += f * 0.5;
      }
      gunBuild.slide.position.z = 0;
    }

    rightPivot.position.set(rx, ry, rz);
    rightPivot.rotation.set(rrx, rry, rrz, "YXZ");
  }

  function spawnDart(target: Three.Vector3, hit?: () => void) {
    // Ensure matrices reflect the current camera + right-hand muzzle position
    camera.updateMatrixWorld(true);
    gunBuild.muzzle.getWorldPosition(muzzleWorld);
    const group = buildFoamDart(T);
    const distance = muzzleWorld.distanceTo(target);
    group.scale.setScalar(1.6);
    // Darts already on a wall must not catch the next shot.
    group.traverse((node) => (node.raycast = () => {}));
    group.position.copy(muzzleWorld);
    group.lookAt(target);
    // lookAt aligns +Z with target; rotate PI around Y so our -Z dart tip leads
    group.rotateY(Math.PI);
    room.add(group);
    if (darts.length >= 24) disposeGroup(darts.shift()!.group);
    darts.push({
      group,
      from: muzzleWorld.clone(),
      to: target.clone(),
      vel: new T.Vector3(),
      age: 0,
      duration: Math.max(0.12, distance / 20),
      // Grow with range so a shot across the office is still readable.
      size: Math.min(6, 1.8 + distance * 0.42),
      state: "flying",
      expires: performance.now() + 30000,
      hit,
    });
  }

  // Returns whether a dart still needs animation frames. Resting darts cost none.
  function updateDarts(dt: number) {
    const now = performance.now();
    let airborne = false;
    for (let i = darts.length - 1; i >= 0; i--) {
      const d = darts[i];
      if (d.state === "resting") {
        if (now > d.expires) {
          disposeGroup(d.group);
          darts.splice(i, 1);
        }
        continue;
      }
      airborne = true;
      if (d.state === "flying") {
        d.age += dt;
        const f = Math.min(1, d.age / d.duration);
        d.group.position.lerpVectors(d.from, d.to, f);
        d.group.scale.setScalar(1.6 + (d.size - 1.6) * f);
        if (f < 1) continue;
        // The tail sags, showing the orange body instead of only its end.
        if (!d.hit) d.group.rotateX(0.75);
        // Suction tips stick to surfaces and bounce off people onto their desk.
        d.state = d.hit ? "falling" : "resting";
        d.vel.set((Math.random() - 0.5) * 0.5, 1.6, 0.95);
        d.hit?.();
        continue;
      }
      d.vel.y -= 9.8 * dt;
      d.group.position.addScaledVector(d.vel, dt);
      d.group.rotateX(dt * 9);
      if (d.group.position.y > 0.86) continue;
      d.group.position.y = 0.86;
      d.group.rotation.set(0, d.vel.x * 5, 0);
      d.state = "resting";
    }
    return airborne;
  }

  // Initialize visibility, framing, and resting pose immediately
  syncGearVisibility();
  syncProjection();
  applyPose();

  return {
    equip(gear: Gear) {
      if (gear === current) return;
      current = gear;
      equipAnim = 1;
      actionAnim = 0;
      syncGearVisibility();
      syncProjection();
      applyPose();
    },

    fire(target, hit) {
      actionAnim = 1;
      if (current === "gun" && target) {
        flashTimer = 0.065;
        gunBuild.flash.visible = true;
        gunBuild.flash.rotation.z = Math.random() * Math.PI * 2;
        gunBuild.flash.scale.setScalar(0.92 + Math.random() * 0.24);
        spawnDart(target, hit);
      }
      syncProjection();
      applyPose();
    },

    tick(dt: number, moving: boolean): boolean {
      const step = Math.max(0, Math.min(0.05, dt));
      const projChanged = syncProjection();

      const hasWork =
        moving || bobAmp > 0.001 || equipAnim > 0 || actionAnim > 0 || flashTimer > 0 || darts.length > 0;

      if (!hasWork) {
        if (projChanged) applyPose();
        return false;
      }

      // Walking bob phase & smooth amplitude ramp
      if (moving) {
        bobAmp = Math.min(1, bobAmp + step * 7.5);
        bobPhase = (bobPhase + step * 8.6) % (Math.PI * 2);
      } else {
        bobAmp = Math.max(0, bobAmp - step * 8.5);
        if (bobAmp < 0.002) {
          bobAmp = 0;
          bobPhase = 0;
        }
      }

      // Equip dip transition
      if (equipAnim > 0) {
        equipAnim = Math.max(0, equipAnim - step * 4.4);
      }

      // Primary action (bat swing / gun recoil / unarmed gesture)
      if (actionAnim > 0) {
        const rate = current === "gun" ? 4.8 : current === "bat" ? 3.2 : 4.2;
        actionAnim = Math.max(0, actionAnim - step * rate);
      }

      // Muzzle flash decay
      if (flashTimer > 0) {
        flashTimer = Math.max(0, flashTimer - step);
        if (flashTimer === 0) {
          gunBuild.flash.visible = false;
        } else {
          const s = 0.65 + (flashTimer / 0.065) * 0.55;
          gunBuild.flash.scale.setScalar(s);
        }
      }

      const airborne = updateDarts(step);

      applyPose();

      return moving || bobAmp > 0 || equipAnim > 0 || actionAnim > 0 || flashTimer > 0 || airborne;
    },
  };
}
