---
title: "Moving Data Field Manual"
description: "Move bytes reliably and prove they arrived intact: rsync as the worked example, scp and sftp, bad links, checksum manifests, object stores with rclone and s5cmd, air gaps, and big files."
sidebar:
  label: "Moving Data"
  order: 90
---

Download the [Moving Data PDF](/field-manuals/moving_data.pdf) for offline use, the [EPUB](/field-manuals/epub/moving_data.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#moving-data-field-manual).

## About This Manual

This manual covers how to get bytes from one system to another reliably: resume a transfer that died halfway, prove the copy matches the original, move data over a link that drops or is slow, cross an air gap (a break with no network, which you cross by carrying media), and handle files too large for one piece of media. It owns file transfer and integrity checking for the series. SSH keys, configuration and jump hosts belong to [the SSH manual](/docs/ssh/), the S3 object model to [the Object Storage manual](/docs/object_storage/), and backup policy to [the Backup and Recovery manual](/docs/backup_recovery/). You need a Linux or macOS shell and SSH access to the far side. To copy a directory now, go to [Copy a Directory Tree](#copy-a-directory-tree). On a link that keeps dropping, go to [Moving Data Over Bad Links](#moving-data-over-bad-links). To prove a copy is intact, go to [Checksumming End to End](#checksumming-end-to-end). When a transfer fails, go to [Failure Modes and Fixes](#failure-modes-and-fixes).

Every command was checked against the tool's own manual page or documentation on 2026-12-09. The manual was written against **rsync 3.5.2** (released 2026-11-04), **OpenSSH 10.6** for `scp` and `sftp`, **zstd 1.6.0** (released 2026-11-23), **b3sum 1.8.9** (released 2026-12-01), **rclone 1.76.1** (released 2026-12-09) and **s5cmd 2.3.0**. Placeholders sit in angle brackets. Examples use the documentation hosts `src.example.org` and `dst.example.org`.

## Purpose and Scope

Copying a file is one command. It stops being that simple when the transfer is large, the link (the network path between the two systems) is poor, or the data matters. Three problems come up again and again:

- **Interruption.** A link drops two hours into a four-hour copy. A tool that cannot **resume** (continue from where it stopped) starts over, and on a bad link it may never finish.
- **Silent corruption.** A failing disk, bad memory or a faulty copy step changes bytes, and no tool reports an error. Only a **checksum** catches it. A checksum is a short fingerprint computed from the content (for example, with the SHA-256 algorithm), and it changes completely if a single bit changes. A **manifest** is a file that lists the checksum of every file in a set, so the receiver can verify the whole set with one command.
- **Shared or slow links.** A transfer that takes the whole link starves everything else on it. A transfer that ignores the link's real speed fails in ways that are hard to diagnose.

Each tool in this manual solves a different part of these problems. Most of them use SSH (Secure Shell, the encrypted remote login protocol) to reach the far side. S3 below means the object storage API that Amazon S3 defined and that many other object stores also implement. Pick the tool by the job:

| Job | Tool |
| --- | --- |
| Copy or sync a directory tree between hosts, resumably | `rsync` over SSH |
| Copy one small file once | `scp` |
| Open an interactive remote file session, or resume one file | `sftp` |
| Copy to, from or between object stores and other cloud storage | `rclone` |
| Run many copies in parallel within S3 | `s5cmd` |
| Send many small files as one stream | `tar` piped through `ssh` |
| Prove the bytes arrived intact | `sha256sum` or `b3sum` with a manifest |

Check which versions you have before you trust any command below. Print the rsync version:

```console
$ rsync --version
```

Print the OpenSSH version:

```console
$ ssh -V
```

On recent macOS releases, `/usr/bin/rsync` is `openrsync`, a separate implementation. It reports "rsync version 2.6.9 compatible" and lacks several options this manual uses, such as `--append-verify` and `--info=progress2`. Install the upstream rsync from a package manager when you need them.

## rsync: The Worked Example

rsync is the default tool for moving a directory tree between two systems. It does three things a plain copy does not: it sends only the parts of a file that changed, it resumes a broken transfer instead of restarting it, and it can confirm afterward that source and destination match. rsync 3.5.0 (August 2026) fixed 33 security issues in path handling and the daemon protocol, so run 3.5.0 or later on both ends.

### rsync Delta Transfer Algorithm

Over a network, rsync does not resend a changed file whole. It uses the **delta transfer** algorithm instead. The receiver splits its existing copy into blocks and sends a checksum of each block. The sender slides a rolling checksum (one that is cheap to update one byte at a time) through the new version to find which of those blocks it already contains. Only the data the receiver does not have crosses the link. The figure shows the order of those steps for a file with one changed block.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/moving_data-light.svg" alt="rsync delta transfer of one changed file. The receiver already holds an old copy made of blocks A, B, C and D; the sender has a new version A, B, X, D. 1: the receiver splits its old copy into blocks and computes a checksum of each block. 2: those block checksums cross the link to the sender. 3: the sender slides a rolling checksum through the new version, byte by byte, and finds blocks A, B and D, which the receiver already has. 4: only a short delta crosses the link: copy A, B and D from the old copy, plus the literal bytes of X. 5: the receiver builds the new copy from its own old blocks and those new bytes, then checks a whole-file checksum." width="760" height="376" loading="lazy" />
  <img class="fig-d" src="/diagrams/moving_data-dark.svg" alt="" aria-hidden="true" width="760" height="376" loading="lazy" />
  <figcaption>Only the block checksums and a short delta cross the link. The receiver rebuilds the new file mostly from blocks it already holds, so one changed block costs little more than that block plus the checksums.</figcaption>
</figure>

For example, if you change one line of a large log file, rsync sends kilobytes instead of gigabytes. Between two paths on the same machine, rsync skips the delta transfer and copies whole files, because on a fast local disk the delta costs more than it saves.

### Copy a Directory Tree

This is the command you run most. It copies a directory and preserves permissions, timestamps, symlinks and, where possible, ownership, and it shows progress:

```console
$ rsync -avP src/ user@dst.example.org:/srv/data/
```

The flags mean:

- `-a` is archive mode, shorthand for `-rlptgoD`: recurse, and preserve symlinks, permissions, times, group, owner, and device and special files. It does not include ACLs (`-A`), extended attributes (`-X`) or hard links (`-H`); add them when you need them.
- `-v` is verbose.
- `-P` combines `--partial` and `--progress`. You see progress per file, and an interrupted transfer keeps its partial file instead of deleting it.

The trailing slash on the source matters. `src/` copies the contents of `src` into the destination. `src` without a slash copies the directory itself, one level deeper (`/srv/data/src/`). This is the most common rsync mistake.

### Preview Changes With a Dry Run

A dry run shows what would change, with no bytes moved. `-n` is `--dry-run`, and `-i` (`--itemize-changes`) prints a code for each file that says why it would transfer:

```console
$ rsync -avni src/ user@dst.example.org:/srv/data/
```

A line such as `<f.st...... a.txt` means a file (`f`) would be sent to the remote host (`<`) because its size (`s`) and modification time (`t`) differ. A line such as `<f+++++++++ b.txt` means the file does not exist at the destination yet. When the destination is local, as in a pull from a remote host or a copy between two local paths, the line starts with `>` (received) instead of `<`.

### Choose the SSH Port or Key

rsync uses SSH as its transport when you give it a `user@host:path` destination. Name the SSH command with `-e` when you need a non-default port or a specific key:

```console
$ rsync -avP -e "ssh -p 2222 -i ~/.ssh/transfer_key" src/ user@dst.example.org:/srv/data/
```

For jump hosts and settings per host, put them in `~/.ssh/config` instead, and rsync picks them up. [The SSH manual](/docs/ssh/) covers both.

### Compare File Content With `--checksum`

By default rsync decides whether a file needs transferring from its size and modification time alone, not its content. rsync calls this the "quick check". It is fast and usually right. It goes wrong when a tool resets modification times, when a file is restored from a backup, or when clocks drift. In those cases the quick check can skip a file whose content differs.

Force a full-content comparison on both ends before transferring:

```console
$ rsync -avP --checksum src/ user@dst.example.org:/srv/data/
```

This reads every file completely on both sides before anything moves. Use it for verification runs and for data whose timestamps you do not trust, not for the everyday sync.

### Resume an Interrupted Transfer

`-P` already keeps a partial file when a transfer fails. To keep partial files in a separate directory instead, use `--partial-dir`. Then an interrupted large transfer never leaves a half-written file where another program might read it:

```console
$ rsync -avP --partial-dir=.rsync-partial src/ user@dst.example.org:/srv/data/
```

To resume, run the same command again. rsync finds the partial file and sends only what is missing.

For a file that only grows (for example, an append-only log that you ship while it is written), send only the new bytes. `--append-verify` appends the missing end of the file and then checks the whole file, existing bytes included, against the source. Plain `--append` skips that check, which is faster and riskier:

```console
$ rsync --append-verify -avP src/growing.log user@dst.example.org:/srv/data/
```

Neither append mode is safe for a file that can shrink or be rewritten in place.

### Mirror the Source and Delete Extra Files

`--delete` makes the destination match the source exactly: it removes files at the destination that no longer exist at the source.

:::caution
`--delete` removes files at the destination. Run the same command with `-n` first on anything you cannot restore, and check which side is the source.
:::

```console
$ rsync -avP --delete src/ user@dst.example.org:/srv/data/
```

These variants change when deletions happen relative to the transfer. The choice matters when destination disk space is tight, or when readers use the destination during the run:

| Flag | Deletes | Use When |
| --- | --- | --- |
| `--delete-before` | Before any file transfers | Destination disk space is tight and you need room first |
| `--delete-during` | As each directory is processed (the default for `--delete`) | Usually what you want |
| `--delete-delay` | Finds deletions during the transfer, deletes them after it | Old files must stay until the run ends; faster than `--delete-after` |
| `--delete-after` | After every file has transferred | Old files must stay until the run ends, or new per-directory filter files must apply to this run's deletions |

Exclude paths that you never want copied or deleted, such as a log directory that exists only at the destination. Excluded paths are protected from `--delete` unless you also pass `--delete-excluded`:

```console
$ rsync -avP --delete --exclude=logs/ src/ user@dst.example.org:/srv/data/
```

### Copy Between Two Local Paths

When neither argument has a `host:` part, the copy is local. rsync then skips the delta transfer and copies whole files (`--whole-file` is the default for local transfers). That is correct and fast. `-z` usually adds CPU work without helping a local copy. `--bwlimit` still works: it caps the rate of rsync's own data stream, which can reduce pressure on shared storage, but it does not limit every disk operation on the system.

## scp and sftp, in Brief

rsync is not always installed on the far side, and sometimes you need one file now. `scp` and `sftp` use SSH directly, so anything that authenticates your `ssh` command also works for them, with no separate setup.

Since OpenSSH 9.0, `scp` uses the SFTP protocol underneath instead of the legacy SCP protocol. This removed a class of path-handling problems. You do not notice the change in ordinary use. For a destination too old to support SFTP (a legacy appliance or an old NAS), [Failure Modes and Fixes](#scp-fails-against-an-old-device-with-a-protocol-error) shows the fallback.

Copy a file, preserving modification time and permissions:

```console
$ scp -p file.tar.gz user@dst.example.org:/srv/data/
```

Copy a directory recursively:

```console
$ scp -r src/ user@dst.example.org:/srv/data/
```

Limit bandwidth. `scp -l` counts in kilobits per second, while rsync's `--bwlimit` counts in units of 1024 bytes per second. This example caps `scp` at about 4 Mbit/s:

```console
$ scp -l 4000 file.tar.gz user@dst.example.org:/srv/data/
```

`scp` has no delta transfer, no resume and no dry run. Use rsync over SSH for anything larger than a small file, or anything you might need to resume.

`sftp` opens an interactive remote file session instead of a single copy:

```console
$ sftp user@dst.example.org
```

Inside the session, `get` downloads and `put` uploads. `-R` recurses and `-p` preserves modification times and permissions:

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

To run `sftp` from a script, put the commands in a file and run them without a prompt. In batch mode, `sftp` stops at the first `get`, `put` or similar command that fails, so the script sees the failure:

```console
$ sftp -b commands.txt user@dst.example.org
```

## Moving Data Over Bad Links

When a link drops or is slow, the right rsync settings change. Four controls matter: compression, a bandwidth limit, a timeout with retries, and the resume behavior from [Resume an Interrupted Transfer](#resume-an-interrupted-transfer).

### Compress Data on a Slow Link

Compression uses CPU time to send fewer bytes. It helps when the link is slower than your CPU and the data is not already compressed. Enable it in rsync:

```console
$ rsync -avP -z src/ user@dst.example.org:/srv/data/
```

Set the level when the default uses too much CPU for your machine, or compresses too little for the link:

```console
$ rsync -avP -z --compress-level=1 src/ user@dst.example.org:/srv/data/
```

When both ends run rsync 3.2.0 or later, they negotiate the algorithm: they pick the first one in the order zstd, lz4, zlib that both ends support. Do not rely on filename suffixes to avoid recompressing data: the rsync manual states that `--skip-compress` currently has no effect, because no compression method supports per-file changes. Omit `-z` for an already-compressed dataset, or send compressible and compressed files as separate transfers with different settings. Compression saves a lot on text, logs and source trees. It saves nothing on JPEG, video, most container image layers, and anything already compressed with gzip or zstd.

SSH can compress too (`ssh -C`). Do not combine it with rsync's `-z`: compressing data that is already compressed uses CPU and saves nothing.

### Limit Bandwidth So Other Traffic Still Flows

A transfer with no limit takes as much of the link as it can, including capacity that other traffic needs: a voice call, a monitoring heartbeat, another site's data. Cap it. rsync's `--bwlimit` counts in units of 1024 bytes per second, so `2000` is about 2 MB/s:

```console
$ rsync -avP --bwlimit=2000 src/ user@dst.example.org:/srv/data/
```

Set the limit below the link's measured sustained throughput, not its advertised speed.

### Set a Timeout and Retry

Without a timeout, rsync can wait forever on a connection that went silent without closing, and you cannot tell that apart from a slow transfer. Set an I/O timeout in seconds:

```console
$ rsync -avP --timeout=60 src/ user@dst.example.org:/srv/data/
```

rsync now exits with an error (exit code 30) if no data moves for 60 seconds, which gives a script a clear failure to retry on. Wait longer between each attempt instead of retrying at once: a link that fails because it is saturated gets worse when every client retries immediately.

Save this script as `retry_rsync.sh`. It tries the transfer up to six times and doubles the pause after each failure (30, 60, 120 seconds and so on):

```bash title="retry_rsync.sh"
#!/usr/bin/env bash
# Retry an rsync transfer with a growing pause between attempts.
pause=30
for attempt in 1 2 3 4 5 6; do
  if rsync -avP --partial-dir=.rsync-partial --timeout=60 src/ user@dst.example.org:/srv/data/; then
    exit 0
  fi
  if [ "${attempt}" -eq 6 ]; then
    break
  fi
  echo "attempt ${attempt} failed, retrying in ${pause} seconds" >&2
  sleep "${pause}"
  pause=$((pause * 2))
done
echo "giving up after 6 attempts" >&2
exit 1
```

Run it:

```console
$ bash retry_rsync.sh
```

### Combine the Settings for an Unreliable Link

Each control above makes the worst case, a drop in the middle of a transfer, cheap to recover from. This command combines them for an unreliable link:

```console
$ rsync -avP --partial-dir=.rsync-partial --timeout=60 --bwlimit=2000 -z src/ user@dst.example.org:/srv/data/
```

Run the same command again after a drop. rsync finds the partial file, compares it against the source with the delta transfer, and sends only what is missing.

## Checksumming End to End

A transfer that finishes without an error does not prove the bytes are correct. Verify the result with a tool that is independent of the one that did the copying.

### Write and Check a SHA-256 Manifest

`sha256sum` computes SHA-256 checksums and writes them in a manifest format that it can check later. Hash every file you are about to send into a manifest:

```console
$ sha256sum *.tar.gz > SHA256SUMS
```

For a whole directory tree, list every file, sort the list so the manifest is the same on every run, and hash each file. Run it from the top of the tree:

```console
$ find . -type f ! -name SHA256SUMS -print0 | sort -z | xargs -0 sha256sum > SHA256SUMS
```

Carry `SHA256SUMS` with the data. At the destination, change to the same directory level the manifest was written from, because the manifest stores relative paths. Then verify it:

```console
$ sha256sum -c SHA256SUMS
```

```text
backup-2026-12-09.tar.gz: OK
```

A mismatch prints `FAILED` for the file and exits nonzero, so a script can stop on it. Keep the failure status when you add a message; a plain `|| echo` would make the line succeed. In a script, write the check like this:

```bash
sha256sum -c SHA256SUMS || { echo "transfer corrupt, do not proceed" >&2; exit 1; }
```

On macOS, `shasum -a 256` writes and checks the same manifest format (`shasum -a 256 -c SHA256SUMS`).

### Hash Large Files Faster With b3sum

BLAKE3 is a newer checksum algorithm. Its tool, `b3sum`, uses every CPU core and the CPU's vector instructions, so it hashes large files much faster than `sha256sum`. It is a separate install (prebuilt binaries are on the BLAKE3 releases page), not part of coreutils. Write a manifest:

```console
$ b3sum *.tar.gz > B3SUMS
```

Check it at the destination:

```console
$ b3sum -c B3SUMS
```

Pick one algorithm per transfer and carry its manifest. SHA-256 and BLAKE3 both detect corruption reliably. They differ in speed, not in how well they catch a changed bit.

### Verify at the Source Before You Send

Hash the data before it leaves the source, verify it again after it arrives, and compare both against the same manifest. If a file already fails its manifest at the source, the damage happened before the transfer started. That rules out the network and the copy tool, and points at the storage or the process that produced the file.

## Moving Data by Object Store

Sometimes data moves through an S3-compatible object store instead of directly between hosts. The tools change but the rules do not: copy in a way you can resume, then verify. [The Object Storage manual](/docs/object_storage/) explains buckets, keys and multipart uploads. This section covers the transfer tools.

### Copy and Verify With rclone

`rclone` works with S3, Google Cloud Storage, Azure Blob Storage, SFTP and dozens of other storage backends through one syntax. That makes it the general choice when the two ends are different kinds of storage. A **remote** is a named, configured endpoint: a storage provider, its address and your credentials for it. Configure one interactively:

```console
$ rclone config
```

List what is in a bucket without downloading anything:

```console
$ rclone ls remote:example-bucket
```

Copy a local directory up. `rclone copy` adds only what is missing or changed and deletes nothing at the destination:

```console
$ rclone copy ./data remote:example-bucket/data
```

`rclone sync` makes the destination an exact mirror of the source, including deletions. Preview it before you run it for real:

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

When one side cannot provide a hash, add `--download`. rclone then reads the data from both ends and compares it byte for byte.

### Run Parallel S3 Copies With s5cmd

`s5cmd` is built for parallel work inside S3. It runs many requests at once from a pool of workers (256 by default), so it is much faster than `aws s3 cp` for jobs with many objects. Its latest release, 2.3.0, dates from December 2024. It reads credentials from the same environment variables and files as the AWS CLI. Copy a prefix down with a wildcard:

```console
$ s5cmd --endpoint-url https://s3.example.test cp 's3://example-bucket/logs/2026/*' /data/logs/
```

To run many operations at once, write them to a file, one operation per line, without the `s5cmd` prefix:

```text
cp s3://example-bucket/a.tar.gz /data/
cp s3://example-bucket/b.tar.gz /data/
```

Run the file. `s5cmd` runs the lines concurrently:

```console
$ s5cmd --endpoint-url https://s3.example.test run commands.txt
```

### Sync Within AWS With aws s3 sync

For work that stays inside AWS, the AWS CLI covers the same ground:

```console
$ aws s3 sync ./data s3://example-bucket/data
```

`aws s3 sync` decides what to copy from size and modification time, not content, so treat it like rsync's quick check. Current AWS CLI and SDK releases attach a CRC checksum to every upload, and S3 rejects an upload whose data does not match it. That protects the data on its way over the network. Neither tool proves the object still matches your source file later. For that, verify with `rclone check`, or download the object and check it against your manifest.

## Cross an Air Gap

Some transfers cross a gap with no network at all: a site with no internet connection, a system isolated on purpose for security, or equipment you can reach only by carrying media to it. Three habits make these transfers reliable. Tools such as [Zarf](/docs/zarf/) package software for this case; the habits below apply to whatever you carry.

### Write to Media That Cannot Change

When the transfer needs protection against later writes, use write-once media, such as write-once optical discs, or attach the drive through a trusted hardware write blocker. Treat anything carried across the gap as untrusted until you verify it. With write-once media, nothing on the receiving side, malicious or accidental, can change what was written before it is read. Mounting an ordinary drive read-only reduces accidental writes on that one host, but it does not make the drive immutable: the mount can be changed to read-write, and another host can mount the drive however it likes. Verify the signed manifest after every transfer.

### Verify After Every Copy

Hash the data before it goes onto the media. Verify it again after it comes off, on the receiving system, before you use it for anything:

```console
$ sha256sum -c SHA256SUMS
```

If the media passes through an intermediate system (a transfer station or a scanning workstation), verify after each copy onto or off that system as well. Corruption can happen at any step. A single check at the final destination tells you only that something is wrong, not where.

### Carry a Signed Manifest

Carry a manifest with the data: every file's name, size and checksum, plus a version or date for the whole bundle. With a manifest, a script answers "did everything arrive", not a person reading a file list. Protect the manifest itself, for example by signing it ([the Cosign manual](/docs/cosign/) covers signing artifacts), so an attacker cannot replace both the bundle and its manifest. For a bundle that updates software or configuration, keep the previous bundle at the destination, so you can roll back a bad update without another trip across the gap.

## Big-File Strategies

Some files are too big for one piece of media, or too big to retry as a single unit on a weak link. Some directory trees hold so many small files that the per-file overhead dominates. Three techniques handle these cases.

### Split a File Into Pieces

Break a large file into pieces of a fixed size:

```console
$ split -b 4G largefile.img largefile.part_
```

Join the pieces in order on the other side. `split` names the pieces with alphabetic suffixes (`aa`, `ab` and so on), and the shell's wildcard sorts them in the right order:

```console
$ cat largefile.part_* > largefile.img
```

Verify the joined file against a checksum taken before splitting. A correct checksum on every piece does not prove they were joined in the right order.

### Stream Many Small Files Through tar

Many small files transfer slowly because each one carries its own overhead. Send a directory tree as one stream instead, with no archive file written to disk.

A shell pipeline normally reports only the status of its last command, so a `tar` that fails partway through can still look like a success. In Bash, turn on `pipefail` first, so the pipeline fails when any stage fails:

```console
$ set -o pipefail
```

Stream the tree:

```console
$ tar -cf - large-dir/ | ssh user@dst.example.org 'tar -xf - -C /srv/data/'
```

Add compression inside the pipeline. Then you never need disk space for an archive and a compressed archive at the same time. The receiving host needs `zstd` and Bash installed. The remote side is a pipeline too, so run it in a remote Bash with `pipefail` set:

```console
$ tar -cf - large-dir/ | zstd -T0 | ssh user@dst.example.org 'bash -o pipefail -c "zstd -d | tar -xf - -C /srv/data/"'
```

Treat a nonzero exit from either command as a failed transfer. A zero exit is still not proof: check the destination against a manifest, as in [Write and Check a SHA-256 Manifest](#write-and-check-a-sha-256-manifest), before you rely on the copy.

A stream cannot resume. If it breaks, it starts over, so prefer rsync for large trees on unreliable links.

### Compress Large Files With zstd

zstd compresses faster than gzip at a similar or better ratio. `-T0` uses every core, which matters once a file is so large that compression on one core, not the link, limits the speed:

```console
$ zstd -T0 -19 largefile.img -o largefile.img.zst
```

The standard levels run from 1 to 19 (default 3). `--ultra` enables levels 20 to 22 and uses much more memory. `-19` uses a lot of CPU time, so use the default or a lower level when speed matters more than size.

`--long` enables long-distance matching, which finds repeated data far apart in very large files. The default window is 2^27 bytes (128 MiB), and any zstd decompresses that without extra flags. A larger window, such as 2^30 bytes (1 GiB), needs the same flag, or a matching `--memory=` limit, on the decompressing side. Compress with a 1 GiB window:

```console
$ zstd -T0 --long=30 largefile.img -o largefile.img.zst
```

Decompress it with the same window:

```console
$ zstd -d --long=30 largefile.img.zst -o largefile.img
```

## Failure Modes and Fixes

Each entry below is named by what you see. Each gives the likely causes, a command that tells them apart, and the fix.

### rsync Stops With "No Space Left on Device"

Symptom: a long transfer stops partway with `No space left on device` (`ENOSPC`).

Causes, most likely first:

1. The destination file system is full.
2. The file system that holds the `--partial-dir` is full.
3. rsync is updating a large file. By default, rsync writes a new copy beside the old file and then renames it into place, so for a moment the destination needs space for both copies.
4. The file system has run out of inodes (the entries that record each file), which happens with very many small files even when free space remains.

Check free space on the destination file system:

```console
$ df -h /srv/data
```

Check free inodes on the same file system:

```console
$ df -i /srv/data
```

Free space, then run the same rsync command again to resume. If the destination is filling with files the source no longer has, `--delete-before` removes them before the transfer starts instead of during it. If one large file needs room for two copies, `--inplace` writes the changes directly into the existing file. Use `--inplace` only when nothing reads that file during the transfer, because an interrupted run leaves it half-updated.

### rsync Hangs With No Progress

Symptom: the `-P` output stops updating, and the process does not exit.

Causes: the connection went silent without closing (a firewall or a NAT device, which translates private addresses to public ones, dropped it after a quiet period), or the remote host or its disk stopped responding.

Check whether the remote host still answers:

```console
$ ssh -o ConnectTimeout=5 user@dst.example.org echo ok
```

If the host answers but rsync does not, stop rsync and run it again with `--timeout`, so the next hang ends on its own:

```console
$ rsync -avP --timeout=60 src/ user@dst.example.org:/srv/data/
```

If a firewall drops idle connections, also make SSH send keepalive messages:

```console
$ rsync -avP --timeout=60 -e "ssh -o ServerAliveInterval=15 -o ServerAliveCountMax=4" src/ user@dst.example.org:/srv/data/
```

### rsync Says "command not found" on the Remote Side

Symptom: rsync fails at once with a message such as `bash: rsync: command not found`, and a few lines later `rsync error: remote command not found (code 127)`.

rsync must be installed on both ends. Check whether the remote host has it:

```console
$ ssh user@dst.example.org 'command -v rsync'
```

If nothing prints, install rsync on the remote host. If rsync is installed outside the remote user's `PATH`, name it with `--rsync-path`:

```console
$ rsync -avP --rsync-path=/usr/local/bin/rsync src/ user@dst.example.org:/srv/data/
```

If you cannot install rsync there, use `scp` or `sftp`, as in [scp and sftp, in Brief](#scp-and-sftp-in-brief).

### rsync Exits With Code 23 or 24

Symptom: the transfer ends with `rsync error: some files/attrs were not transferred (see previous errors) (code 23)` or `rsync warning: some files vanished before they could be transferred (code 24)`.

Code 23 means some files or attributes failed, while the rest transferred. Common causes are files you cannot read at the source, and owners or groups that the destination user cannot set. Code 24 means files disappeared from the source during the run, which is normal for a directory that a running program writes to. Find the files that failed, because rsync prints the error lines among the progress output:

```console
$ rsync -av src/ user@dst.example.org:/srv/data/ 2>&1 | grep -E '^rsync: |error'
```

Fix the permissions on the files the errors name, or run the receiving side as a user that can set owners. A script can treat code 24 as success when the source changes while it is copied.

### rsync Copies the Same Unchanged Files on Every Run

Symptom: every run sends files that have not changed.

The most common cause is a destination file system that stores modification times less precisely than the source, such as a FAT file system on a removable drive. FAT stores times in 2-second steps. The quick check then sees a different time on every run. Run a dry run and look at the itemized codes:

```console
$ rsync -avni src/ /media/usb/data/
```

A line such as `>f..t...... a.txt` shows that only the time (`t`) differs. Allow a 1-second difference when comparing times:

```console
$ rsync -avP --modify-window=1 src/ /media/usb/data/
```

### rsync Rejects an Option on macOS

Symptom: `rsync: unrecognized option` for a flag such as `--append-verify` or `--info=progress2`.

Check which rsync runs:

```console
$ rsync --version
```

If the output names `openrsync`, macOS is running its own implementation, which supports only some of rsync's options. Install upstream rsync from a package manager and call it by its full path, or drop the option.

### A Resumed rsync Sends the Whole File Again

Symptom: you expected rsync to continue where it stopped, and the whole file transfers again.

Causes: `--whole-file` is in effect, or the partial file was deleted. Local copies use `--whole-file` by default, some wrapper scripts set it, and with it set rsync discards partial files. Without `--partial`, `-P` or `--partial-dir`, rsync deletes an interrupted file, and the next run has nothing to resume from.

Check whether a partial file survived on the destination:

```console
$ ls -la /srv/data/.rsync-partial/
```

Fix: always pass `-P` or `--partial-dir`, and remove `--whole-file` from network transfers.

### Checksums Do Not Match After a Transfer That Reported Success

Symptom: `sha256sum -c` reports `FAILED` on a file that `rsync` or `scp` copied without error.

First rule out a legitimate change. Confirm that the manifest belongs to the exact version you copied, and that the source did not change between hashing and transfer; a file that is still being written, such as a growing log, changes without any fault. Stop the writer or copy from a snapshot when you need a stable source. Then check the source against its own manifest, as in [Verify at the Source Before You Send](#verify-at-the-source-before-you-send). If a stable source still produces a mismatch, the corruption happened somewhere the transfer tool's own checks did not cover: a failing USB drive, a bad sector, or memory errors on one of the hosts. Then copy to a different destination path or different media instead of retrying in place. If the mismatch happens again on the same hardware, stop trusting that hardware until it is tested.

### sha256sum Reports "No such file or directory"

Symptom: `sha256sum -c` prints `No such file or directory` and `FAILED open or read` for files that are present.

The manifest stores paths relative to the directory it was written in, and you are checking it from a different directory. Look at the paths in the manifest:

```console
$ head -3 SHA256SUMS
```

Change to the directory those paths start from, and run `sha256sum -c` again.

### zstd Fails to Decompress: Window Size Larger Than Maximum

Symptom: `zstd -d` fails with `Frame requires too much memory for decoding` and `Window size larger than maximum`, followed by a hint that names the `--long` value or `--memory` limit that would decode it.

The file was compressed with a `--long` window larger than the default 128 MiB. Pass the same window to the decompressor:

```console
$ zstd -d --long=30 largefile.img.zst -o largefile.img
```

If the receiving system has much less memory than the sender, compress with a smaller window before the data crosses the link.

### scp Fails Against an Old Device With a Protocol Error

Symptom: `scp` fails immediately against an old appliance or embedded device that used to accept it.

The device probably lacks SFTP and supports only the legacy SCP protocol, which modern `scp` no longer uses by default. Force the legacy protocol:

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
| Use a different SSH port or key | `rsync -avP -e "ssh -p 2222 -i <key>" src/ user@host:/path/` |
| Force full-content comparison | `rsync -avP --checksum src/ user@host:/path/` |
| Keep partial files aside | `rsync -avP --partial-dir=.rsync-partial src/ user@host:/path/` |
| Resume a growing file safely | `rsync --append-verify -avP src/log user@host:/path/` |
| ! Mirror exactly, with deletions | `rsync -avP --delete src/ user@host:/path/` |
| Limit bandwidth (KiB/s) and set a timeout | `rsync -avP --bwlimit=2000 --timeout=60 src/ user@host:/path/` |
| Unreliable link, all settings | `rsync -avP --partial-dir=.rsync-partial --timeout=60 --bwlimit=2000 -z src/ user@host:/path/` |
| Remote rsync outside `PATH` | `rsync -avP --rsync-path=/usr/local/bin/rsync src/ user@host:/path/` |
| Ignore 1-second time differences (FAT) | `rsync -avP --modify-window=1 src/ <dir>/` |
| Copy one file over SSH | `scp -p file user@host:/path/` |
| Limit scp bandwidth (Kbit/s) | `scp -l 4000 file user@host:/path/` |
| Force the legacy SCP protocol | `scp -O file user@host:/path/` |
| Resume an sftp download | `sftp> reget remote-file local-file` |
| Hash files into a manifest | `sha256sum *.tar.gz > SHA256SUMS` |
| Hash a whole tree into a manifest | `find . -type f ! -name SHA256SUMS -print0 \| sort -z \| xargs -0 sha256sum > SHA256SUMS` |
| Verify a manifest | `sha256sum -c SHA256SUMS` |
| Hash faster, multithreaded | `b3sum *.tar.gz > B3SUMS` |
| List a bucket | `rclone ls remote:bucket` |
| Copy up without deleting | `rclone copy ./data remote:bucket/data` |
| ! Mirror to an object store | `rclone sync ./data remote:bucket/data` |
| Verify an object store copy | `rclone check ./data remote:bucket/data` |
| Parallel S3 copy | `s5cmd cp 's3://bucket/prefix/*' <dir>/` |
| Split a file into pieces | `split -b 4G file file.part_` |
| Join pieces | `cat file.part_* > file` |
| Stream a directory over SSH | `tar -cf - dir/ \| ssh host 'tar -xf - -C /path/'` |
| Compress with all cores | `zstd -T0 -19 file -o file.zst` |
| Decompress a 1 GiB-window archive | `zstd -d --long=30 file.zst -o file` |

rsync exit codes you meet most often:

| Code | Meaning |
| --- | --- |
| 0 | Success |
| 12 | Error in the rsync protocol data stream (often: the connection closed unexpectedly) |
| 23 | Partial transfer due to an error |
| 24 | Partial transfer because source files vanished during the run |
| 30 | Timeout in data send or receive (`--timeout` fired) |
| 127 | Remote command not found (rsync is not installed on the remote side, or not in its `PATH`) |

## Sources

- [rsync manual page](https://download.samba.org/pub/rsync/rsync.1): archive mode, itemize codes, delete modes, `--bwlimit` units, `--skip-compress` having no effect, `--append-verify`, `--partial-dir`, `--inplace`, `--modify-window`, `--rsync-path`, whole-file defaults and exit values.
- [Bash manual: Pipelines](https://www.gnu.org/software/bash/manual/html_node/Pipelines.html): a pipeline's exit status and the `pipefail` option.
- [rsync error codes](https://github.com/RsyncProject/rsync/blob/master/errcode.h): exit code 127 for a remote command that is not found.
- [rsync release notes](https://download.samba.org/pub/rsync/NEWS): 3.5.2 release date and the 3.5.0 security fixes.
- [OpenSSH release notes](https://www.openssh.com/releasenotes.html): current release and scp's switch to the SFTP protocol in 9.0.
- [scp manual page](https://man.openbsd.org/scp.1) and [sftp manual page](https://man.openbsd.org/sftp.1): `-O`, `-l` units, `get -Rp`, `reget`, `reput` and batch mode.
- [ssh_config manual page](https://man.openbsd.org/ssh_config.5): `ServerAliveInterval` and `ServerAliveCountMax`.
- [GNU coreutils sha2 utilities](https://www.gnu.org/software/coreutils/manual/html_node/sha2-utilities.html): `sha256sum` and `--check`.
- [BLAKE3 and b3sum](https://github.com/BLAKE3-team/BLAKE3): `b3sum` options, `--check` and releases.
- [rclone check](https://rclone.org/commands/rclone_check/) and [rclone sync](https://rclone.org/commands/rclone_sync/): hash comparison, `--download` and deletion behavior.
- [s5cmd](https://github.com/peak/s5cmd): worker pool, `run` mode and `--endpoint-url`.
- [Data integrity protections for Amazon S3](https://docs.aws.amazon.com/sdkref/latest/guide/feature-dataintegrity.html): default upload checksums in current AWS SDKs and the CLI.
- [zstd releases](https://github.com/facebook/zstd/releases): 1.6.0 release and CLI changes.
