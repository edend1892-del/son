#include "synth.h"

#include <algorithm>
#include <cmath>

namespace {
constexpr double TAU = 6.283185307179586;
constexpr int R = Mixer::RATE;

struct Noise {
  uint32_t s = 0x1234567u;
  float operator()() {
    s = s * 1664525u + 1013904223u;
    return (float)((s >> 8) & 0xFFFF) / 32768.0f - 1.0f;
  }
};

// Chamberlin state-variable filter. q is damping (1/Q): small q = strong resonance.
struct SVF {
  float low = 0, band = 0;
  void run(float in, float fc, float q) {
    float f = 2.0f * (float)std::sin(3.14159265 * std::min(fc, R / 6.5f) / R);
    low += f * band;
    float high = in - low - q * band;
    band += f * high;
  }
  float bp(float in, float fc, float q) { run(in, fc, q); return band; }
  float lp(float in, float fc, float q) { run(in, fc, q); return low; }
};

std::vector<float> buf(double seconds) { return std::vector<float>((size_t)(seconds * R), 0.0f); }

void normalize(std::vector<float>& b, float peak) {
  float m = 0;
  for (float x : b) m = std::max(m, std::fabs(x));
  if (m > 0)
    for (float& x : b) x *= peak / m;
}

float tsec(size_t i) { return (float)i / (float)R; }

// Loops: blend the extra tail into the head with an equal-power crossfade so the loop point is seamless.
std::vector<float> loopify(const std::vector<float>& g, size_t n) {
  size_t x = g.size() - n;
  std::vector<float> out(g.begin(), g.begin() + n);
  for (size_t i = 0; i < x; ++i) {
    float a = (float)i / (float)x;
    out[i] = g[i] * std::sqrt(a) + g[n + i] * std::sqrt(1.0f - a);
  }
  return out;
}

std::vector<float> genPing() {
  auto b = buf(0.32);
  double ph = 0;
  for (size_t i = 0; i < b.size(); ++i) {
    float t = tsec(i);
    double f = 1450.0 + 1100.0 * std::exp(-t * 35.0);
    ph += TAU * f / R;
    float env = (1 - std::exp(-t * 900.0f)) * std::exp(-t * 17.0f);
    b[i] = (float)(std::sin(ph) + 0.18 * std::sin(2 * ph) * std::exp(-t * 50.0)) * env;
  }
  normalize(b, 0.8f);
  return b;
}

std::vector<float> genCrystal() {  // 2 s loop, every component completes an integer number of cycles
  auto b = buf(2.0);
  for (size_t i = 0; i < b.size(); ++i) {
    double t = (double)i / R;
    double trem = 0.75 + 0.25 * std::sin(TAU * 1.5 * t);
    double sh = 0.5 + 0.5 * std::sin(TAU * 0.5 * t + 1.0);
    double s = 0.45 * std::sin(TAU * 523.0 * t) + 0.30 * std::sin(TAU * 784.0 * t) * sh +
               0.22 * std::sin(TAU * 1046.5 * t) * (1 - sh) + 0.10 * std::sin(TAU * 1569.5 * t) * trem;
    b[i] = (float)(s * trem);
  }
  normalize(b, 0.5f);
  return b;
}

std::vector<float> genPickup() {
  auto b = buf(1.1);
  const float notes[] = {1046.5f, 1318.5f, 1568.0f, 2093.0f};
  for (int k = 0; k < 4; ++k) {
    size_t start = (size_t)(k * 0.065 * R);
    for (size_t i = start; i < b.size(); ++i) {
      float t = tsec(i - start), f = notes[k];
      float env = (1 - std::exp(-t * 600.0f)) * std::exp(-t * 6.5f);
      b[i] += 0.25f * env *
              (float)(std::sin(TAU * f * t) + 0.3 * std::sin(TAU * 2 * f * t) * std::exp(-t * 20.0) +
                      0.15 * std::sin(TAU * 3.01 * f * t) * std::exp(-t * 12.0));
    }
  }
  normalize(b, 0.7f);
  return b;
}

std::vector<float> genTing() {
  auto b = buf(0.7);
  const float f = 2349.0f;
  for (size_t i = 0; i < b.size(); ++i) {
    float t = tsec(i);
    float att = 1 - std::exp(-t * 1500.0f);
    b[i] = att * (float)(std::sin(TAU * f * t) * std::exp(-t * 7.0) +
                         0.4 * std::sin(TAU * f * 2.76 * t) * std::exp(-t * 14.0) +
                         0.2 * std::sin(TAU * f * 5.40 * t) * std::exp(-t * 25.0));
  }
  normalize(b, 0.55f);
  return b;
}

std::vector<float> genClick() {  // creature clicks: noise ticks through two resonators
  auto b = buf(0.55);
  std::vector<float> e(b.size(), 0.0f);
  Noise n;
  const float times[] = {0.0f, 0.085f, 0.16f, 0.245f, 0.31f};
  const float gains[] = {1.0f, 0.8f, 0.95f, 0.7f, 0.5f};
  for (int k = 0; k < 5; ++k) {
    size_t s = (size_t)(times[k] * R);
    for (size_t i = 0; i < (size_t)(0.005 * R) && s + i < e.size(); ++i)
      e[s + i] += n() * gains[k] * std::exp(-(float)i / (0.0012f * R));
  }
  SVF a, c;
  for (size_t i = 0; i < b.size(); ++i) b[i] = a.bp(e[i], 420.0f, 0.08f) + 0.5f * c.bp(e[i], 1300.0f, 0.15f);
  normalize(b, 0.8f);
  return b;
}

std::vector<float> genGrowl() {
  auto b = buf(1.3);
  Noise n;
  SVF f;
  double ph = 0;
  for (size_t i = 0; i < b.size(); ++i) {
    float t = tsec(i);
    double fr = 62 + 18 * std::sin(TAU * 6 * t) + 10 * std::sin(TAU * 2.3 * t);
    ph += fr / R;
    float saw = (float)(2 * (ph - std::floor(ph)) - 1);
    float env = std::min(1.0f, t / 0.25f) * std::min(1.0f, std::max(0.0f, (1.3f - t) / 0.55f));
    float x = saw * 0.7f + n() * 0.5f;
    float y = f.lp(x, 300 + 500 * env, 0.5f);
    b[i] = std::tanh(y * 2.5f) * env;
  }
  normalize(b, 0.8f);
  return b;
}

std::vector<float> genThreat() {
  auto b = buf(0.8);
  for (size_t i = 0; i < b.size(); ++i) {
    float t = tsec(i);
    float env = (1 - std::exp(-t * 30.0f)) * std::exp(-t * 4.0f);
    b[i] = env * (float)(std::sin(TAU * 92.5 * t) + std::sin(TAU * 98.0 * t) + 0.3 * std::sin(TAU * 185.0 * t) +
                         0.15 * std::sin(TAU * 277.0 * t));
  }
  normalize(b, 0.6f);
  return b;
}

std::vector<float> genHeart() {
  auto b = buf(0.55);
  const float starts[] = {0.0f, 0.17f};
  const float gains[] = {1.0f, 0.7f};
  for (int k = 0; k < 2; ++k) {
    size_t s = (size_t)(starts[k] * R);
    double ph = 0;
    for (size_t i = s; i < b.size(); ++i) {
      float t = tsec(i - s);
      ph += TAU * (48 + 30 * std::exp(-t * 30.0)) / R;
      float env = (1 - std::exp(-t * 300.0f)) * std::exp(-t * 22.0f);
      b[i] += gains[k] * env * (float)std::sin(ph);
    }
  }
  normalize(b, 0.9f);
  return b;
}

std::vector<float> genWhoosh() {
  auto b = buf(0.28);
  Noise n;
  SVF f;
  float T = 0.28f;
  for (size_t i = 0; i < b.size(); ++i) {
    float t = tsec(i);
    float env = std::pow((float)std::sin(3.14159265 * t / T), 2.0f);
    b[i] = f.bp(n(), 500 + 2500 * t / T, 0.6f) * env;
  }
  normalize(b, 0.5f);
  return b;
}

std::vector<float> genClack() {  // a pebble hitting rock, with one small bounce
  auto b = buf(0.38);
  std::vector<float> e(b.size(), 0.0f);
  Noise n;
  const float starts[] = {0.0f, 0.11f};
  const float gains[] = {1.0f, 0.45f};
  for (int k = 0; k < 2; ++k) {
    size_t s = (size_t)(starts[k] * R);
    for (size_t i = 0; i < (size_t)(0.003 * R); ++i) e[s + i] += n() * gains[k] * std::exp(-(float)i / (0.0008f * R));
  }
  SVF r1, r2, r3;
  for (size_t i = 0; i < b.size(); ++i)
    b[i] = r1.bp(e[i], 1150, 0.06f) + 0.8f * r2.bp(e[i], 1830, 0.08f) + 0.5f * r3.bp(e[i], 2950, 0.1f) + 0.3f * e[i];
  normalize(b, 0.8f);
  return b;
}

std::vector<float> genDeath() {
  auto b = buf(1.6);
  Noise n;
  SVF f;
  double ph = 0, ph2 = 0;
  for (size_t i = 0; i < b.size(); ++i) {
    float t = tsec(i);
    double fr = 35 + 320 * std::exp(-t * 2.5);
    ph += TAU * fr / R;
    ph2 += fr * 1.01 / R;
    float saw = (float)(2 * (ph2 - std::floor(ph2)) - 1);
    float s = (float)std::sin(ph) * 0.8f + saw * 0.3f + n() * 0.4f * std::exp(-t * 3.0f);
    s = f.lp(s, 900 * std::exp(-t * 1.2f) + 100, 0.6f);
    float env = (1 - std::exp(-t * 80.0f)) * (t < 1.2f ? 1.0f : (1.6f - t) / 0.4f);
    b[i] = std::tanh(2 * s) * env;
  }
  normalize(b, 0.85f);
  return b;
}

std::vector<float> genLevel() {
  auto b = buf(2.2);
  const float notes[] = {523.25f, 659.25f, 783.99f, 1046.5f, 1318.5f, 1568.0f};
  for (int k = 0; k < 6; ++k) {
    size_t s = (size_t)(k * 0.09 * R);
    for (size_t i = s; i < b.size(); ++i) {
      float t = tsec(i - s), f = notes[k];
      float env = (1 - std::exp(-t * 400.0f)) * std::exp(-t * 2.5f);
      b[i] += env * (float)(std::sin(TAU * f * t) + 0.25 * std::sin(TAU * 2 * f * t) * std::exp(-t * 6.0));
    }
  }
  normalize(b, 0.6f);
  return b;
}

std::vector<float> genWind() {  // 3 s seamless loop of moving filtered noise
  size_t n = 3 * R, x = R / 2;
  std::vector<float> g(n + x);
  Noise ns;
  SVF f, f2;
  for (size_t i = 0; i < g.size(); ++i) {
    float t = tsec(i);
    float fc = 380 + 220 * (float)std::sin(TAU * t / 3.0) + 120 * (float)std::sin(TAU * t / 1.3 + 1);
    float am = 0.6f + 0.4f * (float)std::sin(TAU * t / 1.5);
    float w = ns();
    g[i] = (f.bp(w, fc, 0.5f) + 0.5f * f2.bp(w, fc * 2.3f, 0.7f)) * am;
  }
  auto b = loopify(g, n);
  normalize(b, 0.5f);
  return b;
}

std::vector<float> genDrip() {
  auto b = buf(0.6);
  double ph = 0;
  for (size_t i = 0; i < b.size(); ++i) {
    float t = tsec(i);
    double fr = 700 + 1500 * (1 - std::exp(-t * 120.0));
    ph += TAU * fr / R;
    float env = (1 - std::exp(-t * 3000.0f)) * std::exp(-t * 40.0f);
    b[i] = (float)std::sin(ph) * env + 0.25f * (float)std::sin(TAU * 2600 * t) * std::exp(-t * 14.0f) *
                                           (1 - std::exp(-t * 400.0f));
  }
  normalize(b, 0.6f);
  return b;
}

std::vector<float> genBlip() {
  auto b = buf(0.1);
  for (size_t i = 0; i < b.size(); ++i) {
    float t = tsec(i);
    float env = (1 - std::exp(-t * 800.0f)) * std::exp(-t * 40.0f);
    b[i] = env * (float)(std::sin(TAU * 880 * t) + 0.5 * std::sin(TAU * 1320 * t));
  }
  normalize(b, 0.5f);
  return b;
}

std::vector<float> genGong() {
  auto b = buf(3.5);
  Noise n;
  const float ratio[] = {1.0f, 1.5f, 2.0f, 2.76f, 4.07f, 5.4f};
  const float gain[] = {1.0f, 0.5f, 0.6f, 0.35f, 0.2f, 0.1f};
  const float decay[] = {0.9f, 1.2f, 1.6f, 2.4f, 3.5f, 5.0f};
  for (size_t i = 0; i < b.size(); ++i) {
    float t = tsec(i);
    float s = 0;
    for (int k = 0; k < 6; ++k) s += gain[k] * (float)std::sin(TAU * 98.0 * ratio[k] * t) * std::exp(-t * decay[k]);
    s *= 1 - std::exp(-t * 200.0f);
    if (t < 0.012f) s += n() * 0.4f * (1 - t / 0.012f);
    b[i] = s;
  }
  normalize(b, 0.7f);
  return b;
}

std::vector<float> genDrone() {  // 8 s loop: all frequencies are multiples of 1/8 Hz
  auto b = buf(8.0);
  for (size_t i = 0; i < b.size(); ++i) {
    double t = (double)i / R;
    double s = 0.5 * std::sin(TAU * 55.0 * t) + 0.4 * std::sin(TAU * 55.375 * t) +
               0.2 * std::sin(TAU * 82.5 * t) * (0.5 + 0.5 * std::sin(TAU * 0.125 * t)) +
               0.12 * std::sin(TAU * 165.125 * t) * (0.5 + 0.5 * std::sin(TAU * 0.25 * t + 2));
    b[i] = (float)s;
  }
  normalize(b, 0.5f);
  return b;
}

std::vector<float> genFlap() {
  auto b = buf(0.14);
  Noise n;
  SVF f;
  for (size_t i = 0; i < b.size(); ++i) {
    float t = tsec(i);
    float env = std::pow((float)std::sin(3.14159265 * t / 0.14), 1.5f);
    b[i] = f.lp(n(), 700, 0.7f) * env;
  }
  normalize(b, 0.4f);
  return b;
}

float lpCoef(float lp) {
  lp = std::min(1.0f, std::max(0.0f, lp));
  if (lp >= 0.999f) return 1.0f;
  float fc = 200.0f * std::pow(110.0f, lp);  // 200 Hz .. 22 kHz
  return std::min(1.0f, 1.0f - std::exp(-6.2831853f * fc / R));
}

void panGains(float gain, float pan, float& l, float& r) {
  pan = std::min(1.0f, std::max(-1.0f, pan));
  float a = (pan + 1) * 0.7853982f;
  l = gain * std::cos(a);
  r = gain * std::sin(a);
}

constexpr float SMOOTH = 0.0023f;  // ~10 ms parameter smoothing
}  // namespace

Mixer::Mixer() {
  snd[SND_PING] = genPing();
  snd[SND_CRYSTAL] = genCrystal();
  snd[SND_PICKUP] = genPickup();
  snd[SND_TING] = genTing();
  snd[SND_CLICK] = genClick();
  snd[SND_GROWL] = genGrowl();
  snd[SND_THREAT] = genThreat();
  snd[SND_HEART] = genHeart();
  snd[SND_WHOOSH] = genWhoosh();
  snd[SND_CLACK] = genClack();
  snd[SND_DEATH] = genDeath();
  snd[SND_LEVEL] = genLevel();
  snd[SND_WIND] = genWind();
  snd[SND_DRIP] = genDrip();
  snd[SND_BLIP] = genBlip();
  snd[SND_GONG] = genGong();
  snd[SND_DRONE] = genDrone();
  snd[SND_FLAP] = genFlap();

  const int combLen[6] = {1116, 1188, 1277, 1356, 1422, 1491};
  const int apLen[3] = {556, 441, 341};
  for (int i = 0; i < 6; ++i) {
    combL[i].b.assign(combLen[i], 0.0f);
    combR[i].b.assign(combLen[i] + 23, 0.0f);
  }
  for (int i = 0; i < 3; ++i) {
    apL[i].b.assign(apLen[i], 0.0f);
    apR[i].b.assign(apLen[i] + 23, 0.0f);
  }
  accL.assign(1024, 0.0f);
  accR.assign(1024, 0.0f);
  accRev.assign(1024, 0.0f);
}

int Mixer::play(SoundId id, const Play& p) {
  if (!enabled || (p.gain <= 0.0005f && !p.loop)) return -1;
  std::lock_guard<std::mutex> lk(mtx);
  for (int i = 0; i < MAX_VOICES; ++i) {
    if (v[i].active) continue;
    Voice& x = v[i];
    x = Voice();
    x.active = true;
    genCounter = (genCounter + 1) & 0x7FFFFF;
    x.gen = genCounter;
    x.buf = &snd[id];
    x.pitch = p.pitch;
    x.loop = p.loop;
    x.delay = (int)(p.delay * RATE);
    panGains(p.gain, p.pan, x.tL, x.tR);
    x.gL = x.tL;
    x.gR = x.tR;
    x.lpA = x.lpT = lpCoef(p.lowpass);
    x.rev = p.reverb;
    return (int)(x.gen << 8) | i;
  }
  return -1;
}

Mixer::Voice* Mixer::find(int handle) {
  if (handle < 0) return nullptr;
  int idx = handle & 255;
  uint32_t gen = (uint32_t)handle >> 8;
  if (idx >= MAX_VOICES || !v[idx].active || v[idx].gen != gen) return nullptr;
  return &v[idx];
}

void Mixer::set(int handle, float gain, float pan, float lowpass) {
  std::lock_guard<std::mutex> lk(mtx);
  Voice* x = find(handle);
  if (!x) return;
  panGains(gain, pan, x->tL, x->tR);
  x->lpT = lpCoef(lowpass);
}

void Mixer::stop(int handle, float fade) {
  std::lock_guard<std::mutex> lk(mtx);
  Voice* x = find(handle);
  if (!x) return;
  x->fading = true;
  x->fadeStep = 1.0f / std::max(1.0f, fade * RATE);
}

int Mixer::activeVoices() {
  std::lock_guard<std::mutex> lk(mtx);
  int n = 0;
  for (auto& x : v) n += x.active;
  return n;
}

void Mixer::render(int16_t* out, int frames) {
  std::lock_guard<std::mutex> lk(mtx);
  while (frames > 0) {
    int n = std::min(frames, (int)accL.size());
    renderChunk(out, n);
    out += n * 2;
    frames -= n;
  }
}

void Mixer::renderChunk(int16_t* out, int frames) {
  std::fill(accL.begin(), accL.begin() + frames, 0.0f);
  std::fill(accR.begin(), accR.begin() + frames, 0.0f);
  std::fill(accRev.begin(), accRev.begin() + frames, 0.0f);

  for (Voice& x : v) {
    if (!x.active) continue;
    const std::vector<float>& b = *x.buf;
    const size_t len = b.size();
    for (int n = 0; n < frames; ++n) {
      if (x.delay > 0) { --x.delay; continue; }
      if (x.pos >= (double)len) {
        if (x.loop) x.pos -= (double)len;
        else { x.active = false; break; }
      }
      size_t i0 = (size_t)x.pos;
      float fr = (float)(x.pos - (double)i0);
      size_t i1 = i0 + 1;
      if (i1 >= len) i1 = x.loop ? 0 : i0;
      float s = b[i0] + (b[i1] - b[i0]) * fr;
      x.lpA += (x.lpT - x.lpA) * SMOOTH;
      x.lpS += x.lpA * (s - x.lpS);
      s = x.lpS;
      x.gL += (x.tL - x.gL) * SMOOTH;
      x.gR += (x.tR - x.gR) * SMOOTH;
      float fg = 1.0f;
      if (x.fading) {
        x.fadeG -= x.fadeStep;
        if (x.fadeG <= 0) { x.active = false; break; }
        fg = x.fadeG;
      }
      float l = s * x.gL * fg, r = s * x.gR * fg;
      accL[n] += l;
      accR[n] += r;
      accRev[n] += (l + r) * 0.5f * x.rev;
      x.pos += x.pitch;
    }
  }

  const float fb = 0.84f, damp = 0.35f;
  for (int n = 0; n < frames; ++n) {
    float in = accRev[n] * 0.045f;
    float wl = 0, wr = 0;
    for (int c = 0; c < 6; ++c) {
      Comb& L = combL[c];
      float o = L.b[L.i];
      L.store = o * (1 - damp) + L.store * damp;
      L.b[L.i] = in + L.store * fb;
      if (++L.i >= L.b.size()) L.i = 0;
      wl += o;
      Comb& Rr = combR[c];
      float o2 = Rr.b[Rr.i];
      Rr.store = o2 * (1 - damp) + Rr.store * damp;
      Rr.b[Rr.i] = in + Rr.store * fb;
      if (++Rr.i >= Rr.b.size()) Rr.i = 0;
      wr += o2;
    }
    for (int a = 0; a < 3; ++a) {
      Allpass& A = apL[a];
      float bo = A.b[A.i];
      A.b[A.i] = wl + bo * 0.5f;
      wl = bo - wl;
      if (++A.i >= A.b.size()) A.i = 0;
      Allpass& B = apR[a];
      float bo2 = B.b[B.i];
      B.b[B.i] = wr + bo2 * 0.5f;
      wr = bo2 - wr;
      if (++B.i >= B.b.size()) B.i = 0;
    }
    float ch[2] = {(accL[n] + wl) * master, (accR[n] + wr) * master};
    for (int c = 0; c < 2; ++c) {
      float s = ch[c];
      float a = std::fabs(s);
      if (a > 0.7f) s = (s > 0 ? 1.0f : -1.0f) * (0.7f + 0.3f * std::tanh((a - 0.7f) / 0.3f));  // soft knee limiter
      out[n * 2 + c] = (int16_t)std::lrint(s * 32000.0f);
    }
  }
}
