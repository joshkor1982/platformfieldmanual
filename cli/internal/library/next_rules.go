// SPDX-License-Identifier: Apache-2.0

package library

// NextRule says what to suggest after a command line has run, where the
// usual answer, the next command in the same topic of the same manual, is
// not the best one. This file is data: add a rule here and no code changes.
//
// After is the start of the line that ran, in whole words. The longest After
// that fits wins. Success and Failure are the start of a curated command in
// the library, used after exit status 0 and after any other status. Leave one
// empty to keep the usual answer for that outcome. Manual is the manual to
// look in first, by its slug. Unless skips the rule when the line contains
// that text, for example a dry run that changes nothing.
//
// A target the library does not have is skipped without a word, and
// TestNextRulesExist lists it.
type NextRule struct {
	After, Unless    string
	Success, Failure string
	Manual           string
}

var nextRules = []NextRule{
	// Helm: check a release after changing it, look back after a failure.
	{After: "helm upgrade", Unless: "--dry-run", Success: "helm status", Failure: "helm history", Manual: "helm"},
	{After: "helm install", Unless: "--dry-run", Success: "helm status", Failure: "helm history", Manual: "helm"},
	{After: "helm history", Success: "helm rollback", Manual: "helm"},
	{After: "helm rollback", Success: "helm status", Failure: "helm history", Manual: "helm"},

	{After: "helm repo add", Success: "helm repo update", Manual: "helm"},
	{After: "helm repo update", Success: "helm search repo <keyword> --versions", Manual: "helm"},
	{After: "helm template", Success: "helm lint", Failure: "helm template <release> <repo>/<chart> -f values.yaml --debug", Manual: "helm"},
	{After: "helm lint", Success: "helm upgrade --install <release> <repo>/<chart> -f values.yaml --dry-run=server", Manual: "helm"},
	{After: "helm diff upgrade", Success: "helm upgrade", Manual: "helm"},
	{After: "helm package", Success: "helm push", Manual: "helm"},
	{After: "helm status", Success: "helm test", Failure: "helm history", Manual: "helm"},

	// kubectl: watch a change roll out, undo one that fails, then look closer.
	{After: "kubectl apply", Unless: "--dry-run", Success: "kubectl rollout status deployment/", Manual: "kubernetes"},
	{After: "kubectl rollout restart", Success: "kubectl rollout status deployment/", Manual: "kubernetes"},
	{After: "kubectl rollout undo", Success: "kubectl rollout status deployment/", Manual: "kubernetes"},
	{After: "kubectl rollout status", Success: "kubectl get pods", Failure: "kubectl rollout undo deployment/", Manual: "kubernetes"},
	{After: "kubectl get pods", Success: "kubectl describe pod", Manual: "kubernetes"},
	{After: "kubectl describe pod", Success: "kubectl logs <pod>", Manual: "kubernetes"},
	{After: "kubectl diff -k", Success: "kubectl apply -k", Manual: "kubernetes"},
	{After: "kubectl diff", Success: "kubectl apply", Manual: "kubernetes"},
	{After: "kubectl kustomize", Success: "kubectl diff -k", Manual: "kubernetes"},
	{After: "kubectl set image", Success: "kubectl rollout status deployment/", Manual: "kubernetes"},
	{After: "kubectl logs", Failure: "kubectl logs <pod> --previous", Manual: "kubernetes"},
	{After: "kubectl config use-context", Success: "kubectl config set-context --current", Manual: "kubernetes"},
	{After: "kubectl cordon", Success: "kubectl drain", Manual: "kubernetes"},
	{After: "kubectl drain", Unless: "--dry-run", Failure: "kubectl get pdb", Manual: "kubernetes"},
	{After: "kubectl create job", Success: "kubectl logs job/", Manual: "kubernetes"},
	{After: "kubectl create role", Success: "kubectl create rolebinding", Manual: "kubernetes"},
	{After: "kubectl cluster-info", Failure: "kubectl get --raw '/readyz?verbose'", Manual: "kubernetes"},
	{After: "kubectl delete namespace", Failure: "kubectl get namespace <namespace> -o jsonpath='{.status.conditions}'", Manual: "kubernetes"},

	// Terraform and OpenTofu: validate, save a plan, read it, apply it.
	{After: "terraform init", Success: "terraform validate", Failure: "terraform providers", Manual: "terraform"},
	{After: "terraform validate", Success: "terraform plan -out=release.tfplan", Manual: "terraform"},
	{After: "terraform plan -out=release.tfplan", Success: "terraform show release.tfplan", Failure: "TF_LOG=DEBUG terraform plan", Manual: "terraform"},
	{After: "terraform plan", Success: "terraform apply", Failure: "TF_LOG=DEBUG terraform plan", Manual: "terraform"},
	{After: "terraform show release.tfplan", Success: "terraform apply release.tfplan", Manual: "terraform"},
	{After: "terraform apply", Success: "terraform output", Failure: "terraform state list", Manual: "terraform"},
	{After: "terraform state mv", Success: "terraform plan", Manual: "terraform"},
	{After: "terraform import", Success: "terraform plan", Manual: "terraform"},
	{After: "tofu init", Success: "tofu plan", Manual: "terraform"},
	{After: "tofu plan", Success: "tofu apply", Manual: "terraform"},

	// Docker: run what you built, push what you tagged, read the log of what stopped.
	{After: "docker build", Unless: "--check", Success: "docker run --rm -it <image> sh", Manual: "docker"},
	{After: "docker tag", Success: "docker push", Manual: "docker"},
	{After: "docker push", Failure: "docker login", Manual: "docker"},
	{After: "docker pull", Failure: "docker login", Manual: "docker"},
	{After: "docker run", Failure: "docker ps -a", Manual: "docker"},
	{After: "docker ps -a", Success: "docker logs", Manual: "docker"},
	{After: "docker logs", Success: "docker inspect", Manual: "docker"},
	{After: "docker compose pull", Success: "docker compose up", Manual: "docker"},
	{After: "docker compose up", Success: "docker compose ps", Failure: "docker compose logs", Manual: "docker"},
	{After: "docker compose ps", Success: "docker compose logs", Manual: "docker"},
	{After: "docker buildx create", Success: "docker buildx build", Manual: "docker"},
	{After: "docker buildx build", Success: "docker buildx imagetools", Manual: "docker"},
	{After: "docker save", Success: "sha256sum", Manual: "docker"},
	{After: "docker system df", Success: "docker builder prune", Manual: "docker"},

	// Python: set up the environment, then check what was installed.
	{After: "python3 -m venv", Success: "source .venv/bin/activate", Manual: "python"},
	{After: "source .venv/bin/activate", Success: "python -m pip install --upgrade pip", Manual: "python"},
	{After: "python -m pip install", Success: "python -m pip check", Manual: "python"},
	{After: "python3 -m pip download", Success: "python -m pip install --no-index", Manual: "python"},
	{After: "uv add", Success: "uv sync", Manual: "python"},
	{After: "uvx pytest", Unless: "--lf", Failure: "uvx pytest --lf", Manual: "python"},
	{After: "uvx ruff check", Unless: "--fix", Failure: "uvx ruff check --fix", Manual: "python"},

	// Bash: check a script before running it.
	{After: "bash -n", Success: "shellcheck", Manual: "bash"},
	{After: "shellcheck", Success: "bats", Manual: "bash"},
}
