---
title: "jq and yq Field Manual"
description: "jq filters from select to group_by, twenty expressions against kubectl output, and yq for surgical YAML edits."
sidebar:
  label: "jq and yq"
  order: 52
---

## About This Manual

This manual covers jq for JSON and yq for YAML: the filters you actually write, raw versus JSON output, slurping and streaming, and editing Kubernetes manifests in place without breaking everything else in the file. It was written against **jq 1.8.2** and **yq v4.54.3**.

`yq` means two different tools in the wild, and this manual is about exactly one of them. The yq here is **the Go binary by Mike Farah** (`github.com/mikefarah/yq`), a standalone YAML, JSON, XML, CSV, and properties processor with jq-like syntax. It is not the older Python `yq` (a thin wrapper that converts YAML to JSON and pipes it through a real `jq` binary). The two take different flags and the Python one depends on jq being installed; check `yq --version` before trusting any command you find online, since the output format tells you immediately which one you have: `yq (https://github.com/mikefarah/yq/) version v4.54.3` is the Go one.

Every expression was checked against the official jq manual and the mikefarah/yq documentation on 2026-12-09.

## jq

jq is a filter language for JSON: every expression reads one JSON value from stdin and writes one or more JSON values to stdout, and filters chain with `|` the same way shell commands chain with pipes.

### Filters From select to group_by

The identity filter, which does nothing but is worth knowing as the baseline:

```console
$ echo '{"a":1}' | jq '.'
```

`select()` keeps a value only if a condition is true, the single most used filter in the language:

```console
$ kubectl get pods -o json | jq '.items[] | select(.status.phase != "Running")'
```

`map()` applies a filter to every element of an array and collects the results, shorthand for `[.[] | f]`:

```console
$ echo '[1,2,3]' | jq 'map(. + 1)'
```

`map(select(...))` is the combination you reach for constantly: filter an array down to the elements that match, keeping it an array:

```console
$ kubectl get pods -o json | jq '[.items[] | select(.status.phase == "Pending")]'
```

`sort_by()` orders an array by the result of a filter applied to each element:

```console
$ kubectl get pods -o json | jq '.items | sort_by(.status.startTime)'
```

`group_by()` buckets array elements that share the same key, and always sorts by that key as a side effect:

```console
$ kubectl get pods -o json | jq '.items | group_by(.spec.nodeName)'
```

`unique_by()` keeps one element per distinct key, the first one seen in sorted order:

```console
$ kubectl get pods -o json | jq '.items | unique_by(.spec.nodeName) | map(.spec.nodeName)'
```

`to_entries` turns an object into an array of `{key, value}` pairs, which is how you iterate over an object's keys with the rest of the filter language; `from_entries` reverses it:

```console
$ echo '{"a":1,"b":2}' | jq 'to_entries'
```

### Raw Versus JSON Output

By default jq prints every result as a JSON value, so a string comes out with quotes around it:

```console
$ kubectl get pods -o json | jq '.items[0].metadata.name'
```

`-r` (`--raw-output`) prints a string result without the quotes, which is what you want the moment the output is going into a shell variable or another command instead of being read as JSON:

```console
$ kubectl get pods -o json | jq -r '.items[0].metadata.name'
```

Combine `-r` with `@csv` or `@tsv` to produce actual CSV or tab-separated rows from an array of arrays, for anything downstream that expects a flat table:

```console
$ kubectl get pods -o json | jq -r '.items[] | [.metadata.name, .status.phase] | @tsv'
```

`-c` (`--compact-output`) prints each result on one line instead of pretty-printed, useful when you are about to pipe into `grep` or count lines:

```console
$ kubectl get pods -o json | jq -c '.items[] | {name: .metadata.name, phase: .status.phase}'
```

### Slurp

Normally jq runs the filter once per JSON value in the input. `-s` (`--slurp`) reads the whole input stream into one array first and runs the filter exactly once against that array, which is what you need when the filter has to see every record at once, such as computing an average or diffing two full documents.

```console
$ cat events-*.json | jq -s 'length'
```

Combine `-s` with `-n` (which starts with `null` instead of reading stdin as data) when you want slurped files available by name through `input` or `inputs`, rather than concatenated automatically; this matters once you need to tell two input files apart instead of treating them as one combined array.

### Streaming Big Files

A file too large to parse into memory as one JSON tree needs `--stream`, which emits `[path, leaf-value]` pairs as it reads, instead of building the whole structure first. It is slower per byte and awkward to write filters for, so reach for it only when `-s` or a plain filter already fails or thrashes on a genuinely large file; for anything that fits in memory, which is almost everything you will hit operationally, skip it.

```console
$ jq --stream '.' huge-export.json | head
```

A practical use is pulling one deeply nested value out of a file too big to parse whole, without ever materializing the rest of the structure:

```console
$ jq --stream 'select(.[0][0] == "items" and .[0][2] == "metadata")' huge-export.json
```

## The Twenty Expressions You Actually Use

Run against `kubectl get <resource> -o json` or any REST API's JSON response. `<ns>` and `<resource>` are placeholders.

1. Every pod name in a namespace:

```console
$ kubectl get pods -n <ns> -o json | jq -r '.items[].metadata.name'
```

2. Pods not in `Running`, the first thing to check during an incident:

```console
$ kubectl get pods -n <ns> -o json | jq '.items[] | select(.status.phase != "Running") | {name: .metadata.name, phase: .status.phase}'
```

3. Every container image actually running, deduplicated:

```console
$ kubectl get pods -A -o json | jq -r '[.items[].spec.containers[].image] | unique[]'
```

4. Pods with no resource limits set, a common audit question:

```console
$ kubectl get pods -A -o json | jq '.items[] | select(.spec.containers[] | .resources.limits == null) | .metadata.name'
```

5. Restart counts above a threshold, across every pod:

```console
$ kubectl get pods -A -o json | jq '[.items[] | {name: .metadata.name, restarts: (.status.containerStatuses[0].restartCount // 0)}] | map(select(.restarts > 5))'
```

6. Nodes grouped by their `Ready` condition:

```console
$ kubectl get nodes -o json | jq '.items | group_by(.status.conditions[] | select(.type=="Ready") | .status)'
```

7. The newest N objects by creation time:

```console
$ kubectl get pods -n <ns> -o json | jq '.items | sort_by(.metadata.creationTimestamp) | reverse | .[0:5] | map(.metadata.name)'
```

8. Count of objects per label value, the shape of most inventory questions:

```console
$ kubectl get pods -A -o json | jq -r '.items[] | .metadata.labels.app // "unlabeled"' | sort | uniq -c
```

9. All events that are warnings:

```console
$ kubectl get events -n <ns> -o json | jq '.items[] | select(.type == "Warning")'
```

10. Extract one field across every item as a flat list for piping into another command:

```console
$ kubectl get pvc -A -o json | jq -r '.items[] | select(.status.phase == "Pending") | .metadata.name'
```

11. Diff-friendly view of a Deployment's pod spec, stripped of noise, before and after a change:

```console
$ kubectl get deployment <resource> -n <ns> -o json | jq '.spec.template.spec'
```

12. Secrets referenced by a pod, without printing their values:

```console
$ kubectl get pod <resource> -n <ns> -o json | jq '[.spec.containers[].envFrom[]?.secretRef.name, .spec.volumes[]?.secret?.secretName] | flatten | unique'
```

13. Which service accounts exist and whether auto-mount is on:

```console
$ kubectl get serviceaccounts -n <ns> -o json | jq '.items[] | {name: .metadata.name, automount: .automountServiceAccountToken}'
```

14. Sum a numeric field across every item, here total requested CPU in millicores (strips the `m` suffix; only correct when every value already uses it):

```console
$ kubectl get pods -n <ns> -o json | jq '[.items[].spec.containers[].resources.requests.cpu? | select(. != null) | rtrimstr("m") | tonumber] | add'
```

15. API pagination: follow a `nextToken` or `continue` field until it is null, written as a small loop around jq rather than inside it:

```console
$ curl -s "https://api.example.org/v1/items" | jq -r '.nextToken // empty'
```

16. Pretty-print and validate a JSON file's syntax in one step; a parse error aborts with a clear message and nonzero exit:

```console
$ jq '.' response.json > /dev/null
```

17. Minify JSON for storage or transport:

```console
$ jq -c '.' config.json > config.min.json
```

18. Build a new, smaller object from a big API response, keeping only the fields you need:

```console
$ curl -s https://api.example.org/v1/status | jq '{status: .status, uptime: .uptime_seconds, version: .build.version}'
```

19. Check whether a key exists at all, as distinct from existing with a null or empty value:

```console
$ echo '{"a":null}' | jq 'has("a")'
```

20. Exit nonzero from a shell script based on a JSON condition, for use in a health check or CI gate:

```console
$ kubectl get deployment <resource> -n <ns> -o json | jq -e '.status.availableReplicas == .status.replicas' > /dev/null
```

`-e` (`--exit-status`) sets jq's exit code from the last output value: 0 if it was true and not null or false, 1 otherwise, which is what makes expression 20 usable directly in `if` or `&&` chains.

## yq

yq applies the same filter-language idea to YAML, with native support for comments, anchors, and multi-document files that JSON has no room for. The default command (`yq`, no subcommand needed) reads a filter and one or more files; `-i` writes the result back to the file instead of printing it.

### Reading and Editing in Place

Read one field:

```console
$ yq '.spec.replicas' deployment.yaml
```

Edit one field in place, keeping comments and formatting elsewhere in the file intact:

```console
$ yq -i '.spec.replicas = 3' deployment.yaml
```

Append to a list:

```console
$ yq -i '.spec.template.spec.containers[0].env += [{"name": "LOG_LEVEL", "value": "debug"}]' deployment.yaml
```

Delete a key:

```console
$ yq -i 'del(.spec.template.spec.containers[0].env[0])' deployment.yaml
```

`select()` works in yq exactly like jq, including as the left-hand side of an update when wrapped in parentheses, which is the form that matters for Kubernetes work: it lets you update one field conditionally instead of unconditionally overwriting it.

```console
$ yq '.[] | select(. == "cat" or . == "dog")' animals.yaml
```

```console
$ yq -i '(.items[] | select(.kind == "Pod") | .spec.restartPolicy) = "Always"' manifests.yaml
```

### Converting YAML and JSON

YAML to JSON:

```console
$ yq -o=json '.' config.yaml
```

Compact, one JSON object per line, useful for feeding NDJSON-expecting tools:

```console
$ yq -o=json -I=0 '.' config.yaml
```

JSON to YAML:

```console
$ yq -p=json '.' config.json
```

Round-trip JSON through yq unchanged, when you only need it reformatted rather than converted:

```console
$ yq -p=json -o=json -I=2 '.' config.json
```

### Editing Kubernetes Manifests Surgically

A Kubernetes manifest file is often several YAML documents separated by `---`. By default yq evaluates each document independently, so a plain `yq` expression sees one document at a time and cannot compare or combine them; use the `eval-all` subcommand (or its alias `ea`) when the filter needs to see every document in the file together, such as a merge.

Set the image on one container of one Deployment inside a multi-document file, leaving every other document untouched:

```console
$ yq -i '(select(.kind == "Deployment" and .metadata.name == "web") | .spec.template.spec.containers[] | select(.name == "app") | .image) = "registry.example.org/app:2.4.1"' manifests.yaml
```

Bump every image tag across every Deployment in a file in one pass:

```console
$ yq -i '(.. | select(has("image")) | .image) |= sub(":.*$", ":2.4.1")' manifests.yaml
```

Pull out just the Deployments from a mixed manifest file, as their own multi-document stream:

```console
$ yq 'select(.kind == "Deployment")' manifests.yaml
```

Merge a base manifest and an overlay into one document, overlay values winning, which is the same mechanism Kustomize-style merging relies on:

```console
$ yq eval-all '. as $item ireduce ({}; . * $item)' base.yaml overlay.yaml
```

Add a label to every object in a multi-document file without disturbing anything else:

```console
$ yq -i '.metadata.labels.environment = "staging"' manifests.yaml
```

That last one, run against a file with several `---`-separated documents, applies to every document because yq without `eval-all` still processes a multi-document file document by document in sequence, writing each one back; it is only cross-document operations (comparing or merging two documents together) that require `eval-all`.

## When It Breaks

### jq: "Cannot index object with number" or similar type error

Symptom: `jq: error (at <stdin>:0): Cannot index object with number`.

The filter assumed an array where the data has an object, or vice versa. Print the type at the point of failure to confirm:

```console
$ kubectl get pods -o json | jq '.items[0] | type'
```

Add `?` after the operation that might not apply to narrow past the mismatch instead of crashing:

```console
$ kubectl get pods -o json | jq '.items[].status.containerStatuses[0]?.restartCount'
```

### jq: Output Is Null Instead of Missing

Symptom: a filter runs clean but every result is `null`, not an error.

jq returns `null` for a missing key rather than failing, which is convenient until it silently hides a typo in a field name. Check the field actually exists on a known-good record:

```console
$ kubectl get pod <pod> -n <ns> -o json | jq 'keys'
```

Use `//` to supply a default and make a missing value visible in the output instead of indistinguishable from a real null:

```console
$ kubectl get pods -o json | jq '.items[] | .spec.nodeName // "UNSCHEDULED"'
```

### yq: Edit Did Not Save

Symptom: `yq '.spec.replicas = 3' deployment.yaml` runs and prints the change, but the file on disk is unchanged.

Without `-i`, yq prints the result to stdout and never touches the file; this is correct behavior, not a bug, and the fix is adding `-i`.

```console
$ yq -i '.spec.replicas = 3' deployment.yaml
```

### yq: Expression Only Affected the First Document

Symptom: a multi-document manifest file only has its first `---` section changed.

Confirm how many documents the file actually has, since a missing leading `---` sometimes merges what you expected to be two documents into one:

```console
$ yq 'document_index' manifests.yaml
```

For an update that must reason about more than one document at once (a merge, a cross-document comparison), use `eval-all`; for an update applied independently to every document (a field set on every object, regardless of kind), the plain command without `eval-all` already applies to all documents in sequence and the cause is usually a `select()` filter that matched only one of them.

### yq: Comments or Formatting Disappeared After an Edit

Symptom: a `-i` edit went through, but a comment that used to sit above a field is gone, or key order shifted.

yq preserves comments and most formatting on a direct update, but an operation that replaces a whole block (assigning a new map or array wholesale, rather than one scalar field inside it) replaces the comments attached to that block too, because there is nothing left of the original node to reattach them to. Prefer narrow field-level updates (`.spec.replicas = 3`) over whole-block replacement when preserving the file's authored comments matters.

### Wrong yq Installed

Symptom: a command from this manual errors with something like `yq: error: unknown flag` or behaves nothing like the examples.

Check which `yq` is actually on the `PATH`; the output format identifies it immediately.

```console
$ yq --version
```

The Go binary (mikefarah) reports `yq (https://github.com/mikefarah/yq/) version v4.x.x`. The Python wrapper reports a plain version number with no URL, and expects `jq`-style flags like `yq .foo file.yaml` piped internally through a real `jq`. They are not interchangeable; a script written for one errors or silently misbehaves on the other.

## Command Reference

| Task | Command |
| --- | --- |
| Filter and select | `jq 'select(<cond>)'` |
| Build an array of matches | `jq '[.items[] \| select(<cond>)]'` |
| Raw string output | `jq -r '<filter>'` |
| CSV/TSV output | `jq -r '<filter> \| @csv'` |
| Group by a field | `jq 'group_by(.field)'` |
| Sort by a field | `jq 'sort_by(.field)'` |
| Read every file as one array | `jq -s '<filter>' file1.json file2.json` |
| Stream a huge file | `jq --stream '<filter>' huge.json` |
| Exit status from a condition | `jq -e '<filter>'` |
| Read a YAML field | `yq '<path>' file.yaml` |
| Edit YAML in place | `yq -i '<path> = <value>' file.yaml` |
| YAML to JSON | `yq -o=json '.' file.yaml` |
| JSON to YAML | `yq -p=json '.' file.json` |
| Operate across every document | `yq eval-all '<filter>' file1.yaml file2.yaml` |
| Check which yq is installed | `yq --version` |

## Sources

- jq manual: [https://jqlang.org/manual/](https://jqlang.org/manual/)
- jq releases: [https://github.com/jqlang/jq/releases](https://github.com/jqlang/jq/releases)
- yq (mikefarah) documentation: [https://mikefarah.gitbook.io/yq/](https://mikefarah.gitbook.io/yq/)
- yq select operator: [https://mikefarah.gitbook.io/yq/operators/select](https://mikefarah.gitbook.io/yq/operators/select)
- yq convert usage: [https://mikefarah.gitbook.io/yq/usage/convert](https://mikefarah.gitbook.io/yq/usage/convert)
- yq releases: [https://github.com/mikefarah/yq/releases](https://github.com/mikefarah/yq/releases)
