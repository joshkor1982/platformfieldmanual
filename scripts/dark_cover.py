#!/usr/bin/env python3
"""Render the site edition of a cover in the brand lockup's language:
the platform mark, a heavy white title, the red rule, gray mono details,
on the logo's own dark slate. Writes a 570x900 PNG at 2x."""
import subprocess, sys, tempfile
from pathlib import Path

SITE = Path(__file__).resolve().parent.parent
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
RED = "#b8453f"
BG = "#0e1116"

def render(out, title, subtitle, dek, foot_right, edition):
    fonts = (SITE / "public/fonts").as_uri()
    mark = (SITE / "public/pfm-mark-new.png").as_uri()
    big = 62 if len(title) <= 14 else (46 if len(title) <= 22 else 36)
    html = f"""<!doctype html><html><head><meta charset="utf-8"><style>
@font-face {{ font-family:'Saira'; src:url('{fonts}/Saira-Variable.ttf'); font-weight:100 900; }}
@font-face {{ font-family:'IBM Plex Mono'; src:url('{fonts}/IBMPlexMono-Medium.ttf'); font-weight:500; }}
* {{ margin:0; box-sizing:border-box; }}
body {{ width:570px; height:900px; background:{BG}; color:#e6ebf0; font-family:Saira,sans-serif; position:relative; overflow:hidden; }}
.top {{ display:flex; justify-content:space-between; align-items:baseline; margin:40px 40px 0; padding:0 0 12px; border-bottom:2px solid {RED}; }}
.top b {{ font-family:'IBM Plex Mono'; font-weight:500; font-size:11.5px; letter-spacing:.14em; color:#aab6c2; }}
.top span {{ font-family:'IBM Plex Mono'; font-weight:500; font-size:10px; letter-spacing:.14em; color:#67737f; }}
.mark {{ display:block; margin:150px auto 0; width:300px; }}
.block {{ position:absolute; left:40px; right:40px; top:560px; }}
.title {{ font-family:Saira; font-weight:800; font-size:{big}px; line-height:1.06; color:#f4f6f8; letter-spacing:.01em; }}
.rule {{ margin:18px 0 0; height:4px; width:150px; background:{RED}; }}
.sub {{ margin:18px 0 0; font-family:'IBM Plex Mono'; font-weight:500; font-size:15px; letter-spacing:.08em; color:#aab6c2; text-transform:uppercase; }}
.dek {{ margin:16px 0 0; font-size:14.5px; line-height:1.5; color:#8d99a6; max-width:470px; }}
.foot {{ position:absolute; left:40px; right:40px; bottom:36px; border-top:1px solid #39434e; padding-top:13px;
  display:flex; justify-content:space-between; align-items:flex-end; }}
.foot b {{ display:block; font-size:14.5px; color:#e6ebf0; }}
.foot small {{ font-family:'IBM Plex Mono'; font-size:9.5px; letter-spacing:.12em; color:#67737f; }}
</style></head><body>
<div class="top"><b>PLATFORM FIELD MANUAL</b><span>{edition}</span></div>
<img class="mark" src="{mark}" alt="" />
<div class="block">
  <h1 class="title">{title}</h1>
  <div class="rule"></div>
  <p class="sub">&gt; {subtitle}_</p>
  <p class="dek">{dek}</p>
</div>
<div class="foot"><div><b>Joshua Millett</b><small>FIELD SERIES</small></div><small>{foot_right}</small></div>
</body></html>"""
    with tempfile.NamedTemporaryFile("w", suffix=".html", delete=False) as f:
        f.write(html); tmp = f.name
    subprocess.run([CHROME, "--headless", "--disable-gpu", "--force-device-scale-factor=2",
                    "--window-size=570,900", f"--screenshot={out}", Path(tmp).as_uri()],
                   check=True, capture_output=True)

if __name__ == "__main__":
    render(*sys.argv[1:4], sys.argv[4] if len(sys.argv) > 4 else "",
           "PLATFORMFIELDMANUAL.COM", "FIELD EDITION")
