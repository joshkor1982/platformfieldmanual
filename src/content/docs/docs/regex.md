---
title: "Regular Expressions Field Manual"
description: "Syntax, flavor traps, catastrophic backtracking, and worked one-liners for grep, sed, awk, ripgrep, and jq."
sidebar:
  label: "Regex"
  order: 115
---

Download the [Regex PDF](/field-manuals/regex.pdf) for offline use, the [EPUB](/field-manuals/epub/regex.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#regular-expressions-field-manual).

## About This Manual

Use this manual to write, read and port the regular expressions you meet in platform work, from `grep` one-liners to validation code, and to keep a pattern from turning into an outage. You need a terminal and basic shell use; the shell examples share a small log fixture that [One-Liners by Tool](#one-liners-by-tool) builds. How each command-line tool reads files, edits in place and chains in a pipeline belongs to [the Shell and Coreutils manual](/docs/shell_coreutils/). If a pattern matches nothing, matches the wrong text or hangs, go to [Failure Modes and Fixes](#failure-modes-and-fixes).

It was checked on 2026-12-09 against each engine's own documentation: GNU grep 3.12 and GNU sed 4.10, the BSD `grep` and `sed` in macOS 26, PCRE2 10.49, Perl 5.44.0, Python 3.14 and 3.15, Node.js 24 and 26 (the Maintenance and Active LTS lines), Go 1.27, the Rust `regex` crate 1.13.2, ripgrep 16.0.0 and jq 1.8.2. Where a behavior belongs to one engine, the engine is named inline. Every shell example uses the fixture built in [One-Liners by Tool](#one-liners-by-tool) unless it builds its own.

## Regular Expressions and Their Flavors

A regular expression, or **regex**, is a small pattern language for describing text. The pattern `status=5[0-9][0-9]` means "the letters `status=`, then a `5`, then any two digits", so it matches `status=500` and `status=503` in a log line and skips `status=200`. Most characters in a pattern match themselves. A few **metacharacters**, such as `.`, `*`, `[` and `(`, have special meanings that let one pattern describe many strings. The text the pattern runs against is the **subject**: a log line, a file, or a string in your program.

You meet regexes all over a platform: searching logs with `grep`, rewriting config with `sed`, matching labels in [Prometheus](/docs/prometheus/) queries and alert routes, matching request paths in [nginx](/docs/nginx/) `location` blocks, and validating input in application code. The program that runs a pattern is a regex **engine**, and the dialect it accepts is its **flavor**. The flavors share a common core and differ at the edges, so a pattern that works in Python can fail to compile in Go or match different text in `grep`. Many regex bugs come from those differences, which is why this manual names the engine for every behavior that is not universal.

Four flavors appear throughout this manual:

* **POSIX BRE and ERE.** POSIX is the Unix portability standard that `grep`, `sed` and `awk` follow. It defines Basic Regular Expressions (BRE), the default in `grep` and `sed`, and Extended Regular Expressions (ERE), which you select with `grep -E` and `sed -E` and which `awk` always uses.
* **PCRE2.** Perl Compatible Regular Expressions, version 2, is a C library that copies Perl's syntax. `grep -P`, `rg -P`, `pcre2grep` and many servers use it.
* **The language engines.** Python's `re`, JavaScript's `RegExp`, Java and .NET each have their own engine with Perl-style syntax.
* **RE2 and its relatives.** RE2 is Google's linear-time regex library. Go's `regexp` package and Rust's `regex` crate follow the same design. This manual calls the three of them **RE2-class** engines.

## The Two Engine Families

Most surprising regex behavior comes from one split in how engines work. Knowing which family an engine belongs to tells you which features it has and how fast it runs on bad input.

A **backtracking engine** tries one path through the pattern at a time. At each choice point (alternation, or a quantifier that could match more or fewer times) it picks a branch, remembers the other options, and goes back to try them when the branch fails. Perl, PCRE2, Python, JavaScript, Java, Ruby, and .NET work this way by default. The same mechanism gives them their extra features (backreferences, lookarounds, conditionals) and their risk: on some inputs the search time grows exponentially with the input length, which in practice means it never finishes.

An **automata engine** compiles the pattern into a finite state machine that tracks every possible match state at the same time instead of retrying choices. That rules out exponential backtracking. The bound it does give depends on the API: Rust's `regex` crate, for example, documents a single search as `O(m * n)` for a pattern of size `m` and input of size `n`, and iterating over every match in an input as up to `O(m * n^2)`. Pattern size matters too, so these engines limit it. The RE2-class engines (RE2, Go's `regexp`, and Rust's `regex` crate, which is the engine inside ripgrep) work this way. The cost is features: they have no backreferences and no lookarounds, and no flag turns those features on. Some libraries offer both strategies: .NET, for example, has a `RegexOptions.NonBacktracking` mode, so check the mode as well as the engine. The figure shows both families running the same pattern against a subject it cannot match.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/regex-light.svg" alt="How the two regex engine families run the same pattern, (a+)+$, against a run of a characters followed by !. A backtracking engine (PCRE2, Python, JavaScript, Java) tries one branch and saves the other choices; when the branch fails it backs up to the last saved choice and tries again. That retry loop is what gives it backreferences and lookarounds, and it is also why the time can explode: this pattern has 2^(n-1) ways to split n characters, so every added character doubles the work. An automata engine (RE2, Go regexp, Rust regex, ripgrep) compiles the pattern once into a state machine and reads the input a single time, tracking every possible match state at once. It never retries, so time grows in step with input length, and it has no backreferences and no lookarounds." width="760" height="384" loading="lazy" />
  <img class="fig-d" src="/diagrams/regex-dark.svg" alt="" aria-hidden="true" width="760" height="384" loading="lazy" />
  <figcaption>A simplified comparison of one search. The backtracking engine loops back to a saved choice every time a branch fails, and that loop is where both its extra features and its exponential worst case come from. The automata engine has no loop, so for a fixed pattern one search grows only with input length.</figcaption>
</figure>

Engines also differ in which match they report when several alternatives can match at the same position. The default APIs used in this manual's examples are **leftmost-first**: they report the first alternative, in pattern order, that leads to a match. POSIX `grep`, `sed` and `awk` are **leftmost-longest**: they report the longest match. Some APIs and flags select the other rule, such as Go's `regexp.CompilePOSIX` and `Longest()` and jq's `"l"` flag, so check the API you call.

POSIX `grep -E` reports the longest alternative:

```console
$ echo foobar | grep -oE 'foo|foobar'
```

```text
foobar
```

Python reports the first alternative that matches:

```console
$ python3 -c "import re; print(re.search('foo|foobar', 'foobar').group())"
```

```text
foo
```

In a leftmost-first engine, put longer alternatives first when you want the longer match. In a leftmost-longest engine the order does not change the overall match. Reordering states a preference; it does not make two engines report the same captures in every case, so test captures in the target engine.

This table maps the three most common symptoms to their family:

| Symptom | Cause | Fix |
| --- | --- | --- |
| "This pattern hangs the service" | Backtracking family, exponential search | See [Catastrophic Backtracking](#catastrophic-backtracking-and-how-to-avoid-it) |
| "Go/Rust rejects `(?=...)` or `\1`" | Automata family, the feature does not exist | Restructure the pattern; there is no flag to enable it |
| "Same alternation matches different text in different tools" | Match rule differs | POSIX tools are leftmost-longest; the default APIs elsewhere are leftmost-first |

## Metacharacters and Escaping

Metacharacters are the characters that do not match themselves. You need to know them for two reasons: to read a pattern, and to escape them when you mean the literal character. Twelve characters are special outside a character class in every flavor except POSIX BRE:

```text
. ^ $ * + ? ( ) [ { | \
```

| Character | Meaning |
| --- | --- |
| `.` | Any character except newline, in most engines by default; see [The Dot](#the-dot) |
| `^` | Start of subject, or of each line in multiline mode |
| `$` | End of subject, or of each line in multiline mode |
| `*` `+` `?` `{` | Quantifiers |
| `(` `)` `\|` | Groups and alternation |
| `[` | Start of a character class |
| `\` | Escape: switches the next character between literal and special |

Multiline mode is a flag, described in [Flags That Change Matching](#flags-that-change-matching).

POSIX BRE (the `grep` and `sed` default) reverses part of this list: `(`, `)` and `{` are literals there, and the escaped forms `\(`, `\)` and `\{` are the operators. Escaped `\+`, `\?` and `\|` work as operators in GNU tools, but they are extensions, not portable POSIX BRE. So the same escape can mean opposite things: in BRE `\(a\)` is a group, in ERE it matches literal parentheses. Escape for the exact flavor you target, and escape a metacharacter you mean literally even where an engine would accept it bare (`1\.2\.3`, `\$HOME`).

When the text you want to match comes from a user, a file or another program, do not escape it by hand, because it is easy to miss a character. Call the library's escape function instead: `re.escape()` in Python, `RegExp.escape()` in JavaScript (Node.js 24 and later), `regexp.QuoteMeta()` in Go, and `regex::escape()` in Rust. At the shell, use `grep -F -e "$text"`, which treats the whole search text as literal (`-e` keeps text that starts with `-` from being read as an option). Each escape function writes for its own engine, so its output is not interchangeable with another language's.

This Python call escapes a version string, and the line after it shows the result:

```python
import re
re.escape('1.2.3 (beta)')
```

```text
'1\\.2\\.3\\ \\(beta\\)'
```

## Character Classes

Metacharacters describe structure; a character class describes which characters are allowed at one position. A character class matches exactly one character from a listed set.

| Syntax | Matches |
| --- | --- |
| `[aeiou]` | One vowel |
| `[a-z]` | One character in a code point range; keep ranges inside one alphabet and one case |
| `[^0-9]` | One character that is not a digit; still matches exactly one character |
| `[a-]`, `[a^]` | Literal `-` (last) or `^` (not first) by placement; `[^^]` is a negated class meaning "any character except `^`" |
| `[]a]` | Literal `]` first in the class, in POSIX tools, PCRE2 and Python; JavaScript rejects it in `u` mode and misreads it otherwise, so write `[\]a]` there |

`[A-z]` is a common bug: it also matches `[`, `\`, `]`, `^`, `_`, and a backtick, because the range runs by code point (the character's number in the character set), not by alphabet. A negated class such as `[^"]` matches a newline unless you exclude it explicitly. That matters when a pattern searches across lines, for example with `rg -U`.

### Shorthand Classes

| Shorthand | Means | Negation |
| --- | --- | --- |
| `\d` | A digit | `\D` |
| `\w` | Letter, digit, or underscore | `\W` |
| `\s` | Whitespace | `\S` |

None of the three are POSIX. GNU `grep` documents `\w` and `\s` as extensions but not `\d`: since grep 3.8 it prints `warning: stray \ before d` and matches a literal letter `d`, which is never what you meant. The BSD `grep` in macOS accepts all three. Write `[0-9]` or a POSIX named class instead when the script must run on both.

Their meaning also changes with Unicode support, and that changes what a validator accepts:

| Engine | `\w` on `café` | `\d` on the Arabic-Indic digit `٣` |
| --- | --- | --- |
| Python `re`, Rust `regex`, Perl, `pcre2grep -u` | Unicode: matches in full | Matches |
| JavaScript, Go `regexp`, PCRE2 library default | ASCII only: stops at `caf` | No match |
| GNU `grep -P` 3.11 and later, UTF-8 locale | Unicode with PCRE2 10.43 or later; ASCII with older PCRE2 | No match |

PCRE2 switches to the Unicode reading only when the program enables its UCP (Unicode character properties) option; `pcre2grep -u` does. GNU `grep -P` treats the two shorthands separately: it keeps `\d` to ASCII digits on purpose, and since 3.11 it enables UCP for `\w` and `\b` only when its PCRE2 is new enough to keep `\d` ASCII at the same time. `grep --version` names the PCRE2 version it uses.

Validation patterns almost always want the ASCII reading (`[0-9]`, or `re.ASCII` in Python) so a downstream parser never receives a non-ASCII digit. Text-processing patterns usually want the Unicode reading.

### POSIX Named Classes

Inside brackets, `[:digit:]`, `[:alpha:]`, `[:alnum:]`, `[:space:]`, `[:upper:]`, `[:lower:]`, `[:punct:]`, `[:xdigit:]`, `[:blank:]` (space and tab only), `[:cntrl:]`, `[:print:]`, and `[:graph:]` work in `grep`, `sed`, `awk`, PCRE2, Go, and Rust. The double bracket is correct: the named class is one element inside an ordinary class, so `[^[:space:]]` and `[[:alpha:]_-]` both work.

```console
$ echo 'abc123' | grep -oE '[[:digit:]]+'
```

```text
123
```

Python and JavaScript do not support POSIX named classes. Python, and JavaScript without the `u` or `v` flag, misparse `[[:digit:]]` as an ordinary class containing `[`, `:`, `d`, `i`, `g`, `t`, followed by a literal `]`. It compiles and matches the wrong thing. Legacy JavaScript gives no error at all, and Python only prints `FutureWarning: Possible nested set`, which is easy to miss in a log. JavaScript with `u` or `v` rejects the pattern with a `SyntaxError`. Use an explicit class such as `[0-9]` or a Unicode property instead.

### Unicode Property Escapes

`\p{...}` matches by Unicode property and is the correct way to say "a letter in any script." For example, `\p{L}` means any letter.

```console
$ rg -o '\p{L}+' <<< 'café'
```

```text
café
```

PCRE2 (when built with Unicode support, the usual build), Perl, Java, Go, and Rust accept `\p{L}` and the other property escapes. PCRE2 still needs UTF mode to read UTF-8 text as characters: without it, `pcre2grep -o '\p{L}+'` matches `abc` but splits `café` inside the two bytes of `é`, so use `pcre2grep -u` on UTF-8 input. UCP is a separate option that changes shorthands such as `\w`. JavaScript needs the `u` or `v` flag; without it, the pattern silently matches the four literal characters `p{L}`. Python's `re` rejects `\p` outright with `bad escape \p`; the third-party `regex` package adds it.

### The Dot

What `.` matches depends on the engine, its flags and how the tool feeds it text. In the language engines and PCRE2, `.` matches any character except newline by default, so `a.c` fails against `"a\nc"` until you add the dotall flag described in the next section. In the line-based tools you rarely notice, because each line is searched on its own. POSIX `awk` is different: its `.` matches any character, newline included, when a string holds one. In engines that support both shorthand classes, `[\s\S]` means "any character including newlines" with no flag, and a reviewer can read its intent without checking which flags are set. It is not a POSIX idiom: POSIX defines no `\s` or `\S`, and the macOS `awk` reads `[\s\S]` as a class of the letters `s` and `S`.

## Flags That Change Matching

A flag (also called a modifier) changes how the whole pattern, or one part of it, matches. You set a flag outside the pattern, as a tool option or a language argument, or inside the pattern with an inline form such as `(?i)`. Four flags cover nearly all daily use:

The inline letters below are the Perl convention that PCRE2, Python, JavaScript, Go and Rust share. jq uses different letters for two of them; see [jq Regex Functions](#jq-regex-functions).

| Flag | Effect | Inline | Python | JavaScript | Command line |
| --- | --- | --- | --- | --- | --- |
| Case-insensitive | `a` also matches `A` | `(?i)` | `re.I` | `/i` | `grep -i`, `rg -i`, `sed 's/.../.../I'`, jq `"i"` |
| Multiline | `^` and `$` match at every line, not only at the ends of the subject | `(?m)` | `re.M` | `/m` | Line tools already search one line at a time |
| Dotall | `.` also matches newline | `(?s)` | `re.S` | `/s` | `rg -U --multiline-dotall` |
| Verbose | Spaces and `#` comments inside the pattern are ignored | `(?x)` | `re.X` | none | none |

The inline forms work in PCRE2, Perl, Java, Python and Rust. Go accepts `(?i)`, `(?m)` and `(?s)` but not `(?x)`. JavaScript has no inline form that applies to the whole pattern; Node.js 24 and later accept the scoped form `(?i:...)`, which applies the flag only inside the group.

An inline flag at the start of a Python pattern turns on case-insensitive matching:

```console
$ python3 -c "import re; print(re.search(r'(?i)error', 'ERROR: disk full').group())"
```

```text
ERROR
```

Python 3.11 and later reject an inline flag anywhere except the start, with `global flags not at the start of the expression`. Use the scoped form `(?i:error)` to apply a flag to part of a pattern.

POSIX `awk` has no case-insensitive flag. Lowercase the input before the match instead:

```console
$ echo 'ERROR: disk full' | awk 'tolower($0) ~ /error/'
```

```text
ERROR: disk full
```

One more letter looks like a flag but means something else. `g` in `sed` (`s/a/b/g`) and in JavaScript (`/a/g`) means "every match, not only the first". It does not change what the pattern matches.

## Anchors and Boundaries

Flags change what the pattern matches; anchors control where it may match. Anchors match a position, not a character, and adding one costs nothing.

| Syntax | Matches At | Notes |
| --- | --- | --- |
| `^` | Start of subject; after each newline with multiline | In line tools (`grep`, `sed`, `awk`), always start of line |
| `$` | End of subject; before each newline with multiline | Python, PCRE2, Perl and Java also match immediately before a final newline |
| `\A` | Start of subject, under every flag | Not in JavaScript or POSIX |
| `\z` | Absolute end of subject | Python 3.14 and later; not in JavaScript or POSIX |
| `\Z` | Python: absolute end. PCRE2, Perl, Java: end or before a final newline | Rejected by Go and Rust |
| `\b` | Between a word and a non-word character | Defined by the engine's own `\w`; `[\b]` inside a class is backspace, not a boundary |
| `\B` | Everywhere `\b` does not match | |

In Python, PCRE2, Perl and Java, `$` also matches just before a final newline. That lets a validator accept input with a newline on the end:

```console
$ python3 -c "import re; print(bool(re.match(r'^\d+$', '42\n')))"
```

```text
True
```

JavaScript's `$` matches only at the true end, so the same test fails there:

```console
$ node -e "console.log(/^\d+$/.test('42\n'))"
```

```text
false
```

For validation, prefer `re.fullmatch()` in Python, `matches()` in Java, or `\A...\z` over `^...$` when the engine's `$` also matches before a final newline. Do not combine `^...$` validation with multiline mode: `(?m)^[a-z]+$` approves `"safe\nrm -rf /"` because each line passes on its own.

Anchoring is also the cheapest performance fix in the language. This script runs the same failing search with and without an anchor:

```console
$ python3 -c "
import re, time
s = 'a' * 20000 + '!'
for pat in (r'a+\$', r'^a+\$'):
    t = time.perf_counter(); re.search(pat, s)
    print(pat, round(time.perf_counter() - t, 4), 's')"
```

On one laptop with Python 3.14 this printed:

```text
a+$ 0.8113 s
^a+$ 0.0001 s
```

Your timings will differ, but the gap stays. The only difference is that `^` limits the attempt to position zero. Without it, the engine retries at every position, and the work grows with the square of the input length: ten times the input costs about a hundred times the time.

## Quantifiers and Greed

A quantifier says how many times the item before it may repeat.

| Quantifier | Means |
| --- | --- |
| `?` | Zero or one |
| `*` | Zero or more; also matches the empty string, which causes surprises in substitutions |
| `+` | One or more; the safest default when "nothing there" should fail |
| `{n}`, `{n,}`, `{n,m}` | Exactly n, at least n, n to m |

A quantifier applies to the smallest item on its left: one character, one class, or one group. `(ab)+` repeats the pair; `ab+` is `a` then one or more `b`.

Because `*` matches the empty string, a substitution with `x*` matches at every position, even where there is no `x`:

```console
$ echo abc | sed 's/x*/-/g'
```

```text
-a-b-c-
```

Use `x+` when at least one character must be present.

Every quantifier above is **greedy**: it takes as much as possible first, then gives back characters only when later parts of the pattern need them. Appending `?` makes it **lazy**: it takes as little as possible, then grows when needed. Appending `+` makes it **possessive** where the flavor allows it (PCRE2, Perl, Java, Python 3.11 and later): it takes the maximum and never gives anything back.

This script shows the three ways to match a quoted field:

```console
$ python3 -c "
s = 'he said \"hi\" to \"her\" now'
import re
print(re.search(r'\".*\"',  s).group())
print(re.search(r'\".*?\"', s).group())
print(re.findall(r'\"[^\"]*\"', s))"
```

```text
"hi" to "her"
"hi"
['"hi"', '"her"']
```

The greedy `".*"` runs from the first quote to the last quote on the line, so `"(.*)"` against two quoted fields captures across both. This is one of the most common regex bugs. The lazy `".*?"` stops at the first closing quote. The third form, a greedy quantifier over a negated class, gives the right answer for a better reason: `[^"]*` cannot cross a quote at all, so the engine never tries a wrong span. Prefer the negated class to the lazy quantifier whenever the field has a character it cannot contain. It states a rule about the data, and it is also faster on input that does not match.

Choose quantifiers to state what the data allows: `+` over `*` says "this field is mandatory." `{1,64}` over `+` says "and it has a size limit," which documents the field. It also helps against the failure in [Catastrophic Backtracking](#catastrophic-backtracking-and-how-to-avoid-it), but only when the bound limits the whole repeated structure: a bounded inner quantifier under an unbounded outer one, such as `(a{1,10})+`, does not help.

## Groups and References

Parentheses group part of a pattern so a quantifier or alternation applies to the whole group. They also capture the matched text so you can reuse it in a replacement or in code.

`(...)` captures. Groups are numbered by the position of their opening parenthesis, left to right, starting at 1. Adding a group anywhere renumbers every group after it.

`(?:...)` groups without capturing or numbering. Use it whenever you only need the grouping (`(?:ERROR|WARN):`). It keeps the numbers of the groups you do use stable, and it tells the reader that nothing reads this group later.

### Named Groups

A named group lets you refer to a capture by name instead of by number, so adding a group does not break the code that reads it.

| Flavor | Define | Reference |
| --- | --- | --- |
| Python `re` | `(?P<name>...)` | `(?P=name)` |
| JavaScript, Java, .NET | `(?<name>...)` | `\k<name>` |
| PCRE2, Perl | Both spellings | `\k<name>` or `(?P=name)` |
| Go `regexp` (1.22+) | Both spellings | No backreferences |
| Rust `regex` | Both spellings | No backreferences |

Python, through 3.15, rejects the `(?<name>...)` spelling with `unknown extension ?<n` (the last character is the first letter of the name). Write `(?P<name>...)` when a pattern might move to Python; write `(?<name>...)` when it might move to JavaScript or Java. No single spelling works in both Python and JavaScript.

### Backreferences

`\1` matches, at match time, another copy of whatever group 1 already captured. For example, `(a)\1` matches `aa`. Backtracking engines support them (Perl, PCRE2, Python, JavaScript, Java, Ruby, .NET, and BSD and GNU `grep` and `sed` in their POSIX dialects). RE2-class engines refuse them at compile time, by design.

```console
$ node -e "console.log(/(a)\1/.test('aa'))"
```

```text
true
```

A Go program calling `regexp.Compile("(a)\\1")` fails to compile with `invalid escape sequence: \1`. A backreference also ties the pattern to a backtracking engine permanently. Before you use one, check whether a second pass, or capturing the text and comparing it in the host language, does the job.

### Alternation Precedence

`|` has the lowest precedence of any operator: each branch extends to the nearest enclosing group or to the ends of the pattern. `^a|b$` parses as `(^a)|(b$)`, "starts with a, or ends with b," so it also approves `ab`. Add a group to fix it.

This script keeps only the inputs that are exactly `a` or `b`:

```console
$ python3 -c "
import re
tests = ['a', 'b', 'xa', 'bx', 'ab']
print([s for s in tests if re.search(r'^(a|b)$', s)])"
```

```text
['a', 'b']
```

When a pattern contains `|`, group the alternatives before you anchor or quantify anything around them.

### Replacement Syntax

A replacement string refers back to the groups the pattern captured. Each tool spells those references differently:

| Tool or Language | Group | Named | Whole Match |
| --- | --- | --- | --- |
| `sed` | `\1` | none | `&` |
| `awk` `sub`/`gsub` | none (POSIX) | none | `&` |
| Perl `s///` | `$1` | `$+{name}` | `$&` |
| PCRE2 `pcre2_substitute` | `$1` or `${1}` | `$name` or `${name}` | `$0` or `$&` |
| Python `re.sub` | `\1` or `\g<1>` | `\g<name>` | `\g<0>` |
| JavaScript `.replace` | `$1` | `$<name>` | `$&` |
| Go `ReplaceAllString` | `${1}` | `${name}` | `${0}` |
| ripgrep `-r` | `$1` or `${1}` | `$name` or `${name}` | `$0` |
| jq `sub`/`gsub` | none | `\(.name)` | none |

Three traps follow from this table:

* In Perl, `$0` is the name of the running script, not the match, and `${name}` is an ordinary Perl variable, not a named group.
* In Go, `$1x` is read as a group named `1x`, not group 1 plus the letter `x`. Always use braces in Go: `${1}x`.
* In Python, `\10` means group 10, not group 1 followed by a zero. Write `\g<1>0` instead.

When the replacement text is data rather than a template, escape it for the template language or use the function form of replacement. Never paste data into the template string.

## Lookarounds

Sometimes a match depends on the text around it, but you do not want that text in the result. A lookaround checks whether a sub-pattern matches (or does not) at the current position, consumes nothing, and leaves the engine where it was.

| Construct | Name | Succeeds When |
| --- | --- | --- |
| `(?=X)` | Positive lookahead | `X` matches starting here |
| `(?!X)` | Negative lookahead | `X` does not match starting here |
| `(?<=X)` | Positive lookbehind | `X` matches ending here |
| `(?<!X)` | Negative lookbehind | `X` does not match ending here |

This search prints only the numbers that follow a `$` sign:

```console
$ echo 'cost $15 or $20, not 30' | pcre2grep -o '(?<=\$)\d+'
```

```text
15
20
```

### Negative Lookahead Next to a Quantifier

Negative lookarounds combine with backtracking in a way that surprises people. This search tries to find numbers not followed by ` USD`:

```console
$ python3 -c "import re; print(re.findall(r'\d+(?! USD)', '10 USD 20 EUR 30 USD'))"
```

```text
['1', '20', '3']
```

You expected `['20']`. At `10 USD` the greedy `\d+` takes `10` and the lookahead fails. The engine then gives back the `0`, and now `1` followed by `0 USD` passes, because ` USD` does not follow it directly. Deny the engine the shorter match: `\d+\b(?! USD)` or `\d+(?![\d ]*USD)`. Whenever you write a negative assertion next to a quantifier, ask what the engine does with one character fewer.

### Lookbehind Width by Flavor

A lookbehind must look a known distance back in most engines. The limits differ:

| Flavor | Rule |
| --- | --- |
| Python `re` | Fixed width only; alternatives must all be the same length |
| PCRE2 (10.43+) | Fixed per alternative, plus bounded variable length up to 255 by default |
| Perl | Variable length up to 255 characters |
| Java | Bounded: needs a computable maximum length |
| JavaScript | Unrestricted, any length |
| Go, Rust | No lookarounds of any kind |

PCRE2 and Perl offer `\K` ("keep nothing matched so far"). It behaves like a lookbehind with no width limit, because the prefix is matched forward as ordinary pattern text and then dropped from the reported match:

```console
$ echo 'user=alice password=hunter2' | rg -oP 'password=\K\S+'
```

```text
hunter2
```

`\K` exists only in the PCRE family; ripgrep's default engine rejects it with `unrecognized escape sequence`.

### Use Two Simple Patterns Instead of a Lookaround

Every lookaround is one pattern expressing two conditions. Two plain patterns in sequence are often clearer, faster, and more portable. They are the better choice when the target engine is RE2-class (Go, Rust, ripgrep without `-P`), when the two conditions are independent, or when the pattern runs against untrusted input.

For example, take the job "list request lines that are not health checks" on the fixture from [One-Liners by Tool](#one-liners-by-tool). With one pattern, you need a negative lookahead and the PCRE2 engine:

```console
$ rg -N -P '^(?!.*path=/health).*status=' app.log
```

Two plain patterns do the same job in any `grep`. The first keeps the request lines, and the second drops the health checks:

```console
$ grep 'status=' app.log | grep -v 'path=/health'
```

Both commands print the same three lines:

```text
2026-10-28T09:14:05Z WARN  api request id=7f3b path=/orders status=429 ms=41
2026-10-28T09:14:09Z INFO  api request id=7f3c path=/orders status=200 ms=12
2026-10-28T09:14:11Z ERROR api request id=7f3d path=/pay status=500 ms=230
```

In program code, the same idea is two matches joined with `and`, or one capture followed by an ordinary string comparison.

## Regex Feature Support Across Flavors

The sections above named the engine for each feature. This table collects those differences in one place, so you can check whether a pattern will work before you move it to another tool or language.

| Construct | BRE | ERE | PCRE2 | Python | JavaScript | Go | Rust |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Bare `+ ? \| {} ()` | No: escaped `{} ()`; escaped `+ ?` and alternation are GNU extensions | Yes | Yes | Yes | Yes | Yes | Yes |
| `\d \w \s` | Extension | Extension | Yes | Yes | Yes | Yes | Yes |
| Non-capturing `(?:...)` | No | No | Yes | Yes | Yes | Yes | Yes |
| Lazy `*?` | No | No | Yes | Yes | Yes | Yes | Yes |
| Possessive `*+` | No | No | Yes | 3.11+ | No | No | Trap: parsed as nested repetition |
| Backreference `\1` | Yes | Extension | Yes | Yes | Yes | No | No |
| Lookaround | No | No | Yes | Yes | Yes | No | No |
| Conditionals `(?(1)...)` | No | No | Yes | Yes | No | No | No |
| `\p{L}` | No | No | Yes (UTF mode for UTF-8 text) | No (rejects) | `u`/`v` flag | Yes | Yes |
| Default match rule | Leftmost-longest | Leftmost-longest | Leftmost-first | Leftmost-first | Leftmost-first | Leftmost-first (`Longest()` or `CompilePOSIX` for leftmost-longest) | Leftmost-first |
| Linear-time guarantee | No | No | No | No | No | Yes | Yes |

Two constructs compile in the wrong engine and mean something else, so no error warns you: a POSIX named class in Python or legacy JavaScript (see [POSIX Named Classes](#posix-named-classes)), and a possessive `*+` in Rust's `regex` crate, which parses `a*+` as the nested repetition `(a*)+` and so loses the protection the PCRE2 pattern had.

### POSIX BRE Versus ERE

The two POSIX flavors differ mainly in which characters need a backslash. In BRE, a repetition count needs escaped braces:

```console
$ echo caaat | grep -o 'a\{2\}'
```

```text
aa
```

In ERE, the braces work without escapes:

```console
$ echo caaat | grep -oE 'a{2}'
```

```text
aa
```

In BRE the bare `{2}` is three literal characters, so `grep -o 'a{2}'` finds nothing at all. Use `-E` by default: it matches what `awk` and `sed -E` already expect, so one set of rules covers all three tools, and it is the same in GNU and BSD.

### Rules for Patterns That Must Run in Several Tools

1. Name the pattern's source and target flavor before you copy it anywhere. A pattern that compiles in the target can still match different text there.
2. The common core that every non-POSIX flavor shares is: escaped literals, explicit classes (`[0-9]`, `[A-Za-z]`), `.`, the four quantifier spellings, lazy quantifiers, `(?:...)`, alternation, `^`, `$`, and `\b` on ASCII text.
3. Prefer explicit classes to shorthand in validation; `[0-9]` is ASCII everywhere, `\d` is not.
4. Treat backreferences and lookarounds as a commitment to one engine family. They do not work in Go, Rust, or ripgrep without `-P`.
5. Do not use possessive or atomic syntax in a pattern meant to run everywhere; JavaScript and Go reject it, and Rust misreads it.
6. In shell scripts, pick ERE and stay inside the POSIX core: `grep -E`, `sed -E` and `awk` agree across GNU and BSD.

## One-Liners by Tool

This section puts the syntax to work in the five tools you use most at the shell. Every example searches a small application log. Create it once in an empty directory:

```console
$ cat > app.log <<'EOF'
2026-10-28T09:14:02Z INFO  api request id=7f3a path=/health status=200 ms=3
2026-10-28T09:14:05Z WARN  api request id=7f3b path=/orders status=429 ms=41
2026-10-28T09:14:07Z ERROR db  timeout after 5000ms host=db-1.example.test
2026-10-28T09:14:09Z INFO  api request id=7f3c path=/orders status=200 ms=12
2026-10-28T09:14:11Z ERROR api request id=7f3d path=/pay status=500 ms=230
EOF
```

Always put the pattern in single quotes. Inside double quotes the shell expands `$`, backticks and some backslashes before the tool sees the pattern, so in bash `"cost $15"` reaches `grep` as `cost 5`. [The Shell and Coreutils manual](/docs/shell_coreutils/#quoting-rules) covers the quoting rules.

### Search Lines With grep

`grep` prints every line that contains a match. This search finds rate-limited and server-error responses, with alternation and a bounded digit class:

```console
$ grep -E 'status=(429|5[0-9]{2})' app.log
```

```text
2026-10-28T09:14:05Z WARN  api request id=7f3b path=/orders status=429 ms=41
2026-10-28T09:14:11Z ERROR api request id=7f3d path=/pay status=500 ms=230
```

This pipeline extracts a field with `-o` (print only the matched text) and counts each value:

```console
$ grep -oE 'status=[0-9]+' app.log | sort | uniq -c
```

```text
   2 status=200
   1 status=429
   1 status=500
```

Use `-F` when the search text is data, not a pattern (an IP address, a path, a message copied from a ticket). It turns off every metacharacter, so a dot means a dot. `-w` matches only where the hit is a whole word, and `-x` requires the whole line to match. `-i` ignores case, `-v` prints the lines that do not match, `-c` prints a count instead of the lines, and `-n` adds line numbers.

Extract every link from a page or a log. The negated class `[^"<>[:space:]]+` stops the match at the first quote, angle bracket or space, which a greedy `.*` would run past. Text that ends a sentence, such as a final period, still comes along, so check the edges of the results:

```console
$ grep -oE 'https?://[^"<>[:space:]]+' page.html | sort -u
```

Print the lines that match any of several patterns kept in a file, one ERE per line. `-f` reads the patterns, and a line matches when any one of them does:

```console
$ grep -E -f patterns.txt app.log
```

Print the lines of a configuration file that are neither comments nor blank. `^[[:space:]]*(#|$)` matches a line that holds only optional whitespace followed by a `#` or by nothing, and `-v` inverts it:

```console
$ grep -vE '^[[:space:]]*(#|$)' app.conf
```

### Rewrite and Extract With sed

`sed` applies `s/pattern/replacement/` to each line. Without the `g` flag it replaces only the first match on each line. This command reorders a date with capture groups:

```console
$ echo '2026-10-28' | sed -E 's/([0-9]+)-([0-9]+)-([0-9]+)/\3.\2.\1/'
```

```text
28.10.2026
```

`sed` has no `-o`, so to extract a capture group you combine `-n` (print nothing by default) with the `p` flag (print the lines where the substitution succeeded):

```console
$ sed -n -E 's/.*status=([0-9]+).*/\1/p' app.log
```

```text
200
429
200
500
```

Hide secrets in a log before you share it. The group `(password|token)` keeps the key name through `\1`, and `[^&[:space:]]+` takes the value up to the next `&` or space, so the rest of the line survives:

```console
$ echo 'GET /login?user=bob&token=abc123 password=hunter2 ok' | sed -E 's/(password|token)=[^&[:space:]]+/\1=REDACTED/g'
```

```text
GET /login?user=bob&token=REDACTED password=REDACTED ok
```

Replace every IPv4 address with a placeholder. `([0-9]{1,3}\.){3}` matches three groups of one to three digits, each followed by a dot, and a last group finishes the address. The pattern also accepts impossible addresses such as `999.1.1.1`, which is fine for hiding addresses and wrong for validating them:

```console
$ sed -E 's/([0-9]{1,3}\.){3}[0-9]{1,3}/<ip>/g' app.log
```

In-place editing differs between GNU and BSD `sed`; the attached-suffix form `sed -i.bak` works in both. [The Shell and Coreutils manual](/docs/shell_coreutils/#sed--i-works-on-linux-but-fails-on-macos) owns that trap and its error messages.

### Test Fields With awk

`awk` splits each line into fields (`$1`, `$2`, and so on) and lets you test one field against a regex with `~`. This command counts the warning and error lines:

```console
$ awk '$2 ~ /^(WARN|ERROR)$/ { n++ } END { print n }' app.log
```

```text
3
```

POSIX `awk` has no group references at all, so you extract text with `match()`, which sets `RSTART` (where the match starts) and `RLENGTH` (its length), and `substr()`:

```console
$ awk '{ if (match($0, /ms=[0-9]+/)) print substr($0, RSTART + 3, RLENGTH - 3) }' app.log
```

```text
3
41
12
230
```

`-F` sets the field separator, and it takes a regex. This command splits on either `=` or `,`:

```console
$ echo 'a=1,b=2' | awk -F '[=,]' '{ print $2, $4 }'
```

```text
1 2
```

A pattern can also switch a flag on and off. This command prints the body of the `[server]` section of an INI file: the first pattern sets `f` and skips the header line, any other `[...]` header clears it, and the bare `f` at the end prints a line whenever `f` is set:

```console
$ awk '/^\[server\]/ { f = 1; next } /^\[/ { f = 0 } f' app.ini
```

`awk` has no `\d`, `\w`, or `\s`. Write POSIX classes for anything meant to be portable, and double every backslash in a regex built from a string rather than written between slashes.

### Search Code and Logs With ripgrep

ripgrep (`rg`) uses the Rust RE2-class engine by default: Unicode-aware, linear-time, with no lookarounds or backreferences. Unlike GNU `grep`, it accepts `\d`:

```console
$ rg -N 'status=5\d\d' app.log
```

```text
2026-10-28T09:14:11Z ERROR api request id=7f3d path=/pay status=500 ms=230
```

`-r` shows the output with a replacement applied and never changes the file, so it is a safe preview:

```console
$ rg -N -o 'id=(\w+)' -r '$1' app.log
```

```text
7f3a
7f3b
7f3c
7f3d
```

When a search needs a lookaround or backreference, switch to PCRE2 for that one search with `-P`. That search loses the linear-time guarantee:

```console
$ rg -N -o -P '(?<=status=)5\d\d' app.log
```

```text
500
```

Like `grep`, ripgrep matches one line at a time. `-U` (`--multiline`) lets a pattern match across lines, for example `'status=429.*\n.*ERROR'`, and `--multiline-dotall` also makes `.` match newlines. `-F`, `-w`, `-i` and `-o` mean the same as in `grep`, and `-N` hides line numbers.

Find a rate-limited request followed directly by an error on the next line:

```console
$ rg -N -U 'status=429.*\n.*ERROR' app.log
```

```text
2026-10-28T09:14:05Z WARN  api request id=7f3b path=/orders status=429 ms=41
2026-10-28T09:14:07Z ERROR db  timeout after 5000ms host=db-1.example.test
```

In a repository, ripgrep searches recursively by default and skips files that `.gitignore` excludes, hidden files and binary files. These flags choose which files it reads. Search only YAML files, by ripgrep's built-in file type:

```console
$ rg -t yaml 'image:'
```

Search only files whose names match a glob:

```console
$ rg -g '*.tf' 'source\s*='
```

Leave out a directory with a negated glob:

```console
$ rg -g '!vendor/' 'image:'
```

Also search the files that `.gitignore` excludes, and with a second `u` the hidden files too:

```console
$ rg -uu 'image:'
```

Print only the names of the files that match:

```console
$ rg -l 'deprecated'
```

Print the number of matching lines in each file:

```console
$ rg -c 'ERROR'
```

Print one line of context before and after each whole-word match:

```console
$ rg -w -C 1 'ERROR' app.log
```

### Find Invisible and Look-Alike Characters

Text copied from documents and chat brings characters that look like ASCII but are not: an en dash (U+2013) or an em dash (U+2014) where a command needs a hyphen, a non-breaking space (U+00A0) where it needs a space. A shell or a YAML parser treats them as different characters, so an option pasted with an en dash in place of `--` reaches the command as an ordinary argument. ripgrep reads UTF-8 text as characters and accepts `\x{...}` for a code point.

List every line that holds an en dash or an em dash, with line numbers:

```console
$ rg -n '[\x{2013}\x{2014}]' docs/
```

List every line that holds a non-breaking space:

```console
$ rg -n '\x{00A0}' docs/
```

List every line that holds any character outside ASCII:

```console
$ rg -n '[^\x00-\x7F]' docs/
```

Make the same search a gate for a script or a continuous integration (CI) job. `-q` prints nothing and exits `0` on a match, and the leading `!` inverts the status, so the command fails when any file holds a dash:

```console
$ ! rg -q '[\x{2013}\x{2014}]' docs/
```

GNU `grep -P` can run the same patterns, but the BSD `grep` in macOS has no `-P`. Perl's one-liners need the `-CSD` flag for these patterns; [the Perl manual](/docs/perl/#find-characters-you-cannot-see) explains why and shows how to find and remove a byte-order mark.

### Test a Pattern in Bash

Bash scripts match with `[[ string =~ regex ]]`, which uses POSIX ERE and puts the whole match and each group into the `BASH_REMATCH` array. Keep the pattern in a variable and leave the variable unquoted on the right side. A quoted pattern is compared as a literal string, and a pattern written inline needs backslashes for every space and special character:

```console
$ v=v1.24.3; re='^v([0-9]+)\.([0-9]+)\.([0-9]+)$'; [[ $v =~ $re ]] && echo "minor=${BASH_REMATCH[2]}"
```

```text
minor=24
```

Run it in Bash. zsh, the default shell on macOS, also has `=~`, but it puts the groups in its own `match` array, so `${match[2]}` gives the same value there and `BASH_REMATCH` stays empty. [The Bash manual](/docs/bash/#test-conditions-and-do-arithmetic) covers `[[ ]]` and the other tests.

### jq Regex Functions

jq's regex functions (`test`, `match`, `capture`, `scan`, `splits`, `sub` and `gsub`) run Oniguruma, a backtracking engine with Perl-style syntax including lookarounds, backreferences and named groups. Patterns live inside jq string literals, so every backslash is doubled. The rest of jq belongs to [the jq and yq manual](/docs/jq_yq/).

`test` returns true or false. The second argument holds flags; `"i"` ignores case. Two jq flags look reversed if you know the Perl letters: in jq, `"m"` makes `.` match newlines (dotall), `"s"` makes `^` and `$` refer to the whole string, and `"p"` turns on both. `"l"` selects the longest match:

```console
$ echo '{"name":"web-01.example.test"}' | jq '.name | test("^web-"; "i")'
```

```text
true
```

`capture` returns an object with one key per named group:

```console
$ echo '{"name":"web-01.example.test"}' | jq '.name | capture("^(?<role>[a-z]+)-(?<n>\\d+)")'
```

```text
{
  "role": "web",
  "n": "01"
}
```

There is no `\1` or `$1` in a jq replacement. Name every group you plan to reuse and reference it with `\(.name)` string interpolation inside `sub` or `gsub`.

## Catastrophic Backtracking and How to Avoid It

Everything so far was about what a pattern matches. This section is about how long it takes. A regex on a backtracking engine is a program whose running time depends on the input. Most patterns run in time proportional to input length. Some run in time proportional to the square of the input. A few double their time with every added character. That last kind can stop a service, and an attacker who controls the input can trigger it on purpose. This attack is called ReDoS (regular expression denial of service).

### Exponential Time From Nested Quantifiers

`(a+)+$` against a run of `a` characters followed by `!` can never match, because the `!` sits before the end. A person sees that at once. A backtracking engine proves it by trying every way to split the run of `a`s between the inner and the outer quantifier. A run of n characters splits `2^(n-1)` ways, so every added character doubles the work.

These times come from one run on one laptop, timing a single `re.search` in Python and `RegExp.test` in Node.js. In the worst case for this input family the work doubles with each added character, so once the input is long enough for matching to dominate, two added characters multiply the time by about four. Shorter inputs can show a flatter or uneven curve, because compilation, JIT warm-up and engine optimizations add their own costs; the Node.js column shows that between n=20 and n=24. Measure your own engine with the timing command in [A Pattern Hangs or Uses a Full CPU Core](#a-pattern-hangs-or-uses-a-full-cpu-core):

| n | Python 3.14 | Node.js 24 |
| --- | --- | --- |
| 20 | 0.064 s | 0.10 s |
| 24 | 0.93 s | 0.15 s |
| 26 | 3.7 s | 0.59 s |
| 28 | 14.7 s | 2.4 s |

The same pattern on the same shape of input takes Go's RE2-class engine about a tenth of a millisecond at n=2,600. RE2-class engines never try the splits one by one. The growth rate is what matters, and faster hardware does not change it.

### The Dangerous Shapes

Learn to recognize these in code review. Each one means "there is more than one way to match the same text, and something later can fail":

* **Nested quantifiers.** `(a+)+`, `(a*)*`, `(\w+\s?)*`. Bounding the inner quantifier does not help: `(a{1,10})+` grows the same way.
* **Overlapping alternation under a quantifier.** `(a|a)*`, `(\w|\d)+`, `(.|\s)*`. Whenever two branches can match the same text, a quantifier around them multiplies the choices.
* **Adjacent quantifiers that can trade characters.** `.*(?:.*=.*)` is the shape behind Cloudflare's global outage of 2 July 2019, per [their postmortem](https://blog.cloudflare.com/details-of-the-cloudflare-outage-on-july-2-2019/): several `.*` could divide the same text among themselves.
* **Unanchored patterns with a long failing scan.** A whitespace-trimming pattern ending in `[\s\u200c]+$`, run against roughly 20,000 consecutive whitespace characters that were not at the end of the string, took Stack Overflow down for 34 minutes on 20 July 2016, per [their postmortem](https://stackstatus.tumblr.com/post/147710624694/outage-postmortem-july-20-2016).

The fix is to give every character exactly one way to be matched, without changing which strings the pattern accepts. Before you rewrite, decide what the field allows (empty input, trailing whitespace), then test accepted and rejected examples against both versions. `(.|\s)*` becomes `[\s\S]*`, and `.*=.*` becomes `[^=]*=.*`. For whole-string validation, `(\w+\s?)*` becomes `(?:\w+(?:\s\w+)*\s?)?`, which still accepts the empty string and one trailing space; it drops the capture group, so check any code that reads it. If empty input or a trailing space should be rejected, `\w+(?:\s\w+)*` is simpler, but it accepts less than the original, so treat it as a change to the rule, not a drop-in fix.

### Defenses

Fix the pattern first. Where the flavor supports it, an atomic group `(?>...)` or a possessive quantifier stops the engine from backtracking into the group, which removes the exponential splitting within each attempt. Measured with Python 3.14:

| Pattern | n=26 | n=2,600 |
| --- | --- | --- |
| `(a+)+$` | 3.7 s | not attempted |
| `(?>a+)+$` | under 0.1 ms | 1.0 ms |
| `(a++)+$` | under 0.1 ms | 1.0 ms |

Atomicity does not bound the whole search. An unanchored search still starts a new attempt at every position, so a long failing input can still cost time that grows with the square of its length. For a whole-input validator, use a full-match API with a simpler pattern that accepts the same strings; add a start anchor only when matches are meant to start there, and bound the input length either way. Remember the portability cost from the flavor table: JavaScript and Go reject atomic and possessive syntax, and Rust misreads it.

Bound what can repeat: `[a-z0-9-]{1,63}` instead of `[a-z0-9-]+` limits how much text one attempt can consume. This works only when the bound limits the whole pattern; a bounded inner quantifier under an unbounded outer one does not help.

Then limit the damage for every pattern you have not reviewed. Reject input over a reasonable maximum length before the regex runs: an exponential pattern that takes one second on 25 characters takes about a year on 50. Set a timeout where the engine offers one. .NET's `Regex` constructor takes one directly, PCRE2 has a configurable match-step limit, Python's standard `re` has none (the third-party `regex` package does), and plain JavaScript has none at all. A timeout limits the damage but does not fix the pattern: the request still fails, and an attacker can still use up the full timeout on every request.

The lasting fix is an RE2-class engine. It cannot backtrack exponentially, and it documents its time bound, which still grows with pattern size and input size and can differ between a single search and iterating over every match. Keep the input length limit in place, and check the guarantee of the API you call. Use Go or Rust's standard engines directly, ripgrep without `-P`, the `google-re2` bindings for Python, or the `re2` package for Node.js whenever the pattern runs against untrusted input. You give up the same features you give up for portability: backreferences and lookarounds.

## Parser Versus Regex Selection Criteria

Some jobs look like pattern matching but need a parser. Nested structures (HTML, XML, JSON) cannot be matched by true regular expressions, because recognizing arbitrary nesting needs a stack, and a finite state machine has none. Backtracking engines can imitate it with recursion, but they still make poor parsers: the formats have rules (escaped quotes, CDATA sections, attribute quoting) that a pattern does not encode, and a malformed document can make a recursive pattern try exponentially many partial parses. Use the parser: `jq` or `json.loads()` for JSON, and an HTML or XML library for markup.

Never make a security decision with a URL regex, such as an allowlist of redirect targets or a filter against server-side request forgery (SSRF, tricking a server into fetching a URL the attacker chose). Parsers and regexes disagree on inputs like `https://example.test@attacker.test/`, where the real host is `attacker.test`, and attackers use that disagreement. Parse the URL with your language's URL library and check the parsed host.

## Failure Modes and Fixes

Each entry below is named for what you see. Most use the `app.log` fixture from [One-Liners by Tool](#one-liners-by-tool).

### grep Finds Nothing on Text You Can See

Symptom: `grep` prints nothing, but the text is clearly in the file.

Causes, most likely first:

1. The pattern uses `+`, `?`, `|`, `{}` or `()` without `-E`. In BRE those are literal characters, so `status=[0-9]+` looks for a literal `+`.
2. The file has Windows line endings (a carriage return, `\r`, before each newline), so `$` never matches after the last visible character.
3. The case differs: `error` does not match `ERROR`.
4. The pattern was in double quotes and the shell changed `$` or `\` before `grep` ran.

Run the same pattern with `-E` first. If it now matches, the cause was BRE. Otherwise, show hidden characters at the ends of lines. In these two commands, `windows.log` stands for the file you are searching:

```console
$ cat -v windows.log | head -3
```

A `^M` at the end of each line means carriage returns. Write a copy without them and search the copy:

```console
$ tr -d '\r' < windows.log > unix.log
```

For the case problem, add `-i`. For the quoting problem, put the pattern in single quotes.

### Pattern Matches Too Much

Symptom: a quoted-field or tag-stripping pattern spans two delimiters instead of stopping at the first one.

Cause: a greedy `.*` runs to the last delimiter on the line, as described in [Quantifiers and Greed](#quantifiers-and-greed). To see exactly what a pattern matched, print only the match with `grep -o`.

Fix: replace the greedy dot-star with a negated class that states what the field cannot contain:

```console
$ python3 -c "import re; print(re.search(r'\"([^\"]*)\"', 'key=\"v1\" other=\"v2\"').group(1))"
```

```text
v1
```

### A Pattern Hangs or Uses a Full CPU Core

Symptom: a request with a short input keeps a core at 100% for seconds or longer, or a `grep -P` or script never finishes.

Causes, most likely first: nested or overlapping quantifiers (exponential time), or an unanchored pattern scanning a long input that fails (time grows with the square of the length). See [Catastrophic Backtracking](#catastrophic-backtracking-and-how-to-avoid-it).

To tell them apart, time the pattern on inputs of growing length. Replace the pattern and the input string with your own:

```console
$ python3 -c "import re, timeit; [print(n, round(timeit.timeit(lambda: re.search(r'(a+)+\$', 'a' * n + '!'), number=1), 4)) for n in (16, 18, 20, 22)]"
```

If the time roughly quadruples for every two added characters, the pattern is exponential: rewrite it as described in [The Dangerous Shapes](#the-dangerous-shapes). If the time grows slowly at these sizes but badly at thousands of characters, add an anchor. In both cases, add a length limit on the input before the regex runs.

### Lookaround or Backreference Rejected at Compile Time

Symptom: Go says `invalid or unsupported Perl syntax: (?=` or `invalid escape sequence: \1`. ripgrep or Rust's `regex` crate says `look-around, including look-ahead and look-behind, is not supported` or `backreferences are not supported`, and ripgrep suggests `--pcre2`.

Cause: the RE2-class engines do not have these features by design. It is not a bug, and no flag enables them.

Fix: at the shell, use `-P` or `--pcre2` for that one search. In code, split the work into two passes, or capture the text and compare it in the host language.

### Same Pattern, Different Match Text

Symptom: the same alternation returns different text in `grep -E` than in every other tool.

Cause: the match rule differs, as described in [The Two Engine Families](#the-two-engine-families). POSIX tools are leftmost-longest; the default APIs of the other engines here are leftmost-first.

Fix: put longer alternatives first for the leftmost-first engines, or accept the POSIX answer when the target is `grep` or `sed`.

### Validation Accepts a Trailing Newline or a Multiline Attack String

Symptom: `^\d+$` accepts `"42\n"` in Python, or `(?m)^[a-z]+$` approves `"safe\nrm -rf /"`.

Cause: `$` also matches before a final newline in Python, PCRE2, Perl and Java, and multiline mode checks each line on its own.

Fix: use `re.fullmatch()` or `\A...\z` instead of `^...$` for validation, and never combine `^...$` validation with multiline mode.

### grep Warns About a Stray Backslash

Symptom: GNU `grep` prints `grep: warning: stray \ before d` (or before another letter), and the pattern matches the wrong lines.

Cause: GNU `grep` has no `\d`. Since 3.8 it warns and treats `\d` as a literal `d`. The same happens for a backslash before any character that is not special.

Fix: write the class out, or switch to the PCRE2 engine with `-P` when you need Perl syntax:

```console
$ grep -E 'status=[0-9]{3}' app.log
```

### \d or \w Matches Non-ASCII Text Unexpectedly

Symptom: a validator that should accept only ASCII digits accepts a non-ASCII digit, or a tokenizer in JavaScript splits an accented word in two.

Cause: Python and Rust are Unicode-aware by default for `\d`, `\w`, and `\b`; JavaScript, Go, and default PCRE2 are ASCII-only.

Fix: write `[0-9]`, or add `re.ASCII` or `(?a)` in Python, when you want the ASCII reading in every flavor.

### Python Says global flags not at the start of the expression

Symptom: a pattern with `(?i)` in the middle, often copied from PCRE2 or Perl, fails in Python 3.11 or later.

Cause: Python accepts an inline flag that applies to the whole pattern only at the very start.

Fix: move `(?i)` to the start of the pattern, or use the scoped form `(?i:...)` around only the part that needs it. See [Flags That Change Matching](#flags-that-change-matching).

### Named Group Syntax Error Crossing a Language Boundary

Symptom: `(?<name>...)` fails in Python with `unknown extension ?<`, or `(?P<name>...)` fails in JavaScript.

Cause: Python and JavaScript accept different spellings, and no spelling works in both.

Fix: use `(?P<name>...)` for Python and `(?<name>...)` for JavaScript and Java, or keep two copies of the pattern when it must run in both.

### Possessive or Atomic Syntax Compiles but Does the Wrong Thing

Symptom: a PCRE2 pattern with `a*+` behaves correctly under `pcre2grep` but matches differently under `rg` without `-P`.

Cause: Rust's `regex` crate parses `a*+` as the nested repetition `(a*)+`, not a possessive quantifier. It compiles without an error and means something else.

Fix: use possessive and atomic syntax only in code that names its engine explicitly.

### ripgrep Finds Nothing in a File You Know Matches

Symptom: `grep -r` finds a match that `rg` does not report, in the same directory.

Cause, most likely first: the file is listed in `.gitignore` (build output, `vendor/`, `.env`), it is hidden (its name or a parent directory starts with a dot), or ripgrep judged it binary. ripgrep skips all three by default when it walks a directory, though it always searches a file you name on the command line. Ask ripgrep to explain what it skipped; each `ignoring` line names the file and the rule, such as `Hidden` or the `.gitignore` glob that matched:

```console
$ rg --debug 'pattern' . 2>&1 | grep 'ignoring'
```

Fix: add `-u` to stop honoring `.gitignore`, `-uu` to also search hidden files, or `-uuu` to also search binary files. `--hidden` alone adds hidden files and keeps the `.gitignore` rules.

### A Check for a Unicode Character Never Fails

Symptom: a script or CI step that should reject en dashes or other non-ASCII characters passes files that plainly contain them.

Cause: the tool compared bytes, not characters. A character such as U+2014 is three bytes in UTF-8, and a byte-oriented pattern never equals it. Perl without `-C`, and some `grep` builds in a non-UTF-8 locale, behave this way. Check that the gate fails on a file you know is bad before you trust it:

```console
$ printf 'a \xe2\x80\x94 b\n' > known-bad.txt && ! rg -q '[\x{2013}\x{2014}]' known-bad.txt; echo "gate status $?"
```

The gate must print `gate status 1`. Fix: use ripgrep's `\x{...}` escapes, or Perl with `-CSD`, as [Find Invisible and Look-Alike Characters](#find-invisible-and-look-alike-characters) shows.

## Quick Reference

| Metacharacter | Meaning |
| --- | --- |
| `.` `^` `$` | Any character except newline; start; end |
| `* + ? {n,m}` | Quantifiers (greedy); append `?` for lazy, `+` for possessive (PCRE2/Perl/Java/Python 3.11+) |
| `(` `)` `\|` `[` `\` | Group; alternation; class; escape |

| Flag | Inline | Python | JavaScript |
| --- | --- | --- | --- |
| Case-insensitive | `(?i)` | `re.I` | `/i` |
| Multiline `^` `$` | `(?m)` | `re.M` | `/m` |
| Dot matches newline | `(?s)` | `re.S` | `/s` |
| Verbose (not Go) | `(?x)` | `re.X` | none |

| Anchor | Meaning |
| --- | --- |
| `\A` `\z` | Absolute start, absolute end (not JavaScript or POSIX; `\z` is Python 3.14+) |
| `\b` `\B` | Word boundary; its complement |

| Group | Meaning |
| --- | --- |
| `(?:...)` | Non-capturing |
| `(?P<n>...)` / `(?<n>...)` | Named (Python / JavaScript and Java; PCRE2, Perl, Go and Rust accept both) |
| `\1`, `(?P=n)`, `\k<n>` | Backreference, named (not Go/Rust) |

| Lookaround | Meaning |
| --- | --- |
| `(?=X)` `(?!X)` | Lookahead, positive/negative (not Go/Rust/POSIX) |
| `(?<=X)` `(?<!X)` | Lookbehind, positive/negative (width varies by flavor, see [Lookbehind Width by Flavor](#lookbehind-width-by-flavor)) |

| Tool | Flavor | Daily flags |
| --- | --- | --- |
| `grep` | BRE default, `-E` for ERE | `-E -F -P -o -w -x -i -v -c -n` |
| `sed` | BRE default, `-E` for ERE | `-E -n`, `p` flag, `g` flag, `-i.bak` |
| `awk` | ERE | `-F 're'`, `~`, `match()`, `sub()`, `gsub()`, `tolower()` |
| `rg` | Rust RE2-class by default | `-P -U --multiline-dotall -r -F -w -o -N` |
| `jq` | Oniguruma (Perl-style, backtracking) | `test() match() capture() scan() splits() sub() gsub()` |

| Dangerous shape | Rewrite to evaluate |
| --- | --- |
| `(a+)+`, `(\w+\s?)*` | Remove the ambiguity: `a+`, `(?:\w+(?:\s\w+)*\s?)?`; test accepted and rejected inputs |
| `(a\|a)*`, `(.\|\s)*` | `[\s\S]*` or a single non-overlapping class |
| `.*(?:.*=.*)` | `[^=]*=.*` |
| Any unanchored scan on attacker-controlled length | Anchor it, or bound the input length first |

| Task | Command |
| --- | --- |
| Extract links | `grep -oE 'https?://[^"<>[:space:]]+' <file>` |
| Live config lines | `grep -vE '^[[:space:]]*(#\|$)' <file>` |
| Redact values | `sed -E 's/(password\|token)=[^&[:space:]]+/\1=REDACTED/g'` |
| One INI section | `awk '/^\[server\]/ { f = 1; next } /^\[/ { f = 0 } f' <file>` |
| Match across lines | `rg -U 'a.*\n.*b'` |
| Limit by type, glob | `rg -t yaml '<re>'`, `rg -g '*.tf' '<re>'`, `rg -g '!vendor/' '<re>'` |
| Include ignored and hidden files | `rg -uu '<re>'` |
| Find en and em dashes | `rg -n '[\x{2013}\x{2014}]'` |
| Find non-ASCII | `rg -n '[^\x00-\x7F]'` |
| Bash match with groups | `[[ $v =~ $re ]] && echo "${BASH_REMATCH[1]}"` |

## Sources

Each engine's own reference is authoritative over any summary, including this one.

- [POSIX regular expressions (The Open Group Base Specifications, Chapter 9)](https://pubs.opengroup.org/onlinepubs/9799919799/basedefs/V1_chap09.html): BRE and ERE syntax, bracket expressions, named classes and leftmost-longest matching.
- [GNU grep manual](https://www.gnu.org/software/grep/manual/grep.html): `\w` and `\s` as extensions, backreferences, and `\d` under `-P` versus Perl and `pcre2grep`.
- [PCRE2 pattern syntax](https://www.pcre.org/current/doc/html/pcre2pattern.html): PCRE2 10.49 lookbehind limits, possessive and atomic syntax, UCP and `\p`.
- [Perl regular expressions (perlre)](https://perldoc.perl.org/perlre): Perl 5.44 syntax, variable-length lookbehind and `\K`.
- [Python `re` module](https://docs.python.org/3/library/re.html): `\z` (added in 3.14), possessive quantifiers and atomic groups (3.11), inline flags, named-group syntax and `fullmatch`.
- [MDN regular expressions guide](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Regular_expressions): JavaScript syntax, flags, and the `u` and `v` flags.
- [Go `regexp/syntax`](https://pkg.go.dev/regexp/syntax): Go's RE2 syntax, inline flags, named groups and what it rejects.
- [RE2 syntax](https://github.com/google/re2/wiki/Syntax): the linear-time engine family and its unsupported constructs.
- [Rust `regex` crate](https://docs.rs/regex/latest/regex/): syntax, inline flags, Unicode defaults, and the `O(m * n)` search bound (and `O(m * n^2)` for iterating over matches) behind ripgrep.
- [ripgrep user guide](https://github.com/BurntSushi/ripgrep/blob/master/GUIDE.md): replacements with `-r`.
- [ripgrep FAQ](https://github.com/BurntSushi/ripgrep/blob/master/FAQ.md): multiline search with `-U`, and lookarounds and backreferences through `-P`.
- [ripgrep user guide: automatic filtering and manual filtering](https://github.com/BurntSushi/ripgrep/blob/master/GUIDE.md#automatic-filtering): `.gitignore`, hidden and binary files, `-u`, `-uu`, `-uuu`, `-t` and `-g`.
- [GNU Bash Reference Manual: Conditional Constructs](https://www.gnu.org/software/bash/manual/html_node/Conditional-Constructs.html): `[[ =~ ]]`, quoting of the pattern and `BASH_REMATCH`.
- [zsh conditional expressions](https://zsh.sourceforge.io/Doc/Release/Conditional-Expressions.html): zsh's `=~` and its `match` array.
- [jq manual](https://jqlang.org/manual/): jq 1.8 regex functions, Oniguruma, and the `m`, `s`, `p` and `l` flags.
- [Go `regexp`](https://pkg.go.dev/regexp): `CompilePOSIX` and `Longest` for leftmost-longest matching.
- [.NET regular expression options](https://learn.microsoft.com/en-us/dotnet/standard/base-types/regular-expression-options): the `NonBacktracking` mode.
- [GNU grep NEWS](https://sources.debian.org/src/grep/3.12-1/NEWS): grep 3.10 keeps `-P` `\d` to ASCII digits, and 3.11 ties Unicode `\w` and `\b` to PCRE2 support.
- [CWE-1333](https://cwe.mitre.org/data/definitions/1333.html): inefficient regular expression complexity (ReDoS).
- [Cloudflare outage postmortem, 2 July 2019](https://blog.cloudflare.com/details-of-the-cloudflare-outage-on-july-2-2019/): the `.*(?:.*=.*)` backtracking outage.
- [Stack Overflow outage postmortem, 20 July 2016](https://stackstatus.tumblr.com/post/147710624694/outage-postmortem-july-20-2016): the whitespace-trimming backtracking outage.
