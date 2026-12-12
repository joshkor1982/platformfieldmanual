---
title: "Compliance Field Manual"
description: "Take a system through the Risk Management Framework to an Authority to Operate: categorize it, tailor NIST SP 800-53 controls, harden and scan against STIGs, prove FIPS-validated cryptography, and keep the evidence current as OSCAL data."
sidebar:
  label: "Compliance"
  order: 55
---

Download the [Compliance PDF](/field-manuals/compliance.pdf) for offline use, the [EPUB](/field-manuals/epub/compliance.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#compliance-field-manual).

## About This Manual

This manual covers getting and keeping a US Government Authority to Operate from the builder's side rather than the auditor's. It treats four things as one subject: the Risk Management Framework (RMF) that federal and Department of Defense (DoD) systems run to earn permission to operate, the Authority to Operate (ATO) decision it produces, STIG and FIPS 140 hardening evidence, and OSCAL, the machine-readable format for that evidence. It shows the tools a platform engineer runs (OpenSCAP and the OSCAL command-line tool) and leaves out eMASS procedures, classified overlays, and FedRAMP and privacy controls in depth. Host hardening belongs to [the Linux Hardening manual](/docs/linux_hardening/), cluster controls to [the Kubernetes Security manual](/docs/kubernetes_security/), algorithms and keys to [the Cryptography manual](/docs/cryptography/) and [the TLS Certificates manual](/docs/tls_certificates/), and the compliance-as-code tool to [the Lula manual](/docs/lula/). It is for a platform or DevSecOps engineer who has been handed a control list for the first time; read the Linux Hardening and Kubernetes Security manuals first.

Every version, date and command here was checked against NIST, DISA, DoD CIO and project sources on 2026-12-12; re-check them before you quote them in a deliverable. It was written against **NIST SP 800-37 Revision 2** (December 2018), **NIST SP 800-53 Revision 5, release 5.2.0** (finalized 2025-08-27; SP 800-53B baselines unchanged by that release), **FIPS 140-3** (every FIPS 140-2 certificate moved to the Historical list on 2026-09-21), **OSCAL 1.2.3** (2026-08-07) with NIST **oscal-content 1.6.0** (2026-10-22), the DISA **Kubernetes STIG V2R6** (benchmark date 01 Apr 2026), **RKE2 STIG V2R7** (01 Jul 2026), **RHEL 9 STIG V2R10**, and the DISA CCI list dated 2025-01-23. The tooling examples use **OpenSCAP 1.3.16** as shipped in RHEL 9.9 (upstream is 1.4.6, released 2026-10-22), **ComplianceAsCode content 0.1.83** (2026-11-27), **oscal-cli 3.2.0** (2026-05-15) and **Go 1.27.5**. The `$` is the shell prompt; do not type it.

## What It Is

A US federal or DoD system cannot go live on a government network until one named official accepts its security risk in writing. That signature is the ATO. The RMF is the process that produces the evidence the official reads before signing, and it does not stop at the signature: the system keeps producing evidence for as long as it runs.

Picture an aircraft maintenance tracking system: a web application, a database, and the Kubernetes platform under them. Before it can go live, someone decides how bad a breach would be (categorization), picks the security controls that level of harm requires (selection), builds and documents them (implementation), has an independent assessor test them (assessment), and hands the results to the official who signs (authorization). Then the team watches for drift and re-proves the controls on a schedule (monitoring).

Three kinds of artifact carry that evidence, and the rest of this manual connects them:

- **Controls** say what must be true. NIST SP 800-53 is the catalog, for example SC-8, "protect transmitted information."
- **Configuration rules** say how to make it true on a specific product. A DISA STIG for RHEL 9 or Kubernetes says which setting, how to check it and how to fix it.
- **Evidence** says it is true right now: scanner results, configuration files, certificate numbers for cryptographic modules, and a plan for whatever is still open.

The engineer's job is to keep those three linked, so that a scanner failure on one host lands on the right control in the package and gets a fix date, and so that a control in the package can be traced down to the command that proves it.

## The Vocabulary You Must Speak

Accreditation runs on acronyms, and using them wrong marks you as an outsider on the first call. Learn this set before anything else; the rest of the manual leans on it.

The roles decide who does what. The **Authorizing Official** (AO) is the one person who accepts the risk and signs the ATO. The **Security Control Assessor** (SCA) independently tests the controls. The **Information System Security Manager** (ISSM) owns the security program for the system, and the **Information System Security Officer** (ISSO) runs day-to-day security operations.

The documents carry the evidence. These three, plus a risk assessment and the decision document, form the **authorization package**:

| Document | What It Says |
| --- | --- |
| SSP | System Security Plan: how every control is implemented |
| SAR | Security Assessment Report: what the independent assessor found |
| POA&M | Plan of Action and Milestones: how and when open findings get fixed, with dates |

The decisions name the outcome. **ATO** is Authority to Operate. **IATT** is Interim Authorization to Test, used when testing needs the live environment. **DATO** is Denial of Authorization to Operate: stop and disconnect.

The DoD-specific terms show up in every platform job posting. **eMASS** (Enterprise Mission Assurance Support Service) is the DISA-hosted system of record where packages, control status, POA&Ms and decisions live; it needs a DoD smart card and an account in the right instance. A **STIG** (Security Technical Implementation Guide) is DISA's product-specific configuration ruleset, and an **SRG** (Security Requirements Guide) is the technology-class requirement a STIG implements. A **CCI** (Control Correlation Identifier) is a DISA identifier that breaks one 800-53 control into a single testable statement; it is the link that turns a STIG finding into a control finding. **cATO** is continuous ATO, and **ConMon** is continuous monitoring.

## The RMF Process End to End

With the vocabulary in place, you can walk the process. RMF, defined in NIST SP 800-37 Revision 2, has seven steps. The older six-step version (categorize, select, implement, assess, authorize, monitor) is Revision 1; Revision 2 added **Prepare** at the front for organization-wide and system-level setup. Each step produces outputs that become the package.

| Step | What You Do | Main Output |
| --- | --- | --- |
| Prepare | Establish context, roles, risk tolerance, common controls and the boundary | Risk strategy, boundary, asset inventory |
| Categorize | Assign impact levels for confidentiality, integrity and availability | Categorization (for example M-H-M) |
| Select | Choose a baseline, tailor it, write the monitoring strategy | Tailored baseline, SSP skeleton |
| Implement | Build the controls and document how in the SSP | Implemented, documented controls |
| Assess | An independent assessor tests the controls | Security Assessment Report |
| Authorize | The AO accepts or rejects the residual risk | Authorization decision document |
| Monitor | Track changes, reassess on a schedule, report, eventually decommission | Updated SSP, SAR, POA&M, status reports |

The **authorization boundary**, drawn in Prepare, is the most consequential decision in the package. It is everything the ATO covers. Every component inside needs controls, and every connection crossing it needs an agreement. A boundary that is too large or unclear stalls a package at the AO, because reviewers cannot tell what they are being asked to accept.

:::tip
Keep the boundary small, and put a new application inside your platform's existing boundary when you can. There are then no new interconnections to negotiate, and the application inherits the platform's controls instead of re-proving them.
:::

## Categorize the System

Categorization is the first decision that drives cost, because it sets how many controls you inherit. It assigns a LOW, MODERATE or HIGH impact level to each of confidentiality (C), integrity (I) and availability (A), using FIPS 199. Two rules decide how those three values combine, and DoD uses the second.

FIPS 200 sets the **high-water mark**: the system's overall category is the highest of C, I and A. CNSSI 1253 (Committee on National Security Systems Instruction 1253, current edition July 2022), used for national security systems and by DoD, keeps the three values separate, so a system can be recorded as Moderate-High-Moderate and tailored from there instead of forced up to High across the board.

Work the example. For the aircraft maintenance tracking system, ask three questions: what happens if an adversary reads the records (confidentiality), alters them (integrity), or takes the system down for a day (availability)? A defensible answer is C Moderate, I High, A Moderate, because an altered maintenance record can return an unsafe aircraft to service, while a day without the system delays work but harms no one. Under FIPS 200 the high-water mark makes this a HIGH system; under CNSSI 1253 you record M-H-M. Write two sentences of rationale per value, because assessors ask for it.

:::note
A **baseline** is the starting control set for a category (LOW, MODERATE, HIGH, PRIVACY). **Tailoring** adds controls, removes them with a written justification, or fills in their parameters. An **overlay** is a published tailoring for a situation such as privacy or classified information, applied on top of a baseline.
:::

## Controls, Baselines, and Inheritance

Categorization tells you which baseline to start from; this section explains what is inside it. NIST SP 800-53 Revision 5 is the catalog the process selects from: 20 control families, each with a two-letter code. PT (PII Processing and Transparency) and SR (Supply Chain Risk Management) are new in Revision 5. Release 5.2.0 (August 2025) added SA-15(13), SA-24 and SI-2(7) and revised SI-7(12), focused on software updates and integrity.

A control has a structure worth knowing, because the SSP has to answer every part of it. Take SC-8, Transmission Confidentiality and Integrity:

```text
SC-8   Control statement: "Protect the [Selection (one or more): confidentiality;
       integrity] of transmitted information."
       Discussion:       why it exists and how to think about it
       Related controls: AC-17, AC-18, AU-10, IA-3, ...
       Enhancements:     SC-8(1) Cryptographic Protection, SC-8(2) ...
       Assessment:       objectives plus methods Examine, Interview, Test
```

- The bracketed Selection is an **organization-defined parameter** (ODP), a blank your SSP must fill in. An ODP left blank is a finding, because the assessor tests against the value you chose.
- The MODERATE and HIGH baselines select both `sc-8` and `sc-8.1`; LOW selects neither. On a platform, implementing SC-8(1) means TLS on ingress, mutual TLS between services, and a documented story for validated cryptography (see [FIPS 140 Validated Cryptography](#fips-140-validated-cryptography)).
- The assessment methods come from SP 800-53A, which the NIST OSCAL catalog merges into each control.

Two kinds of shared control keep you from writing the same text many times. A **common control** is implemented once by a provider and inherited by many systems, such as a data center's physical security or a platform's central logging. A **hybrid control** is partly inherited and partly system-specific. This is the lever a platform team pulls to shorten every tenant's path to ATO: document and evidence your controls once, and every tenant inherits them.

The baseline sizes are worth memorizing, because the first question on a new system is which baseline and how big it is. These counts include control enhancements, as the 800-53B baseline profiles list them:

| Baseline | Controls Selected (Release 5.2.0) |
| --- | --- |
| LOW | 149 |
| MODERATE | 287 |
| HIGH | 370 |
| PRIVACY | 96 |

You do not have to trust a table. Download the catalog from NIST's OSCAL content, pinned to a release tag:

```console
$ curl -sfLO https://raw.githubusercontent.com/usnistgov/oscal-content/v1.6.0/nist.gov/SP800-53/rev5/json/NIST_SP-800-53_rev5_catalog.json
```

List the families with [jq](/docs/jq_yq/):

```console
$ jq -r '.catalog.groups[] | "\(.id) \(.title)"' NIST_SP-800-53_rev5_catalog.json
```

Expect 20 lines, from `ac Access Control` to `sr Supply Chain Risk Management`. The catalog's `metadata.version` field reads `5.2.0`.

## STIGs: From a Rule to a Control Finding

Controls say what must be true; STIGs say how to make it true on one product. A STIG is a product's configuration rulebook: exact settings with a check procedure and a fix procedure for each rule. When a product has no STIG, you assess it against the parent SRG. STIGs matter so much because the evidence behind a DoD ATO is largely STIG checklists.

Each rule carries several identifiers, and assessors use all of them. These are the real values for one rule in the Kubernetes STIG V2R6:

| ID | Example | Meaning |
| --- | --- | --- |
| Vuln ID | `V-242376` | Stable identifier across releases |
| Rule ID | `SV-242376r960759_rule` | Identifier for this revision of the rule text |
| STIG ID | `CNTR-K8-000150` | Product-specific requirement number |
| CCI | `CCI-000068` | Links the rule to an 800-53 control |
| SRG ID | `SRG-APP-000014-CTR-000035` | The parent SRG requirement |

Severity is the **CAT** (category) level. CAT I (XCCDF `severity="high"`) directly and immediately enables loss of confidentiality, integrity or availability, and open CAT I findings generally block an ATO. CAT II (`medium`) has the potential to lead to loss. CAT III (`low`) degrades protective measures. Always record the version and release (`VxRy`) you assessed against, because a new release can change, add or retire rules.

The chain from a STIG rule to a status in eMASS runs through the CCI:

```text
Kubernetes STIG rule V-242376 (CAT II): "The Kubernetes Controller Manager must
use TLS 1.2, at a minimum ..."
   check: read --tls-min-version in the manifest    fix: set it to VersionTLS12
        | cites
        v
CCI-000068  -->  NIST SP 800-53 Rev 5: AC-17(2)
        | rolls up in
        v
eMASS: finding recorded against AC-17(2); fixed, or carried as a POA&M with a date
```

Each rule in a checklist ends as one of four statuses: **Not a Finding**, **Open**, **Not Applicable** or **Not Reviewed**. Status discipline is where packages go wrong.

:::caution
Not Applicable means the rule's condition does not exist on your system, for example a kubeadm file path on a distribution that does not use kubeadm. It does not mean "we met this a different way." Marking a rule you satisfied differently as Not Applicable gets whole batches of results rejected. Use Not a Finding with evidence of the equivalent implementation, or Open with a mitigation.
:::

The scale is manageable once you see it. The Kubernetes STIG V2R6 has 92 rules, 18 CAT I and 74 CAT II. Following each rule's CCI to the 800-53 control, the most common targets are CM-6 (Configuration Settings), AC-3 (Access Enforcement) and SC-23 (Session Authenticity). The RKE2 STIG V2R7 has only 21 rules (4 CAT I, 17 CAT II), because RKE2 sets most of those defaults by design. [Map STIG Rules to Controls](#map-stig-rules-to-controls) shows how to compute these numbers yourself.

RKE2, the Kubernetes distribution from Rancher Government Solutions, has a vendor STIG for this reason, and the settings that satisfy most rules sit in one configuration file:

```yaml
# /etc/rancher/rke2/config.yaml
profile: "cis"
secrets-encryption-provider: "aescbc"
audit-policy-file: "/etc/rancher/rke2/audit-policy.yaml"
kube-apiserver-arg:
  - "audit-log-maxage=30"
  - "audit-log-maxbackup=10"
```

- `profile: "cis"` runs etcd as a dedicated `etcd` user, tightens manifest permissions to 600, applies default NetworkPolicies, and enforces Pod Security `restricted` outside a few system namespaces. Copy the CIS sysctl file into place yourself, as the hardening guide describes.
- `aescbc` is the default secrets encryption provider, and RKE2 documents FIPS compliance only with `aescbc`, not `secretbox`.
- Take audit retention values from the STIG release you assess against; these numbers are examples.

:::note
RKE2 hardens the cluster, not the host operating system. You still apply the OS STIG (RHEL or Ubuntu) and enable OS FIPS mode separately. Of the CNIs bundled with RKE2, only Canal (the default) is rebuilt for FIPS. RKE2's FIPS documentation describes FIPS 140-2 enablement with the BoringCrypto module; because every FIPS 140-2 certificate is now Historical, confirm the current certificate status with the vendor before you write it into a package.
:::

Checklists live in DISA STIG Viewer files: `.ckl` (XML, STIG Viewer 2) or `.cklb` (JSON, STIG Viewer 3). Open-source scanners produce the evidence that fills them: OpenSCAP runs SCAP benchmarks against hosts and images, and [Run the Compliance Tooling](#run-the-compliance-tooling) shows it end to end.

## FIPS 140 Validated Cryptography

STIGs say how to configure a product; FIPS 140 says which cryptographic code may protect the data at all. The distinction an assessor will not let you blur is **validated** versus **compliant**. FIPS validated means this exact module version, in a tested operating environment, holds an active certificate from the Cryptographic Module Validation Program (CMVP) and runs in its approved mode. "FIPS compliant" or "FIPS capable" usually means "uses approved algorithms," which is weaker; NIST treats cryptography from a non-validated module as providing no protection.

:::caution
Never write "FIPS compliant" in a package. Name the module, its CMVP certificate number, the standard (140-2 or 140-3) and how approved mode is enabled. An assessor who reads "FIPS compliant" reads "not validated" and opens a finding.
:::

The standard finished a transition this year, and the dates matter:

| Topic | FIPS 140-2 | FIPS 140-3 |
| --- | --- | --- |
| New submissions | Closed in September 2021 | Accepted since September 2020 |
| Status on 2026-12-12 | Every certificate on the Historical list since 2026-09-21 | Active, with five-year certificates |
| Use | Existing systems only; not for new acquisitions | New and existing systems |
| Requirements | Self-contained in FIPS 140-2 | References ISO/IEC 19790 and 24759 |

The reflex answer: new systems use FIPS 140-3 validated modules. A FIPS 140-2 module is acceptable only on a system that already uses it, and you should have a plan to replace it.

FIPS mode means two different things depending on what runs the cryptography. On the operating system (RHEL 9 is the usual base), FIPS mode is a system state, best set at install with `fips=1` on the kernel command line so every key is generated in approved mode. Red Hat warns that switching it on after install with `fips-mode-setup --enable` does not guarantee compliance, because keys generated before the switch were generated outside FIPS mode. Check the state:

```console
$ fips-mode-setup --check
```

Read the kernel flag directly; `1` means FIPS mode is on:

```console
$ cat /proc/sys/crypto/fips_enabled
```

The OS switch configures OS libraries such as OpenSSL. A static Go binary implements its own cryptography and does not call them, so it needs its own validated module. Go ships the **Go Cryptographic Module** in two certified versions as of 2026-12-12:

| Module | CMVP Certificate | Available In |
| --- | --- | --- |
| v1.26.0 | #5581 | Go 1.26.12, Go 1.27.5 and later |
| v1.0.0 | #5247 | Go 1.24.8, Go 1.25.2, Go 1.26 and later |

You select the module at build time with `GOFIPS140`, and a binary built that way runs in FIPS mode by default. Build against the newer certified module:

```console
$ GOFIPS140=v1.26.0 go build -o app .
```

Read the build information embedded in the binary, which proves which module it links without trusting a README:

```console
$ go version -m app | grep -E 'GOFIPS140|DefaultGODEBUG'
	build	DefaultGODEBUG=fips140=on
	build	GOFIPS140=v1.26.0-cd900eea
```

Put that check in CI and keep its output as evidence. Pin the module version you name in the package: the `GOFIPS140=certified` alias changes only in major Go releases (Go 1.27.5 still maps it to v1.0.0), and Go removes an older module once a newer one is certified. FIPS mode alone does not block non-approved algorithms. To find them in a test suite, run with `GODEBUG=fips140=only`, which makes them error or panic; for a program that hashes with MD5:

```console
$ GODEBUG=fips140=only ./app
panic: crypto/md5: use of MD5 is not allowed in FIPS 140-only mode
```

The Go documentation states that `only` mode is for testing and is not intended for production.

:::caution
A CMVP certificate lists specific tested operating environments. Building with `GOFIPS140` on a laptop proves the mechanism, not that your deployment target is covered. Read the certificate's Security Policy before you promise validated cryptography on an arm64 edge device or an unusual OS. WireGuard's ChaCha20-Poly1305 and Curve25519 are not FIPS approved, so a [WireGuard](/docs/wireguard/) mesh that must carry data under validated cryptography needs an approved tunnel beside it or a documented risk acceptance.
:::

## The ATO Decision and Continuous ATO

Hardening and cryptography produce the evidence; the AO turns it into a decision. Under NIST SP 800-37 Revision 2 and DoD Instruction 8510.01 (the DoD RMF instruction, July 2022), the decision is one of three outcomes:

| Decision | When | What Comes With It |
| --- | --- | --- |
| ATO | Residual risk is acceptable for the mission | Terms and conditions, and an authorization termination date or a time-driven reauthorization frequency |
| IATT | Testing needs the operational environment or live data | A short, fixed period limited to testing |
| DATO | Risk is unacceptable | Stop operations and disconnect |

The terms and conditions are where an "ATO with conditions" lives: the AO accepts the risk on the condition that, for example, a set of open findings is fixed by a date. Your POA&M is how you prove you met them.

A fixed reauthorization date is the old model. A system with a working continuous monitoring program can move to **ongoing authorization**, where the AO relies on ConMon data instead of a periodic snapshot.

**cATO** (continuous ATO) goes further. The DoD CIO memo of February 2, 2022 requires an AO to show three competencies, and a software factory alone is not enough:

1. **Continuous monitoring** of RMF controls with ongoing visibility inside the boundary.
2. **Active cyber defense**: the ability to respond to threats in real time, usually with a Cybersecurity Service Provider watching the boundary.
3. **A secure software supply chain**: an approved DevSecOps reference design with automated scanning, signing and software bills of materials.

A cATO does not expire while that posture holds, and it is revoked for poor posture or an incident. The DoD CIO's cATO evaluation criteria describe how an AO judges each competency.

:::note
On 2025-09-24 the DoD CIO announced the **Cybersecurity Risk Management Construct** (CSRMC), a five-phase lifecycle (design, build, test, onboard, operations) with ten strategic tenets, meant to replace RMF's point-in-time checkpoints with continuous, automated risk management. As of 2026-12-12, DoDI 8510.01 (July 2022) remains the published DoD RMF instruction, so programs still produce RMF artifacts while CSRMC guidance matures. The skills here carry over; CSRMC raises the bar on automation.
:::

## OSCAL: Compliance as Data

Everything so far produces documents that go stale the week after they are signed. **OSCAL** (Open Security Controls Assessment Language) is NIST's machine-readable format for the same content, in JSON, XML or YAML, so a tool can answer "which controls in this SSP have no implementation" without a human reading anything. FedRAMP's Consolidated Rules for 2026 move cloud authorization packages to machine-readable data, phased in through 2027, which is the job OSCAL was built for.

OSCAL organizes its models into three layers. Each model points at the one before it, which is what lets tooling trace a finding back to a control statement:

| Layer | Model | What It Holds |
| --- | --- | --- |
| Control | Catalog | The controls themselves (SP 800-53 Rev 5) |
| Control | Profile | A selection and tailoring of controls: a baseline |
| Control | Control Mapping | Relationships between frameworks (added in OSCAL 1.2.0) |
| Implementation | Component Definition | How one product can satisfy controls |
| Implementation | SSP | How one specific system implements its baseline |
| Assessment | Assessment Plan | What will be assessed, how and when |
| Assessment | Assessment Results | Findings and observations from an assessment |
| Assessment | POA&M | Findings to fix, with dates |

The document chain is a set of real `import` and `source` fields holding a URL or a `#uuid` reference:

```text
Catalog  <-- Profile  <-- SSP  <-- Assessment Plan
               ^           ^                |
               |           |                v
    Component Definitions --+       Assessment Results --> POA&M
```

A **component definition** says how one product satisfies controls, independent of any system. Its `source` field names the catalog the control IDs come from. This one is valid against OSCAL 1.2.3:

```yaml
component-definition:
  uuid: 5d4b3a2e-1f6c-4e8a-9b7d-0c2e4f6a8b10
  metadata:
    title: Example Service
    last-modified: "2026-12-12T00:00:00Z"
    version: "1.0.0"
    oscal-version: 1.2.3
  components:
    - uuid: 7a1c9e42-3b5d-4f60-8e21-6d9c0b4a2f37
      type: software
      title: Example Service
      description: An HTTP service that other services call.
      control-implementations:
        - uuid: 2e8f6d14-9a3c-4b57-a1e0-c5d7f9b3e862
          source: https://raw.githubusercontent.com/usnistgov/oscal-content/v1.6.0/nist.gov/SP800-53/rev5/json/NIST_SP-800-53_rev5_catalog.json
          description: Controls this service implements.
          implemented-requirements:
            - uuid: 9c3e1b7a-6d24-4f8e-b059-1a7e3c5d9f20
              control-id: sc-8
              description: The service encrypts all transport with TLS 1.2 or later.
```

Three rules keep OSCAL documents usable:

- Pin a tagged catalog release, never a `main` URL. `main` now carries OSCAL 1.2.3 content, and tools built for OSCAL 1.1.x, such as Lula 1, fail on it.
- OSCAL control IDs are lowercase (`sc-8`, `sc-8.1`); NIST prose writes `SC-8` and `SC-8(1)`.
- Tools link objects by UUID, not by title, so give every object a fresh UUID.

An SSP adds what a component definition cannot know: the boundary, users, network architecture and the system's own implementation statements. One control gets a separate statement per contributing component under `control-implementation.implemented-requirements[].by-components[]`, which is how inheritance is recorded: the platform does part, the application does the rest.

## Run the Compliance Tooling

Compliance is a process, not a service, so there is nothing to deploy. What a platform engineer does run is the tooling that produces and checks evidence: a SCAP scanner against hosts and images, a script that follows CCIs to controls, and a validator for OSCAL files. This section runs each one.

### Get the Benchmark Content

OpenSCAP (`oscap`) evaluates **SCAP** (Security Content Automation Protocol) content: XML data streams that encode each rule's automated check. Two sources publish STIG content it can run:

- **DISA SCAP benchmarks** from the [DISA STIG library](https://www.cyber.mil/stigs/downloads/). These are the official automated checks, for example `U_RHEL_9_V2R10_STIG_SCAP_1-3_Benchmark.zip`. They cover the rules a machine can check; the rest stay manual in the STIG itself. DISA publishes the Kubernetes STIG as a manual XCCDF file only.
- **SCAP Security Guide** from the ComplianceAsCode project, packaged in RHEL as `scap-security-guide` and released upstream as `scap-security-guide-<version>.zip`. Its `stig` profile for RHEL 9 states it aligns to the DISA STIG for RHEL 9 V2R10, and it also generates remediation scripts. The same data streams carry CIS profiles; [the Linux Hardening manual](/docs/linux_hardening/) covers the CIS workflow.

OpenSCAP itself ships as distribution packages (`openscap-scanner` on RHEL, Fedora and UBI 9). The OpenSCAP project does not publish an official scanner container image.

### Scan a RHEL Host Against the STIG

Install the scanner and the SCAP Security Guide content on a RHEL 9 host:

```console
$ sudo dnf install openscap-scanner scap-security-guide
```

List the profiles in the RHEL 9 data stream and find the STIG profile ID:

```console
$ oscap info --profiles /usr/share/xml/scap/ssg/content/ssg-rhel9-ds.xml
```

The output includes `xccdf_org.ssgproject.content_profile_stig:DISA STIG for Red Hat Enterprise Linux 9`. Evaluate the host against it, writing machine-readable results, an HTML report and a file STIG Viewer can import:

```console
$ sudo oscap xccdf eval --profile xccdf_org.ssgproject.content_profile_stig --results stig-results.xml --report stig-report.html --stig-viewer stig-viewer.xml /usr/share/xml/scap/ssg/content/ssg-rhel9-ds.xml
```

`oscap xccdf eval` exits `0` when every rule passes, `2` when at least one rule fails, and `1` on an error, so a pipeline can tell "the scan ran and found problems" from "the scan broke." Each result line names the rule, its CCI and the result (`pass`, `fail`, `notapplicable`, `notchecked`, `error`).

To run DISA's own benchmark instead, unzip it and pick a profile. DISA profiles are named for the **Mission Assurance Category** (MAC I mission critical, II mission support, III administrative) and the confidentiality level (Classified, Sensitive, Public):

```console
$ sudo oscap xccdf eval --profile xccdf_mil.disa.stig_profile_MAC-2_Sensitive --results disa-results.xml U_RHEL_9_V2R10_STIG_SCAP_1-3_Benchmark.xml
```

Record the benchmark release with the results. An assessor compares your evidence against a specific `VxRy`.

### Scan a Container Image

A container image carries an OS userland that STIG and CIS rules can check, although many host rules (boot loader, kernel parameters, audit daemon) do not apply inside a container. `oscap-podman`, from the `openscap-utils` package, mounts an image from outside and scans it without changing it or adding tools to it. It needs root, and it sees only images pulled as root:

```console
$ sudo podman pull registry.access.redhat.com/ubi9/ubi:latest
```

Find the image ID:

```console
$ sudo podman images
```

Scan the image with the same profile and content you use for hosts:

```console
$ sudo oscap-podman <image-id> xccdf eval --profile xccdf_org.ssgproject.content_profile_stig --report image-report.html /usr/share/xml/scap/ssg/content/ssg-rhel9-ds.xml
```

On a laptop without RHEL, you can learn the scanner inside a throwaway UBI 9 container that installs `openscap-scanner` from the UBI repositories and scans itself. Download the `scap-security-guide-0.1.83.zip` release from ComplianceAsCode, check it against its published `.sha512` file with `shasum -a 512 -c`, and unpack it. Then run the scan in a container that is removed when it exits:

```console
$ docker run --rm -v "$PWD/scap-security-guide-0.1.83:/content:ro" registry.access.redhat.com/ubi9/ubi:latest bash -c 'dnf -q -y install openscap-scanner && oscap xccdf eval --profile xccdf_org.ssgproject.content_profile_stig /content/ssg-rhel9-ds.xml | grep -c "^Result"'
```

It scans a container rather than your host, so most host rules report `notapplicable` or `fail`. Treat it as practice, not evidence.

### Map STIG Rules to Controls

Scanners speak in rules; the package speaks in controls. This short script follows every rule in a STIG's XCCDF file through its CCI to the 800-53 Revision 5 control, using DISA's CCI list. Download the Kubernetes STIG:

```console
$ curl -sfLO https://dl.dod.cyber.mil/wp-content/uploads/stigs/zip/U_Kubernetes_V2R6_STIG.zip
```

Download the CCI list:

```console
$ curl -sfLO https://dl.dod.cyber.mil/wp-content/uploads/stigs/zip/U_CCI_List.zip
```

Unpack the STIG:

```console
$ unzip -oq U_Kubernetes_V2R6_STIG.zip
```

Unpack the CCI list into its own directory:

```console
$ unzip -oq U_CCI_List.zip -d cci
```

Save this as `stig_to_controls.py`:

```python
"""Map each rule in a DISA STIG XCCDF file to its NIST SP 800-53 Rev 5 control."""
import collections
import sys
import xml.etree.ElementTree as ET

XCCDF = {"x": "http://checklists.nist.gov/xccdf/1.1"}
CCI = "{http://iase.disa.mil/cci}"

stig_file, cci_file = sys.argv[1], sys.argv[2]

cci_to_control = {}
for item in ET.parse(cci_file).getroot().iter(CCI + "cci_item"):
    for ref in item.iter(CCI + "reference"):
        if ref.get("title") == "NIST SP 800-53 Revision 5":
            cci_to_control[item.get("id")] = ref.get("index")

severity = collections.Counter()
controls = collections.Counter()
for group in ET.parse(stig_file).getroot().findall("x:Group", XCCDF):
    rule = group.find("x:Rule", XCCDF)
    severity[rule.get("severity")] += 1
    for ident in rule.findall("x:ident", XCCDF):
        if ident.text.startswith("CCI-"):
            controls[cci_to_control.get(ident.text, "unmapped")] += 1

print("rules by severity:", dict(severity))
for control, count in controls.most_common(5):
    print(f"{count:3d}  {control}")
```

Run it against the STIG and the CCI list:

```console
$ python3 stig_to_controls.py U_Kubernetes_V2R6_Manual_STIG/U_Kubernetes_STIG_V2R6_Manual-xccdf.xml cci/U_CCI_List.xml
rules by severity: {'medium': 74, 'high': 18}
 25  CM-6 b
 17  AC-3
 16  SC-23
  5  AC-17 (2)
  5  AC-16 a
```

That is the unit of work you do hundreds of times in a real package. Pick one CAT I rule for a cluster you run, decide its status with the command output that proves it, and write either a POA&M line or a one-paragraph Not Applicable justification.

### Validate an OSCAL Document With `oscal-cli`

An OSCAL file that does not match the schema fails silently in the next tool, so validate every one you write. The OSCAL Java command-line tool (`oscal-cli`), which NIST's OSCAL tools page lists, started at `usnistgov/oscal-cli` (last release 1.0.3, February 2024); its maintained line is published by the Metaschema Framework project, which releases it as a zip on Maven Central and as a container image. Version 3.2.0 validates OSCAL 1.2.x content and needs Java 11 or later when you run the zip.

Validate the component definition from the previous section with the container image, mounting the current directory read-only:

```console
$ docker run --rm -v "$PWD:/data:ro" ghcr.io/metaschema-framework/oscal-cli:3.2.0 validate /data/component.yaml
Validating 'file:/data/component.yaml' as YAML.
The file 'file:/data/component.yaml' is valid.
```

The zip from Maven Central (`oscal-cli-enhanced-3.2.0-oscal-cli.zip`) runs the same way as `./bin/oscal-cli validate component.yaml`. The command exits `0` for a valid file and `1` for an invalid one, and it names the failing path, for example `#/component-definition/metadata: required key [title] not found`. `oscal-cli validate` detects the model from the document; it also converts between XML, JSON and YAML (`convert`) and resolves a profile into a flat catalog (`resolve-profile`).

## Lula: Validating OSCAL Against a Live System

A valid OSCAL file can still describe a system that drifted last week. Lula, the open-source compliance-as-code tool from Defense Unicorns, closes that gap, and [the Lula manual](/docs/lula/) covers it in full. There are two Lulas. **Lula 1** (`defenseunicorns-labs/lula1`, last release v0.16.0 in January 2025, in maintenance mode) checks an OSCAL component definition against a running system and writes OSCAL assessment results; it reads OSCAL 1.1.x, so pin `oscal-content` tag `v1.4.0` for it. The current **Lula** (npm package `lula2`, early-stage) manages controls as YAML in Git and does not read or write OSCAL.

Lula 1 separates collecting evidence from judging it. `lula validate` exits `0` whenever it ran, even when a control is `not-satisfied`; `lula evaluate` compares the newest result with a stored threshold and exits `1` on a regression.

:::caution
If you wire only `lula validate` into CI, a control that regresses never fails the build. Gate on `lula evaluate`.
:::

Automation proves technical configuration only. Policy, procedure and people controls such as AC-1 (policy), AT-2 (training) and PS-3 (screening) cannot be validated by a test; mark them manual or inherited instead of pretending a check covers them.

## Control Mapping: One Finding, Traced Both Ways

With scanners, mappings and validators in hand, you can do what an assessor values most: trace a single technical fact through every layer, in both directions. Downward from a control: what must be true on the system. Upward from a scan result: which control it evidences. This mapping, built from the Kubernetes STIG and the 800-53 catalog, covers the controls a platform team touches most:

| 800-53 Control | STIG Theme That Evidences It | How You Prove It |
| --- | --- | --- |
| AC-3 Access Enforcement | RBAC, admission control, kubelet authorization mode | Checklist entry plus the live RBAC and admission configuration |
| AC-17(2) Remote Access Crypto | TLS 1.2 minimum on the API server, controller manager and kubelet | `--tls-min-version` plus validated-module evidence |
| AU-2, AU-3 Audit | API server audit logging on, with retention and identity in each record | Audit policy file plus a sample record |
| CM-6 Configuration Settings | Hardened flags, file ownership and permissions | STIG checklist, the RKE2 CIS profile, configuration management run reports |
| CM-7 Least Functionality | Profiling disabled, ports and protocols restricted, no privileged host ports for user pods | Running component arguments, port inventory |
| SC-8(1) Transmission Crypto | TLS on ingress, mutual TLS in the mesh | Validated-module evidence (`go version -m`) |
| SC-23 Session Authenticity | Certificates, CA files and client authentication on the API server, kubelet and etcd | Component flags plus certificate rotation evidence |
| SC-28 Data at Rest | Secrets encryption at rest | `rke2 secrets-encrypt status` with the `aescbc` provider |
| SR and CM Supply Chain | Images from trusted signed sources, SBOMs | Signatures, SBOMs and scan results from the pipeline |

Read the table downward to write an SSP implementation statement, and upward to turn a scanner result into a control status. The CCI on each STIG rule is the hinge: it carries a finding from the rule you ran to the control the AO accepts risk on.

:::tip
Most CM-6 and CM-7 findings are configuration drift. Configuration-management code ([Ansible](/docs/ansible/) playbooks, or the remediation content SCAP Security Guide generates) is the implementation evidence for those controls. Point the assessor at the code and its run reports, so drift shows up in a report instead of at the assessment.
:::

## ATO Readiness Checklist

Run this before you ask for an assessment. It follows the order a package is built in, and each line is a yes-or-no question backed by an artifact.

1. The authorization boundary is drawn, small and documented, with every interconnection listed and an agreement for each.
2. C, I and A are categorized with two sentences of rationale each, under the rule your program uses (FIPS 200 or CNSSI 1253).
3. The baseline is tailored, with a justification for every removed control, and every ODP in the SSP is filled.
4. Every inherited control is marked common or hybrid, with the provider named.
5. Every STIG rule has a status backed by evidence (command, output, date, host), and no Not Applicable hides a different implementation.
6. Every open finding is a POA&M line with the weakness, the control through its CCI, severity, planned fix and a milestone date.
7. Every cryptography claim names a validated module, its CMVP certificate, the standard and the approved-mode method; FIPS 140-2 modules carry a replacement plan.
8. Go services have `go version -m` output captured in CI, and the deployment environment appears in the certificate's tested list.
9. A monitoring strategy schedules scans, STIG re-checks and monthly POA&M reviews; for cATO, all three competencies have evidence.
10. Every OSCAL reference is pinned to a tagged release, every OSCAL file passes `oscal-cli validate`, and any Lula 1 pipeline gates on `lula evaluate`.

## When It Breaks

Compliance failures look like stalled paperwork, but each has a technical cause and a fix. These are the ones that recur.

### The Package Sits With the AO for Months

The usual cause is a boundary that is too large or unclear; less often, interconnections without agreements. Ask whether you can draw the boundary on one page and list every connection that crosses it. If you cannot, the AO cannot either. Draw it early, keep it small, put new applications inside an existing boundary where possible, and attach an agreement to every interconnection.

### Batches of Not Applicable Results Are Rejected

Not Applicable was used for "we did it differently." Re-read each rejected rule's check text: if the condition it checks exists on your system, the rule applies. Change those to Not a Finding with evidence of the equivalent implementation, or to Open with a mitigation, and keep Not Applicable for conditions that do not exist.

### STIG Check Paths Do Not Exist on the Cluster

The Kubernetes STIG's check text assumes kubeadm file locations, and RKE2 and k3s put files elsewhere. Find where your distribution keeps the component's configuration (for RKE2, `/etc/rancher/rke2/` and the static pod manifests it writes), run the equivalent check there, and record the mapping from the STIG's path to yours as part of the evidence.

### The Assessor Rejects the Cryptography Claim

The package described algorithms ("AES-256, FIPS compliant") instead of modules, or it names a FIPS 140-2 module that is now Historical. Name the module, its CMVP certificate number, the standard, and how approved mode is enabled; attach `go version -m` output for Go services and `fips-mode-setup --check` output for hosts. For a 140-2 module on an existing system, add a POA&M line to replace it.

### TLS Handshakes Fail After Enabling FIPS Mode

Clients offer only non-approved cipher suites or key exchanges, or a peer uses a non-approved curve. Compare what each side offers with `openssl s_client -connect <host>:443` from a FIPS-mode host; [the TLS Certificates manual](/docs/tls_certificates/) covers reading that output. Update the clients, and use the FIPS system-wide crypto policy on both ends.

### `oscap` Exits 2 and the Pipeline Fails

Exit code `2` means the scan ran and at least one rule failed; it is a result, not a crash. Exit code `1` is the real error, usually a wrong profile ID. Run `oscap info --profiles` against the data stream to confirm it, then decide whether failures block the build or only produce a report. If most rules instead report `notapplicable`, the data stream does not match the target OS, or you ran host rules against a container.

### `oscal-cli` Reports a Required Key Not Found

The document is missing a field the schema requires, or it was written for a different OSCAL version. Read the path in the message (for example `#/component-definition/metadata`), add the field, and check `metadata.oscal-version` against the version your tools support.

### Lula Finds a Failure but CI Passes

Only `lula validate` is in the pipeline, and it exits `0` whenever it ran. Add `lula evaluate` after it and gate on its exit code. [The Lula manual](/docs/lula/) shows the full pipeline.

### ATO Granted, Then Findings Pile Up

Monitoring stopped after authorization: scans lapsed, STIG releases moved, POA&M dates slipped. Schedule scans and STIG re-checks, and review the POA&M monthly.

### The cATO Request Is Rejected

The program showed a software factory but not active cyber defense or continuous monitoring. Show all three competencies with evidence, including who watches the boundary and how fast they can respond.

## Quick Reference

| Item | Value or Command |
| --- | --- |
| RMF steps (SP 800-37 Rev 2) | Prepare, Categorize, Select, Implement, Assess, Authorize, Monitor |
| SP 800-53 current release | Revision 5, release 5.2.0 (2025-08-27), 20 families |
| Baseline sizes | LOW 149, MODERATE 287, HIGH 370, PRIVACY 96 |
| STIG severities | CAT I high, CAT II medium, CAT III low |
| STIG to control chain | Rule cites a CCI, the CCI maps to an 800-53 control, the finding rolls up in eMASS |
| Checklist formats | `.ckl` (XML, STIG Viewer 2), `.cklb` (JSON, STIG Viewer 3) |
| Kubernetes STIG | V2R6, 01 Apr 2026, 92 rules (18 CAT I, 74 CAT II) |
| RKE2 STIG | V2R7, 01 Jul 2026, 21 rules (4 CAT I, 17 CAT II) |
| FIPS 140-2 | Historical since 2026-09-21; existing systems only |
| FIPS 140-3 | Current; five-year certificates |
| Go Cryptographic Module | v1.26.0 (CMVP #5581), v1.0.0 (CMVP #5247) |
| Go FIPS build and proof | `GOFIPS140=v1.26.0 go build`, then `go version -m <binary>` |
| Go FIPS test mode | `GODEBUG=fips140=only` errors or panics on non-approved algorithms |
| RHEL FIPS check | `fips-mode-setup --check`, `cat /proc/sys/crypto/fips_enabled` |
| List SCAP profiles | `oscap info --profiles <data-stream>` |
| Scan a host | `sudo oscap xccdf eval --profile <id> --results r.xml --report r.html <data-stream>` |
| Scan an image | `sudo oscap-podman <image-id> xccdf eval --profile <id> <data-stream>` |
| oscap exit codes | `0` all pass, `2` some rule failed, `1` error |
| Validate OSCAL | `oscal-cli validate <file>` |
| cATO competencies | Continuous monitoring, active cyber defense, secure software supply chain |
| OSCAL current release | 1.2.3 (2026-08-07); Control Mapping added in 1.2.0 |
| OSCAL content pins | `oscal-content` v1.6.0 (OSCAL 1.2.3); v1.4.0 (OSCAL 1.1.3) for Lula 1 |
| Lula gate | `lula validate` records evidence and exits 0; `lula evaluate` exits 1 on regression |

## Sources

- [NIST SP 800-37 Revision 2](https://csrc.nist.gov/pubs/sp/800/37/r2/final): the seven-step RMF, the Prepare step, authorization decisions with terms, conditions and termination dates.
- [NIST SP 800-53 Revision 5](https://csrc.nist.gov/pubs/sp/800/53/r5/upd1/final) and the [release 5.2.0 announcement](https://csrc.nist.gov/news/2025/nist-releases-revision-to-sp-800-53-controls): the control catalog, the 5.2.0 changes and the statement that 800-53B baselines did not change.
- [NIST SP 800-53B](https://csrc.nist.gov/pubs/sp/800/53/b/upd1/final): the LOW, MODERATE, HIGH and PRIVACY baselines.
- [FIPS 199](https://csrc.nist.gov/pubs/fips/199/final) and [FIPS 200](https://csrc.nist.gov/pubs/fips/200/final): security categorization and the high-water mark.
- [NIST SP 800-137](https://csrc.nist.gov/pubs/sp/800/137/final): information security continuous monitoring.
- [CMVP](https://csrc.nist.gov/projects/cryptographic-module-validation-program) and the [FIPS 140-3 transition](https://csrc.nist.gov/projects/fips-140-3-transition-effort): validated modules and the 2026-09-21 move of FIPS 140-2 certificates to the Historical list.
- [FIPS 140-3 compliance in Go](https://go.dev/doc/security/fips140): Go Cryptographic Module versions, CMVP certificates #5581 and #5247, `GOFIPS140` and `GODEBUG=fips140`.
- [DoD CIO cATO memo](https://dodcio.defense.gov/Portals/0/Documents/Library/20220204-cATO-memo-Signed-Cleared.pdf): the three cATO competencies.
- [DoD CIO CSRMC announcement](https://dodcio.defense.gov/In-the-News/Article/4367432/department-of-war-announces-new-cybersecurity-risk-management-construct/): the five-phase construct announced on 2025-09-24.
- [DISA STIG library](https://www.cyber.mil/stigs/downloads/): public STIGs, SRGs, SCAP benchmarks and the CCI list used in this manual.
- [RKE2 CIS hardening guide](https://docs.rke2.io/security/hardening_guide), [secrets encryption](https://docs.rke2.io/security/secrets_encryption) and [FIPS support](https://docs.rke2.io/security/fips_support): the `cis` profile, the `aescbc` requirement and FIPS enablement.
- [OpenSCAP](https://www.open-scap.org/) and [ComplianceAsCode content releases](https://github.com/ComplianceAsCode/content/releases): the scanner and the SCAP Security Guide data streams.
- [FedRAMP Notice NTC-0009](https://www.fedramp.gov/notices/0009/): the 2026 move to machine-readable authorization data.
- [NIST OSCAL](https://pages.nist.gov/OSCAL/) and [OSCAL releases](https://github.com/usnistgov/OSCAL/releases): the models, schemas, and the 1.2.0 and 1.2.3 releases.
- [usnistgov/oscal-content](https://github.com/usnistgov/oscal-content): the SP 800-53 catalog and baseline profiles in OSCAL, and the v1.4.0 and v1.6.0 tags.
- [metaschema-framework/oscal-cli](https://github.com/metaschema-framework/oscal-cli): the OSCAL Java command-line tool, its container image and Maven Central zip.
- [defenseunicorns/lula](https://github.com/defenseunicorns/lula) and [defenseunicorns-labs/lula1](https://github.com/defenseunicorns-labs/lula1): the current Lula and the maintenance-mode Lula 1.
