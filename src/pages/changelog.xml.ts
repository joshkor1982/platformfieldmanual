// An RSS feed of the library's editions, built from CHANGELOG.md.
import type { APIRoute } from 'astro';
import { editions } from '../lib/changelog.mjs';

const SITE = 'https://platformfieldmanual.com';
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export const GET: APIRoute = () => {
  const items = editions().map((e) => [
    '    <item>',
    `      <title>Edition ${e.version}</title>`,
    `      <link>${SITE}/changelog/</link>`,
    `      <guid isPermaLink="false">pfm-edition-${e.version}</guid>`,
    `      <pubDate>${new Date(`${e.date}T12:00:00Z`).toUTCString()}</pubDate>`,
    `      <description>${esc(e.body)}</description>`,
    '    </item>',
  ].join('\n'));
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0">',
    '  <channel>',
    '    <title>Platform Field Manual: Changelog</title>',
    `    <link>${SITE}/changelog/</link>`,
    '    <description>New editions of the Platform Field Manual: new manuals, updates and fixes.</description>',
    '    <language>en</language>',
    ...items,
    '  </channel>',
    '</rss>',
  ].join('\n');
  return new Response(xml + '\n', { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' } });
};
