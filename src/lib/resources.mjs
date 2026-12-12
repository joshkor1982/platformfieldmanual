// Cool Resources: the areas, their order and descriptions, and stable slugs for
// every area and pick. The picks themselves live in src/data/resources.json.
import data from '../data/resources.json';

export const AREAS = [
  { key: 'kubernetes-command-line', title: 'Kubernetes Command Line', icon: 'res-cli',
    blurb: 'Faster kubectl, safer context switching, and tools that read the cluster for you.' },
  { key: 'terminal-and-workstation', title: 'Terminal and Workstation', icon: 'res-terminal',
    blurb: 'A sharper shell: search, history, prompts, YAML and JSON helpers, and dotfiles.' },
  { key: 'observability-and-sre', title: 'Observability and SRE', icon: 'res-sre',
    blurb: 'Ready-made dashboards, alert rules, SLOs, load and chaos testing, and incident practice.' },
  { key: 'platform-building', title: 'Platform Building', icon: 'res-platform',
    blurb: 'Local clusters, inner-loop tools, image inspection, secrets, IaC helpers and catalogs.' },
  { key: 'training-and-learning', title: 'Training and Learning', icon: 'res-training',
    blurb: 'Hands-on labs, CKA and CKAD prep, free books, roadmaps and communities.' },
  { key: 'ai-helpers-and-mcp-servers', title: 'AI Helpers and MCP Servers', icon: 'res-ai',
    blurb: 'Local MCP servers that give an assistant scoped access to your tools, run read-only.' },
  { key: 'engineer-life', title: 'Engineer Life', icon: 'res-life',
    blurb: 'Habits and references for career, on-call health, decisions, notes and writing.' },
];

export const slugify = (s) =>
  s.toLowerCase().replace(/\+/g, ' plus ').replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

// Every pick with its area key and a slug that is unique within its area.
export const PICKS = (() => {
  const used = new Map();
  return data.map((r) => {
    const area = AREAS.find((a) => a.title === r.area);
    let slug = slugify(r.name);
    const k = `${area.key}/${slug}`;
    const n = (used.get(k) || 0) + 1;
    used.set(k, n);
    if (n > 1) slug = `${slug}-${n}`;
    return { ...r, areaKey: area.key, slug };
  });
})();

export const picksIn = (areaKey) => PICKS.filter((p) => p.areaKey === areaKey);

export const groupsIn = (areaKey) => {
  const groups = [];
  for (const p of picksIn(areaKey)) {
    let g = groups.find((x) => x.name === p.group);
    if (!g) groups.push((g = { name: p.group, picks: [] }));
    g.picks.push(p);
  }
  return groups;
};

export const costLabel = (c) =>
  ({ 'open source': 'Open Source', free: 'Free', freemium: 'Freemium', paid: 'Paid' }[c] || c);

// Each pick's icon, chosen from its group name; falls back to its area's icon.
const ICON_RULES = [
  [/context|namespace|switch/i, 'p-switch'], [/terminal ui|desktop ui|emulator|multiplexer/i, 'p-window'],
  [/\blogs?\b|log tools/i, 'p-logs'], [/krew|plugin manager/i, 'p-plug'], [/alias|color|prompt|history|defaults|fzf|fuzzy/i, 'p-terminal'],
  [/kubectl/i, 'p-terminal'], [/linter|checker|validation|policy/i, 'p-check'], [/kustomize|helm/i, 'p-layers'],
  [/dashboard/i, 'p-chart'], [/as code|grafonnet/i, 'p-code'], [/alert/i, 'p-bell'], [/slo/i, 'p-target'],
  [/promql|logql/i, 'p-search'], [/load testing/i, 'p-gauge'], [/chaos/i, 'p-flame'], [/incident|on-call|postmortem|runbook/i, 'p-siren'],
  [/status|uptime/i, 'p-pulse'], [/profiling/i, 'p-flamegraph'], [/ebpf/i, 'p-bee'], [/secret/i, 'p-key'],
  [/local kubernetes|cluster/i, 'p-server'], [/inner-loop|development/i, 'p-bolt'], [/catalog/i, 'p-search'], [/iac|infrastructure as code/i, 'p-code'],
  [/dependency|update bot/i, 'p-trend'], [/inspection|image helper/i, 'p-scan'], [/image|container/i, 'p-box'], [/gitops|git\b|github/i, 'p-git'],
  [/portal/i, 'p-window'], [/diagram/i, 'p-diagram'], [/time saver|other/i, 'p-bolt'], [/lab/i, 'p-flask'], [/certification|cka|ckad/i, 'p-cap'],
  [/roadmap/i, 'p-map'], [/book|learning path|learning\b/i, 'p-book'], [/awesome|curated|list/i, 'p-tag'], [/communit|reference/i, 'p-people'],
  [/newsletter|podcast/i, 'p-mic'], [/mcp|model|server|infrastructure|access/i, 'p-bot'], [/safety|security/i, 'p-shield'],
  [/observability/i, 'p-chart'], [/cloud/i, 'p-cloud'], [/browser/i, 'p-globe'], [/database/i, 'p-db'], [/self-advocacy|career/i, 'p-trend'],
  [/decision/i, 'p-note'], [/knowledge|notes/i, 'p-note'], [/focus|calendar/i, 'p-clock'], [/burnout|wellbeing|health/i, 'p-heart'],
  [/writing|docs/i, 'p-pen'], [/research/i, 'p-chart'], [/search/i, 'p-search'], [/environment|version|task runner/i, 'p-terminal'],
  [/json|yaml/i, 'p-code'], [/http/i, 'p-globe'], [/dotfile/i, 'p-note'], [/cheat sheet/i, 'p-note'], [/ssh/i, 'p-key'],
];
export const iconFor = (pick) => {
  for (const [re, icon] of ICON_RULES) if (re.test(pick.group)) return icon;
  return AREAS.find((a) => a.key === pick.areaKey)?.icon || 'res-cli';
};
