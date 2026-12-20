#!/usr/bin/env python3
"""Record the pfm demo on the front page: the real program, driven by real keys.

    make -C cli build
    pip install pyte
    python3 scripts/build_cli_video.py

Writes a light and a dark video with a still of each to public/videos/, and a GIF
of each for the README. The story fixes a broken app on a real Kubernetes cluster,
which this script makes with kind and deletes at the end. It has its own kubeconfig,
so it cannot reach any other cluster.

Needs Docker, kind, kubectl, ffmpeg and Chrome. Run it again when pfm's screens change.
"""
import codecs
import fcntl
import json
import os
import pty
import re
import select
import shutil
import struct
import subprocess
import sys
import tempfile
import termios
import time
from pathlib import Path

import pyte

sys.path.insert(0, str(Path(__file__).resolve().parent))
from chrome_path import find_chrome  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
PFM = ROOT / "cli/bin/pfm"
OUT = ROOT / "public/videos"
README = ROOT / ".github/readme"
COLS, ROWS = 100, 30
CELL_W, CELL_H, STRIP = 9, 20, 48  # the strip under the screen names the key
PAD = 16
WIDTH, HEIGHT = COLS * CELL_W + 2 * PAD, ROWS * CELL_H + PAD + STRIP
FPS = 30
KEYS = {"enter": "\r", "esc": "\x1b", "tab": "\t", "down": "\x1b[B", "right": "\x1b[C"}

# The story: key, what the strip shows as the key, what it says, seconds to hold.
# "type:" spells words out. "run" presses enter and waits for the command to end.
STORY = [
    (None, "", "A rollout is stuck. What now?", 2.4),
    ("4", "4", "Look through the problems", 1.6),
    ("/", "/", "Narrow them down", 0.6),
    ("type:image will not pull", "", "Say what you see", 1.2),
    ("enter", "enter", "Done typing", 0.5),
    ("enter", "enter", "Open the fix", 2.6),
    ("r", "r", "Run its first command", 1.4),
    ("type:{pod}", "", "Fill in the blanks", 0.5),
    ("enter", "enter", "Next", 0.4),
    ("type:shop", "", "Fill in the blanks", 0.5),
    ("enter", "enter", "Check the line", 1.6),
    ("run", "enter", "Run it: that image tag does not exist", 4.2),
    ("enter", "enter", "Back to the manual", 0.9),
    ("s", "s", "Search", 0.5),
    ("type:roll back a deployment", "", "Say what you need", 1.5),
    ("enter", "enter", "Done typing", 0.5),
    ("r", "r", "Run it", 1.8),
    ("type:web", "", "Fill in the blank", 0.5),
    ("enter", "enter", "Check the line", 1.0),
    ("type: && kubectl rollout status deployment/web", "", "Add to it", 1.0),
    ("enter", "enter", "Read the caution", 1.4),
    ("type:yes", "", "Say yes to go ahead", 0.7),
    ("run", "enter", "Run it: the app is back", 3.2),
    ("enter", "enter", "Back to pfm", 0.8),
    ("5", "5", "Find a tool and install it", 2.6),
    ("0", "0", "Start again", 1.8),
]

CLUSTER = "pfm-demo"
IMAGE = "nginx:1.29-alpine"


class Cluster:
    """A throwaway kind cluster with a shop whose last rollout is stuck."""

    def __init__(self, work):
        self.env = {**os.environ, "KUBECONFIG": str(work / "kubeconfig")}
        self.bin = work / "bin"  # the only extra programs the demo can run
        self.bin.mkdir()
        (self.bin / "kubectl").symlink_to(shutil.which("kubectl"))
        brew = self.bin / "brew"  # so the tools list offers Homebrew; the story never runs it
        brew.write_text("#!/bin/sh\nexit 1\n")
        brew.chmod(0o755)

    def __enter__(self):
        if CLUSTER in subprocess.run(["kind", "get", "clusters"], check=True, capture_output=True, text=True).stdout.split():
            sys.exit(f"build_cli_video: a kind cluster named {CLUSTER} exists already. Delete it first if you do not need it.")
        node = os.environ.get("PFM_DEMO_NODE")  # such as kindest/node:v1.34.11, to use an image you have
        try:
            self.run("kind", "create", "cluster", "--name", CLUSTER, "--wait", "120s", *(["--image", node] if node else []))
            saved = self.bin.parent / "image.tar"  # kind's own loader fails on an image with other platforms listed
            self.run("docker", "save", IMAGE, "-o", saved)
            with saved.open("rb") as tar:
                subprocess.run(["docker", "exec", "-i", f"{CLUSTER}-control-plane", "ctr", "-n", "k8s.io", "images", "import", "-"], stdin=tar, check=True, stdout=subprocess.DEVNULL)
            self.kubectl("create", "namespace", "shop")
            self.kubectl("config", "set-context", "--current", "--namespace=shop")
        except BaseException:
            self.__exit__()
            raise
        return self

    def __exit__(self, *_):
        subprocess.run(["kind", "delete", "cluster", "--name", CLUSTER], env=self.env, check=False)

    def run(self, *args):
        return subprocess.run(args, env=self.env, check=True, capture_output=True, text=True).stdout

    def kubectl(self, *args):
        return self.run("kubectl", *args)

    def break_it(self):
        """Start a healthy app, then roll out a tag that does not exist. Returns the stuck pod."""
        self.kubectl("delete", "deployment", "web", "--ignore-not-found", "--wait", "--cascade=foreground")
        self.kubectl("create", "deployment", "web", f"--image={IMAGE}", "--replicas=2")
        self.kubectl("rollout", "status", "deployment/web", "--timeout=90s")
        self.kubectl("set", "image", "deployment/web", "nginx=nginx:1.92-alpine")
        for _ in range(60):
            for line in self.kubectl("get", "pods", "--no-headers").splitlines():
                if "ImagePull" in line:
                    return line.split()[0]
            time.sleep(1)
        sys.exit("build_cli_video: the bad rollout never failed")


class Screen(pyte.Screen):
    """pyte, plus the few sequences Bubble Tea uses that pyte lacks."""

    last = " "

    def draw(self, data):
        super().draw(data)
        self.last = data[-1:] or self.last

    def rep(self, n=1, **_):
        super().draw(self.last * (n or 1))

    def _scroll(self, act, n):
        y, self.cursor.y = self.cursor.y, self.margins.top if self.margins else 0
        act(n or 1)
        self.cursor.y = y

    def su(self, n=1, **_):
        self._scroll(self.delete_lines, n)

    def sd(self, n=1, **_):
        self._scroll(self.insert_lines, n)

    def cbt(self, n=1, **_):
        self.cursor.x = max(0, ((self.cursor.x - 1) // 8 - (n or 1) + 1) * 8)

    def cht(self, n=1, **_):
        self.cursor.x = min(self.columns - 1, (self.cursor.x // 8 + (n or 1)) * 8)


pyte.Stream.csi = dict(pyte.Stream.csi, b="rep", S="su", T="sd", Z="cbt", I="cht")
pyte.Stream.events = frozenset([*pyte.Stream.events, "rep", "su", "sd", "cbt", "cht"])

ALT = re.compile(r"(\x1b\[\?1049[hl])")
PRIVATE = re.compile(r"\x1b\[[>=<?][0-9;]*[a-zA-Z]|\x1b\[[?0-9;]*\$p")


def record(theme, cluster):
    """Play the story and return (frame, seconds) pairs."""
    pod = cluster.break_it()
    home = tempfile.mkdtemp()
    pid, fd = pty.fork()
    if pid == 0:
        time.sleep(0.2)  # let the parent set the size
        os.chdir("/tmp")
        env = {"PATH": f"{cluster.bin}:/usr/bin:/bin", "KUBECONFIG": cluster.env["KUBECONFIG"], "TERM": "xterm-256color", "COLORTERM": "truecolor", "HOME": home, "PWD": "/tmp", "LANG": "en_US.UTF-8"}
        os.execve(PFM, ["pfm", "--theme", theme], env)
    fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack("HHHH", ROWS, COLS, 0, 0))
    screen = Screen(COLS, ROWS)
    stream = pyte.Stream(screen)
    decode = codecs.getincrementaldecoder("utf-8")("replace").decode

    def pump(seconds):
        end = time.time() + seconds
        while time.time() < end:
            if not select.select([fd], [], [], 0.02)[0]:
                continue
            for part in ALT.split(decode(os.read(fd, 65536))):
                if ALT.fullmatch(part):
                    screen.reset()  # into or out of the full-screen view
                else:
                    stream.feed(PRIVATE.sub("", part))

    def frame(key, text):
        cells = [[(c.data, c.fg, c.bg, c.bold, c.underscore) for c in (screen.buffer[y][x] for x in range(COLS))] for y in range(ROWS)]
        return {"cells": cells, "key": key, "text": text}

    frames = []
    pump(1.5)
    for key, cap, text, hold in STORY:
        if key is None:
            frames.append((frame(cap, text), hold))
        elif key.startswith("type:"):
            for ch in key[5:].replace("{pod}", pod):
                os.write(fd, ch.encode())
                pump(0.12)
                frames.append((frame(cap, text), 0.05))
            frames[-1] = (frames[-1][0], hold)
        elif key == "run":
            os.write(fd, b"\r")
            for _ in range(120):
                pump(0.5)
                if any("Press enter to go back" in line for line in screen.display):
                    break
            else:
                sys.exit(f"build_cli_video: a command did not end:\n" + "\n".join(screen.display))
            frames.append((frame(cap, text), hold))
        else:
            os.write(fd, KEYS.get(key, key).encode())
            pump(0.7)
            frames.append((frame(cap, text), hold))
    os.write(fd, b"\x03")
    pump(0.3)
    os.close(fd)
    os.waitpid(pid, 0)
    shutil.rmtree(home)
    return frames


PAGE = """<!doctype html><meta charset="utf-8"><style>body{margin:0}canvas{display:block}</style><body><script>
const D=%s,{cols,rows,w,h,strip,pad,light}=D,S=2;
const page=light?'#ffffff':'#101827',ink=light?'#14181d':'#d9d2c7',muted=light?'#4d4a46':'#b9b2a8',line=light?'#dcd5cc':'#42506a',key=light?'#e9e4dd':'#2a3750';
const col=(v,d)=>v==='default'?d:(v.length===6?'#'+v:v);
// Blocks and frames are drawn, not typed, so they join up as in a terminal.
const Q={'▘':1,'▝':2,'▀':3,'▖':4,'▌':5,'▞':6,'▛':7,'▗':8,'▚':9,'▐':10,'▜':11,'▄':12,'▙':13,'▟':14,'█':15};
const E='▁▂▃▄▅▆▇',L='▏▎▍▌▋▊▉'; // eighths, from the bottom and from the left
const B={'─':'lr','│':'ud','┌':'rd','┐':'ld','└':'ru','┘':'lu'};
for(const f of D.frames){
 const c=document.createElement('canvas');c.width=(cols*w+2*pad)*S;c.height=(rows*h+pad+strip)*S;c.style.width=cols*w+2*pad+'px';document.body.append(c);
 const g=c.getContext('2d');g.scale(S,S);g.fillStyle=page;g.fillRect(0,0,cols*w+2*pad,rows*h+pad+strip);g.translate(pad,pad);g.textBaseline='middle';
 f.cells.forEach((r,y)=>r.forEach((e,x)=>{const b=col(e[2],page);if(b!==page){g.fillStyle=b;g.fillRect(x*w,y*h,w,h);}}));
 f.cells.forEach((r,y)=>r.forEach((e,x)=>{const [t,fg,,bold,under]=e,X=x*w,Y=y*h;g.fillStyle=col(fg,ink);
  if(Q[t]){for(let i=0;i<4;i++)if(Q[t]>>i&1)g.fillRect(X+(i%%2)*w/2,Y+(i>>1)*h/2,w/2,h/2);return;}
  if(E.includes(t)&&t){const n=(E.indexOf(t)+1)/8*h;g.fillRect(X,Y+h-n,w,n);return;}
  if(L.includes(t)&&t){g.fillRect(X,Y,(L.indexOf(t)+1)/8*w,h);return;}
  if(B[t]){for(const d of B[t]){if(d==='l')g.fillRect(X,Y+h/2-.5,w/2+.5,1);if(d==='r')g.fillRect(X+w/2-.5,Y+h/2-.5,w/2+.5,1);if(d==='u')g.fillRect(X+w/2-.5,Y,1,h/2+.5);if(d==='d')g.fillRect(X+w/2-.5,Y+h/2-.5,1,h/2+.5);}return;}
  if(t.trim()){g.font=(bold?'bold ':'')+'15px Menlo, monospace';g.fillText(t,X,Y+h/2+1);}
  if(under)g.fillRect(X,Y+h-3,w,1);}));
 const top=rows*h;g.fillStyle=line;g.fillRect(-pad,top+6,cols*w+2*pad,1);
 g.font='bold 16px Menlo, monospace';const kw=f.key?g.measureText(f.key).width+20:0;
 g.font='16px Menlo, monospace';const tw=g.measureText(f.text).width;let X=(cols*w-kw-tw-(kw?12:0))/2,Y=top+3+strip/2;
 if(kw){g.fillStyle=key;g.beginPath();g.roundRect(X,Y-14,kw,28,6);g.fill();g.fillStyle=ink;g.font='bold 16px Menlo, monospace';g.fillText(f.key,X+10,Y+1);X+=kw+12;}
 g.font='16px Menlo, monospace';g.fillStyle=muted;g.fillText(f.text,X,Y+1);
}
</script>"""


def draw(frames, theme, work):
    """Draw each frame with Chrome and return the picture files."""
    files = []
    for start in range(0, len(frames), 8):  # eight to a page keeps it within Chrome's limit
        some = [f for f, _ in frames[start:start + 8]]
        data = {"cols": COLS, "rows": ROWS, "w": CELL_W, "h": CELL_H, "strip": STRIP, "pad": PAD, "light": theme == "light", "frames": some}
        html, sheet = work / "page.html", work / "sheet.png"
        html.write_text(PAGE % json.dumps(data), encoding="utf-8")
        # A new Chrome profile sometimes captures the page before it draws, which
        # gives an empty sheet. An empty sheet is a few kilobytes; a drawn one is not.
        for _ in range(4):
            subprocess.run([find_chrome(), "--headless=new", "--hide-scrollbars", f"--user-data-dir={work / 'chrome'}", "--force-device-scale-factor=2",
                            f"--window-size={WIDTH},{HEIGHT * len(some)}", f"--screenshot={sheet}", html.as_uri()], check=True, capture_output=True, timeout=120)
            if sheet.stat().st_size > 12_000 * len(some):
                break
        else:
            sys.exit(f"build_cli_video: Chrome drew an empty sheet for {theme} frames {start} to {start + len(some) - 1}")
        for i in range(len(some)):
            file = work / f"{start + i:04}.png"
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", sheet, "-vf", f"crop={WIDTH * 2}:{HEIGHT * 2}:0:{i * HEIGHT * 2}", file], check=True)
            files.append(file)
    return files


def main():
    if not PFM.exists():
        sys.exit("build_cli_video: run `make -C cli build` first")
    OUT.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp, Cluster(Path(tmp)) as cluster:
        recorded = {theme: record(theme, cluster) for theme in ("light", "dark")}
    for theme, frames in recorded.items():
        with tempfile.TemporaryDirectory() as tmp:
            work = Path(tmp)
            files = draw(frames, theme, work)
            listing = "".join(f"file '{f}'\nduration {hold}\n" for f, (_, hold) in zip(files, frames)) + f"file '{files[-1]}'\n"
            (work / "list.txt").write_text(listing, encoding="utf-8")
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", work / "list.txt", "-vf", f"fps={FPS},scale=1440:-2:out_color_matrix=bt709:out_range=tv,format=yuv420p",
                            "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv",  # or browsers shift the red
                            "-c:v", "libx264", "-preset", "veryslow", "-crf", "24", "-movflags", "+faststart", "-an", OUT / f"pfm-{theme}.mp4"], check=True)
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", files[0], "-vf", "scale=1440:-2", OUT / f"pfm-{theme}.png"], check=True)
            # GitHub does not play videos in a README, so it gets a GIF.
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", work / "list.txt", "-fps_mode", "vfr", "-filter_complex",
                            "scale=1240:-2,split[a][b];[a]palettegen=max_colors=96:stats_mode=full[p];[b][p]paletteuse=dither=none:diff_mode=rectangle", README / f"pfm-{theme}.gif"], check=True)
            print(f"{theme}: {sum(h for _, h in frames):.0f} seconds, {len(frames)} frames")


if __name__ == "__main__":
    main()
