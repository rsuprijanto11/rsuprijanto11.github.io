# Ryan Suprijanto: Engineering Portfolio

Live site: https://rsuprijanto11.github.io

**[Open Dsynth](https://rsuprijanto11.github.io/dsynth/)**, an app that makes music from any sound. It works on computers and phones. [See the kit](https://rsuprijanto11.github.io/dsynth/kit.html).

Two pages: the landing page (About, then Projects) and the Resume.
Plain HTML and CSS, with no build step.

- `resume.html`: the resume. After editing it, run `tools/make-resume-pdf.sh` to rebuild the PDF.
- `index.html`: the landing page. Each project is a dropdown (`<details class="proj">`) inside its own `<section>`.
- `assets/style.css`: styling. Dark and light colors are at the top.
- `assets/theme.js`: the dark/light button. Dark is the default.
- `assets/img/`: photos and videos, one folder per project.
- `assets/models/`: 3D model files for the gym timer enclosure.
- `assets/code/`: downloadable code and Wokwi diagrams.
- `dsynth/`: Dsynth, a web app and electronics kit. The portfolio pages don't link to it yet. See below.

To add a project, add its section, then add it to the carousel, the Projects menu, the footer and the carousel dashes.

Changes go live about a minute after they're pushed to `main`.

## Dsynth

Live at https://rsuprijanto11.github.io/dsynth/

**The problem:** synthesis automation. Create software and hardware that take sound bites you wouldn't normally consider music, and turn them into musical sounds.

**Who it's for:** people who aren't musically inclined, and people who want a unique sound to spice up the music they make.

It has three files to open:

- `index.html` is the app. It has four pages: home (your projects), new project, sounds, and the timeline.
  - `dsynth.js` moves between the pages, and opens and saves projects.
  - `sounds.js` is the Sounds page, and `instruments.js` makes the six instruments in the band.
  - `studio.js` is the timeline, and `library.js` is the window of sounds that opens from Add track.
  - `guide.js` is the tutorial and the project ideas. To add an idea, edit the `IDEAS` list.
  - `files.js` keeps projects in the browser and saves WAV files.
- `manifest.webmanifest`, `sw.js`, `install.js` and `app/` let phones and computers install it as an app that works offline. When you add a file the app needs, add it to the list in `sw.js` too.
- `kit.html` is the design for the kit, with instructions for building it. The kit is a mock-up, and no real one has been built yet.
  - `hardware/dsynth/dsynth.ino` is the code for the ESP32, and `board.js` receives its sound over USB.
  - `hardware/case/case.svg` is the laser-cutting file. `make_case.py` makes it, so change the wood thickness there.
  - `hardware/Dsynth-Build-Guide.pdf` is the printed guide. After editing `kit.html`, run `tools/make-kit-guide-pdf.sh` to rebuild it.
  - `img/` has the pictures.
- `breeder.html` shows an instrument evolving to copy a sound, and exports DX7 patches. `breeder.js` runs it.

The sound engine is C++, in `cpp/`:

- `kit.hpp` makes the drums, finds the best moment in a recording, and plays any sound in tune.
- `presets.hpp` has the ready-made instruments.
- `compose.hpp` writes drums, bass and melody that fit a genre and each other. To change a genre or add one, edit the `GENRES` list.
- `dx7.hpp` is the synth, `evolve.hpp` breeds its patches, and `analysis.hpp` compares sounds.
- `examples.hpp` has the example sounds.
- `main.cpp` is the patch breeder as a standalone program. The command to build it is at the top of the file.

The pages run the engine as `engine.wasm`. After changing the C++, rebuild it with `cpp/build.sh`, which needs [Emscripten](https://emscripten.org/docs/getting_started/downloads.html).

The pages need a web server, so to try them locally run `python3 -m http.server` and open http://localhost:8000/dsynth/

The bass and melody are bred with the approach described for the [MIDImutant](https://thentrythis.org/projects/midimutant/) by Then Try This and Aphex Twin. The code here is separate from theirs.
