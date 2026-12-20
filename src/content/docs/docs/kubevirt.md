---
title: "KubeVirt Field Manual"
description: "Run virtual machines on Kubernetes with KubeVirt: install the operator, import disk images with CDI, create and access VMs with virtctl, live migrate them, and find where a VM fails to start."
sidebar:
  label: "KubeVirt"
  order: 16
---

Download the [KubeVirt PDF](/field-manuals/kubevirt.pdf) for offline use, the [EPUB](/field-manuals/epub/kubevirt.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#kubevirt-field-manual).

## About This Manual

This manual installs KubeVirt and its Containerized Data Importer (CDI), imports a disk, runs and accesses a virtual machine (VM), and covers live migration and upgrades. You need Kubernetes administration experience ([the Kubernetes Field Manual](/docs/kubernetes/)) and administrator access to a test cluster. It leaves out the internals of QEMU and libvirt, which KubeVirt drives for you, and the network design for reaching a VM from outside the cluster, which [the Networking Field Manual](/docs/networking/) covers. To install, start at [Deploy KubeVirt](#deploy-kubevirt); when a VM will not start, go to [Failure Modes and Fixes](#failure-modes-and-fixes).

This manual was checked on 2026-12-12 against the official KubeVirt and CDI documentation, the release pages and cncf.io. It is written against **KubeVirt v1.10.0** (released 2026-11-18) and **CDI v1.67.0** (released 2026-12-03). KubeVirt is a Cloud Native Computing Foundation (CNCF) project at the **Graduated** maturity level, which it reached on 2026-11-04. Each KubeVirt release supports the three most recent Kubernetes minor versions that exist when it is cut. Kubernetes v1.37 was released 2026-08-26, so v1.10.0 supports Kubernetes v1.35 to v1.37; v1.37 is the version [the Kubernetes Field Manual](/docs/kubernetes/) is written against. In the commands, `$` is the shell prompt; do not type it. Replace every placeholder in angle brackets, such as `<namespace>`.

## Purpose and Scope

KubeVirt adds virtual machines to the Kubernetes API. Kubernetes schedules, starts and watches a VM the same way it schedules, starts and watches a pod. You use the same cluster, the same `kubectl`, and the same role-based access control (RBAC) rules for both.

Two objects describe a VM, and they map to objects you already know:

- A `VirtualMachine` (short name `vm`) is the record of the VM you want: its CPU, memory, disks and whether it should run. It is like a Deployment. It stays in the cluster when the VM stops.
- A `VirtualMachineInstance` (VMI, short name `vmi`) is one running copy of that VM. It is like a Pod. When you stop the VM, the VMI is deleted. When you start it again, KubeVirt creates a new VMI.

For example, `virtctl start vm-example` creates a VMI named `vm-example`, and `virtctl stop vm-example` deletes that VMI but keeps the `VirtualMachine` and its disk.

Each running VM lives inside an ordinary pod called the **virt-launcher** pod. Inside that pod, QEMU (the program that emulates the VM's hardware) runs as a normal Linux process. QEMU uses KVM (Kernel-based Virtual Machine, the Linux kernel's hardware virtualization feature) when the node supports it. Because a VM is a pod underneath, it appears in `kubectl get pods`, the normal Kubernetes scheduler places it, and it can share a node with ordinary containers. You do not need a separate virtualization platform.

A KubeVirt installation adds these components. You meet them in every diagnosis:

| Part | What It Does |
| --- | --- |
| `virt-operator` | A Deployment that installs, configures and upgrades the rest of KubeVirt. |
| `virt-api` | An aggregated API server that validates and serves the `VirtualMachine` and `VirtualMachineInstance` objects. |
| `virt-controller` | Watches VMs and VMIs, and creates or deletes the virt-launcher pods that run them. |
| `virt-handler` | A DaemonSet pod on every node. It talks to libvirt and QEMU for the VMs on that node. |
| `virt-launcher` | One pod per running VM. It holds the QEMU process. |

A VM's disk is ordinary Kubernetes storage, a PersistentVolumeClaim (PVC). A new PVC is empty, so something must copy a disk image into it before the VM can boot. **CDI** (the Containerized Data Importer, a separate project in the KubeVirt organization on GitHub) does that copy. It fills a PVC from an HTTP server, a container registry, or a file you upload. CDI's **DataVolume** object describes one such copy: "create a PVC of this size and fill it from this source." When you put a DataVolume inside a `VirtualMachine`, creating the VM also creates the disk and sets up its import, so you do not run the import as a separate step.

The figure shows how these parts work together when you start a VM.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/kubevirt-light.svg" alt="What happens when you start a KubeVirt virtual machine. 1: you run virtctl start, which reaches the Kubernetes API server and virt-api. 2: virt-controller sees the change, creates a VirtualMachineInstance (VMI), and creates a virt-launcher pod for it. 3: the normal Kubernetes scheduler picks a node for that pod. 4: the kubelet on that node starts the pod. 5: virt-handler, which runs on every node, sees the VMI on its node and tells libvirt inside the virt-launcher pod to boot the VM, so QEMU runs as a process in the pod and uses KVM. The VM boots from a PersistentVolumeClaim (PVC) that a CDI importer filled beforehand from an HTTP server or container registry." width="760" height="466" loading="lazy" />
  <img class="fig-d" src="/diagrams/kubevirt-dark.svg" alt="" aria-hidden="true" width="760" height="466" loading="lazy" />
  <figcaption>Starting a VM ends in an ordinary pod: virt-controller creates the virt-launcher pod, the normal scheduler and kubelet place and start it, and virt-handler on that node boots QEMU inside it. The disk is a PVC that CDI filled before the VM started.</figcaption>
</figure>

## Deploy KubeVirt

This section installs KubeVirt with the project's own operator manifests. Of the three deployment methods this series covers, only manifests on Kubernetes apply here:

- **Docker Compose does not apply.** `VirtualMachine`, `VirtualMachineInstance` and `DataVolume` are Kubernetes custom resources, and KubeVirt's components are Kubernetes controllers and an aggregated API server. Nothing equivalent runs as plain containers on one Docker host.
- **Helm does not apply.** The KubeVirt project publishes no official Helm chart. A community chart, `kubevirt-community-stack`, packages the operator and CDI together, but an independent contributor maintains it, not the KubeVirt project. The official documentation installs from the operator manifests, and so does this manual.

### On Kubernetes With Manifests

Before you start, check that your nodes can run VMs, as [Check Node Readiness for Virtualization](#check-node-readiness-for-virtualization) shows. KubeVirt installs cleanly on a cluster with no hardware virtualization, and then every VM fails to start.

Set the version once in your shell. The operator manifest and the custom resource must come from the same release:

```console
$ export KUBEVIRT_VERSION=v1.10.0
```

Apply the operator manifest. It creates the `kubevirt` namespace, the custom resource definitions (CRDs) and the `virt-operator` Deployment. The KubeVirt documentation uses server-side apply for these manifests:

```console
$ kubectl apply --server-side -f https://github.com/kubevirt/kubevirt/releases/download/${KUBEVIRT_VERSION}/kubevirt-operator.yaml
```

Apply the `KubeVirt` custom resource. This object tells the operator to deploy `virt-api`, `virt-controller` and `virt-handler`:

```console
$ kubectl apply --server-side -f https://github.com/kubevirt/kubevirt/releases/download/${KUBEVIRT_VERSION}/kubevirt-cr.yaml
```

Wait until the operator reports the installation as available. The command returns when the `Available` condition is true, or fails after five minutes:

```console
$ kubectl -n kubevirt wait kv kubevirt --for condition=Available --timeout=5m
```

Confirm that every component pod is `Running`. Expect `virt-operator`, `virt-api` and `virt-controller` pods, and one `virt-handler` pod per node:

```console
$ kubectl get pods -n kubevirt
```

KubeVirt is now installed cluster-wide. Before you run it in production, do three things:

- Limit who can create `VirtualMachine` objects with Kubernetes RBAC, the same way you limit any other namespaced resource.
- Decide where VM disks are stored and how they are backed up. See [the Backup and Recovery manual](/docs/backup_recovery/).
- Read [Upgrade KubeVirt and CDI](#upgrade-kubevirt-and-cdi), because upgrades must go one minor version at a time.

## Check Node Readiness for Virtualization

The checks in this section run on the node itself, so you need shell access to each node that will host VMs. A VM runs fast only when the node gives it hardware virtualization: Intel VT-x or AMD-V in the CPU, exposed by the kernel as the `/dev/kvm` device. Without it, KubeVirt can fall back to software emulation. Emulation works but is much slower, so use it only in a lab or for development.

Run `virt-host-validate` on the node itself. It ships with the libvirt client tools on most Linux distributions and checks the devices virtualization needs:

```console
$ virt-host-validate qemu
```

A ready node reports `PASS` for these lines, among others. `/dev/kvm` gives QEMU hardware virtualization; `/dev/vhost-net` and `/dev/net/tun` give the VM its network devices:

```text
QEMU: Checking for hardware virtualization                                 : PASS
QEMU: Checking if device /dev/kvm exists                                   : PASS
QEMU: Checking if device /dev/kvm is accessible                            : PASS
QEMU: Checking if device /dev/vhost-net exists                             : PASS
QEMU: Checking if device /dev/net/tun exists                               : PASS
```

A failure on `/dev/kvm` means the node has no usable hardware virtualization. The usual reason is that the node is itself a VM, and nested virtualization is turned off at the hypervisor below it. On a physical server, the CPU virtualization setting may be off in the firmware; [the Servers and Out-of-Band Management Field Manual](/docs/servers_oob/) covers that setting.

If your nodes have no hardware virtualization, for example a lab built on ordinary cloud instances, turn on software emulation in the `KubeVirt` custom resource. The setting is `spec.configuration.developerConfiguration.useEmulation`. Set it with a merge patch, which changes only that field:

```console
$ kubectl patch kubevirt kubevirt -n kubevirt --type merge -p '{"spec":{"configuration":{"developerConfiguration":{"useEmulation":true}}}}'
```

The KubeVirt documentation also shows the same change made interactively with `kubectl edit -n kubevirt kubevirt kubevirt`.

Keep node kernels close to the Enterprise Linux userland that ships inside `virt-launcher`, for example a current CentOS Stream or RHEL kernel. The KubeVirt documentation recommends this because a very different host kernel can disagree with QEMU about which device features to use.

## Install virtctl

`kubectl` can create, read and delete `VirtualMachine` objects. To start or stop a VM, open its console, upload a disk image or start a migration, you need `virtctl`, the KubeVirt command-line client.

Download the binary that matches the KubeVirt version you installed. This command uses the `KUBEVIRT_VERSION` variable from the install step, in the same shell. The release page also has builds for other systems, such as `linux-arm64` and `darwin-arm64`; change the file name to match your workstation:

```console
$ curl -LO https://github.com/kubevirt/kubevirt/releases/download/${KUBEVIRT_VERSION}/virtctl-${KUBEVIRT_VERSION}-linux-amd64
```

Install it on your `PATH`:

```console
$ sudo install -m 0755 virtctl-${KUBEVIRT_VERSION}-linux-amd64 /usr/local/bin/virtctl
```

If you manage `kubectl` plugins with `krew`, you can install `virtctl` as the `virt` plugin instead. Then run every command in this manual as `kubectl virt <command>` instead of `virtctl <command>`:

```console
$ kubectl krew install virt
```

Confirm that the client version matches the server version. The command prints both:

```console
$ virtctl version
```

## Install CDI and Import a Disk Image

A VM needs a disk with an operating system on it. CDI copies a disk image into a PVC so the VM can boot from it. Install CDI first. It has its own operator manifests and its own version number.

Set the CDI version in your shell:

```console
$ export CDI_VERSION=v1.67.0
```

Apply the CDI operator manifest:

```console
$ kubectl apply -f https://github.com/kubevirt/containerized-data-importer/releases/download/${CDI_VERSION}/cdi-operator.yaml
```

Apply the `CDI` custom resource, which tells the operator to deploy CDI:

```console
$ kubectl apply -f https://github.com/kubevirt/containerized-data-importer/releases/download/${CDI_VERSION}/cdi-cr.yaml
```

Confirm that the CDI pods are `Running` in the `cdi` namespace the manifests create:

```console
$ kubectl get pods -n cdi
```

### Define a VM That Imports Its Own Disk

A DataVolume creates a PVC and fills it from a source you name. You can create a DataVolume on its own, but the usual form is a `dataVolumeTemplates` entry inside a `VirtualMachine`. That ties the disk to the VM that uses it: creating the VM creates the disk.

Save this example as `vm-example.yaml`. It imports a disk image over HTTP into a 2Gi volume and defines a VM that boots from it. The image address in it is illustrative and does not import as written. Before you apply it, replace the URL with a reachable qcow2 or raw cloud image that runs cloud-init and matches your node architecture, set `storage` at least as large as the image's virtual disk size, and set `memory` to what that guest needs:

```yaml
apiVersion: kubevirt.io/v1
kind: VirtualMachine
metadata:
  name: vm-example
spec:
  runStrategy: Halted
  template:
    metadata:
      labels:
        special: key
    spec:
      domain:
        devices:
          disks:
            - name: rootdisk
              disk:
                bus: virtio
            - name: cloudinitdisk
              disk:
                bus: virtio
          interfaces:
            - name: default
              masquerade: {}
        resources:
          requests:
            memory: 512Mi
      networks:
        - name: default
          pod: {}
      volumes:
        - name: rootdisk
          dataVolume:
            name: example-dv
        - name: cloudinitdisk
          cloudInitNoCloud:
            userData: |
              #cloud-config
              ssh_authorized_keys:
                - ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIExampleKeyOnly user@example.com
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

The fields that matter:

- `runStrategy: Halted` creates the VM without starting it. You start it in the next section.
- `interfaces` and `networks` connect the VM to the pod network with the `masquerade` binding, which live migration requires. Set it explicitly: the upstream default binding is `bridge` unless your cluster configuration changes it.
- `template.metadata.labels` are copied to the virt-launcher pod. A Kubernetes Service uses them to find the VM, as [Expose a Virtual Machine With a Service](#expose-a-virtual-machine-with-a-service) shows.
- `cloudInitNoCloud` passes first-boot settings to the guest through cloud-init, the tool most cloud images run at first boot. Here it installs your SSH public key for the image's default user. Replace the example key with your own public key. An image without cloud-init ignores this disk.
- `source.http` is where CDI downloads the image. To import from a container registry instead, replace the `http` block with a `registry` block. A registry is a common way to distribute a prebuilt disk image the same way you distribute container images.

Apply the manifest:

```console
$ kubectl apply -f vm-example.yaml
```

Check the DataVolume phase:

```console
$ kubectl get datavolume example-dv
```

What you do next depends on the phase. If it shows `WaitForFirstConsumer` or `PendingPopulation`, nothing is wrong. Your storage class uses the `WaitForFirstConsumer` binding mode, so the volume is not created until a pod uses it. Continue to the next section and start the VM; scheduling it triggers the import, and you watch the import and the VM together. Any other phase, such as `ImportInProgress`, means your storage binds immediately: wait for `Succeeded`, then continue.

## Create and Access a Virtual Machine

With the VM defined, start it and connect to it. Its disk may still be waiting for this first consumer. This section assumes you applied `vm-example.yaml` from the previous section.

List your VMs. The `STATUS` column shows the VM's state in one word, such as `Stopped`, `Provisioning` (disk import running), `Starting` or `Running`:

```console
$ kubectl get vm
```

Start the VM. A VM with `runStrategy: Halted` does not start on its own, so you start it with `virtctl`:

```console
$ virtctl start vm-example
```

Confirm that a VMI now exists and reaches the `Running` phase:

```console
$ kubectl get vmi vm-example
```

### Connect to the Console

Open a serial console. This is like plugging a terminal into the VM's serial port. Press `Ctrl+]` to leave it:

```console
$ virtctl console vm-example
```

Open a graphical console over VNC, for a guest that expects a screen. This command needs a VNC viewer such as `remote-viewer` installed on your workstation:

```console
$ virtctl vnc vm-example
```

### Connect With SSH and Copy Files

When the guest runs an SSH server, `virtctl` can open an SSH session through the Kubernetes API server. You do not need a route to the VM's IP address. The target is written `<user>@vm/<vm-name>`, or `<user>@vm/<vm-name>/<namespace>` for a VM in another namespace. `virtctl` runs your local `ssh` client. Name your private key with `-i`; without it, the client falls back to your SSH agent and default keys. This example uses the ed25519 key that matches the public key in `vm-example.yaml`, and the default user of the guest image, such as `fedora` or `ubuntu`:

```console
$ virtctl ssh -i ~/.ssh/id_ed25519 <user>@vm/vm-example
```

Copy a local file into the VM's `/tmp` directory with the same target format:

```console
$ virtctl scp -i ~/.ssh/id_ed25519 ./notes.txt <user>@vm/vm-example:/tmp/
```

Forward a local port to a port inside the VM. This reaches a service in the VM without exposing it on the cluster network. The example forwards local port 2222 to port 22 in the VM `vm-example` in the `default` namespace. A local port above 1024 does not need root on your workstation:

```console
$ virtctl port-forward vm/vm-example/default 2222:22
```

All `virtctl` console, SSH and port-forward traffic passes through the Kubernetes API server. That is fine for administration. For steady application traffic, use a Service, as [Expose a Virtual Machine With a Service](#expose-a-virtual-machine-with-a-service) shows.

### Stop and Delete a VM

Stop the VM. This deletes its VMI and its virt-launcher pod, and keeps the `VirtualMachine` object and its disk:

```console
$ virtctl stop vm-example
```

A normal stop asks the guest operating system to shut down. If the guest does not respond, force the stop. A forced stop is like pulling the power cord: the guest file system can be left inconsistent:

```console
$ virtctl stop vm-example --grace-period 0 --force
```

Warning: deleting a `VirtualMachine` also deletes the DataVolumes created from its `dataVolumeTemplates`, and their PVCs and disk data. Back up the disk first if you need it. Delete the VM:

```console
$ kubectl delete vm vm-example
```

## Upload a Local Disk Image

Sometimes the disk image is a file on your workstation, not something the cluster can download over HTTP or from a registry. `virtctl image-upload` sends a local file into a new DataVolume through CDI's upload proxy, the `cdi-uploadproxy` Service in the `cdi` namespace.

List every flag `image-upload` accepts:

```console
$ virtctl image-upload --help
```

`virtctl` must reach the upload proxy. For a test, forward the proxy to your workstation. Run this in one terminal and leave it running:

```console
$ kubectl port-forward -n cdi service/cdi-uploadproxy 8443:443
```

In a second terminal, upload the local image into a new 10Gi DataVolume named `uploaded-dv`, through the forwarded proxy:

```console
$ virtctl image-upload dv uploaded-dv --size=10Gi --image-path=./disk.qcow2 --uploadproxy-url=https://127.0.0.1:8443 --insecure
```

`--insecure` skips TLS certificate verification for the proxy. That is acceptable only for a port-forwarded test connection to `127.0.0.1`. For production, expose the upload proxy through an Ingress or a LoadBalancer Service with a trusted certificate, as the CDI documentation describes, and leave out `--insecure`.

If your storage class uses the `WaitForFirstConsumer` binding mode, the upload stops with an error that the PVC is not bound. Add `--force-bind` to bind the PVC immediately.

To use the uploaded disk, reference it in a `VirtualMachine`'s `volumes` list with `dataVolume: {name: uploaded-dv}`, the same way `vm-example.yaml` references `example-dv`.

## Expose a Virtual Machine With a Service

The `virtctl` connections in the previous sections are for administration. For other workloads to reach a VM, use an ordinary Kubernetes Service. A VMI's labels are copied to its virt-launcher pod, so a Service selects a VM the same way it selects a pod. No KubeVirt-specific object is involved.

`vm-example.yaml` sets the label `special: key` under `spec.template.metadata.labels`. Labels on the `VirtualMachine`'s own `metadata` are not copied to the pod, so put the label in the template. This Service sends port 2222 to port 22 on any VM with that label:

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

Save it as `vm-example-service.yaml` and apply it:

```console
$ kubectl apply -f vm-example-service.yaml
```

Instead of the YAML file, you can create a Service with `virtctl expose`. Use one method or the other, because both create a Service named `vm-example-service`. The hand-written Service above has no owner and lives until you delete it. Since KubeVirt v1.9, the Service `virtctl expose` creates has an `ownerReference` to the resource you expose, so Kubernetes deletes the Service with it. Expose the `virtualmachine` when the Service should survive stop and start cycles and go away when you delete the VM:

```console
$ virtctl expose virtualmachine vm-example --name vm-example-service --port 2222 --target-port 22
```

Exposing a `virtualmachineinstance` instead makes that one running instance the owner. Stopping the VM deletes the instance, and its Service with it, even though the VM remains.

`ClusterIP` is the default type. It fits a VM that only things inside the cluster reach, such as a bastion VM that other pods connect to over SSH. Add `--type NodePort` or `--type LoadBalancer` for a Service reachable from outside the cluster; [the Kubernetes Field Manual](/docs/kubernetes/) explains the Service types.

## Live Migrate a Virtual Machine

Live migration moves a running VM to another node without stopping it. You use it to drain a node for maintenance without shutting down its VMs. A pod has no equivalent: Kubernetes deletes a pod and starts a new one from its spec. A migrated VM keeps running, with its memory and open connections, while KubeVirt copies it to the new node.

A VM can migrate only when two conditions hold:

- **Shared storage.** Every PVC disk must use the ReadWriteMany (RWX) access mode, so both the source node and the destination node can reach it during the move. The exception is a volume that KubeVirt is itself migrating to new storage (volume migration). [Share a Volume Between Pods](/docs/longhorn/#share-a-volume-between-pods) in the Longhorn manual and [the Rook manual](/docs/rook/) cover RWX storage if your cluster has none.
- **No bridge binding on the pod network.** KubeVirt connects a VM to the pod network with an interface binding. The `masquerade` binding supports migration; the `bridge` binding on the pod network does not. The upstream default binding is `bridge` unless the cluster configuration overrides it, so set `masquerade` explicitly, as `vm-example.yaml` does, when a VM must migrate.

Check whether KubeVirt considers the VM migratable. The VMI's `LiveMigratable` condition is `True`, or `False` with a reason that names the blocker:

```console
$ kubectl get vmi vm-example -o jsonpath='{.status.conditions[?(@.type=="LiveMigratable")]}{"\n"}'
```

Start a migration with `virtctl`:

```console
$ virtctl migrate vm-example
```

To start a migration from automation instead of a shell, create a `VirtualMachineInstanceMigration` (VMIM) object. It does the same thing:

```yaml
apiVersion: kubevirt.io/v1
kind: VirtualMachineInstanceMigration
metadata:
  name: vm-example-migration
spec:
  vmiName: vm-example
```

Watch progress on the VMI. The migration state block in `status` shows the source node, target node, and whether the migration completed or failed:

```console
$ kubectl get vmi vm-example -o yaml
```

A migration copies memory while the guest keeps writing to it. If the guest writes memory faster than the network copies it, the migration does not finish. Two timeouts stop a migration that cannot finish:

- `progressTimeout` (150 seconds by default) cancels a migration that copies no data for that long.
- `completionTimeoutPerGiB` (150 seconds per GiB by default) limits the total time. The limit grows with the size of the VM. For example, a VM with 8 GiB of memory times out after 1200 seconds. With the default settings, KubeVirt then cancels the migration.

Both settings live under `spec.configuration.migrations` in the `KubeVirt` custom resource. Two more settings there help a busy VM finish. Both are `false` by default:

- `allowAutoConverge` slows the guest's CPUs until the copy catches up.
- `allowPostCopy` changes what happens at the completion timeout: the VM moves to the destination node and fetches the rest of its memory from the source node as it needs it. A network failure during that phase can crash the VM.

Cancel a migration in progress:

```console
$ virtctl migrate-cancel vm-example
```

If a VM never migrates because of its memory write rate, reduce the load on the guest during the migration, or stop the VM and start it again on another node when the workload can accept a short outage.

## Upgrade KubeVirt and CDI

You upgrade KubeVirt by applying the operator manifest of the newer version. The operator then replaces its own components (`virt-api`, `virt-controller`, `virt-handler`) with the new version. You do not delete anything first.

Upgrades go one release at a time. The KubeVirt documentation supports an upgrade from release N-1 to N only. Between minor versions, start from the latest patch of the older minor version and go to the latest patch of the next one. For example, to go from v1.8 to v1.10, upgrade to the latest v1.8 patch, then to the latest v1.9 patch, then to the latest v1.10 patch. Within one minor version, the documentation supports one patch step at a time, such as v1.9.3 to v1.9.4.

Set the version you are upgrading to:

```console
$ export KUBEVIRT_VERSION=<new-version>
```

Apply that version's operator manifest, the same way you installed it:

```console
$ kubectl apply --server-side -f https://github.com/kubevirt/kubevirt/releases/download/${KUBEVIRT_VERSION}/kubevirt-operator.yaml
```

Watch the rollout. The command returns before the rollout ends, so check the `status` section, including its version fields and conditions, until it reports the new version as available:

```console
$ kubectl get kubevirt kubevirt -n kubevirt -o yaml
```

### Decide How Running VMs Move to the New Version

By default, an upgrade does not touch running VMs. Each VMI keeps running in the virt-launcher pod it started with, at the old version, until it migrates or restarts. If you do nothing, your cluster runs a mix of old and new virt-launcher versions until every VM restarts.

To move running VMs automatically, set `spec.workloadUpdateStrategy.workloadUpdateMethods` in the `KubeVirt` custom resource:

- `LiveMigrate` live migrates each migratable VM into a new pod at the new version. VMs that cannot migrate stay as they are.
- `Evict` shuts down the VM's pod. A VM whose run strategy restarts it comes back at the new version.

With both methods set, KubeVirt migrates every VM it can and evicts only the rest. `LiveMigrate` alone is the least disruptive choice. Choose before the upgrade, not during an incident.

This merge patch turns on `LiveMigrate`. To add `Evict`, use `["LiveMigrate","Evict"]` as the list:

```console
$ kubectl patch kubevirt kubevirt -n kubevirt --type merge -p '{"spec":{"workloadUpdateStrategy":{"workloadUpdateMethods":["LiveMigrate"]}}}'
```

### Upgrade CDI

Upgrade CDI the same way, with `CDI_VERSION` and the `cdi-operator.yaml` manifest. CDI has its own release schedule. Read both projects' release notes for any minimum version of the other project before you upgrade either one.

## Failure Modes and Fixes

Most VM failures show up in one of three places: the `STATUS` column of `kubectl get vm`, the phase of the DataVolume, or the events on the VMI and its virt-launcher pod. Start with `kubectl get vm` and `kubectl describe vmi <name>`.

### `virt-host-validate` Fails on `/dev/kvm`

Symptom: `virt-host-validate qemu` reports `FAIL` on the hardware virtualization check or on the `/dev/kvm` checks. Likely causes, in order: the node is a VM with nested virtualization turned off at its hypervisor; CPU virtualization is turned off in the server's firmware; the `kvm_intel` or `kvm_amd` kernel module is not loaded.

Check whether the device exists on the node:

```console
$ ls -l /dev/kvm
```

Check whether a KVM kernel module is loaded:

```console
$ lsmod | grep kvm
```

If the CPU supports virtualization but no `kvm` module is listed, load the module for your CPU. This example is for Intel; use `kvm_amd` on AMD:

```console
$ sudo modprobe kvm_intel
```

Fix: turn on nested virtualization at the layer below the node if you control it, turn on CPU virtualization in the firmware, or load the missing module. If none of these is possible, set `useEmulation: true` as [Check Node Readiness for Virtualization](#check-node-readiness-for-virtualization) shows, and accept the slower VMs.

### The VM Never Starts (VMI Stuck in Scheduling or Pending)

Symptom: `kubectl get vmi` shows the VMI in `Scheduling` or `Pending`, or `kubectl get vm` shows a status such as `ErrorUnschedulable`, `DataVolumeError`, `ErrorPvcNotFound` or `WaitingForVolumeBinding`. Likely causes, in order: no node has enough free CPU or memory for the VM; the virt-launcher pod cannot start for a reason any pod can have (image pull, taints, a node selector); the DataVolume has not finished importing.

Read the VM's status and the events on the VMI. The events name the blocker:

```console
$ kubectl describe vmi <name>
```

Find the virt-launcher pod and check its status, as you would for any stuck pod:

```console
$ kubectl get pods -n <namespace> -l kubevirt.io=virt-launcher
```

Check the DataVolume before you assume a scheduling problem:

```console
$ kubectl get datavolume <name>
```

Fix: lower the VM's resource requests or add node capacity; fix the pod-level blocker as [the Kubernetes Field Manual](/docs/kubernetes/) describes for pending pods; or follow the next entry for a stalled import. The virt-launcher pod requests more memory than the guest's memory, to cover QEMU itself, so a node with exactly the guest's memory free is not enough.

### DataVolume Import Fails or Never Finishes

Symptom: `kubectl get datavolume` shows a phase other than `Succeeded`, such as `ImportInProgress` for a long time or `Failed`, and the VM never starts. `WaitForFirstConsumer` and `PendingPopulation` are not failures: the import starts when you start the VM. Likely causes, in order: the cluster cannot reach the source URL or registry; the storage class cannot provide the requested size; the cluster runs disconnected from the internet and has no path to the source at all.

Read the DataVolume's events and conditions:

```console
$ kubectl describe datavolume <name>
```

Find the importer pod. CDI labels it `app=containerized-data-importer`. Its name starts with `importer-`, followed by the PVC name, or by `prime-` and an ID when CDI fills the volume through a temporary PVC:

```console
$ kubectl get pods -n <namespace> -l app=containerized-data-importer
```

Read the importer pod's log, which names the failure:

```console
$ kubectl logs -n <namespace> <importer-pod-name>
```

Fix: open network access to the source, change the storage request or storage class, or mirror the image to a server or registry the cluster can reach. Mirroring disk images works like mirroring container images, which [the containerd manual](/docs/containerd/) and [the CRI-O manual](/docs/cri_o/) cover.

### `virtctl image-upload` Says the PVC Is Not Bound

Symptom: `virtctl image-upload` stops with `cannot upload to DataVolume in WaitForFirstConsumer phase, make sure the PVC is Bound, or use force-bind flag`. On some storage the message names the `PendingPopulation` phase instead. Cause: the storage class uses the `WaitForFirstConsumer` binding mode, so the PVC waits for a pod that never comes. Check the storage class's binding mode:

```console
$ kubectl get storageclass
```

Fix: run the upload again with `--force-bind` added. If the upload fails to connect at all, check that the `kubectl port-forward` to `cdi-uploadproxy` is still running.

### Console or VNC Connects but Shows Nothing

Symptom: `virtctl console` or `virtctl vnc` connects without an error but shows no boot messages, no prompt or a black screen. Likely causes, in order: the guest is still early in boot and has not written to that display yet; the guest's boot loader or operating system does not use the console type you connected with; the VMI is not actually `Running`.

Check the VMI's phase:

```console
$ kubectl get vmi <name> -o jsonpath='{.status.phase}{"\n"}'
```

If the phase is `Running`, read the virt-launcher pod's log, which carries QEMU's boot and device messages. Find the pod name with `kubectl get pods -l kubevirt.io=virt-launcher`:

```console
$ kubectl logs -n <namespace> <virt-launcher-pod-name>
```

Fix: press `Enter` in the serial console to bring up a login prompt the guest has already printed. Most cloud images write to the serial console, so use `virtctl console` for them. A guest built only for a graphical screen shows nothing on the serial console, so use `virtctl vnc`. Match the connection to how the image is configured.

### `virtctl ssh` Fails With Permission Denied

Symptom: `virtctl ssh` connects, but the guest rejects the login with `Permission denied (publickey)`. Likely causes, in order: the SSH client offered the wrong key (without `-i`, it offers only your SSH agent's keys and default keys); the user name is not the image's default user; cloud-init did not install your key because the image has no cloud-init or the `cloudInitNoCloud` volume is missing.

Run the command again with your key named and SSH debug output turned on, and read which keys it offers:

```console
$ virtctl ssh -i ~/.ssh/id_ed25519 --local-ssh-opts="-v" <user>@vm/<vm-name>
```

Fix: pass the right key with `-i`; use the image's documented default user; or add the `cloudInitNoCloud` volume from `vm-example.yaml` and restart the VM. Cloud-init applies the key on first boot, and some images only on the first boot.

### Live Migration Never Starts or Never Completes

Symptom: `virtctl migrate` is refused, or a `VirtualMachineInstanceMigration` shows no progress, stalls, or ends in `Failed`. Likely causes, in order: a disk is not on ReadWriteMany storage; the pod network uses the `bridge` binding; the guest writes memory faster than the migration can copy it, so KubeVirt cancels it at `progressTimeout` or `completionTimeoutPerGiB`.

Check the VMI's `LiveMigratable` condition, which names a storage or network blocker:

```console
$ kubectl get vmi <name> -o jsonpath='{.status.conditions[?(@.type=="LiveMigratable")]}{"\n"}'
```

Check the access mode on the VM's PVC:

```console
$ kubectl get pvc <pvc-name> -o jsonpath='{.spec.accessModes}{"\n"}'
```

Fix: move the disk to an RWX storage class, or change the pod network binding to `masquerade`. For a VM that writes memory too fast, turn on `allowAutoConverge`, reduce the guest's load during the move, or cancel the migration and stop and start the VM instead:

```console
$ virtctl migrate-cancel <vm-name>
```

## Choosing KubeVirt

The real question is usually not KubeVirt against another VM platform. It is whether a workload needs a VM at all, once you can run VMs on the same cluster as your containers.

A workload that only needs stronger isolation, not its own kernel, fits better in an ordinary pod. Use a sandboxed runtime through [RuntimeClass](/docs/cri_o/#runtime-classes-and-sandboxed-workloads), or stricter Pod Security settings from [the Kubernetes Security manual](/docs/kubernetes_security/). Use a VM through KubeVirt when the workload needs a different kernel or operating system from your nodes, needs kernel features or drivers a container cannot provide, or is an existing application that ships only as a VM image and is not worth rebuilding as a container.

Against a separate hypervisor cluster, KubeVirt's advantage is operational. One Kubernetes control plane, one set of RBAC rules, one monitoring stack and one upgrade process cover both containers and VMs. The cost is shared risk. VMs share node capacity and cluster availability with every container, and a cluster-wide KubeVirt upgrade touches every VM's platform, the same way a Kubernetes upgrade touches every pod's.

Plan node capacity from measurement, not from the sum of guest memory. Each virt-launcher pod requests more memory than its guest gets, to cover QEMU and device emulation. A node that seems to have room for one more VM by guest memory alone can still fail to schedule it.

## Quick Reference

These are the commands from this manual that you come back to. `<vm>` is a `VirtualMachine` name.

| Task | Command |
| --- | --- |
| Install the operator | `kubectl apply --server-side -f https://github.com/kubevirt/kubevirt/releases/download/<version>/kubevirt-operator.yaml` |
| Trigger the install | `kubectl apply --server-side -f https://github.com/kubevirt/kubevirt/releases/download/<version>/kubevirt-cr.yaml` |
| Wait for KubeVirt to be ready | `kubectl -n kubevirt wait kv kubevirt --for condition=Available --timeout=5m` |
| Check node virtualization support | `virt-host-validate qemu` |
| Turn on software emulation | `kubectl patch kubevirt kubevirt -n kubevirt --type merge -p '{"spec":{"configuration":{"developerConfiguration":{"useEmulation":true}}}}'` |
| Install the CDI operator | `kubectl apply -f https://github.com/kubevirt/containerized-data-importer/releases/download/<version>/cdi-operator.yaml` |
| Trigger the CDI install | `kubectl apply -f https://github.com/kubevirt/containerized-data-importer/releases/download/<version>/cdi-cr.yaml` |
| Check a DataVolume import | `kubectl get datavolume <name>` |
| List VMs and their status | `kubectl get vm` |
| Start or stop a VM | `virtctl start <vm>`, `virtctl stop <vm>` |
| Force a stop | `virtctl stop <vm> --grace-period 0 --force` |
| Serial console or VNC | `virtctl console <vm>`, `virtctl vnc <vm>` |
| SSH into a VM | `virtctl ssh -i <key-file> <user>@vm/<vm>` |
| Copy a file into a VM | `virtctl scp -i <key-file> <file> <user>@vm/<vm>:<path>` |
| Forward a local port into a VM | `virtctl port-forward vm/<vm>/<namespace> <local-port>:<vm-port>` |
| Upload a local disk image | `virtctl image-upload dv <name> --size=<size> --image-path=<file> --uploadproxy-url=<url>` |
| Expose a VM with a Service | `virtctl expose virtualmachine <vm> --name <service> --port <port> --target-port <vm-port>` |
| Check whether a VM can migrate | `kubectl get vmi <vm> -o jsonpath='{.status.conditions[?(@.type=="LiveMigratable")]}'` |
| Live migrate or cancel | `virtctl migrate <vm>`, `virtctl migrate-cancel <vm>` |
| Move running VMs to a new version on upgrade | `kubectl patch kubevirt kubevirt -n kubevirt --type merge -p '{"spec":{"workloadUpdateStrategy":{"workloadUpdateMethods":["LiveMigrate"]}}}'` |
| Delete a VM and its template disks | `kubectl delete vm <vm>` |

| Setting | Default | Meaning |
| --- | --- | --- |
| `spec.configuration.developerConfiguration.useEmulation` | `false` | Software emulation when a node has no hardware virtualization |
| `runStrategy: Halted` | Not applicable | Creates a `VirtualMachine` without starting it |
| DataVolume phase `WaitForFirstConsumer` or `PendingPopulation` | Not applicable | Import waits for the VM to start; not a failure |
| Live migration storage | ReadWriteMany PVC | Required for every PVC disk, unless that volume is being migrated |
| Live migration pod network binding | `masquerade` | Supports migration; `bridge` on the pod network does not |
| `spec.configuration.migrations.progressTimeout` | `150` (seconds) | Cancels a migration that makes no progress for this long |
| `spec.configuration.migrations.completionTimeoutPerGiB` | `150` (seconds per GiB) | Cancels a migration that runs longer than this |
| `spec.configuration.migrations.allowAutoConverge` | `false` | Slows guest CPUs so a busy VM's migration can finish |
| `spec.configuration.migrations.allowPostCopy` | `false` | At the completion timeout, moves the VM and fetches the rest of its memory on demand |
| `spec.workloadUpdateStrategy.workloadUpdateMethods` | Empty (VMs untouched) | `LiveMigrate`, `Evict`, or both, to move running VMs to a new version |

## Sources

- [KubeVirt user guide: installation](https://kubevirt.io/user-guide/cluster_admin/installation/): the operator and custom resource manifest commands, the wait command, `virt-host-validate`, the emulation fallback, and the host kernel recommendation.
- [KubeVirt user guide: updating and deletion](https://kubevirt.io/user-guide/cluster_admin/updating_and_deletion/): the N-1 to N upgrade rule, operator-based upgrades, and `workloadUpdateStrategy`.
- [KubeVirt releases](https://github.com/kubevirt/kubevirt/releases): versions and release dates, including v1.10.0, and the `virtctl` binaries.
- [KubeVirt Kubernetes compatibility policy](https://github.com/kubevirt/kubevirt/blob/main/docs/kubernetes-compatibility.md): support for the three most recent Kubernetes minor versions.
- [virtctl client tool](https://kubevirt.io/user-guide/user_workloads/virtctl_client_tool/): installing `virtctl` by direct download or as a krew plugin.
- [Accessing virtual machines](https://kubevirt.io/user-guide/user_workloads/accessing_virtual_machines/): `virtctl console`, `vnc`, `ssh`, `scp` and `port-forward`, and the `vm/<name>/<namespace>` target format.
- [VirtualMachine lifecycle](https://kubevirt.io/user-guide/user_workloads/lifecycle/): `virtctl start` and `stop`, including forced stops.
- [Live migration](https://kubevirt.io/user-guide/compute/live_migration/): the `VirtualMachineInstanceMigration` object, `virtctl migrate`, storage and network limitations, and the migration timeout and convergence settings.
- [Disks and volumes](https://kubevirt.io/user-guide/storage/disks_and_volumes/): the `dataVolumeTemplates` pattern, HTTP and registry sources, and `cloudInitNoCloud` volumes.
- [Service objects](https://kubevirt.io/user-guide/network/service_objects/): exposing a VMI with a Kubernetes Service and `virtctl expose`.
- [KubeVirt v1.10.0 configuration defaults](https://github.com/kubevirt/kubevirt/blob/v1.10.0/pkg/virt-config/virt-config.go): `DefaultNetworkInterface` is `bridge`.
- [virtctl expose source, v1.10.0](https://github.com/kubevirt/kubevirt/blob/v1.10.0/pkg/virtctl/expose/expose.go): the exposed VM or VMI becomes the Service's owner.
- [CDI releases](https://github.com/kubevirt/containerized-data-importer/releases): CDI versions and release dates, including v1.67.0.
- [CDI DataVolumes](https://github.com/kubevirt/containerized-data-importer/blob/main/doc/datavolumes.md): DataVolume phases.
- [CDI WaitForFirstConsumer handling](https://github.com/kubevirt/containerized-data-importer/blob/main/doc/waitforfirstconsumer-storage-handling.md): why an import waits for the first consumer.
- [CDI volume populators](https://github.com/kubevirt/containerized-data-importer/blob/main/doc/cdi-populators.md): the `PendingPopulation` phase and the temporary PVC CDI fills.
- [CDI image upload](https://github.com/kubevirt/containerized-data-importer/blob/main/doc/upload.md): the upload proxy and exposing it for a test.
- [virtctl image-upload source](https://github.com/kubevirt/kubevirt/blob/main/pkg/virtctl/imageupload/imageupload.go): the `image-upload` flags, including `--force-bind`, and the unbound PVC error message.
- [CNCF project page: KubeVirt](https://www.cncf.io/projects/kubevirt/): the project's maturity level and graduation date.
