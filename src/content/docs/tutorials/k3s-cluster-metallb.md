---
title: Three-Node k3s with MetalLB
description: Build an HA Kubernetes cluster on your own metal with embedded etcd and real load-balanced services.
sidebar:
  order: 1
  badge: { text: 'solid', variant: 'success' }
---

Cloud Kubernetes hands you a load balancer. On your own metal, a `LoadBalancer` service sits
in `Pending` forever unless something answers for it. This build gives you a three-node k3s
cluster with embedded etcd for the control plane and MetalLB answering for services, which is
the smallest shape that behaves like a real cluster.

## Prerequisites

- Three Linux machines on one L2 network. This build uses `node-01.example.test`
  (192.168.40.11), `node-02.example.test` (192.168.40.12), and `node-03.example.test`
  (192.168.40.13).
- Root access on all three, and outbound internet for the install (see the airgap note at
  the end).
- A block of unused addresses on the same subnet for MetalLB to hand out. This build reserves
  192.168.40.200 to 192.168.40.220. Keep them outside your DHCP range.
- A shared secret for cluster join. Generate one and keep it somewhere safe; it is a
  credential.

k3s bundles a simple load balancer called ServiceLB. You must disable it, or it will fight
MetalLB for every service.

## Step 1: Initialize the first server

On `node-01`, install k3s as the founding server. `--cluster-init` enables embedded etcd,
and `--disable=servicelb` clears the field for MetalLB:

```sh
curl -sfL https://get.k3s.io | K3S_TOKEN=<your-secret> sh -s - server --cluster-init --disable=servicelb
```

Verify the first node is up before touching the others:

```sh
sudo k3s kubectl get nodes
```

You want one node in `Ready`. If it is not, stop here; a broken first node poisons everything
after it.

## Step 2: Join the second and third servers

On `node-02`, join as a server, pointing at the first node and using the same token:

```sh
curl -sfL https://get.k3s.io | K3S_TOKEN=<your-secret> sh -s - server --server https://192.168.40.11:6443 --disable=servicelb
```

Repeat the same command on `node-03`.

Verify the quorum from any node:

```sh
sudo k3s kubectl get nodes
```

All three nodes should show `Ready` with the roles `control-plane,etcd,master`. Three etcd
members is a real quorum: the cluster survives any one node failing. Two would be worse than
one, so do not stop at two.

## Step 3: Set up kubectl access from your workstation

Copy the kubeconfig off the first node:

```sh
sudo cat /etc/rancher/k3s/k3s.yaml
```

Save it on your workstation as `~/.kube/config-lab`, replace `127.0.0.1` in the `server:`
line with `192.168.40.11`, and point your shell at it:

```sh
export KUBECONFIG=~/.kube/config-lab
```

Verify the far view matches the near view:

```sh
kubectl get nodes
```

## Step 4: Install MetalLB

Apply the native-mode manifest (check the MetalLB site for the current release and pin it;
this build uses v0.16.1):

```sh
kubectl apply -f https://raw.githubusercontent.com/metallb/metallb/v0.16.1/config/manifests/metallb-native.yaml
```

Wait for the controller and speakers to come up:

```sh
kubectl -n metallb-system get pods
```

You want one `controller` pod and one `speaker` pod per node, all `Running`. Note for other
distributions: if your cluster runs kube-proxy in IPVS mode, you must enable strict ARP in
the kube-proxy config first; k3s defaults do not need this.

## Step 5: Give MetalLB its address pool

Create a file named `metallb-pool.yaml` with the pool and an L2 advertisement:

```yaml
apiVersion: metallb.io/v1beta1
kind: IPAddressPool
metadata:
  name: lab-pool
  namespace: metallb-system
spec:
  addresses:
    - 192.168.40.200-192.168.40.220
---
apiVersion: metallb.io/v1beta1
kind: L2Advertisement
metadata:
  name: lab-l2
  namespace: metallb-system
spec:
  ipAddressPools:
    - lab-pool
```

Apply it:

```sh
kubectl apply -f metallb-pool.yaml
```

In L2 mode, one node answers ARP for each service address. No BGP, no router configuration,
which is the right trade at this size.

## Step 6: Prove it with a real service

Deploy something visible:

```sh
kubectl create deployment hello --image=ghcr.io/stefanprodan/podinfo:6.10.1
```

Expose it as a `LoadBalancer` service:

```sh
kubectl expose deployment hello --type=LoadBalancer --port=80 --target-port=9898
```

Watch the service get a real address from your pool:

```sh
kubectl get svc hello
```

`EXTERNAL-IP` should show something like `192.168.40.200` within seconds. If it sits in
`Pending`, ServiceLB is still running or the pool never applied; fix that before moving on.

Verify from your workstation, which is the test that counts:

```sh
curl http://192.168.40.200
```

You should get podinfo's JSON greeting from an address no single node owns.

## Step 7: Prove the HA claim

Kill a node, politely or not. On `node-03`:

```sh
sudo systemctl stop k3s
```

From your workstation, confirm the cluster still answers and the service still serves:

```sh
kubectl get nodes
```

`node-03` shows `NotReady`, the API keeps working (quorum of two holds), and the `curl` from
step 6 still returns. If the service address was being answered by the stopped node, MetalLB
moves it; allow a few seconds. Restart k3s on `node-03` and watch it return to `Ready`.

## What you now have

A three-node Kubernetes cluster with a replicated control plane that survives one node
failing, and a load balancer that hands real addresses on your network to any `LoadBalancer`
service. This is the substrate the GitOps tutorial builds on:
[GitOps from Zero with Flux](/tutorials/flux-gitops/).

**Airgap note.** This build pulls the installer and images from the internet, which is right
for a lab. For a disconnected site, k3s publishes an airgap install path (binary plus images
tarball staged locally), and the application layer travels as a signed package: see
[Package an App for the Airgap with Zarf](/tutorials/zarf-airgap-delivery/).
