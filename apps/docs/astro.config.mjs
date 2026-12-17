// @ts-check
import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';

// The documentation site: English at the root, Turkish under /tr/.
// The API reference pages are generated (scripts/api-docs.mjs) and exist in English only;
// Starlight shows them on Turkish pages too, with a note that they are not translated.
export default defineConfig({
  // Where the site is published: used for the sitemap and canonical links. The deploy workflow
  // (.github/workflows/docs.yml) builds with the defaults below; a custom domain later means
  // DOCS_SITE=https://<domain> and DOCS_BASE=/ there, nothing else.
  site: process.env.DOCS_SITE ?? 'https://planedaro.github.io',
  // Relative links keep the built site working under any path (GitHub Pages project site, a sub-folder).
  // Local `pnpm docs` stays at the root; the published site lives under /planedaro/.
  base: process.env.DOCS_BASE ?? '/',
  // three.js and the kit make big chunks on purpose (the live examples load them on demand).
  vite: { build: { chunkSizeWarningLimit: 2000 } },
  integrations: [
    starlight({
      title: 'Planedaro',
      description: 'Seeded, framework-free planet and galaxy builder for three.js.',
      logo: { light: './src/assets/mark-light.svg', dark: './src/assets/mark-dark.svg', alt: '' },
      favicon: '/favicon.svg',
      defaultLocale: 'root',
      locales: {
        root: { label: 'English', lang: 'en' },
        tr: { label: 'Türkçe', lang: 'tr' },
      },
      customCss: ['./src/styles/docs.css'],
      lastUpdated: false,
      pagination: true,
      sidebar: [
        {
          label: 'Start',
          translations: { tr: 'Başlangıç' },
          items: [{ slug: 'getting-started' }, { slug: 'concepts' }, { slug: 'playground' }],
        },
        {
          label: 'Guides',
          translations: { tr: 'Rehberler' },
          items: [
            { slug: 'guides/planet-element' },
            { slug: 'guides/galaxy' },
            { slug: 'guides/workshop' },
            { slug: 'guides/card' },
            { slug: 'guides/export' },
            { slug: 'guides/three' },
          ],
        },
        {
          label: 'API reference',
          translations: { tr: 'API başvurusu' },
          collapsed: true,
          items: [{ autogenerate: { directory: 'reference' } }],
        },
      ],
    }),
  ],
});
