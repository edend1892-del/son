'use strict';
/* Outils communs : maths, bruit, fusion de géométries, instances. */
const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const rand = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
const dist2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const angDiff = (a, b) => { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

function mulberry(seed) {
  return () => {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function hash2(x, z) {
  let h = Math.imul(x, 374761393) + Math.imul(z, 668265263) | 0;
  h = Math.imul(h ^ h >>> 13, 1274126177);
  return ((h ^ h >>> 16) >>> 0) / 4294967296;
}
function noise2(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), u = sstep(0, 1, x - xi), v = sstep(0, 1, z - zi);
  return lerp(lerp(hash2(xi, zi), hash2(xi + 1, zi), u), lerp(hash2(xi, zi + 1), hash2(xi + 1, zi + 1), u), v);
}
const fbm = (x, z) => noise2(x, z) * .55 + noise2(x * 2.1 + 7, z * 2.1 + 3) * .3 + noise2(x * 4.3 + 1, z * 4.3 + 9) * .15;

/* Vecteur « devant » pour un lacet et un tangage donnés (lacet 0 = -z). */
const forward = (yaw, pitch, out = V3()) =>
  out.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));

/* Fusionne des morceaux [géométrie, couleur, position, rotation, échelle] en une seule géométrie colorée. */
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _c = new THREE.Color();
function merge(parts) {
  const pos = [], nor = [], col = [], uv = [];
  for (const [geo, color, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]] of parts) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    _m.compose(V3(...p), _q.setFromEuler(_e.set(...r)), V3(...s));
    g.applyMatrix4(_m);
    const P = g.attributes.position, N = g.attributes.normal;
    _c.set(color);
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i), nx = N.getX(i), ny = N.getY(i), nz = N.getZ(i);
      pos.push(x, y, z); nor.push(nx, ny, nz); col.push(_c.r, _c.g, _c.b);
      const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
      if (ay > ax && ay > az) uv.push(x / 4 + .5, z / 4 + .5);
      else if (ax > az) uv.push(z / 4 + .5, y / 4);
      else uv.push(x / 4 + .5, y / 4);
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return out;
}
const Box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
const Cyl = (a, b, h, n = 10) => new THREE.CylinderGeometry(a, b, h, n);
const Ball = (r, d = 1) => new THREE.IcosahedronGeometry(r, d);
const Sph = (r, a = 12, b = 9) => new THREE.SphereGeometry(r, a, b);

/* Groupe d'instances extensible : un seul appel de dessin par type d'objet. */
class Pool {
  constructor(scene, geo, mat, cap = 64, shadow = true) {
    Object.assign(this, { scene, geo, mat, shadow, slots: [] });
    this.make(cap);
  }
  make(cap) {
    const old = this.mesh, m = new THREE.InstancedMesh(this.geo, this.mat, cap);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false; m.castShadow = this.shadow; m.receiveShadow = true;
    if (old) {
      m.instanceMatrix.array.set(old.instanceMatrix.array); m.instanceColor.array.set(old.instanceColor.array);
      this.scene.remove(old); old.dispose();
    }
    m.count = this.slots.length; this.mesh = m; this.cap = cap; this.scene.add(m);
  }
  add(matrix, color = 0xffffff) {
    if (this.slots.length >= this.cap) this.make(this.cap * 2);
    const s = { i: this.slots.length, pool: this };
    this.slots.push(s); this.mesh.count = this.slots.length;
    this.matrix(s, matrix); this.color(s, color);
    return s;
  }
  matrix(s, m) { this.mesh.setMatrixAt(s.i, m); this.mesh.instanceMatrix.needsUpdate = true; }
  color(s, c) { this.mesh.setColorAt(s.i, _c.set(c)); this.mesh.instanceColor.needsUpdate = true; }
  remove(s) {
    if (s.dead) return; s.dead = true;
    const last = this.slots.pop();
    if (last !== s) {
      const M = this.mesh.instanceMatrix.array, C = this.mesh.instanceColor.array;
      M.copyWithin(s.i * 16, last.i * 16, last.i * 16 + 16); C.copyWithin(s.i * 3, last.i * 3, last.i * 3 + 3);
      last.i = s.i; this.slots[s.i] = last;
    }
    this.mesh.count = this.slots.length;
    this.mesh.instanceMatrix.needsUpdate = this.mesh.instanceColor.needsUpdate = true;
  }
}
const mat4 = (x, y, z, ry = 0, sx = 1, sy = sx, sz = sx, rx = 0, rz = 0) =>
  new THREE.Matrix4().compose(V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V3(sx, sy, sz));

/* Petite texture dessinée sur canvas. */
function canvasTex(draw, size = 256) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
