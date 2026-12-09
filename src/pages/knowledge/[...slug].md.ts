import { getCollection } from 'astro:content';
import type { APIRoute } from 'astro';
export async function getStaticPaths() {
  const entries=await getCollection('docs');
  return entries.filter(e=>!e.data.draft && e.id && e.id!=='index' && e.body && !/^import .+\.astro['"];?/m.test(e.body)).map(e=>({
    params:{slug:e.id.replace(/\/index$/,'')},props:{entry:e},
  }));
}
export const GET: APIRoute=({props})=>{
  const {entry}=props;
  const path='/'+entry.id.replace(/\/index$/,'')+'/';
  const meta=[`# ${entry.data.title}`,entry.data.description,`Web page: ${path}`];
  if(entry.data.date)meta.push(`Publication date: ${entry.data.date.toISOString().slice(0,10)}`);
  if(entry.data.maturity)meta.push(`Content maturity: ${entry.data.maturity}`);
  meta.push('Evidence note: this is the source text, not a claim that every procedure has been independently tested. Preserve its citations, prerequisites, and limitations.');
  return new Response(meta.join('\n\n')+'\n\n---\n\n'+entry.body,{headers:{'Content-Type':'text/plain; charset=utf-8'}});
};
