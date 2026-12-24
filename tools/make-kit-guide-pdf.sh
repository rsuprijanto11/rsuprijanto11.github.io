#!/bin/sh
# Rebuilds the printed build guide from dsynth/kit.html. Needs Google Chrome or Chromium.
cd "$(dirname "$0")/.." || exit 1
CHROME="${CHROME:-$(command -v google-chrome || command -v chromium || echo '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')}"
"$CHROME" --headless --no-sandbox --no-pdf-header-footer --virtual-time-budget=8000 \
  --print-to-pdf=dsynth/hardware/Dsynth-Build-Guide.pdf "file://$PWD/dsynth/kit.html"
