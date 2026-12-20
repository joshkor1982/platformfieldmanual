---
title: "gRPC Field Manual"
description: "Define gRPC services with Protocol Buffers, use all four call types, set deadlines and read status codes, secure connections with TLS and mTLS, and deploy a sample service with health checks behind a proxy."
sidebar:
  label: "gRPC"
  order: 38
---

Download the [gRPC PDF](/field-manuals/grpc.pdf) for offline use, the [EPUB](/field-manuals/epub/grpc.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#grpc-field-manual).

## About This Manual

This manual covers gRPC for the platform engineer who builds, deploys and debugs services that use it. You write a service definition in Protocol Buffers, generate code, use the four call types, set deadlines, read status codes, turn on TLS and mutual TLS, add health checks and reflection, and deploy a sample service with the probes and load balancing it needs. It leaves out the full API of any one client library beyond the Go example, HTTP to gRPC transcoding (gRPC-Gateway and similar tools), and service mesh traffic management, which [the Istio Field Manual](/docs/istio/) owns. Read [the Networking Field Manual](/docs/networking/) first for TCP and DNS basics, and [the TLS and Certificates Field Manual](/docs/tls_certificates/) before the TLS section. You need Go, Docker, and a Kubernetes lab cluster for the deploy section. Where to go first: to call or inspect a running server, read [Inspect a Server With Reflection and `grpcurl`](#inspect-a-server-with-reflection-and-grpcurl); to fix a failing call, go to [Failure Modes and Fixes](#failure-modes-and-fixes); to deploy, start at [Deploy a Sample gRPC Service](#deploy-a-sample-grpc-service).

gRPC is a Cloud Native Computing Foundation (CNCF) project at the **Incubating** maturity level, verified on cncf.io on 2026-12-12. This manual was written against **protoc 37.0** (released 2026-12-09), **grpc-go v1.86.0** (released 2026-12-11), **protoc-gen-go v1.36.12**, **protoc-gen-go-grpc v1.6.2**, **grpcurl v1.9.4**, and **Go 1.27.5**. The Kubernetes manifests assume Kubernetes v1.37, the version [the Kubernetes Field Manual](/docs/kubernetes/) is written against. Every version, command, and API shown was checked against the official gRPC, Protocol Buffers, and Kubernetes documentation on 2026-12-12. The `$` is the shell prompt; do not type it. Replace angle-bracketed placeholders.

## Purpose and Scope

gRPC is a remote procedure call (RPC) framework. An RPC lets a program call a function that runs on another machine as if it were a local function. With gRPC, the client does not build an HTTP request or parse a response body. It calls a method on a local object, called a **stub**, and the stub sends the call to the server over the network and returns the result. You describe the service once, in a `.proto` file, and generate client and server code from that file in each language you need.

The `.proto` file uses **Protocol Buffers** (protobuf), a binary serialization format and an interface definition language, both from Google. A `.proto` file declares **messages** (records with typed, numbered fields) and **services** (methods that take one message and return another). The `protoc` compiler reads the file and, with a plugin for each language, generates the message types, a server interface you implement, and a client stub. Every field has a number, and the number, not the name, identifies the field on the wire. Because of this, a server can add a field or a method and older clients keep working: they skip fields they do not know. This matters most between services that different teams own and release on different schedules.

A small example runs through this whole manual: a `Greeter` service with a method `SayHello` that takes a name and returns a greeting. The `.proto` file is the contract. The generated Go, Python, or Java code on each side lets your program call that contract like a normal function. Later sections add the other three call types, TLS, health checks, and deployment to the same example. The figure shows both halves: the build step that generates code from the contract, and the path one call takes at run time.

gRPC runs over HTTP/2, the second major version of HTTP. HTTP/2 carries many requests at the same time on one TCP connection. gRPC fits a platform as the call convention between your own services, most often inside a cluster where you or another team in your organization control both the caller and the server. It is a poor fit for a public API that browsers and arbitrary web clients call, because those clients expect plain HTTP and JSON. gRPC-Web and gRPC-Gateway translate between the two, and this manual does not cover them.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/grpc-light.svg" alt="How one gRPC call works. The greeter.proto file is the contract. The protoc compiler and its language plugins read it and generate a client stub for the caller and a server interface that your handler implements. At run time, 1: your code calls SayHello on the stub like a local function. 2: the stub encodes the request as protobuf and hands it to the channel. 3: the channel sends it over a long-lived HTTP/2 connection to the gRPC server on port 50051. 4: the server decodes the request and calls your handler. The reply travels back the same way." width="760" height="366" loading="lazy" />
  <img class="fig-d" src="/diagrams/grpc-dark.svg" alt="" aria-hidden="true" width="760" height="366" loading="lazy" />
  <figcaption>One .proto file generates the client stub and the server interface, so both sides agree on the contract. At run time your code calls the stub like a local function, and the call crosses the network on a reused HTTP/2 channel.</figcaption>
</figure>

## Define a Service With Protocol Buffers

Before you can deploy anything, you need a `.proto` file and the tools that turn it into code. This section installs the tools, writes the `.proto` file, and generates Go code from it.

Create a project directory and run every command in this manual from inside it. Then make the directory a Go module, so the server code can import the generated package by path:

```console
$ go mod init example.com/greeter
```

Install `protoc` from the official release for your platform. The Linux x86-64 archive is `https://github.com/protocolbuffers/protobuf/releases/download/v37.0/protoc-37.0-linux-x86_64.zip`, and archives for other platforms sit on the same release page. Extract the archive and put `bin/protoc` on your `PATH`.

Confirm the compiler version. The output is `libprotoc 37.0`:

```console
$ protoc --version
```

`protoc` calls two Go plugins to generate Go code. They live in different modules, so install each with its own `go install`, pinned to the versions this manual was checked against. Install the message generator:

```console
$ go install google.golang.org/protobuf/cmd/protoc-gen-go@v1.36.12
```

Install the service generator:

```console
$ go install google.golang.org/grpc/cmd/protoc-gen-go-grpc@v1.6.2
```

Install `grpcurl`, the command-line gRPC client this manual uses to test the server:

```console
$ go install github.com/fullstorydev/grpcurl/cmd/grpcurl@v1.9.4
```

`go install` puts these binaries in `$(go env GOBIN)` when `GOBIN` is set, and otherwise in `$(go env GOPATH)/bin`. Add that directory to your `PATH`, or `protoc` reports that it cannot find the plugins.

Save this as `greeter.proto`. It declares all four method types this manual covers. The deploy section implements all four, and [The Four Call Types](#the-four-call-types) explains each one:

```proto
syntax = "proto3";

package greeter.v1;

option go_package = "example.com/greeter/gen/greeter/v1;greeterv1";

service Greeter {
  rpc SayHello (HelloRequest) returns (HelloReply);
  rpc SayHelloStream (HelloRequest) returns (stream HelloReply);
  rpc SayHelloClientStream (stream HelloRequest) returns (HelloReply);
  rpc SayHelloBidi (stream HelloRequest) returns (stream HelloReply);
}

message HelloRequest {
  string name = 1;
}

message HelloReply {
  string message = 1;
}
```

What each part of the file does:

- `syntax = "proto3"` names the language version of the file. Protocol Buffers Editions is a newer way to set message behavior feature by feature. The first edition, Edition 2023, needs protoc 27.0 or later. Editions coexist with proto3: a file that declares proto3 syntax compiles unchanged on current `protoc` releases. This manual uses proto3 because most existing services and documentation use it.
- `package greeter.v1` is the protobuf package. It becomes part of every full method name, such as `greeter.v1.Greeter/SayHello`. The `v1` lets you publish a `v2` later next to it without breaking `v1` clients.
- `option go_package` sets the Go import path (`example.com/greeter/gen/greeter/v1`) and the Go package name (`greeterv1`) for the generated code.
- The number after each field (`= 1`) is the field's identifier on the wire, not a default value. Never reuse a field number after a message has shipped, even after you remove the field. If you do, an old client that still sends the old field puts its data into the new one.

Generate the Go message types and the service code. The `module=example.com/greeter` option tells both plugins to place each file under the directory that matches its Go import path, with the module path removed:

```console
$ protoc --go_out=. --go_opt=module=example.com/greeter --go-grpc_out=. --go-grpc_opt=module=example.com/greeter greeter.proto
```

This writes two files to `gen/greeter/v1/`: `greeter.pb.go` holds the message types, and `greeter_grpc.pb.go` holds the `GreeterServer` interface you implement and the `GreeterClient` stub. The directory matches the `go_package` import path, so `main.go` in the next section can import it. Commit the `.proto` file. Treat the generated files as build output: regenerate them when the `.proto` file changes, and do not edit them by hand.

## Deploy a Sample gRPC Service

With generated code in place, you can write the server, run it on your machine, and then package it with Docker Compose or Kubernetes manifests. To distribute it as a reusable chart, follow [the Helm Field Manual](/docs/helm/).

This server implements all four `Greeter` methods, registers the gRPC health service, and turns on reflection for debugging. Save it as `main.go` in the project directory:

```go
package main

import (
	"context"
	"io"
	"log"
	"net"
	"strings"
	"time"

	"google.golang.org/grpc"
	"google.golang.org/grpc/health"
	healthpb "google.golang.org/grpc/health/grpc_health_v1"
	"google.golang.org/grpc/reflection"

	greeterv1 "example.com/greeter/gen/greeter/v1"
)

type greeterServer struct {
	greeterv1.UnimplementedGreeterServer
}

func (s *greeterServer) SayHello(ctx context.Context, req *greeterv1.HelloRequest) (*greeterv1.HelloReply, error) {
	return &greeterv1.HelloReply{Message: "Hello, " + req.GetName()}, nil
}

func (s *greeterServer) SayHelloStream(req *greeterv1.HelloRequest, stream greeterv1.Greeter_SayHelloStreamServer) error {
	for i := 0; i < 3; i++ {
		if err := stream.Send(&greeterv1.HelloReply{Message: "Hello again, " + req.GetName()}); err != nil {
			return err
		}
		time.Sleep(time.Second)
	}
	return nil
}

func (s *greeterServer) SayHelloClientStream(stream greeterv1.Greeter_SayHelloClientStreamServer) error {
	var names []string
	for {
		req, err := stream.Recv()
		if err == io.EOF {
			return stream.SendAndClose(&greeterv1.HelloReply{Message: "Hello, " + strings.Join(names, " and ")})
		}
		if err != nil {
			return err
		}
		names = append(names, req.GetName())
	}
}

func (s *greeterServer) SayHelloBidi(stream greeterv1.Greeter_SayHelloBidiServer) error {
	for {
		req, err := stream.Recv()
		if err == io.EOF {
			return nil
		}
		if err != nil {
			return err
		}
		if err := stream.Send(&greeterv1.HelloReply{Message: "Hello, " + req.GetName()}); err != nil {
			return err
		}
	}
}

func main() {
	lis, err := net.Listen("tcp", ":50051")
	if err != nil {
		log.Fatalf("listen: %v", err)
	}

	grpcServer := grpc.NewServer()
	greeterv1.RegisterGreeterServer(grpcServer, &greeterServer{})

	healthServer := health.NewServer()
	healthpb.RegisterHealthServer(grpcServer, healthServer)
	healthServer.SetServingStatus("", healthpb.HealthCheckResponse_SERVING)

	reflection.Register(grpcServer)

	log.Println("listening on :50051")
	if err := grpcServer.Serve(lis); err != nil {
		log.Fatalf("serve: %v", err)
	}
}
```

Embedding `UnimplementedGreeterServer` in the server type makes any method you have not written return the `UNIMPLEMENTED` status code instead of failing to compile. Keep it: it lets you add a method to the `.proto` file before every server implements it. The empty string passed to `SetServingStatus` sets the server's overall health status, the one a caller gets when it checks health with no service name. [Report Health to Probes and Load Balancers](#report-health-to-probes-and-load-balancers) covers status for individual services.

Add the gRPC and protobuf libraries to `go.mod` at the pinned versions:

```console
$ go get google.golang.org/grpc@v1.86.0 google.golang.org/protobuf@v1.36.12
```

Resolve the remaining dependencies and write `go.sum`, which the container build below needs:

```console
$ go mod tidy
```

### Run It Locally First

Run the server on your machine before you put it in a container. A failure here is a code problem, not a container or cluster problem. Start the server; it logs `listening on :50051` and keeps running:

```console
$ go run .
```

In a second terminal, call the unary method with `grpcurl`. [Inspect a Server With Reflection and `grpcurl`](#inspect-a-server-with-reflection-and-grpcurl) explains the flags:

```console
$ grpcurl -plaintext -d '{"name": "world"}' 127.0.0.1:50051 greeter.v1.Greeter/SayHello
```

`grpcurl` prints the reply as JSON:

```text
{
  "message": "Hello, world"
}
```

Stop the server with Ctrl+C before you continue.

### With Docker Compose

Docker Compose runs the container on one host. Compose has no built-in gRPC health check, so the image needs a small probe binary, `grpc-health-probe`, next to the server. This Dockerfile builds both and copies them into a distroless base image, a minimal image with no shell or package manager:

```dockerfile
FROM golang:1.27.5 AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 go build -o /out/greeter-server .

FROM golang:1.27.5 AS probe
RUN CGO_ENABLED=0 go install github.com/grpc-ecosystem/grpc-health-probe@v0.4.53

FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=build /out/greeter-server /greeter-server
COPY --from=probe /go/bin/grpc-health-probe /grpc-health-probe
EXPOSE 50051
USER 65532:65532
ENTRYPOINT ["/greeter-server"]
```

Two settings in this file matter for the final image:

- `CGO_ENABLED=0` on both builds turns off cgo, the Go feature that links C code, and produces static binaries. The `distroless/static` base image has no C library, so a binary built with cgo fails to start in it with `no such file or directory`.
- `USER 65532:65532` is the numeric form of the image's `nonroot` user. Kubernetes `runAsNonRoot` can verify a numeric user only. With a user name such as `nonroot`, the kubelet refuses to start the container with the error `image has non-numeric user (nonroot), cannot verify user is non-root`.

Build and tag the image:

```console
$ docker build -t registry.example.test/greeter-server:1.0.0 .
```

Save this as `compose.yaml`. It uses the tag you built and a health check that runs the probe binary inside the container:

```yaml
services:
  greeter:
    image: registry.example.test/greeter-server:1.0.0
    restart: unless-stopped
    ports:
      - "127.0.0.1:50051:50051"
    healthcheck:
      test: ["CMD", "/grpc-health-probe", "-addr=localhost:50051"]
      interval: 30s
      timeout: 5s
      retries: 3
```

Start the stack in the background:

```console
$ docker compose up -d
```

Check the container status:

```console
$ docker compose ps
```

The `STATUS` column shows `(health: starting)` until the first check runs, up to 30 seconds after start, and then `(healthy)`. `Up` alone means the container runs, not that the server answers. Call the unary method through the published port:

```console
$ grpcurl -plaintext -d '{"name": "world"}' 127.0.0.1:50051 greeter.v1.Greeter/SayHello
```

### On Kubernetes With Manifests

Kubernetes has a native gRPC probe, stable since v1.27. The kubelet, the agent on each node, connects to the port and calls the health service itself, so the manifest needs no probe binary.

The cluster pulls images from a registry, not from your machine. Push the image you built:

```console
$ docker push registry.example.test/greeter-server:1.0.0
```

Save this as `greeter.yaml`. It creates a namespace, a Deployment with two replicas, and a Service in front of them:

```yaml
apiVersion: v1
kind: Namespace
metadata:
  name: pfm-grpc
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: greeter
  namespace: pfm-grpc
spec:
  replicas: 2
  selector:
    matchLabels:
      app: greeter
  template:
    metadata:
      labels:
        app: greeter
    spec:
      containers:
        - name: greeter
          image: registry.example.test/greeter-server:1.0.0
          ports:
            - containerPort: 50051
          resources:
            requests:
              cpu: 50m
              memory: 32Mi
          readinessProbe:
            grpc:
              port: 50051
            initialDelaySeconds: 2
          livenessProbe:
            grpc:
              port: 50051
            initialDelaySeconds: 5
            periodSeconds: 10
          securityContext:
            runAsNonRoot: true
            allowPrivilegeEscalation: false
---
apiVersion: v1
kind: Service
metadata:
  name: greeter
  namespace: pfm-grpc
spec:
  selector:
    app: greeter
  ports:
    - port: 50051
      targetPort: 50051
```

The `grpc` probe checks the server's overall status, the empty-string entry that `main.go` sets to `SERVING`. To check one registered service instead, add a `service:` field under `grpc` with the service name. The probe connects in plain text, without TLS.

Apply the manifest:

```console
$ kubectl apply -f greeter.yaml
```

Confirm that both replicas show `1/1` in the `READY` column:

```console
$ kubectl get pods -n pfm-grpc
```

The Service has no address outside the cluster, so call it from a temporary pod inside the cluster. The pod runs the `grpcurl` image and is deleted when the call returns:

```console
$ kubectl run -n pfm-grpc grpcurl --rm -it --image=ghcr.io/fullstorydev/grpcurl:v1.9.4 --restart=Never -- -plaintext -d '{"name": "world"}' greeter.pfm-grpc.svc.cluster.local:50051 greeter.v1.Greeter/SayHello
```

This lab sends plain text on the cluster network so you can see each step. For anything beyond a lab, turn on TLS as [Secure Connections With TLS and mTLS](#secure-connections-with-tls-and-mtls) describes. Load certificates and any API keys through [the Secrets manual](/docs/secrets/), not from files baked into the image. Read [Spread Load Across Replicas](#spread-load-across-replicas) before you rely on two or more replicas sharing the load.

## The Four Call Types

The server you deployed implements four methods, one for each call type gRPC supports. In the `.proto` file, the `stream` keyword on the request side, the reply side, or both is the only difference between them.

| Call type | Client sends | Server sends | Example in `greeter.proto` |
| --- | --- | --- | --- |
| Unary | One message | One message | `SayHello` |
| Server streaming | One message | A stream of messages | `SayHelloStream` |
| Client streaming | A stream of messages | One message | `SayHelloClientStream` |
| Bidirectional streaming | A stream of messages | A stream of messages | `SayHelloBidi` |

Use each type for a different job:

- **Unary** is one request and one response. Most services use it for most methods.
- **Server streaming** fits a server that has more to send than one reply holds, such as progress updates or a large result set. The server calls `stream.Send` once per message and returns from the handler to end the stream.
- **Client streaming** fits a client that produces data over time, such as an upload. The server reads with `stream.Recv` until it gets `io.EOF` (the client finished sending), then sends one reply with `stream.SendAndClose`.
- **Bidirectional streaming** sends messages in both directions at the same time, and the two directions are independent. It fits a chat or a long-running exchange of commands and results. It is the hardest type to debug, because nothing orders the two directions except the content of your messages.

You can watch a stream with `grpcurl` against the local server (`go run .`) or the Compose stack, which both listen on `127.0.0.1:50051`. This call prints three replies, one second apart:

```console
$ grpcurl -plaintext -d '{"name": "world"}' 127.0.0.1:50051 greeter.v1.Greeter/SayHelloStream
```

For a client stream, pass several JSON objects in `-d`, and `grpcurl` sends each one as a separate message. The reply is `Hello, ada and grace`:

```console
$ grpcurl -plaintext -d '{"name": "ada"} {"name": "grace"}' 127.0.0.1:50051 greeter.v1.Greeter/SayHelloClientStream
```

In Go, a client opens a **channel** to the server and builds a stub on it. A channel is the client's managed connection to one target address; it holds one or more HTTP/2 connections and carries many calls at the same time. This client connects in plain text, as the lab does:

```go
import (
	"log"

	"google.golang.org/grpc"
	"google.golang.org/grpc/credentials/insecure"

	greeterv1 "example.com/greeter/gen/greeter/v1"
)

conn, err := grpc.NewClient("127.0.0.1:50051", grpc.WithTransportCredentials(insecure.NewCredentials()))
if err != nil {
	log.Fatalf("create client: %v", err)
}
defer conn.Close()

client := greeterv1.NewGreeterClient(conn)
```

Opening a channel costs a TCP connection, a TLS handshake when TLS is on, and an HTTP/2 setup. Create one channel per target when your process starts and reuse it for every call; do not open one per call. [Spread Load Across Replicas](#spread-load-across-replicas) covers what that reuse means when the target has several replicas.

## Set Deadlines and Cancel Calls

Every call you make with the client above can wait forever unless you limit it. A **deadline** is that limit: an absolute point in time by which the call must finish. When the deadline passes, the client stops waiting and the call fails with `DEADLINE_EXCEEDED`. The server can then stop work that nobody waits for. A timeout and a deadline differ: a timeout is a duration, such as two seconds, and a deadline is the clock time that duration produces. When a call passes through several services, the deadline stays the same, so the time left keeps shrinking.

In Go, the deadline travels on the standard `context.Context` that every call takes:

```go
ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
defer cancel()

reply, err := client.SayHello(ctx, &greeterv1.HelloRequest{Name: "world"})
```

Always call `cancel`. It releases the resources tied to the context, even when the call finishes early, and `defer` makes sure it runs. If the `SayHello` handler calls another gRPC service, pass its own `ctx` (or a context derived from it with a shorter timeout) to that call, and the deadline travels with it. For example, a chain of three services that share one two-second deadline has two seconds in total, not two seconds each. Set the deadline once, where the request enters your system, from a real time budget for the whole chain. Do not copy one fixed timeout into every service.

Cancellation travels the same path. When the client cancels the context, the call stops on the client at once, and the server's `ctx.Err()` returns `context.Canceled` the next time the handler checks it. A handler that makes one blocking call and returns needs no check. A handler with a loop or long work must check `ctx.Err()`, or select on `ctx.Done()`, on each pass. Otherwise it keeps working after the client has gone.

To test a deadline from the command line, `grpcurl -max-time <seconds>` sets one on the call.

## Return and Read Status Codes

When a call fails, the caller needs to know why, and the answer is a gRPC status code. A gRPC call does not use the HTTP status code for this. It returns one of a fixed set of gRPC codes, sent in the HTTP/2 trailers (headers sent after the response body). A handler that returns a plain Go `error` sends `UNKNOWN`. Return a `status.Error` instead to choose the code that tells the caller what happened.

| Code | Meaning |
| --- | --- |
| `OK` (0) | Success. |
| `CANCELLED` (1) | The caller canceled the call. |
| `UNKNOWN` (2) | An error with no more specific code, including a plain Go error. |
| `INVALID_ARGUMENT` (3) | The request itself is malformed, regardless of server state. |
| `DEADLINE_EXCEEDED` (4) | The deadline passed before the call finished; the work may still have completed. |
| `NOT_FOUND` (5) | The requested entity does not exist. |
| `ALREADY_EXISTS` (6) | The entity the caller tried to create exists already. |
| `PERMISSION_DENIED` (7) | The caller is identified but not allowed to do this. |
| `RESOURCE_EXHAUSTED` (8) | A quota or capacity limit is hit. |
| `FAILED_PRECONDITION` (9) | The system is not in a state this call allows; retrying without fixing that state will not help. |
| `ABORTED` (10) | A concurrency conflict, such as a failed transaction; retrying the whole operation may help. |
| `OUT_OF_RANGE` (11) | The call went past a valid range, such as reading past the end of a result set. |
| `UNIMPLEMENTED` (12) | The method is not implemented or not enabled on this server. |
| `INTERNAL` (13) | A serious internal invariant was broken. |
| `UNAVAILABLE` (14) | The service is down or unreachable, usually transient. Retry with backoff only when the call is safe to repeat. |
| `DATA_LOSS` (15) | Unrecoverable data loss or corruption. |
| `UNAUTHENTICATED` (16) | The call has no valid credentials. |

On the server, return a specific code with a message a person can read:

```go
import (
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

return nil, status.Error(codes.NotFound, "no user with that ID")
```

On the client, read the code from the error. Do not match on the message text, which can change:

```go
if st, ok := status.FromError(err); ok && st.Code() == codes.NotFound {
	// handle a missing user specifically
}
```

Retry `UNAVAILABLE` with bounded backoff (a growing wait between attempts, with a limit on attempts) only when the operation is safe to repeat, or when the API deduplicates repeats through an idempotency key. A status code alone does not establish that the server performed no work. Retry `DEADLINE_EXCEEDED` under the same condition, because the work may have completed. `INVALID_ARGUMENT`, `NOT_FOUND`, and `PERMISSION_DENIED` describe the request, not a temporary condition, so the same request fails the same way again.

## Secure Connections With TLS and mTLS

The lab so far sends everything in plain text, which is the `-plaintext` flag in every `grpcurl` command. Plain text is acceptable in a lab. A connection that crosses a network you do not control needs TLS (Transport Layer Security), which encrypts the connection and proves the server's identity with a certificate. gRPC uses the same certificates, chains, and trust stores as any HTTPS server, and [the TLS and Certificates Field Manual](/docs/tls_certificates/) covers them. This section shows how to wire them into a Go server and client. The TLS types come from `google.golang.org/grpc/credentials` and the standard `crypto/tls` and `crypto/x509` packages.

On the server, load a certificate and key and pass the credentials to `grpc.NewServer`:

```go
creds, err := credentials.NewServerTLSFromFile("server.crt", "server.key")
if err != nil {
	log.Fatalf("load TLS credentials: %v", err)
}
grpcServer := grpc.NewServer(grpc.Creds(creds))
```

On the client, when the server uses a certificate from a private certificate authority (CA), verify the server against that CA's certificate instead of the system trust store:

```go
creds, err := credentials.NewClientTLSFromFile("ca.crt", "")
if err != nil {
	log.Fatalf("load CA bundle: %v", err)
}
conn, err := grpc.NewClient("greeter.example.com:50051", grpc.WithTransportCredentials(creds))
```

The client checks that the server certificate's subject alternative name (SAN) matches the host name it dials, here `greeter.example.com`. If you dial an IP address or another name that the certificate does not list, the handshake fails.

Mutual TLS (mTLS) adds a certificate on the client side that the server verifies, so each end proves its identity to the other. [The mTLS and X.509 Field Manual](/docs/mtls_x509/) covers how to design the CA hierarchy and issue separate client and server certificates. Once you have them, the server loads its own certificate and the CA that signs client certificates, and requires a client certificate on every connection:

```go
serverCert, err := tls.LoadX509KeyPair("server.crt", "server.key")
if err != nil {
	log.Fatalf("load server key pair: %v", err)
}
caPEM, err := os.ReadFile("ca.crt")
if err != nil {
	log.Fatalf("read CA file: %v", err)
}
clientCAPool := x509.NewCertPool()
if !clientCAPool.AppendCertsFromPEM(caPEM) {
	log.Fatal("no CA certificates found in ca.crt")
}

tlsConfig := &tls.Config{
	Certificates: []tls.Certificate{serverCert},
	ClientAuth:   tls.RequireAndVerifyClientCert,
	ClientCAs:    clientCAPool,
}
grpcServer := grpc.NewServer(grpc.Creds(credentials.NewTLS(tlsConfig)))
```

The client presents its own certificate and trusts the CA that signed the server certificate. Build `caPool` the same way as `clientCAPool` above:

```go
clientCert, err := tls.LoadX509KeyPair("client.crt", "client.key")
if err != nil {
	log.Fatalf("load client key pair: %v", err)
}
tlsConfig := &tls.Config{
	Certificates: []tls.Certificate{clientCert},
	RootCAs:      caPool,
}
conn, err := grpc.NewClient("greeter.example.com:50051", grpc.WithTransportCredentials(credentials.NewTLS(tlsConfig)))
```

A client certificate proves which client connected, not what that client may call. Authorization, the decision about what an authenticated caller may do, is a separate step. Your handler or an interceptor (a function that runs around every call, like HTTP middleware) makes that decision from the identity in the verified certificate. Do not treat a successful mTLS handshake as permission to call everything.

When you turn on TLS, update the health checks too. The Kubernetes `grpc` probe connects in plain text, so it fails against a server that accepts only TLS. [Report Health to Probes and Load Balancers](#report-health-to-probes-and-load-balancers) lists the options.

## Report Health to Probes and Load Balancers

The deploy section registered the gRPC Health Checking Protocol, and the probes in Compose and Kubernetes depend on it. The protocol is a small service that any gRPC server can expose under the fixed name `grpc.health.v1.Health`. A caller, a load balancer, or an orchestrator asks it whether the server, or one service on it, is ready for traffic:

```proto
service Health {
  rpc Check(HealthCheckRequest) returns (HealthCheckResponse);
  rpc Watch(HealthCheckRequest) returns (stream HealthCheckResponse);
}
```

`Check` answers once with `SERVING` or `NOT_SERVING`, or fails with the status code `NOT_FOUND` if no status was set for that service name. `Watch` streams each status change instead, so the caller does not need to poll, and it reports `SERVICE_UNKNOWN` for a name with no status. The empty string is a reserved service name for the server's overall status. That is the status `main.go` sets and the status Kubernetes checks in the deploy section.

The deploy manifest points both probes at the overall status, so changing another service's status affects neither probe, and setting the overall status to `NOT_SERVING` fails liveness as well as readiness. To let readiness follow a dependency without restarting the process, give the service its own status. Set it in `main.go` beside the overall status, and change it as that service's dependencies change:

```go
healthServer.SetServingStatus("greeter.v1.Greeter", healthpb.HealthCheckResponse_SERVING)
```

Then point only the readiness probe at that service name in the Deployment, and leave the liveness probe on the overall status:

```yaml
          readinessProbe:
            grpc:
              port: 50051
              service: greeter.v1.Greeter
            initialDelaySeconds: 2
```

Set `greeter.v1.Greeter` to `NOT_SERVING` when a dependency it needs is down, such as a database pool with no live connections. Kubernetes then removes the Pod from the Service's endpoints, and the process keeps running so it can recover. Keep the overall status for whether this process itself can recover, and do not mark it unhealthy merely because a remote dependency is down. Do not change the status for every short error; each change moves traffic, and frequent changes cause more disruption than the errors.

Three ways exist to run the check:

- **The Kubernetes `grpc` probe**, stable since Kubernetes v1.27, calls `Check` with no extra binary in the container. That is why the manifest in the deploy section needed only the port. It connects in plain text. Kubernetes v1.37 adds `mode: TLS` under `grpc` as an alpha feature behind the `GRPCContainerProbeTLS` feature gate, and in that mode the kubelet does not verify the server certificate.
- **[`grpc-health-probe`](https://github.com/grpc-ecosystem/grpc-health-probe)** is a small command-line program that calls the same protocol. The Compose health check uses it. It also works on a cluster without the native probe, and against a TLS server with its `-tls`, `-tls-ca-cert`, `-tls-client-cert`, and `-tls-client-key` flags, run as an `exec` probe.
- **`grpcurl`** calls `grpc.health.v1.Health/Check` by hand, which is how you debug a failing probe. [Failure Modes and Fixes](#the-health-probe-fails-but-calls-to-the-service-work) shows the command.

A TCP connection check alone proves only that the port accepts connections. An HTTP health endpoint can report application readiness if you implement that logic; the gRPC health protocol gives gRPC-aware clients and probes a standard interface for the same answer.

## Inspect a Server With Reflection and `grpcurl`

When a call fails, you often need to see what a server exposes without its `.proto` file at hand. Server reflection gives you that: a client asks a running server which services, methods, and message types it has. `main.go` turned it on with one call, `reflection.Register(grpcServer)`. That call registers both the current `grpc.reflection.v1` service and the older `grpc.reflection.v1alpha` service, which some clients still use.

[`grpcurl`](https://github.com/fullstorydev/grpcurl) is a command-line gRPC client that works like `curl` does for HTTP. It uses reflection, or a `.proto` file when reflection is off, to build and send a call without generated code. The `-plaintext` flag connects without TLS, as in the lab.

List the services a server exposes:

```console
$ grpcurl -plaintext 127.0.0.1:50051 list
```

List one service's methods:

```console
$ grpcurl -plaintext 127.0.0.1:50051 list greeter.v1.Greeter
```

Describe a message type, including its field numbers and types:

```console
$ grpcurl -plaintext 127.0.0.1:50051 describe greeter.v1.HelloReply
```

Call a method with a JSON request body. This is the same call the deploy section used to prove the service works:

```console
$ grpcurl -plaintext -d '{"name": "world"}' 127.0.0.1:50051 greeter.v1.Greeter/SayHello
```

When reflection is off, give `grpcurl` the `.proto` file with `-proto`:

```console
$ grpcurl -plaintext -proto greeter.proto -d '{"name": "world"}' 127.0.0.1:50051 greeter.v1.Greeter/SayHello
```

Against a server with TLS, drop `-plaintext` and add `-cacert ca.crt`. Against a server that requires mTLS, also add `-cert client.crt -key client.key`.

Reflection also gives anyone who can reach the port a full map of your API, including message fields they could not otherwise guess. Leave it on in a lab and in internal environments where that exposure is acceptable. Turn it off, or serve it only on a separate debug listener, on any server that clients outside your trust boundary can reach.

## Spread Load Across Replicas

The deploy section runs two replicas behind one Service, and you expect calls to reach both. With gRPC, they often do not. A channel keeps its HTTP/2 connection open and sends every call over it, instead of opening a new connection per call. A Layer 4 load balancer, one that works with TCP or UDP connections and does not read the requests inside them, picks a backend once, when the connection opens. From then on, every call on that channel goes to the same backend, however many replicas exist.

A Kubernetes Service with no service mesh balances this way: it picks a pod per connection, not per call. For example, if three clients each open one channel to a Service with five pods, at most three pods receive any traffic. When many clients connect and reconnect, the spread is often even enough. When a few clients hold long-lived channels, measure the requests each pod receives before you assume the load is even.

Two fixes exist:

- **A Layer 7 proxy.** A Layer 7 (HTTP-aware) proxy ends the client's HTTP/2 connection itself and picks a backend for each call. [The Envoy Field Manual](/docs/envoy/) covers Envoy, which is the most common proxy in front of gRPC. [The nginx Field Manual](/docs/nginx/) covers nginx, which can also proxy gRPC with the `grpc_pass` directive since nginx 1.13.10. A service mesh sidecar or an ingress controller that proxies HTTP/2 does the same job inside a cluster. Use this fix when you do not control the clients.
- **Client-side load balancing.** The client resolves every backend address itself and spreads calls across them. This needs no proxy, but every client must be configured, so it suits calls between services you control.

For client-side load balancing in Kubernetes, the client needs the address of every pod, not one Service address. A headless Service, one with `clusterIP: None`, makes DNS return every ready pod's IP address. Add a second Service with the same selector and port to `greeter.yaml`:

```yaml
---
apiVersion: v1
kind: Service
metadata:
  name: greeter-headless
  namespace: pfm-grpc
spec:
  clusterIP: None
  selector:
    app: greeter
  ports:
    - port: 50051
      targetPort: 50051
```

Apply the file again with `kubectl apply -f greeter.yaml`. Then tell the client to dial the headless Service with the `dns:///` scheme and use the `round_robin` policy, which opens a connection to each address and rotates calls across them:

```go
conn, err := grpc.NewClient(
	"dns:///greeter-headless.pfm-grpc.svc.cluster.local:50051",
	grpc.WithTransportCredentials(insecure.NewCredentials()),
	grpc.WithDefaultServiceConfig(`{"loadBalancingConfig": [{"round_robin":{}}]}`),
)
```

The client looks up DNS again when a connection drops, not on a timer, so it can miss pods that start later. To make clients look up DNS regularly, set `MaxConnectionAge` on the server with `grpc.KeepaliveParams(keepalive.ServerParameters{MaxConnectionAge: 5 * time.Minute})`. The server then closes each connection after that age, and the client reconnects and finds new pods.

## Failure Modes and Fixes

Each entry below is named by what you see. Most entries start with `grpcurl`, because a direct call separates a server problem from a client or network problem.

### `protoc` Says a Plugin Is Not Found

Symptom: `protoc` fails with `protoc-gen-go: program not found or is not executable` (or the same for `protoc-gen-go-grpc`). Cause: `go install` put the plugins in `$(go env GOPATH)/bin`, and that directory is not on your `PATH`. Print the directory:

```console
$ go env GOPATH
```

Add its `bin` subdirectory to `PATH` in your shell profile, open a new shell, and run `protoc` again. If the directory has no `protoc-gen-go` file, run the `go install` command from [Define a Service With Protocol Buffers](#define-a-service-with-protocol-buffers) again.

### Calls Fail With `DEADLINE_EXCEEDED`

Symptom: calls are slow and uneven, or they fail with `DEADLINE_EXCEEDED` only after the full deadline passes. Likely causes, most likely first: the server is overloaded and requests wait in a queue; a call the server makes to another service has no deadline and runs without limit; or the network path drops packets instead of refusing the connection. Call the server directly with `grpcurl` and time the call:

```console
$ time grpcurl -plaintext -d '{"name": "world"}' <host>:50051 greeter.v1.Greeter/SayHello
```

If the direct call is fast, the delay is between the client and the server: check proxies, DNS, and the network path. If the direct call is slow too, check the server's CPU and memory, and check that every call the server makes passes on its `ctx`.

### Calls Fail With `UNAVAILABLE` Right Away

Symptom: calls fail with `UNAVAILABLE` at once instead of after a wait. Likely causes: the server is not listening on the port; the Kubernetes Service has no ready pods behind it; a proxy refused the connection; or one side uses TLS and the other uses plain text. List the pods behind the Service and whether each one is ready:

```console
$ kubectl describe endpointslices -n pfm-grpc -l kubernetes.io/service-name=greeter
```

Each pod the Service selects appears under `Endpoints` with `Ready: true` or `Ready: false`. If every entry shows `Ready: false`, every pod fails its readiness probe: check `kubectl get pods -n pfm-grpc` and the probe's port. `Endpoints: <none>` means the Service selector matches no pods: compare the selector with the pod labels. If some entries show `Ready: true`, the Service is fine; look at the error text instead. A message about the server preface, or `first record does not look like a TLS handshake`, means a TLS mismatch: a plain-text client is talking to a TLS server, or a TLS client is talking to a plain-text server. Match the client credentials to the server.

### `grpcurl` Works, but the Application Fails the TLS Handshake

Symptom: `grpcurl` with TLS flags succeeds against the server, but the application fails with a TLS handshake error. Likely causes: the client trusts a different CA than the one that signed the server certificate; the server certificate's SAN does not match the address the client dials; or the client sends no client certificate to a server that requires mTLS. Run `grpcurl` with the exact files the application uses, against the exact address it dials:

```console
$ grpcurl -cacert ca.crt -cert client.crt -key client.key <host>:50051 list
```

If this succeeds, the server and the files are correct, and the problem is in how the application loads them. If it fails, the message names the cause: a SAN mismatch, an unknown authority, or a missing client certificate.

### `grpcurl` Says the Server Does Not Support Reflection

Symptom: `grpcurl list` fails with `server does not support the reflection API`, but a call with `-proto greeter.proto` works. Cause: the server did not call `reflection.Register`, or it registered only one reflection version and the client uses the other. Confirm the result with a plain `list`:

```console
$ grpcurl -plaintext <host>:50051 list
```

If the server should expose reflection, add `reflection.Register(grpcServer)`, which registers both versions, and redeploy. On a server that leaves reflection off on purpose, this error is expected: use `-proto` instead.

### The Health Probe Fails, but Calls to the Service Work

Symptom: Kubernetes restarts the container after failed liveness probes, or a readiness probe keeps the pod out of the Service, or Compose marks the container unhealthy, but a manual call to the service succeeds. Likely causes: no health status was set for the name the probe checks; the probe checks a service name that was never registered; the server accepts only TLS and the probe connects in plain text; or, in Compose, the probe binary is missing from the image. Check the status for the exact name the probe uses:

```console
$ grpcurl -plaintext <host>:50051 grpc.health.v1.Health/Check
```

With no `-d`, the call checks the server's overall status. Add `-d '{"service": "<name>"}'` to check one service. A `NOT_FOUND` error means no status was set for that name: set it with `SetServingStatus`, or point the probe at the overall status. If this call fails only because the server requires TLS, use one of the TLS options in [Report Health to Probes and Load Balancers](#report-health-to-probes-and-load-balancers).

### All Traffic Lands on One Pod

Symptom: one replica is busy and the others are idle, even though all of them are ready. Cause: the clients hold long-lived channels, and the Service picked one pod per connection. Compare CPU use across the pods. This command needs the metrics-server add-on in the cluster:

```console
$ kubectl top pods -n pfm-grpc
```

If one pod does most of the work, add a Layer 7 proxy or client-side load balancing as [Spread Load Across Replicas](#spread-load-across-replicas) describes. Restarting the clients only moves the connections to other pods at random; it does not fix the cause.

### Calls Fail With `RESOURCE_EXHAUSTED: received message larger than max`

Symptom: small calls work, but large requests or replies fail with `RESOURCE_EXHAUSTED` and `grpc: received message larger than max (<size> vs. 4194304)`. Cause: grpc-go limits each received message to 4 MiB (4194304 bytes) by default, on both the server and the client. The side that reports the error is the side whose limit was hit. The better fix is to send large data as a stream of smaller messages, as `SayHelloStream` does. If one large message is required, raise the limit on the receiving side: on the server with `grpc.MaxRecvMsgSize(<bytes>)` passed to `grpc.NewServer`, or on the client with `grpc.WithDefaultCallOptions(grpc.MaxCallRecvMsgSize(<bytes>))` passed to `grpc.NewClient`.

## Quick Reference

These are the commands and values from the body of the manual that you return to most often.

| Task | Command |
| --- | --- |
| Compiler version | `protoc --version` |
| Generate Go code | `protoc --go_out=. --go_opt=module=<module-path> --go-grpc_out=. --go-grpc_opt=module=<module-path> <file>.proto` |
| Install `grpcurl` | `go install github.com/fullstorydev/grpcurl/cmd/grpcurl@v1.9.4` |
| List services (reflection) | `grpcurl -plaintext <host:port> list` |
| List methods on a service | `grpcurl -plaintext <host:port> list <package.Service>` |
| Describe a message type | `grpcurl -plaintext <host:port> describe <package.Message>` |
| Call a unary method | `grpcurl -plaintext -d '<json>' <host:port> <package.Service>/<Method>` |
| Call without reflection | `grpcurl -plaintext -proto <file>.proto -d '<json>' <host:port> <package.Service>/<Method>` |
| Call with TLS and a CA bundle | `grpcurl -cacert <ca.crt> <host:port> list` |
| Call with mTLS | `grpcurl -cacert <ca.crt> -cert <client.crt> -key <client.key> <host:port> list` |
| Check overall health | `grpcurl -plaintext <host:port> grpc.health.v1.Health/Check` |
| Check one service's health | `grpcurl -plaintext -d '{"service": "<name>"}' <host:port> grpc.health.v1.Health/Check` |
| Check health without `grpcurl` | `grpc-health-probe -addr=<host:port>` |
| Show pods behind a Service and their readiness | `kubectl describe endpointslices -n <namespace> -l kubernetes.io/service-name=<service>` |

| Status code | Retry it by default? |
| --- | --- |
| `UNAVAILABLE` | With bounded backoff, only for calls known to be safe to repeat |
| `DEADLINE_EXCEEDED` | Only for calls known to be safe to repeat |
| `INVALID_ARGUMENT`, `NOT_FOUND`, `PERMISSION_DENIED`, `UNAUTHENTICATED` | No, fix the request or credentials first |
| `FAILED_PRECONDITION` | No, fix the server-side state first |
| `ABORTED` | Often, retry the whole operation, not the same call |

| Setting | Value |
| --- | --- |
| Kubernetes native gRPC probe field | Stable since Kubernetes v1.27, plain text only by default |
| gRPC probe over TLS (`mode: TLS`) | Alpha in Kubernetes v1.37, `GRPCContainerProbeTLS` feature gate, no certificate verification |
| Reflection services registered by `reflection.Register` | `grpc.reflection.v1` and `grpc.reflection.v1alpha` |
| Default health status key | Empty string (`""`), the server's overall status |
| grpc-go default maximum received message size | 4 MiB (4194304 bytes) |
| Round-robin client policy | `{"loadBalancingConfig": [{"round_robin":{}}]}` with a `dns:///` target |
| nginx gRPC proxying (`grpc_pass`) | Available since nginx 1.13.10 |

## Sources

- [gRPC core concepts, architecture and lifecycle](https://grpc.io/docs/what-is-grpc/core-concepts/): the four call types, channels and deadlines.
- [gRPC status codes](https://grpc.io/docs/guides/status-codes/): the full code table and which codes application code versus the library itself returns.
- [gRPC Health Checking Protocol](https://github.com/grpc/grpc/blob/master/doc/health-checking.md): the `grpc.health.v1.Health` service definition and status semantics.
- [gRPC Server Reflection Protocol](https://github.com/grpc/grpc/blob/master/doc/server-reflection.md): the reflection service and the v1 and v1alpha versions.
- [Protocol Buffers releases](https://github.com/protocolbuffers/protobuf/releases): `protoc` versions and release dates.
- [Protocol Buffers Editions overview](https://protobuf.dev/editions/overview/): how Editions coexists with existing proto3 syntax files.
- [Protocol Buffers version support](https://protobuf.dev/support/version-support/): the minimum `protoc` release for each edition.
- [Go generated code guide](https://protobuf.dev/reference/go/go-generated/): the `paths` and `module` output options for `protoc-gen-go`.
- [grpc-go releases](https://github.com/grpc/grpc-go/releases): the Go implementation's version and release notes.
- [protoc-gen-go-grpc on pkg.go.dev](https://pkg.go.dev/google.golang.org/grpc/cmd/protoc-gen-go-grpc?tab=versions): the Go gRPC code generator's version history.
- [grpcurl](https://github.com/fullstorydev/grpcurl): the reflection-based CLI client used throughout this manual, its install command and its container image.
- [grpc-health-probe](https://github.com/grpc-ecosystem/grpc-health-probe): the external health-check binary, its TLS flags and its static build settings.
- [Distroless container images](https://github.com/GoogleContainerTools/distroless): the `nonroot` image variants and their numeric user ID, 65532.
- [Kubernetes Pod lifecycle: liveness, readiness and startup probes](https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/#types-of-probe): the `grpc` probe field and its GA status.
- [Configure liveness, readiness and startup probes](https://kubernetes.io/docs/tasks/configure-pod-container/configure-liveness-readiness-startup-probes/): the plain-text default of the gRPC probe and the alpha `mode: TLS` field.
- [Kubernetes EndpointSlices](https://kubernetes.io/docs/concepts/services-networking/endpoint-slices/): how a Service lists its pods and their `ready` condition, which replaces the deprecated Endpoints API.
- [KEP-2727: gRPC probes](https://kep.k8s.io/2727): the enhancement proposal and graduation history for the native Kubernetes gRPC probe.
