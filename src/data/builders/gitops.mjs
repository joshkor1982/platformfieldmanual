// The six GitOps Builder stages tell one story about one shop, easy to hard.
// Argo CD deploys the web app from Git, syncs each commit on its own, reads the
// repository after it turns private, and rolls out a new image through a
// commit. Then the shop starts moving to Flux one app at a time: a
// GitRepository fetches the same repository, and a Kustomization applies the
// new api app. web stays with Argo CD, so each workload has one controller.
// Each stage keeps what the one before built, and every part keeps one place on
// the shared board: Git and the terminals outside the fence on the left, the
// registry and CI outside it on the right, and the namespaces argocd,
// flux-system and shop inside it, each in its own `group`.
//
// Every `command`, `stdout` and `err` line was captured in a lab: a kind
// v0.33.0 cluster running Kubernetes v1.37.0, Argo CD v3.6.7 (the argocd CLI
// v3.6.7, logged in through a port forward to localhost:8080), Flux v2.10.2,
// kubectl v1.38.0 and git 2.47.3. Gitea 28.5.0 in a container stood in for the
// Git host git.example.com, over HTTPS with a lab certificate authority, and
// sent Argo CD a webhook on each push. A registry 3.1.4 container stood in for
// registry.example.com, and containerd sent requests for Docker Hub to it too,
// so no request left the lab. The images were small stand-ins built for the
// lab. Commit hashes, timestamps and ages are from one run, with each command
// typed a few seconds after the last. An `err` holds the lines that show the
// mistake when it is the only one, not every line the commands print.

const REPO = 'https://git.example.com/shop/deploy.git';
const SRC_REPO = 'https://git.example.com/shop/web.git';
const SSH_REPO = 'git@git.example.com:shop/deploy.git';
const FLUX_SSH = 'ssh://git@git.example.com/shop/deploy.git';
const IMAGE = 'registry.example.com/web';
// The latest commit on main once the api team added apps/api, from the lab run.
const SHA_API = 'cbc3907';
const is = (ref, want) => (get) => get(ref) === want;
const not = (ref, bad) => (get) => get(ref) !== bad;
const DOCS = {
  argo: { label: 'Argo CD', href: '/docs/argocd/' },
  flux: { label: 'Flux', href: '/docs/flux/' },
  git: { label: 'Git', href: '/docs/git/' },
  secrets: { label: 'Secrets', href: '/docs/secrets/' },
  delivery: { label: 'Delivery Discipline', href: '/docs/delivery_discipline/' },
  images: { label: 'Container Security', href: '/docs/container_security/' },
};

// One place for every part on the shared board.
const AT = {
  repo: { x: 1, y: 1, outside: true },
  laptop: { x: 1, y: 2, outside: true },
  term: { x: 1, y: 3, outside: true },
  app: { x: 2, y: 1, group: 'argocd' },
  secret: { x: 2, y: 2, group: 'argocd' },
  src: { x: 2, y: 3, group: 'flux-system' },
  ks: { x: 3, y: 3, group: 'flux-system' },
  gitsec: { x: 2, y: 4, group: 'flux-system' },
  deploy: { x: 4, y: 1, group: 'shop' },
  old: { x: 4, y: 2, group: 'shop' },
  api: { x: 4, y: 3, group: 'shop' },
  registry: { x: 5, y: 1, outside: true },
  ci: { x: 5, y: 2, outside: true },
};

// ---------- Parts that recur ----------

const TREE = (lines) => `# ${REPO}\n${lines}`;
const repoPart = (yaml) => ({ id: 'repo', kind: 'Repo', name: 'deploy.git', lang: 'Git Tree', ...AT.repo, fixed: true, yaml, options: {} });
const WEB = `# Its file in Git: apps/web/deployment.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: web
spec:
  replicas: 2`;
const deployPart = (yaml = WEB) => ({ id: 'deploy', kind: 'Deployment', name: 'web', ...AT.deploy, fixed: true, yaml, options: {} });
const termPart = (yaml) => ({ id: 'term', kind: 'Terminal', name: 'on-call', lang: 'Shell', ...AT.term, fixed: true, yaml, options: {} });

const APP = `apiVersion: argoproj.io/v1alpha1
kind: Application
metadata:
  name: web
  namespace: argocd
spec:
  project: default
  source:
    repoURL: {{repo}}
    targetRevision: {{rev}}
    path: {{path}}
  destination:
    server: https://kubernetes.default.svc
    namespace: {{ns}}`;
const APP_AUTO = `${APP}
  syncPolicy:
    automated:
      prune: {{prune}}
      selfHeal: {{heal}}`;
const APP_GIVEN = { repo: REPO, rev: 'main', path: 'apps/web', ns: 'shop' };
const AUTO_GIVEN = { ...APP_GIVEN, prune: 'true', heal: 'true' };
const appPart = (extra) => ({ id: 'app', kind: 'Application', name: 'web', icon: 'package', ...AT.app, ...extra });

// ---------- Stage 1: the Application ----------

// argocd app sync fails on any of these, and argocd app get web then shows
// the condition. Argo CD lists the branches first, so a wrong repository or
// revision shows before a wrong path.
const fetchOk = (get) => get('app.repo') === REPO && get('app.rev') === 'main' && get('app.path') === 'apps/web';
const NO_DEPLOY = 'argocd app sync web fails, argocd app get web shows a ComparisonError, and nothing deploys.';
const FETCH_RULES = [
  { uses: ['app.repo', 'app.rev', 'app.path'], test: not('app.repo', SRC_REPO),
    why: (get) => `web.git holds the app's source code, not its manifests, so it has no folder apps/web. ${NO_DEPLOY}${
      get('app.rev') === 'main' && get('app.path') === 'apps/web' ? ' The condition ends: apps/web: app path does not exist.' : ''} The manifests are in deploy.git.`,
    err: [
      "Message:            ComparisonError: Failed to load target state: failed to generate manifest for source 1 of 1: rpc error: code = Unknown desc = apps/web: app path does not exist",
      "{\"level\":\"fatal\",\"msg\":\"Operation has completed with phase: Error\",\"time\":\"2026-12-23T08:10:09Z\"}",
      "CONDITION        MESSAGE                                                                                                                                         LAST TRANSITION",
      "ComparisonError  Failed to load target state: failed to generate manifest for source 1 of 1: rpc error: code = Unknown desc = apps/web: app path does not exist  2026-12-23 08:10:09 +0000 UTC"] },
  { uses: ['app.repo'], test: not('app.repo', SSH_REPO),
    why: `${SSH_REPO} is an SSH address, and Argo CD holds no SSH key for it, so it cannot even list the branches. ${NO_DEPLOY} The repository is open over HTTPS: use its https:// address.`,
    err: [
      "{\"level\":\"fatal\",\"msg\":\"rpc error: code = FailedPrecondition desc = error resolving repo revision: rpc error: code = Unknown desc = failed to list refs: error creating SSH agent: \\\"SSH agent requested but SSH_AUTH_SOCK not-specified\\\"\",\"time\":\"2026-12-23T08:10:09Z\"}",
      "CONDITION        MESSAGE                                                                                                                                                                                                            LAST TRANSITION",
      "ComparisonError  Failed to load target state: failed to generate manifest for source 1 of 1: rpc error: code = Unknown desc = failed to list refs: error creating SSH agent: \"SSH agent requested but SSH_AUTH_SOCK not-specified\"  2026-12-23 08:10:09 +0000 UTC"] },
  { uses: ['app.rev'], test: not('app.rev', 'master'),
    why: `deploy.git has only the branch main. master is a common default branch name, but this repository has no such branch, so Argo CD cannot resolve it to a commit. ${NO_DEPLOY}`,
    err: [
      "{\"level\":\"fatal\",\"msg\":\"rpc error: code = FailedPrecondition desc = error resolving repo revision: rpc error: code = Unknown desc = unable to resolve 'master' to a commit SHA: revision not found\",\"time\":\"2026-12-23T08:10:10Z\"}",
      "CONDITION        MESSAGE                                                                                                                                                                      LAST TRANSITION",
      "ComparisonError  Failed to load target state: failed to generate manifest for source 1 of 1: rpc error: code = Unknown desc = unable to resolve 'master' to a commit SHA: revision not found  2026-12-23 08:10:10 +0000 UTC"] },
  { uses: ['app.rev'], test: not('app.rev', 'production'),
    why: `deploy.git has only the branch main, so Argo CD cannot resolve production to a commit. ${NO_DEPLOY}`,
    err: [
      "{\"level\":\"fatal\",\"msg\":\"rpc error: code = FailedPrecondition desc = error resolving repo revision: rpc error: code = Unknown desc = unable to resolve 'production' to a commit SHA: revision not found\",\"time\":\"2026-12-23T08:10:11Z\"}",
      "CONDITION        MESSAGE                                                                                                                                                                          LAST TRANSITION",
      "ComparisonError  Failed to load target state: failed to generate manifest for source 1 of 1: rpc error: code = Unknown desc = unable to resolve 'production' to a commit SHA: revision not found  2026-12-23 08:10:11 +0000 UTC"] },
  { uses: ['app.path'], test: not('app.path', '/apps/web'),
    why: `path starts at the root of the repository and takes no slash in front: Argo CD refuses an absolute path. ${NO_DEPLOY}`,
    err: [
      "Message:            ComparisonError: Failed to load target state: failed to generate manifest for source 1 of 1: rpc error: code = Unknown desc = /apps/web: app path is absolute",
      "{\"level\":\"fatal\",\"msg\":\"Operation has completed with phase: Error\",\"time\":\"2026-12-23T08:10:11Z\"}",
      "CONDITION        MESSAGE                                                                                                                                       LAST TRANSITION",
      "ComparisonError  Failed to load target state: failed to generate manifest for source 1 of 1: rpc error: code = Unknown desc = /apps/web: app path is absolute  2026-12-23 08:10:11 +0000 UTC"] },
  { uses: ['app.path'], test: not('app.path', 'apps/web/deployment.yaml'),
    why: `path names a folder, and Argo CD applies every manifest in it. A single file is not a folder. ${NO_DEPLOY}`,
    err: [
      "Message:            ComparisonError: Failed to load target state: failed to generate manifest for source 1 of 1: rpc error: code = Unknown desc = apps/web/deployment.yaml: app path is not a directory",
      "{\"level\":\"fatal\",\"msg\":\"Operation has completed with phase: Error\",\"time\":\"2026-12-23T08:10:13Z\"}",
      "CONDITION        MESSAGE                                                                                                                                                             LAST TRANSITION",
      "ComparisonError  Failed to load target state: failed to generate manifest for source 1 of 1: rpc error: code = Unknown desc = apps/web/deployment.yaml: app path is not a directory  2026-12-23 08:10:13 +0000 UTC"] },
  { uses: ['app.path'], test: not('app.path', 'web'),
    why: `deploy.git has no folder web at its root: the manifests are in apps/web. ${NO_DEPLOY}`,
    err: [
      "Message:            ComparisonError: Failed to load target state: failed to generate manifest for source 1 of 1: rpc error: code = Unknown desc = web: app path does not exist",
      "{\"level\":\"fatal\",\"msg\":\"Operation has completed with phase: Error\",\"time\":\"2026-12-23T08:10:12Z\"}",
      "CONDITION        MESSAGE                                                                                                                                    LAST TRANSITION",
      "ComparisonError  Failed to load target state: failed to generate manifest for source 1 of 1: rpc error: code = Unknown desc = web: app path does not exist  2026-12-23 08:10:12 +0000 UTC"] },
];
const NS_USES = ['app.ns', 'app.repo', 'app.rev', 'app.path'];
const nsWhy = (ns, extra) => (get) => (fetchOk(get)
  ? `The manifests carry no namespace, so Argo CD applies them into ${ns}, the destination namespace. The sync succeeds, argocd app get web lists web and its Service in ${ns}, and nothing runs in shop.${extra}`
  : `Once Argo CD can fetch the manifests, it will apply them into ${ns}, not shop, because they carry no namespace.${extra}`);
const NS_RULES = [
  { uses: NS_USES, test: not('app.ns', 'argocd'), why: nsWhy('argocd', ' argocd is where Argo CD itself runs; the Application object lives there, and its workloads do not.'),
    err: [
      "Namespace:          argocd",
      "GROUP  KIND        NAMESPACE  NAME        STATUS  HEALTH   HOOK  MESSAGE",
      "       Service     argocd     web         Synced  Healthy        service/web created",
      "apps   Deployment  argocd     old-worker  Synced  Healthy        deployment.apps/old-worker created",
      "apps   Deployment  argocd     web         Synced  Healthy        deployment.apps/web created"] },
  { uses: NS_USES, test: not('app.ns', 'default'), why: nsWhy('default', ''),
    err: [
      "Namespace:          default",
      "GROUP  KIND        NAMESPACE  NAME        STATUS  HEALTH   HOOK  MESSAGE",
      "       Service     default    web         Synced  Healthy        service/web created",
      "apps   Deployment  default    old-worker  Synced  Healthy        deployment.apps/old-worker created",
      "apps   Deployment  default    web         Synced  Healthy        deployment.apps/web created"] },
];
const fetchLink = (needs) => ({
  id: 'l_fetch', from: 'app', to: 'repo', label: 'fetches', ...(needs ? { needs } : {}),
  ok: 'Argo CD fetches main from deploy.git and finds the manifests in apps/web.', rules: FETCH_RULES });
const applyLink = (ok) => ({ id: 'l_apply', from: 'app', to: 'deploy', label: 'applies', ok, rules: NS_RULES });

// ---------- Stage 2: automated sync ----------

const RETIRE_GIT = 'git rm apps/web/old-worker.yaml';
const RETIRE_KUBECTL = 'kubectl -n shop delete deployment old-worker';
const RETIRE_RULE = { uses: ['laptop.retire', 'app.heal'], test: is('laptop.retire', RETIRE_GIT),
  why: (get) => `kubectl deletes old-worker in the cluster, but its file stays in Git and nothing reaches Git: git commit finds nothing to commit, and git push says Everything up-to-date. ${get('app.heal') === 'true'
    ? 'Self heal sees the cluster differ from Git and creates old-worker again within seconds: argocd app get web lists it as created.'
    : 'With selfHeal false Argo CD leaves it deleted, shows it Missing and the app OutOfSync, and the next sync creates it again from its file.'} Delete the file in Git, and let Argo CD delete the object.`,
  err: [
      "deployment.apps \"old-worker\" deleted from shop namespace",
      "On branch main",
      "Your branch is up to date with 'origin/main'.",
      "nothing to commit, working tree clean",
      "Everything up-to-date",
      "GROUP  KIND        NAMESPACE  NAME        STATUS  HEALTH   HOOK  MESSAGE",
      "apps   Deployment  shop       old-worker  Synced  Healthy        deployment.apps/old-worker created"] };
const PRUNE_RULE = { uses: ['app.prune', 'laptop.retire'], test: is('app.prune', 'true'),
  why: (get) => (get('laptop.retire') === RETIRE_GIT
    ? 'The commit removes the file, and Argo CD shows old-worker OutOfSync and the app OutOfSync. With prune false, automated sync deletes nothing, so old-worker keeps running.'
    : 'With prune false, automated sync never deletes an object whose file leaves Git, so even once you retire old-worker in Git, it keeps running.'),
  err: [
      "Sync Policy:        Automated",
      "Sync Status:        OutOfSync from main (4760dd2)",
      "GROUP  KIND        NAMESPACE  NAME        STATUS     HEALTH   HOOK  MESSAGE",
      "apps   Deployment  shop       old-worker  OutOfSync  Healthy        deployment.apps/old-worker created"] };
const HEAL_RULE = { uses: ['app.heal'], test: is('app.heal', 'true'),
  why: 'Argo CD shows web OutOfSync, but with selfHeal false a change made only in the cluster does not start an automated sync. web stays at 0 replicas until the next commit or a sync by hand.' };
const driftLink = (ok) => ({ id: 'l_drift', from: 'term', to: 'deploy', label: 'must not stick', kind: 'deny', needs: ['app'], ok, rules: [HEAL_RULE] });

// ---------- Stage 3: a private repository ----------

const AUTH_FAIL = [
      "Sync Status:        Unknown",
      "CONDITION        MESSAGE  LAST TRANSITION",
      "ComparisonError  Failed to load target state: failed to generate manifest for source 1 of 1: rpc error: code = Unknown desc = failed to list refs: authentication required: Unauthorized",
      "                 2026-12-23 08:16:07 +0000 UTC"];
const NO_CREDS = 'so it fetches deploy.git with no credentials, the Git server refuses, and the Application shows a ComparisonError: authentication required.';
const CRED_RULES = [
  { uses: ['secret.ns'], test: is('secret.ns', 'argocd'),
    why: (get) => `Argo CD reads repository Secrets only from argocd, its own namespace. It never sees a Secret in ${get('secret.ns')}, ${NO_CREDS}`, err: AUTH_FAIL },
  { uses: ['secret.type'], test: is('secret.type', 'repository'),
    why: (get) => `${get('secret.type') === 'cluster'
      ? 'The label value cluster marks a Secret that describes a cluster Argo CD deploys to, not a repository,'
      : 'Argo CD knows no label value git and treats deploy-repo as a plain Secret,'} ${NO_CREDS}`, err: AUTH_FAIL },
  { uses: ['secret.url'], test: is('secret.url', REPO),
    why: (get) => `The Secret is for ${get('secret.url')}, and the Application fetches ${REPO}. Argo CD matches a repository Secret to an Application by URL, ${NO_CREDS}`, err: AUTH_FAIL },
  { uses: ['secret.passkey'], test: is('secret.passkey', 'password'),
    why: (get) => `For HTTPS, Argo CD reads the token only from the key password and ignores a key named ${get('secret.passkey')}. With a username and no password it has no working credentials, the Git server refuses, and the Application shows a ComparisonError: authentication required.`, err: AUTH_FAIL },
];

// ---------- Stage 4: promote through Git ----------

const onMain = (get) => get('laptop.branch') === 'main';
const later = (get, text) => (onMain(get) ? ` ${text}` : ' This matters once the commit is on main.');
const STALL = 'The new pod stays in ImagePullBackOff, the status of a pod whose image cannot be pulled, kubectl rollout status waits until the progress deadline, 10 minutes, passes and gives up, and the two 1.4.2 pods keep serving.';
const branchRule = (branch, extra, err) => ({ uses: ['laptop.branch'], test: not('laptop.branch', branch),
  why: `git push origin HEAD:${branch} puts your commit on the branch ${branch}, and the Application tracks main. Argo CD sees no new commit on main, so nothing changes: kubectl rollout status has nothing to wait for, and the Deployment still runs 1.4.2.${extra}`,
  err });
const PULL_USES = ['laptop.image', 'laptop.tag', 'laptop.branch'];
const PULL_RULES = [
  { uses: PULL_USES, test: not('laptop.image', 'web'),
    why: (get) => `web names no registry host, so the node asks Docker Hub for its official image library/web, not the shop registry, and there is no such image.${later(get, STALL)} Always write the registry host in the image name.`,
    err: [
      "Waiting for deployment \"web\" rollout to finish: 1 out of 2 new replicas have been updated...",
      "error: deployment \"web\" exceeded its progress deadline",
      "NAME   READY   UP-TO-DATE   AVAILABLE   AGE   CONTAINERS   IMAGES      SELECTOR",
      "web    2/2     1            2           13m   web          web:1.5.0   app=web"] },
  { uses: PULL_USES, test: not('laptop.image', 'registry.example.com/shop/web'),
    why: (get) => `CI pushed the image as ${IMAGE}, at the top of the registry. The registry has no repository shop/web.${later(get, STALL)}`,
    err: [
      "Waiting for deployment \"web\" rollout to finish: 1 out of 2 new replicas have been updated...",
      "error: deployment \"web\" exceeded its progress deadline",
      "NAME   READY   UP-TO-DATE   AVAILABLE   AGE   CONTAINERS   IMAGES                                SELECTOR",
      "web    2/2     1            2           23m   web          registry.example.com/shop/web:1.5.0   app=web"] },
  { uses: PULL_USES, test: not('laptop.tag', 'v1.5.0'),
    why: (get) => `The registry has no tag v1.5.0: CI tagged the release 1.5.0, and a tag is an exact string.${later(get, STALL)}`,
    err: [
      "Waiting for deployment \"web\" rollout to finish: 1 out of 2 new replicas have been updated...",
      "error: deployment \"web\" exceeded its progress deadline",
      "NAME   READY   UP-TO-DATE   AVAILABLE   AGE   CONTAINERS   IMAGES                            SELECTOR",
      "web    2/2     1            2           33m   web          registry.example.com/web:v1.5.0   app=web"] },
  { uses: PULL_USES, test: not('laptop.tag', 'latest'),
    why: (get) => `CI did not move latest, so it still points at the 1.4.2 image.${later(get, 'The rollout succeeds and runs 1.4.2 again under a new name.')} Git now says latest, which tells nobody which version runs, and the next pull of latest may bring a different image.`,
    err: [
      "deployment \"web\" successfully rolled out",
      "NAME   READY   UP-TO-DATE   AVAILABLE   AGE   CONTAINERS   IMAGES                            SELECTOR",
      "web    2/2     2            2           2m    web          registry.example.com/web:latest   app=web"] },
];

// ---------- Stage 5: a Flux GitRepository ----------

const SOURCE = `apiVersion: source.toolkit.fluxcd.io/v1
kind: GitRepository
metadata:
  name: deploy
  namespace: flux-system
spec:
  interval: 1m
  url: {{url}}
  ref:
    branch: {{branch}}
  secretRef:
    name: {{secret}}`;
const SOURCE_GIVEN = { url: REPO, branch: 'main', secret: 'deploy-auth' };
const GITSEC = 'apiVersion: v1\nkind: Secret\nmetadata:\n  name: deploy-auth\n  namespace: flux-system\nstringData:\n  username: ci-reader\n  password: <access token>';
const srcPart = (extra) => ({ id: 'src', kind: 'GitRepository', name: 'deploy', icon: 'repo', ...AT.src, yaml: SOURCE, ...extra });
const gitsecPart = { id: 'gitsec', kind: 'Secret', name: 'deploy-auth', ...AT.gitsec, fixed: true, yaml: GITSEC, options: {} };
// Flux reads the Secret first, then sets up the transport the URL asks for,
// then looks for the branch.
const secretFound = (get) => get('src.secret') === 'deploy-auth';
const AUTH_RULES = [
  { uses: ['src.secret'], test: not('src.secret', 'deploy-repo'),
    why: 'A GitRepository reads its Secret only from its own namespace, flux-system. deploy-repo is the Secret Argo CD reads, and it lives in argocd, so Flux finds no Secret by that name and the GitRepository is not Ready.',
    err: [
      "NAME  \tREVISION\tSUSPENDED\tREADY\tMESSAGE                                                                                                                         ",
      "deploy\t        \tFalse    \tFalse\tfailed to get secret 'flux-system/deploy-repo': failed to get secret 'flux-system/deploy-repo': secrets \"deploy-repo\" not found\t"] },
  { uses: ['src.secret'], test: not('src.secret', 'ci-reader'),
    why: 'ci-reader is the username inside deploy-auth, not a Secret. Flux finds no Secret named ci-reader in flux-system, so the GitRepository is not Ready.',
    err: [
      "NAME  \tREVISION\tSUSPENDED\tREADY\tMESSAGE                                                                                                                   ",
      "deploy\t        \tFalse    \tFalse\tfailed to get secret 'flux-system/ci-reader': failed to get secret 'flux-system/ci-reader': secrets \"ci-reader\" not found\t"] },
];
const SRC_USES = ['src.url', 'src.branch', 'src.secret'];
const FETCH_SRC_RULES = [
  { uses: SRC_USES, test: not('src.url', FLUX_SSH),
    why: (get) => `With an ssh:// URL Flux connects over SSH, which needs a private key, identity, in the Secret. deploy-auth holds a username and password for HTTPS.${secretFound(get) ? ' The GitRepository is not Ready: \'identity\' is required.' : ' Once Flux finds the Secret, it will refuse it for SSH.'}`,
    err: [
      "NAME  \tREVISION\tSUSPENDED\tREADY\tMESSAGE                                                                                       ",
      "deploy\t        \tFalse    \tFalse\tfailed to configure authentication options: invalid 'ssh' auth option: 'identity' is required\t"] },
  { uses: SRC_USES, test: not('src.url', SRC_REPO),
    why: (get) => `web.git holds the app's source code, not its manifests.${secretFound(get) && get('src.branch') === 'main'
      ? ' Flux fetches it without complaint, because it is a real repository with a branch main: the GitRepository is Ready, but its revision is a commit of web.git, not the latest commit of deploy.git, and the Kustomization in the next stage would find no apps folder in it.'
      : ' Even once the fetch works, the Kustomization in the next stage would find no apps folder in it.'}`,
    err: [
      "NAME  \tREVISION          \tSUSPENDED\tREADY\tMESSAGE                                           ",
      "deploy\tmain@sha1:ae4a5b25\tFalse    \tTrue \tstored artifact for revision 'main@sha1:ae4a5b25'\t"] },
  { uses: SRC_USES, test: not('src.branch', 'master'),
    why: (get) => `deploy.git has only the branch main; master is a common default name, but not this repository's.${secretFound(get) ? ' The clone finds no refs/heads/master, and the GitRepository is not Ready.' : ' Once Flux finds the Secret, the clone will find no refs/heads/master.'}`,
    err: [
      "NAME  \tREVISION\tSUSPENDED\tREADY\tMESSAGE                                                                                                                                            ",
      "deploy\t        \tFalse    \tFalse\tfailed to checkout and determine revision: unable to clone 'https://git.example.com/shop/deploy.git': couldn't find remote ref \"refs/heads/master\"\t"] },
  { uses: SRC_USES, test: not('src.branch', 'production'),
    why: (get) => `deploy.git has only the branch main.${secretFound(get) ? ' The clone finds no refs/heads/production, and the GitRepository is not Ready.' : ' Once Flux finds the Secret, the clone will find no refs/heads/production.'}`,
    err: [
      "NAME  \tREVISION\tSUSPENDED\tREADY\tMESSAGE                                                                                                                                                ",
      "deploy\t        \tFalse    \tFalse\tfailed to checkout and determine revision: unable to clone 'https://git.example.com/shop/deploy.git': couldn't find remote ref \"refs/heads/production\"\t"] },
];

// ---------- Stage 6: a Flux Kustomization ----------

const KUSTOMIZATION = `apiVersion: kustomize.toolkit.fluxcd.io/v1
kind: Kustomization
metadata:
  name: api
  namespace: flux-system
spec:
  interval: 10m
  sourceRef:
    kind: {{kind}}
    name: {{source}}
  path: {{path}}
  prune: true
  targetNamespace: {{tns}}`;
// The Kustomization looks for its source first; without the source's
// artifact it reads no folder and applies nothing.
const KIND_RULES = [
  { uses: ['ks.kind'], test: not('ks.kind', 'HelmRepository'),
    why: 'The API server rejects the Kustomization: sourceRef.kind takes a source of manifests, an OCIRepository, a GitRepository, a Bucket or an ExternalArtifact. A HelmRepository lists charts for a HelmRelease. With no Kustomization, nothing applies, and there is no api in shop.',
    err: [
      "The Kustomization \"api\" is invalid: ",
      "* spec.sourceRef.kind: Unsupported value: \"HelmRepository\": supported values: \"OCIRepository\", \"GitRepository\", \"Bucket\", \"ExternalArtifact\"",
      "* <nil>: Invalid value: null: some validation rules were not checked because the object was invalid; correct the existing errors to complete validation",
      "✗ Kustomization object 'api' not found in \"flux-system\" namespace",
      "Error from server (NotFound): deployments.apps \"api\" not found"] },
  { uses: ['ks.kind', 'ks.source'], test: not('ks.kind', 'OCIRepository'),
    why: (get) => `No OCIRepository named ${get('ks.source')} exists in flux-system, so the Kustomization is not Ready and applies nothing. The source from the last stage is a GitRepository.`,
    err: [
      "NAME\tREVISION\tSUSPENDED\tREADY\tMESSAGE                                                   ",
      "api \t        \tFalse    \tFalse\tOCIRepository.source.toolkit.fluxcd.io \"deploy\" not found\t",
      "Error from server (NotFound): deployments.apps \"api\" not found"] },
  { uses: ['ks.source'], test: not('ks.source', 'deploy-auth'),
    why: 'No GitRepository named deploy-auth exists: deploy-auth is the Secret the GitRepository reads. The Kustomization is not Ready and applies nothing.',
    err: [
      "NAME\tREVISION\tSUSPENDED\tREADY\tMESSAGE                                                        ",
      "api \t        \tFalse    \tFalse\tGitRepository.source.toolkit.fluxcd.io \"deploy-auth\" not found\t",
      "Error from server (NotFound): deployments.apps \"api\" not found"] },
  { uses: ['ks.source'], test: not('ks.source', 'api'),
    why: 'No GitRepository named api exists: api is the Kustomization itself and the app it applies, and the source is deploy. The Kustomization is not Ready and applies nothing.',
    err: [
      "NAME\tREVISION\tSUSPENDED\tREADY\tMESSAGE                                                ",
      "api \t        \tFalse    \tFalse\tGitRepository.source.toolkit.fluxcd.io \"api\" not found\t",
      "Error from server (NotFound): deployments.apps \"api\" not found"] },
];
const sourced = (get) => get('ks.kind') === 'GitRepository' && get('ks.source') === 'deploy';
const KS_USES = ['ks.path', 'ks.tns', 'ks.kind', 'ks.source'];
const tnsWhy = (tns, extra) => (get) => (sourced(get) && get('ks.path') === './apps/api'
  ? `targetNamespace puts every object the Kustomization applies into ${tns}. The Kustomization is Ready, api runs in ${tns} instead of shop, and kubectl finds no api in shop.${extra}`
  : `Once the Kustomization applies apps/api, targetNamespace will put it into ${tns}, not shop.${extra}`);
const KAPPLY_RULES = [
  { uses: KS_USES, test: not('ks.path', './api'),
    why: (get) => `deploy.git has no folder api at its root: the api manifests are in ./apps/api.${sourced(get) ? ' The Kustomization is not Ready, kustomization path not found, and applies nothing.' : ' Once the Kustomization finds its source, it will find no such folder.'}`,
    err: [
      "NAME\tREVISION\tSUSPENDED\tREADY\tMESSAGE                                                                                         ",
      "api \t        \tFalse    \tFalse\tkustomization path not found: stat /tmp/kustomization-2185496961/api: no such file or directory\t",
      "Error from server (NotFound): deployments.apps \"api\" not found"] },
  { uses: KS_USES, test: not('ks.path', './apps/web'),
    why: (get) => {
      const lead = './apps/web is the folder Argo CD syncs, and api never appears.';
      if (!sourced(get)) return `${lead} Once the Kustomization finds its source, Flux would apply web, which Argo CD already owns.`;
      if (get('ks.tns') !== 'shop') return `${lead} The Kustomization is Ready, and Flux runs a second copy of web and its Service in ${get('ks.tns')}.`;
      return `${lead} The Kustomization is Ready, and Flux applies web and its Service in shop on top of Argo CD's: both controllers now claim web, and argocd app get web still shows Synced, so nobody notices. In the lab, deleting this Kustomization later made Flux prune web and its Service, and Argo CD created them again from nothing, with new pods. Give each workload one controller.`;
    },
    err: [
      "NAME\tREVISION          \tSUSPENDED\tREADY\tMESSAGE                              ",
      "api \tmain@sha1:cbc3907e\tFalse    \tTrue \tApplied revision: main@sha1:cbc3907e\t",
      "Error from server (NotFound): deployments.apps \"api\" not found"] },
  { uses: KS_USES, test: not('ks.tns', 'flux-system'), why: tnsWhy('flux-system', ' flux-system is where the Flux controllers run, not where apps go.'),
    err: [
      "NAME\tREVISION          \tSUSPENDED\tREADY\tMESSAGE                              ",
      "api \tmain@sha1:cbc3907e\tFalse    \tTrue \tApplied revision: main@sha1:cbc3907e\t",
      "Error from server (NotFound): deployments.apps \"api\" not found"] },
  { uses: KS_USES, test: not('ks.tns', 'default'), why: tnsWhy('default', ''),
    err: [
      "NAME\tREVISION          \tSUSPENDED\tREADY\tMESSAGE                              ",
      "api \tmain@sha1:cbc3907e\tFalse    \tTrue \tApplied revision: main@sha1:cbc3907e\t",
      "Error from server (NotFound): deployments.apps \"api\" not found"] },
];

// ---------- The six stages ----------

export const SCENARIOS = [
  {
    key: 'application',
    title: 'Point an Application at Your Manifests',
    goal: 'Argo CD deploys the web app from Git into the namespace shop.',
    story: 'GitOps keeps what a cluster should run in Git, as manifests, the YAML files that describe Kubernetes objects. A controller inside the cluster pulls them and applies them; nothing outside pushes changes in. Argo CD is such a controller. An Application tells it which repository to fetch (repoURL), which branch or tag (targetRevision), which folder holds the manifests (path), and which namespace they go into (destination). Get one of those wrong and nothing deploys. This board grows over six stages into the whole path from a commit to running pods.',
    facts: [`The manifests live in ${REPO}, on the branch main, in the folder apps/web. The repository is public over HTTPS, and Argo CD holds no SSH key for it.`,
      `The app's source code, its Dockerfile and HTML, lives in a different repository, ${SRC_REPO}.`,
      'path names a folder, counted from the root of the repository with no slash in front. Argo CD applies every manifest in that folder.',
      'The manifests carry no namespace, so Argo CD puts them in the destination namespace. The web app belongs in shop, which already exists. Argo CD itself runs in argocd.',
      'A sync is one run in which Argo CD applies the manifests to the cluster. This Application has no sync policy, so nothing deploys until you run argocd app sync web.',
      'argocd app get web shows the result: Sync Status says Synced when the cluster matches Git and OutOfSync when it does not, and Health Status says whether the workloads run. When Argo CD cannot read the manifests from Git, it shows a ComparisonError condition with the reason.',
      'You are logged in to Argo CD v3.6 with argocd login, through a port forward to localhost:8080.'],
    success: 'Sync Status: Synced to main. Health Status: Healthy. Argo CD deployed web, its Service and old-worker into shop.',
    learn: [DOCS.argo, DOCS.git],
    verb: 'Sync App', output: 'argocd Output', zone: 'Cluster',
    parts: [
      repoPart(TREE('# Branch: main, the only branch.\napps/\n  web/\n    deployment.yaml\n    old-worker.yaml\n    service.yaml\nREADME.md')),
      appPart({ yaml: APP, options: { repo: [REPO, SRC_REPO, SSH_REPO], rev: ['main', 'master', 'production'],
        path: ['apps/web', '/apps/web', 'web', 'apps/web/deployment.yaml'], ns: ['shop', 'argocd', 'default'] } }),
      deployPart(),
    ],
    links: [fetchLink(), applyLink('Argo CD applies the web manifests into shop.')],
    route: ['l_fetch', 'l_apply'],
    solution: { 'app.repo': REPO, 'app.rev': 'main', 'app.path': 'apps/web', 'app.ns': 'shop' },
    command: 'kubectl apply -f web-app.yaml\nargocd app sync web\nargocd app get web',
    stdout: [
      "application.argoproj.io/web created",
      "TIMESTAMP                  GROUP        KIND   NAMESPACE                  NAME    STATUS    HEALTH        HOOK  MESSAGE",
      "2026-12-23T08:51:21+00:00            Service        shop                   web  OutOfSync  Missing              ",
      "2026-12-23T08:51:21+00:00   apps  Deployment        shop            old-worker  OutOfSync  Missing              ",
      "2026-12-23T08:51:21+00:00   apps  Deployment        shop                   web  OutOfSync  Missing              ",
      "2026-12-23T08:51:21+00:00            Service        shop                   web  OutOfSync  Missing              service/web created",
      "2026-12-23T08:51:21+00:00   apps  Deployment        shop                   web  OutOfSync  Missing              deployment.apps/web created",
      "2026-12-23T08:51:21+00:00   apps  Deployment        shop            old-worker  OutOfSync  Missing              deployment.apps/old-worker created",
      "",
      "Name:               argocd/web",
      "Project:            default",
      "Server:             https://kubernetes.default.svc",
      "Namespace:          shop",
      "URL:                https://localhost:8080/applications/web",
      "Source:",
      "- Repo:             https://git.example.com/shop/deploy.git",
      "  Target:           main",
      "  Path:             apps/web",
      "SyncWindow:         Sync Allowed",
      "Sync Policy:        Manual",
      "Sync Status:        Synced to main (ebd2505)",
      "Health Status:      Progressing",
      "",
      "Operation:          Sync",
      "Sync Revision:      ebd25057edf45f7633c73060c83dc32400c8d5b4",
      "Phase:              Succeeded",
      "Start:              2026-12-23 08:51:21 +0000 UTC",
      "Finished:           2026-12-23 08:51:21 +0000 UTC",
      "Duration:           0s",
      "Message:            successfully synced (all tasks run)",
      "",
      "GROUP  KIND        NAMESPACE  NAME        STATUS  HEALTH       HOOK  MESSAGE",
      "       Service     shop       web         Synced  Healthy            service/web created",
      "apps   Deployment  shop       web         Synced  Progressing        deployment.apps/web created",
      "apps   Deployment  shop       old-worker  Synced  Progressing        deployment.apps/old-worker created",
      "Name:               argocd/web",
      "Project:            default",
      "Server:             https://kubernetes.default.svc",
      "Namespace:          shop",
      "URL:                https://localhost:8080/applications/web",
      "Source:",
      "- Repo:             https://git.example.com/shop/deploy.git",
      "  Target:           main",
      "  Path:             apps/web",
      "SyncWindow:         Sync Allowed",
      "Sync Policy:        Manual",
      "Sync Status:        Synced to main (ebd2505)",
      "Health Status:      Healthy",
      "",
      "GROUP  KIND        NAMESPACE  NAME        STATUS  HEALTH   HOOK  MESSAGE",
      "       Service     shop       web         Synced  Healthy        service/web created",
      "apps   Deployment  shop       web         Synced  Healthy        deployment.apps/web created",
      "apps   Deployment  shop       old-worker  Synced  Healthy        deployment.apps/old-worker created"],
  },
  {
    key: 'auto_sync',
    title: 'Sync Every Commit on Its Own',
    goal: 'A push to main deploys by itself, a file deleted from Git deletes its workload, and a hand edit gets undone.',
    story: 'Running argocd app sync by hand means the cluster runs whatever someone last remembered to sync. An automated sync policy makes Argo CD apply each new commit on main by itself. Two switches decide what else it does: prune deletes the objects whose files are gone from Git, and selfHeal undoes changes made only in the cluster. Git is the source of truth, so you retire a workload by deleting its file, not the object.',
    facts: ['old-worker, a batch worker the team no longer needs, runs from apps/web/old-worker.yaml. It must go away and stay gone.',
      'Later someone on call scales web to 0 with kubectl. Git says 2 replicas, and Git must win.',
      'With an automated sync policy and prune and selfHeal off, the defaults, Argo CD applies new commits but deletes nothing and ignores changes made only in the cluster.',
      'git rm deletes a file and stages the deletion for the next commit.',
      'The Git server sends Argo CD a webhook, a notice over HTTPS, on each push, so Argo CD syncs within seconds instead of at its next check of Git, about every three minutes.',
      'In argocd app get web, Pruned means Argo CD deleted the object, and Missing means Git has it and the cluster does not.'],
    success: 'Synced to main. Argo CD applied the new commit by itself and pruned old-worker, and it keeps web at 2 replicas.',
    learn: [DOCS.argo, DOCS.delivery],
    verb: 'Push Commit', output: 'argocd Output', zone: 'Cluster',
    parts: [
      repoPart(TREE('# The commit you push deletes\n# apps/web/old-worker.yaml.\napps/\n  web/\n    deployment.yaml\n    old-worker.yaml\n    service.yaml\nREADME.md')),
      { id: 'laptop', kind: 'Terminal', name: 'your laptop', lang: 'Shell', ...AT.laptop, fixed: true,
        yaml: `# In your clone of deploy.git, on main.\n$ {{retire}}\n$ git commit -m "Retire old-worker"\n$ git push origin main`,
        options: { retire: [RETIRE_GIT, RETIRE_KUBECTL] } },
      appPart({ yaml: APP_AUTO, given: APP_GIVEN, options: { prune: ['true', 'false'], heal: ['true', 'false'] } }),
      deployPart(),
      { id: 'old', kind: 'Deployment', name: 'old-worker', ...AT.old, fixed: true,
        yaml: '# Deployed by the sync in stage 1.\n# Its file: apps/web/old-worker.yaml\napiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: old-worker', options: {} },
      termPart('# A change made in the cluster, not in Git.\nkubectl -n shop scale deployment web --replicas=0'),
    ],
    links: [
      { id: 'l_push', from: 'laptop', to: 'repo', label: 'pushes',
        ok: 'The commit that deletes old-worker.yaml lands on main.', rules: [RETIRE_RULE] },
      fetchLink(),
      applyLink('Argo CD applies each new commit on main by itself.'),
      { id: 'l_prune', from: 'app', to: 'old', label: 'prunes',
        ok: 'Argo CD deletes old-worker, because its file is gone from Git.', rules: [PRUNE_RULE] },
      driftLink('Self heal sees the live web differ from Git and syncs it back within seconds: web is back to 2 replicas.'),
    ],
    route: ['l_push', 'l_fetch', 'l_apply', 'l_prune'],
    solution: { 'laptop.retire': RETIRE_GIT, 'app.prune': 'true', 'app.heal': 'true' },
    command: `kubectl apply -f web-app.yaml\n{{laptop.retire}}\ngit commit -m "Retire old-worker"\ngit push origin main\nargocd app get web`,
    stdout: [
      "application.argoproj.io/web configured",
      "rm 'apps/web/old-worker.yaml'",
      "[main b4f3f06] Retire old-worker",
      " 1 file changed, 17 deletions(-)",
      " delete mode 100644 apps/web/old-worker.yaml",
      "To https://git.example.com/shop/deploy.git",
      "   ebd2505..b4f3f06  main -> main",
      "Name:               argocd/web",
      "Project:            default",
      "Server:             https://kubernetes.default.svc",
      "Namespace:          shop",
      "URL:                https://localhost:8080/applications/web",
      "Source:",
      "- Repo:             https://git.example.com/shop/deploy.git",
      "  Target:           main",
      "  Path:             apps/web",
      "SyncWindow:         Sync Allowed",
      "Sync Policy:        Automated (Prune)",
      "Sync Status:        Synced to main (b4f3f06)",
      "Health Status:      Healthy",
      "",
      "GROUP  KIND        NAMESPACE  NAME        STATUS     HEALTH   HOOK  MESSAGE",
      "apps   Deployment  shop       old-worker  Succeeded  Pruned         pruned",
      "       Service     shop       web         Synced     Healthy        ",
      "apps   Deployment  shop       web         Synced     Healthy        "],
  },
  {
    key: 'private_repo',
    title: 'Read From a Private Repository',
    goal: 'Argo CD fetches the manifests from deploy.git after it turns private.',
    story: 'The team makes deploy.git private, and Argo CD now shows a ComparisonError: authentication required. Argo CD does not take credentials from the Application. It looks for a repository Secret in its own namespace whose url matches the Application\'s repoURL, and it uses that Secret\'s username and password when it fetches. A Secret is the Kubernetes object that holds credentials; stringData takes plain text, and the API server stores it encoded.',
    facts: ['A clone of deploy.git now needs the username ci-reader and its access token, a password the Git server issues for one purpose, here reading deploy.git.',
      'Argo CD runs in the namespace argocd. It reads repository Secrets only from there.',
      'Argo CD finds a repository Secret by its label, a key and value on the object: argocd.argoproj.io/secret-type: repository. A Secret holds the credentials for one repository, matched by its url.',
      'For HTTPS, Argo CD reads the keys username and password. An access token goes in password.',
      'argocd app get web --hard-refresh makes Argo CD fetch from Git and render the manifests again now, ignoring its cache, and then prints the result.',
      'The Application is the one you built, with automated sync.'],
    success: 'Synced to main and Healthy. Argo CD fetches the private repository with the Secret deploy-repo.',
    learn: [DOCS.argo, DOCS.secrets],
    verb: 'Apply Secret', output: 'argocd Output', zone: 'Cluster',
    parts: [
      repoPart(TREE('# Private: a clone needs a username\n# and an access token.\napps/\n  web/\n    deployment.yaml\n    service.yaml\nREADME.md')),
      appPart({ fixed: true, yaml: APP_AUTO, given: AUTO_GIVEN, options: {} }),
      { id: 'secret', kind: 'Secret', name: 'deploy-repo', ...AT.secret,
        yaml: 'apiVersion: v1\nkind: Secret\nmetadata:\n  name: deploy-repo\n  namespace: {{ns}}\n  labels:\n    argocd.argoproj.io/secret-type: {{type}}\nstringData:\n  type: git\n  url: {{url}}\n  username: ci-reader\n  {{passkey}}: <access token>',
        options: { ns: ['argocd', 'shop', 'default'], type: ['repository', 'cluster', 'git'],
          url: [REPO, SRC_REPO, SSH_REPO], passkey: ['password', 'token', 'accessToken'] } },
      deployPart(),
    ],
    links: [
      { id: 'l_cred', from: 'app', to: 'secret', label: 'credentials', kind: 'ref',
        ok: 'Argo CD finds the repository Secret for deploy.git and reads the username and token.', rules: CRED_RULES },
      fetchLink(['secret']),
      applyLink('Argo CD applies the manifests from the private repository into shop.'),
    ],
    route: ['l_cred', 'l_fetch', 'l_apply'],
    solution: { 'secret.ns': 'argocd', 'secret.type': 'repository', 'secret.url': REPO, 'secret.passkey': 'password' },
    command: 'kubectl apply -f deploy-repo.yaml\nargocd app get web --hard-refresh',
    stdout: [
      "secret/deploy-repo created",
      "Name:               argocd/web",
      "Project:            default",
      "Server:             https://kubernetes.default.svc",
      "Namespace:          shop",
      "URL:                https://localhost:8080/applications/web",
      "Source:",
      "- Repo:             https://git.example.com/shop/deploy.git",
      "  Target:           main",
      "  Path:             apps/web",
      "SyncWindow:         Sync Allowed",
      "Sync Policy:        Automated (Prune)",
      "Sync Status:        Synced to main (b4f3f06)",
      "Health Status:      Healthy",
      "",
      "GROUP  KIND        NAMESPACE  NAME  STATUS  HEALTH   HOOK  MESSAGE",
      "apps   Deployment  shop       web   Synced  Healthy        deployment.apps/web configured",
      "       Service     shop       web   Synced  Healthy        "],
  },
  {
    key: 'promote',
    title: 'Promote a New Image Through Git',
    goal: 'The web pods run 1.5.0, because main says so.',
    story: 'CI, the pipeline that builds and tests each commit of web.git, builds the image and pushes it to the registry, and that changes nothing in the cluster. The cluster changes when the manifest on main names the new tag, the label that picks one image in a registry repository. You set the image line in apps/web/deployment.yaml in your editor, commit, and push; Argo CD applies the commit, and the Deployment rolls the pods over to the new image.',
    facts: [`CI pushed ${IMAGE}:1.5.0. It did not move latest, which still points at the same image as 1.4.2.`,
      `apps/web/deployment.yaml on main names ${IMAGE}:1.4.2 today. The Application tracks main.`,
      'An image name with no registry host means Docker Hub, not your registry.',
      'git push origin HEAD:<branch> pushes the commit you are on to that branch of deploy.git, and creates the branch if it is new.',
      'The team rule: the cluster runs what main says. A rollback is a commit, not a kubectl edit, and self heal undoes a kubectl edit.',
      'kubectl rollout status waits until the new pods are ready, or until the progress deadline, 10 minutes, passes. kubectl get deployment -o wide shows the image the Deployment runs.'],
    success: `The web pods run ${IMAGE}:1.5.0. Argo CD applied the commit on main, and the rollout finished.`,
    learn: [DOCS.argo, DOCS.delivery, DOCS.images],
    verb: 'Push Commit', output: 'kubectl Output', zone: 'Cluster',
    parts: [
      { id: 'laptop', kind: 'Terminal', name: 'your laptop', lang: 'Shell', ...AT.laptop, fixed: true,
        yaml: '# In your clone of deploy.git, on main.\n# You set the image line in\n# apps/web/deployment.yaml to:\n#   image: {{image}}:{{tag}}\n$ git commit -am "Promote web to 1.5.0"\n$ git push origin HEAD:{{branch}}',
        options: { image: [IMAGE, 'web', 'registry.example.com/shop/web'], tag: ['1.5.0', 'latest', 'v1.5.0'],
          branch: ['main', 'release', 'promote-1.5.0'] } },
      repoPart(TREE('# Branch: main, the only branch.\napps/\n  web/\n    deployment.yaml\n    service.yaml\nREADME.md')),
      appPart({ fixed: true, yaml: APP_AUTO, given: AUTO_GIVEN, options: {} }),
      deployPart(`# Live in shop, managed by Argo CD.\n# Its file in Git: apps/web/deployment.yaml\napiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: web\nspec:\n  replicas: 2\n  # The image comes from Git.`),
      termPart(`# A rollback by hand, outside Git:\nkubectl -n shop edit deployment web\n# sets image to ${IMAGE}:1.4.2`),
      { id: 'registry', kind: 'Registry', name: 'registry.example.com', lang: 'Text', ...AT.registry,
        yaml: `# ${IMAGE}\n1.4.2    # running now\n1.5.0    # pushed by CI\nlatest   # same image as 1.4.2`, options: {} },
      { id: 'ci', kind: 'Pipeline', name: 'web CI', lang: 'CI Log', ...AT.ci, fixed: true,
        yaml: `# CI run for web.git\ndocker build -t ${IMAGE}:1.5.0 .\ndocker push ${IMAGE}:1.5.0`, options: {} },
    ],
    links: [
      { id: 'l_ci', from: 'ci', to: 'registry', label: 'pushes 1.5.0',
        ok: 'CI pushes the tag 1.5.0 to the registry. The cluster does not notice, and it should not.', rules: [] },
      { id: 'l_push', from: 'laptop', to: 'repo', label: 'pushes',
        ok: 'The commit lands on main, the branch the Application tracks.',
        rules: [branchRule('release', '', [
      "To https://git.example.com/shop/deploy.git",
      " * [new branch]      HEAD -> release",
      "deployment \"web\" successfully rolled out",
      "NAME   READY   UP-TO-DATE   AVAILABLE   AGE     CONTAINERS   IMAGES                           SELECTOR",
      "web    2/2     2            2           2m12s   web          registry.example.com/web:1.4.2   app=web"]),
          branchRule('promote-1.5.0', ' A branch for a pull request deploys only once someone merges it into main.', [
      "To https://git.example.com/shop/deploy.git",
      " * [new branch]      HEAD -> promote-1.5.0",
      "deployment \"web\" successfully rolled out",
      "NAME   READY   UP-TO-DATE   AVAILABLE   AGE     CONTAINERS   IMAGES                           SELECTOR",
      "web    2/2     2            2           2m24s   web          registry.example.com/web:1.4.2   app=web"])] },
      fetchLink(),
      applyLink('Argo CD sees the new commit on main and applies the new image to web.'),
      { id: 'l_pull', from: 'deploy', to: 'registry', label: 'pulls', needs: ['laptop'],
        ok: `The new pods pull ${IMAGE}:1.5.0 and the rollout completes.`, rules: PULL_RULES },
      driftLink('A kubectl edit does not stick: self heal puts back the image Git names within seconds.'),
    ],
    route: ['l_ci', 'l_push', 'l_fetch', 'l_apply', 'l_pull'],
    solution: { 'laptop.image': IMAGE, 'laptop.tag': '1.5.0', 'laptop.branch': 'main' },
    command: 'git commit -am "Promote web to 1.5.0"\ngit push origin HEAD:{{laptop.branch}}\nkubectl -n shop rollout status deployment/web\nkubectl -n shop get deployment web -o wide',
    stdout: [
      "[main 987c3f1] Promote web to 1.5.0",
      " 1 file changed, 1 insertion(+), 1 deletion(-)",
      "To https://git.example.com/shop/deploy.git",
      "   b4f3f06..987c3f1  HEAD -> main",
      "deployment \"web\" successfully rolled out",
      "NAME   READY   UP-TO-DATE   AVAILABLE   AGE   CONTAINERS   IMAGES                           SELECTOR",
      "web    2/2     2            2           40s   web          registry.example.com/web:1.5.0   app=web"],
  },
  {
    key: 'flux_source',
    title: 'Fetch the Repository With a Flux GitRepository',
    goal: 'Flux fetches main from deploy.git and keeps a copy in the cluster, ready to apply.',
    story: 'The shop is moving from Argo CD to Flux one app at a time, and new apps start in Flux. web stays with Argo CD until its turn, so each workload keeps one controller. Flux splits the job in two: a GitRepository fetches a branch on an interval and stores it as an artifact, a packed copy of the files that other Flux objects read, and a Kustomization, in the next stage, applies one folder of it.',
    facts: ['Flux v2.10 runs in the namespace flux-system, and the GitRepository lives there too. The source-controller is the Flux controller that fetches sources.',
      `The api team added the folder apps/api to deploy.git. The latest commit on main is ${SHA_API}.`,
      'A GitRepository reads its secretRef only from its own namespace. The Secret deploy-auth in flux-system holds the username ci-reader and its token as password. deploy-repo, the Secret Argo CD reads, is in argocd.',
      'Flux connects over SSH for an ssh:// URL, which needs a private key, identity, in the Secret, and over HTTPS for an https:// URL, which takes a username and password.',
      `The app's source code lives in ${SRC_REPO}, and the manifests in deploy.git. deploy.git has only the branch main.`,
      'flux get sources git deploy shows READY True and the commit Flux fetched, or the reason it failed.'],
    success: 'READY True: Flux fetched main from deploy.git and stored it as an artifact in the cluster.',
    learn: [DOCS.flux, DOCS.secrets],
    verb: 'Apply Source', output: 'flux Output', zone: 'Cluster',
    parts: [
      repoPart(TREE('# Private. Branch: main, the only branch.\napps/\n  api/\n    deployment.yaml\n    service.yaml\n  web/\n    deployment.yaml\n    service.yaml\nREADME.md')),
      srcPart({ options: { url: [REPO, FLUX_SSH, SRC_REPO], branch: ['main', 'master', 'production'], secret: ['deploy-auth', 'deploy-repo', 'ci-reader'] } }),
      gitsecPart,
    ],
    links: [
      { id: 'l_auth', from: 'src', to: 'gitsec', label: 'secretRef', kind: 'ref',
        ok: 'The GitRepository reads the username and token from deploy-auth in its own namespace.', rules: AUTH_RULES },
      { id: 'l_src', from: 'src', to: 'repo', label: 'fetches', needs: ['gitsec'],
        ok: 'The source-controller fetches main from deploy.git every minute and stores it as an artifact.', rules: FETCH_SRC_RULES },
    ],
    route: ['l_auth', 'l_src'],
    solution: { 'src.url': REPO, 'src.branch': 'main', 'src.secret': 'deploy-auth' },
    command: 'kubectl apply -f deploy-source.yaml\nflux get sources git deploy',
    stdout: [
      "gitrepository.source.toolkit.fluxcd.io/deploy created",
      "NAME  \tREVISION          \tSUSPENDED\tREADY\tMESSAGE                                           ",
      "deploy\tmain@sha1:cbc3907e\tFalse    \tTrue \tstored artifact for revision 'main@sha1:cbc3907e'\t"],
  },
  {
    key: 'flux_kustomization',
    title: 'Apply the New App With a Flux Kustomization',
    goal: 'Flux applies apps/api from deploy.git into the namespace shop, and web stays with Argo CD.',
    story: 'A Kustomization tells Flux what to apply from a source: sourceRef names the source by kind and name, path picks the folder, and targetNamespace puts every object into one namespace. prune: true deletes what leaves Git, as Argo CD\'s prune does. On each interval the Kustomization reads the source\'s newest artifact and applies it.',
    facts: ['Flux\'s Kustomization is an object in the cluster, not the kustomization.yaml file of kustomize, and the kustomize-controller is the Flux controller that applies it. It finds its source by kind and name in its own namespace, flux-system.',
      'An OCIRepository fetches manifests packed as an image in a container registry, and a HelmRepository lists Helm charts for a HelmRelease. Neither exists here.',
      'path is a folder counted from the root of the source, written with ./ in front. The api manifests are in apps/api; apps/web is the folder Argo CD syncs.',
      'One workload needs one controller. web belongs to Argo CD until its move, and api to Flux.',
      'The manifests carry no namespace, and targetNamespace sets it on every object. api belongs in shop, beside web.',
      'flux get kustomizations api shows READY True and the revision it applied, or the reason it failed.'],
    success: 'READY True with Applied revision: main. The api Deployment runs two pods in shop, and web stays with Argo CD.',
    learn: [DOCS.flux, DOCS.argo],
    verb: 'Apply Kustomization', output: 'flux Output', zone: 'Cluster',
    parts: [
      repoPart(TREE('# Private. Branch: main, the only branch.\napps/\n  api/\n    deployment.yaml\n    service.yaml\n  web/\n    deployment.yaml\n    service.yaml\nREADME.md')),
      srcPart({ fixed: true, given: SOURCE_GIVEN, options: {} }),
      gitsecPart,
      { id: 'ks', kind: 'Kustomization', name: 'api', icon: 'package', ...AT.ks, yaml: KUSTOMIZATION,
        options: { kind: ['GitRepository', 'OCIRepository', 'HelmRepository'], source: ['deploy', 'deploy-auth', 'api'],
          path: ['./apps/api', './api', './apps/web'], tns: ['shop', 'flux-system', 'default'] } },
      { id: 'api', kind: 'Deployment', name: 'api', ...AT.api, fixed: true,
        yaml: '# Live in shop once the Kustomization applies.\n# Its file in Git: apps/api/deployment.yaml\napiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: api\nspec:\n  replicas: 2', options: {} },
    ],
    links: [
      { id: 'l_src', from: 'src', to: 'repo', label: 'fetches', needs: ['gitsec'],
        ok: 'The source-controller fetches main from deploy.git every minute and stores it as an artifact.', rules: FETCH_SRC_RULES },
      { id: 'l_ks', from: 'ks', to: 'src', label: 'sourceRef', kind: 'ref',
        ok: 'The Kustomization names the GitRepository deploy and reads its artifact.', rules: KIND_RULES },
      { id: 'l_kapply', from: 'ks', to: 'api', label: 'applies',
        ok: 'The kustomize-controller applies ./apps/api into shop and prunes what Git drops.', rules: KAPPLY_RULES },
    ],
    route: ['l_src', 'l_ks', 'l_kapply'],
    solution: { 'ks.kind': 'GitRepository', 'ks.source': 'deploy', 'ks.path': './apps/api', 'ks.tns': 'shop' },
    command: 'kubectl apply -f api-sync.yaml\nflux get kustomizations api\nkubectl -n shop get deployment api',
    stdout: [
      "kustomization.kustomize.toolkit.fluxcd.io/api created",
      "NAME\tREVISION          \tSUSPENDED\tREADY\tMESSAGE                              ",
      "api \tmain@sha1:cbc3907e\tFalse    \tTrue \tApplied revision: main@sha1:cbc3907e\t",
      "NAME   READY   UP-TO-DATE   AVAILABLE   AGE",
      "api    2/2     2            2           5s"],
  },
];

// The pack the Builder pages read. Every file in this folder exports one.
export const PACK = {
  key: 'gitops',
  order: 9,
  title: 'GitOps Builder',
  // The six stages build one shop: each keeps what the last one built.
  grows: true,
  blurb: 'Follow a commit from Git to running pods with Argo CD and Flux, and keep the cluster matching Git.',
  topics: ['argocd', 'flux'],
  scenarios: SCENARIOS,
};
