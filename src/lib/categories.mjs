// The library's categories, modeled on the CNCF landscape's top-level groups,
// plus shelves for languages, Linux and the shell, engineering practice, and AI.
// Every manual belongs to exactly one category. CategoryIcon.astro draws each
// category's icon from its key.
export const CATEGORIES = [
  {
    key: 'start',
    title: 'Start Here',
    blurb: 'What a platform is and how to run it as a product, whether you need Kubernetes at all, the patterns that work, how to record decisions, the systems engineering underneath, and the library as a terminal program. Read these first.',
    slugs: ['platform_engineering', 'software_factory', 'platform_build_checklist', 'need_kubernetes', 'platform_patterns', 'adrs_design_docs', 'systems_engineering', 'pfm_cli'],
    featured: true,
  },
  {
    key: 'commands',
    title: 'Command Bible',
    blurb: 'The everyday commands from every manual, one line each under a label that says what it does, in five volumes.',
    slugs: ['command_bible', 'command_bible_volume_1', 'command_bible_volume_2', 'command_bible_volume_3', 'command_bible_volume_4', 'command_bible_volume_5'],
  },
  {
    key: 'orchestration',
    title: 'Orchestration and Management',
    blurb: 'Kubernetes and everything that schedules, routes and connects workloads.',
    slugs: ['kubernetes', 'kubernetes_resources', 'kubernetes_security', 'multi_tenancy', 'helm', 'istio', 'etcd', 'linkerd', 'keda', 'cluster_autoscaling', 'kubevirt'],
  },
  {
    key: 'runtime',
    title: 'Runtime',
    blurb: 'Containers, container networking, and the storage under them.',
    slugs: ['docker', 'podman', 'longhorn', 'velero', 'containerd', 'cri_o', 'rook'],
  },
  {
    key: 'networking',
    title: 'Networking',
    blurb: 'The wire up: addressing, DNS, proxies, meshes and secure access, cloud and on premises.',
    slugs: ['networking', 'how_dns_works', 'unreliable_networks', 'ssh', 'wireguard', 'netbird', 'coredns', 'nginx', 'haproxy', 'traefik', 'caddy', 'cilium', 'multus_sriov', 'envoy', 'grpc'],
  },
  {
    key: 'hardware',
    title: 'Hardware',
    blurb: 'The metal under the platform: edge devices, rack servers, switches, the power that keeps them running, and the math to size them.',
    slugs: ['edge_hardware', 'servers_oob', 'network_switches', 'power', 'capacity_math'],
  },
  {
    key: 'provisioning',
    title: 'Provisioning',
    blurb: 'Turning bare machines and accounts into platforms, repeatably.',
    slugs: ['automation_layer', 'bare_metal_hypervisors', 'terraform', 'ansible', 'harbor', 'zarf', 'pulumi', 'crossplane', 'cluster_api', 'uds'],
  },
  {
    key: 'identity',
    title: 'Identity and Access',
    blurb: 'Who and what is allowed in: identity providers, workload identity, certificates, secrets and the cryptography under them.',
    slugs: ['keycloak', 'ory', 'oauth2_proxy', 'spire', 'cert_manager', 'tls_certificates', 'mtls_x509', 'secrets', 'cryptography'],
  },
  {
    key: 'policy',
    title: 'Policy and Scanning',
    blurb: 'Enforcing the rules and proving you meet them: admission policy, runtime detection, scanning, signing, hardening and compliance.',
    slugs: ['kyverno', 'falco', 'trivy', 'cosign', 'linux_hardening', 'opa', 'kubescape', 'pepr', 'compliance', 'stigs', 'lula', 'container_security', 'node_hardening'],
  },
  {
    key: 'delivery',
    title: 'App Definition and Delivery',
    blurb: 'Git to running software: pipelines, GitOps and releases.',
    slugs: ['git', 'gitlab', 'pipelines', 'delivery_discipline', 'golden_path', 'argocd', 'flux', 'backstage', 'knative', 'dapr', 'carvel'],
  },
  {
    key: 'cloud',
    title: 'Cloud Providers',
    blurb: 'Each cloud in a nutshell, with a manual for its command line: the services, the names, how they map across providers, and how to work from a terminal.',
    slugs: ['aws', 'aws_cli', 'gcp', 'gcloud_cli', 'azure', 'azure_cli'],
  },
  {
    key: 'data',
    title: 'Data and Storage',
    blurb: 'Where state lives and how it moves: databases, object stores, backup and transfer.',
    slugs: ['databases', 'object_storage', 'backup_recovery', 'moving_data', 'vitess'],
  },
  {
    key: 'messaging',
    title: 'Streaming and Messaging',
    blurb: 'Moving events between systems: brokers, protocols and the patterns above them.',
    slugs: ['kafka', 'nats', 'mqtt', 'zenoh', 'event_driven', 'cloudevents', 'aster'],
  },
  {
    key: 'observability',
    title: 'Observability and Analysis',
    blurb: 'Seeing what the platform is doing, and triaging it when it breaks.',
    slugs: ['observability', 'opentelemetry', 'prometheus', 'grafana', 'platform_triage', 'incidents_postmortems', 'sre', 'jaeger', 'tracing_edge', 'fluent_bit'],
  },
  {
    key: 'languages',
    title: 'Languages and Scripting',
    blurb: 'The languages platform work is written in, and the text tools that glue it together.',
    slugs: ['bash', 'python', 'go', 'rust', 'perl', 'yaml', 'regex', 'jq_yq'],
  },
  {
    key: 'linux',
    title: 'Linux and the Shell',
    blurb: 'The ground floor: services, the core commands, and a terminal that survives a dropped connection.',
    slugs: ['linux_systemd', 'shell_coreutils', 'tmux'],
  },
  {
    key: 'practice',
    title: 'Engineering Practice',
    blurb: 'How platform teams work: reviewing, testing, running a platform as a product, and working in the open.',
    slugs: ['pr_review', 'executable_standards', 'testing', 'software_teams', 'open_source_repos', 'cncf_landscape'],
  },
  {
    key: 'ai',
    title: 'AI and Agents',
    blurb: 'Large language models and coding agents: what they are good for, and how to run them safely.',
    slugs: ['llms_agents', 'genai_kubernetes', 'mcp_agents', 'agent_harnesses', 'coding_agent_teams'],
  },
];
