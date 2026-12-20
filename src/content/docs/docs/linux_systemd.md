---
title: "Linux and systemd Field Manual"
description: "Read host state, run services and timers with systemd, query the journal, and triage disks, memory, and processes on Debian, Ubuntu, RHEL, and Fedora."
sidebar:
  label: "Linux and systemd"
  order: 117
---

Download the [Linux and systemd PDF](/field-manuals/linux_systemd.pdf) for offline use, the [EPUB](/field-manuals/epub/linux_systemd.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#linux-and-systemd-field-manual).

## About This Manual

This manual covers day-to-day administration of a Linux host that runs systemd: reading system state, running services and timers, querying the journal, and working with processes, disks, users, packages, and performance counters. It is for an engineer who can use a shell and now has to keep a server healthy. Shell syntax and the text tools you pipe these commands into live in [the Shell and Coreutils manual](/docs/shell_coreutils/); locking a host down lives in [the Linux Hardening manual](/docs/linux_hardening/); network diagnosis beyond the basics lives in [the Networking manual](/docs/networking/). If a host is in trouble now, run [Quick Host Health Checks](#quick-host-health-checks) and then go to [Failure Modes and Fixes](#failure-modes-and-fixes). To run your own program as a service, read [Write a Service Unit](#write-a-service-unit).

It covers the two distribution families you meet in the field. **Debian and Ubuntu** (Debian 13, Ubuntu 24.04 LTS and 26.04 LTS, where LTS means a long-term support release) use the apt and dpkg package tools; **Red Hat Enterprise Linux (RHEL) and Fedora** (RHEL 9 and 10, current Fedora) use dnf and rpm. Those releases ship systemd 252 (RHEL 9), 255 (Ubuntu 24.04), 257 (Debian 13 and RHEL 10), and 259 (Ubuntu 26.04); the current upstream release line is systemd 262. Every command here works on systemd 252 and later. Commands and defaults were checked against the systemd manual pages, the util-linux and procps manual pages, and the distribution release notes on 2026-12-09. Placeholders sit in angle brackets, and commands that need root are shown with `sudo`.

## Purpose and Scope

A Linux server is the kernel plus a user space: the programs, libraries, and configuration that a distribution packages around it. Every running program is a **process**, and the kernel gives each one a number, its process ID (PID). On every mainstream distribution, the first program the kernel starts (PID 1) is **systemd**. It brings the machine up, starts every service in dependency order, restarts the ones that crash, and stops them cleanly at shutdown.

systemd describes everything it manages as a **unit**, defined in a small text file. The unit types you use most:

| Unit Type | What It Manages | Example |
| --- | --- | --- |
| `.service` | A process or a one-time job | `sshd.service` |
| `.timer` | A schedule that starts a service | `logrotate.timer` |
| `.mount` | A mounted filesystem | `var-lib-data.mount` |
| `.socket` | A listening socket that starts a service on first connection | `docker.socket` |
| `.target` | A named group of units, used as a boot milestone | `multi-user.target` |

Packages install unit files under `/usr/lib/systemd/system/` (or `/lib/systemd/system/` on older Debian layouts). Your own units and overrides go under `/etc/systemd/system/`, which takes precedence. A **drop-in** is a small file in `/etc/systemd/system/<unit>.d/` that changes only the settings it names, so a package upgrade never overwrites your change. For example, a drop-in that contains only `Restart=always` changes the restart policy and leaves the rest of the packaged unit as it is.

systemd starts each service inside its own **control group** (cgroup), a kernel grouping of processes. The control group lets systemd find every process a service started, stop all of them together, and limit the memory or CPU they use as a group.

Two more systemd components appear throughout. **journald** collects log output from every unit and the kernel into one indexed store, which you read with `journalctl`. **systemctl** is the command that starts, stops, and inspects units. The figure below shows how these parts work together when you start one service. When a host misbehaves, start with the state checks in the next section; the cross-layer method for deciding where to look lives in [the Platform Triage manual](/docs/platform_triage/).

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/linux_systemd-light.svg" alt="How systemd runs one service. 1: you run systemctl start, which asks systemd, PID 1, to start the unit. 2: systemd works from the unit file it loaded, where your files and drop-ins under /etc/systemd/system override the packaged ones under /usr/lib/systemd/system. 3: systemd starts the service's processes inside the service's own control group, and restarts them if the unit says so. 4: the service's standard output and standard error go to journald, which also collects kernel messages into one indexed store. 5: you read that store with journalctl. After you change a unit file by hand, run systemctl daemon-reload so systemd reads it again. Stopping the service ends every process in its control group." width="760" height="376" loading="lazy" />
  <img class="fig-d" src="/diagrams/linux_systemd-dark.svg" alt="" aria-hidden="true" width="760" height="376" loading="lazy" />
  <figcaption>You never start a service process yourself: systemctl asks systemd, systemd starts the process in its own control group, and the output lands in the journal you read with journalctl. Files under /etc override the packaged unit files.</figcaption>
</figure>

## Quick Host Health Checks

These checks tell you within a minute whether the host is short of CPU, memory, or disk. Run them before you touch any service.

Print uptime and load averages:

```console
$ uptime
```

The three numbers are the load averaged over 1, 5, and 15 minutes: the count of processes running, waiting for CPU, or waiting in uninterruptible disk I/O. Load is not a percentage. Compare it with the CPU count that `nproc` prints. A sustained load above four on a host where `nproc` prints 4 warrants investigation, but load alone cannot count the processes waiting for CPU, because it is a time average that also includes tasks blocked on I/O. Compare the run queue, CPU utilization and blocked tasks in the `vmstat` output shown below to tell CPU contention from I/O waits. High load with idle CPUs usually points at storage.

Print memory in human units:

```console
$ free -h
```

Read the `available` column, not `free`. Linux uses spare RAM as **page cache** (copies of recently read file data) and gives it back on demand, so a low `free` value is normal. **Swap** is disk space the kernel uses as overflow memory, and it is much slower than RAM. Low `available` together with growing swap use is real memory pressure.

Print filesystem usage in human units:

```console
$ df -h
```

Print inode usage. An **inode** is the record that describes one file, and every file uses one. A filesystem can run out of inodes while it still has free bytes:

```console
$ df -i
```

Watch processes live:

```console
$ top
```

The `top` keys to know: `1` shows per-CPU rows, `M` sorts by memory, `P` sorts by CPU, `c` shows full command lines, `k` kills a PID, and `q` quits. In `htop` (a separate package), `F6` picks the sort column, `F5` shows the process tree, and `F4` filters by name.

Print five samples of memory, swap, I/O, and CPU counters, one second apart:

```console
$ vmstat 1 5
```

The first line reports averages since boot; the lines after it show the current rate. [Find Why the Host Is Slow](#find-why-the-host-is-slow) explains which columns to read.

## Control Units With `systemctl`

With the host's resources checked, move to the services themselves. `systemctl` changes and reports unit state. Commands that only read state run without `sudo`.

Show one unit's state, recent log lines, and the processes in its control group:

```console
$ systemctl status <unit>
```

Two lines of that output answer most questions. The `Loaded:` line shows the unit file's path and whether the unit is enabled at boot. The `Active:` line shows what the unit is doing now:

| `Active:` Value | Meaning |
| --- | --- |
| `active (running)` | The service process is running |
| `active (exited)` | The process finished successfully and the unit has `RemainAfterExit=yes`, so it stays marked active |
| `inactive (dead)` | The unit is stopped |
| `activating (auto-restart)` | The process exited and systemd waits to restart it |
| `failed` | The process exited with an error, or systemd stopped restarting it |

**Enabled** and **started** are separate states. Enabling a unit hooks it into the boot sequence by creating a link under `/etc/systemd/system/<target>.wants/`; it does not start anything now. Starting a unit runs it now; it does not arrange any future activation. A unit that is not enabled can still start after a reboot when another unit, a socket, a timer or a manual request activates it.

Start a unit now:

```console
$ sudo systemctl start <unit>
```

Stop it:

```console
$ sudo systemctl stop <unit>
```

Restart it:

```console
$ sudo systemctl restart <unit>
```

Reload its configuration without a restart, where the service supports it:

```console
$ sudo systemctl reload <unit>
```

Enable a unit at boot and start it now, in one command:

```console
$ sudo systemctl enable --now <unit>
```

Remove a unit's enablement links and stop it now. Other units, sockets or timers can still activate it, so inspect those activation paths, or mask the unit, when it must stay stopped:

```console
$ sudo systemctl disable --now <unit>
```

Check whether a unit is enabled, without the rest of the status output:

```console
$ systemctl is-enabled <unit>
```

Check whether a unit is running now. It prints `active`, `inactive` or `failed`, and exits 0 only when the unit is active, so scripts and health checks can test it without parsing `status` output:

```console
$ systemctl is-active <unit>
```

List every unit that starts at boot. On a new or inherited host, this is the fastest inventory of what the machine runs:

```console
$ systemctl list-unit-files --state=enabled
```

Print selected properties of a unit, one per line. `NRestarts` counts how often systemd restarted the service since it was last started by hand, and `Result` names why it last stopped, such as `exit-code`, `signal` or `start-limit-hit`:

```console
$ systemctl show <unit> -p ActiveState -p SubState -p Result -p NRestarts
```

Show the units this unit pulls in, as a tree. Read it when a service starts something you did not expect, or waits on a unit that never comes up:

```console
$ systemctl list-dependencies <unit>
```

List every unit in the failed state:

```console
$ systemctl list-units --failed
```

Print a unit file plus every drop-in that modifies it, with their paths:

```console
$ systemctl cat <unit>
```

Change a unit by creating a drop-in, never by editing the packaged file:

```console
$ sudo systemctl edit <unit>
```

That opens an editor on `/etc/systemd/system/<unit>.d/override.conf`. Only the settings you write there override the original, and systemctl reloads the unit definitions when you save, so a restart applies the change. `--full` copies the whole unit file to `/etc/systemd/system/` for you to replace instead.

When you change unit files by any other means (a configuration management tool, a copy, a text editor), tell systemd to read them again:

```console
$ sudo systemctl daemon-reload
```

List the systemd unit and configuration files that override, extend or mask packaged ones. On a host someone else built, this shows the local systemd changes in one list:

```console
$ systemd-delta
```

:::caution
`revert` deletes the drop-ins and full copies of the unit that you or `systemctl edit` created, and unmasks it. Save any override you still need before you run it.
:::

Return a unit to its packaged definition, removing your drop-ins and overrides. Run `sudo systemctl daemon-reload` and restart the unit afterward:

```console
$ sudo systemctl revert <unit>
```

**Masking** a unit links it to `/dev/null`, so systemd cannot load it. Use it to keep a unit from starting even when another unit depends on it.

:::caution
Nothing can start a masked unit, not a dependency, not a manual `start`, until you unmask it. A forgotten mask is a common reason a service "will not start" with no error in its own log.
:::

Prevent a unit from ever starting:

```console
$ sudo systemctl mask <unit>
```

Undo the mask:

```console
$ sudo systemctl unmask <unit>
```

## Write a Service Unit

To run your own program as a service, you write a unit file. It tells systemd what to run, as which user, and what to do when the program exits.

A minimal long-running service:

```ini
# /etc/systemd/system/app.service
[Unit]
Description=Example application
After=network-online.target
Wants=network-online.target

[Service]
User=app
ExecStart=/usr/local/bin/app --config /etc/app/app.conf
Restart=on-failure
RestartSec=5s

[Install]
WantedBy=multi-user.target
```

What each setting does:

- `Wants=` pulls `network-online.target` into the boot, and `After=` starts the service only after that target is reached, so the network is configured first. `After=` alone sets the order but does not pull the target in.
- `User=` runs the process as an unprivileged account instead of root.
- `ExecStart=` names the program to run. Use an absolute path for clarity; a bare executable name is also resolved through systemd's search path, but a relative path containing slashes is not accepted. systemd does not run your login shell, so pipes, redirection, and `$VAR` expansion from your shell do not apply.
- `Restart=on-failure` restarts the process after an unsuccessful exit code, an abnormal signal, or a timeout. For a long-running service, `SIGHUP`, `SIGINT`, `SIGTERM` and `SIGPIPE` count as clean exits by default and do not trigger a restart. The default is `Restart=no`.
- `WantedBy=multi-user.target` names the target that `enable` links the unit into, so it starts at boot.

To pass settings to the program, set variables with `Environment=NAME=value` or read them from a file with `EnvironmentFile=/etc/app/app.env`. `ExecStart=` can then use them as `${NAME}`, which systemd replaces with the variable's exact value. Only variables that the unit sets are available; the variables in your login shell are not.

`Type=` tells systemd when the service counts as started. You can leave it out for most programs that stay in the foreground; the default is `simple`.

| `Type=` | The Service Counts as Started When | Use It For |
| --- | --- | --- |
| `simple` (default) | systemd has created the process | Programs that stay in the foreground |
| `exec` | The program file has been executed | Same as `simple`, but a missing or broken binary fails the start |
| `notify` | The program sends a `READY=1` message to systemd | Programs written to report readiness |
| `forking` | The first process exits after it puts the daemon in the background | Older daemons that background themselves |
| `oneshot` | The process has finished | Jobs that run once and exit |

Match the type to the program. If a program puts itself in the background but the unit uses `simple`, systemd sees the first process exit, treats the service as stopped, and stops the processes left in its control group.

Restarts are rate-limited. By default, a unit that starts more than 5 times within 10 seconds (`StartLimitBurst=` and `StartLimitIntervalSec=`) stops being restarted and enters the failed state with the result `start-limit-hit`.

Check the file for errors before you load it:

```console
$ systemd-analyze verify /etc/systemd/system/app.service
```

Load the new file:

```console
$ sudo systemctl daemon-reload
```

Enable and start it:

```console
$ sudo systemctl enable --now app.service
```

## Read the Journal

Every service you start writes its output to the journal, so this is where you go next when a unit misbehaves. `journalctl` reads it; you need `sudo` or membership in the `systemd-journal` or `adm` group to read other users' and system entries.

Read one unit's log, oldest first:

```console
$ journalctl -u <unit>
```

Jump to the end of one unit's log, with explanation text added to known messages. This is the command `systemctl` suggests when a start fails:

```console
$ journalctl -xeu <unit>
```

Read the last 100 lines and follow new ones:

```console
$ journalctl -u <unit> -n 100 -f
```

Limit by time. `--since` and `--until` take timestamps, the words `yesterday`, `today`, and `now`, or relative times such as `-15min`:

```console
$ journalctl -u <unit> --since "2026-12-08 06:00" --until "2026-12-08 09:00"
```

Read several units interleaved in time order, over the last hour. Repeat `-u` once per unit; this is how you see a client and the service it talks to side by side:

```console
$ journalctl -u <unit> -u <other-unit> --since "-1h"
```

Print only the message text, without the timestamp, host and process columns. Use it when you pipe the log into `grep` or save it for a bug report; `--no-pager` stops `journalctl` from opening a pager:

```console
$ journalctl -u <unit> -o cat --no-pager
```

Show warnings and anything more severe, across every unit:

```console
$ journalctl -p warning
```

Priorities run from `emerg` (0) to `debug` (7). A single level shows that level and everything more severe, so `-p err` shows `err`, `crit`, `alert`, and `emerg`.

Read the current boot only:

```console
$ journalctl -b
```

Read the previous boot, which is where evidence of a crash or unexpected reboot lives:

```console
$ journalctl -b -1
```

Read the previous boot's kernel warnings and errors. After an unexpected reboot, this shows storage errors, out-of-memory kills and hung tasks from the minutes before the machine went down:

```console
$ journalctl -b -1 -k -p warning
```

List the boots the journal holds:

```console
$ journalctl --list-boots
```

The number of listed boots alone does not identify the storage mode: a new machine has one boot, and older entries can expire or be vacuumed. If earlier boots you expect are missing, check the effective `Storage=` setting, whether journal files sit in `/run/log/journal/` (memory, lost at reboot) or `/var/log/journal/`, the retention limits, and your permission to read them. To keep logs across reboots, set `Storage=persistent` in a journald drop-in (shown at the end of this section) so logs land in `/var/log/journal/`. The default depends on the systemd release and on how the distribution built it: either `persistent`, or `auto`, which persists only when `/var/log/journal/` exists. Set it explicitly so you know which one applies.

Read kernel messages only, the journal's equivalent of `dmesg` (it implies the current boot):

```console
$ journalctl -k
```

Search messages with a regular expression; an all-lowercase pattern matches case-insensitively:

```console
$ journalctl -u <unit> -g 'timeout|refused'
```

Show how much disk the journal uses:

```console
$ journalctl --disk-usage
```

:::caution
Vacuuming permanently deletes the oldest log entries. Keep any evidence you still need before you run it.
:::

Archive the active journal files and then shrink the journal to a size cap. Vacuuming removes only archived files, which is why `--rotate` comes first:

```console
$ sudo journalctl --rotate --vacuum-size=500M
```

Delete entries older than a cutoff instead:

```console
$ sudo journalctl --rotate --vacuum-time=2weeks
```

To make a cap permanent, write a drop-in such as `/etc/systemd/journald.conf.d/size.conf`:

```ini
[Journal]
Storage=persistent
SystemMaxUse=500M
```

Then restart journald:

```console
$ sudo systemctl restart systemd-journald
```

Without `SystemMaxUse=`, the journal may use up to 10 percent of its filesystem, capped at 4 GB.

## Read Kernel Messages and Classic Log Files

The journal holds most logs, but the kernel ring buffer and a few classic files still matter. The **kernel ring buffer** is a fixed-size area of memory where the kernel writes its own messages. Hardware errors, out-of-memory (OOM) kills, and filesystem faults land here.

Read the kernel ring buffer with human-readable timestamps:

```console
$ sudo dmesg -T
```

Follow new kernel messages live:

```console
$ sudo dmesg -TW
```

Files such as `syslog`, `messages`, `auth.log` and `secure` under `/var/log` usually come from a syslog daemon such as rsyslog. Debian stopped installing rsyslog by default in Debian 12, so a fresh Debian host has the journal and no `/var/log/syslog`. Package managers and other applications can write their own files directly even when no syslog daemon runs, so check the owning program's logging configuration as well as the journal. The common files:

| Path | Holds |
| --- | --- |
| `/var/log/syslog`, `/var/log/messages` | General system log, from syslog (Debian family, RHEL family) |
| `/var/log/auth.log`, `/var/log/secure` | Logins, sudo, ssh, from syslog (Debian family, RHEL family) |
| `/var/log/kern.log` | Kernel messages, from syslog (Debian family) |
| `/var/log/dpkg.log`, `/var/log/apt/` | Package operations, written by dpkg and apt themselves (Debian family) |
| `/var/log/dnf.log` | Package operations, written by dnf itself (RHEL family) |

Minimal and container images often run with no syslog daemon at all; the journal, or the container runtime's log, is then the only log. Shipping logs off the host belongs to [the Fluent Bit manual](/docs/fluent_bit/).

## Schedule Jobs With Timers

With services and logs covered, the next job is to run work on a schedule. Timers are systemd's replacement for cron entries. A timer is a pair of units: the `.timer` schedules, and a `.service` with the same name does the work. Because the job is a normal service, its output lands in the journal and its failures show in `systemctl list-units --failed`.

List timers, when each last ran, and when each fires next:

```console
$ systemctl list-timers --all
```

`OnCalendar=` takes a calendar expression in the form `DayOfWeek Year-Month-Day Hour:Minute:Second`, where `*` matches any value. Common forms:

| Expression | Fires |
| --- | --- |
| `hourly` | At the start of every hour |
| `daily` | Every day at midnight |
| `*-*-* 02:15:00` | Every day at 02:15 |
| `Mon *-*-* 02:00:00` | Every Monday at 02:00 |
| `Mon..Fri *-*-* 08:00:00` | Weekdays at 08:00 |
| `*:0/15` | Every 15 minutes |

Check a calendar expression and see its next trigger time:

```console
$ systemd-analyze calendar "Mon *-*-* 02:00:00"
```

A minimal nightly job starts with the service that does the work. `Type=oneshot` means the job runs to completion and exits:

```ini
# /etc/systemd/system/refresh-cache.service
[Unit]
Description=Refresh the application cache

[Service]
Type=oneshot
ExecStart=/usr/local/bin/refresh_cache
```

The timer that schedules it:

```ini
# /etc/systemd/system/refresh-cache.timer
[Unit]
Description=Nightly cache refresh

[Timer]
OnCalendar=*-*-* 02:15:00
Persistent=true

[Install]
WantedBy=timers.target
```

`Persistent=true` records the last run on disk. If the machine was off at 02:15, the job runs as soon as the timer starts again, normally at the next boot. Plain cron skips the missed run.

Load the new files:

```console
$ sudo systemctl daemon-reload
```

Enable and start the timer (not the service):

```console
$ sudo systemctl enable --now refresh-cache.timer
```

Read the job's output later through the service unit:

```console
$ journalctl -u refresh-cache.service
```

## Run One-Off Jobs as Transient Units

Not every job deserves a unit file. `systemd-run` starts a command as a **transient unit**: a service or timer that systemd creates on the spot and forgets once it stops. The job still gets its own control group, its output goes to the journal, and it keeps running after you log out, which a command started with `&` or `nohup` in an SSH session does not reliably do.

Run a long job, such as a packet capture, as a named service that systemd stops after 12 hours. `-p` sets any service property, and `RuntimeMaxSec=` is the time limit:

```console
$ sudo systemd-run --unit=<name> -p RuntimeMaxSec=12h <command>
```

Check that it runs, and read its output, through the name you gave it:

```console
$ systemctl status <name>
```

Stop it early:

```console
$ sudo systemctl stop <name>
```

A transient unit that failed stays loaded, so its name stays taken and a second `systemd-run --unit=<name>` fails. Clear it before you reuse the name:

```console
$ sudo systemctl reset-failed <name>
```

### Arm an Automatic Rollback Before a Risky Change

A change to the network, the firewall or the SSH server can cut off the session you make it through. Before you apply it, start a timer that undoes the change unless you cancel it. If you lock yourself out, you wait five minutes instead of driving to the machine.

First save the files you are about to change, and write a small script, here `/usr/local/sbin/rollback.sh`, that copies the saved versions back and reapplies them. Then arm the timer. `--on-active=5min` creates a transient timer, `rollback.timer`, that runs the script once as `rollback.service` five minutes from now:

```console
$ sudo systemd-run --on-active=5min --unit=rollback /usr/local/sbin/rollback.sh
```

Confirm the timer is waiting and when it fires:

```console
$ systemctl list-timers rollback.timer
```

Make your change. If you can still connect and the change works, cancel the rollback by stopping the timer:

```console
$ sudo systemctl stop rollback.timer
```

If you lose the session, the timer runs the script and the old configuration returns. Reconnect, then read what the rollback did with `journalctl -u rollback.service`. On hosts configured with netplan, `sudo netplan try` gives you the same protection for network changes: it applies the new configuration and reverts it unless you confirm within 120 seconds.

## Remove a Service and Everything It Left Behind

Uninstalling a product rarely removes every trace. Unit files copied by hand, masked units, failed units and leftover configuration all survive, and they confuse the next person who reads `systemctl list-units --failed`. Work through the removal in this order.

List every unit file whose name matches the product, enabled or not:

```console
$ systemctl list-unit-files '<pattern>*'
```

Stop each one and remove its boot links:

```console
$ sudo systemctl disable --now <unit>
```

Find which file defines the unit; the first line of `systemctl cat <unit>` prints its path. Ask the package manager which package owns that file on Debian and Ubuntu:

```console
$ dpkg -S /usr/lib/systemd/system/<unit>
```

On older Debian and Ubuntu releases, packages installed unit files under `/lib/systemd/system/`; if `dpkg -S` finds no owner, try that path. On RHEL and Fedora, ask rpm instead:

```console
$ rpm -qf /usr/lib/systemd/system/<unit>
```

Remove a package together with its configuration files on Debian and Ubuntu. `purge` deletes the configuration that `remove` keeps:

```console
$ sudo apt purge <package>
```

On RHEL and Fedora, remove the package with dnf; rpm keeps changed configuration files as `.rpmsave` copies:

```console
$ sudo dnf remove <package>
```

A unit that no package owns was copied in by hand or by a script, usually into `/etc/systemd/system/`.

:::caution
The next command deletes the unit file. Confirm with `systemctl cat` that the file belongs to the product you are removing.
:::

Delete a hand-installed unit file:

```console
$ sudo rm /etc/systemd/system/<unit>
```

Tell systemd the files are gone:

```console
$ sudo systemctl daemon-reload
```

Clear the failure records the removed units left:

```console
$ sudo systemctl reset-failed
```

Confirm that nothing matching the product is still loaded, active or failed:

```console
$ systemctl list-units --all '<pattern>*'
```

On Debian and Ubuntu, packages removed without `purge` stay listed with the state `rc` (removed, configuration files remain). List them:

```console
$ dpkg -l | grep '^rc'
```

## Inspect and Control Processes

A service is one or more processes. When the journal is not enough, look at the processes directly: what is running, who owns it, and what it holds open. Background jobs in your own shell (`&`, `jobs`, `fg`) are covered in the job control section of [the Shell and Coreutils manual](/docs/shell_coreutils/).

List every process with owner, CPU, memory, and command:

```console
$ ps aux
```

Pick your own columns and sort by CPU. This is the form to memorize:

```console
$ ps -eo pid,ppid,user,%cpu,%mem,etime,cmd --sort=-%cpu | head -15
```

Find PIDs whose full command line matches a pattern:

```console
$ pgrep -af '<pattern>'
```

Kill by the same match. Run the `pgrep` first to see which processes match:

```console
$ pkill -f '<pattern>'
```

Send a specific signal to a PID:

```console
$ kill -TERM <pid>
```

A **signal** is a numbered message the kernel delivers to a process. The ones you send by hand:

| Signal | Use |
| --- | --- |
| `TERM` (15) | Asks the process to shut down cleanly; the default, always try it first |
| `KILL` (9) | Cannot be caught and no cleanup runs; use it only when `TERM` fails |
| `HUP` (1) | Many daemons re-read configuration on it |
| `USR1`, `USR2` | Daemon-defined actions, such as reopening log files |
| `STOP`, `CONT` | Freeze and resume without terminating |

For a systemd service, prefer `systemctl stop` over a bare `kill`, so systemd knows the stop was intended and does not restart the process.

Start a command at lower CPU priority. Higher `nice` values mean lower priority, from -20 (highest) to 19 (lowest):

```console
$ nice -n 10 <command>
```

Lower the CPU priority of a running process:

```console
$ sudo renice -n 10 -p <pid>
```

Lower a process's disk I/O priority to the lowest best-effort level:

```console
$ sudo ionice -c 2 -n 7 -p <pid>
```

Find what listens on a port:

```console
$ sudo lsof -nP -i :443
```

List every file one process has open:

```console
$ sudo lsof -nP -p <pid>
```

Find which processes hold one file or directory open:

```console
$ sudo lsof /var/log/app.log
```

## Disks, Mounts, and Free Space

Full disks and failed mounts are common causes of service outages. These commands show what is attached, what is mounted, and what is using the space.

Print the block device tree with sizes and mountpoints:

```console
$ lsblk
```

Print filesystem types and UUIDs (universally unique identifiers, the IDs written into each filesystem), the values `/etc/fstab` should reference:

```console
$ sudo blkid
```

Mount a filesystem by hand:

```console
$ sudo mount /dev/<device> /mnt
```

Unmount it. This fails while anything holds files open; `lsof <mountpoint>` names the holder:

```console
$ sudo umount /mnt
```

`/etc/fstab` lists the filesystems mounted at boot, one per line, with six fields:

| Field | Meaning |
| --- | --- |
| Device | Prefer `UUID=<uuid>` over `/dev` names, which can change order between boots |
| Mountpoint | Where it attaches |
| Type | `ext4`, `xfs`, `vfat`, `nfs`, `swap` |
| Options | `defaults`, plus extras such as `noatime` or `nofail` |
| Dump | Leave `0` |
| Pass | Order for the boot-time filesystem check (`fsck`): `1` for `/`, `2` for others, `0` to skip |

For example, this line mounts a data disk at `/var/lib/data` and lets the host boot without it:

```text
UUID=<uuid>  /var/lib/data  ext4  defaults,nofail  0  2
```

Add `nofail` to any disk the machine must boot without. Without it, a missing device drops the boot into emergency mode (see [The Host Boots Into Emergency Mode](#the-host-boots-into-emergency-mode)). systemd turns each fstab line into a `.mount` unit, so a failed mount shows up in `systemctl list-units --failed`.

Check fstab syntax and mountability before you reboot:

```console
$ sudo findmnt --verify
```

Print one mount's source, type, and options:

```console
$ findmnt /var
```

Find what fills a filesystem, one directory level at a time, without crossing into other mounts:

```console
$ sudo du -xh -d1 /var | sort -h
```

Repeat on the biggest entry until you reach the directory that holds the space. `ncdu` (a separate package) does the same interactively.

When writes fail with `No space left on device` but `df -h` shows room, count inodes instead of bytes, using the same descent:

```console
$ sudo du -x --inodes -d1 /var | sort -n
```

The usual inode consumer is millions of small files in one directory, such as a mail spool, a session store, or a cache.

On Debian 13, `/tmp` is a tmpfs, a filesystem held in memory, that may use up to half of RAM. Large files written there consume memory, not disk.

## Add and Mount a New Disk

A new data disk arrives empty, or carrying an old system's partitions. Turning it into a mounted filesystem that survives reboots takes six steps: identify it, clear it, partition it, format it, record it in `/etc/fstab` by UUID, and mount it.

Print every block device with its filesystem type, label, UUID and mountpoint. The new disk is the one with the expected size and no mountpoint:

```console
$ lsblk -f
```

List any filesystem, RAID or partition-table signatures already on the disk. With no options, `wipefs` only reads:

```console
$ sudo wipefs /dev/<device>
```

:::caution
The next three commands destroy everything on the device. Confirm the device name, size and model with `lsblk` first, and confirm nothing on it is mounted.
:::

Erase the old signatures so tools do not detect a stale filesystem or RAID member:

```console
$ sudo wipefs -a /dev/<device>
```

Write a new GPT partition table with one partition named `data` that fills the disk. `-s` runs parted without prompts, and the percentages let parted align the partition for performance:

```console
$ sudo parted -s /dev/<device> mklabel gpt mkpart data ext4 0% 100%
```

The partition appears as `/dev/sdb1` for a disk named `sdb`, and as `/dev/nvme1n1p1` for an NVMe disk named `nvme1n1`. Format it as ext4 with the label `data`:

```console
$ sudo mkfs.ext4 -L data /dev/<partition>
```

For XFS, the default on RHEL, use `sudo mkfs.xfs -L data /dev/<partition>` instead. Create the mountpoint:

```console
$ sudo mkdir -p /var/lib/data
```

Print only the new filesystem's UUID, for the fstab line:

```console
$ sudo blkid -s UUID -o value /dev/<partition>
```

Add the line to `/etc/fstab` in the form shown in [Disks, Mounts, and Free Space](#disks-mounts-and-free-space), with `nofail` if the host must boot without the disk. Check the file:

```console
$ sudo findmnt --verify
```

Let systemd regenerate its mount units from the edited fstab:

```console
$ sudo systemctl daemon-reload
```

Mount it by its mountpoint, which makes `mount` read the rest from fstab and proves the line works:

```console
$ sudo mount /var/lib/data
```

Confirm the source, type and options:

```console
$ findmnt /var/lib/data
```

## Grow a Partition and Its Filesystem

When a virtual disk is enlarged, or an image is written to a card or drive bigger than the image, the disk grows but the partition and filesystem keep their old size. Growing them is two steps: extend the partition into the free space, then extend the filesystem into the partition. Both work while the filesystem is mounted; only shrinking needs it offline.

Compare the disk's size with its partitions' sizes; free space at the end shows as a disk larger than the sum of its partitions:

```console
$ lsblk
```

If a virtual disk was enlarged while the VM ran and `lsblk` still shows the old size, ask the kernel to read the SCSI disk's size again:

```console
$ echo 1 | sudo tee /sys/class/block/<device>/device/rescan
```

`growpart` extends a partition to the end of the free space. It comes in the `cloud-guest-utils` package on Debian and Ubuntu and `cloud-utils-growpart` on RHEL and Fedora, and cloud images include it. Preview the change; `-N` prints what it would do and writes nothing:

```console
$ sudo growpart -N /dev/<device> <partition-number>
```

Grow the partition. The disk and the partition number are separate arguments, so partition 2 of `/dev/sda` is `/dev/sda 2`:

```console
$ sudo growpart /dev/<device> <partition-number>
```

Grow an ext4 filesystem to fill its partition:

```console
$ sudo resize2fs /dev/<partition>
```

Grow an XFS filesystem; `xfs_growfs` takes the mountpoint, not the device:

```console
$ sudo xfs_growfs /
```

When the partition holds an LVM physical volume (the Ubuntu Server installer and RHEL both use LVM by default), grow the volume group's physical volume first:

```console
$ sudo pvresize /dev/<partition>
```

Show the free space in each volume group:

```console
$ sudo vgs
```

Give all the free space to a logical volume and grow its filesystem in the same step; `-r` runs the right filesystem resize for you:

```console
$ sudo lvextend -r -l +100%FREE /dev/<volume-group>/<logical-volume>
```

Confirm the new size:

```console
$ df -h /
```

## Check Addresses, Ports, and DNS

Most host problems eventually need a quick network check. These commands confirm addresses, routes, listeners, and name resolution; [the Networking manual](/docs/networking/) covers full network diagnosis, packet capture, and firewalls.

Print addresses on every interface:

```console
$ ip addr
```

Print the routing table; the `default` line is your gateway:

```console
$ ip route
```

Print link state in brief, the first check when an interface seems down:

```console
$ ip -br link
```

List listening TCP and UDP sockets with their owning processes:

```console
$ sudo ss -tulpn
```

**systemd-resolved** is systemd's local DNS resolver service. On hosts that run it, programs send lookups to it, and it forwards them to the configured DNS servers. Hosts without systemd-resolved, which includes default RHEL installs, read `/etc/resolv.conf` directly.

Show DNS servers and search domains as systemd-resolved sees them:

```console
$ resolvectl status
```

Resolve a name through the system's own resolver path:

```console
$ resolvectl query app.example.test
```

## Users, Groups, and File Permissions

Many service failures are permission failures: the unit's `User=` cannot read its configuration or write its data directory. These commands show who you are and what you may do.

Print your identity, groups included:

```console
$ id
```

A group added while you are logged in appears only in new sessions. `id` in the old shell still shows the old list.

Print what `sudo` lets you run:

```console
$ sudo -l
```

Show who is logged in right now:

```console
$ who
```

Show recent logins, newest first:

```console
$ last -n 20
```

On Debian 13, util-linux no longer provides `last` or `lastb`, because the old `wtmp` login record format cannot store dates after 2038. Install the `wtmpdb` package for a replacement `last`, and use `lslogins --failed` for failed logins.

Create a user with a home directory and bash as the login shell. `useradd` exists on every distribution; Debian and Ubuntu also ship `adduser`, which asks for the details interactively:

```console
$ sudo useradd -m -s /bin/bash <user>
```

Set or reset the user's password:

```console
$ sudo passwd <user>
```

Members of the `sudo` group (Debian and Ubuntu) or the `wheel` group (RHEL and Fedora) may run commands as root through `sudo`; add the user with `usermod` as shown next. Rules for anything narrower live in files under `/etc/sudoers.d/`, which [the Linux Hardening manual](/docs/linux_hardening/) covers. A syntax error in any sudoers file can stop `sudo` working for everyone, so after any change, check every sudoers file. It prints `parsed OK` for each file:

```console
$ sudo visudo -c
```

Add a user to a supplementary group. `-a` (append) keeps the user's existing groups; without it, `-G` replaces them:

```console
$ sudo usermod -aG <group> <user>
```

Change a directory tree's owner and group:

```console
$ sudo chown -R app:app /var/lib/app
```

Change permissions symbolically, adding execute for the owner:

```console
$ chmod u+x deploy.sh
```

Change permissions in octal when you mean to set the whole mode:

```console
$ chmod 640 /etc/app/app.conf
```

The three octal digits are owner, group, and other. Each digit adds read (4), write (2), and execute (1), so `640` is owner read-write, group read, other nothing. Directories need execute to be entered, which is why `755` and `750` are the directory versions of `644` and `640`.

## Give a Cloned Machine Its Own Identity

Copying a disk image to many machines copies their identity too. Every clone gets the same hostname and the same **machine ID**, a random 128-bit value in `/etc/machine-id` that systemd creates once per installation. Many programs treat it as the machine's name: journald stores its files in a directory named after it, and systemd-networkd (which Ubuntu Server uses through netplan) derives its DHCP client identifier from it, so two clones can ask the DHCP server for the same lease and keep taking the address from each other. Give each clone its own identity before it joins a network that matters.

Show the hostname, machine ID, operating system and hardware in one view:

```console
$ hostnamectl
```

Set a new hostname. It changes `/etc/hostname` and takes effect at once:

```console
$ sudo hostnamectl set-hostname <new-hostname>
```

On Debian and Ubuntu, also change the `127.0.1.1` line in `/etc/hosts` to the new name, or `sudo` prints `unable to resolve host` on every use. Print the machine ID, and compare it across the clones:

```console
$ cat /etc/machine-id
```

:::caution
A new machine ID makes this machine look like a different system to anything keyed on the old one: journal files, DHCP leases and monitoring agents. Do this on a fresh clone, not on a machine with history you need.
:::

Delete the copied ID:

```console
$ sudo rm /etc/machine-id
```

Generate a new random one:

```console
$ sudo systemd-machine-id-setup
```

If `/var/lib/dbus/machine-id` exists as a separate file rather than a link to `/etc/machine-id`, remove it so D-Bus does not keep the old value, then reboot. Golden images avoid all of this by clearing the ID before capture, as [the Edge Hardware manual](/docs/edge_hardware/#build-a-golden-image) shows; SSH host keys need the same treatment, which [the Node and VM Hardening manual](/docs/node_hardening/) covers.

## Check and Rerun First-Boot Setup With `cloud-init`

Cloud images, many VM templates and Raspberry Pi images configure themselves at first boot with **cloud-init**: it reads **user data** (a YAML file that starts with `#cloud-config`, listing users, SSH keys, packages, files and commands) from the cloud, the hypervisor or a file on the boot disk, and applies it once. When a new machine has no user, the wrong hostname or a missing package, check what cloud-init did before you fix anything by hand.

Show whether cloud-init finished and whether it reported errors. `status: done` means it finished; `status: error` and the `errors` list name what failed:

```console
$ cloud-init status --long
```

Wait until cloud-init finishes. Automation that logs in to a new machine runs this first, because package installs that start before cloud-init is done can collide with its own:

```console
$ cloud-init status --wait
```

Read the output of the commands and package installs that cloud-init ran:

```console
$ sudo tail -n 50 /var/log/cloud-init-output.log
```

The detailed log, `/var/log/cloud-init.log`, records each module and data source, and is where a missing user data file shows up. Check the user data the machine received against cloud-init's schema; `--annotate` marks each line that is wrong:

```console
$ sudo cloud-init schema --system --annotate
```

Check a user data file before you use it, on any machine with cloud-init installed:

```console
$ cloud-init schema --config-file user-data
```

Show which first-boot stages took longest:

```console
$ sudo cloud-init analyze blame
```

:::caution
`clean` makes the next boot run as a first boot again: cloud-init reapplies the user data, which can recreate users, overwrite files it manages and, with the default settings, replace the SSH host keys. Use it on a machine you are rebuilding, not one in service.
:::

Remove cloud-init's state and logs and reboot, so it runs again from the start:

```console
$ sudo cloud-init clean --logs --reboot
```

## Set the Time Zone and Confirm Time Sync

TLS, Kubernetes joins, package signatures and log correlation all assume the clock is right. New hardware without a battery-backed clock, such as most single-board computers, starts with the wrong time until it reaches a time server. Check time sync on every new machine. [The Linux Hardening manual](/docs/linux_hardening/#time-sync-as-a-security-control) covers configuring the time servers.

Print only whether the clock is synchronized, as `yes` or `no`, for scripts and health checks:

```console
$ timedatectl show -p NTPSynchronized --value
```

List the time zone names the system knows:

```console
$ timedatectl list-timezones
```

Set the time zone. Servers usually run in UTC so logs from every site line up:

```console
$ sudo timedatectl set-timezone Etc/UTC
```

On hosts that run chrony, list the time sources it uses and which one it follows; `-v` adds a legend for the columns:

```console
$ chronyc sources -v
```

On hosts that run systemd-timesyncd instead, show the server it uses and the last offset:

```console
$ timedatectl timesync-status
```

## Load Kernel Modules and Set Kernel Parameters

Some software needs a kernel module loaded or a kernel parameter changed before it starts. Kubernetes nodes are the common case: the container network needs the `overlay` and `br_netfilter` modules and IP forwarding turned on. A **kernel module** is a driver or feature loaded into the running kernel; a **kernel parameter**, set with `sysctl`, is a tunable value under `/proc/sys`. Changes made with `modprobe` and `sysctl -w` last until the next reboot, so each task below also shows the file that makes it permanent.

Check whether a module is loaded:

```console
$ lsmod | grep br_netfilter
```

Show a module's description, file and parameters, which also tells you whether it exists for this kernel:

```console
$ modinfo br_netfilter
```

Load it now:

```console
$ sudo modprobe br_netfilter
```

Load modules at every boot by listing them, one per line, in a file under `/etc/modules-load.d/`; `systemd-modules-load.service` reads it early in boot. Save this as `/etc/modules-load.d/k8s.conf`:

```text
overlay
br_netfilter
```

To stop a module from loading automatically, such as a driver for hardware you do not use, write `blacklist <module>` in a file under `/etc/modprobe.d/`. If the module is in the initramfs, rebuild it afterward with `sudo update-initramfs -u` (Debian and Ubuntu) or `sudo dracut -f` (RHEL and Fedora).

Read a kernel parameter:

```console
$ sysctl net.ipv4.ip_forward
```

Change it until the next reboot:

```console
$ sudo sysctl -w net.ipv4.ip_forward=1
```

Make parameters permanent in a file under `/etc/sysctl.d/`. Files apply in name order, and a later file overrides an earlier one, so give yours a high number. Save this as `/etc/sysctl.d/90-k8s.conf`:

```ini
net.ipv4.ip_forward = 1
net.bridge.bridge-nf-call-iptables = 1
net.bridge.bridge-nf-call-ip6tables = 1
```

The `net.bridge` keys exist only while `br_netfilter` is loaded, which is why the module file comes first. Apply every sysctl file now, in the same order as at boot:

```console
$ sudo sysctl --system
```

Security-related kernel parameters belong to [the Linux Hardening manual](/docs/linux_hardening/#harden-kernel-settings-with-sysctl).

## Install, Query, and Roll Back Packages

Package managers install, update, and track software. Each task below shows the Debian and Ubuntu command, then its RHEL and Fedora equivalent. Fedora 41 and later ship DNF 5 as `dnf`; RHEL 9 and 10 ship DNF 4. The commands shown work on both.

Install a package on Debian and Ubuntu:

```console
$ sudo apt install <package>
```

Install on RHEL and Fedora:

```console
$ sudo dnf install <package>
```

Search by keyword on Debian and Ubuntu:

```console
$ apt search <keyword>
```

Search on RHEL and Fedora:

```console
$ dnf search <keyword>
```

Show a package's description, version, and dependencies on Debian and Ubuntu:

```console
$ apt show <package>
```

Show them on RHEL and Fedora:

```console
$ dnf info <package>
```

Find which installed package owns a file on Debian and Ubuntu:

```console
$ dpkg -S /usr/sbin/sshd
```

Find the owner on RHEL and Fedora:

```console
$ dnf provides /usr/sbin/sshd
```

`dnf provides` also searches packages that are not installed, which `dpkg -S` cannot. The Debian equivalent for uninstalled files is `apt-file search` (a separate package).

Review transaction history on dnf systems:

```console
$ dnf history list
```

Roll back one transaction by its history ID:

```console
$ sudo dnf history undo <id>
```

apt keeps no transactional rollback. Read what changed, then reverse it by hand:

```console
$ less /var/log/apt/history.log
```

Install an exact version on Debian and Ubuntu, for a pinned downgrade or a reproduction:

```console
$ sudo apt install <package>=<version>
```

Install an exact version on RHEL and Fedora:

```console
$ sudo dnf install <package>-<version>
```

### Hold, Inspect and Repair Packages

A package manager in a bad state blocks every other install, so these commands come up during bring-up and after interrupted upgrades.

List the packages with pending upgrades on Debian and Ubuntu:

```console
$ apt list --upgradable
```

Show the installed version, the version apt would install, and every repository and pin that offers the package. This is how you find why apt picks a version you did not expect:

```console
$ apt-cache policy <package>
```

**Holding** a package keeps apt from upgrading it, so a known-good version of a kernel, a container runtime or an agent stays in place during routine upgrades. Hold one:

```console
$ sudo apt-mark hold <package>
```

List the held packages:

```console
$ apt-mark showhold
```

Release the hold when you are ready to upgrade:

```console
$ sudo apt-mark unhold <package>
```

On RHEL, the equivalent is the versionlock plugin, from the `python3-dnf-plugin-versionlock` package. Lock a package at its installed version:

```console
$ sudo dnf versionlock add <package>
```

Show one package's install state on Debian and Ubuntu. The first two letters of its line are the state: `ii` installed, `rc` removed with configuration files left, `hi` installed and held, and `iU` or `iF` a package whose install was interrupted:

```console
$ dpkg -l <package>
```

Reinstall a package to restore files that were deleted or changed by hand, such as a removed unit file:

```console
$ sudo apt install --reinstall <package>
```

Finish configuring packages whose install was interrupted, for example by a lost SSH session or a power cut:

```console
$ sudo dpkg --configure -a
```

Install whatever missing dependencies left packages broken:

```console
$ sudo apt --fix-broken install
```

In scripts and first-boot automation, stop apt from waiting on interactive questions, such as which configuration file to keep:

```console
$ sudo DEBIAN_FRONTEND=noninteractive apt-get install -y <package>
```

On RHEL and Fedora, clear dnf's cached metadata when it reports stale or corrupt repository data:

```console
$ sudo dnf clean all
```

## Find Why the Host Is Slow

When the host is slow rather than broken, work the **USE method**: for every resource, check Utilization (how busy it is), Saturation (how much work is queued), and Errors.

| Resource | Utilization | Saturation and Errors |
| --- | --- | --- |
| CPU | `top`, `vmstat` (`us`, `sy`, `id`) | Run queue `r` in `vmstat`; load against `nproc` |
| Memory | `free -h` available | Swap in and out (`si`, `so`) in `vmstat`; OOM kills in `dmesg` |
| Disk | `iostat -xz 1` `%util` | `aqu-sz` and `await` climbing; I/O errors in `dmesg` |
| Network | `ip -s link` byte counts | Drops and overruns in `ip -s link`; TCP retransmits in `nstat` |

Print memory, run queue, and CPU split once a second:

```console
$ vmstat 1
```

The `vmstat` columns to read:

| Column | Meaning | Look For |
| --- | --- | --- |
| `r` | Processes running or waiting for a CPU | Steadily above the CPU count |
| `si`, `so` | Memory swapped in from and out to disk per second | Any steady non-zero value |
| `us`, `sy` | Percent of CPU time in programs (`us`) and in the kernel (`sy`) | Near 100 together |
| `id` | Percent of CPU time idle | Near 0 |
| `wa` | Percent of CPU time idle while waiting for disk I/O | High while `id` is low: storage is the limit |

Print per-device disk utilization, queue depth, and latency (`iostat` and `pidstat` come from the sysstat package):

```console
$ iostat -xz 1
```

In `iostat`, `%util` is the percent of time the device was busy, `aqu-sz` is the average queue length, and `await` is the average time in milliseconds a request took, time in the queue included. Many sysstat versions show `await` as two columns, `r_await` for reads and `w_await` for writes. On SSDs, NVMe drives, and RAID arrays, which serve many requests in parallel, `%util` near 100 does not mean the device is at its limit; watch `await` and `aqu-sz` instead.

Print per-process CPU usage once a second:

```console
$ pidstat 1
```

Print per-process disk I/O:

```console
$ pidstat -d 1
```

Print interface counters with errors and drops:

```console
$ ip -s link
```

Print the kernel's count of retransmitted TCP segments since boot. A count that climbs fast points at packet loss on the path:

```console
$ nstat -az TcpRetransSegs
```

The reading order in an incident: `vmstat` tells you which resource is at its limit, `iostat` or `pidstat` tells you which device or process, and `dmesg` tells you whether the hardware or kernel is reporting errors at the same time. Turning these checks into dashboards and alerts is covered in [the Prometheus manual](/docs/prometheus/).

## Failure Modes and Fixes

Each entry below is named by what you see. Each gives the likely causes, the command that tells them apart, and the fix.

### A Service Keeps Restarting

Symptom: `systemctl status <unit>` shows `activating (auto-restart)`, or `failed` with the result `start-limit-hit` after repeated attempts.

Read the unit's last output:

```console
$ journalctl -u <unit> -n 50 --no-pager
```

The usual causes, most likely first: a bad configuration file, a missing file or directory, a permission problem for the unit's `User=`, or a port already in use (`sudo ss -tulpn` shows who holds it). Fix the cause, then clear the failure and the start-limit counter:

```console
$ sudo systemctl reset-failed <unit>
```

Start it again:

```console
$ sudo systemctl start <unit>
```

If the fix needs different unit settings (environment, paths, restart policy), make it a drop-in with `sudo systemctl edit <unit>` and restart the unit.

### A Service Will Not Start and Logs Nothing

Symptom: `systemctl start` fails at once, and `journalctl -u` shows no output from the program.

Check for a mask first:

```console
$ systemctl is-enabled <unit>
```

`masked` means the unit points at `/dev/null`; `sudo systemctl unmask <unit>` fixes it. Otherwise, check the unit file for errors and for an `ExecStart=` path that does not exist. `systemctl cat <unit>` prints the file's path on its first line:

```console
$ systemd-analyze verify <path-to-unit-file>
```

If you edited the unit file by hand, run `sudo systemctl daemon-reload`. systemd warns in `systemctl status` when the file on disk changed and was not reloaded.

### A Timer Did Not Run

Symptom: a scheduled job's output or result is missing, and `journalctl -u <name>.service` shows no run at the expected time.

Check whether the timer is active and when it fires next:

```console
$ systemctl list-timers --all
```

The usual causes, most likely first:

- The timer is not active. An inactive timer has no next run time. This happens when someone enabled the `.service` instead of the `.timer`. Fix it with `sudo systemctl enable --now <name>.timer`.
- The schedule is not what you meant. Test the expression with `systemd-analyze calendar "<expression>"` and compare the next trigger time with what you expected.
- The job ran and failed. `systemctl status <name>.service` shows the result, and `journalctl -u <name>.service` shows the output.
- The host was off at the scheduled time and the timer lacks `Persistent=true`, so the missed run was skipped.

### Writes Fail With No Space Left on Device

Symptom: writes fail with `No space left on device`; services fail in ways that look unrelated.

Find the full filesystem:

```console
$ df -h
```

Descend to the largest consumer:

```console
$ sudo du -xh -d1 / | sort -h
```

If the journal is the consumer, rotate and cap it:

```console
$ sudo journalctl --rotate --vacuum-size=200M
```

If `du` finds far less than `df` reports, a process holds deleted files open, and the space returns only when it closes them. Name the holders:

```console
$ sudo lsof +L1
```

Restart the named service to release the space. Check `df -i` too: inode exhaustion gives the same error with bytes to spare. Never delete database or write-ahead log files to free space; use the database's own retention controls.

### Writes Fail With Read-Only File System

Symptom: writes fail with `Read-only file system` on a filesystem that is normally writable. ext4 and XFS stop writing, or remount read-only, when the device or the filesystem reports errors.

Confirm the mount's current options:

```console
$ findmnt -no OPTIONS /
```

Read why the kernel did it; look for I/O errors or journal aborts:

```console
$ sudo dmesg -T | grep -i -E 'error|read-only|remount'
```

:::caution
Remounting read-write over a failing disk can corrupt the filesystem. If `dmesg` shows device errors, copy off what you can and run `fsck` (or `xfs_repair`) from a rescue environment before you write again.
:::

Remount read-write only after you understand the cause:

```console
$ sudo mount -o remount,rw /
```

### The Host Boots Into Emergency Mode

Symptom: the console shows `You are in emergency mode` and asks for the root password. If the root account is locked, as it is on a default Ubuntu install, the console says so and does not open the shell; boot from the distribution's rescue or installation media instead. systemd starts this minimal shell when a filesystem needed at boot fails to mount or fails its check. The usual cause is an `/etc/fstab` line for a disk that is missing, renamed, or was given a wrong UUID, without `nofail`.

The emergency shell runs as root, so the commands below have no `sudo`. List the boot errors to find the failed mount:

```console
$ journalctl -xb -p err
```

The root filesystem may still be read-only in this mode. Make it writable so you can edit `/etc/fstab`:

```console
$ mount -o remount,rw /
```

Correct the UUID, add `nofail`, or comment out the line. Compare against the real UUIDs that `blkid` prints. Then check the file:

```console
$ findmnt --verify
```

Load the corrected mount units:

```console
$ systemctl daemon-reload
```

Continue the normal boot:

```console
$ systemctl default
```

If the filesystem check found errors on a disk, repair it with `fsck` (or `xfs_repair`) while it is unmounted before you continue.

### A Process Disappeared Without an Error

Symptom: a process vanished without its own logs explaining why. When memory runs out, the kernel's out-of-memory (OOM) killer picks a process and kills it.

Find the kill record in the current boot's kernel log:

```console
$ journalctl -k -g 'out of memory|oom'
```

`-k` reads only the current boot; add `-b -1` to search the previous one. The record names the killed process and the memory state at the time. Give the host or the workload more memory, or cap the service. With a cap, the service cannot take memory from the rest of the host; when it goes over the cap, the kernel kills a process inside that service only:

```console
$ sudo systemctl set-property <unit> MemoryMax=2G
```

`set-property` applies at once and persists across reboots unless you add `--runtime`.

### `is-system-running` Reports Degraded

Symptom: `systemctl is-system-running` prints `degraded`; something failed at or since boot.

List the failures:

```console
$ systemctl list-units --failed
```

Work each one through its journal as in [A Service Keeps Restarting](#a-service-keeps-restarting). When every underlying problem is fixed, clear the stale failure records:

```console
$ sudo systemctl reset-failed
```

`is-system-running` returns `running` once no failed units remain.

### The Network Is Up but Names Do Not Resolve

Symptom: you can reach an address, but a name fails with `Name or service not known` or `Temporary failure in name resolution`.

See which resolver the system uses:

```console
$ resolvectl status
```

Resolve again with the cache bypassed:

```console
$ resolvectl query --cache=no app.example.test
```

On hosts without systemd-resolved, read `/etc/resolv.conf` and query its nameserver with `dig @<server> <name>`. Also check that `/etc/resolv.conf` points where your resolver expects; provisioning tools sometimes replace the symlink with an outdated static file. The full DNS walk is in [the Networking manual](/docs/networking/).

### Clock Skew Breaks TLS

Symptom: `curl` fails with `certificate is not yet valid` or `certificate has expired` for certificates you know are current. TLS checks each certificate's validity dates against the local clock, so a clock that is far off rejects valid certificates.

Check the clock, timezone, and synchronization state:

```console
$ timedatectl
```

If it shows `System clock synchronized: no`, ask the time daemon what it sees. chrony is the default on the RHEL family and on fresh Ubuntu installs since 25.10:

```console
$ chronyc tracking
```

:::caution
Stepping the clock moves time at once and can disturb databases, leases, and running jobs. On a busy production host, follow your time-recovery procedure.
:::

Step a badly skewed clock immediately:

```console
$ sudo chronyc makestep
```

On hosts that use systemd-timesyncd instead, turn synchronization back on with `sudo timedatectl set-ntp true` and read `journalctl -u systemd-timesyncd`. Time sync configuration lives in [the Linux Hardening manual](/docs/linux_hardening/#time-sync-as-a-security-control); certificate symptoms live in [the TLS Certificates manual](/docs/tls_certificates/).

### Boot Takes Minutes

Symptom: the host takes much longer to boot than it used to, or stalls on a line such as `A start job is running for ...`.

List units by how long each took to start:

```console
$ systemd-analyze blame
```

Show the chain of units that delayed reaching the default target:

```console
$ systemd-analyze critical-chain
```

The usual causes: a network wait service (`systemd-networkd-wait-online.service` or `NetworkManager-wait-online.service`) waiting for an interface that never comes up, or a mount waiting for a disk that is not there. Remove the absent interface from the network configuration, or add `nofail` and `x-systemd.device-timeout=<seconds>` to the fstab line of a disk that may be missing.

### `apt` Waits for or Fails on the `dpkg` Lock

Symptom: `apt` prints `Waiting for cache lock` or `Could not get lock /var/lib/dpkg/lock-frontend`, often in the first minutes after a new machine boots.

The usual causes, most likely first: the daily automatic update (`apt-daily.service` and `apt-daily-upgrade.service`, which run unattended-upgrades) or cloud-init is installing packages right now; another administrator's session runs apt; or an earlier apt run died and left dpkg half-finished. Name the process that holds the lock:

```console
$ sudo lsof /var/lib/dpkg/lock-frontend
```

If a live apt, dpkg or unattended-upgrade process holds it, wait for it to finish; on a new machine, `cloud-init status --wait` covers the first-boot installs. Never delete the lock files: two package operations at once can corrupt the dpkg database. If no process holds the lock but apt reports an interrupted install, finish it:

```console
$ sudo dpkg --configure -a
```

### A Disk Shows Its New Size but the Filesystem Does Not

Symptom: after you enlarged a virtual disk or wrote an image to a bigger card or drive, `lsblk` shows the larger disk, but `df -h` still shows the old size.

The partition, and the filesystem inside it, kept the size the image or the old disk had. `lsblk` shows which layer stopped growing: a disk larger than its partitions needs `growpart`; a partition larger than its filesystem needs `resize2fs`, `xfs_growfs` or, on LVM, `pvresize` and `lvextend -r`. Work through [Grow a Partition and Its Filesystem](#grow-a-partition-and-its-filesystem) from the step where the sizes stop matching.

### Clones Fight Over One IP Address

Symptom: two machines built from the same image keep losing their network, the DHCP server shows one lease that moves between them, or the monitoring system shows one host whose metrics jump between two machines.

The clones share a machine ID, so they present the same DHCP client identifier and the same identity to agents. Compare the ID on both machines:

```console
$ cat /etc/machine-id
```

If they match, give each clone a new one as [Give a Cloned Machine Its Own Identity](#give-a-cloned-machine-its-own-identity) shows, and fix the image so the next clones start unique.

## Quick Reference

| Task | Command |
| --- | --- |
| Load, memory, disk, inodes | `uptime`, `free -h`, `df -h`, `df -i` |
| Unit state and recent log | `systemctl status <unit>` |
| Start, stop, restart, reload | `sudo systemctl start\|stop\|restart\|reload <unit>` |
| Enable at boot and start | `sudo systemctl enable --now <unit>` |
| Disable at boot and stop | `sudo systemctl disable --now <unit>` |
| Failed units | `systemctl list-units --failed` |
| Show unit and drop-ins | `systemctl cat <unit>` |
| Override a unit safely | `sudo systemctl edit <unit>` |
| Reread hand-edited unit files | `sudo systemctl daemon-reload` |
| Clear failure and start limit | `sudo systemctl reset-failed <unit>` |
| Unit log, follow | `journalctl -u <unit> -n 100 -f` |
| Unit log after a failed start | `journalctl -xeu <unit>` |
| Previous boot | `journalctl -b -1` |
| Kernel log | `journalctl -k` or `sudo dmesg -T` |
| Errors only | `journalctl -p err` |
| Cap the journal | `sudo journalctl --rotate --vacuum-size=500M` |
| Timers | `systemctl list-timers --all` |
| Test a calendar expression | `systemd-analyze calendar "<expression>"` |
| Top CPU processes | `ps -eo pid,ppid,user,%cpu,%mem,etime,cmd --sort=-%cpu \| head -15` |
| Who listens on a port | `sudo ss -tulpn` or `sudo lsof -nP -i :<port>` |
| Space consumer | `sudo du -xh -d1 <dir> \| sort -h` |
| Deleted files held open | `sudo lsof +L1` |
| Check fstab | `sudo findmnt --verify` |
| Disk latency | `iostat -xz 1` |
| Slow boot | `systemd-analyze blame` |
| Is a unit running (for scripts) | `systemctl is-active <unit>` |
| Restart count and last result | `systemctl show <unit> -p ActiveState -p SubState -p Result -p NRestarts` |
| What starts at boot | `systemctl list-unit-files --state=enabled` |
| Run a job with a time limit | `sudo systemd-run --unit=<name> -p RuntimeMaxSec=12h <command>` |
| Arm an automatic rollback | `sudo systemd-run --on-active=5min --unit=rollback <script>`; cancel with `sudo systemctl stop rollback.timer` |
| Filesystems, labels, UUIDs | `lsblk -f` |
| Grow a partition, then ext4 | `sudo growpart /dev/<device> <n>`, `sudo resize2fs /dev/<partition>` |
| Grow an LVM volume and its filesystem | `sudo lvextend -r -l +100%FREE /dev/<vg>/<lv>` |
| First boot finished | `cloud-init status --long` |
| Clock synchronized | `timedatectl show -p NTPSynchronized --value` |
| Persist a module, a sysctl | `/etc/modules-load.d/<name>.conf`, `/etc/sysctl.d/<nn>-<name>.conf` then `sudo sysctl --system` |
| Hold a package | `sudo apt-mark hold <package>` |
| Finish an interrupted install | `sudo dpkg --configure -a` |
| Check every sudoers file | `sudo visudo -c` |
| Hostname and machine ID | `hostnamectl` |

| Setting | Where | Default |
| --- | --- | --- |
| `Type=` | `[Service]` | `simple` |
| `Restart=` | `[Service]` | `no` |
| `StartLimitBurst=`, `StartLimitIntervalSec=` | `[Unit]` | 5 starts in 10 seconds |
| `Persistent=` | `[Timer]` | `false` |
| `SystemMaxUse=` | `journald.conf` | 10 percent of the filesystem, capped at 4 GB |

## Sources

- [systemctl(1)](https://www.freedesktop.org/software/systemd/man/latest/systemctl.html): `edit` reloading, `enable` behavior, `reset-failed` clearing start limits, `set-property` persistence.
- [journalctl(1)](https://www.freedesktop.org/software/systemd/man/latest/journalctl.html): time filters, priorities, `--grep` case rules, `--rotate` with vacuuming.
- [systemd.service(5)](https://www.freedesktop.org/software/systemd/man/latest/systemd.service.html) and [systemd.unit(5)](https://www.freedesktop.org/software/systemd/man/latest/systemd.unit.html): `Type=` values and default, `Restart=` conditions, environment variable substitution in `ExecStart=`, unit search paths and drop-ins.
- [systemd-system.conf(5)](https://www.freedesktop.org/software/systemd/man/latest/systemd-system.conf.html): default start limits of 5 starts in 10 seconds.
- [systemd.timer(5)](https://www.freedesktop.org/software/systemd/man/latest/systemd.timer.html) and [systemd.time(7)](https://www.freedesktop.org/software/systemd/man/latest/systemd.time.html): `OnCalendar=`, `Persistent=`, and calendar expression syntax.
- [systemd.special(7)](https://www.freedesktop.org/software/systemd/man/latest/systemd.special.html): emergency target behavior and root filesystem state.
- [systemd-analyze(1)](https://www.freedesktop.org/software/systemd/man/latest/systemd-analyze.html): `verify`, `calendar`, `blame`, and `critical-chain`.
- [journald.conf(5)](https://www.freedesktop.org/software/systemd/man/latest/journald.conf.html): `Storage=`, `SystemMaxUse=` default and drop-in locations.
- [systemd releases](https://github.com/systemd/systemd/releases): current upstream release line.
- [Debian 13 release notes, issues to be aware of](https://www.debian.org/releases/trixie/release-notes/issues.en.html): removal of `last` and `lastb`, `/tmp` on tmpfs.
- [Debian 12 release notes, system logging change](https://www.debian.org/releases/bookworm/amd64/release-notes/ch-information.en.html): rsyslog no longer installed by default.
- [Ubuntu time synchronization](https://documentation.ubuntu.com/server/explanation/networking/about-time-synchronisation/): chrony replacing systemd-timesyncd from 25.10.
- [util-linux, procps, iproute2, and sysstat manual pages](https://man7.org/linux/man-pages/): `lsblk`, `findmnt`, `dmesg`, `ps`, `vmstat`, `free`, `ip`, `ss`, `nstat`, `iostat`.
- [DNF 5 history command](https://dnf5.readthedocs.io/en/latest/commands/history.8.html): `history list` and `undo`.
- [The USE method](https://www.brendangregg.com/usemethod.html): utilization, saturation, and errors per resource.
- [systemd-run(1)](https://www.freedesktop.org/software/systemd/man/latest/systemd-run.html): transient services and timers, `--on-active`, `-p` properties.
- [systemd-delta(1)](https://www.freedesktop.org/software/systemd/man/latest/systemd-delta.html): listing overridden and extended configuration files.
- [machine-id(5)](https://www.freedesktop.org/software/systemd/man/latest/machine-id.html) and [systemd-machine-id-setup(1)](https://www.freedesktop.org/software/systemd/man/latest/systemd-machine-id-setup.html): what the machine ID is and how to generate one.
- [modules-load.d(5)](https://www.freedesktop.org/software/systemd/man/latest/modules-load.d.html) and [sysctl.d(5)](https://www.freedesktop.org/software/systemd/man/latest/sysctl.d.html): persistent modules and kernel parameters, file ordering.
- [cloud-init CLI reference](https://docs.cloud-init.io/en/latest/reference/cli.html): `status`, `schema`, `analyze` and `clean`.
- [cloud-utils `growpart`](https://github.com/canonical/cloud-utils): growing a partition into free space.
- [GNU Parted manual](https://www.gnu.org/software/parted/manual/): `mklabel`, `mkpart` and script mode.
- [apt-mark(8)](https://manpages.debian.org/trixie/apt/apt-mark.8.en.html) and [dpkg(1)](https://manpages.debian.org/trixie/dpkg/dpkg.1.en.html): holds, package states and `--configure -a`.
