// The eight Proxy Builder stages, easy to hard. Each one puts a reverse proxy
// in front of the same small shop app: nginx in front of one app, nginx
// spreading requests over two and surviving a crash, nginx serving HTTPS with
// the full certificate chain, nginx sending every browser to HTTPS, the same
// API in Caddy, Caddy serving HTTPS from its local CA, HAProxy with a health
// check that asks the right question, and HAProxy's log read to fix a timeout.
// The proxy is replaced twice (nginx, then Caddy, then HAProxy), so the stages
// are three short stories, not one board that grows: the pack leaves `grows`
// off.
//
// The shape is the same as the Cluster Builder (kubernetes.mjs): {{name}} marks
// a value the player fills in, `given` carries a finished value from an
// earlier stage, and each rule's `why` says what the real tool does. `command`
// is what you type, `stdout` what it prints when the stage is right, and a
// rule's `err` the lines those same commands print for that mistake (the lines
// that show it, not every line).
//
// Every command, stdout and err line was captured in a Docker Compose lab on
// one internal network (10.89.5.0/24, no way out to the internet): nginx 1.30.9
// (the nginx:stable image), Caddy 2.11.9, HAProxy 3.4.10 (haproxy:lts), curl
// 8.24.0 with OpenSSL 3.5.10 as the client, and a small Python stand-in app
// that answers with one line naming itself and what it received. Certificates
// came from a lab CA made with OpenSSL or from Caddy's local CA, never from a
// public CA. Every option and every pair of options was run; timestamps, PIDs,
// ports and which app answered are from one run. The nginx -t messages were
// checked again on nginx 1.31.11 (nginx:mainline) and the HAProxy messages on
// 3.5.1 (haproxy:latest). The HSTS lines were checked earlier in headless
// Chromium with the lab root trusted.

const HOST = 'shop.example.com';
const LAPTOP = '10.89.5.20';
const NGINX = '10.89.5.2';
const FORGED = '203.0.113.66';
const is = (ref, want) => (get) => get(ref) === want;
const not = (ref, bad) => (get) => get(ref) !== bad;

// "Once ... : " in front of a message whose premise an earlier broken
// connection makes hypothetical, so a message stays true when two values are wrong.
const once = (ok, what) => (text) => (ok ? text : `Once ${what}: ${text.charAt(0).toLowerCase()}${text.slice(1)}`);

const DOCS = {
  nginx: { label: 'nginx', href: '/docs/nginx/' },
  tls: { label: 'TLS and Certificates', href: '/docs/tls_certificates/' },
  caddy: { label: 'Caddy', href: '/docs/caddy/' },
  haproxy: { label: 'HAProxy', href: '/docs/haproxy/' },
};

// ---------- What the tools print ----------

const NGINX_T = 'docker compose exec proxy nginx -t';
const NGINX_RELOAD = 'docker compose exec proxy nginx -s reload';
const T_OK = ['nginx: the configuration file /etc/nginx/nginx.conf syntax is ok', 'nginx: configuration file /etc/nginx/nginx.conf test is successful'];
const T_FAILED = 'nginx: configuration file /etc/nginx/nginx.conf test failed';
// nginx -t prints an error twice: once to the error log, which the image sends
// to the terminal, and once as nginx: [emerg].
const emerg = (stamp, text) => [`${stamp} ${text}`, `nginx: [emerg] ${text.replace(/^\[emerg\] \d+#\d+: /, '')}`, T_FAILED];
// nginx's own error page, as curl prints it.
const nginxPage = (status) => ['<html>', `<head><title>${status}</title></head>`, '<body>', `<center><h1>${status}</h1></center>`,
  '<hr><center>nginx/1.30.9</center>', '</body>', '</html>'];
const ORDERS = (app, client = LAPTOP) => `${app}: GET /orders host=${HOST} client=${client}`;
const CURL_60 = ['curl: (60) SSL certificate problem: unable to get local issuer certificate', 'More details here: https://curl.se/docs/sslcerts.html',
  'curl failed to verify the legitimacy of the server and therefore could not',
  'establish a secure connection to it. To learn more about this situation and', 'how to fix it, please visit the webpage mentioned above.'];
const NO_443 = `curl: (7) Failed to connect to ${HOST}:443 after 0 ms: Could not connect to server`;
const NOT_FOUND_APP = 'it answers 404 Not Found, because it has no /api paths.';

// ---------- Stage 1: one app ----------

const SHOP_CONF = `# /etc/nginx/conf.d/shop.conf
server {
    listen 80;
    server_name {{name}};
    location /api/ {
        proxy_pass {{pass}};
        proxy_set_header Host {{host}};
        proxy_set_header X-Forwarded-For {{xff}};
    }
}`;
const SITE_GIVEN = { name: HOST, host: '$host', xff: '$remote_addr' };
const S1_CURL = `docker compose exec client curl -sS \\\n  -H 'X-Forwarded-For: ${FORGED}' \\\n  http://${HOST}/api/orders`;

// ---------- Stage 2: two apps ----------

const SHOP_CONF_POOL = `# /etc/nginx/conf.d/shop.conf
server {
    listen 80;
    server_name {{name}};
    location /api/ {
        proxy_pass {{pass}};
        proxy_next_upstream {{next}};
        proxy_set_header Host {{host}};
        proxy_set_header X-Forwarded-For {{xff}};
    }
}`;
const UPSTREAM = `# Also in shop.conf, beside the server block.
upstream shop_app {
    zone shop_app 64k;
    server app1:8080;
    server {{second}};
}`;
const LOOP = `for i in 1 2 3; do docker compose exec client \\\n  curl -sS http://${HOST}/api/orders; done`;
const usesPool = (get) => get('site.pass') === 'http://shop_app/';
const groupUsed = (get) => ['http://shop_app/', 'http://shop_app'].includes(get('site.pass'));
const retries = (get) => get('site.next') === 'error timeout';
const RETRIED = 'nginx retries the request on app1, so the client gets app1\'s answer';
const NOT_RETRIED = 'the request that tried it gets 502 Bad Gateway';
const SIX_APP1 = Array(6).fill(ORDERS('app1'));
const secondWhy = (get) => {
  const where = get('pool.second') === 'app2'
    ? 'A server line with no port means port 80, and app2 listens on 8080.'
    : 'In the nginx container, 127.0.0.1 is nginx itself, and nothing listens on 8080 there.';
  const after = retries(get) ? `${RETRIED}, and only the error log shows that app2 never serves.` : `${NOT_RETRIED}.`;
  return `${where} ${once(groupUsed(get), 'proxy_pass uses the group')(`Every try is refused: nginx logs connect() failed (111: Connection refused), takes the server out for about 10 seconds and tries it again later. Each time, ${after}`)}`;
};

// ---------- Stages 3 and 4: HTTPS in nginx ----------

const TLS_SERVER = `# shop.conf: the HTTPS server.
server {
    listen {{listen}};
    server_name ${HOST};
    ssl_certificate /etc/nginx/tls/{{cert}};
    ssl_certificate_key /etc/nginx/tls/shop.key;
    location /api/ {
        proxy_pass http://shop_app/;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $remote_addr;
    }
}`;
const TLS_HSTS = TLS_SERVER.replace('shop.key;\n', 'shop.key;\n    add_header Strict-Transport-Security\n        "{{hsts}}" always;\n');
const CERT_FILES = `# /etc/nginx/tls, made with the lab CA.
# shop.key          the server's private key
# shop.crt          shop.example.com only
# intermediate.crt  Lab Intermediate CA
# fullchain.pem     shop.crt, then
#                   intermediate.crt
# bundle.pem        intermediate.crt, then
#                   shop.crt`;
const REDIRECT = `# shop.conf: plain HTTP only redirects.
server {
    listen 80;
    server_name ${HOST};
    return 301 {{redirect}};
}`;
const POOL_TEXT = '# The group from stage 2:\n# app1:8080 and app2:8080, plain HTTP.';
const HEADERS = `docker compose exec client curl -sS -i -L \\\n  --cacert lab-root.crt http://${HOST}/api/orders \\\n  | grep -iE '^(HTTP|location|strict)'`;
const hstsOut = (value) => ['HTTP/1.1 301 Moved Permanently', `Location: https://${HOST}/api/orders`, 'HTTP/1.1 200 OK', `Strict-Transport-Security: ${value}`];

// ---------- Stages 5 and 6: Caddy ----------

const CADDY_HTTP = `# /etc/caddy/Caddyfile
http://${HOST} {
    {{handle}} /api/* {
        reverse_proxy {{upstream}}
    }
}`;
const CADDY_TLS = `# /etc/caddy/Caddyfile
${HOST} {
    tls {{tls}}
    handle_path /api/* {
        reverse_proxy app1:8080 app2:8080
    }
}`;
const CADDY_RELOAD = 'docker compose exec caddy caddy reload --config /etc/caddy/Caddyfile';
// What caddy reload prints for these cards. The cards indent with spaces, and
// caddy fmt writes tabs, so Caddy adds a harmless warning about the layout.
const caddyLoaded = (a, b, c) => [`{"level":"info","ts":${a},"msg":"using config from file","file":"/etc/caddy/Caddyfile"}`,
  `{"level":"info","ts":${b},"msg":"adapted config to JSON","adapter":"caddyfile"}`,
  `{"level":"warn","ts":${c},"msg":"Caddyfile input is not formatted; run 'caddy fmt --overwrite' to fix inconsistencies","adapter":"caddyfile","file":"/etc/caddy/Caddyfile","line":3}`];
const caddy502 = (date) => ['HTTP/1.1 502 Bad Gateway', 'Server: Caddy', `Date: Wed, 23 Dec 2026 ${date} GMT`, 'Content-Length: 0'];
const caddyTls = (get) => get('caddy.tls') === 'internal';

// ---------- Stages 7 and 8: HAProxy ----------

const HAPROXY_FRONT = `# haproxy.cfg
defaults
    mode http
    log stdout format raw local0
    option httplog
    option forwardfor
    timeout connect 3s
    timeout client 30s
    timeout server 30s

frontend shop
    bind :80
    default_backend {{backend}}`;
const HAPROXY_BACK = `# haproxy.cfg, below the frontend.
backend shop_app
    option {{chk}}
    http-check send meth GET uri {{uri}}
    http-check expect status 200
    http-request replace-path /api(/.*) \\1
    server app1 app1:8080 check
    server app2 app2:8080 check`;
const HAPROXY_BACK_TIMEOUT = HAPROXY_BACK.replace(' \\1\n', ' \\1\n    timeout {{which}} {{value}}\n');
const HA_CHECK = 'docker compose exec haproxy haproxy -c -f /usr/local/etc/haproxy/haproxy.cfg';
const HA_RELOAD = 'docker compose exec haproxy sh -c \'kill -USR2 1\'';
const HA_NOTICE = (pid) => [`[NOTICE]   (${pid}) : haproxy version is 3.4.10-e53619d`, `[NOTICE]   (${pid}) : path to executable is /usr/local/sbin/haproxy`];
const haLog = (port, time, rest) => `${LAPTOP}:${port} [23/Dec/2026:${time}] shop ${rest}`;
const HA_503 = ['<html><body><h1>503 Service Unavailable</h1>', 'No server is available to handle this request.', '</body></html>'];
const HA_504 = ['<html><body><h1>504 Gateway Time-out</h1>', 'The server didn\'t respond in time.', '</body></html>'];
const haStarts = (get) => get('front.backend') === 'shop_app';
const NOSRV = 'app2 fails too, so HAProxy has no server left: the log says backend \'shop_app\' has no server available!, and every request gets HAProxy\'s own 503 Service Unavailable. The request lines show shop_app/<NOSRV> and the state SC--, the same state HAProxy logs when a server refuses the connection.';
const STATUS_FACT = 'The status code says which side failed, on any proxy. 504 Gateway Timeout: the proxy waited for the server\'s answer until its own timeout ran out. 502 Bad Gateway: the answer was broken or the connection dropped; nginx and Caddy also send 502 when the connection is refused. 503 Service Unavailable from the proxy: it found no server to try; HAProxy also sends 503 when it cannot connect.';
const LOG_FACT = 'Each request line in the HAProxy log reads: client address and port, time, frontend, backend/server, five timers in milliseconds (TR/Tw/Tc/Tr/Ta), status, bytes, two dashes for cookies, and a four-letter termination state. Tr is how long the server took to send its response headers; -1 means it never did. Ta is the whole request.';
const STATE_FACT = 'A server name in the log means the request reached that server. <NOSRV> means HAProxy found no server that is up. The state ---- means the request ended normally; sH means the server timeout expired while HAProxy waited for the response headers.';

export const SCENARIOS = [
  {
    key: 'one_app',
    title: 'Put One App Behind a Reverse Proxy',
    goal: `curl http://${HOST}/api/orders reaches the app through nginx, and the app logs the client's real address.`,
    story: 'A reverse proxy is a server that takes each request from a client and opens its own request to the app behind it. nginx picks a server block, one site\'s settings, by the name the client asked for, and proxy_pass says where the request goes and with which path. The app sees nginx as its client, so nginx passes on the name and the client\'s address in headers.',
    facts: [`Docker Compose runs the lab on your laptop from one file. nginx 1.30, the current stable line, runs in the service proxy at ${NGINX} on port 80; the app runs in app; curl runs in client at ${LAPTOP}. They share one private network, and on it ${HOST} resolves to the proxy. docker compose exec runs a command inside a service's container.`,
      'nginx -t reads every config file and prints the first error with its file and line. nginx -s reload makes the running nginx read its files again, and keeps the old settings when they fail.',
      'The nginx image ships /etc/nginx/conf.d/default.conf: a server on port 80 named localhost that serves files from /usr/share/nginx/html. nginx loads it before shop.conf, so it is the default server, and it answers any request whose Host matches no server_name.',
      'The app listens on port 8080. Its paths are /orders and /health, with no /api in front.',
      `The app answers 400 Bad Request unless the Host header is ${HOST}. It answers with one line: its own name, the path, the Host header, and the client it logs, which is the first address in X-Forwarded-For.`,
      'In proxy_pass, an address followed by a path, even a lone /, replaces the matched location prefix with that path. An address with nothing after it passes the path on unchanged.',
      'Inside a container, 127.0.0.1 is that container itself.',
      'In nginx, $host is the name the client asked for, $proxy_host the host and port written in proxy_pass, $remote_addr the address that connected to nginx, $server_addr nginx\'s own address, and $proxy_add_x_forwarded_for the X-Forwarded-For the client sent with $remote_addr added at the end.',
      `nginx is the first proxy: clients connect to it directly, and any client can send its own X-Forwarded-For header, as the test does with ${FORGED}.`],
    success: `The app answered 200 OK. It received Host: ${HOST} and the path /orders, and it logs the client as ${LAPTOP}, not the forged ${FORGED}.`,
    learn: [DOCS.nginx],
    verb: 'Run curl', output: 'Laptop Terminal', zone: 'Docker Network',
    parts: [
      { id: 'laptop', kind: 'Laptop', name: LAPTOP, lang: 'Shell', x: 1, y: 1, fixed: true, outside: true,
        yaml: `# The forged header tests that a client\n# cannot choose the address the app logs.\ncurl -sS -H 'X-Forwarded-For: ${FORGED}' \\\n  http://${HOST}/api/orders`, options: {} },
      { id: 'site', kind: 'Server Block', name: 'shop.conf', icon: 'file', lang: 'nginx', x: 3, y: 1, yaml: SHOP_CONF,
        options: { name: [HOST, 'www.example.com', 'app'], pass: ['http://app:8080/', 'http://app:8080', 'http://127.0.0.1:8080/'],
          host: ['$host', '$proxy_host', 'localhost'], xff: ['$remote_addr', '$proxy_add_x_forwarded_for', '$server_addr'] } },
      { id: 'app', kind: 'Container', name: 'app', x: 5, y: 1, fixed: true,
        yaml: '# Listens on port 8080.\n# Paths: /orders and /health.', options: {} },
    ],
    links: [
      { id: 'l_in', from: 'laptop', to: 'site', label: `Host: ${HOST}`,
        ok: `The Host header ${HOST} matches server_name, so the shop server block takes the request.`,
        rules: [
          { uses: ['site.name'], test: is('site.name', HOST),
            why: (get) => `${get('site.name') === 'app' ? 'app is the container\'s name, not the name clients ask for. ' : 'www.example.com is a different name. '}No server_name matches ${HOST}, so the default server for port 80 answers: the image's default.conf. It looks for the file /usr/share/nginx/html/api/orders and answers 404 Not Found. The error log says open() "/usr/share/nginx/html/api/orders" failed (2: No such file or directory), server: localhost.`,
            err: nginxPage('404 Not Found') },
        ] },
      { id: 'l_up', from: 'site', to: 'app', label: 'proxy_pass',
        ok: `nginx connects to app:8080, replaces /api/ with /, and sends GET /orders with Host: ${HOST}.`,
        rules: [
          // In this order each rule's err is what curl prints whatever the other
          // values are: a refused connection never reaches the app, and the app
          // checks the Host header before it looks at the path.
          { uses: ['site.pass'], test: not('site.pass', 'http://127.0.0.1:8080/'),
            why: (get) => once(get('site.name') === HOST, 'the shop server block takes the request')('nginx answers 502 Bad Gateway. Inside the nginx container, 127.0.0.1 is nginx itself, and nothing listens on port 8080 there. The error log says connect() failed (111: Connection refused) while connecting to upstream.'),
            err: nginxPage('502 Bad Gateway') },
          { uses: ['site.host'], test: not('site.host', '$proxy_host'),
            why: (get) => once(get('site.name') === HOST, 'the shop server block takes the request')('nginx sends Host: app:8080, the address from proxy_pass, and the app answers 400 Bad Request. nginx sends the same when you set no Host header at all. $host passes on the name the client asked for.'),
            err: 'app: 400 Bad Request: unknown host app:8080' },
          { uses: ['site.host'], test: not('site.host', 'localhost'),
            why: (get) => once(get('site.name') === HOST, 'the shop server block takes the request')(`nginx sends Host: localhost, and the app answers 400 Bad Request: it serves only ${HOST}. $host passes on the name the client asked for.`),
            err: 'app: 400 Bad Request: unknown host localhost' },
          { uses: ['site.pass'], test: is('site.pass', 'http://app:8080/'),
            why: (get) => once(get('site.name') === HOST, 'the shop server block takes the request')(`With nothing after the address, proxy_pass passes the path on unchanged. The app gets /api/orders, a path it does not have, and ${NOT_FOUND_APP.replace('it answers ', 'answers ')} The trailing slash replaces /api/ with /.`),
            err: 'app: 404 Not Found: /api/orders' },
        ] },
      { id: 'l_log', from: 'app', to: 'laptop', label: 'logs the client', kind: 'ref',
        ok: `nginx sets X-Forwarded-For to ${LAPTOP}, the address that connected to it, and drops the forged value. The app logs ${LAPTOP}. This protects the app only while nginx is the first proxy and the app takes no traffic except from nginx. Behind a load balancer, $remote_addr is the balancer's address; there you add set_real_ip_from with only the balancer's address, and nginx then takes the client from the header.`,
        rules: [
          { uses: ['site.xff'], test: not('site.xff', '$proxy_add_x_forwarded_for'),
            why: (get) => once(get('site.name') === HOST && get('site.pass') === 'http://app:8080/', 'the request reaches the app')(`nginx keeps the X-Forwarded-For the client sent and appends the address it saw, so the app reads ${FORGED}, ${LAPTOP} and logs the forged ${FORGED} as the client. nginx is the first proxy, so the address that connected to it, $remote_addr, is the only one to trust.`),
            err: ORDERS('app', FORGED) },
          { uses: ['site.xff'], test: is('site.xff', '$remote_addr'),
            why: (get) => once(get('site.name') === HOST && get('site.pass') === 'http://app:8080/', 'the request reaches the app')(`$server_addr is nginx's own address, so the app logs every request as coming from ${NGINX}, nginx itself.`),
            err: ORDERS('app', NGINX) },
        ] },
    ],
    route: ['l_in', 'l_up', 'l_log'],
    solution: { 'site.name': HOST, 'site.pass': 'http://app:8080/', 'site.host': '$host', 'site.xff': '$remote_addr' },
    command: `${NGINX_T}\n${NGINX_RELOAD}\n${S1_CURL}`,
    stdout: [...T_OK, '2026/12/23 10:03:01 [notice] 5243#5243: signal process started', ORDERS('app')],
  },
  {
    key: 'two_backends',
    title: 'Balance Two Backends and Survive a Crash',
    goal: 'app1 and app2 share the requests, and when the app on app2 crashes, every request still gets 200 OK.',
    story: 'One app is one failure away from an outage, so the shop now runs two copies, called backends. An upstream block groups them, and nginx sends each request to the next server in turn. When a server fails, nginx can try the request on the other one and take the failed server out for a while.',
    facts: ['The server block is the one you built in stage 1.',
      'app1 and app2 run the same app as before, each in its own service on the same network, both on port 8080.',
      'An upstream block names a group of servers. proxy_pass reaches the group by its name, with no port, and the trailing slash works as before. Each server line carries its own port; a line with no port means port 80.',
      'nginx takes the servers of a group in turn. zone keeps the group\'s state, whose turn it is and which servers failed, in memory that every nginx worker process shares (nginx runs several workers to spread the load).',
      'After one failed attempt (max_fails=1, the default), nginx takes a server out for fail_timeout, 10 seconds by default, then tries it again with a real request. The new try comes a little later: nginx waits for more than 10 whole seconds, then the server waits for its turn. In the lab, at one request a second, nginx tried the crashed app2 again every 13 seconds.',
      'proxy_next_upstream lists the failures after which nginx passes the request to the next server. The default is error timeout, and a list you write replaces the default.',
      'A refused connection is safe to retry: the request never reached the server. nginx never resends a POST that a server has already received; the client gets 502 instead. Adding non_idempotent to the list changes that, and an order can be placed twice.',
      'The test sends three requests, crashes the app on app2 with pkill python3, and sends three more. The container stays up, so connections to app2:8080 are refused at once.',
      'Inside a container, 127.0.0.1 is that container itself.'],
    success: 'Six times 200 OK. app1 and app2 take turns until app2 crashes. The request that meets the crash is retried on app1, and the error log shows connect() failed (111: Connection refused) and upstream server temporarily disabled. The client never sees an error.',
    learn: [DOCS.nginx],
    verb: 'Run the Test', output: 'Laptop Terminal', zone: 'Docker Network',
    parts: [
      { id: 'laptop', kind: 'Laptop', name: LAPTOP, lang: 'Shell', x: 1, y: 2, fixed: true, outside: true,
        yaml: `# Three requests, a crash, three more.\nfor i in 1 2 3; do\n  curl -sS http://${HOST}/api/orders\ndone\n# docker compose exec app2 pkill python3\nfor i in 1 2 3; do\n  curl -sS http://${HOST}/api/orders\ndone`, options: {} },
      { id: 'site', kind: 'Server Block', name: 'shop.conf', icon: 'file', lang: 'nginx', x: 2, y: 2, fixed: true, yaml: SHOP_CONF_POOL,
        given: SITE_GIVEN,
        options: { pass: ['http://shop_app/', 'http://shop_app:8080/', 'http://shop_app', 'http://app1:8080/'], next: ['error timeout', 'off', 'http_503'] } },
      { id: 'pool', kind: 'Upstream', name: 'shop_app', icon: 'load balancer', lang: 'nginx', x: 3, y: 2, yaml: UPSTREAM,
        options: { second: ['app2:8080', 'app2', '127.0.0.1:8080'] } },
      { id: 'app1', kind: 'Container', name: 'app1', x: 5, y: 1, fixed: true,
        yaml: '# The app, on port 8080.', options: {} },
      { id: 'app2', kind: 'Container', name: 'app2', x: 5, y: 3, fixed: true,
        yaml: '# The app, on port 8080. Its process\n# crashes halfway through the test.', options: {} },
    ],
    links: [
      { id: 'l_in', from: 'laptop', to: 'site', label: `Host: ${HOST}`,
        ok: 'The shop server block takes each request, as before.', rules: [] },
      { id: 'l_pool', from: 'site', to: 'pool', label: 'proxy_pass',
        ok: 'proxy_pass sends each request to the group shop_app and replaces /api/ with /.',
        rules: [
          { uses: ['site.pass'], test: not('site.pass', 'http://shop_app:8080/'),
            why: 'nginx -t fails: upstream "shop_app" may not have port 8080, and the reload keeps the old settings. A group is named without a port; the ports belong on its server lines.',
            err: emerg('2026/12/23 10:08:04', '[emerg] 10964#10964: upstream "shop_app" may not have port 8080 in /etc/nginx/conf.d/shop.conf:6') },
          { uses: ['site.pass'], test: not('site.pass', 'http://shop_app'),
            why: `With nothing after the group name, proxy_pass passes the path on unchanged. Each app it reaches gets /api/orders, and ${NOT_FOUND_APP} The trailing slash replaces /api/ with /.`,
            err: 'app1: 404 Not Found: /api/orders' },
          { uses: ['site.pass'], test: usesPool,
            why: 'proxy_pass names app1 itself, so nginx never uses the group. app1 takes every request, app2 never gets one, and when app1 fails, nothing takes over.',
            err: SIX_APP1 },
        ] },
      { id: 'l_app1', from: 'pool', to: 'app1', label: 'takes a turn',
        ok: 'app1 answers its share of the requests.', rules: [] },
      { id: 'l_app2', from: 'pool', to: 'app2', label: 'takes a turn',
        ok: 'app2 answers its share of the requests until it crashes.',
        rules: [
          // Split by whether nginx retries, because curl prints something different.
          { uses: ['pool.second', 'site.next'], test: (get) => get('pool.second') === 'app2:8080' || !retries(get), why: secondWhy, err: SIX_APP1 },
          { uses: ['pool.second', 'site.next'], test: is('pool.second', 'app2:8080'), why: secondWhy,
            err: [ORDERS('app1'), ...nginxPage('502 Bad Gateway')] },
        ] },
      { id: 'l_retry', from: 'app2', to: 'app1', label: 'retry on app1', kind: 'ref',
        ok: 'The request that meets the crashed app2 goes on to app1, and app2 is out for 10 seconds.',
        rules: [
          { uses: ['site.next'], test: retries,
            why: (get) => `${get('site.next') === 'http_503' ? 'The list http_503 replaces the default, error timeout, so a refused connection is no longer a reason to try the next server. ' : 'proxy_next_upstream off never passes a request to the next server. '}${once(groupUsed(get) && get('pool.second') === 'app2:8080', 'the group holds app2:8080')('The request that meets the crashed app2 gets 502 Bad Gateway, and the error log says connect() failed (111: Connection refused) while connecting to upstream. nginx still takes app2 out for about 10 seconds, then tries it again with a real request, and that client gets a 502 too.')}`,
            err: [ORDERS('app1'), ORDERS('app2'), ORDERS('app1'), ...nginxPage('502 Bad Gateway')] },
        ] },
    ],
    route: ['l_in', 'l_pool', 'l_app1', 'l_app2', 'l_retry'],
    solution: { 'site.pass': 'http://shop_app/', 'site.next': 'error timeout', 'pool.second': 'app2:8080' },
    command: `${NGINX_T}\n${NGINX_RELOAD}\n${LOOP}\ndocker compose exec app2 pkill python3\n${LOOP}`,
    stdout: [...T_OK, '2026/12/23 10:06:01 [notice] 10397#10397: signal process started', ORDERS('app1'), ORDERS('app2'), ORDERS('app1'),
      ORDERS('app1'), ORDERS('app1'), ORDERS('app1')],
  },
  {
    key: 'https',
    title: 'Serve the Site Over HTTPS With the Full Chain',
    goal: `https://${HOST}/api/orders answers through nginx, and curl trusts the certificate with only the lab root.`,
    story: 'HTTPS is HTTP inside TLS, an encrypted connection that starts with a handshake in which the server shows its certificate. nginx now holds the certificate and its private key and ends TLS, so the apps behind it stay on plain HTTP. A client trusts the certificate only when it can follow a chain of signatures from it up to a root certificate it already trusts, so the server sends the certificates in between too.',
    facts: ['The lab CA, a certificate authority that signs certificates, has a root, Lab Root CA, and an intermediate, Lab Intermediate CA, which signed shop.crt. The client trusts only the root, as lab-root.crt.',
      'nginx sends the file named in ssl_certificate as the server\'s chain. The server\'s own certificate comes first, then the intermediates. nginx checks the key in ssl_certificate_key against the first certificate in the file.',
      'In listen, ssl makes the port speak TLS. It applies to the whole port, for every server block that listens on it, the image\'s default server on port 80 included.',
      'HTTPS uses port 443. The port 80 server from stage 2 still serves plain HTTP beside the new server.',
      'curl --cacert names the root certificates curl trusts for this request.'],
    success: 'nginx presents shop.crt and the intermediate, curl verifies them up to the lab root, and app1 answers over HTTPS.',
    learn: [DOCS.nginx, DOCS.tls],
    verb: 'Run curl', output: 'Laptop Terminal', zone: 'Docker Network',
    parts: [
      { id: 'laptop', kind: 'Laptop', name: LAPTOP, lang: 'Shell', x: 1, y: 1, fixed: true, outside: true,
        yaml: `curl -sS --cacert lab-root.crt \\\n  https://${HOST}/api/orders`, options: {} },
      { id: 'tls', kind: 'Server Block', name: 'port 443', icon: 'lock', lang: 'nginx', x: 3, y: 1, yaml: TLS_SERVER,
        options: { listen: ['443 ssl', '443', '80 ssl'], cert: ['fullchain.pem', 'shop.crt', 'bundle.pem'] } },
      { id: 'certs', kind: 'Certificate', name: 'tls folder', lang: 'Files', x: 3, y: 2, fixed: true, yaml: CERT_FILES, options: {} },
      { id: 'pool', kind: 'Upstream', name: 'shop_app', icon: 'load balancer', lang: 'nginx', x: 5, y: 1, fixed: true, yaml: POOL_TEXT, options: {} },
    ],
    links: [
      { id: 'l_tls', from: 'laptop', to: 'tls', label: 'TLS handshake', needs: ['certs'],
        ok: 'nginx presents shop.crt and the intermediate, and curl verifies them up to the lab root.',
        rules: [
          // nginx -t checks the key before the ports, so this mistake shows first.
          { uses: ['tls.cert'], test: not('tls.cert', 'bundle.pem'),
            why: 'nginx -t fails: SSL_CTX_use_PrivateKey("/etc/nginx/tls/shop.key") failed (SSL: error:05800074:x509 certificate routines::key values mismatch). nginx takes the first certificate in the file as the server\'s own, here the intermediate, and shop.key does not belong to it. The reload keeps the old settings, nothing listens on 443, and curl cannot connect.',
            err: [...emerg('2026/12/23 10:14:54', '[emerg] 12671#12671: SSL_CTX_use_PrivateKey("/etc/nginx/tls/shop.key") failed (SSL: error:05800074:x509 certificate routines::key values mismatch)'), NO_443] },
          { uses: ['tls.listen'], test: not('tls.listen', '443'),
            why: 'listen 443 without ssl serves plain HTTP on port 443. curl starts a TLS handshake, nginx answers in plain HTTP, and curl fails with error 35, wrong version number.',
            err: 'curl: (35) TLS connect error: error:0A00010B:SSL routines::wrong version number' },
          { uses: ['tls.listen'], test: is('tls.listen', '443 ssl'),
            why: 'nginx -t fails: no "ssl_certificate" is defined for the "listen ... ssl" directive in /etc/nginx/conf.d/default.conf. ssl belongs to the port, so it makes port 80 a TLS port for every server on it, and the image\'s default server has no certificate. The reload keeps the old settings, and nothing listens on 443.',
            err: [...emerg('2026/12/23 10:15:01', '[emerg] 12892#12892: no "ssl_certificate" is defined for the "listen ... ssl" directive in /etc/nginx/conf.d/default.conf:1'), NO_443] },
          { uses: ['tls.cert'], test: is('tls.cert', 'fullchain.pem'),
            why: 'nginx sends only the server certificate. The client trusts the lab root, but without the intermediate nothing links shop.crt to it, so curl fails with error 60: unable to get local issuer certificate.',
            err: CURL_60 },
        ] },
      { id: 'l_pool', from: 'tls', to: 'pool', label: 'proxy_pass',
        ok: 'nginx passes the decrypted request to the group over plain HTTP, as before.', rules: [] },
    ],
    route: ['l_tls', 'l_pool'],
    solution: { 'tls.listen': '443 ssl', 'tls.cert': 'fullchain.pem' },
    command: `${NGINX_T}\n${NGINX_RELOAD}\ndocker compose exec client curl -sS --cacert lab-root.crt \\\n  https://${HOST}/api/orders`,
    stdout: [...T_OK, '2026/12/23 10:14:50 [notice] 12549#12549: signal process started', ORDERS('app1')],
  },
  {
    key: 'hsts',
    title: 'Send Every Browser to HTTPS and Keep It There',
    goal: `http://${HOST}/api/orders redirects to the same page over HTTPS, and browsers learn to use HTTPS for a few minutes.`,
    story: 'HTTPS works, but old links and typed names still start on plain HTTP. The port 80 server now only answers with a redirect to the same address over HTTPS, keeping the path. HSTS, the Strict-Transport-Security header, then tells browsers to skip plain HTTP for the site next time, for as long as you say.',
    facts: ['The HTTPS server is the one you built in stage 3.',
      '$host is the name the client asked for. $request_uri is the path with its query string.',
      'Strict-Transport-Security tells a browser to use only HTTPS for the site for max-age seconds, and max-age=0 deletes the rule. includeSubDomains extends it to every name under the site. preload asks to join the list of HSTS sites built into browsers; a site joins only when its domain is submitted on the list\'s form, which the Chromium project runs.',
      'Today is the first day the site serves HTTPS. The usual advice is to start with max-age=300 and raise it to a week, then a month, while you watch for broken pages.',
      `status.${HOST} is a separate status page that serves only plain HTTP.`,
      'curl -L follows redirects, and -i prints the response headers. grep keeps the status lines, Location and Strict-Transport-Security.'],
    success: `301 Moved Permanently to https://${HOST}/api/orders, then 200 OK from app1 or app2 with Strict-Transport-Security: max-age=300. A mistake in HTTPS would expire from browsers in five minutes.`,
    learn: [DOCS.nginx, DOCS.tls],
    verb: 'Run curl', output: 'Laptop Terminal', zone: 'Docker Network',
    parts: [
      { id: 'laptop', kind: 'Laptop', name: LAPTOP, lang: 'Shell', x: 1, y: 1, fixed: true, outside: true,
        yaml: `# -L follows redirects.\ncurl -sS -i -L --cacert lab-root.crt \\\n  http://${HOST}/api/orders`, options: {} },
      { id: 'redir', kind: 'Server Block', name: 'port 80', icon: 'file', lang: 'nginx', x: 2, y: 1, yaml: REDIRECT,
        options: { redirect: ['https://$host$request_uri', 'https://$host', 'http://$host$request_uri'] } },
      { id: 'tls', kind: 'Server Block', name: 'port 443', icon: 'lock', lang: 'nginx', x: 3, y: 2, fixed: true, yaml: TLS_HSTS,
        given: { listen: '443 ssl', cert: 'fullchain.pem' },
        options: { hsts: ['max-age=300', 'max-age=63072000; includeSubDomains; preload', 'max-age=0'] } },
      { id: 'pool', kind: 'Upstream', name: 'shop_app', icon: 'load balancer', lang: 'nginx', x: 5, y: 2, fixed: true, yaml: POOL_TEXT, options: {} },
    ],
    links: [
      { id: 'l_redirect', from: 'laptop', to: 'redir', label: 'http://',
        ok: `nginx answers plain HTTP with 301 Moved Permanently and Location: https://${HOST}/api/orders.`,
        rules: [
          { uses: ['redir.redirect'], test: not('redir.redirect', 'https://$host'),
            why: `The redirect drops the path: nginx sends Location: https://${HOST}, so every old link lands on / instead of the page it named. The HTTPS server has no location for /, so nginx answers 404 Not Found. $request_uri carries the path and the query string.`,
            err: ['HTTP/1.1 301 Moved Permanently', `Location: https://${HOST}`, 'HTTP/1.1 404 Not Found'] },
          { uses: ['redir.redirect'], test: is('redir.redirect', 'https://$host$request_uri'),
            why: 'The redirect points back at http://, the same server, which answers with the same 301 again. curl -L gives up after 50 redirects with error 47, and a browser reports too many redirects.',
            err: ['curl: (47) Maximum (50) redirects followed', 'HTTP/1.1 301 Moved Permanently', `Location: http://${HOST}/api/orders`] },
        ] },
      { id: 'l_tls', from: 'redir', to: 'tls', label: 'https://',
        ok: 'The redirected request reaches the HTTPS server from stage 3.', rules: [] },
      { id: 'l_pool', from: 'tls', to: 'pool', label: 'proxy_pass',
        ok: 'nginx passes the decrypted request to the group over plain HTTP, as before.', rules: [] },
      { id: 'l_hsts', from: 'tls', to: 'laptop', label: 'HSTS header', kind: 'ref',
        ok: 'Browsers that see max-age=300 use only HTTPS for five minutes. A mistake expires in minutes, and you raise the value once HTTPS has worked for a while.',
        rules: [
          { uses: ['tls.hsts'], test: not('tls.hsts', 'max-age=0'),
            why: 'max-age=0 tells browsers to delete their HSTS rule for the site. Nothing then stops a browser from sending a request over plain HTTP, and anyone on the network path can answer that request before the redirect arrives.',
            err: hstsOut('max-age=0') },
          { uses: ['tls.hsts'], test: is('tls.hsts', 'max-age=300'),
            why: `On the first day of HTTPS, this tells every browser that sees it to refuse plain HTTP to the site for two years. If HTTPS breaks, those browsers cannot fall back to HTTP until the time runs out. includeSubDomains also covers status.${HOST}, which serves only HTTP: browsers turn http:// into https:// for it, get a certificate for another name, and show an error page with no way past it. preload asks to put the rule inside browsers, and the preload list's own site warns that removal takes months to reach users.`,
            err: hstsOut('max-age=63072000; includeSubDomains; preload') },
        ] },
    ],
    route: ['l_redirect', 'l_tls', 'l_pool', 'l_hsts'],
    solution: { 'redir.redirect': 'https://$host$request_uri', 'tls.hsts': 'max-age=300' },
    command: `${NGINX_T}\n${NGINX_RELOAD}\n${HEADERS}`,
    stdout: [...T_OK, '2026/12/23 10:15:07 [notice] 13041#13041: signal process started', ...hstsOut('max-age=300')],
  },
  {
    key: 'caddy',
    title: 'Proxy the API With Caddy',
    goal: `curl http://${HOST}/api/orders reaches app1 or app2 through Caddy instead of nginx.`,
    story: 'Caddy is a web server and reverse proxy that does in a few lines what took nginx two blocks. Its config file, the Caddyfile, starts each site with its address. In it, a handle block takes the requests whose path matches, and reverse_proxy sends them on to the backends. This stage keeps the site on plain HTTP; the next one turns on HTTPS.',
    facts: [`Caddy 2.11 runs in the service caddy at ${NGINX}, where nginx ran; nginx is stopped. app1 and app2 run on port 8080 as before.`,
      'A site address that starts with http:// serves plain HTTP only. Caddy then turns on no automatic HTTPS for it.',
      'handle_path /api/* strips /api from the path before the directives inside it run. handle and route keep the path as it is.',
      'reverse_proxy takes the backends themselves, as host:port, separated by spaces, and picks one at random for each request. Caddy has no upstream blocks.',
      'Inside a container, localhost is that container itself.',
      'Caddy passes the Host header on and sets X-Forwarded-For to the address that connected, so the app needs no extra lines.',
      'caddy reload loads the Caddyfile into the running Caddy and prints an error instead when the file is wrong. It also warns when the file is not laid out the way caddy fmt writes it, with tabs; the warning changes nothing.'],
    success: `Caddy strips /api, picks app1 or app2, and sends GET /orders with Host: ${HOST}. The Via header shows the answer came through Caddy.`,
    learn: [DOCS.caddy],
    verb: 'Run curl', output: 'Laptop Terminal', zone: 'Docker Network',
    parts: [
      { id: 'laptop', kind: 'Laptop', name: LAPTOP, lang: 'Shell', x: 1, y: 1, fixed: true, outside: true,
        yaml: `curl -sS -i http://${HOST}/api/orders`, options: {} },
      { id: 'caddy', kind: 'Caddyfile', name: 'shop site', icon: 'file', lang: 'Caddyfile', x: 3, y: 1, yaml: CADDY_HTTP,
        options: { handle: ['handle_path', 'handle', 'route'], upstream: ['app1:8080 app2:8080', 'shop_app', 'localhost:8080'] } },
      { id: 'app1', kind: 'Container', name: 'app1', x: 5, y: 1, fixed: true, yaml: '# The app, on port 8080.', options: {} },
      { id: 'app2', kind: 'Container', name: 'app2', x: 5, y: 2, fixed: true, yaml: '# The app, on port 8080.', options: {} },
    ],
    links: [
      { id: 'l_in', from: 'laptop', to: 'caddy', label: 'http://',
        ok: `The site address http://${HOST} takes the request on port 80.`, rules: [] },
      { id: 'l_app1', from: 'caddy', to: 'app1', label: 'reverse_proxy',
        ok: `Caddy strips /api, picks app1 or app2 at random, its default, and sends GET /orders with Host: ${HOST}.`,
        rules: [
          { uses: ['caddy.upstream'], test: not('caddy.upstream', 'shop_app'),
            why: 'shop_app was the name of the nginx upstream group. Caddy takes it as a host name, the lookup fails, and Caddy answers 502 Bad Gateway with an empty body. Its log says dial tcp: lookup shop_app. List the backends themselves.',
            err: caddy502('10:17:18') },
          { uses: ['caddy.upstream'], test: is('caddy.upstream', 'app1:8080 app2:8080'),
            why: 'In the Caddy container, localhost is Caddy itself, and nothing listens on 8080 there. Caddy answers 502 Bad Gateway with an empty body, and its log says dial tcp [::1]:8080: connect: connection refused.',
            err: caddy502('10:17:22') },
          { uses: ['caddy.handle'], test: is('caddy.handle', 'handle_path'),
            why: (get) => `${get('caddy.handle')} keeps the path, so the app gets /api/orders, and ${NOT_FOUND_APP} handle_path strips /api first, the way the trailing slash did in nginx.`,
            err: ['HTTP/1.1 404 Not Found', 'Content-Length: 33', 'Content-Type: text/plain', 'Date: Wed, 23 Dec 2026 10:17:26 GMT', 'Server: shop-app', 'Via: 1.1 Caddy',
              'app1: 404 Not Found: /api/orders'] },
        ] },
      { id: 'l_app2', from: 'caddy', to: 'app2', label: 'reverse_proxy',
        ok: 'app2 answers the requests Caddy sends it, the same way.', rules: [] },
    ],
    route: ['l_in', 'l_app1'],
    solution: { 'caddy.handle': 'handle_path', 'caddy.upstream': 'app1:8080 app2:8080' },
    command: `${CADDY_RELOAD}\ndocker compose exec client curl -sS -i http://${HOST}/api/orders`,
    stdout: [...caddyLoaded('1798022062.3994613', '1798022062.399779', '1798022062.399786'), 'HTTP/1.1 200 OK', 'Content-Length: 58', 'Content-Type: text/plain',
      'Date: Wed, 23 Dec 2026 10:34:24 GMT', 'Server: shop-app', 'Via: 1.1 Caddy', '', ORDERS('app2')],
  },
  {
    key: 'caddy_tls',
    title: 'Let Caddy Serve HTTPS From Its Local CA',
    goal: `curl -L http://${HOST}/api/orders ends at the same page over HTTPS through Caddy, with a certificate from Caddy's own local CA.`,
    story: 'A site address with a host name and no http:// turns on automatic HTTPS: Caddy gets a certificate, renews it and redirects HTTP to HTTPS by itself. Normally it asks a public CA such as Let\'s Encrypt over the internet. A lab has no way out, so you make Caddy sign the certificate with its local CA, one it creates for itself, and you trust that CA\'s root on the client.',
    facts: ['Caddy 2.11 runs as in stage 5. The lab network has no way out to the internet.',
      'tls internal makes Caddy sign the site\'s certificate with its own local CA. tls followed by an email address only sets the account Caddy uses with a public CA such as Let\'s Encrypt.',
      'The local CA keeps its root in Caddy\'s data directory, /data in the image. You copied it to the client as caddy-root.crt. lab-root.crt is the root of the CA that signed the nginx certificates.',
      'curl --cacert names the only roots curl trusts for the request; the system bundle in /etc/ssl/certs holds the public CAs.',
      'handle_path and reverse_proxy are the ones from stage 5.'],
    success: `curl follows Caddy's 308 Permanent Redirect to HTTPS, trusts the certificate from Caddy's local CA, and gets 200 OK from app1 or app2. For a public name, delete the tls internal line, point the name's DNS record at the server and open ports 80 and 443: Caddy then gets a certificate from Let's Encrypt by itself.`,
    learn: [DOCS.caddy, DOCS.tls],
    verb: 'Run curl', output: 'Laptop Terminal', zone: 'Docker Network',
    parts: [
      { id: 'laptop', kind: 'Laptop', name: LAPTOP, lang: 'Shell', x: 1, y: 1, fixed: true, outside: true,
        yaml: `# -L follows redirects.\ncurl -sS -L --cacert {{ca}} \\\n  http://${HOST}/api/orders`,
        options: { ca: ['caddy-root.crt', 'lab-root.crt', '/etc/ssl/certs/ca-certificates.crt'] } },
      { id: 'caddy', kind: 'Caddyfile', name: 'shop site', icon: 'file', lang: 'Caddyfile', x: 3, y: 1, yaml: CADDY_TLS,
        options: { tls: ['internal', 'admin@example.com'] } },
      { id: 'data', kind: 'Volume', name: 'caddy data', icon: 'disk', lang: 'Files', x: 3, y: 2, fixed: true,
        yaml: '# /data in the caddy image. The local\n# CA keeps its root here:\n# caddy/pki/authorities/local/root.crt', options: {} },
      { id: 'app1', kind: 'Container', name: 'app1', x: 5, y: 1, fixed: true, yaml: '# The app, on port 8080.', options: {} },
      { id: 'app2', kind: 'Container', name: 'app2', x: 5, y: 2, fixed: true, yaml: '# The app, on port 8080.', options: {} },
    ],
    links: [
      { id: 'l_redirect', from: 'laptop', to: 'caddy', label: 'http://',
        ok: `Caddy answers plain HTTP with 308 Permanent Redirect to https://${HOST}/api/orders. No line in the Caddyfile asks for it.`, rules: [] },
      { id: 'l_ca', from: 'caddy', to: 'data', label: 'local CA', kind: 'ref',
        ok: `Caddy's local CA signs a certificate for ${HOST}, and Caddy serves it on port 443.`,
        rules: [
          { uses: ['caddy.tls'], test: caddyTls,
            why: 'With an email address, Caddy asks Let\'s Encrypt, then ZeroSSL, for a public certificate. The lab network has no way out, so every order fails, the log says could not get certificate from issuer, and Caddy keeps retrying. Until a certificate arrives the site has none, and curl fails the handshake with error 35, tlsv1 alert internal error.',
            err: 'curl: (35) TLS connect error: error:0A000438:SSL routines::tlsv1 alert internal error' },
        ] },
      { id: 'l_trust', from: 'laptop', to: 'data', label: 'trusts the root', kind: 'ref', needs: ['caddy'],
        ok: 'curl trusts caddy-root.crt, the root of Caddy\'s local CA, and verifies the certificate up to it.',
        rules: [
          { uses: ['laptop.ca'], test: is('laptop.ca', 'caddy-root.crt'),
            why: (get) => once(caddyTls(get), 'the local CA signs the certificate')(`${get('laptop.ca') === 'lab-root.crt'
              ? 'lab-root.crt is the root of the nginx lab CA, and Caddy\'s local CA signed this certificate.'
              : 'The system bundle holds public CAs only, not the root Caddy created for itself.'} curl fails with error 60: unable to get local issuer certificate.`),
            err: CURL_60 },
        ] },
      { id: 'l_app1', from: 'caddy', to: 'app1', label: 'reverse_proxy',
        ok: 'Caddy strips /api and sends the request to app1 or app2 over plain HTTP, as in stage 5.', rules: [] },
      { id: 'l_app2', from: 'caddy', to: 'app2', label: 'reverse_proxy',
        ok: 'app2 answers the requests Caddy sends it, the same way.', rules: [] },
    ],
    route: ['l_redirect', 'l_ca', 'l_trust', 'l_app1'],
    solution: { 'laptop.ca': 'caddy-root.crt', 'caddy.tls': 'internal' },
    command: `${CADDY_RELOAD}\ndocker compose exec client curl -sS -L \\\n  --cacert {{laptop.ca}} http://${HOST}/api/orders`,
    stdout: [...caddyLoaded('1798022066.1189873', '1798022066.119387', '1798022066.1193945'), ORDERS('app2')],
  },
  {
    key: 'haproxy',
    title: 'Health Check the Pool in HAProxy',
    goal: 'Order requests stop reaching the broken app2, and every one gets 200 OK from app1.',
    story: 'Production runs HAProxy, a load balancer, in front of app1 and app2. A health check is a small request HAProxy sends to each server every few seconds; a server that fails it is marked DOWN and gets no requests. Yesterday some order requests failed with 503, and the HAProxy log tells you which component answered them.',
    facts: ['HAProxy 3.4, the current LTS (long-term support) branch, runs in the service haproxy where Caddy ran. A frontend takes connections and picks a backend; a backend holds the servers and their health checks.',
      LOG_FACT, STATE_FACT,
      'app2 has lost its database. It still accepts TCP connections on 8080, but /health and /orders answer 503. app1 is healthy.',
      `The app answers /health with 200 when it can serve, whatever the Host header. Every other path needs Host: ${HOST}, or the app answers 400 Bad Request. The health check sends no Host header.`,
      'The app has no /api paths: replace-path strips /api from requests. Health checks do not pass through http-request rules.',
      'option httpchk makes the check an HTTP request, the one http-check send describes. option tcp-check with no tcp-check rules only opens a TCP connection.',
      'An app can send its own 503, as app2 does. The server name in the log line tells it apart from HAProxy\'s own.',
      'haproxy -c checks the config and prints warnings and errors; it prints nothing when all is well. kill -USR2 1 tells the HAProxy master process to load the config again; a broken config leaves the old one running. The sleep gives the checks time to mark app2 DOWN.'],
    success: 'Every order request gets 200 OK from app1, and the log says Server shop_app/app2 is DOWN, reason: Layer7 wrong status, code: 503. If app1 failed too, HAProxy would answer 503 itself, and the log line would show <NOSRV>.',
    learn: [DOCS.haproxy],
    verb: 'Run the Test', output: 'Laptop Terminal', zone: 'Docker Network',
    parts: [
      { id: 'laptop', kind: 'Laptop', name: LAPTOP, lang: 'Shell', x: 1, y: 1, fixed: true, outside: true,
        yaml: `for i in 1 2 3 4; do\n  curl -sS http://${HOST}/api/orders\ndone`, options: {} },
      { id: 'log', kind: 'Log', name: 'yesterday', icon: 'file', lang: 'HAProxy log', x: 1, y: 3, fixed: true, outside: true,
        yaml: '# One line from yesterday, shortened.\nshop shop_app/app2 0/0/0/0/0 503 160\n  - - ---- "GET /api/orders HTTP/1.1"', options: {} },
      { id: 'front', kind: 'Frontend', name: 'shop', icon: 'gateway', lang: 'haproxy.cfg', x: 2, y: 1, yaml: HAPROXY_FRONT,
        options: { backend: ['shop_app', 'app1', 'shop'] } },
      { id: 'back', kind: 'Backend', name: 'shop_app', icon: 'load balancer', lang: 'haproxy.cfg', x: 3, y: 2, yaml: HAPROXY_BACK,
        options: { chk: ['httpchk', 'tcp-check'], uri: ['/health', '/api/health', '/'] } },
      { id: 'app1', kind: 'Container', name: 'app1', x: 5, y: 1, fixed: true, yaml: '# Healthy. Port 8080.', options: {} },
      { id: 'app2', kind: 'Container', name: 'app2', x: 5, y: 3, fixed: true,
        yaml: '# Lost its database. Port 8080 still\n# accepts connections, but /health\n# and /orders answer 503.', options: {} },
    ],
    links: [
      { id: 'l_front', from: 'laptop', to: 'front', label: 'port 80',
        ok: 'The frontend shop takes the request on port 80.', rules: [] },
      { id: 'l_back', from: 'front', to: 'back', label: 'default_backend',
        ok: 'The frontend sends every request to the backend shop_app.',
        rules: [
          { uses: ['front.backend'], test: not('front.backend', 'app1'),
            why: 'haproxy -c fails: Proxy \'shop\': unable to find required default_backend: \'app1\'. app1 is a server inside the backend, not a backend. default_backend names a backend section, and the reload keeps the old config running.',
            err: [...HA_NOTICE(24), '[ALERT]    (24) : Proxy \'shop\': unable to find required default_backend: \'app1\'.'] },
          { uses: ['front.backend'], test: haStarts,
            why: 'haproxy -c fails: Proxy \'shop\': unable to find required default_backend: \'shop\'. shop is the frontend itself. default_backend names a backend section, and the reload keeps the old config running.',
            err: [...HA_NOTICE(24), '[ALERT]    (24) : Proxy \'shop\': unable to find required default_backend: \'shop\'.'] },
        ] },
      { id: 'l_check', from: 'back', to: 'app2', label: 'must fail the check', kind: 'deny',
        ok: 'The check asks app2 for /health, gets 503, and marks app2 DOWN, so no request goes there.',
        rules: [
          { uses: ['back.chk'], test: is('back.chk', 'httpchk'),
            why: (get) => 'haproxy -c warns: backend \'shop_app\' uses http-check rules without \'option httpchk\', so the rules are ignored. ' + once(haStarts(get), 'HAProxy loads the config')('The check only opens a TCP connection, app2 still accepts one, so app2 stays UP, keeps about half of the order requests, and answers each with its own 503, as in yesterday\'s log line.'),
            err: [...HA_NOTICE(24), '[WARNING]  (24) : backend \'shop_app\' uses http-check rules without \'option httpchk\', so the rules are ignored.', 'Warnings were found.',
              'app2: 503 database down', haLog(57958, '10:21:50.162', 'shop_app/app2 0/0/0/0/0 503 160 - - ---- 1/1/0/0/0 0/0 "GET /api/orders HTTP/1.1"')] },
          { uses: ['back.uri'], test: is('back.uri', '/health'),
            why: (get) => once(haStarts(get), 'HAProxy loads the config')(`${get('back.uri') === '/' ? 'The check asks for /, not /health' : 'Health checks skip replace-path, so the check asks the app for /api/health, not /health'}. That path needs a Host header, the check sends none, and the app answers 400 Bad Request: the log says Server shop_app/app1 is DOWN, reason: Layer7 wrong status, code: 400. ${NOSRV}`),
            err: [...HA_503, haLog(35122, '10:21:22.104', 'shop_app/<NOSRV> 0/-1/-1/-1/0 503 0 - - SC-- 1/1/0/0/0 0/0 "GET /api/orders HTTP/1.1"')] },
        ] },
      { id: 'l_app1', from: 'back', to: 'app1', label: 'serves',
        ok: 'app1 passes the check and takes every order request.', rules: [] },
    ],
    route: ['l_front', 'l_back', 'l_check', 'l_app1'],
    solution: { 'front.backend': 'shop_app', 'back.chk': 'httpchk', 'back.uri': '/health' },
    command: `${HA_CHECK}\n${HA_RELOAD}\nsleep 5\nfor i in 1 2 3 4; do docker compose exec client \\\n  curl -sS http://${HOST}/api/orders; done\ndocker compose logs --no-log-prefix --tail 4 haproxy`,
    stdout: [...Array(4).fill(ORDERS('app1')),
      haLog(57360, '10:21:08.073', 'shop_app/app1 0/0/0/0/0 200 177 - - ---- 1/1/0/0/0 0/0 "GET /api/orders HTTP/1.1"'),
      haLog(57366, '10:21:08.177', 'shop_app/app1 0/0/0/0/0 200 177 - - ---- 1/1/0/0/0 0/0 "GET /api/orders HTTP/1.1"'),
      haLog(57374, '10:21:08.279', 'shop_app/app1 0/0/0/0/0 200 177 - - ---- 1/1/0/0/0 0/0 "GET /api/orders HTTP/1.1"'),
      haLog(45228, '10:21:08.371', 'shop_app/app1 0/0/0/0/0 200 177 - - ---- 1/1/0/0/0 0/0 "GET /api/orders HTTP/1.1"')],
  },
  {
    key: 'haproxy_timeout',
    title: 'Read the HAProxy Log and Fix the Timeout',
    goal: 'The monthly report, which takes 40 seconds to build, comes back through HAProxy with 200 OK.',
    story: 'The order requests work again. The monthly report still fails: the user waits 30 seconds and gets 504. A timeout is how long a proxy waits for one step before it gives up, and each step has its own. The log line says who gave up and while waiting for what, so it tells you which timeout to raise.',
    facts: ['The frontend and the health check are the ones you fixed in stage 7.',
      LOG_FACT, STATE_FACT, STATUS_FACT,
      'The report takes up to 40 seconds to build. That is expected.',
      'A timeout in a backend overrides the one in defaults. timeout connect limits opening a connection, timeout server limits waiting for the server, and timeout client belongs to frontends.',
      'A timeout with no unit is in milliseconds. 60s is 60 seconds.'],
    success: 'The report comes back after 40 seconds, and the log line shows shop_app/app1, Tr 40002 and the state ----: the server answered, and nobody gave up.',
    learn: [DOCS.haproxy],
    verb: 'Run curl', output: 'Laptop Terminal', zone: 'Docker Network',
    parts: [
      { id: 'laptop', kind: 'Laptop', name: LAPTOP, lang: 'Shell', x: 1, y: 1, fixed: true, outside: true,
        yaml: `curl -sS http://${HOST}/api/report`, options: {} },
      { id: 'log', kind: 'Log', name: 'yesterday', icon: 'file', lang: 'HAProxy log', x: 1, y: 3, fixed: true, outside: true,
        yaml: '# One line from yesterday, shortened.\nshop shop_app/app1 0/0/0/-1/30003 504 0\n  - - sH-- "GET /api/report HTTP/1.1"', options: {} },
      { id: 'front', kind: 'Frontend', name: 'shop', icon: 'gateway', lang: 'haproxy.cfg', x: 2, y: 1, fixed: true, yaml: HAPROXY_FRONT,
        given: { backend: 'shop_app' }, options: {} },
      { id: 'back', kind: 'Backend', name: 'shop_app', icon: 'load balancer', lang: 'haproxy.cfg', x: 3, y: 2, yaml: HAPROXY_BACK_TIMEOUT,
        given: { chk: 'httpchk', uri: '/health' }, options: { which: ['server', 'connect', 'client'], value: ['60s', '60'] } },
      { id: 'app1', kind: 'Container', name: 'app1', x: 5, y: 1, fixed: true, yaml: '# Healthy. Port 8080. The report\n# takes up to 40 seconds.', options: {} },
    ],
    links: [
      { id: 'l_front', from: 'laptop', to: 'front', label: 'port 80',
        ok: 'The frontend shop takes the request on port 80.', rules: [] },
      { id: 'l_back', from: 'front', to: 'back', label: 'default_backend',
        ok: 'The frontend sends the request to the backend shop_app, as in stage 7.', rules: [] },
      { id: 'l_app1', from: 'back', to: 'app1', label: 'waits for the report',
        ok: 'timeout server 60s gives the report the 40 seconds it needs, with room to spare.',
        rules: [
          { uses: ['back.which', 'back.value'], test: not('back.which', 'client'),
            why: 'haproxy -c warns: \'timeout client\' will be ignored because backend \'shop_app\' has no frontend capability. timeout server stays at 30s, so the report still fails after 30 seconds with 504 Gateway Time-out, logged sH--, as in yesterday\'s line.',
            err: [...HA_NOTICE(24), '[WARNING]  (24) : config : parsing [/usr/local/etc/haproxy/haproxy.cfg:21] : \'timeout client\' will be ignored because backend \'shop_app\' has no frontend capability',
              'Warnings were found.', ...HA_504, haLog(39526, '10:28:58.296', 'shop_app/app1 0/0/0/-1/30004 504 0 - - sH-- 1/1/0/0/0 0/0 "GET /api/report HTTP/1.1"')] },
          { uses: ['back.which', 'back.value'], test: not('back.which', 'connect'),
            why: 'timeout connect limits only opening the connection, which app1 accepts in under a millisecond. timeout server stays at 30s, so the report still fails after 30 seconds with HAProxy\'s own 504 Gateway Time-out, logged sH--, as in yesterday\'s line.',
            err: [...HA_504, haLog(42122, '10:27:30.824', 'shop_app/app1 0/0/0/-1/30012 504 0 - - sH-- 1/1/0/0/0 0/0 "GET /api/report HTTP/1.1"')] },
          { uses: ['back.value'], test: is('back.value', '60s'),
            why: 'A timeout with no unit is in milliseconds, so timeout server 60 waits 60 ms. haproxy -c warns that it is suspiciously small, and the report fails at once with 504 Gateway Time-out: the log shows Tr -1 and Ta 62, logged sH--.',
            err: [...HA_NOTICE(23), '[WARNING]  (23) : config : parsing [/usr/local/etc/haproxy/haproxy.cfg:21] : \'timeout server 60\' in backend \'shop_app\' is suspiciously small for a value in milliseconds. Please use an explicit unit (\'60ms\') if that was the intent.',
              'Warnings were found.', ...HA_504, haLog(51242, '10:27:17.041', 'shop_app/app1 0/0/0/-1/62 504 0 - - sH-- 1/1/0/0/0 0/0 "GET /api/report HTTP/1.1"')] },
        ] },
    ],
    route: ['l_front', 'l_back', 'l_app1'],
    solution: { 'back.which': 'server', 'back.value': '60s' },
    command: `${HA_CHECK}\n${HA_RELOAD}\nsleep 5\ndocker compose exec client curl -sS http://${HOST}/api/report\ndocker compose logs --no-log-prefix --tail 1 haproxy`,
    stdout: ['app1: monthly report ready', haLog(39182, '10:26:23.324', 'shop_app/app1 0/0/0/40002/40002 200 146 - - ---- 1/1/0/0/0 0/0 "GET /api/report HTTP/1.1"')],
  },
];

// The pack the Builder pages read. Every file in this folder exports one.
export const PACK = {
  key: 'proxy',
  order: 26,
  title: 'Proxy Builder',
  blurb: 'Put nginx in front of an app, balance two, add HTTPS, then do it again in Caddy and HAProxy.',
  topics: ['nginx', 'caddy', 'haproxy'],
  scenarios: SCENARIOS,
};
