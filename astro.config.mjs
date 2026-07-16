// @ts-check
import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';

// https://astro.build/config
export default defineConfig({
  site: 'https://platformfieldmanual.com',
  integrations: [
    starlight({
      title: 'Platform Field Manual',
      description:
        'Condensed, field-ready engineering knowledge for forward-deployed work in DDIL environments.',
      tagline: 'Engineering knowledge that works when the network does not.',
      lastUpdated: true,
      pagination: true,
      social: [
        // { icon: 'github', label: 'GitHub', href: 'https://github.com/<you>/platformfieldmanual' },
      ],
      editLink: {
        // baseUrl: 'https://github.com/<you>/platformfieldmanual/edit/main/',
      },
      sidebar: [
        { label: 'The Manual', link: '/manual/' },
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
        { label: 'About / CV', link: '/about/' },
      ],
    }),
  ],
});
