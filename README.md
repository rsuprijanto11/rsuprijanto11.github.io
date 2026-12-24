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
  - `dx7.js` is the patch format and built-in synth, `analysis.js` compares sounds, and `evolve.js` does the breeding.
  - `players.js` plays patches on the built-in synth or a real one, and `app.js` runs the page.
  - It needs a web server, so to try it locally run `python3 -m http.server` and open http://localhost:8000/patch-breeder/

To add a project, add its section, then add it to the carousel, the Projects menu, the footer and the carousel dashes.

Changes go live about a minute after they're pushed to `main`.
