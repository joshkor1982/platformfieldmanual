---
title: "Object Storage Field Manual"
description: "The S3 model, the mc and aws s3 command sets against any S3-compatible store, lifecycle, presigned URLs, and the self-hosted field."
sidebar:
  label: "Object Storage"
  order: 54
---

## About This Manual

This manual covers the S3 object storage model and the command-line tools that operate it: `aws s3` and `aws s3api`, `mc`, and the flags you need from `rclone` and `s5cmd`. Every command works against AWS S3 or any S3-compatible self-hosted store; swap `--endpoint-url` and the alias target and nothing else changes.

Commands were checked against the AWS CLI v2 reference, the MinIO client (`mc`) documentation, and `rclone` 1.7x docs on 2026-12-09. AWS S3 has delivered strong read-after-write consistency for all requests since December 2020; this manual assumes that model and flags any compatible store that still ships the older, weaker one.

Examples use a documentation endpoint, `https://s3.example.test`, and a bucket named `example-bucket`. Replace both with your real values; nothing else in a command changes. The `$` prompt is not typed.

## The S3 Model, in Plain Words

A **bucket** is a named container created in one region. Names are globally unique within a provider and become part of the URL. An **object** is bytes (up to 5 TiB on AWS) plus metadata, stored under a **key**: a UTF-8 string, not a file path. The namespace inside a bucket is flat. Keys like `logs/2026/12/09/host1.gz` contain slashes by convention only; there are no real directories, nothing to create ahead of time, and nothing to rename. A "rename" is a copy followed by a delete, which on a million objects is a million copies. Most object storage anti-patterns trace back to forgetting this.

**Consistency.** Since December 2020, S3 gives strong read-after-write consistency: a completed PUT is immediately visible to GET, HEAD, and LIST, and a DELETE is immediately effective. What it still does not give you: transactions across objects, or any coordination between two writers racing on the same key. Last write wins. Verify a self-hosted store claims the same model before you design around it; some older or lighter-weight implementations still ship the weaker eventual-consistency behavior S3 retired years ago.

**Multipart upload.** Anything past a modest size (AWS recommends starting around 100 MB; a single PUT caps at 5 GB) uploads as a multipart transfer: initiate, upload parts (5 MiB to 5 GiB each, up to 10,000 parts, any order, in parallel, each retryable alone), then complete, which assembles the parts into one object atomically. Two consequences to remember: the ETag of a multipart object is not an MD5 of the content, so verify integrity with checksums (CRC32C or SHA-256), not ETag comparison; and an upload that is initiated but never completed or aborted sits there as billable storage until something cleans it up.

**Keys versus metadata versus tags.** Metadata (`Content-Type`, custom `x-amz-meta-*` pairs) describes the object but requires a full rewrite to change. Tags are up to ten key-value pairs you can change without touching the object, and they are what lifecycle rules and access policies match on. Tags are the operational handle; metadata is descriptive only.

## Command Sets

Four tools cover nearly everything. For any non-AWS endpoint, add `--endpoint-url` to `aws` commands.

### aws s3: Everyday Operations

Create a bucket:

```console
$ aws s3 mb s3://example-bucket --endpoint-url https://s3.example.test
```

Upload a file (multipart engages automatically above the size threshold):

```console
$ aws s3 cp backup.tar.zst s3://example-bucket/backups/site1/ --endpoint-url https://s3.example.test
```

Mirror a local directory to a prefix, previewing first (`--delete` makes it a true mirror that removes remote files no longer present locally):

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

### aws s3api: the Full API

`s3api` exposes every operation verbatim. The ones you reach for most:

Check an object's existence, size, and storage class without downloading it:

```console
$ aws s3api head-object --bucket example-bucket --key backups/site1/backup.tar.zst --endpoint-url https://s3.example.test
```

List objects with the paginated call every SDK actually uses:

```console
$ aws s3api list-objects-v2 --bucket example-bucket --prefix backups/ --max-items 100 --endpoint-url https://s3.example.test
```

Turn on versioning:

```console
$ aws s3api put-bucket-versioning --bucket example-bucket --versioning-configuration Status=Enabled --endpoint-url https://s3.example.test
```

List every version and delete marker under a prefix, the command you need on a bad-deletion day:

```console
$ aws s3api list-object-versions --bucket example-bucket --prefix reports/ --endpoint-url https://s3.example.test
```

Apply a lifecycle policy from a file:

```console
$ aws s3api put-bucket-lifecycle-configuration --bucket example-bucket --lifecycle-configuration file://lifecycle.json --endpoint-url https://s3.example.test
```

Find incomplete multipart uploads quietly billing storage:

```console
$ aws s3api list-multipart-uploads --bucket example-bucket --endpoint-url https://s3.example.test
```

### mc: a Generic S3 Client

`mc` treats every endpoint as a named alias, which makes it a convenient client for any S3-compatible store, not only the project it shipped with originally.

Register an endpoint once:

```console
$ mc alias set lab https://s3.example.test <access-key> <secret-key>
```

List buckets at that alias:

```console
$ mc ls lab
```

Continuously mirror a local directory into a bucket, watching for changes:

```console
$ mc mirror --watch ./data lab/example-bucket/data
```

Check a bucket's versioning and lifecycle configuration in one place:

```console
$ mc version info lab/example-bucket
```

### rclone: Cross-System Sync and Airgap Moves

`rclone` speaks S3, GCS, Azure Blob, SFTP, and dozens more, which makes it the right tool whenever two sides of a transfer are not both S3.

Configure a remote interactively once:

```console
$ rclone config
```

Sync a bucket down to local disk you can carry across a gap:

```console
$ rclone sync lab:example-bucket/backups /mnt/transfer/backups --progress
```

Push that disk's contents up into a disconnected estate's store on the far side:

```console
$ rclone sync /mnt/transfer/backups airgap:example-bucket/backups --progress
```

Verify both sides match by checksum, the step that turns a copy into a verified delivery:

```console
$ rclone check lab:example-bucket/backups /mnt/transfer/backups --checksum
```

### s5cmd: When Transfer Speed Matters

`s5cmd` is built for one thing: parallelism. For many-object or large-object jobs it beats `aws s3 cp` by a wide margin.

Bulk-copy a prefix with a wildcard:

```console
$ s5cmd --endpoint-url https://s3.example.test cp 's3://example-bucket/logs/2026/*' /data/logs/
```

Run a whole manifest of operations concurrently from a file:

```console
$ s5cmd --endpoint-url https://s3.example.test run operations.txt
```

Use `aws` for IAM-heavy and AWS-native work, `rclone` for cross-system sync and airgap moves, `s5cmd` when transfer time is the bottleneck, and `mc` when administering a MinIO-lineage server or when you just want one client for everything.

## Versioning and Lifecycle Rules

Turning on versioning makes a bucket keep every version of every key. An overwrite stacks a new version; a plain DELETE writes a **delete marker** instead of destroying anything, so "the file is gone" really means "the latest version is a marker," and recovery is removing the marker or copying an older version forward. Versioning is per bucket and, once enabled, can be suspended but never fully turned off.

The cost is real: every noncurrent version bills as storage until a lifecycle rule expires it. Versioning without a noncurrent-version expiration rule is a slow leak.

A lifecycle rule, by example, transitioning objects to a cheaper class after 30 days, expiring old versions after 60, and cleaning up abandoned multipart uploads after 7:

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

Apply it and read it back to confirm the rules landed as intended:

```console
$ aws s3api put-bucket-lifecycle-configuration --bucket example-bucket --lifecycle-configuration file://lifecycle.json --endpoint-url https://s3.example.test
```

```console
$ aws s3api get-bucket-lifecycle-configuration --bucket example-bucket --endpoint-url https://s3.example.test
```

Every production bucket should carry at minimum the incomplete-multipart-upload rule; it costs nothing and prevents a specific, invisible billing leak.

## Presigned URLs

Any authenticated caller can mint a presigned URL: an ordinary S3 URL carrying query-string authentication derived from the signer's own credentials, granting one specific operation (GET or PUT on one key) until an expiry you choose. The recipient needs no AWS account, SDK, or credential; `curl` is enough. A presigned URL inherits the signer's permissions at the moment it is used, so revoking the signer kills every URL it minted.

Mint a one-hour download link:

```console
$ aws s3 presign s3://example-bucket/reports/q3.pdf --expires-in 3600 --endpoint-url https://s3.example.test
```

Presigned URLs are the standard answer to "let this customer download one file" and "let this device upload its report without embedding a credential." They are not a substitute for a bucket policy when the access pattern is recurring or many-to-many; mint them per request, keep expiries short, and never log the full URL anywhere that outlives the expiry.

## Replication

Replication copies new objects from one versioned bucket to another, same region or cross region, optionally filtered by prefix or tag, optionally changing storage class. It is asynchronous, typically seconds to minutes, and it only applies to objects written after the replication rule exists.

**Replication is not backup.** It faithfully replicates your mistakes, including a deletion, in the same handful of seconds it replicates everything else. Treat it as an availability and geography tool, and keep an independent backup (see the [Backup and Recovery Field Manual](/docs/backup_recovery)) for anything you cannot afford to lose to a bad script or a compromised credential.

## Self-Hosted Options

Evaluate any "S3-compatible" claim on four axes: API fidelity (does it support versioning, object lock, multipart checksums), consistency model, durability mechanism, and project health. The field shifted hard between 2025 and 2026 on the last axis.

| System | Current Status (checked 2026-12-09) | License | Durability Mechanism | Notes |
| --- | --- | --- | --- | --- |
| MinIO | Community repository archived read-only since April 2026; development continues only in the commercial AIStor product | AGPLv3 (archived code); AIStor is commercial | Erasure coding | Do not design a new build around the archived community line; existing deployments keep working but need a succession plan |
| Ceph RGW | Active; part of the Ceph storage platform | LGPL/GPL mix, open source | Erasure coding (shared with the whole Ceph cluster) | Strong fidelity (versioning, object lock, multisite replication); real operational weight, a platform, not a binary |
| Garage | Active, v2.x line | AGPLv3 | Three-way replication | Small clusters, geo-distribution over flaky links; core S3 coverage, not full fidelity |
| SeaweedFS | Active, v4.x line | Apache 2.0 | Replication (Haystack-style blob store with an S3 gateway) | Built for billions of small objects; verify advanced features against your workload before committing a backup design to it |

For a new self-hosted build in late 2026, evaluate Ceph RGW first if you can carry the operational weight of a full storage platform or already run one; Garage or SeaweedFS for a smaller, more focused deployment. Do not start a new estate on community MinIO: the repository is archived, and you would be adopting a dead codebase on day one.

## Access Policy Anatomy

Every request is authenticated by Signature Version 4 (SigV4): the client canonicalizes the request, derives a signing key scoped to date, region, and service, and sends an HMAC signature. You will never hand-roll this, but its shape explains real failures later in this manual.

Authorization is a separate layer, built from policy statements. A minimal policy granting list-and-read-write on one prefix only:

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

The distinction that trips everyone once: bucket-level actions (`s3:ListBucket`, `s3:GetBucketVersioning`) name the bucket ARN with no trailing path; object-level actions (`s3:GetObject`, `s3:PutObject`) name `arn:...:bucket/*`. Get this backward and the policy denies everything with no useful error beyond `403`.

Three defaults define the current security posture and are worth stating explicitly in any review: public access is blocked for every new bucket unless deliberately opened, ACLs are disabled in favor of pure policy ownership, and public access must therefore be constructed on purpose, never inherited by accident.

## When It Breaks

### 403 Forbidden

Symptom: every request to an object or bucket you believe you have access to returns `403`.

Check what the policy actually grants, matching the action against the bucket-versus-object ARN distinction above. The second most common cause is Block Public Access silently overriding a bucket policy that tries to grant public access; check the account and bucket-level Block Public Access settings before assuming the policy itself is wrong.

### 404 Not Found

Symptom: a `GET` or `HEAD` on a key you are sure exists returns `404`.

Check for a typo in the key, including case; S3 keys are case-sensitive and there is no fuzzy matching. If versioning is enabled, confirm you are not hitting a delete marker:

```console
$ aws s3api list-object-versions --bucket example-bucket --prefix <key> --endpoint-url https://s3.example.test
```

A `404` on a known-good key under versioning usually means the current version is a delete marker, not that the object never existed.

### SignatureDoesNotMatch

Symptom: a request that should be straightforward authentication fails with `SignatureDoesNotMatch`, often "intermittently."

This error means the signature math did not reproduce, not that the credentials are wrong; a wrong secret key usually produces a cleaner access-denied error. Three causes cover nearly every case:

Clock skew between the client and the service. SigV4 signatures are time-bound; check the client clock:

```console
$ date -u
```

A proxy or load balancer rewriting headers after the request was signed. Anything that strips or reorders headers between the client and the service invalidates the signature; test by hitting the endpoint directly, bypassing the proxy.

A region mismatch between the signing region and the endpoint actually receiving the request. For a self-hosted store, confirm the region string configured in the client matches what the store expects; many S3-compatible servers accept any string but some validate it strictly.

### Path-Style Versus Virtual-Host-Style Endpoints

Symptom: requests fail against a self-hosted endpoint with a DNS resolution error, or succeed against AWS but fail against a self-hosted store with the same client configuration (or the reverse).

AWS S3 supports two URL shapes: virtual-host style (`https://<bucket>.s3.<region>.amazonaws.com/<key>`) and path style (`https://s3.<region>.amazonaws.com/<bucket>/<key>`). AWS deprecated path-style access for new buckets years ago and expects virtual-host style; many self-hosted S3-compatible servers default to path style and either do not support virtual-host style at all or require explicit DNS wildcard configuration to support it. Force path style explicitly when targeting a self-hosted endpoint rather than relying on a client's default:

```console
$ aws s3 ls s3://example-bucket --endpoint-url https://s3.example.test --no-sign-request
```

If that still fails against a self-hosted store, check whether the client needs an explicit path-style flag or configuration setting; `aws configure set s3.addressing_style path` sets it for the AWS CLI specifically.

## Command Cheat Sheet

| Task | Command |
| --- | --- |
| Make a bucket | `aws s3 mb s3://example-bucket` |
| Upload (multipart automatic) | `aws s3 cp <file> s3://example-bucket/<prefix>/` |
| Mirror a directory, preview first | `aws s3 sync <dir> s3://example-bucket/<prefix>/ --delete --dryrun` |
| List with sizes | `aws s3 ls s3://example-bucket/<prefix>/ --human-readable --summarize` |
| Temporary download link | `aws s3 presign s3://example-bucket/<key> --expires-in 3600` |
| Inspect one object | `aws s3api head-object --bucket example-bucket --key <key>` |
| List programmatically | `aws s3api list-objects-v2 --bucket example-bucket --prefix <p>` |
| Enable versioning | `aws s3api put-bucket-versioning --bucket example-bucket --versioning-configuration Status=Enabled` |
| See versions and delete markers | `aws s3api list-object-versions --bucket example-bucket --prefix <p>` |
| Apply lifecycle rules | `aws s3api put-bucket-lifecycle-configuration --bucket example-bucket --lifecycle-configuration file://lifecycle.json` |
| Find incomplete multipart uploads | `aws s3api list-multipart-uploads --bucket example-bucket` |
| Register an endpoint (mc) | `mc alias set lab https://s3.example.test <access-key> <secret-key>` |
| Live mirror (mc) | `mc mirror --watch <dir> lab/example-bucket/<prefix>` |
| Cross-system or airgap sync | `rclone sync <src-remote>:<bucket>/<p> <dst> --progress` |
| Verify a transfer by checksum | `rclone check <src> <dst> --checksum` |
| Bulk parallel copy | `s5cmd cp 's3://example-bucket/<prefix>/*' <dir>/` |

## Sources

- AWS S3 User Guide: [https://docs.aws.amazon.com/AmazonS3/latest/userguide/](https://docs.aws.amazon.com/AmazonS3/latest/userguide/)
- S3 consistency model: [https://aws.amazon.com/s3/consistency/](https://aws.amazon.com/s3/consistency/)
- S3 multipart upload: [https://docs.aws.amazon.com/AmazonS3/latest/userguide/mpuoverview.html](https://docs.aws.amazon.com/AmazonS3/latest/userguide/mpuoverview.html)
- AWS CLI `s3` and `s3api` command reference: [https://docs.aws.amazon.com/cli/latest/reference/s3/](https://docs.aws.amazon.com/cli/latest/reference/s3/) and [https://docs.aws.amazon.com/cli/latest/reference/s3api/](https://docs.aws.amazon.com/cli/latest/reference/s3api/)
- rclone documentation: [https://rclone.org/docs/](https://rclone.org/docs/)
- s5cmd: [https://github.com/peak/s5cmd](https://github.com/peak/s5cmd)
- Ceph RADOS Gateway: [https://docs.ceph.com/en/latest/radosgw/](https://docs.ceph.com/en/latest/radosgw/)
- Garage documentation: [https://garagehq.deuxfleurs.fr/documentation/](https://garagehq.deuxfleurs.fr/documentation/)
- SeaweedFS: [https://github.com/seaweedfs/seaweedfs](https://github.com/seaweedfs/seaweedfs)
