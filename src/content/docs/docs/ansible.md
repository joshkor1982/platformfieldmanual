---
title: "Ansible Field Manual"
description: "Configure the machines you run with Ansible: inventory, ad hoc commands, playbook runs, variables, vault, collections offline, upgrades, and the debugging flags that matter."
sidebar:
  label: "Ansible"
  order: 47
---

Download the [Ansible PDF](/field-manuals/ansible.pdf) for offline use, the [EPUB](/field-manuals/epub/ansible.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#ansible-field-manual).

## About This Manual

This manual covers the Ansible you use at a shell: installing it, project configuration, inventory, ad hoc commands, writing and running playbooks, bringing a freshly installed machine under management, variables, vault, collections on a disconnected network, managing a Helm release from a playbook, linting, upgrades, debugging, and the failures you meet most. It leaves out writing your own modules and Ansible Automation Platform (the commercial web console that runs Ansible for a team). You need SSH access to the machines you manage (see [the SSH manual](/docs/ssh/)) and your playbooks in version control (see [the Git manual](/docs/git/)). If you are new to Ansible, read [Purpose and Scope](#purpose-and-scope), then [Install](#install) and [Inventory](#inventory). If a run failed, go to [Failure Modes and Fixes](#failure-modes-and-fixes), where each entry is named by the error you see. For a command you used before, go to [Quick Reference](#quick-reference).

It was written against **ansible-core 2.22** (2.22.1, released 2026-11-30), the **Ansible 15** community package (15.1.0, released 2026-12-01), **ansible-lint 26.11.1** (2026-11-25) and **Molecule 26.12.0** (2026-12-02), and checked against their official documentation on 2026-12-09. The Manage a Helm Release From Ansible section pins the **kubernetes.core 7.0.0** collection, checked against the Galaxy collection index on 2026-12-12. Nearly every command here works unchanged on older ansible-core releases; [Upgrading ansible-core](#upgrading-ansible-core) lists the changes that break older playbooks. Placeholders sit in angle brackets: `<pattern>` is a host pattern such as `all`, a group name, or `web*`, and `<host>` is one inventory host. Examples pass an inventory file named `inventory.ini` with `-i`; drop the flag where `ansible.cfg` already names your inventory.

## Purpose and Scope

Ansible is an agentless automation tool: it needs no program of its own running on the machines it manages. From one machine, the **control node**, it connects to each **managed node** over SSH, copies a small program (a **module**) to it, runs the module, collects the JSON result and removes the program. Nothing is installed or left running on the managed nodes beyond Python and an SSH server. The figure shows the connections one playbook run makes.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/ansible-light.svg" alt="Ansible in two lanes: the control node and the managed nodes. On the control node you run ansible-playbook, which reads two files: the inventory, inventory.ini, the list of managed nodes in groups, and the playbook, site.yml, the list of tasks. For each task the control node opens an SSH connection on port 22 to every managed node in the play, here web1, web2 and db1, copies a small module program across, runs it, collects the JSON result and deletes the module. The managed nodes run no Ansible agent; they need only an SSH server and Python, and Ansible is installed only on the control node. Every connection starts at the control node." width="760" height="366" loading="lazy" />
  <img class="fig-d" src="/diagrams/ansible-dark.svg" alt="" aria-hidden="true" width="760" height="366" loading="lazy" />
  <figcaption>Every arrow starts at the control node: it reads the inventory and playbook locally, then reaches out over SSH to each managed node. The managed nodes never call back and run nothing of Ansible's between runs.</figcaption>
</figure>

A small example. This playbook makes sure the chrony time service is installed and running on every host in the `web` group:

```yaml
# site.yml
- name: Keep time in sync
  hosts: web
  become: true
  tasks:
    - name: Install chrony
      ansible.builtin.package:
        name: chrony
        state: present

    - name: Start chrony now and at boot
      ansible.builtin.service:
        name: chronyd
        state: started
        enabled: true
```

The first run reports `changed` for each task on each host. The second run reports `ok`, because nothing needed changing. This property is called **idempotence**: you describe the end state, and you can run the playbook again at any time to correct drift (changes someone made by hand since the last run). The service is named `chronyd` on Red Hat family systems and `chrony` on Debian and Ubuntu.

The terms the rest of this manual uses:

- **Inventory**: the list of managed nodes, sorted into groups, with variables attached.
- **Module**: one unit of work, such as `ansible.builtin.copy` or `ansible.builtin.service`. Names are fully qualified: collection, then module.
- **Task**: one call to a module with its arguments. A **play** runs a list of tasks against a set of hosts, and a **playbook** is a file of plays.
- **Handler**: a task that runs only when another task changed something, for example a service restart after its configuration file changed.
- **Role**: a reusable bundle of tasks, templates, files and default variables with a fixed directory layout.
- **Collection**: the unit Ansible ships content in: modules, roles and plugins under a namespace, such as `community.general`. You install collections from Ansible Galaxy (galaxy.ansible.com), the public collection server.
- **Facts**: variables Ansible discovers about each host at the start of a play (addresses, OS, disks).
- **Become**: privilege escalation, which means running a task as another user, usually root. Ansible uses `sudo` for this by default.

**ansible-core** is the engine plus the `ansible.builtin` collection. The **ansible** community package is ansible-core plus a curated set of collections; Ansible 15 requires ansible-core 2.22.

### Terraform and Ansible Division of Labor

Ansible and Terraform split the work. **Terraform provisions**: it creates the machine, its disk, its network and its DNS name through the platform's API. **Ansible configures**: it logs into those machines and manages packages, files, users and services. The [Terraform manual](/docs/terraform/) covers the first half. Ansible has cloud modules that can create infrastructure too, but Terraform's state and plan make it the better tool for that job. Use Ansible for what runs inside the machine.

Terraform passes the machines to Ansible through the inventory. Either write Terraform's outputs into a static inventory file, or let an inventory plugin ask the cloud API for the current hosts. For Amazon Web Services (AWS), this file builds the inventory from every running instance tagged `Role=web`. The plugin reads the file only when its name ends in `aws_ec2.yml`, and it needs the `amazon.aws` collection and the `boto3` Python library on the control node:

```yaml
# inventory.aws_ec2.yml
plugin: amazon.aws.aws_ec2
regions:
  - us-east-1
filters:
  tag:Role: web
  instance-state-name: running
```

Pass the file with `-i` like any other inventory. Show the groups and hosts it finds:

```console
$ ansible-inventory -i inventory.aws_ec2.yml --graph
```

## Install

Ansible runs from a control node with Python; ansible-core 2.22 needs Python 3.13 to 3.15 there, and the managed nodes need Python 3.9 to 3.15 and an SSH server. Install with `pipx`, which gives Ansible its own Python environment so it never conflicts with system packages.

Install the community package, with its command-line tools:

```console
$ pipx install --include-deps ansible
```

Or install only the engine, and add the collections you need from Galaxy:

```console
$ pipx install ansible-core
```

Confirm the versions, the Python interpreter Ansible uses, and the configuration file it found:

```console
$ ansible --version
```

Upgrade later, including any packages you added to the same environment with `pipx inject`:

```console
$ pipx upgrade --include-injected ansible
```

Install `ansible-lint` the same way when you need it (`pipx install ansible-lint`). Read [Upgrading ansible-core](#upgrading-ansible-core) before moving to a new ansible-core minor release.

## Configure a Project With `ansible.cfg`

Settings such as which inventory to use, how many hosts to handle at once and how to connect live in a file named `ansible.cfg`. Ansible reads exactly one configuration file, the first it finds in this order:

1. The file named in the `ANSIBLE_CONFIG` environment variable.
2. `ansible.cfg` in the current directory.
3. `.ansible.cfg` in your home directory.
4. `/etc/ansible/ansible.cfg`.

Settings in the other files are not merged in. Keep one `ansible.cfg` at the top of each project repository and run Ansible from that directory, so everyone who clones the repository gets the same behavior. A small project file:

```ini
# ansible.cfg
[defaults]
inventory = inventory.ini
roles_path = ./roles
collections_path = ./collections
forks = 20
```

With this file in place, `ansible-playbook site.yml` uses `inventory.ini` without `-i`. Ansible ignores an `ansible.cfg` in the current directory when that directory is world writable; see [Settings in ansible.cfg Are Ignored](#settings-in-ansiblecfg-are-ignored).

Write a file that lists every setting, commented out, with its default, to read through and copy from:

```console
$ ansible-config init --disabled > ansible.cfg.full
```

The `config file =` line of `ansible --version` names the file in effect; `config file = None` means Ansible found none. Most settings also have an environment variable whose name starts with `ANSIBLE_`. It overrides the file setting for one run, as in the `ANSIBLE_CALLBACK_RESULT_FORMAT=yaml` example in [Debug a Failed Run](#debug-a-failed-run).

## Inventory

The inventory tells Ansible which hosts exist and how to reach them. A minimal INI inventory, using documentation addresses:

```ini
# inventory.ini
[web]
web1 ansible_host=192.0.2.11
web2 ansible_host=192.0.2.12

[db]
db1 ansible_host=192.0.2.21

[staging]
web2

[all:vars]
ansible_user=deploy
```

Each line under a `[group]` header is one host. `ansible_host` gives the address to connect to, and the `[all:vars]` section sets a variable for every host: here, Ansible logs in to each host as the user `deploy`. A host can sit in several groups: `web2` is in both `web` and `staging`. Variables that apply to a group or a host can also live in files beside the inventory, which keeps the inventory short. Ansible loads `group_vars/<group>.yml` for every host in that group and `host_vars/<host>.yml` for that one host. Either name can also be a directory, and then Ansible loads every file inside it:

```yaml
# group_vars/web.yml
app_port: 8080
```

Print the whole inventory as JSON, with groups, hosts and variables merged:

```console
$ ansible-inventory -i inventory.ini --list
```

Print the group tree:

```console
$ ansible-inventory -i inventory.ini --graph
```

Print the group tree with each host's variables attached:

```console
$ ansible-inventory -i inventory.ini --graph --vars
```

Print every variable one host ends up with:

```console
$ ansible-inventory -i inventory.ini --host <host>
```

Print only one group's branch of the tree, which keeps a large inventory readable:

```console
$ ansible-inventory -i inventory.ini --graph web
```

Print the merged inventory as YAML instead of JSON, which is easier to read when you check what a host inherits:

```console
$ ansible-inventory -i inventory.ini --list --yaml
```

Print which hosts a pattern matches, without running anything:

```console
$ ansible <pattern> -i inventory.ini --list-hosts
```

Patterns combine groups:

| Pattern | Matches |
| --- | --- |
| `all` | Every host in the inventory |
| `web` | The group `web` |
| `web:db` | Union: hosts in `web` or `db` |
| `web:&staging` | Intersection: hosts in both |
| `web:!staging` | Exclusion: in `web` but not `staging` |
| `web[0]` | The first host of the group |
| `web*` | Glob on host and group names |
| `~web\d+` | Regular expression |

Quote any pattern containing `!`, `&` or `~` so your shell does not interpret it.

Restrict any run to part of the pattern:

```console
$ ansible-playbook -i inventory.ini site.yml --limit 'web:&staging'
```

Rerun only the hosts that failed last time, from a retry file:

```console
$ ansible-playbook -i inventory.ini site.yml --limit @site.retry
```

Retry files are off by default since ansible-core 2.8; set `retry_files_enabled = True` in the `[defaults]` section of `ansible.cfg` to get them.

## Ad Hoc Commands

An ad hoc command runs one module against a set of hosts from the command line, without a playbook. Use it to check connectivity, inspect hosts, or make one quick change. `-m` names the module to run, and `-a` passes the module's arguments.

Test connectivity and the remote Python in one step:

```console
$ ansible all -i inventory.ini -m ansible.builtin.ping
```

Each host that answers prints `SUCCESS` and `"ping": "pong"`. A host that fails prints `UNREACHABLE` or `FAILED`; see [Failure Modes and Fixes](#failure-modes-and-fixes).

Run a command without a shell, so Ansible does not interpret pipes or redirects. Ansible can still expand environment variables and `~` in the arguments; set `expand_argument_vars: false` on a playbook task when the arguments must stay literal:

```console
$ ansible <pattern> -i inventory.ini -m ansible.builtin.command -a 'uptime'
```

Run a command through a shell when you need pipes or redirects:

```console
$ ansible <pattern> -i inventory.ini -m ansible.builtin.shell -a 'ss -tln | grep 443'
```

Prefer `command` over `shell`. A variable value cannot inject extra shell commands through `command`, and `shell` output depends on the remote user's shell environment.

`-b` turns on become (sudo by default); add `-K` when sudo needs a password, and `-u <user>` to pick the remote user. Copy a file to the targets as root:

```console
$ ansible <pattern> -i inventory.ini -m ansible.builtin.copy -a 'src=./app.conf dest=/etc/app.conf mode=0644' -b
```

Create a directory:

```console
$ ansible <pattern> -i inventory.ini -m ansible.builtin.file -a 'path=/var/lib/app state=directory owner=app mode=0755' -b
```

Install a package with the distribution's package manager:

```console
$ ansible <pattern> -i inventory.ini -m ansible.builtin.package -a 'name=htop state=present' -b
```

Restart a service:

```console
$ ansible <pattern> -i inventory.ini -m ansible.builtin.service -a 'name=nginx state=restarted' -b
```

Gather every fact from a host:

```console
$ ansible <host> -i inventory.ini -m ansible.builtin.setup
```

Gather only the facts whose names match a filter:

```console
$ ansible <host> -i inventory.ini -m ansible.builtin.setup -a 'filter=ansible_default_ipv4'
```

Gather one subset instead of everything, which is much faster:

```console
$ ansible <host> -i inventory.ini -m ansible.builtin.setup -a 'gather_subset=!all,network'
```

The `filter` argument also takes a shell-style wildcard. Print every fact whose name starts with `ansible_distribution`, which answers "which OS release is this host on" in one line per fact:

```console
$ ansible <pattern> -i inventory.ini -m ansible.builtin.setup -a 'filter=ansible_distribution*'
```

Collect a file from every host to the control node, for example to compare configuration or gather logs after an incident. Ansible saves each copy under `<dest>/<host>/<full source path>`, so copies from different hosts never overwrite each other:

```console
$ ansible <pattern> -i inventory.ini -m ansible.builtin.fetch -a 'src=/etc/os-release dest=./collected/'
```

Run a command as a service account instead of root, for example to check what that account can read. `--become-user` names the account, and `-b` turns on become:

```console
$ ansible <host> -i inventory.ini -m ansible.builtin.command -a 'whoami' -b --become-user <user>
```

A long task, such as a full package upgrade, can outlast the SSH connection. `-B` runs the task in the background on each host for up to that many seconds, and `-P` checks on it at that interval, so the connection does not have to stay open. Upgrade every package on Debian and Ubuntu hosts this way:

```console
$ ansible <pattern> -i inventory.ini -m ansible.builtin.apt -a 'upgrade=dist update_cache=true' -b -B 1800 -P 30
```

Wait until every host in a pattern accepts connections and can run a module, for example after you power on new machines or reimage them. The command fails for any host that is not ready within 600 seconds:

```console
$ ansible <pattern> -i inventory.ini -m ansible.builtin.wait_for_connection -a 'timeout=600'
```

:::caution
The `reboot` module restarts every host the pattern matches. Check the pattern with `--list-hosts` first.
:::

Reboot hosts one at a time and wait for each to come back before moving to the next. The `reboot` module waits until the host answers again, and `--forks 1` keeps Ansible from rebooting the next host before the current one returns:

```console
$ ansible <pattern> -i inventory.ini -m ansible.builtin.reboot -b --forks 1
```

### Choose the User, Key and Path for One Run

The inventory and `ansible.cfg` normally decide how Ansible logs in. When you need something different for one run, such as a new key, a host outside the inventory, or a bastion host in the way, set it on the command line.

Log in as a different remote user with a specific private key:

```console
$ ansible <pattern> -i inventory.ini -u <user> --private-key ~/.ssh/<keyfile> -m ansible.builtin.ping
```

Reach hosts that sit behind a jump host. `--ssh-common-args` passes options to every `ssh`, `scp` and `sftp` call Ansible makes; set `ansible_ssh_common_args` in `group_vars` to make it permanent for a group:

```console
$ ansible <pattern> -i inventory.ini --ssh-common-args='-o ProxyJump=<user>@<jump-host>' -m ansible.builtin.ping
```

Run against a host that is in no inventory file. The trailing comma makes Ansible read the argument as a list of hosts instead of a file name:

```console
$ ansible all -i '192.0.2.50,' -u <user> -m ansible.builtin.ping
```

## Write Playbooks With Templates, Handlers, Conditionals and Roles

Ad hoc commands make one change. A playbook records every change a host needs, so you can run it again tomorrow and get the same result. This section covers the four pieces most playbooks use beyond plain tasks: templates, handlers, conditionals and roles.

A **template** is a configuration file with placeholders that Ansible fills in for each host. Ansible uses the Jinja2 template language: `{{ name }}` inserts the value of a variable. Save this template as `templates/app.conf.j2` next to the playbook:

```text
listen_port = {{ app_port }}
server_name = {{ inventory_hostname }}
log_level = {{ app_log_level | default('info') }}
```

On host `web1`, with `app_port: 8080` from `group_vars/web.yml`, the result is `listen_port = 8080`, `server_name = web1` and `log_level = info`. `inventory_hostname` is a built-in variable that holds the host's name in the inventory.

This play writes the template to each host and restarts the service only when the file changed. `notify` names the handler to run, and the `handlers` list defines it:

```yaml
# app.yml
- name: Configure the app
  hosts: web
  become: true
  tasks:
    - name: Write the app configuration
      ansible.builtin.template:
        src: app.conf.j2
        dest: /etc/app.conf
        owner: root
        mode: "0644"
      notify: Restart app

  handlers:
    - name: Restart app
      ansible.builtin.service:
        name: app
        state: restarted
```

Three rules explain how handlers behave:

- A handler runs only when a task that notifies it reports `changed`. If the file is already correct, the task reports `ok` and the service is not restarted.
- Repeated notifications of the same handler collapse into one run at the next handler flush. Ansible flushes handlers automatically after `pre_tasks`, after the roles and tasks, and after `post_tasks`, so a notification that arrives after a flush can run the handler again.
- If a later task fails on a host, the play stops for that host before its handlers run. Add `--force-handlers` to the run, or `force_handlers: true` to the play, to run them anyway. [A Handler Did Not Run After a Change](#a-handler-did-not-run-after-a-change) covers the recovery.

To add an explicit flush point in the middle of a play, for example before a task that needs the restarted service, add this task at that point:

```yaml
- ansible.builtin.meta: flush_handlers
```

A **conditional** decides whether a task runs on a host. `register` saves a task's result in a variable, and `when` tests it. These two tasks reboot only the hosts where a package update left a reboot flag file. On Ubuntu, an update that needs a reboot creates `/var/run/reboot-required`:

```yaml
    - name: Check whether the host needs a reboot
      ansible.builtin.stat:
        path: /var/run/reboot-required
      register: reboot_flag

    - name: Reboot when a package update asked for it
      ansible.builtin.reboot:
      when: reboot_flag.stat.exists
```

A `when` expression must produce a true boolean on ansible-core 2.19 and later; see [Conditional Must Have a Boolean Result](#conditional-must-have-a-boolean-result).

A **role** packages tasks, handlers, templates and default variables so several playbooks can share them. Create the standard role directory layout under `roles/`:

```console
$ ansible-galaxy role init --init-path roles app
```

This creates `roles/app/` with the directories `tasks`, `handlers`, `templates`, `files`, `defaults`, `vars`, `meta` and `tests`. Move the tasks into `roles/app/tasks/main.yml`, the handler into `roles/app/handlers/main.yml`, the template into `roles/app/templates/`, and default values such as `app_port: 8080` into `roles/app/defaults/main.yml`. The playbook then shrinks to a list of roles:

```yaml
# site.yml
- name: Configure web servers
  hosts: web
  become: true
  roles:
    - app
```

Ansible finds roles in a `roles/` directory next to the playbook and in every directory listed in `roles_path`. Before you write a hardening role of your own, see the ready-made roles in [the Node Hardening manual](/docs/node_hardening/#ansible-lockdown-roles).

## Run, Preview and Limit a Playbook

With a playbook written, these flags let you check it, preview a run, run part of it, and see what it is doing.

Parse the playbook without contacting any host:

```console
$ ansible-playbook -i inventory.ini site.yml --syntax-check
```

Do a dry run and show what would change, line by line:

```console
$ ansible-playbook -i inventory.ini site.yml --check --diff
```

A dry run (**check mode**) is only as honest as the modules involved. `command` and `shell` have partial check-mode support through their `creates` and `removes` arguments; without those guards, check mode skips the command, and tasks that depend on its output may then fail or mislead. Setting `check_mode: false` on a task makes it run for real even during a check run, so use it only for actions that are safe to perform. A clean check run does not prove a clean real run.

List the tasks a run would execute:

```console
$ ansible-playbook -i inventory.ini site.yml --list-tasks
```

List the tags available in the playbook. A tag is a label you add to a task with `tags:` so you can run or skip groups of tasks:

```console
$ ansible-playbook -i inventory.ini site.yml --list-tags
```

Run only the tasks carrying a tag:

```console
$ ansible-playbook -i inventory.ini site.yml --tags 'deploy,config'
```

Run everything except some tags:

```console
$ ansible-playbook -i inventory.ini site.yml --skip-tags 'slow'
```

Resume a long playbook at a named task:

```console
$ ansible-playbook -i inventory.ini site.yml --start-at-task 'Restart application'
```

Confirm each task interactively before it runs:

```console
$ ansible-playbook -i inventory.ini site.yml --step
```

Raise verbosity; each `v` adds detail:

```console
$ ansible-playbook -i inventory.ini site.yml -vvv
```

| Level | Adds |
| --- | --- |
| `-v` | Full task results |
| `-vv` | Task file paths and more task detail |
| `-vvv` | Connection details, including the commands run on each host |
| `-vvvv` | Connection plugin debugging, including the full `ssh` command line |

Raise the number of hosts handled in parallel from the default of 5:

```console
$ ansible-playbook -i inventory.ini site.yml --forks 25
```

Preview which hosts a run would touch. Ansible combines each play's `hosts:` line with your limit and prints the result without connecting to anything:

```console
$ ansible-playbook -i inventory.ini site.yml --limit web1 --list-hosts
```

Limit a run to a few named hosts, separated by commas:

```console
$ ansible-playbook -i inventory.ini site.yml --limit 'web1,db1'
```

The safest first run against a production host combines the limit with check mode, so you read the changes for one host before any host changes:

```console
$ ansible-playbook -i inventory.ini site.yml --limit web1 --check --diff
```

Apply the changes and print each file's diff as it changes, without check mode:

```console
$ ansible-playbook -i inventory.ini site.yml --diff
```

Connect as a different user with a specific key for this run only:

```console
$ ansible-playbook -i inventory.ini site.yml -u <user> --private-key ~/.ssh/<keyfile>
```

Test a playbook on the control node itself, with no inventory file and no SSH. `localhost,` with its trailing comma is a one-host inventory, and `-c local` runs tasks directly instead of over SSH. A play whose `hosts:` line is a variable, such as `hosts: "{{ target }}"`, needs that variable too:

```console
$ ansible-playbook -i 'localhost,' -c local site.yml -e target=localhost --check
```

At the end of every run, the `PLAY RECAP` lines give a count per host: `ok`, `changed`, `unreachable`, `failed`, `skipped`, `rescued` and `ignored`. Any host with `unreachable` or `failed` above zero needs attention, and the command exits with a non-zero status.

## Bring Up a Fresh Machine

A newly installed or reimaged machine is not ready for a playbook. SSH has never seen its host key, your public key is not on it yet, and a minimal image may have no Python. Ansible modules need Python on the managed node, with one exception: the `ansible.builtin.raw` module sends a single command over SSH and needs only a shell. The steps below take a new host from first login to a normal playbook run. [The SSH manual](/docs/ssh/) covers keys and the `known_hosts` file in depth.

Add the new host to the inventory first, in a group of its own such as `new`, so every step below can name it.

Record the new host's SSH host key in your `known_hosts` file, so the first run does not stop at the "Are you sure you want to continue connecting" prompt. This step trusts whatever answers at that address; on a network you do not trust, compare the fingerprint with the one shown on the machine's console:

```console
$ ssh-keyscan -H 192.0.2.50 >> ~/.ssh/known_hosts
```

Install Python with the `raw` module while you still log in with the account's password. `-k` prompts for the SSH password and needs the `sshpass` program on the control node, and `-K` prompts for the sudo password. This command is for Debian and Ubuntu; use `dnf install -y python3` on Red Hat family systems:

```console
$ ansible new -i inventory.ini -u <user> -k -K -b -m ansible.builtin.raw -a 'apt-get update && apt-get install -y python3'
```

Install your public key for that user, so later runs need no password. The `lookup` reads the key file on the control node, and the module comes from the `ansible.posix` collection, which the community package includes:

```console
$ ansible new -i inventory.ini -u <user> -k -m ansible.posix.authorized_key -a "user=<user> key={{ lookup('ansible.builtin.file', '~/.ssh/id_ed25519.pub') }}"
```

Confirm that key login and Python both work. The host answers `pong` with no password prompt:

```console
$ ansible new -i inventory.ini -u <user> -m ansible.builtin.ping
```

Dry run the site playbook against the new hosts only, then run it for real once the diff looks right:

```console
$ ansible-playbook -i inventory.ini site.yml --limit new --check --diff
```

To make the Python step repeatable, put it in its own play. The play turns off fact gathering, because gathering facts is itself a module that needs Python:

```yaml
# bootstrap.yml
- name: Make new hosts manageable
  hosts: new
  gather_facts: false
  become: true
  tasks:
    - name: Install Python when it is missing
      ansible.builtin.raw: test -e /usr/bin/python3 || (apt-get update && apt-get install -y python3)
```

Run the bootstrap play, prompting for the SSH and sudo passwords:

```console
$ ansible-playbook -i inventory.ini bootstrap.yml -u <user> -k -K
```

On an isolated lab network where you reimage the same machines many times a day, the old host keys in `known_hosts` stop matching after each reimage. Remove them with `ssh-keygen -R <address>`, as [Host Unreachable Over SSH](#host-unreachable-over-ssh) shows. Or turn off host key checking for one run; this accepts any key, including an impostor's, so never do it on a network you do not control:

```console
$ ANSIBLE_HOST_KEY_CHECKING=False ansible new -i inventory.ini -m ansible.builtin.ping
```

## Variables and Facts

Variables let one playbook serve many hosts and environments. The hard part is knowing which definition wins when the same name is set in several places.

Pass one variable on the command line:

```console
$ ansible-playbook -i inventory.ini site.yml -e app_version=2.4.1
```

Pass a file of variables:

```console
$ ansible-playbook -i inventory.ini site.yml -e @release_vars.yml
```

Pass structured values as JSON so they keep their types:

```console
$ ansible-playbook -i inventory.ini site.yml -e '{"replicas": 3, "canary": true}'
```

A `-e key=value` pair is always a string. `-e canary=false` sets the string `"false"`, which then fails a conditional (see [Conditional Must Have a Boolean Result](#conditional-must-have-a-boolean-result)). Use the JSON form for numbers and booleans.

Extra vars (the values you pass with `-e`) win over everything. The full precedence list has over twenty levels; these are the ones you meet, highest first:

| Level | Set By |
| --- | --- |
| Extra vars | `-e` on the command line |
| `set_fact` and registered vars | Tasks at runtime |
| Task and block vars | `vars:` on the task or block |
| Role vars | `roles/<role>/vars/main.yml` |
| Play vars and `vars_files` | The play header |
| Host vars | `host_vars/<host>.yml`, inventory host lines |
| Group vars | `group_vars/<group>.yml`, then `group_vars/all` |
| Role defaults | `roles/<role>/defaults/main.yml`, lowest |

Put values you expect people to override in role defaults. Role vars beat inventory, so a value in `roles/<role>/vars/main.yml` cannot be overridden from `group_vars`.

Facts cost time: Ansible gathers them from every host at the start of every play. Skip fact gathering in a play where no task needs facts:

```yaml
- hosts: all
  gather_facts: false
```

Cache facts so repeated runs skip the gather step:

```ini
# ansible.cfg
[defaults]
gathering = smart
fact_caching = jsonfile
fact_caching_connection = ~/.ansible/factcache
fact_caching_timeout = 86400
```

Force fresh facts on a run despite the cache:

```console
$ ansible-playbook -i inventory.ini site.yml --flush-cache
```

Print what a variable resolves to on one host:

```console
$ ansible <host> -i inventory.ini -m ansible.builtin.debug -a 'var=ansible_host'
```

## Encrypt Secrets With Vault

Ansible Vault encrypts files or single values with a password, so secrets can sit in the same repository as the playbooks. [The Secrets manual](/docs/secrets/) covers the other ways to store secrets, such as SOPS and a central secrets store; this section covers the Vault commands. The examples keep secrets for a group named `prod` in `group_vars/prod/secrets.yml`, a file Ansible loads for every host in that group.

Create a new encrypted file and open your editor on it:

```console
$ ansible-vault create group_vars/prod/secrets.yml
```

Edit an encrypted file in place:

```console
$ ansible-vault edit group_vars/prod/secrets.yml
```

Print an encrypted file's plaintext to standard output:

```console
$ ansible-vault view group_vars/prod/secrets.yml
```

Encrypt an existing plaintext file:

```console
$ ansible-vault encrypt host_vars/db1/secrets.yml
```

:::caution
`ansible-vault decrypt` rewrites the file as plaintext on disk, where it stays until you re-encrypt or delete it. Prefer `view` or `edit`.
:::

Decrypt a file back to plaintext:

```console
$ ansible-vault decrypt host_vars/db1/secrets.yml
```

Change the password on an encrypted file:

```console
$ ansible-vault rekey group_vars/prod/secrets.yml
```

Change the password on many files at once without prompts, for example after someone who knew the old password leaves the team. The old password comes from one file and the new one from another:

```console
$ ansible-vault rekey --vault-password-file ~/.vault_pass_old --new-vault-password-file ~/.vault_pass_new group_vars/*/secrets.yml
```

Encrypt a file under a labeled vault ID, so its header records which environment's password opens it:

```console
$ ansible-vault encrypt --vault-id prod@prompt host_vars/db1/secrets.yml
```

Encrypt a single value to paste into an otherwise plain YAML file:

```console
$ ansible-vault encrypt_string --vault-id prod@prompt 'the-secret-value' --name 'api_token'
```

Encrypt a value read from standard input, so it never lands in shell history:

```console
$ ansible-vault encrypt_string --vault-id prod@prompt --stdin-name 'api_token'
```

Type the value, then press Ctrl-D twice without pressing Enter. If you press Enter first, the newline becomes part of the secret. The command prints a block that starts with `api_token: !vault |`; paste it into the YAML file.

Run a playbook and prompt for the vault password:

```console
$ ansible-playbook -i inventory.ini site.yml --ask-vault-pass
```

Run with the password read from a file:

```console
$ ansible-playbook -i inventory.ini site.yml --vault-password-file ~/.vault_pass
```

Run with labeled vault IDs, one per environment:

```console
$ ansible-playbook -i inventory.ini site.yml --vault-id prod@~/.vault_pass_prod --vault-id dev@prompt
```

A **vault ID** is a label plus where to get the password, written `label@source`, where the source is a file path or `prompt`. The label travels in the file header (`$ANSIBLE_VAULT;1.2;AES256;prod`). By default Ansible still tries every secret you offer on every file, so labels mainly keep environments organized; set `vault_id_match = True` to make Ansible use only the matching label. A password file may be executable, in which case Ansible runs it and reads the password from its output, which is how you connect a secrets manager.

Since ansible-core 2.22, Ansible also replaces known secret values (vault passwords, decrypted vault values, become passwords and `no_log` arguments) with `$REDACTED$` in everything it prints, including verbose output.

## Install and Pin Collections

Most modules beyond `ansible.builtin` come from collections. Pin them per project, the way you pin any dependency, so a new collection release cannot change a run without your review.

Install a collection from Galaxy:

```console
$ ansible-galaxy collection install community.general
```

Install an exact version:

```console
$ ansible-galaxy collection install 'community.general:==14.1.0'
```

A requirements file declares collections, roles and their version constraints in one place. The example below permits updates within a range and leaves two entries unconstrained; to reproduce a tested environment, pin each entry to the exact version you verified:

```yaml
# requirements.yml
collections:
  - name: community.general
    version: ">=14.0.0,<15.0.0"
  - name: ansible.posix
roles:
  - name: geerlingguy.ntp
```

Install every collection the project declares:

```console
$ ansible-galaxy collection install -r requirements.yml
```

`ansible-galaxy collection install` installs only collections. To install the roles in the same file too, use `ansible-galaxy install -r requirements.yml`.

Install the roles and the collections the requirements file declares in one step:

```console
$ ansible-galaxy install -r requirements.yml
```

Install only the roles, into the project's `roles/` directory instead of your home directory:

```console
$ ansible-galaxy role install -r requirements.yml -p roles
```

Upgrade installed collections to the newest versions the requirements file allows. Without `--upgrade`, an installed collection that already satisfies its constraint stays at its current version:

```console
$ ansible-galaxy collection install -r requirements.yml --upgrade
```

List installed collections and their versions, across every search path:

```console
$ ansible-galaxy collection list
```

Check one collection:

```console
$ ansible-galaxy collection list community.general
```

Verify installed contents against the server's checksums:

```console
$ ansible-galaxy collection verify community.general
```

Install into a directory beside the playbook instead of `~/.ansible`:

```console
$ ansible-galaxy collection install -r requirements.yml -p ./collections
```

Ansible searches a `collections/` directory next to the playbook automatically. Any other path works only if `collections_path` in `ansible.cfg` (or `ANSIBLE_COLLECTIONS_PATH`) includes it.

### Collections on a Disconnected Network

A control node with no internet access cannot reach Galaxy. Download collections and their dependencies as tarballs on a connected machine:

```console
$ ansible-galaxy collection download -r requirements.yml -p ./collection_bundle
```

The download writes the tarballs plus a generated `requirements.yml` that names them by file. Carry the directory across, then change into it, because the generated file uses paths relative to the directory you run from:

```console
$ cd collection_bundle
```

Install from the bundle without any network access:

```console
$ ansible-galaxy collection install -r requirements.yml --offline
```

Install a single local tarball:

```console
$ ansible-galaxy collection install ./community-general-14.1.0.tar.gz --offline
```

## Manage a Helm Release From Ansible

Ansible configures the machines Terraform provisions; it does not usually reach into a Kubernetes cluster. The exception is a bootstrap playbook that needs a chart installed as one step alongside the nodes it is configuring, so the whole site comes up from one run instead of a playbook plus a separate `helm install`. The `kubernetes.core.helm` module, from the `kubernetes.core` collection, drives Helm for that case. [The Helm manual](/docs/helm/) covers the `helm` command itself, and [the Terraform manual](/docs/terraform/#manage-a-helm-release-from-terraform) covers the same idea for infrastructure already managed in Terraform state.

Install the pinned collection if `ansible-galaxy collection list kubernetes.core` shows nothing:

```console
$ ansible-galaxy collection install 'kubernetes.core:==7.0.0'
```

The module runs Helm on whichever host executes the task. This example runs it on the control node because the play targets `localhost`; in another play, delegate the task to `localhost` or choose the execution host explicitly. That host needs the `helm` binary, the PyYAML Python library and the kubeconfig, and the module talks to the cluster that kubeconfig's current context points at. Set the `kubeconfig` and `context` arguments on the task to choose a different cluster. A task names the release, the chart and its repository, a pinned chart version, and the values to set:

```yaml
# deploy_podinfo.yml
- name: Deploy podinfo with Helm
  hosts: localhost
  gather_facts: false
  tasks:
    - name: Install or upgrade the podinfo release
      kubernetes.core.helm:
        name: podinfo
        chart_ref: podinfo
        chart_repo_url: https://stefanprodan.github.io/podinfo
        chart_version: "7.0.0"
        release_namespace: pfm-demo
        create_namespace: true
        values:
          replicaCount: 2
```

Run it:

```console
$ ansible-playbook -i inventory.ini deploy_podinfo.yml
```

Check mode has a documented gap: with `chart_repo_url` set, a `--check` run can miss changes the module would actually make. Install the `helm diff` plugin (version 3.4.1 or later) on the control node for a reliable `--check --diff`. [Run, Preview and Limit a Playbook](#run-preview-and-limit-a-playbook) gives the same warning for `command` and `shell` tasks.

## Linting and Testing

Linting catches mistakes before a run, and testing proves a role converges (reaches the desired state and stays there). Both run without touching production hosts.

Lint the current project:

```console
$ ansible-lint
```

Lint against a named profile. Profiles run from `min` through `basic`, `moderate`, `safety` and `shared` to `production`, the strictest:

```console
$ ansible-lint --profile production
```

Apply the fixes the linter can make, which also reformats YAML. Review the diff before committing:

```console
$ ansible-lint --fix
```

List every rule:

```console
$ ansible-lint -L
```

Lint one playbook instead of the whole project:

```console
$ ansible-lint site.yml
```

Bringing an older project under the linter usually produces hundreds of findings at once. Record every current finding in a `.ansible-lint-ignore` file, so the linter fails only on new problems while you fix the old ones over time:

```console
$ ansible-lint --generate-ignore
```

Lint without contacting Galaxy. `--offline` stops the linter from installing the collections in `requirements.yml` and from refreshing its schemas, which a disconnected control node cannot do:

```console
$ ansible-lint --offline
```

Molecule tests roles and playbooks against disposable instances (containers or virtual machines it creates for the test and deletes afterward), including an idempotence check that fails if a second run reports changes. [The Testing manual](/docs/testing/#ansible-molecule-in-brief) owns that topic and the full test sequence. The daily loop: `molecule converge` to apply your role, `molecule verify` to run the assertions, `molecule login` to inspect an instance, and `molecule test` for the full create-to-destroy run that your continuous integration (CI) pipeline executes.

## Upgrading `ansible-core`

ansible-core ships a new minor release about twice a year, and some minor releases change behavior. Read the porting guide for each release you cross; these are the changes that break the most playbooks.

- **2.19 rewrote templating.** Conditionals (`when`, `failed_when`, `until`) must produce a true boolean; a string such as `"yes"` now fails with `Conditionals must have a boolean result`. Templates from untrusted sources no longer render, undefined values that earlier releases ignored now raise errors, and privilege escalation timeouts are reported as unreachable. The `ALLOW_BROKEN_CONDITIONALS` setting turns the conditional error back into a deprecation warning while you fix playbooks; it stops having any effect in 2.23.
- **2.22 changed the platform and secret handling.** The control node needs Python 3.13 or later. Secret values are masked as `$REDACTED$` in output, and `no_log` arguments no longer appear as `VALUE_SPECIFIED_IN_NO_LOG_PARAMETER` in results, so tests that look for that placeholder need updating. `ansible-config` now validates the plugin sections of `ansible.cfg`, such as `[ssh_connection]`, so a misspelled key there is now reported.

Upgrade in this order:

1. Upgrade ansible-core on a test control node, not on the control node that production runs use. Make any playbook fixes in a Git branch.
2. Run `ansible-playbook --syntax-check` and `ansible-lint` on every playbook.
3. Run `ansible-playbook --check --diff` against staging and read the diff.
4. Run for real against staging, then move production.

## Debug a Failed Run

When a run fails and the error message is not enough, these commands show the connection, the configuration in effect and the data a task received. [Failure Modes and Fixes](#failure-modes-and-fixes), next, lists the common failures by their error message.

Show the full connection attempt, including the exact `ssh` command line:

```console
$ ansible <host> -i inventory.ini -m ansible.builtin.ping -vvvv
```

Dump every configuration setting that differs from the default, with where it was set:

```console
$ ansible-config dump --only-changed
```

Print the `ansible.cfg` in effect (it errors when no configuration file is found, which is itself the answer):

```console
$ ansible-config view
```

Include plugin settings in the dump, such as the SSH connection and callback options, which the plain dump leaves out:

```console
$ ansible-config dump --only-changed -t all
```

Check `ansible.cfg` and your `ANSIBLE_` environment variables for settings Ansible does not recognize, such as a misspelled key. It prints `All configurations seem valid!` when it finds none:

```console
$ ansible-config validate
```

Render task results as readable YAML instead of one-line JSON:

```console
$ ANSIBLE_CALLBACK_RESULT_FORMAT=yaml ansible-playbook -i inventory.ini site.yml
```

That option belongs to the `ansible.builtin.default` output callback (the plugin that formats what a run prints; ansible-core 2.13 and later; `callback_result_format = yaml` in `ansible.cfg`). It replaced the `community.general.yaml` callback, which community.general 12.0.0 removed, so old guides that set `ANSIBLE_STDOUT_CALLBACK=yaml` now fail. `ANSIBLE_STDOUT_CALLBACK` still swaps the whole callback, for example `ANSIBLE_STDOUT_CALLBACK=ansible.builtin.minimal` for terse output.

Print a message mid-play, with variables filled in:

```yaml
- ansible.builtin.debug:
    msg: "deploying {{ app_version }} to {{ inventory_hostname }}"
```

Dump a whole variable, only when verbosity is 2 or higher:

```yaml
- ansible.builtin.debug:
    var: deploy_result
    verbosity: 2
```

Look up any module's documentation offline:

```console
$ ansible-doc ansible.builtin.copy
```

Print a module's options as a playbook snippet:

```console
$ ansible-doc -s ansible.builtin.copy
```

List every module Ansible can see, including installed collections:

```console
$ ansible-doc -l
```

List only the modules in one collection:

```console
$ ansible-doc -l ansible.posix
```

List the connection plugins, the ways Ansible can reach a host besides SSH:

```console
$ ansible-doc -t connection -l
```

Read the documentation of a plugin that is not a module, such as a lookup. `-t` names the plugin type:

```console
$ ansible-doc -t lookup ansible.builtin.file
```

## Failure Modes and Fixes

### Host Unreachable Over SSH

Symptom: `UNREACHABLE! => ... Failed to connect to the host via ssh`.

Ansible connects with the system `ssh` client, so the cause is almost always one [the SSH manual](/docs/ssh/#debug-a-failing-connection) covers. See the exact `ssh` invocation and its error:

```console
$ ansible <host> -i inventory.ini -m ansible.builtin.ping -vvvv
```

Match the last error lines of that output, most likely causes first:

| Message in the output | Cause | Fix |
| --- | --- | --- |
| `Permission denied (publickey)` | Wrong remote user or key | Set `ansible_user` and `ansible_ssh_private_key_file` for the host |
| `Could not resolve hostname` | Wrong name in inventory | Set `ansible_host` to the right name or address |
| `REMOTE HOST IDENTIFICATION HAS CHANGED` or `Host key verification failed` | The host was rebuilt or its address reused | Confirm the rebuild was expected, then remove the old key (below) |
| `Connection refused` or `Connection timed out` | SSH not running, wrong port, or a firewall | Check `ansible_port`; see [the SSH manual](/docs/ssh/#connection-refused-or-timed-out) |

Prove or disprove plain SSH with the same parameters:

```console
$ ssh -i <keyfile> <user>@<address>
```

If plain SSH works but Ansible does not, the difference is in inventory variables; check `ansible_host`, `ansible_user`, `ansible_port` and `ansible_ssh_private_key_file` with `ansible-inventory --host <host>`.

For a host key that changed because the machine was rebuilt, remove the old key from your `known_hosts` file, then connect once by hand to accept the new one:

```console
$ ssh-keygen -R <address>
```

### Host Reachable but Modules Fail to Start

Symptom: `/usr/bin/python3: not found`, or `MODULE FAILURE` with an interpreter traceback, on a host SSH reaches fine.

The host has no Python, a Python older than the release supports (3.9 for ansible-core 2.22), or Python in an unexpected path. Check what interpreter discovery chose:

```console
$ ansible <host> -i inventory.ini -m ansible.builtin.ping -vvv
```

Pin the interpreter for one run to prove the fix:

```console
$ ansible <host> -i inventory.ini -m ansible.builtin.ping -e ansible_python_interpreter=/usr/bin/python3.12
```

Make the pin permanent in `host_vars` or `group_vars` once the right path is proven. A host with no Python at all can be bootstrapped with the `ansible.builtin.raw` module, which needs only SSH.

### Sudo Password Missing or Permission Denied

Symptom: `Missing sudo password`, or `FAILED` with `Permission denied` on a task that writes system files or manages services.

The causes, most likely first: the play or task does not set `become`, so the task runs as the SSH user; sudo needs a password and you did not give one; or the remote user is not allowed to use sudo at all. Confirm what sudo allows the remote user:

```console
$ ssh <user>@<address> sudo -l
```

If `sudo -l` lists no commands or says the user is not in the sudoers file, an administrator must grant sudo first. Otherwise rerun with become and a password prompt:

```console
$ ansible-playbook -i inventory.ini site.yml -b -K
```

If only some tasks need root, set `become: true` on those tasks instead of the whole play, and keep `-K` until passwordless sudo is configured.

### Conditional Must Have a Boolean Result

Symptom: after an upgrade to ansible-core 2.19 or later, a task fails with `Conditionals must have a boolean result`.

The `when` expression produces a string or another non-boolean value, for example `when: feature` where `feature` is `"yes"`, or a variable set with `-e flag=true`, which is a string. Convert the value explicitly:

```yaml
when: feature | bool
```

Test for presence rather than truthiness when the variable holds text, for example `when: inventory_hostname | length > 0`.

### Undefined Variable

Symptom: `'<name>' is undefined`. ansible-core 2.19 and later say `Error while resolving value for 'msg': '<name>' is undefined`; older releases say `The task includes an option with an undefined variable`.

See every variable the host has:

```console
$ ansible-inventory -i inventory.ini --host <host>
```

The usual causes: a `group_vars` file named for a group the host is not in, a fact used with `gather_facts: false`, or a variable set by a skipped task. Guard the reference with a default while you fix the source:

```yaml
msg: "{{ app_port | default(8080) }}"
```

### A Handler Did Not Run After a Change

Symptom: a configuration file changed on the host, but the service still runs with the old configuration.

The causes, most likely first:

1. A later task failed on that host, so the play stopped before handlers ran. On the next run the file is already correct, the task reports `ok`, and nothing notifies the handler again. The earlier run's output shows the template task as `changed` and a later task as `failed`.
2. The file was already correct, so the task reported `ok` and did not notify the handler. This is correct behavior.
3. The handler ran at the next automatic flush, but a task before that flush needed the restarted service. Add `ansible.builtin.meta: flush_handlers` before that task.

For cause 1, restart the service by hand once:

```console
$ ansible <pattern> -i inventory.ini -m ansible.builtin.service -a 'name=app state=restarted' -b
```

Then prevent a repeat by running notified handlers even when a task fails, or set `force_handlers: true` in the play:

```console
$ ansible-playbook -i inventory.ini site.yml --force-handlers
```

### Task Hangs

Symptom: a run sits on one task indefinitely; `-vvvv` shows the connection opened and nothing after.

Find the stuck host and task by rerunning with verbosity:

```console
$ ansible-playbook -i inventory.ini site.yml -vvvv
```

The common hangs:

- A command waits for input. Add the flags that make it non-interactive, such as `-y` for a package manager.
- sudo prompts for a password on a host without passwordless sudo. Run with `-K`.
- SSH asks you to accept the key of a host it has never seen. Connect to the host once by hand with `ssh` and accept the key.
- Fact gathering touches a network mount that no longer answers. Limit facts with `gather_subset`.

Bound the task so a hang becomes a visible failure:

```yaml
- ansible.builtin.command: /usr/local/bin/sync_data
  timeout: 120
```

### Vault Password Rejected

Symptom: `Decryption failed (no vault secrets were found that could decrypt)`.

The usual cause is the wrong password or the wrong password file for that environment. Read which vault ID label the file was encrypted under:

```console
$ head -1 group_vars/prod/secrets.yml
```

Run again offering the secret for that label:

```console
$ ansible-playbook -i inventory.ini site.yml --vault-id prod@~/.vault_pass_prod
```

A `1.1` header has no label; a `1.2` header names one. Unless `vault_id_match` is on, Ansible tries every offered secret against every file, so a rejection means none of the passwords you offered is correct.

### Settings in `ansible.cfg` Are Ignored

Symptom: Ansible behaves as if your `ansible.cfg` did not exist, for example it asks for `-i` or ignores `forks`. Often a warning says `Ansible is being run in a world writable directory (<path>), ignoring it as an ansible.cfg source`.

The causes, most likely first: the current directory is world writable (common on shared or mounted folders), so Ansible refuses to load a file anyone could have written; `ANSIBLE_CONFIG` points at another file; or you are running from a different directory. See which file Ansible loaded:

```console
$ ansible --version
```

If the `config file =` line is wrong and the directory is world writable, remove write access for other users:

```console
$ chmod o-w .
```

On a mounted folder where you cannot change permissions, name the file explicitly instead:

```console
$ export ANSIBLE_CONFIG="$PWD/ansible.cfg"
```

### The Helm Task Cannot Find the `helm` Executable

Symptom: a `kubernetes.core.helm` task fails immediately with `Failed to find required executable "helm" in paths: ...`, even though `helm version` works in your own shell.

The module searches the `PATH` of the Ansible process on the host that executes the task, which is the control node when the play targets `localhost` or the task delegates to it. That `PATH` can differ from your interactive shell: a `helm` added to `PATH` only in your shell profile, a CI job, or a service account with a minimal `PATH`. Confirm what the module sees:

```console
$ ansible localhost -m ansible.builtin.command -a 'which helm'
```

Set `binary_path` on the task to the full path, or fix the `PATH` on the executing host for the account that runs Ansible.

### Collection Version Conflicts

Symptom: `ansible-galaxy` dependency resolution fails, or a playbook errors on a module option that exists only in a newer collection.

See which versions are installed, in every search path:

```console
$ ansible-galaxy collection list
```

Two copies of a collection in different `collections_path` entries shadow each other, and the first path wins; a copy bundled with the `ansible` package can hide the one you installed. Reinstall to the pinned versions, overwriting what is there:

```console
$ ansible-galaxy collection install -r requirements.yml --force
```

Then remove the stale copy or reorder the path.

### Runs Are Slow

Symptom: a playbook takes minutes on a handful of hosts.

Profile where the time goes, per task:

```console
$ ANSIBLE_CALLBACKS_ENABLED=ansible.posix.profile_tasks ansible-playbook -i inventory.ini site.yml
```

The profiler ships in the `ansible.posix` collection. The usual wins, in order: turn on SSH pipelining (one SSH operation per task instead of several), raise forks, cache facts (see [Variables and Facts](#variables-and-facts)), and stop gathering facts in plays that do not use them. Pipelining fails with become if a managed node's sudoers sets `requiretty`; remove that setting first. `ControlPersist` keeps one SSH connection open for reuse; [the SSH manual](/docs/ssh/#reuse-one-connection-for-many-sessions) explains it:

```ini
# ansible.cfg
[ssh_connection]
pipelining = True
ssh_args = -o ControlMaster=auto -o ControlPersist=60s
```

## Quick Reference

| Task | Command |
| --- | --- |
| Install | `pipx install --include-deps ansible` |
| Show versions and config file in use | `ansible --version` |
| Write a commented config with defaults | `ansible-config init --disabled > ansible.cfg.full` |
| Show the inventory tree | `ansible-inventory -i inventory.ini --graph` |
| Show one host's variables | `ansible-inventory -i inventory.ini --host <host>` |
| Test connectivity | `ansible all -i inventory.ini -m ansible.builtin.ping` |
| Which hosts match | `ansible <pattern> -i inventory.ini --list-hosts` |
| Which hosts a run would touch | `ansible-playbook site.yml --limit <pattern> --list-hosts` |
| Run against a host not in inventory | `ansible all -i '<address>,' -u <user> -m ansible.builtin.ping` |
| Filter facts by wildcard | `-m ansible.builtin.setup -a 'filter=ansible_distribution*'` |
| Collect a file from every host | `-m ansible.builtin.fetch -a 'src=<path> dest=./collected/'` |
| Wait for hosts to come up | `-m ansible.builtin.wait_for_connection -a 'timeout=600'` |
| Reboot one host at a time | `-m ansible.builtin.reboot -b --forks 1` |
| Install Python on a bare host | `-m ansible.builtin.raw -a 'apt-get update && apt-get install -y python3' -b` |
| Push your SSH key with a password login | `-k -m ansible.posix.authorized_key -a "user=<user> key=..."` |
| Reach hosts through a jump host | `--ssh-common-args='-o ProxyJump=<user>@<jump-host>'` |
| Test a play on the control node | `ansible-playbook -i 'localhost,' -c local site.yml --check` |
| Create a role skeleton | `ansible-galaxy role init --init-path roles <role>` |
| Syntax check | `ansible-playbook site.yml --syntax-check` |
| Dry run with diff | `ansible-playbook site.yml --check --diff` |
| Limit to some hosts | `--limit '<pattern>'` |
| Run some tasks | `--tags <tag>`, `--skip-tags <tag>`, `--start-at-task '<name>'` |
| Run handlers even after a failure | `--force-handlers` |
| Become root, prompt for sudo password | `-b -K` |
| Pass typed variables | `-e '{"replicas": 3}'` |
| Edit or view a secret file | `ansible-vault edit <file>`, `ansible-vault view <file>` |
| Encrypt one value | `ansible-vault encrypt_string --stdin-name <name>` |
| Rekey many files without prompts | `ansible-vault rekey --vault-password-file <old> --new-vault-password-file <new> <files>` |
| Config in effect | `ansible-config dump --only-changed` |
| Find misspelled settings | `ansible-config validate` |
| Readable results | `ANSIBLE_CALLBACK_RESULT_FORMAT=yaml` |
| Install pinned collections | `ansible-galaxy collection install -r requirements.yml` |
| Install roles and collections together | `ansible-galaxy install -r requirements.yml` |
| Upgrade collections within constraints | `ansible-galaxy collection install -r requirements.yml --upgrade` |
| Install the Helm collection | `ansible-galaxy collection install kubernetes.core` |
| Deploy a chart from a playbook | `ansible-playbook -i inventory.ini deploy_podinfo.yml` |
| Bundle collections for offline use | `ansible-galaxy collection download -r requirements.yml -p <dir>` |
| Remove a changed host key | `ssh-keygen -R <address>` |
| Lint | `ansible-lint --profile production` |
| Accept current lint findings, fail on new ones | `ansible-lint --generate-ignore` |
| Full role test | `molecule test` |
| Profile slow tasks | `ANSIBLE_CALLBACKS_ENABLED=ansible.posix.profile_tasks` |

| Setting in `ansible.cfg` | Effect |
| --- | --- |
| `inventory` | Inventory used when you omit `-i` |
| `forks` | Hosts handled in parallel (default 5) |
| `gathering = smart` with `fact_caching` | Reuse cached facts |
| `pipelining = True` under `[ssh_connection]` | Fewer SSH operations per task |
| `retry_files_enabled = True` | Write `.retry` files for `--limit @file` |
| `vault_id_match = True` | Use only the vault secret whose label matches |
| `callback_result_format = yaml` | Readable task results |

## Sources

- [ansible-core 2.22 changelog](https://github.com/ansible/ansible/blob/stable-2.22/changelogs/CHANGELOG-v2.22.rst) and [releases](https://github.com/ansible/ansible/releases): versions, dates, secret masking, the Python 3.12 removal and the `ansible-config` change.
- [Release and maintenance](https://docs.ansible.com/projects/ansible/latest/reference_appendices/release_and_maintenance.html): the ansible-core support matrix, control node and target Python versions, and the community package to core mapping.
- [Installation guide](https://docs.ansible.com/projects/ansible/latest/installation_guide/intro_installation.html): `pipx` and `pip` installs and upgrades.
- [Ansible configuration settings](https://docs.ansible.com/projects/ansible-core/devel/reference_appendices/config.html): the `ansible.cfg` search order and the world-writable directory rule.
- [ansible-core 2.19 porting guide](https://docs.ansible.com/projects/ansible-core/devel/porting_guides/porting_guide_core_2.19.html): the templating rewrite, boolean conditionals and `ALLOW_BROKEN_CONDITIONALS`.
- [ansible-core command-line tools](https://docs.ansible.com/projects/ansible-core/devel/command_guide/command_line_tools.html): every command and flag in this manual.
- [Inventory guide](https://docs.ansible.com/projects/ansible-core/devel/inventory_guide/) and [playbook guide](https://docs.ansible.com/projects/ansible-core/devel/playbook_guide/): patterns, `group_vars` and `host_vars`, templates, handlers, conditionals, roles, check mode, variable precedence and facts.
- [Vault guide](https://docs.ansible.com/projects/ansible-core/devel/vault_guide/): vault IDs, headers and `vault_id_match`.
- [Collections guide](https://docs.ansible.com/projects/ansible-core/devel/collections_guide/): installing, listing, verifying and downloading collections.
- [community.general changelog](https://github.com/ansible-collections/community.general/blob/stable-12/CHANGELOG.md): removal of the `yaml` callback in 12.0.0.
- [amazon.aws.aws_ec2 inventory plugin](https://docs.ansible.com/projects/ansible/latest/collections/amazon/aws/aws_ec2_inventory.html): the cloud inventory example.
- [kubernetes.core.helm module](https://docs.ansible.com/projects/ansible/latest/collections/kubernetes/core/helm_module.html) and the [kubernetes.core collection](https://galaxy.ansible.com/ui/repo/published/kubernetes/core/): the module's requirements, arguments and the check-mode caveat with `chart_repo_url`.
- [ansible-lint documentation](https://docs.ansible.com/projects/lint/) and [releases](https://github.com/ansible/ansible-lint/releases): profiles, `--fix` and version 26.11.1.
- [Molecule documentation](https://docs.ansible.com/projects/molecule/) and [releases](https://github.com/ansible/molecule/releases): subcommands and version 26.12.0.
