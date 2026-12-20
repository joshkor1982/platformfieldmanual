---
title: "Compliance Field Manual"
description: "Take a system through the Risk Management Framework to an Authority to Operate: categorize it, tailor NIST SP 800-53 controls, harden and scan against STIGs, prove FIPS-validated cryptography, inherit controls from a FedRAMP-certified cloud, support a contractor's NIST SP 800-171 and CMMC assessment, and keep the evidence current as OSCAL data."
sidebar:
  label: "Compliance"
  order: 70
---

Download the [Compliance PDF](/field-manuals/compliance.pdf) for offline use, the [EPUB](/field-manuals/epub/compliance.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#compliance-field-manual).

## About This Manual

This manual connects Risk Management Framework (RMF) controls, STIG findings and cryptographic evidence to the package behind a US Government Authority to Operate (ATO), the written approval a federal or Department of Defense (DoD) system needs before it goes live. It is for a platform or DevSecOps engineer preparing that evidence for the first time, and it has separate sections for FedRAMP cloud services and for contractor systems under NIST SP 800-171 and CMMC (Cybersecurity Maturity Model Certification). [The Vocabulary You Must Speak](#the-vocabulary-you-must-speak) defines the core acronyms. It leaves out eMASS procedures, classified overlays, privacy controls in depth and contract interpretation; contract-specific requirements come from the applicable contract and your contracting officer or assessor. It assumes basic Linux and Kubernetes security knowledge, as in [the Linux Hardening manual](/docs/linux_hardening/) and [the Kubernetes Security manual](/docs/kubernetes_security/).

Every version, date and command here was checked against NIST, DISA, DoD CIO, FedRAMP, Federal Register and project sources on 2026-12-12; re-check them before you quote them in a deliverable. [Versions This Manual Covers](#versions-this-manual-covers) lists the standards, STIG releases and tool versions it was written against. The `$` is the shell prompt; do not type it.

## Purpose and Scope

A US federal or DoD system cannot go live on a government network until one named official accepts its security risk in writing. That signature is the ATO. The RMF is the process that produces the evidence the official reads before signing, and it does not stop at the signature: the system keeps producing evidence for as long as it runs.

Picture an aircraft maintenance tracking system: a web application, a database, and the Kubernetes platform under them. Before it can go live, someone decides how bad a breach would be (categorization), picks the security controls that level of harm requires (selection), builds and documents them (implementation), has an independent assessor test them (assessment), and hands the results to the official who signs (authorization). Then the team watches for drift and re-proves the controls on a schedule (monitoring).

Three kinds of artifact carry that evidence, and the rest of this manual connects them:

- **Controls** say what must be true. NIST SP 800-53 is the catalog, for example SC-8, "protect transmitted information."
- **Configuration rules** say how to make it true on a specific product. A DISA STIG for RHEL 9 or Kubernetes says which setting, how to check it and how to fix it.
- **Evidence** says it is true right now: scanner results, configuration files, certificate numbers for cryptographic modules, and a plan for whatever is still open.

The engineer's job is to keep those three linked, so that a scanner failure on one host lands on the right control in the package and gets a fix date, and so that a control in the package can be traced down to the command that proves it. The figure traces one real Kubernetes STIG finding through those links.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/compliance-light.svg" alt="One STIG finding traced up to the ATO decision. 1: a STIG check, run with oscap or a checklist, reads the Kubernetes controller manager settings on the cluster. 2: rule V-242376 comes back Open, CAT II, because --tls-min-version is not set. 3: the rule cites CCI-000068. 4: the CCI links the finding to the NIST SP 800-53 control AC-17(2). 5: the finding is recorded against that control in eMASS as a POA&amp;M line with a planned fix and a milestone date. 6: the Authorizing Official reads the package and decides ATO, IATT or DATO. After the signature, continuous monitoring reruns the checks on the cluster on a schedule." width="760" height="376" loading="lazy" />
  <img class="fig-d" src="/diagrams/compliance-dark.svg" alt="" aria-hidden="true" width="760" height="376" loading="lazy" />
  <figcaption>Follow the numbers: a failed check on the cluster becomes a control finding only through the CCI the STIG rule cites, and the open finding reaches the Authorizing Official as a dated POA&amp;M line. Monitoring then reruns the same check after the ATO.</figcaption>
</figure>

The same controls apply when the government does not run the system: commercial clouds are certified through FedRAMP, and contractors protect sensitive contract data under NIST SP 800-171 and CMMC. [Cloud Services: FedRAMP and DoD Impact Levels](#cloud-services-fedramp-and-dod-impact-levels) and [Contractor Systems: NIST SP 800-171 and CMMC](#contractor-systems-nist-sp-800-171-and-cmmc) cover them.

## The Vocabulary You Must Speak

Accreditation work uses many acronyms, and the people who review your package expect you to use them correctly. Learn this set first; the rest of the manual uses it. Most standards come from NIST (the National Institute of Standards and Technology), which publishes them as Special Publications (SP, such as SP 800-53) and Federal Information Processing Standards (FIPS, such as FIPS 199). DoD adds its own rules through DISA (the Defense Information Systems Agency).

The roles decide who does what. The **Authorizing Official** (AO) is the one person who accepts the risk and signs the ATO. The **Security Control Assessor** (SCA) independently tests the controls. The **Information System Security Manager** (ISSM) owns the security program for the system, and the **Information System Security Officer** (ISSO) runs day-to-day security operations.

The documents carry the evidence. These three, plus a risk assessment and the decision document, form the **authorization package**:

| Document | What It Says |
| --- | --- |
| SSP | System Security Plan: how every control is implemented |
| SAR | Security Assessment Report: what the independent assessor found |
| POA&M | Plan of Action and Milestones: how and when open findings get fixed, with dates |

The decisions name the outcome. **ATO** is Authority to Operate. **IATT** is Interim Authorization to Test, used when testing needs the live environment. **DATO** is Denial of Authorization to Operate: stop and disconnect.

The DoD-specific terms appear in every DoD package. **eMASS** (Enterprise Mission Assurance Support Service) is the DISA-hosted system of record where packages, control status, POA&Ms and decisions live; it needs a DoD smart card and an account in the right instance. A **STIG** (Security Technical Implementation Guide) is DISA's product-specific configuration ruleset, and an **SRG** (Security Requirements Guide) is the technology-class requirement a STIG implements. A **CCI** (Control Correlation Identifier) is a DISA identifier that breaks one 800-53 control into a single testable statement; it is the link that turns a STIG finding into a control finding. **ConMon** is continuous monitoring: rerunning scans and reviewing open findings on a schedule after the ATO is signed. **cATO** is continuous ATO, an authorization that relies on that monitoring instead of an expiry date.

Contractor and cloud work adds five more terms. **CUI** (Controlled Unclassified Information) is unclassified government information that a law, regulation or government-wide policy says must be safeguarded, such as export-controlled engineering drawings. **FCI** (Federal Contract Information) is non-public information provided by or generated for the government under a contract, such as a non-public statement of work, but not simple transactional data such as payment details. **SPRS** (Supplier Performance Risk System) is the DoD system where contractors post assessment results and the DoD checks them before award. A **C3PAO** (CMMC Third-Party Assessment Organization) is a company accredited to perform CMMC certification assessments. An **IL** (Impact Level) is the DoD's rating, IL2, IL4, IL5 or IL6, for how sensitive the data a cloud service may hold is.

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
Keep the boundary small. An existing platform boundary can let a new application inherit approved common controls instead of re-proving them. Before you decide that the existing boundary and authorization cover the application, review its data, dependencies and external connections, because it can still add an interconnection or data flow; update the package and get the required change approval.
:::

## Categorize the System

Categorization is the first decision that drives cost, because it sets how many controls you must implement. It assigns a LOW, MODERATE or HIGH impact level to each of confidentiality (C), integrity (I) and availability (A), using FIPS 199. Two rules decide how those three values combine, and DoD uses the second.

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
- The MODERATE and HIGH baselines select both `sc-8` and `sc-8.1`; LOW selects neither. SC-8(1) requires the selected cryptographic protection for transmitted information. On a platform, TLS at ingress and mutual TLS between services are possible implementations; document the protected paths, the selected parameters, the validated cryptography behind them (see [FIPS 140 Validated Cryptography](#fips-140-validated-cryptography)), and any additional requirements from the system's baseline and overlays.
- The assessment methods come from SP 800-53A, which the NIST OSCAL catalog merges into each control.

Two kinds of shared control keep you from writing the same text many times. A **common control** is implemented once by a provider and inherited by many systems, such as a data center's physical security or a platform's central logging. A **hybrid control** is partly inherited and partly system-specific. Shared controls are how a platform team shortens every tenant's path to ATO: document and evidence your controls once, and every tenant inherits them.

Learn the baseline sizes, because the first question on a new system is which baseline and how big it is. These counts include control enhancements, as the 800-53B baseline profiles list them:

| Baseline | Controls Selected (Release 5.2.0) |
| --- | --- |
| LOW | 149 |
| MODERATE | 287 |
| HIGH | 370 |
| PRIVACY | 96 |

To check the catalog yourself, download it from NIST's OSCAL content, pinned to a release tag:

```console
$ curl -sfLO https://raw.githubusercontent.com/usnistgov/oscal-content/v1.6.0/nist.gov/SP800-53/rev5/json/NIST_SP-800-53_rev5_catalog.json
```

List the families with [jq](/docs/jq_yq/):

```console
$ jq -r '.catalog.groups[] | "\(.id) \(.title)"' NIST_SP-800-53_rev5_catalog.json
```

Expect 20 lines, from `ac Access Control` to `sr Supply Chain Risk Management`. The catalog's `metadata.version` field reads `5.2.0`.

## STIGs: From a Rule to a Control Finding

Controls say what must be true; STIGs say how to make it true on one product. A STIG is a product's configuration rulebook: exact settings with a check procedure and a fix procedure for each rule. When a product has no STIG, you assess it against the parent SRG. STIG checklists provide product-configuration evidence for the controls they map to. [The STIGs in Practice manual](/docs/stigs/) covers the scanning and checklist work in depth; this section explains how a STIG result becomes a control finding.

Each rule carries several identifiers, and assessors use all of them. These are the real values for one rule in the Kubernetes STIG V2R6:

| ID | Example | Meaning |
| --- | --- | --- |
| Vuln ID | `V-242376` | Stable identifier across releases |
| Rule ID | `SV-242376r960759_rule` | Identifier for this revision of the rule text |
| STIG ID | `CNTR-K8-000150` | Product-specific requirement number |
| CCI | `CCI-000068` | Links the rule to an 800-53 control |
| SRG ID | `SRG-APP-000014-CTR-000035` | The parent SRG requirement |

Severity is the **CAT** (category) level. STIG files store it in **XCCDF** (Extensible Configuration Checklist Description Format), the XML format for checklists, as a `severity` attribute. CAT I (XCCDF `severity="high"`) directly and immediately enables loss of confidentiality, integrity or availability, and open CAT I findings generally block an ATO. CAT II (`medium`) has the potential to lead to loss. CAT III (`low`) degrades protective measures. Always record the version and release (`VxRy`) you assessed against, because a new release can change, add or retire rules.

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

Each rule in a checklist ends as one of four statuses: **Not a Finding**, **Open**, **Not Applicable** or **Not Reviewed**. A wrong status is a common reason an assessor rejects results, so choose each one with care.

:::caution
Not Applicable means the rule's condition does not exist on your system, for example a kubeadm file path on a distribution that does not use kubeadm. It does not mean "we met this a different way." Marking a rule you satisfied differently as Not Applicable gets whole batches of results rejected. Use Not a Finding with evidence of the equivalent implementation, or Open with a mitigation.
:::

To size the work, count the rules. The Kubernetes STIG V2R6 has 92 rules, 18 CAT I and 74 CAT II. Following each rule's CCI to the 800-53 control, the most common targets are CM-6 (Configuration Settings), AC-3 (Access Enforcement) and SC-23 (Session Authenticity). The RKE2 STIG V2R7 has only 21 rules (4 CAT I, 17 CAT II), because RKE2 sets most of those defaults by design. [Map STIG Rules to Controls](#map-stig-rules-to-controls) shows how to compute these numbers yourself.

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

- `profile: "cis"` applies the CIS (Center for Internet Security) Kubernetes benchmark settings. It runs etcd as a dedicated `etcd` user, tightens manifest permissions to 600, applies default NetworkPolicies, and enforces Pod Security `restricted` outside a few system namespaces. Copy the CIS sysctl file into place yourself, as the hardening guide describes.
- `aescbc` is the default secrets encryption provider, and RKE2 documents FIPS compliance only with `aescbc`, not `secretbox`.
- Take audit retention values from the STIG release you assess against; these numbers are examples.

:::note
RKE2 hardens the cluster, not the host operating system. You still apply the OS STIG (RHEL or Ubuntu) and enable OS FIPS mode separately. Of the network plugins (CNIs, Container Network Interface plugins) bundled with RKE2, only Canal (the default) is rebuilt for FIPS. RKE2's FIPS documentation describes FIPS 140-2 enablement with the BoringCrypto module, a validated build of Google's BoringSSL cryptography; because every FIPS 140-2 certificate is now Historical, confirm the current certificate status with the vendor before you write it into a package.
:::

Checklists live in DISA STIG Viewer files: `.ckl` (XML, STIG Viewer 2) or `.cklb` (JSON, STIG Viewer 3). Open-source scanners produce the evidence that fills them: OpenSCAP runs SCAP benchmarks against hosts and images, and [Run the Compliance Tooling](#run-the-compliance-tooling) shows it end to end.

## FIPS 140 Validated Cryptography

STIGs say how to configure a product; FIPS 140 says which cryptographic code may protect the data at all. An assessor checks whether your cryptography is **validated** or only **compliant**, and treats the two very differently. FIPS validated means this exact module version, in a tested operating environment, holds a validation certificate from the Cryptographic Module Validation Program (CMVP) whose status your system may rely on, and runs in its approved mode. "FIPS compliant" or "FIPS capable" usually means "uses approved algorithms," which is weaker; NIST treats cryptography from a non-validated module as providing no protection. [The Cryptography manual](/docs/cryptography/) covers the algorithms and keys themselves.

:::caution
Never write "FIPS compliant" in a package. Name the module, its CMVP certificate number, the standard (140-2 or 140-3) and how approved mode is enabled. An assessor who reads "FIPS compliant" reads "not validated" and opens a finding.
:::

The standard finished a transition this year, and the dates matter:

| Topic | FIPS 140-2 | FIPS 140-3 |
| --- | --- | --- |
| New submissions | Accepted through 2022-03-31 | Accepted since September 2020 |
| Status on 2026-12-12 | No Active certificates; the remaining validations moved to the Historical list on 2026-09-21 | Active until each certificate's sunset date: normally five years for a full validation; an interim validation starts with two years and needs a follow-up submission to reach five |
| Use | Existing systems only; not for new acquisitions | New and existing systems |
| Requirements | Self-contained in FIPS 140-2 | References ISO/IEC 19790 and 24759 |

The rule: new systems use FIPS 140-3 validated modules. A FIPS 140-2 module is acceptable only on a system that already uses it, and you should have a plan to replace it. For every module, record the validation certificate, the exact version, the operating conditions and the current status. Active and Historical are different statuses: CMVP guidance restricts Historical modules to existing systems, and a Revoked validation cannot support a compliance claim at all. Check the individual certificate, including its sunset date and caveats, rather than assuming its status.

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

Read the build information embedded in the binary, which shows which module the build selected without trusting a README:

```console
$ go version -m app | grep -E 'GOFIPS140|DefaultGODEBUG'
	build	DefaultGODEBUG=fips140=on
	build	GOFIPS140=v1.26.0-cd900eea
```

Put that check in CI and keep its output as build evidence. It does not show how the deployed process runs or which network paths use TLS. For runtime evidence, have the service log the result of `crypto/fips140.Enabled()`, which reports whether FIPS 140-3 mode is active, and record the TLS configuration of each protected path. The Go documentation also notes that using a validated module may not, on its own, satisfy every regulatory requirement. Pin the module version you name in the package: the `GOFIPS140=certified` alias changes only in major Go releases (Go 1.27.5 still maps it to v1.0.0), and Go removes an older module once a newer one is certified. FIPS mode alone does not block non-approved algorithms. To find them in a test suite, run with `GODEBUG=fips140=only`, which makes them error or panic; for a program that hashes with MD5:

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

The signature starts the Monitor step; it does not end the work. NIST SP 800-137 describes the continuous monitoring (ConMon) program behind it. On a platform, ConMon is three recurring jobs:

- Rerun scans and STIG checks on a fixed schedule, and again whenever DISA publishes a new STIG release for a product you run.
- Review the POA&M on a schedule (monthly is common), close what is fixed, and update the dates of what is not.
- Analyze each planned change for its security impact before you make it. A change that is likely to affect the system's security posture, such as a new interconnection, a new operating system or a larger boundary, is a **significant change**, and the AO can require a new assessment or a new authorization for it.

A fixed reauthorization date is the old model. A system with a working ConMon program can move to **ongoing authorization**, where the AO relies on ConMon data instead of a periodic snapshot.

**cATO** (continuous ATO) goes further. The DoD CIO (Chief Information Officer) memo of February 2, 2022 requires an AO to show three competencies, and a software factory alone is not enough:

1. **Continuous monitoring** of RMF controls with ongoing visibility inside the boundary.
2. **Active cyber defense**: the ability to respond to threats in real time, usually with a Cybersecurity Service Provider (CSSP), an accredited security operations team, watching the boundary.
3. **A secure software supply chain**: an approved DevSecOps reference design with automated scanning, signing and software bills of materials (SBOMs, lists of every component in a build). [The Trivy manual](/docs/trivy/) covers scanning and SBOMs, and [the Cosign manual](/docs/cosign/) covers signing.

A cATO does not expire while that posture holds, and it is revoked for poor posture or an incident. The DoD CIO's cATO evaluation criteria describe how an AO judges each competency.

:::note
On 2025-09-24 the DoD CIO announced the **Cybersecurity Risk Management Construct** (CSRMC), a five-phase lifecycle (design, build, test, onboard, operations) with ten strategic tenets, meant to replace RMF's point-in-time checkpoints with continuous, automated risk management. As of 2026-12-12, DoDI 8510.01 (July 2022) remains the published DoD RMF instruction, so programs still produce RMF artifacts while CSRMC guidance matures. The skills here carry over; CSRMC expects more of the evidence to come from automation.
:::

## Cloud Services: FedRAMP and DoD Impact Levels

An ATO covers a system the government runs, but most platforms sit on a commercial cloud whose data centers and managed services fall inside your boundary. FedRAMP (the Federal Risk and Authorization Management Program, run by the General Services Administration) assesses a cloud service once so that every agency can reuse the evidence. The DoD adds its own layer on top, the Impact Levels.

### FedRAMP Certification Scope and Structure

FedRAMP evaluates a commercial cloud service offering, not your system. Each agency still categorizes its own system, reviews the provider's package, and has its AO sign the ATO. The FedRAMP Consolidated Rules for 2026 (CR26), the program's single published ruleset, make this explicit with new names: a FedRAMP authorization is now a **FedRAMP Certification**, and the provider's continuous monitoring is **Ongoing Certification**. Office of Management and Budget (OMB) Memorandum M-24-15 (July 25, 2024) rescinded the policy that created the Joint Authorization Board (JAB) and its provisional ATOs (P-ATOs), so read "JAB P-ATO" in older packages as history.

CR26 describes every certification with three choices:

| Term | Values | What It Means |
| --- | --- | --- |
| Certification Type | 20x or Rev5 | 20x proves security outcomes with measurements; Rev5 is the legacy approach built on documented NIST SP 800-53 Rev 5 controls |
| Certification Class | A, B, C, D | How much assurance evidence the provider commits to supply, from minimal (A) to significant (D) |
| Certification Path | Program or Agency | Program: FedRAMP certifies directly, with no sponsor. Agency: an agency authorizes and sponsors the service first; Rev5 only |

Classes replaced the Low, Moderate and High labels, and FedRAMP states that they are not one-for-one replacements: the impact level still describes the agency's system, while the class describes the provider's evidence. FedRAMP presumes Class B adequate for most Low systems, Class C for most Low and Moderate systems, and Class D for most systems at any impact level; no class covers classified systems. Older documents, including the DoD's, still say "FedRAMP Moderate" and "FedRAMP High." The CR26 control references list 155 controls and enhancements for Rev5 Class B, 322 for Class C and 409 for Class D, carrying forward the former Low, Moderate and High baselines.

### FedRAMP Today: Rules and Deadlines in Effect

FedRAMP 20x, announced in March 2025, replaces narrative control write-ups with **Key Security Indicators** (KSIs): outcome claims that the provider proves with measurements, where the assessor checks both the capability and the automation that produces the result. It suits cloud-native services built on FedRAMP-certified infrastructure; a provider that runs its own infrastructure, or needs Class D today, still uses Rev5. The status on 2026-12-12:

- 20x Program Certification is open for Classes A, B and C. The pipelines opened on August 3, 2026 (Class A) and August 31, 2026 (Classes B and C), and the first full CR26 Class C certification came in October 2026. A 20x Class D is planned for 2027.
- CR26 has applied to new 20x applications since July 4, 2026. From January 1, 2027 it applies to new Rev5 applications and to every active 20x service.
- FedRAMP accepts no new Rev5 applications after June 11, 2027. Grace periods end on February 1, 2028, and existing Rev5 certifications remain active until at least December 31, 2028 unless FedRAMP is directed otherwise.
- Rev5 packages move from Word and Excel templates to JSON data (OSCAL is optional in some cases), and POA&Ms give way to a list of Accepted Weaknesses.

### DoD Impact Levels

The DoD treats FedRAMP as its minimum and adds requirements through DISA's Cloud Computing Security Requirements Guide (CC SRG), now published as a Cloud Service Provider SRG and a Mission Owner SRG. DISA grants a cloud service a DoD **Provisional Authorization** (PA) at an Impact Level; your own AO still signs your ATO. **FedRAMP+** means the DoD-specific controls and parameters added above the FedRAMP baseline:

| Level | Data It May Hold | Builds On |
| --- | --- | --- |
| IL2 | Non-controlled unclassified information, including public information | FedRAMP Moderate, with no extra DoD assessment |
| IL4 | CUI | FedRAMP Moderate plus FedRAMP+ |
| IL5 | Higher-sensitivity CUI, mission-critical data and unclassified national security systems | FedRAMP High plus FedRAMP+ |
| IL6 | Classified information up to SECRET | FedRAMP High plus FedRAMP+ and the CNSSI 1253 classified overlay |

DISA folded the old levels 1 and 3 into IL2 and IL4. The higher levels carry design constraints: provider staff with access to IL4 and IL5 data must be US citizens, US nationals or US persons; IL5 needs physical separation from tenants outside the federal government; and IL4 and IL5 workloads reach DoD networks through a Cloud Access Point (CAP), a DoD-controlled connection between commercial clouds and DoD networks. Agree on the IL with the AO before you choose a region or a service.

### Inheriting Controls From a Certified Cloud

Inheritance works like [common and hybrid controls](#controls-baselines-and-inheritance): the provider's package says, control by control, what the provider does, what is shared and what the customer must do, and your SSP claims only your part. Work it in four steps:

1. Request the package through the provider's FedRAMP Marketplace listing.
2. Confirm that every service you use is inside the certified boundary (and the DoD PA at your IL). A service outside it inherits nothing.
3. Sort controls into inherited (PE, physical security), shared (AU: the provider logs its control plane, you log your workloads) and yours (CM-6 on the nodes you run).
4. Implement each customer responsibility and the provider's **Secure Configuration Guide**, and record the provider under `leveraged-authorizations` in the OSCAL SSP.

The cloud covers its own layer only. The operating systems and clusters you run on it still need STIG checklists for a DoD ATO.

## Contractor Systems: NIST SP 800-171 and CMMC

A company that builds things for the DoD runs its own email, file shares, pipelines and clusters. Those are not federal systems, and the CMMC rule states that it does not apply to federal systems a contractor operates for the government. When the company's own systems hold FCI or CUI, the contract requires a published standard, and CMMC is how the DoD checks it.

### FAR and DFARS Requirement Sources

Two contract clauses carry the obligation. They come from the FAR (Federal Acquisition Regulation), which applies to all federal contracts, and the DFARS (Defense Federal Acquisition Regulation Supplement), which adds DoD rules. **FAR 52.204-21** sets 15 basic safeguarding requirements for systems that hold FCI. **DFARS 252.204-7012** covers CUI: implement NIST SP 800-171 and report cyber incidents to the DoD within 72 hours of discovery. When an external cloud provider stores, processes or transmits covered defense information in performance of the contract, the clause also requires that provider to meet security requirements equivalent to the FedRAMP Moderate baseline and to comply with the clause's requirements for cyber incident reporting, malicious software, media preservation, access for forensic analysis and damage assessment. Determine which data and contract scope apply before you apply that requirement to a service.

**NIST SP 800-171** is derived from SP 800-53. NIST starts from the 800-53B MODERATE baseline, because CUI is categorized at no less than moderate confidentiality, and removes what is primarily the government's job, what does not protect the confidentiality of CUI, and what other requirements already cover. Two revisions matter:

| Revision | Published | Requirements | Status |
| --- | --- | --- | --- |
| Rev 2 | February 2020, updated January 2021 | 110 | Withdrawn by NIST on 2024-05-14, but still what DFARS 252.204-7012 and CMMC require |
| Rev 3 | May 2024 | 97, in 17 families | Current at NIST; not what CMMC assesses |

Build and score against **Rev 2**: 32 CFR Part 170 incorporates it by reference, and the 7012 clause in the current DoD class deviation names Revision 2. Map your evidence to Rev 3 as you go, because the DoD will move eventually.

### CMMC Levels and Assessments

CMMC (Cybersecurity Maturity Model Certification) adds no controls. It decides who checks the contractor's claim, and how often:

| Level | Protects | Requirements | Who Assesses | How Often |
| --- | --- | --- | --- | --- |
| 1 | FCI | The 15 in FAR 52.204-21 | The contractor; no POA&M allowed | Every year |
| 2 | CUI | The 110 in NIST SP 800-171 Rev 2 | The contractor or a C3PAO, as the contract specifies | Every three years |
| 3 | CUI facing advanced threats | 24 selected from NIST SP 800-172, on top of a Final Level 2 (C3PAO) | DCMA DIBCAC, the government assessors of the Defense Contract Management Agency's Defense Industrial Base Cybersecurity Assessment Center | Every three years |

Level 3 uses the February 2021 edition of SP 800-172, even though NIST published Rev 3 in May 2026, because that is the edition the rule incorporates. After every assessment, and every year after that, a senior company official affirms continued compliance in SPRS. The result is a **CMMC Status**, such as "Final Level 2 (Self)", and the contract names the status it requires.

### The SPRS Score in Plain Terms

A Level 2 score starts at 110 and loses each unmet requirement's weight: 5 points where the gap could lead to significant exploitation of the network or exfiltration of CUI (missing multi-factor authentication is one), 3 where the effect is specific and confined, and 1 for the rest. The score can go below zero, and without a current SSP the assessment cannot be completed at all. The score also sets the rules for open items:

- A **Conditional** status needs at least 80 percent, which is 88 of 110, and only 1-point requirements on the POA&M.
- The one 3-point exception is CUI encryption that is in place but not FIPS-validated, which is why the [FIPS 140 section](#fips-140-validated-cryptography) matters to contractors too.
- Some requirements, including the SSP itself, can never sit on a POA&M.
- Close the POA&M and post the closeout in SPRS within 180 days, or the Conditional status expires.

### CMMC Implementation Status on 2026-12-12

The **CMMC Program rule, 32 CFR Part 170**, was published on 2024-10-15 and took effect on 2024-12-16. The **DFARS acquisition rule**, which adds clause 252.204-7021 and provision 252.204-7025, was published on 2025-09-10 and took effect on 2025-11-10. That started Phase 1, in which contracts may require Level 1 (Self) or Level 2 (Self). The rule schedules Phase 2 (C3PAO assessments as a condition of award) for 2026-11-10, Phase 3 for 2027-11-10 and full implementation for 2028-11-10.

Phase 2 did not start. On 2026-07-13 the DoD CIO, writing under the department's secondary name, Department of War, suspended the advance to Phase 2, paused the later milestones, and set up a CMMC Reform Task Force for a 60-day review. Class Deviation 2026-O0025, Revision 3 (2026-09-03) tells contracting officers to remove or revise CMMC requirements in solicitations and contracts, still permits Level 1 (Self) and Level 2 (Self), and keeps NIST SP 800-171 Rev 2 compliance under DFARS 252.204-7012. On 2026-12-12 the DoD had published no date for resuming Phase 2.

The pause did not change the rule text or the duty to protect CUI: self-assessments, SPRS scores, annual affirmations and the 7012 clause still apply. Stay ready for a C3PAO, and confirm the current phase with your contracting officer before you plan around a date.

### Scope the CUI Environment First

Every asset in scope must meet the requirements, so scope is where a platform team saves or loses the most money. The CMMC rule sorts Level 2 assets into five categories:

| Category | Purpose and Scope | Assessed Against |
| --- | --- | --- |
| CUI Assets | Process, store or transmit CUI | All Level 2 requirements |
| Security Protection Assets | Provide security functions, such as the identity provider and log pipeline | The requirements relevant to their function |
| Contractor Risk Managed Assets | Can hold CUI, but policy keeps it off them | SSP review; limited checks |
| Specialized Assets | IoT, operational technology, test equipment | SSP review only |
| Out-of-Scope Assets | Separated assets that cannot hold or protect CUI | Nothing; justify the separation |

The usual design is an enclave: dedicated cloud accounts or a dedicated cluster for CUI work, with everything else kept out. Shared identity, logging and scanning services still land in scope as Security Protection Assets. CUI in a cloud service needs a service that is FedRAMP Moderate (or higher) authorized on the Marketplace, or one that meets the DoD's Moderate equivalency standard (the DoD CIO memo of 2023-12-21 asks for 100 percent of the Moderate baseline, assessed by a FedRAMP-recognized assessor), and your SSP must document the provider's customer responsibilities. The rule still uses the Moderate wording, so confirm with your contracting officer or assessor how they treat a 20x class certification.

The assessor receives an asset inventory, a scope diagram, an SSP answering all 110 requirements, evidence for each NIST SP 800-171A assessment objective, and a POA&M within the limits above.

### RMF, FedRAMP and CMMC Side by Side

The three regimes share a control catalog and differ in who owns the system and who signs:

| | RMF and ATO | FedRAMP | CMMC |
| --- | --- | --- | --- |
| Applies to | Systems run by or for the government | Commercial cloud services agencies use | Contractors' own systems holding FCI or CUI |
| Who decides | The system's Authorizing Official | FedRAMP certifies; each agency still authorizes its own use | The contractor, a C3PAO or DCMA DIBCAC assesses; the contracting officer checks SPRS |
| What you get | An ATO, IATT or DATO for one system | A FedRAMP Certification on the Marketplace; for DoD, a DISA PA at an IL | A CMMC Status in SPRS, kept by reassessment and annual affirmation |
| What the platform team produces | SSP statements, STIG checklists, scans, POA&M, OSCAL data | As a customer, SSP entries for what you configure, citing inherited controls | Scoped inventory and diagram, SSP for 110 requirements, objective-level evidence |

## OSCAL: Compliance as Data

Everything so far produces documents that are out of date soon after they are signed. **OSCAL** (Open Security Controls Assessment Language) is NIST's machine-readable format for the same content, in JSON, XML or YAML, so a tool can answer "which controls in this SSP have no implementation" without a human reading anything. FedRAMP's Consolidated Rules for 2026 move cloud certification packages off Word and Excel templates to machine-readable data, and OMB M-24-15 directs agencies' compliance tools to read and write OSCAL.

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

A **component definition** says how one product satisfies controls, independent of any system. Its `source` field names the catalog the control IDs come from. This one is valid against OSCAL 1.2.3. Save it as `component.yaml`; [Validate an OSCAL Document With `oscal-cli`](#validate-an-oscal-document-with-oscal-cli) checks it:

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

Compliance is a process, not a service, so there is nothing to deploy. What a platform engineer does run is the tooling that produces and checks evidence: a SCAP scanner against hosts and images, a script that follows CCIs to controls, and a validator for OSCAL files. This section runs each one. For a scanner image you can run in a cluster or a pipeline, and for turning results into STIG Viewer checklists, see [the STIGs in Practice manual](/docs/stigs/).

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

`oscap xccdf eval` exits `1` on an execution error and `2` when at least one evaluated rule returned `fail`, `unknown` or `error`, so a pipeline can tell "the scan ran and found problems" from "the scan broke." Exit `0` means none of those results occurred; it does not mean every control was checked or passed. `notchecked`, `notapplicable` and manual rules leave the exit code at `0`, so inspect the results file and handle them separately. The scan prints one block per rule, and its `Result` line holds the result (`pass`, `fail`, `unknown`, `notapplicable`, `notchecked`, `error`). `notchecked` means the content has no automated check, so a person must decide that rule.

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

On a laptop without RHEL, you can learn the scanner inside a temporary UBI 9 container that installs `openscap-scanner` from the UBI repositories and scans itself. First get the content. Download the SCAP Security Guide release from ComplianceAsCode:

```console
$ curl -sfLO https://github.com/ComplianceAsCode/content/releases/download/v0.1.83/scap-security-guide-0.1.83.zip
```

Download its published checksum file:

```console
$ curl -sfLO https://github.com/ComplianceAsCode/content/releases/download/v0.1.83/scap-security-guide-0.1.83.zip.sha512
```

Check the zip against the checksum. The command prints `scap-security-guide-0.1.83.zip: OK` when they match:

```console
$ shasum -a 512 -c scap-security-guide-0.1.83.zip.sha512
```

Unpack it:

```console
$ unzip -q scap-security-guide-0.1.83.zip
```

Then run the scan in a container that is removed when it exits. The command prints the number of rules it evaluated:

```console
$ docker run --rm -v "$PWD/scap-security-guide-0.1.83:/content:ro" registry.access.redhat.com/ubi9/ubi:latest bash -c 'dnf -q -y install openscap-scanner && oscap xccdf eval --profile xccdf_org.ssgproject.content_profile_stig /content/ssg-rhel9-ds.xml | grep -c "^Result"'
```

It scans a container rather than your host, so most host rules report `notapplicable` or `fail`. Treat it as practice, not evidence.

### Map STIG Rules to Controls

Scanners report results by rule; the package reports status by control. This short script follows every rule in a STIG's XCCDF file through its CCI to the 800-53 Revision 5 control, using DISA's CCI list. Download the Kubernetes STIG:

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

The output shows that most Kubernetes STIG rules map to CM-6, AC-3 and SC-23, so the SSP statements for those controls need the most evidence.

### Record a Result as Evidence or a POA&M Line

A mapped rule still needs a status, and each status needs a record. You decide one rule at a time, and a real package has hundreds of them. Run the rule's check, keep the command and its output with the date and host, and then do one of three things:

- **The check passes:** mark it Not a Finding and attach the output.
- **The check passes at a different path:** mark it Not a Finding and record the mapping. For example, a rule that checks static pod manifests under `/etc/kubernetes/manifests` (where kubeadm puts them) is checked on RKE2 under `/var/lib/rancher/rke2/agent/pod-manifests`. The files exist, so the rule applies; it is not Not Applicable.
- **The check fails:** mark it Open and write a POA&M line.

A POA&M line answers what is wrong, which control it affects, how bad it is, and when it will be fixed. A line for the controller manager rule from [STIGs: From a Rule to a Control Finding](#stigs-from-a-rule-to-a-control-finding) looks like this:

| Field | Example |
| --- | --- |
| Weakness | V-242376: the controller manager does not set `--tls-min-version` |
| Source | Kubernetes STIG V2R6, scan of `<date>` on `<host>` |
| Control | AC-17(2), through CCI-000068 |
| Severity | CAT II |
| Planned fix | Set `--tls-min-version=VersionTLS12` in the cluster configuration and restart the controller manager |
| Milestone | Fix deployed and rescanned by `<date>` |

Write Not Applicable only when the condition the rule checks does not exist on the system at all, and give the reason in one paragraph.

### Validate an OSCAL Document With `oscal-cli`

An OSCAL file that does not match the schema fails silently in the next tool, so validate every one you write. The OSCAL Java command-line tool (`oscal-cli`), which NIST's OSCAL tools page lists, started at `usnistgov/oscal-cli` (last release 1.0.3, February 2024); its maintained line is published by the Metaschema Framework project, which releases it as a zip on Maven Central and as a container image. Version 3.2.0 validates OSCAL 1.2.x content and needs Java 11 or later when you run the zip.

Validate the `component.yaml` file from [OSCAL: Compliance as Data](#oscal-compliance-as-data) with the container image, mounting the current directory read-only:

```console
$ docker run --rm -v "$PWD:/data:ro" ghcr.io/metaschema-framework/oscal-cli:3.2.0 validate /data/component.yaml
Validating 'file:/data/component.yaml' as YAML.
The file 'file:/data/component.yaml' is valid.
```

The zip from Maven Central (`oscal-cli-enhanced-3.2.0-oscal-cli.zip`) runs the same way as `./bin/oscal-cli validate component.yaml`. The command exits `0` for a valid file and `1` for an invalid one, and it names the failing path, for example `#/component-definition/metadata: required key [title] not found`. `oscal-cli validate` detects the model from the document; it also converts between XML, JSON and YAML (`convert`) and resolves a profile into a flat catalog (`resolve-profile`).

## Lula: Validating OSCAL Against a Live System

A valid OSCAL file can still describe a system whose configuration changed last week. Lula, the open-source compliance-as-code tool from Defense Unicorns, checks the live system against the file, and [the Lula manual](/docs/lula/) covers it in full. There are two Lulas. **Lula 1** (`defenseunicorns-labs/lula1`, last release v0.16.0 in January 2025, in maintenance mode) checks an OSCAL component definition against a running system and writes OSCAL assessment results; it reads OSCAL 1.1.x, so pin `oscal-content` tag `v1.4.0` for it. The current **Lula** (npm package `lula2`, early-stage) manages controls as YAML in Git and does not read or write OSCAL.

Lula 1 separates collecting evidence from judging it. `lula validate` exits `0` whenever it ran, even when a control is `not-satisfied`; `lula evaluate` compares the newest result with a stored threshold and exits `1` on a regression.

:::caution
If you wire only `lula validate` into CI, a control that regresses never fails the build. Gate on `lula evaluate`.
:::

Automation proves technical configuration only. Policy, procedure and people controls such as AC-1 (policy), AT-2 (training) and PS-3 (screening) cannot be validated by a test; mark them manual or inherited instead of pretending a check covers them.

## Control Mapping: One Finding, Traced Both Ways

With scanners, mappings and validators in place, you can do what assessors ask for most often: trace a single technical fact through every layer, in both directions. Downward from a control: what must be true on the system. Upward from a scan result: which control it evidences. This mapping, built from the Kubernetes STIG and the 800-53 catalog, covers the controls a platform team touches most:

| 800-53 Control | STIG Theme That Evidences It | How You Prove It |
| --- | --- | --- |
| AC-3 Access Enforcement | RBAC, admission control, kubelet authorization mode | Checklist entry plus the live RBAC and admission configuration |
| AC-17(2) Remote Access Crypto | TLS 1.2 minimum on the API server, controller manager and kubelet | `--tls-min-version` plus validated-module evidence |
| AU-2, AU-3 Audit | API server audit logging on, with retention and identity in each record | Audit policy file plus a sample record |
| CM-6 Configuration Settings | Hardened flags, file ownership and permissions | STIG checklist, the RKE2 CIS profile, configuration management run reports |
| CM-7 Least Functionality | Profiling disabled, ports and protocols restricted, no privileged host ports for user pods | Running component arguments, port inventory |
| SC-8(1) Transmission Crypto | TLS on ingress, mutual TLS in the mesh | The deployed artifact and its module version (`go version -m`), runtime approved-mode evidence (`crypto/fips140.Enabled`), the certificate and Security Policy, and the TLS configuration of each protected path |
| SC-23 Session Authenticity | Certificates, CA files and client authentication on the API server, kubelet and etcd | Component flags plus certificate rotation evidence |
| SC-28 Data at Rest | Secrets encryption at rest | `rke2 secrets-encrypt status` with the `aescbc` provider |
| SR and CM Supply Chain | Images from trusted signed sources, SBOMs | Signatures, SBOMs and scan results from the pipeline |

Read the table downward to write an SSP implementation statement, and upward to turn a scanner result into a control status. The CCI on each STIG rule is the link between the two: it carries a finding from the rule you ran to the control the AO accepts risk on.

:::tip
Configuration drift, a setting that was hardened once and changed later, is one source of CM-6 and CM-7 findings; compare the intended settings with the current state and the deployment history. Configuration-management code ([Ansible](/docs/ansible/) playbooks, or the remediation content SCAP Security Guide generates) is the implementation evidence for those controls. Point the assessor at the code and its run reports, so drift shows up in a report instead of at the assessment.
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
8. Go services have `go version -m` output captured in CI and runtime approved-mode evidence from `crypto/fips140.Enabled`, and the deployment environment appears in the certificate's tested list.
9. A monitoring strategy schedules scans, STIG re-checks and monthly POA&M reviews; for cATO, all three competencies have evidence.
10. Every OSCAL reference is pinned to a tagged release, every OSCAL file passes `oscal-cli validate`, and any Lula 1 pipeline gates on `lula evaluate`.
11. Every control inherited from a cloud provider cites a service inside the provider's FedRAMP certified boundary (and DoD PA at your IL), and every customer responsibility from its package is implemented.

## Failure Modes and Fixes

Compliance failures often look like stalled paperwork, but most have a technical cause and a fix. The entries start with scan and tooling failures, then evidence the assessor rejects, then problems with the authorization itself.

### `oscap` Exits 2 and the Pipeline Fails

Exit code `2` means the scan ran and at least one evaluated rule returned `fail`, `unknown` or `error`; it is a result, not a crash. Exit code `1` is an execution error, usually a wrong profile ID. Confirm the profile ID against the data stream:

```console
$ oscap info --profiles /usr/share/xml/scap/ssg/content/ssg-rhel9-ds.xml
```

If the profile is right, count the results by value to see what the scan found:

```console
$ sudo oscap xccdf eval --profile xccdf_org.ssgproject.content_profile_stig /usr/share/xml/scap/ssg/content/ssg-rhel9-ds.xml | grep '^Result' | sort | uniq -c
```

Many `fail` results are real findings, and `unknown` or `error` results need a person to check the rule: decide whether failures block the build or only produce a report. If most rules report `notapplicable` instead, the data stream does not match the target OS, or you ran host rules against a container.

### Most Checklist Rules Stay Not Reviewed After a Scan

Two causes are common. The first is manual rules: the scanner checks only the rules that have an automated check. DISA SCAP benchmarks leave the manual rules out, and the Kubernetes STIG has no SCAP benchmark at all, so those rules stay Not Reviewed until a person checks them. The second cause is a release mismatch: the scan content targets a different STIG release (`VxRy`) than the checklist, so the import cannot match the rules. Compare the release in the benchmark or profile description with the release in the checklist header. Rebuild the checklist from the release the content targets, then work the remaining manual rules by hand. [The STIGs in Practice manual](/docs/stigs/) covers checklist imports step by step.

### STIG Check Paths Do Not Exist on the Cluster

The Kubernetes STIG's check text assumes kubeadm file locations, and RKE2 and k3s put files elsewhere. Find where your distribution keeps the component's configuration, run the equivalent check there, and record the mapping from the STIG's path to yours as part of the evidence. On RKE2, the configuration is in `/etc/rancher/rke2/` and the static pod manifests are in `/var/lib/rancher/rke2/agent/pod-manifests`. List the manifests:

```console
$ sudo ls -l /var/lib/rancher/rke2/agent/pod-manifests
```

### `oscal-cli` Reports a Required Key Not Found

The document is missing a field the schema requires, or it was written for a different OSCAL version. Read the path in the message (for example `#/component-definition/metadata`) and add the field. Then check which OSCAL version the document declares:

```console
$ grep -n 'oscal-version' component.yaml
```

Compare that value with the OSCAL version your tools support: `oscal-cli` 3.2.0 reads 1.2.x, and Lula 1 reads 1.1.x.

### Lula Finds a Failure but CI Passes

Only `lula validate` is in the pipeline, and it exits `0` whenever it ran. Add `lula evaluate` after it and gate on its exit code. [The Lula manual](/docs/lula/) shows the full pipeline.

### TLS Handshakes Fail After Enabling FIPS Mode

Clients offer only non-approved cipher suites or key exchanges, or a peer uses a non-approved curve. First confirm that the host runs the FIPS system-wide crypto policy; the command prints `FIPS`:

```console
$ update-crypto-policies --show
```

Then attempt a handshake from the FIPS-mode host and inspect the negotiated protocol and cipher, or the alert that ends the handshake:

```console
$ openssl s_client -connect <host>:443
```

One connection tests only what the two sides have in common; it does not list every option the server supports. Compare both endpoints' TLS configuration, and constrain `s_client` with `-tls1_2`, `-cipher` or `-groups` when you need to test a particular version, suite or group. [The TLS Certificates manual](/docs/tls_certificates/) covers reading that output. Update the clients, and configure the TLS implementation each endpoint actually uses; an OS crypto policy does not configure every application library.

### Batches of Not Applicable Results Are Rejected

Not Applicable was used for "we did it differently." Re-read each rejected rule's check text: if the condition it checks exists on your system, the rule applies. Change those to Not a Finding with evidence of the equivalent implementation, or to Open with a mitigation, and keep Not Applicable for conditions that do not exist. [Record a Result as Evidence or a POA&M Line](#record-a-result-as-evidence-or-a-poam-line) shows each case.

### The Assessor Rejects the Cryptography Claim

The package described algorithms ("AES-256, FIPS compliant") instead of modules, or it names a FIPS 140-2 module that is now Historical, or a module whose validation is Revoked. Name the module, its CMVP certificate number, the standard, and how approved mode is enabled. Attach `go version -m` output for Go services and `fips-mode-setup --check` output for hosts. For a 140-2 module on an existing system, add a POA&M line to replace it.

### The Assessor Rejects an Inherited Cloud Control

The service is outside the provider's certified boundary (or the DoD PA at your IL), or a customer responsibility from the Secure Configuration Guide was never implemented. Compare every service you use against the package's service list, then go through the customer responsibilities one line at a time. Either move to covered services or implement the control yourself.

### The CMMC Assessment Scope Covers the Whole Company

CUI was never mapped, so it landed in shared email, storage or a shared cluster, and everything touching those became a CUI Asset. Trace where CUI enters, rests and leaves. Build an enclave for CUI work, treat shared identity and logging as Security Protection Assets, document Contractor Risk Managed Assets with the policy that keeps CUI off them, and separate the rest.

### The Package Sits With the AO for Months

Ask the reviewing office which information or decision is outstanding. Where the answer involves scope, check the boundary and interconnection documentation. Test it: can you draw the boundary on one page and list every connection that crosses it? If you cannot, the AO cannot either. Draw it early, keep it small, put new applications inside an existing boundary where possible, and attach an agreement to every interconnection.

### Open Findings Grow After the ATO Is Signed

Monitoring stopped after authorization: scans lapsed, a new STIG release came out, or POA&M dates passed without updates. Check when your last scan ran and which content release it used. The `end-time` and `version` attributes on the `TestResult` element of the results file show both:

```console
$ grep -o 'TestResult [^>]*' stig-results.xml
```

Schedule scans and STIG re-checks, rescan against each new STIG release, and review the POA&M monthly, as described in [The ATO Decision and Continuous ATO](#the-ato-decision-and-continuous-ato).

### The cATO Request Is Rejected

The program showed a software factory but not active cyber defense or continuous monitoring. List the evidence you hold for each of the three competencies; the competency with no evidence is the cause. Show all three with evidence, including who watches the boundary and how fast they can respond.

## Versions This Manual Covers

Compliance evidence is tied to specific releases, so an assessor compares your evidence against the exact standard and content versions you name. This manual was written against these:

| Standard or Tool | Version |
| --- | --- |
| RMF | NIST SP 800-37 Revision 2 (December 2018) |
| Security controls | NIST SP 800-53 Revision 5, release 5.2.0 (finalized 2025-08-27); SP 800-53B baselines unchanged by that release |
| Cryptographic modules | FIPS 140-3; the remaining FIPS 140-2 validations left Active status for the Historical list on 2026-09-21 |
| OSCAL | OSCAL 1.2.3 (2026-08-07) with NIST oscal-content 1.6.0 (2026-10-22) |
| STIGs | DISA Kubernetes STIG V2R6 (benchmark date 01 Apr 2026), RKE2 STIG V2R7 (01 Jul 2026), RHEL 9 STIG V2R10 |
| CCI list | DISA CCI list dated 2025-01-23 |
| CMMC | CMMC Program rule, 32 CFR Part 170 (effective 2024-12-16); DFARS CMMC acquisition rule (effective 2025-11-10) |
| Contractor requirements | NIST SP 800-171 Revision 2 (the revision CMMC assesses) and Revision 3 (May 2024); NIST SP 800-172 (February 2021) |
| FedRAMP | FedRAMP Consolidated Rules for 2026 |
| Scanner | OpenSCAP 1.3.16 as shipped in RHEL 9.9 (upstream is 1.4.6, released 2026-10-22) |
| SCAP content | ComplianceAsCode content 0.1.83 (2026-11-27) |
| OSCAL tooling | oscal-cli 3.2.0 (2026-05-15) |
| Go | Go 1.27.5 |

## Quick Reference

| Item | Value or Command |
| --- | --- |
| RMF steps (SP 800-37 Rev 2) | Prepare, Categorize, Select, Implement, Assess, Authorize, Monitor |
| SP 800-53 current release | Revision 5, release 5.2.0 (2025-08-27), 20 families |
| Baseline sizes | LOW 149, MODERATE 287, HIGH 370, PRIVACY 96 |
| STIG severities | CAT I high, CAT II medium, CAT III low |
| STIG to control chain | Rule cites a CCI, the CCI maps to an 800-53 control, the finding rolls up in eMASS |
| Checklist statuses | Not a Finding, Open, Not Applicable (condition does not exist), Not Reviewed |
| POA&M line | Weakness, source scan, control through its CCI, severity, planned fix, milestone date |
| Checklist formats | `.ckl` (XML, STIG Viewer 2), `.cklb` (JSON, STIG Viewer 3) |
| Kubernetes STIG | V2R6, 01 Apr 2026, 92 rules (18 CAT I, 74 CAT II) |
| RKE2 STIG | V2R7, 01 Jul 2026, 21 rules (4 CAT I, 17 CAT II) |
| FIPS 140-2 | Remaining validations Historical since 2026-09-21; existing systems only; Revoked validations never count |
| FIPS 140-3 | Current; check each certificate's sunset date (five years for a full validation, two for an interim one until its follow-up) |
| Go Cryptographic Module | v1.26.0 (CMVP #5581), v1.0.0 (CMVP #5247) |
| Go FIPS build and proof | `GOFIPS140=v1.26.0 go build`, then `go version -m <binary>` |
| Go FIPS test mode | `GODEBUG=fips140=only` errors or panics on non-approved algorithms |
| RHEL FIPS check | `fips-mode-setup --check`, `cat /proc/sys/crypto/fips_enabled`, `update-crypto-policies --show` |
| RKE2 paths | Configuration in `/etc/rancher/rke2/config.yaml`; static pod manifests in `/var/lib/rancher/rke2/agent/pod-manifests` |
| List SCAP profiles | `oscap info --profiles <data-stream>` |
| Scan a host | `sudo oscap xccdf eval --profile <id> --results r.xml --report r.html <data-stream>` |
| Scan an image | `sudo oscap-podman <image-id> xccdf eval --profile <id> <data-stream>` |
| oscap exit codes | `0` no `fail`, `unknown` or `error` result (not proof every rule passed), `2` at least one of those, `1` execution error |
| Count scan results | `oscap xccdf eval ... \| grep '^Result' \| sort \| uniq -c` |
| ConMon jobs | Scheduled scans and STIG re-checks, monthly POA&M review, impact analysis before each change |
| Validate OSCAL | `oscal-cli validate <file>` |
| cATO competencies | Continuous monitoring, active cyber defense, secure software supply chain |
| OSCAL current release | 1.2.3 (2026-08-07); Control Mapping added in 1.2.0 |
| OSCAL content pins | `oscal-content` v1.6.0 (OSCAL 1.2.3); v1.4.0 (OSCAL 1.1.3) for Lula 1 |
| Lula gate | `lula validate` records evidence and exits 0; `lula evaluate` exits 1 on regression |
| FedRAMP certification profile | Type (20x or Rev5), Path (Program or Agency), Class (A to D) |
| FedRAMP key dates | CR26 in effect 2026-07-04; mandatory for new Rev5 applications 2027-01-01; no new Rev5 applications after 2027-06-11; grace periods end 2028-02-01 |
| DoD Impact Levels | IL2 non-controlled (FedRAMP Moderate), IL4 CUI (Moderate plus FedRAMP+), IL5 higher-sensitivity CUI and unclassified national security systems (High plus FedRAMP+), IL6 SECRET |
| NIST SP 800-171 | Rev 2, 110 requirements, required by CMMC and DFARS 252.204-7012; Rev 3, 97 requirements, current at NIST |
| CMMC levels | L1 FCI, 15 requirements, annual self; L2 CUI, 110, self or C3PAO every three years; L3, 24 from SP 800-172, DIBCAC every three years |
| CMMC status on 2026-12-12 | Phase 2 suspended since 2026-07-13; self-assessments, SPRS and DFARS 252.204-7012 still apply |
| SPRS Level 2 score | Starts at 110, minus 5, 3 or 1 per unmet requirement; Conditional needs 88 or more; POA&M closed within 180 days |

## Sources

- [NIST SP 800-37 Revision 2](https://csrc.nist.gov/pubs/sp/800/37/r2/final): the seven-step RMF, the Prepare step, authorization decisions with terms, conditions and termination dates.
- [NIST SP 800-53 Revision 5](https://csrc.nist.gov/pubs/sp/800/53/r5/upd1/final) and the [release 5.2.0 announcement](https://csrc.nist.gov/news/2025/nist-releases-revision-to-sp-800-53-controls): the control catalog, the 5.2.0 changes and the statement that 800-53B baselines did not change.
- [NIST SP 800-53B](https://csrc.nist.gov/pubs/sp/800/53/b/upd1/final): the LOW, MODERATE, HIGH and PRIVACY baselines.
- [FIPS 199](https://csrc.nist.gov/pubs/fips/199/final) and [FIPS 200](https://csrc.nist.gov/pubs/fips/200/final): security categorization and the high-water mark.
- [NIST SP 800-137](https://csrc.nist.gov/pubs/sp/800/137/final): information security continuous monitoring.
- [CMVP](https://csrc.nist.gov/projects/cryptographic-module-validation-program) and the [FIPS 140-3 transition](https://csrc.nist.gov/projects/fips-140-3-transition-effort): validated modules and the 2026-09-21 move of FIPS 140-2 certificates to the Historical list.
- [FIPS 140-3 compliance in Go](https://go.dev/doc/security/fips140): Go Cryptographic Module versions, CMVP certificates #5581 and #5247, `GOFIPS140` and `GODEBUG=fips140`.
- Red Hat Enterprise Linux 9 [FIPS mode](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/9/html/security_hardening/switching-rhel-to-fips-mode_security-hardening) and [system-wide cryptographic policies](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/9/html/security_hardening/using-the-system-wide-cryptographic-policies_security-hardening): `fips-mode-setup`, enabling FIPS at install, and `update-crypto-policies --show`.
- [DoD CIO cATO memo](https://dodcio.defense.gov/Portals/0/Documents/Library/20220204-cATO-memo-Signed-Cleared.pdf): the three cATO competencies.
- [DoD CIO CSRMC announcement](https://dodcio.defense.gov/In-the-News/Article/4367432/department-of-war-announces-new-cybersecurity-risk-management-construct/): the five-phase construct announced on 2025-09-24.
- [DISA STIG library](https://www.cyber.mil/stigs/downloads/): public STIGs, SRGs, SCAP benchmarks and the CCI list used in this manual.
- [RKE2 CIS hardening guide](https://docs.rke2.io/security/hardening_guide), [secrets encryption](https://docs.rke2.io/security/secrets_encryption) and [FIPS support](https://docs.rke2.io/security/fips_support): the `cis` profile, the `aescbc` requirement and FIPS enablement.
- [OpenSCAP](https://www.open-scap.org/) and [ComplianceAsCode content releases](https://github.com/ComplianceAsCode/content/releases): the scanner and the SCAP Security Guide data streams.
- [FedRAMP Notice NTC-0009](https://www.fedramp.gov/notices/0009/): the 2026 move to machine-readable authorization data.
- [FedRAMP Consolidated Rules for 2026](https://www.fedramp.gov/2026/), its [classes](https://www.fedramp.gov/2026/agencies/use/classes/), [paths](https://www.fedramp.gov/2026/providers/start/path/), [deadlines](https://www.fedramp.gov/2026/providers/updating/deadlines/) and [Rev5 control references](https://www.fedramp.gov/2026/providers/rev5/): certification terms, classes and dates.
- [FedRAMP 20x](https://www.fedramp.gov/20x/) and [OMB M-24-15](https://www.fedramp.gov/2026/authority/m-24-15/): 20x pipelines and Class D plans; the 2024 policy and OSCAL direction.
- [DoD Cloud Computing SRG library](https://public.cyber.mil/dccs/dccs-documents/): Impact Levels and FedRAMP+ controls.
- [DoD CIO FedRAMP Moderate equivalency memo](https://dodcio.defense.gov/Portals/0/Documents/Library/FEDRAMP-EquivalencyCloudServiceProviders.pdf): the equivalency standard.
- [32 CFR Part 170 final rule](https://www.federalregister.gov/documents/2024/10/15/2024-22905/cybersecurity-maturity-model-certification-cmmc-program) and [current text](https://www.ecfr.gov/current/title-32/subtitle-A/chapter-I/subchapter-G/part-170): CMMC levels, phases, scoring, POA&M limits and scoping.
- [DFARS CMMC acquisition rule](https://www.federalregister.gov/documents/2025/09/10/2025-17359/defense-federal-acquisition-regulation-supplement-assessing-contractor-implementation-of): the CMMC clauses, effective 2025-11-10.
- [Class Deviation 2026-O0025, Revision 3](https://www.acq.osd.mil/dpap/dars/classdev/DFARS_RFO/Part-240/2026-O0025_Rev3_TAB_A_Deviation_Memo.pdf): the Phase 2 suspension in contracts and the Rev 2 baseline.
- [CMMC Phase 2 suspension release](https://www.war.gov/News/Releases/Release/Article/4542329/forging-the-arsenal-of-freedom-department-of-war-suspends-cmmc-phase-ii-require/): the 2026-07-13 suspension and Reform Task Force.
- [NIST SP 800-171 Rev 3](https://csrc.nist.gov/pubs/sp/800/171/r3/final) and [Rev 2](https://csrc.nist.gov/pubs/sp/800/171/r2/upd1/final): the CUI requirements, their derivation and the Rev 2 withdrawal.
- [NIST SP 800-172](https://csrc.nist.gov/pubs/sp/800/172/final) and [Rev 3](https://csrc.nist.gov/pubs/sp/800/172/r3/final): the Level 3 source edition and its May 2026 successor.
- [CUI Registry](https://www.archives.gov/cui): CUI categories and the 32 CFR Part 2002 definition.
- [NIST OSCAL](https://pages.nist.gov/OSCAL/) and [OSCAL releases](https://github.com/usnistgov/OSCAL/releases): the models, schemas, and the 1.2.0 and 1.2.3 releases.
- [usnistgov/oscal-content](https://github.com/usnistgov/oscal-content): the SP 800-53 catalog and baseline profiles in OSCAL, and the v1.4.0 and v1.6.0 tags.
- [metaschema-framework/oscal-cli](https://github.com/metaschema-framework/oscal-cli): the OSCAL Java command-line tool, its container image and Maven Central zip.
- [defenseunicorns/lula](https://github.com/defenseunicorns/lula) and [defenseunicorns-labs/lula1](https://github.com/defenseunicorns-labs/lula1): the current Lula and the maintenance-mode Lula 1.
