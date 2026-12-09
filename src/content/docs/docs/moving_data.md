---
title: "Moving Data Field Manual"
description: "rsync as the worked example, scp and sftp, bad links, checksums end to end, object stores, air gaps, and big files."
sidebar:
  label: "Moving Data"
  order: 53
---

## About This Manual

This manual covers getting bytes from one system to another reliably: resuming a transfer that died halfway, proving the copy matches the original, moving data over a link that drops or crawls, and handling files too large for any of that to be simple. It was written against **rsync 3.5.2** (the current stable release; the 3.5.0 line shipped in August 2026 with 33 security fixes from a focused audit of path handling and the daemon protocol), **OpenSSH 10.6** for `scp` and `sftp`, **zstd 1.6.0**, and **b3sum** from the BLAKE3 project's 1.8.x line. Every command was checked against the tool's own manual page or `--help` output on 9 December 2026. Sample output is shown only where it is deterministic.

Print what you actually have before trusting any command below:

```console
$ rsync --version
```

```console
$ ssh -V
```

Placeholders sit in angle brackets. The `$` is the shell prompt; you do not type it. Examples use documentation hosts (`src.example.org`, `dst.example.org`) and the private address range `192.0.2.0/24`.

## rsync: the Worked Example

rsync is the default answer for moving a directory tree between two systems, because it does three things no plain copy does: it transfers only the parts of a file that changed, it resumes a broken transfer instead of restarting it, and it can prove afterward that source and destination match.

### Delta Transfer, in Two Sentences

Over a remote connection, rsync does not send a changed file whole. It splits the destination's existing copy into blocks, has the sender find which blocks already exist at the destination by their rolling checksums, and sends only the blocks that do not, which is why editing one line of a large log file re-sends kilobytes instead of gigabytes. This only pays off over a network; copying between two local disks defaults to sending whole files, because computing the delta costs more than the extra bytes would on a fast local link.

### The Command You Will Run Most

Copy a directory, preserving permissions, timestamps, symlinks, and ownership where possible, with progress shown:

```console
$ rsync -avP src/ user@dst.example.org:/srv/data/
```

`-a` is archive mode, shorthand for `-rlptgoD` (recurse, preserve symlinks, permissions, times, group, owner, and special files). `-v` is verbose. `-P` combines `--progress` with `--partial`, so you see per-file progress and a failed transfer leaves a resumable partial file instead of deleting it.

The trailing slash on the source matters. `src/` copies the *contents* of `src` into the destination; `src` (no slash) copies the directory itself, nesting it one level deeper at the destination. This is the single most common rsync mistake.

### Dry Run First

See exactly what would change, with no bytes moved:

```console
$ rsync -avn src/ user@dst.example.org:/srv/data/
```

`-n` is `--dry-run`. Pair it with `-i` (`--itemize-changes`) to see a per-file code explaining why each entry would transfer:

```console
$ rsync -avni src/ user@dst.example.org:/srv/data/
```

### Over SSH Explicitly

rsync uses ssh as its transport by default when you give it a `user@host:path` destination, but name it explicitly when you need a non-default port, a specific key, or a jump host:

```console
$ rsync -avP -e "ssh -p 2222 -i ~/.ssh/transfer_key" src/ user@dst.example.org:/srv/data/
```

### `--checksum`: When Timestamps Lie

By default rsync decides whether a file needs transferring from its size and modification time alone (the "quick check"), not its content. That is fast and almost always right, and wrong in a specific, recurring way: a file copied by a tool that resets mtimes, restored from a backup, or touched by a clock that drifted looks unchanged to the quick check even when its content differs, or looks changed when it is not.

Force a full checksum comparison on both ends before transferring:

```console
$ rsync -avP --checksum src/ user@dst.example.org:/srv/data/
```

This costs a full read of every file on both sides before anything transfers, so reserve it for verification runs and cases where you distrust timestamps, not for your everyday sync.

### Partial Transfers and Resuming

`-P` already keeps a partial file on failure. For a file that is actively growing (an append-only log being shipped as it is written), verify the common prefix before appending the rest:

```console
$ rsync --append-verify -avP src/growing.log user@dst.example.org:/srv/data/
```

`--append-verify` checksums the bytes already at the destination before appending; plain `--append` trusts them, which is faster and riskier. Neither is safe if the source file can shrink or be rewritten in place rather than only grown.

Keep partial files in a dedicated directory instead of beside the target, so an interrupted large transfer does not leave a half-written file where something else might read it:

```console
$ rsync -avP --partial-dir=.rsync-partial src/ user@dst.example.org:/srv/data/
```

### Delete Modes

Make the destination match the source exactly, removing files at the destination that no longer exist at the source:

```console
$ rsync -avP --delete src/ user@dst.example.org:/srv/data/
```

:::caution
`--delete` removes files at the destination. Run the equivalent `--dry-run` first on anything you cannot easily restore, and double-check which side is the source before you run it for real.
:::

Three timing variants change when the deletions happen relative to the transfer, and they matter when disk space or consistency during the run is tight:

| Flag | Deletes | Use When |
| --- | --- | --- |
| `--delete-before` | Before any file transfers | Destination disk space is tight and you need room first |
| `--delete-during` | As each directory is processed (the default with `--delete` on recent rsync) | Usually what you want; deletions and transfers interleave |
| `--delete-after` | After every file has transferred | You want the destination to never be missing a file that still exists at the source, even mid-run |

Exclude paths you never want deleted, such as a destination-only log directory:

```console
$ rsync -avP --delete --exclude=logs/ src/ user@dst.example.org:/srv/data/
```

### Bandwidth, Compression, and Timeouts Belong Here Too

Covered in full in the next section, but the three flags you reach for immediately:

```console
$ rsync -avP --bwlimit=5000 --timeout=60 -z src/ user@dst.example.org:/srv/data/
```

### A Local Copy Behaves Differently

Copying between two paths on the same machine (no `host:` in either argument) skips the network transport and the delta algorithm entirely, copying whole files. This is correct and fast; do not add `-z` or `--bwlimit` to a local copy expecting them to do anything useful, because there is no network link for them to act on.

## scp and sftp, in Brief

`scp` and `sftp` both ride on an existing SSH connection, so anything that authenticates your `ssh` works for both with no separate setup.

Since OpenSSH 9.0, `scp` transfers over the SFTP protocol internally rather than the legacy `scp`/`rcp` wire protocol, which closed a class of path-handling vulnerabilities in the old protocol. This is transparent for ordinary use. If you hit a destination too old to speak SFTP (a legacy appliance, an old NAS), fall back explicitly:

```console
$ scp -O file.tar.gz user@dst.example.org:/srv/data/
```

Copy a file, preserving modification times and permissions:

```console
$ scp -p file.tar.gz user@dst.example.org:/srv/data/
```

Copy a directory recursively:

```console
$ scp -r src/ user@dst.example.org:/srv/data/
```

Limit bandwidth, in kilobits per second:

```console
$ scp -l 4000 file.tar.gz user@dst.example.org:/srv/data/
```

`scp` has no delta transfer, no resume, and no dry run. It re-sends the whole file every time and has nothing to offer a transfer that dies halfway except starting over. Reach for `rsync` over `ssh` instead of `scp` for anything larger than a single small file or anything you might need to resume; use `scp` for one-off, small, interactive copies where rsync is not installed.

`sftp` gives you an interactive remote-file session instead of a one-shot copy:

```console
$ sftp user@dst.example.org
```

Inside the session, `get` and `put` move files, `-r` recurses, and `-P` preserves attributes on `get`:

```console
sftp> get -rP remote-dir/ ./local-dir/
```

Resume an interrupted download or upload instead of restarting it:

```console
sftp> reget remote-file.tar.gz local-file.tar.gz
```

```console
sftp> reput local-file.tar.gz remote-file.tar.gz
```

Run a batch of commands non-interactively from a file, useful in a script where you want sftp's protocol guarantees without rsync:

```console
$ sftp -b commands.txt user@dst.example.org
```

## Moving Data Over Bad Links

A link that drops, crawls, or both changes which defaults are right. Four knobs matter.

### Compression Trades CPU for Bytes

Compression helps exactly when the link is slower than your CPU and the data is not already compressed. Enable it in rsync:

```console
$ rsync -avP -z src/ user@dst.example.org:/srv/data/
```

Pick the compression level when the default is too aggressive for the CPU you have, or not aggressive enough for the link you have:

```console
$ rsync -avP -z --compress-level=1 src/ user@dst.example.org:/srv/data/
```

Compression is close to free on text, logs, and source trees, and actively harmful on data that is already compressed: JPEG, MP4, most container images, and anything already run through gzip or zstd. Re-compressing such data burns CPU for zero size reduction and sometimes grows the output slightly. Know what is already compressed in your dataset before turning this on for everything.

SSH itself can compress independently of rsync's own `-z`; do not stack both without checking, since compressing already-compressed output wastes the same CPU for the same reason.

### Bandwidth Limits Protect the Link, Not Just the Transfer

A large transfer with no limit will happily consume a link that something else, a VoIP call, a monitoring heartbeat, another site's traffic, needs to share. Cap it explicitly in KiB/s:

```console
$ rsync -avP --bwlimit=2000 src/ user@dst.example.org:/srv/data/
```

Set the limit below the link's real sustained throughput, not its advertised speed. A link rated at 10 Mbit/s rarely sustains that under real conditions; measure first.

### Timeouts and Retries

An rsync transfer with no timeout can sit forever on a connection that has gone silent without formally closing, which you cannot tell apart from a working transfer that happens to be slow. Set one:

```console
$ rsync -avP --timeout=60 src/ user@dst.example.org:/srv/data/
```

This aborts the transfer if no data moves for 60 seconds, which gives you a clean exit status to retry on, rather than a stuck process you eventually kill by hand. Wrap the retry in a loop with backoff rather than retrying immediately; a flaky link that is failing because it is already saturated gets worse, not better, from an instant retry storm.

### Resumability Is the Point

Every pattern above exists to make the worst case (the link drops mid-transfer) cheap to recover from instead of a restart from zero. The combination that matters most for an unreliable link:

```console
$ rsync -avP --partial-dir=.rsync-partial --timeout=60 --bwlimit=2000 -z src/ user@dst.example.org:/srv/data/
```

Run the exact same command again after a drop. rsync finds the partial file, the delta algorithm compares what is already there against the source, and only the missing or differing blocks move.

## Checksumming End to End

A transfer that completes without an error is not proof the bytes are correct. Verify independently of whatever tool did the copying.

### sha256sum

Hash a file, or every file in a directory, before you send it:

```console
$ sha256sum *.tar.gz > SHA256SUMS
```

Carry `SHA256SUMS` alongside the data and verify it at the destination:

```console
$ sha256sum -c SHA256SUMS
```

```text
backup-2026-12-09.tar.gz: OK
```

A mismatch exits nonzero and names the file, so this gates cleanly in a script:

```console
$ sha256sum -c SHA256SUMS || echo "transfer corrupt, do not proceed"
```

### b3sum for Large or Many Files

BLAKE3 is built to use every core and the CPU's SIMD instructions, which makes `b3sum` substantially faster than `sha256sum` on large files or large trees, at the cost of being a separate install rather than a coreutils default:

```console
$ b3sum *.tar.gz > B3SUMS
```

```console
$ b3sum -c B3SUMS
```

Pick one algorithm per transfer and carry its manifest; mixing manifests across tools for the same dataset adds confusion with no added assurance; SHA-256 and BLAKE3 are both cryptographically strong enough that corruption detection is not where they differ, speed is.

### Verify Before the Link, Not Just After

Hash the data before it leaves the source, hash it again after it lands, and compare both against the same manifest. A file that already differs from its own manifest at the source tells you the corruption happened before the transfer even started, which rules out the network and the copy tool and sends you looking at the storage or the process that produced the file.

## Moving Data by Object Store

For data moving through S3-compatible object storage rather than directly between hosts, `rclone` works against nearly every provider with one syntax, which makes it the generic choice when you cannot predict which provider either end uses:

List what is in a remote bucket without downloading anything:

```console
$ rclone ls remote:bucket-name
```

Copy a local directory up, adding only what is missing or changed, without deleting anything at the destination:

```console
$ rclone copy ./data remote:bucket-name/data
```

Mirror a directory exactly, including deletions, after a dry run to see what would happen:

```console
$ rclone sync --dry-run ./data remote:bucket-name/data
```

Verify a transfer by checksum rather than trusting a clean exit code:

```console
$ rclone check ./data remote:bucket-name/data
```

For an AWS-specific workflow, the AWS CLI covers the same ground against S3 directly:

```console
$ aws s3 sync ./data s3://bucket-name/data
```

Object stores checksum on the way in (S3-compatible APIs reject an upload whose checksum does not match what the client declared) and most expose the stored object's checksum for later comparison, which means `rclone check` and `aws s3 sync`'s own verification are checking the same property `sha256sum -c` checks for a file-based transfer, through a different mechanism.

## Air-Gap Patterns in Generic Terms

Some transfers cross a gap with no network at all: a site with no internet connectivity, a system that is intentionally isolated for security, a piece of equipment you can only reach by carrying media to it. Three habits make this reliable instead of a leap of faith.

### One-Way Media

Write data once to media that cannot be altered after writing (write-once optical media, a drive mounted read-only immediately after writing), and treat anything carried across the gap as untrusted on arrival until verified. The point of one-way media is that nothing on the receiving side, malicious or accidental, can modify what was written before it is read, which plain removable storage used read-write does not give you.

### Verify After Every Copy, Both Directions

Hash the data before it goes onto the media, and hash it again after it comes off, on the receiving system, before using it for anything:

```console
$ sha256sum -c SHA256SUMS
```

Do this on both legs if the media passes through an intermediate system (a transfer station, a scanning workstation) on its way across the gap. Corruption can happen at either hop, and a single verification at the final destination only tells you something is wrong somewhere, not where.

### Manifests

Carry a manifest alongside the data: a plain list of every file's name, size, and checksum, plus a version or date for the whole bundle. A manifest turns "did everything arrive" from a question you answer by eye into one a script answers for you, and it is what makes `sha256sum -c` meaningful instead of a single file's checksum checked in isolation. For a bundle that updates software or configuration rather than plain data, keep the previous bundle's contents available at the destination as well, so a bad update can be rolled back without needing another trip across the gap.

## Big-File Strategies

### Split

Break a file too large for a single removable medium, or too large to comfortably retry as one unit, into fixed-size pieces:

```console
$ split -b 4G largefile.img largefile.part_
```

Reassemble them in order on the other side; shell globbing sorts the suffixes correctly as long as you let `split`'s default alphabetic suffixes do the ordering:

```console
$ cat largefile.part_* > largefile.img
```

Verify the reassembled file against a checksum taken before splitting, not against the pieces individually; a correct checksum on every piece does not prove they were concatenated in the right order.

### tar Streams

Move a directory tree as a single stream instead of many small files, which avoids the overhead of opening a connection per file and lets you pipe straight into compression or straight over the network with no intermediate archive on disk:

```console
$ tar -cf - large-dir/ | ssh user@dst.example.org 'tar -xf - -C /srv/data/'
```

Add compression in the pipeline rather than archiving first and compressing second, so you never need double the disk space for both the archive and the compressed archive at once:

```console
$ tar -cf - large-dir/ | zstd -T0 | ssh user@dst.example.org 'zstd -d | tar -xf - -C /srv/data/'
```

### zstd

zstd compresses faster than gzip at a comparable ratio, and scales across cores with `-T0` (use all available threads), which matters once a file is large enough that single-threaded compression becomes the bottleneck rather than the link:

```console
$ zstd -T0 -19 largefile.img -o largefile.img.zst
```

`-19` is near the top of the standard compression levels and costs real CPU time; drop to `-3` (the default) or lower for a quick pass where ratio matters less than speed. `--long` enables a larger match window for better ratios on very large, repetitive files, and the decompressor needs the matching `--long` (or enough memory budget) to read the result back:

```console
$ zstd -T0 --long=27 largefile.img -o largefile.img.zst
```

```console
$ zstd -d --long=27 largefile.img.zst -o largefile.img
```

## When It Breaks

### rsync Stops With "No Space Left on Device"

Symptom: a long-running transfer dies partway with `ENOSPC`.

Check what is actually full; a `--partial-dir` or the destination filesystem itself are both common culprits:

```console
$ df -h /srv/data
```

Clear whatever filled it, resume the same rsync command, and consider lowering how much the destination accumulates before you run again, such as deleting old backups with `--delete` before the next transfer rather than after.

### rsync Hangs With No Progress

Symptom: `-P` stops updating, and the process does not exit.

Confirm whether the connection is actually dead:

```console
$ ssh -o ConnectTimeout=5 user@dst.example.org echo ok
```

If the host answers but the rsync process does not, kill it and rerun with `--timeout` set, so the next hang exits on its own instead of needing a manual kill:

```console
$ rsync -avP --timeout=60 src/ user@dst.example.org:/srv/data/
```

### Checksums Do Not Match After a Transfer That Reported Success

Symptom: `sha256sum -c` fails on a file that `rsync` or `scp` exited zero on.

This means corruption happened somewhere the transfer tool's own error handling did not catch, which points at the media or hardware rather than the network protocol: a failing USB drive, a bad sector, or memory errors on one of the two hosts. Re-run the transfer to a different destination path or different media entirely rather than retrying in place, and if it keeps happening on the same hardware, stop trusting that hardware until it is tested separately.

### A Resumed rsync Re-Sends Everything Anyway

Symptom: you expected the delta algorithm to pick up where it left off, and instead the whole file transfers again.

Check whether `--whole-file` is set, explicitly or implicitly; local-to-local copies default to whole-file transfer, and some wrapper scripts set it to force full re-sends deliberately. Also check that the partial file was not deleted between attempts; without `--partial` or `--partial-dir`, a failed transfer's incomplete file is removed, and the next run has nothing to resume from.

### A zstd File Fails to Decompress With "Window Too Large"

Symptom: `zstd -d` on a file compressed with `--long` fails on the receiving system.

The decompressor needs either the same `--long` window size or enough default memory budget to match what the compressor used. Pass the matching flag:

```console
$ zstd -d --long=27 largefile.img.zst -o largefile.img
```

If the receiving system has much less memory than the sending system, compress with a smaller `--long` value in the first place rather than discovering the mismatch after the data has already crossed the link.

### scp Fails Against an Old Device With a Protocol Error

Symptom: `scp` fails immediately against an old appliance or embedded device that worked with `scp` years ago.

The device likely speaks only the legacy scp/rcp wire protocol, which modern `scp` no longer uses by default. Force it:

```console
$ scp -O file.tar.gz user@dst.example.org:/srv/data/
```

## Command Reference

Read-only or verification commands first. Commands that change or delete data are marked `!`.

| Task | Command |
| --- | --- |
| Check versions | `rsync --version`, `ssh -V` |
| Copy a tree, preserving attributes | `rsync -avP src/ user@host:/path/` |
| Dry run with reasons | `rsync -avni src/ user@host:/path/` |
| Force full-content comparison | `rsync -avP --checksum src/ user@host:/path/` |
| Resume a growing file safely | `rsync --append-verify -avP src/log user@host:/path/` |
| ! Mirror exactly, with deletions | `rsync -avP --delete src/ user@host:/path/` |
| Limit bandwidth and set a timeout | `rsync -avP --bwlimit=2000 --timeout=60 src/ user@host:/path/` |
| Copy one file over SSH | `scp -p file user@host:/path/` |
| Copy a directory over SSH | `scp -r src/ user@host:/path/` |
| Resume an sftp download | `sftp> reget remote-file local-file` |
| Hash files for a manifest | `sha256sum *.tar.gz > SHA256SUMS` |
| Verify a manifest | `sha256sum -c SHA256SUMS` |
| Hash faster, multithreaded | `b3sum *.tar.gz > B3SUMS` |
| List an object store bucket | `rclone ls remote:bucket` |
| Copy up without deleting | `rclone copy ./data remote:bucket/data` |
| ! Mirror to an object store | `rclone sync ./data remote:bucket/data` |
| Verify an object store copy | `rclone check ./data remote:bucket/data` |
| Split a file into chunks | `split -b 4G file file.part_` |
| Reassemble split chunks | `cat file.part_* > file` |
| Stream a directory over SSH | `tar -cf - dir/ \| ssh host 'tar -xf - -C /path/'` |
| Compress with all cores | `zstd -T0 -19 file -o file.zst` |
| Decompress a long-window archive | `zstd -d --long=27 file.zst -o file` |

## Sources

- [rsync manual page](https://download.samba.org/pub/rsync/rsync.1) and [rsync release notes](https://download.samba.org/pub/rsync/NEWS)
- [OpenSSH release notes](https://www.openssh.org/releasenotes.html) (scp's move to the SFTP protocol since 9.0)
- [sftp manual page](https://man.openbsd.org/sftp.1)
- [zstd manual page and releases](https://github.com/facebook/zstd/releases)
- [BLAKE3 and b3sum](https://github.com/BLAKE3-team/BLAKE3)
- [rclone documentation](https://rclone.org/docs/)
