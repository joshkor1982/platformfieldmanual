// The seven Network Builder stages tell one story about one company network,
// easy to hard, and each follows a packet a little further. Two hosts share
// the office switch; a router, rtr1, joins the office to a server subnet; a
// second router joins a branch office, with routes both ways; rtr1 gets a
// link to the internet provider; source NAT lets the office out through it;
// an app on a new server, web01, listens on the network; and a firewall on
// rtr1 opens one port and keeps a guest network out. Each stage keeps what
// the one before built, so the board grows into the whole network: the
// office and guest hosts in column 1, rtr1 and its two nftables tables in
// column 2, the servers in column 3, the branch in column 4, and the
// internet outside the fence in column 5. Each subnet is a `group`.
//
// The configs are Linux `ip` commands, nftables rulesets and one nginx site,
// the way a junior engineer meets them on a real host. Every address is from
// a private range (RFC 1918) or a documentation range (RFC 5737). The subnet
// arithmetic in the messages comes from the helpers below, not from hand-typed
// numbers, so a message never disagrees with the address it explains.
//
// Every `command`, `stdout` and `err` line was captured in a lab: one Docker
// container with no network of its own (--network none) running Debian 13.8
// on the Linux 6.10 kernel of Docker Desktop, where every host is a network
// namespace and every subnet a Linux bridge, so nothing touched the host's
// network. Tools: iproute2 6.15.0, iputils 20240905 (ping), traceroute 2.1.6,
// nftables 1.1.3, curl 8.14.1 and nginx 1.26.3, with tcpdump 4.99.5 to watch
// the wire. The provider's router and the web server on the internet are
// namespaces too: the provider routes only the addresses it is connected to,
// and the web server is nginx answering with the address a request came from.
// app.example.com resolved through /etc/hosts, and its certificate came from
// a throwaway lab CA the lab trusted. Every combination of options in every
// stage ran, and the pack's messages were checked against what each printed.
// curl ran on a terminal, as a person runs it, so it printed no progress
// meter. Timings, MAC addresses and process ids are from one run; a `stdout`
// or `err` holds the lines that show the result, not every line.

// An IPv4 address as a number, and back.
const toInt = (ip) => ip.split('.').reduce((n, octet) => n * 256 + Number(octet), 0);
const toIp = (n) => [24, 16, 8, 0].map((shift) => Math.floor(n / 2 ** shift) % 256).join('.');

// The network an address sits in for a prefix length: its first and last address.
function block(ip, bits) {
  const size = 2 ** (32 - Number(bits));
  const first = Math.floor(toInt(ip) / size) * size;
  return { cidr: `${toIp(first)}/${bits}`, first: toIp(first), last: toIp(first + size - 1) };
}

// "192.168.10.16/28, the addresses 192.168.10.16 to 192.168.10.31"
const span = (ip, bits) => {
  const range = block(ip, bits);
  return Number(bits) === 32 ? `${ip}/32, which holds one address and nothing else` : `${range.cidr}, the addresses ${range.first} to ${range.last}`;
};

// Whether a network written as a.b.c.d/n contains an address.
const covers = (cidr, ip) => {
  const [base, bits] = cidr.split('/');
  const range = block(base, bits);
  return toInt(ip) >= toInt(range.first) && toInt(ip) <= toInt(range.last);
};

const is = (ref, want) => (get) => get(ref) === want;
const not = (ref, bad) => (get) => get(ref) !== bad;

const LAPTOP = '192.168.10.20';
const FILE01 = '192.168.10.50';
const DB01 = '192.168.20.30';
const WEB01 = '192.168.20.40';
const FILES02 = '192.168.30.40';
const SITE = '198.51.100.10';
const GUEST = '192.168.50.23';
const APP = 'app.example.com';
const ZONE = 'Company Network';
const DOCS = { network: { label: 'Networking', href: '/docs/networking/' }, hardening: { label: 'Linux Hardening', href: '/docs/linux_hardening/' } };
const VERSION = 'The lab ran Debian 13 with iproute2 6.15, iputils 20240905, traceroute 2.1.6, nftables 1.1.3, curl 8.14 and nginx 1.26. You run every command as root.';

// One place for every part on the shared board.
const AT = {
  laptop: { x: 1, y: 1, group: 'office' },
  file: { x: 1, y: 2, group: 'office' },
  guest: { x: 1, y: 4, group: 'guest' },
  rtr1: { x: 2, y: 1, group: 'rtr1' },
  nat: { x: 2, y: 2, group: 'rtr1' },
  fw: { x: 2, y: 3, group: 'rtr1' },
  db: { x: 3, y: 1, group: 'servers' },
  web01: { x: 3, y: 2, group: 'servers' },
  rtr2: { x: 4, y: 1, group: 'branch' },
  files02: { x: 4, y: 2, group: 'branch' },
  isp: { x: 5, y: 1, outside: true },
  site: { x: 5, y: 2, outside: true },
};

// The parts that recur. Each keeps its kind, name and place in every stage.
const laptopPart = (yaml, extra = {}) => ({ id: 'laptop', kind: 'Laptop', name: 'office-pc-50', lang: 'Shell', ...AT.laptop, fixed: true, yaml, options: {}, ...extra });
const rtr1Part = (yaml, extra = {}) => ({ id: 'rtr1', kind: 'Router', name: 'rtr1', lang: 'Shell', ...AT.rtr1, fixed: true, yaml, options: {}, ...extra });
const ispPart = (extra = {}) => ({ id: 'isp', kind: 'Router', name: 'provider', lang: 'Text', ...AT.isp, fixed: true,
  yaml: '# The provider\'s router.\n# eth0  203.0.113.1/30   toward rtr1\n# eth1  198.51.100.1/24  toward the web\n# It routes public addresses only.', options: {}, ...extra });
const sitePart = { id: 'site', kind: 'Server', name: 'web server', lang: 'Text', ...AT.site, fixed: true,
  yaml: `# A web server on the internet, ${SITE}.\n# On port 80 it answers with the address\n# the request came from.`, options: {} };
const web01Part = (yaml, extra = {}) => ({ id: 'web01', kind: 'Server', name: 'web01', lang: 'Text', ...AT.web01, fixed: true, yaml, options: {}, ...extra });

// What the tools print, word for word, in the lab.
const UNREACHABLE = 'ping: connect: Network is unreachable';
const BAD_GATEWAY = 'Error: Nexthop has invalid gateway.';
const LOST = '1 packets transmitted, 0 received, 100% packet loss, time 0ms';
const LOST_ERR = '1 packets transmitted, 0 received, +1 errors, 100% packet loss, time 0ms';
const NET_UNREACH = (from) => `From ${from} icmp_seq=1 Destination Net Unreachable`;
const HOST_UNREACH = (from) => `From ${from} icmp_seq=1 Destination Host Unreachable`;
const CURL_TIMEOUT = 'curl: (28) Connection timed out after 5001 milliseconds';
const CURL_NO_ROUTE = `curl: (7) Failed to connect to ${SITE} port 80 after 0 ms: Could not connect to server`;
const TIMEOUT = 'policy drop discards them, and after five seconds curl gives up.';
const UNROUTED = 'The web server answers, but nobody on the internet routes private addresses, so the reply never gets back, and after five seconds curl gives up.';

// ---------- Stage 1: one subnet ----------

const S1_LAPTOP = `# laptop: give eth0 an address, bring it up,
# test file01, then list what ARP learned.
ip addr add {{addr}}/{{prefix}} dev eth0
ip link set eth0 up
ping -c 1 {{target}}
ip neigh show dev eth0`;

// Rules in the order the laptop meets them: no route at all, a broadcast,
// nobody answering ARP, the laptop answering itself, and no reply coming home.
const notOnLink = (get) => `The laptop is on ${span(get('laptop.addr'), get('laptop.prefix'))}. ${get('laptop.target')} is outside it, and with no router the laptop has no route there, so ping stops before it sends anything.`;
const S1_RULES = [
  { uses: ['laptop.addr', 'laptop.prefix', 'laptop.target'], test: not('laptop.addr', '192.168.11.20'), why: notOnLink, err: UNREACHABLE },
  { uses: ['laptop.prefix', 'laptop.addr', 'laptop.target'], test: (get) => get('laptop.prefix') === '24' || (get('laptop.addr') === FILE01 && get('laptop.target') === FILE01),
    why: notOnLink, err: UNREACHABLE },
  { uses: ['laptop.target'], test: not('laptop.target', '192.168.10.255'),
    why: '192.168.10.255 is the broadcast address of 192.168.10.0/24: it means every host on the subnet at once, not file01. ping refuses to send to it unless you add -b, and says so.',
    err: 'ping: Do you want to ping broadcast? Then -b. If not, check your local firewall rules' },
  { uses: ['laptop.target', 'laptop.addr'], test: (get) => !(get('laptop.target') === '192.168.10.1' && get('laptop.addr') === LAPTOP),
    why: 'No host holds 192.168.10.1: the office has no router yet. The laptop asks the subnet who holds it with ARP, nobody answers, and ping reports Destination Host Unreachable. ip neigh marks the address FAILED.',
    err: [HOST_UNREACH(LAPTOP), LOST_ERR, '192.168.10.1 FAILED'] },
  { uses: ['laptop.addr', 'laptop.target'], test: (get) => !(get('laptop.addr') === FILE01 && get('laptop.target') === '192.168.10.1'),
    why: `The laptop now holds ${FILE01}, file01's own address, and no host holds 192.168.10.1. ARP for 192.168.10.1 gets no answer, and ping reports Destination Host Unreachable from ${FILE01}, the address you gave the laptop. Two hosts must never share one address.`,
    err: [HOST_UNREACH(FILE01), LOST_ERR, '192.168.10.1 FAILED'] },
  { uses: ['laptop.addr', 'laptop.target'], test: (get) => !(get('laptop.addr') === FILE01 && get('laptop.target') === FILE01),
    why: `The laptop now holds ${FILE01} too, so it answers its own ping: the packet never leaves the laptop. ip neigh prints nothing, because the laptop never needed file01's hardware address. Two hosts with one address break each other's traffic.`,
    err: [`64 bytes from ${FILE01}: icmp_seq=1 ttl=64 time=0.009 ms`, '1 packets transmitted, 1 received, 0% packet loss, time 0ms'] },
  { uses: ['file.prefix'], test: is('file.prefix', '24'),
    why: (get) => `file01 is on ${span(FILE01, get('file.prefix'))}. ${LAPTOP} is outside it, so file01 has no route back to the laptop and sends no reply. ARP still worked, so ip neigh shows file01 as REACHABLE: the request got there, and the reply did not.`,
    err: [LOST, `${FILE01} lladdr 02:00:00:00:10:50 REACHABLE`] },
];

// ---------- Stage 2: a router ----------

const S2_LAPTOP = `# laptop: ${LAPTOP}/24 on eth0, from the last
# stage. Send every other subnet to rtr1.
ip route add default via {{gw}}
ping -c 1 ${DB01}`;

const S2_RTR1 = `# rtr1 joins the office and the servers.
ip addr add {{lan}}/24 dev eth0   # office
ip addr add {{srv}}/24 dev eth1   # servers
sysctl -w net.ipv4.ip_forward={{fwd}}`;

const S2_GW_RULES = [
  { uses: ['laptop.gw'], test: (get) => !['192.168.20.1', '192.168.10.255'].includes(get('laptop.gw')),
    why: (get) => `${get('laptop.gw') === '192.168.10.255'
      ? 'ip refuses the route: 192.168.10.255 is the broadcast address of 192.168.10.0/24, not a router.'
      : 'ip refuses the route: a gateway must sit inside a subnet the laptop is on, and 192.168.20.1 is outside 192.168.10.0/24. The laptop can reach rtr1 only at its office address.'} With no default route, ping has no way to ${DB01} and stops at once.`,
    err: [BAD_GATEWAY, UNREACHABLE] },
  { uses: ['laptop.gw'], test: not('laptop.gw', FILE01),
    why: 'The laptop hands its packets to file01, and file01 forwards nothing for other hosts (its net.ipv4.ip_forward is 0). It drops them without a word, and ping reports 100% packet loss.',
    err: LOST },
  { uses: ['rtr1.lan'], test: is('rtr1.lan', '192.168.10.1'),
    why: (get) => `${get('rtr1.lan') === '192.168.10.0' ? '192.168.10.0 is the network address of 192.168.10.0/24, not its first usable address.' : 'rtr1\'s eth0 is on 192.168.11.0/24, not the office subnet.'} No device holds 192.168.10.1, so the laptop's ARP request for its gateway gets no answer, and ping prints Destination Host Unreachable.`,
    err: [HOST_UNREACH(LAPTOP), LOST_ERR] },
];
const S2_FWD_RULES = [
  { uses: ['rtr1.fwd'], test: is('rtr1.fwd', '1'),
    why: 'With net.ipv4.ip_forward=0, rtr1 drops every packet meant for another host and sends no error back, so ping reports 100% packet loss.',
    err: LOST },
  { uses: ['rtr1.srv'], test: is('rtr1.srv', '192.168.20.1'),
    why: `rtr1's eth1 is on 192.168.21.0/24, so rtr1 has no route to ${DB01} and answers the laptop with Destination Net Unreachable. db01's gateway, 192.168.20.1, does not exist either.`,
    err: [NET_UNREACH('192.168.10.1'), LOST_ERR] },
];

// ---------- Stage 3: routes both ways ----------

const S3_RTR1 = `# rtr1, the office router. Forwarding is on.
# eth0  192.168.10.1/24  office
# eth1  192.168.20.1/24  servers
# eth2  10.0.0.1/30      link to rtr2
# No default route yet.
ip route add {{dest}} via {{via}}`;
const S3_RTR2 = `# rtr2, the branch router. Forwarding is on.
# eth0  192.168.30.1/24  branch
# eth1  10.0.0.2/30      link to rtr1
# No default route.
ip route add {{dest}} via {{via}}`;

// A route's destination must be a network address: a host address with a
// prefix length, such as 192.168.30.40/24, is refused. A shorter block can
// leave the host out.
const badDest = (dest, router, missing) => {
  const [base, bits] = dest.split('/');
  const net = block(base, bits);
  if (net.first !== base) return `ip refuses the route on ${router}: Error: Invalid prefix for given prefix length. A route names a network, and the network of ${dest} is ${net.cidr}. So ${router} has no route for ${missing}.`;
  return `${dest} covers only ${net.first} to ${net.last}, and ${missing} is outside it, so ${router} has no route for it.`;
};
// A next hop must be a neighbor on a network the router is attached to.
const badVia = (via, router, neighbor) => (via === '10.0.0.3'
  ? `ip refuses the route on ${router}: Error: Nexthop has invalid gateway. 10.0.0.3 is the broadcast address of 10.0.0.0/30. The only other usable address on that link is ${neighbor}.`
  : `ip refuses the route on ${router}: Error: Nexthop has invalid gateway. ${via} is not on any network ${router} is attached to. A next hop must be a neighbor: on the link between the routers that is ${neighbor}.`);
const OUTBOUND = 'rtr1 answers the laptop with Destination Net Unreachable, and traceroute marks the first hop !N, network unreachable.';
const NO_WAY_HOME = 'The request reaches files02, but its reply dies at rtr2, so ping reports 100% packet loss. traceroute shows rtr1 and then only * * *, no answer, because rtr2\'s own answers cannot get home either.';
const OUT_ERR = [NET_UNREACH('192.168.10.1'), LOST_ERR, ' 1  192.168.10.1  0.016 ms !N * *'];
const HOME_ERR = [LOST, ' 1  192.168.10.1  0.058 ms  0.007 ms  0.006 ms', ' 2  * * *'];

// ---------- Stage 4: the way out ----------

const S4_RTR1 = `# rtr1: eth3 now plugs into the provider.
ip addr add {{wan}}/30 dev eth3
ip link set eth3 up
ip route add default via {{gw}}
curl --connect-timeout 5 http://${SITE}/`;

// ---------- Stage 5: source NAT ----------

const NAT = `# /etc/nftables.conf on rtr1, in part:
# rules for packets that leave rtr1.
table ip nat {
  chain postrouting {
    type nat hook postrouting priority srcnat;
    oifname "{{out}}" {{action}}
  }
}`;
const RTR1_UPLINK = '# rtr1, as built so far. Forwarding is on.\n# eth0  192.168.10.1/24  office\n# eth1  192.168.20.1/24  servers\n# eth2  10.0.0.1/30      link to rtr2\n# eth3  203.0.113.2/30   provider\n# default via 203.0.113.1';

// ---------- Stage 6: a socket on the network ----------

const SITE_CONF = `# /etc/nginx/sites-enabled/app on web01
server {
  listen {{addr}}:{{port}} ssl;
  server_name ${APP};
  ssl_certificate /etc/nginx/tls/app.crt;
  ssl_certificate_key /etc/nginx/tls/app.key;
  default_type text/plain;
  return 200 "hello from web01\\n";
}`;
const SS_HEAD = 'State Recv-Q Send-Q Local Address:Port Peer Address:Port';
const BIND = (port) => [`nginx: [emerg] bind() to ${LAPTOP}:${port} failed (99: Cannot assign requested address)`, 'nginx: configuration file /etc/nginx/nginx.conf test failed'];
const NOT_HERE = `listen names an address on web01 itself, where nginx waits for connections; it does not say who may connect. web01 does not hold ${LAPTOP}, the laptop's address, so the kernel refuses the bind. nginx -t tries the bind and fails, && skips the reload, and the developer's 127.0.0.1:8443 stays. From the laptop, curl fails at once.`;

// ---------- Stage 7: the firewall ----------

const FIREWALL = `# /etc/nftables.conf on rtr1, in part: every
# packet rtr1 forwards passes this chain.
table inet filter {
  chain forward {
    type filter hook forward priority filter;
    policy {{policy}};
    ct state {{ct}} accept
    iifname "eth0" oifname { "eth2", "eth3" } accept
    iifname "eth4" oifname "eth3" accept
    ip saddr {{src}} {{proto}} dport {{port}} accept
  }
}`;

// With policy accept, nothing is dropped, so every check on the laptop's
// request passes; the deny path catches that mistake.
const open = (get) => get('fw.policy') === 'accept';
const guestIn = (get) => open(get) || get('fw.ct') === 'new'
  || (covers(get('fw.src'), GUEST) && get('fw.proto') === 'tcp' && get('fw.port') === '443');

// ---------- The seven stages ----------

export const SCENARIOS = [
  {
    key: 'subnet',
    title: 'Put Two Hosts on One Subnet',
    goal: `The laptop pings file01 at ${FILE01} directly, over the office switch.`,
    story: 'The office starts with one switch, a box that joins the hosts plugged into it into one local network. A host sends straight to any address in its own subnet, a block of addresses that share one network part, and needs a router for everything else. An address and its prefix length together say which subnet a host is on. Before a host sends to a neighbor, it learns the neighbor\'s hardware address, the MAC address of its network interface, with ARP, a broadcast that asks who holds an address.',
    facts: ['The office subnet is 192.168.10.0/24: the addresses 192.168.10.0 to 192.168.10.255. The first names the network itself, and the last is the broadcast address, which means every host on the subnet at once.',
      `file01 holds ${FILE01}. No other host uses the office subnet yet, and there is no router.`,
      'The prefix length counts the leading bits that name the network. /24 keeps the first three numbers fixed and leaves 256 addresses; /28 is a block of 16 addresses; /32 is one address.',
      'eth0 is the laptop\'s network interface. ip addr add gives it an address with a prefix length, and ip link set eth0 up turns it on.',
      'ping sends an echo request, a small test packet, and waits for the echo reply. -c 1 sends one. ip neigh show lists the hardware addresses the laptop learned through ARP.',
      VERSION],
    success: `The reply comes from file01, and ip neigh shows file01's hardware address: the packet crossed the switch to file01 and back, with no router in between.`,
    learn: [DOCS.network],
    verb: 'Run ping', output: 'Laptop Terminal', zone: ZONE,
    parts: [
      laptopPart(S1_LAPTOP, { options: { addr: [LAPTOP, '192.168.11.20', FILE01], prefix: ['24', '28', '32'], target: [FILE01, '192.168.10.255', '192.168.10.1'] } }),
      { id: 'file', kind: 'Server', name: 'file01', lang: 'Shell', ...AT.file,
        yaml: `# file01, the office file server.\nip addr add ${FILE01}/{{prefix}} dev eth0`,
        options: { prefix: ['24', '28', '32'] } },
    ],
    links: [
      { id: 'l_lan', from: 'laptop', to: 'file', label: 'same subnet',
        ok: 'Both hosts are on 192.168.10.0/24, so each sends straight to the other.', rules: S1_RULES },
    ],
    route: ['l_lan'],
    solution: { 'laptop.addr': LAPTOP, 'laptop.prefix': '24', 'laptop.target': FILE01, 'file.prefix': '24' },
    command: 'ip addr add {{laptop.addr}}/{{laptop.prefix}} dev eth0\nip link set eth0 up\nping -c 1 {{laptop.target}}\nip neigh show dev eth0',
    stdout: [`PING ${FILE01} (${FILE01}) 56(84) bytes of data.`, `64 bytes from ${FILE01}: icmp_seq=1 ttl=64 time=0.036 ms`, '',
      `--- ${FILE01} ping statistics ---`, '1 packets transmitted, 1 received, 0% packet loss, time 0ms',
      'rtt min/avg/max/mdev = 0.036/0.036/0.036/0.000 ms', `${FILE01} lladdr 02:00:00:00:10:50 REACHABLE`],
  },
  {
    key: 'gateway',
    title: 'Reach Another Subnet Through a Router',
    goal: `The laptop pings db01 at ${DB01}, on the server subnet.`,
    story: 'The servers move to their own subnet, 192.168.20.0/24, and a router, rtr1, joins it to the office: it has one network interface on each subnet and passes packets between them. A host cannot send straight to an address outside its subnet, so it hands those packets to its default gateway, the router its default route points at. The gateway must be an address the host reaches directly, inside its own subnet.',
    facts: [`The laptop is ${LAPTOP}/24, as you set it up in the last stage.`,
      `db01 is ${DB01}/24. It already sends everything outside its subnet to 192.168.20.1.`,
      'rtr1 takes the first usable address on each subnet, the one after the network address. Its eth0 faces the office and its eth1 faces the servers.',
      `file01 (${FILE01}) is a server, not a router: its net.ipv4.ip_forward is 0.`,
      'A Linux host forwards packets meant for other hosts only when the kernel setting net.ipv4.ip_forward is 1. sysctl -w changes such a setting.',
      'Every router that forwards a packet lowers its TTL, time to live, by one. Linux sends replies with a TTL of 64.',
      VERSION],
    success: `The reply arrives with ttl=63: db01 sent it with 64, and one router, rtr1, forwarded it.`,
    learn: [DOCS.network],
    verb: 'Run ping', output: 'Laptop Terminal', zone: ZONE,
    parts: [
      laptopPart(S2_LAPTOP, { options: { gw: ['192.168.10.1', '192.168.20.1', FILE01, '192.168.10.255'] } }),
      rtr1Part(S2_RTR1, { fixed: false, options: { lan: ['192.168.10.1', '192.168.10.0', '192.168.11.1'], srv: ['192.168.20.1', '192.168.21.1'], fwd: ['0', '1'] } }),
      { id: 'db', kind: 'Server', name: 'db01', lang: 'Shell', ...AT.db, fixed: true,
        yaml: `# db01, the database server.\nip addr add ${DB01}/24 dev eth0\nip route add default via 192.168.20.1`, options: {} },
    ],
    links: [
      { id: 'l_gw', from: 'laptop', to: 'rtr1', label: 'default gateway',
        ok: 'The laptop sends every packet for another subnet to rtr1 at 192.168.10.1.', rules: S2_GW_RULES },
      { id: 'l_fwd', from: 'rtr1', to: 'db', label: 'forwards',
        ok: 'rtr1 forwards the packet onto the server subnet, and db01 replies through 192.168.20.1.', rules: S2_FWD_RULES },
    ],
    route: ['l_gw', 'l_fwd'],
    solution: { 'laptop.gw': '192.168.10.1', 'rtr1.lan': '192.168.10.1', 'rtr1.srv': '192.168.20.1', 'rtr1.fwd': '1' },
    command: `ip route add default via {{laptop.gw}}\nping -c 1 ${DB01}`,
    stdout: [`PING ${DB01} (${DB01}) 56(84) bytes of data.`, `64 bytes from ${DB01}: icmp_seq=1 ttl=63 time=0.056 ms`, '',
      `--- ${DB01} ping statistics ---`, '1 packets transmitted, 1 received, 0% packet loss, time 0ms', 'rtt min/avg/max/mdev = 0.056/0.056/0.056/0.000 ms'],
  },
  {
    key: 'routes',
    title: 'Route Between Two Sites, Both Ways',
    goal: `The laptop in the office pings files02 at ${FILES02}, in the branch.`,
    story: 'A branch office joins the network over a point-to-point link, a tiny subnet with only the two routers on it. Neither router knows the subnet on the far side until you add a route: a destination network and the next hop, the neighbor that knows the way. A ping is two trips: the request needs a route to the branch, and the reply needs a route back to the office.',
    facts: [`The office is 192.168.10.0/24. The laptop is ${LAPTOP}, and its default gateway is rtr1 at 192.168.10.1.`,
      `The branch is 192.168.30.0/24. files02 is ${FILES02}, and its default gateway is rtr2 at 192.168.30.1.`,
      'The routers share the link 10.0.0.0/30: four addresses, 10.0.0.0 to 10.0.0.3. The first names the network and the last is its broadcast address; rtr1 is 10.0.0.1 and rtr2 is 10.0.0.2.',
      'A next hop must be a neighbor: an address on a network the router itself is attached to.',
      'traceroute sends probes that expire one router further each time, so each router on the path answers in turn and it lists the hops in order. -n prints addresses without looking up names.',
      VERSION],
    success: `The reply arrives with ttl=62, because two routers forwarded it, and traceroute lists the path: rtr1, rtr2, then files02.`,
    learn: [DOCS.network],
    verb: 'Run ping', output: 'Laptop Terminal', zone: ZONE,
    parts: [
      laptopPart(`# laptop: ${LAPTOP}/24, default via 192.168.10.1\nping -c 1 ${FILES02}\ntraceroute -n ${FILES02}`),
      rtr1Part(S3_RTR1, { options: { dest: ['192.168.30.0/24', '192.168.30.40/24', '192.168.30.0/28'], via: ['10.0.0.2', '10.0.0.3', '192.168.30.1'] } }),
      { id: 'rtr2', kind: 'Router', name: 'rtr2', lang: 'Shell', ...AT.rtr2, yaml: S3_RTR2,
        options: { dest: ['192.168.10.0/24', '192.168.10.20/24', '192.168.10.0/28'], via: ['10.0.0.1', '10.0.0.3', '192.168.10.1'] } },
      { id: 'files02', kind: 'Server', name: 'files02', lang: 'Shell', ...AT.files02, fixed: true,
        yaml: `# files02, the branch file server.\nip addr add ${FILES02}/24 dev eth0\nip route add default via 192.168.30.1`, options: {} },
    ],
    links: [
      { id: 'l_gw', from: 'laptop', to: 'rtr1', label: 'default gateway',
        ok: 'The laptop hands the packet to rtr1, its default gateway.', rules: [] },
      { id: 'l_route', from: 'rtr1', to: 'rtr2', label: 'route to branch',
        ok: 'rtr1 sends packets for 192.168.30.0/24 across the link to rtr2.',
        rules: [
          { uses: ['rtr1.dest'], test: is('rtr1.dest', '192.168.30.0/24'), why: (get) => `${badDest(get('rtr1.dest'), 'rtr1', FILES02)} ${OUTBOUND}`, err: OUT_ERR },
          { uses: ['rtr1.via'], test: is('rtr1.via', '10.0.0.2'), why: (get) => `${badVia(get('rtr1.via'), 'rtr1', '10.0.0.2, rtr2')} So rtr1 has no route to the branch. ${OUTBOUND}`, err: OUT_ERR },
        ] },
      { id: 'l_lan', from: 'rtr2', to: 'files02', label: 'on its subnet',
        ok: 'files02 is on rtr2\'s own subnet, so rtr2 delivers the packet directly.', rules: [] },
      { id: 'l_reply', from: 'files02', to: 'laptop', label: 'reply', needs: ['rtr1', 'rtr2'],
        ok: 'files02 replies through rtr2, and rtr2 sends 192.168.10.0/24 back to rtr1.',
        rules: [
          { uses: ['rtr2.dest'], test: is('rtr2.dest', '192.168.10.0/24'), why: (get) => `${badDest(get('rtr2.dest'), 'rtr2', LAPTOP)} ${NO_WAY_HOME}`, err: HOME_ERR },
          { uses: ['rtr2.via'], test: is('rtr2.via', '10.0.0.1'), why: (get) => `${badVia(get('rtr2.via'), 'rtr2', '10.0.0.1, rtr1')} So rtr2 has no route back to the office. ${NO_WAY_HOME}`, err: HOME_ERR },
        ] },
    ],
    route: ['l_gw', 'l_route', 'l_lan', 'l_reply'],
    solution: { 'rtr1.dest': '192.168.30.0/24', 'rtr1.via': '10.0.0.2', 'rtr2.dest': '192.168.10.0/24', 'rtr2.via': '10.0.0.1' },
    command: `ping -c 1 ${FILES02}\ntraceroute -n ${FILES02}`,
    stdout: [`PING ${FILES02} (${FILES02}) 56(84) bytes of data.`, `64 bytes from ${FILES02}: icmp_seq=1 ttl=62 time=0.094 ms`, '',
      `--- ${FILES02} ping statistics ---`, '1 packets transmitted, 1 received, 0% packet loss, time 0ms', 'rtt min/avg/max/mdev = 0.094/0.094/0.094/0.000 ms',
      `traceroute to ${FILES02} (${FILES02}), 30 hops max, 60 byte packets`,
      ' 1  192.168.10.1  0.022 ms  0.004 ms  0.004 ms', ' 2  10.0.0.2  0.016 ms  0.005 ms  0.005 ms', ` 3  ${FILES02}  0.030 ms  0.008 ms  0.007 ms`],
  },
  {
    key: 'uplink',
    title: 'Give the Router a Way to the Internet',
    goal: `rtr1 itself fetches a page from the web server at ${SITE}, on the internet.`,
    story: 'The company buys internet access. The provider runs a cable to a new interface on rtr1, eth3, and gives rtr1 a public address, one the internet routes, on a small link subnet. rtr1 still knows only the subnets it is attached to and the branch, so it also needs a default route: everything it has no better route for goes to the provider\'s router, which knows the rest of the internet.',
    facts: ['The provider gave rtr1 the link 203.0.113.0/30: four addresses, of which 203.0.113.1 and 203.0.113.2 are usable. The provider\'s router already holds 203.0.113.1.',
      'A default route, like any route, names the next router on the way, not the final destination.',
      'curl fetches a URL and prints what the server sends back. --connect-timeout 5 makes it give up after five seconds when nobody answers; without it, curl waits until the kernel gives up, about two minutes on Linux.',
      `The web server at ${SITE} answers with the address the request came from.`,
      VERSION],
    success: 'The web server sees the request come from 203.0.113.2, rtr1\'s public address, and its answer comes back the same way.',
    learn: [DOCS.network],
    verb: 'Run curl', output: 'rtr1 Terminal', zone: ZONE,
    parts: [
      rtr1Part(S4_RTR1, { options: { wan: ['203.0.113.2', '203.0.113.1', '203.0.113.5'], gw: ['203.0.113.1', '203.0.113.3', SITE] } }),
      ispPart({ fixed: false }),
      sitePart,
    ],
    links: [
      { id: 'l_wan', from: 'rtr1', to: 'isp', label: 'default route',
        ok: 'rtr1 holds 203.0.113.2 on the provider link and sends everything else to 203.0.113.1.',
        rules: [
          { uses: ['rtr1.wan', 'rtr1.gw'], test: not('rtr1.wan', '203.0.113.5'),
            why: (get) => `With 203.0.113.5/30, rtr1's eth3 is on ${span('203.0.113.5', 30)}, not the provider's link, 203.0.113.0/30. ${get('rtr1.gw')} is not on any network rtr1 is attached to, so ip refuses the default route, and with no route to ${SITE} curl fails at once.`,
            err: [BAD_GATEWAY, CURL_NO_ROUTE] },
          { uses: ['rtr1.gw'], test: is('rtr1.gw', '203.0.113.1'),
            why: (get) => `${get('rtr1.gw') === '203.0.113.3'
              ? 'ip refuses the route: 203.0.113.3 is the broadcast address of 203.0.113.0/30, not a router.'
              : `ip refuses the route: ${SITE} is not on any network rtr1 is attached to. The default route names the next router, 203.0.113.1, not the final destination.`} With no route to ${SITE}, curl fails at once.`,
            err: [BAD_GATEWAY, CURL_NO_ROUTE] },
          { uses: ['rtr1.wan'], test: not('rtr1.wan', '203.0.113.1'),
            why: `203.0.113.1 is the provider router's own address. With rtr1 holding it too, ip accepts a route via 203.0.113.1, but to rtr1 that address is itself, so it treats ${SITE} as a neighbor on eth3 and asks for it with ARP. Nobody on the link holds it, and after about three seconds curl gives up. The other usable address of 203.0.113.0/30 is 203.0.113.2.`,
            err: `curl: (7) Failed to connect to ${SITE} port 80 after 3108 ms: Could not connect to server` },
        ] },
      { id: 'l_web', from: 'isp', to: 'site', label: 'internet',
        ok: `The provider carries the request to ${SITE}, and the answer comes back to 203.0.113.2.`, rules: [] },
    ],
    route: ['l_wan', 'l_web'],
    solution: { 'rtr1.wan': '203.0.113.2', 'rtr1.gw': '203.0.113.1' },
    command: `ip addr add {{rtr1.wan}}/30 dev eth3\nip link set eth3 up\nip route add default via {{rtr1.gw}}\ncurl --connect-timeout 5 http://${SITE}/`,
    stdout: ['you came from 203.0.113.2'],
  },
  {
    key: 'nat',
    title: 'Share One Public Address With Source NAT',
    goal: `The laptop fetches the page from ${SITE}, through rtr1.`,
    story: 'rtr1 reaches the internet now, but the laptop does not: its address, 192.168.10.20, is private, and no router on the internet carries traffic back to private addresses. Source NAT, network address translation, fixes that: rtr1 rewrites the source of each packet it sends out to its own public address, and connection tracking, the kernel\'s table of open connections, turns the replies back to the laptop. You write the rule in nftables, the Linux packet filter.',
    facts: [`The laptop is ${LAPTOP}/24, and its default gateway is rtr1 at 192.168.10.1.`,
      'On rtr1, eth0 faces the office and eth3 faces the provider, as the last stage built it.',
      'In nftables, a table holds chains, and a chain hooks into one point of the kernel\'s path. The postrouting hook runs on packets just before they leave, once the kernel knows the interface they leave by; oifname matches that interface.',
      'masquerade rewrites the source address to the address of the interface the packet leaves by. snat to rewrites it to the address you name. accept lets the packet go unchanged.',
      'The internet routes only public addresses. 192.168.0.0/16 is private.',
      VERSION],
    success: `The web server sees the request come from 203.0.113.2, rtr1's public address, and connection tracking hands the answer back to ${LAPTOP}.`,
    learn: [DOCS.network],
    verb: 'Run curl', output: 'Laptop Terminal', zone: ZONE,
    parts: [
      laptopPart(`# laptop: ${LAPTOP}/24, default via\n# rtr1 at 192.168.10.1.\ncurl --connect-timeout 5 http://${SITE}/`),
      rtr1Part(RTR1_UPLINK, { lang: 'Text' }),
      { id: 'nat', kind: 'NAT Rules', name: 'nat table', icon: 'firewall', lang: 'nftables', ...AT.nat, yaml: NAT,
        options: { out: ['eth3', 'eth0'], action: ['masquerade', 'accept', 'snat to 192.168.10.1'] } },
      ispPart(),
      sitePart,
    ],
    links: [
      { id: 'l_gw', from: 'laptop', to: 'rtr1', label: 'default gateway',
        ok: 'The laptop hands the packet to rtr1, its default gateway.', rules: [] },
      { id: 'l_nat', from: 'rtr1', to: 'nat', label: 'source NAT', kind: 'ref',
        ok: 'Packets leaving by eth3 get eth3\'s public address as their source, and connection tracking maps the replies back to the laptop.',
        rules: [
          { uses: ['nat.out'], test: is('nat.out', 'eth3'),
            why: `The rule matches only packets that leave by eth0, the office side. Packets to the internet leave by eth3 untouched, still carrying the private source ${LAPTOP}. ${UNROUTED}`,
            err: CURL_TIMEOUT },
          { uses: ['nat.action'], test: is('nat.action', 'masquerade'),
            why: (get) => (get('nat.action') === 'accept'
              ? `accept lets the packets go without rewriting anything. They leave by eth3 still carrying the private source ${LAPTOP}. ${UNROUTED}`
              : `The rule rewrites the source to 192.168.10.1, rtr1's office address. That is private too. ${UNROUTED} masquerade uses the public address of eth3 instead.`),
            err: CURL_TIMEOUT },
        ] },
      { id: 'l_wan', from: 'rtr1', to: 'isp', label: 'default route',
        ok: 'rtr1 sends the rewritten packet to the provider at 203.0.113.1.', rules: [] },
      { id: 'l_web', from: 'isp', to: 'site', label: 'internet',
        ok: `The provider carries the request to ${SITE}, and the answer comes back to 203.0.113.2.`, rules: [] },
    ],
    route: ['l_gw', 'l_nat', 'l_wan', 'l_web'],
    solution: { 'nat.out': 'eth3', 'nat.action': 'masquerade' },
    command: `curl --connect-timeout 5 http://${SITE}/`,
    stdout: ['you came from 203.0.113.2'],
  },
  {
    key: 'listen',
    title: 'Make the App Listen on the Network',
    goal: `The app on web01 answers https://${APP}/ from the office, on port 443.`,
    story: `A new server, web01, joins the server subnet to run the company's app with nginx, a web server. The app speaks HTTPS, encrypted web traffic carried over TCP connections. A program receives connections through a listening socket, an address and port it binds to on its own host. A developer set the app up to listen on 127.0.0.1:8443 while testing it on web01 itself, so nothing else can reach it. You change the listen line, check the file, reload nginx, and look at the socket.`,
    facts: [`web01 is ${WEB01} on the server subnet, and ${APP} resolves to it.`,
      'curl https:// connects to TCP port 443 unless the URL names another port.',
      'listen takes an address and port on web01 itself. 127.0.0.1 is the loopback address, which reaches only programs on the same host; 0.0.0.0 means every address the host holds.',
      'nginx -t tests the configuration, including whether nginx can bind every listen address. && runs the next command only when the one before succeeds. nginx -s reload makes the running nginx read its files again.',
      'ss -tln lists listening TCP sockets with numeric addresses; sport = :443 keeps only those on port 443.',
      VERSION],
    success: `ss shows nginx listening on 0.0.0.0:443, and from the laptop curl https://${APP}/ prints hello from web01.`,
    learn: [DOCS.network],
    verb: 'Reload nginx', output: 'web01 Terminal', zone: ZONE,
    parts: [
      laptopPart(`# laptop: ${LAPTOP}, on the office subnet.\ncurl --connect-timeout 5 https://${APP}/`),
      rtr1Part('# rtr1 forwards between the office and the\n# servers, as built in the earlier stages.', { lang: 'Text' }),
      web01Part(SITE_CONF, { fixed: false, lang: 'nginx', options: { addr: ['0.0.0.0', '127.0.0.1', LAPTOP], port: ['443', '8443'] } }),
    ],
    links: [
      { id: 'l_gw', from: 'laptop', to: 'rtr1', label: 'default gateway',
        ok: 'The laptop hands the packet to rtr1, and rtr1 forwards it to the server subnet.', rules: [] },
      { id: 'l_listen', from: 'rtr1', to: 'web01', label: 'tcp 443',
        ok: `nginx listens on every address of web01, port 443, so the connection to ${WEB01}:443 finds it.`,
        rules: [
          { uses: ['web01.addr', 'web01.port'], test: (get) => !(get('web01.addr') === LAPTOP && get('web01.port') === '443'), why: NOT_HERE, err: BIND('443') },
          { uses: ['web01.addr', 'web01.port'], test: (get) => !(get('web01.addr') === LAPTOP && get('web01.port') === '8443'), why: NOT_HERE, err: BIND('8443') },
          { uses: ['web01.port'], test: is('web01.port', '443'),
            why: `ss lists nothing on port 443. curl https:// connects to port 443, where nothing listens, so web01 answers with a reset, a TCP refusal, and curl fails at once. The URL names no port, so the app must listen on 443.`,
            err: SS_HEAD },
          { uses: ['web01.addr'], test: is('web01.addr', '0.0.0.0'),
            why: `nginx listens on 127.0.0.1, the loopback address, which only programs on web01 itself can reach. A connection from the laptop to ${WEB01} port 443 finds nothing listening there, web01 answers with a reset, and curl fails at once. 0.0.0.0 listens on every address web01 holds.`,
            err: ['State  Recv-Q Send-Q Local Address:Port Peer Address:Port', 'LISTEN 0      511        127.0.0.1:443       0.0.0.0:*'] },
        ] },
    ],
    route: ['l_gw', 'l_listen'],
    solution: { 'web01.addr': '0.0.0.0', 'web01.port': '443' },
    command: 'nginx -t && nginx -s reload\nss -tln \'sport = :443\'',
    stdout: ['nginx: the configuration file /etc/nginx/nginx.conf syntax is ok', 'nginx: configuration file /etc/nginx/nginx.conf test is successful',
      '2026/12/23 09:14:28 [notice] 60310#60310: signal process started',
      'State  Recv-Q Send-Q Local Address:Port Peer Address:Port', 'LISTEN 0      511          0.0.0.0:443       0.0.0.0:*'],
  },
  {
    key: 'firewall',
    title: 'Open One Port and Keep the Rest Shut',
    goal: `Office laptops reach the app on web01 over HTTPS, and guest phones do not reach web01 at all.`,
    story: 'A guest Wi-Fi subnet now hangs off rtr1 too, and routing joins every subnet to every other. A firewall on rtr1 decides which forwarded packets pass: the forward chain, where nftables checks its rules top to bottom. The chain\'s policy decides for any packet no rule matched. The team\'s rule: the office may reach the branch and the internet, guests may reach only the internet, and on the server subnet only HTTPS is open, and only to the office.',
    facts: [`web01 is ${WEB01} on the server subnet, behind rtr1's eth1, and ${APP} resolves to it. It serves HTTPS over TCP port 443, and not HTTP/3, which would use UDP.`,
      `Office laptops are on 192.168.10.0/24, behind eth0. Guest phones are on 192.168.50.0/24, behind eth4; this one is ${GUEST}.`,
      'In nftables the first rule that says accept or drop ends the check. policy drop discards any packet no rule accepted. iifname matches the interface a packet came in by, and oifname the one it leaves by.',
      'Connection tracking marks the first packet of a connection new and every later packet, the replies included, established; related covers the error messages that belong to a connection. A reply crosses the forward chain on its way back too.',
      VERSION],
    success: `curl prints hello from web01 on the laptop, and the guest phone's connection to web01 times out, as intended.`,
    learn: [DOCS.network, DOCS.hardening],
    verb: 'Run curl', output: 'Laptop Terminal', zone: ZONE,
    parts: [
      laptopPart(`# laptop: ${LAPTOP}, on the office subnet.\ncurl --connect-timeout 5 https://${APP}/`),
      { id: 'guest', kind: 'Phone', name: 'guest phone', icon: 'user', lang: 'Shell', ...AT.guest, fixed: true,
        yaml: `# A guest phone, ${GUEST}.\n# It has no business on web01.\ncurl --connect-timeout 5 https://${APP}/`, options: {} },
      rtr1Part('# rtr1, as built so far, plus:\n# eth4  192.168.50.1/24  guest Wi-Fi', { lang: 'Text' }),
      { id: 'fw', kind: 'Firewall', name: 'filter table', lang: 'nftables', ...AT.fw, yaml: FIREWALL,
        options: { policy: ['drop', 'accept'], ct: ['established,related', 'new'],
          src: ['192.168.10.0/24', '192.168.0.0/16', '192.168.50.0/24'], proto: ['tcp', 'udp'], port: ['443', '80', '22'] } },
      web01Part('# web01: nginx listens on 0.0.0.0:443,\n# as the last stage set it.'),
    ],
    links: [
      { id: 'l_gw', from: 'laptop', to: 'rtr1', label: 'default gateway',
        ok: 'The laptop hands the packet to rtr1, its default gateway.', rules: [] },
      { id: 'l_hook', from: 'rtr1', to: 'fw', label: 'forward chain', kind: 'ref',
        ok: 'Every packet rtr1 forwards passes the forward chain.', rules: [] },
      { id: 'l_fwd', from: 'rtr1', to: 'web01', label: 'tcp 443', needs: ['fw'],
        ok: 'The rule lets the office in on TCP 443, connection tracking lets the replies out, and nginx answers.',
        rules: [
          { uses: ['fw.policy', 'fw.ct'], test: (get) => open(get) || get('fw.ct') === 'established,related',
            why: `The laptop's first packet matches ct state new and passes, but web01's replies are established, not new. No rule accepts them, ${TIMEOUT}`,
            err: CURL_TIMEOUT },
          { uses: ['fw.policy', 'fw.src'], test: (get) => open(get) || covers(get('fw.src'), LAPTOP),
            why: `The rule accepts only 192.168.50.0/24, the guest subnet. The laptop's packets match no rule, ${TIMEOUT}`,
            err: CURL_TIMEOUT },
          { uses: ['fw.policy', 'fw.proto'], test: (get) => open(get) || get('fw.proto') === 'tcp',
            why: `HTTPS here runs over TCP, and the rule matches UDP. The laptop's TCP packets match no rule, ${TIMEOUT}`,
            err: CURL_TIMEOUT },
          { uses: ['fw.policy', 'fw.port'], test: (get) => open(get) || get('fw.port') === '443',
            why: (get) => `The rule opens port ${get('fw.port')}${get('fw.port') === '80' ? ', plain HTTP' : ', SSH'}. curl connects to 443 for https://, so the packets match no rule, ${TIMEOUT}`,
            err: CURL_TIMEOUT },
        ] },
      { id: 'l_deny', from: 'guest', to: 'web01', label: 'must be blocked', kind: 'deny', needs: ['fw', 'rtr1'],
        ok: 'The forward chain drops the guest phone\'s packets to web01, and its connection times out, as intended.',
        rules: [
          { uses: ['fw.policy', 'fw.ct', 'fw.src', 'fw.proto', 'fw.port'], test: (get) => !guestIn(get),
            why: (get) => {
              if (open(get)) return 'With policy accept, every packet no rule matched passes, so the guest phone reaches web01 and gets the app\'s page. A firewall that must block starts from drop.';
              if (get('fw.ct') === 'new') return 'ct state new accept lets the first packet of every new connection through, from any address, so the guest phone\'s packets reach web01. Only the dropped replies stop its connection, and a firewall that must keep guests out cannot lean on that.';
              const [base, bits] = get('fw.src').split('/');
              return `The rule accepts ${span(base, bits)}, which includes the guest phone at ${GUEST}. The guest phone reaches web01 and gets the app's page.`;
            } },
        ] },
    ],
    route: ['l_gw', 'l_fwd'],
    solution: { 'fw.policy': 'drop', 'fw.ct': 'established,related', 'fw.src': '192.168.10.0/24', 'fw.proto': 'tcp', 'fw.port': '443' },
    command: `curl --connect-timeout 5 https://${APP}/`,
    stdout: ['hello from web01'],
  },
];

// The pack the Builder pages read. Every file in this folder exports one.
export const PACK = {
  key: 'networking',
  order: 3,
  title: 'Network Builder',
  // The seven stages build one network: each keeps what the last one built.
  grows: true,
  blurb: 'Address hosts, route between subnets, share one public address and open one port, a packet at a time.',
  topics: ['networking'],
  scenarios: SCENARIOS,
};
