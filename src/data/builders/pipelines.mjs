// The five Pipeline Builder stages tell one story about one repository, easy
// to hard. Sam's team keeps its web site in shop/web on a self-hosted Forgejo
// server. One workflow file grows stage by stage: a build job that runs on
// every push, a test job that gets the build's files, a release job that
// pushes an image to the registry, a scan that stops a vulnerable image
// before the push, and a signature that a deploy check verifies. Each stage
// keeps what the one before built, so the board grows into the whole
// pipeline: the laptop and the repository outside the fence on the left, the
// jobs, steps and secrets inside it, and the registry and the deploy check
// outside it on the right.
//
// Every `command`, `stdout` and `err` line was captured in a lab: Forgejo
// 17.0.4 serving git.example.com over HTTPS with a lab certificate authority,
// Forgejo runner 13.3.0 with one runner labelled docker, its jobs in Docker
// 29.10.2 (Docker in Docker) from a job image with node 24.24, git 2.47.3,
// GNU make 4.4.1, the Debian docker CLI 26.1.5, Trivy 0.77.0 (its database of 7 December 2026)
// and cosign v3.1.7. The laptop side ran git 2.56.1, curl, jq, actionlint
// 1.7.12 and cosign v3.1.7. Commit ids, digests and timings are from one run;
// an `err` holds the lines that show the mistake, not always every line.
// cosign verify writes its checks to stderr and its JSON to stdout, so the two
// can come out in either order; `stdout` shows the order most runs printed.
//
// Forgejo Actions reads the GitHub Actions workflow syntax, but three things
// differ from github.com and the stages teach the Forgejo behavior: the
// automatic token cannot push packages, the artifact actions are Forgejo's
// own copies, and keyless signing is not used (the signing key lives in a
// secret, and no public transparency log is involved).
//
// A part's config marks each value the player fills in as {{name}}. Forgejo
// expressions keep their spaces, ${{ github.sha }}, so they never read as a
// blank.

const HOST = 'git.example.com';
const IMAGE = `${HOST}/shop/web`;
const is = (ref, want) => (get) => get(ref) === want;
const not = (ref, bad) => (get) => get(ref) !== bad;
// A message that may start with a condition ("Once the login works, ...").
// Without one, its first word starts the sentence; a command keeps its case.
const lead = (prefix, text) => (prefix ? `${prefix}${text}` : /^(make|docker|cosign|git|actionlint|trivy)\b/.test(text) ? text : `${text[0].toUpperCase()}${text.slice(1)}`);
const DOCS = {
  pipe: { label: 'CI/CD Pipelines', href: '/docs/pipelines/' },
  factory: { label: 'Software Factory', href: '/docs/software_factory/' },
  harbor: { label: 'Harbor', href: '/docs/harbor/' },
  trivy: { label: 'Trivy', href: '/docs/trivy/' },
  sec: { label: 'Container Security', href: '/docs/container_security/' },
  cosign: { label: 'Cosign', href: '/docs/cosign/' },
};

// One place for every part on the shared board.
const AT = {
  laptop: { x: 1, y: 1, outside: true },
  repo: { x: 1, y: 2, outside: true },
  build: { x: 2, y: 1 },
  runner: { x: 2, y: 2 },
  test: { x: 3, y: 1 },
  store: { x: 3, y: 2 },
  scan: { x: 3, y: 3 },
  key: { x: 3, y: 4 },
  release: { x: 4, y: 1 },
  token: { x: 4, y: 2 },
  push: { x: 4, y: 3 },
  sign: { x: 4, y: 4 },
  registry: { x: 5, y: 1, outside: true },
  deploy: { x: 5, y: 3, outside: true },
  hotfix: { x: 5, y: 4, outside: true },
};

// ---------- Commands and what they print ----------

const PUSH = 'git push origin main';
const pushed = (range, ref = 'main') => [`To https://${HOST}/shop/web.git`, `   ${range}  ${ref} -> main`];
// The commit status of main, one line per job, from the Forgejo API.
const STATUS = String.raw`curl -sS https://git.example.com/api/v1/repos/shop/web/commits/main/status \
  | jq -r '.statuses[]? | "\(.context): \(.description)"'`;
// Whether the registry holds an image tagged with the commit id.
const PACKAGE = String.raw`curl -sS https://git.example.com/api/v1/packages/shop/container/web/$(git rev-parse HEAD) \
  | jq -r '.version // .message'`;
const job = (name, how) => `build / ${name} (push): ${how}`;
const OK = (s) => `Successful in ${s}s`;
const FAIL = (s) => `Failing after ${s}s`;
const NO_PACKAGE = 'package does not exist';

// ---------- Stage 1: the trigger ----------

const CHECKOUT = 'uses: actions/checkout@v7';
const MAKE = 'run: make build';

const REPO = (files) => ({ id: 'repo', kind: 'Repo', name: 'shop/web', lang: 'Files', ...AT.repo, fixed: true,
  yaml: `# shop/web on ${HOST}.\n# Default branch: main\n${files}`, options: {} });
const RUNNER = { id: 'runner', kind: 'Runner', name: 'runner-1', lang: 'Runner Labels', ...AT.runner, fixed: true,
  yaml: '# A self-hosted Forgejo runner. Each job\n# runs in a fresh container from the image\n# its label names.\nlabels: [docker]', options: {} };

// What happens once a push starts a run: true only when the branch filter matches.
const once = (get) => (get('build.branch') === 'main' ? '' : 'Once the branch filter matches, ');
const picked = (get) => (get('build.branch') === 'main' && get('build.runner') === 'docker' ? '' : 'Once runner-1 takes the job, ');

// ---------- Stage 2: two jobs and an artifact ----------

const BUILD_JOB = `build:
  runs-on: docker
  steps:
    - uses: actions/checkout@v7
    - run: make build
    - uses: forgejo/upload-artifact@v5
      with:
        name: {{name}}
        path: {{path}}`;

const TEST_JOB = `test:
  needs: {{needs}}
  runs-on: docker
  steps:
    - uses: actions/checkout@v7
    - uses: forgejo/download-artifact@v7
      with:
        name: {{name}}
        path: dist/
    - run: make test-dist`;

const LINT = 'actionlint -config-file .forgejo/actionlint.yaml .forgejo/workflows/build.yml';
const linted = (get) => (get('test.needs') === 'build' ? '' : 'Once actionlint passes and you push, ');
const downloadable = (get) => {
  const wait = [get('test.needs') === 'build' ? '' : 'actionlint passes', get('build.path') === 'dist/' ? '' : 'the upload finds dist/'].filter(Boolean);
  return wait.length ? `Once ${wait.join(' and ')}, ` : '';
};

// ---------- Stage 3: the registry push ----------

const RELEASE = `release:
  needs: test
  runs-on: docker
  env:
    IMAGE: {{image}}
  steps:
    - uses: actions/checkout@v7
    - uses: forgejo/download-artifact@v7
      with:
        name: web-dist
        path: dist/
    - name: Log in
      run: >
        echo "\${{ secrets.{{secret}} }}" |
        docker login ${HOST}
        -u sam --password-stdin
    - run: docker build -t "$IMAGE:\${{ github.sha }}" .
    - run: docker push "$IMAGE:\${{ github.sha }}"`;

const RELEASE_4 = `release:
  needs: test
  runs-on: docker
  env:
    IMAGE: {{image}}
  steps:
    - uses: actions/checkout@v7
    - uses: forgejo/download-artifact@v7
      with:
        name: web-dist
        path: dist/
    - name: Log in
      run: >
        echo "\${{ secrets.{{secret}} }}" |
        docker login ${HOST}
        -u sam --password-stdin
    - run: docker build -t "$IMAGE:\${{ github.sha }}" .
    # The Scan and Push steps follow.`;

const GIVEN_RELEASE = { image: IMAGE, secret: 'REGISTRY_TOKEN' };
const TOKEN_CARD = '# An access token sam made in Forgejo for\n# this job, saved as the repository\n# secret REGISTRY_TOKEN.\nscopes: {{scope}}';
const REGISTRY = { id: 'registry', kind: 'Registry', name: HOST, lang: 'Text', ...AT.registry, fixed: true,
  yaml: `# Forgejo's container registry, on the same\n# host as the repositories. Image names:\n# ${HOST}/<owner>/<name>\n# It already holds an older, clean image\n# tagged latest.`, options: {} };
// The three job lines from one run, with the seconds each took, then the package check.
const RELEASE_FAILS = (b, t, r) => [job('build', OK(b)), job('test', OK(t)), job('release', FAIL(r)), NO_PACKAGE];
// What the push does is true only once the login works.
const loggedIn = (get) => (get('release.secret') === 'REGISTRY_PASSWORD' ? 'Once the login works, ' : '');
// What a token's scope does is true only once the login uses that token and the name is right.
const scoped = (get) => (get('release.secret') === 'REGISTRY_TOKEN' && get('release.image') === IMAGE ? '' : 'Once the login step uses REGISTRY_TOKEN and the image name is right, ');

// ---------- Stage 4: the scan gate ----------

const SHA_REF = '"$IMAGE:${{ github.sha }}"';
const LATEST_REF = '"$IMAGE:latest"';
const SCAN = `- name: Scan
  run: >
    trivy image --severity {{severity}}
    --exit-code {{exit}}
    {{ref}}`;
const PUSH_STEP = `- name: Push
  if: {{cond}}
  run: docker push "$IMAGE:\${{ github.sha }}"`;
const STATUS_4 = String.raw`for c in a1 b2; do curl -sS \
  https://git.example.com/api/v1/repos/shop/web/commits/$(git rev-parse $c)/status \
  | jq -r '.statuses[]? | "\(.context): \(.description)"'; done`;
const PACKAGE_4 = String.raw`for c in a1 b2; do curl -sS \
  https://git.example.com/api/v1/packages/shop/container/web/$(git rev-parse $c) \
  | jq -r '.version // .message'; done`;
// Both runs go green: the scan let b2 through. These lines do not depend on
// the push step's if:, because a skipped push does not fail a job.
// The seconds each job took come from the run of that mistake.
const BOTH_GREEN = (a1test = 2) => [job('build', OK(2)), job('test', OK(a1test)), job('release', OK(2)),
  job('build', OK(2)), job('test', OK(2)), job('release', OK(2))];
// Where b2's image goes when the scan lets it through: the push step's if: decides.
const throughB2 = (get) => (get('push.cond') === 'failure()'
  ? 'No step fails, so failure() skips the push for both commits, and nothing reaches the registry: not even a1.'
  : 'The push step runs, and the image from b2 reaches the registry.');

// ---------- Stage 5: sign and verify ----------

const SIGN = `- name: Sign
  env:
    COSIGN_PRIVATE_KEY: \${{ secrets.COSIGN_PRIVATE_KEY }}
    COSIGN_PASSWORD: \${{ secrets.COSIGN_PASSWORD }}
  run: |
    REF=$(docker inspect "$IMAGE:\${{ github.sha }}" \\
      --format '{{index .RepoDigests 0}}')
    cosign sign --yes --key {{key}} \\
      --signing-config signing-config.json {{target}}`;
const DEPLOY = `# On sam's laptop, before each deploy. REF
# is the image about to deploy, by digest.
# HOTFIX is the image tagged hotfix.
KEY={{pub}}
cosign verify --key "$KEY" \\
  --rekor-threshold=0 "$REF"
cosign verify --key "$KEY" \\
  --rekor-threshold=0 "$HOTFIX"`;
const REF_5 = `${IMAGE}@sha256:6eb91844067fa5502447d51e8a938be204b9a117891b6ae204f50cf2507a0807`;
const HOTFIX_5 = `${IMAGE}@sha256:b3256aaa353190b35c8fa828301d52672a4c491c9e222e26534ab0956d821804`;
const SKIP_WARNING = 'WARNING: Skipping tlog verification is an insecure practice that lacks transparency and auditability verification for the signature.';
const NO_MATCH = 'no matching attestations: failed to verify signature: could not verify envelope: accepted signatures do not match threshold, Found: 0, Expected 1';
const UNSIGNED = [SKIP_WARNING, 'Error: no signatures found', 'error during command execution: no signatures found'];
const verified = (ref) => [SKIP_WARNING, '', `Verification for ${ref} --`,
  'The following checks were performed on each of these signatures:',
  '  - The cosign claims were validated',
  '  - Existence of the claims in the transparency log was verified offline',
  '  - The signatures were verified against the specified public key', '',
  `[{"critical":{"identity":{"docker-reference":"${ref}"},"image":{"docker-manifest-digest":"${ref.split('@')[1]}"},"type":"https://sigstore.dev/cosign/sign/v1"},"optional":{}}]`];
const signed = (get) => get('sign.key') === 'env://COSIGN_PRIVATE_KEY' && get('sign.target') !== LATEST_REF;

export const SCENARIOS = [
  {
    key: 'trigger',
    title: 'Run the Build on Every Push to Main',
    goal: 'A push to main starts a run that checks out the commit and builds it.',
    story: 'Your team keeps its web site in the repository shop/web on Forgejo, a self-hosted Git server with a built-in CI system, Forgejo Actions. A workflow is a YAML file in the repository that says what to run: its on: block names the events that start a run, such as a push. A run holds jobs, a job is a list of steps, and each job goes to a runner, a machine that takes jobs from Forgejo and runs their steps in order.',
    facts: [`shop/web lives on the Forgejo server ${HOST}. Its default branch is main, and you push your commit to main.`,
      'Forgejo Actions reads workflows from .forgejo/workflows/ in the GitHub Actions syntax. branches: under push: lists the branches whose pushes start a run.',
      'A job goes only to a runner that carries every label listed in its runs-on. A label is a name the runner was registered with.',
      'The repository uses one runner, runner-1. Nobody has registered another.',
      'Each job starts in a fresh container that holds no copy of the repository. make build reads the Makefile from the repository.',
      'The curl command asks the Forgejo API for the commit status of main: one line per job, updated as the run goes. Run it once the run has finished.'],
    success: 'The run goes green: runner-1 took the job, checked out your commit in a fresh container, and make build passed.',
    learn: [DOCS.pipe, DOCS.factory],
    verb: 'Push Commit',
    output: 'Terminal',
    zone: 'Pipeline',
    parts: [
      { id: 'laptop', kind: 'Laptop', name: 'sam\'s laptop', lang: 'Shell', ...AT.laptop, fixed: true,
        yaml: '# You commit the workflow and push it.\ngit push origin main', options: {} },
      REPO('.forgejo/workflows/build.yml\nMakefile\nDockerfile\nsrc/index.html'),
      { id: 'build', kind: 'Job', name: 'build', lang: 'Forgejo Actions', ...AT.build,
        yaml: '# .forgejo/workflows/build.yml\nname: build\non:\n  push:\n    branches: [{{branch}}]\njobs:\n  build:\n    runs-on: {{runner}}\n    steps:\n      - {{first}}\n      - {{second}}',
        options: { branch: ['main', 'master', 'develop'], runner: ['docker', 'ubuntu-latest', 'self-hosted'],
          first: [CHECKOUT, MAKE], second: [CHECKOUT, MAKE] } },
      RUNNER,
    ],
    links: [
      { id: 'l_push', from: 'laptop', to: 'repo', label: 'git push', ok: 'Your commit lands on main in shop/web.', rules: [] },
      { id: 'l_trigger', from: 'repo', to: 'build', label: 'on: push',
        ok: 'The push to main matches the branch filter, and Forgejo starts a run.',
        rules: [
          { uses: ['build.branch'], test: is('build.branch', 'main'),
            why: (get) => `The push goes to main, and the workflow runs only on pushes to ${get('build.branch')}. Forgejo reads the on: block of the commit you pushed, starts no run, and records no status, so the status check prints nothing after git push. A branch filter must name the branch you push to.`,
            err: pushed('29b7848..5c4702e') },
        ] },
      { id: 'l_pick', from: 'build', to: 'runner', label: 'runs-on',
        ok: 'runner-1 carries the label docker, so it takes the job.',
        rules: [
          { uses: ['build.runner', 'build.branch'], test: is('build.runner', 'docker'),
            why: (get) => `${lead(once(get), `the job asks for a runner labelled ${get('build.runner')}, and runner-1 carries only docker.`)} ${get('build.runner') === 'ubuntu-latest'
              ? 'ubuntu-latest is a label of the runners github.com hosts; a self-hosted runner carries only the labels it was registered with.'
              : 'Forgejo runners carry only the labels they were registered with, and runner-1 was not registered with self-hosted.'} The job stays Waiting to run, and Forgejo cancels it after 24 hours, its default ABANDONED_JOB_TIMEOUT.`,
            err: job('build', 'Waiting to run') },
        ] },
      { id: 'l_checkout', from: 'runner', to: 'repo', label: 'checkout', kind: 'ref', needs: ['build'],
        ok: 'The job checks out the commit first, then builds it.',
        rules: [
          { uses: ['build.first', 'build.branch', 'build.runner'], test: is('build.first', CHECKOUT),
            why: (get) => `${lead(picked(get), 'make build runs before any checkout, in a container with no Makefile.')} make finds no rule to make the target build, the step fails, and no later step runs. Check out the code first.`,
            err: job('build', FAIL(1)) },
          { uses: ['build.second', 'build.branch', 'build.runner'], test: is('build.second', MAKE),
            why: (get) => `${lead(picked(get), 'the job checks out the code twice and never runs make build.')} The run goes green, and nothing was built: a green run proves only that the steps you listed passed.` },
        ] },
    ],
    route: ['l_push', 'l_trigger', 'l_pick', 'l_checkout'],
    solution: { 'build.branch': 'main', 'build.runner': 'docker', 'build.first': CHECKOUT, 'build.second': MAKE },
    command: `${PUSH}\n${STATUS}`,
    stdout: [...pushed('3c82c01..584e23c'), job('build', OK(1))],
  },
  {
    key: 'artifacts',
    title: 'Hand the Build to the Test Job',
    goal: 'The test job tests the files the build job made in the same run.',
    story: 'You split the workflow into two jobs. Jobs in a run start at the same time, each in its own fresh container, and they share no files. needs: makes one job wait for another, and an artifact, a set of files a job uploads to Forgejo, carries files from one job to the next by name. Before you push, actionlint, a checker for workflow files, reads the file for mistakes.',
    facts: ['make build writes the built site to dist/.',
      'A teammate wrote the test job. It downloads the artifact named web-dist into dist/ and runs make test-dist.',
      'needs: names the job ids that must succeed first. build and test are job ids; checkout is an action a step uses.',
      'forgejo/upload-artifact and forgejo/download-artifact are Forgejo\'s copies of the GitHub artifact actions. actions/upload-artifact@v4 and later stop with GHESNotSupportedError on a server that is not github.com.',
      '.forgejo/actionlint.yaml tells actionlint that docker is a real runner label. actionlint prints nothing when the file is clean.'],
    success: 'actionlint finds nothing, and the run goes green: build uploads web-dist, test waits for it, downloads it into dist/ and passes.',
    learn: [DOCS.pipe],
    verb: 'Push Commit',
    output: 'Terminal',
    zone: 'Pipeline',
    parts: [
      { id: 'build', kind: 'Job', name: 'build', lang: 'Forgejo Actions', ...AT.build, yaml: BUILD_JOB,
        options: { name: ['web-dist', 'dist', 'artifact'], path: ['dist/', 'build/'] } },
      { id: 'store', kind: 'Artifact', icon: 'package', name: 'run artifacts', lang: 'Text', ...AT.store, fixed: true,
        yaml: '# Files a job uploads stay with the run.\n# A later job in the same run downloads\n# them by name.', options: {} },
      { id: 'test', kind: 'Job', name: 'test', lang: 'Forgejo Actions', ...AT.test, fixed: true, yaml: TEST_JOB,
        given: { name: 'web-dist' }, options: { needs: ['build', '[]', 'checkout'] } },
    ],
    links: [
      { id: 'l_order', from: 'build', to: 'test', label: 'needs',
        ok: 'The test job waits until the build job succeeds.',
        rules: [
          { uses: ['test.needs'], test: not('test.needs', '[]'),
            why: 'actionlint refuses an empty needs: list, and the command stops there. Pushed anyway, test would wait for nothing: it starts beside build and asks for web-dist before build has uploaded it. In the lab its download failed with Not Found, retried and found the artifact on a later try, so the run went green by luck; a slower build makes the same run fail. A run that passes on timing breaks later.',
            err: ['.forgejo/workflows/build.yml:16:12: "needs" section should not be empty [syntax-check]', '   |', '16 |     needs: []', '   |            ^~'] },
          { uses: ['test.needs'], test: not('test.needs', 'checkout'),
            why: 'needs: names a job id, and checkout is no job in this workflow. actionlint says so and the command stops there. Pushed anyway, Forgejo creates the run and fails every job, build too, at once and with no log.',
            err: ['.forgejo/workflows/build.yml:15:3: job "test" needs job "checkout" which does not exist in this workflow [job-needs]', '   |', '15 |   test:', '   |   ^~~~~'] },
        ] },
      { id: 'l_up', from: 'build', to: 'store', label: 'upload',
        ok: 'The build job uploads everything in dist/.',
        rules: [
          { uses: ['build.path', 'test.needs'], test: is('build.path', 'dist/'),
            why: (get) => `${lead(linted(get), 'make build writes the site to dist/, and nothing exists at build/.')} upload-artifact only warns in the job log: No files were found with the provided path: build/. No artifacts will be uploaded. The build job goes green. The test job finds no artifacts in the run at all: its download fails five times with Not Found and the job fails, 34 seconds in.`,
            err: [job('build', OK(2)), job('test', FAIL(34))] },
        ] },
      { id: 'l_down', from: 'test', to: 'store', label: 'download', kind: 'ref', needs: ['build'],
        ok: 'The test job downloads web-dist into dist/ and tests it.',
        rules: [
          { uses: ['build.name', 'test.name', 'build.path', 'test.needs'], test: (get) => get('build.name') === get('test.name'),
            why: (get) => `${lead(downloadable(get), `the build job uploads an artifact named ${get('build.name')}, and the test job asks for web-dist.`)} An artifact name is an exact string, so the download step fails with Unable to download artifact(s): Artifact not found for name: web-dist.`,
            err: [job('build', OK(2)), job('test', FAIL(2))] },
        ] },
    ],
    route: ['l_order', 'l_up', 'l_down'],
    solution: { 'build.name': 'web-dist', 'build.path': 'dist/', 'test.needs': 'build' },
    command: `${LINT}\n${PUSH}\n${STATUS}`,
    stdout: [...pushed('584e23c..ae1d632'), job('build', OK(2)), job('test', OK(2))],
  },
  {
    key: 'push',
    title: 'Push the Image to the Registry',
    goal: `Each push to main puts the image ${IMAGE} in the registry, tagged with the commit id.`,
    story: 'The pipeline now ships a container image, the packaged site a container runs. A release job runs after test: it logs in to the registry, a server that stores images, builds the image and pushes it. The image name says where the push goes, and the credential says whether the registry lets it in.',
    facts: [`Forgejo serves a container registry on ${HOST}. An image there is named ${HOST}/<owner>/<name>, and the owner of shop/web is the organization shop.`,
      'Docker reads the registry host from the start of an image name. A name with no host, such as shop/web, means Docker Hub.',
      'Forgejo gives each run an automatic token, GITHUB_TOKEN, which reads and writes the repository. Forgejo grants it no rights on packages, and images are packages.',
      'A secret is a value saved in the repository settings that a workflow reads as ${{ secrets.NAME }}, and Forgejo hides it in logs. The repository has one, REGISTRY_TOKEN. A secret that is not set reads as an empty string.',
      'A tag names an image after a colon. The release job tags each image with the commit id, github.sha.',
      'An access token carries scopes. Each scope grants read or write on one area, such as repository or package.',
      'The second curl asks the Forgejo API for the package version named after the commit id.'],
    success: `The run goes green, and ${IMAGE} is in the registry under the commit id.`,
    learn: [DOCS.pipe, DOCS.harbor],
    verb: 'Push Commit',
    output: 'Terminal',
    zone: 'Pipeline',
    parts: [
      { id: 'test', kind: 'Job', name: 'test', lang: 'Forgejo Actions', ...AT.test, fixed: true, yaml: TEST_JOB,
        given: { needs: 'build', name: 'web-dist' }, options: {} },
      { id: 'release', kind: 'Job', name: 'release', lang: 'Forgejo Actions', ...AT.release, yaml: RELEASE,
        options: { image: [IMAGE, 'shop/web', `${HOST}/web`], secret: ['REGISTRY_TOKEN', 'GITHUB_TOKEN', 'REGISTRY_PASSWORD'] } },
      { id: 'token', kind: 'Secret', icon: 'key', name: 'REGISTRY_TOKEN', lang: 'Text', ...AT.token, fixed: true,
        yaml: TOKEN_CARD, options: { scope: ['write:package', 'read:package', 'write:repository'] } },
      REGISTRY,
    ],
    links: [
      { id: 'l_after', from: 'test', to: 'release', label: 'needs', ok: 'The release job starts once test passes.', rules: [] },
      { id: 'l_token', from: 'release', to: 'token', label: 'password', kind: 'ref',
        ok: 'The login step reads the access token from REGISTRY_TOKEN.',
        rules: [
          { uses: ['release.secret', 'release.image'], test: not('release.secret', 'GITHUB_TOKEN'),
            why: (get) => `docker login takes the automatic token and prints Login Succeeded: a login only proves the token is valid. ${get('release.image') === IMAGE
              ? 'The push needs package rights, which Forgejo never gives that token, so the registry answers 401 Unauthorized and the push step fails.'
              : 'Once the image name points at this registry, the push needs package rights, which Forgejo never gives that token.'} No image reaches the registry.`,
            err: RELEASE_FAILS(2, 2, 3) },
          { uses: ['release.secret'], test: not('release.secret', 'REGISTRY_PASSWORD'),
            why: 'The repository has no secret named REGISTRY_PASSWORD, so the expression reads as an empty string, and docker login gets an empty password on its standard input. It stops with Error: Cannot perform an interactive login from a non TTY device, and the job fails at the login step.',
            err: RELEASE_FAILS(2, 2, 2) },
        ] },
      { id: 'l_push', from: 'release', to: 'registry', label: 'docker push', needs: ['token'],
        ok: 'The image name points at the registry, and the token may write packages.',
        rules: [
          { uses: ['release.image', 'release.secret'], test: not('release.image', 'shop/web'),
            why: (get) => `${lead(loggedIn(get), 'a name with no registry host means Docker Hub')}, so docker push sends docker.io/shop/web there. The runner holds no Docker Hub login, and Docker Hub refuses it: push access denied, repository does not exist or may require authorization. Write the registry host at the start of the name.`,
            err: RELEASE_FAILS(2, 2, 3) },
          { uses: ['release.image', 'release.secret'], test: not('release.image', `${HOST}/web`),
            why: (get) => `${lead(loggedIn(get), `${HOST}/web names an owner called web`)}, and no user or organization web exists on this server. The registry answers 404 Not Found, and the push fails. The path after the host is owner, then image: shop/web.`,
            err: RELEASE_FAILS(2, 3, 3) },
          { uses: ['token.scope', 'release.secret', 'release.image'], test: not('token.scope', 'read:package'),
            why: (get) => `${lead(scoped(get), 'docker login accepts the token')} and prints Login Succeeded, because the login only checks that the token is valid. The push needs write on packages, and read:package grants only read, so the registry answers 401 Unauthorized and the push fails.`,
            err: RELEASE_FAILS(4, 2, 2) },
          { uses: ['token.scope', 'release.secret', 'release.image'], test: not('token.scope', 'write:repository'),
            why: (get) => `${lead(scoped(get), 'docker login accepts the token')} and prints Login Succeeded, because the login only checks that the token is valid. write:repository covers code, not packages, so the registry answers 401 Unauthorized and the push fails. Give a token the narrowest scope that does the job: here write:package.`,
            err: RELEASE_FAILS(2, 2, 2) },
        ] },
    ],
    route: ['l_after', 'l_token', 'l_push'],
    solution: { 'release.image': IMAGE, 'release.secret': 'REGISTRY_TOKEN', 'token.scope': 'write:package' },
    command: `${PUSH}\n${STATUS}\n${PACKAGE}`,
    stdout: [...pushed('61ee4f9..6f84def'), job('build', OK(2)), job('test', OK(2)), job('release', OK(2)), '6f84def79e47d18ba6d582b8503ebdc7b487d517'],
  },
  {
    key: 'gate',
    title: 'Stop a Vulnerable Image Before the Registry',
    goal: 'A clean image reaches the registry. An image with a HIGH finding never does.',
    story: 'Two commits are ready on your laptop, on the branches a1 and b2. a1 adds the scan to the release job. b2 adds a JavaScript library with known vulnerabilities. Trivy, a vulnerability scanner, checks the image between the build and the push, and a failing scan must stop b2\'s image on the runner.',
    facts: ['The policy: no image with a HIGH or CRITICAL finding may reach the registry. A finding is a known vulnerability, a CVE, that Trivy reports for a package in the image, with a severity from LOW to CRITICAL.',
      'b2 adds ws 8.17.0, which has three HIGH findings and no CRITICAL one in the Trivy database of 7 December 2026. a1 has no findings.',
      'trivy image reports only the severities listed in --severity. --exit-code sets the code Trivy exits with when it reports a finding. The default is 0, and a step that exits 0 succeeds.',
      'A step runs only when every step before it succeeded, unless its if: says otherwise. always() runs it anyway. failure() runs it only when an earlier step failed.',
      'The build step tags the image with the commit id and keeps it in the runner\'s Docker. The registry\'s latest is an older, clean image.',
      'Forgejo cancels a run still going when a newer push to the same branch arrives, so push b2 once a1\'s run has finished.'],
    success: 'a1 passes the scan, and its image reaches the registry. b2 fails the scan on its HIGH findings, its push step is skipped, and the registry never sees it.',
    learn: [DOCS.trivy, DOCS.sec],
    verb: 'Push Two Commits',
    output: 'Terminal',
    zone: 'Pipeline',
    parts: [
      { id: 'release', kind: 'Job', name: 'release', lang: 'Forgejo Actions', ...AT.release, fixed: true, yaml: RELEASE_4, given: GIVEN_RELEASE, options: {} },
      { id: 'scan', kind: 'Scan Step', icon: 'shield', name: 'trivy', lang: 'Forgejo Actions', ...AT.scan, yaml: SCAN,
        options: { severity: ['HIGH,CRITICAL', 'CRITICAL', 'HIGH'], exit: ['1', '0'], ref: [SHA_REF, LATEST_REF] } },
      { id: 'push', kind: 'Push Step', icon: 'package', name: 'push', lang: 'Forgejo Actions', ...AT.push, yaml: PUSH_STEP,
        options: { cond: ['success()', 'always()', 'failure()'] } },
      REGISTRY,
    ],
    links: [
      { id: 'l_scan', from: 'release', to: 'scan', label: 'image',
        ok: 'Trivy scans the image this run just built.',
        rules: [
          { uses: ['scan.ref'], test: is('scan.ref', SHA_REF),
            why: 'This run tags its image with the commit id and never builds latest. Trivy finds no latest in the runner\'s Docker, fetches the older latest from the registry and scans that instead, so the image you just built is never checked and both runs go green.',
            err: BOTH_GREEN() },
        ] },
      { id: 'l_gate', from: 'scan', to: 'push', label: 'on pass',
        ok: 'The push step runs after a passing scan.',
        rules: [
          { uses: ['push.cond'], test: not('push.cond', 'failure()'),
            why: 'failure() runs the push only when an earlier step failed. a1 passes the scan, so its run goes green and its image is never pushed: the registry has no package for a1.',
            err: [job('build', OK(2)), job('test', OK(2)), job('release', OK(2)), NO_PACKAGE] },
        ] },
      { id: 'l_ship', from: 'push', to: 'registry', label: 'docker push', ok: 'The clean image from a1 reaches the registry.', rules: [] },
      { id: 'l_block', from: 'release', to: 'registry', label: 'must be blocked', kind: 'deny', needs: ['scan', 'push'],
        ok: 'The scan fails the job for b2, and its image never reaches the registry, as intended.',
        rules: [
          { uses: ['scan.ref', 'push.cond'], test: is('scan.ref', SHA_REF),
            why: (get) => `The scan checks the older latest, not the image b2 built, so the findings in b2 never fail it. ${throughB2(get)}`,
            err: BOTH_GREEN() },
          { uses: ['scan.exit', 'push.cond', 'scan.severity'], test: is('scan.exit', '1'),
            why: (get) => `With --exit-code 0, Trivy ${get('scan.severity') === 'CRITICAL' ? 'exits 0 whatever it finds' : 'prints b2\'s findings and exits 0'}, which counts as success, so the scan step passes for b2. ${throughB2(get)}`,
            err: BOTH_GREEN(4) },
          { uses: ['scan.severity', 'push.cond'], test: not('scan.severity', 'CRITICAL'),
            why: (get) => `The scan reports only CRITICAL findings, and b2's three are HIGH, so Trivy reports none and exits 0. ${throughB2(get)}`,
            err: BOTH_GREEN(3) },
          { uses: ['scan.severity', 'push.cond'], test: not('scan.severity', 'HIGH'),
            why: (get) => `The scan reports only HIGH findings. It fails the scan for b2${get('push.cond') === 'success()' ? ' and stops it' : ''}, and a later image with a CRITICAL finding would pass it. The policy names both severities, so list both.` },
          { uses: ['push.cond'], test: not('push.cond', 'always()'),
            why: 'always() runs the push even after the scan step fails. b2\'s run shows the release job failing, and its image is in the registry all the same: a red job does not mean nothing shipped.',
            err: [job('release', FAIL(2)), 'd085cb08dd77498807828b4b37403c245d8d3949'] },
          { uses: ['push.cond'], test: not('push.cond', 'failure()'),
            why: 'failure() runs the push exactly when the scan fails. b2\'s scan fails, so its image is pushed: the one image the scan meant to stop.',
            err: [job('release', FAIL(2)), '92e4094dbc707feaab2057dc0bf67245cd33b783'] },
        ] },
    ],
    route: ['l_scan', 'l_gate', 'l_ship'],
    solution: { 'scan.severity': 'HIGH,CRITICAL', 'scan.exit': '1', 'scan.ref': SHA_REF, 'push.cond': 'success()' },
    command: `git push origin a1:main\ngit push origin b2:main\n${STATUS_4}\n${PACKAGE_4}`,
    stdout: [...pushed('99a453c..df33dee', 'a1'), ...pushed('df33dee..7cef548', 'b2'),
      job('build', OK(2)), job('test', OK(2)), job('release', OK(2)),
      job('build', OK(2)), job('test', OK(2)), job('release', FAIL(2)),
      'df33dee89ec846b4ed713fea68b707d75a31bfa3', NO_PACKAGE],
  },
  {
    key: 'sign',
    title: 'Sign the Image and Check It Before Deploy',
    goal: 'The release job signs the image it pushed, and the deploy check accepts only images signed with the shop\'s key.',
    story: 'A signature proves which key signed an image. The release job signs the image it just pushed with the shop\'s private key, and before each deploy a check on your laptop verifies the signature with the matching public key. Someone with write access to the registry has also pushed an image tagged hotfix and signed it with a different key: the check must refuse it.',
    facts: ['cosign is a tool that signs container images and checks their signatures. It makes key pairs: the private half signs, the public half verifies. The shop\'s private key, cosign.key, lives only in the secret COSIGN_PRIVATE_KEY, with its password in COSIGN_PASSWORD. Its public half, cosign.pub, is committed in shop/web.',
      'cosign reads a key from an environment variable when --key names env://VARIABLE.',
      'tools.pub, on your laptop beside cosign.pub, is the public key of the tools team. The hotfix image was signed with its private half.',
      'A tag such as latest is a name anyone with write access can move to another image. A digest, sha256: and a hash, names exactly one image. REF in the sign step is the digest the push just made.',
      'This setup keeps no transparency log, a public record of signatures. signing-config.json lists no log, so cosign sign stores the signature in the registry only, and --rekor-threshold=0 tells cosign verify not to look for a log entry. cosign v3.1.7 warns about that on every verify, and its list of checks still says the log was verified offline.',
      'b2 was reverted: this commit removes ws again and adds the Sign step after the Push step.'],
    success: 'cosign verify passes for the image the release job signed and lists the checks it performed. The hotfix image fails the same check: no signature on it matches cosign.pub.',
    learn: [DOCS.cosign, DOCS.factory],
    verb: 'Verify Signature',
    output: 'Terminal',
    zone: 'Pipeline',
    parts: [
      { id: 'sign', kind: 'Sign Step', icon: 'lock', name: 'cosign sign', lang: 'Forgejo Actions', ...AT.sign, yaml: SIGN,
        options: { key: ['env://COSIGN_PRIVATE_KEY', 'cosign.pub', 'cosign.key'], target: ['"$REF"', SHA_REF, LATEST_REF] } },
      { id: 'key', kind: 'Secret', icon: 'key', name: 'COSIGN_PRIVATE_KEY', lang: 'Text', ...AT.key, fixed: true,
        yaml: '# The private half of the shop\'s key\n# pair, cosign.key, encrypted with the\n# password in COSIGN_PASSWORD. It is in\n# no file in the repository.', options: {} },
      REGISTRY,
      { id: 'deploy', kind: 'Terminal', name: 'deploy check', lang: 'Shell', ...AT.deploy, fixed: true, yaml: DEPLOY,
        options: { pub: ['cosign.pub', 'tools.pub'] } },
      { id: 'hotfix', kind: 'Image', name: 'web:hotfix', lang: 'Text', ...AT.hotfix, fixed: true,
        yaml: '# Pushed to the registry as\n# git.example.com/shop/web:hotfix and\n# signed with the tools team\'s private\n# key, not the shop\'s.', options: {} },
    ],
    links: [
      { id: 'l_key', from: 'sign', to: 'key', label: 'private key', kind: 'ref',
        ok: 'cosign reads the private key from COSIGN_PRIVATE_KEY and its password from COSIGN_PASSWORD.',
        rules: [
          { uses: ['sign.key'], test: is('sign.key', 'env://COSIGN_PRIVATE_KEY'),
            why: (get) => `${get('sign.key') === 'cosign.pub'
              ? 'cosign.pub is the public half, and a public key cannot sign: cosign sign stops with reading key: unsupported pem type: PUBLIC KEY.'
              : 'There is no file cosign.key in the repository, by design: the private key lives only in the secret. cosign sign stops with open cosign.key: no such file or directory.'} The release job fails after the push, so the image is in the registry unsigned, and the deploy check finds no signature on it.`,
            err: [job('release', FAIL(2)), ...UNSIGNED] },
        ] },
      { id: 'l_sign', from: 'sign', to: 'registry', label: 'signature',
        ok: 'cosign signs the exact digest the push made and stores the signature in the registry.',
        rules: [
          { uses: ['sign.target', 'sign.key'], test: not('sign.target', LATEST_REF),
            why: (get) => `This run never pushed latest. latest still points at the older image, so ${get('sign.key') === 'env://COSIGN_PRIVATE_KEY' ? 'cosign signs that one, and the image you just built stays unsigned' : 'once the key works, cosign would sign that one'}. The deploy check finds no signature on REF.`,
            err: UNSIGNED },
          { uses: ['sign.target', 'sign.key'], test: not('sign.target', SHA_REF),
            why: (get) => `cosign signs whatever the tag points at when it looks, and warns in the job log: Image reference git.example.com/shop/web:<commit id> uses a tag, not a digest, to identify the image to sign. ${get('sign.key') === 'env://COSIGN_PRIVATE_KEY' ? 'Here the tag had not moved, so the right image got signed' : 'Once the key works, the tag may still point at the image you pushed'}, but anyone with write access can move a tag between your push and your sign. Sign the digest the push made.` },
        ] },
      { id: 'l_verify', from: 'deploy', to: 'registry', label: 'cosign verify', needs: ['sign'],
        ok: 'The signature on REF checks out against cosign.pub.',
        rules: [
          { uses: ['deploy.pub', 'sign.key', 'sign.target'], test: is('deploy.pub', 'cosign.pub'),
            why: (get) => (signed(get)
              ? `REF was signed with the shop's key, and tools.pub is the tools team's. No signature on REF matches it, so cosign verify fails with ${NO_MATCH}. Meanwhile the hotfix image passes. Verify with the public half of the key your pipeline signs with.`
              : 'tools.pub is the tools team\'s key, and the hotfix image passes with it. REF carries no signature at all yet, so it fails with no signatures found. Verify with the public half of the key your pipeline signs with.'),
            err: [SKIP_WARNING, `Error: ${NO_MATCH}`, `error during command execution: ${NO_MATCH}`] },
        ] },
      { id: 'l_impostor', from: 'hotfix', to: 'deploy', label: 'must be refused', kind: 'deny',
        ok: 'No signature on the hotfix image matches cosign.pub, so the check refuses it, as intended.',
        rules: [
          { uses: ['deploy.pub'], test: is('deploy.pub', 'cosign.pub'),
            why: 'With tools.pub, the check trusts the tools team\'s key, so the hotfix image passes it. Anyone who holds that key can now ship as the shop.' },
        ] },
    ],
    route: ['l_key', 'l_sign', 'l_verify'],
    solution: { 'sign.key': 'env://COSIGN_PRIVATE_KEY', 'sign.target': '"$REF"', 'deploy.pub': 'cosign.pub' },
    command: `${PUSH}\n${STATUS}\nREF=${REF_5}\nHOTFIX=${HOTFIX_5}\nKEY={{deploy.pub}}\ncosign verify --key "$KEY" --rekor-threshold=0 "$REF"\ncosign verify --key "$KEY" --rekor-threshold=0 "$HOTFIX"`,
    stdout: [...pushed('7cef548..5c524cd'), job('build', OK(2)), job('test', OK(2)), job('release', OK(2)),
      ...verified(REF_5), SKIP_WARNING, `Error: ${NO_MATCH}`, `error during command execution: ${NO_MATCH}`],
  },
];

// The pack the Builder pages read. Every file in this folder exports one.
export const PACK = {
  key: 'pipelines',
  order: 10,
  title: 'Pipeline Builder',
  // The five stages grow one workflow in one repository: each keeps what the last one built.
  grows: true,
  blurb: 'Grow one pipeline from a push-triggered build to a scanned, signed image in a registry.',
  topics: ['pipelines', 'cosign', 'software_factory'],
  scenarios: SCENARIOS,
};
