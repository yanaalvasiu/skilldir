// Ordering shared by the build and the browser, so both show the same list.
export interface Item {
  name: string; description: string; cat: string; tags: string[]; repo: string; href: string;
  stars: number; delta: number; rank: number; updatedAt: number; added: string; hot?: boolean;
}

/**
 * The "Top" order. Stars belong to the repo, so a repo with many skills splits some of them, and
 * growth is dampened so one busy week cannot outweigh the total.
 */
export const topScore = (stars: number, delta: number, daysSincePush: number, inRepo = 1) =>
  Math.round((100 * Math.log10(stars + 1) - 50 * Math.log10(inRepo) + 40 * Math.log10(Math.max(0, delta) + 1) + Math.max(0, 30 - daysSincePush)) * 100) / 100;

// growth relative to size, so a small repo that is taking off can outrank a giant
const momentum = (i: Item) => i.delta / Math.sqrt(i.stars + 100);

export const BY: Record<string, (a: Item, b: Item) => number> = {
  top: (a, b) => b.rank - a.rank,
  stars: (a, b) => b.stars - a.stars,
  trending: (a, b) => momentum(b) - momentum(a) || b.rank - a.rank,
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

/** Flame only the repos growing faster than 90% of the others. */
export function markHot<T extends Item>(items: T[]): T[] {
  const growth = [...new Map(items.map((i) => [i.repo, i.delta])).values()].sort((a, b) => a - b);
  const cut = growth[Math.floor(growth.length * 0.9)] ?? 0;
  return items.map((i) => ({ ...i, hot: i.delta > 0 && i.delta > cut }));
}

export const fmt = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k` : `${n}`);
export const slug = (category: string) => category.toLowerCase();
