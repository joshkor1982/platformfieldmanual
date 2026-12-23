// The five Ansible Builder scenarios, easy to hard. Each one adds a layer to
// the one before: a play finds its servers through the inventory and logs in
// over SSH, tasks install and start nginx the same way every run, variables
// and a template give each server its own settings, a handler reloads nginx
// only when the config changed, and a role rolls out to staging as a preview.
//
// The game marks a blank as {{name}}, with no spaces. A Jinja2 expression in a
// template always has spaces inside its braces, such as {{ nginx_port }}, so
// the game never reads one as a blank. A blank can sit inside one: in
// {{ {{var}} }} the player picks the variable name.
//
// Every message was checked against ansible-core 2.22.1, 2.21.7 and 2.18.20 on
// Python 3.13, with Debian 13 managed hosts running systemd, reached over SSH
// with key-only login on a private Docker network. A message quotes Ansible
// word for word only where all three print that text: 2.18 starts an error
// with ERROR! and 2.21 and 2.22 with [ERROR]:, so no message quotes either.

const KEY = '~/.ssh/deploy_ed25519';
const WEB1 = '10.0.10.11';
const is = (ref, want) => (get) => get(ref) === want;

const INV_GIVEN = { user: 'deploy', key: KEY };
const CONNECT = (hosts) => `${hosts}

[web:vars]
ansible_user={{user}}
ansible_ssh_private_key_file={{key}}`;

const INV_ONE = CONNECT(`# inventory.ini
[web]
web1 ansible_host=${WEB1}`);

const INV_TWO = CONNECT(`# inventory.ini
[web]
web1 ansible_host=${WEB1}
web2 ansible_host=10.0.10.12`);

const INV_STAGES = CONNECT(`# inventory.ini
[staging]
stg1 ansible_host=10.0.20.11
stg2 ansible_host=10.0.20.12

[prod]
web1 ansible_host=${WEB1}
web2 ansible_host=10.0.10.12

[web:children]
staging
prod`);

const SERVER_NOTE = `# Debian 13 with Python 3. Its one login
# account is deploy. sshd takes key logins
# only and refuses root. deploy may run any
# command as root through sudo, no password.`;

// The play reads the inventory: its hosts line must name a group or a host.
const hostsLink = {
  id: 'l_hosts', from: 'play', to: 'inv', label: 'hosts', kind: 'ref',
  ok: 'The play names the group web, and the inventory lists its servers.',
  rules: [
    { uses: ['play.hosts'], test: is('play.hosts', 'web'),
      why: (get) => `[WARNING]: Could not match supplied host pattern, ignoring: ${get('play.hosts')}. The play prints skipping: no hosts matched, and the run exits 0 having touched nothing.${
        get('play.hosts') === 'inventory.ini' ? ' hosts names a group or a host inside the inventory, not the inventory file.' : ' The inventory names the group web.'}` },
  ],
};

// Ansible logs in with ssh as ansible_user, offering the private key.
const sshLink = (to, host, addr) => ({
  id: 'l_ssh', from: 'inv', to, label: 'ssh',
  ok: 'ssh logs in as deploy with the private key, and Ansible runs its Python modules on the server.',
  rules: [
    { uses: ['inv.user'], test: is('inv.user', 'deploy'),
      why: (get) => `fatal: [${host}]: UNREACHABLE! ssh reports ${get('inv.user')}@${addr}: Permission denied (publickey). ${
        get('inv.user') === 'root' ? 'sshd on the server refuses root logins.' : 'The server has no account named ubuntu.'} The key is authorized for deploy.` },
    { uses: ['inv.key'], test: is('inv.key', KEY),
      why: (get) => (get('inv.key').endsWith('.pub')
        ? `ssh reads the file as a private key and cannot use it: with the usual 0644 mode of a .pub file it warns UNPROTECTED PRIVATE KEY FILE! and ignores it, and at 0600 it still cannot parse it. Then fatal: [${host}]: UNREACHABLE! with deploy@${addr}: Permission denied (publickey). The .pub half sits in authorized_keys on the server; ssh proves who you are with the private half.`
        : `ssh prints no such identity: and the full path to id_ed25519, No such file or directory, and then deploy@${addr}: Permission denied (publickey). The host is UNREACHABLE. The control node holds only the deploy_ed25519 key pair.`) },
  ],
});

const PLAY_ONE = `# site.yml. On the control node, run:
#   ansible-playbook -i inventory.ini site.yml
- name: Check the web servers
  hosts: {{hosts}}
  tasks:
    - name: Reach each server
      ansible.builtin.ping:`;

const PLAY_TASKS = `# site.yml
- name: Install and start nginx
  hosts: {{hosts}}
  become: {{become}}
  tasks:
    - name: Install nginx
      {{pkgmod}}:
        name: nginx
        state: {{pkgstate}}

    - name: Start nginx now and at boot
      {{svcmod}}:
        name: nginx
        state: {{svcstate}}
        enabled: true

    - name: Record the nginx version
      ansible.builtin.command: nginx -v
      changed_when: {{cw}}`;

const notFound = (name) =>
  `Ansible stops: couldn't resolve module/action '${name}'. This often indicates a misspelling, missing collection, or incorrect module path. Ansible reads the whole playbook before it connects, so nothing runs.`;

const tasksLink = {
  id: 'l_tasks', from: 'play', to: 'srv', label: 'runs tasks',
  ok: 'Each task names a real module and the end state it wants, and become runs them as root.',
  // Ansible resolves every module name when it reads the playbook, then runs
  // the tasks in order. A module checks its arguments before it acts, so a bad
  // state fails even when become is missing. The rules follow that order.
  rules: [
    { uses: ['play.pkgmod'], test: (get) => get('play.pkgmod') !== 'ansible.builtin.install',
      why: () => notFound('ansible.builtin.install') },
    { uses: ['play.svcmod'], test: is('play.svcmod', 'ansible.builtin.service'),
      why: (get) => `${notFound(get('play.svcmod'))}${get('play.svcmod') === 'nginx' ? ' A task names a module, here ansible.builtin.service, and the module names the service.' : ''}` },
    { uses: ['play.pkgmod'], test: is('play.pkgmod', 'ansible.builtin.package'),
      why: 'Install nginx fails on the server: ansible.builtin.command runs a command line and takes no name or state. Current ansible-core reports one of the following is required: _raw_params, cmd, argv. ansible.builtin.package installs a package with the system package manager, apt on Debian.' },
    { uses: ['play.pkgstate'], test: is('play.pkgstate', 'present'),
      why: (get) => `Install nginx fails: value of state must be one of: absent, build-dep, fixed, latest, present, got: ${get('play.pkgstate')}. On Debian the package module hands the task to apt, and apt names the end state present.` },
    { uses: ['play.become'], test: is('play.become', 'true'),
      why: 'Without become, the tasks run as deploy, and only root may install packages. apt cannot open its lock file and Install nginx fails: open (13: Permission denied). become: true runs the tasks through sudo as root.' },
    { uses: ['play.svcstate'], test: (get) => get('play.svcstate') !== 'present',
      why: 'Start nginx fails: value of state must be one of: reloaded, restarted, started, stopped, got: present. present is a package state; a service is started or stopped.' },
    { uses: ['play.svcstate'], test: is('play.svcstate', 'started'),
      why: 'restarted restarts nginx on every run, so the task reports changed every time and closes open connections for nothing. started acts only when nginx is stopped, and reports ok when it already runs.' },
    { uses: ['play.cw'], test: is('play.cw', 'false'),
      why: 'ansible.builtin.command cannot tell whether a command changed anything, so it reports changed on every run, and changed_when: true says the same. nginx -v only reads, so changed_when: false is the truth, and a second run reports changed=0.' },
  ],
};

const TEMPLATE = `# templates/shop.conf.j2
server {
    listen {{ {{var}} }};
    server_name {{ server_name }};
    root /var/www/html;
}`;

const TEMPLATE_HEALTH = `# templates/shop.conf.j2, now with a health page
server {
    listen {{ {{var}} }};
    server_name {{ server_name }};
    root /var/www/html;
}
server {
    listen 8081;
    location = /healthz {
        return 200 "ok\\n";
    }
}`;

// What nginx_port each host ends up with in the variables scenario, or null
// when nothing sets it. Higher layers win: -e, then host_vars, then group_vars.
const portOf = (get, host) => {
  const extra = get('ctl.extra');
  if (extra.startsWith('-e ')) return extra.split('=')[1];
  if (get('hv.hvfile') === host) return '8080';
  if (get('gv.gvfile') === 'web') return '80';
  return null;
};

const REFUSED = 'Nothing listens on 8081 yet: Status code was -1 and not [200]: Request failed: <urlopen error [Errno 111] Connection refused>.';
const NOT_FOUND = 'The default site answers on port 80 and has no /healthz: Status code was 404 and not [200]: HTTP Error 404: Not Found.';

const notifyLink = {
  id: 'l_notify', from: 'tasks', to: 'handlers', label: 'notify', kind: 'ref',
  ok: 'The template task notifies the handler by its name or its listen topic, letter for letter.',
  rules: [
    { uses: ['tasks.notify'], test: (get) => ['Reload nginx', 'nginx config changed'].includes(get('tasks.notify')),
      why: (get) => `Ansible stops the run: The requested handler '${get('tasks.notify')}' was not found in either the main handlers list nor in the listening handlers list.${
        get('tasks.notify') === 'reload nginx' ? ' Handler names are case sensitive.' : ''} The template task has already written the new file when the run stops, so after you fix the name, the next run reports ok for that task and nothing notifies the handler.` },
  ],
};

export const SCENARIOS = [
  {
    key: 'inventory',
    title: 'Point a Play at Your Servers',
    goal: 'ansible-playbook reaches web1 over SSH and gets a reply from ansible.builtin.ping.',
    story: 'Ansible runs on one machine, the control node, and reaches every other server over SSH. The inventory lists the servers in groups and says how to log in. A play names the group it works on in its hosts line.',
    facts: [`web1 is at ${WEB1}. The inventory puts it in the group web.`,
      'web1 has one login account, deploy, and its authorized key is deploy_ed25519.pub. sshd takes key logins only and refuses root.',
      `The control node holds one key pair: ${KEY} (private) and ${KEY}.pub (public).`,
      'ansible.builtin.ping is not an ICMP ping: it logs in over SSH and runs a small Python module that answers pong.'],
    success: 'ok: [web1]. ping logged in as deploy and got pong. PLAY RECAP: web1 ok=2 changed=0 unreachable=0 failed=0.',
    learn: [{ label: 'Ansible', href: '/docs/ansible/' }, { label: 'SSH', href: '/docs/ssh/' }],
    verb: 'Run Playbook', output: 'Ansible Output', zone: 'Control Node',
    parts: [
      { id: 'play', kind: 'Playbook', name: 'site.yml', icon: 'file', lang: 'Playbook', x: 1, y: 1, fixed: true,
        yaml: PLAY_ONE, options: { hosts: ['web', 'webservers', 'inventory.ini'] } },
      { id: 'inv', kind: 'Inventory', name: 'inventory.ini', icon: 'file', lang: 'Inventory', x: 2, y: 1,
        yaml: INV_ONE, options: { user: ['deploy', 'root', 'ubuntu'], key: [KEY, `${KEY}.pub`, '~/.ssh/id_ed25519'] } },
      { id: 'srv', kind: 'Server', name: 'web1', lang: 'Host Notes', x: 4, y: 1, fixed: true, outside: true,
        yaml: SERVER_NOTE, options: {} },
    ],
    links: [hostsLink, sshLink('srv', 'web1', WEB1)],
    route: ['l_hosts', 'l_ssh'],
    solution: { 'play.hosts': 'web', 'inv.user': 'deploy', 'inv.key': KEY },
  },
  {
    key: 'idempotence',
    title: 'Install a Service the Same Way Every Run',
    goal: 'The play installs and starts nginx on web1, and a second run reports changed=0.',
    story: 'A task names a module and the end state you want, not the commands to get there. A module checks the server first and acts only when it must, so you can run the play again and again. Installing packages takes root, and become gets it through sudo.',
    facts: ['Modules have fully qualified names: namespace.collection.module. The modules that ship with Ansible live in ansible.builtin.',
      'web1 runs Debian 13. The user deploy may run any command as root through sudo, with no password.',
      'A package is present or absent. A service is started, stopped, reloaded or restarted. started acts only when the service is stopped; restarted acts on every run.',
      'The inventory and the SSH login are the ones you built.'],
    success: 'First run: Install nginx reports changed. Debian starts and enables nginx as the package installs, so the start task reports ok. Second run: PLAY RECAP web1 ok=4 changed=0 failed=0.',
    learn: [{ label: 'Ansible', href: '/docs/ansible/' }, { label: 'Linux and systemd', href: '/docs/linux_systemd/' }],
    verb: 'Run Playbook', output: 'Ansible Output', zone: 'Control Node',
    parts: [
      { id: 'play', kind: 'Playbook', name: 'site.yml', icon: 'file', lang: 'Playbook', x: 1, y: 1,
        yaml: PLAY_TASKS, given: { hosts: 'web' },
        options: { become: ['true', 'false'], pkgmod: ['ansible.builtin.package', 'ansible.builtin.install', 'ansible.builtin.command'],
          pkgstate: ['present', 'started', 'installed'], svcmod: ['ansible.builtin.service', 'ansible.builtin.daemon', 'nginx'],
          svcstate: ['started', 'restarted', 'present'], cw: ['false', 'true'] } },
      { id: 'inv', kind: 'Inventory', name: 'inventory.ini', icon: 'file', lang: 'Inventory', x: 2, y: 1, fixed: true,
        yaml: INV_ONE, given: INV_GIVEN, options: {} },
      { id: 'srv', kind: 'Server', name: 'web1', lang: 'Host Notes', x: 4, y: 1, fixed: true, outside: true,
        yaml: SERVER_NOTE, options: {} },
    ],
    links: [hostsLink, sshLink('srv', 'web1', WEB1), tasksLink],
    route: ['l_hosts', 'l_ssh', 'l_tasks'],
    solution: { 'play.become': 'true', 'play.pkgmod': 'ansible.builtin.package', 'play.pkgstate': 'present',
      'play.svcmod': 'ansible.builtin.service', 'play.svcstate': 'started', 'play.cw': 'false' },
  },
  {
    key: 'variables',
    title: 'Give Each Server Its Own Settings',
    goal: 'One template writes the shop config: web1 listens on port 80 and web2 on port 8080.',
    story: 'One playbook serves many servers, and variables carry what differs between them. Ansible loads variables from files named for a group or a host, and a Jinja2 template reads them by name. When two places set the same variable, the higher layer wins.',
    facts: ['web1 and web2 are in the group web. Every web server listens on 80, except web2, which must listen on 8080 for now.',
      'Ansible loads group_vars/<group>.yml for every host in that group, and host_vars/<host>.yml for that one host. The file name must match the inventory name exactly.',
      'Layers from low to high: group_vars, host_vars, the play\'s vars, and -e on the command line. The higher layer wins on every host it reaches.',
      'In a template, {{ name }} inserts the variable name. A dot reads a key inside a variable: {{ a.b }} reads b inside a.',
      '--diff prints the lines each changed file gains and loses.'],
    success: 'web1 listens on 80 and web2 on 8080, and --diff prints each line the template changed.',
    learn: [{ label: 'Ansible', href: '/docs/ansible/' }, { label: 'YAML', href: '/docs/yaml/' }],
    verb: 'Run Playbook', output: 'Ansible Output', zone: 'Control Node',
    parts: [
      { id: 'ctl', kind: 'Control Node', name: 'your laptop', icon: 'terminal', lang: 'Shell', x: 1, y: 1, fixed: true,
        yaml: 'ansible-playbook -i inventory.ini site.yml {{extra}}',
        options: { extra: ['--diff', '-e nginx_port=8080', '-e nginx_port=80'] } },
      { id: 'play', kind: 'Playbook', name: 'site.yml', icon: 'file', lang: 'Playbook', x: 2, y: 1, fixed: true,
        yaml: `# site.yml
- name: Configure the shop site
  hosts: {{hosts}}
  become: true
  vars:
    server_name: shop.example.com
  tasks:
    - name: Write the shop site config
      ansible.builtin.template:
        src: shop.conf.j2
        dest: /etc/nginx/conf.d/shop.conf
        mode: "0644"`,
        given: { hosts: 'web' }, options: {} },
      { id: 'tpl', kind: 'Template', name: 'shop.conf.j2', icon: 'file', lang: 'Template', x: 2, y: 2,
        yaml: TEMPLATE, options: { var: ['nginx_port', 'port', 'nginx.port'] } },
      { id: 'inv', kind: 'Inventory', name: 'inventory.ini', icon: 'file', lang: 'Inventory', x: 3, y: 1, fixed: true,
        yaml: INV_TWO, given: INV_GIVEN, options: {} },
      { id: 'gv', kind: 'Group Vars', name: 'for the group', icon: 'file', lang: 'YAML', x: 3, y: 2,
        yaml: '# group_vars/{{gvfile}}.yml\nnginx_port: 80', options: { gvfile: ['web', 'webservers', 'web1'] } },
      { id: 'hv', kind: 'Host Vars', name: 'for one host', icon: 'file', lang: 'YAML', x: 3, y: 3,
        yaml: '# host_vars/{{hvfile}}.yml\nnginx_port: 8080', options: { hvfile: ['web2', 'web', 'web1'] } },
      { id: 'srv', kind: 'Server', name: 'web1, web2', lang: 'Host Notes', x: 4, y: 1, fixed: true, outside: true,
        yaml: '# Two Debian 13 servers running nginx.\n# The template task writes\n# /etc/nginx/conf.d/shop.conf on each.', options: {} },
    ],
    links: [
      hostsLink, sshLink('srv', 'web1', WEB1),
      { id: 'l_gv', from: 'gv', to: 'inv', label: 'group_vars', kind: 'ref',
        ok: 'group_vars/web.yml is named for the group web, so every web server gets nginx_port: 80.',
        rules: [
          { uses: ['gv.gvfile'], test: is('gv.gvfile', 'web'),
            why: (get) => (get('gv.gvfile') === 'web1'
              ? 'web1 is a host, not a group. Ansible loads group_vars/ files only for groups, so it skips group_vars/web1.yml.'
              : 'No group in the inventory is named webservers, so Ansible never loads group_vars/webservers.yml.') },
        ] },
      { id: 'l_hv', from: 'hv', to: 'inv', label: 'host_vars', kind: 'ref',
        ok: 'host_vars/web2.yml is named for the host web2, so web2 alone gets nginx_port: 8080.',
        rules: [
          { uses: ['hv.hvfile'], test: is('hv.hvfile', 'web2'),
            why: (get) => (get('hv.hvfile') === 'web'
              ? 'web is a group, not a host. Ansible loads host_vars/ files only for hosts, so it skips host_vars/web.yml.'
              : 'Ansible loads host_vars/web1.yml for web1, so web1 gets 8080. The file for web2 must be named web2.') },
        ] },
      { id: 'l_render', from: 'tpl', to: 'srv', label: 'renders', needs: ['gv', 'hv', 'play', 'ctl'],
        ok: 'The template reads nginx_port and server_name on each host and writes the right port for each.',
        rules: [
          { uses: ['tpl.var'], test: is('tpl.var', 'nginx_port'),
            why: (get) => `The template fails on every host: '${get('tpl.var') === 'port' ? 'port' : 'nginx'}' is undefined. ${
              get('tpl.var') === 'port' ? 'The variable is named nginx_port.' : 'The dot reads a key named port inside a variable named nginx, and no variable is named nginx. The variable is nginx_port, with an underscore.'}` },
          { uses: ['gv.gvfile', 'hv.hvfile', 'ctl.extra'], test: (get) => portOf(get, 'web1') !== null && portOf(get, 'web2') !== null,
            why: (get) => {
              const bare = ['web1', 'web2'].filter((h) => portOf(get, h) === null);
              const who = bare.join(' and ');
              const hvToo = bare.includes('web2') && get('hv.hvfile') !== 'web2' ? ', and no file is named host_vars/web2.yml' : '';
              return `The template fails on ${who}: 'nginx_port' is undefined. Ansible skips group_vars/${get('gv.gvfile')}.yml${hvToo}, so nginx_port comes from nowhere for ${who}.`;
            } },
          { uses: ['gv.gvfile', 'hv.hvfile', 'ctl.extra'], test: (get) => portOf(get, 'web1') === '80' && portOf(get, 'web2') === '8080',
            why: (get) => {
              const extra = get('ctl.extra');
              if (extra.startsWith('-e ')) {
                const port = extra.split('=')[1];
                return `-e nginx_port=${port} beats host_vars and group_vars on every host, so web1 and web2 both listen on ${port}. The run succeeds with the wrong port on ${port === '80' ? 'web2' : 'web1'}.`;
              }
              if (get('hv.hvfile') === 'web') return 'Ansible skips host_vars/web.yml, because no host is named web. web2 keeps 80 from group_vars, and the run succeeds with the wrong port on web2.';
              return 'host_vars/web1.yml gives web1 port 8080, and web2 keeps 80 from group_vars. The run succeeds with the two ports swapped.';
            } },
        ] },
    ],
    route: ['l_hosts', 'l_ssh', 'l_render'],
    solution: { 'ctl.extra': '--diff', 'tpl.var': 'nginx_port', 'gv.gvfile': 'web', 'hv.hvfile': 'web2' },
  },
  {
    key: 'handlers',
    title: 'Reload Only When the Config Changes',
    goal: 'The new config goes live with a reload, and the health page on port 8081 answers 200 in the same run.',
    story: 'Writing a new config file does not change a running nginx: it keeps the old config until something tells it to reread. A handler is a task that runs only when another task reports changed and notifies it. Ansible saves notified handlers for the end of the play, unless you flush them sooner.',
    facts: ['The template now adds a health page on port 8081. The load balancer checks /healthz there.',
      'A task notifies a handler by the handler\'s name or by its listen topic, letter for letter.',
      'Ansible runs a notified handler once, at the end of the play. ansible.builtin.meta: flush_handlers runs pending handlers at that point instead.',
      'state: reloaded makes nginx reread its config and keeps open connections. state: restarted stops and starts nginx and drops them.',
      'The Debian nginx package also serves a default site on port 80.'],
    success: 'Each server reports changed for the config, then RUNNING HANDLER [Reload nginx], then ok for the health check. A second run changes nothing and reloads nothing.',
    learn: [{ label: 'Ansible', href: '/docs/ansible/' }, { label: 'NGINX', href: '/docs/nginx/' }],
    verb: 'Run Playbook', output: 'Ansible Output', zone: 'Control Node',
    parts: [
      { id: 'tasks', kind: 'Playbook', name: 'site.yml', icon: 'file', lang: 'Playbook', x: 1, y: 1,
        yaml: `# site.yml
- name: Add the health page
  hosts: web
  become: true
  vars:
    server_name: shop.example.com
  tasks:
    - name: Write the shop site config
      ansible.builtin.template:
        src: shop.conf.j2
        dest: /etc/nginx/conf.d/shop.conf
      notify: {{notify}}

    - name: Apply pending handlers now
      ansible.builtin.meta: {{meta}}

    - name: Check the health page
      ansible.builtin.uri:
        url: http://localhost:{{port}}/healthz`,
        options: { notify: ['Reload nginx', 'reload nginx', 'Restart nginx', 'nginx config changed'],
          meta: ['flush_handlers', 'refresh_inventory', 'end_host'], port: ['8081', '80'] } },
      { id: 'tpl', kind: 'Template', name: 'shop.conf.j2', icon: 'file', lang: 'Template', x: 1, y: 2, fixed: true,
        yaml: TEMPLATE_HEALTH, given: { var: 'nginx_port' }, options: {} },
      { id: 'handlers', kind: 'Handler', name: 'Reload nginx', icon: 'bell', lang: 'Playbook', x: 2, y: 1,
        yaml: `# The end of site.yml
  handlers:
    - name: Reload nginx
      listen: nginx config changed
      ansible.builtin.service:
        name: nginx
        state: {{hstate}}`,
        options: { hstate: ['reloaded', 'started', 'restarted'] } },
      { id: 'srv', kind: 'Server', name: 'web1, web2', lang: 'Host Notes', x: 4, y: 1, fixed: true, outside: true,
        yaml: '# nginx runs the old config: the shop\n# site, and no server on port 8081.', options: {} },
    ],
    links: [
      { id: 'l_src', from: 'tasks', to: 'tpl', label: 'src', kind: 'ref',
        ok: 'The template task finds shop.conf.j2 in templates/ next to the playbook and reports changed.', rules: [] },
      notifyLink,
      { id: 'l_check', from: 'tasks', to: 'srv', label: 'GET /healthz', needs: ['handlers'],
        ok: 'The handler reloads nginx before the check, and the health page answers 200 on port 8081.',
        // Tasks run in order: the meta task decides whether the reload happens
        // before the check, so it comes first; then the check's port; then what
        // the handler does.
        rules: [
          { uses: ['tasks.meta', 'tasks.port'], test: is('tasks.meta', 'flush_handlers'),
            why: (get) => (get('tasks.meta') === 'end_host'
              ? 'end_host ends the play for each host at this task. The check and the handler never run, the recap shows failed=0, and nginx keeps the old config with no health page.'
              : `refresh_inventory rereads the inventory and runs no handlers, so the check runs against the old config. ${get('tasks.port') === '8081' ? REFUSED : NOT_FOUND} The failed host leaves the play and its pending reload never runs. The new file is already on disk, so the next run reports ok for the template and nothing reloads nginx.`) },
          { uses: ['tasks.port'], test: is('tasks.port', '8081'),
            why: `The check asks the wrong port. ${NOT_FOUND} The template puts the health page on 8081.` },
          { uses: ['handlers.hstate'], test: (get) => get('handlers.hstate') !== 'started',
            why: `state: started does nothing when nginx is already running, so the handler reports ok and nginx keeps the old config. ${REFUSED}` },
          { uses: ['handlers.hstate'], test: is('handlers.hstate', 'reloaded'),
            why: 'state: restarted stops nginx and starts it again, so open connections close and new ones are refused until it is back, even though the check passes. state: reloaded rereads the config and keeps serving.' },
        ] },
    ],
    route: ['l_src', 'l_notify', 'l_check'],
    // The handler's name and its listen topic both reach it, so either answer works.
    solution: { 'tasks.notify': 'Reload nginx', 'tasks.meta': 'flush_handlers', 'tasks.port': '8081', 'handlers.hstate': 'reloaded' },
  },
  {
    key: 'rollout',
    title: 'Preview a Role on Staging Before Prod',
    goal: 'Preview the nginx role on staging, one server at a time, change nothing, and leave prod untouched.',
    story: 'The play has grown into a role: a folder that packs the tasks, handler, template and default port so any playbook can reuse it. Before it reaches production, you preview it on staging. Ansible shows each change it would make, makes none, and never logs in to prod.',
    facts: ['The inventory puts stg1 and stg2 in staging, web1 and web2 in prod, and both groups inside web.',
      'group_vars/staging.yml sets nginx_port: 8080. prod has no group_vars and uses the role\'s default, 80.',
      'Inside roles/<name>/, Ansible reads tasks/main.yml, handlers/main.yml, defaults/main.yml and vars/main.yml, and finds templates in templates/. defaults are the lowest layer of all; vars/main.yml sits above group_vars.',
      '--limit keeps only the play\'s hosts that also match the limit. --check reports what would change and changes nothing. --diff prints the lines a file would gain and lose.',
      'serial: 1 runs the whole play on one server before the next. When every host in a batch fails, Ansible stops before the next batch.'],
    success: 'Two batches, stg1 then stg2. Each diff shows +    listen 8080;. The recap counts changed=2 for what would change, no file on staging changed, and web1 and web2 were never contacted.',
    learn: [{ label: 'Ansible', href: '/docs/ansible/' }, { label: 'Delivery Discipline', href: '/docs/delivery_discipline/' }],
    verb: 'Run Preview', output: 'Ansible Output', zone: 'Control Node',
    parts: [
      { id: 'ctl', kind: 'Control Node', name: 'your laptop', icon: 'terminal', lang: 'Shell', x: 1, y: 1, fixed: true,
        yaml: 'ansible-playbook -i inventory.ini site.yml \\\n  --limit {{limit}} {{mode}}',
        options: { limit: ['staging', 'web', 'prod', 'stg'], mode: ['--check --diff', '--check', '--diff'] } },
      { id: 'play', kind: 'Playbook', name: 'site.yml', icon: 'file', lang: 'Playbook', x: 2, y: 1,
        yaml: `# site.yml
- name: Roll out the shop site
  hosts: {{hosts}}
  become: true
  serial: {{serial}}
  roles:
    - {{role}}`,
        given: { hosts: 'web' }, options: { serial: ['1', '2', '100%'], role: ['nginx', 'shop', 'nginx.yml'] } },
      { id: 'role', kind: 'Role', name: 'roles/nginx', lang: 'Role Layout', x: 2, y: 2,
        yaml: `# roles/nginx/, the files Ansible reads
tasks/main.yml:
  install nginx, write shop.conf, start nginx;
  the template task notifies Reload nginx
templates/shop.conf.j2:
  listen {{ nginx_port }};
{{hfile}}:
  - name: Reload nginx
{{dfile}}:
  nginx_port: 80`,
        options: { hfile: ['handlers/main.yml', 'tasks/handlers.yml', 'handlers.yml'], dfile: ['defaults/main.yml', 'vars/main.yml'] } },
      { id: 'inv', kind: 'Inventory', name: 'inventory.ini', icon: 'file', lang: 'Inventory', x: 3, y: 1, fixed: true,
        yaml: INV_STAGES, given: INV_GIVEN, options: {} },
      { id: 'gv', kind: 'Group Vars', name: 'staging', icon: 'file', lang: 'YAML', x: 3, y: 2, fixed: true,
        yaml: '# group_vars/staging.yml\nnginx_port: 8080', options: {} },
      { id: 'stg', kind: 'Server', name: 'stg1, stg2', lang: 'Host Notes', x: 4, y: 1, fixed: true, outside: true,
        yaml: '# Staging: nginx runs an older shop config.', options: {} },
      { id: 'prod', kind: 'Server', name: 'web1, web2', lang: 'Host Notes', x: 4, y: 3, fixed: true, outside: true,
        yaml: '# Production: real visitors. Not today.', options: {} },
    ],
    links: [
      { id: 'l_limit', from: 'ctl', to: 'play', label: 'runs',
        ok: 'The limit matches the group staging, and --check --diff previews without changing anything.',
        rules: [
          { uses: ['ctl.limit'], test: (get) => get('ctl.limit') !== 'stg',
            why: '[WARNING]: Could not match supplied host pattern, ignoring: stg. Then Ansible stops: Specified inventory, host pattern and/or --limit leaves us with no hosts to target. The group is named staging.' },
          { uses: ['ctl.mode'], test: is('ctl.mode', '--check --diff'),
            why: (get) => (get('ctl.mode') === '--diff'
              ? '--diff alone is a real run: Ansible writes the new config to every server it reaches and shows the diff after the fact. Add --check to preview.'
              : '--check changes nothing and reports which tasks would change, but it prints no diff, so you cannot see what the new config says. Add --diff.') },
        ] },
      hostsLink,
      { id: 'l_role', from: 'play', to: 'role', label: 'roles',
        ok: 'The play loads the role nginx from roles/ and runs it on one server at a time.',
        rules: [
          { uses: ['play.role'], test: is('play.role', 'nginx'),
            why: (get) => `Ansible stops before it connects: role '${get('play.role')}' was not found in, then the paths it searched, starting with the roles/ folder next to the playbook. A role is named for its folder, roles/nginx.` },
          { uses: ['play.serial'], test: is('play.serial', '1'),
            why: (get) => `serial: ${get('play.serial')} puts both staging servers in one batch, so a bad change reaches both at once. serial: 1 finishes stg1 before it starts stg2, and stops if stg1 fails.` },
        ] },
      sshLink('stg', 'stg1', '10.0.20.11'),
      { id: 'l_apply', from: 'role', to: 'stg', label: 'applies', needs: ['gv'],
        ok: 'The role\'s handler loads, and staging takes nginx_port 8080 from group_vars over the role\'s default.',
        rules: [
          { uses: ['ctl.limit'], test: (get) => get('ctl.limit') !== 'prod',
            why: '--limit prod keeps only web1 and web2: the run leaves staging out and previews prod instead.' },
          { uses: ['role.hfile'], test: is('role.hfile', 'handlers/main.yml'),
            why: (get) => `Ansible never reads ${get('role.hfile')} in a role, so the role has no handlers. Even in check mode, the template task notifies and the run stops: The requested handler 'Reload nginx' was not found in either the main handlers list nor in the listening handlers list.` },
          { uses: ['role.dfile'], test: is('role.dfile', 'defaults/main.yml'),
            why: 'A role\'s vars/main.yml outranks group_vars, so staging gets nginx_port 80 from the role, not 8080, and renders listen 80;. A value in vars/main.yml cannot be changed by group_vars or host_vars; defaults/main.yml is the place for a value each site may change.' },
        ] },
      { id: 'l_deny', from: 'ctl', to: 'prod', label: 'must not run', kind: 'deny',
        ok: 'The limit leaves web1 and web2 out of the run. Ansible never logs in to prod.',
        rules: [
          { uses: ['ctl.limit'], test: (get) => !['web', 'prod'].includes(get('ctl.limit')),
            why: (get) => (get('ctl.limit') === 'web'
              ? '--limit web keeps every host in web, and prod sits inside web, so the command targets web1 and web2 too. Run the same line without --check and it changes production.'
              : '--limit prod targets web1 and web2, the production servers. Run the same line without --check and it changes production before staging has seen the change.') },
        ] },
    ],
    route: ['l_limit', 'l_hosts', 'l_role', 'l_ssh', 'l_apply'],
    solution: { 'ctl.limit': 'staging', 'ctl.mode': '--check --diff', 'play.serial': '1', 'play.role': 'nginx',
      'role.hfile': 'handlers/main.yml', 'role.dfile': 'defaults/main.yml' },
  },
];

// The pack the Builder pages read. Every file in this folder exports one.
export const PACK = {
  key: 'ansible',
  order: 18,
  title: 'Ansible Builder',
  blurb: 'Connect an inventory, a playbook, variables, a handler and a role into a safe Ansible rollout.',
  topics: ['ansible'],
  scenarios: SCENARIOS,
};
