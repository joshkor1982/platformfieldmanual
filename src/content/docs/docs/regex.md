---
title: "Regular Expressions Field Manual"
description: "Syntax, flavor traps, catastrophic backtracking, and worked one-liners for grep, sed, awk, ripgrep, and jq."
sidebar:
  label: "Regex"
  order: 65
---

Download the [Regex PDF](/field-manuals/regex.pdf) for offline use, the [EPUB](/field-manuals/epub/regex.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#regular-expressions-field-manual).

## About This Manual

This manual covers regular expressions as you meet them in platform work: the syntax, character classes, anchors, groups, lookarounds, the differences between engines that make a pattern behave differently when it moves between tools, worked one-liners for `grep`, `sed`, `awk`, ripgrep and jq, and the performance failure that turns a one-line pattern into an outage. How each command-line tool reads files, edits in place and chains in a pipeline belongs to [the Shell and Coreutils manual](/docs/shell_coreutils/); this manual owns the pattern language.

It was checked on 2026-12-09 against each engine's own documentation: GNU grep 3.12 and GNU sed 4.10, the BSD `grep` and `sed` in macOS 26, PCRE2 10.49, Perl 5.44.0, Python 3.14 and 3.15, Node.js 24 and 26 (the Maintenance and Active LTS lines), Go 1.27, the Rust `regex` crate 1.13.2, ripgrep 16.0.0 and jq 1.8.2. Where a behavior belongs to one engine, the engine is named inline. Placeholders sit in angle brackets, and every shell example uses the fixture built in [One-Liners by Tool](#one-liners-by-tool) unless it builds its own.

## What Regular Expressions Are

A regular expression, or **regex**, is a small pattern language for describing text. The pattern `status=5[0-9][0-9]` means "the letters `status=`, then a `5`, then any two digits", so it matches `status=500` and `status=503` in a log line and skips `status=200`. Most characters in a pattern match themselves. A few **metacharacters**, such as `.`, `*`, `[` and `(`, have special meanings that let one pattern describe many strings.

You meet regexes all over a platform: searching logs with `grep`, rewriting config with `sed`, matching labels in [Prometheus](/docs/prometheus/) queries and alert routes, matching request paths in [nginx](/docs/nginx/) `location` blocks, and validating input in application code. The program that runs a pattern is a regex **engine**, and the dialect it accepts is its **flavor**. The flavors share a common core and differ at the edges, so a pattern that works in Python can fail to compile in Go or match different text in `grep`. Most regex bugs live in those edges, which is why this manual names the engine for every behavior that is not universal.

## The Two Engine Families

Nearly every surprising regex behavior traces back to one split.

A **backtracking engine** walks the pattern like a depth-first search: at each choice point (alternation, a quantifier that could match more or fewer times) it picks a branch, remembers the alternative, and backtracks into it on failure. Perl, PCRE2, Python, JavaScript, Java, Ruby, and .NET all work this way. The power (backreferences, lookarounds, conditionals) and the cost (unbounded search time on some inputs) come from the same mechanism.

An **automata engine** compiles the pattern into a finite state machine that reads the input once, tracking every possible match state at once. Nothing is ever retried, so matching is linear in the input length for every pattern the engine accepts. RE2, Go's `regexp`, and Rust's `regex` crate (the engine inside ripgrep) all work this way. The price is features: no backreferences, no lookarounds, ever, by design, not by oversight.

| Symptom | Cause | Fix |
| --- | --- | --- |
| "This pattern hangs the service" | Backtracking family, unbounded search | See [Catastrophic Backtracking](#catastrophic-backtracking-and-how-to-avoid-it) |
| "Go/Rust rejects `(?=...)` or `\1`" | Automata family, structural feature boundary | Restructure the pattern; there is no flag to enable it |
| "Same alternation matches different text in different tools" | Match-selection rule differs | POSIX tools are leftmost-longest; everything else is leftmost-first |

Run `foo|foobar` against `foobar`: POSIX `grep -E` prints `foobar`, every other engine in this manual prints `foo`. Order alternatives longest-first everywhere except the POSIX tools, where it cannot matter.

## Metacharacters

Twelve characters are special outside a character class in every modern (non-POSIX-BRE) flavor:

```text
. ^ $ * + ? ( ) [ { | \
```

| Character | Meaning |
| --- | --- |
| `.` | Any character except newline |
| `^` | Start of subject, or of each line in multiline mode |
| `$` | End of subject, or of each line in multiline mode |
| `*` `+` `?` `{` | Quantifiers |
| `(` `)` `|` | Groups and alternation |
| `[` | Start of a character class |
| `\` | Escape: flips the next character between literal and special |

POSIX BRE (the `grep` and `sed` default) inverts part of this list: `(`, `)`, `{`, `+`, `?`, and `|` are literals there unless escaped. Escape a metacharacter whenever you mean it literally, even where an engine would forgive you (`1\.2\.3`, `\$HOME`); the pattern then means the same thing in every flavor.

Escaping untrusted text by hand is a bug waiting to happen. Use the library call instead of writing your own escaper.

```python
import re
re.escape('1.2.3 (beta)')
```

```text
'1\\.2\\.3\\ \\(beta\\)'
```

## Character Classes

A character class matches exactly one character from a listed set.

| Syntax | Matches |
| --- | --- |
| `[aeiou]` | One vowel |
| `[a-z]` | One character in a code point range; keep ranges inside one alphabet and one case |
| `[^0-9]` | One character that is not a digit; still matches exactly one character |
| `[]a]`, `[a-]`, `[^^]` | Literal `]`, `-`, `^` by placement (first, last, not-first) |

`[A-z]` is a classic bug: it also matches `[`, `\`, `]`, `^`, `_`, and a backtick, because the range runs by code point, not by alphabet. A negated class matches a newline unless you exclude it explicitly, which bites multiline tool users.

### Shorthand Classes

| Shorthand | Means | Negation |
| --- | --- | --- |
| `\d` | A digit | `\D` |
| `\w` | Letter, digit, or underscore | `\W` |
| `\s` | Whitespace | `\S` |

None of the three are POSIX. GNU `grep` documents `\w` and `\s` as extensions but not `\d`: since grep 3.8 it prints `warning: stray \ before d` and matches a literal letter `d`, which is never what you meant. The BSD `grep` in macOS accepts all three. Write `[0-9]` or a POSIX named class instead when the script must run on both.

Their meaning also moves with Unicode, and this is not trivia:

| Engine | `\w` on `café` | `\d` on the Arabic-Indic digit `٣` |
| --- | --- | --- |
| Python `re`, Rust `regex`, Perl, `pcre2grep -u` | Unicode: matches in full | Matches |
| JavaScript, Go `regexp`, PCRE2 library default, GNU `grep -P` | ASCII only: stops at `caf` | No match |

PCRE2 switches to the Unicode reading only when the program enables its UCP option; `pcre2grep -u` does, and GNU `grep -P` deliberately does not.

Validation patterns almost always want the ASCII reading (`[0-9]`, or `re.ASCII` in Python) so a downstream parser cannot be surprised by a non-ASCII digit; text-processing patterns usually want the Unicode reading.

### POSIX Named Classes

Inside brackets, `[:digit:]`, `[:alpha:]`, `[:alnum:]`, `[:space:]`, `[:upper:]`, `[:lower:]`, `[:punct:]`, `[:xdigit:]`, `[:blank:]` (space and tab only), `[:cntrl:]`, `[:print:]`, and `[:graph:]` work in `grep`, `sed`, `awk`, PCRE2, Go, and Rust. The double bracket is not a typo: the named class is one element inside an ordinary class, so `[^[:space:]]` and `[[:alpha:]_-]` both work.

```console
$ echo 'abc123' | grep -oE '[[:digit:]]+'
```

```text
123
```

Python and JavaScript misparse `[[:digit:]]` as an ordinary class containing `[`, `:`, `d`, `i`, `g`, `t`, followed by a literal `]`. It compiles and matches the wrong thing. JavaScript gives no error at all; Python only prints `FutureWarning: Possible nested set`, which is easy to miss in a log. Never write POSIX named classes in either.

### Unicode Property Escapes

`\p{...}` matches by Unicode property and is the correct way to say "a letter in any script."

```console
$ rg -o '\p{L}+' <<< 'café'
```

```text
café
```

PCRE2 (in UTF mode), Perl, Java, Go, and Rust accept `\p{L}` and friends. JavaScript needs the `u` or `v` flag or it silently matches the four literal characters `p{L}`. Python's `re` rejects `\p` outright with `bad escape \p`; the third-party `regex` package adds it.

### The Dot

`.` matches any character except newline, in every flavor. In the line-based tools this is invisible; in a language engine it means `a.c` fails against `"a\nc"` until you add a flag: Python `re.S`, JavaScript `/s`, Go and Rust `(?s)`. The portable way to say "anything including newlines" with no flag is `[\s\S]`, which also self-documents in review.

## Anchors and Boundaries

Anchors match a position, not a character, and cost nothing to add.

| Syntax | Matches At | Notes |
| --- | --- | --- |
| `^` | Start of subject; after each newline with `m`/multiline | In line tools (`grep`, `sed`, `awk`), always start of line |
| `$` | End of subject; before each newline with `m` | Python, PCRE2, Perl and Java also match immediately before a final newline |
| `\A` | Start of subject, under every flag | Not in JavaScript or POSIX |
| `\z` | Absolute end of subject | Python 3.14 and later; not in JavaScript or POSIX |
| `\Z` | Python: absolute end. PCRE2, Perl, Java: end or before a final newline | Rejected by Go and Rust |
| `\b` | Between a word and a non-word character | Defined by the engine's own `\w`; `[\b]` inside a class is backspace, not a boundary |
| `\B` | Everywhere `\b` does not match | |

The `$` newline grace is a real validation hole:

```console
$ python3 -c "import re; print(bool(re.match(r'^\d+$', '42\n')))"
```

```text
True
```

```console
$ node -e "console.log(/^\d+$/.test('42\n'))"
```

```text
false
```

For validation, prefer `re.fullmatch()` in Python, `matches()` in Java, or `\A...\z` over `^...$` when the engine's `$` has newline grace. And watch `(?m)^[a-z]+$` style per-line validation: it approves `"safe\nrm -rf /"` because each line passes independently.

Anchoring is also the cheapest performance fix in the language. The same failing search, with and without an anchor:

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

Your timings will differ; the gap will not. Same engine, same input, same answer. The only difference is that `^` pins the attempt to position zero instead of retrying at every position, and without it the work grows with the square of the input length: ten times the input costs about a hundred times the time.

## Quantifiers and Greed

| Quantifier | Means |
| --- | --- |
| `?` | Zero or one |
| `*` | Zero or more; matches the empty string, which is a trap in substitutions |
| `+` | One or more; the safest default when "nothing there" should fail |
| `{n}`, `{n,}`, `{n,m}` | Exactly n, at least n, n through m |

A quantifier binds to the smallest thing on its left: one character, one class, or one group. `(ab)+` repeats the pair; `ab+` is `a` then one or more `b`.

Every quantifier above is **greedy**: it takes as much as possible first, then gives back only as later parts of the pattern demand. Appending `?` makes it **lazy**: take as little as possible, then grow on demand. Appending `+` makes it **possessive** where the flavor allows it (PCRE2, Perl, Java, Python 3.11 and later): take the maximum and never give anything back.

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

The greedy `.*"` spans from the first quote to the last. The lazy `.*?"` stops at the first close. The third form, a greedy quantifier over a negated class, gets the right answer for a better reason: `[^"]*` cannot cross a quote at all, so the engine never explores a wrong span. Prefer the negated class to the lazy quantifier whenever the field has a character it cannot contain; it is a constraint, not an ordering, and it is also faster on failing input.

The dot-star trap is the single most common production regex bug: `"(.*)"` against two quoted fields on one line captures across both, because greedy repetition spans to the *last* delimiter, not the next one. `"([^"]*)"` fixes it by stating what the field cannot contain.

Read quantifier choice as a statement of intent: `+` over `*` says "this field is mandatory." `{1,64}` over `+` says "and there is a size limit," which is both documentation and a defense against the failure mode in the next major section.

## Groups and References

`(...)` captures; groups number themselves by the position of their opening parenthesis, left to right, starting at 1. Adding a group anywhere renumbers everything after it.

`(?:...)` groups without capturing or numbering. Use it every time you only need the bounding job (`(?:ERROR|WARN):`); it keeps the meaningful groups' numbers stable and tells the reader nothing downstream consumes it.

### Named Groups

| Flavor | Define | Reference |
| --- | --- | --- |
| Python `re` | `(?P<name>...)` | `(?P=name)` |
| JavaScript, Java, .NET | `(?<name>...)` | `\k<name>` |
| PCRE2, Perl | Both spellings | `\k<name>` or `(?P=name)` |
| Go `regexp` (1.22+) | Both spellings | No backreferences |
| Rust `regex` | Both spellings | No backreferences |

Python, through 3.15, rejects the bare `(?<name>...)` spelling with `unknown extension ?<n` (the last character is the first letter of the name). Write `(?P<name>...)` when a pattern might travel to Python; write `(?<name>...)` when it might travel to JavaScript or Java. No single spelling covers both camps.

### Backreferences

`\1` matches, at match time, another copy of whatever group 1 already captured. Backtracking engines have them (Perl, PCRE2, Python, JavaScript, Java, Ruby, .NET, and even BSD/GNU `grep` and `sed` in their POSIX dialects). RE2-class engines refuse them at compile time, permanently; it is not a missing feature, it is the design.

```console
$ node -e "console.log(/(a)\1/.test('aa'))"
```

```text
true
```

A Go program calling `regexp.Compile("(a)\\1")` instead fails to compile at all, with `invalid escape sequence: \1`. A backreference is also a performance document: it locks the pattern to a backtracking engine forever, so check whether a second pass or a capture-then-compare in the host language does the job before you reach for it.

### Alternation Precedence

`|` has the lowest precedence of any operator; each branch extends to the nearest enclosing group or the pattern's ends. `^a|b$` parses as `(^a)|(b$)`, "starts with a, or ends with b," and also approves `ab`. The fix is always a group:

```console
$ python3 -c "
import re
tests = ['a', 'b', 'xa', 'bx', 'ab']
print([s for s in tests if re.search(r'^(a|b)$', s)])"
```

```text
['a', 'b']
```

The moment a pattern contains `|`, group it before anchoring or quantifying anything around it.

### Replacement Syntax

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

Three traps. In Perl, `$0` is the name of the running script, not the match, and `${name}` is an ordinary Perl variable, not a named group. In Go, `$1x` is parsed as a group named `1x`, not group 1 plus the letter `x`; always brace Go references: `${1}x`. In Python, `\10` means group 10, not group 1 followed by a zero; write `\g<1>0` to disambiguate. When the replacement text is data rather than a template, escape it for the template language or use the function form of replacement, never hand-interpolate.

## Lookarounds

A lookaround asserts that a sub-pattern matches (or does not) at the current position, consumes nothing, and puts the engine back where it was.

| Construct | Name | Succeeds When |
| --- | --- | --- |
| `(?=X)` | Positive lookahead | `X` matches starting here |
| `(?!X)` | Negative lookahead | `X` does not match starting here |
| `(?<=X)` | Positive lookbehind | `X` matches ending here |
| `(?<!X)` | Negative lookbehind | `X` does not match ending here |

```console
$ echo 'cost $15 or $20, not 30' | pcre2grep -o '(?<=\$)\d+'
```

```text
15
20
```

### The Negative-Assertion Trap

Negative lookarounds interact with backtracking in a way that surprises people. `\d+(?! USD)` against `10 USD 20 EUR 30 USD` returns `['1', '20', '3']`, not `['20']`: at `10 USD` the greedy `\d+` takes `10`, the lookahead fails, the engine gives back the `0`, and now `1` followed by `0 USD` satisfies "no ` USD` follows." The fix is to deny the engine the shorter match: `\d+\b(?! USD)` or `\d+(?![\d ]*USD)`. Whenever you write a negative assertion next to a quantifier, ask what the engine does with one character fewer.

### Lookbehind Width by Flavor

| Flavor | Rule |
| --- | --- |
| Python `re` | Fixed width only; alternatives must all be the same length |
| PCRE2 (10.43+) | Fixed per alternative, plus bounded variable length up to 255 by default |
| Perl | Variable length up to 255 characters |
| Java | Bounded: needs a computable maximum length |
| JavaScript | Unrestricted, any length |
| Go, Rust | No lookarounds of any kind |

PCRE2 and Perl offer `\K` ("keep nothing matched so far"), which behaves like an unlimited-width lookbehind because the prefix is matched forward as ordinary pattern text, then discarded from the reported match:

```console
$ echo 'user=alice password=hunter2' | rg -oP 'password=\K\S+'
```

```text
hunter2
```

`\K` exists only in the PCRE family; ripgrep's default engine rejects it as an unrecognized escape.

### Two Passes Beat a Lookaround, Often

Every lookaround is one pattern expressing two conditions. Ask whether two plain patterns in sequence would be clearer, faster, and more portable; they usually are when the target engine is RE2-class (Go, Rust, ripgrep without `-P`), when the conditions are independent, or when performance on hostile input matters.

```console
$ grep ' 500$' access.log | grep -v '/health'
```

## Flavor Differences That Bite

| Construct | BRE | ERE | PCRE2 | Python | JavaScript | Go | Rust |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Bare `+ ? | {} ()` | No (escaped) | Yes | Yes | Yes | Yes | Yes | Yes |
| `\d \w \s` | Extension | Extension | Yes | Yes | Yes | Yes | Yes |
| Non-capturing `(?:...)` | No | No | Yes | Yes | Yes | Yes | Yes |
| Lazy `*?` | No | No | Yes | Yes | Yes | Yes | Yes |
| Possessive `*+` | No | No | Yes | 3.11+ | No | No | Trap: parsed as nested repetition |
| Backreference `\1` | Yes | Extension | Yes | Yes | Yes | No | No |
| Lookaround | No | No | Yes | Yes | Yes | No | No |
| Conditionals `(?(1)...)` | No | No | Yes | Yes | No | No | No |
| `\p{L}` | No | No | UTF mode | No (rejects) | `u`/`v` flag | Yes | Yes |
| Match rule | Leftmost-longest | Leftmost-longest | Leftmost-first | Leftmost-first | Leftmost-first | Leftmost-first | Leftmost-first |
| Linear-time guarantee | No | No | No | No | No | Yes | Yes |

Two false friends deserve their own line because they compile and mean something else. Python and JavaScript read `[[:digit:]]` as an ordinary class plus a literal `]`, not a POSIX named class. Rust's `regex` crate parses `a*+` as the nested repetition `(a*)+`, not a possessive quantifier, so a hardened PCRE2 pattern silently loses its armor when ported.

### POSIX BRE Versus ERE

```console
$ echo caaat | grep -o 'a\{2\}'
```

```text
aa
```

```console
$ echo caaat | grep -oE 'a{2}'
```

```text
aa
```

In BRE the bare `{2}` is three literal characters, so `grep -o 'a{2}'` finds nothing at all. Use `-E` by default: it matches what `awk` and `sed -E` already expect, so one mental model covers all three, and it is identical between GNU and BSD.

### Portability Rules of Thumb

1. Name the pattern's source and target flavor before you copy it anywhere; a pattern that compiles in the target is not thereby correct there.
2. The safe common core across every non-POSIX flavor is: escaped literals, explicit classes (`[0-9]`, `[A-Za-z]`), `.`, the four quantifier spellings, lazy quantifiers, `(?:...)`, alternation, `^`, `$`, and `\b` on ASCII text.
3. Prefer explicit classes to shorthand in validation; `[0-9]` is ASCII everywhere, `\d` is not.
4. Treat backreferences and lookarounds as engine commitments. They lock the pattern out of Go, Rust, and ripgrep without `-P`.
5. Do not ship possessive or atomic syntax in a pattern meant to run everywhere; JavaScript and Go reject it, and Rust misreads it.
6. In shell scripts, pick ERE and stay inside the POSIX core: `grep -E`, `sed -E`, `awk` agree across GNU and BSD.

## One-Liners by Tool

Build the fixture once:

```console
$ cat > app.log <<'EOF'
2026-10-28T09:14:02Z INFO  api request id=7f3a path=/health status=200 ms=3
2026-10-28T09:14:05Z WARN  api request id=7f3b path=/orders status=429 ms=41
2026-10-28T09:14:07Z ERROR db  timeout after 5000ms host=db-1.example.test
2026-10-28T09:14:09Z INFO  api request id=7f3c path=/orders status=200 ms=12
2026-10-28T09:14:11Z ERROR api request id=7f3d path=/pay status=500 ms=230
EOF
```

### grep

Filter lines by severity, with alternation and a bounded digit class:

```console
$ grep -E 'status=(429|5[0-9]{2})' app.log
```

```text
2026-10-28T09:14:05Z WARN  api request id=7f3b path=/orders status=429 ms=41
2026-10-28T09:14:11Z ERROR api request id=7f3d path=/pay status=500 ms=230
```

Extract and histogram a field in one pipeline:

```console
$ grep -oE 'status=[0-9]+' app.log | sort | uniq -c
```

```text
   2 status=200
   1 status=429
   1 status=500
```

Reach for `-F` when the search text is data, not a pattern (an IP, a path, a message pasted from a ticket); it removes every metacharacter, so a dot means a dot. `-w` matches only where the hit is a whole word; `-x` requires the whole line.

### sed

Reorder a date with capture groups:

```console
$ echo '2026-10-28' | sed -E 's/([0-9]+)-([0-9]+)-([0-9]+)/\3.\2.\1/'
```

```text
28.10.2026
```

Extract a capture group with `-n` and the `p` flag, since `sed` has no `-o`:

```console
$ sed -n -E 's/.*status=([0-9]+).*/\1/p' app.log
```

```text
200
429
200
500
```

In-place editing differs between GNU and BSD `sed`; the attached-suffix form `sed -i.bak` works in both. [The Shell and Coreutils manual](/docs/shell_coreutils/#sed--i-works-on-linux-but-fails-on-macos) owns that trap and its error messages.

### awk

Count severities with a field test:

```console
$ awk '$2 ~ /^(WARN|ERROR)$/ { n++ } END { print n }' app.log
```

```text
3
```

Extract a numeric field with `match()` and `substr()`, since POSIX `awk` has no group references at all:

```console
$ awk '{ if (match($0, /ms=[0-9]+/)) print substr($0, RSTART + 3, RLENGTH - 3) }' app.log
```

```text
3
41
12
230
```

`awk` has no `\d`, `\w`, or `\s`; write POSIX classes for anything meant to be portable, and double every backslash in a regex built from a string rather than written between slashes.

### ripgrep

Default ripgrep speaks the Rust RE2-class engine: Unicode-aware, linear-time, no lookarounds or backreferences.

```console
$ rg -N 'status=5\d\d' app.log
```

```text
2026-10-28T09:14:11Z ERROR api request id=7f3d path=/pay status=500 ms=230
```

Preview a replacement safely; `-r` never touches the file:

```console
$ rg -N -o 'id=(\w+)' -r '$1' app.log
```

```text
7f3a
7f3b
7f3c
7f3d
```

When the task genuinely needs a lookaround or backreference, swap in PCRE2 for that one search with `-P`, and accept that you have given up the linear-time guarantee for it:

```console
$ rg -N -o -P '(?<=status=)5\d\d' app.log
```

```text
500
```

### jq Regex Functions

jq's regex functions (`test`, `match`, `capture`, `scan`, `splits`, `sub` and `gsub`) run Oniguruma, a backtracking engine with Perl-style syntax including lookarounds, backreferences and named groups. Patterns live inside jq string literals, so every backslash is doubled. The rest of jq belongs to [the jq and yq manual](/docs/jq_yq/).

```console
$ echo '{"name":"web-01.example.test"}' | jq '.name | test("^web-"; "i")'
```

```text
true
```

```console
$ echo '{"name":"web-01.example.test"}' | jq '.name | capture("^(?<role>[a-z]+)-(?<n>\\d+)")'
```

```text
{
  "role": "web",
  "n": "01"
}
```

There is no `\1` or `$1` in a jq replacement; name every group you plan to reuse and reference it with `\(.name)` string interpolation inside `sub` or `gsub`.

## Catastrophic Backtracking and How to Avoid It

A regex on a backtracking engine is a program whose running time depends on the input. Most patterns run in time proportional to input length. A few run in time proportional to the square of the input. A few more double in time with every added character, and that last class is the one that takes services down.

### The Mechanism

`(a+)+$` against a run of `a` characters followed by `!` can never match, because the `!` sits before the end. A human sees that instantly. A backtracking engine proves it by trying every way to split the run of `a`s between the inner and outer quantifier, and a run of n characters splits `2^(n-1)` ways. Every added character doubles the work.

Measured on one laptop; absolute times vary by machine, but each two added characters multiply the time by about four on every machine:

| n | Python 3.14 | Node.js 24 |
| --- | --- | --- |
| 20 | 0.064 s | 0.10 s |
| 24 | 0.93 s | 0.15 s |
| 26 | 3.7 s | 0.59 s |
| 28 | 14.7 s | 2.4 s |

The same pattern on the same shape of input takes Go's RE2-class engine about a tenth of a millisecond at n=2,600. RE2-class engines never enumerate splits; the growth rate is the whole story, and it does not change with better hardware.

### The Dangerous Shapes

Learn to see these in review. Each one means "there is more than one way to match the same substring, and something later can fail":

* **Nested quantifiers.** `(a+)+`, `(a*)*`, `(\w+\s?)*`. Bounding the inner quantifier does not help: `(a{1,10})+` grows exactly the same way.
* **Overlapping alternation under a quantifier.** `(a|a)*`, `(\w|\d)+`, `(.|\s)*`. Whenever two branches can match the same text, a quantifier around them multiplies the choices.
* **Adjacent quantifiers that can trade characters.** `.*(?:.*=.*)` is the shape behind Cloudflare's global outage of 2 July 2019, per [their postmortem](https://blog.cloudflare.com/details-of-the-cloudflare-outage-on-july-2-2019/): several `.*` could split the same text among themselves.
* **Unanchored patterns with a long failing scan.** A whitespace-trimming pattern ending in `[\s\u200c]+$`, run against roughly 20,000 consecutive whitespace characters that were not at the end of the string, took Stack Overflow down for 34 minutes on 20 July 2016, per [their postmortem](https://stackstatus.tumblr.com/post/147710624694/outage-postmortem-july-20-2016).

The cure is to give every character exactly one way to be matched: replace `(.|\s)*` with `[\s\S]*`, replace `.*=.*` with `[^=]*=.*`, replace `(\w+\s?)*` with `\w+(?:\s\w+)*`.

### Defenses

Fix the pattern first. Where the flavor supports it, an atomic group or possessive quantifier collapses the search back toward linear:

Measured with Python 3.14:

| Pattern | n=26 | n=2,600 |
| --- | --- | --- |
| `(a+)+$` | 3.7 s | not attempted |
| `(?>a+)+$` | under 0.1 ms | 1.0 ms |
| `(a++)+$` | under 0.1 ms | 1.0 ms |

Remember the portability cost from the flavor table: atomic and possessive syntax is rejected by JavaScript and Go and misread by Rust.

Bound what can repeat: `[a-z0-9-]{1,63}` instead of `[a-z0-9-]+` caps how much text one attempt can consume, but only when the bound limits the whole pattern; a bounded inner quantifier under an unbounded outer one does not help.

Then bound the damage for everything you have not reviewed. Reject input over a sane length before the regex ever runs; an exponential pattern on 25 characters is milliseconds, the same pattern on 50 is days. Set a timeout where the engine offers one: .NET's `Regex` constructor takes one natively, PCRE2 has a configurable match-step limit, Python's standard `re` has none (the third-party `regex` package does), and plain JavaScript has none at all. A timeout is a circuit breaker, not a fix; the request still fails, and an attacker can still spend the full timeout on every request.

The structural fix is an RE2-class engine. No input can trigger catastrophic behavior there, by construction, which is a documented guarantee, not a best effort. Use Go or Rust's standard engines directly, ripgrep without `-P`, the `google-re2` bindings for Python, or the `re2` package for Node.js, whenever the pattern runs against untrusted input. The price is the same feature set you already gave up for portability: no backreferences, no lookarounds.

### When Regex Is the Wrong Tool

Nested structures (HTML, XML, JSON) cannot be matched by true regular expressions, because recognizing arbitrary nesting needs a stack, and a finite automaton has none. Backtracking engines can fake it with recursion, but they make poor parsers anyway: the formats have rules (escaped quotes, CDATA, attribute quoting) a pattern does not encode, and a malformed document can make a recursive pattern explore exponentially many partial parses. Use the parser: `jq` or `json.loads()` for JSON, an HTML or XML library for markup. Never make a security decision (an SSRF filter, a redirect allowlist) with a URL regex; parsers and regexes disagree on inputs like `https://example.test@attacker.test/`, and attackers use the disagreement.

## When It Breaks

### Pattern Matches Too Much

Symptom: a quoted-field or tag-stripping pattern silently spans two delimiters instead of stopping at the first one.

Replace the greedy dot-star with a negated class that states what the field cannot contain:

```console
$ python3 -c "import re; print(re.search(r'\"([^\"]*)\"', 'key=\"v1\" other=\"v2\"').group(1))"
```

```text
v1
```

### Pattern Hangs or Burns CPU

Symptom: a request with a short, specific input pins a core for seconds or longer; see [Catastrophic Backtracking](#catastrophic-backtracking-and-how-to-avoid-it).

Check the pattern for nested or overlapping quantifiers first, then add a length limit on the input ahead of the regex regardless of what you find.

### Lookaround or Backreference Rejected at Compile Time

Symptom: Go says `invalid or unsupported Perl syntax: (?=` or `invalid escape sequence: \1`; Rust's `regex` crate says `look-around ... is not supported`; ripgrep suggests `--pcre2`.

This is the automata family's structural boundary, not a bug or a missing flag. Swap in `-P`/`--pcre2` for that one search at the shell, or restructure into two passes or a capture-then-compare in code.

### Same Pattern, Different Match Text

Symptom: the same alternation returns different substrings in `grep -E` versus everything else.

POSIX tools are leftmost-longest; every other engine in this manual is leftmost-first. Order alternatives longest-first for the non-POSIX engines, or accept the POSIX answer when the target is `grep` or `sed`.

### Validation Accepts a Trailing Newline or a Multiline Attack String

Symptom: `^\d+$` accepts `"42\n"` in Python, or `(?m)^[a-z]+$` approves `"safe\nrm -rf /"`.

Use `re.fullmatch()` or `\A...\z` instead of `^...$` for validation, and never pair `^...$` validation with multiline mode.

### grep Warns About a Stray Backslash

Symptom: GNU `grep` prints `grep: warning: stray \ before d` (or before another letter), and the pattern matches the wrong lines.

GNU `grep` has no `\d`; since 3.8 it warns and treats `\d` as a literal `d`. The same happens for any backslash before a character that is not special. Write the class out, or switch to the PCRE2 engine with `-P` when you need Perl syntax:

```console
$ grep -E 'status=[0-9]{3}' app.log
```

### \d or \w Matches Non-ASCII Text Unexpectedly

Symptom: a validator that was supposed to reject anything but ASCII digits accepts a non-ASCII digit, or a tokenizer in JavaScript splits an accented word in two.

Python and Rust are Unicode-aware by default for `\d`, `\w`, and `\b`; JavaScript, Go, and default PCRE2 are ASCII-only. Write `[0-9]` or add `re.ASCII` / `(?a)` in Python when you want the ASCII reading regardless of flavor default.

### Named Group Syntax Error Crossing a Language Boundary

Symptom: `(?<name>...)` fails in Python with `unknown extension ?<`, or `(?P<name>...)` fails in JavaScript.

There is no universal spelling. Use `(?P<name>...)` for Python, `(?<name>...)` for JavaScript and Java, or keep two copies of the pattern when it must run in both camps.

### Possessive or Atomic Syntax Compiles but Does the Wrong Thing

Symptom: a hardened PCRE2 pattern with `a*+` behaves correctly under `pcre2grep` but matches differently under `rg` without `-P`.

Rust's `regex` crate parses `a*+` as the nested repetition `(a*)+`, not a possessive quantifier; it is a false friend, not an error. Confine possessive and atomic syntax to code that names its engine explicitly.

## Quick Reference

| Metacharacter | Meaning |
| --- | --- |
| `.` `^` `$` | Any char except newline; start; end |
| `* + ? {n,m}` | Quantifiers (greedy); append `?` for lazy, `+` for possessive (PCRE2/Perl/Java/Python 3.11+) |
| `(` `)` `|` `[` `\` | Group; alternation; class; escape |

| Anchor | Meaning |
| --- | --- |
| `\A` `\z` | Absolute start, absolute end (not JS/POSIX; `\z` is Python 3.14+) |
| `\b` `\B` | Word boundary; its complement |

| Group | Meaning |
| --- | --- |
| `(?:...)` | Non-capturing |
| `(?P<n>...)` / `(?<n>...)` | Named (Python / everyone else) |
| `\1`, `(?P=n)`, `\k<n>` | Backreference, named (not Go/Rust) |

| Lookaround | Meaning |
| --- | --- |
| `(?=X)` `(?!X)` | Lookahead, positive/negative (not Go/Rust/POSIX) |
| `(?<=X)` `(?<!X)` | Lookbehind, positive/negative (width varies by flavor, see table above) |

| Tool | Flavor | Daily flags |
| --- | --- | --- |
| `grep` | BRE default, `-E` for ERE | `-E -F -P -o -w -x -i -v -c -n` |
| `sed` | BRE default, `-E` for ERE | `-E -n`, `p` flag, `-i.bak` |
| `awk` | ERE | `-F 're'`, `~`, `match()`, `sub()`, `gsub()` |
| `rg` | Rust RE2-class by default | `-P -U --multiline-dotall -r -F -w -o -N` |
| `jq` | Oniguruma (Perl-style, backtracking) | `test() match() capture() scan() splits() sub() gsub()` |

| Dangerous shape | Safe rewrite |
| --- | --- |
| `(a+)+`, `(\w+\s?)*` | Remove the ambiguity: `a+`, `\w+(?:\s\w+)*` |
| `(a|a)*`, `(.|\s)*` | `[\s\S]*` or a single non-overlapping class |
| `.*(?:.*=.*)` | `[^=]*=.*` |
| Any unanchored scan on attacker-controlled length | Anchor it, or bound the input length first |

## Sources

Each engine's own reference is authoritative over any summary, including this one.

- [POSIX regular expressions (The Open Group Base Specifications, Chapter 9)](https://pubs.opengroup.org/onlinepubs/9799919799/basedefs/V1_chap09.html): BRE and ERE syntax, bracket expressions, named classes and leftmost-longest matching.
- [GNU grep manual](https://www.gnu.org/software/grep/manual/grep.html): `\w` and `\s` as extensions, backreferences, and `\d` under `-P` versus Perl and `pcre2grep`.
- [PCRE2 pattern syntax](https://www.pcre.org/current/doc/html/pcre2pattern.html): PCRE2 10.49 lookbehind limits, possessive and atomic syntax, UCP and `\p`.
- [Perl regular expressions (perlre)](https://perldoc.perl.org/perlre): Perl 5.44 syntax, variable-length lookbehind and `\K`.
- [Python `re` module](https://docs.python.org/3/library/re.html): `\z` (added in 3.14), possessive quantifiers and atomic groups (3.11), named-group syntax and `fullmatch`.
- [MDN regular expressions guide](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Regular_expressions): JavaScript syntax, including the `u` and `v` flags.
- [Go `regexp/syntax`](https://pkg.go.dev/regexp/syntax): Go's RE2 syntax, named groups and what it rejects.
- [RE2 syntax](https://github.com/google/re2/wiki/Syntax): the linear-time engine family and its unsupported constructs.
- [Rust `regex` crate](https://docs.rs/regex/latest/regex/): syntax, Unicode defaults and the linear-time guarantee behind ripgrep.
- [jq manual](https://jqlang.org/manual/): jq 1.8 regex functions and Oniguruma.
- [CWE-1333](https://cwe.mitre.org/data/definitions/1333.html): inefficient regular expression complexity (ReDoS).
- [Cloudflare outage postmortem, 2 July 2019](https://blog.cloudflare.com/details-of-the-cloudflare-outage-on-july-2-2019/): the `.*(?:.*=.*)` backtracking outage.
- [Stack Overflow outage postmortem, 20 July 2016](https://stackstatus.tumblr.com/post/147710624694/outage-postmortem-july-20-2016): the whitespace-trimming backtracking outage.
