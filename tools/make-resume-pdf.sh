#!/bin/sh
# Rebuilds the resume PDF from resume.html. Needs Google Chrome or Chromium.
cd "$(dirname "$0")/.." || exit 1
CHROME="${CHROME:-$(command -v google-chrome || command -v chromium || echo '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')}"
"$CHROME" --headless --no-sandbox --no-pdf-header-footer --virtual-time-budget=8000 \
  --print-to-pdf=assets/Ryan-Suprijanto-Resume.pdf "file://$PWD/resume.html"
