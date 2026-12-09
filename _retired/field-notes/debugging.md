---
title: Debugging
description: Field lessons about the discipline of finding out what is actually happening before acting on a theory.
sidebar:
  order: 4
  badge: { text: 'solid', variant: 'success' }
---

Most debugging time is spent proving a wrong theory. These notes are about shortening that.

### Read kernel stacks when the binary is stripped

**Symptom.** A process hangs, you attach a debugger, and every frame reads `?? ()`. The
binary is stripped and you have no symbols on the box.

**Cause.** Userspace symbols are missing. Linux can expose a symbolic kernel stack when
built with `CONFIG_STACKTRACE` and when access checks permit it.
[Source: Linux proc_pid_stack documentation](https://man7.org/linux/man-pages/man5/proc_pid_stack.5.html).

**Fix.** Read kernel stacks as one diagnostic input, then correlate them with workload and progress:

```sh
sudo cat /proc/4242/task/*/stack
```

`do_epoll_wait` everywhere means idle or admission-starved, `tcp_close` and
`sk_stream_wait_close` mean a close path wedge, and `io_schedule` or `jbd2` frames mean
storage. These are leads for the next check, not proof of a root cause. Repeated samples and
userspace traces may still be needed.

### Reproduce before declaring root cause

**Symptom.** The postmortem names a cause, then gets revised, then revised again.

**Cause.** The first two causes were inferred from post-restart captures and one misleading
log string, not from reproducing the failure. Synthetic load that omitted the real traffic
profile pushed latency 500 times higher without ever reproducing the freeze, which should
have been read as "wrong theory," not "almost there."

**Fix.** A root cause you have not reproduced is a hypothesis, and the report should say so.
Distinguish reproduced findings from reading-the-code conclusions in writing, and keep the
confidence label attached when the report travels.

### A single sample is not a finding

**Symptom.** One reading shows a process at 92 percent CPU, and the incident channel decides
it is "cooking a core."

**Cause.** A demand-driven service spikes with demand. One sample cannot distinguish a stuck
busy-loop from a working service doing its job.

**Fix.** Re-sample over minutes before calling anything stuck, and check log volume as a
second witness: a busy-loop usually spams, real load is often quiet. Two consecutive bad
checks is a signal; one is a scrape.

### Rate-averaged alerts cannot see burst writers

**Symptom.** A disk fills and takes a service down, and the "disk runway" alert never fired.

**Cause.** The alert computed a 24-hour average burn rate. A writer that bursts hundreds of
gigabytes in a day, then rests, keeps the lifetime average above the threshold while the disk
dies.

**Fix.** Gauge the file or filesystem itself and alert on level, not only on rate. For a
known risk file, such as a database write-ahead log, export its size as its own metric. See
[Observability for a Small Disconnected Estate](/blog/observability-for-small-disconnected-estates/) for what is
worth watching at this scale.

### A point-in-time healthy check does not refute "it keeps going down"

**Symptom.** An operator says the service keeps dying. You check, it is healthy, and you are
tempted to close the report.

**Cause.** The wedge history lived in the watchdog log and the restart counters, not in the
moment you looked. A service that froze thirteen times in a week is healthy at almost every
instant you sample it.

**Fix.** Read the durable record before declaring health: watchdog logs, restart counts, and
unit state history. Name the known red herrings in the runbook so they stop consuming time
(for one system of ours: a noisy "dirty state" log line and a memory percentage that was
mostly page cache).

### A join against a field the API does not return produces confident garbage

**Symptom.** A reconciliation script reports that almost every device is an unknown zombie.
A purge based on that report would have been a massacre.

**Cause.** The script joined two inventories on a field one API does not actually return. The
lookup dictionary collapsed to a single `None` key, so every real device "was missing." The
tell was the degenerate shape: known equals one, unknown equals everything.

**Fix.** Print one real object's field names before writing the join, and treat a degenerate
census as a broken join until proven otherwise. Find the authoritative source for the mapping
you need instead of the convenient one.

### An existence check is not a completion check

**Symptom.** A cleanup command reports success on every run for months and has never removed
anything.

**Cause.** The remover derived its target path differently from the creator, so the path it
checked never existed, and `if exists` turned "wrong path" into "nothing to do, exit 0."

**Fix.** When a target is required, its absence must be loud and the exit code must say so.
Test the remover against the creator with a check that reads both and asserts they agree, in
both directions. A delete path nobody has ever seen delete is untested code in production.
