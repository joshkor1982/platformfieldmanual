// The nine Git Builder stages, easy to hard. Each one adds a layer to the one
// before: the three places a change lives, branches as names that move, a
// remote and its tracking branches, merging with a conflict, rebasing only
// your own commits, undoing edits in files, undoing commits, finding lost
// commits in the reflog, and keeping a secret out of the remote.
//
// A part's text marks each value the player fills in as {{name}}; `options`
// lists the choices. Each connection's rules are tested in order, and `why`
// says what Git does when the rule fails. `err` holds the lines the stage's
// own commands print for that mistake, and a stage's `command` and `stdout`
// are what you type and what Git prints when the stage is right.
//
// Every `stdout` and `err` line was captured from Git 2.98.0, built from the
// v2.98.0 release tag, running in a container. Each stage ran in throwaway
// repositories with the synthetic names Sam Lee and Alex Kim and fixed commit
// dates, so a hash is the same on every run; hashes match within a stage, and
// across stages wherever the history is the same. A local bare repository
// played the team remote: the output names it by the URL below in place of
// its lab path. Where Git rewrites a progress line in place (Rebasing (1/1),
// then a carriage return), the line keeps what a terminal shows at the end.

const URL = 'https://git.example.com/team/shop.git';
const TO = `To ${URL}`;
const FROM = 'From https://git.example.com/team/shop';
const is = (ref, want) => (get) => get(ref) === want;
const not = (ref, bad) => (get) => get(ref) !== bad;

const CLEAN = 'nothing to commit, working tree clean';
const UNTRACKED_LEFT = 'nothing added to commit but untracked files present (use "git add" to track)';

// What git push prints when the remote branch has a commit yours lacks.
const rejected = (branch) => [TO,
  ` ! [rejected]        ${branch} -> ${branch} (non-fast-forward)`,
  `error: failed to push some refs to '${URL}'`,
  'hint: Updates were rejected because the tip of your current branch is behind',
  'hint: its remote counterpart. If you want to integrate the remote changes,',
  'hint: use \'git pull\' before pushing again.',
  'hint: See the \'Note about fast-forwards\' in \'git push --help\' for details.'];

// What git pull prints when your branch and its upstream both have new
// commits and no pull.rebase or pull.ff option says how to combine them.
const RECONCILE = [
  'hint: You have divergent branches and need to specify how to reconcile them.',
  'hint: You can do so by running one of the following commands sometime before',
  'hint: your next pull:',
  'hint:',
  'hint:   git config pull.rebase false  # merge',
  'hint:   git config pull.rebase true   # rebase',
  'hint:   git config pull.ff only       # fast-forward only',
  'hint:',
  'hint: You can replace "git config" with "git config --global" to set a default',
  'hint: preference for all repositories. You can also pass --rebase, --no-rebase,',
  'hint: or --ff-only on the command line to override the configured default per',
  'hint: invocation.',
  'fatal: Need to specify how to reconcile divergent branches.'];

// What git push prints when the word in the remote's place names no remote.
const noRemote = (name) => [`fatal: '${name}' does not appear to be a git repository`,
  'fatal: Could not read from remote repository.',
  'Please make sure you have the correct access rights',
  'and the repository exists.'];

const DOCS = {
  git: { label: 'Git', href: '/docs/git/' },
  secrets: { label: 'Secrets', href: '/docs/secrets/' },
};

// ---------- Stage 1: working tree, index, commit ----------

const ignored = (get) => get('tree.ignore') === '*.log';

// ---------- Stage 2: branches ----------

const BRANCH_V_OK = ['  feature 3f2f706 Add farewell', '* hotfix  10d5d25 Fix typo', '  main    7da10bd Add greeting'];
const created = (get) => get('term.create') === 'switch -c';

// ---------- Stage 3: the remote ----------

const upstreamSet = (get) => get('first.flag') === '-u' && get('first.remote') === 'origin';
// --force still creates the branch on origin; --dry-run and a wrong remote do not.
const pushed = (get) => get('first.flag') !== '--dry-run' && get('first.remote') === 'origin';
const NO_UPSTREAM_YET = 'Once your first push creates feature on origin and sets the upstream, ';

// ---------- Stage 5: rebase ----------

const FORCED_FEATURE = [TO, ' + 1dab72e...890792e feature -> feature (forced update)', 'Everything up-to-date'];

// ---------- Stage 8: the reflog ----------

const REFLOG = ['55a8b2c HEAD@{0}: reset: moving to HEAD~2', 'e960404 HEAD@{1}: commit: Export CSV', 'df9362c HEAD@{2}: commit: Add export'];

export const SCENARIOS = [
  {
    key: 'three_places',
    title: 'Move a Change Into a Commit',
    goal: 'Your edit to app.py becomes a commit, debug.log stays out, and git status reports a clean working tree.',
    story: 'Git keeps your project\'s history in a repository, the hidden .git folder, and a change passes through three places on its way in. You edit a file in the working tree, the files you see. git add copies the file into the index, also called the staging area: the list of what the next commit will hold. git commit records the index as a new commit, a saved snapshot named by a hash, a short ID such as e8fed9d. git status tells you where each change is waiting.',
    facts: ['The repository shop already has two commits. app.py is tracked, which means an earlier commit holds it, and you changed one line of it.',
      'The app writes debug.log each time it runs. That file must never be committed.',
      '.gitignore lists names that git status and git add leave out. A line such as *.log matches every file whose name ends in .log. A plain name such as debug matches only a file or folder named exactly debug. A name ending in a slash, such as log/, matches only a folder.',
      'git status prints a heading for each place a change waits: Changes to be committed (in the index), Changes not staged for commit (edited in the working tree, not added yet), and Untracked files (new files Git does not track and does not ignore).'],
    success: '[main e8fed9d] Say hello to the world, and git status says nothing to commit, working tree clean. debug.log stays on disk, ignored.',
    learn: [DOCS.git],
    verb: 'Run git commit',
    output: 'git Output',
    zone: 'Your Laptop',
    parts: [
      { id: 'tree', kind: 'Working Tree', name: 'shop/', icon: 'disk', lang: 'Text', x: 1, y: 1, fixed: true,
        yaml: '# The folder shop/ after your edit:\n#   app.py     tracked, one line changed\n#   debug.log  written by the app\n\n# shop/.gitignore, committed earlier:\n{{ignore}}',
        options: { ignore: ['*.log', 'debug', 'log/'] } },
      { id: 'index', kind: 'Index', name: 'staging area', icon: 'file', lang: 'Shell', x: 2, y: 1,
        yaml: '$ git {{add}} app.py\n$ git status\nOn branch main\n{{staged}}\n        modified:   app.py',
        options: { add: ['add', 'restore', 'reset'],
          staged: ['Changes to be committed:', 'Changes not staged for commit:', 'Untracked files:'] } },
      { id: 'repo', kind: 'Repository', name: '.git', icon: 'repo', lang: 'Shell', x: 3, y: 1,
        yaml: '$ git commit -m "Say hello to the world"\n[main e8fed9d] Say hello to the world\n 1 file changed, 1 insertion(+), 1 deletion(-)\n$ git status\nOn branch main\n{{clean}}',
        options: { clean: [CLEAN, UNTRACKED_LEFT, 'Changes to be committed:'] } },
    ],
    links: [
      { id: 'l_add', from: 'tree', to: 'index', label: 'git add',
        ok: 'git add copies the new app.py into the index, and git status lists it under Changes to be committed.',
        rules: [
          { uses: ['index.add', 'tree.ignore'], test: not('index.add', 'restore'),
            why: (get) => `git restore app.py copies the version in the index over your file, so your edit is gone and nothing is staged. ${ignored(get)
              ? 'git status and git commit both print nothing to commit, working tree clean.' : 'git commit has nothing to record.'} To put a change into the index, use git add.`,
            err: ['On branch main', CLEAN] },
          { uses: ['index.add'], test: not('index.add', 'reset'),
            why: 'git reset app.py copies the last commit\'s app.py into the index, and nothing of app.py was staged yet, so it changes nothing: Git prints Unstaged changes after reset, M app.py. Your edit stays only in the working tree, and git commit records nothing. To put a change into the index, use git add.',
            err: ['Unstaged changes after reset:', 'M\tapp.py', 'no changes added to commit (use "git add" and/or "git commit -a")'] },
          { uses: ['index.staged'], test: is('index.staged', 'Changes to be committed:'),
            why: (get) => (get('index.staged') === 'Untracked files:'
              ? 'Untracked files lists new files Git does not track. app.py is tracked, and after git add it waits in the index, so git status lists it under Changes to be committed.'
              : 'Changes not staged for commit lists edits that are only in the working tree. After git add, app.py waits in the index, so git status lists it under Changes to be committed.') },
        ] },
      { id: 'l_commit', from: 'index', to: 'repo', label: 'git commit',
        ok: 'The commit records app.py, .gitignore keeps debug.log out, and nothing is left to commit.',
        rules: [
          { uses: ['tree.ignore'], test: ignored,
            why: (get) => `The line ${get('tree.ignore')} matches only ${get('tree.ignore') === 'debug' ? 'a file or folder named exactly debug' : 'a folder named log'}, not the file debug.log. git status lists debug.log under Untracked files, and the next git add . or git add -A stages it into a commit.`,
            err: ['Untracked files:', '  (use "git add <file>..." to include in what will be committed)', '\tdebug.log', UNTRACKED_LEFT] },
          { uses: ['repo.clean', 'index.add'], test: is('repo.clean', CLEAN),
            why: (get) => {
              const after = get('index.add') === 'add' ? 'After the commit' : 'Once git add stages app.py and the commit records it';
              return get('repo.clean') === UNTRACKED_LEFT
                ? `That line means an untracked file is left over, and the *.log line keeps debug.log out of the list. ${after}, git status prints nothing to commit, working tree clean.`
                : `git commit records everything the index holds, so nothing waits there. ${after}, git status prints nothing to commit, working tree clean.`;
            } },
        ] },
    ],
    route: ['l_add', 'l_commit'],
    solution: { 'tree.ignore': '*.log', 'index.add': 'add', 'index.staged': 'Changes to be committed:', 'repo.clean': CLEAN },
    command: 'git {{index.add}} app.py\ngit status\ngit commit -m "Say hello to the world"\ngit status',
    stdout: ['On branch main', 'Changes to be committed:', '  (use "git restore --staged <file>..." to unstage)', '\tmodified:   app.py', '',
      '[main e8fed9d] Say hello to the world', ' 1 file changed, 1 insertion(+), 1 deletion(-)',
      'On branch main', CLEAN],
  },
  {
    key: 'branches',
    title: 'Watch a Branch Name Move',
    goal: 'Your commit Add farewell lands on a new branch feature while main stays put, and the commit Fix typo, made on a detached HEAD, ends up on a branch hotfix that HEAD names.',
    story: 'A branch is only a name that points at one commit. HEAD is Git\'s name for where you are: it usually names a branch, and each new commit moves that one branch forward to it. When HEAD points straight at a commit instead of at a branch, it is detached, and a commit made there moves no branch at all until you give it one. A tag such as v1.0 is a name for one commit that never moves.',
    facts: ['You are on main. main and the tag v1.0 both point at 7da10bd Add greeting.',
      'git switch moves HEAD to a branch that already exists. git switch -c creates a branch where you stand and moves HEAD to it. git branch creates a branch and leaves HEAD where it is.',
      'Before each git commit -am you edit app.py. The -a stages every tracked file you changed, so the commit needs no git add.',
      'git commit prints the branch it moved and the new commit\'s hash in brackets, such as [main 7da10bd]. On a detached HEAD it prints [detached HEAD ...] instead.',
      'git rev-parse --short prints the commit a name points at. git branch -v lists each branch with its commit, and a star marks where HEAD is.'],
    success: 'git branch -v shows feature at 3f2f706, main still at 7da10bd, and hotfix at 10d5d25 with the star: HEAD names hotfix.',
    learn: [DOCS.git],
    verb: 'Run git commit',
    output: 'git Output',
    zone: 'Your Laptop',
    parts: [
      { id: 'term', kind: 'Terminal', name: 'your laptop', lang: 'Shell', x: 1, y: 1, fixed: true,
        yaml: '# On main, at 7da10bd.\n$ git {{create}} feature\n$ git commit -am "Add farewell"\n[{{moved}} 3f2f706] Add farewell',
        options: { create: ['switch -c', 'branch', 'switch'], moved: ['feature', 'main', 'HEAD'] } },
      { id: 'feature', kind: 'Branch', name: 'feature', icon: 'record', lang: 'Shell', x: 2, y: 1,
        yaml: '$ git rev-parse --short feature\n{{at}}',
        options: { at: ['7da10bd', '3f2f706'] } },
      { id: 'main', kind: 'Branch', name: 'main', icon: 'record', lang: 'Shell', x: 2, y: 2, fixed: true,
        yaml: '$ git rev-parse --short main\n{{at}}',
        options: { at: ['7da10bd', '3f2f706'] } },
      { id: 'det', kind: 'Detached HEAD', name: 'at v1.0', icon: 'terminal', lang: 'Shell', x: 1, y: 3, fixed: true,
        yaml: '# Fix a typo in the release v1.0.\n$ git switch --detach v1.0\nHEAD is now at 7da10bd Add greeting\n$ git commit -am "Fix typo"\n[detached HEAD 10d5d25] Fix typo\n# Keep the commit on hotfix, and stay on it:\n$ git {{keep}} hotfix',
        options: { keep: ['switch -c', 'branch', 'switch'] } },
      { id: 'hotfix', kind: 'Branch', name: 'hotfix', icon: 'record', lang: 'Shell', x: 2, y: 3,
        yaml: '# The new branch for the fix.\n$ git rev-parse --short hotfix\n10d5d25', options: {} },
    ],
    links: [
      { id: 'l_switch', from: 'term', to: 'feature', label: 'git switch -c',
        ok: 'git switch -c creates feature at 7da10bd and moves HEAD to it, so the commit moves feature to 3f2f706.',
        rules: [
          { uses: ['term.create'], test: not('term.create', 'branch'),
            why: 'git branch feature creates the name feature at 7da10bd and leaves HEAD on main, so the commit moves main to 3f2f706: git commit prints [main 3f2f706], and git branch -v shows feature still at 7da10bd. git switch -c creates the branch and moves HEAD to it in one step.',
            err: ['[main 3f2f706] Add farewell', '  feature 7da10bd Add greeting', '* hotfix  10d5d25 Fix typo', '  main    3f2f706 Add farewell'] },
          { uses: ['term.create'], test: not('term.create', 'switch'),
            why: 'git switch moves HEAD only to a branch that exists, and feature does not exist yet, so Git stops: fatal: invalid reference: feature. HEAD stays on main, and the commit moves main to 3f2f706. git switch -c creates the branch first.',
            err: ['fatal: invalid reference: feature', '[main 3f2f706] Add farewell'] },
          { uses: ['term.moved'], test: is('term.moved', 'feature'),
            why: (get) => (get('term.moved') === 'main'
              ? 'HEAD names feature now, so the commit moves feature, and git commit prints [feature 3f2f706]. main stays at 7da10bd.'
              : 'git commit prints the name of the branch it moved, here feature. It prints detached HEAD only when HEAD names no branch.') },
          { uses: ['feature.at'], test: is('feature.at', '3f2f706'),
            why: 'feature started at 7da10bd, where you stood. HEAD names feature, so the commit moved feature forward, and it now points at 3f2f706.' },
        ] },
      { id: 'l_main', from: 'main', to: 'feature', label: 'stays behind', kind: 'ref',
        ok: 'main still points at 7da10bd. 3f2f706 sits one commit ahead of it, on feature only.',
        rules: [
          { uses: ['main.at', 'term.create'], test: is('main.at', '7da10bd'),
            why: (get) => (created(get)
              ? 'After git switch -c feature, HEAD names feature, and a commit moves only the branch HEAD names. main stays at 7da10bd.'
              : 'With the first line as it is, HEAD stays on main and the commit does move main. Fix that line: once git switch -c feature moves HEAD to feature, the commit moves only feature, and main stays at 7da10bd.') },
        ] },
      { id: 'l_keep', from: 'det', to: 'hotfix', label: 'keep the commit',
        ok: 'git switch -c hotfix creates hotfix at 10d5d25 and moves HEAD onto it. The commit now has a branch.',
        rules: [
          { uses: ['det.keep'], test: not('det.keep', 'branch'),
            why: 'git branch hotfix creates hotfix at 10d5d25, so the commit is safe, but HEAD stays detached: git branch -v puts the star on (HEAD detached from v1.0), and your next commit belongs to no branch again. git switch -c creates the branch and moves HEAD onto it in one step.',
            err: ['* (HEAD detached from v1.0) 10d5d25 Fix typo', '  feature                   3f2f706 Add farewell', '  hotfix                    10d5d25 Fix typo', '  main                      7da10bd Add greeting'] },
          { uses: ['det.keep'], test: not('det.keep', 'switch'),
            why: 'No branch hotfix exists yet, so git switch stops: fatal: invalid reference: hotfix. HEAD stays detached and the commit belongs to no branch. Switch away now and Git warns that you are leaving 1 commit behind, not connected to any of your branches.',
            err: ['fatal: invalid reference: hotfix', '* (HEAD detached from v1.0) 10d5d25 Fix typo', '  feature                   3f2f706 Add farewell', '  main                      7da10bd Add greeting'] },
        ] },
    ],
    route: ['l_switch', 'l_main', 'l_keep'],
    solution: { 'term.create': 'switch -c', 'term.moved': 'feature', 'feature.at': '3f2f706', 'main.at': '7da10bd', 'det.keep': 'switch -c' },
    command: 'git {{term.create}} feature\ngit commit -am "Add farewell"\ngit switch --detach v1.0\ngit commit -am "Fix typo"\ngit {{det.keep}} hotfix\ngit branch -v',
    stdout: ['Switched to a new branch \'feature\'', '[feature 3f2f706] Add farewell', ' 1 file changed, 1 insertion(+)',
      'HEAD is now at 7da10bd Add greeting', '[detached HEAD 10d5d25] Fix typo', ' 1 file changed, 1 insertion(+), 1 deletion(-)',
      'Switched to a new branch \'hotfix\'', ...BRANCH_V_OK],
  },
  {
    key: 'remote',
    title: 'Share a Branch Through a Remote',
    goal: 'feature reaches origin with an upstream set, and you download a teammate\'s commit without changing your own branch.',
    story: 'A remote is another copy of the repository, usually on a server, and git clone names the one it copied from origin. Your clone keeps remote-tracking branches such as origin/feature: your last known copy of origin\'s branch, which only git fetch, git pull and git push move. An upstream links your branch feature to its branch on origin, so a plain git push, git pull or git status knows what to compare with.',
    facts: [`The team repository is ${URL}. You cloned it, so its name in your clone is origin. origin has only main so far.`,
      'Your branch feature holds one commit nobody else has, 3f2f706 Add farewell.',
      'After your first push, a teammate pushes 1dab72e Add README to feature on origin. You then commit 890792e Say goodbye twice on your feature and do not push it yet.',
      'git push takes the remote first and the branch second. -u records the upstream as it pushes, --force overwrites the remote branch even if that loses commits, and --dry-run shows what a push would send and sends nothing.',
      'Every branch is a ref, a full name under refs/. On origin, its branch feature is refs/heads/feature. In your clone, the remote-tracking branch origin/feature is refs/remotes/origin/feature.',
      'An upstream is two lines in .git/config: remote, the remote to talk to, and merge, the branch on that remote. git config get, in Git 2.46 and later, prints one setting.',
      'git fetch downloads new commits and moves your remote-tracking branches, and does not touch your own branches. git pull runs git fetch, then combines the upstream into your branch. git merge combines commits your clone already has.',
      'You have set no pull.rebase or pull.ff option, the settings that tell git pull how to combine two lines of history.'],
    success: 'origin has feature, git config get prints refs/heads/feature, and origin/feature moved to the teammate\'s 1dab72e while your feature kept 890792e. git status says the two have diverged: each has a commit the other lacks. A later stage combines them.',
    learn: [DOCS.git],
    verb: 'Run git push',
    output: 'git Output',
    zone: 'Your Laptop',
    parts: [
      { id: 'first', kind: 'Terminal', name: 'first push', lang: 'Shell', x: 1, y: 1, fixed: true,
        yaml: '# On feature. origin has no feature yet.\n$ git push {{flag}} {{remote}} feature',
        options: { flag: ['-u', '--dry-run', '--force'], remote: ['origin', 'upstream', 'main'] } },
      { id: 'config', kind: 'Config', name: '.git/config', icon: 'file', lang: 'Git Config', x: 1, y: 2,
        yaml: `# Written by git clone:\n[remote "origin"]\n\turl = ${URL}\n\tfetch = +refs/heads/*:refs/remotes/origin/*\n# Written when the upstream is set:\n[branch "feature"]\n\tremote = origin\n\tmerge = {{merge}}`,
        options: { merge: ['refs/heads/feature', 'refs/remotes/origin/feature', 'origin/feature'] } },
      { id: 'catchup', kind: 'Terminal', name: 'catch up', lang: 'Shell', x: 2, y: 1,
        yaml: '# Download the teammate\'s commit\n# without changing your feature:\n$ git {{get}}',
        options: { get: ['fetch', 'pull', 'merge'] } },
      { id: 'tracking', kind: 'Tracking Branch', name: 'origin/feature', icon: 'record', lang: 'Shell', x: 2, y: 2,
        yaml: '# Your clone\'s copy of origin\'s feature.\n$ git rev-parse --short origin/feature\n{{at}}',
        options: { at: ['3f2f706', '1dab72e', '890792e'] } },
      { id: 'origin', kind: 'Remote', name: 'origin', icon: 'server', lang: 'Text', x: 4, y: 1, fixed: true, outside: true,
        yaml: '# The team repository on git.example.com.\n# It holds main, and feature once you\n# push it.', options: {} },
      { id: 'mate', kind: 'User', name: 'teammate', lang: 'Shell', x: 5, y: 1, fixed: true, outside: true,
        yaml: '# In the teammate\'s clone, on feature:\n$ git commit -m "Add README"\n[feature 1dab72e] Add README\n$ git push', options: {} },
    ],
    links: [
      { id: 'l_push', from: 'first', to: 'origin', label: 'git push -u',
        ok: 'The push creates feature on origin, * [new branch] feature -> feature, and sets the upstream: branch \'feature\' set up to track \'origin/feature\'.',
        rules: [
          { uses: ['first.remote'], test: not('first.remote', 'upstream'),
            why: 'Your clone has no remote named upstream: git clone named the team repository origin. Git then reads upstream as a path, finds no repository there, and pushes nothing.',
            err: noRemote('upstream') },
          { uses: ['first.remote'], test: not('first.remote', 'main'),
            why: 'main is a branch, not a remote. The first word after the options names the remote, and git clone named it origin. Git reads main as a path, finds no repository there, and pushes nothing.',
            err: noRemote('main') },
          { uses: ['first.flag'], test: not('first.flag', '--dry-run'),
            why: '--dry-run prints what the push would do, * [new branch] feature -> feature, and sends nothing. origin still has no feature, no upstream is set, and git rev-parse finds no origin/feature: fatal: Needed a single revision.',
            err: [TO, ' * [new branch]      feature -> feature', 'fatal: Needed a single revision'] },
          { uses: ['first.flag'], test: not('first.flag', '--force'),
            why: 'The push creates feature on origin, but --force sets no upstream: the line branch \'feature\' set up to track \'origin/feature\' is missing, git config get prints nothing, and git status compares feature with nothing. A later plain git push stops with fatal: The current branch feature has no upstream branch. A new branch needs no force.',
            err: [TO, ' * [new branch]      feature -> feature', 'On branch feature', CLEAN] },
        ] },
      { id: 'l_up', from: 'first', to: 'config', label: 'sets upstream', kind: 'ref',
        ok: 'The upstream of feature is the branch refs/heads/feature on origin, which your clone tracks as origin/feature.',
        rules: [
          { uses: ['config.merge'], test: is('config.merge', 'refs/heads/feature'),
            why: (get) => `merge names the branch on the remote, as origin itself names it, so git push -u writes merge = refs/heads/feature. ${get('config.merge')} is ${get('config.merge') === 'origin/feature' ? 'the short name of your remote-tracking branch' : 'your remote-tracking branch'}, which origin does not have. With that line, git pull fetches and then stops: Your configuration specifies to merge with the ref '${get('config.merge')}' from the remote, but no such ref was fetched. git push refuses too, because the upstream does not match the name of your branch.` },
        ] },
      { id: 'l_mate', from: 'mate', to: 'origin', label: 'git push',
        ok: 'The teammate\'s push moves origin\'s feature to 1dab72e Add README, on top of your 3f2f706.', rules: [] },
      { id: 'l_fetch', from: 'origin', to: 'tracking', label: 'download', needs: ['catchup'],
        ok: 'git fetch prints 3f2f706..1dab72e feature -> origin/feature. Your feature is untouched.',
        rules: [
          { uses: ['catchup.get', 'first.flag', 'first.remote'], test: not('catchup.get', 'pull'),
            why: (get) => `${upstreamSet(get) ? '' : NO_UPSTREAM_YET}git pull fetches, which moves origin/feature to 1dab72e, and then tries to combine origin/feature with your feature. Each has a commit the other lacks, and with no pull.rebase or pull.ff option Git will not guess between a merge and a rebase, so it stops: fatal: Need to specify how to reconcile divergent branches. To download without touching your branch, use git fetch.`,
            err: [FROM, '   3f2f706..1dab72e  feature    -> origin/feature', ...RECONCILE] },
          { uses: ['catchup.get', 'first.flag', 'first.remote'], test: not('catchup.get', 'merge'),
            why: (get) => `${upstreamSet(get) ? '' : NO_UPSTREAM_YET}git merge with no branch name merges the upstream as your clone last saw it: origin/feature, still at 3f2f706, which your feature already contains. It prints Already up to date. and downloads nothing, because git merge never contacts origin. git fetch downloads.`,
            err: ['Already up to date.', '3f2f706'] },
          { uses: ['tracking.at', 'first.flag', 'first.remote'], test: is('tracking.at', '1dab72e'),
            why: (get) => `${pushed(get) ? '' : 'Once your first push creates feature on origin: '}${get('tracking.at') === '3f2f706'
              ? '3f2f706 is where your first push leaves origin/feature, and git fetch moves it to 1dab72e, the teammate\'s commit.'
              : '890792e is your own commit, and origin does not have it yet. origin/feature records only what origin\'s feature held at your last fetch or push.'}` },
        ] },
    ],
    route: ['l_push', 'l_up', 'l_mate', 'l_fetch'],
    solution: { 'first.flag': '-u', 'first.remote': 'origin', 'config.merge': 'refs/heads/feature', 'catchup.get': 'fetch', 'tracking.at': '1dab72e' },
    command: 'git push {{first.flag}} {{first.remote}} feature\ngit config get branch.feature.merge\ngit commit -am "Say goodbye twice"\ngit {{catchup.get}}\ngit rev-parse --short origin/feature\ngit status',
    stdout: [TO, ' * [new branch]      feature -> feature', 'branch \'feature\' set up to track \'origin/feature\'.',
      'refs/heads/feature',
      '[feature 890792e] Say goodbye twice', ' 1 file changed, 1 insertion(+)',
      FROM, '   3f2f706..1dab72e  feature    -> origin/feature',
      '1dab72e',
      'On branch feature', 'Your branch and \'origin/feature\' have diverged,', 'and have 1 and 1 different commits each, respectively.',
      '  (use "git pull" if you want to integrate the remote branch with yours)', '', CLEAN],
  },
  {
    key: 'merge',
    title: 'Merge a Branch and Resolve a Conflict',
    goal: 'docs and feature both land on main, and the conflict in app.py ends in a merge commit that keeps main\'s line.',
    story: 'git merge joins another branch into the one you are on. When your branch has gained no commits since the other started from it, Git only moves your branch name forward to the other\'s last commit: a fast-forward, with no new commit. When both sides have new commits, Git makes a merge commit, a commit with two parents. If both sides changed the same line, Git cannot pick one: it stops with a conflict, writes both versions into the file between marker lines, and waits for you to choose, stage the file and finish the merge.',
    facts: ['You are on main at f6abfa6 Say goodbye. docs started from that commit and adds one commit, 947e09a Add README.',
      'feature started from main\'s earlier commit e7ba26f Add greeting. Since then main changed the second line of app.py to print("goodbye"), and feature changed the same line to print("see you").',
      'The team agreed that main\'s line wins.',
      'In a conflicted file, the half after <<<<<<< is the side you are on, and the half before >>>>>>> is the side you merge in. Each marker line names its side: >>>>>>> names it as you typed it to git merge, and <<<<<<< names your side the way Git names where you are.',
      'You edit app.py and save it between git merge feature and git diff --check. git diff --check reports leftover conflict markers, and prints nothing when there are none.',
      'Merge made by the \'ort\' strategy. is what git merge prints when it makes a merge commit: ort is the name of Git\'s default merge strategy, the method it uses to combine two sides.',
      'git merge --abort throws away a merge in progress. git rebase --continue goes on with a rebase, which copies commits onto a new base; a later stage covers it.'],
    success: 'git log --graph shows c33307f Merge branch \'feature\' with two parents, docs\' 947e09a fast-forwarded into main below it, and git show HEAD:app.py prints main\'s print("goodbye").',
    learn: [DOCS.git],
    verb: 'Run git merge',
    output: 'git Output',
    zone: 'Your Laptop',
    parts: [
      { id: 'docs', kind: 'Terminal', name: 'merge docs', lang: 'Shell', x: 1, y: 1, fixed: true,
        yaml: '$ git merge docs\nUpdating f6abfa6..947e09a\n{{ffout}}\n README.md | 1 +',
        options: { ffout: ['Fast-forward', 'Merge made by the \'ort\' strategy.', 'Already up to date.'] } },
      { id: 'main', kind: 'Branch', name: 'main', icon: 'record', lang: 'Shell', x: 2, y: 1, fixed: true,
        yaml: '$ git log --oneline -1 main\n947e09a Add README', options: {} },
      { id: 'merge', kind: 'Terminal', name: 'merge feature', lang: 'Shell', x: 3, y: 1, fixed: true,
        yaml: '$ git merge feature\nAuto-merging app.py\nCONFLICT (content): Merge conflict in app.py\nAutomatic merge failed; fix conflicts and then commit the result.\n# Edit and save app.py, then:\n$ git diff --check\n$ git add app.py\n$ git {{finish}}',
        options: { finish: ['merge --continue', 'rebase --continue', 'merge --abort'] } },
      { id: 'file', kind: 'File', name: 'app.py', icon: 'file', lang: 'Python', x: 3, y: 2,
        yaml: '# app.py during the conflict:\nprint("hello")\n<<<<<<< {{ours}}\nprint("goodbye")\n=======\nprint("see you")\n>>>>>>> feature\n# What you save before git add:\n# {{keep}}',
        options: { ours: ['HEAD', 'main', 'feature'],
          keep: ['hello, then goodbye', 'the file as it is', 'hello, then see you'] } },
    ],
    links: [
      { id: 'l_ff', from: 'docs', to: 'main', label: 'fast-forward',
        ok: 'main had not moved since docs started, so git merge only moves main forward to 947e09a. No merge commit.',
        rules: [
          { uses: ['docs.ffout'], test: is('docs.ffout', 'Fast-forward'),
            why: (get) => (get('docs.ffout') === 'Already up to date.'
              ? 'Already up to date. means main already holds every commit of docs. Here docs has a commit main lacks, so Git moves main forward and prints Fast-forward.'
              : 'Git makes a merge commit only when both sides have new commits. main gained none since docs started from it, so Git just moves main forward and prints Fast-forward.') },
        ] },
      { id: 'l_conflict', from: 'merge', to: 'file', label: 'conflict', kind: 'ref',
        ok: 'The markers show both sides: HEAD, your main, after <<<<<<<, and feature before >>>>>>>. You keep main\'s line and remove the markers.',
        rules: [
          { uses: ['file.ours'], test: is('file.ours', 'HEAD'),
            why: (get) => (get('file.ours') === 'main'
              ? 'Git labels the side you are on HEAD, not by its branch name: the line reads <<<<<<< HEAD, and the half under it is what main had, print("goodbye").'
              : 'feature is the side you merge in, and Git names it on the closing line, >>>>>>> feature. The opening line names your own side, HEAD.') },
          { uses: ['file.keep', 'merge.finish'], test: not('file.keep', 'the file as it is'),
            why: (get) => `The markers are still in the file. git diff --check reports app.py:2: leftover conflict marker, and lines 4 and 6, but git add does not check: it marks the conflict resolved whatever the file holds, so the merge commit ${get('merge.finish') === 'merge --continue' ? 'records' : 'you finish will record'} the markers and app.py no longer runs. Remove the marker lines and keep one version.`,
            err: ['app.py:2: leftover conflict marker', 'app.py:4: leftover conflict marker', 'app.py:6: leftover conflict marker', 'print("hello")', '<<<<<<< HEAD', 'print("goodbye")', '=======', 'print("see you")', '>>>>>>> feature'] },
          { uses: ['file.keep'], test: is('file.keep', 'hello, then goodbye'),
            why: 'print("see you") is feature\'s line, the half before >>>>>>> feature. Git accepts either version, and git show HEAD:app.py prints the one you staged, but the team agreed that main\'s line wins: keep the half under <<<<<<< HEAD, print("goodbye").',
            err: ['print("hello")', 'print("see you")'] },
        ] },
      { id: 'l_finish', from: 'merge', to: 'main', label: 'merge commit', needs: ['file'],
        ok: 'git merge --continue records the merge commit, Merge branch \'feature\', with two parents.',
        rules: [
          { uses: ['merge.finish'], test: not('merge.finish', 'rebase --continue'),
            why: 'This is a merge, not a rebase, so git rebase --continue stops with fatal: no rebase in progress, and no merge commit is made: git status still says All conflicts fixed but you are still merging. Finish a merge with git merge --continue.',
            err: ['fatal: no rebase in progress', '* 947e09a Add README', '* f6abfa6 Say goodbye', '* e7ba26f Add greeting'] },
          { uses: ['merge.finish'], test: not('merge.finish', 'merge --abort'),
            why: 'git merge --abort throws the merge away, even after git add, and puts main back as it was before git merge feature: git log shows no merge commit, and feature is not merged. Finish a merge with git merge --continue.',
            err: ['* 947e09a Add README', '* f6abfa6 Say goodbye', '* e7ba26f Add greeting'] },
        ] },
    ],
    route: ['l_ff', 'l_conflict', 'l_finish'],
    solution: { 'docs.ffout': 'Fast-forward', 'merge.finish': 'merge --continue', 'file.ours': 'HEAD', 'file.keep': 'hello, then goodbye' },
    command: 'git merge docs\ngit merge feature\ngit diff --check\ngit add app.py\ngit {{merge.finish}}\ngit log --oneline --graph -5\ngit show HEAD:app.py',
    stdout: ['Updating f6abfa6..947e09a', 'Fast-forward', ' README.md | 1 +', ' 1 file changed, 1 insertion(+)', ' create mode 100644 README.md',
      'Auto-merging app.py', 'CONFLICT (content): Merge conflict in app.py', 'Automatic merge failed; fix conflicts and then commit the result.',
      '[main c33307f] Merge branch \'feature\'',
      '*   c33307f Merge branch \'feature\'', '|\\  ', '| * da4ad19 Say see you', '* | 947e09a Add README', '* | f6abfa6 Say goodbye', '|/  ', '* e7ba26f Add greeting',
      'print("hello")', 'print("goodbye")'],
  },
  {
    key: 'rebase',
    title: 'Rebase Only Commits Nobody Else Has',
    goal: 'Your unpushed commit lands on top of your teammate\'s on feature, your private branch report sits in a straight line on top of main, and the shared branch release keeps the commit your teammate pulled.',
    story: 'A rebase copies your commits onto a new base, one at a time, as new commits with new hashes, and moves your branch to the copies. History reads as one straight line, but the old commits are gone from your branch. That is safe only for commits nobody else has: anyone who pulled the old ones now holds a history that origin no longer has. A force push overwrites a branch on the remote even when that drops commits from it.',
    facts: ['feature is where stage 3 left it: your unpushed 890792e Say goodbye twice on one side, and the teammate\'s 1dab72e Add README, which you fetched, on the other. Your last git push was rejected: ! [rejected] feature -> feature (non-fast-forward).',
      'git pull --rebase fetches, then rebases only the commits you have not pushed onto the upstream. You have set no pull.rebase or pull.ff option.',
      '--force-with-lease force-pushes only if the remote branch is still where your last fetch saw it.',
      'report is your private branch. You pushed it to origin only as a backup, and nobody else uses it.',
      'release is shared: a teammate pulled it this morning and builds on it.',
      'After report and release started, main gained 2b74c66 Fix greeting typo.',
      'Push report the careful way: the push must fail if anyone pushed to report since your last fetch.'],
    success: 'origin\'s feature moved 1dab72e..2edbb80: your commit, copied on top of the teammate\'s. report replaced its backup as a forced update, and release got a merge commit and a plain push.',
    learn: [DOCS.git],
    verb: 'Run git push',
    output: 'git Output',
    zone: 'Your Laptop',
    parts: [
      { id: 'fix', kind: 'Terminal', name: 'feature', lang: 'Shell', x: 1, y: 1, fixed: true,
        yaml: '# On feature, after the rejected push:\n$ git {{fix}}\n$ git push',
        options: { fix: ['pull --rebase', 'pull', 'push --force', 'push --force-with-lease'] } },
      { id: 'report', kind: 'Terminal', name: 'private branch', lang: 'Shell', x: 1, y: 2,
        yaml: '$ git switch report\n$ git {{private}} main\n$ git push {{pushf}} origin report',
        options: { private: ['rebase', 'merge'], pushf: ['--force-with-lease', '--force', '-u'] } },
      { id: 'release', kind: 'Terminal', name: 'shared branch', lang: 'Shell', x: 1, y: 3,
        yaml: '$ git switch release\n$ git {{shared}} main\n$ git push origin release',
        options: { shared: ['merge', 'rebase'] } },
      { id: 'origin', kind: 'Remote', name: 'origin', icon: 'server', lang: 'Text', x: 4, y: 2, fixed: true, outside: true,
        yaml: `# ${URL}\n# Holds main, feature, report and release.`, options: {} },
      { id: 'mate', kind: 'User', name: 'teammate', lang: 'Text', x: 5, y: 2, fixed: true, outside: true,
        yaml: '# Pushed 1dab72e Add README to feature,\n# and pulled release this morning.', options: {} },
    ],
    links: [
      { id: 'l_fix', from: 'fix', to: 'origin', label: 'git push',
        ok: 'git pull --rebase copies your unpushed commit onto 1dab72e as 2edbb80, and the push is a fast-forward. Both commits are on origin.',
        rules: [
          { uses: ['fix.fix'], test: not('fix.fix', 'pull'),
            why: 'git pull has nothing new to fetch, then must combine your feature with origin/feature, and each has a commit the other lacks. With no pull.rebase or pull.ff option Git will not guess between a merge and a rebase, so it stops: fatal: Need to specify how to reconcile divergent branches. The next git push is rejected again.',
            err: [...RECONCILE, TO, ' ! [rejected]        feature -> feature (non-fast-forward)'] },
          { uses: ['fix.fix'], test: not('fix.fix', 'push --force'),
            why: 'The push replaces origin\'s feature with yours, + 1dab72e...890792e (forced update), and the teammate\'s commit 1dab72e Add README is gone from origin\'s feature. Git does not warn. Rebase your own commit onto theirs instead: git pull --rebase.',
            err: FORCED_FEATURE },
          { uses: ['fix.fix'], test: not('fix.fix', 'push --force-with-lease'),
            why: 'Your fetch already moved origin/feature to 1dab72e, so the lease matches and the push goes through as a forced update: the teammate\'s commit 1dab72e Add README is gone from origin\'s feature. --force-with-lease refuses only when origin holds commits you have not fetched. Adding --force-if-includes refuses here too, because origin/feature has a commit your branch does not include. Rebase your own commit onto theirs: git pull --rebase.',
            err: FORCED_FEATURE },
        ] },
      { id: 'l_private', from: 'report', to: 'origin', label: 'rebase and push',
        ok: 'report is copied on top of main as b8270e9, and --force-with-lease replaces the backup on origin because nobody else pushed to it.',
        rules: [
          { uses: ['report.private'], test: is('report.private', 'rebase'),
            why: 'git merge main makes a merge commit on report, Merge made by the \'ort\' strategy (ort is the name of Git\'s default way to merge), so report is no longer one straight line on top of main. On a branch only you use, git rebase main copies your commit onto main instead.',
            err: ['Merge made by the \'ort\' strategy.', ' app.py | 2 +-', ' 1 file changed, 1 insertion(+), 1 deletion(-)', TO, '   061ece8..7f436b2  report -> report'] },
          { uses: ['report.pushf'], test: not('report.pushf', '-u'),
            why: 'The rebase gave your commit a new hash, b8270e9, so origin\'s report, 061ece8, is no longer part of your branch, and a plain push would drop it: Git rejects it as non-fast-forward. A rewritten branch needs a force push, and -u only records the upstream.',
            err: rejected('report') },
          { uses: ['report.pushf'], test: not('report.pushf', '--force'),
            why: 'The push works and prints the same forced update, but --force replaces origin\'s report whatever it holds, even commits you never fetched. --force-with-lease makes the same push only if origin\'s report is still where your last fetch saw it.' },
        ] },
      { id: 'l_shared', from: 'release', to: 'origin', label: 'merge and push',
        ok: 'A merge adds one commit on top of what your teammate pulled, so the push is a plain fast-forward and their copy stays valid.',
        rules: [
          { uses: ['release.shared'], test: is('release.shared', 'merge'),
            why: 'git rebase main copies Prepare release as a new commit, 2c14413, so origin\'s release, 448c5c2, is no longer part of your branch, and git push is rejected as non-fast-forward. Forcing it would replace the commit your teammate pulled: their next git pull stops, because their release and origin\'s have diverged. Merge a shared branch.',
            err: rejected('release') },
        ] },
      { id: 'l_mate', from: 'mate', to: 'origin', label: 'pulled release', kind: 'ref',
        ok: 'The teammate\'s clone holds feature with 1dab72e and release at 448c5c2.', rules: [] },
    ],
    route: ['l_fix', 'l_private', 'l_shared'],
    solution: { 'fix.fix': 'pull --rebase', 'report.private': 'rebase', 'report.pushf': '--force-with-lease', 'release.shared': 'merge' },
    command: 'git {{fix.fix}}\ngit push\ngit switch report\ngit {{report.private}} main\ngit push {{report.pushf}} origin report\ngit switch release\ngit {{release.shared}} main\ngit push origin release\ngit log --oneline --graph -4',
    stdout: ['Successfully rebased and updated refs/heads/feature.', TO, '   1dab72e..2edbb80  feature -> feature',
      'Switched to branch \'report\'', 'Your branch is up to date with \'origin/report\'.',
      'Successfully rebased and updated refs/heads/report.', TO, ' + 061ece8...b8270e9 report -> report (forced update)',
      'Switched to branch \'release\'', 'Your branch is up to date with \'origin/release\'.',
      'Merge made by the \'ort\' strategy.', ' app.py | 2 +-', ' 1 file changed, 1 insertion(+), 1 deletion(-)',
      TO, '   448c5c2..334eaee  release -> release',
      '*   334eaee Merge branch \'main\' into release', '|\\  ', '| * 2b74c66 Fix greeting typo', '* | 448c5c2 Prepare release', '|/  ', '* 7da10bd Add greeting'],
  },
  {
    key: 'restore',
    title: 'Undo Edits in the Working Tree and the Index',
    goal: 'The unwanted edit to app.py is gone, and config.yml is out of the index with your edit still in the file.',
    story: 'Each place a change lives has its own undo, and git restore is the one for files. It copies a file from one place to another. You say which place it writes: --worktree, your files, which is the default, or --staged, the index. Git picks where it reads from: when it writes your files it copies the version in the index, and when it writes the index it copies the version in the last commit, the one HEAD points at.',
    facts: ['You edited app.py by mistake and did not stage it, so the index still holds the last commit\'s version.',
      'You also staged config.yml too early. It must leave the index, and your edit, port: 9090, must stay in the file.',
      'git reset --hard moves the current branch to a commit and resets every file to match it. git revert makes a new commit that undoes an earlier commit.',
      'The last commit, e890273 Add greeting, holds app.py with print("hello") and config.yml with port: 8080.'],
    success: 'app.py is back to print("hello"), and config.yml is out of the index with port: 9090 still in the file: git status lists only config.yml, under Changes not staged for commit.',
    learn: [DOCS.git],
    verb: 'Run git restore',
    output: 'git Output',
    zone: 'Your Laptop',
    parts: [
      { id: 'tree', kind: 'Working Tree', name: 'shop/', icon: 'disk', lang: 'Shell', x: 1, y: 1, fixed: true,
        yaml: '# app.py: an edit you do not want.\n$ git {{discard}} app.py',
        options: { discard: ['restore', 'restore --staged', 'reset --hard', 'revert'] } },
      { id: 'index', kind: 'Index', name: 'staging area', icon: 'file', lang: 'Shell', x: 2, y: 1,
        yaml: '# config.yml: staged too early.\n$ git restore {{unstage}} config.yml',
        options: { unstage: ['--staged', '--worktree', '--staged --worktree'] } },
      { id: 'status', kind: 'Terminal', name: 'check', lang: 'Shell', x: 3, y: 1,
        yaml: '$ git status\nOn branch main\n{{left}}\n        modified:   config.yml',
        options: { left: ['Changes not staged for commit:', 'Changes to be committed:', 'Untracked files:'] } },
      { id: 'repo', kind: 'Repository', name: 'HEAD', icon: 'repo', lang: 'Text', x: 2, y: 2, fixed: true,
        yaml: '# The last commit, e890273 Add greeting:\n#   app.py      print("hello")\n#   config.yml  port: 8080', options: {} },
    ],
    links: [
      { id: 'l_discard', from: 'index', to: 'tree', label: 'restores app.py',
        ok: 'git restore copies the index version of app.py over your file. The edit is gone.',
        rules: [
          { uses: ['tree.discard'], test: not('tree.discard', 'restore --staged'),
            why: 'git restore --staged writes the index, and app.py has nothing staged, so nothing changes: your edit stays, and git status still lists app.py under Changes not staged for commit. Without --staged, git restore writes your file from the index.',
            err: ['Changes not staged for commit:', '  (use "git add <file>..." to update what will be committed)', '  (use "git restore <file>..." to discard changes in working directory)', '\tmodified:   app.py', '\tmodified:   config.yml'] },
          { uses: ['tree.discard'], test: not('tree.discard', 'reset --hard'),
            why: 'git reset --hard moves the branch and resets every file at once, so it takes no file name: Git stops with fatal: Cannot do hard reset with paths. Your edit stays.',
            err: 'fatal: Cannot do hard reset with paths.' },
          { uses: ['tree.discard'], test: not('tree.discard', 'revert'),
            why: 'git revert undoes a commit, so it reads app.py as the name of a commit, finds none, and stops: fatal: bad revision \'app.py\'. Your edit stays.',
            err: 'fatal: bad revision \'app.py\'' },
        ] },
      { id: 'l_unstage', from: 'repo', to: 'index', label: 'restore --staged',
        ok: 'git restore --staged copies the last commit\'s config.yml into the index. Your edit stays in the file.',
        rules: [
          { uses: ['index.unstage'], test: not('index.unstage', '--worktree'),
            why: '--worktree writes your file from the index, and the index holds your staged edit, so nothing changes: config.yml stays staged, under Changes to be committed.',
            err: ['Changes to be committed:', '  (use "git restore --staged <file>..." to unstage)', '\tmodified:   config.yml'] },
          { uses: ['index.unstage'], test: not('index.unstage', '--staged --worktree'),
            why: 'With both, git restore writes the index and your file from the last commit: config.yml leaves the index, and your edit is gone from the file too, back to port: 8080. git status prints nothing to commit, working tree clean.',
            err: ['On branch main', CLEAN] },
        ] },
      { id: 'l_status', from: 'index', to: 'status', label: 'git status',
        ok: 'git status lists config.yml under Changes not staged for commit: changed in the file, not in the index.',
        rules: [
          { uses: ['status.left', 'index.unstage'], test: is('status.left', 'Changes not staged for commit:'),
            why: (get) => {
              if (get('index.unstage') !== '--staged') return 'Fix the git restore line for config.yml first. Once --staged takes config.yml out of the index and leaves your edit in the file, git status lists it under Changes not staged for commit.';
              return get('status.left') === 'Untracked files:'
                ? 'config.yml is tracked: the last commit holds it. Untracked files lists only new files Git does not track. Your edit is in the file and not in the index, so git status lists it under Changes not staged for commit.'
                : 'git restore --staged took config.yml out of the index, so it is not under Changes to be committed. Your edit is still in the file, so git status lists it under Changes not staged for commit.';
            } },
        ] },
    ],
    route: ['l_discard', 'l_unstage', 'l_status'],
    solution: { 'tree.discard': 'restore', 'index.unstage': '--staged', 'status.left': 'Changes not staged for commit:' },
    command: 'git {{tree.discard}} app.py\ngit restore {{index.unstage}} config.yml\ngit status',
    stdout: ['On branch main', 'Changes not staged for commit:', '  (use "git add <file>..." to update what will be committed)',
      '  (use "git restore <file>..." to discard changes in working directory)', '\tmodified:   config.yml', '',
      'no changes added to commit (use "git add" and/or "git commit -a")'],
  },
  {
    key: 'undo_commit',
    title: 'Undo a Commit With Revert or Reset',
    goal: 'The broken commit on the shared main is undone by a new commit your teammates can pull, and the last commit on your private branch exp is undone with its changes kept staged.',
    story: 'git revert undoes a commit by adding a new commit that does the opposite, so history only grows and a branch others have pulled stays valid. git reset moves the current branch to another commit, which drops the commits after it from the branch. That rewrites history, so keep it for commits nobody else has. Its mode says what happens to the changes in the dropped commits.',
    facts: ['main on origin ends with 3df2751 Break the greeting, and your teammates already pulled it.',
      'On your private branch exp, nothing is pushed. Its last commit, e12e2aa Try a new font, must go, with its changes kept staged so you can commit them again.',
      'HEAD~1 means the commit before the one HEAD points at. git revert takes the commit to undo; git reset takes the commit to move to.',
      'git reset --soft keeps the dropped changes staged in the index. --mixed, the default, keeps them in your files but not staged. --hard throws them away.',
      'git status --short prints one line per changed file. A letter in the first column means staged, in the second column changed but not staged: M  style.css is staged, and  M style.css is not.'],
    success: 'origin\'s main moved 3df2751..4f7c56a with Revert "Break the greeting", and on exp git status --short shows M  style.css: the change is staged, ready to commit again.',
    learn: [DOCS.git],
    verb: 'Run git push',
    output: 'git Output',
    zone: 'Your Laptop',
    parts: [
      { id: 'main', kind: 'Branch', name: 'main, shared', icon: 'record', lang: 'Shell', x: 1, y: 1, fixed: true,
        yaml: '$ git log --oneline -2\n3df2751 Break the greeting\n7f76948 Add greeting\n$ git {{undo}}\n$ git push',
        options: { undo: ['revert 3df2751', 'reset --hard HEAD~1', 'reset --hard 3df2751'] } },
      { id: 'exp', kind: 'Branch', name: 'exp, private', icon: 'record', lang: 'Shell', x: 1, y: 2,
        yaml: '$ git switch exp\n# Undo the last commit, keep it staged:\n$ git reset {{mode}} HEAD~1\n$ git status --short',
        options: { mode: ['--soft', '--mixed', '--hard'] } },
      { id: 'idx', kind: 'Index', name: 'staging area', icon: 'file', lang: 'Text', x: 2, y: 2, fixed: true,
        yaml: '# e12e2aa Try a new font changed\n# style.css. After the undo, that change\n# waits here, staged.', options: {} },
      { id: 'origin', kind: 'Remote', name: 'origin', icon: 'server', lang: 'Text', x: 4, y: 1, fixed: true, outside: true,
        yaml: `# ${URL}\n# Teammates fetch from here every day.`, options: {} },
    ],
    links: [
      { id: 'l_revert', from: 'main', to: 'origin', label: 'git push',
        ok: 'git revert adds 4f7c56a Revert "Break the greeting", and the push is a plain fast-forward: 3df2751..4f7c56a main -> main.',
        rules: [
          { uses: ['main.undo'], test: not('main.undo', 'reset --hard HEAD~1'),
            why: 'git reset moves your main back to 7f76948, on your laptop only. origin\'s main still has 3df2751, which yours no longer has, so git push is rejected as non-fast-forward. Forcing it would rewrite history your teammates already pulled. On a shared branch, git revert undoes the commit with a new one.',
            err: ['HEAD is now at 7f76948 Add greeting', ...rejected('main')] },
          { uses: ['main.undo'], test: not('main.undo', 'reset --hard 3df2751'),
            why: 'git reset moves main to the commit you name, and main already points at 3df2751, so nothing changes: HEAD is now at 3df2751 Break the greeting, and git push says Everything up-to-date. git revert takes the commit to undo; git reset takes the commit to move to.',
            err: ['HEAD is now at 3df2751 Break the greeting', 'Everything up-to-date'] },
        ] },
      { id: 'l_soft', from: 'exp', to: 'idx', label: 'keeps it staged', kind: 'ref',
        ok: 'git reset --soft moves exp back one commit, to 1d88b13, and leaves that commit\'s change staged in the index.',
        rules: [
          { uses: ['exp.mode'], test: not('exp.mode', '--mixed'),
            why: 'git reset --mixed keeps the change in your file but takes it out of the index: Git prints Unstaged changes after reset, and git status --short shows  M style.css, with the M in the second column. The change is no longer staged.',
            err: ['Unstaged changes after reset:', 'M\tstyle.css', ' M style.css'] },
          { uses: ['exp.mode'], test: not('exp.mode', '--hard'),
            why: 'git reset --hard throws the change away with the commit: HEAD is now at 1d88b13 Add style, the change is gone from the index and from your file, and git status --short prints nothing. No branch points at e12e2aa any more; the next stage shows how to find such a commit.',
            err: 'HEAD is now at 1d88b13 Add style' },
        ] },
    ],
    route: ['l_revert', 'l_soft'],
    solution: { 'main.undo': 'revert 3df2751', 'exp.mode': '--soft' },
    command: 'git {{main.undo}}\ngit push\ngit switch exp\ngit reset {{exp.mode}} HEAD~1\ngit status --short',
    stdout: ['[main 4f7c56a] Revert "Break the greeting"', ' Date: Tue Dec 1 09:05:00 2026 +0000', ' 1 file changed, 1 insertion(+), 1 deletion(-)',
      TO, '   3df2751..4f7c56a  main -> main', 'Switched to branch \'exp\'', 'M  style.css'],
  },
  {
    key: 'reflog',
    title: 'Bring Back Lost Commits With the Reflog',
    goal: 'The two commits that git reset --hard HEAD~2 threw away are back on export.',
    story: 'A commit that no branch points at is not gone yet. Git keeps a reflog, a record in your clone of every place HEAD has been: each commit, switch and reset adds an entry. git log follows parents back from where you are now, so it cannot show commits you reset away. git reflog can, and git reset --hard to an old entry moves the branch back there.',
    facts: ['On export, git reset --hard HEAD~2 just threw away two commits by mistake: HEAD is now at 55a8b2c Add export stub.',
      'Each reflog entry has a name: HEAD@{0} is where HEAD is now, HEAD@{1} where it was one move before, and so on. HEAD~1 is different: it means the parent of the commit HEAD points at.',
      'The reflog lives only in your clone. Git keeps entries for commits no branch reaches for 30 days by default (gc.reflogExpireUnreachable), then may delete them.'],
    success: 'HEAD is now at e960404 Export CSV, and git log shows Export CSV and Add export back on export, above Add export stub.',
    learn: [DOCS.git],
    verb: 'Run git reset',
    output: 'git Output',
    zone: 'Your Laptop',
    parts: [
      { id: 'term', kind: 'Terminal', name: 'export', lang: 'Shell', x: 1, y: 1, fixed: true,
        yaml: '# On export, right after the mistake.\n# Find where HEAD was before it:\n$ git {{look}} -3',
        options: { look: ['reflog', 'log --oneline'] } },
      { id: 'reflog', kind: 'Reflog', name: 'HEAD', icon: 'clock', lang: 'Text', x: 2, y: 1,
        yaml: `# The last three entries Git recorded\n# for HEAD, newest first:\n${REFLOG.join('\n')}`, options: {} },
      { id: 'export', kind: 'Branch', name: 'export', icon: 'record', lang: 'Shell', x: 2, y: 2,
        yaml: '# Bring back both lost commits:\n$ git reset --hard {{target}}\n$ git log --oneline -3',
        options: { target: ['HEAD@{1}', 'HEAD@{0}', 'HEAD@{2}', 'HEAD~1'] } },
    ],
    links: [
      { id: 'l_look', from: 'term', to: 'reflog', label: 'git reflog',
        ok: 'git reflog lists where HEAD has been: the reset, and before it the commit Export CSV.',
        rules: [
          { uses: ['term.look'], test: is('term.look', 'reflog'),
            why: 'git log follows parents back from where HEAD is now, 55a8b2c, so it lists only 55a8b2c Add export stub and 7f76948 Add greeting. The two lost commits are on no branch, and no parent leads to them. git reflog lists where HEAD has been, lost commits included.',
            err: ['55a8b2c Add export stub', '7f76948 Add greeting'] },
        ] },
      { id: 'l_reflog', from: 'export', to: 'reflog', label: 'HEAD@{1}', kind: 'ref',
        ok: 'HEAD@{1} is e960404, where HEAD was just before the mistake: HEAD is now at e960404 Export CSV, with Add export under it.',
        rules: [
          { uses: ['export.target'], test: not('export.target', 'HEAD@{0}'),
            why: 'HEAD@{0} is where HEAD is now, 55a8b2c, after the mistake, so the reset changes nothing: HEAD is now at 55a8b2c Add export stub. HEAD@{1} is where HEAD was just before the reset.',
            err: ['HEAD is now at 55a8b2c Add export stub', '55a8b2c Add export stub', '7f76948 Add greeting'] },
          { uses: ['export.target'], test: not('export.target', 'HEAD@{2}'),
            why: 'HEAD@{2} is df9362c Add export, one move too far back: Export CSV stays lost. HEAD@{1} is where HEAD was just before the reset.',
            err: ['HEAD is now at df9362c Add export', 'df9362c Add export', '55a8b2c Add export stub', '7f76948 Add greeting'] },
          { uses: ['export.target'], test: not('export.target', 'HEAD~1'),
            why: 'HEAD~1 is the parent of where HEAD is now, so export moves one more commit back, to 7f76948 Add greeting, and Add export stub is off the branch too. The reflog entry HEAD@{1} names where HEAD was before the reset.',
            err: ['HEAD is now at 7f76948 Add greeting', '7f76948 Add greeting'] },
        ] },
    ],
    route: ['l_look', 'l_reflog'],
    solution: { 'term.look': 'reflog', 'export.target': 'HEAD@{1}' },
    command: 'git {{term.look}} -3\ngit reset --hard {{export.target}}\ngit log --oneline -3',
    stdout: [...REFLOG, 'HEAD is now at e960404 Export CSV', 'e960404 Export CSV', 'df9362c Add export', '55a8b2c Add export stub'],
  },
  {
    key: 'secret',
    title: 'Keep a Token Out of the Remote',
    goal: 'The API token in .env never reaches origin, and .env stays on your laptop.',
    story: 'A commit holds every file that was staged when you made it, and git push sends every commit origin does not have yet. So a secret committed by mistake has to come out of that commit before you push; taking it out of the files after it is not enough. Once a secret reaches a remote, treat it as public.',
    facts: ['Your last commit, 0362bbe Add API client, is not pushed. It added client.py and .env, which holds an API token.',
      'Keep .env on your laptop: the app reads it. It must never reach origin.',
      'A name in .gitignore keeps an untracked file out of git add, but a file Git already tracks stays tracked.',
      'git rm removes a file from the index and from disk. --cached removes it from the index only. -n only prints what it would remove.',
      'git commit --amend replaces the last commit with a new one built from the index; --no-edit keeps its message. A plain git commit adds a new commit after it.',
      'git log origin/main -- .env lists every commit on origin\'s main that touched .env, and prints nothing when none did.',
      'To rotate a token is to have the service issue a new one and revoke the old, so the old value stops working. Anyone who fetched a pushed secret keeps a copy, and the server keeps a commit that a force push dropped until its garbage collection, the cleanup that deletes objects no branch or tag reaches, removes it.'],
    success: 'The amended commit 71361c5 holds client.py and .gitignore, not .env, and git log origin/main -- .env prints nothing: no commit on origin ever held the token. .env is still on your laptop.',
    learn: [DOCS.git, DOCS.secrets],
    verb: 'Run git push',
    output: 'git Output',
    zone: 'Your Laptop',
    parts: [
      { id: 'secret', kind: 'Terminal', name: 'token in .env', lang: 'Shell', x: 1, y: 1, fixed: true,
        yaml: '# The last commit added .env. Not pushed.\n$ git rm {{rm}} .env\n$ echo .env >> .gitignore\n$ git add .gitignore\n$ git commit {{commit}}\n$ git push\n$ git log --oneline origin/main -- .env',
        options: { rm: ['--cached', '-f', '-n'], commit: ['--amend --no-edit', '-m "Remove .env"'] } },
      { id: 'leak', kind: 'Key', name: 'a pushed token', lang: 'Text', x: 1, y: 2,
        yaml: '# Another day: a token reached origin.\n# Step 1:\n{{first}}\n# Step 2: clean the history.',
        options: { first: ['rotate the token', 'force-push a clean history', 'delete it in a new commit'] } },
      { id: 'origin', kind: 'Remote', name: 'origin', icon: 'server', lang: 'Text', x: 4, y: 1, fixed: true, outside: true,
        yaml: `# ${URL}\n# Teammates fetch from here every day.`, options: {} },
    ],
    links: [
      { id: 'l_secret', from: 'secret', to: 'origin', label: 'must not reach', kind: 'deny',
        ok: 'The amended commit has no .env, so git push sends no token. .env stays on your laptop, and .gitignore keeps it out from now on.',
        rules: [
          { uses: ['secret.rm'], test: not('secret.rm', '-n'),
            why: 'git rm -n is a dry run: it prints rm \'.env\' and removes nothing. .env stays tracked, because .gitignore does not untrack a file Git already tracks, so the commit you push still holds it: git log origin/main -- .env lists it, and origin has the token.',
            err: ['rm \'.env\'', '[main 9f16fbd] Add API client', ' Date: Tue Dec 1 09:02:00 2026 +0000', ' 3 files changed, 4 insertions(+)', ' create mode 100644 .env',
              ' create mode 100644 .gitignore', ' create mode 100644 client.py', TO, '   7f76948..9f16fbd  main -> main', '9f16fbd Add API client'] },
          { uses: ['secret.rm', 'secret.commit'], test: not('secret.rm', '-f'),
            why: (get) => `git rm -f takes .env out of the index and also deletes it from your laptop, so the app can no longer read its token. It prints the same rm '.env' as --cached, which takes the file out of the index only and leaves it on disk.${
              get('secret.commit') === '--amend --no-edit' ? '' : ' And a new commit leaves the token in the commit before it, so git push still sends it to origin.'}` },
          { uses: ['secret.commit'], test: is('secret.commit', '--amend --no-edit'),
            why: 'A new commit removes .env from now on, but the commit before it, 0362bbe, still holds the token, and git push sends both: git log origin/main -- .env lists 678c76f Remove .env and 0362bbe Add API client. --amend replaces the unpushed commit, so the token never leaves your laptop.',
            err: ['[main 678c76f] Remove .env', ' 2 files changed, 1 insertion(+), 1 deletion(-)', ' delete mode 100644 .env', ' create mode 100644 .gitignore',
              TO, '   7f76948..678c76f  main -> main', '678c76f Remove .env', '0362bbe Add API client'] },
        ] },
      { id: 'l_leak', from: 'leak', to: 'origin', label: 'rotate first',
        ok: 'The leaked token stops working before anyone can use it. Cleaning the history comes after.',
        rules: [
          { uses: ['leak.first'], test: is('leak.first', 'rotate the token'),
            why: (get) => (get('leak.first') === 'force-push a clean history'
              ? 'Everyone who fetched or cloned since the push already has the token, and a force push cannot take it back from them. The server also keeps the dropped commit until its garbage collection deletes it. Rotate the token first so the leaked value stops working, then clean the history.'
              : 'The old commit still holds the token, and everyone who fetched it has it. A new commit removes the file from now on and nothing more. Rotate the token first so the leaked value stops working.') },
        ] },
    ],
    route: ['l_secret', 'l_leak'],
    solution: { 'secret.rm': '--cached', 'secret.commit': '--amend --no-edit', 'leak.first': 'rotate the token' },
    command: 'git rm {{secret.rm}} .env\necho .env >> .gitignore\ngit add .gitignore\ngit commit {{secret.commit}}\ngit push\ngit log --oneline origin/main -- .env',
    stdout: ['rm \'.env\'', '[main 71361c5] Add API client', ' Date: Tue Dec 1 09:02:00 2026 +0000', ' 2 files changed, 3 insertions(+)',
      ' create mode 100644 .gitignore', ' create mode 100644 client.py', TO, '   7f76948..71361c5  main -> main'],
  },
];

// The pack the Builder pages read. Every file in this folder exports one.
export const PACK = {
  key: 'git',
  order: 19,
  title: 'Git Builder',
  blurb: 'Move a change from your editor to a shared remote, branch and merge it, and undo mistakes safely.',
  topics: ['git'],
  scenarios: SCENARIOS,
};
