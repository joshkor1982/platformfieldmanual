# 1. One Calm, Offline Screen for Finding and Running Commands

Date: 2026-12-17

## Status

Proposed

## Context

The Platform Field Manual is a library of manuals and commands on a website. Its readers work in a terminal, often on a slow or closed network, and often in the middle of a problem. `pfm` puts the library where they already are.

The first version opened on a table of every manual. People who knew k9s, the terminal program for Kubernetes, felt at home. Others did not know what to do first, or that they could run a command from inside a manual. The code had begun to drift as well: the same key did different things on different screens, and the parts that draw the frame held special cases for single screens.

`pfm` can also run commands on the reader's own machine, so a confusing screen is a safety problem and not only a matter of taste.

## Decision

`pfm` is one file that holds the whole library and opens on a start screen. Every screen shares one frame, one set of keys and the website's look. A command runs only after the reader has seen it complete and pressed `enter`.

These are the requirements. A change that breaks one needs a new ADR.

### What the Reader Sees

1. **The first screen says what to do.** It shows the logo, a few choices with an emoji and a key each, and the four steps: find, read, copy, run. It holds no welcome text.
2. **One frame everywhere.** Keys are at the top, content is in the middle, and the path back is at the bottom left with one line of advice at the bottom right.
3. **Only keys that work here are shown.** All of a screen's keys fit in a window 80 columns wide. The rest are in help.
4. **A key means one thing.** If `c` copies on one screen, it copies on every screen that has commands. Three keys follow the screen: `enter` goes forward, `/` looks inside what is open, and `esc` goes back.
5. **It looks like the website.** Colors come from `src/styles/pro.css`, and the logo is the site's, in full and half blocks. An emoji stands for each shelf's icon. Red marks what is selected or needs care. Text has a contrast of at least 4.5 to 1 in both themes.
6. **It fits the window.** Every screen fills any size exactly. Extras go first as the window shrinks, and the choices go last.
7. **It is immediate.** Each key shows its result within 150 milliseconds, including a search of the whole library.

### What the Reader Can Trust

8. **It never uses the network.** The program contains no code that can open a connection, and it never opens a browser. Commands the reader runs, such as installing a tool, may use the network; `pfm` does not.
9. **Nothing runs by surprise.** The reader fills in the blanks, sees the finished line and its directory, and presses `enter`. A command with a caution also needs a typed `yes`. Installing a tool follows the same steps. Uppercase `R` opens an empty command for review and always requires a typed `yes`.

   On macOS and Linux, `F2` explicitly opens a separate interactive shell. Only focused shell input reaches its PTY. Enter executes directly there. The manual never forwards search strings or selected commands into the shell. Multiline pastes are refused and child terminal controls are filtered.

10. **Nothing to install with it.** It is one static file for Mac, Linux and Windows.
11. **Scripts and agents get the same answers.** Whatever can be found on screen can be printed, as text or JSON.

### How the Code Stays Simple

12. **A screen is one type in one file.** `start.go`, `table.go`, `reader.go` and `runner.go` each implement the `screen` interface in `app.go`. A new list is a new function in `tables.go`, not a new screen.
13. **The frame never asks which screen it is drawing.** `chrome.go` uses only what the interface returns. If it needs to know something new, the interface gains a method.
14. **Content is data.** Manuals, commands, problems and tools are packed from the website's files by a script, so nobody edits a second copy. The logo is five lines of text in `internal/theme/logo.go`.

## How Each Requirement Is Checked

| Requirement | Check |
| --- | --- |
| 1, 6 | `TestStartScreen`, `TestStartNamesKeepTheirGap`, `TestEveryScreenFillsTheTerminal` |
| 3, 4 | `TestKeysMeanTheSameEverywhere`, `TestShellFocusIsVisible` |
| 5 | `TestContrast`, `TestCursorWithoutColor`, `TestEmoji` |
| 7 | `TestTypingIsFast` |
| 8 | `TestNoNetworkCode` |
| 9 | `TestBlanksMustBeFilledBeforeRunning`, `TestCautionNeedsYes`, `TestInstallAsksFirst`, `TestWarningsTravelWithCommands`, `TestDirectoryIsPlain` |
| 2, 10 to 14 | Review |

`make test` runs them all, and the release workflow runs `make check` before it builds the downloads.

## Alternatives Considered

- **Open on the table of manuals, as k9s opens on pods.** Rejected: a k9s user already knows what a pod is, while a first-time reader here does not know what the program can do. The tables keep the k9s manner and are one key away.
- **Show the welcome screen only once.** Rejected: people come back after months and share machines. The start screen is also where `esc` leads, so it has to be a real screen. `pfm kubernetes` and `pfm <words>` skip it.
- **Large icons drawn in block or Braille characters.** Tried and rejected: they crowded the screen, and at that size they looked crude. Emoji take two characters. Each terminal draws them in its own style, so only emoji with a fixed width are used.
- **A logo with curves smoothed by partial blocks and shades.** Tried and rejected: up close it looked blurred, and it needed a script to draw. Crisp blocks suit a terminal.
- **Fetch manuals as they are needed.** Rejected: it fails on the networks this library is written for.

## Consequences

- A newcomer can find and run a command without reading help first.
- Someone who uses `pfm` every day sees one extra screen, but every key works from it.
- Manuals are as old as the download. The edition is on the start screen, and updating means downloading again.
- The program grows with the library. It is about 8 MB now.
- A new shelf needs an emoji. A test fails if a shelf has none.

## Revisit When

- The file passes 50 MB, or a key takes longer than 150 milliseconds.
- A screen needs more keys than fit at 80 columns.
- Readers ask for something that needs the network, such as updating in place.
