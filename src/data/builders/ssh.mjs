// The eight SSH Builder stages tell one story, easy to hard. Sam, on a laptop,
// logs in to a bastion with a key, saves the login in a client config, trusts
// the bastion again after a rebuild, hops through it to a private server, keeps
// the key off it, forwards a port each way, turns passwords off with a drop-in
// that wins, and limits who may log in without getting locked out. Each stage
// keeps what the one before built, so the board grows into the whole estate:
// the laptop side outside the fence, the bastion and the private network
// inside it, each in its own `group`.
//
// Every `command`, `stdout` and `err` line was captured in a lab: Docker
// containers on isolated networks with the documentation ranges used here
// (203.0.113.0/24 for the laptops and the bastion's public side, 198.51.100.0/24
// for the private network), all running OpenSSH 10.0p2 as Debian 13 ships it,
// with throwaway keys made inside the lab, PostgreSQL 17 for the tunnel, and
// systemd as PID 1 on the bastion for the reloads. The client messages were
// checked again with OpenSSH 10.6p2 built from the signed upstream release;
// the facts name each place where 10.6 prints something different. An `err`
// holds the lines that show the mistake, not every line the commands print.
// Fingerprints, socket names and counts are from one run.

const is = (ref, want) => (get) => get(ref) === want;
const not = (ref, bad) => (get) => get(ref) !== bad;

const BASTION = 'bastion.example.com';
const DB = '198.51.100.15';
const WEB = '198.51.100.11';
const LAPTOP_IP = '203.0.113.20';
const VERSION = 'Every line here comes from OpenSSH 10.0p2 on Debian 13, on the laptop and on the servers alike.';
const DOCS = {
  ssh: { label: 'SSH', href: '/docs/ssh/' },
  network: { label: 'Networking', href: '/docs/networking/' },
  hard: { label: 'Linux Hardening', href: '/docs/linux_hardening/' },
};

// One place for every part on the shared board: the laptop side in columns 1
// and 2, outside the fence; the bastion in columns 3 and 4; the private
// network in column 5.
const AT = {
  laptop: { x: 1, y: 1, outside: true },
  config: { x: 1, y: 2, outside: true },
  agent: { x: 1, y: 3, outside: true },
  hosts: { x: 1, y: 4, outside: true },
  tunnel: { x: 2, y: 1, outside: true },
  cowork: { x: 2, y: 2, outside: true },
  pipeline: { x: 2, y: 3, outside: true },
  bot: { x: 2, y: 4, outside: true },
  home: { x: 3, y: 1, group: 'bastion' },
  term: { x: 4, y: 1, group: 'bastion' },
  root: { x: 3, y: 2, group: 'bastion' },
  bastion: { x: 4, y: 2, group: 'bastion' },
  lock: { x: 3, y: 3, group: 'bastion' },
  cloud: { x: 4, y: 3, group: 'bastion' },
  rootkey: { x: 3, y: 4, group: 'bastion' },
  db1: { x: 5, y: 1, group: 'private network' },
  web1: { x: 5, y: 2, group: 'private network' },
};
const ZONE = 'Data Center';

// The parts that recur. Each keeps its kind, name and place in every stage.
const laptopPart = (yaml) => ({ id: 'laptop', kind: 'Laptop', name: 'sam\'s laptop', lang: 'Shell', ...AT.laptop, fixed: true, yaml, options: {} });
const bastionPart = (yaml, extra = {}) => ({ id: 'bastion', kind: 'Server', name: BASTION, lang: 'sshd_config', ...AT.bastion, fixed: true, yaml, options: {}, ...extra });
const db1Part = (yaml, extra = {}) => ({ id: 'db1', kind: 'Server', name: 'db1', lang: 'Text', ...AT.db1, fixed: true, yaml, options: {}, ...extra });

// What ssh prints the first time it meets a host key. The fingerprint is a
// short checksum of the server's host key.
const firstContact = (host, fp) => [`The authenticity of host '${host}' can't be established.`,
  `ED25519 key fingerprint is ${fp}.`, 'This key is not known by any other names.',
  'Are you sure you want to continue connecting (yes/no/[fingerprint])? yes',
  `Warning: Permanently added '${host.split(' ')[0]}' (ED25519) to the list of known hosts.`];
const FP_OLD = 'SHA256:SbJHK8Rt6hZwiE1tT0zTenWBLWykiWxB6fuDjNFkCaY';
const FP_NEW = 'SHA256:EB4Mr+f++c/deb86hCQfM8WJoU0W/H8jQ0hlHK+fWik';
const FP_DB1 = 'SHA256:twBgG5CUTELyk9mkg1DeSpA/2d68Jdwlc8sKb8/vF7k';
const BASTION_HOST = `${BASTION} (203.0.113.10)`;

// The password prompt ssh shows when sshd accepted none of the keys it offered.
const ASKS = (user) => `${user}@${BASTION}'s password: `;

// ---------- Stage 1: a key login ----------

const S1_HOME = `# On the bastion as sam, in the provider's
# web console.
$ mkdir -p ~/.ssh
$ cat /tmp/{{copy}} >> ~/.ssh/{{file}}
$ chmod {{dir}} ~/.ssh
$ chmod {{mode}} ~/.ssh/*`;

const KEY_RULES = [
  { uses: ['home.copy'], test: is('home.copy', 'id_ed25519.pub'),
    why: `You pasted the private key. It is not a public key line sshd can match, so sshd accepts no key, and ssh falls back to asking for a password that sam does not have. Press Ctrl+C. Worse, your private key now sits on a server: delete both halves and make a new pair. Only the .pub file ever leaves your laptop.`,
    err: ASKS('sam') },
  { uses: ['home.file'], test: is('home.file', 'authorized_keys'),
    why: 'known_hosts is where an ssh client records the host keys of servers it trusts. sshd never reads it for logins, so it finds no key for sam, and ssh falls back to asking for a password that sam does not have.',
    err: ASKS('sam') },
];
const MODE_RULES = [
  { uses: ['home.dir', 'home.file', 'home.mode'], test: is('home.dir', '700'),
    why: (get) => `chmod 777 lets anyone on the bastion write to ~/.ssh and swap the keys in it. sshd ignores the keys in a folder like that${
      get('home.file') !== 'authorized_keys' ? ''
        : get('home.mode') === '666' ? ' and logs Authentication refused: bad ownership or modes for file /home/sam/.ssh/authorized_keys, because it checks the file first'
          : ' and logs Authentication refused: bad ownership or modes for directory /home/sam/.ssh'}. ssh falls back to asking for a password that sam does not have.`,
    err: ASKS('sam') },
  { uses: ['home.mode', 'home.file'], test: is('home.mode', '600'),
    why: (get) => `chmod 666 lets anyone on the bastion write the files in ~/.ssh and add their own key. sshd ignores an authorized_keys file others can write${
      get('home.file') === 'authorized_keys' ? ' and logs Authentication refused: bad ownership or modes for file /home/sam/.ssh/authorized_keys' : ''}. ssh falls back to asking for a password that sam does not have.`,
    err: ASKS('sam') },
];

// ---------- Stage 2: the client config ----------

const S2_CONFIG = `# ~/.ssh/config on your laptop
Host bastion
  HostName {{hostname}}
  User {{user}}
  IdentityFile {{identityfile}}
  IdentitiesOnly {{identitiesonly}}`;

const RESOLVES = { uses: ['config.hostname'], test: is('config.hostname', BASTION),
  why: 'HostName bastion tells ssh to dial the name bastion, which no DNS server knows, so ssh stops before it reaches any server. Host is the short name you type; HostName is the real name ssh dials.',
  err: 'ssh: Could not resolve hostname bastion: Name or service not known' };
const AUTH_RULES = [
  RESOLVES,
  { uses: ['config.identitiesonly'], test: is('config.identitiesonly', 'yes'),
    why: 'With IdentitiesOnly no, ssh offers the twelve agent keys before your IdentityFile. sshd counts each key it rejects and disconnects before yours comes up. On the bastion\'s OpenSSH 10.0 that happens at the sixth key (MaxAuthTries 6).',
    err: [`Received disconnect from 203.0.113.10 port 22:2: Too many authentication failures`, 'Disconnected from 203.0.113.10 port 22'] },
  { uses: ['config.identityfile', 'config.user'], test: is('config.identityfile', '~/.ssh/id_ed25519'),
    why: (get) => `ssh-keygen wrote id_ed25519, and there is no id_rsa. ssh says so, and with IdentitiesOnly yes it offers no other key, so it falls back to asking for ${get('config.user')}'s password.`,
    err: 'no such identity: /home/sam/.ssh/id_rsa: No such file or directory' },
  { uses: ['config.user'], test: is('config.user', 'sam'),
    why: 'Your public key is in sam\'s authorized_keys, not root\'s. As root, sshd accepts none of your keys, and ssh asks for root\'s password. Log in as your own account.',
    err: ASKS('root') },
];

// ---------- Stage 3: a changed host key ----------

const BAR = '@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@';
const WARNING = [BAR, '@    WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED!     @', BAR,
  'IT IS POSSIBLE THAT SOMEONE IS DOING SOMETHING NASTY!',
  'Someone could be eavesdropping on you right now (man-in-the-middle attack)!',
  'It is also possible that a host key has just been changed.',
  'The fingerprint for the ED25519 key sent by the remote host is', `${FP_NEW}.`,
  'Please contact your system administrator.',
  'Add correct host key in /home/sam/.ssh/known_hosts to get rid of this message.',
  'Offending ECDSA key in /home/sam/.ssh/known_hosts:3', '  remove with:',
  `  ssh-keygen -f '/home/sam/.ssh/known_hosts' -R '${BASTION}'`];
const REFUSED_KEY = [`Host key for ${BASTION} has changed and you have requested strict checking.`, 'Host key verification failed.'];

const S3_HOSTS = `$ ssh bastion whoami
${BAR}
@    WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED!     @
${BAR}
# ... three more lines, then:
The fingerprint for the ED25519 key sent by the remote host is
${FP_NEW}.
# ... six more lines, then:
Host key verification failed.
# Compare it with the fingerprint from:
# {{verify}}
$ {{fix}}
$ ssh bastion whoami`;
const CONSOLE = 'ssh-keygen -lf on the bastion, in the console';
const KEYSCAN = `ssh-keyscan ${BASTION} | ssh-keygen -lf -`;
const FIX = `ssh-keygen -R ${BASTION}`;

// Rules in order: where the fingerprint comes from, then each wrong fix. The
// two wrong fixes that print something different carry their own lines.
const HOSTKEY_RULES = [
  { uses: ['hosts.verify'], test: is('hosts.verify', CONSOLE),
    why: `ssh-keyscan asks whatever answers at ${BASTION} for its key, over the same network path the warning came from. If someone sits in the middle, it prints their fingerprint, and that matches the warning too. Get the fingerprint over a path nobody in the middle can touch: the provider's console, where ssh-keygen -lf reads the key file on the bastion itself.` },
  { uses: ['hosts.fix'], test: not('hosts.fix', 'ssh-keygen -R bastion'),
    why: `ssh-keygen finds no host named bastion. ssh recorded the bastion under the name it dials, ${BASTION}, so the old keys stay, and ssh bastion fails exactly as before. The warning itself names the command that works.`,
    err: ['Host bastion not found in /home/sam/.ssh/known_hosts', ...WARNING, ...REFUSED_KEY] },
  { uses: ['hosts.fix'], test: not('hosts.fix', 'ssh -o StrictHostKeyChecking=no bastion whoami'),
    why: 'StrictHostKeyChecking=no lets this one connection go on past the warning: ssh turns off password logins for it and logs you in with your key. known_hosts keeps the old keys, so the next ssh bastion fails again, and a server with an attacker\'s key would get the same pass.',
    err: ['Password authentication is disabled to avoid man-in-the-middle attacks.',
      'Keyboard-interactive authentication is disabled to avoid man-in-the-middle attacks.',
      'UpdateHostkeys is disabled because the host key is not trusted.', 'sam', ...WARNING, ...REFUSED_KEY] },
  { uses: ['hosts.fix'], test: is('hosts.fix', FIX),
    why: `This clears the warning, but it throws away the saved key of every other server you trust, git.example.com among them. Your next connection to each of them asks again, with nothing to compare against. ssh-keygen -R removes only the bastion's lines.` },
];

// ---------- Stage 4: ProxyJump ----------

const S4_CONFIG = `# ~/.ssh/config on your laptop. User and the
# key lines moved to Host *, for every host.
Host bastion
  HostName ${BASTION}{{agentline}}
Host db1
  HostName ${DB}
  ProxyJump {{jump}}
Host *
  User sam
  IdentityFile ~/.ssh/id_ed25519
  IdentitiesOnly yes`;
const S4_CONFIG_TEXT = S4_CONFIG.replace('{{agentline}}', '');
const S5_CONFIG = S4_CONFIG.replace('{{agentline}}', '\n  ForwardAgent {{agent}}');

const JUMP_RULE = { uses: ['config.jump'], test: is('config.jump', 'bastion'),
  why: `ProxyJump none makes ssh dial ${DB} straight from your laptop. Only the bastion is on that private network, so the packets are dropped with no answer, and after about two minutes the connection times out.`,
  err: `ssh: connect to host ${DB} port 22: Connection timed out` };
const RELAY = { uses: ['bastion.tcp'], test: is('bastion.tcp', 'local'),
  why: (get) => `${get('bastion.tcp') === 'no'
    ? 'AllowTcpForwarding no forbids every forward, and the ProxyJump relay is one.'
    : 'AllowTcpForwarding remote allows only the forwards where the server listens for you. The ProxyJump relay is the other kind: a connection the bastion opens onward for you.'} The bastion refuses to open the channel, and ssh never reaches db1.`,
  err: ['channel 0: open failed: administratively prohibited: open failed', 'stdio forwarding failed', 'Connection closed by UNKNOWN port 65535'] };

// ---------- Stage 5: nothing on the bastion can log in as you ----------

const AGENT_SOCKET = 'agent: /tmp/ssh-zRGAcj9xtN/agent.3175';
const HOLD = { uses: ['home.hold'], test: is('home.hold', 'authorized_keys'),
  why: 'id_ed25519 on the bastion is a copy of your private key, and root can read every file. Root copies it and logs in to db1 as sam whenever they like, even after you leave: in the lab, root ran ssh -i with the copy and got in. ProxyJump never needs it there: your laptop signs for db1 through the relay.' };
const FORWARD = { uses: ['config.agent'], test: is('config.agent', 'no'),
  why: 'With ForwardAgent yes, each session you open on the bastion, a shell or one command, brings your agent along as a socket in /tmp. While the session is open, root points SSH_AUTH_SOCK at that socket and logs in to db1 as sam with your key: in the lab it did. ProxyJump needs no agent forwarding, so leave it off.' };

// ---------- Stage 6: port forwards ----------

const S6_TUNNEL = `# -f: go to the background after login.
# -N: run no command, only forward.
$ ssh -f -N {{lflag}} {{bind}}:{{lport}}:{{target}}:5432 db1
$ psql -h 127.0.0.1 -p 15432 shop \\
    -c 'select count(*) from orders'
$ ssh -f -N {{rflag}} 8080:localhost:3000 web1
$ ssh web1 curl -sS -X POST \\
    http://localhost:8080/hook`;
const PSQL_REFUSED = ['psql: error: connection to server at "127.0.0.1", port 15432 failed: Connection refused',
  '\tIs the server running on that host and accepting TCP/IP connections?'];
const NO_LISTEN = (bind) => [`bind [${bind}]:5432: Address already in use`, 'channel_setup_fwd_listener_tcpip: cannot listen to port: 5432',
  'Could not request local forwarding.', ...PSQL_REFUSED];
const TAKEN = 'Your own PostgreSQL already holds port 5432 on your laptop, so ssh cannot listen there. It says so, logs in anyway with no tunnel, and goes to the background. psql connects to port 15432, where nothing listens, and is refused.';
const TUNNEL_RULES = [
  { uses: ['tunnel.lflag'], test: is('tunnel.lflag', '-L'),
    why: '-R asks db1 to listen on its own port and send connections back to your laptop. Nothing listens on your laptop\'s port 15432, so psql is refused.',
    err: PSQL_REFUSED },
  { uses: ['tunnel.lport', 'tunnel.bind'], test: (get) => !(get('tunnel.lport') === '5432' && get('tunnel.bind') === '127.0.0.1'), why: TAKEN, err: NO_LISTEN('127.0.0.1') },
  { uses: ['tunnel.lport', 'tunnel.bind'], test: is('tunnel.lport', '15432'),
    why: `${TAKEN} A listener on 0.0.0.0 needs the port free on every address, 127.0.0.1 included.`, err: NO_LISTEN('0.0.0.0') },
  { uses: ['tunnel.target'], test: is('tunnel.target', 'localhost'),
    why: `db1 makes the onward connection, to ${DB}:5432, its own private address. PostgreSQL listens only on localhost, so db1 is refused, ssh drops the forwarded connection, and psql reports that the server closed it.`,
    err: ['psql: error: connection to server at "127.0.0.1", port 15432 failed: server closed the connection unexpectedly',
      '\tThis probably means the server terminated abnormally', '\tbefore or while processing the request.'] },
];

// ---------- Stages 7 and 8: the bastion's sshd ----------

const S7_TERM = `# Your open session on the bastion, as sam.
$ sudoedit /etc/ssh/sshd_config.d/<your drop-in>
$ sudo {{check}}
$ sudo sshd -T | grep -i passwordauthentication
$ sudo systemctl reload ssh`;
const S7_LOCK = `# /etc/ssh/sshd_config.d/{{name}}
PasswordAuthentication {{pw}}`;
const S8_LOCK = `# /etc/ssh/sshd_config.d/{{name}}
PasswordAuthentication {{pw}}
PermitRootLogin {{root}}
AllowUsers {{users}}`;
const S8_TERM = `# Your open session on the bastion, as sam.
$ sudoedit /etc/ssh/sshd_config.d/10-lockdown.conf
$ sudo sshd -t
$ sudo systemctl reload ssh
$ sudo sshd -T | grep -E '^(permitrootlogin|allowusers)'
# Before you close this session:
# {{prove}}`;
const LOCK_GIVEN = { name: '10-lockdown.conf', pw: 'no' };
const MAIN_CONFIG = '# /etc/ssh/sshd_config on Debian 13, in part\nInclude /etc/ssh/sshd_config.d/*.conf\nKbdInteractiveAuthentication no\nUsePAM yes\nX11Forwarding yes\nSubsystem sftp /usr/lib/openssh/sftp-server';

const PW_YES = 'passwordauthentication yes';
const NAME_READ = { uses: ['lock.name'], test: (get) => get('lock.name').endsWith('.conf'),
  why: 'The Include line reads only files whose names end in .conf, so sshd never reads 10-lockdown. 50-cloud-init.conf is the only file that sets PasswordAuthentication, so its yes stands, and the bot keeps guessing.',
  err: PW_YES };
const FIRST = { uses: ['lock.name', 'lock.pw'], test: not('lock.name', '99-lockdown.conf'),
  why: (get) => `sshd reads the drop-ins in name order, 50-cloud-init.conf before 99-lockdown.conf, and the first value it reads for a keyword wins. The cloud image's PasswordAuthentication yes beats ${get('lock.pw') === 'no' ? 'your no' : 'your file'}, so sshd keeps accepting passwords. A name that sorts first, such as 10-lockdown.conf, wins.`,
  err: PW_YES };
const PW = { uses: ['lock.pw'], test: is('lock.pw', 'no'),
  why: 'Your file sets PasswordAuthentication yes, so sshd keeps accepting passwords and the bot keeps guessing.', err: PW_YES };
const CHECK = { uses: ['term.check'], test: is('term.check', 'sshd -t'),
  why: 'systemctl is-active prints active about the sshd that runs now, with the settings it read when it last started or reloaded. It reads none of your files, so it prints active over a file full of typos. sshd -t reads every file sshd would read, prints nothing when they are valid, and names the file and line of the first error. On Debian, systemctl reload ssh runs sshd -t too and keeps the old settings when it fails, but systemctl restart ssh with a broken file leaves nothing listening on port 22.',
  err: 'active' };

const NOT_LISTED = (who) => `sshd logs User ${who} from ${LAPTOP_IP} not allowed because not listed in AllowUsers`;
const COMMA = 'sshd -t accepts sam,deploy, but AllowUsers splits its list on spaces: sshd -T shows one entry, sam,deploy, a name that matches nobody.';
const PROVE = { uses: ['term.prove', 'lock.users'], test: is('term.prove', `ssh bastion whoami in a new terminal`),
  why: (get) => `exit closes the one session that can still fix the bastion. ${get('lock.users') === 'sam deploy'
    ? 'Your file lets sam in, so this time ssh back in works, but you learn that only after you gave up the way back.'
    : 'AllowUsers now leaves sam out, so ssh back in is refused, and only the provider\'s console gets you back.'} Keep this session open, log in from a new terminal, and fix the file here if that fails.` };

// ---------- The eight stages ----------

export const SCENARIOS = [
  {
    key: 'key_login',
    title: 'Log In to the Bastion With a Key',
    goal: `ssh sam@${BASTION} logs you in with your key, and no password.`,
    story: `Your team's servers sit on a private network, and ${BASTION} is the one way in: a bastion, a server whose only job is to be the door. You log in with a key pair, two halves that belong together. The private half never leaves your laptop. The public half goes into ~/.ssh/authorized_keys in the account you log in to, the list of keys sshd, the SSH server, accepts for it. sshd also checks that nobody else can write to that file or its folder, because whoever can write it can add their own key.`,
    facts: ['ssh-keygen wrote two files on your laptop: ~/.ssh/id_ed25519, the private key, and ~/.ssh/id_ed25519.pub, the public key.',
      'ssh offers ~/.ssh/id_ed25519 on its own: it is one of the default key files the client tries, so you need no -i flag.',
      'sshd reads the public keys an account accepts from ~/.ssh/authorized_keys in that account. ~/.ssh/known_hosts is the client\'s list of server host keys; sshd does not read it for logins.',
      'Through the provider\'s web console you copied one file from your laptop into /tmp on the bastion. whoami prints the account you are logged in as.',
      'The cloud image left password logins on, but sam has no password, so only a key gets sam in. When sshd accepts none of the keys ssh offers, ssh asks for a password instead.',
      'StrictModes yes, the default, makes sshd ignore authorized_keys when anyone but the account (or root) can write to the file or to the ~/.ssh folder. 700 means only the owner may read, write or enter; 600 means only the owner may read and write; 777 and 666 mean everyone may write.',
      'The first time you connect, ssh shows the bastion\'s host key fingerprint, a short checksum of the key the server proves itself with, and asks you to confirm it. The console shows the same fingerprint, so you answer yes. OpenSSH 10.6 words that line ED25519 key fingerprint is: followed by the fingerprint, with no full stop.',
      VERSION],
    success: 'sshd logs Accepted publickey for sam. You are logged in to the bastion with your key, and the private half never left your laptop.',
    learn: [DOCS.ssh],
    verb: 'Run ssh', output: 'Laptop Terminal', zone: ZONE,
    parts: [
      laptopPart(`$ ssh-keygen -t ed25519\n# Writes ~/.ssh/id_ed25519, the private key,\n# and ~/.ssh/id_ed25519.pub, the public key.\n$ ssh sam@${BASTION} whoami`),
      { id: 'home', kind: 'Home Folder', name: 'sam on the bastion', icon: 'disk', lang: 'Shell', ...AT.home, yaml: S1_HOME,
        options: { copy: ['id_ed25519.pub', 'id_ed25519'], file: ['authorized_keys', 'known_hosts'], dir: ['700', '777'], mode: ['600', '666'] } },
      bastionPart('# sshd on the bastion, Debian 13.\n# /etc/ssh/sshd_config.d/50-cloud-init.conf\nPasswordAuthentication yes\n# Defaults: PubkeyAuthentication yes,\n# StrictModes yes.'),
    ],
    links: [
      { id: 'l_offer', from: 'laptop', to: 'home', label: 'offers id_ed25519',
        ok: 'authorized_keys holds the line from id_ed25519.pub, so sshd finds a key that matches the one your laptop offers.', rules: KEY_RULES },
      { id: 'l_modes', from: 'home', to: 'bastion', label: 'StrictModes', kind: 'ref',
        ok: 'Only sam can write ~/.ssh and authorized_keys, so sshd trusts the file.', rules: MODE_RULES },
    ],
    route: ['l_offer', 'l_modes'],
    solution: { 'home.copy': 'id_ed25519.pub', 'home.file': 'authorized_keys', 'home.dir': '700', 'home.mode': '600' },
    command: `ssh sam@${BASTION} whoami`,
    stdout: [...firstContact(BASTION_HOST, FP_OLD), 'sam'],
  },
  {
    key: 'client_config',
    title: 'Save the Login in Your SSH Config',
    goal: 'ssh bastion logs you in as sam with your key, and only your key is offered.',
    story: 'Typing the full name every time gets old. A Host block in ~/.ssh/config gives a short name its settings: the real HostName to dial, the User, and the IdentityFile, the private key to use. Since the last stage you also loaded keys for other servers into ssh-agent, a program on your laptop that holds keys in memory and offers them to every ssh you run.',
    facts: [`ssh bastion must reach ${BASTION} and log in as sam, the account whose authorized_keys holds your id_ed25519.pub from the last stage.`,
      'Host is the short name you type. HostName is the real name ssh dials. IdentityFile names the private key file; yours is the one ssh-keygen wrote in the last stage.',
      'Your agent holds twelve keys for other servers, and not id_ed25519.',
      'Without IdentitiesOnly yes, ssh offers every agent key before the IdentityFile, and sshd counts each key it rejects. MaxAuthTries 6, the default, makes the bastion\'s OpenSSH 10.0 disconnect at the sixth. OpenSSH 10.6 lets more through first, and twelve wrong keys trip it too.',
      'IdentitiesOnly yes makes ssh offer only the keys named by IdentityFile.',
      'Password logins are still on, so a refused key login ends at a password prompt.',
      VERSION],
    success: 'ssh bastion offers one key, id_ed25519, and sshd accepts it for sam on the first try.',
    learn: [DOCS.ssh],
    verb: 'Run ssh bastion', output: 'Laptop Terminal', zone: ZONE,
    parts: [
      { id: 'config', kind: 'File', name: '~/.ssh/config', lang: 'SSH Config', ...AT.config, yaml: S2_CONFIG,
        options: { hostname: [BASTION, 'bastion'], user: ['sam', 'root'], identityfile: ['~/.ssh/id_ed25519', '~/.ssh/id_rsa'], identitiesonly: ['yes', 'no'] } },
      { id: 'agent', kind: 'ssh-agent', name: 'your agent', icon: 'key', lang: 'Shell', ...AT.agent, fixed: true,
        yaml: '$ ssh-add -l | wc -l\n12\n# Keys for other servers.\n# id_ed25519 is not among them.', options: {} },
      bastionPart('# sshd on the bastion, as in the last stage.\n# sam\'s authorized_keys holds your\n# id_ed25519.pub. MaxAuthTries is 6.', { lang: 'Text' }),
    ],
    links: [
      { id: 'l_name', from: 'config', to: 'bastion', label: 'HostName',
        ok: `ssh bastion matches Host bastion, and ssh dials ${BASTION}.`, rules: [RESOLVES] },
      { id: 'l_auth', from: 'agent', to: 'bastion', label: 'offers keys', needs: ['config'],
        ok: 'ssh offers only id_ed25519, and sshd accepts it for sam on the first try.', rules: AUTH_RULES },
    ],
    route: ['l_name', 'l_auth'],
    solution: { 'config.hostname': BASTION, 'config.user': 'sam', 'config.identityfile': '~/.ssh/id_ed25519', 'config.identitiesonly': 'yes' },
    command: 'ssh bastion whoami',
    stdout: ['sam'],
  },
  {
    key: 'host_key',
    title: 'Trust the Bastion Again After a Rebuild',
    goal: 'ssh bastion works again after the rebuild, and you trust the new host key for a reason.',
    story: 'ssh saved the bastion\'s host key in known_hosts the first time you connected, and it checks every later connection against it. Last night the team rebuilt the bastion, and the rebuild made new host keys. Now ssh refuses to connect, because a changed key can also mean someone sits between you and the server, reading everything. You check the new fingerprint, remove only the bastion\'s old keys, and accept the new one.',
    facts: ['known_hosts holds the saved host keys of every server you use, git.example.com among them, not only the bastion.',
      'ssh records a host in known_hosts under the name it dials, the HostName, not the short name you type. Debian hashes those names (HashKnownHosts yes), so you cannot read them, but ssh-keygen -R still finds them by name.',
      'ssh-keygen -R takes a host name and removes that host\'s lines from known_hosts, keeping a copy in known_hosts.old.',
      'ssh-keygen -lf prints the fingerprint of a key file. In the provider\'s console you are on the bastion itself, reading its own key.',
      'ssh-keyscan asks a server over the network for its host keys.',
      'StrictHostKeyChecking=no tells ssh to carry on when a host key does not match.',
      VERSION],
    success: 'The console fingerprint matches the warning. ssh-keygen -R removes the bastion\'s old keys, ssh shows the new fingerprint, you answer yes, and ssh bastion logs you in.',
    learn: [DOCS.ssh],
    verb: 'Run ssh bastion', output: 'Laptop Terminal', zone: ZONE,
    parts: [
      { id: 'hosts', kind: 'File', name: '~/.ssh/known_hosts', lang: 'Shell', ...AT.hosts, yaml: S3_HOSTS,
        options: { verify: [CONSOLE, KEYSCAN], fix: [FIX, 'ssh-keygen -R bastion', 'rm ~/.ssh/known_hosts', 'ssh -o StrictHostKeyChecking=no bastion whoami'] } },
      bastionPart(`# Rebuilt last night with new host keys.\n# In the provider's console:\n$ sudo ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub\n# It prints the fingerprint\n# ${FP_NEW}`, { lang: 'Shell' }),
    ],
    links: [
      { id: 'l_hostkey', from: 'hosts', to: 'bastion', label: 'host key',
        ok: 'You compared the fingerprint over the console, ssh-keygen -R removed only the bastion\'s old lines, and yes saved the new key.', rules: HOSTKEY_RULES },
    ],
    route: ['l_hostkey'],
    solution: { 'hosts.verify': CONSOLE, 'hosts.fix': FIX },
    command: '{{hosts.fix}}\nssh bastion whoami',
    stdout: [`# Host ${BASTION} found: line 1`, `# Host ${BASTION} found: line 2`, `# Host ${BASTION} found: line 3`,
      '/home/sam/.ssh/known_hosts updated.', 'Original contents retained as /home/sam/.ssh/known_hosts.old',
      ...firstContact(BASTION_HOST, FP_NEW), 'sam'],
  },
  {
    key: 'jump_host',
    title: 'Reach a Private Server Through the Bastion',
    goal: `ssh db1 logs you in to db1 at ${DB} through the bastion.`,
    story: 'db1 has only a private address, so your laptop cannot reach it directly. The bastion sits on both networks. With ProxyJump, your laptop logs in to the bastion, asks it to relay one TCP connection to db1, and then logs in to db1 through that relay, encrypted end to end. Your key stays on your laptop, and the bastion only passes bytes.',
    facts: [`${BASTION} is reachable from your laptop. db1 is ${DB}, on a private network only the bastion can reach. Packets your laptop sends there are dropped with no answer.`,
      'Your public key is in sam\'s authorized_keys on the bastion and on db1.',
      'ProxyJump names the host to hop through, the way you would type it after ssh. none means connect directly.',
      'ProxyJump asks the bastion to open a TCP connection onward to db1 port 22, the same kind of channel a local forward uses: the client asks, and the server connects onward. AllowTcpForwarding local allows exactly that kind; remote allows only the kind where the server listens for the client; no allows neither.',
      'The team allows on the bastion only what hopping through it needs.',
      'hostname prints the name of the server it runs on.',
      'The first time, ssh asks you to confirm db1\'s host key. Through a relay it has no address of its own to show, so it says <no hostip for proxy command>.',
      VERSION],
    success: 'ssh logs in to the bastion, the bastion relays one TCP connection, and you confirm db1\'s host key once and run hostname on db1.',
    learn: [DOCS.ssh, DOCS.network],
    verb: 'Run ssh db1', output: 'Laptop Terminal', zone: ZONE,
    parts: [
      { id: 'config', kind: 'File', name: '~/.ssh/config', lang: 'SSH Config', ...AT.config, fixed: true, yaml: S4_CONFIG_TEXT,
        options: { jump: ['bastion', 'none'] } },
      bastionPart('# /etc/ssh/sshd_config.d/10-jump.conf\nAllowTcpForwarding {{tcp}}', { options: { tcp: ['local', 'no', 'remote'] } }),
      db1Part(`# db1, ${DB}. No public address.\n# sam's authorized_keys holds your\n# id_ed25519.pub.`, { fixed: false }),
    ],
    links: [
      { id: 'l_hop', from: 'config', to: 'bastion', label: 'ProxyJump',
        ok: `ssh db1 logs in to the bastion first and asks it to relay a connection to ${DB} port 22.`, rules: [JUMP_RULE] },
      { id: 'l_relay', from: 'bastion', to: 'db1', label: 'relays TCP', needs: ['config'],
        ok: 'The bastion opens the TCP connection to db1, and your laptop logs in to db1 through it with your own key.', rules: [JUMP_RULE, RELAY] },
    ],
    route: ['l_hop', 'l_relay'],
    solution: { 'config.jump': 'bastion', 'bastion.tcp': 'local' },
    command: 'ssh db1 hostname',
    stdout: [...firstContact(`${DB} (<no hostip for proxy command>)`, FP_DB1), 'db1'],
  },
  {
    key: 'key_safety',
    title: 'Keep Your Key Off the Bastion',
    goal: 'ssh db1 still works, and nobody with root on the bastion can log in anywhere as you.',
    story: 'Everyone passes through the bastion, so it is the server an attacker wants most. Assume someone has root on it: whoever has root can read every file and use every socket there. So the bastion must hold nothing that signs as you: no copy of your private key, and no agent forwarding, a feature that lets sessions on a server use the agent on your laptop.',
    facts: ['You ran ssh-add ~/.ssh/id_ed25519 this morning, so your agent now holds your key as well as the twelve others, and you type its passphrase once a day.',
      'ForwardAgent yes forwards your agent into each session you open on that host, a shell or a single command, as a socket in /tmp named by SSH_AUTH_SOCK. Root there can use that socket while the session is open.',
      'A ProxyJump hop opens no session on the bastion, so it forwards no agent.',
      'Some teammates copy their private key to the bastion so they can run ssh from there.',
      'You sometimes run a command on the bastion to read its logs, as the second command here does.',
      VERSION],
    success: 'ssh db1 runs through the bastion as before, the bastion\'s ~/.ssh holds only authorized_keys, and no agent socket waits there for root to use.',
    learn: [DOCS.ssh, DOCS.hard],
    verb: 'Run Commands', output: 'Laptop Terminal', zone: ZONE,
    parts: [
      { id: 'config', kind: 'File', name: '~/.ssh/config', lang: 'SSH Config', ...AT.config, fixed: true, yaml: S5_CONFIG,
        given: { jump: 'bastion' }, options: { agent: ['no', 'yes'] } },
      { id: 'agent', kind: 'ssh-agent', name: 'your agent', icon: 'key', lang: 'Shell', ...AT.agent, fixed: true,
        yaml: '$ ssh-add -l | wc -l\n13\n# The twelve other keys and id_ed25519.', options: {} },
      { id: 'home', kind: 'Home Folder', name: 'sam on the bastion', icon: 'disk', lang: 'Text', ...AT.home,
        yaml: '# What sits in /home/sam/.ssh on the bastion:\n{{hold}}', options: { hold: ['authorized_keys', 'authorized_keys  id_ed25519'] } },
      { id: 'root', kind: 'User', name: 'root on the bastion', lang: 'Text', ...AT.root, fixed: true,
        yaml: '# Whoever has root on the bastion: an\n# attacker who broke in, or an admin you\n# should not have to trust.', options: {} },
      db1Part(`# db1, ${DB}. sam's authorized_keys\n# holds your id_ed25519.pub.`),
    ],
    links: [
      { id: 'l_session', from: 'config', to: 'home', label: 'runs a command',
        ok: 'The session on the bastion sees authorized_keys and no agent.',
        rules: [{ ...HOLD, err: ['authorized_keys', 'id_ed25519'] }, { ...FORWARD, err: AGENT_SOCKET }] },
      { id: 'l_deny', from: 'root', to: 'db1', label: 'must not log in as you', kind: 'deny',
        ok: 'The bastion holds no private key and no forwarded agent, so root there cannot log in to db1 as sam.', rules: [HOLD, FORWARD] },
    ],
    route: ['l_session'],
    solution: { 'config.agent': 'no', 'home.hold': 'authorized_keys' },
    command: 'ssh db1 hostname\nssh bastion \'ls ~/.ssh; echo "agent: ${SSH_AUTH_SOCK:-none}"\'',
    stdout: ['db1', 'authorized_keys', 'agent: none'],
  },
  {
    key: 'tunnels',
    title: 'Forward a Port Each Way',
    goal: 'psql on your laptop reaches the database on db1, the webhook tester on web1 reaches your app, and nobody else on the office Wi-Fi can use the tunnel.',
    story: 'A port forward carries one TCP port inside an SSH connection. With -L, a local forward, your laptop listens and the server makes the onward connection. With -R, a remote forward, the server listens and your laptop makes the onward connection. The forward reads listen side first: bind_address:port:host:hostport, and the far end resolves host from where it stands.',
    facts: ['PostgreSQL on db1 listens only on localhost, port 5432. psql is the PostgreSQL client. Your ~/.pgpass holds the shop password for 127.0.0.1:15432, so psql does not ask for it.',
      'Your laptop runs its own PostgreSQL on 127.0.0.1:5432, so that port is taken. The app you are building listens on 127.0.0.1:3000.',
      `The webhook tester on web1 posts to http://localhost:8080/hook, on web1 itself; curl, a command-line HTTP client, does the same by hand. Your config has a Host web1 block like db1's, with HostName ${WEB} and ProxyJump bastion.`,
      'In -L bind:port:host:hostport, bind and port are on your laptop, and db1 connects to host:hostport, so localhost there means db1 itself.',
      'In -R port:host:hostport, web1 listens on port, and your laptop connects to host:hostport, so localhost there means your laptop.',
      `Your laptop is ${LAPTOP_IP} on the office Wi-Fi, which other people share. A listener on 127.0.0.1 accepts connections only from the laptop itself; one on 0.0.0.0 accepts them on every interface.`,
      VERSION],
    success: 'psql counts 42 orders on db1 through 127.0.0.1:15432, the webhook reaches your app on port 3000, and the other laptop is refused.',
    learn: [DOCS.ssh, DOCS.network],
    verb: 'Open Tunnels', output: 'Laptop Terminal', zone: ZONE,
    parts: [
      { id: 'tunnel', kind: 'Terminal', name: 'your tunnels', lang: 'Shell', ...AT.tunnel, yaml: S6_TUNNEL,
        options: { lflag: ['-L', '-R'], bind: ['127.0.0.1', '0.0.0.0'], lport: ['15432', '5432'], target: ['localhost', DB], rflag: ['-R', '-L'] } },
      laptopPart('# Already listening on your laptop:\n# 127.0.0.1:5432  your own PostgreSQL\n# 127.0.0.1:3000  the app you build'),
      { id: 'cowork', kind: 'User', name: 'another laptop', lang: 'Shell', ...AT.cowork, fixed: true,
        yaml: `# Someone else on the office Wi-Fi:\n$ psql -h ${LAPTOP_IP} -p 15432 shop`, options: {} },
      db1Part(`# postgresql.conf on db1, ${DB}\nlisten_addresses = 'localhost'\nport = 5432\n# Database shop, table orders.`),
      { id: 'web1', kind: 'Server', name: 'web1', lang: 'Text', ...AT.web1, fixed: true,
        yaml: `# web1, ${WEB}, private network.\n# Its webhook tester posts to\n# http://localhost:8080/hook`, options: {} },
    ],
    links: [
      { id: 'l_tunnel', from: 'tunnel', to: 'db1', label: 'local forward',
        ok: 'Your laptop listens on 127.0.0.1:15432, and db1 connects each connection to its own localhost:5432.', rules: TUNNEL_RULES },
      { id: 'l_deny', from: 'cowork', to: 'tunnel', label: 'must be refused', kind: 'deny',
        ok: 'The tunnel listens on 127.0.0.1 only, so the other laptop is refused.',
        rules: [{ uses: ['tunnel.bind', 'tunnel.lflag', 'tunnel.lport', 'tunnel.target'],
          test: (get) => !(get('tunnel.bind') === '0.0.0.0' && get('tunnel.lflag') === '-L' && get('tunnel.lport') === '15432' && get('tunnel.target') === 'localhost'),
          why: `With bind address 0.0.0.0, your laptop listens on port 15432 on every interface, the Wi-Fi too. The other laptop connects to ${LAPTOP_IP}:15432 and reaches PostgreSQL on db1 through your tunnel, past the bastion and past db1's localhost-only setting. Only the database password still stands in its way.` }] },
      { id: 'l_reverse', from: 'tunnel', to: 'web1', label: 'remote forward',
        ok: 'web1\'s sshd listens on its loopback port 8080 and sends each connection back through your SSH connection.',
        rules: [{ uses: ['tunnel.rflag'], test: is('tunnel.rflag', '-R'),
          why: '-L makes your laptop listen on port 8080 and has web1 connect to its own port 3000. Nothing listens on web1\'s port 8080, so the webhook tester is refused.',
          err: 'curl: (7) Failed to connect to localhost port 8080 after 0 ms: Could not connect to server' }] },
      { id: 'l_app', from: 'web1', to: 'laptop', label: 'reaches the app', kind: 'ref',
        ok: 'Your laptop makes the onward connection to localhost:3000, so the webhook lands in the app you are building.', rules: [] },
    ],
    route: ['l_tunnel', 'l_reverse', 'l_app'],
    solution: { 'tunnel.lflag': '-L', 'tunnel.bind': '127.0.0.1', 'tunnel.lport': '15432', 'tunnel.target': 'localhost', 'tunnel.rflag': '-R' },
    command: 'ssh -f -N {{tunnel.lflag}} {{tunnel.bind}}:{{tunnel.lport}}:{{tunnel.target}}:5432 db1\npsql -h 127.0.0.1 -p 15432 shop \\\n  -c \'select count(*) from orders\'\nssh -f -N {{tunnel.rflag}} 8080:localhost:3000 web1\nssh web1 curl -sS -X POST \\\n  http://localhost:8080/hook',
    stdout: [' count ', '-------', '    42', '(1 row)', '', 'hook received'],
  },
  {
    key: 'dropin',
    title: 'Turn Off Passwords With a Drop-In That Wins',
    goal: 'The bastion accepts keys only, and you read the value sshd will use before you reload it.',
    story: 'A bot on the internet guesses passwords on the bastion all day, because the cloud image left password logins on. sshd reads its main file, and the Include line at the top pulls in every .conf file in sshd_config.d, a folder of drop-ins, small files that each change a few settings, in name order. For each keyword the first value sshd reads wins, so an earlier drop-in beats a later one. A file can look right and still lose, so read the values sshd will really use before you reload.',
    facts: ['The bastion runs Debian 13. Its main sshd_config starts with Include /etc/ssh/sshd_config.d/*.conf.',
      'The cloud image left 50-cloud-init.conf in that folder. It sets PasswordAuthentication yes.',
      'sshd -t reads every config file and reports errors with the file and line; it prints nothing when all is well. sshd -T prints the value sshd will use for each keyword. systemctl is-active says whether the running sshd is up; it reads no config file.',
      'OpenSSH before 10.4 prints the sshd -T keywords in lower case, as here; 10.4 and later print them in mixed case, such as PasswordAuthentication no.',
      'systemctl reload ssh makes the running sshd read its files again. Sessions already open stay open.',
      'sudoedit opens a file that only root may change in your own editor. Like most cloud images, the bastion lets sam use sudo without a password.',
      VERSION],
    success: 'sshd -T prints passwordauthentication no, the reload takes it, and the bot is offered only publickey, with nothing to guess.',
    learn: [DOCS.ssh, DOCS.hard],
    verb: 'Reload sshd', output: 'Bastion Terminal', zone: ZONE,
    parts: [
      { id: 'term', kind: 'Terminal', name: 'your bastion session', lang: 'Shell', ...AT.term, yaml: S7_TERM,
        options: { check: ['sshd -t', 'systemctl is-active ssh'] } },
      bastionPart(MAIN_CONFIG),
      { id: 'cloud', kind: 'File', name: '50-cloud-init.conf', lang: 'sshd_config', ...AT.cloud, fixed: true,
        yaml: '# /etc/ssh/sshd_config.d/50-cloud-init.conf\nPasswordAuthentication yes', options: {} },
      { id: 'lock', kind: 'File', name: 'your drop-in', lang: 'sshd_config', ...AT.lock, yaml: S7_LOCK,
        options: { name: ['10-lockdown.conf', '99-lockdown.conf', '10-lockdown'], pw: ['no', 'yes'] } },
      { id: 'bot', kind: 'Bot', name: 'password bot', icon: 'globe', lang: 'Text', ...AT.bot, fixed: true,
        yaml: '# A bot on the internet tries\n# common passwords all day.', options: {} },
    ],
    links: [
      { id: 'l_check', from: 'term', to: 'bastion', label: 'checks the files',
        ok: 'sshd -t reads every file and finds no error.', rules: [CHECK] },
      { id: 'l_read', from: 'lock', to: 'bastion', label: 'Include', kind: 'ref',
        ok: 'The name ends in .conf and sorts before 50-cloud-init.conf, so sshd reads your file first and its value wins.', rules: [NAME_READ, FIRST] },
      { id: 'l_bot', from: 'bot', to: 'bastion', label: 'must be refused', kind: 'deny',
        ok: 'sshd offers only publickey, so the bot has nothing to guess against.', rules: [NAME_READ, PW, FIRST] },
    ],
    route: ['l_check', 'l_read'],
    solution: { 'term.check': 'sshd -t', 'lock.name': '10-lockdown.conf', 'lock.pw': 'no' },
    command: 'sudoedit /etc/ssh/sshd_config.d/{{lock.name}}\nsudo {{term.check}}\nsudo sshd -T | grep -i passwordauthentication\nsudo systemctl reload ssh',
    stdout: ['passwordauthentication no'],
  },
  {
    key: 'allow_users',
    title: 'Let Only Two Accounts In and Prove It',
    goal: 'The bastion lets in only sam and deploy, refuses root, and you prove it before you close your session.',
    story: 'Only two accounts have any business on the bastion: you, and deploy, which the deploy pipeline uses to hop to the servers. AllowUsers lists the accounts sshd lets in and refuses everyone else; PermitRootLogin says whether root may log in at all. These are the settings that lock people out, you included, so prove a new login works while your current session stays open to fix things.',
    facts: ['You log in as sam. The deploy pipeline logs in as deploy. Nobody else may log in.',
      'The image build left a key in root\'s authorized_keys. The team\'s policy: PermitRootLogin no on every server, whatever else the config says.',
      'AllowUsers takes names separated by spaces.',
      'PermitRootLogin prohibit-password, the default, lets root log in with a key but not a password. OpenSSH 10.0 prints it under its old name, without-password; 10.6 prints prohibit-password.',
      'Your drop-in from the last stage, 10-lockdown.conf, is the file sshd reads first.',
      'A reload changes nothing for sessions already open: your session stays open whatever the new settings say.',
      VERSION],
    success: 'sshd -T shows permitrootlogin no and both accounts. From a new terminal ssh bastion whoami prints sam, the pipeline still deploys, and root\'s key is refused.',
    learn: [DOCS.ssh, DOCS.hard],
    verb: 'Reload sshd', output: 'Bastion Terminal', zone: ZONE,
    parts: [
      { id: 'term', kind: 'Terminal', name: 'your bastion session', lang: 'Shell', ...AT.term, yaml: S8_TERM,
        options: { prove: ['ssh bastion whoami in a new terminal', 'exit, then ssh bastion again'] } },
      { id: 'lock', kind: 'File', name: 'your drop-in', lang: 'sshd_config', ...AT.lock, fixed: true, yaml: S8_LOCK, given: LOCK_GIVEN,
        options: { root: ['no', 'prohibit-password'], users: ['sam deploy', 'sam,deploy', 'deploy'] } },
      bastionPart(MAIN_CONFIG),
      laptopPart('# A new terminal on your laptop:\n$ ssh bastion whoami'),
      { id: 'pipeline', kind: 'Pipeline', name: 'deploy pipeline', lang: 'Shell', ...AT.pipeline, fixed: true,
        yaml: `# Its key is in deploy's authorized_keys.\n$ ssh deploy@${BASTION} ...`, options: {} },
      { id: 'rootkey', kind: 'File', name: 'root\'s authorized_keys', lang: 'Text', ...AT.rootkey, fixed: true,
        yaml: '# /root/.ssh/authorized_keys on the bastion\n# holds the image build\'s key.', options: {} },
    ],
    links: [
      { id: 'l_prove', from: 'term', to: 'bastion', label: 'prove it',
        ok: 'You test a new login while this session stays open to fix anything it finds.', rules: [PROVE] },
      { id: 'l_sam', from: 'laptop', to: 'bastion', label: 'sam logs in',
        ok: 'sam is on the AllowUsers list, so your key still lets you in.',
        rules: [
          { uses: ['lock.users'], test: not('lock.users', 'sam,deploy'),
            why: `${COMMA} ${NOT_LISTED('sam')}, and the new login fails with sam@${BASTION}: Permission denied (publickey).`,
            err: 'allowusers sam,deploy' },
          { uses: ['lock.users'], test: not('lock.users', 'deploy'),
            why: `AllowUsers deploy leaves you out. ${NOT_LISTED('sam')}, and the new login fails with sam@${BASTION}: Permission denied (publickey).`,
            err: 'allowusers deploy' },
        ] },
      { id: 'l_deploy', from: 'pipeline', to: 'bastion', label: 'deploy logs in',
        ok: 'deploy is on the AllowUsers list, so the pipeline still logs in.',
        rules: [{ uses: ['lock.users'], test: not('lock.users', 'sam,deploy'),
          why: `${COMMA} sshd logs that deploy is not allowed because not listed in AllowUsers, and the pipeline fails with deploy@${BASTION}: Permission denied (publickey).`,
          err: 'allowusers sam,deploy' }] },
      { id: 'l_root', from: 'rootkey', to: 'bastion', label: 'must be refused', kind: 'deny',
        ok: 'PermitRootLogin no refuses root by every method, whatever AllowUsers says.',
        rules: [{ uses: ['lock.root'], test: is('lock.root', 'no'),
          why: 'prohibit-password, the default, still lets root log in with a key, and root has one from the image build. Today only AllowUsers keeps root out, so one edit to that list lets the key in: in the lab, adding root to AllowUsers let the image key log in. The policy needs PermitRootLogin no, which refuses root whatever AllowUsers says.',
          err: 'permitrootlogin without-password' }] },
    ],
    route: ['l_prove', 'l_sam', 'l_deploy'],
    solution: { 'term.prove': 'ssh bastion whoami in a new terminal', 'lock.root': 'no', 'lock.users': 'sam deploy' },
    command: 'sudoedit /etc/ssh/sshd_config.d/10-lockdown.conf\nsudo sshd -t\nsudo systemctl reload ssh\nsudo sshd -T | grep -E \'^(permitrootlogin|allowusers)\'',
    stdout: ['permitrootlogin no', 'allowusers sam', 'allowusers deploy'],
  },
];

// The pack the Builder pages read. Every file in this folder exports one.
export const PACK = {
  key: 'ssh',
  order: 23,
  title: 'SSH Builder',
  // The eight stages build one estate: each keeps what the last one built.
  grows: true,
  blurb: 'Log in with a key, save a config, hop through a bastion, forward ports and lock down sshd safely.',
  topics: ['ssh'],
  scenarios: SCENARIOS,
};
