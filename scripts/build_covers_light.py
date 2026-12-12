#!/usr/bin/env python3
"""Render the light PFM covers into public/field-manuals/covers-light/.

The PFM cover design lives in dark_cover.py; this renders its light theme for
every manual. Run after adding or renaming a manual:

    python3 scripts/build_covers_light.py --all
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from dark_covers_all import render_all

if __name__ == "__main__":
    render_all(themes=("light",))
