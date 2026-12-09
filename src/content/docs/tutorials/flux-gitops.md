---
title: GitOps from Zero with Flux
description: Bootstrap Flux onto a cluster, deploy through Git alone, and watch the agent erase manual drift.
sidebar:
  order: 5
  badge: { text: 'solid', variant: 'success' }
---

GitOps is a pull, not a push: nothing and nobody has deploy access to the cluster, and an
agent inside it fetches desired state from Git, diffs it against reality, and corrects the
difference, forever. Audit becomes `git log`, rollback becomes `git revert`, and disaster
recovery becomes "bootstrap a fresh cluster against the same repository and wait."

Two terms before we start. A Flux *source* answers "where does desired state come from" (a
`GitRepository`). An *applier* answers "what do I do with it" (a `Kustomization`). Every Flux
debugging session is those two questions in order: is the source ready, then is the apply
ready.

Commands verified against the Flux installation and getting-started documentation (Flux v2
release line).

## Prerequisites

- A Kubernetes cluster and `kubectl` pointed at it. A k3d scratch cluster works, or the
  three-node build from [Three-Node k3s with MetalLB](/tutorials/k3s-cluster-metallb/).
- The `flux` CLI installed (on macOS: `brew install fluxcd/tap/flux`).
- A GitHub account and a personal access token with repository permissions, for the
  bootstrap. (Any Git host Flux supports works; the flags differ slightly.)

## Step 1: Check the preconditions

Let Flux check the cluster before you commit to it:

```sh
flux check --pre
```

Fix anything it flags. A bootstrap onto a broken cluster fails halfway and leaves you
cleaning up.

## Step 2: Bootstrap

Export your token for the CLI:

```sh
export GITHUB_TOKEN=<your-pat>
```

Bootstrap Flux. This installs the controllers, creates the repository if it does not exist,
commits Flux's own manifests under the given path, and sets Flux to manage itself from that
repository:

```sh
flux bootstrap github --token-auth --owner=<your-github-username> --repository=flux-lab --branch=main --path=clusters/lab --personal
```

Verify the self-managing loop closed:

```sh
flux get kustomizations
```

The `flux-system` Kustomization should show `Ready: True`. From this moment, the cluster has
a standing agent whose job is to make reality match that repository.

## Step 3: Declare an app, in Git

Clone your new control repository; every change from here on goes through it:

```sh
git clone https://github.com/<your-github-username>/flux-lab
```

Inside the clone, generate a source manifest for the demo app:

```sh
flux create source git podinfo --url=https://github.com/stefanprodan/podinfo --branch=master --interval=1m --export > clusters/lab/podinfo-source.yaml
```

Generate the applier:

```sh
flux create kustomization podinfo --target-namespace=default --source=podinfo --path=./kustomize --prune=true --interval=30m --export > clusters/lab/podinfo-kustomization.yaml
```

Two fields deserve a pause before you commit them. `interval` is a staleness promise: the
source is never more than a minute behind Git, and the applier re-renders and re-applies
every 30 minutes even when nothing changed, which is what stamps out manual edits. And
`prune: true` means removal from Git is removal from the cluster. Prune deletes real
workloads; when you later move resources between Kustomizations, read the plan first with
`flux diff kustomization`.

## Step 4: Deploy by pushing

Stage, commit, and push the two manifests:

```sh
git add clusters/lab && git commit -m "deploy podinfo" && git push
```

Watch Flux notice and converge:

```sh
flux get kustomizations --watch
```

When `podinfo` shows `Ready: True` with the new revision, prove the app exists even though
you never applied anything:

```sh
kubectl -n default get deploy podinfo
```

That is the whole inversion: the deploy action was a `git push`, and the cluster credential
never left the cluster.

## Step 5: Run the drill that teaches the real lesson

Delete the app the way a tired operator or an intruder would:

```sh
kubectl -n default delete deployment podinfo
```

Trigger a reconcile rather than waiting out the interval:

```sh
flux reconcile kustomization podinfo --with-source
```

Watch the deployment return, unbidden:

```sh
kubectl -n default get deploy podinfo
```

At the configured interval this correction happens with nobody at the keyboard. Drift is not
a finding at audit time; it is a condition the agent erases and reports.

## Step 6: Roll back the GitOps way

Revert the last change in the control repository:

```sh
git revert --no-edit HEAD && git push
```

Watch the cluster follow the revert. The ledger now shows the change and the un-change, both
attributable, both reviewable. No `kubectl` was harmed in the making of this rollback.

## Step 7: Know your triage path

When something does not converge, debug in dependency order, source first, applier second,
workload third. One screen shows everything:

```sh
flux get all -A
```

Read the `Suspended` column too; a resource suspended during maintenance and forgotten is a
classic "everything says Ready but the app is stale." For detail, `flux events` and
`flux logs` carry the story.

## What you now have

A cluster whose desired state lives in one reviewed repository, an agent that corrects drift
on a timer, rollback as a one-line revert, and a rebuild story that is "bootstrap against the
same repo." In a disconnected deployment, the same design points the source at a Git mirror
or OCI registry inside the enclave, so last-known-good desired state keeps reconciling
through a WAN outage; the delivery side of that story is
[Package an App for the Airgap with Zarf](/tutorials/zarf-airgap-delivery/).
