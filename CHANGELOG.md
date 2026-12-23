# Changelog

Every edition of the Platform Field Manual, newest first. The site, the PDFs
and the EPUBs carry the edition number, so you can tell whether a copy you
downloaded is current.

Editions use semantic versioning, applied to a library:

- **Major** (2.0.0): a change that breaks links or habits, such as a manual
  renamed, merged or removed, or its address changed.
- **Minor** (1.1.0): new manuals or new sections.
- **Patch** (1.0.1): corrections, version updates inside a manual, and figure
  or layout fixes.

## [2.1.1] - 2026-12-23

This edition publishes 2.1.0. The site did not deploy from 2.1.0 because the Command Bible pages still named edition 2.0.0.

### Fixed

- The Command Bible and its five volumes name the current edition.

## [2.1.0] - 2026-12-23

This edition adds Builder Labs: 26 labs where you build a working system on a diagram, with a file editor and a terminal beside it. No manual moved. One address changed and still works: the Flash Cards list at `/flashcards/` now forwards to Games.

### Added

- Builder Labs. A lab is a short run of scenarios, easy to hard. You place the parts of a real system on a diagram, fill in the blanks in each file, and run the command. A line turns green when the two parts it joins agree, and red when they do not. The terminal shows the command and what it prints. There are 26 labs with 168 scenarios: a Kubernetes cluster, DNS, networks and subnets, container security, Helm, cryptography, access control, storage, GitOps, pipelines, observability, pull request review, Bash, Python, YAML, Terraform, Ansible, Git, containers, certificates, systemd services, SSH and secrets.
- Progress in a lab stays in your browser. A started lab shows one small square per scenario on its card, green when solved. Start Over on the Builder Labs page erases it after a second press.
- Search on every page. The pages outside the manuals have the same search key as the manual pages, and `/` opens it.
- One-Pagers, Games and Builder Labs keys on the home page. The keys are one size, and Star on GitHub is a red key above the title.
- A Home link in the menu on every page, and a breadcrumb under the logo that starts at Home.
- One-Pagers by category. The One-Pagers page lists the same categories as the Library, each opening its sheets, and a View All key opens every sheet A to Z at `/onepagers/all/`.
- Cool Resources, A to Z: one page that lists every pick by letter, opened by the View All key on the Cool Resources page.

### Changed

- One-pagers and flash cards look like paper: a cream sheet with fine grain, square corners, slightly uneven edges and a soft shadow, in light and dark mode. The printed PDF is unchanged.
- Every card you press takes the same paper color with dark ink in both themes. Manual covers and One-Pager previews are square with a shadow that deepens as they lift.
- Flash cards are part of Games. Select a topic and its flash cards sit beside its other games. The decks with no manual of their own, such as Kubernetes Terms, sit under the topic they belong to.
- All Manuals is no longer a link in the menu. The View All Manuals key on the Library page opens the shelf, which keeps its address, `/manuals/`.
- The Library page lists The Complete Field Manual as a card like the rest. Its page and the Command Bible page hold the downloads.
- The header is the same on every page: the same height, the same search key, and the links in the same place. It no longer shifts between a short page and a long one.
- GitHub and About sit at the right end of the menu, beside the language menu and the theme switch.
- The red tag under the logo is one width on every page, and Games and the CLI page open with the same title line as the other pages.
- The red keys under a cover no longer glow red.
- The home page logo drops the rings that turned behind it. Its stars pulse in the same places as the stars on the logo at the top of the other pages.

### Fixed

- Home page on a phone: the stars around the logo no longer run off both edges of the screen.
- Manuals: corrections in Secrets, Helm, Kyverno, cert-manager, Kubernetes and Flux found while building the labs.

## [2.0.0] - 2026-12-22

This edition adds three ways to learn each subject beside its manual: a one-page brief, a flash card deck and practice games. No manual moved and no address changed.

### Added

- One-Pagers. Each of the 139 subjects has a brief that fits one printed page: what the subject is, when to use it, its parts in a small diagram, the first commands where it has them, and the facts to remember. Read one on the site or download its PDF.
- Flash cards. Each subject has a deck. A card shows a name, you pick what it does from four answers, and the card turns to show the answer and two sentences of why. Stand-alone decks cover CNCF projects by logo, Kubernetes terms, Helm terms and the services of UDS.
- Practice games, one set per subject, 515 in all. Find the Fault shows a file with one wrong line. Put It in Order gives the steps of a procedure to arrange. Command Builder has you assemble a command from tiles. Incident Triage walks an incident one decision at a time. A subject has only the games that fit it.
- Easy to hard. Cards and games start with the basics. A round plays basic items first, and an Advanced Round key plays the rest.
- Learn More. After each answer, a key opens the section of the manual that the question comes from.
- A Games page where you select a topic and then a game, and a filter box on the All Manuals and One-Pagers shelves.

### Changed

- Buttons are keyboard keys: ivory caps with black lettering and a dim red backlight, in light and dark mode. The Read, PDF, EPUB and Manual keys under a cover are red.
- Every top page except Home and About opens with the logo, stars and a red tag that names the page. Book covers carry the starred logo.
- Page headers end in stars. The actions that sat at the right end of a header are keys in a row below it.
- On a phone, shelves show two covers in a row and every control is at least 44 pixels tall.

- Games, flash cards and one-pagers are in English. In every other language they open as the English page with the navigation translated and a note that says so.
- Every page names its official address and loads code, styles, images and fonts from this site only.
- The repository has a test suite that runs on every pull request: unit tests for the site's library code, tests that break each content rule and expect the checker to catch it, and browser tests that play the games, the flash cards and the main reading paths on a desktop and a phone.
- The name Platform Field Manual, PFM and the logo are reserved in `NOTICE`. The manuals and the code stay under their open licenses; a copy or a changed edition needs its own name. `SECURITY.md` lists the two official addresses and how to check a downloaded book.

- The PDFs and EPUBs moved from the site to each edition's GitHub release, where every file is signed. The site's PDF and EPUB keys link there. An old address under `platformfieldmanual.com/field-manuals/` that ends in `.pdf` or `.epub` no longer works.

### Fixed

- The etcd manual advertised `0.0.0.0` as a client address in one example. It now advertises the name clients dial.

## [1.15.0] - 2026-12-20

### Added

- Kubernetes Resource Types Field Manual. For each built-in resource type it gives the purpose, the nearest alternative, a working YAML example, the fields that matter and the `kubectl explain` command for the full reference.
- The start page has a Start Here button beside Open the Library and Download the CLI.

### Changed

- Every section heading names its subject as a statement. "What It Is" is now "Purpose and Scope" and "When It Breaks" is now "Failure Modes and Fixes" in every manual, and 186 other headings that read as questions are rewritten, for example "Where Tokens Live" to "Token Storage Locations". A saved link to a renamed section opens the manual at the top. Manual addresses do not change.
- `pfm` uses the new section names, and a search for "who am i" finds the identity commands.
- The start page opens with the logo. The demo video moves to the CLI page.
- Buttons are rectangles with one tight corner, in place of pills.
- Under each manual on a shelf, the words Read, PDF and EPUB replace the icons.
- The README header and buttons match the start page.

## [1.14.0] - 2026-12-20

### Added

- The Command Bible grows from 3,993 to 4,719 commands. Kubernetes goes from 30 to 248, Helm from 30 to 139, Docker from 134 to 232, Terraform and OpenTofu from 77 to 160, Python from 24 to 141 and Bash from 48 to 149. Each of the six manuals gains the sections those commands come from.
- `pfm` suggests commands in grey. As you type, the rest of a matching command from the library appears after the cursor, and Tab takes it. After a command runs, one grey line names the command to run next, and `ctrl+n` opens it for review. A suggestion only fills in text: `pfm` still asks for each blank and still asks you to confirm a destructive command. `:suggest off` turns suggestions off.
- The Command Bible and its five volumes have their own section in the library.

### Changed

- Dark mode uses a deep navy with off-white text and a warmer red, on the site, in `pfm`, on the book covers, in the diagrams and in the demo videos. Light mode keeps its colors.
- The PDF and EPUB manuals use the site's warm off-whites for code panels, table lines and small text, and the site's code colors, in place of cool greys and blues.
- Buttons are pills with an ink outline and a red offset shadow. Cards have three round corners and one tight corner, with a small icon beside the title.
- Under each manual on a shelf, icons replace the words Read, PDF and EPUB. Each icon keeps its name as a label and a tooltip.
- Shelf titles shorten "Command Bible Volume 1" to "Command Bible Vol 1" so that they fit on one line.
- Running text has slightly more space between letters.
- The turning book's still image and the `pfm` demo videos show the current logo and the current `pfm`.

### Fixed

- In `pfm`, a search for what is using a port finds the `lsof` and `ss` commands first again. The search ignored the word "using".

## [1.13.1] - 2026-12-20

### Fixed

- A browser that visited this address before the current site could keep showing old images, such as the old logo, on every visit except a forced reload. An earlier site at this address had installed a service worker that served images from its own cache. The site now publishes a small `/sw.js` that removes that worker and its caches on the next visit.

## [1.13.0] - 2026-12-19

### Added

- The Platform Build Checklist Field Manual lists what an organization needs to build an internal developer platform, on premises or off. It covers the questions to ask, the decisions to make first, what a proposal contains, what must be in hand before you build, the order to build in, and every part with its reason, common choices and the manual that covers it.
- The manual includes a section on environments, layers and promotion: which environments you need, how an application and the platform itself move between them, and how to split the platform into layers.

### Changed

- The site, the turning book and every manual cover use a new logo.
- The site header fits every language and takes less room on a phone. The logo sits in the same place on every page.
- The language picker matches the theme control and shows a short language code on a phone.
- Wide tables scroll sideways on a phone and keep a readable column width.
- The notice on a manual that is not translated is a neutral box. Commands and code are marked so that a browser's page translation leaves them alone.
- The CLI page gives the Mac install step as a short lead-in with a note.
- In `pfm`, the split shell shows which side has the keyboard, and the review screen shows the command and its directory more clearly.

### Fixed

- The `pfm` start screen keeps its columns apart in every language. Long names ran into their descriptions in nine languages.
- With color turned off, `pfm` shows the cursor in the search box, the command editor and the confirmation field.
- The language picker draws one focus ring.

## [1.12.0] - 2026-12-18

### Added

- On macOS and Linux, use `F2` or `Ctrl+G` to work in a shell while browsing the manual. On all platforms, `R` or `:run echo hello` opens a command for review and typed confirmation.
- The Commands list shows topics alongside commands on wide screens and in the preview on smaller screens.
- The website and CLI offer 65 language choices. German, Spanish, French, Hindi, Japanese and Portuguese have translated CLI guides. Additional languages share English articles with localized navigation.
- Use `pfm --lang ja` for Japanese menus and help. Press `L` to choose a language or run `pfm languages` for the codes. Search examples include `pfm --lang ja search ディスク容量不足`.

### Changed

- `pfm` has a shorter home screen, compact shortcuts and a clearer command review. Press `esc` while editing a search to restore it.
- Command blanks accept single values. Edits to the final command require typed confirmation. The command, directory and cautions must fit on screen before it can run.

### Fixed

- `pfm commands` and `pfm problems` rank their own matches. `--all` now prints results beyond the interactive limit.
- Tool installation warnings appear in plain text and in the terminal preview. Script installers in manuals and tool pages share the same caution checks. Scrolling past a selected command in a manual no longer leaves it selected for copying or running.
- The CLI build finds the Go license in Homebrew installations.

## [1.11.0] - 2026-12-18

The Command Bible is five volumes on the site, so each page is small enough
for a phone.

### Added

- Command Bible Volumes 1 to 5, on the Start Here shelf, each with its own PDF
  and EPUB: Clusters, Containers and Networks; Machines, Provisioning and
  Identity; Security, Delivery and Cloud; Data, Messaging and Observability;
  and Languages, the Shell and Practice.

### Changed

- The Command Bible page keeps its address and is now the way in: how to read
  an entry, a table of the volumes, every tool by volume, the commands to start
  with when something breaks, and the quick reference. The commands themselves
  moved to the volumes. With 3,993 commands on one page it had grown to 3.7 MB,
  large enough to crash a phone browser.
- The Command Bible PDF and EPUB still hold the whole book in one file.
- `pfm` is unchanged: it searches the same list of commands.

## [1.10.0] - 2026-12-18

The command list more than doubles, from 1,810 to 3,993 commands, each with
the reason to run it.

### Added

- 38 manuals gain commands taken from real work: bringing machines up,
  automating them, and testing a change before it ships. Each command has its
  own lead-in that says why you run it and what to expect.
- UDS, Zarf and Pepr: the everyday commands of each tool, and the checks to run
  on a cluster after a deploy.
- Git, pipelines, PR review and open source repos: more of the everyday Git and
  GitHub commands.
- SSH, networking, DNS, NetBird, WireGuard, Linux and systemd, edge hardware,
  bare metal hypervisors, out-of-band management and node hardening: the
  commands that get a machine on the network and keep it there.
- Ansible, Terraform, the automation layer and secrets: check, plan, apply and
  encrypt.
- Perl, `jq` and `yq`, shell, Bash and regular expressions: one-liners that
  search and change text.
- Azure CLI, AWS CLI, Google Cloud CLI, Docker, Podman, object storage, Go and
  Rust: more of each tool's everyday commands.
- Testing, platform triage and delivery discipline: how to prove a change
  works, with throwaway containers, spare ports, checksums and background jobs.
- Command Bible and `pfm`: 2,183 more commands, so `pfm` finds them offline.
- UDS: a note on the UDS Registry, which needs an account and a read token.

### Fixed

- Docker: the warning on `docker system prune` now names everything the
  command deletes.
- Networking and WireGuard: example addresses use the ranges reserved for
  documentation.

## [1.9.0] - 2026-12-17

The library becomes a terminal program, with five new manuals.

### Added

- `pfm`, the library as a terminal program, in `cli/`. It searches every manual
  and command offline, shows the manuals, copies or runs commands, prints JSON
  for scripts and agents, and uses the site's light and dark colors. It lists
  every "When It Breaks" entry in one place, and the Cool Resources a terminal
  can use, which it installs with the command that fits your computer. Each
  edition now carries it as a download for Mac, Linux and Windows.
- A pipeline for `pfm`: every change is tested and scanned for known
  vulnerabilities, and the finished files run on Mac, Linux and Windows before
  they are published. Each download is signed with where it came from.
- Licenses: Apache 2.0 for the code, and Creative Commons Attribution 4.0 for
  the manuals. `pfm licenses` prints the terms, with those of its libraries.
- A security policy, in `SECURITY.md`, and a private way to report a
  vulnerability, linked from the site's footer.
- A page for `pfm`, with the downloads, how to install it and a short video, and
  the PFM CLI Field Manual on the Start Here shelf.
- AWS CLI, Google Cloud CLI and Azure CLI Field Manuals, on the Cloud Providers
  shelf. Each covers one tool: install and pin it, sign in as a person, a
  workload or a pipeline without stored keys, keep accounts apart, find
  commands, shape output, script safely, and read its errors. Each has a figure
  of how one command becomes an API call.
- Command Bible: the everyday commands of the three cloud CLIs.
- Carvel Field Manual, on the App Definition and Delivery shelf: template with
  ytt, pin images with kbld, deploy with kapp, carry bundles across an airgap
  with imgpkg, vendor upstream files with vendir, and reconcile and publish
  packages with kapp-controller and kctrl. With a figure of the path from
  repository to cluster.
- Command Bible: the everyday Carvel commands.
- A 3D hardcover on the front page, warm white in light mode and slate in dark,
  with white pages. It loads after the page does, and a
  still image stands in without scripting or for readers who ask for reduced
  motion.

### Changed

- The front page is the book, four buttons and a video of `pfm`. The categories
  moved to their own Library page. Old links to them still work.
- The Complete Field Manual page lists every manual in reading order, with a PDF
  and an EPUB of each and of the full set. It used to hold all of them on one
  page, which was large enough to crash phone browsers. Old links still work.
- Buttons and cards across the site are shaped like keycaps that lift and
  press, with backlit icons on the cards. Keys are warm white in light mode and
  slate in dark.
- Notes, tips, cautions and dangers in the manuals match the rest of the site:
  neutral panels, with color only on the edge, icon and title.
- Code, diagrams, search and the side menu in the manuals use the site's colors.
  Code has four quiet tones instead of the default purple, teal and pink, and the
  light diagrams are warm instead of blue.
- Every page shares one white background in light mode, and the footer is one row.
- Every book cover uses the colors of the rotating book: warm white with near-black
  lettering, or slate with white lettering, and the site's red for the lines.
- Text is near black or white with a neutral gray for descriptions, in place of
  the old blue-gray.
- On tablet-size windows the header of a manual fits, so the theme switch is no
  longer cut off.
- The A to Z keys on the All Manuals page stay in view while you scroll, as one
  swipeable row on phones.
- The front page background is calmer: the moving glows are gone, and the icons
  drift at one slow speed and fade out around the book.
- Button hover color and the copy icon in light mode have better contrast.

## [1.8.0] - 2026-12-16

One new manual on the Start Here shelf.

### Added

- Command Bible Field Manual: the everyday commands from every manual in the
  library, with the prose taken out. Each command sits under a short label
  that says what it does, with placeholders such as `<pod>` for your own
  values and a warning before anything destructive. Shelves and tools follow
  the library's order, and inside each tool the commands sit under topics,
  such as Contexts and Namespaces or Troubleshooting, in the order you use the
  tool. Each tool links its full manual, and a When It Breaks
  section gives the first commands to run by symptom. A build script checks
  every command against the manual it came from, so the bible cannot teach a
  command its manual has dropped.
- The front page shows the Command Bible beside the Complete Field Manual, with
  links to read it online and to download the PDF or EPUB.

## [1.7.0] - 2026-12-15

One new manual on the Provisioning shelf.

### Added

- Cluster API Field Manual: run a fleet of Kubernetes clusters as Kubernetes
  objects through their whole life. A local lab with kind and the Docker
  provider builds a cluster from a ClusterClass, scales it, rolls a Kubernetes
  upgrade control plane first, and watches a MachineHealthCheck replace a
  stopped node. Then ClusterClass variables and patches for fleets, cluster
  definitions in Git, add-ons with ClusterResourceSet and the Helm add-on
  provider, provider upgrades with `clusterctl upgrade`, the bootstrap pivot
  with `clusterctl move`, backing up each cluster's certificate authorities,
  securing the management cluster, and disconnected installs with a local
  provider repository and image overrides. Production sections cover RKE2
  through Cluster API Provider RKE2 and bare metal through Metal3. With a
  diagram of the pivot, the providers and the build path.

### Changed

- Crossplane, Cluster Autoscaling, and Bare Metal and Hypervisors manuals:
  link to the Cluster API manual where they mention Cluster API.

## [1.6.0] - 2026-12-15

An accuracy and clarity pass over every manual, and a kubeconfig section in the
Kubernetes manual.

### Added

- Kubernetes Field Manual: set up and edit a kubeconfig. Keep a cluster's
  credentials in their own protected file, add or change clusters, users and
  contexts, choose and merge files with `KUBECONFIG`, and confirm what access a
  context grants before you use it.
- Software Factory Field Manual: People and the Culture, the team habits that
  keep a factory in use.

### Changed

- All 131 manuals: technical corrections checked against each project's own
  documentation and source. Examples include the scope of signing and
  verification guarantees in the Cosign and software factory guides,
  quorum-safe etcd probes, the Velero migration order (stop writes, back up,
  verify, restore, then move traffic), the Linux Hardening firewall, audit,
  boot and logging boundaries, and valid, runnable workflows in the Pipelines
  manual.
- Opinions that read as settled fact now read as reasoned advice with their
  limits named.
- Shorter openings, less repetition, and prerequisites placed before the
  commands that need them.
- Figures for SRE, Node Hardening, Secrets, Cryptography, Terraform, Need
  Kubernetes, nginx, CNCF Landscape, AWS, Backup and Recovery, Coding Agent
  Teams, Linux Hardening, Lula and Regex redrawn or relabeled to match the
  corrected text.

## [1.5.0] - 2026-12-14

A capstone pocket guide on the Start Here shelf.

### Added

- Software Factory Field Manual: the map of a standardized delivery platform.
  What a software factory is (the plant) versus a golden path (one product moving
  through it), the two planes (a build plane that makes a signed artifact, a run
  plane that delivers and watches it) with the promote-by-digest hand-off, and a
  table of every station with the technology that staffs it (source, CI, scan and
  SBOM, sign, registry, GitOps delivery, packaging, runtime, observability, policy,
  identity, compliance) linked to its own field manual. With a serpentine
  two-plane architecture diagram naming a technology at each station, and a
  build-it-one-station-at-a-time order.

## [1.4.0] - 2026-12-14

Two new pocket guides, each with a flow diagram.

### Added

- Coding Agent Teams Field Manual (AI shelf): run a coding agent as a gated
  delivery pipeline instead of a clever prompt. The four staged artifacts with
  human approval, review gates that cannot go stale (hash-keyed, logged bypass),
  the propose-dispose split between tools and the model, effort-based model
  routing that survives vendor churn, naming eval tiers and bounding a
  false-positive filter, pruning persona theater, and holding the agent team to
  the delivery rules it enforces on people. With a two-lane pipeline diagram.
- Delivery Discipline Field Manual (Delivery shelf): the baseline below which you
  are not doing continuous delivery, as two checkable lists, plus shipping each
  change with the test that catches its failure, and how to keep the rules honest
  on regulated and disconnected systems (break-glass, rollback as a data
  contract, production-like as a spectrum). With a one-path flow diagram.

## [1.3.0] - 2026-12-14

A hands-on lab added to the Cosign and Sigstore manual.

### Added

- Cosign and Sigstore Field Manual, "Lab: Keyless Sign and Verify in CI": a
  self-contained walkthrough that signs a real image with a CI identity and
  verifies it end to end, with only a GitHub account and cosign. It builds a
  throwaway image in GitHub Actions, signs the pushed digest keylessly, attaches
  SLSA provenance, then verifies the signature and the provenance by identity
  from a workstation, reads the source repository and commit out of the
  attestation, and proves the identity check rejects a wrong signer. It also
  shows the two snags people hit first: the missing `packages: write` default
  and committing from the wrong folder, with a `.gitignore` that blocks keys and
  bundles.

## [1.2.0] - 2026-12-14

One new manual on the Networking shelf.

### Added

- Sharing Data Across Unreliable Networks: 24 gotcha cards for sites that
  share data over slow, narrow or intermittent links, such as ships, mines,
  research stations, field crews and rural clinics. Each card gives the
  symptom, the cause, the fix and how to test for it. A lab with reusable
  `tc netem` profiles (satellite, cellular, narrow radio and scheduled
  outages) shows four of them failing and then fixed: reconnect storms,
  timeouts tuned for a local network, outage queues that fill the disk, and
  path MTU black holes.

## [1.1.0] - 2026-12-14

One new manual on the Observability shelf, and corrections to three manuals
found by reading the projects' source code.

### Added

- Tracing Across Brokers and Disconnected Sites: carrying trace context
  through Kafka, NATS, MQTT, AMQP and Zenoh messages, and running tracing at a
  site with a slow or broken link (tail sampling at the site, an attribute
  allowlist so payload stays at the site, and a disk queue that survives link
  outages), checked in a working lab.

### Fixed

- UDS: names the release that renamed UDS to the Unified Defense Stack; adds
  the UDS Portal and the optional Envoy Gateway component; describes bundle
  signing as the code does it (`uds create` signs the digest-pinned
  `uds-bundle.yaml`).
- Pepr: the Store sends batched writes every 4 seconds, not about every 5.
- Zarf: a first init in proxy registry mode also needs `--injector-image`;
  names the default registry NodePort, 31999.

## [1.0.0] - 2026-12-13

The first numbered edition: 126 field manuals in 17 categories, each readable
online, as a PDF and as an EPUB, plus the complete edition in one volume.

### Added

- Six manuals: Do You Need Kubernetes?, Platform Patterns and Anti-Patterns,
  Architecture Decisions: ADRs and Design Docs, and Systems Engineering for
  Platform Engineers on the Start Here shelf; Site Reliability Engineering on
  Observability and Analysis; How DNS Works on Networking.
- A figure in every manual that shows how the tool works, drawn on one grid in
  light and dark, with alt text and a caption. The PDFs and EPUBs include them.
- The edition number and build date under the title of every PDF and EPUB.
- A Changelog page with an RSS feed, a "last updated" line and an edit link on every
  manual, and a Sources Policy on the About page.

### Fixed

- Titled callouts such as "Fast answers" printed as raw text in the PDFs and
  EPUBs; they now print as callouts with a bold title.
