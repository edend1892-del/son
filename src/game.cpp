#include "game.h"

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstring>

namespace {
constexpr float PI = 3.14159265358979f;
constexpr float WAVE_SPEED = 330.0f;   // px/s, sonar front
constexpr float PING_R = 240.0f;       // how far a ping reveals
constexpr float DOT_LIFE = 3.4f;       // seconds a revealed rock point stays lit
constexpr float GLOW_R = 30.0f;        // the bat's own faint aura
constexpr float PLAYER_R = 3.0f;
constexpr float MON_R = 3.5f;
constexpr float SPEED = 85.0f;
constexpr float SPRINT = 150.0f;
constexpr float PING_COOLDOWN = 0.65f;

float COS[NRAY], SIN[NRAY];

template <class T>
T clampv(T v, T a, T b) { return v < a ? a : (v > b ? b : v); }
float len(float x, float y) { return std::sqrt(x * x + y * y); }

Play P(float gain, float pan = 0, float lp = 1, float pitch = 1, float delay = 0, float rev = 0.25f, bool loop = false) {
  Play p;
  p.gain = gain;
  p.pan = pan;
  p.lowpass = lp;
  p.pitch = pitch;
  p.delay = delay;
  p.reverb = rev;
  p.loop = loop;
  return p;
}

inline void addPx(uint32_t* fb, int x, int y, float r, float g, float b) {
  if ((unsigned)x >= (unsigned)SCREEN_W || (unsigned)y >= (unsigned)SCREEN_H) return;
  uint32_t& p = fb[y * SCREEN_W + x];
  int nr = (int)((p >> 16) & 255) + (int)r;
  int ng = (int)((p >> 8) & 255) + (int)g;
  int nb = (int)(p & 255) + (int)b;
  nr = nr > 255 ? 255 : nr;
  ng = ng > 255 ? 255 : ng;
  nb = nb > 255 ? 255 : nb;
  p = (uint32_t)(nr << 16 | ng << 8 | nb);
}

inline void glowPx(uint32_t* fb, int x, int y, float r, float g, float b) {
  addPx(fb, x, y, r, g, b);
  const float k = 0.35f, d = 0.12f;
  addPx(fb, x + 1, y, r * k, g * k, b * k);
  addPx(fb, x - 1, y, r * k, g * k, b * k);
  addPx(fb, x, y + 1, r * k, g * k, b * k);
  addPx(fb, x, y - 1, r * k, g * k, b * k);
  addPx(fb, x + 1, y + 1, r * d, g * d, b * d);
  addPx(fb, x - 1, y + 1, r * d, g * d, b * d);
  addPx(fb, x + 1, y - 1, r * d, g * d, b * d);
  addPx(fb, x - 1, y - 1, r * d, g * d, b * d);
}

void halo(uint32_t* fb, int x, int y, int rad, float r, float g, float b) {
  for (int dy = -rad; dy <= rad; ++dy)
    for (int dx = -rad; dx <= rad; ++dx) {
      float d = len((float)dx, (float)dy);
      if (d > rad) continue;
      float k = 1 - d / rad;
      k *= k;
      addPx(fb, x + dx, y + dy, r * k, g * k, b * k);
    }
}

void sprite(uint32_t* fb, int x, int y, const char* const* rows, int n, float r, float g, float b) {
  for (int j = 0; j < n; ++j)
    for (int i = 0; rows[j][i]; ++i) {
      char c = rows[j][i];
      if (c == 'X') addPx(fb, x + i, y + j, r, g, b);
      else if (c == 'o') addPx(fb, x + i, y + j, r * 0.35f, g * 0.35f, b * 0.35f);
      else if (c == 'O') addPx(fb, x + i, y + j, std::min(255.f, r * 1.6f + 60), std::min(255.f, g * 1.6f + 60), std::min(255.f, b * 1.6f + 60));
    }
}

const char* const BAT[2][5] = {
    {"X.........X", "XX..X.X..XX", ".XXXXXXXXX.", "..XXXXXXX..", "....XXX...."},
    {"....X.X....", "...XXXXX...", ".XXXXXXXXX.", "XX.XXXXX.XX", "X...XXX...X"}};
const char* const GEM[7] = {"...X...", "..XXX..", ".XXOXX.", "XXOOOXX", ".XXOXX.", "..XXX..", "...X..."};
const char* const HEART[6] = {".XX.XX.", "XXXXXXX", "XXXXXXX", ".XXXXX.", "..XXX..", "...X..."};
const char* const GEM_ICON[5] = {"..X..", ".XXX.", "XXXXX", ".XXX.", "..X.."};
const char* const GEM_EMPTY[5] = {"..X..", ".X.X.", "X...X", ".X.X.", "..X.."};
const char* const PEBBLE[4] = {".XX.", "XXXX", "XXXX", ".XX."};

uint32_t rgb(int r, int g, int b) { return (uint32_t)(clampv(r, 0, 255) << 16 | clampv(g, 0, 255) << 8 | clampv(b, 0, 255)); }
}  // namespace

// ------------------------------------------------------------------------------------------------ Map

bool Map::solid(float x, float y) const { return wall((int)std::floor(x / TILE), (int)std::floor(y / TILE)); }

bool Map::circleHits(float x, float y, float r) const {
  int x0 = (int)std::floor((x - r) / TILE), x1 = (int)std::floor((x + r) / TILE);
  int y0 = (int)std::floor((y - r) / TILE), y1 = (int)std::floor((y + r) / TILE);
  for (int ty = y0; ty <= y1; ++ty)
    for (int tx = x0; tx <= x1; ++tx) {
      if (!wall(tx, ty)) continue;
      float cx = clampv(x, (float)(tx * TILE), (float)(tx * TILE + TILE));
      float cy = clampv(y, (float)(ty * TILE), (float)(ty * TILE + TILE));
      float dx = x - cx, dy = y - cy;
      if (dx * dx + dy * dy < r * r) return true;
    }
  return false;
}

float Map::ray(float ox, float oy, float dx, float dy, float maxD, int* hitCell, int* side) const {
  if (hitCell) *hitCell = -1;
  int sd = 0;
  float x = ox / TILE, y = oy / TILE;
  int mx = (int)std::floor(x), my = (int)std::floor(y);
  if (wall(mx, my)) {
    if (hitCell && mx >= 0 && my >= 0 && mx < w && my < h) *hitCell = my * w + mx;
    return 0.0f;
  }
  float ddx = dx == 0 ? 1e30f : std::fabs(1.0f / dx);
  float ddy = dy == 0 ? 1e30f : std::fabs(1.0f / dy);
  int sx, sy;
  float tx, ty;
  if (dx < 0) { sx = -1; tx = (x - mx) * ddx; } else { sx = 1; tx = (mx + 1 - x) * ddx; }
  if (dy < 0) { sy = -1; ty = (y - my) * ddy; } else { sy = 1; ty = (my + 1 - y) * ddy; }
  float maxT = maxD / TILE;
  for (;;) {
    float t;
    if (tx < ty) { t = tx; tx += ddx; mx += sx; sd = 0; } else { t = ty; ty += ddy; my += sy; sd = 1; }
    if (t > maxT) return maxD;
    if (wall(mx, my)) {
      if (hitCell && mx >= 0 && my >= 0 && mx < w && my < h) *hitCell = my * w + mx;
      if (side) *side = sd;
      return t * TILE;
    }
  }
}

bool Map::los(float ax, float ay, float bx, float by) const {
  float dx = bx - ax, dy = by - ay, d = std::sqrt(dx * dx + dy * dy);
  if (d < 0.5f) return true;
  return ray(ax, ay, dx / d, dy / d, d) >= d - 0.01f;
}

int Map::openAround(int x, int y) const {
  int n = 0;
  for (int dy = -1; dy <= 1; ++dy)
    for (int dx = -1; dx <= 1; ++dx)
      if ((dx || dy) && !wall(x + dx, y + dy)) ++n;
  return n;
}

bool Map::roomy(int x, int y, int r) const {
  for (int dy = -r; dy <= r + 2; ++dy)
    for (int dx = -r; dx <= r + 2; ++dx)
      if (wall(x + dx, y + dy)) return false;
  return true;
}

// ------------------------------------------------------------------------------------------------ setup

Game::Game(Mixer* mixer, uint64_t seed, int bestScore) : mx(mixer), rng(seed), fxRng(seed * 31 + 7), best(bestScore) {
  for (int i = 0; i < NRAY; ++i) {
    float a = (float)i * 2 * PI / NRAY;
    COS[i] = std::cos(a);
    SIN[i] = std::sin(a);
  }
  vignette.resize(SCREEN_W * SCREEN_H);
  for (int y = 0; y < SCREEN_H; ++y)
    for (int x = 0; x < SCREEN_W; ++x) {
      float nx = (x - SCREEN_W * 0.5f) / (SCREEN_W * 0.5f), ny = (y - SCREEN_H * 0.5f) / (SCREEN_H * 0.5f);
      float r2 = nx * nx * 0.8f + ny * ny * 0.9f;
      float v = clampv(1.0f - 0.55f * std::pow(r2, 1.3f), 0.25f, 1.0f);
      vignette[y * SCREEN_W + x] = (uint16_t)(v * 256);
    }
  droneVoice = mx->play(SND_DRONE, P(0.32f, 0, 0.8f, 1, 0, 0.15f, true));
  enterTitle();
}

void Game::genCave(int cw, int ch) {
  const int w = cw * 2, h = ch * 2;
  std::vector<uint8_t> c, tmp;
  for (int attempt = 0;; ++attempt) {
    // 1) classic cellular-automaton cave on a coarse grid
    c.assign((size_t)cw * ch, 1);
    auto cwall = [&](int x, int y) { return x < 0 || y < 0 || x >= cw || y >= ch || c[(size_t)y * cw + x]; };
    for (int y = 0; y < ch; ++y)
      for (int x = 0; x < cw; ++x) {
        bool border = x < 2 || y < 2 || x >= cw - 2 || y >= ch - 2;
        c[(size_t)y * cw + x] = border ? 1 : (rng.f() < 0.45f);
      }
    for (int it = 0; it < 7; ++it) {
      tmp = c;
      for (int y = 2; y < ch - 2; ++y)
        for (int x = 2; x < cw - 2; ++x) {
          int n1 = 0, n2 = 0;  // rock count in the 3x3 and 5x5 blocks, the cell itself included
          for (int dy = -2; dy <= 2; ++dy)
            for (int dx = -2; dx <= 2; ++dx) {
              int wl = cwall(x + dx, y + dy);
              if (std::abs(dx) <= 1 && std::abs(dy) <= 1) n1 += wl;
              n2 += wl;
            }
          tmp[(size_t)y * cw + x] = it < 4 ? (n1 >= 5 || n2 <= 2) : (n1 >= 5);
        }
      c.swap(tmp);
    }
    // 2) upscale x2 and smooth, which rounds the staircase corners into organic walls
    map.w = w;
    map.h = h;
    map.t.assign((size_t)w * h, 1);
    map.known.assign((size_t)w * h, 0);
    for (int y = 0; y < h; ++y)
      for (int x = 0; x < w; ++x) map.t[(size_t)y * w + x] = c[(size_t)(y / 2) * cw + x / 2];
    for (int it = 0; it < 2; ++it) {
      tmp = map.t;
      for (int y = 3; y < h - 3; ++y)
        for (int x = 3; x < w - 3; ++x) {
          int n9 = 8 - map.openAround(x, y) + map.t[(size_t)y * w + x];  // majority vote in the 3x3 block
          tmp[(size_t)y * w + x] = n9 >= 5;
        }
      map.t.swap(tmp);
    }
    // 3) keep the largest cave a body can travel through (connected navigation nodes); the rest becomes rock
    std::vector<int> region((size_t)w * h, -1);
    int bestRegion = -1, bestSize = 0, rid = 0;
    for (int i = 0; i < w * h; ++i) {
      if (region[i] >= 0 || !map.nav(i % w, i / w)) continue;
      qbuf.clear();
      qbuf.push_back(i);
      region[i] = rid;
      for (size_t hd = 0; hd < qbuf.size(); ++hd) {
        int q = qbuf[hd], qx = q % w, qy = q / w;
        const int nx[4] = {qx + 1, qx - 1, qx, qx}, ny[4] = {qy, qy, qy + 1, qy - 1};
        for (int k = 0; k < 4; ++k) {
          if (!map.nav(nx[k], ny[k])) continue;
          int ni = ny[k] * w + nx[k];
          if (region[ni] < 0) { region[ni] = rid; qbuf.push_back(ni); }
        }
      }
      if ((int)qbuf.size() > bestSize) { bestSize = (int)qbuf.size(); bestRegion = rid; }
      ++rid;
    }
    std::vector<uint8_t> keep((size_t)w * h, 0);
    for (int i = 0; i < w * h; ++i)
      if (region[i] == bestRegion && bestRegion >= 0)
        for (int dy = 0; dy < 3; ++dy)
          for (int dx = 0; dx < 3; ++dx) keep[i + dy * w + dx] = 1;
    int open = 0;
    for (int i = 0; i < w * h; ++i) {
      if (!keep[i]) map.t[i] = 1;
      open += !map.t[i];
    }
    if (open >= w * h * 0.34f || attempt > 30) break;
  }
}

int Game::bfs(int from, std::vector<int>& dist) {
  dist.assign((size_t)map.w * map.h, -1);
  qbuf.clear();
  qbuf.push_back(from);
  dist[from] = 0;
  int last = from;
  for (size_t hd = 0; hd < qbuf.size(); ++hd) {
    int c = qbuf[hd], cx = c % map.w, cy = c / map.w;
    last = c;
    const int nx[4] = {cx + 1, cx - 1, cx, cx}, ny[4] = {cy, cy, cy + 1, cy - 1};
    for (int k = 0; k < 4; ++k) {
      if (!map.nav(nx[k], ny[k])) continue;
      int ni = ny[k] * map.w + nx[k];
      if (dist[ni] < 0) { dist[ni] = dist[c] + 1; qbuf.push_back(ni); }
    }
  }
  return last;
}

bool Game::findPath(int from, int to, std::vector<int>& out) {
  out.clear();
  if (from == to) return true;
  size_t n = (size_t)map.w * map.h;
  if (prev.size() != n) { prev.assign(n, -1); mark.assign(n, 0); stamp = 0; }
  if (++stamp == 0) { std::fill(mark.begin(), mark.end(), 0u); stamp = 1; }
  qbuf.clear();
  qbuf.push_back(from);
  mark[from] = stamp;
  bool found = false;
  for (size_t hd = 0; hd < qbuf.size(); ++hd) {
    int c = qbuf[hd];
    if (c == to) { found = true; break; }
    int cx = c % map.w, cy = c / map.w;
    const int nx[4] = {cx + 1, cx - 1, cx, cx}, ny[4] = {cy, cy, cy + 1, cy - 1};
    for (int k = 0; k < 4; ++k) {
      if (!map.nav(nx[k], ny[k])) continue;
      int ni = ny[k] * map.w + nx[k];
      if (mark[ni] != stamp) { mark[ni] = stamp; prev[ni] = c; qbuf.push_back(ni); }
    }
  }
  if (!found) return false;
  for (int c = to; c != from; c = prev[c]) out.push_back(c);
  std::reverse(out.begin(), out.end());
  return true;
}

int Game::nearestNode(float x, float y, int maxRing) const {
  int bx = (int)std::lround(x / TILE - 1.5f), by = (int)std::lround(y / TILE - 1.5f);
  for (int r = 0; r <= maxRing; ++r) {
    int best = -1;
    float bd = 1e9f;
    for (int dy = -r; dy <= r; ++dy)
      for (int dx = -r; dx <= r; ++dx) {
        if (std::max(std::abs(dx), std::abs(dy)) != r || !map.nav(bx + dx, by + dy)) continue;
        int i = (by + dy) * map.w + bx + dx;
        float d = len(cellX(i) - x, cellY(i) - y);
        if (d < bd) { bd = d; best = i; }
      }
    if (best >= 0) return best;
  }
  return clampv(by, 0, map.h - 1) * map.w + clampv(bx, 0, map.w - 1);
}

float Game::cellDist(int a, int b) const {
  return len((float)(a % map.w - b % map.w), (float)(a / map.w - b / map.w));
}

bool Game::clearPath(float ax, float ay, float bx, float by, float r) const {
  float dx = bx - ax, dy = by - ay, d = len(dx, dy);
  if (d < 0.01f) return true;
  float nx = -dy / d * r, ny = dx / d * r;
  return map.los(ax, ay, bx, by) && map.los(ax + nx, ay + ny, bx + nx, by + ny) && map.los(ax - nx, ay - ny, bx - nx, by - ny);
}

void Game::moveBody(float& x, float& y, float dx, float dy, float r) {
  int steps = (int)std::ceil(std::max(std::fabs(dx), std::fabs(dy)));
  if (steps < 1) steps = 1;
  float sx = dx / steps, sy = dy / steps;
  for (int s = 0; s < steps; ++s) {
    // Corner correction: when blocked while moving along one axis, slide around the corner if a gap is close.
    if (sx != 0) {
      if (!map.circleHits(x + sx, y, r)) x += sx;
      else if (std::fabs(sy) < 1e-4f)
        for (int k = 1; k <= 3; ++k) {
          if (!map.circleHits(x + sx, y - k, r)) { if (!map.circleHits(x, y - 1, r)) y -= 1; break; }
          if (!map.circleHits(x + sx, y + k, r)) { if (!map.circleHits(x, y + 1, r)) y += 1; break; }
        }
    }
    if (sy != 0) {
      if (!map.circleHits(x, y + sy, r)) y += sy;
      else if (std::fabs(sx) < 1e-4f)
        for (int k = 1; k <= 3; ++k) {
          if (!map.circleHits(x - k, y + sy, r)) { if (!map.circleHits(x - 1, y, r)) x -= 1; break; }
          if (!map.circleHits(x + k, y + sy, r)) { if (!map.circleHits(x + 1, y, r)) x += 1; break; }
        }
    }
  }
}

// ------------------------------------------------------------------------------------------------ game flow

void Game::stopLevelAudio() {
  for (Crystal& c : crystals) {
    mx->stop(c.voice, 0.3f);
    c.voice = -1;
  }
  mx->stop(windVoice, 0.5f);
  windVoice = -1;
}

void Game::enterTitle() {
  stopLevelAudio();
  state = TITLE;
  crystals.clear();
  monsters.clear();
  thrown.clear();
  pings.clear();
  rings.clear();
  parts.clear();
  hint.clear();
  genCave(100, 60);
  int c = nearestOpen(map.w * TILE * 0.5f, map.h * TILE * 0.5f);
  px = cellX(c);
  py = cellY(c);
  camX = clampv(px - SCREEN_W / 2, 0.0f, (float)(map.w * TILE - SCREEN_W));
  camY = clampv(py - SCREEN_H / 2, 0.0f, (float)(map.h * TILE - SCREEN_H));
  px = camX + SCREEN_W / 2;  // the listener sits at the centre of the view
  py = camY + SCREEN_H / 2;
  titlePingT = 0.5f;
  stateT = 0;
}

void Game::newGame() {
  level = 1;
  score = 0;
  lives = 3;
  newRecord = false;
  everPinged = sawMonster = gotCrystal = sprintHintShown = false;
  startLevel();
}

void Game::startLevel() {
  stopLevelAudio();
  pings.clear();
  crystals.clear();
  monsters.clear();
  thrown.clear();
  parts.clear();
  rings.clear();
  hint.clear();
  hintSticky = false;

  genCave(std::min(90 + 10 * level, 160), std::min(54 + 6 * level, 100));
  const int w = map.w, n = map.w * map.h;
  int a;
  do a = rng.i(n); while (!map.nav(a % w, a / w));
  int b = bfs(a, distStart);
  bfs(b, distStart);
  startCell = b;
  for (int c : qbuf)
    if (map.roomy(c % w, c / w, 2)) { startCell = c; break; }
  bfs(startCell, distStart);
  int maxd = 0;
  for (int i = 0; i < n; ++i) maxd = std::max(maxd, distStart[i]);
  exitCell = -1;
  int bestD = -1;
  for (int i = 0; i < n; ++i)
    if (distStart[i] >= maxd * 0.85f && map.roomy(i % w, i / w, 2) && distStart[i] > bestD) {
      bestD = distStart[i];
      exitCell = i;
    }
  if (exitCell < 0)
    for (int i = 0; i < n; ++i)
      if (distStart[i] > bestD) { bestD = distStart[i]; exitCell = i; }
  ex = cellX(exitCell);
  ey = cellY(exitCell);
  placeThings();

  px = cellX(startCell);
  py = cellY(startCell);
  vx = vy = 0;
  exitOpen = exitKnown = false;
  exitReveal = 0;
  decoys = 3;
  invuln = 1.5f;
  levelTime = 0;
  introT = 3.2f;
  pingCd = 0;
  heartT = 0;
  dripT = 1.5f;
  state = PLAYING;
  for (Crystal& c : crystals) c.voice = mx->play(SND_CRYSTAL, P(0, 0, 1, c.pitch, 0, 0.3f, true));
  updateCamera(0, true);
}

void Game::placeThings() {
  int n = map.w * map.h;
  auto shuffle = [&](std::vector<int>& v) {
    for (int i = (int)v.size() - 1; i > 0; --i) std::swap(v[i], v[rng.i(i + 1)]);
  };
  int maxd = 0;
  for (int i = 0; i < n; ++i) maxd = std::max(maxd, distStart[i]);

  // crystals
  int nc = std::min(3 + level / 2, 7);
  std::vector<int> cand, chosen;
  for (int i = 0; i < n; ++i)
    if (distStart[i] >= 24 && i != exitCell && map.roomy(i % map.w, i / map.w, 1)) cand.push_back(i);
  shuffle(cand);
  for (float sep = 36; (int)chosen.size() < nc && sep >= -1; sep -= 6)
    for (int c : cand) {
      if ((int)chosen.size() >= nc) break;
      bool ok = std::find(chosen.begin(), chosen.end(), c) == chosen.end() && cellDist(c, exitCell) >= std::min(sep, 16.0f);
      for (int o : chosen) ok = ok && cellDist(c, o) >= sep;
      if (ok) chosen.push_back(c);
    }
  static const float pitches[] = {1.0f, 1.1225f, 0.8909f, 1.3348f, 0.7937f, 1.1892f, 0.9439f};
  for (size_t k = 0; k < chosen.size(); ++k) {
    Crystal c;
    c.x = cellX(chosen[k]);
    c.y = cellY(chosen[k]);
    c.pitch = pitches[k % 7];
    crystals.push_back(c);
  }

  // creatures, far from the start
  int nm = std::min(1 + level, 9);
  float minD = std::max(70.0f, maxd * 0.35f);
  chosen.clear();
  for (int pass = 0; pass < 3 && (int)chosen.size() < nm; ++pass) {
    cand.clear();
    for (int i = 0; i < n; ++i)
      if (distStart[i] >= minD && map.roomy(i % map.w, i / map.w, 2)) cand.push_back(i);
    shuffle(cand);
    for (float sep = 24; (int)chosen.size() < nm && sep >= 0; sep -= 8)
      for (int c : cand) {
        if ((int)chosen.size() >= nm) break;
        bool ok = std::find(chosen.begin(), chosen.end(), c) == chosen.end();
        for (int o : chosen) ok = ok && cellDist(c, o) >= sep;
        if (ok) chosen.push_back(c);
      }
    minD *= 0.5f;
  }
  for (int c : chosen) {
    Monster m;
    m.x = m.sx = cellX(c);
    m.y = m.sy = cellY(c);
    m.voice = rng.range(0.85f, 1.15f);
    m.soundT = rng.range(0.5f, 3.0f);
    m.anim = rng.range(0, 10);
    monsters.push_back(m);
  }
}

void Game::showHint(const std::string& s, float dur) {
  hint = s;
  hintT = dur;
  hintAge = 0;
  hintSticky = dur <= 0;
}

void Game::killPlayer() {
  --lives;
  state = DYING;
  stateT = 0;
  shake = 0.7f;
  flash = 1.0f;
  mx->play(SND_DEATH, P(0.85f, 0, 1, 1, 0, 0.4f));
  burst(px, py, 40, 90, 255, 120, 70, 1.2f);
}

void Game::respawn() {
  px = cellX(startCell);
  py = cellY(startCell);
  vx = vy = 0;
  invuln = 2.5f;
  for (Monster& m : monsters) {
    if (len(m.x - px, m.y - py) < 210) {
      m.x = m.sx;
      m.y = m.sy;
    }
    m.state = 0;
    m.path.clear();
    m.pi = 0;
    m.chasing = false;
  }
  state = PLAYING;
  updateCamera(0, true);
}

void Game::openExit() {
  exitOpen = exitKnown = true;
  mx->play(SND_GONG, P(0.65f, 0, 1, 1, 0, 0.5f));
  windVoice = mx->play(SND_WIND, P(0, 0, 1, 1, 0, 0.3f, true));
  rings.push_back({ex, ey, 0, 1.2f, 160, 110, 255, 170});
  showHint("Tous les cristaux ! La sortie s'ouvre : suis le souffle du vent.", 6);
}

void Game::levelDone() {
  state = LEVEL_DONE;
  stateT = 0;
  int timeBonus = std::max(0, (int)((150 - levelTime) * 4));
  lastBonus = 250 * level + timeBonus + decoys * 50;
  score += lastBonus;
  stopLevelAudio();
  mx->play(SND_LEVEL, P(0.7f, 0, 1, 1, 0, 0.4f));
  burst(ex, ey, 50, 70, 110, 255, 170, 1.5f);
  rings.push_back({ex, ey, 0, 1.5f, 260, 110, 255, 170});
  hint.clear();
}

void Game::gameOver() {
  state = GAME_OVER;
  stateT = 0;
  if (score > best) {
    best = score;
    newRecord = score > 0;
  }
  stopLevelAudio();
  mx->play(SND_GONG, P(0.5f, 0, 0.7f, 0.6f, 0, 0.6f));
}

void Game::focusLost() {
  if (state == PLAYING) {
    state = PAUSED;
    pauseSel = 0;
  }
}

// ------------------------------------------------------------------------------------------------ update

bool Game::update(const Input& in, float dt) {
  if (dt > 0.05f) dt = 0.05f;
  if (dt < 0) dt = 0;
  time += dt;
  switch (state) {
    case TITLE: {
      stateT += dt;
      // slow drift across a demo cave, pinging from random open spots
      float maxX = (float)(map.w * TILE - SCREEN_W), maxY = (float)(map.h * TILE - SCREEN_H);
      camX = maxX * (0.5f + 0.45f * std::sin(stateT * 0.035f));
      camY = maxY * (0.5f + 0.40f * std::sin(stateT * 0.047f + 1.3f));
      px = camX + SCREEN_W / 2;
      py = camY + SCREEN_H / 2;
      titlePingT -= dt;
      if (titlePingT <= 0) {
        for (int tries = 0; tries < 40; ++tries) {
          float x = camX + rng.range(40, SCREEN_W - 40), y = camY + rng.range(30, SCREEN_H - 30);
          if (map.circleHits(x, y, 4)) continue;
          doPing(x, y, PING_R, 0.25f);
          break;
        }
        titlePingT = 1.5f;
      }
      updatePings(dt);
      updateFx(dt);
      updateAudio(dt);
      if (in.pressed[K_ENTER] || in.pressed[K_PING]) {
        mx->play(SND_BLIP, P(0.5f));
        newGame();
      } else if (in.pressed[K_ESC]) {
        return false;
      }
      break;
    }
    case PLAYING:
      updatePlaying(in, dt);
      break;
    case PAUSED:
      if (in.pressed[K_ESC]) { state = PLAYING; break; }
      if (in.pressed[K_UP]) { pauseSel = (pauseSel + 2) % 3; mx->play(SND_BLIP, P(0.35f, 0, 1, 0.8f)); }
      if (in.pressed[K_DOWN]) { pauseSel = (pauseSel + 1) % 3; mx->play(SND_BLIP, P(0.35f, 0, 1, 0.8f)); }
      if (in.pressed[K_ENTER]) {
        mx->play(SND_BLIP, P(0.5f));
        if (pauseSel == 0) state = PLAYING;
        else if (pauseSel == 1) enterTitle();
        else return false;
      }
      break;
    case DYING:
      stateT += dt;
      updatePings(dt);
      updateFx(dt);
      updateAudio(dt);
      updateCamera(dt, false);
      if (stateT > 1.8f) {
        if (lives > 0) respawn();
        else gameOver();
      }
      break;
    case LEVEL_DONE:
      stateT += dt;
      updatePings(dt);
      updateFx(dt);
      updateAudio(dt);
      if (stateT > 4.0f || (stateT > 1.0f && in.pressed[K_ENTER])) {
        ++level;
        startLevel();
      }
      break;
    case GAME_OVER:
      stateT += dt;
      updatePings(dt);
      updateFx(dt);
      if (stateT > 1.0f && in.pressed[K_ENTER]) {
        mx->play(SND_BLIP, P(0.5f));
        newGame();
      } else if (in.pressed[K_ESC]) {
        enterTitle();
      }
      break;
  }
  return true;
}

void Game::updatePlaying(const Input& in, float dt) {
  levelTime += dt;
  introT = std::max(0.0f, introT - dt);
  invuln = std::max(0.0f, invuln - dt);
  pingCd = std::max(0.0f, pingCd - dt);

  if (in.pressed[K_ESC]) {
    state = PAUSED;
    pauseSel = 0;
    mx->play(SND_BLIP, P(0.4f, 0, 1, 0.8f));
    return;
  }

  float ix = (float)in.down[K_RIGHT] - (float)in.down[K_LEFT];
  float iy = (float)in.down[K_DOWN] - (float)in.down[K_UP];
  float il = len(ix, iy);
  if (il > 0) { ix /= il; iy /= il; }
  sprinting = in.down[K_SPRINT] && il > 0;
  float sp = sprinting ? SPRINT : SPEED;
  float k = 1 - std::exp(-dt * 12);
  vx += (ix * sp - vx) * k;
  vy += (iy * sp - vy) * k;
  moveBody(px, py, vx * dt, vy * dt, PLAYER_R);
  if (il > 0) { fx = ix; fy = iy; }
  flap += dt * (sprinting ? 26.0f : (il > 0 ? 15.0f : 9.0f));

  if (sprinting) {
    sprintT -= dt;
    if (sprintT <= 0) {
      sprintT = 0.24f;
      emitNoise(px, py, 135);
      mx->play(SND_FLAP, P(0.22f, 0, 1, rng.range(0.9f, 1.2f), 0, 0.1f));
      rings.push_back({px, py, 0, 0.4f, 45, 255, 150, 80});
    }
  } else {
    sprintT = 0;
  }

  if (in.pressed[K_PING] && pingCd <= 0) {
    doPing(px, py, PING_R, 1.0f);
    emitNoise(px, py, std::min(240.0f + 15.0f * level, 330.0f));  // creatures hear further on deeper levels
    pingCd = PING_COOLDOWN;
    if (!everPinged) {
      everPinged = true;
      if (level == 1) showHint("Écoute : chaque cristal chante. Suis son chant pour le trouver.", 7);
    }
  }

  if (in.pressed[K_DECOY]) {
    if (decoys > 0) {
      --decoys;
      thrown.push_back({px, py, fx * 230 + vx * 0.4f, fy * 230 + vy * 0.4f, 0});
      mx->play(SND_WHOOSH, P(0.45f, 0, 1, 1, 0, 0.15f));
    } else {
      mx->play(SND_BLIP, P(0.3f, 0, 0.6f, 0.5f));
    }
  }

  updateDecoys(dt);
  updatePings(dt);
  updateMonsters(dt);
  if (state != PLAYING) return;

  for (Crystal& c : crystals) {
    if (c.taken || len(c.x - px, c.y - py) > 9) continue;
    c.taken = true;
    score += 100 * level;
    mx->stop(c.voice, 0.05f);
    c.voice = -1;
    mx->play(SND_PICKUP, P(0.7f, 0, 1, c.pitch, 0, 0.35f));
    burst(c.x, c.y, 26, 60, 200, 130, 255, 0.9f);
    emitNoise(c.x, c.y, 110);
    rings.push_back({c.x, c.y, 0, 0.5f, 110, 190, 120, 255});
    if (level == 1 && !gotCrystal) showHint("E : lance un caillou. Son bruit attire les rôdeurs... et éclaire les alentours.", 7);
    gotCrystal = true;
  }
  bool all = !crystals.empty();
  for (const Crystal& c : crystals) all = all && c.taken;
  if ((all || crystals.empty()) && !exitOpen) openExit();
  if (exitOpen && len(ex - px, ey - py) < 10) {
    levelDone();
    return;
  }

  // contextual hints
  if (hintT > 0) {
    hintT -= dt;
    if (hintT <= 0 && !hintSticky) hint.clear();
  }
  hintAge += dt;
  if (level == 1 && !everPinged && introT <= 0 && hint.empty()) showHint("Appuie sur ESPACE pour lancer un écho.", 0);
  if (level == 2 && !sprintHintShown && introT <= 0) {
    sprintHintShown = true;
    showHint("Maj : vol rapide. Mais tes battements d'ailes s'entendent de loin !", 7);
  }

  updateAudio(dt);
  updateFx(dt);
  updateCamera(dt, false);
}

void Game::updateCamera(float dt, bool snap) {
  float tx = px - SCREEN_W / 2, ty = py - SCREEN_H / 2;
  if (snap) { camX = tx; camY = ty; }
  else {
    float k = 1 - std::exp(-dt * 8);
    camX += (tx - camX) * k;
    camY += (ty - camY) * k;
  }
  camX = clampv(camX, 0.0f, std::max(0.0f, (float)(map.w * TILE - SCREEN_W)));
  camY = clampv(camY, 0.0f, std::max(0.0f, (float)(map.h * TILE - SCREEN_H)));
}

float Game::arrival(const Ping& p, float x, float y) const {
  float best = 1e9f;
  for (int i = 0; i < NRAY; ++i)
    for (int j = 0; j < p.nseg[i]; ++j) {
      const Seg& g = p.seg[i][j];
      float vx = x - g.sx, vy = y - g.sy;
      float u = vx * g.dx + vy * g.dy;
      if (u < 0 || u > g.len || g.start + u >= best) continue;
      if (std::fabs(vx * g.dy - vy * g.dx) < 6.0f) best = g.start + u;
    }
  return best;
}

void Game::doPing(float x, float y, float maxR, float loud) {
  pings.emplace_back();
  Ping& p = pings.back();
  p.x = x;
  p.y = y;
  p.t = 0;
  p.maxR = maxR;
  p.loud = loud;
  // Each ray bounces off the rock up to twice, so sound (and sight) leaks around corners.
  for (int i = 0; i < NRAY; ++i) {
    float ox = x, oy = y, dx = COS[i], dy = SIN[i], used = 0;
    int ns = 0;
    for (int j = 0; j < NSEG; ++j) {
      int cell = -1, side = 0;
      float d = map.ray(ox, oy, dx, dy, maxR - used, &cell, &side);
      p.seg[i][j] = {ox, oy, dx, dy, used, d, cell, cell >= 0};
      ++ns;
      if (cell < 0 || d < 0.05f) break;
      used += d;
      if (used >= maxR - 2) break;
      ox += dx * (d - 0.05f);
      oy += dy * (d - 0.05f);
      if (side == 0) dx = -dx; else dy = -dy;
    }
    p.nseg[i] = (uint8_t)ns;
  }
  for (const Crystal& c : crystals) p.crystalAt.push_back(c.taken ? 1e9f : arrival(p, c.x, c.y));
  for (const Monster& m : monsters) p.monsterAt.push_back(arrival(p, m.x, m.y));
  p.exitAt = state == TITLE ? 1e9f : arrival(p, ex, ey);
  if (loud <= 0) return;

  mx->play(SND_PING, P(0.55f * loud, 0, 1, 1, 0, 0.3f));
  // One echo per direction sector: delay follows the wave, pan follows the direction, far walls sound duller.
  const int SECT = 16, per = NRAY / SECT;
  for (int s = 0; s < SECT; ++s) {
    int hits = 0;
    float sum = 0;
    for (int i = s * per; i < (s + 1) * per; ++i)
      if (p.seg[i][0].hit) { ++hits; sum += p.seg[i][0].len; }
    if (!hits) continue;
    float d = sum / hits, frac = (float)hits / per, rel = d / maxR;
    float ang = (s + 0.5f) * 2 * PI / SECT;
    mx->play(SND_PING, P(0.16f * loud * frac * (1 - 0.75f * rel), std::cos(ang) * 0.9f, 0.85f - 0.5f * rel,
                         0.97f - 0.07f * rel, d / WAVE_SPEED + 0.02f, 0.45f));
  }
}

void Game::emitNoise(float x, float y, float radius) {
  for (Monster& m : monsters) {
    float d = len(m.x - x, m.y - y);
    if (d > radius) continue;
    if (d > radius * 0.6f && !map.los(m.x, m.y, x, y)) continue;  // rock muffles the sound
    if (m.state != 1) {
      Play p = spatial(m.x, m.y, 500, 0.55f);
      p.pitch = m.voice;
      mx->play(SND_GROWL, p);
    }
    m.state = 1;
    m.chasing = false;
    float err = d * 0.07f;
    int target = nearestOpen(x + rng.range(-err, err), y + rng.range(-err, err));
    findPath(cellOf(m.x, m.y), target, m.path);
    m.pi = 0;
    m.stuckT = 0;
  }
}

Play Game::spatial(float x, float y, float range, float gain) const {
  float dx = x - px, dy = y - py, d = len(dx, dy);
  float a = clampv(1.0f - d / range, 0.0f, 1.0f);
  float far = clampv(d / range, 0.0f, 1.0f);
  bool clear = d < 4 || map.los(px, py, x, y);
  Play p;
  p.gain = gain * a * a * (clear ? 1.0f : 0.7f);
  p.pan = clampv(dx / 160.0f, -1.0f, 1.0f) * 0.9f;
  p.lowpass = clear ? 1.0f - 0.35f * far : 0.55f - 0.3f * far;  // muffled behind rock
  p.reverb = 0.2f + 0.45f * far;
  return p;
}

void Game::updatePings(float dt) {
  for (Ping& p : pings) {
    float f0 = p.t * WAVE_SPEED;
    p.t += dt;
    float f1 = p.t * WAVE_SPEED;
    if (f0 >= p.maxR) continue;
    for (int i = 0; i < NRAY; ++i)
      for (int j = 0; j < p.nseg[i]; ++j) {
        const Seg& g = p.seg[i][j];
        float at = g.start + g.len;
        if (g.hit && at > f0 && at <= f1) map.known[g.cell] = 1;
      }
    auto passes = [&](float at) { return at > f0 && at <= f1; };
    for (size_t k = 0; k < crystals.size() && k < p.crystalAt.size(); ++k) {
      Crystal& c = crystals[k];
      if (c.taken || !passes(p.crystalAt[k])) continue;
      c.known = true;
      c.reveal = 1;
      Play s = spatial(c.x, c.y, PING_R * 1.6f, 0.4f);
      s.pitch = c.pitch;
      mx->play(SND_TING, s);
    }
    for (size_t k = 0; k < monsters.size() && k < p.monsterAt.size(); ++k) {
      Monster& m = monsters[k];
      if (!passes(p.monsterAt[k])) continue;
      m.reveal = 1;
      m.gx = m.x;
      m.gy = m.y;
      mx->play(SND_THREAT, spatial(m.x, m.y, PING_R * 1.6f, 0.4f));
      if (!sawMonster && state == PLAYING) {
        sawMonster = true;
        if (level == 1) showHint("Un rôdeur ! Il est aveugle, mais il entend tes échos.", 7);
      }
    }
    if (passes(p.exitAt)) {
      exitKnown = true;
      exitReveal = 1;
    }
  }
  pings.erase(std::remove_if(pings.begin(), pings.end(),
                             [](const Ping& p) { return p.t > p.maxR / WAVE_SPEED + DOT_LIFE; }),
              pings.end());
}

void Game::updateDecoys(float dt) {
  for (Decoy& d : thrown) {
    d.t += dt;
    bool hit = false;
    float nx = d.x + d.vx * dt;
    if (map.circleHits(nx, d.y, 1.5f)) hit = true; else d.x = nx;
    float ny = d.y + d.vy * dt;
    if (map.circleHits(d.x, ny, 1.5f)) hit = true; else d.y = ny;
    float drag = std::exp(-dt * 2.2f);
    d.vx *= drag;
    d.vy *= drag;
    if (hit || d.t > 0.6f) {
      d.t = 99;
      mx->play(SND_CLACK, spatial(d.x, d.y, 520, 0.85f));
      emitNoise(d.x, d.y, 300);
      doPing(d.x, d.y, 120, 0);
      rings.push_back({d.x, d.y, 0, 0.7f, 300, 255, 170, 90});
      burst(d.x, d.y, 8, 40, 220, 200, 170, 0.4f);
    }
  }
  thrown.erase(std::remove_if(thrown.begin(), thrown.end(), [](const Decoy& d) { return d.t >= 99; }), thrown.end());
}

void Game::updateMonsters(float dt) {
  float huntSp = std::min(60.0f + 6.0f * level, 112.0f);
  int pc = cellOf(px, py);
  for (Monster& m : monsters) {
    m.anim += dt;
    m.reveal = std::max(0.0f, m.reveal - dt / 1.8f);
    float dP = len(px - m.x, py - m.y);

    m.soundT -= dt;
    if (m.soundT <= 0) {
      bool hunting = m.state == 1;
      Play p = spatial(m.x, m.y, 430, hunting ? 0.6f : 0.42f);
      p.pitch = m.voice * (hunting ? 1.12f : 1.0f);
      mx->play(SND_CLICK, p);
      m.soundT = hunting ? rng.range(0.6f, 1.1f) : rng.range(2.0f, 4.2f);
    }

    // they smell / feel a bat that comes too close
    if (invuln <= 0 && dP < 46 && map.los(m.x, m.y, px, py)) {
      if (m.state != 1) {
        Play p = spatial(m.x, m.y, 500, 0.6f);
        p.pitch = m.voice;
        mx->play(SND_GROWL, p);
      }
      m.state = 1;
      m.retargetT -= dt;
      if (!m.chasing || m.retargetT <= 0) {
        m.chasing = true;
        m.retargetT = 0.3f;
        findPath(cellOf(m.x, m.y), pc, m.path);
        m.pi = 0;
      }
    } else {
      m.chasing = false;
    }

    if (m.pi >= m.path.size()) {
      if (m.state == 1) { m.state = 2; m.stateT = 4; }
      int rad = m.state == 2 ? 10 : 28;
      int mc = cellOf(m.x, m.y), mxc = mc % map.w, myc = mc / map.w;
      for (int tries = 0; tries < 12; ++tries) {
        int tx = mxc + rng.i(2 * rad + 1) - rad, ty = myc + rng.i(2 * rad + 1) - rad;
        if (!map.nav(tx, ty)) continue;
        if (findPath(mc, ty * map.w + tx, m.path)) { m.pi = 0; break; }
      }
    }
    if (m.state == 2) {
      m.stateT -= dt;
      if (m.stateT <= 0) m.state = 0;
    }

    float sp = m.state == 1 ? huntSp : (m.state == 2 ? 40.0f : 28.0f);
    if (m.pi < m.path.size()) {
      for (int k = 0; k < 3 && m.pi + 1 < m.path.size(); ++k) {
        if (clearPath(m.x, m.y, cellX(m.path[m.pi + 1]), cellY(m.path[m.pi + 1]), MON_R)) ++m.pi;
        else break;
      }
      float tx = cellX(m.path[m.pi]), ty = cellY(m.path[m.pi]);
      float ddx = tx - m.x, ddy = ty - m.y, dd = len(ddx, ddy);
      if (dd < 2.0f) {
        ++m.pi;
      } else {
        float step = std::min(sp * dt, dd);
        float ox = m.x, oy = m.y;
        moveBody(m.x, m.y, ddx / dd * step, ddy / dd * step, MON_R);
        m.fx += (ddx / dd - m.fx) * 0.2f;
        m.fy += (ddy / dd - m.fy) * 0.2f;
        float fl = len(m.fx, m.fy);
        if (fl > 0.001f) { m.fx /= fl; m.fy /= fl; }
        if (len(m.x - ox, m.y - oy) < step * 0.3f) {
          m.stuckT += dt;
          if (m.stuckT > 0.8f) { m.path.clear(); m.pi = 0; m.stuckT = 0; }
        } else {
          m.stuckT = 0;
        }
      }
    }

    if (invuln <= 0 && len(px - m.x, py - m.y) < PLAYER_R + MON_R + 1.5f) {
      killPlayer();
      return;
    }
  }
}

void Game::updateAudio(float dt) {
  for (Crystal& c : crystals) {
    if (c.taken || c.voice < 0) continue;
    Play s = spatial(c.x, c.y, 340, 0.32f);
    mx->set(c.voice, s.gain, s.pan, s.lowpass);
  }
  if (windVoice >= 0) {
    Play s = spatial(ex, ey, 700, 0.5f);
    mx->set(windVoice, s.gain, s.pan, s.lowpass);
  }
  if (state == PLAYING) {  // heartbeat speeds up as a creature gets close
    float dn = 1e9f;
    for (const Monster& m : monsters) dn = std::min(dn, len(m.x - px, m.y - py));
    if (dn < 170) {
      heartT -= dt;
      if (heartT <= 0) {
        float k = clampv((dn - 25) / 145.0f, 0.0f, 1.0f);
        mx->play(SND_HEART, P(0.75f - 0.5f * k, 0, 0.8f, 1, 0, 0.05f));
        heartT = 0.36f + 0.75f * k;
      }
    } else {
      heartT = 0;
    }
  }
  dripT -= dt;
  if (dripT <= 0) {  // water drops somewhere in the dark
    float a = rng.range(0, 2 * PI), d = rng.range(60, 280);
    Play p = spatial(px + std::cos(a) * d, py + std::sin(a) * d, 320, state == TITLE ? 0.22f : 0.32f);
    p.pitch = rng.range(0.8f, 1.3f);
    p.reverb = 0.75f;
    mx->play(SND_DRIP, p);
    dripT = rng.range(1.8f, 5.0f);
  }
}

void Game::burst(float x, float y, int n, float speed, float r, float g, float b, float life) {
  for (int i = 0; i < n; ++i) {
    float a = rng.range(0, 2 * PI), s = rng.range(0.2f, 1.0f) * speed;
    float l = rng.range(0.5f, 1.0f) * life;
    parts.push_back({x, y, std::cos(a) * s, std::sin(a) * s, l, l, r, g, b});
  }
}

void Game::updateFx(float dt) {
  for (Particle& p : parts) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    float drag = std::exp(-dt * 2.5f);
    p.vx *= drag;
    p.vy *= drag;
    p.life -= dt;
  }
  parts.erase(std::remove_if(parts.begin(), parts.end(), [](const Particle& p) { return p.life <= 0; }), parts.end());
  for (Ring& r : rings) r.t += dt;
  rings.erase(std::remove_if(rings.begin(), rings.end(), [](const Ring& r) { return r.t >= r.dur; }), rings.end());
  for (Crystal& c : crystals) c.reveal = std::max(0.0f, c.reveal - dt / 2.5f);
  exitReveal = std::max(0.0f, exitReveal - dt / 2.5f);
  shake = std::max(0.0f, shake - dt * 1.2f);
  flash = std::max(0.0f, flash - dt * 2.0f);
  if (exitOpen && fxRng.f() < dt * 14) {  // the open exit breathes out little green motes
    float a = fxRng.range(0, 2 * PI);
    parts.push_back({ex + std::cos(a) * 6, ey + std::sin(a) * 6, std::cos(a) * 12, std::sin(a) * 12 - 6, 1.4f, 1.4f, 90, 255, 160});
  }
}

// ------------------------------------------------------------------------------------------------ render

void Game::text(Frame& f, float x, float y, const std::string& s, uint32_t col, FontId font, Align al, float alpha) {
  alpha = clampv(alpha, 0.0f, 1.0f);
  if (alpha <= 0.01f) return;
  uint32_t c = rgb((int)(((col >> 16) & 255) * alpha), (int)(((col >> 8) & 255) * alpha), (int)((col & 255) * alpha));
  f.texts.push_back({x, y, s, c, font, al});
}

void Game::drawMemory(uint32_t* fb, int cx, int cy) {
  int tx0 = std::max(0, cx / TILE), ty0 = std::max(0, cy / TILE);
  int tx1 = std::min(map.w - 1, (cx + SCREEN_W) / TILE), ty1 = std::min(map.h - 1, (cy + SCREEN_H) / TILE);
  const float r = 22, g = 58, b = 76;
  for (int ty = ty0; ty <= ty1; ++ty)
    for (int tx = tx0; tx <= tx1; ++tx) {
      int i = ty * map.w + tx;
      if (!map.t[i] || !map.known[i]) continue;
      int sx = tx * TILE - cx, sy = ty * TILE - cy;
      for (int yy = 0; yy < TILE; ++yy)  // remembered rock: a faint fill
        for (int xx = 0; xx < TILE; ++xx)
          if (((sx + xx) ^ (sy + yy)) & 1) addPx(fb, sx + xx, sy + yy, 5, 12, 16);
      if (!map.wall(tx, ty - 1))
        for (int k = 0; k < TILE; ++k) if (((sx + k + sy) & 1) == 0) addPx(fb, sx + k, sy, r, g, b);
      if (!map.wall(tx, ty + 1))
        for (int k = 0; k < TILE; ++k) if (((sx + k + sy + TILE - 1) & 1) == 0) addPx(fb, sx + k, sy + TILE - 1, r, g, b);
      if (!map.wall(tx - 1, ty))
        for (int k = 0; k < TILE; ++k) if (((sx + sy + k) & 1) == 0) addPx(fb, sx, sy + k, r, g, b);
      if (!map.wall(tx + 1, ty))
        for (int k = 0; k < TILE; ++k) if (((sx + TILE - 1 + sy + k) & 1) == 0) addPx(fb, sx + TILE - 1, sy + k, r, g, b);
    }
}

void Game::drawGlow(uint32_t* fb, int cx, int cy) {
  const int R = (int)GLOW_R;
  float flick = 0.93f + 0.07f * std::sin(time * 13.0f) * std::sin(time * 7.3f);
  int pcx = (int)std::floor(px), pcy = (int)std::floor(py);
  for (int dy = -R; dy <= R; ++dy)
    for (int dx = -R; dx <= R; ++dx) {
      float d = len((float)dx, (float)dy);
      if (d > R) continue;
      float k = 1 - d / R;
      k = k * k * flick;
      int wx = pcx + dx, wy = pcy + dy;
      float fx0 = wx + 0.5f, fy0 = wy + 0.5f;
      if (map.solid(fx0, fy0)) {
        bool edge = !map.solid(fx0 + 1, fy0) || !map.solid(fx0 - 1, fy0) || !map.solid(fx0, fy0 + 1) || !map.solid(fx0, fy0 - 1);
        float e = edge ? 2.2f : 1.0f;
        addPx(fb, wx - cx, wy - cy, 45 * k * e, 60 * k * e, 80 * k * e);
      } else {
        addPx(fb, wx - cx, wy - cy, 14 * k, 10 * k, 6 * k);
      }
    }
}

void Game::drawPings(uint32_t* fb, int cx, int cy) {
  const int BAND = 16;
  static const float BOUNCE[NSEG] = {1.0f, 0.6f, 0.38f};
  for (const Ping& p : pings) {
    float front = p.t * WAVE_SPEED;
    float base = p.loud > 0 ? 1.0f : 0.8f;
    bool ringOn = front < p.maxR;
    float ringB = ringOn ? std::pow(1 - front / p.maxR, 0.7f) * clampv(front / 90.0f, 0.08f, 1.0f) * base : 0;
    uint32_t seed = (uint32_t)(p.x * 131 + p.y * 7919);
    for (int i = 0; i < NRAY; ++i) {
      for (int j = 0; j < p.nseg[i]; ++j) {
        const Seg& g = p.seg[i][j];
        // the sound filling the open air: a soft band behind the wave front, stopped (and shadowed) by rock
        if (ringOn && (i & 1) == 0 && front > g.start) {
          for (int k = 0; k < BAND; ++k) {
            float r = front - k - g.start;
            if (r < 0) break;
            if (r >= g.len) continue;
            float q = 1 - (float)k / BAND;
            float b = ringB * BOUNCE[j] * (k == 0 ? 0.85f : 0.16f * q * q);
            addPx(fb, (int)(g.sx + g.dx * r) - cx, (int)(g.sy + g.dy * r) - cy, 40 * b, 140 * b, 185 * b);
          }
        }
        if (!g.hit) continue;
        float at = g.start + g.len;
        if (front < at) continue;
        float age = (front - at) / WAVE_SPEED;
        if (age > DOT_LIFE) continue;
        uint32_t hsh = (seed + (uint32_t)(i * NSEG + j) * 2654435761u) >> 16;
        float jit = ((hsh & 255) / 255.0f - 0.5f) * 1.6f;
        float tint = 0.85f + 0.3f * (((hsh >> 8) & 255) / 255.0f);
        float b = 1.3f * BOUNCE[j] * std::exp(-age * 1.05f) * (1 - 0.45f * at / p.maxR) *
                  clampv(at / 90.0f, 0.22f, 1.0f) * base;
        float fl = age < 0.15f ? (1 - age / 0.15f) : 0.0f;
        float rr = g.len - 0.6f + jit;
        int hx = (int)std::floor(g.sx + g.dx * rr) - cx, hy = (int)std::floor(g.sy + g.dy * rr) - cy;
        glowPx(fb, hx, hy, (60 + 190 * fl) * b * tint, (190 + 65 * fl) * b, 255 * b);
      }
    }
  }
}

void Game::drawRings(uint32_t* fb, int cx, int cy) {
  for (const Ring& r : rings) {
    float u = r.t / r.dur;
    float rad = r.radius * (1 - (1 - u) * (1 - u));
    float b = 0.35f * (1 - u);
    int steps = std::max(24, (int)(rad * 2.2f));
    for (int i = 0; i < steps; ++i) {
      if (i & 1) continue;
      float a = i * 2 * PI / steps;
      addPx(fb, (int)(r.x + std::cos(a) * rad) - cx, (int)(r.y + std::sin(a) * rad) - cy, r.r * b, r.g * b, r.b * b);
    }
  }
}

static void drawMonsterShape(uint32_t* fb, int sx, int sy, float b, float anim, float fx, float fy, bool eyesOnly) {
  if (!eyesOnly)
    for (int dy = -7; dy <= 7; ++dy)
      for (int dx = -7; dx <= 7; ++dx) {
        float d = len((float)dx, (float)dy);
        float ang = std::atan2((float)dy, (float)dx);
        float r = 4.3f + 1.7f * std::sin(ang * 5 + anim * 5) + 0.6f * std::sin(ang * 3 - anim * 7);
        if (d >= r) continue;
        float k = 1 - d / r;
        addPx(fb, sx + dx, sy + dy, (90 + 140 * k) * b, 12 * k * b, (14 + 12 * k) * b);
      }
  float pxv = -fy, pyv = fx;
  for (int s = -1; s <= 1; s += 2) {
    int ex = (int)std::lround(sx + fx * 2 + pxv * 1.6f * s), ey = (int)std::lround(sy + fy * 2 + pyv * 1.6f * s);
    glowPx(fb, ex, ey, 255 * b, 90 * b, 50 * b);
  }
}

static void drawExitShape(uint32_t* fb, int sx, int sy, float b, bool open, float time) {
  float r0 = open ? 0.45f : 0.55f, g0 = open ? 1.0f : 0.65f, b0 = open ? 0.65f : 0.8f;
  if (open) halo(fb, sx, sy, 22, 30 * b * r0, 70 * b, 45 * b);
  for (int a = 0; a < 48; ++a) {
    float ang = a / 48.0f * 2 * PI + time * 0.8f;
    float rad = 7 + (open ? std::sin(time * 4 + a) * 0.6f : 0.0f);
    addPx(fb, sx + (int)std::lround(std::cos(ang) * rad), sy + (int)std::lround(std::sin(ang) * rad), 255 * r0 * b, 255 * g0 * b, 255 * b0 * b);
  }
  for (int k = 0; k < 3; ++k) {
    float ang = -time * 2.0f + k * 2 * PI / 3;
    glowPx(fb, sx + (int)std::lround(std::cos(ang) * 3.5f), sy + (int)std::lround(std::sin(ang) * 3.5f), 200 * r0 * b, 220 * g0 * b, 200 * b0 * b);
  }
}

void Game::drawEntities(uint32_t* fb, int cx, int cy) {
  auto aura = [&](float x, float y) { return clampv(1 - len(x - px, y - py) / (GLOW_R + 6), 0.0f, 1.0f); };

  // exit
  int esx = (int)ex - cx, esy = (int)ey - cy;
  if (exitOpen) {
    drawExitShape(fb, esx, esy, 0.75f + 0.25f * std::sin(time * 4), true, time);
    if (esx < 0 || esy < 0 || esx >= SCREEN_W || esy >= SCREEN_H) {  // arrow on the screen edge
      float dx = esx - SCREEN_W * 0.5f, dy = esy - SCREEN_H * 0.5f, L = len(dx, dy);
      float s = std::min((SCREEN_W * 0.5f - 16) / (std::fabs(dx) + 1e-3f), (SCREEN_H * 0.5f - 16) / (std::fabs(dy) + 1e-3f));
      float ax = SCREEN_W * 0.5f + dx * s, ay = SCREEN_H * 0.5f + dy * s, ux = dx / L, uy = dy / L;
      float pb = 0.6f + 0.4f * std::sin(time * 5);
      for (int k = 0; k <= 5; ++k)
        for (int side = -1; side <= 1; side += 2) {
          float bx = ax + ux * 4 - ux * k + (-uy) * k * 0.9f * side, by = ay + uy * 4 - uy * k + ux * k * 0.9f * side;
          glowPx(fb, (int)bx, (int)by, 90 * pb, 255 * pb, 160 * pb);
        }
    }
  } else {
    float b = std::max(exitReveal, exitKnown ? 0.35f : 0.0f);
    b = std::max(b, aura(ex, ey));
    if (b > 0.01f) drawExitShape(fb, esx, esy, b, false, time);
  }

  for (const Crystal& c : crystals) {
    if (c.taken) continue;
    float b = c.reveal;
    if (c.known) b = std::max(b, 0.25f + 0.07f * std::sin(time * 3 + c.pitch * 5));
    b = std::max(b, aura(c.x, c.y));
    if (b <= 0.01f) continue;
    int sx = (int)c.x - cx, sy = (int)c.y - cy;
    halo(fb, sx, sy, 9, 50 * b, 25 * b, 80 * b);
    sprite(fb, sx - 3, sy - 3, GEM, 7, 150 * b, 90 * b, 230 * b);
  }

  for (const Monster& m : monsters) {
    if (m.reveal > 0) drawMonsterShape(fb, (int)m.gx - cx, (int)m.gy - cy, m.reveal, m.anim, m.fx, m.fy, false);
    float d = len(m.x - px, m.y - py);
    float near = clampv(1 - d / (GLOW_R * 1.6f), 0.0f, 1.0f);
    if (near > 0) drawMonsterShape(fb, (int)m.x - cx, (int)m.y - cy, near * 0.9f, m.anim, m.fx, m.fy, false);
    else if (m.state == 1 && d < 120) drawMonsterShape(fb, (int)m.x - cx, (int)m.y - cy, 0.55f * (1 - d / 120), m.anim, m.fx, m.fy, true);
  }

  for (const Decoy& d : thrown) glowPx(fb, (int)d.x - cx, (int)d.y - cy, 220, 200, 170);
}

void Game::drawPlayer(uint32_t* fb, int cx, int cy) {
  if (invuln > 0 && state == PLAYING && std::fmod(time, 0.24f) < 0.12f) return;
  int sx = (int)std::floor(px) - cx, sy = (int)std::floor(py) - cy;
  halo(fb, sx, sy, 7, 40, 28, 12);
  sprite(fb, sx - 5, sy - 2, BAT[std::sin(flap) > 0 ? 0 : 1], 5, 255, 205, 140);
}

void Game::postFx(uint32_t* fb) {
  int mul = 256;
  if (state == PAUSED) mul = 90;
  else if (state == GAME_OVER) mul = 110;
  else if (state == TITLE) mul = 190;
  const int n = SCREEN_W * SCREEN_H;
  for (int i = 0; i < n; ++i) {
    uint32_t p = fb[i];
    if (!p) continue;
    uint32_t v = (uint32_t)vignette[i] * mul >> 8;
    uint32_t r = ((p >> 16) & 255) * v >> 8, g = ((p >> 8) & 255) * v >> 8, b = (p & 255) * v >> 8;
    fb[i] = r << 16 | g << 8 | b;
  }
  if (flash > 0) {
    float f = flash * flash * 110;
    for (int i = 0; i < n; ++i) {
      uint32_t p = fb[i];
      uint32_t r = std::min(255u, ((p >> 16) & 255) + (uint32_t)(f * vignette[i] / 256));
      fb[i] = (p & 0x00FFFF) | r << 16;
    }
  }
}

void Game::drawHud(uint32_t* fb, Frame& f) {
  text(f, 10, 5, "NIVEAU " + std::to_string(level), 0x8FB4C8, FONT_SMALL, ALIGN_LEFT);
  text(f, SCREEN_W - 10, 5, "SCORE " + std::to_string(score), 0x8FB4C8, FONT_SMALL, ALIGN_RIGHT);
  int n = (int)crystals.size();
  int x0 = SCREEN_W / 2 - n * 5 + 2;
  for (int i = 0; i < n; ++i) {
    if (crystals[i].taken) sprite(fb, x0 + i * 10, 8, GEM_ICON, 5, 200, 130, 255);
    else sprite(fb, x0 + i * 10, 8, GEM_EMPTY, 5, 125, 90, 175);
  }
  for (int i = 0; i < 3; ++i) {
    if (i < lives) sprite(fb, 10 + i * 10, 343, HEART, 6, 230, 60, 80);
    else sprite(fb, 10 + i * 10, 343, HEART, 6, 50, 22, 28);
  }
  for (int i = 0; i < 3; ++i) {
    if (i < decoys) sprite(fb, 50 + i * 7, 345, PEBBLE, 4, 200, 190, 170);
    else sprite(fb, 50 + i * 7, 345, PEBBLE, 4, 45, 43, 40);
  }
  text(f, 76, 340, "E", decoys > 0 ? 0x7D8A94 : 0x3A4248, FONT_SMALL, ALIGN_LEFT);
  float ready = 1 - pingCd / PING_COOLDOWN;
  int bw = 46, bx = SCREEN_W - 10 - bw, by = 348;
  for (int x = 0; x < bw; ++x)
    for (int y = 0; y < 3; ++y) {
      if ((float)x / bw < ready) addPx(fb, bx + x, by + y, ready >= 1 ? 90 : 40, ready >= 1 ? 220 : 110, ready >= 1 ? 255 : 140);
      else addPx(fb, bx + x, by + y, 18, 34, 44);
    }
  text(f, bx - 6, 340, "ÉCHO", ready >= 1 ? 0x9ADFF5 : 0x4A6A78, FONT_SMALL, ALIGN_RIGHT);
}

void Game::render(Frame& f) {
  uint32_t* fb = f.pixels;
  std::fill(fb, fb + SCREEN_W * SCREEN_H, 0u);
  float shx = 0, shy = 0;
  if (shake > 0) {
    shx = fxRng.range(-1, 1) * shake * 6;
    shy = fxRng.range(-1, 1) * shake * 6;
  }
  int cx = (int)std::floor(camX + shx), cy = (int)std::floor(camY + shy);
  bool world = state != TITLE;

  drawMemory(fb, cx, cy);
  if (world && state != GAME_OVER && state != DYING) drawGlow(fb, cx, cy);
  drawPings(fb, cx, cy);
  drawRings(fb, cx, cy);
  if (world) drawEntities(fb, cx, cy);
  for (const Particle& p : parts) {
    float k = p.life / p.max;
    glowPx(fb, (int)p.x - cx, (int)p.y - cy, p.r * k, p.g * k, p.b * k);
  }
  if (state == PLAYING || state == PAUSED || state == LEVEL_DONE) drawPlayer(fb, cx, cy);
  postFx(fb);

  const float cxs = SCREEN_W * 0.5f;
  switch (state) {
    case TITLE: {
      float a = clampv(stateT / 1.2f, 0.0f, 1.0f);
      text(f, cxs, 34, "É C H O", 0xBDEFFF, FONT_TITLE, ALIGN_CENTER, a);
      text(f, cxs, 112, "Tu es une chauve-souris aveugle. La grotte est noire. Écoute-la.", 0xC8D6DE, FONT_NORMAL, ALIGN_CENTER, a);
      const char* keys[] = {"ZQSD / WASD / Flèches", "Espace", "Maj", "E", "Échap"};
      const char* desc[] = {"voler", "lancer un écho (les rôdeurs l'entendent aussi)", "vol rapide, mais bruyant",
                            "lancer un caillou pour faire diversion", "pause"};
      for (int i = 0; i < 5; ++i) {
        text(f, cxs - 18, 146 + i * 15.0f, keys[i], 0x9ADFF5, FONT_SMALL, ALIGN_RIGHT, a);
        text(f, cxs - 6, 146 + i * 15.0f, desc[i], 0xA9B7C0, FONT_SMALL, ALIGN_LEFT, a);
      }
      text(f, cxs, 232, "Trouve les cristaux qui chantent, puis rejoins la sortie.", 0xD9C2FF, FONT_NORMAL, ALIGN_CENTER, a);
      text(f, cxs, 252, "Casque recommandé : ici, le son est ta vue.", 0x7F8F99, FONT_SMALL, ALIGN_CENTER, a);
      text(f, cxs, 292, "Appuie sur ENTRÉE pour commencer", 0xFFFFFF, FONT_NORMAL, ALIGN_CENTER,
           a * (0.55f + 0.45f * std::sin(time * 3.0f)));
      text(f, 10, 342, "F11 : plein écran", 0x5F6F79, FONT_SMALL, ALIGN_LEFT, a);
      if (best > 0) text(f, SCREEN_W - 10, 342, "Record : " + std::to_string(best), 0x8FB4C8, FONT_SMALL, ALIGN_RIGHT, a);
      break;
    }
    case PLAYING:
    case DYING:
    case LEVEL_DONE:
    case PAUSED: {
      drawHud(fb, f);
      if (state == PLAYING && introT > 0) {
        float a = clampv(introT / 0.8f, 0.0f, 1.0f) * clampv((3.2f - introT) / 0.3f, 0.0f, 1.0f);
        text(f, cxs, 118, "NIVEAU " + std::to_string(level), 0xE6F7FF, FONT_LARGE, ALIGN_CENTER, a);
        std::string sub = std::to_string(crystals.size()) + " cristaux à trouver  ·  " + std::to_string(monsters.size()) +
                          (monsters.size() > 1 ? " rôdeurs dans le noir" : " rôdeur dans le noir");
        text(f, cxs, 150, sub, 0xA9B7C0, FONT_NORMAL, ALIGN_CENTER, a);
      }
      if (state == PLAYING && !hint.empty()) {
        float a = clampv(hintAge / 0.4f, 0.0f, 1.0f);
        if (!hintSticky) a *= clampv(hintT / 0.8f, 0.0f, 1.0f);
        text(f, cxs, 316, hint, 0xCDE7F2, FONT_NORMAL, ALIGN_CENTER, a);
      }
      if (state == DYING && stateT > 0.5f) {
        float a = clampv((stateT - 0.5f) / 0.3f, 0.0f, 1.0f);
        std::string s = lives > 1 ? "Il te reste " + std::to_string(lives) + " vies" : (lives == 1 ? "Dernière vie..." : "");
        if (!s.empty()) text(f, cxs, 160, s, 0xFFB0A0, FONT_NORMAL, ALIGN_CENTER, a);
      }
      if (state == LEVEL_DONE) {
        float a = clampv(stateT / 0.5f, 0.0f, 1.0f);
        text(f, cxs, 120, "NIVEAU " + std::to_string(level) + " TERMINÉ", 0xB8FFD8, FONT_LARGE, ALIGN_CENTER, a);
        text(f, cxs, 154, "Bonus  +" + std::to_string(lastBonus), 0xE6F7FF, FONT_NORMAL, ALIGN_CENTER, a);
        text(f, cxs, 172, "Score  " + std::to_string(score), 0xA9B7C0, FONT_NORMAL, ALIGN_CENTER, a);
      }
      if (state == PAUSED) {
        text(f, cxs, 112, "PAUSE", 0xE6F7FF, FONT_LARGE, ALIGN_CENTER);
        const char* items[] = {"Reprendre", "Menu principal", "Quitter le jeu"};
        for (int i = 0; i < 3; ++i) {
          bool sel = i == pauseSel;
          text(f, cxs, 156 + i * 20.0f, sel ? std::string("›  ") + items[i] + "  ‹" : std::string(items[i]),
               sel ? 0x9ADFF5 : 0x6F7F89, FONT_NORMAL, ALIGN_CENTER);
        }
        text(f, cxs, 232, "Haut / Bas pour choisir, Entrée pour valider", 0x5F6F79, FONT_SMALL, ALIGN_CENTER);
      }
      break;
    }
    case GAME_OVER: {
      float a = clampv(stateT / 0.8f, 0.0f, 1.0f);
      text(f, cxs, 100, "LA GROTTE T'A ENGLOUTI", 0xFF8A7A, FONT_LARGE, ALIGN_CENTER, a);
      text(f, cxs, 142, "Score : " + std::to_string(score), 0xE6F7FF, FONT_NORMAL, ALIGN_CENTER, a);
      text(f, cxs, 160, "Niveau atteint : " + std::to_string(level), 0xA9B7C0, FONT_NORMAL, ALIGN_CENTER, a);
      if (newRecord) text(f, cxs, 186, "Nouveau record !", 0xFFD970, FONT_NORMAL, ALIGN_CENTER, a * (0.6f + 0.4f * std::sin(time * 5)));
      else text(f, cxs, 186, "Record : " + std::to_string(best), 0x8FB4C8, FONT_NORMAL, ALIGN_CENTER, a);
      if (stateT > 1.0f) text(f, cxs, 236, "Entrée : rejouer      ·      Échap : menu", 0x9ADFF5, FONT_SMALL, ALIGN_CENTER);
      break;
    }
  }
}
