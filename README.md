# Ryan Suprijanto: Engineering Portfolio

Live site: https://rsuprijanto11.github.io

Two pages: the landing page (About, then Projects) and the Resume.
Plain HTML and CSS, with no build step.

- `resume.html`: the resume. After editing it, run `tools/make-resume-pdf.sh` to rebuild the PDF.
- `index.html`: the landing page. Each project is a dropdown (`<details class="proj">`) inside its own `<section>`.
- `assets/style.css`: styling. Dark and light colors are at the top.
- `assets/theme.js`: the dark/light button. Dark is the default.
- `assets/img/`: photos and videos, one folder per project.
- `assets/models/`: 3D model files for the gym timer enclosure.
- `assets/code/`: downloadable code and Wokwi diagrams.
- `patch-breeder/`: a web app that evolves DX7 synth patches to match a sound. Nothing on the site links to it yet.
  - `cpp/` is the engine, in C++: `dx7.hpp` is the patch format and synth, `analysis.hpp` compares sounds, `evolve.hpp` does the breeding, and `examples.hpp` has the example sounds.
  - The page runs that engine as `engine.wasm`. After changing the C++, rebuild it with `cpp/build.sh`, which needs [Emscripten](https://emscripten.org/docs/getting_started/downloads.html).
  - `cpp/main.cpp` is the same engine without the page. It needs only a C++17 compiler, and the command is at the top of the file.
  - The JavaScript runs the page: `app.js` is the buttons and pictures, `players.js` handles MIDI and the microphone, and `engine.js` connects to the C++.
  - It needs a web server, so to try it locally run `python3 -m http.server` and open http://localhost:8000/patch-breeder/

To add a project, add its section, then add it to the carousel, the Projects menu, the footer and the carousel dashes.

Changes go live about a minute after they're pushed to `main`.
