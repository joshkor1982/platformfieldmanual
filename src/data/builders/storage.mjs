// The five Storage Builder scenarios, easy to hard. Each one adds a layer to
// the one before: a pod mounts a claim, a StorageClass provisions the volume,
// a claim binds to a volume an administrator made, a StatefulSet gives each
// replica its own disk, and a snapshot and a reclaim policy keep the data.
//
// The parts, fields and rules work as in kubernetes.mjs. A message quotes a
// tool word for word only where the tool prints that text; the wording was
// checked against the Kubernetes, external-provisioner and external-snapshotter
// sources, and the failures were reproduced on a kind cluster.

const is = (ref, want) => (get) => get(ref) === want;

const POD_NOTES = `apiVersion: v1
kind: Pod
metadata:
  name: notes
spec:
  containers:
    - name: notes
      image: registry.example.com/notes:1.0
      volumeMounts:
        - name: {{mount}}
          mountPath: {{path}}
  volumes:
    - name: storage
      persistentVolumeClaim:
        claimName: {{claim}}`;

const NOTES_GIVEN = { mount: 'storage', path: '/var/lib/notes', claim: 'notes-data' };

const PVC_NOTES = `apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: notes-data
spec:
  storageClassName: {{cls}}
  accessModes: [ReadWriteOnce]
  resources:
    requests:
      storage: {{size}}`;

const LONGHORN_CSI = `# Longhorn, installed with Helm. Some columns left out.
$ kubectl get csidrivers
NAME                 ATTACHREQUIRED
driver.longhorn.io   true`;

const STORAGE_CLASS = `apiVersion: storage.k8s.io/v1
kind: StorageClass
metadata:
  name: longhorn
provisioner: {{provisioner}}
reclaimPolicy: Delete
volumeBindingMode: Immediate
parameters:
  numberOfReplicas: "3"`;

// Pod to claim: the mount names a volume of the pod, the volume names the
// claim, and the mount path is where the app writes. Rules run in the order a
// cluster checks them: the API server first, then the scheduler, then the app.
const mount = {
  id: 'l_mount', from: 'pod', to: 'pvc', label: 'mounts',
  ok: 'The pod mounts the claim notes-data at /var/lib/notes, where the app writes.',
  rules: [
    { uses: ['pod.mount'], test: is('pod.mount', 'storage'),
      why: (get) => `The API server rejects the Pod: spec.containers[0].volumeMounts[0].name: Not found: "${get('pod.mount')}". A volumeMount names a volume of the same pod, here storage. ${
        get('pod.mount') === 'notes-data' ? 'notes-data is the claim the volume points to.' : 'notes is the name of the pod and its container.'}` },
    { uses: ['pod.claim'], test: is('pod.claim', 'notes-data'),
      why: (get) => `The pod stays Pending, and its events say persistentvolumeclaim "${get('pod.claim')}" not found.${
        get('pod.claim').startsWith('pvc-') ? ' pvc-4b1e9a60 is the PersistentVolume. A pod names the claim, and the claim leads to the volume.' : ' The claim is named notes-data.'}` },
    { uses: ['pod.path'], test: is('pod.path', '/var/lib/notes'),
      why: (get) => `The pod runs, but the app writes to /var/lib/notes, which is now the container's own filesystem. The disk sits empty at ${get('pod.path')}, and the notes vanish when the container restarts or the pod is replaced.` },
  ],
};

export const SCENARIOS = [
  {
    key: 'mount',
    title: 'Mount a Disk That Outlives the Pod',
    goal: 'The notes app keeps its notes when its container restarts.',
    story: 'A container writes to its own filesystem, and that filesystem is thrown away when the container restarts. A PersistentVolumeClaim is a request for a disk that lives on its own. The pod lists the claim as a volume, and the container mounts that volume at the path the app writes to.',
    facts: ['The notes app writes its files to /var/lib/notes.', 'The claim notes-data already exists and is Bound to a Longhorn volume.',
      'In a pod, volumes give each disk a name, and each volumeMount picks one of those names.'],
    success: 'The pod notes is Running, and the notes it writes to /var/lib/notes land on the volume behind notes-data. They survive a restart.',
    learn: [{ label: 'Kubernetes Resources', href: '/docs/kubernetes_resources/' }, { label: 'Longhorn', href: '/docs/longhorn/' }],
    verb: 'Start Pod',
    output: 'kubectl Output',
    parts: [
      { id: 'pod', kind: 'Pod', name: 'notes', x: 1, y: 1, yaml: POD_NOTES,
        options: { mount: ['storage', 'notes-data', 'notes'], path: ['/var/lib/notes', '/data', '/mnt/notes-data'],
          claim: ['notes-data', 'notes', 'pvc-4b1e9a60'] } },
      { id: 'pvc', kind: 'PersistentVolumeClaim', icon: 'file', name: 'notes-data', x: 2, y: 1, fixed: true,
        yaml: '# Already created.\n$ kubectl get pvc notes-data\nNAME         STATUS   VOLUME         CAPACITY\nnotes-data   Bound    pvc-4b1e9a60   2Gi', options: {} },
      { id: 'pv', kind: 'PersistentVolume', icon: 'disk', name: 'pvc-4b1e9a60', x: 3, y: 1, fixed: true,
        yaml: '# Longhorn made this volume for notes-data.\n# Real names are longer: pvc- and a UID.\napiVersion: v1\nkind: PersistentVolume\nmetadata:\n  name: pvc-4b1e9a60\nspec:\n  capacity:\n    storage: 2Gi\n  claimRef:\n    name: notes-data\n  csi:\n    driver: driver.longhorn.io', options: {} },
    ],
    links: [
      mount,
      { id: 'l_bound', from: 'pvc', to: 'pv', label: 'bound', ok: 'The claim is Bound to its volume, so the disk is ready to attach.', rules: [] },
    ],
    route: ['l_mount', 'l_bound'],
    solution: { 'pod.mount': 'storage', 'pod.path': '/var/lib/notes', 'pod.claim': 'notes-data' },
  },
  {
    key: 'provision',
    title: 'Let a StorageClass Make the Disk',
    goal: 'A new claim notes-data gets a 2Gi Longhorn volume with no one making it by hand.',
    story: 'Nobody wants to create a disk for every claim. A claim names a StorageClass, the class names a provisioner, and the provisioner creates the volume and binds it to the claim. If any name is wrong, the claim stays Pending and the pod waits with it.',
    facts: ['Longhorn is installed. Its CSI driver registers as driver.longhorn.io, the name kubectl get csidrivers shows.',
      'Longhorn\'s Helm chart can make a StorageClass for you; here you write the class longhorn yourself, and claims ask for it by its name.',
      'Kubernetes sizes are a number and a suffix with no space: Mi and Gi count in powers of 1024, M and G in powers of 1000.',
      'The notes app needs 2 gibibytes.', 'The Pod notes is the one you built.'],
    success: 'The claim notes-data is Bound to a new 2Gi Longhorn volume, and the pod notes starts with it mounted.',
    learn: [{ label: 'Longhorn', href: '/docs/longhorn/' }, { label: 'Rook', href: '/docs/rook/' }],
    verb: 'Apply Manifests',
    output: 'kubectl Output',
    parts: [
      { id: 'pod', kind: 'Pod', name: 'notes', x: 1, y: 1, fixed: true, yaml: POD_NOTES, given: NOTES_GIVEN, options: {} },
      { id: 'pvc', kind: 'PersistentVolumeClaim', icon: 'file', name: 'notes-data', x: 2, y: 1, yaml: PVC_NOTES,
        options: { cls: ['longhorn', 'default', 'driver.longhorn.io'], size: ['2Gi', '2GB', '2 GiB'] } },
      { id: 'sc', kind: 'StorageClass', icon: 'package', name: 'longhorn', x: 3, y: 1, yaml: STORAGE_CLASS,
        options: { provisioner: ['driver.longhorn.io', 'longhorn', 'longhorn-csi'] } },
      { id: 'csi', kind: 'CSI Driver', icon: 'server', name: 'driver.longhorn.io', x: 4, y: 1, fixed: true, yaml: LONGHORN_CSI, options: {} },
    ],
    links: [
      mount,
      { id: 'l_class', from: 'pvc', to: 'sc', label: 'storageClassName',
        ok: 'The claim is valid and asks for the StorageClass longhorn by name.',
        rules: [
          { uses: ['pvc.size'], test: is('pvc.size', '2Gi'),
            why: 'The API server rejects the claim: quantities must match the regular expression \'^([+-]?[0-9.]+)([eEinumkKMGTP]*[-+]?[0-9]*)$\'. Write a number and a suffix such as Gi, with no space and no B.' },
          { uses: ['pvc.cls'], test: is('pvc.cls', 'longhorn'),
            why: (get) => `The claim stays Pending with a ProvisioningFailed event: storageclass.storage.k8s.io "${get('pvc.cls')}" not found. ${
              get('pvc.cls') === 'default'
                ? 'The default class is marked by the annotation storageclass.kubernetes.io/is-default-class and keeps its own name. To use the default, leave storageClassName out.'
                : 'The claim names a StorageClass, and the class names the driver.'}` },
        ] },
      { id: 'l_prov', from: 'sc', to: 'csi', label: 'provisioner',
        ok: 'The class hands the claim to driver.longhorn.io, which creates the volume and binds it.',
        rules: [
          { uses: ['sc.provisioner'], test: is('sc.provisioner', 'driver.longhorn.io'),
            why: (get) => `The claim stays Pending. Its events say it is waiting for the external provisioner ${get('sc.provisioner')} to create a volume, and no provisioner by that name runs. The driver registered as driver.longhorn.io.` },
        ] },
    ],
    route: ['l_mount', 'l_class', 'l_prov'],
    solution: { 'pvc.cls': 'longhorn', 'pvc.size': '2Gi', 'sc.provisioner': 'driver.longhorn.io' },
  },
  {
    key: 'static',
    title: 'Bind a Claim to a Volume That Already Exists',
    goal: 'The report job mounts the existing NFS archive, with its files on it.',
    story: 'Some data lives outside the cluster already, such as a share on an NFS server. An administrator describes it with a PersistentVolume. A claim binds to it only when they agree on the class, the access mode and the size; otherwise the claim waits, or worse, gets a new empty disk instead.',
    facts: ['The PersistentVolume archive-nfs has no class (storageClassName: ""), offers 10Gi and one access mode: ReadWriteMany.',
      'A claim binds to a volume with no class only when its own storageClassName is "". A claim that leaves the field out gets the default class, longhorn.',
      'A claim binds to a volume only if the volume lists every access mode the claim asks for, and holds at least the size the claim requests.',
      'The report jobs read and write the archive from any node at the same time.'],
    success: 'The claim archive is Bound to archive-nfs, and the report job reads last month\'s files from /archive.',
    learn: [{ label: 'Kubernetes Resources', href: '/docs/kubernetes_resources/' }, { label: 'Rook', href: '/docs/rook/' }],
    verb: 'Run Job',
    output: 'kubectl Output',
    parts: [
      { id: 'job', kind: 'Job', name: 'report', x: 1, y: 1, fixed: true,
        yaml: '# The nightly report job, already written.\napiVersion: batch/v1\nkind: Job\nmetadata:\n  name: report\nspec:\n  template:\n    spec:\n      restartPolicy: Never\n      containers:\n        - name: report\n          image: registry.example.com/report:3.2\n          volumeMounts:\n            - name: archive\n              mountPath: /archive\n      volumes:\n        - name: archive\n          persistentVolumeClaim:\n            claimName: archive', options: {} },
      { id: 'pvc', kind: 'PersistentVolumeClaim', icon: 'file', name: 'archive', x: 2, y: 1,
        yaml: 'apiVersion: v1\nkind: PersistentVolumeClaim\nmetadata:\n  name: archive\nspec:\n  storageClassName: {{cls}}\n  accessModes: [{{access}}]\n  resources:\n    requests:\n      storage: {{size}}',
        options: { cls: ['""', 'longhorn', 'nfs'], access: ['ReadWriteMany', 'ReadWriteOnce', 'ReadOnlyMany'], size: ['10Gi', '20Gi', '50Gi'] } },
      { id: 'pv', kind: 'PersistentVolume', icon: 'disk', name: 'archive-nfs', x: 3, y: 1, fixed: true,
        yaml: '# Written by the administrator.\napiVersion: v1\nkind: PersistentVolume\nmetadata:\n  name: archive-nfs\nspec:\n  storageClassName: ""\n  capacity:\n    storage: 10Gi\n  accessModes: [ReadWriteMany]\n  persistentVolumeReclaimPolicy: Retain\n  nfs:\n    server: 10.0.0.20\n    path: /exports/archive', options: {} },
      { id: 'nfs', kind: 'Server', name: 'nfs 10.0.0.20', x: 4, y: 1, fixed: true, outside: true,
        yaml: '# The NFS server, outside the cluster.\n$ showmount -e 10.0.0.20\nExport list for 10.0.0.20:\n/exports/archive 10.0.0.0/24', options: {} },
    ],
    links: [
      { id: 'l_job', from: 'job', to: 'pvc', label: 'claimName', ok: 'The job\'s pod mounts the claim archive at /archive.', rules: [] },
      { id: 'l_bind', from: 'pvc', to: 'pv', label: 'binds',
        ok: 'The claim and archive-nfs agree on class, access mode and size, and the claim binds to it.',
        rules: [
          { uses: ['pvc.cls'], test: is('pvc.cls', '""'),
            why: (get) => (get('pvc.cls') === 'longhorn'
              ? 'The claim asks for the class longhorn, so Longhorn provisions a new, empty volume and the claim binds to that. The job runs and finds /archive empty. Only a claim with storageClassName: "" binds to a volume with no class.'
              : 'No volume has the class nfs, so the controller tries to provision one, and no StorageClass has that name. The claim stays Pending with a ProvisioningFailed event: storageclass.storage.k8s.io "nfs" not found.') },
          { uses: ['pvc.access'], test: is('pvc.access', 'ReadWriteMany'),
            why: (get) => `archive-nfs offers only ReadWriteMany, and the claim asks for ${get('pvc.access')}. A volume must list the exact mode; ReadWriteMany does not count as ${get('pvc.access')}. The claim stays Pending: no persistent volumes available for this claim and no storage class is set. The job's pod waits too: pod has unbound immediate PersistentVolumeClaims.` },
          { uses: ['pvc.size'], test: is('pvc.size', '10Gi'),
            why: (get) => `The claim requests ${get('pvc.size')}, and archive-nfs holds only 10Gi. The claim stays Pending: no persistent volumes available for this claim and no storage class is set. The job's pod waits too: pod has unbound immediate PersistentVolumeClaims.` },
        ] },
      { id: 'l_nfs', from: 'pv', to: 'nfs', label: 'nfs mount', ok: 'The node mounts the export /exports/archive from 10.0.0.20.', rules: [] },
    ],
    route: ['l_job', 'l_bind', 'l_nfs'],
    solution: { 'pvc.cls': '""', 'pvc.access': 'ReadWriteMany', 'pvc.size': '10Gi' },
  },
  {
    key: 'statefulset',
    title: 'Give Each Replica Its Own Disk',
    goal: 'Two database replicas each write to their own disk, and the app reaches db-0 by name.',
    story: 'The database ran as a Deployment with two replicas and one ReadWriteOnce claim. The second replica landed on another node and never started, because that disk attaches to one node at a time. A StatefulSet fixes this: it creates one claim per replica from a template, and with a headless Service each replica gets a stable DNS name.',
    facts: ['The app connects to the primary at db-0.db: the pod name, then the Service name.',
      'A StatefulSet names its pods db-0 and db-1, and each claim after the template and the pod: data-db-0, data-db-1.',
      'The database pods carry the label app=db. db-0 and db-1 run on different nodes.',
      'The old claim db-data is ReadWriteOnce: one node at a time can attach it.',
      'In a StatefulSet, a volumeMount names a volume of the pod template or a claim template. Each replica gets its own claim from the template.',
      'serviceName names the Service the pod names live under: with serviceName db, db-0 is db-0.db. Kubernetes expects that Service to be headless (clusterIP: None).'],
    success: 'db-0 and db-1 are Running, each on its own claim, and the app connects to db-0.db.',
    learn: [{ label: 'Kubernetes Resources', href: '/docs/kubernetes_resources/' }, { label: 'Longhorn', href: '/docs/longhorn/' }],
    verb: 'Connect to db-0',
    output: 'kubectl Output',
    parts: [
      { id: 'app', kind: 'Pod', name: 'app', x: 1, y: 1, fixed: true,
        yaml: '# The app reaches the primary by its own name.\npsql -h db-0.db -p 5432 -U app', options: {} },
      { id: 'svc', kind: 'Service', name: 'db', x: 2, y: 1,
        yaml: 'apiVersion: v1\nkind: Service\nmetadata:\n  name: db\nspec:\n  clusterIP: None   # headless\n  selector:\n    app: {{selector}}\n  ports:\n    - port: 5432',
        options: { selector: ['db', 'postgres', 'database'] } },
      { id: 'sts', kind: 'StatefulSet', icon: 'database', name: 'db', x: 3, y: 1,
        yaml: 'apiVersion: apps/v1\nkind: {{kind}}\nmetadata: {name: db}\nspec:\n  serviceName: {{svc}}\n  replicas: 2\n  selector:\n    matchLabels: {app: db}\n  template:\n    metadata: {labels: {app: db}}\n    spec:\n      containers:\n        - name: postgres\n          image: registry.example.com/postgres:16\n          volumeMounts:\n            - name: {{mount}}\n              mountPath: /var/lib/postgresql/data\n  volumeClaimTemplates:\n    - metadata: {name: data}\n      spec:\n        accessModes: [ReadWriteOnce]\n        storageClassName: longhorn\n        resources: {requests: {storage: 10Gi}}',
        options: { kind: ['StatefulSet', 'Deployment', 'DaemonSet'], svc: ['db', 'db-headless', 'postgres'], mount: ['data', 'db-data', 'data-db-0'] } },
      { id: 'claims', kind: 'PersistentVolumeClaim', icon: 'file', name: 'data-db-0, data-db-1', x: 4, y: 1, fixed: true,
        yaml: '# Made by the StatefulSet from its template.\n$ kubectl get pvc\nNAME        STATUS   CAPACITY   STORAGECLASS\ndata-db-0   Bound    10Gi       longhorn\ndata-db-1   Bound    10Gi       longhorn\ndb-data     Bound    10Gi       longhorn', options: {} },
      { id: 'sc', kind: 'StorageClass', icon: 'package', name: 'longhorn', x: 5, y: 1, fixed: true, yaml: STORAGE_CLASS,
        given: { provisioner: 'driver.longhorn.io' }, options: {} },
    ],
    links: [
      { id: 'l_dns', from: 'app', to: 'svc', label: 'db-0.db', needs: ['sts'],
        ok: 'serviceName is db, so the pods take the subdomain db, and db-0 is named db-0.db under the headless Service db.',
        rules: [
          { uses: ['sts.svc'], test: is('sts.svc', 'db'),
            why: (get) => `serviceName ${get('sts.svc')} puts the pod names under ${get('sts.svc')}, and no Service has that name, so db-0.db does not resolve and psql cannot connect. serviceName must name the Service db.` },
        ] },
      { id: 'l_sel', from: 'svc', to: 'sts', label: 'selects',
        ok: 'The Service selects the database pods by label, so DNS has a record for db-0.db.',
        rules: [
          { uses: ['svc.selector'], test: is('svc.selector', 'db'),
            why: (get) => `No pod carries the label app=${get('svc.selector')}, so the Service db has no endpoints and DNS has no record for db-0.db. psql cannot resolve the name.` },
        ] },
      { id: 'l_own', from: 'sts', to: 'claims', label: 'volumeClaimTemplates',
        ok: 'The StatefulSet creates data-db-0 and data-db-1 from its template, and each replica mounts its own.',
        rules: [
          { uses: ['sts.kind'], test: is('sts.kind', 'StatefulSet'),
            why: (get) => `A ${get('sts.kind')} has no ${get('sts.kind') === 'DaemonSet' ? 'replicas, ' : ''}serviceName or volumeClaimTemplates field, so kubectl apply fails: the API server reports them as unknown fields. Its pods all share the volumes of one pod template, so replicas cannot each have their own disk.` },
          { uses: ['sts.mount'], test: is('sts.mount', 'data'),
            why: (get) => `The API server rejects the StatefulSet: spec.template.spec.containers[0].volumeMounts[0].name: Not found: "${get('sts.mount')}". ${
              get('sts.mount') === 'db-data'
                ? 'db-data is the old shared claim, not a volume of this pod.'
                : 'data-db-0 is the claim the StatefulSet makes for db-0 alone; db-1 gets data-db-1.'} The mount names the claim template, data. Before Kubernetes 1.34 the API server accepted this StatefulSet, and every pod it tried to create was rejected instead.` },
        ] },
      { id: 'l_sc', from: 'claims', to: 'sc', label: 'storageClassName', ok: 'Longhorn provisions one 10Gi volume for each claim.', rules: [] },
    ],
    route: ['l_dns', 'l_sel', 'l_own', 'l_sc'],
    solution: { 'svc.selector': 'db', 'sts.kind': 'StatefulSet', 'sts.svc': 'db', 'sts.mount': 'data' },
  },
  {
    key: 'keep',
    title: 'Keep the Data Through Deletes and Upgrades',
    goal: 'data-db-0 survives a deleted claim, and a copy from a snapshot is ready to test the upgrade on.',
    story: 'Before a database upgrade, you protect what you have. A reclaim policy of Retain keeps the volume when someone deletes its claim. A VolumeSnapshot records the claim as it is now, and a new claim with a dataSource restores that snapshot, so the upgrade runs on a copy.',
    facts: ['data-db-0 holds 10Gi. The class longhorn created its volume with reclaimPolicy Delete.',
      'A PersistentVolume takes its reclaim policy from its StorageClass once, when it is created. To change it later, edit the PersistentVolume.',
      'The cluster runs the snapshot controller. A VolumeSnapshotClass names the CSI driver that takes the snapshot, and Longhorn\'s is driver.longhorn.io.',
      'A snapshot of a 10Gi claim has a restore size of 10Gi. A claim restored from it must ask for at least that much, and Longhorn wants exactly that size.'],
    success: 'data-db-0 is set to Retain, the snapshot db-before-upgrade is ready, and upgrade-test runs on data-restore, a copy of the data as it was.',
    learn: [{ label: 'Longhorn', href: '/docs/longhorn/' }, { label: 'Velero', href: '/docs/velero/' },
      { label: 'Backup and Recovery', href: '/docs/backup_recovery/' }],
    verb: 'Restore Snapshot',
    output: 'kubectl Output',
    parts: [
      { id: 'pvc0', kind: 'PersistentVolumeClaim', icon: 'file', name: 'data-db-0', x: 1, y: 1, fixed: true,
        yaml: '# The claim of db-0, made by the StatefulSet.\n$ kubectl get pvc data-db-0\nNAME        STATUS   VOLUME         CAPACITY\ndata-db-0   Bound    pvc-6b1f0c2e   10Gi', options: {} },
      { id: 'pv', kind: 'PersistentVolume', icon: 'disk', name: 'pvc-6b1f0c2e', x: 1, y: 2, fixed: true,
        yaml: '# The volume behind data-db-0 (name shortened).\napiVersion: v1\nkind: PersistentVolume\nmetadata:\n  name: pvc-6b1f0c2e\nspec:\n  capacity:\n    storage: 10Gi\n  accessModes: [ReadWriteOnce]\n  persistentVolumeReclaimPolicy: {{reclaim}}\n  storageClassName: longhorn\n  claimRef:\n    name: data-db-0\n  csi:\n    driver: driver.longhorn.io',
        options: { reclaim: ['Retain', 'Delete', 'Recycle'] } },
      { id: 'snap', kind: 'VolumeSnapshot', icon: 'clock', name: 'db-before-upgrade', x: 2, y: 1,
        yaml: 'apiVersion: snapshot.storage.k8s.io/v1\nkind: VolumeSnapshot\nmetadata:\n  name: db-before-upgrade\nspec:\n  volumeSnapshotClassName: {{cls}}\n  source:\n    persistentVolumeClaimName: {{pvc}}',
        options: { cls: ['longhorn-snapshot', 'longhorn', 'driver.longhorn.io'], pvc: ['data-db-0', 'data', 'pvc-6b1f0c2e'] } },
      { id: 'vsc', kind: 'VolumeSnapshotClass', icon: 'package', name: 'longhorn-snapshot', x: 2, y: 2,
        yaml: 'apiVersion: snapshot.storage.k8s.io/v1\nkind: VolumeSnapshotClass\nmetadata:\n  name: longhorn-snapshot\ndriver: {{driver}}\ndeletionPolicy: Delete\nparameters:\n  type: snap   # a snapshot inside the volume',
        options: { driver: ['driver.longhorn.io', 'longhorn', 'snapshot.storage.k8s.io'] } },
      { id: 'csi', kind: 'CSI Driver', icon: 'server', name: 'driver.longhorn.io', x: 3, y: 2, fixed: true, yaml: LONGHORN_CSI, options: {} },
      { id: 'restore', kind: 'PersistentVolumeClaim', icon: 'file', name: 'data-restore', x: 3, y: 1,
        yaml: 'apiVersion: v1\nkind: PersistentVolumeClaim\nmetadata:\n  name: data-restore\nspec:\n  storageClassName: longhorn\n  accessModes: [ReadWriteOnce]\n  dataSource:\n    apiGroup: snapshot.storage.k8s.io\n    kind: VolumeSnapshot\n    name: {{snap}}\n  resources:\n    requests:\n      storage: {{size}}',
        options: { snap: ['db-before-upgrade', 'data-db-0', 'longhorn-snapshot'], size: ['10Gi', '5Gi', '1Gi'] } },
      { id: 'test', kind: 'Pod', name: 'upgrade-test', x: 4, y: 1, fixed: true,
        yaml: '# Runs the new database version on the copy.\napiVersion: v1\nkind: Pod\nmetadata:\n  name: upgrade-test\nspec:\n  containers:\n    - name: postgres\n      image: registry.example.com/postgres:17\n      volumeMounts:\n        - name: data\n          mountPath: /var/lib/postgresql/data\n  volumes:\n    - name: data\n      persistentVolumeClaim:\n        claimName: data-restore', options: {} },
    ],
    links: [
      { id: 'l_keep', from: 'pvc0', to: 'pv', label: 'reclaim policy',
        ok: 'The volume is set to Retain: if someone deletes data-db-0, the volume and its data stay, marked Released.',
        rules: [
          { uses: ['pv.reclaim'], test: is('pv.reclaim', 'Retain'),
            why: (get) => (get('pv.reclaim') === 'Delete'
              ? 'With Delete, deleting the claim data-db-0 also deletes this PersistentVolume and the Longhorn volume behind it, and the database files are gone.'
              : 'Recycle is deprecated, and only NFS and hostPath volumes support it. On this Longhorn volume, deleting the claim leaves the volume Failed: no recycler plugin found. Where Recycle works, it deletes every file on the volume for the next claim, so it never keeps data.') },
        ] },
      { id: 'l_snap', from: 'snap', to: 'pvc0', label: 'source',
        ok: 'The snapshot reads from the claim data-db-0.',
        rules: [
          { uses: ['snap.pvc'], test: is('snap.pvc', 'data-db-0'),
            why: (get) => `The namespace has no claim named ${get('snap.pvc')}, so the snapshot controller cannot create the snapshot: its events show SnapshotContentCreationFailed, and readyToUse stays false. ${
              get('snap.pvc') === 'data' ? 'data is the template; the StatefulSet named the claim data-db-0.' : 'pvc-6b1f0c2e is the PersistentVolume; a snapshot names the claim.'}` },
        ] },
      { id: 'l_vsc', from: 'snap', to: 'vsc', label: 'snapshot class', kind: 'ref',
        ok: 'The snapshot uses the class longhorn-snapshot.',
        rules: [
          { uses: ['snap.cls'], test: is('snap.cls', 'longhorn-snapshot'),
            why: (get) => `No VolumeSnapshotClass is named ${get('snap.cls')}, so the snapshot controller stops at its first step: the events show GetSnapshotClassFailed, and the snapshot never becomes ready. ${
              get('snap.cls') === 'longhorn' ? 'longhorn is the StorageClass, a different kind of object.' : 'That is the driver; the snapshot names the class.'}` },
        ] },
      { id: 'l_drv', from: 'vsc', to: 'csi', label: 'driver',
        ok: 'The class hands the snapshot to driver.longhorn.io, which takes it inside the volume.',
        rules: [
          { uses: ['vsc.driver'], test: is('vsc.driver', 'driver.longhorn.io'),
            why: (get) => `The class names the driver ${get('vsc.driver')}, and no CSI driver by that name runs. The snapshot waits to be created by the CSI driver, and readyToUse never turns true.` },
        ] },
      { id: 'l_restore', from: 'restore', to: 'snap', label: 'dataSource',
        ok: 'Longhorn creates data-restore from the snapshot, with the data as it was.',
        rules: [
          { uses: ['restore.snap'], test: is('restore.snap', 'db-before-upgrade'),
            why: (get) => `The claim stays Pending with ProvisioningFailed events: the provisioner finds no VolumeSnapshot named ${get('restore.snap')}. ${
              get('restore.snap') === 'data-db-0' ? 'data-db-0 is the claim; a dataSource of kind VolumeSnapshot names the snapshot.' : 'longhorn-snapshot is the snapshot class; name the snapshot itself.'}` },
          { uses: ['restore.size'], test: is('restore.size', '10Gi'),
            why: (get) => `The claim stays Pending with ProvisioningFailed events: the requested size, ${get('restore.size')}, is less than the snapshot's restore size, 10Gi.` },
        ] },
      { id: 'l_test', from: 'test', to: 'restore', label: 'claimName', ok: 'The test pod mounts data-restore, so the upgrade runs on the copy.', rules: [] },
    ],
    // The snapshot controller reads the class before the claim, so l_vsc comes first.
    route: ['l_keep', 'l_vsc', 'l_snap', 'l_drv', 'l_restore', 'l_test'],
    solution: { 'pv.reclaim': 'Retain', 'snap.cls': 'longhorn-snapshot', 'snap.pvc': 'data-db-0', 'vsc.driver': 'driver.longhorn.io',
      'restore.snap': 'db-before-upgrade', 'restore.size': '10Gi' },
  },
];

// The pack the Builder pages read.
export const PACK = {
  key: 'storage',
  order: 8,
  title: 'Storage Builder',
  blurb: 'Give a pod a disk that outlives it: claims, classes, volumes, StatefulSets and snapshots.',
  topics: ['longhorn', 'rook', 'velero'],
  scenarios: SCENARIOS,
};
