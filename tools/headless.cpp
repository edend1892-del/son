// Headless test harness: runs the real game code with a simple bot, saves frames (PPM) and audio (WAV),
// and prints what happened. Lets the game be checked on Linux without Windows.
//   headless shots <outdir> [seed]        scripted run with screenshots, 90 s
//   headless sim <seconds> [seed]          fast bot simulation, prints statistics
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string>
#include <vector>

#include "../src/game.h"

namespace {
void savePPM(const std::string& path, const uint32_t* px) {
  FILE* f = std::fopen(path.c_str(), "wb");
  if (!f) return;
  std::fprintf(f, "P6\n%d %d\n255\n", SCREEN_W, SCREEN_H);
  std::vector<uint8_t> row(SCREEN_W * 3);
  for (int y = 0; y < SCREEN_H; ++y) {
    for (int x = 0; x < SCREEN_W; ++x) {
      uint32_t p = px[y * SCREEN_W + x];
      row[x * 3] = (p >> 16) & 255;
      row[x * 3 + 1] = (p >> 8) & 255;
      row[x * 3 + 2] = p & 255;
    }
    std::fwrite(row.data(), 1, row.size(), f);
  }
  std::fclose(f);
}

void saveWav(const std::string& path, const std::vector<int16_t>& s) {
  FILE* f = std::fopen(path.c_str(), "wb");
  if (!f) return;
  auto u32 = [&](uint32_t v) { std::fwrite(&v, 4, 1, f); };
  auto u16 = [&](uint16_t v) { std::fwrite(&v, 2, 1, f); };
  uint32_t bytes = (uint32_t)(s.size() * 2);
  std::fwrite("RIFF", 1, 4, f); u32(36 + bytes); std::fwrite("WAVEfmt ", 1, 8, f);
  u32(16); u16(1); u16(2); u32(Mixer::RATE); u32(Mixer::RATE * 4); u16(4); u16(16);
  std::fwrite("data", 1, 4, f); u32(bytes);
  std::fwrite(s.data(), 2, s.size(), f);
  std::fclose(f);
}

const char* stateName(Game::State s) {
  switch (s) {
    case Game::TITLE: return "TITLE";
    case Game::PLAYING: return "PLAYING";
    case Game::PAUSED: return "PAUSED";
    case Game::DYING: return "DYING";
    case Game::LEVEL_DONE: return "LEVEL_DONE";
    case Game::GAME_OVER: return "GAME_OVER";
  }
  return "?";
}

// Plays like a careful human: follows the nearest crystal's song, pings now and then,
// and runs away (sprinting, pebble thrown behind) when a hunting creature gets close.
struct Bot {
  std::vector<int> path, dm, dp;
  float repath = 0, pingT = 1.0f, decoyCd = 0, fleeT = 0;
  float fleeX = 0, fleeY = 0;
  void step(Game& g, Input& in, float dt) {
    if (g.state != Game::PLAYING) return;
    float tx = 0, ty = 0, bestD = 1e9f;
    for (const Crystal& c : g.crystals)
      if (!c.taken) {
        float d = std::hypot(c.x - g.px, c.y - g.py);
        if (d < bestD) { bestD = d; tx = c.x; ty = c.y; }
      }
    if (bestD > 1e8f) { tx = g.ex; ty = g.ey; }

    const Monster* threat = nullptr;
    float td = 1e9f;
    for (const Monster& m : g.monsters) {
      float d = std::hypot(m.x - g.px, m.y - g.py);
      if (m.state == 1 && d < 110 && d < td) { td = d; threat = &m; }
    }
    fleeT -= dt;
    if (threat && fleeT <= 0) {  // pick a nearby spot that is far from the creature
      g.bfs(g.cellOf(threat->x, threat->y), dm);
      g.bfs(g.cellOf(g.px, g.py), dp);
      int best = -1;
      float score = -1e9f;
      for (size_t i = 0; i < dp.size(); ++i) {  // far from the creature, reachable well before it
        if (dp[i] < 8 || dp[i] > 90 || dm[i] < 0 || dp[i] > dm[i] * 0.8f) continue;
        float sc = dm[i] - 0.5f * dp[i];
        if (sc > score) { score = sc; best = (int)i; }
      }
      if (best >= 0) { fleeX = g.cellX(best); fleeY = g.cellY(best); fleeT = 1.5f; repath = 0; }
      if (decoyCd <= 0 && g.decoys > 0) {  // face the creature for a moment and throw the pebble past it
        g.fx = (threat->x - g.px) / td;
        g.fy = (threat->y - g.py) / td;
        in.pressed[K_DECOY] = true;
        decoyCd = 4;
      }
    }
    bool fleeing = fleeT > 0;
    if (fleeing) { tx = fleeX; ty = fleeY; in.down[K_SPRINT] = threat != nullptr; }

    repath -= dt;
    if (repath <= 0) {
      g.findPath(g.cellOf(g.px, g.py), g.cellOf(tx, ty), path);
      repath = 0.25f;
    }
    float wx = tx, wy = ty;
    if (!path.empty()) {
      size_t k = 0;
      while (k + 1 < path.size() && k < 8 && g.clearPath(g.px, g.py, g.cellX(path[k + 1]), g.cellY(path[k + 1]), 3.5f)) ++k;
      wx = g.cellX(path[k]);
      wy = g.cellY(path[k]);
    }
    float dx = wx - g.px, dy = wy - g.py;
    in.down[K_RIGHT] = dx > 1.5f;
    in.down[K_LEFT] = dx < -1.5f;
    in.down[K_DOWN] = dy > 1.5f;
    in.down[K_UP] = dy < -1.5f;

    pingT -= dt;
    if (pingT <= 0 && !fleeing) { in.pressed[K_PING] = true; pingT = 3.0f; }
    decoyCd -= dt;
  }
};
}  // namespace

int main(int argc, char** argv) {
  std::string mode = argc > 1 ? argv[1] : "shots";
  const float dt = 1.0f / 60.0f;
  Mixer mixer;
  uint64_t seed = argc > 3 ? std::strtoull(argv[3], nullptr, 10) : 1234;
  Game game(&mixer, seed, 0);
  std::vector<uint32_t> px(SCREEN_W * SCREEN_H);
  Frame frame;
  frame.pixels = px.data();
  Bot bot;

  if (mode == "map") {  // dump whole levels: rock grey, start amber, exit green, crystals violet, creatures red
    std::string out = argc > 2 ? argv[2] : ".";
    for (int lv = 1; lv <= 6; lv += 1) {
      game.level = lv;
      game.startLevel();
      int W = game.map.w, H = game.map.h;
      std::vector<uint32_t> img((size_t)W * H);
      for (int i = 0; i < W * H; ++i) img[i] = game.map.t[i] ? 0x404850 : 0x08080C;
      auto dot = [&](float x, float y, uint32_t c) {
        int cx = (int)(x / TILE), cy = (int)(y / TILE);
        for (int dy = -2; dy <= 2; ++dy)
          for (int dx = -2; dx <= 2; ++dx)
            if (cx + dx >= 0 && cy + dy >= 0 && cx + dx < W && cy + dy < H) img[(cy + dy) * W + cx + dx] = c;
      };
      dot(game.px, game.py, 0xFFC080);
      dot(game.ex, game.ey, 0x60FF90);
      for (auto& c : game.crystals) dot(c.x, c.y, 0xC080FF);
      for (auto& m : game.monsters) dot(m.x, m.y, 0xFF4040);
      std::string path = out + "/map_l" + std::to_string(lv) + ".ppm";
      FILE* f = std::fopen(path.c_str(), "wb");
      std::fprintf(f, "P6\n%d %d\n255\n", W, H);
      for (uint32_t p : img) { uint8_t c3[3] = {(uint8_t)(p >> 16), (uint8_t)(p >> 8), (uint8_t)p}; std::fwrite(c3, 1, 3, f); }
      std::fclose(f);
      std::printf("level %d: %dx%d cells, %zu crystals, %zu creatures\n", lv, W, H, game.crystals.size(), game.monsters.size());
    }
    return 0;
  }

  if (mode == "sim") {
    float seconds = argc > 2 ? (float)std::atof(argv[2]) : 600;
    int frames = (int)(seconds * 60);
    Game::State last = game.state;
    int deaths = 0, maxLevel = 0, games = 0, gameOvers = 0;
    double worstMs = 0, sumMs = 0;
    std::vector<int16_t> audio(735 * 2);
    float peak = 0;
    std::vector<std::string> trace;
    int dumped = 0;
    for (int f = 0; f < frames; ++f) {
      Input in;
      if (game.state == Game::TITLE || (game.state == Game::GAME_OVER && game.stateT > 1.5f)) in.pressed[K_ENTER] = true;
      bot.step(game, in, dt);
      if (std::getenv("TRACE") && game.state == Game::PLAYING) {
        char line[256];
        const Monster* nm = nullptr;
        float nd = 1e9f;
        for (const Monster& m : game.monsters) {
          float d = std::hypot(m.x - game.px, m.y - game.py);
          if (d < nd) { nd = d; nm = &m; }
        }
        std::snprintf(line, sizeof line, "f%d p=(%.1f,%.1f) v=(%.0f,%.0f) keys=%d%d%d%d sp=%d flee=%.2f | mon=(%.1f,%.1f) st=%d ch=%d d=%.1f pi=%zu/%zu",
                      f, game.px, game.py, game.vx, game.vy, in.down[K_UP], in.down[K_DOWN], in.down[K_LEFT], in.down[K_RIGHT],
                      in.down[K_SPRINT], bot.fleeT, nm ? nm->x : 0, nm ? nm->y : 0, nm ? nm->state : -1, nm ? (int)nm->chasing : 0, nd,
                      nm ? nm->pi : 0, nm ? nm->path.size() : 0);
        trace.push_back(line);
        if (trace.size() > 50) trace.erase(trace.begin());
      }
      auto t0 = std::chrono::steady_clock::now();
      game.update(in, dt);
      frame.texts.clear();
      game.render(frame);
      double ms = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - t0).count();
      worstMs = std::max(worstMs, ms);
      sumMs += ms;
      mixer.render(audio.data(), 735);
      for (int16_t s : audio) peak = std::max(peak, std::fabs((float)s) / 32767.0f);
      if (game.state != last) {
        if (game.state == Game::DYING) {
          ++deaths;
          const Monster* nm = nullptr;
          float nd = 1e9f;
          for (const Monster& m : game.monsters) {
            float d = std::hypot(m.x - game.px, m.y - game.py);
            if (d < nd) { nd = d; nm = &m; }
          }
          if (nm) std::printf("   death: killer state=%d chasing=%d t_since_respawn=%.1f\n", nm->state, (int)nm->chasing, game.levelTime);
          if (std::getenv("TRACE") && dumped++ < 2) {
            for (size_t k = 0; k < trace.size(); k += 3) std::printf("     %s\n", trace[k].c_str());
          }
        }
        if (game.state == Game::GAME_OVER) ++gameOvers;
        if (game.state == Game::PLAYING && last == Game::TITLE) ++games;
        std::printf("t=%7.1fs  %-10s -> %-10s  level=%d score=%d lives=%d\n", f * dt, stateName(last), stateName(game.state),
                    game.level, game.score, game.lives);
        last = game.state;
      }
      maxLevel = std::max(maxLevel, game.level);
    }
    std::printf("SUMMARY seconds=%.0f games=%d deaths=%d gameovers=%d maxLevel=%d frame(avg)=%.2fms frame(worst)=%.2fms "
                "audioPeak=%.3f voices=%d\n",
                seconds, games, deaths, gameOvers, maxLevel, sumMs / frames, worstMs, peak, mixer.activeVoices());
    return 0;
  }

  std::string out = argc > 2 ? argv[2] : ".";
  std::vector<int16_t> wav;
  std::vector<int16_t> audio(735 * 2);
  FILE* log = std::fopen((out + "/texts.txt").c_str(), "w");
  const int shotsAt[] = {90, 200, 262, 290, 330, 600, 1200, 1800, 2400, 3000, 3600, 4200, 4800, 5400};
  Game::State last = game.state;
  float pendingShot = -1;
  std::string pendingName;
  int frames = 90 * 60;
  double rms = 0;
  float peak = 0;
  for (int f = 0; f < frames; ++f) {
    Input in;
    if (f == 120) in.pressed[K_ENTER] = true;  // start at t = 2 s
    if (f >= 240 && f < 250) in.down[K_RIGHT] = true;
    if (f == 250) in.pressed[K_PING] = true;  // first echo by hand
    if (f > 400) bot.step(game, in, dt);
    if (game.state == Game::GAME_OVER && game.stateT > 2) in.pressed[K_ENTER] = true;
    game.update(in, dt);
    frame.texts.clear();
    game.render(frame);
    mixer.render(audio.data(), 735);
    for (int16_t s : audio) {
      float v = s / 32767.0f;
      peak = std::max(peak, std::fabs(v));
      rms += v * v;
    }
    wav.insert(wav.end(), audio.begin(), audio.end());

    bool shoot = false;
    std::string name = "f" + std::to_string(f);
    for (int s : shotsAt) shoot = shoot || s == f;
    if (game.state != last) {
      std::printf("t=%6.2fs %s -> %s (level %d, score %d)\n", f * dt, stateName(last), stateName(game.state), game.level, game.score);
      if (game.state == Game::LEVEL_DONE || game.state == Game::DYING || game.state == Game::GAME_OVER) {
        pendingShot = f + 40;
        pendingName = std::string(stateName(game.state)) + "_" + std::to_string(f);
      }
      last = game.state;
    }
    if (pendingShot >= 0 && f == (int)pendingShot) {
      shoot = true;
      name = pendingName;
      pendingShot = -1;
    }
    if (shoot) {
      savePPM(out + "/" + name + ".ppm", px.data());
      std::fprintf(log, "== %s (state %s)\n", name.c_str(), stateName(game.state));
      for (const TextCmd& t : frame.texts) std::fprintf(log, "  (%5.1f,%5.1f) f%d a%d #%06X  %s\n", t.x, t.y, t.font, t.align, t.color, t.text.c_str());
    }
  }
  std::fclose(log);
  saveWav(out + "/audio.wav", wav);
  std::printf("audio: peak=%.3f rms=%.4f\n", peak, std::sqrt(rms / wav.size()));
  return 0;
}
