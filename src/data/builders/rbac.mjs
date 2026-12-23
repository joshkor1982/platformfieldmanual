// The five Access Builder scenarios, easy to hard. Each one adds a piece of
// Kubernetes RBAC (role-based access control): a Role and a RoleBinding for a
// person, a ServiceAccount for a pod, API groups and subresources, cluster
// scope, and a CI job held to least privilege.
//
// The request is a kubectl command. It walks from the caller to the binding
// that names it, from the binding to the role it points at, and from the role
// to the objects it grants. Every refusal quoted here was checked against a
// real Kubernetes 1.38 API server with kubectl 1.38; the text after
// "Error from server (Forbidden):" is the API server's own message.

const RBAC = 'rbac.authorization.k8s.io';
const is = (ref, want) => (get) => get(ref) === want;

// The API server's refusal, as kubectl prints it. `ns` empty means the request
// is for the whole cluster, such as listing nodes.
const forbidden = (object, user, verb, resource, group, ns) =>
  `Error from server (Forbidden): ${object} is forbidden: User "${user}" cannot ${verb} resource "${resource}" in API group "${group}" ${
    ns ? `in the namespace "${ns}"` : 'at the cluster scope'}`;

// When a binding that applies to the caller points at a role that does not
// exist, the API server adds this to the refusal. Only bindings the request
// can use count: a RoleBinding in the request's namespace, or any
// ClusterRoleBinding. Since Kubernetes 1.37 the API server puts the
// authorizer's name, rbac, in front of the RBAC authorizer's own "RBAC:".
const notFound = (kind, name) => `: rbac: RBAC: ${kind}.${RBAC} "${name}" not found`;

const POD = 'web-7d9c5b8f4-x2kqp';
const SA_USER = 'system:serviceaccount:team-a:pod-watcher';
const AGENT = 'system:serviceaccount:monitoring:node-agent';
const CI = 'system:serviceaccount:ci:deployer';

const listPods = (user) => forbidden('pods', user, 'list', 'pods', '', 'team-a');
const AGENT_NODES = forbidden('nodes', AGENT, 'list', 'nodes', '', '');
const AGENT_ALL_PODS = forbidden('pods', AGENT, 'list', 'pods', '', '');
const CI_GET = forbidden('deployments.apps "web"', CI, 'get', 'deployments', 'apps', 'staging');
const CI_PATCH = `error: failed to patch image update to pod template: deployments.apps "web" is forbidden: User "${CI}" cannot patch resource "deployments" in API group "apps" in the namespace "staging"`;
const ALICE_DEPLOY = forbidden('deployments.apps', 'alice', 'list', 'deployments', 'apps', 'team-a');
const ALICE_POD = forbidden(`pods "${POD}"`, 'alice', 'get', 'pods', '', 'team-a');
const ALICE_LOG = forbidden(`pods "${POD}"`, 'alice', 'get', 'pods/log', '', 'team-a');

const ROLE_VIEWER = `apiVersion: ${RBAC}/v1
kind: Role
metadata:
  name: viewer
  namespace: team-a
rules:
  - apiGroups: [""]
    resources: [{{resource}}]
    verbs: [{{verbs}}]`;

const BINDING_ALICE = `apiVersion: ${RBAC}/v1
kind: RoleBinding
metadata:
  name: alice-viewer
  namespace: team-a
subjects:
  - kind: User
    name: {{user}}
roleRef:
  apiGroup: ${RBAC}
  kind: Role
  name: {{role}}`;

const NAMESPACE_TEAM_A = `# The namespace team-a, where the team
# runs the web app.
NAME                  READY   STATUS
${POD}   1/1     Running
web-7d9c5b8f4-q8wzn   1/1     Running`;

const ROLE_GIVEN = { resource: '"pods"', verbs: '"get", "list"' };

// Alice, outside the cluster, with the command she runs.
const alice = (command) => ({
  id: 'user', kind: 'User', name: 'alice', lang: 'Shell', x: 1, y: 1, fixed: true, outside: true,
  yaml: `# Alice's kubeconfig holds a client certificate\n# with CN=alice. She runs:\n${command}`, options: {},
});

// Alice to her RoleBinding: the binding must name her exactly.
const who = {
  id: 'l_who', from: 'user', to: 'rb', label: 'subject',
  ok: 'The binding names the user alice, the name in her certificate.',
  rules: [
    { uses: ['rb.user'], test: is('rb.user', 'alice'),
      why: (get) => (get('rb.user') === 'Alice'
        ? `User names are case sensitive. The certificate says alice and the binding names Alice, so the binding does not apply. ${listPods('alice')}.`
        : `The API server knows Alice only by the CN in her certificate, alice. The binding names ${get('rb.user')}, so it does not apply. ${listPods('alice')}.`) },
  ],
};

// A RoleBinding to the Role it points at. `user` is who makes the request, and
// `applies` says whether the binding names that caller: only then does the API
// server report the missing role.
const roleRef = (user, applies) => ({
  id: 'l_ref', from: 'rb', to: 'role', label: 'roleRef',
  ok: 'The roleRef names the Role viewer, and that Role exists in team-a.',
  rules: [
    { uses: ['rb.role'], test: is('rb.role', 'viewer'),
      why: (get) => {
        const name = get('rb.role');
        const tail = `${listPods(user)}${applies(get) ? notFound('role', name) : ''}.`;
        if (name === 'view') return `There is no Role named view in team-a. view is a built-in ClusterRole, and roleRef kind Role looks only for a Role in the binding's own namespace. The binding grants nothing. ${tail}`;
        return `${name} is the name of the binding itself. No Role has that name, so the binding grants nothing. ${tail}`;
      } },
  ],
});

// The Role viewer to the pods it lets the caller list.
const grant = (user) => ({
  id: 'l_grant', from: 'role', to: 'ns', label: 'list pods',
  ok: 'The Role grants get and list on pods in team-a.',
  rules: [
    { uses: ['role.resource'], test: is('role.resource', '"pods"'),
      why: (get) => `${get('role.resource') === '"Pod"' ? 'Pod is the kind. ' : ''}A rule names the resource exactly as the API spells it: lowercase and plural, pods. The API server accepts the Role, and the rule matches no request. ${listPods(user)}.` },
    { uses: ['role.verbs'], test: is('role.verbs', '"get", "list"'),
      why: (get) => (get('role.verbs') === '"get"'
        ? `kubectl get pods with no pod name asks for the whole list, the verb list. get covers only a request for one pod by name. ${listPods(user)}.`
        : `read is not a Kubernetes verb. The API server stores the Role without complaint, and the rule matches no request. ${listPods(user)}.`) },
  ],
});

export const SCENARIOS = [
  {
    key: 'role',
    title: 'Let a User Read Pods',
    goal: 'Alice lists the pods in the namespace team-a.',
    story: 'RBAC refuses every request that no rule allows. A Role lists what may be done: which resources and which verbs, in one namespace. A RoleBinding hands that Role to a user. Alice has joined the team and needs to see its pods.',
    facts: ['Alice\'s client certificate carries the common name (CN) alice. The API server takes that as her user name.',
      'The Role viewer and the RoleBinding alice-viewer both live in the namespace team-a.',
      'A rule names resources as the API spells them in its URLs: lowercase and plural, like services or configmaps.',
      'kubectl get pods asks for the whole list, the verb list. kubectl get pod web-1 asks for one pod by name, the verb get.'],
    success: 'kubectl lists the pods in team-a. Alice can see them, and she still cannot change them.',
    learn: [{ label: 'Kubernetes Security', href: '/docs/kubernetes_security/' }, { label: 'Kubernetes', href: '/docs/kubernetes/' }],
    verb: 'Run kubectl get pods',
    output: 'kubectl Output',
    parts: [
      alice('kubectl get pods -n team-a'),
      { id: 'rb', kind: 'RoleBinding', name: 'alice-viewer', icon: 'key', x: 2, y: 1, yaml: BINDING_ALICE,
        options: { user: ['alice', 'Alice', 'alice@example.com'], role: ['viewer', 'view', 'alice-viewer'] } },
      { id: 'role', kind: 'Role', name: 'viewer', x: 3, y: 1, yaml: ROLE_VIEWER,
        options: { resource: ['"pods"', '"pod"', '"Pod"'], verbs: ['"get", "list"', '"get"', '"read"'] } },
      { id: 'ns', kind: 'Namespace', name: 'team-a', x: 4, y: 1, fixed: true, yaml: NAMESPACE_TEAM_A, options: {} },
    ],
    links: [who, roleRef('alice', (get) => get('rb.user') === 'alice'), grant('alice')],
    route: ['l_who', 'l_ref', 'l_grant'],
    solution: { 'rb.user': 'alice', 'rb.role': 'viewer', 'role.resource': '"pods"', 'role.verbs': '"get", "list"' },
  },
  {
    key: 'serviceaccount',
    title: 'Give a Pod Its Own Identity',
    goal: 'The pod pod-watcher lists the pods in team-a as its own ServiceAccount, pod-watcher.',
    story: 'A pod that calls the API server needs an identity too. It runs as a ServiceAccount, and the token of that account is mounted into the pod. A RoleBinding grants the account a Role, the same way it grants a person one.',
    facts: ['The pod runs in the namespace team-a. Inside it, kubectl uses the token of the pod\'s ServiceAccount.',
      'A pod with no serviceAccountName runs as the ServiceAccount default. A pod finds its ServiceAccount by name in the pod\'s own namespace.',
      'A ServiceAccount\'s user name is system:serviceaccount:<namespace>:<name>, so two accounts with the same name in different namespaces are different identities.',
      'The Role viewer you built grants get and list on pods in team-a.'],
    success: 'The watcher pod lists the pods in team-a with its own token.',
    learn: [{ label: 'Kubernetes Security', href: '/docs/kubernetes_security/' }, { label: 'Kubernetes Resources', href: '/docs/kubernetes_resources/' }],
    verb: 'Run the Pod',
    output: 'Pod Log',
    parts: [
      { id: 'pod', kind: 'Pod', name: 'pod-watcher', x: 1, y: 1, fixed: true,
        yaml: 'apiVersion: v1\nkind: Pod\nmetadata:\n  name: pod-watcher\n  namespace: team-a\nspec:\n  serviceAccountName: {{sa}}\n  containers:\n    - name: watcher\n      image: registry.example.com/kubectl:1.38\n      command: ["kubectl", "get", "pods", "-n", "team-a"]',
        options: { sa: ['pod-watcher', 'default', 'watcher'] } },
      { id: 'sa', kind: 'ServiceAccount', name: 'pod-watcher', icon: 'user', x: 2, y: 1,
        yaml: 'apiVersion: v1\nkind: ServiceAccount\nmetadata:\n  name: pod-watcher\n  namespace: {{ns}}',
        options: { ns: ['team-a', 'default', 'kube-system'] } },
      { id: 'rb', kind: 'RoleBinding', name: 'pod-watcher', icon: 'key', x: 3, y: 1,
        yaml: `apiVersion: ${RBAC}/v1\nkind: RoleBinding\nmetadata:\n  name: pod-watcher\n  namespace: team-a\nsubjects:\n  - kind: {{kind}}\n    name: {{name}}\n    namespace: {{ns}}\nroleRef:\n  apiGroup: ${RBAC}\n  kind: Role\n  name: {{role}}`,
        given: { role: 'viewer' },
        options: { kind: ['ServiceAccount', 'User', 'Group'], name: ['pod-watcher', 'default', 'viewer'], ns: ['team-a', 'default', 'kube-system'] } },
      { id: 'role', kind: 'Role', name: 'viewer', x: 4, y: 1, fixed: true, yaml: ROLE_VIEWER, given: ROLE_GIVEN, options: {} },
      { id: 'ns', kind: 'Namespace', name: 'team-a', x: 5, y: 1, fixed: true, yaml: NAMESPACE_TEAM_A, options: {} },
    ],
    links: [
      { id: 'l_run', from: 'pod', to: 'sa', label: 'runs as',
        ok: 'The pod runs as the ServiceAccount pod-watcher from its own namespace.',
        rules: [
          { uses: ['pod.sa'], test: is('pod.sa', 'pod-watcher'),
            why: (get) => {
              if (get('pod.sa') !== 'default') return `The API server refuses the pod: pods "pod-watcher" is forbidden: error looking up service account team-a/${get('pod.sa')}: serviceaccount "${get('pod.sa')}" not found.`;
              if (get('rb.kind') === 'ServiceAccount' && get('rb.name') === 'default' && get('rb.ns') === 'team-a') return 'The pod runs as the ServiceAccount default, and the binding names default, so the list works. It works for every other pod in team-a too: a pod with no serviceAccountName runs as default. Give the watcher its own account, pod-watcher.';
              return `The pod runs as the ServiceAccount default, which every namespace has. Its calls arrive as system:serviceaccount:team-a:default, and no binding names that account. ${listPods('system:serviceaccount:team-a:default')}.`;
            } },
          { uses: ['sa.ns'], test: is('sa.ns', 'team-a'),
            why: (get) => `The ServiceAccount lives in ${get('sa.ns')}, and a pod in team-a looks for its account in team-a. The API server refuses the pod: pods "pod-watcher" is forbidden: error looking up service account team-a/pod-watcher: serviceaccount "pod-watcher" not found.` },
        ] },
      { id: 'l_sa', from: 'sa', to: 'rb', label: 'subject',
        ok: 'The binding names the ServiceAccount pod-watcher in team-a.',
        rules: [
          { uses: ['rb.kind'], test: is('rb.kind', 'ServiceAccount'),
            why: (get) => (get('rb.kind') === 'User'
              ? `The binding names a user called pod-watcher. The token of the ServiceAccount pod-watcher makes it the user ${SA_USER}, a different name, so the binding does not apply. ${listPods(SA_USER)}.`
              : `The binding names a group called pod-watcher. The ServiceAccount belongs to the groups system:serviceaccounts, system:serviceaccounts:team-a and system:authenticated, not to that one. ${listPods(SA_USER)}.`) },
          { uses: ['rb.name'], test: is('rb.name', 'pod-watcher'),
            why: (get) => (get('rb.name') === 'default'
              ? `The binding names the ServiceAccount default, not pod-watcher. It grants the Role to every pod in team-a that runs as default, and not to pod-watcher. ${listPods(SA_USER)}.`
              : `viewer is the Role. The subject is the account the pod runs as, pod-watcher. ${listPods(SA_USER)}.`) },
          { uses: ['rb.ns'], test: is('rb.ns', 'team-a'),
            why: (get) => `The binding names the ServiceAccount pod-watcher in ${get('rb.ns')}, a different identity from pod-watcher in team-a. ${listPods(SA_USER)}.` },
        ] },
      roleRef(SA_USER, () => true),
      grant(SA_USER),
    ],
    route: ['l_run', 'l_sa', 'l_ref', 'l_grant'],
    solution: { 'pod.sa': 'pod-watcher', 'sa.ns': 'team-a', 'rb.kind': 'ServiceAccount', 'rb.name': 'pod-watcher', 'rb.ns': 'team-a' },
  },
  {
    key: 'apigroups',
    title: 'Name the Right API Group',
    goal: 'Alice lists the Deployments in team-a and reads the log of a web pod.',
    story: 'Every resource belongs to an API group. Pods and Services sit in the core group, and Deployments sit in the group apps. A rule matches a request only when its group, resource and verb all match, and a pod\'s log is a subresource that needs its own entry.',
    facts: ['The binding alice-viewer you built still grants Alice the Role viewer. You rewrite that Role.',
      'kubectl api-resources shows pods with APIVERSION v1 and deployments with APIVERSION apps/v1. The part before the slash is the group. A bare v1 is the core group, which a rule writes as the empty string "".',
      'A rule names the resource alone, lowercase and plural. The group goes in apiGroups.',
      `Yesterday kubectl logs showed Alice: pods "${POD}" is forbidden: User "alice" cannot get resource "pods/log" in API group "" in the namespace "team-a".`],
    success: 'kubectl lists the Deployment web, and kubectl logs prints what the web container wrote.',
    learn: [{ label: 'Kubernetes Security', href: '/docs/kubernetes_security/' }, { label: 'Kubernetes Resources', href: '/docs/kubernetes_resources/' }],
    verb: 'Run the Commands',
    output: 'kubectl Output',
    parts: [
      alice(`kubectl get deployments -n team-a\nkubectl logs ${POD} -n team-a`),
      { id: 'rb', kind: 'RoleBinding', name: 'alice-viewer', icon: 'key', x: 2, y: 1, fixed: true, yaml: BINDING_ALICE,
        given: { user: 'alice', role: 'viewer' }, options: {} },
      { id: 'role', kind: 'Role', name: 'viewer', x: 3, y: 1,
        yaml: `apiVersion: ${RBAC}/v1\nkind: Role\nmetadata:\n  name: viewer\n  namespace: team-a\nrules:\n  - apiGroups: [{{pgroup}}]\n    resources: ["pods", {{sub}}]\n    verbs: ["get", "list"]\n  - apiGroups: [{{dgroup}}]\n    resources: [{{dres}}]\n    verbs: ["get", "list"]`,
        options: { pgroup: ['""', '"v1"', '"core"'], sub: ['"pods/log"', '"pods/logs"', '"logs"'],
          dgroup: ['"apps"', '""', '"apps/v1"', '"extensions"'], dres: ['"deployments"', '"deployments.apps"', '"Deployment"'] } },
      { id: 'deploy', kind: 'Deployment', name: 'web', x: 4, y: 1, fixed: true,
        yaml: '# The Deployment web in team-a.\napiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: web\n  namespace: team-a', options: {} },
      { id: 'pod', kind: 'Pod', name: POD, x: 4, y: 2, fixed: true,
        yaml: `# One of the web pods.\napiVersion: v1\nkind: Pod\nmetadata:\n  name: ${POD}\n  namespace: team-a`, options: {} },
      { id: 'log', kind: 'Pod Log', name: POD, icon: 'file', x: 5, y: 2, fixed: true,
        yaml: '# What the web container wrote.\nlistening on :8080\nGET / 200 4ms\nGET /health 200 1ms', options: {} },
    ],
    links: [
      who,
      roleRef('alice', () => true),
      { id: 'l_deploy', from: 'role', to: 'deploy', label: 'list deployments',
        ok: 'The second rule grants get and list on deployments in the group apps.',
        rules: [
          { uses: ['role.dgroup'], test: is('role.dgroup', '"apps"'),
            why: (get) => {
              const group = get('role.dgroup');
              if (group === '""') return `Deployments live in the group apps. "" is the core group, home of pods and Services. ${ALICE_DEPLOY}.`;
              if (group === '"apps/v1"') return `apps/v1 is the group and the version together. A rule names the group alone: apps. ${ALICE_DEPLOY}.`;
              return `The API server stopped serving Deployments in the group extensions in Kubernetes 1.16. kubectl asks for them in the group apps, and a rule for extensions does not match that request. The API server still accepts the Role without a warning. ${ALICE_DEPLOY}.`;
            } },
          { uses: ['role.dres'], test: is('role.dres', '"deployments"'),
            why: (get) => (get('role.dres') === '"deployments.apps"'
              ? `deployments.apps is how kubectl writes the resource and its group together, as in its error messages. In a rule the group goes in apiGroups, and the resource is just deployments. ${ALICE_DEPLOY}.`
              : `Deployment is the kind. The resource, as the API spells it, is deployments: lowercase and plural. ${ALICE_DEPLOY}.`) },
        ] },
      { id: 'l_pods', from: 'role', to: 'pod', label: 'get pod',
        ok: 'The first rule grants get on pods in the core group.',
        rules: [
          { uses: ['role.pgroup'], test: is('role.pgroup', '""'),
            why: (get) => `${get('role.pgroup') === '"v1"'
              ? 'v1 is the version of the core group, not a group.'
              : 'The core group has no name in the API, so "core" matches nothing.'} A rule writes the core group as "". kubectl logs reads the pod first, and that fails: ${ALICE_POD}.` },
        ] },
      { id: 'l_logs', from: 'role', to: 'log', label: 'pods/log',
        ok: 'The first rule also grants get on the log subresource of pods.',
        rules: [
          { uses: ['role.pgroup'], test: is('role.pgroup', '""'),
            why: (get) => `The log subresource sits in the core group with its pod, and the rule names the group ${get('role.pgroup')}, so neither the pod nor its log can be read. ${ALICE_POD}.` },
          { uses: ['role.sub'], test: is('role.sub', '"pods/log"'),
            why: (get) => `${get('role.sub') === '"pods/logs"'
              ? 'The subresource is log, singular.'
              : 'A subresource is written after its resource with a slash, so logs alone matches nothing.'} The rule must name pods/log. kubectl reads the pod, and then the API server refuses the log: ${ALICE_LOG}.` },
        ] },
    ],
    route: ['l_who', 'l_ref', 'l_deploy', 'l_pods', 'l_logs'],
    solution: { 'role.pgroup': '""', 'role.sub': '"pods/log"', 'role.dgroup': '"apps"', 'role.dres': '"deployments"' },
  },
  {
    key: 'cluster_scope',
    title: 'Grant Access Across the Cluster',
    goal: 'The node agent lists every node and every pod in the cluster.',
    story: 'Some objects belong to no namespace: nodes, namespaces, and the ClusterRoles themselves. A RoleBinding grants only inside its own namespace, even when it points at a ClusterRole. To reach nodes, or pods in every namespace at once, you need a ClusterRoleBinding.',
    facts: ['The agent runs as the ServiceAccount node-agent in the namespace monitoring.',
      'A teammate already wrote the ClusterRole node-reader. It grants get and list on nodes and pods.',
      'Nodes belong to no namespace. kubectl get pods --all-namespaces asks for every pod in the cluster in one request.',
      'You apply the binding with kubectl apply -n monitoring. A ClusterRoleBinding has no namespace, so the flag does nothing to it.'],
    success: 'kubectl lists every node and every pod in the cluster. The agent can read them and change nothing.',
    learn: [{ label: 'Kubernetes Security', href: '/docs/kubernetes_security/' }, { label: 'Multi-Tenancy', href: '/docs/multi_tenancy/' }],
    verb: 'Run the Agent',
    output: 'Pod Log',
    parts: [
      { id: 'agent', kind: 'Pod', name: 'node-agent', x: 1, y: 1, fixed: true,
        yaml: '# The agent\'s pod in the namespace monitoring.\nserviceAccountName: node-agent\n# Every minute it runs:\nkubectl get nodes\nkubectl get pods --all-namespaces', options: {} },
      { id: 'sa', kind: 'ServiceAccount', name: 'node-agent', icon: 'user', x: 2, y: 1, fixed: true,
        yaml: 'apiVersion: v1\nkind: ServiceAccount\nmetadata:\n  name: node-agent\n  namespace: monitoring', options: {} },
      { id: 'crb', kind: 'Binding', name: 'node-agent', icon: 'key', x: 3, y: 1,
        yaml: `apiVersion: ${RBAC}/v1\nkind: {{bkind}}\nmetadata:\n  name: node-agent\nsubjects:\n  - kind: ServiceAccount\n    name: node-agent\n    namespace: {{sns}}\nroleRef:\n  apiGroup: ${RBAC}\n  kind: {{rkind}}\n  name: {{rname}}`,
        options: { bkind: ['ClusterRoleBinding', 'RoleBinding'], sns: ['monitoring', 'default', 'kube-system'],
          rkind: ['ClusterRole', 'Role'], rname: ['node-reader', 'view', 'node-agent'] } },
      { id: 'crole', kind: 'ClusterRole', name: 'node-reader', icon: 'role', x: 4, y: 1, fixed: true,
        yaml: `apiVersion: ${RBAC}/v1\nkind: ClusterRole\nmetadata:\n  name: node-reader\nrules:\n  - apiGroups: [""]\n    resources: ["nodes", "pods"]\n    verbs: ["get", "list"]`, options: {} },
      { id: 'node', kind: 'Node', name: 'node-1', x: 5, y: 1, fixed: true,
        yaml: '# A node. Nodes belong to no namespace.\nNAME     STATUS   ROLES    VERSION\nnode-1   Ready    <none>   v1.38.0', options: {} },
      { id: 'pods', kind: 'Namespace', name: 'every namespace', x: 5, y: 2, fixed: true,
        yaml: `# Pods across the whole cluster.\nNAMESPACE    NAME\nteam-a       ${POD}\nmonitoring   node-agent\nkube-system  coredns-7c65d6cfc9-5wq26`, options: {} },
    ],
    links: [
      { id: 'l_crb_subject', from: 'sa', to: 'crb', label: 'subject',
        ok: 'The binding names the ServiceAccount node-agent in monitoring.',
        rules: [
          { uses: ['crb.sns'], test: is('crb.sns', 'monitoring'),
            why: (get) => `The binding names the ServiceAccount node-agent in ${get('crb.sns')}, and the agent runs as node-agent in monitoring, a different identity. ${AGENT_NODES}.` },
        ] },
      { id: 'l_crb_ref', from: 'crb', to: 'crole', label: 'roleRef',
        ok: 'The binding points at the ClusterRole node-reader.',
        rules: [
          { uses: ['crb.bkind', 'crb.rkind'], test: is('crb.rkind', 'ClusterRole'),
            why: (get) => (get('crb.bkind') === 'ClusterRoleBinding'
              ? 'The API server rejects the binding: The ClusterRoleBinding "node-agent" is invalid: roleRef.kind: Unsupported value: "Role": supported values: "ClusterRole".'
              : `roleRef kind Role looks for a Role named ${get('crb.rname')} in the binding's namespace, monitoring, and there is none. The role the agent needs, node-reader, is a ClusterRole. The binding grants nothing. ${AGENT_NODES}.`) },
          { uses: ['crb.rname'], test: is('crb.rname', 'node-reader'),
            why: (get) => {
              if (get('crb.rname') === 'view') return `The built-in ClusterRole view reads most objects inside namespaces, and it grants nothing on nodes. ${AGENT_NODES}.`;
              const reported = get('crb.bkind') === 'ClusterRoleBinding' && get('crb.sns') === 'monitoring';
              return `No ClusterRole is named node-agent; that is the ServiceAccount. The binding grants nothing. ${AGENT_NODES}${reported ? notFound('clusterrole', 'node-agent') : ''}.`;
            } },
        ] },
      { id: 'l_nodes', from: 'crole', to: 'node', label: 'list nodes',
        ok: 'A ClusterRoleBinding grants node-reader across the cluster, nodes included.',
        rules: [
          { uses: ['crb.bkind'], test: is('crb.bkind', 'ClusterRoleBinding'),
            why: `A RoleBinding grants its role only inside its own namespace, monitoring, even when the role is a ClusterRole. Nodes belong to no namespace, so the grant never reaches them. ${AGENT_NODES}.` },
        ] },
      { id: 'l_all_pods', from: 'crole', to: 'pods', label: 'all namespaces',
        ok: 'The agent lists pods in every namespace in one request.',
        rules: [
          { uses: ['crb.bkind'], test: is('crb.bkind', 'ClusterRoleBinding'),
            why: `A RoleBinding in monitoring lets the agent list pods in monitoring only. Listing every namespace at once is a request at the cluster scope. ${AGENT_ALL_PODS}.` },
        ] },
    ],
    route: ['l_crb_subject', 'l_crb_ref', 'l_nodes', 'l_all_pods'],
    solution: { 'crb.bkind': 'ClusterRoleBinding', 'crb.sns': 'monitoring', 'crb.rkind': 'ClusterRole', 'crb.rname': 'node-reader' },
  },
  {
    key: 'least_privilege',
    title: 'Deploy With Least Privilege',
    goal: 'The CI job rolls out a new image to staging, and it cannot read Secrets or touch prod.',
    story: 'A CI job holds a token that anyone who breaks into the pipeline can steal. Give that token exactly what the job needs and nothing more. A broad built-in role makes the rollout work, and it also hands over every Secret in reach.',
    facts: ['The job runs as the ServiceAccount deployer in the namespace ci. The Deployment it rolls out lives in staging, in the API group apps.',
      'kubectl set image reads the Deployment first (get), then sends the new image as a PATCH request (patch).',
      'The job may change the Deployment web in staging and nothing else: no Secrets, no prod.',
      'The built-in ClusterRole edit reads and changes most objects in a namespace, Secrets included. A ClusterRoleBinding ignores the namespace line and grants in every namespace.'],
    success: 'deployment.apps/web image updated. The job rolls out to staging, and it still cannot read a Secret or touch prod.',
    learn: [{ label: 'Kubernetes Security', href: '/docs/kubernetes_security/' }, { label: 'Multi-Tenancy', href: '/docs/multi_tenancy/' },
      { label: 'Secrets', href: '/docs/secrets/' }],
    verb: 'Run the Deploy Step',
    output: 'Job Log',
    parts: [
      { id: 'runner', kind: 'Runner', name: 'deploy-job', lang: 'Shell', x: 1, y: 1, fixed: true,
        yaml: '# The CI job\'s pod runs in the namespace ci as\n# the ServiceAccount deployer. Its deploy step:\nkubectl set image deployment/web \\\n  web=registry.example.com/web:1.5 -n staging', options: {} },
      { id: 'sa', kind: 'ServiceAccount', name: 'deployer', icon: 'user', x: 2, y: 1, fixed: true,
        yaml: 'apiVersion: v1\nkind: ServiceAccount\nmetadata:\n  name: deployer\n  namespace: ci', options: {} },
      { id: 'rb', kind: 'Binding', name: 'deployer', icon: 'key', x: 3, y: 1,
        yaml: `apiVersion: ${RBAC}/v1\nkind: {{bkind}}\nmetadata:\n  name: deployer\n  namespace: staging\nsubjects:\n  - kind: ServiceAccount\n    name: deployer\n    namespace: {{sns}}\nroleRef:\n  apiGroup: ${RBAC}\n  kind: {{rkind}}\n  name: {{rname}}`,
        options: { bkind: ['RoleBinding', 'ClusterRoleBinding'], sns: ['ci', 'staging'], rkind: ['Role', 'ClusterRole'], rname: ['deployer', 'edit'] } },
      { id: 'role', kind: 'Role', name: 'deployer', x: 4, y: 1,
        yaml: `apiVersion: ${RBAC}/v1\nkind: Role\nmetadata:\n  name: deployer\n  namespace: staging\nrules:\n  - apiGroups: [{{group}}]\n    resources: ["deployments"]\n    verbs: [{{verbs}}]`,
        options: { group: ['"apps"', '""', '"apps/v1"'], verbs: ['"get", "patch"', '"get", "update"', '"patch"'] } },
      { id: 'deploy', kind: 'Deployment', name: 'staging/web', x: 5, y: 1, fixed: true,
        yaml: '# The Deployment web in staging.\napiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: web\n  namespace: staging', options: {} },
      { id: 'secret', kind: 'Secret', name: 'staging/db-password', x: 5, y: 2, fixed: true,
        yaml: '# The database password in staging.\napiVersion: v1\nkind: Secret\nmetadata:\n  name: db-password\n  namespace: staging', options: {} },
      { id: 'prod', kind: 'Deployment', name: 'prod/web', x: 5, y: 3, fixed: true,
        yaml: '# The same app in production.\napiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: web\n  namespace: prod', options: {} },
    ],
    links: [
      { id: 'l_ci_subject', from: 'sa', to: 'rb', label: 'subject',
        ok: 'The binding names the ServiceAccount deployer in ci.',
        rules: [
          { uses: ['rb.sns'], test: is('rb.sns', 'ci'),
            why: `The binding names the ServiceAccount deployer in staging, and the job runs as deployer in ci, a different identity. ${CI_GET}.` },
        ] },
      { id: 'l_ci_ref', from: 'rb', to: 'role', label: 'roleRef',
        ok: 'A RoleBinding in staging hands the job the Role deployer and nothing else.',
        rules: [
          { uses: ['rb.bkind', 'rb.rkind'], test: (get) => !(get('rb.bkind') === 'ClusterRoleBinding' && get('rb.rkind') === 'Role'),
            why: 'The API server rejects the binding: The ClusterRoleBinding "deployer" is invalid: roleRef.kind: Unsupported value: "Role": supported values: "ClusterRole".' },
          { uses: ['rb.rkind', 'rb.rname'], test: (get) => get('rb.rkind') === 'Role' && get('rb.rname') === 'deployer',
            why: (get) => {
              const reported = get('rb.sns') === 'ci';
              if (get('rb.rkind') === 'Role') return `There is no Role named edit in staging; edit is a built-in ClusterRole. The binding grants nothing. ${CI_GET}${reported ? notFound('role', 'edit') : ''}.`;
              if (get('rb.rname') === 'deployer') return `No ClusterRole is named deployer; deployer is a Role in staging. The binding grants nothing. ${CI_GET}${reported ? notFound('clusterrole', 'deployer') : ''}.`;
              return `The built-in ClusterRole edit grants far more than the rollout needs: it also reads and changes Secrets, Services and every workload ${
                get('rb.bkind') === 'ClusterRoleBinding' ? 'in every namespace' : 'in staging'}. Bind the Role deployer, which grants only get and patch on Deployments in staging.`;
            } },
        ] },
      { id: 'l_patch', from: 'role', to: 'deploy', label: 'get, patch',
        ok: 'The Role lets the job read the Deployment web and patch it.',
        rules: [
          { uses: ['role.group'], test: is('role.group', '"apps"'),
            why: (get) => `${get('role.group') === '""'
              ? 'Deployments live in the group apps, not in the core group "".'
              : 'apps/v1 is the group and the version together; a rule names the group alone, apps.'} kubectl reads the Deployment first, and that fails: ${CI_GET}.` },
          { uses: ['role.verbs'], test: is('role.verbs', '"get", "patch"'),
            why: (get) => (get('role.verbs') === '"get", "update"'
              ? `kubectl set image sends the change as a PATCH request: the verb patch, not update. It reads the Deployment, then the API server refuses the patch: ${CI_PATCH}.`
              : `kubectl set image reads the Deployment before it patches it, and the rule has no get. ${CI_GET}.`) },
        ] },
      { id: 'l_secret', from: 'runner', to: 'secret', label: 'must be blocked', kind: 'deny', needs: ['rb'],
        ok: 'The API server answers Forbidden when the job asks for the Secret db-password. That refusal is what you want.',
        rules: [
          { uses: ['rb.bkind', 'rb.rkind', 'rb.rname', 'rb.sns'],
            test: (get) => !(get('rb.rkind') === 'ClusterRole' && get('rb.rname') === 'edit' && get('rb.sns') === 'ci'),
            why: (get) => `The ClusterRole edit lets the job read Secrets: kubectl get secret db-password -n staging -o yaml returns the database password, only base64 encoded, which anyone can decode. A stolen CI token now reads every Secret ${
              get('rb.bkind') === 'ClusterRoleBinding' ? 'in the cluster' : 'in staging'}.` },
        ] },
      { id: 'l_prod', from: 'runner', to: 'prod', label: 'must be blocked', kind: 'deny', needs: ['rb'],
        ok: 'The API server answers Forbidden when the job tries to change the Deployment web in prod. That refusal is what you want.',
        rules: [
          { uses: ['rb.bkind', 'rb.rkind', 'rb.rname', 'rb.sns'],
            test: (get) => !(get('rb.bkind') === 'ClusterRoleBinding' && get('rb.rkind') === 'ClusterRole' && get('rb.rname') === 'edit' && get('rb.sns') === 'ci'),
            why: 'A ClusterRoleBinding grants edit in every namespace, prod included. kubectl set image -n prod now succeeds, so a bad build can ship straight to production.' },
        ] },
    ],
    route: ['l_ci_subject', 'l_ci_ref', 'l_patch'],
    solution: { 'rb.bkind': 'RoleBinding', 'rb.sns': 'ci', 'rb.rkind': 'Role', 'rb.rname': 'deployer', 'role.group': '"apps"', 'role.verbs': '"get", "patch"' },
  },
];

// The pack the Builder pages read. Every file in this folder exports one.
export const PACK = {
  key: 'rbac',
  order: 7,
  title: 'Access Builder',
  blurb: 'Connect users and service accounts to Roles and bindings, so each can do its job and nothing more.',
  topics: ['kubernetes_security', 'multi_tenancy'],
  scenarios: SCENARIOS,
};
