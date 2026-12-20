---
title: "Capacity Math Field Manual"
description: "Answer will it fit, how long will it last and how much hardware to order in minutes: units, disk and retention, storage redundancy, IOPS, memory, CPU, node counts, network transfer time, power and growth."
sidebar:
  label: "Capacity Math"
  order: 43
---

Download the [Capacity Math PDF](/field-manuals/capacity_math.pdf) for offline use, the [EPUB](/field-manuals/epub/capacity_math.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#capacity-math-field-manual).

## About This Manual

This manual is the sizing arithmetic a platform engineer needs in a planning meeting or in the middle of an incident: units, disk and retention, usable capacity under RAID, ZFS, Ceph and Longhorn, IOPS and latency, memory and CPU on a Kubernetes node, node and pod counts, network transfer time, GPU memory, power and heat, and growth. Each topic gives the question, the formula, a worked example, the common mistake and a guideline for planning. The tools themselves belong to their manuals: [Kubernetes](/docs/kubernetes/) for objects and `kubectl`, [Prometheus](/docs/prometheus/) for metrics, [Rook](/docs/rook/) and [Longhorn](/docs/longhorn/) for replicated storage, [Networking](/docs/networking/) for how packets travel, and [Backup and Recovery](/docs/backup_recovery/) for backup policy. You need basic shell use and a rough idea of what a pod and a node are. This manual has no deployable software, so it has no deploy section. When you need a number fast, start at [Fast Answers](#fast-answers); when something is already failing, start at [Failure Modes and Fixes](#failure-modes-and-fixes); every formula is collected in [Quick Reference](#quick-reference).

Kubernetes defaults (eviction thresholds, allocatable, maximum pods, CPU quota period, resource units) were checked against the **Kubernetes v1.37** documentation, whose newest patch is v1.37.4, on 2026-12-12. Linux behavior was checked against the kernel documentation and man7.org pages, Ceph defaults against the current Ceph documentation, and ZFS against the OpenZFS documentation (current release **OpenZFS 2.4.5**) on the same date; the shell examples were run with GNU coreutils 9.12 and Python 3. Figures labeled rough are orders of magnitude for planning; replace them with your own measurements before you buy.

## Purpose and Scope

Capacity math answers four questions: will it fit, how long will it last, how much hardware to order, and how long a transfer or rebuild will take. Every answer has the same shape: a demand (bytes per day, pods, requests per second), a capacity (disk, memory, link speed), and the headroom you keep between them so that one bad day does not become an outage.

The whole manual rests on three ideas:

| Idea | What It Means |
| --- | --- |
| Raw versus usable | Raw is what you bought. Usable is what remains after redundancy, filesystem overhead, reserved space and the fill limit the software enforces. Plan with usable. |
| Rate times time | Most storage and network questions are a rate (GB per day, Mbps) multiplied or divided by a time. Make the units agree first. |
| Headroom | The gap you keep on purpose: for spikes, for a failed node's work, for a rebuild, and for the weeks it takes to buy more. |

A concrete example: a team plans "30 days of logs at 100 GB a day, so a 3 TB disk." The disk holds 2.73 TiB as the operating system counts it, the storage keeps three replicas, the filesystem reserves space, and the storage refuses new replicas well before full. The real requirement is over four times the first answer. The figure follows the example one factor at a time, assuming Longhorn on ext4; the sections below show where each factor comes from.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/capacity_math-light.svg" alt="How a demand becomes a raw disk order, using 30 days of logs at 100 GB a day. 1: 100 GB a day kept for 30 days is 3 TB of data. 2: three replicas make it 9 TB. 3: ext4 reserves 5 percent for root, so divide by 0.95 for about 9.5 TB. 4: Longhorn stops placing replicas below 25 percent free, so divide by 0.75. 5: the raw disk to buy is about 12.6 TB, over four times the data. The first guess, a 3 TB disk, holds about 7 days of these logs, not 30." width="760" height="366" loading="lazy" />
  <img class="fig-d" src="/diagrams/capacity_math-dark.svg" alt="" aria-hidden="true" width="760" height="366" loading="lazy" />
  <figcaption>Each factor multiplies or divides the running total, so 3 TB of logs becomes a 12.6 TB raw disk order. Skip the factors and the 3 TB disk fills in about a week.</figcaption>
</figure>

## Fast Answers

These are the numbers you need most often. The linked section derives each one.

| Question | Fast Answer |
| --- | --- |
| How many GiB is a 1 TB disk? | About 931 GiB ([Units](#get-the-units-right)) |
| How fast is 1 Gbps in bytes? | 125 MB/s on the wire, about 117 MB/s of TCP payload ([Network](#network)) |
| How much does 100 Mbps move in a day? | About 1 TB; 1 Gbps moves about 10 TB ([Network](#network)) |
| How long to move 2 TB over 100 Mbps? | About two days, not two hours ([Transfer Time](#transfer-time)) |
| Usable space of a three-replica store? | Raw divided by 3, then times the fill limit ([Redundancy](#storage-redundancy)) |
| How full can a disk get? | Plan to 75 to 80 percent ([Disk](#size-a-volume-from-a-write-rate)) |
| Disk at 92 percent: how long is left? | Free space to the stop point divided by net daily growth ([Time Until Full](#time-until-full)) |
| Will this pod fit on a node? | Its requests must fit in allocatable minus what is already requested ([Memory](#node-allocatable-memory-calculation)) |
| How many nodes? | The largest of CPU, memory and pod-count need, plus one, then check that the pods really place ([Nodes](#node-count-estimation-from-resource-demand)) |
| Heat from a rack? | Watts times 3.412 equals BTU per hour ([Power](#power-and-heat)) |
| How much can one circuit carry? | Plan to 80 percent of volts times breaker amps for continuous load, then confirm local rules ([Power](#power-and-heat)) |

## Get the Units Right

Most wrong capacity answers start with a unit mistake, so settle units before any formula.

### Bits and Bytes

A byte is 8 bits. Network speeds are in bits per second (lowercase b: Mbps, Gbps); file and disk sizes are in bytes (uppercase B: MB, GB). Divide a link speed by 8 for bytes per second: 100 Mbps is 12.5 MB/s, 1 Gbps is 125 MB/s, and 10 Gbps is 1.25 GB/s.

Common mistake: reading "100 Mbps" as "100 MB a second" and promising a transfer eight times faster than the link allows.

### Decimal and Binary Prefixes

Decimal prefixes (k, M, G, T) are powers of 1000. Binary prefixes, standardized by the IEC (International Electrotechnical Commission), are powers of 1024 and carry an "i": KiB, MiB, GiB, TiB. Drive makers label in decimal. Many tools report binary values, some with decimal-looking letters. The gap grows with each step: 2.4 percent at K, 4.9 at M, 7.4 at G, 10.0 at T and 12.6 at P.

A "4 TB" drive holds 4,000,000,000,000 bytes, which is 3.64 TiB. On Linux, `df -h` prints powers of 1024 labeled `G` and `T`, and `df -H` prints powers of 1000. Windows reports binary values labeled GB; macOS Finder reports decimal. Convert a byte count to binary units with `numfmt` from GNU coreutils:

```console
$ numfmt --to=iec 4000000000000
3.7T
```

The filesystem takes more before you write anything. ext4 reserves 5 percent of blocks for root by default (the `-m` option of `mke2fs`), so a 2 TB ext4 volume shows about 100 GB less to ordinary processes.

Guideline: a drive shows about 9 percent less in TiB than its TB label, and ext4 hides another 5 percent from applications.

### Kubernetes Quantities

Kubernetes memory is in bytes with decimal suffixes (`k`, `M`, `G`, `T`) or binary ones (`Ki`, `Mi`, `Gi`, `Ti`). CPU is in cores, where `m` means thousandths of a core: `250m` is a quarter of a core, and `1m` is the finest precision allowed.

The trap is the lowercase `m`. On CPU it means millicores; on memory it means millibytes, so `memory: 400m` asks for 0.4 bytes.

| Written | Means |
| --- | --- |
| `cpu: 500m` | Half a core |
| `memory: 512Mi` | 536,870,912 bytes |
| `memory: 512M` | 512,000,000 bytes (4.9 percent less) |
| `memory: 512m` | 0.512 bytes, almost certainly a typo |

Check a binary quantity in bytes:

```console
$ numfmt --from=iec-i 512Mi
536870912
```

Guideline: use `Mi` and `Gi` for memory and `m` only for CPU, everywhere, so values compare at a glance.

## Disk and Retention

With units settled, the first real question is usually storage: how much disk a data set needs for its retention period, and how long what you have will last.

### Size a Volume From a Write Rate

```text
raw disk = data per day x retention days x copies x overhead / target fill
```

Data per day is what lands on disk after compression. Copies is the replica count or erasure coding factor from [Storage Redundancy](#storage-redundancy). Overhead covers indexes, metadata, write-ahead logs and compaction; use 1.1 to 1.3 until you measure it. Target fill is the fullest you plan to run.

Worked example: 120 GB a day after compression, kept 30 days, three replicas, 10 percent overhead, planned to 75 percent full:

```console
$ python3 -c 'daily_gb, days, copies, overhead, fill = 120, 30, 3, 1.1, 0.75; print(f"{daily_gb * days * copies * overhead / fill:,.0f} GB raw")'
15,840 GB raw
```

That is 15.8 TB of raw disk for 3.6 TB of data. Never plan to 100 percent, because software stops well before it:

| System | What Happens Before Full |
| --- | --- |
| Kubernetes kubelet (the agent on each node) | Evicts pods below 10 percent free on the node filesystem or 15 percent on the image filesystem (default hard thresholds, Linux) |
| Ceph | Warns at 85 percent (`mon_osd_nearfull_ratio`), stops backfill at 90 (`mon_osd_backfillfull_ratio`), blocks writes at 95 (`mon_osd_full_ratio`) |
| Longhorn | Stops scheduling replicas on a disk below 25 percent free (`storage-minimal-available-percentage`) |
| ZFS | OpenZFS advises keeping pool free space above 10 percent; below that the allocator slows and IOPS drop |
| ext4 | Ordinary processes see a full disk at 95 percent, because 5 percent is reserved for root |

Common mistake: sizing from the average day. Size from a busy day and from the longest retention anyone will ask for.

Guideline: plan to 75 percent for replicated or copy-on-write storage (storage that writes each change to a new block, such as ZFS) and 80 percent for a plain filesystem.

### Estimate Log and Metrics Volume

Logs and metrics are the data sets that grow without anyone deciding they should. For Prometheus, the project's storage documentation gives the formula and says it stores an average of 1 to 2 bytes per sample:

```text
disk = retention seconds x samples per second x bytes per sample
```

Samples per second is active series divided by the scrape interval. Worked example: 500,000 series scraped every 30 seconds is 16,667 samples per second; 15 days (the default retention, 1,296,000 seconds) at 2 bytes per sample is 43.2 GB. Memory usually limits Prometheus before disk, because it scales with active series; [the Prometheus manual](/docs/prometheus/) covers cardinality.

For logs: lines per second x average line size x 86,400 / compression ratio. Worked example: 2,000 lines a second at 300 bytes is 51.8 GB a day before compression. Measure the ratio on a sample of your own logs instead of guessing. This command prints the compressed size in bytes; divide the original file size by it to get the ratio:

```console
$ zstd -c sample.log | wc -c
```

[The Observability manual](/docs/observability/#query-logs-with-loki) covers Loki, which stores compressed chunks plus a small label index.

Common mistake: estimating from a quiet hour. Debug logging during an incident can multiply volume on the day you most need the disk.

### Time Until Full

The incident question: the disk is at 92 percent, how long do you have?

```text
days left = (capacity x stop point - used) / net growth per day
```

The stop point is the fill level where the software stops accepting writes or starts evicting, from the table in [Size a Volume From a Write Rate](#size-a-volume-from-a-write-rate); it is lower than 100 percent. Net growth is writes minus deletions. Worked example: a 2 TB volume at 92 percent has 160 GB free and grows 25 GB a day net. It reaches 100 percent in 6.4 days. The 95 percent point, where many systems block writes, is 1,900 GB, only 60 GB above the 1,840 GB in use, so it arrives in 2.4 days. Use the stop point.

Take growth from the trend, not a guess. Prometheus projects it with `predict_linear`; [the Prometheus manual](/docs/prometheus/#the-ten-queries-that-answer-most-questions) shows the disk fill forecast.

Guideline: alert when the projected time to the stop point is shorter than the time it takes you to add capacity, not at a fixed percentage.

### Snapshots and Backups

Incremental backup and snapshot history grows with the changed data you retain. Full backup copies also consume space in proportion to the source size. Estimate those terms separately:

```text
snapshot space = daily change x days of snapshots kept
backup store = full size x fulls kept + daily change x incrementals kept
```

Worked example: a 1 TB volume changing 3 percent a day with 14 daily snapshots holds up to 1,000 x 0.03 x 14 = 420 GB of snapshot data when changes do not overlap. Copy-on-write storage (ZFS, LVM thin pools from the Linux Logical Volume Manager, Ceph RBD block images) charges that to the same pool as the data, so the fill limits apply to both together. Deduplicating tools such as restic store less; measure after two weeks. [The Backup and Recovery manual](/docs/backup_recovery/) owns retention policy.

Common mistake: forgetting that a compaction or a database rewriting its files looks like 100 percent churn to a snapshot.

## Storage Redundancy

Retention math needs a copy count, and that comes from how the storage protects data. Every layout trades raw capacity for surviving failures.

Four kinds of storage appear in this section. **RAID** (redundant array of independent disks) combines the disks inside one server, either as mirrors (full copies) or with parity (extra data computed from the other disks, enough to rebuild a lost one). **ZFS** is a filesystem and volume manager that groups disks into **vdevs** (virtual devices, each a mirror or a RAIDZ parity group) and builds a pool from them. **Ceph** and **Longhorn** keep copies on different servers and send them over the network; [the Rook manual](/docs/rook/) and [the Longhorn manual](/docs/longhorn/) cover running them. Ceph can also use **erasure coding**: it splits each object into k data chunks plus m coding chunks and stores each chunk in a different **failure domain** (a host, rack or zone that can fail on its own), so any k chunks rebuild the object.

### Usable Capacity by Layout

For N disks of size S:

| Layout | Usable | Survives |
| --- | --- | --- |
| RAID 1 (two-disk mirror) | S | 1 disk |
| RAID 5 (3 or more disks) | (N - 1) x S | 1 disk |
| RAID 6 (4 or more disks) | (N - 2) x S | 2 disks |
| RAID 10 | N x S / 2 | 1 disk per mirror pair |
| ZFS two-way mirror vdevs | S per vdev | 1 disk per vdev |
| ZFS RAIDZ1, Z2, Z3 (P = 1, 2, 3) | about (N - P) x S | P disks |
| Ceph replicated, size 3 (the default) | raw / 3 | Loss of 2 copies; I/O pauses when fewer than `min_size` (2) copies remain |
| Ceph erasure coded k+m | raw x k / (k + m) | m chunks; needs k + m failure domains |
| Longhorn, r replicas | raw / r | r - 1 replicas |

RAIDZ parity is per block, so small blocks waste more. The OpenZFS documentation shows a three-disk RAIDZ1 with 4 KiB sectors storing a 4 KiB block at 50 percent efficiency, the same as a mirror, and a 128 KiB block at 66 percent. Ceph's documentation gives erasure coding an overhead factor of (k + m) / k, 1.5 for a 4+2 profile against 3.0 for three replicas, and warns that it costs write and recovery performance, especially on HDDs (hard disk drives, with spinning platters).

Worked example: six 8 TB disks (48 TB raw) give 40 TB under RAID 5, 32 TB under RAID 6 or RAIDZ2 (less for small blocks), and 24 TB under RAID 10. Three nodes with six 8 TB disks each give Ceph 144 TB raw: 48 TB of data at size 3, and about 40.8 TB at the 85 percent nearfull warning.

### Leave Room to Recover From a Node Failure

A replicated store recovers by copying a failed node's data onto the survivors, so they need room for it:

```text
safe fill before a failure = (N - 1) / N x the ratio at which recovery stops
```

For Ceph, recovery stops at the backfillfull ratio (0.90 by default), which comes before the 0.95 full ratio that blocks client writes. Worked example: for four equal-sized nodes with evenly distributed data, 3/4 x 0.90 gives 67.5 percent before any additional margin. Above that, losing one node can push the survivors past the point where backfill stops. This aggregate estimate does not guarantee recovery: check the fullest individual OSDs (object storage daemons, one per disk) and your placement rules, because one full OSD stops backfill to it. With three nodes and three replicas there is nowhere to re-replicate, so the cluster stays degraded until the node returns.

Common mistake: treating the nearfull warning as the plan. It is the alarm.

### Rebuild Time

Redundancy is reduced until a rebuild completes, so rebuild time is exposure time:

```text
rebuild time = data to rebuild / sustained rebuild rate
```

Worked example: a 20 TB disk rebuilt at a sustained 100 MB/s takes 200,000 seconds, about 55.6 hours. Linux software RAID (md) bounds the rate with `/proc/sys/dev/raid/speed_limit_min` and `speed_limit_max`, whose kernel defaults are 1,000 and 200,000 KiB/s. At the maximum, the same disk takes about 27 hours; when other I/O is present, md slows recovery toward the minimum to protect the applications.

A RAID 5 or 6 rebuild reads every surviving disk in full. Replicated and erasure coded stores rebuild across the network: [the Longhorn manual](/docs/longhorn/#plan-capacity-and-rebuild-traffic) shows 100 GiB over 100 Mbit/s taking about 2.4 hours.

Guideline: on large HDDs, use double parity (RAID 6, RAIDZ2) or three replicas, because a second failure during a multi-day rebuild is what loses data.

## IOPS, Throughput and Latency

Capacity says whether data fits; performance says whether the disk keeps up. Three numbers describe it: **IOPS** (input/output operations per second), **throughput** (bytes per second, which is IOPS x block size), and **latency** (how long one operation takes). **Queue depth**, the number of operations in flight at once, ties them together through Little's law, a general rule for any queue: the number of items in a system equals the rate they pass through times the time each one spends there. Applied to storage:

```text
throughput = IOPS x block size
IOPS = queue depth / latency
```

Worked example: 10,000 IOPS at 4 KiB is about 39 MiB/s. At queue depth 32 and 0.5 ms latency, a device delivers 64,000 IOPS; at queue depth 1, the same latency allows 2,000. Datasheet figures are measured at high queue depth, and most applications run far lower.

Rough figures for planning (check your drive's datasheet and measure):

| Media | Random 4 KiB IOPS (rough) | Where the Limit Comes From |
| --- | --- | --- |
| 7,200 rpm HDD | 75 to 150 | A rotation is 8.33 ms, so the average rotational wait is 4.17 ms; add seek time and you get about 80 per second |
| SATA SSD (solid-state drive) | tens of thousands | The 6 Gb/s SATA link uses 8b/10b encoding (10 bits on the wire for every 8 bits of data), capping it at 600 MB/s |
| NVMe SSD | hundreds of thousands and up | PCIe lanes (the drive sits on the PCI Express expansion bus, not behind a SATA link); datasheets quote high queue depth |

Latency matters more than peak, because many workloads wait for one operation before starting the next. A database commit waits for `fsync` (the call that forces data to stable storage): at 2 ms per `fsync`, one connection commits at most 500 times a second whatever the IOPS rating says. Replicated storage adds a network round trip to every write.

Measure with `fio`, the flexible I/O tester. This run does 4 KiB random writes at queue depth 1 with an `fsync` after each, close to what a database commit sees; it writes a 1 GiB test file you delete afterward:

```console
$ fio --name=commit-latency --filename=/var/tmp/fio.test --size=1G --rw=randwrite --bs=4k --iodepth=1 --fsync=1 --ioengine=psync --runtime=60 --time_based --group_reporting
```

Inspect the write latency and the separate sync-latency percentiles, not only the averages. fio reports the `fsync` calls in their own section, so the write's completion percentile (`clat percentiles`) alone omits the `fsync` that follows it. For an end-to-end commit percentile, measure the combined operation or a representative database transaction; do not add two independently reported p99 values.

Common mistake: buying on IOPS and throughput without checking p99 latency, the latency that 99 percent of operations beat.

## Memory

Storage questions repeat for every node, but the most urgent alerts usually concern memory. Memory pressure can stall processes while the kernel reclaims memory, or throttle allocations where a cgroup v2 `memory.high` boundary is configured. If memory still cannot be reclaimed under a hard limit, the kernel may kill a process. Plan for both latency degradation and OOM failures, and do not assume your nodes set `memory.high`; check the container's cgroup.

### Node Allocatable Memory Calculation

```text
host memory = OS and system daemons + Kubernetes daemons + eviction threshold + sum of pod requests + headroom
```

Kubernetes turns the first three into **allocatable**, the amount the scheduler can give to pods:

```text
allocatable = capacity - kubeReserved - systemReserved - eviction threshold
```

`kubeReserved` sets resources aside for the kubelet and container runtime; `systemReserved` does the same for the operating system. The **eviction threshold** is the free-memory level at which the kubelet starts removing pods to protect the node. `kubeReserved` and `systemReserved` are unset in the kubelet by default, so on a plain install allocatable memory is capacity minus only the 100 MiB default eviction threshold, and pods can starve the node. Many distributions and managed services set reservations for you. The Kubernetes documentation's own example: 32 GiB and 16 CPUs, minus `kubeReserved` of 1 CPU and 2 GiB, `systemReserved` of 0.5 CPU and 1 GiB and a 500 MiB eviction threshold, leaves 14.5 CPUs and 28.5 GiB allocatable.

Worked example for a 64 GiB, 16-core node:

| Item | CPU | Memory |
| --- | --- | --- |
| Capacity | 16 | 64 GiB |
| `systemReserved` plus `kubeReserved` | 500m | 3 GiB |
| Eviction threshold | none | 500 MiB |
| Allocatable | 15.5 | 60.5 GiB |
| DaemonSets (one pod per node: logging, monitoring, network) | 500m | 2.5 GiB |
| Left for application pods | 15 | 58 GiB |

Read the real values from a node; the `Capacity`, `Allocatable` and `Allocated resources` sections decide whether a pod fits:

```console
$ kubectl describe node <node-name>
```

### Requests, Limits and Page Cache

A **request** is what the scheduler reserves for a container; a **limit** is the ceiling the kernel enforces. The scheduler places a pod only where its requests fit in allocatable minus requests already placed; actual use does not count. A container may use more than its request when the node has room, and is OOM (out of memory) killed if it passes its memory limit while memory is short. Under node memory pressure, the kubelet first considers pods whose use exceeds their requests, ordering them by priority and then by use relative to requests. Pods with no requests or limits at all (the BestEffort quality of service class) exceed their requests as soon as they use anything, so they are at high risk, but QoS class helps predict risk rather than defining a universal eviction sequence.

Linux uses spare memory as page cache for recently read files. `free` shows it under `buff/cache`, and its `available` column estimates what new programs can get. The kubelet's `memory.available` eviction signal comes from the working set of the pods' **cgroup** (control group, the kernel feature that groups processes and limits their resources) and excludes inactive file pages, which it treats as reclaimable; active file pages count, so a container that reads many files can look larger than its heap.

Guideline: set the memory request to measured steady-state use and the limit at or near the request. A wide gap between them is safe only while the pods on a node do not all grow at the same time.

### Databases and JVM Heaps

Applications that manage their own memory need the math done for them.

- **PostgreSQL**: the documentation suggests `shared_buffers` at 25 percent of RAM as a starting point on a dedicated server and says more than 40 percent is unlikely to help. Each sort can use up to `work_mem` (default 4 MB), while a hash operation can use `work_mem x hash_mem_multiplier` (2.0 by default). A query can run several such operations, so multiply the budgets by concurrent operations, sessions and parallel workers when you estimate peak memory. [The Databases manual](/docs/databases/) covers PostgreSQL operations.
- **JVM**: the default maximum heap is 25 percent of the memory the JVM sees (`-XX:MaxRAMPercentage`), which in a container is the memory limit. Metaspace, thread stacks, direct buffers and the code cache sit outside the heap. Measure them with native memory tracking (`-XX:NativeMemoryTracking=summary`, then `jcmd <pid> VM.native_memory summary`).

Common mistake: setting `-Xmx` equal to the container limit. The heap fits; the non-heap memory pushes the container over, and it is killed.

### Signals That Memory Ran Out

| You See | It Means |
| --- | --- |
| Container restarts with `OOMKilled`, exit code 137 | The kernel OOM killer terminated a container process, either because the container reached its limit or because the whole node ran out. Inspect the node's kernel log and the cgroup memory events to tell them apart. Exit code 137 alone means only that SIGKILL ended the process. |
| Pod status `Evicted`, message names memory | The node ran short and the kubelet removed pods |
| Node condition `MemoryPressure` is true | `memory.available` is below the eviction threshold |
| `Out of memory: Killed process` in the kernel log | The kernel OOM killer acted |

[The Kubernetes manual](/docs/kubernetes/#container-killed-for-memory-oomkilled) walks through confirming an OOM kill.

## CPU

CPU behaves differently from memory: running out of CPU makes things slow but never kills a process, because the kernel can always make a process wait. That makes CPU problems quieter and harder to see.

### Cores, Threads and Millicores

A core is an independent processor. Simultaneous multithreading (SMT, Intel's Hyper-Threading) presents each core as two hardware threads that share its execution units. The Kubernetes documentation defines one CPU as one physical core on bare metal or one virtual core in a VM. In practice a node reports each hardware thread the operating system sees as one CPU: a 16-core host with SMT shows `cpu: 32`, though two threads on one core do not do twice the work of one. A request of `250m` is the same amount of compute on a 4-core or a 64-core node.

### Limits and Throttling

The kernel enforces a CPU limit with CFS (Completely Fair Scheduler) bandwidth control: in each period, a cgroup may run for its quota, then waits for the next period. The kubelet's default period is 100 ms (`cpuCFSQuotaPeriod`), and quota is `limit x period`.

Worked example: a `500m` limit allows 50 ms of CPU per 100 ms. Four threads working on one request use that in 12.5 ms of wall time, then all wait 87.5 ms. Average use over a minute stays low while that request takes far longer than its work. This is how a service shows 20 percent average CPU and poor p99 latency.

Measure throttling, not usage. The kubelet exposes per-container metrics from cAdvisor (its built-in container monitor), and Prometheus computes the fraction of throttled periods from them:

```text
rate(container_cpu_cfs_throttled_periods_total[5m]) / rate(container_cpu_cfs_periods_total[5m])
```

Guideline: set CPU requests from measured use. Set CPU limits only when you need a hard cap, such as batch work that would slow its neighbors, and well above the request for latency-sensitive services.

### Overcommit and Load Average

Overcommit means promising more than exists. The scheduler never overcommits requests, but limits can sum to more than the node has. CPU overcommit is usually safe because CPU is compressible: when everyone wants it at once, everyone gets slower. It hurts when many pods peak together and latency matters. Memory overcommit is riskier because memory is not compressible: processes stall while the kernel reclaims, and if that fails the kubelet evicts or the kernel kills.

Load average is the number of tasks running or waiting to run plus tasks waiting on disk I/O (state `D`), averaged over 1, 5 and 15 minutes. Compare it with the CPU count: 8 is light on a 32-thread host and queuing on a 4-thread one. A high load with idle CPUs points at storage or a hung network filesystem; check `vmstat 1` for the `wa` (I/O wait) column.

Guideline: overcommit CPU limits for workloads whose peaks do not line up; keep memory limits close to requests on nodes that run critical services.

## Nodes and Pods

Memory and CPU per node lead to the cluster question: how many nodes a workload needs, and whether it still fits when one fails.

### Node Count Estimation From Resource Demand

Compute the node count for each dimension (CPU, memory and pod count) against a target fill (0.8 is common), take the largest, round up, and add one node for failure headroom. Max pods per node is 110 by default, as [Max Pods and Pod Addresses](#max-pods-and-pod-addresses) explains.

```text
nodes = max(CPU requests / (CPU per node x fill), memory requests / (memory per node x fill), pods / (max pods per node x fill)), rounded up, + 1
```

Worked example: 180 pods, each requesting `250m` CPU and `768Mi` memory, on the node from [Node Allocatable Memory Calculation](#node-allocatable-memory-calculation) with 15 CPUs and 58 GiB left for applications:

| Dimension | Demand | Per Node at 80 Percent | Nodes |
| --- | --- | --- | --- |
| CPU | 45 cores | 12 | 3.75 |
| Memory | 135 GiB | 46.4 GiB | 2.9 |
| Pods | 180 | 88 | 2.05 |

CPU decides: round up to 4, then add one for failure headroom, for 5. DaemonSet pods also use pod slots, so count them in the pods per node when pod count is close to deciding.

The aggregate ratios give a first estimate for small, uniform pods like these. They do not prove that individual pods fit. Counterexample on the same node: six pods requesting 8 CPUs each total 48 CPUs, so the formula gives 48 / 12 = 4, plus one, for 5 nodes. Only one such pod fits on a 15-CPU node, so you need six nodes before failure headroom and seven to keep room after one loss. Verify placement of individual pods with their full requests, affinity, topology, device and storage constraints, then add failure headroom to a placement that works, not merely to the aggregate ratio.

### Max Pods and Pod Addresses

The kubelet runs at most 110 pods per node by default (`maxPods`), and Kubernetes v1.37 is designed for no more than 110 pods per node, 5,000 nodes, 150,000 pods and 300,000 containers per cluster.

Each pod needs an IP address. When the kube-controller-manager (the control-plane process that runs the built-in Kubernetes controllers) allocates node ranges, each node gets a slice of the cluster pod CIDR (Classless Inter-Domain Routing, an address block written like `10.244.0.0/16`); the default slice is `/24` for IPv4 (`--node-cidr-mask-size`):

```text
node ranges = 2 ^ (node mask - cluster mask)
addresses per node = 2 ^ (32 - node mask)
```

Worked example: a `/16` pod CIDR with `/24` slices gives 256 node ranges of 256 addresses. A `/20` gives only 16, and the 17th node never gets pod addresses. Many network plugins allocate their own way ([the Cilium manual](/docs/cilium/) covers one), and some cloud plugins cap pods per node by instance type. [The Networking manual](/docs/networking/#subnetting-without-a-calculator) covers subnet arithmetic.

Common mistake: carrying a small lab pod CIDR into production, where changing it means rebuilding the cluster.

### N+1 Headroom

N+1 means the cluster still fits its workload after losing one node:

```text
(nodes - 1) x usable per node >= total requests
```

From the example: 4 surviving nodes x 15 CPUs = 60, which covers 45. When nodes span zones, the unit of failure is a zone: with three zones, two must hold everything, so run at no more than about two thirds of capacity.

Guideline: on small clusters N+1 is expensive (one node in four is 25 percent). Pay it, or decide in writing which workloads may wait during a failure and give them a lower PriorityClass, so the scheduler removes them first to make room.

## Network

Data moves between nodes, disks and sites over the network. Transfer and replication times are the estimates most often wrong by a large factor, usually because of a bits and bytes mistake or a slow link in the path.

### Transfer Time

Transfer time is the size in bits divided by the rate the path really delivers:

```text
time = size in bytes x 8 / (link bits per second x efficiency)
```

Efficiency covers protocol overhead, other traffic and the slowest link in the path; 0.9 is optimistic. Worked example, 2 TB over 100 Mbps:

```console
$ python3 -c 'size_bytes = 2e12; link_bps = 100e6; efficiency = 0.9; print(f"{size_bytes * 8 / (link_bps * efficiency) / 3600:.1f} hours")'
49.4 hours
```

The answer is two days. Doing it in an hour would need about 4.4 Gbps sustained end to end, so sending disks by courier is often faster. [The Moving Data manual](/docs/moving_data/) covers resumable transfers and checksums.

Guideline: 100 Mbps moves about 1 TB a day; 1 Gbps about 10 TB.

### Protocol Overhead

On Ethernet with a 1500-byte MTU (maximum transmission unit), a full packet occupies 1,538 bytes on the wire once the Ethernet header, frame check, preamble and inter-frame gap are added, and carries 1,460 bytes of TCP payload (1,448 with TCP timestamps). That is 94 to 95 percent efficiency: 1 Gbps carries about 117 MB/s of payload. Tunnels add headers and lower the MTU; [the WireGuard manual](/docs/wireguard/#mtu) gives WireGuard's 60 to 80 bytes.

### Latency and the Bandwidth-Delay Product

A TCP connection can have one window of unacknowledged data in flight, so its speed is bounded by the window divided by the round-trip time (RTT):

```text
max throughput per connection = window / RTT
bandwidth-delay product = link speed x RTT
```

The bandwidth-delay product (BDP) is the window needed to fill the link: 1 Gbps at 50 ms RTT needs 6.25 MB in flight. A connection limited to a 4 MiB window reaches 1.68 Gbps at 20 ms but only 56 Mbps at 600 ms, on any link speed. Linux autotunes buffers up to the `tcp_rmem` and `tcp_wmem` maximums, whose defaults depend on kernel version and memory. Read the receive limits (min, default, max in bytes):

```console
$ sysctl net.ipv4.tcp_rmem
```

If the maximum is below the BDP, one connection cannot fill the link; raise it or use parallel streams.

A geostationary satellite orbits 35,786 km up; a request and its reply each go up and down, so 4 x 35,786 km at the speed of light gives a 477 ms minimum RTT before any processing. On high-latency links, window size, protocols that wait for a reply to each small request, and TLS (Transport Layer Security) handshakes decide the speed, so test with the real RTT.

### Replication Bandwidth

Asynchronous replication must keep up with the average change rate or fall behind forever:

```text
required bandwidth = data changed / time allowed to send it
```

Worked example: 300 GB of daily change sent within an 8-hour window needs 83.3 Mbps sustained, before overhead; spread over 24 hours, 27.8 Mbps on average, though the link must still absorb the busiest hour. Synchronous replication adds the RTT to every write, which is why [the Longhorn manual](/docs/longhorn/) keeps synchronous replicas inside one site.

## GPU Memory

GPUs add one more memory budget, usually the one that decides which card to buy for model serving:

```text
GPU memory = parameters x bytes per parameter + KV cache (tokens x bytes per token) + working buffer
```

A 7.6 billion parameter model at 2 bytes per parameter needs about 15 GB for weights alone, so it does not fit a 16 GB card once the KV cache (the attention state kept for each active sequence) is added. [The Generative AI on Kubernetes manual](/docs/genai_kubernetes/#size-a-model-to-a-gpu) works the full KV cache arithmetic for a real model.

## Power and Heat

Every server you size draws power and turns it into heat; the room has to supply the power and remove the heat. Three formulas cover it. The power supply converts wall power to the DC (direct current) power the components use, and loses some as heat on the way, so the wall draw is higher than the component load.

```text
wall watts = DC load / power supply efficiency
BTU per hour = watts x 3.412
amps = watts / volts
```

One watt is 3.412 BTU (British thermal units) per hour, from the NIST (US National Institute of Standards and Technology) factor of 0.2930711 W per BTU/h. Cooling is often rated in BTU/h, so convert watts to BTU/h before you ask the facilities team for cooling.

The formula for amps assumes a power factor close to 1. Power factor is watts divided by volt-amperes (VA); server supplies with active power factor correction keep it near 1, and [the Power manual](/docs/power/#power-basics-in-plain-terms) explains it.

Worked example: four servers measured at 450 W and a 150 W switch total 1,950 W, which is 6,653 BTU/h. On 230 V that draws 8.5 A; on 120 V, 16.3 A.

These examples use an 80 percent continuous-load planning factor, as [the Power manual](/docs/power/#inrush-and-the-80-percent-rule) explains. It is not a universal property of every breaker or of every 230 V installation: some equipment is listed for 100 percent operation, and installation rules differ by country. Confirm the applicable rules and the complete circuit's equipment ratings with the facilities team. The example's 1,950 W is over the 1,440 VA planning limit of a 120 V, 15 A circuit and the 1,920 VA limit of a 120 V, 20 A circuit, so it needs two circuits there. On a 230 V, 16 A circuit (2,944 VA limit) it fits.

Use measured draw from the BMC (baseboard management controller), not the power supply rating, which is the supply's maximum output. [The Servers and Out-of-Band Management manual](/docs/servers_oob/) shows how to read it, [the Edge Hardware manual](/docs/edge_hardware/#budget-power-and-heat) covers small devices, and the Power manual covers UPS (uninterruptible power supply) sizing and runtime.

## Growth and Headroom

Every formula above gives today's answer. Growth turns it into a date, and the date tells you when to buy.

```text
linear: periods until ceiling = (ceiling - used) / growth per period
compound: periods until ceiling = ln(ceiling / used) / ln(1 + growth rate)
```

Worked example: a store holds 18 TB, its ceiling is 34 TB (85 percent of 40 TB usable), and it grows 6 percent a month:

```console
$ python3 -c 'import math; used, ceiling, growth = 18, 34, 0.06; print(f"{math.log(ceiling / used) / math.log(1 + growth):.1f} months")'
10.9 months
```

A linear guess from this month's 1.08 TB of growth says 14.8 months, four months too late.

| Headroom | Covers | Typical Size |
| --- | --- | --- |
| Fill limit | Software stop points and rebuild space | 15 to 25 percent of usable |
| Failure headroom | One node, disk or zone lost | One unit of failure (N+1) |
| Lead time | Weeks between deciding and running | Growth over lead time plus install time |

Order when time until the ceiling equals purchase lead time plus installation plus a safety margin. If hardware takes 12 weeks to arrive and 2 to install, the example store's order goes in around month 7.

Guideline: recompute growth monthly from measured data, because an old forecast gives a wrong order date.

## Failure Modes and Fixes

Each entry starts with what you see, then the likely causes, the command that tells them apart, and the fix.

### The Disk Filled Faster Than Planned

Symptom: a volume planned for months is at 92 percent after weeks, or `df` reports full while `du` finds far less.

Causes, most likely first: a new source of writes (debug logging, a retry loop, a failed compaction); deleted files still held open by a process; snapshots on the same pool; or retention not running. Find which directory grew:

```console
$ sudo du -xh --max-depth=1 /var | sort -h
```

If `df` and `du` disagree, list deleted files a process still holds open:

```console
$ sudo lsof +L1
```

Restart the process holding deleted files, fix the writer, and recompute [time until full](#time-until-full) from the new growth rate.

### Pods Are Evicted and the Node Reports `DiskPressure`

Symptom: pods end in `Evicted` with a message about ephemeral storage, and the node condition `DiskPressure` is true.

Cause: the node filesystem fell below 10 percent free, or the image filesystem below 15 percent, the default hard eviction thresholds from [Size a Volume From a Write Rate](#size-a-volume-from-a-write-rate). The space usually goes to one of these, most likely first: container images, `emptyDir` volumes (scratch space a pod keeps on the node disk), container logs, or a process outside Kubernetes writing to the same disk. Confirm the condition and read the eviction message:

```console
$ kubectl describe node <node-name>
```

Then, on the node, find which directory holds the space. Images live under `/var/lib/containerd` on containerd nodes, `emptyDir` volumes under `/var/lib/kubelet/pods`, and container logs under `/var/log/pods`:

```console
$ sudo du -xh --max-depth=2 /var/lib /var/log | sort -h | tail -n 15
```

The kubelet deletes unused images on its own once image disk use passes 85 percent (`imageGCHighThresholdPercent`) and stops at 80 percent (`imageGCLowThresholdPercent`). It rotates each container's log around `containerLogMaxSize` (default `10Mi`) and keeps `containerLogMaxFiles` (default 5), so the defaults target roughly 50 MiB per container. That is not a hard cap: the kubelet checks sizes periodically, so a log can grow past the threshold between checks, and a rotation backlog or failure lets it grow further. Confirm actual use during a logging burst. If images still fill the disk after collection, the images in use do not fit: [the containerd manual](/docs/containerd/#garbage-collection-and-disk-pressure) shows how to free space by hand and start collection earlier. If `emptyDir` fills it, set `ephemeral-storage` requests and limits on the pods that write scratch data. Then size the node disk again: image space plus measured peak log storage per container plus scratch space, divided by a 0.8 target fill.

### Pods Stay Pending With `Insufficient memory` but the Node Looks Half Empty

Symptom: `FailedScheduling` with `Insufficient memory` (or `cpu`), while monitoring shows nodes using half their memory.

Cause: the scheduler places pods by requests, not use. Pods that request more than they use reserve memory nobody touches, and reservations and DaemonSets make allocatable smaller than capacity. Compare requests with allocatable:

```console
$ kubectl describe nodes
```

Requests near 100 percent in `Allocated resources` confirm it. Lower oversized requests to measured use, scale out, or use larger nodes. Keep deliberate requests: removing them can change scheduling and QoS class, while retained limits or admission defaults may supply requests automatically.

### Latency Spikes From CPU Throttling While Average CPU Is Low

Symptom: poor p99 latency or timeouts while the container sits at 20 to 30 percent of its CPU limit.

Cause: CFS throttling. A multithreaded process spends its quota early in each 100 ms period and waits out the rest. Read the counters inside the container (cgroup v2):

```console
$ kubectl exec <pod-name> -- cat /sys/fs/cgroup/cpu.stat
```

`nr_throttled` rising alongside `nr_periods` confirms it. Raise or remove the limit for latency-sensitive services, or cap the thread count to what the limit can run in parallel.

### A One-Hour Transfer Takes a Day

Symptom: a copy planned for an hour is still running the next morning.

Causes, most likely first: the plan confused bits and bytes; the slowest link in the path is slower than the local interface; one TCP connection is capped by its window over a high-RTT path; or a disk at either end is the bottleneck. `iperf3` measures the network path alone, without disks. Start it in server mode on the receiving host:

```console
$ iperf3 -s
```

From the sending host, measure with four parallel streams, then run the same command again without `-P 4` for a single stream:

```console
$ iperf3 -c <receiver-host> -t 30 -P 4
```

If parallel streams are much faster than a single stream, something limits each flow. The window is one candidate, but iperf3 3.16 and later runs one thread per stream, so parallel streams can also get past a per-core processing bottleneck. Check CPU use, RTT, retransmissions and the advertised and congestion windows before you change buffer limits; then raise the TCP buffer maximums or use a parallel transfer tool if the window is the cause. If both are slow, the path is. Redo the [transfer time](#transfer-time) math with the measured rate before promising a new time.

### The RAID Rebuild Takes Days

Symptom: a replaced disk has been rebuilding for days and the estimate keeps growing.

Cause: production I/O has slowed md recovery toward its minimum, or large HDDs make a full rebuild take days even when idle. Read progress, speed and estimated finish:

```console
$ cat /proc/mdstat
```

If the speed sits near the minimum, move load off the array for the rebuild, or raise the minimum and accept slower applications. This example sets it to 50,000 KiB/s until the next reboot:

```console
$ sudo sysctl -w dev.raid.speed_limit_min=50000
```

For the future, use double parity on large disks.

### The New Disk Shows Less Space Than the Label

Symptom: an "8 TB" disk shows `7.3T` in `df -h`, with less free than expected.

Cause: the label is decimal and `df -h` is binary (8 TB is 7.28 TiB), and ext4 reserves 5 percent for root. Nothing is missing. Show the filesystem in decimal units:

```console
$ df -H /data
```

On a data volume that only non-root services write to, you can lower the reserve. Keep a reserve on the root filesystem. This example lowers it to 1 percent:

```console
$ sudo tune2fs -m 1 /dev/<data-device>
```

## Quick Reference

| Question | Formula |
| --- | --- |
| Bits to bytes | bytes/s = bits/s / 8 |
| TB to TiB | TiB = TB x 0.9095 |
| Raw disk for retention | daily data x days x copies x overhead / target fill |
| Prometheus disk | retention seconds x samples per second x 1 to 2 bytes |
| Log volume per day | lines/s x bytes per line x 86,400 / compression ratio |
| Time until full | (capacity x stop point - used) / net growth per day |
| Snapshot space | daily change x snapshots kept |
| RAID 5, 6, 10 usable | (N - 1) x S, (N - 2) x S, N x S / 2 |
| RAIDZ usable | about (N - P) x S, less for small blocks |
| Replicated, erasure coded usable | raw / replicas, raw x k / (k + m) |
| Safe fill before a node failure | (N - 1) / N x recovery-stop ratio (Ceph backfillfull, 0.90); then check the fullest OSDs |
| Rebuild time | data to rebuild / sustained rebuild rate |
| Throughput, Little's law | IOPS x block size; IOPS = queue depth / latency |
| Commits per connection | at most 1 / fsync latency |
| Allocatable | capacity - kubeReserved - systemReserved - eviction threshold |
| CPU quota per period | limit x 100 ms |
| Nodes needed (first estimate) | largest of CPU, memory and pods divided by (per node x target fill), rounded up, plus 1; then verify individual pod placement |
| Node ranges in a pod CIDR | 2 ^ (node mask - cluster mask) |
| Transfer time | bytes x 8 / (bits per second x efficiency) |
| Per-connection TCP limit | window / RTT |
| Replication bandwidth | data changed / time window |
| GPU memory | parameters x bytes + KV cache + buffer |
| Wall draw | DC load / power supply efficiency |
| Heat and current | BTU/h = watts x 3.412; amps = watts / volts |
| Circuit planning limit | volts x breaker amps x 0.8 (continuous-load planning factor; confirm local rules and equipment ratings) |
| Compound growth | periods = ln(ceiling / used) / ln(1 + rate) |

| Command | What It Tells You |
| --- | --- |
| `numfmt --to=iec <bytes>` | A byte count in binary units |
| `df -H <path>` | Filesystem size and use in decimal units, as on the drive label |
| `kubectl describe node <node-name>` | Capacity, allocatable, requests already placed, and pressure conditions |
| `sudo lsof +L1` | Deleted files a process still holds open |
| `cat /proc/mdstat` | md RAID rebuild progress, speed and estimated finish |
| `sysctl net.ipv4.tcp_rmem` | TCP receive buffer limits, to compare with the bandwidth-delay product |
| `iperf3 -c <receiver-host> -t 30 -P 4` | Real network throughput, with and without parallel streams |

| Default | Value | Where |
| --- | --- | --- |
| Hard eviction, Linux | `memory.available<100Mi`, `nodefs.available<10%`, `imagefs.available<15%`, `nodefs.inodesFree<5%`, `imagefs.inodesFree<5%` | kubelet, v1.37 |
| `kubeReserved`, `systemReserved` | Unset | kubelet, v1.37 |
| `maxPods` | 110 | kubelet, v1.37 |
| Image garbage collection | Starts at 85 percent disk use, stops at 80 | kubelet, v1.37 |
| Container log rotation | `10Mi` per file, 5 files per container (a target, not a hard cap) | kubelet, v1.37 |
| `cpuCFSQuotaPeriod` | 100 ms | kubelet, v1.37 |
| Node CIDR mask | `/24` IPv4, `/64` IPv6 | kube-controller-manager, v1.37 |
| Ceph pool size; nearfull, backfillfull, full | 3; 0.85, 0.90, 0.95 | Ceph |
| ext4 reserved blocks | 5 percent | `mke2fs` |
| md rebuild speed limits | 1,000 and 200,000 KiB/s | Linux md |
| JVM maximum heap | 25 percent of available memory | `-XX:MaxRAMPercentage` |

## Sources

- [Resource Management for Pods and Containers](https://kubernetes.io/docs/concepts/configuration/manage-resources-containers/): CPU and memory units, the `400m` memory trap, and limit enforcement.
- [Reserve Compute Resources for System Daemons](https://kubernetes.io/docs/tasks/administer-cluster/reserve-compute-resources/): the allocatable calculation and its worked example.
- [Node-pressure Eviction](https://kubernetes.io/docs/concepts/scheduling-eviction/node-pressure-eviction/): default hard eviction thresholds, how `memory.available` is computed, and the order in which the kubelet selects pods.
- [Kubelet Configuration (v1beta1)](https://kubernetes.io/docs/reference/config-api/kubelet-config.v1beta1/): defaults for `maxPods`, `cpuCFSQuotaPeriod`, `kubeReserved`, `systemReserved`, image garbage collection and container log rotation.
- [Considerations for Large Clusters](https://kubernetes.io/docs/setup/best-practices/cluster-large/): per-node and per-cluster design limits.
- [kube-controller-manager reference](https://kubernetes.io/docs/reference/command-line-tools-reference/kube-controller-manager/): default node CIDR mask sizes.
- [CFS Bandwidth Control](https://docs.kernel.org/scheduler/sched-bwc.html): quota, period and throttling.
- [md(4)](https://man7.org/linux/man-pages/man4/md.4.html): rebuild speed limits and how recovery slows under load.
- [IP Sysctl](https://docs.kernel.org/networking/ip-sysctl.html): `tcp_rmem` defaults and buffer autotuning.
- [proc_loadavg(5)](https://man7.org/linux/man-pages/man5/proc_loadavg.5.html), [df(1)](https://man7.org/linux/man-pages/man1/df.1.html), [mke2fs(8)](https://man7.org/linux/man-pages/man8/mke2fs.8.html) and [tune2fs(8)](https://man7.org/linux/man-pages/man8/tune2fs.8.html): load average, `df` units, the ext4 reserve and how to change it.
- [NIST: Prefixes for Binary Multiples](https://physics.nist.gov/cuu/Units/binary.html) and [NIST Guide to the SI, Appendix B.9](https://www.nist.gov/pml/special-publication-811/nist-guide-si-appendix-b-conversion-factors/nist-guide-si-appendix-b9): binary prefixes and the BTU per hour conversion.
- [Ceph Monitor Config Reference](https://docs.ceph.com/en/latest/rados/configuration/mon-config-ref/) and [Ceph Erasure Code](https://docs.ceph.com/en/latest/rados/operations/erasure-code/): full ratios and erasure coding overhead.
- [OpenZFS RAIDZ](https://openzfs.github.io/openzfs-docs/Basic%20Concepts/Pool%20Structure/RAIDZ.html) and [OpenZFS Workload Tuning](https://openzfs.github.io/openzfs-docs/Performance%20and%20Tuning/Workload%20Tuning.html): RAIDZ space efficiency and the 10 percent free space advice.
- [Prometheus Storage](https://prometheus.io/docs/prometheus/latest/storage/): the disk sizing formula and bytes per sample.
- [cAdvisor Prometheus metrics](https://github.com/google/cadvisor/blob/master/docs/storage/prometheus.md): CPU throttling metric names.
- [PostgreSQL Resource Consumption](https://www.postgresql.org/docs/current/runtime-config-resource.html) and [the java command (JDK 25)](https://docs.oracle.com/en/java/javase/25/docs/specs/man/java.html): `shared_buffers`, `work_mem`, `hash_mem_multiplier` and the default heap size.
- [fio documentation](https://fio.readthedocs.io/en/latest/fio_doc.html): the I/O test options used here.
