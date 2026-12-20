---
title: "Perl Field Manual"
description: "Sigils and context, the regex engine, one-liners, and file processing, through hands-on log-munging labs, to writing Perl you can trust and deploying it."
sidebar:
  label: "Perl"
  order: 113
---

Download the [Perl PDF](/field-manuals/perl.pdf) for offline use, the [EPUB](/field-manuals/epub/perl.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#perl-field-manual).

## About This Manual

This manual covers Perl 5 as a text tool for platform work: the variable model (sigils and context), regular expressions, one-liners that replace `grep`, `sed` and `awk`, file processing, modules from CPAN, hands-on labs, and a small containerized service. It is for an engineer who already writes shell or Python scripts and needs to read, fix or write Perl. It assumes you know what a shell pipe, a regular expression and a hash table are. [The Regex manual](/docs/regex/) covers pattern syntax across tools in more depth, and [the Shell and Coreutils manual](/docs/shell_coreutils/) covers the pipelines that the one-liners here replace.

Where to go first: to fix a log or config file from the command line, read [Replace grep, sed and awk With One-Liners](#replace-grep-sed-and-awk-with-one-liners). To read a script someone else wrote, read [Purpose and Scope](#purpose-and-scope). To fix an error message, go to [Failure Modes and Fixes](#failure-modes-and-fixes). The manual was checked against the official Perl documentation on 2026-12-12. The current stable release is Perl 5.44.0, released 2026-07-15, and the lab output shown comes from Perl 5.44.0 on macOS arm64.

## Purpose and Scope

Perl is a general-purpose interpreted language, first released in 1987, built for processing text. You meet it on servers because many Linux distributions install it for their own tools, and because older automation (build scripts, log parsers, monitoring checks) is often written in it. Its main use in platform work today is short programs that read text, match patterns and write reshaped text.

Perl 5 is the language this manual covers. Raku, called Perl 6 during its development, is a separate language with a different syntax and runtime; it was renamed in 2019 to end the confusion. When someone says "Perl" in an operations context, they mean Perl 5.

Five ideas explain most of the language. The rest of the manual depends on them.

### Sigils Mark Scalars, Arrays and Hashes

A sigil is the punctuation mark in front of a variable name that says what kind of variable it is. A `$` marks a scalar, which holds one value: a number, a string or a reference. A `@` marks an array, an ordered list indexed from zero. A `%` marks a hash, a set of key-value pairs with no fixed order, the same as a Python dict or a Go map. The three kinds have separate namespaces, so `$count`, `@count` and `%count` are three unrelated variables.

```perl
my $node   = "alpha";             # scalar
my @levels = ("INFO", "WARN");    # array
my %seen   = (alpha => 1, bravo => 3);  # hash
```

### Element Access Uses the Sigil of the Result

To read one element from an array or a hash, you use the sigil of the value you get back, not the sigil of the container. One element of `@levels` is a scalar, so you write `$levels[0]`. One value in `%seen` is a scalar, so you write `$seen{alpha}`. The sigil describes the result.

```perl
my $first = $levels[0];     # "INFO", a scalar out of an array
my $hits  = $seen{bravo};   # 3, a scalar out of a hash
my @keys  = keys %seen;     # a list out of a hash
```

### Scalar Context and List Context

Every expression runs in either scalar context or list context, and many operators return something different in each. This is the most common source of surprise in Perl. An array in list context gives its elements. The same array in scalar context gives its length. The left side of an assignment sets the context, so the variable you assign to decides what the right side returns.

```perl
my @items = ("a", "b", "c");
my $n     = @items;            # scalar context
my ($x)   = @items;            # list context
print "n=$n x=$x\n";           # n=3 x=a
```

A scalar on the left forces scalar context, so `@items` returns its length, 3. A list on the left (the parentheses around `$x`) forces list context, so `$x` takes the first element.

### References Build Nested Data

A reference is a scalar that points at another value. You need references to build nested data, because an array or hash placed directly inside another array or hash flattens into it. You take a reference with a backslash (`\@items`), create an anonymous array or hash with `[ ]` or `{ }`, and follow a reference with the arrow `->`.

```perl
my %track = (
    id    => "T1",
    pos   => [ 1.02, 2.92 ],                # an array ref
    meta  => { src => "radar", conf => 9 }, # a hash ref
);
print $track{pos}[0], "\n";     # 1.02
print $track{meta}{src}, "\n";  # radar
```

Between two subscripts the arrow is optional, so `$track{pos}[0]` means the same as `$track{pos}->[0]`.

### Catch Mistakes With `strict` and `warnings`

A pragma is a directive that changes how Perl compiles your code. Two pragmas turn Perl from a loose scripting language into a checked one. `use strict` makes you declare every variable with `my` and rejects undeclared globals, so a typo in a variable name stops the script at compile time. `use warnings` reports undefined values, strings used as numbers and other likely mistakes at run time. A variable declared with `my` has lexical scope: it exists only inside the enclosing block, the same as `let` in other languages.

Put these three lines at the top of every script you keep: the shebang line (the `#!` line that tells the system which interpreter runs the file) and the two pragmas.

```perl
#!/usr/bin/perl
use strict;
use warnings;

my $count = 0;
```

:::note
One-liners usually skip `strict` and `warnings` because they are short and run once. A version declaration such as `use v5.36;` turns on `strict` and `warnings` for you, along with newer features. [Write Modern Perl With a Version Declaration](#write-modern-perl-with-a-version-declaration) covers it.
:::

## Check Your Perl and Run a Script

Before you write anything, confirm which Perl the machine has and how to run a file with it. The interpreter is the `perl` command; the language is Perl.

Print the interpreter version:

```console
$ perl -v
```

Near the top, the output names the version, for example `This is perl 5, version 44, subversion 0 (v5.44.0)`.

Run a script by passing it to the interpreter:

```console
$ perl report.pl sample.log
```

To run a script as a command (`./report.pl`), it needs the shebang line and the execute bit. Set the execute bit:

```console
$ chmod +x report.pl
```

The shebang `#!/usr/bin/perl` always uses the system Perl. Use `#!/usr/bin/env perl` instead when you want the first `perl` on the `PATH`, for example one you installed yourself.

Check a script for syntax errors without running it. The `-c` flag compiles the file and stops:

```console
$ perl -c report.pl
```

A clean file prints `report.pl syntax OK`. The `-c` flag still runs `BEGIN` blocks and `use` statements, so it loads every module the script names. That makes it a quick test for missing modules too.

Read the documentation for a built-in function, here `split`:

```console
$ perldoc -f split
```

The `perldoc` command reads the documentation that ships with Perl. Some Linux distributions package it separately; on Debian and Ubuntu, install the `perl-doc` package if `perldoc` reports that the documentation is missing.

## Write Modern Perl With a Version Declaration

Most Perl you find on servers was written in an older style. Code you write today can use newer features that remove boilerplate. You turn them on with a version declaration at the top of the file.

```perl
use v5.36;

sub latency_class($ms) {
    return "slow" if $ms > 200;
    return "ok";
}

say latency_class(510);         # slow
```

`use v5.36;` does three things. It refuses to run on a Perl older than 5.36. It turns on `strict` and `warnings`. It enables the features in that version's feature bundle, including `say` and subroutine signatures. Any later version number works the same way.

The `say` function prints its arguments with a trailing newline, so you stop typing `\n`. A subroutine signature names the parameters in the declaration. Without one, a subroutine reads its arguments from the array `@_`, and older code starts with a line such as `my ($ms) = @_;`. With the signature `($ms)`, that line is not needed, and Perl reports an error if the caller passes the wrong number of arguments.

## Match and Rewrite Text With Regular Expressions

Regular expressions are part of Perl's syntax, not a separate library. You bind a pattern to a string with the `=~` operator. When you leave out the string, a match runs against the default variable `$_`, which holds the current line in a read loop. Many other languages copied Perl's pattern syntax, so the patterns here also work, with small differences, in Python, in Go and in tools built on PCRE (Perl Compatible Regular Expressions, a C library). [The Regex manual](/docs/regex/) covers the differences between those flavors.

### Match a Pattern and Capture Parts of It

A match in list context returns its capture groups. A match in scalar or boolean context returns whether it matched. Each pair of parentheses captures into a numbered variable, `$1`, `$2` and so on.

```perl
my $line = "node=bravo svc=gateway latency_ms=510";

if ($line =~ /latency_ms=(\d+)/) {
    print "latency is $1 ms\n";          # latency is 510 ms
}

my ($node, $svc) = $line =~ /node=(\w+)\s+svc=(\w+)/;
print "$node / $svc\n";                  # bravo / gateway
```

The `if` runs the match in boolean context: it tests whether the pattern matched, and `$1` then holds the first group. The second match runs in list context: it returns the captures, and the assignment puts them into two scalars at once.

Read `$1` only after a match that you know succeeded. When a match fails, `$1` keeps its value from the last successful match, so a line that does not match can report data from an earlier line.

### Name Capture Groups Instead of Numbering Them

Numbered captures shift when you add a group to a pattern. Name them with `(?<name>...)` and read them from the `%+` hash. A named group says what it holds and does not change when you reorder the pattern.

```perl
my $line = "2026-09-01T10:15:04Z ERROR node=bravo";

if ($line =~ /(?<lvl>\w+)\s+node=(?<node>\w+)/) {
    print "$+{lvl} on $+{node}\n";   # ERROR on bravo
}
```

### Change How a Pattern Matches With Modifiers

A modifier is a letter after the closing delimiter that changes how the pattern runs. These five cover most daily work.

| Modifier | What it changes |
| --- | --- |
| `i` | Case-insensitive match |
| `g` | Global: find or replace every occurrence, not only the first |
| `m` | Multiline: `^` and `$` match at every line break inside the string |
| `s` | Single line: `.` also matches a newline |
| `x` | Extended: ignore whitespace and allow `#` comments inside the pattern |

The `x` modifier lets you lay a long pattern out over several lines with a comment on each part:

```perl
my $re = qr/
    (?<ts>   \S+ ) \s+     # timestamp
    (?<lvl>  \w+ ) \s+     # log level
    node= (?<node> \w+ )   # node name
/x;
```

The `qr//` operator compiles a pattern into a scalar. You can reuse that scalar in several matches or insert it into a larger pattern, so one pattern definition serves the whole script.

### Replace Text With `s///` and Map Characters With `tr///`

The substitution operator `s///` replaces matched text. Three modifiers change what it does. `g` replaces every occurrence. `e` evaluates the replacement as Perl code. `r` returns a changed copy and leaves the original string unchanged.

```perl
my $path = "/var/log/relay/alpha.log";

(my $safe = $path) =~ s{/}{_}g;          # replace every slash with underscore
my $up = $path =~ s/alpha/bravo/r;       # r returns a changed copy, leaves $path alone

my $text = "cost is 40 and 60";
$text =~ s/(\d+)/$1 * 2/ge;              # e evaluates the replacement as code
print "$text\n";                         # cost is 80 and 120
```

The first substitution uses `{}` as delimiters instead of `/`. Any pair of delimiters works, and choosing one that does not appear in the pattern saves you from escaping every slash as `\/`.

The transliteration operator `tr///` (also written `y///`) maps one set of characters to another, one character at a time. It does not use regular-expression syntax. It returns the number of characters it matched, so with an empty replacement list it counts characters without changing the string.

```perl
my $s = "Relay Node ALPHA";
(my $upper = $s) =~ tr/a-z/A-Z/;    # RELAY NODE ALPHA
my $vowels = ($s =~ tr/aeiouAEIOU//);  # count vowels without changing $s
print "$upper ($vowels vowels)\n";
```

:::caution
A greedy pattern such as `.*` matches as much text as it can. In a global substitution it can replace far more of each line than you intended. Anchor the pattern, use a specific character class instead of `.`, and test the substitution on sample lines before you run it in place on real files.
:::

## Replace `grep`, `sed` and `awk` With One-Liners

A one-liner is a complete Perl program passed on the command line with `-e`. A few flags wrap that program in a loop over input lines, which makes `perl` a replacement for `grep`, `sed` and `awk` with one regex syntax for all three jobs. These flags cover most one-liners:

| Flag | What it does |
| --- | --- |
| `-e` | Take the program from the next argument instead of from a file |
| `-E` | Like `-e`, but also enable all optional features, such as `say` |
| `-n` | Run the program once for every input line, with the line in `$_`; print nothing automatically |
| `-p` | Like `-n`, but print `$_` after each line, so edits pass through |
| `-i` | Edit files in place; `-i.bak` keeps a backup copy first |
| `-a` | Split each line on whitespace into the array `@F` (autosplit) |
| `-F` | Set the autosplit pattern, for example a comma or a tab; implies `-a` and `-n` |
| `-l` | Remove the line ending from each input line and add one to each `print` |
| `-0777` | Read each file as one string instead of line by line |

Single-letter flags combine into one bundle, such as `-lane`. Put the `e` last, because the program text follows it. Always wrap the program in single quotes so the shell does not expand `$_`, `$1` or other Perl variables before Perl sees them.

The figure shows the loop that `-n` or `-p` builds around your program, and where `-l`, `-a`, `BEGIN` and `END` fit into it.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/perl-light.svg" alt="What perl -lane or perl -lpe does with your program. A BEGIN block runs once before any input. Then, for every input line: Perl reads the line into $_, the -l flag strips the newline, the -a flag splits the line into the array @F, and your -e code runs. With -p, Perl then prints $_; with -n it prints nothing unless your code does. Perl then reads the next line. When there is no more input, the END block runs once, which is where totals and summaries print." width="760" height="466" loading="lazy" />
  <img class="fig-d" src="/diagrams/perl-dark.svg" alt="" aria-hidden="true" width="760" height="466" loading="lazy" />
  <figcaption>Your -e code is only the middle of the loop: -n or -p supplies the read, -l and -a prepare the line, and -p adds the print. BEGIN and END sit outside the loop and run once each.</figcaption>
</figure>

Print the lines that match a pattern, the `grep` job:

```console
$ perl -ne 'print if /ERROR/' app.log
```

Replace text on every line, the `sed` job:

```console
$ perl -pe 's/\bWARN\b/WARNING/g' app.log
```

Print one field, the `awk '{print $3}'` job. `@F` counts from zero, so field three is `$F[2]`:

```console
$ perl -lane 'print $F[2]' app.log
```

Split on a comma instead of whitespace, the `awk -F,` job:

```console
$ perl -F, -lane 'print "$F[0] -> $F[4]"' tracks.csv
```

Sum a number found anywhere on the line, the `awk '{s+=$N} END{print s}'` job. The match captures the number into `$1`:

```console
$ perl -ne '$sum += $1 if /latency_ms=(\d+)/; END { print "$sum\n" }' app.log
```

Count lines by the value of field two (the log level in the lab fixture), which awk does with an associative array and Perl does with a hash:

```console
$ perl -lane '$c{$F[1]}++; END { print "$_ $c{$_}" for sort keys %c }' app.log
```

Join lines that continue on an indented next line. With `-0777` the whole file is one string, so the pattern can match across line breaks:

```console
$ perl -0777 -pe 's/\n\s+/ /g' app.log
```

Edit every `.conf` file in the current directory in place, keeping a backup of each. The pattern matches the address only as the whole value of a `key value` line, so `127.0.0.10` and comments stay unchanged; [Lab 4](#lab-4-edit-a-file-in-place-with-a-backup) shows why that matters:

```console
$ perl -i.bak -pe 's/^(\w+\s+)127\.0\.0\.1$/${1}host.example.test/' *.conf
```

An `END { }` block runs once after the last input line, which is where totals and summaries print. A `BEGIN { }` block runs once before the first line, for a header or a starting value.

Unlike `sed -i`, Perl's `-i` flag behaves the same on Linux and macOS, so a script that edits files in place does not need a separate form for each system.

:::tip
Use `-p` when every line passes through, edited or not. Use `-n` when you decide which lines to print. The only difference is the automatic `print` after each line.
:::

## Edit Files in Place With One-Liners

The one-liners above answer questions about a file. Most of the time on a real machine you need to change one: fix a setting on line 40, comment out a block, add a line after a section header, or rename a host in thirty files. These recipes do that with the same flags. Each edit that uses `-i.bak` keeps the original next to the file, so you can compare and restore. Test every edit without `-i` first and read the output.

### Target One Line or a Range of Lines

The variable `$.` holds the current line number, so a condition on it limits an edit to one line. Print every line that mentions `TODO` with its line number first, to find the line you want:

```console
$ perl -ne 'print "$.: $_" if /TODO/' app.conf
```

Change a setting only on line 12, and leave the same text elsewhere in the file alone. The original stays in `app.conf.bak`:

```console
$ perl -i.bak -pe 's/^port=.*/port=8443/ if $. == 12' app.conf
```

The next command removes line 12 from the file. Check the line number with the command above first, because a wrong number deletes the wrong line:

```console
$ perl -i.bak -ne 'print unless $. == 12' app.conf
```

The range operator `..` is true from a line that matches its left pattern through the next line that matches its right pattern. Print every certificate block from a file that mixes certificates with other text, such as a log or a bundle:

```console
$ perl -ne 'print if /^-----BEGIN CERTIFICATE-----/ .. /^-----END CERTIFICATE-----/' bundle.pem
```

### Add, Change and Remove Lines in Config Files

Configuration files hide their live settings among comments. Print only the lines that take effect, dropping comments, indented comments and blank lines:

```console
$ perl -ne 'print unless /^\s*(#|$)/' sshd_config
```

Insert a line before a section header. With `-p`, anything you `print` comes out before the current line:

```console
$ perl -i.bak -pe 'print "# managed by ops\n" if /^\[server\]/' app.ini
```

Insert a line after a section header instead, by appending to `$_` before `-p` prints it:

```console
$ perl -i.bak -pe '$_ .= "timeout=30\n" if /^\[server\]/' app.ini
```

Set a directive whether the file has it commented out or not. The pattern `^#?\s*` accepts `PermitRootLogin`, `#PermitRootLogin` and `# PermitRootLogin`, and the replacement writes one live line. Edit a root-owned file with `sudo`, and check the result with the service's own test before you reload it (for this file, `sudo sshd -t`):

```console
$ sudo perl -i.bak -pe 's/^#?\s*(PermitRootLogin)\s.*/$1 no/' /etc/ssh/sshd_config
```

Change one value in a YAML file and keep its indentation. The capture keeps everything up to the number, so the line stays at the same depth:

```console
$ perl -i.bak -pe 's/^(\s*replicas:\s*)\d+/${1}3/' deployment.yaml
```

This is safe only when the key appears once. When the file has several documents or the same key at several depths, use yq, which understands the structure; [the jq and yq manual](/docs/jq_yq/) shows how.

Remove trailing spaces and tabs from every line, a common review and lint complaint:

```console
$ perl -i.bak -pe 's/[ \t]+$//' notes.md
```

### Edit Across Lines With `-0777`

A line-by-line loop cannot see a block that spans lines. With `-0777`, Perl reads the whole file into `$_` at once, so one substitution can match a block. Two modifiers matter: `m` lets `^` match at the start of every line, and `s` lets `.` match newlines. The examples use a Terraform file with a block to remove:

```hcl
variable "old_name" {
  description = "Old"
  type        = string
}
```

The next command deletes that whole block, from its first line to the closing brace at the start of a line, plus one blank line after it. The lazy `.*?` stops at the first such brace, so the following block survives:

```console
$ perl -0777 -i.bak -pe 's/^variable "old_name" \{\n.*?^\}\n\n?//ms' variables.tf
```

Comment the block out instead of deleting it. The `e` modifier runs the replacement as code: an inner `s{^}{# }gmr` puts `# ` at the start of every line of the captured block and returns the changed copy:

```console
$ perl -0777 -i.bak -pe 's/^(variable "old_name" \{\n.*?^\}\n)/$1 =~ s{^}{# }gmr/mse' variables.tf
```

Read the result with `diff variables.tf.bak variables.tf` before you run anything that uses the file.

### Edit Many Files at Once

A rename across a repository needs the list of files that contain the old text, passed safely to one Perl process. Null-separated names survive spaces and newlines in file names. `--null` makes `grep` end each file name with a null byte, and `xargs -0` reads that list. Write `--null` in full: GNU `grep` also accepts `-Z`, but on macOS and the BSDs `-Z` means "decompress", not "null". Replace a host name in every file that contains it, keeping a `.bak` of each changed file:

```console
$ grep -rl --null 'old\.example\.test' . | xargs -0 perl -pi.bak -e 's/old\.example\.test/new.example.test/g'
```

ripgrep produces the same list with `-0` and skips files that `.gitignore` excludes:

```console
$ rg -l -0 'old\.example\.test' | xargs -0 perl -pi.bak -e 's/old\.example\.test/new.example.test/g'
```

`find` selects files by name instead of by content. Every file it passes to `perl -i.bak` gets a backup, including files where nothing matched:

```console
$ find . -name '*.conf' -type f -exec perl -pi.bak -e 's/old\.example\.test/new.example.test/g' {} +
```

Count how many replacements an edit made. `s///g` returns the number of substitutions, the `END` block runs after the last file, and the total goes to standard error because `-i` redirects standard output into the file being edited:

```console
$ perl -i.bak -pe '$n += s/old\.example\.test/new.example.test/g; END { print STDERR "$n replacements\n" }' *.conf
```

After you have compared the results, remove the backups. This deletes every file ending in `.bak` under the current directory, including backups you made earlier for other reasons, so list them first by running the command without `-delete`:

```console
$ find . -name '*.bak' -type f -delete
```

### Count, Deduplicate and Extract

Print each line the first time it appears and drop later repeats, keeping the original order, which `sort -u` does not. `$seen{$_}++` is 0 (false) the first time a line appears and true after:

```console
$ perl -ne 'print unless $seen{$_}++' hosts.txt
```

Print every match on a line, not only the first. A `//g` match in a `while` loop returns each match in turn, here every link target in an HTML page:

```console
$ perl -lne 'print $1 while /href="([^"]+)"/g' page.html
```

Pull named fields out of log lines and print them in a new order. `-E` enables `say`, and `%+` holds the named captures:

```console
$ perl -nE 'say "$+{user} $+{ip}" if /user=(?<user>\S+) from (?<ip>[\d.]+)/' auth.log
```

Combine `-F` with a numeric test on a field. This prints the regular user accounts, those with a user ID of 1000 or more, from `/etc/passwd`:

```console
$ perl -F: -lane 'print $F[0] if $F[2] >= 1000' /etc/passwd
```

`-00` turns on paragraph mode: each record is a block of lines separated by blank lines. Print every paragraph that mentions `ERROR`, such as a multi-line stack trace in a log:

```console
$ perl -00 -ne 'print if /ERROR/' app.log
```

### Find Characters You Cannot See

Some characters look like others or do not show at all: a typographic dash in place of a hyphen, a non-breaking space, a byte-order mark. They break scripts, YAML and command lines pasted from documents. Perl reads bytes unless you tell it the input is UTF-8, so a pattern for a Unicode character needs `-CSD`: `S` sets UTF-8 on standard input, output and error, and `D` sets it on every file Perl opens, including the files `-n` reads.

List every line that holds an en dash (U+2013) or an em dash (U+2014), with the file name and line number. `$.` does not restart for each file on its own; `close ARGV if eof` resets it at the end of each file:

```console
$ perl -CSD -ne 'print "$ARGV:$.: $_" if /[\x{2013}\x{2014}]/; close ARGV if eof' *.md
```

List every line that holds any character outside ASCII. Every byte of a multi-byte character is above `\x7F`, so this test works on bytes and needs no `-C`:

```console
$ perl -ne 'print "$ARGV:$.: $_" if /[^\x00-\x7F]/; close ARGV if eof' *.md
```

Use the same test as a gate in a script or a continuous integration (CI) job. The command exits with status 1 at the first file that holds an en or em dash, and 0 when none does:

```console
$ perl -CSD -ne 'exit 1 if /[\x{2013}\x{2014}]/' *.md
```

A byte-order mark (BOM) is three invisible bytes, `EF BB BF`, that some Windows editors put at the start of a UTF-8 file. It breaks shebang lines and makes some YAML and JSON parsers reject the first key. List the files that start with one:

```console
$ perl -ne 'print "$ARGV\n" if $. == 1 && /^\xEF\xBB\xBF/; close ARGV if eof' *.yaml
```

Remove the mark from the first line of a file, keeping a backup:

```console
$ perl -i.bak -pe 's/^\xEF\xBB\xBF// if $. == 1' config.yaml
```

Replace every IPv4 address in a log with a placeholder before you share it:

```console
$ perl -pe 's/\b(?:\d{1,3}\.){3}\d{1,3}\b/<ip>/g' app.log
```

### Use Perl Where Linux and macOS Tools Differ

Perl behaves the same on Linux and macOS, and it is installed on nearly every Unix machine, so it fills gaps where the GNU and BSD tools disagree or a tool is missing. [The Shell and Coreutils manual](/docs/shell_coreutils/) covers the native forms of each tool.

Sleep for a fraction of a second. `select` with three undefined sets and a timeout waits for that many seconds, fractions included:

```console
$ perl -e 'select(undef, undef, undef, 0.25)'
```

Run a command with a time limit on a machine without `timeout`, such as a stock Mac. `alarm` sets a timer, and `exec` replaces Perl with the command, which keeps the timer. When it fires, the command is killed by `SIGALRM` and the exit status is 142 (128 plus signal 14):

```console
$ perl -e 'alarm shift; exec @ARGV' 5 nc -z 192.0.2.10 22
```

Print the current time as seconds since the Unix epoch (1970-01-01 UTC):

```console
$ perl -le 'print time'
```

Turn an epoch timestamp into an ISO 8601 date in UTC, the same way on every system. GNU `date` and BSD `date` need different flags for this:

```console
$ perl -MPOSIX -le 'print strftime("%Y-%m-%dT%H:%M:%SZ", gmtime(1700000000))'
```

Read one field from a JSON file on a host that has no `jq`. `JSON::PP` ships with Perl, and `-0777` reads the whole file into one string:

```console
$ perl -MJSON::PP -0777 -ne 'print decode_json($_)->{name}, "\n"' service.json
```

Rename every file in the current directory so spaces become underscores. The `rename` command differs between distributions, so this uses Perl's built-in `rename`, and it skips any file whose new name already exists instead of overwriting it:

```console
$ perl -e 'for (@ARGV) { (my $n = $_) =~ s/ /_/g; next if $n eq $_; if (-e $n) { warn "skip $_: $n exists\n"; next } rename $_, $n or warn "$_: $!\n" }' *
```

## Read, Reshape and Write Files

One-liners cover single questions. When a job needs several steps, you write a short script that opens files, reshapes records and writes a report. This section covers the file and string operations those scripts use.

### Read a File Line by Line or All at Once

A filehandle is the variable that refers to an open file. The angle-bracket operator `<$fh>` reads from it: in scalar context it returns the next line, and in list context it returns every remaining line. Reading one line at a time keeps memory use small, so the loop below works on a file larger than memory.

```perl
open(my $fh, "<", "app.log") or die "open app.log: $!";
while (my $line = <$fh>) {
    chomp $line;
    next unless $line =~ /ERROR/;
    print "$line\n";
}
close($fh);
```

The three-argument `open` keeps the mode (`<` for read) separate from the file name, so a file name that starts with `>` or `|` cannot change what `open` does. When `open` fails, `$!` holds the system error, such as `No such file or directory`. `chomp` removes the trailing newline from the line.

When a file is small and you need all of it at once, for example to match a pattern across lines, read it whole. This is called slurping:

```perl
my $text = do {
    local $/;                       # undef makes <$fh> return the whole file
    open(my $fh, "<", "config.ini") or die "open: $!";
    <$fh>;
};
```

The variable `$/` is the input record separator, a newline by default. When it is undefined, `<$fh>` returns the entire file as one string. The `local` keyword restores the old value of `$/` when the block ends, so the rest of the program still reads line by line.

To write, open the file with `>` to replace its contents or `>>` to append to it:

```perl
open(my $out, ">", "summary.txt") or die "write: $!";
print {$out} "lines: 42\n";
close($out);
```

The braces around `$out` tell `print` that the variable is a filehandle, not the first value to print.

### Read and Write UTF-8 Text

Perl reads and writes bytes unless you tell it which character encoding a file uses. Text that is only ASCII works either way. Text with other characters, such as accented letters, needs an encoding layer, or Perl warns `Wide character in print` and string functions such as `length` count bytes instead of characters.

Name the encoding when you open a file:

```perl
open(my $fh, "<:encoding(UTF-8)", "names.txt") or die "open: $!";
```

To set UTF-8 for every file you open and for standard input, output and error at once, add the `open` pragma at the top of the script:

```perl
use open qw(:std :encoding(UTF-8));
```

In a one-liner, the `-CS` flag sets UTF-8 on standard input, output and error.

### Run a Command and Check Its Exit Status

Platform scripts often call other programs. Perl has two common ways to do it. `system` runs a command and returns when it finishes. Backticks (`` `...` ``) run a command and return its output as a string.

Pass `system` a list of arguments, not one string. With a list, Perl runs the program directly, with no shell. A file name that contains spaces or `;` is passed as one argument and cannot run a second command.

```perl
my $rc = system("tar", "-czf", "backup.tar.gz", "--", $dir);
if ($rc != 0) {
    die "cannot run tar: $!\n"                  if $rc == -1;
    die "tar killed by signal ", $rc & 127, "\n" if $rc & 127;
    die "tar failed with exit code ", $rc >> 8, "\n";
}
```

After `system` or backticks, the variable `$?` holds the raw wait status, and `system` returns the same value, so `0` means success. Decode a failure in order. `-1` means the program never ran, and `$!` says why. Otherwise the low seven bits (`$? & 127`) hold the signal that killed the command, if one did. Only when both are clear does `$? >> 8`, the status shifted right by eight bits, give the command's exit code. A command killed by `SIGTERM` has an exit code field of `0`, so reporting `$? >> 8` alone would print "exit code 0" for a failure. The `--` marks the end of tar's options, so a directory name that starts with `-` is not read as an option.

```perl
my $out = `uname -r`;
chomp $out;
die "uname failed\n" if $? != 0;
```

Backticks hand the whole command string to the shell, so shell characters such as `;`, `|` and `$(...)` inside it take effect. Do not put untrusted input inside them.

### Write Multiline Text With Here-Documents

A here-document (here-doc) is a block of literal text that ends at a marker line you choose. Use it for templates and usage messages. With a double-quoted marker (`"REPORT"`), Perl expands variables inside the text. With a single-quoted marker (`'REPORT'`), it does not.

```perl
my $node = "alpha";
print <<"REPORT";
Node:   $node
Status: healthy
REPORT
```

### Split, Join and Format Records

`split` turns a string into a list at each match of a pattern. `join` turns a list back into a string with a separator between items. Together they reshape simple delimited records, such as the unquoted comma-separated line below. Real CSV can quote a field that contains a comma or a newline; for that, use a CSV parser such as `Text::CSV` from CPAN. `sprintf` formats values into a string with C-style templates, and `printf` prints the formatted result.

```perl
my $csv = "T1,1.02,2.92,radar";
my @f   = split /,/, $csv;
my $tsv = join "\t", @f;                   # tab-separated

printf "%-8s %8.3f %8.3f\n", $f[0], $f[1], $f[2];
```

Without a third argument, `split` removes trailing empty fields: `split /,/, "a,b,"` returns two fields, not three. Pass a negative limit, `split /,/, $str, -1`, when a blank last field matters. Splitting an empty string returns an empty list.

A third argument limits the number of pieces: `split /,/, $csv, 3` returns at most three fields. In the template, `%-8s` is a string padded to 8 characters and aligned left, and `%8.3f` is a number 8 characters wide with three decimals, so the columns line up.

:::note
`split ' '` with a single space in quotes (a string, not a pattern) is a special case. It removes leading whitespace and splits on runs of whitespace, the same way `awk` splits a line. The `-a` flag uses this rule by default.
:::

## Install Modules From CPAN

A module is a reusable library. `use Module;` loads one when the script compiles and imports its functions. Perl ships with a large standard library, called the core modules, so many jobs need nothing extra. CPAN (the public Perl module archive at cpan.org) holds community modules for everything else.

### Find Out Whether a Module Is Already Installed

Before you install anything, check whether the module loads. This command prints nothing and exits with status 0 when `JSON::PP` is installed:

```console
$ perl -MJSON::PP -e 1
```

When the module is missing, the command fails with `Can't locate JSON/PP.pm in @INC`. The `@INC` array is the list of directories Perl searches for modules.

To learn whether a module ships with Perl itself, and since which version, ask `corelist`, which comes with Perl:

```console
$ corelist JSON::PP
```

For this example, the output ends with the line `JSON::PP was first released with perl v5.13.9`. For a module that does not ship with Perl, such as `Path::Tiny`, the line reads `Path::Tiny was not in CORE (or so I think)`.

### Install Modules Without Touching the System Perl

The common installer is `cpanm`, from the `App::cpanminus` distribution. Install it from your operating system's package manager; the package is named `cpanminus` on Debian, Ubuntu and Homebrew.

Do not install modules into the system Perl. Use `local::lib`, a module that installs modules into a directory you own and sets environment variables so Perl finds them there. This keeps your modules out of the operating system package manager's files and needs no root access.

Install `local::lib` itself into `~/perl5`:

```console
$ cpanm --local-lib=~/perl5 local::lib
```

Load its settings into the current shell. This sets `PERL5LIB` and `PATH`, plus the variables that tell module installers to write into `~/perl5`:

```console
$ eval "$(perl -I ~/perl5/lib/perl5 -Mlocal::lib)"
```

Add the same `eval` line to your shell startup file (`~/.zshrc` or `~/.bashrc`) so new shells find the modules. Then install modules as your own user:

```console
$ cpanm JSON::PP Path::Tiny
```

For a project with a fixed set of dependencies, list them in a file named `cpanfile` in the project directory, one `requires` line per module:

```perl
requires 'Path::Tiny';
requires 'JSON::XS';
```

Install everything the `cpanfile` lists:

```console
$ cpanm --installdeps .
```

:::caution
Running `cpanm` as root writes into the system Perl and can overwrite modules that the operating system package manager owns. Later operating system updates can then fail or replace your versions. Install into a `local::lib` directory you own instead, and leave the system Perl to the system.
:::

### Modules to Know First

The core modules cover much of daily work. Start with these, core and CPAN both.

| Module | Core or CPAN | Use it to |
| --- | --- | --- |
| `JSON::PP` | core | Encode and decode JSON with no compiled dependency |
| `Data::Dumper` | core | Print a nested data structure to see its shape while debugging |
| `Getopt::Long` | core | Parse command-line options into variables |
| `File::Find` | core | Walk a directory tree |
| `Time::Piece` | core | Parse and format timestamps |
| `Path::Tiny` | CPAN | Read, write and walk files through one object interface |
| `JSON::XS` | CPAN | Encode and decode JSON faster, with a compiled C part |
| `Mojolicious` | CPAN | Build a web application with routing, JSON and a built-in server; see [Deploy a Perl Service](#deploy-a-perl-service) |

Decode a string of JSON with the core module, which needs no install:

```perl
use JSON::PP;
my $data = decode_json('{"node":"alpha","latency_ms":12}');
print $data->{node}, "\n";     # alpha
```

:::tip
When a reference does not hold what you expect, print it before you guess. Add `use Data::Dumper;` and `print Dumper($data);`. Set `$Data::Dumper::Sortkeys = 1;` first to print hash keys in a fixed order.
:::

## Hands-On Labs

The labs work one task two ways. First you answer questions about a log with a series of one-liners. Then you write a short script that produces a summary report from the same log. You need only Perl and a shell.

### Lab 1: Build the Fixture

Create a sample log with a known shape. The node and service names are examples, not real hosts.

```console
$ cat > sample.log <<'EOF'
2026-09-01T10:15:02Z INFO  node=alpha svc=relay msg="started" latency_ms=12
2026-09-01T10:15:03Z WARN  node=alpha svc=relay msg="retry" latency_ms=48
2026-09-01T10:15:04Z ERROR node=bravo svc=gateway msg="timeout" latency_ms=510
2026-09-01T10:15:05Z INFO  node=bravo svc=gateway msg="ok" latency_ms=22
2026-09-01T10:15:06Z ERROR node=alpha svc=relay msg="drop" latency_ms=0
EOF
```

### Lab 2: Answer Questions With One-Liners

Start with the simplest question and add one idea at a time.

Show only the error lines:

```console
$ perl -ne 'print if /ERROR/' sample.log
```

```text
2026-09-01T10:15:04Z ERROR node=bravo svc=gateway msg="timeout" latency_ms=510
2026-09-01T10:15:06Z ERROR node=alpha svc=relay msg="drop" latency_ms=0
```

Print the node name from each error line with a capture:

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

Each step is the same read loop with one more idea: a capture, then a running total, then a hash keyed by a captured field. Most one-liners you write follow this pattern.

### Lab 3: Write a Report Script

A one-liner answers one question. When you want several numbers from one pass over the file, write a script. Create `report.pl`:

```perl
#!/usr/bin/perl
use v5.36;

my (%count, %latency, $total);

while (my $line = <<>>) {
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
    for sort { $count{$b} <=> $count{$a} or $a cmp $b } keys %count;
say "";
say "latency sum by node:";
printf "  %-8s %6d ms\n", $_, $latency{$_} for sort keys %latency;
```

The double diamond operator `<<>>` reads from the files named on the command line, or from standard input when there are none, the same as `sed` and `awk`. It opens each argument as a literal file name. The older single diamond `<>`, which `perl -n` and `perl -p` use, opens arguments with two-argument `open`, so an argument such as `ls|` runs a command; use `<>` only with file names you trust. With `<<>>`, an argument of `-` is a file named `-`, not standard input. One regex with named captures pulls three fields from each line, and `next unless` skips any line that does not match. In the sort block, `$a` and `$b` are the two items being compared. The block orders levels by count, highest first. When two counts are equal, `or $a cmp $b` orders them by name, so the output is the same on every run.

Run it against the fixture:

```console
$ perl report.pl sample.log
```

```text
lines parsed: 5

by level:
  ERROR    2  (40.0%)
  INFO     2  (40.0%)
  WARN     1  (20.0%)

latency sum by node:
  alpha        60 ms
  bravo       532 ms
```

Because the script reads with `<<>>`, it also works at the end of a pipeline with no change:

```console
$ grep -v INFO sample.log | perl report.pl
```

### Lab 4: Edit a File in Place With a Backup

The `-i` flag rewrites a file as Perl reads it. Keep a backup until you have checked the result.

Create a small config file. It holds two lines to change, an address that only starts with the same digits, and a comment:

```console
$ printf 'bind 127.0.0.1\npeer 127.0.0.1\nallow 127.0.0.10\n# 127.0.0.1 is loopback\n' > node.conf
```

A bare `s/127\.0\.0\.1/host.example.test/g` would also rewrite `127.0.0.10` to `host.example.test0` and change the comment. Match the address only as the whole value of a `key value` line instead. Replace it in place, keeping the original as `node.conf.bak`:

```console
$ perl -i.bak -pe 's/^(\w+\s+)127\.0\.0\.1$/${1}host.example.test/' node.conf
```

Show the result:

```console
$ cat node.conf
```

```text
bind host.example.test
peer host.example.test
allow 127.0.0.10
# 127.0.0.1 is loopback
```

Compare the backup with the edited file before you delete the backup:

```console
$ diff node.conf.bak node.conf
```

Running `-i` without a suffix keeps no backup. If the pattern is wrong, the original content is gone, so add the suffix every time until you have checked the edit.

## Deploy a Perl Service

The labs ran Perl by hand. This section packages a small Perl service and runs it under [Docker](/docs/docker/) Compose and under plain [Kubernetes](/docs/kubernetes/) manifests. A Perl script needs the interpreter at run time, so you ship a container image that contains both. Helm is not needed here: Helm packages a Kubernetes application for repeated, parameterized installs, and this service has nothing to parameterize. When your service grows its own configuration, [the Helm Field Manual](/docs/helm/) covers packaging it.

### A Minimal Perl Service

For a real HTTP application, [Mojolicious](https://metacpan.org/dist/Mojolicious) is the common choice: one CPAN distribution with a built-in server, routing and JSON handling. Use it for anything you deploy beyond a lab. The service below is a socket exercise that avoids any install. It answers a liveness check and a readiness check using only `IO::Socket::INET`, a core module that ships with every Perl. Save it as `trackhealth.pl`:

```perl
#!/usr/bin/perl
use v5.36;
use IO::Socket::INET;

$| = 1;    # flush every print at once, so container logs show it

my $server = IO::Socket::INET->new(
    LocalAddr => '0.0.0.0',
    LocalPort => 8080,
    Proto     => 'tcp',
    Listen    => 16,
    ReuseAddr => 1,
) or die "cannot bind: $!";

say "listening on :8080";

while (my $client = $server->accept) {
    my ($status, $body) = handle($client);
    print {$client} "HTTP/1.1 $status\r\n",
        "Content-Length: ", length($body), "\r\n",
        "Connection: close\r\n\r\n", $body
        if defined $status;
    close $client;
}

# Read one request with a 5-second deadline and an 8 KiB header limit,
# so a client that never finishes its headers cannot block the loop.
sub handle ($client) {
    my ($request_line, $bytes) = (undef, 0);
    my $ok = eval {
        local $SIG{ALRM} = sub { die "timeout\n" };
        alarm 5;
        $request_line = <$client>;
        $bytes = length($request_line // '');
        while (defined $request_line and my $header = <$client>) {
            $bytes += length $header;
            die "too large\n" if $bytes > 8192;
            last if $header =~ /^\r?\n$/;
        }
        alarm 0;
        1;
    };
    alarm 0;
    return ('408 Request Timeout', 'timeout')       if !$ok and $@ eq "timeout\n";
    return ('431 Request Header Fields Too Large', 'too large') if !$ok;
    return if !defined $request_line;              # client closed without a request
    my ($method, $path) = $request_line =~ m{^(\S+)\s+(\S+)\s+HTTP/};
    return ('400 Bad Request', 'bad request') if !defined $path;
    return ('405 Method Not Allowed', 'method not allowed') if $method ne 'GET';
    return $path eq '/healthz' ? ('200 OK', 'ok')
         : $path eq '/readyz'  ? ('200 OK', 'ready')
         :                       ('404 Not Found', 'not found');
}
```

The `$| = 1` line matters in a container. When standard output is not a terminal, Perl holds output in a buffer, and `docker logs` shows nothing until the buffer fills.

This server handles one connection at a time, and the readiness and liveness probes share that one accept loop. Without a bound, a single client that connects and never finishes its headers would stop the loop from answering the probes. The `handle` subroutine bounds each request: `alarm` gives the read a 5-second deadline, the header total is capped at 8 KiB, a client that closes without sending anything gets no reply, and any method other than `GET` gets `405`. A stalled client can still delay a probe by up to the deadline. Treat this as a loopback protocol exercise; an application under real load needs Mojolicious or another server that handles many connections.

### Containerize It

A multi-stage Dockerfile checks the script in a builder stage and copies only what runs into the final image. Pin the base image to an exact tag; never use `latest`. Save this as `Dockerfile` in the same directory as `trackhealth.pl`:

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

`perl -c` in the builder stage stops the build if the script has a syntax error, so a broken script never reaches the runtime image. The runtime stage installs `curl` only for the Compose health check below.

If your service needs CPAN modules, list them in a `cpanfile` and install them in the builder stage into a directory of their own. The official `perl` image already contains `cpanm`. Add these lines to the builder stage, after `WORKDIR /build` and before `RUN perl -c`:

```dockerfile
COPY cpanfile .
RUN cpanm -L /build/local --installdeps .
ENV PERL5LIB=/build/local/lib/perl5
```

The `ENV` line matters. Without it, `perl -c` cannot find the modules it loads and the build fails with `Can't locate ... in @INC`.

Then copy that directory into the runtime stage and tell Perl where to find it there:

```dockerfile
COPY --from=builder /build/local /app/local
ENV PERL5LIB=/app/local/lib/perl5
```

The `-L` flag installs every non-core dependency into `/build/local` in the `local::lib` layout, the same pattern as [Install Modules Without Touching the System Perl](#install-modules-without-touching-the-system-perl). The slim image includes `make` but no C compiler, so modules with compiled C parts fail to build. For those, install `build-essential` in the builder stage.

### Run It With Docker Compose

The Compose file builds the image, publishes the port and runs the health check. Save it as `compose.yaml` next to the `Dockerfile`:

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

The service holds no state, so it needs no named volume. Build and start it:

```console
$ docker compose up -d
```

Confirm the container is healthy:

```console
$ docker compose ps
```

Confirm it answers:

```console
$ curl -f http://127.0.0.1:8080/healthz
```

The response body is `ok`.

### Run It on Kubernetes With Manifests

On Kubernetes the service needs a Namespace to isolate it, a Deployment, and a Service. The Deployment sets resource requests so the scheduler can place the pods, a readiness probe that holds back traffic until the pod answers, a liveness probe that restarts a stuck process, and a non-root security context. Push the image to your registry first; the manifest uses `registry.example.test` as a placeholder. Save the manifest as `manifests.yaml`:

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

These steps are a lab starting point. Production needs TLS instead of a bare HTTP port, secrets kept out of the image and the manifest, and a server that handles more than one connection at a time, such as Mojolicious. [The TLS Certificates manual](/docs/tls_certificates/) and [the Secrets manual](/docs/secrets/) cover the first two.

## Translate Idioms From Shell, Python and Go

If you already work in shell, Python or Go, most Perl idioms have a direct equivalent. Use this table to read Perl you find and to write the Perl form of a command you already know.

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
| `str.split(",")` | `split /,/, $str, -1` (keeps trailing empty fields; not exact for an empty string) |
| f-string `f"{x}"` | Double-quoted string interpolation `"$x"` |
| Python `re`, Go `regexp` | The native match `$s =~ /.../` and `s///` |
| `json.loads` | `decode_json(...)` from `JSON::PP` |
| `subprocess.run([...])` | `system("cmd", @args)`; check `-1` and the signal in `$? & 127` before the exit code in `$? >> 8` |
| `print(x)` | `say $x` under `use v5.36` |

The difference that most often surprises a Python or Go programmer is context. An array used where Perl expects a scalar gives its length, not its first element and not an error. When a result surprises you, check which context the expression ran in.

## Failure Modes and Fixes

Each entry starts from the message or behavior you see. Run `perl -c script.pl` first for any script that will not start: it reports compile errors with file and line numbers without running the script.

### `Global symbol "$x" requires explicit package name`

The script stops before it runs, and Perl adds `(did you forget to declare "my $x"?)`. `use strict` is on and `$x` was never declared, or a typo in the name made Perl see a different, undeclared variable. Run `perl -c script.pl` to list every such line. Declare the variable with `my $x` in the right block, or correct the spelling.

### `Use of uninitialized value $x`

Under `use warnings`, Perl reports `Use of uninitialized value $x in concatenation (.) or string at script.pl line 12`. The variable holds `undef` where you expected a value. The usual causes, in order: a regex did not match, so the capture is empty; a hash key does not exist; a function returned nothing. Print `defined $x ? $x : "undef"` before the line to confirm. Check that the match succeeded before you read `$1` or `%+`, or skip the record with `next unless defined $x`.

### `Can't locate Foo/Bar.pm in @INC`

The script stops with `Can't locate Foo/Bar.pm in @INC (you may need to install the Foo::Bar module)`. Either the module is not installed, or it is installed in a directory that is not in `@INC`, the list of directories Perl searches. A common case is a module installed with `local::lib` in a shell that has not loaded the `local::lib` settings, or a container that does not set `PERL5LIB`.

Test whether the module loads:

```console
$ perl -MFoo::Bar -e 1
```

Print the directories Perl searches; they appear at the end of the output, under `@INC`:

```console
$ perl -V
```

If the module is missing, install it with `cpanm Foo::Bar` into a `local::lib` directory. If it is installed elsewhere, load the `local::lib` settings, set `PERL5LIB` to the module directory, or add the directory with `-I`.

### `./script.pl` Fails With `Permission denied` or `bad interpreter`

Running the script as a command fails, but `perl script.pl` works. The causes, in order: the file lacks the execute bit; the shebang names a path that does not exist on this machine; the file has Windows line endings, so the shell looks for an interpreter named `/usr/bin/perl` followed by a carriage return, and the error shows `/usr/bin/perl^M: bad interpreter`.

Show the first line with invisible characters made visible:

```console
$ head -1 script.pl | od -c
```

A `\r` before the final `\n` means Windows line endings. Remove them in place:

```console
$ perl -pi -e 's/\r$//' script.pl
```

`ls -l script.pl` shows whether the execute bit (`x`) is set; if not, run `chmod +x script.pl`. For a wrong path, use `#!/usr/bin/env perl`. [The Shell and Coreutils manual](/docs/shell_coreutils/) covers the same line-ending failure in shell scripts.

### A One-Liner Fails With `syntax error` or Prints Empty Values

A one-liner fails with `syntax error at -e line 1`, or runs but prints blanks where values belong. The program is in double quotes, so the shell replaced `$sum`, `$1` and `$_` with its own (usually empty) variables before Perl saw the program. To see what the shell passes, run the same text through `echo`:

```console
$ echo "$sum += $1"
```

The output is ` += `, with the variables gone. Put the program in single quotes. If you need a single quote inside the program, write it as `\x27` in a Perl string, or use the `q()` quoting operator.

### One-Liner Prints Nothing

A one-liner built with `-n` produces no output. `-n` does not print automatically, and the program never calls `print`. Add an explicit `print`, or switch to `-p`, which prints `$_` after each line.

### A Capture Holds a Value From an Earlier Line

A report shows the same captured value for several lines, including lines that should not match. When a match fails, `$1` and the other capture variables keep their values from the last successful match. This loop prints `alpha` twice:

```console
$ printf 'node=alpha\nnothing here\n' | perl -ne '/node=(\w+)/; print "got: $1\n"'
```

Read captures only inside a test of the match: `print "got: $1\n" if /node=(\w+)/;`.

### Fields Are Off by One

A value you expect in `$F[3]` is in `$F[2]`, or the reverse. `@F` counts from zero, so awk's `$3` is Perl's `$F[2]`. Subtract one from every awk field number when you port a one-liner.

### Regex Matches Too Much

A match or substitution takes far more of the line than you intended. A greedy `.*` matches as much as it can, so it runs past the stop point you had in mind. Make it lazy with `.*?`, or replace `.` with a character class that cannot cross the boundary, such as `[^"]*` inside quotes. [The Regex manual](/docs/regex/) covers greed and backtracking in detail.

### Numbers Compare or Sort Wrong

A comparison or sort gives an answer that is right for text and wrong for numbers. For example, `"10" lt "9"` is true. The operators `eq`, `ne`, `lt` and `gt` and a plain `sort` compare text. Use `==`, `!=`, `<` and `>` for numbers, and `sort { $a <=> $b } @list` for a numeric sort. Under `use warnings`, a value that is not a number at all produces `Argument "abc" isn't numeric`.

### Output Order Changes Between Runs

The same script on the same input prints lines in a different order each time. Perl randomizes the order of hash keys for each process, so `keys %h` returns them in no fixed order. Sort the keys before you print them (`for sort keys %h`). When you sort by value, add a second comparison for ties, such as `$h{$b} <=> $h{$a} or $a cmp $b`.

### `Wide character in print`

Perl warns `Wide character in print at script.pl line 8`, and the output may show garbled characters. The script prints a character outside the 0 to 255 range to a filehandle with no encoding layer. Add `use open qw(:std :encoding(UTF-8));` at the top of the script, or open the file with `">:encoding(UTF-8)"`. In a one-liner, add the `-CS` flag. [Read and Write UTF-8 Text](#read-and-write-utf-8-text) explains the layers.

### Container Logs Show Nothing From the Script

`docker logs` or `kubectl logs` shows no output, but the service answers requests. When standard output is not a terminal, Perl buffers output and writes it in blocks. Add `$| = 1;` near the top of the script so every `print` is written at once.

### In-Place Edit Removed the Wrong Content

After `perl -i -pe '...'`, the file is empty or is missing content you needed. The pattern matched the whole line instead of the part you intended, and with no backup suffix the original is gone. If you used `-i.bak`, restore it with `mv file.bak file`. Then make the pattern more specific, test it without `-i` first, and use `-i.bak` until the edit is proven.

### A Check for a Unicode Character Passes When the Character Is There

A one-liner such as `perl -ne 'exit 1 if /[\x{2013}\x{2014}]/' file.md` exits 0, and `print if` prints nothing, although the file plainly contains an em dash. Without a `-C` flag, Perl reads the file as bytes. The em dash is the three bytes `E2 80 94` in UTF-8, and no single byte equals the character U+2014, so the pattern can never match. A gate built this way passes every file. Confirm it by adding `-CSD` and running the check again:

```console
$ perl -CSD -ne 'print "$.: $_" if /[\x{2013}\x{2014}]/' file.md
```

Keep `-CSD` on every one-liner that names a character above `\x7F`, as [Find Characters You Cannot See](#find-characters-you-cannot-see) shows.

### Line Numbers Keep Counting Across Files

A one-liner over several files reports line 240 in a file with 30 lines. `$.` counts lines read through the `<>` loop and does not reset when the loop moves to the next file. Add `close ARGV if eof` at the end of the program, which closes each file at its end and resets `$.`:

```console
$ perl -ne 'print "$ARGV:$.: $_" if /TODO/; close ARGV if eof' *.conf
```

## Quick Reference

| Idiom | What it does |
| --- | --- |
| `perl -v`, `perl -V` | Show the version; show build details and `@INC` |
| `perl -c script.pl` | Syntax-check without running |
| `perldoc -f split` | Read the documentation for a built-in function |
| `$x`, `@a`, `%h` | Scalar, array, hash; element is `$a[0]`, `$h{k}` |
| `my $x`, `use strict; use warnings;` | Lexical declaration and the two safety pragmas |
| `use v5.36;` | Turn on strict, warnings, `say` and signatures |
| `$s =~ /re/`, `$s =~ s/a/b/g` | Match, global substitute |
| `s/a/b/r`, `s/(\d+)/$1*2/e` | Return a changed copy, evaluate the replacement as code |
| `(?<name>...)` then `$+{name}` | Named capture and its value |
| `tr/a-z/A-Z/` | Transliterate or count characters |
| `qr/.../`, `/.../x` | Compiled pattern, extended readable form |
| `perl -ne '...'`, `perl -pe '...'` | Read loop without and with automatic print |
| `perl -i.bak -pe '...'` | Edit files in place, keeping a backup |
| `perl -lane '...'`, `perl -F, -lane '...'` | Autosplit on whitespace, on a comma |
| `perl -0777 -pe '...'` | Read each file as one string |
| `perl -CS -e '...'` | UTF-8 on standard input, output and error |
| `BEGIN { }`, `END { }` | Run once before the first line, after the last |
| `open(my $fh, "<", $f) or die "$!"` | Three-argument open with the error string |
| `"<:encoding(UTF-8)"` | Open a file as UTF-8 text |
| `while (my $l = <$fh>)`, `chomp` | Line loop, remove the newline |
| `local $/; my $all = <$fh>` | Slurp a whole file into one string |
| `system("cmd", @args)`, `$? >> 8` | Run a command without a shell, read its exit code |
| `$\| = 1;` | Write every `print` at once, so container logs show output |
| `split /,/, $s`, `join "\t", @f` | String to list, list to string |
| `printf "%-8s %6.2f\n", ...` | Formatted columns |
| `<<"END" ... END` | Here-doc for multiline text |
| `decode_json`, `Dumper($ref)` | Parse JSON, inspect a structure |
| `perl -MFoo::Bar -e 1`, `corelist Foo::Bar` | Check a module loads; check whether it is core |
| `cpanm --local-lib=~/perl5 Mod` | Install a module into a directory you own |
| `cpanm --installdeps .` | Install everything a `cpanfile` lists |
| `docker compose up -d` | Build the image and start the service |
| `kubectl apply -f manifests.yaml` | Apply the Namespace, Deployment and Service |
| `perl -i.bak -pe 's/a/b/ if $. == 12' f` | Edit only line 12 |
| `perl -ne 'print if /BEGIN/ .. /END/' f` | Print every block between two markers |
| `perl -pe '$_ .= "x\n" if /^\[s\]/' f` | Insert a line after a match |
| `perl -0777 -pe 's/^block \{.*?^\}\n//ms' f` | Delete a multi-line block |
| `grep -rl --null 'a' . \| xargs -0 perl -pi.bak -e 's/a/b/g'` | Replace text in every file that contains it |
| `perl -ne 'print unless $seen{$_}++'` | Remove repeated lines, keep the order |
| `perl -lne 'print $1 while /re(x)/g'` | Print every match on each line |
| `perl -CSD -ne '... /[\x{2014}]/ ...'` | Match a Unicode character in UTF-8 files |
| `close ARGV if eof` | Restart `$.` for each file |
| `perl -e 'alarm shift; exec @ARGV' 5 cmd` | Run a command with a time limit |
| `perl -e 'select(undef, undef, undef, 0.25)'` | Sleep for a fraction of a second |
| `perl -MPOSIX -le 'print strftime(...)'` | Format an epoch time the same on every system |

## Sources

- [perlintro](https://perldoc.perl.org/perlintro): the official short introduction to the language.
- [perlhist](https://perldoc.perl.org/perlhist): the release history, including the 5.44.0 release date.
- [perl5440delta](https://perldoc.perl.org/perl5440delta): what changed in Perl 5.44.0.
- [perlrun](https://perldoc.perl.org/perlrun): the command-line switches, `-e`, `-E`, `-n`, `-p`, `-i`, `-a`, `-F`, `-l`, `-0`, `-C` and `-c`.
- [perldata](https://perldoc.perl.org/perldata): scalars, arrays, hashes and context.
- [perlreftut](https://perldoc.perl.org/perlreftut): references and nested data structures.
- [perlre](https://perldoc.perl.org/perlre): the regular-expression reference.
- [perlretut](https://perldoc.perl.org/perlretut): the regular-expression tutorial.
- [perlop](https://perldoc.perl.org/perlop): `=~`, `s///`, `tr///`, `qr//`, here-documents and the I/O operators.
- [perlvar](https://perldoc.perl.org/perlvar): `$_`, `$1`, `$/`, `$|`, `$!` and `$?`.
- [open](https://perldoc.perl.org/functions/open) and [the open pragma](https://perldoc.perl.org/open): the three-argument open, file modes and encoding layers.
- [system](https://perldoc.perl.org/functions/system): running commands with and without a shell, and reading `$?`.
- [perlsub](https://perldoc.perl.org/perlsub) and [feature](https://perldoc.perl.org/feature): subroutine signatures, `say` and version declarations.
- [perlsec](https://perldoc.perl.org/perlsec): hash order randomization.
- [App::cpanminus](https://metacpan.org/pod/App::cpanminus) and [local::lib](https://metacpan.org/pod/local::lib): installing modules without touching the system Perl, and the `-L` option.
- [CPAN](https://www.cpan.org/): the module archive the CPAN examples install from.
- [Mojolicious](https://metacpan.org/dist/Mojolicious): the web framework referenced in the deploy section.
- [Official Perl Docker image](https://hub.docker.com/_/perl): base image variants and tags, including the Debian release used in the deploy section.
- [Kubernetes liveness, readiness, and startup probes](https://kubernetes.io/docs/concepts/configuration/liveness-readiness-startup-probes/): probe semantics and configuration fields.
