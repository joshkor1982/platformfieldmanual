// Build-time catalog: reads the field-manual pages once and lists the PDFs
// published beside them. Nothing here runs in the browser.
import { getCollection } from 'astro:content';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

export type Module = {
  kind: 'manual';
  url: string;
  title: string;
  description: string;
};

export async function loadCatalog(): Promise<{ modules: Module[]; pdfs: string[]; epubs: string[] }> {
  const docs = await getCollection('docs');
  const modules: Module[] = docs
    .filter((e) => {
      const id = e.id.replace(/\.mdx?$/, '');
      return id.startsWith('docs/') && id !== 'docs/index';
    })
    .map((e) => {
      const id = e.id.replace(/\.mdx?$/, '');
      return {
        kind: 'manual' as const,
        url: `/${id}/`,
        title: (e.data as { title: string }).title,
        description: (e.data as { description?: string }).description ?? '',
      };
    })
    .sort((a, b) => a.title.toLowerCase().localeCompare(b.title.toLowerCase()));
  // The books are built for a release and attached to it; the site links there
  // (src/lib/downloads.mjs). Every manual has a PDF and an EPUB in a release.
  const pdfs = modules.map((m) => m.url.replace(/^\/docs\//, '').replace(/\/$/, '') + '.pdf');
  const epubs = pdfs.map((f) => f.replace(/\.pdf$/, '.epub'));
  return { modules, pdfs, epubs };
}
