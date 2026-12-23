// The five YAML Builder scenarios, easy to hard. Each one has the same three
// pieces: a YAML file, the data a parser makes of it (shown as JSON, read with
// jq paths), and the program that expects a shape. A connection is green when
// the parser produces what the reader expects. The scenarios cover nesting,
// scalar types, block strings, anchors and merge keys across documents, and a
// schema check that catches what a plain parse cannot.
//
// The shape follows kubernetes.mjs: {{name}} marks a value the player fills in,
// `options` lists the choices, `given` values arrive finished. Every message
// was checked against PyYAML 6.0.5, go-yaml v2.4.4 through sigs.k8s.io/yaml
// 1.6.0 (what kubectl 1.38 and Helm 4.3 parse with), go-yaml v3.0.6 and v4.0.0,
// yq 4.55.1, the JavaScript yaml 2.9.1 and js-yaml 5.6.1, a Kubernetes 1.37
// API server, kubeconform 0.8.0 and Python 3.14. A message quotes a tool word
// for word only where the tool prints that text.

const is = (ref, want) => (get) => get(ref) === want;

// The choices show whitespace the way an editor does with whitespace visible.
const sp = (n) => '\u00b7'.repeat(n);
const TAB = '\u2192';

// ---------- Scenario 1: nesting ----------

const NETS_LIST = '[198.51.100.0/24, 203.0.113.0/24]';
const NETS_TEXT = '198.51.100.0/24, 203.0.113.0/24';
const NETS_BLOCK = '- 198.51.100.0/24';
const PORT_OK = `${sp(2)}port: 8080`;
const PORT_TOP = 'port: 8080';
const PORT_TAB = `${TAB}port: 8080`;
const PORT_DEEP = `${sp(4)}port: 8080`;
const SERVER_FULL = '{"host": "0.0.0.0", "port": 8080}';
const SERVER_STR = '{"host": "0.0.0.0", "port": "8080"}';
const SERVER_HOST = '{"host": "0.0.0.0"}';
const ALLOWED_LIST = '["198.51.100.0/24", "203.0.113.0/24"]';
const ALLOWED_TEXT = '"198.51.100.0/24, 203.0.113.0/24"';
const NO_LOAD = 'PyYAML refuses the file, so app.py stops at yaml.safe_load before it reads any value.';

// ---------- Scenario 2: types ----------

const CM_REFUSED = (type) => `The API server refuses the ConfigMap with BadRequest: json: cannot unmarshal ${type} into Go struct field ConfigMap.data of type string.`;
const UMASK_JSON = { '0022': '18', '"0022"': '"0022"', 22: '22' };

// ---------- Scenario 3: block strings ----------

const TOKEN = 'example-token-7f3a';
const TOKEN_JSON = `"${TOKEN}"`;
const TOKEN_JSON_NL = `"${TOKEN}\\n"`;

// ---------- Scenario 4: anchors, merge keys, documents ----------

const IMAGE = 'registry.example.com/web:1.10';
const IMAGE_JSON = `"${IMAGE}"`;
const CMD_APP = '["python3", "/app/app.py"]';
const CMD_MIGRATE = '["python3", "/app/migrate.py"]';
const HALF = (get) => (get('file.sep') === '---'
  ? ' kubectl still applies the document it could read, so the ConfigMap is in the cluster, the Deployment is not, and kubectl exits 1.'
  : '');
const parses4 = (get) => get('file.sep') !== '...' && get('file.anchor') === '&app' && get('file.merge') !== '*app';

// ---------- Scenario 5: schema ----------

const RES = 'resources: { limits: { memory: 256Mi } }';
const RES_OK = `${sp(10)}${RES}`;
const RES_PORT = `${sp(14)}${RES}`;
const RES_TEMPLATE = `${sp(4)}${RES}`;
const RES_BROKEN = `${sp(12)}${RES}`;
const PATH_OK = '.spec.template.spec.containers[0].resources';
const PATH_PORT = '.spec.template.spec.containers[0].ports[0].resources';
const PATH_TEMPLATE = '.spec.template.resources';
const PATH_OF = { [RES_OK]: PATH_OK, [RES_PORT]: PATH_PORT, [RES_TEMPLATE]: PATH_TEMPLATE };
const SERVER = 'kubectl apply --dry-run=server -f';
const CLIENT = 'kubectl apply --dry-run=client -f';
const KC = 'kubeconform';
const KC_STRICT = 'kubeconform -strict';
const YQ = 'yq -e .';
const ENV_REFUSED = 'json: cannot unmarshal number into Go struct field EnvVar.spec.template.spec.containers.env.value of type string';
// Why a check lets a misplaced field through.
const MISSES = {
  [CLIENT]: 'a client dry run does not check fields against the schema',
  [KC]: 'without -strict, kubeconform allows fields the schema does not list',
  [YQ]: 'yq checks only that the YAML parses',
};

const DEPLOYMENT = `apiVersion: apps/v1
kind: Deployment
metadata: { name: web }
spec:
  selector: { matchLabels: { app: web } }
  template:
    metadata: { labels: { app: web } }
    spec:
      containers:
        - name: web
          image: ${IMAGE}
          env:
            - name: PORT
              value: {{port}}
          ports:
            - containerPort: 8080
{{res}}`;

export const SCENARIOS = [
  {
    key: 'nesting',
    title: 'Nest Each Key Under the Right Parent',
    goal: 'app.py starts on port 8080 and allows two networks.',
    story: 'YAML shows nesting with indentation: a key belongs to the nearest line above it that sits further left. A parser turns the file into data, maps and lists, and the program reads that data by path. A key under the wrong parent still parses, but the program looks for it in the wrong place.',
    facts: [
      'app.py reads the file with PyYAML 6.0.5: cfg = yaml.safe_load(open("config.yaml")).',
      'It reads the port at cfg["server"]["port"], the jq path .server.port, and loops over cfg["allowed"], a list of networks.',
      'In the choices, each \u00b7 stands for one space and \u2192 for a tab, the way an editor shows them with whitespace visible.',
      'YAML indents with spaces only. It refuses a tab in indentation.',
      'Square brackets write a list on one line: [a, b]. Commas alone do not make a list.',
    ],
    success: 'app.py starts on port 8080 and allows 198.51.100.0/24 and 203.0.113.0/24. PyYAML handed it a map under server and a list under allowed.',
    learn: [{ label: 'YAML', href: '/docs/yaml/' }, { label: 'Python', href: '/docs/python/' }],
    verb: 'Run app.py',
    output: 'Terminal',
    zone: 'Your Laptop',
    parts: [
      { id: 'file', kind: 'File', name: 'config.yaml', lang: 'YAML', x: 1, y: 1,
        yaml: '# The settings app.py reads.\nserver:\n  host: 0.0.0.0\n{{port}}\nallowed: {{nets}}',
        options: { port: [PORT_OK, PORT_TOP, PORT_TAB, PORT_DEEP], nets: [NETS_LIST, NETS_TEXT, NETS_BLOCK] } },
      { id: 'json', kind: 'Parsed JSON', name: 'safe_load result', icon: 'package', lang: 'Parsed JSON', x: 2, y: 1,
        yaml: '# What yaml.safe_load hands app.py, read\n# with jq paths. Fill in what PyYAML makes\n# of config.yaml.\n.server:  {{server}}\n.allowed: {{allowed}}',
        options: { server: [SERVER_FULL, SERVER_STR, SERVER_HOST], allowed: [ALLOWED_LIST, ALLOWED_TEXT] } },
      { id: 'app', kind: 'Program', name: 'app.py', icon: 'terminal', lang: 'Python', x: 3, y: 1, fixed: true,
        yaml: 'import ipaddress, yaml\n\ncfg = yaml.safe_load(open("config.yaml"))\nport = cfg["server"]["port"]\nnets = [ipaddress.ip_network(n)\n        for n in cfg["allowed"]]\nserve(port, nets)',
        options: {} },
    ],
    links: [
      { id: 'l_parse', from: 'file', to: 'json', label: 'safe_load',
        ok: 'PyYAML parses config.yaml, and the JSON shows what it produced.',
        rules: [
          { uses: ['file.port'], test: (get) => [PORT_OK, PORT_TOP].includes(get('file.port')),
            why: (get) => (get('file.port') === PORT_TAB
              ? 'PyYAML stops: found character \'\\t\' that cannot start any token. YAML indentation must be spaces, and the line starts with a tab.'
              : 'PyYAML stops: mapping values are not allowed here. Four spaces put port deeper than host, so PyYAML reads the line as more of the value 0.0.0.0, and a plain value cannot hold a colon followed by a space.') },
          { uses: ['file.nets'], test: (get) => get('file.nets') !== NETS_BLOCK,
            why: 'PyYAML stops: sequence entries are not allowed here. A block list cannot start on the same line as its key. Put each - item on its own line under allowed:, or write the list in square brackets.' },
          { uses: ['json.server', 'file.port'], test: (get) => get('json.server') === (get('file.port') === PORT_TOP ? SERVER_HOST : SERVER_FULL),
            why: (get) => {
              if (get('file.port') === PORT_TOP) return `With no indentation, port sits at the top level beside server, so .server is ${SERVER_HOST}.`;
              if (get('json.server') === SERVER_STR) return 'PyYAML reads the plain 8080 as the integer 8080, not the string "8080". Only quotes make it a string.';
              return `Two spaces line port up with host, so port belongs to server: .server is ${SERVER_FULL}.`;
            } },
          { uses: ['json.allowed', 'file.nets'], test: (get) => get('json.allowed') === (get('file.nets') === NETS_LIST ? ALLOWED_LIST : ALLOWED_TEXT),
            why: (get) => (get('file.nets') === NETS_LIST
              ? `Square brackets make a list: .allowed is ${ALLOWED_LIST}.`
              : `Without brackets the value is one plain string, commas and all: .allowed is ${ALLOWED_TEXT}.`) },
        ] },
      { id: 'l_read', from: 'json', to: 'app', label: 'reads',
        ok: 'app.py finds the port under server and a list of networks under allowed.',
        rules: [
          // PyYAML reads the whole file before app.py reads a value, so a
          // broken allowed line hides the KeyError.
          { uses: ['file.port', 'file.nets'], test: is('file.port', PORT_OK),
            why: (get) => (get('file.port') === PORT_TOP && get('file.nets') !== NETS_BLOCK
              ? 'app.py stops with KeyError: \'port\'. The map under server holds only host; port sits at the top level, where app.py does not look.'
              : NO_LOAD) },
          { uses: ['file.nets'], test: is('file.nets', NETS_LIST),
            why: (get) => (get('file.nets') === NETS_TEXT
              ? 'app.py stops with ValueError: \'1\' does not appear to be an IPv4 or IPv6 network. allowed is a string, and the loop walks it one character at a time.'
              : NO_LOAD) },
        ] },
    ],
    route: ['l_parse', 'l_read'],
    solution: { 'file.port': PORT_OK, 'file.nets': NETS_LIST, 'json.server': SERVER_FULL, 'json.allowed': ALLOWED_LIST },
  },
  {
    key: 'types',
    title: 'Keep Every ConfigMap Value a String',
    goal: 'kubectl apply stores the ConfigMap web-env with all three values as text.',
    story: 'The parser, not you, decides the type of an unquoted value. kubectl turns your YAML into JSON before it sends it, and the API server checks each field against its type. A ConfigMap holds only strings under data, so a value the parser reads as a number or a boolean is refused.',
    facts: [
      'The app needs APP_VERSION 1.10, COUNTRY NO (the country code for Norway) and UMASK 0022, each as text exactly as written.',
      'kubectl reads YAML with go-yaml v2, through sigs.k8s.io/yaml, and follows YAML 1.1 for plain values: yes, no, on, off, y, n and NO are booleans, and a number with a leading 0 is octal. Helm 4 reads values files the same way.',
      'Every parser reads a plain 1.10 as a number, the same number as 1.1. Quotes make any value a string.',
      'yq 4.55.1 follows YAML 1.2: yq -o json prints a plain NO as the string "NO" and 0022 as 22. A check with yq does not show what kubectl sends.',
      'The cluster runs Kubernetes 1.37. When several values have the wrong type, the API server names the first one in alphabetical order of the keys.',
    ],
    success: 'configmap/web-env created. The API server stores APP_VERSION "1.10", COUNTRY "NO" and UMASK "0022".',
    learn: [{ label: 'YAML', href: '/docs/yaml/' }, { label: 'jq and yq', href: '/docs/jq_yq/' }],
    verb: 'Run kubectl apply',
    output: 'kubectl Output',
    zone: 'Cluster',
    parts: [
      { id: 'cm', kind: 'ConfigMap', name: 'web-env', lang: 'YAML', x: 1, y: 1, outside: true,
        yaml: '# web-env.yaml, applied with kubectl apply -f.\napiVersion: v1\nkind: ConfigMap\nmetadata:\n  name: web-env\ndata:\n  APP_VERSION: {{version}}\n  COUNTRY: {{country}}\n  UMASK: {{umask}}',
        options: { version: ['1.10', '"1.10"'], country: ['NO', '"NO"'], umask: ['0022', '"0022"', '22'] } },
      { id: 'json', kind: 'Parsed JSON', name: 'kubectl request', icon: 'package', lang: 'Parsed JSON', x: 2, y: 1, outside: true,
        yaml: '# Two values in the JSON kubectl sends,\n# read with jq. Fill in what go-yaml v2\n# makes of them.\n.data.COUNTRY: {{pcountry}}\n.data.UMASK:   {{pumask}}',
        options: { pcountry: ['"NO"', 'false', 'true'], pumask: ['"0022"', '18', '22'] } },
      { id: 'api', kind: 'API Server', name: 'Kubernetes 1.37', icon: 'server', lang: 'Description', x: 3, y: 1, fixed: true,
        yaml: '# The ConfigMap type in the API:\n#   data: a map of string to string\n# A value of any other type is refused,\n# and nothing is stored.',
        options: {} },
    ],
    links: [
      { id: 'l_parse', from: 'cm', to: 'json', label: 'kubectl parses',
        ok: 'The JSON shows what go-yaml v2 makes of each value.',
        rules: [
          { uses: ['json.pcountry', 'cm.country'], test: (get) => get('json.pcountry') === (get('cm.country') === 'NO' ? 'false' : '"NO"'),
            why: (get) => {
              if (get('cm.country') === '"NO"') return 'Quotes make "NO" a string in every parser: kubectl sends "NO".';
              if (get('json.pcountry') === 'true') return 'In YAML 1.1, NO is a way to write false, not true: kubectl sends false.';
              return 'go-yaml v2 follows YAML 1.1, where a plain NO is a boolean: kubectl sends false. yq -o json would print "NO", which is why a check with yq misses it.';
            } },
          { uses: ['json.pumask', 'cm.umask'], test: (get) => get('json.pumask') === UMASK_JSON[get('cm.umask')],
            why: (get) => {
              const umask = get('cm.umask');
              if (umask === '"0022"') return 'Quotes make "0022" a string in every parser: kubectl sends "0022".';
              if (umask === '22') return 'A plain 22 has no leading 0, so it is the decimal number 22: kubectl sends 22.';
              return get('json.pumask') === '22'
                ? 'go-yaml v2 reads a leading 0 as octal: 0022 is octal for 18, and kubectl sends 18. yq -o json prints 22, because YAML 1.2 dropped that rule.'
                : 'Without quotes, 0022 is a number. go-yaml v2 reads the leading 0 as octal and sends 18.';
            } },
        ] },
      { id: 'l_store', from: 'json', to: 'api', label: 'stores',
        ok: 'Every value under data is a string, so the API server stores the ConfigMap.',
        rules: [
          { uses: ['cm.version'], test: is('cm.version', '"1.10"'),
            why: `${CM_REFUSED('number')} Every parser reads a plain 1.10 as a number, the same as 1.1. Write "1.10".` },
          { uses: ['cm.country'], test: is('cm.country', '"NO"'),
            why: `${CM_REFUSED('bool')} go-yaml v2 reads a plain NO as false. Write "NO".` },
          { uses: ['cm.umask'], test: is('cm.umask', '"0022"'),
            why: (get) => `${CM_REFUSED('number')} ${get('cm.umask') === '22'
              ? 'A plain 22 is a number, and the leading zeros are gone.'
              : 'go-yaml v2 reads a plain 0022 as the octal number 18.'} Write "0022".` },
        ] },
    ],
    route: ['l_parse', 'l_store'],
    solution: { 'cm.version': '"1.10"', 'cm.country': '"NO"', 'cm.umask': '"0022"', 'json.pcountry': '"NO"', 'json.pumask': '"0022"' },
  },
  {
    key: 'blocks',
    title: 'Carry a File, a Token and a Command in Block Strings',
    goal: 'The web pod starts app.py with its config file and sends a clean token to the orders API.',
    story: 'A ConfigMap or a Secret often carries a whole file inside one YAML string. A block string keeps it readable: | keeps every line break, and > folds lines into one. A - after either drops the final newline, and a + keeps every trailing one. The program that reads the string decides which is right.',
    facts: [
      'app.py parses config.yaml with PyYAML, as in the first scenario, so the file must keep its line breaks.',
      'app.py reads the token file as it is and sends it in an Authorization header with urllib from Python 3.14, which refuses a header value that ends in a newline.',
      'sh -c runs its argument as a shell script, where each line break ends a command. exec replaces the shell with the program it starts.',
      'Without --config, app.py looks for config.yaml in /app, where the image has none, and exits with FileNotFoundError.',
      'The Deployment mounts web-config at /etc/web and api-token at /run/secrets/api.',
      'With >, lines at the block\'s own indentation fold into one line; lines indented further keep their line breaks. With no mark after | or >, the string ends with exactly one newline.',
    ],
    success: 'app.py starts with /etc/web/config.yaml, sends the token with no newline, and the orders API answers 200 OK.',
    learn: [{ label: 'YAML', href: '/docs/yaml/' }, { label: 'Kubernetes Resources', href: '/docs/kubernetes_resources/' }],
    verb: 'Start the Pod',
    output: 'Pod Logs',
    zone: 'Cluster',
    parts: [
      { id: 'cm', kind: 'ConfigMap', name: 'web-config', lang: 'YAML', x: 1, y: 1,
        yaml: 'apiVersion: v1\nkind: ConfigMap\nmetadata:\n  name: web-config\ndata:\n  config.yaml: {{cfg}}\n    log_level: info\n    server:\n      host: 0.0.0.0\n      port: 8080\n    allowed: [198.51.100.0/24, 203.0.113.0/24]',
        options: { cfg: ['|', '>', '>-'] } },
      { id: 'secret', kind: 'Secret', name: 'api-token', lang: 'YAML', x: 1, y: 2,
        yaml: 'apiVersion: v1\nkind: Secret\nmetadata:\n  name: api-token\nstringData:\n  token: {{tok}}\n    example-token-7f3a',
        options: { tok: ['|-', '|', '|+'] } },
      { id: 'deploy', kind: 'Deployment', name: 'web', lang: 'YAML', x: 2, y: 1, fixed: true,
        yaml: `# The web container in the Deployment web.\ncontainers:\n  - name: web\n    image: ${IMAGE}\n    command: ["sh", "-c"]\n    args:\n      - {{cmd}}\n        exec python3 /app/app.py\n        --config /etc/web/config.yaml\n        --token-file /run/secrets/api/token\n    volumeMounts:\n      - { name: config, mountPath: /etc/web }\n      - { name: token, mountPath: /run/secrets/api }`,
        options: { cmd: ['>-', '|', '|-'] } },
      { id: 'json', kind: 'Parsed JSON', name: 'token value', icon: 'package', lang: 'Parsed JSON', x: 2, y: 2,
        yaml: '# The token kubectl sends, read with jq.\n# The mounted file holds exactly this text.\n.stringData.token: {{ptoken}}',
        options: { ptoken: [TOKEN_JSON, TOKEN_JSON_NL] } },
      { id: 'app', kind: 'Program', name: 'app.py', icon: 'terminal', lang: 'Python', x: 3, y: 1, fixed: true,
        yaml: '# Inside the web image, at /app/app.py.\ncfg = yaml.safe_load(open(args.config))\ntoken = open(args.token_file).read()\nreq = urllib.request.Request(\n    "https://api.example.com/v1/orders",\n    headers={"Authorization": "Bearer " + token})\nurllib.request.urlopen(req)',
        options: {} },
    ],
    links: [
      { id: 'l_start', from: 'deploy', to: 'app', label: 'sh -c',
        ok: '> folds the three lines into one, so sh runs one command: app.py with both flags.',
        rules: [
          { uses: ['deploy.cmd'], test: is('deploy.cmd', '>-'),
            why: (get) => `With ${get('deploy.cmd')}, every line break stays, and sh -c runs each line as its own command. exec python3 /app/app.py replaces the shell, so app.py starts with no flags and the two flag lines never run. It finds no /app/config.yaml and exits with FileNotFoundError.${
              get('deploy.cmd') === '|-' ? ' The - drops only the final newline.' : ''}` },
        ] },
      { id: 'l_cfg', from: 'cm', to: 'app', label: 'config.yaml', kind: 'ref', needs: ['deploy'],
        ok: 'config.yaml keeps its line breaks, so PyYAML parses it into the same data as in the first scenario.',
        rules: [
          { uses: ['cm.cfg'], test: is('cm.cfg', '|'),
            why: (get) => `With ${get('cm.cfg')}, the lines at the block's own indentation fold together: log_level: info and server: become one line, log_level: info server:. PyYAML refuses that text with mapping values are not allowed here, so app.py cannot load this config. The lines indented further keep their breaks, which is why the rest looks untouched.` },
        ] },
      { id: 'l_pred', from: 'secret', to: 'json', label: 'kubectl parses',
        ok: 'The JSON shows the token exactly as the Secret stores it.',
        rules: [
          { uses: ['json.ptoken', 'secret.tok'], test: (get) => get('json.ptoken') === (get('secret.tok') === '|-' ? TOKEN_JSON : TOKEN_JSON_NL),
            why: (get) => {
              if (get('secret.tok') === '|-') return `|- strips the final newline, so the token is ${TOKEN_JSON}.`;
              if (get('secret.tok') === '|+') return `|+ keeps every trailing newline, and the block ends with one, so the token is ${TOKEN_JSON_NL}.`;
              return `With | and no mark, the block ends with exactly one newline, so the token is ${TOKEN_JSON_NL}.`;
            } },
        ] },
      { id: 'l_tok', from: 'secret', to: 'app', label: 'token', kind: 'ref', needs: ['deploy'],
        ok: 'The token file holds the token and nothing else, so the header is valid.',
        rules: [
          { uses: ['secret.tok'], test: is('secret.tok', '|-'),
            why: (get) => `With ${get('secret.tok')}, the token file ends with a newline, and app.py puts it in the header as it is. When app.py sends the request, urllib refuses that header: ValueError: Invalid header value b'Bearer ${TOKEN}\\n'. Use |- to drop the final newline.` },
        ] },
    ],
    route: ['l_start', 'l_cfg', 'l_pred', 'l_tok'],
    solution: { 'cm.cfg': '|', 'secret.tok': '|-', 'deploy.cmd': '>-', 'json.ptoken': TOKEN_JSON },
  },
  {
    key: 'anchors',
    title: 'Share Settings With Anchors and Merge Keys',
    goal: 'One kubectl apply creates the ConfigMap and the Deployment, and both containers share one image and its settings.',
    story: 'One file can hold several documents, each started by a line of three dashes. Inside a document, an anchor (&name) labels a node, an alias (*name) repeats it, and the merge key (<<) copies the keys of an anchored map into another map, where keys you write yourself win. Here the migrate init container and the web container share an image and their env settings.',
    facts: [
      'kubectl splits a file into documents only at lines of ---, and sends each document on its own, in order.',
      'An anchor must come before its aliases. kubectl parses each document on its own, so an anchor works only inside its own document.',
      'An alias repeats a whole node as it is. Only a merge key lets you copy a map and then add or change keys.',
      'kubectl reads YAML with go-yaml v2, which supports merge keys, as do PyYAML, Helm 4 and yq 4.55.1. Merge keys come from YAML 1.1 and are not in YAML 1.2: by default, the JavaScript libraries yaml 2.9 and js-yaml 5.6 read << as an ordinary key.',
      'The ConfigMap is the one you built in the second scenario, written in flow style with braces.',
    ],
    success: 'configmap/web-env created and deployment.apps/web created. The web container runs the shared image with its own command.',
    learn: [{ label: 'YAML', href: '/docs/yaml/' }, { label: 'jq and yq', href: '/docs/jq_yq/' }],
    verb: 'Run kubectl apply',
    output: 'kubectl Output',
    zone: 'Cluster',
    parts: [
      { id: 'file', kind: 'File', name: 'web.yaml', lang: 'YAML', x: 1, y: 1, outside: true,
        yaml: `apiVersion: v1
kind: ConfigMap
metadata: { name: web-env }
data: { APP_VERSION: {{version}}, COUNTRY: {{country}}, UMASK: {{umask}} }
{{sep}}
apiVersion: apps/v1
kind: Deployment
metadata: { name: web }
spec:
  selector: { matchLabels: { app: web } }
  template:
    metadata: { labels: { app: web } }
    spec:
      initContainers:
        - {{anchor}}
          name: migrate
          image: ${IMAGE}
          envFrom: [{ configMapRef: { name: web-env } }]
          command: ["python3", "/app/migrate.py"]
      containers:
        - {{merge}}
          name: web
          command: ["python3", "/app/app.py"]`,
        given: { version: '"1.10"', country: '"NO"', umask: '"0022"' },
        options: { sep: ['---', '...', '# ---'], anchor: ['&app', '*app'], merge: ['<<: *app', '"<<": *app', '*app'] } },
      { id: 'json', kind: 'Parsed JSON', name: 'web container', icon: 'package', lang: 'Parsed JSON', x: 2, y: 1, outside: true,
        yaml: '# The web container in the JSON kubectl\n# sends, read with jq. Fill in what\n# go-yaml v2 makes of the merge.\n.image:   {{pimage}}\n.command: {{pcmd}}',
        options: { pimage: [IMAGE_JSON, 'null'], pcmd: [CMD_APP, CMD_MIGRATE] } },
      { id: 'api', kind: 'API Server', name: 'Kubernetes 1.37', icon: 'server', lang: 'Description', x: 3, y: 1, fixed: true,
        yaml: '# kubectl asks for strict field validation\n# by default, so the API server refuses a\n# field the type does not define.',
        options: {} },
    ],
    links: [
      { id: 'l_parse', from: 'file', to: 'json', label: 'kubectl parses',
        ok: 'go-yaml v2 resolves the anchor and the merge, and the JSON shows the merged web container.',
        rules: [
          { uses: ['file.sep'], test: (get) => get('file.sep') !== '...',
            why: 'kubectl splits files only at --- lines, so it hands go-yaml the whole file as one piece. A line of ... only ends a document, and go-yaml decodes the first document, the ConfigMap, and drops the rest. kubectl prints configmap/web-env created, exits 0, and never sends the Deployment.' },
          { uses: ['file.anchor', 'file.sep'], test: is('file.anchor', '&app'),
            why: (get) => `kubectl reports error parsing web.yaml: error converting YAML to JSON: yaml: unknown anchor 'app' referenced. *app is an alias, and no &app comes before it.${HALF(get)}` },
          { uses: ['file.merge', 'file.sep'], test: (get) => get('file.merge') !== '*app',
            why: (get) => `kubectl reports error parsing web.yaml, ending in did not find expected '-' indicator. An alias stands for a whole node, so no keys can follow it in the same map. To copy the keys and add your own, merge them with <<: *app.${HALF(get)}` },
          { uses: ['json.pimage', 'file.merge'], test: (get) => get('json.pimage') === (get('file.merge') === '<<: *app' ? IMAGE_JSON : 'null'),
            why: (get) => (get('file.merge') === '<<: *app'
              ? `The merge key copies image from the migrate container, so .image is ${IMAGE_JSON}.`
              : 'go-yaml v2 merges only a plain <<. A quoted "<<" is an ordinary key: the copied keys sit inside a field named <<, and the container itself has no image. .image is null.') },
          { uses: ['json.pcmd'], test: is('json.pcmd', CMD_APP),
            why: `Keys you write in the map win over merged ones, so the web container keeps its own command: .command is ${CMD_APP}.` },
        ] },
      { id: 'l_apply', from: 'json', to: 'api', label: 'creates',
        ok: 'The API server creates the ConfigMap and the Deployment.',
        rules: [
          { uses: ['file.sep', 'file.anchor', 'file.merge'], test: parses4,
            why: 'The Deployment never reaches the API server: kubectl stopped reading the file before it sent it.' },
          { uses: ['file.sep'], test: is('file.sep', '---'),
            why: 'A comment is not a separator, so kubectl sees one document. go-yaml v2 keeps the last value of each repeated key (apiVersion, kind and metadata), which makes a Deployment that carries the ConfigMap\'s data. The API server refuses it: strict decoding error: unknown field "data". The ConfigMap is never created.' },
          { uses: ['file.merge'], test: is('file.merge', '<<: *app'),
            why: 'kubectl applies the ConfigMap, then the API server refuses the Deployment: strict decoding error: unknown field "spec.template.spec.containers[0].<<". To go-yaml v2 a quoted "<<" is an ordinary key, and the container type has no such field. yq 4.55.1 merges even a quoted "<<", so a check with yq would not show this.' },
        ] },
    ],
    route: ['l_parse', 'l_apply'],
    solution: { 'file.sep': '---', 'file.anchor': '&app', 'file.merge': '<<: *app', 'json.pimage': IMAGE_JSON, 'json.pcmd': CMD_APP },
  },
  {
    key: 'schema',
    title: 'Catch a Misplaced Field Before It Ships',
    goal: 'The web container runs with a 256Mi memory limit, and the CI check refuses the teammate\'s change that misplaces it.',
    story: 'A YAML parser checks only that a file is well formed. It cannot know that resources belongs to a container and not to a port: both are legal YAML. A schema check knows the Deployment type and refuses a field in the wrong place, so the slip fails in CI rather than in the cluster.',
    facts: [
      'In the choices, each \u00b7 stands for one space.',
      'The fields of the container (image, env, ports and resources) line up at one indentation, under - name: web.',
      'The CI job can reach the cluster\'s API server, and its account may create the Deployment: a server dry run needs the same rights as a real apply, but stores nothing. The cluster runs Kubernetes 1.37, and kubeconform 0.8.0 in the job uses the schemas for 1.37.',
      'After the check passes, the deploy job runs kubectl apply -f web.yaml. kubectl asks for strict field validation by default, so the API server refuses an unknown field. With --validate=false, the server drops it without a word.',
      'A container env value is a string.',
      'The teammate\'s change indents resources four spaces further, under the port.',
    ],
    success: 'The check passes, kubectl apply creates the Deployment, and the web container runs with limits.memory 256Mi. The same check fails the teammate\'s change.',
    learn: [{ label: 'YAML', href: '/docs/yaml/' }, { label: 'jq and yq', href: '/docs/jq_yq/' }, { label: 'Pipelines', href: '/docs/pipelines/' }],
    verb: 'Run the Pipeline',
    output: 'CI Log',
    zone: 'Cluster',
    parts: [
      { id: 'file', kind: 'File', name: 'web.yaml', lang: 'YAML', x: 1, y: 1, outside: true, yaml: DEPLOYMENT,
        options: { port: ['8080', '"8080"'], res: [RES_TEMPLATE, RES_OK, RES_BROKEN, RES_PORT] } },
      { id: 'json', kind: 'Parsed JSON', name: 'yq path', icon: 'package', lang: 'Parsed JSON', x: 1, y: 2, outside: true,
        yaml: '# The path where yq finds the limits:\n# yq -o json \'<path>\' web.yaml prints\n# {"limits": {"memory": "256Mi"}}\n{{path}}',
        options: { path: [PATH_OK, PATH_PORT, PATH_TEMPLATE] } },
      { id: 'ci', kind: 'Pipeline', name: 'check', lang: 'Shell', x: 2, y: 1, outside: true,
        yaml: '# CI job check, on every pull request.\n{{check}} web.yaml',
        options: { check: [YQ, CLIENT, SERVER, KC, KC_STRICT] } },
      { id: 'pr', kind: 'File', name: 'teammate change', lang: 'YAML', x: 2, y: 2, fixed: true, outside: true,
        yaml: `# web.yaml in a teammate's pull request.\n          ports:\n            - containerPort: 8080\n              ${RES}`,
        options: {} },
      { id: 'api', kind: 'API Server', name: 'Kubernetes 1.37', icon: 'server', lang: 'Description', x: 3, y: 1, fixed: true,
        yaml: '# The deploy job applies web.yaml here\n# after the check passes.',
        options: {} },
    ],
    links: [
      { id: 'l_file', from: 'file', to: 'ci', label: 'parses',
        ok: 'web.yaml is well formed YAML.',
        rules: [
          { uses: ['file.res'], test: (get) => get('file.res') !== RES_BROKEN,
            why: 'Every parser stops at the resources line. go-yaml, which kubectl, kubeconform and yq use, reports did not find expected \'-\' indicator: at twelve spaces the line falls inside the ports list, where each item must start with -.' },
        ] },
      { id: 'l_path', from: 'file', to: 'json', label: 'yq finds', kind: 'ref',
        ok: 'yq -o json prints the limits at that path.',
        rules: [
          { uses: ['json.path', 'file.res'], test: (get) => get('json.path') === PATH_OF[get('file.res')],
            why: (get) => {
              const res = get('file.res');
              if (res === RES_BROKEN) return 'yq stops at the parse error, so no path prints anything.';
              if (res === RES_PORT) return `Fourteen spaces line resources up with containerPort, inside the first port: the path is ${PATH_PORT}.`;
              if (res === RES_TEMPLATE) return `Four spaces line resources up with metadata and spec under template: the path is ${PATH_TEMPLATE}.`;
              return `Ten spaces line resources up with image and ports, so it belongs to the container: the path is ${PATH_OK}.`;
            } },
        ] },
      { id: 'l_apply', from: 'ci', to: 'api', label: 'check, then apply', needs: ['file'],
        ok: 'The check passes, and the API server accepts the Deployment.',
        rules: [
          { uses: ['file.res'], test: (get) => get('file.res') !== RES_BROKEN,
            why: 'web.yaml does not parse, so the check fails and nothing is applied.' },
          { uses: ['file.port', 'ci.check'], test: is('file.port', '"8080"'),
            why: (get) => {
              const check = get('ci.check');
              if (check === SERVER) return `kubectl apply --dry-run=server fails the job: ${ENV_REFUSED}. Quote it: "8080".`;
              if (check === KC || check === KC_STRICT) return `${check} fails the job: at '/spec/template/spec/containers/0/env/0/value': got number, want null or string. Quote it: "8080".`;
              return `The check passes, and the deploy job's kubectl apply fails: ${ENV_REFUSED}. An env value is a string; quote it: "8080".`;
            } },
          { uses: ['file.res', 'ci.check'], test: is('file.res', RES_OK),
            why: (get) => {
              const check = get('ci.check');
              const field = get('file.res') === RES_PORT ? 'spec.template.spec.containers[0].ports[0].resources' : 'spec.template.resources';
              const at = get('file.res') === RES_PORT ? '/spec/template/spec/containers/0/ports/0' : '/spec/template';
              const unknown = `strict decoding error: unknown field "${field}"`;
              if (check === SERVER) return `kubectl apply --dry-run=server fails the job: ${unknown}.`;
              if (check === KC_STRICT) return `kubeconform -strict fails the job: at '${at}': additional properties 'resources' not allowed.`;
              return `The check passes, because ${MISSES[check]}. The deploy job's kubectl apply then fails: ${unknown}.`;
            } },
        ] },
      { id: 'l_deny', from: 'pr', to: 'api', label: 'must be blocked', kind: 'deny', needs: ['ci'],
        ok: 'The check fails the teammate\'s change, so the misplaced field never reaches the cluster.',
        // A server dry run and kubeconform -strict both refuse the unknown
        // field, so either is a right answer.
        rules: [
          { uses: ['ci.check'], test: (get) => [SERVER, KC_STRICT].includes(get('ci.check')),
            why: (get) => {
              const check = get('ci.check');
              const said = {
                [CLIENT]: 'kubectl apply --dry-run=client prints deployment.apps/web created (dry run) for the teammate\'s file: a client dry run does not check fields against the schema.',
                [KC]: 'kubeconform exits 0 for the teammate\'s file: without -strict, the schemas allow fields they do not list.',
                [YQ]: 'yq -e . exits 0 for the teammate\'s file: the YAML parses, and yq knows nothing of what a Deployment may hold.',
              }[check];
              return `${said} The change passes CI and fails only later, when the deploy job's kubectl apply refuses the unknown field. Applied with --validate=false, it would lose resources without a word, and the container would run with no memory limit.`;
            } },
        ] },
    ],
    route: ['l_file', 'l_path', 'l_apply'],
    solution: { 'file.port': '"8080"', 'file.res': RES_OK, 'json.path': PATH_OK, 'ci.check': SERVER },
  },
];

// The pack the Builder pages read. Every file in this folder exports one.
export const PACK = {
  key: 'yaml',
  order: 16,
  title: 'YAML Builder',
  blurb: 'Write YAML that parses into the shape a program expects: nesting, types, block strings, anchors, schemas.',
  topics: ['yaml', 'jq_yq'],
  scenarios: SCENARIOS,
};
