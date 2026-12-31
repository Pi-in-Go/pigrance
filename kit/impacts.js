// Blood, goo, sparks, dust and confetti: a pooled particle simulation plus the stains it leaves.
// The simulation knows nothing about drawing. Use draw2d for a canvas or meshes for three.js.
//   const fx = createImpacts({ floor: 0 });             // y is up; for a y-down canvas use { gravity: 900, floor: 500 }
//   fx.burst("blood", { x, y, z }, { count: 40, toward: { x: 1, y: 0.4, z: 0 }, speed: 6 });
//   fx.update(dt);                                      // seconds, once a frame
const kinds = {
  blood: {
    colors: ["#a50f18", "#7d0a12", "#c81e25"],
    size: 0.09,
    life: 2.4,
    drag: 0.4,
    stains: 1,
    spread: 0.55,
  },
  goo: {
    colors: ["#58c23a", "#3f9a2a", "#8be05c"],
    size: 0.13,
    life: 2.8,
    drag: 0.6,
    stains: 1,
    spread: 0.6,
  },
  sparks: {
    colors: ["#fff3b0", "#ffc24a", "#ff7a1a"],
    size: 0.05,
    life: 0.6,
    drag: 0.2,
    stains: 0,
    spread: 0.9,
  },
  dust: { colors: ["#cfc6b2", "#a89f8c"], size: 0.2, life: 1.1, drag: 4, stains: 0, spread: 1, weight: 0.05 },
  confetti: {
    colors: ["#ff5d73", "#ffd166", "#4cc9f0", "#80ed99"],
    size: 0.1,
    life: 3,
    drag: 2.2,
    stains: 0,
    spread: 0.9,
    weight: 0.3,
  },
};

export function createImpacts({
  gravity = -18,
  floor = 0,
  max = 600,
  maxStains = 160,
  scale = 1,
  random = Math.random,
} = {}) {
  const particles = [],
    stains = [];
  const down = Math.sign(gravity) || -1;
  const landed = (p) => (down < 0 ? p.y <= floor : p.y >= floor);
  return {
    particles,
    stains,
    burst(kind, at, { count = 24, toward = { x: 0, y: -down, z: 0 }, speed = 5 } = {}) {
      const k = kinds[kind];
      if (!k) throw new Error(`Unknown effect ${kind}. Use ${Object.keys(kinds).join(", ")}.`);
      const length = Math.hypot(toward.x, toward.y, toward.z ?? 0) || 1;
      const jitter = () => (random() * 2 - 1) * k.spread;
      for (let i = 0; i < count; i++) {
        if (particles.length >= max) particles.shift();
        const v = speed * scale * (0.35 + random() * 0.9);
        particles.push({
          kind,
          x: at.x,
          y: at.y,
          z: at.z ?? 0,
          vx: (toward.x / length + jitter()) * v,
          vy: (toward.y / length + jitter()) * v,
          vz: ((toward.z ?? 0) / length + jitter()) * v,
          size: k.size * scale * (0.5 + random()),
          color: k.colors[Math.floor(random() * k.colors.length)],
          age: 0,
          life: k.life * (0.6 + random() * 0.4),
        });
      }
    },
    update(dt) {
      const step = Math.min(dt, 0.05);
      let kept = 0;
      for (const p of particles) {
        const k = kinds[p.kind];
        const drag = Math.exp(-k.drag * step);
        p.vx *= drag;
        p.vz *= drag;
        p.vy = p.vy * drag + gravity * (k.weight ?? 1) * step;
        p.x += p.vx * step;
        p.y += p.vy * step;
        p.z += p.vz * step;
        p.age += step;
        if (landed(p)) {
          if (k.stains) {
            if (stains.length >= maxStains) stains.shift();
            stains.push({
              x: p.x,
              y: floor,
              z: p.z,
              size: p.size * (1.6 + random() * 2.4),
              color: p.color,
              turn: random() * 6.283,
            });
          }
          continue;
        }
        if (p.age < p.life) particles[kept++] = p;
      }
      particles.length = kept;
    },
    clear() {
      particles.length = stains.length = 0;
    },
  };
}

// Draw stains before your characters and particles after them.
export function draw2d(ctx, fx, layer = "both") {
  if (layer !== "particles")
    for (const s of fx.stains) {
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.ellipse(s.x, s.y, s.size * 1.7, s.size * 0.55, 0, 0, 6.283);
      ctx.fill();
    }
  if (layer !== "stains")
    for (const p of fx.particles) {
      ctx.globalAlpha = Math.min(1, (p.life - p.age) * 3);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      // Fast drops stretch along their path.
      const speed = Math.hypot(p.vx, p.vy);
      ctx.ellipse(
        p.x,
        p.y,
        p.size * (1 + Math.min(2, (speed * 0.02) / p.size)),
        p.size,
        Math.atan2(p.vy, p.vx),
        0,
        6.283,
      );
      ctx.fill();
    }
  ctx.globalAlpha = 1;
}

// One draw call for all particles and one for all stains. Call sync() after fx.update().
export function meshes(THREE, fx, { max = 600, maxStains = 160 } = {}) {
  const group = new THREE.Group();
  const drops = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1, 0),
    new THREE.MeshStandardMaterial({ roughness: 0.35 }),
    max,
  );
  const marks = new THREE.InstancedMesh(
    new THREE.CircleGeometry(1, 9).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ roughness: 0.3, polygonOffset: true, polygonOffsetFactor: -2 }),
    maxStains,
  );
  const node = new THREE.Object3D(),
    color = new THREE.Color();
  for (const mesh of [drops, marks]) {
    mesh.frustumCulled = false;
    mesh.count = 0;
    group.add(mesh);
  }
  function place(mesh, items, pose) {
    mesh.count = Math.min(items.length, mesh.instanceMatrix.count);
    for (let i = 0; i < mesh.count; i++) {
      pose(items[i], i);
      node.updateMatrix();
      mesh.setMatrixAt(i, node.matrix);
      mesh.setColorAt(i, color.set(items[i].color));
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }
  return {
    group,
    sync() {
      place(drops, fx.particles, (p) => {
        node.position.set(p.x, p.y, p.z);
        node.rotation.set(0, 0, 0);
        node.scale.setScalar(p.size * Math.min(1, (p.life - p.age) * 3));
      });
      place(marks, fx.stains, (s, i) => {
        node.position.set(s.x, s.y + 0.004 + i * 0.00002, s.z);
        node.rotation.set(0, s.turn, 0);
        node.scale.set(s.size, 1, s.size * 0.7);
      });
    },
  };
}
