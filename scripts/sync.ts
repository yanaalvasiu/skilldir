// Reads skills.yml + mcp.yml, batch-fetches repo data via GitHub GraphQL, writes
// src/data/skills-index.json and src/data/mcp-index.json, and appends a daily star
// snapshot to src/data/star-history.json. Needs GITHUB_TOKEN.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { parse } from 'yaml';
import matter from 'gray-matter';
import { zipSync, strToU8 } from 'fflate';
import { z } from 'zod';
import { DOMAIN_NAMES, MCP_CATEGORY_NAMES } from '../src/data/domains';

const repoRe = /^[\w.-]+\/[\w.-]+$/;
const SkillEntry = z.object({
  repo: z.string().regex(repoRe),
  path: z.string().default(''),
  domain: z.enum(DOMAIN_NAMES).default('Other'),
  tags: z.array(z.string()).default([]),
});
const McpEntry = z.object({
  repo: z.string().regex(repoRe),
  category: z.enum(MCP_CATEGORY_NAMES).default('Other'),
  name: z.string().optional(),
  description: z.string().optional(),
  tags: z.array(z.string()).default([]),
});
const Front = z.object({
  name: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
  description: z.string().min(1),
  compatibility: z.string().optional(),
});

const token = process.env.GITHUB_TOKEN;
if (!token) throw new Error('GITHUB_TOKEN required');

// Run aliased repository() queries in chunks; fragments get the alias prefix + index.
async function fetchRepos(items: { repo: string; body: (i: number) => string }[]) {
  const out: any[] = [];
  for (let start = 0; start < items.length; start += 25) {
    const chunk = items.slice(start, start + 25);
    const frags = chunk.map((it, i) => {
      const [owner, name] = it.repo.split('/');
      return `r${i}: repository(owner:"${owner}", name:"${name}") { ${it.body(start + i)} }`;
    });
    const res = await fetch('https://api.github.com/graphql', {
      method: 'POST',
      headers: { Authorization: `bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: `query { ${frags.join('\n')} }` }),
    });
    const json: any = await res.json();
    if (!res.ok || json.errors?.some((x: any) => x.type !== 'NOT_FOUND')) throw new Error(JSON.stringify(json.errors ?? json));
    chunk.forEach((_, i) => out.push(json.data?.[`r${i}`] ?? null));
  }
  return out;
}

const today = new Date().toISOString().slice(0, 10);
const histPath = 'src/data/star-history.json';
const history: Record<string, Record<string, number>> = existsSync(histPath)
  ? JSON.parse(readFileSync(histPath, 'utf8'))
  : {};

function delta(id: string, stars: number) {
  const h = (history[id] ??= {});
  h[today] = stars;
  const cutoff = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
  const base = Object.keys(h).filter((d) => d <= cutoff).sort().pop() ?? Object.keys(h).sort()[0];
  return stars - h[base];
}
const rank = (stars: number, d: number, pushedAt: string) => {
  const days = (Date.now() - Date.parse(pushedAt)) / 864e5;
  return Math.round((Math.log10(stars + 1) * 100 + d * 2 + Math.max(0, 30 - days)) * 100) / 100;
};

// ---------- skills ----------
const MAX_MD = 60_000;
mkdirSync('src/data/skills', { recursive: true });
const skillEntries = z.array(SkillEntry).parse(parse(readFileSync('skills.yml', 'utf8')));
const skillRepos = await fetchRepos(
  skillEntries.map((e) => ({
    repo: e.repo,
    body: () => {
      const p = e.path ? `${e.path}/` : '';
      return `stargazerCount pushedAt isArchived licenseInfo { spdxId }
        md: object(expression:"HEAD:${p}SKILL.md") { ... on Blob { text } }
        sc: object(expression:"HEAD:${p}scripts") { __typename }`;
    },
  })),
);

const skills = [];
const zipJobs: { id: string; name: string; repo: string; path: string; text: string }[] = [];
const seen = new Set<string>();
for (const [i, e] of skillEntries.entries()) {
  const r = skillRepos[i];
  const text = r?.md?.text;
  if (!r || !text) { console.warn(`skip ${e.repo}/${e.path}: no SKILL.md`); continue; }
  if (r.isArchived) { console.warn(`skip ${e.repo}: archived`); continue; }
  let data: unknown;
  try { data = matter(text).data; } catch { console.warn(`skip ${e.repo}/${e.path}: unparsable frontmatter`); continue; }
  const front = Front.safeParse(data);
  if (!front.success) { console.warn(`skip ${e.repo}/${e.path}: bad frontmatter`); continue; }
  const id = `${e.repo.split('/')[0]}--${front.data.name}`;
  if (seen.has(id)) { console.warn(`skip duplicate ${id}`); continue; }
  seen.add(id);
  // keep the full SKILL.md (capped) so skill pages can preview it before install
  writeFileSync(`src/data/skills/${id}.md`, text.length > MAX_MD ? `${text.slice(0, MAX_MD)}\n\n… truncated, read the full file on GitHub` : text);
  zipJobs.push({ id, name: front.data.name, repo: e.repo, path: e.path, text });
  const starsDelta7d = delta(id, r.stargazerCount);
  const p = e.path ? `${e.path}/` : '';
  skills.push({
    id, repo: e.repo, name: front.data.name, description: front.data.description,
    domain: e.domain, tags: e.tags, stars: r.stargazerCount, starsDelta7d, updatedAt: r.pushedAt,
    license: r.licenseInfo?.spdxId ?? null, hasScripts: !!r.sc, compatibility: front.data.compatibility ?? null,
    rawUrl: `https://raw.githubusercontent.com/${e.repo}/HEAD/${p}SKILL.md`,
    installCmd: `npx skills add https://github.com/${e.repo} --skill ${front.data.name}`,
    rankScore: rank(r.stargazerCount, starsDelta7d, r.pushedAt),
  });
}

// ---------- skill zips ----------
// Folder zips are build artifacts: written to public/dl (gitignored), then shipped by the deploy.
// Caps keep one skill small; anything over falls back to SKILL.md only.
mkdirSync('public/dl', { recursive: true });
const MAX_FILES = 150, MAX_FILE = 1_000_000, MAX_TOTAL = 3_000_000;
const gh = { Authorization: `bearer ${token}`, Accept: 'application/vnd.github+json' };
const trees = new Map<string, Promise<any[] | null>>();
const tree = (repo: string) => {
  if (!trees.has(repo))
    trees.set(repo, fetch(`https://api.github.com/repos/${repo}/git/trees/HEAD?recursive=1`, { headers: gh })
      .then((r) => (r.ok ? r.json() : null)).then((j: any) => (j && !j.truncated ? j.tree : null)).catch(() => null));
  return trees.get(repo)!;
};
async function buildZip(j: (typeof zipJobs)[number]) {
  const prefix = j.path ? `${j.path}/` : '';
  const files: Record<string, Uint8Array> = { [`${j.name}/SKILL.md`]: strToU8(j.text) };
  const entries = ((await tree(j.repo)) ?? []).filter((t) => t.type === 'blob' && t.mode !== '120000' && t.path.startsWith(prefix) && t.path !== `${prefix}SKILL.md` && t.size <= MAX_FILE);
  let total = j.text.length;
  if (entries.length + 1 <= MAX_FILES && entries.reduce((n, t) => n + t.size, 0) + total <= MAX_TOTAL) {
    await Promise.all(entries.map(async (t) => {
      const res = await fetch(`https://raw.githubusercontent.com/${j.repo}/HEAD/${t.path.split('/').map(encodeURIComponent).join('/')}`);
      if (res.ok) files[`${j.name}/${t.path.slice(prefix.length)}`] = new Uint8Array(await res.arrayBuffer());
    }));
  }
  writeFileSync(`public/dl/${j.id}.zip`, zipSync(files, { level: 9 }));
}
for (let i = 0; i < zipJobs.length; i += 8) await Promise.all(zipJobs.slice(i, i + 8).map((j) => buildZip(j).catch((e) => console.warn(`zip ${j.id}: ${e.message}`))));

skills.sort((a, b) => b.rankScore - a.rankScore);
writeFileSync('src/data/skills-index.json', JSON.stringify(skills, null, 2));

// ---------- mcp ----------
const mcpEntries = z.array(McpEntry).parse(parse(readFileSync('mcp.yml', 'utf8')));
const mcpRepos = await fetchRepos(
  mcpEntries.map((e) => ({
    repo: e.repo,
    body: () => 'name description homepageUrl stargazerCount pushedAt isArchived licenseInfo { spdxId }',
  })),
);

const mcp = [];
for (const [i, e] of mcpEntries.entries()) {
  const r = mcpRepos[i];
  if (!r) { console.warn(`skip ${e.repo}: not found`); continue; }
  if (r.isArchived) { console.warn(`skip ${e.repo}: archived`); continue; }
  const id = e.repo.replace('/', '--');
  const starsDelta7d = delta(`mcp:${id}`, r.stargazerCount);
  mcp.push({
    id, repo: e.repo, name: e.name ?? r.name, description: e.description ?? r.description ?? '',
    category: e.category, tags: e.tags, stars: r.stargazerCount, starsDelta7d, updatedAt: r.pushedAt,
    license: r.licenseInfo?.spdxId ?? null, url: `https://github.com/${e.repo}`, homepage: r.homepageUrl || null,
    rankScore: rank(r.stargazerCount, starsDelta7d, r.pushedAt),
  });
}
mcp.sort((a, b) => b.rankScore - a.rankScore);
writeFileSync('src/data/mcp-index.json', JSON.stringify(mcp, null, 2));

writeFileSync(histPath, JSON.stringify(history));
console.log(`wrote ${skills.length}/${skillEntries.length} skills, ${mcp.length}/${mcpEntries.length} mcp`);
