// The five Subnet Builder stages, easy to hard. Each one works the address
// arithmetic a little further: read a prefix and join a rack, size a subnet
// on-premises and in AWS, split one block for three teams, summarize four
// subnets into one route, and plan a Kubernetes cluster's ranges so that none
// of them overlap.
//
// The Network Builder pack covers how packets move (gateways, routes, NAT,
// firewalls). This pack covers the numbers: which addresses a prefix holds,
// how many hosts fit, and where two ranges collide. The commands are the tools
// you check that arithmetic with: ipcalc, ip addr and ip route get, the AWS
// CLI, kubeadm and Python's ipaddress module. Every network, broadcast, usable
// range and count in a message comes from the helpers below, never from a
// hand-typed number, so a message cannot disagree with its own address. Every
// address is private (RFC 1918) or from a documentation range (RFC 5737).
//
// The stages share one company address plan (10.20.0.0/16, with the
// datacenter in 10.20.4.0/22), but each board is a different view at a
// different scale: a rack, a sizing request, a router's VLANs, the WAN, a
// cluster plan. Few parts recur, so the pack does not set `grows`, and each
// stage draws its own board.
//
// Every `command`, `stdout` and `err` line was captured in a lab: one Docker
// container with no network of its own (--network none) running Debian 13.8 on
// the Linux 6.10 kernel of Docker Desktop, where every host is a network
// namespace and every rack or link a Linux bridge or veth pair. Tools: ipcalc
// 0.51, iproute2 6.15.0, iputils 20240905 (ping and arping), nftables 1.1.3,
// curl 8.14, Python 3.13.5, kubeadm v1.38.0 and AWS CLI 2.44.7. The AWS CLI
// ran against moto 5.2.7, a local EC2 emulator, in the same container: its
// AvailableIpAddressCount and the query output match what AWS documents, but
// moto accepts a /29 and the five reserved addresses where AWS refuses them,
// so no `err` here quotes AWS, and the lab passed moto's own VPC, subnet and
// image ids in place of the ones on the cards. Every combination of options
// in every stage ran, and the messages were checked against what each one
// printed. MAC addresses and timings are from one run; a `stdout` or `err`
// holds the lines that show the result, not every line.

// An IPv4 address as a number, and back.
const toInt = (ip) => ip.split('.').reduce((n, octet) => n * 256 + Number(octet), 0);
const toIp = (n) => [24, 16, 8, 0].map((shift) => Math.floor(n / 2 ** shift) % 256).join('.');
const plus = (ip, n) => toIp(toInt(ip) + n);
const at = (ip, bits) => `${ip}/${bits}`;

// The block an address/prefix sits in: its network address, its broadcast
// address, its size and the hosts it holds after those two.
function block(cidr) {
  const [ip, bits] = cidr.split('/');
  const size = 2 ** (32 - Number(bits));
  const start = Math.floor(toInt(ip) / size) * size;
  return { cidr: at(toIp(start), bits), bits: Number(bits), size, start, end: start + size - 1,
    first: toIp(start), last: toIp(start + size - 1), usable: size - 2 };
}
const firstHost = (cidr) => plus(block(cidr).first, 1);
const lastHost = (cidr) => plus(block(cidr).last, -1);
const isNetwork = (cidr) => block(cidr).first === cidr.split('/')[0];
const inside = (cidr, ip) => toInt(ip) >= block(cidr).start && toInt(ip) <= block(cidr).end;
const within = (outer, inner) => inside(outer, block(inner).first) && inside(outer, block(inner).last);
const overlaps = (a, b) => block(a).start <= block(b).end && block(b).start <= block(a).end;
const runs = (cidr) => `${block(cidr).cidr} runs from ${block(cidr).first} to ${block(cidr).last}`;
const span = (cidr) => `${block(cidr).cidr}, the addresses ${block(cidr).first} to ${block(cidr).last}`;

// The longest prefix whose block holds `count` addresses after `reserved` ones.
const fit = (count, reserved) => {
  for (let bits = 32; bits >= 0; bits -= 1) if (2 ** (32 - bits) - reserved >= count) return bits;
  return 0;
};

// The smallest single block that covers every network in a list.
function summarize(cidrs) {
  const lo = Math.min(...cidrs.map((c) => block(c).start));
  const hi = Math.max(...cidrs.map((c) => block(c).end));
  for (let bits = 32; bits >= 0; bits -= 1) {
    const b = block(at(toIp(lo), bits));
    if (b.start <= lo && b.end >= hi) return b.cidr;
  }
  return '0.0.0.0/0';
}

// Variable length subnetting: the biggest need first, each block right after
// the one before. Blocks placed largest first always start on their own size.
function vlsm(base, needs) {
  let next = block(base).start;
  const out = {};
  for (const [key, count] of Object.entries(needs).sort((a, b) => b[1] - a[1])) {
    const b = block(at(toIp(next), fit(count, 2)));
    out[key] = b.cidr;
    next = b.end + 1;
  }
  return out;
}

const is = (ref, want) => (get) => get(ref) === want;
const not = (ref, bad) => (get) => get(ref) !== bad;

// What the tools print, word for word, in the lab.
const UNREACHABLE = 'ping: connect: Network is unreachable';
const LOST = '1 packets transmitted, 0 received, 100% packet loss, time 0ms';
const BAD_PREFIX = 'Error: Invalid prefix for given prefix length.';
// ipcalc 0.51 without colour or binary (-nb). It still prints the address
// class, a label from before prefixes existed.
const ipcalc = (cidr) => {
  const b = block(cidr);
  const mask = toIp(2 ** 32 - b.size);
  return [`Address:   ${cidr.split('/')[0]}`, `Netmask:   ${mask} = ${b.bits}`, `Wildcard:  ${toIp(b.size - 1)}`, '=>',
    `Network:   ${b.cidr}`, `HostMin:   ${firstHost(cidr)}`, `HostMax:   ${lastHost(cidr)}`, `Broadcast: ${b.last}`, hostsNet(b.usable), ''];
};
const hostsNet = (n) => `Hosts/Net: ${String(n).padEnd(22)}Class A, Private Internet`;
// ip route get: the route the kernel would use for an address.
const routeGet = (ip, via, dev, src) => `${ip} via ${via} dev ${dev} src ${src} uid 0`;

// Stage 1: one rack of a /24.
const LAN = '10.20.4.0/24';
const RACK = '10.20.4.64/26';
const APP01 = '10.20.4.77';
const BUILD01 = '10.20.4.200';
const ROUTER = firstHost(RACK);
const APP02 = lastHost(RACK);
const BCAST = block(RACK).last;
const FAR = lastHost(LAN);
const RACK_STARTS = Array.from({ length: 256 / block(RACK).size }, (_, i) => `.${i * block(RACK).size}`);

// Stage 2: sizing on-premises and in AWS.
const PRINTERS = '10.20.5.32/27';
const LAB_BASE = '10.20.5.0';
const LAB_NEED = 30;
const LAB_BITS = fit(LAB_NEED, 2);
const VPC = '10.30.0.0/16';
const TAKEN = '10.30.1.0/26';
const CLOUD_BASE = plus(block(TAKEN).last, 1);
const CLOUD_NEED = 30;
const AWS_RESERVED = 5;
const CLOUD_BITS = fit(CLOUD_NEED, AWS_RESERVED);
const FIRST_EC2 = plus(CLOUD_BASE, 4);
const AWS_NAMES = ['the network address', 'reserved for the VPC router', `reserved by AWS (the VPC's DNS server sits at the VPC base plus two, ${plus(block(VPC).first, 2)})`, 'reserved for future use'];
const awsLeft = (bits) => 2 ** (32 - Number(bits)) - AWS_RESERVED;

// Stage 3: one /24 for three teams.
const BLOCK = '10.20.6.0/24';
const TEAMS = [
  { key: 'web', vlan: 'vlan10', hosts: 100 },
  { key: 'db', vlan: 'vlan20', hosts: 50 },
  { key: 'mgmt', vlan: 'vlan30', hosts: 20 },
];
const PLAN = vlsm(BLOCK, Object.fromEntries(TEAMS.map((t) => [t.key, t.hosts + 1])));
const gw = (cidr) => at(firstHost(cidr), block(cidr).bits);
const shift = (cidr, blocks) => block(at(toIp(block(cidr).start + blocks * block(cidr).size), block(cidr).bits)).cidr;
const halve = (cidr) => at(block(cidr).first, block(cidr).bits + 1);
const FREE = block(at(plus(block(PLAN.mgmt).last, 1), block(PLAN.mgmt).bits)).cidr;
const CORE_GIVEN = Object.fromEntries(TEAMS.map((t) => [t.key, gw(PLAN[t.key])]));
// The wrong choices on core, by what they do.
const WEB_SMALL = gw(halve(PLAN.web));
const WEB_HIGH = gw(shift(PLAN.web, 1));
const DB_LOW = gw(shift(PLAN.db, -1));
const DB_SMALL = gw(halve(PLAN.db));
const MGMT_LOW = gw(shift(PLAN.mgmt, -1));
const MGMT_SMALL = gw(halve(PLAN.mgmt));
// The line ip route show proto kernel prints for an address on a VLAN.
const kernelRoute = (addr, vlan) => `${block(addr).cidr} dev ${vlan} scope link src ${addr.split('/')[0]}`;
const vlanOf = Object.fromEntries(TEAMS.map((t) => [t.key, t.vlan]));

// Stage 4: summary routes on two routers.
const DC_NETS = [4, 5, 6, 7].map((n) => `10.20.${n}.0/24`);
const DC_SUM = summarize(DC_NETS);
const COMPANY = '10.20.0.0/16';
const HQ_NET = '10.20.0.0/22';
const HQ_HOST = '10.20.1.10';
const DB01 = plus(firstHost(PLAN.db), 1);
const BRANCH_LANS = ['192.168.40.0/24', '192.168.41.0/24'];
const BR_SUM = summarize(BRANCH_LANS);
const BRANCHES = '192.168.0.0/16';
const BRANCH2 = '192.168.42.0/23';
const LAPTOP = '192.168.41.20';
const BR1_LAN2 = firstHost(BRANCH_LANS[1]);
const DC_LINK = '10.255.0.0/30';
const HQ_LINK = '10.255.1.0/30';
const WAN_LINK = '10.255.2.0/30';
const CORE_LINK = '10.255.3.0/30';
const DC_PEER = firstHost(DC_LINK);
const BR1_DC = lastHost(DC_LINK);
const HQ_PEER = firstHost(HQ_LINK);
const BR1_HQ = lastHost(HQ_LINK);
const WAN_PEER = firstHost(WAN_LINK);
const DC_WAN = lastHost(WAN_LINK);
const missingOf = (route, nets) => nets.filter((n) => !within(route, n));
const TO_HQ = [routeGet(DB01, HQ_PEER, 'eth2', BR1_HQ), `From ${HQ_PEER} icmp_seq=1 Destination Net Unreachable`];

// Stage 5: a cluster's address plan.
const NODES_NET = DC_NETS[3];
const NODE_COUNT = 20;
const NODE_NEED = NODE_COUNT + 1;
const NODE_MASK = 24;
const OFFICE = '10.100.0.0/16';
const OFFICE_HOST = '10.100.5.15';
const KUBEADM_SERVICES = '10.96.0.0/12';
const PODS = '10.244.0.0/16';
const ranges = (pods) => 2 ** (NODE_MASK - block(pods).bits);

const APP02_CONFIG = `# app02: a new server in the rack. eth0 is up,
# with no address and no default route yet.
ADDR={{addr}}
arping -D -c 1 -I eth0 $ADDR && \\
  ip addr add $ADDR/{{prefix}} brd + dev eth0
ping -c 1 ${APP01}`;

const APP01_CONFIG = `# app01, already in the rack.
ip addr add ${APP01}/${block(RACK).bits} brd + dev eth0
ip route add default via ${ROUTER}
# app01 health-checks app02 at its address.
nft -f - <<'EOF'
table inet filter {
  chain input {
    type filter hook input priority filter; policy drop;
    ip saddr {{allow}} accept
  }
}
EOF`;

const CORE_CONFIG = `# core: one VLAN per team. Each gateway is the
# first usable address of the team's subnet.
ip addr add {{web}} dev vlan10   # web
ip addr add {{db}} dev vlan20    # db
ip addr add {{mgmt}} dev vlan30  # mgmt
ip route show proto kernel`;

const KUBEADM = `# kubeadm.yaml
apiVersion: kubeadm.k8s.io/v1beta4
kind: ClusterConfiguration
kubernetesVersion: v1.38.0
networking:
  podSubnet: {{pods}}
  serviceSubnet: {{services}}
# kube-controller-manager gives each node a /${NODE_MASK}
# of podSubnet (--node-cidr-mask-size, default).`;

// The check a person runs on a plan before kubeadm init: every pair of ranges
// that shares an address, one line each.
const OVERLAP_CHECK = 'python3 -c \'import ipaddress as ip, itertools as it, sys; nets = dict(a.split("=") for a in sys.argv[1:]); found = [f"{a} overlaps {b}" for a, b in it.combinations(nets, 2) if ip.ip_network(nets[a]).overlaps(ip.ip_network(nets[b]))]; print("\\n".join(found) or "no overlaps")\' \\';

// Stage 3: a team's subnet loses every address that a longer prefix on another
// VLAN also claims, because the kernel picks the longest match.
const sizeRule = (team, small) => ({ uses: [`core.${team.key}`], test: not(`core.${team.key}`, small),
  why: (get) => {
    const b = block(get(`core.${team.key}`));
    return `${b.cidr} holds ${b.size} addresses, ${b.usable} usable after the network and broadcast addresses. The ${team.key} team needs ${team.hosts} hosts plus the gateway, so ${team.hosts + 1 - b.usable} hosts get no address.`;
  },
  err: kernelRoute(small, team.vlan) });
const stolen = (team, otherKey) => (get) => {
  const mine = block(get(`core.${team.key}`));
  const o = block(get(`core.${otherKey}`));
  return `core also holds ${span(o.cidr)}, on ${vlanOf[otherKey]}. That range sits inside the ${team.key} subnet ${mine.cidr}, and the longer prefix wins, so core sends ${o.first} to ${o.last} out ${vlanOf[otherKey]}: ${team.key} hosts with those addresses get no replies.`;
};
const stealRule = (team, otherKey, wrong) => ({ uses: [`core.${team.key}`, `core.${otherKey}`],
  test: (get) => !(overlaps(get(`core.${otherKey}`), get(`core.${team.key}`)) && block(get(`core.${otherKey}`)).bits >= block(get(`core.${team.key}`)).bits),
  why: stolen(team, otherKey), err: kernelRoute(wrong, vlanOf[otherKey]) });

const [WEB, DB, MGMT] = TEAMS;
const TEAM_LINKS = [
  { id: 'l_web', from: 'core', to: 'web', label: WEB.vlan,
    ok: `${block(PLAN.web).cidr} holds the web team, and no other VLAN claims its addresses.`,
    rules: [
      sizeRule(WEB, WEB_SMALL),
      { uses: ['core.web', 'core.db', 'core.mgmt'], test: not('core.web', WEB_HIGH),
        why: (get) => {
          const mine = block(WEB_HIGH);
          const others = ['db', 'mgmt'].filter((k) => overlaps(get(`core.${k}`), mine.cidr)).map((k) => `${block(get(`core.${k}`)).cidr} on ${vlanOf[k]}`);
          return `${WEB_HIGH} puts web on ${span(mine.cidr)}: the upper half of ${BLOCK}, not the lower half the web team starts at. core also holds ${others.join(' and ')} inside it, and the longer prefix wins, so web hosts with those addresses get no replies.`;
        },
        err: kernelRoute(WEB_HIGH, WEB.vlan) },
      stealRule(WEB, 'db', DB_LOW),
    ] },
  { id: 'l_db', from: 'core', to: 'db', label: DB.vlan,
    ok: `${block(PLAN.db).cidr} holds the db team, and no other VLAN claims its addresses.`,
    rules: [sizeRule(DB, DB_SMALL), stealRule(DB, 'mgmt', MGMT_LOW)] },
  { id: 'l_mgmt', from: 'core', to: 'mgmt', label: MGMT.vlan,
    ok: `${block(PLAN.mgmt).cidr} holds the mgmt team, and no other VLAN claims its addresses.`,
    rules: [sizeRule(MGMT, MGMT_SMALL)] },
];

export const SCENARIOS = [
  {
    key: 'prefix',
    title: 'Read a Prefix and Join a Rack',
    goal: `app02 joins the rack ${RACK} and talks to app01 both ways. build01 in another rack must not reach app01.`,
    story: `The network team split ${LAN} into four racks of 64 addresses. A prefix length (the /26) counts the leading bits that name the network, so it tells you which block an address sits in. The block tells you three things: its first address (the network address), its last address (the broadcast address, which means every host in the block at once), and the usable host addresses in between. Two hosts talk directly only when each sees the other inside its own block.`,
    facts: [`The rack's subnet is ${RACK}. A /${block(RACK).bits} is a block of ${block(RACK).size} addresses, and such blocks start at ${RACK_STARTS.join(', ')}.`,
      'ipcalc prints the block an address and prefix sit in: Network, HostMin and HostMax (the first and last host addresses), Broadcast, and Hosts/Net, the count of host addresses. The class it also prints is a label from before prefixes existed.',
      'The router holds the first usable address of the rack. The plan gives app02 the last usable address.',
      'arping -D asks the rack whether any machine already holds an address (duplicate address detection) and fails when one answers. && runs ip addr add only when arping succeeds.',
      `The router joins the four racks of ${LAN}. app02 has no default route yet, so it reaches only its own block.`,
      `build01 (${BUILD01}) sits in another rack and reaches app01 through the router.`,
      'nftables is the Linux packet filter. With policy drop, it discards every packet that no rule accepts.'],
    success: `app02 at ${APP02} reaches app01, app01's health check reaches app02, and build01 is kept out.`,
    learn: [{ label: 'Networking', href: '/docs/networking/' }],
    verb: 'Run ping', output: 'app02 Terminal', zone: `Rack ${RACK}`,
    parts: [
      { id: 'app02', kind: 'Server', name: 'app02', lang: 'Shell', x: 1, y: 1, yaml: APP02_CONFIG,
        options: { addr: [BCAST, APP02, FAR, ROUTER], prefix: ['26', '27', '28'] } },
      { id: 'app01', kind: 'Server', name: 'app01', lang: 'Shell and nftables', x: 3, y: 1, fixed: true, yaml: APP01_CONFIG,
        options: { allow: [block(at(block(LAN).first, 26)).cidr, RACK, halve(halve(RACK)), LAN] } },
      { id: 'build01', kind: 'Server', name: 'build01', lang: 'Text', x: 5, y: 2, fixed: true, outside: true,
        yaml: `# build01, in the rack ${block(at(BUILD01, 26)).cidr}.\n# It has no business on app01.\nping -c 1 ${APP01}`, options: {} },
    ],
    links: [
      { id: 'l_ping', from: 'app02', to: 'app01', label: 'same block',
        ok: `app02 sits on ${span(RACK)}, with app01, so it sends straight to app01.`,
        rules: [
          { uses: ['app02.addr'], test: not('app02.addr', ROUTER),
            why: `arping -D gets an answer: ${ROUTER}, the first usable address, already belongs to the router. arping fails, && skips ip addr add, and app02 has no address, so ping fails at once: the network is unreachable. Taking it anyway would leave two machines answering for ${ROUTER}.`,
            err: [`ARPING ${ROUTER} from 0.0.0.0 eth0`, `Unicast reply from ${ROUTER} [56:36:3E:0C:84:7D]  0.535ms`, 'Received 1 response(s)', UNREACHABLE] },
          { uses: ['app02.addr', 'app02.prefix'], test: (get) => inside(RACK, get('app02.addr')),
            why: (get) => {
              const b = block(at(get('app02.addr'), get('app02.prefix')));
              return `${get('app02.addr')} is outside the rack, ${span(RACK)}. app02 now sits on ${span(b.cidr)}, which does not hold app01 at ${APP01}. With no default route, ping fails at once: the network is unreachable.`;
            },
            err: UNREACHABLE },
          { uses: ['app02.prefix', 'app02.addr'], test: is('app02.prefix', String(block(RACK).bits)),
            why: (get) => {
              const b = block(at(get('app02.addr'), get('app02.prefix')));
              return `With /${get('app02.prefix')}, app02 sits on ${span(b.cidr)}. app01 at ${APP01} is outside it, and with no default route, ping fails at once: the network is unreachable. The rack is a /${block(RACK).bits}.`;
            },
            err: UNREACHABLE },
        ] },
      { id: 'l_fw', from: 'app02', to: 'app01', label: 'firewall', kind: 'ref',
        ok: `nftables on app01 accepts ${span(RACK)}: the whole rack and nothing else.`,
        rules: [
          { uses: ['app01.allow'], test: (get) => within(get('app01.allow'), RACK),
            why: (get) => `nftables accepts only ${span(get('app01.allow'))}. That leaves out ${overlaps(get('app01.allow'), RACK) ? 'part' : 'all'} of the rack, ${span(RACK)}, including ${APP02}, the address the plan gives app02. policy drop discards packets from those hosts, so a ping from app02 at its planned address gets 100% packet loss.`,
            err: LOST },
        ] },
      { id: 'l_back', from: 'app01', to: 'app02', label: 'health check',
        ok: `app01 reaches app02 at ${APP02}, a usable address no one else holds.`,
        rules: [
          { uses: ['app02.addr'], test: (get) => inside(RACK, get('app02.addr')),
            why: (get) => `${get('app02.addr')} is outside the rack, so app01 sends its health check to the router at ${ROUTER}. The router delivers it to ${block(at(get('app02.addr'), 26)).cidr}, another rack, where app02 is not, and the check never reaches app02.` },
          { uses: ['app02.addr'], test: not('app02.addr', BCAST),
            why: `ip accepts ${BCAST}, and app02's own ping to app01 even gets a reply. But ${BCAST} is the broadcast address of ${RACK}: to app01 it means every host in the rack at once, not app02. app01's health check fails at once: curl cannot connect, and ping refuses to send to it without -b. The last address of a block is never a host.` },
        ] },
      { id: 'l_deny', from: 'build01', to: 'app01', label: 'must be blocked', kind: 'deny',
        ok: 'nftables drops build01. Its ping gets no reply, as intended.',
        rules: [
          { uses: ['app01.allow'], test: (get) => !inside(get('app01.allow'), BUILD01),
            why: (get) => `nftables accepts ${span(get('app01.allow'))}, which includes build01 at ${BUILD01}, in another rack. build01 reaches app01. Accept the rack and nothing more.` },
        ] },
    ],
    route: ['l_ping', 'l_fw', 'l_back'],
    solution: { 'app02.addr': APP02, 'app02.prefix': String(block(RACK).bits), 'app01.allow': RACK },
    command: `ipcalc -nb ${RACK}\nADDR={{app02.addr}}\narping -D -c 1 -I eth0 $ADDR && \\\n  ip addr add $ADDR/{{app02.prefix}} brd + dev eth0\nping -c 1 ${APP01}`,
    stdout: [...ipcalc(RACK),
      `ARPING ${APP02} from 0.0.0.0 eth0`, 'Sent 1 probes (1 broadcast(s))', 'Received 0 response(s)',
      `PING ${APP01} (${APP01}) 56(84) bytes of data.`, `64 bytes from ${APP01}: icmp_seq=1 ttl=64 time=0.049 ms`, '',
      `--- ${APP01} ping statistics ---`, '1 packets transmitted, 1 received, 0% packet loss, time 0ms', 'rtt min/avg/max/mdev = 0.049/0.049/0.049/0.000 ms'],
  },
  {
    key: 'size',
    title: 'Pick the Smallest Subnet That Fits',
    goal: `The build team gets ${LAB_NEED} addresses on-premises and room for ${CLOUD_NEED} runners in AWS, and no more than it needs.`,
    story: 'A subnet that is too small leaves hosts without an address. One that is too big takes addresses another team needs, and may run into a neighbor. Count the hosts, add the addresses the network keeps for itself, and take the longest prefix that still holds them all. The count of reserved addresses depends on where the subnet lives.',
    facts: [`On-premises the team needs ${LAB_NEED} addresses: ${LAB_NEED - 1} runners and the router. In AWS it needs ${CLOUD_NEED} runners.`,
      'A /n holds 2 to the power (32 - n) addresses. On-premises two of them are not hosts: the network address and the broadcast address. ipcalc counts the rest as Hosts/Net.',
      `A VLAN, a virtual LAN, is one separate network on a shared switch. On-premises the runners get VLAN 30, the block that starts at ${LAB_BASE}. The printers already use ${PRINTERS} on VLAN 31.`,
      `In AWS a VPC, a virtual private cloud, is your private network, and EC2 runs the virtual machines, called instances. The first four addresses and the last address of every subnet are reserved, and a subnet can be /16 to /28. The VPC is ${VPC}, and ${TAKEN} is already taken.`,
      'aws ec2 create-subnet reports AvailableIpAddressCount: the addresses instances can take. --query prints that one field.',
      'The first runner in AWS takes the first address EC2 lets an instance use.'],
    success: `${at(LAB_BASE, LAB_BITS)} holds ${block(at(LAB_BASE, LAB_BITS)).usable} hosts beside the printers, ${at(CLOUD_BASE, CLOUD_BITS)} leaves ${awsLeft(CLOUD_BITS)} addresses for runners in AWS, and the first runner starts at ${FIRST_EC2}.`,
    learn: [{ label: 'Networking', href: '/docs/networking/' }, { label: 'AWS', href: '/docs/aws/' }, { label: 'Capacity Math', href: '/docs/capacity_math/' }],
    verb: 'Allocate Subnets', output: 'Planning Terminal', zone: 'Datacenter',
    parts: [
      { id: 'ask', kind: 'Request', name: 'build team', icon: 'file', lang: 'Text', x: 1, y: 2, fixed: true,
        yaml: `# The build team's request.\non-premises: ${LAB_NEED - 1} runners + 1 router\naws: ${CLOUD_NEED} runners`, options: {} },
      { id: 'lab', kind: 'Subnet', name: 'vlan30 runners', lang: 'Address Plan', x: 2, y: 1,
        yaml: `# VLAN 30, the new runner subnet.\nrunners: ${LAB_BASE}/{{prefix}}\nrouter: first usable address`,
        options: { prefix: [LAB_BITS - 1, LAB_BITS, LAB_BITS + 1].map(String) } },
      { id: 'printers', kind: 'Subnet', name: 'vlan31 printers', lang: 'Address Plan', x: 3, y: 1, fixed: true,
        yaml: `# VLAN 31, already in use.\nprinters: ${PRINTERS}`, options: {} },
      { id: 'cloud', kind: 'Subnet', name: 'aws runners', lang: 'Shell', x: 3, y: 3, outside: true,
        yaml: `aws ec2 create-subnet \\\n  --vpc-id vpc-0a1b2c3d4e5f67890 \\\n  --cidr-block ${CLOUD_BASE}/{{prefix}} \\\n  --query Subnet.AvailableIpAddressCount`,
        options: { prefix: [CLOUD_BITS, CLOUD_BITS + 1, CLOUD_BITS + 2].map(String) } },
      { id: 'runner', kind: 'Server', name: 'runner-01', lang: 'Shell', x: 5, y: 3, outside: true,
        yaml: 'aws ec2 run-instances \\\n  --image-id ami-0a1b2c3d4e5f67890 \\\n  --instance-type t3.micro \\\n  --subnet-id subnet-0a1b2c3d4e5f67890 \\\n  --private-ip-address {{ip}} \\\n  --query \'Instances[0].PrivateIpAddress\'',
        options: { ip: [CLOUD_BASE, plus(CLOUD_BASE, 1), plus(CLOUD_BASE, 2), FIRST_EC2] } },
    ],
    links: [
      { id: 'l_lab', from: 'ask', to: 'lab', label: 'fits',
        ok: `${at(LAB_BASE, LAB_BITS)} holds ${block(at(LAB_BASE, LAB_BITS)).usable} hosts, exactly the ${LAB_NEED} the team needs.`,
        rules: [
          { uses: ['lab.prefix'], test: (get) => block(at(LAB_BASE, get('lab.prefix'))).usable >= LAB_NEED,
            why: (get) => {
              const b = block(at(LAB_BASE, get('lab.prefix')));
              return `${b.cidr} holds ${b.size} addresses, ${b.usable} usable after the network and broadcast addresses. The team needs ${LAB_NEED}, so ${LAB_NEED - b.usable} hosts get no address.`;
            },
            err: hostsNet(block(at(LAB_BASE, LAB_BITS + 1)).usable) },
        ] },
      { id: 'l_vlan', from: 'lab', to: 'printers', label: 'must not overlap', kind: 'ref',
        ok: `${at(LAB_BASE, LAB_BITS)} ends at ${block(at(LAB_BASE, LAB_BITS)).last}, right before the printers start at ${block(PRINTERS).first}.`,
        rules: [
          { uses: ['lab.prefix'], test: (get) => !overlaps(at(LAB_BASE, get('lab.prefix')), PRINTERS),
            why: (get) => `${runs(at(LAB_BASE, get('lab.prefix')))} and swallows the printers' ${span(PRINTERS)}. A router that holds both subnets sends ${block(PRINTERS).first} to ${block(PRINTERS).last} to the printers, because the longer prefix wins, so runners given those addresses get no replies.`,
            err: ipcalc(at(LAB_BASE, LAB_BITS - 1)).filter((l) => /^(Network|HostMax|Broadcast):/.test(l)) },
        ] },
      { id: 'l_cloud', from: 'ask', to: 'cloud', label: 'fits in AWS',
        ok: `${at(CLOUD_BASE, CLOUD_BITS)} holds ${2 ** (32 - CLOUD_BITS)} addresses, and ${awsLeft(CLOUD_BITS)} are left after the ${AWS_RESERVED} AWS keeps: room for all ${CLOUD_NEED} runners.`,
        rules: [CLOUD_BITS + 1, CLOUD_BITS + 2].map((bits) => ({
          uses: ['cloud.prefix'], test: not('cloud.prefix', String(bits)),
          why: (get) => {
            const b = block(at(CLOUD_BASE, get('cloud.prefix')));
            const left = b.size - AWS_RESERVED;
            return `AWS keeps ${AWS_RESERVED} addresses of every subnet: the first four (the network address, the VPC router, one AWS reserves and one for future use) and the last, the broadcast address. ${b.cidr} holds ${b.size}, so ${left} are left, and ${CLOUD_NEED - left} of the ${CLOUD_NEED} runners get no address: EC2 cannot launch them.${
              b.usable >= CLOUD_NEED ? ` On-premises a /${b.bits} would hold ${b.usable} hosts; in AWS it holds ${left}.` : ''}`;
          },
          err: String(awsLeft(bits)) })) },
      { id: 'l_ip', from: 'runner', to: 'cloud', label: 'private IP',
        ok: `${FIRST_EC2} is the first address in the subnet that EC2 gives to an instance.`,
        rules: [
          { uses: ['runner.ip'], test: is('runner.ip', FIRST_EC2),
            why: (get) => `${get('runner.ip')} is ${AWS_NAMES[toInt(get('runner.ip')) - toInt(CLOUD_BASE)]}, one of the first four addresses AWS keeps in every subnet. EC2 refuses to give it to an instance, and run-instances fails. The first address an instance can take is the base plus 4.` },
        ] },
    ],
    route: ['l_lab', 'l_vlan', 'l_cloud', 'l_ip'],
    solution: { 'lab.prefix': String(LAB_BITS), 'cloud.prefix': String(CLOUD_BITS), 'runner.ip': FIRST_EC2 },
    command: `ipcalc -nb ${LAB_BASE}/{{lab.prefix}}\naws ec2 create-subnet \\\n  --vpc-id vpc-0a1b2c3d4e5f67890 \\\n  --cidr-block ${CLOUD_BASE}/{{cloud.prefix}} \\\n  --query Subnet.AvailableIpAddressCount\naws ec2 run-instances \\\n  --image-id ami-0a1b2c3d4e5f67890 \\\n  --instance-type t3.micro \\\n  --subnet-id subnet-0a1b2c3d4e5f67890 \\\n  --private-ip-address {{runner.ip}} \\\n  --query 'Instances[0].PrivateIpAddress'`,
    stdout: [...ipcalc(at(LAB_BASE, LAB_BITS)), String(awsLeft(CLOUD_BITS)), `"${FIRST_EC2}"`],
  },
  {
    key: 'split',
    title: 'Split One Block for Three Teams',
    goal: `Split ${BLOCK} so the web, db and mgmt teams each get a subnet that holds them, with no address in two subnets.`,
    story: `Three teams of different sizes share one /24. Equal quarters would waste space on the small team and starve the big one, so each team gets a subnet sized for it: variable length subnet masks. Place the biggest subnet first, then the next biggest right after it, and every block lands on a boundary of its own size. The core router holds each team's gateway, and the subnets come from those addresses.`,
    facts: [`The web team needs ${WEB.hosts} hosts, db needs ${DB.hosts} and mgmt needs ${MGMT.hosts}. Each subnet also holds its gateway on core.`,
      'A /n holds 2 to the power (32 - n) addresses, and two of them, the network and broadcast addresses, are not hosts.',
      'core has one interface per team VLAN (a VLAN is one separate network on a shared switch): vlan10, vlan20 and vlan30.',
      'Each gateway is the first usable address of its subnet. ip addr add takes that address with the prefix length, and the kernel adds a route for the whole subnet. ip route show proto kernel lists those routes.',
      'A block starts at a multiple of its own size: a /25 at .0 or .128, a /26 at .0, .64, .128 or .192, a /27 at a multiple of 32.',
      'Linux accepts overlapping subnets on two interfaces without a warning. When two routes match an address, the kernel uses the one with the longest prefix.'],
    success: `ip route on core shows ${block(PLAN.web).cidr}, ${block(PLAN.db).cidr} and ${block(PLAN.mgmt).cidr} with no overlap. Every team's hosts answer through their gateway, and ${FREE} stays free for the next team.`,
    learn: [{ label: 'Networking', href: '/docs/networking/' }, { label: 'Network Switches', href: '/docs/network_switches/' }],
    verb: 'Bring Up VLANs', output: 'core Terminal', zone: `Block ${BLOCK}`,
    parts: [
      { id: 'core', kind: 'Router', name: 'core', lang: 'Shell', x: 2, y: 2, yaml: CORE_CONFIG,
        options: {
          web: [WEB_SMALL, gw(PLAN.web), WEB_HIGH],
          db: [DB_LOW, DB_SMALL, gw(PLAN.db)],
          mgmt: [gw(PLAN.mgmt), MGMT_LOW, MGMT_SMALL],
        } },
      ...TEAMS.map((t, i) => ({ id: t.key, kind: 'Subnet', name: `${t.vlan} ${t.key}`, lang: 'Text', x: 4, y: i + 1, fixed: true,
        yaml: `# The ${t.key} team: ${t.hosts} hosts.\n# Each host gets an address in this\n# subnet and uses core as its gateway.`, options: {} })),
    ],
    links: TEAM_LINKS,
    route: TEAMS.map((t) => `l_${t.key}`),
    solution: Object.fromEntries(TEAMS.map((t) => [`core.${t.key}`, CORE_GIVEN[t.key]])),
    command: 'ip addr add {{core.web}} dev vlan10\nip addr add {{core.db}} dev vlan20\nip addr add {{core.mgmt}} dev vlan30\nip route show proto kernel',
    stdout: TEAMS.map((t) => kernelRoute(CORE_GIVEN[t.key], t.vlan)),
  },
  {
    key: 'summary',
    title: 'Summarize Four Subnets Into One Route',
    goal: `br1 sends the four datacenter subnets to dc with one route, the reply to the branch comes back, and hq keeps its traffic.`,
    story: 'Four routes for four neighboring subnets can be one route, a summary, if the four together fill one block exactly. That summary must cover every subnet behind it and nothing else, because a route also wins traffic it was never meant to carry. When two routes match a packet, the router takes the one with the longest prefix, so a summary that grows too wide steals traffic from a shorter route.',
    facts: [`The datacenter holds four subnets: ${DC_NETS.join(', ')}. db01 is ${DB01}, on the db subnet you built.`,
      `hq holds ${HQ_NET}, for example ${HQ_HOST}. br1 already sends the whole company range, ${COMPANY}, to hq. hq has no route to the datacenter.`,
      'When two routes match an address, the kernel uses the one with the longest prefix.',
      `The branch has two LANs, ${BRANCH_LANS.join(' and ')}. The laptop is ${LAPTOP}, and br1 is its gateway.`,
      `Other branches use the rest of ${BRANCHES}, for example branch2 at ${BRANCH2}. dc reaches them through the WAN router, wan1, which does not reach this branch.`,
      'A route names a network: its address must be the first address of its block.',
      'Each bit off the prefix doubles the block: two /24s make a /23 that starts at an even third octet, and four make a /22 that starts at a multiple of 4.',
      `ip route get asks the kernel which route it would use for an address and prints the next hop (via) and the interface (dev). ping -I ${BR1_LAN2} sends from br1's address on the laptop's LAN, so the reply must find its way back to the branch, as a reply to the laptop would.`],
    success: `br1 sends the datacenter to dc with one route, dc sends the branch back with one route, and hq and branch2 keep their traffic.`,
    learn: [{ label: 'Networking', href: '/docs/networking/' }],
    verb: 'Run ping', output: 'br1 Terminal', zone: 'Company WAN',
    parts: [
      { id: 'laptop', kind: 'Laptop', name: 'sam\'s laptop', lang: 'Text', x: 1, y: 2, fixed: true,
        yaml: `# The laptop: ${LAPTOP}/24, default via\n# br1 at ${BR1_LAN2}.`, options: {} },
      { id: 'br1', kind: 'Router', name: 'br1', lang: 'Shell', x: 2, y: 2,
        yaml: `# br1, the branch router. Forwarding is on.\n# eth1  ${BR1_DC}/30    link to dc (${DC_PEER})\n# eth2  ${BR1_HQ}/30    link to hq (${HQ_PEER})\n# eth3  ${firstHost(BRANCH_LANS[0])}/24  branch LAN 1\n# eth4  ${BR1_LAN2}/24  branch LAN 2, the laptop's\nip route add ${COMPANY} via ${HQ_PEER}  # hq\nip route add {{summary}} via ${DC_PEER}  # dc`,
        options: { summary: [block(at(block(DC_SUM).first, block(DC_SUM).bits + 1)).cidr, DC_SUM, at(block(at(DB01, 24)).first, block(DC_SUM).bits),
          block(at(block(DC_SUM).first, block(DC_SUM).bits - 1)).cidr] } },
      { id: 'hq', kind: 'Router', name: 'hq', lang: 'Text', x: 3, y: 3, fixed: true, outside: true,
        yaml: `# hq: ${HQ_PEER} toward br1.\n# Serves ${HQ_NET} and routes the branch\n# back through br1.`, options: {} },
      { id: 'dc', kind: 'Router', name: 'dc', lang: 'Shell', x: 4, y: 2, fixed: true,
        yaml: `# dc, the datacenter router. Forwarding is on.\n# eth1  ${DC_PEER}/30  link to br1 (${BR1_DC})\n# eth2  ${DC_WAN}/30  link to wan1 (${WAN_PEER})\n# eth3  ${firstHost(CORE_LINK)}/30  link to core\nip route add ${DC_SUM} via ${lastHost(CORE_LINK)}  # core\nip route add ${BRANCHES} via ${WAN_PEER}  # branches\nip route add {{back}} via ${BR1_DC}  # this branch`,
        options: { back: [BRANCH_LANS[0], at(block(BRANCH_LANS[1]).first, block(BR_SUM).bits), BR_SUM, block(at(block(BR_SUM).first, block(BR_SUM).bits - 1)).cidr] } },
      { id: 'db01', kind: 'Server', name: 'db01', lang: 'Text', x: 5, y: 2, fixed: true,
        yaml: `# db01: ${at(DB01, block(PLAN.db).bits)}, in the datacenter.\n# Its gateway is core (${firstHost(PLAN.db)}),\n# and core reaches the WAN through dc.`, options: {} },
      { id: 'wan', kind: 'Router', name: 'wan1', lang: 'Text', x: 4, y: 3, fixed: true, outside: true,
        yaml: `# wan1, the WAN router: ${WAN_PEER}.\n# Reaches branch2 (${BRANCH2}) and the\n# other branches, not this one.`, options: {} },
    ],
    links: [
      { id: 'l_lan', from: 'laptop', to: 'br1', label: 'default gateway',
        ok: 'The laptop hands its packets to br1, its default gateway.', rules: [] },
      { id: 'l_dc', from: 'br1', to: 'dc', label: 'summary route',
        ok: `br1 sends ${span(DC_SUM)}, to dc: all four datacenter subnets in one route.`,
        rules: [
          { uses: ['br1.summary'], test: (get) => isNetwork(get('br1.summary')),
            why: (get) => `ip refuses the route. A route names a network: the /${block(get('br1.summary')).bits} that holds ${get('br1.summary').split('/')[0]} is ${block(get('br1.summary')).cidr}. ${DB01} matches only ${COMPANY}, so br1 sends it to hq, and hq, with no route to the datacenter, answers Destination Net Unreachable.`,
            err: [BAD_PREFIX, ...TO_HQ] },
          { uses: ['br1.summary'], test: (get) => missingOf(get('br1.summary'), DC_NETS).length === 0,
            why: (get) => `${runs(get('br1.summary'))} and leaves out ${missingOf(get('br1.summary'), DC_NETS).join(' and ')}. ${DB01} matches only ${COMPANY}, so br1 sends it to hq, and hq, with no route to the datacenter, answers Destination Net Unreachable.`,
            err: TO_HQ },
        ] },
      { id: 'l_hq', from: 'br1', to: 'hq', label: 'company range', kind: 'ref',
        ok: `hq's ${HQ_NET} still matches only ${COMPANY}, so its traffic still goes to hq.`,
        rules: [
          { uses: ['br1.summary'], test: (get) => !(isNetwork(get('br1.summary')) && overlaps(get('br1.summary'), HQ_NET)),
            why: (get) => `${runs(get('br1.summary'))} and also covers hq's ${span(HQ_NET)}. A /${block(get('br1.summary')).bits} is longer than the /${block(COMPANY).bits}, so br1 now sends hq's traffic, such as ${HQ_HOST}, to the datacenter. The branch loses hq.`,
            err: routeGet(HQ_HOST, DC_PEER, 'eth1', BR1_DC) },
        ] },
      { id: 'l_db', from: 'dc', to: 'db01', label: 'on its subnet',
        ok: 'dc passes the packet to core, core delivers it on the db subnet, and db01 replies.', rules: [] },
      { id: 'l_back', from: 'db01', to: 'laptop', label: 'reply', needs: ['dc', 'br1'],
        ok: `dc sends ${span(BR_SUM)}, back to br1: both branch LANs in one route.`,
        rules: [
          { uses: ['dc.back'], test: (get) => isNetwork(get('dc.back')),
            why: (get) => `ip on dc refuses the route with Invalid prefix for given prefix length. A route names a network: the /${block(get('dc.back')).bits} that holds ${get('dc.back').split('/')[0]} is ${block(get('dc.back')).cidr}. The reply to ${BR1_LAN2} matches only ${BRANCHES} and goes to wan1, which does not reach this branch. ping reports 100% packet loss.`,
            err: LOST },
          { uses: ['dc.back'], test: (get) => missingOf(get('dc.back'), BRANCH_LANS).length === 0,
            why: (get) => `${runs(get('dc.back'))} and leaves out ${missingOf(get('dc.back'), BRANCH_LANS).join(' and ')}. The reply to ${BR1_LAN2} matches only ${BRANCHES} and goes to wan1, which does not reach this branch. ping reports 100% packet loss.`,
            err: LOST },
        ] },
      { id: 'l_b2', from: 'dc', to: 'wan', label: 'other branches', kind: 'ref',
        ok: `branch2's ${BRANCH2} still matches only ${BRANCHES}, so dc sends it to wan1.`,
        rules: [
          { uses: ['dc.back'], test: (get) => !(isNetwork(get('dc.back')) && overlaps(get('dc.back'), BRANCH2)),
            why: (get) => `${runs(get('dc.back'))} and also covers branch2's ${span(BRANCH2)}. A /${block(get('dc.back')).bits} is longer than the /${block(BRANCHES).bits}, so dc now sends branch2's traffic to br1. branch2 loses the datacenter.` },
        ] },
    ],
    route: ['l_lan', 'l_dc', 'l_db', 'l_back'],
    solution: { 'br1.summary': DC_SUM, 'dc.back': BR_SUM },
    command: `ip route add {{br1.summary}} via ${DC_PEER}\nip route get ${DB01}\nip route get ${HQ_HOST}\nping -c 1 -I ${BR1_LAN2} ${DB01}`,
    stdout: [routeGet(DB01, DC_PEER, 'eth1', BR1_DC), '    cache', routeGet(HQ_HOST, HQ_PEER, 'eth2', BR1_HQ), '    cache',
      `PING ${DB01} (${DB01}) from ${BR1_LAN2} : 56(84) bytes of data.`, `64 bytes from ${DB01}: icmp_seq=1 ttl=62 time=0.053 ms`, '',
      `--- ${DB01} ping statistics ---`, '1 packets transmitted, 1 received, 0% packet loss, time 0ms', 'rtt min/avg/max/mdev = 0.053/0.053/0.053/0.000 ms'],
  },
  {
    key: 'cluster',
    title: 'Plan the Address Ranges for a Cluster',
    goal: `The cluster's node subnet, pod range and Service range hold all ${NODE_COUNT} nodes and share no address with each other, hq, the teams or the office.`,
    story: 'A Kubernetes cluster needs three ranges of its own: the node subnet for the machines, the pod range that every pod address comes from, and the Service range for Services, the stable addresses that front a set of pods. None of them may share an address with each other or with any network the cluster must reach, because inside the cluster a pod or Service address wins over the real host with the same address. The pod range must also be big enough to give every node its slice. Check the plan before kubeadm init builds the cluster, because changing these ranges later means rebuilding it.',
    facts: [`The datacenter's free subnet is ${NODES_NET}. ${BLOCK} belongs to the web, db and mgmt teams.`,
      `The cluster has ${NODE_COUNT} nodes and a gateway on the node subnet. node-20 joins last.`,
      `kube-controller-manager, the control plane process that runs the cluster's controllers, gives each node a /${NODE_MASK} of podSubnet, in order. The network plugin gives each pod an address from its node's range and routes every range to the node that owns it.`,
      `kube-proxy, on every node, sends traffic for a Service address to that Service's pods. In iptables mode, the default in v1.38, it acts only on a Service's own address and port; in nftables mode it also drops new connections to unused addresses of the Service range.`,
      `The sales office, ${OFFICE}, is reached over a site-to-site VPN, an encrypted tunnel between two networks. hq holds ${HQ_NET}, and the company uses ${COMPANY} for hq and the datacenter.`,
      `kubeadm's default serviceSubnet is ${span(KUBEADM_SERVICES)}. The kubernetes Service always gets the first address after the network address.`,
      'kubeadm config validate checks the file\'s syntax and settings and prints ok. It accepts a serviceSubnet that overlaps podSubnet, and it never sees the office or the node subnet.',
      'In Python, ip_network(...).subnets(new_prefix=24) lists the /24 blocks of a range, and overlaps() is true when two ranges share an address. The last check prints every pair that overlaps.'],
    success: `kubeadm accepts the file, the node subnet holds ${block(NODES_NET).usable} hosts, podSubnet ${PODS} gives ${ranges(PODS)} node ranges, and no two ranges overlap: node-20 gets ${at(plus(block(PODS).first, (NODE_COUNT - 1) * 256), NODE_MASK)}, and a pod's request to ${OFFICE_HOST} leaves through the VPN.`,
    learn: [{ label: 'Capacity Math', href: '/docs/capacity_math/' }, { label: 'Kubernetes', href: '/docs/kubernetes/' }, { label: 'Cilium', href: '/docs/cilium/' }],
    verb: 'Check the Plan', output: 'Planning Terminal', zone: 'Datacenter',
    parts: [
      { id: 'node', kind: 'Node', name: 'node-20', lang: 'YAML', x: 1, y: 1, fixed: true,
        yaml: '# The last node to join.\nspec:\n  podCIDR: <its slice of podSubnet>', options: {} },
      { id: 'pod', kind: 'Pod', name: 'report', lang: 'Shell', x: 2, y: 1, fixed: true,
        yaml: `# A pod on node-20.\ncurl http://${OFFICE_HOST}/`, options: {} },
      { id: 'vpn', kind: 'Gateway', name: 'vpn-gw1', lang: 'Text', x: 4, y: 1, fixed: true,
        yaml: `# The VPN gateway. The datacenter routes\n# ${OFFICE} through it.`, options: {} },
      { id: 'office', kind: 'Subnet', name: 'sales office', lang: 'Text', x: 5, y: 1, fixed: true, outside: true,
        yaml: `# The sales office, over the VPN.\n${OFFICE}\n# file server: ${OFFICE_HOST}`, options: {} },
      { id: 'nodes', kind: 'Subnet', name: 'node subnet', lang: 'Address Plan', x: 1, y: 3,
        yaml: `# The machines: ${NODE_COUNT} nodes and a gateway.\nnodes: {{nodes}}`,
        options: { nodes: [BLOCK, NODES_NET, block(at(block(NODES_NET).first, 28)).cidr] } },
      { id: 'kubeadm', kind: 'ClusterConfiguration', name: 'kubeadm', icon: 'file', lang: 'YAML', x: 3, y: 3, yaml: KUBEADM,
        options: { pods: ['10.244.0.0/20', COMPANY, PODS, OFFICE], services: [KUBEADM_SERVICES, PODS, '10.96.0.0/16', NODES_NET] } },
    ],
    links: [
      { id: 'l_join', from: 'node', to: 'nodes', label: 'node address',
        ok: `${NODES_NET} holds ${block(NODES_NET).usable} usable addresses: room for ${NODE_COUNT} nodes, the gateway and growth.`,
        rules: [
          { uses: ['nodes.nodes'], test: (get) => block(get('nodes.nodes')).usable >= NODE_NEED,
            why: (get) => `${get('nodes.nodes')} holds ${block(get('nodes.nodes')).usable} usable addresses, and ${NODE_COUNT} nodes plus the gateway need ${NODE_NEED}. ${NODE_NEED - block(get('nodes.nodes')).usable} nodes get no address, node-20 among them.`,
            err: hostsNet(block(at(block(NODES_NET).first, 28)).usable) },
          { uses: ['nodes.nodes'], test: (get) => !overlaps(get('nodes.nodes'), BLOCK),
            why: (get) => `${block(get('nodes.nodes')).cidr} is the block you split for the web, db and mgmt teams. Node addresses collide with their hosts, and core already routes that block to the teams' VLANs.`,
            err: 'nodes overlaps teams' },
        ] },
      { id: 'l_slice', from: 'kubeadm', to: 'node', label: 'podCIDR',
        ok: `podSubnet ${PODS} holds ${ranges(PODS)} node ranges of /${NODE_MASK}, and node-20 gets one.`,
        rules: [
          { uses: ['kubeadm.pods', 'kubeadm.services'], test: (get) => !within(get('kubeadm.services'), get('kubeadm.pods')),
            why: (get) => `serviceSubnet ${runs(get('kubeadm.services'))} and covers all of podSubnet ${get('kubeadm.pods')}. kubeadm config validate accepts that without a warning. kube-controller-manager never hands a node a pod range that overlaps the Service range, so it has none to give: every node gets the event CIDRNotAvailable and no podCIDR. The network plugin has no range to give pods addresses from, so they stay in ContainerCreating.`,
            err: 'pods overlaps services' },
          { uses: ['kubeadm.pods'], test: (get) => ranges(get('kubeadm.pods')) >= NODE_COUNT,
            why: (get) => `With a /${NODE_MASK} per node, podSubnet ${get('kubeadm.pods')} holds ${ranges(get('kubeadm.pods'))} node ranges, so ${NODE_COUNT - ranges(get('kubeadm.pods'))} of the ${NODE_COUNT} nodes get none. node-20 gets the event CIDRNotAvailable and keeps an empty podCIDR. The network plugin has no range to give its pods addresses from, so they stay in ContainerCreating.`,
            err: String(ranges('10.244.0.0/20')) },
        ] },
      { id: 'l_ranges', from: 'kubeadm', to: 'nodes', label: 'no overlap', kind: 'ref',
        ok: 'The node subnet, podSubnet and serviceSubnet share no address with each other or with the company.',
        rules: [
          { uses: ['kubeadm.pods'], test: (get) => !overlaps(get('kubeadm.pods'), COMPANY),
            why: (get) => `podSubnet ${runs(get('kubeadm.pods'))}: the company's own range, with hq and the datacenter in it. Node ranges come out of it in order, so the first node gets ${at(block(get('kubeadm.pods')).first, NODE_MASK)}, inside hq's ${HQ_NET}. Each node's range is routed to that node's pods, so the cluster's traffic for real hosts in those ranges goes to pods instead.`,
            err: 'pods overlaps hq' },
          { uses: ['kubeadm.services', 'nodes.nodes'], test: (get) => !overlaps(get('kubeadm.services'), get('nodes.nodes')),
            why: (get) => `serviceSubnet ${runs(get('kubeadm.services'))} and overlaps the node subnet ${get('nodes.nodes')}. The API server gives the kubernetes Service ${firstHost(get('kubeadm.services'))} and hands other Services addresses from the same range. In iptables mode, kube-proxy sends cluster traffic for a Service's address and port to that Service's pods, so a node whose address a Service also holds loses that port. In nftables mode, kube-proxy also drops new connections to every unused address of the range, so the cluster cannot reach those nodes at all, and kubectl exec times out.`,
            err: 'nodes overlaps services' },
        ] },
      { id: 'l_out', from: 'pod', to: 'vpn', label: 'route out', needs: ['kubeadm'],
        ok: `Neither podSubnet nor serviceSubnet touches ${OFFICE}, so the request leaves the cluster toward the VPN.`,
        rules: [
          { uses: ['kubeadm.pods'], test: (get) => !overlaps(get('kubeadm.pods'), OFFICE),
            why: (get) => `podSubnet ${runs(get('kubeadm.pods'))}: the office's own range. Node ranges come out of it, one /${NODE_MASK} per node, and the one that holds the file server, ${at(block(at(OFFICE_HOST, NODE_MASK)).first, NODE_MASK)}, is routed to the node that gets it. The cluster sends traffic for ${OFFICE_HOST} to that node, so the request never enters the VPN.`,
            err: 'pods overlaps office' },
          { uses: ['kubeadm.services'], test: (get) => !overlaps(get('kubeadm.services'), OFFICE),
            why: (get) => `serviceSubnet ${runs(get('kubeadm.services'))} and contains the office's ${OFFICE}.${get('kubeadm.services') === KUBEADM_SERVICES ? ' It is kubeadm\'s default.' : ''} In iptables mode, kube-proxy sends cluster traffic for a Service's address and port to that Service's pods, so once a Service gets an office host's address, the cluster's connections to that host and port reach the Service's pods instead. In nftables mode, kube-proxy drops new connections to every unused address of the range, so the pod's node drops the request to ${OFFICE_HOST}.`,
            err: 'services overlaps office' },
        ] },
      { id: 'l_tunnel', from: 'vpn', to: 'office', label: 'site-to-site VPN',
        ok: `The VPN carries the request to ${OFFICE_HOST}, and the reply comes back the same way.`, rules: [] },
    ],
    route: ['l_join', 'l_slice', 'l_ranges', 'l_out', 'l_tunnel'],
    solution: { 'nodes.nodes': NODES_NET, 'kubeadm.pods': PODS, 'kubeadm.services': '10.96.0.0/16' },
    command: `kubeadm config validate --config kubeadm.yaml\nipcalc -nb {{nodes.nodes}} | grep Hosts/Net\npython3 -c 'import ipaddress as ip; print(len(list(ip.ip_network("{{kubeadm.pods}}").subnets(new_prefix=24))))'\n${OVERLAP_CHECK}\n  nodes={{nodes.nodes}} pods={{kubeadm.pods}} services={{kubeadm.services}} \\\n  hq=${HQ_NET} teams=${BLOCK} office=${OFFICE}`,
    stdout: ['ok', hostsNet(block(NODES_NET).usable), String(ranges(PODS)), 'no overlaps'],
  },
];

// The helpers, for the check that compares them with Python's ipaddress module.
export const HELPERS = { block, firstHost, lastHost, isNetwork, inside, within, overlaps, fit, summarize, vlsm };

// The pack the Builder pages read. Every file in this folder exports one.
export const PACK = {
  key: 'subnetting',
  order: 13,
  title: 'Subnet Builder',
  blurb: 'Read prefixes, size and split subnets, summarize routes and plan cluster ranges that never overlap.',
  topics: ['networking', 'capacity_math'],
  scenarios: SCENARIOS,
};
