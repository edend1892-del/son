// Builds res/echo.ico at build time: a glowing bat inside sonar arcs, drawn with 4x4 supersampling.
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <vector>

namespace {
struct V { float x, y; };

bool inPoly(const std::vector<V>& p, float x, float y) {
  bool in = false;
  for (size_t i = 0, j = p.size() - 1; i < p.size(); j = i++)
    if ((p[i].y > y) != (p[j].y > y) && x < (p[j].x - p[i].x) * (y - p[i].y) / (p[j].y - p[i].y) + p[i].x) in = !in;
  return in;
}

bool bat(float x, float y) {  // coordinates in [-1, 1], y down
  float ax = std::fabs(x);
  if ((x * x) / (0.13f * 0.13f) + ((y - 0.08f) * (y - 0.08f)) / (0.24f * 0.24f) < 1) return true;  // body
  if (x * x + (y + 0.16f) * (y + 0.16f) < 0.11f * 0.11f) return true;                             // head
  static const std::vector<V> ear = {{0.03f, -0.2f}, {0.11f, -0.38f}, {0.12f, -0.18f}};
  if (inPoly(ear, ax, y)) return true;
  static const std::vector<V> wing = {{0.08f, -0.08f}, {0.42f, -0.34f}, {0.78f, -0.26f}, {0.86f, 0.02f},
                                      {0.68f, -0.02f}, {0.58f, 0.14f},  {0.42f, 0.04f},  {0.30f, 0.20f},
                                      {0.18f, 0.08f},  {0.08f, 0.18f}};
  return inPoly(wing, ax, y);
}

void sample(float x, float y, float& r, float& g, float& b, float& a) {
  float d = std::sqrt(x * x + y * y);
  r = g = b = a = 0;
  if (d > 0.98f) return;
  a = 1;
  float t = d / 0.98f;  // dark cave disc
  r = 0.02f + 0.03f * (1 - t);
  g = 0.05f + 0.06f * (1 - t);
  b = 0.09f + 0.10f * (1 - t);
  if (d > 0.92f) { r = 0.15f; g = 0.45f; b = 0.6f; }  // rim
  float ang = std::atan2(y, x);
  bool side = std::fabs(std::cos(ang)) > 0.62f;
  const float arcs[3] = {0.56f, 0.70f, 0.84f};
  for (int i = 0; i < 3; ++i)
    if (side && std::fabs(d - arcs[i]) < 0.035f) {
      float k = 1.0f - i * 0.25f;
      r = 0.3f * k;
      g = 0.85f * k;
      b = 1.0f * k;
    }
  if (bat(x, y * 1.05f + 0.02f)) { r = 1.0f; g = 0.8f; b = 0.52f; }
}

void put16(std::vector<uint8_t>& o, int v) { o.push_back(v & 255); o.push_back((v >> 8) & 255); }
void put32(std::vector<uint8_t>& o, uint32_t v) { for (int i = 0; i < 4; ++i) o.push_back((v >> (8 * i)) & 255); }

std::vector<uint8_t> image(int s) {
  std::vector<uint8_t> o;
  int maskRow = ((s + 31) / 32) * 4;
  put32(o, 40);
  put32(o, s);
  put32(o, s * 2);
  put16(o, 1);
  put16(o, 32);
  put32(o, 0);
  put32(o, s * s * 4 + maskRow * s);
  put32(o, 0); put32(o, 0); put32(o, 0); put32(o, 0);
  const int SS = 4;
  for (int y = s - 1; y >= 0; --y)  // bottom-up
    for (int x = 0; x < s; ++x) {
      float R = 0, G = 0, B = 0, A = 0;
      for (int j = 0; j < SS; ++j)
        for (int i = 0; i < SS; ++i) {
          float fx = ((x + (i + 0.5f) / SS) / s) * 2 - 1, fy = ((y + (j + 0.5f) / SS) / s) * 2 - 1;
          float r, g, b, a;
          sample(fx, fy, r, g, b, a);
          R += r * a; G += g * a; B += b * a; A += a;
        }
      A /= SS * SS;
      float inv = A > 0 ? 1.0f / (A * SS * SS) : 0;
      o.push_back((uint8_t)std::lround(std::fmin(1.f, B * inv) * 255));
      o.push_back((uint8_t)std::lround(std::fmin(1.f, G * inv) * 255));
      o.push_back((uint8_t)std::lround(std::fmin(1.f, R * inv) * 255));
      o.push_back((uint8_t)std::lround(A * 255));
    }
  o.insert(o.end(), (size_t)maskRow * s, 0);
  return o;
}
}  // namespace

int main(int argc, char** argv) {
  const char* path = argc > 1 ? argv[1] : "echo.ico";
  const int sizes[] = {16, 24, 32, 48, 64, 128};
  const int n = 6;
  std::vector<std::vector<uint8_t>> imgs;
  for (int s : sizes) imgs.push_back(image(s));
  std::vector<uint8_t> out;
  put16(out, 0);
  put16(out, 1);
  put16(out, n);
  uint32_t offset = 6 + 16 * n;
  for (int i = 0; i < n; ++i) {
    out.push_back((uint8_t)sizes[i]);
    out.push_back((uint8_t)sizes[i]);
    out.push_back(0);
    out.push_back(0);
    put16(out, 1);
    put16(out, 32);
    put32(out, (uint32_t)imgs[i].size());
    put32(out, offset);
    offset += (uint32_t)imgs[i].size();
  }
  for (auto& im : imgs) out.insert(out.end(), im.begin(), im.end());
  FILE* f = std::fopen(path, "wb");
  if (!f) return 1;
  std::fwrite(out.data(), 1, out.size(), f);
  std::fclose(f);
  return 0;
}
