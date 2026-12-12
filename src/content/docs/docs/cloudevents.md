---
title: "CloudEvents Field Manual"
description: "Write portable event envelopes with the CloudEvents specification: required and optional attributes, the HTTP binary and structured modes, the Kafka, NATS and MQTT protocol bindings, official SDKs, and schema and versioning advice."
sidebar:
  label: "CloudEvents"
  order: 75
---

Download the [CloudEvents PDF](/field-manuals/cloudevents.pdf) for offline use, the [EPUB](/field-manuals/epub/cloudevents.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#cloudevents-field-manual).

## About This Manual

This manual covers the CloudEvents specification itself: the required and optional context attributes every CloudEvent carries, the two content modes HTTP uses to carry one, the separate bindings that map the same event onto Kafka, NATS and MQTT, the officially maintained SDKs, and the project's own advice on schemas and versioning. It leaves out operating any one broker, which belongs to [the Kafka manual](/docs/kafka/), [the NATS manual](/docs/nats/) and [the MQTT manual](/docs/mqtt/), and the wider design patterns for an event-driven system (delivery guarantees, idempotent consumers, the outbox pattern), which [the Event-Driven Architecture manual](/docs/event_driven/) owns; read that manual first if the concepts of a producer, a consumer and a broker are new to you. CloudEvents is a specification, not a program, so there is no install step; you need `curl`, Docker, and (for the Kubernetes example) `kubectl` to follow its examples.

Every attribute, header name and binding rule in this manual was checked on **2026-12-12** against the tagged text of the **CloudEvents specification v1.0.2** (tag `ce@v1.0.2`, published 2022-02-06), the newest formally released version as of that check. The project's `main` branch tracks an in-progress `1.0.3-wip` draft, a patch-level revision, not a new minor or major version; no 1.1 or 2.0 draft exists, only an explicit wishlist of candidate ideas for a possible future v2 with no committed timeline, and draft-only behavior is marked explicitly wherever this manual relies on it. CloudEvents is a **graduated** specification project of the Cloud Native Computing Foundation (CNCF), reaching that status on 2024-01-25, per the CNCF project page; CNCF lists it among its graduated projects rather than in a separate category for specifications.

## What It Is

Every team that builds an event-driven system reinvents the same small decision: what does the envelope around "something happened" look like. One team calls the event's unique identifier `id`, another calls it `eventId`; one puts the timestamp in `time`, another in `occurred_at`. None of this is about the payload, the `data` describing what actually happened, only about the metadata around it, and when that metadata differs from service to service, no generic tool, router or logging pipeline can be written once and reused everywhere.

CloudEvents standardizes that envelope. A CloudEvent is a fixed set of **context attributes**, described below, plus an opaque `data` payload whose shape the specification does not constrain. [The Event-Driven Architecture manual](/docs/event_driven/#what-it-is) already introduces four of those attributes in passing; this manual is where they, and the rest of the specification, are defined in full.

A concrete example: an order service publishes an event with `type: com.example.order.placed`, `source: urn:example:orders`, and a unique `id`. Sent over HTTP, those three attributes become HTTP headers; sent over Kafka, the same three attributes become Kafka record headers with a different prefix; sent as a single JSON document, they sit beside `data` as ordinary fields. A generic event router that only understands the CloudEvents attributes, and never looks at the `data` payload's own shape, can filter, log or forward any of them the same way, regardless of which transport carried it or what the order service's payload looks like inside.

CloudEvents sits beside a transport, not instead of one; it says nothing about delivery guarantees, ordering or how a broker stores anything, which is why it fits equally well over HTTP, Kafka, NATS or MQTT, each with their own answers to those questions. What it buys a platform is a single envelope shape that every producer, consumer, router and logging pipeline can agree on, independent of which transport a given event happened to travel over.

Here is the same `order.placed` event as a single JSON document, attribute by attribute: the four required attributes first, then two of the optional ones, then the opaque `data` payload the specification does not look inside.

```json
{
  "specversion": "1.0",
  "id": "a3b1f6e2-0001",
  "source": "urn:example:orders",
  "type": "com.example.order.placed",
  "time": "2026-12-12T09:30:00Z",
  "datacontenttype": "application/json",
  "data": {
    "orderId": "example-001",
    "total": 42.50
  }
}
```

Nothing about `orderId` or `total` is part of the specification; CloudEvents only standardizes the six fields above `data`. A consumer that understands CloudEvents can read `type`, `time` and `id` without knowing anything about orders, and a consumer that understands orders reads `data` the same way it always would.

## Required and Optional Attributes

Four **context attributes** are required on every CloudEvent, defined in the core specification:

| Attribute | Meaning |
| --- | --- |
| `id` | A non-empty string identifying this specific event. It must be unique within the scope of the producer that set it; a producer may reuse an `id` only when resending the identical event after a transport-level error, not for a genuinely new occurrence. |
| `source` | A non-empty URI-reference identifying the context that produced the event, for example the service or device. An absolute URI is recommended but not required. Combined with `id`, the producer must make the pair unique for each distinct event; two events sharing a `source` and `id` pair may be treated by a consumer as duplicates of one another. |
| `specversion` | The CloudEvents specification version the producer used, written as the literal string `1.0` for every version in the 1.0.x line, including this manual's 1.0.2; the attribute tracks the major and minor version, not the patch. |
| `type` | A non-empty string describing what happened, in a vocabulary the producer defines. The specification recommends, but does not require, prefixing it with a reverse-DNS name, the way `com.example.order.placed` reads above. |

Four more attributes are optional, defined when they apply:

| Attribute | Meaning |
| --- | --- |
| `datacontenttype` | The media type of `data`, following RFC 2046. When absent and the event is carried in JSON, a consumer may assume `application/json`. |
| `dataschema` | A URI identifying the schema `data` conforms to, when present. |
| `subject` | A non-empty string naming the subject of the event within the context `source` already identifies, when present. |
| `time` | An RFC 3339 timestamp, when present. |

Beyond these eight, a producer may add its own **extension attributes**: any additional named attribute that follows the same naming rules and type system as the standard ones, with no meaning defined by the core specification itself. The non-normative primer that accompanies the spec recommends keeping extensions minimal, for a concrete reason: in the HTTP binary mode covered next, every extension becomes its own HTTP header, and most HTTP servers reject a request whose combined header size exceeds a limit as low as 8 KiB. A handful of documented community extensions (for example `partitioning`, `sequence` and `distributedtracing`) live as individual files in the specification repository rather than in one combined document, and the primer describes the extension mechanism as also serving to vet a new attribute before it is ever considered for promotion into the core specification.

## The HTTP Binary and Structured Modes

HTTP carries a CloudEvent in one of two **content modes**, and which one a message uses changes where its attributes live.

In **binary mode**, `data` is the HTTP body exactly as it is, `datacontenttype` becomes the ordinary HTTP `Content-Type` header, and every other context attribute, core or extension, becomes its own header named `ce-<attribute>`: `ce-id`, `ce-source`, `ce-specversion`, `ce-type`, and so on. In **structured mode**, the whole event, every attribute and `data` together, is encoded by one event format (JSON is the common case) into a single body, and `Content-Type` names that format's own media type, `application/cloudevents+json` for the JSON case, rather than the payload's type. A receiver tells the two apart by one rule: if `Content-Type` is prefixed `application/cloudevents`, the message is structured; otherwise, it is binary.

Neither mode is better than the other in every case; they trade off differently. Binary mode leaves `data` untouched, so a producer that already has a JSON, Protobuf or raw byte payload sends it as-is with no second encoding pass, and a proxy that only needs to route on `type` or `source` can read those from headers without parsing the body at all. Structured mode packs the whole event into one opaque blob, which is simpler to log, store, queue or forward verbatim through a system that treats it as one unit, and it avoids the HTTP header size limit that the extension-attribute caution above warns about, since none of it rides in headers. A system carrying many extension attributes, or payloads too large to sit comfortably in headers' shadow, leans toward structured mode for that reason alone.

## Deploy CloudEvents

CloudEvents is a specification for an event's envelope, not a server, controller or daemon, so there is nothing a chart or an operator manages on its own, and Helm does not apply for the same reason it does not apply to a file format. What you deploy instead is a producer and a consumer that agree to speak it. This section builds a small consumer that logs every CloudEvents attribute it receives, run first with Docker Compose for a quick local check and then with Kubernetes manifests for a cluster, with `curl` acting as the producer in both content modes against whichever one you bring up.

Save this as `receiver.py`. It is deliberately minimal: a standard-library HTTP server with no CloudEvents SDK, so you can see exactly which headers and body arrive, with no library translating them for you first.

```python
import http.server
import json

class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200)
        self.end_headers()

    def do_POST(self):
        length = int(self.headers.get("Content-Length", 0))
        body = self.rfile.read(length)
        attrs = {
            k: v for k, v in self.headers.items()
            if k.lower().startswith("ce-") or k.lower() == "content-type"
        }
        print(json.dumps({"headers": attrs, "body": body.decode(errors="replace")}), flush=True)
        self.send_response(204)
        self.end_headers()

http.server.HTTPServer(("0.0.0.0", 8080), Handler).serve_forever()
```

### With Docker Compose

Save this beside `receiver.py` as `compose.yaml`. It mounts the script read-only into the official `python:3.13-slim` image rather than building a custom one, and its healthcheck uses `python3` itself, since the slim image has no `curl` or `wget` installed:

```yaml
services:
  receiver:
    image: python:3.13-slim
    restart: unless-stopped
    ports:
      - "127.0.0.1:8080:8080"
    volumes:
      - ./receiver.py:/receiver.py:ro
    command: ["python3", "/receiver.py"]
    healthcheck:
      test: ["CMD", "python3", "-c", "import urllib.request; urllib.request.urlopen('http://localhost:8080/', timeout=2)"]
      interval: 10s
      timeout: 3s
      retries: 3
```

Start it in the background:

```console
$ docker compose up -d
```

Confirm it reports healthy, not only running:

```console
$ docker compose ps
```

Act as the producer and send a binary-mode CloudEvent, the context attributes as `ce-` headers and `data` as the plain body:

```console
$ curl -s -o /dev/null -w "%{http_code}\n" -X POST http://127.0.0.1:8080/ -H "ce-specversion: 1.0" -H "ce-id: 00001" -H "ce-source: urn:example:producer" -H "ce-type: com.example.order.placed" -H "Content-Type: application/json" -d '{"orderId":"example-001"}'
```

This returns `204`. Send a structured-mode CloudEvent next, everything in one JSON body with the CloudEvents media type:

```console
$ curl -s -o /dev/null -w "%{http_code}\n" -X POST http://127.0.0.1:8080/ -H "Content-Type: application/cloudevents+json" -d '{"specversion":"1.0","id":"00002","source":"urn:example:producer","type":"com.example.order.placed","datacontenttype":"application/json","data":{"orderId":"example-002"}}'
```

Read what the consumer actually received for both:

```console
$ docker compose logs receiver --no-color
```

```text
receiver-1  | {"headers": {"ce-specversion": "1.0", "ce-id": "00001", "ce-source": "urn:example:producer", "ce-type": "com.example.order.placed", "Content-Type": "application/json"}, "body": "{\"orderId\":\"example-001\"}"}
receiver-1  | {"headers": {"Content-Type": "application/cloudevents+json"}, "body": "{\"specversion\":\"1.0\",\"id\":\"00002\",\"source\":\"urn:example:producer\",\"type\":\"com.example.order.placed\",\"datacontenttype\":\"application/json\",\"data\":{\"orderId\":\"example-002\"}}"}
```

The first line shows the binary-mode attributes arriving as separate `ce-` headers with `data` as the plain body; the second shows the structured-mode event arriving as one JSON body under the `application/cloudevents+json` content type, with no `ce-` headers at all, because every attribute travelled inside the body instead. That difference is the whole content-mode rule made visible.

Stop and remove the stack:

```console
$ docker compose down
```

### On Kubernetes With Manifests

The same script runs as a Deployment, with the script itself in a ConfigMap instead of a bind mount. Save this as `receiver.yaml`:

```yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: cloudevents-receiver
data:
  receiver.py: |
    import http.server
    import json

    class Handler(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            self.send_response(200)
            self.end_headers()

        def do_POST(self):
            length = int(self.headers.get("Content-Length", 0))
            body = self.rfile.read(length)
            attrs = {
                k: v for k, v in self.headers.items()
                if k.lower().startswith("ce-") or k.lower() == "content-type"
            }
            print(json.dumps({"headers": attrs, "body": body.decode(errors="replace")}), flush=True)
            self.send_response(204)
            self.end_headers()

    http.server.HTTPServer(("0.0.0.0", 8080), Handler).serve_forever()
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: cloudevents-receiver
spec:
  replicas: 1
  selector:
    matchLabels:
      app: cloudevents-receiver
  template:
    metadata:
      labels:
        app: cloudevents-receiver
    spec:
      containers:
        - name: receiver
          image: python:3.13-slim
          command: ["python3", "/app/receiver.py"]
          ports:
            - containerPort: 8080
          volumeMounts:
            - name: receiver-script
              mountPath: /app
          readinessProbe:
            httpGet:
              path: /
              port: 8080
            periodSeconds: 5
          livenessProbe:
            httpGet:
              path: /
              port: 8080
            periodSeconds: 10
          securityContext:
            runAsNonRoot: true
            runAsUser: 1000
            allowPrivilegeEscalation: false
          resources:
            requests:
              cpu: 50m
              memory: 64Mi
            limits:
              memory: 128Mi
      volumes:
        - name: receiver-script
          configMap:
            name: cloudevents-receiver
---
apiVersion: v1
kind: Service
metadata:
  name: cloudevents-receiver
spec:
  selector:
    app: cloudevents-receiver
  ports:
    - port: 8080
      targetPort: 8080
```

Apply it:

```console
$ kubectl apply -f receiver.yaml
```

Wait for the pod to be ready:

```console
$ kubectl wait --for=condition=Ready pod -l app=cloudevents-receiver --timeout=60s
```

Forward the Service to your workstation:

```console
$ kubectl port-forward svc/cloudevents-receiver 8080:8080
```

In a second terminal, send the same binary-mode and structured-mode requests shown above against `http://127.0.0.1:8080/`, then read what arrived from the pod's log:

```console
$ kubectl logs -l app=cloudevents-receiver
```

Before using either path for anything but a lab, put a real producer and consumer behind TLS with [the TLS and Certificates manual](/docs/tls_certificates/), and move any credentials the producer needs out of a plain manifest with [the Secrets manual](/docs/secrets/).

## The Kafka Protocol Binding

Kafka's binding uses a different header prefix than HTTP, which catches people porting code between the two: in Kafka's binary mode, context attributes become Kafka record headers named `ce_<attribute>` with an **underscore**, `ce_id`, `ce_source`, `ce_specversion`, not the hyphenated `ce-` HTTP uses, and `datacontenttype` maps to a plain `content-type` header with no prefix at all. `data` is not a header; it is the Kafka record's value. In structured mode, the whole event is serialized by the chosen event format into the record value, the same way HTTP's structured mode uses the response body, and the `content-type` header, if present, names that format. The record's own key is not part of the CloudEvent at all; a producer may run an optional key-mapper function, often keyed on the `partitioning` extension attribute, to decide the Kafka key, but that function must read the event, not change it. One consequence worth knowing before you rely on Kafka's compaction: a CloudEvent with no `data` still produces a non-empty record value, because the event's metadata occupies it, so it does not behave as a Kafka tombstone record. [The Kafka manual](/docs/kafka/) covers running the broker this binding sends records to, including partition and key design in general.

## The NATS Protocol Binding

The NATS binding is the one binding in this manual where the released specification and the project's own in-progress draft genuinely disagree, and conflating them is an easy way to design something that only works against an unreleased NATS binding. In the **released v1.0.2 specification**, the one this manual is written against, CloudEvents over NATS supports **structured mode only, unconditionally**: the NATS message payload must be the JSON event format, with no binary mode at all. The unreleased `main`/1.0.3-wip draft adds a binary mode, but only for NATS 2.2 and later, because that is the version that introduced NATS message headers; against an older NATS server, even the draft falls back to structured mode only. Treat binary mode over NATS as draft behavior, not something you can rely on against the current released specification, and build against structured mode for NATS until a formal release says otherwise. [The NATS manual](/docs/nats/) covers running the server this binding carries events over.

## The MQTT Protocol Binding

MQTT's binding splits along the same line MQTT itself does: whether the broker and client speak MQTT 3.1.1 or MQTT 5. **MQTT 3.1.1** has no mechanism for carrying custom metadata alongside a message, so the binding supports structured mode only there, the message payload always the JSON event format, the same constraint NATS has in its released form. **MQTT 5** added **User Properties**, arbitrary name-value pairs on a message, and the binding uses them for binary mode: `data` is the PUBLISH payload as-is, `datacontenttype` maps to MQTT 5's own `Content Type` property, and every other context attribute, core or extension, becomes a User Property with its name unchanged. A broker or client pinned to MQTT 3.1.1, which [the MQTT manual](/docs/mqtt/) notes is still common on distribution packages and older devices, cannot use CloudEvents binary mode at all; confirm which protocol version is actually in use before choosing a mode to design against.

## Use an SDK Instead of Hand-Building Events

The producer and consumer earlier in this manual build and read events by hand so the exact wire format is visible, but a real producer should build events with a maintained SDK instead, which enforces the required-attribute rules and content-mode encoding for you. The `cloudevents` GitHub organization maintains official SDKs for Go, Java, JavaScript and TypeScript, Python, C# (as `sdk-csharp`), Ruby, PowerShell, Rust, PHP and Kotlin, plus the specification repository itself; every one of those was active as of the check date. Each SDK follows the same shape: a typed event object with the required and optional attributes as fields, an encoder for each content mode, and transport bindings that build the actual HTTP, Kafka or other client call from an event you handed it, so switching a producer from binary to structured mode, or from HTTP to Kafka, is usually a matter of swapping which encoder or binding you call, not rewriting how the event itself is built. The one archived repository in the organization is `conformance`, a test-conformance project, not a language SDK, so its archival does not signal anything about the language SDKs themselves.

## Schema and Versioning Advice

The specification deliberately leaves versioning undefined: it "does not mandate any particular pattern to be used, or even the use or consideration of versioning at all," leaving the decision to each system. The project's own non-normative primer gives working advice rather than a rule. When a change to `data` stays backward compatible, keep the same `type` value; when it does not, change `type` and consider having the producer emit both the old and new type for a transition period so existing consumers are not broken outright. A common convention some teams use, though the specification does not mandate it, is to fold a version number into `type` itself, for example moving from `com.example.order.placed` to `com.example.order.placed.v2` on an incompatible change, so a consumer can filter on the exact type it understands rather than inspecting `data` to tell versions apart.

Treat `dataschema` as informational, mainly useful during development and for tooling, not as a contract a consumer can rely on at runtime the way it might rely on `type`; update it alongside an incompatible `type` change, or keep its URI stable and update the schema the URI serves instead, which is simpler for producers but harder for a consumer that cached the old content. Favor extension attributes, not a bigger `data` payload, for metadata that routing or processing needs to see without parsing the payload, keeping the 8 KiB header-size caution from [Required and Optional Attributes](#required-and-optional-attributes) in mind for anything carried over HTTP binary mode.

## When It Breaks

### A Consumer Reads the Wrong Fields for a Message

Symptom: a consumer expects `ce-` headers but finds the attributes missing, or expects a JSON body but gets an empty one. Cause: the message arrived in the other content mode than the consumer assumed. Check the `Content-Type` the message actually carried; a prefix of `application/cloudevents` means structured mode, anything else means binary mode. Fix the consumer to check that header before deciding where to look, rather than assuming one mode.

### A Required Attribute Is Missing or Empty

Symptom: an SDK or a strict consumer rejects an event outright. Cause: `id`, `source`, `specversion` or `type` is missing, or present but an empty string, which the specification treats the same as missing. Print the raw attributes the producer sent, in whichever content mode it used, and compare them against the four required attributes in [Required and Optional Attributes](#required-and-optional-attributes); fix the producer, since a strict consumer rejecting an invalid event is working as intended.

### Two Events Share an id and source but Are Not Duplicates

Symptom: a consumer silently drops what the producer intended as two distinct events, treating them as a repeat. Cause: the producer reused an `id` for a genuinely new event instead of only for resending an identical one after a transport error, breaking the uniqueness guarantee the specification places on the `source` plus `id` pair. Fix the producer to generate a fresh `id` for every new occurrence; a consumer that treats a repeated pair as a duplicate is following the specification correctly.

### A Kafka Consumer Never Sees the ce- Headers It Expects

Symptom: code ported from an HTTP consumer finds no `ce-id` or `ce-source` header on a Kafka record. Cause: the Kafka binding uses an underscore prefix, `ce_id`, not the hyphenated `ce-id` HTTP uses, and `datacontenttype` has no prefix at all on Kafka. Read the record's actual header names before assuming the binding is broken; the fix is almost always correcting the prefix the consumer code looks for.

### A Binary-Mode CloudEvent Over MQTT Never Arrives With Its Attributes

Symptom: context attributes are missing on an MQTT message that was built assuming binary mode. Cause: the broker or client is on MQTT 3.1.1, which has no User Properties and therefore no binary mode in this binding at all; only MQTT 5 supports it. Confirm the protocol version in use, as [the MQTT manual](/docs/mqtt/) covers, and send structured mode unconditionally if any client might still be on 3.1.1.

### An HTTP Request Is Rejected Before the Receiver Even Logs It

Symptom: a producer's request to an HTTP receiver fails at the connection or framing level, never reaching the application code that would log the event's attributes. Cause: binary mode put too many extension attributes into headers, and the combined header size crossed a limit the HTTP server enforces before your code runs, sometimes as low as 8 KiB. Count how many extension attributes the event carries and how large each one's value is; move metadata that is not needed for routing into `data` instead, or switch that producer to structured mode, which carries every attribute inside the body instead of headers.

## Quick Reference

| Attribute | Required | Meaning |
| --- | --- | --- |
| `id` | Yes | Unique within the producer's scope, paired with `source` |
| `source` | Yes | URI-reference identifying the producing context |
| `specversion` | Yes | Literal `1.0` for this entire 1.0.x line |
| `type` | Yes | Producer-defined occurrence type |
| `datacontenttype` | No | Media type of `data` |
| `dataschema` | No | URI identifying a schema for `data` |
| `subject` | No | Subject of the event within `source` |
| `time` | No | RFC 3339 timestamp |

| Transport | Binary Mode | Structured Mode |
| --- | --- | --- |
| HTTP | `ce-<attr>` headers, `data` as body | One body, `Content-Type: application/cloudevents+json` |
| Kafka | `ce_<attr>` headers (underscore), `content-type` with no prefix | One record value, `content-type` names the format |
| NATS (released v1.0.2) | Not supported | Always; payload is the JSON event format |
| NATS (unreleased 1.0.3-wip) | NATS 2.2 and later only | Earlier than NATS 2.2 |
| MQTT 3.1.1 | Not supported | Always; payload is the JSON event format |
| MQTT 5 | Via User Properties | Supported |

## Sources

- [CloudEvents core specification, v1.0.2](https://github.com/cloudevents/spec/blob/v1.0.2/cloudevents/spec.md): the required and optional attributes and the extension mechanism.
- [CloudEvents HTTP protocol binding, v1.0.2](https://github.com/cloudevents/spec/blob/v1.0.2/cloudevents/bindings/http-protocol-binding.md): the `ce-` header prefix and content-mode detection.
- [CloudEvents Kafka protocol binding, v1.0.2](https://github.com/cloudevents/spec/blob/v1.0.2/cloudevents/bindings/kafka-protocol-binding.md): the `ce_` header prefix and record value mapping.
- [CloudEvents NATS protocol binding, v1.0.2](https://github.com/cloudevents/spec/blob/v1.0.2/cloudevents/bindings/nats-protocol-binding.md) and the [unreleased main-branch draft](https://github.com/cloudevents/spec/blob/main/cloudevents/bindings/nats-protocol-binding.md): the released structured-only rule and the draft's NATS 2.2 binary mode addition.
- [CloudEvents MQTT protocol binding, v1.0.2](https://github.com/cloudevents/spec/blob/v1.0.2/cloudevents/bindings/mqtt-protocol-binding.md): the MQTT 3.1.1 and MQTT 5 User Properties split.
- [CloudEvents primer](https://github.com/cloudevents/spec/blob/main/cloudevents/primer.md): extension-size guidance, versioning advice, and `dataschema` usage.
- [CloudEvents SDKs](https://github.com/cloudevents): the maintained SDK repositories for each language.
- [CNCF project page for CloudEvents](https://www.cncf.io/projects/cloudevents/): the 2024-01-25 graduation date.
