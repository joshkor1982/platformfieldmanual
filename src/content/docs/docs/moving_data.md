---
title: "Moving Data Field Manual"
description: "Move bytes reliably and prove they arrived intact: rsync as the worked example, scp and sftp, bad links, checksum manifests, object stores with rclone and s5cmd, air gaps, and big files."
sidebar:
  label: "Moving Data"
  order: 73
---

Download the [Moving Data PDF](/field-manuals/moving_data.pdf) for offline use, the [EPUB](/field-manuals/epub/moving_data.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#moving-data-field-manual).

## About This Manual

This manual covers getting bytes from one system to another reliably: resuming a transfer that died halfway, proving the copy matches the original, moving data over a link that drops or crawls, crossing an air gap, and handling files too large for any of that to be simple. It owns file transfer and integrity checking for the series. SSH keys, configuration and jump hosts belong to [the SSH manual](/docs/ssh/), the S3 object model to [the Object Storage manual](/docs/object_storage/), and backup policy to [the Backup and Recovery manual](/docs/backup_recovery/). You need a Linux or macOS shell and SSH access to the far side.

Every command was checked against the tool's own manual page or documentation on 2026-12-09. The manual was written against **rsync 3.5.2** (released 2026-11-04), **OpenSSH 10.6** for `scp` and `sftp`, **zstd 1.6.0** (released 2026-11-23), **b3sum 1.8.9** (released 2026-12-01), **rclone 1.76.1** (released 2026-12-09) and **s5cmd 2.3.0**. Placeholders sit in angle brackets. Examples use the documentation hosts `src.example.org` and `dst.example.org`.

## What It Is

Moving data sounds like one command, and it is until the transfer is large, the link is poor, or the data matters. Three problems show up again and again:

- **Interruption.** A link drops two hours into a four-hour copy. A tool that cannot **resume** (continue from where it stopped) starts over, and on a bad link it may never finish.
- **Silent corruption.** A failing disk, bad memory or a buggy copy step changes bytes without any tool reporting an error. Only a **checksum** catches it: a short fingerprint computed from the content (for example, SHA-256), which changes completely if a single bit changes. A **manifest** is a file listing the checksum of every file in a set, so the receiver can verify the whole set with one command.
- **Shared or slow links.** A transfer that takes the whole link starves everything else on it, and one that ignores the link's real speed fails in confusing ways.

The tools below each solve a different part of that. Pick by the job:

| Job | Tool |
| --- | --- |
| Copy or sync a directory tree between hosts, resumably | `rsync` over SSH |
| Quick one-off copy of a small file | `scp` |
| Interactive remote file session, or resume one file | `sftp` |
| Copy to, from or between object stores and other cloud storage | `rclone` |
| Highly parallel copies within S3 | `s5cmd` |
| Many small files over one stream | `tar` piped through `ssh` |
| Prove the bytes arrived intact | `sha256sum` or `b3sum` with a manifest |

Check which versions you have before trusting any command below. Print the rsync version:

```console
$ rsync --version
```

Print the OpenSSH version:

```console
$ ssh -V
```

On recent macOS releases, `/usr/bin/rsync` is `openrsync`, a separate implementation that reports "rsync version 2.6.9 compatible" and lacks several options used here, such as `--append-verify` and `--info=progress2`. Install the upstream rsync from a package manager when you need them.

## rsync: The Worked Example

rsync is the default answer for moving a directory tree between two systems, because it does three things a plain copy does not: it transfers only the parts of a file that changed, it resumes a broken transfer instead of restarting it, and it can confirm afterward that source and destination match. rsync 3.5.0 (August 2026) fixed 33 security issues in path handling and the daemon protocol, so run 3.5.0 or later on both ends.

### Delta Transfer, in Two Sentences

Over a network, rsync does not resend a changed file whole: the receiver sends checksums of the blocks of its existing copy, the sender finds which of those blocks already exist in the new version using a rolling checksum, and only the missing data crosses the link. That is why changing one line of a large log file sends kilobytes instead of gigabytes; between two local paths rsync skips the algorithm and copies whole files, because on a fast local disk the delta costs more than it saves.

### The Command You Will Run Most

Copy a directory, preserving permissions, timestamps, symlinks and ownership where possible, with progress shown:

```console
$ rsync -avP src/ user@dst.example.org:/srv/data/
```

`-a` is archive mode, shorthand for `-rlptgoD` (recurse, and preserve symlinks, permissions, times, group, owner, and device and special files). It does not include ACLs (`-A`), extended attributes (`-X`) or hard links (`-H`); add them when you need them. `-v` is verbose. `-P` combines `--partial` and `--progress`, so you see per-file progress and an interrupted transfer keeps its partial file instead of deleting it.

The trailing slash on the source matters. `src/` copies the contents of `src` into the destination; `src` without a slash copies the directory itself, one level deeper (`/srv/data/src/`). This is the most common rsync mistake.

### Dry Run First

See exactly what would change, with no bytes moved. `-n` is `--dry-run`, and `-i` (`--itemize-changes`) prints a code per file explaining why it would transfer:

```console
$ rsync -avni src/ user@dst.example.org:/srv/data/
```

A line such as `>f.st...... a.txt` means a file (`f`) would be sent (`>`) because its size (`s`) and modification time (`t`) differ.

### Over SSH Explicitly

rsync uses SSH as its transport when you give it a `user@host:path` destination. Name the SSH command explicitly when you need a non-default port or a specific key:

```console
$ rsync -avP -e "ssh -p 2222 -i ~/.ssh/transfer_key" src/ user@dst.example.org:/srv/data/
```

For jump hosts and per-host settings, put them in `~/.ssh/config` instead and let rsync pick them up; [the SSH manual](/docs/ssh/) covers both.

### `--checksum`: When Timestamps Lie

By default rsync decides whether a file needs transferring from its size and modification time alone (the "quick check"), not its content. That is fast and usually right. It goes wrong when a tool resets modification times, when a file is restored from a backup, or when clocks drift: the quick check can skip a file whose content differs.

Force a full-content comparison on both ends before transferring:

```console
$ rsync -avP --checksum src/ user@dst.example.org:/srv/data/
```

This reads every file completely on both sides before anything moves, so reserve it for verification runs and for data whose timestamps you distrust, not for the everyday sync.

### Partial Transfers and Resuming

`-P` already keeps a partial file on failure. Keep partial files in a separate directory instead, so an interrupted large transfer never leaves a half-written file where something else might read it:

```console
$ rsync -avP --partial-dir=.rsync-partial src/ user@dst.example.org:/srv/data/
```

For a file that only ever grows (an append-only log shipped while it is written), send only the new bytes. `--append-verify` appends the missing tail and then checks the whole file, existing bytes included, against the source; plain `--append` skips that check, which is faster and riskier:

```console
$ rsync --append-verify -avP src/growing.log user@dst.example.org:/srv/data/
```

Neither append mode is safe for a file that can shrink or be rewritten in place.

### Delete Modes

Make the destination match the source exactly, removing files at the destination that no longer exist at the source.

:::caution
`--delete` removes files at the destination. Run the same command with `-n` first on anything you cannot restore, and double-check which side is the source.
:::

```console
$ rsync -avP --delete src/ user@dst.example.org:/srv/data/
```

Three variants change when deletions happen relative to the transfer, which matters when disk space or consistency during the run is tight:

| Flag | Deletes | Use When |
| --- | --- | --- |
| `--delete-before` | Before any file transfers | Destination disk space is tight and you need room first |
| `--delete-during` | As each directory is processed (the default for `--delete`) | Usually what you want |
| `--delete-after` | After every file has transferred | The destination should never lose a file mid-run that the source still has |

Exclude paths you never want deleted or copied, such as a destination-only log directory:

```console
$ rsync -avP --delete --exclude=logs/ src/ user@dst.example.org:/srv/data/
```

### A Local Copy Behaves Differently

Copying between two paths on the same machine (no `host:` in either argument) skips the delta algorithm and copies whole files (`--whole-file` is the default for local transfers). That is correct and fast. `-z` and `--bwlimit` do nothing useful on a local copy, because there is no network link for them to act on.

## scp and sftp, in Brief

rsync is not always installed on the far side, and sometimes you need one file now. `scp` and `sftp` ride on an existing SSH connection, so anything that authenticates your `ssh` works for both with no separate setup.

Since OpenSSH 9.0, `scp` uses the SFTP protocol underneath instead of the legacy SCP protocol, which closed a class of path-handling problems. This is invisible for ordinary use. For a destination too old to speak SFTP (a legacy appliance, an old NAS), [When It Breaks](#scp-fails-against-an-old-device-with-a-protocol-error) shows the fallback.

Copy a file, preserving modification time and permissions:

```console
$ scp -p file.tar.gz user@dst.example.org:/srv/data/
```

Copy a directory recursively:

```console
$ scp -r src/ user@dst.example.org:/srv/data/
```

Limit bandwidth; `scp -l` takes kilobits per second, unlike rsync's kibibytes:

```console
$ scp -l 4000 file.tar.gz user@dst.example.org:/srv/data/
```

`scp` has no delta transfer, no resume and no dry run. Use rsync over SSH for anything larger than a small file or anything you might need to resume.

`sftp` gives you an interactive remote-file session instead of a one-shot copy:

```console
$ sftp user@dst.example.org
```

Inside the session, `get` and `put` move files. `-R` recurses and `-p` preserves modification times and permissions:

```console
sftp> get -Rp remote-dir local-dir
```

Resume an interrupted download (`reget` is `get -a`):

```console
sftp> reget remote-file.tar.gz local-file.tar.gz
```

Resume an interrupted upload (`reput` is `put -a`):

```console
sftp> reput local-file.tar.gz remote-file.tar.gz
```

Resuming assumes the partial copy matches the start of the original. Verify the finished file with a checksum, as in [Checksumming End to End](#checksumming-end-to-end).

Run a batch of commands from a file without a prompt. In batch mode `sftp` stops at the first failing `get`, `put` or similar command, which suits scripts:

```console
$ sftp -b commands.txt user@dst.example.org
```

## Moving Data Over Bad Links

A link that drops, crawls, or both changes which settings are right. Four controls matter.

### Compression Trades CPU for Bytes

Compression helps when the link is slower than your CPU and the data is not already compressed. Enable it in rsync:

```console
$ rsync -avP -z src/ user@dst.example.org:/srv/data/
```

Set the level when the default is too heavy for the CPU you have, or too light for the link:

```console
$ rsync -avP -z --compress-level=1 src/ user@dst.example.org:/srv/data/
```

When both ends run rsync 3.2.0 or later they negotiate the algorithm (zstd, lz4 or zlib) and pick the strongest both support. rsync also skips compression for files whose suffix marks them as already compressed (`.gz`, `.zst`, `.jpg`, `.mp4` and others; see `--skip-compress`). Compression is close to free on text, logs and source trees and wasted on JPEG, video, most container image layers and anything already run through gzip or zstd.

SSH can compress too (`ssh -C`). Do not stack it on rsync's `-z`, because compressing compressed output burns CPU for nothing.

### Bandwidth Limits Protect the Link

A transfer with no limit will take a link that something else needs: a voice call, a monitoring heartbeat, another site's traffic. Cap it. rsync's `--bwlimit` is in units of 1024 bytes per second, so `2000` is about 2 MB/s:

```console
$ rsync -avP --bwlimit=2000 src/ user@dst.example.org:/srv/data/
```

Set the limit below the link's measured sustained throughput, not its advertised speed.

### Timeouts and Retries

An rsync transfer with no timeout can sit forever on a connection that went silent without closing, and you cannot tell it apart from a slow transfer. Set an I/O timeout:

```console
$ rsync -avP --timeout=60 src/ user@dst.example.org:/srv/data/
```

rsync now exits with an error if no data moves for 60 seconds, which gives a script a clean failure to retry on. Retry with a growing pause between attempts rather than immediately; a link that fails because it is saturated gets worse under an instant retry storm.

### Resumability Is the Point

Every control above makes the worst case, a drop mid-transfer, cheap to recover from. The combination for an unreliable link:

```console
$ rsync -avP --partial-dir=.rsync-partial --timeout=60 --bwlimit=2000 -z src/ user@dst.example.org:/srv/data/
```

Run the same command again after a drop. rsync finds the partial file, compares it against the source with the delta algorithm, and sends only what is missing.

## Checksumming End to End

A transfer that finishes without an error is not proof the bytes are correct. Verify independently of whatever tool did the copying.

### sha256sum

Hash every file you are about to send into a manifest:

```console
$ sha256sum *.tar.gz > SHA256SUMS
```

Carry `SHA256SUMS` with the data and verify it at the destination:

```console
$ sha256sum -c SHA256SUMS
```

```text
backup-2026-12-09.tar.gz: OK
```

A mismatch prints `FAILED` for the file and exits nonzero, so it gates cleanly in a script:

```console
$ sha256sum -c SHA256SUMS || echo "transfer corrupt, do not proceed"
```

On macOS, `shasum -a 256` writes and checks the same manifest format (`shasum -a 256 -c SHA256SUMS`).

### b3sum for Large or Many Files

BLAKE3 uses every core and the CPU's vector instructions, so `b3sum` hashes large files and large trees much faster than `sha256sum`. It is a separate install (prebuilt binaries are on the BLAKE3 releases page) rather than part of coreutils. Write a manifest:

```console
$ b3sum *.tar.gz > B3SUMS
```

Check it at the destination:

```console
$ b3sum -c B3SUMS
```

Pick one algorithm per transfer and carry its manifest. SHA-256 and BLAKE3 both detect corruption reliably; they differ in speed, not in how well they catch a flipped bit.

### Verify Before the Link, Not Just After

Hash the data before it leaves the source, verify it again after it lands, and compare both against the same manifest. A file that already fails its manifest at the source tells you the damage happened before the transfer started, which rules out the network and the copy tool and points at the storage or the process that produced the file.

## Moving Data by Object Store

When data moves through S3-compatible object storage rather than directly between hosts, the tools change but the rules do not: copy resumably, then verify. [The Object Storage manual](/docs/object_storage/) explains buckets, keys and multipart uploads; this section covers the transfer tools.

### rclone

`rclone` speaks S3, Google Cloud Storage, Azure Blob, SFTP and dozens of other backends with one syntax, which makes it the generic choice when the two ends are different kinds of storage. A **remote** is a named, configured endpoint. Configure one interactively:

```console
$ rclone config
```

List what is in a bucket without downloading anything:

```console
$ rclone ls remote:example-bucket
```

Copy a local directory up, adding only what is missing or changed and deleting nothing at the destination:

```console
$ rclone copy ./data remote:example-bucket/data
```

Preview an exact mirror, including deletions, before you run it for real:

```console
$ rclone sync --dry-run ./data remote:example-bucket/data
```

:::caution
`rclone sync` deletes files at the destination that are not in the source. Run it with `--dry-run` first, and check which side is the source.
:::

Verify that both sides match. `rclone check` compares sizes and hashes (MD5 or SHA-1, whichever both sides support) and exits nonzero on any difference:

```console
$ rclone check ./data remote:example-bucket/data
```

When one side cannot provide a hash, `--download` reads the data from both ends and compares it byte for byte.

### s5cmd

`s5cmd` is built for parallelism inside S3: it runs many requests at once from a pool of workers (256 by default), which makes it much faster than `aws s3 cp` for jobs with many objects. Its latest release, 2.3.0, dates from December 2024. Copy a prefix down with a wildcard:

```console
$ s5cmd --endpoint-url https://s3.example.test cp 's3://example-bucket/logs/2026/*' /data/logs/
```

Run a file of commands concurrently, one operation per line:

```console
$ s5cmd --endpoint-url https://s3.example.test run commands.txt
```

### aws s3 sync

For work that stays inside AWS, the AWS CLI covers the same ground:

```console
$ aws s3 sync ./data s3://example-bucket/data
```

`aws s3 sync` decides what to copy from size and modification time, not content, so treat it like rsync's quick check. Current AWS CLI and SDK releases attach a CRC checksum to every upload, and S3 rejects an upload whose data does not match it; that protects the trip over the network. Neither tool proves the object still matches your source file later. For that, verify with `rclone check`, or download and check against your manifest.

## Air-Gap Patterns in Generic Terms

Some transfers cross a gap with no network at all: a site with no internet connection, a system isolated on purpose for security, or equipment you can only reach by carrying media to it. Three habits make this reliable instead of a leap of faith. Tools such as [Zarf](/docs/zarf/) package software for this case; the habits below apply to whatever you carry.

### One-Way Media

Write data once to media that cannot be altered afterward (write-once optical media, or a drive mounted read-only immediately after writing), and treat anything carried across the gap as untrusted until verified. One-way media means nothing on the receiving side, malicious or accidental, can change what was written before it is read; ordinary removable storage used read-write does not give you that.

### Verify After Every Copy, Both Directions

Hash the data before it goes onto the media, and verify it again after it comes off, on the receiving system, before using it for anything:

```console
$ sha256sum -c SHA256SUMS
```

Verify on every leg if the media passes through an intermediate system (a transfer station or a scanning workstation). Corruption can happen at any hop, and a single check at the final destination only tells you something is wrong somewhere, not where.

### Manifests

Carry a manifest with the data: every file's name, size and checksum, plus a version or date for the whole bundle. A manifest turns "did everything arrive" from a question you answer by eye into one a script answers. Protect the manifest itself, for example by signing it ([the Cosign manual](/docs/cosign/) covers signing artifacts), so a tampered bundle cannot ship a matching tampered manifest. For a bundle that updates software or configuration, keep the previous bundle at the destination so a bad update can roll back without another trip across the gap.

## Big-File Strategies

Some files are too big for one piece of media, or too big to retry as a single unit on a weak link. Three techniques handle them.

### Split

Break a large file into fixed-size pieces:

```console
$ split -b 4G largefile.img largefile.part_
```

Reassemble them in order on the other side. `split` names the pieces with alphabetic suffixes (`aa`, `ab`, ...), which the shell's wildcard sorts in the right order:

```console
$ cat largefile.part_* > largefile.img
```

Verify the reassembled file against a checksum taken before splitting. A correct checksum on every piece does not prove they were joined in the right order.

### tar Streams

Many small files transfer slowly because each one costs a round trip. Move a directory tree as one stream instead, with no intermediate archive on disk:

```console
$ tar -cf - large-dir/ | ssh user@dst.example.org 'tar -xf - -C /srv/data/'
```

Add compression inside the pipeline, so you never need disk space for an archive and a compressed archive at once:

```console
$ tar -cf - large-dir/ | zstd -T0 | ssh user@dst.example.org 'zstd -d | tar -xf - -C /srv/data/'
```

A stream cannot resume. If it breaks, it starts over, so prefer rsync for large trees on unreliable links.

### zstd

zstd compresses faster than gzip at a similar or better ratio, and `-T0` uses every core, which matters once a file is large enough that single-threaded compression becomes the bottleneck rather than the link:

```console
$ zstd -T0 -19 largefile.img -o largefile.img.zst
```

The standard levels run from 1 to 19 (default 3); `--ultra` enables 20 to 22 at a large memory cost. `-19` costs real CPU time, so drop to the default or lower when speed matters more than ratio.

`--long` enables long-distance matching, which finds repeats far apart in very large files. The default window is 2^27 bytes (128 MiB), which any zstd decompresses without extra flags. A larger window, such as 2^30 (1 GiB), needs the same flag, or a matching `--memory=` limit, on the decompressing side. Compress with a 1 GiB window:

```console
$ zstd -T0 --long=30 largefile.img -o largefile.img.zst
```

Decompress it with the same window:

```console
$ zstd -d --long=30 largefile.img.zst -o largefile.img
```

## When It Breaks

### rsync Stops With "No Space Left on Device"

Symptom: a long transfer dies partway with `No space left on device` (`ENOSPC`).

Check which file system is full; the destination itself and the `--partial-dir` are both common culprits:

```console
$ df -h /srv/data
```

Free space, then rerun the same rsync command to resume. If the destination is filling with files the source no longer has, `--delete-before` clears them before the transfer instead of after.

### rsync Hangs With No Progress

Symptom: `-P` output stops updating and the process does not exit.

Check whether the remote host still answers:

```console
$ ssh -o ConnectTimeout=5 user@dst.example.org echo ok
```

If the host answers but rsync does not, stop rsync and rerun it with `--timeout`, so the next hang exits on its own:

```console
$ rsync -avP --timeout=60 src/ user@dst.example.org:/srv/data/
```

### rsync Rejects an Option on macOS

Symptom: `rsync: unrecognized option` for a flag such as `--append-verify` or `--info=progress2`, and `rsync --version` prints `openrsync`.

macOS ships `openrsync`, which implements a subset of rsync's options. Install upstream rsync from a package manager and call it by its full path, or drop the option.

### Checksums Do Not Match After a Transfer That Reported Success

Symptom: `sha256sum -c` reports `FAILED` on a file that `rsync` or `scp` copied without error.

Corruption happened somewhere the transfer tool's own checks did not cover, which points at storage or hardware rather than the network protocol: a failing USB drive, a bad sector, or memory errors on one of the hosts. Check the source against its own manifest first, as in [Verify Before the Link](#verify-before-the-link-not-just-after). Then copy to a different destination path or different media rather than retrying in place, and if it recurs on the same hardware, stop trusting that hardware until it is tested.

### A Resumed rsync Re-Sends Everything Anyway

Symptom: you expected the delta algorithm to pick up where it stopped, and the whole file transfers again.

Check whether `--whole-file` is in effect: local-to-local copies use it by default, some wrapper scripts set it, and with it set rsync discards partial files. Also check that the partial file survived: without `--partial` or `--partial-dir`, rsync deletes an interrupted file, and the next run has nothing to resume from.

### zstd Fails to Decompress: Window Size Larger Than Maximum

Symptom: `zstd -d` fails with `Frame requires too much memory for decoding` and `Window size larger than maximum`, followed by a hint naming the `--long` value or `--memory` limit that would decode it.

The file was compressed with a `--long` window above the default 128 MiB. Pass the same window to the decompressor:

```console
$ zstd -d --long=30 largefile.img.zst -o largefile.img
```

If the receiving system has much less memory than the sender, compress with a smaller window in the first place, before the data crosses the link.

### scp Fails Against an Old Device With a Protocol Error

Symptom: `scp` fails immediately against an old appliance or embedded device that used to accept it.

The device likely lacks SFTP and speaks only the legacy SCP protocol, which modern `scp` no longer uses by default. Force the legacy protocol:

```console
$ scp -O file.tar.gz user@dst.example.org:/srv/data/
```

## Quick Reference

Commands that change or delete data at the destination are marked `!`.

| Task | Command |
| --- | --- |
| Check versions | `rsync --version`, `ssh -V` |
| Copy a tree, preserving attributes | `rsync -avP src/ user@host:/path/` |
| Dry run with reasons | `rsync -avni src/ user@host:/path/` |
| Force full-content comparison | `rsync -avP --checksum src/ user@host:/path/` |
| Keep partial files aside | `rsync -avP --partial-dir=.rsync-partial src/ user@host:/path/` |
| Resume a growing file safely | `rsync --append-verify -avP src/log user@host:/path/` |
| ! Mirror exactly, with deletions | `rsync -avP --delete src/ user@host:/path/` |
| Limit bandwidth (KiB/s) and set a timeout | `rsync -avP --bwlimit=2000 --timeout=60 src/ user@host:/path/` |
| Copy one file over SSH | `scp -p file user@host:/path/` |
| Limit scp bandwidth (Kbit/s) | `scp -l 4000 file user@host:/path/` |
| Force the legacy SCP protocol | `scp -O file user@host:/path/` |
| Resume an sftp download | `sftp> reget remote-file local-file` |
| Hash files into a manifest | `sha256sum *.tar.gz > SHA256SUMS` |
| Verify a manifest | `sha256sum -c SHA256SUMS` |
| Hash faster, multithreaded | `b3sum *.tar.gz > B3SUMS` |
| List a bucket | `rclone ls remote:bucket` |
| Copy up without deleting | `rclone copy ./data remote:bucket/data` |
| ! Mirror to an object store | `rclone sync ./data remote:bucket/data` |
| Verify an object store copy | `rclone check ./data remote:bucket/data` |
| Parallel S3 copy | `s5cmd cp 's3://bucket/prefix/*' <dir>/` |
| Split a file into pieces | `split -b 4G file file.part_` |
| Reassemble pieces | `cat file.part_* > file` |
| Stream a directory over SSH | `tar -cf - dir/ \| ssh host 'tar -xf - -C /path/'` |
| Compress with all cores | `zstd -T0 -19 file -o file.zst` |
| Decompress a 1 GiB-window archive | `zstd -d --long=30 file.zst -o file` |

## Sources

- [rsync manual page](https://download.samba.org/pub/rsync/rsync.1): archive mode, delete modes, `--bwlimit` units, `--append-verify`, `--partial-dir` and whole-file defaults.
- [rsync release notes](https://download.samba.org/pub/rsync/NEWS): 3.5.2 release date and the 3.5.0 security fixes.
- [OpenSSH release notes](https://www.openssh.com/releasenotes.html): current release and scp's switch to the SFTP protocol in 9.0.
- [scp manual page](https://man.openbsd.org/scp.1) and [sftp manual page](https://man.openbsd.org/sftp.1): `-O`, `-l` units, `get -Rp`, `reget`, `reput` and batch mode.
- [GNU coreutils sha2 utilities](https://www.gnu.org/software/coreutils/manual/html_node/sha2-utilities.html): `sha256sum` and `--check`.
- [BLAKE3 and b3sum](https://github.com/BLAKE3-team/BLAKE3): `b3sum` options, `--check` and releases.
- [rclone check](https://rclone.org/commands/rclone_check/) and [rclone sync](https://rclone.org/commands/rclone_sync/): hash comparison, `--download` and deletion behavior.
- [s5cmd](https://github.com/peak/s5cmd): worker pool, `run` mode and `--endpoint-url`.
- [Data integrity protections for Amazon S3](https://docs.aws.amazon.com/sdkref/latest/guide/feature-dataintegrity.html): default upload checksums in current AWS SDKs and the CLI.
- [zstd releases](https://github.com/facebook/zstd/releases): 1.6.0 release and CLI changes.
