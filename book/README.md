# The Book — *Platform Field Manual* (the narrative)

This is the **book**, not the reference site. The site (`../src/`) is the manual you look things
up in. This is the story of building a sovereign edge platform — first person, war stories,
the decisions and the 3am fixes. It's meant to be *read*.

## How it's produced
- **Canonical source:** markdown chapters in this folder (`NN-slug.md`), git-versioned.
- **Read-anywhere copy:** pushed to a Google Doc ("Platform Field Manual — Book") after each pass.
- **Typeset artifact (optional, later):** `pandoc *.md --metadata-file metadata.yaml -o platform-field-manual.pdf --pdf-engine=typst` (also `.epub`, `.html`). Needs `brew install pandoc typst`.

## How it writes itself
Run **`/book-scribe`** after a work session. It harvests recent git activity across the
projects + the vault's `work/field-lessons.md` and `work/` portfolio, figures out which chapter
the work belongs to, and drafts or extends it in the book's voice — then you review the prose.

## The arc (narrative journey)
1. **The Empty Fridge** — why the edge is the empty fridge; improvisation for the warfighter. ✍️ drafted
2. **Drawing the Map** — the sovereign-edge problem; three planes; what we set out to build.
3. **The Night the Mesh "Crashed"** — it was multicast. The transport-vs-app lesson.
4. **Mirrors and Pantries** — air-gap: no internet, so you mirror the world; digest-pin discipline.
5. **Making Hardware Obey** — zero-touch: Redfish, PXE, the virtual-media betrayal; encrypted Pis.
6. **Making a Server Disappear** — the silent control plane; offline-CA enrollment.
7. **Hours, Not Months** — the moon-pod; letting partners keep their own data.
8. **The Picture on the Glass** — radar → ASTERIX CAT-62 → the common operating picture.
9. **Don't Become the Loop** — skills, automation, exporting yourself; the second brain.
10. **What the Edge Taught Me** — reflections; the pivot; what I'd tell the next person.

Chapters get written as the work happens. The book grows with the platform.
