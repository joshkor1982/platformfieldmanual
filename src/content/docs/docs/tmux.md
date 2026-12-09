---
title: "tmux Field Manual"
description: "Sessions, windows, panes, copy mode, and the persistence that keeps a remote shell alive through a flaky link."
sidebar:
  label: "tmux"
  order: 52
---

## About This Manual

This manual covers tmux, the terminal multiplexer: sessions, windows, panes, copy mode, and scripting a session from the outside with `send-keys`. It was written against **tmux 3.8**, released 2025-09-09, the current stable release. Nearly every binding and command here has been stable since the 2.x line; version-dependent items are flagged inline.

Every command was checked against the tmux manual page on 2026-12-09.

Check your installed version:

```console
$ tmux -V
```

The default prefix key is `Ctrl-b`, written `C-b` below. Every table entry that starts with the prefix means: press `Ctrl-b`, release it, then press the next key. Prefix bindings and `.tmux.conf` syntax are unchanged across the versions you will meet in the field; where macOS's default Terminal.app conflicts with a binding (it intercepts a few `Ctrl` combinations), it is noted.

## What tmux Is and Why You Use It

tmux runs a server process holding one or more sessions, each with windows, each split into panes, entirely independent of any terminal attached to it. A terminal that attaches is a client; detaching a client does not touch the session it was attached to.

That split is the entire point: start a long job over SSH, detach, close your laptop, and reattach from anywhere to find it still running, because the job's process tree lives under the tmux server, not under the shell of the terminal that happened to start it.

## Sessions

Start a new named session:

```console
$ tmux new -s deploy
```

List running sessions, from outside or inside tmux:

```console
$ tmux ls
```

Attach to a session by name:

```console
$ tmux attach -t deploy
```

Detach from inside a session without killing it: `C-b d`.

Attach to the only session, or the most recently used one, without naming it:

```console
$ tmux attach
```

Rename the current session: `C-b $`.

Kill a specific session by name, from outside tmux:

```console
$ tmux kill-session -t deploy
```

Kill every session and stop the server entirely:

```console
$ tmux kill-server
```

Switch to a different session without detaching first: `C-b s`, then pick from the list.

## Windows

A window is a full-screen tab within a session, shown in the status line at the bottom.

Create a new window: `C-b c`.

Move to the next or previous window: `C-b n` / `C-b p`.

Jump straight to window by number: `C-b 0` through `C-b 9`.

Rename the current window: `C-b ,`.

List all windows and pick one interactively: `C-b w`.

Close the current window: `C-b &` (asks to confirm).

Create a new window from outside tmux, in a running session:

```console
$ tmux new-window -t deploy -n logs
```

## Panes

A pane is a rectangular split of one window's terminal area.

Split the current pane vertically (new pane to the right): `C-b %`.

Split the current pane horizontally (new pane below): `C-b "`.

Move between panes with the arrow keys after the prefix: `C-b` then an arrow key.

Cycle through panes in order: `C-b o`.

Toggle the current pane to fill the whole window and back: `C-b z` (zoom).

Close the current pane: `C-b x` (asks to confirm).

Show pane numbers briefly, then jump to one by number: `C-b q`, then the number.

Resize the current pane by one cell per press: `C-b` then hold and repeat `Ctrl-arrow`, or use the mouse if `mouse on` is set in config.

Evenly re-space every pane in the current window: `C-b space` cycles layouts; the common even layouts are bound separately per the table below.

Split a pane from outside tmux, scripted:

```console
$ tmux split-window -t deploy -h
```

## The Prefix Table

Everything below is `C-b` first, then the key shown.

| Keys | Action |
| --- | --- |
| `c` | New window |
| `n` / `p` | Next / previous window |
| `0`-`9` | Jump to window by number |
| `,` | Rename current window |
| `w` | List and pick a window |
| `&` | Kill current window |
| `%` | Split pane vertically |
| `"` | Split pane horizontally |
| arrow | Move to pane in that direction |
| `o` | Cycle to next pane |
| `z` | Toggle pane zoom |
| `x` | Kill current pane |
| `q` | Show pane numbers |
| `d` | Detach from session |
| `$` | Rename session |
| `s` | List and pick a session |
| `[` | Enter copy mode |
| `]` | Paste the most recent copy buffer |
| `t` | Show the clock |
| `:` | Open the command prompt |
| `?` | List every key binding |

Open the command prompt (`C-b :`) for anything without a binding; every tmux command that works on the command line also works there, without the `tmux` prefix.

## Copy Mode

Copy mode lets you scroll back and select text with the keyboard, independent of your terminal emulator's own scrollback and mouse selection.

Enter copy mode: `C-b [`.

Scroll up and down once inside: arrow keys, or `Page Up` / `Page Down`.

tmux ships two keymaps for copy mode: emacs-style (default) and vi-style. Switch the whole session to vi keys in `.tmux.conf`:

```
set -g mode-keys vi
```

With vi keys, inside copy mode: `h j k l` move, `/` and `?` search forward and backward, `n` repeats the last search, `v` starts a selection (or `space` under the default emacs map), `y` copies the selection and exits copy mode (`enter` under emacs), `q` exits without copying.

Search backward for text in the pane's history:

```
C-b [ then ?pattern then Enter
```

Paste the most recent copy buffer into the current pane: `C-b ]`.

List saved copy buffers:

```console
$ tmux list-buffers
```

Paste a specific buffer by index:

```console
$ tmux paste-buffer -b 1
```

Copy tmux's buffer out to the system clipboard, which needs a helper since tmux's own buffer is separate from the OS clipboard. On macOS, pipe through `pbcopy` in a key binding:

```
bind -T copy-mode-vi y send-keys -X copy-pipe-and-cancel "pbcopy"
```

On Linux with X11, use `xclip` or `xsel` the same way; under Wayland, `wl-copy`.

## Session Persistence for Flaky Links

This is the reason to run tmux at all when you are working over a link that might drop: the session keeps running on the server regardless of what happens to the client.

Start work inside tmux before doing anything you cannot afford to lose on a dropped connection:

```console
$ tmux new -s work
```

If the SSH connection drops outright (not a clean detach), tmux notices the client vanished and the session simply keeps running unattended; nothing inside it is interrupted.

Reconnect and pick up exactly where you left off:

```console
$ ssh host
$ tmux attach -t work
```

Confirm a session survived a disconnect, from the new SSH connection:

```console
$ tmux ls
```

Set a long enough `escape-time` if you see a brief, repeated lag on every keypress over a high-latency link, caused by tmux waiting to distinguish a lone `Escape` from the start of an escape sequence:

```
set -sg escape-time 10
```

Raise the scrollback buffer so a long-running job's output is not silently truncated while you are away:

```
set -g history-limit 50000
```

If the client side itself is what is unreliable (a laptop that sleeps, a terminal app that crashes), nothing changes: reattach from any client once connectivity returns, including a different machine, as long as it can reach the same tmux server.

## Pairing Over SSH

Two people can watch and drive the same tmux session by SSHing into the same account and attaching to the same session.

Have the second person attach to the session already running:

```console
$ ssh shared-host
$ tmux attach -t work
```

By default, both clients see the same window and the same cursor; either can type. For a layout where one person can watch a different window without disturbing the driver's view, use a separate client window group:

```console
$ tmux new-session -t work -s work-view
```

Grouped sessions share the same set of windows, but each client can look at a different window independently.

Make the whole session read-only for an observer, so they cannot accidentally type into a live deploy:

```console
$ tmux attach -t work -r
```

Pairing this way requires both people to authenticate as (or sudo into) the same Unix account, since tmux's socket is tied to the user who started the server; it is not a multi-user access control feature by itself. For separate accounts, each person needs their own login and you share output some other way (screen recording, a shared log file, or a tool built for that).

## .tmux.conf Essentials

tmux reads `~/.tmux.conf` on startup. Reload it inside a running session without restarting:

```
bind r source-file ~/.tmux.conf \; display-message "config reloaded"
```

Turn on mouse support, for resizing panes and selecting text with a trackpad:

```
set -g mouse on
```

Start window and pane numbering at 1 instead of 0, which lines up with the number row on a keyboard:

```
set -g base-index 1
setw -g pane-base-index 1
```

Keep a window's name set to whatever you renamed it, instead of tmux overwriting it with the running command:

```
set -g allow-rename off
```

A minimal but complete starting file:

```
# ~/.tmux.conf
set -g mouse on
set -g base-index 1
setw -g pane-base-index 1
set -g history-limit 50000
set -sg escape-time 10
set -g mode-keys vi

bind r source-file ~/.tmux.conf \; display-message "config reloaded"
bind | split-window -h
bind - split-window -v
```

`bind |` and `bind -` above remap vertical and horizontal splits to characters that read more naturally than `%` and `"`; they do not replace the originals unless you `unbind` them first.

## Scripting With send-keys

`send-keys` types into a pane from outside it, which is how you drive tmux from a script instead of a human hand.

Send a command to a named session and press enter:

```console
$ tmux send-keys -t work 'systemctl status app' Enter
```

Target a specific window and pane, not just the session's active one:

```console
$ tmux send-keys -t work:logs.0 'tail -f /var/log/app.log' Enter
```

The target syntax is `session:window.pane`; any part you omit defaults to the active one.

Build a whole layout from a script: create the session detached, split it, and send commands to each pane:

```console
$ tmux new-session -d -s work -n main
$ tmux split-window -t work -h
$ tmux send-keys -t work:main.0 'htop' Enter
$ tmux send-keys -t work:main.1 'tail -f /var/log/app.log' Enter
```

`-d` on `new-session` creates it without attaching a client, which is what you want for a script that sets things up for a human to attach to afterward.

Capture a pane's current visible content, for a script that needs to check output rather than display it:

```console
$ tmux capture-pane -t work:main.0 -p
```

Send a literal key like `Escape` or `C-c` instead of a string of characters:

```console
$ tmux send-keys -t work C-c
```

## When It Breaks

### Cannot Connect to Server, No Such File or Directory

Symptom: `tmux attach` fails with a message about a missing socket.

List what sockets actually exist, since each tmux server runs under its own socket path by default (`/tmp/tmux-<uid>/default`):

```console
$ ls -la /tmp/tmux-$(id -u)/
```

If nothing is there, no server is running yet; start a new session instead of attaching:

```console
$ tmux new -s work
```

If you run tmux under `sudo` or a different user than the one that started it, you are looking at a different socket entirely; name it explicitly:

```console
$ tmux -S /tmp/tmux-1000/default attach
```

### Session Exists but Keeps Getting Killed

Symptom: a session you detached from is simply gone when you reattach.

Check whether the machine itself rebooted or the tmux server process was killed (it runs as one process per user, visible to `ps`):

```console
$ ps -ef | grep 'tmux: server'
```

A reboot, an OOM kill of the server process, or the last client detaching from a session started with `tmux new` instead of `new -d` under certain init wrappers, all end the server along with every session it held. There is no persistence across a server restart; a session that must survive a planned reboot needs its work checkpointed outside tmux (a log file, a job queue) rather than relying on the pane staying alive.

### Keys Feel Delayed, Especially Escape

Symptom: every keypress has a noticeable lag, worse on a high-latency SSH link, worst with `Escape` and arrow keys.

Lower `escape-time`, which controls how long tmux waits to see if an `Escape` byte is the start of a longer escape sequence before treating it as a lone keypress:

```
set -sg escape-time 10
```

### Colors Look Wrong Inside tmux

Symptom: a tool that renders fine outside tmux shows wrong colors or no colors once run inside a pane.

Confirm what terminal type tmux is presenting:

```console
$ echo $TERM
```

Tell tmux to advertise full 256-color and true-color support, matching what your actual terminal emulator supports:

```
set -g default-terminal "tmux-256color"
```

If the terminal emulator does not have a `tmux-256color` terminfo entry installed, colors degrade even with the setting correct; install the `ncurses` terminfo database that ships it, or fall back to `screen-256color`.

### A Pane's Shell Froze or Shows Garbage

Symptom: a pane stops responding to input, or shows binary garbage after `cat`-ing a binary file into it by accident.

Reset the terminal state inside the stuck pane:

```console
$ reset
```

If typing does not even reach the pane, check whether a key binding or a nested tmux (tmux inside tmux, common over a double SSH hop) is swallowing the prefix. Send the prefix to the inner tmux by pressing it twice:

```
C-b C-b
```

### Copy Mode Selection Does Not Reach the OS Clipboard

Symptom: `y` or `enter` in copy mode copies into tmux's own buffer, but pasting outside tmux pastes something else or nothing.

tmux's copy buffer and your OS clipboard are separate by design. Confirm the binding actually pipes to a clipboard helper:

```console
$ tmux show-options -g | grep copy-pipe
```

Add the pipe explicitly if it is missing (macOS shown, swap `pbcopy` for `xclip -selection clipboard` on X11 or `wl-copy` on Wayland):

```
bind -T copy-mode-vi y send-keys -X copy-pipe-and-cancel "pbcopy"
```

### Pane Sizes Jump Around When Reattaching From a Different Terminal

Symptom: panes resize themselves oddly after you attach from a window with different dimensions than the last client.

tmux sizes a window to the smallest attached client by default when more than one client is attached. For a solo session where you want the size to follow whichever client just attached, set:

```
set -g window-size latest
```

## Cheat Sheet

| Task | Keys or command |
| --- | --- |
| New session | `tmux new -s name` |
| List sessions | `tmux ls` |
| Attach | `tmux attach -t name` |
| Detach | `C-b d` |
| New window | `C-b c` |
| Switch window | `C-b n` / `C-b p` / `C-b 0`-`9` |
| Split vertical / horizontal | `C-b %` / `C-b "` |
| Move between panes | `C-b` + arrow |
| Zoom pane | `C-b z` |
| Kill pane / window | `C-b x` / `C-b &` |
| Enter copy mode | `C-b [` |
| Paste buffer | `C-b ]` |
| List sessions from outside | `tmux ls` |
| Kill a session | `tmux kill-session -t name` |
| Send a command into a pane | `tmux send-keys -t sess:win.pane 'cmd' Enter` |
| New detached session for scripting | `tmux new-session -d -s name` |
| Capture pane text | `tmux capture-pane -t target -p` |
| Reload config | `C-b r` (with the bind shown above) |

## Sources

- tmux manual page: [https://man.openbsd.org/tmux](https://man.openbsd.org/tmux)
- tmux releases: [https://github.com/tmux/tmux/releases](https://github.com/tmux/tmux/releases)
- tmux wiki: [https://github.com/tmux/tmux/wiki](https://github.com/tmux/tmux/wiki)
