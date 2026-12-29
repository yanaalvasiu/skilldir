import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import { readFileSync } from 'node:fs';

// sitemap lastmod for skill pages, from when each skill's folder last changed
const changed = new Map(
  JSON.parse(readFileSync('src/data/skills-index.json', 'utf8')).map((s) => [`/skills/${s.id}/`, s.changedAt]),
);

export default defineConfig({
  site: 'https://skilldir.pages.dev',
  output: 'static',
  compressHTML: true, // v7 defaults to JSX whitespace rules, which glue inline elements together
  integrations: [sitemap({
    serialize: (item) => ({ ...item, lastmod: changed.get(new URL(item.url).pathname) ?? undefined }),
  })],
  // without this the CSS minifier drops -webkit- prefixes that Safari 16 and 17 need
  vite: { build: { cssTarget: ['chrome111', 'edge111', 'firefox114', 'safari16.4', 'ios16.4'] } },
  devToolbar: { enabled: false },
});
