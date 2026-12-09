#!/usr/bin/env python3
"""Replace page one of every site PDF with its dark brand cover, so the
downloaded book matches the site. Idempotent: run after covers change."""
import subprocess, tempfile
from pathlib import Path
from pypdf import PdfReader, PdfWriter

SITE = Path(__file__).resolve().parent.parent
PDF_DIR = SITE / "public/field-manuals"
COVERS = PDF_DIR / "covers-dark"

def swap(pdf_path: Path, cover_png: Path):
    reader = PdfReader(pdf_path)
    mb = reader.pages[0].mediabox
    w, h = float(mb.width), float(mb.height)
    with tempfile.TemporaryDirectory() as td:
        cover_pdf = Path(td) / "cover.pdf"
        subprocess.run(["sips", "-s", "format", "pdf", str(cover_png), "--out", str(cover_pdf)],
                       check=True, capture_output=True)
        cr = PdfReader(cover_pdf)
        writer = PdfWriter()
        # pypdf 7 only scales pages already attached to a writer
        writer.add_page(cr.pages[0])
        writer.pages[0].scale_to(w, h)
        for p in reader.pages[1:]:
            writer.add_page(p)
        out = Path(td) / "out.pdf"
        with open(out, "wb") as f:
            writer.write(f)
        out.replace(pdf_path)

def main():
    done = skipped = 0
    for pdf in sorted(PDF_DIR.glob("*.pdf")):
        cover = COVERS / (pdf.stem + ".png")
        if not cover.exists():
            print("no cover for", pdf.name); skipped += 1; continue
        swap(pdf, cover); done += 1
    print(f"swapped {done} covers, skipped {skipped}")

if __name__ == "__main__":
    main()
