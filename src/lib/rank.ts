// Ordering shared by the build and the browser, so both show the same list.
export interface Item {
  name: string; description: string; cat: string; tags: string[]; repo: string; href: string;
  stars: number; delta: number; rank: number; updatedAt: number; added: string; hot?: boolean; lang?: string; month?: number; owner?: string; // set when another item has the same name
}

export const LANGS: Record<string, string> = { zh: 'Chinese', ja: 'Japanese', ko: 'Korean', ru: 'Russian' };

/** Language of a non-English description, judged by how it opens (what a list row shows). */
export function langOf(text: string): string | undefined {
  const start = text.slice(0, 80);
  const other = start.match(/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\u0400-\u04ff]/g)?.length ?? 0;
  if (other <= 0.15 * (other + (start.match(/[a-z]/gi)?.length ?? 0))) return;
  return /[\uac00-\ud7af]/.test(start) ? 'ko' : /[\u3040-\u30ff]/.test(start) ? 'ja' : /[\u0400-\u04ff]/.test(start) ? 'ru' : 'zh';
}

/**
 * The "Top" order. Stars belong to the repo, so a repo with many skills splits some of them, and
 * growth is dampened so one busy week cannot outweigh the total.
 */
export const topScore = (stars: number, delta: number, daysSincePush: number, inRepo = 1) =>
  Math.round((100 * Math.log10(stars + 1) - 50 * Math.log10(inRepo) + 40 * Math.log10(Math.max(0, delta) + 1) + Math.max(0, 30 - daysSincePush)) * 100) / 100;

// growth relative to size, so a small repo that is taking off can outrank a giant
const momentum = (i: Item, growth = i.delta) => growth / Math.sqrt(i.stars + 100);

export const BY: Record<string, (a: Item, b: Item) => number> = {
  top: (a, b) => b.rank - a.rank,
  stars: (a, b) => b.stars - a.stars,
  trending: (a, b) => momentum(b) - momentum(a) || b.rank - a.rank,
  month: (a, b) => momentum(b, b.month) - momentum(a, a.month) || b.rank - a.rank,
  newest: (a, b) => b.added.localeCompare(a.added) || b.rank - a.rank,
  recent: (a, b) => b.updatedAt - a.updatedAt || b.rank - a.rank,
};

/** Keeps the order, but allows `max` rows per repo on each page; extras move to later pages. */
export function spread<T extends { repo: string }>(list: T[], page = 15, max = 2): T[] {
  const out: T[] = [];
  for (let queue = list; queue.length; ) {
    const seen: Record<string, number> = {};
    const later: T[] = [];
    let taken = 0;
    for (const x of queue) {
      if (taken < page && (seen[x.repo] ?? 0) < max) { seen[x.repo] = (seen[x.repo] ?? 0) + 1; taken++; out.push(x); }
      else later.push(x);
    }
    queue = later;
  }
  return out;
}

export const order = <T extends Item>(items: T[], sort = 'top') => spread([...items].sort(BY[sort]));

/** Items containing every word, best name matches first; ties keep the order given. */
export function search<T extends Item>(items: T[], query: string): T[] {
  const plain = (s: string) => s.toLowerCase().replace(/-/g, ' ');
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (!words.length) return items;
  const phrase = words.join(' ');
  return items
    .map((item) => {
      const name = plain(item.name), tags = plain(item.tags.join(' ')), rest = plain(`${item.repo} ${item.description}`);
      const hits = words.map((w) => (name.includes(w) ? 100 : tags.includes(w) ? 20 : rest.includes(w) ? 5 : 0));
      const score = hits.every(Boolean) ? hits.reduce((a, b) => a + b, name === phrase ? 1000 : name.startsWith(phrase) ? 500 : 0) : 0;
      return { item, score };
    })
    .filter((x) => x.score)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.item);
}

/** What a list shows. A search is not spread across repos: the best match has to come first. */
export function view<T extends Item>(items: T[], query: string, sort = 'top'): T[] {
  if (!query.trim()) return order(items, sort);
  const sorted = [...items].sort(BY[sort]);
  if (sort === 'top') return search(sorted, query);
  const found = new Set(search(sorted, query));
  return sorted.filter((i) => found.has(i));
}

/** Only what gained stars in the period, for the Trending tab. */
export const rising = <T extends Item>(items: T[], period: 'trending' | 'month') =>
  items.filter((i) => ((period === 'month' ? i.month : i.delta) ?? 0) > 0);

/** Items listed in the last `days` days of the data, newest first. */
export function newlyListed<T extends Item>(items: T[], days = 7): T[] {
  const latest = items.reduce((max, i) => (i.added > max ? i.added : max), '');
  if (!latest) return [];
  const since = new Date(Date.parse(latest) - (days - 1) * 864e5).toISOString().slice(0, 10);
  return items.filter((i) => i.added >= since).sort(BY.newest);
}

/** Flame only the repos growing faster than 90% of the others. */
export function markHot<T extends Item>(items: T[]): T[] {
  const growth = [...new Map(items.map((i) => [i.repo, i.delta])).values()].sort((a, b) => a - b);
  const cut = growth[Math.floor(growth.length * 0.9)] ?? 0;
  return items.map((i) => ({ ...i, hot: i.delta > 0 && i.delta > cut }));
}

export const fmt = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k` : `${n}`);
export const slug = (category: string) => category.toLowerCase();
