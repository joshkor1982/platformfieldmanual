// The nine Review Builder stages, easy to hard. Each stage is one technical
// check a reviewer runs against a branch before it merges: read only what the
// branch changes, test the tree the merge would make, find a conflict without
// merging, lint a shell script, lint a GitHub Actions workflow, diff a Helm
// chart's rendered output, diff a manifest against the live cluster, scan
// every commit for a secret, and prove a migration keeps the running release
// working. The blanks are the commands and flags you pick and the defect the
// output shows. Each stage reviews a different branch of the same repository,
// so the stages do not share one board: the pack does not set `grows`.
//
// Every `command`, `stdout` and `err` line was captured in a lab. Each stage had
// its own throwaway bare repository, served over HTTPS as
// https://git.example.com/shop.git by nginx and git-http-backend in a
// container, with a certificate from a throwaway lab CA, standing in for a
// hosted Git service. The reviewer's clone ran in a container with git 2.56.1,
// Python 3.14.11, pytest 9.2.0, ShellCheck 0.12.0, actionlint 1.7.12,
// gitleaks 8.30.1, Helm 4.3.3 and kubectl v1.38.0, each binary taken from its
// project's official image or release. The cluster was kind v0.33.0 running
// Kubernetes v1.37.0, and the database PostgreSQL 18.7. Commits carry fixed
// dates, so their ids repeat on every run; timings, temporary file names and
// clock times in the output are from one run. An `err` holds the lines that
// show the mistake, not every line the commands print.

const is = (ref, want) => (get) => get(ref) === want;
const not = (ref, bad) => (get) => get(ref) !== bad;

const DOCS = {
  review: { label: 'PR Review', href: '/docs/pr_review/' },
  git: { label: 'Git', href: '/docs/git/' },
  testing: { label: 'Testing', href: '/docs/testing/' },
  bash: { label: 'Bash', href: '/docs/bash/' },
  pipelines: { label: 'Pipelines', href: '/docs/pipelines/' },
  helm: { label: 'Helm', href: '/docs/helm/' },
  k8s: { label: 'Kubernetes Resources', href: '/docs/kubernetes_resources/' },
  secrets: { label: 'Secrets', href: '/docs/secrets/' },
  db: { label: 'Databases', href: '/docs/databases/' },
};
const ZONE = 'Your Clone';
const FROM = 'From https://git.example.com/shop';
const newBranch = (name) => ` * [new branch]      ${name} -> origin/${name}`;
const laptop = (yaml, options = {}) => ({ id: 'term', kind: 'Terminal', name: 'your laptop', lang: 'Shell', x: 1, y: 1, fixed: true, outside: true, yaml, options });

// ---------- Stage 1: the range ----------

const S1_FETCH_ALL = [FROM, '   48ea656..2492eb8  main        -> origin/main', '   ffda946..ec76346  fix-retries -> origin/fix-retries'];
const S1_STAT = [' settings.py            | 4 ++--', ' tests/test_settings.py | 5 +++++', ' 2 files changed, 7 insertions(+), 2 deletions(-)'];
const S1_LOG = ['ec76346 Test that retries: 0 is kept', 'ffda946 Keep an explicit retries: 0'];

const SYNC = { uses: ['term.sync'], test: is('term.sync', 'git fetch origin'),
  why: 'git fetch origin main updates only origin/main. origin/fix-retries still points at ffda946, where it stood at your last fetch, so the diff and the log miss ec76346, the commit pushed this morning, and its test file.',
  err: [FROM, ' * branch            main       -> FETCH_HEAD', '   48ea656..2492eb8  main       -> origin/main'] };
const DIFF = { uses: ['term.drange'], test: is('term.drange', '...'),
  why: 'Two dots compare the two tips. main\'s newest commit, 2492eb8, is not on the branch, so its README.md and docs/settings.md changes show up as deletions the branch never made. Three dots start from the merge base and show only what the branch changed.',
  err: [' README.md              | 2 --', ' docs/settings.md       | 3 ---', ' settings.py            | 4 ++--', ' tests/test_settings.py | 5 +++++',
    ' 4 files changed, 7 insertions(+), 7 deletions(-)'] };
const LOG = { uses: ['term.lrange'], test: is('term.lrange', '..'),
  why: 'With three dots, git log lists the commits on either side but not on both, so 2492eb8 Document the settings, a commit on main, shows up as if the branch made it. Two dots list only the commits on fix-retries that main lacks.',
  err: ['2492eb8 Document the settings', ...S1_LOG] };

// ---------- Stage 2: the merge result ----------

const S2_FETCH = [FROM, '   e2b0fb7..39e14cb  main         -> origin/main', ' * [new branch]      add-currency -> origin/add-currency'];
const CALL_RIGHT = 'renew.py:5 charge(plan.price_cents)';

const REF = { uses: ['term.ref'], test: is('term.ref', 'origin/add-currency'),
  why: 'You have no local branch named add-currency, so git merge stops and merges nothing. pytest then runs on the base commit alone and passes without testing the branch at all. The branch exists in your clone as origin/add-currency.',
  err: ['merge: add-currency - not something we can merge', 'Did you mean this?', '\torigin/add-currency'] };
const BASE = { uses: ['term.base', 'term.ref'], test: is('term.base', 'origin/main'),
  why: (get) => `Your local main is still e2b0fb7 Add checkout: git fetch moves origin/main and never your own branches. The worktree starts without renew.py${get('term.ref') === 'origin/add-currency'
    ? ', so the merge result holds no call on the old signature, and pytest prints 2 passed. The real main, origin/main, has the call the branch breaks.'
    : ', the file the branch breaks.'}`,
  err: ['Preparing worktree (detached HEAD e2b0fb7)', 'HEAD is now at e2b0fb7 Add checkout', 'Automatic merge went well; stopped before committing as requested',
    '..                                                                       [100%]', '2 passed in 0.01s'] };
const CALL = { uses: ['finding.call'], test: is('finding.call', CALL_RIGHT),
  why: (get) => (get('finding.call').startsWith('checkout')
    ? 'checkout.py is the caller the branch updated: it passes cart.currency. renew.py reached main after the branch started, and its line 5 still calls charge() with one argument.'
    : 'billing.py:4 is the new signature itself, and the branch\'s own test calls it with two arguments. The call left behind is renew.py line 5, which passes one.') };

// ---------- Stage 3: the trial merge ----------

const MERGE_TREE = 'git merge-tree --write-tree --name-only origin/main origin/bump-flask';
const CHECK_CONFLICT = { uses: ['term.check'], test: is('term.check', MERGE_TREE),
  why: (get) => (get('term.check').startsWith('git diff')
    ? 'git diff --stat with three dots lists what the branch changed since the merge base: app.py and requirements.txt. It never looks at main\'s side, so it cannot tell you whether the two sides clash, and it exits 0.'
    : 'git merge-base prints the newest commit both sides share, 237351d. It merges nothing, so it says nothing about a conflict, and it exits 0.') };
const CONFLICT_ERR = {
  diff: [' app.py           | 5 +++++', ' requirements.txt | 2 +-', ' 2 files changed, 6 insertions(+), 1 deletion(-)', 'exit 0'],
  base: ['237351dc9dde84e4fceabcc8b91829bdc4cf8de0', 'exit 0'],
};
const FILE = { uses: ['finding.file'], test: is('finding.file', 'requirements.txt'),
  why: (get) => (get('finding.file') === 'app.py'
    ? 'Both sides edit app.py, but in different places: main changes line 3 and the branch adds lines after line 8. git merges that on its own, which is why merge-tree prints Auto-merging app.py with no CONFLICT line after it.'
    : 'Only one of the two files conflicts. Both sides change app.py in different places, so git merges it; both change line 1 of requirements.txt, so that file is the one merge-tree names.') };

// ---------- Stage 4: shellcheck ----------

const SPEC_RIGHT = 'origin/clean-cache:scripts/clean_cache.sh';
const SC2115 = 'suggested.sh:4:8: warning: Use "${var:?}" to ensure this never expands to /* . [SC2115]';
const LINT_SH = { uses: ['term.lint', 'term.spec'], test: is('term.lint', 'shellcheck -f gcc -'),
  why: (get) => (get('term.spec') === SPEC_RIGHT
    ? 'sh -n checks only syntax, and the script\'s syntax is fine, so it prints nothing. The line that can empty the wrong folder, rm -rf $cache_dir/*, passes unread.'
    : 'sh -n checks only syntax. It stops at the patch text, which is not a script, and never looks at rm -rf $cache_dir/*.') };
const SPEC = { uses: ['term.spec'], test: is('term.spec', SPEC_RIGHT),
  why: 'git show origin/clean-cache -- scripts/clean_cache.sh prints the commit\'s log message and patch, not the file. Line 2, Author: dev <dev@example.com>, is not shell, so shellcheck stops at the < and checks nothing else. A colon between the ref and the path prints the file itself.',
  err: ['-:2:1: note: The mentioned syntax error was in this simple command. [SC1009]', '-:2:29: error: Couldn\'t parse this redirection. Fix to allow more checks. [SC1073]',
    '-:2:30: error:  Fix any mentioned problems and try again. [SC1072]'] };
const ARG = { uses: ['suggested.arg'], test: is('suggested.arg', '"${cache_dir:?}"/*'),
  why: (get) => (get('suggested.arg') === '"$cache_dir"/*'
    ? 'The quotes keep a path with spaces in one piece, but a run with no argument still leaves cache_dir empty and turns the line into rm -rf /*. shellcheck still reports SC2115. ${cache_dir:?} stops the script before rm runs.'
    : 'Inside the quotes the * is a literal character, so rm looks for a file named * and the cache is never emptied, with no error. shellcheck still reports SC2115 on the line.'),
  err: SC2115 };

// ---------- Stage 5: actionlint ----------

const YAML_CHECK = "python3 -c 'import sys, yaml; yaml.safe_load(sys.stdin)'";
const INJECTION = (file, line, col, run, pad) => [
  `${file}:${line}:${col}: "github.event.pull_request.title" is potentially untrusted. avoid using it directly in inline scripts. instead, pass it through an environment variable. see https://docs.github.com/en/actions/reference/security/secure-use#good-practices-for-mitigating-script-injection-attacks for more details [expression]`,
  '   |', `${line} |         run: ${run}`, `   |${' '.repeat(pad)}^~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~`];
const LINT_WF = { uses: ['term.lint'], test: is('term.lint', 'actionlint -'),
  why: 'The one-liner proves only that the file is valid YAML, and it is, so it prints nothing. YAML says nothing about what the run: line does with the title.' };
// The two wrong run: lines fail differently: actionlint misses ${{ env.TITLE }}
// and prints nothing, but it reports the quoted title.
const ENV_EXPR = { uses: ['suggested.run'], test: not('suggested.run', '${{ env.TITLE }}'),
  why: '${{ env.TITLE }} is still an expression. GitHub pastes its value, the title, into the script text before bash starts, so a title that holds a quote and a command still runs as code. actionlint does not flag env values, so it prints nothing here. The shell variable $TITLE is expanded by bash as data.' };
const QUOTED = { uses: ['suggested.run'], test: is('suggested.run', '$TITLE'),
  why: 'Single quotes do not help. GitHub pastes the title into the script text before bash starts, so a title that holds a \' closes the quotes and the rest runs as code. actionlint reports the line.' };
const RUN = [ENV_EXPR, { ...QUOTED, err: INJECTION('suggested.yml', 12, 34, 'echo "Checking \'${{ github.event.pull_request.title }}\'"', 34) }];

// ---------- Stage 6: the rendered chart ----------

const RENDER_DIFF = 'git diff --no-index main.yaml pr.yaml';
const CHECK_RENDER = { uses: ['term.check'], test: is('term.check', RENDER_DIFF),
  why: (get) => (get('term.check').startsWith('helm lint')
    ? 'helm lint checks that the branch\'s chart is well formed and renders, and it does. An empty replicas field is valid YAML, and lint never compares the branch with main.'
    : 'This diff shows only the file the branch changed, values.yaml, where the rename looks harmless. The template that still reads the old key is not in it, so the effect never shows.') };
const RENDER_ERR = {
  lint: ['==> Linting ../pr/chart', '[INFO] Chart.yaml: icon is recommended', '1 chart(s) linted, 0 chart(s) failed'],
  values: ['diff --git a/chart/values.yaml b/chart/values.yaml', 'index 906627a..f8c8e71 100644', '--- a/chart/values.yaml', '+++ b/chart/values.yaml', '@@ -1,2 +1,2 @@',
    '-replicaCount: 2', '+replicas: 2', ' image: registry.example.com/web:1.6'],
};
const CHANGE_RIGHT = 'replicas: 2 becomes an empty replicas:, so web runs 1 pod';
const CHANGE = { uses: ['finding.change'], test: is('finding.change', CHANGE_RIGHT),
  why: (get) => (get('finding.change').startsWith('nothing')
    ? 'The template still reads .Values.replicaCount, which the branch removed, so the rendered replicas line is empty. Kubernetes gives a Deployment with no replicas value the default, 1, so web drops from 2 pods to 1.'
    : 'Both renders take the name from the release name, web, so the name stays. The one line that changes is replicas, which renders empty on the branch.') };

// ---------- Stage 7: the live cluster ----------

const IMMUTABLE = 'The Deployment "web" is invalid: spec.selector: Invalid value: {"matchLabels":{"app.kubernetes.io/name":"web"}}: field is immutable';
const CHECK_LIVE = { uses: ['term.check'], test: is('term.check', 'kubectl diff'),
  why: 'kubectl apply --dry-run=client builds the change on your laptop and never asks the API server, so it prints configured (dry run) and exits 0. The API server is what refuses a changed selector, so only a check that reaches it shows the refusal.',
  err: 'deployment.apps/web configured (dry run)' };
const MATCH = { uses: ['suggested.match'], test: is('suggested.match', 'app: web'),
  why: 'The suggestion still changes spec.selector, so the API server refuses it as it refused the branch. Keep the selector app: web and add the new label to the pod template only: the selector then still matches the pods.',
  err: IMMUTABLE };

// ---------- Stage 8: the secret scan ----------

const SCAN_RIGHT = 'git --log-opts="origin/main..origin/payments-client"';
const SCAN = { uses: ['term.scan'], test: is('term.scan', SCAN_RIGHT),
  why: (get) => (get('term.scan').startsWith('dir')
    ? 'gitleaks dir reads the files as they are at the tip, where client.py reads the key from the environment, so it finds nothing. The key is still in commit 018cb1a, and a merge carries that commit into main, where anyone who can read the repository can read it.'
    : '-1 scans only the newest commit, e78202c, which removes the key, so it finds nothing. The commit that added the key, 018cb1a, is one step back, and a merge carries it into main.') };
const SCAN_ERR = {
  dir: ['10:11AM INF scanned ~286 bytes (286 bytes) in 4.95ms', '10:11AM INF no leaks found'],
  one: ['10:11AM INF 1 commits scanned.', '10:11AM INF scanned ~52 bytes (52 bytes) in 27.4ms', '10:11AM INF no leaks found'],
};
const COMMIT_RIGHT = '018cb1a Add the payments client';
const COMMIT = { uses: ['finding.commit'], test: is('finding.commit', COMMIT_RIGHT),
  why: 'e78202c is the commit that takes the key out. The finding\'s Commit line names 018cb1a, the commit that put it in, and that commit stays in the branch\'s history after the key is gone from the tip.' };

// ---------- Stage 9: the migration ----------

const ADD = 'ADD COLUMN display_name text';
const ADD_NOT_NULL = 'ADD COLUMN display_name text NOT NULL';
const RENAME = 'RENAME COLUMN name TO display_name';
const OLD_QUERY = 'SELECT name FROM users WHERE id = 1';
const NEW_QUERY = 'SELECT display_name FROM users WHERE id = 1';
const NOT_NULL = { uses: ['mig.change'], test: not('mig.change', ADD_NOT_NULL),
  why: 'The new column has no value in the rows that already exist, and NOT NULL forbids that, so PostgreSQL refuses the ALTER and psql stops with exit 3. In a release that stops the rollout before any 3.2 pod starts. Add the column without NOT NULL and set it once a backfill has filled every row.',
  err: 'psql:0042_display_name.sql:2: ERROR:  column "display_name" of relation "users" contains null values' };
const QUERY = { uses: ['term.query', 'mig.change'], test: is('term.query', OLD_QUERY),
  why: (get) => `That is the 3.2 query, the one the branch was written for. The release that can break is 3.1, whose pods keep serving while the rollout runs, so run its query.${
    get('mig.change') === RENAME ? ' Here the 3.2 query even returns sam, which hides that the 3.1 query now fails.' : ''}` };
const KEEP_OLD = { uses: ['mig.change', 'term.query'], test: not('mig.change', RENAME),
  why: 'RENAME takes the column away from 3.1: every 3.1 pod still serving fails its SELECT name, and so would a rollback to 3.1. Add display_name beside name now, and drop name in a later release once nothing reads it.',
  err: ['ERROR:  column "name" does not exist', 'LINE 1: SELECT name FROM users WHERE id = 1', '               ^'] };

export const SCENARIOS = [
  {
    key: 'range',
    title: 'Read Only What the Branch Changes',
    goal: 'Your diff and log show exactly the two commits and two files that fix-retries adds, and nothing from main.',
    story: 'A teammate asks you to review the branch fix-retries. You last fetched yesterday; since then they pushed a second commit with a test, and main gained a docs commit. A branch changes only what it adds since its merge base, the newest commit it shares with main, so that is the range you read.',
    facts: ['origin/main and origin/fix-retries are remote-tracking refs: your clone\'s copy of where those branches stood on git.example.com at your last fetch. git fetch origin updates all of them; git fetch origin main updates only origin/main.',
      'The merge base of fix-retries and main is 48ea656 Add the settings loader.',
      'git diff A...B compares the merge base of A and B with B. git diff A..B is the same as git diff A B: one tip against the other.',
      'git log A..B lists the commits reachable from B and not from A. git log A...B lists the commits on either side but not on both.',
      'The lab ran git 2.56.1.'],
    success: 'The stat lists settings.py and tests/test_settings.py, and the log lists the two commits on fix-retries. That is the whole change to review.',
    learn: [DOCS.git, DOCS.review],
    verb: 'Run git', output: 'Laptop Terminal', zone: ZONE,
    parts: [
      laptop('{{sync}}\ngit diff --stat origin/main{{drange}}origin/fix-retries\ngit log --oneline origin/main{{lrange}}origin/fix-retries',
        { sync: ['git fetch origin', 'git fetch origin main'], drange: ['...', '..'], lrange: ['..', '...'] }),
      { id: 'origin', kind: 'Remote', icon: 'repo', name: 'git.example.com/shop', lang: 'Text', x: 2, y: 1, fixed: true, outside: true,
        yaml: '# The team\'s shared repository, now.\nmain         2492eb8 Document the settings\nfix-retries  ec76346 Test that retries: 0 is kept', options: {} },
      { id: 'branch', kind: 'Branch', icon: 'repo', name: 'fix-retries', lang: 'Text', x: 3, y: 1,
        yaml: '# The branch, newest first.\nec76346 Test that retries: 0 is kept\n        adds tests/test_settings.py\nffda946 Keep an explicit retries: 0\n        changes settings.py\n48ea656 Add the settings loader', options: {} },
      { id: 'main', kind: 'Branch', icon: 'repo', name: 'main', lang: 'Text', x: 3, y: 2, fixed: true,
        yaml: '# main, newest first.\n2492eb8 Document the settings\n        changes README.md,\n        adds docs/settings.md\n48ea656 Add the settings loader', options: {} },
    ],
    links: [
      { id: 'l_fetch', from: 'term', to: 'origin', label: 'git fetch',
        ok: 'git fetch origin moves origin/main to 2492eb8 and origin/fix-retries to ec76346.', rules: [SYNC] },
      { id: 'l_diff', from: 'term', to: 'branch', label: 'diff from the merge base', needs: ['main'],
        ok: 'Three dots diff the branch tip against 48ea656, so only the branch\'s own two files show.', rules: [DIFF] },
      { id: 'l_log', from: 'main', to: 'branch', label: 'commits main lacks', needs: ['term'],
        ok: 'Two dots list the two commits on fix-retries that main does not have.', rules: [LOG] },
    ],
    route: ['l_fetch', 'l_diff', 'l_log'],
    solution: { 'term.sync': 'git fetch origin', 'term.drange': '...', 'term.lrange': '..' },
    command: '{{term.sync}}\ngit diff --stat origin/main{{term.drange}}origin/fix-retries\ngit log --oneline origin/main{{term.lrange}}origin/fix-retries',
    stdout: [...S1_FETCH_ALL, ...S1_STAT, ...S1_LOG],
  },
  {
    key: 'merged_tests',
    title: 'Run the Tests on the Merge Result',
    goal: 'pytest runs on the tree the merge would make and shows which call the branch leaves broken.',
    story: 'The branch add-currency adds a required currency parameter to charge() and updates checkout.py to pass one. Its CI ran on the branch and passed. Since the branch started, main gained renew.py, which also calls charge(). Each side passes alone, so you test the tree the merge would make, in a worktree: a second working folder of the same clone that leaves your own checkout alone.',
    facts: ['git fetch moves the origin/* refs and never your own branches. Your local main still points at e2b0fb7 Add checkout, where it was when you cloned.',
      'After the fetch, origin/main is 39e14cb Add plan renewals, the commit that added renew.py and tests/test_renew.py.',
      'Your clone has no local branch named add-currency. The branch exists there only as origin/add-currency.',
      'git merge --no-commit --no-ff builds the merge in the worktree and stops before it records a commit.',
      'pytest -q --tb=short prints a dot per passing test, an F per failure, and a short traceback that ends at the failing line.',
      'The lab ran git 2.56.1, Python 3.14.11 and pytest 9.2.0.'],
    success: 'pytest fails one test on the merge result: renew.py line 5 calls charge() with one argument. The branch must update that caller before it merges.',
    learn: [DOCS.testing, DOCS.git, DOCS.review],
    verb: 'Run pytest', output: 'Laptop Terminal', zone: ZONE,
    parts: [
      laptop('git fetch origin\ngit worktree add --detach ../review {{base}}\ncd ../review\ngit merge --no-commit --no-ff {{ref}}\npython3 -m pytest -q --tb=short',
        { base: ['origin/main', 'main'], ref: ['origin/add-currency', 'add-currency'] }),
      { id: 'branch', kind: 'Branch', icon: 'repo', name: 'origin/add-currency', lang: 'Diff', x: 2, y: 1, fixed: true,
        yaml: '--- a/billing.py\n+++ b/billing.py\n-def charge(amount_cents):\n-    return gateway.pay(amount_cents, "USD")\n+def charge(amount_cents, currency):\n+    return gateway.pay(amount_cents, currency)\n--- a/checkout.py\n+++ b/checkout.py\n-    return charge(cart.total_cents)\n+    return charge(cart.total_cents, cart.currency)', options: {} },
      { id: 'main', kind: 'Branch', icon: 'repo', name: 'origin/main', lang: 'Python', x: 2, y: 2, fixed: true,
        yaml: '# 39e14cb Add plan renewals, newer than\n# the branch. renew.py, lines 1 to 5:\nfrom billing import charge\n\n\ndef renew(plan):\n    return charge(plan.price_cents)', options: {} },
      { id: 'review', kind: 'Worktree', icon: 'disk', name: '../review', lang: 'Text', x: 3, y: 1,
        yaml: '# The merge result, not committed.\n# pytest runs here.', options: {} },
      { id: 'finding', kind: 'Finding', icon: 'file', name: 'what pytest shows', lang: 'Text', x: 4, y: 1, fixed: true,
        yaml: '# The call that breaks in the merge result:\n{{call}}',
        options: { call: [CALL_RIGHT, 'checkout.py:5 charge(cart.total_cents, cart.currency)', 'billing.py:4 def charge(amount_cents, currency)'] } },
    ],
    links: [
      { id: 'l_in', from: 'branch', to: 'review', label: 'merged in',
        ok: 'git merge finds origin/add-currency and merges it with no conflict.', rules: [REF] },
      { id: 'l_base', from: 'main', to: 'review', label: 'worktree base',
        ok: 'The worktree starts from origin/main, so the merge result holds renew.py.', rules: [BASE] },
      { id: 'l_test', from: 'review', to: 'finding', label: 'pytest', needs: ['term'],
        ok: 'The traceback ends at renew.py line 5, the call main added after the branch started.', rules: [CALL] },
    ],
    route: ['l_in', 'l_base', 'l_test'],
    solution: { 'term.base': 'origin/main', 'term.ref': 'origin/add-currency', 'finding.call': CALL_RIGHT },
    command: 'git fetch origin\ngit worktree add --detach ../review {{term.base}}\ncd ../review\ngit merge --no-commit --no-ff {{term.ref}}\npython3 -m pytest -q --tb=short',
    stdout: [...S2_FETCH, 'Preparing worktree (detached HEAD 39e14cb)', 'HEAD is now at 39e14cb Add plan renewals',
      'Automatic merge went well; stopped before committing as requested',
      '..F                                                                      [100%]',
      '=================================== FAILURES ===================================',
      '_________________________ test_renew_charges_the_plan __________________________',
      'tests/test_renew.py:8: in test_renew_charges_the_plan', '    assert renew(plan) == "paid 900 USD"', '           ^^^^^^^^^^^',
      'renew.py:5: in renew', '    return charge(plan.price_cents)', '           ^^^^^^^^^^^^^^^^^^^^^^^^',
      'E   TypeError: charge() missing 1 required positional argument: \'currency\'',
      '=========================== short test summary info ============================',
      'FAILED tests/test_renew.py::test_renew_charges_the_plan - TypeError: charge()...',
      '1 failed, 2 passed in 0.02s'],
  },
  {
    key: 'conflict',
    title: 'Find the Conflict Before Anyone Merges',
    goal: 'You learn whether bump-flask still merges into main, and which file stops it, without touching any branch.',
    story: 'The branch bump-flask raises Flask to 3.1.3 and adds a /version route to app.py. Since it started, main bumped Flask to 3.1.2 for a security fix and renamed the app. A conflict means both sides changed the same lines and git cannot choose. You want to know before anyone presses merge, without changing your checkout.',
    facts: ['git merge-tree --write-tree A B merges two commits in memory: it writes no file to your worktree and moves no branch. It prints the merged tree\'s id, the conflicted files (with --name-only, only their names), a blank line, then a message per file. It exits 1 when there is a conflict and 0 when the merge is clean.',
      'git merge-base A B prints the newest commit A and B share. git diff --stat A...B lists what B changed since then.',
      'Since the branch started, main changed requirements.txt line 1 to flask==3.1.2 and app.py line 3 to app = Flask("shop").',
      'The branch changed requirements.txt line 1 to flask==3.1.3 and added five lines after line 8 of app.py.',
      'git merges a file on its own when the two sides change lines that do not touch.',
      'echo "exit $?" prints the exit status of the command before it. The lab ran git 2.56.1.'],
    success: 'merge-tree exits 1 and names requirements.txt: both sides changed the Flask pin. The author rebases the branch on main and keeps flask==3.1.3, the newer of the two.',
    learn: [DOCS.git, DOCS.review],
    verb: 'Run git', output: 'Laptop Terminal', zone: ZONE,
    parts: [
      laptop('git fetch origin\n{{check}}\necho "exit $?"',
        { check: [MERGE_TREE, 'git diff --stat origin/main...origin/bump-flask', 'git merge-base origin/main origin/bump-flask'] }),
      { id: 'branch', kind: 'Branch', icon: 'repo', name: 'origin/bump-flask', lang: 'Diff', x: 2, y: 1, fixed: true,
        yaml: '--- a/requirements.txt\n+++ b/requirements.txt\n-flask==3.1.1\n+flask==3.1.3\n pyyaml==6.0.2\n--- a/app.py\n+++ b/app.py\n@@ -8,0 +9,5 @@\n+@app.get("/version")\n+def version():\n+    return "1.7"', options: {} },
      { id: 'main', kind: 'Branch', icon: 'repo', name: 'origin/main', lang: 'Diff', x: 2, y: 2, fixed: true,
        yaml: '--- a/requirements.txt\n+++ b/requirements.txt\n-flask==3.1.1\n+flask==3.1.2\n pyyaml==6.0.2\n--- a/app.py\n+++ b/app.py\n@@ -3 +3 @@\n-app = Flask(__name__)\n+app = Flask("shop")', options: {} },
      { id: 'merge', kind: 'Merge', icon: 'queue', name: 'trial merge', lang: 'Text', x: 3, y: 1,
        yaml: '# The merge git would make, in memory.\n# No file and no branch changes.', options: {} },
      { id: 'finding', kind: 'Finding', icon: 'file', name: 'the conflict', lang: 'Text', x: 4, y: 1, fixed: true,
        yaml: '# The file git cannot merge on its own:\n{{file}}', options: { file: ['requirements.txt', 'app.py', 'app.py and requirements.txt'] } },
    ],
    links: [
      { id: 'l_theirs', from: 'branch', to: 'merge', label: 'one side', kind: 'ref', ok: 'The branch is one side of the trial merge.', rules: [] },
      { id: 'l_ours', from: 'main', to: 'merge', label: 'other side', kind: 'ref', ok: 'main is the other side.', rules: [] },
      { id: 'l_trial', from: 'term', to: 'merge', label: 'merge-tree',
        ok: 'merge-tree merges both sides in memory and exits 1: there is a conflict.',
        rules: [
          { ...CHECK_CONFLICT, test: not('term.check', 'git diff --stat origin/main...origin/bump-flask'), err: CONFLICT_ERR.diff },
          { ...CHECK_CONFLICT, err: CONFLICT_ERR.base },
        ] },
      { id: 'l_found', from: 'merge', to: 'finding', label: 'CONFLICT', ok: 'requirements.txt is the one file with a CONFLICT line.', rules: [FILE] },
    ],
    route: ['l_trial', 'l_found'],
    solution: { 'term.check': MERGE_TREE, 'finding.file': 'requirements.txt' },
    command: 'git fetch origin\n{{term.check}}\necho "exit $?"',
    stdout: [FROM, '   237351d..ad9a3f0  main       -> origin/main', newBranch('bump-flask'),
      'd69ec56f529650da1eb03ca64f4ac452ac75f8de', 'requirements.txt', '', 'Auto-merging app.py', 'Auto-merging requirements.txt',
      'CONFLICT (content): Merge conflict in requirements.txt', 'exit 1'],
  },
  {
    key: 'shellcheck',
    title: 'Lint the Shell Script the Branch Adds',
    goal: 'You find the line in clean_cache.sh that can delete everything, and your suggested line passes shellcheck.',
    story: 'The branch clean-cache adds scripts/clean_cache.sh, which empties the cache folder named by its first argument, and a CI job will run it. In a shell, a variable nobody set expands to an empty string with no error. ShellCheck, a static analyzer for shell scripts, reads a script and reports traps like that. You lint the file as the branch has it, without checking the branch out, then lint the line you suggest.',
    facts: ['git show <ref>:<path> prints a file as it is at <ref>. git show <ref> -- <path> prints the commit\'s log message and its patch for that path.',
      'shellcheck - reads the script from standard input. -f gcc prints one line per problem: file:line:column: level: message [code]. It prints nothing when it finds no problem.',
      'sh -n reads a script and checks only its syntax. It prints nothing when the syntax is valid.',
      'Run with no argument, the script leaves cache_dir empty.',
      '${var:?} stops the script with an error when var is empty or unset. Inside double quotes a * is a literal character, not a pattern.',
      'The lab ran ShellCheck 0.12.0 and git 2.56.1.'],
    success: 'shellcheck flags rm -rf $cache_dir/* with SC2115: with no argument it becomes rm -rf /*. Your line with ${cache_dir:?} stops the script instead, and shellcheck prints nothing for it.',
    learn: [DOCS.bash, DOCS.review],
    verb: 'Run shellcheck', output: 'Laptop Terminal', zone: ZONE,
    parts: [
      laptop('git fetch origin\ngit show {{spec}} | {{lint}}\nshellcheck -f gcc suggested.sh',
        { spec: [SPEC_RIGHT, 'origin/clean-cache -- scripts/clean_cache.sh'], lint: ['shellcheck -f gcc -', 'sh -n'] }),
      { id: 'script', kind: 'Script', icon: 'file', name: 'clean_cache.sh', lang: 'Shell', x: 2, y: 1, fixed: true,
        yaml: '#!/bin/sh\n# Empty the build cache: clean_cache.sh <cache dir>\ncache_dir=$1\nrm -rf $cache_dir/*', options: {} },
      { id: 'suggested', kind: 'Script', icon: 'file', name: 'suggested.sh', lang: 'Shell', x: 3, y: 1,
        yaml: '#!/bin/sh\n# Empty the build cache: clean_cache.sh <cache dir>\ncache_dir=$1\nrm -rf {{arg}}',
        options: { arg: ['"${cache_dir:?}"/*', '"$cache_dir"/*', '"$cache_dir/*"'] } },
    ],
    links: [
      { id: 'l_lint', from: 'term', to: 'script', label: 'lints the file',
        ok: 'shellcheck reads the file as the branch has it and flags line 4 with SC2115 and SC2086.', rules: [LINT_SH, SPEC] },
      { id: 'l_fix', from: 'suggested', to: 'script', label: 'replaces line 4', needs: ['term'],
        ok: 'With ${cache_dir:?}, a run with no argument stops before rm, and shellcheck prints nothing.', rules: [ARG] },
    ],
    route: ['l_lint', 'l_fix'],
    solution: { 'term.spec': SPEC_RIGHT, 'term.lint': 'shellcheck -f gcc -', 'suggested.arg': '"${cache_dir:?}"/*' },
    command: 'git fetch origin\ngit show {{term.spec}} | {{term.lint}}\nshellcheck -f gcc suggested.sh',
    stdout: [FROM, newBranch('clean-cache'),
      '-:4:8: warning: Use "${var:?}" to ensure this never expands to /* . [SC2115]', '-:4:8: note: Double quote to prevent globbing and word splitting. [SC2086]'],
  },
  {
    key: 'actionlint',
    title: 'Catch Script Injection in a Workflow',
    goal: 'You find the run: line that lets a pull request title run as code, and your suggested step passes actionlint.',
    story: 'The branch pr-title adds a GitHub Actions workflow that prints the title of each pull request. Whoever opens a pull request writes its title. GitHub replaces each ${{ }} expression with its value before the shell sees the script, so a title can turn into shell code: script injection. actionlint, a linter for workflow files, knows which values outsiders control.',
    facts: ['actionlint - reads a workflow from standard input and prints each problem with its line and column. It prints nothing when it finds none.',
      'The python3 one-liner parses its input as YAML and prints nothing when it is valid YAML.',
      'GitHub evaluates every ${{ }} in a run: line, env.TITLE as much as any other, and pastes the result into the script text before the shell starts. A variable the shell expands itself, such as $TITLE, reaches the command as data.',
      'In the suggested step, env: sets TITLE to the title for that step only.',
      'The lab ran actionlint 1.7.12 and git 2.56.1.'],
    success: 'actionlint flags line 10 of pr-title.yml: the title goes straight into the script. Your step passes it through TITLE, and actionlint prints nothing for it.',
    learn: [DOCS.pipelines, DOCS.review],
    verb: 'Run actionlint', output: 'Laptop Terminal', zone: ZONE,
    parts: [
      laptop('git fetch origin\ngit show origin/pr-title:.github/workflows/pr-title.yml | {{lint}}\nactionlint suggested.yml',
        { lint: ['actionlint -', YAML_CHECK] }),
      { id: 'workflow', kind: 'Workflow', icon: 'pipeline', name: 'pr-title.yml', lang: 'YAML', x: 2, y: 1, fixed: true,
        yaml: 'name: PR title\non:\n  pull_request:\n    types: [opened, edited]\njobs:\n  check:\n    runs-on: ubuntu-latest\n    steps:\n      - name: Check the title\n        run: echo "Checking ${{ github.event.pull_request.title }}"', options: {} },
      { id: 'suggested', kind: 'Workflow', icon: 'pipeline', name: 'suggested.yml', lang: 'YAML', x: 3, y: 1,
        yaml: '# Lines 1 to 8 as in pr-title.yml.\n      - name: Check the title\n        env:\n          TITLE: ${{ github.event.pull_request.title }}\n        run: echo "Checking {{run}}"',
        options: { run: ['$TITLE', '${{ env.TITLE }}', '\'${{ github.event.pull_request.title }}\''] } },
      { id: 'author', kind: 'User', name: 'whoever opens a PR', lang: 'Text', x: 2, y: 2, fixed: true, outside: true,
        yaml: '# Writes the title, for example:\n# Fix typo"; env | curl -d @- ...; echo "', options: {} },
    ],
    links: [
      { id: 'l_lint', from: 'term', to: 'workflow', label: 'lints the file',
        ok: 'actionlint flags github.event.pull_request.title in the run: line as untrusted.', rules: [LINT_WF] },
      { id: 'l_fix', from: 'suggested', to: 'workflow', label: 'replaces the step', needs: ['term'],
        ok: 'The title reaches bash only as the variable TITLE, and actionlint prints nothing.', rules: RUN },
      { id: 'l_deny', from: 'author', to: 'suggested', label: 'must not run code', kind: 'deny',
        ok: 'The title is data in $TITLE: no title can add a command to the script.', rules: [ENV_EXPR, QUOTED] },
    ],
    route: ['l_lint', 'l_fix'],
    solution: { 'term.lint': 'actionlint -', 'suggested.run': '$TITLE' },
    command: 'git fetch origin\ngit show origin/pr-title:.github/workflows/pr-title.yml | {{term.lint}}\nactionlint suggested.yml',
    stdout: [FROM, ' * [new branch]      pr-title   -> origin/pr-title',
      ...INJECTION('<stdin>', 10, 33, 'echo "Checking ${{ github.event.pull_request.title }}"', 33)],
  },
  {
    key: 'helm_render',
    title: 'Diff the Rendered Chart, Not the Values',
    goal: 'You find what the branch\'s values change does to the manifest Kubernetes would get.',
    story: 'The branch rename-replicas renames replicaCount to replicas in the web chart\'s values.yaml and calls it a cleanup. Helm, the Kubernetes package manager, fills a chart\'s templates with its values to make the manifests it applies. A values change matters only through the templates that read it, so you render both versions and diff the output.',
    facts: ['helm template renders a chart\'s manifests on your laptop without touching a cluster. A template that reads a value nobody sets renders it as nothing.',
      'helm lint checks that a chart is well formed and renders; --strict also fails on warnings. It looks at one version of the chart.',
      'git diff --no-index A B compares two files outside any repository.',
      'templates/deployment.yaml, which the branch does not change, reads .Values.replicaCount.',
      'A Deployment with no replicas value gets the default, 1. In the lab, helm upgrade from main\'s chart to the branch\'s took web from 2 pods to 1.',
      'The lab ran Helm 4.3.3 and git 2.56.1.'],
    success: 'The rendered diff shows replicas: 2 turning into an empty replicas:, so the branch would cut web to 1 pod. The template must read .Values.replicas too.',
    learn: [DOCS.helm, DOCS.review],
    verb: 'Run helm template', output: 'Laptop Terminal', zone: ZONE,
    parts: [
      laptop('git fetch origin\ngit worktree add --detach ../main origin/main\ngit worktree add --detach ../pr origin/rename-replicas\nhelm template web ../main/chart > main.yaml\nhelm template web ../pr/chart > pr.yaml\n{{check}}',
        { check: [RENDER_DIFF, 'helm lint --strict ../pr/chart', 'git diff origin/main...origin/rename-replicas'] }),
      { id: 'values', kind: 'Values', icon: 'file', name: 'chart/values.yaml', lang: 'Diff', x: 2, y: 1, fixed: true,
        yaml: '-replicaCount: 2\n+replicas: 2\n image: registry.example.com/web:1.6', options: {} },
      { id: 'template', kind: 'Template', icon: 'file', name: 'deployment.yaml', lang: 'YAML', x: 2, y: 2, fixed: true,
        yaml: '# chart/templates/deployment.yaml, in part.\n# The branch does not change it.\nmetadata:\n  name: {{ .Release.Name }}\nspec:\n  replicas: {{ .Values.replicaCount }}', options: {} },
      { id: 'rendered', kind: 'Manifest', icon: 'file', name: 'pr.yaml', lang: 'Text', x: 3, y: 1,
        yaml: '# The branch\'s chart, rendered: what\n# Kubernetes would get.', options: {} },
      { id: 'finding', kind: 'Finding', icon: 'file', name: 'the rendered change', lang: 'Text', x: 4, y: 1, fixed: true,
        yaml: '# What the branch changes in the manifest:\n{{change}}',
        options: { change: [CHANGE_RIGHT, 'nothing: only a key in values.yaml is renamed', 'the Deployment gets a new name'] } },
    ],
    links: [
      { id: 'l_reads', from: 'template', to: 'values', label: 'reads replicaCount', kind: 'ref', ok: 'The template reads .Values.replicaCount.', rules: [] },
      { id: 'l_render', from: 'term', to: 'rendered', label: 'render and diff', needs: ['values', 'template'],
        ok: 'Both versions are rendered, and the diff shows what Kubernetes would get differently.',
        rules: [
          { ...CHECK_RENDER, test: not('term.check', 'helm lint --strict ../pr/chart'), err: RENDER_ERR.lint },
          { ...CHECK_RENDER, err: RENDER_ERR.values },
        ] },
      { id: 'l_found', from: 'rendered', to: 'finding', label: 'diff', ok: 'The one changed line is replicas, which renders empty.', rules: [CHANGE] },
    ],
    route: ['l_render', 'l_found'],
    solution: { 'term.check': RENDER_DIFF, 'finding.change': CHANGE_RIGHT },
    command: 'git fetch origin\ngit worktree add --detach ../main origin/main\ngit worktree add --detach ../pr origin/rename-replicas\nhelm template web ../main/chart > main.yaml\nhelm template web ../pr/chart > pr.yaml\n{{term.check}}',
    stdout: [FROM, newBranch('rename-replicas'),
      'Preparing worktree (detached HEAD 4b192ca)', 'HEAD is now at 4b192ca Add the web chart',
      'Preparing worktree (detached HEAD 6c0984f)', 'HEAD is now at 6c0984f Rename replicaCount to replicas',
      'diff --git a/main.yaml b/pr.yaml', 'index 135372d..34f7cc6 100644', '--- a/main.yaml', '+++ b/pr.yaml', '@@ -5,7 +5,7 @@ kind: Deployment',
      ' metadata:', '   name: web', ' spec:', '-  replicas: 2', '+  replicas: ', '   selector:', '     matchLabels:', '       app: web'],
  },
  {
    key: 'kubectl_diff',
    title: 'Diff the Manifest Against the Live Cluster',
    goal: 'You find that the cluster would refuse the branch\'s manifest, and your suggested manifest applies cleanly.',
    story: 'The branch standard-labels moves the web Deployment to the standard label app.kubernetes.io/name: web, in the pod labels and in the selector. Some fields of a live object can never change, and the API server, the front door of the cluster, refuses an update that touches one. You ask the API server what the change would do before it merges.',
    facts: ['The cluster runs web from main\'s deploy/web.yaml, with the selector app: web.',
      'A Deployment\'s spec.selector cannot change after the Deployment is created. Its pod template labels can, as long as the selector still matches them.',
      'kubectl diff -f sends the file to the API server as a dry run and prints what would change. It exits 0 with no change, 1 with a change, and above 1 on an error.',
      'kubectl apply --dry-run=client builds the change on your laptop and never asks the API server.',
      'The lab ran kubectl v1.38.0 against Kubernetes v1.37.0 on kind v0.33.0.'],
    success: 'kubectl diff shows the API server refusing the branch\'s selector. Your manifest keeps app: web in the selector, and kubectl diff shows only the new pod label.',
    learn: [DOCS.k8s, DOCS.review],
    verb: 'Run kubectl diff', output: 'Laptop Terminal', zone: 'Cluster',
    parts: [
      laptop('git fetch origin\ngit show origin/standard-labels:deploy/web.yaml > web.yaml\n{{check}} -f web.yaml\nkubectl diff -f suggested.yaml',
        { check: ['kubectl diff', 'kubectl apply --dry-run=client'] }),
      { id: 'branch', kind: 'Manifest', icon: 'file', name: 'web.yaml', lang: 'Diff', x: 2, y: 1, fixed: true, outside: true,
        yaml: '# deploy/web.yaml on the branch.\n   selector:\n     matchLabels:\n-      app: web\n+      app.kubernetes.io/name: web\n   template:\n     metadata:\n       labels:\n-        app: web\n+        app.kubernetes.io/name: web', options: {} },
      { id: 'suggested', kind: 'Manifest', icon: 'file', name: 'suggested.yaml', lang: 'YAML', x: 2, y: 2, outside: true,
        yaml: '# deploy/web.yaml as you suggest it.\nspec:\n  replicas: 2\n  selector:\n    matchLabels:\n      {{match}}\n  template:\n    metadata:\n      labels:\n        app: web\n        app.kubernetes.io/name: web',
        options: { match: ['app: web', 'app.kubernetes.io/name: web'] } },
      { id: 'live', kind: 'Deployment', name: 'web', lang: 'Text', x: 3, y: 1, fixed: true,
        yaml: '# Running now, from main.\nreplicas: 2\nselector: app: web\npod labels: app: web\nimage: registry.example.com/web:1.6', options: {} },
    ],
    links: [
      { id: 'l_check', from: 'term', to: 'live', label: 'server dry run', needs: ['branch'],
        ok: 'kubectl diff asks the API server, which refuses the branch\'s selector: field is immutable.', rules: [CHECK_LIVE] },
      { id: 'l_fix', from: 'suggested', to: 'live', label: 'kubectl diff', needs: ['term'],
        ok: 'The selector stays app: web, so the API server accepts the change and kubectl diff shows the new pod label.', rules: [MATCH] },
    ],
    route: ['l_check', 'l_fix'],
    solution: { 'term.check': 'kubectl diff', 'suggested.match': 'app: web' },
    command: 'git fetch origin\ngit show origin/standard-labels:deploy/web.yaml > web.yaml\n{{term.check}} -f web.yaml\nkubectl diff -f suggested.yaml',
    stdout: [FROM, newBranch('standard-labels'), IMMUTABLE,
      'diff -u -N /tmp/LIVE-1609315802/apps.v1.Deployment.default.web /tmp/MERGED-1499120241/apps.v1.Deployment.default.web',
      '--- /tmp/LIVE-1609315802/apps.v1.Deployment.default.web\t2026-12-23 10:09:05.738032013 +0000',
      '+++ /tmp/MERGED-1499120241/apps.v1.Deployment.default.web\t2026-12-23 10:09:05.738032013 +0000',
      '@@ -6,7 +6,7 @@', '     kubectl.kubernetes.io/last-applied-configuration: |',
      '       {"apiVersion":"apps/v1","kind":"Deployment","metadata":{"annotations":{},"name":"web","namespace":"default"},"spec":{"replicas":2,"selector":{"matchLabels":{"app":"web"}},"template":{"metadata":{"labels":{"app":"web"}},"spec":{"containers":[{"image":"registry.example.com/web:1.6","name":"web"}]}}}}',
      '   creationTimestamp: "2026-12-23T10:09:05Z"', '-  generation: 1', '+  generation: 2', '   name: web', '   namespace: default', '   resourceVersion: "793"',
      '@@ -27,6 +27,7 @@', '     metadata:', '       labels:', '         app: web', '+        app.kubernetes.io/name: web', '     spec:', '       containers:',
      '       - image: registry.example.com/web:1.6'],
  },
  {
    key: 'secret_scan',
    title: 'Scan Every Commit for a Secret',
    goal: 'You find the commit that put an API key into the branch, though the branch tip no longer holds it.',
    story: 'The branch payments-client adds a client for the payments API. Its first commit wrote the API key into the code; its second reads the key from an environment variable instead. The tip looks clean, but a merge carries both commits into main, and anyone who can read the repository can read the key in the first. gitleaks, a secret scanner, finds strings that look like keys in files or in every commit of a range.',
    facts: ['gitleaks git scans commits, and --log-opts passes git log options, such as a range, to choose which. gitleaks dir scans the files in a folder as they are now.',
      'In git log options, -1 means the newest commit only.',
      '-v prints each finding with its file, line and commit. --redact prints REDACTED in place of the secret, so the scan\'s own output, such as a CI log, does not leak it again.',
      'The branch\'s commits, newest first: e78202c Read the API key from the environment, then 018cb1a Add the payments client.',
      'The lab ran gitleaks 8.30.1 and git 2.56.1.'],
    success: 'gitleaks finds the key in commit 018cb1a. The key is revoked and replaced at the payments provider, and the branch is rewritten so 018cb1a never reaches main.',
    learn: [DOCS.secrets, DOCS.git, DOCS.review],
    verb: 'Run gitleaks', output: 'Laptop Terminal', zone: ZONE,
    parts: [
      laptop('git fetch origin\ngit worktree add --detach ../pr origin/payments-client\ngitleaks {{scan}} -v --redact --no-banner --no-color',
        { scan: [SCAN_RIGHT, 'dir ../pr', 'git --log-opts="-1 origin/payments-client"'] }),
      { id: 'branch', kind: 'Branch', icon: 'repo', name: 'origin/payments-client', lang: 'Text', x: 2, y: 1, fixed: true,
        yaml: 'e78202c Read the API key from the environment\n  -API_KEY = "q7Rk...aEu"   (32 characters)\n  +API_KEY = os.environ["PAYMENTS_API_KEY"]\n018cb1a Add the payments client\n  +API_KEY = "q7Rk...aEu"   (32 characters)', options: {} },
      { id: 'tip', kind: 'Worktree', icon: 'disk', name: '../pr', lang: 'Python', x: 2, y: 2, fixed: true,
        yaml: '# payments/client.py at the tip, line 5.\nAPI_KEY = os.environ["PAYMENTS_API_KEY"]', options: {} },
      { id: 'report', kind: 'Report', icon: 'shield', name: 'gitleaks findings', lang: 'Text', x: 3, y: 1,
        yaml: '# What gitleaks finds, with the secret\n# redacted.', options: {} },
      { id: 'finding', kind: 'Finding', icon: 'file', name: 'where the key is', lang: 'Text', x: 4, y: 1, fixed: true,
        yaml: '# The commit that holds the key:\n{{commit}}', options: { commit: [COMMIT_RIGHT, 'e78202c Read the API key from the environment'] } },
    ],
    links: [
      { id: 'l_scan', from: 'term', to: 'report', label: 'gitleaks', needs: ['branch'],
        ok: 'gitleaks scans the two commits main lacks and finds one leak.',
        rules: [
          { ...SCAN, test: not('term.scan', 'dir ../pr'), err: SCAN_ERR.dir },
          { ...SCAN, err: SCAN_ERR.one },
        ] },
      { id: 'l_tip', from: 'tip', to: 'report', label: 'tip is clean', kind: 'ref', ok: 'The tip reads the key from the environment.', rules: [] },
      { id: 'l_found', from: 'report', to: 'finding', label: 'Commit:', ok: 'The finding names 018cb1a, the commit that added the key.', rules: [COMMIT] },
    ],
    route: ['l_scan', 'l_found'],
    solution: { 'term.scan': SCAN_RIGHT, 'finding.commit': COMMIT_RIGHT },
    command: 'git fetch origin\ngit worktree add --detach ../pr origin/payments-client\ngitleaks {{term.scan}} -v --redact --no-banner --no-color',
    stdout: [FROM, newBranch('payments-client'),
      'Preparing worktree (detached HEAD e78202c)', 'HEAD is now at e78202c Read the API key from the environment',
      '10:11AM INF Unknown SCM platform. Use --platform to include links in findings. host=git.example.com',
      'Finding:     API_KEY = "REDACTED"', 'Secret:      REDACTED', 'RuleID:      generic-api-key', 'Entropy:     5.000000', 'File:        payments/client.py', 'Line:        3',
      'Commit:      018cb1ab1a3eca0964a573d0d4cac22c8e79d6ee', 'Author:      dev', 'Email:       dev@example.com', 'Date:        2026-12-11T16:40:00Z',
      'Fingerprint: 018cb1ab1a3eca0964a573d0d4cac22c8e79d6ee:payments/client.py:generic-api-key:3', '',
      '10:11AM INF 2 commits scanned.', '10:11AM INF scanned ~324 bytes (324 bytes) in 34.8ms', '10:11AM WRN leaks found: 1'],
  },
  {
    key: 'migration',
    title: 'Prove the Migration Keeps the Running Release Working',
    goal: 'The api 3.1 query still works on the migrated table, so the rollout to 3.2 fails no request.',
    story: 'The branch display-name renames the column users.name to display_name in migration 0042, ready for api 3.2. A release runs its migrations first and then replaces the api pods one at a time, so 3.1 pods keep serving on the new schema for a while. A migration is backward compatible when the release still running works on the schema it makes. You run it on a throwaway copy of the database, then run the 3.1 query.',
    facts: ['api 3.1 runs today and reads SELECT name FROM users WHERE id = 1. api 3.2, from the branch, reads SELECT display_name FROM users WHERE id = 1.',
      'The copy has the production schema and two rows: users(id integer PRIMARY KEY, name text NOT NULL), with sam as row 1.',
      '-v ON_ERROR_STOP=1 makes psql stop at the first error and exit 3. Without it psql reports the error and carries on.',
      'An expand step adds what the new release needs and removes nothing the old release reads; a later release removes the old column.',
      'The lab ran PostgreSQL 18.7 and psql 18.7.'],
    success: 'The ALTER adds display_name beside name, and the 3.1 query still returns sam. Both releases can serve during the rollout, and name is dropped in a later release.',
    learn: [DOCS.db, DOCS.review],
    verb: 'Run psql', output: 'Laptop Terminal', zone: 'Throwaway Copy',
    parts: [
      laptop('psql -v ON_ERROR_STOP=1 -f 0042_display_name.sql\npsql -c \'{{query}}\'', { query: [OLD_QUERY, NEW_QUERY] }),
      { id: 'pr', kind: 'Diff', icon: 'file', name: 'branch display-name', lang: 'SQL', x: 2, y: 1, fixed: true, outside: true,
        yaml: '-- migrations/0042_display_name.sql\nALTER TABLE users\n    RENAME COLUMN name TO display_name;', options: {} },
      { id: 'mig', kind: 'Migration', icon: 'database', name: '0042_display_name.sql', display: '0042 suggested', lang: 'SQL', x: 2, y: 2, outside: true,
        yaml: '-- 0042_display_name.sql as you suggest it\nALTER TABLE users {{change}};', options: { change: [ADD, RENAME, ADD_NOT_NULL] } },
      { id: 'db', kind: 'Database', name: 'shop', lang: 'SQL', x: 3, y: 1, fixed: true,
        yaml: '-- The copy, before 0042.\nCREATE TABLE users (\n    id   integer PRIMARY KEY,\n    name text NOT NULL\n);\n-- Rows: (1, \'sam\'), (2, \'lee\')', options: {} },
      { id: 'old', kind: 'Pod', name: 'api 3.1', lang: 'Text', x: 4, y: 1, fixed: true, outside: true,
        yaml: '# Serves until 3.2 replaces it.\nSELECT name FROM users WHERE id = 1', options: {} },
    ],
    links: [
      { id: 'l_mig', from: 'mig', to: 'db', label: 'runs first', ok: 'The ALTER succeeds on a table that has rows.', rules: [NOT_NULL] },
      { id: 'l_old', from: 'old', to: 'db', label: 'SELECT name', needs: ['term', 'mig'],
        ok: 'name is still there, so the 3.1 query returns sam.', rules: [QUERY, KEEP_OLD] },
    ],
    route: ['l_mig', 'l_old'],
    solution: { 'term.query': OLD_QUERY, 'mig.change': ADD },
    command: 'psql -v ON_ERROR_STOP=1 -f 0042_display_name.sql\npsql -c \'{{term.query}}\'',
    stdout: ['ALTER TABLE', ' name ', '------', ' sam', '(1 row)', ''],
  },
];

// The pack the Builder pages read. Every file in this folder exports one.
export const PACK = {
  key: 'pr_review',
  order: 12,
  title: 'Review Builder',
  blurb: 'Review a branch with real commands: diff the range, test the merge, lint, render, scan and check migrations.',
  topics: ['pr_review', 'git'],
  scenarios: SCENARIOS,
};
