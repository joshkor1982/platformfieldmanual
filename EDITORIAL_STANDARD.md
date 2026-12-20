# Editorial Standard for the Field Manuals

This is the bar every manual in `src/content/docs/docs/` meets before it ships. The
manuals are public and carry the author's name, so each one is a publication, not a
note. Read this before writing or editing a manual.

The Markdown in `src/content/docs/docs/<slug>.md` is the single source. The PDFs, the
EPUBs and the complete edition (`complete.md`) are generated from it in CI. Never edit
`complete.md` by hand; run `python3 scripts/build_complete.py`.

## Who the Reader Is

A working engineer, often junior to mid level, who has a job to do with this tool today.
They may be on a slow or disconnected network. They want to understand the tool well
enough to run it, and they want the exact commands. They are smart and busy; they are not
an expert in this tool yet.

Write the way a good O'Reilly book reads: practical, plain, backed by expert research,
never academic and never padded.

## Accuracy Comes First

1. **Every version number and release date is verified** on the project's own release
   page, changelog or official documentation. If you cannot verify a version or date,
   do not guess: remove the specific claim or state only what you verified.
2. **Every command, flag, configuration key and API field is checked** against the
   official documentation for the version the manual names. Replace anything
   deprecated, renamed or removed, and say what replaced it when readers will meet the
   old form in the wild.
3. **Run what you can.** When a tool is available locally (git, jq, openssl, ssh, curl,
   tmux, grep, sed, awk), run the command and confirm the output shown. Sample output
   appears only where it is deterministic.
4. **Defaults and limits are stated with their source.** Ports, timeouts, retention,
   size limits and default behaviors are the claims readers act on; verify each one.
5. **No invented facts.** No made-up benchmark numbers, adoption statistics, quotes or
   history. A claim you cannot source is cut.

## The Shape of a Manual

Every manual uses this skeleton. Section names in quotes are fixed; the body sections
in between are named for what they teach.

1. **"About This Manual"**: what the manual covers and leaves out, who it is for, what
   the reader needs first (with links to the manuals that cover it), the version or
   versions it was written against, and the date it was checked against official
   documentation. Two short paragraphs, no more.
2. **An opening concept section**, usually "Purpose and Scope": what the tool is, the problem
   it solves, where it sits in a platform, and the few ideas the rest of the manual
   depends on. Start from zero. A concrete example beats an abstract definition.
3. **Body sections in the order a reader learns and operates the tool**: install or a
   minimal working setup, then the core tasks, then operations (upgrades, backup and
   restore, security, running disconnected). Each section opens with a sentence of
   context that says why the reader is here.
4. **"Failure Modes and Fixes"**: one `###` per symptom, named the way the reader would describe
   it ("Pods Stay Pending", not "Scheduler Issues"). Each gives the symptom, the likely
   causes in order of likelihood, the command that tells them apart, and the fix.
5. **"Quick Reference"**: the commands and settings the reader comes back for, in
   tables or short lists. Nothing here that the body does not explain.
6. **"Sources"**: primary sources only (official docs, release notes, specifications,
   RFCs, project repositories, foundation pages), each as a Markdown link with a few
   words on what it supports. At least five for a tool manual.

A manual may add a short "Choosing <Tool>" or comparison section before Quick
Reference when the decision is a real one for the reader.

## Flow

- **Context before detail.** Say what a thing is and why it matters before the table,
  the setting or the command.
- **Define every term at first use**, in plain words, beside the term. Never use an
  acronym or project label without its expansion and meaning nearby.
- **Each section earns its place in the order.** A reader going top to bottom never meets
  a concept that a later section introduces. If they must, link forward explicitly.
- **Transitions.** The first sentence of a section connects it to what came before or
  says what the reader is about to do.
- **Cross-reference the series.** When a manual leans on another topic the library
  covers, link it on first mention: `[the TLS Certificates manual](/docs/tls_certificates/)`.
  Do not re-teach what another manual owns; summarize in a sentence and link.
- **No contradictions across the series.** Advice on shared topics (TLS, secrets,
  backups, DNS, time sync) agrees with the manual that owns the topic.

## Voice and Style

- Google developer style: active voice, present tense, second person, short sentences,
  one idea per sentence.
- A heading names the subject of its section as a statement, as it would appear in the
  contents of an engineering report: "Token Storage Locations", not "Where Tokens Live".
  No heading is a question, with or without the mark, and none starts with What, Why,
  How, When, Where, Who or Which. A procedure may start with a verb: "Restore a Database
  From Backup". Write the heading last, from the text under it.
- Title Case for headings; sentence case for prose. Tool and command names keep their
  real casing (`kubectl`, `etcd`, `systemd`).
- No em dashes or en dashes anywhere, including code comments. Use a comma, a colon,
  parentheses or two sentences. Ranges use "to".
- Plain ASCII in prose. Non-ASCII appears only inside an example that is about Unicode.
- No sales or filler words. `scripts/audit_manuals.py` holds the list (the `TELLS`
  pattern) and flags them; also avoid "just", "easily" and "powerful" as intensifiers.
- No author process. Never write about how the manual was produced, what an edition did
  not verify, review passes, build gates or drafts. If something is not covered, say what
  the manual covers instead. If a procedure is a lab starting point rather than a
  production design, say that once, plainly, as advice to the reader.
- Use "you" for the reader. Avoid "we" and "I".

## Commands and Code

- **One command per code block**, each with its own lead-in sentence saying what it
  does. A configuration file, a heredoc, a single pipeline that is one action, or a
  short session that shows a command with its output stays in one block.
- Fence languages: `console` for commands, each command prefixed with the `$ ` prompt
  and followed by its output when the output is shown; the real language for files
  (`yaml`, `ini`, `toml`, `json`, `hcl`); `text` for plain output.
- Commands that need root are shown with `sudo`, not a `#` prompt.
- Placeholders are obvious and consistent: `<cluster-name>`, reserved names
  (`example.com`, `example.org`, or a `.test` name such as `registry.example.test`),
  and documentation addresses (`192.0.2.0/24`, `198.51.100.0/24`,
  `203.0.113.0/24`, `2001:db8::/32`). Private ranges are fine for lab networks.
- Destructive commands carry a one-line warning before the block saying what they
  destroy.

## What Never Appears

- Employer, unit, program, partner or customer names; real hostnames, IP addresses,
  account IDs, people or incidents. Teach with generic examples.
- Disguised retellings of real incidents.
- Controlled, sensitive or operational detail about any real deployment.
- Placeholder text, TODO markers or unfinished sections.

## Definition of Done

A manual is done when:

- [ ] Every version, date, default, flag and command was verified against an official
      source, and the "About This Manual" check date is the date of that verification.
- [ ] It follows the skeleton, with the fixed section names.
- [ ] A reader reading top to bottom never meets an undefined term.
- [ ] Every section opens with context and connects to the one before.
- [ ] Related manuals are linked at first mention.
- [ ] "Failure Modes and Fixes" covers the failures readers hit most, by symptom.
- [ ] "Sources" lists at least five primary sources with what each supports.
- [ ] No dashes, no filler words, no author process, nothing from "What Never Appears".
- [ ] `npm run build` succeeds.
