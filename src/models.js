import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { texture, standard, canvasTex } from "./world.js";
const boxG = new RoundedBoxGeometry(1, 1, 1, 2, 0.075),
  ballG = new T.SphereGeometry(1, 14, 10),
  cylG = new T.CylinderGeometry(1, 1, 1, 16);
const vec = (a) => new T.Vector3(...a);
function part(parent, geo, mat, pos, scale = [1, 1, 1], rot) {
  let mesh = new T.Mesh(geo, mat);
  mesh.position.set(...pos);
  mesh.scale.set(...scale);
  if (rot) mesh.rotation.set(...rot);
  parent.add(mesh);
  return mesh;
}
const block = (p, m, x, y, z, w, h, d, r) =>
  part(p, boxG, m, [x, y, z], [w, h, d], r);
const ell = (p, m, x, y, z, a, b, c, r) =>
  part(p, ballG, m, [x, y, z], [a, b, c], r);
function rod(p, mat, a, b, r, sy = 1) {
  const start = vec(a),
    end = vec(b),
    axis = end.clone().sub(start);
  let o = part(p, cylG, mat, start.addScaledVector(axis, 0.5).toArray(), [
    r,
    axis.length(),
    r * sy,
  ]);
  o.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), axis.normalize());
  return o;
}
function ovalLink(p, mat, a, b, width, depth = width) {
  const start = vec(a),
    axis = vec(b).sub(start);
  const o = part(p, ballG, mat, start.addScaledVector(axis, 0.5).toArray(), [
    width,
    axis.length() * 0.62,
    depth,
  ]);
  o.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), axis.normalize());
  return o;
}
function profile(p, mat, points, width) {
  let s = new T.Shape();
  points.forEach(([z, y], i) => (i ? s.lineTo(-z, y) : s.moveTo(-z, y)));
  s.closePath();
  let g = new T.ExtrudeGeometry(s, {
    depth: width,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.005,
    bevelThickness: 0.004,
  });
  g.rotateY(Math.PI / 2);
  g.translate(-width / 2, 0, 0);
  return part(p, g, mat, [0, 0, 0]);
}
// Sweep one continuous glove surface around each bent finger.
function finger(group, material, joints, radius) {
  const curve = new T.CatmullRomCurve3(
    joints.map((point) => new T.Vector3(...point)),
  );
  const rings = 16,
    sides = 12;
  const geometry = new T.TubeGeometry(curve, rings, radius, sides, false);
  const pos = geometry.attributes.position,
    v = new T.Vector3();
  for (let ring = 0; ring <= rings; ring++) {
    const t = ring / rings,
      center = curve.getPointAt(t);
    const taper =
      (1 - 0.24 * t) *
      Math.min(1, Math.sqrt((1 - t) * 10)) *
      (1 + 0.055 * Math.cos(t * 13));
    for (let j = 0; j <= sides; j++) {
      const index = ring * (sides + 1) + j;
      v.fromBufferAttribute(pos, index)
        .sub(center)
        .multiplyScalar(taper)
        .add(center);
      pos.setXYZ(index, v.x, v.y, v.z);
    }
  }
  geometry.computeVertexNormals();
  group.add(new T.Mesh(geometry, material));
}
function merge(p) {
  p.updateMatrixWorld(true);
  const groups = new Map();
  for (const o of [...p.children]) {
    if (!o.isMesh) continue;
    o.updateMatrix();
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    g.applyMatrix4(o.matrix);
    g.clearGroups();
    let m = o.material;
    if (!groups.has(m)) groups.set(m, []);
    groups.get(m).push(g);
    p.remove(o);
  }
  for (const [m, geos] of groups) {
    const merged = mergeGeometries(geos);
    p.add(new T.Mesh(merged, m));
    for (const g of geos) g.dispose();
  }
}
function sleeveGeo() {
  let points = [];
  for (let j = 0; j <= 36; j++) {
    let t = j / 36,
      r =
        0.082 +
        0.035 * t +
        0.012 * Math.sin(t * 45 + 0.5) * Math.sin(Math.PI * t) +
        0.006 * Math.cos(t * 91);
    points.push(new T.Vector2(r, t));
  }
  let g = new T.LatheGeometry(points, 20);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let y = pos.getY(i),
      x = pos.getX(i),
      z = pos.getZ(i),
      ch = 1 + 0.035 * Math.sin(Math.atan2(z, x) * 5 + y * 37);
    pos.setXYZ(i, x * ch, y, z * ch * 0.95);
  }
  g.computeVertexNormals();
  return g;
}
function sleeve(group, cloth, band, a, b) {
  let d = vec(b).sub(vec(a));
  let mesh = part(group, sleeveGeo(), cloth, a, [1, d.length(), 1]);
  mesh.quaternion.setFromUnitVectors(
    new T.Vector3(0, 1, 0),
    d.clone().normalize(),
  );
  let dir = d.normalize();
  rod(group, band, a, vec(a).addScaledVector(dir, 0.065).toArray(), 0.085);
  for (let k = 0; k < 4; k++)
    rod(
      group,
      cloth,
      vec(a)
        .addScaledVector(dir, k * 0.014 + 0.006)
        .toArray(),
      vec(a)
        .addScaledVector(dir, k * 0.014 + 0.011)
        .toArray(),
      0.086,
    );
}
function sightRing(outer, inner, deep, mat, p, x, y, z) {
  let shape = new T.Shape();
  shape.absellipse(0, 0, outer, outer * 0.94, 0, Math.PI * 2, false);
  let hole = new T.Path();
  hole.absellipse(0, 0, inner, inner * 0.94, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  let g = new T.ExtrudeGeometry(shape, {
    depth: deep,
    bevelEnabled: true,
    bevelThickness: 0.0025,
    bevelSize: 0.003,
    bevelSegments: 2,
    curveSegments: 28,
  });
  part(p, g, mat, [x, y, z]);
}
let materials;
function getMaterials() {
  if (materials) return materials;
  let steel = texture("steel", 3),
    cloth = texture("fabric", 4);
  materials = {
    gun: standard(0x727c80, {
      map: steel,
      bumpMap: steel,
      bumpScale: 0.0013,
      metalness: 0.7,
      roughness: 0.37,
    }),
    rail: standard(0x536064, { map: steel, metalness: 0.78, roughness: 0.33 }),
    edge: standard(0x85908d, { map: steel, metalness: 0.72, roughness: 0.36 }),
    black: standard(0x222a2d, { metalness: 0.4, roughness: 0.4 }),
    poly: standard(0x424a44, {
      map: steel,
      bumpMap: steel,
      bumpScale: 0.0008,
      roughness: 0.55,
    }),
    sleeve: standard(0x778070, {
      map: cloth,
      bumpMap: cloth,
      bumpScale: 0.0035,
      metalness: 0.06,
      roughness: 0.78,
    }),
    leather: standard(0x565847, {
      map: cloth,
      bumpMap: cloth,
      bumpScale: 0.002,
      roughness: 0.56,
      metalness: 0.08,
    }),
    seam: standard(0x414538, { map: cloth, roughness: 0.81 }),
    pad: standard(0x333a34, { roughness: 0.46, metalness: 0.08 }),
  };
  return materials;
}
export function createWeapon() {
  const root = new T.Group(),
    body = new T.Group(),
    mag = new T.Group(),
    left = new T.Group(),
    right = new T.Group();
  root.add(body, mag, left, right);
  const {
    gun,
    rail,
    edge,
    black,
    poly,
    sleeve: cloth,
    leather,
    seam,
    pad,
  } = getMaterials();
  profile(
    body,
    gun,
    [
      [0.24, 0.048],
      [0.18, 0.077],
      [-0.19, 0.077],
      [-0.23, 0.047],
      [-0.23, -0.048],
      [-0.14, -0.067],
      [-0.125, -0.098],
      [0.025, -0.098],
      [0.068, -0.055],
      [0.205, -0.053],
    ],
    0.09,
  );
  block(body, rail, 0, 0.085, 0.002, 0.095, 0.022, 0.46);
  rod(body, gun, [0, 0.033, 0.21], [0, 0.033, 0.51], 0.034);
  profile(
    body,
    poly,
    [
      [0.32, 0.064],
      [0.5, 0.08],
      [0.63, 0.055],
      [0.64, -0.112],
      [0.59, -0.127],
      [0.39, -0.06],
      [0.32, -0.042],
    ],
    0.091,
  );
  block(body, black, 0, -0.023, 0.633, 0.11, 0.194, 0.024, [0.02, 0, 0]);
  for (let i = 0; i < 8; i++)
    block(body, rail, 0, 0.052 - i * 0.019, 0.647, 0.106, 0.003, 0.006);
  profile(
    body,
    poly,
    [
      [0.071, -0.047],
      [0.145, -0.05],
      [0.216, -0.239],
      [0.171, -0.265],
      [0.12, -0.244],
    ],
    0.064,
  );
  for (let i = 0; i < 5; i++)
    block(
      body,
      black,
      0,
      -0.103 - i * 0.029,
      0.14 + i * 0.009,
      0.069,
      0.007,
      0.062,
      [-0.31, 0, 0],
    );
  profile(
    mag,
    gun,
    [
      [-0.137, -0.081],
      [-0.035, -0.081],
      [-0.066, -0.206],
      [-0.116, -0.321],
      [-0.219, -0.285],
      [-0.165, -0.171],
    ],
    0.071,
  );
  block(mag, black, 0, -0.307, -0.164, 0.081, 0.021, 0.116, [-0.34, 0, 0]);
  for (let s of [-1, 1])
    for (let j = 0; j < 3; j++)
      block(
        mag,
        rail,
        s * 0.037,
        -0.192,
        -0.08 - j * 0.024,
        0.005,
        0.174,
        0.006,
        [-0.33, 0, 0],
      );
  rod(body, gun, [0, -0.064, 0.073], [0, -0.132, 0.044], 0.011);
  rod(body, rail, [0, -0.132, 0.044], [0, -0.13, -0.044], 0.008);
  rod(body, rail, [0, -0.13, -0.044], [0, -0.072, -0.046], 0.009);
  rod(body, black, [0, -0.061, 0.027], [0, -0.101, 0.015], 0.006);
  // Raised rails, vent recesses and the rounded handguard surround.
  const guard = new T.CylinderGeometry(0.066, 0.067, 0.38, 8);
  part(
    body,
    guard,
    gun,
    [0, 0.028, -0.417],
    [1, 1, 1],
    [Math.PI / 2, Math.PI / 8, 0],
  );
  for (let s of [-1, 1]) {
    for (let i = 0; i < 7; i++) {
      let z = -0.26 - i * 0.047;
      block(body, black, s * 0.061, 0.039, z, 0.005, 0.027, 0.035);
      block(body, edge, s * 0.064, 0.017, z, 0.005, 0.004, 0.028);
    }
    block(body, rail, s * 0.069, -0.002, -0.44, 0.02, 0.029, 0.22);
    for (let i = 0; i < 10; i++)
      block(body, gun, s * 0.079, 0.003, -0.33 - i * 0.023, 0.012, 0.04, 0.012);
  }
  for (let i = 0; i < 33; i++)
    block(body, edge, 0, 0.092, 0.2 - i * 0.025, 0.099, 0.014, 0.011);
  rod(body, black, [0, 0.03, -0.59], [0, 0.03, -0.85], 0.022);
  rod(body, rail, [0, 0.03, -0.62], [0, 0.03, -0.66], 0.035);
  rod(body, gun, [0, 0.03, -0.82], [0, 0.03, -0.96], 0.036);
  for (let i = 0; i < 5; i++)
    rod(
      body,
      rail,
      [0, 0.03, -0.83 - i * 0.022],
      [0, 0.03, -0.837 - i * 0.022],
      0.038,
    );
  ell(body, black, 0, 0.03, -0.963, 0.026, 0.025, 0.005);
  block(body, gun, 0, 0.126, -0.005, 0.082, 0.05, 0.14);
  block(body, black, 0, 0.145, -0.006, 0.071, 0.024, 0.113);
  sightRing(0.066, 0.049, 0.135, rail, body, 0, 0.203, -0.087);
  sightRing(0.071, 0.049, 0.019, gun, body, 0, 0.203, 0.047);
  sightRing(0.069, 0.05, 0.019, edge, body, 0, 0.203, -0.103);
  for (let i = 0; i < 4; i++)
    sightRing(0.068, 0.061, 0.0035, edge, body, 0, 0.203, 0.014 + i * 0.009);
  for (const z of [-0.054, 0.005]) {
    block(body, black, 0, 0.145, z, 0.115, 0.022, 0.045);
    for (const x of [-0.056, 0.056]) {
      rod(body, edge, [x, 0.146, z], [x * 1.12, 0.146, z], 0.013);
      block(body, black, x * 1.13, 0.146, z, 0.002, 0.003, 0.014);
    }
  }
  const lens = new T.MeshBasicMaterial({
    color: 0x73a8a1,
    transparent: true,
    opacity: 0.115,
    side: T.DoubleSide,
    depthWrite: false,
  });
  part(body, new T.CircleGeometry(0.048, 32), lens, [0, 0.203, 0.041]);
  rod(body, gun, [0.049, 0.204, -0.013], [0.091, 0.204, -0.013], 0.026);
  rod(body, edge, [0.087, 0.204, -0.013], [0.098, 0.204, -0.013], 0.027);
  rod(body, gun, [0, 0.257, -0.022], [0, 0.276, -0.022], 0.025);
  for (let j = 0; j < 11; j++) {
    let angle = (j * Math.PI * 2) / 11;
    block(
      body,
      edge,
      0.069 * Math.cos(angle),
      0.203 + 0.063 * Math.sin(angle),
      0.053,
      0.005,
      0.006,
      0.012,
      [0, 0, angle],
    );
  }
  block(body, gun, 0, 0.119, -0.586, 0.066, 0.042, 0.035);
  for (let s of [-1, 1])
    rod(
      body,
      rail,
      [s * 0.028, 0.126, -0.586],
      [s * 0.044, 0.178, -0.586],
      0.009,
    );
  rod(body, edge, [0, 0.126, -0.587], [0, 0.168, -0.587], 0.004);
  block(body, black, -0.047, 0.025, -0.033, 0.006, 0.041, 0.159);
  block(body, edge, -0.053, 0.028, -0.056, 0.007, 0.018, 0.086);
  block(body, gun, -0.054, 0.032, 0.122, 0.019, 0.033, 0.062);
  block(body, rail, -0.068, 0.055, 0.168, 0.036, 0.013, 0.031);
  for (const [y, z] of [
    [-0.029, 0.142],
    [0.04, 0.15],
    [-0.013, -0.17],
    [0.045, -0.2],
  ]) {
    rod(body, edge, [-0.048, y, z], [-0.054, y, z], 0.009);
    block(body, black, -0.055, y, z, 0.003, 0.002, 0.012, [-0.48, 0, 0]);
  }
  let label = canvasTex(256, 64, (c) => {
    c.fillStyle = "#c3c9bc";
    c.font = "bold 23px monospace";
    c.fillText("N / AR–4", 3, 23);
    c.font = "14px monospace";
    c.fillText("NF-07  12084", 5, 45);
  });
  part(
    body,
    new T.PlaneGeometry(0.119, 0.035),
    new T.MeshBasicMaterial({
      map: label,
      transparent: true,
      depthWrite: false,
    }),
    [-0.05, -0.023, 0.044],
    [1, 1, 1],
    [0, -Math.PI / 2, 0],
  );
  // Each glove has its own palm, articulated fingers, knuckle protectors and cuff.
  sleeve(left, cloth, seam, [-0.15, -0.145, -0.332], [-0.42, -0.39, 0.52]);
  ell(
    left,
    leather,
    -0.072,
    -0.079,
    -0.37,
    0.069,
    0.066,
    0.122,
    [-0.36, -0.18, -0.3],
  );
  for (let i = 0; i < 4; i++) {
    let z = -0.466 + i * 0.043,
      a = [-0.112, -0.076, z],
      b = [-0.049, -0.107, z - 0.006],
      c = [0.035, -0.082, z - 0.009],
      d = [0.064, -0.033, z - 0.01];
    finger(left, leather, [a, b, c, d], 0.023 - i * 0.0012);
    ell(left, pad, -0.1, -0.065, z, 0.025, 0.018, 0.019, [0, 0, -0.2]);
  }
  ovalLink(
    left,
    leather,
    [-0.104, -0.038, -0.324],
    [-0.09, 0.052, -0.368],
    0.029,
  );
  ovalLink(
    left,
    leather,
    [-0.09, 0.052, -0.368],
    [-0.035, 0.074, -0.439],
    0.024,
  );
  for (let i = 0; i < 4; i++) {
    let z = -0.456 + i * 0.043;
    ell(left, pad, -0.132, -0.062, z, 0.017, 0.025, 0.019, [0.12, 0, -0.17]);
    ovalLink(
      left,
      seam,
      [-0.14, -0.086, z - 0.018],
      [-0.12, -0.103, z - 0.021],
      0.004,
    );
  }
  ovalLink(
    left,
    leather,
    [-0.125, -0.067, -0.34],
    [-0.125, -0.025, -0.373],
    0.022,
  );
  ovalLink(
    left,
    seam,
    [-0.135, -0.108, -0.33],
    [-0.142, -0.125, -0.294],
    0.006,
  );
  block(
    left,
    pad,
    -0.161,
    -0.151,
    -0.297,
    0.02,
    0.05,
    0.072,
    [-0.29, 0.14, 0.23],
  );
  sleeve(right, cloth, seam, [0.13, -0.165, 0.226], [0.355, -0.43, 0.66]);
  ell(
    right,
    leather,
    0.07,
    -0.145,
    0.147,
    0.063,
    0.084,
    0.077,
    [-0.31, 0, -0.24],
  );
  for (let i = 0; i < 3; i++) {
    let y = -0.135 - i * 0.031,
      z = 0.118 + i * 0.012;
    finger(
      right,
      leather,
      [
        [0.071, y, z],
        [0.018, y - 0.009, z - 0.035],
        [-0.033, y, z - 0.016],
        [-0.039, y + 0.005, z + 0.004],
      ],
      0.018 - i * 0.001,
    );
    ell(right, pad, 0.109, y, 0.157, 0.017, 0.019, 0.027);
  }
  ovalLink(
    right,
    leather,
    [0.071, -0.112, 0.115],
    [0.052, -0.094, 0.029],
    0.017,
  );
  ovalLink(
    right,
    leather,
    [0.052, -0.094, 0.029],
    [0.013, -0.094, 0.014],
    0.014,
  );
  ovalLink(
    right,
    leather,
    [0.065, -0.087, 0.194],
    [-0.035, -0.065, 0.151],
    0.025,
  );
  for (let g of [body, mag, left, right]) merge(g);
  const flashTex = canvasTex(128, 128, (c) => {
    let g = c.createRadialGradient(64, 64, 0, 64, 64, 62);
    g.addColorStop(0, "#ffffe6");
    g.addColorStop(0.17, "#fff5cfff");
    g.addColorStop(0.36, "#ffb941d0");
    g.addColorStop(1, "#ff7e0e00");
    c.fillStyle = g;
    c.beginPath();
    for (let i = 0; i < 16; i++) {
      let a = (i * Math.PI) / 8,
        r = i % 2 ? 0.2 * 64 : 58 + 5 * Math.sin(i * 33);
      c.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r);
    }
    c.closePath();
    c.fill();
  });
  const flash = new T.Sprite(
    new T.SpriteMaterial({
      map: flashTex,
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
    }),
  );
  flash.position.set(0, 0.035, -1.01);
  flash.scale.set(0.4, 0.4, 1);
  flash.visible = false;
  root.add(flash);
  return {
    root,
    mag,
    left,
    flash,
    pose({ time, walk, ads, recoil, reload, sprint, swayX, swayY }) {
      let wave = Math.sin(time * 1.7),
        step = Math.sin(walk),
        reloadArc = Math.sin(reload * Math.PI);
      root.position.set(
        T.MathUtils.lerp(0.28, 0, ads) + step * 0.013 * (1 - ads) + swayX,
        -T.MathUtils.lerp(0.263, 0.203, ads) +
          wave * 0.003 * (1 - ads) +
          Math.sin(walk * 2) * 0.006 -
          reloadArc * 0.115 +
          swayY,
        -0.88 + recoil * 0.05 + ads * 0.34,
      );
      root.rotation.set(
        0.014 * (1 - ads) + recoil * 0.095 - reloadArc * 0.29 - sprint * 0.18,
        0.16 * (1 - ads) + reloadArc * 0.18,
        -0.048 * (1 - ads) - reloadArc * 0.65 + sprint * 0.16,
      );
      mag.position.y = -Math.sin(Math.PI * Math.min(1, reload * 1.28)) * 0.27;
      mag.rotation.x = reloadArc * 0.18;
      left.position.set(reloadArc * 0.047, -reloadArc * 0.16, reloadArc * 0.42);
      flash.visible = recoil > 0.66;
      if (flash.visible) flash.material.rotation = time * 143;
    },
  };
}
export function makeEnemyTemplate() {
  let { rail, poly, leather, pad, gun } = getMaterials();
  const coat = standard(0x707a76, {
      map: texture("fabric", 2),
      roughness: 0.91,
    }),
    armor = standard(0x454e50, { map: texture("steel"), roughness: 0.67 }),
    mask = standard(0x363e3d),
    visor = standard(0x758a8a, { metalness: 0.8, roughness: 0.22 }),
    lamp = new T.MeshBasicMaterial({ color: 0xff7441 });
  let group = new T.Group(),
    body = new T.Group(),
    legs = [new T.Group(), new T.Group()];
  group.add(body, ...legs);
  ell(body, coat, 0, 1.19, 0, 0.26, 0.395, 0.168);
  block(body, armor, 0, 1.32, 0.05, 0.43, 0.37, 0.25);
  for (let x of [-0.135, 0, 0.135])
    block(body, pad, x, 1.24, 0.202, 0.115, 0.154, 0.067);
  block(body, poly, 0, 0.986, 0, 0.41, 0.085, 0.27);
  ell(body, mask, 0, 1.7, 0, 0.155, 0.185, 0.15);
  ell(body, armor, 0, 1.79, 0, 0.177, 0.133, 0.174);
  for (const side of [-1, 1]) {
    ell(body, pad, side * 0.074, 1.718, 0.136, 0.078, 0.052, 0.045, [
      0,
      side * 0.22,
      0,
    ]);
    ell(body, visor, side * 0.074, 1.722, 0.158, 0.066, 0.036, 0.032, [
      0,
      side * 0.22,
      0,
    ]);
    ell(body, armor, side * 0.159, 1.707, -0.009, 0.037, 0.075, 0.064);
    ovalLink(
      body,
      leather,
      [side * 0.15, 1.695, 0.013],
      [side * 0.074, 1.59, 0.095],
      0.016,
    );
    block(body, leather, side * 0.14, 1.48, 0.133, 0.065, 0.14, 0.043, [
      0.2,
      0,
      side * 0.17,
    ]);
    for (let row = 0; row < 3; row++)
      block(
        body,
        poly,
        side * 0.119,
        1.35 + row * 0.034,
        0.182,
        0.163,
        0.016,
        0.016,
      );
    block(body, pad, side * 0.207, 1.025, -0.038, 0.094, 0.131, 0.104);
  }
  block(body, rail, 0, 1.72, 0.157, 0.039, 0.024, 0.031);
  block(body, armor, 0, 1.812, 0.159, 0.065, 0.064, 0.025);
  block(body, lamp, -0.193, 1.415, 0.118, 0.056, 0.065, 0.025);
  block(body, leather, 0, 1.37, -0.15, 0.34, 0.42, 0.15);
  ell(body, armor, -0.246, 1.43, 0, 0.11, 0.104, 0.122);
  ell(body, armor, 0.246, 1.43, 0, 0.11, 0.104, 0.122);
  for (let s of [-1, 1]) {
    ovalLink(body, coat, [s * 0.251, 1.4, 0], [s * 0.31, 1.185, 0.094], 0.096);
    ovalLink(
      body,
      coat,
      [s * 0.31, 1.185, 0.094],
      [s * 0.11, 1.31, s < 0 ? 0.34 : 0.19],
      0.077,
    );
    ell(body, pad, s * 0.106, 1.3, s < 0 ? 0.34 : 0.19, 0.061, 0.06, 0.066);
    let g = legs[s < 0 ? 0 : 1];
    g.position.set(s * 0.128, 0.975, 0);
    ovalLink(g, coat, [0, 0, 0], [s * 0.03, -0.44, 0.01], 0.122);
    ovalLink(
      g,
      coat,
      [s * 0.03, -0.44, 0.01],
      [s * 0.025, -0.83, -0.035],
      0.092,
    );
    ell(g, pad, s * 0.026, -0.44, 0.076, 0.092, 0.106, 0.05);
    block(g, mask, s * 0.025, -0.853, 0.038, 0.17, 0.21, 0.305);
    block(g, coat, s * 0.088, -0.265, 0.006, 0.103, 0.144, 0.122);
    for (let row = 0; row < 3; row++)
      block(
        g,
        leather,
        s * 0.024,
        -0.8 - row * 0.025,
        0.145,
        0.115,
        0.009,
        0.022,
        [0, 0, ((row % 2) - 0.5) * 0.17],
      );
    merge(g);
  }
  block(body, gun, 0.042, 1.333, 0.271, 0.087, 0.111, 0.48);
  rod(body, rail, [0.042, 1.362, 0.47], [0.042, 1.362, 0.7], 0.021);
  block(body, gun, 0.041, 1.249, 0.285, 0.06, 0.15, 0.092, [0.2, 0, 0]);
  merge(body);
  return group;
}
