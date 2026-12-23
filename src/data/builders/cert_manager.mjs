// The five Certificate Builder scenarios, easy to hard. Each one adds a layer
// to the one before: a self-signed Issuer and a first Certificate, a private CA
// behind a ClusterIssuer, an ACME issuer that proves a name with HTTP-01
// through the Gateway API, a Gateway that asks cert-manager for its own
// certificate, and a second name with a renewal policy, traced through the
// CertificateRequest, Order and Challenge.
//
// Every message was checked on a kind cluster (Kubernetes 1.37) with
// cert-manager v1.22.0 (Gateway API support on), cmctl v2.7.0, Envoy Gateway
// v1.10.1 and Pebble 2.10.3, the test ACME server from Let's Encrypt, on the
// lab network. Pebble ran with authorization reuse off and checked HTTP-01 on
// port 80. A message quotes a tool word for word only where the tool printed
// that text; elsewhere it says what happens in plain words. An independent
// review rebuilt every scenario on the same versions (kind node v1.37.0) and
// reran every wrong option, with no request leaving the lab. The Gateway's
// listeners admit labelled namespaces only (from: Selector); that form was
// rerun for the ACME, Gateway and renewal scenarios on Kubernetes v1.38.0 with
// the same cert-manager, Envoy Gateway and Pebble. With infra unlabelled, the
// solver's HTTPRoute in infra is NotAllowedByListeners and the Challenge
// waits on a 404, which is why the facts say both namespaces carry the label.

const HOST = 'shop.example.com';
const WWW = 'www.shop.example.com';
const ACME = 'https://acme.example.com/dir';
const LB = '198.51.100.20';
const OLD = '203.0.113.10';
const is = (ref, want) => (get) => get(ref) === want;

const ACME_SERVER = `# Pebble, the lab's test ACME server.
directory: ${ACME}
# Its HTTPS certificate comes from your
# internal CA, root-ca. It serves ACME on
# HTTPS only: nothing listens on its port 80.
# It checks HTTP-01 by fetching from your
# port 80, as a public ACME server does.`;

const ISSUER_ACME_SUMMARY = `# The ClusterIssuer from the ACME scenario.
apiVersion: cert-manager.io/v1
kind: ClusterIssuer
metadata:
  name: lab-acme
spec:
  acme:
    server: ${ACME}
    caBundle: <ca.crt of root-ca>
    privateKeySecretRef:
      name: lab-acme-account
    solvers:
      - http01:
          gatewayHTTPRoute:
            parentRefs:
              - kind: Gateway
                name: shop
                namespace: infra`;

const APP_ROUTE = `# The web app's route.
apiVersion: gateway.networking.k8s.io/v1
kind: HTTPRoute
metadata:
  name: shop
  namespace: default
spec:
  parentRefs:
    - name: shop
      namespace: infra
  hostnames:
    - ${HOST}
  rules:
    - backendRefs:
        - name: web
          port: 80`;

// Scenario 1. The Issuer and the Certificate meet through issuerRef; the
// Certificate and the pod meet through the Secret's name.
const ISSUER_TYPES = {
  ca: 'The API server rejects the Issuer: spec.ca.secretName: Required value. A ca issuer signs with a CA key pair from a Secret, and you have none yet.',
  acme: 'The API server rejects the Issuer: spec.acme.privateKeySecretRef: Required value, and spec.acme.server: Required value. An acme issuer needs an ACME server and an account key, and you have neither yet.',
};
const notIssued = ' The Certificate stays Ready False: Issuing certificate as Secret does not exist.';

// Scenario 3. The chain runs only when the issuer is registered and the
// Certificate asks it, so later messages say what happens once it does.
const registered = (get) => get('issuer.server') === ACME;
const asksAcme = (get) => get('cert.issuer') === 'lab-acme';
const ordering = (get) => registered(get) && asksAcme(get);
const solving = (get) => ordering(get) && !get('cert.dns').startsWith('*.');
const LATER_ACME = ' This matters once the Certificate asks lab-acme and lab-acme is Ready.';
const PENDING = ', with a reason that starts Waiting for HTTP-01 challenge propagation and then says what the self check got.';
const S3_DNS_USES = ['cert.dns', 'cert.issuer', 'issuer.server'];
const S3_SOLVER_USES = ['cert.dns', 'cert.issuer', 'issuer.server'];

// Scenario 4. cert-manager reads the Gateway only through the annotations it
// knows, and it skips a listener whose Secret lives in another namespace.
const annRead = (get) => get('gw.annkey') !== 'cert-manager.io/clusterissuer';
const shimmed = (get) => annRead(get) && get('gw.secretns') === 'infra';
const noSecret = (get) => (get('gw.secretns') === 'infra'
  ? ' With no Secret shop-tls, Envoy Gateway marks the https listener ResolvedRefs False with reason InvalidCertificateRef and takes port 443 off its load balancer Service, so the browser cannot connect.'
  : ' Envoy Gateway marks the https listener ResolvedRefs False with reason RefNotPermitted, because no ReferenceGrant lets it read Secrets in default, and takes port 443 off its load balancer Service, so the browser cannot connect.');
const S4_USES = ['gw.annkey', 'gw.secretns'];

// Scenario 5. A bad annotation stops cert-manager from updating the
// Certificate at all, so the www name never reaches it.
const renewOk = (get) => get('gw.renew') === '50';
const LATER_WWW = ' This matters once cert-manager accepts the annotations and adds www.shop.example.com to the Certificate.';

export const SCENARIOS = [
  {
    key: 'self_signed',
    title: 'Issue a First Certificate',
    goal: 'The Certificate web turns Ready, and the pod web starts with the key pair in /etc/tls.',
    story: 'cert-manager turns a Certificate you declare into a key pair in a Secret, and keeps it renewed. A Certificate names its issuer, the thing that signs it. The simplest issuer signs each certificate with that certificate\'s own key, which is enough to see the machinery work.',
    facts: ['cert-manager v1.22.0 runs in the cluster. Everything here lives in the namespace default.',
      'You have no CA key pair and no ACME server yet. The cluster has no ClusterIssuer yet.',
      'An Issuer serves only Certificates in its own namespace. A ClusterIssuer serves every namespace.',
      'issuerRef names the issuer by its kind and its metadata.name.',
      'cert-manager writes the certificate into the Secret that secretName names, with the keys tls.crt, tls.key and ca.crt.'],
    success: 'kubectl get certificate web shows READY True. cert-manager wrote the Secret web-tls of type kubernetes.io/tls with tls.crt, tls.key and ca.crt, and the pod web starts with them in /etc/tls.',
    learn: [{ label: 'cert-manager', href: '/docs/cert_manager/' }, { label: 'TLS Certificates', href: '/docs/tls_certificates/' }],
    verb: 'Apply Manifests',
    output: 'kubectl Output',
    parts: [
      { id: 'issuer', kind: 'Issuer', icon: 'shield', name: 'selfsigned', x: 2, y: 1,
        yaml: 'apiVersion: cert-manager.io/v1\nkind: Issuer\nmetadata:\n  name: selfsigned\n  namespace: default\nspec:\n  {{type}}: {}',
        options: { type: ['selfSigned', 'ca', 'acme'] } },
      { id: 'cert', kind: 'Certificate', name: 'web', x: 1, y: 1,
        yaml: 'apiVersion: cert-manager.io/v1\nkind: Certificate\nmetadata:\n  name: web\n  namespace: default\nspec:\n  secretName: {{secret}}\n  # A self-signed certificate copies its\n  # issuer name from its subject.\n  commonName: web.example.com\n  dnsNames:\n    - web.example.com\n  issuerRef:\n    kind: {{kind}}\n    name: {{issuer}}',
        options: { secret: ['web-tls', 'web', 'tls'], kind: ['Issuer', 'ClusterIssuer'], issuer: ['selfsigned', 'selfsigned-issuer', 'web'] } },
      { id: 'pod', kind: 'Pod', name: 'web', x: 1, y: 2, fixed: true,
        yaml: 'apiVersion: v1\nkind: Pod\nmetadata:\n  name: web\n  namespace: default\nspec:\n  containers:\n    - name: web\n      image: registry.example.com/web:1.4\n      volumeMounts:\n        - name: tls\n          mountPath: /etc/tls\n          readOnly: true\n  volumes:\n    - name: tls\n      secret:\n        secretName: web-tls',
        options: {} },
    ],
    links: [
      { id: 'l_issuer', from: 'cert', to: 'issuer', label: 'issuerRef', kind: 'ref',
        ok: 'The Certificate names the Issuer selfsigned in its own namespace. cert-manager creates the CertificateRequest web-1, and the Issuer signs it with the certificate\'s own key.',
        rules: [
          { uses: ['issuer.type'], test: is('issuer.type', 'selfSigned'),
            why: (get) => `${ISSUER_TYPES[get('issuer.type')]} With no Issuer, nothing signs the Certificate.${notIssued}` },
          { uses: ['cert.kind', 'cert.issuer'], test: is('cert.kind', 'Issuer'),
            why: (get) => `The CertificateRequest web-1 says Referenced "ClusterIssuer" not found: clusterissuer.cert-manager.io "${get('cert.issuer')}" not found. The issuer you made is an Issuer in default, not a ClusterIssuer.${notIssued}` },
          { uses: ['cert.issuer'], test: is('cert.issuer', 'selfsigned'),
            why: (get) => `The CertificateRequest web-1 says Referenced "Issuer" not found: issuer.cert-manager.io "${get('cert.issuer')}" not found. The Issuer's metadata.name is selfsigned.${notIssued}` },
        ] },
      { id: 'l_mount', from: 'cert', to: 'pod', label: 'Secret',
        ok: 'cert-manager writes the Secret web-tls, and the pod mounts it at /etc/tls.',
        rules: [
          { uses: ['cert.secret'], test: is('cert.secret', 'web-tls'),
            why: (get) => `The Certificate names the Secret ${get('cert.secret')}, and the pod mounts web-tls. No Secret web-tls appears, so the pod stays ContainerCreating with the event FailedMount: MountVolume.SetUp failed for volume "tls" : secret "web-tls" not found.` },
        ] },
    ],
    route: ['l_issuer', 'l_mount'],
    solution: { 'issuer.type': 'selfSigned', 'cert.secret': 'web-tls', 'cert.kind': 'Issuer', 'cert.issuer': 'selfsigned' },
  },
  {
    key: 'private_ca',
    title: 'Run a Private CA for the Whole Cluster',
    goal: 'The Certificate shop in the namespace shop turns Ready, signed by your own root CA.',
    story: 'Self-signed certificates share no root, so clients cannot trust them as a group. A private CA fixes that: a self-signed issuer makes one root certificate, and a ClusterIssuer of type ca signs every other certificate with the root\'s key. One ClusterIssuer serves every namespace, and clients trust one root.',
    facts: ['cert-manager runs in the namespace cert-manager. A ClusterIssuer reads its Secrets from that namespace, the cluster resource namespace, and from no other.',
      'A Certificate\'s Secret lands in the Certificate\'s own namespace.',
      'The root\'s Secret holds the root\'s private key in tls.key. Anyone who can read Secrets in its namespace can sign a certificate that every client trusts, so only cert-manager and the platform admins may read Secrets in cert-manager.',
      'A ca issuer signs only with a certificate marked as a CA, and cert-manager marks one only when the Certificate sets isCA: true.',
      'The ClusterIssuer selfsigned is the self-signed issuer you know, made cluster-wide.',
      'The shop team\'s Certificate lives in the namespace shop, which has no Issuer of its own.'],
    success: 'internal-ca shows READY True: Signing CA verified. The Certificate shop in the namespace shop turns Ready, signed by CN=Example Internal Root CA. Its Secret shop-tls carries the root\'s certificate in ca.crt for clients to trust, never the root\'s key: that stays in the Secret root-ca in cert-manager.',
    learn: [{ label: 'cert-manager', href: '/docs/cert_manager/' }, { label: 'mTLS and X.509', href: '/docs/mtls_x509/' },
      { label: 'TLS Certificates', href: '/docs/tls_certificates/' }],
    verb: 'Apply Manifests',
    output: 'kubectl Output',
    parts: [
      { id: 'boot', kind: 'ClusterIssuer', icon: 'shield', name: 'selfsigned', x: 1, y: 1, fixed: true,
        yaml: 'apiVersion: cert-manager.io/v1\nkind: ClusterIssuer\nmetadata:\n  name: selfsigned\nspec:\n  selfSigned: {}', options: {} },
      { id: 'root', kind: 'Certificate', name: 'root-ca', x: 2, y: 1,
        yaml: 'apiVersion: cert-manager.io/v1\nkind: Certificate\nmetadata:\n  name: root-ca\n  namespace: {{ns}}\nspec:\n  isCA: {{isca}}\n  commonName: Example Internal Root CA\n  secretName: root-ca\n  issuerRef:\n    kind: ClusterIssuer\n    name: selfsigned',
        options: { ns: ['cert-manager', 'default', 'shop'], isca: ['true', 'false'] } },
      { id: 'ca', kind: 'ClusterIssuer', icon: 'shield', name: 'internal-ca', x: 3, y: 1,
        yaml: 'apiVersion: cert-manager.io/v1\nkind: ClusterIssuer\nmetadata:\n  name: internal-ca\nspec:\n  ca:\n    secretName: {{secret}}',
        options: { secret: ['root-ca', 'internal-ca', 'web-tls'] } },
      { id: 'app', kind: 'Certificate', name: 'shop', x: 4, y: 1, fixed: true,
        yaml: 'apiVersion: cert-manager.io/v1\nkind: Certificate\nmetadata:\n  name: shop\n  namespace: shop\nspec:\n  secretName: shop-tls\n  dnsNames:\n    - shop.example.com\n  issuerRef:\n    kind: {{kind}}\n    name: internal-ca',
        options: { kind: ['ClusterIssuer', 'Issuer'] } },
    ],
    links: [
      { id: 'l_root', from: 'root', to: 'boot', label: 'issuerRef', kind: 'ref',
        ok: 'The ClusterIssuer selfsigned signs the root certificate with the root\'s own key.', rules: [] },
      { id: 'l_ca', from: 'ca', to: 'root', label: 'reads the key pair', kind: 'ref',
        ok: 'internal-ca reads the root\'s key pair from the Secret root-ca in cert-manager and finds a CA certificate.',
        rules: [
          { uses: ['ca.secret'], test: is('ca.secret', 'root-ca'),
            why: (get) => `internal-ca shows Ready False: Error getting keypair for CA issuer: secrets "${get('ca.secret')}" not found. The root's key pair is in the Secret root-ca.${
              get('ca.secret') === 'web-tls' ? ' web-tls is the web app\'s own certificate, in default.' : ''}` },
          { uses: ['root.ns'], test: is('root.ns', 'cert-manager'),
            why: (get) => `The Secret root-ca, with the root's private key, lands in ${get('root.ns')}, next to its Certificate, and a ClusterIssuer reads Secrets only from cert-manager. internal-ca shows Ready False: Error getting keypair for CA issuer: secrets "root-ca" not found. Anyone who can read Secrets in ${get('root.ns')} now holds the root key.` },
          { uses: ['root.isca'], test: is('root.isca', 'true'),
            why: 'Without isCA: true, cert-manager issues root-ca as an ordinary certificate. internal-ca shows Ready False: Error getting keypair for CA issuer: certificate is not a CA.' },
        ] },
      { id: 'l_sign', from: 'app', to: 'ca', label: 'issuerRef', kind: 'ref', needs: ['root'],
        ok: 'The Certificate in shop names the ClusterIssuer internal-ca, and internal-ca signs it with the root\'s key.',
        rules: [
          { uses: ['app.kind'], test: is('app.kind', 'ClusterIssuer'),
            why: 'The CertificateRequest shop-1 says Referenced "Issuer" not found: issuer.cert-manager.io "internal-ca" not found. An Issuer is looked up in the Certificate\'s namespace, shop, which has none. internal-ca is a ClusterIssuer.' },
        ] },
    ],
    route: ['l_root', 'l_ca', 'l_sign'],
    solution: { 'root.ns': 'cert-manager', 'root.isca': 'true', 'ca.secret': 'root-ca', 'app.kind': 'ClusterIssuer' },
  },
  {
    key: 'acme_http01',
    title: 'Prove a Name to an ACME Server',
    goal: `The Certificate shop turns Ready with a certificate for ${HOST} from the ACME server.`,
    story: 'An ACME server signs a name only after you prove you control it. With HTTP-01, it hands cert-manager a token and fetches it from http://<name>/.well-known/acme-challenge/. cert-manager answers through your Gateway: it creates a short-lived HTTPRoute to its own solver pod. Each try leaves a trail: the Certificate makes a CertificateRequest, which makes an Order, which makes one Challenge per name.',
    facts: [`The lab ACME server's directory is ${ACME}. RFC 8555, the ACME standard, requires HTTPS for every ACME request.`,
      'Visitors trust certificates from the ACME server. Only machines you set up trust internal-ca or selfsigned.',
      `The Gateway shop lives in infra; its http listener takes ${HOST} on port 80. GatewayClass eg is the class, not a Gateway.`,
      'The listener admits routes only from namespaces labelled shared-gateway-access=true, and the namespace default carries that label.',
      'cert-manager creates the solver\'s HTTPRoute in the Certificate\'s namespace, default, and points it at the parentRefs the issuer lists.',
      'Before it asks the ACME server to check, cert-manager fetches the token itself. Until that self check passes, the Challenge stays pending.',
      'Let\'s Encrypt, and this lab server with it, proves a wildcard name such as *.example.com only through DNS, with DNS-01. HTTP-01 proves one exact name.'],
    success: `The Challenge turns valid, the Order turns valid, and kubectl get certificate shop shows READY True. The Secret shop-tls in default holds tls.crt and tls.key: tls.crt starts with the certificate for ${HOST} and then the ACME server's intermediate CA. The chain stops there, and the Secret has no ca.crt: cert-manager's ACME issuer does not fill it in. Clients trust the ACME server's root on their own.`,
    learn: [{ label: 'cert-manager', href: '/docs/cert_manager/' }, { label: 'Envoy', href: '/docs/envoy/' },
      { label: 'TLS Certificates', href: '/docs/tls_certificates/' }],
    verb: 'Apply Manifests',
    output: 'kubectl Output',
    parts: [
      { id: 'cert', kind: 'Certificate', name: 'shop', x: 2, y: 1,
        yaml: `apiVersion: cert-manager.io/v1\nkind: Certificate\nmetadata:\n  name: shop\n  namespace: default\nspec:\n  secretName: shop-tls\n  dnsNames:\n    - "{{dns}}"\n  issuerRef:\n    kind: ClusterIssuer\n    name: {{issuer}}`,
        options: { dns: [HOST, '*.example.com', 'example.com'], issuer: ['lab-acme', 'internal-ca', 'selfsigned'] } },
      { id: 'issuer', kind: 'ClusterIssuer', icon: 'shield', name: 'lab-acme', x: 3, y: 1,
        yaml: 'apiVersion: cert-manager.io/v1\nkind: ClusterIssuer\nmetadata:\n  name: lab-acme\nspec:\n  acme:\n    server: {{server}}\n    # Trusts the CA that signed the ACME\n    # server\'s own HTTPS certificate.\n    caBundle: <ca.crt of root-ca>\n    privateKeySecretRef:\n      name: lab-acme-account\n    solvers:\n      - http01:\n          gatewayHTTPRoute:\n            parentRefs:\n              - kind: Gateway\n                name: {{gw}}\n                namespace: {{gwns}}',
        options: { server: [ACME, 'https://acme.example.com', 'http://acme.example.com/dir'], gw: ['shop', 'eg'], gwns: ['infra', 'default'] } },
      { id: 'acme', kind: 'ACME Server', icon: 'server', name: 'acme.example.com', x: 4, y: 1, fixed: true, outside: true,
        yaml: ACME_SERVER, options: {} },
      { id: 'gw', kind: 'Gateway', icon: 'gateway', name: 'shop', x: 3, y: 2, fixed: true,
        yaml: `# The shop's Gateway, run by the platform team.\napiVersion: gateway.networking.k8s.io/v1\nkind: Gateway\nmetadata:\n  name: shop\n  namespace: infra\nspec:\n  gatewayClassName: eg\n  listeners:\n    - name: http\n      protocol: HTTP\n      port: 80\n      hostname: ${HOST}\n      allowedRoutes:\n        namespaces:\n          from: Selector\n          selector:\n            matchLabels:\n              shared-gateway-access: \"true\"`,
        options: {} },
      { id: 'route', kind: 'HTTPRoute', icon: 'router', name: 'shop', x: 2, y: 2, fixed: true, yaml: APP_ROUTE, options: {} },
    ],
    links: [
      { id: 'l_acct', from: 'issuer', to: 'acme', label: 'ACME account',
        ok: 'lab-acme registers an account with the ACME server, keeps the account key in the Secret lab-acme-account in cert-manager, and shows Ready True.',
        rules: [
          { uses: ['issuer.server'], test: is('issuer.server', ACME),
            why: (get) => `${get('issuer.server') === 'https://acme.example.com'
              ? 'lab-acme shows Ready False: Failed to register ACME account: the ACME server returned an HTTP 404 response which is not an RFC 8555 problem document; the response body has been omitted and can be found in the cert-manager logs. server takes the directory URL, which ends in /dir on this server.'
              : 'http:// sends the request for the directory to port 80, where nothing listens on the ACME server. lab-acme shows Ready False with reason ErrRegisterACMEAccount and the connection error: connection refused, or i/o timeout where a firewall drops the packets. ACME requires HTTPS, so server takes the https:// URL. A server that redirected port 80 to HTTPS would hide this mistake.'
            } Every CertificateRequest that names lab-acme waits: Referenced issuer does not have a Ready status condition.` },
        ] },
      { id: 'l_ref', from: 'cert', to: 'issuer', label: 'issuerRef', kind: 'ref',
        ok: 'The Certificate asks lab-acme, so cert-manager creates the CertificateRequest shop-1 and an Order at the ACME server.',
        rules: [
          { uses: ['cert.issuer'], test: is('cert.issuer', 'lab-acme'),
            why: (get) => (get('cert.issuer') === 'internal-ca'
              ? 'internal-ca signs the certificate at once, and the Certificate turns Ready, but the certificate comes from your private CA, which only machines you set up trust. The goal is a certificate from the ACME server, lab-acme.'
              : 'selfsigned signs the certificate with its own key, and the Certificate turns Ready, but nobody trusts a self-signed certificate. The goal is a certificate from the ACME server, lab-acme.') },
        ] },
      { id: 'l_order', from: 'cert', to: 'acme', label: 'Order', needs: ['issuer'],
        ok: `The Order asks for ${HOST}, and the ACME server answers with one HTTP-01 Challenge for it.`,
        rules: [
          { uses: S3_DNS_USES, test: is('cert.dns', HOST),
            why: (get) => {
              if (get('cert.dns') === 'example.com') {
                const attaches = get('issuer.gw') === 'shop' && get('issuer.gwns') === 'infra';
                return `The Certificate asks for example.com, not ${HOST}, and the Gateway does not take example.com: its http listener names ${HOST}. ${
                  !ordering(get) ? 'Once lab-acme handles the Order, the self check for example.com does not get the token back, and the Challenge stays pending.'
                    : `${attaches ? 'The solver\'s HTTPRoute shows Accepted False with reason NoMatchingListenerHostname. ' : ''}The self check for example.com does not get the token back, and the Challenge stays pending${PENDING}`}`;
              }
              const head = '*.example.com is a wildcard, and HTTP-01 cannot prove a wildcard.';
              return ordering(get)
                ? `${head} The Order shows the event Failed to determine a valid solver configuration for the set of domains on the Order: no configured challenge solvers can be used for this challenge. The server offers only DNS challenges for a wildcard, and lab-acme has only an HTTP-01 solver.`
                : `${head}${LATER_ACME}`;
            } },
        ] },
      { id: 'l_solve', from: 'issuer', to: 'gw', label: 'solver route', needs: ['cert'],
        ok: `cert-manager creates an HTTPRoute in default, attached to the Gateway shop in infra, that sends /.well-known/acme-challenge/<token> for ${HOST} to its solver pod. Its self check gets the token back.`,
        rules: [
          { uses: ['issuer.gw', ...S3_SOLVER_USES], test: is('issuer.gw', 'shop'),
            why: (get) => `The solver's HTTPRoute names the Gateway eg, and eg is the GatewayClass. No Gateway is named eg, so the route attaches to nothing and has no status.${
              solving(get) ? ` The self check does not get the token back, and the Challenge stays pending${PENDING}` : LATER_ACME}` },
          { uses: ['issuer.gwns', ...S3_SOLVER_USES], test: is('issuer.gwns', 'infra'),
            why: (get) => `The solver's HTTPRoute names the Gateway shop in default, and the Gateway shop lives in infra. The route attaches to nothing and has no status.${
              solving(get) ? ` The self check does not get the token back, and the Challenge stays pending${PENDING}` : LATER_ACME}` },
        ] },
      { id: 'l_fetch', from: 'acme', to: 'gw', label: 'HTTP-01 check', needs: ['issuer', 'cert'],
        ok: `The ACME server fetches http://${HOST}/.well-known/acme-challenge/<token> through the Gateway, gets the right answer, and marks the Challenge valid. cert-manager then deletes the solver route.`, rules: [] },
    ],
    route: ['l_acct', 'l_ref', 'l_order', 'l_solve', 'l_fetch'],
    solution: { 'cert.dns': HOST, 'cert.issuer': 'lab-acme', 'issuer.server': ACME, 'issuer.gw': 'shop', 'issuer.gwns': 'infra' },
  },
  {
    key: 'gateway_listener',
    title: 'Let the Gateway Ask for Its Certificate',
    goal: `The browser opens https://${HOST}/ with a certificate from the ACME server.`,
    story: 'Writing a Certificate for every host is optional. An annotation on the Gateway tells cert-manager which issuer to use, and cert-manager makes one Certificate for each Secret that an HTTPS listener names, with the listener\'s hostname as the name. The Gateway then reads the Secret that cert-manager keeps renewed.',
    facts: ['cert-manager runs with its Gateway API support turned on (config.gatewayAPI.enabled).',
      'cert-manager reads the annotation cert-manager.io/cluster-issuer for a ClusterIssuer and cert-manager.io/issuer for an Issuer in the Gateway\'s namespace. It ignores any other spelling.',
      'cert-manager makes the Certificate and its Secret in the Gateway\'s namespace, infra, and the solver\'s HTTPRoute lands there too.',
      'The listeners admit routes only from namespaces labelled shared-gateway-access=true. The namespaces default and infra both carry that label.',
      'lab-acme is the ClusterIssuer you built. It proves names with HTTP-01 through the http listener, so that listener stays.',
      'In the lab, the visitor\'s machine trusts the ACME server\'s root, as a browser trusts a public certificate authority.'],
    success: `HTTP/2 200. cert-manager made the Certificate shop-tls in infra, the ACME server signed it, and Envoy Gateway serves it for ${HOST}.`,
    learn: [{ label: 'cert-manager', href: '/docs/cert_manager/' }, { label: 'Envoy', href: '/docs/envoy/' },
      { label: 'Kubernetes Resources', href: '/docs/kubernetes_resources/' }],
    verb: 'Send Request',
    output: 'Response',
    parts: [
      { id: 'browser', kind: 'Browser', name: 'visitor', x: 1, y: 1, fixed: true, outside: true,
        yaml: `# A visitor on the internet.\ncurl https://${HOST}/`, options: {} },
      { id: 'gw', kind: 'Gateway', icon: 'gateway', name: 'shop', x: 2, y: 1,
        yaml: `apiVersion: gateway.networking.k8s.io/v1\nkind: Gateway\nmetadata:\n  name: shop\n  namespace: infra\n  annotations:\n    {{annkey}}: lab-acme\nspec:\n  gatewayClassName: eg\n  listeners:\n    - name: http\n      protocol: HTTP\n      port: 80\n      hostname: ${HOST}\n      allowedRoutes:\n        namespaces:\n          from: Selector\n          selector:\n            matchLabels:\n              shared-gateway-access: \"true\"\n    - name: https\n      protocol: HTTPS\n      port: 443\n      hostname: "{{host}}"\n      tls:\n        mode: Terminate\n        certificateRefs:\n          - name: shop-tls   # kind Secret\n            namespace: {{secretns}}\n      allowedRoutes:\n        namespaces:\n          from: Selector\n          selector:\n            matchLabels:\n              shared-gateway-access: \"true\"`,
        options: { annkey: ['cert-manager.io/cluster-issuer', 'cert-manager.io/issuer', 'cert-manager.io/clusterissuer'],
          host: [HOST, '*.example.com'], secretns: ['infra', 'default'] } },
      { id: 'cert', kind: 'Certificate', name: 'shop-tls', x: 3, y: 2, fixed: true,
        yaml: '# cert-manager makes this from the Gateway.\napiVersion: cert-manager.io/v1\nkind: Certificate\nmetadata:\n  name: shop-tls     # the Secret\'s name\n  namespace: infra   # the Gateway\'s\nspec:\n  secretName: shop-tls\n  dnsNames:\n    - <the https listener\'s hostname>\n  issuerRef: <from the annotation>',
        options: {} },
      { id: 'issuer', kind: 'ClusterIssuer', icon: 'shield', name: 'lab-acme', x: 4, y: 2, fixed: true, yaml: ISSUER_ACME_SUMMARY, options: {} },
      { id: 'acme', kind: 'ACME Server', icon: 'server', name: 'acme.example.com', x: 5, y: 2, fixed: true, outside: true,
        yaml: ACME_SERVER, options: {} },
      { id: 'route', kind: 'HTTPRoute', icon: 'router', name: 'shop', x: 3, y: 1, fixed: true, yaml: APP_ROUTE, options: {} },
    ],
    links: [
      { id: 'l_shim', from: 'gw', to: 'cert', label: 'makes', kind: 'ref',
        ok: 'cert-manager reads the annotation and the https listener, and makes the Certificate shop-tls in infra. The Gateway shows the event CreateCertificate: Successfully created Certificate "shop-tls".',
        rules: [
          { uses: ['gw.annkey', 'gw.secretns'], test: annRead,
            why: (get) => `cert-manager does not read cert-manager.io/clusterissuer. It makes no Certificate and records no event on the Gateway, so nothing from cert-manager tells you why.${noSecret(get)}` },
          { uses: ['gw.secretns'], test: is('gw.secretns', 'infra'),
            why: (get) => `cert-manager records a BadConfig event on the Gateway: Skipped a listener block: spec.listeners[1].tls.certificateRef[0].namespace: Invalid value: "default": cross-namespace secret references are not allowed in listeners. It makes no Certificate for the listener.${noSecret(get)}` },
        ] },
      { id: 'l_ref', from: 'cert', to: 'issuer', label: 'issuerRef', kind: 'ref',
        ok: 'The Certificate names the ClusterIssuer lab-acme, which is Ready.',
        rules: [
          { uses: S4_USES, test: is('gw.annkey', 'cert-manager.io/cluster-issuer'),
            why: (get) => {
              if (!annRead(get)) return 'No Certificate exists, so no issuer is asked. cert-manager.io/clusterissuer is not an annotation cert-manager reads.';
              const head = 'cert-manager.io/issuer names an Issuer in the Gateway\'s namespace, and lab-acme is a ClusterIssuer.';
              return shimmed(get)
                ? `${head} The CertificateRequest shop-tls-1 says Referenced "Issuer" not found: issuer.cert-manager.io "lab-acme" not found.${noSecret(get)}`
                : `${head} This matters once cert-manager makes the Certificate.`;
            } },
        ] },
      { id: 'l_order', from: 'cert', to: 'acme', label: 'Order', needs: ['issuer'],
        ok: `The Certificate asks for ${HOST}, the http listener answers the HTTP-01 Challenge, and the ACME server signs.`,
        rules: [
          { uses: ['gw.host', ...S4_USES], test: is('gw.host', HOST),
            why: (get) => {
              const head = 'The listener\'s hostname becomes the Certificate\'s name, *.example.com, and HTTP-01 cannot prove a wildcard.';
              return shimmed(get) && get('gw.annkey') === 'cert-manager.io/cluster-issuer'
                ? `${head} The Order shows the event Failed to determine a valid solver configuration for the set of domains on the Order: no configured challenge solvers can be used for this challenge.${noSecret(get)}`
                : `${head} This matters once cert-manager makes the Certificate for lab-acme.`;
            } },
        ] },
      { id: 'l_https', from: 'browser', to: 'gw', label: 'https', needs: ['cert', 'route'],
        ok: `Envoy Gateway reads the Secret shop-tls in infra, the listener turns Programmed, and the browser trusts the certificate for ${HOST}. No ReferenceGrant is needed: the Secret is in the Gateway's own namespace.`, rules: [] },
    ],
    route: ['l_shim', 'l_ref', 'l_order', 'l_https'],
    solution: { 'gw.annkey': 'cert-manager.io/cluster-issuer', 'gw.host': HOST, 'gw.secretns': 'infra' },
  },
  {
    key: 'renewal',
    title: 'Add a Name and Prove the Renewal',
    goal: `The Certificate shop-tls turns Ready for ${HOST} and ${WWW}, renews when half its life is left, and a forced renewal goes through.`,
    story: `In one change to the Gateway you add a listener for ${WWW} that shares the Secret shop-tls, and a renewal policy. cert-manager adds the name to the Certificate, which turns Ready False until the new certificate arrives. Until then the Gateway keeps serving the old certificate, which has no www name, so a visitor who reaches www gets a name mismatch warning. The cards show what kubectl prints while it waits. Follow the chain from the Certificate to the Challenge, fix what stops it, then run cmctl renew to prove that a renewal works end to end, long before one is due.`,
    facts: [`The Gateway's load balancer has the address ${LB}. The old web server at ${OLD} is shut down: nothing answers there on port 80.`,
      'A listener hostname with a wildcard matches every name under it, however many labels: *.example.com matches shop.example.com and www.shop.example.com, but *.shop.example.com does not match shop.example.com. A certificate wildcard covers one label only.',
      'The ACME server issues certificates valid for 90 days. By default cert-manager renews when a third of the lifetime is left.',
      'The annotation cert-manager.io/renew-before-percentage takes a plain whole number from 1 to 99: the share of the lifetime left when cert-manager renews.',
      'cmctl renew starts an issuance for the Certificate you name, now, without waiting for status.renewalTime. cert-manager names the Gateway\'s Certificate after its Secret.',
      'The lab ACME server reuses no earlier proof: every Order gets a fresh Challenge for each name.'],
    success: `cmctl prints Manually triggered issuance of Certificate infra/shop-tls. Both Challenges turn valid, the Order turns valid, and the Certificate turns Ready with a certificate for ${HOST} and ${WWW}; openssl x509 -noout -ext subjectAltName lists both names. kubectl describe certificate shows Renewal Time 45 days before Not After. When a Certificate stays not Ready, walk the same chain every time: Certificate, CertificateRequest, Order, Challenge, and stop at the first one that reports a problem.`,
    learn: [{ label: 'cert-manager', href: '/docs/cert_manager/' }, { label: 'How DNS Works', href: '/docs/how_dns_works/' },
      { label: 'TLS Certificates', href: '/docs/tls_certificates/' }],
    verb: 'Run cmctl renew',
    output: 'Terminal',
    parts: [
      { id: 'term', kind: 'Terminal', name: 'your machine', lang: 'Shell', x: 1, y: 1, fixed: true, outside: true,
        yaml: '# After you apply the Gateway:\ncmctl renew {{target}} -n infra\nkubectl get certificate -n infra',
        options: { target: ['shop-tls', 'shop', 'shop-tls-2'] } },
      { id: 'dns', kind: 'Record', name: WWW, lang: 'Zone File', x: 1, y: 2, fixed: true, outside: true,
        yaml: `; The public zone example.com.\nshop.example.com.     300 IN A ${LB}\nwww.shop.example.com. 300 IN A {{addr}}`,
        options: { addr: [LB, OLD] } },
      { id: 'acme', kind: 'ACME Server', icon: 'server', name: 'acme.example.com', x: 1, y: 3, fixed: true, outside: true,
        yaml: ACME_SERVER, options: {} },
      { id: 'cert', kind: 'Certificate', name: 'shop-tls', x: 2, y: 1, fixed: true,
        yaml: `# Made by cert-manager from the Gateway.\napiVersion: cert-manager.io/v1\nkind: Certificate\nmetadata:\n  name: shop-tls\n  namespace: infra\nspec:\n  secretName: shop-tls\n  dnsNames:\n    - ${HOST}\n    - ${WWW}\n  issuerRef:\n    kind: ClusterIssuer\n    name: lab-acme\nstatus:   # while the new one is pending\n  conditions:\n    - type: Ready\n      status: "False"\n      reason: RequestChanged\n    - type: Issuing\n      status: "True"`,
        options: {} },
      { id: 'cr', kind: 'CertificateRequest', icon: 'file', name: 'shop-tls-2', lang: 'kubectl Output', x: 3, y: 1,
        yaml: '# kubectl get certificaterequest -n infra\n# while the new certificate is pending\n# (columns trimmed):\nNAME         READY\nshop-tls-2   False\n# kubectl describe shows its Ready message:\n# Waiting on certificate issuance from\n# order infra/shop-tls-2-4199790478:\n# "pending"',
        options: {} },
      { id: 'order', kind: 'Order', icon: 'queue', name: 'shop-tls-2-4199790478', lang: 'kubectl Output', x: 4, y: 1,
        yaml: '# kubectl get order -n infra\n# while the new certificate is pending\n# (AGE left out):\nNAME                   STATE\nshop-tls-2-4199790478   pending',
        options: {} },
      { id: 'chal', kind: 'Challenge', icon: 'lock', name: 'one per name', lang: 'kubectl Output', x: 5, y: 1,
        yaml: `# kubectl get challenge -n infra\n# while the new certificate is pending\n# (NAME and AGE left out):\nSTATE     DOMAIN\nvalid     ${HOST}\npending   ${WWW}\n# kubectl describe challenge shows why\n# it waits, under Reason.`,
        options: {} },
      { id: 'gw', kind: 'Gateway', icon: 'gateway', name: 'shop', x: 5, y: 2, fixed: true,
        yaml: `apiVersion: gateway.networking.k8s.io/v1\nkind: Gateway\nmetadata:\n  name: shop\n  namespace: infra\n  annotations:\n    cert-manager.io/cluster-issuer: lab-acme\n    cert-manager.io/renew-before-percentage: "{{renew}}"\nspec:\n  gatewayClassName: eg\n  listeners:   # each admits labelled namespaces\n    - name: http\n      protocol: HTTP\n      port: 80\n      hostname: "{{httphost}}"\n    - name: https\n      protocol: HTTPS\n      port: 443\n      hostname: ${HOST}\n      tls: {certificateRefs: [{name: shop-tls}]}\n    - name: https-www\n      protocol: HTTPS\n      port: 443\n      hostname: ${WWW}\n      tls: {certificateRefs: [{name: shop-tls}]}`,
        options: { renew: ['50', '50%', '0.5', '100'], httphost: ['*.example.com', HOST, '*.shop.example.com'] } },
    ],
    links: [
      { id: 'l_run', from: 'term', to: 'cert', label: 'cmctl renew',
        ok: 'cmctl marks the Certificate shop-tls for issuance now: Issuing True with reason ManuallyTriggered.',
        rules: [
          { uses: ['term.target'], test: is('term.target', 'shop-tls'),
            why: (get) => `Error from server (NotFound): certificates.cert-manager.io "${get('term.target')}" not found. ${
              get('term.target') === 'shop' ? 'shop is the Gateway.' : 'shop-tls-2 is the CertificateRequest.'} cmctl renew takes the Certificate, which cert-manager named after the Secret, shop-tls.` },
        ] },
      { id: 'l_renew', from: 'gw', to: 'cert', label: 'annotations', kind: 'ref',
        ok: 'cert-manager copies the policy into the Certificate as renewBeforePercentage: 50, in the same update that adds the new name. In v1.22.0 it does not copy a change to this annotation alone into an existing Certificate: it updates the Certificate only when a field it compares changes, such as a name (cert-manager issue 9572).',
        rules: [
          { uses: ['gw.renew'], test: renewOk,
            why: (get) => {
              const value = get('gw.renew');
              const stop = ' cert-manager updates nothing on the Certificate until you fix it: neither the policy nor the www name reaches it.';
              if (value === '100') return `The CRD allows 1 to 99. cert-manager logs Certificate.cert-manager.io "shop-tls" is invalid: spec.renewBeforePercentage: Invalid value: 100: spec.renewBeforePercentage in body should be less than or equal to 99, and the Gateway shows no event.${stop}`;
              return `cert-manager records a BadConfig event on the Gateway: invalid ingress annotation "cert-manager.io/renew-before-percentage": strconv.ParseInt: parsing "${value}": invalid syntax. The value is a plain whole number, 50.${stop}`;
            } },
        ] },
      { id: 'l_req', from: 'cert', to: 'cr', label: 'CertificateRequest',
        ok: 'The names changed, so cert-manager makes a new signing request, the CertificateRequest shop-tls-2. Ready False on the Certificate means this request is not finished. kubectl describe certificate names it in the event Created new CertificateRequest resource "shop-tls-2".', rules: [] },
      { id: 'l_ord', from: 'cr', to: 'order', label: 'Order',
        ok: 'An ACME request waits on an Order. The CertificateRequest says which Order, and the Order says which names still need proof.', rules: [] },
      { id: 'l_chal', from: 'order', to: 'chal', label: 'Challenges',
        ok: `The Order makes one Challenge per name. The one for ${HOST} is valid; the one for ${WWW} is the one to read.`, rules: [] },
      { id: 'l_dns', from: 'chal', to: 'dns', label: 'self check',
        ok: `${WWW} points at the Gateway's load balancer, ${LB}.`,
        rules: [
          { uses: ['dns.addr', 'gw.renew'], test: is('dns.addr', LB),
            why: (get) => `${WWW} points at ${OLD}, the old server, which is shut down. ${renewOk(get)
              ? `cert-manager's self check cannot connect, so the Challenge for ${WWW} stays pending with a reason that starts Waiting for HTTP-01 challenge propagation: failed to perform self check GET request, then the URL and the connection error (a timeout, or connection refused). The ACME server is never asked to check.`
              : `The self check for the name will not connect.${LATER_WWW}`}` },
        ] },
      { id: 'l_self', from: 'chal', to: 'gw', label: 'solver route',
        ok: 'The http listener takes both names, so the solver routes for both answer on port 80 and the self checks get their tokens back.',
        rules: [
          { uses: ['gw.httphost', 'gw.renew', 'dns.addr'], test: is('gw.httphost', '*.example.com'),
            why: (get) => {
              const ready = renewOk(get) && get('dns.addr') === LB;
              if (get('gw.httphost') === HOST) {
                return `The http listener takes only ${HOST}. The solver route for ${WWW} attaches only to the https-www listener on port 443, and the self check asks port 80, where no listener takes ${WWW}. ${ready
                  ? `The self check gets 404, and the Challenge for ${WWW} stays pending: Waiting for HTTP-01 challenge propagation: wrong status code '404', expected '200'.`
                  : `Once the self check for ${WWW} reaches the Gateway, it gets 404.${renewOk(get) ? '' : LATER_WWW}`}`;
              }
              const head = `The listener hostname *.shop.example.com matches ${WWW} but not ${HOST}, so port 80 takes no request for ${HOST}: http://${HOST}/ answers 404 too. The solver route for ${HOST} attaches only to the https listener on port 443.`;
              return renewOk(get)
                ? `${head} The self check for ${HOST} gets 404, and its Challenge stays pending: Waiting for HTTP-01 challenge propagation: wrong status code '404', expected '200'.`
                : `${head} The next Challenge for ${HOST} gets 404 from its self check and stays pending.`;
            } },
        ] },
      { id: 'l_valid', from: 'acme', to: 'gw', label: 'HTTP-01 check', needs: ['dns', 'chal'],
        ok: 'With both self checks passed, cert-manager asks the ACME server to check. It fetches both tokens on port 80 and marks both Challenges valid.', rules: [] },
    ],
    route: ['l_run', 'l_renew', 'l_req', 'l_ord', 'l_chal', 'l_dns', 'l_self', 'l_valid'],
    solution: { 'term.target': 'shop-tls', 'dns.addr': LB, 'gw.renew': '50', 'gw.httphost': '*.example.com' },
  },
];

// The pack the Builder pages read. Every file in this folder exports one.
export const PACK = {
  key: 'cert_manager',
  order: 21,
  title: 'Certificate Builder',
  blurb: 'Issue certificates with cert-manager, from a self-signed first one to ACME through a Gateway.',
  topics: ['cert_manager', 'tls_certificates'],
  scenarios: SCENARIOS,
};
