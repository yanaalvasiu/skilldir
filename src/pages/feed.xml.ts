import type { APIContext } from 'astro';
import { skillItems } from '../lib/items';
import { newlyListed } from '../lib/rank';

// names and descriptions are third-party text: drop control characters, then escape
const text = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/[<>&'"]/g, (c) => `&#${c.charCodeAt(0)};`);

export function GET({ site }: APIContext) {
  const items = newlyListed(skillItems).slice(0, 50).map((i) => {
    const link = new URL(i.href, site).href;
    return `<item><title>${text(i.name)}</title><link>${link}</link><guid>${link}</guid><pubDate>${new Date(i.added).toUTCString()}</pubDate><description>${text(i.description)}</description></item>`;
  });
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>skilldir: new skills</title><link>${new URL('/new/', site)}</link><description>Agent skills newly listed on skilldir.</description>${items.join('')}</channel></rss>`,
    { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' } },
  );
}
