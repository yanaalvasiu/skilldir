import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

export default defineConfig({
  site: 'https://skilldir.pages.dev',
  output: 'static',
  integrations: [sitemap()],
  devToolbar: { enabled: false },
});
