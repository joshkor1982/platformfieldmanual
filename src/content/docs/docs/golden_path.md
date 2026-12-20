---
title: "Golden Path to Production Field Manual"
description: "Build one reusable path that takes every change from a commit to production the same safe way: build once, test, scan, sign, deploy by GitOps, promote the same digest, verify, and roll back."
sidebar:
  label: "Golden Path to Production"
  order: 78
---

Download the [Golden Path to Production PDF](/field-manuals/golden_path.pdf) for offline use, the [EPUB](/field-manuals/epub/golden_path.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#golden-path-to-production-field-manual).

## About This Manual

This manual describes the whole route a change takes from a developer's commit to a running production service, built as one template that a platform team offers to every application team. It covers the ten stages of that route, what each stage proves and what makes it fail, the template itself (a reusable GitHub Actions workflow), promotion between environments, verification and rollback, delivery to disconnected sites, and how to measure the result. It does not teach pipeline mechanics such as triggers, runners, caching and debugging a run; [the CI/CD Pipelines manual](/docs/pipelines/) owns those. Each tool on the path has its own manual, linked where the tool first appears. Read [the Platform Engineering manual](/docs/platform_engineering/) for why a platform offers golden paths, and [the Git manual](/docs/git/) if pull requests and tags are new to you. To build a working path now, go to [Deploy the Golden Path](#deploy-the-golden-path). If an existing path is failing, go to [Failure Modes and Fixes](#failure-modes-and-fixes).

The examples were checked against official documentation on 2026-12-12. They pin `actions/checkout` v7.0.1, `actions/download-artifact` v8.0.2, `actions/attest` v4.2.2, `actions/create-github-app-token` v3.4.0, `docker/login-action` v4.8.0, `sigstore/cosign-installer` v4.1.4 with **cosign v3.1.6**, `aquasecurity/trivy-action` v0.36.0 with **Trivy v0.77.0**, and `anchore/sbom-action` v0.24.4 with **Syft v1.57.2**. Local checks use **actionlint 1.7.12**, **kubeconform v0.8.0**, the `registry:3.1.4` image and Go 1.27.5. The GitOps examples match **Argo CD 3.6.6**, **Flux 2.10.2**, **Kargo v1.12.8** and **Zarf v1.1.0**. The tool manuals go deeper: [cosign](/docs/cosign/), [Trivy](/docs/trivy/), [Argo CD](/docs/argocd/), [Flux](/docs/flux/), [Zarf](/docs/zarf/), [Harbor](/docs/harbor/) for a private registry, and [Kubernetes](/docs/kubernetes/) for the commands in the verification stage. In the examples, `example-org` is a GitHub organization, `hello` is the application, and `localhost:5000` is a registry on your workstation. The `$` is the shell prompt; do not type it.

## Golden Path Definition and Example Flow

A golden path is the supported, ready-made route for one common job. Here the job is "get a change into production." The platform team builds the route once, and every application team uses it by adding a short file to their repository. Teams that use it get building, testing, scanning, signing, deployment and rollback without building any of it themselves.

Without a golden path, each team writes its own pipeline. Fifty teams produce fifty pipelines. Some scan images and some do not. Some deploy with a cluster administrator credential stored in CI (continuous integration, the service that runs the pipeline). When a security rule changes, someone must edit fifty pipelines. With one path, the platform team changes the template once, and every team receives the change when it moves to the new template version. [Golden Paths, Not Mandates](/docs/platform_engineering/#golden-paths-not-mandates) in the Platform Engineering manual explains why teams should choose the path because it is the easiest route, not because a policy forces them.

A concrete example: a developer changes one line in the `hello` service and opens a pull request. The path builds an image, runs the tests and scans the image. A reviewer approves, and the change merges. The path pushes the image, signs it and writes its digest into the dev environment's manifest in Git. Argo CD sees the new commit and deploys it to the dev cluster. The next day a release lead approves a promotion. The path copies the same digest into the staging manifest, then into production, and a smoke test proves the service answers. Nobody rebuilt the image and nobody ran `kubectl` against production.

### Terms Used in This Manual

| Term | Meaning |
| --- | --- |
| Commit SHA | The 40-character hash that names one Git commit, such as `a3aa05ae...`. |
| Image tag | A name for an image that the owner can move to different content, such as `hello:1.4.2`. |
| Digest | The SHA-256 hash of an image manifest, such as `sha256:017b...`. It identifies exact bytes and cannot point at anything else. |
| SBOM | Software bill of materials: a list of every package inside the image. |
| Provenance | A signed record of which repository, commit and workflow built an artifact. |
| Attestation | A signed statement about a digest, such as its provenance or its SBOM, stored next to the image. |
| GitOps | Deploying by changing files in Git; a controller in the cluster pulls Git and applies it. |
| Environment repository | The Git repository that holds the manifests for dev, staging and production. |
| Promotion | Moving a digest that passed one environment into the next environment. |
| Reusable workflow | A GitHub Actions workflow that other workflows call with `workflow_call`. The golden path template is one. |
| Caller workflow | The short workflow in an application repository that calls the template. |

### The Ten Stages

Each stage proves one thing and leaves evidence that later stages and auditors can check. A stage that cannot prove its point stops the change.

| Stage | What It Proves | What Fails It |
| --- | --- | --- |
| 1. Commit and pull request | A reviewed, signed change from a known person | Missing review, failing required check, unsigned commit |
| 2. Build once | One image, identified by digest, built from one commit | Build error |
| 3. Test | The code and the built image behave as expected | A failing unit, integration or contract test |
| 4. Scan and SBOM | No known fixable vulnerability above the threshold; the contents are recorded | A finding above the threshold without an approved exception |
| 5. Sign and attest | This workflow built this digest | Signing or attestation fails |
| 6. Publish by digest | Every later stage uses the exact bytes that passed | A reference by tag instead of digest |
| 7. Deploy to dev | The image runs in a real cluster, deployed from Git | Sync or health failure |
| 8. Promote | The same digest moves forward with an approval record | Missing approval, signature check fails |
| 9. Verify in production | Users get a healthy service | Rollout, health check, smoke test or SLO (service level objective) signal fails |
| 10. Roll back | You can return to the last good state from Git | Not a stage that fails; it is the exit when stage 9 fails |

Three rules hold across all ten stages:

- **Build once, promote the digest.** The image that reaches production is the image that passed the tests, identified by its digest. No stage rebuilds it.
- **The pipeline never holds cluster credentials.** CI writes to Git. A GitOps controller inside each cluster pulls from Git and applies the change.
- **Git is the record.** Every deploy, promotion and rollback is a commit, so `git log` answers "what ran where, and who approved it."

The figure shows the three rules at work for the `hello` service: CI writes only to the registry and to Git, and each cluster pulls its own overlay.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/golden_path-light.svg" alt="The golden path in three lanes. In GitHub, the golden-path.yml template builds the image once, 1: pushes it to ghcr.io and signs it, and 2: commits its digest into the envs/dev overlay of the hello-deploy environment repository. 3: Argo CD in the dev cluster pulls envs/dev and deploys it. The promote.yml workflow, which waits for approval before prod, 4: copies the same digest into envs/staging and 5: into envs/prod, where Argo CD in the staging and production clusters pulls it. Each cluster pulls the image itself from ghcr.io by digest. CI only writes to the registry and to Git, so it never holds cluster credentials, and every deploy and promotion is a Git commit." width="760" height="397" loading="lazy" />
  <img class="fig-d" src="/diagrams/golden_path-dark.svg" alt="" aria-hidden="true" width="760" height="397" loading="lazy" />
  <figcaption>The red arrows are the only writes CI makes, and none of them reaches a cluster. The same digest moves from envs/dev to envs/prod without a rebuild, and every cluster arrow points up because the cluster pulls.</figcaption>
</figure>

## Deploy the Golden Path

This section builds a complete, minimal golden path in scratch repositories on your workstation, then shows what to change to run it on GitHub. A golden path is not one installable service, so the usual Helm, manifest and Compose subsections become one walk-through. The environment repository uses plain Kubernetes manifests with Kustomize, a tool built into `kubectl` that applies small per-environment changes to shared base files. A team that deploys with Helm keeps the same path and lets the pipeline change an image digest in a values file instead ([the Helm manual](/docs/helm/)). Docker Compose does not apply, because the path ends in a GitOps controller on Kubernetes.

You need Docker, `git`, `kustomize` and actionlint, a linter for GitHub Actions workflows (`brew install actionlint kustomize`). Install cosign v3.1.6 as shown in [the Cosign manual](/docs/cosign/#install-cosign). Trivy, Syft and kubeconform run in containers. The steps download images and validation schemas, but nothing in this section pushes to GitHub or a public registry, or touches a cluster.

### Lay Out the Three Repositories

A golden path lives in three repositories, each with a different owner:

| Repository | Owner | Holds |
| --- | --- | --- |
| `example-org/platform-workflows` | Platform team | The reusable workflow `golden-path.yml`, versioned by tag |
| `example-org/hello` | Application team | Source, tests, `Dockerfile`, and a caller workflow of about 30 lines |
| `example-org/hello-deploy` | Application team, with production owned by release leads | Manifests for dev, staging and prod, plus a promotion workflow |

Keeping the environment repository separate from the source repository means a deploy commit never triggers a new build, and you can give a different group the right to change production.

Create the three directories in a scratch location:

```console
$ mkdir -p golden-path-lab/{hello,platform-workflows,hello-deploy}
```

Move into it. Every file path in this section is relative to `golden-path-lab`:

```console
$ cd golden-path-lab
```

### Write the Application and Its Dockerfile

The application is a small Go web service with one test. The path does not depend on Go: it needs a `Dockerfile` with a `test` stage and a final image.

Save this as `hello/go.mod`:

```text
module example.test/hello

go 1.27
```

Save the service as `hello/main.go`:

```go
package main

import (
	"fmt"
	"log"
	"net/http"
)

// version is replaced at build time with -ldflags "-X main.version=<commit>".
var version = "dev"

func newHandler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) {
		fmt.Fprintln(w, "ok")
	})
	mux.HandleFunc("GET /", func(w http.ResponseWriter, _ *http.Request) {
		fmt.Fprintf(w, "hello from %s\n", version)
	})
	return mux
}

func main() {
	log.Printf("hello %s listening on :8080", version)
	log.Fatal(http.ListenAndServe(":8080", newHandler()))
}
```

Save the test as `hello/main_test.go`:

```go
package main

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestRoutes(t *testing.T) {
	tests := []struct {
		path string
		want int
	}{
		{"/healthz", http.StatusOK},
		{"/", http.StatusOK},
	}
	for _, tc := range tests {
		rec := httptest.NewRecorder()
		newHandler().ServeHTTP(rec, httptest.NewRequest(http.MethodGet, tc.path, nil))
		if rec.Code != tc.want {
			t.Errorf("GET %s: got %d, want %d", tc.path, rec.Code, tc.want)
		}
	}
}
```

Save this as `hello/Dockerfile`. Both base images are pinned by digest, so the same commit always starts from the same bytes:

```dockerfile
# syntax=docker/dockerfile:1
FROM golang:1.27.5-alpine3.25@sha256:116c17d8c68fa18fe4d06e6701246279c4640780f2b45d91282fa33b3bc8e3b1 AS base
WORKDIR /src
COPY go.mod ./
COPY *.go ./

FROM base AS test
RUN go vet ./... && go test ./...

FROM base AS build
ARG VERSION=dev
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w -X main.version=${VERSION}" -o /out/hello .

FROM gcr.io/distroless/static-debian13:nonroot@sha256:8ce6dd87e9823c5b48dcfb2c8604714ccb351ce59607327bcc4957448da279b5
COPY --from=build /out/hello /hello
USER 65532:65532
EXPOSE 8080
ENTRYPOINT ["/hello"]
```

The final stage does not depend on the `test` stage, so BuildKit (Docker's build engine) skips the tests when it builds the final image. The template therefore builds `--target test` as its own step. Choosing and hardening the base image is covered in [the Container Security manual](/docs/container_security/).

Save the exception file as `hello/.trivyignore`. It starts empty except for the format; Trivy reads it from the working directory:

```text
# Each accepted finding names a reason, an owner and an expiry date.
# Trivy reports the finding again from the expiry date.
# CVE-2026-00000 exp:2027-01-31  no fixed version yet; owner: team-hello; ticket: SEC-123
```

Save the ownership rules as `hello/.github/CODEOWNERS`, so the security team reviews every new exception and the platform team reviews workflow changes:

```text
*                   @example-org/hello-developers
/.github/           @example-org/platform
/.trivyignore       @example-org/security
/Dockerfile         @example-org/platform
```

### Write the Reusable Workflow

The template is one file in the platform repository. It declares the `workflow_call` trigger, a few inputs, one optional secret and one output. It runs three jobs: `build` (stages 2 to 4 and the push), `sign` (stage 5) and `deploy-dev` (stage 7). Every third-party action is pinned to a full commit SHA with the version in a comment, as [Actions: Use and Pin Common Actions](/docs/pipelines/#actions-use-and-pin-common-actions) recommends.

Save this as `platform-workflows/.github/workflows/golden-path.yml`:

```yaml
name: golden-path

on:
  workflow_call:
    inputs:
      image:
        description: Image repository on ghcr.io, without a tag, for example ghcr.io/example-org/hello
        type: string
        required: true
      publish:
        description: Push, sign and deploy to dev. False for pull requests.
        type: boolean
        default: false
      severity:
        description: Severities that fail the scan
        type: string
        default: HIGH,CRITICAL
      env-repo:
        description: Environment repository name in the same organization
        type: string
        default: ""
      env-path:
        description: Directory of the dev overlay in the environment repository
        type: string
        default: envs/dev
      app-client-id:
        description: Client ID of the GitHub App that may write to the environment repository
        type: string
        default: ""
    secrets:
      app-private-key:
        description: Private key of that GitHub App
        required: false
    outputs:
      digest:
        description: Digest of the image this run built and pushed
        value: ${{ jobs.build.outputs.digest }}

env:
  IMAGE: ${{ inputs.image }}
  IMAGE_REF: ${{ inputs.image }}:${{ github.sha }}

jobs:
  build:
    runs-on: ubuntu-24.04
    timeout-minutes: 20
    outputs:
      digest: ${{ steps.push.outputs.digest }}
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false

      - name: Unit tests
        run: docker build --target test .

      - name: Build the image once
        run: >-
          docker build
          --build-arg VERSION="$GITHUB_SHA"
          --label org.opencontainers.image.revision="$GITHUB_SHA"
          --label org.opencontainers.image.source="$GITHUB_SERVER_URL/$GITHUB_REPOSITORY"
          --tag "$IMAGE_REF" .

      - name: Integration test against the built image
        run: |
          docker run --detach --name app --publish 8080:8080 "$IMAGE_REF"
          curl --fail --silent --show-error --retry 10 --retry-connrefused --retry-delay 1 http://localhost:8080/healthz
          docker rm --force app

      - name: Scan and gate
        uses: aquasecurity/trivy-action@ed142fd0673e97e23eac54620cfb913e5ce36c25 # v0.36.0
        with:
          version: v0.77.0
          image-ref: ${{ env.IMAGE_REF }}
          severity: ${{ inputs.severity }}
          ignore-unfixed: "true"
          exit-code: "1"

      - name: Generate the SBOM
        uses: anchore/sbom-action@dfcb83b97731532d72be422cbc51ee64adb6fd56 # v0.24.4
        with:
          syft-version: v1.57.2
          image: ${{ env.IMAGE_REF }}
          format: spdx-json
          output-file: sbom.spdx.json
          artifact-name: sbom.spdx.json

      - name: Log in to the registry
        if: inputs.publish
        uses: docker/login-action@8aa5831fb8d48d8f76594c7ddde61ae58019f550 # v4.8.0
        with:
          registry: ghcr.io
          username: ${{ github.actor }}
          password: ${{ secrets.GITHUB_TOKEN }}

      - name: Push and record the digest
        id: push
        if: inputs.publish
        run: |
          docker push "$IMAGE_REF"
          ref="$(docker inspect --format '{{index .RepoDigests 0}}' "$IMAGE_REF")"
          echo "digest=${ref#*@}" >> "$GITHUB_OUTPUT"

  sign:
    needs: build
    if: inputs.publish
    runs-on: ubuntu-24.04
    timeout-minutes: 10
    env:
      DIGEST: ${{ needs.build.outputs.digest }}
    steps:
      - uses: actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333 # v8.0.2
        with:
          name: sbom.spdx.json

      - uses: sigstore/cosign-installer@881c63bd87e38389154debd8331404ce7ca8a3ab # v4.1.4
        with:
          cosign-release: v3.1.6

      - uses: docker/login-action@8aa5831fb8d48d8f76594c7ddde61ae58019f550 # v4.8.0
        with:
          registry: ghcr.io
          username: ${{ github.actor }}
          password: ${{ secrets.GITHUB_TOKEN }}

      - name: Sign the digest with the workflow identity
        run: cosign sign --yes "$IMAGE@$DIGEST"

      - name: Attach the SBOM as a signed attestation
        run: cosign attest --yes --type spdxjson --predicate sbom.spdx.json "$IMAGE@$DIGEST"

      - name: Attest build provenance
        uses: actions/attest@1e69f48acb82d1966a394da916b4c1698aa569d6 # v4.2.2
        with:
          subject-name: ${{ inputs.image }}
          subject-digest: ${{ needs.build.outputs.digest }}
          push-to-registry: true

  deploy-dev:
    needs: [build, sign]
    if: inputs.publish && inputs.env-repo != ''
    runs-on: ubuntu-24.04
    timeout-minutes: 10
    permissions:
      contents: read
    concurrency:
      group: deploy-${{ inputs.env-repo }}-${{ inputs.env-path }}
      cancel-in-progress: false
    steps:
      - name: Get a short-lived token for the environment repository
        id: app-token
        uses: actions/create-github-app-token@f418cff399f7aef4c2f0ad47e25ca7a6abbdd6fc # v3.4.0
        with:
          client-id: ${{ inputs.app-client-id }}
          private-key: ${{ secrets.app-private-key }}
          owner: ${{ github.repository_owner }}
          repositories: ${{ inputs.env-repo }}
          permission-contents: write

      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          repository: ${{ github.repository_owner }}/${{ inputs.env-repo }}
          token: ${{ steps.app-token.outputs.token }}
          persist-credentials: false

      - name: Point dev at the new digest
        env:
          GH_TOKEN: ${{ steps.app-token.outputs.token }}
          DIGEST: ${{ needs.build.outputs.digest }}
          ENV_REPO: ${{ github.repository_owner }}/${{ inputs.env-repo }}
          FILE: ${{ inputs.env-path }}/kustomization.yaml
        run: |
          old_blob="$(git rev-parse "HEAD:$FILE")"
          (cd "$(dirname "$FILE")" && kustomize edit set image "app=$IMAGE@$DIGEST")
          if git diff --quiet; then echo "dev already runs $DIGEST"; exit 0; fi
          gh api --method PUT "repos/$ENV_REPO/contents/$FILE" \
            -f message="dev: deploy $IMAGE@$DIGEST from $GITHUB_REPOSITORY@$GITHUB_SHA" \
            -f content="$(base64 -w0 "$FILE")" \
            -f sha="$old_blob" \
            -f branch=main
```

Four design choices in this file matter more than the rest:

- **No job asks for more permissions than the caller grants.** A called workflow can keep or lower the `GITHUB_TOKEN` permissions its caller grants, never raise them. The `build` and `sign` jobs inherit the caller's grant, and `deploy-dev` lowers it to `contents: read`, because it writes with a separate token.
- **The image is built once and pushed after it passes.** Unit tests, the integration test, the scan and the SBOM all run against the one local image. Only then does the job push it, and the digest the registry reports becomes the job's output.
- **Pull requests stop before the push.** With `publish: false`, the run builds, tests and scans, then ends. Code from a pull request never reaches the registry.
- **The deploy is a Git commit, not a cluster call.** `deploy-dev` gets a token from a GitHub App that can write to one repository for one hour. It updates the dev overlay through the GitHub contents API rather than `git push`. GitHub signs commits that an app creates through the API, so the environment repository can require signed commits. A direct commit to `main` does not satisfy a required pull request, so [Stage 1](#stage-1-commit-and-pull-request) explains how the environment repository's rules account for it.

### Write the Caller Workflow

Each application adds one short file. It runs the template in two ways: a `check` job on pull requests with read-only permissions, and a `release` job on pushes to `main` with the permissions that pushing, signing and attesting need. Permissions belong to the calling job, so splitting the jobs keeps pull request runs read-only.

Save this as `hello/.github/workflows/ci.yml`:

```yaml
name: ci

on:
  pull_request:
    branches: [main]
  push:
    branches: [main]

jobs:
  check:
    if: github.event_name == 'pull_request'
    permissions:
      contents: read
    uses: example-org/platform-workflows/.github/workflows/golden-path.yml@v1.2.0
    with:
      image: ghcr.io/example-org/hello
      publish: false

  release:
    if: github.event_name == 'push'
    permissions:
      contents: read
      packages: write
      id-token: write
      attestations: write
      artifact-metadata: write
    uses: example-org/platform-workflows/.github/workflows/golden-path.yml@v1.2.0
    with:
      image: ghcr.io/example-org/hello
      publish: true
      env-repo: hello-deploy
      app-client-id: ${{ vars.DEPLOY_APP_CLIENT_ID }}
    secrets:
      app-private-key: ${{ secrets.DEPLOY_APP_PRIVATE_KEY }}
```

`id-token: write` lets the signing job request the OIDC token (OpenID Connect, a signed statement of which workflow is running) that cosign and `actions/attest` exchange for a short-lived signing certificate. `attestations: write` stores the provenance, and `artifact-metadata: write` lets `actions/attest` record where the attestation was pushed.

### Write the Environment Repository

The environment repository holds one shared base and one overlay per environment. Each overlay pins its own digest, so dev, staging and prod can run different digests while sharing every other line.

Save the Deployment as `hello-deploy/base/deployment.yaml`. The image name `app` is a placeholder that each overlay replaces:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: hello
  labels:
    app.kubernetes.io/name: hello
spec:
  replicas: 1
  selector:
    matchLabels:
      app.kubernetes.io/name: hello
  template:
    metadata:
      labels:
        app.kubernetes.io/name: hello
    spec:
      securityContext:
        runAsNonRoot: true
        seccompProfile:
          type: RuntimeDefault
      containers:
        - name: hello
          image: app
          ports:
            - name: http
              containerPort: 8080
          readinessProbe:
            httpGet:
              path: /healthz
              port: http
          livenessProbe:
            httpGet:
              path: /healthz
              port: http
          resources:
            requests:
              cpu: 50m
              memory: 32Mi
            limits:
              memory: 64Mi
          securityContext:
            allowPrivilegeEscalation: false
            readOnlyRootFilesystem: true
            capabilities:
              drop: ["ALL"]
```

Save the Service as `hello-deploy/base/service.yaml`:

```yaml
apiVersion: v1
kind: Service
metadata:
  name: hello
spec:
  selector:
    app.kubernetes.io/name: hello
  ports:
    - name: http
      port: 80
      targetPort: http
```

Save a smoke test as `hello-deploy/base/smoke-test.yaml`. The annotation makes Argo CD run this Job after every sync. If the Job fails, Argo CD marks the sync as failed, which is the signal stage 9 needs:

```yaml
apiVersion: batch/v1
kind: Job
metadata:
  name: hello-smoke-test
  annotations:
    argocd.argoproj.io/hook: PostSync
    argocd.argoproj.io/hook-delete-policy: BeforeHookCreation
spec:
  backoffLimit: 2
  template:
    spec:
      restartPolicy: Never
      securityContext:
        runAsNonRoot: true
        runAsUser: 100
        seccompProfile:
          type: RuntimeDefault
      containers:
        - name: smoke
          image: curlimages/curl:8.24.0
          args: ["--fail", "--silent", "--show-error", "--retry", "5", "--retry-connrefused", "http://hello/healthz"]
          resources:
            requests:
              cpu: 10m
              memory: 16Mi
          securityContext:
            allowPrivilegeEscalation: false
            capabilities:
              drop: ["ALL"]
```

Save the base list as `hello-deploy/base/kustomization.yaml`:

```yaml
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
resources:
  - deployment.yaml
  - service.yaml
  - smoke-test.yaml
```

Save the production overlay as `hello-deploy/envs/prod/kustomization.yaml`. Create `envs/dev` and `envs/staging` the same way, with their own namespace and one replica. The all-zero digest is a placeholder until the first deploy:

```yaml
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
namespace: hello-prod
resources:
  - ../../base
replicas:
  - name: hello
    count: 3
images:
  - name: app
    newName: ghcr.io/example-org/hello
    digest: sha256:0000000000000000000000000000000000000000000000000000000000000000
```

Save one Argo CD Application per environment, here `hello-deploy/argocd/hello-prod.yaml`. It tells Argo CD to keep namespace `hello-prod` equal to `envs/prod` on `main`. [The Argo CD manual](/docs/argocd/#define-an-application-in-git) explains each field, and [the Flux manual](/docs/flux/#apply-a-path-with-a-kustomization) shows the Flux equivalent:

```yaml
apiVersion: argoproj.io/v1alpha1
kind: Application
metadata:
  name: hello-prod
  namespace: argocd
spec:
  project: default
  source:
    repoURL: https://github.com/example-org/hello-deploy.git
    targetRevision: main
    path: envs/prod
  destination:
    server: https://kubernetes.default.svc
    namespace: hello-prod
  syncPolicy:
    automated:
      prune: true
      selfHeal: true
    syncOptions:
      - CreateNamespace=true
```

Save the promotion workflow as `hello-deploy/.github/workflows/promote.yml`. A person starts it with a target environment. It reads the digest from the previous environment, refuses any image the golden path did not sign, waits for the GitHub Environment's approval, and writes the same digest into the target:

```yaml
name: promote

on:
  workflow_dispatch:
    inputs:
      target:
        description: Environment to promote into
        type: choice
        options: [staging, prod]
        required: true

permissions:
  contents: read

concurrency:
  group: promote-${{ inputs.target }}
  cancel-in-progress: false

jobs:
  promote:
    runs-on: ubuntu-24.04
    timeout-minutes: 30
    environment: ${{ inputs.target }}
    env:
      TARGET: ${{ inputs.target }}
      SOURCE: ${{ inputs.target == 'prod' && 'staging' || 'dev' }}
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false

      - uses: sigstore/cosign-installer@881c63bd87e38389154debd8331404ce7ca8a3ab # v4.1.4
        with:
          cosign-release: v3.1.6

      - name: Read the digest the previous environment's overlay names
        id: src
        run: |
          echo "image=$(yq '.images[0].newName' "envs/$SOURCE/kustomization.yaml")" >> "$GITHUB_OUTPUT"
          echo "digest=$(yq '.images[0].digest' "envs/$SOURCE/kustomization.yaml")" >> "$GITHUB_OUTPUT"

      - name: Refuse an image the golden path did not sign
        env:
          REF: ${{ steps.src.outputs.image }}@${{ steps.src.outputs.digest }}
        run: >-
          cosign verify
          --certificate-identity-regexp '^https://github\.com/example-org/platform-workflows/\.github/workflows/golden-path\.yml@refs/tags/v1\.'
          --certificate-oidc-issuer https://token.actions.githubusercontent.com
          --certificate-github-workflow-repository example-org/hello
          "$REF"

      - name: Get a short-lived token for this repository
        id: app-token
        uses: actions/create-github-app-token@f418cff399f7aef4c2f0ad47e25ca7a6abbdd6fc # v3.4.0
        with:
          client-id: ${{ vars.DEPLOY_APP_CLIENT_ID }}
          private-key: ${{ secrets.DEPLOY_APP_PRIVATE_KEY }}
          permission-contents: write

      - name: Write the same digest into the target environment
        env:
          GH_TOKEN: ${{ steps.app-token.outputs.token }}
          IMAGE: ${{ steps.src.outputs.image }}
          DIGEST: ${{ steps.src.outputs.digest }}
          FILE: envs/${{ inputs.target }}/kustomization.yaml
        run: |
          old_blob="$(git rev-parse "HEAD:$FILE")"
          (cd "envs/$TARGET" && kustomize edit set image "app=$IMAGE@$DIGEST")
          if git diff --quiet; then echo "$TARGET already runs $DIGEST"; exit 0; fi
          gh api --method PUT "repos/$GITHUB_REPOSITORY/contents/$FILE" \
            -f message="$TARGET: promote $IMAGE@$DIGEST from $SOURCE" \
            -f content="$(base64 -w0 "$FILE")" \
            -f sha="$old_blob" \
            -f branch=main
```

The signature check names the reusable workflow, not the application's own workflow. When a reusable workflow signs, the certificate identity is the reusable workflow's path and ref, so this check also proves the image went through template version 1. The `--certificate-github-workflow-repository` flag pins the application repository that called it.

Save the ownership rules as `hello-deploy/.github/CODEOWNERS`, so only release leads approve direct changes to production:

```text
*                 @example-org/platform
/envs/dev/        @example-org/hello-developers
/envs/staging/    @example-org/hello-developers
/envs/prod/       @example-org/hello-leads
```

### Validate the Path on Your Workstation

You can check most of the path without GitHub or a cluster. Start in `golden-path-lab`; the lead-ins say when to change directory. Stop at the first failure.

Lint the template and the promotion workflow. actionlint checks syntax, expressions, action inputs and the shell scripts in `run` steps (through ShellCheck, when installed). No output and exit code 0 means both passed:

```console
$ actionlint platform-workflows/.github/workflows/golden-path.yml hello-deploy/.github/workflows/promote.yml
```

actionlint cannot fetch the template from GitHub when it lints the caller, so it checks the caller's inputs only when the template is in the same Git repository. Create a scratch directory for that check:

```console
$ mkdir -p lint/.github/workflows
```

Copy the template into it:

```console
$ cp platform-workflows/.github/workflows/golden-path.yml lint/.github/workflows/
```

Copy the caller into it, with `uses:` rewritten to the local path:

```console
$ sed 's#example-org/platform-workflows/.github/workflows/golden-path.yml@v1.2.0#./.github/workflows/golden-path.yml#' hello/.github/workflows/ci.yml > lint/.github/workflows/ci.yml
```

Make the scratch directory a Git repository, so actionlint can resolve the local path:

```console
$ git -C lint init -q
```

Lint the caller against the template. A misspelled input, such as `publsh: false`, fails with `input "publsh" is not defined in "./.github/workflows/golden-path.yml" reusable workflow`:

```console
$ actionlint lint/.github/workflows/ci.yml
```

The next steps, through the rebuilt-image check, run in the application directory. Move into it:

```console
$ cd hello
```

Run the unit tests the same way the template does:

```console
$ docker build --target test .
```

Make the application a Git repository:

```console
$ git init -b main
```

Commit the application so the build can use the commit SHA as the tag. Use your normal identity and signing setup:

```console
$ git add -A && git commit -m "hello: first version"
```

Build the image once and tag it with the commit SHA:

```console
$ docker build --build-arg VERSION="$(git rev-parse HEAD)" --label org.opencontainers.image.revision="$(git rev-parse HEAD)" --tag "localhost:5000/hello:$(git rev-parse HEAD)" .
```

Start it for the integration test. Port 18080 on your workstation avoids clashes:

```console
$ docker run --detach --name gp-app --publish 18080:8080 "localhost:5000/hello:$(git rev-parse HEAD)"
```

Check the health endpoint. It prints `ok`:

```console
$ curl --fail --silent --show-error --retry 10 --retry-connrefused --retry-delay 1 http://localhost:18080/healthz
```

Stop the test container:

```console
$ docker rm --force gp-app
```

Scan the image with Trivy in a container. The Docker socket mount lets Trivy read the local image. Exit code 0 means no fixable HIGH or CRITICAL finding; an old image such as `alpine:3.15.0` exits 1:

```console
$ docker run --rm -v /var/run/docker.sock:/var/run/docker.sock -v "$PWD:/work" -w /work aquasec/trivy:0.77.0 image --exit-code 1 --severity HIGH,CRITICAL --ignore-unfixed "localhost:5000/hello:$(git rev-parse HEAD)"
```

Write an SPDX SBOM with Syft in a container. For this image it lists nine packages, including the Go standard library and the distroless base files:

```console
$ docker run --rm -v /var/run/docker.sock:/var/run/docker.sock -v "$PWD:/out" anchore/syft:v1.57.2 scan "docker:localhost:5000/hello:$(git rev-parse HEAD)" --output spdx-json=/out/sbom.spdx.json
```

Start a local registry, bound to your workstation only:

```console
$ docker run --detach --name gp-registry --publish 127.0.0.1:5000:5000 registry:3.1.4
```

Push the image:

```console
$ docker push "localhost:5000/hello:$(git rev-parse HEAD)"
```

Read the digest the registry assigned, and keep it in a variable for the next steps:

```console
$ DIGEST="$(docker inspect --format '{{index .RepoDigests 0}}' "localhost:5000/hello:$(git rev-parse HEAD)" | cut -d@ -f2)" && echo "$DIGEST"
```

On GitHub the template signs keylessly with the workflow's identity. On your workstation, sign with a local key and no transparency log, as described in [Sign Without a Transparency Log](/docs/cosign/#sign-without-a-transparency-log). Set a lab-only passphrase for the key:

```console
$ export COSIGN_PASSWORD='lab-only-passphrase'
```

Generate `cosign.key` and `cosign.pub`:

```console
$ cosign generate-key-pair
```

Create a signing configuration that lists no services, so cosign contacts nothing:

```console
$ cosign signing-config create --out no-services.json
```

Sign the digest:

```console
$ cosign sign --yes --key cosign.key --signing-config no-services.json "localhost:5000/hello@$DIGEST"
```

Attach the SBOM as a signed attestation:

```console
$ cosign attest --yes --key cosign.key --signing-config no-services.json --type spdxjson --predicate sbom.spdx.json "localhost:5000/hello@$DIGEST"
```

Verify the signature. Cosign warns that skipping the transparency log is insecure, then lists the checks it performed:

```console
$ cosign verify --key cosign.pub --insecure-ignore-tlog "localhost:5000/hello@$DIGEST"
```

Verify the SBOM attestation the same way:

```console
$ cosign verify-attestation --key cosign.pub --insecure-ignore-tlog --type spdxjson "localhost:5000/hello@$DIGEST"
```

Now see why the path never rebuilds. Build the same commit again without the cache, with the same build argument and label, under another tag:

```console
$ docker build --no-cache --build-arg VERSION="$(git rev-parse HEAD)" --label org.opencontainers.image.revision="$(git rev-parse HEAD)" --tag localhost:5000/hello:rebuilt .
```

Push it:

```console
$ docker push localhost:5000/hello:rebuilt
```

Verify the rebuilt image. Compare the digest in the command's output with `$DIGEST`. A build without fixed timestamps usually produces a different digest, and then verification fails with `no signatures found` and exit code 10. If the digests are equal, the build is reproducible and the existing signature applies, which is the goal of the reproducible-build steps in [Stage 2](#stage-2-build-once):

```console
$ cosign verify --key cosign.pub --insecure-ignore-tlog "$(docker inspect --format '{{index .RepoDigests 0}}' localhost:5000/hello:rebuilt)"
```

Move to the environment repository. Keep the same shell, so `$DIGEST` is still set:

```console
$ cd ../hello-deploy
```

Point the dev overlay at the signed digest, as the `deploy-dev` job does:

```console
$ (cd envs/dev && kustomize edit set image "app=ghcr.io/example-org/hello@$DIGEST")
```

Render each overlay and validate it against the Kubernetes 1.37 schemas with kubeconform in a container. `-strict` rejects unknown fields, so a typo such as `replica:` fails with `additional properties 'replica' not allowed`:

```console
$ for e in dev staging prod; do kustomize build "envs/$e" | docker run --rm -i ghcr.io/yannh/kubeconform:v0.8.0 -strict -summary -kubernetes-version 1.37.0 -; done
```

Validate the Argo CD Applications against the community CRD schema catalog, because Application is a custom resource that the built-in schemas do not include:

```console
$ docker run --rm -v "$PWD/argocd:/argocd" ghcr.io/yannh/kubeconform:v0.8.0 -strict -summary -schema-location default -schema-location 'https://raw.githubusercontent.com/datreeio/CRDs-catalog/main/{{.Group}}/{{.ResourceKind}}_{{.ResourceAPIVersion}}.json' /argocd
```

If you installed `act`, a tool that runs GitHub Actions workflows in local containers, you can also run the `check` job. Its results differ from GitHub's hosted runners in places, so treat a pass as a smoke test of the scripts, not proof of the workflow.

Remove the lab registry and its data when you finish:

```console
$ docker rm --force gp-registry
```

### Connect It to GitHub and a Cluster

To run the path for real, do the following in a test organization first. None of these steps is needed for the local checks above.

1. Push the three repositories. Tag the template `v1.2.0` and protect `v*` tags with a tag ruleset that blocks updates and deletion.
2. If `platform-workflows` is private or internal, open its Settings, then Actions, then General, and under **Access** allow workflows in other repositories of the organization to use it.
3. Create a GitHub App with **Contents: Read and write** permission, install it on `hello-deploy` only, and store its client ID as the `DEPLOY_APP_CLIENT_ID` variable and its private key as the `DEPLOY_APP_PRIVATE_KEY` secret. If `hello-deploy` requires pull requests on `main`, choose between a pull request flow and an App bypass as [Stage 1](#stage-1-commit-and-pull-request) describes.
4. In `hello-deploy`, create the `staging` and `prod` environments with protection rules, as [Stage 8](#stage-8-promote-the-same-digest-to-staging-and-production) describes.
5. Install Argo CD in each cluster ([Deploy Argo CD](/docs/argocd/#deploy-argo-cd)), give it read access to `hello-deploy`, and apply that cluster's Application once.
6. Make the `check / build` status required on `hello`'s `main` branch, as [Stage 1](#stage-1-commit-and-pull-request) describes.

These steps are a lab starting point. Before production, store the GitHub App key in an environment secret so only an approved job can read it ([the Secrets manual](/docs/secrets/)), require signed images at cluster admission ([Enforce Signatures in the Cluster](/docs/cosign/#enforce-signatures-in-the-cluster)), and replace `CreateNamespace=true` with namespaces that the platform creates with their quotas and network policies.

## Stage 1: Commit and Pull Request

Every change starts as a pull request against `main`. This stage proves that a known person wrote the change, another person reviewed it, and the required checks passed on the exact commit that merges. The repository host enforces it, not the pipeline: a failing CI job is advice until a branch rule makes it required.

Set these rules on `main` in every application repository on the path, with a GitHub ruleset or classic branch protection:

| Rule | Why the Path Needs It |
| --- | --- |
| Require a pull request, with one approval and approval of the most recent push | Nobody merges unreviewed code, including code pushed after the approval |
| Require review from code owners | The security team approves exceptions; release leads approve production changes |
| Require status checks to pass | The `check / build` job of the golden path must pass |
| Require signed commits | Each commit is tied to a key GitHub has verified |
| Block force pushes and deletion | History, and therefore the deploy record, cannot be rewritten |

Jobs from a reusable workflow report their status as `<caller job> / <called job>`. In this setup the pull request check is `check / build`; copy the exact name from a pull request's checks list before you make it required. [Make the Gate Required on GitHub](/docs/executable_standards/#make-the-gate-required-on-github) in the Executable Standards manual shows the full ruleset as JSON and the `gh api` command that applies it. [Protect the Rules With CODEOWNERS](/docs/executable_standards/#protect-the-rules-with-codeowners) explains why the files that define the gate need their own owners. Commit signing is set up in [Sign Commits With an SSH Key](/docs/git/#sign-commits-with-an-ssh-key), and the review itself is the subject of [the Reviewing Pull Requests manual](/docs/pr_review/).

The environment repository needs a decision of its own. `deploy-dev` and `promote.yml` commit directly to `main` through the contents API, and a rule that requires pull requests refuses those commits even from an app with write access; an API-generated signature satisfies the signing rule, not review or required checks. Choose one of two designs. Either change the jobs to open a pull request that passes the environment repository's own checks and code owners, and merge that pull request as the deploy. Or add the deploy GitHub App as the only bypass actor on the environment repository's ruleset, and accept that its commits skip pull request review, required checks and `CODEOWNERS`, so the GitHub Environment approvals in [Stage 8](#stage-8-promote-the-same-digest-to-staging-and-production) become the production control. Do not require the `check / build` status there: the environment repository never reports it.

For private repositories, some of these rules depend on your GitHub plan, so confirm each one appears in the repository settings before you rely on it. [The GitLab manual](/docs/gitlab/) covers the equivalent protected-branch settings on GitLab.

## Stage 2: Build Once

The build stage turns one commit into one image and gives that image a name that cannot move. Everything later in the path refers to that image, so its identity must be exact.

**Tag by commit SHA.** The template tags the image `ghcr.io/example-org/hello:<40-character commit SHA>`. Anyone who sees the tag can find the source commit. Never use `latest` or a branch name as the deployable reference.

**Deploy by digest.** A tag is still a pointer that someone can move. The digest, `sha256:...`, is the hash of the image manifest. The template records it from the push and every later stage uses `image@sha256:...`.

**Never rebuild for a later environment.** A rebuild from the same commit can pick up newer packages and usually gets new timestamps, so it produces a new digest. The local validation above shows how to check: a rebuilt image with a different digest has no signature. Promotion copies the tested digest, so the path does not depend on the build being reproducible. If staging and production each rebuild, production can run an image that nobody tested.

**Pin the inputs.** Pin base images by digest, pin the toolchain version, and keep dependency lock files (`go.sum`, `package-lock.json`) in Git. Renovate or Dependabot then proposes updates as reviewed pull requests instead of the build picking them up silently.

**Make the build reproducible where you can.** A reproducible build produces the same digest from the same commit, so anyone can rebuild an image and compare it with what runs. BuildKit sets image timestamps from the `SOURCE_DATE_EPOCH` build argument (BuildKit 0.11 and later), and the `rewrite-timestamp=true` exporter option applies it to file timestamps inside the image (BuildKit 0.13 and later). The steps below write OCI archives (image files in the Open Container Initiative format) with a separate builder that uses the `docker-container` driver. Leave out `--use`, so your default builder stays as it is:

```console
$ docker buildx create --name repro --driver docker-container
```

Build the image to an OCI archive with the commit time as the timestamp:

```console
$ docker buildx build --builder repro --no-cache --build-arg SOURCE_DATE_EPOCH="$(git log -1 --format=%ct)" --build-arg VERSION="$(git rev-parse HEAD)" --output type=oci,dest=hello-1.tar,rewrite-timestamp=true .
```

Run the same build a second time to `hello-2.tar`, then compare the digests in each archive's `index.json`. With the Dockerfile above, the two digests match even though neither build used the cache. Remove the extra builder afterward:

```console
$ docker buildx rm repro
```

Use the reproducible build as a periodic check that the source still explains the image, not as a reason to rebuild for each environment. [The Docker manual](/docs/docker/) covers BuildKit and builders in depth.

## Stage 3: Test

Testing proves the change behaves as intended before it can reach any environment. The path runs tests at two points: before the image exists and against the image itself.

- **Unit tests** run in the Dockerfile's `test` stage, with the same pinned toolchain the build uses, so "passes on my laptop" and "passes in CI" mean the same thing.
- **Integration tests** run against the built image. The template starts the container and calls `/healthz`. A real service adds tests against its database or message broker, started as containers in the same job.
- **Contract tests** check that this service and the services it calls still agree on their interface, without starting both. They catch the change that passes every local test and breaks a consumer. [Contract Tests Check That Your Mocks Match the Real Service](/docs/testing/#contract-tests-check-that-your-mocks-match-the-real-service) explains how they work.

Order the tests by cost: the fastest and most likely to fail run first, so a broken change fails in seconds, not after a ten-minute integration suite. [Order Tests in CI by Cost and Speed](/docs/testing/#order-tests-in-ci-by-cost-and-speed) in the Testing manual gives the stages. A flaky test, one that fails at random, is a defect in the path: teams learn to rerun until green, and then a real failure gets rerun too.

## Stage 4: Scan and Produce an SBOM

Scanning proves the image has no known vulnerability above your threshold that you could fix today. Published vulnerabilities carry a CVE (Common Vulnerabilities and Exposures) ID, such as `CVE-2026-00000`. The SBOM records what is inside the image, so that when a new vulnerability is published next month you can find every affected image without pulling it again.

The template runs Trivy with `--severity HIGH,CRITICAL --ignore-unfixed --exit-code 1`. In words: fail on high and critical findings that have a fixed version available. This gate omits unfixed findings from its report entirely. To track them, add a separate report-only scan without `--ignore-unfixed` and keep its output; [Exit Codes and Pipeline Gates](/docs/trivy/#exit-codes-and-pipeline-gates) in the Trivy manual covers the filters and shows such a run that uploads every finding to GitHub's Security tab. Not blocking on an unfixed finding is a risk decision: with no patched release, you can still remove the component, turn off the affected feature or apply another mitigation.

**Exceptions have an owner and an end date.** When a finding must ship anyway, for example because the vulnerable code is never called, record it in `.trivyignore` with `exp:<date>`. Trivy reports it again from that date. Because `CODEOWNERS` assigns `.trivyignore` to the security team, every exception is a reviewed pull request. [Ignoring Findings](/docs/trivy/#ignoring-findings) shows the YAML form, which scopes an exception to one package and records the reason.

**Pin the scanner too.** The scanner runs with access to your pipeline's secrets. In March 2026, attackers rewrote almost every version tag of `trivy-action`; only references by full commit SHA were safe. [The March 2026 Release Compromise](/docs/trivy/#the-march-2026-release-compromise) describes the incident. The template pins every action by SHA and pins the Trivy and Syft versions they install.

Syft, through `anchore/sbom-action`, writes the SBOM in SPDX JSON, one of the two standard SBOM formats. The template stores it as a workflow artifact, and the sign job attaches it to the image as a signed attestation. [SBOMs: Know What Is Inside](/docs/container_security/#sboms-know-what-is-inside) in the Container Security manual explains what to do with SBOMs after release.

Roll out a new scan the way you roll out any new gate: announce, warn, then block, with dated exceptions for teams that need time. [Add a New Gate Without Breaking Teams](/docs/platform_engineering/#add-a-new-gate-without-breaking-teams) gives a timeline.

## Stage 5: Sign and Attest

A signature proves that this workflow produced this digest. An attestation adds signed facts about the digest: how it was built (provenance) and what it contains (the SBOM). Admission policies and promotion checks later refuse any image without them.

The template signs **keylessly**. Cosign obtains the job's OIDC token from GitHub, and Fulcio, the Sigstore certificate authority, issues a certificate valid for 10 minutes that names the workflow. Cosign signs the digest, records the signature in the public transparency log Rekor, and discards the key. No long-lived signing key exists to steal or rotate. [Sign Keylessly With the Public Sigstore Instance](/docs/cosign/#sign-keylessly-with-the-public-sigstore-instance) explains each step.

The template also creates **SLSA build provenance** with GitHub artifact attestations (`actions/attest`). SLSA (Supply-chain Levels for Software Artifacts) is a framework that grades how hard it is to forge a build's provenance. GitHub states that artifact attestations alone reach SLSA v1.0 Build Level 2, and that building in a reusable workflow, which isolates the build from the calling repository, can reach Build Level 3. Level 2 means the provenance comes from a hosted build platform and resists tampering after the build; Level 3 adds protection during the build. In public repositories, the attestation is written to the public Sigstore instance. Private repositories use GitHub's own Sigstore instance, which has no public transparency log. Check the artifact attestations documentation for which plans support private repositories.

Verify the signature from any machine. The identity is the reusable workflow, at the tag the caller used:

```console
$ cosign verify --certificate-identity "https://github.com/example-org/platform-workflows/.github/workflows/golden-path.yml@refs/tags/v1.2.0" --certificate-oidc-issuer https://token.actions.githubusercontent.com ghcr.io/example-org/hello@sha256:<digest>
```

Verify the provenance with the GitHub CLI. When a reusable workflow created the attestation, it is the signer, so you must name it with `--signer-workflow` or `--signer-repo`:

```console
$ gh attestation verify oci://ghcr.io/example-org/hello@sha256:<digest> --owner example-org --signer-workflow example-org/platform-workflows/.github/workflows/golden-path.yml
```

By default `gh attestation verify` requires the SLSA provenance predicate type, `https://slsa.dev/provenance/v1`. Add `--deny-self-hosted-runners` to reject attestations made on self-hosted runners, where the build platform is yours to protect.

## Stage 6: Publish by Digest

Publishing makes the image available to clusters under a reference that cannot change. The template pushes once, under the commit SHA tag, and outputs the digest. From that point the digest is the only reference: the environment manifests, the signatures, the attestations and the promotion checks all use `ghcr.io/example-org/hello@sha256:...`.

Three registry settings support this:

- **Tag immutability.** Configure the registry to refuse overwriting an existing tag, so the commit SHA tag also keeps pointing at the same digest. In Harbor this is a tag immutability rule ([Tags, Digests, and Immutability](/docs/harbor/#tags-digests-and-immutability)).
- **Retention that keeps what runs.** A cleanup policy that deletes untagged or old images can delete the digest production runs, and then a node that restarts cannot pull it. Keep every digest referenced by any environment overlay, plus the previous few for rollback.
- **Write access for the pipeline only.** People pull; only the template's build job pushes. A digest that appears in the registry without a signature from the template is a finding to investigate.

## Stage 7: Deploy to Dev Through GitOps

This stage proves the image runs in a real cluster, and it is where most pipelines make their riskiest design choice. A deploy job that runs `kubectl apply` or `helm upgrade` from CI needs credentials that can change the cluster, usually broad ones, stored in CI where every workflow author can reach them. The golden path removes that credential. CI writes one line in Git, and a GitOps controller inside the cluster pulls the change.

In the template, `deploy-dev` gets a one-hour token from a GitHub App that can write only to `hello-deploy`, runs `kustomize edit set image` on the dev overlay, and commits through the GitHub API. Argo CD, which watches `envs/dev` on `main`, notices the commit at its next poll (or at once, if the repository sends it a webhook), applies the change and runs the PostSync smoke test. The cluster's credentials never leave the cluster.

[The Argo CD manual](/docs/argocd/) and [the Flux manual](/docs/flux/) cover installing and operating the controller. Two alternatives to the commit from CI also keep cluster credentials out of CI:

- **Flux image automation.** Flux scans the registry, picks the newest tag that matches a policy, and commits the change to Git itself. It can write the digest after the tag with a `{"$imagepolicy": "<namespace>:<policy>:digest"}` marker, and an ImagePolicy with `digestReflectionPolicy` records the digest. It needs sortable tags, such as `main-<run number>-<short SHA>`, because a commit SHA alone has no order. [Update Image Tags Automatically](/docs/flux/#update-image-tags-automatically) shows the objects.
- **Kargo**, described in the next stage, which also handles promotion.

Use one approach per application. Two writers to the same overlay produce commits that undo each other.

## Stage 8: Promote the Same Digest to Staging and Production

Promotion moves a digest from one environment into the next. The workflow proves three things: the digest is the one the previous environment's overlay names, the template signed it, and an authorized person approved the move. Promotion copies a digest. It never builds.

Reading the overlay does not prove that the previous environment deployed and verified that digest. In this workflow the approver supplies that evidence: before approving, check in Argo CD that the previous environment's Application synced the source revision with an operation phase of `Succeeded`, that its PostSync smoke test succeeded for that revision, and that the observation period passed without SLO alerts ([Stage 9](#stage-9-verify-in-production) shows the checks). To make the evidence automatic without giving CI cluster credentials, have the controller publish the result, or use a promotion controller such as Kargo, which promotes only Freight that an upstream Stage has verified.

### Promote With a Workflow and GitHub Environments

The `promote.yml` workflow in the environment repository does the copy. Its job sets `environment: ${{ inputs.target }}`, which ties it to a **GitHub Environment**: a named target in the repository settings with its own protection rules and secrets. A job that names a protected environment waits until the rules pass, and only then receives that environment's secrets.

Configure the environments in `hello-deploy` under Settings, then Environments:

| Rule | Setting for `staging` | Setting for `prod` |
| --- | --- | --- |
| Required reviewers | Optional | Up to six people or teams; one approval releases the job |
| Prevent self-review | Off | On: the person who started the promotion cannot approve it |
| Wait timer | Off | For example 15 minutes; allowed range 1 to 43,200 minutes (30 days). The timer counts from the job's initial trigger, not from approval or from staging becoming healthy, so enforce the staging observation interval separately |
| Deployment branches and tags | `main` | `main` |
| Environment secrets | `DEPLOY_APP_PRIVATE_KEY` | `DEPLOY_APP_PRIVATE_KEY`, so the key is released only after approval |

On GitHub Free, Pro and Team plans, required reviewers and wait timers work only in public repositories; private repositories need GitHub Enterprise. [Actions: Secrets, Environments and OIDC Cloud Logins](/docs/pipelines/#actions-secrets-environments-and-oidc-cloud-logins) in the CI/CD Pipelines manual covers environment secrets.

Start a promotion to staging from the GitHub CLI:

```console
$ gh workflow run promote.yml --repo example-org/hello-deploy --field target=staging
```

The workflow commits a change to `envs/staging/kustomization.yaml` with a message such as `staging: promote ghcr.io/example-org/hello@sha256:... from dev`. Teams that prefer a reviewed pull request for every production change can have the workflow open a pull request instead of committing; code owners of `envs/prod/` then approve it, and the merge is the deploy.

### Promote With Kargo

Kargo is a promotion controller that runs in Kubernetes next to Argo CD. It models the same ideas as objects:

- A **Warehouse** watches an image repository or a Git repository and packages each new revision as **Freight**, a set of artifact versions that move together.
- A **Stage** is a promotion target, usually one environment. A Stage requests Freight from the Warehouse directly or only after an upstream Stage has verified it.
- A **Promotion** runs the Stage's steps, such as `git-clone`, `kustomize-set-image`, `git-commit`, `git-push` and `argocd-update`.

This part of a Stage makes production accept only Freight that staging has verified:

```yaml
apiVersion: kargo.akuity.io/v1alpha1
kind: Stage
metadata:
  name: prod
  namespace: hello
spec:
  requestedFreight:
    - origin:
        kind: Warehouse
        name: hello
      sources:
        stages:
          - staging
```

Kargo enables automatic promotion per Stage in the Project's configuration, not in the Stage itself, so only a project administrator can switch it on. Choose Kargo when you have many environments or many services that must move together; choose the workflow above when a few environments and GitHub Environments approvals are enough.

### Keep Environments From Drifting

Promotions drift when environments differ in more than their digest: a setting changed in staging and forgotten in production, or a hotfix built only for production. Keep every shared setting in `base/`, keep only real differences (replicas, namespace, resource sizes, hostnames) in overlays, and compare overlays before each promotion:

```console
$ diff <(kustomize build envs/staging) <(kustomize build envs/prod)
```

The expected differences are the namespace, the replica count and, before the promotion, the digest. Anything else is drift to fix in Git first.

## Stage 9: Verify in Production

A sync that finishes does not prove users are served. This stage checks, in order of speed, that the new version is healthy, and turns a failure into an automatic signal.

1. **Rollout status.** Kubernetes replaces pods only as fast as new ones pass their readiness probe. Wait for the Deployment to finish; it fails if pods do not become ready before the progress deadline:

```console
$ kubectl rollout status deployment/hello -n hello-prod --timeout=5m
```

2. **Argo CD sync, health and operation.** These are three separate checks. Sync status compares the cluster with the desired state in Git, health aggregates the Application's resources (hooks such as the PostSync smoke test are not part of it), and the operation records how the last sync, including its hooks, ended. Wait for all three:

```console
$ argocd app wait hello-prod --health --sync --operation --timeout 300
```

Waiting for the operation to finish does not check how it ended. Print the operation phase and the synced revision; require `Succeeded` and the revision you promoted, and treat `Failed` or `Error` as a failed deploy:

```console
$ kubectl get application hello-prod -n argocd -o jsonpath='{.status.operationState.phase} {.status.operationState.syncResult.revision}{"\n"}'
```

3. **Smoke test.** The PostSync Job calls `/healthz` from inside the cluster after every sync. A real service adds one or two requests that exercise a dependency, such as a read from its database.

4. **SLO signals.** An SLO (service level objective) is a target such as "99.9 percent of requests succeed over 30 days." Watch the error ratio and latency for the first minutes after the deploy, and compare them with the hour before. [Define SLIs and SLOs](/docs/observability/#define-slis-and-slos) and [Alert on Burn Rate](/docs/observability/#alert-on-burn-rate) in the Observability manual show how to build these signals so they page a person when the new version burns the error budget.

For larger services, progressive delivery (sending a small share of traffic to the new version first and widening it while metrics stay healthy) automates steps 3 and 4. Argo Rollouts and Flagger are the common controllers; both fit after the GitOps sync in this path.

## Stage 10: Roll Back

Rolling back returns production to the last good state. On this path, the last good state is a commit in the environment repository, so a rollback is a revert of the promotion commit. It is never a hand edit with `kubectl`, which the GitOps controller reverts at its next sync anyway.

Find the promotion commit for production in `hello-deploy`:

```console
$ git log --format='%h %cs %s' -- envs/prod/kustomization.yaml
```

Revert it. The revert writes the previous digest back into the overlay:

```console
$ git revert --no-edit <sha>
```

Push the revert, through a pull request if `main` requires one:

```console
$ git push origin HEAD
```

Argo CD then syncs production to the previous digest. When the outage cannot wait for a review, roll back in Argo CD first and fix Git right after; [Roll Back a Bad Deploy](/docs/argocd/#roll-back-a-bad-deploy) shows the commands and why automated sync must be off while you do it. With Flux, the revert is the rollback; suspend the Kustomization only if you must stop it from applying a bad commit while the revert is reviewed.

**A revert restores manifests, not data or outside configuration.** Check three things before you rely on a rollback:

- **Database migrations.** If the new version ran a migration that the old version cannot read, reverting the digest breaks production a second time. Write migrations in two steps (expand, then contract): first add new columns or tables that the old version ignores, deploy the code that uses them, and remove the old structure only in a later release.
- **Configuration outside the overlay.** A changed ConfigMap, feature flag or secret in another repository or service does not revert with this commit. Keep configuration the release depends on in the same overlay, or roll it back in the same change.
- **Retention.** The previous digest must still be in the registry. See the retention rule in [Stage 6](#stage-6-publish-by-digest).

Practice a rollback in staging on a schedule. A rollback that has never run is a plan, not a capability.

## Run the Template as a Product

The template is software that every team depends on, so the platform team runs it like a product: versioned releases, tests, release notes and a way for teams to upgrade on their own schedule. [The Platform Engineering manual](/docs/platform_engineering/#platform-as-a-product) covers the product side; this section covers the mechanics.

### Version the Template by Tag

Callers reference the template as `<owner>/<repo>/.github/workflows/<file>@<ref>`. The ref can be a commit SHA, a tag or a branch. GitHub's documentation calls the SHA the safest option for stability and security, because nobody can move it.

Use semantic version tags, such as `v1.2.0`, and protect them with a tag ruleset that blocks updates and deletion, so a published version never changes. Increase the major version (`v2.0.0`) for any change that breaks callers: a renamed or newly required input, a new permission the caller must grant, or a changed output. Add inputs with defaults in minor versions.

Pinning has a second effect on this path. The signing identity contains the tag the caller used, so the promotion check's pattern `golden-path.yml@refs/tags/v1\.` accepts any `v1` release and nothing else. Moving teams to `v2` means updating that pattern in the same change. The identity carries the ref as the caller wrote it, so if callers pin the template by commit SHA, write the pattern to accept that SHA instead.

### Help Teams Adopt and Upgrade

Adoption is a pull request that adds `ci.yml`, a `.trivyignore`, `CODEOWNERS` lines and a `Dockerfile` with a `test` stage. Provide that pull request as a repository template or a scaffolding template ([the Backstage manual](/docs/backstage/) covers software templates), so a new service starts on the path on its first day.

Let Dependabot propose upgrades. Its `github-actions` ecosystem keeps both actions and reusable workflow references current. Add this to each application repository as `.github/dependabot.yml`:

```yaml
version: 2
updates:
  - package-ecosystem: "github-actions"
    directory: "/"
    schedule:
      interval: "weekly"
```

Publish release notes for every template version with what changed, what a team must do, and the date the previous major version stops receiving fixes. Document how a team extends the path: a team with a need the template does not cover adds its own job beside the call, and the controls in the template still run.

### Test the Template Before You Tag It

A broken template breaks every team at once, so test it the way teams use it:

- Run actionlint on the template and on a sample caller in the same repository, as in [Validate the Path on Your Workstation](#validate-the-path-on-your-workstation). It catches misspelled inputs, bad expressions and ShellCheck errors.
- Keep a sample application in the template repository with a workflow that calls the template by local path (`uses: ./.github/workflows/golden-path.yml`) on every pull request. Add a second sample that must fail, such as an image with a known fixable vulnerability, and assert that the run fails.
- Release to a small group first: tag `v1.3.0-rc.1`, move two or three volunteer teams to it, and tag `v1.3.0` only after their runs pass for a week.

Reusable workflows can nest up to ten levels, and one workflow file can call at most 50 unique reusable workflows. Workflow-level `env` values in the caller do not reach the called workflow; pass them as inputs.

## Carry the Path Across an Air Gap

A disconnected site (air-gapped: a network with no route to the internet) cannot pull from `ghcr.io` or reach Sigstore. The path stays the same up to the promotion. Its last step changes: instead of committing to an environment repository that a cluster pulls, you build a Zarf package that carries the manifests and the image by digest, move the package across the gap, and deploy it there. [The Zarf manual](/docs/zarf/) covers Zarf in depth.

Render the production overlay into one file on the connected side, from `hello-deploy`:

```console
$ kustomize build envs/prod > prod.yaml
```

Save a package definition next to `prod.yaml` as `zarf.yaml`. The application image uses the digest that production runs, and the smoke-test Job's image must be listed too, or its pod cannot pull on the far side:

```yaml
apiVersion: zarf.dev/v1beta1
kind: ZarfPackageConfig
metadata:
  name: hello
  version: 1.0.0
components:
  - name: hello
    manifests:
      - name: hello
        namespace: hello-prod
        files:
          - prod.yaml
    images:
      - name: ghcr.io/example-org/hello@sha256:<digest>
      - name: docker.io/curlimages/curl:8.24.0@sha256:7e4453d5b75226300a567e6b7b865d8c0da503d1550bbf5cd57849d69c8d9d4c
```

Check that the image list is complete. `zarf dev find-images` reads the manifests and prints every image they use; each one must appear under `images`:

```console
$ zarf dev find-images .
```

Verify the signature on the connected side before you package, with the `cosign verify` command from [Stage 5](#stage-5-sign-and-attest), because the far side cannot reach the transparency log. Then build and sign the package with a Zarf key, as [Sign and Verify Packages](/docs/zarf/#sign-and-verify-packages) shows:

```console
$ zarf package create . --signing-key ./cosign.key --signing-key-pass <password> --confirm
```

On the far side, deploy only if the package signature is valid:

```console
$ zarf package deploy zarf-package-hello-<arch>-1.0.0.tar.zst --key ./cosign.pub --verify=always --confirm
```

The package stores the image with its original manifest, so the digest recorded in Git on the connected side still identifies the image on the far side. Record each package you carry (name, version, digest and the date) in the environment repository, so the far side has the same deploy history as connected environments. Signing without the public Sigstore services is covered in [Air-Gapped and Private Sigstore](/docs/cosign/#air-gapped-and-private-sigstore).

## Measure the Path

A golden path exists to make delivery faster and safer, so measure both. DORA, the research program behind the State of DevOps reports, defines five software delivery metrics. Three measure throughput and two measure instability:

| Metric | Definition | Where the Path Records It |
| --- | --- | --- |
| Change lead time | Time from a commit in version control to that change running in production | The commit time in `hello`, joined to the time Argo CD reports that digest synced and healthy in production; the `prod:` promotion commit marks only the intended change |
| Deployment frequency | Number of production deployments in a period | Completed production syncs in Argo CD's history for `hello-prod`; commits to `envs/prod/kustomization.yaml` count promotions, which a delayed or failed sync can outrun |
| Failed deployment recovery time | Time to recover from a deployment that fails and needs immediate intervention | Time from the failed deployment to restored service in your SLO signals; the revert commit marks only when the fix was requested |
| Change fail rate | Share of deployments that need immediate intervention | Reverts and hotfixes divided by completed production deployments |
| Deployment rework rate | Share of deployments that are unplanned and caused by a production incident | Promotions linked to an incident |

Older material names four metrics and calls the recovery measure "time to restore service." The current set replaces it with failed deployment recovery time and adds deployment rework rate. [The DORA Metrics](/docs/software_teams/#the-dora-metrics) in the Software Teams manual owns the definitions and pitfalls.

The environment repository holds the promotion record. Count promotion commits to production per day over the last 30 days. This is a useful activity measure, not deployment frequency, until you join each commit and digest to the controller's deployment records and your service's recovery signals:

```console
$ git log --since='30 days ago' --format='%cs' -- envs/prod/kustomization.yaml | sort | uniq -c
```

Measure per service, report each throughput number next to an instability number, and never use the numbers to rank teams. [Platform Effectiveness Metrics](/docs/platform_engineering/#platform-effectiveness-metrics) explains why, and lists leading signals for the path itself: open exceptions, the age of the oldest base image, and the share of deploys that bypassed the path.

## Failure Modes and Fixes

Each entry starts with the symptom you see, then the likely causes in order, the command that tells them apart, and the fix.

### The Image in Production Is Not the One That Was Tested

Symptom: a bug appears in production that staging did not show, or a scanner finds a package in production that the staging SBOM does not list.

Likely causes: a later stage rebuilt the image; an overlay references a tag, and the tag moved; or someone changed the cluster by hand.

Compare the image each environment actually runs:

```console
$ kubectl get deployment hello -n hello-prod -o jsonpath='{.spec.template.spec.containers[0].image}'
```

Run the same command for `hello-staging`. If the values differ, or production shows a tag without `@sha256:`, the path was bypassed. Remove every build step from promotion jobs, make overlays use `digest:` instead of `newTag:`, turn on tag immutability in the registry, and turn on self-heal in Argo CD so hand edits are reverted. Require signatures at admission so an image the template did not sign cannot start.

### A Scan Blocks a Release on a Vulnerability With No Fix

Symptom: the `Scan and gate` step fails on a CVE, and no fixed version exists yet.

Read the failing step's log and check the `Fixed Version` column:

```console
$ gh run view <run-id> --log-failed
```

If the column is empty, the finding has no fix and `--ignore-unfixed` should already skip it; check that the gate step sets `ignore-unfixed: "true"`. If a fix exists only in a newer base image, update the base image digest. If the team accepts the risk, add the ID to `.trivyignore` with an expiry date and a reason, such as `CVE-2026-00000 exp:2027-01-31`, and get the security team's approval through `CODEOWNERS`. Never lower the severity threshold for one release; the change outlives the release.

### The Deploy Job Needs Cluster Admin Credentials

Symptom: a workflow stores a kubeconfig or cloud credential in a secret and runs `kubectl apply` or `helm upgrade` against the cluster.

Find workflows that reach a cluster from CI:

```console
$ grep -rnE 'kubectl (apply|set|rollout)|helm (upgrade|install)|KUBECONFIG' .github/workflows/
```

Move the deploy to GitOps: install Argo CD or Flux in the cluster, put the manifests in an environment repository, and replace the job's cluster call with the `deploy-dev` job's Git commit. Then delete the stored credential and revoke it in the cluster. Until the move is finished, scope the credential to one namespace with a Role, never a ClusterRole.

### Environments Drift Apart After Promotions

Symptom: a promotion to production breaks something that worked in staging, though the digest is the same.

Compare the rendered overlays:

```console
$ diff <(kustomize build envs/staging) <(kustomize build envs/prod)
```

Differences beyond namespace, replicas and the digest are drift. Common sources: a setting added to one overlay only, a ConfigMap or Secret managed outside this repository, or a hand edit that Argo CD did not revert because self-heal is off. Move shared settings into `base/`, bring outside configuration into the overlays, and enable self-heal.

### Signing Fails in CI

Symptom: the `Sign the digest` step fails, hangs while looking for a token, or reports `UNAUTHORIZED` or `DENIED`.

Likely causes, in order: the calling job does not grant `id-token: write`; the run comes from a fork pull request, which gets no OIDC token; or the registry login lacks push access, because the signature is stored in the same repository as the image.

Check the permissions the run's token had. The `Set up job` section at the top of the job log lists them:

```console
$ gh run view <run-id> --log
```

Grant `id-token: write` and `packages: write` in the caller's `release` job; the template cannot raise them itself. Never sign from a pull request run. [Keyless Signing Hangs or Finds No Token in CI](/docs/cosign/#keyless-signing-hangs-or-finds-no-token-in-ci) covers the remaining cosign errors.

### Promotion Refuses an Image With No Matching Identity

Symptom: the `Refuse an image the golden path did not sign` step fails with `none of the expected identities matched`.

Print the identity that is actually in the certificate:

```console
$ cosign verify --certificate-identity-regexp '.*' --certificate-oidc-issuer https://token.actions.githubusercontent.com ghcr.io/example-org/hello@sha256:<digest> -o text
```

If the identity names the application's own workflow, the image was signed outside the template. If it names `golden-path.yml@refs/tags/v2.0.0` or a branch, the caller moved to a version the pattern does not accept. Update the pattern deliberately, in the same change that approves the new template version.

### A Rollback Did Not Roll Back Everything

Symptom: after reverting the promotion commit, production runs the old digest but still fails.

Likely causes: a database migration the old version cannot read, configuration that lives outside the reverted overlay, or the old digest was deleted from the registry and pods cannot pull it.

Check whether the old pods start at all:

```console
$ kubectl get pods -n hello-prod
```

`ImagePullBackOff` has several causes: a deleted digest, an invalid reference, missing registry credentials, or a network or TLS failure. Read the pull error in the pod's events with `kubectl describe pod`, and test access to the exact digest. Repair authentication, trust or connectivity when those failed. If the digest was deleted, restore it from a retained copy such as a backup registry, and fix the retention policy. Rebuild from the old commit, then re-sign and re-verify, only when no copy exists, and record that emergency change. Pods that run but fail on data point to a migration: roll forward with a fix instead, and adopt expand-then-contract migrations. Errors about missing settings point to configuration outside the overlay.

### A Template Change Broke Every Team

Symptom: many application pipelines fail at the same time with errors about inputs, permissions or a step inside the template.

Check which template ref the failing callers use:

```console
$ grep -rn 'platform-workflows/.github/workflows/golden-path.yml@' .github/workflows/
```

If callers use a branch such as `@main`, or a moving tag such as `@v1`, a template change reached them without a review on their side. Pin callers to a full version tag or a SHA and let Dependabot propose upgrades. Publish a fixed template version at once, and protect tags with a ruleset so a version cannot be overwritten. Add the sample-caller tests from [Test the Template Before You Tag It](#test-the-template-before-you-tag-it) before the next release.

### Dev Deploy Fails With 409 or Does Not Push

Symptom: the `Point dev at the new digest` step fails with HTTP 409 from the contents API, or with HTTP 403 or 404.

Read the status code and message in the failed step's log:

```console
$ gh run view <run-id> --log-failed
```

A 409 means another commit changed the file after the job read it, usually two merges deploying at once. The `concurrency` group runs one deploy per environment at a time, so check that it is present, then rerun the job. A 403 or 404 means the GitHub App is not installed on the environment repository, lacks `Contents: Read and write`, or `env-repo` names the wrong repository. Check which repositories the installation can reach on the app's settings page.

## Quick Reference

| Task | Command |
| --- | --- |
| Lint workflows | `actionlint` |
| Run unit tests | `docker build --target test .` |
| Build once, tag by commit | `docker build --build-arg VERSION="$(git rev-parse HEAD)" --tag <image>:$(git rev-parse HEAD) .` |
| Read the pushed digest | `docker inspect --format '{{index .RepoDigests 0}}' <image>:<tag>` |
| Scan and gate | `trivy image --exit-code 1 --severity HIGH,CRITICAL --ignore-unfixed <image>` |
| SBOM with Syft | `syft scan docker:<image> --output spdx-json=sbom.spdx.json` |
| Verify the template's signature | `cosign verify --certificate-identity-regexp '^https://github\.com/example-org/platform-workflows/\.github/workflows/golden-path\.yml@refs/tags/v1\.' --certificate-oidc-issuer https://token.actions.githubusercontent.com <image>@sha256:<digest>` |
| Verify provenance | `gh attestation verify oci://<image>@sha256:<digest> --owner example-org --signer-workflow example-org/platform-workflows/.github/workflows/golden-path.yml` |
| Point an overlay at a digest | `kustomize edit set image app=<image>@sha256:<digest>` |
| Validate rendered manifests | `kustomize build envs/<env> \| docker run --rm -i ghcr.io/yannh/kubeconform:v0.8.0 -strict -summary -kubernetes-version 1.37.0 -` |
| Compare two environments | `diff <(kustomize build envs/staging) <(kustomize build envs/prod)` |
| Promote | `gh workflow run promote.yml --repo example-org/hello-deploy --field target=<staging or prod>` |
| Wait for production sync, health and operation | `argocd app wait hello-prod --health --sync --operation --timeout 300` |
| Check the last sync's phase and revision | `kubectl get application hello-prod -n argocd -o jsonpath='{.status.operationState.phase} {.status.operationState.syncResult.revision}'` |
| Production deploy history | `git log --format='%h %cs %s' -- envs/prod/kustomization.yaml` |
| Roll back | `git revert --no-edit <sha>`, then push |
| Package for an air gap | `zarf package create . --signing-key ./cosign.key --signing-key-pass <password> --confirm` |

| Fact | Value |
| --- | --- |
| Template permissions in the caller's `release` job | `contents: read`, `packages: write`, `id-token: write`, `attestations: write`, `artifact-metadata: write` |
| Permissions a called workflow can change | Lower only, never raise |
| Reusable workflow limits | 10 nested levels; 50 unique reusable workflows per workflow file |
| Required reviewers per environment | Up to 6 users or teams; 1 approval needed |
| Environment wait timer | 1 to 43,200 minutes (30 days) |
| SLSA level of artifact attestations | Build Level 2; Build Level 3 when built in an isolated reusable workflow |
| Default predicate type of `gh attestation verify` | `https://slsa.dev/provenance/v1` |
| DORA metrics | Change lead time, deployment frequency, failed deployment recovery time, change fail rate, deployment rework rate |

## Sources

- [Reuse workflows](https://docs.github.com/en/actions/how-tos/reuse-automations/reuse-workflows) and [reusing workflow configurations](https://docs.github.com/en/actions/reference/workflows-and-actions/reusing-workflow-configurations): `workflow_call` inputs, secrets and outputs, references by SHA, tag or branch, permission downgrades, access to private reusable workflows, nesting and count limits.
- [Deployments and environments](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments): required reviewers, prevent self-review, wait timers, deployment branches, environment secrets and plan availability.
- [Artifact attestations](https://docs.github.com/en/actions/concepts/security/artifact-attestations) and [use artifact attestations](https://docs.github.com/en/actions/how-tos/secure-your-work/use-artifact-attestations/use-artifact-attestations): SLSA Build Level 2 and 3 claims, public and private Sigstore instances, image attestation inputs and verification.
- [actions/attest](https://github.com/actions/attest): `subject-name`, `subject-digest`, `push-to-registry` and the required permissions.
- [gh attestation verify](https://cli.github.com/manual/gh_attestation_verify): `--owner`, `--signer-workflow`, `--signer-repo`, `--deny-self-hosted-runners` and the default predicate type.
- [About commit signature verification](https://docs.github.com/en/authentication/managing-commit-signature-verification/about-commit-signature-verification): verified commits created by GitHub Apps through the API.
- [Keeping your actions up to date with Dependabot](https://docs.github.com/en/code-security/dependabot/working-with-dependabot/keeping-your-actions-up-to-date-with-dependabot): updates to actions and reusable workflow references.
- [actions/create-github-app-token](https://github.com/actions/create-github-app-token): `client-id`, `private-key`, `owner`, `repositories` and `permission-contents`.
- [SLSA v1.2 build track basics](https://slsa.dev/spec/v1.2/build-track-basics): what Build Levels 1, 2 and 3 protect against.
- [Sigstore cosign documentation](https://docs.sigstore.dev/cosign/signing/overview/) and [cosign releases](https://github.com/sigstore/cosign/releases): keyless signing, attestations and the v3.1.6 release.
- [Argo CD resource hooks](https://argo-cd.readthedocs.io/en/stable/user-guide/resource_hooks/) and [Argo CD releases](https://github.com/argoproj/argo-cd/releases): PostSync hooks, hook delete policies and the 3.6.6 release.
- [Flux image update guide](https://fluxcd.io/flux/guides/image-update/) and [ImagePolicy reference](https://fluxcd.io/flux/components/image/imagepolicies/): setter markers including `:digest`, digest pinning and `digestReflectionPolicy`.
- [Kargo core concepts](https://docs.kargo.io/user-guide/core-concepts/) and [working with Stages](https://docs.kargo.io/user-guide/how-to-guides/working-with-stages): Warehouses, Freight, Stages, promotion steps and where auto-promotion is enabled.
- [DORA metrics guide](https://dora.dev/guides/dora-metrics/): the five software delivery metrics and their definitions.
- [BuildKit reproducible builds](https://github.com/moby/buildkit/blob/master/docs/build-repro.md): `SOURCE_DATE_EPOCH` and the `rewrite-timestamp` exporter option.
- [Trivy action](https://github.com/aquasecurity/trivy-action) and [Anchore SBOM action](https://github.com/anchore/sbom-action): action inputs used in the template.
- [Zarf documentation](https://docs.zarf.dev): v1beta1 package definitions, package signing and `--verify=always`.
