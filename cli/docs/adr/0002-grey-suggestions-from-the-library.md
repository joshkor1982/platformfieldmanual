# 2. Grey Suggestions From the Library

Date: 2026-12-20

## Status

Proposed

## Context

`pfm` holds about 4,000 curated commands, sorted into topics in the order someone uses each tool. A reader who types `helm up` in the search box or the `R` command box usually wants one of a handful of Helm commands, and after `helm upgrade` finishes the next step is nearly always `helm status`, or `helm history` if it failed. Today the reader has to know that, or go and look it up.

Shells such as fish show the rest of a likely command in grey after the cursor, and Tab takes it. Readers asked for the same thing here, plus a grey hint of what to run next after a command finishes.

Three rules from [ADR 1](0001-one-calm-offline-screen-for-finding-and-running-commands.md) constrain the design. `pfm` never uses the network (requirement 8). Nothing runs by surprise: the reader sees the finished line, its directory and any caution, and `R` always needs a typed `yes` (requirement 9). Every key answers within 150 milliseconds (requirement 7).

## Decision

Suggestions come only from the library built into the program, and taking one only fills in text.

### While Typing

In the search box, the `R` command box, the line after `:run` and the line editor of a review, the rest of the best curated command shows in grey after the cursor. `tab` takes it, and so do `right` and `end` at the end of the line. `ctrl+right` and `alt+f` take only the next word. Any other key keeps its meaning, so a reader who ignores the grey text loses nothing.

A suggestion is a curated command whose text starts with what is typed, ignoring case. The first match wins, looking in this order: the manual the reader is in (a tool page counts as its tool's manual) or, outside any manual, the manual of the command last copied or run; then the commands copied or run this session, newest first; then the library in order. Nothing appears for fewer than two characters, for a command longer than one line, or when the match is exactly what is typed.

Taking a suggestion that has blanks such as `<release>` opens the usual one-value-at-a-time steps, because `<release>` left in a shell line is a redirection and could overwrite a file. The command's caution comes with it, and the line still ends with a typed `yes`. In the review of a command chosen from a list, which runs on `enter`, no grey text appears until the line is edited and therefore needs a `yes`. The confirmation step never shows grey text, so the last thing seen before running is exactly the line that runs.

Tab keeps its old meanings where it had one. In the `:` prompt it already completed names, and it still does. In a manual it picks the next command, and on the start screen it moves down. Neither of those screens takes typed text, so they never show grey completions.

### After a Command Runs

When a command reviewed with `r` or `R` finishes, one grey line under the page names the next command, with `ctrl+n Review`. `ctrl+n` opens it in the normal review, with any blank that shares a name with a blank of the command that ran, such as `<release>`, already filled in. The reader still presses `enter` on each value. The line stays on that page until the reader leaves it. It disappears while a prompt is open.

After a command succeeds, the next command is the one that follows in the same topic of the same manual. After a failure there is no such default, because the next step of a workflow is a poor guess at a fix: only a rule can suggest something. `internal/library/next_rules.go` holds a plain list of rules that override this: each names the start of the line that ran, in whole words, and the command to suggest after success and after failure, by the start of its text. The longest matching rule wins. `Unless` skips a rule for lines such as dry runs. A rule's target is looked up in the library once. A target the library lacks is skipped, the usual answer stands, and `TestNextRulesExist` lists the missing targets. Adding a rule needs no change to code.

### Settings and Display

`:suggest off` and `:suggest on` turn both features off and on. The choice is saved as `suggestions` in the settings file and is on when missing.

The grey is a new theme color, quieter than muted text but still at least 4.5 to 1 against both the page and the code background. With `NO_COLOR` set, grey and typed text look the same, so the suggestion moves to the footer as `tab <command>` instead of after the cursor. Grey text only fills the room left on the cursor's row and is cut with `…`, so it never wraps or moves anything.

## How It Is Checked

| Requirement | Check |
| --- | --- |
| Ranking, never the same text, one line only | `TestCompleteRanking`, `TestGhostFollowsTheManual` |
| Taking all or one word, Esc unchanged | `TestGhostWhileSearching`, `TestAcceptOneWord` |
| Blanks, caution and `yes` after taking | `TestGhostInRunAndCommandBox`, `TestAcceptedCommandKeepsItsCaution`, `TestNoGhostOnAnUnchangedLine` |
| Cut at the edge, wide characters | `TestGhostIsCutAtTheEdge` |
| Next command, success and failure, carried values | `TestNext`, `TestNextAfterRunning`, `TestNextAfterFailure` |
| Rules are data, missing targets skipped | `TestNextRulesAreData`, `TestNextRulesExist` |
| Off switch, saved | `TestSuggestionsCanBeTurnedOff`, `TestSuggestionsSetting`, `TestSuggestionsPreference` |
| `NO_COLOR` and contrast | `TestSuggestionWithoutColor`, `TestContrast`, `TestSuggestionIsQuieterThanText` |
| Speed | `TestSuggestionsAreFast`, `TestCompleteIsFast`, `BenchmarkComplete` |
| Arbitrary input | `FuzzSearch` also completes the query and asks for its next command |

## Alternatives Considered

- **Draw the hint in the split shell's prompt.** Rejected: the shell owns its prompt line, and text written into it could be taken as input. The pane is a real Bash with readline, history and its own Tab, so `pfm` sees keys but not the line that finally ran or its exit status. A guess there would be wrong too often to trust.
- **Use Tab to open the next command.** Rejected: Tab already picks the next command in a manual and moves down on the start screen, which are the screens a reader returns to after running. `ctrl+n` means the same thing everywhere.
- **Rank by fuzzy search score.** Rejected: grey text after the cursor must continue exactly what is typed, or it reads as a correction. Search already does fuzzy matching one screen away.
- **Learn from the reader's history across sessions.** Rejected for now: it means writing what people run to disk, and ADR 1 keeps `pfm` from touching anything beyond its own settings. Ranking uses only this session.
- **Suggest after every outcome from one list.** Rejected: after a failed upgrade the useful step is to look back, not to check status, so rules have separate success and failure answers.

## Consequences

- A reader can type the start of a command and press Tab instead of looking it up, and is reminded of the usual next step.
- Suggestions are only as good as the order of commands in each topic. A badly ordered topic gives poor next commands until it is reordered or a rule is added.
- The library's curated set must stay one command per line for most entries. Multiline entries are never suggested.
- One more row is used under the page while a next command is shown. Windows under 14 rows do not show it.

## Revisit When

- Readers ask for suggestions in the split shell, or for history kept between sessions.
- The rules table grows past a page, which would suggest the topic order needs fixing instead.
- Completion takes more than a few milliseconds a key.
