---
title: "gRPC Field Manual"
description: "Define gRPC services with Protocol Buffers, use all four call types, set deadlines and read status codes, secure connections with TLS and mTLS, and deploy a sample service with health checks behind a proxy."
sidebar:
  label: "gRPC"
  order: 27
---

Download the [gRPC PDF](/field-manuals/grpc.pdf) for offline use, the [EPUB](/field-manuals/epub/grpc.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#grpc-field-manual).

## About This Manual

This manual covers gRPC from a platform engineer's side of the fence: writing a service definition in Protocol Buffers, generating code, using the four call types, setting deadlines, reading status codes, enabling TLS and mutual TLS, adding health checking and reflection, and deploying a sample service with the probes and proxy settings it needs in production. It leaves out the full API of any one client library beyond the pinned example, HTTP to gRPC transcoding (gRPC-Gateway and similar tools), and service mesh traffic management, which belongs to [the Istio Field Manual](/docs/istio/). Read [the Networking Field Manual](/docs/networking/) first for TCP and DNS basics, and [the TLS and Certificates Field Manual](/docs/tls_certificates/) before the TLS section here. [The mTLS and X.509 Field Manual](/docs/mtls_x509/) and [the nginx Field Manual](/docs/nginx/) cover certificate design and reverse proxy configuration this manual only summarizes. You need Go, Docker, and a Kubernetes lab cluster for the deploy section.

gRPC is a Cloud Native Computing Foundation (CNCF) project at the **Incubating** maturity level, verified on cncf.io on 2026-12-12. It was written against **protoc 37.0** (released 2026-12-09), **grpc-go v1.86.0** (released 2026-12-11), **protoc-gen-go v1.36.12**, **protoc-gen-go-grpc v1.6.2**, **grpcurl v1.9.4**, and **Go 1.27.5**. The Kubernetes manifests assume Kubernetes v1.37, the version [the Kubernetes Field Manual](/docs/kubernetes/) is written against. Every version, command, and API shown was checked against the official gRPC, Protocol Buffers, and Kubernetes documentation on 2026-12-12. The `$` is the shell prompt; do not type it. Replace angle-bracketed placeholders.

## What It Is

gRPC is a remote procedure call (RPC) framework: instead of a client assembling an HTTP request and parsing a response body, it calls a method on a local-looking object, and a generated **stub** sends that call to a server over the network and returns the result. You write what the service does once, in a `.proto` file, and generate client and server code for it in whatever languages you need.

The `.proto` file uses **Protocol Buffers** (protobuf), a binary serialization format and an interface definition language, both from Google. A `.proto` file declares **messages** (typed, numbered fields) and **services** (methods that take one message and return another). The `protoc` compiler reads that file and, with a language-specific plugin, generates the message types, a server interface you implement, and a client stub, all from the same source of truth. Because every field is numbered and typed, and gRPC runs over HTTP/2, a server can add a field or a method without breaking clients that do not know about it yet, which matters most at the boundary between services owned by different teams.

Take a minimal example: a `Greeter` service with one method, `SayHello`, that takes a name and returns a greeting. The `.proto` file is the contract; the generated Go, Python, or Java code on each side is that contract made callable. The rest of this manual builds on exactly that example, adding the other three call shapes, security, health checks, and deployment.

gRPC fits a platform as the call convention between your own services, most often inside a cluster where every caller and callee are services you or a partner team control. It is a poor fit for a public API consumed by arbitrary web clients, which still expect plain HTTP and JSON; gRPC-Web and gRPC-Gateway exist to bridge that gap but are out of scope here.

## Define a Service With Protocol Buffers

Before you can deploy anything, you need a `.proto` file and the tools to turn it into code. Create a scratch directory and work inside it for the rest of this manual.

Install `protoc` from the official release for your platform; the download pattern is `https://github.com/protocolbuffers/protobuf/releases/download/v37.0/protoc-37.0-linux-x86_64.zip`, with other platform archives alongside it. Extract the archive and put `bin/protoc` on your `PATH`.

Confirm the compiler version:

```console
$ protoc --version
```

Install the two Go plugins `protoc` calls to generate Go code, pinned to the versions this manual was checked against:

```console
$ go install google.golang.org/protobuf/cmd/protoc-gen-go@v1.36.12 google.golang.org/grpc/cmd/protoc-gen-go-grpc@v1.6.2
```

Both binaries land in `$(go env GOPATH)/bin`; add that directory to `PATH` if `protoc` reports it cannot find them.

Save this as `greeter.proto`. It declares all four method shapes this manual covers, even though the deploy section below only calls the first one:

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

`syntax = "proto3"` names the message syntax version. Protocol Buffers Editions, introduced in protoc 36, is a newer way to configure message behavior field by field, but it coexists with proto3: a `.proto` file that declares proto3 syntax compiles unchanged on current `protoc` releases, and this manual uses proto3 because it is what most services and documentation use today. The number after each field (`= 1`) is its position on the wire, not a default value; never reuse a field number once a message has shipped, even after removing the field, or a future field can collide with data an old client still sends.

Generate the Go types and the service interfaces:

```console
$ protoc --go_out=. --go_opt=paths=source_relative --go-grpc_out=. --go-grpc_opt=paths=source_relative greeter.proto
```

This writes `greeter.pb.go` (the message types) and `greeter_grpc.pb.go` (the `GreeterServer` interface you implement and the `GreeterClient` stub) next to the source file. Commit the `.proto` file and treat the generated files as build output, regenerated by anyone who builds the service; do not hand-edit them.

## Deploy a Sample gRPC Service

Of the three deployment methods this series covers, Kubernetes with Helm, Kubernetes with plain manifests, or Docker Compose, Helm does not apply: Helm installs a chart for an existing, published piece of software, and the subject of this section is a small service you write and build yourself, not a project with a chart to attach to. If you later package your own gRPC service for other teams to install, [the Helm Field Manual](/docs/helm/) covers writing that chart. Kubernetes manifests and Docker Compose both apply, because both run a container you build from the code above.

This server implements all four `Greeter` methods, registers the gRPC health service, and turns on reflection for local debugging. Save it as `main.go`, alongside a `go.mod` that requires `google.golang.org/grpc v1.86.0`, `google.golang.org/protobuf v1.36.12`, and the generated `greeterv1` package from the previous section:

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

The empty string passed to `SetServingStatus` sets the server's overall status, the one a caller gets by checking health with no service name. [Health Checking](#health-checking) covers per-service status and the `Watch` call this manual does not use.

### With Docker Compose

Compose has no gRPC-aware health check, so the image needs a small probe binary alongside the server. Build both into one image:

```dockerfile
FROM golang:1.27.5 AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 go build -o /out/greeter-server .

FROM golang:1.27.5 AS probe
RUN go install github.com/grpc-ecosystem/grpc-health-probe@v0.4.53

FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=build /out/greeter-server /greeter-server
COPY --from=probe /go/bin/grpc-health-probe /grpc-health-probe
EXPOSE 50051
USER nonroot:nonroot
ENTRYPOINT ["/greeter-server"]
```

Build and tag the image:

```console
$ docker build -t registry.example.test/greeter-server:1.0.0 .
```

Save this as `compose.yaml`, with the pinned tag you just built and a healthcheck that calls the probe binary baked into the image:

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

Start the stack and confirm it reports healthy, not only running:

```console
$ docker compose up -d && docker compose ps
```

Call the unary method with `grpcurl`, covered fully in [Reflection and grpcurl](#reflection-and-grpcurl):

```console
$ grpcurl -plaintext -d '{"name": "world"}' 127.0.0.1:50051 greeter.v1.Greeter/SayHello
```

### On Kubernetes With Manifests

Kubernetes since v1.27 reads gRPC health status directly, so the manifest needs no probe binary at all; the kubelet dials the port and speaks the health protocol itself. Save this as `greeter.yaml`:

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

The `grpc` probe field checks the server's own overall status (the empty-string entry `main.go` sets to `SERVING`); add a `service:` field under `grpc` to check one registered service by name instead. Apply the manifest:

```console
$ kubectl apply -f greeter.yaml
```

Confirm both replicas become ready:

```console
$ kubectl get pods -n pfm-grpc
```

Call the service from a pod inside the cluster, since the Service has no external address yet:

```console
$ kubectl run -n pfm-grpc grpcurl --rm -it --image=fullstorydev/grpcurl:v1.9.4 --restart=Never -- -plaintext -d '{"name": "world"}' greeter.pfm-grpc.svc.cluster.local:50051 greeter.v1.Greeter/SayHello
```

This lab exposes the service in plain text on the cluster network for clarity. For anything beyond a lab, put TLS on the connection as [Securing Connections With TLS and mTLS](#securing-connections-with-tls-and-mtls) describes, source certificates and any API keys through [the Secrets manual](/docs/secrets/) rather than baking them into the image, and read [Load Balancing Behind a Proxy](#load-balancing-behind-a-proxy) before you put a proxy in front of more than one replica.

## The Four Call Types

The `.proto` file above already declares all four shapes gRPC supports; the `stream` keyword on either side of the arrow is the only thing that changes.

| Call type | Client sends | Server sends | Example in `greeter.proto` |
| --- | --- | --- | --- |
| Unary | One message | One message | `SayHello` |
| Server streaming | One message | A stream of messages | `SayHelloStream` |
| Client streaming | A stream of messages | One message | `SayHelloClientStream` |
| Bidirectional streaming | A stream of messages | A stream of messages | `SayHelloBidi` |

Unary is a normal request and response, and most services use it for most methods. Server streaming suits a server that has more to say than fits in one reply, such as progress updates or a result set too large to buffer; the server calls `stream.Send` as many times as it wants and returns to end the stream. Client streaming suits a client that is still producing data, such as an upload; the server reads with `stream.Recv` until it sees `io.EOF`, then sends one final reply with `stream.SendAndClose`. Bidirectional streaming runs both directions over one connection at once, independent of each other, which fits a chat-shaped or negotiation-shaped protocol but is the hardest of the four to reason about: nothing orders the two directions relative to each other except what your messages say.

All four run on a single HTTP/2 connection reused across many calls, called a **channel** in gRPC terms. Opening a channel is relatively expensive; reuse one channel per target for the life of your process rather than opening one per call. [Load Balancing Behind a Proxy](#load-balancing-behind-a-proxy) covers what that reuse means for spreading load across replicas.

## Deadlines and Cancellation

Every gRPC call should carry a **deadline**, an absolute point in time by which the call must finish, after which the client gives up and the server, if it notices in time, stops doing work nobody is waiting for. A deadline is not the same as a timeout: a timeout is a duration you set once; a deadline is the point in time that duration produces, and it keeps counting down as a call passes through other calls it makes in turn.

In Go, a deadline rides on the standard `context.Context` your call already takes:

```go
ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
defer cancel()

reply, err := client.SayHello(ctx, &greeterv1.HelloRequest{Name: "world"})
```

`cancel` releases resources tied to the context even when the call finishes early; calling it is mandatory, which is why `defer` is almost always the right place for it. If `SayHello` itself calls another gRPC service, pass the same (or a shorter) context along, and the deadline propagates with it: a chain of three services sharing one two-second deadline has two seconds total, not two seconds each. Set the deadline where the call originates, from a real budget for the whole chain, not a guess copied into every service.

Cancellation works the same path in the other direction: canceling the context stops the call client-side immediately, and the server's `ctx.Err()` returns `context.Canceled` the next time it checks, if it checks. A handler that does only one blocking call and returns needs no explicit check; a handler with a loop or heavy work should check `ctx.Err()` or select on `ctx.Done()` periodically, or it keeps running after the client has stopped listening.

## Status Codes and Errors

A gRPC call does not return an HTTP status code; it returns one of a fixed set of gRPC status codes, sent in the HTTP/2 trailers after the response body. Returning a plain Go `error` from a handler sends `UNKNOWN`; return a `status.Error` to choose the code that tells the caller what actually happened.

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
| `UNAVAILABLE` (14) | The service is down or unreachable, usually transient and safe to retry with backoff. |
| `DATA_LOSS` (15) | Unrecoverable data loss or corruption. |
| `UNAUTHENTICATED` (16) | The call has no valid credentials. |

Return a specific code with a human-readable message:

```go
import (
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

return nil, status.Error(codes.NotFound, "no user with that ID")
```

On the client, unwrap the error to read the code rather than matching on its text:

```go
if st, ok := status.FromError(err); ok && st.Code() == codes.NotFound {
    // handle a missing user specifically
}
```

Treat only `UNAVAILABLE`, and `DEADLINE_EXCEEDED` for calls you know are safe to repeat, as retryable by default; `INVALID_ARGUMENT`, `NOT_FOUND`, and `PERMISSION_DENIED` describe the request, not a transient condition, and retrying them unchanged repeats the same failure.

## Securing Connections With TLS and mTLS

A gRPC connection is HTTP/2, so the TLS fundamentals, certificates, chains, and trust stores, are the same ones [the TLS and Certificates Field Manual](/docs/tls_certificates/) covers; this section is only about wiring them into a gRPC server and client. Plain text, the `-plaintext` flag used in the deploy section above, is a lab convenience; a connection that crosses a network boundary you do not control needs TLS.

On the server, load a certificate and key and pass the resulting credentials to `grpc.NewServer`:

```go
creds, err := credentials.NewServerTLSFromFile("server.crt", "server.key")
if err != nil {
    log.Fatalf("load TLS credentials: %v", err)
}
grpcServer := grpc.NewServer(grpc.Creds(creds))
```

On the client, verify the server against a certificate authority (CA) bundle instead of trusting the system store, when the server uses a private CA:

```go
creds, err := credentials.NewClientTLSFromFile("ca.crt", "")
if err != nil {
    log.Fatalf("load CA bundle: %v", err)
}
conn, err := grpc.NewClient("greeter.example.com:50051", grpc.WithTransportCredentials(creds))
```

Mutual TLS (mTLS) adds a certificate on the client side that the server verifies, so both ends authenticate each other with certificates instead of the server alone proving its identity. [The mTLS and X.509 Field Manual](/docs/mtls_x509/) covers designing the certificate authority hierarchy and issuing separate client and server identities; once you have them, require a client certificate on the server with a standard `tls.Config`:

```go
tlsConfig := &tls.Config{
    Certificates: []tls.Certificate{serverCert},
    ClientAuth:   tls.RequireAndVerifyClientCert,
    ClientCAs:    clientCAPool,
}
grpcServer := grpc.NewServer(grpc.Creds(credentials.NewTLS(tlsConfig)))
```

A client's certificate proves which client it is, not what that client may call. Authorization, deciding what an authenticated caller may do, is a separate decision your service or an interceptor makes from the verified certificate's identity; do not treat a successful mTLS handshake alone as an access decision.

## Health Checking

[Deploy a Sample gRPC Service](#deploy-a-sample-grpc-service) registered the gRPC Health Checking Protocol, a small service any gRPC server can expose at the fixed name `grpc.health.v1.Health`, so a caller or an orchestrator can ask whether the server, or one service on it, is ready for traffic:

```proto
service Health {
  rpc Check(HealthCheckRequest) returns (HealthCheckResponse);
  rpc Watch(HealthCheckRequest) returns (stream HealthCheckResponse);
}
```

`Check` answers once with `SERVING`, `NOT_SERVING`, or `SERVICE_UNKNOWN` if nobody registered that name; `Watch` streams status changes instead of polling. The empty string is a reserved service name for the server's overall status, which is what `main.go` sets and what Kubernetes checked in the deploy section above. Register additional names, one per service that has its own readiness, and set each one's status independently as your server's own dependencies change:

```go
healthServer.SetServingStatus("greeter.v1.Greeter", healthpb.HealthCheckResponse_SERVING)
```

Flip a service to `NOT_SERVING` when a real dependency it needs is down, such as a database connection pool with no live connections, so a load balancer or Kubernetes stops sending it traffic without the process dying; flipping status for every transient blip only adds churn.

The native Kubernetes `grpc` probe field, stable since Kubernetes v1.27, calls `Check` directly with no extra binary in the container, which is why the manifest in the deploy section needed nothing beyond the port. Outside Kubernetes, or on an older cluster, [`grpc-health-probe`](https://github.com/grpc-ecosystem/grpc-health-probe) is a small CLI that calls the same protocol from a shell, which is what the Compose healthcheck in the deploy section used; a plain TCP or HTTP health check cannot tell a listening socket from a server that accepted the connection but cannot do any real work.

## Reflection and grpcurl

Server reflection lets a client ask a running server what services and messages it exposes, without having a copy of the `.proto` file. `main.go` turned it on with one call, `reflection.Register(grpcServer)`, which registers both the current `grpc.reflection.v1` service and the older `v1alpha` version some clients still expect.

[`grpcurl`](https://github.com/fullstorydev/grpcurl) is `curl` for gRPC: a command-line client that uses reflection, or a `.proto` file if reflection is off, to build and send a call without generated code. List the services a server exposes:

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

Call a method with a JSON request body, the same call the deploy section used to prove the service works:

```console
$ grpcurl -plaintext -d '{"name": "world"}' 127.0.0.1:50051 greeter.v1.Greeter/SayHello
```

Drop `-plaintext` and add `-cacert ca.crt` against a server with TLS enabled; add `-cert client.crt -key client.key` as well against a server that requires mTLS.

Reflection is a debugging convenience, and it also hands anyone who can reach the port a map of your API, including message fields they could not otherwise guess. Leave it on in a lab and in internal environments where that exposure is acceptable; turn it off, or restrict it to a debug-only listener, on anything reachable from outside your trust boundary.

## Load Balancing Behind a Proxy

A single gRPC channel is one HTTP/2 connection, and HTTP/2 multiplexes many calls over that one connection rather than opening a new one per call. That is good for overhead and bad for load balancing: a plain Layer 4 (TCP or UDP) load balancer picks a backend once, when the connection opens, and from then on every call on that channel goes to the same backend no matter how long it stays open or how many replicas exist behind the load balancer.

Two fixes exist, and they solve different problems. Client-side load balancing has the client itself resolve multiple server addresses and spread new calls or new connections across them; gRPC's built-in `round_robin` policy and the fuller xDS-based balancing some service meshes offer both work this way, but they require the client to cooperate and usually only suit calls between services you control. The more common fix for anything with a conventional reverse proxy in front of it is a Layer 7 (HTTP-aware) proxy that terminates HTTP/2 itself and picks a backend per request, not per connection; [Envoy](/docs/envoy/) was built around exactly this case and is the most common choice in front of gRPC. [nginx](/docs/nginx/) can also proxy gRPC, using `grpc_pass` and an HTTP/2 upstream, since nginx 1.13.10; check the version and the `grpc_pass` directive's requirements before relying on it for anything the deploy section above does not already prove with Kubernetes's own Service load balancing.

A Kubernetes Service, as used in the deploy section, load balances at the connection level the same way a plain Layer 4 proxy does unless something L7-aware sits in the data path, such as a service mesh sidecar or an ingress controller proxying HTTP/2. For a small number of long-lived replicas behind a Service with no mesh, this usually still spreads load adequately, because clients and connections churn enough on their own; for a service that holds very long-lived channels open from a small number of clients, measure the actual distribution across pods before assuming it is even, and add an L7-aware proxy if it is not.

## When It Breaks

### The Client Hangs Until the Deadline, Then Fails

Symptom: every call succeeds slowly and inconsistently, or fails only with `DEADLINE_EXCEEDED` after waiting the full deadline. Likely causes, in order: the server is overloaded and queuing requests behind others, a downstream call the server makes has no deadline of its own and can run unbounded, or a network path drops packets rather than refusing the connection outright. Call the server directly with `grpcurl` and time it:

```console
$ time grpcurl -plaintext -d '{"name": "world"}' <host>:50051 greeter.v1.Greeter/SayHello
```

If the direct call is fast, look between the client and server, not inside the server. If it is slow too, check the server's own CPU and the deadlines on any call it makes in turn.

### `UNAVAILABLE` Immediately, Not After Any Wait

Symptom: calls fail with `UNAVAILABLE` right away instead of timing out. Likely causes: the server process is not listening on the port, a Kubernetes Service has no ready endpoints, or a proxy between client and server rejected the TCP connection. Check for ready endpoints behind the Service:

```console
$ kubectl get endpoints -n pfm-grpc greeter
```

An empty list means every pod is failing its readiness probe or none are scheduled; check pod status and the probe's port before anything else.

### `grpcurl` Works, But a Real Client Fails on TLS

Symptom: `grpcurl -plaintext` against the same port, or `grpcurl` with the right flags, succeeds, but an application client fails with a TLS handshake error. Likely causes: the client trusts a different CA bundle than the one that signed the server certificate, the certificate's subject alternative name does not match the address the client dials, or the client sends no client certificate against a server that requires mTLS. Point `grpcurl` at the same failure with the client's own flags to isolate the client's configuration from the server's:

```console
$ grpcurl -cacert ca.crt -cert client.crt -key client.key <host>:50051 list
```

A clean `list` with the client's own certificate and the same CA bundle narrows the problem to the application's TLS configuration, not the server.

### Reflection Calls Fail With `UNIMPLEMENTED`

Symptom: `grpcurl` without a `.proto` file fails, listing or describing nothing, while a call with `-proto` or an explicit `-import-path` works. Cause: the server never called `reflection.Register`, or registered only one of the v1 and v1alpha reflection services while the client expects the other. Confirm reflection is exposed at all:

```console
$ grpcurl -plaintext <host>:50051 list
```

An `UNIMPLEMENTED` error here means add `reflection.Register(grpcServer)` to the server and redeploy; this is expected and correct on a server that intentionally leaves reflection off outside a lab.

### Health Probe Fails While `grpcurl` Still Gets a Reply

Symptom: Kubernetes restarts the pod on a failed liveness probe, or Compose marks the container unhealthy, even though a manual call to the service succeeds. Likely causes: the health server never had `SetServingStatus` called for the name the probe checks, the probe checks a specific service name that was never registered, or (in Compose) the probe binary is missing from the image. Check status directly for the exact name the probe uses:

```console
$ grpcurl -plaintext <host>:50051 grpc.health.v1.Health/Check
```

An empty request body checks the server's overall status; add `-d '{"service": "<name>"}'` to check one registered service. `SERVICE_UNKNOWN` means that name was never registered; register it or point the probe at the empty-string overall status instead.

## Quick Reference

| Task | Command |
| --- | --- |
| Compiler version | `protoc --version` |
| Generate Go code | `protoc --go_out=. --go_opt=paths=source_relative --go-grpc_out=. --go-grpc_opt=paths=source_relative <file>.proto` |
| List services (reflection) | `grpcurl -plaintext <host:port> list` |
| List methods on a service | `grpcurl -plaintext <host:port> list <package.Service>` |
| Describe a message type | `grpcurl -plaintext <host:port> describe <package.Message>` |
| Call a unary method | `grpcurl -plaintext -d '<json>' <host:port> <package.Service>/<Method>` |
| Call with TLS and a CA bundle | `grpcurl -cacert <ca.crt> <host:port> list` |
| Call with mTLS | `grpcurl -cacert <ca.crt> -cert <client.crt> -key <client.key> <host:port> list` |
| Check overall health | `grpcurl -plaintext <host:port> grpc.health.v1.Health/Check` |
| Check one service's health | `grpcurl -plaintext -d '{"service": "<name>"}' <host:port> grpc.health.v1.Health/Check` |

| Status code | Retry it by default? |
| --- | --- |
| `UNAVAILABLE` | Yes, with backoff |
| `DEADLINE_EXCEEDED` | Only for calls known to be safe to repeat |
| `INVALID_ARGUMENT`, `NOT_FOUND`, `PERMISSION_DENIED`, `UNAUTHENTICATED` | No, fix the request or credentials first |
| `FAILED_PRECONDITION` | No, fix the server-side state first |
| `ABORTED` | Often, the whole operation, not the same call |

| Setting | Value |
| --- | --- |
| Kubernetes native gRPC probe field | Stable since Kubernetes v1.27, no feature gate |
| Reflection services registered by `reflection.Register` | `grpc.reflection.v1` and `grpc.reflection.v1alpha` |
| Default health status key | Empty string (`""`), the server's overall status |
| nginx gRPC proxying (`grpc_pass`) | Available since nginx 1.13.10 |

## Sources

- [gRPC core concepts, architecture and lifecycle](https://grpc.io/docs/what-is-grpc/core-concepts/): the four call types, channels and deadlines.
- [gRPC status codes](https://grpc.io/docs/guides/status-codes/): the full code table and which codes application code versus the library itself returns.
- [gRPC Health Checking Protocol](https://github.com/grpc/grpc/blob/master/doc/health-checking.md): the `grpc.health.v1.Health` service definition and status semantics.
- [gRPC Server Reflection Protocol](https://github.com/grpc/grpc/blob/master/doc/server-reflection.md): the reflection service and the v1 and v1alpha versions.
- [Protocol Buffers releases](https://github.com/protocolbuffers/protobuf/releases): `protoc` versions and release dates.
- [Protocol Buffers Editions overview](https://protobuf.dev/editions/overview/): how Editions coexists with existing proto3 syntax files.
- [grpc-go releases](https://github.com/grpc/grpc-go/releases): the Go implementation's version and release notes.
- [protoc-gen-go-grpc on pkg.go.dev](https://pkg.go.dev/google.golang.org/grpc/cmd/protoc-gen-go-grpc?tab=versions): the Go gRPC code generator's version history.
- [grpcurl](https://github.com/fullstorydev/grpcurl): the reflection-based CLI client used throughout this manual.
- [grpc-health-probe](https://github.com/grpc-ecosystem/grpc-health-probe): the external health-check binary for containers without native gRPC probing.
- [Kubernetes Pod lifecycle: liveness, readiness and startup probes](https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/#types-of-probe): the `grpc` probe field and its GA status.
- [KEP-2727: gRPC probes](https://kep.k8s.io/2727): the enhancement proposal and graduation history for the native Kubernetes gRPC probe.
