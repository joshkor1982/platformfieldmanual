// The five Policy Builder scenarios, easy to hard. Each one is a task a
// platform engineer does with admission policy: a built-in
// ValidatingAdmissionPolicy and its binding, a Kyverno policy started in audit
// mode and read through its report, a mutating policy that adds a default
// before validation runs, an exception for one image in one namespace, and a
// conftest check that catches the same mistake in CI before merge.
//
// The shape is the same as the Cluster Builder (kubernetes.mjs): {{name}} marks
// a value the player fills in, `given` carries a finished value from an earlier
// scenario, and each rule's `why` says what the real tool does. Every quoted
// message was reproduced on a kind cluster running Kubernetes 1.38.0 with API
// server audit logging on and Kyverno 1.20.0 (policies.kyverno.io/v1, Helm
// chart 3.10.0, exceptions enabled for the namespace policy-exceptions), and
// with conftest 0.71.1 (OPA 1.21.1 inside), run with --no-color.

const is = (ref, want) => (get) => get(ref) === want;

// Scenario 1: the built-in ValidatingAdmissionPolicy.
const VAP_MSG = 'a Deployment in shop may run at most 5 replicas';
const VAP_DENIED = `ValidatingAdmissionPolicy 'max-replicas' with binding 'max-replicas-shop' denied request: ${VAP_MSG}`;
const VAP_WARNING = `Warning: Validation failed for ValidatingAdmissionPolicy 'max-replicas' with binding 'max-replicas-shop': ${VAP_MSG}`;
const EXPR_OK = 'object.spec.replicas <= 5';
const EXPR_INV = 'object.spec.replicas > 5';
const EXPR_BAD = 'spec.replicas <= 5';
const COMPILE = `The API server refuses the policy: spec.validations[0].expression: Invalid value: "${EXPR_BAD}": compilation failed: ERROR: <input>:1:1: undeclared reference to 'spec'. The object under review is the variable object. No policy is stored, so nothing is checked`;
const vapReaches = (get) => get('vap.res') === 'deployments' && get('bind.policy') === 'max-replicas';

// Kyverno's refusal, as kubectl prints it after its own prefix.
const kyvernoDenied = (policy, message) =>
  `admission webhook "vpol.validate.kyverno.svc-fail" denied the request: Policy ${policy} failed: ${message}`;
const LATEST_MSG = 'images must name a version, not latest';
const LATEST_DENIED = kyvernoDenied('disallow-latest-tag', LATEST_MSG);
const TEAM_DENIED = kyvernoDenied('require-team-label', 'every pod needs a team label');

// Scenario 2 and 4: the disallow-latest-tag policy.
const LIST_OK = 'object.spec.containers';
const LIST_BAD = 'object.spec.template.spec.containers';
const TEST_OK = "!c.image.endsWith(':latest')";
const TEST_INV = "c.image.endsWith(':latest')";

const LATEST_POLICY = `apiVersion: policies.kyverno.io/v1
kind: ValidatingPolicy
metadata:
  name: disallow-latest-tag
spec:
  validationActions: [{{action}}]
  evaluation:
    background:
      enabled: {{bg}}
  matchConstraints:
    resourceRules:
      - apiGroups: [""]
        apiVersions: [v1]
        operations: [CREATE, UPDATE]
        resources: [pods]
  validations:
    - expression: >-
        {{list}}.all(c,
          {{test}})
      message: ${LATEST_MSG}`;

const deployment = (name, image, note) => `# ${note}
apiVersion: apps/v1
kind: Deployment
metadata:
  name: ${name}
  namespace: shop
spec:
  template:
    spec:
      containers:
        - name: ${name}
          image: ${image}`;

const WEB_IMAGE = 'registry.example.com/shop/web:1.5';
const WORKER_IMAGE = 'registry.example.com/shop/worker:latest';

// Scenario 2: what the background scan records for a workload.
const scanWhy = (who, inverted) => ({
  bg: `With background off, Kyverno checks only new admission requests. ${who} was running before the policy existed, so it appears in no report until someone changes it.`,
  list: `A pod keeps its containers under object.spec.containers and has no template field. For Deployments and ReplicaSets, Kyverno rewrites object.spec to object.spec.template.spec, so their copy reads object.spec.template.spec.template.spec.containers, one template too many. Every result in shop is error: no such key: template, and an error is not a fail, so ${who} hides among the errors.`,
  test: `The expression must be true for a good pod. This one is true only for latest images, so ${inverted}`,
});

// Scenario 3: the mutating policy.
const GUARD_OK = "!has(object.metadata.labels) || !('team' in object.metadata.labels)";
const GUARD_ALL = 'true';
const GUARD_INV = "has(object.metadata.labels) && 'team' in object.metadata.labels";
const GUARD_ERR = "!('team' in object.metadata.labels)";
const mpolRunsOnCreate = (get) => get('mpol.kind') === 'MutatingPolicy' && get('mpol.ops') === 'CREATE, UPDATE';

const REQUIRE_TEAM = `# Enforced in the cluster today.
apiVersion: policies.kyverno.io/v1
kind: ValidatingPolicy
metadata:
  name: require-team-label
spec:
  validationActions: [Deny]
  matchConstraints:
    resourceRules:
      - apiGroups: [""]
        apiVersions: [v1]
        operations: [CREATE, UPDATE]
        resources: [pods]
  validations:
    - expression: >-
        object.metadata.?labels[?'team']
          .orValue('') != ''
      message: every pod needs a team label`;

const DEFAULT_TEAM = `apiVersion: policies.kyverno.io/v1
kind: {{kind}}
metadata:
  name: default-team-label
spec:
  matchConstraints:
    resourceRules:
      - apiGroups: [""]
        apiVersions: [v1]
        operations: [{{ops}}]
        resources: [pods]
  matchConditions:
    - name: team-label-missing
      expression: >-
        {{guard}}
  mutations:
    - patchType: ApplyConfiguration
      applyConfiguration:
        expression: >
          Object{
            metadata: Object.metadata{
              labels: Object.metadata.labels{
                team: "unassigned"
              }
            }
          }`;

// Scenario 4: the exception.
const COND_OK = "object.metadata.namespace == 'load-test'";
const COND_ALL = 'true';
const COND_NAME = "object.metadata.name == 'loadgen'";
const LOADGEN_IMAGE = 'registry.example.com/vendor/loadgen:latest';
const METRICS_IMAGE = 'registry.example.com/load-test/metrics:latest';
const IMG_ALL = `object.spec.containers.all(c, c.image == '${LOADGEN_IMAGE}')`;
const IMG_ANY = `object.spec.containers.exists(c, c.image == '${LOADGEN_IMAGE}')`;
const exceptionWorks = (get) => get('exc.ns') === 'policy-exceptions' && get('exc.pname') === 'disallow-latest-tag' && get('exc.pkind') === 'ValidatingPolicy';
const loadgenOutcome = (get) => {
  if (get('policy.action') === 'Deny') return `Kyverno refuses loadgen: ${LATEST_DENIED}.`;
  if (get('policy.action') === 'Audit') return 'loadgen gets in today only because the policy still audits. The moment you switch to Deny, Kyverno refuses it.';
  return 'Once the policy denies, Kyverno refuses loadgen.';
};

const EXCEPTION = `apiVersion: policies.kyverno.io/v1
kind: PolicyException
metadata:
  name: load-test-latest
  namespace: {{ns}}
spec:
  policyRefs:
    - name: {{pname}}
      kind: {{pkind}}
  matchConditions:
    - name: load-test-only
      expression: "{{cond}}"
    - name: loadgen-image-only
      expression: >-
        {{img}}
  expiresAt: '2027-03-31T00:00:00Z'
  properties:
    reason: vendor publishes loadgen only as latest`;

const pod = (name, ns, image, labels, note) => `# ${note}
apiVersion: v1
kind: Pod
metadata:
  name: ${name}
  namespace: ${ns}${labels ? `\n  labels:\n    ${labels}` : ''}
spec:
  containers:
    - name: ${name}
      image: ${image}`;

// Scenario 5: conftest in CI.
const RULE_OK = 'deny contains msg if';
const RULE_V0 = 'deny[msg]';
const RULE_WARN = 'warn contains msg if';
const PATH_OK = 'input.spec.template.spec.containers';
const PATH_POD = 'input.spec.containers';
const LOAD_DIR = 'conftest stops before it tests anything: Error: running test: load: loading policies: load: 1 error occurred during loading: stat policies: no such file or directory. The Rego file lives in policy/';
const LOAD_V0 = 'conftest refuses the file: rego_parse_error: `if` keyword is required before rule body, and rego_parse_error: `contains` keyword is required for partial set rules. deny[msg] { is the old Rego v0 syntax, and conftest reads Rego v1 by default';
const CONFTEST_FAIL = 'FAIL - manifests/worker.yaml - main - container worker uses the latest tag';

const REGO = `# policy/deployment.rego
package {{pkg}}

{{rule}} {
  input.kind == "Deployment"
  some c in {{path}}
  endswith(c.image, ":latest")
  msg := sprintf(
    "container %s uses the latest tag",
    [c.name])
}`;

export const SCENARIOS = [
  {
    key: 'validating_admission_policy',
    title: 'Cap Replicas With a ValidatingAdmissionPolicy',
    goal: 'The API server refuses any Deployment in shop with more than 5 replicas, and web at 3 replicas still applies.',
    story: 'Last week someone applied web with replicas: 20 and filled every node. Kubernetes has a policy engine built into the API server: a ValidatingAdmissionPolicy holds a rule written in CEL (Common Expression Language), and a ValidatingAdmissionPolicyBinding turns it on for some namespaces and says what a failure does. You cap Deployments in shop at 5 replicas.',
    facts: ['A ValidatingAdmissionPolicy does nothing on its own. A binding names it in policyName and sets validationActions. Until a binding names the policy, the API server checks nothing.',
      'In the expression, the object under review is the variable object, so the replica count is object.spec.replicas. The expression describes a good object: true passes, false fails.',
      'resourceRules name resources the way the API spells them in its URLs: lowercase and plural, such as pods or services. Deployments live in the API group apps.',
      'validationActions: Deny refuses the request. Warn admits it and prints a warning in the kubectl output. Audit admits it and writes the failure into the API server\'s audit log, which exists only when the cluster turns audit logging on.',
      'Audit or Warn is how you try a new rule before it can block anyone. You already checked this one: kubectl get deployments -n shop shows web at 3 replicas and nothing above 5, so Deny refuses nothing that runs today.',
      'The binding matches the namespace shop by its kubernetes.io/metadata.name label, which every namespace carries.'],
    success: `web at 3 replicas is created. web at 20 replicas is refused: ${VAP_DENIED}.`,
    learn: [{ label: 'Kubernetes Security', href: '/docs/kubernetes_security/' }, { label: 'Kyverno', href: '/docs/kyverno/' }],
    verb: 'Apply web',
    output: 'kubectl Output',
    zone: 'Cluster',
    parts: [
      { id: 'web', kind: 'Deployment', name: 'web', lang: 'YAML', x: 1, y: 1, fixed: true,
        yaml: '# You apply this. Then someone applies it\n# again with replicas: 20, which must fail.\napiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: web\n  namespace: shop\nspec:\n  replicas: 3', options: {} },
      { id: 'vap', kind: 'ValidatingAdmissionPolicy', name: 'max-replicas', icon: 'shield', lang: 'YAML', x: 3, y: 1,
        yaml: `apiVersion: admissionregistration.k8s.io/v1\nkind: ValidatingAdmissionPolicy\nmetadata:\n  name: max-replicas\nspec:\n  failurePolicy: Fail\n  matchConstraints:\n    resourceRules:\n      - apiGroups: ["apps"]\n        apiVersions: ["v1"]\n        operations: ["CREATE", "UPDATE"]\n        resources: ["{{res}}"]\n  validations:\n    - expression: "{{expr}}"\n      message: ${VAP_MSG}`,
        options: { res: ['deployments', 'Deployment', 'deployment'], expr: [EXPR_OK, EXPR_INV, EXPR_BAD] } },
      { id: 'bind', kind: 'ValidatingAdmissionPolicyBinding', name: 'max-replicas-shop', icon: 'key', lang: 'YAML', x: 2, y: 2,
        yaml: 'apiVersion: admissionregistration.k8s.io/v1\nkind: ValidatingAdmissionPolicyBinding\nmetadata:\n  name: max-replicas-shop\nspec:\n  policyName: {{policy}}\n  validationActions: [{{action}}]\n  matchResources:\n    namespaceSelector:\n      matchLabels:\n        kubernetes.io/metadata.name: shop',
        options: { policy: ['max-replicas', 'max-replicas-shop'], action: ['Deny', 'Warn', 'Audit'] } },
    ],
    links: [
      { id: 'l_bind', from: 'bind', to: 'vap', label: 'policyName', kind: 'ref',
        ok: 'The binding names max-replicas, so the API server enforces that policy in shop.',
        rules: [
          { uses: ['bind.policy'], test: is('bind.policy', 'max-replicas'),
            why: 'max-replicas-shop is the binding\'s own name. No policy has that name, and the API server accepts a binding to a missing policy without an error. Nothing is enforced, and the API server stores web at 20 replicas.' },
        ] },
      { id: 'l_admit', from: 'web', to: 'vap', label: 'admission', needs: ['bind'],
        ok: 'web at 3 replicas is within the cap, so the API server creates it.',
        rules: [
          { uses: ['vap.expr'], test: (get) => get('vap.expr') !== EXPR_BAD, why: `${COMPILE}.` },
          { uses: ['vap.expr'], test: (get) => get('vap.expr') !== EXPR_INV,
            why: (get) => {
              const lead = vapReaches(get) ? '' : 'Once the policy reaches web, ';
              const action = get('bind.action');
              let tail = '. What happens next depends on validationActions';
              if (action === 'Deny') tail = `, and the API server refuses it: ${VAP_DENIED}`;
              if (action === 'Warn') tail = `. kubectl prints ${VAP_WARNING}, and web is created anyway`;
              if (action === 'Audit') tail = '. The failure goes into the audit log, and web is created';
              return `${lead}${lead ? 'the' : 'The'} expression must be true for a good Deployment. At 3 replicas, object.spec.replicas > 5 is false, so web fails the check${tail}. At 20 replicas the same check passes.`;
            } },
        ] },
      { id: 'l_cap', from: 'web', to: 'bind', label: 'replicas: 20', kind: 'deny',
        ok: `The API server refuses web at 20 replicas: ${VAP_DENIED}.`,
        rules: [
          { uses: ['vap.expr'], test: (get) => get('vap.expr') !== EXPR_BAD, why: `${COMPILE}, and the API server stores web at 20 replicas.` },
          { uses: ['vap.res'], test: is('vap.res', 'deployments'),
            why: (get) => `The policy names ${get('vap.res')}. resourceRules match the resource as the API spells it in its URLs, deployments, so the policy matches no request, and the API server stores web at 20 replicas. It stores the policy without a warning, and the policy's status shows no problem either.` },
          { uses: ['bind.policy'], test: is('bind.policy', 'max-replicas'),
            why: 'The binding names max-replicas-shop, its own name, and no policy has that name. Nothing is enforced, and the API server stores web at 20 replicas.' },
          { uses: ['vap.expr'], test: (get) => get('vap.expr') !== EXPR_INV,
            why: 'The expression is true for a bad Deployment: at 20 replicas, object.spec.replicas > 5 is true, so web passes the check and the API server stores it.' },
          { uses: ['bind.action'], test: is('bind.action', 'Deny'),
            why: (get) => (get('bind.action') === 'Warn'
              ? `kubectl prints ${VAP_WARNING}, and the API server stores web at 20 replicas. Warn never refuses a request.`
              : 'The API server stores web at 20 replicas and only writes the failure into the audit log, as the annotation validation.policy.admission.k8s.io/validation_failure on the request\'s event. The person running kubectl sees nothing. Audit is for a rule you have not checked yet, and you have checked this one.') },
        ] },
    ],
    route: ['l_bind', 'l_admit'],
    solution: { 'vap.res': 'deployments', 'vap.expr': EXPR_OK, 'bind.policy': 'max-replicas', 'bind.action': 'Deny' },
  },
  {
    key: 'audit_report',
    title: 'Find What Already Uses the Latest Tag',
    goal: 'Kyverno reports every workload in shop that runs a latest image, and blocks no deploy.',
    story: 'The team wants to forbid the latest tag: a tag that moves means two pods of one Deployment can run different code. Turning on Deny today would block deploys nobody has looked at yet. You start a Kyverno policy in audit mode and read its report to find what already breaks the rule.',
    facts: ['Kyverno 1.20 writes policies in the policies.kyverno.io/v1 API. It refuses to create a policy of the old kyverno.io/v1 ClusterPolicy kind.',
      'A policy that matches pods also checks Deployments, ReplicaSets, Jobs and the other pod controllers. Kyverno writes those variants itself and points them at the pod template.',
      'Each validation expression must be true for a good resource. A pod keeps its containers under object.spec.containers.',
      'validationActions: [Audit] admits every request and records the results in policy reports. [Deny] refuses a request that fails.',
      'With evaluation.background.enabled: true, Kyverno scans existing resources when the policy is created and again every hour, the default interval of its reports controller. With false, it checks only new admission requests.',
      'Kyverno writes results for namespaced resources, such as Deployments and pods, to PolicyReports in the resource\'s namespace. ClusterPolicyReports hold results for cluster-scoped resources, such as Namespaces.',
      `web runs ${WEB_IMAGE} and worker runs ${WORKER_IMAGE}. Both were running before the policy.`],
    success: 'kubectl get policyreport -n shop lists the Deployment worker, its ReplicaSet and its pod with FAIL 1, and the same three for web with PASS 1. Nothing was blocked, and the team behind worker knows what to fix.',
    learn: [{ label: 'Kyverno', href: '/docs/kyverno/' }],
    verb: 'Read the Report',
    output: 'kubectl Output',
    zone: 'Cluster',
    parts: [
      { id: 'policy', kind: 'ValidatingPolicy', name: 'disallow-latest-tag', icon: 'shield', lang: 'YAML', x: 2, y: 1, yaml: LATEST_POLICY,
        options: { action: ['Audit', 'Deny'], bg: ['true', 'false'], list: [LIST_OK, LIST_BAD], test: [TEST_OK, TEST_INV] } },
      { id: 'web', kind: 'Deployment', name: 'web', lang: 'YAML', x: 3, y: 1, fixed: true, yaml: deployment('web', WEB_IMAGE, 'Running since last month.'), options: {} },
      { id: 'worker', kind: 'Deployment', name: 'worker', lang: 'YAML', x: 3, y: 2, fixed: true, yaml: deployment('worker', WORKER_IMAGE, 'Running since last month.'), options: {} },
      { id: 'term', kind: 'Terminal', name: 'laptop', lang: 'Shell', x: 1, y: 2, fixed: true, outside: true,
        yaml: '# Read what the policy found.\nkubectl get {{report}}',
        options: { report: ['policyreport -n shop', 'clusterpolicyreport', 'vpol disallow-latest-tag'] } },
    ],
    links: [
      { id: 'l_scan_worker', from: 'policy', to: 'worker', label: 'background scan',
        ok: `The scan finds worker running ${WORKER_IMAGE} and records a fail for the Deployment, its ReplicaSet and its pod.`,
        rules: [
          { uses: ['policy.bg'], test: is('policy.bg', 'true'), why: scanWhy('worker').bg },
          { uses: ['policy.list'], test: is('policy.list', LIST_OK), why: scanWhy('worker').list },
          { uses: ['policy.test'], test: is('policy.test', TEST_OK),
            why: scanWhy('worker', 'the report shows worker as pass and web as fail, the opposite of the truth.').test },
        ] },
      { id: 'l_scan_web', from: 'policy', to: 'web', label: 'background scan',
        ok: 'The scan records a pass for web, which names version 1.5.',
        rules: [
          { uses: ['policy.bg'], test: is('policy.bg', 'true'), why: scanWhy('web').bg },
          { uses: ['policy.list'], test: is('policy.list', LIST_OK), why: scanWhy('web').list },
          { uses: ['policy.test'], test: is('policy.test', TEST_OK),
            why: scanWhy('web', 'the scan records a fail for web, which names 1.5. The false alarm sends its team to fix nothing.').test },
        ] },
      { id: 'l_deploy', from: 'worker', to: 'policy', label: 'next rollout',
        ok: 'worker\'s next rollout goes through. Kyverno records the result and blocks nothing.',
        rules: [
          { uses: ['policy.action'], test: is('policy.action', 'Audit'),
            why: (get) => (get('policy.list') === LIST_OK && get('policy.test') === TEST_OK
              ? `The team behind worker has not seen a report yet, and its next rollout fails: ${LATEST_DENIED}. Start in Audit, and switch to Deny once the report is clean.`
              : 'With Deny, Kyverno starts refusing requests today, before anyone has read a report. Start in Audit, and switch to Deny once the report is clean.') },
        ] },
      { id: 'l_read', from: 'term', to: 'worker', label: 'reads report', kind: 'ref', needs: ['policy'],
        ok: 'kubectl lists one PolicyReport for each resource in shop, with the resource\'s kind, name and PASS and FAIL counts.',
        rules: [
          { uses: ['term.report'], test: is('term.report', 'policyreport -n shop'),
            why: (get) => (get('term.report') === 'clusterpolicyreport'
              ? 'ClusterPolicyReports hold results for cluster-scoped resources. worker lives in shop, so its result sits in a PolicyReport there, and this command prints No resources found.'
              : 'This lists the policy itself: NAME, AGE and READY true. READY says the policy compiled, not what it found.') },
        ] },
    ],
    route: ['l_scan_worker', 'l_read'],
    solution: { 'policy.action': 'Audit', 'policy.bg': 'true', 'policy.list': LIST_OK, 'policy.test': TEST_OK, 'term.report': 'policyreport -n shop' },
  },
  {
    key: 'mutate_default',
    title: 'Add a Default Label Before Validation Runs',
    goal: 'A pod with no team label gets team: unassigned and is admitted, and a pod that names its team keeps it.',
    story: 'The cluster enforces require-team-label with Deny. A batch tool creates pods with no labels at all, and Kyverno refuses every one. Instead of an exception, you add a default: a policy that sets team: unassigned when the label is missing. It works because the API server runs every mutation before any validation.',
    facts: ['The API server admits a request in two phases: mutating admission first, then validating admission. A validating policy sees the object after every mutation.',
      'A MutatingPolicy changes the resource in the request. A ValidatingPolicy only checks it. A GeneratingPolicy creates other resources. Each kind accepts only its own fields.',
      'kubectl apply of a pod that does not exist yet is a CREATE request.',
      'The policy applies only when every matchCondition is true. A condition that ends in an error refuses the request, because failurePolicy defaults to Fail.',
      'has(object.metadata.labels) is true when the pod has a labels map. Reading a key from a map that is not there is an error, and batch has no labels map at all.',
      'An ApplyConfiguration patch sets the label whatever its current value is.'],
    success: 'pod/batch created with team: unassigned, and require-team-label admitted it. pod/checkout created with team: payments.',
    learn: [{ label: 'Kyverno', href: '/docs/kyverno/' }, { label: 'Kubernetes Security', href: '/docs/kubernetes_security/' }],
    verb: 'Apply Pods',
    output: 'kubectl Output',
    zone: 'Cluster',
    parts: [
      { id: 'batch', kind: 'Pod', name: 'batch', lang: 'YAML', x: 1, y: 1, fixed: true,
        yaml: pod('batch', 'shop', 'registry.example.com/shop/batch:2.0', '', 'Created by the batch tool. No labels.'), options: {} },
      { id: 'checkout', kind: 'Pod', name: 'checkout', lang: 'YAML', x: 1, y: 2, fixed: true,
        yaml: pod('checkout', 'shop', 'registry.example.com/shop/checkout:3.1', 'team: payments', 'Names its own team.'), options: {} },
      { id: 'mpol', kind: 'MutatingPolicy', name: 'default-team-label', icon: 'shield', lang: 'YAML', x: 2, y: 1, yaml: DEFAULT_TEAM,
        options: { kind: ['MutatingPolicy', 'ValidatingPolicy', 'GeneratingPolicy'], ops: ['CREATE, UPDATE', 'UPDATE'],
          guard: [GUARD_OK, GUARD_ALL, GUARD_INV, GUARD_ERR] } },
      { id: 'req', kind: 'ValidatingPolicy', name: 'require-team-label', icon: 'shield', lang: 'YAML', x: 3, y: 1, fixed: true, yaml: REQUIRE_TEAM, options: {} },
    ],
    links: [
      { id: 'l_mutate', from: 'batch', to: 'mpol', label: 'mutating admission',
        ok: 'The policy matches batch, finds no team label and adds team: unassigned.',
        rules: [
          { uses: ['mpol.kind'], test: is('mpol.kind', 'MutatingPolicy'),
            why: (get) => `The API server refuses the policy: ${get('mpol.kind')} in version "v1" cannot be handled as a ${get('mpol.kind')}: strict decoding error: unknown field "spec.mutations". Only a MutatingPolicy changes the resource in the request. Nothing adds the label, and Kyverno refuses batch: ${TEAM_DENIED}.` },
          { uses: ['mpol.ops'], test: is('mpol.ops', 'CREATE, UPDATE'),
            why: `Applying a new pod is a CREATE, and the policy matches only UPDATE. Nothing adds the label, and Kyverno refuses batch: ${TEAM_DENIED}.` },
          { uses: ['mpol.guard'], test: (get) => get('mpol.guard') !== GUARD_ERR,
            why: 'The request fails: pods "batch" is forbidden, and the message quotes the condition and ends resulted in error: no such key: labels. batch has no labels map, and the condition reads it without checking has() first. failurePolicy is Fail, so the error refuses the request.' },
          { uses: ['mpol.guard'], test: (get) => get('mpol.guard') !== GUARD_INV,
            why: `This condition is true only when the team label already exists, the opposite of a default. batch is not mutated, and Kyverno refuses it: ${TEAM_DENIED}.` },
        ] },
      { id: 'l_validate', from: 'mpol', to: 'req', label: 'then validation',
        ok: 'require-team-label sees batch after the mutation, with team: unassigned, and admits it.', rules: [] },
      { id: 'l_keep', from: 'checkout', to: 'mpol', label: 'must be skipped', kind: 'deny',
        ok: 'The condition is false for checkout, which already has a team label, so the policy skips it and checkout keeps team: payments.',
        rules: [
          { uses: ['mpol.guard'], test: (get) => get('mpol.guard') !== GUARD_ALL && get('mpol.guard') !== GUARD_INV,
            why: (get) => {
              const cause = get('mpol.guard') === GUARD_ALL
                ? 'the condition true makes the policy run on every pod'
                : 'this condition is true for checkout, because checkout has a team label';
              return mpolRunsOnCreate(get)
                ? `${cause[0].toUpperCase()}${cause.slice(1)}, and the patch overwrites the label. checkout is stored with team: unassigned, and its costs land on no team.`
                : `Once the policy runs on new pods, ${cause}, and the patch overwrites the label: checkout ends up with team: unassigned.`;
            } },
        ] },
    ],
    route: ['l_mutate', 'l_validate'],
    solution: { 'mpol.kind': 'MutatingPolicy', 'mpol.ops': 'CREATE, UPDATE', 'mpol.guard': GUARD_OK },
  },
  {
    key: 'policy_exception',
    title: 'Exempt One Image in One Namespace',
    goal: 'Kyverno refuses latest images everywhere except the vendor image loadgen in the namespace load-test.',
    story: 'The audit report led every team to fix its tags except one. The load-test team runs a vendor tool, loadgen, that is published only as latest, and a versioned release is due next quarter. You switch disallow-latest-tag to Deny and grant a PolicyException for that one image in load-test, so the rule stays closed for everything else.',
    facts: ['This cluster\'s Kyverno reads PolicyExceptions only from the namespace that its Helm values name. It ignores an exception created anywhere else.',
      'policyRefs names a policy by its name and its kind. disallow-latest-tag is a ValidatingPolicy.',
      'An exception covers a resource only when every matchCondition is true for it. Make each condition as narrow as the need: here one namespace and one image.',
      'Only the load-test team can create pods in load-test. Anyone who can create pods in a namespace chooses the pods\' names.',
      'In CEL, list.all(c, test) is true when every item passes the test. list.exists(c, test) is true when at least one item does.',
      `probe runs loadgen next to a metrics sidecar from ${METRICS_IMAGE}. Only the vendor image has a reason to use latest, so probe must be refused.`,
      'The latest report shows no failing workload outside load-test, so Deny blocks nothing that runs today.',
      'A developer copied the loadgen pod into shop to test against the shop services. That copy must be refused.'],
    success: `pod/loadgen created in load-test, and its report entry reads skip: rule is skipped due to policy exception: policy-exceptions/load-test-latest. Kyverno refuses probe and the copy in shop: ${LATEST_DENIED}.`,
    learn: [{ label: 'Kyverno', href: '/docs/kyverno/' }],
    verb: 'Apply Pods',
    output: 'kubectl Output',
    zone: 'Cluster',
    parts: [
      { id: 'loadgen', kind: 'Pod', name: 'loadgen', lang: 'YAML', x: 1, y: 1, fixed: true,
        yaml: pod('loadgen', 'load-test', LOADGEN_IMAGE, '', 'The vendor tool. Must be admitted.'), options: {} },
      { id: 'probe', kind: 'Pod', name: 'probe', lang: 'YAML', x: 1, y: 2, fixed: true,
        yaml: `# Built by the load-test team. Must be refused.\napiVersion: v1\nkind: Pod\nmetadata:\n  name: probe\n  namespace: load-test\nspec:\n  containers:\n    - name: loadgen\n      image: ${LOADGEN_IMAGE}\n    - name: metrics\n      image: ${METRICS_IMAGE}`, options: {} },
      { id: 'copy', kind: 'Pod', name: 'loadgen (copy)', lang: 'YAML', x: 1, y: 3, fixed: true,
        yaml: pod('loadgen', 'shop', LOADGEN_IMAGE, '', 'The copy in shop. Must be refused.'), options: {} },
      { id: 'exc', kind: 'PolicyException', name: 'load-test-latest', icon: 'lock', lang: 'YAML', x: 2, y: 2, yaml: EXCEPTION,
        options: { ns: ['policy-exceptions', 'load-test'], pname: ['disallow-latest-tag', 'load-test-latest'],
          pkind: ['ValidatingPolicy', 'ClusterPolicy'], cond: [COND_OK, COND_ALL, COND_NAME], img: [IMG_ALL, IMG_ANY] } },
      { id: 'policy', kind: 'ValidatingPolicy', name: 'disallow-latest-tag', icon: 'shield', lang: 'YAML', x: 3, y: 2, fixed: true, yaml: LATEST_POLICY,
        given: { bg: 'true', list: LIST_OK, test: TEST_OK }, options: { action: ['Deny', 'Audit'] } },
      { id: 'cfg', kind: 'Helm Values', name: 'kyverno', icon: 'file', lang: 'values.yaml', x: 2, y: 1, fixed: true,
        yaml: '# Kyverno\'s Helm values in this cluster.\nfeatures:\n  policyExceptions:\n    enabled: true\n    namespace: policy-exceptions', options: {} },
    ],
    links: [
      { id: 'l_allowed', from: 'exc', to: 'cfg', label: 'read from', kind: 'ref',
        ok: 'The exception lives in policy-exceptions, the one namespace Kyverno reads exceptions from.',
        rules: [
          { uses: ['exc.ns'], test: is('exc.ns', 'policy-exceptions'),
            why: 'kubectl prints Warning: PolicyException resource namespace must match the defined namespace. The API server stores the exception, and Kyverno ignores it: it reads exceptions only from policy-exceptions.' },
        ] },
      { id: 'l_except', from: 'loadgen', to: 'exc', label: 'exception', needs: ['policy'],
        ok: 'The exception names disallow-latest-tag, and loadgen runs only the vendor image in load-test, so Kyverno admits loadgen and records skip in the report.',
        rules: [
          { uses: ['exc.ns'], test: is('exc.ns', 'policy-exceptions'),
            why: (get) => `The exception sits in load-test, and Kyverno reads exceptions only from policy-exceptions, so it never applies. ${loadgenOutcome(get)}` },
          { uses: ['exc.pname'], test: is('exc.pname', 'disallow-latest-tag'),
            why: (get) => `policyRefs names load-test-latest, the exception's own name. No policy has that name, so the exception covers nothing. ${loadgenOutcome(get)}` },
          { uses: ['exc.pkind'], test: is('exc.pkind', 'ValidatingPolicy'),
            why: (get) => `policyRefs must name the policy's kind too, and disallow-latest-tag is a ValidatingPolicy, not a ClusterPolicy. The API server stores the exception without a warning, and Kyverno never applies it. ${loadgenOutcome(get)}` },
        ] },
      { id: 'l_probe', from: 'probe', to: 'policy', label: 'must be refused', kind: 'deny',
        ok: `The metrics sidecar is not the vendor image, so the exception does not cover probe, and Kyverno refuses it: ${LATEST_DENIED}.`,
        rules: [
          { uses: ['policy.action'], test: is('policy.action', 'Deny'),
            why: 'With Audit, Kyverno admits probe and only records the result in a report.' },
          { uses: ['exc.img', 'exc.cond', 'exc.ns', 'exc.pname', 'exc.pkind'],
            test: (get) => !(exceptionWorks(get) && get('exc.cond') !== COND_NAME && get('exc.img') === IMG_ANY),
            why: 'exists is true when any one container runs the vendor image. probe runs loadgen, so the exception covers the whole pod, and its metrics sidecar runs latest with no check. all is true only when every container runs the vendor image.' },
        ] },
      { id: 'l_block', from: 'copy', to: 'policy', label: 'must be refused', kind: 'deny',
        ok: `Kyverno refuses the copy in shop: ${LATEST_DENIED}.`,
        rules: [
          { uses: ['policy.action'], test: is('policy.action', 'Deny'),
            why: 'With Audit, Kyverno admits the copy in shop and only records the result in a report. Every other team has fixed its tags, so Deny is safe to turn on now.' },
          { uses: ['exc.cond', 'exc.ns', 'exc.pname', 'exc.pkind'], test: (get) => get('exc.cond') === COND_OK || !exceptionWorks(get),
            why: (get) => (get('exc.cond') === COND_ALL
              ? 'With the condition true, the exception no longer checks the namespace, so it covers the vendor image in every namespace. The copy in shop is admitted.'
              : 'The condition matches any pod named loadgen, in any namespace. The copy in shop has that name and runs the vendor image, so the exception covers it and it is admitted. Pin the namespace: a pod\'s name is whatever its author chooses.') },
        ] },
    ],
    route: ['l_allowed', 'l_except'],
    solution: { 'policy.action': 'Deny', 'exc.ns': 'policy-exceptions', 'exc.pname': 'disallow-latest-tag', 'exc.pkind': 'ValidatingPolicy', 'exc.cond': COND_OK, 'exc.img': IMG_ALL },
  },
  {
    key: 'ci_conftest',
    title: 'Catch the Latest Tag in CI Before Merge',
    goal: 'The pull request check fails on worker.yaml, which uses latest, and passes web.yaml.',
    story: 'Kyverno catches a latest image when someone deploys it, after the change has merged. The team wants the pull request to fail first, where the fix is cheap. The CI runner has no cluster, so it runs conftest, a tool that checks files against Rego policies with the Open Policy Agent (OPA) engine.',
    facts: ['conftest test reads each manifest it is given and evaluates the Rego files in the policy directory, policy/ unless --policy names another.',
      'By default conftest reads rules only from the package main. It ignores rules in any other package unless you pass --namespace or --all-namespaces.',
      'A rule named deny or violation fails the check. A rule named warn prints WARN and the check still passes. conftest ignores rules with other names, such as fail.',
      'conftest 0.71 runs OPA 1.21 and reads Rego v1 syntax by default: a rule with a body needs if, and a rule that collects a set of messages needs contains.',
      'A Deployment keeps its containers under spec.template.spec.containers. A Pod keeps them under spec.containers.',
      'The CI job fails when the command exits with a code other than 0. conftest exits 1 when a deny rule fires; --no-fail makes it exit 0 anyway.'],
    success: `${CONFTEST_FAIL}. 2 tests, 1 passed, 0 warnings, 1 failure, 0 exceptions. conftest exits 1, the check fails, and the pull request shows the problem before merge. web.yaml passes.`,
    learn: [{ label: 'OPA', href: '/docs/opa/' }, { label: 'Pipelines', href: '/docs/pipelines/' }],
    verb: 'Run the CI Check',
    output: 'CI Log',
    zone: 'CI Runner',
    parts: [
      { id: 'pipe', kind: 'Pipeline', name: 'pull request check', lang: 'Shell', x: 1, y: 2, fixed: true,
        yaml: '# Runs on every pull request.\nconftest test manifests/ {{flag}}',
        options: { flag: ['--policy policy', '--policy policies', '--no-fail'] } },
      { id: 'rego', kind: 'Rego Policy', name: 'deployment.rego', icon: 'file', lang: 'Rego', x: 2, y: 2, yaml: REGO,
        options: { pkg: ['main', 'kubernetes'], rule: [RULE_OK, RULE_V0, RULE_WARN], path: [PATH_OK, PATH_POD] } },
      { id: 'web', kind: 'Deployment', name: 'web.yaml', lang: 'YAML', x: 3, y: 1, fixed: true,
        yaml: deployment('web', WEB_IMAGE, 'manifests/web.yaml'), options: {} },
      { id: 'worker', kind: 'Deployment', name: 'worker.yaml', lang: 'YAML', x: 3, y: 3, fixed: true,
        yaml: deployment('worker', WORKER_IMAGE, 'manifests/worker.yaml'), options: {} },
    ],
    links: [
      { id: 'l_load', from: 'pipe', to: 'rego', label: 'loads policy', kind: 'ref',
        ok: 'conftest loads policy/deployment.rego and finds the deny rule in package main.',
        rules: [
          { uses: ['pipe.flag'], test: (get) => get('pipe.flag') !== '--policy policies',
            why: `${LOAD_DIR}. The job fails on every pull request, good ones too, so the check tells nobody anything.` },
          { uses: ['rego.rule'], test: (get) => get('rego.rule') !== RULE_V0,
            why: `${LOAD_V0}. The job fails on every pull request, good ones too.` },
          { uses: ['rego.pkg'], test: is('rego.pkg', 'main'),
            why: 'conftest reads rules only from package main by default, so it finds none: 0 tests, 0 passed, 0 warnings, 0 failures, 0 exceptions. The job passes, and worker.yaml merges with latest.' },
        ] },
      { id: 'l_pass', from: 'rego', to: 'web', label: 'passes',
        ok: 'web.yaml names 1.5, so the deny rule does not fire for it.',
        rules: [
          { uses: ['pipe.flag', 'rego.rule'], test: (get) => get('pipe.flag') !== '--policy policies' && get('rego.rule') !== RULE_V0,
            why: 'conftest fails before it reads web.yaml, so the check fails on a good manifest too.' },
        ] },
      { id: 'l_fail', from: 'rego', to: 'worker', label: 'must fail', kind: 'deny',
        ok: `conftest prints ${CONFTEST_FAIL} and exits 1, so the job fails.`,
        rules: [
          { uses: ['pipe.flag', 'rego.rule'], test: (get) => get('pipe.flag') !== '--policy policies' && get('rego.rule') !== RULE_V0,
            why: 'conftest fails before it reads worker.yaml. The job fails, but for the wrong reason: it fails on every pull request, so nobody learns what is wrong with this one.' },
          { uses: ['rego.pkg'], test: is('rego.pkg', 'main'),
            why: 'conftest finds no rules in package main, so it tests nothing: 0 tests, 0 passed, 0 warnings, 0 failures, 0 exceptions. The job passes, and worker.yaml merges with latest.' },
          { uses: ['rego.path'], test: is('rego.path', PATH_OK),
            why: 'A Deployment has nothing at input.spec.containers, so the rule never fires: 2 tests, 2 passed, 0 warnings, 0 failures, 0 exceptions. The job passes, and worker.yaml merges with latest.' },
          { uses: ['rego.rule'], test: (get) => get('rego.rule') !== RULE_WARN,
            why: 'conftest prints WARN - manifests/worker.yaml - main - container worker uses the latest tag and exits 0: 2 tests, 1 passed, 1 warning, 0 failures, 0 exceptions. A warning never fails the job, so worker.yaml merges.' },
          { uses: ['pipe.flag'], test: (get) => get('pipe.flag') !== '--no-fail',
            why: `conftest prints ${CONFTEST_FAIL}, and --no-fail makes it exit 0 anyway. The job passes, and worker.yaml merges.` },
        ] },
    ],
    route: ['l_load', 'l_pass'],
    solution: { 'pipe.flag': '--policy policy', 'rego.pkg': 'main', 'rego.rule': RULE_OK, 'rego.path': PATH_OK },
  },
];

// The pack the Builder pages read. Every file in this folder exports one.
export const PACK = {
  key: 'policy',
  order: 25,
  title: 'Policy Builder',
  blurb: 'Write admission policy: bind a CEL rule, audit, mutate, exempt one image and test it in CI.',
  topics: ['kyverno', 'opa'],
  scenarios: SCENARIOS,
};
