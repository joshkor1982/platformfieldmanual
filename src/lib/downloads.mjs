// Where the books live. The PDFs and EPUBs are not part of the site: each
// edition's files are attached to its GitHub release, signed, and the site
// links to them there. Pages and manuals keep writing the short site-style
// path (/field-manuals/helm.pdf); book() turns it into the release address.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const { version } = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8'));
export const REPO = 'https://github.com/joshkor1982/platformfieldmanual';
export const RELEASE = `${REPO}/releases/download/v${version}/`;

// The name a book has in a release. Every name is flat and stable, except the
// complete edition, which carries the edition number as it always has.
export function assetName(path) {
  const m = path.match(/^\/field-manuals\/(epub\/|onepagers\/)?([a-z0-9_-]+)\.(pdf|epub)$/);
  if (!m) return null;
  const [, folder, slug, ext] = m;
  if (folder === 'onepagers/') return `${slug}-one-pager.pdf`;
  if (slug === 'complete-field-manual' || slug === 'complete') return `platform-field-manual-complete-${version}.${ext}`;
  return `${slug}.${ext}`;
}

export function book(path) {
  const name = assetName(path);
  return name ? RELEASE + name : path;
}

// Rewrite the book links in a rendered manual.
export const bookLinks = (html) => html.replace(/href="(\/field-manuals\/[^"#?]+\.(?:pdf|epub))"/g, (_, path) => `href="${book(path)}"`);
