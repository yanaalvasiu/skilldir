import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

export default defineConfig({
  site: 'https://skilldir.pages.dev',
  output: 'static',
  compressHTML: true, // v7 defaults to JSX whitespace rules, which glue inline elements together
  integrations: [sitemap()],
  // without this the CSS minifier drops -webkit- prefixes that Safari 16 and 17 need
  vite: { build: { cssTarget: ['chrome111', 'edge111', 'firefox114', 'safari16.4', 'ios16.4'] } },
  devToolbar: { enabled: false },
});
