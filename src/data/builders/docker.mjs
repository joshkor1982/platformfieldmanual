// The nine Container Builder stages tell one story about one small app, notes,
// easy to hard. You build its image from the right build context, let it save
// when the container stops, push it so a server can run it, publish its port to
// your laptop only, keep its data in a volume, connect it to PostgreSQL over a
// network, run the pair with Compose, order the build so it caches and keeps the
// password file out, and ship it from a multi-stage build. Each stage keeps what
// the one before built, so the board grows into the whole stack: what you type
// and edit in column 1, the other machines and people in column 2, and the
// containers, volume and network on your laptop's Docker Engine inside the fence.
//
// Every `command`, `stdout` and `err` line was captured in a throwaway lab:
// Docker Engine 29.10.2 on Linux (the docker:dind image, arm64) with BuildKit
// through buildx 0.39.1 and Compose 5.8.1; a registry:3.1.4 container with a
// lab certificate standing in for registry.example.com; the official python
// 3.15 images (Python 3.15.3), pulled anonymously from Docker Hub as any build
// does; a second Docker Engine standing in for the server, reached through a
// Docker context over TCP where the story says SSH; curl 8.24.0; postgres:19;
// psycopg 3.3.10. app.py is a small stand-in written for the lab that behaves
// as the facts say. Container IDs, digests, layer IDs, cache refs and timings
// are from one run. An `err` holds the lines that show the mistake, not every
// line the commands print. Every option and every pair of wrong options was run.
// Builds whose output teaches (stages 1, 2 and 8) pass --progress=plain: without a
// terminal BuildKit prints exactly these lines anyway, and in a terminal it draws a
// live view that redraws in place, so only plain output matches on every screen.

const IMAGE = 'registry.example.com/shop/notes';
const PY = 'python';
const SLIM = `${PY}:3.15-slim`;
const FULL = `${PY}:3.15`;
const ALPINE = `${PY}:3.15-alpine`;
const is = (ref, want) => (get) => get(ref) === want;
const not = (ref, bad) => (get) => get(ref) !== bad;

const DOCS = {
  docker: { label: 'Docker', href: '/docs/docker/' },
  podman: { label: 'Podman', href: '/docs/podman/' },
  network: { label: 'Networking', href: '/docs/networking/' },
  db: { label: 'Databases', href: '/docs/databases/' },
  sec: { label: 'Container Security', href: '/docs/container_security/' },
};

// One place for every part on the shared board.
const AT = {
  term: { x: 1, y: 1, outside: true },
  df: { x: 1, y: 2, outside: true },
  ign: { x: 1, y: 3, outside: true },
  env: { x: 1, y: 4, outside: true },
  browser: { x: 2, y: 1, outside: true },
  peer: { x: 2, y: 2, outside: true },
  tool: { x: 2, y: 3, outside: true },
  registry: { x: 2, y: 4, outside: true },
  server: { x: 2, y: 5, outside: true },
  ctr: { x: 3, y: 1 },
  vol: { x: 4, y: 1 },
  image: { x: 5, y: 1 },
  network: { x: 3, y: 2 },
  db: { x: 4, y: 2 },
  app: { x: 3, y: 3 },
  dbsvc: { x: 4, y: 3 },
};
const ZONE = 'Laptop Docker Engine';

// The parts that recur. Each keeps its kind, name and place in every stage.
const termPart = (yaml, options = {}) => ({ id: 'term', kind: 'Terminal', name: 'notes folder', lang: 'Shell', ...AT.term, fixed: true, yaml, options });
const dfPart = (yaml, options = {}, fixed = false) => ({ id: 'df', kind: 'Dockerfile', name: 'notes', icon: 'file', lang: 'Dockerfile', ...AT.df, ...(fixed ? { fixed: true } : {}), yaml, options });
const ctrPart = (yaml, lang = 'Text', options = {}) => ({ id: 'ctr', kind: 'Container', name: 'notes', lang, ...AT.ctr, fixed: true, yaml, options });
const envPart = { id: 'env', kind: 'Secret File', name: '.env', icon: 'key', lang: 'env file', ...AT.env, fixed: true,
  yaml: '# Beside compose.yaml. Never in git,\n# never in an image.\nDB_PASSWORD=<the database password>', options: {} };

// ---------- Captured output ----------

// Stage 1: docker build --progress=plain, docker run -d, docker logs.
const OUT_1 = [
  "#0 building with \"default\" instance using docker driver",
  "",
  "#1 [internal] load build definition from Dockerfile",
  "#1 transferring dockerfile: 115B done",
  "#1 DONE 0.0s",
  "",
  "#2 [internal] load metadata for docker.io/library/python:3.15-slim",
  "#2 DONE 0.0s",
  "",
  "#3 [internal] load .dockerignore",
  "#3 transferring context: 2B done",
  "#3 DONE 0.0s",
  "",
  "#4 [internal] load build context",
  "#4 transferring context: 2.44kB done",
  "#4 DONE 0.0s",
  "",
  "#5 [1/3] FROM docker.io/library/python:3.15-slim@sha256:614f36057c9e5cc2d5e0f537d9e6986170e27bc010d05aefe969ab3e11da9f5f",
  "#5 resolve docker.io/library/python:3.15-slim@sha256:614f36057c9e5cc2d5e0f537d9e6986170e27bc010d05aefe969ab3e11da9f5f done",
  "#5 DONE 0.0s",
  "",
  "#6 [2/3] WORKDIR /app",
  "#6 DONE 0.0s",
  "",
  "#7 [3/3] COPY src/app.py .",
  "#7 DONE 0.0s",
  "",
  "#8 exporting to image",
  "#8 exporting layers 0.0s done",
  "#8 exporting manifest sha256:c5779f5aed154024ef68db4c26811706c3a6e80e3119ac5566023b91056fbbb6",
  "#8 exporting manifest sha256:c5779f5aed154024ef68db4c26811706c3a6e80e3119ac5566023b91056fbbb6 done",
  "#8 exporting config sha256:e1a45dc15e6a6e3cc586094c7783f3ae7d465ea6baf41341694afc4aa53a3343 done",
  "#8 exporting attestation manifest sha256:9eac39664da6b919cb04af97f6e01bc19805b5d84352e35e2be2c9710fab0a15 done",
  "#8 exporting manifest list sha256:95b408fe2facb87a0eea85e5916dab00b3c3d5ba2b818afdb819fbf9ed1c725d done",
  "#8 naming to registry.example.com/shop/notes:1.0 done",
  "#8 unpacking to registry.example.com/shop/notes:1.0 done",
  "#8 DONE 0.1s",
  "bcf5d0a177b6c166b462f598bf019e5d55a3a2ea14fc5df6c6b47f62e6376ed7",
  "Listening on 127.0.0.1:8000",
];
// Stage 2: the same build, now cached, then run, stop and logs.
const OUT_2 = [
  "#0 building with \"default\" instance using docker driver",
  "",
  "#1 [internal] load build definition from Dockerfile",
  "#1 transferring dockerfile: 115B done",
  "#1 DONE 0.0s",
  "",
  "#2 [internal] load metadata for docker.io/library/python:3.15-slim",
  "#2 DONE 0.0s",
  "",
  "#3 [internal] load .dockerignore",
  "#3 transferring context: 2B done",
  "#3 DONE 0.0s",
  "",
  "#4 [internal] load build context",
  "#4 transferring context: 55B done",
  "#4 DONE 0.0s",
  "",
  "#5 [1/3] FROM docker.io/library/python:3.15-slim@sha256:614f36057c9e5cc2d5e0f537d9e6986170e27bc010d05aefe969ab3e11da9f5f",
  "#5 resolve docker.io/library/python:3.15-slim@sha256:614f36057c9e5cc2d5e0f537d9e6986170e27bc010d05aefe969ab3e11da9f5f done",
  "#5 DONE 0.0s",
  "",
  "#6 [2/3] WORKDIR /app",
  "#6 CACHED",
  "",
  "#7 [3/3] COPY src/app.py .",
  "#7 CACHED",
  "",
  "#8 exporting to image",
  "#8 exporting layers done",
  "#8 exporting manifest sha256:c5779f5aed154024ef68db4c26811706c3a6e80e3119ac5566023b91056fbbb6 done",
  "#8 exporting config sha256:e1a45dc15e6a6e3cc586094c7783f3ae7d465ea6baf41341694afc4aa53a3343 done",
  "#8 exporting attestation manifest sha256:6587ef12debc5aa49e5e686c3ed8180bc7806e772fbe6fc89d98a94d7a26ad0f done",
  "#8 exporting manifest list sha256:fdcab83f9260b298c79841ef3db3aaeea4efe6ddd3feb3da32439fec4e17623c done",
  "#8 naming to registry.example.com/shop/notes:1.0 done",
  "#8 unpacking to registry.example.com/shop/notes:1.0 done",
  "#8 DONE 0.0s",
  "1160a63fa1a84110b5c863c5540050470e34e0895139413fb3dc8bf8914085cb",
  "notes",
  "Listening on 127.0.0.1:8000",
  "Saved notes: 0",
];
const OUT_3 = [
  "The push refers to repository [registry.example.com/shop/notes]",
  "3037761daf85: Pushed",
  "b827393f2e03: Pushed",
  "17169cd44b1e: Pushed",
  "79487fa67d46: Pushed",
  "9ecb652be573: Pushed",
  "44136fa355b3: Pushed",
  "b7fca2edb9dc: Pushed",
  "f3aaf0a033ee: Pushed",
  "1.0: digest: sha256:fdcab83f9260b298c79841ef3db3aaeea4efe6ddd3feb3da32439fec4e17623c size: 856",
  "Unable to find image 'registry.example.com/shop/notes:1.0' locally",
  "1.0: Pulling from shop/notes",
  "b827393f2e03: Pulling fs layer",
  "9ecb652be573: Pulling fs layer",
  "17169cd44b1e: Pulling fs layer",
  "b7fca2edb9dc: Pulling fs layer",
  "f3aaf0a033ee: Pulling fs layer",
  "3037761daf85: Pulling fs layer",
  "f3aaf0a033ee: Already exists",
  "3037761daf85: Download complete",
  "79487fa67d46: Download complete",
  "44136fa355b3: Download complete",
  "b827393f2e03: Download complete",
  "9ecb652be573: Already exists",
  "17169cd44b1e: Already exists",
  "b7fca2edb9dc: Already exists",
  "3037761daf85: Pull complete",
  "b827393f2e03: Pull complete",
  "Digest: sha256:fdcab83f9260b298c79841ef3db3aaeea4efe6ddd3feb3da32439fec4e17623c",
  "Status: Downloaded newer image for registry.example.com/shop/notes:1.0",
  "d25fee8a712c9784e1d5094530f6f52e2ffac1d62af2d26cafeac4c9e5e1fa04",
  "Listening on 127.0.0.1:8000",
];
const OUT_4 = [
  "sha256:0c08c2dbf4760fd433911ab50b2a59de7509ae2be9d8feab599f6a7ebf77ce20",
  "8f5794e68d52f5f5c239528f60dcf5f753231d7464e22ebb5987ee29ec173917",
  "notes: 0",
];
const OUT_5 = [
  "notes-data",
  "d675f2337be23e13b207beea6686a94dda198e56d24e1a234be0a9d0d4ca5cd7",
  "notes: 1",
  "notes",
  "notes",
  "e9845f8138de27d8f587c9cdc40dc0f622dff54e9e3771f8144c3c48e9c9ad24",
  "notes: 1",
  "note 1",
];
const OUT_6 = [
  "4907333cdcda8ed9f23be291067eb7ae12d7c64b1cabd6b4dc8ac06f78db0e6c",
  "a2337393641958202272bb89b08112eb86b0bcca729a4805a15afe2e1f09966c",
  "6058f9442109c24eac6a199c9edac3743a4fd13ce79f6dd942e7ab6239e2f952",
  "Connected to PostgreSQL at db:5432",
  "Listening on 0.0.0.0:8000",
];
const OUT_7 = [
  " Network notes_default Creating ",
  " Volume notes_notes-pg Creating ",
  " Volume notes_notes-pg Created ",
  " Network notes_default Created ",
  " Container notes-db-1 Creating ",
  " Container notes-db-1 Created ",
  " Container notes-app-1 Creating ",
  " Container notes-app-1 Created ",
  " Container notes-db-1 Starting ",
  " Container notes-db-1 Started ",
  " Container notes-db-1 Waiting ",
  " Container notes-db-1 Healthy ",
  " Container notes-app-1 Starting ",
  " Container notes-app-1 Started ",
  "app-1  | Connected to PostgreSQL at db:5432",
  "app-1  | Listening on 0.0.0.0:8000",
];
const OUT_8 = [
  "#0 building with \"default\" instance using docker driver",
  "",
  "#1 [internal] load build definition from Dockerfile",
  "#1 transferring dockerfile: 243B done",
  "#1 DONE 0.0s",
  "",
  "#2 [internal] load metadata for docker.io/library/python:3.15-slim",
  "#2 DONE 0.0s",
  "",
  "#3 [internal] load .dockerignore",
  "#3 transferring context: 62B done",
  "#3 DONE 0.0s",
  "",
  "#4 [internal] load build context",
  "#4 transferring context: 2.57kB done",
  "#4 DONE 0.0s",
  "",
  "#5 [1/6] FROM docker.io/library/python:3.15-slim@sha256:614f36057c9e5cc2d5e0f537d9e6986170e27bc010d05aefe969ab3e11da9f5f",
  "#5 resolve docker.io/library/python:3.15-slim@sha256:614f36057c9e5cc2d5e0f537d9e6986170e27bc010d05aefe969ab3e11da9f5f done",
  "#5 DONE 0.0s",
  "",
  "#6 [4/6] COPY requirements.txt .",
  "#6 CACHED",
  "",
  "#7 [3/6] WORKDIR /app",
  "#7 CACHED",
  "",
  "#8 [2/6] RUN useradd --uid 10001 app",
  "#8 CACHED",
  "",
  "#9 [5/6] RUN pip install --no-cache-dir -r requirements.txt",
  "#9 CACHED",
  "",
  "#10 [6/6] COPY . .",
  "#10 DONE 0.0s",
  "",
  "#11 exporting to image",
  "#11 exporting layers 0.0s done",
  "#11 exporting manifest sha256:08d9c5825b3a94c61a525895cc2da4a8b710da1b646066a55062b806b86bbdbf done",
  "#11 exporting config sha256:c18a2afaad14cf4edb2b8c76155e45e378a20cde241ab65d2f2b7688d14c2778 done",
  "#11 exporting attestation manifest sha256:4dc1bbd9e0c34762dee47142764dcf38b30766de8727ad6cc66f313f6d4a0acd done",
  "#11 exporting manifest list sha256:d45415945c84ef45a40b928c71b355eb6709af4855306567626a5efe72526062 done",
  "#11 naming to registry.example.com/shop/notes:3.0 done",
  "#11 unpacking to registry.example.com/shop/notes:3.0 done",
  "#11 DONE 0.0s",
  ".dockerignore",
  "Dockerfile",
  "app.py",
  "compose.yaml",
  "requirements.txt",
];
const OUT_9 = [
  "sha256:fdbac3dd75ba61b19213316533d2d12218f48df552ea6ac0df89140d2b62236a",
  "IMAGE                                 ID             DISK USAGE   CONTENT SIZE   EXTRA",
  "registry.example.com/shop/notes:3.1   fdbac3dd75ba        250MB         53.9MB        ",
  "3.3.10",
];

const CURL_REFUSED = 'curl: (7) Failed to connect to localhost:8080 after 0 ms: Could not connect to server';
const NO_CONTAINER = 'Error response from daemon: No such container: notes';
const JSON_WARN = '#1 WARN: JSONArgsRecommended: JSON arguments recommended for CMD to prevent unintended behavior related to OS signals (line 4)';
const CHECK = '\tIs the server running on that host and accepting TCP/IP connections?';
// psycopg's answer when DB_HOST is localhost: it tries ::1 and 127.0.0.1, and both refuse.
const localRefused = (port, prefix = '') => [
  `cannot reach the database: connection failed: connection to server at "127.0.0.1", port ${port} failed: Connection refused`,
  CHECK,
  'Multiple connection attempts failed. All failures were:',
  `- host: 'localhost', port: '${port}', hostaddr: '::1': connection failed: connection to server at "::1", port ${port} failed: Connection refused`,
  CHECK,
  `- host: 'localhost', port: '${port}', hostaddr: '127.0.0.1': connection failed: connection to server at "127.0.0.1", port ${port} failed: Connection refused`,
  CHECK,
].map((l) => prefix + l);

// ---------- Stage 1: the build context ----------

const DOCKERFILE_1 = `FROM ${SLIM}
WORKDIR /app
COPY {{src}} .
CMD ["python", "{{run}}"]`;

const builds = (get) => get('term.context') === '.' && get('df.src') === 'src/app.py';
const onceBuilt = (get, text) => (builds(get) ? text : `Once the image builds: ${text.charAt(0).toLowerCase()}${text.slice(1)}`);

// ---------- Stage 2: PID 1 and signals ----------

const CMD_EXEC = '["python", "app.py"]';
const CMD_SHELL = 'python app.py';
const CMD_SINGLE = "['python', 'app.py']";
const SINGLE_WHY = 'JSON needs double quotes. With single quotes the line is not JSON, so Docker runs it under /bin/sh -c, the shell looks for a program named [python, and the container exits at once with status 127, before you stop it. The build warns JSONArgsRecommended.';

// ---------- Stage 4: ports ----------

const PUBLISH = '-p 127.0.0.1:8080:8000';
const DOCKERFILE_4 = `FROM ${SLIM}
WORKDIR /app
COPY src/app.py .
EXPOSE 8000
CMD ["python", "app.py", "--host", "{{bind}}"]`;
const bindOk = (get) => get('df.bind') === '0.0.0.0';

// ---------- Stage 5: volumes ----------

const DOCKERFILE_5 = `# notes 1.2 and 1.3 are built from this.
FROM ${SLIM}
RUN useradd --uid 10001 app \\
 && mkdir -p /app/data \\
 && chown app /app/data
WORKDIR /app
COPY src/app.py .
USER 10001
EXPOSE 8000
CMD ["python", "app.py", "--host", "0.0.0.0"]`;
const NO_NOTES_FILE = 'cat: /app/data/notes.db: No such file or directory';

// ---------- Stage 6: networks ----------

const NAME_UNKNOWN = (host) => `cannot reach the database: failed to resolve host '${host}': [Errno -5] No address associated with hostname`;
const NAME_NO_DNS = (host) => `cannot reach the database: failed to resolve host '${host}': [Errno -2] Name or service not known`;

// ---------- Stage 7: Compose ----------

const PG_TEST = '["CMD", "pg_isready", "-h", "127.0.0.1", "-U", "notes"]';
const CURL_TEST = '["CMD", "curl", "-f", "http://localhost:5432/"]';

// ---------- Stage 8: the build context and the cache ----------

const DOCKERFILE_8 = `FROM ${SLIM}
RUN useradd --uid 10001 app
WORKDIR /app
COPY {{first}} .
RUN pip install --no-cache-dir \\
  -r requirements.txt
COPY . .
USER 10001
CMD ["python", "app.py", "--host", "0.0.0.0"]`;

// ---------- Stage 9: multi-stage ----------

const DOCKERFILE_9 = `FROM ${FULL} AS build
RUN python -m venv /venv
COPY requirements.txt .
RUN /venv/bin/pip install -r requirements.txt

FROM {{base}}
COPY --from={{stage}} /venv /venv
WORKDIR /app
COPY . .
USER 10001
CMD ["/venv/bin/python", "app.py",
     "--host", "0.0.0.0"]`;
const fromStage = (get) => get('df.stage') === 'build';

export const SCENARIOS = [
  {
    key: 'build',
    title: 'Build an Image From the Right Build Context',
    goal: `docker build makes the image ${IMAGE}:1.0, and a container from it starts the app.`,
    story: 'You ship a small notes app, and this board grows into its whole stack over nine stages. An image is a packaged file system plus the command that starts the app, and a container is a running copy of an image. A Dockerfile lists the steps that make the image. docker build runs them against a build context, the folder whose files those steps may read.',
    facts: ['You use Docker Engine 29 on Linux and type every command in the folder notes. It holds the Dockerfile and a folder src with app.py in it.',
      'The build context is the last argument of docker build, and it is a folder. A dot means the folder you are in. docker build reads the file named Dockerfile at the top of the context unless -f names another file.',
      'COPY reads its source path from the top of the build context. It cannot reach outside the context.',
      'WORKDIR /app makes /app the folder the later steps work in: COPY to . copies into /app, and the container starts in /app. COPY copies a file under its own name.',
      'python <path> runs the file at that path. A path that starts with / is read from the top of the image; any other path from the folder the container starts in.',
      `An image name reads registry host, repository, then a colon and the tag: ${IMAGE}:1.0. A registry is a server that stores images. With no registry host, as in python:3.15-slim, the image comes from Docker Hub, Docker's public registry.`,
      'registry.example.com holds no notes image yet.',
      '--progress=plain prints every build step as plain lines. docker run -d starts the container in the background and prints its ID, and docker logs prints what the app wrote.'],
    success: `${IMAGE}:1.0 is built, the container notes is Up, and docker logs notes prints Listening on 127.0.0.1:8000.`,
    learn: [DOCS.docker, DOCS.podman],
    verb: 'Build and Run',
    output: 'Terminal',
    zone: ZONE,
    parts: [
      termPart(`# In the folder notes:\n#   Dockerfile\n#   src/app.py\ndocker build --progress=plain \\\n  -t ${IMAGE}:1.0 \\\n  {{context}}\ndocker run -d --name notes \\\n  ${IMAGE}:1.0\ndocker logs notes`,
        { context: ['.', 'src', 'src/app.py'] }),
      dfPart(DOCKERFILE_1, { src: ['src/app.py', 'app.py', 'notes/src/app.py'], run: ['app.py', 'src/app.py', '/src/app.py'] }),
      ctrPart('# What docker run starts. Its first\n# process, PID 1, is the command in CMD.'),
    ],
    links: [
      { id: 'l_build', from: 'term', to: 'df', label: 'docker build',
        ok: `docker build reads the Dockerfile in the folder notes, copies src/app.py to /app/app.py and tags the image ${IMAGE}:1.0.`,
        rules: [
          { uses: ['term.context'], test: not('term.context', 'src'),
            why: 'With src as the context, docker build looks for the Dockerfile in src, and the Dockerfile sits one folder up, in notes. The build stops before its first step. The context is the folder that holds the Dockerfile and every file COPY reads: here the folder you stand in, a dot.',
            err: 'ERROR: failed to build: failed to solve: failed to read dockerfile: open Dockerfile: no such file or directory' },
          { uses: ['term.context'], test: not('term.context', 'src/app.py'),
            why: 'The build context must be a folder. Given the file src/app.py, docker build stops before it reads anything, and the message says not found even though the file exists. Name the folder you stand in, a dot.',
            err: 'ERROR: failed to build: unable to prepare context: path "src/app.py" not found' },
          { uses: ['df.src'], test: not('df.src', 'app.py'),
            why: 'COPY reads app.py from the top of the context, the folder notes, and app.py sits in src. The build stops at COPY. Write the path from the top of the context: src/app.py.',
            err: 'ERROR: failed to build: failed to solve: failed to compute cache key: failed to calculate checksum of ref ilkhc7zggbanog7x1s8mqgk3z::2tqt40t59c45cgr98z9n2hqik: "/app.py": not found' },
          { uses: ['df.src'], test: not('df.src', 'notes/src/app.py'),
            why: 'The context already is the folder notes, so paths in it start below notes. notes/src/app.py would need a folder notes inside notes, and the build stops at COPY. The path is src/app.py.',
            err: 'ERROR: failed to build: failed to solve: failed to compute cache key: failed to calculate checksum of ref ilkhc7zggbanog7x1s8mqgk3z::qxj8t88iwikjafokm06wynm8v: "/notes/src/app.py": not found' },
        ] },
      { id: 'l_run', from: 'term', to: 'ctr', label: 'docker run', needs: ['df'],
        ok: `docker run finds ${IMAGE}:1.0 on this machine and starts the container notes from it.`,
        rules: [
          { uses: ['term.context', 'df.src'], test: builds,
            why: `The build failed, so this machine has no image ${IMAGE}:1.0. docker run then asks registry.example.com for it, the registry has no such tag, and nothing starts. Had the registry held an older 1.0, docker run would have pulled and started that one without a word, so read the build's output before you run.` },
        ] },
      { id: 'l_proc', from: 'ctr', to: 'df', label: 'runs CMD', kind: 'ref',
        ok: 'The container starts in /app, and PID 1 is python app.py, which prints Listening on 127.0.0.1:8000.',
        rules: [
          { uses: ['df.run', 'term.context', 'df.src'], test: not('df.run', 'src/app.py'),
            why: (get) => onceBuilt(get, 'The container starts, but COPY put the file at /app/app.py, so /app/src/app.py does not exist. python exits at once, and docker logs shows why. A CMD path is a path in the image, not in your folder.'),
            err: "python: can't open file '/app/src/app.py': [Errno 2] No such file or directory" },
          { uses: ['df.run', 'term.context', 'df.src'], test: not('df.run', '/src/app.py'),
            why: (get) => onceBuilt(get, 'The container starts, but a path that starts with / is read from the top of the image, and the image has no folder /src: COPY put app.py in /app. python exits at once, and docker logs shows why.'),
            err: "python: can't open file '/src/app.py': [Errno 2] No such file or directory" },
        ] },
    ],
    route: ['l_build', 'l_run', 'l_proc'],
    solution: { 'term.context': '.', 'df.src': 'src/app.py', 'df.run': 'app.py' },
    command: `docker build --progress=plain \\\n  -t ${IMAGE}:1.0 {{term.context}}\ndocker run -d --name notes ${IMAGE}:1.0\ndocker logs notes`,
    stdout: OUT_1,
  },
  {
    key: 'stop',
    title: 'Let the App Save When the Container Stops',
    goal: 'docker stop notes returns at once, and docker logs notes ends with Saved notes: 0.',
    story: 'A teammate changed the CMD line, and since then docker stop takes 10 seconds and the app saves nothing. A container lives as long as its main process, PID 1, the first process started in it. To stop it, Docker sends PID 1 a signal: SIGTERM asks a program to finish its work and exit, and SIGKILL ends it at once, with no chance to save.',
    facts: ['docker stop sends SIGTERM to PID 1, waits 10 seconds, then sends SIGKILL. docker kill sends SIGKILL at once. docker rm -f sends SIGKILL to a running container and deletes the container.',
      'app.py saves its notes, prints Saved notes: and the count, and exits when it receives SIGTERM. A program cannot catch SIGKILL.',
      'CMD in JSON form, a list of strings in double quotes, runs the program itself as PID 1. Any other form runs under /bin/sh -c. In the python images that shell, dash, stays PID 1 and does not pass SIGTERM on to the program it started.',
      'docker logs reads what a container printed, even after it stopped, as long as the container exists.',
      'You removed the container from stage 1 with docker rm -f notes, and app.py sits at /app/app.py as before.'],
    success: 'docker stop notes returns at once, and docker logs notes ends with Saved notes: 0: app.py got SIGTERM, saved and exited.',
    learn: [DOCS.docker, DOCS.podman],
    verb: 'Build and Stop',
    output: 'Terminal',
    zone: ZONE,
    parts: [
      termPart(`docker build --progress=plain \\\n  -t ${IMAGE}:1.0 .\ndocker run -d --name notes \\\n  ${IMAGE}:1.0\n{{stop}} notes\ndocker logs notes`,
        { stop: ['docker stop', 'docker kill', 'docker rm -f'] }),
      dfPart(`FROM ${SLIM}\nWORKDIR /app\nCOPY src/app.py .\nCMD {{cmd}}`, { cmd: [CMD_EXEC, CMD_SHELL, CMD_SINGLE] }),
      ctrPart('# PID 1 is what CMD starts. Signals\n# from docker stop go to PID 1 only.'),
    ],
    links: [
      { id: 'l_build', from: 'term', to: 'df', label: 'docker build',
        ok: `docker build makes ${IMAGE}:1.0 again with the CMD line you chose.`, rules: [] },
      { id: 'l_proc', from: 'ctr', to: 'df', label: 'runs CMD as PID 1', kind: 'ref',
        ok: 'PID 1 is python app.py itself, so SIGTERM reaches the app.',
        rules: [
          { uses: ['df.cmd', 'term.stop'], test: (get) => !(get('df.cmd') === CMD_SINGLE && get('term.stop') !== 'docker rm -f'),
            why: `${SINGLE_WHY} docker logs shows the shell's message.`,
            err: [JSON_WARN, '/bin/sh: 1: [python,: not found'] },
          { uses: ['df.cmd', 'term.stop'], test: (get) => !(get('df.cmd') === CMD_SINGLE && get('term.stop') === 'docker rm -f'),
            why: `${SINGLE_WHY} docker rm -f then deletes the exited container, so docker logs has no container left to read, and the shell's message is gone with it.`,
            err: [JSON_WARN, NO_CONTAINER] },
          { uses: ['df.cmd', 'term.stop'], test: not('df.cmd', CMD_SHELL),
            why: (get) => `With CMD python app.py, Docker runs /bin/sh -c python app.py, so PID 1 is the shell and app.py is its child. The shell does not pass SIGTERM on, so app.py never saves. The build warns JSONArgsRecommended.${get('term.stop') === 'docker stop'
              ? ' docker stop waits the full 10 seconds, then kills both with SIGKILL, and the container exits with status 137.' : ''}`,
            err: JSON_WARN },
        ] },
      { id: 'l_stop', from: 'term', to: 'ctr', label: 'docker stop',
        ok: 'docker stop sends SIGTERM, app.py saves and exits with status 0, and docker logs shows Saved notes: 0.',
        rules: [
          { uses: ['term.stop', 'df.cmd'], test: not('term.stop', 'docker rm -f'),
            why: (get) => (get('df.cmd') === CMD_SINGLE
              ? 'docker rm -f deletes the container, which had already exited, so docker logs finds no container to read.'
              : 'docker rm -f sends SIGKILL and deletes the container, so app.py never saves, and docker logs finds no container to read. Stop a container with docker stop, then remove it with docker rm.'),
            err: NO_CONTAINER },
          { uses: ['term.stop', 'df.cmd'], test: not('term.stop', 'docker kill'),
            why: (get) => (get('df.cmd') === CMD_SINGLE
              ? 'The container has already exited, so docker kill fails: it cannot kill a container that is not running. docker kill would send SIGKILL in any case, which no program can catch.'
              : 'docker kill sends SIGKILL at once. No program can catch SIGKILL, so app.py never saves, and docker logs shows no Saved line. docker stop sends SIGTERM first.'),
            err: ['notes', 'Listening on 127.0.0.1:8000'] },
        ] },
    ],
    route: ['l_build', 'l_proc', 'l_stop'],
    solution: { 'term.stop': 'docker stop', 'df.cmd': CMD_EXEC },
    command: `docker build --progress=plain \\\n  -t ${IMAGE}:1.0 .\ndocker run -d --name notes ${IMAGE}:1.0\n{{term.stop}} notes\ndocker logs notes`,
    stdout: OUT_2,
  },
  {
    key: 'push',
    title: 'Push the Image So the Server Can Run It',
    goal: `The server pulls ${IMAGE}:1.0 from the registry and runs it.`,
    story: 'An image you build stays on your laptop until you push it to a registry, a server that stores images so other machines can pull them. The image name says where it lives: the registry host first, then the repository, the image\'s name inside the registry, then a colon and the tag. docker push and docker pull read the name to find the registry, and docker run pulls an image it does not have.',
    facts: [`Your laptop has the image ${IMAGE}:1.0 from stage 2. docker image ls lists it under that name and no other.`,
      'With no tag, docker push and docker run use the tag latest.',
      'A name with no registry host, such as notes:1.0, means the repository library/notes on Docker Hub, where library holds only official images.',
      'registry.example.com lets your laptop push and the server pull. It holds no notes image yet.',
      'A Docker context names a Docker Engine to talk to. docker --context server sends the command to the Docker Engine on the server, which you reach over SSH.',
      'An image is a stack of layers, one for each build step that changes files. A push sends the layers the registry does not have yet, and a pull fetches the ones the machine lacks.'],
    success: `registry.example.com holds shop/notes:1.0, and the server pulled it, started notes and logged Listening on 127.0.0.1:8000.`,
    learn: [DOCS.docker, DOCS.podman],
    verb: 'Push and Run',
    output: 'Terminal',
    zone: ZONE,
    parts: [
      termPart(`# docker image ls on your laptop:\n#   ${IMAGE}:1.0\ndocker push {{push}}`, { push: [`${IMAGE}:1.0`, IMAGE, 'notes:1.0'] }),
      { id: 'registry', kind: 'Registry', name: 'registry.example.com', lang: 'Text', ...AT.registry,
        yaml: '# The team\'s registry. It stores each\n# image by repository and tag.\nshop/notes   no tags yet', options: {} },
      { id: 'server', kind: 'Server', name: 'app-1.example.com', lang: 'Shell', ...AT.server, fixed: true,
        yaml: '# Your laptop runs these on the server\n# through the Docker context server.\ndocker --context server run -d \\\n  --name notes {{image}}\ndocker --context server logs notes',
        options: { image: [`${IMAGE}:1.0`, IMAGE, 'notes:1.0'] } },
    ],
    links: [
      { id: 'l_push', from: 'term', to: 'registry', label: 'docker push',
        ok: `docker push sends ${IMAGE}:1.0 to registry.example.com, which now holds shop/notes with the tag 1.0.`,
        rules: [
          { uses: ['term.push'], test: not('term.push', IMAGE),
            why: `With no tag, docker push uses latest, and your laptop has no ${IMAGE}:latest: the build tagged 1.0. Nothing is pushed. Name the tag you built.`,
            err: ['Using default tag: latest', 'The push refers to repository [registry.example.com/shop/notes]', `tag does not exist: ${IMAGE}:latest`] },
          { uses: ['term.push'], test: not('term.push', 'notes:1.0'),
            why: 'notes:1.0 has no registry host, so docker push reads it as library/notes on Docker Hub, and your laptop has no image by that name. Nothing is pushed. The registry host is part of the name.',
            err: ['The push refers to repository [docker.io/library/notes]', 'tag does not exist: notes:1.0'] },
        ] },
      { id: 'l_pull', from: 'server', to: 'registry', label: 'docker pull',
        ok: 'The server has no copy of the image, so docker run pulls 1.0 from registry.example.com and starts notes.',
        rules: [
          { uses: ['server.image', 'term.push'], test: not('server.image', IMAGE),
            why: (get) => `With no tag, the server asks for latest, and registry.example.com holds no tag latest for shop/notes${get('term.push') === `${IMAGE}:1.0` ? ': you pushed 1.0' : ''}. The pull fails with not found, and no container starts.`,
            err: [`Unable to find image '${IMAGE}:latest' locally`, `docker: Error response from daemon: failed to resolve reference "${IMAGE}:latest": ${IMAGE}:latest: not found`] },
          { uses: ['server.image'], test: not('server.image', 'notes:1.0'),
            why: 'notes:1.0 means library/notes on Docker Hub, not your registry. Docker Hub has no official image named notes, so the pull is refused and no container starts.',
            err: ['Unable to find image \'notes:1.0\' locally', 'docker: Error response from daemon: pull access denied for notes, repository does not exist or may require \'docker login\''] },
          { uses: ['term.push'], test: is('term.push', `${IMAGE}:1.0`),
            why: 'The push failed, so registry.example.com has no shop/notes:1.0 for the server to pull. The server reports not found and starts nothing.' },
        ] },
    ],
    route: ['l_push', 'l_pull'],
    solution: { 'term.push': `${IMAGE}:1.0`, 'server.image': `${IMAGE}:1.0` },
    command: 'docker push {{term.push}}\ndocker --context server run -d --name notes {{server.image}}\ndocker --context server logs notes',
    stdout: OUT_3,
  },
  {
    key: 'ports',
    title: 'Publish the App\'s Port to Your Laptop Only',
    goal: 'curl http://localhost:8080/ on your laptop gets the notes, and a colleague on the office network cannot reach them.',
    story: 'A container has its own network stack, so a port the app opens inside it is not a port on your laptop. Publishing a port with docker run -p makes Docker listen on a port of the laptop and forward each connection to a port in the container. The app must listen on an address where those forwarded connections arrive.',
    facts: ['app.py listens on port 8000, on the address that --host names. Without --host it listens on 127.0.0.1, the loopback address, which only programs on the same machine can reach.',
      'Inside a container, 127.0.0.1 and localhost are the container itself. Docker delivers forwarded connections to the container\'s own network address. As a listen address, 0.0.0.0 means every address the machine has.',
      'The -p value reads [host address:]host port:container port. With no host address, Docker listens on every address of the laptop.',
      'EXPOSE 8000 in the Dockerfile only records the port, and so does --expose. Neither publishes anything. -P publishes every recorded port on a random free host port.',
      'Your laptop has the address 192.0.2.10 on a shared office network. curl GET prints notes: and the count. docker build -q prints only the new image\'s ID. You removed the stopped container from stage 2 with docker rm notes.'],
    success: 'curl http://localhost:8080/ prints notes: 0, and the colleague at 192.0.2.20 gets Could not connect to server.',
    learn: [DOCS.docker, DOCS.network],
    verb: 'Run curl',
    output: 'curl Output',
    zone: ZONE,
    parts: [
      { id: 'browser', kind: 'Browser', name: 'you', lang: 'Shell', ...AT.browser, fixed: true,
        yaml: '# On your laptop.\ncurl -sS http://localhost:8080/', options: {} },
      termPart(`docker build -q \\\n  -t ${IMAGE}:1.1 .\ndocker run -d --name notes \\\n  {{publish}} \\\n  ${IMAGE}:1.1`,
        { publish: [PUBLISH, '-p 8080:8000', '-p 127.0.0.1:8000:8080', '-P', '--expose 8000'] }),
      dfPart(DOCKERFILE_4, { bind: ['0.0.0.0', '127.0.0.1', 'localhost'] }),
      ctrPart(`# Started from ${IMAGE}:1.1.\n# The app listens on port 8000.`),
      { id: 'peer', kind: 'Laptop', name: '192.0.2.20', lang: 'Shell', ...AT.peer, fixed: true,
        yaml: '# A colleague on the same network.\ncurl -sS http://192.0.2.10:8080/', options: {} },
    ],
    links: [
      { id: 'l_host', from: 'browser', to: 'term', label: 'localhost:8080',
        ok: 'Docker listens on 127.0.0.1:8080 on your laptop and takes the connection.',
        rules: [
          { uses: ['term.publish'], test: (get) => [PUBLISH, '-p 8080:8000'].includes(get('term.publish')),
            why: (get) => {
              const publish = get('term.publish');
              if (publish === '-P') return '-P publishes the recorded port 8000 on a random free host port, such as 32768 (docker port notes shows it), not on 8080. Nothing listens on localhost:8080, so curl cannot connect.';
              if (publish === '--expose 8000') return '--expose only records port 8000 in the container\'s settings, as EXPOSE does. It publishes nothing, so nothing listens on localhost:8080 and curl cannot connect.';
              return 'The -p value reads host:container, so this one listens on host port 8000 and forwards to 8080 in the container. Nothing listens on localhost:8080, so curl cannot connect.';
            },
            err: CURL_REFUSED },
        ] },
      { id: 'l_fwd', from: 'term', to: 'ctr', label: 'to port 8000', needs: ['df'],
        ok: 'Docker forwards each connection to port 8000 on the container\'s address, where the app listens on 0.0.0.0.',
        rules: [
          { uses: ['term.publish'], test: (get) => get('term.publish') !== '--expose 8000' && get('term.publish') !== '-p 127.0.0.1:8000:8080',
            why: (get) => (get('term.publish') === '--expose 8000'
              ? '--expose publishes nothing, so Docker forwards nothing to the container.'
              : 'Docker forwards to port 8080 in the container, and the app listens on 8000. The container side of -p is the port the app listens on.') },
          { uses: ['df.bind'], test: bindOk,
            why: (get) => `With --host ${get('df.bind')} the app listens only on the container's own loopback. Docker delivers the connection to the container's network address, where nothing listens, so the connection is cut and curl reports Connection reset by peer. 0.0.0.0 listens on every address in the container.`,
            err: 'curl: (56) Recv failure: Connection reset by peer' },
        ] },
      { id: 'l_peer', from: 'peer', to: 'term', label: 'must be refused', kind: 'deny',
        ok: 'The colleague\'s request to 192.0.2.10:8080 is refused: Docker publishes nothing on the laptop\'s network address.',
        rules: [
          { uses: ['term.publish', 'df.bind'], test: (get) => !['-p 8080:8000', '-P'].includes(get('term.publish')),
            why: (get) => {
              const later = bindOk(get)
                ? 'gets the notes, as you do'
                : 'reaches the container; today the loopback listen address refuses them, but once the app listens on 0.0.0.0 they get the notes';
              return get('term.publish') === '-P'
                ? `-P publishes on every address of the laptop, so a colleague who finds the random port ${later}.`
                : `With no host address, Docker listens on 8080 on every address of the laptop, 192.0.2.10 included, so the colleague ${later}. Put 127.0.0.1 before the host port to keep the port on your laptop.`;
            } },
        ] },
    ],
    route: ['l_host', 'l_fwd'],
    solution: { 'term.publish': PUBLISH, 'df.bind': '0.0.0.0' },
    command: `docker build -q -t ${IMAGE}:1.1 .\ndocker run -d --name notes {{term.publish}} ${IMAGE}:1.1\ncurl -sS http://localhost:8080/`,
    stdout: OUT_4,
  },
  {
    key: 'volumes',
    title: 'Keep the Notes When the Container Goes',
    goal: 'You replace notes 1.2 with 1.3, every note is still there, and the notes are in the volume notes-data that your backup copies.',
    story: 'Everything a container writes goes into its writable layer, the container\'s own changes on top of the image, and docker rm deletes that layer with the container. Data that must outlive a container goes in a mount: a named volume, storage that Docker manages and keeps until you remove it, or a bind mount of a host folder. The mount must sit exactly where the app writes.',
    facts: ['The app writes its notes to /app/data/notes.db and exits at start if it cannot write there.',
      'The image runs as the user app, user ID (UID) 10001, who owns /app/data in the image.',
      'In -v source:target, a source that starts with / is a host folder, a bind mount. A plain name such as notes-data is a named volume.',
      'A new, empty named volume starts with a copy of what the image holds at the target, owner included. For a bind mount whose folder does not exist, Docker Engine creates the folder empty and owned by root.',
      'The laptop has no folder /srv/notes. docker run creates a named volume that does not exist yet, with no warning. You removed the 1.1 container from stage 4 first.',
      'curl -X POST adds a note, and curl GET prints notes: and the count. The last command mounts notes-data in a throwaway container and prints the saved notes file.'],
    success: 'notes 1.3 starts with the note that 1.2 saved, and the file is in notes-data, which your backup copies.',
    learn: [DOCS.docker, DOCS.podman],
    verb: 'Run the Upgrade',
    output: 'Terminal',
    zone: ZONE,
    parts: [
      termPart(`docker volume create notes-data\ndocker run -d --name notes \\\n  -p 127.0.0.1:8080:8000 \\\n  -v {{source}}:{{target}} \\\n  ${IMAGE}:1.2\ncurl -sS -X POST http://localhost:8080/\ndocker stop notes\ndocker rm notes\n# Start 1.3 with the same flags.\ncurl -sS http://localhost:8080/\ndocker run --rm \\\n  -v notes-data:/app/data \\\n  ${IMAGE}:1.3 \\\n  cat /app/data/notes.db`,
        { source: ['notes-data', '/srv/notes', 'notes_data'], target: ['/app/data', '/data', '/var/lib/notes'] }),
      ctrPart(DOCKERFILE_5, 'Dockerfile'),
      { id: 'vol', kind: 'Volume', name: 'notes-data', icon: 'disk', lang: 'Shell', ...AT.vol,
        yaml: 'docker volume create notes-data\n# Docker keeps its files until docker\n# volume rm removes it. The nightly\n# backup copies this volume.', options: {} },
    ],
    links: [
      { id: 'l_start', from: 'term', to: 'ctr', label: 'docker run',
        ok: 'Docker starts notes 1.2, then 1.3, with the mount you gave them.', rules: [] },
      { id: 'l_write', from: 'ctr', to: 'vol', label: 'writes /app/data',
        ok: 'The volume notes-data sits at /app/data, and the app, as UID 10001, writes its notes into it.',
        rules: [
          { uses: ['term.target', 'term.source'], test: is('term.target', '/app/data'),
            why: (get) => `The ${get('term.source') === '/srv/notes' ? 'bind mount' : 'volume'} sits at ${get('term.target')}, and the app writes to /app/data, so the notes land in the container's writable layer. docker rm deletes that layer, 1.3 starts with notes: 0, and notes-data holds no notes file.`,
            err: ['notes: 0', NO_NOTES_FILE] },
          { uses: ['term.source'], test: not('term.source', '/srv/notes'),
            why: 'A source that starts with / is a bind mount of a host folder, not the volume. /srv/notes does not exist, so Docker creates it empty and owned by root, and the app, as UID 10001, cannot write there. It logs cannot write /app/data/notes.db: Permission denied and exits, so nothing answers curl.',
            err: [CURL_REFUSED, NO_NOTES_FILE] },
          { uses: ['term.source'], test: not('term.source', 'notes_data'),
            why: 'Docker finds no volume named notes_data, so it creates a new, empty one with no warning. 1.3 mounts the same notes_data and shows notes: 1, so the upgrade looks right, but the notes are not in notes-data, the volume your backup copies.',
            err: NO_NOTES_FILE },
        ] },
      { id: 'l_keep', from: 'term', to: 'vol', label: 'keeps the notes', needs: ['ctr'],
        ok: 'docker rm deletes 1.2 and its writable layer, and 1.3 mounts the same volume at /app/data and finds every note.', rules: [] },
    ],
    route: ['l_start', 'l_write', 'l_keep'],
    solution: { 'term.source': 'notes-data', 'term.target': '/app/data' },
    command: `docker volume create notes-data\ndocker run -d --name notes -p 127.0.0.1:8080:8000 \\\n  -v {{term.source}}:{{term.target}} ${IMAGE}:1.2\ncurl -sS -X POST http://localhost:8080/\ndocker stop notes\ndocker rm notes\ndocker run -d --name notes -p 127.0.0.1:8080:8000 \\\n  -v {{term.source}}:{{term.target}} ${IMAGE}:1.3\ncurl -sS http://localhost:8080/\ndocker run --rm -v notes-data:/app/data ${IMAGE}:1.3 \\\n  cat /app/data/notes.db`,
    stdout: OUT_5,
  },
  {
    key: 'networks',
    title: 'Connect the App to Its Database',
    goal: 'notes 2.0 connects to PostgreSQL in the container db and stays up, and a desktop SQL tool on the laptop still reaches the database.',
    story: 'Version 2.0 keeps its notes in PostgreSQL, which runs in its own container. Containers on the same user-defined network, one you create with docker network create, reach each other by container name through the DNS server Docker runs for that network, which turns names into addresses. The app reads the database address from environment variables, so the same image works anywhere.',
    facts: ['notes-net is a user-defined bridge network. Docker\'s DNS answers container names only on user-defined networks, never on the default network, which is named bridge, and only for containers that share the network.',
      'PostgreSQL listens on port 5432 in its container. The db container publishes it on 127.0.0.1:5433 for tools on the laptop.',
      'Containers on one network talk to each other on container ports. -p matters only for connections that arrive at the host.',
      'Inside a container, localhost is that container itself.',
      'notes 2.0 connects to DB_HOST on DB_PORT once at start with psycopg, the PostgreSQL driver for Python. If that fails it logs cannot reach the database: and psycopg\'s reason, and exits.',
      'db.env sets POSTGRES_USER=notes and the password; notes.env holds the same password as DB_PASSWORD. You give db a few seconds to set up its data before you start notes, and you removed the 1.3 container from stage 5 first.'],
    success: 'notes logs Connected to PostgreSQL at db:5432 and stays Up, and the desktop tool connects on 127.0.0.1:5433.',
    learn: [DOCS.docker, DOCS.db, DOCS.network],
    verb: 'Start Containers',
    output: 'docker logs notes',
    zone: ZONE,
    parts: [
      ctrPart(`docker run -d --name notes \\\n  --network {{network}} \\\n  -p 127.0.0.1:8080:8000 \\\n  -e DB_HOST={{host}} \\\n  -e DB_PORT={{port}} \\\n  --env-file notes.env \\\n  ${IMAGE}:2.0`,
        'Shell', { network: ['notes-net', 'bridge'], host: ['db', 'localhost', 'postgres'], port: ['5432', '5433'] }),
      { id: 'net', kind: 'Network', name: 'notes-net', icon: 'subnet', lang: 'Shell', ...AT.network,
        yaml: 'docker network create notes-net\n# A user-defined bridge network.', options: {} },
      { id: 'db', kind: 'Database', name: 'db', lang: 'Shell', ...AT.db,
        yaml: 'docker run -d --name db \\\n  --network {{dbnet}} \\\n  -p 127.0.0.1:5433:5432 \\\n  -v notes-pg:/var/lib/postgresql \\\n  --env-file db.env \\\n  postgres:19',
        options: { dbnet: ['notes-net', 'bridge'] } },
      { id: 'tool', kind: 'Laptop', name: 'SQL tool', lang: 'Shell', ...AT.tool, fixed: true,
        yaml: '# A desktop SQL tool on the laptop.\npsql -h 127.0.0.1 -p 5433 -U notes', options: {} },
    ],
    links: [
      { id: 'l_app_net', from: 'ctr', to: 'net', label: 'joins',
        ok: 'notes joins notes-net.',
        rules: [
          { uses: ['ctr.network'], test: is('ctr.network', 'notes-net'),
            why: 'notes joins the default network bridge, not notes-net. On bridge, Docker\'s DNS answers no container names.' },
        ] },
      { id: 'l_db_net', from: 'db', to: 'net', label: 'joins',
        ok: 'db joins notes-net, so containers on notes-net find it by the name db.',
        rules: [
          { uses: ['db.dbnet'], test: is('db.dbnet', 'notes-net'),
            why: 'db joins the default network bridge, not notes-net, so no container on notes-net can find it by name. The desktop tool still connects on 127.0.0.1:5433: -p works on any network.' },
        ] },
      { id: 'l_conn', from: 'ctr', to: 'db', label: 'DB_HOST:DB_PORT', needs: ['net'],
        ok: 'Docker\'s DNS on notes-net turns db into the database container\'s address, and PostgreSQL answers on port 5432.',
        rules: [
          { uses: ['ctr.host', 'ctr.port'], test: (get) => !(get('ctr.host') === 'localhost' && get('ctr.port') === '5432'),
            why: 'notes exits with Connection refused. localhost is the notes container itself, and nothing in it listens on 5432: psycopg tries ::1 and 127.0.0.1, and both refuse. PostgreSQL runs in the container db.',
            err: localRefused('5432') },
          { uses: ['ctr.host', 'ctr.port'], test: (get) => !(get('ctr.host') === 'localhost' && get('ctr.port') === '5433'),
            why: 'notes exits with Connection refused. localhost is the notes container itself, and nothing in it listens on 5433: psycopg tries ::1 and 127.0.0.1, and both refuse. PostgreSQL runs in the container db.',
            err: localRefused('5433') },
          { uses: ['ctr.host', 'ctr.network'], test: (get) => !(get('ctr.host') === 'postgres' && get('ctr.network') === 'notes-net'),
            why: 'notes exits: Docker\'s DNS on notes-net knows no container named postgres. postgres:19 is the image; the container, and its name on the network, is db.',
            err: NAME_UNKNOWN('postgres') },
          { uses: ['ctr.host', 'ctr.network'], test: (get) => !(get('ctr.host') === 'postgres' && get('ctr.network') === 'bridge'),
            why: 'notes exits: the name postgres does not resolve. notes is on the default network bridge, where Docker\'s DNS answers no container names at all, and postgres:19 is the image, not the container: the container is db.',
            err: NAME_NO_DNS('postgres') },
          { uses: ['ctr.network'], test: is('ctr.network', 'notes-net'),
            why: 'notes exits: db does not resolve. notes is on the default network bridge, where Docker\'s DNS answers no container names. Put notes on notes-net, beside db.',
            err: NAME_NO_DNS('db') },
          { uses: ['db.dbnet'], test: is('db.dbnet', 'notes-net'),
            why: 'notes exits: db does not resolve. db is on the default network bridge, and Docker\'s DNS on notes-net answers only for containers on notes-net.',
            err: NAME_UNKNOWN('db') },
          { uses: ['ctr.port'], test: is('ctr.port', '5432'),
            why: 'db resolves, but PostgreSQL in db listens on 5432, and notes exits with Connection refused. 5433 is the port db publishes on the laptop; on notes-net, containers use container ports.',
            err: ['cannot reach the database: connection failed: connection to server at "172.18.0.2", port 5433 failed: Connection refused', CHECK] },
        ] },
      { id: 'l_admin', from: 'tool', to: 'db', label: '127.0.0.1:5433',
        ok: 'The desktop tool connects to 127.0.0.1:5433 on the laptop, and Docker forwards it to port 5432 in db.', rules: [] },
    ],
    route: ['l_conn', 'l_admin'],
    solution: { 'ctr.network': 'notes-net', 'ctr.host': 'db', 'ctr.port': '5432', 'db.dbnet': 'notes-net' },
    command: `docker network create notes-net\ndocker run -d --name db --network {{db.dbnet}} \\\n  -p 127.0.0.1:5433:5432 -v notes-pg:/var/lib/postgresql \\\n  --env-file db.env postgres:19\ndocker run -d --name notes --network {{ctr.network}} \\\n  -p 127.0.0.1:8080:8000 \\\n  -e DB_HOST={{ctr.host}} -e DB_PORT={{ctr.port}} \\\n  --env-file notes.env ${IMAGE}:2.0\ndocker logs notes`,
    stdout: OUT_6,
  },
  {
    key: 'compose',
    title: 'Run the App and Its Database With Compose',
    goal: 'docker compose up starts app only once PostgreSQL is ready, and app connects to it.',
    story: 'Typing docker run lines in the right order does not scale. Compose reads a file, compose.yaml, that describes each service, a container and how to run it, and creates the network, the volume and the containers for you. depends_on tells Compose to start one service only after another reaches a condition, and a health check is a command Docker runs inside a container every few seconds to see whether it works.',
    facts: ['The project folder is notes, so Compose names the containers notes-app-1 and notes-db-1 and puts both on one network it creates, where each service answers to its service name.',
      'depends_on with condition: service_started waits only until the db container starts. service_healthy waits until its health check passes. service_completed_successfully waits until it exits with status 0.',
      'On a first start, PostgreSQL needs several seconds to set up its data before it accepts connections. app tries the database once at start and exits if that fails.',
      'The postgres image has pg_isready, which reports whether the server accepts connections. With -h 127.0.0.1 it asks over TCP, the way app connects. The image has no curl.',
      'Compose reads .env beside compose.yaml to fill in ${DB_PASSWORD}. docker compose logs app prints what app wrote, each line marked app-1. You removed the containers notes and db from stage 6 first.'],
    success: 'notes-db-1 turned Healthy before notes-app-1 started, and app logs Connected to PostgreSQL at db:5432.',
    learn: [DOCS.docker, DOCS.podman],
    verb: 'Run compose up',
    output: 'Compose Output',
    zone: ZONE,
    parts: [
      termPart('# In the folder notes, beside\n# compose.yaml and .env:\ndocker compose up -d\ndocker compose logs app'),
      envPart,
      { id: 'app', kind: 'Service', name: 'app', lang: 'Compose', ...AT.app,
        yaml: `# compose.yaml, under services:\napp:\n  image: ${IMAGE}:2.0\n  ports:\n    - "127.0.0.1:8080:8000"\n  environment:\n    DB_HOST: {{host}}\n    DB_PORT: "5432"\n    DB_PASSWORD: \${DB_PASSWORD}\n  depends_on:\n    db:\n      condition: {{cond}}`,
        options: { host: ['db', 'notes-db', 'localhost'], cond: ['service_healthy', 'service_started', 'service_completed_successfully'] } },
      { id: 'dbsvc', kind: 'Service', name: 'db', icon: 'database', lang: 'Compose', ...AT.dbsvc, fixed: true,
        yaml: '# Under services, beside app. The\n# top-level volumes: lists notes-pg.\ndb:\n  image: postgres:19\n  environment:\n    POSTGRES_USER: notes\n    POSTGRES_PASSWORD: ${DB_PASSWORD}\n  volumes:\n    - notes-pg:/var/lib/postgresql\n  healthcheck:\n    test: {{test}}\n    interval: 5s\n    retries: 10',
        options: { test: [PG_TEST, CURL_TEST] } },
    ],
    links: [
      { id: 'l_up', from: 'term', to: 'app', label: 'docker compose up',
        ok: 'Compose creates the network notes_default and the volume notes_notes-pg, then the containers notes-db-1 and notes-app-1.', rules: [] },
      { id: 'l_env', from: 'env', to: 'app', label: 'fills ${DB_PASSWORD}', kind: 'ref',
        ok: 'Compose reads DB_PASSWORD from .env and hands it to both containers when they start.', rules: [] },
      { id: 'l_db', from: 'app', to: 'dbsvc', label: 'depends_on, DB_HOST',
        ok: 'Compose starts app only after pg_isready reports db ready, and app reaches PostgreSQL at db:5432.',
        rules: [
          { uses: ['app.cond'], test: not('app.cond', 'service_completed_successfully'),
            why: 'service_completed_successfully waits for db to exit with status 0. A database never exits, so docker compose up waits on db for as long as you let it, and app stays Created.',
            err: [' Container notes-db-1 Started ', ' Container notes-db-1 Waiting '] },
          { uses: ['app.cond', 'app.host'], test: (get) => !(get('app.cond') === 'service_started' && get('app.host') === 'db'),
            why: 'service_started lets Compose start app as soon as the db container starts, not when PostgreSQL accepts connections. On a first start PostgreSQL spends several seconds setting up its data, so app connects too early, is refused and exits: it did on every first start in the lab. On later starts it can win the race, so the failure comes and goes.',
            err: ['app-1  | cannot reach the database: connection failed: connection to server at "172.18.0.2", port 5432 failed: Connection refused', `app-1  | ${CHECK}`] },
          { uses: ['dbsvc.test', 'app.cond'], test: (get) => !(get('dbsvc.test') === CURL_TEST && get('app.cond') === 'service_healthy'),
            why: 'db never turns healthy: the check runs curl, and the postgres image has no curl, so every check fails and Docker marks db unhealthy. Compose then refuses to start app. pg_isready -h 127.0.0.1 asks PostgreSQL over TCP, the way app connects.',
            err: [' Container notes-db-1 Error dependency db failed to start', ' Container notes-app-1 not started: condition "service_healthy" of service "db" not met ', 'dependency failed to start: container notes-db-1 is unhealthy'] },
          { uses: ['app.host'], test: not('app.host', 'notes-db'),
            why: 'app exits: no container or service is named notes-db. The container is notes-db-1, and on the network Compose creates, each service answers to its service name, db.',
            err: `app-1  | ${NAME_UNKNOWN('notes-db')}` },
          { uses: ['app.host'], test: not('app.host', 'localhost'),
            why: 'app exits with Connection refused. localhost is the app container itself, and PostgreSQL runs in db.',
            err: localRefused('5432', 'app-1  | ') },
        ] },
    ],
    route: ['l_up', 'l_db'],
    solution: { 'app.host': 'db', 'app.cond': 'service_healthy', 'dbsvc.test': PG_TEST },
    command: 'docker compose up -d\ndocker compose logs app',
    stdout: OUT_7,
  },
  {
    key: 'context',
    title: 'Order the Build for the Cache and Keep the Password Out',
    goal: 'After a change to app.py, docker build reuses the cached dependency install, and the image holds no .env.',
    story: 'An image is a stack of layers, one for each step that changes files. Docker keeps every layer it builds in its build cache and reuses a step\'s layer when the step and the files it reads have not changed; once one step changes, every step after it runs again. A .dockerignore file lists files to leave out of the build context, so no step can read them.',
    facts: ['The folder notes now holds compose.yaml, the Dockerfile, .dockerignore, .env, requirements.txt and app.py, all at the top.',
      'You built 3.0 this morning. Since then you changed only app.py, as you do many times a day. The dependency install downloads and installs packages, which takes the longest.',
      'COPY . . copies every file in the build context into the image.',
      '.env holds DB_PASSWORD. Compose reads it on your laptop when it starts the containers, so the image never needs it.',
      'A .dockerignore pattern matches whole names, and * matches any run of characters within a name. ls -A lists every file in a folder, hidden ones included.'],
    success: 'The dependency install says CACHED, and ls -A /app in the image lists no .env.',
    learn: [DOCS.docker, DOCS.sec],
    verb: 'Build the Image',
    output: 'Terminal',
    zone: ZONE,
    parts: [
      termPart(`# In the folder notes:\ndocker build --progress=plain \\\n  -t ${IMAGE}:3.0 .\ndocker run --rm \\\n  ${IMAGE}:3.0 ls -A /app`),
      dfPart(DOCKERFILE_8, { first: ['requirements.txt', '.'] }, true),
      { id: 'ign', kind: 'Ignore File', name: '.dockerignore', icon: 'file', lang: '.dockerignore', ...AT.ign,
        yaml: '.git\n__pycache__\n{{ignore}}', options: { ignore: ['.env', 'env', '*.txt'] } },
      envPart,
    ],
    links: [
      { id: 'l_build', from: 'term', to: 'df', label: 'docker build', needs: ['ign'],
        ok: 'COPY requirements.txt and the install are CACHED, since neither changed, and only COPY . . runs again for the new app.py.',
        rules: [
          { uses: ['ign.ignore', 'df.first'], test: (get) => !(get('ign.ignore') === '*.txt' && get('df.first') === 'requirements.txt'),
            why: 'The pattern *.txt leaves requirements.txt out of the build context, so COPY requirements.txt finds nothing and the build stops.',
            err: 'ERROR: failed to build: failed to solve: failed to compute cache key: failed to calculate checksum of ref ilkhc7zggbanog7x1s8mqgk3z::xrruirhphbgb7dq5xn4ok25ql: "/requirements.txt": not found' },
          { uses: ['ign.ignore', 'df.first'], test: (get) => !(get('ign.ignore') === '*.txt' && get('df.first') === '.'),
            why: 'The pattern *.txt leaves requirements.txt out of the build context. COPY . . copies what is left, and pip install stops: it has no requirements file.',
            err: ['#9 1.175 ERROR: Could not open requirements file: [Errno 2] No such file or directory: \'requirements.txt\'',
              'ERROR: failed to build: failed to solve: process "/bin/sh -c pip install --no-cache-dir -r requirements.txt" did not complete successfully: exit code: 1'] },
          { uses: ['df.first'], test: is('df.first', 'requirements.txt'),
            why: 'The image builds, but COPY . . before the install makes every file, app.py included, an input of that layer. You changed app.py, so the cache no longer matches, and Docker downloads and installs the dependencies again on every build. Copy requirements.txt alone, install, then copy the rest.',
            err: ['#9 [5/6] RUN pip install --no-cache-dir -r requirements.txt',
              '#9 1.400 Collecting psycopg==3.3.* (from psycopg[binary]==3.3.*->-r requirements.txt (line 1))',
              '#9 4.142 Successfully installed psycopg-3.3.10 psycopg-binary-3.3.10'] },
        ] },
      { id: 'l_secret', from: 'env', to: 'df', label: 'must stay out', kind: 'deny', needs: ['ign'],
        ok: '.dockerignore leaves .env out of the build context, so COPY . . cannot copy it and the image holds no password.',
        rules: [
          { uses: ['ign.ignore'], test: not('ign.ignore', 'env'),
            why: 'The pattern env matches only a file named env, not .env. .env stays in the build context, COPY . . puts it in /app, and anyone who pulls the image can read DB_PASSWORD: ls -A /app lists it.',
            err: ['.dockerignore', '.env', 'Dockerfile', 'app.py', 'compose.yaml', 'requirements.txt'] },
          { uses: ['ign.ignore'], test: not('ign.ignore', '*.txt'),
            why: 'The pattern *.txt matches only names that end in .txt. .env stays in the build context, and once the build works, COPY . . puts it in /app, where anyone who pulls the image can read DB_PASSWORD.' },
        ] },
    ],
    route: ['l_build'],
    solution: { 'ign.ignore': '.env', 'df.first': 'requirements.txt' },
    command: `docker build --progress=plain -t ${IMAGE}:3.0 .\ndocker run --rm ${IMAGE}:3.0 ls -A /app`,
    stdout: OUT_8,
  },
  {
    key: 'stages',
    title: 'Ship a Small Image From a Multi-Stage Build',
    goal: `${IMAGE}:3.1 stays under 400 MB, holds no compilers, and psycopg imports in it.`,
    story: 'The full python image carries compilers and build tools, which some packages need while they install and nothing needs at run time. A multi-stage build installs in one image and ships from another: each FROM starts a stage, and only the last stage becomes the image. The dependencies go into a venv, a Python virtual environment, a folder with its own copy of the packages, which the last stage copies out of the first.',
    facts: [`${FULL} has compilers and build tools and makes an image of 1.67 GB. ${SLIM} has only what Python needs to run.`,
      'AS names a stage. COPY --from=<stage name> copies files out of that stage. COPY --from=<image name> copies from that image as published, not from a stage that was built on it.',
      '/venv/bin/python is a link to the Python of the image that made the venv, /usr/local/bin/python. The slim and the full python 3.15 images carry the same Python there.',
      `${FULL} and ${SLIM} are built on Debian and its C library, glibc. ${ALPINE} is built on Alpine Linux and its C library, musl, and makes an image of about 130 MB. A compiled package built for one C library does not load on the other.`,
      'psycopg-binary, which the install puts in /venv, ships code compiled for glibc. The image must stay under 400 MB.',
      'The folder notes is as in stage 8, .dockerignore included. A failed build leaves no 3.1 on the laptop, so docker run asks the registry for one.'],
    success: `${IMAGE}:3.1 is 250 MB, built on python:3.15-slim with the venv from the build stage, and psycopg 3.3.10 imports in it.`,
    learn: [DOCS.docker, DOCS.sec],
    verb: 'Build the Image',
    output: 'Terminal',
    zone: ZONE,
    parts: [
      termPart(`docker build -q \\\n  -t ${IMAGE}:3.1 .\ndocker image ls \\\n  ${IMAGE}:3.1\ndocker run --rm \\\n  ${IMAGE}:3.1 \\\n  /venv/bin/python -c \\\n  'import psycopg; print(psycopg.__version__)'`),
      dfPart(DOCKERFILE_9, { base: [SLIM, FULL, ALPINE], stage: ['build', FULL, SLIM] }),
      { id: 'image', kind: 'Image', name: `${IMAGE}:3.1`, display: 'notes:3.1', lang: 'Text', ...AT.image, fixed: true,
        yaml: '# What docker build -q makes: the last\n# stage only. It must stay under\n# 400 MB, and psycopg must import.', options: {} },
    ],
    links: [
      { id: 'l_build', from: 'term', to: 'df', label: 'docker build',
        ok: 'The build stage makes /venv on the full python:3.15 image, and the last stage copies /venv from the stage named build.',
        rules: [
          { uses: ['df.stage', 'df.base'], test: (get) => !(get('df.stage') !== 'build' && get('df.stage') === get('df.base')),
            why: (get) => `--from=${get('df.stage')} copies from the image ${get('df.stage')}, the same image the last stage starts from, and that image has no /venv. The venv lives in the stage named build. docker build stops at COPY.`,
            err: 'ERROR: failed to build: failed to solve: lstat /venv: no such file or directory' },
          { uses: ['df.stage', 'df.base'], test: not('df.stage', FULL),
            why: `--from=${FULL} names an image, not a stage, so COPY copies from that image as published, which has no /venv. That the build stage starts from the same image does not matter: a stage is named by its AS name, build. docker build stops at COPY.`,
            err: 'ERROR: failed to build: failed to solve: failed to compute cache key: failed to calculate checksum of ref ilkhc7zggbanog7x1s8mqgk3z::3wtlnjlh6lkgc3fv2eh9qbr5c: "/venv": not found' },
          { uses: ['df.stage', 'df.base'], test: not('df.stage', SLIM),
            why: `--from=${SLIM} names an image, not a stage, so COPY copies from that image as published, which has no /venv. The venv lives in the stage named build. docker build stops at COPY.`,
            err: 'ERROR: failed to build: failed to solve: failed to compute cache key: failed to calculate checksum of ref ilkhc7zggbanog7x1s8mqgk3z::j9ebasyt0mtir7v5owezjzxwb: "/venv": not found' },
        ] },
      { id: 'l_ship', from: 'df', to: 'image', label: 'last stage',
        ok: 'The last stage starts from python:3.15-slim and holds the app and /venv, with no compilers: 250 MB.',
        rules: [
          { uses: ['df.base', 'df.stage'], test: not('df.base', ALPINE),
            why: (get) => `${fromStage(get) ? '' : 'Once COPY --from names the stage build: '}the image builds and is small, 126 MB, but psycopg does not load. Its compiled part came from the build stage, built for glibc, and python:3.15-alpine has musl, so import psycopg fails. Ship the venv on an image from the same family it was built in.`.replace(/^t/, 'T'),
            err: ['ImportError: no pq wrapper available.', 'Attempts made:',
              "- couldn't import psycopg 'c' implementation: No module named 'psycopg_c'",
              "- couldn't import psycopg 'binary' implementation: cannot import name 'pq' from 'psycopg_binary' (/venv/lib/python3.15/site-packages/psycopg_binary/__init__.py)",
              "- couldn't import psycopg 'python' implementation: libpq library not found"] },
          { uses: ['df.base', 'df.stage'], test: not('df.base', FULL),
            why: (get) => `${fromStage(get) ? '' : 'Once COPY --from names the stage build: '}the image works, but the last stage starts from the full python:3.15 image, so the compilers ship too and the image is 1.67 GB, far over 400 MB. Start the last stage from python:3.15-slim.`.replace(/^t/, 'T'),
            err: ['IMAGE                                 ID             DISK USAGE   CONTENT SIZE   EXTRA',
              'registry.example.com/shop/notes:3.1   8f0965c483b3       1.67GB          418MB        '] },
        ] },
      { id: 'l_run', from: 'term', to: 'image', label: 'docker run',
        ok: '/venv/bin/python runs in the slim image, and psycopg imports: 3.3.10.', rules: [] },
    ],
    route: ['l_build', 'l_ship', 'l_run'],
    solution: { 'df.base': SLIM, 'df.stage': 'build' },
    command: `docker build -q -t ${IMAGE}:3.1 .\ndocker image ls ${IMAGE}:3.1\ndocker run --rm ${IMAGE}:3.1 \\\n  /venv/bin/python -c 'import psycopg; print(psycopg.__version__)'`,
    stdout: OUT_9,
  },
];

// The pack the Builder pages read. Every file in this folder exports one.
export const PACK = {
  key: 'docker',
  order: 20,
  title: 'Container Builder',
  // The nine stages build one app's stack: each keeps what the last one built.
  grows: true,
  blurb: 'Build an image, push it, publish its port, keep its data, add a database and ship it with Compose.',
  topics: ['docker', 'podman'],
  scenarios: SCENARIOS,
};
