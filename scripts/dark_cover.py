#!/usr/bin/env python3
"""Render the site edition of a cover in the brand lockup's language:
the platform mark, a heavy title, the red rule, gray mono details.
theme="dark" draws it on the logo's own dark slate; theme="light" draws the
same cover on light paper with the ink lockup. Writes a 570x900 PNG at 2x."""
import subprocess, sys, tempfile
from html import escape as html_escape
from pathlib import Path

SITE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent))
from chrome_path import find_chrome  # noqa: E402
CHROME = find_chrome()
RED = "#b8453f"
PALETTES = {
    "dark":  dict(bg="#0e1116", body="#e6ebf0", top_b="#aab6c2", top_s="#67737f", mark="pfm-logo-new.png",
                  title="#f4f6f8", sub="#aab6c2", dek="#8d99a6", foot_line="#39434e", foot_b="#e6ebf0", foot_s="#67737f"),
    "light": dict(bg="#f6f8fa", body="#18242c", top_b="#51606e", top_s="#8a96a2", mark="pfm-logo-ink.png",
                  title="#18242c", sub="#51606e", dek="#5b6773", foot_line="#d4dde6", foot_b="#18242c", foot_s="#8a96a2"),
}

def render(out, title, subtitle, dek, foot_right, edition, theme="dark"):
    P = PALETTES[theme]
    title, dek = html_escape(title), html_escape(dek)
    fonts = (SITE / "public/fonts").as_uri()
    mark = (SITE / "public" / P["mark"]).as_uri()
    big = 62 if len(title) <= 14 else (46 if len(title) <= 22 else 36)
    html = f"""<!doctype html><html><head><meta charset="utf-8"><style>
@font-face {{ font-family:'Saira'; src:url('{fonts}/Saira-Variable.ttf'); font-weight:100 900; }}
@font-face {{ font-family:'IBM Plex Mono'; src:url('{fonts}/IBMPlexMono-Medium.ttf'); font-weight:500; }}
* {{ margin:0; box-sizing:border-box; }}
body {{ width:570px; height:900px; background:{P['bg']}; color:{P['body']}; font-family:Saira,sans-serif; position:relative; overflow:hidden; }}
.top {{ display:flex; justify-content:space-between; align-items:baseline; margin:40px 40px 0; padding:0 0 12px; border-bottom:2px solid {RED}; }}
.top b {{ font-family:'IBM Plex Mono'; font-weight:500; font-size:11.5px; letter-spacing:.14em; color:{P['top_b']}; }}
.top span {{ font-family:'IBM Plex Mono'; font-weight:500; font-size:10px; letter-spacing:.14em; color:{P['top_s']}; }}
.mark {{ display:block; margin:135px auto 0; width:330px; }}
.block {{ position:absolute; left:40px; right:40px; bottom:152px; }}
.title {{ font-family:Saira; font-weight:800; font-size:{big}px; line-height:1.06; color:{P['title']}; letter-spacing:.01em; }}
.rule {{ margin:18px 0 0; height:4px; width:150px; background:{RED}; }}
.sub {{ margin:18px 0 0; font-family:'IBM Plex Mono'; font-weight:500; font-size:15px; letter-spacing:.08em; color:{P['sub']}; text-transform:uppercase; }}
.dek {{ margin:16px 0 0; font-size:14.5px; line-height:1.5; color:{P['dek']}; max-width:470px; }}
.foot {{ position:absolute; left:40px; right:40px; bottom:72px; border-top:1px solid {P['foot_line']}; padding-top:13px;
  display:flex; justify-content:space-between; align-items:flex-end; }}
.foot b {{ display:block; font-size:14.5px; color:{P['foot_b']}; }}
.foot small {{ font-family:'IBM Plex Mono'; font-size:9.5px; letter-spacing:.12em; color:{P['foot_s']}; }}
</style></head><body>
<div class="top"><b>&nbsp;</b><span>{edition}</span></div>
<img class="mark" src="{mark}" alt="" />
<div class="block">
  <h1 class="title">{title}</h1>
  <div class="rule"></div>
  <p class="sub">&gt; {subtitle}_</p>
  <p class="dek">{dek}</p>
</div>
<div class="foot"><div><small>FIELD SERIES</small></div><small>{foot_right}</small></div>
</body></html>"""
    with tempfile.NamedTemporaryFile("w", suffix=".html", delete=False) as f:
        f.write(html); tmp = f.name
    subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=2",
                    "--window-size=570,900", f"--screenshot={out}", Path(tmp).as_uri()],
                   check=True, capture_output=True)

if __name__ == "__main__":
    render(*sys.argv[1:4], sys.argv[4] if len(sys.argv) > 4 else "",
           "PLATFORMFIELDMANUAL.COM", "FIELD EDITION")
