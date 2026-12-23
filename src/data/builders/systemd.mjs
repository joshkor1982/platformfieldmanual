// The seven Service Builder stages tell one story about one server, easy to
// hard. You write a unit file that runs the shop app, make systemd bring it
// back after a crash, start it at every boot, order it after its database with
// a drop-in, replace a cron line with a timer, read the journal to fix the unit
// after an upgrade, and lock the service down with a hardening drop-in. Each
// stage keeps what the one before built, so the board grows into the whole
// server: the shell and the journal in column 1, shop.service and its drop-ins
// in column 2, what they start and touch to the right, and the nightly report
// in rows 4 and 5.
//
// The shape follows kubernetes.mjs: {{name}} marks a value the player fills in,
// `options` lists the choices, `given` values arrive finished. A stage's
// `command` is what you type to prove it, `stdout` what those commands print
// when it is right, and a rule's `err` the lines that show its mistake.
//
// Every `command`, `stdout` and `err` line was captured in a lab: systemd as
// PID 1 in two containers, Debian 13 (systemd 257.13, PostgreSQL 17,
// util-linux 2.41) and Fedora 45 (systemd 262.2, PostgreSQL 18), with a
// stand-in shop app that behaves as the facts say. Every option and the pairs
// of wrong options were run on both; reboots were real container restarts. The
// quoted lines are Debian's, and Fedora printed the same except where a fact
// says otherwise. Times, PIDs and the time left in list-timers are from one
// run. An `err` holds the lines that show the mistake, not every line.

const is = (ref, want) => (get) => get(ref) === want;
const not = (ref, bad) => (get) => get(ref) !== bad;

const VERSION = 'Every line here comes from systemd 257 on Debian 13. systemd 262 on Fedora 45 prints the same, except where a fact says otherwise.';
const DOCS = {
  systemd: { label: 'Linux and systemd', href: '/docs/linux_systemd/' },
  hard: { label: 'Linux Hardening', href: '/docs/linux_hardening/' },
};

// One place for every part on the shared board.
const AT = {
  term: { x: 1, y: 1 },
  journal: { x: 1, y: 2 },
  cron: { x: 1, y: 4 },
  unit: { x: 2, y: 1 },
  dropin: { x: 2, y: 2 },
  harden: { x: 2, y: 3 },
  timer: { x: 2, y: 4 },
  off: { x: 2, y: 5 },
  app: { x: 3, y: 1 },
  target: { x: 3, y: 2 },
  state: { x: 3, y: 3 },
  svc: { x: 3, y: 4 },
  db: { x: 4, y: 1 },
  helper: { x: 4, y: 2 },
  uploads: { x: 4, y: 3 },
  notes: { x: 5, y: 1 },
  www: { x: 5, y: 3 },
};
const ZONE = 'Server';

// The parts that recur. Each keeps its kind, name and place in every stage.
const termPart = (yaml, options = {}) => ({ id: 'term', kind: 'Terminal', name: 'on the server', lang: 'Shell', ...AT.term, fixed: true, yaml, options });
const unitPart = (yaml, extra = {}) => ({ id: 'unit', kind: 'Unit File', name: 'shop.service', icon: 'file', lang: 'Unit File', ...AT.unit, yaml, options: {}, ...extra });
const appPart = (yaml) => ({ id: 'app', kind: 'Server', name: 'shop app', lang: 'Text', ...AT.app, fixed: true, yaml, options: {} });

// What systemctl prints, shared by several stages.
const WARN_RELOAD = 'Warning: The unit file, source configuration file or drop-ins of shop.service changed on disk. Run \'systemctl daemon-reload\' to reload units.';
const BAD_SETTING = (u) => [`Failed to start ${u}: Unit ${u} has a bad unit file setting.`, `See system logs and 'systemctl status ${u}' for details.`];
const CREATED = (target, unit = 'shop.service') => `Created symlink '/etc/systemd/system/${target}.wants/${unit}' \u2192 '/etc/systemd/system/${unit}'.`;
const JOB = (because) => [`Job for shop.service failed because ${because}.`, 'See "systemctl status shop.service" and "journalctl -xeu shop.service" for details.'];
const RETRY = 'Restart=on-failure starts it again every 5 seconds, and every try fails the same way.';

// ---------- Stage 1: a unit file ----------

const EXEC_OK = '/opt/shop/bin/shop --port 8080';
const HEAD = '# /etc/systemd/system/shop.service\n[Unit]\nDescription=Shop web app\n\n[Service]';
const UNIT_1 = `${HEAD}\nUser={{user}}\nExecStart={{exec}}`;

// ---------- Stage 2: restart after a crash ----------

const UNIT_2 = `${HEAD}\nUser=shop\nExecStart=${EXEC_OK}\nRestart={{restart}}\nRestartSec={{restartsec}}`;

// ---------- Stage 3: start at boot ----------

const UNIT_3 = `${HEAD}\nUser=shop\nExecStart=${EXEC_OK}\nRestart=on-failure\nRestartSec=5s\n\n[Install]\nWantedBy={{wantedby}}`;

// ---------- Stage 4: order after the database ----------

const UNIT_4 = `${HEAD}\nUser=shop\nEnvironmentFile=/etc/shop.env\nExecStart=${EXEC_OK}\nRestart=on-failure\nRestartSec=5s\n\n[Install]\nWantedBy=multi-user.target`;
const DROPIN_DB = '# /etc/systemd/system/shop.service.d/10-db.conf\n{{section}}\n{{dep}}=postgresql.service\n{{order}}=postgresql.service';
const S4_TERM = '# After you save the drop-in:\n$ sudo systemctl {{reload}}\n# Test it in a quiet hour:\n$ sudo systemctl stop postgresql.service\n$ systemctl is-active shop.service\n$ sudo systemctl start shop.service\n$ systemctl is-active postgresql.service shop.service';
// With no dependency loaded: shop keeps running when PostgreSQL stops, and
// starting shop leaves PostgreSQL stopped.
const NO_DEPS = ['active', 'inactive', 'active'];

// ---------- Stage 5: a timer ----------

const LIST_HEAD = 'NEXT                        LEFT LAST PASSED UNIT              ACTIVATES';
const NO_TIMERS = ['NEXT LEFT LAST PASSED UNIT ACTIVATES', '0 timers listed.', 'Pass --all to see loaded but inactive timers, too.'];
const NO_INSTALL = ['The unit files have no installation config (WantedBy=, RequiredBy=, UpheldBy=,',
  'Also=, or Alias= settings in the [Install] section, and DefaultInstance= for',
  'template units). This means they are not meant to be enabled or disabled using systemctl.',
  ' ', 'Possible reasons for having these kinds of units are:',
  '\u2022 A unit may be statically enabled by being symlinked from another unit\'s', '  .wants/, .requires/, or .upholds/ directory.',
  '\u2022 A unit\'s purpose may be to act as a helper for some other unit which has', '  a requirement dependency on it.',
  '\u2022 A unit may be started when needed via activation (socket, path, timer,', '  D-Bus, udev, scripted systemctl call, ...).',
  '\u2022 In case of template units, the unit is meant to be enabled with some', '  instance name specified.'];

// ---------- Stage 6: diagnose an upgrade ----------

const SHOPD = '/opt/shop/bin/shopd --port 8080';
const ENV_OK = '/etc/shop/shop.env';
const UNIT_6 = '# /etc/systemd/system/shop.service\n# The drop-in 10-db.conf still applies.\n[Unit]\nDescription=Shop web app\n\n[Service]\nType={{type}}\nUser=shop\nEnvironmentFile={{envfile}}\nExecStart={{exec}}\nRestart=on-failure\nRestartSec=5s\n\n[Install]\nWantedBy=multi-user.target';
const J = (time, who, text) => `Dec 23 ${time} server1 ${who}: ${text}`;
const NO_EXEC = (path, pid, time) => [...JOB('the control process exited with error code'),
  J(time, `(${path.split('/').pop()})[${pid}]`, `shop.service: Unable to locate executable '${path}': No such file or directory`),
  J(time, 'systemd[1]', 'shop.service: Main process exited, code=exited, status=203/EXEC')];
const timedOut = 'systemctl restart waits until the start timeout runs out (90 seconds on Debian 13, 45 on Fedora 45), then systemd logs start operation timed out. Terminating. and Failed with result \'timeout\'. Restart=on-failure then starts the same wait again.';

// ---------- Stage 7: a hardening drop-in ----------

const UNIT_7 = '# /etc/systemd/system/shop.service\n# The drop-in 10-db.conf still applies.\n[Unit]\nDescription=Shop web app\n\n[Service]\nType=exec\nUser=shop\nEnvironmentFile=/etc/shop/shop.env\nExecStart=/opt/shop/bin/shopd --port 8080 \\\n  --uploads /srv/shop/uploads\nRestart=on-failure\nRestartSec=5s\n\n[Install]\nWantedBy=multi-user.target';
const HARDEN = '# /etc/systemd/system/shop.service.d/20-harden.conf\n[Service]\nProtectSystem={{ps}}\nReadWritePaths={{rw}}\nNoNewPrivileges={{nnp}}\nProtectHome=yes\nPrivateTmp=yes';
const RW_OK = '/var/lib/shop /srv/shop/uploads';
const strict = (get) => get('harden.ps') === 'strict';
const RO = (path) => `touch: cannot touch '${path}/probe': Read-only file system`;
const S7_COMMAND = 'sudo systemctl daemon-reload\nsudo systemctl restart shop.service\nsleep 1\npid=$(systemctl show -P MainPID shop.service)\nsudo nsenter -t "$pid" -m touch /srv/shop/uploads/probe /srv/shop/www/probe\ngrep NoNewPrivs /proc/"$pid"/status';
const WWW_OPEN = (get) => `${get('harden.ps') === 'full'
  ? 'ProtectSystem=full makes /usr, /boot, /efi and /etc read-only, but not /srv.'
  : 'ProtectSystem=yes makes only /usr, /boot and /efi read-only.'} Both test writes go through and touch prints nothing. shop owns /srv/shop/www, so a hijacked shop can rewrite the site.`;

// ---------- The seven stages ----------

export const SCENARIOS = [
  {
    key: 'service',
    title: 'Run the App as a Service',
    goal: 'systemctl start shop.service runs the shop app as the shop account, and systemctl is-active prints active.',
    story: 'You start the shop app by hand in a terminal, so it stops when you log out and nobody sees when it dies. systemd is the program that starts and watches the services on a Linux server, and systemctl is the command you use to talk to it. A unit file tells systemd what to run and as which account: the file /etc/systemd/system/shop.service is the unit shop.service.',
    facts: ['The program is /opt/shop/bin/shop. It listens on port 8080 and writes orders to /var/lib/shop, a directory only the account shop may open (mode 0750). When it starts, it checks that it can write there, and exits with status 1 when it cannot.',
      'shop serves the public internet, so a bug in it may one day let an attacker run code inside it. That code runs as the account shop runs as. As root, it can read every password hash in /etc/shadow, add its own SSH key for root, and replace any program on the server. As shop, it can change only what shop owns.',
      'systemd does not use your shell\'s PATH, the list of folders your shell searches for a command. ExecStart= takes an absolute path, one that starts with /. A bare name such as shop is looked up only in systemd\'s own list, such as /usr/local/bin and /usr/bin. A relative path such as ./bin/shop is refused when systemd loads the unit.',
      'Without a Type= line, the unit is Type=simple: systemd counts it as started the moment it forks, before the program runs, so systemctl start returns without an error even when the program cannot run. The reason shows in the journal, systemd\'s log, which journalctl reads.',
      'systemctl is-active prints active while the unit runs, failed after it exited with an error, and inactive when it never started. A new unit file needs no daemon-reload: systemctl start finds it by name.',
      'systemd-analyze verify checks a unit file without starting it.',
      VERSION],
    success: 'systemd logs Started shop.service - Shop web app., and shop runs as the shop account and writes its orders to /var/lib/shop.',
    learn: [DOCS.systemd],
    verb: 'Start the Service', output: 'Terminal', lang: 'Unit File', zone: ZONE,
    parts: [
      termPart('# The unit file is new, so systemctl\n# finds it by name.\n$ sudo systemctl start shop.service\n$ sleep 2\n$ systemctl is-active shop.service'),
      unitPart(UNIT_1, { options: { user: ['shop', 'root', 'nobody'], exec: [EXEC_OK, 'shop --port 8080', './bin/shop --port 8080'] } }),
      { ...appPart('$ ls -l /opt/shop/bin\n-rwxr-xr-x 1 root root  shop\n$ ls -ld /var/lib/shop\ndrwxr-x--- 2 shop shop  /var/lib/shop'), lang: 'ls' },
    ],
    links: [
      { id: 'l_start', from: 'term', to: 'unit', label: 'systemctl start',
        ok: 'systemctl start finds the new file shop.service by name and starts it.', rules: [] },
      { id: 'l_exec', from: 'unit', to: 'app', label: 'ExecStart',
        ok: 'systemd runs /opt/shop/bin/shop as shop, which may write /var/lib/shop.',
        rules: [
          { uses: ['unit.exec'], test: (get) => !get('unit.exec').startsWith('./'),
            why: 'systemd refuses a relative path when it loads the unit and logs Neither a valid executable name nor an absolute path: ./bin/shop. The unit has a bad unit file setting, so systemctl start fails and nothing runs. systemd-analyze verify catches this before you try.',
            err: [...BAD_SETTING('shop.service'), 'inactive'] },
          { uses: ['unit.exec'], test: is('unit.exec', EXEC_OK),
            why: 'systemd does not look in /opt/shop/bin. systemctl start returns without an error, because Type=simple counts the unit as started before the program runs, but the journal shows Unable to locate executable \'shop\': No such file or directory, and the process ends with status=203/EXEC. systemd-analyze verify warns first: Command shop is not executable.',
            err: 'failed' },
          { uses: ['unit.user'], test: not('unit.user', 'nobody'),
            why: 'systemd warns Special user nobody configured, this is not safe!, because many programs share that account. nobody cannot open /var/lib/shop, which only shop may enter, so shop cannot write its orders and exits with status 1 as it starts.',
            err: 'failed' },
          { uses: ['unit.user'], test: not('unit.user', 'root'),
            why: 'root may write /var/lib/shop, so shop runs and is-active prints active, but as root. A bug that lets an attacker run code in shop now runs that code as root: it can read /etc/shadow, add an SSH key for root and replace any program. Run it as shop, the account that owns /var/lib/shop.' },
        ] },
    ],
    route: ['l_start', 'l_exec'],
    solution: { 'unit.user': 'shop', 'unit.exec': EXEC_OK },
    command: 'sudo systemctl start shop.service\nsleep 2\nsystemctl is-active shop.service',
    stdout: ['active'],
  },
  {
    key: 'restart',
    title: 'Bring the App Back After a Crash',
    goal: 'When shop crashes, systemd starts it again, and it keeps trying through a payment outage without giving up.',
    story: 'shop runs as a service now, but when it crashes it stays down until someone notices. Restart= tells systemd when to start the program again after it exits on its own, and RestartSec= how long to wait first. You test it the way a crash happens: systemctl kill sends a signal, a message from the kernel that can end a program, to the service.',
    facts: ['shop crashes in two ways. A bug can kill it with a crash signal such as SIGSEGV, which the kernel sends when a program touches memory it must not. And when it loses the payment service, it exits with status 1, and every start exits with status 1 until the payment service is back.',
      'The payment service goes away for up to 30 seconds when its team upgrades it.',
      'Restart=no is the default. on-failure restarts after a non-zero exit status, a crash signal such as SIGSEGV or SIGKILL, or a timeout, but not after a clean exit or systemctl stop. on-abort restarts only after a crash signal, never after an exit status.',
      'RestartSec= is the wait between the end of the program and the next start. The default is 100 ms.',
      'systemd allows five starts of a unit in 10 seconds, automatic restarts included (StartLimitBurst=5, StartLimitIntervalSec=10s). It refuses the sixth with Start request repeated too quickly, and the unit stays failed until someone starts it.',
      'systemctl kill --signal=SIGKILL ends the program the way a crash does. systemctl show -p prints the properties you name: NRestarts counts automatic restarts, and ActiveState says whether the unit runs now. Fedora 45 prints the same values in another order.',
      'You edited a unit file systemd already loaded, so daemon-reload makes systemd read it again.',
      VERSION],
    success: 'systemd logs Scheduled restart job, restart counter is at 1, and shop is back. In a 30 second payment outage it tries every 5 seconds, at most three starts in any 10 seconds, and runs again once the payment service does.',
    learn: [DOCS.systemd],
    verb: 'Crash It on Purpose', output: 'Terminal', lang: 'Unit File', zone: ZONE,
    parts: [
      termPart('$ sudo systemctl daemon-reload\n$ sudo systemctl restart shop.service\n# Crash it on purpose:\n$ sudo systemctl kill --signal=SIGKILL shop.service\n$ sleep 6\n$ systemctl show -p NRestarts -p ActiveState shop.service'),
      unitPart(UNIT_2, { options: { restart: ['on-failure', 'no', 'on-abort'], restartsec: ['5s', '100ms', '1s'] } }),
      appPart('# How shop crashes:\n# a signal such as SIGSEGV, or\n# exit status 1 when the payment\n# service is down. Then every start\n# exits 1 until it is back, for up\n# to 30 seconds.'),
    ],
    links: [
      { id: 'l_kill', from: 'term', to: 'unit', label: 'kill SIGKILL',
        ok: 'daemon-reload loads the edited unit, restart starts shop with it, and SIGKILL crashes it on purpose.', rules: [] },
      { id: 'l_restart', from: 'unit', to: 'app', label: 'Restart=',
        ok: 'Restart=on-failure starts shop again after a crash signal and after exit status 1, and RestartSec=5s keeps a 30 second outage under the start limit.',
        rules: [
          { uses: ['unit.restart'], test: not('unit.restart', 'no'),
            why: 'Restart=no is the default: after the kill, systemd logs Failed with result \'signal\' and leaves shop failed until someone starts it.',
            err: ['NRestarts=0', 'ActiveState=failed'] },
          { uses: ['unit.restart'], test: not('unit.restart', 'on-abort'),
            why: 'This test passes: SIGKILL is a crash signal, so on-abort restarts shop and NRestarts=1. But when shop loses the payment service it exits with status 1, an exit status and not a signal, so systemd logs status=1/FAILURE and leaves shop failed. on-failure restarts after both.' },
          { uses: ['unit.restartsec'], test: is('unit.restartsec', '5s'),
            why: (get) => `${get('unit.restartsec') === '100ms'
              ? 'RestartSec=100ms, the default, fits five starts into well under a second.'
              : 'RestartSec=1s still fits five starts into about 5 seconds.'} In the payment outage every start exits 1, the five starts fall inside the 10 second window, and systemd refuses the sixth: Start request repeated too quickly. shop stays failed while the payment service comes back. The SIGKILL test passes either way, because it crashes shop only once.` },
        ] },
    ],
    route: ['l_kill', 'l_restart'],
    solution: { 'unit.restart': 'on-failure', 'unit.restartsec': '5s' },
    command: 'sudo systemctl daemon-reload\nsudo systemctl restart shop.service\nsudo systemctl kill --signal=SIGKILL shop.service\nsleep 6\nsystemctl show -p NRestarts -p ActiveState shop.service',
    stdout: ['NRestarts=1', 'ActiveState=active'],
  },
  {
    key: 'boot',
    title: 'Start the App at Every Boot',
    goal: 'shop starts at every boot with nobody logged in, and systemctl is-enabled prints enabled.',
    story: 'shop comes back after a crash, but not after a reboot: a unit you only start runs for this boot. A target is a unit that groups others, and at boot systemd starts its default target and every unit that target wants. The [Install] section names the target that should want shop, and systemctl enable makes that real by linking the unit into the target\'s .wants folder.',
    facts: ['On this server, systemctl get-default prints multi-user.target, the target for a server with networking and no desktop. graphical.target, the desktop target, is not started here. On a server whose default is graphical.target, that target pulls in multi-user.target.',
      'WantedBy= in [Install] names the target. systemctl enable reads it, creates the link in /etc/systemd/system/<target>.wants/, and reloads systemd, so it needs no daemon-reload.',
      'systemctl start runs a unit now and creates no link. enable creates the link and starts nothing now. enable --now does both, and shop already runs.',
      'systemctl is-enabled prints enabled when the link exists, and disabled when the unit has an [Install] section but no link.',
      'You added the [Install] section to shop.service after systemd loaded it.',
      VERSION],
    success: 'systemctl enable links shop.service into multi-user.target.wants, and is-enabled prints enabled. After a reboot, systemctl is-active shop.service prints active before anyone logs in.',
    learn: [DOCS.systemd],
    verb: 'Enable at Boot', output: 'Terminal', lang: 'Unit File', zone: ZONE,
    parts: [
      termPart('$ sudo systemctl {{enable}} shop.service\n$ systemctl is-enabled shop.service', { enable: ['enable', 'start', 'restart'] }),
      unitPart(UNIT_3, { options: { wantedby: ['multi-user.target', 'graphical.target'] } }),
      { id: 'target', kind: 'Target', name: 'boot target', icon: 'node', lang: 'Shell', ...AT.target, fixed: true,
        yaml: '$ systemctl get-default\nmulti-user.target\n# At boot systemd starts this target\n# and every unit in its .wants folder.', options: {} },
    ],
    links: [
      { id: 'l_enable', from: 'term', to: 'unit', label: 'systemctl enable',
        ok: 'enable reads [Install], creates the boot link and reloads systemd.',
        rules: [
          { uses: ['term.enable'], test: is('term.enable', 'enable'),
            why: (get) => `${get('term.enable') === 'start'
              ? 'shop already runs, so start changes nothing now.'
              : 'restart stops shop and starts it again, still from the unit systemd loaded before you added [Install].'} It creates no link, so is-enabled prints disabled, and after the next reboot shop stays down. The warning is there because the file changed after systemd loaded it.`,
            err: [WARN_RELOAD, 'disabled'] },
        ] },
      { id: 'l_boot', from: 'unit', to: 'target', label: 'WantedBy=',
        ok: 'WantedBy=multi-user.target links shop into the target this server boots to.',
        rules: [
          { uses: ['unit.wantedby'], test: is('unit.wantedby', 'multi-user.target'),
            why: 'enable does what WantedBy= says: it links shop into graphical.target.wants, and is-enabled prints enabled. But this server boots to multi-user.target and never starts graphical.target, so after a reboot shop stays down. In the lab, a reboot left it inactive.',
            err: [CREATED('graphical.target'), 'enabled'] },
        ] },
    ],
    route: ['l_enable', 'l_boot'],
    solution: { 'term.enable': 'enable', 'unit.wantedby': 'multi-user.target' },
    command: 'sudo systemctl {{term.enable}} shop.service\nsystemctl is-enabled shop.service',
    stdout: [CREATED('multi-user.target'), 'enabled'],
  },
  {
    key: 'ordering',
    title: 'Start the App After Its Database',
    goal: 'At boot, shop starts only once PostgreSQL accepts connections, and shop stops and starts with PostgreSQL.',
    story: 'shop now keeps its orders in PostgreSQL, a database server on the same machine. At every boot systemd starts both at the same time: shop finds nothing on port 5432, exits 1, and comes up only on its restart 5 seconds later, with an error in the journal every time. A drop-in adds the dependency to shop.service without editing the unit file.',
    facts: ['shop.service reads /etc/shop.env, which sets SHOP_DB=127.0.0.1:5432, the address of PostgreSQL. EnvironmentFile= loads variables from a file before the program starts. systemd already loaded this unit.',
      'shop connects to PostgreSQL once, when it starts, and exits with status 1 when it cannot. If PostgreSQL restarts, shop\'s connection dies, and shop answers every page with an error until shop restarts too.',
      'postgresql.service counts as started only once PostgreSQL accepts connections. On Fedora it runs postgres with Type=notify, which tells systemd when it is ready. On Debian and Ubuntu it is a Type=oneshot wrapper, a unit that runs one short command, which starts after the cluster unit, such as postgresql@17-main.service, and that unit waits for the server. Either way, After=postgresql.service waits for a ready database.',
      'Without an order, systemd starts the units a target pulls in at the same time.',
      'Order and requirement are separate settings. After= and Before= set only which start must finish first. Wants= and Requires= pull the other unit in when this one starts, but without After= systemd starts both at the same moment. Requires= also stops or restarts this unit when you stop or restart the other with systemctl. Wants= does neither.',
      'A drop-in is a .conf file in /etc/systemd/system/<unit>.d/. It adds settings to the unit and uses the same section headers: [Unit] for dependencies and order, [Service] for how to run, [Install] for what enable links.',
      'systemctl daemon-reload makes systemd reread unit files and drop-ins. systemctl reload asks a running program to reread its own config through ExecReload=, and shop.service has none.',
      VERSION],
    success: 'Stopping PostgreSQL stops shop, and starting shop brings PostgreSQL up first. After a reboot shop connects on its first try: NRestarts=0.',
    learn: [DOCS.systemd],
    verb: 'Test the Order', output: 'Terminal', lang: 'Unit File', zone: ZONE,
    parts: [
      termPart(S4_TERM, { reload: ['daemon-reload', 'reload shop.service', 'restart shop.service'] }),
      unitPart(UNIT_4, { fixed: true }),
      { id: 'dropin', kind: 'Drop-in', name: '10-db.conf', icon: 'file', lang: 'Unit File', ...AT.dropin, yaml: DROPIN_DB,
        options: { section: ['[Unit]', '[Service]', '[Install]'], dep: ['Requires', 'Wants'], order: ['After', 'Before'] } },
      { id: 'db', kind: 'Database', name: 'postgresql.service', lang: 'Text', ...AT.db, fixed: true,
        yaml: '# PostgreSQL on this server, port 5432.\n# It counts as started only once it\n# accepts connections, a few seconds\n# after it starts at boot.', options: {} },
    ],
    links: [
      { id: 'l_reload', from: 'term', to: 'dropin', label: 'daemon-reload',
        ok: 'daemon-reload makes systemd read the new drop-in.',
        rules: [
          { uses: ['term.reload'], test: not('term.reload', 'reload shop.service'),
            why: 'systemctl reload asks a running program to reread its own config, and shop.service has no ExecReload=: Job type reload is not applicable. systemd never reads the drop-in, so stopping PostgreSQL leaves shop running, and starting shop does not bring PostgreSQL back. systemctl start warns that the unit changed on disk.',
            err: ['Failed to reload shop.service: Job type reload is not applicable for unit shop.service.', 'active', WARN_RELOAD, 'inactive', 'active'] },
          { uses: ['term.reload'], test: not('term.reload', 'restart shop.service'),
            why: 'Restarting is not reloading. systemctl warns that the drop-in changed on disk and restarts shop from the unit as systemd loaded it, without the drop-in. Stopping PostgreSQL leaves shop running, and starting shop does not bring PostgreSQL back.',
            err: [WARN_RELOAD, 'active', WARN_RELOAD, 'inactive', 'active'] },
        ] },
      { id: 'l_section', from: 'dropin', to: 'unit', label: 'drop-in',
        ok: 'The settings sit under [Unit], where systemd reads dependencies and order.',
        rules: [
          { uses: ['dropin.section', 'dropin.dep', 'dropin.order'], test: is('dropin.section', '[Unit]'),
            why: (get) => `systemd reads ${get('dropin.dep')}= and ${get('dropin.order')}= only under [Unit]. At daemon-reload it logs Unknown key '${get('dropin.dep')}' in section ${get('dropin.section')}, ignoring., the same for ${get('dropin.order')}, and keeps no dependency at all. Stopping PostgreSQL leaves shop running, starting shop leaves PostgreSQL stopped, and at every boot shop starts beside PostgreSQL, exits 1, and comes up only on its restart 5 seconds later.`,
            err: NO_DEPS },
        ] },
      { id: 'l_db', from: 'unit', to: 'db', label: 'needs',
        ok: 'After= holds shop until PostgreSQL accepts connections. Requires= pulls PostgreSQL in, and stops and restarts shop with it.',
        rules: [
          { uses: ['dropin.order', 'dropin.section'], test: is('dropin.order', 'After'),
            why: (get) => `${get('dropin.section') === '[Unit]' ? 'Before=' : 'Even under [Unit], Before='} sets the order the wrong way round: systemd starts shop first and PostgreSQL after it. At every boot shop finds nothing on port 5432, exits 1, and comes up only on its restart 5 seconds later: in the lab NRestarts=1 after each reboot. In the test, starting shop returns before PostgreSQL is up.` },
          { uses: ['dropin.dep', 'dropin.section'], test: is('dropin.dep', 'Requires'),
            why: (get) => `${get('dropin.section') === '[Unit]' ? 'After= gets' : 'Under [Unit], After= gets'} the boot order right, and Wants= pulls PostgreSQL in when shop starts, but it does not stop shop with it: is-active prints active while the database is down. When you restart postgresql.service, shop keeps running on a dead connection and answers every page with an error. Requires= stops and restarts shop with it.`,
            err: ['active', 'active', 'active'] },
        ] },
    ],
    route: ['l_reload', 'l_section', 'l_db'],
    solution: { 'term.reload': 'daemon-reload', 'dropin.section': '[Unit]', 'dropin.dep': 'Requires', 'dropin.order': 'After' },
    command: 'sudo systemctl {{term.reload}}\nsudo systemctl stop postgresql.service\nsystemctl is-active shop.service\nsudo systemctl start shop.service\nsystemctl is-active postgresql.service shop.service',
    stdout: ['inactive', 'active', 'active'],
  },
  {
    key: 'timer',
    title: 'Replace a Cron Job With a Timer',
    goal: 'The sales report runs every night at 02:30 as a systemd timer, and a night the server was off still gets its report at boot.',
    story: 'A cron line runs the nightly sales report. cron is the older scheduler that runs a command at set times. Its output vanishes, nobody sees when it fails, and a night the server is off has no report. A timer is a unit that starts another unit on a schedule, so the job runs as a service: its output goes to the journal and a failure shows in systemctl. You write the pair, start the timer, and delete the cron file.',
    facts: ['The cron file /etc/cron.d/shop-report holds one line: 30 2 * * * shop /opt/shop/bin/shop-report. It runs at 02:30 every night as the shop account.',
      'A timer is two units: the .timer says when, and a .service says what. A timer starts the service with its own name, so shop-report.timer starts shop-report.service, unless Unit= names another.',
      'The service needs no [Install] section: the timer starts it. The timer has one, so enable can link it into timers.target.',
      'OnCalendar= takes systemd\'s own format, DayOfWeek Year-Month-Day Hour:Minute:Second, with * for any value. daily means *-*-* 00:00:00. systemd-analyze calendar checks an expression and shows when it fires next.',
      'Persistent=true stores the time of the last run on disk. When the timer starts and finds a run it missed, it runs the job at once.',
      'Some nights the server is off at 02:30 for power work.',
      'Type=oneshot means systemd waits for the job to finish and logs its exit status. systemctl list-timers shows when each timer fires next and what it activates.',
      VERSION],
    success: 'list-timers shows shop-report.timer next at 02:30, activating shop-report.service. The cron file is gone, so the report runs once a night, and a night the server was off gets its report as soon as the server boots.',
    learn: [DOCS.systemd],
    verb: 'Run systemctl', output: 'Terminal', lang: 'Unit File', zone: ZONE,
    parts: [
      termPart('$ sudo systemctl daemon-reload\n$ sudo systemctl enable --now {{unit}}\n$ sudo rm /etc/cron.d/shop-report\n$ systemctl list-timers shop-report.timer',
        { unit: ['shop-report.timer', 'shop-report.service'] }),
      { id: 'cron', kind: 'Cron', name: 'shop-report', icon: 'clock', lang: 'crontab', ...AT.cron, fixed: true,
        yaml: '# /etc/cron.d/shop-report, to be deleted\n# min hour day month weekday user command\n30 2 * * * shop /opt/shop/bin/shop-report', options: {} },
      { id: 'timer', kind: 'Timer', name: 'shop-report.timer', icon: 'clock', lang: 'Unit File', ...AT.timer,
        yaml: '# /etc/systemd/system/shop-report.timer\n[Unit]\nDescription=Run the sales report every night\n\n[Timer]\nOnCalendar={{cal}}\nPersistent={{persist}}\n\n[Install]\nWantedBy=timers.target',
        options: { cal: ['*-*-* 02:30:00', '30 2 * * *', 'daily'], persist: ['true', 'false'] } },
      { id: 'svc', kind: 'Unit File', name: 'the report job', icon: 'file', lang: 'Unit File', ...AT.svc,
        yaml: '# /etc/systemd/system/{{svcname}}\n[Unit]\nDescription=Nightly sales report\n\n[Service]\nType=oneshot\nUser=shop\nExecStart=/opt/shop/bin/shop-report',
        options: { svcname: ['shop-report.service', 'report.service', 'shop-report-job.service'] } },
      { id: 'off', kind: 'Server', name: 'a night it was off', lang: 'Text', ...AT.off, fixed: true,
        yaml: '# The server was shut down from 01:00\n# to 06:00. The report for that night\n# must run as soon as it boots.', options: {} },
    ],
    links: [
      { id: 'l_enable', from: 'term', to: 'timer', label: 'enable --now',
        ok: 'enable links shop-report.timer into timers.target for every boot, and --now starts the timer, not the job.',
        rules: [
          { uses: ['term.unit', 'svc.svcname'], test: (get) => get('term.unit') === 'shop-report.timer' || get('svc.svcname') !== 'shop-report.service',
            why: 'The service has no [Install] section, so enable prints The unit files have no installation config and links nothing. --now still starts the service, so the report runs once, right now. The timer never starts, list-timers finds no timer, and nothing runs at 02:30 now that the cron file is gone.',
            err: [...NO_INSTALL, ...NO_TIMERS] },
          { uses: ['term.unit', 'svc.svcname'], test: (get) => get('term.unit') === 'shop-report.timer' || get('svc.svcname') === 'shop-report.service',
            why: 'No unit file is named shop-report.service, so enable fails with Unit shop-report.service does not exist. The timer never starts, and nothing runs at 02:30 now that the cron file is gone.',
            err: ['Failed to enable unit: Unit shop-report.service does not exist', ...NO_TIMERS] },
        ] },
      { id: 'l_cal', from: 'cron', to: 'timer', label: 'same schedule', kind: 'ref',
        ok: '*-*-* 02:30:00 fires every day at 02:30, the time in the cron line.',
        rules: [
          { uses: ['timer.cal'], test: not('timer.cal', '30 2 * * *'),
            why: 'OnCalendar= does not take cron syntax. systemd logs Failed to parse calendar specification, ignoring: 30 2 * * *, then shop-report.timer: Timer unit lacks value setting. Refusing. The timer has a bad unit file setting and cannot start. systemd-analyze calendar \'30 2 * * *\' rejects it too, before you write the file.',
            err: [...BAD_SETTING('shop-report.timer'), '0 timers listed.'] },
          { uses: ['timer.cal', 'svc.svcname'], test: (get) => get('timer.cal') !== 'daily' || get('svc.svcname') !== 'shop-report.service',
            why: 'daily is valid, but it means *-*-* 00:00:00: list-timers shows the next run at midnight instead of 02:30, the time in the cron line.',
            err: [LIST_HEAD, 'Thu 2026-12-24 00:00:00 UTC  15h -         - shop-report.timer shop-report.service'] },
        ] },
      { id: 'l_trigger', from: 'timer', to: 'svc', label: 'activates',
        ok: 'shop-report.timer starts shop-report.service, the unit with its own name.',
        rules: [
          { uses: ['svc.svcname', 'timer.cal'], test: is('svc.svcname', 'shop-report.service'),
            why: (get) => `The timer looks for shop-report.service, and the job is named ${get('svc.svcname')}. ${get('timer.cal') === '30 2 * * *' ? 'Once the schedule parses, starting' : 'Starting'} the timer fails with Job failed, and systemd logs shop-report.timer: Refusing to start, unit shop-report.service to trigger not loaded. systemd-analyze verify on the timer alone does not catch this.`,
            err: ['Job failed. See "journalctl -xe" for details.', ...NO_TIMERS] },
        ] },
      { id: 'l_missed', from: 'off', to: 'timer', label: 'missed run',
        ok: 'Persistent=true finds the 02:30 run it missed and starts the report as the server boots.',
        rules: [
          { uses: ['timer.persist'], test: is('timer.persist', 'true'),
            why: 'With Persistent=false, the timer skips any run it missed while the server was off, so the night the server was off gets no report. list-timers looks the same either way: in the lab, only Persistent=true ran the missed report when the timer started.' },
        ] },
    ],
    route: ['l_enable', 'l_cal', 'l_trigger', 'l_missed'],
    solution: { 'term.unit': 'shop-report.timer', 'timer.cal': '*-*-* 02:30:00', 'timer.persist': 'true', 'svc.svcname': 'shop-report.service' },
    command: 'sudo systemctl daemon-reload\nsudo systemctl enable --now {{term.unit}}\nsudo rm /etc/cron.d/shop-report\nsystemctl list-timers shop-report.timer',
    stdout: [CREATED('timers.target', 'shop-report.timer'), LIST_HEAD, 'Thu 2026-12-24 02:30:00 UTC  18h -         - shop-report.timer shop-report.service',
      '', '1 timers listed.', 'Pass --all to see loaded but inactive timers, too.'],
  },
  {
    key: 'diagnose',
    title: 'Find Why an Upgraded Service Fails',
    goal: 'Read the journal and the release notes, fix the unit, and get shop 2.0 running.',
    story: 'You upgraded shop to release 2.0, and now systemctl restart shop.service fails. Read the journal before you change anything: it says what systemd tried and where it stopped. The release notes say what changed. Three lines in the unit no longer match the program.',
    facts: ['The journal shows the first step that failed. systemd stopped at the environment file, so it never reached the program. After each fix, restart and read the journal again: the next error appears only then.',
      'journalctl -u reads one unit\'s messages, both systemd\'s about the unit and the program\'s own output. -k reads only kernel messages. -t matches the name a program logs under, such as systemd or shopd, not a unit name. -n 5 shows the last five lines.',
      'Before systemd runs ExecStart=, it reads EnvironmentFile=. A - in front of the path tells systemd to carry on when the file is missing.',
      'Type=exec counts the service as started once systemd has run the program, so a program that cannot run makes systemctl restart fail at once. Type=forking waits for the first process to exit and leave a daemon, a background copy of itself, behind. Type=notify waits for the program to send READY=1, a message that says it is ready.',
      'The start timeout is 90 seconds on Debian 13 and 45 seconds on Fedora 45.',
      VERSION],
    success: 'systemctl restart returns once shopd runs, and the journal shows Started shop.service - Shop web app. and shopd connecting to the database.',
    learn: [DOCS.systemd],
    verb: 'Restart and Read Logs', output: 'Journal', lang: 'Unit File', zone: ZONE,
    parts: [
      termPart('$ sudo systemctl daemon-reload\n$ sudo systemctl restart shop.service\n$ sleep 2\n$ sudo journalctl {{jflag}} shop.service -n 5', { jflag: ['-u', '-k', '-t'] }),
      { id: 'journal', kind: 'Journal', name: 'before the fix', icon: 'record', lang: 'journalctl', ...AT.journal, fixed: true,
        yaml: '# The old unit after the upgrade.\n# Long lines wrapped.\nshop.service: Failed to load environment\n  files: No such file or directory\nshop.service: Failed to spawn \'start\' task:\n  No such file or directory\nshop.service: Failed with result \'resources\'.',
        options: {} },
      unitPart(UNIT_6, { options: { type: ['exec', 'forking', 'notify'], envfile: [ENV_OK, '/etc/shop.env', '-/etc/shop.env'], exec: [SHOPD, EXEC_OK, '/opt/shop/shopd --port 8080'] } }),
      { id: 'notes', kind: 'Release Notes', name: 'shop 2.0', icon: 'file', lang: 'Text', ...AT.notes, fixed: true,
        yaml: '# shop 2.0 release notes\n- The program is now shopd, in the\n  same folder as before.\n- Settings moved from /etc/shop.env\n  to /etc/shop/shop.env.\n- shopd stays in the foreground: it no\n  longer forks into the background, and\n  it does not send READY=1.\n- shopd exits 1 if SHOP_DB is not set.',
        options: {} },
      { ...appPart('$ ls /opt/shop/bin\nshop-report  shopd\n$ ls /etc/shop\nshop.env'), lang: 'ls' },
    ],
    links: [
      { id: 'l_logs', from: 'term', to: 'journal', label: 'journalctl',
        ok: 'journalctl -u shop.service shows what systemd did with the unit and what shopd printed.',
        rules: [
          { uses: ['term.jflag'], test: not('term.jflag', '-k'),
            why: '-k reads only kernel messages, and journalctl takes shop.service as a field match it cannot parse.',
            err: 'Failed to add match \'shop.service\': Invalid argument' },
          { uses: ['term.jflag'], test: not('term.jflag', '-t'),
            why: '-t matches the name a program logs under, such as systemd or shopd, and no program logs as shop.service.',
            err: '-- No entries --' },
        ] },
      { id: 'l_restart', from: 'term', to: 'unit', label: 'restart',
        ok: 'daemon-reload loads the edited unit, and restart starts it.', rules: [] },
      // systemd reads the environment file before it looks for the program, and
      // only a program that runs can time out, so the rules follow that order.
      { id: 'l_start', from: 'unit', to: 'app', label: 'starts',
        ok: 'systemd loads /etc/shop/shop.env, runs /opt/shop/bin/shopd as shop, and counts it as started once it runs.',
        rules: [
          { uses: ['unit.envfile'], test: not('unit.envfile', '/etc/shop.env'),
            why: 'This is the error in the journal. The release moved the settings to /etc/shop/shop.env, so systemd logs Failed to load environment files: No such file or directory and never runs the program: Failed with result \'resources\', and systemctl restart fails at once.',
            err: [...JOB('of unavailable resources or another system error'),
              J('08:33:58', 'systemd[1]', 'shop.service: Failed to load environment files: No such file or directory'),
              J('08:33:58', 'systemd[1]', 'shop.service: Failed with result \'resources\'.')] },
          { uses: ['unit.exec'], test: not('unit.exec', EXEC_OK),
            why: 'Release 2.0 renamed the program to shopd. systemd cannot find /opt/shop/bin/shop, the process ends with status=203/EXEC, and systemctl restart fails at once.',
            err: NO_EXEC('/opt/shop/bin/shop', 11999, '08:34:07') },
          { uses: ['unit.exec'], test: not('unit.exec', '/opt/shop/shopd --port 8080'),
            why: 'The program is in /opt/shop/bin, not /opt/shop. systemd cannot find it, the process ends with status=203/EXEC, and systemctl restart fails at once.',
            err: NO_EXEC('/opt/shop/shopd', 12145, '08:34:11') },
          { uses: ['unit.envfile', 'unit.type'], test: (get) => get('unit.envfile') !== '-/etc/shop.env' || get('unit.type') !== 'exec',
            why: `The - hides the mistake: systemd skips the missing /etc/shop.env and runs shopd without SHOP_DB. systemctl restart returns, because Type=exec counts shopd as started, then shopd exits 1, as its release notes say. ${RETRY} The settings are in /etc/shop/shop.env.`,
            err: [J('08:34:16', 'shopd[12291]', 'SHOP_DB is not set'), J('08:34:16', 'systemd[1]', 'shop.service: Main process exited, code=exited, status=1/FAILURE')] },
          { uses: ['unit.envfile', 'unit.type'], test: (get) => get('unit.envfile') !== '-/etc/shop.env' || get('unit.type') === 'exec',
            why: `The - hides the mistake: systemd skips the missing /etc/shop.env and runs shopd without SHOP_DB, and shopd exits 1 before it is counted as started, so systemctl restart fails. ${RETRY} The settings are in /etc/shop/shop.env.`,
            err: [...JOB('the control process exited with error code'), J('08:34:20', 'shopd[12437]', 'SHOP_DB is not set')] },
          { uses: ['unit.type'], test: is('unit.type', 'exec'),
            why: (get) => `${get('unit.type') === 'forking'
              ? 'Type=forking waits for the first process to exit and leave a daemon behind, and shopd stays in the foreground.'
              : 'Type=notify waits for shopd to send READY=1, which shopd never sends.'} shopd connects and listens, but ${timedOut}`,
            err: [...JOB('a timeout was exceeded'),
              J('08:36:08', 'systemd[1]', 'shop.service: start operation timed out. Terminating.'),
              J('08:36:08', 'systemd[1]', 'shop.service: Failed with result \'timeout\'.')] },
        ] },
    ],
    route: ['l_logs', 'l_restart', 'l_start'],
    solution: { 'term.jflag': '-u', 'unit.type': 'exec', 'unit.envfile': ENV_OK, 'unit.exec': SHOPD },
    command: 'sudo systemctl daemon-reload\nsudo systemctl restart shop.service\nsleep 2\nsudo journalctl {{term.jflag}} shop.service -n 5',
    stdout: [J('08:33:54', 'systemd[1]', 'Starting shop.service - Shop web app...'), J('08:33:54', 'systemd[1]', 'Started shop.service - Shop web app.'),
      J('08:33:54', 'shopd[11563]', 'shopd starting as uid 996'), J('08:33:54', 'shopd[11563]', 'connected to the database'),
      J('08:33:54', 'shopd[11563]', 'listening on port 8080')],
  },
  {
    key: 'harden',
    title: 'Lock a Service Down to the Paths It Needs',
    goal: 'shop still writes its orders and uploads, and a hijacked shop can change nothing else on disk and cannot become root.',
    story: 'shop serves the public internet, so assume a bug will one day let an attacker run code as the shop account. Today that code could rewrite the site in /srv/shop/www and run any setuid program, one that runs as its owner, often root, whoever starts it. A hardening drop-in gives shop a private view of the file system that is read-only outside two directories, and shuts off setuid, so a takeover stays inside those two directories.',
    facts: ['shop writes orders to /var/lib/shop and customer uploads to /srv/shop/uploads. It writes nowhere else, and it never runs a setuid program. When it starts, it checks that it can write /var/lib/shop, and exits with status 1 when it cannot.',
      '/srv/shop/www holds the static site. The deploy job writes it as the shop account, so file permissions alone let shop change it.',
      'ProtectSystem=strict mounts the whole file system read-only for this service, /var and /srv included, except /dev, /proc and /sys, the home directories /home, /root and /run/user, which it leaves to ProtectHome=, and the paths in ReadWritePaths=. full makes /usr, /boot, /efi and /etc read-only. yes makes only /usr, /boot and /efi read-only.',
      'ReadWritePaths= takes paths separated by spaces. Each one stays writable with everything below it, as far as file permissions allow.',
      'NoNewPrivileges=yes makes the kernel ignore setuid and setgid bits for the service and every process it starts. The kernel shows the setting as NoNewPrivs in /proc/<pid>/status: 1 on, 0 off.',
      'systemd builds these read-only views in a mount namespace, a private copy of the mount table that only the service sees. systemctl show -P MainPID prints the PID, the process ID, of the service\'s main process, or 0 when none runs. nsenter -t <pid> -m runs a command inside that process\'s mount namespace, so a test write sees what the service sees. On Fedora 45, nsenter words its error for PID 0 as invalid PID argument.',
      'ProtectHome=yes hides /home, /root and /run/user from the service. PrivateTmp=yes gives it its own /tmp.',
      'systemd-analyze security shop.service scores how exposed a unit is, from 0 (locked down) to 10. The unit scores 9.2 UNSAFE today.',
      VERSION],
    success: 'shop starts, writes its orders and takes uploads. The test write to /srv/shop/uploads goes through, the one to /srv/shop/www fails with Read-only file system, and NoNewPrivs is 1, so print-labels started by shop runs with shop\'s rights. systemd-analyze security drops from 9.2 UNSAFE to 8.3 EXPOSED: a start, and the tool lists the settings to add next.',
    learn: [DOCS.systemd, DOCS.hard],
    verb: 'Restart Hardened', output: 'Terminal', lang: 'Unit File', zone: ZONE,
    parts: [
      termPart('# After you save the drop-in:\n$ sudo systemctl daemon-reload\n$ sudo systemctl restart shop.service\n$ sleep 1\n# Write as the service sees the disk:\n$ pid=$(systemctl show -P MainPID shop.service)\n$ sudo nsenter -t "$pid" -m touch \\\n    /srv/shop/uploads/probe /srv/shop/www/probe\n$ grep NoNewPrivs /proc/"$pid"/status'),
      unitPart(UNIT_7, { fixed: true }),
      { id: 'harden', kind: 'Drop-in', name: '20-harden.conf', icon: 'shield', lang: 'Unit File', ...AT.harden, yaml: HARDEN,
        options: { ps: ['strict', 'full', 'yes'], rw: [RW_OK, '/var/lib/shop', '/srv/shop'], nnp: ['yes', 'no'] } },
      { id: 'state', kind: 'Directory', name: '/var/lib/shop', icon: 'disk', lang: 'ls', ...AT.state, fixed: true,
        yaml: '$ ls -ld /var/lib/shop\ndrwxr-x--- shop shop  /var/lib/shop\n# Orders.', options: {} },
      { id: 'uploads', kind: 'Directory', name: '/srv/shop/uploads', icon: 'disk', lang: 'ls', ...AT.uploads, fixed: true,
        yaml: '$ ls -ld /srv/shop/uploads\ndrwxr-xr-x shop shop  /srv/shop/uploads\n# Customer uploads.', options: {} },
      { id: 'www', kind: 'Directory', name: '/srv/shop/www', icon: 'namespace', lang: 'ls', ...AT.www, fixed: true,
        yaml: '$ ls -ld /srv/shop/www\ndrwxr-xr-x shop shop  /srv/shop/www\n# The static site. A hijacked shop\n# must not change it.', options: {} },
      { id: 'helper', kind: 'File', name: 'print-labels', lang: 'ls', ...AT.helper, fixed: true,
        yaml: '$ ls -l /usr/local/bin/print-labels\n-rwsr-xr-x root root  print-labels\n# setuid root: it runs as root, whoever\n# starts it. shop never needs it.', options: {} },
    ],
    links: [
      { id: 'l_restart', from: 'term', to: 'unit', label: 'restart', needs: ['harden'],
        ok: 'daemon-reload loads 20-harden.conf, and restart starts shop with it.', rules: [] },
      { id: 'l_state', from: 'unit', to: 'state', label: 'writes orders', needs: ['harden'],
        ok: '/var/lib/shop is in ReadWritePaths=, so shop writes its orders and starts.',
        rules: [
          { uses: ['harden.ps', 'harden.rw'], test: (get) => !strict(get) || get('harden.rw') !== '/srv/shop',
            why: `ProtectSystem=strict makes /var and /srv read-only for shop except the paths in ReadWritePaths=, and /srv/shop does not cover /var/lib/shop. shop cannot write its orders, the write fails with Read-only file system, and shop exits 1 as it starts, so no main process runs and MainPID is 0. ${RETRY}`,
            err: ['nsenter: no target PID specified', 'grep: /proc/0/status: No such file or directory'] },
        ] },
      { id: 'l_upload', from: 'unit', to: 'uploads', label: 'writes uploads', needs: ['harden'],
        ok: '/srv/shop/uploads is in ReadWritePaths=, so uploads work.',
        rules: [
          { uses: ['harden.ps', 'harden.rw'], test: (get) => !strict(get) || get('harden.rw') !== '/var/lib/shop',
            why: 'shop starts, but every upload fails with Read-only file system, like the test write. ls -ld shows shop owns /srv/shop/uploads, and that is the trap: the permissions allow the write, and systemd mounted the path read-only for this service because ReadWritePaths= leaves it out.',
            err: [RO('/srv/shop/uploads'), RO('/srv/shop/www')] },
        ] },
      { id: 'l_www', from: 'unit', to: 'www', label: 'must stay read-only', kind: 'deny', needs: ['harden'],
        ok: 'ProtectSystem=strict covers /srv/shop/www, and ReadWritePaths= names only the two directories shop writes. A write there fails with Read-only file system.',
        rules: [
          { uses: ['harden.ps', 'harden.nnp'], test: (get) => strict(get) || get('harden.nnp') !== 'yes', why: WWW_OPEN, err: 'NoNewPrivs:\t1' },
          { uses: ['harden.ps', 'harden.nnp'], test: (get) => strict(get) || get('harden.nnp') !== 'no', why: WWW_OPEN, err: 'NoNewPrivs:\t0' },
          { uses: ['harden.rw'], test: not('harden.rw', '/srv/shop'),
            why: 'ReadWritePaths=/srv/shop opens everything under it, /srv/shop/www included, so a hijacked shop can rewrite the site. Name only the directories shop writes.' },
        ] },
      { id: 'l_setuid', from: 'unit', to: 'helper', label: 'must not gain root', kind: 'deny', needs: ['harden'],
        ok: 'NoNewPrivileges=yes makes the kernel ignore the setuid bit, so print-labels started by shop runs with shop\'s rights.',
        rules: [
          { uses: ['harden.nnp'], test: is('harden.nnp', 'yes'),
            why: 'NoNewPrivs is 0, so the kernel honours the setuid bit: print-labels started by a hijacked shop runs with root\'s rights, and in the lab id run that way printed euid=0(root). NoNewPrivileges=yes stops that for shop and every process it starts.',
            err: 'NoNewPrivs:\t0' },
        ] },
    ],
    route: ['l_restart', 'l_state', 'l_upload'],
    solution: { 'harden.ps': 'strict', 'harden.rw': RW_OK, 'harden.nnp': 'yes' },
    command: S7_COMMAND,
    stdout: [RO('/srv/shop/www'), 'NoNewPrivs:\t1'],
  },
];

// The pack the Builder pages read. Every file in this folder exports one.
export const PACK = {
  key: 'systemd',
  order: 22,
  title: 'Service Builder',
  // The seven stages build one server: each keeps what the last one built.
  grows: true,
  blurb: 'Write systemd units that restart, start at boot, wait for a database, run on a timer, and stay locked down.',
  topics: ['linux_systemd'],
  scenarios: SCENARIOS,
};
