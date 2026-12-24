#!/bin/sh
# Rebuilds engine.wasm, which the web page uses. Needs Emscripten: https://emscripten.org/docs/getting_started/downloads.html
cd "$(dirname "$0")" || exit 1
em++ -std=c++17 -O3 -sSTANDALONE_WASM --no-entry -sALLOW_MEMORY_GROWTH web.cpp -o ../engine.wasm && echo "Built engine.wasm"
