#!/bin/sh
# Rebuilds the printed build guides from dsynth/kit.html and dsynth/go.html. Needs Google Chrome or Chromium.
cd "$(dirname "$0")/.." || exit 1
CHROME="${CHROME:-$(command -v google-chrome || command -v chromium || echo '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')}"
for guide in "kit Dsynth-Build-Guide" "go Dsynth-Go-Build-Guide"; do
  set -- $guide
  "$CHROME" --headless --no-sandbox --no-pdf-header-footer --virtual-time-budget=8000 \
    --print-to-pdf="dsynth/hardware/$2.pdf" "file://$PWD/dsynth/$1.html"
done
