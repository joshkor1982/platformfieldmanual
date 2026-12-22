#!/usr/bin/env python3
"""Render the site edition of a cover in the brand lockup's language:
the platform mark with its stars, a heavy title, the red rule, gray mono details.
theme="dark" draws it on navy with cream lettering; theme="light" draws the
same cover on warm white with near-black lettering. Writes a 570x900 PNG at 2x."""
import subprocess, sys, tempfile
from html import escape as html_escape
from pathlib import Path

SITE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent))
from chrome_path import find_chrome  # noqa: E402
CHROME = find_chrome()
# The same cover stock and lettering as the rotating book on the front page.
PALETTES = {
    "dark":  dict(bg="#22304a", ink="#e6dfd3", soft="#c4bcaf", line="#4a5a75", red="#ec5a48", mark="pfm-logo-new.png"),
    "light": dict(bg="#f5f1eb", ink="#0a1017", soft="#4d4a46", line="#d3cabe", red="#b8453f", mark="pfm-logo-ink.png"),
}

def star(x, y, r):
    """The four-point star from the start page, centered at x, y."""
    return (f'<path transform="translate({x} {y})" '
            f'd="M0,-{r} Q0,0 {r},0 Q0,0 0,{r} Q0,0 -{r},0 Q0,0 0,-{r} Z"/>')

# A small cluster for the top left corner: one large star and two small ones.
STARS = star(11, 11, 10) + star(31, 6, 4.5) + star(43, 15, 3)
# The stars that sit around the platform mark, the same arrangement the site
# draws around its logo at the top of each page. Drawn on a 442 by 113 field:
# the mark's own shape, widened by a sixth on each side to hold the stars.
MARK_STARS = (star(24, 34, 15) + star(50, 4, 7) + star(8, 92, 6)
              + star(418, 24, 13) + star(386, 2, 6) + star(434, 82, 6))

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
body {{ width:570px; height:900px; background:{P['bg']}; color:{P['ink']}; font-family:Saira,sans-serif; position:relative; overflow:hidden; }}
.top {{ display:flex; justify-content:space-between; align-items:baseline; margin:40px 40px 0; padding:0 0 12px; border-bottom:2px solid {P['red']}; }}
.top .stars {{ width:60px; height:22px; fill:{P['red']}; align-self:center; }}
.top span {{ font-family:'IBM Plex Mono'; font-weight:500; font-size:10px; letter-spacing:.14em; color:{P['soft']}; }}
.mark {{ position:relative; margin:135px auto 0; width:330px; }}
.mark img {{ display:block; width:100%; }}
.mark svg {{ position:absolute; left:-17%; top:0; width:134%; height:100%; overflow:visible; fill:{P['red']}; }}
.block {{ position:absolute; left:40px; right:40px; bottom:152px; }}
.title {{ font-family:Saira; font-weight:800; font-size:{big}px; line-height:1.06; color:{P['ink']}; letter-spacing:.01em; }}
.rule {{ margin:18px 0 0; height:4px; width:150px; background:{P['red']}; }}
.sub {{ margin:18px 0 0; font-family:'IBM Plex Mono'; font-weight:500; font-size:15px; letter-spacing:.08em; color:{P['ink']}; text-transform:uppercase; }}
.dek {{ margin:16px 0 0; font-size:14.5px; line-height:1.5; color:{P['soft']}; max-width:470px; }}
.foot {{ position:absolute; left:40px; right:40px; bottom:72px; border-top:1px solid {P['line']}; padding-top:13px;
  display:flex; justify-content:space-between; align-items:flex-end; }}
.foot b {{ display:block; font-size:14.5px; color:{P['ink']}; }}
.foot small {{ font-family:'IBM Plex Mono'; font-size:9.5px; letter-spacing:.12em; color:{P['soft']}; }}
</style></head><body>
<div class="top"><svg class="stars" viewBox="0 0 60 22" aria-hidden="true">{STARS}</svg><span>{edition}</span></div>
<div class="mark"><svg viewBox="0 0 442 113" aria-hidden="true">{MARK_STARS}</svg><img src="{mark}" alt="" /></div>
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
