#!/usr/bin/env bash
# Cross-compiles ECHO into a standalone Windows executable (PE32+, x86-64) with MinGW-w64.
#   Debian/Ubuntu: sudo apt install g++-mingw-w64-x86-64-posix
# Also builds the Linux test harness (build/headless) used to check the game without Windows.
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p build

CXX_WIN=${CXX_WIN:-x86_64-w64-mingw32-g++}
WINDRES=${WINDRES:-x86_64-w64-mingw32-windres}
FLAGS="-std=c++17 -O2 -Wall -Wextra"

g++ $FLAGS tools/mkicon.cpp -o build/mkicon
build/mkicon build/echo.ico
cp res/echo.manifest build/
cp res/echo.rc build/
"$WINDRES" build/echo.rc -O coff -o build/echo_res.o

"$CXX_WIN" $FLAGS -mwindows -static -s \
  src/main_win32.cpp src/game.cpp src/synth.cpp build/echo_res.o \
  -o build/Echo.exe -lwinmm -lgdi32 -luser32

mkdir -p dist
cp build/Echo.exe dist/Echo.exe

g++ $FLAGS -pthread src/game.cpp src/synth.cpp tools/headless.cpp -o build/headless

echo "OK: dist/Echo.exe"
