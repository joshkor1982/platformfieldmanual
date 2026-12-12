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
