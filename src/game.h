// ECHO: a blind bat explores pitch-black caves with sonar. Platform-independent game logic and software renderer.
#pragma once
#include <cstdint>
#include <string>
#include <vector>

#include "platform.h"
#include "synth.h"

constexpr int TILE = 4;    // world pixels per map cell (caves are generated at 8 px, then smoothed)
constexpr int NRAY = 720;  // rays per sonar ping

struct Rng {
  uint64_t s;
  explicit Rng(uint64_t seed = 1) : s(seed ? seed : 0x9E3779B97F4A7C15ull) {}
  uint64_t next() {
    s ^= s << 13;
    s ^= s >> 7;
    s ^= s << 17;
    return s;
  }
  float f() { return (float)(next() >> 40) * (1.0f / 16777216.0f); }
  float range(float a, float b) { return a + (b - a) * f(); }
  int i(int n) { return n <= 0 ? 0 : (int)(next() % (uint64_t)n); }
};

struct Map {
  int w = 0, h = 0;
  std::vector<uint8_t> t;      // 1 = rock
  std::vector<uint8_t> known;  // rock cells already touched by a sonar wave
  bool wall(int x, int y) const { return x < 0 || y < 0 || x >= w || y >= h || t[(size_t)y * w + x]; }
  bool solid(float x, float y) const;
  bool circleHits(float x, float y, float r) const;
  float ray(float ox, float oy, float dx, float dy, float maxD, int* hitCell = nullptr, int* side = nullptr) const;
  bool los(float ax, float ay, float bx, float by) const;
  int openAround(int x, int y) const;
  // Navigation node (x, y) = the 3x3 block of cells whose top-left is (x, y): a body moves freely where it is open.
  bool nav(int x, int y) const {
    for (int dy = 0; dy < 3; ++dy)
      for (int dx = 0; dx < 3; ++dx)
        if (wall(x + dx, y + dy)) return false;
    return true;
  }
  bool roomy(int x, int y, int r) const;  // open margin of r cells around node (x, y)
};

constexpr int NSEG = 3;  // a sonar ray plus up to two reflections

struct Seg {
  float sx, sy, dx, dy, start, len;  // start = distance travelled before this segment
  int cell;                          // rock cell hit at the end, or -1
  bool hit;
};

struct Ping {
  float x, y, t, maxR, loud;
  uint8_t nseg[NRAY];
  Seg seg[NRAY][NSEG];
  std::vector<float> crystalAt, monsterAt;  // distance along the wave at which each thing is reached
  float exitAt;
};

struct Crystal {
  float x = 0, y = 0;
  bool taken = false, known = false;
  float reveal = 0, pitch = 1;
  int voice = -1;
};

struct Monster {
  float x = 0, y = 0, sx = 0, sy = 0;
  int state = 0;  // 0 wander, 1 hunt, 2 search
  std::vector<int> path;
  size_t pi = 0;
  float stateT = 0, soundT = 0, reveal = 0, gx = 0, gy = 0, retargetT = 0, stuckT = 0, anim = 0;
  float fx = 1, fy = 0, voice = 1;
  bool chasing = false;
};

struct Decoy { float x, y, vx, vy, t; };
struct Particle { float x, y, vx, vy, life, max, r, g, b; };
struct Ring { float x, y, t, dur, radius, r, g, b; };

class Game {
 public:
  enum State { TITLE, PLAYING, PAUSED, DYING, LEVEL_DONE, GAME_OVER };

  Game(Mixer* mixer, uint64_t seed, int bestScore);
  bool update(const Input& in, float dt);  // false = quit requested
  void render(Frame& f);
  void focusLost();

  // Everything below is public so the headless test harness can inspect and drive it.
  State state = TITLE;
  Mixer* mx;
  Rng rng, fxRng;
  Map map;
  float time = 0;
  int best = 0;

  float px = 0, py = 0, vx = 0, vy = 0, fx = 1, fy = 0;
  float flap = 0, invuln = 0, pingCd = 0, sprintT = 0;
  bool sprinting = false;
  int startCell = 0, exitCell = 0;
  float ex = 0, ey = 0, exitReveal = 0;
  bool exitOpen = false, exitKnown = false;
  int windVoice = -1, droneVoice = -1;

  int level = 1, score = 0, lives = 3, decoys = 3, lastBonus = 0;
  bool newRecord = false;
  float levelTime = 0, introT = 0, stateT = 0, shake = 0, flash = 0;
  float heartT = 0, dripT = 2, titlePingT = 0;
  float camX = 0, camY = 0;
  int pauseSel = 0;

  std::vector<Ping> pings;
  std::vector<Crystal> crystals;
  std::vector<Monster> monsters;
  std::vector<Decoy> thrown;
  std::vector<Particle> parts;
  std::vector<Ring> rings;

  std::string hint;
  float hintT = 0, hintAge = 0;
  bool hintSticky = false;
  bool everPinged = false, sawMonster = false, gotCrystal = false, sprintHintShown = false;

  // scratch for path finding
  std::vector<int> prev, qbuf, distStart;
  std::vector<uint32_t> mark;
  uint32_t stamp = 0;
  std::vector<uint16_t> vignette;

  // world
  void genCave(int coarseW, int coarseH);
  int bfs(int from, std::vector<int>& dist);
  bool findPath(int from, int to, std::vector<int>& out);
  int nearestNode(float x, float y, int maxRing) const;
  int cellOf(float x, float y) const { return nearestNode(x, y, 3); }  // navigation node under a body
  int nearestOpen(float x, float y) const { return nearestNode(x, y, 24); }
  float cellX(int c) const { return ((float)(c % map.w) + 1.5f) * TILE; }  // node centre
  float cellY(int c) const { return ((float)(c / map.w) + 1.5f) * TILE; }
  float cellDist(int a, int b) const;
  bool clearPath(float ax, float ay, float bx, float by, float r) const;
  void moveBody(float& x, float& y, float dx, float dy, float r);

  // flow
  void enterTitle();
  void newGame();
  void startLevel();
  void placeThings();
  void stopLevelAudio();
  void killPlayer();
  void respawn();
  void openExit();
  void levelDone();
  void gameOver();
  void showHint(const std::string& s, float dur);

  // simulation
  void updatePlaying(const Input& in, float dt);
  void updatePings(float dt);
  void updateMonsters(float dt);
  void updateDecoys(float dt);
  void updateAudio(float dt);
  void updateFx(float dt);
  void updateCamera(float dt, bool snap);
  void doPing(float x, float y, float maxR, float loud);
  float arrival(const Ping& p, float x, float y) const;
  void emitNoise(float x, float y, float radius);
  Play spatial(float x, float y, float range, float gain) const;
  void burst(float x, float y, int n, float speed, float r, float g, float b, float life);

  // drawing
  void drawMemory(uint32_t* fb, int cx, int cy);
  void drawGlow(uint32_t* fb, int cx, int cy);
  void drawPings(uint32_t* fb, int cx, int cy);
  void drawRings(uint32_t* fb, int cx, int cy);
  void drawEntities(uint32_t* fb, int cx, int cy);
  void drawPlayer(uint32_t* fb, int cx, int cy);
  void drawHud(uint32_t* fb, Frame& f);
  void postFx(uint32_t* fb);
  void text(Frame& f, float x, float y, const std::string& s, uint32_t col, FontId font, Align al, float alpha = 1);
};
