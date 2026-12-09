---
title: Your First Platform
description: Understand one Linux service before adding clusters, fleet management, and disconnected delivery.
---

**Goal:** explain how one service starts, gets its configuration, produces useful work,
and recovers from a failure. You do not need a Kubernetes cluster to begin.

**Bring:** a disposable Linux lab you control, permission to administer it, and a way to
recover it. Read each linked lab's prerequisites before running commands.

## 1. Understand the parts

A **host** is the machine running your workload. A **process** is a running program.
A **service manager** starts and supervises processes. A **container image** packages an
application and its userspace dependencies; it does not remove the host from the system.
A **platform** supplies a repeatable way for people to deliver and operate their workloads.

Start with the [Linux and systemd reference](/docs/linux_systemd/). Concentrate on system
state, service status, and journals. You can leave the rest for later.

**Check your understanding:** can you tell the difference between a running process,
a listening port, and a successful application request?

## 2. Run one service

Open [Containers as Systemd Services](/tutorials/podman-quadlet-services/). It uses Podman
and Quadlet to manage a container through systemd. That tutorial requires a suitable Linux
host and administrative access; it also identifies the image source.

Read the prerequisites and configuration before applying anything. Use the tutorial's
verification steps, then explain which file declares the service and where its logs go.

**Done when:** you can identify the intended configuration, observe the running service,
and explain how it will start after a reboot. A successful command alone is not the result.

## 3. Check useful behaviour

Read [Build Health Checks That Can Actually Fail](/blog/health-checks-that-can-fail/).
Then write down the smallest useful operation your service should perform.

In your disposable lab, stop the service intentionally and observe the failure. Compare
that with an application-level failure: can the process be alive while the useful operation
fails? Record what you expected and what you actually observed.

**Done when:** your check distinguishes a working service from the failure you introduced.

## 4. Add one constraint

Choose a direction only after the first service makes sense:

- **Connect two machines:** [WireGuard mesh tutorial](/tutorials/wireguard-mesh/).
- **Plan disconnected delivery:** [What offline-ready needs to prove](/learn/offline-delivery-lessons/).
- **Evaluate orchestration:** [When not to use Kubernetes](/blog/when-not-to-use-kubernetes/).

## Keep a small engineering record

For each lab, write five lines: the goal, the environment and versions, the change, the
check, and the recovery path. Keep credentials out of the record.

An AI assistant can help explain unfamiliar output or challenge a proposed plan. Give it
the relevant source and your versions. Ask what evidence would disprove its explanation.
Verify generated commands before running them, and do not mistake a fluent answer for a
successful test.
