'use strict';
/* Tous les sons sont synthétisés : aucun fichier audio. */
const Sfx = {
  ctx: null, muted: false,
  init() {
    if (this.ctx) { this.ctx.resume(); return; }
    try {
      const A = window.AudioContext || window.webkitAudioContext, c = this.ctx = new A();
      this.out = c.createGain(); this.out.gain.value = this.muted ? 0 : .55;
      const comp = c.createDynamicsCompressor(); this.out.connect(comp); comp.connect(c.destination);
      const b = this.buf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const w = c.createBufferSource(); w.buffer = b; w.loop = true;
      this.windF = c.createBiquadFilter(); this.windF.type = 'lowpass'; this.windF.frequency.value = 320;
      this.wind = c.createGain(); this.wind.gain.value = .03;
      w.connect(this.windF); this.windF.connect(this.wind); this.wind.connect(this.out); w.start();
    } catch (e) { this.ctx = null; }
  },
  mute(m) { this.muted = m; if (this.ctx) this.out.gain.value = m ? 0 : .55; },
  storm(k) { // k : 0 = temps calme, 1 = dans la tempête
    if (!this.ctx) return;
    this.wind.gain.setTargetAtTime(.03 + k * .28, this.ctx.currentTime, .5);
    this.windF.frequency.setTargetAtTime(320 + k * 500, this.ctx.currentTime, .5);
  },
  noise(vol, dur, freq, type = 'lowpass', q = 1, slide = 1) {
    const c = this.ctx, t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.buf; f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    f.frequency.exponentialRampToValueAtTime(Math.max(40, freq * slide), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.out); s.start(t, Math.random()); s.stop(t + dur);
  },
  tone(vol, dur, f0, f1 = f0, type = 'sine', delay = 0) {
    const c = this.ctx, t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(vol, t + .008); g.gain.exponentialRampToValueAtTime(.001, t + dur);
    o.connect(g); g.connect(this.out); o.start(t); o.stop(t + dur + .02);
  },
  /* pos : position du son, atténuée par la distance à la caméra */
  play(name, pos) {
    if (!this.ctx || this.muted) return;
    let v = 1;
    if (pos && G.camera) { const d = G.camera.position.distanceTo(pos); if (d > 130) return; v = 1 / (1 + d * .09); }
    const n = (...a) => { a[0] *= v; this.noise(...a); }, t = (...a) => { a[0] *= v; this.tone(...a); };
    switch (name) {
      case 'cloueuse': n(.5, .11, 2600, 'lowpass', 1, .3); t(.22, .07, 210, 70, 'square'); break;
      case 'crecelle': n(.35, .07, 3600, 'bandpass', 1.2, .5); t(.13, .05, 330, 120, 'square'); break;
      case 'tromblon': n(.95, .34, 1500, 'lowpass', 1, .12); t(.5, .22, 120, 38); break;
      case 'harpon': n(.6, .3, 3200, 'lowpass', 1, .1); t(.4, .3, 480, 60, 'sawtooth'); break;
      case 'fusee': n(.6, .5, 700, 'bandpass', 1, 3); t(.3, .3, 160, 50); break;
      case 'boom': n(1.3, .9, 900, 'lowpass', 1, .07); t(.8, .55, 95, 26); break;
      case 'swing': n(.2, .14, 900, 'bandpass', 2, 2.2); break;
      case 'bois': t(.35, .08, 260, 130, 'triangle'); n(.25, .06, 1500); break;
      case 'pierre': t(.25, .07, 720, 420, 'triangle'); n(.3, .06, 3500, 'highpass'); break;
      case 'build': t(.3, .07, 190, 250, 'triangle'); n(.2, .05, 1900); break;
      case 'crash': n(.7, .42, 1100, 'lowpass', 1, .2); t(.3, .2, 140, 50, 'triangle'); break;
      case 'hit': t(.28, .06, 1250, 950, 'triangle'); break;
      case 'head': t(.32, .09, 1900, 1500, 'triangle'); t(.2, .12, 2500, 2100, 'triangle', .04); break;
      case 'hurt': n(.4, .13, 600); t(.3, .12, 170, 90, 'sawtooth'); break;
      case 'kill': t(.3, .12, 660); t(.3, .2, 990, 990, 'sine', .09); break;
      case 'pickup': t(.2, .07, 620, 860, 'triangle'); break;
      case 'chest': [523, 659, 784, 1046].forEach((f, i) => t(.2, .28, f, f, 'triangle', i * .07)); break;
      case 'reload': n(.2, .04, 2800, 'bandpass', 3); t(.14, .05, 420, 300, 'square', .1); break;
      case 'empty': t(.15, .03, 900, 700, 'square'); break;
      case 'heal': t(.2, .3, 440, 880); break;
      case 'step': n(.07, .05, 520); break;
      case 'jump': n(.12, .1, 700, 'bandpass', 1, 1.5); break;
      case 'horn': t(.4, 1.6, 116, 112, 'sawtooth'); t(.3, 1.6, 174, 170, 'sawtooth'); break;
      case 'thunder': n(1, 2.4, 260, 'lowpass', 1, .2); break;
      case 'win': [392, 523, 659, 784, 1046].forEach((f, i) => t(.3, .5, f, f, 'triangle', i * .13)); break;
      case 'lose': [392, 330, 262].forEach((f, i) => t(.3, .5, f, f * .97, 'triangle', i * .2)); break;
    }
  }
};
