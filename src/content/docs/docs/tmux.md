---
title: "tmux Field Manual"
description: "Keep a remote shell alive through a dropped link: tmux sessions, windows, panes, copy mode, configuration and scripting, with the failures you hit most."
sidebar:
  label: "tmux"
  order: 102
---

Download the [tmux PDF](/field-manuals/tmux.pdf) for offline use, the [EPUB](/field-manuals/epub/tmux.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#tmux-field-manual).

## About This Manual

This manual covers tmux, the terminal multiplexer: sessions, windows and panes, copy mode and the clipboard, keeping work alive over an unreliable SSH link, sharing a session, configuration, and driving tmux from a script. It is for an engineer who works on remote machines over SSH and has lost a long job to a dropped connection at least once. You need a shell ([the Shell and Coreutils manual](/docs/shell_coreutils/)) and SSH access to a host ([the SSH manual](/docs/ssh/)).

It was written against **tmux 3.8a**, released 2026-12-09 as a bug-fix release of tmux 3.8 (2026-09-09). Distribution packages often lag by several releases, so behavior that changed in 3.x is flagged inline with the version that changed it. Every command, key binding and default was checked against the tmux 3.8a manual page, source and change log on 2026-12-09.

## What tmux Is

When you SSH into a server and start a long job, that job is a child of your login shell. If the connection drops, the SSH server closes the shell and the job usually dies with it. tmux breaks that link: it runs a **server** process on the machine that owns your shells, and your terminal connects to it as a **client**. The client can disappear, and the shells keep running under the server until you reconnect.

The server holds four kinds of object, nested like this:

- A **session** is a named set of work, such as `deploy`. You attach to and detach from sessions.
- A **window** is a full-screen tab inside a session, listed in the status line at the bottom of the screen.
- A **pane** is a rectangular split of a window. Each pane runs its own shell.
- A **client** is a terminal attached to a session. Several clients can attach to one session at once.

A concrete example: you SSH to a build host, run `tmux new -s build`, start a 40-minute build in the first window, and open a second window to watch logs. Your laptop sleeps and the SSH connection drops. You SSH in again, run `tmux attach -t build`, and both windows are where you left them, the build still running.

You control tmux with a **prefix key** followed by a command key. The default prefix is `Ctrl-b`, written `C-b` in this manual and in the tmux manual page. `C-b d` means: press `Ctrl-b`, release it, then press `d`.

## Install and Start

tmux is in every major package manager under the same name. Install it on Debian or Ubuntu:

```console
$ sudo apt install tmux
```

Install it on Fedora, RHEL or a derivative:

```console
$ sudo dnf install tmux
```

Install it on macOS with Homebrew:

```console
$ brew install tmux
```

Check which version you have, since several defaults in this manual changed between 3.4 and 3.8:

```console
$ tmux -V
```

tmux reads its configuration at server start from the first file it finds among `~/.tmux.conf`, `$XDG_CONFIG_HOME/tmux/tmux.conf` and `~/.config/tmux/tmux.conf`. The `~/.config` locations work in tmux 3.1 and later. [Configuration Essentials](#configuration-essentials) covers what to put there.

## Sessions

A session is the unit you detach from and come back to, so name every session after the work in it.

Start a new named session:

```console
$ tmux new -s deploy
```

Detach from inside the session without stopping anything in it: `C-b d`.

List running sessions, from inside or outside tmux:

```console
$ tmux ls
```

Attach to a session by name:

```console
$ tmux attach -t deploy
```

Attach to the most recently used session without naming it:

```console
$ tmux attach
```

Attach to a session if it exists, or create it if it does not. This is the one command to remember after a dropped connection:

```console
$ tmux new -A -s deploy
```

Rename the current session: `C-b $`.

Switch to another session without detaching: `C-b s`, then pick from the tree. In tmux 3.8 and later, `C-b BTab` (Shift-Tab) opens a faster session switcher.

Kill one session and every process running in it:

```console
$ tmux kill-session -t deploy
```

Stop the server, which kills every session and every process inside them:

```console
$ tmux kill-server
```

## Windows

A window is a full-screen tab inside a session. Use one window per task (an editor, a log tail, a shell on the database host) so you can switch between them with one key.

Create a new window: `C-b c`.

Move to the next or previous window: `C-b n` or `C-b p`.

Jump to a window by number: `C-b 0` through `C-b 9`.

Rename the current window: `C-b ,`.

Pick a window from a list: `C-b w`. In tmux 3.8 and later, `C-b Tab` opens a faster window switcher.

Close the current window: `C-b &`. tmux asks you to confirm.

Create a named window in a running session from outside tmux:

```console
$ tmux new-window -t deploy -n logs
```

## Panes

A pane splits a window so you can watch two things at once, such as a deploy in one pane and its logs in another.

Split the current pane into left and right halves: `C-b %`.

Split the current pane into top and bottom halves: `C-b "`.

Move to the pane in a direction: `C-b` then an arrow key.

Cycle through panes in order: `C-b o`.

Zoom the current pane to fill the window, and press again to restore the layout: `C-b z`.

Close the current pane: `C-b x`. tmux asks you to confirm.

Show pane numbers, then press a number to jump to that pane: `C-b q`.

Resize the current pane by one cell: `C-b` then `Ctrl` and an arrow key. Resize by five cells: `C-b` then `Alt` and an arrow key. Both bindings repeat: after the first press you can keep pressing the arrow without the prefix for a short time. With mouse support on, you can also drag a pane border.

Rearrange every pane in the window: `C-b Space` cycles through the preset layouts. `C-b Alt-1` through `C-b Alt-5` select a preset directly: even horizontal, even vertical, main horizontal, main vertical, and tiled.

Split a pane in a running session from outside tmux:

```console
$ tmux split-window -t deploy -h
```

tmux 3.7 added **floating panes**, which sit above the tiled layout like a small overlapping window. `C-b *` creates one and `C-b @` toggles the current pane between floating and tiled. Floating panes are new and still changing between releases, so this manual sticks to tiled panes.

## Copy Mode and the Clipboard

Copy mode lets you scroll back through a pane's history and copy text with the keyboard. You need it because a full-screen terminal application, or tmux itself, hides output from your terminal emulator's own scrollback.

Enter copy mode: `C-b [`. Scroll with the arrow keys or `Page Up` and `Page Down`. Press `q` to leave.

Copy mode has two key tables: emacs-style, the default, and vi-style. tmux picks vi-style automatically when your `VISUAL` or `EDITOR` environment variable contains `vi`. Choose explicitly in your configuration file:

```text
set -g mode-keys vi
```

The keys you need inside copy mode:

| Action | emacs keys (default) | vi keys |
| --- | --- | --- |
| Start a selection | `C-Space` | `Space` |
| Copy the selection and leave | `M-w` or `C-w` | `Enter` |
| Search up through history | `C-r` | `?` |
| Search down | `C-s` | `/` |
| Repeat the search | `n` | `n` |
| Toggle a rectangle selection | `R` | `v` |
| Leave without copying | `q` or `Escape` | `q` |

In vi mode, `v` toggles a rectangle selection rather than starting a selection the way it does in Vim, and `y` is not bound at all. If you want Vim's keys, add them to your configuration:

```text
bind -T copy-mode-vi v send-keys -X begin-selection
bind -T copy-mode-vi y send-keys -X copy-pipe-and-cancel
```

Paste the most recent copy into the current pane: `C-b ]`.

List the copies tmux has kept, which it calls **paste buffers**:

```console
$ tmux list-buffers
```

Paste a specific buffer by name, as shown in the first column of `list-buffers`:

```console
$ tmux paste-buffer -b buffer1
```

### Getting a Copy to the System Clipboard

A paste buffer lives inside tmux, not in your operating system's clipboard. tmux has two ways to cross that boundary.

The first is **OSC 52**, a terminal escape sequence that asks your terminal emulator to set the system clipboard. The `set-clipboard` option controls it and defaults to `external`, which means tmux sends the sequence whenever you copy. It works over SSH with no helper program, as long as your terminal emulator supports OSC 52 and allows it; most current emulators do, some only after you enable clipboard access in their settings. See the [tmux Clipboard wiki page](https://github.com/tmux/tmux/wiki/Clipboard) for terminal-specific notes.

The second is a helper program on the machine running tmux. Set `copy-command` (tmux 3.2 and later) and every default copy key pipes the selection to it. On macOS:

```text
set -s copy-command 'pbcopy'
```

On Linux, use `xclip -selection clipboard` under X11 or `wl-copy` under Wayland. A helper only helps when tmux runs on the same machine as your screen; for a tmux on a remote server, OSC 52 is the path.

## Keeping Work Alive Over a Flaky Link

This is the reason to run tmux at all on a link that might drop, such as a VPN, a hotel network or a satellite connection.

Connect and attach to your working session in one step. The `-t` flag gives SSH a terminal, which tmux needs:

```console
$ ssh -t host.example.com tmux new -A -s work
```

If the connection drops, the SSH server closes your client, but the tmux server and everything in its panes keep running. Run the same command again to reattach. `new -A` attaches to `work` if it exists and creates it if it does not, so the command is safe to repeat.

Confirm from a fresh SSH login that a session survived:

```console
$ tmux ls
```

Two settings matter on a slow link. tmux keeps 2,000 lines of history per pane by default, and a long job left overnight produces more. Raise the limit in your configuration file:

```text
set -g history-limit 50000
```

tmux waits after an `Escape` byte to see whether it begins a longer key sequence. tmux 3.5 and later default this `escape-time` to 10 milliseconds. Older releases default to 500, which makes `Escape` and arrow keys feel sluggish in Vim. On an older tmux, set it yourself:

```text
set -sg escape-time 10
```

tmux keeps your work alive; it does not keep the SSH connection alive or detect a dead one quickly. Set `ServerAliveInterval` on the client as [the SSH manual](/docs/ssh/) describes, so a dead link fails in seconds rather than hanging your terminal.

tmux does not survive a reboot of the host. Its sessions live in memory. Work that must survive a reboot belongs in a systemd service, which [the Linux and systemd manual](/docs/linux_systemd/) covers.

## Sharing a Session

Two people can watch and drive the same session, which is useful for pairing on an incident or walking a colleague through a fix.

The common case is two people logged in as the same Unix account. The second person attaches to the session already running:

```console
$ tmux attach -t work
```

Both clients see the same window and either can type. To let the second person look at a different window without moving the first person's view, create a **grouped session**: a second session that shares the same windows but tracks its own current window:

```console
$ tmux new-session -t work -s work-view
```

To let an observer watch without being able to type into a live deploy, attach read-only:

```console
$ tmux attach -t work -r
```

Sharing across two different Unix accounts takes more care. tmux 3.3 and later keep an access list for the server, managed with the `server-access` command: `server-access -a <user>` adds a user, and `-r` makes that user read-only. The server's socket is still created so that only its owner can open it, and you must change the file system permissions on the socket and its directory yourself before another account can connect with `tmux -S <socket-path> attach`. The tmux manual page warns to grant this only to trusted users, even read-only. For most pairing, logging in as one shared account or sharing your screen is simpler.

## Configuration Essentials

tmux reads its configuration file once, when the server starts. A server that is already running keeps its old settings until you reload the file or restart the server.

Reload the configuration inside a running session from the command prompt (`C-b :`):

```text
source-file ~/.tmux.conf
```

Number windows and panes from 1 instead of 0, so the first window matches the `1` key at the left of the number row:

```text
set -g base-index 1
setw -g pane-base-index 1
```

Keep a window's name fixed instead of letting tmux rename it after the running command. Renaming a window with `C-b ,` already turns this off for that window; this setting turns it off everywhere:

```text
setw -g automatic-rename off
```

Mouse support lets you click a pane to select it, drag borders to resize, and scroll with the wheel. It is on by default in tmux 3.8 and later and off before that. Turn it on explicitly when you use an older tmux:

```text
set -g mouse on
```

A short starting file:

```text
# ~/.tmux.conf
set -g base-index 1
setw -g pane-base-index 1
set -g history-limit 50000
set -g mouse on
set -g mode-keys vi

bind r source-file ~/.tmux.conf \; display-message "config reloaded"
bind | split-window -h -c "#{pane_current_path}"
bind - split-window -v -c "#{pane_current_path}"
```

The last three lines add bindings. `C-b r` reloads the file, replacing the default `r` binding that redraws the screen. `C-b |` and `C-b -` split panes with characters that look like the split, and `-c "#{pane_current_path}"` starts the new shell in the current pane's directory instead of the session's starting directory. The original `%` and `"` bindings keep working. `C-b -` replaces the default binding that deletes the most recent paste buffer.

Check a setting's current value:

```console
$ tmux show-options -g history-limit
```

## Scripting With send-keys

You can drive tmux from a script: create sessions, split panes and type commands into them. This is how you rebuild a standard working layout with one command instead of a dozen keystrokes.

Panes are addressed with a **target** of the form `session:window.pane`, for example `work:main.1` for pane 1 of window `main` in session `work`. Any part you leave out means the current or active one.

Type a command into a pane and press Enter. `send-keys` treats `Enter` as a key name and everything else as text:

```console
$ tmux send-keys -t work:main.0 'systemctl status app' Enter
```

Send a control key, here `Ctrl-c` to stop whatever is running in the pane:

```console
$ tmux send-keys -t work:main.0 C-c
```

Send text exactly as written, even if it happens to be a key name, with `-l`:

```console
$ tmux send-keys -t work:main.0 -l 'Enter'
```

A script that builds a two-pane layout, idempotently, so running it twice does not create a second session:

```sh
#!/bin/sh
# dev-layout.sh: create the "work" session once, then attach to it.
if ! tmux has-session -t work 2>/dev/null; then
  tmux new-session -d -s work -n main
  tmux split-window -h -t work:main
  tmux send-keys -t work:main.0 'htop' Enter
  tmux send-keys -t work:main.1 'tail -f /var/log/syslog' Enter
fi
exec tmux attach -t work
```

`new-session -d` creates the session without attaching a client, which is what a setup script needs. `has-session` exits nonzero when the session does not exist.

Read what a pane shows, for a script that checks output rather than displaying it. `-p` prints to standard output:

```console
$ tmux capture-pane -p -t work:main.0
```

Capture the pane's whole scrollback history, not only the visible screen, by starting at line `-`:

```console
$ tmux capture-pane -p -S - -t work:main.0
```

## When It Breaks

### Attach Fails With `no server running` or `error connecting`

Symptom: `tmux attach` or `tmux ls` fails with `error connecting to /tmp/tmux-1000/default (No such file or directory)` or `no server running on /tmp/tmux-1000/default`.

Each tmux server listens on a Unix socket under `/tmp/tmux-<uid>/` (or under `$TMUX_TMPDIR` when it is set). The causes, most likely first:

1. No server is running, because the host rebooted or the last session ended.
2. You are a different user than the one who started the server, for example because you ran `sudo tmux` or switched accounts with `su`.
3. The server was started with a custom socket (`-L <name>` or `-S <path>`).

List the sockets that exist for your user:

```console
$ ls -la /tmp/tmux-$(id -u)/
```

If the directory is empty or missing, no server is running and your sessions are gone; start a new one with `tmux new -s work`. If the server belongs to another account, attach as that account. If you find a socket with another name, attach to it explicitly:

```console
$ tmux -L <socket-name> attach
```

### Sessions Are Gone After You Log Out

Symptom: you detach, log out of SSH, log back in, and `tmux ls` reports no server.

Causes, most likely first:

1. **systemd-logind killed it.** When `KillUserProcesses=yes` is set in `logind.conf`, logind kills every process in your login session when you log out, including the tmux server. The upstream systemd default is `yes`; many distributions ship it set to `no`.
2. **The host rebooted**, or the server was killed for running out of memory. Check `uptime` and `journalctl -k | grep -i oom`.
3. **The session was set to end on detach** with the `destroy-unattached` option.

Check the logind setting, including drop-in files:

```console
$ systemd-analyze cat-config systemd/logind.conf | grep -i KillUserProcesses
```

If it is `yes`, start tmux outside your login session's scope so logout does not kill it:

```console
$ systemd-run --scope --user tmux new -s work
```

The scope lives under your systemd user manager, which stops at logout unless **lingering** is on for your account. Turn it on; your own account needs no `sudo` on most systems:

```console
$ loginctl enable-linger
```

### tmux Refuses to Start Inside tmux

Symptom: running `tmux` inside a tmux pane prints `sessions should be nested with care, unset $TMUX to force` and exits.

You are already inside tmux; the `TMUX` environment variable says so. Usually you meant to switch sessions, not start one inside another. Switch with `C-b s`, or from the command line:

```console
$ tmux switch-client -t deploy
```

When you do want tmux inside tmux, typically on a remote host you reached from a local tmux, that works over SSH without any change. Keys go to the outer tmux first: press `C-b C-b` to send one `C-b` to the inner tmux, then the command key.

### Remote tmux Exits With `missing or unsuitable terminal`

Symptom: `tmux` on a remote host exits with `open terminal failed: missing or unsuitable terminal: xterm-kitty` (or `xterm-ghostty`, `alacritty`, `wezterm`).

Your local terminal emulator set `TERM` to its own name, and the remote host has no terminfo entry, the database that describes a terminal's capabilities, for that name. Confirm what you are sending:

```console
$ echo $TERM
```

Install the emulator's terminfo entry on the remote host (most emulators document a one-line way to copy it), or connect with a generic value for this session:

```console
$ TERM=xterm-256color ssh host.example.com
```

### Keys Feel Delayed, Especially Escape

Symptom: pressing `Escape` in Vim, or an arrow key, lags noticeably inside tmux.

You are running a tmux older than 3.5, where `escape-time` defaults to 500 milliseconds. Confirm:

```console
$ tmux show-options -s escape-time
```

Set it to 10 in your configuration file, then reload the file:

```text
set -sg escape-time 10
```

### Colors Look Wrong Inside tmux

Symptom: an editor or tool shows correct colors outside tmux and washed-out or missing colors inside it.

Inside tmux, programs see the terminal type in `default-terminal`, not your emulator's. Check what they see:

```console
$ echo $TERM
```

If the value is `screen`, programs assume 8 colors. Set a 256-color type in your configuration file:

```text
set -g default-terminal "tmux-256color"
```

24-bit color is a separate capability. Tell tmux that your outer terminal supports it, replacing `xterm-256color` with the value of `TERM` outside tmux:

```text
set -as terminal-features ",xterm-256color:RGB"
```

Restart the tmux server for `default-terminal` to apply to new panes. If the host has no `tmux-256color` terminfo entry, which is common on older systems, use `screen-256color` instead.

### A Pane Stops Responding or Shows Garbage

Symptom: a pane ignores typing, or fills with strange characters after you printed a binary file.

Causes, most likely first:

1. **You pressed `Ctrl-s`**, which pauses terminal output (XOFF flow control). Press `Ctrl-q` to resume.
2. **The terminal state is corrupted** by binary output. Type `reset` and press Enter, even if you cannot see what you type.
3. **The program in the pane is hung.** Send it an interrupt from another pane, then kill the pane if that fails:

```console
$ tmux send-keys -t work:main.0 C-c
```

### Copy Mode Does Not Reach the System Clipboard

Symptom: you copy in tmux and `C-b ]` pastes the text, but pasting into another application gives you something else.

Check whether tmux is sending OSC 52 to your terminal:

```console
$ tmux show-options -s set-clipboard
```

If it is `external` or `on`, your terminal emulator is ignoring the request. Enable clipboard access in the emulator's settings, or set `copy-command` to a local helper as [Getting a Copy to the System Clipboard](#getting-a-copy-to-the-system-clipboard) shows. If it is `off`, set it back to `external`.

### The Window Is Smaller Than the Terminal, Bordered by Dots

Symptom: after you attach, part of your terminal is filled with dots and the panes do not use the full screen.

Another client is attached to the same session with a smaller terminal, and the window size follows it. tmux sizes windows to the most recently active client by default (`window-size latest`, the default since tmux 3.1). A configuration that sets `window-size smallest` or `aggressive-resize` changes that. List the attached clients and their sizes:

```console
$ tmux list-clients
```

Detach every other client as you attach, which is usually a stale connection of your own:

```console
$ tmux attach -d -t work
```

## Quick Reference

Prefix keys, pressed after `C-b`:

| Key | Action |
| --- | --- |
| `d` | Detach from the session |
| `s` | Choose a session from a tree |
| `$` | Rename the session |
| `c` | New window |
| `n` / `p` | Next or previous window |
| `0` to `9` | Window by number |
| `w` | Choose a window from a tree |
| `,` | Rename the window |
| `&` | Kill the window |
| `%` | Split left and right |
| `"` | Split top and bottom |
| Arrow key | Move to the pane in that direction |
| `o` | Next pane |
| `z` | Zoom or unzoom the pane |
| `x` | Kill the pane |
| `q` | Show pane numbers |
| `Ctrl`+arrow / `Alt`+arrow | Resize the pane by 1 or 5 cells |
| `Space` | Next preset layout |
| `[` | Enter copy mode |
| `]` | Paste the most recent buffer |
| `:` | Command prompt |
| `?` | List every key binding |
| `C-b` | Send `C-b` to a nested tmux |

Commands:

| Task | Command |
| --- | --- |
| Attach or create | `tmux new -A -s <name>` |
| SSH straight into a session | `ssh -t <host> tmux new -A -s <name>` |
| List sessions | `tmux ls` |
| Attach, detaching other clients | `tmux attach -d -t <name>` |
| Attach read-only | `tmux attach -r -t <name>` |
| Kill a session | `tmux kill-session -t <name>` |
| Create a session for a script | `tmux new-session -d -s <name>` |
| Test whether a session exists | `tmux has-session -t <name>` |
| Type into a pane | `tmux send-keys -t <session>:<window>.<pane> '<text>' Enter` |
| Print a pane's history | `tmux capture-pane -p -S - -t <target>` |
| Show an option | `tmux show-options -g <option>` |

Settings:

| Setting | Purpose | Default in 3.8 |
| --- | --- | --- |
| `history-limit` | Lines of scrollback per pane | 2000 |
| `escape-time` | Wait after `Escape`, in milliseconds | 10 (500 before 3.5) |
| `mouse` | Mouse selection, resize and scroll | on (off before 3.8) |
| `mode-keys` | Copy mode keys | emacs, or vi when `EDITOR` contains `vi` |
| `set-clipboard` | Send copies to the terminal by OSC 52 | external |
| `copy-command` | Helper program that receives copies | empty |
| `default-terminal` | `TERM` inside panes | set at build time, often `tmux-256color` |
| `window-size` | How window size follows clients | latest |

## Sources

- [tmux manual page](https://man.openbsd.org/tmux): commands, flags, options, default key tables and the `server-access` warning.
- [tmux CHANGES](https://github.com/tmux/tmux/blob/master/CHANGES): when defaults changed (`escape-time` in 3.5, `mouse` in 3.8, `window-size latest` in 3.1) and the floating pane and switcher additions in 3.7 and 3.8.
- [tmux releases](https://github.com/tmux/tmux/releases): the 3.8 and 3.8a release dates.
- [tmux wiki: Getting Started](https://github.com/tmux/tmux/wiki/Getting-Started): sessions, windows, panes, copy mode and configuration file locations.
- [tmux wiki: Clipboard](https://github.com/tmux/tmux/wiki/Clipboard): OSC 52, `set-clipboard`, `copy-command` and terminal support.
- [tmux wiki: FAQ](https://github.com/tmux/tmux/wiki/FAQ): `TERM`, colors and escape delay questions.
- [logind.conf(5)](https://www.freedesktop.org/software/systemd/man/latest/logind.conf.html): `KillUserProcesses` and its effect on tmux.
- [systemd-run(1)](https://www.freedesktop.org/software/systemd/man/latest/systemd-run.html): running a multiplexer in its own scope, and lingering.
