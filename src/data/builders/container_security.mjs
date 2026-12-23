// The five Container Security Builder stages tell one story about one web
// container, easy to hard. You build it to run as a non-root user, make the
// namespace shop enforce the restricted Pod Security level, make its root
// filesystem read-only, pull it from a registry that wants a login, and admit
// it only when its signature checks out. Each stage keeps what the one before
// built, so the board grows into the whole path: your laptop and the
// Dockerfile on the left, outside the cluster; the pods, the namespace, the
// node and the policy inside it; the registry, the keys and the release
// pipeline on the right.
//
// A part's config marks each value the player fills in as {{name}}; `given`
// carries a finished value from an earlier stage. Each rule's `why` says what
// the real tool does, and `err` holds the lines the stage's own commands print
// for that mistake when it is the first thing that breaks. Where several
// mistakes change what a command prints, the rules are split so that each
// `err` is only reached when it is true.
//
// Every `command`, `stdout` and `err` line was captured in a lab: a kind
// v0.33.0 cluster running Kubernetes v1.37.0 (containerd 2.3.4), kubectl
// v1.37.0, Docker 29.9.0 (Docker in Docker) for the build and push, the CNCF
// Distribution registry 3.1.5 serving registry.example.com over TLS from a
// lab certificate authority (with htpasswd logins from stage 4 on), Kyverno
// 1.20.0 from its Helm chart 3.10.0, and cosign v3.1.7. The web image is a
// small Go stand-in on alpine:3.25 that behaves as the facts say. cosign ran
// on a Docker network with no route out, so nothing reached a public
// transparency log or a real registry. Pod ages, digests and the moment
// kubectl caught ErrImagePull or ImagePullBackOff are from one run.

const IMAGE = 'registry.example.com/shop/web:1.5';
const DEBUG_IMAGE = 'registry.example.com/shop/debug:latest';
const DIGEST = 'sha256:f195345d775652403e53f57be84c81089240a1f6082662d5d23af2d5b6f39d5f';
const DEBUG_DIGEST = 'sha256:7084dc9b1f4e3186d12bf78807b0992602a94a6bbcfdc286a4fbdc61890a91e6';
const RESTRICTED = 'violates PodSecurity "restricted:latest"';
const is = (ref, want) => (get) => get(ref) === want;
const not = (ref, bad) => (get) => get(ref) !== bad;

// One place for every part on the shared board: what sits outside the cluster
// in columns 1 and 5, the cluster's own parts in columns 2 to 4.
const AT = {
  term: { x: 1, y: 1, outside: true },
  df: { x: 1, y: 2, outside: true },
  pod: { x: 2, y: 1 },
  ns: { x: 3, y: 1 },
  policy: { x: 4, y: 1 },
  debug: { x: 2, y: 2 },
  vol: { x: 3, y: 2 },
  node: { x: 4, y: 2 },
  intruder: { x: 2, y: 3 },
  secret: { x: 4, y: 3 },
  keys: { x: 5, y: 1, outside: true },
  registry: { x: 5, y: 2, outside: true },
  pipeline: { x: 5, y: 3, outside: true },
};

const DOCS = {
  ctr: { label: 'Container Security', href: '/docs/container_security/' },
  docker: { label: 'Docker', href: '/docs/docker/' },
  k8ssec: { label: 'Kubernetes Security', href: '/docs/kubernetes_security/' },
  res: { label: 'Kubernetes Resources', href: '/docs/kubernetes_resources/' },
  harbor: { label: 'Harbor', href: '/docs/harbor/' },
  secrets: { label: 'Secrets', href: '/docs/secrets/' },
  kyverno: { label: 'Kyverno', href: '/docs/kyverno/' },
  cosign: { label: 'Cosign', href: '/docs/cosign/' },
};

// What kubectl prints for a pod that never became Ready, and for kubectl exec
// into a container that is not running.
const TIMED_OUT = 'error: timed out waiting for the condition on pods/web';
const NO_CONTAINER = 'error: unable to upgrade connection: container not found ("web")';
const POD_HEAD = (status) => `NAME   READY   STATUS${' '.repeat(Math.max(status.length, 6) - 3)}RESTARTS   AGE`;
const POD_ROW = (ready, status, age) => `web    ${ready}     ${status}   0          ${age}`;
const DELETED = 'pod "web" deleted from shop namespace';
const GONE = 'Error from server (NotFound): pods "web" not found';
const ROOT_ID = 'uid=0(root) gid=0(root) groups=0(root),1(bin),2(daemon),3(sys),4(adm),6(disk),10(wheel),11(floppy),20(dialout),26(tape),27(video)';
const APP_ID = 'uid=10001(app) gid=10001(app) groups=10001(app)';

// ---------- Stage 1: a non-root user ----------

const DOCKERFILE = `FROM alpine:3.25
RUN addgroup -g 10001 app \\
 && adduser -D -u 10001 -G app app
COPY --chown=10001:10001 web /app/web
USER {{user}}
ENTRYPOINT ["/app/web"]`;

const POD_NONROOT = `apiVersion: v1
kind: Pod
metadata:
  name: web
  namespace: shop
spec:
  securityContext:
    runAsNonRoot: {{nonroot}}
  containers:
    - name: web
      image: registry.example.com/shop/web:{{tag}}`;

// The pod never starts: kubectl wait gives up, and kubectl exec has no container.
const NOT_STARTED = (status) => [TIMED_OUT, POD_HEAD(status), POD_ROW('0/1', status, '60s'), NO_CONTAINER];
// The pod starts, and id shows root.
const RUNS_AS_ROOT = ['pod/web condition met', POD_HEAD('Running'), POD_ROW('1/1', 'Running', '1s'), ROOT_ID];

const USER_RULES = [
  { uses: ['pod.tag'], test: not('pod.tag', 'latest'),
    why: 'The registry answers registry.example.com/shop/web:latest: not found, so the pull fails and the pod shows ErrImagePull, then ImagePullBackOff as the kubelet waits longer between tries. You pushed 1.5, and no tag latest exists: latest is only a name, not the newest image.',
    err: NOT_STARTED('ErrImagePull') },
  { uses: ['pod.tag', 'pod.nonroot'], test: (get) => !(get('pod.tag') === '1.4' && get('pod.nonroot') === 'true'),
    why: 'The kubelet refuses to start the container: container has runAsNonRoot and image will run as root. Tag 1.4 was built with no USER line. The pod stays in CreateContainerConfigError, so kubectl wait gives up after 60 seconds.',
    err: NOT_STARTED('CreateContainerConfigError') },
  { uses: ['pod.tag', 'pod.nonroot'], test: not('pod.tag', '1.4'),
    why: 'The pod starts, and id prints uid=0(root): tag 1.4 was built with no USER line, and with runAsNonRoot: false the kubelet checks nothing. You pushed the fixed image as 1.5.',
    err: RUNS_AS_ROOT },
  { uses: ['df.user', 'pod.nonroot'], test: (get) => !(get('pod.nonroot') === 'true' && get('df.user') !== '10001'),
    why: (get) => `The kubelet refuses to start the container: container has runAsNonRoot and image has non-numeric user (${get('df.user')}), cannot verify user is non-root. The kubelet does not look names up in the image's /etc/passwd, so it cannot tell what UID ${get('df.user')} is${
      get('df.user') === 'root' ? ', and root would be UID 0 anyway' : ''}. The pod stays in CreateContainerConfigError. Name the app user by number.`,
    err: NOT_STARTED('CreateContainerConfigError') },
  { uses: ['pod.nonroot', 'df.user'], test: (get) => !(get('pod.nonroot') === 'false' && get('df.user') === 'root'),
    why: 'USER root makes the image run as root, and with runAsNonRoot: false the kubelet checks nothing, so the pod starts and id prints uid=0(root).',
    err: RUNS_AS_ROOT },
  { uses: ['pod.nonroot', 'df.user'], test: is('pod.nonroot', 'true'),
    why: (get) => `The pod starts as uid=10001(app)${get('df.user') === 'app' ? ', because the runtime looks app up in the image\'s /etc/passwd' : ''}, but with runAsNonRoot: false the kubelet checks nothing. The next image built without USER runs as root, and nothing stops it.` },
];

// ---------- Stage 2: Pod Security Admission ----------

const POD_RESTRICTED = `apiVersion: v1
kind: Pod
metadata:
  name: web
  namespace: shop
spec:
  securityContext:
    runAsNonRoot: true
  containers:
    - name: web
      image: ${IMAGE}
      securityContext:
        allowPrivilegeEscalation: {{ape}}
        capabilities:
          drop: ["{{drop}}"]
        seccompProfile:
          type: {{seccomp}}`;

const NAMESPACE = `apiVersion: v1
kind: Namespace
metadata:
  name: shop
  labels:
    pod-security.kubernetes.io/{{mode}}: {{level}}`;

// What Pod Security says about each web setting, word for word.
const APE_MSG = 'allowPrivilegeEscalation != false (container "web" must set securityContext.allowPrivilegeEscalation=false)';
const CAP_MSG = 'unrestricted capabilities (container "web" must set securityContext.capabilities.drop=["ALL"])';
const SEC_MSG = 'seccompProfile (container "web" must not set securityContext.seccompProfile.type to "Unconfined")';
const DEBUG_MSG = 'allowPrivilegeEscalation != false (container "debug" must set securityContext.allowPrivilegeEscalation=false), unrestricted capabilities (container "debug" must set securityContext.capabilities.drop=["ALL"]), runAsNonRoot != true (pod or container "debug" must set securityContext.runAsNonRoot=true), seccompProfile (pod or container "debug" must set securityContext.seccompProfile.type to "RuntimeDefault" or "Localhost")';
const webViolations = (get) => [get('pod.ape') !== 'false' && APE_MSG, get('pod.drop') !== 'ALL' && CAP_MSG, get('pod.seccomp') !== 'RuntimeDefault' && SEC_MSG].filter(Boolean);
const enforcing = (get) => get('ns.mode') === 'enforce' && get('ns.level') === 'restricted';
const refusedWeb = (msg) => [DELETED, `Error from server (Forbidden): pods "web" is forbidden: ${RESTRICTED}: ${msg}`];
const REPLACED_GONE = 'kubectl replace --force deletes the old web pod before it creates the new one, so no web pod runs until you fix it.';

// The namespace label comes first: until shop enforces restricted, nothing
// here is checked against it.
const NS_RULES = [
  { uses: ['ns.mode', 'ns.level'], test: (get) => !(get('ns.mode') === 'warn' && get('ns.level') === 'restricted'),
    why: 'kubectl prints Warning: would violate PodSecurity "restricted:latest" for the debug pod, and the API server creates it anyway. warn only warns; only enforce refuses a pod.',
    err: [`Warning: would violate PodSecurity "restricted:latest": ${DEBUG_MSG}`, 'pod/debug created'] },
  { uses: ['ns.mode', 'ns.level', 'pod.seccomp'], test: enforcing,
    why: (get) => {
      if (get('ns.level') === 'privileged') return 'The privileged level allows everything, so the API server creates the debug pod.';
      if (get('ns.level') === 'baseline') {
        const web = get('ns.mode') === 'enforce' && get('pod.seccomp') === 'Unconfined'
          ? ' Baseline does refuse web, because baseline also forbids seccompProfile Unconfined: pods "web" is forbidden: violates PodSecurity "baseline:latest".' : '';
        return `The baseline level blocks known escalations such as privileged containers and host access, and the debug pod uses none of them, so it is created. Baseline lets a pod run as root with the default capabilities; only restricted refuses that.${web}`;
      }
      return 'audit only records the violation in the API server\'s audit log, and the debug pod is created. Only enforce refuses a pod.';
    },
    err: 'pod/debug created' },
];

const WEB_RULES = [
  // Two or more wrong settings: the refusal lists each one in one line.
  { uses: ['pod.ape', 'pod.drop', 'pod.seccomp'], test: (get) => webViolations(get).length < 2,
    why: (get) => `The API server refuses the pod: pods "web" is forbidden: ${RESTRICTED}: ${webViolations(get).join(', ')}. ${REPLACED_GONE}` },
  { uses: ['pod.ape'], test: is('pod.ape', 'false'),
    why: `The API server refuses the pod. allowPrivilegeEscalation: true lets a process gain more privileges than its parent, for example through a setuid program, and restricted forbids it. ${REPLACED_GONE}`,
    err: refusedWeb(APE_MSG) },
  { uses: ['pod.drop'], test: is('pod.drop', 'ALL'),
    why: (get) => `The API server refuses the pod.${get('pod.drop') === 'all'
      ? ' The check compares capability names exactly, and all is not ALL.'
      : ' Dropping NET_RAW keeps every other capability the runtime grants by default.'} ${REPLACED_GONE}`,
    err: refusedWeb(CAP_MSG) },
  { uses: ['pod.seccomp'], test: is('pod.seccomp', 'RuntimeDefault'),
    why: `The API server refuses the pod. Unconfined turns seccomp off, so the container may make any system call. ${REPLACED_GONE}`,
    err: refusedWeb(SEC_MSG) },
];

// ---------- Stage 3: a read-only root filesystem ----------

const POD_READONLY = `# The web pod, restricted settings kept.
spec:
  securityContext:
    runAsNonRoot: true
    seccompProfile:
      type: RuntimeDefault
  containers:
    - name: web
      image: ${IMAGE}
      securityContext:
        readOnlyRootFilesystem: {{ro}}
        allowPrivilegeEscalation: false
        capabilities:
          drop: ["ALL"]
      volumeMounts:
        - name: tmp
          mountPath: {{path}}`;

const BAD_NAME = 'spec.volumes[0].name: Invalid value: "/tmp": a lowercase RFC 1123 label must consist of lower case alphanumeric characters or \'-\', and must start and end with an alphanumeric character (e.g. \'my-name\',  or \'123-abc\', regex used for validation is \'[a-z0-9]([-a-z0-9]*[a-z0-9])?\')';
const NO_MOUNT = 'spec.containers[0].volumeMounts[0].name: Not found: "tmp"';
const MOUNT_RULES = [
  { uses: ['vol.vname'], test: not('vol.vname', '/tmp'),
    why: `The API server refuses the pod for two reasons: /tmp is not a valid volume name, and so the mount's name tmp matches no volume. A volume name is a short lowercase label such as tmp; the path goes in mountPath. ${REPLACED_GONE}`,
    err: [DELETED, 'The Pod "web" is invalid: ', `* ${BAD_NAME}`, `* ${NO_MOUNT}`, GONE, GONE] },
  { uses: ['vol.vname'], test: is('vol.vname', 'tmp'),
    why: `The API server refuses the pod: the mount names the volume tmp, and the volume is named temp. ${REPLACED_GONE}`,
    err: [DELETED, `The Pod "web" is invalid: ${NO_MOUNT}`, GONE, GONE] },
  { uses: ['pod.path'], test: not('pod.path', '/app'),
    why: 'The empty volume hides everything the image put in /app, /app/web included. The runtime cannot start the container (exec: "/app/web": stat /app/web: no such file or directory), the pod shows RunContainerError, and the kubelet keeps retrying with a growing delay.',
    err: [TIMED_OUT, NO_CONTAINER] },
  { uses: ['pod.path', 'pod.ro'], test: (get) => !(get('pod.path') === '/var/tmp' && get('pod.ro') === 'true'),
    why: 'The volume sits at /var/tmp, and the app writes to /tmp on the read-only root filesystem. The write fails (kubectl logs shows web: open /tmp/web-cache: read-only file system), and the app exits. The pod counts as Ready for the moment the container runs, so kubectl wait says condition met, but by the time kubectl exec runs the container has exited, and the kubelet keeps restarting it with a growing delay (CrashLoopBackOff).',
    err: ['pod/web condition met', NO_CONTAINER] },
  { uses: ['pod.path', 'pod.ro'], test: is('pod.path', '/tmp'),
    why: 'The volume sits at /var/tmp unused, and the app writes to /tmp on the container\'s own writable filesystem. Mount the volume exactly where the app writes.' },
];
const RO_RULE = { uses: ['pod.ro'], test: is('pod.ro', 'true'),
  why: 'With a writable root filesystem, a shell running as app can replace /app/web, because app owns it, and can plant tools anywhere app can write: in the lab, touch /app/web printed nothing and succeeded. Nothing undoes the change until the container is replaced.' };

// ---------- Stage 4: a pull Secret ----------

const POD_PULL = `# The web pod in the namespace shop,
# security settings as before.
spec:
  imagePullSecrets:
    - name: {{pull}}
  containers:
    - name: web
      image: ${IMAGE}
      imagePullPolicy: Always`;

const PULL_SECRET = `apiVersion: v1
kind: Secret
metadata:
  name: regcred
  namespace: {{ns}}
type: {{stype}}
data:
  .dockerconfigjson: <base64 of this JSON>
# {"auths": {"{{host}}":
#   {"auth": "<base64 of user:token>"}}}`;

// The kubelet pulls with no login and the registry refuses, so the pod never
// starts. kubectl caught the pod in ErrImagePull or ImagePullBackOff.
const NO_PULL = (status) => [TIMED_OUT, POD_HEAD(status), POD_ROW('0/1', status, '60s')];
const PULL_FAILS = 'The kubelet pulls with no login, and the registry refuses: its event says pull access denied, repository does not exist or may require authorization: authorization failed: no basic auth credentials. The pod goes from ErrImagePull to ImagePullBackOff, so kubectl wait gives up.';
const CRED_RULES = [
  { uses: ['secret.stype', 'pod.pull'], test: not('secret.stype', 'kubernetes.io/dockercfg'),
    why: (get) => `The API server refuses the Secret: the older type kubernetes.io/dockercfg needs the key .dockercfg, and this Secret holds .dockerconfigjson. With no Secret regcred at all, the kubelet records Unable to retrieve some image pull secrets (${get('pod.pull')}). ${PULL_FAILS}`,
    err: ['The Secret "regcred" is invalid: data[.dockercfg]: Required value', ...NO_PULL('ErrImagePull')] },
  { uses: ['pod.pull'], test: is('pod.pull', 'regcred'),
    why: (get) => `No Secret is named ${get('pod.pull')}: the Secret is regcred${get('pod.pull') === 'docker-registry' ? ', and docker-registry is the kind of Secret kubectl create secret makes, not its name' : ''}. The kubelet records Unable to retrieve some image pull secrets (${get('pod.pull')}); attempting to pull the image may not succeed. ${PULL_FAILS}`,
    err: NO_PULL('ImagePullBackOff') },
  { uses: ['secret.ns'], test: is('secret.ns', 'shop'),
    why: (get) => `The Secret is in ${get('secret.ns')}, and the kubelet reads pull Secrets only from the pod's own namespace, shop. It records Unable to retrieve some image pull secrets (regcred). ${PULL_FAILS}`,
    err: NO_PULL('ErrImagePull') },
  { uses: ['secret.stype'], test: is('secret.stype', 'kubernetes.io/dockerconfigjson'),
    why: `The kubelet reads logins only from Secrets of type kubernetes.io/dockerconfigjson or kubernetes.io/dockercfg. It skips this Opaque Secret without a word, even though the key is right. ${PULL_FAILS}`,
    err: NO_PULL('ErrImagePull') },
];
const HOST_RULE = { uses: ['secret.host'], test: is('secret.host', 'registry.example.com'),
  why: (get) => `The login in the Secret is for ${get('secret.host')}, and the image comes from registry.example.com. The kubelet uses a login only for the registry host it names${
    get('secret.host') === 'example.com' ? ', and example.com is a different host, not a parent that covers it' : ''}. ${PULL_FAILS}`,
  err: NO_PULL('ErrImagePull') };

// ---------- Stage 5: signed images only ----------

const POLICY = `apiVersion: policies.kyverno.io/v1
kind: ImageValidatingPolicy
metadata:
  name: verify-shop-images
spec:
  validationActions: [{{action}}]
  matchConstraints:
    resourceRules:
      - apiGroups: [""]
        apiVersions: [v1]
        operations: [CREATE, UPDATE]
        resources: [{{kind}}]
  matchImageReferences:
    - glob: "{{ref}}"
  attestors:
    - name: cosign
      cosign:
        key:
          data: <PEM text of {{key}}>
        ctlog:
          insecureIgnoreTlog: true
  validations:
    - expression: >-
        images.containers.map(i,
          verifyImageSignatures(i, [attestors.cosign])
        ).all(e, e > 0)
      message: image signature verification failed`;

const DENIED = 'admission webhook "ivpol.validate.kyverno.svc-fail" denied the request: Policy verify-shop-images failed: image signature verification failed; verification details: image';
const deniedWeb = (detail) => [`Error from server: ${DENIED} "${IMAGE}@${DIGEST}", attestor "cosign": ${detail}`, GONE];
const NOT_READY = 'error: timed out waiting for the condition on imagevalidatingpolicies/verify-shop-images';

// The policy must match pods, because pods are what you apply.
const MATCH_RULES = (pod) => [
  { uses: ['policy.kind'], test: not('policy.kind', 'deployments'),
    why: `The rule names deployments in the core API group "", and no such resource exists there: Deployments live in the apps group. Kyverno marks the policy not ready (its status says missing permissions on deployments), so kubectl wait gives up, and it never checks ${pod}. Match pods: Kyverno writes the Deployment, Job and CronJob rules from a pods rule on its own.`,
    err: NOT_READY },
  { uses: ['policy.kind'], test: is('policy.kind', 'pods'),
    why: `The policy matches only Services, and you apply a Pod, so Kyverno never checks ${pod}.`,
    err: ['pod/web replaced', 'pod/debug created', IMAGE] },
];

// The key rules speak about web only when the policy actually reaches web.
const reachesWeb = (get) => get('policy.kind') === 'pods' && get('policy.ref') !== 'registry.example.org/*';
const lead = (get) => (reachesWeb(get) ? '' : 'Once the policy matches web: ');
const KEY_USES = ['policy.key', 'policy.action', 'policy.kind', 'policy.ref'];
const KEY_RULES = [
  { uses: KEY_USES, test: (get) => !(get('policy.key') === 'vendor.pub' && get('policy.action') === 'Deny'),
    why: (get) => `${lead(get)}Kyverno refuses web: failed to verify cosign signatures: no matching attestations. The pipeline signed with cosign.key, so only its public half, cosign.pub, verifies the signature.`,
    err: deniedWeb('failed to verify cosign signatures: no matching attestations: failed to verify signature: could not verify envelope: accepted signatures do not match threshold, Found: 0, Expected 1') },
  { uses: KEY_USES, test: (get) => !(get('policy.key') === 'cosign.key' && get('policy.action') === 'Deny'),
    why: (get) => `${lead(get)}cosign.key is the private key, and Kyverno cannot read a public key from it (unknown Public key PEM file type: ENCRYPTED SIGSTORE PRIVATE KEY), so every check fails and Kyverno refuses web. A private key pasted into a policy is also exposed to anyone who can read the policy.`,
    err: deniedWeb('failed to build cosign verification opts: failed to load public key from PEM: pem to public key: unknown Public key PEM file type: ENCRYPTED SIGSTORE PRIVATE KEY. Are you passing the correct public key?') },
  { uses: KEY_USES, test: is('policy.key', 'cosign.pub'),
    why: (get) => `${lead(get)}${get('policy.key') === 'vendor.pub' ? 'vendor.pub did not make this signature' : 'cosign.key is the private key, not a public key Kyverno can check with'}, so the check fails, and with Audit Kyverno admits web anyway and records fail in a policy report. Only cosign.pub, the public half of cosign.key, verifies the pipeline's signature.` },
];

export const SCENARIOS = [
  {
    key: 'non_root',
    title: 'Run the Container as a Non-Root User',
    goal: 'The web container runs as UID 10001, and the kubelet refuses any image that would run as root.',
    story: 'You run the shop\'s web app as a Pod, the smallest thing Kubernetes runs, in the namespace shop. A process that runs as root in a container is UID 0 (user ID 0) on the node too, unless the pod uses a user namespace, which maps it to an unprivileged user, so any escape starts as root. The image names its user with the USER line of its Dockerfile, and the pod asks the kubelet, the agent on each node that starts containers, to check that user with runAsNonRoot. The two must agree.',
    facts: ['The Dockerfile creates the user app with UID 10001 and makes app the owner of /app/web.',
      'Tag 1.4 is already in the registry registry.example.com. Its Dockerfile had no USER line, and an image with no USER runs as root.',
      'You build and push 1.5 from this Dockerfile. The registry holds no other tags. A tag is an exact name; latest is not special.',
      'With runAsNonRoot: true the kubelet checks the image\'s user before it starts the container. It reads the user from the image settings and does not look inside the image\'s /etc/passwd.',
      'kubectl wait waits up to 60 seconds for the pod to be Ready. In kubectl get pod, CreateContainerConfigError means the kubelet refused to build the container, and ErrImagePull means the image could not be pulled.',
      'id prints the user the process runs as.'],
    success: 'pod/web is Running, and id shows uid=10001(app). An image that runs as root would be refused.',
    learn: [DOCS.ctr, DOCS.docker],
    verb: 'Build and Apply', output: 'Terminal', zone: 'Cluster',
    parts: [
      { id: 'term', kind: 'Terminal', name: 'your laptop', lang: 'Shell', ...AT.term, fixed: true,
        yaml: `# Build, push, then apply the pod.\ndocker build -q -t ${IMAGE} .\ndocker push ${IMAGE}\nkubectl apply -f web.yaml`, options: {} },
      { id: 'df', kind: 'Dockerfile', name: 'web', icon: 'file', lang: 'Dockerfile', ...AT.df, yaml: DOCKERFILE,
        options: { user: ['root', 'app', '10001'] } },
      { id: 'pod', kind: 'Pod', name: 'web', lang: 'YAML', ...AT.pod, yaml: POD_NONROOT,
        options: { nonroot: ['true', 'false'], tag: ['1.4', '1.5', 'latest'] } },
    ],
    links: [
      { id: 'l_apply', from: 'term', to: 'pod', label: 'kubectl apply',
        ok: 'The API server stores the pod, and the scheduler places it on a node.', rules: [] },
      { id: 'l_user', from: 'pod', to: 'df', label: 'runs as', kind: 'ref',
        ok: 'The image runs as UID 10001, and the kubelet confirms the user is not root before it starts the container.',
        rules: USER_RULES },
    ],
    route: ['l_apply', 'l_user'],
    solution: { 'df.user': '10001', 'pod.nonroot': 'true', 'pod.tag': '1.5' },
    command: `docker build -q -t ${IMAGE} .\ndocker push ${IMAGE}\nkubectl apply -f web.yaml\nkubectl -n shop wait --for=condition=Ready pod/web --timeout=60s\nkubectl -n shop get pod web\nkubectl -n shop exec web -- id`,
    // The base layers are already in the registry from 1.4.
    stdout: [DIGEST, 'The push refers to repository [registry.example.com/shop/web]', 'a38a28f12bef: Layer already exists',
      '037868693d65: Pushed', 'a41bd753a09b: Layer already exists', '44136fa355b3: Already exists', '0334aa37cded: Layer already exists',
      `1.5: digest: ${DIGEST} size: 855`, 'pod/web created', 'pod/web condition met', POD_HEAD('Running'), POD_ROW('1/1', 'Running', '0s'), APP_ID],
  },
  {
    key: 'pod_security',
    title: 'Enforce the Restricted Pod Security Level',
    goal: 'The namespace shop refuses any pod that breaks the restricted level, and the web pod still gets in.',
    story: 'Checking one pod by hand does not scale. Pod Security Admission, built into the API server, checks every new pod against a standard that a label on its namespace names. The web pod must set every field the restricted level asks for, and a careless debug pod must be turned away. A pod\'s security settings cannot change once it exists, so kubectl replace --force deletes the web pod and creates it again.',
    facts: ['Among its checks, the restricted level requires runAsNonRoot: true and allowPrivilegeEscalation: false, a capabilities drop list of ALL (only NET_BIND_SERVICE may be added back), and a seccompProfile type of RuntimeDefault or Localhost.',
      'A capability is one piece of root\'s power, such as NET_RAW for raw network sockets. seccomp is a kernel filter on the system calls a process may make; RuntimeDefault is the runtime\'s standard filter, and Unconfined turns it off.',
      'A Pod Security label names a mode. enforce refuses a pod that breaks the level. warn prints a warning to kubectl and audit writes to the audit log, and both still create the pod.',
      'The label value names the level. privileged allows everything. baseline blocks known escalations such as privileged containers and host access, but lets a pod run as root. restricted adds the hardening above.',
      'Capability names are case sensitive.',
      'The web pod keeps runAsNonRoot: true and the non-root image 1.5 you built. Labelling the namespace warns about pods already running there that break the new level.'],
    success: `pod/web is replaced and admitted. The debug pod is refused: pods "debug" is forbidden: ${RESTRICTED}.`,
    learn: [DOCS.k8ssec, DOCS.ctr],
    verb: 'Apply Manifests', output: 'kubectl Output', zone: 'Cluster',
    parts: [
      { id: 'pod', kind: 'Pod', name: 'web', lang: 'YAML', ...AT.pod, fixed: true, yaml: POD_RESTRICTED,
        options: { ape: ['true', 'false'], drop: ['ALL', 'all', 'NET_RAW'], seccomp: ['RuntimeDefault', 'Unconfined'] } },
      { id: 'ns', kind: 'Namespace', name: 'shop', lang: 'YAML', ...AT.ns, yaml: NAMESPACE,
        options: { mode: ['enforce', 'warn', 'audit'], level: ['privileged', 'baseline', 'restricted'] } },
      { id: 'debug', kind: 'Pod', name: 'debug', lang: 'YAML', ...AT.debug, fixed: true,
        yaml: `# debug.yaml: a pod someone keeps applying.\n# It sets no securityContext at all.\napiVersion: v1\nkind: Pod\nmetadata:\n  name: debug\n  namespace: shop\nspec:\n  containers:\n    - name: debug\n      image: ${DEBUG_IMAGE}`,
        options: {} },
    ],
    links: [
      { id: 'l_admit', from: 'pod', to: 'ns', label: 'checked as restricted',
        ok: 'The namespace enforces restricted, and the web pod sets every field it asks for, so Pod Security admits web.',
        rules: [...NS_RULES, ...WEB_RULES] },
      { id: 'l_psa_deny', from: 'debug', to: 'ns', label: 'must be refused', kind: 'deny',
        ok: 'The API server refuses the debug pod. It sets none of the restricted fields.',
        rules: NS_RULES },
    ],
    route: ['l_admit'],
    solution: { 'pod.ape': 'false', 'pod.drop': 'ALL', 'pod.seccomp': 'RuntimeDefault', 'ns.mode': 'enforce', 'ns.level': 'restricted' },
    command: 'kubectl apply -f namespace.yaml\nkubectl replace --force -f web.yaml\nkubectl apply -f debug.yaml',
    stdout: ['Warning: existing pods in namespace "shop" violate the new PodSecurity enforce level "restricted:latest"',
      'Warning: web: allowPrivilegeEscalation != false, unrestricted capabilities, seccompProfile',
      'namespace/shop configured', DELETED, 'pod/web replaced',
      `Error from server (Forbidden): error when creating "debug.yaml": pods "debug" is forbidden: ${RESTRICTED}: ${DEBUG_MSG}`],
  },
  {
    key: 'read_only_root',
    title: 'Make the Root Filesystem Read-Only',
    goal: 'The web app runs with a read-only root filesystem, and someone with a shell in the container cannot change its binary.',
    story: 'An attacker who gets a shell in a container often tries to change files: swap a binary, drop a tool. A read-only root filesystem stops that, but the app still needs somewhere to write. An emptyDir volume, mounted exactly where the app writes, gives it that place and nothing more. The restricted level does not require this; you add it yourself.',
    facts: ['readOnlyRootFilesystem: true makes the container\'s own filesystem read-only. A write there fails with Read-only file system.',
      'The app writes temporary files under /tmp and nowhere else, and it exits if a write fails. Its binary is /app/web, owned by app (UID 10001).',
      'An emptyDir volume starts empty when the pod starts, any user in the pod can write to it, and it is deleted with the pod. Mounted on a folder, it hides what the image put there.',
      'A container mounts a volume by name: volumeMounts[].name must equal a volumes[].name. A volume name is a short lowercase label, not a path.',
      'touch /app/web tries to change the binary\'s timestamp, a write to the file.'],
    success: 'pod/web is Running. The app writes to /tmp on the emptyDir, and touch /app/web fails: everything else in the container is read-only.',
    learn: [DOCS.ctr, DOCS.res],
    verb: 'Apply Manifest', output: 'kubectl Output', zone: 'Cluster',
    parts: [
      { id: 'pod', kind: 'Pod', name: 'web', lang: 'YAML', ...AT.pod, fixed: true, yaml: POD_READONLY,
        options: { ro: ['true', 'false'], path: ['/tmp', '/var/tmp', '/app'] } },
      { id: 'vol', kind: 'Volume', name: 'emptyDir', icon: 'disk', lang: 'YAML', ...AT.vol,
        yaml: '# In the same pod spec, beside containers.\nvolumes:\n  - name: {{vname}}\n    emptyDir: {}',
        options: { vname: ['tmp', '/tmp', 'temp'] } },
      { id: 'intruder', kind: 'Intruder', name: 'attacker in web', icon: 'user', lang: 'Shell', ...AT.intruder, fixed: true,
        yaml: '# Someone has a shell in the web container\n# and tries to swap the binary.\ncp /tmp/tool /app/web', options: {} },
    ],
    links: [
      { id: 'l_mount', from: 'pod', to: 'vol', label: 'writes /tmp',
        ok: 'The container mounts the volume tmp at /tmp, and the app writes its temporary files there.', rules: MOUNT_RULES },
      { id: 'l_ro_deny', from: 'intruder', to: 'pod', label: 'must fail', kind: 'deny',
        ok: 'The intruder\'s cp fails, because /app/web sits on the read-only root filesystem.', rules: [RO_RULE] },
    ],
    route: ['l_mount'],
    solution: { 'pod.ro': 'true', 'pod.path': '/tmp', 'vol.vname': 'tmp' },
    command: 'kubectl replace --force -f web.yaml\nkubectl -n shop wait --for=condition=Ready pod/web --timeout=60s\nkubectl -n shop exec web -- touch /app/web',
    stdout: [DELETED, 'pod/web replaced', 'pod/web condition met', 'touch: /app/web: Read-only file system', 'command terminated with exit code 1'],
  },
  {
    key: 'private_registry',
    title: 'Pull the Image With a Login',
    goal: `The kubelet pulls ${IMAGE} with a login, and the pod starts.`,
    story: 'Until now registry.example.com let anyone pull, so anybody could download and inspect the shop\'s images. Today the team turns on logins for every pull. The pod names a pull Secret under imagePullSecrets, and the kubelet on the node uses the login inside it for the registry the image comes from.',
    facts: ['The registry registry.example.com now refuses any pull that carries no login.',
      'kubectl create secret docker-registry regcred --docker-server=registry.example.com builds a Secret named regcred, of type kubernetes.io/dockerconfigjson, with one key, .dockerconfigjson.',
      'The kubelet reads the Secrets the pod names under imagePullSecrets, from the pod\'s own namespace, and picks the login whose registry host matches the image.',
      'imagePullPolicy: Always makes the kubelet ask the registry each time the container starts, even when the node already has the image, so the login is checked every time.',
      'The pod web runs in the namespace shop.'],
    success: `The kubelet pulled ${IMAGE} with the login from regcred. pod/web is Running.`,
    learn: [DOCS.harbor, DOCS.secrets],
    verb: 'Apply Manifests', output: 'kubectl Output', zone: 'Cluster',
    parts: [
      { id: 'pod', kind: 'Pod', name: 'web', lang: 'YAML', ...AT.pod, fixed: true, yaml: POD_PULL,
        options: { pull: ['regcred', 'docker-registry', 'registry.example.com'] } },
      { id: 'node', kind: 'Node', name: 'node-1', lang: 'Text', ...AT.node, fixed: true,
        yaml: '# The node the scheduler picked.\n# Its kubelet pulls the image with the\n# logins from the pod\'s pull Secrets.', options: {} },
      { id: 'secret', kind: 'Secret', name: 'regcred', lang: 'YAML', ...AT.secret, yaml: PULL_SECRET,
        options: { ns: ['shop', 'default', 'kube-system'], stype: ['kubernetes.io/dockerconfigjson', 'Opaque', 'kubernetes.io/dockercfg'],
          host: ['registry.example.com', 'registry.example.org', 'example.com'] } },
      { id: 'registry', kind: 'Registry', name: 'registry.example.com', lang: 'Text', ...AT.registry, fixed: true,
        yaml: '# Holds shop/web:1.5.\n# Every pull must log in now.', options: {} },
    ],
    links: [
      { id: 'l_sched', from: 'pod', to: 'node', label: 'scheduled',
        ok: 'The scheduler places the pod on a node, and that node\'s kubelet pulls the image.', rules: [] },
      { id: 'l_cred', from: 'node', to: 'secret', label: 'reads login', kind: 'ref',
        ok: 'The kubelet finds the pull Secret regcred in shop and reads the login from .dockerconfigjson.', rules: CRED_RULES },
      { id: 'l_pull', from: 'node', to: 'registry', label: 'pull', needs: ['secret'],
        ok: 'The kubelet sends the login for registry.example.com, and the registry hands over the image.', rules: [HOST_RULE] },
    ],
    route: ['l_sched', 'l_cred', 'l_pull'],
    solution: { 'pod.pull': 'regcred', 'secret.ns': 'shop', 'secret.stype': 'kubernetes.io/dockerconfigjson', 'secret.host': 'registry.example.com' },
    command: 'kubectl apply -f regcred.yaml\nkubectl replace --force -f web.yaml\nkubectl -n shop wait --for=condition=Ready pod/web --timeout=60s\nkubectl -n shop get pod web',
    stdout: ['secret/regcred created', DELETED, 'pod/web replaced', 'pod/web condition met', POD_HEAD('Running'), POD_ROW('1/1', 'Running', '1s')],
  },
  {
    key: 'signed_images',
    title: 'Admit Only Signed Images',
    goal: 'The cluster admits the signed web image and blocks the unsigned debug image.',
    story: 'A login keeps strangers out of the registry, but anyone on the team can still push anything. Signing proves an image came from the pipeline: the pipeline signs each image with cosign and a private key, and a Kyverno policy, checked by the API server before it admits a pod, verifies the signature with the public half. Someone has since added the restricted settings to the debug pod, so Pod Security admits it now; only the signature check can stop it. A policy that misses an image, or only reports, protects nothing.',
    facts: ['The pipeline signs each image by digest with cosign.key after the push and stores the signature in the registry beside it. The debug image was pushed by hand and has no signature.',
      'The pipeline signs with no transparency log, a public record of signatures, so the policy tells Kyverno not to look for one (insecureIgnoreTlog: true).',
      'Every image the team runs lives under registry.example.com/shop/.',
      'Kyverno checks a resource when it is created or updated, if its API group and resource type are listed under resourceRules. Pods are in the core group, written "". It checks only images that match a glob under matchImageReferences; * matches any run of characters.',
      'validationActions: [Deny] refuses a pod that fails the check. [Audit] admits it and records the failure in a policy report.',
      'A signature is checked with the public half of the key pair that made it. The private key never leaves the pipeline.',
      'Kyverno has its own login for registry.example.com. When it verifies an image, it rewrites the pod to pin the image to its digest.'],
    success: `pod/web is admitted with its image pinned to ${DIGEST.slice(0, 19)}..., and the debug pod is refused: no signatures found.`,
    learn: [DOCS.kyverno, DOCS.cosign],
    verb: 'Apply Pods', output: 'kubectl Output', zone: 'Cluster',
    parts: [
      { id: 'pod', kind: 'Pod', name: 'web', lang: 'YAML', ...AT.pod, fixed: true,
        yaml: `# web.yaml: the web pod you built,\n# settings as before.\nmetadata:\n  name: web\n  namespace: shop\nspec:\n  containers:\n    - name: web\n      image: ${IMAGE}`, options: {} },
      { id: 'debug', kind: 'Pod', name: 'debug', lang: 'YAML', ...AT.debug, fixed: true,
        yaml: `# debug.yaml: now meets the restricted\n# level (settings not shown). Its image\n# was never signed.\nmetadata:\n  name: debug\n  namespace: shop\nspec:\n  containers:\n    - name: debug\n      image: ${DEBUG_IMAGE}`, options: {} },
      { id: 'policy', kind: 'ImageValidatingPolicy', name: 'verify-shop-images', display: 'verify-images', icon: 'shield', lang: 'YAML', ...AT.policy, yaml: POLICY,
        options: { kind: ['pods', 'deployments', 'services'],
          ref: ['registry.example.com/shop/*', 'registry.example.com/shop/web:*', 'registry.example.org/*'],
          action: ['Deny', 'Audit'], key: ['cosign.pub', 'cosign.key', 'vendor.pub'] } },
      { id: 'keys', kind: 'Key', name: 'signing keys', lang: 'Text', ...AT.keys, fixed: true,
        yaml: '# The team\'s key files.\ncosign.key  private key, pipeline only\ncosign.pub  public half of cosign.key\nvendor.pub  the base image vendor\'s key', options: {} },
      { id: 'registry', kind: 'Registry', name: 'registry.example.com', lang: 'Text', ...AT.registry, fixed: true,
        yaml: '# Every pull must log in.\nshop/web:1.5        signed with cosign.key\nshop/debug:latest   no signature', options: {} },
      { id: 'pipeline', kind: 'Pipeline', name: 'release', lang: 'Shell', ...AT.pipeline, fixed: true,
        yaml: '# After the push, sign by digest. The\n# signing config names no transparency log.\ncosign sign --key cosign.key \\\n  --signing-config signing-config.json \\\n  registry.example.com/shop/web@sha256:<digest>', options: {} },
    ],
    links: [
      { id: 'l_sign', from: 'pipeline', to: 'registry', label: 'signs',
        ok: 'The pipeline pushed web:1.5 and its signature, made with cosign.key. cosign 3 stores the signature as a Sigstore bundle attached to the image as an OCI referrer, an artifact that points at the image\'s digest, and Kyverno 1.20 reads it with no extra setting.', rules: [] },
      { id: 'l_kyv_admit', from: 'pod', to: 'policy', label: 'admission',
        ok: 'The policy matches the web pod and its image, so Kyverno checks the signature before admitting it.',
        rules: [...MATCH_RULES('web'),
          { uses: ['policy.ref'], test: not('policy.ref', 'registry.example.org/*'),
            why: `The glob registry.example.org/* does not match ${IMAGE}, so Kyverno skips the check: web is admitted unverified, and its image is not pinned to a digest.`,
            err: ['pod/web replaced', 'pod/debug created', IMAGE] }] },
      { id: 'l_verify', from: 'policy', to: 'registry', label: 'checks signature', needs: ['keys'],
        ok: 'The signature on web:1.5 checks out against cosign.pub, and Kyverno admits the pod pinned to its digest.', rules: KEY_RULES },
      { id: 'l_kyv_deny', from: 'debug', to: 'policy', label: 'must be blocked', kind: 'deny',
        ok: `Kyverno refuses the debug pod: for ${DEBUG_IMAGE} it reports failed to verify cosign signatures: no signatures found.`,
        rules: [
          ...MATCH_RULES('the debug pod, and its unsigned image runs'),
          { uses: ['policy.ref'], test: is('policy.ref', 'registry.example.com/shop/*'),
            why: (get) => `The glob ${get('policy.ref')} does not match ${DEBUG_IMAGE}. Kyverno never checks it, and the unsigned image runs.`,
            err: 'pod/debug created' },
          { uses: ['policy.action'], test: is('policy.action', 'Deny'),
            why: 'Kyverno finds no signature for the debug image, records fail in a policy report, and admits the pod anyway. Audit never blocks.',
            err: 'pod/debug created' },
        ] },
    ],
    route: ['l_kyv_admit', 'l_verify'],
    solution: { 'policy.kind': 'pods', 'policy.ref': 'registry.example.com/shop/*', 'policy.action': 'Deny', 'policy.key': 'cosign.pub' },
    command: 'kubectl apply -f policy.yaml\nkubectl wait --for=jsonpath=\'{.status.conditionStatus.ready}\'=true \\\n  imagevalidatingpolicy/verify-shop-images\nkubectl replace --force -f web.yaml\nkubectl apply -f debug.yaml\nkubectl -n shop get pod web -o jsonpath=\'{.spec.containers[0].image}\'',
    stdout: ['imagevalidatingpolicy.policies.kyverno.io/verify-shop-images created',
      'imagevalidatingpolicy.policies.kyverno.io/verify-shop-images condition met', DELETED, 'pod/web replaced',
      `Error from server: error when creating "debug.yaml": ${DENIED} "${DEBUG_IMAGE}@${DEBUG_DIGEST}", attestor "cosign": failed to verify cosign signatures: no signatures found`,
      `${IMAGE}@${DIGEST}`],
  },
];

// The pack the Builder pages read. Every file in this folder exports one.
export const PACK = {
  key: 'container_security',
  order: 4,
  title: 'Container Security Builder',
  // The five stages harden one web container: each keeps what the last one built.
  grows: true,
  blurb: 'Run a container as non-root, lock it down, pull it with a login and admit only signed images.',
  topics: ['container_security', 'kubernetes_security'],
  scenarios: SCENARIOS,
};
