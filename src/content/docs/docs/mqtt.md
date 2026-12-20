---
title: "MQTT Field Manual"
description: "Run an authenticated Mosquitto 2.1 broker: TLS, passwords and ACLs, QoS and retained messages, bridging a site to a hub, and the failures operators meet most."
sidebar:
  label: "MQTT"
  order: 94
---

Download the [MQTT PDF](/field-manuals/mqtt.pdf) for offline use, the [EPUB](/field-manuals/epub/mqtt.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#mqtt-field-manual).

## About This Manual

This manual covers MQTT from the broker operator's side: installing Mosquitto on a host or deploying it in a container or on Kubernetes, the few protocol ideas behind its settings, TLS, passwords and access control lists (ACLs, the rules that say which user may read or write which topics), bridging, monitoring, and the failures you meet most. It is for the engineer who runs the broker that devices connect to, not for firmware developers. You need a Debian or Ubuntu host (or a Docker or Kubernetes platform), plus a certificate authority (CA) certificate, a server certificate and a server key for TLS; [the TLS Certificates manual](/docs/tls_certificates/) shows how to make them, and [the Linux and systemd manual](/docs/linux_systemd/) covers managing the service. To build a secured broker on a host, read [Install Mosquitto on a Host](#install-mosquitto-on-a-host) and then [Quick Start: Require TLS, Passwords and ACLs](#quick-start-require-tls-passwords-and-acls). To run it in a container or on Kubernetes, go to [Deploy Mosquitto in a Container or on Kubernetes](#deploy-mosquitto-in-a-container-or-on-kubernetes). When something fails, go to [Failure Modes and Fixes](#failure-modes-and-fixes).

**Mosquitto** is the broker used throughout: a single small program with no clustering to operate, which makes it the common choice for one broker per site. The manual was written against **Mosquitto 2.1.4**, released 2026-11-17, and checked against the official Mosquitto documentation, the OASIS MQTT specifications and the official `eclipse-mosquitto` Docker Hub image on 2026-12-12. Distribution packages often carry an older 2.0 release; where 2.0 behaves differently, the text says so. The container and Kubernetes examples pin the image to the `2.1.4-alpine` tag.

## Purpose and Scope

MQTT is a small publish/subscribe protocol for unreliable networks and constrained devices, such as sensors and other IoT (Internet of Things) equipment. The OASIS standards body publishes it as versions 3.1.1 and 5.0. Every **client** holds one long-lived TCP connection to a **broker**, the server in the middle. The connection can be wrapped in TLS (Transport Layer Security, the same encryption HTTPS uses). Clients **publish** messages to named **topics** and **subscribe** to the topics they want. The broker matches each published message against the subscriptions and forwards a copy to every match. Publishers and subscribers never connect to each other.

Here is a concrete example. A temperature sensor publishes `21.5` to `site-a/sensor-1/readings` every ten seconds. A logger subscribed to `site-a/+/readings` receives the readings of every sensor at site A. A dashboard subscribed to `site-a/sensor-1/status` sees only that sensor's online state. To add a second logger, you add a subscription; the sensor does not change. The figure shows this example as a message path.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/mqtt-light.svg" alt="MQTT publish and subscribe through one broker. Every client keeps one TCP or TLS connection to the Mosquitto broker on port 8883, and clients never connect to each other. 1: sensor-1 publishes to site-a/sensor-1/readings and site-a/sensor-1/status, and sensor-2 publishes to site-a/sensor-2/readings. 2: the broker matches each message against the subscriptions and forwards a copy to every match. A logger subscribed to site-a/+/readings receives the readings of both sensors. A dashboard subscribed to site-a/sensor-1/status receives only that one topic." width="760" height="376" loading="lazy" />
  <img class="fig-d" src="/diagrams/mqtt-dark.svg" alt="" aria-hidden="true" width="760" height="376" loading="lazy" />
  <figcaption>The sensors never address the logger or the dashboard. The broker decides who gets each message by matching its topic against the subscriptions, so the wildcard subscription collects both sensors' readings.</figcaption>
</figure>

Many industrial and IoT devices speak only MQTT, so you often run an MQTT broker because the devices require one. This manual teaches you to run that broker well. Two other brokers you will meet are **EMQX**, a clustered broker with a management interface, and **HiveMQ**, a commercial broker with enterprise clustering. Both suit a site that needs more than one broker node.

## The Five Ideas Behind Every Setting

These five ideas explain the configuration and the failures in the rest of this manual.

- **Topics** are strings with levels separated by `/`. The broker creates a topic the first time a client uses it. Example: `site-a/sensor-1/status`.
- **Wildcards** work in subscriptions only, never in a publish. `+` matches exactly one level, and `#` matches that level and every level below it. Example: `site-a/+/readings` matches `site-a/sensor-1/readings` but not `site-a/sensor-1/raw/readings`; `site-a/#` matches both.
- **QoS (quality of service) is per hop.** QoS 0 is at most once, QoS 1 is at least once (duplicates possible), and QoS 2 is exactly once between one client and the broker. A message travels two hops, publisher to broker and broker to subscriber. End to end, it is only as strong as the weaker hop.
- **A retained message** is the broker's stored last value for a topic. The broker delivers it to each client when that client subscribes to the topic. Treat it as a one-slot key-value store, not a log.
- **Sessions** survive a disconnect when the client asks for a persistent session (clean session false in 3.1.1; a non-zero session expiry interval in 5.0). The broker then keeps the client's subscriptions and queues QoS 1 and 2 messages for it while it is offline.

MQTT 5.0 adds four features that 3.1.1 lacks:

- **Reason codes** on acknowledgments, so a refused publish can say why.
- **Message expiry**, so the broker drops a message that is too old to be useful.
- **Shared subscriptions** (`$share/<group>/<topic>`), which spread one topic's messages across a pool of workers.
- **Topic aliases**, which replace a repeated topic name with a short number on slow links.

Prefer 5.0 when every client on the system supports it.

## Install Mosquitto on a Host

This section installs the broker as a system service on Debian or Ubuntu. The version you install decides several defaults in this manual, so check it before you configure anything. Ubuntu 26.04 LTS ships Mosquitto 2.0.22 and Debian 13 ships 2.0.21. The Mosquitto project publishes current releases through its own Ubuntu PPA (personal package archive) and its own Debian repository.

On Ubuntu, add the project's PPA to get the current release. On Debian, follow the repository instructions on the [Mosquitto download page](https://mosquitto.org/download/) instead, or skip this step to install the distribution's 2.0 package:

```console
$ sudo apt-add-repository ppa:mosquitto-dev/mosquitto-ppa
```

Refresh the package lists:

```console
$ sudo apt-get update
```

Install the broker and the command-line clients. The `mosquitto` package contains the broker and `mosquitto_passwd`; `mosquitto-clients` contains `mosquitto_pub` and `mosquitto_sub`:

```console
$ sudo apt-get install mosquitto mosquitto-clients
```

Print the installed version. The first line of the help output names it, for example `mosquitto version 2.1.4`:

```console
$ mosquitto -h | head -n 1
```

The Debian and Ubuntu packages run the broker as the `mosquitto` user under the `mosquitto` systemd unit. The main file, `/etc/mosquitto/mosquitto.conf`, already sets `persistence true`, `persistence_location /var/lib/mosquitto/` and a log file. It then includes every `.conf` file in `/etc/mosquitto/conf.d/`. Put your settings in that directory and leave the main file alone.

The broker now runs, but with no listener configured it accepts only local, anonymous connections. Continue with [Quick Start: Require TLS, Passwords and ACLs](#quick-start-require-tls-passwords-and-acls) to open it to the network safely. The next section is for readers who run the broker in a container or on Kubernetes instead.

## Deploy Mosquitto in a Container or on Kubernetes

The apt package installs Mosquitto directly on a host. This section covers the other common ways to run the same broker: in a container with Docker Compose, or on Kubernetes with a Helm chart or with manifests you write yourself. Helm is a package manager for Kubernetes; [the Helm manual](/docs/helm/) covers it. All three methods use the official `eclipse-mosquitto` image that the Eclipse Foundation publishes on Docker Hub. [The Kubernetes manual](/docs/kubernetes/) and [the Docker manual](/docs/docker/) cover the platforms themselves; this section covers only what is specific to Mosquitto on them.

Three facts about the image shape every example below:

- **Paths.** The broker reads its configuration from `/mosquitto/config/mosquitto.conf`, stores persistent data in `/mosquitto/data` and writes logs to `/mosquitto/log`. The shipped 2.1 configuration listens on plain port 1883 with `allow_anonymous true` and also serves an unauthenticated HTTP dashboard on port 9883. Every example below replaces that configuration.
- **Tags.** Docker Hub has no plain `2.1.4` tag. The current release is published as `2.1.4-alpine`, the same build also tagged `latest`, `alpine`, `2.1-alpine` and `2`. Pin `2.1.4-alpine` everywhere, not a tag that moves to a new release.
- **User.** The image creates a `mosquitto` user and group at UID and GID 1883. Its Dockerfile has no `USER` instruction, so the entrypoint starts as root by default; the broker then drops to its configured runtime user (`user`, which defaults to `mosquitto`) during startup. Each method below sets the user to 1883 so the container never starts as root at all. The trade-off: an entrypoint that does not start as root cannot fix the data volume's ownership for you, so the volume must already be writable by UID 1883.

### Prepare the Password, ACL and Certificate Files

Every method needs a password file and an ACL file for two lab users: `sensor-01`, which publishes, and `consumer-01`, which reads. [Quick Start: Require TLS, Passwords and ACLs](#quick-start-require-tls-passwords-and-acls) explains these files in detail. You also need the CA certificate, broker certificate and broker key, named `ca.pem`, `broker.pem` and `broker.key` here.

The test commands in this section connect to the broker as `localhost` from inside the container or pod. The client checks that the name it connects to appears in the broker certificate, so the certificate must list `localhost` as a subject alternative name (SAN), next to the real hostname clients use. Otherwise the test fails with a TLS error. [The TLS Certificates manual](/docs/tls_certificates/) shows how to add SANs.

Create the password file with the first user. `-b` (batch mode) takes the password on the command line so the tool does not prompt, and `-c` creates the file:

```console
$ mosquitto_passwd -b -c passwd sensor-01 example-password
```

Add the second user:

```console
$ mosquitto_passwd -b passwd consumer-01 example-password
```

`mosquitto_passwd` ships in the `mosquitto` package, not in `mosquitto-clients`. If the machine you work on has no broker installed, run the same tool from the image instead. This example creates the file in the current directory, owned by your own user:

```console
$ docker run --rm --user "$(id -u):$(id -g)" -v "$PWD:/work" eclipse-mosquitto:2.1.4-alpine mosquitto_passwd -b -c /work/passwd sensor-01 example-password
```

To add `consumer-01` the same way, run the command again without `-c` and with the second username.

Save the matching ACL rules as a local file named `acl`:

```text
user sensor-01
topic write site-a/sensor-1/#

user consumer-01
topic read site-a/+/readings
topic read site-a/+/status
topic read $SYS/#
```

Keep `passwd`, `acl`, `ca.pem`, `broker.pem` and `broker.key` together in one local directory. The Kubernetes manifests and the Compose file below use these same files. The Helm chart manages credentials through its own Secret format instead, as its subsection explains.

### On Kubernetes With Helm

Choose Helm when you want the broker's install, upgrades and rollbacks managed like the rest of a cluster's workloads: as a versioned release instead of a set of files you track by hand. The Eclipse Foundation does not publish an official Mosquitto chart; neither Artifact Hub nor the `eclipse-mosquitto` GitHub organization lists one. Of the community charts on Artifact Hub, this section uses the [`mosquitto` chart from HelmForge](https://artifacthub.io/packages/helm/helmforge/mosquitto), because it uses the official image directly and has settings for TLS, password and ACL secrets.

Add the chart repository:

```console
$ helm repo add helmforge https://repo.helmforge.dev
```

Refresh it:

```console
$ helm repo update helmforge
```

Create the namespace first, so the Secrets below have a place to go:

```console
$ kubectl create namespace mqtt
```

Create the TLS Secret. The chart expects the certificate and key under the key names that Kubernetes TLS Secrets use (`tls.crt` and `tls.key`), plus a separate `ca.crt` key for the CA:

```console
$ kubectl create secret generic mosquitto-tls -n mqtt --from-file=tls.crt=broker.pem --from-file=tls.key=broker.key --from-file=ca.crt=ca.pem
```

The chart's `auth` setting manages one broker-wide username and password through a plain Secret, not through the hashed `passwd` file. Give it the `sensor-01` credential as plain text:

```console
$ kubectl create secret generic mosquitto-auth -n mqtt --from-literal=username=sensor-01 --from-literal=password=example-password
```

Save a file named `acl-helm` with the one rule that matches the single user the chart's `auth` setting creates:

```text
user sensor-01
topic write site-a/sensor-1/#
```

Load it into a ConfigMap under the key the chart expects, `aclfile`:

```console
$ kubectl create configmap mosquitto-acl -n mqtt --from-file=aclfile=acl-helm
```

Save the settings you are most likely to change as `values.yaml`:

```yaml
# values.yaml
broker:
  persistence:
    size: 4Gi
    storageClass: "<storage-class>"
  tls:
    enabled: true
    certSecretName: mosquitto-tls
    caFile: ca.crt

auth:
  enabled: true
  existingSecret: mosquitto-auth

acl:
  enabled: true
  existingConfigMap: mosquitto-acl

service:
  type: ClusterIP
```

Install the chart, pinned to a chart version:

```console
$ helm install mosquitto helmforge/mosquitto --version 1.6.1 -n mqtt --create-namespace -f values.yaml
```

Confirm the broker pod is ready:

```console
$ kubectl -n mqtt get pods -l app.kubernetes.io/instance=mosquitto
```

Check the release's own status:

```console
$ helm status mosquitto -n mqtt
```

### On Kubernetes With Manifests

Write manifests by hand when you want to see and version every object yourself, or when cluster policy forbids installing charts. Use a StatefulSet, not a Deployment. With `persistence true`, the broker keeps retained messages and session state on disk. A StatefulSet gives the single replica a stable identity and its own PVC (PersistentVolumeClaim, the Kubernetes request for durable storage) through a `volumeClaimTemplate`.

Create the namespace:

```console
$ kubectl create namespace mqtt
```

Load the certificate files into a Secret:

```console
$ kubectl create secret generic mosquitto-certs -n mqtt --from-file=ca.pem=ca.pem --from-file=broker.pem=broker.pem --from-file=broker.key=broker.key
```

Load the password and ACL files into a second Secret:

```console
$ kubectl create secret generic mosquitto-auth -n mqtt --from-file=passwd=passwd --from-file=acl=acl
```

Save the ConfigMap, Service and StatefulSet below as `mqtt-manifests.yaml`. Three choices in it need explanation:

- **Configuration.** The ConfigMap holds a `mosquitto.conf` and a `field.conf` with the same settings as the host install, rewritten for the image's paths. The Service exposes only 8883, the TLS listener that `field.conf` defines. Add a plain `1883` port and a matching `listener 1883` block only if you also want unencrypted access.
- **Probes.** Mosquitto documents no HTTP health endpoint for a probe to call. `mosquitto_sub` and `mosquitto_pub` exist in the image, but they need the CA certificate and a valid password to connect, and a readiness probe should not carry a password. Both probes therefore check only that the listener port accepts a TCP connection.
- **Security context.** `runAsUser` and `runAsGroup` match the UID and GID of the image's `mosquitto` user and group, 1883. `fsGroup: 1883` makes the volume plugin give the PVC to that group before the container starts, so the broker can write to it.

```yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: mosquitto-conf
  namespace: mqtt
data:
  mosquitto.conf: |
    persistence true
    persistence_location /mosquitto/data/
    log_dest file /mosquitto/log/mosquitto.log

    include_dir /mosquitto/config/conf.d
  field.conf: |
    listener 8883
    cafile /mosquitto/certs/ca.pem
    certfile /mosquitto/certs/broker.pem
    keyfile /mosquitto/certs/broker.key
    require_certificate false

    allow_anonymous false
    password_file /mosquitto/config/passwd
    acl_file /mosquitto/config/acl

    max_queued_messages 1000
---
apiVersion: v1
kind: Service
metadata:
  name: mosquitto
  namespace: mqtt
spec:
  clusterIP: None
  selector:
    app: mosquitto
  ports:
    - name: mqtts
      port: 8883
      targetPort: 8883
---
apiVersion: apps/v1
kind: StatefulSet
metadata:
  name: mosquitto
  namespace: mqtt
spec:
  serviceName: mosquitto
  replicas: 1
  selector:
    matchLabels:
      app: mosquitto
  template:
    metadata:
      labels:
        app: mosquitto
    spec:
      securityContext:
        runAsUser: 1883
        runAsGroup: 1883
        runAsNonRoot: true
        fsGroup: 1883
      containers:
        - name: mosquitto
          image: eclipse-mosquitto:2.1.4-alpine
          ports:
            - name: mqtts
              containerPort: 8883
          volumeMounts:
            - name: conf
              mountPath: /mosquitto/config/mosquitto.conf
              subPath: mosquitto.conf
              readOnly: true
            - name: conf
              mountPath: /mosquitto/config/conf.d/field.conf
              subPath: field.conf
              readOnly: true
            - name: auth
              mountPath: /mosquitto/config/passwd
              subPath: passwd
              readOnly: true
            - name: auth
              mountPath: /mosquitto/config/acl
              subPath: acl
              readOnly: true
            - name: certs
              mountPath: /mosquitto/certs
              readOnly: true
            - name: data
              mountPath: /mosquitto/data
            - name: log
              mountPath: /mosquitto/log
          resources:
            requests:
              cpu: 50m
              memory: 64Mi
            limits:
              cpu: 200m
              memory: 128Mi
          readinessProbe:
            tcpSocket:
              port: 8883
            initialDelaySeconds: 5
            periodSeconds: 10
          livenessProbe:
            tcpSocket:
              port: 8883
            initialDelaySeconds: 15
            periodSeconds: 20
      volumes:
        - name: conf
          configMap:
            name: mosquitto-conf
        - name: auth
          secret:
            secretName: mosquitto-auth
        - name: certs
          secret:
            secretName: mosquitto-certs
        - name: log
          emptyDir: {}
  volumeClaimTemplates:
    - metadata:
        name: data
      spec:
        accessModes: ["ReadWriteOnce"]
        storageClassName: "<storage-class>"
        resources:
          requests:
            storage: 4Gi
```

Apply it:

```console
$ kubectl apply -f mqtt-manifests.yaml
```

Confirm the pod reaches Ready. Ready depends only on the TCP probe above, not on authentication:

```console
$ kubectl -n mqtt get pods -l app=mosquitto
```

Prove that messages flow. In one terminal, subscribe from inside the pod. `-C 1` exits after one message and `-W 10` gives up after ten seconds:

```console
$ kubectl -n mqtt exec mosquitto-0 -- mosquitto_sub -h localhost -p 8883 --cafile /mosquitto/certs/ca.pem -u consumer-01 -P 'example-password' -t 'site-a/+/readings' -C 1 -W 10
```

Within those ten seconds, publish from another terminal:

```console
$ kubectl -n mqtt exec mosquitto-0 -- mosquitto_pub -h localhost -p 8883 --cafile /mosquitto/certs/ca.pem -u sensor-01 -P 'example-password' -t site-a/sensor-1/readings -m 'test' -q 1
```

The subscriber prints `test` and exits.

### With Docker Compose

Choose Compose for a single host that runs a few containers together, without a Kubernetes control plane to operate. The Compose file mounts two local directories into the container: `config/` for the configuration, password and ACL files, and `certs/` for the certificate files.

Create the two directories:

```console
$ mkdir -p config/conf.d certs
```

Move the password and ACL files into `config/`:

```console
$ mv passwd acl config/
```

Move the certificate files into `certs/`:

```console
$ mv ca.pem broker.pem broker.key certs/
```

Save the main configuration as `config/mosquitto.conf`. It matches the `mosquitto.conf` key of the Kubernetes ConfigMap:

```ini
persistence true
persistence_location /mosquitto/data/
log_dest file /mosquitto/log/mosquitto.log

include_dir /mosquitto/config/conf.d
```

Save the listener and authentication settings as `config/conf.d/field.conf`:

```ini
listener 8883
cafile /mosquitto/certs/ca.pem
certfile /mosquitto/certs/broker.pem
keyfile /mosquitto/certs/broker.key
require_certificate false

allow_anonymous false
password_file /mosquitto/config/passwd
acl_file /mosquitto/config/acl

max_queued_messages 1000
```

The broker runs as UID 1883 and must read the password file and the broker key. On a Linux host, give both directories to that UID:

```console
$ sudo chown -R 1883:1883 config certs
```

Save `compose.yaml` in the directory that holds `config/` and `certs/`:

```yaml
services:
  mosquitto:
    image: eclipse-mosquitto:2.1.4-alpine
    restart: unless-stopped
    user: "1883:1883"
    ports:
      - "8883:8883"
    volumes:
      - ./config:/mosquitto/config:ro
      - ./certs:/mosquitto/certs:ro
      - mosquitto-data:/mosquitto/data
      - mosquitto-log:/mosquitto/log
    healthcheck:
      test: ["CMD", "nc", "-z", "localhost", "8883"]
      interval: 10s
      timeout: 3s
      retries: 3
      start_period: 10s

volumes:
  mosquitto-data:
  mosquitto-log:
```

The healthcheck is a bare TCP check with `nc`, which is in the image. A healthcheck that called `mosquitto_sub` or `mosquitto_pub` against this listener would put the test password in the container's healthcheck command, where anyone who can inspect the container can read it. Prove message delivery separately with the commands below.

Start the broker:

```console
$ docker compose up -d
```

Confirm it reports `healthy`:

```console
$ docker compose ps
```

Subscribe inside the container in one terminal:

```console
$ docker compose exec mosquitto mosquitto_sub -h localhost -p 8883 --cafile /mosquitto/certs/ca.pem -u consumer-01 -P 'example-password' -t 'site-a/+/readings' -v
```

Publish from another terminal:

```console
$ docker compose exec mosquitto mosquitto_pub -h localhost -p 8883 --cafile /mosquitto/certs/ca.pem -u sensor-01 -P 'example-password' -t site-a/sensor-1/readings -m 'test' -q 1
```

The subscriber prints `site-a/sensor-1/readings test`. Stop the stack when you are done testing:

```console
$ docker compose down
```

### Before You Run It in Production

These three methods are a lab starting point. Before production, make these changes and decisions:

- Move the password, ACL and certificate material into the system your platform uses for [secrets](/docs/secrets/), instead of local files.
- Raise the PVC size and the resource limits to fit your real traffic.
- Decide how the site's clients recover when the local broker fails, including how you recover its storage. Mosquitto has no clustering; if the site needs more than one broker node, see [Choosing MQTT](#choosing-mqtt) for EMQX and HiveMQ.
- Separately, decide which topics the site forwards to a hub, and size the bridge's offline queue, as [Bridge a Site Broker to a Hub](#bridge-a-site-broker-to-a-hub) covers. A bridge forwards messages; it does not give site devices another broker to connect to.

The configuration in the rest of this manual works the same way in a container or pod. Where a section edits a file under `/etc/mosquitto/`, put the same content in your ConfigMap, Secret or `config/` directory instead, and restart the container or pod.

## Quick Start: Require TLS, Passwords and ACLs

This section turns the host install into a broker that accepts only TLS connections from named users, and limits each user to its own topics. The paths below assume the apt layout. For Compose or Kubernetes, the previous section already contains the equivalent files; read on for what each setting does.

Before you start, have three files ready: the CA certificate (`ca.pem`), the broker certificate (`broker.pem`) and the broker key (`broker.key`). The broker certificate must list the hostname that clients use, `broker.example.com` in these examples, as a subject alternative name (SAN).

Create the certificate directory:

```console
$ sudo mkdir -p /etc/mosquitto/certs
```

Copy the CA certificate and the broker certificate into it. Certificates are public, so other users may read them:

```console
$ sudo install -m 0644 ca.pem broker.pem /etc/mosquitto/certs/
```

Copy the broker key so that only the `mosquitto` user can read it:

```console
$ sudo install -o mosquitto -g mosquitto -m 0600 broker.key /etc/mosquitto/certs/
```

Create a password file with the first user. `-c` creates the file and overwrites any existing one, so use it only for the first user. The command prompts for the password:

```console
$ sudo mosquitto_passwd -c /etc/mosquitto/passwd sensor-01
```

Add the second user without `-c`:

```console
$ sudo mosquitto_passwd /etc/mosquitto/passwd consumer-01
```

Write `/etc/mosquitto/conf.d/field.conf`. It sets one TLS listener on port 8883, turns off anonymous access, and points at the password and ACL files. `require_certificate false` means clients prove who they are with a password, not with a client certificate. `max_queued_messages` limits how many messages the broker holds for each offline client. Do not repeat `persistence_location` here: the main file already sets it, and a second value is a configuration error that stops the broker from starting.

```ini
listener 8883
cafile /etc/mosquitto/certs/ca.pem
certfile /etc/mosquitto/certs/broker.pem
keyfile /etc/mosquitto/certs/broker.key
require_certificate false

allow_anonymous false
password_file /etc/mosquitto/passwd
acl_file /etc/mosquitto/acl

max_queued_messages 1000
```

Write `/etc/mosquitto/acl`. Each `user` line starts a block of rules for that user. A user can reach only the topics its rules list. `topic write` allows publishing, `topic read` allows subscribing, and the topic patterns take the same `+` and `#` wildcards as subscriptions:

```text
user sensor-01
topic write site-a/sensor-1/#

user consumer-01
topic read site-a/+/readings
topic read site-a/+/status
topic read $SYS/#
```

The broker logs a warning when these files are readable by other users or owned by a user other than the broker's user, and future versions will refuse to start. Give them to the `mosquitto` user:

```console
$ sudo chown mosquitto:mosquitto /etc/mosquitto/passwd /etc/mosquitto/acl
```

Make them readable by that user only:

```console
$ sudo chmod 0600 /etc/mosquitto/passwd /etc/mosquitto/acl
```

On 2.1 or later, check the configuration before you restart anything. Mosquitto 2.0 has no `--test-config` option; on 2.0, restart and read the log instead, as [Broker Will Not Start After a Configuration Change](#broker-will-not-start-after-a-configuration-change) shows:

```console
$ sudo mosquitto -c /etc/mosquitto/mosquitto.conf --test-config
```

Restart the broker:

```console
$ sudo systemctl restart mosquitto
```

Subscribe from one terminal. `--cafile` is the CA that signed the broker's certificate, and `-v` prints the topic before each message:

```console
$ mosquitto_sub -h broker.example.com -p 8883 --cafile ca.pem -u consumer-01 -P 'example-password' -t 'site-a/+/readings' -v
```

Publish from another terminal:

```console
$ mosquitto_pub -h broker.example.com -p 8883 --cafile ca.pem -u sensor-01 -P 'example-password' -t site-a/sensor-1/readings -m 'test' -q 1
```

The subscriber prints `site-a/sensor-1/readings test`.

Now prove the ACL works. Publish as `sensor-01` to another sensor's topic. The subscriber's filter matches that topic, but `sensor-01` is not allowed to write to it:

```console
$ mosquitto_pub -h broker.example.com -p 8883 --cafile ca.pem -u sensor-01 -P 'example-password' -t site-a/sensor-2/readings -m 'should-not-arrive' -q 1
```

The subscriber must show nothing. This negative test is the one that proves the ACL works. A positive test passes even with no ACL at all.

A password given with `-P` lands in your shell history and is visible in the process list. Outside a lab, put the connection options in the clients' default configuration files instead, `~/.config/mosquitto_pub` and `~/.config/mosquitto_sub`, one option per line, with permissions `0600`.

To use client certificates instead of passwords, set `require_certificate true` and `use_identity_as_username true` on the listener. The CN (common name) in the client's certificate becomes the username that ACL rules match, and the broker does not use the password file for that listener. [The mTLS and X.509 manual](/docs/mtls_x509/) covers issuing client certificates.

Plan for one change before Mosquitto 3.0. Mosquitto 2.1 deprecates `password_file` and `acl_file` in favor of the `mosquitto_password_file` and `mosquitto_acl_file` plugins. The plugins run the same code, apply per listener, and remove the need for the deprecated `per_listener_settings` option. The two options still work in 2.1 and are scheduled for removal in 3.0. This manual uses them because every 2.x broker understands them. Before 3.0, move to the plugins, or to the dynamic security plugin, which stores users, roles and ACLs in a file that you change while the broker runs with the `mosquitto_ctrl` tool.

## Choose QoS and Retain for Each Topic

With the broker secured, QoS and the retain flag are the two choices you make for each topic. This section shows both with real commands.

Publish a retained status value. Any client that subscribes to the topic later receives it at once:

```console
$ mosquitto_pub -h broker.example.com -p 8883 --cafile ca.pem -u sensor-01 -P 'example-password' -t site-a/sensor-1/status -m 'online' -r -q 1
```

Subscribe at QoS 1 and print each message's topic (`%t`), QoS (`%q`), retain flag (`%r`) and payload (`%p`), so you can compare what arrived with what was sent:

```console
$ mosquitto_sub -h broker.example.com -p 8883 --cafile ca.pem -u consumer-01 -P 'example-password' -t 'site-a/+/status' -q 1 -F '%t qos=%q retain=%r %p'
```

The subscriber prints the stored value at once, before any new publish:

```text
site-a/sensor-1/status qos=1 retain=1 online
```

Press Ctrl-C to stop the subscriber. Clear the retained message by publishing an empty payload (`-n`) with the retain flag set:

```console
$ mosquitto_pub -h broker.example.com -p 8883 --cafile ca.pem -u sensor-01 -P 'example-password' -t site-a/sensor-1/status -n -r
```

Run the subscriber again; it now prints nothing until a new message arrives.

Decide QoS for each topic, not once for the whole system. Telemetry that a new reading replaces within seconds is fine at QoS 0. Commands, and anything billed or audited, need QoS 1 or 2. Because QoS 1 can deliver a message twice, the receiving program must be idempotent: handling the same message twice must have the same effect as handling it once.

## Serve Browser Clients Over WebSockets

Browser-based clients cannot open raw TCP connections, so they speak MQTT over WebSockets. Serve WebSockets on its own listener, in a file in `/etc/mosquitto/conf.d/`:

```ini
listener 9001
protocol websockets
```

Mosquitto 2.1 adds a built-in WebSockets implementation. On 2.0, WebSockets support depends on a compile-time option, so a distribution build may lack it. Run 2.1.3 or later if you expose WebSockets: 2.1.3 fixed a critical memory-safety bug in the built-in WebSockets handling.

Add TLS to this listener with `certfile` and `keyfile`, as on the 8883 listener. Set `websockets_origin` to the exact origin your web application uses, for example `https://app.example.com`. The broker then rejects WebSockets connections from other origins, so another web page cannot connect through a visitor's browser.

## Bridge a Site Broker to a Hub

A site broker often needs to pass some of its data to a central hub. A Mosquitto **bridge** does that: the site broker opens one outbound connection to the hub, acts as a client of it, and forwards the topics you select. While the link is down, the site broker queues QoS 1 and 2 messages for the bridge, up to `max_queued_messages`, and sends them when it reconnects.

On the site broker, add `/etc/mosquitto/conf.d/bridge.conf`. `bridge_cafile` is the CA that signed the hub's certificate. The file holds the bridge password in plain text, so give it the same `mosquitto` owner and `0600` permissions as the password file:

```ini
connection hub-bridge
address hub.example.com:8883
bridge_cafile /etc/mosquitto/certs/ca.pem
remote_username bridge-site-a
remote_password example-password
topic site-a/+/readings out 1
```

The `topic` line reads: pattern, direction, QoS. `out` forwards local publishes to the hub, `in` brings hub topics down to the site, and `both` does each. Bridge only the topics you mean to export, in one direction where you can.

On the hub, `bridge-site-a` is an ordinary user. Add it to the hub's password file with `mosquitto_passwd`, and give it a narrow ACL that allows writing only the forwarded topics, not blanket access:

```text
user bridge-site-a
topic write site-a/+/readings
```

The bridge keeps its session on the hub across disconnects by default (`cleansession false`), which is what makes the queued messages useful. Set `bridge_protocol_version mqttv50` when the hub supports MQTT 5.0.

After you restart the site broker, check the bridge state. The bridge publishes a retained `1` to `$SYS/broker/connection/<bridge-client-id>/state` while the link is up and `0` when it fails. The `+` wildcard matches the bridge client ID, so you do not need to look it up:

```console
$ mosquitto_sub -h broker.example.com -p 8883 --cafile ca.pem -u consumer-01 -P 'example-password' -t '$SYS/broker/connection/+/state' -v
```

If the state is `0`, or a forwarded message never reaches the hub, see [The Bridge Does Not Forward Messages](#the-bridge-does-not-forward-messages).

## Monitor the Broker's Counters

A broker that is running is not always a broker that is passing messages, so watch its counters. Mosquitto publishes its own health and traffic counters under the `$SYS/` topic tree. A client needs an ACL rule that allows reading `$SYS/#`, as `consumer-01` has above. Quote the topic so your shell does not treat `$SYS` as a variable:

```console
$ mosquitto_sub -h broker.example.com -p 8883 --cafile ca.pem -u consumer-01 -P 'example-password' -t '$SYS/#' -v
```

The counters worth alerting on:

| Topic | Meaning |
| --- | --- |
| `$SYS/broker/clients/connected` | Clients connected now |
| `$SYS/broker/messages/received` | Messages of any type received since start |
| `$SYS/broker/messages/sent` | Messages of any type sent since start |
| `$SYS/broker/store/messages/count` | Messages held in the store, including retained and queued |
| `$SYS/broker/heap/current` | Heap memory in use; absent on some builds |
| `$SYS/broker/uptime` | Seconds since the broker started |

Two alert conditions show a broker that runs but passes no data: `clients/connected` drops far below its normal value, or `messages/received` stops increasing while devices should be sending. A `store/messages/count` that keeps growing means queues are filling for clients that are offline.

To read one counter and exit, which suits a script, add `-C 1`:

```console
$ mosquitto_sub -h broker.example.com -p 8883 --cafile ca.pem -u consumer-01 -P 'example-password' -t '$SYS/broker/clients/connected' -C 1
```

Updates arrive every `sys_interval` seconds, 10 by default. Set `sys_interval 0` to turn them off. [The Observability manual](/docs/observability/) covers getting these numbers into alerts.

## Failure Modes and Fixes

Each entry below starts with what you see, then the likely causes, the command that tells them apart and the fix.

The entries read two logs. On the apt install, the broker writes its own log to `/var/log/mosquitto/mosquitto.log`, the file that the main configuration names. Client connections, bridge activity and most errors appear there. `journalctl` shows only what the broker prints before it opens that file, such as configuration file errors. The container and Kubernetes examples write the broker log to `/mosquitto/log/mosquitto.log` inside the container. Read it with `docker compose exec mosquitto tail -n 50 /mosquitto/log/mosquitto.log` or `kubectl -n mqtt exec mosquitto-0 -- tail -n 50 /mosquitto/log/mosquitto.log`. Early startup errors appear in `docker compose logs mosquitto` or `kubectl -n mqtt logs mosquitto-0`.

### Broker Will Not Start After a Configuration Change

Symptom: `systemctl restart mosquitto` fails, or the service starts and exits at once.

Causes, most likely first:

- A value set twice across the main file and `conf.d/`, for example `Error: Duplicate 'persistence_location' value in configuration.`
- A typo in an option name.
- A certificate, key, password or ACL file that the `mosquitto` user cannot read.
- A port already in use by another program.

Read the reason from the service log. Errors in the configuration files appear here:

```console
$ sudo journalctl -u mosquitto -n 50 --no-pager
```

If the service log names no reason, read the end of the broker's own log file:

```console
$ sudo tail -n 50 /var/log/mosquitto/mosquitto.log
```

On 2.1 or later, `mosquitto -c /etc/mosquitto/mosquitto.conf --test-config` reports parse errors without touching the running broker. Fix the line it names and restart.

### Remote Clients Get "Connection Refused"

Symptom: local tools reach the broker, but every client on another host is refused, and the broker log looks healthy.

Cause: since Mosquitto 2.0, a configuration with no `listener` line binds to the loopback interface only and allows anonymous local connections. Nothing listens on the network interface.

Confirm what is bound. A listener on `127.0.0.1:1883` only, with no `0.0.0.0:8883` or `[::]:8883`, confirms the cause:

```console
$ sudo ss -tlnp | grep mosquitto
```

Declare listeners explicitly and set `allow_anonymous false`, or the per-listener `listener_allow_anonymous false` on 2.1, so the local-only default cannot return by accident:

```ini
listener 8883
allow_anonymous false
```

If the listener is bound and clients are still refused, check the host firewall and any cloud security group for port 8883.

### Clients Report "A TLS Error Occurred"

Symptom: `mosquitto_pub` or `mosquitto_sub` prints an error that contains `A TLS error occurred`, often with an `OpenSSL Error` line, or a device logs a certificate or handshake failure.

Causes, most likely first:

- The hostname the client connects to is not in the broker certificate's SANs.
- The client's `--cafile` is not the CA that signed the broker certificate.
- The broker certificate has expired.

Check the certificate from the client's side with OpenSSL. Replace the hostname with the one the client uses:

```console
$ openssl s_client -connect broker.example.com:8883 -CAfile ca.pem -verify_hostname broker.example.com </dev/null
```

Find the `Verify return code` line near the end of the output. `Verify return code: 0 (ok)` means the certificate is valid for that name. `hostname mismatch` means a missing SAN, `unable to get local issuer certificate` means the wrong CA file, and `certificate has expired` means the certificate needs renewal. Reissue or renew the certificate as [the TLS Certificates manual](/docs/tls_certificates/) shows, then restart the broker.

### A New User Gets "Not Authorised"

Symptom: a user you added with `mosquitto_passwd` cannot connect, and the client prints a `Connection error` line that contains `not authorised` (MQTT 3.1.1, the client default) or `Not authorized` (MQTT 5.0).

Causes, most likely first:

- The broker has not reloaded the password file. It reads the file at start and when it reloads its configuration.
- The password or username is wrong, including a trailing space or the wrong letter case.
- The user was added to a different password file than the one `password_file` names.

Confirm the user is in the file the broker reads:

```console
$ sudo grep '^consumer-01:' /etc/mosquitto/passwd
```

If the user is there, reload the broker. On 2.1, a password or ACL file that the broker cannot parse makes it quit during a reload, so run `--test-config` first. Clients that are already connected stay connected during a reload:

```console
$ sudo systemctl reload mosquitto
```

### A Publish Succeeds but Nothing Arrives

Symptom: `mosquitto_pub` returns with no error, but the expected subscriber never sees the message.

Causes, most likely first:

- An ACL denies the publisher. On MQTT 3.1.1, the broker acknowledges a denied publish as if it succeeded, then drops it. On MQTT 5.0, the broker returns a "not authorized" reason code for QoS 1 and 2, but only clients that check it notice.
- The topic does not match the subscription: a difference in case, a leading `/`, or a missing level.
- The subscriber's own ACL does not allow the topic.

Mosquitto logs each denial as `Denied PUBLISH from <client-id>`, at debug level, which the default log settings do not record. On a lab broker, stop the service so you can run the broker in the foreground:

```console
$ sudo systemctl stop mosquitto
```

Run it with verbose logging, which records every log type, and repeat the publish:

```console
$ sudo mosquitto -c /etc/mosquitto/mosquitto.conf -v
```

Press Ctrl-C and start the service again when you are done. On a production broker, add `log_type debug` in a `conf.d` file for the duration of the test instead. Test every new user with one deliberate negative publish. At the subscriber, count the messages received and compare with the number sent; do not trust the publisher's exit code.

### Two Devices Disconnect Each Other Over and Over

Symptom: two clients disconnect and reconnect repeatedly, at about the same interval, and neither stays connected. On 2.1, MQTT 5.0 clients may report reason code `0x8E`, "session taken over".

Cause: both clients use the same client ID. The broker allows one session per client ID, so each new connection drops the existing one, which reconnects and drops the other.

Confirm it in the broker log. Each connection logs a line such as `New client connected from <address>:<port> as <client-id> (...)`. The same client ID arriving from two different addresses, again and again, confirms the cause:

```console
$ sudo grep 'New client connected' /var/log/mosquitto/mosquitto.log | tail -n 20
```

Check the client ID set in the device image or configuration. If it is a fixed string rather than derived from the device's own identity (serial number, MAC address), that is the bug. Fix the client ID generation, not the broker.

### A Returning Subscriber Misses Messages

Symptom: a client with a persistent session comes back online and gets nothing, or only the newest messages.

Causes, most likely first:

- The queue overflowed. The broker queues at most `max_queued_messages` QoS 1 and 2 messages for each offline client, 1000 by default, and drops new messages once the queue is full. It does not queue QoS 0 messages at all unless `queue_qos0_messages true` is set.
- The client did not ask for a persistent session, so the broker discarded its session when it disconnected. The `New client connected` log line shows the protocol as `p4` (MQTT 3.1.1) or `p5` (MQTT 5.0), and the clean flag as `c0` or `c1`; read the protocol before you interpret the flag. For MQTT 3.1.1, `c1` means the client asked for a clean session and `c0` means it asked to keep its session. For MQTT 5.0, `c` is the Clean Start flag only: `c0` resumes saved state, but the session survives a disconnect only if the client also sets a nonzero Session Expiry Interval.

Check the configured limit:

```console
$ grep -r max_queued_messages /etc/mosquitto/
```

Set the limit deliberately, and add `max_queued_bytes` if message sizes vary. Set message expiry on MQTT 5.0 publishers. Decide for each topic whether a returning client needs the backlog (commands, which need every message) or only the newest value (telemetry, which suits QoS 0 or a retained message instead of a queue). If the log shows `c1`, or `c0` with MQTT 5.0 and no session expiry, fix the client's session settings.

### A Client Disconnects on Large Payloads

Symptom: a client sending a large payload (an image, a firmware file) is disconnected during the publish, with no application-level error.

Cause: since Mosquitto 2.1, `max_packet_size` defaults to 2,000,000 bytes; 2.0 had no limit beyond the protocol's 256 MB maximum. The broker disconnects a client that sends a larger packet. MQTT 5.0 clients learn the limit when they connect; 3.1.1 clients cannot be told.

Check whether the configuration overrides the limit:

```console
$ grep -r max_packet_size /etc/mosquitto/
```

Raise the limit only if large messages are part of the design. Otherwise use a claim check: publish a small message that carries a reference (a URL or an object key), and move the payload over a transport built for large files, such as [object storage](/docs/object_storage/).

### The Bridge Does Not Forward Messages

Symptom: the bridge state topic shows `0`, or local publishes never appear on the hub.

Causes, most likely first:

- The site broker cannot reach the hub, or the TLS check fails (wrong `bridge_cafile`, or a hub certificate without the hub's hostname).
- The hub refuses the bridge user's password.
- The hub ACL does not allow `bridge-site-a` to write the forwarded topics, so the hub drops them without an error.
- The `topic` pattern in `bridge.conf` does not match the local topics.

Read the end of the site broker's log. Each attempt starts with a `Connecting bridge` line, and any error follows it:

```console
$ sudo tail -n 100 /var/log/mosquitto/mosquitto.log
```

A TLS or "not authorised" error names the first two causes; fix them as in the entries above. If the bridge connects but messages still do not arrive, check the hub ACL for `bridge-site-a`, then compare the `topic` pattern with the exact topics the site devices publish.

### A Container or Pod Loops on a Persistence Error

Symptom: a container exits right after it starts, or a Kubernetes pod never reaches Ready, and the log shows a permission or database error from the persistence file. `docker compose ps` shows repeated restarts, or `kubectl -n <namespace> get pods` shows `CrashLoopBackOff`.

Cause: the image's entrypoint changes the owner of the data volume only when it starts as root. Once you set the user to UID 1883, with `user: "1883:1883"` in Compose or a Kubernetes `securityContext` with `runAsUser: 1883`, the mounted data volume must already be writable by that UID.

Fix: in Kubernetes, add `fsGroup: 1883` to the pod's `securityContext` so the volume plugin gives the PVC to that group before the container starts.

In Compose, the broker container does not stay up long enough for `docker compose exec`, so work through a one-off container that mounts the same volumes. Stop the failing service:

```console
$ docker compose stop mosquitto
```

Confirm the volume's ownership as root, from a one-off container:

```console
$ docker compose run --rm --no-deps --user root --entrypoint ls mosquitto -la /mosquitto/data
```

Change the owner of the volume once:

```console
$ docker compose run --rm --no-deps --user root --entrypoint chown mosquitto -R 1883:1883 /mosquitto/data
```

Start the service again:

```console
$ docker compose up -d mosquitto
```

## Choosing MQTT

Choose MQTT when devices already speak it, the topology is hub and spoke, clients are small and numerous, and one broker per site is enough. Mosquitto runs a site broker in a few megabytes of RAM; move to EMQX or HiveMQ when you need clustering across broker nodes.

Choose something else in these cases:

- Consumers need to replay history beyond a single retained value: use [Kafka](/docs/kafka/) or [NATS JetStream](/docs/nats/).
- Nodes should talk to each other without a broker in the path: use [Zenoh](/docs/zenoh/), which can also take MQTT devices in through its MQTT bridge.
- You need queue semantics with dead-lettering, where the broker moves a message that repeatedly fails processing to a separate queue: use RabbitMQ.

[The Event-Driven Architecture manual](/docs/event_driven/) compares the options side by side.

## Quick Reference

| Task | Command |
| --- | --- |
| Show the installed version | `mosquitto -h \| head -n 1` |
| Create a password file | `mosquitto_passwd -c <file> <user>` |
| Add a user to an existing file | `mosquitto_passwd <file> <user>` |
| Validate the configuration (2.1 or later) | `mosquitto -c <conf> --test-config` |
| Reload passwords and ACLs without a restart | `systemctl reload mosquitto` |
| Read startup errors | `journalctl -u mosquitto -n 50 --no-pager` |
| Read the broker log (apt install) | `tail -n 50 /var/log/mosquitto/mosquitto.log` |
| Check listeners are bound | `ss -tlnp \| grep mosquitto` |
| Check the broker certificate from a client | `openssl s_client -connect <host>:8883 -CAfile <ca> -verify_hostname <host> </dev/null` |
| Subscribe | `mosquitto_sub -h <host> -p <port> --cafile <ca> -u <user> -P <pass> -t '<topic>' -v` |
| Subscribe with QoS and retain flag shown | add `-F '%t qos=%q retain=%r %p'` |
| Publish | `mosquitto_pub -h <host> -p <port> --cafile <ca> -u <user> -P <pass> -t <topic> -m '<payload>' -q <0\|1\|2>` |
| Publish retained | add `-r` to the publish |
| Clear a retained message | `mosquitto_pub ... -t <topic> -n -r` |
| Run the broker in the foreground, verbose | `mosquitto -c <conf> -v` |
| Watch broker counters | `mosquitto_sub ... -t '$SYS/#' -v` |
| Check bridge state | `mosquitto_sub ... -t '$SYS/broker/connection/+/state' -v` |
| Install the Helm chart | `helm install mosquitto helmforge/mosquitto --version 1.6.1 -n mqtt --create-namespace -f values.yaml` |
| Apply the hand-written manifests | `kubectl apply -f mqtt-manifests.yaml` |
| Start the Compose broker | `docker compose up -d` |
| Check container or pod health | `docker compose ps` or `kubectl -n mqtt get pods` |

| Setting | Default | Notes |
| --- | --- | --- |
| `allow_anonymous` | `false` | `true`, loopback only, when no listener is defined |
| `max_queued_messages` | 1000 | Per client; QoS 1 and 2 only |
| `max_packet_size` | 2000000 bytes | No limit before 2.1 |
| `sys_interval` | 10 seconds | `0` turns `$SYS` off |
| `max_inflight_messages` | 20 | Outgoing QoS 1 and 2 in flight per client |

## Sources

- [Mosquitto download page](https://mosquitto.org/download/): the current 2.1.4 release and the project's Ubuntu PPA and Debian repository.
- [Mosquitto ChangeLog](https://mosquitto.org/ChangeLog.txt): release dates, the 2.1.0 deprecations, the `max_packet_size` default, `websockets_origin`, the session-takeover reason code, the reload behavior for invalid password and ACL files, `--test-config`, and the 2.1.3 security fixes.
- [`mosquitto.conf` reference](https://mosquitto.org/man/mosquitto-conf-5.html): every broker and bridge option and default used in this manual, including bridge notifications, reloadable options and default log types.
- [`mosquitto` broker reference](https://mosquitto.org/man/mosquitto-8.html): command-line options and the `$SYS` topic list.
- [`mosquitto_sub` reference](https://mosquitto.org/man/mosquitto_sub-1.html) and [`mosquitto_pub` reference](https://mosquitto.org/man/mosquitto_pub-1.html): client flags, output formats and default configuration files.
- [`mosquitto_passwd` reference](https://mosquitto.org/man/mosquitto_passwd-1.html): creating and updating password files.
- [Mosquitto source repository](https://github.com/eclipse-mosquitto/mosquitto): the client connection log line and its protocol numbers, privilege dropping at startup, the container entrypoint's volume ownership fix, client error messages and the systemd unit's reload command.
- [`docker compose run` reference](https://docs.docker.com/reference/cli/docker/compose/run/): one-off containers with a service's volumes, `--user` and `--entrypoint`.
- [OASIS MQTT 5.0 specification](https://docs.oasis-open.org/mqtt/mqtt/v5.0/mqtt-v5.0.html): reason codes, session expiry, shared subscriptions and topic aliases.
- [OASIS MQTT 3.1.1 specification](https://docs.oasis-open.org/mqtt/mqtt/v3.1.1/mqtt-v3.1.1.html): QoS levels, retained messages and clean sessions.
- [Debian mosquitto package](https://tracker.debian.org/pkg/mosquitto) and [Ubuntu mosquitto package](https://launchpad.net/ubuntu/+source/mosquitto): the versions shipped by each distribution release.
- [`eclipse-mosquitto` on Docker Hub](https://hub.docker.com/_/eclipse-mosquitto): the official image's supported tags, default configuration and data paths, and exposed ports.
- [`mosquitto` chart on Artifact Hub](https://artifacthub.io/packages/helm/helmforge/mosquitto): the community Helm chart from HelmForge that this manual installs, with its full values schema.
