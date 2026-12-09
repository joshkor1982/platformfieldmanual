---
title: Toolkit
description: The working loadout, grouped by job, each tool with a one-line verdict on when it earns its place.
sidebar:
  order: 0
  badge: { text: 'solid', variant: 'success' }
tableOfContents: false
---

A loadout, not a catalog. Every tool here is carried because it has paid for its weight on a
real estate, and each one gets a single honest line: when it earns its place. If a tool's
line does not describe your situation, do not carry it. The deeper arguments live in the
[Blog](/blog/), and the hands-on builds in [Tutorials](/tutorials/).

<div class="loadout-label">Delivery</div>
<ul class="loadout">
<li><span class="loadout-item"><b>Zarf</b><small>Earns its place the moment software must cross a boundary the internet does not. One definition, one signed tarball, deploys with the network off.</small></span></li>
<li><span class="loadout-item"><b>Flux</b><small>When the cluster should converge without you at a keyboard. Desired state in Git, drift erased on a timer, rollback is a revert.</small></span></li>
<li><span class="loadout-item"><b>cosign</b><small>The moment an artifact leaves the machine that built it. A checksum catches truncation; only a signature catches hostility.</small></span></li>
<li><span class="loadout-item"><b>crane / skopeo / oras</b><small>For moving OCI content between registries, files, and gaps, and for pinning by digest at mirror time. The airgap's pack animals.</small></span></li>
<li><span class="loadout-item"><b>age + SOPS</b><small>When secrets must live beside the config that uses them. Values encrypted, keys readable, diffs still reviewable.</small></span></li>
</ul>

<div class="loadout-label">Networking</div>
<ul class="loadout">
<li><span class="loadout-item"><b>WireGuard</b><small>A flat encrypted overlay for a keypair per node. The boring core that every fancier mesh is an automation of.</small></span></li>
<li><span class="loadout-item"><b>Zenoh</b><small>Pub/sub at the data edge, once consumers multiply and discovery is a stated requirement. Before that, it is a failure domain you do not need.</small></span></li>
<li><span class="loadout-item"><b>NATS</b><small>A small operations bus when request-reply and fan-out beat raw sockets, and you are willing to operate the broker you just adopted.</small></span></li>
<li><span class="loadout-item"><b>nftables</b><small>The host firewall as one reviewable file. Earns its place with a reboot test; loses it the day a rule nobody can explain survives review.</small></span></li>
<li><span class="loadout-item"><b>iperf3 + mtr</b><small>Prove the link before you blame the app. Throughput and path, measured instead of assumed, in two commands.</small></span></li>
<li><span class="loadout-item"><b>dnsmasq</b><small>DHCP, DNS, and PXE for one site in one small daemon. The front desk of every lab and most small enclaves.</small></span></li>
</ul>

<div class="loadout-label">Observability</div>
<ul class="loadout">
<li><span class="loadout-item"><b>Prometheus</b><small>Pull-based metrics that keep working inside the enclave when nothing can phone home. The estate's memory.</small></span></li>
<li><span class="loadout-item"><b>node_exporter</b><small>Answers "what is the box doing" before you SSH anywhere. First thing installed on every node, no exceptions.</small></span></li>
<li><span class="loadout-item"><b>Grafana</b><small>One pane built for the 2am reader: status by color, names and addresses, no decoration. Dashboards are documentation that updates itself.</small></span></li>
<li><span class="loadout-item"><b>journald</b><small>Bounded, queryable logs on every unit with no extra moving parts. The log aggregator a six-node estate actually needs.</small></span></li>
</ul>

<div class="loadout-label">Containers</div>
<ul class="loadout">
<li><span class="loadout-item"><b>Podman</b><small>Daemonless containers whose lifecycle belongs to systemd, not to a daemon that becomes your real single point of failure.</small></span></li>
<li><span class="loadout-item"><b>Quadlet</b><small>A container as a unit file: boot order, restarts, and logs owned by init. The whole orchestrator a single-node box needs.</small></span></li>
<li><span class="loadout-item"><b>k3s</b><small>Kubernetes once a site earns a cluster: single binary, embedded etcd, honest airgap story. Below that threshold, see Quadlet.</small></span></li>
<li><span class="loadout-item"><b>RKE2</b><small>The same job as k3s in the hardened, FIPS-leaning posture that accreditation conversations ask about by name.</small></span></li>
<li><span class="loadout-item"><b>Helm</b><small>The packaging lingua franca. You will consume charts even where you write none, so know exactly what a release and an upgrade do.</small></span></li>
</ul>

<div class="loadout-label">Provisioning</div>
<ul class="loadout">
<li><span class="loadout-item"><b>Ansible</b><small>Agentless convergence over SSH. The dry-run diff is the contract with the fleet; a deploy without one is a bet.</small></span></li>
<li><span class="loadout-item"><b>Terraform / OpenTofu</b><small>Declares what exists, not what runs. Keep it to the substrate, guard the state file like the inventory it is.</small></span></li>
<li><span class="loadout-item"><b>PXE + netboot GRUB</b><small>Bare metal from zero that survives the installer's reboot cycle, which BMC virtual media does not. Zero-touch starts here.</small></span></li>
<li><span class="loadout-item"><b>cloud-init</b><small>First-boot identity for images: the box names itself, keys itself, and joins the mesh before anyone logs in.</small></span></li>
<li><span class="loadout-item"><b>Git</b><small>The ledger under everything above. If a change is not in Git, it is a rumor with root access.</small></span></li>
</ul>
