---
title: "Object Storage Field Manual"
description: "The S3 object model, the aws and mc command sets against any S3-compatible store, access policies, versioning, lifecycle, presigned URLs, replication, and the state of self-hosted S3."
sidebar:
  label: "Object Storage"
  order: 88
---

Download the [Object Storage PDF](/field-manuals/object_storage.pdf) for offline use, the [EPUB](/field-manuals/epub/object_storage.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#object-storage-field-manual).

## About This Manual

This manual covers the S3 object storage model and the command-line tools that operate it: `aws s3` and `aws s3api` from the AWS CLI, and the MinIO client `mc`. It then covers access policies, versioning, lifecycle rules, presigned URLs, replication and the self-hosted S3-compatible servers. Bulk transfer tools (`rclone`, `s5cmd`) and end-to-end checksum verification belong to [the Moving Data manual](/docs/moving_data/), and backup strategy to [the Backup and Recovery manual](/docs/backup_recovery/). You need a shell, the AWS CLI v2, and credentials for a bucket on AWS or on a self-hosted store; [the AWS manual](/docs/aws/) covers CLI setup and IAM. Where to go first: to run commands against a bucket, read [Work With Buckets and Objects](#work-with-buckets-and-objects); to get a lab server, read [Deploy RustFS](#deploy-rustfs); to recover a deleted object, read [Recover a Deleted Object](#recover-a-deleted-object); for an error message, go to [Failure Modes and Fixes](#failure-modes-and-fixes).

It was written against the **AWS CLI v2** (2.43 line) and the Amazon S3 User Guide, together with the project pages of each self-hosted server named in [Choosing a Self-Hosted S3 Server](#choosing-a-self-hosted-s3-server) and the [Deploy RustFS](#deploy-rustfs) examples, which pin **RustFS 1.0.7** and its Helm chart, version **1.0.7**, checked on 2026-12-12. The examples use AWS S3 semantics. Most object commands also work against an S3-compatible store once you set `--endpoint-url`, its credentials, its region and, where it needs one, path-style addressing. Advanced features (replication, bucket policies, object lock, conditional writes, lifecycle storage classes) vary by server, so check the server's feature list before you apply those examples, and server administration commands are specific to each server. [Failure Modes and Fixes](#failure-modes-and-fixes) covers the common differences. Examples use the endpoint `https://s3.example.test` and a bucket named `example-bucket`; replace both with your real values.

## Purpose and Scope

Object storage keeps data as whole objects in a flat namespace and serves them over HTTP. You do not mount it or edit a file in place. You `PUT` an object, `GET` it back, `LIST` what exists, and `DELETE` it. This model gives up file-system features such as in-place edits, renames and locks. In return you get very large scale, low-cost capacity and access from any host that can make an HTTPS request.

A concrete example: a nightly job writes `backup-2026-12-09.tar.zst` to the bucket `example-bucket` under the key `backups/site1/backup-2026-12-09.tar.zst`. Any authorized host can later fetch that exact object by name, list everything under `backups/site1/`, or let a lifecycle rule delete it after 90 days.

Amazon S3 (Simple Storage Service) defined the API. "S3-compatible" now describes the many servers and clients that speak the same API. In a platform, object storage holds backups ([restic](/docs/backup_recovery/), [Velero](/docs/velero/), [pgBackRest](/docs/databases/)), container registry layers ([Harbor](/docs/harbor/)), logs, build artifacts and large message payloads. The rest of this manual assumes this model.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/object_storage-light.svg" alt="Object storage in three lanes. In the clients lane, the AWS CLI or the MinIO client mc, and a backup tool such as restic or Velero, each send HTTPS requests to one S3 endpoint: PUT, GET, LIST and DELETE. The endpoint is Amazon S3 or a self-hosted server such as RustFS; a client reaches either one by changing only the endpoint URL. The endpoint stores whole objects in the bucket example-bucket, each one bytes plus metadata under a key such as backups/site1/a.tar. The bucket is flat: the slashes in a key are part of its name, not folders, and a shared beginning such as backups/site1/ is a prefix that commands and rules select by. The highlighted path follows one PUT that writes the object backups/site1/b.tar." width="760" height="400" loading="lazy" />
  <img class="fig-d" src="/diagrams/object_storage-dark.svg" alt="" aria-hidden="true" width="760" height="400" loading="lazy" />
  <figcaption>Every client speaks the same HTTPS API to one endpoint, whether that is AWS S3 or a self-hosted server. The bucket behind it holds whole objects under flat keys, so backups/site1/ is a shared prefix, not a folder.</figcaption>
</figure>

## S3 Storage Model and Consistency

Four ideas explain almost every S3 behavior, including the ones that surprise new users.

**Buckets, objects and keys.** A **bucket** is a named container created in one region. Bucket names are globally unique within a provider and become part of the URL. An **object** is bytes plus metadata, stored under a **key**. A key is a UTF-8 string, not a file path. The namespace inside a bucket is flat. Keys like `logs/2026/12/09/host1.gz` contain slashes by convention only. There are no real directories, nothing to create ahead of time, and nothing to rename. A "rename" is a copy followed by a delete, so renaming a million objects means a million copies. A group of keys that share a beginning, such as `logs/2026/`, is called a **prefix**; commands and rules select objects by prefix.

**Consistency.** Since December 2020, Amazon S3 gives strong read-after-write consistency. A completed `PUT` is immediately visible to `GET`, `HEAD` and `LIST`, and a `DELETE` takes effect immediately. S3 has no transactions across objects. When two writers write the same key at the same time, the last write wins, unless they use **conditional writes**:

- An `If-None-Match: *` header refuses to overwrite a key that already exists.
- An `If-Match` header refuses to overwrite an object whose ETag has changed. The **ETag** (entity tag) is the server's identifier for one version of the object's content.

A writer whose condition fails gets `412 Precondition Failed`. Before you design around consistency or conditional writes on a self-hosted store, confirm in its documentation that it supports them.

**Multipart upload.** A single `PUT` carries at most 5 GB, and AWS recommends multipart upload from about 100 MB. A multipart upload has three steps:

1. Initiate the upload.
2. Upload the parts. Each part is 5 MiB to 5 GiB (the last part can be smaller), up to 10,000 parts. Parts can go in any order and in parallel, and you can retry each part alone.
3. Complete the upload. The server assembles the parts into one object.

So the largest object is 10,000 parts of 5 GiB, about 48.8 TiB. The AWS CLI switches to multipart on its own above 8 MB (the `multipart_threshold` setting). Two consequences matter:

- The ETag of a multipart object is not an MD5 hash of the content, so never verify integrity by comparing ETags. Current AWS CLI and SDK releases send a CRC (cyclic redundancy check) checksum with every upload by default, and S3 validates and stores it. [The Moving Data manual](/docs/moving_data/) covers verification end to end.
- An upload that is initiated but never completed or aborted keeps its parts. You pay for that storage until something removes it, and normal listings do not show it. [Expire Old Data With Lifecycle Rules](#expire-old-data-with-lifecycle-rules) shows the rule that removes it.

**Metadata versus tags.** Metadata describes the object: `Content-Type`, plus custom `x-amz-meta-*` pairs up to 2 KB of user-defined metadata in total. Changing metadata means rewriting the object. Tags are up to ten key-value pairs per object. You can change tags without touching the data, and lifecycle rules and access policies can select objects by tag. Use tags for anything you want rules or policies to act on; use metadata to describe the content.

## Deploy RustFS

With the model in place, you need a store to practice on. If you already have a bucket on AWS or on an existing server, skip to [Work With Buckets and Objects](#work-with-buckets-and-objects). This section deploys RustFS, an open source S3-compatible server and the closest replacement for community MinIO (see [Choosing a Self-Hosted S3 Server](#choosing-a-self-hosted-s3-server)). RustFS ships an official container image and an official Helm chart, so this section covers both. It does not ship plain Kubernetes manifests outside that chart; [On Kubernetes With Manifests](#on-kubernetes-with-manifests) explains why.

:::caution
These steps deploy one RustFS node with one disk. That has no redundancy and is a lab starting point only. A production cluster needs the multiple nodes and drives that RustFS's own documentation sizes for erasure coding.
:::

### On Kubernetes With Helm

Choose Helm when you already run a Kubernetes cluster and want the chart to create the Secret, ConfigMap, PersistentVolumeClaims and workload for you. [The Helm manual](/docs/helm/) covers Helm itself. The project publishes the official chart, [`rustfs/rustfs` on Artifact Hub](https://artifacthub.io/packages/helm/rustfs/rustfs), from the HTTPS repository at `https://charts.rustfs.com` and an identical copy in the OCI (Open Container Initiative) registry at `oci://ghcr.io/rustfs/charts/rustfs`. The chart's default mode is distributed (a StatefulSet of at least two pods). Setting `mode.standalone.enabled: true` switches it to the single pod this lab uses.

Add the chart repository:

```console
$ helm repo add rustfs https://charts.rustfs.com
```

Pull the latest index:

```console
$ helm repo update
```

Save the settings you change for a single-node lab as `values.yaml`. The chart already sets a non-root security context (UID 10001) and HTTP liveness and readiness probes. This file overrides only the mode, the image tag, the storage class, resource requests and limits, and the credential check. The chart refuses to render unless you set real credentials, name an existing Secret, or set `allowInsecureDefaults: true`, which uses the well-known lab credentials `rustfsadmin` / `rustfsadmin`:

```yaml
mode:
  standalone:
    enabled: true
  distributed:
    enabled: false

image:
  rustfs:
    tag: "1.0.7"

secret:
  # Lab only. Set real access_key and secret_key values, or point
  # secret.existingSecret at a Secret you control, before this leaves a lab.
  allowInsecureDefaults: true

storageclass:
  name: <storage-class>
  dataStorageSize: 10Gi
  logStorageSize: 1Gi

resources:
  requests:
    cpu: 250m
    memory: 512Mi
  limits:
    cpu: "1"
    memory: 1Gi

ingress:
  enabled: false
```

Install the pinned chart into its own namespace:

```console
$ helm install rustfs rustfs/rustfs --version 1.0.7 -n rustfs --create-namespace -f values.yaml
```

Watch the pod until it shows `1/1` in the `READY` column and `Running` in `STATUS`, then press Ctrl+C:

```console
$ kubectl get pods -n rustfs -w
```

Forward the S3 API port to your workstation. The command stays in the foreground, so leave it running:

```console
$ kubectl port-forward -n rustfs svc/rustfs-svc 9000:9000
```

In a separate terminal, continue at [Point the AWS CLI at the Lab Server](#point-the-aws-cli-at-the-lab-server).

### On Kubernetes With Manifests

RustFS does not publish a plain manifest set outside the Helm chart. The chart renders the Secret, ConfigMap, Service, PersistentVolumeClaims and workload. Hand-written copies of the same resources would duplicate the chart and fall out of step with it the next time the chart changes. The project's other Kubernetes path is a separate operator (`rustfs/operator`, built around a `Tenant` custom resource). On 2026-12-12 it was at v0.0.9 and under active development, so this manual does not use it as an install path.

### With Docker Compose

Choose Compose when you want RustFS on one host without a Kubernetes cluster, for a lab or a small internal tool. [The Docker manual](/docs/docker/) covers Compose itself. Save this as `compose.yaml`:

```yaml
services:
  rustfs:
    image: rustfs/rustfs:1.0.7
    depends_on:
      volume-permission-helper:
        condition: service_completed_successfully
    ports:
      - "127.0.0.1:9000:9000"
      - "127.0.0.1:9001:9001"
    environment:
      RUSTFS_VOLUMES: /data
      RUSTFS_ADDRESS: 0.0.0.0:9000
      RUSTFS_CONSOLE_ADDRESS: 0.0.0.0:9001
      RUSTFS_CONSOLE_ENABLE: "true"
      # Lab only. RustFS warns against the well-known rustfsadmin value for
      # anything beyond local evaluation; set your own before this leaves a lab.
      RUSTFS_ACCESS_KEY: ${RUSTFS_ACCESS_KEY:-rustfsadmin}
      RUSTFS_SECRET_KEY: ${RUSTFS_SECRET_KEY:-rustfsadmin}
    volumes:
      - rustfs_data:/data
    restart: unless-stopped
    healthcheck:
      test: ["CMD", "curl", "-fsS", "http://127.0.0.1:9000/health/ready"]
      interval: 30s
      timeout: 10s
      retries: 3
      start_period: 40s

  volume-permission-helper:
    image: alpine:3.24
    network_mode: none
    volumes:
      - rustfs_data:/data
    command: >
      sh -ec '
        if [ "$$(stat -c %u:%g /data)" != "10001:10001" ]; then
          chown -R 10001:10001 /data
        fi
      '
    restart: "no"

volumes:
  rustfs_data:
```

Port 9000 is the S3 API and port 9001 is the web console. Both are published on the loopback address `127.0.0.1` only, because the stack starts with well-known lab credentials; without the address, Docker publishes a port on every host address. To serve other machines, set your own credentials, put TLS in front of the server, and publish on a chosen interface behind a firewall. The helper container runs once to make the volume writable by RustFS's non-root user (UID 10001), then exits. The `depends_on` condition holds the RustFS container until the helper finishes.

Start the stack:

```console
$ docker compose up -d
```

Confirm that the `rustfs` container shows `healthy` in the `STATUS` column. The helper container has already exited, so it does not appear in this list; add `--all` to see it:

```console
$ docker compose ps
```

### Point the AWS CLI at the Lab Server

Both deploy paths end with an S3 API on `http://localhost:9000` and the lab credentials. Store those credentials in a named AWS CLI profile so they stay separate from any real AWS account. The command prompts for four values: enter `rustfsadmin` for the access key ID and the secret access key, `us-east-1` for the region (the RustFS default), and `json` for the output format:

```console
$ aws configure --profile rustfs-lab
```

Prove the server answers the S3 API:

```console
$ aws s3 ls --endpoint-url http://localhost:9000 --profile rustfs-lab
```

An empty result with no error is expected on a fresh instance. It proves RustFS accepted your credentials and answered the request. It does not mean a bucket exists yet. To practice the commands in the rest of this manual against this server, replace `--endpoint-url https://s3.example.test` with `--endpoint-url http://localhost:9000 --profile rustfs-lab`.

### Before This Leaves a Lab

These steps are a lab starting point. For production:

- Keep real credentials out of the values file and the Compose environment. Use a secret manager instead ([the Secrets manual](/docs/secrets/)).
- Put RustFS behind TLS, either terminated in front of it or through the chart's own `tls.existingSecret` ([the TLS Certificates manual](/docs/tls_certificates/)).
- Run RustFS's distributed mode across the nodes and drives its documentation sizes for your durability target.
- Keep an independent backup of anything you cannot afford to lose ([the Backup and Recovery manual](/docs/backup_recovery/)).

## Work With Buckets and Objects

Two command-line clients cover the daily work: the AWS CLI and `mc`. For any endpoint that is not AWS, add `--endpoint-url` to every `aws` command.

### Copy, Sync, List and Remove With `aws s3`

`aws s3` works with files and prefixes the way `cp` and `ls` do. Create a bucket:

```console
$ aws s3 mb s3://example-bucket --endpoint-url https://s3.example.test
```

Upload a file. Multipart upload starts automatically above the 8 MB threshold:

```console
$ aws s3 cp backup.tar.zst s3://example-bucket/backups/site1/ --endpoint-url https://s3.example.test
```

Preview a mirror of a local directory to a prefix. `sync` uploads a file when it is missing from the destination, differs in size, or has a newer local modification time; `--delete` removes remote objects no longer present locally, and `--dryrun` only prints what would happen. Review the deletion list, then run it again without `--dryrun`. `sync` does not compare contents, so a changed file with the same size and an older timestamp is skipped; when the copy must match byte for byte, verify it with checksums as [the Moving Data manual](/docs/moving_data/) describes:

```console
$ aws s3 sync ./reports s3://example-bucket/reports/ --delete --dryrun --endpoint-url https://s3.example.test
```

List a prefix with human-readable sizes and a total:

```console
$ aws s3 ls s3://example-bucket/backups/ --human-readable --summarize --endpoint-url https://s3.example.test
```

Remove an object. In a bucket without versioning, the data is gone for good:

```console
$ aws s3 rm s3://example-bucket/reports/draft.pdf --endpoint-url https://s3.example.test
```

### Inspect Objects and Call Any API Operation With `aws s3api`

`aws s3api` exposes every S3 API operation one to one, with JSON output. Use it when `aws s3` has no command for the job. These are the operations you use most.

Check an object's existence, size, checksum and storage class without downloading it:

```console
$ aws s3api head-object --bucket example-bucket --key backups/site1/backup.tar.zst --checksum-mode ENABLED --endpoint-url https://s3.example.test
```

List objects with the paginated call the SDKs use. `--max-items 100` stops after 100 keys and prints a `NextToken` that you pass to `--starting-token` to get the next page:

```console
$ aws s3api list-objects-v2 --bucket example-bucket --prefix backups/ --max-items 100 --endpoint-url https://s3.example.test
```

Upload only if the key does not exist yet, so a second writer cannot overwrite the first without anyone noticing. A second attempt fails with `412 Precondition Failed`:

```console
$ aws s3api put-object --bucket example-bucket --key locks/job-42 --body job-42.json --if-none-match "*" --endpoint-url https://s3.example.test
```

Find incomplete multipart uploads that still hold storage. Each entry shows its `Key` and `UploadId`:

```console
$ aws s3api list-multipart-uploads --bucket example-bucket --endpoint-url https://s3.example.test
```

Abort one of them by key and upload ID. This permanently discards the parts already uploaded, so confirm first that no job is still writing to it:

```console
$ aws s3api abort-multipart-upload --bucket example-bucket --key <key> --upload-id <upload-id> --endpoint-url https://s3.example.test
```

### Use `mc`, the MinIO Client

`mc` stores each endpoint under a short name called an **alias**, so you type the endpoint and credentials once. It works against any S3-compatible store. The `minio/mc` repository is archived and receives no fixes (see [Choosing a Self-Hosted S3 Server](#choosing-a-self-hosted-s3-server)). Existing binaries still work against any S3 endpoint, but prefer `aws` or `rclone` for new automation.

Register an endpoint once under the alias `lab`:

```console
$ mc alias set lab https://s3.example.test <access-key> <secret-key>
```

List buckets at that alias:

```console
$ mc ls lab
```

Mirror a local directory into a bucket and keep watching for changes. The command stays in the foreground:

```console
$ mc mirror --watch ./data lab/example-bucket/data
```

Show a bucket's versioning status:

```console
$ mc version info lab/example-bucket
```

The rest of this section groups the `mc` commands you reach for most, in the order you meet them: managing aliases, reading and writing objects, setting a bucket's rules, and managing users. Every target is written `<alias>/<bucket>/<prefix>`, the way a local path would be.

### Register and Check an Endpoint With `mc`

`mc alias set` with the keys on the command line, as above, leaves the secret key in your shell history. Leave the keys off and `mc` prompts for the access key and the secret key instead:

```console
$ mc alias set lab https://s3.example.test
```

`mc` writes every alias, with its keys in plain text, to `config.json` in its configuration folder, `~/.mc` unless `--config-dir` or `MC_CONFIG_DIR` names another one. Treat that file as a credential. List the aliases you have registered. The output includes each alias's access key and secret key, so do not run it where someone can read your screen or a log:

```console
$ mc alias list
```

Remove an alias you no longer use. This deletes only the local entry and its stored keys; the server and its data are untouched:

```console
$ mc alias remove lab
```

Check that the endpoint is up and answering before you look further. This sends three liveness checks one second apart and prints the latency of each:

```console
$ mc ping --count 3 lab
```

When a command fails and the message does not say why, add `--debug`. `mc` then prints each HTTP request and response, so you can see the exact method, path and status code the server returned. The output includes request headers, so scrub it before you share it:

```console
$ mc ls --debug lab/example-bucket
```

### Read, Copy and Remove Objects With `mc`

These commands mirror the Unix tools they are named after, so `mc ls`, `mc cp`, `mc cat` and `mc rm` behave the way you expect. List everything under a prefix, at every depth:

```console
$ mc ls --recursive lab/example-bucket/backups/
```

In a versioned bucket, list every version and delete marker as well as the current objects. This is the `mc` form of `aws s3api list-object-versions`:

```console
$ mc ls --recursive --versions lab/example-bucket/reports/
```

Print one JSON object per line instead of a table, for a script or `jq` to read. [The jq and yq manual](/docs/jq_yq/) covers the filtering:

```console
$ mc ls --recursive --json lab/example-bucket/backups/
```

Show how much space a bucket or prefix uses. Add `--versions` to count noncurrent versions too, which is how you find storage that a plain listing hides:

```console
$ mc du --versions lab/example-bucket
```

Show one object's size, ETag, content type and metadata without downloading it:

```console
$ mc stat lab/example-bucket/backups/site1/backup.tar.zst
```

Print a small object, such as a JSON or log file, straight to the terminal:

```console
$ mc cat lab/example-bucket/config/settings.json
```

Upload one file to a prefix. Keep the trailing slash, so `mc` keeps the file name under the prefix:

```console
$ mc cp backup.tar.zst lab/example-bucket/backups/site1/
```

Upload a whole local directory:

```console
$ mc cp --recursive ./reports lab/example-bucket/reports/
```

Download one object into the current directory:

```console
$ mc cp lab/example-bucket/reports/q3.pdf ./
```

Compare a local directory with a prefix before you sync it. `mc diff` compares names, sizes and times only, not content. A `<` marks an object only in the first location, `>` one only in the second, and `!` one that is newer in the first:

```console
$ mc diff ./data lab/example-bucket/data
```

Preview a one-time mirror of a local directory into a bucket. `--dry-run` prints what would be copied and changes nothing:

```console
$ mc mirror --dry-run ./data lab/example-bucket/data
```

The next command overwrites objects on the target that differ from the source and, with `--remove`, deletes objects on the target that are not in the source. Run it only after the dry run shows what you expect:

```console
$ mc mirror --overwrite --remove ./data lab/example-bucket/data
```

Create a download link for one object that expires in one hour. The default expiry is 168 hours (seven days), and anyone who holds the link can use it until then, as [Share One Object With a Presigned URL](#share-one-object-with-a-presigned-url) explains:

```console
$ mc share download --expire 1h lab/example-bucket/reports/q3.pdf
```

Before you remove a prefix, see what would go. `--dry-run` lists the objects and deletes nothing:

```console
$ mc rm --recursive --force --dry-run lab/example-bucket/scratch/
```

The next command deletes every object under the prefix. In a bucket without versioning, the data is gone for good; in a versioned bucket it adds delete markers:

```console
$ mc rm --recursive --force lab/example-bucket/scratch/
```

Remove a bucket. Without `--force`, `mc rb` removes only an empty bucket, which is the safe default; with `--force` it deletes the bucket and every object version in it:

```console
$ mc rb lab/example-bucket
```

### Build a Bucket That Keeps Data and Limits Its Growth

A bucket that holds audit records or backups needs four settings beyond a name: versioning, so an overwrite never loses the old copy; a retention rule, so no one can delete a record early; a lifecycle rule, so old data does leave in the end; and, on servers that support it, a quota, so a runaway writer cannot fill the disks. This task builds such a bucket, `audit-bucket`, step by step with `mc`. Bucket-level features vary by server, so confirm each one in your server's feature list first.

Create the bucket with S3 Object Lock turned on. Object Lock is the feature that refuses to delete or overwrite a locked object version until its retention date, and turning it on also turns on versioning. Turn it on when you create the bucket:

```console
$ mc mb --with-lock lab/audit-bucket
```

`mc mb` fails if the bucket already exists. In a script that may run twice, add `--ignore-existing` so a second run succeeds without changing the bucket:

```console
$ mc mb --with-lock --ignore-existing lab/audit-bucket
```

For an ordinary bucket that only needs old versions kept, create it with versioning instead of a lock:

```console
$ mc mb --with-versioning lab/example-bucket
```

Turn on versioning for a bucket that already exists:

```console
$ mc version enable lab/example-bucket
```

Set a default retention for every new object version in the locked bucket. Retention has two modes. In `governance` mode, an identity with a special bypass permission can still remove a locked version. In `compliance` mode, no one can, including the server's root account, until the retention period ends. The next command sets `compliance` mode for 365 days; once objects are written under it, you cannot shorten their retention, and the storage they use cannot be reclaimed until it ends:

```console
$ mc retention set --default compliance 365d lab/audit-bucket
```

Read the bucket's default retention back to confirm the mode and the period:

```console
$ mc retention info --default lab/audit-bucket
```

Add a lifecycle rule that expires current objects 400 days after they are written, a little longer than the retention period, and removes noncurrent versions 30 days after they stop being current. A locked version is not removed before its retention ends, whatever the rule says:

```console
$ mc ilm rule add --expire-days 400 --noncurrent-expire-days 30 lab/audit-bucket
```

List the bucket's lifecycle rules, with the ID of each:

```console
$ mc ilm rule list lab/audit-bucket
```

Set a hard quota on a server that supports bucket quotas, such as MinIO. Quotas are a server feature, not part of the S3 API. Once the server sees the bucket at its quota, it refuses new writes until usage drops:

```console
$ mc quota set lab/audit-bucket --size 500GiB
```

Read the quota back:

```console
$ mc quota info lab/audit-bucket
```

### Copy and Replace Lifecycle Rules With `mc`

Lifecycle rules are easiest to review and reuse as a file. Save a bucket's whole lifecycle configuration as JSON:

```console
$ mc ilm rule export lab/example-bucket > lifecycle-example-bucket.json
```

Apply a saved configuration to a bucket, for example the file you exported from another bucket. This replaces the target bucket's whole lifecycle configuration with the file's rules, so export the target's own rules first if you might want them back:

```console
$ mc ilm rule import lab/example-bucket < lifecycle-example-bucket.json
```

Remove one rule by the ID that `mc ilm rule list` shows:

```console
$ mc ilm rule remove --id <rule-id> lab/example-bucket
```

The next command removes every lifecycle rule on the bucket, after which nothing expires on its own. `mc` requires `--force` with `--all` for that reason:

```console
$ mc ilm rule remove --all --force lab/example-bucket
```

### Manage Users and Policies With `mc admin`

`mc admin` speaks MinIO's administration API, not the S3 API. Some other self-hosted servers implement parts of it and others none, so check your server's documentation before you depend on these commands. The pattern is the same as IAM on AWS: create a user, write a policy in the JSON form shown in [Control Who Can Read and Write a Bucket](#control-who-can-read-and-write-a-bucket), and attach the policy to the user.

Show the server's version, uptime, drives and their state. Add `--offline` to list only nodes and drives that are down:

```console
$ mc admin info lab
```

Add a user. With no keys on the command line, `mc` prompts for the new user's access key and secret key, which keeps the secret out of your shell history:

```console
$ mc admin user add lab
```

Create a named policy from a JSON file:

```console
$ mc admin policy create lab backup-writer ./backup-writer.json
```

Attach the policy to the user by access key. A new user has no access until a policy is attached:

```console
$ mc admin policy attach lab backup-writer --user <access-key>
```

Confirm the user's status and the policies attached to it:

```console
$ mc admin user info lab <access-key>
```

List every user on the server:

```console
$ mc admin user list lab
```

List every policy on the server, including the built-in ones such as `readonly` and `writeonly`:

```console
$ mc admin policy list lab
```

Test a new policy the way a client will use it: register a second alias with the new user's keys, then try one operation the policy allows and one it does not. A `403` or `Access Denied` on the second, and success on the first, shows the policy does what you meant.

### Move Many Objects or Very Large Ones

For many objects, very large objects, or transfers between S3 and another kind of storage, use a tool built for throughput. Use `rclone` for sync between different systems and for carrying data to an air-gapped network (one with no connection to other networks), and `s5cmd` for highly parallel copies within S3. [The Moving Data manual](/docs/moving_data/#moving-data-by-object-store) owns both, along with checksum verification of the result.

## Control Who Can Read and Write a Bucket

Before you change what a bucket keeps, decide who can use it. S3 separates authentication (proving who sent a request) from authorization (deciding what that sender may do).

Every request is authenticated with **Signature Version 4 (SigV4)**. The client builds a standard form of the request, derives a signing key from its secret key for one date, region and service, and sends an HMAC (hash-based message authentication code) signature. The server repeats the calculation and compares. Your client does this for you, but the steps explain the signature failures in [Failure Modes and Fixes](#failure-modes-and-fixes).

Authorization comes from policy statements. IAM (Identity and Access Management) policies attach to users and roles; bucket policies attach to the bucket. Each statement names actions and resources. A resource is written as an **ARN** (Amazon Resource Name), such as `arn:aws:s3:::example-bucket`. This minimal policy grants list, read and write on one prefix:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "ListThePrefix",
      "Effect": "Allow",
      "Action": "s3:ListBucket",
      "Resource": "arn:aws:s3:::example-bucket",
      "Condition": {
        "StringLike": { "s3:prefix": "backups/site1/*" }
      }
    },
    {
      "Sid": "ReadWriteObjects",
      "Effect": "Allow",
      "Action": ["s3:GetObject", "s3:PutObject"],
      "Resource": "arn:aws:s3:::example-bucket/backups/site1/*"
    }
  ]
}
```

The most common policy mistake is the resource form. Bucket-level actions (`s3:ListBucket`, `s3:GetBucketVersioning`) name the bucket ARN with no trailing path. Object-level actions (`s3:GetObject`, `s3:PutObject`) name `arn:aws:s3:::<bucket>/*` or a narrower path. If you swap them, the policy denies the request and the only error is `403`.

The example has the form of an IAM policy: you attach it to a user or role, and that user or role is who it applies to. A bucket policy must also name who it applies to, so add a `Principal` element to each statement before you use it as one, for example `"Principal": {"AWS": "arn:aws:iam::<account-id>:role/<role-name>"}`. Without it, the server rejects the policy. To attach a bucket policy, save it as `policy.json` and apply it. This replaces any policy the bucket already has:

```console
$ aws s3api put-bucket-policy --bucket example-bucket --policy file://policy.json --endpoint-url https://s3.example.test
```

Read the bucket policy back to confirm what is in force:

```console
$ aws s3api get-bucket-policy --bucket example-bucket --endpoint-url https://s3.example.test
```

On AWS, three defaults apply to every new bucket:

- **Block Public Access** is on, so a policy that would make the bucket public is refused.
- **ACLs** (access control lists, the older per-object permission system) are disabled. Object Ownership is set to "Bucket owner enforced", so the bucket owner owns every object and only policies grant access.
- Objects are encrypted at rest with S3-managed keys (SSE-S3, server-side encryption with S3-managed keys).

Public access therefore has to be configured on purpose. No bucket becomes public by default.

## Versioning and Lifecycle Rules

With access settled, decide what the bucket keeps and for how long. Versioning keeps old copies of every object, so you can recover from an overwrite or a deletion. Lifecycle rules delete or move data on a schedule, so the kept copies do not grow forever.

### Turn On Versioning

With versioning on, a bucket keeps every version of every key. An overwrite adds a new version on top. A plain `DELETE` does not destroy data: it adds a **delete marker**, a placeholder that becomes the latest version and makes the key look deleted. Once enabled, versioning can be suspended but never fully turned off.

Turn on versioning:

```console
$ aws s3api put-bucket-versioning --bucket example-bucket --versioning-configuration Status=Enabled --endpoint-url https://s3.example.test
```

### Recover a Deleted Object

When someone reports "the file is gone" in a versioned bucket, the latest version is usually a delete marker and the data is still there. List every version and delete marker under the key or prefix:

```console
$ aws s3api list-object-versions --bucket example-bucket --prefix reports/q3.pdf --endpoint-url https://s3.example.test
```

In the output, find the entry under `DeleteMarkers` with `"IsLatest": true` and copy its `VersionId`. Delete that marker by its version ID. The previous version becomes current again:

```console
$ aws s3api delete-object --bucket example-bucket --key reports/q3.pdf --version-id <delete-marker-version-id> --endpoint-url https://s3.example.test
```

Pass the delete marker's version ID, not an object version's. Deleting an object version by ID destroys that version permanently. A `delete-object` without `--version-id` does not remove the marker; it adds another one.

To restore an older version after a bad overwrite instead, copy that version on top of the key. The copy becomes the new current version:

```console
$ aws s3api copy-object --bucket example-bucket --key reports/q3.pdf --copy-source "example-bucket/reports/q3.pdf?versionId=<version-id>" --endpoint-url https://s3.example.test
```

### Expire Old Data With Lifecycle Rules

Every noncurrent version (any version that is not the latest) is stored and billed until a lifecycle rule expires it. Versioning without a noncurrent-version expiration rule makes storage grow without limit. The example rule below acts on objects under `backups/`. It moves them to a lower-cost storage class 30 days after creation, deletes versions 60 days after they become noncurrent, and aborts multipart uploads that are still incomplete 7 days after they started. Save it as `lifecycle.json`:

```json
{
  "Rules": [
    {
      "ID": "backups-lifecycle",
      "Status": "Enabled",
      "Filter": { "Prefix": "backups/" },
      "Transitions": [
        { "Days": 30, "StorageClass": "STANDARD_IA" }
      ],
      "NoncurrentVersionExpiration": { "NoncurrentDays": 60 },
      "AbortIncompleteMultipartUpload": { "DaysAfterInitiation": 7 }
    }
  ]
}
```

`STANDARD_IA` (Standard-Infrequent Access) is an AWS storage class that requires at least 30 days before a transition into it. Self-hosted stores either ignore storage-class transitions or map them to tiers you configure. Apply the rule. This replaces the bucket's whole lifecycle configuration, so include every rule you want to keep:

```console
$ aws s3api put-bucket-lifecycle-configuration --bucket example-bucket --lifecycle-configuration file://lifecycle.json --endpoint-url https://s3.example.test
```

Read the configuration back to confirm the rules are in place:

```console
$ aws s3api get-bucket-lifecycle-configuration --bucket example-bucket --endpoint-url https://s3.example.test
```

Give every production bucket at least the incomplete-multipart-upload rule. It removes only data that no one can read, and it stops storage growth that listings do not show. The exception is a bucket that a backup tool manages itself, such as Longhorn's backupstore (the bucket where Longhorn writes its volume backups), which must not have lifecycle rules underneath it (see [the Longhorn manual](/docs/longhorn/)).

For backups that no credential may delete early, S3 Object Lock adds retention on top of versioning: a locked object version cannot be deleted or overwritten until a date you set. [The Backup and Recovery manual](/docs/backup_recovery/) covers its modes and when to use each.

## Share One Object With a Presigned URL

Sometimes a person or device without credentials needs one object. Any authenticated caller can create a **presigned URL**: an ordinary S3 URL with authentication in its query string, derived from the signer's own credentials. It grants one operation on one key until an expiry you choose. The recipient needs no account, SDK or credential; `curl` is enough.

The URL acts with the signer's permissions at the moment it is used. If you revoke the signer's access, every URL it signed stops working. A URL signed with temporary credentials stops working when those credentials expire, even if its own expiry is later.

Create a download link that expires in one hour:

```console
$ aws s3 presign s3://example-bucket/reports/q3.pdf --expires-in 3600 --endpoint-url https://s3.example.test
```

The recipient downloads the object with the printed URL. Keep the quotes, because the URL contains `&` characters that the shell would otherwise interpret:

```console
$ curl -o q3.pdf "<presigned-url>"
```

The default expiry is 3600 seconds and the maximum is 604800 seconds (seven days). `aws s3 presign` creates download (`GET`) URLs only. To let a device upload a report without a stored credential, create a presigned `PUT` URL with an SDK, for example by calling `generate_presigned_url` for `put_object` in the Python SDK (boto3).

Presigned URLs fit temporary access, such as "let this customer download one file this week". A presigned URL is a bearer link: anyone who holds it can use it, as many times as they like, until it expires. A URL signed with temporary credentials also stops working when those credentials expire, whichever comes first. A truly single-use download needs your application to track and redeem the link. When the same access repeats, grant it with a bucket policy instead. Create URLs per request, keep expiries short, and never write a full URL to a log that is kept longer than the URL is valid.

## Replicate Objects to a Second Bucket

Replication copies objects from one versioned bucket to another, in the same region or in a different one. A rule can filter by prefix or tag and can change the storage class of the copies. On AWS, replication is asynchronous:

- **Live replication** copies only objects written after the rule exists.
- **S3 Batch Replication** copies objects that existed before the rule, and retries objects that failed to replicate.
- **S3 Replication Time Control (RTC)** adds a service level agreement (SLA): 99.99 percent of new objects replicate within 15 minutes.

Self-hosted stores implement their own bucket or site replication with the same basic shape.

**Replication is not backup.** It copies new writes, including bad ones, such as a bulk overwrite by a faulty script. Whether deletions follow depends on the configuration: on AWS, a rule in the current configuration format (one with a `Filter` element) replicates delete markers only when you turn on delete-marker replication, an older rule without `Filter` replicates them, and deleting a specific object version is never replicated. In versioned buckets an overwrite adds a new version, so older versions survive on both sides until lifecycle rules expire them. Use replication for availability and for keeping a copy in another location, and design retention, access controls and restore tests separately. Keep an independent backup for anything you cannot afford to lose; see [the Backup and Recovery manual](/docs/backup_recovery/).

## Failure Modes and Fixes

### 403 Forbidden or AccessDenied

Symptom: every request to an object or bucket you believe you can reach returns `403` or `AccessDenied`.

Causes, most likely first:

1. The request runs as a different identity than you think, from the wrong profile or account.
2. The policy uses the wrong resource form for the action (see [Control Who Can Read and Write a Bucket](#control-who-can-read-and-write-a-bucket)).
3. A deny you cannot see from your own policy: an explicit `Deny` in the bucket policy or another policy, Block Public Access refusing a policy that would make the bucket public, or a KMS (Key Management Service) key policy that does not let you decrypt.

On AWS, check which identity the CLI uses:

```console
$ aws sts get-caller-identity
```

Then read the bucket policy, the one people forget:

```console
$ aws s3api get-bucket-policy --bucket example-bucket --endpoint-url https://s3.example.test
```

Fix the identity or the policy statement that does not match. [The AWS manual](/docs/aws/#s3-returns-access-denied) walks through the IAM side, including the policy simulator and Block Public Access.

### 404 Not Found on a Key That Exists

Symptom: a `GET` or `HEAD` on a key you are sure exists returns `404`.

Causes, most likely first:

1. The key differs from what you typed. S3 keys are case-sensitive and have no fuzzy matching, so `Reports/q3.pdf` and `reports/q3.pdf` are different keys.
2. In a versioned bucket, the latest version is a delete marker.

List the versions and delete markers for the key. An empty result means cause 1; a delete marker with `"IsLatest": true` means cause 2:

```console
$ aws s3api list-object-versions --bucket example-bucket --prefix <key> --endpoint-url https://s3.example.test
```

For cause 1, list the parent prefix with `aws s3 ls` and copy the exact key. For cause 2, remove the delete marker as shown in [Recover a Deleted Object](#recover-a-deleted-object).

### SignatureDoesNotMatch or RequestTimeTooSkewed

Symptom: requests fail with `SignatureDoesNotMatch`, sometimes only some of the time, or with `RequestTimeTooSkewed`.

`SignatureDoesNotMatch` means the signature the server calculated differs from the one you sent. It is not a permissions error, so editing policies never fixes it. Check the causes in this order:

1. The secret key does not match the access key ID. A trailing space or newline copied from a file or environment variable is enough to cause this.
2. A proxy or load balancer changed headers, the path or the query string after the client signed the request. Test against the endpoint directly.
3. The client signs for a different region than the endpoint expects. Many self-hosted servers accept any region string; some require their configured one.
4. A client sends checksum headers the server does not handle (see [Uploads Fail Against a Self-Hosted Store After a Client Upgrade](#uploads-fail-against-a-self-hosted-store-after-a-client-upgrade)).

`RequestTimeTooSkewed` means the client clock differs from the server clock by more than 15 minutes. Check the client clock in UTC and compare it with a trusted clock:

```console
$ date -u
```

Fix time synchronization on the client; [the Linux and systemd manual](/docs/linux_systemd/#clock-skew-breaks-tls) covers `chrony` and `timedatectl`.

### InvalidLocationConstraint on a Self-Hosted Store

Symptom: `aws s3 mb` or `aws s3api create-bucket` fails with `InvalidLocationConstraint`, while `aws s3 ls` against the same endpoint works.

The AWS CLI sends a `LocationConstraint` built from its own configured region. The server rejects it when that region does not match the one it answers to. RustFS defaults to `us-east-1`. Check the region the CLI is about to send:

```console
$ aws configure get region
```

Set the region the server expects for that call, either with `--region` or with the `AWS_DEFAULT_REGION` environment variable:

```console
$ aws s3 mb s3://example-bucket --region us-east-1 --endpoint-url https://s3.example.test
```

### Bucket Creation Fails With BucketAlreadyExists

Symptom: `aws s3 mb` fails with `BucketAlreadyExists` or `BucketAlreadyOwnedByYou`.

Bucket names are unique across the whole provider, not only within your account. `BucketAlreadyExists` means another account owns the name; choose a different name, for example one that includes your organization and environment. `BucketAlreadyOwnedByYou` means you created it earlier; list your buckets to confirm:

```console
$ aws s3 ls --endpoint-url https://s3.example.test
```

### Uploads Fail Against a Self-Hosted Store After a Client Upgrade

Symptom: uploads that worked before an AWS CLI or SDK upgrade now fail against a self-hosted store, often with a signature, header or `InvalidRequest` error, while AWS itself works.

Current AWS CLI and SDK releases calculate a CRC checksum for every upload and validate checksums on download by default. Older or smaller S3-compatible servers do not understand those headers. Upgrade the server if a fixed release exists. Otherwise, tell the client to send checksums only when an operation requires them:

```console
$ aws configure set request_checksum_calculation when_required
```

Apply the same setting to download validation:

```console
$ aws configure set response_checksum_validation when_required
```

The environment variables `AWS_REQUEST_CHECKSUM_CALCULATION` and `AWS_RESPONSE_CHECKSUM_VALIDATION` do the same for one process. You give up the automatic integrity check, so verify transfers another way.

### DNS Errors Against a Self-Hosted Endpoint

Symptom: requests to a self-hosted endpoint fail with a DNS resolution error for a name like `example-bucket.s3.example.test`, while the same client works against AWS.

The bucket name at the start of the failing host name tells you the cause: the client used virtual-hosted style. S3 accepts two URL shapes:

- **Virtual-hosted style** puts the bucket in the host name: `https://<bucket>.s3.<region>.amazonaws.com/<key>`.
- **Path style** puts the bucket in the path: `https://s3.<region>.amazonaws.com/<bucket>/<key>`.

AWS supports both and prefers virtual-hosted style. It announced the deprecation of path style in 2019, delayed it in 2020, and still serves both styles in every region. Many self-hosted servers expect path style unless you configure a wildcard DNS record and a domain for virtual hosts. The AWS CLI default, `auto`, uses virtual-hosted style whenever the bucket name allows it, so force path style:

```console
$ aws configure set default.s3.addressing_style path
```

Other clients have their own setting. Velero, for example, uses `s3ForcePathStyle` (see [the Velero manual](/docs/velero/)).

### Storage Use Is Larger Than the Objects You Can See

Symptom: the bill or the server's usage report shows much more storage than `aws s3 ls --summarize` reports, and deleting objects does not reduce it.

Causes, most likely first:

1. Versioning is on, and deleted or overwritten objects remain as noncurrent versions. `aws s3 ls` shows only current versions.
2. Incomplete multipart uploads still hold their parts.

List the noncurrent versions with their sizes:

```console
$ aws s3api list-object-versions --bucket example-bucket --query 'Versions[?IsLatest==`false`].[Key,VersionId,Size]' --output text --endpoint-url https://s3.example.test
```

List incomplete multipart uploads:

```console
$ aws s3api list-multipart-uploads --bucket example-bucket --endpoint-url https://s3.example.test
```

Fix both with the lifecycle rule in [Expire Old Data With Lifecycle Rules](#expire-old-data-with-lifecycle-rules). Lifecycle rules run in the background, so usage drops over the following days, not at once.

### Presigned URL Returns AccessDenied or Request Has Expired

Symptom: a presigned URL that worked earlier, or never worked, returns `AccessDenied` or `Request has expired`.

Causes, most likely first:

1. The expiry passed. The URL's `X-Amz-Date` (signing time, in UTC) plus `X-Amz-Expires` (seconds) gives the end of its validity.
2. The URL was signed with temporary credentials that have since expired.
3. The signer does not have permission for the object, or lost it after signing.
4. The URL was signed for a different region or endpoint than the one that serves it (this shows as `SignatureDoesNotMatch`).

Read the two query parameters in the URL to check cause 1. Then create a new URL from an identity that can read the object, with the region and `--endpoint-url` set the same way as for any other command to that store. If you sign with temporary credentials, renew the session first and choose an expiry that ends before the session does.

### `helm install` Fails With a Credentials Error

Symptom: `helm install` for the RustFS chart stops before creating anything, with a message that `secret.rustfs.access_key` and `secret.rustfs.secret_key` must be set.

The chart refuses to render with empty or well-known default credentials. It also refuses when only one of the two keys is set. Choose one fix:

- Set both `secret.rustfs.access_key` and `secret.rustfs.secret_key` to your own values.
- Set `secret.existingSecret` to the name of a Secret you created.
- In a lab only, set `secret.allowInsecureDefaults: true`, as the values file in [On Kubernetes With Helm](#on-kubernetes-with-helm) does.

## Choosing a Self-Hosted S3 Server

When the data must stay on your own hardware, or on a network with no cloud connection, you run an S3-compatible server. Evaluate any "S3-compatible" claim on four points:

- **API fidelity**: does it support versioning, Object Lock, conditional writes and checksums as AWS does?
- **Consistency model**: is a completed write immediately visible to every reader?
- **Durability mechanism**: erasure coding (data split into pieces plus parity pieces, so lost drives can be rebuilt) or full replicas.
- **Project health**: is it maintained, and under what license?

Project health changed for several of these servers in 2025 and 2026, as the table shows.

| System | Status (checked 2026-12-09) | License | Durability Mechanism | Notes |
| --- | --- | --- | --- | --- |
| MinIO | Community repository archived and marked "no longer maintained"; community edition was source-only before that. Development continues in the commercial AIStor product | AGPLv3 (archived code); AIStor editions are commercially licensed | Erasure coding | AIStor Free is single-node only and prohibits redistribution. Existing community deployments keep running but get no security fixes; plan a migration |
| RustFS | Active; 1.0.7 released 2026-11-26, 1.0.x line current (checked 2026-12-12) | Apache 2.0 | Erasure coding | Versioning, object lock, lifecycle and replication listed as available; reading MinIO's on-disk format is in preview, so test a migration path before you rely on it |
| Ceph RGW (RADOS Gateway) | Active; part of Ceph (current release line Umbrella, v21.2) | LGPL (mostly), open source | Replication or erasure coding, shared with the whole Ceph cluster | Strong fidelity (versioning, object lock, multisite replication); a full storage platform to operate, not a single program |
| Garage | Active, v2.x line (2.6.0 released 2026-11-24) | AGPLv3 | Replication with a configurable factor; three copies across zones is the usual production choice | Small clusters and sites spread over unreliable links; core S3 coverage, not full fidelity |
| SeaweedFS | Active, v4.x line | Apache 2.0 | Replication (a blob store with an S3 gateway) | Built for very many small objects; verify advanced S3 features against your workload before you design backups around it |

For a new self-hosted build at the end of 2026, evaluate Ceph RGW (Ceph's S3 interface) first if you can operate a full storage platform or already run one; [the Rook manual](/docs/rook/) covers running Ceph on Kubernetes. For a smaller deployment, compare RustFS (closest to the MinIO operating model, permissive license, young project), Garage (several sites over weak links) and SeaweedFS (many small files). [Deploy RustFS](#deploy-rustfs) shows a lab install. Do not start a new deployment on community MinIO: the code is archived and receives no security fixes.

## Quick Reference

Add `--endpoint-url <url>` to every `aws` command when the store is not AWS.

| Task | Command |
| --- | --- |
| Make a bucket | `aws s3 mb s3://example-bucket` |
| Upload (multipart automatic) | `aws s3 cp <file> s3://example-bucket/<prefix>/` |
| Mirror a directory, preview first | `aws s3 sync <dir> s3://example-bucket/<prefix>/ --delete --dryrun` |
| List with sizes | `aws s3 ls s3://example-bucket/<prefix>/ --human-readable --summarize` |
| Temporary download link | `aws s3 presign s3://example-bucket/<key> --expires-in 3600` |
| Inspect one object | `aws s3api head-object --bucket example-bucket --key <key> --checksum-mode ENABLED` |
| List programmatically | `aws s3api list-objects-v2 --bucket example-bucket --prefix <prefix>` |
| Write only if absent | `aws s3api put-object --bucket example-bucket --key <key> --body <file> --if-none-match "*"` |
| Find incomplete multipart uploads | `aws s3api list-multipart-uploads --bucket example-bucket` |
| Abort an incomplete multipart upload | `aws s3api abort-multipart-upload --bucket example-bucket --key <key> --upload-id <upload-id>` |
| Apply a bucket policy | `aws s3api put-bucket-policy --bucket example-bucket --policy file://policy.json` |
| Read the bucket policy | `aws s3api get-bucket-policy --bucket example-bucket` |
| Enable versioning | `aws s3api put-bucket-versioning --bucket example-bucket --versioning-configuration Status=Enabled` |
| See versions and delete markers | `aws s3api list-object-versions --bucket example-bucket --prefix <prefix>` |
| Undelete (remove the delete marker) | `aws s3api delete-object --bucket example-bucket --key <key> --version-id <delete-marker-version-id>` |
| Restore an older version | `aws s3api copy-object --bucket example-bucket --key <key> --copy-source "example-bucket/<key>?versionId=<version-id>"` |
| Apply lifecycle rules | `aws s3api put-bucket-lifecycle-configuration --bucket example-bucket --lifecycle-configuration file://lifecycle.json` |
| Force path-style addressing | `aws configure set default.s3.addressing_style path` |
| Checksums only when required | `aws configure set request_checksum_calculation when_required` |
| Check which identity the CLI uses (AWS) | `aws sts get-caller-identity` |
| Register an endpoint (mc) | `mc alias set lab https://s3.example.test <access-key> <secret-key>` |
| Live mirror (mc) | `mc mirror --watch <dir> lab/example-bucket/<prefix>` |
| Register an endpoint, prompting for keys (mc) | `mc alias set lab https://s3.example.test` |
| List versions and delete markers (mc) | `mc ls --recursive --versions lab/example-bucket/<prefix>/` |
| Space used, including old versions (mc) | `mc du --versions lab/example-bucket` |
| Preview a one-time mirror (mc) | `mc mirror --dry-run <dir> lab/example-bucket/<prefix>` |
| Bucket with Object Lock (mc) | `mc mb --with-lock lab/<bucket>` |
| Default retention (mc) | `mc retention set --default compliance 365d lab/<bucket>` |
| Add a lifecycle rule (mc) | `mc ilm rule add --expire-days <days> lab/<bucket>` |
| Save or apply lifecycle rules (mc) | `mc ilm rule export lab/<bucket> > <file>`, `mc ilm rule import lab/<bucket> < <file>` |
| Bucket quota (mc, MinIO) | `mc quota set lab/<bucket> --size 500GiB` |
| Server health and drives (mc, MinIO admin API) | `mc admin info lab` |
| Add a user and attach a policy (mc, MinIO admin API) | `mc admin user add lab`, `mc admin policy attach lab <policy> --user <access-key>` |

| RustFS Deploy Task | Command |
| --- | --- |
| Add the official chart repository | `helm repo add rustfs https://charts.rustfs.com` |
| Install the pinned chart | `helm install rustfs rustfs/rustfs --version 1.0.7 -n rustfs --create-namespace -f values.yaml` |
| Start the lab Compose deployment | `docker compose up -d` |
| Store the lab credentials | `aws configure --profile rustfs-lab` |
| Verify the S3 API answers | `aws s3 ls --endpoint-url http://localhost:9000 --profile rustfs-lab` |

Rows without a product name are Amazon S3 and AWS CLI values; self-hosted stores set their own limits.

| Limit or Default | Value |
| --- | --- |
| Single `PUT` | 5 GB |
| Multipart part size | 5 MiB to 5 GiB, last part any size |
| Parts per upload | 10,000 |
| Largest object | About 48.8 TiB |
| AWS CLI multipart threshold | 8 MB |
| User-defined metadata | 2 KB |
| Tags per object | 10 |
| Presigned URL expiry | 3600 s default, 604800 s maximum |
| Allowed clock skew | 15 minutes |
| RustFS default region | `us-east-1` |

## Sources

- [Amazon S3 User Guide](https://docs.aws.amazon.com/AmazonS3/latest/userguide/): the object model, versioning, lifecycle and policies.
- [S3 multipart upload limits](https://docs.aws.amazon.com/AmazonS3/latest/userguide/qfacts.html) and [uploading objects](https://docs.aws.amazon.com/AmazonS3/latest/userguide/upload-objects.html): part sizes, part count, single `PUT` and maximum object size.
- [S3 conditional writes](https://docs.aws.amazon.com/AmazonS3/latest/userguide/conditional-writes.html): `If-None-Match`, `If-Match` and the `412` response.
- [Managing delete markers](https://docs.aws.amazon.com/AmazonS3/latest/userguide/ManagingDelMarkers.html): removing a delete marker by version ID to make the previous version current.
- [S3 Object Ownership](https://docs.aws.amazon.com/AmazonS3/latest/userguide/about-object-ownership.html): ACLs disabled by default on new buckets.
- [S3 replication](https://docs.aws.amazon.com/AmazonS3/latest/userguide/replication.html): live replication, Batch Replication and the RTC 15-minute SLA.
- [What S3 replication replicates](https://docs.aws.amazon.com/AmazonS3/latest/userguide/replication-what-is-isnot-replicated.html): delete-marker replication by configuration version, and version deletes that are not replicated.
- [Sharing objects with presigned URLs](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html): reuse until expiry and the expiry limit set by temporary credentials.
- [AWS CLI `s3 sync`](https://docs.aws.amazon.com/cli/latest/reference/s3/sync.html): the size and modification-time rules that select files to upload.
- [Virtual hosting of buckets](https://docs.aws.amazon.com/AmazonS3/latest/userguide/VirtualHosting.html): path-style and virtual-hosted-style URLs and the delayed deprecation.
- [Data integrity protections for Amazon S3](https://docs.aws.amazon.com/sdkref/latest/guide/feature-dataintegrity.html): default CRC checksums and the `request_checksum_calculation` and `response_checksum_validation` settings.
- [AWS CLI S3 configuration](https://docs.aws.amazon.com/cli/latest/topic/s3-config.html): `addressing_style` and `multipart_threshold`.
- [AWS CLI `s3`](https://docs.aws.amazon.com/cli/latest/reference/s3/) and [`s3api`](https://docs.aws.amazon.com/cli/latest/reference/s3api/) command reference, including [`presign`](https://docs.aws.amazon.com/cli/latest/reference/s3/presign.html), which creates `GET` URLs only, and its expiry limits.
- [Troubleshooting SigV4 signing](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_sigv-troubleshooting.html): causes of `SignatureDoesNotMatch`.
- [MinIO repository](https://github.com/minio/minio) and [MinIO AIStor editions](https://www.min.io/pricing): archived community code and AIStor license terms.
- [MinIO client repository](https://github.com/minio/mc): the `mc` commands and flags, including `alias`, `mirror`, `retention`, `ilm rule`, `quota` and `admin`.
- [RustFS repository](https://github.com/rustfs/rustfs): license, release line and feature status.
- [RustFS Helm chart on Artifact Hub](https://artifacthub.io/packages/helm/rustfs/rustfs): the official chart, its repository, its OCI registry location, the credential check and the default region.
- [RustFS Docker deployment guide](https://docs.rustfs.com/en/installation/container/docker): the container image, ports, health endpoint and environment variables.
- [Ceph releases](https://docs.ceph.com/en/latest/releases/) and [Ceph Object Gateway](https://docs.ceph.com/en/latest/radosgw/): active release lines and RGW features.
- [Garage configuration reference](https://garagehq.deuxfleurs.fr/documentation/reference-manual/configuration/): replication factor behavior.
- [SeaweedFS](https://github.com/seaweedfs/seaweedfs): license and releases.
