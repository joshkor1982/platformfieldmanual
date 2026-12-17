## Find Things

| Key | What it does |
| --- | --- |
| `s` | Search every command and page. Say it in plain words; typing slips are fine |
| `/` | Filter the list on screen, or find words in the manual you are reading |
| `:` | Go somewhere by name. Press `tab` to complete |
| `1` `2` `3` | All manuals, all commands, all shelves |
| `4` | Problems: every "When It Breaks" entry. Press `/` and type what you see |
| `5` | Tools worth having. `r` installs one, with the command that fits this computer |
| `0` | The start screen |

Search shows the closest answers first, so adding a word helps even when not every page has it. A filter is strict: it keeps only what contains every word.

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

A command runs in its own shell, so `cd` and `export` do not last after it ends. Copy those instead.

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
| `:quit` | Out |

Press `t` to switch between light, dark and auto. The choice is saved.

## From the Shell

```text
pfm kubernetes             open a manual
pfm search rotate secrets  print matches and exit
pfm commands helm upgrade  print matching commands and exit
pfm problems x509          print fixes for a failure and exit
pfm tools yaml             print tools and how to install them
pfm show helm | less       print a manual
```
