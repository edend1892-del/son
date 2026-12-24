'use strict';
/* Marins : modèle, physique, inventaire. Le joueur et les bots partagent cette classe. */
const COATS = ['#ffd21f', '#e8452f', '#2f8f9d', '#f4efe2', '#3b6e4f', '#ff8fb0', '#5a86c4', '#ff8f4a', '#8a5a7a', '#a9d15a'];
const SKINS = ['#f2c9a5', '#d99f74', '#a8714a', '#7a4c30', '#f7d8bd'];
const NAMES = ['Bigorneau', 'Tante Yvonne', 'Moussaillon', 'La Mouette', 'Tourteau', 'Kouign', 'Gros Bulot', 'Crevette', 'Marée Basse', 'Loïck', 'Praline', 'Sel Fin', 'Cap’tain Galette', 'Maëlle', 'Vent Debout', 'Berniq', 'Le Homard', 'Filochard', 'Gwenn', 'Pieds Mouillés', 'Paulette', 'Embrun', 'Cabillaud', 'Noroît', 'Soizic', 'Bout-Dehors', 'Congre', 'Mamie Drisse', 'Tribord', 'Écoutille'];
let actorMat;

function sailorParts(coat, skin, n) {
  const dk = '#' + new THREE.Color(coat).multiplyScalar(.72).getHexString(), P = pick(['#24464e', '#3a3f4c', '#5b4636']), hatC = n % 3 === 1 ? '#fbf6ea' : coat;
  const body = [
    [Cyl(.23, .36, .74, 12), coat, [0, 1.02, 0]], [Cyl(.365, .375, .07, 12), dk, [0, .67, 0]], [Sph(.24), coat, [0, 1.36, 0], [0, 0, 0], [1.08, .55, .95]],
    [Box(.045, .62, .03), dk, [0, 1.04, -.29], [.16, 0, 0]], ...[0, 1, 2].map(i => [Sph(.028, 6, 5), '#fbf6ea', [.07, .85 + i * .17, -.33 + i * .035]]),
    [Cyl(.15, .17, .12, 10), n % 2 ? '#e8452f' : '#fbf6ea', [0, 1.46, 0]],
    [Sph(.19, 14, 10), skin, [0, 1.6, 0]], [Sph(.045, 6, 5), skin, [0, 1.59, -.19]], [Sph(.026, 6, 5), '#1d2a2e', [-.075, 1.64, -.168]], [Sph(.026, 6, 5), '#1d2a2e', [.075, 1.64, -.168]]
  ];
  if (n % 3 === 2) body.push([Sph(.205, 12, 8), '#24464e', [0, 1.68, .01], [0, 0, 0], [1, .72, 1]], [Cyl(.21, .21, .08, 12), '#e8452f', [0, 1.7, 0]], [Sph(.06, 6, 5), '#fbf6ea', [0, 1.85, 0]]); // bonnet
  else body.push([Cyl(.17, .21, .2, 12), hatC, [0, 1.79, 0]], [Sph(.17, 10, 6), hatC, [0, 1.87, 0], [0, 0, 0], [1, .45, 1]], [Cyl(.22, .36, .07, 14), hatC, [0, 1.71, .05], [.14, 0, 0], [1, 1, 1.15]]); // suroît
  if (n % 4 === 0) body.push([Sph(.15, 10, 7), '#d8d4cc', [0, 1.49, -.11], [0, 0, 0], [1, .8, .6]]); // barbe
  if (n % 4 === 3) body.push([Cyl(.2, .2, .13, 12), '#e8452f', [0, 1.05, .33], [Math.PI / 2, 0, 0]], [Cyl(.1, .1, .15, 12), '#fbf6ea', [0, 1.05, .33], [Math.PI / 2, 0, 0]]); // bouée
  const leg = [[Cyl(.105, .095, .42, 8), P, [0, -.2, 0]], [Cyl(.12, .11, .32, 8), '#ffd21f', [0, -.52, 0]], [Box(.19, .12, .32), '#ffd21f', [0, -.69, -.05]], [Box(.2, .04, .33), '#24464e', [0, -.74, -.05]]];
  if (coat === '#ffd21f') for (const q of leg.slice(1, 3)) q[1] = '#2f8f9d';
  const arm = s => [[Cyl(.075, .09, .5, 8), coat, [s * .22, -.03, -.22], [-1.2, s * -.25 * (s > 0 ? 1 : -1), s * .3]], [Sph(.075, 8, 6), skin, [s * .13, .05, -.5]]];
  return { body: merge(body), leg: merge(leg), arms: merge([...arm(1), ...arm(-1)]) };
}

class Actor {
  constructor(i, isPlayer) {
    this.isPlayer = isPlayer; this.id = i; this.pos = V3(); this.vel = V3(); this.yaw = 0; this.pitch = 0;
    this.hp = 100; this.shield = 0; this.alive = true; this.mode = 'plane'; this.height = 1.85; this.crouch = false; this.grounded = false;
    this.slots = [null, null, null, null]; this.cur = 0; // 0 = outil, 1..4 = armes
    this.mats = { bois: 0, pierre: 0 }; this.mat = 'bois'; this.ammo = { clous: 0, plombs: 0, harpons: 0, fusees: 0 }; this.heals = { sardines: 0, thermos: 0 };
    this.cool = 0; this.reloading = 0; this.healing = null; this.swing = 0; this.lastShot = -9; this.lastHurt = -9; this.walk = 0;
    this.stats = { kills: 0, dmg: 0, built: 0 };
    this.name = isPlayer ? 'Toi' : NAMES[i % NAMES.length]; this.coat = isPlayer ? '#ffd21f' : COATS[1 + i % (COATS.length - 1)];
    this.build3d(i);
  }
  build3d(i) {
    actorMat = actorMat || new THREE.MeshLambertMaterial({ vertexColors: true });
    const p = sailorParts(this.coat, SKINS[i % SKINS.length], this.isPlayer ? 3 : i), g = this.g = new THREE.Group(), M = geo => { const m = new THREE.Mesh(geo, actorMat); m.castShadow = true; return m; };
    this.body = M(p.body); this.legs = [M(p.leg), M(p.leg)]; this.legs.forEach((l, k) => l.position.set(k ? .13 : -.13, .77, 0));
    this.aim = new THREE.Group(); this.aim.position.set(0, 1.27, 0); this.arms = M(p.arms); this.gun = M(weaponGeo('outil')); this.gun.position.set(.12, .07, -.5); this.aim.add(this.arms, this.gun);
    this.kite = M(kiteGeo(this.coat, '#fbf6ea')); this.kite.position.y = 3.3; this.kite.visible = false;
    g.add(this.body, ...this.legs, this.aim, this.kite); g.rotation.order = 'YXZ'; G.scene.add(g); g.visible = false;
  }
  get weapon() { return this.cur ? this.slots[this.cur - 1] : null; }
  eye(out = V3()) { return out.set(this.pos.x, this.pos.y + this.height - .27, this.pos.z); }
  muzzle() { const f = forward(this.yaw, this.pitch), y = this.pos.y + this.height - .5; return V3(this.pos.x + f.x * .9 + Math.cos(this.yaw) * .14, y + f.y * .9, this.pos.z + f.z * .9 - Math.sin(this.yaw) * .14); }
  gain(mat, n) { this.mats[mat] = Math.min(500, this.mats[mat] + n); if (this.isPlayer) UI.gain(mat, n); }
  equip(i) { if (i && !this.slots[i - 1]) return; if (i !== this.cur) { this.cur = i; this.reloading = 0; this.cool = Math.max(this.cool, .22); } this.healing = null; }

  reload() {
    const w = this.weapon; if (!w || this.reloading) return; const d = WEAPONS[w.id];
    if (w.mag >= d.mag || (this.isPlayer && !this.ammo[d.ammo])) return; this.reloading = d.reload; Sfx.play('reload', this.pos);
  }
  startHeal(k) {
    if (this.healing || !this.heals[k] || (k === 'sardines' ? this.hp >= 100 : this.shield >= 100)) return false;
    this.healing = { k, t: 2.4 }; this.reloading = 0; return true;
  }
  /* Ramasse un objet ; renvoie faux si ce n'est pas possible. */
  pickup(o) {
    if (o.type === 'weapon') {
      let i = this.slots.indexOf(null);
      if (i < 0) { i = this.cur ? this.cur - 1 : 0; const old = this.slots[i]; Loot.drop({ type: 'weapon', w: old }, this.pos.x, this.pos.y, this.pos.z); }
      this.slots[i] = o.w; if (this.isPlayer) this.ammo[WEAPONS[o.w.id].ammo] += Math.ceil(WEAPONS[o.w.id].mag * .5) + 1; if (!this.cur || this.cur === i + 1) { this.cur = i + 1; this.reloading = 0; }
    } else if (o.type === 'ammo') this.ammo[o.k] += o.n;
    else if (o.type === 'mat') this.gain(o.k, o.n);
    else { if (this.heals[o.k] >= 5) return false; this.heals[o.k] = Math.min(5, this.heals[o.k] + o.n); }
    Loot.take(o); Sfx.play('pickup', this.pos); return true;
  }
  hurt(n, src, how, head, raw) {
    if (!this.alive || G.state === 'menu') return; n = Math.max(1, Math.round(n));
    if (src && src !== this && !src.isPlayer && !this.isPlayer) n = Math.max(1, Math.round(n * .36)); // les bots se ménagent entre eux
    if (src && src !== this && !src.isPlayer && this.isPlayer) n = Math.max(1, Math.round(n * G.diff.dmg));
    let s = 0; if (!raw) { s = Math.min(this.shield, n); this.shield -= s; } this.hp -= n - s;
    if (src && src !== this) { this.lastSrc = src; this.lastHurt = G.time; src.stats.dmg += n; if (src.isPlayer) { UI.number(this, n, head, s > 0); Sfx.play(head ? 'head' : 'hit'); } }
    if (this.isPlayer) { UI.hurt(src && src !== this ? src.pos : null, raw); if (!raw) Sfx.play('hurt'); if (this.healing && !raw) this.healing = null; }
    if (this.hp <= 0) this.die(src, how);
  }
  die(src, how) {
    this.alive = false; this.hp = 0; this.healing = null; Loot.spill(this); this.g.visible = false; this.rank = G.actors.filter(a => a.alive).length + 1;
    Fx.burst(V3(this.pos.x, this.pos.y + 1, this.pos.z), this.coat, 22, 5, .2); Fx.burst(V3(this.pos.x, this.pos.y + 1, this.pos.z), '#fbf6ea', 10, 4, .15);
    if (src && src !== this) { src.stats.kills++; if (src.isPlayer) { Sfx.play('kill'); UI.toast(`${this.name} à l’eau !`); } }
    UI.feed(src, this, how); G.onDeath(this, src);
  }

  /* ---------- physique ---------- */
  move(wx, wz, speed, jump, dt) {
    const p = this.pos, v = this.vel;
    if (this.mode === 'fall' || this.mode === 'glide') {
      const gl = this.mode === 'glide', sp = gl ? 13 : 17, k = 1 - Math.exp(-2.2 * dt);
      v.x += (wx * sp - v.x) * k; v.z += (wz * sp - v.z) * k; v.y += ((gl ? -6.5 : -24) - v.y) * (1 - Math.exp(-(gl ? 5 : 1.5) * dt));
      p.addScaledVector(v, dt); const h = this.floor(p.x, p.z, p.y + 1);
      if (!gl && p.y - Math.max(h, SEA) < 24) { this.mode = 'glide'; Sfx.play('jump', p); }
      this.pushOut(); if (p.y <= Math.max(h, SEA - .9)) { p.y = Math.max(h, SEA - .9); this.mode = 'ground'; v.set(0, 0, 0); if (this.isPlayer) UI.toast('Trouve une arme !'); }
      return;
    }
    const n = Math.max(1, Math.ceil(Math.max(speed, Math.abs(v.y)) * dt / .22)), h = dt / n;
    const swim = p.y < SEA - .7; if (swim) speed *= .55;
    const k = 1 - Math.exp(-(this.grounded ? 14 : 4) * dt); v.x += (wx * speed - v.x) * k; v.z += (wz * speed - v.z) * k;
    if (jump && (this.grounded || swim)) { v.y = swim ? 6 : 8.3; this.grounded = false; Sfx.play('jump', p); }
    for (let i = 0; i < n; i++) {
      const ox = p.x, oz = p.z;
      p.x += v.x * h; if (this.slopeBlocked()) { p.x = ox; v.x = 0; }
      p.z += v.z * h; if (this.slopeBlocked()) { p.z = oz; v.z = 0; }
      this.pushOut();
      const was = this.grounded, vy0 = v.y; v.y -= 22 * h;
      if (v.y > 0) { const c = this.ceil(); if (p.y + this.height + v.y * h > c) { v.y = 0; p.y = Math.min(p.y, c - this.height); } }
      p.y += v.y * h; const g = this.floor(p.x, p.z, p.y + (was ? .1 : 0));
      if (p.y <= g || (was && v.y <= 0 && p.y - g < .45)) {
        if (!was && vy0 < -17.5) this.hurt((-vy0 - 16) * 7, null, 'une chute', false, true);
        p.y = g; v.y = 0; this.grounded = true;
      } else this.grounded = false;
      if (p.y < SEA - 1) { p.y = SEA - 1; v.y = 0; this.grounded = true; }
    }
    p.x = clamp(p.x, -HALF + 4, HALF - 4); p.z = clamp(p.z, -HALF + 4, HALF - 4);
  }
  floor(x, z, y) { return G.floorAt(x, z, y, .24); }
  ceil() { let c = Infinity; const p = this.pos; World.near(p.x, p.z, .4, s => { if (s.t === 'box' && s.y0 >= p.y + this.height - .3 && World.inXZ(s, p.x, p.z, .2)) c = Math.min(c, s.y0); else if (s.t === 'ramp' && World.inXZ(s, p.x, p.z)) { const y = World.surf(s, p.x, p.z) - .15; if (y >= p.y + this.height - .3) c = Math.min(c, y); } }); return c; }
  slopeBlocked() {
    let b = false; const p = this.pos;
    World.near(p.x, p.z, .1, s => { if ((s.t === 'ramp' || s.t === 'cone') && World.inXZ(s, p.x, p.z)) { const y = World.surf(s, p.x, p.z); if (y > p.y + STEPH && y - .25 < p.y + this.height - .1) b = true; } });
    return b;
  }
  pushOut() {
    const p = this.pos, r = .4;
    World.near(p.x, p.z, r, s => {
      if (s.y1 <= p.y + STEPH || s.y0 >= p.y + this.height - .1) return;
      if (s.t === 'cyl') { const dx = p.x - s.x, dz = p.z - s.z, d = Math.hypot(dx, dz), R = s.r + r; if (d < R) { const k = d > .001 ? R / d : 1; p.x = s.x + (d > .001 ? dx * k : R); p.z = s.z + dz * k; this.blocked = s; } return; }
      if (s.t !== 'box') return;
      const cx = clamp(p.x, s.x0, s.x1), cz = clamp(p.z, s.z0, s.z1), dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
      if (d2 >= r * r) return;
      if (d2 > 1e-8) { const d = Math.sqrt(d2); p.x = cx + dx / d * r; p.z = cz + dz / d * r; }
      else {
        const L = p.x - s.x0, R = s.x1 - p.x, T = p.z - s.z0, B = s.z1 - p.z, m = Math.min(L, R, T, B); if (m > .8) return;
        if (m === L) p.x = s.x0 - r; else if (m === R) p.x = s.x1 + r; else if (m === T) p.z = s.z0 - r; else p.z = s.z1 + r;
      }
      this.blocked = s;
    });
  }

  tick(dt) {
    this.cool -= dt; this.swing = Math.max(0, this.swing - dt * 3.2);
    if (this.reloading > 0 && (this.reloading -= dt) <= 0) {
      const w = this.weapon; this.reloading = 0;
      if (w) { const d = WEAPONS[w.id], need = d.mag - w.mag, got = this.isPlayer ? Math.min(need, this.ammo[d.ammo]) : need; w.mag += got; if (this.isPlayer) this.ammo[d.ammo] -= got; }
    }
    if (this.healing && (this.healing.t -= dt) <= 0) { const k = this.healing.k; this.healing = null; this.heals[k]--; if (k === 'sardines') this.hp = Math.min(100, this.hp + 40); else this.shield = Math.min(100, this.shield + 50); Sfx.play('heal', this.pos); }
    this.animate(dt);
  }
  animate(dt) {
    const g = this.g, sp = Math.hypot(this.vel.x, this.vel.z), air = this.mode !== 'ground';
    g.visible = this.alive && this.mode !== 'plane' && !this.hidden; if (!g.visible) return;
    g.position.copy(this.pos); g.rotation.y = this.yaw;
    const target = this.crouch ? 1.35 : 1.85; this.height += (target - this.height) * Math.min(1, dt * 14);
    const cr = (1.85 - this.height) / .5; this.kite.visible = this.mode === 'glide'; g.rotation.x = this.mode === 'fall' ? -1.15 : 0;
    const fwd = -(this.vel.x * Math.sin(this.yaw) + this.vel.z * Math.cos(this.yaw)), old = this.walk;
    this.walk += sp * dt * 1.75 * (fwd < -.5 ? -1 : 1);
    if (this.grounded && !air && sp > 2 && Math.floor(old / Math.PI) !== Math.floor(this.walk / Math.PI)) Sfx.play('step', this.pos);
    const amp = air ? .15 : this.grounded ? Math.min(.85, sp * .13) : .5, s = Math.sin(this.walk);
    this.legs[0].rotation.x = s * amp + cr * .7; this.legs[1].rotation.x = -s * amp + cr * -.4;
    if (air) { this.legs[0].rotation.x = Math.sin(G.time * 3) * .2; this.legs[1].rotation.x = -Math.sin(G.time * 3) * .2; }
    const bob = air ? 0 : Math.abs(Math.cos(this.walk)) * .05 * Math.min(1, sp / 5);
    this.legs.forEach(l => l.position.y = .77 - cr * .26); this.body.position.y = bob - cr * .42; this.body.rotation.x = clamp(-fwd * .018, -.14, .1) - cr * .15;
    this.aim.position.y = 1.27 + bob - cr * .42;
    const w = this.weapon, id = this.healing ? null : w ? w.id : 'outil', kick = clamp(1 - (G.time - this.lastShot) * 9, 0, 1);
    if (id !== this.gunId) { this.gunId = id; this.gun.visible = !!id; if (id) this.gun.geometry = weaponGeo(id); }
    if (this.mode === 'glide') this.aim.rotation.x = 1.35;
    else if (id === 'outil') { this.aim.rotation.x = this.pitch * .6 - .1 + Math.sin(this.swing * Math.PI) * .9 - (this.swing > .7 ? 0 : this.swing * 1.5); }
    else this.aim.rotation.x = this.healing ? .55 + Math.sin(G.time * 9) * .08 : this.reloading ? -.45 : this.pitch + kick * .06;
    this.aim.position.z = kick * .09;
  }
}
