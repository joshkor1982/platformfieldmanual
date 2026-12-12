---
title: "Perl Field Manual"
description: "Sigils and context, the regex engine, one-liners, and file processing, through hands-on log-munging labs, to writing Perl you can trust and deploying it."
sidebar:
  label: "Perl"
  order: 87
---

Download the [Perl PDF](/field-manuals/perl.pdf) for offline use, the [EPUB](/field-manuals/epub/perl.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#perl-field-manual).

## About This Manual

This manual covers Perl as the text tool that is already on the box: the mental model behind sigils and context, the regular-expression engine that the other major languages' regex flavors all trace back to, the one-liner flags that turn `perl` into a better `sed` and `awk`, and file and text processing. It moves into hands-on labs you run on one laptop, modules and CPAN, a deployment walkthrough, a troubleshooting table, a bridge from bash, Python, and Go, and a one-page cheat sheet. This manual is for an engineer who already scripts and wants Perl for real work, not a beginner tutorial; it assumes you know what a shell pipe, a regular expression, and a hash table are. [The Regex manual](/docs/regex/) covers pattern syntax shared across tools in more depth, and [the Shell and Coreutils manual](/docs/shell_coreutils/) covers the pipelines this manual's one-liners stand in for.

Every fact here was checked against the official Perl documentation on 2026-12-12. The current stable release is **Perl 5.44.0**, released 2026-07-15; the 5.45.x series is in development toward the next stable branch. Perl 5 is the living language in daily use; Raku, covered briefly later, is a separate sister language, not a newer Perl. The labs were run with Perl 5.44.0 on macOS arm64.

## What It Is

Three sigils, two contexts, and one safety pragma carry most of the language. Learn these five ideas and the rest of Perl reads cleanly.

First, a sigil is the punctuation mark in front of a variable that names its kind. A `$` marks a scalar, a single value: a number, a string, or a reference. A `@` marks an array, an ordered list indexed from zero. A `%` marks a hash, an unordered set of key-value pairs, what Python calls a dict and Go calls a map. The three namespaces are separate, so `$count`, `@count`, and `%count` are three unrelated variables.

```perl
my $node   = "alpha";             # scalar
my @levels = ("INFO", "WARN");    # array
my %seen   = (alpha => 1, bravo => 3);  # hash
```

Second, you reach into an array or hash with the sigil of the value you are pulling out, not the sigil of the container. One element of `@levels` is a scalar, so it is `$levels[0]`. One value in `%seen` is a scalar, so it is `$seen{alpha}`. This trips up every newcomer once. The sigil describes the result, not the box.

```perl
my $first = $levels[0];     # "INFO", a scalar out of an array
my $hits  = $seen{bravo};   # 3, a scalar out of a hash
my @keys  = keys %seen;     # a list out of a hash
```

Third, every expression runs in either scalar context or list context, and many operators do something different in each. This is Perl's most distinctive idea and its most common source of surprise. An array in list context yields its elements; the same array in scalar context yields its length. The context comes from the left side of the expression, so what you assign into decides what the right side produces.

```perl
my @items = ("a", "b", "c");
my $n     = @items;            # scalar context
my ($x)   = @items;            # list context
print "n=$n x=$x\n";           # n=3 x=a
```

A scalar on the left forces scalar context, so `@items` yields its length, 3. A list on the left (the parentheses around `$x`) forces list context, so `$x` takes the first element.

Fourth, a reference is a scalar that points at another value, and it is how you build nested data. Arrays and hashes flatten when you nest them directly, so real data structures are built from references. You take a reference with a backslash, make an anonymous one with `[ ]` or `{ }`, and follow it with the arrow `->`.

```perl
my %track = (
    id    => "T1",
    pos   => [ 1.02, 2.92 ],                # an array ref
    meta  => { src => "radar", conf => 9 }, # a hash ref
);
print $track{pos}[0], "\n";     # 1.02
print $track{meta}{src}, "\n";  # radar
```

Fifth, three lines at the top of every file you keep turn Perl from a loose scripting language into a checked one. The pragma `use strict` forces you to declare variables with `my` and refuses stray globals and bareword typos. The pragma `use warnings` reports use of undefined values, numbers that are not numbers, and other foot-guns at run time. Declaring a variable with `my` gives it lexical scope, meaning it is visible only inside the enclosing block, the same as `let` in other languages.

```perl
#!/usr/bin/perl
use strict;
use warnings;

my $count = 0;
```

:::note
One-liners skip `strict` and `warnings` because they are short and disposable. Any script you save and run twice should have all three lines. The modern shortcut `use v5.36;` (or any later version) switches on `strict` and `warnings` for you, along with newer features covered later.
:::

## Regular Expressions: Perl's Crown Jewel

Regexes are not a bolted-on library in Perl; they are syntax. The match operator is a first-class part of the grammar, bound to a variable with the `=~` operator, and the default subject of a match is the topic variable `$_`. This is why Perl stays the reference dialect: the features the other languages added one at a time were here first and read most naturally here.

### Matching and Capturing

A match in list context returns its capture groups. A match in scalar or boolean context returns whether it matched. Parentheses capture into the numbered variables `$1`, `$2`, and so on.

```perl
my $line = "node=bravo svc=gateway latency_ms=510";

if ($line =~ /latency_ms=(\d+)/) {
    print "latency is $1 ms\n";          # latency is 510 ms
}

my ($node, $svc) = $line =~ /node=(\w+)\s+svc=(\w+)/;
print "$node / $svc\n";                  # bravo / gateway
```

The `if` above runs in boolean context: it tests whether the pattern matched, and `$1` holds the first group. The second match runs in list context: it returns the list of captures, assigned to two scalars at once.

### Named Groups Read Better Than Numbers

Numbered captures drift when you edit a pattern. Name them with `(?<name>...)` and read them from the `%+` hash. A named pattern documents itself and survives reordering.

```perl
my $line = "2026-09-01T10:15:04Z ERROR node=bravo";

if ($line =~ /(?<lvl>\w+)\s+node=(?<node>\w+)/) {
    print "$+{lvl} on $+{node}\n";   # ERROR on bravo
}
```

### The Modifiers You Use Daily

A modifier is a letter after the closing delimiter that changes how the pattern runs. Five carry most of the work.

| Modifier | What it changes |
| --- | --- |
| `i` | Case-insensitive match |
| `g` | Global: find or replace every occurrence, not just the first |
| `m` | Multiline: `^` and `$` match at every internal line break |
| `s` | Single line: `.` also matches a newline |
| `x` | Extended: ignore whitespace and allow `#` comments inside the pattern, so you can lay a long regex out readably |

The `x` modifier is the one that turns an unreadable pattern into a maintainable one:

```perl
my $re = qr/
    (?<ts>   \S+ ) \s+     # timestamp
    (?<lvl>  \w+ ) \s+     # log level
    node= (?<node> \w+ )   # node name
/x;
```

The `qr//` operator precompiles a pattern into a scalar you can reuse and interpolate into larger patterns. That is how you build one shared regex and apply it in several places.

### Substitution and Transliteration

The substitution operator `s///` replaces matched text. With the `g` modifier it replaces every occurrence; with `e` it treats the replacement as Perl code to evaluate; with `r` it returns the modified copy and leaves the original alone, which is the safe form.

```perl
my $path = "/var/log/relay/alpha.log";

(my $safe = $path) =~ s{/}{_}g;          # replace every slash with underscore
my $up = $path =~ s/alpha/bravo/r;       # r returns a changed copy, leaves $path alone

my $text = "cost is 40 and 60";
$text =~ s/(\d+)/$1 * 2/ge;              # e evaluates the replacement as code
print "$text\n";                         # cost is 80 and 120
```

The `{}` delimiters in the first substitution avoid leaning-toothpick escaping of the slashes.

The transliteration operator `tr///` (also spelled `y///`) maps one set of characters to another, character by character. It does not use regex syntax. It is the fastest way to uppercase, strip, or count characters, because in counting mode it returns how many it matched.

```perl
my $s = "Relay Node ALPHA";
(my $upper = $s) =~ tr/a-z/A-Z/;    # RELAY NODE ALPHA
my $vowels = ($s =~ tr/aeiouAEIOU//);  # count vowels without changing $s
print "$upper ($vowels vowels)\n";
```

:::caution
In a global substitution driven by user input, an unanchored greedy pattern such as `.*` can match far more than you expect and quietly rewrite whole lines. Anchor the pattern, prefer a specific character class over `.`, and test against a line that contains the delimiter before you run it in place.
:::

## The One-Liner Toolkit

The reason to keep Perl in your hands is the one-liner: a complete text-processing program passed on the command line. A handful of flags turn `perl` into a better `sed` and `awk` that share one regex dialect. Learn these seven and you can replace most of the throwaway pipelines you write today.

| Flag | What it does |
| --- | --- |
| `-e` | Supply the program as the next argument instead of from a file |
| `-n` | Wrap the program in a read loop over every input line; do not print automatically |
| `-p` | Like `-n`, but print `$_` at the end of each pass, so edits flow through |
| `-i` | Edit files in place; `-i.bak` keeps a backup copy first |
| `-a` | Autosplit each line on whitespace into the array `@F` |
| `-F` | Set the autosplit pattern, for example a comma or a tab |
| `-l` | Strip the input line ending on read and add one back on print |

The flags combine into one bundle. The classic shapes map one to one onto the Unix tools you already use.

Filter lines that match, the `grep` shape:

```console
$ perl -ne 'print if /ERROR/' app.log
```

Edit a stream, the `sed` shape:

```console
$ perl -pe 's/\bWARN\b/WARNING/g' app.log
```

Pull one field out, the `awk '{print $3}'` shape, where `@F` is zero-indexed so field three is `$F[2]`:

```console
$ perl -lane 'print $F[2]' app.log
```

Split on a comma instead of whitespace, the `awk -F,` shape:

```console
$ perl -F, -lane 'print "$F[0] -> $F[4]"' tracks.csv
```

Sum a column, the `awk '{s+=$N} END{print s}'` shape, using the match operator to pull the number out of each line:

```console
$ perl -ne '$sum += $1 if /latency_ms=(\d+)/; END { print "$sum\n" }' app.log
```

Count occurrences grouped by a key, which awk does with an associative array and Perl does with a hash:

```console
$ perl -lane '$c{$F[1]}++; END { print "$_ $c{$_}" for sort keys %c }' app.log
```

Edit every file in a tree in place, keeping a backup, the job that justifies learning `-i`:

```console
$ perl -i.bak -pe 's/127\.0\.0\.1/host.example.test/g' *.conf
```

The `END { }` block runs once after the last line, which is where totals and summaries print. There is a matching `BEGIN { }` block that runs before the first line, useful for a header or to set a variable.

:::tip
Reach for `-p` when every line should flow through with edits, and `-n` when you decide what to print. The difference is one letter and the automatic trailing `print`.
:::

## Text and File Processing

Beyond one-liners, the same machinery writes short scripts that open files, reshape records, and format reports. This is where Perl spends most of its working life.

### Read a File Line by Line, or Slurp It Whole

The line-at-a-time idiom reads one record at a time, so it handles a file far larger than memory. The diamond operator `<$fh>` returns the next line in scalar context, or every remaining line in list context.

```perl
open(my $fh, "<", "app.log") or die "open app.log: $!";
while (my $line = <$fh>) {
    chomp $line;
    next unless $line =~ /ERROR/;
    print "$line\n";
}
close($fh);
```

The three-argument `open` above separates the mode from the name, which is the safe form; `$!` holds the system error string when it fails. `chomp` removes the trailing newline from the line you just read.

When a file is small and you need the whole thing at once, for example to run a multiline regex across it, slurp it by clearing the input record separator in a local block:

```perl
my $text = do {
    local $/;                       # undef makes <$fh> return the whole file
    open(my $fh, "<", "config.ini") or die "open: $!";
    <$fh>;
};
```

Setting the record separator `$/` to undef makes the diamond return the entire file as one string. The `local` keyword limits that change to this block.

Write with the `>` mode to truncate or `>>` to append:

```perl
open(my $out, ">", "summary.txt") or die "write: $!";
print {$out} "lines: 42\n";
close($out);
```

### Here-Docs for Multiline Text

A here-doc is a block of literal text that runs to a marker you choose, the clean way to emit a template or a usage message. A quoted marker (`'END'`) stops variable interpolation; an unquoted one allows it.

```perl
my $node = "alpha";
print <<"REPORT";
Node:   $node
Status: healthy
REPORT
```

### Split, Join, and Format

`split` turns a string into a list on a pattern; `join` turns a list back into a string with a separator. Together they reshape delimited records. `sprintf` and its printing twin `printf` format numbers and columns with C-style templates.

```perl
my $csv = "T1,1.02,2.92,radar";
my @f   = split /,/, $csv;
my $tsv = join "\t", @f;                   # tab-separated

printf "%-8s %8.3f %8.3f\n", $f[0], $f[1], $f[2];
```

`split /,/` breaks the line into fields; a limit argument such as `split /,/, $csv, 3` caps the number of pieces. `%-8s` is a left-justified 8-wide string, `%8.3f` is an 8-wide float with three decimals, so columns line up.

:::note
`split` with the single-space pattern `' '` (a string, not a regex) is a special case that also strips leading whitespace and splits on runs of it, which matches how the shell and awk tokenize a line. The `-a` autosplit flag uses this same rule by default.
:::

## Modules and CPAN

A module is a reusable library; `use Module;` loads one at compile time and imports its functions. Perl ships with a large standard library, so many jobs need nothing extra. CPAN, the Comprehensive Perl Archive Network, is the public repository of community modules, one of the oldest and largest package ecosystems in any language.

### Installing Modules Without Fighting the System Perl

The modern installer is `cpanm` (the `App::cpanminus` distribution). The rule that saves you grief is never to install into the system Perl. Use `local::lib`, a mechanism that installs modules into a directory you own and sets the environment so Perl finds them there. That keeps your work out of the OS package manager's way and needs no root.

```console
$ cpanm --local-lib=~/perl5 local::lib && eval $(perl -I ~/perl5/lib/perl5 -Mlocal::lib)
$ cpanm JSON::PP Path::Tiny
```

For a project with a pinned set of dependencies, `cpanm --installdeps .` reads a `cpanfile` and installs exactly what it lists, the counterpart of a lockfile-driven install.

:::caution
`cpanm` as root writes into the system Perl and can overwrite modules the OS package manager owns, which breaks later OS updates. Install into a `local::lib` directory you own instead, and reserve the system Perl for what the system ships.
:::

### The Handful Worth Knowing

You can go a long way with the core modules alone. These are the ones to reach for first, core and CPAN both.

| Module | Core or CPAN | What you reach for it |
| --- | --- | --- |
| `JSON::PP` | core | Encode and decode JSON with no compiled dependency |
| `Data::Dumper` | core | Print a nested data structure to see its shape while debugging |
| `Getopt::Long` | core | Parse command-line options into variables |
| `File::Find` | core | Walk a directory tree |
| `Time::Piece` | core | Parse and format timestamps without a CPAN install |
| `Path::Tiny` | CPAN | Read, write, and walk files with one clean object interface |
| `JSON::XS` | CPAN | The fast compiled JSON codec for high volume |
| `Mojolicious` | CPAN | A full web framework when you are allowed to add one; see [Deploy a Perl Service](#deploy-a-perl-service) |

Decoding a line of JSON with the core codec, which needs no install on a stock system:

```perl
use JSON::PP;
my $data = decode_json('{"node":"alpha","latency_ms":12}');
print $data->{node}, "\n";     # alpha
```

:::tip
`perl -MData::Dumper -e 'print Dumper($ref)'` prints any structure's shape. When a reference does not hold what you expect, dump it before you guess.
:::

## A Short Note on Modern Perl

Perl of 2026 is more pleasant than its reputation. Three changes matter most for new code.

The `say` function prints with a trailing newline, so you stop typing `\n` on every line. Subroutine signatures let you name parameters in the declaration instead of unpacking the argument array `@_` by hand. Both, along with `strict` and `warnings`, switch on with a single version pragma.

```perl
use v5.36;

sub latency_class($ms) {
    return "slow" if $ms > 200;
    return "ok";
}

say latency_class(510);         # slow
```

`use v5.36;` enables `strict`, `warnings`, `say`, signatures, and the other features stabilized by that release. Any later version works too. The signature `($ms)` names the one parameter; no `my ($ms) = @_;` line is needed.

The other thing to settle in your head: Perl 5 and Raku are two languages. Raku, named Perl 6 during its long development, became its own language with a different syntax and runtime, and was renamed in 2019 to end the confusion. When someone says Perl in an operations context, they mean Perl 5, the one on your servers. This manual is Perl 5 throughout.

## Hands-On Labs

You work a real task from both ends: first as a progression of one-liners that answer questions about a log, then as a small script that parses the same log into a summary report. Every command here was run with Perl 5.44.0 on macOS arm64 against the fixture below.

### Lab 1: Build the Fixture

Create a sample log with a known shape. These are documentation values, not real hosts.

```console
$ cat > sample.log <<'EOF'
2026-09-01T10:15:02Z INFO  node=alpha svc=relay msg="started" latency_ms=12
2026-09-01T10:15:03Z WARN  node=alpha svc=relay msg="retry" latency_ms=48
2026-09-01T10:15:04Z ERROR node=bravo svc=gateway msg="timeout" latency_ms=510
2026-09-01T10:15:05Z INFO  node=bravo svc=gateway msg="ok" latency_ms=22
2026-09-01T10:15:06Z ERROR node=alpha svc=relay msg="drop" latency_ms=0
EOF
```

### Lab 2: A One-Liner Progression

Start with the simplest question and add one idea at a time. Each command builds on the last.

Show only the error lines:

```console
$ perl -ne 'print if /ERROR/' sample.log
```

```text
2026-09-01T10:15:04Z ERROR node=bravo svc=gateway msg="timeout" latency_ms=510
2026-09-01T10:15:06Z ERROR node=alpha svc=relay msg="drop" latency_ms=0
```

Pull the node name out of each error line with a capture:

```console
$ perl -ne 'print "$1\n" if /ERROR.*node=(\w+)/' sample.log
```

```text
bravo
alpha
```

Sum the latency across every line:

```console
$ perl -ne '$sum += $1 if /latency_ms=(\d+)/; END { print "total $sum ms\n" }' sample.log
```

```text
total 592 ms
```

Count the lines at each level, sorted by level name:

```console
$ perl -ne '$c{$1}++ if /\dZ\s+(\w+)/; END { print "$_ $c{$_}\n" for sort keys %c }' sample.log
```

```text
ERROR 2
INFO 2
WARN 1
```

Each step is the same read loop with one more idea: a capture, then an accumulator, then a hash keyed by a field. That is the whole method.

### Lab 3: A Report Script

A one-liner answers one question. When you want several numbers from one pass, save a script. Create `report.pl`:

```perl
#!/usr/bin/perl
use v5.36;

my (%count, %latency, $total);

while (my $line = <>) {
    next unless $line =~
        /\dZ\s+(?<lvl>\w+)\s+node=(?<node>\w+).*latency_ms=(?<ms>\d+)/;
    $count{ $+{lvl} }++;
    $latency{ $+{node} } += $+{ms};
    $total++;
}

say "lines parsed: $total";
say "";
say "by level:";
printf "  %-6s %3d  (%4.1f%%)\n", $_, $count{$_}, 100 * $count{$_} / $total
    for sort { $count{$b} <=> $count{$a} } keys %count;
say "";
say "latency sum by node:";
printf "  %-8s %6d ms\n", $_, $latency{$_} for sort keys %latency;
```

The empty diamond `<>` above reads from the files named on the command line, or from standard input when there are none, the same as `sed` and `awk`. One named-capture regex pulls three fields at once, and `next unless` skips any line that does not match. The sort block orders levels by descending count; `$a` and `$b` are the two items being compared.

Run it against the fixture:

```console
$ perl report.pl sample.log
```

```text
lines parsed: 5

by level:
  INFO     2  (40.0%)
  ERROR    2  (40.0%)
  WARN     1  (20.0%)

latency sum by node:
  alpha        60 ms
  bravo       532 ms
```

Because it reads the diamond, the same script works in a pipeline with no change:

```console
$ grep -v INFO sample.log | perl report.pl
```

### Lab 4: Edit Files in Place, Safely

The in-place flag rewrites files as it reads them. Always keep a backup until you have checked the result. Redact a sample address across a config, keeping the original as a `.bak`:

```console
$ printf 'bind 127.0.0.1\npeer 127.0.0.1\n' > node.conf
$ perl -i.bak -pe 's/127\.0\.0\.1/host.example.test/g' node.conf
$ cat node.conf
```

```text
bind host.example.test
peer host.example.test
```

The original survives as `node.conf.bak`. Diff the two before you delete the backup. Dropping the suffix (`-i` with no backup) is the step that loses data when the pattern is wrong, so add the suffix every time until the edit is proven.

## Deploy a Perl Service

A Perl script needs the interpreter present at run time, so you deploy the image, not a standalone binary. Both [Docker](/docs/docker/) Compose and plain [Kubernetes](/docs/kubernetes/) manifests apply directly. Helm does not apply here, because Helm packages a Kubernetes application for repeated, parameterized installs, and a programming language is not an application; once you have a real service with its own chart-worthy configuration, [the Helm Field Manual](/docs/helm/) covers packaging it.

### A Minimal Perl Service

For a real HTTP application, [Mojolicious](https://metacpan.org/dist/Mojolicious) is the common minimal framework: a single CPAN distribution with a built-in server, routing, and JSON handling, and it is already in [the handful worth knowing](#the-handful-worth-knowing). This manual's own argument for Perl, though, is that it needs no install step, so the service below answers a liveness check and a readiness check using only `IO::Socket::INET`, a core module that ships with every Perl:

```perl
#!/usr/bin/perl
use v5.36;
use IO::Socket::INET;

my $server = IO::Socket::INET->new(
    LocalAddr => '0.0.0.0',
    LocalPort => 8080,
    Proto     => 'tcp',
    Listen    => 16,
    ReuseAddr => 1,
) or die "cannot bind: $!";

say "listening on :8080";

while (my $client = $server->accept) {
    my $request_line = <$client>;
    while (my $header = <$client>) {
        last if $header =~ /^\r?\n$/;
    }
    my ($path) = $request_line =~ m{^GET\s+(\S+)\s+HTTP};
    my ($status, $body) =
        $path eq '/healthz' ? ('200 OK', 'ok')
      : $path eq '/readyz'  ? ('200 OK', 'ready')
      :                       ('404 Not Found', 'not found');
    print {$client} "HTTP/1.1 $status\r\n",
        "Content-Length: ", length($body), "\r\n",
        "Connection: close\r\n\r\n", $body;
    close $client;
}
```

This handles one connection at a time, which is enough for a health endpoint under a probe's light, periodic traffic. A real application under load needs `Mojolicious` or a forking or event-driven server; do not scale this pattern up as written.

### Containerize It

A multi-stage Dockerfile keeps the build context separate from what ships, even for an interpreted language with no compile step. Pin both base images; never use `latest`.

```dockerfile
FROM perl:5.44.0-slim-trixie AS builder
WORKDIR /build
COPY trackhealth.pl .
RUN perl -c trackhealth.pl

FROM perl:5.44.0-slim-trixie
RUN apt-get update && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/*
RUN useradd --no-create-home --uid 10001 --user-group trackhealth
COPY --from=builder /build/trackhealth.pl /app/trackhealth.pl
USER 10001
WORKDIR /app
EXPOSE 8080
ENTRYPOINT ["perl", "trackhealth.pl"]
```

`perl -c` in the builder stage syntax-checks the script before it ever reaches the runtime image, the same check [Lab 1's fixture work](#lab-1-build-the-fixture) and every lab in this manual relies on implicitly. If your service needs CPAN modules, add a `cpanm --local-lib=/usr/local` install in the builder stage and copy that directory into the runtime stage alongside the script, the same `local::lib` pattern [Installing Modules Without Fighting the System Perl](#installing-modules-without-fighting-the-system-perl) covers.

### With Docker Compose

```yaml
services:
  trackhealth:
    build: .
    image: trackhealth:0.1.0
    ports:
      - "8080:8080"
    healthcheck:
      test: ["CMD", "curl", "-f", "http://127.0.0.1:8080/healthz"]
      interval: 10s
      timeout: 3s
      retries: 3
    restart: unless-stopped
```

The service holds no state, so no named volume is needed. Build and start it:

```console
$ docker compose up -d
```

Confirm the container is healthy:

```console
$ docker compose ps
```

Prove it answers:

```console
$ curl -f http://127.0.0.1:8080/healthz
```

### On Kubernetes With Manifests

A Perl service needs nothing beyond a Deployment and a Service: a Namespace to isolate it, resource requests so the scheduler can place it, a readiness probe that gates traffic, a liveness probe that restarts a stuck process, and a non-root security context.

```yaml
apiVersion: v1
kind: Namespace
metadata:
  name: trackhealth
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: trackhealth
  namespace: trackhealth
spec:
  replicas: 2
  selector:
    matchLabels:
      app: trackhealth
  template:
    metadata:
      labels:
        app: trackhealth
    spec:
      securityContext:
        runAsNonRoot: true
        runAsUser: 10001
      containers:
        - name: trackhealth
          image: registry.example.test/trackhealth:0.1.0
          ports:
            - containerPort: 8080
          resources:
            requests:
              cpu: "100m"
              memory: "32Mi"
          readinessProbe:
            httpGet:
              path: /readyz
              port: 8080
            initialDelaySeconds: 2
            periodSeconds: 5
          livenessProbe:
            httpGet:
              path: /healthz
              port: 8080
            initialDelaySeconds: 5
            periodSeconds: 10
---
apiVersion: v1
kind: Service
metadata:
  name: trackhealth
  namespace: trackhealth
spec:
  selector:
    app: trackhealth
  ports:
    - port: 8080
      targetPort: 8080
```

Apply it:

```console
$ kubectl apply -f manifests.yaml
```

Confirm both replicas come up:

```console
$ kubectl get pods -n trackhealth
```

Confirm the Deployment reports every replica available:

```console
$ kubectl get deployment -n trackhealth
```

These steps are a lab starting point. Production needs real TLS instead of a bare HTTP port, secrets kept out of the image and the manifest, and a server that handles more than one connection at a time, which is where Mojolicious earns its place. [The TLS Certificates manual](/docs/tls_certificates/) and [the Secrets manual](/docs/secrets/) cover the first two.

## When It Breaks

### `Global symbol "$x" requires explicit package name`

Symptom: the script dies at compile time with `Global symbol "$x" requires explicit package name`. Cause: `use strict` is on and `$x` was never declared. Fix: declare it with `my $x`, or fix the typo in the variable name that made Perl think it was a different, undeclared one.

### `Use of uninitialized value` Warning

Symptom: `Use of uninitialized value` appears under `use warnings`. Cause: a variable or a regex capture is undef where you expected a value, usually because a match did not succeed or a hash key does not exist. Fix: guard with `next unless defined $x`, or check that the match itself succeeded before reading `$1` or `%+`.

### `Can't locate Foo/Bar.pm in @INC`

Symptom: the script dies with `Can't locate Foo/Bar.pm in @INC`. Cause: the module is not installed, or it is installed somewhere Perl is not looking. Fix: install it with `cpanm Foo::Bar` into a `local::lib`, or add its path explicitly with `-I`.

### In-Place Edit Emptied the File

Symptom: after `perl -i -pe '...'`, the file is empty or missing the content you needed. Cause: the pattern rewrote the whole line instead of the part you intended, or `-i` ran with no backup suffix. Fix: restore from the `.bak` file; anchor the pattern more precisely and always use `-i.bak` until an edit is proven safe.

### One-Liner Prints Nothing

Symptom: a one-liner built with `-n` produces no output at all. Cause: `-n` suppresses the automatic trailing print, and the script never called `print` explicitly. Fix: add an explicit `print`, or switch to `-p`, which prints `$_` automatically at the end of each pass.

### Fields Are Off by One

Symptom: a value that should be in `$F[3]` is actually in `$F[2]`, or the reverse. Cause: `@F` is zero-indexed, so awk's `$3` is Perl's `$F[2]`. Fix: subtract one from every awk field number when porting a one-liner.

### Regex Matches Too Much

Symptom: a substitution or match consumes far more of the line than intended. Cause: a greedy `.*` ran past the stop point you had in mind, because `.*` always tries to match as much as possible first. Fix: make it lazy with `.*?`, or replace `.` with a specific character class that cannot cross the boundary you care about.

### Numbers Compared as Strings or Sorted Wrong

Symptom: a numeric comparison or sort gives an answer that is correct for strings but wrong for numbers, for example `"10" lt "9"` being true. Cause: `eq`, `lt`, and a plain `sort` compare their operands as strings. Fix: use `==` and `<` for numeric comparisons, and `sort { $a <=> $b } @list` for a numeric sort.

## Bridge From Your Experience

You already know this material in another tool. The table maps each idiom to its Perl form so you can read and write it today.

| You know | In Perl |
| --- | --- |
| `grep PATTERN file` | `perl -ne 'print if /PATTERN/' file` |
| `sed 's/a/b/g' file` | `perl -pe 's/a/b/g' file` |
| `sed -i.bak 's/a/b/' file` | `perl -i.bak -pe 's/a/b/' file` |
| `awk '{print $3}'` | `perl -lane 'print $F[2]'` (zero-indexed) |
| `awk -F, '{print $1}'` | `perl -F, -lane 'print $F[0]'` |
| `awk '{s+=$1} END{print s}'` | `perl -lane '$s += $F[0]; END { print $s }'` |
| Python dict, Go map | A Perl hash `%h`, element `$h{key}` |
| Python list, Go slice | A Perl array `@a`, element `$a[0]` |
| `len(x)` | Scalar context: `my $n = @a` or `scalar @a` |
| `"".join(list)` | `join "", @list` |
| `str.split(",")` | `split /,/, $str` |
| f-string `f"{x}"` | Double-quoted string interpolation `"$x"` |
| Python `re`, Go `regexp` | The native match `$s =~ /.../` and `s///` |
| `json.loads` | `decode_json(...)` from `JSON::PP` |
| `print(x)` | `say $x` under `use v5.36` |

The one difference that bites a Python or Go reader: context. An array used where a scalar is expected gives its length, not its first element or an error. When a result surprises you, ask which context the expression ran in.

## Quick Reference

| Idiom | What it does |
| --- | --- |
| `$x`, `@a`, `%h` | Scalar, array, hash; element is `$a[0]`, `$h{k}` |
| `my $x`, `use strict; use warnings;` | Lexical declaration and the two safety pragmas |
| `use v5.36;` | Turn on strict, warnings, say, and signatures |
| `$s =~ /re/`, `$s =~ s/a/b/g` | Match, global substitute |
| `(?<name>...)` then `$+{name}` | Named capture and its value |
| `tr/a-z/A-Z/` | Transliterate or count characters |
| `qr/.../`, `/.../x` | Precompiled pattern, extended readable form |
| `perl -ne '...'`, `perl -pe '...'` | Read loop without and with auto-print |
| `perl -i.bak -pe '...'` | Edit files in place, keeping a backup |
| `perl -lane '...'`, `perl -F, -lane '...'` | Autosplit on whitespace, on a comma |
| `BEGIN { }`, `END { }` | Run once before the first line, after the last |
| `open(my $fh, "<", $f) or die "$!"` | Three-argument open with the error string |
| `while (my $l = <$fh>)`, `chomp` | Line loop, strip the newline |
| `local $/; my $all = <$fh>` | Slurp a whole file into one string |
| `split /,/, $s`, `join "\t", @f` | String to list, list to string |
| `printf "%-8s %6.2f\n", ...` | Formatted columns |
| `<<"END" ... END` | Here-doc for multiline text |
| `decode_json`, `Dumper($ref)` | Parse JSON, inspect a structure |
| `cpanm --local-lib=~/perl5 Mod` | Install a module into a directory you own |
| `perl -c script.pl` | Syntax-check without running |
| `docker build -t <image> .`, `docker compose up -d` | Build the image, start the service |
| `kubectl apply -f manifests.yaml` | Apply the Deployment and Service |

## Sources

- [perlintro](https://perldoc.perl.org/perlintro): the official short introduction to the language.
- [perlrun](https://perldoc.perl.org/perlrun): the command-line switches, `-e`, `-n`, `-p`, `-i`, `-a`, `-F`, `-l`.
- [perlre](https://perldoc.perl.org/perlre): the regular-expression reference.
- [perlretut](https://perldoc.perl.org/perlretut): the regular-expression tutorial.
- [perldata](https://perldoc.perl.org/perldata): scalars, arrays, hashes, and context.
- [perlreftut](https://perldoc.perl.org/perlreftut): references and nested data structures.
- [open](https://perldoc.perl.org/functions/open): the three-argument open and file modes.
- [perlootut](https://perldoc.perl.org/perlootut) and [feature](https://perldoc.perl.org/feature): signatures, `say`, and version pragmas.
- [App::cpanminus](https://metacpan.org/pod/App::cpanminus) and [local::lib](https://metacpan.org/pod/local::lib): installing modules without touching the system Perl.
- [The Comprehensive Perl Archive Network](https://www.cpan.org/): the module repository this manual's CPAN examples pull from.
- [Mojolicious](https://metacpan.org/dist/Mojolicious): the common minimal web framework referenced in the deploy section, and its current release.
- [Official Perl Docker image](https://hub.docker.com/_/perl): base image variants and tags, including the Debian codename used in the deploy section.
- [Kubernetes liveness, readiness, and startup probes](https://kubernetes.io/docs/concepts/configuration/liveness-readiness-startup-probes/): probe semantics and configuration fields.
