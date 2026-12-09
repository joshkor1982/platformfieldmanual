---
title: Delivery
description: Field lessons about provisioning, deploys, secrets, CI gates, and flags that ship with the wrong default.
sidebar:
  order: 3
  badge: { text: 'solid', variant: 'success' }
---

Delivery failures are the expensive ones, because they happen at exactly the moment you are
changing something. These notes cover the path from bare metal to a verified deploy.

### `latest` in an airgap is a trap

**Symptom.** A disconnected site runs "the same image" as the lab and behaves differently.
Nobody can say what is actually deployed.

**Cause.** A tag is a mutable pointer. If you mirrored `:latest` across the gap, you captured
whatever the tag pointed at that day, and you cannot re-pull to check.

**Fix.** Pin by digest at mirror time, every time. Resolve the digest while you are still
connected:

```sh
crane digest registry.example.test/app:1.4.2
```

Record the digest in the delivery manifest, and verify it on the far side. If you cannot name
the digest, you cannot name the software. The full chain is in
[Package an App for the Airgap with Zarf](/tutorials/zarf-airgap-delivery/).

### BMC virtual media drops on reboot

**Symptom.** You mount an installer ISO over a server BMC's Redfish virtual media, the
install starts clean, and the machine comes back empty: the medium detached at the first
mid-install reboot.

**Cause.** Virtual media on common rack-server BMCs does not reliably survive the reboot
cycle inside an OS install.

**Fix.** Use PXE with a network-boot GRUB instead; it survives the reboot cycle because every
boot re-fetches. Two related traps from the same build: a netboot GRUB needs its network
modules compiled in, and some RAID controllers rebuild on boot, so a zero-touch flow must
tolerate both.

### A deploy diff that blanks a secret is a missing environment variable

**Symptom.** A dry run of a config deploy shows `TOKEN=` going empty on a live host. If you
had run it for real, the live credential would have been wiped.

**Cause.** The template fills the value from the deploying shell's environment, and the
secret-manager session that populates it does not cross shells. A fresh shell, a subprocess,
or an environment loader evaluates the lookup to empty, and the deploy faithfully templates
the emptiness.

**Fix.** Always run the dry run, and treat a blanked value in the diff as a stop signal, not
noise. For automation, use a non-interactive service credential that works in every shell
instead of an interactive session. Until then, sign in and deploy in one shell. The full
story is in
[Read the Dry Run](/blog/read-the-dry-run/).

### A stale timer run masks a just-applied fix

**Symptom.** You deploy a fix, and the next log entry is the same failure. The fix "did not
work."

**Cause.** A pre-existing timer fired mid-deploy on the old configuration and logged its
failure after your deploy finished. You read the pre-deploy tick as a post-deploy result.

**Fix.** After deploying, trigger one manual run and judge the fix on that:

```sh
sudo systemctl start app-sync.service
```

Check timestamps against the deploy time before believing any failure line.

### Check-mode failures on resources a skipped step would create

**Symptom.** Your config tool's check mode fails on "could not find unit foo.timer," but a
real run succeeds.

**Cause.** In check mode the template task that would write the unit file is skipped, so the
task that starts the unit finds nothing. The failure is an artifact of check mode's partial
world, not a defect.

**Fix.** Recognize the shape and do not chase it: a check-mode failure on a resource that a
check-skipped step would have created is expected. Note it in the runbook so the next
operator does not chase it either.

### A merged default-on flag cannot honor a deploy-ordering promise

**Symptom.** A change ships gated "enabled by default, but we will deploy it only after X is
in place." Weeks later an unrelated deploy converges a host, picks up the flag, and
crash-loops a fleet-wide service.

**Cause.** A sentence in a change description is not an enforcement mechanism. Convergence
applies what is merged, whenever it next runs, for any reason.

**Fix.** Default new-dependency flags to off, and flip them per site together with the
dependency they need. If a unit can crash-loop, extend the crash-loop guard to it in the same
change that introduces it.

### A multi-valued file breaks every reader that assumed one value

**Symptom.** You add a second certificate to a trust bundle, which is correct for a CA
migration, and a downstream tool silently loses its identity: it parsed only the first PEM
block.

**Cause.** A formerly single-valued file became multi-valued, and at least one consumer
refuses or mishandles the plural by design.

**Fix.** Before shipping a multi-valued file into a slot that used to hold one value, find
every reader and check which parse it uses (first-block-only versus parse-all), including the
readers that refuse plurals on purpose. The first review pass that checks only direct
consumers will miss one.

### Green CI on an off-convention filename is not green

**Symptom.** A config file merges with passing checks and is broken: a required field
missing, a hostname wrong. The validator never saw it.

**Cause.** The validating gate globbed `*.yml` and the file was named `.yaml`. The
post-merge pipeline globs both, so the failure was scheduled to appear after merge, in
production's lap.

**Fix.** Match the ecosystem's exact naming conventions (copy a merged sibling, not the
docs), and distrust a green check on any off-convention filename: read what the glob
actually matched before you believe the result.
