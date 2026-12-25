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
- `dsynth/`: Dsynth, a web app and electronics kit. The portfolio lists it as a work in progress. Its pages also use `assets/style.css`. See below.

To add a project, add its section, then add it to the carousel, the Projects menu, the footer and the carousel dashes.

Changes go live about a minute after they're pushed to `main`.

## Dsynth

Live at https://rsuprijanto11.github.io/dsynth/

**The problem:** synthesis automation. Create software and hardware that take sound bites you wouldn't normally consider music, and turn them into musical sounds.

**Who it's for:** people who aren't musically inclined, and people who want a unique sound to spice up the music they make.

It has four files to open:

- `index.html` is the app. Its pages are home (your projects), new project, sounds, the timeline, Help and Mission.
  - `dsynth.js` moves between the pages, and opens and saves projects.
  - `sampler.js` is the sound editor. It opens after every recording or upload, so people pick the part, shape it, and choose which instruments play it.
  - `sounds.js` is the Sounds page, and `instruments.js` makes the six instruments in the band.
  - `studio.js` is the timeline, and `library.js` is the window of sounds that opens from Add track.
  - **Generate**, on the timeline, makes any mix of drums, bass, chords and melody. It never changes clips people made themselves, and fits new parts around them. That's `generate()` in `studio.js`.
  - `effects.js` runs effects plug-ins, and `plugins/` has the ones that come with the app.
  - `help.js` is the Help page. To add an answer, edit the `HOW` or `PROBLEMS` list. `settings.js` is the Settings window.
  - `guide.js` is the tutorial and the project ideas. To add an idea, edit the `IDEAS` list.
  - `files.js` keeps projects in the browser and saves WAV files.
- `manifest.webmanifest`, `sw.js`, `install.js` and `app/` let phones and computers install it as an app that works offline. When you add a file the app needs, add it to the list in `sw.js` too.
- `kit.html` is the design for the kit, with instructions for building it. The kit is a mock-up, and no real one has been built yet.
  - `hardware/dsynth/dsynth.ino` is the code for the ESP32, and `board.js` receives its sound over USB.
  - `hardware/case/case.svg` is the laser-cutting file. `make_case.py` makes it, so change the wood thickness there.
  - `hardware/Dsynth-Build-Guide.pdf` is the printed guide. After editing `kit.html` or `go.html`, run `tools/make-kit-guide-pdf.sh` to rebuild both guides.
  - `img/` has the pictures.
- `go.html` is the design for Dsynth Go, a version with its own screen and battery. It hasn't been built yet either.
  - `hardware/dsynth_go/` has the ESP32-S3 code, and the files for running the circuit in [Wokwi](https://wokwi.com/projects/new/esp32). Set `TESTING` to `true` there. Wokwi can't simulate the microphone.
  - `hardware/case/make_go_case.py` makes `go-case.svg`, the laser-cutting file. It needs `make_case.py` beside it.
  - `img/go/` has the pictures. The wiring ones are Wokwi screenshots with labels added.
- `breeder.html` shows an instrument evolving to copy a sound, and exports DX7 patches. `breeder.js` runs it.

### Plug-ins

People can add two kinds of plug-in file:

- **Effects** (`.js`), from the Effects tab of a track. `plugins/echo.js` is a short example to copy. Dsynth tries a new effect in a sealed-off frame first, and it can't use the internet or read saved projects.
- **DX7 sounds** (`.syx`), from the DX7 sounds tab of the Add track window.

VST and AU plug-ins can't run in Dsynth, including in the Windows app.

### Windows app and home screen

- `apps/windows/` puts the whole app inside a Windows program, so it works offline. In that folder, run `npm install`, `node copy-site.js` and `npx electron-builder --win dir --x64 --publish never`, then make the installer with `makensis installer.nsi`. Do this again whenever `dsynth/` changes.
- On phones, the home page asks people to add Dsynth to their home screen. It's the live site, so there's nothing separate to build.
- **When you publish a change**, raise the number in `sw.js` and `VERSION` in `install.js` together. Copies of the app that are already open then ask to update.
- The Download window links to `Dsynth-Setup.exe` in the repository's latest GitHub release. The link stays hidden until `WINDOWS_READY` in `install.js` is `true`.

### Sound engine

The sound engine is C++, in `cpp/`:

- `kit.hpp` makes the drums, finds the best moment in a recording, plays any sound in tune, and turns any sound into a growling bass (`growl()`).
- `presets.hpp` has the ready-made instruments.
- `compose.hpp` writes drums, bass and melody that fit a genre and each other. To change a genre or add one, edit the `GENRES` list.
- `dx7.hpp` is the synth, `evolve.hpp` breeds its patches, and `analysis.hpp` compares sounds.
- `examples.hpp` has the example sounds.
- `main.cpp` is the patch breeder as a standalone program. The command to build it is at the top of the file.

The pages run the engine as `engine.wasm`. After changing the C++, rebuild it with `cpp/build.sh`, which needs [Emscripten](https://emscripten.org/docs/getting_started/downloads.html).

The pages need a web server, so to try them locally run `python3 -m http.server` and open http://localhost:8000/dsynth/

The logo's font is [Bungee](https://fonts.google.com/specimen/Bungee), under the SIL Open Font License.

The bass and melody are bred with the approach described for the [MIDImutant](https://thentrythis.org/projects/midimutant/) by Then Try This and Aphex Twin. The code here is separate from theirs.
