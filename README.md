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

To add a project, add its section, then add it to the carousel, the Projects menu, the footer and the carousel dashes.

Changes go live about a minute after they're pushed to `main`.
