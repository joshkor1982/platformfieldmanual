// Line icons for the parts of a Builder board. Each one is the inside of a
// 24 by 24 SVG drawn with a round 1.7 stroke and no fill, the same hand as the
// site's game icons. A part names its icon with `icon`, or its kind in lower
// case is the name. The page and the hub both draw from this one map.

export const ICON = {
  pod: '<path d="M12 3 20 7.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5 12 12l8-4.5M12 12v9"/>',
  deployment: '<rect x="3" y="8" width="11" height="11" rx="2"/><path d="M7 8V6a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-5"/>',
  service: '<circle cx="5" cy="12" r="2.5"/><circle cx="19" cy="5" r="2"/><circle cx="19" cy="12" r="2"/><circle cx="19" cy="19" r="2"/><path d="M7.5 12H17M7.2 10.8 17 5.8M7.2 13.2 17 18.2"/>',
  ingress: '<path d="M13 4h5a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-5"/><path d="M3 12h11M10 8l4 4-4 4"/>',
  'load balancer': '<circle cx="12" cy="4.5" r="2"/><path d="M12 6.5V11M5 18v-4h14v4M12 11v7"/><circle cx="5" cy="19.5" r="1.5"/><circle cx="12" cy="19.5" r="1.5"/><circle cx="19" cy="19.5" r="1.5"/>',
  secret: '<circle cx="8" cy="12" r="4"/><path d="M12 12h9M18 12v3M21 12v2.5"/>',
  configmap: '<path d="M6 3h9l4 4v14H6z"/><path d="M14.5 3v4.5H19M9 12h7M9 16h7"/>',
  networkpolicy: '<path d="M12 3 4.5 6v6c0 4.4 3.2 7.8 7.5 9 4.3-1.2 7.5-4.6 7.5-9V6z"/><path d="m9 12 2 2 4-4"/>',
  job: '<rect x="4" y="3.5" width="16" height="17" rx="2"/><path d="m7.5 9 1.5 1.5 3-3M7.5 15l1.5 1.5 3-3M14 9h2.5M14 15h2.5"/>',
  browser: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18"/><path d="M6.5 6.5h.01M9.5 6.5h.01" stroke-width="2.4"/>',
  'identity provider': '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10.8" r="2.2"/><path d="M5.8 16c.6-1.5 1.8-2.3 3.2-2.3s2.6.8 3.2 2.3M14.5 10h4M14.5 13.5h3"/>',
  user: '<circle cx="12" cy="8" r="3.8"/><path d="M4.5 20.5c1-4 3.9-6.2 7.5-6.2s6.5 2.2 7.5 6.2"/>',
  laptop: '<rect x="4.5" y="5" width="15" height="10" rx="1.5"/><path d="M2.5 18.5 4.5 15h15l2 3.5z"/>',
  terminal: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m7 9.5 3 2.5-3 2.5M12.5 15h4.5"/>',
  server: '<rect x="4" y="3.5" width="16" height="7" rx="1.5"/><rect x="4" y="13.5" width="16" height="7" rx="1.5"/><path d="M7.5 7h.01M7.5 17h.01" stroke-width="2.4"/><path d="M11 7h5.5M11 17h5.5"/>',
  cloud: '<path d="M7.5 18.5a4.5 4.5 0 0 1-.6-8.96 5.5 5.5 0 0 1 10.6 1.46h.2a3.75 3.75 0 0 1 0 7.5z"/>',
  globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.4 2.4 3.6 5.2 3.6 8.5s-1.2 6.1-3.6 8.5c-2.4-2.4-3.6-5.2-3.6-8.5s1.2-6.1 3.6-8.5z"/>',
  dns: '<path d="M12 3v18M9 21h6M12 5.5h6.5l2 2-2 2H12M12 12.5H5.5l-2 2 2 2H12"/>',
  record: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M9 6v12M5.5 10h1.5M11.5 10h6M11.5 14h4"/>',
  router: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v3.5M12 13.5V17M7 12h3.5M13.5 12H17M10.5 8.5 12 7l1.5 1.5M10.5 15.5 12 17l1.5-1.5M8.5 10.5 7 12l1.5 1.5M15.5 10.5 17 12l-1.5 1.5"/>',
  firewall: '<rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="M3 9.7h18M3 14.3h18M9 5v4.7M15 5v4.7M6 9.7v4.6M12 9.7v4.6M18 9.7v4.6M9 14.3V19M15 14.3V19"/>',
  subnet: '<rect x="3" y="3" width="18" height="18" rx="2.5" stroke-dasharray="2.5 2.5"/><rect x="7" y="7" width="4" height="4" rx=".8"/><rect x="13" y="7" width="4" height="4" rx=".8"/><rect x="7" y="13" width="4" height="4" rx=".8"/><rect x="13" y="13" width="4" height="4" rx=".8"/>',
  gateway: '<path d="M4 20V9.5a8 5.5 0 0 1 16 0V20M2.5 20h19"/><path d="M8.5 14h7M13 11.5l2.5 2.5-2.5 2.5"/>',
  certificate: '<path d="M4 4h16v11h-2M12.8 15H4z"/><path d="M7.5 8h9M7.5 11h5"/><circle cx="15.5" cy="15.5" r="2.5"/><path d="m14.2 17.6-.7 3.4 2-1 2 1-.7-3.4"/>',
  key: '<circle cx="7.5" cy="16.5" r="4"/><path d="m10.4 13.6 9.1-9.1M16 8l2.5 2.5M18.5 5.5 21 8"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3M12 14.5v2.5"/>',
  shield: '<path d="M12 3 4.5 6v6c0 4.4 3.2 7.8 7.5 9 4.3-1.2 7.5-4.6 7.5-9V6z"/><path d="M12 3v18"/>',
  file: '<path d="M6 3h8l4 4v14H6z"/><path d="M13.5 3v4.5H18"/>',
  package: '<path d="M4 8h16v12H4z"/><path d="M3 4h18v4H3zM10 12h4"/>',
  registry: '<rect x="3" y="3.5" width="18" height="17" rx="2"/><path d="M3 9.2h18M3 14.8h18M6.5 6.4h3M6.5 12h3M6.5 17.6h3"/>',
  repo: '<circle cx="6.5" cy="5.5" r="2"/><circle cx="6.5" cy="18.5" r="2"/><circle cx="17.5" cy="8.5" r="2"/><path d="M6.5 7.5v9M17.5 10.5c0 4-5 3.5-9.6 6.6"/>',
  pipeline: '<rect x="2.5" y="9" width="5" height="6" rx="1.2"/><rect x="9.5" y="9" width="5" height="6" rx="1.2"/><rect x="16.5" y="9" width="5" height="6" rx="1.2"/><path d="M7.5 12h2M14.5 12h2"/>',
  runner: '<circle cx="12" cy="12" r="8.5"/><path d="M10 8.5v7l5.5-3.5z"/>',
  disk: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M3 13h18"/><path d="M16.5 15.5h.01M13.5 15.5h.01" stroke-width="2.4"/>',
  database: '<ellipse cx="12" cy="5.5" rx="7.5" ry="2.8"/><path d="M4.5 5.5v13c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8v-13M4.5 12c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8"/>',
  role: '<circle cx="9" cy="8" r="3.5"/><path d="M3 20c.7-3.4 3-5.3 6-5.3 1.4 0 2.6.4 3.6 1.1"/><circle cx="17" cy="14.5" r="2.3"/><path d="M17 16.8V21M17 19h1.8"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.2 2"/>',
  chart: '<path d="M4 4v16h16"/><path d="m7.5 15 3.5-4 3 2.5 5-6.5"/>',
  bell: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  queue: '<rect x="3" y="7" width="13" height="10" rx="1.5"/><path d="M7.3 7v10M11.7 7v10M16 12h5.5M19 9.5l2.5 2.5-2.5 2.5"/>',
  container: '<rect x="3" y="6" width="18" height="12" rx="1.5"/><path d="M7 9v6M10.3 9v6M13.7 9v6M17 9v6"/>',
  image: '<path d="M12 3.5 21 8l-9 4.5L3 8z"/><path d="m3 12 9 4.5 9-4.5M3 16l9 4.5 9-4.5"/>',
  node: '<rect x="5" y="5" width="14" height="14" rx="2"/><rect x="9" y="9" width="6" height="6" rx="1"/><path d="M9 2.5V5M15 2.5V5M9 19v2.5M15 19v2.5M2.5 9H5M2.5 15H5M19 9h2.5M19 15h2.5"/>',
  namespace: '<path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h4.2l2 2.2h8.8A1.5 1.5 0 0 1 21 8.7v9.8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z"/>',
};

// The plain box, for a name the map does not know.
export const FALLBACK = '<rect x="4" y="4" width="16" height="16" rx="3"/>';

// The icon name of a part: its own `icon`, or its kind in lower case.
export const iconName = (part) => part.icon ?? String(part.kind).toLowerCase();

// The drawing for a part.
export const iconFor = (part) => ICON[iconName(part)] ?? FALLBACK;

// The mark of a whole pack: the icon its parts use most, ties going to the
// one that appears first. A pack about DNS shows a DNS part, a pack about
// pipelines a pipeline.
export function packIcon(pack) {
  const count = new Map();
  for (const s of pack.scenarios ?? []) for (const p of s.parts ?? []) {
    const name = iconName(p);
    if (ICON[name]) count.set(name, (count.get(name) ?? 0) + 1);
  }
  let best = '';
  for (const [name, n] of count) if (!best || n > count.get(best)) best = name;
  return best ? ICON[best] : FALLBACK;
}
