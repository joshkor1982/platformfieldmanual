---
title: "Ansible Field Manual"
description: "Configure the machines you run with Ansible: inventory, ad hoc commands, playbook runs, variables, vault, collections offline, upgrades, and the debugging flags that matter."
sidebar:
  label: "Ansible"
  order: 32
---

Download the [Ansible PDF](/field-manuals/ansible.pdf) for offline use, the [EPUB](/field-manuals/epub/ansible.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#ansible-field-manual).

## About This Manual

This manual covers the Ansible you use at a shell: installing it, inventory, ad hoc commands, playbook runs, variables, vault, managing a Helm release from a playbook, collections on a disconnected network, linting, upgrades, and the failures you meet most. It leaves out writing your own modules and Ansible Automation Platform. You need SSH access to the machines you manage (see [the SSH manual](/docs/ssh/)) and your playbooks in version control (see [the Git manual](/docs/git/)).

It was written against **ansible-core 2.22** (2.22.1, released 2026-11-30), the **Ansible 15** community package (15.1.0, released 2026-12-01), **ansible-lint 26.11.1** (2026-11-25) and **Molecule 26.12.0** (2026-12-02), and checked against their official documentation on 2026-12-09. The Manage a Helm Release From Ansible section pins the **kubernetes.core 7.0.0** collection, checked against the Galaxy collection index on 2026-12-12. Nearly every command here works unchanged on older ansible-core releases; the upgrade section lists the changes that break older playbooks. Placeholders sit in angle brackets: `<pattern>` is a host pattern such as `all`, a group name, or `web*`, and `<host>` is one inventory host. Examples pass an inventory file named `inventory.ini` with `-i`; drop the flag where `ansible.cfg` already names your inventory.

## What It Is

Ansible is an agentless automation tool. From one machine, the **control node**, it connects to each **managed node** over SSH, copies a small program (a **module**) to it, runs the module, collects the JSON result and removes the program. Nothing is installed or left running on the managed nodes beyond Python and an SSH server.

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

The first run reports `changed` for each task on each host. The second run reports `ok`, because nothing needed changing. That property, **idempotence**, is the point: you describe the end state, and you can run the playbook again at any time to correct drift. (The service is named `chronyd` on Red Hat family systems and `chrony` on Debian and Ubuntu.)

The terms the rest of this manual uses:

- **Inventory**: the list of managed nodes, sorted into groups, with variables attached.
- **Module**: one unit of work, such as `ansible.builtin.copy` or `ansible.builtin.service`. Names are fully qualified: collection, then module.
- **Task**: one call to a module with its arguments. A **play** runs a list of tasks against a set of hosts, and a **playbook** is a file of plays.
- **Role**: a reusable bundle of tasks, templates, files and default variables with a fixed directory layout.
- **Collection**: the unit Ansible ships content in: modules, roles and plugins under a namespace, such as `community.general`. You install collections from Ansible Galaxy.
- **Facts**: variables Ansible discovers about each host at the start of a play (addresses, OS, disks).
- **Become**: privilege escalation, `sudo` by default.

**ansible-core** is the engine plus the `ansible.builtin` collection. The **ansible** community package is ansible-core plus a curated set of collections; Ansible 15 requires ansible-core 2.22.

### Where It Sits: Terraform Provisions, Ansible Configures

Ansible and Terraform split the work. **Terraform provisions**: it creates the machine, its disk, its network and its DNS name through the platform's API. **Ansible configures**: it logs into those machines and manages packages, files, users and services. The [Terraform manual](/docs/terraform/) covers the first half. Ansible has cloud modules that can create infrastructure too, but Terraform's state and plan make it the better tool for that job; keep Ansible inside the machine.

The hand-off is the inventory. Either write Terraform's outputs into a static inventory file, or let an inventory plugin ask the cloud API for the current hosts. This file, named so it ends in `aws_ec2.yml`, builds the inventory from every running instance tagged `Role=web` (it needs the `amazon.aws` collection and the `boto3` Python library on the control node):

```yaml
# inventory.aws_ec2.yml
plugin: amazon.aws.aws_ec2
regions:
  - us-east-1
filters:
  tag:Role: web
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

Confirm the versions and the Python interpreter Ansible uses:

```console
$ ansible --version
```

Upgrade later, including any packages you injected into the same environment:

```console
$ pipx upgrade --include-injected ansible
```

Install `ansible-lint` the same way when you need it (`pipx install ansible-lint`). Read the upgrade section before moving to a new ansible-core minor release.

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

An ad hoc command runs one module against a set of hosts from the command line, without a playbook. Use it to check connectivity, inspect hosts, or make one quick change.

Test connectivity and the remote Python in one step:

```console
$ ansible all -i inventory.ini -m ansible.builtin.ping
```

Run a command with no shell involved, so no pipes, redirects or `~` expansion:

```console
$ ansible <pattern> -i inventory.ini -m ansible.builtin.command -a 'uptime'
```

Run a command through a shell when you need pipes or redirects:

```console
$ ansible <pattern> -i inventory.ini -m ansible.builtin.shell -a 'ss -tln | grep 443'
```

Prefer `command` over `shell`: `command` cannot be broken by shell injection through variables, and `shell` output depends on the remote user's shell environment.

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

## Playbook Runs

Playbooks are where real work lives. These flags let you preview a run, run part of it, and see what it is doing.

Parse the playbook without contacting any host:

```console
$ ansible-playbook -i inventory.ini site.yml --syntax-check
```

Do a dry run and show what would change, line by line:

```console
$ ansible-playbook -i inventory.ini site.yml --check --diff
```

Check mode is only as honest as the modules involved. `command` and `shell` tasks are skipped in check mode unless they set `check_mode: false`, and tasks that depend on their output may then fail or mislead, so a clean check run does not prove a clean real run.

List the tasks a run would execute:

```console
$ ansible-playbook -i inventory.ini site.yml --list-tasks
```

List the tags available in the playbook:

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

A `-e key=value` pair is always a string; `-e canary=false` sets the string `"false"`, which then fails a conditional (see the upgrade section). Use the JSON form for numbers and booleans.

Extra vars win over everything. The full precedence list has over twenty levels; these are the ones you meet, highest first:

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

Put values you expect people to override in role defaults; role vars beat inventory, which surprises people who try to override them from `group_vars`.

Skip fact gathering in a play where no task needs facts:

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

## Vault

Ansible Vault encrypts files or single values with a password, so secrets can sit in the same repository as the playbooks. [The Secrets manual](/docs/secrets/) compares it with SOPS and with a central secrets store; this section covers the commands.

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

Encrypt a single value to paste into an otherwise plain YAML file:

```console
$ ansible-vault encrypt_string --vault-id prod@prompt 'the-secret-value' --name 'api_token'
```

Encrypt a value read from standard input, so it never lands in shell history:

```console
$ ansible-vault encrypt_string --vault-id prod@prompt --stdin-name 'api_token'
```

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

The label travels in the file header (`$ANSIBLE_VAULT;1.2;AES256;prod`). By default Ansible still tries every secret you offer on every file, so labels mainly keep environments organized; set `vault_id_match = True` to make Ansible use only the matching label. A password file may be executable, in which case Ansible runs it and reads the password from its output, which is how you connect a secrets manager.

Since ansible-core 2.22, Ansible also replaces known secret values (vault passwords, decrypted vault values, become passwords and `no_log` arguments) with `$REDACTED$` in everything it prints, including verbose output.

## Debugging

When a run fails and the error is not enough, these commands show the connection, the configuration in effect and the data a task received.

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

Render task results as readable YAML instead of one-line JSON:

```console
$ ANSIBLE_CALLBACK_RESULT_FORMAT=yaml ansible-playbook -i inventory.ini site.yml
```

That option belongs to the `ansible.builtin.default` output callback (ansible-core 2.13 and later; `callback_result_format = yaml` in `ansible.cfg`). It replaced the `community.general.yaml` callback, which community.general 12.0.0 removed, so old guides that set `ANSIBLE_STDOUT_CALLBACK=yaml` now fail. `ANSIBLE_STDOUT_CALLBACK` still swaps the whole callback, for example `ANSIBLE_STDOUT_CALLBACK=ansible.builtin.minimal` for terse output.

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

## Galaxy and Collections

Most modules beyond `ansible.builtin` come from collections. Pin them per project, the way you pin any dependency.

Install a collection from Galaxy:

```console
$ ansible-galaxy collection install community.general
```

Install an exact version:

```console
$ ansible-galaxy collection install 'community.general:==14.1.0'
```

A requirements file pins collections and roles in one place:

```yaml
# requirements.yml
collections:
  - name: community.general
    version: ">=14.0.0,<15.0.0"
  - name: ansible.posix
roles:
  - name: geerlingguy.ntp
```

Install everything the project declares:

```console
$ ansible-galaxy collection install -r requirements.yml
```

`ansible-galaxy collection install` installs only collections. To install the roles in the same file too, use `ansible-galaxy install -r requirements.yml`.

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

For a control node with no internet access, download collections and their dependencies as tarballs on a connected machine:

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

Ansible configures the machines Terraform provisions; it does not usually reach into a Kubernetes cluster. The exception is a bootstrap playbook that needs a chart installed as one step alongside the nodes it is configuring, so the whole site comes up from one run instead of a playbook plus a separate `helm install`. The `kubernetes.core.helm` module, from the `kubernetes.core` collection, drives Helm for that case; [the Helm manual](/docs/helm/) covers the `helm` command itself, and [the Terraform manual](/docs/terraform/#manage-a-helm-release-from-terraform) covers the same idea for infrastructure already managed in Terraform state.

Install the collection if `ansible-galaxy collection list kubernetes.core` shows nothing:

```console
$ ansible-galaxy collection install kubernetes.core
```

The module needs the `helm` binary and the PyYAML Python library on the control node, the same two requirements as running `helm` by hand. A task looks like the `kubernetes.core.helm` module's other arguments: a release name, a chart reference and repository, a pinned version, and values:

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

Check mode has a documented gap: with `chart_repo_url` set, a `--check` run can miss changes the module would actually make. Install `helm diff` (version 3.4.1 or later) on the control node for a reliable `--check --diff`, the same way [Playbook Runs](#playbook-runs) above warns that `command` and `shell` tasks are not trustworthy under check mode either.

## Linting and Testing

Linting catches mistakes before a run, and testing proves a role converges. Both run without touching production hosts.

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

Molecule tests roles and playbooks against disposable instances, including an idempotence check that fails if a second run reports changes. [The Testing manual](/docs/testing/) owns that topic and the full test sequence. The daily loop: `molecule converge` to apply your role, `molecule verify` to run the assertions, `molecule login` to inspect an instance, and `molecule test` for the full create-to-destroy run that CI executes.

## Upgrading ansible-core

ansible-core ships a new minor release about twice a year, and some minor releases change behavior. Read the porting guide for each release you cross; these are the changes that break the most playbooks.

- **2.19 rewrote templating.** Conditionals (`when`, `failed_when`, `until`) must produce a true boolean; a string such as `"yes"` now fails with `Conditionals must have a boolean result`. Templates from untrusted sources no longer render, undefined values that earlier releases ignored now raise errors, and privilege escalation timeouts are reported as unreachable. The `ALLOW_BROKEN_CONDITIONALS` setting turns the conditional error back into a deprecation warning while you fix playbooks; it stops having any effect in 2.23.
- **2.22 changed the platform and secret handling.** The control node needs Python 3.13 or later. Secret values are masked as `$REDACTED$` in output, and `no_log` arguments no longer appear as `VALUE_SPECIFIED_IN_NO_LOG_PARAMETER` in results, so tests that look for that placeholder need updating. `ansible-config` now validates the plugin sections of `ansible.cfg`, such as `[ssh_connection]`, so a misspelled key there is now reported.

Upgrade the control node in a branch, run `ansible-playbook --syntax-check`, `ansible-lint` and a `--check --diff` run against staging, then move production.

## When It Breaks

### Host Unreachable Over SSH

Symptom: `UNREACHABLE! => ... Failed to connect to the host via ssh`.

The causes, most likely first: the wrong user or key, a wrong address in inventory, a host key that changed, or a firewall. See the exact `ssh` invocation and its error:

```console
$ ansible <host> -i inventory.ini -m ansible.builtin.ping -vvvv
```

Prove or disprove plain SSH with the same parameters:

```console
$ ssh -i <keyfile> <user>@<address>
```

If plain SSH works but Ansible does not, the difference is in inventory variables; check `ansible_host`, `ansible_user`, `ansible_port` and `ansible_ssh_private_key_file` with `ansible-inventory --host <host>`.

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

### Become Fails

Symptom: `Missing sudo password`, or `FAILED` with `Permission denied` on privileged actions.

Confirm what sudo allows the remote user:

```console
$ ssh <user>@<address> sudo -l
```

Rerun with become and a password prompt:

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

### Task Hangs

Symptom: a run sits on one task indefinitely; `-vvvv` shows the connection opened and nothing after.

Find the stuck host and task by rerunning with verbosity:

```console
$ ansible-playbook -i inventory.ini site.yml -vvvv
```

The common hangs: a command waiting for input (add the flags that make it non-interactive), sudo prompting on a host without passwordless sudo (run with `-K`), and a dead network mount touched by fact gathering (limit `gather_subset`). Bound the task so a hang becomes a visible failure:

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

### The Helm Task Fails With "Unable to Locate Helm Binary"

Symptom: a `kubernetes.core.helm` task fails immediately with a message about not finding the `helm` executable, even though `helm version` works in your own shell.

The module runs on the control node, not the managed host, and it uses the `PATH` of the account Ansible runs as, which can differ from your interactive shell (a `pipx`-installed `helm`, a different login shell, or a service account with a minimal `PATH`). Confirm what the module sees:

```console
$ ansible localhost -m ansible.builtin.command -a 'which helm'
```

Set `binary_path` on the task to the full path, or fix the control node's `PATH` for the account that runs Ansible.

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

The profiler ships in the `ansible.posix` collection. The usual wins, in order: turn on SSH pipelining, raise forks, cache facts (see Variables and Facts), and stop gathering facts in plays that do not use them. Pipelining fails with become if a managed node's sudoers sets `requiretty`; remove that setting first:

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
| Show versions | `ansible --version` |
| Show the inventory tree | `ansible-inventory -i inventory.ini --graph` |
| Show one host's variables | `ansible-inventory -i inventory.ini --host <host>` |
| Test connectivity | `ansible all -i inventory.ini -m ansible.builtin.ping` |
| Which hosts match | `ansible <pattern> -i inventory.ini --list-hosts` |
| Syntax check | `ansible-playbook site.yml --syntax-check` |
| Dry run with diff | `ansible-playbook site.yml --check --diff` |
| Limit to some hosts | `--limit '<pattern>'` |
| Run some tasks | `--tags <tag>`, `--skip-tags <tag>`, `--start-at-task '<name>'` |
| Become root, prompt for sudo password | `-b -K` |
| Pass typed variables | `-e '{"replicas": 3}'` |
| Edit or view a secret file | `ansible-vault edit <file>`, `ansible-vault view <file>` |
| Encrypt one value | `ansible-vault encrypt_string --stdin-name <name>` |
| Config in effect | `ansible-config dump --only-changed` |
| Readable results | `ANSIBLE_CALLBACK_RESULT_FORMAT=yaml` |
| Install pinned collections | `ansible-galaxy collection install -r requirements.yml` |
| Install the Helm collection | `ansible-galaxy collection install kubernetes.core` |
| Deploy a chart from a playbook | `ansible-playbook -i inventory.ini deploy_podinfo.yml` |
| Bundle collections for offline use | `ansible-galaxy collection download -r requirements.yml -p <dir>` |
| Lint | `ansible-lint --profile production` |
| Full role test | `molecule test` |
| Profile slow tasks | `ANSIBLE_CALLBACKS_ENABLED=ansible.posix.profile_tasks` |

| Setting in `ansible.cfg` | Effect |
| --- | --- |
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
- [ansible-core 2.19 porting guide](https://docs.ansible.com/projects/ansible-core/devel/porting_guides/porting_guide_core_2.19.html): the templating rewrite, boolean conditionals and `ALLOW_BROKEN_CONDITIONALS`.
- [ansible-core CLI reference](https://docs.ansible.com/projects/ansible-core/devel/cli/): every command and flag in this manual.
- [Inventory guide](https://docs.ansible.com/projects/ansible-core/devel/inventory_guide/) and [playbook guide](https://docs.ansible.com/projects/ansible-core/devel/playbook_guide/): patterns, check mode, variable precedence and facts.
- [Vault guide](https://docs.ansible.com/projects/ansible-core/devel/vault_guide/): vault IDs, headers and `vault_id_match`.
- [Collections guide](https://docs.ansible.com/projects/ansible-core/devel/collections_guide/): installing, listing, verifying and downloading collections.
- [community.general changelog](https://github.com/ansible-collections/community.general/blob/stable-12/CHANGELOG.md): removal of the `yaml` callback in 12.0.0.
- [amazon.aws.aws_ec2 inventory plugin](https://docs.ansible.com/projects/ansible/latest/collections/amazon/aws/aws_ec2_inventory.html): the cloud inventory example.
- [kubernetes.core.helm module](https://docs.ansible.com/projects/ansible/latest/collections/kubernetes/core/helm_module.html) and the [kubernetes.core collection](https://galaxy.ansible.com/ui/repo/published/kubernetes/core/): the module's requirements, arguments and the check-mode caveat with `chart_repo_url`.
- [ansible-lint documentation](https://docs.ansible.com/projects/lint/) and [releases](https://github.com/ansible/ansible-lint/releases): profiles, `--fix` and version 26.11.1.
- [Molecule documentation](https://docs.ansible.com/projects/molecule/) and [releases](https://github.com/ansible/molecule/releases): subcommands and version 26.12.0.
