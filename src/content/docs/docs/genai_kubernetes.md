---
title: "Generative AI on Kubernetes Field Manual"
description: "Run generative AI as a platform service on Kubernetes: schedule and share GPUs, serve models with vLLM, KServe and llm-d, autoscale on queue depth, cache and sign model weights, and operate the stack on a disconnected network."
sidebar:
  label: "Generative AI on Kubernetes"
  order: 127
---

Download the [Generative AI on Kubernetes PDF](/field-manuals/genai_kubernetes.pdf) for offline use, the [EPUB](/field-manuals/epub/genai_kubernetes.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#generative-ai-on-kubernetes-field-manual).

## About This Manual

This manual builds and operates a Kubernetes platform for GPU model serving. It covers scheduling, deployment, scaling, model storage, retrieval and operations, with worked examples using vLLM and KServe; optional sections cover llm-d, fine-tuning jobs and running disconnected. It does not teach how a language model works, prompting, choosing a model or the basic single-server deploy; [the LLMs and Agents manual](/docs/llms_agents/) owns those, so read it first. Tool servers belong to [the MCP Agents manual](/docs/mcp_agents/) and agent loops to [the Harnesses, Graphs, and Loops manual](/docs/agent_harnesses/). It is for platform engineers who give other teams a model endpoint they can depend on. You need working [Kubernetes](/docs/kubernetes/) and [Helm](/docs/helm/) knowledge and administrator access to a lab cluster with an NVIDIA GPU node.

Everything here was checked against official documentation and release pages on 2026-12-12, against Kubernetes 1.37, the **NVIDIA GPU Operator v26.7.3** (2026-11-17, bundling device plugin v0.20.2 and DCGM Exporter 4.9.0), **vLLM v0.35.0** (2026-12-08), **KServe v0.21.0**, **llm-d v1.1.0**, the **Gateway API Inference Extension v1.6.2**, **KEDA 2.21.1**, **Kueue 0.21.1**, **Kubeflow Trainer 2.4.0**, **KubeRay 1.8.0**, **pgvector 1.0.0** on **CloudNativePG 1.31.0**, **Qdrant 1.20.3** and Sigstore **`model-signing` 1.1.1**. On the Cloud Native Computing Foundation (CNCF) maturity ladder (sandbox, incubating, graduated), checked on cncf.io the same day, KServe is **incubating** (since 2025-09-29), llm-d is **sandbox** (since 2026-03-12), and Kubeflow and KEDA are **graduated**. The `$` is the shell prompt; do not type it.

## Purpose and Scope

A generative AI platform is the set of cluster services that turns "a team wants a model" into an endpoint with an owner, a quota, a dashboard and an upgrade path. A model's **weights** are its learned numbers, stored as files of many gigabytes. **Inference** is running the model on a request to produce an answer, and a **model server** is the program that loads the weights onto a GPU and answers inference requests over HTTP. Without a platform, each team rents a GPU machine, downloads weights from the internet and hands out an address. That works until the second team arrives, the machine reboots, or the network has no internet.

Kubernetes suits this because model serving is mostly ordinary platform work: Deployments, Services, probes, autoscaling, storage and secrets. Four things make it different from serving a web app:

- **GPUs are scarce, whole devices.** The scheduler counts GPUs as integers. A pod that asks for one gets all of it unless you set up sharing.
- **Model servers start slowly.** Loading tens of gigabytes of weights into GPU memory takes minutes, so probes, rollouts and autoscaling must allow for it.
- **Load is measured in tokens.** A token is a word or a piece of a word, the unit a model reads and writes. One request may produce 5 tokens or 5,000, so CPU and request rate are poor scaling signals; queue depth and token throughput are good ones.
- **GPU memory is usually the limit.** The weights take a fixed share. The rest holds the KV cache, the per-request memory that stores the model's intermediate results (keys and values) for every token in flight, so it does not recompute them for each new token. When it runs out, the server queues requests.

Every request has two phases whose names appear in metrics. **Prefill** reads the whole prompt and produces the first token; it sets **time to first token (TTFT)**. **Decode** produces one token at a time; it sets **time per output token (TPOT)**, also called inter-token latency. A chat user feels TTFT as "is it thinking?" and TPOT as reading speed.

| Layer | What It Does | Projects in This Manual |
| --- | --- | --- |
| Device | Makes GPUs schedulable and shareable | NVIDIA GPU Operator, Dynamic Resource Allocation |
| Serving engine | Loads the model and runs batched inference | vLLM |
| Serving control plane | Turns "serve this model" into workloads | KServe, llm-d |
| Routing | Sends each request to the best replica | Gateway API Inference Extension |
| Scaling and queuing | Scales on queue depth; queues batch work | KEDA, Kueue |
| Data | Weights, caches and vectors | OCI (Open Container Initiative) registry, PersistentVolumeClaims (PVCs), pgvector, Qdrant |
| Operations | Metrics, supply chain, disconnected install | DCGM Exporter, Sigstore model signing, Zarf |

A concrete example: a team wants a help-desk chat model. You install the GPU Operator once, so GPU nodes advertise `nvidia.com/gpu`. You deploy vLLM serving `Qwen/Qwen2.5-7B-Instruct` on one GPU with its weights cached on a volume. KEDA, the event-driven autoscaler, adds a replica when more than five requests wait. [Grafana](/docs/grafana/) shows TTFT beside GPU memory, and the team's namespace has a two-GPU quota. Each later section expands one part of that picture. The figure shows that picture with an inference gateway in front, the routing layer from the table.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/genai_kubernetes-light.svg" alt="A generative AI platform on Kubernetes in three lanes: routing, GPU nodes, and scaling. 1: a team's app sends an OpenAI-style request over HTTPS to the inference gateway. 2: the gateway asks the endpoint picker which model server should answer; the picker reads each vLLM pod's queue depth and KV cache usage. 3: the gateway forwards the request to the chosen vLLM pod on port 8000. Each vLLM pod holds one GPU and loads the model weights from a cached volume. Prometheus scrapes every pod's metrics, and KEDA queries Prometheus for waiting requests and adds a replica when more than five wait." width="760" height="487" loading="lazy" />
  <img class="fig-d" src="/diagrams/genai_kubernetes-dark.svg" alt="" aria-hidden="true" width="760" height="487" loading="lazy" />
  <figcaption>The request path in red goes from the team app through the gateway to one vLLM pod, after the endpoint picker chooses the pod with the shortest queue and most free KV cache. Scaling runs on a separate loop: Prometheus reads each pod's queue, and KEDA adds a replica when requests start to wait.</figcaption>
</figure>

## Deploy a GPU Inference Stack

This section takes you from a bare GPU node to a model that answers requests. The stack goes on in three steps: the GPU Operator through its official Helm chart, a vLLM server as plain manifests, and KServe through its official OCI Helm charts as the managed alternative. The GPU Operator and KServe are cluster operators, so they run only on Kubernetes. The last subsection covers Docker Compose, which applies only to a single GPU host outside Kubernetes.

### On Kubernetes With Helm: The GPU Operator

The NVIDIA GPU Operator is a Kubernetes operator that installs and manages everything a node needs before pods can use its GPUs: the driver, the container toolkit, the device plugin and GPU monitoring. Choose it when you want those managed as one unit. NVIDIA publishes the official chart, [`nvidia/gpu-operator` on Artifact Hub](https://artifacthub.io/packages/helm/gpu-operator/gpu-operator), from the repository `https://helm.ngc.nvidia.com/nvidia`.

Add the chart repository:

```console
$ helm repo add nvidia https://helm.ngc.nvidia.com/nvidia
```

Fetch the current index:

```console
$ helm repo update
```

The operator's driver and toolkit pods need privileged access to the host. If your cluster enforces Pod Security Admission, create the namespace first:

```console
$ kubectl create namespace gpu-operator
```

Then label it so privileged pods are admitted there:

```console
$ kubectl label --overwrite namespace gpu-operator pod-security.kubernetes.io/enforce=privileged
```

Save the settings you change as `values.yaml`. The defaults install everything. The settings you most often change are `driver.enabled` and `toolkit.enabled`, which you turn off for node images that already ship the driver and toolkit. The `mig` setting controls Multi-Instance GPU slices, which [Share One GPU](#share-one-gpu-mig-and-time-slicing) explains:

```yaml
# values.yaml for nvidia/gpu-operator v26.7.3
driver:
  enabled: true          # set false when the node image already ships the NVIDIA driver
toolkit:
  enabled: true          # set false when the NVIDIA Container Toolkit is preinstalled
cdi:
  enabled: true          # inject GPUs through the Container Device Interface (the default)
nfd:
  enabled: true          # set false if Node Feature Discovery already runs in the cluster
mig:
  strategy: single       # how MIG slices are advertised; "mixed" exposes one resource per profile
dcgmExporter:
  enabled: true
  serviceMonitor:
    enabled: true        # needs the Prometheus Operator CRDs; set false without them
daemonsets:
  tolerations:
    - key: nvidia.com/gpu
      operator: Exists
      effect: NoSchedule # matches the taint you put on GPU nodes
```

Install chart version v26.7.3:

```console
$ helm upgrade --install gpu-operator nvidia/gpu-operator --version v26.7.3 --namespace gpu-operator --create-namespace -f values.yaml --wait
```

List the operator pods. Every pod should reach `Running` or `Completed`. The driver pod compiles or loads a kernel module and can take several minutes:

```console
$ kubectl -n gpu-operator get pods
```

The operator records overall health in its `ClusterPolicy` resource, which should report `ready`:

```console
$ kubectl get clusterpolicy
```

Confirm that GPU nodes now advertise the `nvidia.com/gpu` resource:

```console
$ kubectl get nodes -o json | jq '.items[] | select(.status.allocatable["nvidia.com/gpu"] != null) | {name: .metadata.name, gpus: .status.allocatable["nvidia.com/gpu"]}'
```

Prove a container can use a GPU with NVIDIA's CUDA sample. Save this as `cuda-test.yaml`:

```yaml
apiVersion: v1
kind: Pod
metadata:
  name: cuda-vectoradd
  namespace: gpu-operator
spec:
  restartPolicy: OnFailure
  tolerations:
    - key: nvidia.com/gpu
      operator: Exists
      effect: NoSchedule
  containers:
    - name: cuda-vectoradd
      image: nvcr.io/nvidia/k8s/cuda-sample:vectoradd-cuda12.5.0-ubuntu22.04
      resources:
        limits:
          nvidia.com/gpu: 1
```

Apply it:

```console
$ kubectl apply -f cuda-test.yaml
```

Read its log, which ends with `Test PASSED` on a working node:

```console
$ kubectl -n gpu-operator logs cuda-vectoradd
```

### On Kubernetes With Manifests: A vLLM Model Server

Plain manifests suit a few models when you want to see every object: a Deployment, a Service and a cache volume are the whole install. The vLLM project's Helm chart for a multi-replica stack is in [the LLMs and Agents manual](/docs/llms_agents/#deploy-a-local-model-server).

The server needs an API key so the endpoint is not open to every pod in the cluster. Create the namespace first:

```console
$ kubectl create namespace llm
```

Store a generated key as a Secret, so nobody has to type or remember it:

```console
$ kubectl -n llm create secret generic vllm-api-key --from-literal=key="$(openssl rand -hex 32)"
```

Save the rest as `vllm.yaml`. The image runs as root by default; the security context below uses its built-in `vllm` user (UID 2000, GID 0) with the cache under `/home/vllm`:

```yaml
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: model-cache
  namespace: llm
spec:
  accessModes: ["ReadWriteOnce"]
  resources:
    requests:
      storage: 50Gi
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: qwen
  namespace: llm
  labels:
    app: qwen
spec:
  replicas: 1
  strategy:
    type: Recreate              # one GPU, one pod: stop the old pod before starting the new one
  selector:
    matchLabels:
      app: qwen
  template:
    metadata:
      labels:
        app: qwen
    spec:
      securityContext:
        runAsNonRoot: true
        runAsUser: 2000           # the image's built-in vllm user
        runAsGroup: 0
        fsGroup: 0
      tolerations:
        - key: nvidia.com/gpu
          operator: Exists
          effect: NoSchedule
      containers:
        - name: vllm
          image: vllm/vllm-openai:v0.35.0
          args:
            - Qwen/Qwen2.5-7B-Instruct
            - --served-model-name
            - qwen2.5-7b
            - --max-model-len
            - "16384"
          env:
            - name: HF_HOME
              value: /home/vllm/.cache/huggingface
            - name: VLLM_API_KEY
              valueFrom:
                secretKeyRef:
                  name: vllm-api-key
                  key: key
          ports:
            - name: http
              containerPort: 8000
          resources:
            requests:
              cpu: "4"
              memory: 24Gi
              nvidia.com/gpu: 1
            limits:
              memory: 32Gi
              nvidia.com/gpu: 1
          securityContext:
            allowPrivilegeEscalation: false
            capabilities:
              drop: ["ALL"]
          startupProbe:
            httpGet:
              path: /health
              port: http
            periodSeconds: 10
            failureThreshold: 90      # allows 15 minutes to download and load the weights
          readinessProbe:
            httpGet:
              path: /health
              port: http
            periodSeconds: 5
          livenessProbe:
            httpGet:
              path: /health
              port: http
            periodSeconds: 10
            failureThreshold: 3
          volumeMounts:
            - name: model-cache
              mountPath: /home/vllm/.cache/huggingface
            - name: shm
              mountPath: /dev/shm
      volumes:
        - name: model-cache
          persistentVolumeClaim:
            claimName: model-cache
        - name: shm
          emptyDir:
            medium: Memory
            sizeLimit: 2Gi
---
apiVersion: v1
kind: Service
metadata:
  name: qwen
  namespace: llm
spec:
  selector:
    app: qwen
  ports:
    - name: http
      port: 8000
      targetPort: http
```

What each choice in the manifest does:

- The image's entrypoint is `vllm serve`, so the first argument is the model.
- `--max-model-len 16384` caps the context length so the KV cache fits beside the weights on a 24 GB GPU. [Size a Model to a GPU](#size-a-model-to-a-gpu) shows the arithmetic.
- Kubernetes requires GPU requests and limits to match.
- The startup probe allows 15 minutes for the download and load, and `/health` answers only once the model is loaded.
- `Recreate` matters with one GPU: a rolling update would start a second pod that waits forever for the GPU the first still holds.
- `/dev/shm` gives the server shared memory, which it uses when one model is split across several GPUs.
- `Qwen/Qwen2.5-7B-Instruct` is Apache 2.0 with no access gate. A gated model, one whose page requires you to accept its license first, also needs an `HF_TOKEN` variable from a Secret.

Apply the manifests:

```console
$ kubectl apply -f vllm.yaml
```

Wait for the rollout, which includes the download on first start:

```console
$ kubectl -n llm rollout status deployment/qwen --timeout=20m
```

Forward the Service to your workstation in a second terminal:

```console
$ kubectl -n llm port-forward service/qwen 8000:8000
```

List the served model through the OpenAI-compatible API, passing the key from the Secret:

```console
$ curl -s http://localhost:8000/v1/models -H "Authorization: Bearer $(kubectl -n llm get secret vllm-api-key -o jsonpath='{.data.key}' | base64 -d)"
```

The response lists `qwen2.5-7b`.

### KServe as the Managed Alternative

Choose KServe when many teams deploy many models and you want each declared as one `InferenceService` resource instead of hand-written manifests. KServe publishes its charts as OCI artifacts under `oci://ghcr.io/kserve/charts`, not on Artifact Hub; the [chart sources are in the KServe repository](https://github.com/kserve/kserve/tree/master/charts). KServe 0.21 needs Kubernetes 1.32 or later and cert-manager 1.15.0 or later, which [the cert-manager manual](/docs/cert_manager/) installs. Its default **Knative** mode needs [Knative](/docs/knative/) and gives request-driven scale to zero; **Standard** mode (called RawDeployment before 0.17) creates plain Deployments and Services and is the simpler start.

KServe installs from three charts: the custom resource definitions (CRDs), the controller, and the serving runtimes. Install the CRDs first:

```console
$ helm upgrade --install kserve-crd oci://ghcr.io/kserve/charts/kserve-crd --version v0.21.0 --namespace kserve --create-namespace
```

Save the controller settings as `kserve-values.yaml`:

```yaml
# values.yaml for oci://ghcr.io/kserve/charts/kserve-resources v0.21.0
kserve:
  controller:
    deploymentMode: Standard          # plain Deployments and Services; the default "Knative" needs Knative Serving
    gateway:
      disableIngressCreation: true    # lab: reach models through their Service; set up Gateway API for real traffic
```

Install the controller:

```console
$ helm upgrade --install kserve oci://ghcr.io/kserve/charts/kserve-resources --version v0.21.0 --namespace kserve -f kserve-values.yaml
```

Install the cluster-wide serving runtimes. They are off by default in this chart, and without them an `InferenceService` has nothing to run:

```console
$ helm upgrade --install kserve-runtime-configs oci://ghcr.io/kserve/charts/kserve-runtime-configs --version v0.21.0 --namespace kserve --set kserve.servingruntime.enabled=true
```

Confirm the controller is running:

```console
$ kubectl -n kserve get pods
```

Declare a model. KServe's Hugging Face runtime uses vLLM as its backend by default. Its **storage initializer**, an init container that KServe adds to the pod, downloads the `hf://` URI before the server starts. Save this as `isvc.yaml`:

```yaml
apiVersion: serving.kserve.io/v1beta1
kind: InferenceService
metadata:
  name: qwen
  namespace: models
spec:
  predictor:
    model:
      modelFormat:
        name: huggingface
      args:
        - --model_name=qwen
      storageUri: hf://Qwen/Qwen2.5-7B-Instruct
      resources:
        requests:
          cpu: "4"
          memory: 24Gi
          nvidia.com/gpu: "1"
        limits:
          memory: 32Gi
          nvidia.com/gpu: "1"
```

Create the namespace:

```console
$ kubectl create namespace models
```

Apply the model:

```console
$ kubectl apply -f isvc.yaml
```

Check the model's status. The first start downloads the weights, so `READY` can take several minutes to show `True`. If it stays `False`, see [An InferenceService Never Becomes Ready](#an-inferenceservice-never-becomes-ready):

```console
$ kubectl -n models get inferenceservice qwen
```

KServe names the predictor Service `<name>-predictor` and serves it on port 80. Forward it in a second terminal:

```console
$ kubectl -n models port-forward service/qwen-predictor 8080:80
```

The runtime serves the OpenAI-compatible API under an `/openai` prefix. Send a chat request; the reply is a JSON object with the answer in `choices[0].message.content`:

```console
$ curl -s http://localhost:8080/openai/v1/chat/completions -H "Content-Type: application/json" -d '{"model": "qwen", "messages": [{"role": "user", "content": "Say hello."}]}'
```

### With Docker Compose

Compose fits one GPU host with no cluster, such as a development box or an edge server, with the NVIDIA driver and Container Toolkit installed. Compose requests a GPU through `deploy.resources.reservations.devices`; `capabilities` is required, and `count` and `device_ids` are mutually exclusive. Save this as `compose.yaml`:

```yaml
services:
  vllm:
    image: vllm/vllm-openai:v0.35.0
    command:
      - Qwen/Qwen2.5-7B-Instruct
      - --served-model-name
      - qwen2.5-7b
      - --max-model-len
      - "16384"
    environment:
      VLLM_API_KEY: ${VLLM_API_KEY:?set VLLM_API_KEY in .env}
    ports:
      - "8000:8000"
    volumes:
      - model-cache:/root/.cache/huggingface
    ipc: host
    deploy:
      resources:
        reservations:
          devices:
            - driver: nvidia
              count: 1
              capabilities: [gpu]
    healthcheck:
      test: ["CMD", "python3", "-c", "import urllib.request; urllib.request.urlopen('http://localhost:8000/health')"]
      interval: 30s
      timeout: 10s
      retries: 3
      start_period: 15m
    restart: unless-stopped

volumes:
  model-cache:
```

`ipc: host` gives the server shared memory, as vLLM's Docker instructions do. The healthcheck uses Python, which the image always has, and `start_period` covers the download. `${VLLM_API_KEY:?...}` makes Compose refuse to start without a key. Put the key in a `.env` file beside `compose.yaml`:

```console
$ printf 'VLLM_API_KEY=%s\n' "$(openssl rand -hex 32)" > .env
```

Check that Compose can parse the file. This also catches indentation errors:

```console
$ docker compose config --quiet
```

Start the server:

```console
$ docker compose up -d
```

Watch it until the status shows `healthy`:

```console
$ docker compose ps
```

Confirm the API answers, reading the key from `.env`:

```console
$ curl -s http://localhost:8000/v1/models -H "Authorization: Bearer $(sed -n 's/^VLLM_API_KEY=//p' .env)"
```

These steps are a lab starting point. For production, run replicas on more than one GPU node behind a gateway that serves TLS ([the TLS Certificates manual](/docs/tls_certificates/)), keep keys in a secret store ([the Secrets manual](/docs/secrets/)), and load weights from your own registry, as [Store, Cache and Pre-Pull Model Weights](#store-cache-and-pre-pull-model-weights) explains.

## Schedule and Share GPUs

With a stack running, the next job is controlling which workloads land on which GPUs and how many share one.

### GPU Allocation to a Pod

Kubernetes does not know what a GPU is. A **device plugin**, a node agent from the hardware vendor, tells the kubelet how many devices of type `nvidia.com/gpu` the node has, and the kubelet publishes that count as an **extended resource**. A pod requesting `nvidia.com/gpu: 1` schedules only where one is unallocated. Extended resources are whole integers: no half GPUs, no overcommit.

Besides the device plugin, the GPU Operator runs these components on each GPU node:

- **The driver container**, which loads the NVIDIA kernel driver (driver 595.91.07 by default in v26.7.3).
- **The Container Toolkit**, which injects GPUs into containers through the Container Device Interface (CDI).
- **GPU Feature Discovery (GFD)**, which labels nodes with the GPU model, memory and count.
- **The MIG Manager**, which applies Multi-Instance GPU layouts.
- **DCGM Exporter**, which publishes GPU metrics from NVIDIA's Data Center GPU Manager (DCGM).
- **Node Feature Discovery (NFD)**, which labels nodes with their hardware features so the operator knows where GPUs are.
- **A validator**, which checks that each piece works before GPU pods run.

### Pick GPU Nodes With Labels and Taints

GPU Feature Discovery labels each GPU node: `nvidia.com/gpu.product` (the model), `nvidia.com/gpu.memory` (MiB per GPU), `nvidia.com/gpu.count` and, with sharing on, `nvidia.com/gpu.replicas`. The operator also sets `nvidia.com/gpu.present=true`. List a node's GPU labels:

```console
$ kubectl get node <node> -o json | jq '.metadata.labels | with_entries(select(.key | startswith("nvidia.com/gpu")))'
```

When a model needs a particular card, add a node selector to the pod spec with the `nvidia.com/gpu.product` value from that listing. For example:

```yaml
nodeSelector:
  nvidia.com/gpu.product: <gpu-product-label-value>
```

A **taint** marks a node so that only pods with a matching **toleration** schedule there. On a GPU node it keeps CPU-only pods from filling the node's CPU and memory and leaving its GPUs unusable. Many managed services taint GPU pools for you; check before adding one:

```console
$ kubectl taint nodes <node> nvidia.com/gpu=present:NoSchedule
```

GPU pods then carry a matching toleration, as the manifests here do. The operator's own DaemonSets tolerate `nvidia.com/gpu` by default.

### Share One GPU: MIG and Time-Slicing

A small model with low concurrency may leave a large GPU underused. Check memory use, token throughput and latency under representative load before you choose a sharing method; the KV cache for concurrent requests can fill memory that the weights alone leave free. Two sharing methods exist, with opposite trade-offs.

**Multi-Instance GPU (MIG)** partitions a supported data-center GPU into up to seven hardware-isolated instances, each with its own memory and compute. One tenant's crash cannot touch another's. The cost is rigidity: you choose from fixed profiles, and changing the layout interrupts the node. A profile name such as `all-1g.10gb` means "split every GPU on the node into the smallest slice, each with 10 GB of memory". The profiles available depend on the GPU model; NVIDIA's MIG guide lists them.

Changing the MIG layout terminates every GPU pod on the node. First stop new pods from landing on it:

```console
$ kubectl cordon <node>
```

Apply a profile through the MIG Manager's label:

```console
$ kubectl label nodes <node> nvidia.com/mig.config=all-1g.10gb --overwrite
```

Watch the `nvidia.com/mig.config.state` label until it shows `success`; some environments reboot the node:

```console
$ kubectl get node <node> -L nvidia.com/mig.config.state
```

Let pods schedule on the node again:

```console
$ kubectl uncordon <node>
```

With `mig.strategy: single`, every slice appears as `nvidia.com/gpu`, so manifests do not change, but every GPU on the node needs the same profile. With `mixed`, each profile is its own resource, such as `nvidia.com/mig-1g.10gb`. The strategy only controls how slices are advertised; the label turns MIG on.

**Time-slicing** lets pods take turns on one GPU. It works on any NVIDIA GPU with no reboot, but gives no memory or fault isolation: one pod can take all the memory and crash its neighbors. Use it for development, never between tenants who do not trust each other. Save this as `time-slicing.yaml` to advertise each GPU as four:

```yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: time-slicing-config
  namespace: gpu-operator
data:
  any: |-
    version: v1
    flags:
      migStrategy: none
    sharing:
      timeSlicing:
        resources:
          - name: nvidia.com/gpu
            replicas: 4
```

Apply it:

```console
$ kubectl apply -f time-slicing.yaml
```

Point the device plugin at it:

```console
$ kubectl patch clusterpolicies.nvidia.com/cluster-policy -n gpu-operator --type merge -p '{"spec": {"devicePlugin": {"config": {"name": "time-slicing-config", "default": "any"}}}}'
```

Nodes then report four times as many GPUs, set `nvidia.com/gpu.replicas=4` and add `-SHARED` to the product label. DCGM Exporter cannot attribute metrics to containers on a time-sliced GPU. The ConfigMap can hold more than one entry; to give one node a different entry, label it `nvidia.com/device-plugin.config=<entry-name>`, and nodes without the label use the entry named in `default` (`any` here).

The operator does not watch the ConfigMap. After you edit it, restart the device plugin pods so they read the new settings:

```console
$ kubectl -n gpu-operator rollout restart daemonset/nvidia-device-plugin-daemonset
```

The device plugin also offers CUDA Multi-Process Service (MPS) sharing, which runs processes on the GPU at the same time instead of in turns. Read NVIDIA's GPU sharing guide before choosing it.

### Request Devices by Attribute With Dynamic Resource Allocation

The device plugin lets a pod ask for "one `nvidia.com/gpu`" and nothing more specific. **Dynamic Resource Allocation (DRA)** replaces the count with a claim. A driver publishes devices and their attributes in `ResourceSlice` objects, an administrator defines `DeviceClass` objects, and a workload's `ResourceClaim` (or a `ResourceClaimTemplate`, one claim per pod) selects devices with Common Expression Language (CEL) expressions, shares a device between containers, or passes device configuration.

DRA reached general availability in Kubernetes 1.34 with the `resource.k8s.io/v1` API; its feature gate is locked on since 1.35. Sub-features move separately: partitionable devices, for overlapping MIG-style partitions, are beta and on by default since 1.36. The scheduler does not preempt pods to free DRA devices, so a high-priority pod waits for one to free up.

The NVIDIA DRA driver (`kubernetes-sigs/dra-driver-nvidia-gpu`, v0.5.1) officially supports ComputeDomains for Multi-Node NVLink systems, where NVIDIA's direct GPU-to-GPU link spans several nodes. Its GPU allocation side is not yet officially supported, and that kubelet plugin is off by default. GPU Operator v26.7.3 can deploy it through an experimental `GPUCluster` resource, which cannot coexist with `ClusterPolicy`. Keep the device plugin for production serving and try DRA in a lab, starting with the device classes your drivers installed:

```console
$ kubectl get deviceclasses
```

### Run on AMD and Intel GPUs

Other vendors follow the same pattern with different names. AMD's GPU Operator (v1.5.1, chart `rocm/gpu-operator-charts` from `https://rocm.github.io/gpu-operator`, needing cert-manager) advertises `amd.com/gpu`. Intel's device plugins (v0.37.3) advertise `gpu.intel.com/i915` or `gpu.intel.com/xe`, by kernel driver. vLLM publishes `vllm/vllm-openai-rocm` and `vllm/vllm-openai-xpu` images. Change the resource name, image and toleration; the rest of this manual applies.

## Size a Model to a GPU

Do this arithmetic before you deploy. It tells you whether a model fits on a GPU and how much context it can serve, and it explains most out-of-memory failures at startup. [The Capacity Math manual](/docs/capacity_math/) covers sizing for the rest of the platform.

GPU memory holds the weights, the KV cache and a working buffer. Weights cost parameters times bytes per parameter. The KV cache costs, per token, 2 (key and value) times layers times key-value heads times head dimension times bytes per value.

For `Qwen/Qwen2.5-7B-Instruct`, the published config gives 7.6 billion parameters, 28 layers, 4 key-value heads and head dimension 128, stored in bfloat16, a 16-bit number format that takes 2 bytes per value:

| Item | Arithmetic | Result |
| --- | --- | --- |
| Weights | 7.62 billion x 2 bytes | about 15.2 GB (14.2 GiB) |
| KV cache per token | 2 x 28 x 4 x 128 x 2 bytes | 57,344 bytes (56 KiB) |
| One full 32,768-token sequence | 57,344 x 32,768 | 1.75 GiB |
| One 16,384-token sequence | half of that | 0.875 GiB |

On a 24 GB GPU about 8 GiB remains after the weights: room for a handful of full-length sequences or many short chat turns. That is why the manifest sets `--max-model-len 16384`. On a 16 GB GPU the bfloat16 weights do not fit. Use a bigger card or a quantized model, one whose weights are stored in fewer bits (8 or 4 instead of 16) at some cost in answer quality.

vLLM fills what the weights leave with KV cache at startup. In v0.35.0, `--gpu-memory-utilization` is unset by default and resolves to 1.0 with its extensible KV cache (0.92 otherwise); lower it only when something vLLM does not measure shares the GPU. A GPU that looks full in `nvidia-smi` right after start is working as designed.

When one GPU is not enough, `--tensor-parallel-size N` splits each layer across N GPUs in one pod that requests `nvidia.com/gpu: N`. Splitting a model across nodes is a different design, which llm-d and KServe's multi-node runtime handle.

## Size a GPU Machine You Own for Local Models

The previous section fits a model to a GPU you already have. This section works the other way: you know which models you want to run, and you need to decide what machine to buy or build. The order of the decisions is GPU memory first, then memory bandwidth, then the number of GPUs, then the rest of the host, then power and cooling. [The LLMs and Agents manual](/docs/llms_agents/#size-a-model-before-you-pull-it) covers choosing the model itself.

### Work Out the GPU Memory a Model Needs

GPU memory (also called VRAM) must hold the weights, the KV cache for every sequence in flight, and a working buffer. The weights dominate, and their size depends on how many bits each parameter uses. Quantization stores each weight in fewer bits than the model was trained with, which shrinks the weights at some cost in answer quality.

The llama.cpp project publishes measured sizes for its quantization formats. Its 4-bit and 8-bit formats use slightly more than 4 or 8 bits per weight, because they also store scale factors for each block of weights:

| Format | Bits per Weight | Weights for 7.6 Billion Parameters | Weights for 72.7 Billion Parameters |
| --- | --- | --- | --- |
| 16-bit (bfloat16 or F16) | 16 | 14.2 GiB | 135.4 GiB |
| 8-bit (`Q8_0`) | 8.5 | 7.5 GiB | 71.9 GiB |
| 4-bit (`Q4_K_M`) | 4.9 | 4.3 GiB | 41.4 GiB |

Weights in GiB are parameters x bits per weight / 8 / 1,073,741,824. The bits per weight come from llama.cpp's table for an 8-billion-parameter model; other models land within a few percent.

Worked example. You want to run `Qwen/Qwen2.5-72B-Instruct` at 4-bit for a small team, with 8,192 tokens of context per request. Its published configuration gives 80 layers, 8 key-value heads and head dimension 128 (8,192 hidden size / 64 attention heads), stored in bfloat16:

| Item | Arithmetic | Result |
| --- | --- | --- |
| Weights at 4-bit | 72.7 billion x 4.9 bits / 8 | 41.4 GiB |
| KV cache per token | 2 x 80 x 8 x 128 x 2 bytes | 327,680 bytes (320 KiB) |
| One 8,192-token sequence | 327,680 x 8,192 | 2.5 GiB |
| Four sequences at once | 4 x 2.5 GiB | 10 GiB |
| Total before the working buffer | 41.4 + 10 | about 51.4 GiB |

So this model at 4-bit does not fit one 24 GB or one 48 GB GPU with room for four users. It fits two 48 GB GPUs, or one GPU with about 64 GB or more. At 16-bit it needs about 135 GiB for the weights alone, which means several large GPUs. The same arithmetic for the 7.6-billion-parameter model in [Size a Model to a GPU](#size-a-model-to-a-gpu) gives 4.3 GiB of weights at 4-bit, which fits an 8 GB card with room for context.

Compare your total with the memory that `nvidia-smi` reports for the card, not with the number in the product name, and keep about 10 percent free for the working buffer and the driver. Show the memory section of the report:

```console
$ nvidia-smi -q -d MEMORY
```

Check the quality of a quantized model before you buy hardware around it. Run your own evaluation set against it, as [the LLMs and Agents manual](/docs/llms_agents/#evaluating-agent-output) describes; if 4-bit answers are not good enough for your task, the memory budget doubles.

### Memory Bandwidth Sets Generation Speed

Once the model fits, its speed depends on two different properties of the GPU. Prefill, reading the prompt, is limited by compute: how many operations per second the GPU performs. Decode, writing the answer one token at a time, is limited by memory bandwidth: how many bytes per second the GPU can read from its own memory. In ordinary decoding of a dense model, with one active sequence and one output token per pass through the model, the GPU reads every weight once for each output token.

That gives a useful idealized estimate for one request:

```text
maximum tokens per second for one request = memory bandwidth / size of the weights
```

For example, a GPU with 1,000 GB/s of memory bandwidth and 41.4 GiB (44.5 GB) of 4-bit weights can produce at most about 22 tokens per second for one user. The same GPU with the 4.7 GB 4-bit 7.6-billion-parameter model can produce at most about 215. Real numbers come in lower, because attention work, caches, kernels and communication also take time. Speculative decoding, which drafts several tokens and verifies them in one pass, changes this model, so treat the formula as a sizing approximation and benchmark your serving configuration. Batching several users shares each read of the weights, so total throughput rises with users while each user's speed stays at or below this bound.

Two rules follow. When people complain that answers appear slowly, compare memory bandwidth between candidate GPUs before you compare compute. When people complain that the first token takes long with large documents in the prompt, compute matters more.

### One GPU or Several

Buy one GPU that holds the model whenever you can. The vLLM documentation says the same: if a model fits on one GPU, you do not need distributed inference. A single GPU has no communication cost between devices and no extra failure points.

When the model does not fit on one GPU, split it across several GPUs in the same machine:

- **Tensor parallelism** splits every layer across the GPUs, so they exchange data on every token. It needs a fast link between the GPUs. For GPUs without NVLink, NVIDIA's direct GPU-to-GPU link, the vLLM documentation suggests pipeline parallelism for higher throughput. In vLLM, set `--tensor-parallel-size` to the number of GPUs.
- **Pipeline parallelism** gives each GPU a block of whole layers. It sends less data between GPUs and accepts an uneven split. In vLLM, set `--pipeline-parallel-size`.
- **Layer split in llama.cpp** puts whole layers on each GPU, its default `--split-mode layer`; `--tensor-split 3,1` sets the share per GPU when the cards differ in size.

llama.cpp can also keep some layers in system memory with `--n-gpu-layers` (`-ngl`) set below the model's layer count. This lets a model run that does not fit in GPU memory, but every layer on the CPU side runs at the speed of system memory, which is usually several times slower than GPU memory. Use it to test a model, not to serve users.

Several smaller GPUs also serve another purpose: running one model per GPU for different teams, which is simpler than splitting one model and keeps one team's load away from another's.

### CPU, System Memory and Disk for the Host

The GPU does the model work, but the host still decides how fast the model loads and how reliably it serves.

- **System memory.** Plan enough RAM to hold the largest model file in the page cache, plus what the operating system and other services need. The weights are read from disk through system memory on their way to the GPU, and a model file still in the page cache loads again without a disk read. Part-offloading with llama.cpp also needs RAM for every layer kept on the CPU side.
- **Disk.** Use NVMe storage for model files. Load time is roughly the file size divided by the disk's read speed: 44.5 GB takes about 15 seconds at 3 GB/s and about 90 seconds at 0.5 GB/s. Plan space for every model version you keep, because rollback means loading the previous file.
- **CPU.** Tokenizing, the HTTP server and the retrieval stack need a few cores, not many. CPU speed matters most when part of the model runs on the CPU side.
- **PCIe slots and lanes.** Give each GPU its own x16 slot where the board allows it, with physical space and airflow for the card. Check that the board actually provides the lanes when every slot is full; some boards share lanes between slots.

### Power and Heat

A GPU host draws much more power than a general server, and every watt becomes heat in the room. Read each GPU's power limit and current draw before you plan circuits:

```console
$ nvidia-smi -q -d POWER
```

Worked example for a host with two GPUs limited to 350 W each and 250 W for the rest of the machine, behind a power supply that is 92 percent efficient:

```text
DC load   = 2 x 350 W + 250 W        = 950 W
Wall draw = 950 W / 0.92             = about 1,033 W
Heat      = 1,033 W x 3.412          = about 3,525 BTU/h
```

The two-GPU estimate is about 1,033 W. Watts are real power, the part that becomes heat; a circuit is sized on volt-amperes (VA), which also include the power factor. Compare measured input current or VA, including other loads on the circuit, with the circuit's continuous-load limit, such as the 1,440 VA planning limit of a 120 V, 15 A circuit. The same assumptions give about 1,413 W for three GPUs, which leaves almost no margin even at a power factor of one. The arithmetic alone does not establish that an installation is suitable. [The Power manual](/docs/power/#the-power-budget-is-the-cooling-budget) covers measuring real draw and the 80 percent rule, and [the Capacity Math manual](/docs/capacity_math/#power-and-heat) has the formulas.

You can lower a GPU's power limit to fit a circuit or a cooling budget. The limit must sit between the minimum and maximum that the power report shows. The speed you lose depends on the model and the GPU, so measure tokens per second before and after. Setting the limit needs root:

```console
$ sudo nvidia-smi -pl <watts>
```

Watch `DCGM_FI_DEV_GPU_TEMP_CELSIUS` and `DCGM_FI_DEV_BOARD_POWER_WATTS` (see [GPU Metrics From DCGM Exporter](#gpu-metrics-from-dcgm-exporter)). A GPU that gets too hot or reaches its power cap lowers its own clock speed, and the symptom is slower answers with no error anywhere. [Answers Get Slower With No Error](#answers-get-slower-with-no-error) shows how to confirm it.

### Single-Host Versus Cluster Deployment Decision

Everything else in this manual assumes Kubernetes. For one machine you own, a cluster often adds more work than it saves. One host running one or two models for one team is a good fit for the Docker Compose setup in [With Docker Compose](#with-docker-compose), or a local runtime from [the LLMs and Agents manual](/docs/llms_agents/#run-models-locally).

Move to a cluster when one of these becomes true:

- You have more than one GPU host, and you want models to move between them or survive a host failure.
- Several teams share the GPUs, and you need quotas and separate endpoints, as [Share the Platform](#share-the-platform-multi-tenancy-and-quotas) describes.
- Load changes enough during the day that you want to add and remove replicas automatically.
- You already run Kubernetes for everything else, and a separate host would be the only machine outside it.

## Serve Models: vLLM, KServe and llm-d

The deploy section ran one model on one GPU. Serving at platform scale adds three questions: who declares models (KServe), how requests reach the right replica (the Gateway API Inference Extension), and how far you split the work across GPUs (llm-d). vLLM runs underneath all three.

### vLLM: The Engine

vLLM is the engine under most of this stack. **Continuous batching** adds new requests to the running batch at every decode step, and **paged KV cache management** stores each request's cache in fixed-size blocks so no memory sits reserved and unused. Together they let one GPU serve many users. vLLM exposes an OpenAI-compatible API (`/v1/chat/completions`, `/v1/completions`, `/v1/embeddings`, `/v1/models`), `/health`, and Prometheus metrics at `/metrics`.

Treat the vLLM version like a database version: releases arrive every few weeks and change flags, defaults and metric names. Pin the image by digest (`vllm/vllm-openai:v0.35.0` is `sha256:626d4b152473e627bf5e90e91e4e37a654e9e3701c27926e89acec55a6cc3c56`) and re-run your [evaluation set](/docs/llms_agents/#evaluating-agent-output) on every bump.

### KServe: Models as Resources

KServe adds a control plane above the engine. A `ClusterServingRuntime` describes how to run a model format. An `InferenceService` names a format and a `storageUri`, and KServe picks the runtime, fetches the weights, creates the Deployment and Service, and handles autoscaling and canary rollouts (sending a small share of traffic to a new version before all of it). One resource per model is easier to review and hand to a team than several hand-written ones.

For large language models, KServe also offers `LLMInferenceService` (API `v1alpha2` in 0.21), which builds on llm-d's routing and disaggregation. It moves faster than `InferenceService`; read the release notes before adopting it.

### llm-d: Distributed Serving

llm-d is a Kubernetes-native distributed inference stack built on vLLM, the Gateway API Inference Extension and its own router. It targets cases where one replica per GPU behind a plain Service wastes capacity:

- **Cache-aware routing.** Requests that share a long prefix, such as a system prompt, answer faster on the replica already holding that prefix in its KV cache. The router scores replicas on cache contents, queue depth and load.
- **Prefill and decode disaggregation.** Prefill is limited by GPU compute, and decode is limited by how fast the GPU reads memory. Running them in separate pools of pods lets each pool scale for its own limit.
- **Wide expert parallelism.** A mixture-of-experts model is built from many expert sub-networks, and each token uses only a few of them. Wide expert parallelism spreads the experts across many GPUs and nodes when the model is too large for one node.

llm-d ships each of these as a "well-lit path": its name for a tested, documented deployment recipe, installed with Helm. The guides include `optimized-baseline`, `pd-disaggregation`, `precise-prefix-cache-routing` and `wide-ep`. Since v1.0.0 its core components share version numbers. Start with the optimized baseline, and add disaggregation only when metrics show prefill and decode competing for GPUs.

### The Gateway API Inference Extension

A plain Service distributes network connections across model-server pods without knowing their queue depth or cache contents, and several HTTP requests on a reused connection can reach the same pod. The Gateway API Inference Extension is the Kubernetes project that turns a Gateway API gateway into an **inference gateway**, which picks the pod for each request. Its `InferencePool` (API `inference.networking.k8s.io/v1`) is a label-selected set of model-server pods used as an `HTTPRoute` backend in place of a Service. For each request the gateway asks an **endpoint picker (EPP)** which pod should answer. The picker is a separate service that the gateway calls for every request, and it reads each server's queue depth and KV cache usage.

Release v1.6.0 narrowed the project to specifications, CRDs and conformance tests. The full endpoint picker and the alpha `InferenceObjective` resource moved to llm-d; the project keeps only a small reference picker for conformance tests. Implementing gateways include Envoy Gateway ([the Envoy manual](/docs/envoy/) introduces it), kgateway and GKE Gateway.

An `InferencePool` for the deploy section's vLLM pods, and its route, look like this. The picker named in `endpointPickerRef` comes from llm-d's router chart, and `parentRefs` names a Gateway called `inference-gateway` that you create with your gateway implementation:

```yaml
apiVersion: inference.networking.k8s.io/v1
kind: InferencePool
metadata:
  name: qwen
  namespace: llm
spec:
  selector:
    matchLabels:
      app: qwen
  targetPorts:
    - number: 8000
  endpointPickerRef:
    name: qwen-epp
    port:
      number: 9002
---
apiVersion: gateway.networking.k8s.io/v1
kind: HTTPRoute
metadata:
  name: qwen
  namespace: llm
spec:
  parentRefs:
    - name: inference-gateway
  rules:
    - matches:
        - path:
            type: PathPrefix
            value: /v1
      backendRefs:
        - group: inference.networking.k8s.io
          kind: InferencePool
          name: qwen
```

`endpointPickerRef.failureMode` defaults to `FailClose`, so requests fail if the picker is down. Set `FailOpen` only if a slower answer is better than no answer.

## Autoscale on Queue Depth and Tokens

With requests routed, the next question is how many replicas to run. CPU-based autoscaling fails here: a model server's CPU stays low while its GPU saturates and its queue grows. Scale on what users feel, requests waiting.

vLLM exports `vllm:num_requests_waiting`, the requests queued because the running batch is full, labeled with `model_name`. A rising queue is the earliest sign that TTFT will climb. KEDA (Kubernetes Event-driven Autoscaling), which [the KEDA manual](/docs/keda/) covers, scales a Deployment on any Prometheus query. The query returns data only when Prometheus scrapes the vLLM pods' `/metrics` endpoint, which the API key does not protect; [the Prometheus manual](/docs/prometheus/) shows how to add the scrape target. Before you scale past one replica, check the cache. Every replica of the `qwen` Deployment mounts the same `ReadWriteOnce` claim, and a `ReadWriteOnce` volume attaches to one node at a time. Several replicas on that node can share it if the application and storage driver support that, but a replica scheduled to another GPU node cannot mount it. Before scaling across GPU nodes, choose a shared cache, per-node storage, or the image-volume model in [Store, Cache and Pre-Pull Model Weights](#store-cache-and-pre-pull-model-weights).

Save this as `scaledobject.yaml`, and change `serverAddress` to your Prometheus Service:

```yaml
apiVersion: keda.sh/v1alpha1
kind: ScaledObject
metadata:
  name: qwen
  namespace: llm
spec:
  scaleTargetRef:
    name: qwen
  minReplicaCount: 1
  maxReplicaCount: 4
  pollingInterval: 15
  advanced:
    horizontalPodAutoscalerConfig:
      behavior:
        scaleDown:
          stabilizationWindowSeconds: 600
  triggers:
    - type: prometheus
      metadata:
        serverAddress: http://prometheus.monitoring.svc.cluster.local:9090
        query: sum(vllm:num_requests_waiting{namespace="llm", model_name="qwen2.5-7b"})
        threshold: "5"
        activationThreshold: "1"
```

Apply it:

```console
$ kubectl apply -f scaledobject.yaml
```

Check that KEDA accepted it. `READY` shows `True` once KEDA can query Prometheus:

```console
$ kubectl -n llm get scaledobject qwen
```

`threshold: "5"` means one replica per five waiting requests; tune it in a load test to the queue depth where TTFT crosses your target. Two more signals work as additional triggers: `vllm:kv_cache_usage_perc` near 1.0, and `rate(vllm:generation_tokens_total[2m])` compared with what one replica can produce.

KEDA hands scaling between one and four replicas to a Horizontal Pod Autoscaler (HPA). `stabilizationWindowSeconds: 600` makes the HPA use the highest replica recommendation from the last ten minutes when it scales down, so a replica that took minutes to start is not removed after a short lull; tune it, and the HPA scaling policies, in a load test. KEDA's `cooldownPeriod` applies only to scaling to zero, which `minReplicaCount: 1` rules out. Above one replica, switch the Deployment from `Recreate` to a rolling update and keep a spare GPU for the extra pod that a rolling update starts.

### Scale to Zero and Its Trade-Offs

Scaling to zero removes every replica of an idle model, which frees its GPU. The cost is the cold start, the time from the first request to the first answer: scheduling, perhaps a new node, the image pull, the weight load and warm-up, which take minutes for a 7-billion-parameter model.

Zero also needs something to hold requests while a replica starts, since no pod exists to accept them and a metric query cannot see them. KServe in Knative mode uses Knative's activator. With KEDA, the KEDA HTTP add-on (v0.16.1) puts an interceptor in front of the Service that queues requests and reports them as a scaling signal.

Use scale to zero for internal tools and evaluation models where a slow first answer is acceptable, and keep `minReplicaCount: 1` for anything interactive. Weights cached near the GPU cut cold starts the most.

## Store, Cache and Pre-Pull Model Weights

Every starting replica must load tens of gigabytes of weights. Where they come from decides start time, internet dependence, and whether you can prove which model runs.

Downloading from a public hub at start time, as most examples do, is the worst option for a platform. It is slow, it breaks when egress fails, and a moved tag changes the model without warning. Use one of three better patterns.

**A PVC cache.** Mount a PersistentVolumeClaim at the Hugging Face cache, as the vLLM manifest does; the first pod downloads and later pods start from disk. `ReadWriteOnce` attaches the volume to one node, so it suits replicas on a single node; replicas on several nodes need `ReadWriteMany` or a volume per node. Once populated, set `HF_HUB_OFFLINE=1` so the server never reaches out.

**Weights as OCI artifacts.** Push the model directory to your registry as an OCI artifact or image. The registry then gives the weights the same digests, signatures, mirroring and access control that your container images already have; [the Harbor manual](/docs/harbor/) covers the registry. Kubernetes mounts it read-only as an **image volume**, stable since 1.36 and needing a container runtime that supports it:

```yaml
apiVersion: v1
kind: Pod
metadata:
  name: qwen-from-oci
  namespace: llm
spec:
  tolerations:
    - key: nvidia.com/gpu
      operator: Exists
      effect: NoSchedule
  containers:
    - name: vllm
      image: vllm/vllm-openai:v0.35.0
      args: ["/models/qwen2.5-7b-instruct", "--served-model-name", "qwen2.5-7b"]
      env:
        - name: HF_HUB_OFFLINE
          value: "1"
      resources:
        limits:
          nvidia.com/gpu: 1
      volumeMounts:
        - name: weights
          mountPath: /models/qwen2.5-7b-instruct
          readOnly: true
  volumes:
    - name: weights
      image:
        reference: registry.example.test/models/qwen2.5-7b-instruct:2025-09-19
        pullPolicy: IfNotPresent
```

The kubelet pulls and caches it like an image, so the next pod on that node skips the download. Pin `reference` by digest. KServe's equivalent is **modelcars**: a `storageUri` such as `oci://registry.example.test/models/qwen:1.0`, enabled by `"enableModelcar": true` in the `storageInitializer` entry of the `inferenceservice-config` ConfigMap. A modelcar image needs a shell, so do not build it `FROM scratch`. KServe's `LocalModelCache` resource pre-downloads models to chosen nodes' disks.

**Pre-pulling.** The kubelet pulls an image when a pod is scheduled to a node, which is the moment a user is waiting. A DaemonSet whose init container references the weights image and the large vLLM image keeps both cached on every GPU node. Roll it before you roll a new model version.

## Build a Retrieval Stack

Many features answer from your documents rather than from the model's memory. **Retrieval-augmented generation (RAG)** does this. It splits documents into chunks, turns each into an **embedding** (a vector whose distance from another tracks how similar the texts are), and stores the vectors. At question time it embeds the question, fetches the nearest chunks and puts them in the prompt.

The embedding model runs on the same stack; vLLM serves `/v1/embeddings`, and a small embedding model usually fits on a GPU slice. Pin it carefully: vectors from two embedding models are not comparable, so changing models means re-embedding every chunk.

### pgvector on CloudNativePG

Start with PostgreSQL unless you have measured a reason not to. pgvector is a PostgreSQL extension that adds a `vector` type, distance operators and approximate nearest-neighbor indexes. An approximate index finds close vectors quickly without comparing every row, at the cost of sometimes missing one. With pgvector, chunks, metadata and access rules share one database and its backups; [the Databases manual](/docs/databases/) covers PostgreSQL and the CloudNativePG operator. Its main index type is HNSW (Hierarchical Navigable Small World), a graph of vectors that a search walks toward the nearest matches. pgvector 1.0.0 enables iterative HNSW index scans by default, so a filtered query searches further for qualifying rows. Results can still fall short of `LIMIT` when the scan reaches `hnsw.max_scan_tuples` or its memory limit, or when too few rows match the filter. Measure recall with your real filters.

CloudNativePG's `standard` images include pgvector. Create the namespace for the database:

```console
$ kubectl create namespace rag
```

Save this cluster as `rag-db.yaml`. It creates the extension at bootstrap:

```yaml
apiVersion: postgresql.cnpg.io/v1
kind: Cluster
metadata:
  name: rag-db
  namespace: rag
spec:
  instances: 3
  imageName: ghcr.io/cloudnative-pg/postgresql:18.7-standard-trixie
  storage:
    size: 50Gi
  bootstrap:
    initdb:
      database: rag
      owner: rag
      postInitApplicationSQL:
        - CREATE EXTENSION IF NOT EXISTS vector
```

Apply it:

```console
$ kubectl apply -f rag-db.yaml
```

CloudNativePG names the first instance's pod `rag-db-1`. When it is `Running`, open a `psql` session in the `rag` database to run the SQL below:

```console
$ kubectl -n rag exec -it rag-db-1 -- psql rag
```

The session connects as the `postgres` superuser. Switch to the `rag` owner first, so the application user owns the table. Then create a table whose dimension matches your embedding model (1024 here) and an HNSW index for cosine distance:

```sql
SET ROLE rag;
CREATE TABLE chunks (
  id        bigserial PRIMARY KEY,
  source    text NOT NULL,
  body      text NOT NULL,
  embedding vector(1024) NOT NULL
);
CREATE INDEX chunks_embedding_idx ON chunks USING hnsw (embedding vector_cosine_ops);
```

Your application fetches the five nearest chunks with the `<=>` cosine distance operator. This is application SQL: the client library binds `$1` to the question's embedding, a 1,024-value vector from the same model, so it does not run as typed in the `psql` session:

```sql
SELECT source, body
FROM chunks
ORDER BY embedding <=> $1
LIMIT 5;
```

Match operator and index: `vector_cosine_ops` serves `<=>`, while `<->` (Euclidean) needs `vector_l2_ops`. A mismatch falls back to a sequential scan, which [`EXPLAIN` reveals](/docs/databases/#slow-queries-and-explain).

### Qdrant as a Dedicated Vector Store

A dedicated vector database is worth running when vectors outgrow one PostgreSQL primary or you need built-in sharding. Qdrant serves HTTP on 6333 and gRPC on 6334, and publishes the official chart `qdrant/qdrant` 1.20.3 from `https://qdrant.github.io/qdrant-helm`. Enable its API key and back it up with its snapshot API.

Add the chart repository:

```console
$ helm repo add qdrant https://qdrant.github.io/qdrant-helm
```

Install chart version 1.20.3:

```console
$ helm upgrade --install qdrant qdrant/qdrant --version 1.20.3 --namespace rag --create-namespace
```

Whichever store you use, filter chunks by the source document's access labels inside the query, so a user's prompt never receives text that user may not read.

## Run Fine-Tuning and Batch Jobs

Fine-tuning, evaluation and bulk embedding are jobs that run on many GPUs and then release them. They need gang scheduling (all workers start together or none do), queuing and fair sharing.

**Kubeflow Trainer** (v2.4.0) runs distributed training as a `TrainJob` that names a `ClusterTrainingRuntime`, such as `torch-distributed`, which the platform team maintains. Trainer v2 replaced the earlier Training Operator's per-framework job types. Install it from its OCI chart:

```console
$ helm upgrade --install kubeflow-trainer oci://ghcr.io/kubeflow/charts/kubeflow-trainer --version 2.4.0 --namespace kubeflow-system --create-namespace --set runtimes.defaultEnabled=true
```

The example job runs on two nodes with four GPUs each and waits in a Kueue queue until GPUs are free. It needs these in place before you submit it:

- The `team-a` namespace.
- Kueue installed with its TrainJob integration enabled, which is off by default; the [Kueue TrainJob guide](https://kueue.sigs.k8s.io/docs/tasks/run/trainjobs/) covers both.
- The `ResourceFlavor`, `ClusterQueue` and `LocalQueue` from [Share the Platform](#share-the-platform-multi-tenancy-and-quotas), applied first, with a namespace `ResourceQuota` that admits eight GPUs.
- A training image of your own in place of `registry.example.test/ml/finetune:1.4.0`.

Create the namespace:

```console
$ kubectl create namespace team-a
```

Save the job as `trainjob.yaml`:

```yaml
apiVersion: trainer.kubeflow.org/v1alpha1
kind: TrainJob
metadata:
  name: finetune-qwen
  namespace: team-a
  labels:
    kueue.x-k8s.io/queue-name: team-a
spec:
  runtimeRef:
    name: torch-distributed
  trainer:
    image: registry.example.test/ml/finetune:1.4.0
    command: ["torchrun", "/workspace/train.py"]
    numNodes: 2
    resourcesPerNode:
      limits:
        nvidia.com/gpu: 4
```

Submit it:

```console
$ kubectl apply -f trainjob.yaml
```

Check its status. With the queues in place, the job stays suspended until Kueue admits it:

```console
$ kubectl -n team-a get trainjob finetune-qwen
```

Trainer 2.4 has two breaking changes: replicated job names in a runtime are limited to 20 characters, and suspended MPI-based jobs from before the upgrade cannot resume.

**KubeRay** (v1.8.0) runs Ray, a Python distributed computing framework: `RayJob` for runs to completion, `RayCluster` for a long-running cluster and `RayService` for Ray Serve, Ray's model serving library. Choose it when your teams already write Ray. The official chart is `kuberay/kuberay-operator` 1.8.0 from `https://ray-project.github.io/kuberay-helm/`. Both Trainer and KubeRay work with Kueue.

## Monitor GPUs, Latency and Cost

Once models serve real traffic, you need to see whether they are healthy, fast enough and worth what they cost. A model endpoint needs three views: hardware, engine and cost. [The Prometheus manual](/docs/prometheus/) owns scraping and PromQL and [the OpenTelemetry manual](/docs/opentelemetry/) owns tracing; this section names the signals.

### GPU Metrics From DCGM Exporter

DCGM Exporter publishes metrics from NVIDIA's Data Center GPU Manager (DCGM), labeled with the `namespace`, `pod` and `container` using each GPU. Version 4.9.0, which the operator ships, renamed the defaults and changed units: utilization is a 0 to 1 ratio, memory is in bytes, clocks in hertz. Dashboards on the old names go blank.

| Question | Metric (DCGM Exporter 4.9.0 and Later) |
| --- | --- |
| Is any kernel running? | `DCGM_FI_DEV_GPU_UTIL_RATIO` |
| How busy are the compute engines? | `DCGM_FI_PROF_GR_ENGINE_UTIL_RATIO`, `DCGM_FI_PROF_TENSOR_UTIL_RATIO` |
| How full is GPU memory? | `DCGM_FI_DEV_FB_USED_BYTES` and `DCGM_FI_DEV_FB_CAPACITY_BYTES` |
| Is it overheating or power-limited? | `DCGM_FI_DEV_GPU_TEMP_CELSIUS`, `DCGM_FI_DEV_BOARD_POWER_WATTS` |
| Has the hardware reported a fault? | `DCGM_FI_DEV_XID_ERROR`, `DCGM_FI_DEV_ROW_REMAP_FAILED` |

`DCGM_FI_DEV_GPU_UTIL_RATIO` only means some kernel (a program running on the GPU) ran during the sample, so judge real load with the profiling ratios. The standalone 4.10.0 release renamed four more profiling metrics, such as `DCGM_FI_PROF_PCIE_TX_BYTES` to `DCGM_FI_PROF_PCIE_TX_BYTES_PER_SECOND`.

### Engine Metrics From vLLM

vLLM's `/metrics` endpoint gives the view users feel: latency, throughput and queueing. p95 is the 95th percentile, the value that 95 percent of requests stay under:

| Question | Query |
| --- | --- |
| p95 time to first token | `histogram_quantile(0.95, sum by (le, model_name) (rate(vllm:time_to_first_token_seconds_bucket[5m])))` |
| p95 time between output tokens | `histogram_quantile(0.95, sum by (le, model_name) (rate(vllm:inter_token_latency_seconds_bucket[5m])))` |
| Output tokens per second | `sum by (model_name) (rate(vllm:generation_tokens_total[5m]))` |
| Prompt tokens per second | `sum by (model_name) (rate(vllm:prompt_tokens_total[5m]))` |
| Requests waiting | `sum by (model_name) (vllm:num_requests_waiting)` |
| KV cache pressure | `max by (model_name) (vllm:kv_cache_usage_perc)` |
| Preemptions (requests evicted for lack of cache) | `sum by (model_name) (rate(vllm:num_preemptions_total[5m]))` |

Older dashboards use `vllm:gpu_cache_usage_perc`, now `vllm:kv_cache_usage_perc`. Set objectives on p95 TTFT and inter-token latency, and alert on a sustained queue, not a spike.

### Work Out the Cost per Million Tokens

Cost per million tokens lets you compare a self-hosted model with a hosted API and spot idle replicas. Divide hourly GPU cost by tokens produced per hour. If a one-GPU node costs 4.00 an hour and sustains 1,500 output tokens per second, it makes 5.4 million tokens an hour, about 0.74 per million. Keep the price as a recording rule or dashboard constant. For throughput, take a rate of `vllm:generation_tokens_total` over a representative interval, summed across the same replicas the cost covers, then compute hourly cost / (tokens per second x 3,600 / 1,000,000). An idle replica still costs 4.00 an hour and makes nothing, so treat zero throughput as an undefined unit cost, not zero.

### Trace Requests With OpenTelemetry

A trace follows one request through the gateway, the model server and any retrieval step, so you can see where time went. Trace requests with OpenTelemetry from the client or gateway. The GenAI semantic conventions, now in their own repository (first release v0.1.0, 2026-11-21), define attributes such as `gen_ai.request.model` and metrics such as `gen_ai.client.token.usage` and `gen_ai.server.time_to_first_token`. They are marked Development, so expect renames.

## Share the Platform: Multi-Tenancy and Quotas

A shared GPU pool needs rules, or the first team to deploy takes every GPU. Two tools set those rules: a Kubernetes ResourceQuota, which rejects pods over a fixed limit, and Kueue, which queues jobs until quota is free.

**Namespaces and ResourceQuota.** Give each team a namespace and cap its GPUs; quotas on extended resources use the `requests.` prefix. Save this as `gpu-quota.yaml`:

```yaml
apiVersion: v1
kind: ResourceQuota
metadata:
  name: gpu-quota
  namespace: team-a
spec:
  hard:
    requests.nvidia.com/gpu: "8"
```

Apply it:

```console
$ kubectl apply -f gpu-quota.yaml
```

Check how much of the quota the team uses:

```console
$ kubectl -n team-a describe resourcequota gpu-quota
```

A pod over quota is rejected at creation, which suits serving workloads with a fixed budget. The limit of eight here admits the eight-GPU training job in [Run Fine-Tuning and Batch Jobs](#run-fine-tuning-and-batch-jobs), and any serving pods in `team-a` count against the same eight.

**Kueue for queued work.** Training jobs should wait, not be rejected. Kueue (v0.21.1) admits whole jobs from queues when quota is free. A `ResourceFlavor` names a kind of node, a `ClusterQueue` holds the quota, and each team's `LocalQueue` points at it. `namespaceSelector: {}` lets every namespace use the `ClusterQueue`. Save this as `kueue.yaml`:

```yaml
apiVersion: kueue.x-k8s.io/v1beta2
kind: ResourceFlavor
metadata:
  name: gpu-node
spec:
  nodeLabels:
    nvidia.com/gpu.present: "true"
---
apiVersion: kueue.x-k8s.io/v1beta2
kind: ClusterQueue
metadata:
  name: training
spec:
  namespaceSelector: {}
  resourceGroups:
    - coveredResources: ["cpu", "memory", "nvidia.com/gpu"]
      flavors:
        - name: gpu-node
          resources:
            - name: cpu
              nominalQuota: 64
            - name: memory
              nominalQuota: 512Gi
            - name: nvidia.com/gpu
              nominalQuota: 8
---
apiVersion: kueue.x-k8s.io/v1beta2
kind: LocalQueue
metadata:
  name: team-a
  namespace: team-a
spec:
  clusterQueue: training
```

Apply it:

```console
$ kubectl apply -f kueue.yaml
```

Jobs opt in with the `kueue.x-k8s.io/queue-name` label. Kueue admission does not override a Kubernetes ResourceQuota: a job Kueue admits still fails to create pods past the namespace quota, so align both budgets before you submit a distributed job. A cohort is a group of `ClusterQueue` objects that can borrow each other's unused quota.

**Isolation.** A quota does not stop one team's pod from hurting another's on a shared GPU. Give tenants who do not trust each other whole GPUs or MIG slices, never time-sliced replicas. Give each team its own namespace with network policy ([the Kubernetes Security manual](/docs/kubernetes_security/)) and its own gateway key, so you can attribute and revoke usage per team.

## Secure Models and Endpoints

Model files can run code when the server loads them, and a model server can reach whatever the network allows. Treat a model like any software you pull from outside: check where it came from, then lock down the endpoint and its network.

### The Model Supply Chain

**Prefer safetensors.** Older PyTorch checkpoints use Python's pickle format, which can run arbitrary code on load; safetensors holds only tensors and metadata.

**Refuse remote code.** `--trust-remote-code` runs Python shipped in the model repository inside your server. Leave it off unless you have read the code and pinned the revision.

**Pin and verify the bytes.** Pin a revision, mirror it, and sign it. The OpenSSF Model Signing (OMS) specification defines one detached signature, in Sigstore bundle format, over a manifest of every file in the model directory. Its reference implementation, the Sigstore `model-signing` package (1.1.1), signs with keyless Sigstore identities, keys, certificates, or hardware security modules through PKCS #11, the standard interface to them.

Install it in a virtual environment; if it then fails to import `certifi` or `OpenSSL`, also install `certifi` and `pyopenssl`:

```console
$ python3 -m pip install model-signing==1.1.1
```

For a lab, generate an elliptic-curve private key. In production, keep the private key in your secret store or a hardware security module:

```console
$ openssl ecparam -name prime256v1 -genkey -noout -out signing.key
```

Derive the public key that verifiers use:

```console
$ openssl ec -in signing.key -pubout -out signing.pub
```

Sign a model directory with the private key:

```console
$ model_signing sign key qwen2.5-7b-instruct --private_key signing.key --signature qwen2.5-7b-instruct.sig
```

Verify before you publish or load; a changed file fails with a hash mismatch naming it:

```console
$ model_signing verify key qwen2.5-7b-instruct --signature qwen2.5-7b-instruct.sig --public_key signing.pub
```

For keyless signing in CI, `model_signing sign <dir>` runs the Sigstore OpenID Connect (OIDC) flow and `verify` takes `--identity` and `--identity_provider`. When weights travel as OCI artifacts, also sign the digest with [Cosign](/docs/cosign/) and enforce the signature at admission with a policy engine such as [Kyverno](/docs/kyverno/).

### Lock Down the Endpoint

An API key on the model server is not enough protection by itself. vLLM's `--api-key` (or `VLLM_API_KEY`) protects only `/v1`, `/v2`, `/inference` and `/cohere`. Other endpoints on the same port, including `/invocations`, `/pooling`, `/classify` and `/score`, answer without a key, and vLLM's security guide says not to rely on it alone. Keep the Service `ClusterIP` and put an authenticating gateway in front that forwards only the paths you intend.

Keep keys and hub tokens in Secrets fed from your secret store, never in values or Compose files ([the Secrets manual](/docs/secrets/)), and give each consuming team its own key.

### Restrict Network Egress

Once weights are local, a model server needs no internet, and denying it stops a compromised server, or a model manipulated into fetching a URL, from reaching out. This NetworkPolicy allows the vLLM pods only DNS; add your metrics and tracing endpoints:

```yaml
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: model-server-egress
  namespace: llm
spec:
  podSelector:
    matchLabels:
      app: qwen
  policyTypes: ["Egress"]
  egress:
    - to:
        - namespaceSelector:
            matchLabels:
              kubernetes.io/metadata.name: kube-system
          podSelector:
            matchLabels:
              k8s-app: kube-dns
      ports:
        - protocol: UDP
          port: 53
        - protocol: TCP
          port: 53
```

A server that still tries to download then fails at start, which flags a missing `HF_HUB_OFFLINE=1` or local path. Agents need allowlisted egress instead, which [the MCP Agents manual](/docs/mcp_agents/) covers.

## Run It Air-Gapped

An air-gapped network has no connection to the internet, so every image, chart and model file must be copied in. The work is an inventory: list what the stack pulls, mirror it into a local registry, and prove the install works with no outside connection.

| Item | What to Mirror | Notes |
| --- | --- | --- |
| GPU Operator | Every image in the chart: operator, driver, toolkit, device plugin, GPU Feature Discovery, DCGM Exporter, MIG Manager, validator, Node Feature Discovery | The driver image is built per operating system release; mirror the tag for each OS your nodes run, or preinstall drivers and set `driver.enabled: false` |
| Charts | `nvidia/gpu-operator`, the KServe OCI charts, KEDA, Kueue, CloudNativePG | Pull with `helm pull`; OCI charts mirror like images |
| Serving images | `vllm/vllm-openai:v0.35.0`, KServe runtimes such as `kserve/huggingfaceserver:v0.21.0`, the storage initializer | The vLLM image is many gigabytes; budget transfer time |
| Model weights | Each model as an OCI artifact or modelcar image, plus its signature | Record the source revision you mirrored |
| Data services | The CloudNativePG `standard` image, Qdrant | Include the embedding model too |

Point every chart's image repository at your registry, for example `registry.example.test/nvidia`, pinned by digest. Set `HF_HUB_OFFLINE=1` so a missing file fails at once with a clear error instead of trying to download. Give KServe `oci://` or `pvc://` URIs instead of `hf://`.

Zarf packages the charts and every image, including modelcar images holding your weights, into one signed archive, and the build fails if anything is unreachable on the connected side; [the Zarf manual](/docs/zarf/) teaches it.

Prove it: with egress blocked, delete a model pod and confirm it serves again from local weights, and replace a GPU node and confirm the driver rebuilds from mirrored images. A test on nodes that already hold the images and weights in their caches proves nothing, because nothing is downloaded.

## Upgrade the Stack

Each layer has its own release schedule, and each upgrade can break something different. Upgrade one layer at a time and check the dashboards between steps.

- **GPU driver.** The driver DaemonSet uses the `OnDelete` update strategy, so a new driver pod starts only when the old one is deleted. The operator's upgrade controller does this one node at a time and evicts that node's GPU pods. Keep spare GPU capacity for the evicted pods.
- **GPU Operator chart.** Read the bundled components' notes; DCGM Exporter 4.9.0 renamed metrics.
- **vLLM.** Run the new version beside the old, compare evaluation results, TTFT and throughput, then shift traffic.
- **KServe and llm-d.** Upgrade CRD charts first and watch for API version changes.
- **Models.** A new version is a new digest and signature; canary it and keep the old one deployable.

## Failure Modes and Fixes

Each entry starts from what you see, lists the likely causes with the most common first, gives the command that tells the causes apart, and ends with the fix. The examples use the names from the deploy section: the `llm` namespace and `qwen` Deployment for vLLM, and the `models` namespace for KServe. Change them to match yours.

### Pods Stay Pending With Insufficient `nvidia.com/gpu`

Symptom: a model server pod stays `Pending`, and its events say `0/N nodes are available: N Insufficient nvidia.com/gpu`.

Causes, most likely first: the GPU Operator is unhealthy so no node advertises GPUs; every GPU is allocated, often to the old pod in a rolling update; the pod lacks the taint's toleration; or a node selector names a GPU you lack. Read the scheduler's message:

```console
$ kubectl -n llm describe pod -l app=qwen
```

Compare allocatable and allocated GPUs per node:

```console
$ kubectl describe nodes | grep -E "^Name:|nvidia.com/gpu"
```

If no node lists `nvidia.com/gpu`, fix the operator first ([the next entry](#gpu-operator-pods-crash-or-the-driver-pod-never-finishes)). If every GPU is allocated during a rollout, set the Deployment strategy to `Recreate` or add a GPU. If the events name an untolerated taint, add the toleration to the pod spec.

### GPU Operator Pods Crash or the Driver Pod Never Finishes

Symptom: `nvidia-driver-daemonset` pods loop in `Init` or `CrashLoopBackOff`, and validator pods never complete.

Causes: no driver build for the node's kernel or OS release; a driver installed on the host conflicts with the driver container; Secure Boot rejects the unsigned kernel module; or, on a disconnected network, the OS-specific driver image is not mirrored. Read the driver log:

```console
$ kubectl -n gpu-operator logs -l app=nvidia-driver-daemonset --all-containers --tail=50
```

With a driver already on the host, set `driver.enabled: false`. Otherwise move to a supported OS image, or mirror the driver tag for each node OS.

### An InferenceService Never Becomes Ready

Symptom: `kubectl -n models get inferenceservice qwen` shows `READY` as `False` or `Unknown` long after the weights should have downloaded.

Causes, most likely first: no serving runtime is installed for the model format; the storage initializer cannot download the weights (a gated model without a token, a wrong URI, or blocked egress); or the predictor pod is `Pending` for a GPU. Read the conditions, which name the failing step:

```console
$ kubectl -n models describe inferenceservice qwen
```

List the predictor pods and their state:

```console
$ kubectl -n models get pods -l serving.kserve.io/inferenceservice=qwen
```

If a pod is stuck in `Init`, read the download log:

```console
$ kubectl -n models logs -l serving.kserve.io/inferenceservice=qwen -c storage-initializer
```

If the pod is in `CrashLoopBackOff`, read the model server log:

```console
$ kubectl -n models logs -l serving.kserve.io/inferenceservice=qwen -c kserve-container
```

If no pod exists, check that the runtimes are installed:

```console
$ kubectl get clusterservingruntimes
```

An empty list means the `kserve-runtime-configs` chart is missing or was installed without `kserve.servingruntime.enabled=true`. A download error means fix the URI, the token or the egress policy. A `Pending` pod is the first entry in this section.

### The Model Download Fails at Startup

Symptom: a vLLM pod restarts or exits soon after start, and its log shows a `401` or `403` error from the Hugging Face Hub, a `GatedRepoError`, or a connection error.

Causes: the model is gated and the pod has no `HF_TOKEN`, or the token's account has not accepted the model's license; a NetworkPolicy or firewall blocks egress; or `HF_HUB_OFFLINE=1` is set and the files are not in the cache. Read the end of the log from the last failed start:

```console
$ kubectl -n llm logs deploy/qwen --previous --tail=50
```

A `401`, `403` or `GatedRepoError` means the token: accept the license on the model's page with the token's account, store the token in a Secret and pass it as `HF_TOKEN`. A connection error means egress: allow the hub through your proxy, or load weights from your registry as [Store, Cache and Pre-Pull Model Weights](#store-cache-and-pre-pull-model-weights) explains. An error about a missing file with offline mode on means the cache is empty: populate it before setting `HF_HUB_OFFLINE=1`.

### The Pod Restarts While the Model Is Still Loading

Symptom: the pod restarts every few minutes and never becomes `Ready`; the log ends in the middle of loading, sometimes with `KeyboardInterrupt: terminated`.

Cause: a probe fails before loading finishes and the kubelet kills the pod, restarting the download if the cache is not persistent. Check the reason and probe events:

```console
$ kubectl -n llm describe pod -l app=qwen
```

Measure how long one start takes, from pod creation to the log line `Application startup complete`. Set the startup probe's `periodSeconds` times `failureThreshold` well above that time. Keep weights on a PVC or image volume so a restart does not download them again.

### Out of Memory on a GPU That Should Fit the Model

Symptom: the server exits at startup with a CUDA out-of-memory error, or its log says there is not enough memory for the KV cache, even though the weights are smaller than the GPU.

Causes: the model's default maximum context needs more KV cache than the weights leave; another process shares the GPU; or a MIG slice is smaller than assumed. Find the driver pod on the affected node:

```console
$ kubectl -n gpu-operator get pods -l app=nvidia-driver-daemonset --field-selector spec.nodeName=<node>
```

See who holds GPU memory on that node:

```console
$ kubectl -n gpu-operator exec <driver-pod> -- nvidia-smi
```

When the node image ships the driver and the operator runs no driver pod, run `nvidia-smi` on the node itself.

Redo the arithmetic in [Size a Model to a GPU](#size-a-model-to-a-gpu) and set `--max-model-len` to the context users need; that is the usual fix. With another process on the GPU, set `--gpu-memory-utilization` to this server's share. Otherwise use a quantized model, a larger GPU, or `--tensor-parallel-size`.

### Requests Return 401 Unauthorized

Symptom: `/health` answers, but every call under `/v1` returns HTTP `401` with an `Unauthorized` error.

Causes: the client sends no `Authorization: Bearer <key>` header; the client sends a different key; or the Secret changed and the pod still holds the old key, because environment variables are read only when the container starts. Test with the key from the Secret, through the port-forward from the deploy section:

```console
$ curl -s -o /dev/null -w '%{http_code}\n' http://localhost:8000/v1/models -H "Authorization: Bearer $(kubectl -n llm get secret vllm-api-key -o jsonpath='{.data.key}' | base64 -d)"
```

A `200` means the server is fine and the client has the wrong key or no header: fix the client. A `401` with the Secret's key means the pod started with an older key. Restart it so it reads the current Secret:

```console
$ kubectl -n llm rollout restart deployment/qwen
```

### The Model Loads but Requests Time Out

Symptom: the pod is `Ready` and `/v1/models` answers, but chat requests hang until the client gives up.

Causes: requests queue behind a full batch; prompts or `max_tokens` are huge; or a proxy times out before generation ends. Check the queue and the cache:

```console
$ kubectl -n llm exec deploy/qwen -- python3 -c "import urllib.request; print(''.join(l for l in urllib.request.urlopen('http://localhost:8000/metrics').read().decode().splitlines(True) if l.startswith(('vllm:num_requests_waiting', 'vllm:num_requests_running', 'vllm:kv_cache_usage_perc'))))"
```

A growing queue with `kv_cache_usage_perc` near 1.0 means the server is out of capacity: add replicas, lower `--max-model-len`, or use a bigger GPU. A short queue with slow requests means the requests are too large: cap `max_tokens` at the gateway. If requests complete on the server while clients time out, raise the proxy timeout and stream responses.

### GPU Dashboards Show No Data After an Upgrade

Symptom: after upgrading the GPU Operator or DCGM Exporter, GPU utilization and memory panels go blank while the exporter pods are healthy.

Cause: DCGM Exporter 4.9.0 renamed metrics and changed units, for example `DCGM_FI_DEV_GPU_UTIL` (percent) to `DCGM_FI_DEV_GPU_UTIL_RATIO` (0 to 1) and `DCGM_FI_DEV_FB_USED` (MiB) to `DCGM_FI_DEV_FB_USED_BYTES`. The exporter image is distroless, with no shell, so forward its Service port in a second terminal:

```console
$ kubectl -n gpu-operator port-forward service/nvidia-dcgm-exporter 9400:9400
```

Then list the metric names it now emits:

```console
$ curl -s http://localhost:9400/metrics | grep -o '^DCGM_FI_[A-Z_]*' | sort -u
```

Update queries and alerts to the new names and rescale thresholds: above 90 becomes above 0.9.

### Answers Get Slower With No Error

Symptom: tokens per second fall over hours or on warm days, `vllm:inter_token_latency_seconds` rises, and nothing in the logs reports an error. Or a model you sized for one GPU runs far slower than the estimate in [Memory Bandwidth Sets Generation Speed](#memory-bandwidth-sets-generation-speed).

Causes, most likely first: the GPU lowers its clocks because it is too hot or at its power cap; part of the model runs on the CPU because it did not fit in GPU memory; or more users share the GPU than the KV cache holds, so requests wait. On the GPU host, read the clock event reasons, which name any active slowdown such as `SW Power Cap` or `HW Thermal Slowdown`:

```console
$ nvidia-smi -q -d PERFORMANCE
```

If every reason shows `Not Active`, the clocks are not reduced. Then check the llama.cpp startup log for how many layers it placed on the GPU, or read `vllm:num_requests_waiting` and `vllm:kv_cache_usage_perc` as [The Model Loads but Requests Time Out](#the-model-loads-but-requests-time-out) shows.

For thermal slowdown, improve airflow or lower the power limit; for a power cap, check the limit and the power supply; for offloading, use a smaller quantization or more GPU memory; for queueing, add capacity.

### The Model Server Does Not Scale Up Under Load

Symptom: `vllm:num_requests_waiting` stays above the threshold and TTFT climbs, but the Deployment keeps one replica.

Causes, most likely first: KEDA cannot reach Prometheus or the query returns no data, often because Prometheus does not scrape the vLLM pods or a label in the query does not match; `maxReplicaCount` is reached; or new replicas stay `Pending` because no GPU is free. Read the ScaledObject's conditions and events, which name a failed query:

```console
$ kubectl -n llm describe scaledobject qwen
```

KEDA drives a Horizontal Pod Autoscaler named `keda-hpa-<scaledobject-name>`. Compare its current metric value with the target and the replica count:

```console
$ kubectl -n llm get hpa keda-hpa-qwen
```

A query error or an `<unknown>` target means fix the scrape or the query: run the query in Prometheus and check the `namespace` and `model_name` labels. A value above the target with replicas at `maxReplicaCount` means raise the maximum. New pods in `Pending` mean the cluster has no free GPU, which [the first entry](#pods-stay-pending-with-insufficient-nvidiacomgpu) covers.

### The First Requests After Idle Fail

Symptom: with scale to zero enabled, the first requests after a quiet period return errors or time out, and later ones succeed.

Cause: nothing holds requests while the first replica starts, or clients time out first. Check the scaling events:

```console
$ kubectl -n llm describe scaledobject qwen
```

Add a request-holding proxy (the KEDA HTTP add-on, or KServe in Knative mode), cache weights near the GPU, or keep `minReplicaCount: 1` for interactive endpoints.

## Choosing a Serving Stack

The serving options overlap, and the right one depends on how many models you run and how much scale each needs. They also stack: KServe and llm-d both run vLLM underneath, and llm-d's router plugs into the Gateway API Inference Extension.

| If You Need | Choose | Why | Watch For |
| --- | --- | --- | --- |
| One or two models on one GPU host, no cluster | vLLM with Docker Compose | Fewest components to run | No failover; you own restarts and upgrades |
| A few models in a cluster, full control | vLLM with plain manifests, plus KEDA | Every object visible and reviewable | Repetitive YAML per model; you build canaries yourself |
| Many models, many teams, a standard way to declare them | KServe `InferenceService` | One resource per model; runtimes, storage and canaries built in | Another control plane to upgrade; Knative mode adds Knative |
| Large models or high traffic where cache reuse and prefill load dominate | llm-d (or KServe `LLMInferenceService`) | Cache-aware routing, prefill and decode split, multi-node | Newer and faster-moving; needs an inference gateway |
| Smarter load balancing in front of any of the above | Gateway API Inference Extension with an endpoint picker | Picks a pod for each request from queue depth and KV cache, not per connection | Needs a gateway that implements it |
| Hosted model APIs only | No serving stack; a gateway with keys and egress control | Nothing to run on GPUs | Data leaves your network; see the LLMs and Agents manual |

A sensible path for most platforms: start with vLLM manifests and KEDA for the first models, move to KServe when a third or fourth team asks, and add llm-d or an inference gateway when metrics show replicas unevenly loaded or prefill work slowing decode.

## Quick Reference

The commands and settings from this manual that you return to.

### Install and Verify

| Task | Command |
| --- | --- |
| Install the GPU Operator | `helm upgrade --install gpu-operator nvidia/gpu-operator --version v26.7.3 -n gpu-operator --create-namespace -f values.yaml --wait` |
| Check operator health | `kubectl get clusterpolicy` |
| List GPUs per node | `kubectl get nodes -o json \| jq '.items[] \| select(.status.allocatable["nvidia.com/gpu"] != null) \| {name: .metadata.name, gpus: .status.allocatable["nvidia.com/gpu"]}'` |
| Deploy the vLLM manifests | `kubectl apply -f vllm.yaml` |
| Wait for the model | `kubectl -n llm rollout status deployment/qwen --timeout=20m` |
| Install KServe CRDs | `helm upgrade --install kserve-crd oci://ghcr.io/kserve/charts/kserve-crd --version v0.21.0 -n kserve --create-namespace` |
| Install KServe | `helm upgrade --install kserve oci://ghcr.io/kserve/charts/kserve-resources --version v0.21.0 -n kserve -f kserve-values.yaml` |
| Install KServe runtimes | `helm upgrade --install kserve-runtime-configs oci://ghcr.io/kserve/charts/kserve-runtime-configs --version v0.21.0 -n kserve --set kserve.servingruntime.enabled=true` |
| Check an InferenceService | `kubectl -n models get inferenceservice qwen` |
| Start with Compose | `docker compose up -d` |
| Check the API | `curl -s http://localhost:8000/v1/models -H "Authorization: Bearer <key>"` |
| Check a KEDA ScaledObject | `kubectl -n llm get scaledobject qwen` |

### Share GPUs

| Task | Command |
| --- | --- |
| Taint a GPU node | `kubectl taint nodes <node> nvidia.com/gpu=present:NoSchedule` |
| Apply a MIG layout | `kubectl label nodes <node> nvidia.com/mig.config=all-1g.10gb --overwrite` |
| Watch the MIG layout apply | `kubectl get node <node> -L nvidia.com/mig.config.state` |
| Reload time-slicing settings | `kubectl -n gpu-operator rollout restart daemonset/nvidia-device-plugin-daemonset` |
| List DRA device classes | `kubectl get deviceclasses` |
| Check GPU quota use | `kubectl -n <namespace> describe resourcequota gpu-quota` |

### Troubleshoot

| Task | Command |
| --- | --- |
| Read why a pod is Pending or restarting | `kubectl -n llm describe pod -l app=qwen` |
| Compare GPUs per node | `kubectl describe nodes \| grep -E "^Name:\|nvidia.com/gpu"` |
| Read the GPU driver log | `kubectl -n gpu-operator logs -l app=nvidia-driver-daemonset --all-containers --tail=50` |
| Read a model server's last failed start | `kubectl -n llm logs deploy/qwen --previous --tail=50` |
| Read KServe download errors | `kubectl -n models logs -l serving.kserve.io/inferenceservice=qwen -c storage-initializer` |
| See who holds GPU memory | `kubectl -n gpu-operator exec <driver-pod> -- nvidia-smi` |
| See why a GPU runs slower (on the host) | `nvidia-smi -q -d PERFORMANCE` |
| Read GPU power limits (on the host) | `nvidia-smi -q -d POWER` |
| Pick up a changed API key Secret | `kubectl -n llm rollout restart deployment/qwen` |
| See why KEDA does not scale | `kubectl -n llm describe scaledobject qwen` |

### Resource Names and Labels

| Item | Value |
| --- | --- |
| NVIDIA GPU resource | `nvidia.com/gpu` (MIG mixed: `nvidia.com/mig-<profile>`) |
| AMD GPU resource | `amd.com/gpu` |
| Intel GPU resources | `gpu.intel.com/i915`, `gpu.intel.com/xe` |
| GPU node taint | `nvidia.com/gpu=present:NoSchedule` |
| GPU model label | `nvidia.com/gpu.product` |
| MIG layout label | `nvidia.com/mig.config` (state in `nvidia.com/mig.config.state`) |
| Device plugin config label | `nvidia.com/device-plugin.config` |
| GPU quota key | `requests.nvidia.com/gpu` |
| DRA API | `resource.k8s.io/v1` (GA since Kubernetes 1.34) |
| Inference pool API | `inference.networking.k8s.io/v1`, kind `InferencePool` |

### vLLM Settings and GPU Signals

| Item | Value |
| --- | --- |
| Pinned image | `vllm/vllm-openai:v0.35.0` (non-root user UID 2000, GID 0) |
| Port and health | 8000, `/health` |
| Limit context | `--max-model-len <tokens>` |
| Cap memory share | `--gpu-memory-utilization <fraction>` (unset by default) |
| Split across GPUs | `--tensor-parallel-size <n>` |
| API key | `--api-key` or `VLLM_API_KEY` (protects `/v1`, `/v2`, `/inference`, `/cohere` only) |
| Offline loading | `HF_HUB_OFFLINE=1` |
| Scale signal | `vllm:num_requests_waiting` |
| Latency | `vllm:time_to_first_token_seconds`, `vllm:inter_token_latency_seconds` |
| Throughput | `vllm:generation_tokens_total`, `vllm:prompt_tokens_total` |
| Cache pressure | `vllm:kv_cache_usage_perc`, `vllm:num_preemptions_total` |
| GPU busy and memory | `DCGM_FI_PROF_GR_ENGINE_UTIL_RATIO`, `DCGM_FI_DEV_FB_USED_BYTES` |

### Sizing Arithmetic

| Quantity | Formula |
| --- | --- |
| Weights | parameters x bytes per parameter (2 for bfloat16) |
| KV cache per token | 2 x layers x KV heads x head dimension x bytes per value |
| Cost per million output tokens | hourly GPU cost / (output tokens per second x 3,600 / 1,000,000) |
| Quantized weights | parameters x bits per weight / 8 (about 8.5 bits for `Q8_0`, 4.9 for `Q4_K_M`) |
| Idealized decode speed for one request (ordinary decoding, one token per pass) | memory bandwidth / size of the weights |
| Wall power of a GPU host | (GPU power limits + rest of host) / power supply efficiency |
| Heat | watts x 3.412 = BTU per hour |

## Sources

- [NVIDIA GPU Operator installation guide](https://docs.nvidia.com/datacenter/cloud-native/gpu-operator/latest/getting-started.html): the chart repository, install command, Pod Security label, chart options and verification steps for v26.7.3.
- [`nvidia/gpu-operator` on Artifact Hub](https://artifacthub.io/packages/helm/gpu-operator/gpu-operator) and the [GPU Operator releases](https://github.com/NVIDIA/gpu-operator/releases): the official chart, its version and the bundled component versions.
- [NVIDIA GPU Operator GPU sharing](https://docs.nvidia.com/datacenter/cloud-native/gpu-operator/latest/gpu-sharing.html) and [MIG support](https://docs.nvidia.com/datacenter/cloud-native/gpu-operator/latest/gpu-operator-mig.html): the time-slicing ConfigMap, its limitations, MIG strategies, profile labels and disruption warnings.
- [NVIDIA k8s-device-plugin](https://github.com/NVIDIA/k8s-device-plugin): the device plugin and GPU Feature Discovery labels.
- [Kubernetes Dynamic Resource Allocation](https://kubernetes.io/docs/concepts/scheduling-eviction/dynamic-resource-allocation/), [DRA features](https://kubernetes.io/docs/concepts/resource-management/dynamic-resource-allocation/dra-features/), [allocating devices with DRA](https://kubernetes.io/docs/tasks/configure-pod-container/assign-resources/allocate-devices-dra/) and the [v1.34 DRA graduation post](https://kubernetes.io/blog/2025/09/01/kubernetes-v1-34-dra-updates/): DRA status, API kinds, examples and the preemption limitation.
- [DRA Driver for NVIDIA GPUs](https://github.com/kubernetes-sigs/dra-driver-nvidia-gpu): support status of GPU allocation and ComputeDomains.
- [Kubernetes image volumes](https://kubernetes.io/docs/tasks/configure-pod-container/image-volumes/): the `image` volume source, its stable status since v1.36 and `subPath` support.
- [vLLM documentation](https://docs.vllm.ai/), [Using Docker](https://docs.vllm.ai/en/latest/deployment/docker.html), [Kubernetes deployment](https://docs.vllm.ai/en/latest/deployment/k8s.html), [security guide](https://docs.vllm.ai/en/latest/usage/security.html) and [metrics design](https://docs.vllm.ai/en/latest/design/metrics.html): the image, non-root user, probes, API key coverage and metric names.
- [vLLM releases](https://github.com/vllm-project/vllm/releases) and the [vLLM image on Docker Hub](https://hub.docker.com/r/vllm/vllm-openai): v0.35.0, its date and digest.
- [KServe Standard mode installation](https://kserve.github.io/website/docs/admin-guide/kubernetes-deployment), [first GenAI InferenceService](https://kserve.github.io/website/docs/getting-started/genai-first-isvc) and [KServe charts](https://github.com/kserve/kserve/tree/master/charts): the OCI charts, prerequisites, deployment modes, the Hugging Face runtime and the `/openai` path.
- [KServe storage options](https://kserve.github.io/website/docs/model-serving/storage/overview) and [configuration reference](https://kserve.github.io/website/docs/admin-guide/configurations): `hf://`, `oci://` modelcars and `enableModelcar`.
- [KServe on cncf.io](https://www.cncf.io/projects/kserve/), [llm-d on cncf.io](https://www.cncf.io/projects/llm-d/), [Kubeflow on cncf.io](https://www.cncf.io/projects/kubeflow/): CNCF maturity levels and dates.
- [llm-d repository and v1.1.0 release notes](https://github.com/llm-d/llm-d/releases/tag/v1.1.0): components, version alignment and the well-lit path guides.
- [Gateway API Inference Extension](https://gateway-api-inference-extension.sigs.k8s.io/) and its [v1.6.0 release notes](https://github.com/kubernetes-sigs/gateway-api-inference-extension/releases/tag/v1.6.0): InferencePool, the endpoint picker, implementing gateways and the move of components to llm-d.
- [KEDA Prometheus scaler](https://keda.sh/docs/latest/scalers/prometheus/) and the [KEDA HTTP add-on](https://github.com/kedacore/http-add-on): the trigger fields and request-holding scale to zero.
- [Kueue documentation](https://kueue.sigs.k8s.io/docs/) and [releases](https://github.com/kubernetes-sigs/kueue/releases): ResourceFlavor, ClusterQueue, LocalQueue and v0.21.1.
- [Kueue TrainJob guide](https://kueue.sigs.k8s.io/docs/tasks/run/trainjobs/): the TrainJob prerequisites and the integration that must be enabled in Kueue.
- [KEDA ScaledObject specification](https://keda.sh/docs/2.21/reference/scaledobject-spec/): `cooldownPeriod` applying only to scale to zero, and `advanced.horizontalPodAutoscalerConfig.behavior` for scale-down stabilization.
- [Kubeflow Trainer v2.4.0 release](https://github.com/kubeflow/trainer/releases/tag/v2.4.0): the Helm install, TrainJob API and breaking changes.
- [KubeRay](https://github.com/ray-project/kuberay) and its [Helm charts](https://github.com/ray-project/kuberay-helm): RayJob, RayCluster, RayService and chart 1.8.0.
- [NVIDIA DCGM Exporter releases](https://github.com/NVIDIA/dcgm-exporter/releases): the 4.9.0 and 4.10.0 metric renames, units and default counters.
- [OpenTelemetry GenAI semantic conventions](https://github.com/open-telemetry/semantic-conventions-genai): metric and attribute names and their Development status.
- [pgvector](https://github.com/pgvector/pgvector) and [CloudNativePG PostgreSQL images](https://github.com/cloudnative-pg/postgres-containers): pgvector 1.0.0, distance operators, HNSW indexes and the `standard` image contents.
- [Qdrant Helm chart](https://github.com/qdrant/qdrant-helm): the official chart and version 1.20.3.
- [Sigstore model-transparency](https://github.com/sigstore/model-transparency) and the [OpenSSF Model Signing specification](https://github.com/ossf/model-signing-spec): the `model_signing` CLI and the OMS signature format.
- [llama.cpp quantization](https://github.com/ggml-org/llama.cpp/blob/master/tools/quantize/README.md) and [llama.cpp server options](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md): bits per weight for each quantization format, `--n-gpu-layers`, `--split-mode` and `--tensor-split`.
- [`Qwen/Qwen2.5-72B-Instruct` model card](https://huggingface.co/Qwen/Qwen2.5-72B-Instruct) and its [configuration](https://huggingface.co/Qwen/Qwen2.5-72B-Instruct/blob/main/config.json): 72.7 billion parameters, 80 layers, 8 key-value heads and hidden size 8,192 for the sizing example.
- [vLLM parallelism and scaling](https://docs.vllm.ai/en/latest/serving/parallelism_scaling.html): when to use one GPU, tensor parallelism or pipeline parallelism, and the advice for GPUs without NVLink.
- [nvidia-smi documentation](https://docs.nvidia.com/deploy/nvidia-smi/index.html): `-q -d` display sections, clock event reasons and `-pl` power limits.
- [Docker Compose GPU support](https://docs.docker.com/compose/how-tos/gpu-support/): the device reservation syntax and its rules.
- [AMD GPU Operator](https://github.com/ROCm/gpu-operator) and [Intel device plugins for Kubernetes](https://github.com/intel/intel-device-plugins-for-kubernetes): AMD and Intel GPU resource names and installs.
