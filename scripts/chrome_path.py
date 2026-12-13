"""Pick the headless browser used for screenshots and PDF printing.

Order: $CHROME_BIN, then a standalone chrome-headless-shell (Playwright's cache
or PATH), then a Chromium on PATH, then the desktop Google Chrome app.

The desktop app is the last resort on purpose. On macOS, Chrome copies itself
to a temporary "code sign clone" at every launch; several headless launches at
once race on that copy and die with "Library missing", which macOS reports as
a Chrome crash. chrome-headless-shell has no updater and no clone step.
"""
import glob
import os
import shutil

DESKTOP_CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"


def find_chrome() -> str:
    if os.environ.get("CHROME_BIN"):
        return os.environ["CHROME_BIN"]
    cache = os.path.expanduser("~/Library/Caches/ms-playwright")
    shells = sorted(glob.glob(f"{cache}/chromium_headless_shell-*/chrome-headless-shell-*/chrome-headless-shell"))
    shells += sorted(glob.glob(os.path.expanduser("~/.cache/ms-playwright/chromium_headless_shell-*/chrome-headless-shell-*/chrome-headless-shell")))
    if shells:
        return shells[-1]
    for name in ("chrome-headless-shell", "google-chrome", "google-chrome-stable", "chromium-browser", "chromium"):
        found = shutil.which(name)
        if found:
            return found
    return DESKTOP_CHROME
