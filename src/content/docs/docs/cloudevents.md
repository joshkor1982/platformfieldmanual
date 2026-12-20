---
title: "CloudEvents Field Manual"
description: "Write portable event envelopes with the CloudEvents specification: required and optional attributes, the HTTP binary and structured modes, the Kafka, NATS and MQTT protocol bindings, official SDKs, and schema and versioning advice."
sidebar:
  label: "CloudEvents"
  order: 97
---

Download the [CloudEvents PDF](/field-manuals/cloudevents.pdf) for offline use, the [EPUB](/field-manuals/epub/cloudevents.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#cloudevents-field-manual).

## About This Manual

This manual explains the CloudEvents attributes, how HTTP, Kafka, NATS and MQTT carry them, the official SDKs, and how to change an event without breaking its consumers. It does not cover running a broker, delivery guarantees or the outbox pattern. It assumes you know producers, consumers and brokers; start with [the Event-Driven Architecture manual](/docs/event_driven/) if those are new. CloudEvents is a document, not a program, so there is nothing to install. The wire-format lab uses `curl` and Docker, with an optional Kubernetes deployment using `kubectl`.

This manual was checked on **2026-12-12** against **CloudEvents specification v1.0.2** (Git tag `ce@v1.0.2`, published 2022-02-06), the newest release on that date. The project's `main` branch holds a `1.0.3-wip` draft, a patch-level revision. No 1.1 or 2.0 draft exists; the repository keeps only a list of ideas for a possible version 2, with no date. Where this manual describes draft-only behavior, it says so. CloudEvents is a graduated project of the Cloud Native Computing Foundation (CNCF), since 2024-01-25.

## Purpose and Scope

Every event-driven system needs an **envelope**: the metadata around "something happened", separate from the details of what happened. Without a standard, each team picks its own field names. One service calls the unique identifier `id`, another calls it `eventId`. One puts the timestamp in `time`, another in `occurred_at`. A router, logging pipeline or audit tool then has to learn every service's format, and nobody can write such a tool once and reuse it.

CloudEvents is a specification that defines one standard envelope. A **CloudEvent** is a small set of named **context attributes** plus a `data` payload. The specification defines the attributes and does not look inside `data`. [The Event-Driven Architecture manual](/docs/event_driven/#event-contracts) introduces the four required attributes; this manual defines all of them.

Here is one order event as a single JSON document. The first four attributes are required, the next two are optional, and `data` is the payload:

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

The fields `orderId` and `total` are not part of the specification. A tool that understands CloudEvents reads `type`, `time` and `id` without knowing anything about orders. A service that understands orders reads `data` the same way it always did.

CloudEvents is not a transport. It says nothing about delivery guarantees, ordering or storage; the transport decides those. Instead, the specification has a **protocol binding** for each transport: a document that says where each attribute goes in that transport's message. Over HTTP the attributes can become headers, over Kafka they can become record headers with a different prefix, and in every transport they can travel inside one JSON body as shown above. The attributes keep the same names and meanings in every case.

## Required and Optional Attributes

Every CloudEvent carries the attributes in this section, and every binding later in this manual carries these same attributes. Four are required:

| Attribute | Meaning |
| --- | --- |
| `id` | A non-empty string that identifies this event. It must be unique within the scope of the producer. A producer may reuse an `id` only when it resends the same event, for example after a network error. |
| `source` | A non-empty URI-reference that identifies the context where the event happened, such as a service or device. A URI-reference is either an absolute URI, such as `urn:example:orders`, or a relative one, such as `/orders`. An absolute URI is recommended but not required. The producer must make the pair of `source` and `id` unique for each distinct event, and a consumer may treat two events with the same pair as duplicates. |
| `specversion` | The specification version the event uses. For every 1.0.x release, including 1.0.2, the value is the string `1.0`. |
| `type` | A non-empty string that says what happened, in a vocabulary the producer defines. The specification recommends a reverse-DNS prefix, which is your domain name written backward: `example.com` gives `com.example.order.placed`. |

Because the pair of `source` and `id` is unique, it works as an idempotency key: a consumer stores the pairs it has processed and skips a repeat. [The Event-Driven Architecture manual](/docs/event_driven/#idempotent-consumers) shows how to build that consumer.

Four attributes are optional. Set each one when it applies:

| Attribute | Meaning |
| --- | --- |
| `datacontenttype` | The media type of `data`, as defined by RFC 2046. A media type is the format label that HTTP also uses in `Content-Type`, for example `application/json`. In the JSON event format, an event without this attribute is treated as `application/json`. |
| `dataschema` | A URI that identifies the schema `data` follows. |
| `subject` | A non-empty string that names the subject of the event inside the context `source` identifies. For example, `source` names a storage bucket and `subject` names the file that was created in it. |
| `time` | When the occurrence happened, as an RFC 3339 timestamp such as `2026-12-12T09:30:00Z`. |

A producer can also add **extension attributes**: extra attributes that the core specification does not define. Every attribute name, standard or extension, must use only lowercase ASCII letters `a` to `z` and digits `0` to `9`, and should be no longer than 20 characters. So `tenantid` is valid, and `tenantId` or `tenant_id` is not. The rule exists because some transports treat names as case-sensitive and others do not.

The specification repository documents several extensions, each in its own file. Three examples:

- The **partitioning** extension adds `partitionkey`, a value a broker can use to keep related events together.
- The **sequence** extension adds `sequence`, an ordering value within one `source`.
- The **distributed tracing** extension adds `traceparent` and `tracestate`, which carry a trace context.

Keep extensions few and small. In HTTP binary mode, described next, every attribute becomes its own HTTP header. The CloudEvents primer, the non-normative guide that accompanies the specification, warns that most HTTP servers reject requests with too much header data, with limits as low as 8 KiB. The primer also describes extensions as a way to test a new attribute: if an extension becomes widely used, the specification authors might move it into the core specification.

## The HTTP Binary, Structured and Batched Modes

HTTP is the most common transport for CloudEvents, and its binding defines three **content modes**. The content mode decides where the attributes travel: in headers or in the body. A consumer that looks in the wrong place finds nothing, so this section matters for every HTTP producer and consumer.

### Binary Mode

In **binary mode**, the HTTP body is `data` exactly as it is. The `datacontenttype` attribute becomes the normal `Content-Type` header. Every other attribute, required, optional or extension, becomes its own header named `ce-<attribute>`. Here is the order event from [Purpose and Scope](#purpose-and-scope) as a binary-mode request:

```text
POST / HTTP/1.1
ce-specversion: 1.0
ce-id: a3b1f6e2-0001
ce-source: urn:example:orders
ce-type: com.example.order.placed
ce-time: 2026-12-12T09:30:00Z
Content-Type: application/json

{"orderId":"example-001","total":42.50}
```

HTTP header values can hold only printable ASCII. So when an attribute value contains a space, a double quote, a percent sign or any character outside printable ASCII, the producer must percent-encode it: each byte of the character's UTF-8 form becomes `%` plus two hexadecimal digits. For example, the value `order placed` travels as `order%20placed`. The receiver decodes it once. The SDKs do this for you.

### Structured Mode

In **structured mode**, the whole event, attributes and `data` together, is encoded by one **event format** into the body. Every implementation that supports structured mode must support the JSON event format. The `Content-Type` header then names the event format, `application/cloudevents+json`, not the payload type. The JSON document in [Purpose and Scope](#purpose-and-scope) is a structured-mode body.

When `data` is binary, such as an image or a Protobuf message, the JSON event format cannot hold it as `data`. The format stores it Base64-encoded in a member named `data_base64` instead, and an event has either `data` or `data_base64`, never both.

### Batched Mode

In **batched mode**, one body carries several events, encoded as a JSON array with `Content-Type: application/cloudevents-batch+json`. A sender must not use batched mode unless the receiver asked for it.

### Mode Detection From the Content-Type Header

A receiver reads the `Content-Type` header and applies one rule:

- A value that starts with `application/cloudevents-batch` means batched mode.
- A value that starts with `application/cloudevents` means structured mode.
- Any other value means binary mode.

The figure follows one event through both modes to the receiver's check.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/cloudevents-light.svg" alt="One CloudEvent, with the attributes id, source and type plus a data payload, leaves the producer in one of two content modes. In binary mode the attributes become headers, ce-id over HTTP and ce_id over Kafka, and the message body is the data exactly as it is. In structured mode the whole event, attributes and data together, is one JSON document in the body. The receiver reads the Content-Type header. A value that starts with application/cloudevents means structured mode, so it parses the body; any other value is the type of the data, so it reads the attributes from the headers." width="760" height="466" loading="lazy" />
  <img class="fig-d" src="/diagrams/cloudevents-dark.svg" alt="" aria-hidden="true" width="760" height="466" loading="lazy" />
  <figcaption>The same event reaches the receiver in either mode, and only the Content-Type prefix tells it where the attributes are. A consumer that skips this check looks in the wrong place and finds nothing.</figcaption>
</figure>

### Choose a Mode

Binary mode leaves `data` untouched. A producer that already has a JSON, Protobuf or raw byte payload sends it as-is, and a proxy that routes on `type` or `source` reads those from headers without parsing the body. Structured mode keeps the whole event in one body, which you can log, store, queue or forward as one unit. It also carries every attribute in the body, so it can stay clear of header size limits. The binding still permits a producer to duplicate attributes as metadata headers; omit those duplicates when reducing header size is the goal. Choose structured mode when an event carries many extension attributes or long attribute values.

## Deploy CloudEvents

CloudEvents is a specification, not a server, so there is no chart or operator to install. What you deploy is a producer and a consumer that both use it. This section builds a small consumer that prints every CloudEvents attribute it receives. You run it first with Docker Compose and then on Kubernetes, and you use `curl` as the producer to send one event in each of the two common content modes.

Save this as `receiver.py`. It uses only the Python standard library and no CloudEvents SDK, so you see the exact headers and body that arrive:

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

The script answers `GET` with `200`, which the health checks below use, and answers every `POST` with `204 No Content` after it prints one JSON line with the `ce-` headers, the `Content-Type` header and the body.

### With Docker Compose

Save this beside `receiver.py` as `compose.yaml`. It mounts the script read-only into the official `python:3.13-slim` image, so you build no image. The health check runs `python3`, because the slim image has no `curl` or `wget`:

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

Start the receiver in the background:

```console
$ docker compose up -d
```

Check its state. Wait until the `STATUS` column shows `(healthy)`, not only `Up`:

```console
$ docker compose ps
```

Act as the producer and send a binary-mode event, with the attributes as `ce-` headers and `data` as the body:

```console
$ curl -s -o /dev/null -w "%{http_code}\n" -X POST http://127.0.0.1:8080/ -H "ce-specversion: 1.0" -H "ce-id: 00001" -H "ce-source: urn:example:producer" -H "ce-type: com.example.order.placed" -H "Content-Type: application/json" -d '{"orderId":"example-001"}'
```

The command prints `204`. Next, send a structured-mode event, with everything in one JSON body and the CloudEvents media type:

```console
$ curl -s -o /dev/null -w "%{http_code}\n" -X POST http://127.0.0.1:8080/ -H "Content-Type: application/cloudevents+json" -d '{"specversion":"1.0","id":"00002","source":"urn:example:producer","type":"com.example.order.placed","datacontenttype":"application/json","data":{"orderId":"example-002"}}'
```

This command also prints `204`. Read what the receiver got:

```console
$ docker compose logs receiver --no-color
```

```text
receiver-1  | {"headers": {"ce-specversion": "1.0", "ce-id": "00001", "ce-source": "urn:example:producer", "ce-type": "com.example.order.placed", "Content-Type": "application/json"}, "body": "{\"orderId\":\"example-001\"}"}
receiver-1  | {"headers": {"Content-Type": "application/cloudevents+json"}, "body": "{\"specversion\":\"1.0\",\"id\":\"00002\",\"source\":\"urn:example:producer\",\"type\":\"com.example.order.placed\",\"datacontenttype\":\"application/json\",\"data\":{\"orderId\":\"example-002\"}}"}
```

The first line is the binary-mode event: separate `ce-` headers and `data` as the body. The second line is the structured-mode event: one JSON body under `application/cloudevents+json` and no `ce-` headers, because every attribute is inside the body.

Stop and remove the stack:

```console
$ docker compose down
```

### On Kubernetes With Manifests

On a cluster, the same script runs as a Deployment, and a ConfigMap holds the script in place of the bind mount. Save this as `receiver.yaml`:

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

Apply the manifests:

```console
$ kubectl apply -f receiver.yaml
```

Wait for the pod to become ready. The command prints `condition met` when it is:

```console
$ kubectl wait --for=condition=Ready pod -l app=cloudevents-receiver --timeout=60s
```

Forward the Service to port 8080 on your workstation. The command keeps running until you stop it:

```console
$ kubectl port-forward svc/cloudevents-receiver 8080:8080
```

In a second terminal, send the same binary-mode and structured-mode `curl` requests from the Docker Compose steps to `http://127.0.0.1:8080/`. Then read what arrived in the pod's log:

```console
$ kubectl logs -l app=cloudevents-receiver
```

The log shows the same two lines as the Docker Compose example, without the `receiver-1  |` prefix.

This setup is a lab. Before you carry real events, put the producer and consumer behind TLS, as [the TLS Certificates manual](/docs/tls_certificates/) describes, and keep any credentials the producer needs out of plain manifests, as [the Secrets manual](/docs/secrets/) describes.

## The Kafka Protocol Binding

HTTP is one transport; Kafka is a common second one. A Kafka record has a key, a value and headers, and the Kafka binding says which part holds each attribute. The header prefix differs from HTTP, so consumer code copied from an HTTP consumer finds no attributes on a Kafka record.

In **binary mode**:

- `data` is the record value, as-is.
- `datacontenttype` becomes a header named `content-type`, with no prefix.
- Every other attribute becomes a header named `ce_<attribute>`, with an **underscore**: `ce_id`, `ce_source`, `ce_specversion`, `ce_type`. HTTP uses a hyphen; Kafka uses an underscore.

Here is the order event as a binary-mode Kafka record:

```text
headers:
  ce_specversion: 1.0
  ce_id: a3b1f6e2-0001
  ce_source: urn:example:orders
  ce_type: com.example.order.placed
  ce_time: 2026-12-12T09:30:00Z
  content-type: application/json
value:
  {"orderId":"example-001","total":42.50}
```

Binary mode needs record headers, which Kafka added in version 0.11.0.0. With an older Kafka, the binding allows only structured mode with the JSON event format.

In **structured mode**, the whole event is the record value, and the `content-type` header names the event format, such as `application/cloudevents+json`. A receiver tells the modes apart the same way an HTTP receiver does: a `content-type` that starts with `application/cloudevents` means structured mode, and anything else means binary mode.

The record **key** is not part of the CloudEvent. By default, the producer's own key goes on the record. A producer may instead use a **key mapper**, a function that picks the key, for example from the `partitionkey` extension attribute. A key mapper must not change the event: it reads attributes but never adds or removes them.

Events without `data` behave differently in the two modes on a compacted topic, a topic where Kafka keeps only the latest record for each key. The draft binding text on `main` documents this. In binary mode, an event with no `data` is a record with no value, which Kafka treats as a **tombstone**, a marker that deletes earlier records with that key during compaction. In structured mode, the value still holds the attributes, so the record is not a tombstone. [The Kafka manual](/docs/kafka/) covers running the broker, including partition and key design.

## The NATS Protocol Binding

NATS is a lightweight messaging system, and its binding is the one where the released specification and the draft differ. A NATS message has a subject and a payload, and since NATS Server 2.2, it can also carry headers.

- **Released v1.0.2:** NATS supports **structured mode only**. The message payload must be the JSON event format. There is no binary mode.
- **Draft 1.0.3-wip on `main`:** NATS also supports binary mode on NATS 2.2 and later. Attributes become headers with the HTTP-style `ce-` prefix, and the receiver uses the `Content-Type` header to tell the modes apart. On a server older than 2.2, the draft still allows structured mode only.

Build against structured mode for NATS. Binary mode over NATS is draft behavior, and a consumer built to the released specification does not look for attributes in headers. [The NATS manual](/docs/nats/) covers running the server.

## The MQTT Protocol Binding

MQTT is a publish/subscribe protocol for small devices and unreliable networks. Its binding depends on the MQTT protocol version that the broker and clients speak, as [the MQTT manual](/docs/mqtt/#purpose-and-scope) explains.

- **MQTT 3.1.1** cannot carry custom metadata beside a message. The binding allows **structured mode only**: the payload is always the JSON event format.
- **MQTT 5** added **User Properties**, name-value pairs on each message, and the binding uses them for binary mode. `data` is the PUBLISH payload as-is, and `datacontenttype` maps to the MQTT 5 `Content Type` property. Every other attribute becomes a User Property with its name unchanged: `id`, not `ce-id` or `ce_id`.

In structured mode over MQTT 5, the `Content Type` property names the event format, such as `application/cloudevents+json`. A receiver uses that property to tell the modes apart, by the same prefix rule as HTTP.

If any broker or client in the path speaks only MQTT 3.1.1, binary mode is not available. Confirm the protocol version every client uses before you choose a mode.

## Use an SDK Instead of Hand-Building Events

The producer and consumer in [Deploy CloudEvents](#deploy-cloudevents) build and read events by hand so you can see the wire format. A real service should use an official SDK, which checks the required attributes and applies the encoding rules from the earlier sections for you, including `ce-` and `ce_` prefixes, percent-encoding and `data_base64`.

The `cloudevents` GitHub organization maintains SDKs for Go, Java, JavaScript and TypeScript, Python, C# (the `sdk-csharp` repository), Ruby, PowerShell, Rust, PHP and Kotlin. Each SDK has the same shape:

- An event object with the attributes as fields.
- An encoder for each content mode.
- Transport bindings that turn an event into an HTTP request, a Kafka record or another transport's message.

To move a producer from binary to structured mode, or from HTTP to Kafka, you change which encoder or binding you call. The code that builds the event stays the same. Pick the repository named `sdk-<language>` for your language. The organization's one archived repository, `conformance`, is a test project, not an SDK.

## Change an Event Without Breaking Consumers

Every event's `data` changes over time, and existing consumers break if a change is not planned. The specification does not require any versioning scheme; it leaves the choice to each producer. The primer gives this advice for the two attributes that matter, `type` and `dataschema`.

For `type`:

- When `data` changes in a backward-compatible way, such as a new optional field, keep the same `type`.
- When `data` changes in an incompatible way, such as a removed or renamed field, change `type`. Consider having the producer send both the old and the new event for a transition period, so existing consumers keep working.

A common way to change `type` is to add a version, for example `com.example.order.placed` becomes `com.example.order.placed.v2`. The primer also allows a date in the value, or no version at all. With a version in `type`, a consumer subscribes to the exact type it understands and never has to inspect `data` to find the version.

For `dataschema`:

- Treat it as information for developers and tooling, not as a runtime contract. Consumers should route and filter on `type`.
- On a backward-compatible change, give `dataschema` a new URI. The alternative is to keep the URI and change the schema served at it. That is simpler for producers but worse for consumers that cache schemas by URI.
- On an incompatible change, change `dataschema` together with `type`.

When routers or consumers need a value without parsing `data`, put it in an extension attribute. Keep the HTTP header size warning from [Required and Optional Attributes](#required-and-optional-attributes) in mind for events sent in HTTP binary mode.

## Failure Modes and Fixes

Most CloudEvents failures have one cause: the producer and the consumer disagree about where an attribute travels or how it is encoded. Each entry below starts with what you see.

### A Consumer Finds No Attributes Where It Looks

Symptom: the consumer expects `ce-` headers and finds none, or expects a JSON event body and finds only the payload.

Cause: the event arrived in the other content mode. The producer chooses the mode; the consumer must not assume it.

To tell which mode arrived, send the producer's event to the lab receiver from [Deploy CloudEvents](#deploy-cloudevents) and read the log line:

```console
$ docker compose logs receiver --no-color
```

A `Content-Type` that starts with `application/cloudevents-batch` means batched mode. Any other value that starts with `application/cloudevents` means structured mode. Anything else means binary mode. Fix the consumer to read `Content-Type` first and then look in the headers or the body, or use an SDK, which does this for you.

### A Strict Consumer Rejects an Event as Invalid

Symptom: an SDK or a validating consumer refuses the event.

Causes, most likely first:

1. A required attribute (`id`, `source`, `specversion` or `type`) is missing, or present as an empty string, which counts as missing.
2. `specversion` is not the string `1.0`.
3. An attribute name breaks the naming rule, for example `eventId` with an uppercase letter or `tenant_id` with an underscore.

Print the attributes the producer sent, in whichever content mode it used, with the receiver log above. Compare them with [Required and Optional Attributes](#required-and-optional-attributes). Fix the producer. A strict consumer that rejects an invalid event is working correctly.

### Two Distinct Events Are Dropped as Duplicates

Symptom: the consumer processes one event and silently drops a second one that the producer meant as a new event.

Cause: the producer reused an `id` within the same `source` for a new occurrence. The specification lets a consumer treat two events with the same `source` and `id` as duplicates, so the consumer is right.

To confirm, compare the `id` and `source` of the processed and the dropped event in the producer's log or the receiver log. Fix the producer to create a new `id`, such as a UUID, for every new occurrence and to reuse an `id` only when it resends the same event. If several producers share one `source`, they must coordinate so their `id` values never collide.

### A Kafka Consumer Finds No `ce-id` Header

Symptom: consumer code moved from HTTP finds no `ce-id` or `ce-source` header on a Kafka record.

Cause: the Kafka binding uses an underscore prefix, `ce_id`, and maps `datacontenttype` to a plain `content-type` header. A second cause is a structured-mode record, which carries the attributes in the value, not in headers.

Print the real header names and values of a few records with the Kafka console consumer:

```console
$ bin/kafka-console-consumer.sh --bootstrap-server <broker>:9092 --topic <topic> --from-beginning --max-messages 5 --formatter-property print.headers=true
```

The `--formatter-property` flag exists since Kafka 4.2. On an older Kafka, use `--property print.headers=true` instead, as [the Kafka manual](/docs/kafka/) explains.

Fix the prefix the consumer looks for, or use the SDK's Kafka binding. If the headers show only `content-type: application/cloudevents+json`, read the attributes from the value.

### Events Without Data Disappear From a Compacted Kafka Topic

Symptom: on a topic with log compaction, events that carry no `data` vanish, and earlier records with the same key vanish with them.

Cause: in Kafka binary mode, an event with no `data` is a record with no value, and Kafka treats that as a tombstone that deletes the key during compaction.

Show the topic's configuration, as [the Kafka manual](/docs/kafka/#topics-and-partitions) does:

```console
$ bin/kafka-configs.sh --bootstrap-server <broker>:9092 --entity-type topics --entity-name <topic> --describe
```

A `cleanup.policy` that includes `compact` shows that tombstones can remove earlier records for a key; it does not prove they did. Confirm that the producer sent the affected key with a null value, and check the topic's retention settings and the key's record history, before you settle on this cause. If it is the cause, send events without `data` in structured mode, whose record value always holds the attributes, or choose a topic policy that keeps the event history you need.

### MQTT Messages Arrive Without Their Attributes

Symptom: a subscriber receives the payload of an event sent in binary mode but finds no attributes.

Causes, most likely first:

1. A client or broker in the path speaks only MQTT 3.1.1, which has no User Properties. Binary mode works only with MQTT 5.
2. The subscriber looks for `ce-` or `ce_` names. MQTT 5 User Properties use the attribute names unchanged.

Subscribe with MQTT 5 and print the `Content Type` property, the User Properties and the payload of each message:

```console
$ mosquitto_sub -h <host> -p <port> --cafile <ca> -u <user> -P <pass> -V 5 -t '<topic>' -F '%C | %P | %p'
```

If the User Properties are empty, find the client or broker that uses MQTT 3.1.1, as [the MQTT manual](/docs/mqtt/) covers, and send structured mode until every client uses MQTT 5.

### A NATS Consumer Cannot Find the Event Attributes

Symptom: a NATS consumer gets a payload that is not a JSON event, or gets an event with attributes in headers it does not read.

Cause: the producer uses the draft binary mode, and the consumer follows the released specification, which allows only structured mode.

Watch the messages on the subject; the NATS CLI shows each message's headers and payload:

```console
$ nats sub <subject>
```

If you see `ce-` headers and a bare payload, the producer uses binary mode. Fix the producer to send structured mode, the JSON event format in the payload.

### An HTTP Request Fails Before the Receiver Logs It

Symptom: the producer gets an error such as `431 Request Header Fields Too Large` or `400 Bad Request`, and the receiving application never logs the event.

Cause: in binary mode, the extension attributes and long attribute values made the request headers larger than the server, proxy or load balancer allows. Some limits are as low as 8 KiB.

Send the request with `curl -v` to see the status line and every header the producer sends. Count the extension attributes and the length of each value. Fix it by moving metadata that routing does not need into `data`, or by switching the producer to structured mode, which carries every attribute in the body.

### Attribute Values Show Percent Signs or Garbled Text

Symptom: over HTTP binary mode, a `subject` or extension value arrives as `order%20placed`, or as broken characters.

Causes: the receiver does not percent-decode `ce-` header values, or the producer sent characters outside printable ASCII without encoding them.

Look at the raw header in the receiver log. A `%20` or `%C3%A9` sequence means the value is encoded and the receiver must decode it once. Raw non-ASCII bytes mean the producer must encode. Fix the side that skipped the step, or use an SDK on both sides.

### A Structured JSON Event Has No `data` Member

Symptom: the consumer reads `data` from a structured JSON event and gets nothing, although the producer sent a payload.

Cause: the payload is binary, such as Protobuf or an image, so the JSON event format stored it Base64-encoded in `data_base64`.

Search the event body in the receiver log for `data_base64`. Fix the consumer to read `data_base64` when it is present and Base64-decode it, or use an SDK, which does this automatically.

## Quick Reference

The tables below collect the attributes, the per-transport mappings and the commands from the body of this manual.

| Attribute | Required | Meaning |
| --- | --- | --- |
| `id` | Yes | Unique within the producer's scope; the pair of `source` and `id` is unique per event |
| `source` | Yes | URI-reference for the context that produced the event |
| `specversion` | Yes | The string `1.0` for every 1.0.x release |
| `type` | Yes | Producer-defined event type, such as `com.example.order.placed` |
| `datacontenttype` | No | Media type of `data` |
| `dataschema` | No | URI of the schema `data` follows |
| `subject` | No | Subject of the event within `source` |
| `time` | No | RFC 3339 timestamp |

Attribute names: lowercase `a` to `z` and `0` to `9` only, 20 characters or fewer recommended.

| Transport | Binary mode | Structured mode |
| --- | --- | --- |
| HTTP | `ce-<attribute>` headers, `data` as body, `Content-Type` for `datacontenttype` | One body, `Content-Type: application/cloudevents+json` |
| HTTP batched | Not applicable | Array body, `Content-Type: application/cloudevents-batch+json`, only when the receiver asks |
| Kafka 0.11.0.0 and later | `ce_<attribute>` headers (underscore), `content-type` with no prefix, `data` as value | One record value, `content-type` names the event format |
| Kafka 0.10 and earlier | Not supported | Required, JSON event format |
| NATS (released v1.0.2) | Not supported | Required, JSON event format |
| NATS (draft 1.0.3-wip) | NATS 2.2 and later, `ce-<attribute>` headers | Supported; required before NATS 2.2 |
| MQTT 3.1.1 | Not supported | Required, JSON event format |
| MQTT 5 | User Properties with unchanged names, `Content Type` property for `datacontenttype` | `Content Type` property names the event format |

| Rule | Value |
| --- | --- |
| Mode detection | `Content-Type` starts with `application/cloudevents-batch`: batched; starts with `application/cloudevents`: structured; anything else: binary |
| HTTP header values | Percent-encode space, `"`, `%` and anything outside printable ASCII; decode once |
| Binary payload in JSON format | `data_base64`, Base64-encoded; never together with `data` |
| Header size caution | Servers can reject headers above 8 KiB; keep extensions few and small |

| Task | Command |
| --- | --- |
| Send a binary-mode event over HTTP | `curl -X POST <url> -H "ce-specversion: 1.0" -H "ce-id: <id>" -H "ce-source: <source>" -H "ce-type: <type>" -H "Content-Type: application/json" -d '<data>'` |
| Send a structured-mode event over HTTP | `curl -X POST <url> -H "Content-Type: application/cloudevents+json" -d '<event-json>'` |
| Show Kafka record headers (Kafka 4.2 and later; older: `--property`) | `bin/kafka-console-consumer.sh --bootstrap-server <broker>:9092 --topic <topic> --formatter-property print.headers=true` |
| Show a Kafka topic's cleanup policy | `bin/kafka-configs.sh --bootstrap-server <broker>:9092 --entity-type topics --entity-name <topic> --describe` |
| Show MQTT 5 User Properties | `mosquitto_sub ... -V 5 -t '<topic>' -F '%C \| %P \| %p'` |
| Watch NATS messages and headers | `nats sub <subject>` |

## Sources

- [CloudEvents core specification, v1.0.2](https://github.com/cloudevents/spec/blob/v1.0.2/cloudevents/spec.md): the required and optional attributes, the attribute naming rule and the extension mechanism.
- [CloudEvents HTTP protocol binding, v1.0.2](https://github.com/cloudevents/spec/blob/v1.0.2/cloudevents/bindings/http-protocol-binding.md): the three content modes, the `ce-` header prefix, mode detection and header percent-encoding.
- [CloudEvents JSON event format, v1.0.2](https://github.com/cloudevents/spec/blob/v1.0.2/cloudevents/formats/json-format.md): the `application/cloudevents+json` and batch media types, the implied `application/json` content type and `data_base64`.
- [CloudEvents Kafka protocol binding, v1.0.2](https://github.com/cloudevents/spec/blob/v1.0.2/cloudevents/bindings/kafka-protocol-binding.md) and the [draft on `main`](https://github.com/cloudevents/spec/blob/main/cloudevents/bindings/kafka-protocol-binding.md): the `ce_` header prefix, the Kafka 0.11.0.0 header requirement, key mapping, and the tombstone behavior the draft documents.
- [CloudEvents NATS protocol binding, v1.0.2](https://github.com/cloudevents/spec/blob/v1.0.2/cloudevents/bindings/nats-protocol-binding.md) and the [draft on `main`](https://github.com/cloudevents/spec/blob/main/cloudevents/bindings/nats-protocol-binding.md): the released structured-only rule and the draft's binary mode for NATS 2.2 and later.
- [CloudEvents MQTT protocol binding, v1.0.2](https://github.com/cloudevents/spec/blob/v1.0.2/cloudevents/bindings/mqtt-protocol-binding.md): structured-only MQTT 3.1.1 and MQTT 5 User Properties.
- [CloudEvents extensions, v1.0.2](https://github.com/cloudevents/spec/tree/v1.0.2/cloudevents/extensions): the partitioning, sequence and distributed tracing extensions.
- [CloudEvents primer, v1.0.2](https://github.com/cloudevents/spec/blob/v1.0.2/cloudevents/primer.md): extension size guidance, the 8 KiB header warning, and versioning advice for `type` and `dataschema`.
- [CloudEvents specification releases](https://github.com/cloudevents/spec/releases) and the [version 2 consideration list](https://github.com/cloudevents/spec/blob/main/cloudevents/v2.md): the v1.0.2 release date and the status of a possible version 2.
- [CloudEvents GitHub organization](https://github.com/cloudevents): the official SDK repositories for each language.
- [CNCF project page for CloudEvents](https://www.cncf.io/projects/cloudevents/): graduated status and the 2024-01-25 graduation date.
- [`mosquitto_sub` reference](https://mosquitto.org/man/mosquitto_sub-1.html): the `-V` protocol version option and the `%C` and `%P` output formats.
