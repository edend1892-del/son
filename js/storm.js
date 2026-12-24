'use strict';
/* La tempête : un mur de pluie qui se resserre par paliers. */
const PHASES = [ // attente (s), resserrement (s), rayon, dégâts par seconde
  [50, 45, 112, 1], [35, 35, 70, 2], [30, 28, 40, 4], [24, 24, 20, 7], [16, 22, 7, 10], [10, 22, 0, 14]
];
const Storm = {
  init(scene) {
    this.cur = { x: 0, z: 0, r: 225 }; this.live = false; this.phase = 0; this.t = 0; this.shrinking = false; this.inside = 0; this.flash = 0; this.bolt = 4; this.hurtT = 0; this.pick();
    this.U = { t: { value: 0 }, flash: { value: 0 } };
    this.mesh = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 96, 1, true), new THREE.ShaderMaterial({
      uniforms: this.U, transparent: true, side: THREE.DoubleSide, depthWrite: false,
      vertexShader: `varying vec2 u; varying vec3 w; void main(){ u=uv; vec4 p=modelMatrix*vec4(position,1.); w=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; }`,
      fragmentShader: `varying vec2 u; varying vec3 w; uniform float t,flash;
        float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}
        float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
        void main(){
          vec2 a=vec2(atan(cameraPosition.x-w.x,cameraPosition.z-w.z),w.y); float c=(w.x+w.z)*.16;
          float cl=n(vec2(c*.6+t*.35,w.y*.045-t*.12))*.6+n(vec2(c*1.7-t*.5,w.y*.1-t*.3))*.4;
          float rain=smoothstep(.72,1.,n(vec2(c*9.+w.y*.5,w.y*.22+t*7.)));
          vec3 col=mix(vec3(.05,.17,.21),vec3(.27,.47,.50),cl)+rain*vec3(.35,.45,.45)*smoothstep(220.,40.,distance(cameraPosition,w))+flash*vec3(.6,.7,.7);
          float foot=smoothstep(5.,0.,w.y+1.3); col+=foot*vec3(.5,.6,.58);
          gl_FragColor=vec4(col,(.42+cl*.34+rain*.15+foot*.25)*smoothstep(95.,45.,w.y)*mix(1.,.5,smoothstep(70.,260.,distance(cameraPosition,w))));
          #include <colorspace_fragment>
        }`
    }));
    this.mesh.scale.set(1, 110, 1); this.mesh.position.y = 50; this.mesh.renderOrder = 5; scene.add(this.mesh);
    // pluie autour de la caméra
    const N = 700, a = new Float32Array(N * 6); this.drops = []; for (let i = 0; i < N; i++) this.drops.push([rand(-16, 16), rand(-9, 12), rand(-16, 16), rand(20, 30)]);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a, 3));
    this.rain = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#cfeeee', transparent: true, opacity: .45, fog: false })); this.rain.frustumCulled = false; this.rain.visible = false; scene.add(this.rain);
  },
  pick() {
    const P = PHASES[this.phase], c = this.cur, room = Math.max(0, c.r - P[2]) * (this.phase ? .75 : .5); let x, z, i = 0;
    do { const a = rand(TAU), d = Math.sqrt(Math.random()) * room; x = c.x + Math.cos(a) * d; z = c.z + Math.sin(a) * d; } while (i++ < 60 && (Math.hypot(x, z) > 110 || World.height(x, z) < .1));
    this.next = { x, z, r: P[2] }; this.from = { ...c };
  },
  start() { this.live = true; this.t = 0; },
  timeLeft() { const P = PHASES[this.phase]; return !P ? 0 : this.shrinking ? P[1] - this.t : P[0] - this.t; },
  outside(p) { return Math.hypot(p.x - this.cur.x, p.z - this.cur.z) > this.cur.r; },
  tick(dt) {
    if (this.live && this.phase < PHASES.length) {
      this.t += dt; const P = PHASES[this.phase];
      if (!this.shrinking && this.t >= P[0]) { this.shrinking = true; this.t = 0; UI.toast('La tempête se resserre', 'alert'); Sfx.play('horn'); }
      else if (this.shrinking) {
        const k = Math.min(1, this.t / P[1]); for (const q of ['x', 'z', 'r']) this.cur[q] = lerp(this.from[q], this.next[q], k);
        if (k >= 1) { this.phase++; this.shrinking = false; this.t = 0; if (this.phase < PHASES.length) { this.pick(); if (this.next.r > 15) this.supply(); } }
      }
      if ((this.hurtT += dt) >= 1) { this.hurtT = 0; const dps = PHASES[Math.min(this.phase, PHASES.length - 1)][3]; for (const a of G.actors) if (a.alive && a.mode === 'ground' && this.outside(a.pos)) a.hurt(dps, null, 'la tempête', false, true); }
    }
    this.mesh.position.x = this.cur.x; this.mesh.position.z = this.cur.z; const r = Math.max(.01, this.cur.r); this.mesh.scale.x = this.mesh.scale.z = r;
    const cam = G.camera.position, in_ = this.outside(cam) && G.state !== 'menu' ? 1 : 0; this.inside += (in_ - this.inside) * Math.min(1, dt * 2.5);
    if ((this.bolt -= dt) < 0) { this.bolt = rand(4, 11); this.flash = 1; if (G.state === 'play') G.after(rand(.3, 1.5), () => { const near = clamp(1 - (this.cur.r - dist2(cam, this.cur)) / 120, .08, 1); if (Sfx.ctx && !Sfx.muted) Sfx.noise(near * .8, 2.4, 260, 'lowpass', 1, .2); }); }
    this.flash = Math.max(0, this.flash - dt * 3); const fl = this.flash > .6 || (this.flash > .25 && this.flash < .4) ? 1 : 0; this.U.t.value += dt; this.U.flash.value = fl * .5;
    const k = this.inside; World.skyU.dark.value = World.seaU.dark.value = k; G.setMood(k, fl); Sfx.storm(k); this.rain.visible = k > .1;
    if (this.rain.visible) { const a = this.rain.geometry.attributes.position.array; this.drops.forEach((d, i) => { d[1] -= d[3] * dt; if (d[1] < -9) d[1] += 21; const x = cam.x + d[0] - d[1] * .25, y = cam.y + d[1], z = cam.z + d[2]; a.set([x, y, z, x - .18, y + .75, z], i * 6); }); this.rain.geometry.attributes.position.needsUpdate = true; this.rain.material.opacity = k * .45; }
  },
  supply() { const a = rand(TAU), d = this.next.r * rand(.2, .7), x = this.next.x + Math.cos(a) * d, z = this.next.z + Math.sin(a) * d; if (World.height(x, z) < SEA) return; Loot.crate(x, G.floorAt(x, z, 60, .3), z, true); UI.toast('Caisse de ravitaillement en vue'); }
};
