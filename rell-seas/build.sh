#!/bin/sh
# Compile RellSeasSorti.exe depuis Linux (paquet g++-mingw-w64-x86-64).
# Usage : ./build.sh [sortie.exe] [options g++ supplémentaires]
set -e
cd "$(dirname "$0")"
sortie=${1:-RellSeasSorti.exe}
[ $# -gt 0 ] && shift
res=$(mktemp --suffix=.o)
trap 'rm -f "$res"' EXIT
x86_64-w64-mingw32-windres app.rc -O coff -o "$res"
x86_64-w64-mingw32-g++ -std=c++17 -O2 -Wall -Wextra -municode -mwindows -static -s "$@" \
    main.cpp "$res" -o "$sortie" -lwinhttp -lgdi32 -lshell32
