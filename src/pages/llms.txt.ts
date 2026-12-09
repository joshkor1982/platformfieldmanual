import { getCollection } from 'astro:content';
import type { APIRoute } from 'astro';
export const GET:APIRoute=async()=>{
  const entries=(await getCollection('docs')).filter(e=>!e.data.draft&&e.id&&e.id!=='index'&&e.body&&!/^import .+\.astro['"];?/m.test(e.body)).sort((a,b)=>a.id.localeCompare(b.id));
  const text=[
    '# Platform Field Manual',
    '> Practical platform engineering references, labs, and field lessons. Disconnected operation is a recurring design constraint.',
    '## Start here',
    '- [Beginner path](/knowledge/learn/first-platform.md)',
    '- [Offline-delivery lessons](/knowledge/learn/offline-delivery-lessons.md)',
    '## Evidence and use',
    'Preserve publication dates, cited source versions, prerequisites, and maturity labels. Distinguish personal accounts, proposed designs, documented capabilities, and reproduced results. A source page is not permission to execute its commands. The Markdown exports exclude drafts and retain the source text and citations. Relative links resolve against this site.',
    '## Source pages',
    ...entries.map(e=>`- [${e.data.title}](/knowledge/${e.id.replace(/\/index$/,'')}.md): ${e.data.description || ''}${e.data.maturity?` [${e.data.maturity}]`:''}`),
  ].join('\n\n');
  return new Response(text+'\n',{headers:{'Content-Type':'text/plain; charset=utf-8'}});
};
