---
title: "Object Storage Field Manual"
description: "The S3 object model, the aws and mc command sets against any S3-compatible store, access policies, versioning, lifecycle, presigned URLs, replication, and the state of self-hosted S3."
sidebar:
  label: "Object Storage"
  order: 66
---

Download the [Object Storage PDF](/field-manuals/object_storage.pdf) for offline use, the [EPUB](/field-manuals/epub/object_storage.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#object-storage-field-manual).

## About This Manual

This manual covers the S3 object storage model and the command-line tools that operate it: `aws s3` and `aws s3api` from the AWS CLI, and the MinIO client `mc`. It then covers access policies, versioning, lifecycle rules, presigned URLs, replication and the self-hosted S3-compatible servers. Bulk transfer tools (`rclone`, `s5cmd`) and end-to-end checksum verification belong to [the Moving Data manual](/docs/moving_data/), and backup strategy to [the Backup and Recovery manual](/docs/backup_recovery/). You need a shell, the AWS CLI v2, and credentials for a bucket on AWS or on a self-hosted store; [the AWS manual](/docs/aws/) covers CLI setup and IAM.

It was written against the **AWS CLI v2** (2.43 line) and the Amazon S3 User Guide, together with the project pages of each self-hosted server named in [Self-Hosted Options](#self-hosted-options) and the [Deploy RustFS](#deploy-rustfs) examples, which pin **RustFS 1.0.7** and its Helm chart, version **1.0.7**, checked on 2026-12-12. Every command works against AWS S3 or any S3-compatible store: add `--endpoint-url` and nothing else changes. Examples use the endpoint `https://s3.example.test` and a bucket named `example-bucket`; replace both with your real values.

## What It Is

Object storage keeps data as whole objects in a flat namespace and serves them over HTTP. You do not mount it or edit a file in place: you `PUT` an object, `GET` it back, `LIST` what exists, and `DELETE` it. That model trades file-system features for near-unlimited scale, cheap capacity and access from anywhere that can make an HTTPS request.

A concrete example: a nightly job writes `backup-2026-12-09.tar.zst` to the bucket `example-bucket` under the key `backups/site1/backup-2026-12-09.tar.zst`. Any authorized host can later fetch that exact object by name, list everything under `backups/site1/`, or let a lifecycle rule delete it after 90 days.

Amazon S3 defined the API, and "S3-compatible" now describes a whole ecosystem of servers that speak it. In a platform, object storage is where backups ([restic](/docs/backup_recovery/), [Velero](/docs/velero/), pgBackRest), container registry layers ([Harbor](/docs/harbor/)), logs, build artifacts and large message payloads end up. The rest of this manual assumes that model.

## The S3 Model, in Plain Words

Four ideas explain almost every S3 behavior, including the surprising ones.

**Buckets, objects and keys.** A **bucket** is a named container created in one region. Names are globally unique within a provider and become part of the URL. An **object** is bytes plus metadata, stored under a **key**: a UTF-8 string, not a file path. The namespace inside a bucket is flat. Keys like `logs/2026/12/09/host1.gz` contain slashes by convention only; there are no real directories, nothing to create ahead of time, and nothing to rename. A "rename" is a copy followed by a delete, which on a million objects is a million copies.

**Consistency.** Since December 2020, Amazon S3 gives strong read-after-write consistency: a completed `PUT` is immediately visible to `GET`, `HEAD` and `LIST`, and a `DELETE` takes effect immediately. S3 has no transactions across objects. Two writers racing on the same key get last-writer-wins unless they use **conditional writes**: an `If-None-Match: *` header refuses to overwrite an existing key, and `If-Match` refuses to overwrite an object whose ETag (the server's identifier for that version of the content) has changed. A losing writer gets `412 Precondition Failed`. Confirm that a self-hosted store supports the same consistency and conditional writes before you design around them.

**Multipart upload.** A single `PUT` carries at most 5 GB, and AWS recommends multipart from about 100 MB. A multipart upload has three steps: initiate, upload parts (5 MiB to 5 GiB each, up to 10,000 parts, in any order and in parallel, each retryable alone), then complete, which assembles the parts into one object. That caps an object at 10,000 parts of 5 GiB, about 48.8 TiB. The AWS CLI switches to multipart on its own above 8 MB (`multipart_threshold`). Two consequences matter:

- The ETag of a multipart object is not an MD5 of the content, so never verify integrity by comparing ETags. Current AWS CLI and SDK releases send a CRC checksum with every upload by default, and S3 validates and stores it; [the Moving Data manual](/docs/moving_data/) covers verification end to end.
- An upload that is initiated but never completed or aborted keeps its parts as billable storage until something cleans it up. [Versioning and Lifecycle Rules](#versioning-and-lifecycle-rules) shows the rule that does.

**Metadata versus tags.** Metadata (`Content-Type`, custom `x-amz-meta-*` pairs, up to 2 KB of user-defined metadata) describes the object, and changing it means rewriting the object. Tags are up to ten key-value pairs per object that you can change without touching the data, and lifecycle rules and access policies can match on them. Tags are the operational handle; metadata is descriptive.

## Command Sets

Two command-line clients cover the day-to-day work. For any non-AWS endpoint, add `--endpoint-url` to `aws` commands.

### aws s3: Everyday Operations

`aws s3` works with files and prefixes the way `cp` and `ls` do. Create a bucket:

```console
$ aws s3 mb s3://example-bucket --endpoint-url https://s3.example.test
```

Upload a file; multipart starts automatically above the threshold:

```console
$ aws s3 cp backup.tar.zst s3://example-bucket/backups/site1/ --endpoint-url https://s3.example.test
```

Preview a mirror of a local directory to a prefix. `--delete` makes it a true mirror that removes remote objects no longer present locally, and `--dryrun` only prints what would happen:

```console
$ aws s3 sync ./reports s3://example-bucket/reports/ --delete --dryrun --endpoint-url https://s3.example.test
```

List a prefix with human-readable sizes and a total:

```console
$ aws s3 ls s3://example-bucket/backups/ --human-readable --summarize --endpoint-url https://s3.example.test
```

Remove an object:

```console
$ aws s3 rm s3://example-bucket/reports/draft.pdf --endpoint-url https://s3.example.test
```

### aws s3api: The Full API

`aws s3api` exposes every S3 API operation one to one. These are the ones you reach for most.

Check an object's existence, size, checksum and storage class without downloading it:

```console
$ aws s3api head-object --bucket example-bucket --key backups/site1/backup.tar.zst --checksum-mode ENABLED --endpoint-url https://s3.example.test
```

List objects with the paginated call the SDKs use:

```console
$ aws s3api list-objects-v2 --bucket example-bucket --prefix backups/ --max-items 100 --endpoint-url https://s3.example.test
```

Upload only if the key does not exist yet, so a second writer cannot silently overwrite the first:

```console
$ aws s3api put-object --bucket example-bucket --key locks/job-42 --body job-42.json --if-none-match "*" --endpoint-url https://s3.example.test
```

Find incomplete multipart uploads that are still billing storage:

```console
$ aws s3api list-multipart-uploads --bucket example-bucket --endpoint-url https://s3.example.test
```

### mc: The MinIO Client

`mc` names each endpoint as an alias, which makes it a convenient client for any S3-compatible store. The `minio/mc` repository is archived and receives no fixes (see [Self-Hosted Options](#self-hosted-options)). Existing binaries still work against any S3 endpoint, but prefer `aws` or `rclone` for new automation.

Register an endpoint once:

```console
$ mc alias set lab https://s3.example.test <access-key> <secret-key>
```

List buckets at that alias:

```console
$ mc ls lab
```

Mirror a local directory into a bucket and keep watching for changes:

```console
$ mc mirror --watch ./data lab/example-bucket/data
```

Show a bucket's versioning status:

```console
$ mc version info lab/example-bucket
```

### Bulk Moves

For many objects, very large objects, or transfers between S3 and another kind of storage, use a tool built for throughput: `rclone` for cross-system sync and carrying data across an air gap, and `s5cmd` for highly parallel copies within S3. [The Moving Data manual](/docs/moving_data/#moving-data-by-object-store) owns both, along with checksum verification of the result.

## Access Policy Anatomy

Before you change what a bucket keeps, settle who can touch it. S3 separates authentication from authorization.

Every request is authenticated with **Signature Version 4 (SigV4)**: the client builds a canonical form of the request, derives a signing key scoped to a date, region and service from its secret key, and sends an HMAC signature. You never hand-roll this, but its shape explains the signature failures in [When It Breaks](#when-it-breaks).

Authorization comes from policy statements attached to identities (IAM policies) or to the bucket (bucket policies). A minimal policy granting list, read and write on one prefix:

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

The distinction that trips everyone once: bucket-level actions (`s3:ListBucket`, `s3:GetBucketVersioning`) name the bucket ARN with no trailing path, and object-level actions (`s3:GetObject`, `s3:PutObject`) name `arn:aws:s3:::<bucket>/*` or a narrower path. Get this backward and the policy denies everything with nothing more useful than `403`.

On AWS, three defaults shape every new bucket: Block Public Access is on, ACLs are disabled (Object Ownership is "Bucket owner enforced", so the bucket owner owns every object and only policies grant access), and objects are encrypted at rest with S3-managed keys (SSE-S3). Public access therefore has to be built on purpose; nothing inherits it by accident.

## Versioning and Lifecycle Rules

With access settled, decide what the bucket remembers and for how long. Turning on versioning makes a bucket keep every version of every key. An overwrite stacks a new version, and a plain `DELETE` writes a **delete marker** instead of destroying data, so "the file is gone" usually means "the latest version is a marker". Recovery is removing the marker or copying an older version forward. Versioning can be suspended once enabled, but never fully turned off.

Turn on versioning:

```console
$ aws s3api put-bucket-versioning --bucket example-bucket --versioning-configuration Status=Enabled --endpoint-url https://s3.example.test
```

List every version and delete marker under a prefix, the command you need after a bad deletion:

```console
$ aws s3api list-object-versions --bucket example-bucket --prefix reports/ --endpoint-url https://s3.example.test
```

Every noncurrent version bills as storage until a lifecycle rule expires it, so versioning without a noncurrent-version expiration rule is a slow leak. A lifecycle rule, by example, that moves objects under `backups/` to a cheaper storage class after 30 days, expires old versions after 60 days and aborts abandoned multipart uploads after 7 days:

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

`STANDARD_IA` (Standard-Infrequent Access) is an AWS storage class with a 30-day minimum before transition; self-hosted stores either ignore storage-class transitions or map them to tiers you configure. Apply the rule:

```console
$ aws s3api put-bucket-lifecycle-configuration --bucket example-bucket --lifecycle-configuration file://lifecycle.json --endpoint-url https://s3.example.test
```

Read it back to confirm the rules landed as intended:

```console
$ aws s3api get-bucket-lifecycle-configuration --bucket example-bucket --endpoint-url https://s3.example.test
```

Give every production bucket at least the incomplete-multipart-upload rule; it costs nothing and stops an invisible billing leak. The exception is a bucket that a backup tool manages itself, such as Longhorn's backupstore, which must not have lifecycle rules underneath it (see [the Longhorn manual](/docs/longhorn/)).

For backups that no credential may delete early, S3 Object Lock adds write-once retention on top of versioning. [The Backup and Recovery manual](/docs/backup_recovery/) covers its modes and when to use each.

## Presigned URLs

Sometimes a person or device without credentials needs one object. Any authenticated caller can mint a **presigned URL**: an ordinary S3 URL carrying query-string authentication derived from the signer's own credentials, granting one operation (a `GET` or `PUT` of one key) until an expiry you choose. The recipient needs no account, SDK or credential; `curl` is enough. The URL carries the signer's permissions at the moment it is used, so revoking the signer's access breaks every URL it minted, and a URL signed with temporary credentials stops working when those credentials expire.

Mint a one-hour download link:

```console
$ aws s3 presign s3://example-bucket/reports/q3.pdf --expires-in 3600 --endpoint-url https://s3.example.test
```

The default expiry is 3600 seconds and the maximum is 604800 seconds (seven days). Presigned URLs are the standard answer to "let this customer download one file" and "let this device upload its report without embedding a credential". They do not replace a bucket policy when the access pattern is recurring; mint them per request, keep expiries short, and never log a full URL where the log outlives the expiry.

## Replication

Replication copies objects from one versioned bucket to another, in the same region or across regions, optionally filtered by prefix or tag and optionally changing storage class. On AWS it is asynchronous. **Live replication** copies only objects written after the rule exists; **S3 Batch Replication** copies objects that existed before, and retries ones that failed. S3 Replication Time Control (RTC) adds a service-level agreement to replicate 99.99 percent of new objects within 15 minutes. Self-hosted stores implement their own bucket or site replication with the same basic shape.

**Replication is not backup.** It copies your mistakes, including a deletion or a bulk overwrite by a bad script, as faithfully as it copies everything else. Treat it as an availability and geography tool, and keep an independent backup for anything you cannot afford to lose; see [the Backup and Recovery manual](/docs/backup_recovery/).

## Self-Hosted Options

When the data must stay on your own hardware, or on a network with no cloud at all, you run an S3-compatible server. Evaluate any "S3-compatible" claim on four axes: API fidelity (versioning, object lock, conditional writes, checksums), consistency model, durability mechanism, and project health. The last axis shifted hard in 2025 and 2026.

| System | Status (checked 2026-12-09) | License | Durability Mechanism | Notes |
| --- | --- | --- | --- | --- |
| MinIO | Community repository archived and marked "no longer maintained"; community edition was source-only before that. Development continues in the commercial AIStor product | AGPLv3 (archived code); AIStor editions are commercially licensed | Erasure coding | AIStor Free is single-node only and prohibits redistribution. Existing community deployments keep running but get no security fixes; plan a migration |
| RustFS | Active; 1.0.7 released 2026-11-26, 1.0.x line current (checked 2026-12-12) | Apache 2.0 | Erasure coding | Versioning, object lock, lifecycle and replication listed as available; reading MinIO's on-disk format is in preview, so test a migration path before you rely on it |
| Ceph RGW | Active; part of Ceph (current release line Umbrella, v21.2) | LGPL (mostly), open source | Replication or erasure coding, shared with the whole Ceph cluster | Strong fidelity (versioning, object lock, multisite replication); real operational weight, a platform rather than a binary |
| Garage | Active, v2.x line (2.6.0 released 2026-11-24) | AGPLv3 | Replication with a configurable factor; three copies across zones is the usual production choice | Small clusters and geo-distribution over unreliable links; core S3 coverage, not full fidelity |
| SeaweedFS | Active, v4.x line | Apache 2.0 | Replication (a blob store with an S3 gateway) | Built for very many small objects; verify advanced S3 features against your workload before committing a backup design to it |

For a new self-hosted build at the end of 2026, evaluate Ceph RGW first if you can carry the weight of a full storage platform or already run one. For a smaller, focused deployment, compare RustFS (closest to the MinIO operating model, permissive license, young project), Garage (multi-site over weak links) and SeaweedFS (many small files). Do not start a new estate on community MinIO: the codebase is archived and receives no security fixes.

## Deploy RustFS

[Self-Hosted Options](#self-hosted-options) names RustFS as the closest replacement for a new self-hosted build, so this section deploys it. RustFS ships an official container image and an official Helm chart, so both apply. It does not ship plain Kubernetes manifests outside that chart; [On Kubernetes With Manifests](#on-kubernetes-with-manifests) explains why that subsection is skipped.

:::caution
These steps deploy one RustFS node with one disk, which has no redundancy and is a lab starting point only. A production cluster needs the multiple nodes and drives that RustFS's own documentation sizes for erasure coding.
:::

### On Kubernetes With Helm

Choose Helm when you already run a Kubernetes cluster and want the chart to create the Secret, ConfigMap, PersistentVolumeClaims and workload for you. The project publishes the official chart, [`rustfs/rustfs` on Artifact Hub](https://artifacthub.io/packages/helm/rustfs/rustfs), from the HTTPS repository at `https://charts.rustfs.com` and an identical copy in the OCI registry at `oci://ghcr.io/rustfs/charts/rustfs`. The chart's default mode is distributed (a StatefulSet of at least two pods); setting `mode.standalone.enabled: true` switches it to the single pod this lab uses.

Add the chart repository:

```console
$ helm repo add rustfs https://charts.rustfs.com
```

Pull the latest index:

```console
$ helm repo update
```

Save the settings a reader actually changes for a single-node lab as `values.yaml`. The chart already sets a non-root security context (UID 10001) and HTTP liveness and readiness probes; this file only overrides the mode, the image tag, the storage class, resource requests and limits, and the lab credential check:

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

Wait for the pod to report ready:

```console
$ kubectl get pods -n rustfs -w
```

Forward the S3 API port to your workstation. The command stays in the foreground:

```console
$ kubectl port-forward -n rustfs svc/rustfs-svc 9000:9000
```

In a separate terminal, prove the server answers the S3 API:

```console
$ aws s3 ls --endpoint-url http://localhost:9000
```

An empty list is the expected result on a fresh instance. It proves RustFS answered the request, not that a bucket exists yet.

### On Kubernetes With Manifests

RustFS does not publish a plain manifest set outside the Helm chart. The chart itself renders the Secret, ConfigMap, Service, PersistentVolumeClaims and workload, so hand-writing the same resources would duplicate it and drift the next time the chart changes. The project's other Kubernetes path is a separate operator (`rustfs/operator`, built around a `Tenant` custom resource) that was at v0.0.9 and under active development as of this check; it is not stable enough to document here as an install path.

### With Docker Compose

Choose Compose when you want RustFS on one host without a Kubernetes cluster, for a lab or a small internal tool. Save this as `compose.yaml`:

```yaml
services:
  rustfs:
    image: rustfs/rustfs:1.0.7
    depends_on:
      volume-permission-helper:
        condition: service_completed_successfully
    ports:
      - "9000:9000"
      - "9001:9001"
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

The helper container runs once to make the volume writable by RustFS's non-root user (UID 10001), then exits. The `depends_on` condition holds the RustFS container until the helper finishes.

Start the stack:

```console
$ docker compose up -d
```

Confirm both containers are up and the healthcheck passes:

```console
$ docker compose ps
```

Prove the server answers the S3 API:

```console
$ aws s3 ls --endpoint-url http://localhost:9000
```

These steps are a lab starting point. For production, keep real credentials out of the values file and the Compose environment with a secret manager instead ([the Secrets manual](/docs/secrets/)), put RustFS behind TLS, either terminated in front of it or through the chart's own `tls.existingSecret` ([the TLS Certificates manual](/docs/tls_certificates/)), run RustFS's distributed mode across the nodes and drives its documentation sizes for your durability target, and keep an independent backup of anything you cannot afford to lose ([the Backup and Recovery manual](/docs/backup_recovery/)).

## When It Breaks

### 403 Forbidden or AccessDenied

Symptom: every request to an object or bucket you believe you can reach returns `403`.

Check what the policy grants, matching each action against the bucket-versus-object ARN distinction in [Access Policy Anatomy](#access-policy-anatomy). Then check for a deny you cannot see from the bucket: an explicit `Deny` in another policy, Block Public Access refusing a policy that would make the bucket public, or a KMS key policy that does not let you decrypt. [The AWS manual](/docs/aws/) walks through the IAM side, including the policy simulator.

### 404 Not Found on a Key That Exists

Symptom: a `GET` or `HEAD` on a key you are sure exists returns `404`.

Check the key for a typo, including case; S3 keys are case-sensitive and there is no fuzzy matching. If versioning is on, check whether the current version is a delete marker:

```console
$ aws s3api list-object-versions --bucket example-bucket --prefix <key> --endpoint-url https://s3.example.test
```

A `404` on a known-good key in a versioned bucket usually means the latest version is a delete marker, not that the object never existed.

### SignatureDoesNotMatch or RequestTimeTooSkewed

Symptom: requests fail with `SignatureDoesNotMatch`, sometimes intermittently, or with `RequestTimeTooSkewed`.

`SignatureDoesNotMatch` means the signature the server computed differs from the one you sent. It is not a permissions error, so editing policies never fixes it. Check the causes in this order:

1. The secret key does not match the access key ID. A trailing space or newline copied from a file or environment variable is enough.
2. A proxy or load balancer changed headers, the path or the query string after the client signed the request. Test against the endpoint directly.
3. The client signs for a different region than the endpoint expects. Many self-hosted servers accept any region string; some require their configured one.
4. A client sends checksum headers the server does not handle (see the next entry).

`RequestTimeTooSkewed` means the client clock is more than 15 minutes from the server's. Check the client clock in UTC:

```console
$ date -u
```

Fix time synchronization on the client; [the Linux and systemd manual](/docs/linux_systemd/) covers `chrony` and `timedatectl`.

### InvalidLocationConstraint on a Self-Hosted Store

Symptom: `aws s3 mb` or `aws s3api create-bucket` fails with `InvalidLocationConstraint`, while `aws s3 ls` against the same endpoint works.

The AWS CLI sends a `LocationConstraint` built from its own configured region, and the server rejects it when that region does not match the one it answers to. RustFS defaults to `us-east-1`. Check the region the CLI is about to send:

```console
$ aws configure get region
```

Set the region the server expects for that call, either with `--region` or `AWS_DEFAULT_REGION`:

```console
$ aws s3 mb s3://example-bucket --region us-east-1 --endpoint-url https://s3.example.test
```

### Uploads Fail Against a Self-Hosted Store After a Client Upgrade

Symptom: uploads that worked before an AWS CLI or SDK upgrade now fail against a self-hosted store, often with a signature, header or `InvalidRequest` error, while AWS itself works.

Current AWS CLI and SDK releases calculate a CRC checksum for every upload and validate checksums on download by default. Older or lighter S3-compatible servers do not understand those headers. Upgrade the server if a fixed release exists. Otherwise, tell the client to send checksums only when an operation requires them:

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

S3 accepts two URL shapes. **Virtual-hosted style** puts the bucket in the host name (`https://<bucket>.s3.<region>.amazonaws.com/<key>`); **path style** puts it in the path (`https://s3.<region>.amazonaws.com/<bucket>/<key>`). AWS supports both and prefers virtual-hosted style; it announced the deprecation of path style in 2019, delayed it in 2020, and still serves both styles in every region. Many self-hosted servers expect path style unless you configure a wildcard DNS record and a domain for virtual hosts. The AWS CLI default, `auto`, uses virtual-hosted style whenever the bucket name allows it, so force path style for that endpoint:

```console
$ aws configure set default.s3.addressing_style path
```

Other clients have their own switch; Velero, for example, uses `s3ForcePathStyle` (see [the Velero manual](/docs/velero/)).

## Quick Reference

| Task | Command |
| --- | --- |
| Make a bucket | `aws s3 mb s3://example-bucket` |
| Upload (multipart automatic) | `aws s3 cp <file> s3://example-bucket/<prefix>/` |
| Mirror a directory, preview first | `aws s3 sync <dir> s3://example-bucket/<prefix>/ --delete --dryrun` |
| List with sizes | `aws s3 ls s3://example-bucket/<prefix>/ --human-readable --summarize` |
| Temporary download link | `aws s3 presign s3://example-bucket/<key> --expires-in 3600` |
| Inspect one object | `aws s3api head-object --bucket example-bucket --key <key> --checksum-mode ENABLED` |
| List programmatically | `aws s3api list-objects-v2 --bucket example-bucket --prefix <p>` |
| Write only if absent | `aws s3api put-object --bucket example-bucket --key <key> --body <file> --if-none-match "*"` |
| Enable versioning | `aws s3api put-bucket-versioning --bucket example-bucket --versioning-configuration Status=Enabled` |
| See versions and delete markers | `aws s3api list-object-versions --bucket example-bucket --prefix <p>` |
| Apply lifecycle rules | `aws s3api put-bucket-lifecycle-configuration --bucket example-bucket --lifecycle-configuration file://lifecycle.json` |
| Find incomplete multipart uploads | `aws s3api list-multipart-uploads --bucket example-bucket` |
| Force path-style addressing | `aws configure set default.s3.addressing_style path` |
| Checksums only when required | `aws configure set request_checksum_calculation when_required` |
| Register an endpoint (mc) | `mc alias set lab https://s3.example.test <access-key> <secret-key>` |
| Live mirror (mc) | `mc mirror --watch <dir> lab/example-bucket/<prefix>` |

| RustFS Deploy Task | Command |
| --- | --- |
| Add the official chart repository | `helm repo add rustfs https://charts.rustfs.com` |
| Install the pinned chart | `helm install rustfs rustfs/rustfs --version 1.0.7 -n rustfs --create-namespace -f values.yaml` |
| Start the lab Compose deployment | `docker compose up -d` |
| Verify the S3 API answers | `aws s3 ls --endpoint-url http://localhost:9000` |

| Limit or Default (AWS S3) | Value |
| --- | --- |
| Single `PUT` | 5 GB |
| Multipart part size | 5 MiB to 5 GiB, last part any size |
| Parts per upload | 10,000 |
| Largest object | About 48.8 TiB |
| AWS CLI multipart threshold | 8 MB |
| Tags per object | 10 |
| Presigned URL expiry | 3600 s default, 604800 s maximum |
| Allowed clock skew | 15 minutes |

## Sources

- [Amazon S3 User Guide](https://docs.aws.amazon.com/AmazonS3/latest/userguide/): the object model, versioning, lifecycle and policies.
- [S3 multipart upload limits](https://docs.aws.amazon.com/AmazonS3/latest/userguide/qfacts.html) and [uploading objects](https://docs.aws.amazon.com/AmazonS3/latest/userguide/upload-objects.html): part sizes, part count, single `PUT` and maximum object size.
- [S3 conditional writes](https://docs.aws.amazon.com/AmazonS3/latest/userguide/conditional-writes.html): `If-None-Match`, `If-Match` and the `412` response.
- [S3 Object Ownership](https://docs.aws.amazon.com/AmazonS3/latest/userguide/about-object-ownership.html): ACLs disabled by default on new buckets.
- [S3 replication](https://docs.aws.amazon.com/AmazonS3/latest/userguide/replication.html): live replication, Batch Replication and the RTC 15-minute SLA.
- [Virtual hosting of buckets](https://docs.aws.amazon.com/AmazonS3/latest/userguide/VirtualHosting.html): path-style and virtual-hosted-style URLs and the delayed deprecation.
- [Data integrity protections for Amazon S3](https://docs.aws.amazon.com/sdkref/latest/guide/feature-dataintegrity.html): default CRC checksums and the `request_checksum_calculation` and `response_checksum_validation` settings.
- [AWS CLI S3 configuration](https://docs.aws.amazon.com/cli/latest/topic/s3-config.html): `addressing_style` and `multipart_threshold`.
- [AWS CLI `s3`](https://docs.aws.amazon.com/cli/latest/reference/s3/) and [`s3api`](https://docs.aws.amazon.com/cli/latest/reference/s3api/) command reference, including [`presign`](https://docs.aws.amazon.com/cli/latest/reference/s3/presign.html) expiry limits.
- [Troubleshooting SigV4 signing](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_sigv-troubleshooting.html): causes of `SignatureDoesNotMatch`.
- [MinIO repository](https://github.com/minio/minio) and [MinIO AIStor editions](https://www.min.io/pricing): archived community code and AIStor license terms.
- [RustFS repository](https://github.com/rustfs/rustfs): license, release line and feature status.
- [RustFS Helm chart on Artifact Hub](https://artifacthub.io/packages/helm/rustfs/rustfs): the official chart, its repository and its OCI registry location.
- [RustFS Docker deployment guide](https://docs.rustfs.com/en/installation/container/docker): the container image, ports, health endpoint and environment variables.
- [Ceph releases](https://docs.ceph.com/en/latest/releases/) and [Ceph Object Gateway](https://docs.ceph.com/en/latest/radosgw/): active release lines and RGW features.
- [Garage configuration reference](https://garagehq.deuxfleurs.fr/documentation/reference-manual/configuration/): replication factor behavior.
- [SeaweedFS](https://github.com/seaweedfs/seaweedfs): license and releases.
