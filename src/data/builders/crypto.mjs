// The seven Crypto Builder stages, easy to hard. Each one answers the same
// question for a harder case: which key, or which certificate, does this job?
// A digest checks a download, a signature proves who made the checksum list,
// encryption decides who can read a secret, a chain lets a client trust a
// server, the server's own certificate must be current and name the site, a
// client trusts a private CA for a service, and mutual TLS makes the server
// check the client too.
//
// The stages share a theme, not one system: a release, an app server, a shop
// and two internal services are different machines, and no stage builds on
// the board of the one before except the pairs 4 and 5 and 6 and 7. So the
// pack does not set `grows`, and each stage draws its own board.
//
// The shape follows kubernetes.mjs: {{name}} marks a value the player fills in,
// `options` lists the choices, `given` values arrive finished. A stage's
// `command` is what you type, `stdout` is what the tools print when the stage
// is right, and a rule's `err` holds the lines that show that mistake, not
// every line. Where a line is true only when the other values are right, the
// rule says so in its test, and a rule after it covers the other cases with no
// `err`.
//
// Every `command`, `stdout` and `err` line was captured in a lab of Docker
// containers on one isolated network, with throwaway keys and certificates
// made inside the lab: OpenSSL 4.1.1 built from the upstream release tarball,
// checked against its published SHA-256,
// curl 8.24.0 and nginx 1.31.11 built against that OpenSSL, age 1.4.0 and GNU
// coreutils 9.11 on Alpine. Local stand-ins played example.com, the mirror,
// the app server (OpenSSH), the shop and payments; no stage command reached a
// real service.
// Digests, dates and error codes are from one run. Lines that only point to
// documentation are left out of `err`: curl's More details here paragraph
// after a certificate error, and age's line asking you to report an unhelpful
// error.
import { certCovers } from '../../lib/cluster_game.mjs';

const ARCHIVE = 'tool-1.4.0-linux-amd64.tar.gz';
const MAC_ARCHIVE = 'tool-1.4.0-darwin-arm64.tar.gz';
const HOST = 'shop.example.com';
const PAY = 'payments.example.com';
const is = (ref, want) => (get) => get(ref) === want;

const DOCS = {
  crypto: { label: 'Cryptography', href: '/docs/cryptography/' },
  cosign: { label: 'Cosign', href: '/docs/cosign/' },
  secrets: { label: 'Secrets', href: '/docs/secrets/' },
  tls: { label: 'TLS Certificates', href: '/docs/tls_certificates/' },
  nginx: { label: 'nginx', href: '/docs/nginx/' },
  mtls: { label: 'mTLS and X.509', href: '/docs/mtls_x509/' },
};

// ---------- Stage 1: a checksum ----------

// The digests of the lab's two archives and of the list itself.
const LINUX_SHA256 = `84bd87b5d1f03c90e61e4d2da1f426bf9c1bcb77a3029ee6334c5b6fea49fd5f  ${ARCHIVE}`;
const SUMS_SHA256 = 'da1d44591ceea1c094b959751df7ac02203d46f71333cd20c9db18d408b3a23e  SHA256SUMS';
const WRONG_DIGEST = {
  md5sum: `71cc570cbf06d0feff291054f3c649ac  ${ARCHIVE}`,
  sha1sum: `32377aac17cd4eead6e831e5063d0a288fc0688d  ${ARCHIVE}`,
  sha512sum: `1a2419f8f0a2a3f2b42a61b9867555564217459b8a69bf016b22595880eb322e79960ca1999a31be0e0c507782cd3fbd28f9e5b9eaf22819f4cb75a8b021a406  ${ARCHIVE}`,
};
const DIGEST_LENGTH = { md5sum: 32, sha1sum: 40, sha256sum: 64, sha512sum: 128 };
// The release page shortens its digests; the terminal prints them whole.
const SUMS = `05ef...7dc1  ${MAC_ARCHIVE}
84bd...fd5f  ${ARCHIVE}`;

const NOT_THE_ARCHIVE = 'You hashed the checksum list, not the archive. Its digest appears nowhere in the list, and it says nothing about the archive.';
const MAC_MISSING = (tool) => `${tool} stops with No such file or directory: ${MAC_ARCHIVE} is not in ~/Downloads. That is the macOS build, and you downloaded the Linux one.`;
const HASH_RULES = [
  { uses: ['term.file', 'term.tool'], test: (get) => !(get('term.file') === 'SHA256SUMS' && get('term.tool') === 'sha256sum'),
    why: NOT_THE_ARCHIVE, err: [SUMS_SHA256, LINUX_SHA256] },
  { uses: ['term.file', 'term.tool'], test: (get) => !(get('term.file') === MAC_ARCHIVE && get('term.tool') === 'sha256sum'),
    why: MAC_MISSING('sha256sum'), err: [`sha256sum: ${MAC_ARCHIVE}: No such file or directory`, LINUX_SHA256] },
  { uses: ['term.file', 'term.tool'], test: is('term.file', ARCHIVE),
    why: (get) => (get('term.file') === 'SHA256SUMS' ? NOT_THE_ARCHIVE : MAC_MISSING(get('term.tool'))) },
];
const wrongTool = (tool) => `${tool} prints a ${DIGEST_LENGTH[tool]}-character digest, and every line in SHA256SUMS holds a 64-character SHA-256 digest. Nothing matches. Hash with the algorithm the list names.${
  ['md5sum', 'sha1sum'].includes(tool) ? ' MD5 and SHA-1 are also broken for security: attackers can craft a pair of different files that share one digest, so neither can vouch for a file.' : ''}`;
const TOOL_RULES = ['md5sum', 'sha1sum', 'sha512sum'].map((tool) => ({
  uses: ['term.tool'], test: (get) => get('term.tool') !== tool, why: wrongTool(tool), err: [WRONG_DIGEST[tool], LINUX_SHA256] }));

// ---------- Stage 2: a signature ----------

const LOAD_FAIL = 'pkeyutl: Error loading key';
const VERIFY_FAIL = 'Signature Verification Failure';
const PUB_RULES = [
  { uses: ['pub.flag', 'ci.signkey', 'term.verkey'],
    test: (get) => !(get('pub.flag') === '-noout' && get('ci.signkey') === 'release.key' && get('term.verkey') === 'release.pub'),
    why: 'With -noout, openssl pkey writes no key at all, so release.pub is an empty file. The verify step finds no key in it and stops. -pubout writes the public half.',
    err: ['Could not find or decode private key of public key from release.pub', LOAD_FAIL] },
  { uses: ['pub.flag', 'ci.signkey', 'term.verkey'], test: is('pub.flag', '-pubout'),
    why: (get) => (get('pub.flag') === '-text'
      ? 'With -text and no -pubout, openssl pkey writes the private key into release.pub, as PEM text (the block between BEGIN and END lines) and again in readable form. release.pub is the file you publish, so everyone who reads the README can sign releases. -pubout writes only the public half.'
      : 'With -noout, openssl pkey writes no key at all, so release.pub is an empty file, and no verifier can load a key from it. -pubout writes the public half.') },
];
const SIGNKEY_RULES = [
  { uses: ['ci.signkey', 'pub.flag'], test: (get) => !(get('ci.signkey') === 'release.pub' && get('pub.flag') !== '-text'),
    why: (get) => (get('pub.flag') === '-noout'
      ? 'release.pub is empty, so openssl finds no key in it and stops before it signs. Sign with release.key, the private key only the job holds.'
      : 'openssl finds no private key in release.pub and stops before it signs. A public key file holds only the public half, and only the private key can sign. Sign with release.key.'),
    err: ['Could not find or decode private key from release.pub', LOAD_FAIL] },
  { uses: ['ci.signkey', 'pub.flag'], test: is('ci.signkey', 'release.key'),
    why: 'Signing works here only because release.pub holds the private key too, the -text mistake. Sign with release.key, the file only the job holds; release.pub is the file you publish.' },
];
const SIGNED_ARCHIVE = `The job signed ${ARCHIVE}, not SHA256SUMS. The signature covers only the Linux archive, so it cannot vouch for SHA256SUMS, and a check of SHA256SUMS against it fails. Sign the list: one signature then covers every archive in it.`;
const SIGNIN_RULES = [
  { uses: ['ci.signin', 'term.verkey'], test: (get) => !(get('ci.signin') === ARCHIVE && get('term.verkey') === 'release.pub'),
    why: SIGNED_ARCHIVE, err: VERIFY_FAIL },
  { uses: ['ci.signin', 'term.verkey'], test: is('ci.signin', 'SHA256SUMS'), why: SIGNED_ARCHIVE },
];

// ---------- Stage 3: encryption with age ----------

const NO_MATCH = 'You encrypted to your own recipient, laptop.pub, so only laptop.agekey can open the file.';
const ENC_RULES = [
  { uses: ['term.recipient'], test: (get) => get('term.recipient') !== 'laptop.agekey',
    why: 'age refuses to encrypt. -R takes a file of recipients, and laptop.agekey holds an identity, your private key. Encryption uses the reader\'s public key; a private key stays with its owner.',
    err: 'age: error: failed to parse recipient file "laptop.agekey": "laptop.agekey": error at line 3: apparent identity found in recipients file' },
  { uses: ['term.recipient', 'srv.identity'], test: (get) => !(get('term.recipient') === 'laptop.pub' && get('srv.identity') === 'server.agekey'),
    why: `${NO_MATCH} On the server, age -d finds that server.agekey matches none of the file's recipients and stops. Encrypt to the reader's recipient, not your own.`,
    err: 'age: error: no identity matched any of the recipients' },
  { uses: ['term.recipient', 'srv.identity'], test: is('term.recipient', 'server.pub'),
    why: `${NO_MATCH} The server can never decrypt it. Encrypt to the reader's recipient, not your own.` },
];
const KEY_LEFT = 'Worse, the server\'s private key has left the server: anyone who can read your laptop can now decrypt every secret meant for the app. Make a new key pair on the server, and copy only server.pub.';
const SHARE_RULES = [
  { uses: ['term.share', 'term.recipient'], test: (get) => !(get('term.share') === 'server.agekey' && get('term.recipient') === 'server.pub'),
    why: `You copied server.agekey, the server's identity, instead of server.pub, so there is no server.pub on your laptop and age stops. ${KEY_LEFT}`,
    err: 'age: error: failed to parse recipient file "server.pub": failed to open recipient file: open server.pub: no such file or directory' },
  { uses: ['term.share', 'term.recipient'], test: is('term.share', 'server.pub'),
    why: `You copied server.agekey, the server's identity, to your laptop. ${KEY_LEFT}` },
];

// ---------- Stages 4 and 5: the shop's chain and certificate ----------

const NGINX_OK = ['nginx: the configuration file /etc/nginx/nginx.conf syntax is ok', 'nginx: configuration file /etc/nginx/nginx.conf test is successful'];
const RELOAD = 'sudo nginx -t && sudo nginx -s reload';
const SHOP_CURL = `curl -sS -o /dev/null -w '%{http_code}\\n' https://${HOST}/`;
const NO_ISSUER = 'curl: (60) SSL certificate problem: unable to get local issuer certificate';
const SHOP_VERSION = 'Every line here comes from nginx 1.31.11 and curl 8.24.0, both built on OpenSSL 4.1.1. After a certificate error curl also prints a link to its documentation and a short paragraph; they are left out here.';
const WEB = (certfile) => `server {\n  listen 443 ssl;\n  server_name ${HOST};\n  ssl_certificate     /etc/nginx/tls/${certfile};\n  ssl_certificate_key /etc/nginx/tls/privkey.pem;\n}`;

const SEND_RULES = [
  { uses: ['web.certfile'], test: (get) => get('web.certfile') !== 'chain.pem',
    why: 'nginx -t fails: the first certificate in chain.pem is the intermediate, and it does not match privkey.pem. nginx needs the shop\'s own certificate first, the one that matches the key. Because the test failed, && skips the reload, and nginx keeps its old settings.',
    err: ['nginx: [emerg] SSL_CTX_use_PrivateKey("/etc/nginx/tls/privkey.pem") failed (SSL: error:05800074:x509 certificate routines::key values mismatch)',
      'nginx: configuration file /etc/nginx/nginx.conf test failed'] },
  { uses: ['web.certfile'], test: is('web.certfile', 'fullchain.pem'),
    why: 'nginx sends only the shop\'s certificate. The client does not have the intermediate that issued it, so curl cannot build a chain to Example Root R1. Some browsers fetch or remember a missing intermediate, so a site can look fine in one browser and fail in curl.',
    err: NO_ISSUER },
];
const ROOT_RULES = [
  { uses: ['inter.issuer'], test: (get) => get('inter.issuer') !== 'Example Root R2',
    why: 'Example Root R2 signed this copy of R3, and the client does not have R2, so curl cannot reach a root it trusts. Send the copy signed by Example Root R1.',
    err: NO_ISSUER },
  { uses: ['inter.issuer'], test: (get) => get('inter.issuer') !== 'Example Issuing CA R3',
    why: 'This copy of R3 signs itself, so it acts as a root, and the client does not trust it. Send the copy signed by Example Root R1, a root the client has.',
    err: 'curl: (60) SSL certificate problem: self-signed certificate in certificate chain' },
];
const LEAF_RULES = [
  { uses: ['leaf.notafter'], test: is('leaf.notafter', 'Mar 13 23:59:59 2027 GMT'),
    why: 'The certificate ran out on 30 November 2026, and today is 15 December 2026. curl checks the chain and its dates before the name, so an expired certificate stops here whatever name it carries. Install the renewed certificate.',
    err: 'curl: (60) SSL certificate problem: certificate has expired' },
  { uses: ['leaf.san'], test: (get) => certCovers(get('leaf.san'), HOST),
    why: (get) => `No subject alternative name in the certificate matches ${HOST}. Its only SAN is ${get('leaf.san')}, and curl ignores the CN, ${HOST}, because a SAN is present.${
      get('leaf.san').startsWith('*.') ? ` A wildcard covers exactly one label below ${HOST}, not ${HOST} itself.` : ''}`,
    err: `curl: (60) SSL: no alternative certificate subject name matches target hostname '${HOST}'` },
];

const clientPart = { id: 'client', kind: 'Terminal', name: 'client', lang: 'Shell', x: 1, y: 1, fixed: true, outside: true,
  yaml: `# A client on the internet. Its trust store\n# holds Example Root R1.\n$ ${SHOP_CURL}`, options: {} };
const rootPart = { id: 'root', kind: 'Certificate', name: 'Example Root R1', lang: 'openssl x509', x: 1, y: 2, fixed: true, outside: true,
  yaml: '# In the client\'s trust store. A root\n# signs itself.\nsubject=CN=Example Root R1\nissuer=CN=Example Root R1', options: {} };
const keyPart = { id: 'key', kind: 'Key', name: 'privkey.pem', lang: 'Description', x: 2, y: 2, fixed: true,
  yaml: '# The private key that matches the\n# shop\'s certificate, cert.pem.', options: {} };
const interYaml = '# chain.pem: the intermediate.\nsubject=CN=Example Issuing CA R3\nissuer=CN={{issuer}}';

// ---------- Stages 6 and 7: payments and orders ----------

const PAY_CURL = (cert) => `curl -sS ${cert ? `--cert orders.crt --key {{orders.key}} \\\n  ` : ''}--cacert {{orders.trust}} -o /dev/null \\\n  -w '%{http_code}\\n' https://${PAY}/`;
const PAY_VERSION = 'Every line here comes from OpenSSL 4.1.1, nginx 1.31.11 and curl 8.24.0 built on it. After a certificate error curl also prints a link to its documentation and a short paragraph; they are left out here.';
const PAY_SERVER = '  ssl_certificate     /etc/nginx/tls/payments.crt;\n  ssl_certificate_key /etc/nginx/tls/payments.key;';
const ROLES = 'You run the openssl line at the CA, the nginx lines on payments and the curl lines on orders.';
const CA_PARTS = [
  { id: 'cca', kind: 'Certificate', name: 'Example Clients CA', lang: 'openssl x509', x: 2, y: 2, fixed: true,
    yaml: '# clients-ca.pem. Signs client\n# certificates only.\nsubject=CN=Example Clients CA\nissuer=CN=Example Clients CA', options: {} },
  { id: 'sca', kind: 'Certificate', name: 'Example Services CA', lang: 'openssl x509', x: 3, y: 2, fixed: true,
    yaml: '# services-ca.pem. Signs server\n# certificates only.\nsubject=CN=Example Services CA\nissuer=CN=Example Services CA', options: {} },
];
const PCERT_YAML = '# payments.ext: what Example Services CA\n# writes into payments.crt when it signs it.\nbasicConstraints = CA:FALSE\nkeyUsage = critical, digitalSignature\nextendedKeyUsage = {{eku}}\nsubjectAltName = DNS:{{san}}';

const SRVTRUST_RULE = { uses: ['orders.trust'], test: is('orders.trust', 'services-ca.pem'),
  why: 'orders trusts only Example Clients CA, and Example Services CA signed payments.crt, so curl cannot reach a CA it trusts. To check a server, trust the CA that signs servers.',
  err: NO_ISSUER };
const SERVE_RULE = { uses: ['pcert.eku'], test: is('pcert.eku', 'serverAuth'),
  why: 'payments.crt allows only clientAuth, and a client checking a server requires serverAuth, so curl rejects the certificate even though a CA it trusts signed it. Sign server certificates with serverAuth.',
  err: 'curl: (60) SSL certificate problem: unsuitable certificate purpose' };

const WRONG_CA = 'payments trusts only Example Services CA for client certificates, and Example Clients CA signed orders.crt, so nginx cannot verify orders.crt and answers 400, The SSL certificate error. At the info log level, its error log shows client SSL certificate verify error: (21:unable to verify the first certificate). Trust the CA that signs clients.';
const OPTIONAL = 'With optional, nginx asks for a client certificate but lets a caller that sends none through, so the second call, with no certificate, gets 200.';
const CLITRUST_RULES = [
  { uses: ['pay.verify'], test: (get) => get('pay.verify') !== 'off',
    why: 'With off, nginx never asks for a client certificate, so both calls get 200: orders, and the caller with no certificate. Any caller that reaches the port gets in. Use on.',
    err: ['200', '200'] },
  { uses: ['pay.clientca', 'pay.verify'], test: (get) => !(get('pay.clientca') === 'services-ca.pem' && get('pay.verify') === 'on'),
    why: WRONG_CA, err: ['400', '400'] },
  { uses: ['pay.clientca', 'pay.verify'], test: (get) => !(get('pay.clientca') === 'services-ca.pem' && get('pay.verify') === 'optional'),
    why: `${WRONG_CA} ${OPTIONAL} Use on.`, err: ['400', '200'] },
  { uses: ['pay.verify', 'ocert.eku'], test: (get) => !(get('pay.verify') === 'optional' && get('ocert.eku') === 'clientAuth'),
    why: `${OPTIONAL} orders gets 200 as well, so the run looks healthy while anyone can call payments. Use on.`, err: ['200', '200'] },
  { uses: ['pay.verify', 'ocert.eku'], test: is('pay.verify', 'on'),
    why: `${OPTIONAL} orders gets 400 for another reason: orders.crt does not allow clientAuth. Use on.`, err: ['400', '200'] },
];
const PRESENT_RULE = { uses: ['ocert.eku', 'pay.verify', 'pay.clientca'], test: is('ocert.eku', 'clientAuth'),
  why: (get) => `orders.crt allows only ${get('ocert.eku')}, and a server checking a client requires clientAuth. ${
    get('pay.verify') === 'off' ? 'payments does not ask for client certificates yet, so nothing checks it today; the moment you turn the check on, nginx turns it away.'
      : get('pay.clientca') !== 'clients-ca.pem' ? 'Even a payments that trusts Example Clients CA turns it away.'
        : 'nginx answers 400, The SSL certificate error. At the info log level, its error log shows client SSL certificate verify error: (26:unsuitable certificate purpose).'}`,
  err: ['400', '400'] };

export const SCENARIOS = [
  {
    key: 'checksum',
    title: 'Check a Download Against Its Checksum',
    goal: 'Prove the archive you downloaded is the exact file the project released.',
    story: 'A hash function turns any file into a short fixed-size digest, and changing one bit of the file changes the digest completely. The project publishes the SHA-256 digest of every file it releases in a list called SHA256SUMS. You hash your copy with the same algorithm and compare it with the list\'s line for the same file.',
    facts: [`You downloaded ${ARCHIVE} from mirror.example.net, a fast mirror: a copy of the release files that a third party runs.`,
      'The project publishes SHA256SUMS on its own site, https://example.com/tool/1.4.0/.',
      'A digest is printed in hex, the digits 0 to 9 and the letters a to f. A SHA-256 digest is 64 hex characters; MD5 prints 32, SHA-1 40 and SHA-512 128.',
      'curl -fsSLO downloads a file and saves it under its own name; it prints nothing when it works. grep prints the lines of a file that contain a word.',
      'Your laptop runs Linux on amd64.',
      'Every line here comes from GNU coreutils 9.11 and curl 8.24.0.'],
    success: 'The digest sha256sum prints matches the project\'s line for the archive, so your copy is the file the list describes. A digest proves the file is unchanged, not who wrote the list; the next stage proves that. Next time, sha256sum --ignore-missing -c SHA256SUMS does the comparison for you and prints the file name followed by OK.',
    learn: [DOCS.crypto],
    verb: 'Check Download',
    output: 'Terminal',
    zone: 'Your Laptop',
    parts: [
      { id: 'term', kind: 'Terminal', name: 'your laptop', lang: 'Shell', x: 1, y: 1, fixed: true,
        yaml: '# In ~/Downloads on your Linux laptop.\n$ curl -fsSLO {{source}}/tool/1.4.0/SHA256SUMS\n$ {{tool}} {{file}}\n$ grep linux-amd64 SHA256SUMS',
        options: { source: ['https://example.com', 'http://example.com', 'https://mirror.example.net'],
          tool: ['sha256sum', 'md5sum', 'sha1sum', 'sha512sum'], file: [ARCHIVE, MAC_ARCHIVE, 'SHA256SUMS'] } },
      { id: 'dl', kind: 'File', name: ARCHIVE, lang: 'Description', x: 2, y: 1,
        yaml: `# The archive you downloaded, 8.4 MB.\n${ARCHIVE}\n# From https://mirror.example.net/tool/1.4.0/`, options: {} },
      { id: 'site', kind: 'Release Page', name: 'example.com', icon: 'globe', lang: 'SHA256SUMS', x: 3, y: 1, fixed: true, outside: true,
        yaml: `# https://example.com/tool/1.4.0/SHA256SUMS\n# Digests shortened here. Each line in the\n# file holds 64 hex characters.\n${SUMS}`, options: {} },
    ],
    links: [
      { id: 'l_list', from: 'term', to: 'site', label: 'fetches list',
        ok: 'curl fetches SHA256SUMS over HTTPS from the project\'s own site.',
        rules: [
          { uses: ['term.source'], test: is('term.source', 'https://example.com'),
            why: (get) => (get('term.source') === 'http://example.com'
              ? 'Plain HTTP has no encryption and no check of the server. Anyone on the network path can change the list on the way, and curl cannot tell: it prints nothing either way. Fetch it over https://.'
              : 'The list comes from the same mirror as the archive. Whoever controls the mirror can replace the archive and its digest together, and the two still match. Fetch the list from the project\'s own site.') },
        ] },
      { id: 'l_hash', from: 'term', to: 'dl', label: 'hashes',
        ok: 'The command reads the archive you downloaded.', rules: HASH_RULES },
      { id: 'l_match', from: 'dl', to: 'site', label: 'matches',
        ok: 'The SHA-256 digest of the archive matches the project\'s line for it.', rules: TOOL_RULES },
    ],
    route: ['l_list', 'l_hash', 'l_match'],
    solution: { 'term.source': 'https://example.com', 'term.tool': 'sha256sum', 'term.file': ARCHIVE },
    command: 'curl -fsSLO {{term.source}}/tool/1.4.0/SHA256SUMS\n{{term.tool}} {{term.file}}\ngrep linux-amd64 SHA256SUMS',
    stdout: [LINUX_SHA256, LINUX_SHA256],
  },
  {
    key: 'signature',
    title: 'Sign the Release and Verify It',
    goal: 'Prove SHA256SUMS came from the project before you trust any digest in it.',
    story: 'HTTPS proves which server sent the list, not who wrote it. An attacker who breaks into the release site can change an archive and its digest together. So the release job signs SHA256SUMS with a private key only it holds, and anyone checks the signature with the matching public key, published long before. You set this up: make the public key, sign this release, and check it as a user would.',
    facts: ['release.key is an Ed25519 private key, made with openssl genpkey. Ed25519 is a modern signature algorithm. Only the release job has release.key.',
      'openssl pkey reads a key and writes it out again: -pubout writes only the public half, -text adds a readable dump, and -noout writes no key. release.pub is the file the project publishes in its README.',
      'A user\'s laptop has release.pub, copied from the README a year ago, and not release.key.',
      'In openssl pkeyutl, -inkey names the key, -in the signed file and -sigfile the signature; -pubin says the key is a public key. -rawin says -in is the whole file, not a digest of it: Ed25519 always signs the whole file. Current OpenSSL assumes -rawin for Ed25519, and writing it out does no harm.',
      'The job signs one file, and one signature should cover every archive in the release.',
      'You run the first two lines in the release job and the last on a user\'s laptop. Every line here comes from OpenSSL 4.1.1. OpenSSL 3.5 words the release.pub error as Could not find private key.'],
    success: 'The signature checks out: SHA256SUMS is exactly the list the release job signed, so its digests can vouch for the archives.',
    learn: [DOCS.crypto, DOCS.cosign],
    verb: 'Verify Signature',
    output: 'Terminal',
    zone: '',
    parts: [
      { id: 'ci', kind: 'Pipeline', name: 'release job', lang: 'Shell', x: 1, y: 1, fixed: true,
        yaml: '# The release job, after it builds the archives.\n$ sha256sum *.tar.gz > SHA256SUMS\n$ openssl pkeyutl -sign -rawin \\\n    -inkey {{signkey}} \\\n    -in {{signin}} \\\n    -out SHA256SUMS.sig',
        options: { signkey: ['release.key', 'release.pub'], signin: ['SHA256SUMS', ARCHIVE] } },
      { id: 'key', kind: 'Key', name: 'release.key', lang: 'Shell', x: 1, y: 2,
        yaml: '# Made once. Only the release job can read it.\n$ openssl genpkey -algorithm ED25519 \\\n    -out release.key', options: {} },
      { id: 'pub', kind: 'Key', name: 'release.pub', lang: 'Shell', x: 2, y: 2,
        yaml: '# Made from the private key, then\n# published in the project\'s README.\n$ openssl pkey -in release.key \\\n    {{flag}} -out release.pub',
        options: { flag: ['-pubout', '-text', '-noout'] } },
      { id: 'sums', kind: 'File', name: 'SHA256SUMS', lang: 'SHA256SUMS', x: 2, y: 1, fixed: true,
        yaml: `# The checksum list from the last stage.\n${SUMS}`, options: {} },
      { id: 'sig', kind: 'File', name: 'SHA256SUMS.sig', lang: 'Description', x: 3, y: 1, fixed: true,
        yaml: '# The signature the release job writes.\n# An Ed25519 signature is 64 bytes.\n# It travels next to SHA256SUMS.', options: {} },
      { id: 'term', kind: 'Terminal', name: 'a user\'s laptop', lang: 'Shell', x: 4, y: 1, fixed: true,
        yaml: '# On a user\'s laptop, next to the download.\n$ openssl pkeyutl -verify -rawin -pubin \\\n    -inkey {{verkey}} \\\n    -in {{verin}} \\\n    -sigfile SHA256SUMS.sig',
        options: { verkey: ['release.pub', 'release.key'], verin: ['SHA256SUMS', 'SHA256SUMS.sig'] } },
    ],
    links: [
      { id: 'l_pub', from: 'key', to: 'pub', label: 'public half', kind: 'ref',
        ok: 'release.pub holds only the public key, so publishing it is safe.', rules: PUB_RULES },
      { id: 'l_key', from: 'ci', to: 'key', label: 'signs with', kind: 'ref',
        ok: 'The release job signs with the private key.', rules: SIGNKEY_RULES },
      { id: 'l_sign', from: 'ci', to: 'sig', label: 'writes', needs: ['sums'],
        ok: 'The job signs SHA256SUMS and writes the signature to SHA256SUMS.sig.', rules: SIGNIN_RULES },
      { id: 'l_trust', from: 'term', to: 'pub', label: 'verifies with', kind: 'ref',
        ok: 'The user verifies with the public key from the README.',
        rules: [
          { uses: ['term.verkey'], test: is('term.verkey', 'release.pub'),
            why: 'release.key is not on the laptop, so openssl cannot open it and stops. Only the signer ever holds the private key: anyone who has it can sign a fake release. Verify with release.pub.',
            err: ['Could not open file or uri for loading private key of public key from release.key: No such file or directory', LOAD_FAIL] },
        ] },
      { id: 'l_check', from: 'term', to: 'sig', label: 'checks', needs: ['sums'],
        ok: 'The signature matches SHA256SUMS and the public key.',
        rules: [
          { uses: ['term.verin'], test: is('term.verin', 'SHA256SUMS'),
            why: 'The signature covers SHA256SUMS, and you passed the signature file itself as the data, so the check fails. -in takes the signed file; -sigfile takes the signature.',
            err: VERIFY_FAIL },
        ] },
    ],
    route: ['l_pub', 'l_key', 'l_sign', 'l_trust', 'l_check'],
    solution: { 'ci.signkey': 'release.key', 'ci.signin': 'SHA256SUMS', 'pub.flag': '-pubout', 'term.verkey': 'release.pub', 'term.verin': 'SHA256SUMS' },
    command: 'openssl pkey -in release.key {{pub.flag}} -out release.pub\nopenssl pkeyutl -sign -rawin -inkey {{ci.signkey}} \\\n  -in {{ci.signin}} -out SHA256SUMS.sig\nopenssl pkeyutl -verify -rawin -pubin -inkey {{term.verkey}} \\\n  -in {{term.verin}} -sigfile SHA256SUMS.sig',
    stdout: ['Signature Verified Successfully'],
  },
  {
    key: 'encryption',
    title: 'Encrypt a Secret Only the Server Can Read',
    goal: 'The app server decrypts the database password you send it, and nobody else can.',
    story: 'Signing proves who wrote a file. Encryption decides who can read it. You encrypt to the reader\'s public key, and only the matching private key opens the file; the scrambled result is called ciphertext. The app server made its own key pair: the private half stays on the server, and only the public half travels to you.',
    facts: ['age, a small file encryption tool, calls a public key a recipient and a private key an identity. -R names a file of recipients to encrypt to; -i names an identity file to decrypt with.',
      'On the app server, age-keygen wrote /srv/app/server.agekey, the server\'s identity, readable only by deploy, the account the app runs as. age-keygen -y wrote the matching recipient to /srv/app/server.pub.',
      'age 1.4 makes a post-quantum key pair by default, one meant to resist future quantum computers, so a recipient starts age1pq1 and runs to about 2,000 characters.',
      'Your laptop has its own identity, laptop.agekey, and its recipient, laptop.pub. They are for files people send to you.',
      'scp copies files over SSH, and ssh app runs one command on the server; both log in as deploy. cut -d= -f1 prints only the name before each = sign, so the check shows the variable name and never the password.',
      'Every line here comes from age 1.4.0. age also prints a line asking you to report unhelpful errors; it is left out here.'],
    success: 'The server decrypts DB_PASSWORD, and the app reads it at start. Anyone who copies secret.env.age sees only ciphertext, because only server.agekey opens it, and server.agekey never left the server.',
    learn: [DOCS.crypto, DOCS.secrets],
    verb: 'Encrypt and Send',
    output: 'Terminal',
    zone: 'App Server',
    parts: [
      { id: 'term', kind: 'Terminal', name: 'your laptop', lang: 'Shell', x: 1, y: 1, fixed: true, outside: true,
        yaml: '# Copy the server\'s recipient, encrypt the\n# password to it, then send the ciphertext.\n$ scp app:/srv/app/{{share}} .\n$ age -R {{recipient}} \\\n    -o secret.env.age secret.env\n$ scp secret.env.age app:/srv/app/',
        options: { share: ['server.pub', 'server.agekey'], recipient: ['server.pub', 'laptop.pub', 'laptop.agekey'] } },
      { id: 'lkey', kind: 'Key', name: 'laptop.agekey', lang: 'Description', x: 1, y: 2, fixed: true, outside: true,
        yaml: '# Your own identity, a private key.\n# It opens files encrypted to laptop.pub.\n# It stays on your laptop.', options: {} },
      { id: 'spub', kind: 'Key', name: 'server.pub', lang: 'age recipient', x: 2, y: 2, outside: true,
        yaml: '# The server\'s recipient, its public key,\n# shortened here: it runs to about 2,000\n# characters.\nage1pq1...', options: {} },
      { id: 'file', kind: 'File', name: 'secret.env.age', lang: 'Description', x: 3, y: 1, fixed: true, outside: true,
        yaml: '# Ciphertext. Safe to copy over any\n# network: without the right identity\n# nobody can read it.', options: {} },
      { id: 'srv', kind: 'Server', name: 'app', lang: 'Shell', x: 4, y: 1, fixed: true,
        yaml: '# When the app starts, it decrypts its\n# secret into memory-backed /run.\n$ age -d -i /srv/app/{{identity}} \\\n    -o /run/app/secret.env \\\n    /srv/app/secret.env.age',
        options: { identity: ['server.agekey', 'server.pub'] } },
      { id: 'skey', kind: 'Key', name: 'server.agekey', lang: 'Shell', x: 4, y: 2,
        yaml: '# Made on the server, as deploy, in /srv/app.\n$ age-keygen -o server.agekey\n$ age-keygen -y server.agekey > server.pub\n# age-keygen makes server.agekey mode 600.', options: {} },
    ],
    links: [
      { id: 'l_pair', from: 'skey', to: 'spub', label: 'public half', kind: 'ref',
        ok: 'server.pub is the public half of server.agekey, written by age-keygen -y.', rules: [] },
      { id: 'l_fetch', from: 'term', to: 'spub', label: 'copies',
        ok: 'Only the public half, server.pub, leaves the server.', rules: SHARE_RULES },
      { id: 'l_enc', from: 'term', to: 'file', label: 'encrypts', needs: ['spub'],
        ok: 'age encrypts the file to the server\'s recipient.', rules: ENC_RULES },
      { id: 'l_dec', from: 'file', to: 'srv', label: 'decrypts', needs: ['skey'],
        ok: 'The server opens the file with its own identity.',
        rules: [
          { uses: ['srv.identity'], test: is('srv.identity', 'server.agekey'),
            why: 'age refuses to decrypt. -i takes an identity, and server.pub holds a recipient, a public key. Only the identity that matches the recipient can decrypt.',
            err: 'age: error: reading "/srv/app/server.pub": failed to read "/srv/app/server.pub": error at line 1: apparent recipient found in identities file' },
        ] },
    ],
    route: ['l_fetch', 'l_enc', 'l_dec'],
    solution: { 'term.share': 'server.pub', 'term.recipient': 'server.pub', 'srv.identity': 'server.agekey' },
    command: 'scp app:/srv/app/{{term.share}} .\nage -R {{term.recipient}} -o secret.env.age secret.env\nscp secret.env.age app:/srv/app/\nssh app age -d -i /srv/app/{{srv.identity}} \\\n  /srv/app/secret.env.age | cut -d= -f1',
    stdout: ['DB_PASSWORD'],
  },
  {
    key: 'chain',
    title: 'Send the Chain the Client Can Trust',
    goal: `curl opens https://${HOST}/ with no certificate error.`,
    story: 'A certificate binds a name to a public key, and a certificate authority (CA) signs it. A client does not trust your certificate directly. It trusts a few root CAs, kept in its trust store, and the server must send every certificate between its own and a root: here one intermediate, a CA that a root signed. The client then checks each signature up the chain.',
    facts: ['TLS, the protocol under HTTPS, checks certificates in its handshake, before any request is sent.',
      'nginx, the web server, sends the certificates in the file ssl_certificate names, in order, and needs the first one to match ssl_certificate_key.',
      'The client trusts one root, Example Root R1. It does not have Example Root R2, a newer root.',
      'Example Issuing CA R3 signed the shop\'s certificate. The CA offers three copies of the R3 certificate with the same name and public key: one signed by R1, one signed by R2, and one R3 signed itself. Two roots signing one intermediate is called cross-signing.',
      'cert.pem holds the shop\'s certificate, chain.pem holds the intermediate, and fullchain.pem holds cert.pem followed by chain.pem.',
      'nginx -t loads every file the config names and reports the first error; nginx -s reload makes the running nginx read its config again. With &&, the reload runs only when the test passes. curl -w \'%{http_code}\\n\' prints the HTTP status code.',
      `You run the nginx line on the web server and the curl line on the client. ${SHOP_VERSION}`],
    success: `The handshake succeeds and nginx answers 200. curl checked the chain from ${HOST} through R3 to Example Root R1.`,
    learn: [DOCS.tls, DOCS.nginx],
    verb: 'Open Connection',
    output: 'curl Output',
    zone: 'Web Server',
    parts: [
      clientPart, rootPart,
      { id: 'web', kind: 'Server', name: 'nginx', lang: 'nginx.conf', x: 2, y: 1, fixed: true, yaml: WEB('{{certfile}}'),
        options: { certfile: ['fullchain.pem', 'cert.pem', 'chain.pem'] } },
      keyPart,
      { id: 'leaf', kind: 'Certificate', name: HOST, lang: 'openssl x509', x: 3, y: 1,
        yaml: `$ openssl x509 -in cert.pem -noout \\\n    -subject -issuer\nsubject=CN=${HOST}\nissuer=CN=Example Issuing CA R3`, options: {} },
      { id: 'inter', kind: 'Certificate', name: 'Example Issuing CA R3', lang: 'openssl x509', x: 4, y: 1, yaml: interYaml,
        options: { issuer: ['Example Root R1', 'Example Root R2', 'Example Issuing CA R3'] } },
    ],
    links: [
      { id: 'l_https', from: 'client', to: 'web', label: 'https', ok: 'curl connects to nginx on port 443.', rules: [] },
      { id: 'l_send', from: 'web', to: 'inter', label: 'sends chain', needs: ['leaf', 'key'],
        ok: 'nginx starts and sends the shop\'s certificate followed by the intermediate.', rules: SEND_RULES },
      { id: 'l_root', from: 'inter', to: 'root', label: 'signed by', kind: 'ref',
        ok: 'The intermediate is signed by Example Root R1, which the client trusts.', rules: ROOT_RULES },
    ],
    route: ['l_https', 'l_send', 'l_root'],
    solution: { 'web.certfile': 'fullchain.pem', 'inter.issuer': 'Example Root R1' },
    command: `${RELOAD}\n${SHOP_CURL}`,
    stdout: [...NGINX_OK, '200'],
  },
  {
    key: 'leaf',
    title: 'Install a Certificate That Is Current and Names the Site',
    goal: `curl opens https://${HOST}/ again after you install the renewed certificate.`,
    story: 'The chain from the last stage is in place. The client also checks the shop\'s own certificate: its dates, which run from notBefore to notAfter, and its name. The old certificate ran out, and the CA issued a renewal. You read cert.pem before you install it: the dates and the name it shows must be the ones the client will accept.',
    facts: ['Today is 15 December 2026.',
      `Clients match the host name against the subject alternative names (SAN), the list of names in the certificate, and ignore the common name (CN) in the subject when a SAN is present. Every copy here has the CN ${HOST}.`,
      `A wildcard name covers exactly one label: *.${HOST} covers a.${HOST}, not ${HOST} itself.`,
      'fullchain.pem is cert.pem followed by chain.pem, so after a renewal you build it again. sudo tee writes a file only root may change.',
      `You run the nginx lines on the web server and the curl line on the client. ${SHOP_VERSION}`],
    success: `The handshake succeeds and nginx answers 200. curl checked the chain from ${HOST} through R3 to Example Root R1, the dates and the name.`,
    learn: [DOCS.tls, DOCS.nginx],
    verb: 'Open Connection',
    output: 'curl Output',
    zone: 'Web Server',
    parts: [
      clientPart, rootPart,
      { id: 'web', kind: 'Server', name: 'nginx', lang: 'nginx.conf', x: 2, y: 1, fixed: true, yaml: WEB('{{certfile}}'),
        given: { certfile: 'fullchain.pem' }, options: {} },
      keyPart,
      { id: 'leaf', kind: 'Certificate', name: HOST, lang: 'openssl x509', x: 3, y: 1,
        yaml: '$ openssl x509 -in cert.pem -noout \\\n    -enddate -ext subjectAltName\nnotAfter={{notafter}}\nX509v3 Subject Alternative Name:\n    DNS:{{san}}',
        options: { notafter: ['Mar 13 23:59:59 2027 GMT', 'Nov 30 23:59:59 2026 GMT'], san: [HOST, 'www.example.com', 'example.com', `*.${HOST}`] } },
      { id: 'inter', kind: 'Certificate', name: 'Example Issuing CA R3', lang: 'openssl x509', x: 4, y: 1, fixed: true, yaml: interYaml,
        given: { issuer: 'Example Root R1' }, options: {} },
    ],
    links: [
      { id: 'l_https', from: 'client', to: 'web', label: 'https', ok: 'curl connects to nginx on port 443.', rules: [] },
      { id: 'l_send', from: 'web', to: 'inter', label: 'sends chain', needs: ['leaf', 'key'],
        ok: 'nginx starts and sends the shop\'s certificate followed by the intermediate.', rules: SEND_RULES },
      { id: 'l_root', from: 'inter', to: 'root', label: 'signed by', kind: 'ref',
        ok: 'The intermediate is signed by Example Root R1, which the client trusts.', rules: ROOT_RULES },
      { id: 'l_leaf', from: 'client', to: 'leaf', label: 'checks', kind: 'ref', needs: ['web'],
        ok: `The certificate is inside its dates and names ${HOST}.`, rules: LEAF_RULES },
    ],
    route: ['l_https', 'l_send', 'l_root', 'l_leaf'],
    solution: { 'leaf.notafter': 'Mar 13 23:59:59 2027 GMT', 'leaf.san': HOST },
    command: `cd /etc/nginx/tls\ncat cert.pem chain.pem | sudo tee fullchain.pem > /dev/null\n${RELOAD}\n${SHOP_CURL}`,
    stdout: [...NGINX_OK, '200'],
  },
  {
    key: 'private_ca',
    title: 'Trust the Private CA That Signs Servers',
    goal: 'orders calls payments over HTTPS and checks that it really reached payments.',
    story: 'Inside your network, services use a private CA, one the team runs itself, instead of a public one. Two private CAs split the work: Example Services CA signs server certificates and Example Clients CA signs client certificates. The extended key usage (EKU) in each certificate says which job it may do. First, orders must check the certificate payments shows.',
    facts: ['Example Services CA, in services-ca.pem, signs server certificates. Example Clients CA, in clients-ca.pem, signs client certificates. Each is a root: it signs itself.',
      'curl --cacert names the file of CAs curl trusts for this call, in place of the system trust store.',
      'A server certificate needs the EKU serverAuth. A client certificate needs clientAuth.',
      'payments.ext lists what the CA writes into payments.crt when openssl x509 -req signs payments.csr, the request that holds payments\' public key.',
      `${PAY} resolves to payments, and payments.crt names it in its SAN, the name check from the last stage.`,
      `${ROLES} ${PAY_VERSION}`],
    success: 'nginx answers 200. orders trusted payments.crt through Example Services CA, and the certificate allows serverAuth.',
    learn: [DOCS.mtls, DOCS.tls],
    verb: 'Call Payments',
    output: 'curl Output',
    zone: '',
    parts: [
      { id: 'orders', kind: 'Pod', name: 'orders', lang: 'Shell', x: 1, y: 1, fixed: true,
        yaml: `# orders calls payments and checks the\n# server's certificate.\n$ curl -sS --cacert {{trust}} -o /dev/null \\\n    -w '%{http_code}\\n' \\\n    https://${PAY}/`,
        options: { trust: ['services-ca.pem', 'clients-ca.pem'] } },
      ...CA_PARTS,
      { id: 'pay', kind: 'Server', name: 'payments', lang: 'nginx.conf', x: 4, y: 1, fixed: true,
        yaml: `server {\n  listen 443 ssl;\n  server_name ${PAY};\n${PAY_SERVER}\n}`, options: {} },
      { id: 'pcert', kind: 'Certificate', name: 'payments.crt', lang: 'OpenSSL extensions', x: 4, y: 2, yaml: PCERT_YAML,
        given: { san: PAY }, options: { eku: ['serverAuth', 'clientAuth'] } },
    ],
    links: [
      { id: 'l_call', from: 'orders', to: 'pay', label: 'https', ok: 'curl connects to payments on port 443.', rules: [] },
      { id: 'l_srvtrust', from: 'orders', to: 'sca', label: 'trusts', kind: 'ref', needs: ['pcert'],
        ok: 'orders trusts Example Services CA, which signed payments.crt.', rules: [SRVTRUST_RULE] },
      { id: 'l_serve', from: 'pay', to: 'pcert', label: 'presents', kind: 'ref',
        ok: 'payments presents payments.crt, which allows serverAuth.', rules: [SERVE_RULE] },
    ],
    route: ['l_call', 'l_srvtrust', 'l_serve'],
    solution: { 'orders.trust': 'services-ca.pem', 'pcert.eku': 'serverAuth' },
    command: `openssl x509 -req -in payments.csr -CA services-ca.pem \\\n  -CAkey services-ca.key -extfile payments.ext -days 90 \\\n  -out payments.crt\n${RELOAD}\n${PAY_CURL(false)}`,
    stdout: ['Certificate request self-signature ok', `subject=CN=${PAY}`, ...NGINX_OK, '200'],
  },
  {
    key: 'mtls',
    title: 'Make Payments Check Who Calls It',
    goal: 'orders calls payments over mutual TLS, and payments turns away any caller without a valid client certificate.',
    story: 'In ordinary TLS only the server shows a certificate. In mutual TLS (mTLS) the client shows one too, and the server checks it against the CA it trusts for clients. orders already checks payments, as in the last stage. Now payments must check orders, and a caller with no certificate must not get in.',
    facts: ['orders holds orders.key and orders.crt, which Example Clients CA signs from orders.ext. payments.key belongs to payments; orders does not have it.',
      'ssl_client_certificate names the CAs nginx trusts for client certificates. ssl_verify_client on demands a valid client certificate; optional asks for one but lets a caller that sends none through; off never asks.',
      'nginx turns away a bad or missing client certificate with an HTTP 400 page, not a failed handshake, so curl prints 400.',
      'The second curl call sends no certificate, as a stranger would. payments must answer it with 400.',
      'A server certificate needs the EKU serverAuth. A client certificate needs clientAuth.',
      `${ROLES} ${PAY_VERSION}`],
    success: 'orders gets 200 and the caller with no certificate gets 400. Each side checked the other: orders trusted payments.crt through Example Services CA, and payments trusted orders.crt through Example Clients CA. The certificate proves who orders is; what orders may do is a separate decision.',
    learn: [DOCS.mtls, DOCS.tls],
    verb: 'Call Payments',
    output: 'curl Output',
    zone: '',
    parts: [
      { id: 'orders', kind: 'Pod', name: 'orders', lang: 'Shell', x: 1, y: 1, fixed: true,
        yaml: `# orders calls payments with its own\n# certificate and checks the server's.\n$ curl -sS --cert orders.crt \\\n    --key {{key}} \\\n    --cacert {{trust}} -o /dev/null \\\n    -w '%{http_code}\\n' \\\n    https://${PAY}/`,
        given: { trust: 'services-ca.pem' }, options: { key: ['orders.key', 'payments.key'] } },
      { id: 'ocert', kind: 'Certificate', name: 'orders.crt', lang: 'OpenSSL extensions', x: 1, y: 2,
        yaml: '# orders.ext: what Example Clients CA\n# writes into orders.crt when it signs it.\nbasicConstraints = CA:FALSE\nkeyUsage = critical, digitalSignature\nextendedKeyUsage = {{eku}}\nsubjectAltName = DNS:orders.example.com',
        options: { eku: ['clientAuth', 'serverAuth', 'codeSigning'] } },
      ...CA_PARTS,
      { id: 'pay', kind: 'Server', name: 'payments', lang: 'nginx.conf', x: 4, y: 1, fixed: true,
        yaml: `server {\n  listen 443 ssl;\n  server_name ${PAY};\n${PAY_SERVER}\n  ssl_client_certificate /etc/nginx/tls/{{clientca}};\n  ssl_verify_client {{verify}};\n}`,
        options: { clientca: ['clients-ca.pem', 'services-ca.pem'], verify: ['on', 'optional', 'off'] } },
      { id: 'pcert', kind: 'Certificate', name: 'payments.crt', lang: 'OpenSSL extensions', x: 4, y: 2, fixed: true, yaml: PCERT_YAML,
        given: { eku: 'serverAuth', san: PAY }, options: {} },
    ],
    links: [
      { id: 'l_call', from: 'orders', to: 'pay', label: 'mutual TLS',
        ok: 'curl loads orders.crt with its own key and connects to payments.',
        rules: [
          { uses: ['orders.key'], test: is('orders.key', 'orders.key'),
            why: 'The first curl stops and sends no request: it cannot load payments.key as the key for orders.crt. orders has no payments.key, and even a copy would not match orders.crt, because a certificate works only with its own private key: in the lab, a copy failed the same way. Never copy one service\'s private key to another machine.',
            err: 'curl: (43) unable to set private key file: \'payments.key\' type PEM' },
        ] },
      { id: 'l_srvtrust', from: 'orders', to: 'sca', label: 'trusts', kind: 'ref', needs: ['pcert'],
        ok: 'orders trusts Example Services CA, which signed payments.crt.', rules: [SRVTRUST_RULE] },
      { id: 'l_serve', from: 'pay', to: 'pcert', label: 'presents', kind: 'ref',
        ok: 'payments presents payments.crt, which allows serverAuth.', rules: [SERVE_RULE] },
      { id: 'l_clitrust', from: 'pay', to: 'cca', label: 'trusts', kind: 'ref', needs: ['ocert'],
        ok: 'payments demands a client certificate and trusts Example Clients CA, which signed orders.crt.', rules: CLITRUST_RULES },
      { id: 'l_present', from: 'orders', to: 'ocert', label: 'presents', kind: 'ref',
        ok: 'orders presents orders.crt, which allows clientAuth.', rules: [PRESENT_RULE] },
    ],
    route: ['l_call', 'l_srvtrust', 'l_serve', 'l_clitrust', 'l_present'],
    solution: { 'orders.key': 'orders.key', 'ocert.eku': 'clientAuth', 'pay.clientca': 'clients-ca.pem', 'pay.verify': 'on' },
    command: `openssl x509 -req -in orders.csr -CA clients-ca.pem \\\n  -CAkey clients-ca.key -extfile orders.ext -days 90 \\\n  -out orders.crt\n${RELOAD}\n${PAY_CURL(true)}\ncurl -sS --cacert {{orders.trust}} -o /dev/null \\\n  -w '%{http_code}\\n' https://${PAY}/`,
    stdout: ['Certificate request self-signature ok', 'subject=CN=orders.example.com', ...NGINX_OK, '200', '400'],
  },
];

// The pack the Builder pages read. Every file in this folder exports one.
// It does not grow: see the note at the top of this file.
export const PACK = {
  key: 'crypto',
  order: 6,
  title: 'Crypto Builder',
  blurb: 'Match each key and certificate to its job: hash, sign, encrypt, chain to a root, and trust both ways.',
  topics: ['cryptography', 'tls_certificates', 'mtls_x509'],
  scenarios: SCENARIOS,
};
