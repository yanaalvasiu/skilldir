import type { Item } from './rank';

const words = (i: Item) => new Set(`${i.name} ${i.tags.join(' ')} ${i.description}`.toLowerCase().match(/[a-z]{3,}|[\u4e00-\u9fff]{2}/g) ?? []);

/** For each item (by href), the others in its category that share the most uncommon words. */
export function relatedItems<T extends Item>(items: T[], count = 6): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const cat of new Set(items.map((i) => i.cat))) {
    const group = items.filter((i) => i.cat === cat).map((item) => ({ item, words: words(item) }));
    const index = new Map<string, typeof group>();
    for (const g of group) for (const w of g.words) (index.get(w) ?? index.set(w, []).get(w)!).push(g);
    for (const g of group) {
      const scores = new Map<T, number>();
      for (const w of g.words) {
        const having = index.get(w)!;
        if (having.length > Math.max(5, group.length * 0.2)) continue; // too common to mean anything
        for (const o of having)
          if (o !== g && o.item.name !== g.item.name) scores.set(o.item, (scores.get(o.item) ?? 0) + Math.log(1 + group.length / having.length));
      }
      const perRepo: Record<string, number> = {};
      const best = [...scores].sort((a, b) => b[1] - a[1] || b[0].rank - a[0].rank).map(([item]) => item)
        .filter((i) => (perRepo[i.repo] = (perRepo[i.repo] ?? 0) + 1) <= 2);
      out.set(g.item.href, best.slice(0, count));
    }
  }
  return out;
}
