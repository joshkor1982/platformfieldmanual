---
title: "tmux Field Manual"
description: "Keep a remote shell alive through a dropped link: tmux sessions, windows, panes, copy mode, configuration and scripting, with the failures you hit most."
sidebar:
  label: "tmux"
  order: 119
---

Download the [tmux PDF](/field-manuals/tmux.pdf) for offline use, the [EPUB](/field-manuals/epub/tmux.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#tmux-field-manual).

## About This Manual

This manual covers tmux, the terminal multiplexer: sessions, windows and panes, copy mode and the clipboard, keeping work alive over an unreliable SSH link, sharing a session, configuration, and driving tmux from a script. It is for an engineer who works on remote machines over SSH and has lost a long job to a dropped connection at least once. You need a shell ([the Shell and Coreutils manual](/docs/shell_coreutils/)) and SSH access to a host ([the SSH manual](/docs/ssh/)). If your connection just dropped, go to [Reattach After a Dropped Connection](#reattach-after-a-dropped-connection). If you are new to tmux, read [What tmux Is](#tmux-definition-and-session-model) and then [Start, Detach and Reattach Sessions](#start-detach-and-reattach-sessions). If something fails, go to [Failure Modes and Fixes](#failure-modes-and-fixes).

It was written against **tmux 3.8a**, released 2026-12-09 as a bug-fix release of tmux 3.8 (2026-09-09). Distribution packages often lag by several releases, so behavior that changed in 3.x is flagged inline with the version that changed it. Every command, key binding and default was checked against the tmux 3.8a manual page, source and change log on 2026-12-09.

## tmux Definition and Session Model

tmux is a **terminal multiplexer**: one program that runs many shells inside one terminal and keeps them running when the terminal goes away.

When you SSH into a server and start a long job, that job is a child of your login shell. If the connection drops, the SSH server closes the shell and the job usually stops with it. tmux removes that dependency. It runs a **server** process on the machine, and that server owns your shells. Your terminal connects to the server as a **client**. The client can disappear, and the shells keep running under the server until you reconnect.

The server holds four kinds of object, nested like this:

- A **session** is a named set of work, such as `deploy`. You attach to and detach from sessions.
- A **window** is a full-screen tab inside a session, listed in the status line at the bottom of the screen.
- A **pane** is a rectangular split of a window. Each pane runs its own shell.
- A **client** is a terminal attached to a session. Several clients can attach to one session at once.

A concrete example: you SSH to a build host, run `tmux new -s build`, start a 40-minute build in the first window, and open a second window to watch logs. Your laptop sleeps and the SSH connection drops. You SSH in again, run `tmux attach -t build`, and both windows are where you left them, with the build still running. The figure shows which parts end with the link and which keep running.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/tmux-light.svg" alt="tmux over SSH in three lanes: the laptop, the SSH login, and the tmux server. 1: your terminal on the laptop connects over SSH to the SSH server on the remote host, port 22. 2: the SSH server starts your login shell and the tmux client. 3: the client connects through a Unix socket under /tmp/tmux-UID to the tmux server. The tmux server owns the session, its windows and panes, and the shells and jobs running in them. When the link drops, the SSH connection and the tmux client end, but the tmux server and the session keep running. On the next login a new client attaches through the same socket and finds the session where you left it." width="760" height="366" loading="lazy" />
  <img class="fig-d" src="/diagrams/tmux-dark.svg" alt="" aria-hidden="true" width="760" height="366" loading="lazy" />
  <figcaption>Only the SSH connection and the tmux client depend on the link. The tmux server owns the session and its shells, so when the link drops you lose the client, not the work, and the next tmux attach finds everything still running.</figcaption>
</figure>

You control tmux with a **prefix key** followed by a command key. The default prefix is `Ctrl-b`, written `C-b` in this manual and in the tmux manual page. `C-b d` means: press `Ctrl-b`, release both keys, then press `d`. The prefix tells tmux that the next key is for tmux and not for the program in the pane.

## Install tmux and Check the Version

tmux is in every major package manager under the same name. Install it on Debian or Ubuntu:

```console
$ sudo apt install tmux
```

Install it on Fedora, Red Hat Enterprise Linux (RHEL) or a derivative:

```console
$ sudo dnf install tmux
```

Install it on macOS with Homebrew:

```console
$ brew install tmux
```

Check which version you have, because several defaults in this manual changed between 3.4 and 3.8:

```console
$ tmux -V
```

Start tmux with no arguments to try it. You get a shell in a new session, and a status line appears at the bottom of the screen with the session name on the left and the window list next to it:

```console
$ tmux
```

Type `exit` in that shell to close it. When the last shell in a session exits, the session ends, and when the last session ends, the server stops.

## Use the Prefix Key and the Command Prompt

Every key binding in tmux runs a tmux command, and you can run the same command in three ways. This manual uses all three, so it helps to see them side by side. To create a new window, you can:

- Press `C-b c` inside tmux.
- Press `C-b :` to open the command prompt in the status line, type `new-window`, and press `Enter`.
- Run `tmux new-window` from a shell, inside or outside tmux. Outside tmux, add `-t <session>` to say which session you mean.

The key is fastest for daily work. The command prompt lets you run any command without a binding. The shell form works in scripts.

When you forget a key, ask tmux. Press `C-b ?` to list every key binding with a short description, and press `q` to close the list. Press `C-b /` and then a key to see what that one key does.

## Start, Detach and Reattach Sessions

A session is the unit you detach from and come back to. Name every session after the work in it, so you can find it again among several.

Start a new named session:

```console
$ tmux new -s deploy
```

Detach from inside the session: press `C-b d`. Your terminal returns to the shell you started tmux from. Everything in the session keeps running.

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

Attach to a session if it exists, or create it if it does not:

```console
$ tmux new -A -s deploy
```

Rename the current session: press `C-b $`, type the name, and press `Enter`.

Switch to another session without detaching: press `C-b s`, then pick one from the tree with the arrow keys and `Enter`. In tmux 3.8 and later, `C-b BTab` (`Shift-Tab`) opens a faster session switcher.

The next two commands stop running work. This one kills one session and every process running in it:

```console
$ tmux kill-session -t deploy
```

This one stops the server, which kills every session and every process inside them:

```console
$ tmux kill-server
```

## Organize Work in Windows

A window is a full-screen tab inside a session. Use one window per task (an editor, a log tail, a shell on the database host) so you can switch between tasks with one key. The status line lists the windows by number and name, and marks the current one with `*`.

Create a new window: `C-b c`.

Move to the next or previous window: `C-b n` or `C-b p`.

Jump to a window by number: `C-b 0` to `C-b 9`.

Rename the current window: `C-b ,`.

Pick a window from a list: `C-b w`. In tmux 3.8 and later, `C-b Tab` opens a faster window switcher.

Close the current window and stop everything in it: `C-b &`. tmux asks you to confirm.

Create a named window in a running session from outside tmux:

```console
$ tmux new-window -t deploy -n logs
```

## Split a Window Into Panes

A pane splits a window so you can watch two things at once, such as a deploy in one pane and its logs in another.

Split the current pane into left and right halves: `C-b %`.

Split the current pane into top and bottom halves: `C-b "`.

Move to the pane in a direction: `C-b`, then an arrow key.

Cycle through panes in order: `C-b o`.

Show pane numbers, then press a number to jump to that pane: `C-b q`.

Zoom the current pane to fill the window, and press again to restore the layout: `C-b z`. A `Z` after the window name in the status line shows that a pane is zoomed.

Move the current pane out into a window of its own: `C-b !`.

Close the current pane and stop the program in it: `C-b x`. tmux asks you to confirm.

Resize the current pane by one cell: `C-b`, then `Ctrl` and an arrow key. Resize by five cells: `C-b`, then `Alt` and an arrow key. Both bindings repeat: after the first press, you can keep pressing the arrow without the prefix for a short time. With mouse support on, you can also drag a pane border.

Rearrange every pane in the window: `C-b Space` cycles through the preset layouts. `C-b Alt-1` to `C-b Alt-5` select a preset directly: even horizontal, even vertical, main horizontal, main vertical, and tiled.

Split a pane in a running session from outside tmux:

```console
$ tmux split-window -t deploy -h
```

### Type the Same Thing Into Every Pane

Sometimes you have one pane per host and need to run the same command on all of them. The `synchronize-panes` window option sends every key you type to every pane in the current window. Turn it on from the command prompt (`C-b :`):

```text
setw synchronize-panes on
```

Run the same command with `off` to stop. Leave it off when you are done: while it is on, a mistake on one host is a mistake on every host.

### Floating Panes

tmux 3.7 added **floating panes**, which sit above the tiled layout like a small overlapping window. `C-b *` creates one, and `C-b @` toggles the current pane between floating and tiled. Floating panes still change from release to release, so this manual uses tiled panes everywhere else.

## Configure tmux

Several later sections ask you to add a line to your configuration file, so this section explains where that file is and how to apply a change.

When the server starts, tmux reads a system-wide file such as `/etc/tmux.conf` if one exists, then each of these user files that exists, in this order: `~/.tmux.conf`, `$XDG_CONFIG_HOME/tmux/tmux.conf` and `~/.config/tmux/tmux.conf`. tmux 3.1 and later read `~/.config/tmux/tmux.conf`, and tmux 3.2 and later read `$XDG_CONFIG_HOME/tmux/tmux.conf`. Keep your settings in one user file so you always know which one is in effect. This manual uses `~/.tmux.conf`.

tmux reads the configuration file once, when the server starts. A server that is already running keeps its old settings until you reload the file or restart the server. Detaching and attaching again does not reload it.

Reload the configuration inside a running session from the command prompt (`C-b :`):

```text
source-file ~/.tmux.conf
```

tmux checks the whole file before it runs any line of it. If a line has a syntax error, an unknown command or an unknown flag, tmux reports the file name and line number and runs nothing from that file. If a command is valid but fails when it runs, for example `set` with an option name that does not exist, tmux reports it, skips the rest of that line and continues with the next line.

Check a setting's current value:

```console
$ tmux show-options -g history-limit
```

The settings most people want first follow. Number windows and panes from 1 instead of 0, so the first window matches the `1` key at the left of the number row:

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

Many people move the prefix to `Ctrl-a`, which is easier to reach. These three lines make `C-a` the prefix, remove the `C-b` binding, and let `C-a C-a` send one `C-a` to the program in the pane (the shell uses `Ctrl-a` to jump to the start of the line). The rest of this manual writes the default `C-b`:

```text
set -g prefix C-a
unbind C-b
bind C-a send-prefix
```

A short starting file:

```text
# ~/.tmux.conf
set -g base-index 1
setw -g pane-base-index 1
# Keep 50,000 lines of scrollback per pane (see "Settings for Long-Running Work").
set -g history-limit 50000
set -g mouse on
# Use vi keys in copy mode (see "Scroll Back and Copy Text").
set -g mode-keys vi

bind r source-file ~/.tmux.conf \; display-message "config reloaded"
bind | split-window -h -c "#{pane_current_path}"
bind - split-window -v -c "#{pane_current_path}"
```

The last three lines add key bindings. `C-b r` reloads the file, and replaces the default `r` binding that redraws the screen. `C-b |` and `C-b -` split panes with characters that look like the split. The `-c "#{pane_current_path}"` part starts the new shell in the current pane's directory instead of the session's starting directory. The original `%` and `"` bindings keep working. `C-b -` replaces the default binding that deletes the most recent paste buffer.

## Scroll Back and Copy Text

Once you work inside tmux, your terminal emulator's own scrollback no longer shows a pane's history, because tmux draws the whole screen. **Copy mode** is how you scroll back through a pane's history and copy text with the keyboard.

Enter copy mode: `C-b [`. Scroll with the arrow keys or `Page Up` and `Page Down`. Press `q` to leave. With mouse support on, scrolling the wheel up over a shell pane also enters copy mode. A full-screen program such as Vim or `less` receives the wheel itself instead.

Copy mode has two sets of keys: emacs-style, the default, and vi-style. tmux picks vi-style automatically when your `VISUAL` or `EDITOR` environment variable contains `vi`. To choose explicitly, add this line to your configuration file:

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

`M-w` means `Alt-w`. In vi mode, `v` toggles a rectangle selection instead of starting a selection the way it does in Vim, and `y` has no binding. If you want Vim's keys, add them to your configuration file:

```text
bind -T copy-mode-vi v send-keys -X begin-selection
bind -T copy-mode-vi y send-keys -X copy-pipe-and-cancel
```

Paste the most recent copy into the current pane: `C-b ]`.

tmux keeps each copy in a **paste buffer**, and it keeps several. List them:

```console
$ tmux list-buffers
```

Paste a specific buffer by name, as shown in the first column of `list-buffers`:

```console
$ tmux paste-buffer -b buffer1
```

### Send a Copy to the System Clipboard

A paste buffer lives inside tmux, not in your operating system's clipboard. To paste into a browser or a chat window, the copy has to reach the system clipboard. tmux has two ways to do that.

The first is **OSC 52**. OSC means Operating System Command, a family of terminal escape sequences, and sequence 52 asks your terminal emulator to set the system clipboard. The `set-clipboard` option controls it and defaults to `external`, which means tmux sends the sequence every time you copy. It works over SSH with no helper program, as long as your terminal emulator supports OSC 52 and allows it. Most current emulators support it, and some allow it only after you enable clipboard access in their settings. See the [tmux Clipboard wiki page](https://github.com/tmux/tmux/wiki/Clipboard) for notes on specific terminals.

The second is a helper program on the machine running tmux. Set `copy-command` (tmux 3.2 and later), and every default copy key pipes the selection to it. On macOS:

```text
set -s copy-command 'pbcopy'
```

On Linux, use `xclip -selection clipboard` under X11 or `wl-copy` under Wayland. A helper works only when tmux runs on the same machine as your screen. For tmux on a remote server, use OSC 52.

## Keep Work Alive Over an Unreliable Link

This section is the main reason to run tmux on a link that can drop, such as a VPN (virtual private network), a hotel network or a satellite connection. It shows how to connect, how to come back, and which settings protect long-running work.

### Reattach After a Dropped Connection

Connect and attach to your working session in one step. The `-t` flag tells SSH to give the remote command a terminal, which tmux needs:

```console
$ ssh -t host.example.com tmux new -A -s work
```

If the connection drops, the SSH server closes your client, but the tmux server and everything in its panes keep running. Run the same command again to reattach. `new -A` attaches to `work` if it exists and creates it if it does not, so the command is safe to repeat.

To check from a new SSH login that the session survived, list the sessions:

```console
$ tmux ls
```

If your old connection is still attached and has frozen, attach with `-d` to detach it as you attach:

```console
$ tmux attach -d -t work
```

### Settings for Long-Running Work

tmux keeps 2,000 lines of history per pane by default, and a long job left overnight produces more than that. Raise the limit in your configuration file:

```text
set -g history-limit 50000
```

In tmux 3.7 and later, a new limit also applies to panes that already exist. Older releases apply it only to panes created after the change.

To keep a complete record of a pane's output on disk, pipe it to a file. Run this from the command prompt (`C-b :`) in the pane you want to record:

```text
pipe-pane -o 'cat >> ~/pane.log'
```

Every line the pane prints from then on is appended to `~/pane.log`. Run the same command again to stop: `-o` opens a pipe only when none is open, so a second run closes it.

tmux waits after an `Escape` byte to see whether it begins a longer key sequence, such as the one an arrow key sends. tmux 3.5 and later default this `escape-time` to 10 milliseconds. Older releases default to 500, which makes `Escape` and arrow keys feel slow in Vim. On an older tmux, set it yourself:

```text
set -sg escape-time 10
```

### tmux Persistence Limitations

tmux keeps your work alive, but it does not keep the SSH connection alive and does not notice quickly when one is dead. Without help, a dead connection can leave your terminal frozen for a long time, because an idle network connection can stay open for hours after the other end is gone. Set `ServerAliveInterval` and `ServerAliveCountMax` on the SSH client as [the SSH manual](/docs/ssh/#save-connection-settings-in-the-client-config) describes, so that a dead link is detected in about 90 seconds and you can reconnect.

tmux does not survive a reboot of the host. Its sessions live in memory. Work that must survive a reboot belongs in a systemd service, which [the Linux and systemd manual](/docs/linux_systemd/) covers.

## Share a Session With Another Person

Two people can watch and drive the same session. This is useful when you pair on an incident or show a colleague how to fix something.

The common case is two people logged in as the same Unix account. The second person attaches to the session that is already running:

```console
$ tmux attach -t work
```

Both clients see the same window, and either person can type. To let the second person look at a different window without moving the first person's view, create a **grouped session**: a second session that shares the same windows but tracks its own current window:

```console
$ tmux new-session -t work -s work-view
```

To let an observer watch a live deploy without being able to type into it, attach read-only:

```console
$ tmux attach -t work -r
```

Sharing across two different Unix accounts takes more care. tmux 3.3 and later keep an access list for the server, managed with the `server-access` command: `server-access -a <user>` adds a user, and `-r` makes that user read-only. The server still creates its socket (the file that clients connect through) so that only its owner can open it. You must change the file system permissions on the socket and its directory yourself before another account can connect with `tmux -S <socket-path> attach`. The tmux manual page warns you to grant this only to trusted users, even read-only. For most pairing, a shared account or a screen share is less work and less risk.

## Drive tmux From a Script

You can control tmux from a script: create sessions, split panes and type commands into them. Use this to rebuild a standard working layout with one command instead of a dozen keystrokes.

Panes are addressed with a **target** of the form `session:window.pane`. For example, `work:main.1` is pane 1 of window `main` in session `work`; with `pane-base-index 1` from the recommended configuration, that is the first pane, and pane 0 does not exist. Any part you leave out means the current or active one. Every pane also has a stable **pane ID**, such as `%3`, that does not change when panes are renumbered, so scripts should prefer it. List the panes of a window with their index and ID:

```console
$ tmux list-panes -t work:main -F '#{pane_index} #{pane_id}'
```

Type a command into a pane and press `Enter`. `send-keys` interprets recognized key names, such as `Enter` and `C-c`, as keys; other arguments become text:

```console
$ tmux send-keys -t work:main.1 'systemctl status app' Enter
```

Send a control key, here `Ctrl-c` to stop whatever is running in the pane:

```console
$ tmux send-keys -t work:main.1 C-c
```

Send text exactly as written, even if it is also a key name, with `-l`:

```console
$ tmux send-keys -t work:main.1 -l 'Enter'
```

This script builds a two-pane layout. It is idempotent: running it a second time attaches to the existing session instead of creating another one. It captures each new pane's ID with `-P -F '#{pane_id}'` and targets those IDs, so it works whatever `pane-base-index` is set to, and it stops if tmux cannot create a pane.

```sh
#!/bin/sh
# dev-layout.sh: create the "work" session once, then attach to it.
if ! tmux has-session -t work 2>/dev/null; then
  first_pane=$(tmux new-session -d -P -F '#{pane_id}' -s work -n main) || exit 1
  second_pane=$(tmux split-window -h -P -F '#{pane_id}' -t "$first_pane") || exit 1
  tmux send-keys -t "$first_pane" 'htop' Enter
  tmux send-keys -t "$second_pane" 'tail -f /var/log/syslog' Enter
fi
exec tmux attach -t work
```

`new-session -d` creates the session without attaching a client, which is what a setup script needs. `has-session` exits with a nonzero status when the session does not exist.

A script can also read what a pane shows, for example to check a command's output. `capture-pane -p` prints the visible screen to standard output. Use a pane index or a pane ID from `tmux list-panes`:

```console
$ tmux capture-pane -p -t work:main.1
```

Capture the pane's whole scrollback history, not only the visible screen, by starting at line `-`:

```console
$ tmux capture-pane -p -S - -t work:main.1
```

## Failure Modes and Fixes

Each entry below is named by what you see. Each gives the likely causes, the command that tells them apart, and the fix.

### Attach Fails With `no server running` or `error connecting`

Symptom: `tmux attach` or `tmux ls` fails with `error connecting to /tmp/tmux-1000/default (No such file or directory)` or `no server running on /tmp/tmux-1000/default`.

Each tmux server listens on a Unix socket under `/tmp/tmux-<uid>/`, or under `$TMUX_TMPDIR` when that variable is set. The causes, most likely first:

1. No server is running, because the host rebooted or the last session ended.
2. You are a different user than the one who started the server, for example because you ran `sudo tmux` or switched accounts with `su`.
3. The server was started with a custom socket (`-L <name>` or `-S <path>`).

List the sockets that exist for your user:

```console
$ ls -la /tmp/tmux-$(id -u)/
```

A missing default socket does not prove that the server exited: the server may use a custom socket path, or its socket file may have been deleted. Check for a tmux server process running as you:

```console
$ ps -u "$(id -u)" -o pid=,args= | grep '[t]mux'
```

If you have positively identified your running server and its socket was removed, recreate any missing parent directory with its original permissions (`700`), then send `SIGUSR1` to that server's process ID so it recreates the socket:

```console
$ kill -USR1 <server-pid>
```

If no server process exists, the server has exited and its sessions cannot be reattached. Start a new one with `tmux new -s work`. If the server belongs to another account, attach as that account. If you find a socket with another name, attach to it explicitly:

```console
$ tmux -L <socket-name> attach
```

### Sessions Are Gone After You Log Out

Symptom: you detach, log out of SSH, log back in, and `tmux ls` reports no server.

Causes, most likely first:

1. **systemd-logind stopped it.** systemd-logind is the systemd service that tracks user logins. When `KillUserProcesses=yes` is set in `logind.conf`, logind kills every process in your login session when you log out, including the tmux server. The upstream systemd default is `yes`, and many distributions ship it set to `no`.
2. **The host rebooted**, or the kernel killed the server because memory ran out. Check `uptime` and `journalctl -k | grep -i oom`.
3. **The session was set to end on detach** with the `destroy-unattached` option.

Check the logind setting, including drop-in files:

```console
$ systemd-analyze cat-config systemd/logind.conf | grep -i KillUserProcesses
```

If it is `yes`, start tmux in its own scope (a systemd group of processes) outside your login session, so logout does not kill it:

```console
$ systemd-run --scope --user tmux new -s work
```

That scope belongs to your systemd user manager, which also stops at logout unless **lingering** is on for your account. Lingering keeps your user manager running when you are not logged in. Turn it on. On most systems, your own account needs no `sudo` for this:

```console
$ loginctl enable-linger
```

### tmux Refuses to Start Inside tmux

Symptom: running `tmux` inside a tmux pane prints `sessions should be nested with care, unset $TMUX to force` and exits.

You are already inside tmux, and the `TMUX` environment variable says so. Usually you meant to switch sessions, not start one inside another. Switch with `C-b s`, or from the command line:

```console
$ tmux switch-client -t deploy
```

When you do want tmux inside tmux, typically on a remote host you reached from a local tmux, it works over SSH with no change, because SSH does not pass `TMUX` to the remote shell. Keys go to the outer tmux first: press `C-b C-b` to send one `C-b` to the inner tmux, then press the command key.

### Remote tmux Exits With `missing or unsuitable terminal`

Symptom: `tmux` on a remote host exits with `open terminal failed: missing or unsuitable terminal: xterm-kitty` (or `xterm-ghostty`, `alacritty`, `wezterm`).

Your local terminal emulator set `TERM` to its own name. The remote host has no terminfo entry for that name. Terminfo is the database that describes what each terminal type can do. Confirm what you are sending:

```console
$ echo $TERM
```

Install the emulator's terminfo entry on the remote host (most emulators document a one-line way to copy it), or connect with a generic value for this one connection:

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

### A Setting in Your Configuration File Has No Effect

Symptom: you add a line to `~/.tmux.conf`, attach again, and nothing changes.

Causes, most likely first:

1. **The server was already running.** tmux reads the file only when the server starts, and detaching and attaching again does not restart it.
2. **A line in the file has an error.** One syntax error or unknown command stops tmux from running any line of that file, not only the broken one.
3. **Another file overrides it.** tmux also reads `/etc/tmux.conf` and every user file listed in [Configure tmux](#configure-tmux), and a later file wins.
4. **The option applies only to new panes or windows**, such as `default-terminal`, or `history-limit` before tmux 3.7.

Reload the file and watch for an error message:

```console
$ tmux source-file ~/.tmux.conf
```

Then check the value the server is using:

```console
$ tmux show-options -g history-limit
```

If the value is still old, look for the same option in the other configuration files. For an option that affects only new panes, open a new window to test it.

### Colors Look Wrong Inside tmux

Symptom: an editor or tool shows correct colors outside tmux and faded or missing colors inside it.

Inside tmux, programs see the terminal type set in `default-terminal`, not your emulator's. Check what they see:

```console
$ echo $TERM
```

If the value is `screen`, programs assume 8 colors. Set a 256-color type in your configuration file:

```text
set -g default-terminal "tmux-256color"
```

24-bit color is a separate capability. Tell tmux that your outer terminal supports it, and replace `xterm-256color` with the value of `TERM` outside tmux:

```text
set -as terminal-features ",xterm-256color:RGB"
```

`default-terminal` applies to windows and panes created after it is set, so you do not need to restart the server. Reload the configuration with `tmux source-file ~/.tmux.conf`, then create a new window or pane and check its `TERM` with `echo $TERM`. Existing shells keep their current environment. If the host has no `tmux-256color` terminfo entry, which is common on older systems, use `screen-256color` instead.

### The Mouse Wheel Scrolls Shell History Instead of Output

Symptom: you scroll the mouse wheel inside tmux and the shell steps through earlier commands instead of showing earlier output.

Mouse support is off, so tmux does not receive the wheel. Some terminal emulators turn the wheel into `Up` and `Down` arrow keys while a full-screen program such as tmux runs, and the shell reads those keys as history commands. Check the setting:

```console
$ tmux show-options -g mouse
```

If it is `off`, add `set -g mouse on` to your configuration file and reload it. Without the mouse, use copy mode (`C-b [`) to scroll.

### You Cannot Select Text With the Mouse

Symptom: with mouse support on, dragging the mouse selects text in tmux copy mode, and your terminal emulator's own copy command does not copy it.

When mouse support is on, tmux receives the mouse events instead of your terminal emulator. You have two options:

1. Let tmux copy: drag to select, release the button, and the selection goes to a paste buffer and, through OSC 52, to the system clipboard. See [Send a Copy to the System Clipboard](#send-a-copy-to-the-system-clipboard).
2. Bypass tmux: most terminal emulators pass the mouse to their own selection while you hold a modifier key, often `Shift`. Check your emulator's documentation for the key it uses.

### A Pane Stops Responding or Shows Garbage

Symptom: a pane ignores typing, or fills with strange characters after you printed a binary file.

Causes, most likely first:

1. **You pressed `Ctrl-s`**, which pauses terminal output. This is called XOFF flow control. Press `Ctrl-q` to resume output.
2. **Binary output corrupted the terminal state.** Type `reset` and press `Enter`, even if you cannot see what you type.
3. **The program in the pane is hung.** Send it an interrupt from another pane or from a shell outside tmux.

Send the interrupt:

```console
$ tmux send-keys -t work:main.1 C-c
```

If the program still does not respond, kill the pane. This stops the program in it, and any unsaved work in that program is lost:

```console
$ tmux kill-pane -t work:main.1
```

### Copy Mode Does Not Reach the System Clipboard

Symptom: you copy in tmux and `C-b ]` pastes the text, but pasting into another application gives you something else.

Check whether tmux is sending OSC 52 to your terminal:

```console
$ tmux show-options -s set-clipboard
```

If it is `external` or `on`, check that tmux knows your terminal can receive clipboard data, which it records as the `Ms` capability:

```console
$ tmux info | grep Ms:
```

If the line shows `[missing]`, add the `clipboard` feature for your outer terminal's `TERM` with `set -as terminal-features ',<outer-term>:clipboard'`, as the [tmux Clipboard wiki page](https://github.com/tmux/tmux/wiki/Clipboard) describes. If it shows an escape string, the capability is present and the emulator is refusing or ignoring OSC 52: enable clipboard access in the emulator's settings, or set `copy-command` to a local helper as [Send a Copy to the System Clipboard](#send-a-copy-to-the-system-clipboard) shows. If it is `off`, set it back to `external`.

### The Window Is Smaller Than the Terminal, Bordered by Dots

Symptom: after you attach, part of your terminal is filled with dots and the panes do not use the full screen.

Another client is attached to the same session with a smaller terminal, and the window size follows that client. By default, tmux sizes each window to the most recently active client (`window-size latest`, the default since tmux 3.1). A configuration that sets `window-size smallest` or `aggressive-resize` changes that. List the attached clients and their sizes:

```console
$ tmux list-clients
```

The other client is usually an old connection of your own. Detach every other client as you attach:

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
| `q` | Show pane numbers |
| `z` | Zoom or unzoom the pane |
| `!` | Move the pane into its own window |
| `x` | Kill the pane |
| `Ctrl`+arrow / `Alt`+arrow | Resize the pane by 1 or 5 cells |
| `Space` | Next preset layout |
| `[` | Enter copy mode |
| `]` | Paste the most recent buffer |
| `:` | Command prompt |
| `?` | List every key binding |
| `/` | Describe one key |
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
| Kill a hung pane | `tmux kill-pane -t <target>` |
| Reload the configuration file | `tmux source-file ~/.tmux.conf` |
| Show an option | `tmux show-options -g <option>` |

Commands for the command prompt (`C-b :`):

| Task | Command |
| --- | --- |
| Type into every pane at once | `setw synchronize-panes on` |
| Log a pane's output to a file | `pipe-pane -o 'cat >> ~/pane.log'` |

Settings:

| Setting | Purpose | Default in 3.8 |
| --- | --- | --- |
| `history-limit` | Lines of scrollback per pane | 2000 |
| `escape-time` | Wait after `Escape`, in milliseconds | 10 (500 before 3.5) |
| `mouse` | Mouse selection, resize and scroll | on (off before 3.8) |
| `mode-keys` | Copy mode keys | emacs, or vi when `VISUAL` or `EDITOR` contains `vi` |
| `prefix` | The prefix key | `C-b` |
| `set-clipboard` | Send copies to the terminal by OSC 52 | external |
| `copy-command` | Helper program that receives copies | empty |
| `default-terminal` | `TERM` inside panes | set at build time, often `tmux-256color` |
| `window-size` | How window size follows clients | latest |

## Sources

- [tmux manual page](https://man.openbsd.org/tmux): commands, flags, options, default key tables, configuration file loading, `pipe-pane`, `synchronize-panes` and the `server-access` warning.
- [tmux CHANGES](https://github.com/tmux/tmux/blob/master/CHANGES): when defaults changed (`escape-time` in 3.5, `mouse` in 3.8, `window-size latest` in 3.1), when configuration file paths were added (3.1 and 3.2), and the floating pane and switcher additions in 3.7 and 3.8.
- [tmux releases](https://github.com/tmux/tmux/releases): the 3.8 and 3.8a release dates.
- [tmux source, tag 3.8a](https://github.com/tmux/tmux/tree/3.8a): default key bindings (`key-bindings.c`), option defaults (`options-table.c`) and the configuration file search path (`Makefile.am`).
- [tmux wiki: Getting Started](https://github.com/tmux/tmux/wiki/Getting-Started): sessions, windows, panes, copy mode and configuration file locations.
- [tmux wiki: Clipboard](https://github.com/tmux/tmux/wiki/Clipboard): OSC 52, `set-clipboard`, `copy-command` and terminal support.
- [tmux wiki: FAQ](https://github.com/tmux/tmux/wiki/FAQ): `TERM`, colors and escape delay questions.
- [logind.conf(5)](https://www.freedesktop.org/software/systemd/man/latest/logind.conf.html): `KillUserProcesses` and its effect on tmux.
- [systemd-run(1)](https://www.freedesktop.org/software/systemd/man/latest/systemd-run.html): running a multiplexer in its own scope, and lingering.
