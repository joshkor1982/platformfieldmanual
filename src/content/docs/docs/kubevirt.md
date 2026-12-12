---
title: "KubeVirt Field Manual"
description: "Run virtual machines on Kubernetes with KubeVirt: install the operator, import disk images with CDI, create and access VMs with virtctl, live migrate them, and find where a VM fails to start."
sidebar:
  label: "KubeVirt"
  order: 9
---

Download the [KubeVirt PDF](/field-manuals/kubevirt.pdf) for offline use, the [EPUB](/field-manuals/epub/kubevirt.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#kubevirt-field-manual).

## About This Manual

This manual covers running virtual machines on a Kubernetes cluster with KubeVirt: installing the operator, checking a node's hardware virtualization support, importing disk images with the Containerized Data Importer (CDI), creating and accessing a VM with `virtctl`, live migrating one between nodes, and upgrading the stack in step with Kubernetes. It leaves out the internals of QEMU and libvirt, which KubeVirt drives on your behalf, and the networking details of exposing a VM outside the cluster, which belongs to [the Networking Field Manual](/docs/networking/). You need a working knowledge of [the Kubernetes Field Manual](/docs/kubernetes/), cluster administrator access, and a node whose virtualization support you can check before you start. [The Longhorn Field Manual](/docs/longhorn/) covers the ReadWriteMany storage this manual's live migration section depends on if your cluster has no other source of it.

KubeVirt is a Cloud Native Computing Foundation (CNCF) project at the **Graduated** maturity level, reached 2026-11-04 and verified on cncf.io on 2026-12-12. It was written against **KubeVirt v1.10.0** (released 2026-11-18) and **CDI v1.67.0** (released 2026-12-03), checked against the official KubeVirt and CDI documentation and release pages on 2026-12-12. KubeVirt documents compatibility with the three most recent Kubernetes minor versions available when each KubeVirt release is cut; v1.10.0 was cut after Kubernetes v1.37 (released 2026-08-26), so it targets v1.35 through v1.37, the version [the Kubernetes Field Manual](/docs/kubernetes/) is written against. The `$` is the shell prompt; do not type it. Replace angle-bracketed placeholders.

## What It Is

KubeVirt extends the Kubernetes API with a new kind of workload: a virtual machine, scheduled, started, and supervised the same way Kubernetes already schedules, starts, and supervises a pod. It does this without replacing anything Kubernetes already does. A `VirtualMachine` object, the record of what you want running, works much like a Deployment: you create or edit it, and a controller makes the cluster match. Starting that `VirtualMachine` creates a `VirtualMachineInstance` (VMI), the actual running VM, the way a Deployment's pod template produces an actual Pod. The `VirtualMachine` survives a restart; the `VirtualMachineInstance` is replaced by a new one, the same relationship a Pod has to its owning Deployment.

Underneath, KubeVirt runs each VM inside an ordinary pod, called the **virt-launcher** pod, which in turn runs QEMU as a regular Linux process inside its container, using KVM (Kernel-based Virtual Machine) for hardware-accelerated virtualization when the node supports it. That design is why a VM on KubeVirt shows up in `kubectl get pods`, gets scheduled by the normal Kubernetes scheduler, and can sit on the same node as ordinary containers, instead of living in a separate virtualization cluster your platform has to operate on the side.

A KubeVirt installation adds a few components you meet in every diagnosis:

| Part | What It Does |
| --- | --- |
| `virt-operator` | A Deployment that installs and manages the rest of KubeVirt, the same operator pattern [Longhorn](/docs/longhorn/) uses for itself. |
| `virt-api` | Validates and serves the `VirtualMachine` and `VirtualMachineInstance` API objects as an aggregated API server. |
| `virt-controller` | Watches `VirtualMachine` objects and creates or deletes the virt-launcher pods that back them. |
| `virt-handler` | A DaemonSet pod on every node, which talks to libvirt and QEMU for the VMs scheduled there. |
| `virt-launcher` | One pod per running VM, holding the QEMU process. |

A disk for a VM is ordinary Kubernetes storage, a PersistentVolumeClaim (PVC), but a raw PVC starts out empty. **CDI** (the Containerized Data Importer, a separate but closely related project this manual also covers) fills a PVC from a disk image, a container registry, or an HTTP server, and KubeVirt's **DataVolume** custom resource ties that import to a VM's startup, so creating the VM also triggers the import instead of requiring a separate manual step.

## Deploy KubeVirt

Of the three deployment methods this series covers, Docker Compose does not apply. `VirtualMachine`, `VirtualMachineInstance`, and `DataVolume` are Kubernetes custom resources, meaningless outside a Kubernetes API server, and KubeVirt's own components are themselves Kubernetes controllers and an aggregated API server; there is no equivalent to run as a set of plain containers on one Docker host.

Helm does not apply either, but for a different reason: no official KubeVirt Helm chart exists. A community chart, `kubevirt-community-stack`, maintained independently by a GitHub contributor (`cloudymax`) rather than by the KubeVirt project, packages the operator and CDI together for users who prefer Helm's workflow. Because it is unofficial, this manual installs from the project's own operator manifests instead, which is also what the official KubeVirt documentation shows as the installation method.

### On Kubernetes With Manifests

Pin the version once and reuse it for both manifests, so the operator and the custom resource that triggers the install come from the same release:

```console
$ export KUBEVIRT_VERSION=v1.10.0
```

Apply the operator, server-side, which is the KubeVirt project's own recommended apply mode for its CustomResourceDefinitions:

```console
$ kubectl apply --server-side -f https://github.com/kubevirt/kubevirt/releases/download/${KUBEVIRT_VERSION}/kubevirt-operator.yaml
```

Apply the `KubeVirt` custom resource, which tells the operator to actually deploy `virt-api`, `virt-controller`, and `virt-handler`:

```console
$ kubectl apply --server-side -f https://github.com/kubevirt/kubevirt/releases/download/${KUBEVIRT_VERSION}/kubevirt-cr.yaml
```

Wait for the deployment to finish:

```console
$ kubectl -n kubevirt wait kv kubevirt --for condition=Available --timeout=5m
```

Confirm every component is running:

```console
$ kubectl get pods -n kubevirt
```

This installs KubeVirt cluster-wide, into the `kubevirt` namespace the manifests create. [Check Node Readiness for Virtualization](#check-node-readiness-for-virtualization) before you create your first VM; a cluster with no hardware virtualization support anywhere still installs cleanly and then fails every VM at the next step. For production, scope who may create `VirtualMachine` objects with Kubernetes RBAC the same way you scope any other namespaced resource, decide where VM disk images are stored and backed up (see [the Backup and Recovery manual](/docs/backup_recovery/)), and read [Upgrade KubeVirt and CDI](#upgrade-kubevirt-and-cdi) before you rely on this installation past one release.

## Install virtctl

`kubectl` alone can create, read, and delete `VirtualMachine` objects, but starting a VM, opening its console, or uploading a disk image needs `virtctl`, a client built specifically for KubeVirt.

Pin the same version you installed KubeVirt with, and download the matching binary:

```console
$ curl -LO https://github.com/kubevirt/kubevirt/releases/download/${KUBEVIRT_VERSION}/virtctl-${KUBEVIRT_VERSION}-linux-amd64
```

Install it on your `PATH`:

```console
$ sudo install -m 0755 virtctl-${KUBEVIRT_VERSION}-linux-amd64 /usr/local/bin/virtctl
```

Alternatively, if you already manage `kubectl` plugins with `krew`, install `virtctl` as the `virt` plugin instead, and run every command below as `kubectl virt <command>` in place of `virtctl <command>`:

```console
$ kubectl krew install virt
```

Confirm the client matches the cluster's KubeVirt version:

```console
$ virtctl version
```

## Check Node Readiness for Virtualization

KubeVirt runs best with hardware virtualization, but does not strictly require it; a node without it falls back to software emulation, which works but is markedly slower and is a lab or development fallback, not a production configuration.

`virt-host-validate`, bundled with libvirt tooling on most distributions, checks a node for the devices virtualization needs:

```console
$ virt-host-validate qemu
```

A passing node has `/dev/kvm`, `/dev/vhost-net`, and `/dev/net/tun` present and accessible; a failing check on `/dev/kvm` means the node has no usable hardware virtualization, often because it is itself a virtual machine with nested virtualization turned off at its own hypervisor.

If some or all of your nodes genuinely have no hardware virtualization support, for example a lab built from ordinary cloud instances, enable software emulation on the `KubeVirt` custom resource rather than letting every VM fail to start:

```yaml
apiVersion: kubevirt.io/v1
kind: KubeVirt
metadata:
  name: kubevirt
  namespace: kubevirt
spec:
  configuration:
    developerConfiguration:
      useEmulation: true
```

Apply it with `kubectl apply -f`, the same way you applied `kubevirt-cr.yaml`. The KubeVirt documentation also recommends keeping node kernels close to the Enterprise Linux userland bundled in `virt-launcher`, for example a current CentOS Stream or RHEL kernel, because a sufficiently different host kernel can cause device feature-negotiation mismatches between the VM and the host.

## Import a Disk Image With CDI

A fresh PVC is empty disk space; CDI's job is filling it from somewhere else before a VM boots from it. Install CDI the same way you installed KubeVirt, with a separately versioned pair of operator manifests:

```console
$ export CDI_VERSION=v1.67.0
```

Apply the operator:

```console
$ kubectl apply -f https://github.com/kubevirt/containerized-data-importer/releases/download/${CDI_VERSION}/cdi-operator.yaml
```

Apply the `CDI` custom resource that triggers the deployment:

```console
$ kubectl apply -f https://github.com/kubevirt/containerized-data-importer/releases/download/${CDI_VERSION}/cdi-cr.yaml
```

Confirm its pods are running, in the `cdi` namespace the manifests create:

```console
$ kubectl get pods -n cdi
```

A **DataVolume** is CDI's custom resource for one import: it creates a PVC and fills it from a source you name, either inline or embedded in a `VirtualMachine`'s `dataVolumeTemplates`, which is the form you use most often because it ties the import to the VM that needs it. This example imports a disk image over HTTP into a 2Gi volume and boots a VM from it:

```yaml
apiVersion: kubevirt.io/v1
kind: VirtualMachine
metadata:
  name: vm-example
spec:
  runStrategy: Halted
  template:
    spec:
      domain:
        devices:
          disks:
            - name: rootdisk
              disk:
                bus: virtio
        resources:
          requests:
            memory: 512Mi
      volumes:
        - name: rootdisk
          dataVolume:
            name: example-dv
  dataVolumeTemplates:
    - metadata:
        name: example-dv
      spec:
        storage:
          resources:
            requests:
              storage: 2Gi
        source:
          http:
            url: "https://example.test/images/example-disk.qcow2"
```

Swap the `http` block for a `registry` block to import from a container registry instead, a common pattern for distributing a prebuilt disk image the same way you distribute container images. `runStrategy: Halted` creates the `VirtualMachine` and imports its disk without starting it; [Create and Access a Virtual Machine](#create-and-access-a-virtual-machine) covers starting it once the import finishes. Watch an import in progress, and confirm it reaches `Succeeded`, before assuming the VM will start cleanly:

```console
$ kubectl get datavolume example-dv
```

## Create and Access a Virtual Machine

Apply the manifest from the previous section:

```console
$ kubectl apply -f vm-example.yaml
```

Start it, which is `virtctl`'s job because a plain `kubectl apply` on a VM with `runStrategy: Halted` only creates the object, not a running instance:

```console
$ virtctl start vm-example
```

Confirm a `VirtualMachineInstance` now exists and reaches `Running`:

```console
$ kubectl get vmi
```

Open a serial console, the equivalent of plugging a monitor into the VM's text console:

```console
$ virtctl console vm-example
```

Open a graphical console over VNC, for a VM whose guest OS expects one:

```console
$ virtctl vnc vm-example
```

Once the guest has SSH running and reachable, `virtctl` can also open an SSH session or copy files, without you managing a separate route to the VM's address:

```console
$ virtctl ssh <user>@vm-example
```

Forward a local port to a port inside the VM, useful for reaching a service the VM runs without exposing it on the cluster network at all:

```console
$ virtctl port-forward vm/vm-example/default 22
```

Stop the VM, which deletes its `VirtualMachineInstance` and the virt-launcher pod but leaves the `VirtualMachine` object and its storage intact:

```console
$ virtctl stop vm-example
```

A stop is graceful by default, equivalent to asking the guest to shut down; a VM that will not respond needs a forced stop, which the documentation compares to pulling the power cord and which risks filesystem inconsistency in the guest:

```console
$ virtctl stop vm-example --grace-period 0 --force
```

## Upload a Local Disk Image

Some disk images exist only as a local file, not as something already reachable over HTTP or from a registry. `virtctl image-upload` sends a local file straight into a new DataVolume, through CDI's upload proxy, `cdi-uploadproxy`. Every flag `image-upload` accepts is listed by its own help:

```console
$ virtctl image-upload --help
```

The upload proxy must be reachable from wherever you run `virtctl`. For a quick test, forward it to your workstation in one terminal:

```console
$ kubectl port-forward -n cdi service/cdi-uploadproxy 8443:443
```

In a second terminal, upload a local image into a new DataVolume, pointed at the forwarded proxy:

```console
$ virtctl image-upload dv uploaded-dv --size=10Gi --image-path=./disk.qcow2 --uploadproxy-url=https://127.0.0.1:8443 --insecure
```

`--insecure` skips TLS verification against the proxy's certificate, acceptable for a port-forwarded lab connection to `127.0.0.1` and not for anything reachable over a real network; for production, expose the proxy through an Ingress or LoadBalancer Service with a real certificate instead, as the CDI documentation describes, and drop `--insecure`. Reference the resulting DataVolume from a `VirtualMachine`'s `volumes` section exactly as the HTTP-sourced example did.

## Expose a Virtual Machine With a Service

A VMI's labels pass through to its virt-launcher pod, so an ordinary Kubernetes Service can select a VM exactly the way it selects a pod, with no KubeVirt-specific object involved. Label the VM when you create it, for example `special: key`, then point a Service at that label:

```yaml
apiVersion: v1
kind: Service
metadata:
  name: vm-example-service
spec:
  selector:
    special: key
  ports:
    - port: 2222
      protocol: TCP
      targetPort: 22
  type: ClusterIP
```

Apply it the usual way:

```console
$ kubectl apply -f vm-example-service.yaml
```

`virtctl expose` writes the same kind of Service without a separate YAML file, and, since KubeVirt v1.9, also sets an `ownerReference` back to the VM or VMI, so the Service is garbage collected automatically when the VM is deleted, instead of being left behind for you to clean up:

```console
$ virtctl expose virtualmachineinstance vm-example --name vm-example-service --port 2222 --target-port 22
```

Add `--type NodePort` or `--type LoadBalancer` for a Service reachable from outside the cluster, the same type choice [the Kubernetes Field Manual](/docs/kubernetes/) covers for ordinary workloads; `ClusterIP` is the default and matches a VM that only other things inside the cluster need to reach, such as a bastion VM other pods SSH through.

## Live Migrate a Virtual Machine

Live migration moves a running VM to a different node without stopping it, something a plain container workload has no equivalent of; a pod is rescheduled and restarted from its spec, while a migrated VM keeps running throughout.

Two prerequisites gate it. The VM's disk must be on storage with the ReadWriteMany (RWX) access mode, so both the source and destination nodes can reach it during the move; [the Longhorn manual](/docs/longhorn/) covers provisioning RWX volumes if your cluster has no other source of them. The VM's pod network must not use a bridge interface binding; KubeVirt's default masquerade binding supports migration, bridge binding does not.

Trigger a migration with `virtctl`:

```console
$ virtctl migrate vm-example
```

Or create the equivalent object directly, useful when a migration needs to be driven by automation rather than an operator's shell:

```yaml
apiVersion: kubevirt.io/v1
kind: VirtualMachineInstanceMigration
metadata:
  name: vm-example-migration
spec:
  vmiName: vm-example
```

Watch the migration's progress on the VMI itself:

```console
$ kubectl get vmi vm-example -o yaml
```

Cancel one in progress if it is not converging, for example on a VM with an unusually high rate of memory writes:

```console
$ virtctl migrate-cancel vm-example
```

A migration that never completes, rather than one that fails outright, usually means the VM is writing memory faster than the migration can transfer it; pause workload on the VM, or accept a brief downtime by stopping and starting it on the target node instead, when that is acceptable for that workload.

## Upgrade KubeVirt and CDI

KubeVirt upgrades by reapplying the operator manifest for a newer version; the operator then rolls out the new component versions itself, VM by VM, without you deleting anything first.

Export the new version:

```console
$ export KUBEVIRT_VERSION=<new-version>
```

Reapply the operator manifest, in the same order as the original install:

```console
$ kubectl apply --server-side -f https://github.com/kubevirt/kubevirt/releases/download/${KUBEVIRT_VERSION}/kubevirt-operator.yaml
```

Watch the rollout rather than assuming it finished when the command returns:

```console
$ kubectl get kubevirt kubevirt -n kubevirt -o yaml
```

Running VMs are not restarted by a KubeVirt upgrade on their own; a `VirtualMachineInstance` keeps running under the virt-launcher version it started with until something else replaces it, such as a later live migration or a stop and start. Decide deliberately whether to roll running VMs onto the new version immediately or let them age out naturally, rather than discovering the mix by accident during an incident.

Upgrade CDI the same way, with its own version variable and manifest pair, and expect the two projects' release cadences to differ; check each project's own release notes for a stated minimum partner version before assuming any KubeVirt release works with any CDI release.

## Choosing KubeVirt

The real decision is not KubeVirt against some other VM platform; it is whether a given workload needs a VM at all once you can run one on the same cluster as everything else. A workload that only needs isolation, not a full guest kernel, is better served by an ordinary pod, with [RuntimeClass](/docs/cri_o/#runtime-classes-and-sandboxed-workloads) or a stricter Pod Security configuration ([the Kubernetes Security manual](/docs/kubernetes_security/)) if it needs more isolation than the default. Reach for a VM through KubeVirt when something genuinely needs a different kernel or operating system than your nodes run, needs kernel-level features or drivers a container cannot provide, or is an existing application that only runs as a VM image and is not worth rebuilding as a container right now.

Against running that VM on a separate, dedicated hypervisor cluster, KubeVirt's case is operational: one Kubernetes control plane, one set of RBAC rules, one monitoring stack, and one upgrade cadence cover both your containers and your VMs, instead of two parallel platforms with their own tooling. The cost is real too: a VM workload now shares node capacity and the cluster's own availability with every container workload, and a cluster-wide KubeVirt upgrade touches every VM's platform the same way a Kubernetes upgrade already touches every pod's. Size node capacity from measurement, not from the sum of configured VM memory alone; the virt-launcher pod around each VM requests more than the guest's own memory to cover QEMU and device emulation, so a node that looks like it has room for one more VM by guest memory alone can still fail to schedule it.

## When It Breaks

### `virt-host-validate` Fails on `/dev/kvm`

Symptom: `virt-host-validate qemu` reports a failure on the `QEMU` driver's kernel module check, usually naming `/dev/kvm`. Cause: the node has no hardware virtualization available, often because it is itself a VM with nested virtualization disabled at its own hypervisor. Confirm the device is missing on the node itself:

```console
$ ls -l /dev/kvm
```

Enable nested virtualization at the layer below this node if you control it, or set `useEmulation: true` on the `KubeVirt` custom resource as [Check Node Readiness for Virtualization](#check-node-readiness-for-virtualization) shows, accepting the performance cost.

### A VirtualMachineInstance Never Reaches Running

Symptom: `kubectl get vmi` shows a VMI stuck in `Scheduling` or `Pending`. Likely causes, in order: no node satisfies the VM's resource requests, the virt-launcher pod cannot start for a reason any pod could have (image pull, node taints), or the DataVolume it depends on has not finished importing. Check the backing pod the same way you would any stuck pod:

```console
$ kubectl get pods -n <namespace> -l kubevirt.io=virt-launcher
```

Check the DataVolume's own status before assuming a scheduling problem:

```console
$ kubectl get datavolume <name>
```

Fix the resource request, the pod-level blocker, or wait out and then investigate a stalled import.

### DataVolume Import Fails or Never Finishes

Symptom: `kubectl get datavolume` shows a phase other than `Succeeded`, and the VM referencing it never starts. Likely causes: the source URL or registry reference is unreachable from inside the cluster, the PVC's storage class cannot satisfy the requested size, or a disconnected site has no path to the source at all. Read the importer pod's own log, which names the specific failure:

```console
$ kubectl logs -n <namespace> importer-<datavolume-name>
```

Fix network access to the source, the storage request, or mirror the source image somewhere the cluster can reach, the same mirroring problem [the containerd manual](/docs/containerd/) and [the CRI-O manual](/docs/cri_o/) cover for container images.

### `virtctl console` Connects, but the VM Shows No Output

Symptom: `virtctl console` opens a session with no boot messages or prompt. Likely causes: the guest OS is not configured to use a serial console at all, or the VM is still mid-boot and has not reached the point of writing to it. Confirm the VMI is actually `Running`, not merely scheduled:

```console
$ kubectl get vmi <name> -o jsonpath='{.status.phase}'
```

Check that the guest image or its boot configuration writes to the serial console (a common cloud image default); a VM that only ever shows a graphical console needs `virtctl vnc` instead.

### Live Migration Stays at 0% or Never Completes

Symptom: a `VirtualMachineInstanceMigration` is created but never reports progress, or progress stalls indefinitely. Likely causes: the VM's disk is not on ReadWriteMany storage, its pod network uses bridge binding, which does not support migration, or the VM writes memory faster than the migration can transfer it. Check the access mode on the backing PVC:

```console
$ kubectl get pvc <pvc-name> -o jsonpath='{.spec.accessModes}'
```

Fix the storage class or network binding, or cancel the migration and accept a stop-and-start instead for a VM whose write rate makes live migration impractical:

```console
$ virtctl migrate-cancel <vm-name>
```

### The Console or VNC Session Shows a Black Screen

Symptom: `virtctl console` or `virtctl vnc` connects without an error, but shows nothing. Likely causes, in order: the guest is still early in boot and has not written to that display yet, the guest's bootloader or OS is not configured to use the console type you connected with, or the VM is not actually `Running`. Confirm the VMI's phase first:

```console
$ kubectl get vmi <name> -o jsonpath='{.status.phase}{"\n"}'
```

If it reports `Running`, read the virt-launcher pod's log, which carries QEMU's own boot and device output:

```console
$ kubectl logs -n <namespace> virt-launcher-<name>-<suffix>
```

A guest built for a graphical console only will show nothing over `virtctl console`, and the reverse; match the connection method to how the image's firmware and OS are configured, not to which one is more convenient.

## Quick Reference

| Task | Command |
| --- | --- |
| Install the operator | `kubectl apply --server-side -f https://github.com/kubevirt/kubevirt/releases/download/<version>/kubevirt-operator.yaml` |
| Trigger the install | `kubectl apply --server-side -f https://github.com/kubevirt/kubevirt/releases/download/<version>/kubevirt-cr.yaml` |
| Wait for KubeVirt to be ready | `kubectl -n kubevirt wait kv kubevirt --for condition=Available` |
| Check node virtualization support | `virt-host-validate qemu` |
| Install CDI operator | `kubectl apply -f https://github.com/kubevirt/containerized-data-importer/releases/download/<version>/cdi-operator.yaml` |
| Trigger the CDI install | `kubectl apply -f https://github.com/kubevirt/containerized-data-importer/releases/download/<version>/cdi-cr.yaml` |
| Check a DataVolume import | `kubectl get datavolume <name>` |
| Start / stop a VM | `virtctl start <vm>` / `virtctl stop <vm>` |
| Serial console / VNC | `virtctl console <vm>` / `virtctl vnc <vm>` |
| SSH / copy a file | `virtctl ssh <user>@<vm>` / `virtctl scp` |
| Forward a local port into a VM | `virtctl port-forward vm/<vm>/<namespace> <port>` |
| Upload a local disk image | `virtctl image-upload dv <name> --size=<size> --image-path=<file> --uploadproxy-url=<url>` |
| Live migrate / cancel | `virtctl migrate <vm>` / `virtctl migrate-cancel <vm>` |

| Setting | Default | Meaning |
| --- | --- | --- |
| `spec.configuration.developerConfiguration.useEmulation` | `false` | Software fallback when hardware virtualization is absent |
| Live migration storage requirement | ReadWriteMany PVC | Needed unless the volume itself migrates with the VM |
| Live migration network requirement | No bridge pod network binding | Masquerade binding (the default) supports migration |
| `runStrategy: Halted` | N/A | Creates a `VirtualMachine` and imports its disk without starting it |

## Sources

- [KubeVirt user guide: installation](https://kubevirt.io/user-guide/cluster_admin/installation/): the operator and CR manifest commands, hardware requirements, and the emulation fallback.
- [KubeVirt releases](https://github.com/kubevirt/kubevirt/releases): version and release dates, including v1.10.0.
- [KubeVirt Kubernetes compatibility policy](https://github.com/kubevirt/kubevirt/blob/main/docs/kubernetes-compatibility.md): the three-most-recent-minors support policy.
- [virtctl client tool](https://kubevirt.io/user-guide/user_workloads/virtctl_client_tool/): installing virtctl by direct download or as a krew plugin.
- [Accessing virtual machines](https://kubevirt.io/user-guide/user_workloads/accessing_virtual_machines/): `virtctl console`, `vnc`, `ssh`, `scp`, and `port-forward`.
- [VirtualMachine lifecycle](https://kubevirt.io/user-guide/user_workloads/lifecycle/): `virtctl start`, `stop`, `pause`, and `unpause`.
- [Live migration](https://kubevirt.io/user-guide/compute/live_migration/): the VirtualMachineInstanceMigration object, `virtctl migrate`, and storage and networking prerequisites.
- [Disks and volumes: DataVolumes](https://kubevirt.io/user-guide/storage/disks_and_volumes/): the `dataVolumeTemplates` pattern and HTTP and registry sources.
- [Service objects](https://kubevirt.io/user-guide/network/service_objects/): exposing a VMI with a Kubernetes Service and `virtctl expose`.
- [CDI (Containerized Data Importer) releases](https://github.com/kubevirt/containerized-data-importer/releases): CDI's version and release dates, including v1.67.0.
- [CDI image upload](https://github.com/kubevirt/containerized-data-importer/blob/main/doc/upload.md): `virtctl image-upload`, the upload proxy, and exposing it for a test.
- [CNCF Project: KubeVirt](https://www.cncf.io/projects/kubevirt/): the graduation date verified for this manual.
