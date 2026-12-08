import * as T from "three";
import { Reflector } from "three/addons/objects/Reflector.js";

const texLoader = new T.TextureLoader();
export function texture(name, repeat = 1) {
  const t = texLoader.load("./assets/" + name + ".webp");
  t.colorSpace = T.SRGBColorSpace;
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 4;
  return t;
}
export function canvasTex(w, h, draw) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  return t;
}
export const standard = (color, extra = {}) =>
  new T.MeshStandardMaterial({
    color,
    roughness: 0.57,
    metalness: 0.24,
    ...extra,
  });
export const glowTexture = () =>
  canvasTex(128, 128, (c) => {
    let g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "#ffffff");
    g.addColorStop(0.08, "#fff9");
    g.addColorStop(0.24, "#fff3");
    g.addColorStop(0.55, "#fff1");
    g.addColorStop(1, "#fff0");
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  });
const up = new T.Vector3(0, 1, 0);
export const sectors = [
  { x: 0, z: -29, name: "潜入港区仓库" },
  { x: 9, z: -70, name: "接入仓库终端" },
  { x: -4, z: -120, name: "抵达码头撤离点" },
];
export function createWorld(scene, quality) {
  const solid = [],
    lamps = [],
    bins = new Map();
  const unit = new T.BoxGeometry(1, 1, 1),
    round = new T.CylinderGeometry(1, 1, 1, 12),
    plane = new T.PlaneGeometry(1, 1);
  const coord = (g, m, x, y, z, sx, sy, sz, rot = null) => {
    let key =
      g.uuid +
      "_" +
      (Array.isArray(m) ? m.map((a) => a.uuid).join("") : m.uuid);
    if (!bins.has(key)) bins.set(key, { g, m, list: [] });
    const qt = rot?.isQuaternion
      ? rot
      : new T.Quaternion().setFromEuler(new T.Euler(...(rot ?? [0, 0, 0])));
    bins
      .get(key)
      .list.push(
        new T.Matrix4().compose(
          new T.Vector3(x, y, z),
          qt,
          new T.Vector3(sx, sy, sz),
        ),
      );
  };
  const box = (x, y, z, w, h, d, m, block = false, rot) => {
    coord(unit, m, x, y, z, w, h, d, rot);
    if (block)
      solid.push({
        x,
        z,
        w: w / 2,
        d: d / 2,
        top: y + h / 2,
        bottom: y - h / 2,
      });
  };
  const pole = (x, y, z, r, h, m) => coord(round, m, x, y, z, r, h, r);
  const beam = (a, b, r, m) => {
    let d = new T.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    let q = new T.Quaternion().setFromUnitVectors(up, d.clone().normalize());
    coord(
      unit,
      m,
      (a[0] + b[0]) / 2,
      (a[1] + b[1]) / 2,
      (a[2] + b[2]) / 2,
      r,
      d.length(),
      r,
      q,
    );
  };
  const iron = standard(0x313d40),
    edges = standard(0x646c65),
    dark = standard(0x202b2b),
    hazard = standard(0xb5a44c),
    rust = standard(0x725040),
    red = standard(0x8d3f36);
  const siding = standard(0xa4b4bb, { map: texture("siding", 3) }),
    wood = standard(0xbcae91, { map: texture("crate"), roughness: 0.9 }),
    freight = standard(0xd2c5b1, {
      map: texture("freight"),
      roughness: 0.84,
      metalness: 0.09,
    }),
    concrete = standard(0x8d9291, {
      map: texture("pavement", 2),
      roughness: 0.92,
    });
  const mats = Array.from({ length: 4 }, (_, i) => {
    const side = standard(0xffffff, {
        map: texture("cargo" + i + "s"),
        metalness: 0.35,
        roughness: 0.47,
      }),
      door = standard(0xffffff, {
        map: texture("cargo" + i + "d"),
        metalness: 0.33,
      });
    return [side, side, iron, iron, door, door];
  });
  function container(x, z, i, level = 0, across = false) {
    box(
      x,
      1.55 + level * 3.1,
      z,
      3.05,
      3.1,
      11.8,
      mats[i % 4],
      false,
      across ? [0, Math.PI / 2, 0] : undefined,
    );
    if (level === 0)
      solid.push({
        x,
        z,
        w: across ? 5.9 : 1.525,
        d: across ? 1.525 : 5.9,
        top: 3.1,
        bottom: 0,
      });
  }
  function crate(x, z, size = 1.9, level = 0) {
    let h = size * 0.81,
      y = h / 2 + 0.13 + level * h;
    box(x, y, z, size, h, size, freight, true);
    for (let side of [-1, 1]) {
      for (const dz of [-0.46, 0.46])
        box(x + size * side * 0.47, y, z + dz * size, 0.11, h, 0.12, edges);
      box(x, y + h * 0.43 * side, z, size + 0.05, 0.12, size + 0.05, wood);
      box(
        x + size * 0.31 * side,
        y - 0.05,
        z,
        0.07,
        h + 0.08,
        size + 0.06,
        dark,
      );
      box(x + size * 0.34 * side, y - h / 2 - 0.07, z, 0.19, 0.14, size, wood);
    }
  }
  function drum(x, z) {
    pole(x, 0.64, z, 0.43, 1.28, red);
    for (const y of [0.08, 0.38, 0.94, 1.26]) pole(x, y, z, 0.45, 0.042, dark);
    solid.push({ x, z, w: 0.43, d: 0.43, top: 1.28, bottom: 0 });
  }
  const glow = glowTexture(),
    bulbs = new Map();
  const lit = (color) =>
    new T.MeshBasicMaterial({
      color: new T.Color(color).multiplyScalar(3),
      toneMapped: false,
    });
  const warm = lit(0xffa73d),
    cool = lit(0xd5f5ff),
    green = lit(0xbaf572);
  function halo(x, y, z, color, size, opacity = 0.7) {
    if (!bulbs.has(color + ":" + opacity))
      bulbs.set(
        color + ":" + opacity,
        new T.SpriteMaterial({
          map: glow,
          color,
          blending: T.AdditiveBlending,
          transparent: true,
          opacity,
          depthWrite: false,
        }),
      );
    let s = new T.Sprite(bulbs.get(color + ":" + opacity));
    s.position.set(x, y, z);
    s.scale.setScalar(size);
    scene.add(s);
    return s;
  }
  function sign(text, sub, x, y, z, w, h, bg = "#253032", fg = "#e0dfc9") {
    const t = canvasTex(512, 160, (c) => {
      c.fillStyle = bg;
      c.fillRect(0, 0, 512, 160);
      c.strokeStyle = fg;
      c.lineWidth = 3;
      c.strokeRect(8, 8, 496, 144);
      c.fillStyle = fg;
      c.font = "bold 72px sans-serif";
      c.fillText(text, 20, 87, 473);
      c.font = "24px monospace";
      c.fillText(sub, 23, 126, 462);
    });
    coord(
      plane,
      new T.MeshBasicMaterial({ map: t, color: 0xbac3bc }),
      x,
      y,
      z,
      w,
      h,
      1,
    );
  }
  function tower(x, z, h = 13) {
    box(x, 0.4, z, 1.1, 0.8, 1.1, concrete, true);
    pole(x, h / 2, z, 0.13, h, edges);
    box(x, h, z, 2.1, 0.15, 0.17, dark);
    for (let a of [-0.67, 0.67]) {
      box(x + a, h - 0.12, z, 0.77, 0.46, 0.48, dark);
      box(x + a, h - 0.19, z + 0.23, 0.66, 0.32, 0.05, warm);
      halo(x + a, h - 0.2, z + 0.3, 0xff8121, 7.3, 0.99);
    }
    lamps.push({ x, y: h - 0.5, z, color: 0xff872a, power: 480, dist: 38 });
  }
  for (let side of [-1, 1])
    for (let j = 0; j < 8; j++) {
      let z = 53 - j * 12.05,
        x = side * (11.7 + ((j * 5 + (side + 1)) % 3) * 1.7);
      container(x, z, (j + (side === -1 ? 0 : 1)) % 4);
      if (j % 4 !== 2)
        container(x + 0.06, z, j % 3 === 0 ? 2 : side === -1 ? 0 : 1, 1);
      if (j % 4 === 1) container(x, z - 0.1, 1, 2);
      container(side * 21, z + 2, (j + 2) % 4);
      if (j % 2) container(side * 21, z + 2, 2, 1);
    }
  container(-6, 9, 0);
  container(6.5, -13, 1);
  container(-10, -21, 2, 0, true);
  [
    [5, 24, 1.9],
    [6.8, 24, 1.6],
    [-4, 19, 1.5],
    [-4, -8, 1.8],
    [4, -23, 1.65],
    [-7, 33, 1.8],
    [11, -4, 2],
  ].forEach((a) => crate(...a));
  crate(5, 24, 1.5, 1);
  drum(-5.7, 19);
  drum(4, -24.8);
  drum(5.2, -24.8);
  [
    [-9, 29, 14],
    [8.8, 3, 11],
    [-8, -6, 12],
    [-13, -20, 12],
    [15, -31, 14],
    [-21, 53, 17],
    [22, -104, 15],
    [-11, -113, 12],
  ].forEach((a) => tower(...a));
  // Lattice cranes with suspended spreaders, ladders and trolley cabs.
  function crane(x, z, h, dir) {
    let span = 16,
      depth = 9;
    for (let d of [-1, 1]) {
      for (let a of [-1, 1]) {
        beam(
          [x + a * span * 0.55, 0, z + (d * depth) / 2],
          [x + a * span * 0.39, h, z + (d * depth) / 2],
          0.85,
          iron,
        );
        box(
          x + a * span * 0.55,
          0.85,
          z + (d * depth) / 2,
          1.8,
          1.7,
          2.3,
          rust,
        );
      }
      beam(
        [x - 6, h, z + (d * depth) / 2],
        [x + dir * 29, h + 2, z + (d * depth) / 2],
        0.7,
        iron,
      );
      beam(
        [x - 6, h + 2, z + (d * depth) / 2],
        [x + dir * 29, h + 4, z + (d * depth) / 2],
        0.3,
        edges,
      );
      for (let j = 0; j < 10; j++) {
        let t = j / 10,
          t2 = (j + 1) / 10,
          xa = x - 6 + (dir * 29 + 6) * t,
          xb = x - 6 + (dir * 29 + 6) * t2;
        beam(
          [xa, h + 2 * t + (j % 2 ? 2 : 0), z + (d * depth) / 2],
          [xb, h + 2 * t2 + (j % 2 ? 0 : 2), z + (d * depth) / 2],
          0.16,
          edges,
        );
      }
      beam(
        [x - 6, 3, z + (d * depth) / 2],
        [x + 5, h * 0.64, z + (d * depth) / 2],
        0.35,
        iron,
      );
      beam(
        [x + 6, 3, z + (d * depth) / 2],
        [x - 5, h * 0.64, z + (d * depth) / 2],
        0.35,
        iron,
      );
    }
    box(x, h + 1, z, 12, 1.6, depth + 1, iron);
    box(x + 2, h + 2.6, z, 3.2, 3.1, 4, edges);
    box(x, h + 6, z, 0.5, 7, 0.5, iron);
    for (let a of [-1, 1])
      beam([x, h + 9, z], [x + a * 13, h + 1, z], 0.1, edges);
    let tx = x + dir * 17;
    box(tx, h + 1.7, z, 3, 1.4, depth + 1, iron);
    for (let a of [-1, 1]) {
      beam([tx, h + 1, z + a * 2.8], [tx, h - 7, z + a * 2.8], 0.035, dark);
    }
    box(tx, h - 7, z, 2, 0.4, 6, rust);
    halo(x, h + 9, z, 0xff4e32, 1.6);
    box(x, h + 9, z, 0.15, 0.2, 0.15, lit(0xff2211));
  }
  crane(-34, 4, 23, 1);
  crane(44, -50, 26, -1);
  crane(-52, -77, 27, 1);
  crane(42, 57, 21, -1);
  // Warehouse shell, double-height door and exposed roof trusses.
  const front = -29,
    back = -85,
    mid = -57;
  for (let side of [-1, 1]) {
    box(side * 16.5, 4.6, mid, 0.4, 9.2, 56, siding, true);
    box(side * 11.35, 4.55, front, 10.65, 9.1, 0.5, siding, true);
    box(side * 11.35, 4.55, back, 10.65, 9.1, 0.5, siding, true);
    box(side * 6.15, 3.4, front + 0.2, 0.36, 6.8, 0.5, hazard, true);
    for (let j = 0; j < 9; j++) {
      box(
        side * 6.15,
        0.35 + j * 0.72,
        front + 0.47,
        0.37,
        0.32,
        0.025,
        dark,
        false,
        [0, 0, -0.22],
      );
    }
    beam([side * 16.8, 9.3, mid], [0, 12.1, mid], 0.24, iron);
    box(side * 8.4, 10.5, mid, 17.1, 0.24, 56, siding, false, [
      0,
      0,
      -side * 0.165,
    ]);
  }
  for (let z of [front, back]) {
    box(0, 7.95, z, 12.2, 2.5, 0.46, siding, true);
    box(0, 9.8, z, 24, 1.4, 0.35, siding);
    box(0, 10.7, z, 12, 0.7, 0.35, siding);
  }
  sign(
    "WAREHOUSE 07",
    "NORTH HARBOR  /  RESTRICTED",
    0,
    7.96,
    front + 0.25,
    8.4,
    2,
  );
  sign("07", "CARGO ACCESS", -10, 3.2, front + 0.26, 2, 1.1);
  const volume = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.FrontSide,
    blending: T.AdditiveBlending,
    vertexShader: `varying float h;varying vec3 normalW;varying vec3 worldP;void main(){h=uv.y;worldP=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz;normalW=normalize(mat3(modelMatrix*instanceMatrix)*normal);gl_Position=projectionMatrix*viewMatrix*vec4(worldP,1.);}`,
    fragmentShader: `varying float h;varying vec3 normalW;varying vec3 worldP;void main(){float feather=abs(dot(normalize(normalW),normalize(cameraPosition-worldP)));gl_FragColor=vec4(.56,.72,.81,.19*feather*pow(h,1.3)*smoothstep(0.,.28,h));}`,
  });
  const cone = new T.CylinderGeometry(0.45, 2.05, 7.9, 24, 1, true);
  for (let z = front - 2; z > back; z -= 8) {
    for (let s of [-1, 1]) {
      box(s * 15.9, 4.6, z, 0.4, 9.2, 0.5, iron, true);
      beam([s * 16.1, 9.1, z], [0, 11.8, z], 0.28, edges);
      beam([s * 16.1, 8.8, z], [0, 8.8, z], 0.18, iron);
      for (let j = 0; j < 4; j++)
        beam(
          [s * j * 4, 8.8, z],
          [s * (j + 1) * 4, 11.8 - (j + 1) * 0.67, z],
          0.14,
          edges,
        );
      box(s * 8, 8.67, z, 0.98, 0.25, 2.0, dark);
      box(s * 8, 8.51, z, 0.86, 0.07, 1.85, cool);
      halo(s * 8, 8.45, z, 0xb3dfff, 3.6, 0.62);
      coord(cone, volume, s * 8, 4.54, z, 1, 1, 1);
    }
    lamps.push({ x: 0, y: 7.5, z, color: 0xc4e7ff, power: 430, dist: 32 });
  }
  for (let s of [-1, 1])
    for (let j = 0; j < 4; j++) {
      let z = -36 - j * 10;
      for (let a of [-1, 1])
        for (let b of [-1, 1])
          box(s * 12 + a * 1.6, 3, z + b * 3.5, 0.14, 6, 0.14, iron, true);
      for (let h of [0.13, 2.8, 5.4]) {
        box(s * 12, h, z, 3.4, 0.2, 7.4, rust);
        for (let a of [-1, 1])
          box(s * 12 + a * 0.75, h + 0.9, z + 1.1, 1.35, 1.55, 2.9, freight);
      }
      solid.push({ x: s * 12, z, w: 1.77, d: 3.75, top: 6, bottom: 0 });
    }
  [
    [-3, -40, 2.3],
    [-1, -40, 1.6],
    [5, -46, 2.2],
    [3, -48, 1.7],
    [-5, -56, 2.4],
    [-3, -56, 2],
    [-4, -65, 2],
    [4, -65, 2.1],
    [2, -77, 2.4],
  ].forEach((a) => crate(...a));
  crate(-3, -40, 1.8, 1);
  crate(-5, -56, 1.8, 1);
  drum(2, -47);
  box(9, 0.68, -70, 1.7, 1.36, 0.92, dark, true);
  box(9, 1.6, -70, 1.36, 0.8, 0.21, edges);
  box(9, 1.6, -69.88, 1.22, 0.66, 0.04, lit(0x799c88));
  sign(
    "LINK",
    "MANIFEST  /  UPLINK",
    9,
    1.6,
    -69.85,
    1.16,
    0.56,
    "#17382b",
    "#b8efab",
  );
  halo(9, 1.8, -69.6, 0x92faab, 2, 0.4);
  for (let s of [-1, 1])
    for (let j = 0; j < 4; j++) {
      container(s * (15 + (j % 2) * 3), -92 - j * 12, (j + 2) % 4);
      if (j % 2 === 0) container(s * (15 + (j % 2) * 3), -92 - j * 12, 1, 1);
    }
  [
    [-4, -93, 2.3],
    [4, -100, 2],
    [6, -100, 1.6],
    [-7, -109, 1.85],
  ].forEach((a) => crate(...a));
  container(8, -112, 0);
  for (let a of [-1, 1])
    for (let b of [-1, 1]) {
      let x = -4 + a * 3,
        z = -120 + b * 3;
      box(x, 0.16, z, 0.32, 0.32, 0.32, green);
      halo(x, 0.3, z, 0xc4ff7d, 2.4, 0.75);
    }
  sign(
    "EXFIL",
    "NORTH PIER  /  03",
    -4,
    1.65,
    -123.6,
    3,
    0.9,
    "#304d2d",
    "#deedbe",
  );
  box(-4, 0.72, -123.75, 0.13, 1.44, 0.14, edges);
  // Painted lane lines, drain grates and safety stripes.
  const paint = standard(0x988853, {
      transparent: true,
      opacity: 0.64,
      roughness: 0.9,
    }),
    white = standard(0x9caa9f, { transparent: true, opacity: 0.5 });
  for (let z = 49; z > -125; z -= 7) {
    for (let s of [-1, 1]) box(s * 8, 0.013, z, 0.11, 0.012, 4.8, paint);
    if (z < front && z > back) box(0, 0.021, z, 0.17, 0.01, 2.4, white);
  }
  for (let z of [34, 0, -27, -87, -117]) {
    for (let j = 0; j < 16; j++)
      box(-5 + j * 0.7, 0.018, z, 0.3, 0.012, 1.1, paint, false, [0, -0.44, 0]);
    box(9, 0.02, z - 2, 0.7, 0.018, 3, iron);
    for (let j = 0; j < 12; j++)
      box(9, 0.034, z - 3.35 + j * 0.23, 0.54, 0.01, 0.08, dark);
  }
  const shade = canvasTex(64, 64, (c) => {
    const g = c.createRadialGradient(32, 32, 4, 32, 32, 32);
    g.addColorStop(0, "rgba(0,0,0,.82)");
    g.addColorStop(0.65, "rgba(0,0,0,.52)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 64);
  });
  const contact = new T.MeshBasicMaterial({
    map: shade,
    transparent: true,
    depthWrite: false,
  });
  for (const b of solid) {
    if (b.bottom < 0.3 && b.w > 0.38 && b.d > 0.38)
      coord(plane, contact, b.x, 0.047, b.z, b.w * 3.15, b.d * 3.15, 1, [
        -Math.PI / 2,
        0,
        0,
      ]);
  }
  const glass = standard(0x91bcc8, {
    emissive: 0x88b8ca,
    emissiveIntensity: 0.62,
    metalness: 0.45,
  });
  for (let i = -9; i <= 9; i++) {
    box(i * 1.16, 9.57, front + 0.2, 1.04, 0.79, 0.07, glass);
    box(i * 1.16, 9.57, front + 0.25, 1.06, 0.054, 0.06, iron);
  }
  for (let side of [-1, 1]) {
    box(side * 6.85, 6.45, front + 0.27, 0.86, 0.27, 0.15, cool);
    halo(side * 6.85, 6.45, front + 0.4, 0xc5e6ff, 4.7, 0.83);
    lamps.push({
      x: side * 6.85,
      y: 5.8,
      z: front + 0.67,
      color: 0xc2e8ff,
      power: 245,
      dist: 20,
    });
  }
  for (const { g, m, list } of bins.values()) {
    let im = new T.InstancedMesh(g, m, list.length);
    list.forEach((matrix, i) => im.setMatrixAt(i, matrix));
    im.computeBoundingSphere();
    scene.add(im);
  }
  const ambient = new T.HemisphereLight(0xbacddf, 0x333d3d, 0.85);
  scene.add(ambient);
  const moon = new T.DirectionalLight(0xa4c0d5, 0.83);
  moon.position.set(-40, 57, 26);
  scene.add(moon);
  const lightPool = Array.from({ length: 4 }, () => {
    let p = new T.PointLight(0xff993e, 180, 35, 2);
    scene.add(p);
    return p;
  });
  scene.fog = new T.FogExp2(0x3b4c59, 0.011);
  scene.background = new T.Color(0x384956);
  const skymat = new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    uniforms: { skyMap: { value: texture("harbor-night") } },
    vertexShader:
      "varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: `uniform sampler2D skyMap;varying vec3 d;void main(){vec3 n=normalize(d);float u=atan(n.z,n.x)/6.28318+.5;u=abs(fract(u+.117)*2.-1.);float v=clamp(.15+asin(n.y)*1.40,0.,1.);vec3 sky=texture2D(skyMap,vec2(u,v)).rgb;sky=mix(sky,vec3(.042,.068,.084),.14);gl_FragColor=vec4(sky,1.);
 #include <colorspace_fragment>
 }`,
  });
  const sky = new T.Mesh(new T.SphereGeometry(350, 32, 18), skymat);
  scene.add(sky);
  const pavement = texture("pavement");
  pavement.colorSpace = T.NoColorSpace;
  const shader = {
    uniforms: {
      ...Reflector.ReflectorShader.uniforms,
      road: { value: pavement },
      uTime: { value: 0 },
      flash: { value: 0 },
      flashPos: { value: new T.Vector3() },
    },
    vertexShader: `uniform mat4 textureMatrix;varying vec4 vUv;varying vec3 w;void main(){w=(modelMatrix*vec4(position,1.)).xyz;vUv=textureMatrix*vec4(position,1.);gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}`,
    fragmentShader: `
 uniform sampler2D tDiffuse,road;uniform float uTime,flash;uniform vec3 flashPos;varying vec4 vUv;varying vec3 w;
 float gleam(vec2 p,vec2 lamp){vec2 axis=cameraPosition.xz-lamp;float len=length(axis);vec2 d=axis/max(len,.1);vec2 v=p-lamp;float along=dot(v,d);float t=along/max(len,.1);float crossD=abs(v.x*d.y-v.y*d.x);float spread=.18+.025*len+.14*sin(p.y*2.);float band=exp(-crossD/max(.15,spread));return band*max(0.,1.-abs(t-.63)*1.37)*smoothstep(0.,1.5,along)*max(0.,1.-len/89.);}
 void main(){vec2 p=w.xz;vec2 uv=vUv.xy/vUv.w;float grain=texture2D(road,p*.24).r;float mask=texture2D(road,p*.038).r;float wet=smoothstep(.27,.55,mask);float indoors=step(-85.,p.y)*step(p.y,-29.)*step(abs(p.x),16.55);
 vec2 ripple=vec2(texture2D(road,p*vec2(.6,1.4)+uTime*.035).r,texture2D(road,p*.80-vec2(0.,uTime*.055)).r)-.43;
 uv+=ripple*mix(.012,.003,indoors);vec3 refl=texture2D(tDiffuse,uv).rgb;refl=(refl*2.+texture2D(tDiffuse,uv+ripple*.009).rgb+texture2D(tDiffuse,uv-ripple*.009).rgb)*.25;
 vec3 base=mix(vec3(.018,.025,.032),vec3(.052,.062,.066),indoors)*(.32+grain*1.6);
 vec3 c=base+refl*mix(.15,.70,wet)*mix(1.,.5,indoors);
 float glints=(.19+1.28*smoothstep(.38,.57,texture2D(road,p*vec2(.4,2.8)+ripple*.02).r))*mix(.26,1.12,wet);
 float warm=gleam(p,vec2(-9.,29.))+gleam(p,vec2(8.8,3.))+gleam(p,vec2(-8.,-6.))+gleam(p,vec2(-13.,-20.))+gleam(p,vec2(15.,-31.))+gleam(p,vec2(-11.,-113.));
 c+=vec3(1.18,.43,.075)*warm*glints*(1.-indoors);c+=vec3(.33,.53,.60)*(gleam(p,vec2(-6.85,-29.))+gleam(p,vec2(6.85,-29.)))*glints;
 
 float lampPool=exp(-.09*pow(abs(p.x)-8.,2.)-.13*pow(mod(p.y+35.,8.)-4.,2.));c+=indoors*vec3(.074,.103,.121)*lampPool*(.3+grain);
 c+=flash*vec3(.75,.35,.09)*exp(-distance(p,flashPos.xz)*.38)*grain;
 float fog=1.-exp(-.000105*dot(w-cameraPosition,w-cameraPosition));c=mix(c,vec3(.045,.073,.095),min(.9,fog));gl_FragColor=vec4(c,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`,
  };
  const floor = new Reflector(new T.PlaneGeometry(360, 400), {
    textureWidth: quality === "low" ? 320 : 640,
    textureHeight: quality === "low" ? 192 : 384,
    shader,
    clipBias: 0.003,
    multisample: 0,
  });
  floor.material.uniforms.road.value = pavement;
  floor.rotation.x = -Math.PI / 2;
  floor.position.z = -36;
  scene.add(floor);
  // Short rain streaks travel in a player-centred volume, with an indoor exclusion.
  let n = quality === "low" ? 450 : 1100;
  const data = new Float32Array(n * 6);
  for (let i = 0; i < n; i++) {
    let x = (Math.random() - 0.5) * 45,
      y = Math.random() * 18,
      z = (Math.random() - 0.5) * 45;
    data.set([x, y, z, x + 0.035, y + 0.36, z + 0.012], i * 6);
  }
  const rg = new T.BufferGeometry();
  rg.setAttribute("position", new T.BufferAttribute(data, 3));
  const rain = new T.LineSegments(
    rg,
    new T.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, eye: { value: new T.Vector3() } },
      transparent: true,
      depthWrite: false,
      vertexShader: `uniform float uTime;uniform vec3 eye;varying float a;void main(){vec3 p=position;p.x=mod(p.x-uTime*1.6-eye.x+22.5,45.)+eye.x-22.5;p.z=mod(p.z-eye.z+22.5,45.)+eye.z-22.5;p.y=mod(p.y-uTime*14.,18.);a=step(.5,p.y)*step(p.y,17.)*(1.-step(-85.5,p.z)*step(p.z,-28.5)*step(abs(p.x),16.8));gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
      fragmentShader:
        "varying float a;void main(){gl_FragColor=vec4(.66,.76,.83,.26*a);}",
    }),
  );
  rain.frustumCulled = false;
  scene.add(rain);
  let lastLight = -9,
    reflectFrame = 0;
  const renderReflect = floor.onBeforeRender;
  floor.onBeforeRender = function (...args) {
    if (reflectFrame++ % (quality === "low" ? 3 : 2) === 0)
      renderReflect.apply(this, args);
  };
  function update(time, pos, flash) {
    sky.position.copy(pos);
    rain.material.uniforms.uTime.value = time;
    rain.material.uniforms.eye.value.copy(pos);
    floor.material.uniforms.uTime.value = time;
    floor.material.uniforms.flash.value = flash;
    floor.material.uniforms.flashPos.value.copy(pos);
    if (time - lastLight > 0.25 || time < lastLight) {
      lastLight = time;
      const near = lamps
        .slice()
        .sort(
          (a, b) =>
            (a.x - pos.x) ** 2 +
            (a.z - pos.z) ** 2 -
            (b.x - pos.x) ** 2 -
            (b.z - pos.z) ** 2,
        );
      lightPool.forEach((l, i) => {
        let s = near[i];
        l.position.set(s.x, s.y, s.z);
        l.color.setHex(s.color);
        l.intensity = s.power;
        l.distance = s.dist;
      });
    }
  }
  return { solid, update, lamps, glow, floor };
}
