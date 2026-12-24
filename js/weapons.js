'use strict';
/* Armes, butin, projectiles et effets visuels. */
const RARITY = [
  { n: 'Rouillé', c: '#b9a48f', k: 1 }, { n: 'Poli', c: '#4fc3e8', k: 1.1 }, { n: 'Cuivré', c: '#ff8f4a', k: 1.2 }, { n: 'Doré', c: '#ffd21f', k: 1.32 }
];
const WEAPONS = {
  outil: { n: 'Pied-de-biche', dmg: 20, obj: 50, rate: 2.1, range: 2.7, melee: true },
  cloueuse: { n: 'Cloueuse', f: true, dmg: 17, obj: 16, rate: 6.5, mag: 28, reload: 1.9, spread: .014, range: 170, head: 1.6, ammo: 'clous', auto: true, kick: .009, zoom: 50, ideal: 28 },
  crecelle: { n: 'Crécelle', f: true, dmg: 11, obj: 12, rate: 12, mag: 34, reload: 1.7, spread: .034, range: 80, head: 1.5, ammo: 'clous', auto: true, kick: .006, zoom: 56, ideal: 13 },
  tromblon: { n: 'Tromblon', dmg: 9.5, pellets: 10, obj: 7, rate: 1.05, mag: 5, reload: 2.5, spread: .062, range: 38, head: 1.4, ammo: 'plombs', kick: .035, zoom: 58, ideal: 6 },
  harpon: { n: 'Lance-harpon', dmg: 92, obj: 60, rate: .7, mag: 1, reload: 1.9, spread: .003, range: 340, head: 2.1, ammo: 'harpons', kick: .05, zoom: 17, ideal: 60 },
  fusee: { n: 'Fusée de détresse', f: true, dmg: 78, obj: 230, rate: .8, mag: 1, reload: 2.4, spread: .008, range: 200, head: 1, ammo: 'fusees', kick: .04, zoom: 48, boom: 4.6, ideal: 26 }
};
const AMMO = { clous: { n: 'Clous', q: 36, c: '#9fb3b8' }, plombs: { n: 'Plombs', q: 8, c: '#e8452f' }, harpons: { n: 'Harpons', q: 5, c: '#2f8f9d' }, fusees: { n: 'Fusées', q: 3, c: '#ff7a2f' } };

const Fx = {
  init(scene) {
    this.scene = scene; this.parts = []; this.tracers = []; this.shells = []; this.lights = 0;
    this.pool = new Pool(scene, Box(1, 1, 1), new THREE.MeshLambertMaterial(), 420, false); this.pool.mesh.count = 0;
    this.tpool = new Pool(scene, Box(1, 1, 1), new THREE.MeshBasicMaterial({ transparent: true, opacity: .8 }), 90, false);
    this.balls = [];
    this.boomGeo = Ball(1, 2);
  },
  burst(p, color, n = 8, sp = 4, size = .16) {
    if (G.camera.position.distanceTo(p) > 150) return;
    const cols = [new THREE.Color(color), new THREE.Color(color).multiplyScalar(.75)];
    for (let i = 0; i < n && this.parts.length < 400; i++)
      this.parts.push({ p: V3(p.x + rand(-.3, .3), p.y + rand(-.3, .3), p.z + rand(-.3, .3)), v: V3(rand(-sp, sp), rand(0, sp * 1.3), rand(-sp, sp)), r: rand(6), s: size * rand(.5, 1.4), t: rand(.4, .9), c: cols[i & 1] });
  },
  tracer(a, b, color = '#fff2c0', w = .035) {
    const d = b.clone().sub(a), L = d.length(); if (L < 1.5 || this.tracers.length > 85) return;
    this.tracers.push({ a: a.clone(), d: d.divideScalar(L), L, x: 0, w, slot: this.tpool.add(mat4(0, -99, 0), color) });
  },
  shell(owner, from, dir, w, k) {
    const m = new THREE.Mesh(merge([[Cyl(.07, .09, .5, 8), '#ff5a2f', [0, 0, 0], [Math.PI / 2, 0, 0]], [Sph(.14), '#fff0a0', [0, 0, .3]]]), new THREE.MeshBasicMaterial({ vertexColors: true }));
    m.position.copy(from); m.lookAt(from.clone().sub(dir)); this.scene.add(m);
    this.shells.push({ m, v: dir.clone().multiplyScalar(48), owner, w, k, t: 4 });
  },
  boom(p, owner, w, k) {
    Sfx.play('boom', p); this.burst(p, '#ff9a3d', 22, 8, .3); this.burst(p, '#5c5f5e', 14, 5, .4);
    const m = new THREE.Mesh(this.boomGeo, new THREE.MeshBasicMaterial({ color: '#ffd98a', transparent: true })); m.position.copy(p); this.scene.add(m); this.balls.push({ m, t: 0, r: w.boom });
    for (const a of G.actors) {
      if (!a.alive || a.mode === 'plane') continue;
      const d = a.pos.distanceTo(p) - .5; if (d > w.boom) continue;
      if (d > 1.6 && World.sees(p, V3(a.pos.x, a.pos.y + 1, a.pos.z), a)) continue; // abrité
      a.hurt(w.dmg * k * clamp(1.15 - d / w.boom, .2, 1) * (a === owner ? .5 : 1), owner, w.n);
    }
    const seen = new Set(); World.near(p.x, p.z, w.boom, s => { const o = s.obj; if (o.kind !== 'static' && !seen.has(o) && p.y > s.y0 - 3 && p.y < s.y1 + 3) seen.add(o); });
    for (const o of seen) { const c = o.kind === 'piece' ? Build.centre(o) : V3(o.x, p.y, o.z), d = c.distanceTo(p); if (d < w.boom) hitObject(o, w.obj * clamp(1.3 - d / w.boom, .2, 1)); }
  },
  tick(dt) {
    const P = this.pool;
    this.parts = this.parts.filter(p => (p.t -= dt) > 0);
    while (P.slots.length < this.parts.length) P.add(mat4(0, -99, 0));
    P.mesh.count = this.parts.length;
    this.parts.forEach((p, i) => { p.v.y -= 16 * dt; p.p.addScaledVector(p.v, dt); p.r += dt * 6; const s = p.s * Math.min(1, p.t * 3); P.matrix(P.slots[i], mat4(p.p.x, p.p.y, p.p.z, p.r, s, s, s, p.r)); P.color(P.slots[i], p.c); });
    const up = V3(0, 0, 1), q = new THREE.Quaternion();
    this.tracers = this.tracers.filter(t => {
      t.x += 260 * dt; const len = Math.min(9, t.L);
      if (t.x - len > t.L) { this.tpool.remove(t.slot); return false; }
      const a = Math.max(0, t.x - len), b = Math.min(t.L, t.x), mid = t.a.clone().addScaledVector(t.d, (a + b) / 2);
      this.tpool.matrix(t.slot, new THREE.Matrix4().compose(mid, q.setFromUnitVectors(up, t.d), V3(t.w, t.w, Math.max(.01, b - a)))); return true;
    });
    this.shells = this.shells.filter(s => {
      s.v.y -= 5 * dt; const L = s.v.length() * dt, d = s.v.clone().normalize(), h = World.ray(s.m.position, d, L + .1, { ignore: s.owner });
      if ((s.t -= dt) < 0 || !h.none || s.m.position.y < SEA) { this.scene.remove(s.m); this.boom(h.none ? s.m.position.clone() : h.point.addScaledVector(d, -.15), s.owner, s.w, s.k); return false; }
      s.m.position.addScaledVector(d, L); if (Math.random() < .6) this.burst(s.m.position, '#ffb070', 1, .5, .2); return true;
    });
    this.balls = this.balls.filter(b => { b.t += dt * 3.4; b.m.scale.setScalar(b.r * (1 - Math.pow(1 - Math.min(1, b.t), 3))); b.m.material.opacity = 1 - b.t; if (b.t >= 1) { this.scene.remove(b.m); b.m.material.dispose(); return false; } return true; });
  }
};

function hitObject(o, dmg) { if (o.kind === 'piece') Build.hit(o, dmg); else if (o.kind !== 'static') World.hitProp(o, dmg); }

/* Tir ou coup d'outil. `dir` part de `from` ; `muzzle` sert au tracé visible. */
function fireWeapon(a, id, rar, from, dir, muzzle, spread) {
  const w = WEAPONS[id], k = RARITY[rar].k;
  a.lastShot = G.time;
  if (w.boom) { Sfx.play('fusee', a.pos); Fx.shell(a, muzzle, dir, w, k); return; }
  Sfx.play(id, a.pos);
  let total = 0, head = false, victim = null, last = null;
  for (let i = 0; i < (w.pellets || 1); i++) {
    const d = dir.clone().add(V3(gauss(), gauss(), gauss()).multiplyScalar(spread)).normalize();
    const h = World.ray(from, d, w.range, { ignore: a }); if (i < 5) Fx.tracer(muzzle, h.point, id === 'harpon' ? '#bff6ff' : '#fff0b8', id === 'harpon' ? .07 : .035);
    const fall = id === 'harpon' ? 1 : clamp(1.25 - h.dist / w.range * (w.pellets ? 1.1 : .75), .3, 1);
    if (h.actor) { total += w.dmg * k * fall * (h.head ? w.head : 1); head = head || h.head; victim = h.actor; last = h.point; }
    else if (h.solid) { hitObject(h.solid.obj, w.obj * k); if (h.solid.obj.kind === 'piece' && a.isPlayer) G.lastHitPiece = h.solid.obj; Fx.burst(h.point, '#e8dcc0', 2, 2, .08); }
    else if (h.terrain) Fx.burst(h.point, '#b8a070', 2, 2, .08);
  }
  if (victim) { Fx.burst(last, '#fff', 3, 2, .08); victim.hurt(total, a, w.n, head); }
}
function swingTool(a, from, dir, reach) {
  const w = WEAPONS.outil; a.swing = 1; Sfx.play('swing', a.pos);
  const h = World.ray(from, dir, reach, { ignore: a });
  if (h.actor) { Fx.burst(h.point, '#fff', 4, 2, .1); h.actor.hurt(w.dmg, a, w.n); return h; }
  if (h.solid) {
    const o = h.solid.obj; Sfx.play(o.mat || 'pierre', h.point); Fx.burst(h.point, o.mat === 'bois' ? '#c98f4c' : '#a5aaab', 5, 3, .1);
    if (o.kind !== 'static') { const gain = o.kind === 'arbre' ? 14 : o.kind === 'piece' ? (o.world ? 7 : 0) : 11; if (gain) a.gain(o.mat, gain); hitObject(o, w.obj); if (o.kind === 'piece' && a.isPlayer) G.lastHitPiece = o; }
  } else if (h.terrain) Fx.burst(h.point, '#b8a070', 3, 2, .08);
  return h;
}

/* ---------- butin ---------- */
const WGEO = {}, IGEO = {};
function weaponGeo(id) {
  if (WGEO[id]) return WGEO[id];
  const S = '#3a4a50', L = '#8fa3a8', B = '#8a5a34', Y = '#ffd21f', R = '#e8452f', X = [Math.PI / 2, 0, 0];
  const g = { // le canon pointe vers -z
    outil: [[Cyl(.035, .035, .95, 6), R, [0, .3, 0]], [Box(.06, .07, .22), R, [0, .78, -.1]], [Box(.09, .03, .12), L, [0, .79, -.24], [.4, 0, 0]], [Cyl(.045, .045, .3, 6), S, [0, -.08, 0]]],
    cloueuse: [[Box(.13, .19, .5), Y, [0, .02, -.1]], [Box(.09, .13, .32), S, [0, .02, -.48]], [Cyl(.025, .025, .22, 6), L, [0, .03, -.72], X], [Box(.08, .22, .1), S, [0, -.16, .06], [.25, 0, 0]], [Cyl(.13, .13, .1, 12), S, [0, -.13, -.28], [0, 0, Math.PI / 2]], [Box(.07, .13, .3), B, [0, -.02, .28]]],
    crecelle: [[Box(.11, .15, .36), '#2f8f9d', [0, .02, -.08]], [Cyl(.1, .1, .12, 8), Y, [0, .02, -.3], X], [Cyl(.04, .04, .2, 6), S, [0, .02, -.44], X], [Box(.06, .3, .07), S, [0, -.2, -.12]], [Box(.07, .17, .08), B, [0, -.13, .08], [.3, 0, 0]]],
    tromblon: [[Box(.1, .13, .42), B, [0, -.02, .14], [-.12, 0, 0]], [Cyl(.055, .055, .6, 8), L, [0, .04, -.32], X], [Cyl(.05, .14, .2, 10), Y, [0, .04, -.7], [-Math.PI / 2, 0, 0]], [Box(.11, .08, .2), B, [0, -.03, -.34]]],
    harpon: [[Cyl(.045, .045, 1.05, 8), '#2f8f9d', [0, .02, -.35], X], [Box(.09, .16, .4), B, [0, -.03, .22]], [Cyl(.018, .018, .4, 5), L, [0, .02, -1], X], [new THREE.ConeGeometry(.06, .16, 4), L, [0, .02, -1.24], [-Math.PI / 2, 0, 0]], [Cyl(.05, .05, .3, 8), S, [0, .16, -.05], X], [Cyl(.1, .1, .07, 10), Y, [0, -.1, -.3], [0, 0, Math.PI / 2]]],
    fusee: [[Cyl(.11, .11, .55, 10), '#ff5a2f', [0, .05, -.25], X], [Cyl(.135, .135, .08, 10), S, [0, .05, -.52], X], [Box(.08, .24, .1), S, [0, -.14, .02], [.25, 0, 0]], [Box(.05, .1, .05), Y, [0, .2, -.1]]]
  }[id];
  return WGEO[id] = merge(g);
}
function itemGeo(it) {
  const k = it.type + (it.k || it.w?.id); if (IGEO[k]) return IGEO[k];
  if (it.type === 'weapon') return weaponGeo(it.w.id);
  if (it.type === 'ammo') return IGEO[k] = merge([[Box(.42, .28, .3), AMMO[it.k].c], [Box(.44, .07, .32), '#fbf6ea', [0, .13, 0]], [Box(.12, .12, .31), '#2c4148', [0, 0, .01]]]);
  if (it.type === 'mat') return IGEO[k] = it.k === 'bois' ? merge([0, 1, 2].map(i => [Box(.7, .09, .16), i % 2 ? '#c98f4c' : '#d9a45f', [0, i * .1, (i - 1) * .06], [0, i * .3, 0]])) : merge([[new THREE.DodecahedronGeometry(.2), '#9a9794'], [new THREE.DodecahedronGeometry(.15), '#85837f', [.24, -.04, .05]]]);
  return IGEO[k] = it.k === 'sardines' ? merge([[Box(.46, .15, .32), '#4fc3e8'], [Box(.4, .03, .26), '#e8f4f4', [0, .09, 0]], [Box(.22, .03, .07), '#e8452f', [0, .11, 0]]]) : merge([[Cyl(.12, .12, .42, 10), '#e8452f'], [Cyl(.09, .11, .12, 10), '#fbf6ea', [0, .26, 0]], [Cyl(.125, .125, .06, 10), '#fbf6ea', [0, 0, 0]]]);
}
const Loot = {
  init(scene) {
    this.scene = scene; this.items = new Set(); this.crates = new Set();
    this.mat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#ffffff', emissiveIntensity: .04 });
    this.ring = new THREE.RingGeometry(.42, .52, 20).rotateX(-Math.PI / 2);
    this.ringM = RARITY.map(r => new THREE.MeshBasicMaterial({ color: r.c, transparent: true, opacity: .85, side: THREE.DoubleSide }));
    this.crateGeo = merge([[Box(1.1, .55, .7), '#a86a34', [0, .28, 0]], [Cyl(.35, .35, 1.1, 12), '#c07d40', [0, .55, 0], [0, 0, Math.PI / 2]], [Box(.1, .95, .76), '#ffd21f', [-.36, .46, 0]], [Box(.1, .95, .76), '#ffd21f', [.36, .46, 0]], [Box(.2, .24, .1), '#fff3b0', [0, .5, .38]]]);
    this.dropGeo = merge([[Box(1.5, 1.2, 1.5), '#e8452f', [0, .6, 0]], [Box(1.56, .2, 1.56), '#fbf6ea', [0, .6, 0]], [Box(.3, 1.24, 1.56), '#fbf6ea', [0, .6, 0]], [Cyl(.4, .4, .2, 12), '#ffd21f', [0, 1.3, 0]]]);
    for (const [x, y, z] of World.crateSpots) this.crate(x, y, z);
    for (const p of POIS) for (let i = 0; i < 7; i++) { const a = rand(TAU), r = p.r * rand(.2, 1), x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r; if (World.height(x, z) > -.2 && !World.busy(x, z, .7)) this.drop(i < 4 ? this.randWeapon() : this.randSmall(), x, World.height(x, z), z); }
    for (let i = 0; i < 26; i++) { const a = rand(TAU), r = rand(30, 145), x = Math.cos(a) * r, z = Math.sin(a) * r; if (World.height(x, z) > -.2 && !World.busy(x, z, 1)) i % 3 ? this.drop(this.randSmall(), x, World.height(x, z), z) : this.crate(x, World.height(x, z), z); }
  },
  randWeapon(luck = 0) {
    const id = pick(['cloueuse', 'cloueuse', 'cloueuse', 'crecelle', 'crecelle', 'tromblon', 'tromblon', 'tromblon', 'harpon', 'fusee']), r = Math.random() + luck;
    const rar = r > .96 ? 3 : r > .82 ? 2 : r > .5 ? 1 : 0; return { type: 'weapon', w: { id, rar, mag: WEAPONS[id].mag } };
  },
  randSmall() {
    const r = Math.random();
    if (r < .4) { const k = pick(['clous', 'clous', 'plombs', 'harpons', 'fusees']); return { type: 'ammo', k, n: AMMO[k].q }; }
    if (r < .58) return { type: 'heal', k: 'sardines', n: 1 }; if (r < .76) return { type: 'heal', k: 'thermos', n: 1 };
    return { type: 'mat', k: pick(['bois', 'pierre']), n: 30 };
  },
  crate(x, y, z, sky) {
    const m = new THREE.Mesh(sky ? this.dropGeo : this.crateGeo, this.mat); m.castShadow = true; m.position.set(x, sky ? y + 70 : y, z); m.rotation.y = rand(TAU);
    this.scene.add(m); const c = { m, pos: m.position, sky, gy: y, crate: true }; this.crates.add(c);
    if (sky) { c.kite = new THREE.Mesh(kiteGeo('#ffd21f', '#e8452f'), this.mat); c.kite.position.y = 3.4; m.add(c.kite); }
    return c;
  },
  open(c) {
    if (c.gone) return; c.gone = true; this.crates.delete(c); this.scene.remove(c.m); Sfx.play('chest', c.pos); Fx.burst(c.pos, '#ffd21f', 14, 4, .14);
    const w = this.randWeapon(c.sky ? .5 : .12), ak = WEAPONS[w.w.id].ammo, out = [w, { type: 'ammo', k: ak, n: AMMO[ak].q }, { type: 'heal', k: pick(['sardines', 'thermos']), n: c.sky ? 2 : 1 }, { type: 'mat', k: pick(['bois', 'pierre']), n: 30 }];
    if (c.sky) out.push(this.randWeapon(.5));
    out.forEach((it, i) => { const a = i / out.length * TAU; this.drop(it, c.pos.x + Math.cos(a) * 1.05, c.pos.y, c.pos.z + Math.sin(a) * 1.05); });
  },
  drop(it, x, y, z) {
    const g = new THREE.Group(), m = new THREE.Mesh(itemGeo(it), this.mat); m.scale.setScalar(it.type === 'weapon' ? 1.25 : 1.1); m.position.y = .5; g.add(m);
    if (it.type === 'weapon') { const r = new THREE.Mesh(this.ring, this.ringM[it.w.rar]); r.position.y = .05; g.add(r); }
    g.position.set(x, y, z); this.scene.add(g); const o = { ...it, g, m, pos: g.position, t: rand(6), born: G.time }; this.items.add(o); return o;
  },
  take(o) { o.gone = true; this.items.delete(o); this.scene.remove(o.g); },
  /* Butin d'un joueur éliminé */
  spill(a) {
    const L = a.slots.filter(Boolean).map(w => ({ type: 'weapon', w }));
    for (const k in AMMO) if (a.isPlayer ? a.ammo[k] > 0 : a.slots.some(w => w && WEAPONS[w.id].ammo === k)) L.push({ type: 'ammo', k, n: a.isPlayer ? a.ammo[k] : AMMO[k].q });
    for (const k of ['bois', 'pierre']) if (a.mats[k] >= 5) L.push({ type: 'mat', k, n: Math.min(150, Math.round(a.mats[k])) });
    for (const k of ['sardines', 'thermos']) if (a.heals[k]) L.push({ type: 'heal', k, n: a.heals[k] });
    L.forEach((it, i) => { const t = i / L.length * TAU, x = a.pos.x + Math.cos(t) * 1.3, z = a.pos.z + Math.sin(t) * 1.3; this.drop(it, x, Math.max(a.pos.y, World.height(x, z)), z); });
  },
  tick(dt) {
    for (const o of this.items) {
      o.t += dt; o.m.rotation.y = o.t * 1.6; o.m.position.y = .5 + Math.sin(o.t * 2.4) * .08;
      const s = G.floorAt(o.pos.x, o.pos.z, o.pos.y, 0); if (o.pos.y > s + .05) o.pos.y = Math.max(s, o.pos.y - 9 * dt);
      o.g.visible = dist2(o.pos, G.camera.position) < 95;
    }
    for (const c of this.crates) {
      if (c.sky && c.pos.y > c.gy) { c.pos.y = Math.max(c.gy, c.pos.y - 6 * dt); if (c.pos.y <= c.gy) { c.m.remove(c.kite); Fx.burst(c.pos, '#fbf6ea', 12, 3); } }
      else if (!c.sky) { const s = G.floorAt(c.pos.x, c.pos.z, c.pos.y, 0); if (c.pos.y > s + .05) c.pos.y = Math.max(s, c.pos.y - 9 * dt); }
      c.m.visible = c.sky || dist2(c.pos, G.camera.position) < 110;
    }
  }
};
function kiteGeo(a, b) {
  const g = (pts, c) => { const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute([...pts, ...pts.slice(0, 3), ...pts.slice(6, 9), ...pts.slice(3, 6)], 3)); G.computeVertexNormals(); return [G, c]; };
  return merge([g([0, .5, -1.5, -1.9, 0, 0, 0, .55, 0], a), g([0, .5, -1.5, 0, .55, 0, 1.9, 0, 0], b), g([0, .55, 0, -1.9, 0, 0, 0, .1, 1.7], b), g([0, .55, 0, 0, .1, 1.7, 1.9, 0, 0], a),
    [Box(3.7, .05, .05), '#6d4a2d', [0, .12, 0]], [Cyl(.015, .015, 1.9, 4), '#fbf6ea', [-.45, -.75, 0], [0, 0, .5]], [Cyl(.015, .015, 1.9, 4), '#fbf6ea', [.45, -.75, 0], [0, 0, -.5]]]);
}
