# Platform Field Manual

Source for [platformfieldmanual.com](https://platformfieldmanual.com) — condensed, field-ready
engineering knowledge for forward-deployed work in DDIL environments. Built with
[Astro](https://astro.build) + [Starlight](https://starlight.astro.build).

**Status: local-only.** Not published yet. The `public/CNAME` file and any deploy config are
dormant until publishing is decided.

## Content model

The public manual is the **condensed, polished distillation** of a larger private set of
working notes (the `memory` knowledge base). Five co-equal sections:

- Platform Engineering
- Systems Engineering
- Data Engineering
- Software Engineering
- Tactical Data Links

Editorial voice: written for a **forward-deployed engineer in a DDIL environment** — dense,
scannable, offline-first, failure-mode forward. Pages are marked for maturity
(🟢 solid · 🟡 in progress · 🔴 outline).

## Develop

```bash
npm install        # once
npm run dev        # local dev server at http://localhost:4321
npm run build      # production build to ./dist
npm run preview    # serve the built site locally
```

## Structure

```
src/content/docs/
  index.mdx                 landing (splash)
  about.md                  résumé / CV
  manual/
    index.md                the manual overview
    platform-engineering/
    systems-engineering/
    data-engineering/
    software-engineering/
    tactical-data-links/
astro.config.mjs            site + sidebar config
public/                     static assets (favicon, CNAME)
```

New pages dropped into a section's directory appear in the sidebar automatically
(`autogenerate`). Give each page frontmatter `title` + `description`; use `sidebar.order` to
rank and `sidebar.badge` for the maturity marker.

## Publishing (when ready)

Not configured yet, by choice. When the decision is made: a GitHub Actions workflow using
`withastro/action` → `actions/deploy-pages`, with the `CNAME` pointing DNS at GitHub Pages.
