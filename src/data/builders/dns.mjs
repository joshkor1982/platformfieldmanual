// The six DNS Builder stages, easy to hard. Each one adds a layer to the one
// before: a record in a zone file, a delegation from the parent zone that lets
// the world find it, an alias to another company's name, mail routing, a
// record that says who may send your mail, and the DNS that pods use inside a
// Kubernetes cluster.
//
// The authoritative server is BIND, so the zone files follow BIND's rules: a
// name without a final dot is relative to $ORIGIN. Each connection's rules are
// tested in order, and `why` says what the real server, resolver or client
// does when the rule fails. `err` holds lines the stage's own commands printed
// for that mistake, and a stage's `command` and `stdout` are what you type and
// what the tools print when it works.
//
// Every `stdout` and `err` line comes from a lab on one isolated Docker
// network, with documentation addresses only: BIND 9.20.30 (the Debian 13
// package) as ns1, as the old DNS host, as a stand-in root and com and net
// servers, and as the recursive resolver; dig 9.20.30; Unbound 1.26.3 for one
// comparison; Postfix 3.10.13 as the three mail servers; spfquery from
// Mail::SPF 3.20250505; and a kind v0.33.0 cluster running Kubernetes v1.37.0
// with CoreDNS 1.14.6, curlimages/curl 8.24.0 as the checkout pod and nginx
// as the api stand-in. Query ids, cookies, times and pod names are from one
// run. An `err` is the part of the output that shows the mistake.

const HOST = 'shop.example.com';
const PLATFORM = 'shop.hosting.example.net.';
const SPF_OK = 'v=spf1 ip4:192.0.2.25 -all';
const SPF_OPEN = 'v=spf1 +all';
const NEG = 'Once the zone is public, resolvers cache that NXDOMAIN for up to 300 seconds, the negative TTL in the SOA record, so a fix takes up to five minutes to show.';
const is = (ref, want) => (get) => get(ref) === want;
const not = (ref, bad) => (get) => get(ref) !== bad;

// What BIND does with a zone file that breaks the CNAME rule. rndc only asks
// for the reload, so it answers zone reload queued even when the load fails.
const REFUSED_ZONE = 'BIND refuses the whole zone file: named-checkzone prints CNAME and other data, then not loaded due to errors. rndc reload still answers zone reload queued, because it only asks for the reload; the load then fails, and the running server keeps serving its old copy of the zone, so your change never goes live. A server that starts with this file answers SERVFAIL for every name in example.com. Run named-checkzone before every reload.';
const reloaded = (lines) => [...lines, 'zone example.com/IN: loading from master file db.example.com failed: CNAME and other data',
  'zone example.com/IN: not loaded due to errors.', 'zone reload queued'];
const otherData = (line, name) => `dns_master_load: db.example.com:${line}: ${name}: CNAME and other data`;

const NAMED_CONF = `// named.conf on ns1.example.com (192.0.2.53)
options {
    directory "/var/cache/bind";
    recursion no;     // answers only for its zones
};
zone "example.com" {
    type primary;
    file "db.example.com";
};`;

const SOA = `$ORIGIN example.com.
$TTL 3600
@     IN SOA ns1.example.com. hostmaster.example.com. (
            SERIAL ; serial
            7200       ; refresh
            3600       ; retry
            1209600    ; expire
            300 )      ; negative TTL
@     IN NS  ns1.example.com.`;
const soa = (serial) => SOA.replace('SERIAL', serial);

const ZONE_A = `${soa('2026122301')}
ns1   IN A   192.0.2.53
{{owner}}  IN {{type}} {{addr}}`;

const ZONE_ALIAS = `${soa('2026122302')}
@     IN {{apex}}
ns1   IN A   192.0.2.53
; The shop now runs on the hosting platform.
shop  IN CNAME {{target}}
{{verify}} IN TXT "hosting-verify=7f3a9c"`;

const ZONE_MAIL = `${soa('2026122303')}
@     IN A   203.0.113.80
ns1   IN A   192.0.2.53
shop  IN CNAME ${PLATFORM}
; Mail for example.com
@     IN MX  10 {{mx}}
@     IN MX  {{backup}} mail2.example.com.
mail  IN A   192.0.2.25
mail2 IN A   198.51.100.25`;

const ZONE_SPF = `${ZONE_MAIL.replace('2026122303', '2026122304')}
@     IN {{spftype}} "{{spf}}"`;

const PARENT = `; The delegation for example.com in the com
; zone. You set it through your registrar,
; and the registry publishes it.
example.com.  172800 IN NS {{ns}}
{{host}} 172800 IN A  {{glue}}`;

const ZONE_GIVEN = { owner: 'shop', type: 'A', addr: '192.0.2.10' };
const PARENT_GIVEN = { ns: 'ns1.example.com.', host: 'ns1.example.com.', glue: '192.0.2.53' };
const MAIL_GIVEN = { mx: 'mail.example.com.', backup: '20' };

// The commands you run in a shell on ns1, in /var/cache/bind, after you edit
// the zone file.
const CHECK = 'named-checkzone example.com db.example.com\nrndc reload example.com';
const shell = (cmds) => ({
  id: 'shell', kind: 'Terminal', name: 'on ns1', x: 1, y: 1, fixed: true, outside: true, lang: 'Shell',
  yaml: `# A shell on ns1, in /var/cache/bind.\n${cmds}`, options: {},
});
const laptop = (cmd) => ({
  id: 'laptop', kind: 'Laptop', name: 'your laptop', x: 1, y: 1, fixed: true, outside: true, lang: 'Shell',
  yaml: cmd, options: {},
});
const resolver = {
  id: 'resolver', kind: 'Recursive Resolver', name: 'ISP resolver', icon: 'dns', x: 2, y: 1, fixed: true, outside: true,
  yaml: '# The resolver your machines ask. It starts\n# at the root servers and follows each\n# referral down to the servers that hold\n# the name. It caches every answer for\n# its TTL.',
  options: {},
};
const ns = (x) => ({
  id: 'ns', kind: 'Name Server', name: 'ns1.example.com', icon: 'server', lang: 'named.conf', x, y: 1, fixed: true,
  yaml: NAMED_CONF, options: {},
});

// The client hands its question on. Nothing here can break.
const ask = (from, to, label) => ({ id: 'l_ask', from, to, label, ok: 'The question reaches the server.', rules: [] });

// ---------- Stage 1: the A record ----------

// What dig prints when shop.example.com does not exist in the zone.
const NX_AUTH = [';; ->>HEADER<<- opcode: QUERY, status: NXDOMAIN, id: 39524', ';; flags: qr aa rd; QUERY: 1, ANSWER: 0, AUTHORITY: 1, ADDITIONAL: 1',
  ';; AUTHORITY SECTION:', 'example.com.\t\t300\tIN\tSOA\tns1.example.com. hostmaster.example.com. 2026122301 7200 3600 1209600 300'];
const answer = (rr) => [';; ANSWER SECTION:', `shop.example.com.\t3600\tIN\t${rr}`];
const cnameToAddress = (get) => `A CNAME holds a name, never an address. Without a final dot, BIND reads ${get('zone.addr')} as the name ${get('zone.addr')}.example.com., which does not exist, so dig shows the CNAME and status: NXDOMAIN. An A record holds the address.`;

// The zone file from the first stage: shop gets an A record.
const zoneA = {
  id: 'l_zone', from: 'ns', to: 'zone', label: 'loads', kind: 'ref',
  ok: `BIND loads the zone and answers ${HOST} with the address 192.0.2.10. The aa flag in the answer marks it authoritative.`,
  rules: [
    { uses: ['zone.owner', 'zone.type'], test: (get) => !(get('zone.owner') === '@' && get('zone.type') === 'CNAME'),
      why: `@ stands for $ORIGIN, example.com itself, and the apex already holds the SOA and NS records. A CNAME must be the only record at its name. ${REFUSED_ZONE}`,
      err: reloaded([otherData(11, 'example.com'), otherData(11, 'example.com')]) },
    { uses: ['zone.owner'], test: is('zone.owner', 'shop'),
      why: (get) => {
        const owner = get('zone.owner');
        if (owner === HOST) return `Without a final dot, a name in a zone file is relative to $ORIGIN, so this record is for shop.example.com.example.com. named-checkzone says OK, because the file is valid, and dig shows status: NXDOMAIN for ${HOST}. ${NEG}`;
        if (owner === '@') return `@ stands for $ORIGIN, example.com itself. The record answers for example.com, and dig shows status: NXDOMAIN for ${HOST}. ${NEG}`;
        return `The record is for ${owner}.example.com. ${HOST} has no records, and dig shows status: NXDOMAIN. ${NEG}`;
      },
      err: NX_AUTH },
    { uses: ['zone.type', 'zone.addr'], test: (get) => !(get('zone.type') === 'CNAME' && get('zone.addr') === '192.0.2.10'),
      why: cnameToAddress,
      err: [';; ->>HEADER<<- opcode: QUERY, status: NXDOMAIN, id: 25148', ';; flags: qr aa rd; QUERY: 1, ANSWER: 1, AUTHORITY: 1, ADDITIONAL: 1',
        ...answer('CNAME\t192.0.2.10.example.com.')] },
    { uses: ['zone.type'], test: not('zone.type', 'TXT'),
      why: `${HOST} now exists, but it holds only a TXT record, free text. A query for its A record gets status: NOERROR with ANSWER: 0, so the browser has no address. An A record holds an IPv4 address.`,
      err: [';; ->>HEADER<<- opcode: QUERY, status: NOERROR, id: 12839', ';; flags: qr aa rd; QUERY: 1, ANSWER: 0, AUTHORITY: 1, ADDITIONAL: 1'] },
    { uses: ['zone.type', 'zone.addr'], test: is('zone.type', 'A'), why: cnameToAddress },
    { uses: ['zone.addr'], test: not('zone.addr', '192.0.2.53'),
      why: 'dig answers 192.0.2.53, the address of the name server itself. Browsers connect there, and no web server runs on it.',
      err: answer('A\t192.0.2.53') },
    { uses: ['zone.addr'], test: is('zone.addr', '192.0.2.10'),
      why: (get) => `dig answers ${get('zone.addr')}, but the shop's web server is 192.0.2.10. Browsers connect to the wrong address and never reach the shop.`,
      err: answer('A\t198.51.100.10') },
  ],
};

// ---------- Stage 2: the delegation ----------

// Every broken delegation ends the same way at a BIND resolver: SERVFAIL at once.
const SERVFAIL = [';; ->>HEADER<<- opcode: QUERY, status: SERVFAIL, id: 26994', ';; flags: qr rd ra; QUERY: 1, ANSWER: 0, AUTHORITY: 0, ADDITIONAL: 1'];

// The com servers refer the resolver to your name server.
const referral = {
  id: 'l_ref', from: 'resolver', to: 'parent', label: 'referral',
  ok: 'The com servers refer the resolver to ns1.example.com and include its address as glue.',
  rules: [
    { uses: ['parent.ns'], test: is('parent.ns', 'ns1.example.com.'),
      why: (get) => (get('parent.ns') === 'ns1.example.net.'
        ? 'The com servers send the resolver to ns1.example.net, the old DNS host, which no longer holds example.com. It replies REFUSED instead of an answer. This is a lame delegation, a parent that points at a server that does not serve the zone, and the resolver returns SERVFAIL.'
        : 'An NS record must name a name server, and shop.example.com is the web server. The com zone has no glue for it, and its address lives inside example.com, so the resolver cannot even find where to ask. It returns SERVFAIL.'),
      err: SERVFAIL },
    { uses: ['parent.host'], test: is('parent.host', 'ns1.example.com.'),
      why: (get) => `The delegation names ns1.example.com but gives an address only for ${get('parent.host').slice(0, -1)}. ns1.example.com lies inside example.com, so to find its address the resolver must ask ns1.example.com itself. Without glue the lookup goes in a circle, and the resolver returns SERVFAIL.`,
      err: SERVFAIL },
  ],
};

// The resolver asks your server at the glue address.
const authority = {
  id: 'l_auth', from: 'resolver', to: 'ns', label: 'asks', needs: ['parent'],
  ok: 'The resolver asks 192.0.2.53, and BIND answers for example.com.',
  rules: [
    { uses: ['parent.ns', 'parent.host'], test: (get) => get('parent.ns') === 'ns1.example.com.' && get('parent.host') === 'ns1.example.com.',
      why: 'The referral from com is broken, so the resolver never reaches your server, whatever address the glue gives.', err: SERVFAIL },
    { uses: ['parent.glue'], test: is('parent.glue', '192.0.2.53'),
      why: (get) => (get('parent.glue') === '192.0.2.10'
        ? 'The glue sends the resolver to 192.0.2.10, the web server. Nothing listens for DNS there, so the query is refused. A BIND resolver gives up and returns SERVFAIL at once; an Unbound resolver keeps trying, so dig times out once before it gets SERVFAIL.'
        : 'The glue sends the resolver to 203.0.113.53, the old DNS host, which has deleted the zone. It replies REFUSED instead of an answer, and the resolver returns SERVFAIL.'),
      err: SERVFAIL },
  ],
};

const parentPart = (fixed) => ({
  id: 'parent', kind: 'Parent Zone', name: 'com', icon: 'globe', lang: 'Zone File', x: 2, y: 2, outside: true, yaml: PARENT,
  ...(fixed ? { fixed: true, given: PARENT_GIVEN, options: {} } : {
    options: { ns: ['ns1.example.com.', 'ns1.example.net.', 'shop.example.com.'],
      host: ['ns1.example.com.', 'ns.example.com.', 'www.example.com.'], glue: ['192.0.2.53', '192.0.2.10', '203.0.113.53'] } }),
});

// ---------- Stage 3: the CNAME ----------

// What the commands print when BIND refuses the stage 3 zone file, ending
// with the answer from the copy it keeps serving.
const OLD_ANSWER = answer('A\t192.0.2.10');
const STILL_OLD = 'dig still shows shop\'s old A record, 192.0.2.10, so visitors never reach the platform, and the TXT lookup prints nothing.';
const nxCname = (target) => [';; ->>HEADER<<- opcode: QUERY, status: NXDOMAIN, id: 43797', ';; flags: qr rd ra; QUERY: 1, ANSWER: 1, AUTHORITY: 1, ADDITIONAL: 1',
  ...answer(`CNAME\t${target}`)];

// ---------- Stage 4: MX ----------

// What senders do when the first MX has no address: they hand the mail to
// mail2, which has no better MX to pass it to.
const QUEUED = 'Senders skip that MX and hand orders to the backup mail2. A backup passes mail only to an MX with a lower preference number, and that one has no address, so the orders wait in mail2\'s queue: Postfix logs status=deferred (unable to find primary relay for example.com).';
const LOOP = 'Postfix on mail2 bounces them: status=bounced (mail for example.com loops back to myself).';

// ---------- Stage 6: cluster DNS ----------

const DEFAULT_WHY = (get) => `Default is not the default; ClusterFirst is. With Default, the kubelet copies the node's resolver settings into the pod: nameserver 192.0.2.1 and no cluster search path. 192.0.2.1 knows nothing about cluster names, so ${get('pod.host')} does not resolve. shop.example.com still does, which hides the mistake until something calls a Service.`;
const SVC_WHY = (get) => `CoreDNS answers from the Kubernetes API only for names under cluster.internal, but pods ask for names under cluster.local, the kubelet's cluster domain. ${get('coredns.upstream') === '192.0.2.1' ? 'CoreDNS forwards those questions like any outside name, 192.0.2.1 answers NXDOMAIN,' : 'CoreDNS treats those questions as outside names,'} and ${get('pod.host')} does not resolve. The kubernetes plugin must serve the cluster domain.`;

export const SCENARIOS = [
  {
    key: 'a_record',
    title: 'Publish an Address Record',
    goal: `Your name server answers ${HOST} with the address of the web server.`,
    story: 'A name server answers only from its zones. A zone is a text file of records for one domain: each line gives a name, a type and a value. An A record turns a name into an IPv4 address. You add the shop to the zone file on ns1, check the file, tell BIND to load it, and ask ns1 directly before anyone else can find it.',
    facts: ['The shop\'s web server is at 192.0.2.10.',
      'ns1.example.com is at 192.0.2.53. It runs BIND 9.20 and loads the zone file db.example.com. You run the commands in a shell on ns1.',
      'In a zone file, a name without a final dot is relative: BIND adds $ORIGIN, here example.com., to it. shop means shop.example.com. @ stands for $ORIGIN itself, the apex of the zone.',
      'Record types: A holds an IPv4 address, TXT holds free text, and CNAME makes a name an alias for another name. SOA and NS describe the zone itself.',
      'named-checkzone reads a zone file the way BIND will and prints OK or the error. rndc reload asks the running server to load the file again.',
      'dig asks a DNS server one question and prints the answer. status: NXDOMAIN means the name does not exist. The aa flag means the server holds the zone: the answer is authoritative.',
      'TTL (time to live) is how long others may cache a record, in seconds. The last number in the SOA record, 300, is the negative TTL: how long a resolver may cache an NXDOMAIN answer.'],
    success: `status: NOERROR. ${HOST}. 3600 IN A 192.0.2.10, with the aa flag: the server holds the zone.`,
    learn: [{ label: 'How DNS Works', href: '/docs/how_dns_works/' }],
    verb: 'Run dig', output: 'dig Output', zone: 'Your Servers',
    parts: [
      shell(`${CHECK}\ndig @192.0.2.53 ${HOST} A`),
      ns(2),
      { id: 'zone', kind: 'Zone File', name: 'db.example.com', icon: 'file', lang: 'Zone File', x: 3, y: 1, yaml: ZONE_A,
        options: { owner: ['shop', HOST, '@', 'www'], type: ['A', 'TXT', 'CNAME'], addr: ['192.0.2.10', '192.0.2.53', '198.51.100.10'] } },
    ],
    links: [ask('shell', 'ns', 'dig @192.0.2.53'), zoneA],
    route: ['l_ask', 'l_zone'],
    solution: { 'zone.owner': 'shop', 'zone.type': 'A', 'zone.addr': '192.0.2.10' },
    command: `${CHECK}\ndig @192.0.2.53 ${HOST} A`,
    stdout: ['zone example.com/IN: loaded serial 2026122301', 'OK', 'zone reload queued', '',
      '; <<>> DiG 9.20.30-1~deb13u1-Debian <<>> @192.0.2.53 shop.example.com A', '; (1 server found)', ';; global options: +cmd', ';; Got answer:',
      ';; ->>HEADER<<- opcode: QUERY, status: NOERROR, id: 21153', ';; flags: qr aa rd; QUERY: 1, ANSWER: 1, AUTHORITY: 0, ADDITIONAL: 1',
      ';; WARNING: recursion requested but not available', '', ';; OPT PSEUDOSECTION:', '; EDNS: version: 0, flags:; udp: 1232',
      '; COOKIE: 65c89b16d82ac4a4010000006b2b779c40b22e6a99f84f04 (good)', ';; QUESTION SECTION:', ';shop.example.com.\t\tIN\tA', '',
      ';; ANSWER SECTION:', 'shop.example.com.\t3600\tIN\tA\t192.0.2.10', '', ';; Query time: 0 msec', ';; SERVER: 192.0.2.53#53(192.0.2.53) (UDP)',
      ';; WHEN: Wed Dec 23 07:26:20 UTC 2026', ';; MSG SIZE  rcvd: 89'],
  },
  {
    key: 'delegation',
    title: 'Delegate the Zone to Your Server',
    goal: `A resolver anywhere finds ${HOST} by following referrals from the root to your server.`,
    story: 'Your laptop does not ask ns1 directly: it asks a recursive resolver, which finds the answer for it. No resolver knows where example.com lives until the parent zone, com, says so. The com servers hold a delegation: NS records that name your name servers, and glue that gives their addresses. A resolver asks the root, which refers it to com; com refers it to your server, which answers.',
    facts: ['ns1.example.com is your BIND server at 192.0.2.53. It holds the zone you built.',
      'Until last week, the zone lived at a DNS host, ns1.example.net (203.0.113.53). That host has deleted it.',
      'The web server 192.0.2.10 runs no DNS service.',
      'Glue is an address record in the parent for a name server whose name lies inside the zone it serves. Without it, the resolver must ask the server for its own address.',
      'SERVFAIL is the resolver saying it could not get an answer. It does not say why; the resolver\'s own log does.',
      'The com servers publish a delegation with a TTL of 172800 seconds, two days. A resolver that cached the old delegation can keep using it for up to that long, so in a real move keep the old host serving the zone for two days.'],
    success: `status: NOERROR. ${HOST}. 3600 IN A 192.0.2.10, found by following the referral from com to ns1.example.com.`,
    learn: [{ label: 'How DNS Works', href: '/docs/how_dns_works/' }],
    verb: 'Run dig', output: 'dig Output', zone: 'Your Servers',
    parts: [
      laptop(`# Ask the resolver, as every visitor does.\ndig ${HOST} A`),
      resolver,
      parentPart(false),
      ns(3),
      { id: 'zone', kind: 'Zone File', name: 'db.example.com', icon: 'file', lang: 'Zone File', x: 4, y: 1, fixed: true, yaml: ZONE_A, given: ZONE_GIVEN, options: {} },
    ],
    links: [ask('laptop', 'resolver', 'dig'), referral, authority, zoneA],
    route: ['l_ask', 'l_ref', 'l_auth', 'l_zone'],
    solution: { 'parent.ns': 'ns1.example.com.', 'parent.host': 'ns1.example.com.', 'parent.glue': '192.0.2.53' },
    command: `dig ${HOST} A`,
    stdout: ['', '; <<>> DiG 9.20.30-1~deb13u1-Debian <<>> shop.example.com A', ';; global options: +cmd', ';; Got answer:',
      ';; ->>HEADER<<- opcode: QUERY, status: NOERROR, id: 24111', ';; flags: qr rd ra; QUERY: 1, ANSWER: 1, AUTHORITY: 0, ADDITIONAL: 1', '',
      ';; OPT PSEUDOSECTION:', '; EDNS: version: 0, flags:; udp: 1232', '; COOKIE: 6d08f1651f335b69010000006b2b782e257c643c3dd22bb4 (good)',
      ';; QUESTION SECTION:', ';shop.example.com.\t\tIN\tA', '', ';; ANSWER SECTION:', 'shop.example.com.\t3600\tIN\tA\t192.0.2.10', '',
      ';; Query time: 2 msec', ';; SERVER: 192.0.2.1#53(192.0.2.1) (UDP)', ';; WHEN: Wed Dec 23 07:28:46 UTC 2026', ';; MSG SIZE  rcvd: 89'],
  },
  {
    key: 'cname',
    title: 'Point a Name at Another Name',
    goal: `${HOST} follows the hosting platform's name, and the zone still loads.`,
    story: 'The shop moves to a hosting platform that changes its addresses without notice. A CNAME record makes shop.example.com an alias for the platform\'s name, so the resolver always fetches the current addresses from the platform. A CNAME must be the only record at its name.',
    facts: [`The platform gives you the name ${PLATFORM.slice(0, -1)}. Its servers publish the current addresses.`,
      'Before it serves your name, the platform looks for a TXT record at _verify.shop.example.com. Until it finds one, it answers your visitors with an error page.',
      'A CNAME at a name forbids every other record at that same name (RFC 1034). The apex, example.com itself, must hold the SOA and NS records.',
      'For a bare domain such as example.com, the platform offers a fixed address: 203.0.113.80.',
      'Today the zone holds shop IN A 192.0.2.10 from stage 1, with a TTL of 3600. Resolvers that cached it keep sending visitors to 192.0.2.10 for up to an hour, so keep the old server running that long. The resolver you test through has no cached copy.',
      'You run the commands in a shell on ns1. Its dig asks the resolver, which follows a CNAME to its target.'],
    success: `status: NOERROR. ${HOST}. CNAME ${PLATFORM}, then the platform's addresses 203.0.113.81 and 203.0.113.82, and the TXT record the platform looks for.`,
    learn: [{ label: 'How DNS Works', href: '/docs/how_dns_works/' }],
    verb: 'Run dig', output: 'dig Output', zone: 'Your Servers',
    parts: [
      shell(`${CHECK}\ndig ${HOST} A\ndig _verify.${HOST} TXT +short`),
      resolver,
      parentPart(true),
      ns(3),
      { id: 'zone', kind: 'Zone File', name: 'db.example.com', icon: 'file', lang: 'Zone File', x: 4, y: 1, yaml: ZONE_ALIAS,
        options: { apex: ['A 203.0.113.80', `CNAME ${PLATFORM}`], target: [PLATFORM, PLATFORM.slice(0, -1), '203.0.113.81'],
          verify: ['_verify.shop', 'shop', '_verify.shop.example.com'] } },
      { id: 'platform', kind: 'Hosting Platform', name: 'hosting.example.net', icon: 'cloud', lang: 'Zone File', x: 3, y: 2, fixed: true, outside: true,
        yaml: `; Served by the platform's name servers.\n${PLATFORM} 60 IN A 203.0.113.81\n${PLATFORM} 60 IN A 203.0.113.82\n; The short TTL lets the platform move\n; the shop without a long wait.`,
        options: {} },
    ],
    links: [
      ask('shell', 'resolver', 'dig'), referral, authority,
      { id: 'l_alias', from: 'ns', to: 'zone', label: 'loads', kind: 'ref',
        ok: 'BIND loads the zone: the CNAME stands alone at shop, and the apex keeps its SOA and NS beside a plain A record.',
        rules: [
          { uses: ['zone.apex', 'zone.verify'], test: (get) => !(get('zone.apex') !== 'A 203.0.113.80' && get('zone.verify') === 'shop'),
            why: `Both names break the CNAME rule: the apex example.com holds a CNAME beside its SOA and NS records, and shop.example.com holds a CNAME and a TXT record. ${REFUSED_ZONE}`,
            err: [...reloaded([otherData(10, 'example.com'), otherData(10, 'example.com'), otherData(14, HOST)]), ...OLD_ANSWER] },
          { uses: ['zone.verify'], test: not('zone.verify', 'shop'),
            why: `shop.example.com now holds a CNAME and a TXT record, and a CNAME must be the only record at its name. ${REFUSED_ZONE}`,
            err: [...reloaded([otherData(14, HOST)]), ...OLD_ANSWER] },
          { uses: ['zone.apex'], test: is('zone.apex', 'A 203.0.113.80'),
            why: `The apex example.com already holds the SOA and NS records, so it cannot be a CNAME. ${REFUSED_ZONE} For a bare domain, use the platform's fixed address in an A record.`,
            err: [...reloaded([otherData(10, 'example.com'), otherData(10, 'example.com')]), ...OLD_ANSWER] },
        ] },
      { id: 'l_follow', from: 'resolver', to: 'platform', label: 'follows CNAME', needs: ['zone'],
        ok: 'The resolver follows the CNAME to the platform\'s servers and gets the addresses the platform keeps current.',
        rules: [
          { uses: ['zone.apex', 'zone.verify'], test: (get) => get('zone.apex') === 'A 203.0.113.80' && get('zone.verify') !== 'shop',
            why: `BIND refused this zone file and keeps serving the old one. ${STILL_OLD}` },
          { uses: ['zone.target'], test: not('zone.target', '203.0.113.81'),
            why: 'A CNAME target is a name, never an address. BIND reads 203.0.113.81 as the name 203.0.113.81.example.com., which does not exist, so dig shows the CNAME and status: NXDOMAIN. A copied address would also break the day the platform moves.',
            err: nxCname('203.0.113.81.example.com.') },
          { uses: ['zone.target'], test: is('zone.target', PLATFORM),
            why: `Without a final dot, the target is relative: ${PLATFORM}example.com. That name does not exist in your zone, so dig shows the CNAME and status: NXDOMAIN.`,
            err: nxCname(`${PLATFORM}example.com.`) },
          { uses: ['zone.verify'], test: is('zone.verify', '_verify.shop'),
            why: 'Without a final dot, the TXT record lands at _verify.shop.example.com.example.com, so dig _verify.shop.example.com TXT +short prints nothing. The platform finds nothing there either and answers your visitors with an error page.' },
        ] },
    ],
    route: ['l_ask', 'l_ref', 'l_auth', 'l_alias', 'l_follow'],
    solution: { 'zone.apex': 'A 203.0.113.80', 'zone.target': PLATFORM, 'zone.verify': '_verify.shop' },
    command: `${CHECK}\ndig ${HOST} A\ndig _verify.${HOST} TXT +short`,
    stdout: ['zone example.com/IN: loaded serial 2026122302', 'OK', 'zone reload queued', '',
      '; <<>> DiG 9.20.30-1~deb13u1-Debian <<>> shop.example.com A', ';; global options: +cmd', ';; Got answer:',
      ';; ->>HEADER<<- opcode: QUERY, status: NOERROR, id: 35130', ';; flags: qr rd ra; QUERY: 1, ANSWER: 3, AUTHORITY: 0, ADDITIONAL: 1', '',
      ';; OPT PSEUDOSECTION:', '; EDNS: version: 0, flags:; udp: 1232', '; COOKIE: 7b9e8e3a26999972010000006b2b78c9da9a1120c17e012f (good)',
      ';; QUESTION SECTION:', ';shop.example.com.\t\tIN\tA', '', ';; ANSWER SECTION:', 'shop.example.com.\t3600\tIN\tCNAME\tshop.hosting.example.net.',
      'shop.hosting.example.net. 60\tIN\tA\t203.0.113.82', 'shop.hosting.example.net. 60\tIN\tA\t203.0.113.81', '', ';; Query time: 2 msec',
      ';; SERVER: 192.0.2.1#53(192.0.2.1) (UDP)', ';; WHEN: Wed Dec 23 07:31:21 UTC 2026', ';; MSG SIZE  rcvd: 143', '', '"hosting-verify=7f3a9c"'],
  },
  {
    key: 'mx',
    title: 'Route Mail to Your Mail Server',
    goal: 'Orders sent to orders@example.com reach mail.example.com, and mail2 holds them only while mail.example.com is down.',
    story: 'A mail server that sends to orders@example.com looks up the MX (mail exchanger) records for example.com. Each one names a host that takes mail for the domain, with a preference number: the sender tries the lowest number first and the next one only when that fails. A backup MX holds mail in its queue while the main server is down and passes it on later.',
    facts: ['mail.example.com (192.0.2.25) runs Postfix and receives the orders.',
      'mail2.example.com (198.51.100.25) is the backup. It holds mail in a queue and passes it to mail.example.com.',
      'MX records with the same preference number share the mail at random. A backup passes mail on only to an MX with a lower preference number than its own (RFC 5321).',
      'An MX record names a host that has an address record. It never holds an address itself.',
      'This is one more reason the apex cannot be a CNAME: the MX records for example.com live there.',
      'You run the commands in a shell on ns1. dig +short prints only the answer, one record per line: the preference, then the host.'],
    success: 'dig shows 10 mail.example.com. and 20 mail2.example.com. The customer\'s Postfix delivers to mail.example.com[192.0.2.25], which logs status=sent (delivered to mailbox). With mail.example.com down, mail2 queues the order and passes it on once it is back.',
    learn: [{ label: 'How DNS Works', href: '/docs/how_dns_works/' }, { label: 'Networking', href: '/docs/networking/' }],
    verb: 'Send Mail', output: 'dig Output', zone: 'Your Servers',
    parts: [
      { id: 'sender', kind: 'Mail Server', name: 'mail.example.org', icon: 'server', x: 1, y: 1, fixed: true, outside: true,
        yaml: '# A customer at example.org writes to\n# orders@example.com. This server looks up\n# the MX records for example.com.', options: {} },
      { id: 'zone', kind: 'Zone File', name: 'db.example.com', icon: 'file', lang: 'Zone File', x: 2, y: 2, yaml: ZONE_MAIL,
        options: { mx: ['mail.example.com.', 'mail.example.com', '192.0.2.25'], backup: ['5', '10', '20'] } },
      { id: 'mail', kind: 'Mail Server', name: 'mail.example.com', icon: 'server', x: 3, y: 1, fixed: true,
        yaml: '# Your mail server at 192.0.2.25. It\n# delivers orders@example.com to the\n# orders mailbox.', options: {} },
      { id: 'mail2', kind: 'Mail Server', name: 'mail2.example.com', icon: 'server', x: 3, y: 2, fixed: true,
        yaml: '# The backup at 198.51.100.25. It takes\n# mail for example.com, queues it and\n# passes it to the best MX it finds.', options: {} },
    ],
    links: [
      { id: 'l_mx', from: 'sender', to: 'zone', label: 'MX lookup',
        ok: 'The MX answer names mail.example.com, and the zone gives it an address.',
        rules: [
          { uses: ['zone.mx', 'zone.backup'], test: not('zone.mx', '192.0.2.25'),
            why: (get) => `An MX record names a host, never an address. BIND loads the zone with the warning MX is an address and reads 192.0.2.25 as the name 192.0.2.25.example.com., which has no address record. ${get('zone.backup') === '20' ? QUEUED : `Senders skip that MX, and every order goes to mail2. ${LOOP}`}`,
            err: ['db.example.com:14: warning: \'192.0.2.25\': MX is an address', 'zone example.com/IN: example.com/MX \'192.0.2.25.example.com\' has no address records (A or AAAA)',
              '10 192.0.2.25.example.com.'] },
          { uses: ['zone.mx', 'zone.backup'], test: is('zone.mx', 'mail.example.com.'),
            why: (get) => `Without a final dot, the MX target is mail.example.com.example.com., which has no address record. BIND loads the zone and logs only that the MX has no address records. ${get('zone.backup') === '20' ? QUEUED : `Senders skip that MX, and every order goes to mail2. ${LOOP}`}`,
            err: ['zone example.com/IN: example.com/MX \'mail.example.com.example.com\' has no address records (A or AAAA)', '10 mail.example.com.example.com.'] },
        ] },
      { id: 'l_smtp', from: 'sender', to: 'mail', label: 'SMTP', needs: ['zone'],
        ok: 'The sender tries the lowest preference first and delivers to mail.example.com.',
        rules: [
          { uses: ['zone.backup'], test: not('zone.backup', '10'),
            why: `Both MX records have preference 10, so mail2 counts as a main server: senders hand it a share of the orders (in the lab, three of six), and it has no MX with a lower number to pass them to. ${LOOP}`,
            err: ['10 mail2.example.com.'] },
          { uses: ['zone.backup'], test: is('zone.backup', '20'),
            why: `The backup has preference 5, lower than 10, so every sender delivers to mail2 first, and mail2 has no MX with a lower number than its own to pass the orders to. ${LOOP}`,
            err: ['5 mail2.example.com.'] },
        ] },
      { id: 'l_relay', from: 'mail2', to: 'mail', label: 'relays', needs: ['zone'],
        ok: 'While mail.example.com is down, mail2 queues the orders, and it passes them on once mail.example.com is back.', rules: [] },
    ],
    route: ['l_mx', 'l_smtp'],
    solution: { 'zone.mx': 'mail.example.com.', 'zone.backup': '20' },
    command: `${CHECK}\ndig example.com MX +short`,
    stdout: ['zone example.com/IN: loaded serial 2026122303', 'OK', 'zone reload queued', '10 mail.example.com.', '20 mail2.example.com.'],
  },
  {
    key: 'spf',
    title: 'Publish Who May Send Your Mail With SPF',
    goal: 'Confirmations from mail.example.com pass SPF, and forged mail from 203.0.113.66 fails it.',
    story: 'Anyone can write any address as the sender of an email. A server that receives mail from example.com checks SPF (Sender Policy Framework): it looks up the TXT records of example.com, takes the one that starts with v=spf1, and checks whether the sending address is on its list.',
    facts: ['mail.example.com (192.0.2.25) sends order confirmations from orders@example.com. No other server sends mail for example.com.',
      'A forger at 203.0.113.66 sends mail that claims to come from orders@example.com.',
      'An SPF record begins with exactly v=spf1, then lists mechanisms read left to right: ip4:192.0.2.25 matches that one address, and all matches every address. A + in front of a mechanism means pass, and - means fail.',
      'spfquery checks a sending address the way a receiving server does and prints the result: pass, fail, or none when it finds no SPF record.',
      'You run the commands in a shell on ns1. The MX records from stage 4 stay as they are.'],
    success: 'spfquery prints pass for 192.0.2.25 and fail for 203.0.113.66, mechanism -all matched. Receivers can reject the forged mail.',
    learn: [{ label: 'How DNS Works', href: '/docs/how_dns_works/' }, { label: 'Networking', href: '/docs/networking/' }],
    verb: 'Send Mail', output: 'spfquery Output', zone: 'Your Servers',
    parts: [
      { id: 'zone', kind: 'Zone File', name: 'db.example.com', icon: 'file', lang: 'Zone File', x: 2, y: 2, yaml: ZONE_SPF, given: MAIL_GIVEN,
        options: { spftype: ['TXT', 'SPF'], spf: [SPF_OK, 'v=spf1 ip4:192.0.2.10 -all', SPF_OPEN, 'spf1 ip4:192.0.2.25 -all'] } },
      { id: 'mail', kind: 'Mail Server', name: 'mail.example.com', icon: 'server', x: 3, y: 1, fixed: true,
        yaml: '# Your mail server at 192.0.2.25. It sends\n# each customer a confirmation from\n# orders@example.com.', options: {} },
      { id: 'receiver', kind: 'Mail Server', name: 'mx.example.net', icon: 'server', x: 4, y: 1, fixed: true, outside: true,
        yaml: '# A customer\'s mail server at example.net.\n# For mail from example.com it looks up\n# the SPF record and checks the sending\n# address against it.', options: {} },
      { id: 'forger', kind: 'Forger', name: '203.0.113.66', icon: 'user', x: 4, y: 2, fixed: true, outside: true,
        yaml: '# Sends mail that claims to come from\n# orders@example.com.', options: {} },
    ],
    links: [
      { id: 'l_spf', from: 'mail', to: 'receiver', label: 'confirmation', needs: ['zone'],
        ok: 'The receiver finds the SPF record, and 192.0.2.25 is on it: SPF pass.',
        rules: [
          { uses: ['zone.spftype'], test: is('zone.spftype', 'TXT'),
            why: 'Receivers look up SPF in TXT records only: RFC 7208 retired the separate SPF record type in 2014. named-checkzone warns that it found a type SPF record and no TXT record, dig example.com TXT prints nothing, and spfquery finds no SPF record: the result is none. Confirmations get no SPF pass, and forged mail is not caught.',
            err: ['zone example.com/IN: \'example.com\' found type SPF record but no SPF TXT record found, add matching type TXT record', 'none',
              'example.com: No applicable sender policy available'] },
          { uses: ['zone.spf'], test: (get) => get('zone.spf').startsWith('v=spf1 '),
            why: 'An SPF record must begin with exactly v=spf1. This TXT record is plain text to every receiver, so spfquery finds no SPF record, and the result is none.',
            err: ['"spf1 ip4:192.0.2.25 -all"', 'none', 'example.com: No applicable sender policy available'] },
          { uses: ['zone.spf'], test: (get) => [SPF_OK, SPF_OPEN].includes(get('zone.spf')),
            why: 'The record allows only 192.0.2.10, the web server. Confirmations come from 192.0.2.25, so SPF fails at -all, and the receiver rejects them or files them as spam, depending on its policy.',
            err: ['fail', 'Rejected by SPF record.', 'example.com: Sender is not authorized by default to use \'orders@example.com\' in \'mfrom\' identity (mechanism \'-all\' matched)'] },
        ] },
      { id: 'l_forge', from: 'forger', to: 'receiver', label: 'must fail SPF', kind: 'deny', needs: ['zone'],
        ok: 'SPF fails for 203.0.113.66, so the receiver can reject the forged mail.',
        rules: [
          { uses: ['zone.spftype', 'zone.spf'], test: (get) => !(get('zone.spftype') === 'TXT' && get('zone.spf') === SPF_OPEN),
            why: '+all lets every address pass, so the forger at 203.0.113.66 passes SPF too.',
            err: ['pass', 'example.com: Sender is authorized by default to use \'orders@example.com\' in \'mfrom\' identity (mechanism \'all\' matched)'] },
          { uses: ['zone.spftype', 'zone.spf'], test: (get) => get('zone.spftype') === 'TXT' && get('zone.spf').startsWith('v=spf1 '),
            why: 'With no valid SPF record, the receiver gets the result none for the forged mail, and nothing marks it as forged.',
            err: ['none', 'example.com: No applicable sender policy available'] },
        ] },
    ],
    route: ['l_spf', 'l_forge'],
    solution: { 'zone.spftype': 'TXT', 'zone.spf': SPF_OK },
    command: `${CHECK}\ndig example.com TXT +short\nspfquery --ip 192.0.2.25 --mfrom orders@example.com\nspfquery --ip 203.0.113.66 --mfrom orders@example.com`,
    stdout: ['zone example.com/IN: loaded serial 2026122304', 'OK', 'zone reload queued', '"v=spf1 ip4:192.0.2.25 -all"', 'pass',
      'example.com: 192.0.2.25 is authorized to use \'orders@example.com\' in \'mfrom\' identity (mechanism \'ip4:192.0.2.25\' matched)',
      'example.com: 192.0.2.25 is authorized to use \'orders@example.com\' in \'mfrom\' identity (mechanism \'ip4:192.0.2.25\' matched)',
      'Received-SPF: pass (example.com: 192.0.2.25 is authorized to use \'orders@example.com\' in \'mfrom\' identity (mechanism \'ip4:192.0.2.25\' matched)) receiver=ns1; identity=mailfrom; envelope-from="orders@example.com"; client-ip=192.0.2.25',
      'fail', 'Rejected by SPF record.',
      'example.com: Sender is not authorized by default to use \'orders@example.com\' in \'mfrom\' identity (mechanism \'-all\' matched)',
      'Received-SPF: fail (example.com: Sender is not authorized by default to use \'orders@example.com\' in \'mfrom\' identity (mechanism \'-all\' matched)) receiver=ns1; identity=mailfrom; envelope-from="orders@example.com"; client-ip=203.0.113.66'],
  },
  {
    key: 'cluster_dns',
    title: 'Resolve Names Inside a Cluster',
    goal: `A pod in the namespace cart reaches the Service api in payments and finds the public name ${HOST}.`,
    story: 'Inside Kubernetes, the kubelet (the agent on each node that runs pods) writes each pod\'s /etc/resolv.conf. It points the pod at CoreDNS, the cluster\'s DNS server, and adds a search path, a list of domains to try after a short name, so short names work. CoreDNS reads its Corefile, one plugin per line: the kubernetes plugin answers cluster names from the Kubernetes API, and the forward plugin sends every other name to an upstream resolver.',
    facts: ['The pod checkout runs in the namespace cart. The Service api runs in the namespace payments.',
      'A Service\'s full name is name.namespace.svc.cluster.local. The kubelet\'s cluster domain is cluster.local.',
      'With ndots:5, a name with fewer than five dots is tried with each search domain first. shop.example.com has two, so the pod first asks for shop.example.com.cart.svc.cluster.local and two more names, each an NXDOMAIN, before the real name.',
      'The nodes use the site resolver, 192.0.2.1, for outside names. It knows nothing about cluster names.',
      'CoreDNS runs as two pods behind the Service kube-dns at 10.96.0.10. Its loop plugin stops CoreDNS when CoreDNS\'s own test query comes back to it. The reload plugin picks up a changed Corefile after a delay; kubectl rollout restart applies it now.',
      'kubectl exec runs a command in the pod. The checkout image carries curl, and getent hosts looks up a name the way the app does, through the search path.'],
    success: 'charge accepted from http://api.payments/charge, and getent hosts finds shop.example.com through 192.0.2.1: 203.0.113.81, the platform\'s address.',
    learn: [{ label: 'CoreDNS', href: '/docs/coredns/' }, { label: 'How DNS Works', href: '/docs/how_dns_works/' },
      { label: 'Kubernetes', href: '/docs/kubernetes/' }],
    verb: 'Run Commands', output: 'kubectl Output', zone: 'Cluster',
    parts: [
      { id: 'pod', kind: 'Pod', name: 'checkout', lang: 'YAML', x: 1, y: 1, fixed: true,
        yaml: `# checkout.yaml\napiVersion: v1\nkind: Pod\nmetadata:\n  name: checkout\n  namespace: cart\nspec:\n  dnsPolicy: {{policy}}\n  containers:\n    - name: checkout\n      image: registry.example.com/checkout:3.1\n      # It calls http://{{host}}/charge\n      # and https://${HOST}/.`,
        options: { policy: ['ClusterFirst', 'Default', 'None'], host: ['api', 'api.payments', 'api.cart', 'api.payments.svc.cluster.local'] } },
      { id: 'resolv', kind: 'File', name: '/etc/resolv.conf', lang: 'resolv.conf', x: 1, y: 2, fixed: true,
        yaml: '# Written by the kubelet into each pod\n# with dnsPolicy ClusterFirst.\nsearch cart.svc.cluster.local svc.cluster.local cluster.local\nnameserver 10.96.0.10\noptions ndots:5',
        options: {} },
      { id: 'coredns', kind: 'ConfigMap', name: 'coredns', lang: 'Corefile', x: 2, y: 1,
        yaml: '# coredns.yaml: the ConfigMap coredns in\n# kube-system, key Corefile\n.:53 {\n    errors\n    health\n    ready\n    kubernetes {{domain}} in-addr.arpa ip6.arpa {\n        pods insecure\n        fallthrough in-addr.arpa ip6.arpa\n    }\n    forward . {{upstream}}\n    cache 30\n    loop\n    reload\n}',
        options: { domain: ['cluster.local', 'cluster.internal'], upstream: ['192.0.2.1', '127.0.0.53', '10.96.0.10'] } },
      { id: 'api', kind: 'Service', name: 'api', lang: 'YAML', x: 3, y: 1, fixed: true,
        yaml: '# Already running.\napiVersion: v1\nkind: Service\nmetadata:\n  name: api\n  namespace: payments\nspec:\n  clusterIP: 10.96.40.12\n  selector:\n    app: api\n  ports:\n    - port: 80',
        options: {} },
      { id: 'upstream', kind: 'Resolver', name: '192.0.2.1', icon: 'dns', x: 2, y: 3, fixed: true, outside: true,
        yaml: '# The site resolver. It follows referrals\n# from the root, so it finds shop.example.com\n# through the delegation you built.', options: {} },
    ],
    links: [
      { id: 'l_conf', from: 'pod', to: 'resolv', label: 'reads', kind: 'ref',
        ok: 'With dnsPolicy ClusterFirst, the kubelet gives the pod the cluster DNS server and search path.',
        rules: [
          { uses: ['pod.policy', 'pod.host'], test: (get) => !(get('pod.policy') === 'Default' && get('pod.host') === 'api.payments'),
            why: DEFAULT_WHY, err: ['curl: (6) Could not resolve host: api.payments', 'command terminated with exit code 6'] },
          { uses: ['pod.policy', 'pod.host'], test: not('pod.policy', 'Default'), why: DEFAULT_WHY },
          { uses: ['pod.policy'], test: not('pod.policy', 'None'),
            why: 'The API server rejects the pod: with dnsPolicy None, the pod must bring its own dnsConfig with at least one name server, and this pod has none. kubectl apply prints the error, and every later command finds no pod checkout.',
            err: ['The Pod "checkout" is invalid: spec.dnsConfig: Required value: must provide `dnsConfig` when `dnsPolicy` is None',
              'Error from server (NotFound): pods "checkout" not found'] },
        ] },
      { id: 'l_q', from: 'pod', to: 'coredns', label: 'asks 10.96.0.10', needs: ['resolv'],
        ok: 'The search path turns the name into api.payments.svc.cluster.local, a name CoreDNS can answer.',
        rules: [
          { uses: ['pod.host', 'coredns.upstream'], test: not('pod.host', 'api'),
            why: (get) => `On the cluster search path, which starts with the pod's own namespace, api becomes api.cart.svc.cluster.local. The namespace cart has no Service named api, so ${get('coredns.upstream') === '192.0.2.1' ? '' : 'even once CoreDNS runs, '}every name on the search list, and api itself, returns NXDOMAIN.`,
            err: ['curl: (6) Could not resolve host: api', 'command terminated with exit code 6'] },
          { uses: ['pod.host'], test: not('pod.host', 'api.cart'),
            why: 'api.cart names a Service api in the namespace cart, and there is none. The Service lives in payments.',
            err: ['curl: (6) Could not resolve host: api.cart', 'command terminated with exit code 6'] },
        ] },
      { id: 'l_svc', from: 'coredns', to: 'api', label: 'answers',
        ok: 'The kubernetes plugin answers for cluster.local and returns the Service address 10.96.40.12.',
        rules: [
          { uses: ['coredns.domain', 'pod.host', 'coredns.upstream'], test: (get) => !(get('coredns.domain') === 'cluster.internal' && get('pod.host') === 'api.payments'),
            why: SVC_WHY, err: ['curl: (6) Could not resolve host: api.payments', 'command terminated with exit code 6'] },
          { uses: ['coredns.domain', 'pod.host', 'coredns.upstream'], test: is('coredns.domain', 'cluster.local'), why: SVC_WHY },
        ] },
      { id: 'l_fwd', from: 'coredns', to: 'upstream', label: 'forward',
        ok: 'CoreDNS forwards outside names to 192.0.2.1 and caches each answer for up to 30 seconds.',
        rules: [
          { uses: ['coredns.upstream'], test: not('coredns.upstream', '127.0.0.53'),
            why: '127.0.0.53 is a loopback address: inside a CoreDNS pod it is CoreDNS itself. At start the loop plugin sends itself a test query, sees it come back, logs [FATAL] plugin/loop: Loop ... detected for zone ".", and exits. The reload plugin hands the new Corefile to the old pods too, so every CoreDNS pod goes into CrashLoopBackOff, kubectl rollout status times out, and every lookup in the cluster fails. 127.0.0.53 is the address of the systemd-resolved stub, which is how this loop usually starts: CoreDNS forwards to a node\'s /etc/resolv.conf that names it.',
            err: ['Waiting for deployment "coredns" rollout to finish: 1 old replicas are pending termination...', 'error: timed out waiting for the condition',
              'command terminated with exit code 2'] },
          { uses: ['coredns.upstream'], test: is('coredns.upstream', '192.0.2.1'),
            why: '10.96.0.10 is the kube-dns Service, which is CoreDNS itself: each CoreDNS pod forwards outside names to the Service, which hands them back to a CoreDNS pod. The loop plugin sees its own test query come back and stops the pod, so both pods go into CrashLoopBackOff a few seconds after they start. kubectl rollout status can still say successfully rolled out, because the pods pass their readiness check first: in the lab, api.payments still answered in those seconds, and getent found no address for shop.example.com. Soon nothing in the cluster resolves.',
            err: ['deployment "coredns" successfully rolled out', 'charge accepted', 'command terminated with exit code 2'] },
        ] },
    ],
    route: ['l_conf', 'l_q', 'l_svc', 'l_fwd'],
    solution: { 'pod.policy': 'ClusterFirst', 'pod.host': 'api.payments', 'coredns.domain': 'cluster.local', 'coredns.upstream': '192.0.2.1' },
    command: 'kubectl apply -f coredns.yaml -f checkout.yaml\nkubectl -n kube-system rollout restart deployment/coredns\nkubectl -n kube-system rollout status deployment/coredns --timeout=120s\nkubectl -n cart wait --for=condition=Ready pod/checkout\nkubectl -n cart exec checkout -- curl -sS http://{{pod.host}}/charge\nkubectl -n cart exec checkout -- getent hosts shop.example.com',
    stdout: ['Warning: resource configmaps/coredns is missing the kubectl.kubernetes.io/last-applied-configuration annotation which is required by kubectl apply. kubectl apply should only be used on resources created declaratively by either kubectl create --save-config or kubectl apply. The missing annotation will be patched automatically.',
      'configmap/coredns configured', 'pod/checkout created', 'deployment.apps/coredns restarted',
      'Waiting for deployment "coredns" rollout to finish: 1 old replicas are pending termination...',
      'Waiting for deployment "coredns" rollout to finish: 1 old replicas are pending termination...',
      'Waiting for deployment "coredns" rollout to finish: 1 old replicas are pending termination...',
      'deployment "coredns" successfully rolled out', 'pod/checkout condition met', 'charge accepted',
      '203.0.113.81      shop.hosting.example.net  shop.hosting.example.net shop.example.com'],
  },
];

// The pack the Builder pages read. Every file in this folder exports one.
export const PACK = {
  key: 'dns',
  order: 2,
  title: 'DNS Builder',
  blurb: 'Publish a zone, delegate it, alias it, route and sign mail with it, and resolve names inside a cluster.',
  topics: ['how_dns_works', 'coredns'],
  scenarios: SCENARIOS,
};
