// The five Secrets Builder scenarios, easy to hard. Each one follows a
// password from where it is kept to the process that uses it: a Kubernetes
// Secret read as a variable and as a file, the same Secret encrypted for Git
// with SOPS and age, the value pulled from OpenBao by the External Secrets
// Operator, a rotation that reaches every pod before the old password goes,
// and a leaked token contained in Git and in image history.
//
// Every message was checked on a kind cluster running Kubernetes 1.37.0 (the
// newest kind node image), with SOPS 3.13.3, age 1.4.0, External Secrets
// Operator 3.0.0, an OpenBao 2.7.4 dev server inside the cluster,
// git-filter-repo 2.47.0, BuildKit 0.35.2 and npm from node:26. ESO 3.0.0
// writes only a generic message into the ExternalSecret's status (could not
// get secret data from provider), so the messages quote the controller log
// for the cause. A message quotes a tool word for word only where the tool
// printed that text. In six lab runs the kubelet updated a Secret volume 39
// to 69 seconds after the Secret changed.

const PASSWORD = 'example-token-7f3a';
const NEW_PASSWORD = 'example-token-9c41';
const RECIPIENT = 'age1pq1s0gu...hz6zg';
const IDENTITY = 'AGE-SECRET-KEY-PQ-142C...';
const is = (ref, want) => (get) => get(ref) === want;

const SECRET_FILE = `apiVersion: v1
kind: Secret
metadata:
  name: db-credentials
type: Opaque
{{field}}:
  {{key}}: ${PASSWORD}`;

const POD = `apiVersion: v1
kind: Pod
metadata:
  name: app
spec:
  containers:
    - name: app
      image: registry.example.com/app:1.0
      env:
        - name: DB_PASSWORD
          valueFrom:
            secretKeyRef:
              name: db-credentials
              key: {{envkey}}
      volumeMounts:
        - name: db
          mountPath: {{mount}}
          readOnly: true
  volumes:
    - name: db
      secret:
        secretName: db-credentials`;

const POD_GIVEN = { envkey: 'password', mount: '/etc/db' };

// Scenario 1. A Secret the API server rejects does not exist, and a pod whose
// Secret volume cannot mount waits in ContainerCreating before it ever reads
// its environment. Kubernetes 1.37.0 printed every quoted message.
const secretMissing = 'The API server rejects the Secret: Secret in version "v1" cannot be handled as a Secret: illegal base64 data at input byte 7. Values under data must be base64 encoded, and ' +
  `${PASSWORD} is plain text. With no Secret db-credentials, the pod waits in ContainerCreating: MountVolume.SetUp failed for volume "db" : secret "db-credentials" not found.`;
const secretOk = (get) => get('secret.field') === 'stringData';
const envOk = (get) => secretOk(get) && get('pod.envkey') === get('secret.key');
const started = (get, text) => (envOk(get) ? text : `Once the container starts, ${text.charAt(0).toLowerCase()}${text.slice(1)}`);

// Scenario 2. SOPS reads .sops.yaml only when it encrypts. These are the
// SOPS 3.13.3 messages; the recipient and identity are shortened on the card.
const PATH_RIGHT = 'secrets/.*\\.yaml$';
const FIELDS_RIGHT = '^(data|stringData)$';
const encrypting = (get) => get('term.cmd') !== 'sops decrypt -i';
const ruleOk = (get) => get('cfg.path') === PATH_RIGHT && get('cfg.recipient') === RECIPIENT;
const sopsRan = (get) => ruleOk(get) && get('term.cmd') === 'sops encrypt -i';
const sealed = (get) => sopsRan(get) && get('cfg.fields') === FIELDS_RIGHT;

// Scenario 3. The checks run in the order ESO works: find the store, read
// the entry, write the Secret.
const refOk = (get) => get('es.kind') === 'SecretStore';
const storeOk = (get) => get('store.mount') === 'secret';
const reached = (get) => refOk(get) && storeOk(get);
const fetched = (get) => reached(get) && get('es.key') === 'shop/db' && get('es.prop') !== 'db_password';
const SYNC_ERROR = ' The ExternalSecret shows SecretSyncedError (could not get secret data from provider), and the controller log says';
const KEPT = ' The Secret db-credentials keeps the value you applied by hand.';

// Scenario 4. Who restarts, and when the old password goes.
const RESTARTS = ['api report', 'api', 'worker', 'api worker report'];
const restarts = (get, name) => get('plan.restart').split(' ').includes(name);
const REVOKE_RIGHT = 'once api, worker and report use the new one';

// Scenario 5. BuildKit 0.35.2 mounted nothing for a secret id the build did
// not offer, and it did not stop the build.
const RUN_RIGHT = 'RUN --mount=type=secret,id=npm_token,env=NPM_TOKEN npm ci';
const FLAG_RIGHT = '--secret id=npm_token,env=NPM_TOKEN';
const LOAD_RIGHT = 'export NPM_TOKEN=$(bao kv get -field=token secret/ci/npm)';
const NO_TOKEN = ' npm ci sends no valid token, npm.example.com refuses the download, and the build stops at that step.';

export const SCENARIOS = [
  {
    key: 'env_and_file',
    title: 'Hand a Pod Its Password as a Variable and a File',
    goal: 'The app starts with the password in DB_PASSWORD and in the file /etc/db/password.',
    story: 'A Secret holds a few keys and their values. A pod can read one key as an environment variable, or mount the whole Secret as a folder with one file per key. Both name the Secret and the key, and both fail when the name or the key is wrong.',
    facts: [`The app reads the password twice: from the environment variable DB_PASSWORD, and from the file /etc/db/password. The password is ${PASSWORD}.`,
      'Under data, every value must be base64 encoded. Under stringData you write plain text, and the API server encodes it for you.',
      'A Secret volume puts each key of the Secret into mountPath as one file, named after the key.',
      'secretKeyRef.key names a key inside the Secret. Key names and file names are case sensitive.',
      'Everything runs in the namespace default.'],
    success: `The app starts and logs in. kubectl get secret db-credentials shows data.password as ZXhhbXBsZS10b2tlbi03ZjNh: the same value, base64 encoded, not encrypted.`,
    learn: [{ label: 'Secrets', href: '/docs/secrets/' }, { label: 'Kubernetes Resources', href: '/docs/kubernetes_resources/' }],
    verb: 'Start Pod', output: 'kubectl Output', zone: 'Namespace default',
    parts: [
      { id: 'pod', kind: 'Pod', name: 'app', x: 1, y: 1, fixed: true, yaml: POD,
        options: { envkey: ['password', 'PASSWORD', 'DB_PASSWORD'], mount: ['/etc/db', '/etc/db/password'] } },
      { id: 'secret', kind: 'Secret', name: 'db-credentials', x: 2, y: 1, yaml: SECRET_FILE,
        options: { field: ['stringData', 'data'], key: ['password', 'PASSWORD', 'db-password'] } },
    ],
    links: [
      { id: 'l1_env', from: 'pod', to: 'secret', label: 'env DB_PASSWORD', kind: 'ref',
        ok: 'The kubelet reads the key password from db-credentials and sets DB_PASSWORD when the container starts.',
        rules: [
          { uses: ['secret.field'], test: secretOk, why: secretMissing },
          { uses: ['pod.envkey', 'secret.key'], test: (get) => get('pod.envkey') === get('secret.key'),
            why: (get) => {
              const key = get('pod.envkey');
              const base = `The pod stays in CreateContainerConfigError: couldn't find key ${key} in Secret default/db-credentials.`;
              if (key === 'DB_PASSWORD') return `${base} DB_PASSWORD is the variable's name in the container; key names the key inside the Secret.`;
              return key.toLowerCase() === get('secret.key').toLowerCase() ? `${base} Key names are case sensitive.` : base;
            } },
        ] },
      { id: 'l1_file', from: 'pod', to: 'secret', label: 'file /etc/db/password', kind: 'ref',
        ok: 'The kubelet mounts db-credentials at /etc/db, so the key password is the file /etc/db/password.',
        rules: [
          { uses: ['secret.field'], test: secretOk, why: secretMissing },
          { uses: ['pod.mount', 'pod.envkey', 'secret.key'], test: is('pod.mount', '/etc/db'),
            why: (get) => `The volume puts each key into mountPath as a file, so the key ${get('secret.key')} becomes /etc/db/password/${get('secret.key')}, and /etc/db/password is a directory. ${
              started(get, 'The app\'s read of /etc/db/password fails: Is a directory.')}` },
          { uses: ['secret.key', 'pod.envkey'], test: is('secret.key', 'password'),
            why: (get) => `The key ${get('secret.key')} becomes the file /etc/db/${get('secret.key')}. ${
              started(get, `The app opens /etc/db/password and finds no such file.${get('secret.key') === 'PASSWORD' ? ' File names are case sensitive.' : ''}`)}` },
        ] },
    ],
    route: ['l1_env', 'l1_file'],
    solution: { 'secret.field': 'stringData', 'secret.key': 'password', 'pod.envkey': 'password', 'pod.mount': '/etc/db' },
  },
  {
    key: 'sops',
    title: 'Encrypt the Secret for Git With SOPS and Age',
    goal: 'The Secret goes into Git with its password encrypted and everything else readable, and Sam cannot read the password.',
    story: 'A Secret in Git must never hold its value in plain text: every clone keeps every commit. SOPS encrypts the values you choose and leaves the keys readable, so reviewers still see what changed. age supplies the keys: you encrypt to a public recipient, and only the matching private identity decrypts.',
    facts: [`Keys are shortened on the cards. With age v1.4.0, age-keygen writes a post-quantum identity that starts AGE-SECRET-KEY-PQ-1, and its public recipient starts age1pq1 and runs to about 2,000 characters. Your recipient is ${RECIPIENT}.`,
      'SOPS reads .sops.yaml when it encrypts. It uses the first rule whose path_regex matches the file\'s path, here secrets/db-credentials.yaml.',
      'encrypted_regex names the keys whose values SOPS encrypts. Every other value stays plain text.',
      'sops encrypt -i rewrites the file in place. Without -i, SOPS prints the result to the terminal and leaves the file as it was.',
      'Sam joined the team today. The file is encrypted only to your recipient.'],
    success: 'The push carries the password as ENC[AES256_GCM,...], and sops decrypt with your identity prints it back.',
    learn: [{ label: 'Secrets', href: '/docs/secrets/' }, { label: 'Git', href: '/docs/git/' }],
    verb: 'Encrypt and Push', output: 'Terminal', zone: 'Your Clone',
    parts: [
      { id: 'term', kind: 'Terminal', name: 'you', lang: 'Shell', x: 1, y: 1, fixed: true,
        yaml: '# In your clone of shop-config.git:\n{{cmd}} secrets/db-credentials.yaml\ngit add .sops.yaml secrets/\ngit commit -m "Add the database password"\ngit push',
        options: { cmd: ['sops encrypt -i', 'sops encrypt', 'sops decrypt -i'] } },
      { id: 'keys', kind: 'Key', name: 'keys.txt', lang: 'age Identity', x: 1, y: 2, fixed: true,
        yaml: `# Your age identity. SOPS reads it from\n# your config folder; it never goes in Git.\n# public key: ${RECIPIENT}\n${IDENTITY}`, options: {} },
      { id: 'file', kind: 'File', name: 'db-credentials.yaml', lang: 'YAML', x: 2, y: 1, fixed: true,
        yaml: `# secrets/db-credentials.yaml, before SOPS\napiVersion: v1\nkind: Secret\nmetadata:\n  name: db-credentials\ntype: Opaque\nstringData:\n  password: ${PASSWORD}`, options: {} },
      { id: 'cfg', kind: 'File', name: '.sops.yaml', lang: 'YAML', x: 2, y: 2,
        yaml: '# At the root of the repository.\ncreation_rules:\n  - path_regex: {{path}}\n    encrypted_regex: {{fields}}\n    age: {{recipient}}',
        options: { path: [PATH_RIGHT, '^db-credentials\\.yaml$', '\\.json$'], fields: [FIELDS_RIGHT, '^data$', '^metadata$'],
          recipient: [RECIPIENT, IDENTITY] } },
      { id: 'repo', kind: 'Repo', name: 'shop-config.git', x: 3, y: 1, fixed: true, outside: true,
        yaml: '# The team\'s repository. Everyone on the\n# team can clone it.', options: {} },
      { id: 'sam', kind: 'Laptop', name: 'sam', lang: 'Shell', x: 3, y: 2, fixed: true, outside: true,
        yaml: '# Sam has an age identity, but not yours.\ngit pull\ncat secrets/db-credentials.yaml\nsops decrypt secrets/db-credentials.yaml', options: {} },
    ],
    links: [
      { id: 'l2_rule', from: 'term', to: 'cfg', label: 'creation rule', kind: 'ref',
        ok: 'SOPS finds the rule for secrets/db-credentials.yaml.',
        rules: [
          { uses: ['cfg.path', 'term.cmd'], test: is('cfg.path', PATH_RIGHT),
            why: (get) => {
              const why = get('cfg.path') === '\\.json$'
                ? 'The rule matches only paths that end in .json, and the file is YAML.'
                : 'The ^ anchors the rule to the start of the path, and the path SOPS sees is secrets/db-credentials.yaml, so it never matches.';
              return encrypting(get)
                ? `SOPS stops: error loading config: no matching creation rules found. ${why} The file stays plain text, and the push publishes the password.`
                : `When you encrypt, SOPS stops: error loading config: no matching creation rules found. ${why}`;
            } },
        ] },
      { id: 'l2_key', from: 'cfg', to: 'keys', label: 'recipient', kind: 'ref',
        ok: 'The rule encrypts to your public recipient. Your private identity stays in your config folder.',
        rules: [
          { uses: ['cfg.recipient', 'cfg.path', 'term.cmd'], test: is('cfg.recipient', RECIPIENT),
            why: (get) => `${!encrypting(get) ? 'When you encrypt, SOPS stops' : (get('cfg.path') === PATH_RIGHT ? 'SOPS stops' : 'Once a rule matches, SOPS stops')}: failed to parse input, unknown recipient type: "${IDENTITY}". That is your private identity, not your public recipient, and git add .sops.yaml commits it: anyone with a clone could decrypt every file encrypted to you. Treat that identity as leaked and make a new one.` },
        ] },
      { id: 'l2_enc', from: 'term', to: 'file', label: 'encrypts',
        ok: 'SOPS encrypts the value under stringData in place. kind, metadata and the key name password stay readable.',
        rules: [
          { uses: ['term.cmd', 'cfg.path', 'cfg.recipient'], test: is('term.cmd', 'sops encrypt -i'),
            why: (get) => {
              if (get('term.cmd') === 'sops decrypt -i') return 'sops decrypt -i stops: sops metadata not found. The file was never encrypted, so it stays plain text, and the push publishes the password.';
              return ruleOk(get)
                ? 'Without -i, sops encrypt prints the encrypted file to the terminal and leaves secrets/db-credentials.yaml as plain text. The push publishes the password.'
                : 'Without -i, sops encrypt never writes to the file. It stays plain text, and the push publishes the password.';
            } },
          { uses: ['cfg.fields', 'cfg.path', 'cfg.recipient'], test: is('cfg.fields', FIELDS_RIGHT),
            why: (get) => {
              const what = get('cfg.fields') === '^data$'
                ? 'The Secret keeps its password under stringData, and ^data$ matches only data.'
                : '^metadata$ encrypts the Secret\'s name and leaves stringData alone.';
              const result = `SOPS adds its sops: block, and sops filestatus reports {"encrypted":true}, but password: ${PASSWORD} stays plain text, and the push publishes it.`;
              return ruleOk(get) ? `${what} ${result}` : `${what} Once SOPS runs, it adds its sops: block, but password: ${PASSWORD} stays plain text.`;
            } },
        ] },
      { id: 'l2_push', from: 'term', to: 'repo', label: 'git push', ok: 'The commit reaches shop-config.git.', rules: [] },
      { id: 'l2_sam', from: 'sam', to: 'repo', label: 'must not read', kind: 'deny', needs: ['cfg'],
        ok: 'Sam sees kind: Secret, the name db-credentials and the key password, and the value reads ENC[AES256_GCM,...]. sops decrypt fails: Failed to get the data key required to decrypt the SOPS file, because no identity matched any of the recipients. To let Sam in, someone who can decrypt adds Sam\'s recipient to .sops.yaml and runs sops updatekeys on the file; Sam cannot do it alone.',
        rules: [
          { uses: ['term.cmd', 'cfg.path', 'cfg.recipient', 'cfg.fields'], test: sealed,
            why: (get) => (sopsRan(get)
              ? `Sam sees the sops: block and still reads password: ${PASSWORD} in plain text, and so does everyone who can clone the repository.`
              : `Sam reads password: ${PASSWORD} in plain text, and so does everyone who can clone the repository. Rotate it, then encrypt the new one.`) },
        ] },
    ],
    route: ['l2_rule', 'l2_key', 'l2_enc', 'l2_push'],
    solution: { 'cfg.path': PATH_RIGHT, 'cfg.fields': FIELDS_RIGHT, 'cfg.recipient': RECIPIENT, 'term.cmd': 'sops encrypt -i' },
  },
  {
    key: 'external_secrets',
    title: 'Sync the Password From OpenBao With External Secrets',
    goal: 'ESO copies the password from OpenBao into the Secret db-credentials, and a change in OpenBao reaches it within 15 minutes.',
    story: 'The password now lives in OpenBao, a secrets store, and nobody applies the Secret by hand any more. The External Secrets Operator (ESO) reads the store and writes the Kubernetes Secret. A SecretStore says where the store is and how to log in, and an ExternalSecret says which entry to read and which Secret to write.',
    facts: ['OpenBao runs as a dev server inside the lab at http://bao.bao.svc:8200, with a KV version 2 engine at the mount secret. The Secret bao-token holds a token ESO logs in with.',
      'The entry shop/db holds two fields, password and username.',
      'In a SecretStore, path names the KV mount. For version 2, ESO adds the data/ part of the path itself. remoteRef.key is the entry\'s path under the mount, and property is one of its fields.',
      'A SecretStore serves ExternalSecrets in its own namespace. A ClusterSecretStore is a different kind, with no namespace.',
      'The pod you built reads the Secret db-credentials, key password.',
      'refreshInterval sets how often ESO reads the store again. The default is 1h, and 0s fetches the value once. The rule: a changed value reaches the Secret within 15 minutes.'],
    success: 'kubectl get externalsecret db-credentials shows SecretSynced and READY True. ESO writes the password from shop/db into db-credentials, and the pod reads it.',
    learn: [{ label: 'Secrets', href: '/docs/secrets/' }, { label: 'Kubernetes Security', href: '/docs/kubernetes_security/' }],
    verb: 'Sync Secret', output: 'kubectl Output', zone: 'Namespace default',
    parts: [
      { id: 'pod', kind: 'Pod', name: 'app', x: 1, y: 1, fixed: true, yaml: POD, given: POD_GIVEN, options: {} },
      { id: 'secret', kind: 'Secret', name: 'db-credentials', x: 2, y: 1, fixed: true,
        yaml: '# The Secret the pod reads. You applied it\n# by hand before; now ESO takes it over.\napiVersion: v1\nkind: Secret\nmetadata:\n  name: db-credentials\n  namespace: default', options: {} },
      { id: 'es', kind: 'ExternalSecret', icon: 'key', name: 'db-credentials', x: 3, y: 1,
        yaml: 'apiVersion: external-secrets.io/v1\nkind: ExternalSecret\nmetadata:\n  name: db-credentials\n  namespace: default\nspec:\n  refreshInterval: {{every}}\n  secretStoreRef:\n    kind: {{kind}}\n    name: bao\n  target:\n    name: {{target}}\n  data:\n    - secretKey: password\n      remoteRef:\n        key: {{key}}\n        property: {{prop}}',
        options: { every: ['10m', '1h', '0s'], kind: ['SecretStore', 'ClusterSecretStore'], target: ['db-credentials', 'shop-db'],
          key: ['shop/db', 'shop/database', 'db'], prop: ['password', 'username', 'db_password'] } },
      { id: 'store', kind: 'SecretStore', icon: 'lock', name: 'bao', x: 4, y: 1,
        yaml: 'apiVersion: external-secrets.io/v1\nkind: SecretStore\nmetadata:\n  name: bao\n  namespace: default\nspec:\n  provider:\n    vault:\n      server: http://bao.bao.svc:8200\n      path: {{mount}}\n      version: v2\n      auth:\n        tokenSecretRef:\n          name: bao-token\n          key: token',
        options: { mount: ['secret', 'secret/data'] } },
      { id: 'bao', kind: 'OpenBao', icon: 'server', name: 'bao', lang: 'Shell', x: 5, y: 1, fixed: true, outside: true,
        yaml: `$ bao kv get -mount=secret shop/db\n...\n====== Data ======\nKey         Value\n---         -----\npassword    ${PASSWORD}\nusername    shop`, options: {} },
    ],
    links: [
      { id: 'l3_ref', from: 'es', to: 'store', label: 'secretStoreRef', kind: 'ref',
        ok: 'The ExternalSecret names the SecretStore bao in its own namespace.',
        rules: [
          { uses: ['es.kind'], test: refOk,
            why: `ESO looks for a ClusterSecretStore named bao and finds none: bao is a SecretStore.${SYNC_ERROR} ClusterSecretStore.external-secrets.io "bao" not found.${KEPT}` },
        ] },
      { id: 'l3_store', from: 'store', to: 'bao', label: 'logs in',
        ok: 'ESO logs in to OpenBao with the token and reads from the KV mount secret.',
        rules: [
          { uses: ['store.mount', 'es.kind'], test: storeOk,
            why: (get) => `The SecretStore still shows Valid, because ESO checks only that it can log in. path names the mount, secret, and ESO adds data/ itself for version 2, so with secret/data it reads the wrong path.${
              refOk(get) ? `${SYNC_ERROR} Secret does not exist.${KEPT}` : ''}` },
        ] },
      { id: 'l3_read', from: 'es', to: 'bao', label: 'remoteRef', needs: ['store'],
        ok: 'ESO reads the field password of the entry shop/db.',
        rules: [
          { uses: ['es.key', 'es.kind', 'store.mount'], test: is('es.key', 'shop/db'),
            why: (get) => `OpenBao has no entry ${get('es.key')} under the mount secret; the entry is shop/db.${
              get('es.key') === 'db' ? ' key is the full path under the mount.' : ''}${reached(get) ? `${SYNC_ERROR} Secret does not exist.${KEPT}` : ''}` },
          { uses: ['es.prop', 'es.key', 'es.kind', 'store.mount', 'es.target'], test: is('es.prop', 'password'),
            why: (get) => (get('es.prop') === 'username'
              ? `The field username holds shop. ${fetched(get) ? 'ESO syncs without an error' : 'Once ESO reads the entry, it syncs without an error'}, and the key password in the Secret it writes holds shop${
                get('es.target') === 'db-credentials' ? ', so the app\'s login fails' : ''}.`
              : `The entry shop/db has the fields password and username, not db_password.${
                reached(get) && get('es.key') === 'shop/db' ? `${SYNC_ERROR} cannot find secret data for key: "db_password".${KEPT}` : ''}`) },
        ] },
      { id: 'l3_write', from: 'es', to: 'secret', label: 'writes',
        ok: 'ESO takes over the Secret db-credentials you applied by hand: it makes the ExternalSecret its owner, replaces its data with the password from shop/db, and reads the store again every 10 minutes.',
        rules: [
          { uses: ['es.target', 'es.kind', 'store.mount', 'es.key', 'es.prop'], test: is('es.target', 'db-credentials'),
            why: (get) => `${fetched(get) ? 'ESO writes a new Secret shop-db' : 'Once ESO reads the entry, it writes a new Secret shop-db'}, and the pod still reads db-credentials, which keeps the value you applied by hand. A change in OpenBao never reaches it.` },
          { uses: ['es.every'], test: is('es.every', '10m'),
            why: (get) => (get('es.every') === '0s'
              ? 'With refreshInterval 0s, ESO fetches the value once and never reads the store again, so a changed password never reaches the Secret.'
              : 'refreshInterval 1h reads the store once an hour, so a changed password can take up to an hour to reach the Secret. The rule is 15 minutes.') },
        ] },
      { id: 'l3_pod', from: 'pod', to: 'secret', label: 'reads', kind: 'ref',
        ok: 'The pod reads the key password from db-credentials, as before.', rules: [] },
    ],
    route: ['l3_ref', 'l3_store', 'l3_read', 'l3_write', 'l3_pod'],
    solution: { 'es.every': '10m', 'es.kind': 'SecretStore', 'es.target': 'db-credentials', 'es.key': 'shop/db', 'es.prop': 'password',
      'store.mount': 'secret' },
  },
  {
    key: 'rotation',
    title: 'Rotate the Password Without an Outage',
    goal: `Every app uses ${NEW_PASSWORD} before the old password is revoked, and worker keeps its jobs.`,
    story: 'Rotation is a procedure, not a command: add the new password, publish it, make every consumer use it, check, and only then revoke the old one. Three apps read the same Secret in three ways, and a new value does not reach all of them the same way. Revoke too early and the apps still on the old password lose the database.',
    facts: ['The database accepts both passwords until you revoke the old one.',
      'bao kv put writes a new version that holds only the fields you give. bao kv patch changes the fields you give and keeps the rest.',
      'An environment variable from a Secret is read once, when the container starts.',
      'The kubelet updates a Secret volume in place some time after the Secret changes, usually within a minute or two. A file mounted with subPath is never updated.',
      'Restarting worker cancels the jobs it is running, so restart it only if it would otherwise keep the old password.',
      'kubectl rollout restart deployment followed by names replaces the pods of each named Deployment.'],
    success: `api and report restart with ${NEW_PASSWORD}, worker reads it from its updated file, and you revoke the old password with nobody still using it.`,
    learn: [{ label: 'Secrets', href: '/docs/secrets/' }, { label: 'Kubernetes Resources', href: '/docs/kubernetes_resources/' }],
    verb: 'Run Rotation', output: 'Rotation Log', zone: 'Namespace default',
    parts: [
      { id: 'plan', kind: 'Runbook', icon: 'file', name: 'rotate shop-db', lang: 'Runbook', x: 1, y: 1, outside: true,
        yaml: `1. On the database, add the new password\n   ${NEW_PASSWORD}. The old one still works.\n2. bao kv {{write}} -mount=secret shop/db \\\n     password=${NEW_PASSWORD}\n3. kubectl annotate es db-credentials \\\n     force-sync=$(date +%s) --overwrite\n   Wait until the Secret holds the new value.\n4. kubectl rollout restart deployment {{restart}}\n5. Revoke the old password {{when}}.`,
        options: { write: ['patch', 'put'], restart: RESTARTS,
          when: [REVOKE_RIGHT, 'as soon as the Secret holds the new value', 'right after step 2'] } },
      { id: 'bao', kind: 'OpenBao', icon: 'server', name: 'bao', lang: 'Shell', x: 1, y: 2, fixed: true, outside: true,
        yaml: `$ bao kv get -mount=secret shop/db\n====== Data ======\nKey         Value\n---         -----\npassword    ${PASSWORD}\nusername    shop`, options: {} },
      { id: 'db', kind: 'Database', name: 'shop-db', x: 1, y: 3, fixed: true, outside: true,
        yaml: `# The shop database. During the change,\n# both passwords log in as the user shop.\nold: ${PASSWORD}\nnew: ${NEW_PASSWORD}`, options: {} },
      { id: 'es', kind: 'ExternalSecret', icon: 'key', name: 'db-credentials', x: 2, y: 2, fixed: true,
        yaml: '# The ExternalSecret you built, now also\n# mapping username for the api.\nspec:\n  refreshInterval: 10m\n  secretStoreRef:\n    kind: SecretStore\n    name: bao\n  target:\n    name: db-credentials\n  data:\n    - secretKey: password\n      remoteRef:\n        key: shop/db\n        property: password\n    - secretKey: username\n      remoteRef:\n        key: shop/db\n        property: username', options: {} },
      { id: 'secret', kind: 'Secret', name: 'db-credentials', x: 3, y: 2, fixed: true,
        yaml: '# Written by ESO from shop/db.\napiVersion: v1\nkind: Secret\nmetadata:\n  name: db-credentials\ndata:\n  password: <base64>\n  username: <base64>', options: {} },
      { id: 'api', kind: 'Deployment', name: 'api', x: 4, y: 1, fixed: true,
        yaml: '# Reads the password once, at start.\nenv:\n  - name: DB_PASSWORD\n    valueFrom:\n      secretKeyRef:\n        name: db-credentials\n        key: password', options: {} },
      { id: 'worker', kind: 'Deployment', name: 'worker', x: 4, y: 2, fixed: true,
        yaml: '# Opens /etc/db/password for every new\n# database connection.\nvolumeMounts:\n  - name: db\n    mountPath: /etc/db\nvolumes:\n  - name: db\n    secret:\n      secretName: db-credentials', options: {} },
      { id: 'report', kind: 'Deployment', name: 'report', x: 4, y: 3, fixed: true,
        yaml: '# Opens /etc/db/password for every new\n# database connection.\nvolumeMounts:\n  - name: db\n    mountPath: /etc/db/password\n    subPath: password\nvolumes:\n  - name: db\n    secret:\n      secretName: db-credentials', options: {} },
    ],
    links: [
      { id: 'l4_write', from: 'plan', to: 'bao', label: 'bao kv',
        ok: `OpenBao keeps username and stores ${NEW_PASSWORD} as a new version of shop/db.`,
        rules: [
          { uses: ['plan.write'], test: is('plan.write', 'patch'),
            why: 'bao kv put replaces every field of the entry, so shop/db now holds only password and has lost username. The ExternalSecret maps username too, so it shows SecretSyncedError, the controller log says cannot find secret data for key: "username", and the Secret db-credentials keeps the old password.' },
        ] },
      { id: 'l4_sync', from: 'es', to: 'secret', label: 'force-sync',
        ok: 'The force-sync annotation makes ESO read shop/db at once and write the new password into db-credentials.', rules: [] },
      { id: 'l4_env', from: 'secret', to: 'api', label: 'env',
        ok: 'api restarts after the Secret changes and starts with the new password in DB_PASSWORD.',
        rules: [
          { uses: ['plan.restart'], test: (get) => restarts(get, 'api'),
            why: 'api read DB_PASSWORD when its container started, and the environment of a running container never changes. Without a restart, api keeps the old password for as long as it runs.' },
        ] },
      { id: 'l4_file', from: 'secret', to: 'worker', label: 'volume',
        ok: 'The kubelet updates /etc/db/password in worker\'s pods in place, and worker\'s next connection uses the new password.',
        rules: [
          { uses: ['plan.restart'], test: (get) => !restarts(get, 'worker'),
            why: 'worker mounts the whole Secret at /etc/db, and the kubelet updates that file in place a minute or so after the Secret changes, so worker needs no restart. The restart cancels its running jobs for nothing.' },
        ] },
      { id: 'l4_sub', from: 'secret', to: 'report', label: 'subPath',
        ok: 'report restarts and mounts the new password.',
        rules: [
          { uses: ['plan.restart'], test: (get) => restarts(get, 'report'),
            why: 'A subPath mount pins the file as it was when the container started, and the kubelet\'s updates never reach it. Without a restart, report keeps the old password for as long as it runs.' },
        ] },
      { id: 'l4_revoke', from: 'plan', to: 'db', label: 'revoke',
        ok: 'You check each app, then revoke the old password. Nobody is still using it.',
        rules: [
          { uses: ['plan.when'], test: is('plan.when', REVOKE_RIGHT),
            why: (get) => (get('plan.when') === 'right after step 2'
              ? 'Right after step 2 the Secret, worker\'s file and the environment of api and report all still hold the old password. Every new database login fails until each app has the new value.'
              : 'A Secret can hold the new value while an app still uses the old one: kubectl rollout restart returns before the new pods replace the old ones, and the kubelet updates worker\'s file only a minute or so after the Secret changes. Any app still on the old password fails its next login. Check each app first.') },
        ] },
    ],
    route: ['l4_write', 'l4_sync', 'l4_env', 'l4_file', 'l4_sub', 'l4_revoke'],
    solution: { 'plan.write': 'patch', 'plan.restart': 'api report', 'plan.when': REVOKE_RIGHT },
  },
  {
    key: 'leak',
    title: 'Contain a Leaked Token',
    goal: 'The leaked token stops working, no commit holds it, and web:1.6 builds with the new token and keeps no copy of it.',
    story: 'Two days ago a teammate pushed the npm registry token in a commit, and the same token went into the image web:1.5 as a build argument. Treat it as public. A file deleted in a later commit is still in history, a build argument stays in the image history, and only revoking the token makes every copy useless.',
    facts: ['Commit 4e1c2a9 added config/ci.env with NPM_TOKEN=example-token-7f3a, and the next commit deleted the file. Both were pushed, and people have cloned since.',
      'web:1.5 was built with ARG NPM_TOKEN and --build-arg. Anyone who can pull it can read the token in docker history.',
      'npm.example.com refuses every download without a valid token. It already issued a new token, stored in OpenBao at secret/ci/npm, field token. The old token works until you revoke it. Only builds use the token, so revoking it stops nothing that is running.',
      'The .npmrc in web.git reads the token from the environment variable NPM_TOKEN. .ci/build.sh is committed to web.git too.',
      'BuildKit hands a secret to one RUN step without writing it into a layer. The build offers it with --secret id=<id>, and the step takes it with --mount=type=secret,id=<id>; the ids must match. env=<VAR> on the mount sets a variable instead of the file /run/secrets/<id>.',
      'git filter-repo runs in a fresh clone and rewrites every commit from the first one that held the file. It removes the origin remote, so you add it back before you force-push. Old clones still hold the token, and a push from one brings the old commits back, so everyone deletes their clone and clones again.'],
    success: 'The registry refuses example-token-7f3a, no commit holds it, and docker history --no-trunc registry.example.com/web:1.6 shows RUN /bin/sh -c npm ci # buildkit, with no token in it.',
    learn: [{ label: 'Secrets', href: '/docs/secrets/' }, { label: 'Git', href: '/docs/git/' }, { label: 'Docker', href: '/docs/docker/' },
      { label: 'Container Security', href: '/docs/container_security/' }],
    verb: 'Contain Leak', output: 'Response Log', zone: '',
    parts: [
      { id: 'plan', kind: 'Runbook', icon: 'file', name: 'leaked npm token', lang: 'Runbook', x: 1, y: 1,
        yaml: '# example-token-7f3a is public.\n1. {{first}}\n2. {{clean}}\n   Then force-push; everyone clones again.\n3. Build web:1.6 with the new token.',
        options: { first: ['Revoke example-token-7f3a at the registry', 'Rewrite history with git filter-repo', 'Make the repository private'],
          clean: ['git filter-repo --invert-paths --path config/ci.env', 'git revert 4e1c2a9', 'git commit --amend'] } },
      { id: 'repo', kind: 'Repo', name: 'web.git', lang: 'git log', x: 2, y: 1, fixed: true, outside: true,
        yaml: '$ git log --oneline --stat\n9b07d31 Remove ci.env\n  config/ci.env | 1 -\n4e1c2a9 Add CI settings\n  config/ci.env | 1 +\n...', options: {} },
      { id: 'npm', kind: 'Registry', name: 'npm.example.com', x: 3, y: 1, fixed: true, outside: true,
        yaml: '# Tokens for the team\'s packages:\nexample-token-7f3a   active, leaked\nexample-token-c2d9   active, new', options: {} },
      { id: 'old', kind: 'Image', name: 'web:1.5', lang: 'docker history', x: 3, y: 2, fixed: true,
        yaml: '$ docker history --no-trunc \\\n    registry.example.com/web:1.5\nRUN |1 NPM_TOKEN=example-token-7f3a\n  /bin/sh -c npm ci # buildkit\nARG NPM_TOKEN=example-token-7f3a', options: {} },
      { id: 'build', kind: 'Terminal', name: '.ci/build.sh', lang: 'Shell', x: 1, y: 2, fixed: true,
        yaml: '# Runs on the CI runner, which can read\n# secret/ci/npm in OpenBao.\n{{load}}\ndocker build {{flag}} \\\n  -t registry.example.com/web:1.6 .\ndocker push registry.example.com/web:1.6',
        options: { load: [LOAD_RIGHT, 'export NPM_TOKEN=example-token-c2d9'],
          flag: [FLAG_RIGHT, '--secret id=npmrc,env=NPM_TOKEN', '--build-arg NPM_TOKEN'] } },
      { id: 'df', kind: 'File', name: 'Dockerfile', lang: 'Dockerfile', x: 2, y: 2,
        yaml: '# syntax=docker/dockerfile:1\nFROM registry.example.com/node:26\nWORKDIR /app\n# .npmrc: _authToken=${NPM_TOKEN}\nCOPY .npmrc package.json package-lock.json ./\n{{run}}\nCOPY . .\nCMD ["node", "server.js"]',
        options: { run: [RUN_RIGHT, 'RUN --mount=type=secret,id=npm_token npm ci', 'RUN npm ci'] } },
    ],
    links: [
      { id: 'l5_revoke', from: 'plan', to: 'npm', label: 'revoke',
        ok: 'The registry refuses example-token-7f3a from now on, so every copy of it is useless.',
        rules: [
          { uses: ['plan.first'], test: is('plan.first', 'Revoke example-token-7f3a at the registry'),
            why: (get) => (get('plan.first') === 'Make the repository private'
              ? 'The token still works. Everyone who cloned the repository or pulled web:1.5 while they were readable already has it. Revoke it first.'
              : 'The token still works. A rewrite changes only the repository you push to; the clones, forks and CI caches made since the push, and the image web:1.5, still hold it. Revoke it first, then clean up.') },
        ] },
      { id: 'l5_old', from: 'old', to: 'npm', label: 'old token', kind: 'ref',
        ok: 'web:1.5 still shows the old token in its history, and the registry refuses it.',
        rules: [
          { uses: ['plan.first'], test: is('plan.first', 'Revoke example-token-7f3a at the registry'),
            why: 'Anyone who can pull web:1.5 can run docker history and read NPM_TOKEN=example-token-7f3a, and the token still works.' },
        ] },
      { id: 'l5_clean', from: 'plan', to: 'repo', label: 'history',
        ok: 'git filter-repo removes config/ci.env from every commit. After the force-push, a fresh clone holds no copy of the old token.',
        rules: [
          { uses: ['plan.clean'], test: is('plan.clean', 'git filter-repo --invert-paths --path config/ci.env'),
            why: (get) => (get('plan.clean') === 'git revert 4e1c2a9'
              ? 'git revert only adds a commit on top, here with nothing to undo because the file is already deleted, and changes no commit before it. Commit 4e1c2a9 still holds config/ci.env with the token, and git log -p shows it to anyone with a clone.'
              : 'git commit --amend replaces only the last commit, the one that deleted config/ci.env. Commit 4e1c2a9 still holds the token.') },
        ] },
      { id: 'l5_build', from: 'build', to: 'df', label: 'secret',
        ok: 'The build reads the new token from OpenBao and hands it to the npm ci step as NPM_TOKEN, and no layer or history line keeps it.',
        rules: [
          { uses: ['build.load'], test: is('build.load', LOAD_RIGHT),
            why: '.ci/build.sh is committed to web.git, so the new token goes into Git, the same leak as two days ago. Read it from OpenBao when the job runs.' },
          { uses: ['build.flag', 'df.run'], test: is('build.flag', FLAG_RIGHT),
            why: (get) => {
              if (get('build.flag') === '--build-arg NPM_TOKEN') return `The Dockerfile declares no ARG NPM_TOKEN, so the build argument never reaches a RUN step.${NO_TOKEN} A build argument reaches a RUN step only through ARG NPM_TOKEN, and then the token lands in the image history, the way web:1.5 shows it.`;
              return get('df.run') === 'RUN npm ci'
                ? `The build offers a secret with the id npmrc, and no RUN step mounts it.${NO_TOKEN}`
                : `The build offers a secret with the id npmrc, and the RUN step asks for npm_token. BuildKit mounts nothing and does not stop.${NO_TOKEN}`;
            } },
          { uses: ['df.run'], test: is('df.run', RUN_RIGHT),
            why: (get) => (get('df.run') === 'RUN npm ci'
              ? `The RUN step mounts no secret, so NPM_TOKEN is not set inside it.${NO_TOKEN}`
              : `Without env=NPM_TOKEN, BuildKit mounts the token as the file /run/secrets/npm_token, and NPM_TOKEN is not set. .npmrc reads the variable, so${NO_TOKEN}`) },
        ] },
      { id: 'l5_npm', from: 'df', to: 'npm', label: 'npm ci',
        ok: 'npm ci downloads the packages with the new token.', rules: [] },
    ],
    route: ['l5_revoke', 'l5_old', 'l5_clean', 'l5_build', 'l5_npm'],
    solution: { 'plan.first': 'Revoke example-token-7f3a at the registry', 'plan.clean': 'git filter-repo --invert-paths --path config/ci.env',
      'build.load': LOAD_RIGHT, 'build.flag': FLAG_RIGHT, 'df.run': RUN_RIGHT },
  },
];

export const PACK = {
  key: 'secrets',
  order: 24,
  title: 'Secrets Builder',
  blurb: 'Get a password from where it is kept to the pod that uses it, rotate it, and contain a leak.',
  topics: ['secrets'],
  scenarios: SCENARIOS,
};
