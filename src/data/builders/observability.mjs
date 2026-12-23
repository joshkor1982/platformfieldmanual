// The five Observability Builder scenarios, easy to hard. Each one follows a
// number from inside an app to a graph and a page to a person: a plain scrape,
// the Prometheus Operator way, a Grafana panel, an alert routed to on-call,
// and a night with a silence in it.
//
// Every scrape error quoted here is the text Prometheus stores as the target's
// lastError, which the targets page prints after "Error scraping target:".

const is = (ref, want) => (get) => get(ref) === want;
const DOWN_404 = 'The target appears but shows DOWN: server returned HTTP status 404 Not Found.';

// Labels on the two alerts, for testing a silence against them. A matcher such
// as job="checkout" mutes an alert whose label job is exactly checkout.
const SLOW = (get) => ({ alertname: 'CheckoutSlow', job: 'checkout', severity: get('rule.slowsev') });
const DOWN = { alertname: 'CheckoutDown', job: 'checkout', severity: 'critical' };
const mutes = (matcher, labels) => {
  const [key, value] = matcher.split('=');
  return labels[key] === value.replaceAll('"', '');
};

const APP_HOST = `# The checkout app on 192.0.2.20, started with:
checkout \\
  --listen=:8080 \\
  --metrics-listen=:8081 \\
  --metrics-path=/metrics

# Port 8080 serves the shop pages under /shop/
# and answers 404 Not Found for every other path.
# Port 8081 answers 404 for every path but /metrics.`;

const PROM_YML = `# prometheus.yml on the Prometheus host, 192.0.2.10
global:
  scrape_interval: 15s
scrape_configs:
  - job_name: {{job}}
    metrics_path: {{path}}
    static_configs:
      - targets:
          - {{host}}:{{port}}`;

const PROM_SM = `apiVersion: monitoring.coreos.com/v1
kind: Prometheus
metadata:
  name: kube-prom
  namespace: monitoring
spec:
  serviceMonitorNamespaceSelector: {}
  serviceMonitorSelector:
    matchLabels:
      release: kube-prom`;

const SERVICE_MONITOR = `apiVersion: monitoring.coreos.com/v1
kind: ServiceMonitor
metadata:
  name: checkout
  namespace: shop
  labels:
    release: {{release}}
spec:
  selector:
    matchLabels:
      {{selector}}
  endpoints:
    - port: {{port}}
      path: /metrics
      interval: 30s`;

const SERVICE_CHECKOUT = `apiVersion: v1
kind: Service
metadata:
  name: checkout
  namespace: shop
  labels:
    app.kubernetes.io/name: checkout
spec:
  selector:
    app: checkout-web
  ports:
    - name: http
      port: 80
      targetPort: 8080
    - name: metrics
      port: 8081
      targetPort: {{target}}`;

const DEPLOYMENT_CHECKOUT = `# The checkout Deployment in the namespace shop.
template:
  metadata:
    labels:
      app: checkout-web
  spec:
    containers:
      - name: checkout
        image: registry.example.com/checkout:3.1
        args: [--listen=:8080, --metrics-listen=:8081]
        ports:
          - containerPort: 8080   # shop pages
          - containerPort: 8081   # /metrics`;

const PROM_RULES = `apiVersion: monitoring.coreos.com/v1
kind: Prometheus
metadata:
  name: kube-prom
  namespace: monitoring
spec:
  ruleNamespaceSelector: {}
  ruleSelector:
    matchLabels:
      release: kube-prom
  alerting:
    alertmanagers:
      - name: alertmanager-operated
        namespace: monitoring
        port: web`;

const RULE_HEAD = `apiVersion: monitoring.coreos.com/v1
kind: PrometheusRule
metadata:
  name: checkout-alerts
  namespace: shop
  labels:
    release: {{release}}
spec:
  groups:
    - name: checkout
      rules:
        - alert: CheckoutDown
          expr: {{expr}}
          for: {{for}}
          labels:
            severity: {{severity}}
            team: payments`;

const RULE_BOTH = `${RULE_HEAD}
        - alert: CheckoutSlow   # p99 latency over 2s
          expr: job:checkout_latency_p99:5m > 2
          for: 10m
          labels:
            severity: {{slowsev}}
            team: payments`;

const ALERTMANAGER = `# alertmanager.yml
route:
  receiver: team-chat
  group_by: [alertname, job]
  routes:
    - matchers:
        - severity = "warning"
      receiver: team-chat
    - matchers:
        - severity = "{{sev}}"
      receiver: {{receiver}}
receivers:
  # Integration settings are not shown.
  - name: team-chat      # posts in the team's chat
  - name: oncall-pager   # pages the on-call engineer`;

const RULE_GIVEN = { release: 'kube-prom', expr: 'up{job="checkout"} == 0', for: '5m', severity: 'critical' };
const AM_GIVEN = { sev: 'critical', receiver: 'oncall-pager' };

// Prometheus loads only the PrometheusRule objects its ruleSelector picks.
const loadRules = {
  id: 'l_load', from: 'prom', to: 'rule', label: 'ruleSelector', kind: 'ref',
  ok: 'The Prometheus resource selects the rule by its label, and Prometheus evaluates it every 30 seconds.',
  rules: [
    { uses: ['rule.release'], test: is('rule.release', 'kube-prom'),
      why: (get) => `The Prometheus resource loads only PrometheusRules labelled release=kube-prom, and this one carries release=${get('rule.release')}. The Operator skips it, so Prometheus never evaluates CheckoutDown and the alert never fires.` },
  ],
};

const fire = {
  id: 'l_fire', from: 'rule', to: 'am', label: 'fires',
  ok: 'up{job="checkout"} == 0 holds for 5 minutes, CheckoutDown turns from pending to firing, and Prometheus sends it to Alertmanager.',
  rules: [
    { uses: ['rule.expr'], test: is('rule.expr', 'up{job="checkout"} == 0'),
      why: (get) => get('rule.expr').startsWith('absent')
        ? 'absent() returns a result only when no up series for checkout exists. The target is still listed, so up is 0, absent returns nothing, and the alert never fires.'
        : 'up{job="checkout"} == 1 is true while checkout is healthy. The alert fires all day and goes quiet the moment checkout goes down.' },
    { uses: ['rule.for'], test: is('rule.for', '5m'),
      why: (get) => get('rule.for') === '0s'
        ? 'With for: 0s the alert fires on the first evaluation that sees up at 0, so a single failed scrape during a routine restart can page someone at night.'
        : 'With for: 1h the alert stays pending until up has been 0 for a full hour. On-call hears about the outage an hour late.' },
  ],
};

// Alertmanager walks its child routes in order and stops at the first match.
const ROUTE_RULES = [
  { uses: ['am.receiver'], test: (get) => ['oncall-pager', 'team-chat'].includes(get('am.receiver')),
    why: (get) => `Alertmanager rejects the file: undefined receiver "${get('am.receiver')}" used in route. The only receivers are team-chat and oncall-pager. Alertmanager keeps running its last good configuration, or exits if it is just starting, so this route never takes effect.` },
  { uses: ['rule.severity'], test: is('rule.severity', 'critical'),
    why: (get) => get('rule.severity') === 'warning'
      ? 'The alert carries severity=warning. The first child route matches warning and sends it to team-chat, so nobody is paged.'
      : 'The alert carries severity=page, and no child route matches it. It falls to the top-level route and its receiver, team-chat, so nobody is paged.' },
  { uses: ['am.sev'], test: is('am.sev', 'critical'),
    why: (get) => get('am.sev') === 'Critical'
      ? 'Matchers compare values exactly, and Critical is not critical. No child route matches, so the alert falls to the top-level receiver, team-chat. Nobody is paged.'
      : 'Both child routes match warning, so nothing matches severity=critical. The alert falls to the top-level receiver, team-chat. Nobody is paged.' },
  { uses: ['am.receiver'], test: is('am.receiver', 'oncall-pager'),
    why: 'The critical route sends the alert to team-chat. It posts in chat, and nobody is paged.' },
];

const warnToChat = {
  id: 'l_warn', from: 'am', to: 'chat', label: 'warnings', kind: 'ref',
  ok: 'Warnings, and any alert no child route matches, post in team-chat.', rules: [],
};

export const SCENARIOS = [
  {
    key: 'scrape',
    title: 'Scrape an App Over HTTP',
    goal: 'Prometheus scrapes the checkout app, and up{job="checkout"} returns 1.',
    story: 'Prometheus pulls. Every 15 seconds it fetches a plain-text page of numbers from each target, and it marks the target UP or DOWN by whether that fetch worked. A scrape job names the target\'s host, port and path, and the job name becomes the job label on every series it collects.',
    facts: ['Prometheus runs on 192.0.2.10 and listens only on port 9090.', 'The checkout app runs on 192.0.2.20. It has no firewall, and nothing else listens there.',
      'The team\'s dashboards and alerts all query job="checkout".', 'The app card shows which port and path serve the metrics.'],
    success: 'The targets page shows http://192.0.2.20:8081/metrics as UP, and up{job="checkout"} returns 1.',
    learn: [{ label: 'Prometheus', href: '/docs/prometheus/' }, { label: 'Observability', href: '/docs/observability/' }],
    verb: 'Scrape Target', output: 'Target Status', zone: '',
    parts: [
      { id: 'you', kind: 'Terminal', name: 'you', x: 1, y: 1, fixed: true, lang: 'PromQL',
        yaml: '# The query the team\'s dashboards and alerts use,\n# typed into the Prometheus web UI:\nup{job="checkout"}', options: {} },
      { id: 'prom', kind: 'Prometheus', icon: 'database', name: 'prometheus.yml', x: 2, y: 1, lang: 'prometheus.yml', yaml: PROM_YML,
        options: { job: ['checkout', 'checkout-app', 'prometheus'], path: ['/metrics', '/metric', '/stats'],
          host: ['192.0.2.20', '192.0.2.10', 'localhost'], port: ['8081', '8080', '9100'] } },
      { id: 'app', kind: 'Server', name: 'checkout', x: 3, y: 1, fixed: true, lang: 'Shell', yaml: APP_HOST, options: {} },
    ],
    links: [
      { id: 'l_scrape', from: 'prom', to: 'app', label: 'scrape',
        ok: 'Prometheus fetches http://192.0.2.20:8081/metrics every 15 seconds and gets 200 OK.',
        rules: [
          { uses: ['prom.host'], test: is('prom.host', '192.0.2.20'),
            why: (get) => `${get('prom.host')} is the Prometheus host itself, and the checkout app does not run there. The target shows DOWN: the scrape fails with connection refused.` },
          { uses: ['prom.port'], test: is('prom.port', '8081'),
            why: (get) => (get('prom.port') === '8080'
              ? `On port 8080 the app serves only the shop pages and answers 404 for ${get('prom.path')}. The target shows DOWN: Error scraping target: server returned HTTP status 404 Not Found.`
              : `Nothing listens on 9100 on the checkout server. 9100 is the usual node_exporter port, and this server runs none. The target shows DOWN: Error scraping target: Get "http://192.0.2.20:9100${get('prom.path')}": dial tcp 192.0.2.20:9100: connect: connection refused.`) },
          { uses: ['prom.path'], test: is('prom.path', '/metrics'),
            why: (get) => `Port 8081 serves metrics only at /metrics, and Prometheus asks for ${get('prom.path')}. The target shows DOWN: Error scraping target: server returned HTTP status 404 Not Found.` },
        ] },
      { id: 'l_query', from: 'you', to: 'prom', label: 'up{job="checkout"}',
        ok: 'Every series from the job carries job="checkout", so the query finds up and returns 1.',
        rules: [
          { uses: ['prom.job'], test: is('prom.job', 'checkout'),
            why: (get) => `The job is named ${get('prom.job')}, so every series from it carries job="${get('prom.job')}". The query up{job="checkout"} matches nothing and returns an empty result, not an error.` },
        ] },
    ],
    route: ['l_scrape', 'l_query'],
    solution: { 'prom.job': 'checkout', 'prom.path': '/metrics', 'prom.host': '192.0.2.20', 'prom.port': '8081' },
  },
  {
    key: 'servicemonitor',
    title: 'Scrape a Service With a ServiceMonitor',
    goal: 'The checkout pods in the namespace shop appear on the targets page as UP.',
    story: 'On Kubernetes, pods come and go, so nobody writes their addresses into prometheus.yml. The Prometheus Operator writes the scrape config for you: a ServiceMonitor picks Services by their labels and names one of their ports, and the Prometheus resource picks which ServiceMonitors it reads. A label that matches nothing at either selection step leaves no target at all, and no error anywhere obvious.',
    facts: ['The checkout pods listen on 8080 for shop pages and on 8081 for metrics at /metrics. On 8080 the app answers 404 Not Found for /metrics.',
      'A ServiceMonitor matches the labels on the Service object itself, and it looks only in its own namespace.',
      'The Prometheus resource kube-prom reads ServiceMonitors in every namespace and may read the namespace shop.',
      'The Operator names the scrape pool serviceMonitor/<namespace>/<name>/<index> and sets the job label to the Service name.'],
    success: 'The targets page shows the pool serviceMonitor/shop/checkout/0 with one target per checkout pod, each UP and labelled job="checkout".',
    learn: [{ label: 'Prometheus', href: '/docs/prometheus/' }, { label: 'Kubernetes Resources', href: '/docs/kubernetes_resources/' }],
    verb: 'Apply ServiceMonitor', output: 'Targets Page', zone: 'Cluster',
    parts: [
      { id: 'prom', kind: 'Prometheus', icon: 'database', name: 'kube-prom', x: 1, y: 1, fixed: true, yaml: PROM_SM, options: {} },
      { id: 'sm', kind: 'ServiceMonitor', icon: 'file', name: 'checkout', x: 2, y: 1, yaml: SERVICE_MONITOR,
        options: { release: ['kube-prom', 'checkout', 'prometheus'],
          selector: ['app.kubernetes.io/name: checkout', 'app: checkout-web', 'app: checkout'], port: ['metrics', '8081', 'http'] } },
      { id: 'svc', kind: 'Service', name: 'checkout', x: 3, y: 1, fixed: true, yaml: SERVICE_CHECKOUT,
        options: { target: ['8081', '8080', '9090'] } },
      { id: 'deploy', kind: 'Deployment', name: 'checkout', x: 4, y: 1, fixed: true, yaml: DEPLOYMENT_CHECKOUT, options: {} },
    ],
    links: [
      { id: 'l_select', from: 'prom', to: 'sm', label: 'serviceMonitorSelector', kind: 'ref',
        ok: 'The ServiceMonitor carries release=kube-prom, so the Operator adds it to the Prometheus config.',
        rules: [
          { uses: ['sm.release'], test: is('sm.release', 'kube-prom'),
            why: (get) => `The Prometheus resource selects only ServiceMonitors labelled release=kube-prom, and this one carries release=${get('sm.release')}. The Operator skips it, so no pool for it appears on the targets page, not even as DOWN.` },
        ] },
      { id: 'l_match', from: 'sm', to: 'svc', label: 'selects',
        ok: 'The ServiceMonitor matches the Service by its own label and scrapes the port named metrics.',
        rules: [
          { uses: ['sm.selector'], test: is('sm.selector', 'app.kubernetes.io/name: checkout'),
            why: (get) => (get('sm.selector') === 'app: checkout-web'
              ? 'app=checkout-web is the label on the pods, which the Service selects. A ServiceMonitor matches the labels on the Service itself, and no Service in shop carries app=checkout-web. The pool serviceMonitor/shop/checkout/0 shows No active targets in this scrape pool.'
              : `No Service in shop carries the label ${get('sm.selector').replace(': ', '=')}. The pool serviceMonitor/shop/checkout/0 shows No active targets in this scrape pool.`) },
          { uses: ['sm.port'], test: is('sm.port', 'metrics'),
            why: (get) => (get('sm.port') === 'http'
              ? `The port named http leads to 8080 in the pod, where the app serves shop pages. ${DOWN_404}`
              : 'endpoints[].port takes the name of a Service port, not its number. Written as a bare 8081, the API server rejects the ServiceMonitor: spec.endpoints[0].port in body must be of type string. Quoted as "8081", it names no Service port, and the pool has no active targets.') },
        ] },
      { id: 'l_ep', from: 'svc', to: 'deploy', label: 'targetPort',
        ok: 'The port metrics leads to 8081 in each pod, where the app serves /metrics.',
        rules: [
          { uses: ['svc.target'], test: is('svc.target', '8081'),
            why: (get) => (get('svc.target') === '8080'
              ? `The port metrics leads to 8080 in the pod, where the app serves shop pages. ${DOWN_404}`
              : 'The port metrics leads to 9090 in the pod, and nothing listens there. The target appears but shows DOWN with connection refused.') },
        ] },
    ],
    route: ['l_select', 'l_match', 'l_ep'],
    solution: { 'sm.release': 'kube-prom', 'sm.selector': 'app.kubernetes.io/name: checkout', 'sm.port': 'metrics', 'svc.target': '8081' },
  },
  {
    key: 'dashboard',
    title: 'Draw the Numbers in Grafana',
    goal: 'A Grafana panel draws checkout requests per second, one line per HTTP status code.',
    story: 'Grafana stores no metrics. A data source tells the Grafana server where Prometheus answers, and each panel sends a PromQL query through it. Prometheus never checks that a name or label in a query exists: a typo returns nothing, and the panel quietly shows No data.',
    facts: ['Grafana runs in the namespace grafana. With access: proxy, the Grafana server sends every query, not the browser.',
      'The Service prometheus in the namespace monitoring offers port 9090.',
      'The checkout card shows what Prometheus stores from the target you built.',
      'The panel must draw one line per HTTP status code, so the 500 errors stand out.'],
    success: 'The panel draws three lines, code 200, 404 and 500, in requests per second.',
    learn: [{ label: 'Grafana', href: '/docs/grafana/' }, { label: 'Prometheus', href: '/docs/prometheus/' }],
    verb: 'Load Dashboard', output: 'Panel', zone: 'Cluster',
    parts: [
      { id: 'browser', kind: 'Browser', name: 'you', x: 1, y: 1, fixed: true, outside: true,
        yaml: '# You open the Checkout dashboard in Grafana.', options: {} },
      { id: 'panel', kind: 'Dashboard Panel', icon: 'chart', name: 'requests', x: 2, y: 1, lang: 'Dashboard JSON',
        yaml: '{\n  "type": "timeseries",\n  "title": "Checkout requests per second",\n  "datasource": { "type": "prometheus", "uid": "prom-main" },\n  "targets": [{\n    "refId": "A",\n    "expr": "sum by ({{by}}) (rate({{metric}}{job=\\"{{job}}\\"}[5m]))"\n  }]\n}',
        options: { by: ['code', 'status', 'method'], metric: ['checkout_requests_total', 'checkout_requests', 'http_requests_total'],
          job: ['checkout', 'serviceMonitor/shop/checkout/0', 'shop'] } },
      { id: 'ds', kind: 'Data Source', icon: 'file', name: 'Prometheus', x: 3, y: 1, lang: 'Provisioning YAML',
        yaml: '# provisioning/datasources/prometheus.yaml\napiVersion: 1\ndatasources:\n  - name: Prometheus\n    type: prometheus\n    uid: prom-main\n    access: proxy\n    url: http://{{host}}:{{port}}',
        options: { host: ['prometheus.monitoring.svc', 'prometheus', 'localhost'], port: ['9090', '3000', '80'] } },
      { id: 'promsvc', kind: 'Service', name: 'prometheus', x: 4, y: 1, fixed: true,
        yaml: 'apiVersion: v1\nkind: Service\nmetadata:\n  name: prometheus\n  namespace: monitoring\nspec:\n  selector:\n    app.kubernetes.io/name: prometheus\n  ports:\n    - name: web\n      port: 9090\n      targetPort: 9090', options: {} },
      { id: 'app', kind: 'Pod', name: 'checkout', x: 5, y: 1, fixed: true, lang: 'Metrics',
        yaml: '# What Prometheus stores from the checkout target.\n# Every series also carries job="checkout"\n# and namespace="shop".\n# TYPE checkout_requests_total counter\ncheckout_requests_total{code="200",method="GET"} 10412\ncheckout_requests_total{code="200",method="POST"} 1870\ncheckout_requests_total{code="404",method="GET"} 52\ncheckout_requests_total{code="500",method="POST"} 31',
        options: {} },
    ],
    links: [
      { id: 'l_view', from: 'browser', to: 'panel', label: 'opens', ok: 'The browser loads the dashboard from Grafana.', rules: [] },
      { id: 'l_ds', from: 'panel', to: 'ds', label: 'uid prom-main', kind: 'ref',
        ok: 'The panel names its data source by uid, prom-main.', rules: [] },
      { id: 'l_url', from: 'ds', to: 'promsvc', label: 'url',
        ok: 'The Grafana server reaches the Service prometheus on port 9090.',
        rules: [
          { uses: ['ds.host'], test: is('ds.host', 'prometheus.monitoring.svc'),
            why: (get) => (get('ds.host') === 'localhost'
              ? 'With access: proxy, the Grafana server sends the query, and localhost is the Grafana pod itself, not Prometheus. The data source test fails, and every panel shows an error.'
              : 'Grafana runs in the namespace grafana, and a short name finds only Services in the pod\'s own namespace. The name prometheus does not resolve: the data source test fails with lookup prometheus: no such host.') },
          { uses: ['ds.port'], test: is('ds.port', '9090'),
            why: (get) => `The Service prometheus offers port 9090, not ${get('ds.port')}.${get('ds.port') === '3000' ? ' 3000 is Grafana\'s own port.' : ''} Nothing answers on ${get('ds.port')}, so the connection fails and every panel shows an error.` },
        ] },
      { id: 'l_series', from: 'promsvc', to: 'app', label: 'series',
        ok: 'The query finds checkout_requests_total for job="checkout" and sums it into one line per code.',
        rules: [
          { uses: ['panel.metric'], test: is('panel.metric', 'checkout_requests_total'),
            why: (get) => (get('panel.metric') === 'checkout_requests'
              ? 'No series is named checkout_requests. The counter is checkout_requests_total, and counter names end in _total. The query returns nothing, and the panel shows No data.'
              : 'The checkout app exposes no metric named http_requests_total. Its counter is checkout_requests_total. The query returns nothing, and the panel shows No data.') },
          { uses: ['panel.job'], test: is('panel.job', 'checkout'),
            why: (get) => (get('panel.job') === 'shop'
              ? 'shop is the namespace label. The job label is the Service name, checkout. The query returns nothing, and the panel shows No data.'
              : 'serviceMonitor/shop/checkout/0 names the scrape pool, not the job. The Operator sets job to the Service name, checkout. The query returns nothing, and the panel shows No data.') },
          { uses: ['panel.by'], test: is('panel.by', 'code'),
            why: (get) => (get('panel.by') === 'method'
              ? 'The panel draws one line per method, GET and POST, not one per status code. The 500 errors hide inside the POST line.'
              : 'No series has a label named status, so sum by (status) adds every series into one line with no labels. The 500 errors disappear into the total.') },
        ] },
    ],
    route: ['l_view', 'l_ds', 'l_url', 'l_series'],
    solution: { 'panel.by': 'code', 'panel.metric': 'checkout_requests_total', 'panel.job': 'checkout',
      'ds.host': 'prometheus.monitoring.svc', 'ds.port': '9090' },
  },
  {
    key: 'alert',
    title: 'Page On-Call When Checkout Goes Down',
    goal: 'About five minutes after checkout goes down, the on-call engineer is paged.',
    story: 'A graph helps only when someone looks at it. Prometheus evaluates alerting rules on a timer and sends firing alerts to Alertmanager, which picks a receiver by the alert\'s labels. The rule decides when; the route decides who.',
    facts: ['At 02:10 the checkout pods start to crash and restart in a loop. The pods stay in place, so the target stays listed and up{job="checkout"} drops to 0.',
      'On-call must hear within about five minutes. One failed scrape must not page anyone.',
      'Alerts carry severity critical, which pages on-call, or warning, which posts in team-chat.',
      'Alertmanager tries its child routes in order and stops at the first that matches. An alert no child matches goes to the top-level receiver.'],
    success: 'At 02:15 CheckoutDown fires with severity=critical, and Alertmanager pages on-call through oncall-pager.',
    learn: [{ label: 'Prometheus', href: '/docs/prometheus/' }, { label: 'SRE', href: '/docs/sre/' }],
    verb: 'Fire Alert', output: 'Alert Timeline', zone: 'Cluster',
    parts: [
      { id: 'app', kind: 'Pod', name: 'checkout', x: 1, y: 1, fixed: true, lang: 'PromQL',
        yaml: '# 02:10: checkout crashes and restarts in a loop.\n# Every scrape fails, so Prometheus records:\nup{job="checkout"} 0', options: {} },
      { id: 'prom', kind: 'Prometheus', icon: 'database', name: 'kube-prom', x: 2, y: 1, fixed: true, yaml: PROM_RULES, options: {} },
      { id: 'rule', kind: 'PrometheusRule', icon: 'bell', name: 'checkout-alerts', x: 2, y: 2, yaml: RULE_HEAD,
        options: { release: ['kube-prom', 'checkout', 'payments'],
          expr: ['up{job="checkout"} == 0', 'up{job="checkout"} == 1', 'absent(up{job="checkout"})'],
          for: ['5m', '0s', '1h'], severity: ['critical', 'warning', 'page'] } },
      { id: 'am', kind: 'Alertmanager', icon: 'router', name: 'alertmanager.yml', x: 3, y: 1, lang: 'alertmanager.yml', yaml: ALERTMANAGER,
        options: { sev: ['critical', 'warning', 'Critical'], receiver: ['oncall-pager', 'team-chat', 'pagerduty'] } },
      { id: 'pager', kind: 'User', name: 'on-call', x: 5, y: 1, fixed: true, outside: true,
        yaml: '# The on-call engineer\'s phone.\n# The receiver oncall-pager reaches it.', options: {} },
      { id: 'chat', kind: 'Chat', icon: 'bell', name: 'team-chat', x: 5, y: 2, fixed: true, outside: true,
        yaml: '# The payments team\'s chat channel.\n# Nobody reads it at 02:00.', options: {} },
    ],
    links: [
      { id: 'l_up', from: 'app', to: 'prom', label: 'scrape', ok: 'Prometheus scrapes checkout, and up{job="checkout"} is 0 while it is down.', rules: [] },
      loadRules,
      fire,
      { id: 'l_route', from: 'am', to: 'pager', label: 'route',
        ok: 'The child route for severity=critical matches, and oncall-pager pages the on-call engineer.', rules: ROUTE_RULES },
      warnToChat,
    ],
    route: ['l_up', 'l_load', 'l_fire', 'l_route'],
    solution: { 'rule.release': 'kube-prom', 'rule.expr': 'up{job="checkout"} == 0', 'rule.for': '5m', 'rule.severity': 'critical',
      'am.sev': 'critical', 'am.receiver': 'oncall-pager' },
  },
  {
    key: 'silence',
    title: 'Silence a Planned Migration and Still Page On-Call',
    goal: 'During tonight\'s migration CheckoutSlow stays quiet and never pages, and CheckoutDown still pages on-call.',
    story: 'Tonight the checkout database moves to a new server, and checkout runs slow while it does. CheckoutSlow will fire, and everyone expects it. A silence mutes every alert whose labels match it until it expires, so a silence that is too wide also mutes the outage you need to hear about.',
    facts: ['The migration runs from 01:00 to 03:00. You add the silence at 01:00. amtool reads the Alertmanager address from its config file.',
      'CheckoutSlow is a low-severity alert. It must never page on-call, tonight or later.',
      'Both alerts carry job="checkout" and team="payments". Their alertname is the name in the rule.',
      'The Prometheus resource and the Alertmanager routes are the ones you built.'],
    success: '01:10: CheckoutSlow fires, and the silence keeps it out of chat and off the pager. 02:10: checkout goes down, and at 02:15 CheckoutDown pages on-call.',
    learn: [{ label: 'Prometheus', href: '/docs/prometheus/' }, { label: 'Incidents and Postmortems', href: '/docs/incidents_postmortems/' }],
    verb: 'Run the Night', output: 'Night Log', zone: 'Cluster',
    parts: [
      { id: 'prom', kind: 'Prometheus', icon: 'database', name: 'kube-prom', x: 1, y: 1, fixed: true, yaml: PROM_RULES, options: {} },
      { id: 'rule', kind: 'PrometheusRule', icon: 'bell', name: 'checkout-alerts', x: 2, y: 1, yaml: RULE_BOTH, given: RULE_GIVEN,
        options: { slowsev: ['warning', 'critical'] } },
      { id: 'am', kind: 'Alertmanager', icon: 'router', name: 'alertmanager.yml', x: 3, y: 1, fixed: true, lang: 'alertmanager.yml',
        yaml: ALERTMANAGER, given: AM_GIVEN, options: {} },
      { id: 'silence', kind: 'Silence', icon: 'lock', name: 'migration', x: 3, y: 2, lang: 'Shell',
        yaml: '# 01:00, as the migration starts:\namtool silence add {{matcher}} \\\n  --duration={{duration}} \\\n  --comment="checkout DB migration, 01:00 to 03:00"',
        options: { matcher: ['alertname="CheckoutSlow"', 'job="checkout"', 'severity="critical"'], duration: ['2h', '30m', '7d'] } },
      { id: 'pager', kind: 'User', name: 'on-call', x: 5, y: 1, fixed: true, outside: true,
        yaml: '# The on-call engineer\'s phone.\n# The receiver oncall-pager reaches it.', options: {} },
      { id: 'chat', kind: 'Chat', icon: 'bell', name: 'team-chat', x: 5, y: 2, fixed: true, outside: true,
        yaml: '# The payments team\'s chat channel.', options: {} },
    ],
    links: [
      loadRules,
      fire,
      { id: 'l_quiet', from: 'silence', to: 'am', label: 'mutes CheckoutSlow', kind: 'ref',
        ok: 'The silence matches CheckoutSlow and lasts exactly as long as the migration.',
        rules: [
          { uses: ['silence.matcher', 'rule.slowsev'], test: (get) => mutes(get('silence.matcher'), SLOW(get)),
            why: (get) => `The silence matches only alerts with severity=critical, and CheckoutSlow carries severity=${get('rule.slowsev')}. CheckoutSlow is not muted and notifies all through the migration.` },
          { uses: ['silence.duration'], test: is('silence.duration', '2h'),
            why: (get) => (get('silence.duration') === '30m'
              ? 'The silence expires at 01:30, an hour and a half before the migration ends. From then on CheckoutSlow notifies again.'
              : 'The silence mutes CheckoutSlow for a week, long after the migration ends. A real slowdown in that week notifies nobody.') },
        ] },
      { id: 'l_route', from: 'am', to: 'pager', label: 'route', needs: ['silence'],
        ok: 'No active silence matches CheckoutDown, so the critical route pages on-call through oncall-pager.',
        rules: [
          ...ROUTE_RULES,
          // A 30m silence has expired by 02:10, so it cannot mute the outage.
          { uses: ['silence.matcher', 'silence.duration'],
            test: (get) => !(mutes(get('silence.matcher'), DOWN) && get('silence.duration') !== '30m'),
            why: (get) => `The silence ${get('silence.matcher')} matches CheckoutDown too, and it is still active at 02:10. Checkout goes down, Alertmanager mutes CheckoutDown, and nobody is paged.` },
        ] },
      { id: 'l_deny', from: 'rule', to: 'pager', label: 'CheckoutSlow must not page', kind: 'deny',
        ok: 'CheckoutSlow carries severity=warning, so Alertmanager routes it to team-chat, never to the pager.',
        rules: [
          { uses: ['rule.slowsev'], test: is('rule.slowsev', 'warning'),
            why: (get) => (mutes(get('silence.matcher'), SLOW(get)) && get('silence.duration') !== '30m'
              ? 'CheckoutSlow carries severity=critical, so the critical route sends it to oncall-pager. The silence hides it only until it expires; after that, every slowdown wakes on-call.'
              : 'CheckoutSlow carries severity=critical, so the critical route sends it to oncall-pager. On-call is woken tonight for a slowdown everyone expected.') },
        ] },
      warnToChat,
    ],
    route: ['l_load', 'l_fire', 'l_quiet', 'l_route'],
    solution: { 'rule.slowsev': 'warning', 'silence.matcher': 'alertname="CheckoutSlow"', 'silence.duration': '2h' },
  },
];

// The pack the Builder pages read. Every file in this folder exports one.
export const PACK = {
  key: 'observability',
  order: 11,
  title: 'Observability Builder',
  blurb: 'Follow a number from an app to a scrape, a graph and a page to the right person at night.',
  topics: ['observability', 'prometheus', 'grafana'],
  scenarios: SCENARIOS,
};
