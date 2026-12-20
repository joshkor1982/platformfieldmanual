## Find Things

| Key | What it does |
| --- | --- |
| `s` | Search every command and page. Say it in plain words; typing slips are fine |
| `/` | Filter the list on screen, or find words in the manual you are reading |
| `:` | Go somewhere by name. Press `tab` to complete |
| `1` `2` `3` | All manuals, all commands, all shelves |
| `4` | Problems: every "Failure Modes and Fixes" entry. Press `/` and type what you see |
| `5` | Tools worth having. `r` installs one, with the command that fits this computer |
| `0` | The start screen |

Search shows the closest answers first. Press `enter` to finish typing, then `enter` to open a result. Press `esc` while editing to restore the previous search. Commands and Problems also show the closest matches when a filter finds nothing.

## Move Around

| Key | What it does |
| --- | --- |
| `↑` `↓` or `k` `j` | One row |
| `ctrl+b` `ctrl+f`, `pgup` `pgdn` | One page |
| `g` `G` | Top, bottom |
| `enter` | Open what is selected |
| `esc` | Clear the filter, then go back |
| `q` | Go back, or quit from the first screen |

## Use a Command

| Key | What it does |
| --- | --- |
| `c` | Copy the selected command |
| `r` | Run it. You fill in the blanks and can edit the line first |
| `a` | In a command list, switch between the everyday commands and all of them |
| `x` | List every command of the selected manual |

A `!` beside a command means it comes with a caution. Read it under the list before you run the command. Words in angle brackets, such as `<namespace>`, are blanks for you to fill in.

Fill each blank with one value. Edit the full line for spaces and shell syntax. Check the directory and the whole command. Cautions and edits require a typed `yes`. Press `esc` to cancel.

Commands reviewed with `r` or `R` run in a separate shell. Use the pane below to keep changes from `cd` and `export`.

## Grey Suggestions

| Key | What it does |
| --- | --- |
| `tab` | Take the grey suggestion. `right` and `end` also take it at the end of the line |
| `ctrl+right` `alt+f` | Take only its next word |
| `ctrl+n` | Review the next command shown in grey after a command runs |

As you type in the search box, the `R` command box or after `:run`, the rest of a matching command from the library appears in grey. Keep typing to ignore it. Taking it only fills in text: you still fill each blank, read any caution and type `yes`. Type `:suggest off` to turn suggestions off, and `:suggest on` to bring them back.

## Work Beside the Manual

On macOS and Linux, press `F2` or `Ctrl+G` to open a shell below the manual. Type a command and press `enter` to run it immediately with your permissions. Press the same shortcut to switch back and search while the command runs. The shell keeps its directory, variables and output. Use `pgup` and `pgdn` to scroll, `Ctrl+C` to interrupt a command and `exit` to close the shell.

On any platform, press uppercase `R` or type `:run echo hello` for one command. Check the command and directory, press `enter`, then type `yes` and press `enter` to run. Use `esc` to cancel. Press `enter` after the command finishes to return to the same page.

## Read a Manual

| Key | What it does |
| --- | --- |
| `tab` `shift+tab` | Pick the next or previous command, then `c` copies it and `r` runs it |
| `]` `[` | Next, previous section |
| `i` | Contents |
| `l` | Links to other manuals |
| `n` `N` | Next, previous match after `/` |

## Go To

| Type | To get |
| --- | --- |
| `:kubernetes` | That manual. `:k8s` works too |
| `:kubernetes logs` | Its commands that mention logs |
| `:commands rollout` | Everyday commands that mention rollout |
| `:all rollout` | The same, from every command in the manuals |
| `:problems pending` | Things that go wrong, that mention pending |
| `:tools yaml` | Tools that mention yaml |
| `:theme light` | Light colors. Also `dark` and `auto`, which follows your terminal |
| `:lang ja` | 日本語. Use `:lang en` for English |
| `:suggest off` | No grey suggestions. `:suggest on` brings them back |
| `:quit` | Out |

Press `t` to switch between light, dark and auto. Press `L` to choose a language, `/` to filter by name or code, then `enter` to save. Both choices are saved. For one session, use `pfm --lang ja` or `pfm --lang en`. Manuals and commands remain in English.

## From the Shell

```text
pfm languages              list the language codes
pfm kubernetes             open a manual
pfm search rotate secrets  print matches and exit
pfm commands helm upgrade  print matching commands and exit
pfm problems x509          print fixes for a failure and exit
pfm tools yaml             print tools and how to install them
pfm show helm | less       print a manual
```
