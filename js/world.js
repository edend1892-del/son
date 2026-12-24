'use strict';
/* L'île : relief en terrasses de 3 m (la même grille que la construction), collisions, décor. */
const SIZE = 460, STEP2 = 2, NG = SIZE / STEP2, HALF = SIZE / 2, SEA = -1.3;
const CELL = 4, LVL = 3, STEPH = .6;

const POIS = [
  { n: 'Le Phare', x: 12, z: -20, r: 24, l: 4 },
  { n: 'Port-Salé', x: 20, z: 122, r: 32, l: 0 },
  { n: 'La Conserverie', x: 112, z: 22, r: 30, l: 1 },
  { n: 'Les Menhirs', x: -108, z: -28, r: 26, l: 2 },
  { n: 'Les Genêts', x: -62, z: 72, r: 32, l: 1 },
  { n: 'Moulin Cassé', x: 72, z: -96, r: 24, l: 2 },
  { n: 'Le Sémaphore', x: -52, z: -112, r: 24, l: 2 }
];
const ROADS = [[0, 4], [0, 1], [0, 2], [0, 3], [0, 5], [0, 6], [1, 4], [1, 2], [2, 5], [3, 4], [3, 6]];

const World = {
  H: null, grid: new Map(), stamp: 0,

  heightRaw(x, z) {
    const a = Math.atan2(z, x), R = 180 + (noise2(Math.cos(a) * 2.2 + 9, Math.sin(a) * 2.2 + 4) - .5) * 52;
    const r = Math.hypot(x, z) / R;
    const v = sstep(.93, .3, r) * (1.1 + fbm(x / 62 + 20, z / 62 + 11) * 5.4) - .35;
    const f = Math.floor(v), t = Math.max(0, f + sstep(.5, 1, v - f));
    let h = t * LVL;
    for (const p of POIS) h = lerp(h, p.l * LVL, sstep(p.r + 20, p.r, Math.hypot(x - p.x, z - p.z)));
    return h - 10 * sstep(.92, 1.14, r);
  },
  height(x, z) {
    const gx = clamp((x + HALF) / STEP2, 0, NG - .001), gz = clamp((z + HALF) / STEP2, 0, NG - .001);
    const i = gx | 0, j = gz | 0, fx = gx - i, fz = gz - j, H = this.H, W = NG + 1;
    const b = H[j * W + i + 1], c = H[(j + 1) * W + i];
    if (fx + fz <= 1) { const a = H[j * W + i]; return a + (b - a) * fx + (c - a) * fz; }
    const d = H[(j + 1) * W + i + 1]; return d + (c - d) * (1 - fx) + (b - d) * (1 - fz);
  },
  roadDist(x, z) {
    let m = 99;
    for (const [a, b] of ROADS) {
      const A = POIS[a], B = POIS[b], dx = B.x - A.x, dz = B.z - A.z;
      const t = clamp(((x - A.x) * dx + (z - A.z) * dz) / (dx * dx + dz * dz), 0, 1);
      const w = Math.sin(t * Math.PI * 3 + a) * 5 * Math.sin(t * Math.PI);
      const L = Math.hypot(dx, dz);
      m = Math.min(m, Math.hypot(x - A.x - dx * t + dz / L * w, z - A.z - dz * t - dx / L * w));
    }
    return m;
  },

  /* ---------- collisions : volumes rangés dans une grille 2D ---------- */
  key: (cx, cz) => (cx + 200) * 512 + cz + 200,
  addSolid(s) {
    s.cells = [];
    for (let cx = Math.floor((s.x0 - .1) / CELL); cx <= Math.floor((s.x1 + .1) / CELL); cx++)
      for (let cz = Math.floor((s.z0 - .1) / CELL); cz <= Math.floor((s.z1 + .1) / CELL); cz++) {
        const k = this.key(cx, cz); let a = this.grid.get(k);
        if (!a) this.grid.set(k, a = []);
        a.push(s); s.cells.push(k);
      }
    return s;
  },
  removeSolid(s) {
    for (const k of s.cells) { const a = this.grid.get(k), i = a ? a.indexOf(s) : -1; if (i >= 0) a.splice(i, 1); }
  },
  box: (x0, y0, z0, x1, y1, z1, obj) => ({ t: 'box', x0, y0, z0, x1, y1, z1, obj }),
  cyl: (x, z, r, y0, y1, obj) => ({ t: 'cyl', x, z, r, x0: x - r, x1: x + r, z0: z - r, z1: z + r, y0, y1, obj }),
  near(x, z, r, cb) {
    const st = ++this.stamp;
    for (let cx = Math.floor((x - r) / CELL); cx <= Math.floor((x + r) / CELL); cx++)
      for (let cz = Math.floor((z - r) / CELL); cz <= Math.floor((z + r) / CELL); cz++) {
        const a = this.grid.get(this.key(cx, cz));
        if (a) for (const s of a) if (s.st !== st) { s.st = st; cb(s); }
      }
  },
  /* Hauteur de la surface d'une rampe ou d'un toit pointu. */
  surf(s, x, z) {
    const u = (x - s.x0) / CELL, v = (z - s.z0) / CELL;
    if (s.t === 'cone') return s.y0 + 1.7 * (1 - 2 * Math.max(Math.abs(u - .5), Math.abs(v - .5)));
    const k = s.dir === 0 ? 1 - v : s.dir === 1 ? 1 - u : s.dir === 2 ? v : u;
    return s.y0 + LVL * k;
  },
  inXZ: (s, x, z, m = 0) => x >= s.x0 - m && x <= s.x1 + m && z >= s.z0 - m && z <= s.z1 + m,

  rayBox(s, o, d, max) {
    let a = 0, b = max;
    for (const [oo, dd, lo, hi] of [[o.x, d.x, s.x0, s.x1], [o.y, d.y, s.y0, s.y1], [o.z, d.z, s.z0, s.z1]]) {
      if (Math.abs(dd) < 1e-9) { if (oo < lo || oo > hi) return null; continue; }
      let t0 = (lo - oo) / dd, t1 = (hi - oo) / dd; if (t0 > t1) [t0, t1] = [t1, t0];
      if (t0 > a) a = t0; if (t1 < b) b = t1; if (a > b) return null;
    }
    return [a, b];
  },
  raySolid(s, o, d, max) {
    if (s.t === 'cyl') {
      const ox = o.x - s.x, oz = o.z - s.z, A = d.x * d.x + d.z * d.z, B = ox * d.x + oz * d.z, C = ox * ox + oz * oz - s.r * s.r;
      if (A < 1e-9 || C < 0) return Infinity;
      const D = B * B - A * C; if (D < 0) return Infinity;
      const t = (-B - Math.sqrt(D)) / A, y = o.y + d.y * t;
      return t >= 0 && t < max && y >= s.y0 && y <= s.y1 ? t : Infinity;
    }
    const iv = this.rayBox(s, o, d, max); if (!iv) return Infinity;
    if (s.t === 'box') return iv[0];
    const N = s.t === 'cone' ? 14 : 1, f = t => o.y + d.y * t - this.surf(s, o.x + d.x * t, o.z + d.z * t);
    let t0 = iv[0], f0 = f(t0);
    for (let i = 1; i <= N; i++) {
      const t1 = lerp(iv[0], iv[1], i / N), f1 = f(t1);
      if (f0 * f1 <= 0 && f0 !== f1) return t0 + (t1 - t0) * f0 / (f0 - f1);
      t0 = t1; f0 = f1;
    }
    return Infinity;
  },
  /* Lancer de rayon complet : terrain, volumes, combattants. */
  ray(o, d, max, { ignore = null, actors = true } = {}) {
    let best = max, hit = { dist: max, solid: null, actor: null, terrain: false, none: true };
    const set = (t, h) => { best = t; hit = { dist: t, solid: null, actor: null, terrain: false, ...h }; };
    if (actors) for (const a of G.actors) {
      if (a === ignore || !a.alive || a.mode === 'plane') continue;
      const h = a.height, r = .42;
      const dx = a.pos.x - o.x, dz = a.pos.z - o.z, tt = dx * d.x + dz * d.z + (a.pos.y + 1 - o.y) * d.y;
      if (tt < -2 || tt > best + 2) continue;
      const hy = a.pos.y + h - .24, ex = o.x - a.pos.x, ey = o.y - hy, ez = o.z - a.pos.z;
      const B = ex * d.x + ey * d.y + ez * d.z, D = B * B - (ex * ex + ey * ey + ez * ez - .3 * .3);
      if (D > 0) { const t = -B - Math.sqrt(D); if (t > 0 && t < best) set(t, { actor: a, head: true }); }
      const t = this.raySolid(this.cyl(a.pos.x, a.pos.z, r, a.pos.y, a.pos.y + h - .46), o, d, best);
      if (t < best) set(t, { actor: a, head: false });
    }
    // parcours de la grille case par case
    const st = ++this.stamp;
    let cx = Math.floor(o.x / CELL), cz = Math.floor(o.z / CELL);
    const sx = d.x > 0 ? 1 : -1, sz = d.z > 0 ? 1 : -1;
    const ix = Math.abs(d.x) < 1e-9 ? Infinity : CELL / Math.abs(d.x), iz = Math.abs(d.z) < 1e-9 ? Infinity : CELL / Math.abs(d.z);
    let tx = ix === Infinity ? Infinity : ((cx + (sx > 0 ? 1 : 0)) * CELL - o.x) / d.x;
    let tz = iz === Infinity ? Infinity : ((cz + (sz > 0 ? 1 : 0)) * CELL - o.z) / d.z;
    for (let t = 0, n = 0; t < best && n < 260; n++) {
      const a = this.grid.get(this.key(cx, cz));
      if (a) for (const s of a) if (s.st !== st) { s.st = st; const q = this.raySolid(s, o, d, best); if (q < best) set(q, { solid: s }); }
      if (tx < tz) { t = tx; tx += ix; cx += sx; } else { t = tz; tz += iz; cz += sz; }
    }
    // terrain
    const under = t => o.y + d.y * t < this.height(o.x + d.x * t, o.z + d.z * t);
    for (let t = 0, p = 0; t < best;) {
      p = t; t = Math.min(best, t + .8 + t * .012);
      if (o.y + d.y * t > 22 && d.y >= 0) break;
      if (under(t)) {
        let a = p, b = t; for (let i = 0; i < 7; i++) { const m = (a + b) / 2; under(m) ? b = m : a = m; }
        set(a, { terrain: true }); break;
      }
      if (t >= best) break;
    }
    hit.point = V3(o.x + d.x * hit.dist, o.y + d.y * hit.dist, o.z + d.z * hit.dist);
    return hit;
  },
  sees(a, b, ignore) { // ligne de vue entre deux points, combattants exclus
    const d = b.clone().sub(a), L = d.length(); d.divideScalar(L || 1);
    const h = this.ray(a, d, L, { ignore, actors: false });
    return h.none ? null : h;
  },

  /* ---------- création ---------- */
  init(scene) {
    this.scene = scene; this.grid.clear(); this.props = new Set(); this.anim = [];
    const W = NG + 1;
    if (!this.H) {
      this.H = new Float32Array(W * W);
      for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) this.H[j * W + i] = this.heightRaw(i * STEP2 - HALF, j * STEP2 - HALF);
    }
    this.rng = mulberry(4217);
    this.terrain(); this.sea(); this.sky();
    Build.init(scene);
    this.vmat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.landmarks(); this.villages(); this.nature();
  },
  colorAt(x, z, h, slope) {
    const n = fbm(x / 9, z / 9), n2 = fbm(x / 34 + 50, z / 34);
    if (h < -.25) return h < SEA ? '#c7b98d' : '#ead9a6';
    if (slope > .55) return n > .5 ? '#8d8a86' : '#7b7a7c';
    const rd = this.roadDist(x, z);
    if (rd < 2.3 + n) return n > .5 ? '#d9c08d' : '#ceb27c';
    for (const p of POIS) if (Math.hypot(x - p.x, z - p.z) < p.r * .55 && p.n !== 'Les Menhirs') return n > .52 ? '#cdbb8f' : '#a9b868';
    if (n2 > .59) return n > .5 ? '#b77f9c' : '#9a6a88';      // bruyère
    if (n2 < .36) return n > .5 ? '#d3c54e' : '#a9b548';      // ajoncs
    return n > .56 ? '#93b552' : n > .42 ? '#7ea549' : '#6c9645';
  },
  terrain() {
    const W = NG + 1, pos = new Float32Array(NG * NG * 18), col = new Float32Array(NG * NG * 18);
    let k = 0; const c = new THREE.Color();
    const map = document.createElement('canvas'); map.width = map.height = NG;
    const mx = map.getContext('2d'), img = mx.createImageData(NG, NG);
    for (let j = 0; j < NG; j++) for (let i = 0; i < NG; i++) {
      const x0 = i * STEP2 - HALF, z0 = j * STEP2 - HALF, x1 = x0 + STEP2, z1 = z0 + STEP2;
      const a = this.H[j * W + i], b = this.H[j * W + i + 1], q = this.H[(j + 1) * W + i], d = this.H[(j + 1) * W + i + 1];
      for (const T of [[x0, a, z0, x0, q, z1, x1, b, z0], [x1, b, z0, x0, q, z1, x1, d, z1]]) {
        const h = (T[1] + T[4] + T[7]) / 3, sl = (Math.max(T[1], T[4], T[7]) - Math.min(T[1], T[4], T[7])) / STEP2;
        c.set(this.colorAt((T[0] + T[3] + T[6]) / 3, (T[2] + T[5] + T[8]) / 3, h, sl));
        c.multiplyScalar(.93 + hash2(k, 5) * .13);
        for (let v = 0; v < 3; v++) { pos.set(T.slice(v * 3, v * 3 + 3), k); col[k] = c.r; col[k + 1] = c.g; col[k + 2] = c.b; k += 3; }
      }
      const m = (a + d) / 2, o = (j * NG + i) * 4;
      c.set(m < SEA ? (m < -4 ? '#17697a' : '#2f97a0') : this.colorAt(x0 + 1, z0 + 1, m, Math.abs(a - d) / 2.8));
      if (m >= SEA) c.multiplyScalar(.72 + clamp(m, 0, 15) / 34 + (d - a) * -.05);
      img.data.set([c.r, c.g, c.b].map(v => 255 * Math.pow(clamp(v, 0, 1), 1 / 2.2)).concat(255), o);
    }
    mx.putImageData(img, 0, 0); this.mapImg = map;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true }));
    m.receiveShadow = true; this.scene.add(m);
  },
  sea() {
    const W = NG + 1, data = new Uint8Array(W * W * 4);
    for (let i = 0; i < W * W; i++) { data[i * 4] = clamp((this.H[i] + 10) / 12, 0, 1) * 255; data[i * 4 + 3] = 255; }
    const tex = new THREE.DataTexture(data, W, W); tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.needsUpdate = true;
    this.seaU = { t: { value: 0 }, map: { value: tex }, fogC: { value: new THREE.Color() }, dark: { value: 0 } };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.seaU,
      vertexShader: `varying vec3 w; void main(){ vec4 p=modelMatrix*vec4(position,1.); w=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; }`,
      fragmentShader: `
        varying vec3 w; uniform float t,dark; uniform sampler2D map; uniform vec3 fogC;
        float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}
        float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
        void main(){
          vec2 u=(w.xz+${HALF}.)/${SIZE}.; float d=8.7;
          if(u.x>0.&&u.x<1.&&u.y>0.&&u.y<1.) d=${(-SEA).toFixed(1)}*-1.-(texture2D(map,u).r*12.-10.);
          float r=n(w.xz*.35+t*.5)+n(w.xz*.8-t*.6)*.5;
          vec3 c=mix(vec3(.18,.62,.62),vec3(.03,.27,.36),smoothstep(0.,6.,d));
          c+=smoothstep(1.12,1.3,r)*.13;
          float foam=smoothstep(.75,1.,sin(d*4.2+t*1.4+r*1.6))*smoothstep(2.2,.1,d)+smoothstep(.35,.0,d);
          c=mix(c,vec3(.95,.99,.97),clamp(foam,0.,1.)*.8);
          c*=1.-dark*.55;
          float f=smoothstep(90.,480.,distance(cameraPosition,w));
          gl_FragColor=vec4(mix(pow(c,vec3(1.)),fogC,f),1.);
        }`
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600), mat); m.rotation.x = -Math.PI / 2; m.position.y = SEA;
    this.scene.add(m);
  },
  sky() {
    this.skyU = { hi: { value: new THREE.Color('#2f8fae') }, lo: { value: new THREE.Color('#ffe3bd') }, sun: { value: V3(-.55, .5, .62).normalize() }, dark: { value: 0 } };
    const m = new THREE.Mesh(new THREE.SphereGeometry(900, 24, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, uniforms: this.skyU,
      vertexShader: `varying vec3 v; void main(){ v=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `varying vec3 v; uniform vec3 hi,lo,sun; uniform float dark; void main(){
        vec3 d=normalize(v); vec3 c=mix(lo,hi,pow(clamp(d.y*1.5+.04,0.,1.),.62));
        float s=max(dot(d,sun),0.); c+=vec3(1.,.8,.5)*(pow(s,9.)*.22+smoothstep(.9975,.9985,s)*.9);
        c=mix(c,vec3(.10,.19,.22)+d.y*.05,dark*.88);
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`
    }));
    m.renderOrder = -1; this.dome = m; this.scene.add(m);
    const p = new Pool(this.scene, merge([[Ball(1, 2), '#ffffff', [0, 0, 0], [0, 0, 0], [1.6, .55, 1]], [Ball(1, 2), '#fff6e8', [1.3, -.08, .2], [0, 0, 0], [1, .4, .8]], [Ball(1, 2), '#fff6e8', [-1.3, -.1, .1], [0, 0, 0], [1.1, .36, .8]]]),
      new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, transparent: true, opacity: .85 }), 40, false);
    p.mesh.receiveShadow = false; this.clouds = p.mesh;
    for (let i = 0; i < 26; i++) { const a = i / 26 * TAU + this.rng(), r = 330 + this.rng() * 260; p.add(mat4(Math.cos(a) * r, 75 + this.rng() * 90, Math.sin(a) * r, this.rng() * 6, 18 + this.rng() * 26)); }
  },
  mesh(geo, x, y, z, ry = 0) {
    const m = new THREE.Mesh(geo, this.vmat); m.position.set(x, y, z); m.rotation.y = ry;
    m.castShadow = m.receiveShadow = true; this.scene.add(m); return m;
  },
  stat(s) { s.obj = { kind: 'static', mat: 'pierre' }; return this.addSolid(s); },

  landmarks() {
    // phare
    const L = POIS[0], y = L.l * LVL, bands = [];
    for (let i = 0; i < 6; i++) bands.push([Cyl(3.5 - (i + 1) * .24, 3.5 - i * .24, 4.6, 20), i % 2 ? '#e8452f' : '#fbf6ea', [0, 2.3 + i * 4.6, 0]]);
    bands.push([Cyl(3.1, 3.1, .5, 20), '#2c4148', [0, 27.8, 0]], [Cyl(1.5, 1.5, 2.6, 12), '#ffeaa0', [0, 29.3, 0]], [new THREE.ConeGeometry(2.3, 2, 16), '#e8452f', [0, 31.5, 0]], [Sph(.3), '#2c4148', [0, 32.7, 0]], [Box(1.5, 2.5, .4), '#2c5a63', [0, 1.25, 3.4]]);
    for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; bands.push([Cyl(.06, .06, 1.1, 5), '#2c4148', [Math.cos(a) * 2.9, 28.5, Math.sin(a) * 2.9]]); }
    this.mesh(merge(bands), L.x, y, L.z);
    this.stat(this.cyl(L.x, L.z, 3.4, y - 2, y + 28));
    const beam = new THREE.Mesh(new THREE.ConeGeometry(5, 70, 16, 1, true).translate(0, -35, 0).rotateZ(Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#fff3c0', transparent: true, opacity: .1, depthWrite: false, side: THREE.DoubleSide }));
    beam.position.set(L.x, y + 29.3, L.z); this.scene.add(beam); this.anim.push(t => beam.rotation.y = t * .5);

    // moulin
    const M = POIS[5], my = M.l * LVL;
    this.mesh(merge([[Cyl(2.3, 3, 9, 14), '#f1e9d8', [0, 4.5, 0]], [new THREE.ConeGeometry(2.8, 2.8, 14), '#4d6472', [0, 10.3, 0]], [Box(1.4, 2.3, .3), '#a34a2e', [0, 1.15, 2.95]]]), M.x, my, M.z);
    this.stat(this.cyl(M.x, M.z, 2.8, my - 2, my + 9));
    const blades = []; for (let i = 0; i < 4; i++) { const a = i / 4 * TAU, l = i === 2 ? 3 : 7; blades.push([Box(.22, l, .16), '#6d4a2d', [Math.sin(a) * l / 2, Math.cos(a) * l / 2, 0], [0, 0, -a]], [Box(1.3, l * .72, .05), '#f7efdc', [Math.sin(a) * l * .58 + Math.cos(a) * .65, Math.cos(a) * l * .58 - Math.sin(a) * .65, 0], [0, 0, -a]]); }
    const b = this.mesh(merge(blades), M.x, my + 9, M.z + 3.1); this.anim.push(t => b.rotation.z = t * .35);

    // sémaphore : mât et bras mobiles
    const S = POIS[6], sy = S.l * LVL;
    this.mesh(merge([[Cyl(.18, .26, 13, 8), '#fbf6ea', [0, 6.5, 0]], [Box(3.4, .4, 3.4), '#7b7a7c', [0, .2, 0]]]), S.x, sy, S.z);
    this.stat(this.cyl(S.x, S.z, .3, sy, sy + 13));
    [10, 12].forEach((h, i) => { const f = this.mesh(merge([[Box(3, .28, .1), i ? '#e8452f' : '#ffd21f', [1.5, 0, 0]], [Box(.9, .9, .1), '#fbf6ea', [3, 0, 0]]]), S.x, sy + h, S.z + .25); this.anim.push(t => f.rotation.z = Math.sin(t * .4 + i * 2) * 1.2); });

    // bateaux
    const boat = c => merge([[Box(2.6, 1.1, 6), c, [0, .4, 0]], [Cyl(0, 1.84, 2.4, 4), c, [0, .4, -4], [-Math.PI / 2, 0, 0], [1, 1, .42]], [Box(2.7, .22, 6.1), '#fbf6ea', [0, 1, 0]], [Box(1.8, 1.7, 1.9), '#fbf6ea', [0, 1.9, .9]], [Box(2.1, .2, 2.2), '#2c5a63', [0, 2.8, .9]], [Cyl(.07, .07, 4, 6), '#6d4a2d', [0, 3, -1.5]]]);
    [['#e8452f', 9, 172], ['#2f8f9d', 33, 166], ['#ffd21f', 7, 186], ['#3b6e4f', 150, 78]].forEach(([c, x, z], i) => { const m = this.mesh(boat(c), x, SEA, z, i * 1.1 + .2); this.anim.push(t => { m.position.y = SEA - .1 + Math.sin(t + i * 2) * .12; m.rotation.z = Math.sin(t * .8 + i) * .05; }); this.stat(this.box(x - 1.8, SEA - 1, z - 2.4, x + 1.8, SEA + 1.2, z + 2.4)); });
  },

  /* ---------- bâtiments, faits des mêmes pièces que celles du joueur ---------- */
  crateSpots: [],
  house(ix, iz, w, d, floors, L, st, door = 2) {
    const R = this.rng, P = (type, x, y, z, o, style, variant) => Build.place(type, x, y, z, o, style, { variant, world: true });
    const roof = st.roof || 'ardoise';
    for (let f = 0; f <= floors; f++) for (let x = 0; x < w; x++) for (let z = 0; z < d; z++)
      if (!(f > 0 && f < floors && x === 0 && z === 1)) P('floor', ix + x, L + f, iz + z, 0, f === floors && !st.pitched ? roof : 'plancher');
    for (let f = 0; f < floors; f++) {
      const v = (side, i, n) => f === 0 && side === door && i === (n >> 1) ? 'door' : R() < .55 ? 'window' : undefined;
      for (let x = 0; x < w; x++) { P('wall', ix + x, L + f, iz, 0, st.wall, v(0, x, w)); P('wall', ix + x, L + f, iz + d, 0, st.wall, v(2, x, w)); }
      for (let z = 0; z < d; z++) { P('wall', ix, L + f, iz + z, 1, st.wall, v(1, z, d)); P('wall', ix + w, L + f, iz + z, 1, st.wall, v(3, z, d)); }
      if (f < floors - 1) P('ramp', ix, L + f, iz + 1, 2, 'plancher');
      this.crateSpots.push([(ix + w - .5) * CELL, (L + f) * LVL + .1, (iz + (f % 2 ? d - .5 : .5)) * CELL]);
    }
    if (st.pitched) for (let z = 0; z < d; z++) {
      if (w === 1) P('cone', ix, L + floors, iz + z, 0, roof);
      else { P('ramp', ix, L + floors, iz + z, 3, roof, 'wedge'); P('ramp', ix + 1, L + floors, iz + z, 1, roof, 'wedge'); }
    }
  },
  villages() {
    this.crateSpots = [];
    const blanc = { wall: 'crepi', pitched: true }, granit = { wall: 'granit', pitched: true }, usine = { wall: 'tole', roof: 'beton' };
    // Le Phare
    this.house(6, -7, 2, 2, 1, 4, blanc, 0); this.house(-1, -9, 2, 3, 2, 4, granit, 3);
    // Port-Salé
    this.house(-1, 26, 2, 3, 2, 0, blanc, 2); this.house(3, 27, 2, 2, 1, 0, granit, 2); this.house(8, 26, 2, 3, 2, 0, blanc, 2);
    this.house(-1, 32, 1, 2, 1, 0, blanc, 3); this.house(10, 32, 2, 2, 1, 0, granit, 1);
    for (let z = 35; z < 48; z++) for (let x = 4; x < 6; x++) Build.place('floor', x, 0, z, 0, 'plancher', { world: true, anchored: true });
    for (let x = 0; x < 4; x++) Build.place('floor', x, 0, 44, 0, 'plancher', { world: true, anchored: true });
    this.crateSpots.push([18, .1, 188], [2, .1, 178]);
    // La Conserverie
    this.house(25, 2, 4, 4, 2, 1, usine, 1); this.house(31, 7, 2, 2, 1, 1, granit, 1); this.house(25, 9, 2, 3, 2, 1, usine, 0);
    for (const x of [106, 110]) { const y = LVL + 6; this.mesh(merge([[Cyl(.6, .8, 11, 10), '#b5533a', [0, 5.5, 0]], [Cyl(.7, .7, .7, 10), '#fbf6ea', [0, 10.4, 0]]]), x, y, 13); this.stat(this.cyl(x, 13, .8, y, y + 11)); }
    // Les Genêts
    this.house(-20, 14, 2, 2, 1, 1, blanc, 2); this.house(-15, 13, 2, 3, 2, 1, granit, 2); this.house(-21, 20, 2, 3, 2, 1, blanc, 0);
    this.house(-15, 21, 2, 2, 1, 1, blanc, 1); this.house(-10, 17, 1, 1, 1, 1, granit, 1);
    // Moulin, Sémaphore, Menhirs
    this.house(12, -25, 2, 2, 1, 2, granit, 3); this.house(20, -26, 2, 3, 2, 2, blanc, 1);
    this.house(-17, -29, 2, 3, 2, 2, blanc, 3); this.house(-11, -26, 1, 2, 1, 2, granit, 1);
    this.house(-24, -4, 2, 2, 1, 2, granit, 1);
    this.crateSpots.push([-108, 6, -28], [POIS[6].x + 5, 6, POIS[6].z], [72, 6, -88], [12, 12, -13]);
    // casiers et barils
    const cg = merge([[Box(1.5, 1.1, 1.1), '#ffffff', [0, .55, 0]], [Box(1.56, .12, 1.16), '#d9d9d9', [0, .3, 0]], [Box(1.56, .12, 1.16), '#d9d9d9', [0, .85, 0]]]);
    this.bins = new Pool(this.scene, cg, this.vmat, 90);
    for (const p of POIS) for (let i = 0; i < (p.n === 'Les Menhirs' ? 2 : 9); i++) {
      const a = this.rng() * TAU, r = p.r * (.5 + this.rng() * .5), x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r, y = this.height(x, z);
      if (y < -.2 || this.busy(x, z, 1.6)) continue;
      const n = 1 + (this.rng() * 2.2 | 0);
      for (let k = 0; k < n; k++) this.prop('caisse', x, z, World.box(x - .75, y + k * 1.12, z - .55, x + .75, y + k * 1.12 + 1.1, z + .55), [this.bins.add(mat4(x, y + k * 1.12, z), pick2(this.rng, ['#2f8f9d', '#ffd21f', '#e8452f', '#7fb4a8']))], 70, 'bois');
    }
  },
  busy(x, z, r) { let b = false; this.near(x, z, r, s => { if (this.inXZ(s, x, z, r)) b = true; }); return b; },
  prop(kind, x, z, solid, inst, hp, mat) {
    const o = { kind, x, z, hp, max: hp, mat, inst, solids: [solid] };
    solid.obj = o; this.addSolid(solid); this.props.add(o); return o;
  },
  hitProp(o, dmg) {
    o.hp -= dmg; if (o.hp > 0 || o.gone) return;
    o.gone = true; o.inst.forEach(s => s.pool.remove(s)); o.solids.forEach(s => this.removeSolid(s)); this.props.delete(o);
    const s = o.solids[0]; Fx.burst(V3(o.x, (s.y0 + Math.min(s.y1, s.y0 + 4)) / 2, o.z), o.mat === 'bois' ? '#8c6238' : '#93908c', 16, 5); Sfx.play('crash', V3(o.x, s.y0, o.z));
  },
  nature() {
    const R = this.rng, M = this.vmat, S = this.scene;
    const pin = merge([[Cyl(.2, .36, 5, 7), '#7a4f31', [0, 2.4, 0], [0, 0, .06]], [Cyl(.09, .15, 2, 5), '#7a4f31', [.6, 4.2, .1], [0, 0, -.9]],
      [Ball(1, 1), '#2f6b4c', [-.1, 5.5, 0], [0, 0, 0], [2.3, .85, 2.1]], [Ball(1, 1), '#3f8157', [.5, 6.3, .3], [0, 1, 0], [1.6, .7, 1.5]], [Ball(1, 1), '#2a6146', [1.4, 4.9, .2], [0, .5, 0], [1.1, .5, 1]]]);
    const chene = merge([[Cyl(.24, .4, 3, 7), '#6b4a34', [0, 1.4, 0]], [Ball(1, 1), '#6f9a3e', [0, 4, 0], [0, 0, 0], [1.9, 1.6, 1.9]], [Ball(1, 1), '#86ad48', [.7, 4.9, .5], [1, 0, 0], [1.2, 1.1, 1.2]], [Ball(1, 1), '#5f8a3a', [-.9, 3.5, -.4], [0, 1, 0], [1.1, 1, 1.1]]]);
    const roc = merge([[new THREE.DodecahedronGeometry(1), '#9a9794', [0, .5, 0], [.3, .2, .1], [1.2, .9, 1]], [new THREE.DodecahedronGeometry(.6), '#85837f', [.9, .2, .5]]]);
    const menhir = merge([[Cyl(.42, .85, 4.4, 7), '#a19d95', [0, 2, 0], [.05, 0, .06]], [new THREE.DodecahedronGeometry(.45), '#a19d95', [-.12, 4.2, .1]]]);
    const buisson = merge([[Ball(.7, 1), '#5d8038', [0, .3, 0], [0, 0, 0], [1.2, .8, 1]], [Ball(.45, 1), '#ffd21f', [.3, .65, .2], [0, 0, 0], [1, .6, 1]], [Ball(.4, 1), '#f2c21c', [-.4, .6, -.1], [0, 0, 0], [1, .6, 1]]]);
    const touffe = merge([0, 1, 2, 3].map(i => [new THREE.ConeGeometry(.07, .6, 3), i % 2 ? '#ffffff' : '#d8e8c8', [Math.cos(i * 1.6) * .13, .26, Math.sin(i * 1.6) * .13], [Math.sin(i * 1.6) * .4, 0, -Math.cos(i * 1.6) * .4]]));
    const T = [new Pool(S, pin, M, 220), new Pool(S, chene, M, 160)], K = new Pool(S, roc, M, 120), N = new Pool(S, menhir, M, 40), B = new Pool(S, buisson, M, 260), F = new Pool(S, touffe, M, 4200, false);
    const m0 = POIS[3];
    for (let ring = 0; ring < 2; ring++) for (let i = 0; i < 9 + ring * 6; i++) {
      const a = i / (9 + ring * 6) * TAU, r = 9 + ring * 8, x = m0.x + Math.cos(a) * r, z = m0.z + Math.sin(a) * r;
      if (this.busy(x, z, 1.4)) continue;
      const y = this.height(x, z), s = .8 + R() * .5; this.prop('menhir', x, z, this.cyl(x, z, .75 * s, y - 1, y + 4.3 * s), [N.add(mat4(x, y, z, R() * 6, s))], 260, 'pierre');
    }
    const inPoi = (x, z, k) => POIS.some(p => Math.hypot(x - p.x, z - p.z) < p.r * k);
    for (let i = 0, n = 0; i < 4000 && n < 330; i++) {
      const x = (R() - .5) * 360, z = (R() - .5) * 360, h = this.height(x, z);
      if (h < -.1 || inPoi(x, z, .8) || this.roadDist(x, z) < 4 || (fbm(x / 26, z / 26) < .47 && R() < .85) || this.busy(x, z, 2)) continue;
      const k = h > 5 || R() < .55 ? 0 : 1, s = .85 + R() * .55; n++;
      this.prop('arbre', x, z, this.cyl(x, z, .4 * s, h - 1, h + 4.4 * s), [T[k].add(mat4(x, h - .1, z, R() * 6, s))], 130, 'bois');
    }
    for (let i = 0, n = 0; i < 900 && n < 95; i++) {
      const x = (R() - .5) * 370, z = (R() - .5) * 370, h = this.height(x, z);
      if (h < -3 || inPoi(x, z, .75) || this.roadDist(x, z) < 3.5 || this.busy(x, z, 2)) continue;
      const s = .8 + R() * 1.1; n++; this.prop('rocher', x, z, this.cyl(x, z, 1.05 * s, h - 1, h + 1.25 * s), [K.add(mat4(x, h, z, R() * 6, s))], 220, 'pierre');
    }
    const cc = new THREE.Color();
    for (let i = 0, b = 0, f = 0; i < 9000 && f < 4100; i++) {
      const x = (R() - .5) * 350, z = (R() - .5) * 350, h = this.height(x, z);
      if (h < -.05 || this.roadDist(x, z) < 3 || this.busy(x, z, .7) || Math.abs(this.height(x + 1, z) - h) + Math.abs(this.height(x, z + 1) - h) > .6) continue;
      const zone = fbm(x / 34 + 50, z / 34);
      if (b < 250 && !inPoi(x, z, .7) && (zone < .4 || R() < .02)) { b++; B.add(mat4(x, h, z, R() * 6, .7 + R() * .8)); continue; }
      f++; F.add(mat4(x, h, z, R() * 6, .7 + R() * .9), cc.set(zone > .59 ? '#d493b5' : zone < .36 ? '#cfc64e' : '#8fb84f'));
    }
  },
  tick(t, dt) { this.seaU.t.value = t; for (const f of this.anim) f(t); if (this.clouds) this.clouds.rotation.y = t * .004; this.dome.position.copy(G.camera.position); }
};
const pick2 = (R, a) => a[R() * a.length | 0];
