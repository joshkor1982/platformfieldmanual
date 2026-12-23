// The nine Helm Builder stages tell one story, easy to hard. You build the
// chart for the shop's web app: a template reads values.yaml, production
// values override the defaults, a named helper keeps labels and selectors in
// step, a database chart comes from an OCI registry as a subchart and takes its
// values from the parent, and the chart runs first in the namespace dev. Then
// production in the namespace shop: preview the upgrade against the cluster,
// ship it so a failed rollout undoes itself, roll back a later upgrade that
// failed, and ship its fix with the right values. Each stage keeps what the one
// before built, so the board grows: where you run Helm and the chart's files
// outside the fence, the cluster inside it, with its namespaces dev and shop
// each in its own `group`.
//
// The game marks a blank as {{name}}, with no spaces. A Helm expression always
// has spaces inside its braces, such as {{ .Values.image.tag }}, so the game
// never reads one as a blank. A blank can sit inside one: in
// {{ .Values.{{tag}} }} the player picks the path after .Values.
//
// Every `command`, `stdout` and `err` line was captured in a lab on
// 2026-12-23: Helm 4.3.3 against a kind v0.33.0 cluster running Kubernetes
// v1.37.0 (containerd 2.3.4), with an OCI registry (CNCF Distribution 3.1.4,
// TLS from a throwaway lab CA, reached as registry.example.com on the lab's own
// Docker network) standing in for the shop's registry. The web image was a
// small stand-in that answers / with its version and /healthz with ok, and the
// postgresql chart was a stand-in pushed to that registry in the versions the
// cards list, running PostgreSQL 18.7. Stages 2 to 6 were rerun on Helm 3.22.2:
// the words match, except that Helm 3 prints no DESCRIPTION line after an
// install or upgrade, says cannot re-use where Helm 4 says cannot reuse, and
// prints each template error on one line, where Helm 4 breaks it over several.
// An `err` holds the lines that show the mistake, not every line the commands
// print. Dates, pod names, addresses and digests are from one run.

const IMAGE = 'registry.example.com/web';
const OCI = 'oci://registry.example.com/charts';
const is = (ref, want) => (get) => get(ref) === want;
const not = (ref, bad) => (get) => get(ref) !== bad;

const DOCS = {
  helm: { label: 'Helm', href: '/docs/helm/' },
  yaml: { label: 'YAML', href: '/docs/yaml/' },
  res: { label: 'Kubernetes Resources', href: '/docs/kubernetes_resources/' },
};
const VERSION = 'The terminal shows what Helm 4.3.3 and kubectl print on Kubernetes 1.37.';

// One place for every part on the shared board: where you run Helm in column
// 1, the chart's files in columns 2 and 3, all outside the fence; the cluster
// in columns 4 and 5, with the namespace dev on top, the API server in the
// middle and the namespace shop below.
const AT = {
  cli: { x: 1, y: 1, outside: true },
  pipeline: { x: 1, y: 2, outside: true },
  prod: { x: 1, y: 3, outside: true },
  registry: { x: 1, y: 4, outside: true },
  chart: { x: 2, y: 1, outside: true },
  values: { x: 2, y: 2, outside: true },
  dtpl: { x: 2, y: 3, outside: true },
  stpl: { x: 2, y: 4, outside: true },
  helpers: { x: 2, y: 5, outside: true },
  out: { x: 3, y: 1, outside: true },
  sub: { x: 3, y: 2, outside: true },
  pdb: { x: 3, y: 3, outside: true },
  deploy: { x: 4, y: 1, group: 'dev' },
  svc: { x: 5, y: 1, group: 'dev' },
  dbsvc: { x: 4, y: 2, group: 'dev' },
  canary: { x: 5, y: 2, group: 'dev' },
  api: { x: 4, y: 3 },
  pdeploy: { x: 4, y: 4, group: 'shop' },
  hist: { x: 5, y: 4, group: 'shop' },
};

// ---------- Parts that recur ----------

const cliPart = (yaml, extra = {}) => ({ id: 'cli', kind: 'Terminal', name: 'your machine', lang: 'Shell', ...AT.cli, fixed: true, yaml, options: {}, ...extra });
const pipelinePart = (yaml, extra = {}) => ({ id: 'pipeline', kind: 'Terminal', name: 'pipeline', lang: 'Shell', ...AT.pipeline, fixed: true, yaml, options: {}, ...extra });
const registryPart = { id: 'registry', kind: 'Registry', name: 'registry.example.com', lang: 'Text', ...AT.registry, fixed: true,
  yaml: '# An OCI registry. It stores the app\'s\n# images and the charts the app uses.\nweb                1.10 1.11 1.12 1.13\ncharts/postgresql  12.1.0 12.1.4\n                   12.4.2 13.0.0', options: {} };
const PROD_2 = '# prod.yaml, in your deploy repo.\nreplicaCount: 4\nimage:\n  tag: "1.11"   # last week\'s release';
const PROD_5 = `${PROD_2}\npostgresql:\n  enabled: false`;
const prodPart = (yaml, extra = {}) => ({ id: 'prod', kind: 'Values', name: 'prod.yaml', icon: 'file', lang: 'prod.yaml', ...AT.prod, fixed: true, yaml, options: {}, ...extra });
const devDeploy = (yaml) => ({ id: 'deploy', kind: 'Deployment', name: 'web', lang: 'Text', ...AT.deploy, fixed: true, yaml, options: {} });
const shopDeploy = (yaml) => ({ id: 'pdeploy', kind: 'Deployment', name: 'web', lang: 'Text', ...AT.pdeploy, fixed: true, yaml, options: {} });
const histPart = (yaml, extra = {}) => ({ id: 'hist', kind: 'Release', name: 'web', icon: 'secret', lang: 'helm history', ...AT.hist, fixed: true, yaml, options: {}, ...extra });

// ---------- Stage 1: values ----------

const DEPLOY_1 = `# web/templates/deployment.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: {{ .Release.Name }}
spec:
  replicas: {{ .Values.{{replicas}} }}
  selector:
    matchLabels:
      app.kubernetes.io/name: web
      app.kubernetes.io/instance: {{ .Release.Name }}
  template:
    metadata:
      labels:
        app.kubernetes.io/name: web
        app.kubernetes.io/instance: {{ .Release.Name }}
    spec:
      containers:
        - name: web
          image: >-
            {{ .Values.image.repository }}:{{ .Values.{{tag}} }}
          ports:
            - name: http
              containerPort: 8080`;

const VALUES_1 = `# web/values.yaml, the chart's defaults
replicaCount: 2
image:
  repository: ${IMAGE}
  tag: {{tagval}}`;

const TPL_GIVEN = { replicas: 'replicaCount', tag: 'image.tag' };
const VALUES_GIVEN = { tagval: '"1.10"' };

const PODS_HEAD = 'NAME                   READY   STATUS             RESTARTS   AGE';
const VALUES_RULES = [
  { uses: ['dtpl.tag'], test: is('dtpl.tag', 'image.tag'),
    why: (get) => `values.yaml has no key ${get('dtpl.tag')}${get('dtpl.tag') === 'tag' ? ' at the top: tag sits under image' : ': keys are case sensitive, and the key is tag, in lower case'}. Helm renders a missing value as empty and reports no error, so the image becomes ${IMAGE}: with no tag. The kubelet cannot parse that name, and kubectl get pods shows InvalidImageName.`,
    err: [PODS_HEAD, 'web-54856cf9cf-8l9gg   0/1     InvalidImageName   0          23s'] },
  { uses: ['values.tagval'], test: is('values.tagval', '"1.10"'),
    why: `Without quotes, YAML reads 1.10 as the number 1.1, so Helm renders ${IMAGE}:1.1. The registry has no tag 1.1, so the pull fails: kubectl get pods shows ErrImagePull, then ImagePullBackOff while the kubelet waits longer between tries.`,
    err: [PODS_HEAD, 'web-868579f46f-crjcb   0/1     ImagePullBackOff   0          23s'] },
  { uses: ['dtpl.replicas'], test: is('dtpl.replicas', 'replicaCount'),
    why: (get) => `values.yaml has no key ${get('dtpl.replicas')}. Helm renders it as empty and reports no error, so replicas has no value, Kubernetes uses its default of 1, and one pod runs instead of 2. helm install still prints STATUS: deployed.${
      get('dtpl.replicas') === 'ReplicaCount' ? ' The key is replicaCount, with a small r.' : ''}`,
    err: ['NAME                 READY   STATUS    RESTARTS   AGE', 'web-87bc5749-vgv6n   1/1     Running   0          25s'] },
];

// ---------- Stage 2: overrides ----------

// What prod.yaml or the chart defaults set, for the stage that layers them.
// web/prod.yaml does not exist, so Helm renders nothing.
const fileValues = (file) => ({ 'prod.yaml': { replicas: '4', tag: '1.11' }, 'web/values.yaml': { replicas: '2', tag: '1.10' } })[file] ?? null;
const renderedTag = (get) => {
  const from = fileValues(get('pipeline.file'));
  if (!from) return null;
  return get('pipeline.setkey') === 'image.tag' ? '1.12' : from.tag;
};
const NO_FILE = 'Error: open web/prod.yaml: no such file or directory';
const RENDERED = `# What you expect helm template to print.
apiVersion: apps/v1
kind: Deployment
metadata:
  name: web
spec:
  replicas: {{replicas}}
  # selector and labels as in the template
  template:
    spec:
      containers:
        - name: web
          image: >-
            ${IMAGE}:{{tag}}`;

// ---------- Stage 3: helpers ----------

const HELPERS = `{{/* Labels that never change. */}}
{{- define "web.selectorLabels" -}}
app.kubernetes.io/name: {{ .Chart.Name }}
app.kubernetes.io/instance: {{ .Release.{{rel}} }}
{{- end }}

{{/* Every label: the stable ones and the version. */}}
{{- define "web.labels" -}}
{{ include "web.selectorLabels" . }}
app.kubernetes.io/version: {{ .Chart.AppVersion | quote }}
{{- end }}`;

const SERVICE_TPL = `# web/templates/service.yaml
apiVersion: v1
kind: Service
metadata:
  name: {{ .Release.Name }}
spec:
  selector:
    {{- {{sfn}} "{{ssel}}" . | nindent 4 }}
  ports:
    - port: 80
      targetPort: http`;

const DEPLOY_3 = `# web/templates/deployment.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: {{ .Release.Name }}
spec:
  replicas: {{ .Values.replicaCount }}
  selector:
    matchLabels:
      {{- include "{{dsel}}" . | nindent 6 }}
  template:
    metadata:
      labels:
        {{- include "web.labels" . | nindent 8 }}
    spec:
      # containers: as in stage 1`;

// The chart renders only when both templates include a helper that exists.
const renders = (get) => get('stpl.sfn') === 'include' && get('stpl.ssel') !== 'web.selectorlabels' && get('dtpl.dsel') === 'web.selectorLabels';
const RENDER_USES = ['stpl.sfn', 'stpl.ssel', 'dtpl.dsel'];
const once = (get, text) => (renders(get) ? text : `Once the chart renders: ${text.charAt(0).toLowerCase()}${text.slice(1)}`);
const upgradeErr = (file, at, ...rest) => [`Error: UPGRADE FAILED: web/templates/${file}`, `  executing "web/templates/${file.split(':')[0]}" at ${at}:`, ...rest];
const noHelper = (file, name) => upgradeErr(file, `<include "${name}" .>`, '    error calling include:', `template: no template "${name}" associated with template "gotpl"`);
const TEMPLATE_WHY = 'template writes the helper\'s text straight into the file and gives nothing back to pipe. Helm reads . | nindent 4 as the data for the helper, so nindent gets the whole context instead of text, and Helm stops with wrong type for value; expected string. include returns the text as a string that nindent can indent.';
const SVC_RULES = [
  { uses: ['stpl.sfn', 'stpl.ssel'], test: (get) => !(get('stpl.sfn') === 'template' && get('stpl.ssel') === 'web.selectorLabels'),
    why: TEMPLATE_WHY, err: upgradeErr('service.yaml:8:50', '<4>', '    wrong type for value; expected string; got common.Values') },
  { uses: ['stpl.sfn', 'stpl.ssel'], test: (get) => !(get('stpl.sfn') === 'template' && get('stpl.ssel') === 'web.labels'),
    why: TEMPLATE_WHY, err: upgradeErr('service.yaml:8:42', '<4>', '    wrong type for value; expected string; got common.Values') },
  { uses: ['stpl.sfn', 'stpl.ssel'], test: is('stpl.sfn', 'include'),
    why: 'Helm stops: template "web.selectorlabels" not defined. Names are case sensitive, and the helper is web.selectorLabels. Use include as well: template gives nothing back to pipe to nindent.',
    err: upgradeErr('service.yaml:8:17', '<{{template "web.selectorlabels" . | nindent 4}}>', '    template "web.selectorlabels" not defined') },
  { uses: ['stpl.ssel'], test: not('stpl.ssel', 'web.selectorlabels'),
    why: 'Helm stops at service.yaml: no template "web.selectorlabels" associated with template "gotpl". Names are case sensitive, and the helper is web.selectorLabels.',
    err: noHelper('service.yaml:8:8', 'web.selectorlabels') },
  // With web.labels the Service renders, so a broken deployment.yaml is what Helm stops on.
  ...['web.selectorlabels', 'selectorLabels'].map((name) => ({
    uses: ['stpl.ssel', 'dtpl.dsel'], test: (get) => !(get('stpl.ssel') === 'web.labels' && get('dtpl.dsel') === name),
    why: `service.yaml renders, but deployment.yaml includes ${name}, which no file defines, so Helm stops there. Fix that, and the Service selector from web.labels still requires app.kubernetes.io/version, which changes with each app version. A selector holds only labels that never change.`,
    err: noHelper('deployment.yaml:10:10', name) })),
  { uses: ['stpl.ssel'], test: not('stpl.ssel', 'web.labels'),
    why: 'The selector now also requires app.kubernetes.io/version. It matches today, but each new app version changes the selector at once: the Service stops matching the old pods before the new ones are ready, and requests fail until they are. A selector holds only labels that never change.' },
];
// service.yaml renders before deployment.yaml, so its error shows first.
const svcFine = (get) => get('stpl.sfn') === 'include' && get('stpl.ssel') !== 'web.selectorlabels';
const DEP_RULES = ['web.selectorlabels', 'selectorLabels'].map((name) => ({
  uses: ['dtpl.dsel', 'stpl.sfn', 'stpl.ssel'], test: not('dtpl.dsel', name),
  why: (get) => `deployment.yaml includes ${name}, and no file defines it, so ${svcFine(get) ? 'Helm stops there' : 'once service.yaml renders, Helm stops there'}: no template "${name}" associated with template "gotpl". Names are case sensitive, and the helper is web.selectorLabels.${
    name === 'selectorLabels' ? ' Helpers share one name space with every subchart, so the chart name goes in front.' : ''}`,
  err: noHelper('deployment.yaml:10:10', name) }));
const SEL_USES = ['helpers.rel', ...RENDER_USES];
const SEL_RULES = [
  { uses: SEL_USES, test: not('helpers.rel', 'Namespace'),
    why: (get) => once(get, 'Both releases run in dev, so .Release.Namespace gives both the instance label dev. helm upgrade stops on web: its Deployment\'s selector would change from instance: web to instance: dev, and a Deployment\'s selector cannot change. The new Service web is created anyway, with the selector instance: dev, which only the canary\'s pods carry, so every request that gets an answer gets it from the canary: shop web 1.11.'),
    err: ['Error: UPGRADE FAILED: server-side apply failed for object dev/web apps/v1, Kind=Deployment: Deployment.apps "web" is invalid: spec.selector: Invalid value: {"matchLabels":{"app.kubernetes.io/instance":"dev","app.kubernetes.io/name":"web"}}: field is immutable',
      ...Array(5).fill('shop web 1.11')] },
  { uses: SEL_USES, test: not('helpers.rel', 'Revision'),
    why: (get) => once(get, '.Release.Revision is a number: the upgrade of web is revision 2. Helm renders instance: 2 without quotes, a label value must be a string, and Kubernetes rejects the Service, so helm upgrade stops. The canary fails the same way with instance: 1, no Service web exists, and wget finds no address. Quoted, the label would still change with every upgrade, and a Deployment\'s selector cannot change.'),
    err: ['Error: UPGRADE FAILED: failed to create resource: server-side apply failed for object dev/web /v1, Kind=Service: failed to create typed patch object (dev/web; /v1, Kind=Service): .spec.selector.app.kubernetes.io/instance: expected string, got &value.valueUnstructured{Value:2}',
      'wget: bad address \'web\''] },
];

// ---------- Stage 4: the dependency ----------

const CHART_4 = `# web/Chart.yaml
apiVersion: v2
name: web
version: 0.4.0
appVersion: "1.12"
dependencies:
  - name: {{dep}}
    version: "{{range}}"
    repository: {{repo}}`;
const CHART_5 = `${CHART_4}\n    condition: {{cond}}`;
const CHART_GIVEN = { dep: 'postgresql', range: '^12.1.0', repo: OCI };

const fetchFailed = (name, tag) => [`Save error occurred:  could not download ${OCI}/${name}: failed to perform "FetchReference" on source: registry.example.com/charts/${name}:${tag}: not found`,
  `Error: could not download ${OCI}/${name}: failed to perform "FetchReference" on source: registry.example.com/charts/${name}:${tag}: not found`];
const DEP_FETCH_RULES = [
  { uses: ['chart.repo'], test: not('chart.repo', 'https://registry.example.com/charts'),
    why: 'An https:// address tells Helm the chart sits in a classic chart repository, a web server with an index.yaml that lists its charts. Helm asks for https://registry.example.com/charts/index.yaml, the OCI registry answers 404 Not Found, and Helm stops. An OCI registry has no index.yaml: write its address with oci:// in front.',
    err: ['Getting updates for unmanaged Helm repositories...', '...Unable to get an update from the "https://registry.example.com/charts" chart repository:',
      '\tfailed to fetch https://registry.example.com/charts/index.yaml : 404 Not Found'] },
  { uses: ['chart.repo'], test: not('chart.repo', 'registry.example.com/charts'),
    why: 'With no oci:// or https:// in front, Helm reads registry.example.com/charts as the name of a repository added with helm repo add, finds none, and stops. Write the full address: oci://registry.example.com/charts.',
    err: ['Error: no repository definition for registry.example.com/charts. Please add them via \'helm repo add\'', 'Note that repositories must be URLs or aliases. For example, to refer to the "example"',
      'repository, use "https://charts.example.com/" or "@example" instead of', '"example". Don\'t forget to add the repo, too (\'helm repo add\').'] },
  { uses: ['chart.dep', 'chart.range'], test: (get) => !(get('chart.dep') === 'postgres' && get('chart.range') === '12.9.0'),
    why: 'For a bare version, Helm asks the registry for that one tag, here charts/postgres:12.9.0, and the registry has no chart named postgres, let alone that version. The chart is named postgresql, and its 12.x versions are listed on the registry card.',
    err: fetchFailed('postgres', '12.9.0') },
  { uses: ['chart.dep'], test: is('chart.dep', 'postgresql'),
    why: 'For a range, Helm lists the tags of charts/postgres, and the registry answers 404: it has no repository by that name. The name must match the chart\'s name in the registry, postgresql.',
    err: 'Error: could not retrieve list of tags for repository oci://registry.example.com/charts: GET "https://registry.example.com/v2/charts/postgres/tags/list": response status code 404: name unknown: repository name not known to registry: map[name:charts/postgres]' },
  { uses: ['chart.range'], test: not('chart.range', '12.9.0'),
    why: 'A bare version matches only itself, so Helm asks the registry for the tag 12.9.0, and the registry has no such tag. Helm stops and saves nothing.',
    err: fetchFailed('postgresql', '12.9.0') },
  { uses: ['chart.range'], test: not('chart.range', '>=12.1.0'),
    why: 'The range >=12.1.0 has no upper bound, so Helm picks the newest match, 13.0.0: the new major version the app is not tested with.',
    err: ['Pulled: registry.example.com/charts/postgresql:13.0.0', 'Digest: sha256:72f862984554630da71eabca44241daacddf78aa4c968b43477f0f6292d5e5d5'] },
];

// ---------- Stage 5: values for the subchart ----------

const VALUES_5 = `# web/values.yaml, chart 0.4.0
replicaCount: 2
image:
  repository: ${IMAGE}
  tag: "1.12"
{{subkey}}:
  enabled: true
  auth:
    database: shop`;
const DEPLOY_5 = `# web/templates/deployment.yaml, the
# web container, in part:
env:
  - name: DB_HOST
    value: "{{ .Release.Name }}-{{host}}"
  - name: DB_NAME
    value: shop`;
const SUB_CARD = '# web/charts/postgresql, the chart that\n# helm dependency update saved.\n# Its own values.yaml:\nauth:\n  database: app\n# Its Service and its StatefulSet, the\n# object that runs its pod, are both\n# named {{ .Release.Name }}-postgresql.';
const subPart = (extra = {}) => ({ id: 'sub', kind: 'Subchart', name: 'postgresql', icon: 'database', lang: 'Chart', ...AT.sub, fixed: true, yaml: SUB_CARD, options: {}, ...extra });

// ---------- Stage 6: preview ----------

const PDB_TPL = `# web/templates/pdb.yaml, new in 0.4.0
apiVersion: {{api}}
kind: PodDisruptionBudget
metadata:
  name: {{ .Release.Name }}
spec:
  minAvailable: 1
  selector:
    matchLabels:
      {{- include "web.selectorLabels" . | nindent 6 }}`;
const noKind = (verb, api) => [`Error: ${verb}: ${verb === 'INSTALLATION FAILED' ? 'unable to build kubernetes objects from release manifest: ' : ''}resource mapping not found for name: "web" namespace: "" from "": no matches for kind "PodDisruptionBudget" in version "${api}"`,
  'ensure CRDs are installed first'];
const INSTALL_DRY_WHY = (get) => `A dry run of helm install skips the check for a name in use, so it renders the chart as a brand new release, not as the upgrade of the running web. ${get('pdb.api') === 'policy/v1'
  ? 'It prints REVISION: 1 and STATUS: pending-install.' : 'Here it also stops on the PodDisruptionBudget, as a failed install.'} The real helm install would stop, because web exists. helm upgrade --dry-run=server renders the upgrade of web against the cluster.`;
const PREVIEW_RULES = [
  { uses: ['cli.preview'], test: not('cli.preview', 'template'),
    why: 'helm template renders the chart on your machine and never asks the cluster. It prints the manifest even for a kind or version this cluster does not serve, so that mistake shows up only in the real upgrade, and it says nothing about the live release. helm upgrade --dry-run=server renders the upgrade of web against the cluster.',
    err: ['---', '# Source: web/templates/pdb.yaml', '# web/templates/pdb.yaml, new in 0.4.0'] },
  { uses: ['cli.preview', 'pdb.api'], test: (get) => !(get('cli.preview') === 'install --dry-run=server' && get('pdb.api') === 'policy/v1'),
    why: INSTALL_DRY_WHY, err: ['NAME: web', 'LAST DEPLOYED: Wed Dec 23 09:40:25 2026', 'NAMESPACE: shop', 'STATUS: pending-install', 'REVISION: 1', 'DESCRIPTION: Dry run complete'] },
  { uses: ['cli.preview', 'pdb.api'], test: (get) => !(get('cli.preview') === 'install --dry-run=server' && get('pdb.api') === 'policy/v1beta1'),
    why: INSTALL_DRY_WHY, err: noKind('INSTALLATION FAILED', 'policy/v1beta1') },
  { uses: ['cli.preview', 'pdb.api'], test: not('cli.preview', 'install --dry-run=server'),
    why: INSTALL_DRY_WHY, err: noKind('INSTALLATION FAILED', 'apps/v1') },
];
const KIND_RULES = ['policy/v1beta1', 'apps/v1'].map((api) => ({
  uses: ['pdb.api'], test: not('pdb.api', api),
  why: `This cluster serves PodDisruptionBudget only as policy/v1. helm upgrade, dry run or real, stops before it changes anything: resource mapping not found ... no matches for kind "PodDisruptionBudget" in version "${api}". No revision is recorded.${
    api === 'policy/v1beta1' ? ' Kubernetes 1.25 stopped serving PodDisruptionBudget as policy/v1beta1; policy/v1 has served it since 1.21.' : ' apps/v1 serves Deployments and other workloads, not PodDisruptionBudgets.'}`,
  err: noKind('UPGRADE FAILED', api) }));

// ---------- Stages 8 and 9: the failed upgrade and its fix ----------

const IMMUTABLE = 'server-side apply failed for object shop/web apps/v1, Kind=Deployment: Deployment.apps "web" is invalid: spec.selector: Invalid value: {"matchLabels":{"app.kubernetes.io/instance":"web","app.kubernetes.io/name":"web","app.kubernetes.io/version":"1.13"}}: field is immutable';
const LIST_HEAD = 'NAME\tNAMESPACE\tREVISION\tUPDATED                                \tSTATUS  \tCHART    \tAPP VERSION';
const HIST_4 = '$ helm history web -n shop\n# Columns trimmed to fit.\nREVISION  STATUS      CHART      DESCRIPTION\n1         superseded  web-0.3.0  Install complete\n2         superseded  web-0.4.0  Upgrade complete\n3         failed      web-0.5.0  Upgrade "web" failed:\n                                 ... field is immutable\n4         deployed    web-0.4.0  Rollback to 2';
const DEPLOY_9 = `# web/templates/deployment.yaml, 0.5.0,
# in part. Line 30 is the probe's path.
spec:
  replicas: {{ .Values.replicaCount }}
  selector:
    matchLabels:
      {{- include "{{dsel}}" . | nindent 6 }}
  template:
    metadata:
      labels:
        {{- include "web.labels" . | nindent 8 }}
    spec:
      containers:
        - name: web
          readinessProbe:
            httpGet:
              path: {{ .Values.probe.path }}
              port: http`;
const VALUES_9 = `# web/values.yaml in chart 0.5.0
replicaCount: 2
image:
  repository: ${IMAGE}
  tag: "1.13"
postgresql:
  enabled: true
  auth:
    database: shop
probe:            # new in 0.5.0
  path: /healthz`;

// ---------- The nine stages ----------

export const SCENARIOS = [
  {
    key: 'values',
    title: 'Fill a Template From the Chart Values',
    goal: `helm install runs 2 pods of ${IMAGE}:1.10 in the namespace dev.`,
    story: 'Helm installs apps on Kubernetes from charts. A chart is a folder of templates, Kubernetes YAML with blanks in it, and a values.yaml file that fills the blanks: {{ .Values.image.tag }} reads the key tag under image. Each helm install creates a release, one named install of a chart, and records it as revision 1. Over nine stages you build the chart for the shop\'s web app and run it, first in dev, a namespace (a named area of the cluster) for testing, then in production.',
    facts: [`values.yaml sets replicaCount to 2, and image.repository to ${IMAGE}.`,
      'The registry holds the web image with the tags 1.10, 1.11, 1.12 and 1.13.',
      'In a template, .Values is the top of values.yaml, and each dot steps one level down. Keys are case sensitive.',
      'YAML reads a bare 1.10 as a number. Quotes keep a value a string.',
      'A Deployment keeps a set number of identical pods, the running copies of the app, up. The kubelet, the agent on each node that starts pods, pulls each pod\'s image from the registry.',
      'kubectl -n dev get pods lists the pods in dev with their STATUS.',
      VERSION],
    success: `STATUS: deployed, REVISION: 1. The Deployment web runs 2 pods of ${IMAGE}:1.10 in dev.`,
    learn: [DOCS.helm, DOCS.yaml],
    verb: 'Run helm install', output: 'helm Output', zone: 'Cluster',
    parts: [
      cliPart('# Install the chart in the folder web/\n# as a release named web, in dev.\nhelm install web ./web -n dev\nkubectl -n dev get pods'),
      { id: 'dtpl', kind: 'Template', name: 'deployment.yaml', icon: 'file', lang: 'Template', ...AT.dtpl, yaml: DEPLOY_1,
        options: { replicas: ['replicaCount', 'replicas', 'ReplicaCount'], tag: ['image.tag', 'tag', 'image.Tag'] } },
      { id: 'values', kind: 'Values', name: 'values.yaml', icon: 'file', lang: 'values.yaml', ...AT.values, fixed: true, yaml: VALUES_1,
        options: { tagval: ['"1.10"', '1.10'] } },
      devDeploy('# What helm install creates in dev: a\n# Deployment named after the release.\n# Its pods pull their image from the\n# registry.'),
      registryPart,
    ],
    links: [
      { id: 'l_cli', from: 'cli', to: 'dtpl', label: 'helm install',
        ok: 'Helm loads the chart and renders every file in templates/ with the values.', rules: [] },
      { id: 'l_vals', from: 'dtpl', to: 'values', label: '.Values', kind: 'ref',
        ok: 'Every path in the template names a key that values.yaml sets, and the tag stays the string 1.10.', rules: VALUES_RULES },
      { id: 'l_pull', from: 'deploy', to: 'registry', label: 'pulls web:1.10',
        ok: `The kubelet pulls ${IMAGE}:1.10 and starts both pods.`, rules: [] },
    ],
    route: ['l_cli', 'l_vals', 'l_pull'],
    solution: { 'dtpl.replicas': 'replicaCount', 'dtpl.tag': 'image.tag', 'values.tagval': '"1.10"' },
    command: 'helm install web ./web -n dev\nkubectl -n dev get pods',
    stdout: ['NAME: web', 'LAST DEPLOYED: Wed Dec 23 09:34:05 2026', 'NAMESPACE: dev', 'STATUS: deployed', 'REVISION: 1', 'DESCRIPTION: Install complete', 'TEST SUITE: None',
      'NAME                 READY   STATUS    RESTARTS   AGE', 'web-87bc5749-465cn   1/1     Running   0          13s', 'web-87bc5749-rwm4q   1/1     Running   0          13s'],
  },
  {
    key: 'override',
    title: 'Layer Production Values Over the Defaults',
    goal: 'Production renders 4 pods of the image the pipeline just built, 1.12.',
    story: 'One chart serves every environment. Its values.yaml holds the defaults, a file such as prod.yaml holds what production changes, and a pipeline, the automated job that builds and ships each change, passes the image it just built with --set. Helm merges them in a fixed order, and the last one to set a key wins. helm template renders the chart on your machine and prints the YAML, so you can check the merge before anything reaches a cluster.',
    facts: ['You run helm in your deploy repo. It holds the chart folder web/ and the file prod.yaml.',
      'Helm merges values lowest first: the chart\'s values.yaml, then each -f file from left to right, then --set.',
      '--set takes a path below .Values with dots, such as replicaCount or a.b.',
      'The chart defaults set replicaCount: 2 and the tag 1.10.',
      VERSION],
    success: `The rendered Deployment has replicas: 4 and the image ${IMAGE}:1.12.`,
    learn: [DOCS.helm],
    verb: 'Run helm template', output: 'Rendered Manifest', zone: 'Cluster',
    parts: [
      pipelinePart('# The pipeline, after it builds image 1.12.\nhelm template web ./web \\\n  -f {{file}} \\\n  --set {{setkey}}=1.12',
        { options: { file: ['prod.yaml', 'web/values.yaml', 'web/prod.yaml'], setkey: ['image.tag', 'tag', 'Values.image.tag'] } }),
      prodPart(PROD_2, { fixed: false }),
      { id: 'dtpl', kind: 'Template', name: 'deployment.yaml', icon: 'file', lang: 'Template', ...AT.dtpl, fixed: true, yaml: DEPLOY_1, given: TPL_GIVEN, options: {} },
      { id: 'values', kind: 'Values', name: 'values.yaml', icon: 'file', lang: 'values.yaml', ...AT.values, fixed: true, yaml: VALUES_1, given: VALUES_GIVEN, options: {} },
      { id: 'out', kind: 'Manifest', name: 'rendered web', icon: 'file', lang: 'Rendered YAML', ...AT.out, yaml: RENDERED,
        options: { replicas: ['1', '2', '4'], tag: ['1.10', '1.11', '1.12'] } },
    ],
    links: [
      { id: 'l_files', from: 'pipeline', to: 'prod', label: '-f', kind: 'ref',
        ok: 'Helm reads prod.yaml on top of the chart defaults.',
        rules: [
          { uses: ['pipeline.file'], test: not('pipeline.file', 'web/prod.yaml'),
            why: 'prod.yaml sits next to the chart folder, not inside it, so web/prod.yaml does not exist. Helm stops before it renders anything.', err: NO_FILE },
          { uses: ['pipeline.file'], test: is('pipeline.file', 'prod.yaml'),
            why: 'Helm always reads the chart\'s own values.yaml first. Passing it again with -f changes nothing, and prod.yaml never loads, so production renders 2 pods.', err: '  replicas: 2' },
        ] },
      { id: 'l_set', from: 'pipeline', to: 'dtpl', label: '--set', needs: ['values'],
        ok: '--set image.tag=1.12 changes the key the template reads.',
        rules: [
          { uses: ['pipeline.setkey'], test: is('pipeline.setkey', 'image.tag'),
            why: (get) => `--set ${get('pipeline.setkey')}=1.12 sets a key no template reads, and Helm reports no error. ${
              get('pipeline.setkey') === 'tag' ? 'tag sits under image, so the path is image.tag.' : 'A --set path starts below .Values: image.tag.'} The image keeps the tag from the files.`,
            err: `            ${IMAGE}:1.11` },
        ] },
      { id: 'l_out', from: 'dtpl', to: 'out', label: 'renders', needs: ['prod'],
        ok: 'The rendered Deployment matches what Helm merges: replicas from prod.yaml, the tag from --set.',
        rules: [
          { uses: ['out.replicas', 'pipeline.file'], test: (get) => get('out.replicas') === fileValues(get('pipeline.file'))?.replicas,
            why: (get) => {
              if (!fileValues(get('pipeline.file'))) return `Helm stops before it renders anything: ${NO_FILE.slice(7)}.`;
              return get('pipeline.file') === 'prod.yaml'
                ? 'Helm renders replicas: 4. prod.yaml sets replicaCount: 4, and a -f file overrides the chart default of 2.'
                : 'Helm renders replicas: 2. web/values.yaml holds only the chart defaults, so replicaCount stays 2.';
            } },
          { uses: ['out.tag', 'pipeline.file', 'pipeline.setkey'], test: (get) => get('out.tag') === renderedTag(get),
            why: (get) => {
              const tag = renderedTag(get);
              if (!tag) return `Helm stops before it renders anything: ${NO_FILE.slice(7)}.`;
              return get('pipeline.setkey') === 'image.tag'
                ? 'Helm renders the tag 1.12. --set comes last, so it wins over the 1.11 in prod.yaml and the chart default 1.10.'
                : `Helm renders the tag ${tag}. --set ${get('pipeline.setkey')}=1.12 changes no key the template reads, so the tag comes from ${get('pipeline.file')}.`;
            } },
        ] },
    ],
    route: ['l_files', 'l_set', 'l_out'],
    solution: { 'pipeline.file': 'prod.yaml', 'pipeline.setkey': 'image.tag', 'out.replicas': '4', 'out.tag': '1.12' },
    command: 'helm template web ./web \\\n  -f {{pipeline.file}} \\\n  --set {{pipeline.setkey}}=1.12',
    stdout: ['---', '# Source: web/templates/deployment.yaml', '# web/templates/deployment.yaml', 'apiVersion: apps/v1', 'kind: Deployment', 'metadata:', '  name: web', 'spec:',
      '  replicas: 4', '  selector:', '    matchLabels:', '      app.kubernetes.io/name: web', '      app.kubernetes.io/instance: web', '  template:', '    metadata:', '      labels:',
      '        app.kubernetes.io/name: web', '        app.kubernetes.io/instance: web', '    spec:', '      containers:', '        - name: web', '          image: >-',
      `            ${IMAGE}:1.12`, '          ports:', '            - name: http', '              containerPort: 8080'],
  },
  {
    key: 'helpers',
    title: 'Keep Labels and Selectors in Step With a Helper',
    goal: 'The Service web sends every request to the pods of the release web, and none to web-canary.',
    story: 'A Service gives a set of pods one name and address and finds them by label, and a Deployment finds its pods by label too. Type the labels by hand in every file and one typo breaks the link. A named template, a helper defined once in _helpers.tpl, gives every file the same labels from one place. Today you move the labels into helpers and add web-canary, a second release of the same chart in dev that tries image 1.11 on a few pods before everyone gets it.',
    facts: ['The release web from stage 1 runs in dev. Its pods carry app.kubernetes.io/name: web and app.kubernetes.io/instance: web, typed by hand.',
      'include "name" . returns the helper\'s text as a string, so you can pipe it to nindent, which indents it. template "name" . writes the text straight out and cannot be piped.',
      '.Release.Name is the release\'s name, .Release.Namespace its namespace, and .Release.Revision its revision number. The Service is named after its release, so each release gets its own.',
      'A Deployment\'s selector, its matchLabels, cannot change after the Deployment is created.',
      'appVersion in Chart.yaml changes with every release of the app.',
      'helm upgrade --install upgrades a release, or installs it when it does not exist yet. --wait makes Helm wait until the new pods are ready.',
      'wget -qO- fetches a web address and prints the answer. Each web pod answers shop web and its image version.',
      VERSION],
    success: 'Both templates include web.selectorLabels. All six requests to the Service web answer shop web 1.10, none come from web-canary, and the selector stays the same across upgrades.',
    learn: [DOCS.helm, DOCS.res],
    verb: 'Run helm upgrade', output: 'helm Output', zone: 'Cluster',
    parts: [
      cliPart('# Two releases of one chart in dev.\nhelm upgrade --install web ./web \\\n  -n dev --wait\nhelm upgrade --install web-canary ./web \\\n  -n dev --set image.tag=1.11 --wait\nkubectl -n dev exec deploy/web -- sh -c \\\n  \'for i in 1 2 3 4 5 6; do wget -qO- http://web/; done\''),
      { id: 'stpl', kind: 'Template', name: 'service.yaml', icon: 'file', lang: 'Template', ...AT.stpl, yaml: SERVICE_TPL,
        options: { sfn: ['include', 'template'], ssel: ['web.selectorLabels', 'web.labels', 'web.selectorlabels'] } },
      { id: 'helpers', kind: 'Helpers', name: '_helpers.tpl', icon: 'file', lang: 'Template', ...AT.helpers, yaml: HELPERS,
        options: { rel: ['Name', 'Namespace', 'Revision'] } },
      { id: 'dtpl', kind: 'Template', name: 'deployment.yaml', icon: 'file', lang: 'Template', ...AT.dtpl, fixed: true, yaml: DEPLOY_3,
        options: { dsel: ['web.selectorLabels', 'web.selectorlabels', 'selectorLabels'] } },
      devDeploy('# The release web from stage 1, in dev.\n# Its pods carry name: web and\n# instance: web.'),
      { id: 'svc', kind: 'Service', name: 'web', lang: 'Text', ...AT.svc, fixed: true,
        yaml: '# service.yaml makes it for the release\n# web, port 80. It sends each request to\n# a pod its selector matches.', options: {} },
      { id: 'canary', kind: 'Deployment', name: 'web-canary', lang: 'Text', ...AT.canary, fixed: true,
        yaml: '# The release web-canary, on image 1.11.\n# The Service web must not send it\n# traffic.', options: {} },
    ],
    links: [
      { id: 'l_cli', from: 'cli', to: 'stpl', label: 'helm upgrade',
        ok: 'Helm renders the Service and the Deployment for each release.', rules: [] },
      { id: 'l_svc', from: 'stpl', to: 'helpers', label: 'include', kind: 'ref',
        ok: 'The Service selector comes from web.selectorLabels, indented under selector.', rules: SVC_RULES },
      { id: 'l_dep', from: 'dtpl', to: 'helpers', label: 'include', kind: 'ref',
        ok: 'The Deployment selector comes from the same helper as the Service selector.', rules: DEP_RULES },
      { id: 'l_sel', from: 'svc', to: 'deploy', label: 'selects', needs: ['helpers', 'stpl', 'dtpl'],
        ok: 'The instance label holds the release name, so the Service web selects only the pods of web, and web keeps the selector it had.', rules: SEL_RULES },
      { id: 'l_canary', from: 'svc', to: 'canary', label: 'must not select', kind: 'deny', needs: ['helpers'],
        ok: 'The canary\'s pods carry instance: web-canary, so the Service web leaves them alone.',
        rules: [{ uses: SEL_USES, test: not('helpers.rel', 'Namespace'),
          why: (get) => once(get, 'The Service web selects instance: dev, and the canary\'s pods carry instance: dev too, so every request to web lands on the canary.') }] },
    ],
    route: ['l_cli', 'l_svc', 'l_dep', 'l_sel'],
    solution: { 'stpl.sfn': 'include', 'stpl.ssel': 'web.selectorLabels', 'helpers.rel': 'Name', 'dtpl.dsel': 'web.selectorLabels' },
    command: 'helm upgrade --install web ./web -n dev --wait\nhelm upgrade --install web-canary ./web \\\n  -n dev --set image.tag=1.11 --wait\nkubectl -n dev exec deploy/web -- sh -c \\\n  \'for i in 1 2 3 4 5 6; do wget -qO- http://web/; done\'',
    stdout: ['Release "web" has been upgraded. Happy Helming!', 'NAME: web', 'LAST DEPLOYED: Wed Dec 23 09:34:18 2026', 'NAMESPACE: dev', 'STATUS: deployed', 'REVISION: 2', 'DESCRIPTION: Upgrade complete', 'TEST SUITE: None',
      'Release "web-canary" does not exist. Installing it now.', 'NAME: web-canary', 'LAST DEPLOYED: Wed Dec 23 09:34:19 2026', 'NAMESPACE: dev', 'STATUS: deployed', 'REVISION: 1', 'DESCRIPTION: Install complete', 'TEST SUITE: None',
      ...Array(6).fill('shop web 1.10')],
  },
  {
    key: 'dependency',
    title: 'Pull a Database Chart From an OCI Registry',
    goal: 'helm dependency update saves the newest 12.x postgresql chart into web/charts/.',
    story: 'The web app needs a database in dev. You do not write that chart yourself: a chart can depend on other charts, called subcharts. Chart.yaml names each one, the range of versions it accepts and the repository it comes from, and helm dependency update downloads it into the folder charts/. The shop keeps its charts in its OCI registry, the same kind of server that stores container images.',
    facts: ['registry.example.com keeps each chart as its own repository, charts/<chart name>, and each chart version as a tag. Helm writes such an address with oci:// in front, as in oci://registry.example.com/charts/postgresql.',
      'In Chart.yaml, name holds the chart\'s name and repository the address before it.',
      'An address that starts with https:// names a classic chart repository instead: a web server with an index.yaml file that lists its charts.',
      'Take every 12.x release automatically, never 13.x: 13.0.0 is a new major version the app is not tested with.',
      'A caret range ^1.2.3 allows 1.2.3 up to, not including, 2.0.0. A range >=1.2.3 has no upper bound. A bare version such as 1.2.3 allows only itself.',
      'helm dependency list shows each dependency and whether charts/ holds a version that matches.',
      VERSION],
    success: 'Helm lists the tags of charts/postgresql, picks 12.4.2, the newest 12.x, and saves it into web/charts/. helm dependency list says ok.',
    learn: [DOCS.helm],
    verb: 'Run helm dependency', output: 'helm Output', zone: 'Cluster',
    parts: [
      cliPart('# Fetch the subchart into web/charts/.\nhelm dependency update ./web\nhelm dependency list ./web'),
      { id: 'chart', kind: 'Chart', name: 'Chart.yaml', lang: 'Chart.yaml', ...AT.chart, yaml: CHART_4,
        options: { dep: ['postgresql', 'postgres'], range: ['^12.1.0', '>=12.1.0', '12.9.0'],
          repo: [OCI, 'https://registry.example.com/charts', 'registry.example.com/charts'] } },
      registryPart,
      subPart({ yaml: '# web/charts/: where helm dependency\n# update saves the chart version it picks.' }),
    ],
    links: [
      { id: 'l_cli', from: 'cli', to: 'chart', label: 'dependency update',
        ok: 'Helm reads the dependencies in Chart.yaml.', rules: [] },
      { id: 'l_fetch', from: 'chart', to: 'registry', label: 'pulls the chart',
        ok: 'Helm lists the tags of charts/postgresql and picks 12.4.2, the newest 12.x.', rules: DEP_FETCH_RULES },
      { id: 'l_save', from: 'registry', to: 'sub', label: 'saves into charts/', needs: ['chart'],
        ok: 'Helm saves postgresql-12.4.2.tgz into web/charts/.', rules: [] },
    ],
    route: ['l_cli', 'l_fetch', 'l_save'],
    solution: { 'chart.dep': 'postgresql', 'chart.range': '^12.1.0', 'chart.repo': OCI },
    command: 'helm dependency update ./web\nhelm dependency list ./web',
    stdout: ['Saving 1 charts', `Downloading postgresql from repo ${OCI}`, 'Pulled: registry.example.com/charts/postgresql:12.4.2',
      'Digest: sha256:b97ab83073c497fa5922059d6fea12c40422b4ba97a0830e15e9af9dde4edb35', 'Deleting outdated charts',
      'NAME      \tVERSION\tREPOSITORY                       \tSTATUS', `postgresql\t^12.1.0\t${OCI}\tok    `, ''],
  },
  {
    key: 'subchart',
    title: 'Pass Values to the Subchart and Turn It Off in Production',
    goal: 'The dev install brings its own database named shop, the app reaches it, and prod.yaml renders no database.',
    story: 'The parent chart, web, configures its subchart through its own values.yaml: whatever it sets under the subchart\'s name, the subchart reads as its own values. A condition in Chart.yaml turns the subchart on or off from a value, so dev gets its own database and production, which uses a database the platform team runs, gets none. The web pods find the database through DB_HOST, the name of the Service the subchart creates.',
    facts: ['helm dependency update saved the postgresql chart into web/charts/ in the last stage.',
      'A condition is a path in the parent chart\'s values, written from the top, such as a.b. When nothing sits at that path, Helm ignores the condition and installs the subchart.',
      'The subchart reads only the values under its own name in the parent. Its own default database is app.',
      'The release is named web, in dev. prod.yaml sets postgresql.enabled: false.',
      'nc -zv host port reports whether a TCP port answers. psql -d shop connects to the database shop.',
      'helm template ... | grep \'^# Source:\' lists the template files a render used, one line per object.',
      VERSION],
    success: 'The release web runs web-postgresql with the database shop, and DB_HOST reaches it on port 5432. With prod.yaml, Helm renders only the web Service and Deployment: no database.',
    learn: [DOCS.helm],
    verb: 'Run helm upgrade', output: 'helm Output', zone: 'Cluster',
    parts: [
      cliPart('# Install in dev, check the database,\n# then render production.\nhelm upgrade --install web ./web -n dev --wait\nkubectl -n dev exec deploy/web -- \\\n  sh -c \'nc -zv $DB_HOST 5432\'\nkubectl -n dev exec web-postgresql-0 -- \\\n  psql -U postgres -d shop -c \'select 1\'\nhelm template web ./web -f prod.yaml \\\n  | grep \'^# Source:\''),
      { id: 'chart', kind: 'Chart', name: 'Chart.yaml', lang: 'Chart.yaml', ...AT.chart, fixed: true, yaml: CHART_5, given: CHART_GIVEN,
        options: { cond: ['postgresql.enabled', 'enabled', 'Values.postgresql.enabled'] } },
      { id: 'values', kind: 'Values', name: 'values.yaml', icon: 'file', lang: 'values.yaml', ...AT.values, yaml: VALUES_5,
        options: { subkey: ['postgresql', 'db', 'web'] } },
      { id: 'dtpl', kind: 'Template', name: 'deployment.yaml', icon: 'file', lang: 'Template', ...AT.dtpl, fixed: true, yaml: DEPLOY_5,
        options: { host: ['postgresql', 'db', 'web-postgresql'] } },
      subPart(),
      prodPart(PROD_5),
      devDeploy('# The release web in dev. Its pods read\n# DB_HOST and DB_NAME from the template.'),
      { id: 'dbsvc', kind: 'Service', icon: 'database', name: 'web-postgresql', lang: 'Text', ...AT.dbsvc, fixed: true,
        yaml: '# The subchart\'s Service for the release\n# web in dev, port 5432. Its pod is\n# web-postgresql-0.', options: {} },
    ],
    links: [
      { id: 'l_cli', from: 'cli', to: 'chart', label: 'helm upgrade',
        ok: 'Helm installs the subchart with the parent, as part of the release web.', rules: [] },
      { id: 'l_db', from: 'deploy', to: 'dbsvc', label: 'DB_HOST', needs: ['dtpl'],
        ok: 'DB_HOST renders as web-postgresql, the Service the subchart creates, and port 5432 answers.',
        rules: ['db', 'web-postgresql'].map((host) => ({ uses: ['dtpl.host'], test: not('dtpl.host', host),
          why: `DB_HOST renders as web-${host}, and no Service has that name, so the cluster DNS has no answer and the app cannot reach its database. The subchart's Service is web-postgresql${
            host === 'web-postgresql' ? ', and the template already puts the release name in front' : ''}.`,
          err: [`nc: bad address 'web-${host}'`, 'command terminated with exit code 1'] })) },
      { id: 'l_pass', from: 'values', to: 'sub', label: 'passes values', kind: 'ref',
        ok: 'The subchart reads auth.database: shop from the block under its own name.',
        rules: [{ uses: ['values.subkey'], test: is('values.subkey', 'postgresql'),
          why: (get) => `A subchart sees only the values under its own name, postgresql. Nothing under ${get('values.subkey')} reaches it, so it creates its default database, app, and the app finds no database named shop.`,
          err: ['psql: error: connection to server on socket "/run/postgresql/.s.PGSQL.5432" failed: FATAL:  database "shop" does not exist', 'command terminated with exit code 2'] }] },
      { id: 'l_cond', from: 'chart', to: 'prod', label: 'condition', kind: 'ref', needs: ['values'],
        ok: 'The condition reads postgresql.enabled from the parent\'s values, so the false in prod.yaml turns the subchart off.',
        rules: [{ uses: ['chart.cond'], test: is('chart.cond', 'postgresql.enabled'),
          why: (get) => `The parent's values have nothing at the path ${get('chart.cond')}, so Helm ignores the condition, says nothing, and always installs the subchart. Production gets its own database even though prod.yaml sets postgresql.enabled: false.${
            get('chart.cond').startsWith('Values.') ? ' A condition path starts at the top of the values, with no .Values in front.' : ''}`,
          err: ['# Source: web/charts/postgresql/templates/service.yaml', '# Source: web/templates/service.yaml', '# Source: web/templates/deployment.yaml',
            '# Source: web/charts/postgresql/templates/statefulset.yaml'] }] },
    ],
    route: ['l_cli', 'l_db', 'l_pass', 'l_cond'],
    solution: { 'chart.cond': 'postgresql.enabled', 'values.subkey': 'postgresql', 'dtpl.host': 'postgresql' },
    command: 'helm upgrade --install web ./web -n dev --wait\nkubectl -n dev exec deploy/web -- sh -c \'nc -zv $DB_HOST 5432\'\nkubectl -n dev exec web-postgresql-0 -- \\\n  psql -U postgres -d shop -c \'select 1\'\nhelm template web ./web -f prod.yaml | grep \'^# Source:\'',
    stdout: ['Release "web" has been upgraded. Happy Helming!', 'NAME: web', 'LAST DEPLOYED: Wed Dec 23 09:34:20 2026', 'NAMESPACE: dev', 'STATUS: deployed', 'REVISION: 3', 'DESCRIPTION: Upgrade complete', 'TEST SUITE: None',
      'web-postgresql (10.96.243.74:5432) open', ' ?column? ', '----------', '        1', '(1 row)', '',
      '# Source: web/templates/service.yaml', '# Source: web/templates/deployment.yaml'],
  },
  {
    key: 'preview',
    title: 'Preview the Upgrade Against the Live Cluster',
    goal: 'You see what upgrading production to chart 0.4.0 would do, and production does not change.',
    story: 'Chart 0.4.0 is ready. It adds the database subchart, which prod.yaml turns off, and a PodDisruptionBudget, an object that keeps at least one pod running while a node is drained for maintenance. The release web in shop serves customers, so preview the upgrade first: render it against the live cluster, which checks every kind and apiVersion the chart uses, and change nothing.',
    facts: ['The release web in the namespace shop runs revision 1: chart 0.3.0 on 4 pods, installed with -f prod.yaml.',
      'helm template renders a chart on your machine and never asks the cluster. helm upgrade --dry-run=server renders the upgrade of the live release, checks every kind against the cluster and changes nothing.',
      'helm install only creates a new release, and helm upgrade only changes one that exists.',
      'A kind such as PodDisruptionBudget is served under an apiVersion, its API group and version. A Kubernetes release can stop serving an old apiVersion. The API Server card shows what the cluster\'s API server, the front door every request goes through, serves.',
      'head -n 8 keeps the first eight lines of the output: the summary before the rendered manifest.',
      'helm history lists a release\'s revisions. A dry run adds none.',
      VERSION],
    success: 'The dry run prints REVISION: 2, STATUS: pending-upgrade and DESCRIPTION: Dry run complete. Helm still prints Release "web" has been upgraded, but helm history ends at revision 1: nothing changed.',
    learn: [DOCS.helm, DOCS.res],
    verb: 'Run helm upgrade', output: 'helm Output', zone: 'Cluster',
    parts: [
      cliPart('# Preview the upgrade of production.\nhelm {{preview}} web ./web \\\n  -n shop -f prod.yaml | head -n 8\nhelm history web -n shop',
        { options: { preview: ['upgrade --dry-run=server', 'template', 'install --dry-run=server'] } }),
      { id: 'pdb', kind: 'Template', name: 'pdb.yaml', icon: 'file', lang: 'Template', ...AT.pdb, yaml: PDB_TPL,
        options: { api: ['policy/v1', 'policy/v1beta1', 'apps/v1'] } },
      { id: 'api', kind: 'API Server', name: 'kube-apiserver', icon: 'server', lang: 'kubectl Output', ...AT.api, fixed: true,
        yaml: '$ kubectl api-resources --api-group=policy\n# Columns trimmed to fit.\nNAME                  APIVERSION  KIND\npoddisruptionbudgets  policy/v1   PodDisruptionBudget', options: {} },
      prodPart(PROD_5),
      shopDeploy('# The live Deployment web, namespace shop.\n# The chart sets no strategy, so these\n# are the Kubernetes defaults.\nspec:\n  replicas: 4\n  strategy:\n    type: RollingUpdate\n    rollingUpdate:\n      maxSurge: 25%        # 1 extra new pod\n      maxUnavailable: 25%  # 1 old pod down'),
      histPart('$ helm history web -n shop\n# Columns trimmed to fit.\nREVISION  STATUS    CHART      DESCRIPTION\n1         deployed  web-0.3.0  Install complete'),
    ],
    links: [
      { id: 'l_preview', from: 'cli', to: 'api', label: 'dry run', kind: 'ref', needs: ['pdb'],
        ok: 'The dry run renders the upgrade of web, checks every kind against the cluster and changes nothing.', rules: PREVIEW_RULES },
      { id: 'l_kind', from: 'pdb', to: 'api', label: 'apiVersion', kind: 'ref',
        ok: 'The PodDisruptionBudget uses policy/v1, the version this cluster serves.', rules: KIND_RULES },
      { id: 'l_rel', from: 'cli', to: 'hist', label: 'helm history',
        ok: 'helm history still ends at revision 1: the dry run recorded nothing.', rules: [] },
    ],
    route: ['l_preview', 'l_kind', 'l_rel'],
    solution: { 'cli.preview': 'upgrade --dry-run=server', 'pdb.api': 'policy/v1' },
    command: 'helm {{cli.preview}} web ./web \\\n  -n shop -f prod.yaml | head -n 8\nhelm history web -n shop',
    stdout: ['Release "web" has been upgraded. Happy Helming!', 'NAME: web', 'LAST DEPLOYED: Wed Dec 23 09:34:22 2026', 'NAMESPACE: shop', 'STATUS: pending-upgrade', 'REVISION: 2', 'DESCRIPTION: Dry run complete', 'TEST SUITE: None',
      'REVISION\tUPDATED                 \tSTATUS  \tCHART    \tAPP VERSION\tDESCRIPTION     ', '1       \tWed Dec 23 09:34:21 2026\tdeployed\tweb-0.3.0\t1.10       \tInstall complete'],
  },
  {
    key: 'release_upgrade',
    title: 'Upgrade a Running Release Safely',
    goal: 'The release web moves from chart 0.3.0 to 0.4.0 as revision 2, and a rollout that fails would undo itself.',
    story: 'The preview passed. Now the pipeline ships chart 0.4.0 to production. A rollout, the Deployment replacing its old pods with new ones a few at a time, can fail halfway, and this one runs at night with nobody watching, so ship it so that a failure undoes itself. Then read what Helm recorded.',
    facts: ['helm upgrade --install does either: it upgrades web when it exists, and installs it when it does not. The pipeline runs one command for every environment, including a new one where the namespace shop exists but web is not installed yet.',
      'If the new pods are not ready within 5 minutes, production must go back to the last good revision on its own.',
      '--wait makes Helm wait for the new pods, up to --timeout, and mark the revision failed if they are not ready. --rollback-on-failure waits the same way, then rolls back. Without either, Helm waits only for hooks, the jobs a chart runs at set points of an install or upgrade. Helm 3 calls --rollback-on-failure --atomic.',
      'Each install, upgrade or rollback adds one revision; a dry run adds none. When a new revision deploys, the one it replaced shows superseded.',
      VERSION],
    success: 'The upgrade waits until the 4 new pods are ready. helm history shows revision 2 deployed with web-0.4.0 and revision 1 superseded.',
    learn: [DOCS.helm, DOCS.res],
    verb: 'Run helm upgrade', output: 'helm Output', zone: 'Cluster',
    parts: [
      pipelinePart('# Ship it. The pipeline runs this\n# same command for every environment.\nhelm {{cmd}} web ./web \\\n  --namespace shop -f prod.yaml \\\n  {{safety}}\nhelm history web -n shop',
        { options: { cmd: ['upgrade --install', 'install', 'upgrade'],
          safety: ['--rollback-on-failure --timeout 5m', '--wait --timeout 5m', '--timeout 5m'] } }),
      prodPart(PROD_5),
      shopDeploy('# The live Deployment web, namespace shop.\n# The chart sets no strategy, so these\n# are the Kubernetes defaults.\nspec:\n  replicas: 4\n  strategy:\n    type: RollingUpdate\n    rollingUpdate:\n      maxSurge: 25%        # 1 extra new pod\n      maxUnavailable: 25%  # 1 old pod down'),
      histPart('$ helm history web -n shop\n# After the upgrade. Columns trimmed.\nREVISION  STATUS      CHART      DESCRIPTION\n1         {{oldstat}}  web-0.3.0  Install complete\n{{rev}}         deployed    web-0.4.0  Upgrade complete',
        { fixed: false, options: { oldstat: ['superseded', 'deployed', 'failed'], rev: ['2', '1', '3'] } }),
    ],
    links: [
      { id: 'l_cmd', from: 'pipeline', to: 'hist', label: 'release',
        ok: 'helm upgrade --install finds the release web in shop and upgrades it. In a new environment the same command installs it.',
        rules: [
          { uses: ['pipeline.cmd'], test: not('pipeline.cmd', 'install'),
            why: 'helm install only creates a new release, and web already exists in shop, so Helm refuses before it changes anything: cannot reuse a name that is still in use.',
            err: ['level=ERROR msg="release name check failed" error="cannot reuse a name that is still in use"', 'Error: INSTALLATION FAILED: release name check failed: cannot reuse a name that is still in use'] },
          { uses: ['pipeline.cmd'], test: is('pipeline.cmd', 'upgrade --install'),
            why: 'In shop, plain helm upgrade finds web. In a new environment where web is not installed yet, the same command stops: Error: UPGRADE FAILED: "web" has no deployed releases. --install lets one command install the first time and upgrade after.' },
        ] },
      { id: 'l_wait', from: 'pipeline', to: 'pdeploy', label: 'waits for',
        ok: 'Helm waits up to 5 minutes for the 4 new pods to be ready, and rolls back to the last good revision on its own if they are not.',
        rules: [
          { uses: ['pipeline.safety'], test: is('pipeline.safety', '--rollback-on-failure --timeout 5m'),
            why: (get) => (get('pipeline.safety') === '--wait --timeout 5m'
              ? 'Helm waits up to 5 minutes for the new pods. If they are not ready by then, Helm marks the revision failed and stops. Nothing rolls back: the rollout stays stuck halfway, with 3 old pods serving and 2 new pods failing, until someone rolls it back by hand, and nobody is watching at night.'
              : 'Without a wait, helm upgrade returns as soon as Kubernetes accepts the objects and marks the revision deployed, even while the new pods fail to start. The rollout stays stuck with 3 old pods serving. --timeout alone limits hooks, not the rollout, and nothing rolls back.') },
        ] },
      { id: 'l_hist', from: 'pdeploy', to: 'hist', label: 'records', kind: 'ref',
        ok: 'Revision 2 is deployed with web-0.4.0, and revision 1 is superseded.',
        rules: [
          { uses: ['hist.rev'], test: is('hist.rev', '2'),
            why: (get) => (get('hist.rev') === '1'
              ? 'Helm never reuses a revision number. The install was revision 1, so the first upgrade records revision 2.'
              : 'The preview in the last stage recorded no revision, so helm history still ended at revision 1 when the upgrade started. The upgrade is revision 2.') },
          { uses: ['hist.oldstat'], test: is('hist.oldstat', 'superseded'),
            why: (get) => (get('hist.oldstat') === 'deployed'
              ? 'Only the newest working revision shows deployed. When revision 2 deploys, Helm marks revision 1 superseded.'
              : 'Helm marks a revision failed only when the install, upgrade or rollback that made it fails. Revision 1 installed and ran, so when revision 2 deploys it becomes superseded.') },
        ] },
    ],
    route: ['l_cmd', 'l_wait', 'l_hist'],
    solution: { 'pipeline.cmd': 'upgrade --install', 'pipeline.safety': '--rollback-on-failure --timeout 5m', 'hist.rev': '2', 'hist.oldstat': 'superseded' },
    command: 'helm {{pipeline.cmd}} web ./web \\\n  --namespace shop -f prod.yaml \\\n  {{pipeline.safety}}\nhelm history web -n shop',
    stdout: ['Release "web" has been upgraded. Happy Helming!', 'NAME: web', 'LAST DEPLOYED: Wed Dec 23 09:34:22 2026', 'NAMESPACE: shop', 'STATUS: deployed', 'REVISION: 2', 'DESCRIPTION: Upgrade complete', 'TEST SUITE: None',
      'REVISION\tUPDATED                 \tSTATUS    \tCHART    \tAPP VERSION\tDESCRIPTION     ',
      '1       \tWed Dec 23 09:34:21 2026\tsuperseded\tweb-0.3.0\t1.10       \tInstall complete',
      '2       \tWed Dec 23 09:34:22 2026\tdeployed  \tweb-0.4.0\t1.12       \tUpgrade complete'],
  },
  {
    key: 'rollback',
    title: 'Roll Back a Failed Upgrade',
    goal: 'Production goes back to the last revision that worked, and you know which revision number that records.',
    story: 'Last night someone shipped chart 0.5.0 by hand, without --rollback-on-failure, and it failed: Kubernetes refused to change the Deployment\'s selector, and Helm recorded revision 3 as failed. A failed upgrade can change some objects before it stops, so put production back on the last good revision first, and find what broke after.',
    facts: ['helm rollback web N re-applies revision N and records the result as a new revision, with the next free number and the description Rollback to N.',
      'Helm keeps a release\'s history as Secrets in the release\'s namespace. web lives in shop.',
      'helm list -n shop shows each release in shop with its current revision, status and chart.',
      'Revision 2 ran chart 0.4.0 and worked. Revision 3 is the failed 0.5.0 upgrade.',
      VERSION],
    success: 'Rollback was a success. helm list shows web at revision 4, deployed, on web-0.4.0: the chart of revision 2.',
    learn: [DOCS.helm],
    verb: 'Run helm rollback', output: 'helm Output', zone: 'Cluster',
    parts: [
      cliPart('# Put production back first.\nhelm rollback web {{rev}} -n {{ns}}\nhelm list -n shop', { options: { rev: ['2', '3', '1'], ns: ['shop', 'default'] } }),
      histPart('$ helm history web -n shop\n# Columns trimmed to fit.\nREVISION  STATUS      CHART      DESCRIPTION\n1         superseded  web-0.3.0  Install complete\n2         deployed    web-0.4.0  Upgrade complete\n3         failed      web-0.5.0  Upgrade "web" failed:\n                                 ... field is immutable\n# After the rollback:\n{{newrev}}         deployed    web-0.4.0  Rollback to 2',
        { fixed: false, options: { newrev: ['4', '2', '3'] } }),
      shopDeploy('# The live Deployment web, namespace shop.\nspec:\n  replicas: 4\n  selector:\n    matchLabels:\n      app.kubernetes.io/name: web\n      app.kubernetes.io/instance: web'),
    ],
    links: [
      { id: 'l_back', from: 'cli', to: 'hist', label: 'rollback',
        ok: 'Helm finds web in shop, re-applies revision 2 and records it as revision 4: Rollback to 2.',
        rules: [
          { uses: ['cli.ns'], test: is('cli.ns', 'shop'),
            why: 'Helm looks for the history of web in the namespace you name. In default it finds no release web, so it stops: release: not found, and nothing changes. web lives in shop.',
            err: 'Error: release: not found' },
          { uses: ['cli.rev'], test: not('cli.rev', '3'),
            why: 'Revision 3 is the failed upgrade. Rolling back to it applies chart 0.5.0 again, Kubernetes rejects the changed selector with the same field is immutable error, and Helm records revision 4 as failed.',
            err: ['Error: server-side apply failed for object shop/web apps/v1, Kind=Deployment: Deployment.apps "web" is invalid: spec.selector: Invalid value: {"matchLabels":{"app.kubernetes.io/instance":"web","app.kubernetes.io/name":"web","app.kubernetes.io/version":"1.13"}}: field is immutable',
              LIST_HEAD.replace('STATUS  ', 'STATUS'), 'web \tshop     \t4       \t2026-12-23 09:36:41.446948126 +0000 UTC\tfailed\tweb-0.5.0\t1.13       '] },
          { uses: ['cli.rev'], test: not('cli.rev', '1'),
            why: 'Revision 1 is the first install, with chart 0.3.0. The rollback works and records revision 4, but production now runs a chart older than revision 2, the last one that worked.',
            err: ['Rollback was a success! Happy Helming!', LIST_HEAD, 'web \tshop     \t4       \t2026-12-23 09:37:25.925420383 +0000 UTC\tdeployed\tweb-0.3.0\t1.10       '] },
        ] },
      { id: 'l_rec', from: 'hist', to: 'pdeploy', label: 're-applies', kind: 'ref',
        ok: 'Revision 4 puts the Deployment back on chart 0.4.0, the chart of revision 2.',
        rules: [{ uses: ['hist.newrev'], test: is('hist.newrev', '4'),
          why: (get) => (get('hist.newrev') === '2'
            ? 'A rollback never reuses a revision number. It copies revision 2 into a new revision, 4, the next number after the failed 3.'
            : 'Revision 3 is the failed upgrade, and it keeps its number and its status. The rollback records the next number, 4.') }] },
    ],
    route: ['l_back', 'l_rec'],
    solution: { 'cli.rev': '2', 'cli.ns': 'shop', 'hist.newrev': '4' },
    command: 'helm rollback web {{cli.rev}} -n {{cli.ns}}\nhelm list -n shop',
    stdout: ['Rollback was a success! Happy Helming!', LIST_HEAD, 'web \tshop     \t4       \t2026-12-23 09:35:54.313279591 +0000 UTC\tdeployed\tweb-0.4.0\t1.12       '],
  },
  {
    key: 'upgrade',
    title: 'Ship the Fix With the Right Values',
    goal: 'Production runs chart 0.5.0 on 4 pods, with the same selector it had.',
    story: 'Production is back on 0.4.0. Two things stand between you and 0.5.0: the change that broke last night, and the values the upgrade sends. Chart 0.5.0 adds a readiness probe, a check Kubernetes runs before it sends a pod traffic, and the probe\'s path comes from a new default in the chart\'s values.yaml. This time the upgrade runs with --rollback-on-failure.',
    facts: ['--reuse-values starts from the last release\'s values and ignores the new chart\'s defaults. --reset-values uses only the chart defaults and this run\'s flags, and so does an upgrade that passes -f with neither flag.',
      'The last release is revision 4, the rollback to 2, built from chart 0.4.0.',
      'prod.yaml sets replicaCount: 4. The chart default is 2.',
      'A Deployment\'s selector cannot change after the Deployment is created. The live one selects name and instance.',
      'web.labels adds app.kubernetes.io/version to the labels in web.selectorLabels.',
      VERSION],
    success: 'Revision 5 deploys web-0.5.0: 4 pods, ready behind their probe, with the same selector as before.',
    learn: [DOCS.helm, DOCS.res],
    verb: 'Run helm upgrade', output: 'helm Output', zone: 'Cluster',
    parts: [
      cliPart('# Ship the fixed chart 0.5.0.\nhelm upgrade web ./web -n shop \\\n  {{vals}} \\\n  --rollback-on-failure --timeout 5m\nhelm list -n shop\nkubectl -n shop get deployment web',
        { options: { vals: ['-f prod.yaml', '--reuse-values', '--reset-values'] } }),
      { id: 'dtpl', kind: 'Template', name: 'deployment.yaml', icon: 'file', lang: 'Template', ...AT.dtpl, yaml: DEPLOY_9,
        options: { dsel: ['web.selectorLabels', 'web.labels'] } },
      { id: 'values', kind: 'Values', name: 'values.yaml', icon: 'file', lang: 'values.yaml', ...AT.values, fixed: true, yaml: VALUES_9, options: {} },
      prodPart(PROD_5),
      histPart(HIST_4),
      shopDeploy('# The live Deployment web, namespace shop.\nspec:\n  replicas: 4\n  selector:\n    matchLabels:\n      app.kubernetes.io/name: web\n      app.kubernetes.io/instance: web'),
    ],
    links: [
      { id: 'l_render', from: 'cli', to: 'dtpl', label: 'renders', needs: ['values', 'hist'],
        ok: 'Helm renders chart 0.5.0 with its new defaults, prod.yaml on top.',
        rules: [{ uses: ['cli.vals'], test: not('cli.vals', '--reuse-values'),
          why: '--reuse-values keeps the values of the last release, built from chart 0.4.0, and ignores the defaults in 0.5.0. probe does not exist there, so .Values.probe.path fails to render: nil pointer evaluating interface {}.path. Nothing changes.',
          err: ['Error: UPGRADE FAILED: web/templates/deployment.yaml:30:30', '  executing "web/templates/deployment.yaml" at <.Values.probe.path>:', '    nil pointer evaluating interface {}.path'] }] },
      { id: 'l_patch', from: 'dtpl', to: 'pdeploy', label: 'patches',
        ok: 'The rendered selector matches the live one, so Kubernetes rolls out the new pods.',
        rules: [{ uses: ['dtpl.dsel', 'cli.vals'], test: is('dtpl.dsel', 'web.selectorLabels'),
          why: (get) => `${get('cli.vals') === '--reuse-values' ? 'Once the chart renders: ' : ''}web.labels adds app.kubernetes.io/version to the selector, and a Deployment's selector cannot change, so Kubernetes rejects the patch with field is immutable, the cause of last night's failure. This time --rollback-on-failure puts revision 4 back on its own, as revision 6.`,
          err: `Error: UPGRADE FAILED: release web failed, and has been rolled back due to rollback-on-failure being set: ${IMMUTABLE}` }] },
      { id: 'l_vals', from: 'cli', to: 'prod', label: 'values', kind: 'ref',
        ok: '-f prod.yaml keeps production at 4 pods on top of the 0.5.0 defaults.',
        rules: [{ uses: ['cli.vals', 'dtpl.dsel'], test: not('cli.vals', '--reset-values'),
          why: (get) => `${get('dtpl.dsel') === 'web.selectorLabels' ? 'The upgrade works' : 'Once the selector is fixed, the upgrade works'}, but --reset-values with no -f uses only the chart defaults. prod.yaml is not passed, so production drops from 4 pods to 2.`,
          err: ['NAME   READY   UP-TO-DATE   AVAILABLE   AGE', 'web    2/2     2            2           4s'] }] },
    ],
    route: ['l_render', 'l_patch', 'l_vals'],
    solution: { 'cli.vals': '-f prod.yaml', 'dtpl.dsel': 'web.selectorLabels' },
    command: 'helm upgrade web ./web -n shop \\\n  {{cli.vals}} \\\n  --rollback-on-failure --timeout 5m\nhelm list -n shop\nkubectl -n shop get deployment web',
    stdout: ['Release "web" has been upgraded. Happy Helming!', 'NAME: web', 'LAST DEPLOYED: Wed Dec 23 09:35:54 2026', 'NAMESPACE: shop', 'STATUS: deployed', 'REVISION: 5', 'DESCRIPTION: Upgrade complete', 'TEST SUITE: None',
      LIST_HEAD, 'web \tshop     \t5       \t2026-12-23 09:35:54.404198091 +0000 UTC\tdeployed\tweb-0.5.0\t1.13       ',
      'NAME   READY   UP-TO-DATE   AVAILABLE   AGE', 'web    4/4     4            4           5s'],
  },
];

// The pack the Builder pages read. Every file in this folder exports one.
export const PACK = {
  key: 'helm',
  order: 5,
  title: 'Helm Builder',
  // The nine stages build one chart and run it in dev, then in production: each keeps what the last one built.
  grows: true,
  blurb: 'Build one chart in nine stages: values, overrides, helpers, an OCI subchart, a safe upgrade and a rollback.',
  topics: ['helm'],
  scenarios: SCENARIOS,
};
