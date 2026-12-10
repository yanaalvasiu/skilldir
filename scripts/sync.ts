// Reads skills.yml, batch-fetches repo data via GitHub GraphQL, writes src/data/skills-index.json
// and appends a daily star snapshot to src/data/star-history.json. Needs GITHUB_TOKEN.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { parse } from 'yaml';
import matter from 'gray-matter';
import { z } from 'zod';

import { DOMAIN_NAMES } from '../src/data/domains';
const Entry = z.object({
  repo: z.string().regex(/^[\w.-]+\/[\w.-]+$/),
  path: z.string().default(''),
  domain: z.enum(DOMAIN_NAMES).default('Other'),
  tags: z.array(z.string()).default([]),
});
const Front = z.object({
  name: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
  description: z.string().min(1),
  compatibility: z.string().optional(),
});

const token = process.env.GITHUB_TOKEN;
if (!token) throw new Error('GITHUB_TOKEN required');

const entries = z.array(Entry).parse(parse(readFileSync('skills.yml', 'utf8')));

const frag = (e: z.infer<typeof Entry>, i: number) => {
  const [owner, name] = e.repo.split('/');
  const p = e.path ? `${e.path}/` : '';
  return `r${i}: repository(owner:"${owner}", name:"${name}") {
    stargazerCount pushedAt isArchived isFork licenseInfo { spdxId }
    md: object(expression:"HEAD:${p}SKILL.md") { ... on Blob { text } }
    sc: object(expression:"HEAD:${p}scripts") { __typename }
  }`;
};

const res = await fetch('https://api.github.com/graphql', {
  method: 'POST',
  headers: { Authorization: `bearer ${token}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ query: `query { ${entries.map(frag).join('\n')} }` }),
});
const json: any = await res.json();
if (!res.ok || json.errors?.some((x: any) => x.type !== 'NOT_FOUND')) {
  throw new Error(JSON.stringify(json.errors ?? json));
}

const today = new Date().toISOString().slice(0, 10);
const histPath = 'src/data/star-history.json';
const history: Record<string, Record<string, number>> = existsSync(histPath)
  ? JSON.parse(readFileSync(histPath, 'utf8'))
  : {};

const skills = [];
for (const [i, e] of entries.entries()) {
  const r = json.data?.[`r${i}`];
  const text = r?.md?.text;
  if (!r || !text) { console.warn(`skip ${e.repo}/${e.path}: no SKILL.md`); continue; }
  if (r.isArchived) { console.warn(`skip ${e.repo}: archived`); continue; }
  const parsed = matter(text);
  const front = Front.safeParse(parsed.data);
  if (!front.success) { console.warn(`skip ${e.repo}/${e.path}: bad frontmatter`); continue; }

  const id = `${e.repo.split('/')[0]}--${front.data.name}`;
  const h = (history[id] ??= {});
  h[today] = r.stargazerCount;
  const cutoff = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
  const base = Object.keys(h).filter((d) => d <= cutoff).sort().pop() ?? Object.keys(h).sort()[0];
  const starsDelta7d = r.stargazerCount - h[base];

  const daysSincePush = (Date.now() - Date.parse(r.pushedAt)) / 864e5;
  const rankScore = Math.round(
    (Math.log10(r.stargazerCount + 1) * 100 + starsDelta7d * 2 + Math.max(0, 30 - daysSincePush)) * 100,
  ) / 100;

  const p = e.path ? `${e.path}/` : '';
  skills.push({
    id,
    repo: e.repo,
    name: front.data.name,
    description: front.data.description,
    domain: e.domain,
    tags: e.tags,
    stars: r.stargazerCount,
    starsDelta7d,
    updatedAt: r.pushedAt,
    license: r.licenseInfo?.spdxId ?? null,
    hasScripts: !!r.sc,
    compatibility: front.data.compatibility ?? null,
    rawUrl: `https://raw.githubusercontent.com/${e.repo}/HEAD/${p}SKILL.md`,
    installCmd: `npx skills add https://github.com/${e.repo} --skill ${front.data.name}`,
    rankScore,
  });
}

skills.sort((a, b) => b.rankScore - a.rankScore);
writeFileSync('src/data/skills-index.json', JSON.stringify(skills, null, 2));
writeFileSync(histPath, JSON.stringify(history));
console.log(`wrote ${skills.length}/${entries.length} skills`);
