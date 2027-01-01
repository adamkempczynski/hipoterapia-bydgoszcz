import { appendFile } from 'node:fs/promises';
import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import tailwind from '@astrojs/tailwind';
import sitemap from '@astrojs/sitemap';

const ADRES_TESTOWY = 'https://nowa.hipoterapia.bydgoszcz.pl';
const ADRES_DOCELOWY = 'https://hipoterapia.bydgoszcz.pl';

// JEDYNE miejsce, w którym ustawia się adres strony. W dniu przełączenia domeny zmień
// tu ADRES_TESTOWY na ADRES_DOCELOWY (cała kolejność kroków: MIGRATION-CHECKLIST.md).
// Od tego zależą: adresy kanoniczne, podglądy na Facebooku, dane dla Google, mapa strony,
// robots.txt (strona testowa jest ukryta przed Google) i przekierowanie ze strony testowej.
const ADRES = ADRES_TESTOWY;

const przekierowanieZeStronyTestowej = {
  name: 'przekierowanie-ze-strony-testowej',
  hooks: {
    'astro:build:done': async ({ dir }) => {
      if (ADRES === ADRES_TESTOWY) return;
      await appendFile(new URL('_redirects', dir), `\n${ADRES_TESTOWY}/* ${ADRES}/:splat 301!\n`);
    },
  },
};

// https://astro.build/config
export default defineConfig({
  site: ADRES,
  integrations: [
    mdx(),
    tailwind(),
    sitemap({
      // Panele do dodawania aktualności nie są dla wyszukiwarek
      filter: (strona) => !/\/(admin|panel)\//.test(strona),
      changefreq: 'weekly',
      priority: 0.7,
      lastmod: new Date(),
      // Custom configuration for different page types
      customPages: [],
      i18n: {
        defaultLocale: 'pl',
        locales: {
          pl: 'pl-PL',
        },
      },
    }),
    przekierowanieZeStronyTestowej,
  ],
  vite: {
    resolve: {
      alias: {
        '@': '/src'
      }
    }
  }
});
