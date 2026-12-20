---
title: "jq and yq Field Manual"
description: "Query and reshape JSON with jq and edit YAML in place with yq: the filter language, output modes, twenty expressions for kubectl output, and safe multi-document manifest edits."
sidebar:
  label: "jq and yq"
  order: 116
---

Download the [jq and yq PDF](/field-manuals/jq_yq.pdf) for offline use, the [EPUB](/field-manuals/epub/jq_yq.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#jq-and-yq-field-manual).

## About This Manual

This manual covers jq, the command-line JSON processor, and yq, its YAML counterpart: the filter language, raw and compact output, passing shell variables in safely, reading many inputs at once or in pieces, twenty expressions for `kubectl` output, and editing Kubernetes manifests in place without damaging the rest of the file. It is for an engineer who reads API responses and manifests in a terminal every day. You need a shell ([the Shell and Coreutils manual](/docs/shell_coreutils/)); the `kubectl` examples assume [the Kubernetes manual](/docs/kubernetes/). The YAML language itself belongs to [the YAML manual](/docs/yaml/), and regular expressions to [the Regex manual](/docs/regex/).

Every filter and flag was checked on 2026-12-09 against the jq 1.8 manual, the yq documentation and both projects' release notes. The manual covers **jq 1.8.2**, released 2026-06-20, and **yq v4.54.3**, the Go program by Mike Farah, released 2026-11-09. To pull fields out of `kubectl` output, start at [Twenty Expressions for kubectl Output](#twenty-expressions-for-kubectl-output). To change a manifest file, start at [Editing Multi-Document Manifests Safely](#editing-multi-document-manifests-safely). If a command fails now, go to [Failure Modes and Fixes](#failure-modes-and-fixes).

## jq and yq Core Concepts

Most platform tools speak JSON (JavaScript Object Notation), a text format built from objects (`{"name": "web"}`) and arrays (`[1, 2, 3]`). The Kubernetes API (application programming interface), cloud command-line tools, HTTP web services and structured logs all return it. Reading that JSON by eye, or slicing it with `grep` and `cut`, breaks as soon as the structure changes. jq parses the JSON and lets you ask for exactly the part you want.

A jq program is a **filter**: it takes one JSON value in and produces zero or more JSON values out. Filters chain with `|`, the same way shell commands chain with pipes. Here the filter `.replicas` reads one field:

```console
$ echo '{"name":"web","replicas":3}' | jq '.replicas'
3
```

The few ideas the rest of the manual depends on:

- `.` is the **identity** filter: its output is its input. `jq '.'` pretty-prints JSON, which means it prints the input indented, one field per line.
- `.name` reads a field from an object, and `.items[0]` reads an element from an array.
- `.["app.kubernetes.io/name"]` reads a field whose key holds dots, hyphens or slashes. jq reads those characters as operators in the short `.name` form, so such keys need the quoted form.
- `.items[]` **iterates**: it outputs every element of the array as a separate value, and the next filter in the pipe runs once per element.
- `[ ... ]` collects every output of the filter inside it back into one array, and `{name: .metadata.name}` builds a new object.

The figure shows those ideas working together on `kubectl` output: one value goes in, `.items[]` splits it, the next filter runs once per pod, and the brackets gather the results.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/jq_yq-light.svg" alt="How jq runs the filter [.items[] | .metadata.name] on kubectl get pods -o json. 1: one JSON value comes in, an object whose items array holds three pods. 2: .items[] iterates, sending each pod on as a separate value, so the filter after the pipe, .metadata.name, runs three times, once per pod, and outputs web-a, web-b and web-c. 3: the square brackets around the whole filter collect those three outputs back into one array, [&quot;web-a&quot;,&quot;web-b&quot;,&quot;web-c&quot;]. Without the brackets jq prints the three names as three separate values." width="760" height="373" loading="lazy" />
  <img class="fig-d" src="/diagrams/jq_yq-dark.svg" alt="" aria-hidden="true" width="760" height="373" loading="lazy" />
  <figcaption>One input value becomes three after .items[], and every filter after the pipe runs once for each of them. The outer brackets turn the three outputs back into a single array.</figcaption>
</figure>

yq provides jq-like operators for YAML, the indentation-based format of Kubernetes manifests, Helm values files ([the Helm manual](/docs/helm/)) and continuous integration (CI) pipeline definitions. Its syntax and features differ from jq in places this manual points out. When it edits a file, it tries to preserve comments and formatting, which matters when a person maintains that file, but it cannot preserve every layout, so review the diff after an in-place edit.

"yq" names two different programs. This manual covers the Go program from `github.com/mikefarah/yq`, a single binary that reads YAML, JSON, XML, TOML and more. The other is a Python wrapper from `github.com/kislyuk/yq` that converts YAML to JSON and runs the real `jq` on it. Their flags differ, and scripts written for one fail on the other. [Install Both Tools](#install-both-tools) shows how to tell them apart.

## Install Both Tools

Both tools are single programs with no service to run. Install jq from your operating system's packages. Install yq from Homebrew, Go or its own releases, because the Debian and Ubuntu package named `yq` is the other program.

jq is packaged on every common system. Install it on Debian or Ubuntu:

```console
$ sudo apt install jq
```

Install it on Fedora, Red Hat Enterprise Linux (RHEL) or a derivative:

```console
$ sudo dnf install jq
```

Install it on macOS with Homebrew:

```console
$ brew install jq
```

Check the installed version:

```console
$ jq --version
jq-1.8.2
```

Distribution packages often carry an older jq with security fixes copied in from newer releases, such as 1.7.1 on Debian 13. Upgrading to 1.8 changes a few behaviors you may meet in old scripts: `ltrimstr` and `rtrimstr` now raise an error on non-string input, `tonumber` rejects leading and trailing whitespace, and `limit` with a negative count is an error. The [jq releases page](https://github.com/jqlang/jq/releases) has signed static binaries when you need the current version.

Install yq with Homebrew on macOS or Linux:

```console
$ brew install yq
```

Install it with Go. The binary lands in `$(go env GOPATH)/bin`, usually `~/go/bin`, which must be on your `PATH`:

```console
$ go install github.com/mikefarah/yq/v4@latest
```

Do not install yq with `apt` on Debian or Ubuntu. The Debian `yq` package is the Python wrapper, not the Go program this manual covers. Download the Go binary from the [yq releases page](https://github.com/mikefarah/yq/releases) instead. Each release has one file per platform, such as `yq_linux_amd64` and `yq_linux_arm64`. Download a pinned version for a 64-bit x86 Linux host:

```console
$ sudo curl -fsSLo /usr/local/bin/yq https://github.com/mikefarah/yq/releases/download/v4.54.3/yq_linux_amd64
```

Make the downloaded file executable:

```console
$ sudo chmod +x /usr/local/bin/yq
```

Check which yq you have. The Go program prints its project URL:

```console
$ yq --version
yq (https://github.com/mikefarah/yq/) version v4.54.3
```

The Python wrapper prints `yq` and a version number with no URL.

## Select, Sort and Group Values

With jq installed, the next step is the few built-in filters that do most of the work in real queries: keeping matching values, changing every element, sorting, grouping and filling in defaults. Each example runs on a short inline document so you can see the output.

`select(condition)` passes a value through only when the condition is true, and drops it otherwise. It is the filter you use most:

```console
$ echo '[{"n":"a","up":true},{"n":"b","up":false}]' | jq -c '.[] | select(.up)'
{"n":"a","up":true}
```

`map(f)` applies a filter to every element of an array and returns an array. It is shorthand for `[.[] | f]`:

```console
$ echo '[1,2,3]' | jq -c 'map(. + 1)'
[2,3,4]
```

`map(select(...))` filters an array down to the matching elements and keeps the result an array, which is the form you want before `length` or `sort_by`:

```console
$ echo '[{"n":"a","up":true},{"n":"b","up":false}]' | jq 'map(select(.up)) | length'
1
```

`sort_by(f)` orders an array by the value of a filter applied to each element. Add `reverse` for descending order:

```console
$ echo '[{"n":"b","t":2},{"n":"a","t":1}]' | jq -c 'sort_by(.t) | map(.n)'
["a","b"]
```

`group_by(f)` splits an array into arrays of elements that share a key, sorted by that key:

```console
$ echo '[{"n":"b","v":1},{"n":"a","v":2},{"n":"b","v":3}]' | jq -c 'group_by(.n)'
[[{"n":"a","v":2}],[{"n":"b","v":1},{"n":"b","v":3}]]
```

`unique_by(f)` keeps one element per key, the first of each group, sorted by key:

```console
$ echo '[{"n":"b","v":1},{"n":"a","v":2},{"n":"b","v":3}]' | jq -c 'unique_by(.n)'
[{"n":"a","v":2},{"n":"b","v":1}]
```

`any(generator; condition)` is true when at least one output of the generator meets the condition. Use it instead of `select` over an inner array, which emits the outer value once per match. On the input below, `select(.c[].lim == null)` outputs the whole object twice, one copy for each matching element, while `any` gives one answer:

```console
$ echo '{"c":[{"lim":null},{"lim":null}]}' | jq 'any(.c[]; .lim == null)'
true
```

`to_entries` turns an object into an array of `{key, value}` pairs so you can filter on keys; `from_entries` turns it back:

```console
$ echo '{"a":1,"b":2}' | jq -c 'to_entries | map(select(.value > 1)) | from_entries'
{"b":2}
```

`a // b`, the **alternative** operator, outputs `a` unless it is `null` or `false`, and `b` otherwise. Use it for defaults:

```console
$ echo '{"name":"web"}' | jq -r '.owner // "unowned"'
unowned
```

`has(key)` tells a missing key from a key whose value is `null`, which `//` cannot:

```console
$ echo '{"a":null}' | jq 'has("a")'
true
```

jq also has regular expression functions (`test`, `capture`, `sub`, `gsub`). [The Regex manual](/docs/regex/#jq-regex-functions) covers them and the regex flavor they use.

## Choose an Output Mode

Once a filter finds the right values, the output mode decides whether the next command can use them. By default jq prints every result as indented JSON, so a string keeps its quotes. Choose the output mode for where the result goes next.

`-r` (`--raw-output`) prints strings without quotes, which is what you want when the result goes into a shell variable or another command:

```console
$ echo '{"name":"web"}' | jq -r '.name'
web
```

`-c` (`--compact-output`) prints each result on one line, ready for `grep`, `wc -l` or a log pipeline:

```console
$ echo '{"a":{"b":1}}' | jq -c '.'
{"a":{"b":1}}
```

`-S` (`--sort-keys`) prints the keys of every object in sorted order. Two JSON files with the same content but a different key order then print the same, so `diff` shows only real changes:

```console
$ diff <(jq -S '.' before.json) <(jq -S '.' after.json)
```

The `<( ... )` form is Bash and zsh process substitution: it passes each command's output to `diff` as if it were a file.

`@tsv` and `@csv` turn an array into one tab-separated or comma-separated line. Combine them with `-r`:

```console
$ echo '[{"n":"web","p":"Running"},{"n":"db","p":"Pending"}]' | jq -r '.[] | [.n, .p] | @tsv'
web	Running
db	Pending
```

`-e` (`--exit-status`) sets the exit code from the last output: 0 when it was neither `false` nor `null`, 1 when it was `false` or `null`, and 4 when there was no output at all. Use it to make a JSON condition gate a script:

```console
$ echo '{"ready":true}' | jq -e '.ready' > /dev/null && echo deploy
deploy
```

## Passing Shell Variables Into a Filter

Scripts often need a filter that uses a value from the shell, such as a namespace or a replica count. Never paste a shell variable into a jq filter by building the filter string in the shell. A value containing a quote breaks the filter, and a value written by an attacker can change what the filter does. Pass values in as jq variables instead.

`--arg name value` binds the jq variable `$name` to a string. Set a shell variable first:

```console
$ NS=prod
```

Pass it to jq with `--arg`, and use `$ns` inside the filter:

```console
$ echo '{"items":[{"ns":"prod","n":"a"},{"ns":"dev","n":"b"}]}' | jq -r --arg ns "$NS" '.items[] | select(.ns == $ns) | .n'
a
```

`--argjson name value` binds `$name` to a parsed JSON value, so a number stays a number:

```console
$ echo '{}' | jq -c --argjson n 5 '.replicas = $n'
{"replicas":5}
```

`$ENV.NAME` reads an environment variable directly, without a flag. The variable must be exported or set on the same command line:

```console
$ NS=prod jq -rn '$ENV.NS'
prod
```

yq has no `--arg` flag. It reads environment variables instead, as [Pass a Shell Value to yq](#pass-a-shell-value-to-yq) shows.

## Several Inputs, Slurp and Streaming

The examples so far read one JSON value. Logs and exports often hold many, and some files are too large to load at once. jq runs your filter once for each JSON value in its input, and it reads files named on the command line one after another. That default handles newline-delimited JSON logs (one JSON object per line) with no extra flags.

`-s` (`--slurp`) reads every input value into one array and runs the filter once on that array. Use it when the answer depends on all records together, such as a count or a total:

```console
$ printf '{"id":1}\n{"id":2}\n' | jq -s 'length'
2
```

`-n` (`--null-input`) runs the filter once with `null` as input and lets you pull input values yourself with `input` and `inputs`. `reduce inputs as $r (0; . + $r.ms)` starts a total at `0` and adds the `ms` field of each record `$r` as jq reads it. It never holds the whole log in memory the way `-s` does:

```console
$ printf '{"ms":3}\n{"ms":41}\n' | jq -n 'reduce inputs as $r (0; . + $r.ms)'
44
```

To compare two files, such as an old and a new export, bind each file to its own variable with `--slurpfile`. Each variable holds an array of every value in that file. Here `old.json` holds the records `{"id":1}` and `{"id":2}`, one per line, and `new.json` holds `{"id":2}` and `{"id":3}`. The filter prints the IDs that are new:

```console
$ jq -n --slurpfile old old.json --slurpfile new new.json '($new | map(.id)) - ($old | map(.id))'
[
  3
]
```

If a file holds one JSON array instead of one record per line, the variable is an array that holds that array. Add `[0]`, as in `$new[0] | map(.id)`, to reach the records.

`input_filename` gives the name of the file the current value came from, for when you read several files in one run.

A file too large to parse into memory needs `--stream`. It emits one `[path, value]` event for each single value (a string, number, boolean or `null`) as it reads, instead of building the whole document. `fromstream` rebuilds whole values from those events. `truncate_stream` first removes leading elements from each path, and the number before it says how many: `2` removes `"items"` and the array index, so each item comes out as a value of its own. This command prints the name of every item in a large `{"items":[...]}` export while holding only one item in memory at a time:

```console
$ jq -cn --stream 'fromstream(2 | truncate_stream(inputs | select(.[0][0] == "items"))) | .metadata.name' huge-export.json
```

Streaming filters are slower and harder to write. Use `--stream` only when a normal filter runs out of memory.

## Shape Results for People and Scripts

Most API work ends with a line someone reads or a value the next command uses. The examples in this section and the next run on `repos.json`, a small array shaped like the output of a code-hosting API. Create it first:

```console
$ cat > repos.json <<'EOF'
[{"name":"web-api","id":101,"state":"open","owner":"team-a","size":120,"created_at":"2026-12-01T10:00:00Z"},
 {"name":"web-ui","id":102,"state":"closed","owner":"team-b","size":80,"created_at":"2026-12-10T08:30:00Z"},
 {"name":"db-tools","id":103,"state":"open","owner":"team-a","size":300,"created_at":"2026-11-20T12:00:00Z"}]
EOF
```

String interpolation, `"\(expression)"`, puts values inside a string. Print one readable line per record:

```console
$ jq -r '.[] | "\(.name): \(.id)"' repos.json
web-api: 101
web-ui: 102
db-tools: 103
```

Count the records that match a condition. Collect the matches into an array with `[...]`, then take its `length`:

```console
$ jq '[.[] | select(.state == "open")] | length' repos.json
2
```

Write CSV for a spreadsheet. `@csv` quotes strings and leaves numbers bare:

```console
$ jq -r '.[] | [.name, .id, .state] | @csv' repos.json
"web-api",101,"open"
"web-ui",102,"closed"
"db-tools",103,"open"
```

Join values into one line with a separator of your choice:

```console
$ jq -r '[.[].name] | join(",")' repos.json
web-api,web-ui,db-tools
```

`join` turns numbers and booleans into text, but it turns `null` into an empty string, so a missing field vanishes from the line without a trace. Convert every element with `map(tostring)` first, and a missing field prints as `null`:

```console
$ jq -r '.[] | [.id, .state, .name] | map(tostring) | join(" ")' repos.json
101 open web-api
102 closed web-ui
103 open db-tools
```

Select by the start of a string with `startswith`, or by a regular expression with `test`:

```console
$ jq -r '.[] | select(.name | startswith("web-")) | .name' repos.json
web-api
web-ui
```

Count records per value of a field. `group_by` makes one array per owner, and each group becomes an object with the owner and the size of the group:

```console
$ jq -c 'group_by(.owner) | map({owner: .[0].owner, count: length})' repos.json
[{"owner":"team-a","count":2},{"owner":"team-b","count":1}]
```

Find the largest record by a field:

```console
$ jq -c 'max_by(.size) | {name, size}' repos.json
{"name":"db-tools","size":300}
```

Add up a field across every record. `add` sums an array of numbers:

```console
$ jq '[.[].size] | add' repos.json
500
```

List the distinct values of a field, sorted:

```console
$ jq -c '[.[].owner] | unique' repos.json
["team-a","team-b"]
```

Turn an array into a lookup object keyed by one field. `{(.name): .id}` uses a computed key, and `add` merges the small objects into one:

```console
$ jq -c 'map({(.name): .id}) | add' repos.json
{"web-api":101,"web-ui":102,"db-tools":103}
```

Keep the records created in the last 14 days. `fromdateiso8601` turns a timestamp such as `2026-12-01T10:00:00Z` into seconds since the epoch, and `now` is the current time in the same unit. It accepts timestamps without fractional seconds:

```console
$ jq -r '.[] | select(.created_at | fromdateiso8601 > (now - 14 * 86400)) | .name' repos.json
```

Keep only the keys of an object that start with a prefix. `with_entries(f)` runs `f` on the `{key, value}` pairs and rebuilds the object:

```console
$ echo '{"APP_PORT":"80","HOME":"/root","APP_ENV":"prod"}' | jq -c 'with_entries(select(.key | startswith("APP_")))'
{"APP_PORT":"80","APP_ENV":"prod"}
```

Remove a known prefix from a string:

```console
$ echo '{"ref":"refs/heads/main"}' | jq -r '.ref | ltrimstr("refs/heads/")'
main
```

Print every scalar path in a document as a dotted string, which makes an unfamiliar response readable and gives you the exact path to put in a filter:

```console
$ echo '{"a":{"b":[{"c":1},{"d":"x"}]}}' | jq -r 'paths(scalars) | map(tostring) | join(".")'
a.b.0.c
a.b.1.d
```

`-R` (`--raw-input`) reads lines of text instead of JSON. With `-n`, `[inputs]` collects every line into a JSON array, which turns a plain list of host names into data a tool can read:

```console
$ printf 'web-1\nweb-2\n' | jq -R -n -c '[inputs]'
["web-1","web-2"]
```

## Build, Change and Merge JSON

The other half of API work is writing JSON: a request body, a settings file with one value changed, or two files merged into one. jq builds the JSON for you, so quotes and special characters in your values are escaped correctly.

Build a request body from shell values. `-n` starts from nothing, `--arg` passes a string and `--argjson` passes a number. A value with quotes in it comes out escaped, which hand-written JSON in a shell string gets wrong:

```console
$ jq -n -c --arg name 'web "blue"' --argjson port 8080 '{name: $name, port: $port}'
{"name":"web \"blue\"","port":8080}
```

Send that body with `curl` by piping it in: `jq -n ... | curl --json @- https://api.example.com/v1/items`, where `@-` reads the body from standard input.

Put a whole file into a string field. `--rawfile` reads the file as text, newlines and quotes included:

```console
$ jq -n --rawfile body notes.md '{title: "Release notes", body: $body}'
```

Change elements of an array that match a condition and leave the rest as they are. `|=` updates the value on its left with the filter on its right, and `if ... then ... else . end` keeps the elements that do not match unchanged:

```console
$ jq '.items |= map(if .name == "web" then .replicas = 3 else . end)' config.json
```

Delete fields you do not want to keep or compare, such as the server-managed fields of a Kubernetes object:

```console
$ kubectl get deployment <name> -n <ns> -o json | jq 'del(.metadata.managedFields, .metadata.uid, .status)'
```

Delete a key at every depth of a document. `..` visits every value, and the `?` skips values that are not objects:

```console
$ echo '{"id":1,"a":{"id":2,"b":[{"id":3,"k":"v"}]}}' | jq -c 'del(.. | .id?)'
{"a":{"b":[{"k":"v"}]}}
```

Add or replace top-level keys. `+` merges two objects, and keys from the right side win:

```console
$ jq '. + {"enabled": true}' settings.json
```

Deep-merge two files, so nested keys from the second file replace those in the first and the other nested keys stay. `-s` reads both files into one array, and `*` merges objects recursively. Arrays are replaced, not combined:

```console
$ jq -s '.[0] * .[1]' base.json override.json
```

jq has no in-place flag, and `jq ... settings.json > settings.json` empties the file before jq reads it, because the shell truncates the output file first. Write to a temporary file and move it over the original only when jq succeeds. Keep a copy first, because `mv` replaces `settings.json`:

```console
$ cp settings.json settings.json.bak
```

Then make the edit:

```console
$ jq '.log_level = "debug"' settings.json > settings.json.tmp && mv settings.json.tmp settings.json
```

Compare two documents while ignoring a field that always differs, such as a timestamp:

```console
$ diff <(jq -S 'del(.updated)' old.json) <(jq -S 'del(.updated)' new.json)
```

Decode a base64 field. Some APIs, such as GitHub's contents endpoint, wrap the encoded text with newlines; remove them first so the decoder sees one unbroken string:

```console
$ jq -r '.content | gsub("\n"; "") | @base64d' file-response.json
```

Fail a script when a list is empty. `-e` sets the exit status from the result, so `false` exits 1:

```console
$ jq -e '.items | length > 0' response.json > /dev/null
```

## Twenty Expressions for kubectl Output

The filters above combine into answers to everyday cluster questions. These expressions run against `kubectl get <resource> -o json`, which returns one list object with the results in its `.items` array. Replace `<ns>` with a namespace and `<name>` with an object name. Each expression only reads from the cluster.

1\. Every pod name in a namespace:

```console
$ kubectl get pods -n <ns> -o json | jq -r '.items[].metadata.name'
```

2\. Pods that are not `Running`, the first question in an incident:

```console
$ kubectl get pods -n <ns> -o json | jq -c '.items[] | select(.status.phase != "Running") | {name: .metadata.name, phase: .status.phase}'
```

3\. Regular-container images in the cluster, deduplicated. Init and ephemeral containers live under `.spec.initContainers` and `.spec.ephemeralContainers`; add them for a full inventory:

```console
$ kubectl get pods -A -o json | jq -r '[.items[].spec.containers[].image] | unique[]'
```

4\. Pods with at least one container that has no resource limits, each pod listed once:

```console
$ kubectl get pods -A -o json | jq -r '.items[] | select(any(.spec.containers[]; .resources.limits == null)) | "\(.metadata.namespace)/\(.metadata.name)"'
```

5\. Pods whose containers have restarted more than five times in total:

```console
$ kubectl get pods -A -o json | jq -c '[.items[] | {name: .metadata.name, restarts: ([.status.containerStatuses[]?.restartCount] | add // 0)}] | map(select(.restarts > 5))'
```

6\. Node names with their `Ready` status:

```console
$ kubectl get nodes -o json | jq -r '.items[] | [.metadata.name, (.status.conditions[] | select(.type == "Ready") | .status)] | @tsv'
```

7\. The five newest pods by creation time:

```console
$ kubectl get pods -n <ns> -o json | jq -r '.items | sort_by(.metadata.creationTimestamp) | reverse | .[0:5][] | .metadata.name'
```

8\. Pod count per `app` label value:

```console
$ kubectl get pods -A -o json | jq -r '.items[] | .metadata.labels.app // "unlabeled"' | sort | uniq -c
```

9\. Warning events only:

```console
$ kubectl get events -n <ns> -o json | jq -c '.items[] | select(.type == "Warning") | {reason, message}'
```

10\. Persistent volume claims stuck in `Pending`:

```console
$ kubectl get pvc -A -o json | jq -r '.items[] | select(.status.phase == "Pending") | "\(.metadata.namespace)/\(.metadata.name)"'
```

11\. A Deployment's pod template on its own, to save before and after a change and compare with `diff` (see `-S` in [Choose an Output Mode](#choose-an-output-mode)):

```console
$ kubectl get deployment <name> -n <ns> -o json | jq '.spec.template.spec' > before.json
```

12\. Names of Secrets that a pod's regular containers reference through `envFrom` or `env`, and that its volumes mount directly, without printing any secret value. Init containers, projected volumes and `imagePullSecrets` are other reference forms this filter does not cover:

```console
$ kubectl get pod <name> -n <ns> -o json | jq -c '[(.spec.containers[] | .envFrom[]?.secretRef.name, .env[]?.valueFrom.secretKeyRef.name), .spec.volumes[]?.secret.secretName] | map(values) | unique'
```

13\. Service accounts and whether each mounts its API token automatically:

```console
$ kubectl get serviceaccounts -n <ns> -o json | jq -c '.items[] | {name: .metadata.name, automount: .automountServiceAccountToken}'
```

14\. Sum of regular-container CPU requests in millicores (thousandths of a CPU core), converting whole-core values such as `"1"` to `1000`. The scheduler's accounting also counts init containers and pod overhead, so this sum is not a scheduling total:

```console
$ kubectl get pods -n <ns> -o json | jq '[.items[].spec.containers[].resources.requests.cpu | values | if endswith("m") then rtrimstr("m") | tonumber else tonumber * 1000 end] | add'
```

15\. Labels of one object as `key=value` lines:

```console
$ kubectl get deployment <name> -n <ns> -o json | jq -r '.metadata.labels | to_entries[] | "\(.key)=\(.value)"'
```

16\. Validate a JSON file. jq exits 0 on valid JSON and 5 with a parse error otherwise:

```console
$ jq empty response.json
```

17\. Minify JSON for storage or transport:

```console
$ jq -c '.' config.json > config.min.json
```

18\. Keep only the fields you need from a large API response:

```console
$ curl -s https://api.example.com/v1/status | jq '{status, uptime: .uptime_seconds, version: .build.version}'
```

19\. Every field path in a document, to discover the structure of an unfamiliar response:

```console
$ kubectl get pod <name> -n <ns> -o json | jq -c 'paths(scalars)' | head -40
```

20\. Fail a CI step unless a Deployment has finished rolling out. `kubectl rollout status` waits for the rollout and exits non-zero if it does not complete in time, so prefer it in CI:

```console
$ kubectl rollout status deployment/<name> -n <ns> --timeout=120s
```

To test the same condition with jq, for example on saved JSON, check that the controller has observed the current spec (`observedGeneration` equals `generation`) and that the total, updated and available counts equal the desired `.spec.replicas`. The API omits a count that is zero, so `// 0` supplies it. `-e` makes jq exit 1 when the result is `false`:

```console
$ kubectl get deployment <name> -n <ns> -o json | jq -e '.spec.replicas as $want | .metadata.generation == .status.observedGeneration and ([.status.replicas, .status.updatedReplicas, .status.availableReplicas] | map(. // 0) | all(. == $want))' > /dev/null
```

## Following Paginated API Responses

Outside Kubernetes, many APIs return results a page at a time with a token for the next page. jq cannot make HTTP requests, so the loop lives in the shell and jq extracts the token. The API URL and field names here are placeholders; check your API's documentation for its own. Save the script as a file, such as `list-items.sh`, and run it with `sh list-items.sh`:

```sh
#!/bin/sh
# Print every item from a paginated API, one JSON object per line.
# Exit non-zero on an HTTP error or a response without an items array.
token=""
while :; do
  page=$(curl -fsS "https://api.example.com/v1/items?pageToken=${token}") || exit 1
  printf '%s\n' "$page" | jq -e '.items | type == "array"' > /dev/null || {
    echo "unexpected response shape" >&2
    exit 1
  }
  printf '%s\n' "$page" | jq -c '.items[]' || exit 1
  token=$(printf '%s\n' "$page" | jq -r '.nextPageToken // empty') || exit 1
  if [ -z "$token" ]; then
    break
  fi
done
```

The script checks every step, because an unchecked failure looks like the end of the data. `curl -fsS` (`--fail --silent --show-error`) returns a non-zero status on an HTTP error, and the `|| exit 1` stops the script on it. Without that check, an error object with no `nextPageToken` ends the loop as if the last page had arrived. The shape check rejects a response that parses as JSON but holds no `items` array, and each jq call stops the script if it fails. `// empty` turns a missing or `null` token into no output at all, so `token` is empty on the last page and the loop ends. If the token can contain `+`, `/` or `=`, as base64 tokens do, change the token filter to `.nextPageToken // empty | @uri`. `@uri` percent-encodes the token so the server reads it back unchanged.

## Reading and Editing YAML With yq

The rest of the manual moves from reading JSON to changing YAML files. yq uses jq-like filters on YAML files. With no subcommand it runs `eval`: it applies your filter to each document of each file in turn and prints the result. `-i` (`--inplace`) writes the result back to the file instead. The examples in this section edit `deployment.yaml`, a file that holds one Deployment and nothing else. For a file that holds several objects, read [Editing Multi-Document Manifests Safely](#editing-multi-document-manifests-safely) first.

Read one field:

```console
$ yq '.spec.replicas' deployment.yaml
```

Set one field in place. yq tries to keep comments and formatting elsewhere in the file; check the result with `git diff`:

```console
$ yq -i '.spec.replicas = 3' deployment.yaml
```

Append an element to a list:

```console
$ yq -i '.spec.template.spec.containers[0].env += [{"name": "LOG_LEVEL", "value": "debug"}]' deployment.yaml
```

Delete a key:

```console
$ yq -i 'del(.metadata.annotations)' deployment.yaml
```

Update only the elements that match a condition. Wrap the left side of the assignment in parentheses so the assignment targets the selected nodes rather than replacing the whole document:

```console
$ yq -i '(.spec.template.spec.containers[] | select(.name == "app") | .image) = "registry.example.com/app:2.4.1"' deployment.yaml
```

Read a key that holds dots or slashes, such as a Kubernetes recommended label, with the quoted form:

```console
$ yq '.metadata.labels["app.kubernetes.io/name"]' deployment.yaml
```

Since v4.54.3, `-i` refuses to edit a read-only file, and when the path is a symbolic link it replaces the link with a regular file instead of editing the file the link points to. Edit the link's target directly when you need the link to stay.

### Pass a Shell Value to yq

yq has no `--arg` flag. It reads environment variables with two operators. `strenv(NAME)` always inserts the value as a string. `env(NAME)` parses the value as YAML first, so `2.4` becomes a number and `true` becomes a boolean. Use `strenv` for image tags, versions and anything else that must stay a string.

Set an image tag from the `TAG` variable in a Helm values file:

```console
$ TAG=2.4.1 yq -i '.image.tag = strenv(TAG)' values.yaml
```

The variable must be exported or set on the same command line, as here. Keep the filter in single quotes so the shell passes `strenv(TAG)` to yq unchanged.

### More Everyday yq Edits

These edits come up when you maintain manifests, Helm values and CI files by hand. Each runs on a file that holds one document; for files with several, add the `select` guard from the next section.

Remove a container from a list by name. `|=` updates the list, and `map(select(...))` keeps every element except the one you name:

```console
$ yq -i '.spec.template.spec.containers |= map(select(.name != "debug"))' deployment.yaml
```

Remove one environment variable from one container, the same way one level deeper:

```console
$ yq -i '(.spec.template.spec.containers[] | select(.name == "app") | .env) |= map(select(.name != "DEBUG"))' deployment.yaml
```

Set an annotation whose key holds dots and a slash. The quoted form creates the key when it is missing:

```console
$ yq -i '.metadata.annotations["example.com/owner"] = "team-a"' deployment.yaml
```

Find every image in a file, however deeply it is nested. `..` visits every node, and `select(has("image"))` keeps the maps that have an `image` key:

```console
$ yq '.. | select(has("image")) | .image' deployment.yaml
```

Create a new YAML file from nothing. `-n` starts with an empty document:

```console
$ yq -n '.server.port = 8080 | .server.host = "0.0.0.0"' > server.yaml
```

Rewrite JSON-style flow syntax, such as `{"a": 1}`, as ordinary block YAML. `-P` (`--prettyPrint`) sets block style everywhere:

```console
$ yq -P '.' flow.yaml
```

Sort every map's keys at every depth, which makes two files with the same content but a different key order compare equal:

```console
$ yq -P 'sort_keys(..)' values.yaml
```

Print a file without its comments, for example to compare only the settings of two copies:

```console
$ yq '... comments=""' values.yaml
```

Expand YAML anchors and aliases (`&name` and `*name`) and merge keys (`<<:`) into plain values, so you see what a program reading the file receives:

```console
$ yq 'explode(.)' ci.yaml
```

Load a file's text into a ConfigMap key. `load_str` reads the file as one string, and yq writes it as a literal block:

```console
$ yq -i '.data["app.conf"] = load_str("app.conf")' configmap.yaml
```

Print a list of maps as tab-separated rows, the same way jq's `@tsv` does:

```console
$ yq -r '.[] | [.name, .port] | @tsv' services.yaml
```

Read or change the YAML front matter at the top of a Markdown page, the block between the first two `---` lines. `--front-matter=extract` reads only that block, and `--front-matter=process` edits it and keeps the rest of the page:

```console
$ yq --front-matter=extract '.title' page.md
```

Set a field in the front matter and leave the page body unchanged:

```console
$ yq -i --front-matter=process '.draft = false' page.md
```

Use a condition as a gate in a script. `-e` (`--exit-status`) exits 1 when the result is `false` or `null`:

```console
$ yq -e '.spec.replicas >= 2' deployment.yaml
```

## Editing Multi-Document Manifests Safely

A Kubernetes manifest file often holds several YAML documents separated by `---`, such as a Deployment, a Service and a ConfigMap. yq's default command runs your filter on each document separately, which is what you want for most edits and also the source of the most common mistake.

The examples in this section use `manifests.yaml`, trimmed here to the fields they touch:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: web
spec:
  replicas: 2
  template:
    spec:
      containers:
        - name: app
          image: registry.example.com:5000/app:2.4.0
---
apiVersion: v1
kind: Service
metadata:
  name: web
spec:
  ports:
    - port: 80
```

The mistake: a path assignment creates every missing key on the way. `.spec.template.spec.containers[0].image = "x"` sets the image on the Deployment, and also runs on the Service, which has no such path. yq creates it, and the Service document ends up like this:

```yaml
apiVersion: v1
kind: Service
metadata:
  name: web
spec:
  ports:
    - port: 80
  template:
    spec:
      containers:
        - image: x
```

Guard every document-specific edit with `select` on `kind` and, where several objects share a kind, on name.

Set the image of one container in one Deployment, leaving every other document untouched:

```console
$ yq -i '(select(.kind == "Deployment" and .metadata.name == "web") | .spec.template.spec.containers[] | select(.name == "app") | .image) = "registry.example.com:5000/app:2.4.1"' manifests.yaml
```

Change the tag on every tagged container image in every Deployment. In a tagged reference without a digest, the pattern `:[^:/]*$` matches only the final `:tag`, so a registry with a port, such as `registry.example.com:5000/app:2.4.0`, keeps its port. A digest reference (`app@sha256:...`) is different: the pattern would rewrite the digest itself, so the filter skips every image that contains `@`. An image with no tag does not match and stays unchanged. This edit also retags sidecar containers, such as a log shipper, in the same pods. Add `select(.name == "app")` after `containers[]` to limit it, or replace the whole image of one named container as the previous example does:

```console
$ yq -i '(select(.kind == "Deployment") | .spec.template.spec.containers[] | select(.image | test("@") | not) | .image) |= sub(":[^:/]*$", ":2.4.1")' manifests.yaml
```

List the images the edit skipped, those with a digest or with no tag, so you can review them by hand:

```console
$ yq 'select(.kind == "Deployment") | .spec.template.spec.containers[].image | select(test("@") or (test(":[^:/]*$") | not))' manifests.yaml
```

yq documents `sub` with a comma between its arguments, where jq requires a semicolon. yq also accepts the semicolon form, so `sub(":[^:/]*$"; ":2.4.1")` works in both tools.

Print only the Deployments from a mixed file, as their own multi-document stream:

```console
$ yq 'select(.kind == "Deployment")' manifests.yaml
```

List every container image in every Deployment of the file, for a review or an image mirror list:

```console
$ yq 'select(.kind == "Deployment") | .spec.template.spec.containers[].image' manifests.yaml
```

Split a multi-document file into one file per object. `-s` (`--split-exp`) takes an expression for each file name, and yq adds `.yml`, so this writes `Deployment-web.yml` and `Service-web.yml` into the current directory. Run it in an empty directory, because a file with the same name is overwritten:

```console
$ yq -s '.kind + "-" + .metadata.name' manifests.yaml
```

Add a label to every object in the file. Every Kubernetes object has `metadata`, so this edit is safe without a `select`:

```console
$ yq -i '.metadata.labels.environment = "staging"' manifests.yaml
```

The `eval-all` subcommand (alias `ea`) loads every document of every file first and runs the filter once over all of them. You need it only when one document's result depends on another, such as merging. The filter below starts from an empty map (`{}`) and merges each document into it in order with `*`, so values from the overlay, the later file, replace values from the base. Deep-merge a base file and an overlay:

```console
$ yq eval-all '. as $item ireduce ({}; . * $item)' base.yaml overlay.yaml
```

`*` replaces arrays rather than combining them. Use `*+` to append the overlay's array elements instead. This is a plain deep merge, not the strategic merge that Kustomize (the Kubernetes overlay tool) performs, which matches list elements by name. For example, if both files list a container named `app`, `*` keeps only the overlay's list, `*+` lists `app` twice, and a strategic merge combines the two `app` entries into one.

## Converting Between YAML and JSON

Sometimes the next tool needs the other format: an API takes JSON, or a person wants to read a JSON export as YAML. yq detects the input format from the file extension and treats standard input as YAML. Name both formats explicitly in scripts so a renamed file cannot change the result.

YAML to JSON:

```console
$ yq -p=yaml -o=json '.' config.yaml
```

YAML to compact JSON, one line per document. `-I=0` sets the indent to zero:

```console
$ yq -p=yaml -o=json -I=0 '.' config.yaml
```

JSON to YAML:

```console
$ yq -p=json -o=yaml '.' config.json
```

Pipe YAML into jq when you need a jq-only feature, such as `--stream` or `--slurpfile`:

```console
$ yq -o=json '.' deployment.yaml | jq '.spec.template.spec.containers[].name'
```

## Failure Modes and Fixes

### jq Says Cannot Index Object With Number

Symptom: `jq: error (at <stdin>:1): Cannot index object with number (0)`, or `Cannot index array with string ("name")`. jq releases before 1.8 omit the part in parentheses.

The filter expected an array where the data has an object, or the reverse. Print the type at the point that fails:

```console
$ kubectl get pods -o json | jq '.items[0] | type'
```

Fix the path. When some records do not have that structure, add `?` after the step, which suppresses the error for values where it does not apply:

```console
$ kubectl get pods -o json | jq '.items[].status.containerStatuses[]?.restartCount'
```

### jq Says a Name Is Not Defined

Symptom: `jq: error: name/0 is not defined` followed by `jq: 1 compile error`, and jq exits with status 3. The filter reads a key such as `app.kubernetes.io/name` or `team-name`.

In the short `.key` form, jq reads `.` as a new step, `-` as subtraction and `/` as division. `.metadata.labels.app.kubernetes.io/name` becomes "divide by a function called `name`", which does not exist. Quote the key:

```console
$ kubectl get pod <name> -n <ns> -o json | jq -r '.metadata.labels["app.kubernetes.io/name"]'
```

The same message with a `$` name, such as `$NS is not defined`, has a different cause: see [A Shell Variable Does Not Reach the Filter](#a-shell-variable-does-not-reach-the-filter).

### jq Prints `null` Instead of a Value

Symptom: the filter runs without error, but every result is `null`.

jq returns `null` for a missing key instead of failing, so a typo in a field name looks like missing data. List the keys that do exist on one record:

```console
$ kubectl get pod <name> -n <ns> -o json | jq '.spec | keys'
```

When a field is optional, make its absence visible with a default:

```console
$ kubectl get pods -o json | jq -r '.items[] | .spec.nodeName // "UNSCHEDULED"'
```

### jq Says parse error: Invalid numeric literal

Symptom: `jq: parse error: Invalid numeric literal at line 1, column 10`.

The input is not JSON. Causes, most likely first:

1. An API returned an HTML error page or plain text, such as a proxy's `Bad Gateway`.
2. A tool printed a warning on standard output before its JSON.
3. The file uses single quotes, which JSON forbids. jq 1.8 reports this one as `Invalid string literal; expected ", but got '`.

Look at the start of the raw input:

```console
$ curl -s https://api.example.com/v1/status | head -c 300
```

Fix the request or the tool's flags so only JSON reaches jq. Use `curl -f` (`--fail`) so curl exits non-zero on an HTTP error instead of passing the error page on. A pipeline's exit status is normally that of its last command, so `curl -f ... | jq ...` still reports jq's status. In Bash or zsh, run `set -o pipefail` first so the curl failure fails the step, or save curl's output and check it before running jq, as the pagination script does.

### A Shell Variable Does Not Reach the Filter

Symptom: `select(.ns == "$NS")` matches nothing, or `jq: error: $NS is not defined`.

Single quotes stop the shell from expanding `$NS`, so jq sees the literal text or looks for a jq variable that does not exist. Pass the value with `--arg`, as [Passing Shell Variables Into a Filter](#passing-shell-variables-into-a-filter) shows.

### A Value Saved in a Shell Variable Keeps Its Quotes

Symptom: `name=$(jq '.name' pod.json)` stores `"web"` with the quote characters, and the next command fails to find an object called `"web"`.

Without `-r`, jq prints strings as JSON, quotes included. Print the variable between markers to see them:

```console
$ printf '[%s]\n' "$name"
["web"]
```

Add `-r` so jq prints the bare string, as [Choose an Output Mode](#choose-an-output-mode) shows:

```console
$ name=$(jq -r '.name' pod.json)
```

### A JSON File Is Empty After jq Wrote to It

Symptom: after `jq '.x = 1' settings.json > settings.json`, the file is empty, and the next run fails with no input.

The shell opens and truncates `settings.json` for the redirect before jq starts, so jq reads an empty file. Restore the file from its backup or version control, then write to a temporary file and move it into place only when jq succeeds, as [Build, Change and Merge JSON](#build-change-and-merge-json) shows. Check that the result parses before you move it:

```console
$ jq empty settings.json.tmp
```

### yq Printed the Change but the File Did Not Change

Symptom: `yq '.spec.replicas = 3' deployment.yaml` prints the edited YAML, but the file on disk is unchanged.

Without `-i`, yq writes to standard output and never touches the file. Add `-i`:

```console
$ yq -i '.spec.replicas = 3' deployment.yaml
```

### yq Added Fields to the Wrong Documents

Symptom: after an in-place edit, a Service or ConfigMap in the same file has gained a `spec.template` or `containers` block.

The edit was a plain path assignment, and yq created the missing path in every document. Restore the file from version control, such as with `git restore manifests.yaml` ([the Git manual](/docs/git/)), then repeat the edit guarded by `select(.kind == "...")` as [Editing Multi-Document Manifests Safely](#editing-multi-document-manifests-safely) shows. Check how many documents the file has and their kinds before editing:

```console
$ yq '[document_index, .kind] | @tsv' manifests.yaml
```

### A Version Like 1.10 Became 1.1

Symptom: after `yq -i '.image.tag = 1.10' values.yaml`, the file shows `tag: 1.10` with no quotes, and the tool that reads it gets the number `1.1`. The same happens with `env(TAG)`, or with a value such as `true` that you meant as a string.

An unquoted value in a yq filter, and every value that `env()` reads, becomes a YAML number or boolean when it looks like one. [The YAML manual](/docs/yaml/#know-what-type-a-scalar-becomes) explains the typing rules. Convert the file to JSON to see the type a program reads:

```console
$ yq -o=json '.image.tag' values.yaml
```

Quote the value inside the filter, `.image.tag = "1.10"`, or read it from the environment with `strenv`:

```console
$ TAG=1.10 yq -i '.image.tag = strenv(TAG)' values.yaml
```

### yq Removed Comments After an Edit

Symptom: an in-place edit worked, but a comment above or beside a field is gone.

yq keeps comments on the nodes it modifies in place. Assigning a whole new map or list replaces those nodes, and the comments attached to them go with the old nodes. Prefer narrow, field-level updates (`.spec.replicas = 3`) to replacing a whole block (`.spec = {...}`) when the file's comments matter. Review the change before committing:

```console
$ git diff deployment.yaml
```

### yq Rejects Flags or Expressions From This Manual

Symptom: `yq` fails with `unrecognized arguments`, an unknown flag error, or output that looks like JSON when you asked for YAML.

You have the Python wrapper, not the Go program. Check:

```console
$ yq --version
```

If the output has no `github.com/mikefarah/yq` URL, remove the Python package (on Debian and Ubuntu, `sudo apt remove yq`) and install the Go binary as [Install Both Tools](#install-both-tools) shows.

## Quick Reference

These are the commands from the body, jq first and yq second. `<condition>` and `<filter>` stand for your own jq expression.

| Task | Command |
| --- | --- |
| Pretty-print JSON | `jq '.' file.json` |
| Read a field | `jq '.a.b' file.json` |
| Read a key with dots or slashes | `jq '.metadata.labels["app.kubernetes.io/name"]'` |
| Iterate an array | `jq '.items[]'` |
| Keep matching values | `jq '.items[] \| select(<condition>)'` |
| Keep an array of matches | `jq 'map(select(<condition>))'` |
| Default for a missing value | `jq '.a // "default"'` |
| Raw strings, no quotes | `jq -r '<filter>'` |
| One result per line | `jq -c '<filter>'` |
| Tab-separated rows | `jq -r '.[] \| [.a, .b] \| @tsv'` |
| Compare two files, ignoring key order | `diff <(jq -S '.' a.json) <(jq -S '.' b.json)` |
| Pass a shell value | `jq --arg name "$VALUE" '... $name ...'` |
| Pass a JSON value | `jq --argjson n 5 '... $n ...'` |
| All inputs as one array | `jq -s '<filter>'` |
| Total over a large stream | `jq -n 'reduce inputs as $r (0; . + $r.x)'` |
| Bind each file to a variable | `jq -n --slurpfile a a.json --slurpfile b b.json '...'` |
| Huge file, one item at a time | `jq -cn --stream 'fromstream(2 \| truncate_stream(inputs))'` |
| Exit code from a condition | `jq -e '<condition>'` |
| Validate JSON (exit 0 valid, 5 invalid) | `jq empty file.json` |
| URL-encode a value | `jq -r '.token \| @uri'` |
| Read a YAML field | `yq '.a.b' file.yaml` |
| Edit YAML in place | `yq -i '.a.b = "value"' file.yaml` |
| Set a string from a shell variable | `TAG=1.10 yq -i '.image.tag = strenv(TAG)' file.yaml` |
| List document kinds in a manifest | `yq '[document_index, .kind] \| @tsv' file.yaml` |
| Edit one kind in a manifest | `yq -i '(select(.kind == "Deployment") \| .spec.replicas) = 3' file.yaml` |
| YAML to JSON | `yq -p=yaml -o=json '.' file.yaml` |
| JSON to YAML | `yq -p=json -o=yaml '.' file.json` |
| Merge files | `yq ea '. as $i ireduce ({}; . * $i)' base.yaml overlay.yaml` |
| Identify the installed yq | `yq --version` |
| Text from values | `jq -r '.[] \| "\(.name): \(.id)"'` |
| Count matches | `jq '[.[] \| select(<condition>)] \| length'` |
| CSV rows | `jq -r '.[] \| [.a, .b] \| @csv'` |
| Count per value | `jq 'group_by(.k) \| map({k: .[0].k, count: length})'` |
| Lookup object from an array | `jq 'map({(.name): .id}) \| add'` |
| Lines of text to a JSON array | `jq -R -n '[inputs]'` |
| Build a request body | `jq -n --arg a "$A" --argjson n 5 '{a: $a, n: $n}'` |
| Update matching elements | `jq '.items \|= map(if <condition> then <change> else . end)'` |
| Delete a key everywhere | `jq 'del(.. \| .id?)'` |
| Deep-merge two files | `jq -s '.[0] * .[1]' a.json b.json` |
| Edit a JSON file safely | `jq '<filter>' f.json > f.json.tmp && mv f.json.tmp f.json` |
| Remove a list element in YAML | `yq -i '.list \|= map(select(.name != "x"))' file.yaml` |
| Every image in a file | `yq '.. \| select(has("image")) \| .image' file.yaml` |
| One file per document | `yq -s '.kind + "-" + .metadata.name' file.yaml` |
| Expand anchors | `yq 'explode(.)' file.yaml` |
| Edit Markdown front matter | `yq -i --front-matter=process '.draft = false' page.md` |

## Sources

- [jq manual](https://jqlang.org/manual/): filters, `select`, `map`, `group_by`, `unique_by`, `any`, `//`, `--arg`, `--argjson`, `$ENV`, `--sort-keys`, `--slurp`, `--slurpfile`, `--stream`, `fromstream`, `truncate_stream`, `@uri`, and the `-e` exit codes.
- [jq source, `src/main.c` at jq-1.8.2](https://github.com/jqlang/jq/blob/jq-1.8.2/src/main.c): exit status 5 for an input parse error and 3 for a compile error.
- [jq releases](https://github.com/jqlang/jq/releases): jq 1.8.2 release date and security fixes, and the 1.8.0 behavior changes to `ltrimstr`, `tonumber` and `limit`.
- [yq documentation](https://mikefarah.gitbook.io/yq/): the default `eval` command, `-i`, and the filter language.
- [yq evaluate-all command](https://mikefarah.gitbook.io/yq/commands/evaluate-all): when `eval-all` is needed.
- [yq multiply (merge) operator](https://mikefarah.gitbook.io/yq/operators/multiply-merge): deep merge, array replacement and `*+`.
- [yq environment variable operators](https://mikefarah.gitbook.io/yq/operators/env-variable-operators): `env` parses the value as YAML, `strenv` keeps it a string.
- [yq string operators](https://mikefarah.gitbook.io/yq/operators/string-operators): `sub` and its argument syntax.
- [yq split into multiple files](https://mikefarah.gitbook.io/yq/usage/split-into-multiple-files) and [yq front matter](https://mikefarah.gitbook.io/yq/usage/front-matter): `-s` file naming and `--front-matter=extract` and `process`.
- [yq anchor and alias operators](https://mikefarah.gitbook.io/yq/operators/anchor-and-alias-operators), [load](https://mikefarah.gitbook.io/yq/operators/load), [comment operators](https://mikefarah.gitbook.io/yq/operators/comment-operators) and [sort keys](https://mikefarah.gitbook.io/yq/operators/sort-keys): `explode`, `load_str`, removing comments and `sort_keys(..)`.
- [yq format conversion](https://mikefarah.gitbook.io/yq/usage/convert): `-p`, `-o` and `-I`.
- [yq releases](https://github.com/mikefarah/yq/releases): v4.54.3 release date and its `--inplace` changes for read-only files and symbolic links.
- [Debian yq package](https://packages.debian.org/trixie/yq): the Debian `yq` package is the Python wrapper.
