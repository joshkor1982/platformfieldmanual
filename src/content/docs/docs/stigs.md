---
title: "STIGs in Practice Field Manual"
description: "Get the right STIG and SCAP content, scan hosts and images with OpenSCAP, turn results into STIG Viewer checklists, apply and verify fixes, write exceptions an assessor accepts, and keep fixed findings from coming back."
sidebar:
  label: "STIGs in Practice"
  order: 71
---

Download the [STIGs in Practice PDF](/field-manuals/stigs.pdf) for offline use, the [EPUB](/field-manuals/epub/stigs.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#stigs-in-practice-field-manual).

## About This Manual

This manual covers the hands-on STIG work a platform engineer does each week: scanning hosts, images and Kubernetes nodes, turning results into checklists, applying fixes, writing exceptions and keeping systems compliant between assessments. It is for the engineer who opens it the week before an assessment, or the morning a scan shows 140 open findings. To scan a host or image today, start at [Deploy the STIG Tooling](#deploy-the-stig-tooling). To fill in a checklist from scan results, go to [Turn Results Into a Checklist](#turn-results-into-a-checklist). If a fix broke a working system, go to [STIG Settings That Break Systems](#stig-settings-that-break-systems). Read [the Compliance manual](/docs/compliance/) first, at least its section [STIGs: From a Rule to a Control Finding](/docs/compliance/#stigs-from-a-rule-to-a-control-finding); it owns the controls and the authorization decision that STIG results feed.

Every version, file name, flag and command was checked against DISA, NIST and project sources on 2026-12-12. The manual is written against the DISA **RHEL 9 STIG V2R10** (benchmark date 30 Sep 2026; 445 rules), **Ubuntu 24.04 LTS STIG V1R7** (30 Sep 2026), **Kubernetes STIG V2R6** (01 Apr 2026), **Container Platform SRG V2R5** (30 Sep 2026), **STIG Viewer 3.8.0** with its user guide V1R8 (13 Aug 2026), and DISA's SCAP Compliance Checker, **SCC 5.15**. The tooling is **ComplianceAsCode content 0.1.83** (released 2026-11-27) and its Ansible Galaxy role **RedHatOfficial.rhel9_stig 0.1.83**, **OpenSCAP 1.3.16** as packaged in Red Hat Universal Base Image (UBI) 9.9 (upstream also released 1.4.6 on 2026-10-22) and **OpenSCAP 1.3.9** as packaged in Ubuntu 24.04, **STIG Manager 1.6.21** (2026-12-11) and the **Compliance Operator 1.8.2**. None of these tools is a CNCF project. The `$` is the shell prompt; do not type it.

## Purpose and Scope

A STIG (Security Technical Implementation Guide) is a configuration rulebook for one product, published by DISA (the Defense Information Systems Agency). Each rule says what must be true, how to check it and how to fix it. The RHEL 9 STIG, for example, has a rule that locks an account after three failed logons, with the exact line to look for in `/etc/security/faillock.conf` and the line to add when it is missing. Department of Defense (DoD) systems must meet the STIGs for every product they run. The checklist that records each rule's status is the core evidence behind a DoD authorization. DISA publishes each STIG as an XML file in XCCDF (Extensible Configuration Checklist Description Format), a standard format for lists of rules, so that tools can read it.

Three kinds of guide get confused, so separate them first:

| Guide | Who Publishes It | What It Covers |
| --- | --- | --- |
| SRG (Security Requirements Guide) | DISA | A technology class, such as "container platform" or "web server". Requirements, not product settings |
| STIG | DISA, often written with the vendor | One product, such as RHEL 9 or Kubernetes. Implements an SRG with exact settings |
| CIS Benchmark | Center for Internet Security | One product, consensus guidance with Level 1 and Level 2 profiles; not a DoD requirement |

When a product has no STIG, you assess it against its SRG. The Kubernetes STIG implements the Container Platform SRG; the RHEL 9 STIG implements the General Purpose Operating System SRG.

Every rule carries a severity, the **CAT** (category): CAT I (`high` in the XCCDF file) directly enables a loss of confidentiality, integrity or availability, CAT II (`medium`) can lead to one, and CAT III (`low`) degrades protections. A finding is a rule the system does not meet. Open CAT I findings generally block an authorization. Fix CAT I first, then CAT II.

Each rule also carries a chain of identifiers that ends at a NIST SP 800-53 control. Here is the faillock rule from the RHEL 9 STIG V2R10, as the XCCDF file records it:

| ID | Value | Meaning |
| --- | --- | --- |
| Vuln ID (Group ID) | `V-258054` | Stable across releases |
| Rule ID | `SV-258054r958736_rule` | Changes its `r` suffix when the rule text is revised |
| STIG ID | `RHEL-09-411075` | Product requirement number |
| SRG ID | `SRG-OS-000329-GPOS-00128` | The SRG requirement it implements |
| CCI | `CCI-000044`, `CCI-002238` | DISA Control Correlation Identifiers |
| 800-53 Rev 5 | `AC-7 a`, `AC-7 b` | The controls those CCIs map to in DISA's CCI list |

The Rule ID's revision suffix matters more in daily work than any other field: scanners and checklists match on it, and a mismatch is the most common reason results fail to import. [The Compliance manual](/docs/compliance/#map-stig-rules-to-controls) shows how to follow CCIs to controls across a whole STIG.

STIG work follows one loop, and this manual follows it in order: get the STIG and the scanner content, scan, record each rule's status in a checklist, fix what you can, document what you cannot, and scan again so that fixed findings stay fixed. The figure shows that loop for one asset.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/stigs-light.svg" alt="The STIG loop for one asset. Two downloads start it: SCAP content, such as the SCAP Security Guide data stream ssg-rhel9-ds.xml, which the scanner runs, and the DISA STIG zip, whose manual XCCDF file becomes a new STIG Viewer checklist with every rule Not Reviewed. 1: OpenSCAP (oscap xccdf eval with the stig profile) reads the target, a host, an image or a node, through a read-only mount. 2: it writes results, the ARF evidence file and the --stig-viewer file. 3: STIG Viewer imports the --stig-viewer file into the checklist, matching each result on Rule ID and revision. 4: for failed rules, oscap generates a fix, such as an Ansible playbook, from the ARF. 5: the fix is applied to the target, and the target is scanned again. 6: open findings that cannot be fixed become exceptions in the checklist: Not Applicable with proof, or Open with a POA&amp;M entry." width="760" height="376" loading="lazy" />
  <img class="fig-d" src="/diagrams/stigs-dark.svg" alt="" aria-hidden="true" width="760" height="376" loading="lazy" />
  <figcaption>The scanner and the checklist start from two different downloads, so a scan result only lands in the checklist when its Rule ID and revision match. Failed rules loop back through a fix and a rescan; the ones you cannot fix leave the loop as written exceptions.</figcaption>
</figure>

## The STIGs You Will Meet

Before you download anything, know which STIGs apply to your system. Most platform work touches the same few, and their rule counts tell you how much work an assessment is: every rule needs a status in the checklist.

| STIG or SRG | Release (Date) | Rules | CAT I / II / III |
| --- | --- | --- | --- |
| RHEL 9 STIG | V2R10 (30 Sep 2026) | 445 | 29 / 401 / 15 |
| Ubuntu 24.04 LTS STIG | V1R7 (30 Sep 2026) | 195 | 17 / 161 / 17 |
| Kubernetes STIG | V2R6 (01 Apr 2026) | 92 | 18 / 74 / 0 |
| Container Platform SRG | V2R5 (30 Sep 2026) | 188 | 8 / 177 / 3 |

**Operating system STIGs** carry most of the volume: authentication (faillock, password quality, and PAM, the Pluggable Authentication Modules that run every login), audit, cryptography, file systems and mount options, services (SSH, USBGuard for USB device control, and fapolicyd for application allow-listing) and logon banners. [The Linux Hardening manual](/docs/linux_hardening/) explains the controls themselves.

**The Kubernetes STIG** checks the control plane and node components, not your workloads' code. By rule title, about 20 rules cover the API server, 20 the kubelet, 14 etcd, and a few each the controller manager, scheduler, PKI (public key infrastructure) certificate files, Pod Security Admission and Secrets. Its CAT I rules include anonymous authentication off on the API server and kubelet, the kubelet read-only port disabled, explicit kubelet authorization, Secrets encrypted at rest and not stored in environment variables, and Pod Security Admission configured. Watch for two problems. First, its check text (the steps a rule gives for checking it) assumes kubeadm file paths, which the RKE2 and k3s distributions do not use. Second, some rules describe APIs removed from current Kubernetes; [Findings You Cannot Fix](#findings-you-cannot-fix) shows how to record them. RKE2 has its own vendor STIG; [the Compliance manual](/docs/compliance/#stigs-from-a-rule-to-a-control-finding) shows its configuration. [The Kubernetes Security manual](/docs/kubernetes_security/) covers the RBAC (role-based access control) and Pod Security settings these rules check.

**The Container Platform SRG** is the parent requirement set for Kubernetes distributions. Assess a distribution with no STIG against it, and read it when a STIG rule seems odd: the SRG says what the rule is for.

**Application STIGs** cover the software on top. DISA's library includes web server STIGs (Apache HTTP Server 2.4, Microsoft IIS 10.0, F5 NGINX) under the Web Server SRG V4R4, and database STIGs such as Microsoft SQL Server 2022 and Crunchy Data Postgres 16 V1R3. Application STIGs often split into a server STIG and a site or instance STIG, and each needs its own checklist.

## Get the STIGs and the Scanner Content

Once you know which STIGs apply, you download two kinds of file: the STIG itself, which a human reads and a checklist is built from, and SCAP content, which a scanner runs. SCAP (Security Content Automation Protocol) is the family of XML formats that encodes automated checks; XCCDF is the part that lists the rules. OpenSCAP is an open-source SCAP scanner, and its command is `oscap`.

DISA publishes everything in the public [STIG library](https://www.cyber.mil/stigs/downloads/). Each STIG is a zip: `U_RHEL_9_V2R10_STIG.zip` holds the manual XCCDF file (`U_RHEL_9_STIG_V2R10_Manual-xccdf.xml`), an overview PDF and the revision history. Products with automated checks also get a SCAP benchmark zip, such as `U_RHEL_9_V2R10_STIG_SCAP_1-3_Benchmark.zip`. DISA updates STIGs in quarterly release cycles, with out-of-cycle releases between them. Every file carries its version (`V2R10`) and benchmark date; record both with your results.

Download the RHEL 9 STIG:

```console
$ curl -sfLO https://dl.dod.cyber.mil/wp-content/uploads/stigs/zip/U_RHEL_9_V2R10_STIG.zip
```

A SCAP benchmark rarely automates the whole STIG. DISA's RHEL 9 V2R10 benchmark automates 393 of the 445 rules, so 52 always need a human. The Kubernetes STIG ships as a manual XCCDF file only.

Three sources of scanner content matter:

- **DISA SCAP benchmarks**, the official automated checks, written for [SCC](#the-dod-scanners-scc-and-evaluate-stig) and runnable in OpenSCAP.
- **SCAP Security Guide**, the content built by the ComplianceAsCode project (BSD-3-Clause). Each release ships one data stream per product (`ssg-rhel9-ds.xml`, `ssg-ubuntu2404-ds.xml`). A data stream is one XML file that bundles the rules, their checks and the profiles; a profile is a named selection of rules, and the `stig` profile selects the STIG rules. Each release also ships generated Bash and Ansible remediation. Release 0.1.83 aligns RHEL 9 to STIG V2R10, RHEL 10 to V1R3 and Ubuntu 24.04 to V1R6.
- **NIWC Atlantic content**, the SCAP 1.4 benchmarks the Naval Information Warfare Center publishes for SCC each quarter, including some products DISA ships as manual-only.

Scanner content often targets an older STIG release than the newest one. On 2026-12-12 the current Ubuntu 24.04 STIG is V1R7, while the newest SCAP Security Guide targets V1R6, and 53 rules changed revision between them. Check which release a profile targets before every scan:

```console
$ oscap info --profile xccdf_org.ssgproject.content_profile_stig ssg-ubuntu2404-ds.xml
```

The description line names the STIG release the profile targets, for example `align to the DISA STIG for Canonical Ubuntu 24.04 LTS V1R6`. NIST's [National Checklist Program](https://ncp.nist.gov/repository) indexes the same STIGs and SCAP content if the DISA site is unreachable.

## Deploy the STIG Tooling

STIG work has two deployable pieces: a scanner and an optional tracker that keeps findings over time. This section packages OpenSCAP as a container image with pinned content, runs it against an image and a host, runs it on Kubernetes as a Job that scans a node, and runs the STIG Manager tracker with Docker Compose. Helm does not apply: OpenSCAP has no chart, and the Compliance Operator (an OpenSCAP-based operator from ComplianceAsCode) is an OpenShift operator whose Helm chart is unpublished and whose STIG profiles cover only OpenShift and Red Hat CoreOS. On other distributions it gives you no STIG content, so this manual skips it.

### Build the Scanner Image

A scanner image with the content built in lets every scan you compare use the same scanner and content release, which an assessor asks you to prove, as long as you run them all from one image digest. It also carries into a disconnected site as one artifact. The UBI 9 repositories ship `openscap-scanner` (which includes `oscap-chroot`) but not the SCAP Security Guide, so you add the upstream content.

Download the ComplianceAsCode release:

```console
$ curl -sfLO https://github.com/ComplianceAsCode/content/releases/download/v0.1.83/scap-security-guide-0.1.83.zip
```

Download its checksum file:

```console
$ curl -sfLO https://github.com/ComplianceAsCode/content/releases/download/v0.1.83/scap-security-guide-0.1.83.zip.sha512
```

Verify the download. The command prints `OK` when the file matches its checksum:

```console
$ shasum -a 512 -c scap-security-guide-0.1.83.zip.sha512
scap-security-guide-0.1.83.zip: OK
```

Unpack it:

```console
$ unzip -q scap-security-guide-0.1.83.zip
```

Copy the RHEL 9 and RHEL 10 data streams into the current directory, where the `Dockerfile` goes:

```console
$ cp scap-security-guide-0.1.83/ssg-rhel9-ds.xml scap-security-guide-0.1.83/ssg-rhel10-ds.xml .
```

Save the `Dockerfile`:

```dockerfile
# OpenSCAP scanner with pinned ComplianceAsCode content built in.
FROM registry.access.redhat.com/ubi9/ubi:9.9
RUN dnf -y install openscap-scanner \
 && dnf clean all \
 && mkdir -p /results /host
COPY ssg-rhel9-ds.xml ssg-rhel10-ds.xml /content/
LABEL org.opencontainers.image.title="oscap-scanner" \
      org.opencontainers.image.version="1.3.16-ssg0.1.83"
WORKDIR /results
ENTRYPOINT ["oscap"]
CMD ["--version"]
```

Build it with a tag that names both versions:

```console
$ docker build -t registry.example.test/stig/oscap-scanner:1.3.16-ssg0.1.83 .
```

The tag and label name OpenSCAP 1.3.16, but `dnf install` takes whatever version the UBI repository holds on the day you build, and `ubi9/ubi:9.9` is a tag that Red Hat can move. Confirm which scanner package the image actually holds:

```console
$ docker run --rm --entrypoint rpm registry.example.test/stig/oscap-scanner:1.3.16-ssg0.1.83 -q openscap-scanner
```

If the version differs from the tag, retag the image with the version it reports before you push it. Push the image, record the digest that `docker push` prints along with the package version and the content checksum you verified, and run every scan you compare from `registry.example.test/stig/oscap-scanner@sha256:<digest>`. When you need rebuilds that produce the same image, also pin the base image by digest and install from a fixed repository snapshot.

Confirm the scanner runs and sees the STIG profile:

```console
$ docker run --rm registry.example.test/stig/oscap-scanner:1.3.16-ssg0.1.83 info --profiles /content/ssg-rhel9-ds.xml
```

The output includes `xccdf_org.ssgproject.content_profile_stig:DISA STIG for Red Hat Enterprise Linux 9`. This image scans RHEL-family targets only: the RHEL build of OpenSCAP lacks the `dpkginfo` probe that Ubuntu content needs. For Ubuntu, build a second image `FROM ubuntu:24.04` with `apt-get install -y openscap-scanner`. That package has no `oscap-chroot`, so set the two environment variables that `oscap-chroot` sets: `OSCAP_PROBE_ROOT=/host` points every check at the mounted filesystem, and `OSCAP_EVALUATION_TARGET=chroot:///host` names that target in the results.

### Scan a Container Image From Outside

With the scanner image built, scan your first target: a container image. Scanning from outside leaves the image untouched. You unpack its filesystem into a volume and point the scanner at it. Unpacking inside a Linux container keeps the file owners and modes that the ownership rules check.

Create a stopped container from the image you want to scan:

```console
$ docker create --name scan-target registry.access.redhat.com/ubi9/ubi:9.9
```

Create a volume for its filesystem:

```console
$ docker volume create scan-rootfs
```

Stream the filesystem into the volume, unpacking it as root inside the scanner image:

```console
$ docker export scan-target | docker run -i --rm --entrypoint tar -v scan-rootfs:/rootfs registry.example.test/stig/oscap-scanner:1.3.16-ssg0.1.83 -xf - -C /rootfs
```

Scan it with the STIG profile, writing every result format you will need later:

```console
$ docker run --rm --entrypoint oscap-chroot -v scan-rootfs:/host:ro -v "$PWD/results:/results" registry.example.test/stig/oscap-scanner:1.3.16-ssg0.1.83 /host xccdf eval --profile xccdf_org.ssgproject.content_profile_stig --results /results/results.xml --results-arf /results/arf.xml --report /results/report.html --stig-viewer /results/stig-viewer.xml /content/ssg-rhel9-ds.xml > eval.txt
```

The command exits `2` because some rules failed. Count the results:

```console
$ grep '^Result' eval.txt | sort | uniq -c
   8 Result	fail
 404 Result	notapplicable
   1 Result	notchecked
  64 Result	pass
```

Most rules report `notapplicable` because the content marks boot, kernel, audit and service rules as applying to machines, not container filesystems. The eight failures are real image settings, such as no FIPS crypto policy (FIPS 140 is the US standard for validated cryptographic modules), `localpkg_gpgcheck` off and permissive umasks; two are CAT I. Keep the `scan-target` container and the `scan-rootfs` volume for now: [Tailor the Profile Instead of Editing Content](#tailor-the-profile-instead-of-editing-content) scans the same volume again and then removes both.

### Scan a Linux Host With the Container

The same image scans the host it runs on by mounting the host's `/` read-only. Run this on a RHEL 9 host:

```console
$ sudo docker run --rm --entrypoint oscap-chroot -v /:/host:ro -v "$PWD/results:/results" registry.example.test/stig/oscap-scanner:1.3.16-ssg0.1.83 /host xccdf eval --profile xccdf_org.ssgproject.content_profile_stig --results-arf /results/host-arf.xml /content/ssg-rhel9-ds.xml
```

Docker's default capabilities include `SYS_CHROOT` and `DAC_OVERRIDE`, which `oscap-chroot` needs to enter `/host` and read root-only files such as `/etc/shadow`. Some probes (the parts of OpenSCAP that collect one kind of system data) cannot read a mounted filesystem: the `uname` probe warns `Requested offline mode is not supported`. Take kernel-dependent results from the packaged `oscap` run directly on the host, as [the Compliance manual](/docs/compliance/#scan-a-rhel-host-against-the-stig) shows.

### On Kubernetes With Manifests: Scan a Node With a Job

On Kubernetes, the same image scans a node from a Job pinned to that node. The Job mounts the node's `/` read-only, scans it, and leaves the results on the node, where a log shipper or your next pipeline step collects them. Push the scanner image to your registry first, and install `kubectl` with access to the cluster ([the Kubernetes manual](/docs/kubernetes/) covers both). Save this as `stig-scan.yaml`:

```yaml
apiVersion: v1
kind: Namespace
metadata:
  name: stig-scan
  labels:
    # hostPath volumes are not allowed under the baseline or restricted levels.
    pod-security.kubernetes.io/enforce: privileged
---
apiVersion: batch/v1
kind: Job
metadata:
  name: stig-scan-node-1
  namespace: stig-scan
spec:
  backoffLimit: 0
  ttlSecondsAfterFinished: 86400
  template:
    metadata:
      labels:
        app.kubernetes.io/name: stig-scan
    spec:
      restartPolicy: Never
      nodeSelector:
        kubernetes.io/hostname: node-1          # the node to scan
      tolerations:
        - operator: Exists                      # also scan tainted control plane nodes
      automountServiceAccountToken: false
      containers:
        - name: oscap
          image: registry.example.test/stig/oscap-scanner:1.3.16-ssg0.1.83
          command: ["/bin/sh", "-c"]
          args:
            - |
              oscap-chroot /host xccdf eval \
                --profile xccdf_org.ssgproject.content_profile_stig \
                --results-arf "/results/$(date -u +%Y%m%dT%H%M%SZ)-arf.xml" \
                /content/ssg-rhel9-ds.xml > /tmp/eval.txt
              rc=$?
              grep '^Result' /tmp/eval.txt | sort | uniq -c
              echo "oscap exit code: $rc"
              # 0 all rules passed, 2 some rules failed; anything else is a broken scan
              [ "$rc" -eq 0 ] || [ "$rc" -eq 2 ]
          resources:
            requests:
              cpu: 250m
              memory: 512Mi
            limits:
              memory: 1Gi
          securityContext:
            runAsUser: 0                        # needs root to read files such as /etc/shadow
            allowPrivilegeEscalation: false
            readOnlyRootFilesystem: true
            capabilities:
              drop: ["ALL"]
              add: ["SYS_CHROOT", "DAC_READ_SEARCH"]  # enter /host and read any file in it
          volumeMounts:
            - name: host
              mountPath: /host
              readOnly: true
            - name: results
              mountPath: /results
            - name: tmp
              mountPath: /tmp
      volumes:
        - name: host
          hostPath:
            path: /
            type: Directory
        - name: results
          hostPath:
            path: /var/lib/stig-scans
            type: DirectoryOrCreate
        - name: tmp
          emptyDir: {}
```

The shell wrapper matters. `oscap` exits `2` whenever a rule fails, which would mark every real scan as a failed Job. An error exits `1`, and a crash exits with codes such as `134`. The wrapper succeeds on `0` and `2` only. A Job runs once, so it has no readiness or liveness probe, and the capability set grants only the two the scan needs.

Apply it, replacing `node-1` with a node name from `kubectl get nodes`:

```console
$ kubectl apply -f stig-scan.yaml
```

Wait for the Job:

```console
$ kubectl -n stig-scan wait --for=condition=complete job/stig-scan-node-1 --timeout=300s
```

Read the summary it printed:

```console
$ kubectl -n stig-scan logs job/stig-scan-node-1
```

The ARF (Asset Reporting Format) results file lands in `/var/lib/stig-scans/` on the node. Create one Job per node from your pipeline. Check the counts, not only the Job status. On a kind (Kubernetes in Docker) test cluster, whose nodes run Debian 12, this Job completes with `477 Result notapplicable` and exit code `0`, because the RHEL content finds no RHEL to check. [Failure Modes and Fixes](#the-scan-passes-but-every-rule-is-not-applicable) covers that case.

### With Docker Compose: Run the STIG Manager Tracker

The scanner answers "what is wrong today". A tracker answers "who reviewed this rule, when, and what did they decide" across many assets and many scans. STIG Manager is an open-source web application from the US Navy (Naval Undersea Warfare Center, NUWC, Division Newport) that stores checklist reviews per asset, imports `.ckl`, `.cklb` and XCCDF results, and exports checklists for eMASS (Enterprise Mission Assurance Support Service), the DoD system of record for authorization packages. Its code is MIT-licensed except the web client, which is GPLv3. The project documents a Compose quick start with Keycloak for sign-in and MySQL for storage; its `stig-manager-auth` image is a demonstration Keycloak realm with sample users, built for amd64 only.

Save this as `compose.yaml`:

```yaml
# STIG Manager lab: API and web client, a demo Keycloak, and MySQL.
services:
  auth:
    # Demo Keycloak realm with sample users; replace with your own IdP for real use.
    image: nuwcdivnpt/stig-manager-auth:26.0.6
    platform: linux/amd64          # the image is published for amd64 only
    ports:
      - "127.0.0.1:8080:8080"
    healthcheck:
      test: ["CMD-SHELL", "exec 3<>/dev/tcp/127.0.0.1/8080"]
      interval: 15s
      timeout: 5s
      retries: 20
    restart: unless-stopped

  db:
    image: mysql:8.4.13
    environment:
      MYSQL_ROOT_PASSWORD: ${MYSQL_ROOT_PASSWORD:?set MYSQL_ROOT_PASSWORD}
      MYSQL_DATABASE: stigman
      MYSQL_USER: stigman
      MYSQL_PASSWORD: ${STIGMAN_DB_PASSWORD:?set STIGMAN_DB_PASSWORD}
    volumes:
      - stigman-db:/var/lib/mysql   # every review lives here; back it up
    healthcheck:
      test: ["CMD-SHELL", "mysqladmin ping -h 127.0.0.1 --silent"]
      interval: 10s
      timeout: 5s
      retries: 30
    restart: unless-stopped

  api:
    image: nuwcdivnpt/stig-manager:1.6.21
    init: true
    environment:
      STIGMAN_CLASSIFICATION: U
      STIGMAN_DB_HOST: db
      STIGMAN_DB_PASSWORD: ${STIGMAN_DB_PASSWORD:?set STIGMAN_DB_PASSWORD}
      STIGMAN_OIDC_PROVIDER: http://auth:8080/realms/stigman
      # The browser fetches tokens from this address; change it for remote users.
      STIGMAN_CLIENT_OIDC_PROVIDER: http://localhost:8080/realms/stigman
    ports:
      - "127.0.0.1:54000:54000"
    depends_on:
      db:
        condition: service_healthy
      auth:
        condition: service_healthy
    healthcheck:
      test: ["CMD", "wget", "-q", "-O", "/dev/null", "http://127.0.0.1:54000/api/op/configuration"]
      interval: 15s
      timeout: 5s
      retries: 20
    restart: unless-stopped

volumes:
  stigman-db:
```

Put the two passwords in a `.env` file beside it, readable only by you:

```ini
MYSQL_ROOT_PASSWORD=<generated-root-password>
STIGMAN_DB_PASSWORD=<generated-app-password>
```

Start the stack:

```console
$ docker compose up -d
```

Watch the services until all three report `healthy`. Keycloak takes about a minute:

```console
$ docker compose ps
```

Prove the API answers and print its version:

```console
$ curl -s http://127.0.0.1:54000/api/op/configuration
{"version":"1.6.21","commit":{"branch":"main","sha":"e1502f1519","tag":"1.6.21","describe":"1.6.21"},"lastMigration":50,"classification":"U"}
```

Open `http://localhost:54000` and sign in as a demo user listed on the [`stig-manager-auth` image page](https://hub.docker.com/r/nuwcdivnpt/stig-manager-auth). An administrator imports STIGs and creates a collection; users then import scan results into it.

These steps are a lab starting point. For production, replace the demo realm with your identity provider ([the Keycloak manual](/docs/keycloak/)), keep the passwords in a secrets store ([the Secrets manual](/docs/secrets/)), put TLS in front of the API ([the TLS Certificates manual](/docs/tls_certificates/)), and back up the MySQL volume ([the Backup and Recovery manual](/docs/backup_recovery/)). Mirror the scanner image into your own registry and pin it by digest.

## Read and Tailor a Scan

The scans above wrote several result files, and each has one job. Knowing which to keep saves a rescan when an assessor asks for evidence:

| Flag | File | Use It For |
| --- | --- | --- |
| `--report` | HTML report | Reading results; each rule links its STIG references and fix text |
| `--results` | XCCDF results | Machine processing; includes the benchmark, so rule references are inside |
| `--results-arf` | ARF (Asset Reporting Format) | The evidence file: results, the content that produced them, and the target |
| `--stig-viewer` | XCCDF results keyed by DISA Rule IDs | Importing into STIG Viewer |

Keep the ARF. It is large (39 MB for the UBI scan above, 2.5 MB gzipped), but it proves what you scanned, with what content and when, and it regenerates the HTML report at any time. On any host with the `openscap-scanner` package, run this in the `results` directory:

```console
$ oscap xccdf generate report --output report.html arf.xml
```

Without a local `oscap`, run the same command through the scanner image, with the results directory mounted:

```console
$ docker run --rm -v "$PWD/results:/results" registry.example.test/stig/oscap-scanner:1.3.16-ssg0.1.83 xccdf generate report --output /results/report.html /results/arf.xml
```

Each rule ends in one result. `pass` means the system meets the rule, and `fail` means it does not. `notapplicable` means the rule's platform condition is false on the target, such as a boot rule on a container. `notchecked` means the content has no automated check, so a human must decide. `error` and `unknown` mean the check could not run; treat them as Not Reviewed, never as a pass. `fixed` appears only after `--remediate`.

### Tailor the Profile Instead of Editing Content

Some rules do not fit your target, and some STIG values are left for your organization to choose. Do not edit the data stream to handle them: the next content release overwrites your edits. A tailoring file records your decisions in a separate file instead. It can deselect rules and set organization-defined values. This one extends the STIG profile for container images: it drops the resolver rule, because the container runtime writes `/etc/resolv.conf` at start, and sets the shell timeout. Save it as `tailoring.xml`:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<xccdf:Tailoring xmlns:xccdf="http://checklists.nist.gov/xccdf/1.2"
                 id="xccdf_test.example_tailoring_stig_container">
  <xccdf:version time="2026-12-12T00:00:00">1</xccdf:version>
  <xccdf:Profile id="xccdf_test.example_profile_stig_container"
                 extends="xccdf_org.ssgproject.content_profile_stig">
    <xccdf:title>DISA STIG for RHEL 9, container images</xccdf:title>
    <!-- The container runtime writes /etc/resolv.conf at start; see the exception record. -->
    <xccdf:select idref="xccdf_org.ssgproject.content_rule_network_configure_name_resolution"
                  selected="false"/>
    <!-- Organization-defined value: interactive session timeout in seconds. -->
    <xccdf:set-value idref="xccdf_org.ssgproject.content_value_var_accounts_tmout">600</xccdf:set-value>
  </xccdf:Profile>
</xccdf:Tailoring>
```

Scan the unpacked image again with the tailoring file mounted, selecting the new profile ID:

```console
$ docker run --rm --entrypoint oscap-chroot -v scan-rootfs:/host:ro -v "$PWD/tailoring.xml:/tailoring.xml:ro" -v "$PWD/results:/results" registry.example.test/stig/oscap-scanner:1.3.16-ssg0.1.83 /host xccdf eval --tailoring-file /tailoring.xml --profile xccdf_test.example_profile_stig_container --results-arf /results/tailored-arf.xml /content/ssg-rhel9-ds.xml
```

Against the UBI image, the failures drop from eight to seven. A deselected rule still needs a checklist status: tailoring removes the rule from the scan, not the requirement from the STIG. Keep the file in Git with a note on why each rule is out. `autotailor` writes the same file from the command line, as [the Node and VM Hardening manual](/docs/node_hardening/#automate-stig-and-cis-baselines-at-scale) shows.

When you finish with the image, remove the scratch container. This deletes only the stopped copy, not the image:

```console
$ docker rm scan-target
```

Remove the volume that holds the unpacked filesystem. The result files in `results/` stay:

```console
$ docker volume rm scan-rootfs
```

## Turn Results Into a Checklist

An assessor does not accept raw scan results; the checklist is what you deliver. A checklist is one STIG applied to one asset (one host, image or cluster), with a status, finding details and comments for every rule. DISA's STIG Viewer builds and edits checklists.

### STIG Viewer and Checklist Files

STIG Viewer 3.8.0 is the current release; DISA publishes it for Windows and Linux only. It replaced STIG Viewer 2 and the SRG/STIG Applicability Guide. The two checklist formats:

| Format | Written By | Content |
| --- | --- | --- |
| `.ckl` | STIG Viewer 2 | XML; STIG Viewer 3 still imports it (Import V2 Checklist) and exports it |
| `.cklb` | STIG Viewer 3 | JSON; the native format, which eMASS now imports |

Every rule in a checklist carries these fields, and assessors read all of them:

| Field | What Goes In It |
| --- | --- |
| Status | Open, Not a Finding, Not Applicable or Not Reviewed |
| Finding Details | The evidence: the command you ran, its output, the date and the host |
| Comments | Context, mitigations, the POA&M (Plan of Action and Milestones) reference, who reviewed it |
| Severity Override | Low, Medium or High, only with a written Severity Override Reason |
| Target data | Host name, IP address, MAC address, fully qualified domain name (FQDN) and technology area of the asset |

The four statuses mean different things to an assessor. Open means the asset does not meet the rule. Not a Finding means it does. Not Applicable means the condition the rule checks does not exist on this asset. Not Reviewed means nobody has decided yet. A new checklist starts with every rule Not Reviewed, and your job is to move each one to one of the other three, with evidence.

### Import Scan Results

You do not need to fill a checklist by hand for the rules a scanner checked. STIG Viewer imports XCCDF results directly: in a checklist, choose Import, then Import XCCDF or CMRS Results, and load the `--stig-viewer` file. (CMRS, Continuous Monitoring and Risk Scoring, is a DoD reporting format; you need only the XCCDF part of this menu item.) Before it applies anything, it shows three counts: results whose Rule ID and revision both match, results that match the Rule ID but not the revision, and results that match nothing. By default it imports only exact matches. **Include loosely matched results** brings in the rest, and each of those needs a human check, because the rule text changed after the scanner content was written.

The scanner's own vocabulary maps onto checklist statuses like this:

| OpenSCAP Result | Checklist Status |
| --- | --- |
| `pass` | Not a Finding |
| `fail` | Open |
| `notapplicable` | Not Applicable, with a reason in Comments |
| `notchecked`, `error`, `unknown`, or no result | Not Reviewed |

A scanner `notapplicable` on an image means the content excluded that platform, not that the rule's condition is absent. Give each one a reason, such as "host control; see the node checklist". Older scanners can also write an empty `--stig-viewer` file; [Failure Modes and Fixes](#the---stig-viewer-file-has-no-rule-results) covers it.

### Convert Results to a STIG Viewer CSV With a Script

When the `--stig-viewer` file is empty, or you want to count revision mismatches before you import, convert the results yourself. STIG Viewer 3 also imports a CSV file with twelve fixed column headers, listed in its user guide. This script writes that file: it reads a `--results` or ARF file, follows each scanner rule to the DISA Rule IDs it cites, keeps the worst status per DISA rule, and flags revision mismatches. When the scanner checked an older revision of a rule, the script writes `Not Reviewed` instead of `Not a Finding` or `Not Applicable`, records the scanner's status and every revision it cited in Finding Details, and counts the row; an `Open` result stays `Open`. Set the final status only after you review the rule against its current check text. It reads the references from the content, so it works with any OpenSCAP version. It needs only Python 3 and its standard library. Save it as `results_to_checklist.py`:

```python
"""Turn an OpenSCAP XCCDF results file into a STIG Viewer 3 CSV import file."""
import csv
import sys
import xml.etree.ElementTree as ET

XCCDF12 = "{http://checklists.nist.gov/xccdf/1.2}"
STATUS = {"pass": "Not a Finding", "fail": "Open", "notapplicable": "Not Applicable"}
RANK = ["Not Applicable", "Not a Finding", "Not Reviewed", "Open"]
HEADER = ["Benchmark ID", "Rule ID", "Status", "Comments", "Finding Details",
          "Severity Override", "Severity Override Reason", "FQDN", "IP Address",
          "MAC Address", "Host Name", "Technology Area"]

stig_file, results_file, host, out_file = sys.argv[1:5]


def base(rule_id):
    """SV-257821r1286926_rule -> SV-257821, the part that survives revisions."""
    return rule_id.split("r", 1)[0]


# Which DISA rule IDs each scanner rule cites.
results = ET.parse(results_file).getroot()
cites = {}
for rule in results.iter(XCCDF12 + "Rule"):
    cites[rule.get("id")] = [ref.text for ref in rule.findall(XCCDF12 + "reference")
                             if ref.text and ref.text.startswith("SV-")]

# Worst status per DISA rule; one DISA rule can map to several scanner rules.
found = {}
for rr in results.iter(XCCDF12 + "rule-result"):
    result = rr.findtext(XCCDF12 + "result")
    status = STATUS.get(result, "Not Reviewed")
    for sv in cites.get(rr.get("idref"), []):
        entry = found.setdefault(base(sv), {"status": status, "cited": set(), "detail": []})
        entry["cited"].add(sv)
        entry["detail"].append(f"{rr.get('idref').split('_rule_')[-1]}: {result}")
        if RANK.index(status) > RANK.index(entry["status"]):
            entry["status"] = status

stig = ET.parse(stig_file).getroot()
ns = {"x": stig.tag.split("}")[0].strip("{")}
counts, loose = {}, 0
with open(out_file, "w", newline="") as fh:
    out = csv.writer(fh)
    out.writerow(HEADER)
    for group in stig.findall("x:Group", ns):
        rule_id = group.find("x:Rule", ns).get("id")
        entry = found.get(base(rule_id))
        status, details = "Not Reviewed", ""
        if entry:
            status = entry["status"]
            details = "OpenSCAP: " + "; ".join(entry["detail"])
            if rule_id not in entry["cited"]:
                # The scanner checked an older revision of this rule. Keep Open
                # visible, but never carry a passing status onto the new text.
                loose += 1
                cited = ", ".join(sorted(entry["cited"]))
                details += f". Scanner content cites {cited}, not {rule_id}; review by hand."
                if status != "Open":
                    details += f" Scanner status was {status}."
                    status = "Not Reviewed"
        counts[status] = counts.get(status, 0) + 1
        out.writerow([stig.get("id"), rule_id, status, "", details,
                      "", "", "", "", "", host, "Unix OS"])

for status in RANK:
    print(f"{counts.get(status, 0):4d}  {status}")
print(f"{loose:4d}  matched to an older rule revision")
```

Unpack the STIG you downloaded earlier:

```console
$ unzip -oq U_RHEL_9_V2R10_STIG.zip
```

Run the script with four arguments: the manual STIG XCCDF file, the scan results, the asset's host name and the output file. For the UBI image scan:

```console
$ python3 results_to_checklist.py U_RHEL_9_V2R10_Manual_STIG/U_RHEL_9_STIG_V2R10_Manual-xccdf.xml results/results.xml image-ubi9 ubi9-checklist.csv
 366  Not Applicable
  64  Not a Finding
   8  Not Reviewed
   7  Open
   0  matched to an older rule revision
```

Against an Ubuntu image scan and the V1R7 STIG, the script reports `53 matched to an older rule revision`: the scanner content targets V1R6, as [Get the STIGs and the Scanner Content](#get-the-stigs-and-the-scanner-content) describes. Import the CSV into a checklist built from the same STIG (Import, then Import STIG Viewer CSV Data), then work the Not Reviewed and loosely matched rules by hand.

### The DoD Scanners: SCC and Evaluate-STIG

Two government tools do the same job as OpenSCAP and the script, and you meet them most on networks with many Windows systems. **SCC** (SCAP Compliance Checker), from NIWC Atlantic, is a SCAP-validated scanner that runs DISA and NIWC benchmarks and writes XCCDF results; release 5.15 is current and downloads without a smart card. **Evaluate-STIG**, a PowerShell tool from the Naval Surface Warfare Center Crane Division, detects which STIGs apply, evaluates many rules SCAP leaves manual, supports answer files for recurring manual answers, and writes checklists. It is distributed through DoD smart-card sites, not the public library. Both feed the same checklist workflow.

## Apply the STIG

Scanning tells you what is wrong; remediation changes the system. Make the change in the image or template where you can, so hosts start compliant, and on running hosts through configuration management where you cannot. [The Node and VM Hardening manual](/docs/node_hardening/#build-golden-images-with-packer) builds such golden images. Read [STIG Settings That Break Systems](#stig-settings-that-break-systems) before you apply anything to a running host.

### Generate a Fix From Your Own Results

OpenSCAP can write remediation for only the rules that failed in one scan, a smaller change set to review than the profile's full playbook. The command needs the scan's result ID, which `oscap info arf.xml` prints. Generate an Ansible playbook from the ARF:

```console
$ oscap xccdf generate fix --fix-type ansible --result-id xccdf_org.open-scap_testresult_xccdf_org.ssgproject.content_profile_stig --output failed-fix.yml arf.xml
```

In OpenSCAP 1.3.16, `--fix-type` also accepts `bash`, `puppet`, `anaconda`, `ignition`, `kubernetes`, `blueprint` and `bootc`. Read the playbook's `vars:` block before you run it. The one generated above sets `var_system_crypto_policy: FIPS` and `var_accounts_user_umask: 077`, both of which change behavior, as [STIG Settings That Break Systems](#stig-settings-that-break-systems) explains. The playbook needs the `community.general` and `ansible.posix` collections.

### Remediate in Place, Then Rescan

`oscap xccdf eval --remediate` runs each failed rule's fix during the scan. Use it on disposable test targets and image builds, not on production hosts you have not tested. Inside a disposable container started from the scanner image, the command is:

```console
$ oscap xccdf eval --remediate --profile xccdf_org.ssgproject.content_profile_stig /content/ssg-rhel9-ds.xml
```

In a UBI 9 container that ran the scanner against itself, the counts changed like this:

| Step | fail | pass | Notes |
| --- | --- | --- | --- |
| First scan | 8 | 64 | Exit 2 |
| `--remediate` | 1 | | Seven rules report `fixed`; the resolver rule stays `fail` |
| Rescan | 1 | 71 | The resolver rule cannot pass in a container |
| `--remediate` again | 1 | | Only the one remaining rule is attempted |

The rule that never passes is the one the tailoring file removes. That is the cycle you want: fix, rescan, explain what remains.

### Use Maintained Ansible Content

For running fleets, apply STIG settings through Ansible so each change is reviewed and repeatable; [the Ansible manual](/docs/ansible/) covers running playbooks. Three sources exist:

| Source | Purpose and Scope | License |
| --- | --- | --- |
| `RedHatOfficial.rhel9_stig` on Ansible Galaxy | A role generated from ComplianceAsCode for each content release (0.1.83 targets V2R10); requires Ansible 2.16 or later | BSD-3-Clause |
| DISA STIG Ansible zips | `U_RHEL_9_V2R10_STIG_Ansible.zip` in the STIG library: a `rhel9STIG` role, `site.yml` and `enforce.sh` | No license file; DISA publishes it as a resource, with no mandate to use it |
| Ansible Lockdown | Community roles such as `RHEL9-STIG` and `UBUNTU24-STIG` | Covered in [the Node and VM Hardening manual](/docs/node_hardening/#ansible-lockdown-roles) |

Install the Galaxy role:

```console
$ ansible-galaxy role install RedHatOfficial.rhel9_stig,0.1.83
```

The DISA role has one toggle per rule, named for the Vuln ID number, and all 281 of its rules are on by default. Turn rules off or set values in a variables file that you add to `site.yml`:

```yaml
# vars.yml for the DISA rhel9STIG role
rhel9STIG_stigrule_258117_Manage: False
rhel9STIG_stigrule_258107_Manage: True
rhel9STIG_stigrule_258107__etc_security_pwquality_conf_Line: 'minlen = 20'
```

Its `stig_xml` callback plugin (enabled in the shipped `ansible.cfg`) writes XCCDF results after a run, but DISA's documentation warns that they measure the role's chosen values, not the STIG. Scan with OpenSCAP or SCC for evidence.

### Prove the Fix Is Idempotent

An idempotent playbook changes nothing on its second run. Without that, every run reports changes, and you cannot tell drift (a setting that changed since the last run) from a task that always reports a change. Run this command twice against the same target and compare the `PLAY RECAP` lines:

```console
$ ansible-playbook -i "localhost," -c local failed-fix.yml
```

The second run must show `changed=0`. The playbook generated above did not: three consecutive runs each reported `changed=10`, and every change came from one rule, "Ensure rootfiles tmpfile.d is Configured Correctly", which deletes and rewrites its file on each run. List the tasks that still change on a repeat run:

```console
$ ansible-playbook -i "localhost," -c local failed-fix.yml | awk '/^TASK/{t=$0} /^changed/{print t}'
```

Fix or exclude that task, report it to the ComplianceAsCode project, and keep the double run in CI.

## STIG Settings That Break Systems

Some STIG settings break working systems. Apply the profile in a test environment first, and learn the settings in this table before you apply it to a running host.

| Setting | STIG Rule (RHEL 9) | What Breaks | Fix or Exception |
| --- | --- | --- | --- |
| FIPS mode | V-258230, CAT I | Cannot be turned on correctly after install | Reinstall with `fips=1` |
| FIPS crypto policy | V-258241, CAT I | Peers that offer only non-approved algorithms fail to connect | Update the peers |
| SSH ciphers and MACs | V-257989, V-257991, CAT I | Old clients and tools fail to negotiate | Update clients; never widen the server list |
| Account lockout | V-258054, V-258055, V-258056 | Three bad passwords lock accounts, including root | Reset with `faillock`; use key-based automation |
| Shell timeout | V-258068 | Idle shells exit after 600 seconds | Run long work as services, not at a prompt |
| Audit storage | V-258154, V-258156 | `disk_full_action = HALT` stops the host when audit storage fills | Separate audit partition, logging to another host |
| `noexec` mounts | V-257867, V-257877, V-257864 | Installers that run from `/tmp` fail | Point the installer at another temporary directory |
| umask 077 | V-258044, V-258072 | Files created by hand are unreadable to services | Set modes explicitly in automation |
| Banners | V-257779, V-257981 | Scripts that parse SSH output see banner text | Quiet the client, not the server |

### FIPS Mode and Crypto Policy

FIPS mode puts the kernel and the crypto libraries into a state that allows only FIPS-approved algorithms. The STIG's fix text states the limit directly: "If this check fails on an installed system, it is a permanent finding until the system is reinstalled with fips=1 during installation." Build FIPS mode into the image or the installer's kickstart file, not into a remediation run. The FIPS crypto policy then removes non-approved algorithms from OpenSSL and SSH at the next service start, so peers that offer only those algorithms fail. [The Compliance manual](/docs/compliance/#fips-140-validated-cryptography) owns validated-module evidence; [the Container Security manual](/docs/container_security/#fips-images) covers FIPS in images.

### SSH Ciphers and MACs

A cipher encrypts the SSH session, and a MAC (message authentication code) protects each packet from changes in transit. The STIG limits the SSH server to `aes256-gcm@openssh.com,aes256-ctr,aes128-gcm@openssh.com,aes128-ctr`, set through the FIPS crypto policy. Clients pinned to anything else fail with `no matching cipher found`. Print the server's effective list:

```console
$ sudo sshd -T | grep -i -E '^(ciphers|macs)'
```

List what a client supports:

```console
$ ssh -Q cipher
```

Update the client or its configuration. Widening the server list reopens a CAT I finding. [The SSH manual](/docs/ssh/) covers client configuration.

### Account Lockout and Session Timeouts

faillock locks an account after three failures in 15 minutes (`deny = 3`, `fail_interval = 900`), and `even_deny_root` includes root, so a script with an old password locks its account within minutes. See an account's failures:

```console
$ sudo faillock --user <username>
```

Clear them:

```console
$ sudo faillock --user <username> --reset
```

Before you apply the profile, confirm that you can log in at the console, a path that does not depend on SSH. `TMOUT=600` is declared read-only in `/etc/profile.d/`, so an idle shell at a prompt exits after ten minutes and users cannot unset it. A running command is not interrupted; long work belongs in a systemd unit, not an idle terminal.

### Audit Storage That Halts the Host

The STIG requires auditd, the Linux audit daemon, to act when audit storage is 75 percent full (`space_left = 25%`) and accepts `HALT`, `SINGLE` or `SYSLOG` for `disk_full_action`. Its fix text and the DISA Ansible role both set `HALT`, so a full audit partition stops the host. Give `/var/log/audit` its own file system sized for a week of records (V-257847, V-258155), forward records off the host, and tune noisy rules as [the Linux Hardening manual](/docs/linux_hardening/#audit-log-fills-the-disk) shows. Where availability matters more, the STIG text allows `SYSLOG` if the decision is documented with the ISSO (Information System Security Officer); record that in Comments.

### Mount Options, File Modes and Banners

`noexec` on `/tmp`, `/var/tmp` and `/dev/shm` blocks programs from running there, so installers that unpack to `/tmp` fail with `Permission denied`. Point the installer at a root-owned directory on a file system without `noexec` instead of remounting:

```console
$ sudo env TMPDIR=/opt/install-tmp ./installer.sh
```

`umask 077` makes new files readable only by their owner, so configuration an administrator copies into place becomes unreadable to the service that needs it. Set owner and mode in every Ansible `copy` and `template` task. Logon banners (the warning text shown before login) rarely break anything, but scripts that parse SSH output can fail on that text. Set `LogLevel ERROR` in those clients' configuration.

## Findings You Cannot Fix

Some rules cannot be met, and the checklist must say why in a way an assessor accepts. Choose the status first, then write the reason. [The Compliance manual](/docs/compliance/#stigs-from-a-rule-to-a-control-finding) sets the rule this section follows: Not Applicable means the rule's condition does not exist, never "we met it another way".

| Situation | Status | What the Assessor Needs |
| --- | --- | --- |
| The condition the rule checks does not exist | Not Applicable | Why it does not exist, with proof |
| Met another way | Not a Finding | Evidence of the equivalent implementation |
| Not met, risk reduced | Open | The mitigation and a POA&M entry |
| Not met, risk accepted | Open | The POA&M entry and the acceptance of the Authorizing Official (the senior official who accepts risk for the system) |
| Met by the platform below you | Not a Finding or Not Applicable | The provider's checklist or control inheritance |

A POA&M entry is the dated plan to fix an open finding; [the Compliance manual](/docs/compliance/#the-vocabulary-you-must-speak) covers it.

Read the check text before you decide. Some rules define their own Not Applicable case. V-258056 (lockout within 15 minutes) says that if the administrator demonstrates approved centralized account management that enforces the same lockout, the requirement is Not Applicable. The Kubernetes STIG's V-242437 checks PodSecurityPolicy objects; its check text is labeled "Pre-version 1.25", and the API no longer exists in current Kubernetes.

A good Not Applicable justification:

```text
V-242437 (CNTR-K8-002010), Not Applicable.
The check applies to Kubernetes before 1.25. This cluster runs v1.37, where the
PodSecurityPolicy API does not exist: `kubectl api-resources | grep -i
podsecuritypolicy` returns nothing (output attached, 2026-12-12, cluster
prod-a). Pod security is enforced by Pod Security Admission; see V-254800 and
V-254801, both Not a Finding.
```

A bad one:

```text
V-242437, Not Applicable. We use containers.
```

The first names the condition, proves it is absent with a command, dates it and points to the rules that cover the intent. The second gives an assessor nothing to check. Assessors reject a whole batch of justifications written that way, as [the Compliance manual](/docs/compliance/#batches-of-not-applicable-results-are-rejected) describes.

Some rules are met by a lower layer, such as the node a container runs on. These are inherited. A container image checklist marks boot loader, kernel and audit daemon rules with a pointer to the node checklist that covers them, such as "Host control; evaluated on the node checklist for node-1, scan of 2026-12-12". The node owner must hold a passing result. If nobody completed the node checklist, the inherited rule is not met, and an assessor records it as a finding.

A Severity Override lowers or raises a rule's CAT for your system, and the checklist requires a Severity Override Reason. Use it rarely and only with a mitigation the assessor can test, such as a network control that removes the exposure the rule describes.

## Keep Fixed Findings From Coming Back

Passing an assessment once is not enough. Settings drift, package updates rewrite configuration files, and DISA revises rules every quarter. Four habits keep a system compliant between assessments.

**Scan in CI and fail only on new findings.** A pipeline that fails on every open finding fails on every run, and teams turn it off. Instead, store the current Open list as a baseline in Git and fail the build only when a rule appears that is not in it. A baseline comparison passes an empty or broken scan, though, so first prove the scan itself is complete:

- Fail the job when `oscap` exits `1`, which means the scan itself errored; `0` and `2` are both completed scans.
- Confirm the results name the profile and target you meant to scan. This prints both from a results or ARF file:

  ```console
  $ python3 -c 'import sys, xml.etree.ElementTree as ET; ns = "{http://checklists.nist.gov/xccdf/1.2}"; t = next(ET.parse(sys.argv[1]).getroot().iter(ns + "TestResult")); print(t.find(ns + "profile").get("idref"), t.findtext(ns + "target"))' results/results.xml
  ```

- Treat a rise in `Not Reviewed` rules as a failure too. A check that errors, returns `unknown` or matches an older rule revision lands there, and so does every rule of a scan that never ran against the right content.

Start from the CSV that [`results_to_checklist.py`](#convert-results-to-a-stig-viewer-csv-with-a-script) writes, saved as `checklist.csv`. Read it with Python's `csv` module rather than `grep` and `cut`, because Finding Details can contain commas and line breaks. Extract today's open Rule IDs, without the revision suffix so that a new STIG release does not flag every rule:

```console
$ python3 -c 'import csv, sys; [print(r["Rule ID"].split("r")[0]) for r in csv.DictReader(open(sys.argv[1], newline="")) if r["Status"] == sys.argv[2]]' checklist.csv Open | sort > open-now.txt
```

Run the same command with `"Not Reviewed"` in place of `Open` and write `unreviewed-now.txt`. The first time, commit the two files as `baseline-open.txt` and `baseline-unreviewed.txt`. On every later run, print the rules that are open now but not in the baseline:

```console
$ comm -13 baseline-open.txt open-now.txt
```

Fail the job when that prints anything, or when `comm -13 baseline-unreviewed.txt unreviewed-now.txt` prints anything. `comm -23` with the same two files lists the rules you fixed. Remove them from the baseline in the same pull request, so the baseline only shrinks. [The Pipelines manual](/docs/pipelines/) covers wiring a gate into CI.

**Scan on a schedule and after every patch.** Package updates rewrite configuration files and can reset settings. Run the node Job or a systemd timer nightly and again after each patch window; [the Node and VM Hardening manual](/docs/node_hardening/#detect-drift-on-a-schedule) has the timer. Treat a scanner exit code `2` on a previously clean host as drift.

**Plan for the quarterly release.** Download the new release, read its revision history PDF, and count the changed rules with the CSV script (the `matched to an older rule revision` line). Update the scanner content when a ComplianceAsCode release targets the new STIG release.

**Track and export in one place.** STIG Manager keeps every review per asset with who changed it and when, and exports `.ckl`, `.cklb` or XCCDF for an assessor or for eMASS. For the assessor, hand over the checklist, the ARF for each scan (gzipped), the tailoring file and the exceptions record (your written Not Applicable and Open justifications). [The Lula manual](/docs/lula/) shows how to tie controls to automated checks as OSCAL (the Open Security Controls Assessment Language, a machine-readable format for compliance evidence) when your program wants machine-readable evidence.

## Run It Disconnected

Many systems that must meet STIGs have no internet access, and this whole workflow runs there. Carry in the STIG zips, the ComplianceAsCode release with its `.sha512` file, the scanner image pinned by digest, the Ansible content with its collections, the STIG Viewer package, and the STIG Manager, Keycloak and MySQL images if you run the tracker. Verify each checksum after the transfer, as [Build the Scanner Image](#build-the-scanner-image) shows for the ComplianceAsCode release. [The Zarf manual](/docs/zarf/) packages images and files for transfer.

## Failure Modes and Fixes

### The Scan Passes but Every Rule Is Not Applicable

Symptom: `oscap` exits `0`, or the counts show almost nothing but `notapplicable`. Likely causes, in order: the data stream is for a different OS than the target (RHEL content on a Debian node gave `477 notapplicable` and exit `0`), you scanned a container where machine rules do not apply, or `oscap-chroot` scanned an empty mount. Open a shell in the scanner container (`--entrypoint sh`), where the target is mounted at `/host`, and read the release of the filesystem you scanned. An error or empty output means the mount is empty:

```console
$ cat /host/etc/os-release
```

Use the data stream that matches the target, and treat an all-Not-Applicable result as a failed scan in your pipeline.

### `oscap` Exits 1 and Prints No Results

Symptom: the scan prints an error, no `Result` lines, and exits `1`. Exit `1` means the scan itself failed, not the system. Likely causes, in order: the profile ID is mistyped or is not in that data stream, a tailored profile ID was passed without its `--tailoring-file`, or the data stream path is wrong (in the scanner image, content lives under `/content/`). List the profiles the data stream contains:

```console
$ docker run --rm registry.example.test/stig/oscap-scanner:1.3.16-ssg0.1.83 info --profiles /content/ssg-rhel9-ds.xml
```

Copy the profile ID exactly from that list. For a tailored profile, pass the same `--tailoring-file` that defines it, as [Tailor the Profile Instead of Editing Content](#tailor-the-profile-instead-of-editing-content) shows.

### STIG Viewer Imports Fewer Results Than the Scan Had

Symptom: the import dialog reports many rules that do not match the revision, or the checklist stays mostly Not Reviewed. Causes: the scanner content targets an older STIG release than the checklist, or you imported into a checklist built from a different STIG. Print the STIG release the scanner profile targets:

```console
$ oscap info --profile xccdf_org.ssgproject.content_profile_stig ssg-rhel9-ds.xml
```

Compare the release in the description line with the release shown in the checklist. Rebuild the checklist from the release the content targets, or import with **Include loosely matched results** and review each loose match by hand.

### The `--stig-viewer` File Has No Rule Results

Symptom: the file exists but contains no `rule-result` elements. Cause: the scanner does not recognize the DISA reference address in the content; OpenSCAP 1.3.9 from Ubuntu 24.04 behaved this way with content 0.1.83. Count the results:

```console
$ grep -c '<rule-result' stig-viewer.xml
```

Use a newer OpenSCAP, or convert the `--results` file with `results_to_checklist.py`, which reads the references itself.

### Ubuntu Package Rules Report Unknown

Symptom: an Ubuntu scan shows `unknown` results and `W: oscap: OVAL object 'dpkginfo_object' is not supported`. Cause: you ran Ubuntu content with the RHEL build of OpenSCAP, which has no probe for Debian packages. List the probes your scanner supports and look for `dpkginfo`; no output means the probe is missing:

```console
$ oscap --version | grep dpkginfo
```

Use an Ubuntu-based scanner image with `OSCAP_PROBE_ROOT` set, as [Build the Scanner Image](#build-the-scanner-image) describes.

### The Scan Job Never Starts a Pod

Symptom: `kubectl -n stig-scan wait` times out, and the namespace has no scan pod or a pod that stays `Pending`. Likely causes, in order: Pod Security Admission rejected the pod because the namespace is not labeled `privileged` (the Job mounts `hostPath` volumes), an admission policy engine such as Kyverno blocks `hostPath` mounts, or the `nodeSelector` names a node that does not exist. Read the Job's events:

```console
$ kubectl -n stig-scan describe job stig-scan-node-1
```

A `FailedCreate` event that says `violates PodSecurity` means the namespace label is missing; apply the Namespace from the manifest. A denial that names a policy comes from the policy engine; add a narrow exception for the `stig-scan` namespace, as [the Kyverno manual](/docs/kyverno/#exceptions) describes. If the Job created a pod that stays `Pending`, the Job's events do not explain why. Read the pod's events:

```console
$ kubectl -n stig-scan describe pod -l app.kubernetes.io/name=stig-scan
```

An event that says `didn't match Pod's node affinity/selector` means the `nodeSelector` has the wrong node name; compare it with `kubectl get nodes`.

### The Scan Job Completes but Logs `chroot failed`

Symptom: the Kubernetes Job logs `E: oscap: chroot failed: Operation not permitted`. Cause: the container dropped `SYS_CHROOT`. Read the Job's log:

```console
$ kubectl -n stig-scan logs job/stig-scan-node-1
```

Add `SYS_CHROOT` to the container's capabilities, as the manifest in [On Kubernetes With Manifests](#on-kubernetes-with-manifests-scan-a-node-with-a-job) does. If the Job still reported Complete, its exit check accepts codes other than `0` and `2`; use the wrapper shown there.

### Every Ansible Run Reports Changes

Symptom: the remediation playbook never reaches `changed=0`, so drift alerts never clear. Cause: a task that rewrites its file on every run. Run the playbook a second time and list the tasks that still report a change:

```console
$ ansible-playbook -i "localhost," -c local failed-fix.yml | awk '/^TASK/{t=$0} /^changed/{print t}'
```

Fix or exclude each task it prints, as [Prove the Fix Is Idempotent](#prove-the-fix-is-idempotent) describes.

### Locked Out After Applying the Profile

Symptom: SSH or console logins fail after remediation. Likely causes, in order: faillock locked the account after scripted retries, or the crypto policy removed the algorithms your client uses. Check from a working session or the console:

```console
$ sudo faillock --user <username>
```

If faillock lists recent failures, reset the lock with `sudo faillock --user <username> --reset` and fix the script that retried. If faillock shows no failures, compare the algorithms in the client's `ssh -vv` output with `sudo sshd -T` on the server, and update the client as [SSH Ciphers and MACs](#ssh-ciphers-and-macs) describes.

### A Host Halts When Audit Storage Fills

Symptom: the host stops or drops to single-user mode and `/var/log/audit` is full. Cause: `disk_full_action = HALT` with undersized audit storage. Confirm the setting:

```console
$ sudo grep -E '^(space_left|disk_full_action)' /etc/audit/auditd.conf
```

Fix it as [Audit Storage That Halts the Host](#audit-storage-that-halts-the-host) describes.

## Quick Reference

| Task | Command |
| --- | --- |
| Download a STIG | `curl -sfLO https://dl.dod.cyber.mil/wp-content/uploads/stigs/zip/<stig>.zip` |
| List the profiles in a data stream | `oscap info --profiles <data-stream>` |
| Show the STIG release a profile targets | `oscap info --profile xccdf_org.ssgproject.content_profile_stig <data-stream>` |
| Scan an unpacked image or mounted host | `oscap-chroot /host xccdf eval --profile <id> --results-arf arf.xml --stig-viewer sv.xml <data-stream>` |
| Scan with a tailoring file | `oscap xccdf eval --tailoring-file tailoring.xml --profile <tailored-id> ...` |
| Count results by type | `grep '^Result' eval.txt \| sort \| uniq -c` |
| Regenerate the HTML report from evidence | `oscap xccdf generate report --output report.html arf.xml` |
| Fix only what failed | `oscap xccdf generate fix --fix-type ansible --result-id <id> --output fix.yml arf.xml` |
| Remediate during a scan (test targets) | `oscap xccdf eval --remediate --profile <id> <data-stream>` |
| Convert results to a STIG Viewer CSV | `python3 results_to_checklist.py <stig-xccdf> <results> <host> out.csv` |
| Scan a node on Kubernetes | `kubectl apply -f stig-scan.yaml`, then `kubectl -n stig-scan logs job/<name>` |
| Find why a scan Job has no pod | `kubectl -n stig-scan describe job <name>` |
| Find why a scan pod stays Pending | `kubectl -n stig-scan describe pod -l app.kubernetes.io/name=stig-scan` |
| Start STIG Manager | `docker compose up -d`, then `curl -s http://127.0.0.1:54000/api/op/configuration` |
| New findings since the baseline | `comm -13 baseline-open.txt open-now.txt` |
| Reset a faillock lockout | `sudo faillock --user <username> --reset` |
| Effective SSH server algorithms | `sudo sshd -T \| grep -i -E '^(ciphers\|macs)'` |

| Item | Value |
| --- | --- |
| `oscap` exit codes | `0` all pass, `2` some rule failed, `1` error (the scan itself failed) |
| Checklist statuses | Open, Not a Finding, Not Applicable, Not Reviewed |
| Checklist formats | `.ckl` XML (STIG Viewer 2), `.cklb` JSON (STIG Viewer 3, imports into eMASS) |
| STIG Viewer CSV import | 12 fixed headers, from `Benchmark ID` to `Technology Area` |
| Severities | CAT I high, CAT II medium, CAT III low |
| Release cadence | Quarterly cycles plus out-of-cycle releases |
| Current releases used here | RHEL 9 V2R10, Ubuntu 24.04 V1R7, Kubernetes V2R6, Container Platform SRG V2R5 |
| Scanner content | ComplianceAsCode 0.1.83: RHEL 9 V2R10, RHEL 10 V1R3, Ubuntu 24.04 V1R6 |
| Scanner capabilities on Kubernetes | `SYS_CHROOT`, `DAC_READ_SEARCH`, read-only host mount |

## Sources

- [DISA STIG library](https://www.cyber.mil/stigs/downloads/): the RHEL 9, Ubuntu 24.04, Kubernetes and Container Platform SRG releases, the RHEL 9 SCAP benchmark, the DISA Ansible content and the CCI list used here.
- [STIG Viewer 3.x User Guide V1R8](https://dl.dod.cyber.mil/wp-content/uploads/stigs/pdf/U_STIG_Viewer_3-x_User_Guide_V1R8.pdf) and [STIG Viewer 3.8.0 release notes](https://dl.dod.cyber.mil/wp-content/uploads/stigs/pdf/STIG_Viewer_3-8-0_Release_Notes.pdf): checklist statuses and fields, XCCDF import with revision matching, the CSV import headers, export formats and eMASS import of `.cklb`.
- [NIST National Checklist Program](https://ncp.nist.gov/repository): the federal index of STIG and SCAP checklists.
- [ComplianceAsCode content releases](https://github.com/ComplianceAsCode/content/releases): release 0.1.83, its STIG alignments and checksums.
- [RedHatOfficial/ansible-role-rhel9-stig](https://github.com/RedHatOfficial/ansible-role-rhel9-stig): the generated Galaxy role, its Ansible requirement and license.
- [OpenSCAP](https://www.open-scap.org/), its [releases](https://github.com/OpenSCAP/openscap/releases) and the [oscap manual page](https://man.archlinux.org/man/oscap.8.en): `--stig-viewer`, `--results-arf`, `generate fix` types, `--remediate` and exit codes.
- [Compliance Operator](https://github.com/ComplianceAsCode/compliance-operator) and its [installation guide](https://github.com/ComplianceAsCode/compliance-operator/blob/master/doc/install.md): OpenShift scope and the unpublished Helm chart.
- [NIWC Atlantic SCAP Compliance Checker archive](https://github.com/niwc-atlantic/scap-scc) and [SCAP content library](https://github.com/niwc-atlantic/scap-content-library): SCC 5.15 and quarterly NIWC benchmarks.
- [NAVSEA: Evaluate-STIG](https://www.navsea.navy.mil/Media/News/Article-View/Article/1946720/nswc-crane-employee-develops-software-tool-to-increase-cybersecurity-cost-avoid/): the origin and purpose of Evaluate-STIG.
- [STIG Manager](https://github.com/NUWCDIVNPT/stig-manager), its [documentation](https://stig-manager.readthedocs.io/) and [Docker Hub image](https://hub.docker.com/r/nuwcdivnpt/stig-manager): release 1.6.21, licenses, the Compose quick start and import formats.
- [NIST SP 800-53 Revision 5](https://csrc.nist.gov/pubs/sp/800/53/r5/upd1/final): the controls that CCIs map to.
