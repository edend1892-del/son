// Interface between the platform-independent game and the host (Win32 or the headless test harness).
#pragma once
#include <cstdint>
#include <string>
#include <vector>

constexpr int SCREEN_W = 640;  // internal resolution, scaled up by the host
constexpr int SCREEN_H = 360;

enum Key { K_UP, K_DOWN, K_LEFT, K_RIGHT, K_PING, K_SPRINT, K_DECOY, K_ENTER, K_ESC, K_COUNT };

struct Input {
  bool down[K_COUNT] = {};     // held this frame
  bool pressed[K_COUNT] = {};  // went down since the previous frame
};

enum FontId { FONT_SMALL, FONT_NORMAL, FONT_LARGE, FONT_TITLE, FONT_COUNT };
enum Align { ALIGN_LEFT, ALIGN_CENTER, ALIGN_RIGHT };

// Text is drawn by the host on top of the scaled framebuffer, so it stays crisp.
struct TextCmd {
  float x, y;        // internal pixels, y = top of the text
  std::string text;  // UTF-8
  uint32_t color;    // 0xRRGGBB
  FontId font;
  Align align;
};

struct Frame {
  uint32_t* pixels = nullptr;  // SCREEN_W * SCREEN_H, 0x00RRGGBB, top-down
  std::vector<TextCmd> texts;
};
