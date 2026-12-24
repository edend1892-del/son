'use strict';
/* Interface : tout ce qui est dessiné par-dessus la 3D. */
const $ = id => document.getElementById(id);
const AZERTY = { KeyW: 'Z', KeyA: 'Q', KeyQ: 'A', KeyZ: 'W' };
let keyMap = null;
const label = code => keyMap?.get(code)?.toUpperCase() || (/^fr/i.test(navigator.language) && AZERTY[code]) || ({ Space: 'Espace', ShiftLeft: 'Maj', Escape: 'Échap', Tab: 'Tab' })[code] || code.replace(/^(Key|Digit)/, '');
const mmss = s => { s = Math.max(0, Math.ceil(s)); return (s / 60 | 0) + ':' + String(s % 60).padStart(2, '0'); };

const rarName = w => RARITY[w.rar].n.toLowerCase() + (WEAPONS[w.id].f ? 'e' : ''); // accord : cloueuse dorée

const UI = {
  imgs: {}, cache: {},
  init() {
    this.icons(); this.keys();
    navigator.keyboard?.getLayoutMap?.().then(m => { keyMap = m; this.keys(); }).catch(() => {});
    let sv = {}; try { sv = JSON.parse(localStorage.getItem('cap-tempete') || '{}'); } catch (e) {}
    this.save = sv; const radio = (id, list, cur) => { for (const [v, n] of list) { const l = document.createElement('label'), i = document.createElement('input'), s = document.createElement('span'); i.type = 'radio'; i.name = id; i.id = id + '-' + v; i.value = v; i.checked = v === cur; s.textContent = n; l.append(i, s); $(id).append(l); i.onchange = () => this.store(id, v); } };
    radio('diff', Object.entries(DIFFS).map(([k, d]) => [k, d.n]), DIFFS[sv.diff] ? sv.diff : 'normal'); radio('nb', ['9', '19', '29'].map(n => [n, n]), ['9', '19', '29'].includes(sv.nb) ? sv.nb : '19');
    $('sens').value = sv.sens || 1; $('snd').checked = !sv.muted; Sfx.muted = !!sv.muted;
    $('sens').oninput = e => this.store('sens', +e.target.value); $('snd').onchange = e => { this.store('muted', !e.target.checked); Sfx.mute(!e.target.checked); };
  },
  store(k, v) { this.save[k] = v; try { localStorage.setItem('cap-tempete', JSON.stringify(this.save)); } catch (e) {} },
  choice: id => document.querySelector(`input[name=${id}]:checked`).value,
  keys() {
    const K = (...c) => c.map(x => `<kbd>${label(x)}</kbd>`).join(''), touch = G.touch;
    const L = touch ? [['Joystick', 'Se déplacer (à fond : courir)'], ['Glisser à droite', 'Regarder'], ['Bâtir', 'Choisir une pièce, puis Tir pour la poser']]
      : [[K('KeyW', 'KeyA', 'KeyS', 'KeyD'), 'Bouger'], [K('ShiftLeft') + K('KeyC'), 'Courir, s’accroupir'], [K('Space'), 'Sauter, ouvrir le cerf-volant'], ['Souris', 'Clic gauche tirer, clic droit viser'], [K('Digit1') + '–' + K('Digit5'), 'Outil et armes (ou molette)'], [K('KeyR', 'KeyE'), 'Recharger, ouvrir ou prendre'],
        [K('KeyQ'), 'Mode construction'], [K('KeyF', 'KeyX', 'KeyV', 'KeyG'), 'Mur, sol, rampe, toit'], ['Clic droit', 'En construction : bois ou pierre'], [K('KeyB'), 'Changer un mur en porte ou fenêtre'], [K('Digit6', 'Digit7'), 'Sardines (vie), thermos (armure)'], [K('Tab', 'Escape'), 'Carte, pause']];
    $('keys').querySelector('dl').innerHTML = L.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('');
  },
  /* Rend chaque objet 3D en petite image pour l'inventaire. */
  icons() {
    const r = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true }); r.setSize(132, 100);
    const s = new THREE.Scene(), c = new THREE.PerspectiveCamera(30, 1.32, .1, 20), m = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshLambertMaterial({ vertexColors: true }));
    s.add(m, new THREE.HemisphereLight('#fff', '#9ab', 2.6)); const d = new THREE.DirectionalLight('#fff', 2); d.position.set(1, 3, 2); s.add(d);
    const shot = (k, g, ry, rz = 0) => { g.computeBoundingSphere(); const b = g.boundingSphere; m.geometry = g; m.rotation.set(0, ry, rz, 'ZYX'); m.position.copy(b.center).applyEuler(m.rotation).negate(); const D = b.radius / Math.sin(.26) * .86; c.position.set(0, D * .22, D); c.lookAt(0, 0, 0); r.render(s, c); this.imgs[k] = r.domElement.toDataURL(); };
    for (const id in WEAPONS) shot(id, weaponGeo(id), id === 'outil' ? .9 : -Math.PI / 2 + .35, id === 'outil' ? -.7 : .28);
    for (const k of ['bois', 'pierre']) shot(k, itemGeo({ type: 'mat', k }), .6); for (const k of ['sardines', 'thermos']) shot(k, itemGeo({ type: 'heal', k }), .6);
    m.material = (Build.mats = Build.mats || Build.makeMats()).bois; for (const [k] of PIECES) shot(k, Build.geo(k, 'bois'), .65);
    r.dispose(); r.forceContextLoss?.();
  },
  set(id, v) { if (this.cache[id] !== v) { this.cache[id] = v; $(id).textContent = v; } },
  html(id, v) { if (this.cache[id] !== v) { this.cache[id] = v; $(id).innerHTML = v; } },
  reset() { for (const i of ['feed', 'nums', 'dirs', 'hint']) $(i).textContent = ''; this.cache = {}; this.marks = []; this.hits = []; $('toast').className = ''; },
  toast(t, cls = '') { const e = $('toast'); e.textContent = t; e.className = 'on ' + cls; clearTimeout(this.tt); this.tt = setTimeout(() => e.className = cls, 2300); },
  gain(m, n) { this.toastMat = { m, t: G.time }; },
  feed(a, b, how) {
    const p = document.createElement('p'); p.textContent = a && a !== b ? (b.isPlayer ? `${a.name} t’a coulé` : a.isPlayer ? `Tu as coulé ${b.name}` : `${a.name} a coulé ${b.name}`) + ` (${how})` : `${b.name} : victime de ${how || 'la mer'}`;
    if (a?.isPlayer || b.isPlayer) p.className = 'me'; $('feed').prepend(p); while ($('feed').children.length > 6) $('feed').lastChild.remove(); setTimeout(() => p.remove(), 6000);
  },
  number(a, n, head, sh) { const b = document.createElement('b'); b.textContent = n; b.className = head ? 'h' : sh ? 's' : ''; $('nums').append(b); this.marks.push({ b, p: V3(a.pos.x + rand(-.4, .4), a.pos.y + 2.1, a.pos.z), t: .9 }); $('mark').style.opacity = 1; this.markT = .16; },
  hurt(from, raw) { this.red = Math.max(this.red || 0, raw ? .5 : .85); if (from && this.hits.length < 5) { const e = document.createElement('i'); $('dirs').append(e); this.hits.push({ e, x: from.x, z: from.z, t: 1.3 }); } },

  tick(dt) {
    const p = G.view, S = G.actors; if (!p) return;
    this.set('hpT', Math.ceil(p.hp)); this.set('shT', Math.ceil(p.shield)); $('hpB').style.transform = `scaleX(${p.hp / 100})`; $('shB').style.transform = `scaleX(${p.shield / 100})`;
    this.set('alive', S.filter(a => a.alive).length); this.set('kills', G.player.stats.kills);
    this.set('zoneT', Storm.live ? Storm.phase < PHASES.length ? mmss(Storm.timeLeft()) : '0:00' : '–'); this.set('zoneL', Storm.shrinking ? 'elle se resserre' : 'avant la tempête'); $('zone').className = Storm.shrinking ? 'hot' : '';
    const slot = (k, img, o = {}) => `<div class="slot ${o.on ? 'on' : ''} ${o.no ? 'no' : ''}" data-s="${o.s}" style="${o.r ? '--r:' + o.r : ''}"><small>${k}</small>${img ? `<img alt="" src="${this.imgs[img]}">` : ''}${o.n !== undefined ? `<u>${o.n}</u>` : ''}</div>`, T = G.touch;
    this.html('slots', G.build ? PIECES.map(([k, n], i) => slot(T ? n : label(['KeyF', 'KeyX', 'KeyV', 'KeyG'][i]), k, { on: G.build === k, s: 'b' + i })).join('')
      : slot(T ? '' : 1, 'outil', { on: !p.cur, s: 0 }) + p.slots.map((w, i) => slot(T ? '' : i + 2, w && w.id, { on: p.cur === i + 1, no: !w, r: w && RARITY[w.rar].c, n: w ? w.mag : undefined, s: i + 1 })).join(''));
    this.html('heals', slot(T ? '' : 6, 'sardines', { n: p.heals.sardines, no: !p.heals.sardines, s: 'h0' }) + slot(T ? '' : 7, 'thermos', { n: p.heals.thermos, no: !p.heals.thermos, s: 'h1' }));
    this.html('mats', ['bois', 'pierre'].map(k => `<span data-s="m" class="${G.build && p.mat === k ? 'on' : ''}"><img alt="${k}" src="${this.imgs[k]}">${Math.floor(p.mats[k])}</span>`).join(''));
    const w = p.weapon; this.html('ammo', G.build ? `<small>Mode construction</small>` : w ? `<small>${WEAPONS[w.id].n} ${rarName(w)}</small>${w.mag}<small>/ ${p.isPlayer ? p.ammo[WEAPONS[w.id].ammo] : '∞'}</small>` : `<small>${WEAPONS.outil.n}</small>`);
    const id = w ? w.id : 'outil', cr = $('cross'), scoped = G.ads > .8 && id === 'harpon' && !G.build && p.alive; cr.className = G.build || !w ? 'dot' : id === 'tromblon' ? 'ring' : ''; cr.style.setProperty('--g', 4 + G.bloom * 520 + 'px'); cr.style.display = scoped || p.mode !== 'ground' || !G.player.alive ? 'none' : ''; $('scope').style.display = scoped ? 'block' : 'none';
    const cast = p.healing ? [p.healing.k === 'sardines' ? 'Sardines…' : 'Thermos…', 1 - p.healing.t / 2.4] : p.reloading > 0 ? ['Rechargement…', 1 - p.reloading / WEAPONS[id].reload] : null; $('cast').style.display = cast ? 'block' : 'none'; if (cast) { $('cast').firstElementChild.textContent = cast[0]; $('cast').lastElementChild.style.transform = `scaleX(${clamp(cast[1], 0, 1)})`; }
    this.html('hint', G.hint || ''); const o = G.aimObj; $('struct').style.display = o ? 'block' : 'none'; if (o) $('struct').firstElementChild.style.width = 100 * clamp(o.hp / o.max, 0, 1) + '%';
    if ((this.markT -= dt) < 0) $('mark').style.opacity = 0; this.red = Math.max(0, (this.red || 0) - dt * 1.6); $('wet').style.opacity = Math.max(this.red, p.hp < 30 && p.alive ? .35 : 0);
    const v = V3(), W = innerWidth, Hh = innerHeight;
    this.marks = this.marks.filter(m => { m.t -= dt; m.p.y += dt * 1.1; if (m.t <= 0) { m.b.remove(); return false; } v.copy(m.p).project(G.camera); m.b.style.display = v.z < 1 ? '' : 'none'; m.b.style.left = (v.x + 1) / 2 * W + 'px'; m.b.style.top = (1 - v.y) / 2 * Hh + 'px'; m.b.style.opacity = Math.min(1, m.t * 3); return true; });
    this.hits = this.hits.filter(h => { h.t -= dt; if (h.t <= 0) { h.e.remove(); return false; } h.e.style.transform = `rotate(${-angDiff(Math.atan2(-(h.x - p.pos.x), -(h.z - p.pos.z)), G.camYaw)}rad)`; h.e.style.opacity = Math.min(1, h.t); return true; });
    if ((this.mapT = (this.mapT || 0) - dt) <= 0) { this.mapT = .06; this.mini(p); this.compass(); if (!$('bigmap').hidden) this.map(p); }
  },
  circle(g, z, S, col, w, dash) { g.beginPath(); g.arc((z.x + HALF) * S, (z.z + HALF) * S, Math.max(0, z.r) * S, 0, TAU); g.strokeStyle = col; g.lineWidth = w; g.setLineDash(dash || []); g.stroke(); g.setLineDash([]); },
  layer(g, S, k) { // carte, tempête et prochaine zone
    g.imageSmoothingEnabled = true; g.drawImage(World.mapImg, 0, 0, SIZE * S, SIZE * S);
    g.fillStyle = '#7a4f31'; for (const q of Build.pieces.values()) if (q.type === 'floor') { g.fillStyle = q.world ? '#5d7887' : '#d9a45f'; g.fillRect((q.ix * 4 + HALF) * S, (q.iz * 4 + HALF) * S, 4 * S, 4 * S); }
    const c = Storm.cur; g.beginPath(); g.rect(-999, -999, 5000, 5000); g.arc((c.x + HALF) * S, (c.z + HALF) * S, Math.max(0, c.r) * S, 0, TAU, true); g.fillStyle = 'rgba(8,38,46,.62)'; g.fill();
    this.circle(g, c, S, '#9fe9e4', 3 * k); if (Storm.phase < PHASES.length) this.circle(g, Storm.next, S, '#fff', 2.5 * k);
    for (const q of Loot.crates) if (q.sky) { g.fillStyle = '#ff4b33'; g.fillRect((q.pos.x + HALF) * S - 6 * k, (q.pos.z + HALF) * S - 6 * k, 12 * k, 12 * k); }
  },
  arrow(g, x, y, yaw, r) { g.save(); g.translate(x, y); g.rotate(-yaw); g.beginPath(); g.moveTo(0, -r); g.lineTo(r * .7, r * .8); g.lineTo(0, r * .4); g.lineTo(-r * .7, r * .8); g.closePath(); g.fillStyle = '#ffd21f'; g.strokeStyle = '#0a343b'; g.lineWidth = r * .22; g.stroke(); g.fill(); g.restore(); },
  mini(p) { const c = $('mini'), g = c.getContext('2d'), S = 2.5; g.fillStyle = '#17697a'; g.fillRect(0, 0, 360, 360); g.save(); g.translate(180 - (p.pos.x + HALF) * S, 180 - (p.pos.z + HALF) * S); this.layer(g, S, 1.4); g.restore(); if (Storm.outside(p.pos) || dist2(p.pos, Storm.next) > Storm.next.r) { const a = Math.atan2(Storm.next.z - p.pos.z, Storm.next.x - p.pos.x); g.beginPath(); g.moveTo(180 + Math.cos(a) * 24, 180 + Math.sin(a) * 24); g.lineTo(180 + Math.cos(a) * 170, 180 + Math.sin(a) * 170); g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 4; g.setLineDash([12, 9]); g.stroke(); g.setLineDash([]); } this.arrow(g, 180, 180, G.camYaw, 17); },
  map(p) {
    const g = $('map').getContext('2d'), S = 2; g.clearRect(0, 0, 920, 920); this.layer(g, S, 1); g.font = '900 27px "Big Shoulders Display","Arial Narrow",sans-serif'; g.textAlign = 'center'; g.lineJoin = 'round';
    for (const q of POIS) { const x = (q.x + HALF) * S, y = (q.z + HALF) * S; g.strokeStyle = '#0a343b'; g.lineWidth = 7; g.strokeText(q.n, x, y); g.fillStyle = '#f7fbf4'; g.fillText(q.n, x, y); }
    if (G.state === 'play' && G.planeT < 1) { g.beginPath(); g.moveTo((G.planeA.x + HALF) * S, (G.planeA.z + HALF) * S); g.lineTo((G.planeB.x + HALF) * S, (G.planeB.z + HALF) * S); g.strokeStyle = '#ff4b33'; g.lineWidth = 5; g.stroke(); }
    this.arrow(g, (p.pos.x + HALF) * S, (p.pos.z + HALF) * S, G.camYaw, 14);
  },
  compass() {
    const g = $('compass').getContext('2d'); g.clearRect(0, 0, 440, 34); g.textAlign = 'center'; g.fillStyle = g.strokeStyle = '#f7fbf4'; g.shadowColor = '#062025'; g.shadowBlur = 4;
    const N = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SO', 270: 'O', 315: 'NO' }, h = ((-G.camYaw * 180 / Math.PI) % 360 + 360) % 360;
    for (let d = 0; d < 360; d += 15) { let o = d - h; if (o > 180) o -= 360; if (o < -180) o += 360; if (Math.abs(o) > 68) continue; const x = 220 + o * 3.2; g.globalAlpha = 1 - Math.abs(o) / 80; g.font = N[d] ? '900 22px "Big Shoulders Display","Arial Narrow",sans-serif' : '600 13px Barlow,sans-serif'; g.fillText(N[d] || d, x, 20); g.fillRect(x - 1, 25, 2, N[d] ? 8 : 4); } g.globalAlpha = 1;
  },
  end(win) {
    const p = G.player; $('endT').textContent = win ? 'Dernier à flot !' : `${p.rank}e sur ${G.actors.length}`;
    $('endP').textContent = win ? 'La tempête passe, et l’île est à toi.' : p.lastSrc && G.time - p.lastHurt < 8 ? `${p.lastSrc.name} t’a envoyé par le fond.` : 'La mer a eu le dernier mot.';
    $('endS').innerHTML = [['Éliminés', p.stats.kills], ['Dégâts', p.stats.dmg], ['Pièces bâties', p.stats.built], ['Durée', mmss(G.time)]].map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('');
    $('watch').hidden = win || G.over; $('end').hidden = false;
  }
};
