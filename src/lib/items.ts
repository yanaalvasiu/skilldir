import skills from '../data/skills-index.json';
import mcp from '../data/mcp-index.json';
import history from '../data/star-history.json';
import { langOf, markHot, topScore } from './rank';

type History = Record<string, Record<string, number>>;
// an index from before the sync recorded `addedAt` falls back to the first star snapshot
const firstSeen = (s: object, key: string) => (s as { addedAt?: string }).addedAt ?? Object.keys((history as History)[key] ?? {}).sort()[0] ?? '';

// an index from before the sync recorded 30-day growth falls back to the 7-day figure
const monthly = (s: { starsDelta7d: number }) => (s as { starsDelta30d?: number }).starsDelta30d ?? s.starsDelta7d;

// measured from the newest push in the data, so a build of the same data always ranks the same
const latest = Math.max(0, ...skills.map((s) => Date.parse(s.updatedAt)));
const age = (date: string) => (latest - Date.parse(date)) / 864e5;
const inRepo = new Map<string, number>();
for (const s of skills) inRepo.set(s.repo, (inRepo.get(s.repo) ?? 0) + 1);

const named = new Map<string, number>();
for (const s of skills) named.set(s.name, (named.get(s.name) ?? 0) + 1);

export const skillItems = markHot(skills.map((s) => ({
  id: s.id, name: s.name, description: s.description, cat: s.domain, tags: s.tags, repo: s.repo, href: `/skills/${s.id}/`,
  stars: s.stars, delta: s.starsDelta7d, month: monthly(s), updatedAt: Date.parse((s as { changedAt?: string | null }).changedAt ?? s.updatedAt), added: firstSeen(s, s.id), lang: langOf(s.description),
  owner: named.get(s.name)! > 1 ? s.repo.split('/')[0] : undefined,
  rank: topScore(s.stars, s.starsDelta7d, age(s.updatedAt), inRepo.get(s.repo)),
})));

export const mcpItems = markHot(mcp.map((s) => ({
  id: s.id, name: s.name, description: s.description, cat: s.category, tags: s.tags as string[], repo: s.repo, href: `/mcp/${s.id}/`,
  stars: s.stars, delta: s.starsDelta7d, month: monthly(s), updatedAt: Date.parse(s.updatedAt), added: firstSeen(s, `mcp:${s.id}`),
  rank: topScore(s.stars, s.starsDelta7d, age(s.updatedAt)),
})));
