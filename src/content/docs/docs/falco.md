---
title: "Falco Field Manual"
description: "Install, tune, route, and troubleshoot runtime detection on hosts and clusters."
sidebar:
  label: "Falco"
  order: 63
---

Download the [Falco PDF](/field-manuals/falco.pdf) for offline use, the [EPUB](/field-manuals/epub/falco.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#falco-field-manual).

## About This Manual

This manual covers running Falco for runtime threat detection on Linux hosts and Kubernetes nodes: choosing a driver, installing, reading and writing rules, tuning noise, routing alerts, running without internet access, and fixing the failures you meet most. It is for platform and security engineers who run the detector, not for rule authors working on the upstream ruleset. You need a working Linux host or cluster; the [Kubernetes manual](/docs/kubernetes/) and the [Helm manual](/docs/helm/) cover the platform pieces this manual assumes. To install on a cluster, go to [On Kubernetes With Helm](#on-kubernetes-with-helm). If Falco alerts too much, go to [Tune Out Noise](#tune-out-noise). If something fails, go to [Failure Modes and Fixes](#failure-modes-and-fixes).

It was checked against the official documentation and project repositories on 2026-12-12 and written against **Falco 0.45.2** (released 2026-10-29), the `falco-rules` 5.2.0 ruleset (2026-09-07), the `falco` Helm chart 9.2.2 (2026-10-30), and Falcosidekick 2.35.1 (2026-10-26). Falco is pre-1.0 and changes options between minor releases, so recheck flags with `falco --help` after any upgrade.

## Purpose and Scope

Falco is a runtime security detector, a graduated project of the Cloud Native Computing Foundation (CNCF). It watches what processes on a machine do (start programs, open files, connect sockets, change privileges) and raises an alert when that behavior matches a rule. A typical rule says "a shell started inside a container with a terminal attached". That is normal on a laptop and suspicious on a production web server. When a rule matches an event and Falco emits its alert, people say the rule "fires".

Falco answers a different question from the other two security tools in this library. [Trivy](/docs/trivy/) scans images and code before deploy and asks "what known problems does this artifact carry?". [Kyverno](/docs/kyverno/) sits in the Kubernetes API server's admission path and decides "may this object be created?". Falco detects at runtime and asks "is a running workload doing something it should not?". An attacker can still exploit a Pod that passed both checks; Falco is the layer that notices.

Falco is a detector, not a firewall. A kernel driver copies the system calls (the requests a program makes to the kernel, such as `execve` to start a program or `connect` to open a socket) into a ring buffer, a fixed-size memory area shared between the kernel and Falco. Falco reads each event from the buffer, evaluates it against its rules in userspace, and a match emits one alert. Nothing is blocked, delayed, or rewritten; any response is a separate tool you add later.

Every Falco job has the same three steps:

1. Load a driver that reads events from the kernel.
2. Load rules that describe behavior you do not expect.
3. Send the alerts somewhere a person or an automation reads them.

The figure follows one event through all three steps. The rest of this manual gives the detail for one of those steps at a time.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/falco-light.svg" alt="The path of one event through Falco. 1: a process in a workload makes a system call such as execve or connect. 2: the kernel driver, the modern eBPF probe or the kernel module, copies the call into a ring buffer shared with Falco; the call itself is never blocked. 3: Falco reads the event from the buffer in userspace and evaluates it against its rules, with plugins adding container and Kubernetes fields. 4: a matching rule fires and Falco writes one alert to its outputs. 5: the HTTP output posts the alert as JSON to Falcosidekick on port 2801. 6: Falcosidekick forwards it to destinations such as Slack, a webhook or Falco Talon." width="760" height="466" loading="lazy" />
  <img class="fig-d" src="/diagrams/falco-dark.svg" alt="" aria-hidden="true" width="760" height="466" loading="lazy" />
  <figcaption>The kernel driver only copies each system call into the ring buffer, so nothing is blocked; the rules run in userspace, and an alert reaches people only through an output you configure.</figcaption>
</figure>

### Falco Visibility Coverage

Falco gets most of its data from the kernel driver. **Plugins** are shared libraries that Falco loads to add fields or whole new event sources; they fill in the rest. Falco sees:

- System calls and their arguments: `execve`, `open`, `connect`, `setns`, `ptrace`, `memfd_create`, and the rest of the set its rules reference.
- Process context built from those calls: name, parent chain, command line, executable path, TTY (the controlling terminal), user and login user.
- Container metadata, looked up through the container runtime socket by the bundled `container` plugin: image, container name, privileged flag, mounts.
- Pod namespace, name, and labels when the runtime exposes them, and richer Kubernetes metadata when the `k8smeta` plugin and `k8s-metacollector` (a small service that watches the Kubernetes API and feeds object data to that plugin) are deployed.
- Event streams that do not come from the kernel, through plugins: Kubernetes audit logs, cloud audit trails, identity provider logs.

### Falco Visibility Gaps

Know the blind spots before you rely on Falco. Falco does not see:

- Network payloads. `fd.rip` and `fd.rport` describe the socket; the bytes that flowed through it are invisible. Pair Falco with a network tool if payload inspection is the requirement.
- Shell built-ins. `echo`, `cd`, and `export` start no new process, so no `execve` arrives.
- Anything in a syscall it is not watching. `read` and `write` are ignored by default for performance; `falco -i` prints the ignored set and `falco --list-events` the full one.
- Events the kernel dropped because a buffer was full. [Performance and Dropped Events](#performance-and-dropped-events) covers how to notice and fix that.

## Choose a Driver

The driver is the piece that runs in the kernel and hands events to Falco, so it is the first decision. Falco 0.45 ships two drivers:

- The **modern eBPF probe**. eBPF is the kernel's facility for running small, verified programs inside the kernel. The probe is compiled into the Falco binary and loads on any kernel that exposes BTF (BPF Type Format, the kernel's own type information) and supports the BPF ring buffer. In practice that means kernel 5.8 or newer.
- The **kernel module** (`kmod`). This is a loadable `.ko` file built for the exact kernel release. It works on kernels back to 3.10 and needs full root.

The legacy `ebpf` probe was removed in Falco 0.44; configurations that still name it fail to start.

| Driver | Choose It When | Cost |
| --- | --- | --- |
| `modern_ebpf` | The kernel is 5.8 or newer with BTF; the default and the right answer almost everywhere | Nothing to download or build; runs with capabilities instead of full privilege |
| `kmod` | Old kernels, kernels built without BTF, or BPF blocked by SELinux or seccomp (two Linux features that restrict what a process may do) | A `.ko` per kernel release, prebuilt or built with DKMS and headers; full root |

One configuration key in `falco.yaml`, `engine.kind`, selects the driver. Its values are `modern_ebpf`, `kmod`, `replay` (read a capture file), or `nodriver` (plugins only). Override it for one run with `falco -o engine.kind=kmod`.

```yaml
engine:
  kind: modern_ebpf                 # <1>
  kmod:
    buf_size_preset: 4              # <2>
    drop_failed_exit: false
  modern_ebpf:
    cpus_for_each_buffer: 2         # <3>
    buf_size_preset: 4
    drop_failed_exit: false
```

- `<1>` The default since Falco 0.38. Change only the block that matches the kind you run.
- `<2>` Ring buffer size index: 1 is 1 MB, 2 is 2 MB, 4 is 8 MB, 5 is 16 MB, up to 10 for 512 MB. Each buffer is mapped twice in virtual memory.
- `<3>` CPUs sharing one buffer. `1` gives a buffer per CPU, `0` one buffer for all CPUs.

The modern probe runs without `--privileged` when the container has `CAP_BPF`, `CAP_PERFMON`, `CAP_SYS_RESOURCE`, and `CAP_SYS_PTRACE`; on kernels older than 5.8 the first two collapse into `CAP_SYS_ADMIN`. The kernel module cannot run with capabilities at all.

If you need the kernel module, `falcoctl` installs it. `falcoctl` is the companion command-line tool that ships with Falco and manages drivers and rules artifacts. `falcoctl driver` tries a prebuilt download from `https://download.falco.org/driver` first. If no prebuilt module exists, it falls back to a local build with DKMS (Dynamic Kernel Module Support, which compiles a module against the installed kernel headers) for `uname -r`.

Record the driver type in the Falco configuration:

```console
$ sudo falcoctl driver config --type kmod
```

Download or build the module for the running kernel (`falcoctl driver printenv` shows the version, type, and repositories it uses):

```console
$ sudo falcoctl driver install
```

## Install on a Host

With the driver chosen, install Falco itself on a Linux host that is not managed by Kubernetes. For a cluster, skip to [Deploy Falco](#deploy-falco). The Debian and RPM packages install the binary, `falcoctl`, the stable rules, and one systemd unit per driver. Falco requires glibc 2.28 or newer on x86\_64 or aarch64.

Trust the signing key on Debian or Ubuntu:

```console
$ curl -fsSL https://falco.org/repo/falcosecurity-packages.asc | sudo gpg --dearmor -o /usr/share/keyrings/falco-archive-keyring.gpg
```

Add the repository:

```console
$ echo "deb [signed-by=/usr/share/keyrings/falco-archive-keyring.gpg] https://download.falco.org/packages/deb stable main" | sudo tee -a /etc/apt/sources.list.d/falcosecurity.list
```

Refresh the package index:

```console
$ sudo apt-get update
```

Install the build dependencies only if you intend to run the kernel module:

```console
$ sudo apt-get install -y dkms make linux-headers-$(uname -r)
```

Install Falco without the interactive dialog and let it pick the driver:

```console
$ FALCO_FRONTEND=noninteractive sudo -E apt-get install -y falco
```

Three environment variables control the package scripts:

- `FALCO_FRONTEND=noninteractive` skips the dialog.
- `FALCO_DRIVER_CHOICE` takes `kmod`, `modern_ebpf`, or `none`; empty means automatic selection.
- `FALCOCTL_ENABLED=no` turns off the automatic rules update unit.

On RHEL, Fedora, or Amazon Linux, import the same key with `rpm --import`, then add the repository file:

```console
$ sudo curl -o /etc/yum.repos.d/falcosecurity.repo https://falco.org/repo/falcosecurity-rpm.repo
```

Install:

```console
$ sudo yum install -y falco
```

The tarball at `https://download.falco.org/packages/bin/<arch>/falco-0.45.2-<arch>.tar.gz` carries the same files without a package manager and without systemd units. Unpack it and copy the tree onto the root filesystem:

```console
$ sudo cp -R falco-0.45.2-x86_64/* /
```

### Run Falco as a Service

The package installs Falco as systemd units, so it starts at boot and restarts on failure. The [Linux and systemd manual](/docs/linux_systemd/) covers `systemctl` and the journal. The package installs four units:

- `falco-modern-bpf.service` runs the modern probe.
- `falco-kmod.service` runs the kernel module. It pulls in `falco-kmod-inject.service` to load and unload the module.
- `falco-custom.service` runs a configuration you own, for example plugins only.
- `falcoctl-artifact-follow.service` updates rules on a schedule. It starts and stops together with Falco.

Enabling any of the first three also creates a `falco.service` alias.

Enable the modern probe at boot and start it:

```console
$ sudo systemctl enable --now falco-modern-bpf.service
```

To switch drivers, disable the running unit with `systemctl disable --now` first, then enable the other; two units cannot share the kernel.

Follow the log:

```console
$ journalctl -u falco-modern-bpf.service -f
```

Stop automatic rule updates on a host that must not change without a change ticket. `--now` stops the running updater, and `mask` prevents it from starting again:

```console
$ sudo systemctl mask --now falcoctl-artifact-follow.service
```

Confirm the unit shows `Loaded: masked` and `Active: inactive (dead)`:

```console
$ systemctl status falcoctl-artifact-follow.service
```

Print the Falco version and the rules engine version your rules files must satisfy:

```console
$ falco --version
```

Check liveness through the embedded web server (port 8765 by default). A healthy Falco answers with a short JSON status:

```console
$ curl -s http://127.0.0.1:8765/healthz
```

## Deploy Falco

Falco watches the kernel, so it must run on every node you want to see. On Kubernetes it runs as a DaemonSet (a workload that places one Pod on each node) installed through its Helm chart. On a single Linux host it runs as a container, as an alternative to the package install in [Install on a Host](#install-on-a-host).

### On Kubernetes With Helm

Choose Helm when you manage the cluster's add-ons with Helm already, or when you want `driver.kind: auto` to pick the modern eBPF probe for you. The project publishes the official chart, [`falcosecurity/falco` on Artifact Hub](https://artifacthub.io/packages/helm/falcosecurity/falco). The chart runs Falco as a DaemonSet with three helpers in each Pod: an init container that picks the driver, an init container that installs rules, and a sidecar that follows rule updates. The Falco documentation now names the Falco Operator (a Kubernetes controller that manages Falco through custom resources) as the recommended way to deploy on Kubernetes. The Helm chart remains fully supported, and this manual uses it.

Add the chart repository:

```console
$ helm repo add falcosecurity https://falcosecurity.github.io/charts
```

Refresh the index:

```console
$ helm repo update
```

Save the settings you are likely to change as `values.yaml`:

```yaml
driver:
  kind: modern_ebpf            # kmod on kernels without BTF or with bpf() blocked
  modernEbpf:
    leastPrivileged: true      # run with capabilities instead of --privileged
collectors:
  kubernetes:
    enabled: true              # add deployment, service, and namespace fields to alerts
tty: true                      # flush log lines immediately; useful while you watch logs
falcosidekick:
  enabled: false                # see Route Alerts With Falcosidekick
```

Install the chart pinned to the version this manual checked, into its own namespace:

```console
$ helm install falco falcosecurity/falco --version 9.2.2 --namespace falco --create-namespace -f values.yaml
```

Wait for every Pod to be ready:

```console
$ kubectl wait pods --for=condition=Ready --all -n falco --timeout=120s
```

Confirm the agents are up and read a few alerts:

```console
$ kubectl logs -n falco -l app.kubernetes.io/name=falco -c falco --tail=50
```

Upgrade with `helm upgrade falco falcosecurity/falco -n falco --version <chart> -f values.yaml` after you read the chart's release notes, and remove with `helm uninstall falco -n falco`.

The chart's values mirror `falco.yaml` under the `falco.` prefix (`falco.json_output`, `falco.log_level`, `falco.rules_files`). The exception is the features the chart manages itself: `driver.*`, `collectors.*`, `metrics.*`, and `falcoctl.*`. Anything the chart manages overrides the matching `falco.` value.

### On Kubernetes With Manifests

Falco ships no plain Kubernetes manifests. The Helm chart (or the Falco Operator) is the supported path, because each one picks the driver and wires the rules loader per node. A hand-written DaemonSet would have to reimplement both and would drift from every future rules release.

### With Docker Compose

Choose Compose for a single host that is not part of a Kubernetes cluster, such as a jump box or a standalone lab server. The container needs access to the kernel, so it runs with added capabilities and host mounts rather than as an ordinary service. Save this as `compose.yaml`:

```yaml
services:
  falco:
    image: falcosecurity/falco:0.45.2
    cap_drop:
      - ALL
    cap_add:
      - SYS_ADMIN
      - SYS_RESOURCE
      - SYS_PTRACE
    volumes:
      - /sys/kernel/tracing:/sys/kernel/tracing:ro
      - /var/run/docker.sock:/host/var/run/docker.sock
      - /proc:/host/proc:ro
      - /etc:/host/etc:ro
      - falco_rules_d:/etc/falco/rules.d   # your custom rules, kept across recreates
    healthcheck:
      test: ["CMD", "curl", "-sf", "http://127.0.0.1:8765/healthz"]
      interval: 30s
      timeout: 5s
      retries: 3
    restart: unless-stopped

volumes:
  falco_rules_d:
```

This is the least-privileged container form from the Falco documentation. `SYS_ADMIN` here is a broad compatibility choice that stands in for `CAP_BPF` and `CAP_PERFMON`, not a Docker requirement: current Docker can add `BPF` and `PERFMON` individually. Pick the capability and security-profile combination your kernel and Falco driver support, and test a narrower list on that kernel before you change this one. The first volume mounts tracefs, the kernel's tracing filesystem. On a system where tracefs lives at `/sys/kernel/debug/tracing` instead, mount that path and expect less TOCTOU (time-of-check-to-time-of-use) mitigation.

Start it:

```console
$ docker compose up -d
```

Confirm the container is running and healthy:

```console
$ docker compose ps
```

Prove Falco answers. The Compose file publishes no port, so run the check inside the container's network namespace:

```console
$ docker compose exec falco curl -sf http://127.0.0.1:8765/healthz
```

The Helm values and the Compose file above are lab starting points. The Helm values keep the chart's rules update sidecar but leave alert routing off. The Compose file has neither a rules update feed nor alert routing. Before you rely on the alerts, set `http_output` to a Falcosidekick instance as [Route Alerts With Falcosidekick](#route-alerts-with-falcosidekick) describes. Keep the Falcosidekick webhook URL and any routing credentials in a Secret, never in a values file or `compose.yaml` in git, as the [Secrets manual](/docs/secrets/) describes.

Under Compose, the stable rules stay at the version baked into the image until you deliver new ones. The image does not include `falcoctl`, and a host install into `/etc/falco` does not reach the container or the `falco_rules_d` volume. One delivery path is a host copy of `falcoctl` that writes into a host directory, which you then bind-mount over the image's rules file. Install the rules on the host first (use your internal index from [Mirror the Rules](#mirror-the-rules) on a disconnected host):

```console
$ sudo falcoctl artifact install ghcr.io/falcosecurity/rules/falco-rules:5.2.0 --rulesfiles-dir /srv/falco/rules
```

Then add the file to the `volumes` list in `compose.yaml`. The source file must exist before the container starts, or Docker creates a directory in its place:

```yaml
      - /srv/falco/rules/falco_rules.yaml:/etc/falco/falco_rules.yaml:ro
```

A single-file bind mount does not follow a file that is replaced on the host, so recreate the container after each rules update:

```console
$ docker compose up -d --force-recreate falco
```

Confirm which rules files loaded and that each passed validation:

```console
$ docker compose logs falco | grep -i -A3 "loading rules"
```

## Read the Default Rules and Their Alerts

Falco is running; now learn what it loads and what an alert tells you. The package and the chart load three sources in order:

1. `/etc/falco/falco_rules.yaml`: the stable community rules, replaced on every upgrade.
2. `/etc/falco/falco_rules.local.yaml`: yours, created once and never overwritten.
3. Every `.yaml` file under `/etc/falco/rules.d`.

```yaml
rules_files:
  - /etc/falco/falco_rules.yaml
  - /etc/falco/falco_rules.local.yaml
  - /etc/falco/rules.d
```

Rules come in maturity tiers. Each tier ships as its own file and as its own OCI artifact (a file bundle stored in a container registry, pulled the same way as an image). Only `maturity_stable` loads by default.

| Tier | File and Artifact | Expectation |
| --- | --- | --- |
| `maturity_stable` | `falco_rules.yaml`, artifact `falco-rules` | Low false positives in most environments; the only tier bundled with Falco |
| `maturity_incubating` | `falco-incubating_rules.yaml`, artifact `falco-incubating-rules` | Sound but specific; tune before you page anyone |
| `maturity_sandbox` | `falco-sandbox_rules.yaml`, artifact `falco-sandbox-rules` | Experimental; treat as examples |

List every loaded rule with its description (`falco -l "<rule>"` describes one):

```console
$ falco -L
```

Read the stable file once so you know what can fire. Rules you will meet in the first week include `Terminal shell in container`, `Read sensitive file untrusted`, `Run shell untrusted`, `Drop and execute new binary in container`, `Contact K8S API Server From Container`, `Clear Log Activities`, `Linux Kernel Module Injection Detected`, `PTRACE attached to process`, and `Fileless execution via memfd_create`.

A text alert is one line: time, priority, the rule's output string, then the suggested fields appended as `key=value`. With `json_output: true` (or `-o json_output=true` for one run) the same alert is one JSON object:

```json
{
  "hostname": "node-07",
  "output": "A shell was spawned in a container with an attached terminal | ...",
  "priority": "Notice",
  "rule": "Terminal shell in container",
  "source": "syscall",
  "tags": ["maturity_stable", "container", "shell", "mitre_execution", "T1059"],
  "time": "2026-11-16T09:14:05.478445995Z",
  "output_fields": {
    "container.id": "ee97d9c4186f",
    "container.image.repository": "docker.io/library/nginx",
    "proc.cmdline": "bash",
    "proc.pname": "runc",
    "proc.tty": 34816,
    "user.name": "root"
  }
}
```

- `hostname`: the node, from `FALCO_HOSTNAME` on Kubernetes or the kernel hostname on a host.
- `priority`: one of `Emergency`, `Alert`, `Critical`, `Error`, `Warning`, `Notice`, `Informational`, `Debug`.
- `source`: `syscall` for kernel events, the plugin name for plugin events, `internal` for Falco's own metrics and drop alerts.
- `output_fields`: every `%field` the output string referenced, typed. Falcosidekick templates and Loki labels read these.

Triage in this order:

1. `rule` tells you what fired.
2. `proc.pname` and `proc.cmdline` tell you which process did it.
3. `container.image.repository` tells you where it ran.
4. `tags` tells you which MITRE ATT&CK technique to look up. MITRE ATT&CK is the public catalog of attacker behaviors; `T1059` is its ID for command and scripting interpreters.

## Write Your Own Rules

The stable rules cover generic attacks; your own rules cover what is unexpected in your environment. A rules file is a YAML list of three object kinds:

- A **list** names a set of values.
- A **macro** names a condition fragment you can reuse.
- A **rule** ties a condition to an output and a priority.

Lists may reference earlier lists, macros may reference earlier macros and any list, and rules may reference any macro. This example flags compilers running in production containers:

```yaml
- required_engine_version: 0.57.0                       # <1>

- list: build_tools
  items: [make, cmake, ninja, go, cargo]                  # <2>

- macro: spawned_build_tool
  condition: (evt.type in (execve, execveat) and proc.name in (build_tools))

- rule: Build Tool Executed in Production Container
  desc: >
    A compiler or build driver ran inside a container; production images
    should not carry build tooling.
  condition: >
    spawned_build_tool
    and container
    and not container.image.repository startswith "registry.example.test/ci/"
  output: >
    Build tool ran in container (tool=%proc.name parent=%proc.pname
    cmdline=%proc.cmdline image=%container.image.repository
    pod=%k8s.pod.name ns=%k8s.ns.name)
  priority: WARNING                                       # <3>
  tags: [custom, container, process, mitre_execution]     # <4>
```

- `<1>` Optional. A semantic version of the rules engine (`falco --version` prints yours; Falco 0.45 ships engine 0.63.0). Without it no check runs, and an incompatible rule fails later with a load error.
- `<2>` Values with spaces or parentheses need double quotes inside single quotes: `'"(systemd)"'`.
- `<3>` Case-insensitive. The `priority` key in `falco.yaml` (default `debug`) sets the minimum that is emitted at all.
- `<4>` Free-form, but the community conventions (`maturity_*`, `host`, `container`, `network`, `filesystem`, `process`, `mitre_*`, `T##`) let you select and route by tag later.

### Write the Condition

A condition is a boolean expression over event fields. Start with `evt.type` so the engine evaluates the rule only on the syscalls it cares about; a rule without an event type filter costs CPU on every event. The operators are:

- `=`, `!=`, and the numeric comparisons.
- `contains`, `icontains`, and `bcontains` for substrings.
- `startswith`, `bstartswith`, and `endswith`.
- `glob` and `iglob` for shell patterns.
- `pmatch` for a path prefix against a set of directories.
- `in` and `intersects` for sets.
- `exists`.
- `regex`, a full match against an RE2 pattern (the regular expression syntax from Google's RE2 library). It is slow, so use it last.

Join comparisons with `and`, `or`, and `not`, and put parentheses around anything with mixed operators.

Since Falco 0.44 the string operators accept a modifier: `proc.cmdline contains anyof (curl, wget)` matches either, `allof` requires every value, `oneof` exactly one. Transformers rewrite a field before comparison: `tolower(proc.name) = bash`, `basename(fd.name) = passwd`, `len(proc.cmdline) > 4096`, and `proc.name = val(proc.pname)` compares two fields.

The macros you reuse most from the stable file: `container` (not on the host), `spawned_process` (`execve` or `execveat`), `open_write`, `open_read`, `shell_procs`, `outbound`, `proc_name_exists`, `sensitive_files`, and `never_true` (a hook that custom files override).

### Validate and Test a Rules File

Check a rules file before you load it. `falco -V` validates only the files you name, so a file that uses macros or lists from the stable rules (this one uses `container`) needs the stable file named first. Validating a file on its own works only when it is self-contained. `falco --dry-run` loads the whole configured collection and all rules without processing an event.

```console
$ falco -V /etc/falco/falco_rules.yaml -V /etc/falco/rules.d/build_tools.yaml
```

Run with one extra rules file for a timed test (`-M 60` stops after 60 seconds):

```console
$ sudo falco -r /etc/falco/falco_rules.yaml -r ./build_tools.yaml -M 60
```

### Choose Output Fields

Print every field you can use in a condition or an output:

```console
$ falco --list
```

Anything it prints works as `%field` in an output string and lands in `output_fields` in JSON. The ones you will use in almost every rule:

| Field | Content |
| --- | --- |
| `proc.name`, `proc.pname`, `proc.cmdline`, `proc.exepath`, `proc.tty` | Process, parent, command line, resolved executable, controlling terminal (0 means none) |
| `user.name`, `user.uid`, `user.loginuid` | Effective user; login UID survives `sudo` |
| `fd.name`, `fd.directory`, `fd.sip`, `fd.sport`, `fd.rip`, `fd.rport`, `fd.l4proto` | File path and directory; socket endpoints and protocol |
| `container.id`, `container.name`, `container.image.repository`, `container.image.tag`, `container.privileged` | Container metadata; `container.id` is `host` outside a container |
| `k8s.ns.name`, `k8s.pod.name`, `k8s.pod.labels` | Pod metadata from the runtime; deployment and service fields need the `k8smeta` plugin |
| `evt.type`, `evt.time`, `evt.args`, `evt.arg.flags`, `evt.res` | Event type, timestamp, raw arguments, one argument, return value |

Append fields to every rule's output without editing rules, from `falco.yaml`:

```yaml
append_output:
  - suggested_output: true                   # <1>
  - match:
      source: syscall
    extra_output: "node=%evt.hostname"       # <2>
    extra_fields: [proc.exepath]             # <3>
```

- `<1>` Default. Adds the fields each rule author marked as suggested.
- `<2>` Text appended to the formatted output line.
- `<3>` Fields added only to `output_fields` in JSON.

### Declare Exceptions

An **exception** is a structured allowlist declared by the rule author. It names the fields and comparison operators that make a legitimate exclusion, so later files can add values without touching the condition.

```yaml
- rule: Write below binary dir
  desc: an attempt to write to any file below a set of binary directories
  condition: >
    open_write and bin_dir and not package_mgmt_procs
  output: "File below a known binary directory opened for writing (file=%fd.name command=%proc.cmdline)"
  priority: ERROR
  exceptions:
    - name: proc_writer
      fields: [proc.name, fd.directory]      # <1>
      comps: [=, =]                           # <2>
      values:
        - [my-custom-yum, /usr/bin]           # <3>
```

- `<1>` One or more fields that identify a legitimate writer.
- `<2>` One operator per field; omitted, every operator defaults to `=`. With a single field and `in`, `pmatch`, or `intersects`, `values` is a flat list.
- `<3>` Tuples, one per field. Each tuple becomes `and not (proc.name=my-custom-yum and fd.directory=/usr/bin)`.

Declare `fields` and `comps` with no `values` to leave a hook that site-specific files fill in later. [Tune Out Noise](#tune-out-noise) shows how to fill it.

## Tune Out Noise

An untuned Falco on a busy cluster emits thousands of true but uninteresting alerts a day, and the team stops reading them. Tuning means you make exclusions explicit in files you own. Never edit `falco_rules.yaml`, because the next upgrade replaces it.

Tuning works through the order of `rules_files`. A later file may redefine a list, macro, or rule from an earlier one, and the `override` key says which parts to append to and which to replace:

- `append` is valid for a rule's `condition`, `output`, `desc`, `tags`, and `exceptions`.
- `replace` is valid for those plus `priority`, `enabled`, `warn_evttypes`, and `skip-if-unknown-filter`.
- The two cannot be combined on one key.
- Lists take `items: append` or `items: replace`; macros take `condition`.

Put each of the following in a file under `/etc/falco/rules.d` (or in the chart's `customRules`) so it loads after the stable file.

Add values to an exception the upstream rule declared:

```yaml
- rule: Write below binary dir
  exceptions:
    - name: proc_writer
      values:
        - [apk, /usr/lib/alpine]
        - [npm, /usr/node/bin]
  override:
    exceptions: append
```

Fill one of the hook macros (named `user_known_*` or `user_expected_*`) that the stable file defines as `never_true`:

```yaml
- macro: user_expected_terminal_shell_in_container_conditions
  condition: (container.image.repository startswith "registry.example.test/debug/")
  override:
    condition: replace
```

Narrow a rule's condition and keep everything else:

```yaml
- rule: Contact K8S API Server From Container
  condition: and not k8s.ns.name in (argocd, flux-system)
  override:
    condition: append
```

Turn a rule off, or lower its priority with `priority: INFORMATIONAL` and `override: {priority: replace}`:

```yaml
- rule: Read sensitive file untrusted
  enabled: false
  override:
    enabled: replace
```

:::caution
Appending a condition pastes text onto the original. If the original mixes `and` and `or` without parentheses, `and not ...` binds to the last clause only and your exclusion silently applies to a fraction of cases. Read the upstream condition first, and prefer exceptions or macro replacement where they exist.
:::

Tune in a loop until the alert count is small enough to read:

1. Run for a week with `json_output: true` and ship every alert to a log store.
2. Count alerts by `rule`, then by `container.image.repository` within the top rule.
3. For each top pair, decide which case it is: expected (add an exception or macro value), a misconfigured workload (fix the workload), or a real finding (route it).
4. Reload and repeat until one person can read the daily count.

Falco reloads rules when `watch_config_files` is `true` (the default) and a file under `rules_files` changes. Force a reload by hand:

```console
$ sudo kill -HUP "$(pidof falco)"
```

Disable or enable rules by name or tag for one run without touching files:

```console
$ sudo falco -o "rules[].disable.rule=Terminal shell in container" -o "rules[].enable.tag=network"
```

The `rule_matching` key defaults to `first`: the first matching rule wins and later rules never see the event. Set `all` when two rules overlap on purpose and you want both alerts, and measure CPU after you do.

## Route Alerts With Falcosidekick

An alert nobody reads detects nothing, so the next job is getting alerts to people and systems. **Falcosidekick** is a small HTTP daemon that receives Falco alerts and forwards each one to any of more than 50 destinations: chat, pagers, log stores, queues, object storage, and a response engine. It listens on port 2801 and takes JSON from Falco's `http_output`. You configure it with a YAML file or with environment variables, where the variable name is the YAML path in upper case with underscores (`slack.webhookurl` is `SLACK_WEBHOOKURL`). Variables override the file.

:::note
Falcosidekick 2.35.1 is the stable release this manual follows. A 3.0.0 beta (3.0.0-beta.1, published 2026-11-12) has a different configuration schema (snake\_case keys under `outputs:`, `/livez` and `/readyz` endpoints) that is not compatible with 2.x configuration. Check the version before you copy any config block.
:::

On a host, point Falco at Falcosidekick in `falco.yaml` (JSON output is mandatory):

```yaml
json_output: true
json_include_output_property: true
http_output:
  enabled: true
  url: "http://localhost:2801/"
```

On Kubernetes, let the chart connect both ends. Every `helm upgrade` in this manual passes the pinned chart version and your `values.yaml`. Helm reuses a release's previous values only when you supply no new values, so an upgrade with `--set` alone resets your earlier driver and collector choices and can select a newer chart. To keep a feature, add its keys to `values.yaml`; use `--set` on top of the file only for a one-off experiment:

```console
$ helm upgrade --install falco falcosecurity/falco --version 9.2.2 -n falco -f values.yaml --set tty=true --set falcosidekick.enabled=true --set falcosidekick.webui.enabled=true
```

The web UI then answers on `svc/falco-falcosidekick-ui` port 2802. Its default login is `admin` with password `admin`. Change it before anyone else can reach the UI: set `falcosidekick.webui.user` in the format `<login>:<password>`, or name a Secret in `falcosidekick.webui.existingSecret`.

Every Falcosidekick value is reachable from the Falco chart under the `falcosidekick.` prefix, so an output is one `--set` on `falcosidekick.config.<output>.<key>`. An output turns on when its primary key is non-empty. A `minimumpriority` on any output filters what it receives; the order is `emergency`, `alert`, `critical`, `error`, `warning`, `notice`, `informational`, `debug`, and the empty default means everything.

The blocks below are the outputs most teams start with.

Slack:

```yaml
slack:
  webhookurl: "https://hooks.slack.com/services/<path>"   # <1>
  channel: "#security-alerts"
  outputformat: "all"                                     # <2>
  minimumpriority: "warning"
  messageformat: 'Rule *{{ .Rule }}* fired in *{{ index .OutputFields "k8s.ns.name" }}*'   # <3>
```

- `<1>` Keep the webhook in a Secret, not in a values file in git.
- `<2>` `all` sends text plus a field table, `text` the output line only, `fields` the table only.
- `<3>` A Go template over the alert: `.Rule`, `.Priority`, `.Output`, `.Time`, and `.OutputFields`.

Any HTTP receiver, including your own automation (the body is the Falco JSON alert unchanged):

```yaml
webhook:
  address: "https://hooks.example.test/falco"
  method: "POST"
  customHeaders:
    Authorization: "Bearer <token>"
  minimumpriority: "notice"
```

[Prometheus](/docs/prometheus/) needs no output block: Falcosidekick always exposes `/metrics` with counters of events by rule, priority, and source. `prometheus.extralabels` adds output fields as labels. The chart can also create a ServiceMonitor (the Prometheus Operator resource that tells Prometheus what to scrape):

```console
$ helm upgrade --install falco falcosecurity/falco --version 9.2.2 -n falco -f values.yaml --set falcosidekick.enabled=true --set falcosidekick.serviceMonitor.enabled=true --set falcosidekick.config.prometheus.extralabels=k8s.ns.name
```

Loki, the log store covered in [the Observability manual](/docs/observability/):

```yaml
loki:
  hostport: "http://loki.observability.svc:3100"        # <1>
  endpoint: "/loki/api/v1/push"
  tenant: "security"                                    # <2>
  format: "json"                                        # <3>
  extralabels: "k8s.ns.name,k8s.pod.name"               # <4>
```

- `<1>` Scheme, host, and port; Falcosidekick appends `endpoint`.
- `<2>` Sent as the tenant header when set; leave empty for single-tenant Loki.
- `<3>` `text` (default) sends the output line as the log body, `json` the whole alert.
- `<4>` Labels in addition to `rule`, `source`, `priority`, `tags`, and your `customfields`. Keep the set small; every distinct value is a Loki stream.

A top-level `customfields` map (for example `cluster: edge-03`) is added to every alert as it passes through.

Check that Falcosidekick is up with `curl http://localhost:2801/healthz`. On Kubernetes, run `kubectl port-forward -n falco svc/falco-falcosidekick 2801:2801` first so that `localhost:2801` reaches it. Then send a synthetic alert to every enabled output:

```console
$ curl -s -X POST -H "Content-Type: application/json" http://localhost:2801/test
```

## Prove Detection Works End to End

Before anyone depends on the alerts, prove they arrive. If you have never seen a rule fire, you cannot trust it. **event-generator** (v0.13.0, which requires Falco 0.44 or newer) performs the suspicious actions the stable rules detect, so you can prove the whole path: driver, rules, Falco output, Falcosidekick, destination. It writes under `/bin`, `/etc`, and `/dev` to do so.

:::caution
`event-generator run` changes files on the host it runs on. Run it inside a container or on a disposable node, never on a production host, and never with `--loop` left unattended.
:::

Run the actions that map to the stable rules, inside a container (`event-generator list --all` prints every action):

```console
$ docker run -it --rm falcosecurity/event-generator run
```

Run one action by name (the argument is a regular expression):

```console
$ docker run -it --rm falcosecurity/event-generator run syscall.WriteBelowEtc
```

Run it on a cluster as a one-shot Job, then `helm uninstall` it when the test is over:

```console
$ helm install event-generator falcosecurity/event-generator --namespace event-generator --create-namespace --set config.loop=false --set config.actions=""
```

The `test` subcommand goes one step further. It runs each action and checks that a running Falco posted the matching alert to an HTTP server the tool hosts on `localhost:8080` (change it with `--http-server-address`). Point Falco's `http_output.url` at `http://localhost:8080/` first, then run:

```console
$ sudo event-generator test syscall
```

Actions you will reach for by name: `syscall.WriteBelowEtc`, `syscall.ReadSensitiveFileUntrusted`, `syscall.RunShellUntrusted`, `syscall.ChangeThreadNamespace`, `syscall.LaunchSuspiciousNetworkToolInContainer`, and `syscall.NonSudoSetuid`. To test a custom rule, perform the real action in a scratch Pod (`kubectl run --rm -it --image=alpine --restart=Never`) while you watch the Falco logs on that node.

## Respond Automatically With Falco Talon

Once detection and routing are proven, some alerts deserve an automatic response, such as isolating a Pod that opened a reverse shell (a shell that connects out to an attacker's machine). **Falco Talon** is the response engine in the Falco ecosystem. It receives alerts from Falcosidekick, matches them against its own rules, and runs **actionners** (its name for response actions) such as `kubernetes:terminate`, `kubernetes:label`, `kubernetes:networkpolicy`, `kubernetes:exec`, and `kubernetes:log`. It is an incubating project (latest release v0.3.0). Run it in `dry_run` mode first, and keep its service account scoped to the namespaces it may touch.

Install it beside Falco:

```console
$ helm install falco-talon falcosecurity/falco-talon -n falco --create-namespace
```

Connect Falcosidekick to it:

```console
$ helm upgrade --install falco falcosecurity/falco --version 9.2.2 -n falco -f values.yaml --set tty=true --set falcosidekick.enabled=true --set falcosidekick.config.talon.address=http://falco-talon:2803
```

A Talon rules file has two block kinds: reusable `action` blocks, and `rule` blocks that match Falco alerts and run actions in order.

```yaml
- action: Terminate Pod
  actionner: kubernetes:terminate
  parameters:
    ignore_daemonsets: false
    ignore_statefulsets: true

- action: Apply workload egress policy
  actionner: kubernetes:networkpolicy
  parameters:
    allow_cidr:
      - "10.0.0.0/8"

- rule: Suspicious outbound connection
  match:
    rules:                                           # <1>
      - Unexpected outbound connection destination
  actions:
    - action: Get last logs
      actionner: kubernetes:log
      parameters:
        tail_lines: 10
    - action: Apply workload egress policy
      ignore_errors: true                            # <2>
    - action: Terminate Pod
      parameters:
        grace_period_seconds: 2
```

- `<1>` Falco rule names; a match on any one of them triggers the rule. `match` also takes `priority` (`>=Critical`), `tags`, and `output_fields` comparisons.
- `<2>` Keep going if this action fails. A rule-level `dry_run: true` logs what would happen without doing it.

Talon reads parameter keys exactly as each actionner declares them (`ignore_daemonsets`, `allow_cidr`, `grace_period_seconds`), so a misspelled key does not configure the protection you meant. Check the parameter names for your Talon release and inspect the dry-run result before you enable actions.

The `kubernetes:networkpolicy` action creates or updates an egress policy that selects pods by the owning workload's labels, so it can affect other replicas as well as the triggering Pod. It needs a network plugin that enforces NetworkPolicy, and it does not override permissions that other policies grant, because policies combine additively. Inspect the selected pods and the effective policies, and test the connections you expect to be blocked and permitted, before you rely on it for containment.

:::caution
`kubernetes:terminate` deletes the Pod and `kubernetes:networkpolicy` changes live traffic. A noisy Falco rule wired to either one causes an outage you created yourself. Route only tuned, high-priority rules into Talon, and start with `kubernetes:label` and `kubernetes:log` so the first incidents produce evidence rather than damage.
:::

## Run Without Internet Access

An air-gapped cluster (one with no route to the internet) still needs packages, drivers, rules, and somewhere to send alerts. Falco reaches out in four places: the package or image pull, the kernel module download, the rules artifact pull by `falcoctl`, and the Falcosidekick outputs. Each has an offline path.

### Mirror Packages and Images

Download the package or tarball on the connected side from `https://download.falco.org/packages/` and carry it across with its checksum. For Kubernetes, mirror these images at the chart's `appVersion` and image tags into an internal registry (the [Harbor manual](/docs/harbor/) covers running one):

- `falcosecurity/falco`
- `falcosecurity/falco-driver-loader`
- `falcosecurity/falcoctl`
- `falcosecurity/falcosidekick`, if enabled

Point the chart at the mirror:

```console
$ helm upgrade --install falco falcosecurity/falco --version 9.2.2 -n falco -f values.yaml --set image.registry=registry.example.test --set driver.loader.initContainer.image.registry=registry.example.test --set falcoctl.image.registry=registry.example.test
```

### Provide the Driver Offline

Prefer the modern eBPF probe: it is inside the binary and nothing needs to be downloaded. If a node needs the kernel module, download the `.ko` for every kernel release in the fleet from `https://download.falco.org/driver/<driver-version>/<arch>/` on the connected side; the driver version comes from `falco --version`. Then do one of two things:

- Serve the files from an internal web server with the same path layout and set `FALCOCTL_DRIVER_REPOS` to it.
- Copy the module to `~/.falco/` on the node and install with downloads off.

For the second option, install from the local copy with downloads and builds off, then confirm with `lsmod | grep falco`:

```console
$ sudo falcoctl driver install --download=false --compile=false
```

### Mirror the Rules

Rules are OCI artifacts, so you mirror them like images. On the connected side, pull the ones you need:

```console
$ falcoctl registry pull ghcr.io/falcosecurity/rules/falco-rules:5.2.0
```

Push them into the internal registry:

```console
$ falcoctl registry push --type rulesfile --version 5.2.0 registry.example.test/falco/falco-rules:5.2.0 falco-rules-5.2.0.tar.gz
```

`falcoctl` finds artifacts through an index, a YAML list that maps short names to registry locations. Write an index that names the internal copies, in the same format the public index uses:

```yaml
- name: falco-rules
  type: rulesfile
  registry: registry.example.test
  repository: falco/falco-rules
  description: Stable Falco rules, internal mirror
  license: Apache-2.0
  maintainers:
    - name: Platform Team
      email: platform@example.test
```

Register the index from a local file (the `file://` backend) or an internal HTTPS server:

```console
$ sudo falcoctl index add internal file:///etc/falcoctl/internal-index.yaml
```

Install the rules from the internal index:

```console
$ sudo falcoctl artifact install falco-rules:5.2.0 --rulesfiles-dir /etc/falco
```

To have a new push to the internal registry reach every host without a redeploy, run `falcoctl artifact follow falco-rules:5 --every 6h` instead of a one-time install.

On Kubernetes, replace the public index and references in the chart values. `falcoctl.config.indexes` takes the internal index name and URL, and `falcoctl.config.artifact.install.refs` and `falcoctl.config.artifact.follow.refs` take the artifact references. Or turn `falcoctl` off entirely and ship rules as a ConfigMap through `customRules` (a map of file names to YAML content), loading only `rules.d`:

```console
$ helm upgrade --install falco falcosecurity/falco --version 9.2.2 -n falco -f values.yaml -f custom-rules.yaml --set falcoctl.artifact.install.enabled=false --set falcoctl.artifact.follow.enabled=false --set "falco.rules_files={/etc/falco/rules.d}"
```

:::note
The `falcoctl-artifact-follow` sidecar checks `http://localhost:8765/versions` on the Falco container to confirm a new ruleset is compatible before installing it. That check is local and works offline.
:::

### Send Alerts to Internal Destinations

Falcosidekick needs no internet of its own. Point it at an internal Loki, Alertmanager, webhook, or mail relay, never at public chat endpoints that cannot be reached. Falco's own `http_output` can also target an internal collector directly if you do not need Falcosidekick to forward to several destinations.

## Upgrade Falco Without Losing Your Changes

Falco is pre-1.0 and renames or removes options between minor releases, so treat every upgrade as a change you test. What survives an upgrade depends on where you put your changes:

- `/etc/falco/falco_rules.yaml` is replaced by the new stable rules.
- `/etc/falco/falco_rules.local.yaml` and the files under `/etc/falco/rules.d` are yours and are kept.
- `falco.yaml` reads extra configuration from every file under `/etc/falco/config.d` (the `config_files` key). Those files are merged after `falco.yaml`: a scalar key replaces the default, and a list key is appended to.

Keep your settings in a drop-in file such as `/etc/falco/config.d/10-site.yaml` instead of editing `falco.yaml`, so a new default `falco.yaml` does not hide them:

```yaml
json_output: true
http_output:
  enabled: true
  url: "http://localhost:2801/"
```

Upgrade in this order:

1. Read the release notes and the `CHANGELOG.md` for every version you skip, and look for removed keys and drivers.
2. Check the ruleset's declared `required_engine_version` and plugin requirements against the new versions (`falco --version` prints the engine version), and pin a compatible artifact release. The artifact's major version does not need to equal the engine's.
3. Upgrade the package, or run `helm upgrade` with the new chart version on Kubernetes.
4. Prove the configuration and rules load with `falco --dry-run`.
5. Watch the health endpoint and run `event-generator` as in [Prove Detection Works End to End](#prove-detection-works-end-to-end).

Load the new configuration and rules without processing events:

```console
$ sudo falco --dry-run
```

If you run the kernel module, unload the module from the earlier version before you start the new one, as [Driver Fails to Load](#driver-fails-to-load) describes.

## Performance and Dropped Events

A Falco that cannot keep up misses events without failing, so measure its load before you trust a quiet dashboard. The syscall source processes its stream on one thread: that thread drains every ring buffer and evaluates every syscall rule, so syscall processing cannot use more than one CPU and falls behind when the event rate per CPU climbs. Other event sources, such as plugin sources, run on separate processing threads. When the kernel cannot place an event because a buffer is full, the kernel drops the event and Falco never sees it. That means a missed detection, and missing fields on later events.

Falco reports drops two ways. The default `syscall_event_drops` block emits an internal alert whenever drops in the last second exceed a threshold:

```yaml
syscall_event_drops:
  threshold: .1             # <1>
  actions:
    - log
    - alert                 # <2>
  rate: .03333              # <3>
  max_burst: 1
```

- `<1>` Fraction of events dropped in the last second that triggers the actions. `0` alerts on any drop.
- `<2>` `ignore`, `log`, `alert`, or `exit`. The alert is the rule `Falco internal: syscall event drop` with `n_drops` and `n_evts` in its output; it needs `priority: debug` in `falco.yaml` to be emitted.
- `<3>` A token bucket limits how often the message repeats. `rate` is the number of messages allowed per second (`.03333` is one every 30 seconds), and `max_burst` is how many unused messages can be saved up for a burst.

The second way is the metrics snapshot. Graph this one:

```yaml
metrics:
  enabled: true
  interval: 15m
  output_rule: true                        # <1>
  resource_utilization_enabled: true
  state_counters_enabled: true
  kernel_event_counters_enabled: true      # <2>
  libbpf_stats_enabled: true
webserver:
  enabled: true
  listen_port: 8765
  prometheus_metrics_enabled: true         # <3>
```

- `<1>` Emit the snapshot as the rule `Falco internal: metrics snapshot` (needs `priority` at `info` or lower).
- `<2>` Adds `scap.n_evts`, `scap.n_drops`, `scap.n_drops_perc`, and per-category drop counters.
- `<3>` Serve the same numbers in Prometheus format on `/metrics`.

Read the Prometheus endpoint:

```console
$ curl -s http://127.0.0.1:8765/metrics | grep -E "falcosecurity_scap_n_(evts|drops)_total|cpu_usage_ratio|memory_rss"
```

The metrics to watch:

| Metric | Meaning |
| --- | --- |
| `falcosecurity_scap_n_evts_total`, `falcosecurity_scap_n_drops_total` | Events seen and dropped; their ratio is your drop rate |
| `falcosecurity_falco_cpu_usage_ratio` | Fraction of one CPU Falco uses |
| `falcosecurity_falco_memory_rss_bytes` | Resident memory |
| `falcosecurity_falco_rules_matches_total` | Matches, by rule |
| `falcosecurity_falco_outputs_queue_num_drops_total` | Alerts lost because the output side is too slow, not the kernel side |

On Kubernetes, expose and scrape them through the chart:

```console
$ helm upgrade --install falco falcosecurity/falco --version 9.2.2 -n falco -f values.yaml --set metrics.enabled=true --set falco.webserver.prometheus_metrics_enabled=true --set serviceMonitor.create=true
```

The project's troubleshooting guide gives these rules of thumb:

- Under about 1,500 kernel events per second per CPU should not be a problem.
- Above 3,000 per second per CPU is hard to keep up with.
- 1 to 2 percent of events dropped on a small subset of busy servers is acceptable.

Divide by `falco.host_num_cpus` before you compare nodes of different sizes.

Tune in this order:

1. Raise the buffer. For the modern probe the guide suggests `engine.modern_ebpf.buf_size_preset` of 6 or 7 (32 MB or 64 MB per buffer) with `cpus_for_each_buffer` of 4 or 6, so fewer, larger buffers absorb bursts. For `kmod`, use a preset of 5 or 6. Each step doubles memory per buffer; raise the container memory limit to match. `falco --page-size` prints the page size a preset must exceed twice over.
2. Cut the syscall set. Falco already traces only what loaded rules need; `base_syscalls.repair: true` adds the minimum needed to keep process state consistent and nothing more.
3. Drop failed exits in the kernel with `drop_failed_exit: true` if your rules never match on failures.
4. Audit rules. A rule without an `evt.type` filter, a `regex`, or a long `contains` chain on `proc.cmdline` costs CPU on every event.
5. Remove plugins you do not use. Metadata extraction and parsing plugins add work to the sources they enrich, including the syscall thread. Measure the busy source, its rules and plugin work before you decide what to remove.

See which syscalls your current rules make Falco trace:

```console
$ sudo falco -o "log_level=debug" -o "log_stderr=true" --dry-run 2>&1 | grep -i syscall
```

Set resource limits. The chart defaults to a request of 100m CPU and 512 Mi and a limit of 1000m and 1024 Mi. A node with many CPUs and large buffers needs the memory limit raised. Otherwise the OOM (out of memory) killer restarts Falco, and you lose its process state and the events during the restart.

## Failure Modes and Fixes

Each entry below starts from what you see, lists the likely causes in order, gives the command that tells them apart, and then the fix.

### Driver Fails to Load

Symptom: Falco exits during startup right after loading the configuration, before any rule output, or the DaemonSet Pod's `falco-driver-loader` init container fails.

Read the loader's own log on Kubernetes:

```console
$ kubectl logs -n falco <pod> -c falco-driver-loader
```

Confirm the kernel supports the modern probe (BTF present):

```console
$ ls /sys/kernel/btf/vmlinux
```

Causes and fixes:

- BTF is missing, or `bpf()` is blocked by SELinux or seccomp. Switch to the kernel module (`driver.kind=kmod` on the chart, `engine.kind: kmod` on a host) and install headers for the exact `uname -r`.
- The module download fails because the kernel release is not in the public driver index. Build locally with DKMS, or point `FALCOCTL_DRIVER_REPOS` at a mirror that has it.
- The log shows a long dump of eBPF instructions. That is a verifier failure (the kernel refused the probe program). Record `uname -r` and report it to the project, then fall back to `kmod`.
- A stale module from an earlier version is still loaded. Unload it with `sudo rmmod falco` before upgrading or switching drivers.

### Falco Runs but Never Alerts

Symptom: Falco runs, the log says rules loaded, and nothing ever fires, not even `event-generator`.

Confirm the engine opened a driver and is counting events:

```console
$ curl -s http://127.0.0.1:8765/metrics | grep falcosecurity_scap_n_evts_total
```

Causes and fixes:

- The counter stays at zero and `engine.kind` is `nodriver`. A plugin-only configuration was copied onto a node that needs syscalls. Set the right driver.
- The counter rises but no alert appears. The rules are loaded but every candidate is excluded or discarded. Check `priority` in `falco.yaml` (alerts below it are discarded). Check that an output channel is enabled (`stdout_output.enabled`, or `http_output.url` reachable). Check for `rules[].disable` overrides and `enabled: false` replacements in `rules.d`.

`falco --support` prints the effective configuration and the rules files in use.

### Alerts Do Not Reach Slack or Another Destination

Symptom: Falco logs show alerts, but nothing arrives in the chat channel, log store, or webhook that Falcosidekick should feed.

On Kubernetes, first forward the Falcosidekick port to your machine (leave it running in another terminal):

```console
$ kubectl port-forward -n falco svc/falco-falcosidekick 2801:2801
```

Send a synthetic alert straight to Falcosidekick. The result tells you which half of the path is broken:

```console
$ curl -s -X POST -H "Content-Type: application/json" http://localhost:2801/test
```

Causes and fixes:

- The test alert arrives at the destination. Falcosidekick works, so Falco is not sending to it. Check that `json_output` is `true`, that `http_output.enabled` is `true`, and that `http_output.url` points at Falcosidekick on port 2801. A rising `falcosecurity_falco_outputs_queue_num_drops_total` means Falco cannot send fast enough.
- The test alert does not arrive. Read the Falcosidekick log (`kubectl logs -n falco deploy/falco-falcosidekick` on Kubernetes). Falcosidekick logs the result of each send, and a failed send logs an error that names the output. Fix the webhook URL, token, or network path for that output. On an air-gapped network, a public chat endpoint can never answer; see [Send Alerts to Internal Destinations](#send-alerts-to-internal-destinations).
- Only some alerts arrive. The output's `minimumpriority` filters out lower priorities. Lower it, or raise the rule's priority.

### Too Many Alerts to Read

Symptom: thousands of alerts an hour, mostly the same three rules.

Count by rule from JSON output (this needs `json_output: true`):

```console
$ journalctl -u falco-modern-bpf.service -o cat --since -1h | jq -r '.rule' | sort | uniq -c | sort -rn | head
```

Then count by image within the loudest rule: select on `.rule` and print `.output_fields["container.image.repository"]`.

Fix with the [Tune Out Noise](#tune-out-noise) patterns, most specific first: exception values, then the `user_known_*` and `user_expected_*` hook macros, then a `condition: append`. Use `enabled: false` only for rules that do not apply to your environment at all. While you tune, raise `minimumpriority` on the Falcosidekick outputs that page people.

### A Custom Rule Never Fires

Symptom: a custom rule validates, loads, and never alerts on the action it describes.

Validate the file together with the stable rules it depends on, and read every warning, not only errors:

```console
$ falco -V /etc/falco/falco_rules.yaml -V ./rules.d/build_tools.yaml
```

Check that the rule is loaded and not shadowed:

```console
$ falco -l "Build Tool Executed in Production Container"
```

Common causes, most frequent first:

1. The condition selects the wrong event type, for example `execve` but not `execveat`, or its other comparisons do not match the observed event.
2. `rule_matching: first` let an earlier rule claim the event.
3. The file loads before `falco_rules.yaml`, so a later definition replaced yours.
4. The rule's priority is below the `priority` key in `falco.yaml`.
5. The field is empty on this kernel or runtime. Compare `falco --list` against what the alert contained.
6. The process never ran `execve` because it was a shell built-in.

Test against a known trigger with `falco -r <rules> -r <yours> -o json_output=true -M 120`.

### Falco Reports Dropped Events

Symptom: alerts named `Falco internal: syscall event drop`, or `scap.n_drops_perc` climbing in the metrics snapshot, often paired with `<NA>` (not available) in `proc.pname` and `container.image.repository`.

Measure first:

```console
$ curl -s http://127.0.0.1:8765/metrics | grep -E "n_drops_total|n_evts_total|host_num_cpus"
```

Then work through the [Performance and Dropped Events](#performance-and-dropped-events) steps: larger buffers, fewer buffers, `base_syscalls.repair`, `drop_failed_exit`, leaner rules, fewer plugins. If the minimal configuration still drops on a given node class, that node is too busy for syscall capture. Either accept and document a drop rate, or exclude the node.

Test your drop handling without real load:

```console
$ sudo falco -o syscall_event_drops.simulate_drops=true -M 30
```

### Container Exits Immediately Under Compose

Symptom: `docker compose up` starts the container and it exits within seconds, with a `bpf()` error in `docker compose logs falco`.

One cause is a capability list that cannot load the modern eBPF probe. The probe needs `CAP_BPF` and `CAP_PERFMON`, and the Compose file drops every capability first. Check that `cap_add` in `compose.yaml` holds `SYS_ADMIN`, or both `BPF` and `PERFMON`, as in [With Docker Compose](#with-docker-compose), then restart. A second cause is a kernel without BTF. Confirm with `ls /sys/kernel/btf/vmlinux` as in [Driver Fails to Load](#driver-fails-to-load), and fall back to the kernel module on the host instead of the container, since the container image has no `kmod` path.

A tracefs mount at the wrong path does not stop the container. Falco keeps running without TOCTOU mitigation. Check which path the host uses, and match the volume mount in `compose.yaml` to it:

```console
$ mount | grep tracefs
```

### Falco Pods Restart in a Loop

Symptom: Falco Pods show `CrashLoopBackOff` and restart on some or all nodes.

Find which container is failing and whether it was `OOMKilled`:

```console
$ kubectl describe pod -n falco <pod>
```

Read the previous run of the main container (use `-c falcoctl-artifact-install` if the init containers are the problem):

```console
$ kubectl logs -n falco <pod> -c falco --previous
```

Each usual cause shows as one line in the log or the Pod description:

- `OOMKilled`: raise `resources.limits.memory` or lower `buf_size_preset`. The default 1 Gi limit is not enough for large buffers on many-core nodes.
- A rules load error: a `customRules` file with a YAML or schema fault, or a `falco-rules` artifact newer than the engine. Pin `falcoctl.config.artifact.install.refs` to a release whose declared `required_engine_version` the installed engine satisfies.
- The driver loader fails on a subset of nodes: those nodes run a different kernel. Compare `uname -r`.
- The `falcoctl-artifact-install` init container times out: there is no route to `ghcr.io`. See [Run Without Internet Access](#run-without-internet-access).
- Alerts show `<NA>` in every `container.*` field: the runtime socket is not where the chart expects. The chart's default `collectors.containerEngine.engines.cri.sockets` list covers containerd, CRI-O, and k3s at their standard paths; add the path your runtime uses if it differs.

## Quick Reference

| Task | Command or Key |
| --- | --- |
| Version and engine version | `falco --version` |
| Validate rules; load without running | `falco -V <dependency> -V <file>`; `falco --dry-run` |
| List rules; describe one | `falco -L`; `falco -l "<rule>"` |
| List fields, events, ignored syscalls | `falco --list`, `falco --list-events`, `falco -i` |
| Override a config key once | `falco -o key.subkey=value` |
| Extra rules file, timed run | `falco -r <file> -M <seconds>` |
| Support bundle; page size | `falco --support`; `falco --page-size` |
| Reload rules by hand | `sudo kill -HUP "$(pidof falco)"` |
| Health; metrics | `curl http://127.0.0.1:8765/healthz`; `/metrics` with `webserver.prometheus_metrics_enabled: true` |
| Driver config, install, env | `falcoctl driver config --type <kind>`, `falcoctl driver install`, `falcoctl driver printenv` |
| Rules index and artifacts | `falcoctl index add <name> <url>`, `falcoctl artifact install <ref>`, `falcoctl artifact follow <ref>` |
| Mirror a rules artifact | `falcoctl registry pull <ref>`, `falcoctl registry push --type rulesfile --version <v> <ref> <file>` |
| Host units | `falco-modern-bpf.service`, `falco-kmod.service`, `falcoctl-artifact-follow.service` |
| Your settings that survive upgrades | `/etc/falco/config.d/*.yaml`, `falco_rules.local.yaml`, `rules.d/*.yaml` |
| Helm install | `helm install falco falcosecurity/falco --version 9.2.2 -n falco --create-namespace -f values.yaml` |
| Compose lab | `docker compose up -d`; health at `docker compose exec falco curl -sf http://127.0.0.1:8765/healthz` |
| Helm driver pin | `--set driver.kind=modern_ebpf` or `kmod` |
| Helm Falcosidekick | `--set falcosidekick.enabled=true --set falcosidekick.config.<output>.<key>=<value>` |
| Falcosidekick UI login | `falcosidekick.webui.user: "<login>:<password>"` (default `admin:admin`) |
| Helm custom rules; offline | `-f values.yaml` with `customRules:`; `--set falcoctl.artifact.install.enabled=false --set falcoctl.artifact.follow.enabled=false` |
| Node logs | `kubectl logs -n falco -l app.kubernetes.io/name=falco -c falco` |
| Rules load order | `falco_rules.yaml`, then `falco_rules.local.yaml`, then `rules.d/*.yaml` |
| Override keys | `override: {condition: append}`, `override: {enabled: replace}`, `override: {exceptions: append}` |
| Priorities, high to low | `EMERGENCY ALERT CRITICAL ERROR WARNING NOTICE INFORMATIONAL DEBUG` |
| Generate test events | `docker run -it --rm falcosecurity/event-generator run` |
| Falcosidekick health and test | `curl http://localhost:2801/healthz`; `curl -X POST http://localhost:2801/test` |
| Internal rule names | `Falco internal: syscall event drop`; `Falco internal: metrics snapshot` |

## Sources

- [https://falco.org/docs/](https://falco.org/docs/) (Falco documentation: setup, rules, outputs, metrics, and CLI reference pages)
- [https://falco.org/docs/concepts/event-sources/kernel/](https://falco.org/docs/concepts/event-sources/kernel/) (drivers, kernel requirements, capabilities for the modern probe)
- [https://falco.org/docs/setup/kubernetes/](https://falco.org/docs/setup/kubernetes/) (Helm install, Falco Operator recommendation)
- [https://falco.org/docs/setup/container/](https://falco.org/docs/setup/container/) (running Falco in a container: privileged and least-privileged `docker run` forms, this manual's Compose source)
- [https://falco.org/docs/troubleshooting/dropping/](https://falco.org/docs/troubleshooting/dropping/) (dropped events, event-rate rules of thumb, buffer tuning)
- [https://github.com/falcosecurity/falco/blob/0.45.2/falco.yaml](https://github.com/falcosecurity/falco/blob/0.45.2/falco.yaml) (configuration keys and defaults, including `config_files` drop-ins and merge behavior)
- [https://github.com/falcosecurity/falco/blob/0.45.2/CHANGELOG.md](https://github.com/falcosecurity/falco/blob/0.45.2/CHANGELOG.md) (legacy eBPF probe removal in 0.44.0, engine version 0.63.0 in 0.45.0)
- [https://github.com/falcosecurity/falco/releases](https://github.com/falcosecurity/falco/releases) (0.45.2, 2026-10-29)
- [https://github.com/falcosecurity/rules](https://github.com/falcosecurity/rules) (falco-rules 5.2.0, 2026-09-07; maturity tiers)
- [https://github.com/falcosecurity/charts/tree/master/charts/falco](https://github.com/falcosecurity/charts/tree/master/charts/falco) (chart 9.2.2 values)
- [https://github.com/falcosecurity/charts/blob/falcosidekick-0.14.2/charts/falcosidekick/values.yaml](https://github.com/falcosecurity/charts/blob/falcosidekick-0.14.2/charts/falcosidekick/values.yaml) (Falcosidekick subchart used by Falco chart 9.2.2: web UI port and default login)
- [https://github.com/falcosecurity/falcoctl](https://github.com/falcosecurity/falcoctl) (index backends, artifact and registry commands, driver flags)
- [https://github.com/falcosecurity/falcosidekick](https://github.com/falcosecurity/falcosidekick) (2.35.1 outputs and configuration)
- [https://github.com/falcosecurity/falco-talon](https://github.com/falcosecurity/falco-talon) and [https://falco-talon.github.io/docs/](https://falco-talon.github.io/docs/) (rules and actionners)
- [https://github.com/falcosecurity/event-generator](https://github.com/falcosecurity/event-generator) (actions, run and test commands, v0.13.0 compatibility)
