// The five Bash Builder scenarios, easy to hard. Each one adds a piece of how
// a shell script connects: a variable feeds an argument only when it is quoted
// right, a command's exit status feeds if, && and CI, stdout feeds a pipe while
// stderr goes around it, a glob and a read loop feed a loop body, and a
// function gets $1 from the line that calls it.
//
// The shape follows kubernetes.mjs: {{name}} marks a value the player fills in,
// `options` lists the choices, `given` values arrive finished. Every option was
// run in Bash 5.2.37 (Debian 13, GNU coreutils 9.7) and Bash 5.3 (the official
// bash image, on Alpine with BusyBox), with pg_dump 18.7, curl 8.14.1 against a
// local HTTP server, and Debian's cron daemon for the cron lines. Bash printed
// the same messages in both. Bash 3.2 (macOS), dash and BusyBox sh were run
// too; where they differ, the message names the tool or the version. A message
// quotes a tool word for word only where it printed that text; the messages
// from cp and ls are those of GNU coreutils, and the scenario says so.

const is = (ref, want) => (get) => get(ref) === want;

// The CI step that runs check.sh, then deploy.sh. Built in exit_codes, given in deploy.
const chain = {
  id: 'l_chain', from: 'ci', to: 'deploy', label: 'then',
  ok: 'check.sh exits 0, so && runs deploy.sh.',
  rules: [
    { uses: ['ci.chain'], test: is('ci.chain', '&&'),
      why: (get) => (get('ci.chain') === '||'
        ? '|| runs deploy.sh only when check.sh fails: a passing check skips the deploy, and a failing one starts it.'
        : '| is a pipe, not a condition. It starts both scripts at once and feeds the output of check.sh into deploy.sh, so deploy.sh runs whatever the check finds.') },
  ],
};

// ---------------------------------------------------------------- scenario 1

const ASSIGN_OK = '"Q3 report.csv"';

// What cp prints for each way of passing $file, given what $file holds.
function copyFailure(get) {
  const assign = get('var.assign');
  const arg = get('script.arg');
  const literal = 'Single quotes pass the text $file itself: cp: cannot stat \'$file\': No such file or directory.';
  if (assign === 'Q3 report.csv') {
    const head = 'file is unset: line 2 set it only for the report.csv command.';
    if (arg === '$file') return `${head} Unquoted, it expands to nothing at all, so cp sees only /srv/backup/ and stops: GNU cp prints missing destination file operand after '/srv/backup/'.`;
    if (arg === '"$file"') return `${head} Quoted, it expands to one empty argument: cp: cannot stat '': No such file or directory.`;
    return `${head} ${literal}`;
  }
  if (arg === "'$file'") return `${literal} And the file is named Q3 report.csv, with a space, not Q3_report.csv.`;
  return 'cp: cannot stat \'Q3_report.csv\': No such file or directory. The file is named Q3 report.csv, with a space, not an underscore.';
}

// ---------------------------------------------------------------- scenario 4

// What an empty inbox does with each glob and shopt option, as run.
function emptyNight(get) {
  const files = get('script.files');
  const opt = get('script.globopt');
  const later = 'On a weekday, $(ls) still splits the names.';
  if (files === '"/srv/inbox/*.csv"') {
    return 'Quotes turn the glob off, so f is the text /srv/inbox/*.csv every night. The redirect fails with No such file or directory, and set -e stops the script with status 1.';
  }
  if (files === '/srv/inbox/*.csv') {
    return opt === 'failglob'
      ? 'failglob makes a glob that matches nothing an error: Bash prints no match: /srv/inbox/*.csv and stops the script with status 1. An empty inbox is normal, not an error.'
      : 'dotglob only lets * match names that start with a dot. With no match, the glob stays as typed: the loop runs once with f set to /srv/inbox/*.csv, the redirect fails with No such file or directory, and set -e stops the script with status 1.';
  }
  if (opt === 'nullglob') {
    return 'nullglob removes the empty glob, so ls runs with no arguments and lists the current directory instead, which under cron is the import user\'s home. The loop reads whatever files are there as invoices.';
  }
  if (opt === 'failglob') {
    return `failglob stops only the command inside $(...): Bash prints no match: /srv/inbox/*.csv, the loop gets no names, and the script exits 0 with that error in the log. ${later}`;
  }
  return `ls gets the glob as typed and fails: GNU ls prints ls: cannot access '/srv/inbox/*.csv': No such file or directory. The loop gets no names, and the script exits 0 with that error in the log. ${later}`;
}

const IMPORT = String.raw`#!/usr/bin/env bash
set -euo pipefail
shopt -s {{globopt}}
rows=0
for f in {{files}}; do
  {{readhdr}}
    printf '%s|%s|%s\n' "$id" "$item" "$price" \
      {{write}}
    rows=$((rows + 1))
  done < "$f"
done
echo "imported $rows rows"`;

// ---------------------------------------------------------------- scenario 5

const CALL_OK = 'install_release "$version"';

const DEPLOY = `#!/usr/bin/env bash
set {{opts}}
version=$1
workdir=$(mktemp -d)
trap 'rm -rf -- "$workdir"' {{sig}}

# install_release is defined here: the Function card.

{{call}}
echo "deployed $version"`;

// The function checks its own input before it deletes anything: set -u stops a
// missing $1 but lets an empty one (./deploy.sh "") through. It downloads and
// unpacks in workdir first, so a failed download never touches /srv/releases.
const INSTALL = String.raw`install_release() {
  local version={{param}}
  [[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || {
    echo "bad version: '$version'" >&2; exit 2; }
  local dir="/srv/releases/$version"
  curl -fsSL -o "$workdir/app.tar.gz" \
    "https://registry.example.com/app/$version.tar.gz"
  mkdir -- "$workdir/new"
  tar -xzf "$workdir/app.tar.gz" -C "$workdir/new"
  rm -rf -- "$dir"
  mv -- "$workdir/new" "$dir"
  ln -sfn -- "$dir" /srv/releases/current
}`;

// What the version check prints when the function gets the wrong value.
const rejected = (v) => `The version check rejects it with bad version: '${v}', and nothing deploys.`;

export const SCENARIOS = [
  {
    key: 'quoting',
    title: 'Keep a File Name in One Piece',
    goal: 'backup.sh prints the name of Q3 report.csv and copies the file to /srv/backup/.',
    story: 'A script keeps a file name in a variable, prints it, and passes it to cp. Bash splits an unquoted value on spaces before the command sees it, so a name with a space reaches cp as two names. Quotes decide what stays in one piece and what expands.',
    facts: ['The report is /srv/reports/Q3 report.csv. Its name has one space in it. The script runs in /srv/reports.',
      'In an assignment, an unquoted space ends the value. Bash reads the next word as a command to run.',
      'Bash splits an unquoted $file on spaces into separate arguments. Double quotes keep it one argument and still expand it. Single quotes keep every character exactly as typed.',
      'Inside double quotes, a backslash before $ stops the expansion.',
      'dash and BusyBox sh quote the same way as Bash. zsh, the macOS login shell, does not split an unquoted $file, so try these in bash, not at a zsh prompt.',
      'The messages here are from GNU cp, as on Debian and Ubuntu. BusyBox cp says can\'t stat and macOS cp prints only the name, but each ends with No such file or directory.',
      'ShellCheck, a linter for shell scripts, warns about an unquoted $file (SC2086) and about $ inside single quotes (SC2016).'],
    success: 'Copying Q3 report.csv. cp copies the file to /srv/backup/, and the script exits 0.',
    learn: [{ label: 'Bash', href: '/docs/bash/' }, { label: 'Shell and Coreutils', href: '/docs/shell_coreutils/' }],
    verb: 'Run Script',
    output: 'Terminal',
    lang: 'Bash',
    zone: 'Server',
    parts: [
      { id: 'var', kind: 'Variable', name: 'file', icon: 'record', lang: 'Bash', x: 1, y: 1,
        yaml: '# Line 2 of backup.sh.\nfile={{assign}}',
        options: { assign: ['Q3 report.csv', ASSIGN_OK, 'Q3_report.csv'] } },
      { id: 'script', kind: 'Script', name: 'backup.sh', icon: 'file', lang: 'Bash', x: 2, y: 1, fixed: true,
        yaml: '#!/usr/bin/env bash\n# Line 2 is file=..., the Variable card.\necho {{msg}}\ncp -- {{arg}} /srv/backup/',
        options: { msg: ["'Copying $file'", '"Copying $file"', '"Copying \\$file"'], arg: ['$file', '"$file"', "'$file'"] } },
      { id: 'file', kind: 'File', name: 'Q3 report.csv', lang: 'ls', x: 3, y: 1, fixed: true,
        yaml: '# ls -1 /srv/reports\nQ3 report.csv', options: {} },
    ],
    links: [
      { id: 'l_set', from: 'var', to: 'script', label: 'expands',
        ok: 'file is set, and inside double quotes echo expands it and prints Copying and the name it holds.',
        rules: [
          { uses: ['var.assign'], test: (get) => get('var.assign') !== 'Q3 report.csv',
            why: 'The space ends the assignment. Bash sets file=Q3 for one command only, runs report.csv as that command, and prints report.csv: command not found. file stays unset, and the script carries on.' },
          { uses: ['script.msg'], test: is('script.msg', '"Copying $file"'),
            why: (get) => (get('script.msg').startsWith("'")
              ? 'Single quotes keep every character as typed, so echo prints Copying $file, not the name. Double quotes expand the variable.'
              : 'The backslash stops the expansion, so echo prints Copying $file, not the name.') },
        ] },
      { id: 'l_copy', from: 'script', to: 'file', label: 'cp reads',
        ok: 'cp gets the name as one argument and copies the file.',
        rules: [
          { uses: ['var.assign', 'script.arg'], test: is('var.assign', ASSIGN_OK), why: copyFailure },
          { uses: ['script.arg'], test: is('script.arg', '"$file"'),
            why: (get) => (get('script.arg') === '$file'
              ? 'Unquoted, $file splits on the space into two arguments, Q3 and report.csv: cp: cannot stat \'Q3\': No such file or directory, and the same for report.csv.'
              : 'Single quotes pass the text $file itself, not its value: cp: cannot stat \'$file\': No such file or directory.') },
        ] },
    ],
    route: ['l_set', 'l_copy'],
    solution: { 'var.assign': ASSIGN_OK, 'script.msg': '"Copying $file"', 'script.arg': '"$file"' },
  },
  {
    key: 'exit_codes',
    title: 'Fail the Build When a Check Fails',
    goal: 'The CI job deploys when app.conf has a listen line, and fails without deploying when it does not.',
    story: 'Every command ends with an exit status: 0 for success, anything else for failure. if, && and || read that status, and so does CI: a step that exits non-zero fails the job. A check script is only as good as the status it exits with.',
    facts: ['In this commit, app.conf has the line listen 8080. Last week a commit deleted that line, and the job deployed the broken config anyway.',
      'grep -q prints nothing. It exits 0 when a line matches, 1 when none does, and 2 when it cannot read the file.',
      'if runs a command and takes the then branch when it exits 0. [ is a command too: it tests strings, numbers and files, and it cannot run another command.',
      '$? holds the exit status of the command that ran last.',
      'a && b runs b only when a exits 0. a || b runs b only when a fails.',
      'The CI job runs the step in Bash and fails when the step exits with any status but 0.'],
    success: 'ok: listen line found, and deploy.sh runs. Without the line, check.sh exits 1, deploy.sh never starts, and the job fails.',
    learn: [{ label: 'Bash', href: '/docs/bash/' }, { label: 'Shell and Coreutils', href: '/docs/shell_coreutils/' }],
    verb: 'Run CI Job',
    output: 'CI Log',
    lang: 'Bash',
    zone: 'CI Runner',
    parts: [
      { id: 'ci', kind: 'CI Job', name: 'deploy', icon: 'pipeline', lang: 'YAML', x: 1, y: 1, fixed: true,
        yaml: '# One step of the deploy job.\nsteps:\n  - run: ./check.sh {{chain}} ./deploy.sh',
        options: { chain: ['&&', '||', '|'] } },
      { id: 'check', kind: 'Script', name: 'check.sh', icon: 'file', lang: 'Bash', x: 2, y: 1,
        yaml: '#!/usr/bin/env bash\n# check.sh: fail when app.conf has no listen line.\nif {{test}}; then\n  echo "ok: listen line found"\nelse\n  echo "missing listen line" >&2\n  exit {{code}}\nfi',
        options: { test: ["grep -q '^listen ' app.conf", "[ grep -q '^listen ' app.conf ]", "$(grep '^listen ' app.conf)"],
          code: ['0', '1', '$?'] } },
      { id: 'conf', kind: 'File', name: 'app.conf', lang: 'Config', x: 3, y: 1, fixed: true,
        yaml: '# app.conf in this commit\nlisten 8080\nworkers 4', options: {} },
      { id: 'bad', kind: 'File', name: 'app.conf, last week', lang: 'Config', x: 3, y: 2, fixed: true,
        yaml: '# app.conf last week: no listen line\nworkers 4', options: {} },
      { id: 'deploy', kind: 'Script', name: 'deploy.sh', icon: 'file', lang: 'Description', x: 4, y: 1, fixed: true,
        yaml: '# deploy.sh ships the app and app.conf\n# to the servers. It must run only\n# after check.sh passes.', options: {} },
    ],
    links: [
      { id: 'l_check', from: 'ci', to: 'check', label: 'runs', ok: 'The step runs check.sh first.', rules: [] },
      { id: 'l_read', from: 'check', to: 'conf', label: 'tests',
        ok: 'if runs grep -q and reads its status: 0, so the line is there.',
        rules: [
          { uses: ['check.test'], test: is('check.test', "grep -q '^listen ' app.conf"),
            why: (get) => (get('check.test').startsWith('[')
              ? '[ is the test command, not a way to run grep. It reads grep -q as a broken test and fails with status 2: Bash 5 prints [: syntax error: `-q\' unexpected, and older Bash prints [: too many arguments. if takes that as false, so check.sh reports a missing line on every run.'
              : '$(...) puts the output of grep in its place, so Bash runs the matching line, listen 8080, as a command: listen: command not found, status 127. if takes that as false, so the check fails even when the line is there.') },
        ] },
      chain,
      { id: 'l_block', from: 'bad', to: 'deploy', label: 'must not ship', kind: 'deny', needs: ['check', 'ci'],
        ok: 'Without the listen line, check.sh exits 1, && skips deploy.sh, and the job fails.',
        rules: [
          { uses: ['check.code'], test: is('check.code', '1'),
            why: (get) => (get('check.code') === '0'
              ? 'exit 0 reports success. With the line missing, check.sh still tells its caller it passed, and nothing after it can tell.'
              : '$? is the status of the command that ran last, the echo, which succeeded. exit $? exits 0, so the caller sees a pass.') },
          { uses: ['ci.chain'], test: is('ci.chain', '&&'),
            why: (get) => (get('ci.chain') === '||'
              ? 'With ||, a failing check.sh is exactly what starts deploy.sh. The broken config ships.'
              : 'The pipe starts deploy.sh whatever check.sh exits with. The broken config ships.') },
        ] },
    ],
    route: ['l_check', 'l_read', 'l_chain'],
    solution: { 'ci.chain': '&&', 'check.test': "grep -q '^listen ' app.conf", 'check.code': '1' },
  },
  {
    key: 'pipes',
    title: 'Catch a Failure Inside a Pipe',
    goal: 'On a night the database is down, backup.sh exits non-zero, and the error from pg_dump lands in backup.log.',
    story: 'A pipe joins the stdout of one command to the stdin of the next, and stderr goes around it. Last night the database was down, yet backup.log says backup done, and shop.sql.gz, the only copy, is now a 20-byte gzip of nothing. A pipeline reports only the status of its last command unless you ask for more, and each redirection decides where a message ends up.',
    facts: ['A program writes data to stdout, descriptor 1, and errors to stderr, descriptor 2. A pipe carries only stdout.',
      'Redirections apply left to right. 2>&1 points stderr at wherever stdout points at that moment.',
      'pg_dump writes the dump to stdout and its errors to stderr. It exits 1 when it cannot connect.',
      'set -e stops the script at the first command that fails. set -u stops it at an unset variable. set -o pipefail makes a pipeline fail when any command in it fails, not only the last.',
      'set -e ignores a failure that if, while, && or || is testing, and without pipefail it sees only the last command of a pipeline.',
      'The script writes the dump to shop.sql.gz.tmp, then renames it over shop.sql.gz with mv. A failed night must stop before mv, or the bad dump replaces the last good one.',
      'cron runs the line with /bin/sh. Output the line does not redirect goes to cron, not to a file: Debian\'s cron mails it to the owner of the crontab, and drops it when the host has no mail program.',
      '|& is shorthand for 2>&1 | in Bash 4 and later. dash and BusyBox sh, the usual /bin/sh, reject it as a syntax error, and so does Bash 3.2 on macOS.'],
    success: 'backup.sh exits 1 before mv and backup done, so shop.sql.gz still holds the last good dump, and backup.log holds the connection error from pg_dump. The failed shop.sql.gz.tmp stays until the next run replaces it.',
    learn: [{ label: 'Shell and Coreutils', href: '/docs/shell_coreutils/' }, { label: 'Bash', href: '/docs/bash/' }],
    verb: 'Run Nightly Backup',
    output: 'backup.log',
    lang: 'Bash',
    zone: 'Server',
    parts: [
      { id: 'cron', kind: 'Cron', name: 'backup', icon: 'clock', lang: 'crontab', x: 1, y: 1, fixed: true,
        yaml: '# The backup user\'s crontab.\n# min hour day month weekday command\n0 2 * * * /opt/backup.sh {{redir}}',
        options: { redir: ['>> /var/log/backup.log 2>&1', '2>&1 >> /var/log/backup.log', '>> /var/log/backup.log'] } },
      { id: 'script', kind: 'Script', name: 'backup.sh', icon: 'file', lang: 'Bash', x: 2, y: 1,
        yaml: '#!/usr/bin/env bash\n# backup.sh: dump the shop database, compressed.\nset {{opts}}\nout=/srv/backup/shop.sql.gz\npg_dump shop {{stream}} gzip > "$out.tmp"\nmv -- "$out.tmp" "$out"\necho "backup done"',
        options: { opts: ['-eu', '-uo pipefail', '-euo pipefail'], stream: ['|', '2>&1 |', '|&'] } },
      { id: 'db', kind: 'Database', name: 'shop', lang: 'Description', x: 3, y: 1, fixed: true,
        yaml: '# PostgreSQL on this server.\n# Down for maintenance last night.', options: {} },
      { id: 'dump', kind: 'File', name: 'shop.sql.gz', lang: 'Description', x: 3, y: 2, fixed: true,
        yaml: '# /srv/backup/shop.sql.gz\n# The last good dump, compressed.\n# mv replaces it only after a dump works.', options: {} },
      { id: 'log', kind: 'File', name: 'backup.log', lang: 'Description', x: 1, y: 2, fixed: true,
        yaml: '# /var/log/backup.log\n# Where every message from the job belongs.', options: {} },
    ],
    links: [
      { id: 'l_run', from: 'cron', to: 'script', label: 'runs at 02:00', ok: 'cron starts backup.sh at 02:00.', rules: [] },
      { id: 'l_dump', from: 'script', to: 'db', label: 'pg_dump',
        ok: 'Only the dump goes down the pipe. The errors from pg_dump go to stderr, around it.',
        rules: [
          { uses: ['script.stream'], test: is('script.stream', '|'),
            why: (get) => (get('script.stream') === '|&'
              ? '|& is Bash shorthand for 2>&1 |. The error messages from pg_dump go down the pipe into the compressed dump with the data, and backup.log never shows why the dump failed.'
              : '2>&1 points the stderr of pg_dump into the pipe, so its error messages go into the compressed dump with the data. backup.log never shows why the dump failed.') },
        ] },
      { id: 'l_save', from: 'script', to: 'dump', label: 'pipeline status',
        ok: 'pipefail makes the pipeline fail with the status of pg_dump, and -e stops the script there: it exits 1 before mv, so shop.sql.gz keeps the last good dump.',
        rules: [
          { uses: ['script.opts', 'script.stream'], test: is('script.opts', '-euo pipefail'),
            why: (get) => (get('script.opts') === '-eu'
              ? `Without pipefail, a pipeline's status is its last command's, and gzip succeeds. The script carries on: mv puts ${get('script.stream') === '|' ? 'a 20-byte gzip of nothing' : 'a gzip of the error message'} over the last good dump, the script prints backup done, and it exits 0.`
              : 'pipefail makes the pipeline fail with the status of pg_dump, 1, but without -e nothing stops the script. mv puts the failed dump over the last good one, the script prints backup done, and it exits 0, the status of echo.') },
        ] },
      { id: 'l_log', from: 'cron', to: 'log', label: 'output',
        ok: 'Both stdout and stderr of backup.sh go to the end of backup.log.',
        rules: [
          { uses: ['cron.redir'], test: is('cron.redir', '>> /var/log/backup.log 2>&1'),
            why: (get) => (get('cron.redir').startsWith('2>&1')
              ? 'Redirections apply left to right. 2>&1 points stderr at what stdout is at that moment, the output cron collects, and only then >> moves stdout to backup.log. Everything the script writes to stderr misses the log and goes to cron instead: a mail to the owner of the crontab, or nothing at all on a host with no mail program.'
              : 'Only stdout goes to backup.log. stderr, where errors go, still goes to cron instead: a mail to the owner of the crontab, or nothing at all on a host with no mail program.') },
        ] },
    ],
    route: ['l_run', 'l_dump', 'l_save', 'l_log'],
    solution: { 'cron.redir': '>> /var/log/backup.log 2>&1', 'script.opts': '-euo pipefail', 'script.stream': '|' },
  },
  {
    key: 'loops',
    title: 'Loop Over Every File and Every Line',
    goal: 'import.sh adds every row of every CSV in the inbox to the ledger, and an empty inbox imports nothing and exits 0.',
    story: 'Each night the shop\'s invoices land in /srv/inbox as CSV files, and import.sh adds their rows to a ledger. A glob lists the files without splitting their names, and while read takes one line at a time. On Sundays the inbox is empty, and a glob that matches nothing must mean zero files, not an error.',
    facts: ['On weekdays /srv/inbox holds invoice 7.csv and invoice 8.csv. On Sundays it is empty, and that is normal. A later job moves each imported file out of the inbox.',
      'Each line is id,item,price, and an item can contain spaces. Each file ends with a newline.',
      'With no shopt option, a glob that matches nothing stays as typed. shopt -s nullglob makes it expand to nothing, failglob makes it an error, and dotglob lets * match names that start with a dot.',
      'IFS=, read -r splits one line on commas into the names that follow. -r keeps backslashes as typed.',
      'for x in $(...) splits the output of a command on spaces, tabs and newlines, not into lines.',
      'rows=$((rows + 1)) is safe under set -e. ((rows++)) is not: it returns status 1 when rows was 0, and set -e stops the script on the first row.',
      'These results are from Bash 5. Bash 3.2, the bash on macOS, does not stop under set -e when the < redirect of a loop fails.',
      'shopt is a Bash builtin. POSIX sh has no nullglob.'],
    success: 'imported 3 rows, and the ledger gains all three, with Blue mug and Tea towel intact. On Sunday the loop runs zero times: imported 0 rows, status 0.',
    learn: [{ label: 'Bash', href: '/docs/bash/' }, { label: 'Shell and Coreutils', href: '/docs/shell_coreutils/' }],
    verb: 'Run Import',
    output: 'import.log',
    lang: 'Bash',
    zone: 'Server',
    parts: [
      { id: 'cron', kind: 'Cron', name: 'import', icon: 'clock', lang: 'crontab', x: 1, y: 1, fixed: true,
        yaml: '# The import user\'s crontab, as in the\n# backup scenario.\n30 2 * * * /opt/import.sh >> /var/log/import.log 2>&1', options: {} },
      { id: 'script', kind: 'Script', name: 'import.sh', icon: 'file', lang: 'Bash', x: 2, y: 1, yaml: IMPORT,
        options: { globopt: ['nullglob', 'failglob', 'dotglob'], files: ['/srv/inbox/*.csv', '"/srv/inbox/*.csv"', '$(ls /srv/inbox/*.csv)'],
          readhdr: ['while IFS=, read -r id item price; do', 'for id in $(cat "$f"); do', 'while read -r id item price; do'],
          write: ['>> /srv/ledger.txt', '> /srv/ledger.txt'] } },
      { id: 'inbox', kind: 'Directory', name: '/srv/inbox', icon: 'namespace', lang: 'ls', x: 3, y: 1, fixed: true,
        yaml: '# Monday night: ls -1 /srv/inbox\ninvoice 7.csv\ninvoice 8.csv', options: {} },
      { id: 'csv', kind: 'File', name: 'invoices', lang: 'CSV', x: 4, y: 1, fixed: true,
        yaml: '# /srv/inbox/invoice 7.csv\n1001,Blue mug,12.50\n1002,Tea towel,4.00\n# /srv/inbox/invoice 8.csv\n1003,Teapot,30.00', options: {} },
      { id: 'sunday', kind: 'Directory', name: '/srv/inbox on Sunday', icon: 'namespace', lang: 'ls', x: 3, y: 2, fixed: true,
        yaml: '# Sunday night: ls -A /srv/inbox\n# No output: the inbox is empty.', options: {} },
      { id: 'ledger', kind: 'File', name: 'ledger.txt', lang: 'Text', x: 2, y: 2, fixed: true,
        yaml: '# /srv/ledger.txt, one row per line:\n# id|item|price\n1000|Gift card|25.00', options: {} },
    ],
    links: [
      { id: 'l_run', from: 'cron', to: 'script', label: 'runs at 02:30', ok: 'cron starts import.sh at 02:30, with its output in import.log.', rules: [] },
      { id: 'l_files', from: 'script', to: 'inbox', label: 'for f in',
        ok: 'The glob expands to the two file names, each one word, spaces and all.',
        rules: [
          { uses: ['script.files'], test: is('script.files', '/srv/inbox/*.csv'),
            why: (get) => (get('script.files').startsWith('"')
              ? 'Quotes turn the glob off. The loop runs once with f set to the text /srv/inbox/*.csv, and the redirect fails: /srv/inbox/*.csv: No such file or directory.'
              : 'ls prints the names, and the unquoted $(...) splits them on spaces: f gets /srv/inbox/invoice first, and the redirect fails: /srv/inbox/invoice: No such file or directory.') },
        ] },
      { id: 'l_read', from: 'script', to: 'csv', label: 'reads lines',
        ok: 'Each pass reads one line and splits it on commas: id=1001, item=Blue mug, price=12.50.',
        rules: [
          { uses: ['script.files'], test: is('script.files', '/srv/inbox/*.csv'),
            why: (get) => `No CSV file reaches the read loop: f holds ${get('script.files').startsWith('"') ? 'the glob itself' : '/srv/inbox/invoice, half of a split name'}, so the redirect < "$f" fails before read runs.` },
          { uses: ['script.readhdr'], test: is('script.readhdr', 'while IFS=, read -r id item price; do'),
            why: (get) => (get('script.readhdr').startsWith('for')
              ? 'for splits the whole file on spaces and newlines, not into lines. The first pass gets id=1001,Blue and no item, so set -u stops the script: item: unbound variable.'
              : 'Without IFS=, read splits on spaces: id gets 1001,Blue, item gets mug,12.50, and price stays empty. Every row it writes to the ledger is broken.') },
        ] },
      { id: 'l_write', from: 'script', to: 'ledger', label: 'appends',
        ok: '>> adds each row to the end of ledger.txt.',
        rules: [
          { uses: ['script.write'], test: is('script.write', '>> /srv/ledger.txt'),
            why: '> empties ledger.txt every time printf opens it, so each row replaces everything before it, the old rows included. Only the last row written survives.' },
        ] },
      { id: 'l_empty', from: 'script', to: 'sunday', label: 'empty night',
        ok: 'nullglob turns the empty glob into no words at all. The loop runs zero times, and the script prints imported 0 rows and exits 0.',
        rules: [
          { uses: ['script.files', 'script.globopt'], test: (get) => get('script.files') === '/srv/inbox/*.csv' && get('script.globopt') === 'nullglob',
            why: emptyNight },
        ] },
    ],
    route: ['l_run', 'l_files', 'l_read', 'l_write', 'l_empty'],
    solution: { 'script.globopt': 'nullglob', 'script.files': '/srv/inbox/*.csv', 'script.readhdr': 'while IFS=, read -r id item price; do',
      'script.write': '>> /srv/ledger.txt' },
  },
  {
    key: 'deploy',
    title: 'Write a Deploy Script That Fails Safely',
    goal: 'CI deploys release 1.4.2, the temporary directory is gone after every run, and a run with a missing or mistyped version leaves /srv/releases as it was.',
    story: 'deploy.sh downloads a release into a private temporary directory, unpacks it there, moves it under /srv/releases and points the current link at it. A function does the install, so it needs the version as its own argument. The script must remove its temporary directory however it ends, and a bad run must stop before it touches /srv/releases.',
    facts: ['CI runs ./deploy.sh 1.4.2 after check.sh passes. People also run deploy.sh by hand on the server, and sometimes forget or mistype the version.',
      'A function gets its own $1, $2 and $#, set by the line that calls it. $0 stays the name the script was started with, here ./deploy.sh.',
      'set -e stops the script when a command fails. set -u stops it at an unset variable or a missing $1, but not at an empty one, so install_release checks the version itself before it deletes anything. set -o pipefail fails a pipeline when any command in it fails.',
      'set -e does not act inside a function called from if, && or ||: install_release "$version" || echo failed would run on past a failed download.',
      'trap CMD EXIT runs CMD however the script ends, Ctrl-C included, but not after kill -9. trap CMD ERR runs it when a command fails, and inside a function only with set -E. trap CMD INT runs it on Ctrl-C.',
      'The registry serves https://registry.example.com/app/1.4.2.tar.gz and no file for any other name. On a missing file, curl -f saves nothing and exits 22.',
      '/srv/releases holds 1.4.1 and the link current, which points at the live release.'],
    success: 'deployed 1.4.2. current points at /srv/releases/1.4.2, 1.4.1 is still there, and the EXIT trap removed workdir. By hand, ./deploy.sh stops at once with $1: unbound variable, and ./deploy.sh 1.4.3 stops at curl with status 22. Neither touches /srv/releases.',
    learn: [{ label: 'Bash', href: '/docs/bash/' }, { label: 'Shell and Coreutils', href: '/docs/shell_coreutils/' }],
    verb: 'Run Deploy',
    output: 'CI Log',
    lang: 'Bash',
    zone: 'Server',
    parts: [
      { id: 'ci', kind: 'CI Job', name: 'deploy', icon: 'pipeline', lang: 'YAML', x: 1, y: 1, fixed: true, outside: true,
        yaml: '# The step from the exit codes scenario.\nsteps:\n  - run: ./check.sh {{chain}} ./deploy.sh 1.4.2',
        given: { chain: '&&' }, options: {} },
      { id: 'deploy', kind: 'Script', name: 'deploy.sh', icon: 'file', lang: 'Bash', x: 2, y: 1, yaml: DEPLOY,
        options: { opts: ['-u', '-uo pipefail', '-euo pipefail'], sig: ['EXIT', 'ERR', 'INT'],
          call: ['install_release', 'install_release version', CALL_OK] } },
      { id: 'fn', kind: 'Function', name: 'install_release', icon: 'job', lang: 'Bash', x: 3, y: 1, yaml: INSTALL,
        options: { param: ['$1', '$0', '$#'] } },
      { id: 'tmp', kind: 'Directory', name: 'workdir', icon: 'namespace', lang: 'Description', x: 2, y: 2, fixed: true,
        yaml: '# mktemp -d makes a private directory.\n# GNU mktemp names it /tmp/tmp. and ten\n# random characters. It must be gone\n# after every run.', options: {} },
      { id: 'registry', kind: 'Registry', name: 'registry.example.com', lang: 'Description', x: 4, y: 1, fixed: true, outside: true,
        yaml: '# Serves one file per release:\n# /app/1.4.2.tar.gz', options: {} },
      { id: 'releases', kind: 'Directory', name: '/srv/releases', icon: 'namespace', lang: 'ls', x: 4, y: 2, fixed: true,
        yaml: '# ls -l /srv/releases\n1.4.1/\ncurrent -> /srv/releases/1.4.1', options: {} },
      { id: 'term', kind: 'Terminal', name: 'by hand', lang: 'Shell', x: 1, y: 2, fixed: true,
        yaml: '# Two mistakes people make by hand:\n$ ./deploy.sh\n$ ./deploy.sh 1.4.3   # no such release', options: {} },
    ],
    links: [
      { ...chain, ok: 'check.sh exits 0, so && runs deploy.sh 1.4.2.' },
      { id: 'l_call', from: 'deploy', to: 'fn', label: 'calls',
        ok: 'install_release "$version" passes 1.4.2, and the function reads it as its own $1.',
        rules: [
          { uses: ['fn.param', 'deploy.call'], test: is('fn.param', '$1'),
            why: (get) => {
              if (get('fn.param') === '$0') return `$0 is the name the script was started with, ./deploy.sh, even inside a function. ${rejected('./deploy.sh')}`;
              const n = get('deploy.call') === 'install_release' ? '0' : '1';
              return `$# is how many arguments the function got, ${n}, not the first of them. ${rejected(n)}`;
            } },
          { uses: ['deploy.call'], test: is('deploy.call', CALL_OK),
            why: (get) => (get('deploy.call') === 'install_release version'
              ? `This passes the word version, not its value. ${rejected('version')}`
              : 'The function gets its own arguments, not the script\'s, and this call passes none. Its $1 is unset, so set -u stops the script: $1: unbound variable. Nothing deploys.') },
        ] },
      { id: 'l_fetch', from: 'fn', to: 'registry', label: 'downloads', ok: 'curl -f fetches 1.4.2.tar.gz into workdir, and tar unpacks it there.', rules: [] },
      { id: 'l_install', from: 'fn', to: 'releases', label: 'installs', ok: 'mv puts the unpacked release at /srv/releases/1.4.2, and current points at it.', rules: [] },
      { id: 'l_clean', from: 'deploy', to: 'tmp', label: 'trap',
        ok: 'The EXIT trap removes workdir however the script ends: success, a failure under set -e, the version check, or Ctrl-C.',
        rules: [
          { uses: ['deploy.sig'], test: is('deploy.sig', 'EXIT'),
            why: (get) => (get('deploy.sig') === 'ERR'
              ? 'An ERR trap runs only when a command fails, and inside a function only with set -E. A deploy that succeeds leaves its temporary directory in /tmp, and so does a download that fails inside install_release.'
              : 'An INT trap runs only when the script gets SIGINT, from Ctrl-C. A run that ends any other way, failed or successful, leaves its temporary directory in /tmp.') },
        ] },
      { id: 'l_typo', from: 'term', to: 'releases', label: 'must not break', kind: 'deny', needs: ['deploy', 'fn'],
        ok: 'Run with 1.4.3, curl -f exits 22 and set -e stops deploy.sh before it touches /srv/releases. Run with no version, set -u stops it at version=$1. current still points at 1.4.1.',
        rules: [
          { uses: ['deploy.opts', 'fn.param', 'deploy.call'], test: is('deploy.opts', '-euo pipefail'),
            why: (get) => {
              const head = get('deploy.opts') === '-uo pipefail'
                ? 'pipefail changes only what a pipeline reports, and this script has no pipeline. Without -e, nothing stops the script when a command fails.'
                : 'Without -e, nothing stops the script when a command fails.';
              const reaches = get('fn.param') === '$1' && get('deploy.call') === CALL_OK;
              return reaches
                ? `${head} Run with 1.4.3, curl fails, tar fails, mv moves the still empty unpack directory to /srv/releases/1.4.3, and current points at it. deploy.sh prints deployed 1.4.3 and exits 0 while the live site serves an empty release.`
                : `${head} Once install_release gets its version right, a run with 1.4.3 points current at an empty directory and still prints deployed.`;
            } },
        ] },
    ],
    route: ['l_chain', 'l_call', 'l_fetch', 'l_install', 'l_clean'],
    solution: { 'deploy.opts': '-euo pipefail', 'deploy.sig': 'EXIT', 'deploy.call': CALL_OK, 'fn.param': '$1' },
  },
];

// The pack the Builder pages read. Every file in this folder exports one.
export const PACK = {
  key: 'bash',
  order: 14,
  title: 'Bash Builder',
  blurb: 'Wire quotes, exit codes, pipes, loops and traps into shell scripts that fail loudly and safely.',
  topics: ['bash', 'shell_coreutils'],
  scenarios: SCENARIOS,
};
