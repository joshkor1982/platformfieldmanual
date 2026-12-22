import { localizedPath, switchTarget } from './language-links.mjs';

// For shared articles, translate the navigation only. Leave commands, examples,
// manual content, download links and links to other domains untouched.
export function localizeNavigation(root, current, code, messages, core = true) {
  const page = new URL(current);
  for (const nav of root.querySelectorAll('.topnav nav, .docs-nav')) {
    nav.lang = code;
    for (const link of nav.querySelectorAll('a')) {
      const label = link.textContent.trim();
      if (Object.hasOwn(messages, label)) link.textContent = messages[label];
    }
  }
  for (const link of root.querySelectorAll('a[href^="/"]')) {
    const url = new URL(link.getAttribute('href'), page);
    if (url.origin !== page.origin || !/^\/(?:$|(?:docs|resources|cli|category|about|changelog|library|manuals|games|flashcards|onepagers)(?:\/|$))/.test(url.pathname)) continue;
    const path = url.pathname.endsWith('/') ? url.pathname : url.pathname + '/';
    link.href = switchTarget(url, localizedPath(path, code, core)).href;
  }
  const main = root.querySelector('main');
  if (main) {
    const notice = root.createElement('p');
    notice.lang = code;
    notice.className = 'translation-note';
    notice.textContent = messages['This content is in English.'];
    main.prepend(notice);
  }
}
