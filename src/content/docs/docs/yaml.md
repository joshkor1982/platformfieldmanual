---
title: "YAML Field Manual"
description: "Read and write YAML the way Kubernetes, Helm and Compose parse it: scalars and quoting, multi-line strings, anchors and merge keys, YAML 1.1 versus 1.2, indentation errors, yamllint, and schema validation."
sidebar:
  label: "YAML"
  order: 114
---

Download the [YAML PDF](/field-manuals/yaml.pdf) for offline use, the [EPUB](/field-manuals/epub/yaml.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#yaml-field-manual).

## About This Manual

This manual covers YAML as a platform engineer meets it: the structure of mappings and sequences, how a plain value becomes a string, number or boolean, the quoting rules, multi-line strings, anchors, aliases and merge keys, several documents in one file, comments, the differences between YAML 1.1 and 1.2 and which tools follow which, tags, indentation errors, linting with yamllint, and validating files against a schema. It ends by reading a Kubernetes manifest, a Helm values file and a Compose file line by line. Querying and editing YAML from the command line with `yq` is in [the jq and yq manual](/docs/jq_yq/); this manual covers the language those tools read. If a file fails to parse, go first to [Fix Indentation Errors](#fix-indentation-errors) and [Failure Modes and Fixes](#failure-modes-and-fixes). If a value arrives as the wrong type, read [Know What Type a Scalar Becomes](#know-what-type-a-scalar-becomes).

Everything was checked on 2026-12-12 against the specification and the projects' official documentation. The manual follows the **YAML 1.2.2** specification, revised 2021-10-01, and notes where tools still follow YAML 1.1. Tool behavior was checked with **yamllint 1.38.0** (released 2026-01-13), **PyYAML 6.0.3** (6.0.4, released 2026-11-20, is the current release), `kubectl` against a test cluster, Helm, and **Docker Compose 5.8.1**. You need a text editor and, for the validation steps, the tools from [the Kubernetes manual](/docs/kubernetes/), [the Helm manual](/docs/helm/) and [the Docker manual](/docs/docker/).

## YAML Format Overview and Node Types

YAML (the name stands for "YAML Ain't Markup Language") is a text format for structured data. It describes the same things JSON (JavaScript Object Notation) does: maps of keys to values, ordered lists, strings, numbers, booleans and null. It uses less punctuation: indentation shows nesting, and most strings need no quotes. People find it easier to read and write than JSON, which is why Kubernetes manifests, Helm values, Compose files, [Ansible](/docs/ansible/) playbooks and most continuous integration (CI) pipelines use it.

A YAML file is built from three kinds of **node**:

- A **scalar** is a single value: `nginx`, `3`, `true`.
- A **mapping** is a set of `key: value` pairs, like a JSON object.
- A **sequence** is an ordered list, each item starting with `- `, like a JSON array.

This short file uses all three:

```yaml
name: web
replicas: 3
ports:
  - 80
  - 443
```

It means the same as this JSON: `{"name": "web", "replicas": 3, "ports": [80, 443]}`. YAML 1.2 is designed so that every JSON document is also valid YAML, so you can paste JSON into a YAML file.

One idea explains most YAML surprises: **the parser, not you, decides the type of an unquoted value**. `replicas: 3` is the number 3, `tag: 1.10` is the number 1.1, and in some tools `country: NO` is the boolean false. The rules for that decision changed between YAML 1.1 and YAML 1.2, and the tools you use do not all follow the same version. Most of this manual is about writing values so that every parser reads them the way you meant. The figure shows one plain value read by two parsers, and the quoted form that every parser reads alike.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/yaml-light.svg" alt="How a parser types the value yes. The plain line answer: yes goes to two kinds of parser. A YAML 1.1 parser, such as PyYAML, kubectl or Helm, matches yes against its boolean pattern and produces the boolean true, so a field that expects a string, such as a ConfigMap value, fails. A YAML 1.2 core schema parser, such as ruamel.yaml, has no such pattern and produces the string yes. The quoted line answer: &quot;yes&quot; skips the type patterns in every parser and always produces the string yes." width="760" height="356" loading="lazy" />
  <img class="fig-d" src="/diagrams/yaml-dark.svg" alt="" aria-hidden="true" width="760" height="356" loading="lazy" />
  <figcaption>The same plain yes becomes a boolean in a YAML 1.1 parser and a string in a YAML 1.2 parser. Quoting the value takes the decision away from the parser, so every tool reads a string.</figcaption>
</figure>

## Write Mappings and Sequences

Start with structure, because every other rule depends on it. YAML marks nesting with indentation, and indentation must be **spaces**. The specification forbids tab characters in indentation; a tab produces an error such as `found character '\t' that cannot start any token`.

Use the same number of spaces for every level in a file; two is the convention for Kubernetes and Compose. A key followed by a colon and a newline opens a nested mapping or sequence:

```yaml
metadata:
  name: web
  labels:
    app.kubernetes.io/name: web
spec:
  containers:
    - name: web
      image: nginx:1.30.9-alpine
```

Each `- ` starts one item of a sequence. An item can itself be a mapping, as `containers` shows: `name` and `image` belong to the same item because they line up with each other, two spaces past the dash.

A sequence inside a mapping may also sit at the same indentation as its key, a style called an **indentless sequence**. Both forms parse the same. yamllint's default configuration asks for the indented form. Pick one form and use it in every file of a repository:

```yaml
containers:
- name: web
  image: nginx:1.30.9-alpine
```

Everything above is **block style**. YAML also has **flow style**, which uses JSON-like brackets and braces and fits short collections on one line:

```yaml
args: ["--port", "8080"]
resources:
  requests: {cpu: 50m, memory: 64Mi}
tolerations: []
nodeSelector: {}
```

Use flow style for short lists of strings and for empty collections (`[]`, `{}`); use block style for anything nested. Inside flow style, commas and brackets are special, so quote values that contain them.

Keys in one mapping must be unique; the specification makes a duplicate key an error. Many parsers do not enforce that and silently keep the last value, so a duplicated `env` block in a manifest drops the first one with no error or warning. yamllint's `key-duplicates` rule catches it.

## Know What Type a Scalar Becomes

Once the structure is right, each value needs the right type. YAML has three ways to write a scalar, and they resolve differently.

A **plain** (unquoted) scalar is matched against the parser's **schema**, a set of patterns that decides its type. In the YAML 1.2 core schema, the patterns are:

| Written as | Becomes |
| --- | --- |
| `null`, `Null`, `NULL`, `~`, or nothing | null |
| `true`, `True`, `TRUE`, `false`, `False`, `FALSE` | boolean |
| `42`, `-7`, `0o755` (octal), `0x1F` (hex) | integer |
| `1.5`, `1e3`, `.inf`, `.nan` | floating-point number |
| Anything else | string |

A **single-quoted** scalar, `'like this'`, is always a string and has no escapes. The only special sequence is `''`, which writes one single quote: `'it''s'`.

A **double-quoted** scalar, `"like this"`, is always a string and understands backslash escapes: `\n` for a newline, `\t` for a tab, `\"` for a quote, `\\` for a backslash, and `\u00e9` for a Unicode character.

Quote a value when any of these is true:

- It must stay a string but looks like another type: `"1.10"`, `"on"`, `"yes"`, `"0755"`, `"null"`, `"1e3"`.
- It contains `: ` (colon and space) or ` #` (space and hash), which YAML reads as a mapping or a comment.
- It starts with a character that has a meaning at the start of a value: `*`, `&`, `!`, `%`, `@`, a backtick, `{`, `[`, `|`, `>`, `'`, `"`, or `- `.
- It is a Kubernetes label or annotation value, an environment variable value, or anything else the receiving program defines as a string.

Some examples, with the value a parser produces:

```yaml
url: http://example.com:8080/path   # string; a colon without a space is fine
wildcard: "*.example.com"           # quoted; a leading * starts an alias
note: "key: value"                  # quoted; ": " would start a mapping
tag: "#latest"                      # quoted; " #" would start a comment
single: 'C:\path\n stays as typed'  # string, backslashes kept
double: "line one\nline two"        # string with a real newline
version: "1.10"                     # string; plain 1.10 is the number 1.1
```

Prefer double quotes when you need escapes and single quotes for paths and regular expressions full of backslashes. Whichever you choose, use it consistently.

## Write Multi-Line Strings

Configuration files, scripts and certificates often live inside YAML as multi-line strings. YAML has two **block scalar** styles for them, chosen by an indicator after the key.

`|` is the **literal** style: line breaks are kept exactly. Use it for files, scripts and certificates.

`>` is the **folded** style: single line breaks become spaces, so a long paragraph can wrap in the source. A blank line becomes a newline.

The lines of the block are indented further than the key, and the block ends at the first line that is indented less. This file shows both, along with the chomping indicators described next:

```yaml
literal: |
  line one
    indented line
  line three
folded: >
  these lines are
  joined with spaces

  a blank line makes a newline
strip: |-
  no newline at the end
keep: |+
  every trailing newline kept

last: done
```

A parser reads those values as:

```text
literal  'line one\n  indented line\nline three\n'
folded   'these lines are joined with spaces\na blank line makes a newline\n'
strip    'no newline at the end'
keep     'every trailing newline kept\n\n'
```

The **chomping indicator** after `|` or `>` controls trailing newlines. With none (**clip**), the value ends with exactly one newline. With `-` (**strip**), it ends with none, which is what you want for a token or a single-line command. With `+` (**keep**), every trailing blank line is kept.

When the first line of the block itself starts with spaces, add an **indentation indicator**, a digit giving the indentation width: `|2`. Without it, the parser takes the indentation from the first line and the extra spaces vanish.

Block scalars need no escaping: quotes, `#`, `: ` and backslashes inside them are literal text. That makes `|` the safest way to embed a shell script or an nginx configuration in a ConfigMap.

## Reuse Nodes With Anchors, Aliases and Merge Keys

Large files repeat themselves: the same labels, logging settings or resource limits on every service. YAML can define a node once and refer to it elsewhere.

An **anchor**, `&name`, labels a node. An **alias**, `*name`, refers to the anchored node, so the same node appears in both places. A **merge key**, `<<`, copies the keys of an anchored mapping into the current mapping, where keys you write yourself take precedence:

```yaml
base: &base
  image: nginx:1.30.9-alpine
  restart: always
web:
  <<: *base
  restart: never
ports: &ports [80, 443]
again: *ports
```

A parser that supports merge keys reads `web` as `{image: nginx:1.30.9-alpine, restart: never}` and `again` as `[80, 443]`. The anchor must appear before its alias in the file.

Anchors and aliases are part of every YAML version. The merge key is not: it was a YAML 1.1 type and is not in the YAML 1.2 specification, so support depends on the tool:

| Tool | Anchors and aliases | Merge key `<<` |
| --- | --- | --- |
| PyYAML (Ansible, yamllint) | Yes | Yes |
| `kubectl` and Helm values files | Yes | Yes |
| Docker Compose | Yes | Yes |
| GitHub Actions workflows | Yes, since September 2025 | Not documented; do not rely on it |
| Strict YAML 1.2 parsers | Yes | No; `<<` is an ordinary key |

An alias is a reference, not a copy. A loader can hand your program the same object in every place the alias appears: PyYAML does, so appending to `again` in the example above also changes `ports`. A consumer that converts the data into a tree, such as JSON or a stored Kubernetes object, writes the values out in full at each place, so `kubectl get -o yaml` shows repeated values, not the anchors. That is the consumer's behavior, not a YAML copy rule, and a YAML writer may emit anchors again. Helm templates are not YAML until they are rendered, so anchors there do not work across template files.

Docker Compose adds **extension fields**: any top-level key starting with `x-` is ignored by Compose, which makes it a home for anchored defaults. [Read the Files You Deploy](#read-the-files-you-deploy) shows the pattern. To see a file with every alias and merge resolved, run `yq 'explode(.)' file.yaml`.

Use anchors for real repetition within one file, and keep them close to their aliases. An alias several screens away from its anchor is hard to review, and a reviewer reading a diff of the alias line sees none of the values it pulls in.

## Put Several Documents in One File

A Kubernetes manifest often holds a ConfigMap, a Deployment and a Service in one file. YAML allows several **documents** in one stream, separated by a line holding only `---`. A line of `...` ends a document explicitly. You need it only when a program reads documents from a stream that stays open, such as a pipe, and must know where each one ends.

```yaml
apiVersion: v1
kind: Service
metadata:
  name: web
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: web
```

A `---` at the very top of a file is optional; yamllint's default configuration warns when it is missing, and many projects turn that rule off. Anchors do not cross document boundaries.

Tools differ in how they treat several documents. `kubectl apply -f` applies each one. A Python program must call `yaml.safe_load_all`, because `yaml.safe_load` refuses a stream with more than one document. `yq` runs its expression against each document separately, as [the jq and yq manual](/docs/jq_yq/#editing-multi-document-manifests-safely) explains.

## Comment Your Files

A `#` starts a comment that runs to the end of the line. It must be at the start of a line or preceded by a space; `a#b` is a plain string, while `a #b` is `a` followed by a comment. YAML has no block comments.

Most parsers discard comments. A program that loads YAML and writes it back, such as a script using PyYAML, loses every comment in the file. Tools built to edit YAML in place, such as `yq`, keep most of them. Write comments that explain why a value is what it is, such as why a string is quoted, because the parser will not preserve the reasoning anywhere else.

## Know Which YAML Version Your Tool Speaks

The type rules in [Know What Type a Scalar Becomes](#know-what-type-a-scalar-becomes) are YAML 1.2. YAML 1.1, from 2005, had far looser patterns, and much of the ecosystem still follows it. The same file can therefore mean different things to two tools that both claim to read YAML.

| Written as | YAML 1.1 | YAML 1.2 core schema |
| --- | --- | --- |
| `yes`, `no`, `on`, `off` (any capitalization) | Boolean | String |
| `NO` (the ISO country code for Norway) | `false` | String |
| `0755` | Octal integer 493 | Decimal integer 755 |
| `0o755` | String | Octal integer 493 |
| `22:22` | Base-60 integer 1342 | String |
| `<<` merge key | Supported | Not part of the specification |

The Norway row is known as **the Norway problem**: a list of country codes in which every entry is a string except `NO`, which a YAML 1.1 parser turns into `false`.

You can watch the YAML 1.1 rules at work by loading a file with a YAML 1.1 parser. Save this as `types.yaml`:

```yaml
country: NO
answer: yes
mode: 0755
port: 22:22
version: 1.10
on: push
```

PyYAML is the Python YAML library that Ansible and yamllint use, and it implements YAML 1.1. If `import yaml` fails, install it into a virtual environment. Many distributions mark their Python as externally managed and refuse `pip install`, including `pip install --user`, outside one. Create the environment:

```console
$ python3 -m venv ~/.venvs/yaml
```

Activate it in your shell, so `python3` in the examples below runs the environment's interpreter:

```console
$ source ~/.venvs/yaml/bin/activate
```

Install PyYAML into it:

```console
$ python3 -m pip install pyyaml
```

Load the file with PyYAML and print the result:

```console
$ python3 -c 'import yaml; print(yaml.safe_load(open("types.yaml")))'
{'country': False, 'answer': True, 'mode': 493, 'port': 1342, 'version': 1.1, True: 'push'}
```

Every value except `version` differs from what a YAML 1.2 parser produces, and the key `on` became the boolean `True`. A GitHub Actions workflow's top-level `on:` key reads this way in any YAML 1.1 tool, which is why yamllint flags it. `version` is the number 1.1 under both versions; only quotes keep `"1.10"`.

Which tools follow which rules, for the values above:

- **PyYAML** follows YAML 1.1. Ansible and yamllint are built on it.
- **ruamel.yaml**, another Python library, follows YAML 1.2 by default.
- **Kubernetes tooling**: `kubectl` and Helm read `yes` and `on` as booleans, as YAML 1.1 does, and read both `0755` and `0o755` as octal 493. A ConfigMap value or annotation written as plain `yes` fails because the API expects a string.
- **Docker Compose** reads `yes` and `on` as strings but still reads `0755` as octal 493.
- **GitHub Actions** has accepted anchors and aliases since September 2025; its documentation does not cover merge keys.

The rule that protects you everywhere: **quote every string that could be mistaken for something else**, and write numeric file modes in decimal. Kubernetes file modes such as `defaultMode` are integers, so `defaultMode: 292` (octal 0444) means the same to every parser, while `0444` is 292 to `kubectl` and 444 to a YAML 1.2 tool.

A document can declare its version with a `%YAML 1.2` directive followed by `---`. Few platform tools act on it, but yamllint uses it to choose which values its `truthy` rule flags.

## Use Tags to Force a Type

Quoting forces a string; a **tag** forces any type. A tag is written before the value with `!!` for the standard types:

```yaml
port: !!str 8080      # the string "8080"
replicas: !!int "3"   # the integer 3
empty: !!null ""      # null
```

Quoting is clearer than `!!str` for strings, and most platform files never need tags. You will meet them in two places. `!!binary` marks base64-encoded data in some generated files. **Local tags**, with one `!`, are application-defined: AWS CloudFormation templates, for example, use `!Ref` and `!Sub`. A general-purpose loader does not know them and refuses the file; PyYAML's safe loader fails with `could not determine a constructor for the tag '!Ref'`. Check such files with the application's own tools.

## Fix Indentation Errors

Most YAML that fails to parse has an indentation mistake, and the error message rarely names it. Parsers report where they gave up, which is often the line **after** the real mistake. Read upward from the reported line and compare each line's indentation with its siblings.

The messages you will see, with what they usually mean:

| Message | Usual cause |
| --- | --- |
| `mapping values are not allowed here` (PyYAML) or `mapping values are not allowed in this context` (Go tools) | A `: ` inside an unquoted value, or a key indented under a scalar |
| `found character '\t' that cannot start any token` | A tab in the indentation |
| `did not find expected key` or `expected <block end>, but found ...` | A line indented one or more spaces off from its siblings |
| `did not find expected '-' indicator` | A sequence item out of line with the others |
| `found unexpected end of stream` | A quote opened and never closed |
| `error converting YAML to JSON: yaml: line N: ...` | `kubectl` or Helm wrapping one of the errors above |

This file has a `ports` key one space short of `image`, so the parser cannot tell which mapping it belongs to:

```text
spec:
  containers:
    - name: web
      image: nginx
     ports: []
```

PyYAML reports `expected <block end>, but found '<block mapping start>'` at line 5, column 6, while `kubectl` reports `did not find expected '-' indicator` at line 4. Different parsers word the same mistake differently and point at different lines. The fix is to line `ports` up with `image`.

Configure your editor to insert spaces for the Tab key in YAML files, show whitespace, and draw indentation guides. An `.editorconfig` entry with `indent_style = space` for `*.{yaml,yml}` sets that for everyone on the project.

## Lint With `yamllint`

A file that parses can still hold the traps above: duplicated keys, `yes` where you meant a string, an octal mode. A **linter** is a program that checks source files for errors and risky patterns without running them. yamllint is the common linter for YAML: it reports syntax errors and those risky constructs. It is a Python program built on PyYAML.

Install it from your distribution's packages, Homebrew or pipx, which gives the command its own environment:

```console
$ pipx install yamllint
```

Most Linux distributions and Homebrew package it as `yamllint`. Check every YAML file under the current directory:

```console
$ yamllint .
```

Each finding gives the line and column, the level (`error` or `warning`), the message and the rule name. yamllint exits with status 1 when it finds errors. Warnings alone exit with status 0, unless you pass `--strict`, which makes yamllint exit with status 2 when it finds warnings. Use `--strict` in CI so that warnings fail the build:

```console
$ yamllint --strict .
```

The default configuration enables most rules. The ones that matter most for platform files:

| Rule | Catches |
| --- | --- |
| `key-duplicates` | The same key twice in a mapping |
| `truthy` | `yes`, `no`, `on`, `off` and other non-`true`/`false` booleans, in values and keys (a warning by default) |
| `octal-values` | `0755` and `0o755` (disabled by default) |
| `indentation` | Inconsistent indentation; by default it wants sequences indented under their key |
| `anchors` | Aliases with no matching anchor |
| `document-start` | A missing `---` at the top (a warning by default) |
| `line-length` | Lines over 80 characters |

Put a `.yamllint` file at the repository root to tune them. This one turns off the `---` requirement, allows longer lines, stops flagging the `on:` key in GitHub Actions workflows, turns on the octal check, and skips Helm templates, which are not valid YAML until Helm renders them:

```yaml
extends: default
ignore: |
  charts/*/templates/
rules:
  document-start: disable
  line-length:
    max: 120
  truthy:
    check-keys: false
  octal-values:
    forbid-implicit-octal: true
    forbid-explicit-octal: true
```

Lint a file with a one-off configuration, here the built-in `relaxed` preset:

```console
$ yamllint -d relaxed values.yaml
```

Print findings one per line in a form editors and CI annotations understand:

```console
$ yamllint -f parsable .
```

[The Pipelines manual](/docs/pipelines/) shows how to run a check like this on every change.

## Validate Against a Schema

yamllint knows YAML, not Kubernetes or Compose. A file can pass every lint rule and still have a field in the wrong place, a typo in a key, or a string where a number belongs. Catching those needs a **schema**: a description, usually in JSON Schema, of which keys an object may have and what type each value must be.

For Kubernetes objects, the API server is the authoritative schema. A server-side dry run sends the object through full validation without saving it:

```console
$ kubectl apply --dry-run=server -f deployment.yaml
```

`kubectl apply --dry-run=client` is not a schema check. It parses the YAML and looks up each kind on the cluster, but it does not reject unknown fields or wrong types; those reach the server only on a real apply or a server dry run.

To validate manifests without a cluster, for example in CI, use kubeconform. It validates against JSON Schemas generated from the Kubernetes API, and `-strict` rejects unknown fields. By default it downloads the schemas from the kubernetes-json-schema project on GitHub and validates against the `master` schemas, so pin the Kubernetes version your cluster runs:

```console
$ docker run --rm -v "$PWD:/w" ghcr.io/yannh/kubeconform:v0.8.0 -strict -summary -kubernetes-version <kubernetes-version> /w/deployment.yaml
```

That run needs network access for the image and the schemas. On a disconnected network, pull the image in advance and copy the schema directory for your version from the kubernetes-json-schema repository (for strict mode, `v<kubernetes-version>-standalone-strict/`) into `schemas/` beside the manifests. Then run with the network off, so a missing schema cannot be fetched silently:

```console
$ docker run --rm --network none -v "$PWD:/w" ghcr.io/yannh/kubeconform:v0.8.0 -strict -summary -kubernetes-version <kubernetes-version> -schema-location /w/schemas /w/deployment.yaml
```

Custom resources need their own schemas, which you add with another `-schema-location`. A resource with no schema fails validation. Do not add `-ignore-missing-schemas` to silence that error: a skipped file has not been validated.

For Helm charts, a `values.schema.json` file in the chart makes `helm install`, `helm upgrade`, `helm lint` and `helm template` reject values of the wrong shape. For Compose, `docker compose config` validates the file against the Compose Specification. For any other YAML with a published JSON Schema, check-jsonschema validates from the command line, and editors that use the YAML language server read a schema from a first-line comment such as `# yaml-language-server: $schema=<url>`.

## Read the Files You Deploy

Every rule so far shows up in the files you deploy most often. This section reads three of them line by line, names the YAML feature behind each choice, and then validates each file with the tools from the previous sections.

### A Kubernetes Manifest

This file defines a ConfigMap, a Deployment and a Service, as three documents. Save it as `deployment.yaml`:

```yaml
# A web server, its configuration and the Service in front of it.
apiVersion: v1
kind: ConfigMap
metadata:
  name: web-config
  namespace: demo
data:
  # A literal block: the file keeps its line breaks.
  default.conf: |
    server {
        listen 80;
        location /healthz {
            return 200 "ok\n";
        }
    }
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: web
  namespace: demo
  labels:
    app.kubernetes.io/name: web
spec:
  replicas: 2
  selector:
    matchLabels:
      app.kubernetes.io/name: web
  template:
    metadata:
      labels:
        app.kubernetes.io/name: web
    spec:
      containers:
        - name: web
          image: nginx:1.30.9-alpine
          ports:
            - name: http
              containerPort: 80
          env:
            # Quoted: plain on would be a boolean to Kubernetes.
            - name: FEATURE_CACHE
              value: "on"
            # Quoted: plain 1.10 would be the number 1.1.
            - name: API_VERSION
              value: "1.10"
          readinessProbe:
            httpGet: {path: /healthz, port: http}
          resources:
            requests: {cpu: 50m, memory: 64Mi}
            limits: {memory: 128Mi}
          volumeMounts:
            - name: config
              mountPath: /etc/nginx/conf.d
              readOnly: true
      volumes:
        - name: config
          configMap:
            name: web-config
            # 292 is octal 0444, read-only for everyone.
            defaultMode: 292
---
apiVersion: v1
kind: Service
metadata:
  name: web
  namespace: demo
spec:
  selector:
    app.kubernetes.io/name: web
  ports:
    - name: http
      port: 80
      targetPort: http
```

The YAML features at work:

- **Three documents** separated by `---`, applied together by one `kubectl apply`.
- **A literal block scalar** (`|`) holds the nginx configuration. Its braces, quotes, semicolons and `\n` are plain text inside the block; the `\n` reaches nginx as a backslash and an `n`, which nginx turns into a newline.
- **Sequences of mappings**: `containers`, `ports`, `env`, `volumeMounts` and `volumes` are lists whose items are mappings, each starting with `- `.
- **Quoted strings** for `"on"` and `"1.10"`, which a Kubernetes parser would otherwise turn into a boolean and the number 1.1. `env` values must be strings, so the unquoted forms fail.
- **Flow mappings** for the short `httpGet`, `requests` and `limits` values.
- **A decimal file mode**, `292`, so no parser can disagree about octal.
- **Comments** explaining the non-obvious choices.

[The Kubernetes manual](/docs/kubernetes/) explains the objects themselves.

### A Helm Values File

A Helm **values file** overrides the defaults a chart ships in its own `values.yaml`; Helm merges the two and feeds the result to the chart's templates. This one fits a chart created with `helm create`. Save it as `values.yaml`:

```yaml
# Overrides for the web chart. Anything not set here keeps the
# chart's default from its own values.yaml.
replicaCount: 2

image:
  repository: nginx
  # Quoted so a tag such as 1.30 stays text, not the number 1.3.
  tag: "1.30.9-alpine"

podAnnotations:
  # Annotation values must be strings, so quote true.
  example.com/scrape: "true"

resources:
  requests:
    cpu: 50m
    memory: 64Mi
  limits:
    memory: 128Mi

# null removes the chart's default liveness probe entirely.
livenessProbe: null

nodeSelector:
  kubernetes.io/os: linux

tolerations: []
```

The YAML features at work:

- **Nested mappings** that mirror the chart's own `values.yaml`. Helm merges maps key by key, so `image.tag` here overrides only the tag and keeps the chart's `pullPolicy`.
- **Quoted strings** for the image tag and the annotation. A tag written `tag: 1.30` renders as `nginx:1.3`, and an unquoted `true` annotation is rejected by the API server because annotation values must be strings.
- **`null`**, which in a Helm values file deletes the key from the chart's defaults instead of setting it to an empty value. How the template then renders the missing key is up to the chart. A template that wraps the probe in `with` or `if` leaves it out. A template that writes it unconditionally renders `livenessProbe: null`, which the API server reads as no probe.
- **An empty flow sequence**, `[]`, stating explicitly that there are no tolerations.

Values passed with `--set` on the command line follow Helm's own parsing rules, not YAML's; use `--set-string` when a value must stay a string. [The Helm manual](/docs/helm/) covers values precedence in full.

### A Compose File

Docker Compose reads `compose.yaml`. This one runs a web server and a small worker, sharing logging and restart settings through an anchor. Save it as `compose.yaml`:

```yaml
# Settings shared by every service, defined once.
x-defaults: &defaults
  restart: unless-stopped
  logging:
    driver: json-file
    options:
      max-size: "10m"
      max-file: "3"

services:
  web:
    <<: *defaults
    image: nginx:1.30.9-alpine
    ports:
      # Quoted: host:container pairs are strings.
      - "8080:80"
    environment:
      # ${VAR:-default} is filled in by Compose from the shell or .env.
      LOG_LEVEL: ${LOG_LEVEL:-info}
      FEATURE_CACHE: "on"
    healthcheck:
      test: ["CMD", "wget", "-q", "-O", "/dev/null", "http://127.0.0.1/"]
      interval: 30s
      timeout: 5s
      retries: 3
    volumes:
      - web-data:/usr/share/nginx/html

  worker:
    <<: *defaults
    image: bash:5.3.20-alpine3.25
    # $$ is a literal $, passed to bash instead of read by Compose.
    command: ["bash", "-c", "while true; do date -u; sleep 60 & wait $$!; done"]
    # Restart overrides the value merged in from *defaults.
    restart: on-failure

volumes:
  web-data:
```

The YAML features at work:

- **An extension field**, `x-defaults`, that Compose ignores, holding an **anchor**.
- **Merge keys**, `<<: *defaults`, copying `restart` and `logging` into each service. The `worker` service sets its own `restart`, which wins over the merged value.
- **Quoted port mappings**. Compose's own parser reads `8080:80` as a string either way, but a YAML 1.1 tool reading the same file turns an unquoted `22:22` into the number 1342, so quote every port pair.
- **Interpolation**, which is a Compose feature, not YAML: Compose replaces `${LOG_LEVEL:-info}` after parsing, and `$$` writes a literal dollar sign.
- **Flow sequences** for `healthcheck.test` and `command`, where each element is one argument to the program.
- **An empty mapping value**: `web-data:` with nothing after it is null, which Compose reads as "a named volume with default settings".

[The Docker manual](/docs/docker/) explains the services and volumes.

### Validate All Three

Run each check before you apply a file; together they catch syntax, risky values and schema errors.

Lint the three files with the `.yamllint` configuration from [Lint With yamllint](#lint-with-yamllint):

```console
$ yamllint --strict deployment.yaml values.yaml compose.yaml
```

Confirm that each file parses, and count its documents, with the same loader many tools use:

```console
$ python3 -c 'import sys, yaml; [print(f, len(list(yaml.safe_load_all(open(f))))) for f in sys.argv[1:]]' deployment.yaml values.yaml compose.yaml
deployment.yaml 3
values.yaml 1
compose.yaml 1
```

Parse the manifest and resolve its kinds against your current cluster without changing anything:

```console
$ kubectl apply --dry-run=client -f deployment.yaml
configmap/web-config created (dry run)
deployment.apps/web created (dry run)
service/web created (dry run)
```

Run the full field validation on the server; the `demo` namespace must exist:

```console
$ kubectl apply --dry-run=server -f deployment.yaml
```

Render the chart with your values file and read the result. `./web` is the chart directory, for example one made with `helm create web`. `helm template` runs locally and needs no cluster:

```console
$ helm template web ./web -f values.yaml
```

Then pipe the same render into a server dry run, which catches values the chart passed through with the wrong type:

```console
$ helm template web ./web -f values.yaml | kubectl apply --dry-run=server -n demo -f -
```

Validate the Compose file and print it with every anchor, merge and variable resolved. Run it in the directory that holds `compose.yaml`; it reads the file and needs no running containers:

```console
$ docker compose config
```

`docker compose config --quiet` prints nothing and only sets the exit status, which suits CI.

## Failure Modes and Fixes

### kubectl Says the Field Is Unknown

Symptom: `kubectl apply` fails with `strict decoding error: unknown field "spec.template.spec.containers[0].ports[0].resources"`, or prints `Warning: unknown field` and drops the setting.

Causes, most likely first: the field is indented under the wrong parent (here, `resources` sits two spaces too deep, inside a port); the field name has a typo or the wrong case (`imagePullpolicy`); or the field belongs to a newer API version than the cluster serves.

The path in the message shows where the server found the field. Compare it with where you meant it to be, and check the field's correct location:

```console
$ kubectl explain deployment.spec.template.spec.containers
```

Move the field to the right level, then confirm with `kubectl apply --dry-run=server -f <file>`. A client dry run does not catch this error.

### The API Cannot Unmarshal a Bool Into a String Field

Symptom: `json: cannot unmarshal bool into Go struct field ConfigMap.data of type string`, or the same message for an annotation, label or `env` value.

A plain `yes`, `no`, `on`, `off`, `true` or `false` was read as a boolean, and the field takes a string. The same happens with numbers: `value: 8080` in a Pod's `env` fails with `cannot unmarshal number into Go struct field EnvVar.spec.containers.env.value of type string`. The field name in the message, such as `ConfigMap.data` or `EnvVar.spec.containers.env.value`, tells you which part of the file to look at. yamllint's `truthy` rule finds the boolean cases. For numbers, read the values of that field. Quote the value:

```yaml
data:
  enabled: "yes"
```

Confirm the fix against the API server without saving anything:

```console
$ kubectl apply --dry-run=server -f <file>
```

### Mapping Values Are Not Allowed

Symptom: a parser stops with `mapping values are not allowed here` or, from `kubectl`, `mapping values are not allowed in this context`, with a line number.

There are two causes. In both, the line and column in the message point at the colon the parser rejected. Open that line to tell the causes apart:

- The colon is inside a value, for example the second colon in `command: echo note: done`. A plain value cannot contain `: `. Quote the value: `command: "echo note: done"`.
- The colon follows a key that is indented further than the line above, and that line already has a value, as `image` does here under `name: web`. The parser reads the deeper line as part of the value above it. Line the key up with its siblings.

```text
name: web
  image: nginx
```

Check the file in isolation:

```console
$ yamllint <file>
```

### Did Not Find Expected Key or Expected Block End

Symptom: a parser stops with `did not find expected key` (Go tools such as `kubectl` and Helm) or `expected <block end>, but found '<block mapping start>'` (PyYAML).

A line is indented one or more spaces off from its siblings, so the parser cannot tell which mapping or sequence it belongs to. The reported line is often the line **after** the mistake. Print the lines around it with their line numbers. Replace `<start>` and `<end>` with line numbers a few lines before and after the reported line:

```console
$ cat -n <file> | sed -n '<start>,<end>p'
```

Compare the indentation of each key with the keys at the same level. Fix the indentation as shown in [Fix Indentation Errors](#fix-indentation-errors), then run `yamllint <file>` to confirm the file parses.

### Found Character That Cannot Start Any Token

Symptom: `found character '\t' that cannot start any token`, or another character named in the message.

With `'\t'`, the file has a tab in its indentation. List the lines that contain a tab:

```console
$ grep -n "$(printf '\t')" <file>
```

Replace each tab with spaces. With another character, such as `@` or a backtick, a plain value starts with a reserved indicator; quote it.

### A Value Changed Type After a Tool Read It

Symptom: a version `1.10` arrives as `1.1`, a country code `NO` arrives as `false`, a port mapping `22:22` arrives as `1342`, or a postal code `01234` arrives as a number: 668 in a YAML 1.1 tool, which reads the leading zero as octal, or 1234 in a YAML 1.2 tool.

The value was unquoted, and the tool's schema turned it into a number or a boolean; the YAML 1.1 rules in [Know Which YAML Version Your Tool Speaks](#know-which-yaml-version-your-tool-speaks) produce most of these. Find the unquoted booleans and octal numbers with yamllint:

```console
$ yamllint -d '{extends: default, rules: {truthy: enable, octal-values: enable}}' <file>
```

yamllint does not flag numbers such as `1.10` or base-60 values such as `22:22`. To see every value as a YAML 1.1 parser reads it, load the file with PyYAML and print each document:

```console
$ python3 -c 'import sys, yaml; [print(d) for d in yaml.safe_load_all(open(sys.argv[1]))]' <file>
```

Any value printed without quotes, such as `False`, `493` or `1.1`, is not a string. Quote the value in the file. For values passed on the Helm command line, use `--set-string`.

### The API Rejects a File Mode

Symptom: `spec.volumes[0].configMap.defaultMode: Invalid value: 644: must be a number between 0 and 0777 (octal), both inclusive`, or a mounted file has permissions you did not set.

`kubectl` and Helm read `0644` as octal, which is 420. A tool that follows YAML 1.2, such as a generator script built on a YAML 1.2 library, reads the same text as the decimal 644 and writes that into the JSON or YAML it produces. JSON has no octal at all. Check the number the API stored:

```console
$ kubectl get pod <name> -o jsonpath='{.spec.volumes[*].configMap.defaultMode}'
```

Write modes as decimal integers: `420` for `0644`, `292` for `0444`, `493` for `0755`, `256` for `0400`.

### A Token or Script Has an Extra or Missing Newline

Symptom: a password or token from a Secret fails authentication although it looks right, a header built from a value has a line break in it, or a script or certificate from a ConfigMap is missing its last newline.

A literal block (`|`) with no chomping indicator ends the value with one newline, and the program uses that newline as part of the token. The opposite case is `|-`, which strips the final newline that some files need. Print the value as a JSON string, so that a trailing newline shows as `\n`:

```console
$ yq -o=json '.stringData.token' <file>
```

Output such as `"s3cr3t-value\n"` shows that the value ends with a newline.

Use `|-` for tokens, passwords and one-line values, or write them as a quoted string. Keep `|` for files that end with a newline. [Write Multi-Line Strings](#write-multi-line-strings) explains the chomping indicators.

### `yamllint` Fails on Helm Templates

Symptom: yamllint reports `too many spaces inside braces` and syntax errors on every file under a chart's `templates/` directory.

Helm templates are Go templates that produce YAML; they are not YAML until rendered. Exclude them with an `ignore` entry in `.yamllint`, as the configuration in [Lint With yamllint](#lint-with-yamllint) does, and lint the rendered output instead:

```console
$ helm template web ./web -f values.yaml | yamllint -
```

### A Merge Key Does Nothing or Fails

Symptom: a `<<: *defaults` line is rejected, or the merged keys are missing and a literal `<<` key appears in the parsed data.

The tool follows YAML 1.2 strictly and does not support merge keys. First confirm that the file itself is correct by expanding it with `yq`:

```console
$ yq 'explode(.)' <file>
```

If the output shows the merged keys in place, the file is correct and the tool is the problem. Check the tool against the table in [Reuse Nodes With Anchors, Aliases and Merge Keys](#reuse-nodes-with-anchors-aliases-and-merge-keys). Replace the merge with plain aliases of whole nodes, or with the tool's own reuse mechanism, such as reusable workflows in GitHub Actions.

### A Setting Is Silently Ignored

Symptom: a manifest applies cleanly, but one setting has no effect, for example the first of two `env` blocks.

A key appears twice in one mapping, and the parser kept the last value. Find duplicates:

```console
$ yamllint -d '{rules: {key-duplicates: enable}}' <file>
```

Merge the two blocks into one.

### Python Says Expected a Single Document in the Stream

Symptom: a Python script fails with `yaml.composer.ComposerError: expected a single document in the stream` and `but found another document`.

The file holds several documents separated by `---`, and the script calls `yaml.safe_load`, which accepts only one. Count the documents with the loader that accepts several:

```console
$ python3 -c 'import sys, yaml; print(len(list(yaml.safe_load_all(open(sys.argv[1])))))' <file>
```

Change the script to call `yaml.safe_load_all`, which returns one result per document, as shown in [Put Several Documents in One File](#put-several-documents-in-one-file).

## Quick Reference

| Task | Syntax or command |
| --- | --- |
| Force a string | `"1.10"`, `'yes'`, `!!str 8080` |
| Keep line breaks | `key: \|` |
| Fold lines into one | `key: >` |
| No trailing newline | `\|-` or `>-` |
| Keep all trailing newlines | `\|+` |
| Empty list, empty map | `[]`, `{}` |
| Null | `null`, `~`, or nothing after the colon |
| Define and reuse a node | `&name` then `*name` |
| Merge a mapping | `<<: *name` (not YAML 1.2; check the tool) |
| Several documents | `---` between them |
| Literal `$` in Compose | `$$` |
| Lint | `yamllint --strict .` |
| Parse and print each document as YAML 1.1 reads it | `python3 -c 'import sys, yaml; [print(d) for d in yaml.safe_load_all(open(sys.argv[1]))]' <file>` |
| Show a trailing newline in a value | `yq -o=json '.<path>' <file>` |
| Expand anchors and merges | `yq 'explode(.)' <file>` |
| Kubernetes parse check | `kubectl apply --dry-run=client -f <file>` |
| Kubernetes field validation | `kubectl apply --dry-run=server -f <file>` |
| Kubernetes validation without a cluster | `kubeconform -strict -kubernetes-version <kubernetes-version> <file>` |
| Render a chart | `helm template <release> <chart> -f values.yaml` |
| Resolve a Compose file | `docker compose config` |

| Value | YAML 1.1 | YAML 1.2 |
| --- | --- | --- |
| `yes`, `on`, `NO` | Boolean | String |
| `0755` | 493 | 755 |
| `0o755` | String | 493 |
| `22:22` | 1342 | String |
| `1.10` | 1.1 | 1.1 |

## Sources

- [YAML 1.2.2 specification](https://yaml.org/spec/1.2.2/): structure, indentation and the tab rule, scalar styles and escapes, block scalars with chomping and indentation indicators, anchors and aliases, documents and directives, tags, and the core schema patterns.
- [YAML 1.1 specification](https://yaml.org/spec/1.1/) and [merge key type](https://yaml.org/type/merge.html): the 1.1 boolean, octal and base-60 rules and the `<<` merge key.
- [yamllint documentation](https://yamllint.readthedocs.io/): installation, configuration, presets, output formats and the `truthy`, `octal-values`, `key-duplicates`, `indentation` and `anchors` rules.
- [yamllint 1.38.0 on PyPI](https://pypi.org/project/yamllint/): the release and its date.
- [PyYAML documentation](https://pyyaml.org/wiki/PyYAMLDocumentation): `safe_load`, `safe_load_all`, and the YAML 1.1 resolver.
- [go-yaml](https://github.com/yaml/go-yaml): the Go YAML library's YAML 1.2 support and the 1.1 behaviors it keeps.
- [Kubernetes: declarative management with kubectl](https://kubernetes.io/docs/tasks/manage-kubernetes-objects/declarative-config/) and [`kubectl apply` reference](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_apply/): `--dry-run` modes and field validation.
- [kubeconform](https://github.com/yannh/kubeconform): manifest validation without a cluster, `-strict`, `-kubernetes-version` (default `master`), the default schema download and local `-schema-location` paths.
- [Externally managed environments](https://packaging.python.org/en/latest/specifications/externally-managed-environments/): why distributions refuse `pip install` outside a virtual environment.
- [Helm values files](https://helm.sh/docs/chart_template_guide/values_files/) and [Helm charts: schema files](https://helm.sh/docs/topics/charts/#schema-files): values merging, deleting a default with `null`, and `values.schema.json`.
- [Compose file reference: fragments](https://docs.docker.com/reference/compose-file/fragments/), [extensions](https://docs.docker.com/reference/compose-file/extension/) and [interpolation](https://docs.docker.com/reference/compose-file/interpolation/): anchors and merge keys in Compose, `x-` fields, and `$$`.
- [GitHub Actions: YAML anchors and aliases](https://docs.github.com/en/actions/reference/workflows-and-actions/reusing-workflow-configurations): anchor support in workflows, added in September 2025.
