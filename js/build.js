'use strict';
/* Construction : murs, sols, rampes et toits sur une grille de 4 × 3 × 4 m.
   Une pièce tient si elle touche le sol ou une autre pièce qui tient ; sinon elle s'écroule. */
const DIRS = [[0, -1], [-1, 0], [0, 1], [1, 0]];
const STYLES = { bois: { hp: 150 }, pierre: { hp: 300 }, crepi: { hp: 170 }, granit: { hp: 240 }, tole: { hp: 220 }, plancher: { hp: 150 }, ardoise: { hp: 150 }, beton: { hp: 240 } };
const PIECES = [['wall', 'Mur'], ['floor', 'Sol'], ['ramp', 'Rampe'], ['cone', 'Toit']];

const Build = {
  init(scene) {
    this.scene = scene; this.pieces = new Map(); this.nodes = new Map(); this.pools = {}; this.anims = new Set();
    this.mats = this.mats || this.makeMats();
    this.ghostMat = new THREE.MeshBasicMaterial({ color: '#58f0dc', transparent: true, opacity: .4, depthWrite: false });
    this.ghost = new THREE.Mesh(this.geo('wall', 'bois'), this.ghostMat); this.ghost.visible = false; scene.add(this.ghost);
  },
  makeMats() {
    const speck = (g, s, n, a) => { for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${Math.random() < .5 ? '0,0,0' : '255,255,255'},${Math.random() * a})`; g.fillRect(Math.random() * s, Math.random() * s, 2 + Math.random() * 5, 1 + Math.random() * 2); } };
    const planks = (a, b) => (g, s) => { for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? a : b; g.fillRect(0, i * s / 8, s, s / 8); g.fillStyle = 'rgba(60,30,10,.5)'; g.fillRect(0, i * s / 8, s, 2); g.fillRect((i * 97) % s, i * s / 8, 2, s / 8); } speck(g, s, 500, .08); };
    const stones = (pal, gap) => (g, s) => { g.fillStyle = gap; g.fillRect(0, 0, s, s); for (let r = 0; r < 7; r++) { let x = -((r * 37) % 40); while (x < s) { const w = 34 + Math.random() * 30; g.fillStyle = pick(pal); g.beginPath(); g.roundRect(x + 2, r * s / 7 + 2, w - 3, s / 7 - 4, 5); g.fill(); x += w; } } speck(g, s, 700, .1); };
    const T = {
      bois: planks('#d9a45f', '#c98f4c'), plancher: planks('#b98a5c', '#a97a4d'),
      pierre: stones(['#a9b3b5', '#98a3a6', '#bac2c2', '#8d999c'], '#5f6b70'), granit: stones(['#c9bfae', '#b8ab98', '#d6ccb9', '#a89c8b'], '#efe6d2'),
      crepi: (g, s) => { g.fillStyle = '#fbf5e6'; g.fillRect(0, 0, s, s); speck(g, s, 500, .035); g.fillStyle = '#a7b0b0'; g.fillRect(0, s * .93, s, s * .07); },
      ardoise: (g, s) => { for (let r = 0; r < 12; r++) for (let i = -1; i < 9; i++) { g.fillStyle = pick(['#4d6472', '#567080', '#445966', '#5d7887']); g.fillRect(i * s / 8 + (r % 2) * s / 16, r * s / 12, s / 8 - 1.5, s / 12 - 2); } },
      tole: (g, s) => { for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? '#3f97a1' : '#5bb0b6'; g.fillRect(i * s / 16, 0, s / 16, s); } g.fillStyle = 'rgba(180,80,40,.35)'; for (let i = 0; i < 14; i++) g.fillRect(Math.random() * s, s * .7 + Math.random() * s * .3, 5, s * .2); },
      beton: (g, s) => { g.fillStyle = '#c2beb2'; g.fillRect(0, 0, s, s); speck(g, s, 1200, .09); }
    }, out = {};
    for (const k in T) out[k] = new THREE.MeshLambertMaterial({ map: canvasTex(T[k]) });
    return out;
  },
  /* Géométries, centrées sur la case en x/z, base à y = 0. */
  geos: {},
  geo(kind, style) {
    const framed = style === 'bois' || style === 'pierre', id = kind + framed; if (this.geos[id]) return this.geos[id];
    const W = '#fff', p = [], B = (x, y, z, X, Y, Z, c = W) => p.push([Box(X - x, Y - y, Z - z), c, [(x + X) / 2, (y + Y) / 2, (z + Z) / 2]]);
    const t = .1, f = .17;
    if (kind === 'wall') B(-2, 0, -t, 2, 3, t);
    if (kind === 'door') { B(-2, 0, -t, -.8, 3, t); B(.8, 0, -t, 2, 3, t); B(-.8, 2.35, -t, .8, 3, t); }
    if (kind === 'window') { B(-2, 0, -t, 2, 1.05, t); B(-2, 2.25, -t, 2, 3, t); B(-2, 1.05, -t, -.8, 2.25, t); B(.8, 1.05, -t, 2, 2.25, t); }
    if (framed && 'wall door window'.includes(kind)) { B(-2, 0, -f, -1.76, 3, f); B(1.76, 0, -f, 2, 3, f); B(-1.76, 2.78, -f, 1.76, 3, f); if (kind !== 'door') B(-1.76, 0, -f, 1.76, .2, f); }
    if (kind === 'floor') { B(-2, -.1, -2, 2, .1, 2); if (framed) { B(-2, -.22, -1.4, 2, -.1, -1.1); B(-2, -.22, 1.1, 2, -.1, 1.4); } }
    if (kind === 'ramp') {
      const a = Math.atan2(3, 4); p.push([Box(4, .18, 5), W, [0, 1.42, 0], [a, 0, 0]]);
      for (let i = 0; i < 6; i++) { const u = (i + .5) / 6; p.push([Box(3.9, .07, .16), W, [0, u * 3 + .06, 2 - u * 4], [a, 0, 0]]); }
      if (framed) for (const x of [-1.8, 1.8]) p.push([Box(.2, .3, 5), W, [x, 1.36, 0], [a, 0, 0]]);
    }
    if (kind === 'wedge') {
      const g = new THREE.BufferGeometry(), A = [-2, 0, 2], Bb = [2, 0, 2], C = [2, 3, -2], D = [-2, 3, -2], E = [-2, 0, -2], F = [2, 0, -2];
      g.setAttribute('position', new THREE.Float32BufferAttribute([A, Bb, C, A, C, D, A, D, E, Bb, F, C, E, D, C, E, C, F, A, E, F, A, F, Bb].flat(), 3)); g.computeVertexNormals();
      p.push([g, W]);
    }
    if (kind === 'cone') p.push([new THREE.ConeGeometry(2.83, 1.7, 4, 1).rotateY(Math.PI / 4).toNonIndexed(), W, [0, .85, 0]]);
    const g = merge(p); if (kind === 'cone') g.computeVertexNormals();
    return this.geos[id] = g;
  },
  pool(kind, style) { const k = kind + style; return this.pools[k] || (this.pools[k] = new Pool(this.scene, this.geo(kind, style), this.mats[style], 48)); },
  key: (type, x, y, z, o) => type === 'wall' ? `w${o}:${x}:${y}:${z}` : `${type[0]}:${x}:${y}:${z}`,
  get(type, x, y, z, o) { return this.pieces.get(this.key(type, x, y, z, o)); },
  corners(type, x, y, z, o) {
    if (type === 'wall') return o ? [[x, y, z], [x, y, z + 1], [x, y + 1, z], [x, y + 1, z + 1]] : [[x, y, z], [x + 1, y, z], [x, y + 1, z], [x + 1, y + 1, z]];
    const c = [[x, y, z], [x + 1, y, z], [x + 1, y, z + 1], [x, y, z + 1]]; // NO, NE, SE, SO
    if (type === 'ramp') { const hi = [[0, 1], [0, 3], [2, 3], [1, 2]][o]; for (const i of hi) c[i][1] = y + 1; }
    return c;
  },
  nk: ([x, y, z]) => (x + 100) + (z + 100) * 256 + (y + 20) * 65536,
  xform(type, x, y, z, o, s = 1) {
    if (type === 'wall') return o ? mat4(x * CELL, y * LVL, z * CELL + 2, Math.PI / 2, 1, s, 1) : mat4(x * CELL + 2, y * LVL, z * CELL, 0, 1, s, 1);
    return mat4(x * CELL + 2, y * LVL, z * CELL + 2, type === 'ramp' ? o * Math.PI / 2 : 0, s === 1 ? 1 : lerp(.8, 1, s), type === 'floor' ? 1 : s, s === 1 ? 1 : lerp(.8, 1, s));
  },
  solids(p) {
    const { type, ix, iy, iz, o, variant } = p, y = iy * LVL, x = ix * CELL, z = iz * CELL, out = [];
    if (type === 'floor') out.push(World.box(x, y - .1, z, x + 4, y + .1, z + 4, p));
    else if (type === 'wall') {
      const B = (a, y0, b, y1) => out.push(o ? World.box(x - .13, y + y0, z + a, x + .13, y + y1, z + b, p) : World.box(x + a, y + y0, z - .13, x + b, y + y1, z + .13, p));
      if (variant === 'door') { B(0, 0, 1.2, 3); B(2.8, 0, 4, 3); B(1.2, 2.35, 2.8, 3); }
      else if (variant === 'window') { B(0, 0, 4, 1.05); B(0, 2.25, 4, 3); B(0, 1.05, 1.2, 2.25); B(2.8, 1.05, 4, 2.25); }
      else B(0, 0, 4, 3);
    } else out.push({ t: type, x0: x, x1: x + 4, z0: z, z1: z + 4, y0: y, y1: y + (type === 'cone' ? 1.7 : 3), dir: o, obj: p });
    return out;
  },
  grounded: cs => cs.some(([x, y, z]) => y * LVL <= World.height(x * CELL, z * CELL) + 1.5),
  neighbours(cs, self) {
    const n = new Map();
    for (const c of cs) { const s = this.nodes.get(this.nk(c)); if (s) for (const p of s) if (p !== self) n.set(p, (n.get(p) || 0) + 1); }
    return [...n].filter(e => e[1] >= 2).map(e => e[0]);
  },
  check(type, x, y, z, o) {
    if (Math.abs(x) > 52 || Math.abs(z) > 52 || y > 24 || y < 0 || this.get(type, x, y, z, o)) return false;
    const cs = this.corners(type, x, y, z, o), topY = Math.max(...cs.map(c => c[1])) * LVL;
    if (cs.every(c => topY < World.height(c[0] * CELL, c[2] * CELL) - .2)) return false; // enterrée
    return this.grounded(cs) || this.neighbours(cs).length > 0;
  },
  place(type, ix, iy, iz, o, style, { variant, world, anchored, owner } = {}) {
    const k = this.key(type, ix, iy, iz, o); if (this.pieces.has(k)) return null;
    const hp = STYLES[style].hp, p = { kind: 'piece', k, type, ix, iy, iz, o, style, variant, world, owner, max: hp, hp: world ? hp : hp * .5, grow: world ? 1 : 0, mat: style === 'pierre' || style === 'granit' || style === 'beton' ? 'pierre' : 'bois' };
    p.cs = this.corners(type, ix, iy, iz, o); p.ground = anchored || this.grounded(p.cs);
    this.pieces.set(k, p);
    for (const c of p.cs) { const n = this.nk(c); if (!this.nodes.has(n)) this.nodes.set(n, new Set()); this.nodes.get(n).add(p); }
    this.dress(p);
    if (!world) {
      this.anims.add(p);
      // on remonte ceux qui se trouvent dans la pièce
      for (const a of G.actors) if (a.alive && a.mode === 'ground' && type !== 'wall') {
        const s = p.solids[0]; if (!World.inXZ(s, a.pos.x, a.pos.z)) continue;
        const y = type === 'floor' ? s.y1 : World.surf(s, a.pos.x, a.pos.z);
        if (y > a.pos.y && y < a.pos.y + 1.7) { a.pos.y = y + .02; a.vel.y = Math.max(0, a.vel.y); }
      }
    }
    return p;
  },
  dress(p) {
    if (p.slot) { p.slot.pool.remove(p.slot); p.solids.forEach(s => World.removeSolid(s)); }
    p.slot = this.pool(p.variant || p.type, p.style).add(this.xform(p.type, p.ix, p.iy, p.iz, p.o, p.grow < 1 ? .3 : 1), this.tint(p));
    p.solids = this.solids(p); p.solids.forEach(s => World.addSolid(s));
  },
  tint(p) { const k = p.grow < 1 ? 1 : .45 + .55 * clamp(p.hp / p.max, 0, 1), v = .94 + hash2(p.ix * 7 + p.iy, p.iz + p.o * 31) * .06; return _c.setRGB(k * v, k * v, k * v); },
  centre: p => { const s = p.type === 'wall' ? (p.o ? [0, 1.5, 2] : [2, 1.5, 0]) : [2, p.type === 'floor' ? 0 : 1.2, 2]; return V3(p.ix * CELL + s[0], p.iy * LVL + s[1], p.iz * CELL + s[2]); },
  hit(p, dmg) {
    if (p.gone) return;
    p.hp -= dmg;
    if (p.hp <= 0) this.destroy(p); else p.slot.pool.color(p.slot, this.tint(p));
  },
  remove(p) {
    if (p.gone) return; p.gone = true;
    this.pieces.delete(p.k); this.anims.delete(p); p.slot.pool.remove(p.slot); p.solids.forEach(s => World.removeSolid(s));
    for (const c of p.cs) this.nodes.get(this.nk(c)).delete(p);
    const col = { bois: '#c98f4c', pierre: '#98a3a6', crepi: '#fbf5e6', granit: '#c9bfae', tole: '#3f97a1', plancher: '#a97a4d', ardoise: '#4d6472', beton: '#c2beb2' }[p.style];
    Fx.burst(this.centre(p), col, 10, 4);
  },
  destroy(p) {
    const near = this.neighbours(p.cs, p); this.remove(p); Sfx.play('crash', this.centre(p));
    const ok = new Set();
    for (const n of near) {
      if (n.gone || ok.has(n)) continue;
      const seen = new Set([n]), q = [n]; let held = false;
      while (q.length && !held) { const c = q.pop(); if (c.ground || ok.has(c)) { held = true; break; } for (const m of this.neighbours(c.cs, c)) if (!seen.has(m)) { seen.add(m); q.push(m); } }
      if (held) for (const s of seen) ok.add(s);
      else [...seen].forEach((s, i) => G.after(.05 + i * .03, () => this.remove(s)));
    }
  },
  /* Emplacement visé par un combattant. */
  target(a, type, yaw = a.yaw, pitch = a.pitch) {
    const dir = ((Math.round(yaw / (Math.PI / 2)) % 4) + 4) % 4, [dx, dz] = DIRS[dir];
    const cx = Math.floor(a.pos.x / CELL), cz = Math.floor(a.pos.z / CELL);
    let L = Math.floor((a.pos.y + 1.2) / LVL), up = false;
    const on = this.get('ramp', cx, L, cz) || this.get('ramp', cx, L - 1, cz);
    if (on && on.o === dir && Math.abs(World.surf(on.solids[0], a.pos.x, a.pos.z) - a.pos.y) < 1.3) { L = on.iy + 1; up = true; }
    const T = (x, y, z, o = 0) => ({ type, x, y, z, o }), c = [];
    if (type === 'wall') {
      const w = y => dir === 0 ? T(cx, y, cz, 0) : dir === 2 ? T(cx, y, cz + 1, 0) : dir === 1 ? T(cx, y, cz, 1) : T(cx + 1, y, cz, 1);
      if (pitch > .38) c.push(w(L + 1)); c.push(w(L)); if (pitch < -.7) c.push(w(L - 1));
    } else if (type === 'floor') {
      if (pitch > .5) c.push(T(cx, L + 1, cz)); else if (pitch < -.75 && !up) c.push(T(cx, L, cz));
      c.push(T(cx + dx, L, cz + dz)); if (!up) c.push(T(cx, L, cz));
    } else if (type === 'ramp') {
      const fx = dx ? (dx > 0 ? (cx + 1) * CELL - a.pos.x : a.pos.x - cx * CELL) : (dz > 0 ? (cz + 1) * CELL - a.pos.z : a.pos.z - cz * CELL);
      if (!up && fx > 2.4 && pitch > -.75) c.push(T(cx, L, cz, dir));
      c.push(T(cx + dx, L, cz + dz, dir));
    } else {
      if (pitch < -.6) c.push(T(cx, L, cz)); c.push(T(cx, L + 1, cz), T(cx + dx, L + 1, cz + dz));
    }
    for (const t of c) if (this.check(type, t.x, t.y, t.z, t.o)) return { ...t, ok: true };
    return { ...c[0], ok: false };
  },
  tryPlace(a, type, yaw, pitch) {
    if (a.mats[a.mat] < 10) { const o = a.mat === 'bois' ? 'pierre' : 'bois'; if (a.mats[o] < 10) return 'pauvre'; a.mat = o; }
    const t = this.target(a, type, yaw, pitch); if (!t.ok) return null;
    a.mats[a.mat] -= 10; const p = this.place(type, t.x, t.y, t.z, t.o, a.mat, { owner: a });
    Sfx.play('build', a.pos); a.stats.built++; return p;
  },
  /* Transforme un mur : plein → porte → fenêtre. */
  cycle(p) { p.variant = { undefined: 'door', door: 'window', window: undefined }[p.variant]; this.dress(p); Sfx.play('build', this.centre(p)); },
  showGhost(a, type) {
    const t = this.target(a, type), g = this.ghost, ok = t.ok && a.mats.bois + a.mats.pierre >= 10;
    g.geometry = this.geo(type, 'bois'); this.xform(type, t.x, t.y, t.z, t.o).decompose(g.position, g.quaternion, g.scale); g.scale.multiplyScalar(1.004);
    this.ghostMat.color.set(ok ? '#58f0dc' : '#ff5a45'); g.visible = true;
  },
  tick(dt) {
    for (const p of this.anims) {
      p.age = (p.age || 0) + dt; p.hp = Math.min(p.max, p.hp + p.max * .5 * dt / 3);
      if (p.grow < 1) { p.grow = Math.min(1, p.age / .16); p.slot.pool.matrix(p.slot, this.xform(p.type, p.ix, p.iy, p.iz, p.o, p.grow < 1 ? lerp(.3, 1, p.grow) : 1)); }
      if (p.age > 3) { this.anims.delete(p); p.slot.pool.color(p.slot, this.tint(p)); }
    }
  }
};
