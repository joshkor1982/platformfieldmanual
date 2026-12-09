// @ts-check
import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';
import { CATEGORIES } from './src/lib/categories.mjs';

// https://astro.build/config
export default defineConfig({
  site: 'https://platformfieldmanual.com',
  // Typographic replacement would turn `--` in prose into dashes and alter
  // quotes the field manuals reproduce verbatim.
  markdown: { smartypants: false },
  integrations: [
    starlight({
      title: 'Platform Field Manual',
      description:
        'The one stop for platform engineers at the tactical edge: technology choices, design guidance, field manuals, and docs, with or without Kubernetes.',
      tagline: 'Engineering knowledge that works when the network does not.',
      lastUpdated: false,
      // The site is dark by design: pin Starlight's theme before it paints.
      head: [{ tag: 'script', content: "try{localStorage.setItem('starlight-theme','dark')}catch(e){}document.documentElement.dataset.theme='dark';" }],
      pagination: true,
      logo: {
        src: './src/assets/pfm-mark.png',
        alt: 'PFM',
      },
      customCss: ['./src/styles/fonts.css', './src/styles/pro.css'],
      components: {
        ThemeSelect: './src/components/Empty.astro',
      },
      expressiveCode: {
        styleOverrides: {
          borderRadius: '4px',
          borderColor: 'var(--doc-code-edge)',
          codeBackground: 'var(--doc-code-bg)',
          codeFontFamily: "'IBM Plex Mono', ui-monospace, monospace",
          uiFontFamily: "'Saira', sans-serif",
          frames: {
            shadowColor: 'transparent',
          },
        },
      },
      social: [
        { icon: 'github', label: 'Joshua on GitHub', href: 'https://github.com/joshkor1982' },
      ],
      editLink: {
        // baseUrl: 'https://github.com/<you>/platformfieldmanual/edit/main/',
      },
      sidebar: [
        {
          label: 'The Library',
          items: [
            { label: 'Overview', slug: 'docs' },
            { label: 'The Complete Field Manual', slug: 'docs/complete' },
          ],
        },
        ...CATEGORIES.map((c) => ({
          label: c.title,
          collapsed: true,
          items: c.slugs.map((slug) => ({ slug: `docs/${slug}` })),
        })),
        { slug: 'about' },
      ],
    }),
  ],
});
