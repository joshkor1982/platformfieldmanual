// The library's categories, modeled on the CNCF landscape's top-level groups,
// plus one general shelf. Every manual belongs to exactly one category.
export const CATEGORIES = [
  {
    key: 'orchestration',
    title: 'Orchestration and Management',
    blurb: 'Kubernetes and everything that schedules, routes and connects workloads.',
    slugs: ['kubernetes', 'kubernetes_security', 'helm', 'istio', 'etcd'],
  },
  {
    key: 'runtime',
    title: 'Runtime',
    blurb: 'Containers, container networking, and the storage under them.',
    slugs: ['docker', 'podman', 'longhorn', 'velero', 'containerd'],
  },
  {
    key: 'networking',
    title: 'Networking',
    blurb: 'The wire up: addressing, DNS, proxies, meshes and secure access, cloud and on premises.',
    slugs: ['networking', 'ssh', 'wireguard', 'netbird', 'coredns', 'nginx', 'haproxy', 'traefik', 'cilium'],
  },
  {
    key: 'provisioning',
    title: 'Provisioning',
    blurb: 'Turning bare machines and accounts into platforms, repeatably.',
    slugs: ['terraform', 'ansible', 'harbor', 'zarf'],
  },
  {
    key: 'security',
    title: 'Security and Compliance',
    blurb: 'Identity, certificates, secrets, policy and scanning.',
    slugs: ['falco', 'kyverno', 'trivy', 'cosign', 'cert_manager', 'spire', 'secrets', 'tls_certificates', 'mtls_x509', 'keycloak', 'ory', 'oauth2_proxy', 'linux_hardening', 'cryptography'],
  },
  {
    key: 'delivery',
    title: 'App Definition and Delivery',
    blurb: 'Git to running software: pipelines, GitOps and releases.',
    slugs: ['git', 'gitlab', 'pipelines', 'argocd', 'flux'],
  },
  {
    key: 'cloud',
    title: 'Cloud Providers',
    blurb: 'Each cloud in a nutshell: the services, the names, and how they map across providers.',
    slugs: ['aws', 'gcp', 'azure'],
  },
  {
    key: 'data',
    title: 'Data and Storage',
    blurb: 'Where state lives and how it moves: databases, object stores, backup and transfer.',
    slugs: ['databases', 'object_storage', 'backup_recovery', 'moving_data'],
  },
  {
    key: 'messaging',
    title: 'Streaming and Messaging',
    blurb: 'Moving events between systems: brokers, protocols and the patterns above them.',
    slugs: ['kafka', 'nats', 'mqtt', 'zenoh', 'event_driven'],
  },
  {
    key: 'observability',
    title: 'Observability and Analysis',
    blurb: 'Seeing what the platform is doing, and triaging it when it breaks.',
    slugs: ['observability', 'opentelemetry', 'prometheus', 'grafana', 'platform_triage'],
  },
  {
    key: 'general',
    title: 'General Platform Engineering',
    blurb: 'The ground floor: Linux, networking and the connective tissue. Pocket guides land here.',
    slugs: ['linux_systemd', 'shell_coreutils', 'tmux', 'jq_yq', 'regex', 'platform_engineering', 'open_source_repos', 'pr_review', 'testing', 'software_teams', 'llms_agents', 'cncf_landscape'],
  },
];
