# Ryan Suprijanto: Engineering Portfolio

Personal engineering portfolio, hosted on GitHub Pages. Plain HTML + CSS, with no build step.

**Live site:** https://rsuprijanto11.github.io

## Structure

```
index.html            Home: intro, selected work, contact
about.html            Experience, education, skills
projects/project-N.html   One page per project (copy project-1.html to add more)
assets/style.css      All styling (change colors at the top of the file)
assets/img/           Put your photos and project images here
assets/resume.pdf     Add your résumé here (the Home page links to it)
```

## Editing

Anything in `[square brackets]` is placeholder text to replace.

- **Add an image:** drop it in `assets/img/`, then replace a placeholder `<div class="ph">…</div>`
  or `<div class="thumb">…</div>` with `<img src="assets/img/your-file.jpg" alt="description">`
  (use `../assets/img/...` inside the `projects/` folder).
- **Add a project:** copy `projects/project-1.html` to `projects/project-4.html`, and copy one
  `<a class="card">` block in `index.html` pointing to it.
- **Preview locally:** open `index.html` in your browser.

You can also edit any file directly on github.com (click the file, then the pencil icon).
Changes go live about a minute after you commit.
