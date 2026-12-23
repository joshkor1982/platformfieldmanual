// The smaller catalogs share English articles. Only their navigation and
// landing pages need separate HTML. Keep article links shareable and stable.
export const hubs = ['/', '/library/', '/cli/', '/manuals/', '/resources/', '/docs/complete/'];

// The games, the builders, the flash cards and the one-pagers exist in English
// only. Every language shares the English page and passes its code, as the
// smaller catalogs do for manuals.
export const shared = page => /^\/(?:games|builders|flashcards|onepagers)(?:\/|$)/.test(page);

export function localizedPath(path, code, core) {
  if (code === 'en') return path;
  const [page, hash] = path.split('#');
  if (shared(page) || (core && !hubs.includes(page))) {
    return page + '?lang=' + code + (hash ? '#' + hash : '');
  }
  return '/' + code + path;
}

// Change only the path and the optional interface language. A search or a
// section fragment belongs to the reader and survives a language change.
export function switchTarget(current, destination) {
  const target = new URL(current);
  const next = new URL(destination, target);
  target.pathname = next.pathname;
  if (next.searchParams.has('lang')) target.searchParams.set('lang', next.searchParams.get('lang'));
  else target.searchParams.delete('lang');
  return target;
}
