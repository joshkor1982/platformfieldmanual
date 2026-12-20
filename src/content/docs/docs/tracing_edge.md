---
title: "Tracing Across Brokers and Disconnected Sites Field Manual"
description: "Carry trace context through Kafka, NATS, MQTT, AMQP and Zenoh messages, and run tracing at a site with a slow or broken link: sample at the site, keep payload at the site, and queue traces on disk until the link returns."
sidebar:
  label: "Tracing at the Edge"
  order: 107
---

Download the [Tracing Across Brokers and Disconnected Sites PDF](/field-manuals/tracing_edge.pdf) for offline use, the [EPUB](/field-manuals/epub/tracing_edge.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#tracing-across-brokers-and-disconnected-sites-field-manual).

:::tip[Fast answers]
- **Where trace context goes**: Kafka record headers, NATS headers, MQTT 5 user properties, AMQP headers or application properties, a Zenoh attachment. MQTT 3.1.1 has no field.
- **Key name**: `traceparent`, all lowercase. NATS header keys are case-sensitive.
- **Parent or link**: one message, one handler: parent is allowed. Batch or replay: span links.
- **Survive a link outage**: `sending_queue.storage` set to a `file_storage` extension, plus `retry_on_failure.max_elapsed_time: 0s`.
- **Keep payload at the site**: the `redaction` processor with `allow_all_keys: false` and `service.name` in `allowed_keys`.
- **Context from another organization**: start a new trace with a span link to it. Never continue it.
- **Backlog drain time**: queued bytes / (link budget - live trace rate).
:::

## About This Manual

This manual covers tracing through message brokers and tracing at a site with a slow or unreliable link. [The OpenTelemetry manual](/docs/opentelemetry/) owns SDKs, the Collector, `traceparent` over HTTP and sampling; [the Jaeger manual](/docs/jaeger/) owns the trace store; [the Observability manual](/docs/observability/) owns what to measure. Read the OpenTelemetry manual first. If a trace breaks at a broker, go to [Carry Trace Context in Message Headers](#carry-trace-context-in-message-headers). To build a site, go to [Deploy a Site Tracing Stack](#deploy-a-site-tracing-stack). If something is wrong now, go to [Failure Modes and Fixes](#failure-modes-and-fixes).

The examples were run on 2026-12-14 with **OpenTelemetry Collector Contrib 0.167.0** (released 2026-12-11), **Jaeger 2.23.0**, **NATS Server 2.15.3**, the **OpenTelemetry Python SDK 1.46.1**, **nats-py 2.17.0** and **eclipse-zenoh 1.10.2**. The Helm example renders chart **`open-telemetry/opentelemetry-collector` 0.184.3**. Span names and attributes follow **OpenTelemetry semantic conventions v1.46.0**, released 2026-12-14. Every source was checked against official documentation on 2026-12-14. You need Docker with Compose, `curl` and [`jq`](/docs/jq_yq/).

## Trace Context Challenges at a Broker or Weak Link

A trace is a tree of spans, each one timed operation, that records one piece of work across services. Services join their spans by passing **trace context**: the trace ID, the calling span's ID, and flags. The W3C Trace Context standard writes it as one string:

```text
traceparent: 00-a46730bf519b1e19b825a3e50d055801-13b07d8942ee0fee-03
```

The fields are the version, the trace ID, the parent span ID, and the flags. Bit `01` means sampled; bit `02`, from Trace Context Level 2, means the trace ID is random.

Over HTTP, instrumentation handles this header. A broker breaks the chain three ways:

- **No request to ride on.** The consumer gets the message later, over another connection, so the header must be inside the message.
- **Time and fan-out.** A message can wait for hours, reach ten consumers, or arrive in a batch of 500. A span has one parent, so a batch cannot be a child of 500 producers.
- **Trust.** A message can come from a system you do not run, with trace context you did not create.

A site with a weak link adds three more: the link drops for hours, its bandwidth belongs to the site's own data, and span data may not be allowed to leave. [Platform Patterns](/docs/platform_patterns/#sites-that-keep-working-alone) covers designing sites that keep working alone.

This manual builds one site. A NATS broker carries orders between two services. A site Collector writes every span to a site Jaeger store, for debugging while the link is down, and sends only errors, slow work and a sample, scrubbed by an allowlist, to a central store. When the link fails, those traces wait on disk. The figure follows one trace through that site.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/tracing_edge-light.svg" alt="One trace at a site with an unreliable link. 1: the producer writes the traceparent into the message headers and publishes to the NATS broker. 2: the broker delivers the message, and the consumer reads the traceparent and continues the same trace. 3: both services send their spans over OTLP to the site Collector on port 4317. 4: the Collector writes every span, with all its attributes, to the site store, a Jaeger store on local disk. 5: a second pipeline sends spans to tail sampling, which keeps errors, slow spans and a capped sample. 6: the attribute allowlist removes every attribute key that is not approved, so payload stays at the site. 7: the scrubbed spans wait in a sending queue on disk. 8: the queue sends them over the link to the central store, and retries until the link returns. Full spans and payload never leave the site." width="760" height="566" loading="lazy" />
  <img class="fig-d" src="/diagrams/tracing_edge-dark.svg" alt="" aria-hidden="true" width="760" height="566" loading="lazy" />
  <figcaption>The site store keeps every span, so operators at the site can debug while the link is down. Only sampled spans with approved attributes cross the dashed link, and they wait in the disk queue until it returns.</figcaption>
</figure>

## Carry Trace Context in Message Headers

Every broker gets the same fix: the producer writes trace context into the message's metadata, and the consumer reads it. OpenTelemetry calls the metadata a **carrier**, and the code that writes (injects) and reads (extracts) it a **propagator**.

### Trace Context Fields by Broker Protocol

| Broker | Metadata Field | Notes |
| --- | --- | --- |
| [Kafka](/docs/kafka/) | Record headers | String key, byte value, order kept. Since Kafka 0.11.0. |
| [NATS](/docs/nats/) | Message headers | Case-sensitive keys. Count toward `max_payload`. `Nats-` prefix reserved. |
| [MQTT](/docs/mqtt/) 5 | User properties on PUBLISH | Broker must forward them unaltered and in order. |
| MQTT 3.1.1 | None | Put the fields in the payload, or use MQTT 5. |
| AMQP 1.0 | Application properties | Set by the publisher; brokers do not change them. |
| AMQP 0-9-1 | Message headers | Optional attributes set at publish. RabbitMQ uses this protocol. |
| [Zenoh](/docs/zenoh/) | Attachment | Opaque bytes; you choose the encoding. |

The W3C drafts for MQTT and AMQP are marked abandoned, and the semantic conventions prescribe no mechanism. Use the key `traceparent`, lowercase, as OpenTelemetry propagators write it.

Every hop must copy the metadata; an MQTT 3.1.1 bridge drops user properties. Stored messages keep their headers, so a replay of a Kafka topic or JetStream stream reads weeks-old trace context.

### Inject on Publish and Extract on Receive

The lab uses Python and NATS; the pattern is the same in every language. Save this as `app/telemetry.py`. It exports spans to the Collector named in `OTEL_EXPORTER_OTLP_ENDPOINT`:

```python
from opentelemetry import trace
from opentelemetry.exporter.otlp.proto.grpc.trace_exporter import OTLPSpanExporter
from opentelemetry.sdk.resources import Resource
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import BatchSpanProcessor


def setup(service_name):
    resource = Resource.create({"service.name": service_name, "site.id": "site-a"})
    provider = TracerProvider(resource=resource)
    provider.add_span_processor(BatchSpanProcessor(OTLPSpanExporter()))
    trace.set_tracer_provider(provider)
    return trace.get_tracer("orders-lab"), provider
```

`site.id` is a custom resource attribute naming the site. Save the producer as `app/producer.py`. It starts a `PRODUCER` span, injects into a dictionary and sends it as headers. Order 3 of every ten fails and order 7 runs slow, so the samplers have something to keep. `app.customer.email` stands for data that must stay at the site:

```python
# producer.py SUBJECT COUNT: publish orders with W3C trace context in NATS headers
import asyncio
import json
import os
import sys

import nats
from opentelemetry.propagate import inject
from opentelemetry.trace import SpanKind

from telemetry import setup

subject, count = sys.argv[1], int(sys.argv[2])
service = "partner-gateway" if subject.startswith("partner.") else "orders-producer"
tracer, provider = setup(service)


async def main():
    nc = await nats.connect(os.environ["NATS_URL"])
    for i in range(count):
        order = {"id": f"order-{i:04d}", "customer_email": "customer@example.org",
                 "fail": i % 10 == 3, "slow": i % 10 == 7}
        attributes = {
            "messaging.system.name": "nats",
            "messaging.operation.name": "publish",
            "messaging.operation.type": "send",
            "messaging.destination.name": subject,
            "messaging.message.id": order["id"],
            "app.customer.email": order["customer_email"],
        }
        with tracer.start_as_current_span(f"publish {subject}", kind=SpanKind.PRODUCER,
                                          attributes=attributes):
            headers = {}
            inject(headers)  # adds the traceparent key from the current span
            await nc.publish(subject, json.dumps(order).encode(), headers=headers)
            print(order["id"], headers["traceparent"])
    await nc.flush()
    await nc.close()


asyncio.run(main())
provider.shutdown()  # flush spans before exit
```

Save the consumer as `app/consumer.py`. It continues the trace for `orders.` subjects, which your own services publish, and starts a new trace for `partner.orders`, which stands for another organization. The subject split is a lab convention only: the lab broker has no authentication, so any client can publish to `orders.created`. [Restart Trace Context at a Trust Boundary](#restart-trace-context-at-a-trust-boundary) shows how to make it a real boundary:

```python
# consumer.py SECONDS: process orders; continue trusted traces, restart untrusted ones
import asyncio
import json
import os
import sys

import nats
from opentelemetry import context, trace
from opentelemetry.propagate import extract
from opentelemetry.trace import Link, SpanKind, Status, StatusCode

from telemetry import setup

tracer, provider = setup("orders-consumer")
TRUSTED_PREFIX = "orders."


async def handle(msg):
    carrier = msg.headers or {}
    remote = extract(carrier)
    creation = trace.get_current_span(remote).get_span_context()
    links = [Link(creation)] if creation.is_valid else []
    if msg.subject.startswith(TRUSTED_PREFIX):
        parent = remote              # same organization: continue the trace
    else:
        parent = context.Context()   # other organization: start a new trace, keep only a link
    attributes = {
        "messaging.system.name": "nats",
        "messaging.operation.name": "process",
        "messaging.operation.type": "process",
        "messaging.destination.name": msg.subject,
    }
    with tracer.start_as_current_span(f"process {msg.subject}", context=parent,
                                      kind=SpanKind.CONSUMER, links=links,
                                      attributes=attributes) as span:
        order = json.loads(msg.data)
        span.set_attribute("messaging.message.id", order["id"])
        span.set_attribute("app.order.payload", msg.data.decode())
        await asyncio.sleep(1.2 if order["slow"] else 0.01)
        if order["fail"]:
            span.set_attribute("error.type", "PaymentDeclined")
            span.set_status(Status(StatusCode.ERROR, "payment declined"))
        print("processed", order["id"], "trace", format(span.get_span_context().trace_id, "032x"))


async def main():
    nc = await nats.connect(os.environ["NATS_URL"])
    await nc.subscribe("orders.created", cb=handle)
    await nc.subscribe("partner.orders", cb=handle)
    await asyncio.sleep(float(sys.argv[1]))
    await nc.drain()


asyncio.run(main())
provider.shutdown()
```

Other brokers use the same two calls. With Kafka, pass the dictionary as record headers. With MQTT 5, put it in the user properties. With Zenoh, encode it into the attachment. This Zenoh 1.10.2 pair was run and produced one trace ID on both sides:

```python
carrier = {}
inject(carrier)
session.put("orders/created", payload, attachment=json.dumps(carrier))

# in the subscriber callback
carrier = json.loads(sample.attachment.to_string()) if sample.attachment else {}
ctx = extract(carrier)
```

### Trace Context Header Overhead on the Wire

On a slow link with small messages, the header is a real cost. In the lab's raw NATS protocol capture, the header block holding only `traceparent` was 82 bytes of a 174-byte message, 47 percent, because the payload was 92 bytes. `tracestate` can add up to 32 entries, and `baggage` grows with whatever services put in it. On constrained links, set `OTEL_PROPAGATORS=tracecontext` to drop the baggage propagator. That still sends `traceparent`, and `tracestate` too whenever the span carries one, so count those bytes in the link budget. If your policy requires removing `tracestate`, strip it explicitly at the boundary and test that it is gone.

## Model Producer and Consumer Spans

The OpenTelemetry messaging semantic conventions say which spans to create and how to connect them. They have **Development** status in v1.46.0, so names still change: v1.45.0 renamed `messaging.system` to `messaging.system.name` and `messaging.kafka.*` to `kafka.*`, and older instrumentation emits the old names.

### Span Names, Kinds and Attributes

| Operation Type | What It Covers | Span Kind |
| --- | --- | --- |
| `create` | One message is created, before a batch send | `PRODUCER` |
| `send` | Messages go to the broker | `PRODUCER` when its context goes into the message, otherwise `CLIENT` |
| `receive` | The application pulls messages | `CLIENT` |
| `process` | A handler acts on messages | `CONSUMER` |
| `settle` | The application acknowledges or rejects | `CLIENT` |

The span name is `{messaging.operation.name} {destination}`, such as `process orders.created`. Kafka uses `send T`, `poll T`, `process T` and `commit T`. Set `messaging.system.name` and `messaging.operation.name` (required), `messaging.operation.type` and `messaging.destination.name` (conditionally required), `messaging.batch.message_count` for batches, and `error.type` on failure. Keep `messaging.message.id`, one value per message, out of anything that counts distinct values.

### Choose a Parent or a Link

A span has at most one parent but any number of **span links**. A link points to a span in this or another trace without making it the parent. The conventions use links as the default between producer and consumer, because links work for every pattern. They allow the producer as parent only when a `process` span handles one message.

| Consumer Pattern | Parent | Links |
| --- | --- | --- |
| One message, one handler, same organization | Producer's context, for one waterfall | Producer's context |
| A batch of messages | None, or the receive span | One per message |
| Replay of stored messages | None | Producer's context |
| Handler inside another span, such as an HTTP request | That span | Producer's context |
| Message from another organization | None: start a new trace | Producer's context |

The lab consumer uses the first row. A replay uses the third, because a parent from last month puts today's work inside an old trace.

### Batch Consumers Use Links

A batch consumer handles several messages in one span, so it links to each. This is the core of the lab's `app/batch_consumer.py`, after it subscribes:

```python
batch = [await sub.next_msg(timeout=60) for _ in range(n)]
links = []
for msg in batch:
    creation = trace.get_current_span(extract(msg.headers or {})).get_span_context()
    if creation.is_valid:
        links.append(Link(creation))
with tracer.start_as_current_span(
        f"process {subject}", context=context.Context(), kind=SpanKind.CONSUMER,
        links=links, attributes={
            "messaging.system.name": "nats",
            "messaging.operation.name": "process",
            "messaging.operation.type": "process",
            "messaging.destination.name": subject,
            "messaging.batch.message_count": len(batch)}) as span:
    print("batch trace", format(span.get_span_context().trace_id, "032x"), "links", len(links))
```

In the lab it pulled three orders and printed:

```text
batch trace e3dfd4c6e1858e3d144318d74caecc24 links 3
```

The batch span starts its own trace with no parent, and its three links point to the three producer spans.

## Deploy a Site Tracing Stack

Now build the site that receives the spans: a Collector, a Jaeger store on local disk, and the broker. Compose fits a single site host and Helm fits a site that runs [Kubernetes](/docs/kubernetes/). The Collector project ships no plain-manifest bundle, so the manifest path renders the chart.

### With Docker Compose

A second Jaeger named `central` stands in for the store at the far end of the link, so stopping it cuts the link. Put `telemetry.py`, `producer.py` and `consumer.py` in an `app` directory with this `Dockerfile`:

```dockerfile
FROM python:3.14-slim
RUN pip install --no-cache-dir nats-py==2.17.0 opentelemetry-sdk==1.46.1 opentelemetry-exporter-otlp-proto-grpc==1.46.1
WORKDIR /app
COPY *.py /app/
USER 10001
ENTRYPOINT ["python3"]
```

Save the site store configuration as `site-store.yaml`. It runs Jaeger 2 with Badger, an embedded database on local disk, so traces survive a restart:

```yaml
# site-store.yaml: Jaeger 2 with Badger on local disk, for operators at the site
service:
  extensions: [jaeger_storage, jaeger_query, healthcheckv2]
  pipelines:
    traces:
      receivers: [otlp]
      exporters: [jaeger_storage_exporter]

extensions:
  healthcheckv2:
    use_v2: true
    http:
      endpoint: 0.0.0.0:13133
  jaeger_query:
    storage:
      traces: site_store
    http:
      endpoint: 0.0.0.0:16686
  jaeger_storage:
    backends:
      site_store:
        badger:
          directories:
            keys: /badger/keys
            values: /badger/values
          ephemeral: false
          ttl:
            spans: 168h  # keep seven days at the site

receivers:
  otlp:
    protocols:
      grpc:
        endpoint: 0.0.0.0:4317

exporters:
  jaeger_storage_exporter:
    trace_storage: site_store
```

Save the Collector configuration as `collector.yaml`. One receiver feeds two pipelines: `traces/site` sends every span to the site store, and `traces/egress` samples, scrubs and queues what crosses the link. Later sections explain each block:

```yaml
# collector.yaml: one Collector per site
extensions:
  health_check:
    endpoint: 0.0.0.0:13133
  file_storage/queue:
    directory: /var/lib/otelcol/queue
    fsync: true

receivers:
  otlp:
    protocols:
      grpc:
        endpoint: 0.0.0.0:4317
      http:
        endpoint: 0.0.0.0:4318

processors:
  memory_limiter:
    check_interval: 1s
    limit_mib: 400
    spike_limit_mib: 80

  # Decide per trace what is worth the link.
  tail_sampling:
    decision_wait: 10s
    num_traces: 20000
    policies:
      - name: keep-errors
        type: status_code
        status_code:
          status_codes: [ERROR]
      # Slow work inside one span. The latency policy measures the whole trace,
      # which for messaging includes time the message waited in the broker.
      - name: keep-slow-span
        type: ottl_condition
        ottl_condition:
          error_mode: ignore
          span:
            - span.end_time_unix_nano - span.start_time_unix_nano > 1000000000
      - name: baseline
        type: and
        and:
          and_sub_policy:
            - name: ten-percent
              type: probabilistic
              probabilistic:
                sampling_percentage: 10
            - name: byte-cap
              type: bytes_limiting
              bytes_limiting:
                bytes_per_second: 2048
                burst_capacity: 65536

  # Only these attribute keys leave the site. Everything else is removed.
  redaction/egress:
    allow_all_keys: false
    allowed_keys:
      - service.name
      - service.version
      - deployment.environment.name
      - site.id
      - messaging.system.name
      - messaging.operation.name
      - messaging.operation.type
      - messaging.destination.name
      - messaging.batch.message_count
      - error.type
    summary: info

exporters:
  otlp_grpc/site_store:
    endpoint: site-store:4317
    tls:
      insecure: true

  otlp_grpc/central:
    endpoint: central:4317
    tls:
      insecure: true            # lab only; use TLS and a token over a real link
    compression: zstd
    sending_queue:
      enabled: true
      storage: file_storage/queue
      sizer: items
      queue_size: 500000        # spans
      batch: {}
    retry_on_failure:
      enabled: true
      initial_interval: 5s
      max_interval: 60s
      max_elapsed_time: 0s      # retry temporary failures until the link returns

service:
  extensions: [health_check, file_storage/queue]
  pipelines:
    traces/site:
      receivers: [otlp]
      processors: [memory_limiter]
      exporters: [otlp_grpc/site_store]
    traces/egress:
      receivers: [otlp]
      processors: [memory_limiter, tail_sampling, redaction/egress]
      exporters: [otlp_grpc/central]
  telemetry:
    metrics:
      readers:
        - pull:
            exporter:
              prometheus:
                host: 0.0.0.0
                port: 8888
```

Save this as `compose.yaml`. The Collector and Jaeger images both run as user ID 10001, so a one-shot `volume-init` service hands that user the two named volumes first. Published ports bind to loopback only:

```yaml
# compose.yaml: a site with a broker, a site Collector and a site trace store,
# plus a central trace store that stands in for the far end of the link
name: tracelab

services:
  volume-init:
    image: busybox:1.37.0
    command: ["sh", "-c", "chown -R 10001:10001 /queue /badger"]
    volumes:
      - queue:/queue
      - badger:/badger

  nats:
    image: nats:2.15.3-alpine
    command: ["-m", "8222"]    # lab only: no authentication, any client can publish anywhere
    healthcheck:
      test: ["CMD", "wget", "-q", "--spider", "http://localhost:8222/healthz"]
      interval: 5s
      timeout: 3s
      retries: 10
    restart: unless-stopped

  site-store:
    image: cr.jaegertracing.io/jaegertracing/jaeger:2.23.0
    command: ["--config", "/etc/jaeger/site-store.yaml"]
    volumes:
      - ./site-store.yaml:/etc/jaeger/site-store.yaml:ro
      - badger:/badger
    ports:
      - "127.0.0.1:16702:16686"
    depends_on:
      volume-init:
        condition: service_completed_successfully
    restart: unless-stopped

  central:
    image: cr.jaegertracing.io/jaegertracing/jaeger:2.23.0
    ports:
      - "127.0.0.1:16701:16686"
    restart: unless-stopped

  collector:
    image: otel/opentelemetry-collector-contrib:0.167.0
    command: ["--config=/etc/otelcol-contrib/config.yaml"]
    volumes:
      - ./collector.yaml:/etc/otelcol-contrib/config.yaml:ro
      - queue:/var/lib/otelcol/queue
    ports:
      - "127.0.0.1:18888:8888"
    depends_on:
      volume-init:
        condition: service_completed_successfully
    restart: unless-stopped

  app:
    build: ./app
    profiles: ["tools"]
    environment:
      OTEL_EXPORTER_OTLP_ENDPOINT: http://collector:4317
      NATS_URL: nats://nats:4222

volumes:
  queue:
  badger:
```

Validate the Collector configuration. The `file_storage` directory must exist, so the check mounts a temporary one:

```console
$ docker run --rm --tmpfs /var/lib/otelcol/queue -v "$PWD/collector.yaml:/c.yaml:ro" otel/opentelemetry-collector-contrib:0.167.0 validate --config=/c.yaml
```

Start the stack:

```console
$ docker compose up -d
```

Confirm `nats` shows `healthy` and the others show `Up`. The Collector and Jaeger images have no shell, so they carry no Compose health check:

```console
$ docker compose ps
```

Confirm the Collector log shows `Initializing new persistent queue` for `otlp_grpc/central` and `Everything is ready`:

```console
$ docker compose logs collector
```

### On Kubernetes With Helm

The project publishes the official chart, [`open-telemetry/opentelemetry-collector` on Artifact Hub](https://artifacthub.io/packages/helm/opentelemetry-helm/opentelemetry-collector); [the OpenTelemetry manual](/docs/opentelemetry/#on-kubernetes-with-helm) adds its repository. Chart 0.184.3 defaults to Collector 0.166.0, so this file pins 0.167.0. StatefulSet mode gives the pod its own persistent volume for the queue. Save it as `values-site.yaml`:

```yaml
# values-site.yaml: one site Collector with a persistent queue
mode: statefulset            # stable pod name and its own volume

image:
  repository: otel/opentelemetry-collector-contrib
  tag: "0.167.0"

resources:
  requests:
    cpu: 200m
    memory: 512Mi
  limits:
    memory: 1Gi              # memory_limiter and GOMEMLIMIT derive from this

podSecurityContext:
  fsGroup: 10001             # lets user 10001 write the queue volume

statefulset:
  volumeClaimTemplates:
    - metadata:
        name: queue
      spec:
        accessModes: ["ReadWriteOnce"]
        resources:
          requests:
            storage: 10Gi

extraVolumeMounts:
  - name: queue
    mountPath: /var/lib/otelcol/queue

extraEnvs:
  - name: CENTRAL_TOKEN
    valueFrom:
      secretKeyRef:
        name: central-otlp
        key: token

config:
  extensions:
    file_storage/queue:
      directory: /var/lib/otelcol/queue
      fsync: true
  exporters:
    otlp_grpc/site_store:
      endpoint: jaeger-site.observability.svc.cluster.local:4317
      tls:
        insecure: true       # in-cluster hop; add TLS if policy requires it
    otlp_grpc/central:
      endpoint: traces.example.org:4317
      headers:
        Authorization: "Bearer ${env:CENTRAL_TOKEN}"
      compression: zstd
      sending_queue:
        storage: file_storage/queue
        sizer: items
        queue_size: 2000000
        batch: {}
      retry_on_failure:
        max_elapsed_time: 0s
  service:
    extensions: [health_check, file_storage/queue]
    pipelines:
      logs: null
      metrics: null
      traces: null
      traces/site:
        receivers: [otlp]
        processors: [memory_limiter]
        exporters: [otlp_grpc/site_store]
      traces/egress:
        receivers: [otlp]
        processors: [memory_limiter, tail_sampling, redaction/egress]
        exporters: [otlp_grpc/central]
```

Under `config`, add a `processors` key holding the `tail_sampling` and `redaction/egress` blocks from `collector.yaml`; set `summary: silent` there for production. The chart supplies `memory_limiter` and `health_check`. The `null` entries remove the chart's default pipelines, which send everything to the `debug` exporter. `jaeger-site` is a Jaeger release with Badger storage, which [the Jaeger manual](/docs/jaeger/#deploy-jaeger) installs.

Install the chart:

```console
$ helm upgrade --install site-collector open-telemetry/opentelemetry-collector --version 0.184.3 --namespace observability --create-namespace -f values-site.yaml
```

Confirm the pod is running and its volume claim is bound:

```console
$ kubectl -n observability get pods,pvc
```

### On Kubernetes With Manifests

Render the chart to static YAML. The output holds a ServiceAccount, a ConfigMap, a Service and a StatefulSet:

```console
$ helm template site-collector open-telemetry/opentelemetry-collector --version 0.184.3 --namespace observability -f values-site.yaml > site-collector.yaml
```

These steps are a lab starting point. For production, put TLS and a token on the link exporter as [the OpenTelemetry manual](/docs/opentelemetry/#add-an-exporter-without-losing-visibility) shows, keep the token in a store from [the Secrets manual](/docs/secrets/), and size the queue volume from [Budget Bandwidth and Overhead](#budget-bandwidth-and-overhead).

## Prove One Trace Crosses the Broker

The proof of propagation is a consumer span whose parent is the producer span, in the same trace. Start the consumer for 40 seconds:

```console
$ docker compose run -d --name tracelab-consumer app consumer.py 40
```

Publish ten orders. Each line prints the `traceparent` the producer injected. Trace IDs are random, so the IDs in your output differ from this example output:

```console
$ docker compose run --rm app producer.py orders.created 10
```

```text
order-0000 00-a46730bf519b1e19b825a3e50d055801-13b07d8942ee0fee-03
...
order-0009 00-5359ef36d5a12d1c75eb0843c81b6cfa-3eea0b1d0d05730c-03
```

Copy the trace ID from your `order-0000` line, the 32 hexadecimal characters after `00-`, into a shell variable:

```console
$ TRACE_ID=<trace-id-from-order-0000>
```

Read that trace from the site store through Jaeger's `/api/v3` HTTP API, which returns OTLP JSON. Kind `4` is `PRODUCER` and `5` is `CONSUMER`. The example output continues the example run above:

```console
$ curl -s http://127.0.0.1:16702/api/v3/traces/$TRACE_ID | jq -c '.result.resourceSpans[].scopeSpans[].spans[] | {name, kind, spanId, parentSpanId, links: [.links[]?.spanId]}'
```

```text
{"name":"publish orders.created","kind":4,"spanId":"13b07d8942ee0fee","parentSpanId":null,"links":[]}
{"name":"process orders.created","kind":5,"spanId":"227e391ab04612d0","parentSpanId":"13b07d8942ee0fee","links":["13b07d8942ee0fee"]}
```

The consumer span's parent is the producer span `13b07d8942ee0fee`, and it links to it too. One trace crossed the broker.

## Keep Errors and Slow Work With Tail Sampling at the Site

The site store keeps everything; the link carries only what is worth its cost. Tail sampling waits `decision_wait` (10 seconds in `collector.yaml`) and then decides from the spans it has received, so it can keep errors that a head sampler would have dropped; [the OpenTelemetry manual](/docs/opentelemetry/#sample-with-an-explicit-loss-budget) covers the processor. At a site, three rules matter.

**Policies combine with OR.** If any policy says sample, the trace is kept, so a `bytes_limiting` policy on its own adds traces; it does not cap the others. To cap only the baseline, put the limit inside an `and` policy with the probabilistic policy, as `collector.yaml` does. Errors stay uncapped, and the queue absorbs a burst of them.

**The `latency` policy measures the whole trace**, from the earliest span start to the latest span end. For messaging, that includes time spent waiting in the broker. In the lab, a `latency` policy at 1000 ms kept 14 of 20 traces: 2 errors, 2 slow orders, and 10 fast orders that waited behind a slow one. The `keep-slow-span` policy tests each span's own duration instead, and kept 5 or 6 traces per run of 20: the errors, the slow orders and the baseline.

**The decision sees only the spans that arrived in time.** The error policy keeps errors the Collector received before `decision_wait` ended. A consumer span that arrives later, because the message waited in the broker or the consumer was down, is late. While the Collector still holds the decision for its trace, a late span follows that decision and cannot change it: if the producer span alone did not qualify, the late error span is dropped from the link too. Once the decision has aged out of memory, late spans get a new decision of their own and, if kept, arrive centrally as an incomplete trace. Likewise, a producer at one site and a consumer at another produce two partial traces, each sampled on its own. Count late spans that followed an earlier decision from the Collector's own metrics:

```console
$ curl -s http://127.0.0.1:18888/metrics | grep otelcol_processor_tail_sampling_sampling_late_span_age
```

A steady rise means `decision_wait` is shorter than your broker delay. Raise it to cover normal delay, and expect errors behind a long delay to reach the central store incomplete or not at all. The site store keeps every span either way.

Read the per-policy counters to see why traces were kept:

```console
$ curl -s http://127.0.0.1:18888/metrics | grep otelcol_processor_tail_sampling_count_traces_sampled
```

```text
otelcol_processor_tail_sampling_count_traces_sampled{decision="sampled",policy="baseline",sampled="true"} 2
otelcol_processor_tail_sampling_count_traces_sampled{decision="sampled",policy="keep-errors",sampled="true"} 2
otelcol_processor_tail_sampling_count_traces_sampled{decision="sampled",policy="keep-slow-span",sampled="true"} 2
```

## Keep Payload at the Site With an Attribute Allowlist

Sampling decides which traces leave; the allowlist decides what is in them. An allowlist fails closed: an attribute a developer adds next month stays at the site until someone approves it.

With `allow_all_keys: false`, the `redaction` processor removes every attribute whose key is not in `allowed_keys`. In Contrib 0.167.0 it applies the list to resource, scope, span and span event attributes. So:

- Leave `service.name` off the list and central spans have no service.
- Span names, status messages and link attributes are not touched. Keep payload out of them.
- `summary: info` adds `redaction.*` count attributes; `debug` also lists removed key names, which can leak information. Use `info` while tuning and `silent` in production.

Compare one error trace in both stores. Order 3 of every ten fails, so set the variable to the trace ID printed on your `order-0003` line:

```console
$ TRACE_ID=<trace-id-from-order-0003>
```

Wait at least 10 seconds after the consumer processes it, so tail sampling has decided and the egress pipeline has exported the trace. At the site, every attribute is present:

```console
$ curl -s http://127.0.0.1:16702/api/v3/traces/$TRACE_ID | jq -c '.result.resourceSpans[].scopeSpans[].spans[] | {name, attrs: [.attributes[].key]}'
```

```text
{"name":"publish orders.created","attrs":["app.customer.email","messaging.destination.name","messaging.message.id","messaging.operation.name","messaging.operation.type","messaging.system.name"]}
{"name":"process orders.created","attrs":["app.order.payload","error.type","messaging.destination.name","messaging.message.id","messaging.operation.name","messaging.operation.type","messaging.system.name"]}
```

Run the same command against the central store on port 16701. The email, payload and message ID are gone:

```text
{"name":"publish orders.created","attrs":["messaging.destination.name","messaging.operation.name","messaging.operation.type","messaging.system.name","redaction.redacted.count"]}
{"name":"process orders.created","attrs":["error.type","messaging.destination.name","messaging.operation.name","messaging.operation.type","messaging.system.name","redaction.redacted.count"]}
```

Its resource attributes are only `service.name`, `site.id` and `redaction.redacted.count`. The processor is one control, not the only one: test the list with planted values such as `customer@example.org` after every instrumentation upgrade.

## Ride Out a Link Outage on Disk

When the link drops, the egress exporter's sending queue holds the data, in memory unless `storage` puts it in a file on disk. [The OpenTelemetry manual](/docs/opentelemetry/#keep-data-through-a-backend-outage) explains the settings; this section proves the behavior.

Cut the link by stopping the central store:

```console
$ docker compose stop central
```

Remove the earlier consumer container:

```console
$ docker rm tracelab-consumer
```

Start a new consumer for 25 seconds:

```console
$ docker compose run -d --name tracelab-consumer app consumer.py 25
```

Publish 20 orders:

```console
$ docker compose run --rm app producer.py orders.created 20
```

After the consumer finishes and `decision_wait` passes, the Collector log shows `Exporting failed. Will retry the request after interval.` with `rpc error: code = Unavailable`. Read the queue size, which counts spans because `sizer` is `items`:

```console
$ curl -s http://127.0.0.1:18888/metrics | grep 'otelcol_exporter_queue_size.*central'
```

```text
otelcol_exporter_queue_size{data_type="traces",exporter="otlp_grpc/central"} 12
```

Twelve spans are six kept traces. List the file that holds them:

```console
$ docker run --rm -v tracelab_queue:/q:ro busybox:1.37.0 ls -l /q
```

```text
-rw-------    1 10001    10001        65536 Dec 14 17:19 exporter_otlp_grpc_central_traces
```

Restart the Collector while the link is down. An in-memory queue would be empty afterward:

```console
$ docker compose restart collector
```

The same `curl` command still reads 12. Restore the link:

```console
$ docker compose start central
```

The queue reached 0 two seconds later. The central store had restarted empty, so its contents came from the queue:

```console
$ curl -s http://127.0.0.1:16701/api/v3/services
```

```text
{"services":["orders-producer","orders-consumer"]}
```

The site store kept answering: a trace sent while `central` was stopped was readable on port 16702 within seconds.

Two limits apply. The queue file grows during an outage and does not shrink after it drains unless you turn on the extension's `compaction` settings; set `max_size` to cap it and alert on `otelcol_exporter_enqueue_failed_spans`, which counts dropped spans. And `max_elapsed_time: 0s` retries only temporary failures: a rejected token is permanent, and that batch is dropped.

## Budget Bandwidth and Overhead

Traces compete with the site's own data, so work out the budget before you turn on export. The lab encoded 1,000 of its spans with the Python SDK's OTLP encoder:

| Span Content | Raw Bytes per Span | gzip | zstd |
| --- | --- | --- | --- |
| All attributes, with email and payload | 445 | 37 | 33 |
| After the allowlist | 244 | 31 | 28 |

Lab values repeat and compress far better than real traffic, so plan with the raw size. A worked budget, with inputs to replace:

1. 40 messages per second, 3 spans per trace: 120 spans per second.
2. Unsampled: 120 x 445 = 53,400 bytes per second, about 427 kbit/s, 4.6 GB per day. The allowlist alone cuts that to 120 x 244 = 29,280 bytes per second.
3. After tail sampling with 1 percent errors, 1 percent slow and 5 percent of the rest: 0.01 + 0.01 + 0.05 x 0.98 = 6.9 percent of traces. That is 8.3 spans per second x 244 = 2,020 bytes per second, about 16.2 kbit/s, 175 MB per day.
4. A 512 kbit/s link with 5 percent for tracing gives 3,200 bytes per second. Step 3 fits.

A 12-hour outage queues 2,020 x 43,200 = 87.3 MB. When the link returns, new traces keep arriving, so the backlog drains at only the spare budget: 3,200 - 2,020 = 1,180 bytes per second, which takes about 74,000 seconds, 20.5 hours. Allow tracing 25 percent of the link while it catches up and the spare rate is 13,980 bytes per second, a 1.7-hour drain. [The Capacity Math manual](/docs/capacity_math/#transfer-time) covers transfer-time arithmetic, and [the Networking manual](/docs/networking/) covers measuring the link.

Tail sampling holds 40 traces per second x 10 seconds of `decision_wait`, about 400 traces, far below `num_traces: 20000`.

## Restart Trace Context at a Trust Boundary

If your consumer continues a partner's trace context, a sender can merge unrelated work into one trace, force you to record everything with the sampled flag, and push `tracestate` and `baggage` into your services. The W3C Trace Context standard gives the answer: a service at the boundary of a secure network restarts the trace.

Restart and keep a link, as the lab consumer does for `partner.orders`. Run `docker rm tracelab-consumer`, start the consumer again as in [Prove One Trace Crosses the Broker](#prove-one-trace-crosses-the-broker), then publish one order as the partner:

```console
$ docker compose run --rm app producer.py partner.orders 1
```

```text
order-0000 00-d5da1690373dc97acf19ecac4ad428f5-24a6b2906ab6a8bc-03
```

Read the consumer's output after it exits:

```console
$ docker logs tracelab-consumer
```

```text
processed order-0000 trace 3a216fea97cf55ca3061803afdbd9bc4
```

The consumer recorded a new trace ID; yours differs from this example output. Copy the ID from your consumer's `processed` line into the variable:

```console
$ TRACE_ID=<trace-id-from-processed-line>
```

Read that trace:

```console
$ curl -s http://127.0.0.1:16702/api/v3/traces/$TRACE_ID | jq -c '.result.resourceSpans[].scopeSpans[].spans[] | {name, traceId, parentSpanId, links: [.links[]? | {traceId, spanId}]}'
```

```text
{"name":"process partner.orders","traceId":"3a216fea97cf55ca3061803afdbd9bc4","parentSpanId":null,"links":[{"traceId":"d5da1690373dc97acf19ecac4ad428f5","spanId":"24a6b2906ab6a8bc"}]}
```

Your trace starts at your boundary, and the link lets both sides match the message in a joint investigation.

A subject prefix decides trust only if the broker stops a partner from publishing to your subjects. In production, authenticate every publisher and give each one publish permission only on its own subjects, so partner credentials cannot reach `orders.>`. This NATS server configuration does that with two users; [the NATS manual](/docs/nats/) covers accounts and credentials, and the passwords belong in a store from [the Secrets manual](/docs/secrets/):

```text
authorization {
  users = [
    {user: orders, password: "<orders-password>", permissions: {publish: ["orders.>"], subscribe: ["_INBOX.>"]}}
    {user: partner, password: "<partner-password>", permissions: {publish: ["partner.orders"], subscribe: ["_INBOX.>"]}}
  ]
}
```

Before you treat a subject as trusted, prove the boundary holds. With the [NATS CLI](https://github.com/nats-io/natscli), publish to a trusted subject with the partner's credentials. Replace `nats.example.test` with your broker:

```console
$ nats --server nats://nats.example.test:4222 --user partner --password '<partner-password>' pub orders.created test
nats: error: nats: permissions violation: Permissions Violation for Publish to "orders.created"
```

A `Published` line instead of the violation means partner credentials can enter your trusted branch.

When you finish with the lab, remove it. This deletes the containers, the network and both volumes, with every stored trace and queued span:

```console
$ docker compose down -v
```

## Failure Modes and Fixes

### The Consumer Starts a New Trace for Every Message

**Cause:** the header never arrived or was not extracted: the producer injected outside its span, an MQTT 3.1.1 hop dropped it, the consumer reads `Traceparent` from case-sensitive NATS headers, or the propagators differ.

**Check:** print the incoming headers in the consumer. Missing means producer or hop; present means extraction.

**Fix:** inject inside the producer span, keep the key lowercase, run MQTT 5 end to end, and set the same `OTEL_PROPAGATORS` on both sides.

### Consumer Spans Attach to Traces From Weeks Ago

**Cause:** a replay of stored messages used their creation context as the parent.

**Check:** compare the consumer and producer span start times in the trace.

**Fix:** for replays, start a new trace with a link.

### Nearly Every Messaging Trace Is Kept as Slow

**Cause:** a `latency` policy counts broker wait time, so consumer lag makes every trace slow.

**Check:** read `otelcol_processor_tail_sampling_count_traces_sampled` by `policy`.

**Fix:** use the `ottl_condition` span-duration policy from `collector.yaml`, and alert on consumer lag from broker metrics.

### Central Traces Have No Service Name

**Cause:** `service.name` is not in `allowed_keys`, and the list covers resource attributes.

**Check:** run `jq '[.result.resourceSpans[].resource.attributes[].key] | unique'` on one central trace.

**Fix:** add `service.name`, `site.id` and any other resource attribute you need.

### Payload Still Reaches the Central Store

**Cause:** the data is in a span name, status message or link attribute, or `allow_all_keys` is `true`.

**Check:** search the central store for a planted value such as `customer@example.org`.

**Fix:** remove the data at the source and confirm `allow_all_keys: false`.

### Queued Traces Never Arrive After the Link Returns

**Cause:** a failure the exporter does not retry, such as a rejected token, so it drops data. Or a failure it keeps retrying, such as an untrusted certificate. Or the backlog drains slower than new data arrives.

**Check:** read the gRPC status and the retry or drop message in the Collector log, not only the error text. `Unauthenticated` is not retried, so that data is gone. `Unavailable` and `DeadlineExceeded` are retried, and a failed TLS handshake, such as `x509: certificate signed by unknown authority`, usually arrives as `Unavailable`: the data waits in the queue. A queue size that stays flat for an hour with no errors means the budget is too small.

**Fix:** correct the credential or the trusted certificates promptly, then confirm the queue size falls. Or raise the tracing share of the link while it catches up, or lower the baseline percentage.

### Rules or the Allowlist Stop Matching After an Upgrade

**Cause:** instrumentation moved to renamed semantic convention attributes, such as `messaging.system.name` in place of `messaging.system`, or a Collector component was renamed.

**Check:** compare attribute keys in one site-store trace before and after the upgrade, and run `otelcol-contrib validate`.

**Fix:** update `allowed_keys`, sampling rules and dashboards to the new names; `OTEL_SEMCONV_STABILITY_OPT_IN=messaging/dup` makes supporting instrumentation emit both. [The OpenTelemetry manual](/docs/opentelemetry/#upgrade-the-collector) lists Collector renames.

### The Site Store Is Empty After a Restart

**Cause:** Jaeger uses memory storage, or the Badger directories are not on a persistent volume.

**Check:** confirm `ephemeral: false` and that `/badger` is a named volume or persistent volume claim.

**Fix:** use `site-store.yaml` above. [The Jaeger manual](/docs/jaeger/#configure-storage) covers storage options.

## Choosing Where to Sample and Store

Build a site store plus sampled export when people at the site debug locally and a central team needs errors and trends. Use a site store only when no trace data may leave, and send metrics for the central view and its SLOs, which [the SRE manual](/docs/sre/) covers. Export everything only over a link with spare capacity that rarely fails. In every case, keep head sampling at 100 percent and sample at the site Collector.

## Quick Reference

| Task | Command or Setting |
| --- | --- |
| Start or remove the lab | `docker compose up -d`, `docker compose down -v` |
| Install the site Collector chart | `helm upgrade --install site-collector open-telemetry/opentelemetry-collector --version 0.184.3 --namespace observability --create-namespace -f values-site.yaml` |
| Read one trace | `curl -s http://127.0.0.1:16702/api/v3/traces/<trace-id>` |
| Queue size for the link | `curl -s http://127.0.0.1:18888/metrics \| grep 'otelcol_exporter_queue_size.*central'` |
| Why traces were kept | `curl -s http://127.0.0.1:18888/metrics \| grep otelcol_processor_tail_sampling_count_traces_sampled` |
| Propagate W3C trace context without baggage | `OTEL_PROPAGATORS=tracecontext` |
| Persistent queue, retry until the link returns | `sending_queue.storage: file_storage/queue`, `retry_on_failure.max_elapsed_time: 0s` |
| Attribute allowlist | `redaction` with `allow_all_keys: false` |

| Metric | Alert When |
| --- | --- |
| `otelcol_exporter_queue_size` versus `otelcol_exporter_queue_capacity` | Queue passes half of capacity |
| `otelcol_exporter_enqueue_failed_spans` | Any increase: spans dropped |
| `otelcol_processor_tail_sampling_count_traces_sampled` | One policy keeps far more than planned |

## Sources

- [W3C Trace Context](https://www.w3.org/TR/trace-context-1/): header formats, limits and restarting at a secure boundary.
- [W3C Trace Context Level 2](https://www.w3.org/TR/trace-context-2/): the random trace ID flag.
- [Trace Context: MQTT](https://github.com/w3c/trace-context-mqtt) and [Trace Context: AMQP](https://github.com/w3c/trace-context-amqp): the draft mappings and their abandoned status.
- [Messaging spans](https://github.com/open-telemetry/semantic-conventions/blob/v1.46.0/docs/messaging/messaging-spans.md) and [Kafka spans](https://github.com/open-telemetry/semantic-conventions/blob/v1.46.0/docs/messaging/kafka.md), semantic conventions v1.46.0: operation types, span kinds, names, links and attributes.
- [Semantic conventions v1.46.0 release](https://github.com/open-telemetry/semantic-conventions/releases/tag/v1.46.0): release date and the v1.45.0 renames.
- [OpenTelemetry Python tracecontext propagator, v1.46.1](https://github.com/open-telemetry/opentelemetry-python/blob/v1.46.1/opentelemetry-api/src/opentelemetry/trace/propagation/tracecontext.py): injects `tracestate` whenever the span carries one.
- [OpenTelemetry propagators API](https://opentelemetry.io/docs/specs/otel/context/api-propagators/) and [trace API](https://opentelemetry.io/docs/specs/otel/trace/api/): carriers, inject, extract and span links.
- [Kafka message format](https://kafka.apache.org/44/implementation/message-format/): record headers since 0.11.0.
- [NATS message headers](https://docs.nats.io/learn/core-nats/headers): case-sensitive keys, the `Nats-` prefix and `max_payload`.
- [NATS authorization](https://docs.nats.io/running-a-nats-service/configuration/securing_nats/authorization): per-user publish and subscribe subject permissions.
- [MQTT Version 5.0](https://docs.oasis-open.org/mqtt/mqtt/v5.0/os/mqtt-v5.0-os.html): the User Property of the PUBLISH packet, forwarded unaltered and in order.
- [RabbitMQ AMQP 0-9-1 concepts](https://www.rabbitmq.com/tutorials/amqp-concepts): message headers set at publish.
- [Zenoh `Sample` API](https://docs.rs/zenoh/latest/zenoh/sample/struct.Sample.html): the optional attachment.
- [Tail sampling processor, v0.167.0](https://github.com/open-telemetry/opentelemetry-collector-contrib/blob/v0.167.0/processor/tailsamplingprocessor/README.md): policies, defaults and late-arriving spans.
- [Redaction processor, v0.167.0](https://github.com/open-telemetry/opentelemetry-collector-contrib/blob/v0.167.0/processor/redactionprocessor/README.md): the allowlist and summary attributes.
- [File storage extension, v0.167.0](https://github.com/open-telemetry/opentelemetry-collector-contrib/blob/v0.167.0/extension/storage/filestorage/README.md): `fsync`, `max_size` and compaction.
- [OTLP exporter source, v0.167.0](https://github.com/open-telemetry/opentelemetry-collector/blob/v0.167.0/exporter/otlpexporter/otlp.go): which gRPC status codes are retried.
- [Exporter helper, v0.167.0](https://github.com/open-telemetry/opentelemetry-collector/blob/v0.167.0/exporter/exporterhelper/README.md): sending queue, sizer, batching and retry.
- [Collector releases, v0.167.0](https://github.com/open-telemetry/opentelemetry-collector-releases/releases/tag/v0.167.0): the pinned release.
- [`opentelemetry-collector` chart on Artifact Hub](https://artifacthub.io/packages/helm/opentelemetry-helm/opentelemetry-collector): chart 0.184.3 and StatefulSet mode.
- [Jaeger APIs](https://www.jaegertracing.io/docs/latest/apis/) and [Jaeger Badger configuration](https://github.com/jaegertracing/jaeger/blob/v2.23.0/cmd/jaeger/config-badger.yaml): the `/api/v3` API and Badger settings.

Further reading: Amrit Sarkar, [Distributed Tracing Infrastructure at Scale](https://www.manning.com/books/distributed-tracing-infrastructure-at-scale), Manning, MEAP 2026.
