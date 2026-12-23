// The ten Cluster Builder stages tell one story about one shop, easy to hard.
// You run the web app as a Deployment, give it a Service, keep unready pods
// out of it, roll a version out and back, find why a pod will not start, let
// the internet in through a Gateway, serve HTTPS with cert-manager, point the
// app at its API with a ConfigMap, lock the API down with NetworkPolicies, and
// add sign-in. Each stage starts from what the one before built: its values
// arrive in `given`, with the same names and the same numbers. Where a value
// changes (the image moves to 1.6, the CPU request to 500m), the story says why.
//
// A part's config marks each value the player fills in as {{name}}; `options`
// lists the choices. Places (`x`, `y`) are shared by all ten stages, so the
// last board is the whole shop on a 5 by 5 grid: what sits outside the cluster
// in column 1; in column 2 the Envoy data plane and its controller
// (envoy-gateway-system), the cluster-scoped GatewayClass and cert-manager; the
// namespace infra in the top two rows, with the Secrets shop-tls and shop-ca;
// and the namespace default below it. `group` draws each namespace as a fence,
// and `display` gives the generated Envoy objects a short name on the board.
// Each connection's rules are tested in order, and `why` says what the cluster
// does when a rule fails. `err` holds the lines a tool printed for that failure
// when it is the first thing that breaks, and a stage's `command` and `stdout`
// are what you type to prove the stage and what the tools print when it works.
//
// Every message, `err` and `stdout` line comes from a kind v0.33.0 cluster
// running Kubernetes v1.38.0 (kube-proxy in iptables mode, kindnet with its
// built-in NetworkPolicy engine), Envoy Gateway v1.10.1 with the Gateway API
// v1.6.1 CRDs it ships, cert-manager v1.22.0, MetalLB v0.16.2 for the load
// balancer address, Keycloak 26.8.4 as the identity provider, and curl 8.24.
// The web and api images were small stand-ins built for the lab that behave
// as the facts say. Pod names, ages and timings in the output are from one run.
// An independent review rebuilt all ten stages in order as one shop on a
// three-node cluster (one control plane, two workers) and reran every wrong
// option, under a request loop where a stage makes a claim about failed
// requests. Keycloak ran outside the cluster, and the SecurityPolicy ran
// exactly as the card shows it, with no backendRefs: the lab put its private
// CA into the trust store of Envoy Gateway and of Envoy, where a public CA
// already is. No request went to Docker Hub or a real certificate authority.
import { certCovers } from '../../lib/cluster_game.mjs';

const HOST = 'shop.example.com';
const ISSUER = 'https://id.example.com/realms/shop';
const REDIRECT = 'https://shop.example.com/oauth2/callback';
const IMAGE_14 = 'registry.example.com/web:1.4';
const IMAGE_16 = 'registry.example.com/web:1.6';
const CURL_IMAGE = 'registry.example.com/tools/curl:8.24';
// Envoy Gateway names the Envoy Deployment and Service it runs for a Gateway
// after the Gateway's namespace and name, plus a hash.
const ENVOY = 'envoy-infra-shop-c26d6b43';
const is = (ref, want) => (get) => get(ref) === want;
const not = (ref, bad) => (get) => get(ref) !== bad;

// One place for every part on the shared board.
const AT = {
  browser: { x: 1, y: 1, outside: true },
  idp: { x: 1, y: 2, outside: true },
  kubectl: { x: 1, y: 3, outside: true },
  registry: { x: 1, y: 4, outside: true },
  esvc: { x: 2, y: 1, group: 'envoy-gateway-system' },
  edeploy: { x: 2, y: 2, group: 'envoy-gateway-system' },
  egctl: { x: 2, y: 3, group: 'envoy-gateway-system' },
  gc: { x: 2, y: 4 },
  certmgr: { x: 2, y: 5, group: 'cert-manager' },
  gw: { x: 3, y: 1, group: 'infra' },
  cert: { x: 4, y: 1, group: 'infra' },
  issuer: { x: 5, y: 1, group: 'infra' },
  tlssecret: { x: 4, y: 2, group: 'infra' },
  casecret: { x: 5, y: 2, group: 'infra' },
  route: { x: 3, y: 3, group: 'default' },
  svc: { x: 4, y: 3, group: 'default' },
  deploy: { x: 5, y: 3, group: 'default' },
  secpol: { x: 3, y: 4, group: 'default' },
  np: { x: 4, y: 4, group: 'default' },
  cm: { x: 5, y: 4, group: 'default' },
  job: { x: 3, y: 5, group: 'default' },
  apisvc: { x: 4, y: 5, group: 'default' },
  api: { x: 5, y: 5, group: 'default' },
};

// ---------- Parts that recur ----------

const kubectlPart = (yaml, extra = {}) => ({ id: 'kubectl', kind: 'Terminal', name: 'kubectl', lang: 'Shell', ...AT.kubectl, fixed: true, yaml, options: {}, ...extra });
const registryPart = { id: 'registry', kind: 'Registry', name: 'registry.example.com', lang: 'Text', ...AT.registry, fixed: true,
  yaml: '# The shop\'s image registry.\nweb          tags 1.4, 1.5, 1.6\ntools/curl   tag 8.24', options: {} };
const browserPart = (yaml) => ({ id: 'browser', kind: 'Browser', name: 'visitor', lang: 'Shell', ...AT.browser, fixed: true, yaml, options: {} });
const envoyService = (ports) => ({ id: 'esvc', kind: 'Service', icon: 'load balancer', name: ENVOY, display: 'envoy-shop', lang: 'Text', ...AT.esvc, fixed: true,
  yaml: `# Envoy Gateway made this Service for the\n# Gateway shop: type LoadBalancer, one port\n# per working listener. ${HOST} points\n# at its external address.\nnamespace: envoy-gateway-system\ntype: LoadBalancer\nports: ${ports}`, options: {} });
const envoyDeployment = { id: 'edeploy', kind: 'Deployment', name: ENVOY, display: 'envoy-shop', lang: 'Text', ...AT.edeploy, fixed: true,
  yaml: '# The Envoy pods that carry the traffic.\n# Envoy Gateway runs them and turns the\n# Gateway and its routes into their config.\nnamespace: envoy-gateway-system\nlabels: app.kubernetes.io/name: envoy', options: {} };
// Context parts: no blanks, no rule of their own. Each card says only what the
// cards around it already say: the controller is the Envoy Gateway the Envoy
// cards name, and the two Secrets are the ones the Gateway, the Certificate and
// the Issuer name.
const envoyController = { id: 'egctl', kind: 'Deployment', name: 'envoy-gateway', lang: 'Text', ...AT.egctl, fixed: true,
  yaml: '# Envoy Gateway itself, the controller. It made\n# the Envoy Service and Deployment for the\n# Gateway shop, and turns the Gateway and its\n# routes into their config.\nnamespace: envoy-gateway-system', options: {} };
const tlsSecret = { id: 'tlssecret', kind: 'Secret', name: 'shop-tls', lang: 'YAML', ...AT.tlssecret, fixed: true,
  yaml: '# cert-manager writes this Secret from the\n# Certificate shop-tls, and the https listener\n# of the Gateway shop reads it.\napiVersion: v1\nkind: Secret\nmetadata:\n  name: shop-tls\n  namespace: infra\ntype: kubernetes.io/tls\ndata: tls.crt, tls.key', options: {} };
const caSecret = { id: 'casecret', kind: 'Secret', name: 'shop-ca', lang: 'YAML', ...AT.casecret, fixed: true,
  yaml: '# The key pair of the private CA shop-ca.\n# The Issuer shop-ca signs with it.\napiVersion: v1\nkind: Secret\nmetadata:\n  name: shop-ca\n  namespace: infra\ntype: kubernetes.io/tls\ndata: tls.crt, tls.key', options: {} };

const DEPLOY_1 = `apiVersion: apps/v1
kind: Deployment
metadata:
  name: web
spec:
  replicas: {{replicas}}
  selector:
    matchLabels:
      app: {{match}}
  template:
    metadata:
      labels:
        app: web
    spec:
      containers:
        - name: web
          image: {{image}}
          ports:
            - name: http
              containerPort: 8080`;

// From stage 3 on, the card writes the same Deployment shorter:
// {app: web} on one line is the same YAML as app: web on its own line.
const DEPLOY_3 = `apiVersion: apps/v1
kind: Deployment
metadata:
  name: web
spec:
  replicas: {{replicas}}
  selector:
    matchLabels: {app: {{match}}}
  template:
    metadata:
      labels: {app: web}
    spec:
      containers:
        - name: web
          image: {{image}}
          ports:
            - {name: http, containerPort: 8080}
          {{probe}}:
            httpGet:
              path: {{path}}
              port: {{pport}}
            periodSeconds: 5
          resources:
            requests: {cpu: {{cpu}}}
            limits: {memory: {{mem}}}`;

const DEPLOY_4 = `# web.yaml: the Deployment from stage 3,
# with its rollout settings written out.
apiVersion: apps/v1
kind: Deployment
metadata:
  name: web
spec:
  replicas: {{replicas}}
  strategy:
    type: RollingUpdate
    rollingUpdate:
      maxSurge: {{surge}}
      maxUnavailable: {{unavail}}
  selector:
    matchLabels: {app: {{match}}}
  template:
    metadata:
      labels: {app: web}
    spec:
      containers:
        - name: web
          image: {{image}}
          # ports, readinessProbe and resources
          # exactly as in stage 3`;

const DEPLOY_5 = `# web.yaml as your teammate changed it for
# 1.6. Everything else is as in stage 4.
spec:
  template:
    spec:
      containers:
        - name: web
          image: {{image}}
          env:
            - name: LOG_LEVEL
              valueFrom:
                configMapKeyRef:
                  name: web-config
                  key: LOG_LEVEL
          resources:
            requests: {cpu: {{cpu}}}
            limits: {memory: 256Mi}`;

const DEPLOY_8 = `# web.yaml: the 1.6 Deployment from stage 5,
# with a second variable from web-config.
spec:
  template:
    spec:
      containers:
        - name: web
          image: ${IMAGE_16}
          env:
            - name: LOG_LEVEL
              valueFrom:
                configMapKeyRef:
                  name: web-config
                  key: LOG_LEVEL
            - name: API_URL
              valueFrom:
                configMapKeyRef:
                  name: {{cmname}}
                  key: {{key}}`;

const DEPLOY_SHORT = `# The web Deployment you built, running.
replicas: 2
pod labels: app: web
image: ${IMAGE_16}
container port: http, 8080
ready when GET /healthz answers 200`;

const SERVICE_WEB = `apiVersion: v1
kind: Service
metadata:
  name: web
spec:
  selector:
    app: {{selector}}
  ports:
    - port: {{port}}
      targetPort: {{target}}`;

const CONFIGMAP = `apiVersion: v1
kind: ConfigMap
metadata:
  name: web-config
data:
  {{key}}: {{level}}`;

const CONFIGMAP_8 = `${CONFIGMAP}
  API_URL: http://{{host}}:{{port}}`;

const API_SERVICE = { id: 'apisvc', kind: 'Service', name: 'api', ...AT.apisvc, fixed: true,
  yaml: '# The API team runs this Service.\napiVersion: v1\nkind: Service\nmetadata:\n  name: api\nspec:\n  selector:\n    app: api\n  ports:\n    - port: 80\n      targetPort: 3000', options: {} };
const API_DEPLOY = { id: 'api', kind: 'Deployment', name: 'api', lang: 'Text', ...AT.api, fixed: true,
  yaml: '# The api Deployment, already running.\nreplicas: 2\npod labels: app: api\nimage: registry.example.com/api:2.0\ncontainer port: 3000', options: {} };

const RUN_CLIENT = `kubectl run client --rm -i --restart=Never \\
  --image=${CURL_IMAGE} \\
  -- curl -sS -i http://{{host}}/`;
const RUN_CLIENT_CMD = `kubectl run client --rm -i --restart=Never \\\n  --image=${CURL_IMAGE} \\\n  -- curl -sS -i http://{{kubectl.host}}/`;

const GIVEN_1 = { replicas: '2', match: 'web', image: IMAGE_14 };
const GIVEN_SVC = { selector: 'web', port: '80', target: 'http' };

// ---------- Stage 1: the Deployment ----------

const MATCH_RULE = { uses: ['deploy.match'], test: is('deploy.match', 'web'),
  why: (get) => `The API server rejects the Deployment: its selector asks for app: ${get('deploy.match')}, and the template labels the pods app: web. A Deployment must select the pods it makes, so kubectl apply fails and nothing runs. The rule carries over to every controller: its matchLabels must match its own template labels.`,
  err: 'The Deployment "web" is invalid: spec.template.metadata.labels: Invalid value: {"app":"web"}: `selector` does not match template `labels`' };
const REPLICAS_RULE = { uses: ['deploy.replicas'], test: is('deploy.replicas', '2'),
  why: 'With replicas: 1, one pod serves the whole shop. When it is deleted, evicted or its node restarts, requests fail until a replacement pod is up and serving: in the lab, deleting the one pod failed 93 of 234 requests over 20 seconds. With two, the other pod keeps answering while the replacement starts. Run at least two copies of anything that must stay up.' };

// A Deployment the API server rejected makes no pods, so what happens to pods
// is true only once the selector matches.
const pods = (get) => (get('deploy.match') === 'web' ? 'The pods' : 'Once the API server accepts the Deployment, its pods');
// What stage 1's commands print when the pods cannot pull their image:
// kubectl rollout status waits for the 10-minute progress deadline.
const pullStuck = (pod1, pod2) => ['Waiting for deployment "web" rollout to finish: 0 of 2 updated replicas are available...',
  'error: deployment "web" exceeded its progress deadline',
  'NAME                   READY   STATUS             RESTARTS   AGE',
  `${pod1}   0/1     ImagePullBackOff   0          10m`,
  `${pod2}   0/1     ImagePullBackOff   0          10m`];
const PULL_STUCK = 'kubectl rollout status waits until the Deployment\'s progress deadline, 10 minutes, passes, and kubectl get pods shows ImagePullBackOff.';
const HUB_RULE = { uses: ['deploy.image', 'deploy.match'], test: not('deploy.image', 'web:1.4'),
  why: (get) => `web:1.4 names no registry host, so the kubelet asks Docker Hub for library/web, not the shop registry, and Docker Hub has no official image named web. ${pods(get)} stay in ErrImagePull, then ImagePullBackOff while the kubelet waits longer between tries. ${PULL_STUCK} Always write the registry host in the image name.`,
  err: pullStuck('web-5d9597c896-bjr7m', 'web-5d9597c896-g6w8c') };
const TAG14_RULE = { uses: ['deploy.image', 'deploy.match'], test: not('deploy.image', 'registry.example.com/web:v1.4'),
  why: (get) => `The registry has no tag v1.4: its tags are plain version numbers, and a tag is an exact string. ${pods(get)} stay in ErrImagePull, then ImagePullBackOff while the kubelet waits longer between tries. ${PULL_STUCK}`,
  err: pullStuck('web-5d55cbcc67-jstgk', 'web-5d55cbcc67-w2zpq') };

// ---------- Stage 2: the Service ----------

const DNS_RULES = [
  { uses: ['kubectl.host'], test: not('kubectl.host', 'web.svc.cluster.local'),
    why: 'The cluster DNS has no name web.svc.cluster.local. A Service\'s full name carries its namespace: web.default.svc.cluster.local. From a pod in default, the short name web works too.',
    err: 'curl: (6) Could not resolve host: web.svc.cluster.local' },
  { uses: ['kubectl.host'], test: not('kubectl.host', 'localhost'),
    why: 'localhost is the client pod itself, and nothing listens there: each pod has its own network. Call the Service by its name.',
    err: 'curl: (7) Failed to connect to localhost:80 after 0 ms: Could not connect to server' },
  { uses: ['svc.port'], test: is('svc.port', '80'),
    why: (get) => `curl calls port 80, the port http:// uses when the address names none, and the Service web offers only ${get('svc.port')}. kube-proxy forwards only the ports a Service lists, so nothing answers port 80 on the Service address. In this cluster (kube-proxy in iptables mode) the connection hangs until curl gives up after about 75 seconds.`,
    err: 'curl: (7) Failed to connect to web:80 after 75004 ms: Could not connect to server' },
];

const REFUSED = 'curl: (7) Failed to connect to web:80 after 0 ms: Could not connect to server';
// Stage 2 lists the Service's EndpointSlice before the curl: what it shows
// differs for each of these mistakes, and the curl is refused for all three.
const SLICE_HEAD = 'NAME        ADDRESSTYPE   PORTS     ENDPOINTS                 AGE';
const ENDPOINTS = 'kubectl get endpointslices -l kubernetes.io/service-name=web';
// Service to pods: indexes 0 to 2 from stage 2, 3 to 7 from stage 3.
const SELECT_RULES = [
  { uses: ['svc.selector'], test: is('svc.selector', 'web'),
    why: (get) => `No pod carries the label app: ${get('svc.selector')}, so the Service has no endpoints: its EndpointSlice lists no address and no port. kube-proxy refuses every connection to it at once. A Service's selector must match the pods' labels, the same rule as the Deployment's matchLabels.`,
    err: ['NAME        ADDRESSTYPE   PORTS     ENDPOINTS   AGE', 'web-6bbmw   IPv4          <unset>   <unset>     10s', REFUSED] },
  { uses: ['svc.target'], test: not('svc.target', '80'),
    why: 'targetPort 80 sends each connection to port 80 in the pod, and web listens on 8080: the EndpointSlice lists both pods on port 80, and each pod refuses the connection. targetPort is the pod\'s port; port is the Service\'s own.',
    err: ['NAME        ADDRESSTYPE   PORTS   ENDPOINTS                 AGE', 'web-6bbmw   IPv4          80      10.244.1.93,10.244.2.94   16s', REFUSED] },
  { uses: ['svc.target'], test: not('svc.target', 'web'),
    why: 'No container port is named web: the port is named http. The EndpointSlice lists the pods with no port, so kube-proxy has nowhere to send the connection and refuses it. A named targetPort must match a name in the pod\'s ports.',
    err: [SLICE_HEAD, 'web-6bbmw   IPv4          <unset>   10.244.1.93,10.244.2.94   22s', REFUSED] },
];

// ---------- Stage 3: probes and requests ----------

// With two replicas, the default rollout settings start a new pod before
// they remove an old one, so a new pod that never becomes ready leaves the
// two old pods serving and the rollout waiting.
const STALL = 'The two old pods keep serving. kubectl rollout status waits until the Deployment\'s progress deadline, 10 minutes, passes, and kubectl get pods shows the stuck pod.';
// What stage 3's commands print when the new pod never becomes ready: the
// rollout waits out its deadline, then kubectl get pods lists the pods.
const stuck = (...rows) => ['Waiting for deployment "web" rollout to finish: 1 out of 2 new replicas have been updated...',
  'error: deployment "web" exceeded its progress deadline', ...rows];
const PROBE_RULES = [
  { uses: ['deploy.cpu'], test: is('deploy.cpu', '250m'),
    why: `cpu: 250 asks for 250 whole cores; a quarter of a core is 250m. No node has 250 free cores, so the scheduler leaves the new pod Pending, and its events say FailedScheduling: Insufficient cpu. ${STALL} Requests are what the scheduler reserves, so a typo here means a pod that never starts.`,
    err: stuck('NAME                   READY   STATUS    RESTARTS   AGE',
      'web-66bd665699-kt576   1/1     Running   0          10m', 'web-66bd665699-mgv66   1/1     Running   0          10m',
      'web-6ddd9b879-jxctx    0/1     Pending   0          10m') },
  { uses: ['deploy.mem'], test: is('deploy.mem', '256Mi'),
    why: `web holds about 115 MiB once it starts, and the limit is 64Mi. The kernel kills a container the moment it goes over its memory limit, every time it starts: kubectl describe pod shows Last State Terminated, Reason OOMKilled, Exit Code 137, and the pod goes into CrashLoopBackOff. ${STALL} Set the limit above what the app really uses.`,
    err: stuck('NAME                   READY   STATUS             RESTARTS        AGE',
      'web-66bd665699-cbg7p   1/1     Running            0               10m', 'web-66bd665699-nqdm5   1/1     Running            0               10m',
      'web-7c79dfdb48-6crql   0/1     CrashLoopBackOff   6 (4m40s ago)   10m') },
  { uses: ['deploy.probe', 'deploy.path', 'deploy.pport'], test: is('deploy.probe', 'readinessProbe'),
    why: 'A liveness probe does not hold traffic back: the kubelet restarts a container that fails it. web fails the probe for at least its first 20 seconds, so the kubelet restarts it after three failed probes, 15 seconds in, every time, and it never warms up. With no readiness probe each pod counts as Ready as soon as it runs, so the rollout finishes, the old pods go, and requests to http://web/ get 503 warming up, then no answer once the restarts back off into CrashLoopBackOff. Use readiness to decide traffic; use liveness only for a stuck process, and give it longer than the start.',
    err: ['deployment "web" successfully rolled out', 'HTTP/1.1 503 Service Unavailable', 'warming up'] },
  { uses: ['deploy.pport'], test: is('deploy.pport', 'http'),
    why: `Port 80 is the Service's port. The kubelet probes the pod itself, where nothing listens on 80, so every probe is refused and the new pod stays 0/1, out of the Service. ${STALL}`,
    err: stuck('NAME                   READY   STATUS    RESTARTS   AGE',
      'web-66bd665699-mscqj   1/1     Running   0          10m', 'web-66bd665699-qsxjg   1/1     Running   0          10m',
      'web-86c76c569-ln6dq    0/1     Running   0          10m') },
  { uses: ['deploy.path'], test: is('deploy.path', '/healthz'),
    why: `web answers /health with 404 Not Found: its health path is /healthz. The readiness probe never passes, so the new pod stays 0/1, out of the Service. ${STALL}`,
    err: stuck('NAME                   READY   STATUS    RESTARTS   AGE',
      'web-66bd665699-9lrgr   1/1     Running   0          10m', 'web-66bd665699-j7p8z   1/1     Running   0          10m',
      'web-7b956fbcb-vwb26    0/1     Running   0          10m') },
];
const GIVEN_3 = { ...GIVEN_1, probe: 'readinessProbe', path: '/healthz', pport: 'http', cpu: '250m', mem: '256Mi' };

// ---------- Stage 4: rollout and rollback ----------

const STRATEGY_RULES = [
  { uses: ['deploy.surge', 'deploy.unavail'], test: (get) => !(get('deploy.surge') === '0' && get('deploy.unavail') === '0'),
    why: 'The API server rejects web.yaml: with maxSurge 0 and maxUnavailable 0 the Deployment could neither start an extra pod nor stop an old one, so it could never make progress. The Deployment keeps its earlier settings.',
    err: 'The Deployment "web" is invalid: spec.strategy.rollingUpdate.maxUnavailable: Invalid value: 0: may not be 0 when `maxSurge` is 0' },
  { uses: ['deploy.unavail', 'deploy.surge'], test: is('deploy.unavail', '0'),
    why: 'maxUnavailable 1 lets the Deployment stop one of the two pods before its replacement is ready, so for part of the rollout one pod serves the whole shop. In the lab no request failed, but the count of Ready pods behind the Service dropped to 1 for most of a minute. With maxSurge 1 and maxUnavailable 0, a new pod must be ready before an old one goes.' },
  { uses: ['kubectl.container', 'kubectl.back'], test: is('kubectl.container', 'web'),
    why: (get) => `kubectl set image takes container=image, and the container in the web pods is named web, not app. The command fails and changes nothing: the pods keep running 1.4.${get('kubectl.back') === 'undo'
      ? ' The undo that follows still goes back one revision, and with no 1.5 revision that is the template from stage 1, with no readiness probe: in the lab, 93 of 708 requests got 503 warming up while those pods started. kubectl rollout undo goes back one revision, whatever that revision holds.' : ''}`,
    err: 'error: unable to find container named "app"' },
  { uses: ['kubectl.back'], test: is('kubectl.back', 'undo'),
    why: (get) => (get('kubectl.back') === 'restart'
      ? 'kubectl rollout restart replaces the pods from the template as it is now, so the new pods use the image you just set. It does not go back. kubectl rollout undo returns to the previous revision.'
      : 'kubectl rollout pause stops the Deployment from acting on further changes. The pods that run now keep running; nothing goes back, and kubectl rollout status still says successfully rolled out, about 1.5. kubectl rollout undo returns to the previous revision.') },
];

const TAG15_RULE = { uses: ['kubectl.tag', 'kubectl.container', 'deploy.unavail'], test: is('kubectl.tag', '1.5'),
  why: (get) => {
    if (get('kubectl.container') !== 'web') return 'The registry has no tag 1.5.0; the release is 1.5. Once kubectl set image names the container web, the new pods will stay in ImagePullBackOff.';
    const left = get('deploy.unavail') === '0'
      ? 'Because maxUnavailable is 0, the two 1.4 pods keep serving.'
      : 'Because maxUnavailable is 1, the Deployment has already stopped one 1.4 pod, and one pod serves the shop.';
    return `The registry has no tag 1.5.0; the release is 1.5. The 1.5.0 pods stay in ImagePullBackOff, and the rollout stalls. ${left} kubectl rollout status waits, and after progressDeadlineSeconds (600 seconds) it gives up.`;
  },
  err: 'error: deployment "web" exceeded its progress deadline' };

// ---------- Stage 5: diagnosis ----------

const POD = 'web-7c694448b-8cg2j';
const LOOK_RIGHT = `describe pod ${POD}`;
const LOOK_LOGS = `logs ${POD}`;
const LOOK_DEPLOY = 'describe deployment web';
const CRASH_RIGHT = `logs --previous ${POD}`;
const scheduled = (get) => get('deploy.cpu') === '500m';
const pulled = (get) => scheduled(get) && get('deploy.image') === IMAGE_16;
const configured = (get) => pulled(get) && get('cm.key') === 'LOG_LEVEL';
const LOOK_USES = ['kubectl.look', 'deploy.cpu', 'deploy.image', 'cm.key'];
// What stage 5's commands print while the new pod is stuck: the rollout
// waits out its deadline, then kubectl get pods shows the pod's STATUS.
const STUCK_5 = (...rows) => ['Waiting for deployment "web" rollout to finish: 1 out of 2 new replicas have been updated...',
  'error: deployment "web" exceeded its progress deadline', ...rows];
const DIAG_RULES = [
  { uses: LOOK_USES, test: not('kubectl.look', LOOK_LOGS),
    why: (get) => {
      const lead = 'kubectl logs prints what a container wrote, and this container never ran:';
      if (!scheduled(get)) return `${lead} for a Pending pod it prints nothing at all. Read the events first: kubectl describe pod lists them at the bottom.`;
      if (!pulled(get)) return `${lead} it answers only that the container is waiting to start because the image cannot be pulled. kubectl describe pod shows the events with the image and the registry's answer.`;
      if (!configured(get)) return `${lead} it answers only that the container is waiting to start: CreateContainerConfigError. kubectl describe pod shows the event that names the missing key.`;
      return 'kubectl logs shows what a container wrote, which helps once it runs. Pending, ImagePullBackOff and CreateContainerConfigError happen before the container runs, so read the events first: kubectl describe pod.';
    } },
  { uses: ['kubectl.look'], test: not('kubectl.look', LOOK_DEPLOY),
    why: 'kubectl describe deployment web shows the Deployment\'s own events: it scaled up a new ReplicaSet, and its conditions say Available. The reason a pod is stuck is in the pod\'s events, so describe the pod.' },
  { uses: ['deploy.cpu'], test: is('deploy.cpu', '500m'),
    why: 'The pod is Pending. Its events say FailedScheduling: Insufficient cpu. cpu: 500 asks for 500 whole cores; half a core, which 1.6 needs, is 500m.',
    err: STUCK_5('NAME                   READY   STATUS    RESTARTS   AGE', 'web-695d8c859b-rklfc   1/1     Running   0          11m',
      'web-695d8c859b-xb7qb   1/1     Running   0          10m', 'web-7c694448b-s87c8    0/1     Pending   0          10m') },
];
const TAG16_RULE = { uses: ['deploy.image', 'deploy.cpu'], test: is('deploy.image', IMAGE_16),
  why: (get) => `The registry has no tag 1.6.0; the release is 1.6.${scheduled(get) ? ' The pod shows ErrImagePull, then ImagePullBackOff, and its events show the registry\'s answer: not found.' : ' Once the pod is scheduled, it will stay in ImagePullBackOff.'}`,
  err: STUCK_5('NAME                   READY   STATUS             RESTARTS   AGE', 'web-695d8c859b-bd5mp   1/1     Running            0          10m',
    'web-695d8c859b-zdnx4   1/1     Running            0          11m', 'web-7d57c98669-q57th   0/1     ImagePullBackOff   0          10m') };
const CONFIG_RULES = [
  { uses: ['cm.key', 'deploy.cpu', 'deploy.image'], test: is('cm.key', 'LOG_LEVEL'),
    why: (get) => `The Deployment reads the key LOG_LEVEL from web-config, and web-config holds log-level. Keys are exact strings, case and dash included.${pulled(get)
      ? ' The kubelet cannot build the container\'s environment, so the pod stays in CreateContainerConfigError and the container never starts.'
      : ' Once the image pulls, the pod will stay in CreateContainerConfigError.'}`,
    err: STUCK_5('NAME                   READY   STATUS                       RESTARTS   AGE', 'web-695d8c859b-bvf4k   1/1     Running                      0          10m',
      'web-695d8c859b-ks98g   1/1     Running                      0          11m', 'web-74fb5d7fb7-s6jnj   0/1     CreateContainerConfigError   0          10m') },
  { uses: ['kubectl.crash', 'cm.key', 'cm.level', 'deploy.cpu', 'deploy.image'], test: is('kubectl.crash', CRASH_RIGHT),
    why: (get) => (configured(get) && get('cm.level') !== 'info'
      ? 'kubectl describe pod shows that the last run ended with Reason Error and Exit Code 1, and that the kubelet is backing off. It never shows what the app printed. kubectl logs --previous prints the output of the run that ended, which names the cause.'
      : 'kubectl describe pod shows how a run ended, its exit code, but never what the app printed. For a crash, read the output of the run that died: kubectl logs --previous.') },
  { uses: ['cm.level', 'cm.key', 'deploy.cpu', 'deploy.image'], test: is('cm.level', 'info'),
    why: (get) => `web 1.6 accepts LOG_LEVEL debug, info, warn or error, and exits at once on verbose.${configured(get)
      ? ' The pod goes into CrashLoopBackOff, and kubectl logs --previous shows the app\'s own message.'
      : ' Once the container starts, it will crash on it.'}`,
    err: STUCK_5('NAME                   READY   STATUS             RESTARTS        AGE', 'web-695d8c859b-h778m   1/1     Running            0               11m',
      'web-695d8c859b-j88z2   1/1     Running            0               10m', 'web-74fb5d7fb7-s8sgp   0/1     CrashLoopBackOff   6 (4m31s ago)   10m') },
];

// ---------- Stage 6: the Gateway ----------

const GATEWAY_CLASS = `# Installed with Envoy Gateway v1.10.1.
# Envoy Gateway serves every Gateway
# that names this class.
apiVersion: gateway.networking.k8s.io/v1
kind: GatewayClass
metadata:
  name: eg
spec:
  controllerName:
    gateway.envoyproxy.io/gatewayclass-controller`;

const LISTENER_ROUTES = `      allowedRoutes:
        namespaces:
          from: {{from}}
          selector:
            matchLabels:
              shared-gateway-access: "true"`;

const GATEWAY_HTTP = `apiVersion: gateway.networking.k8s.io/v1
kind: Gateway
metadata:
  name: shop
  namespace: infra
spec:
  gatewayClassName: {{cls}}
  listeners:
    - name: http
      protocol: HTTP
      port: 80
      hostname: ${HOST}
${LISTENER_ROUTES}`;

const HTTP_ROUTE = `# The namespace default carries the label
# shared-gateway-access=true.
apiVersion: gateway.networking.k8s.io/v1
kind: HTTPRoute
metadata:
  name: shop
  namespace: default
spec:
  parentRefs:
    - name: shop
      namespace: {{gwns}}
  hostnames:
    - ${HOST}
  rules:
    - matches:
        - path:
            type: PathPrefix
            value: /
      backendRefs:
        - name: {{svc}}
          port: {{svcport}}`;

const ROUTE_GIVEN = { gwns: 'infra', svc: 'web', svcport: '80' };
const served = (get) => (get('gw.cls') || 'eg') === 'eg';
const CLASS_WHY = (get) => `No GatewayClass is named ${get('gw.cls')}, so no controller takes the Gateway. Its status stays Accepted Unknown with reason Pending and the message Waiting for controller. Envoy Gateway never creates the Envoy Deployment or its LoadBalancer Service, the Gateway gets no address, and the browser has nowhere to connect. gatewayClassName must name a GatewayClass that exists: here eg.`;
const CLASS_RULE = { uses: ['gw.cls'], test: is('gw.cls', 'eg'), why: CLASS_WHY };

const notAttached = (get, reason) => (served(get)
  ? ` The route's status says Accepted False with reason ${reason}, and Envoy answers 404 Not Found.`
  : ` Once a controller serves the Gateway, the route's status will say Accepted False with reason ${reason}.`);
const ATTACH_RULES = [
  { uses: ['route.gwns', 'gw.cls'], test: is('route.gwns', 'infra'),
    why: (get) => `The parentRef names the Gateway shop in default, and the Gateway shop lives in infra. A parentRef with no namespace, or the wrong one, points at the route's own namespace. No controller takes the route, and its status lists no parents.${served(get) ? ' Envoy answers 404 Not Found.' : ''}`,
    err: 'HTTP/1.1 404 Not Found' },
  { uses: ['gw.from', 'gw.cls'], test: not('gw.from', 'Same'),
    why: (get) => `from: Same lets the listener take routes only from its own namespace, infra, and the route lives in default.${notAttached(get, 'NotAllowedByListeners')}`,
    err: 'HTTP/1.1 404 Not Found' },
  { uses: ['gw.from'], test: not('gw.from', 'All'),
    why: `from: All lets the listener take routes from every namespace, not only the ones the platform team labels. Anyone who can create an HTTPRoute in any namespace can attach it to the shared Gateway shop and take part of ${HOST}: in the lab, a route in an unlabelled namespace took http://${HOST}/checkout, because a longer path wins over your route's /. A shared Gateway admits only the namespaces the platform team labels: from: Selector.` },
];

const badBackend = (get, status) => {
  if (!served(get) || get('route.gwns') !== 'infra') return '';
  const attached = get('gw.from') !== 'Same';
  return ` ${status}${attached ? ', and Envoy answers 500 Internal Server Error to the requests the rule matches.' : '.'}`;
};
const BACKEND_RULES = [
  { uses: ['route.svc', 'gw.cls', 'route.gwns', 'gw.from'], test: is('route.svc', 'web'),
    why: (get) => `The namespace default has no Service named shop: shop is the name of the Gateway and the route, and the Service is web.${badBackend(get, 'The route\'s status says ResolvedRefs False with reason BackendNotFound')}`,
    err: 'HTTP/1.1 500 Internal Server Error' },
  { uses: ['route.svcport', 'gw.cls', 'route.gwns', 'gw.from'], test: is('route.svcport', '80'),
    why: (get) => `The Service web offers port 80, not 8080. A backendRef names the Service's port, and the Service maps it to the pods' port 8080.${badBackend(get, 'The route\'s status says ResolvedRefs False with reason PortNotFound: TCP Port 8080 not found on Service default/web')}`,
    err: 'HTTP/1.1 500 Internal Server Error' },
];

// ---------- Stage 7: HTTPS ----------

const GATEWAY_HTTPS = `# The Gateway shop gets a second listener.
# The http listener on port 80 stays as it was.
apiVersion: gateway.networking.k8s.io/v1
kind: Gateway
metadata:
  name: shop
  namespace: infra
spec:
  gatewayClassName: eg
  listeners:
    - name: https
      protocol: HTTPS
      port: 443
      hostname: ${HOST}
      tls:
        mode: {{mode}}
        certificateRefs:
          - name: shop-tls
${LISTENER_ROUTES}`;

const CERTIFICATE = `apiVersion: cert-manager.io/v1
kind: Certificate
metadata:
  name: shop-tls
  namespace: {{ns}}
spec:
  secretName: {{secret}}
  dnsNames:
    - {{dns}}
  issuerRef:
    kind: {{kind}}
    name: shop-ca`;

const ISSUER_YAML = `# The shop's private CA. Its key pair is the
# Secret shop-ca in infra; the shop's laptops
# and browsers trust its certificate.
apiVersion: cert-manager.io/v1
kind: Issuer
metadata:
  name: shop-ca
  namespace: infra
spec:
  ca:
    secretName: shop-ca`;

const issued = (get) => get('cert.ns') === 'infra' && get('cert.kind') === 'Issuer';
const secretThere = (get) => issued(get) && get('cert.secret') === 'shop-tls';
const CERT_USES = ['cert.ns', 'cert.kind', 'cert.secret'];
const NO_SECRET = 'The https listener has no certificate to serve: the Secret infra/shop-tls does not exist (the certificateRefs and issuerRef lines say why). Envoy Gateway marks the listener Programmed False and takes port 443 off its LoadBalancer Service, so the connection to 443 hangs until curl gives up.';
const NO_443 = 'curl: (28) Failed to connect to shop.example.com:443 after 136308 ms: Could not connect to server';
const HTTPS_RULES = [
  { uses: ['gw.mode'], test: is('gw.mode', 'Terminate'),
    why: 'The API server rejects the Gateway: tls mode must be Terminate for protocol HTTPS. Passthrough hands the encrypted stream to the backend untouched, and it pairs with protocol TLS and a TLSRoute. The Gateway keeps its old spec, with no https listener, so nothing answers on 443.',
    err: 'The Gateway "shop" is invalid: spec.listeners: Invalid value: tls mode must be Terminate for protocol HTTPS' },
  // No Secret infra/shop-tls: kubectl wait says why in its own words, then
  // the request to 443 hangs.
  { uses: ['gw.mode', 'cert.ns'], test: is('cert.ns', 'infra'),
    why: `kubectl -n infra wait finds no Certificate shop-tls in infra: it was made in default. ${NO_SECRET}`,
    err: ['Error from server (NotFound): certificates.cert-manager.io "shop-tls" not found', NO_443] },
  { uses: ['gw.mode', 'cert.ns', 'cert.kind'], test: is('cert.kind', 'Issuer'),
    why: `The Certificate never turns Ready, so kubectl wait gives up after its default 30 seconds. ${NO_SECRET}`,
    err: ['error: timed out waiting for the condition on certificates/shop-tls', NO_443] },
  { uses: ['gw.mode', ...CERT_USES], test: secretThere,
    why: `The Certificate turns Ready, so kubectl wait says condition met, but cert-manager wrote the key pair to the Secret web-tls. ${NO_SECRET}`,
    err: ['certificate.cert-manager.io/shop-tls condition met', NO_443] },
  { uses: ['cert.dns', 'gw.mode', ...CERT_USES], test: (get) => certCovers(get('cert.dns'), HOST),
    why: (get) => `The certificate names ${get('cert.dns')}, which does not cover ${HOST}.${get('cert.dns').startsWith('*.') ? ' A wildcard covers exactly one label in its place, so *.shop.example.com covers a.shop.example.com and not shop.example.com itself.' : ''}${
      secretThere(get) && get('gw.mode') === 'Terminate'
        ? ' Envoy Gateway does not compare the two: the listener stays Programmed and serves this certificate, and the browser rejects it.'
        : ' Once the listener has its Secret, Envoy Gateway will serve this certificate anyway, and the browser will reject it.'}`,
    err: 'curl: (60) SSL: no alternative certificate subject name matches target hostname \'shop.example.com\'' },
];
const TLS_RULES = [
  { uses: ['cert.ns'], test: is('cert.ns', 'infra'),
    why: 'cert-manager writes the Secret into the Certificate\'s own namespace. In default, the Secret would land beside the app, and a Gateway in infra may read a Secret in another namespace only with a ReferenceGrant there. Put the Certificate in the Gateway\'s namespace, infra, and no grant is needed.',
    err: 'No valid secrets exist: certificate refs 0: Secret infra/shop-tls does not exist.' },
  { uses: ['cert.secret'], test: is('cert.secret', 'shop-tls'),
    why: 'secretName says where cert-manager writes the key pair, and web-tls is not the name the listener\'s certificateRefs reads, shop-tls. The listener shows ResolvedRefs False with reason InvalidCertificateRef. The two names must match.',
    err: 'No valid secrets exist: certificate refs 0: Secret infra/shop-tls does not exist.' },
];
const ISSUE_RULES = [
  { uses: ['cert.ns'], test: is('cert.ns', 'infra'),
    why: 'An Issuer serves only Certificates in its own namespace. The Issuer shop-ca lives in infra, so a Certificate in default finds no issuer: its CertificateRequest says IssuerNotFound, and the Certificate stays Ready False.',
    err: 'Referenced "Issuer" not found: issuer.cert-manager.io "shop-ca" not found' },
  { uses: ['cert.kind'], test: is('cert.kind', 'Issuer'),
    why: 'shop-ca is an Issuer, which lives in a namespace, not a ClusterIssuer, which serves the whole cluster. The kind in issuerRef must match what exists, so the CertificateRequest says IssuerNotFound and the Certificate stays Ready False.',
    err: 'Referenced "ClusterIssuer" not found: clusterissuer.cert-manager.io "shop-ca" not found' },
];

// ---------- Stage 8: the ConfigMap ----------

// The new pod never starts, so kubectl rollout status waits out the
// deadline, and the old pods, which have no API_URL, answer /api/.
const NO_API_URL = ['Waiting for deployment "web" rollout to finish: 1 out of 2 new replicas have been updated...',
  'error: deployment "web" exceeded its progress deadline', 'API_URL is not set'];
const CFG_RULES = [
  { uses: ['deploy.cmname'], test: is('deploy.cmname', 'web-config'),
    why: 'There is no ConfigMap named api-config: the web app\'s settings live in web-config. The new web pod stays in CreateContainerConfigError, and its events say configmap "api-config" not found. The old pods keep serving without API_URL, so /api/ answers API_URL is not set.',
    err: NO_API_URL },
  { uses: ['deploy.key'], test: is('deploy.key', 'API_URL'),
    why: 'web-config holds the key API_URL, not api-url. Keys are exact strings. The new web pod stays in CreateContainerConfigError, and its events say couldn\'t find key api-url. The old pods keep serving without API_URL, so /api/ answers API_URL is not set.',
    err: NO_API_URL },
];
// The old pods keep the environment they started with, so API_URL matters
// only once new pods start, and they start only when web-config and its key exist.
const CFG_USES = ['deploy.cmname', 'deploy.key'];
const started = (get) => get('deploy.cmname') === 'web-config' && get('deploy.key') === 'API_URL';
const once = (get, text) => (started(get) ? ` ${text}` : ' Once the new pods start, this is what they will call.');
const CALL_RULES = [
  { uses: ['cm.host', ...CFG_USES], test: not('cm.host', 'localhost'),
    why: (get) => `localhost is the web pod itself, and the API does not run there.${once(get, 'web gets connection refused and answers 502.')}`,
    err: 'api: <urlopen error [Errno 111] Connection refused>' },
  { uses: ['cm.host', ...CFG_USES], test: not('cm.host', 'api-svc'),
    why: (get) => `No Service is named api-svc, so the cluster DNS has no such name. The API's Service is api.${once(get, 'web answers 502.')}`,
    err: 'api: <urlopen error [Errno -2] Name does not resolve>' },
  { uses: ['cm.port', ...CFG_USES], test: is('cm.port', '80'),
    why: (get) => `The Service api offers port 80; 3000 is the port inside the api pods. A client calls the Service's port, and nothing answers 3000 on the Service address.${once(get, 'web\'s call times out, and it answers 502.')}`,
    err: 'api: <urlopen error timed out>' },
];

// ---------- Stage 9: NetworkPolicies ----------

const POLICIES = `# netpol.yaml: three NetworkPolicies in
# default (apiVersion networking.k8s.io/v1).
kind: NetworkPolicy
metadata: {name: default-deny}
spec:
  podSelector: {}
  policyTypes: {{types}}
---
kind: NetworkPolicy
metadata: {name: web-from-gateway}
spec:
  podSelector: {matchLabels: {app: web}}
  ingress:
    - from:
        - namespaceSelector:
            matchLabels:
              kubernetes.io/metadata.name: {{gwns}}
      ports: [{port: 8080}]
---
kind: NetworkPolicy
metadata: {name: api-from-web}
spec:
  podSelector: {matchLabels: {app: api}}
  ingress:
    - from: [{podSelector: {matchLabels: {app: {{from}}}}}]
      ports: [{port: {{port}}}]`;

// ---------- Stage 10: sign-in ----------

const POLICY_USES = ['secpol.kind', 'secpol.target', 'secpol.issuer'];
const exists = (get) => get('secpol.kind') !== 'Service' && !get('secpol.issuer').startsWith('http://');
const attached = (get) => exists(get) && get('secpol.kind') === 'HTTPRoute' && get('secpol.target') === 'shop';
const LATER = ' This matters once the policy attaches to the route.';
const refusedPolicy = (status) => ` The SecurityPolicy shows Accepted False: ${status} Envoy Gateway answers 500 Internal Server Error on the route, so nobody gets in.`;
const noSignIn = (get) => (exists(get)
  ? 'The policy attaches to nothing, its status stays empty, and the shop opens with no sign-in.'
  : 'The policy attaches to nothing, and the shop opens with no sign-in.');
const GUARD_RULES = [
  { uses: ['secpol.kind'], test: not('secpol.kind', 'Service'),
    why: 'The API server rejects the SecurityPolicy: it attaches to a Gateway or a route, never to a Service. With no policy, the shop opens with no sign-in.',
    err: 'The SecurityPolicy "shop-sign-in" is invalid: spec: Invalid value: this policy can only have a targetRefs[*].kind of Gateway/ListenerSet/HTTPRoute/GRPCRoute/TCPRoute/UDPRoute' },
  { uses: POLICY_USES, test: not('secpol.kind', 'Gateway'),
    why: (get) => `A targetRef has no namespace, so it names a Gateway shop in the policy's own namespace, default, and the Gateway shop lives in infra. ${noSignIn(get)}` },
  { uses: POLICY_USES, test: is('secpol.target', 'shop'),
    why: (get) => `There is no HTTPRoute named web in default: web is the Service, and the route is shop. ${noSignIn(get)}` },
];
const IDP_RULES = [
  { uses: ['secpol.issuer'], test: (get) => !get('secpol.issuer').startsWith('http://'),
    why: 'The API server rejects the SecurityPolicy: Envoy Gateway takes only an https issuer. With no policy, the shop opens with no sign-in.',
    err: 'The SecurityPolicy "shop-sign-in" is invalid: spec.oidc.provider.issuer: Invalid value: "http://id.example.com/realms/shop": spec.oidc.provider.issuer in body should match \'^https://[^/?#@]+(/[^?#]*)?$\'' },
  { uses: POLICY_USES, test: not('secpol.issuer', 'https://id.example.com'),
    why: (get) => `Keycloak has no discovery document at https://id.example.com/.well-known/openid-configuration, because the address leaves out the realm.${attached(get)
      ? refusedPolicy('OIDC: failed fetching openid-configuration from issuer URL: https://id.example.com, status code: 404.') : LATER}`,
    err: 'HTTP/2 500' },
  { uses: POLICY_USES, test: not('secpol.issuer', `${ISSUER}/protocol/openid-connect/auth`),
    why: (get) => `That address is Keycloak's sign-in page, not its issuer. Envoy Gateway adds /.well-known/openid-configuration to it, and Keycloak answers 404.${attached(get)
      ? refusedPolicy(`OIDC: failed fetching openid-configuration from issuer URL: ${ISSUER}/protocol/openid-connect/auth, status code: 404.`) : LATER}`,
    err: 'HTTP/2 500' },
  { uses: ['secpol.secret', ...POLICY_USES], test: is('secpol.secret', 'oidc-client'),
    why: (get) => `shop-tls is the TLS certificate's Secret, and it lives in infra, beside the Gateway. The policy looks for its client secret in its own namespace, default.${
      !attached(get) ? LATER : get('secpol.issuer') !== ISSUER ? ' Envoy Gateway checks the issuer first, so the policy\'s status names the issuer problem until you fix it, and then this one.' : refusedPolicy('OIDC: secret default/shop-tls does not exist.')}`,
    err: 'HTTP/2 500' },
  { uses: ['secpol.redirect', 'secpol.secret', ...POLICY_USES], test: is('secpol.redirect', REDIRECT),
    why: (get) => {
      const ready = attached(get) && get('secpol.issuer') === ISSUER && get('secpol.secret') === 'oidc-client';
      return `${get('secpol.redirect')} is not the redirect address Keycloak registered for the client shop.${ready
        ? ' Envoy Gateway sends the visitor to Keycloak with it, and Keycloak refuses the sign-in with 400 and the page Invalid parameter: redirect_uri.'
        : (attached(get) ? ' This matters once Envoy Gateway accepts the policy.' : LATER)}`;
    } },
];

// ---------- The ten stages ----------

const DOCS = {
  k8s: { label: 'Kubernetes', href: '/docs/kubernetes/' },
  res: { label: 'Kubernetes Resources', href: '/docs/kubernetes_resources/' },
  dns: { label: 'CoreDNS', href: '/docs/coredns/' },
  ctr: { label: 'containerd', href: '/docs/containerd/' },
  envoy: { label: 'Envoy', href: '/docs/envoy/' },
  network: { label: 'Networking', href: '/docs/networking/' },
  tls: { label: 'TLS Certificates', href: '/docs/tls_certificates/' },
  cm: { label: 'cert-manager', href: '/docs/cert_manager/' },
  sec: { label: 'Kubernetes Security', href: '/docs/kubernetes_security/' },
  kc: { label: 'Keycloak', href: '/docs/keycloak/' },
};

export const SCENARIOS = [
  {
    key: 'deployment',
    title: 'Run the App as a Deployment',
    goal: 'Two pods run web 1.4, and kubectl rollout status says the Deployment rolled out.',
    story: 'You run a small online shop on Kubernetes, and this board grows into the whole shop over ten stages. Its web app ships as a container image. A Deployment keeps a set number of identical pods running from that image and replaces any pod that dies. It finds its own pods by label: labels are name tags in the pod template, and the selector, matchLabels, is the query that must match them.',
    facts: ['The release to ship is web 1.4: the image web, tag 1.4, in the shop registry registry.example.com. Its tags are plain version numbers.',
      'An image name with no registry host in front, such as web:1.4, means Docker Hub.',
      'The pod template labels every web pod app: web.',
      'The shop must keep serving while one pod restarts, so it runs two copies.',
      'kubectl rollout status watches a rollout, the Deployment bringing its pods to the version you applied: it prints successfully rolled out once they are up, or an error once the progress deadline, 10 minutes, passes without progress.',
      'The app listens on port 8080, and the container names that port http. Everything here runs in the namespace default.'],
    success: 'deployment "web" successfully rolled out. Two web pods run 1.4.',
    verb: 'Apply Manifest', output: 'kubectl Output',
    learn: [DOCS.k8s, DOCS.res, DOCS.ctr],
    parts: [
      kubectlPart('# Your laptop, with kubectl pointed at\n# the shop cluster.\nkubectl apply -f web.yaml\nkubectl rollout status deployment/web\nkubectl get pods -l app=web'),
      { id: 'deploy', kind: 'Deployment', name: 'web', ...AT.deploy, yaml: DEPLOY_1,
        options: { replicas: ['1', '2'], match: ['web', 'web-app'], image: [IMAGE_14, 'registry.example.com/web:v1.4', 'web:1.4'] } },
      registryPart,
    ],
    links: [
      { id: 'l_apply', from: 'kubectl', to: 'deploy', label: 'kubectl apply',
        ok: 'The API server accepts the Deployment: its selector matches the template labels, and it asks for two pods.',
        rules: [MATCH_RULE, REPLICAS_RULE] },
      { id: 'l_pull', from: 'deploy', to: 'registry', label: 'pulls web:1.4',
        ok: 'The kubelet pulls registry.example.com/web:1.4 and starts both pods.',
        rules: [HUB_RULE, TAG14_RULE] },
    ],
    route: ['l_apply', 'l_pull'],
    solution: { 'deploy.replicas': '2', 'deploy.match': 'web', 'deploy.image': IMAGE_14 },
    command: 'kubectl apply -f web.yaml\nkubectl rollout status deployment/web\nkubectl get pods -l app=web',
    stdout: ['deployment.apps/web created',
      'Waiting for deployment "web" rollout to finish: 0 of 2 updated replicas are available...',
      'Waiting for deployment "web" rollout to finish: 1 of 2 updated replicas are available...',
      'deployment "web" successfully rolled out',
      'NAME                   READY   STATUS    RESTARTS   AGE',
      'web-66bd665699-br5qn   1/1     Running   0          1s',
      'web-66bd665699-gmd46   1/1     Running   0          1s'],
  },
  {
    key: 'service',
    title: 'Give the App a Stable Name With a Service',
    goal: 'A pod in the cluster gets HTTP/1.1 200 OK from http://web/.',
    story: 'Each pod gets a new address when it is replaced, so nothing should call a pod directly. A Service gives the web pods one name and one address that stay put: its ClusterIP, a virtual address that works only inside the cluster. Its selector picks the pods by label, the same way the Deployment\'s matchLabels does, and it forwards each connection to the port in the pod that targetPort names. The cluster DNS answers the Service\'s name.',
    facts: ['The web pods from stage 1 carry the label app: web and listen on port 8080, which the container names http.',
      'Clients call the Service on port 80, the port http:// uses when the address names none.',
      'In the namespace default, the short name web and the full name web.default.svc.cluster.local both find the Service.',
      'kubectl get endpointslices lists the pod addresses and the port the Service sends to; <unset> means it has none.',
      'kubectl run --rm starts a throwaway pod in default, runs one command and deletes the pod, so no test pod stays behind.'],
    success: 'HTTP/1.1 200 OK: shop web 1.4. The name web finds the Service, and the Service forwards to port 8080 in a web pod.',
    verb: 'Run curl', output: 'kubectl Output',
    learn: [DOCS.res, DOCS.dns, DOCS.k8s],
    parts: [
      kubectlPart(`${ENDPOINTS}\n${RUN_CLIENT}`, { options: { host: ['web', 'web.svc.cluster.local', 'localhost'] } }),
      { id: 'svc', kind: 'Service', name: 'web', ...AT.svc, yaml: SERVICE_WEB,
        options: { selector: ['web', 'web-app'], port: ['80', '8080'], target: ['http', '80', 'web'] } },
      { id: 'deploy', kind: 'Deployment', name: 'web', ...AT.deploy, fixed: true, yaml: DEPLOY_1, given: GIVEN_1, options: {} },
    ],
    links: [
      { id: 'l_dns', from: 'kubectl', to: 'svc', label: 'http://web/',
        ok: 'The cluster DNS turns web into the Service\'s address, and the Service offers port 80.',
        rules: DNS_RULES },
      { id: 'l_ep', from: 'svc', to: 'deploy', label: 'selects',
        ok: 'The Service selects the pods labelled app: web and forwards to their port named http, 8080.',
        rules: SELECT_RULES },
    ],
    route: ['l_dns', 'l_ep'],
    solution: { 'kubectl.host': 'web', 'svc.selector': 'web', 'svc.port': '80', 'svc.target': 'http' },
    command: `${ENDPOINTS}\n${RUN_CLIENT_CMD}`,
    stdout: ['NAME        ADDRESSTYPE   PORTS   ENDPOINTS                 AGE', 'web-6bbmw   IPv4          8080    10.244.1.93,10.244.2.94   4s',
      'HTTP/1.1 200 OK', 'Content-Type: text/plain', 'Content-Length: 37', '', 'shop web 1.4 on web-66bd665699-n5jm4'],
  },
  {
    key: 'probes',
    title: 'Keep Unready Pods Out of the Service With Probes and Requests',
    goal: 'A new web pod gets traffic only once it answers /healthz, and each pod fits a node and its memory limit.',
    story: 'web 1.4 needs about 20 seconds after it starts to load its cache, and until then it answers 503 warming up: right after a restart, the curl from stage 2 can land on such a pod. A readiness probe asks a pod whether it can take traffic, and the Service sends traffic only to Ready pods. A liveness probe asks whether a pod is stuck, and the kubelet restarts a container that fails it. Requests tell the scheduler what to reserve on a node; a memory limit is a hard ceiling.',
    facts: ['web answers GET /healthz with 503 while it warms up and 200 once it is ready. Any other path it does not serve, such as /health, answers 404.',
      'A probe runs against the pod: its port is the container port, 8080, named http. Port 80 exists only on the Service.',
      'web holds about 115 MiB of memory once it has started.',
      'CPU is counted in cores: 250m is a quarter of a core, and 250 is 250 cores. Each of the cluster\'s nodes has 16 cores.',
      'When a container sets only a memory limit, Kubernetes uses that limit as its memory request too.',
      'You apply the change to the running Deployment, so it rolls out over the two pods from stage 2.'],
    success: 'deployment "web" successfully rolled out. Each new pod joined the Service only after /healthz answered 200.',
    verb: 'Apply Manifest', output: 'kubectl Output',
    learn: [DOCS.k8s, DOCS.res],
    parts: [
      kubectlPart(`kubectl apply -f web.yaml\nkubectl rollout status deployment/web\nkubectl get pods -l app=web\n${RUN_CLIENT}`, { given: { host: 'web' } }),
      { id: 'svc', kind: 'Service', name: 'web', ...AT.svc, fixed: true, yaml: SERVICE_WEB, given: GIVEN_SVC, options: {} },
      { id: 'deploy', kind: 'Deployment', name: 'web', ...AT.deploy, yaml: DEPLOY_3, given: GIVEN_1,
        options: { probe: ['readinessProbe', 'livenessProbe'], path: ['/healthz', '/health'], pport: ['http', '80'], cpu: ['250m', '250'], mem: ['256Mi', '64Mi'] } },
    ],
    links: [
      { id: 'l_dns', from: 'kubectl', to: 'svc', label: 'http://web/',
        ok: 'The cluster DNS turns web into the Service\'s address, and the Service offers port 80.', rules: DNS_RULES },
      { id: 'l_ep', from: 'svc', to: 'deploy', label: 'selects ready pods',
        ok: 'Each new pod fits the node and stays under its limit, and the Service sends it traffic only once /healthz answers 200.',
        rules: [...SELECT_RULES, ...PROBE_RULES] },
    ],
    route: ['l_dns', 'l_ep'],
    solution: { 'deploy.probe': 'readinessProbe', 'deploy.path': '/healthz', 'deploy.pport': 'http', 'deploy.cpu': '250m', 'deploy.mem': '256Mi' },
    command: `kubectl apply -f web.yaml\nkubectl rollout status deployment/web\nkubectl get pods -l app=web\n${RUN_CLIENT_CMD}`,
    stdout: ['deployment.apps/web configured',
      'Waiting for deployment "web" rollout to finish: 1 out of 2 new replicas have been updated...',
      'Waiting for deployment "web" rollout to finish: 2 old replicas are pending termination...',
      'Waiting for deployment "web" rollout to finish: 1 old replicas are pending termination...',
      'deployment "web" successfully rolled out',
      'NAME                   READY   STATUS        RESTARTS   AGE',
      'web-66bd665699-5zlcm   1/1     Terminating   0          64s',
      'web-695d8c859b-gh9h5   1/1     Running       0          21s',
      'web-695d8c859b-pdgwd   1/1     Running       0          42s',
      'HTTP/1.1 200 OK', 'Content-Type: text/plain', 'Content-Length: 37', '', 'shop web 1.4 on web-695d8c859b-pdgwd'],
  },
  {
    key: 'rollout',
    title: 'Roll Out a New Version and Roll It Back',
    goal: 'web 1.5 replaces 1.4 with two pods ready the whole time, and one command takes the shop back to 1.4.',
    story: 'kubectl set image changes the image in the Deployment\'s pod template, and the Deployment replaces the pods a few at a time: a rolling update. Each version of the template gets its own ReplicaSet, the object that keeps that version\'s pods running, and the rollout scales the new ReplicaSet up as it scales the old one down. maxSurge is how many extra pods it may start above replicas, and maxUnavailable is how many of the wanted pods may be missing at once. Each change to the template is a revision, and kubectl rollout undo returns to the one before. Today 1.5 goes out, checkout breaks in it, and you go back to 1.4.',
    facts: ['The registry holds web 1.5 under the tag 1.5.',
      'kubectl set image takes container=image. The container in the web pods is named web.',
      'The shop must have two Ready pods at every moment of the rollout.',
      'maxSurge and maxUnavailable cannot both be 0.',
      'After kubectl rollout undo, set web.yaml back to 1.4 too, so the file and the cluster agree. kubectl warns you about this.'],
    success: 'deployment "web" successfully rolled out, twice: to 1.5 and back to 1.4, with two Ready pods throughout.',
    verb: 'Run Commands', output: 'kubectl Output',
    learn: [DOCS.k8s, DOCS.res],
    parts: [
      kubectlPart('kubectl apply -f web.yaml\nkubectl set image deployment/web \\\n  {{container}}=registry.example.com/web:{{tag}}\nkubectl rollout status deployment/web\nkubectl rollout history deployment/web\n# Checkout breaks in 1.5. Go back:\nkubectl rollout {{back}} deployment/web\nkubectl rollout status deployment/web',
        { options: { container: ['web', 'app'], tag: ['1.5', '1.5.0'], back: ['undo', 'restart', 'pause'] } }),
      { id: 'deploy', kind: 'Deployment', name: 'web', ...AT.deploy, yaml: DEPLOY_4, given: GIVEN_1,
        options: { surge: ['1', '0'], unavail: ['0', '1'] } },
      registryPart,
    ],
    links: [
      { id: 'l_apply', from: 'kubectl', to: 'deploy', label: 'set image, undo',
        ok: 'The Deployment takes the new settings, kubectl set image changes the container web, and kubectl rollout undo goes back one revision.',
        rules: [MATCH_RULE, REPLICAS_RULE, ...STRATEGY_RULES] },
      { id: 'l_pull', from: 'deploy', to: 'registry', label: 'pulls web:1.5',
        ok: 'The kubelet pulls registry.example.com/web:1.5, and each new pod is ready before an old one stops.',
        rules: [HUB_RULE, TAG14_RULE, TAG15_RULE] },
    ],
    route: ['l_apply', 'l_pull'],
    solution: { 'kubectl.container': 'web', 'kubectl.tag': '1.5', 'kubectl.back': 'undo', 'deploy.surge': '1', 'deploy.unavail': '0' },
    command: 'kubectl apply -f web.yaml\nkubectl set image deployment/web \\\n  {{kubectl.container}}=registry.example.com/web:{{kubectl.tag}}\nkubectl rollout status deployment/web\nkubectl rollout history deployment/web\nkubectl rollout {{kubectl.back}} deployment/web\nkubectl rollout status deployment/web',
    stdout: ['deployment.apps/web configured',
      'deployment.apps/web image updated',
      'Waiting for deployment "web" rollout to finish: 1 out of 2 new replicas have been updated...',
      'Waiting for deployment "web" rollout to finish: 2 old replicas are pending termination...',
      'Waiting for deployment "web" rollout to finish: 1 old replicas are pending termination...',
      'deployment "web" successfully rolled out',
      'deployment.apps/web ',
      'REVISION  CHANGE-CAUSE',
      '1         <none>',
      '2         <none>',
      '3         <none>',
      '',
      'Warning: resource deployments/web was previously managed with \'kubectl apply\'. Rolling back will not update the kubectl.kubernetes.io/last-applied-configuration annotation, which may cause unexpected behavior on future \'kubectl apply\' operations. Consider using \'kubectl apply\' with your previous configuration file instead.',
      'deployment.apps/web rolled back',
      'Waiting for deployment "web" rollout to finish: 1 out of 2 new replicas have been updated...',
      'Waiting for deployment "web" rollout to finish: 2 old replicas are pending termination...',
      'Waiting for deployment "web" rollout to finish: 1 old replicas are pending termination...',
      'deployment "web" successfully rolled out'],
  },
  {
    key: 'diagnose',
    title: 'Find Why a Pod Will Not Start',
    goal: 'The web 1.6 rollout finishes, and you found each cause with the command that shows it.',
    story: 'Your teammate changed web.yaml for 1.6 late last night. Version 1.6 reads its log level from a ConfigMap, an object that holds settings as keys and values outside the image, and it needs half a CPU core for its new search. The new pod does not start, and the two 1.4 pods still serve the shop because maxUnavailable is 0. Read before you change anything: events say why a container never ran, and logs say why a running container died.',
    facts: ['kubectl get pods shows a STATUS. Pending means no node took the pod; ErrImagePull and ImagePullBackOff mean the image cannot be pulled; CreateContainerConfigError means the container\'s settings cannot be built; CrashLoopBackOff means the container runs and keeps dying.',
      'kubectl describe pod ends with the pod\'s events: the scheduler\'s and the kubelet\'s messages.',
      'kubectl logs --previous prints the output of the container\'s run that ended last.',
      'The registry holds web 1.6 under the tag 1.6. Half a core is 500m.',
      'web 1.6 accepts LOG_LEVEL debug, info, warn or error; the shop runs info.',
      'A fix to web.yaml changes the pod template, so the Deployment starts a new pod with a new name: run kubectl get pods again and use that name. A fix to web-config alone keeps the same pod: the kubelet reads the ConfigMap again the next time it tries to start the container.'],
    success: 'deployment "web" successfully rolled out. Two web pods run 1.6, and the last 1.4 pod is terminating.',
    verb: 'Run Commands', output: 'kubectl Output',
    learn: [DOCS.k8s, DOCS.res, DOCS.ctr],
    parts: [
      kubectlPart(`$ kubectl get pods -l app=web\nNAME                   READY   STATUS\nweb-695d8c859b-skwsd   1/1     Running\nweb-695d8c859b-vsczg   1/1     Running\n${POD}    0/1     Pending\n$ kubectl {{look}}\n$ kubectl {{crash}}`,
        { options: { look: [LOOK_RIGHT, LOOK_LOGS, LOOK_DEPLOY], crash: [CRASH_RIGHT, LOOK_RIGHT] } }),
      { id: 'deploy', kind: 'Deployment', name: 'web', ...AT.deploy, fixed: true, yaml: DEPLOY_5,
        options: { image: ['registry.example.com/web:1.6.0', IMAGE_16], cpu: ['500', '500m'] } },
      { id: 'cm', kind: 'ConfigMap', name: 'web-config', ...AT.cm, yaml: CONFIGMAP,
        options: { key: ['log-level', 'LOG_LEVEL'], level: ['verbose', 'info'] } },
      registryPart,
    ],
    links: [
      { id: 'l_look', from: 'kubectl', to: 'deploy', label: 'describe pod',
        ok: 'The pod\'s events name each cause before the container runs: FailedScheduling, a failed pull, a missing key.',
        rules: DIAG_RULES },
      { id: 'l_pull', from: 'deploy', to: 'registry', label: 'pulls web:1.6',
        ok: 'The kubelet pulls registry.example.com/web:1.6.', rules: [TAG16_RULE] },
      { id: 'l_cfg', from: 'deploy', to: 'cm', label: 'reads LOG_LEVEL', kind: 'ref',
        ok: 'The container starts with LOG_LEVEL info from web-config, and kubectl logs --previous is where a crash would show.',
        rules: CONFIG_RULES },
    ],
    route: ['l_look', 'l_pull', 'l_cfg'],
    solution: { 'kubectl.look': LOOK_RIGHT, 'kubectl.crash': CRASH_RIGHT, 'deploy.image': IMAGE_16, 'deploy.cpu': '500m', 'cm.key': 'LOG_LEVEL', 'cm.level': 'info' },
    command: 'kubectl apply -f web-config.yaml -f web.yaml\nkubectl rollout status deployment/web\nkubectl get pods -l app=web',
    // The last fix, LOG_LEVEL info, changes only web-config, so the pod that
    // crashed on verbose starts again with info and the Deployment is unchanged.
    stdout: ['configmap/web-config configured', 'deployment.apps/web unchanged',
      'Waiting for deployment "web" rollout to finish: 1 out of 2 new replicas have been updated...',
      'Waiting for deployment "web" rollout to finish: 2 old replicas are pending termination...',
      'Waiting for deployment "web" rollout to finish: 1 old replicas are pending termination...',
      'deployment "web" successfully rolled out',
      'NAME                   READY   STATUS        RESTARTS      AGE',
      'web-695d8c859b-d7p22   1/1     Terminating   0             12m',
      'web-74fb5d7fb7-7bgsc   1/1     Running       4 (96s ago)   2m56s',
      'web-74fb5d7fb7-plpk5   1/1     Running       0             21s'],
  },
  {
    key: 'gateway',
    title: 'Let the Internet In Through a Gateway',
    goal: `A browser outside the cluster gets HTTP/1.1 200 OK from http://${HOST}/.`,
    story: 'The Service web answers only inside the cluster. The Gateway API opens a way in with three objects. A GatewayClass names the controller that does the work. A Gateway asks that controller for an entrance, and each of its listeners opens one port for one hostname. An HTTPRoute sends requests for a host and path to a Service, and it names the Gateway it joins in its parentRef. The platform team owns the Gateway in infra and you own the route in default, so each side sets its half of the handshake.',
    facts: ['The cluster runs Envoy Gateway v1.10.1. Its GatewayClass is named eg.',
      `For each Gateway it accepts, Envoy Gateway runs an Envoy Deployment and a Service of type LoadBalancer in envoy-gateway-system, with one port per working listener. ${HOST} points at that Service's address.`,
      'allowedRoutes says which namespaces a listener takes routes from: Same (its own), All (every namespace), or Selector (namespaces whose labels match).',
      'The platform team labels each namespace that may use the shared Gateway shared-gateway-access=true. The namespace default carries it.',
      'A parentRef with no namespace means the route\'s own namespace. A backendRef names a Service and the Service\'s port.',
      'The web Service and Deployment are the ones you built; web now runs 1.6.'],
    success: `HTTP/1.1 200 OK from http://${HOST}/: the request went through the Envoy LoadBalancer Service and the Envoy pods, matched the HTTPRoute shop and reached a web pod.`,
    verb: 'Send Request', output: 'curl Output',
    learn: [DOCS.res, DOCS.envoy, DOCS.network],
    parts: [
      browserPart(`# A visitor on the internet.\ncurl -sS -i http://${HOST}/`),
      envoyService('80'),
      envoyDeployment,
      envoyController,
      { id: 'gc', kind: 'GatewayClass', icon: 'server', name: 'eg', ...AT.gc, fixed: true, yaml: GATEWAY_CLASS, options: {} },
      { id: 'gw', kind: 'Gateway', icon: 'gateway', name: 'shop', ...AT.gw, yaml: GATEWAY_HTTP,
        options: { cls: ['eg', 'envoy-gateway'], from: ['Selector', 'All', 'Same'] } },
      { id: 'route', kind: 'HTTPRoute', icon: 'router', name: 'shop', ...AT.route, yaml: HTTP_ROUTE,
        options: { gwns: ['infra', 'default'], svc: ['web', 'shop'], svcport: ['80', '8080'] } },
      { id: 'svc', kind: 'Service', name: 'web', ...AT.svc, fixed: true, yaml: SERVICE_WEB, given: GIVEN_SVC, options: {} },
      { id: 'deploy', kind: 'Deployment', name: 'web', lang: 'Text', ...AT.deploy, fixed: true, yaml: DEPLOY_SHORT, options: {} },
    ],
    links: [
      { id: 'l_lb', from: 'browser', to: 'esvc', label: 'http :80',
        ok: 'The load balancer address answers on port 80.', rules: [CLASS_RULE] },
      { id: 'l_envoy', from: 'esvc', to: 'edeploy', label: 'selects',
        ok: 'The LoadBalancer Service sends the connection to an Envoy pod.', rules: [CLASS_RULE] },
      { id: 'l_class', from: 'gw', to: 'gc', label: 'class', kind: 'ref',
        ok: 'The Gateway names the class eg. Envoy Gateway takes it, marks it Accepted and Programmed, and gives it an address.', rules: [CLASS_RULE] },
      { id: 'l_attach', from: 'gw', to: 'route', label: 'parentRef', kind: 'ref',
        ok: `The http listener admits routes from labelled namespaces, and the HTTPRoute shop in default joins it for ${HOST}.`,
        rules: ATTACH_RULES },
      { id: 'l_back', from: 'route', to: 'svc', label: 'backendRef', kind: 'ref',
        ok: 'The route sends matching requests to the Service web on its port 80.', rules: BACKEND_RULES },
      { id: 'l_ep', from: 'svc', to: 'deploy', label: 'selects',
        ok: 'The Service selects the pods labelled app: web, port http.', rules: SELECT_RULES },
      // The data path: Envoy Gateway programs Envoy with the pod addresses
      // from the Service's EndpointSlice, so traffic skips the ClusterIP.
      { id: 'l_pods', from: 'edeploy', to: 'deploy', label: 'to pods :8080', needs: ['route', 'svc'],
        ok: 'Envoy sends each request straight to a ready web pod on port 8080: Envoy Gateway reads the pod addresses from the Service\'s EndpointSlice and skips the ClusterIP.', rules: [] },
    ],
    route: ['l_lb', 'l_envoy', 'l_class', 'l_attach', 'l_back', 'l_ep', 'l_pods'],
    solution: { 'gw.cls': 'eg', 'gw.from': 'Selector', 'route.gwns': 'infra', 'route.svc': 'web', 'route.svcport': '80' },
    command: `curl -sS -i http://${HOST}/`,
    stdout: ['HTTP/1.1 200 OK', 'server: web', 'content-length: 37', '', 'shop web 1.6 on web-74fb5d7fb7-wxsh4'],
  },
  {
    key: 'tls',
    title: 'Serve It Over HTTPS With a Managed Certificate',
    goal: `The browser opens https://${HOST}/ and trusts the certificate.`,
    story: 'An HTTPS listener ends the encrypted connection at the Gateway, with a certificate and key it reads from a Secret. cert-manager makes that Secret for you: a Certificate says which names to cover and which Secret to write, and its issuerRef names who signs. Here the signer is the shop\'s own private certificate authority, an Issuer in infra, so no request leaves the cluster. Because the Gateway and the Secret share the namespace infra, the listener reads it with no extra grant.',
    facts: ['cert-manager v1.22.0 runs in the namespace cert-manager. It writes each Certificate\'s Secret into the Certificate\'s own namespace.',
      'An Issuer serves Certificates in its own namespace only; a ClusterIssuer serves the whole cluster. shop-ca is an Issuer in infra.',
      'A listener\'s certificateRefs with no namespace means the Gateway\'s namespace, infra. Reading a Secret in another namespace takes a ReferenceGrant there.',
      'The shop\'s browsers trust certificates that shop-ca signs.',
      'A wildcard name such as *.shop.example.com covers exactly one label in its place: a.shop.example.com, not shop.example.com.',
      'The HTTPRoute shop needs no change: its parentRef names no listener, so it joins every listener that admits it.'],
    success: `HTTP/2 200 from https://${HOST}/. cert-manager issued shop-tls into infra, and the https listener serves it.`,
    verb: 'Send Request', output: 'curl Output',
    learn: [DOCS.tls, DOCS.cm, DOCS.res],
    parts: [
      browserPart(`# A visitor on the internet.\ncurl -sS -i https://${HOST}/`),
      envoyService('80, 443'),
      { id: 'gw', kind: 'Gateway', icon: 'gateway', name: 'shop', ...AT.gw, fixed: true, yaml: GATEWAY_HTTPS, given: { from: 'Selector' },
        options: { mode: ['Terminate', 'Passthrough'] } },
      { id: 'cert', kind: 'Certificate', icon: 'certificate', name: 'shop-tls', ...AT.cert, yaml: CERTIFICATE,
        options: { ns: ['infra', 'default'], secret: ['shop-tls', 'web-tls'], dns: [HOST, `*.${HOST}`, 'example.com'], kind: ['Issuer', 'ClusterIssuer'] } },
      { id: 'issuer', kind: 'Issuer', icon: 'key', name: 'shop-ca', ...AT.issuer, fixed: true, yaml: ISSUER_YAML, options: {} },
      { id: 'certmgr', kind: 'Deployment', name: 'cert-manager', lang: 'Text', ...AT.certmgr, fixed: true,
        yaml: '# cert-manager v1.22.0 watches Certificates,\n# asks their issuer to sign, and writes the\n# key pair to the Secret secretName names.\nnamespace: cert-manager', options: {} },
      tlsSecret,
      caSecret,
    ],
    links: [
      { id: 'l_https', from: 'browser', to: 'esvc', label: 'https :443',
        ok: 'The load balancer offers port 443, and the certificate it serves names shop.example.com.', rules: HTTPS_RULES },
      { id: 'l_tls', from: 'gw', to: 'tlssecret', needs: ['cert'], label: 'certificateRefs', kind: 'ref',
        ok: 'The https listener reads the Secret shop-tls in its own namespace, infra.', rules: TLS_RULES },
      { id: 'l_issue', from: 'cert', to: 'issuer', label: 'issuerRef', kind: 'ref',
        ok: 'The Issuer shop-ca in infra signs the certificate.', rules: ISSUE_RULES },
      { id: 'l_sign', from: 'certmgr', to: 'cert', label: 'issues', kind: 'ref',
        ok: 'cert-manager turns the Certificate into the Secret shop-tls and renews it before it expires.', rules: [] },
      { id: 'l_cakey', from: 'issuer', to: 'casecret', label: 'ca.secretName', kind: 'ref',
        ok: 'The Issuer shop-ca signs with the key pair in the Secret shop-ca.', rules: [] },
    ],
    route: ['l_https', 'l_tls', 'l_issue'],
    solution: { 'gw.mode': 'Terminate', 'cert.ns': 'infra', 'cert.secret': 'shop-tls', 'cert.dns': HOST, 'cert.kind': 'Issuer' },
    command: `kubectl apply -f certificate.yaml -f gateway.yaml\nkubectl -n infra wait --for=condition=Ready certificate/shop-tls\ncurl -sS -i https://${HOST}/`,
    stdout: ['certificate.cert-manager.io/shop-tls created', 'gateway.gateway.networking.k8s.io/shop configured',
      'certificate.cert-manager.io/shop-tls condition met',
      'HTTP/2 200 ', 'server: web', 'content-type: text/plain', 'content-length: 37', '', 'shop web 1.6 on web-54f87bbb95-t2jf8'],
  },
  {
    key: 'config',
    title: 'Point the Web App at the API With a ConfigMap',
    goal: `https://${HOST}/api/ answers with the API's status.`,
    story: 'The shop now has an API, run by another team in the same namespace. web 1.6 finds it through the environment variable API_URL, which comes from the ConfigMap web-config you made in stage 5, so the address is not baked into the image. A client inside the cluster calls a Service by name and by the Service\'s port.',
    facts: ['The API\'s Service is api. It offers port 80 and forwards to port 3000 in the api pods.',
      'web answers /api/ with what API_URL answers. When it cannot reach it, it answers 502 with the error, and with no API_URL at all it answers API_URL is not set.',
      'A container reads its environment once, when it starts. Changing only the ConfigMap does not reach running pods; changing the Deployment\'s env starts new pods that read it.',
      'web-config already holds LOG_LEVEL: info from stage 5.'],
    success: `{"api": "2.0", "status": "ok"} from https://${HOST}/api/. The new web pods read API_URL from web-config and call the Service api.`,
    verb: 'Apply Manifest', output: 'kubectl Output',
    learn: [DOCS.res, DOCS.dns],
    parts: [
      kubectlPart(`kubectl apply -f web-config.yaml -f web.yaml\nkubectl rollout status deployment/web\ncurl -sS https://${HOST}/api/`),
      { id: 'deploy', kind: 'Deployment', name: 'web', ...AT.deploy, fixed: true, yaml: DEPLOY_8,
        options: { cmname: ['web-config', 'api-config'], key: ['API_URL', 'api-url'] } },
      { id: 'cm', kind: 'ConfigMap', name: 'web-config', ...AT.cm, yaml: CONFIGMAP_8, given: { key: 'LOG_LEVEL', level: 'info' },
        options: { host: ['api', 'localhost', 'api-svc'], port: ['80', '3000'] } },
      API_SERVICE,
      API_DEPLOY,
    ],
    links: [
      { id: 'l_cfg', from: 'deploy', to: 'cm', label: 'reads API_URL', kind: 'ref',
        ok: 'The new web pods start with API_URL from the key API_URL in web-config.', rules: CFG_RULES },
      { id: 'l_call', from: 'deploy', to: 'apisvc', label: 'API_URL', needs: ['cm'],
        ok: 'API_URL names the Service api and its port 80.', rules: CALL_RULES },
      { id: 'l_api', from: 'apisvc', to: 'api', label: 'selects',
        ok: 'The Service api forwards to port 3000 in the api pods.', rules: [] },
    ],
    route: ['l_cfg', 'l_call', 'l_api'],
    solution: { 'deploy.cmname': 'web-config', 'deploy.key': 'API_URL', 'cm.host': 'api', 'cm.port': '80' },
    command: `kubectl apply -f web-config.yaml -f web.yaml\nkubectl rollout status deployment/web\ncurl -sS https://${HOST}/api/`,
    stdout: ['configmap/web-config configured', 'deployment.apps/web configured', 'deployment "web" successfully rolled out', '{"api": "2.0", "status": "ok"}'],
  },
  {
    key: 'netpol',
    title: 'Let Only Web Reach the API With a NetworkPolicy',
    goal: 'The shop and its /api/ still answer, and the report job cannot reach the API.',
    story: 'By default every pod can call every other pod. A NetworkPolicy selects pods and lists who may reach them; once any policy selects a pod, the network drops everything no policy allows. Start with a default deny for the whole namespace, then allow each path the shop needs: Envoy to web, and web to api. The report job has no business with the API.',
    facts: ['podSelector: {} selects every pod in the namespace. policyTypes says which direction a policy locks: Ingress (traffic in), Egress (traffic out), or both.',
      'This stage locks traffic in. A policy that denies Egress also blocks the DNS lookups pods make to kube-dns on port 53, unless another policy allows them.',
      'The Envoy pods run in the namespace envoy-gateway-system. Every namespace carries the label kubernetes.io/metadata.name with its own name.',
      'A NetworkPolicy port is the port on the pod, as a probe\'s is: web listens on 8080 and api on 3000.',
      'The web pods carry app=web, the api pods app=api, and the report job app=report.',
      'The kubelet probes each pod from the pod\'s own node, and NetworkPolicy does not block that, so readiness probes keep passing under a default deny.',
      'The cluster\'s network plugin enforces NetworkPolicy. With a plugin that does not, the API server still accepts the policies and nothing is blocked.'],
    success: `https://${HOST}/api/ answers {"api": "2.0", "status": "ok"}, and the report job's call to api times out.`,
    verb: 'Apply Policies', output: 'curl Output',
    learn: [DOCS.sec, DOCS.network],
    parts: [
      { id: 'np', kind: 'NetworkPolicy', name: 'netpol.yaml', ...AT.np, yaml: POLICIES,
        options: { types: ['[Ingress]', '[Ingress, Egress]'], gwns: ['envoy-gateway-system', 'infra'], from: ['web', 'report'], port: ['3000', '80'] } },
      envoyDeployment,
      { id: 'deploy', kind: 'Deployment', name: 'web', lang: 'Text', ...AT.deploy, fixed: true, yaml: DEPLOY_SHORT, options: {} },
      API_SERVICE,
      API_DEPLOY,
      { id: 'job', kind: 'Job', name: 'report', lang: 'Text', ...AT.job, fixed: true,
        yaml: `# A reporting job, labelled app=report.\n# It has no business with the API.\nimage: ${CURL_IMAGE}\nargs: curl -sS --max-time 20 http://api/`, options: {} },
    ],
    links: [
      { id: 'l_gwin', from: 'edeploy', to: 'deploy', label: 'Envoy to :8080', needs: ['np'],
        ok: 'web-from-gateway lets the Envoy pods from envoy-gateway-system reach web on 8080.',
        rules: [{ uses: ['np.gwns'], test: is('np.gwns', 'envoy-gateway-system'),
          why: 'The Gateway object lives in infra, but the Envoy pods that carry the traffic run in envoy-gateway-system. The policy admits pods from infra, where none send traffic, so the network drops Envoy\'s connections to web, and after its 10-second connect timeout Envoy answers 503.',
          err: 'upstream connect error or disconnect/reset before headers. reset reason: connection timeout' }] },
      { id: 'l_call', from: 'deploy', to: 'apisvc', label: 'API_URL', needs: ['np'],
        ok: 'web looks up api through kube-dns and calls it: egress stays open.',
        rules: [{ uses: ['np.types'], test: is('np.types', '[Ingress]'),
          why: 'default-deny now locks Egress too, and no policy allows any traffic out, so the web pods cannot even ask kube-dns for the name api. web answers 502. If you deny egress, allow UDP and TCP port 53 to kube-dns first, then each call a pod makes.',
          err: 'api: <urlopen error [Errno -3] Try again>' }] },
      { id: 'l_pol', from: 'np', to: 'api', label: 'lets web in', kind: 'ref',
        ok: 'api-from-web lets the web pods reach the api pods on 3000.',
        rules: [
          { uses: ['np.from'], test: is('np.from', 'web'),
            why: 'api-from-web admits only the pods labelled app=report. The network drops web\'s calls to api, they time out, and web answers 502.',
            err: 'api: <urlopen error timed out>' },
          { uses: ['np.port'], test: is('np.port', '3000'),
            why: 'A NetworkPolicy port is the port on the pod, 3000, not the Service\'s port 80: the Service has already turned 80 into 3000 by the time the packet reaches the pod. The network drops web\'s calls, they time out, and web answers 502.',
            err: 'api: <urlopen error timed out>' },
        ] },
      { id: 'l_deny', from: 'job', to: 'api', label: 'must be blocked', kind: 'deny', needs: ['np'],
        ok: 'The policies drop the report job. Its call to api times out, as intended.',
        rules: [
          { uses: ['np.from', 'np.types'], test: (get) => !(get('np.from') === 'report' && get('np.types') === '[Ingress]'),
            why: 'api-from-web lets the report job in: kubectl logs job/report shows the API\'s answer. Only web should reach the api pods.',
            err: '{"api": "2.0", "status": "ok"}' },
          { uses: ['np.from', 'np.types'], test: not('np.from', 'report'),
            why: 'api-from-web admits the report job. Today the Egress deny happens to stop it, because no connection may leave its pod, so its call times out; but the policy that guards the API lets it in, so the day an egress rule lets it out, it gets through. Only web should reach the api pods.',
            err: 'curl: (28) Connection timed out after 20002 milliseconds' },
        ] },
    ],
    route: ['l_gwin', 'l_call', 'l_pol'],
    solution: { 'np.types': '[Ingress]', 'np.gwns': 'envoy-gateway-system', 'np.from': 'web', 'np.port': '3000' },
    command: `kubectl apply -f netpol.yaml\ncurl -sS https://${HOST}/api/\nkubectl logs job/report`,
    stdout: ['networkpolicy.networking.k8s.io/default-deny created', 'networkpolicy.networking.k8s.io/web-from-gateway created',
      'networkpolicy.networking.k8s.io/api-from-web created', '{"api": "2.0", "status": "ok"}',
      'curl: (28) Connection timed out after 20002 milliseconds'],
  },
  {
    key: 'oidc',
    title: 'Add Sign-In With OIDC',
    goal: 'A visitor must sign in at the identity provider before the shop opens.',
    story: 'The app has no login of its own, and Envoy Gateway can do the sign-in for it with OIDC (OpenID Connect), the standard way to hand sign-in to an identity provider: the provider checks the password and sends the visitor back with proof of who they are. The issuer is the provider\'s own address, where it publishes its settings, and the redirect URI is the address on the shop where the provider sends the visitor back. A SecurityPolicy attaches to the HTTPRoute: Envoy sends a new visitor to the provider, takes the answer at the redirect URI, and lets the request through only with a valid session. Envoy Gateway and the provider must agree on the issuer, the client secret and the redirect URI.',
    facts: [`The identity provider is Keycloak, outside the cluster. Its issuer is ${ISSUER}. Its certificate comes from a public certificate authority, which Envoy Gateway and Envoy trust out of the box, so the policy needs no TLS settings of its own.`,
      `Keycloak allows one redirect address for the client shop: ${REDIRECT}.`,
      'Envoy Gateway reads the discovery document at the issuer address plus /.well-known/openid-configuration when it applies the policy.',
      'The client secret Keycloak issued is in the Secret oidc-client in default, under the key client-secret.',
      'A SecurityPolicy names its target with no namespace, so the target must be in the policy\'s own namespace. The HTTPRoute shop and the Service web live in default; the Gateway shop and the Secret shop-tls live in infra.'],
    success: 'HTTP/2 302 to Keycloak\'s sign-in page. After the visitor signs in, Envoy takes the answer at /oauth2/callback, sets the session cookies, and the shop opens: HTTP/2 200.',
    verb: 'Send Request', output: 'curl Output',
    learn: [DOCS.envoy, DOCS.kc, DOCS.sec],
    parts: [
      browserPart(`# A visitor opens the shop.\ncurl -sS -i https://${HOST}/`),
      { id: 'idp', kind: 'Identity Provider', name: 'id.example.com', lang: 'Text', ...AT.idp, fixed: true,
        yaml: `# Keycloak, outside the cluster. Client:\nissuer: ${ISSUER}\nclient_id: shop\nredirect_uri: ${REDIRECT}`, options: {} },
      envoyService('80, 443'),
      { id: 'gw', kind: 'Gateway', icon: 'gateway', name: 'shop', lang: 'Text', ...AT.gw, fixed: true,
        yaml: `# The Gateway shop in infra, with the\n# http and https listeners you built.\nlisteners: http :80, https :443\nhostname: ${HOST}`, options: {} },
      { id: 'route', kind: 'HTTPRoute', icon: 'router', name: 'shop', ...AT.route, fixed: true, yaml: HTTP_ROUTE, given: ROUTE_GIVEN, options: {} },
      { id: 'secpol', kind: 'SecurityPolicy', icon: 'shield', name: 'shop-sign-in', ...AT.secpol,
        yaml: 'apiVersion: gateway.envoyproxy.io/v1alpha1\nkind: SecurityPolicy\nmetadata:\n  name: shop-sign-in\n  namespace: default\nspec:\n  targetRefs:\n    - group: gateway.networking.k8s.io\n      kind: {{kind}}\n      name: {{target}}\n  oidc:\n    provider:\n      issuer: {{issuer}}\n    clientID: shop\n    clientSecret:\n      name: {{secret}}\n    redirectURL: {{redirect}}',
        options: { kind: ['HTTPRoute', 'Gateway', 'Service'], target: ['shop', 'web'],
          issuer: [ISSUER, 'https://id.example.com', 'http://id.example.com/realms/shop', `${ISSUER}/protocol/openid-connect/auth`],
          secret: ['oidc-client', 'shop-tls'],
          redirect: [REDIRECT, 'http://shop.example.com/oauth2/callback', 'https://shop.example.com/callback'] } },
    ],
    links: [
      { id: 'l_in', from: 'browser', to: 'esvc', label: 'https :443', ok: 'The browser reaches Envoy over HTTPS.', rules: [] },
      { id: 'l_attach', from: 'gw', to: 'route', label: 'parentRef', kind: 'ref', ok: `The HTTPRoute shop takes every request for ${HOST}.`, rules: [] },
      { id: 'l_guard', from: 'secpol', to: 'route', label: 'protects', kind: 'ref',
        ok: 'The policy attaches to the HTTPRoute shop, so every request on the route needs a session.', rules: GUARD_RULES },
      { id: 'l_idp', from: 'secpol', to: 'idp', label: 'sign-in',
        ok: 'Envoy Gateway reads the discovery document at the issuer and the client secret from oidc-client, and Keycloak accepts the redirect address.',
        rules: IDP_RULES },
    ],
    route: ['l_in', 'l_attach', 'l_guard', 'l_idp'],
    solution: { 'secpol.kind': 'HTTPRoute', 'secpol.target': 'shop', 'secpol.issuer': ISSUER, 'secpol.secret': 'oidc-client', 'secpol.redirect': REDIRECT },
    command: `curl -sS -i https://${HOST}/`,
    stdout: ['HTTP/2 302 ',
      'location: https://id.example.com/realms/shop/protocol/openid-connect/auth?client_id=shop&code_challenge=aO3FgDyLyhLy0rx7cUTRsY0NsPSQ3PwJgJNzDPW82oE&code_challenge_method=S256&redirect_uri=https%3A%2F%2Fshop.example.com%2Foauth2%2Fcallback&response_type=code&scope=openid&state=eyJ1cmwiOiJodHRwczovL3Nob3AuZXhhbXBsZS5jb20vIiwiY3NyZl90b2tlbiI6IjY1Yzg2YzIxMmU3YzZmNWYuZXk2ZFJhQUY3R095SWZlbGMvWnJNdWcvWkd1TmxMZWVESy9wSCtueE5Nbz0iLCJmbG93X2lkIjoiNjVjODZjMjEyZTdjNmY1ZiJ9'],
  },
];

// The pack the Builder pages read. Every file in this folder exports one.
export const PACK = {
  key: 'kubernetes',
  order: 1,
  title: 'Cluster Builder',
  // The ten stages build one shop: each keeps what the last one built.
  grows: true,
  // The fence of a namespace whose name is too long for a narrow board shows a shorter label.
  groupLabels: { 'envoy-gateway-system': 'envoy-gateway' },
  blurb: 'Build one shop on Kubernetes in ten stages, from a Deployment to HTTPS, policies and sign-in.',
  topics: ['kubernetes', 'kubernetes_resources'],
  scenarios: SCENARIOS,
};
