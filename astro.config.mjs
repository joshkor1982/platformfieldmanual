// @ts-check
import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';
import { fullLanguages, languageName, localizedPages, sidebarLabel } from './src/lib/i18n.mjs';
import { CATEGORIES } from './src/lib/categories.mjs';
import { CODE_THEMES } from './src/lib/code_themes.mjs';

// https://astro.build/config
export default defineConfig({
  site: 'https://platformfieldmanual.com',
  // Typographic replacement would turn `--` in prose into dashes and alter
  // quotes the field manuals reproduce verbatim.
  markdown: { smartypants: false },
  integrations: [
    localizedPages(),
    starlight({
      defaultLocale: 'root',
      locales: Object.fromEntries(fullLanguages.map((lang) => [
        lang === 'en' ? 'root' : lang, { label: languageName(lang), lang },
      ])),
      title: 'Platform Field Manual',
      description:
        'The one stop for platform engineers at the tactical edge: technology choices, design guidance, field manuals, and docs, with or without Kubernetes.',
      tagline: 'Engineering knowledge that works when the network does not.',
      lastUpdated: true,
      pagination: true,
      logo: {
        light: './src/assets/pfm-mark-ink.png',
        dark: './src/assets/pfm-mark.png',
        alt: 'Platform Field Manual',
        replacesTitle: true,
      },
      components: {
        ThemeSelect: './src/components/DocsThemeSelect.astro',
        MarkdownContent: './src/components/ManualContent.astro',
        LanguageSelect: './src/components/LanguageSelect.astro',
        SocialIcons: './src/components/DocsSocialIcons.astro',
      },
      customCss: ['./src/styles/fonts.css', './src/styles/pro.css'],
      expressiveCode: {
        themes: CODE_THEMES,
        useStarlightUiThemeColors: true,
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
        { icon: 'github', label: 'GitHub', href: 'https://github.com/joshkor1982/platformfieldmanual' },
      ],
      editLink: {
        baseUrl: 'https://github.com/joshkor1982/platformfieldmanual/edit/main/',
      },
      sidebar: [
        {
          ...sidebarLabel('Library'),
          items: [
            { ...sidebarLabel('Overview'), slug: 'docs' },
            { ...sidebarLabel('The Complete Field Manual'), link: '/docs/complete/' },
          ],
        },
        ...CATEGORIES.map((c) => ({
          ...sidebarLabel(c.title),
          collapsed: !c.featured,
          items: c.slugs.map((slug) => ({ slug: `docs/${slug}` })),
        })),
        { slug: 'about' },
      ],
    }),
  ],
});
