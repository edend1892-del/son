'use strict';
/* Boucle principale, caméra et commandes. */
const G = {
  state: 'load', actors: [], time: 0, timers: [], camera: null, player: null, view: null, build: null, ads: 0, bloom: 0, camYaw: 0, planeT: 0, diff: DIFFS.normal,
  touch: matchMedia('(pointer:coarse)').matches && !matchMedia('(pointer:fine)').matches,
  keys: {}, mouse: { l: false, r: false }, stick: { x: 0, y: 0 },

  after(t, f) { this.timers.push({ t: this.time + t, f }); },
  /* Surface la plus haute accessible sous (ou juste au-dessus de) la hauteur y. */
  floorAt(x, z, y, m) {
    let g = World.height(x, z);
    World.near(x, z, Math.max(.05, m), s => {
      if (s.t === 'ramp' || s.t === 'cone') { if (World.inXZ(s, x, z)) { const q = World.surf(s, x, z); if (q <= y + STEPH && q > g) g = q; } }
      else if (s.y1 > g && s.y1 <= y + STEPH && (s.t === 'box' ? World.inXZ(s, x, z, m) : Math.hypot(x - s.x, z - s.z) < s.r + m * .5)) g = s.y1;
    });
    return g;
  },

  init() {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance' });
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; this.dpr = Math.min(devicePixelRatio, this.touch ? 1.5 : 2);
    this.camera = new THREE.PerspectiveCamera(70, 1, .1, 1000); this.camera.rotation.order = 'YXZ';
    addEventListener('resize', () => this.resize()); this.resize(); document.body.classList.toggle('touch', this.touch); UI.init(); this.bind(); this.setup(true);
    $('play').disabled = false; $('play').textContent = 'Embarquer'; this.last = performance.now(); requestAnimationFrame(t => this.frame(t));
  },
  resize() { this.renderer.setPixelRatio(this.dpr); this.renderer.setSize(innerWidth, innerHeight, false); this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix(); },

  /* Construit une partie neuve. */
  setup(menu) {
    if (this.scene) this.scene.traverse(o => { if (o.isInstancedMesh) o.dispose(); });
    const s = this.scene = new THREE.Scene(); this.timers = []; this.actors = []; this.time = 0; this.build = null; this.over = false; this.lastHitPiece = null;
    this.hemi = new THREE.HemisphereLight('#dff3f5', '#b39a78', 1.5); this.sun = new THREE.DirectionalLight('#ffe6bd', 2.5); const S = this.sun.shadow; this.sun.castShadow = true;
    S.mapSize.set(2048, 2048); Object.assign(S.camera, { left: -58, right: 58, top: 58, bottom: -58, near: 1, far: 260 }); S.bias = -.0006; S.normalBias = .05; s.add(this.hemi, this.sun, this.sun.target);
    s.fog = new THREE.Fog('#ffe3bd', 90, 480); this.calm = [new THREE.Color('#f3dcbd'), new THREE.Color('#234249')];
    World.init(s); Fx.init(s); Loot.init(s); Storm.init(s); this.makePlane(s);
    this.diff = DIFFS[UI.choice('diff')]; const n = menu ? 0 : +UI.choice('nb');
    this.player = this.view = new Actor(0, true); this.actors.push(this.player); for (let i = 1; i <= n; i++) this.actors.push(new Bot(i));
    const names = NAMES.slice().sort(() => Math.random() - .5); this.actors.slice(1).forEach((a, i) => a.name = names[i % names.length]);
    this.hud(!menu); this.state = menu ? 'menu' : 'play'; $('menu').hidden = !menu; $('end').hidden = $('pause').hidden = true; $('bigmap').hidden = true; UI.reset();
    if (menu) { const p = this.player, L = POIS[0]; p.mode = 'ground'; p.pos.set(L.x + 9, 0, L.z + 17); p.pos.y = World.height(p.pos.x, p.pos.z); p.yaw = Math.PI + .5; p.slots[0] = { id: 'cloueuse', rar: 3, mag: 28 }; p.cur = 1; p.grounded = true; }
    else { this.camYaw = Math.atan2(-(this.planeB.x - this.planeA.x), -(this.planeB.z - this.planeA.z)); this.camPitch = -.35; UI.toast('Choisis ton point de chute'); }
  },
  hud(on) { $('hud').hidden = !on; $('touch').hidden = !(on && this.touch); },
  makePlane(s) {
    const g = merge([[Cyl(1.1, 1.1, 7, 14), '#ffd21f', [0, 0, 0], [Math.PI / 2, 0, 0]], [Sph(1.1, 14, 10), '#ffd21f', [0, 0, -3.5], [0, 0, 0], [1, 1, 1.3]], [Cyl(1.08, .3, 4, 12), '#ffd21f', [0, .3, 5.4], [Math.PI / 2 - .08, 0, 0]], [Box(15, .22, 2.3), '#fbf6ea', [0, 1.5, -.8]], [Box(2.6, .24, 2.34), '#e8452f', [6.3, 1.5, -.8]], [Box(2.6, .24, 2.34), '#e8452f', [-6.3, 1.5, -.8]], [Box(5, .16, 1.2), '#fbf6ea', [0, .7, 7]], [Box(.16, 2.3, 1.4), '#e8452f', [0, 1.6, 7]],
      ...[-2.3, 2.3].flatMap(x => [[Cyl(.42, .42, 5.4, 10), '#2f8f9d', [x, -2, -.8], [Math.PI / 2, 0, 0]], [Sph(.42, 10, 7), '#2f8f9d', [x, -2, -3.5]], [Cyl(.07, .07, 2.2, 5), '#24464e', [x * .75, -1, -1.6], [0, 0, x > 0 ? .55 : -.55]], [Cyl(.07, .07, 2.2, 5), '#24464e', [x * .75, -1, .4], [0, 0, x > 0 ? .55 : -.55]]]), [Box(1.7, .7, 1.4), '#24464e', [0, .75, -2.4]]]);
    const m = this.plane = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true })); this.prop = new THREE.Mesh(merge([[Box(3.4, .18, .08), '#24464e'], [Sph(.24), '#e8452f']]), m.material); this.prop.position.z = -5; m.add(this.prop); s.add(m);
    const a = rand(TAU), o = rand(-45, 45), c = Math.cos(a), q = Math.sin(a); this.planeA = V3(-c * 215 - q * o, 82, -q * 215 + c * o); this.planeB = V3(c * 215 - q * o, 82, q * 215 + c * o); this.planeT = 0; m.rotation.y = Math.atan2(-c, -q); m.position.copy(this.planeA);
  },
  setMood(k, flash) { const f = this.scene.fog; f.color.lerpColors(this.calm[0], this.calm[1], k); f.near = lerp(90, 8, k); f.far = lerp(480, 120, k); World.seaU.fogC.value.copy(f.color).convertLinearToSRGB(); this.sun.intensity = lerp(2.5, .35, k) + flash * 1.2; this.hemi.intensity = lerp(1.5, .95, k) + flash; this.hemi.color.set(k > .5 ? '#a9cdd2' : '#dff3f5'); },

  onDeath(a, src) {
    const left = this.actors.filter(x => x.alive); if (a.isPlayer) { this.build = null; Build.ghost.visible = false; this.view = src && src.alive && src !== a ? src : left[0] || a; Sfx.play('lose'); this.later(1300, () => { UI.end(false); this.free(); }); }
    else if (this.view === a) this.view = src && src.alive ? src : left[0] || a;
    if (left.length <= 1 && !this.over) { this.over = true; $('watch').hidden = true; if (left[0]?.isPlayer) { Sfx.play('win'); this.later(1500, () => { UI.end(true); this.free(); }); } else if (!a.isPlayer) UI.toast(left[0] ? `${left[0].name} remporte la traversée` : 'Personne n’est resté à flot'), this.later(2500, () => { UI.end(false); this.free(); }); }
  },
  later(ms, f) { const s = this.scene; setTimeout(() => { if (this.scene === s && this.state !== 'menu') f(); }, ms); },
  free() { this.mouse.l = this.mouse.r = false; if (document.pointerLockElement) document.exitPointerLock(); },
  lock() { if (this.touch) return; try { const q = $('view').requestPointerLock(); q?.catch?.(() => {}); } catch (e) {} },
  play() { Sfx.init(); const b = $('play'); b.disabled = true; b.textContent = 'Décollage…'; this.lock(); setTimeout(() => { this.setup(false); b.disabled = false; b.textContent = 'Embarquer'; this.last = performance.now(); }, 40); },
  pause(on) { if (on && this.state === 'play' && $('end').hidden) { this.state = 'pause'; $('pause').hidden = false; this.keys = {}; this.free(); } else if (!on && this.state === 'pause') { this.state = 'play'; $('pause').hidden = true; Sfx.init(); this.lock(); } },

  /* ---------- commandes ---------- */
  bind() {
    const down = e => {
      if (e.code === 'Tab' || (e.code === 'Space' && this.state === 'play')) e.preventDefault(); if (e.repeat) return;
      if (e.code === 'Escape') { if (!document.pointerLockElement) this.pause(this.state === 'play'); return; }
      this.keys[e.code] = true; if (this.state === 'play') this.press(e.code);
    };
    addEventListener('keydown', down); addEventListener('keyup', e => { this.keys[e.code] = false; }); addEventListener('blur', () => { this.keys = {}; this.mouse.l = this.mouse.r = false; });
    document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement) this.locked = true; else if (this.locked) { this.locked = false; if (this.player.alive && !this.over) this.pause(true); } });
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.pause(true); }); addEventListener('contextmenu', e => e.preventDefault());
    const v = $('view');
    v.addEventListener('mousedown', e => { if (this.state !== 'play' || this.touch) return; if (!document.pointerLockElement && $('end').hidden) this.lock(); if (e.button === 0) { this.mouse.l = true; this.click = true; } if (e.button === 2) { if (this.build) this.swapMat(); else this.mouse.r = true; } });
    addEventListener('mouseup', e => { if (e.button === 0) this.mouse.l = false; if (e.button === 2) this.mouse.r = false; });
    addEventListener('mousemove', e => { if (this.state === 'play' && !this.touch && Math.abs(e.movementX) < 400) this.look(e.movementX * .0023, e.movementY * .0023); });
    addEventListener('wheel', e => { if (this.state !== 'play') return; const d = e.deltaY > 0 ? 1 : -1, p = this.player; if (this.build) { const i = PIECES.findIndex(q => q[0] === this.build); this.build = PIECES[(i + d + 4) % 4][0]; return; } for (let i = 1, c = p.cur; i <= 5; i++) { c = (c + d + 5) % 5; if (!c || p.slots[c - 1]) { p.equip(c); break; } } }, { passive: true });
    $('play').onclick = () => this.play(); $('again').onclick = () => this.play(); $('resume').onclick = () => this.pause(false);
    $('quit').onclick = $('home').onclick = () => { this.free(); this.setup(true); }; $('watch').onclick = () => { $('end').hidden = true; this.watching = true; };
    // tactile
    $('hud').addEventListener('pointerdown', e => { const s = e.target.closest('[data-s]')?.dataset.s; if (!s) return; const p = this.player; if (s[0] === 'b') this.build = PIECES[+s[1]][0]; else if (s[0] === 'h') p.startHeal(['sardines', 'thermos'][+s[1]]); else if (s === 'm') this.swapMat(); else p.equip(+s); });
    let look = null; const st = $('stick'), kn = st.firstElementChild;
    v.addEventListener('pointerdown', e => { if (e.pointerType === 'touch' && !look) look = { id: e.pointerId, x: e.clientX, y: e.clientY }; });
    addEventListener('pointermove', e => { if (look && e.pointerId === look.id) { if (this.state === 'play') this.look((e.clientX - look.x) * .006, (e.clientY - look.y) * .006); look.x = e.clientX; look.y = e.clientY; } });
    for (const n of ['pointerup', 'pointercancel']) addEventListener(n, e => { if (look && e.pointerId === look.id) look = null; });
    const mv = e => { const b = st.getBoundingClientRect(); let x = (e.clientX - b.left) / b.width * 2 - 1, y = (e.clientY - b.top) / b.height * 2 - 1; const L = Math.max(1, Math.hypot(x, y)); this.stick = { x: x / L, y: y / L }; kn.style.transform = `translate(${x / L * 38}px,${y / L * 38}px)`; };
    st.onpointerdown = e => { st.setPointerCapture(e.pointerId); st.onpointermove = mv; mv(e); }; st.onpointerup = st.onpointercancel = () => { st.onpointermove = null; this.stick = { x: 0, y: 0 }; kn.style.transform = ''; };
    for (const b of document.querySelectorAll('#touch button')) {
      const k = b.dataset.k; b.onpointerdown = e => { e.preventDefault(); if (k === 'fire') { this.mouse.l = this.click = true; look = look || { id: e.pointerId, x: e.clientX, y: e.clientY }; } if (k === 'aim') this.mouse.r = !this.mouse.r; if (k === 'jump') { this.keys.Space = true; this.press('Space'); } if (k === 'reload') this.press('KeyR'); if (k === 'use') this.press('KeyE'); if (k === 'build') this.press('KeyQ'); if (k === 'pause') this.pause(true); };
      b.onpointerup = b.onpointercancel = b.onpointerleave = () => { if (k === 'fire') this.mouse.l = false; if (k === 'jump') this.keys.Space = false; };
    }
  },
  look(x, y) { const s = (UI.save.sens || 1) * (1 - this.ads * (this.player.weapon?.id === 'harpon' ? .72 : .35)); this.camYaw -= x * s; this.camPitch = clamp(this.camPitch - y * s, -1.45, 1.35); },
  swapMat() { const p = this.player; p.mat = p.mat === 'bois' ? 'pierre' : 'bois'; },
  press(c) {
    const p = this.player; if (c === 'Tab') { $('bigmap').hidden = !$('bigmap').hidden; return; } if (!p.alive) return;
    if (p.mode === 'plane') { if (c === 'Space') this.jumpOut(p); return; }
    if (p.mode === 'fall' && c === 'Space') { p.mode = 'glide'; return; } if (p.mode !== 'ground') return;
    const q = { KeyF: 'wall', KeyX: 'floor', KeyV: 'ramp', KeyG: 'cone' }[c]; if (q) { this.build = q; p.healing = null; return; }
    if (c === 'KeyQ') { this.build = this.build ? null : 'wall'; p.healing = null; return; }
    if (/^Digit[1-7]$/.test(c)) { const n = +c[5]; if (this.build && n < 5) { this.build = PIECES[n - 1][0]; return; } if (n > 5) { this.build = null; p.startHeal(n === 6 ? 'sardines' : 'thermos'); return; } this.build = null; p.equip(n - 1); }
    if (c === 'KeyR') p.reload(); if (c === 'KeyC') p.crouch = !p.crouch; if (c === 'KeyE') this.use();
    if (c === 'KeyB') { const h = this.aimHit(8); if (h.solid?.obj.kind === 'piece' && h.solid.obj.type === 'wall' && !h.solid.obj.world) Build.cycle(h.solid.obj); }
  },
  jumpOut(p) { p.mode = 'fall'; p.pos.copy(this.plane.position).y -= 3; p.vel.set(0, -5, 0); Sfx.play('jump'); UI.toast(this.touch ? 'Le cerf-volant s’ouvre tout seul' : 'Espace : ouvrir le cerf-volant'); },
  /* Objet ou coffre à portée, le plus proche du regard. */
  usable() {
    const p = this.player, f = forward(this.camYaw, this.camPitch); let b = null, bs = 1e9;
    const t = (o, crate) => { const d = V3(o.pos.x - p.pos.x, o.pos.y - p.pos.y, o.pos.z - p.pos.z), L = d.length(); if (L > (crate ? 3 : 2.6)) return; const s = L - d.normalize().dot(f) * 1.2 - (crate ? .5 : 0); if (s < bs) { bs = s; b = o; } };
    for (const c of Loot.crates) t(c, true); for (const o of Loot.items) if (o.type === 'weapon') t(o); return b;
  },
  use() { const o = this.usable(); if (!o) return; if (o.crate) Loot.open(o); else this.player.pickup(o); },
  aimHit(max = 340) { const f = forward(this.camYaw, this.camPitch), o = this.camera.position.clone().addScaledVector(f, this.camDist || 0); return World.ray(o, f, max, { ignore: this.player }); },

  control(dt) {
    const p = this.player, K = this.keys; let x = (K.KeyD || K.ArrowRight ? 1 : 0) - (K.KeyA || K.ArrowLeft ? 1 : 0) + this.stick.x, z = (K.KeyW || K.ArrowUp ? 1 : 0) - (K.KeyS || K.ArrowDown ? 1 : 0) - this.stick.y;
    const L = Math.hypot(x, z); if (L > 1) { x /= L; z /= L; } const s = Math.sin(this.camYaw), c = Math.cos(this.camYaw), wx = -s * z + c * x, wz = -c * z - s * x;
    p.yaw = this.camYaw; p.pitch = this.camPitch;
    if (p.mode === 'plane') { p.pos.copy(this.plane.position); this.hint = this.touch ? 'Saut : quitter l’hydravion' : `<kbd>${label('Space')}</kbd> Sauter de l’hydravion`; if (this.planeT >= .97) this.jumpOut(p); p.tick(dt); return; }
    const aim = this.mouse.r && !this.build && p.cur > 0 && p.mode === 'ground' && !p.reloading, run = (K.ShiftLeft || K.ShiftRight || Math.hypot(this.stick.x, this.stick.y) > .92) && z > .3 && !aim && !p.crouch && !p.healing;
    this.ads += ((aim ? 1 : 0) - this.ads) * Math.min(1, dt * 14); if (run && p.crouch) p.crouch = false;
    p.move(wx, wz, p.healing ? 2.6 : aim ? 3.4 : p.crouch ? 3 : run ? 8.2 : 5.8, !!K.Space, dt); if (K.Space && p.crouch) p.crouch = false;
    p.tick(dt); this.hint = ''; this.aimObj = null;
    if (p.mode !== 'ground') { this.click = false; return; }
    for (const o of Loot.items) if (dist2(o.pos, p.pos) < 1.7 && Math.abs(o.pos.y - p.pos.y) < 1.8 && G.time - o.born > .5 && (o.type !== 'weapon' || p.slots.includes(null))) p.pickup(o);
    const u = this.usable(); if (u) this.hint = (this.touch ? '' : `<kbd>${label('KeyE')}</kbd> `) + (u.crate ? u.sky ? 'Ouvrir le ravitaillement' : 'Ouvrir le coffre' : `Prendre : ${WEAPONS[u.w.id].n} <span style="color:${RARITY[u.w.rar].c}">${rarName(u.w)}</span>`);
    const w = p.weapon, W = WEAPONS[w ? w.id : 'outil'], base = W.spread || 0, sp = Math.hypot(p.vel.x, p.vel.z); this.kick = Math.max(0, (this.kick || 0) - dt * .12);
    this.bloom = base * (W.pellets ? 1 : (1 - this.ads * .65) * (1 + sp * .16 + (p.grounded ? 0 : 1.5)) * (p.crouch ? .75 : 1)) + (W.pellets ? 0 : this.kick) + (w?.id === 'harpon' && this.ads < .8 ? .035 : 0);
    if (this.build) {
      Build.showGhost(p, this.build); if (this.mouse.l && p.cool <= 0) { const r = Build.tryPlace(p, this.build); if (r === 'pauvre') { if (this.click) { UI.toast('Plus de matériaux : casse un arbre'); Sfx.play('empty'); } } else if (r) p.cool = .13; } this.click = false; return;
    }
    Build.ghost.visible = false; const h = this.aimHit(w ? 60 : 6), so = h.solid?.obj; if (so && so.kind !== 'static' && h.dist < (w ? 30 : 4)) this.aimObj = so;
    if (this.mouse.l && p.cool <= 0 && !p.reloading) {
      const f = forward(this.camYaw, this.camPitch);
      if (p.healing) { if (this.click) p.healing = null; }
      else if (!w) { p.cool = 1 / W.rate; this.swing(p, f, W.range); }
      else if (W.auto || this.click) {
        if (w.mag > 0) {
          w.mag--; p.cool = 1 / W.rate; const m = p.muzzle(), far = this.aimHit(W.range), d = far.point.clone().sub(m), near = d.length() < 1.5; if (near) d.copy(f); d.normalize();
          fireWeapon(p, w.id, w.rar, near ? p.eye() : m, d, m, this.bloom); this.camPitch = Math.min(1.35, this.camPitch + W.kick * (1 - this.ads * .35)); this.camYaw += gauss() * W.kick * .35; this.kick = Math.min(.035, this.kick + (W.auto ? .006 : 0));
          if (w.mag === 0) this.after(.25, () => p.weapon === w && p.reload());
        } else if (p.ammo[W.ammo]) p.reload(); else if (this.click) { Sfx.play('empty'); UI.toast(`Plus de ${AMMO[W.ammo].n.toLowerCase()}`); }
      }
    }
    this.click = false;
  },

  /* Outil : ce que vise le réticule, sinon ce qui est juste devant le marin. */
  swing(p, f, r) { const o = this.camera.position.clone().addScaledVector(f, this.camDist * .9), h = World.ray(o, f, r + .3, { ignore: p }), hit = q => q.actor || q.solid; swingTool(p, hit(h) || !hit(World.ray(p.eye(), f, r, { ignore: p })) ? o : p.eye(), f, r + .3); },

  cam(dt) {
    const c = this.camera, p = this.view;
    if (this.state === 'menu') { const q = this.player, a = 2.62 + Math.sin(performance.now() / 5200) * .1; q.yaw = Math.PI + .55; c.position.set(q.pos.x + Math.sin(a) * 6.4 + 1, q.pos.y + 1.5, q.pos.z - Math.cos(a) * 6.4); c.fov = 62; c.updateProjectionMatrix(); const wide = innerWidth > 860 ? 2.3 : 0; c.lookAt(q.pos.x - wide + (innerWidth > 860 ? .2 : 0), q.pos.y + 3, q.pos.z); return; }
    if (!p.isPlayer) { this.camYaw += angDiff(p.yaw, this.camYaw) * Math.min(1, dt * 3); this.camPitch += (-.18 - this.camPitch) * dt * 3; this.ads = 0; }
    if (p.mode === 'plane') { const f = forward(this.camYaw, this.camPitch); c.position.copy(this.plane.position).addScaledVector(f, -24).add(V3(0, 4, 0)); c.rotation.set(this.camPitch, this.camYaw, 0); this.fov(70); return; }
    const air = p.mode !== 'ground', f = forward(this.camYaw, this.camPitch), a = this.ads, side = air ? 0 : lerp(.72, .62, a), h = air ? 2.6 : p.height - .12;
    const piv = V3(p.pos.x, p.pos.y + h, p.pos.z), rt = V3(Math.cos(this.camYaw), 0, -Math.sin(this.camYaw)); this.camY = this.camY === undefined || Math.abs(this.camY - piv.y) > 3 ? piv.y : lerp(this.camY, piv.y, Math.min(1, dt * 22)); piv.y = this.camY;
    const sh = World.ray(piv, rt, side + .25, { actors: false }), o = piv.clone().addScaledVector(rt, sh.none ? side : Math.max(0, sh.dist - .25)), want = p.weapon?.id === 'harpon' && a > .8 && p.isPlayer ? .01 : lerp(air ? 7 : this.build ? 4.4 : 3.5, 1.9, a);
    const b = World.ray(o, f.clone().negate(), want + .3, { actors: false }), d = b.none ? want : Math.max(.02, b.dist - .3); this.camDist = d < (this.camDist ?? 9) ? d : lerp(this.camDist ?? d, d, Math.min(1, dt * 9));
    c.position.copy(o).addScaledVector(f, -this.camDist); c.position.y = Math.max(c.position.y, World.height(c.position.x, c.position.z) + .25, SEA + .3); c.rotation.set(this.camPitch, this.camYaw, 0);
    p.hidden = this.camDist < .85; for (const q of this.actors) if (q !== p) q.hidden = false;
    this.fov(lerp(air ? 78 : 70, p.isPlayer && p.weapon ? WEAPONS[p.weapon.id].zoom : 70, a));
  },
  fov(v) { const c = this.camera; if (Math.abs(c.fov - v) > .05) { c.fov = v; c.updateProjectionMatrix(); } },

  step(dt) {
    this.time += dt; this.timers = this.timers.filter(t => t.t > this.time || (t.f(), false));
    if (this.state === 'menu') { this.player.animate(dt); return; }
    if (this.planeT < 1.35) { this.planeT += dt / 23; this.plane.position.lerpVectors(this.planeA, this.planeB, this.planeT); if (this.planeT > .3 && !Storm.live) Storm.start(); this.plane.visible = this.planeT < 1.35; }
    if (this.player.alive) this.control(dt); for (const a of this.actors) if (!a.isPlayer) a.tick(dt);
    for (let i = 0; i < this.actors.length; i++) for (let j = i + 1; j < this.actors.length; j++) { const a = this.actors[i], b = this.actors[j]; if (!a.alive || !b.alive || a.mode !== 'ground' || b.mode !== 'ground' || Math.abs(a.pos.y - b.pos.y) > 1.6) continue; const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, d = Math.hypot(dx, dz); if (d < .75 && d > .001) { const k = (.75 - d) / d / 2; a.pos.x -= dx * k; a.pos.z -= dz * k; b.pos.x += dx * k; b.pos.z += dz * k; } }
    Build.tick(dt); Loot.tick(dt);
  },
  frame(now) {
    requestAnimationFrame(t => this.frame(t)); const raw = Math.max(0, (now - this.last) / 1000), dt = Math.min(.05, raw); this.last = now; if (this.state === 'pause' || document.hidden) return;
    this.step(dt); this.cam(dt); this.prop.rotation.z += dt * 30; World.tick(now / 1000, dt); Storm.tick(dt); Fx.tick(dt);
    const q = this.view.pos, t = this.sun.target.position; t.set(Math.round(q.x / 2) * 2, Math.round(q.y / 2) * 2, Math.round(q.z / 2) * 2); this.sun.position.copy(t).addScaledVector(World.skyU.sun.value, 120);
    if (this.state !== 'menu') UI.tick(dt); this.renderer.render(this.scene, this.camera);
    // qualité adaptative : on baisse la résolution, puis les ombres
    if (raw < .5) { this.avg = lerp(this.avg || .016, raw, .03); if ((this.qt = (this.qt || 0) + raw) > 3) { this.qt = 0; if (this.avg > .026) { if (this.dpr > .8) { this.dpr = Math.max(.75, this.dpr * .8); this.resize(); } else if (this.sun.castShadow) { this.sun.castShadow = false; this.noShadow = true; } } } }
    if (this.noShadow) this.sun.castShadow = false;
  }
};
/* Le premier affichage passe avant la génération de l'île. */
requestAnimationFrame(() => setTimeout(() => { try { G.init(); } catch (e) { console.error(e); $('play').textContent = 'WebGL indisponible'; } }, 30));
