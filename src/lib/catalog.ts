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
      return id.startsWith('docs/') && id !== 'docs/index' && id !== 'docs/complete';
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
  const pdfs = readdirSync(join(process.cwd(), 'public', 'field-manuals'))
    .filter((f) => f.endsWith('.pdf'));
  const epubs = readdirSync(join(process.cwd(), 'public', 'field-manuals', 'epub'))
    .filter((f) => f.endsWith('.epub'));
  return { modules, pdfs, epubs };
}
