// Procedural sound effects and a small stereo mixer with per-voice pan, low-pass, delay and a reverb send.
#pragma once
#include <cstdint>
#include <mutex>
#include <vector>

enum SoundId {
  SND_PING, SND_CRYSTAL, SND_PICKUP, SND_TING, SND_CLICK, SND_GROWL, SND_THREAT,
  SND_HEART, SND_WHOOSH, SND_CLACK, SND_DEATH, SND_LEVEL, SND_WIND, SND_DRIP,
  SND_BLIP, SND_GONG, SND_DRONE, SND_FLAP, SND_COUNT
};

struct Play {
  float gain = 1.0f;
  float pan = 0.0f;      // -1 left .. +1 right
  float lowpass = 1.0f;  // 1 = open, towards 0 = muffled
  float pitch = 1.0f;
  float delay = 0.0f;    // seconds before the voice starts
  float reverb = 0.25f;  // reverb send
  bool loop = false;
};

class Mixer {
 public:
  static constexpr int RATE = 44100;
  static constexpr int MAX_VOICES = 96;

  Mixer();
  // Returns a handle (>= 0) or -1 when no voice is free or audio is disabled.
  int play(SoundId id, const Play& p);
  void set(int handle, float gain, float pan, float lowpass);
  void stop(int handle, float fadeSeconds = 0.08f);
  void render(int16_t* out, int frames);  // interleaved stereo
  void setEnabled(bool e) { enabled = e; }
  int activeVoices();

  float master = 0.9f;

 private:
  struct Voice {
    bool active = false;
    uint32_t gen = 0;
    const std::vector<float>* buf = nullptr;
    double pos = 0;
    float pitch = 1;
    bool loop = false;
    int delay = 0;
    float gL = 0, gR = 0, tL = 0, tR = 0;
    float lpA = 1, lpT = 1, lpS = 0;
    float rev = 0;
    bool fading = false;
    float fadeG = 1, fadeStep = 0;
  };
  struct Comb {
    std::vector<float> b;
    size_t i = 0;
    float store = 0;
  };
  struct Allpass {
    std::vector<float> b;
    size_t i = 0;
  };

  Voice* find(int handle);
  void renderChunk(int16_t* out, int frames);

  std::vector<float> snd[SND_COUNT];
  Voice v[MAX_VOICES];
  uint32_t genCounter = 0;
  Comb combL[6], combR[6];
  Allpass apL[3], apR[3];
  std::vector<float> accL, accR, accRev;
  bool enabled = true;
  std::mutex mtx;
};
