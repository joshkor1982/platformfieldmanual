// @ts-check
import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';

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
          label: 'Start Here',
          items: [
            { label: 'Home', link: '/' },
            { slug: 'start-here' },
          ],
        },
        {
          label: 'Guides',
          collapsed: true,
          items: [
            { slug: 'guides' },
            {
              label: 'The Five Disciplines',
              collapsed: true,
              items: [
                { label: 'Overview', slug: 'manual' },
                {
                  label: 'Platform Engineering',
                  collapsed: true,
                  items: [{ autogenerate: { directory: 'manual/platform-engineering' } }],
                },
                {
                  label: 'Systems Engineering',
                  collapsed: true,
                  items: [{ autogenerate: { directory: 'manual/systems-engineering' } }],
                },
                {
                  label: 'Data Engineering',
                  collapsed: true,
                  items: [{ autogenerate: { directory: 'manual/data-engineering' } }],
                },
                {
                  label: 'Software Engineering',
                  collapsed: true,
                  items: [{ autogenerate: { directory: 'manual/software-engineering' } }],
                },
                {
                  label: 'Tactical Data Links',
                  collapsed: true,
                  items: [{ autogenerate: { directory: 'manual/tactical-data-links' } }],
                },
              ],
            },
            {
              label: 'Tutorials',
              collapsed: true,
              items: [{ autogenerate: { directory: 'tutorials' } }],
            },
            { slug: 'toolkit' },
            {
              label: 'Field Notes',
              collapsed: true,
              items: [{ autogenerate: { directory: 'field-notes' } }],
            },
            {
              label: 'Long Reads',
              collapsed: true,
              items: [{ slug: 'guides/edge-platform-guide' }],
            },
          ],
        },
        { label: 'Field Manuals', link: '/field-manuals/' },
        { label: 'Docs', collapsed: true, items: [{ autogenerate: { directory: 'docs' } }] },
        { slug: 'about' },
      ],
    }),
  ],
});
