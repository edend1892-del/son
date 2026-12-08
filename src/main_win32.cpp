// Win32 host: window, keyboard, GDI presentation, waveOut audio thread, best-score file.
#ifndef UNICODE
#define UNICODE
#endif
#ifndef _UNICODE
#define _UNICODE
#endif
#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#include <mmsystem.h>

#include <algorithm>
#include <cstdio>
#include <cstring>
#include <string>
#include <vector>

#include "game.h"

namespace {
HWND g_hwnd = nullptr;
bool g_keys[256];
bool g_hit[256];
bool g_focusLost = false;
bool g_fullscreen = false;
WINDOWPLACEMENT g_wp = {};

HDC g_memDC = nullptr;
HBITMAP g_memBmp = nullptr, g_origBmp = nullptr;
int g_bbW = 0, g_bbH = 0;
HFONT g_fonts[FONT_COUNT] = {};
int g_fontKey = -1;
BITMAPINFO g_bmi = {};

Mixer* g_mixer = nullptr;
HWAVEOUT g_wo = nullptr;
HANDLE g_audioEvent = nullptr, g_audioThread = nullptr;
volatile LONG g_audioQuit = 0;
constexpr int AUDIO_BUFS = 5, AUDIO_FRAMES = 512;
WAVEHDR g_hdr[AUDIO_BUFS];
int16_t g_audioMem[AUDIO_BUFS][AUDIO_FRAMES * 2];

DWORD WINAPI audioThread(LPVOID) {
  SetThreadPriority(GetCurrentThread(), THREAD_PRIORITY_HIGHEST);
  for (int i = 0; i < AUDIO_BUFS; ++i) {
    g_mixer->render(g_audioMem[i], AUDIO_FRAMES);
    waveOutWrite(g_wo, &g_hdr[i], sizeof(WAVEHDR));
  }
  while (!g_audioQuit) {
    WaitForSingleObject(g_audioEvent, 50);
    for (int i = 0; i < AUDIO_BUFS && !g_audioQuit; ++i) {
      if (g_hdr[i].dwFlags & WHDR_DONE) {
        g_mixer->render(g_audioMem[i], AUDIO_FRAMES);
        waveOutWrite(g_wo, &g_hdr[i], sizeof(WAVEHDR));
      }
    }
  }
  return 0;
}

bool startAudio() {
  WAVEFORMATEX fmt = {};
  fmt.wFormatTag = WAVE_FORMAT_PCM;
  fmt.nChannels = 2;
  fmt.nSamplesPerSec = Mixer::RATE;
  fmt.wBitsPerSample = 16;
  fmt.nBlockAlign = 4;
  fmt.nAvgBytesPerSec = Mixer::RATE * 4;
  g_audioEvent = CreateEventW(nullptr, FALSE, FALSE, nullptr);
  if (waveOutOpen(&g_wo, WAVE_MAPPER, &fmt, (DWORD_PTR)g_audioEvent, 0, CALLBACK_EVENT) != MMSYSERR_NOERROR) {
    g_wo = nullptr;
    return false;
  }
  for (int i = 0; i < AUDIO_BUFS; ++i) {
    g_hdr[i] = {};
    g_hdr[i].lpData = (LPSTR)g_audioMem[i];
    g_hdr[i].dwBufferLength = AUDIO_FRAMES * 4;
    waveOutPrepareHeader(g_wo, &g_hdr[i], sizeof(WAVEHDR));
  }
  g_audioThread = CreateThread(nullptr, 0, audioThread, nullptr, 0, nullptr);
  return g_audioThread != nullptr;
}

void stopAudio() {
  if (!g_wo) return;
  InterlockedExchange(&g_audioQuit, 1);
  SetEvent(g_audioEvent);
  if (g_audioThread) {
    WaitForSingleObject(g_audioThread, 2000);
    CloseHandle(g_audioThread);
  }
  waveOutReset(g_wo);
  for (int i = 0; i < AUDIO_BUFS; ++i) waveOutUnprepareHeader(g_wo, &g_hdr[i], sizeof(WAVEHDR));
  waveOutClose(g_wo);
  CloseHandle(g_audioEvent);
}

std::wstring recordPath() {
  wchar_t buf[MAX_PATH];
  DWORD n = GetEnvironmentVariableW(L"APPDATA", buf, MAX_PATH);
  if (n == 0 || n >= MAX_PATH) return L"echo_record.txt";
  std::wstring dir = std::wstring(buf) + L"\\EchoGrotte";
  CreateDirectoryW(dir.c_str(), nullptr);
  return dir + L"\\record.txt";
}

int loadBest() {
  int v = 0;
  if (FILE* f = _wfopen(recordPath().c_str(), L"r")) {
    if (fscanf(f, "%d", &v) != 1) v = 0;
    fclose(f);
  }
  return v < 0 ? 0 : v;
}

void saveBest(int v) {
  if (FILE* f = _wfopen(recordPath().c_str(), L"w")) {
    fprintf(f, "%d\n", v);
    fclose(f);
  }
}

std::wstring widen(const std::string& s) {
  if (s.empty()) return std::wstring();
  int n = MultiByteToWideChar(CP_UTF8, 0, s.data(), (int)s.size(), nullptr, 0);
  std::wstring w((size_t)n, L'\0');
  MultiByteToWideChar(CP_UTF8, 0, s.data(), (int)s.size(), &w[0], n);
  return w;
}

void toggleFullscreen() {
  DWORD style = (DWORD)GetWindowLongW(g_hwnd, GWL_STYLE);
  if (!g_fullscreen) {
    MONITORINFO mi = {};
    mi.cbSize = sizeof(mi);
    g_wp.length = sizeof(g_wp);
    if (GetWindowPlacement(g_hwnd, &g_wp) && GetMonitorInfoW(MonitorFromWindow(g_hwnd, MONITOR_DEFAULTTOPRIMARY), &mi)) {
      SetWindowLongW(g_hwnd, GWL_STYLE, (LONG)(style & ~WS_OVERLAPPEDWINDOW));
      SetWindowPos(g_hwnd, HWND_TOP, mi.rcMonitor.left, mi.rcMonitor.top, mi.rcMonitor.right - mi.rcMonitor.left,
                   mi.rcMonitor.bottom - mi.rcMonitor.top, SWP_NOOWNERZORDER | SWP_FRAMECHANGED);
      g_fullscreen = true;
    }
  } else {
    SetWindowLongW(g_hwnd, GWL_STYLE, (LONG)(style | WS_OVERLAPPEDWINDOW));
    SetWindowPlacement(g_hwnd, &g_wp);
    SetWindowPos(g_hwnd, nullptr, 0, 0, 0, 0,
                 SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOOWNERZORDER | SWP_FRAMECHANGED);
    g_fullscreen = false;
  }
}

LRESULT CALLBACK wndProc(HWND h, UINT m, WPARAM w, LPARAM l) {
  switch (m) {
    case WM_KEYDOWN:
    case WM_SYSKEYDOWN: {
      bool repeat = (l & (1 << 30)) != 0;
      if (w == VK_F11 || (w == VK_RETURN && (l & (1 << 29)))) {
        if (!repeat) toggleFullscreen();
        return 0;
      }
      if (m == WM_SYSKEYDOWN && w == VK_F4) break;  // let Alt+F4 close the window
      if (w < 256) {
        if (!repeat) g_hit[w] = true;
        g_keys[w] = true;
      }
      return 0;
    }
    case WM_KEYUP:
    case WM_SYSKEYUP:
      if (w < 256) g_keys[w] = false;
      return 0;
    case WM_SYSCHAR:
      return 0;
    case WM_KILLFOCUS:
      memset(g_keys, 0, sizeof(g_keys));
      g_focusLost = true;
      return 0;
    case WM_SETCURSOR:
      if (g_fullscreen && LOWORD(l) == HTCLIENT) {
        SetCursor(nullptr);
        return TRUE;
      }
      break;
    case WM_ERASEBKGND:
      return 1;
    case WM_PAINT: {
      PAINTSTRUCT ps;
      BeginPaint(h, &ps);
      EndPaint(h, &ps);
      return 0;
    }
    case WM_DESTROY:
      PostQuitMessage(0);
      return 0;
  }
  return DefWindowProcW(h, m, w, l);
}

void ensureBackbuffer(HDC dc, int w, int h) {
  if (g_memDC && w == g_bbW && h == g_bbH) return;
  if (!g_memDC) g_memDC = CreateCompatibleDC(dc);
  HBITMAP bmp = CreateCompatibleBitmap(dc, w, h);
  HBITMAP old = (HBITMAP)SelectObject(g_memDC, bmp);
  if (!g_origBmp) g_origBmp = old;
  if (g_memBmp) DeleteObject(g_memBmp);
  g_memBmp = bmp;
  g_bbW = w;
  g_bbH = h;
}

void ensureFonts(float sc) {
  int key = (int)(sc * 100 + 0.5f);
  if (key == g_fontKey) return;
  for (HFONT& f : g_fonts)
    if (f) { DeleteObject(f); f = nullptr; }
  struct Def { float px; int weight; const wchar_t* face; };
  const Def defs[FONT_COUNT] = {{9.5f, FW_SEMIBOLD, L"Segoe UI"},
                                {12.5f, FW_NORMAL, L"Segoe UI"},
                                {24.0f, FW_SEMIBOLD, L"Segoe UI"},
                                {64.0f, FW_LIGHT, L"Segoe UI Light"}};
  for (int i = 0; i < FONT_COUNT; ++i)
    g_fonts[i] = CreateFontW(-(int)(defs[i].px * sc + 0.5f), 0, 0, 0, defs[i].weight, FALSE, FALSE, FALSE, DEFAULT_CHARSET,
                             OUT_TT_PRECIS, CLIP_DEFAULT_PRECIS, CLEARTYPE_QUALITY, VARIABLE_PITCH | FF_SWISS, defs[i].face);
  g_fontKey = key;
}

void present(const Frame& f) {
  RECT rc;
  GetClientRect(g_hwnd, &rc);
  int cw = rc.right - rc.left, ch = rc.bottom - rc.top;
  if (cw <= 0 || ch <= 0) return;
  HDC dc = GetDC(g_hwnd);
  ensureBackbuffer(dc, cw, ch);

  float sc = std::min((float)cw / SCREEN_W, (float)ch / SCREEN_H);
  if (sc >= 1.0f) sc = (float)(int)sc;  // integer scaling keeps the pixels square
  int dw = (int)(SCREEN_W * sc), dh = (int)(SCREEN_H * sc);
  int ox = (cw - dw) / 2, oy = (ch - dh) / 2;

  PatBlt(g_memDC, 0, 0, cw, ch, BLACKNESS);
  SetStretchBltMode(g_memDC, COLORONCOLOR);
  StretchDIBits(g_memDC, ox, oy, dw, dh, 0, 0, SCREEN_W, SCREEN_H, f.pixels, &g_bmi, DIB_RGB_COLORS, SRCCOPY);

  ensureFonts(sc);
  SetBkMode(g_memDC, TRANSPARENT);
  int sh = std::max(1, (int)(sc * 0.6f));
  for (const TextCmd& t : f.texts) {
    std::wstring ws = widen(t.text);
    SelectObject(g_memDC, g_fonts[t.font]);
    UINT al = t.align == ALIGN_CENTER ? TA_CENTER : (t.align == ALIGN_RIGHT ? TA_RIGHT : TA_LEFT);
    SetTextAlign(g_memDC, al | TA_TOP | TA_NOUPDATECP);
    int x = ox + (int)(t.x * sc), y = oy + (int)(t.y * sc);
    SetTextColor(g_memDC, RGB(0, 0, 0));
    TextOutW(g_memDC, x + sh, y + sh, ws.c_str(), (int)ws.size());
    SetTextColor(g_memDC, RGB((t.color >> 16) & 255, (t.color >> 8) & 255, t.color & 255));
    TextOutW(g_memDC, x, y, ws.c_str(), (int)ws.size());
  }
  BitBlt(dc, 0, 0, cw, ch, g_memDC, 0, 0, SRCCOPY);
  ReleaseDC(g_hwnd, dc);
}

void buildInput(Input& in) {
  // Both AZERTY (ZQSD) and QWERTY (WASD) layouts work, plus the arrow keys.
  static const int keymap[K_COUNT][4] = {{VK_UP, 'W', 'Z', 0}, {VK_DOWN, 'S', 0, 0}, {VK_LEFT, 'A', 'Q', 0},
                                         {VK_RIGHT, 'D', 0, 0}, {VK_SPACE, 0, 0, 0}, {VK_SHIFT, VK_LSHIFT, VK_RSHIFT, 0},
                                         {'E', 'F', 0, 0},       {VK_RETURN, 0, 0, 0}, {VK_ESCAPE, 0, 0, 0}};
  for (int k = 0; k < K_COUNT; ++k) {
    in.down[k] = in.pressed[k] = false;
    for (int j = 0; j < 4 && keymap[k][j]; ++j) {
      in.down[k] = in.down[k] || g_keys[keymap[k][j]];
      in.pressed[k] = in.pressed[k] || g_hit[keymap[k][j]];
    }
  }
  memset(g_hit, 0, sizeof(g_hit));
}
}  // namespace

int WINAPI WinMain(HINSTANCE hInst, HINSTANCE, LPSTR, int nShow) {
  timeBeginPeriod(1);
  static Mixer mixer;
  g_mixer = &mixer;
  if (!startAudio()) mixer.setEnabled(false);  // no sound card: play silently

  LARGE_INTEGER freq, prev, now;
  QueryPerformanceFrequency(&freq);
  QueryPerformanceCounter(&prev);
  Game* game = new Game(&mixer, (uint64_t)prev.QuadPart ^ 0x5DEECE66Dull, loadBest());

  WNDCLASSEXW wc = {};
  wc.cbSize = sizeof(wc);
  wc.style = CS_HREDRAW | CS_VREDRAW;
  wc.lpfnWndProc = wndProc;
  wc.hInstance = hInst;
  wc.hIcon = LoadIconW(hInst, MAKEINTRESOURCEW(1));
  wc.hIconSm = wc.hIcon;
  wc.hCursor = LoadCursorW(nullptr, IDC_ARROW);
  wc.hbrBackground = (HBRUSH)GetStockObject(BLACK_BRUSH);
  wc.lpszClassName = L"EchoGrotteWindow";
  RegisterClassExW(&wc);

  RECT wa;
  SystemParametersInfoW(SPI_GETWORKAREA, 0, &wa, 0);
  int waW = wa.right - wa.left, waH = wa.bottom - wa.top;
  int sc = std::max(1, std::min((waW - 60) / SCREEN_W, (waH - 80) / SCREEN_H));
  RECT r = {0, 0, SCREEN_W * sc, SCREEN_H * sc};
  AdjustWindowRect(&r, WS_OVERLAPPEDWINDOW, FALSE);
  int ww = r.right - r.left, wh = r.bottom - r.top;
  g_hwnd = CreateWindowExW(0, wc.lpszClassName, L"ÉCHO — la grotte qui chante", WS_OVERLAPPEDWINDOW,
                           wa.left + (waW - ww) / 2, wa.top + (waH - wh) / 2, ww, wh, nullptr, nullptr, hInst, nullptr);
  if (!g_hwnd) return 1;
  ShowWindow(g_hwnd, nShow);
  UpdateWindow(g_hwnd);

  g_bmi.bmiHeader.biSize = sizeof(BITMAPINFOHEADER);
  g_bmi.bmiHeader.biWidth = SCREEN_W;
  g_bmi.bmiHeader.biHeight = -SCREEN_H;  // top-down
  g_bmi.bmiHeader.biPlanes = 1;
  g_bmi.bmiHeader.biBitCount = 32;
  g_bmi.bmiHeader.biCompression = BI_RGB;

  std::vector<uint32_t> pixels(SCREEN_W * SCREEN_H);
  Frame frame;
  frame.pixels = pixels.data();
  const double target = 1.0 / 60.0;
  bool running = true;
  QueryPerformanceCounter(&prev);
  while (running) {
    MSG msg;
    while (PeekMessageW(&msg, nullptr, 0, 0, PM_REMOVE)) {
      if (msg.message == WM_QUIT) running = false;
      TranslateMessage(&msg);
      DispatchMessageW(&msg);
    }
    if (!running) break;
    QueryPerformanceCounter(&now);
    double dt = (double)(now.QuadPart - prev.QuadPart) / (double)freq.QuadPart;
    prev = now;

    Input in;
    buildInput(in);
    if (g_focusLost) {
      game->focusLost();
      g_focusLost = false;
    }
    if (!game->update(in, (float)dt)) break;
    frame.texts.clear();
    game->render(frame);
    present(frame);

    for (;;) {  // cap at 60 frames per second
      QueryPerformanceCounter(&now);
      double el = (double)(now.QuadPart - prev.QuadPart) / (double)freq.QuadPart;
      if (el >= target) break;
      double rem = target - el;
      Sleep(rem > 0.002 ? (DWORD)((rem - 0.001) * 1000) : 0);
    }
  }
  saveBest(game->best);
  if (IsWindow(g_hwnd)) DestroyWindow(g_hwnd);
  stopAudio();
  delete game;
  timeEndPeriod(1);
  return 0;
}
