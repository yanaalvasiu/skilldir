// Finds new skills, reads skills.yml + mcp.yml, batch-fetches repo data via GitHub GraphQL, writes
// src/data/skills-index.json and src/data/mcp-index.json, and appends a daily star
// snapshot to src/data/star-history.json. Needs GITHUB_TOKEN.
import { readFileSync, writeFileSync, appendFileSync, existsSync, mkdirSync, rmSync, readdirSync } from 'node:fs';
import { parse, stringify } from 'yaml';
import matter from 'gray-matter';
import { createHash } from 'node:crypto';
import { zipSync, strToU8 } from 'fflate';
import { z } from 'zod';
import { DOMAIN_NAMES, MCP_CATEGORY_NAMES } from '../src/data/domains';
import { scanFile, warnText, packagesIn, maliciousPackages, pkgKey, pypiName, type Pkg } from './scan';
import { adopt, classify, copyKey, isScript, pruneHistory, isAlive, tooBig, pickBacklog, keepPrevious, tagsFrom } from './lib';
import { isOpen, frontLicense } from '../src/lib/license';
import { topScore } from '../src/lib/rank';

const repoRe = /^[\w.-]+\/[\w.-]+$/;
// Paths come from third-party repos and end up in GraphQL queries and copy-paste shell commands.
const pathRe = /^(?!.*\.\.)[\w./-]*$/;
const SkillEntry = z.object({
  repo: z.string().regex(repoRe),
  path: z.string().regex(pathRe).default(''),
  domain: z.enum(DOMAIN_NAMES).default('Other'),
  tags: z.array(z.string()).default([]),
  hide: z.boolean().optional(),
});
// Written by hand from each server's README. Packages named here go through the malware check.
const McpConfig = z.union([
  z.strictObject({ command: z.enum(['npx', 'uvx', 'docker']), args: z.array(z.string()), env: z.record(z.string(), z.string()).optional() }),
  z.strictObject({ type: z.literal('http'), url: z.string().startsWith('https://'), headers: z.record(z.string(), z.string()).optional() }),
]);
const McpEntry = z.object({
  repo: z.string().regex(repoRe),
  category: z.enum(MCP_CATEGORY_NAMES).default('Other'),
  name: z.string().optional(),
  description: z.string().optional(),
  tags: z.array(z.string()).default([]),
  config: McpConfig.optional(),
});
const Front = z.object({
  name: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
  description: z.string().min(1),
  compatibility: z.string().optional(),
});

const token = process.env.GITHUB_TOKEN;
if (!token) throw new Error('GITHUB_TOKEN required');

// Run aliased repository() queries in chunks; fragments get the alias prefix + index.
async function fetchRepos(items: { repo: string; body: (i: number) => string }[], size = 25) {
  const out: any[] = [];
  for (let start = 0; start < items.length; start += size) {
    const chunk = items.slice(start, start + size);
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

// Each repo is pinned to one commit, so what is scanned is what the pages install.
const shas = new Map<string, string>();
const repoStars = new Map<string, number>();
const ref = (repo: string) => shas.get(repo) ?? 'HEAD';
async function pin(repos: string[]) {
  const todo = [...new Set(repos)].filter((r) => !shas.has(r));
  const res = await fetchRepos(todo.map((repo) => ({ repo, body: () => 'stargazerCount defaultBranchRef { target { oid } }' })));
  todo.forEach((repo, i) => {
    const oid = res[i]?.defaultBranchRef?.target?.oid;
    if (oid) shas.set(repo, oid);
    repoStars.set(repo, res[i]?.stargazerCount ?? 0);
  });
}

const today = new Date().toISOString().slice(0, 10);
const histPath = 'src/data/star-history.json';
const history: Record<string, Record<string, number>> = existsSync(histPath)
  ? JSON.parse(readFileSync(histPath, 'utf8'))
  : {};

// growth over `days`, or since the oldest snapshot while there is less history than that
function delta(id: string, stars: number, days = 7) {
  const h = (history[id] ??= {});
  h[today] = stars;
  const cutoff = new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);
  const base = Object.keys(h).filter((d) => d <= cutoff).sort().pop() ?? Object.keys(h).sort()[0];
  return stars - h[base];
}
const rank = (stars: number, d: number, pushedAt: string) => topScore(stars, d, (Date.now() - Date.parse(pushedAt)) / 864e5);

const gh = { Authorization: `bearer ${token}`, Accept: 'application/vnd.github+json' };
const trees = new Map<string, Promise<any[] | null>>();
const tree = (repo: string, sha = ref(repo)) => {
  const key = `${repo}@${sha}`;
  if (!trees.has(key))
    trees.set(key, fetch(`https://api.github.com/repos/${repo}/git/trees/${sha}?recursive=1`, { headers: gh })
      .then((r) => (r.ok ? r.json() : null)).then((j: any) => (j && !j.truncated ? j.tree : null)).catch(() => null));
  return trees.get(key)!;
};
// ---------- discovery ----------
// Looks for unlisted SKILL.md files in every listed repo and in popular repos carrying a skills
// topic. Ones that parse are appended to skills.yml, ones that don't go to discovery-skip.json.
// discovery-seen.txt remembers what has already been noticed: anything not in it is newly published
// and goes first, the older backlog only trickles in.
// To remove a skill for good, set `hide: true` on its entry (deleting it would re-add it).
const TOPICS = ['agent-skills', 'claude-skills', 'claude-code-skills', 'codex-skills'];
// daily limits; MAX_SKILLS keeps the deploy under Cloudflare Pages' 20k files (page + zip per skill)
const MIN_STARS = 100, MAX_NEW = 50, MAX_BACKLOG = 10, MAX_PER_REPO = 5, MAX_SKILLS = 9000;
// per-skill zip caps; anything over falls back to SKILL.md only
const CAPS = { files: 150, file: 1_000_000, total: 3_000_000 };
const seenPath = 'src/data/discovery-seen.txt';
const hash = (s: string) => createHash('sha1').update(s.toLowerCase()).digest('hex').slice(0, 12);
const junk = /(^|\/)(node_modules|tests?|__tests__|fixtures|examples?|templates?)(\/|$)/i;
const mark: string[] = []; // newly noticed hashes, saved after the safety gate

async function searchRepos() {
  const found: string[] = [];
  for (const topic of TOPICS) for (const sort of ['stars', 'updated']) {
    const res = await fetch(`https://api.github.com/search/repositories?q=topic:${topic}+stars:>=${MIN_STARS}+archived:false&sort=${sort}&per_page=50`, { headers: gh });
    if (!res.ok) { console.warn(`search ${topic}: HTTP ${res.status}`); continue; }
    for (const r of ((await res.json()) as any).items) if (repoRe.test(r.full_name)) found.push(r.full_name);
  }
  return found;
}

async function discover(listed: z.infer<typeof SkillEntry>[], skip: Set<string>) {
  // same owner + folder name is almost always a mirrored copy (.claude/, .cursor/, ...)
  const mirror = (repo: string, path: string) => `${repo.split('/')[0]}/${path.split('/').pop() || repo.split('/')[1]}`.toLowerCase();
  const known = new Set(listed.map((e) => `${e.repo}|${e.path}`.toLowerCase()));
  const repos = new Map<string, string>();
  for (const repo of [...listed.map((e) => e.repo), ...(await searchRepos())])
    if (!repos.has(repo.toLowerCase())) repos.set(repo.toLowerCase(), repo);
  const all = [...repos.values()].sort(() => Math.random() - 0.5); // no repo always goes first
  await pin(all);
  for (let i = 0; i < all.length; i += 8) await Promise.all(all.slice(i, i + 8).map((r) => tree(r)));

  // an entry whose SKILL.md is gone must not block the same skill at its new path
  const names = new Set<string>();
  for (const e of listed)
    if (e.hide || isAlive(await tree(repos.get(e.repo.toLowerCase())!), e.path)) names.add(mirror(e.repo, e.path));

  const noticed = new Set(existsSync(seenPath) ? readFileSync(seenPath, 'utf8').split('\n') : []);
  const fresh: z.infer<typeof SkillEntry>[] = [], old: z.infer<typeof SkillEntry>[] = [];
  for (const repo of all) {
    const blobs = await tree(repo);
    if (!blobs) continue;
    const siblings = listed.filter((e) => e.repo === repo).map((e) => e.domain);
    const domain = siblings.sort((a, b) => siblings.filter((d) => d === b).length - siblings.filter((d) => d === a).length)[0] ?? 'Other';
    // a repo scanned for the first time has no "newly published" skills yet, only backlog
    const scanned = noticed.has(hash(repo));
    if (!scanned) mark.push(hash(repo));
    for (const t of blobs) {
      if (t.type !== 'blob' || t.mode === '120000' || !/(^|\/)SKILL\.md$/.test(t.path)) continue;
      const path = t.path.replace(/\/?SKILL\.md$/, '');
      const k = `${repo}|${path}`.toLowerCase();
      if (!pathRe.test(path) || junk.test(path) || known.has(k) || skip.has(k) || names.has(mirror(repo, path))) continue;
      const isNew = scanned && !noticed.has(hash(k));
      (isNew ? fresh : old).push({ repo, path, domain, tags: [] });
    }
  }

  const found: z.infer<typeof SkillEntry>[] = [];
  const perRepo: Record<string, number> = {};
  const take = (list: typeof found, max: number) => {
    for (const e of list) {
      const m = mirror(e.repo, e.path);
      if (max <= 0 || listed.length + found.length >= MAX_SKILLS) break;
      if (names.has(m) || (perRepo[e.repo] ?? 0) >= MAX_PER_REPO) continue;
      names.add(m);
      perRepo[e.repo] = (perRepo[e.repo] ?? 0) + 1;
      found.push(e);
      max--;
    }
  };
  take(fresh, MAX_NEW);
  // best first. Ones too big to scan would be held every day and take the same slots, so leave them out
  const scannable: typeof old = [];
  for (const e of old) if (!tooBig((await tree(e.repo))!, e.path, CAPS)) scannable.push(e);
  take(pickBacklog(scannable, (r) => repoStars.get(r) ?? 0), MAX_BACKLOG);
  // new ones that did not fit today stay unmarked, so they are still new tomorrow
  const waiting = new Set(fresh.filter((e) => !found.includes(e)));
  for (const e of [...fresh, ...old]) {
    const h = hash(`${e.repo}|${e.path}`);
    if (!waiting.has(e) && !noticed.has(h)) mark.push(h);
  }
  console.log(`discovery: ${all.length} repos, ${fresh.length} new, ${old.length} backlog, trying ${found.length}`);
  return found;
}

const TOPIC_FIELD = 'repositoryTopics(first:10) { nodes { topic { name } } }';

// ---------- skills ----------
const MAX_MD = 60_000;
const writeMd = (id: string, text: string) =>
  writeFileSync(`src/data/skills/${id}.md`, text.length > MAX_MD ? `${text.slice(0, MAX_MD)}\n\n… truncated, read the full file on GitHub` : text);
mkdirSync('src/data/skills', { recursive: true });
const listed = z.array(SkillEntry).parse(parse(readFileSync('skills.yml', 'utf8')));
const skipPath = 'src/data/discovery-skip.json';
const skip = new Set<string>(existsSync(skipPath) ? JSON.parse(readFileSync(skipPath, 'utf8')) : []);
await pin(listed.map((e) => e.repo));
// off on push runs, so merging code does not use up the daily limits
const found = process.env.DISCOVER === 'false' ? [] : await discover(listed, skip).catch((e) => { console.warn(`discovery: ${e.message}`); return []; });
const skillEntries = [...listed, ...found];
const skillRepos = await fetchRepos(
  skillEntries.map((e) => ({
    repo: e.repo,
    body: () => {
      const p = e.path ? `${e.path}/` : '';
      return `stargazerCount pushedAt isArchived licenseInfo { spdxId } ${TOPIC_FIELD}
        md: object(expression:"${ref(e.repo)}:${p}SKILL.md") { ... on Blob { text isTruncated } }
        sc: object(expression:"${ref(e.repo)}:${p}scripts") { __typename }`;
    },
  })),
);

// when each skill was first listed; "newly listed" is built from this
const indexPath = 'src/data/skills-index.json';
const prev = new Map<string, any>(
  (existsSync(indexPath) ? JSON.parse(readFileSync(indexPath, 'utf8')) : []).map((x: any) => [x.id, x]),
);

const skills = [];
const zipJobs: { id: string; name: string; repo: string; path: string; text: string; entry: z.infer<typeof SkillEntry>; complete: boolean; license: string | null; sha?: string }[] = [];
const seen = new Set<string>();
const copies = new Set<string>();
const accepted = new Set<z.infer<typeof SkillEntry>>();
const held = new Set<z.infer<typeof SkillEntry>>();
for (const [i, e] of skillEntries.entries()) {
  if (e.hide) continue;
  const r = skillRepos[i];
  const text = r?.md?.text;
  if (!r || !text) { console.warn(`skip ${e.repo}/${e.path}: no SKILL.md`); continue; }
  if (r.isArchived) { console.warn(`skip ${e.repo}: archived`); continue; }
  let data: unknown;
  try { data = matter(text).data; } catch { console.warn(`skip ${e.repo}/${e.path}: unparsable frontmatter`); continue; }
  const front = Front.safeParse(data);
  if (!front.success) { console.warn(`skip ${e.repo}/${e.path}: bad frontmatter`); continue; }
  const guess = classify(front.data.name, front.data.description);
  // for a new skill the text decides; the repo's usual category is the fallback. Listed ones keep theirs
  if (guess !== 'Other' && (e.domain === 'Other' || (found.includes(e) && guess !== 'Agents'))) e.domain = guess;
  const id = `${e.repo.split('/')[0]}--${front.data.name}`;
  if (seen.has(id)) { console.warn(`skip duplicate ${id}`); continue; }
  // listed entries come first, so a newly discovered copy of one is the one rejected
  const key = copyKey(front.data.name, front.data.description);
  if (found.includes(e) && copies.has(key)) { console.warn(`skip copy ${id}`); continue; }
  copies.add(key);
  seen.add(id);
  accepted.add(e);
  // keep the full SKILL.md (capped) so skill pages can preview it before install
  writeMd(id, text);
  zipJobs.push({ id, name: front.data.name, repo: e.repo, path: e.path, text, entry: e, complete: !r.md.isTruncated, license: r.licenseInfo?.spdxId ?? null });
  // read before the old per-skill history is folded into the repo's
  const addedAt = prev.get(id)?.addedAt ?? Object.keys(history[id] ?? {}).sort()[0] ?? today;
  adopt(history, id, e.repo);
  const starsDelta7d = delta(e.repo, r.stargazerCount);
  const p = e.path ? `${e.path}/` : '';
  skills.push({
    id, repo: e.repo, name: front.data.name, description: front.data.description,
    path: e.path, sha: shas.get(e.repo) ?? null, addedAt, changedAt: null as string | null,
    domain: e.domain, tags: tagsFrom(e.tags, r), stars: r.stargazerCount, starsDelta7d, starsDelta30d: delta(e.repo, r.stargazerCount, 30), updatedAt: r.pushedAt,
    license: r.licenseInfo?.spdxId ?? null, hasScripts: !!r.sc, compatibility: front.data.compatibility ?? null,
    rawUrl: `https://raw.githubusercontent.com/${e.repo}/${ref(e.repo)}/${p}SKILL.md`,
    installCmd: `npx skills add https://github.com/${e.repo}${shas.has(e.repo) ? `/tree/${shas.get(e.repo)}` : ''} --skill ${front.data.name}`,
    rankScore: rank(r.stargazerCount, starsDelta7d, r.pushedAt),
  });
}

// ---------- skill zips ----------
// Folder zips are build artifacts: written to public/dl (gitignored), then shipped by the deploy.
// CAPS keep one skill small; anything over falls back to SKILL.md only.
mkdirSync('public/dl', { recursive: true });
const blocked = new Map<string, string>(); // skill id -> reason
const incomplete = new Set<string>(); // ids we could not scan in full
const linked = new Set<string>(); // zip leaves out symlinks and submodules
const scripted = new Set<string>(); // ids with runnable files anywhere in their folder
const open = new Set<string>(); // ids whose license lets us copy them
const warned = new Map<string, string>(); // skill id -> suspicious wording, shown on its page

const LICENSE_FILE = /^(LICEN[CS]E|COPYING|NOTICE)([.-][\w.-]+)?$/i;
const raw = async (repo: string, path: string, sha = ref(repo)) => {
  const res = await fetch(`https://raw.githubusercontent.com/${repo}/${sha}/${path.split('/').map(encodeURIComponent).join('/')}`);
  return res.ok ? new Uint8Array(await res.arrayBuffer()) : null;
};
const deps = new Map<string, Pkg[]>();
async function buildZip(j: (typeof zipJobs)[number]) {
  const prefix = j.path ? `${j.path}/` : '';
  const files: Record<string, Uint8Array> = { [`${j.name}/SKILL.md`]: strToU8(j.text) };
  const all = await tree(j.repo, j.sha);
  if (all?.some((t) => (t.mode === '120000' || t.type === 'commit') && t.path.startsWith(prefix))) linked.add(j.id);
  const folder = (all ?? []).filter((t) => t.type === 'blob' && t.mode !== '120000' && t.path.startsWith(prefix) && t.path !== `${prefix}SKILL.md`);
  if (folder.some(isScript)) scripted.add(j.id);
  const entries = folder.filter((t) => t.size <= CAPS.file);
  if (!all || !j.complete || entries.length < folder.length) incomplete.add(j.id);
  let total = j.text.length;
  if (entries.length + 1 <= CAPS.files && entries.reduce((n, t) => n + t.size, 0) + total <= CAPS.total) {
    await Promise.all(entries.map(async (t) => {
      const bytes = await raw(j.repo, t.path, j.sha);
      if (bytes) files[`${j.name}/${t.path.slice(prefix.length)}`] = bytes;
      else incomplete.add(j.id);
    }));
  } else incomplete.add(j.id);
  for (const [path, bytes] of Object.entries(files)) {
    const why = scanFile(bytes);
    if (why) { blocked.set(j.id, `${path}: ${why}`); return; }
    const warning = /\.md$/i.test(path) ? warnText(Buffer.from(bytes).toString('utf8')) : null;
    if (warning) warned.set(j.id, warning);
    if (/\.(md|txt|json|sh|py|js|ts)$/i.test(path))
      deps.set(j.id, [...(deps.get(j.id) ?? []), ...packagesIn(path, Buffer.from(bytes).toString('utf8'))]);
  }
  // may it be copied at all? The folder's own license file decides before anything else
  const own = folder.find((t) => !t.path.slice(prefix.length).includes('/') && /^(LICEN[CS]E|COPYING)/i.test(t.path.slice(prefix.length)));
  const ownText = own ? Buffer.from((await raw(j.repo, own.path, j.sha)) ?? []).toString('utf8') : null;
  if (!isOpen(j.license, frontLicense(j.text), ownText)) return;
  // the license notice has to travel with a copy
  for (const t of (all ?? []).filter((t) => t.type === 'blob' && t.mode !== '120000' && LICENSE_FILE.test(t.path) && t.size <= CAPS.file)) {
    const name = `${j.name}/${t.path}`;
    const bytes = files[name] ? null : await raw(j.repo, t.path, j.sha);
    if (bytes) files[name] = bytes;
  }
  open.add(j.id);
  writeFileSync(`public/dl/${j.id}.zip`, zipSync(files, { level: 9 }));
}
for (let i = 0; i < zipJobs.length; i += 8) await Promise.all(zipJobs.slice(i, i + 8).map((j) => buildZip(j).catch((e) => { incomplete.add(j.id); console.warn(`zip ${j.id}: ${e.message}`); })));

// ---------- keep the last fully scanned commit ----------
// A listed skill whose update cannot be scanned in full stays on the version that could.
const rollback = new Map<string, any>(); // id -> previous index record
for (const j of zipJobs) {
  const old = prev.get(j.id);
  if (!keepPrevious({ incomplete: incomplete.has(j.id), blocked: blocked.has(j.id), isNew: found.includes(j.entry) }, old)) continue;
  const bytes = await raw(j.repo, `${old.path ? `${old.path}/` : ''}SKILL.md`, old.sha).catch(() => null);
  if (!bytes) continue;
  const text = Buffer.from(bytes).toString('utf8');
  const sets = [incomplete, linked, scripted, open, warned, deps];
  const before = sets.map((s) => (s.has(j.id) ? (s instanceof Map ? s.get(j.id) : true) : undefined));
  sets.forEach((s) => s.delete(j.id));
  rmSync(`public/dl/${j.id}.zip`, { force: true });
  const job = { ...j, path: old.path, text, sha: old.sha, complete: true };
  await buildZip(job).catch(() => incomplete.add(j.id));
  if (incomplete.has(j.id) || blocked.has(j.id)) {
    // the old commit is no better, so publish the new one as scanned
    blocked.delete(j.id);
    sets.forEach((s, i) => {
      s.delete(j.id);
      if (before[i] === undefined) return;
      if (s instanceof Map) s.set(j.id, before[i] as any);
      else s.add(j.id);
    });
    rmSync(`public/dl/${j.id}.zip`, { force: true });
    await buildZip(j).catch(() => incomplete.add(j.id));
    continue;
  }
  rollback.set(j.id, old);
  writeMd(j.id, text);
}

// ---------- safety gate ----------
let osvDown = false; // an OSV outage must not stop the sync: keep what is listed, auto-add nothing
const osv = (pkgs: Pkg[]) => maliciousPackages(pkgs).catch((e) => { console.log(`::warning::OSV check failed: ${e.message}`); osvDown = true; return new Set<string>(); });
const bad = await osv([...deps.values()].flat());
for (const [id, pkgs] of deps) {
  const hit = pkgs.find((p) => bad.has(pkgKey(p)));
  if (hit) blocked.set(id, `uses malicious package ${pkgKey(hit)}`);
}
for (const j of zipJobs) {
  if (blocked.has(j.id)) {
    console.log(`::warning::blocked ${j.id} (${j.repo}) ${blocked.get(j.id)}`);
    rmSync(`src/data/skills/${j.id}.md`, { force: true });
    rmSync(`public/dl/${j.id}.zip`, { force: true });
  } else if ((osvDown || incomplete.has(j.id)) && found.includes(j.entry)) {
    // never auto-add what we could not scan in full; not recorded, so it can be retried
    held.add(j.entry);
    rmSync(`src/data/skills/${j.id}.md`, { force: true });
    rmSync(`public/dl/${j.id}.zip`, { force: true });
  } else continue;
  accepted.delete(j.entry);
  skills.splice(skills.findIndex((x) => x.id === j.id), 1);
}
for (const [id, why] of warned) if (!blocked.has(id)) console.log(`warned ${id}: ${why}`);
console.log(`safety: warned ${warned.size}, blocked ${blocked.size}, held back ${held.size} unscannable, ${incomplete.size} scanned only in part`);

const added = found.filter((e) => accepted.has(e));
if (added.length) appendFileSync('skills.yml', stringify(added.map(({ repo, path, domain }) => ({ repo, path, domain }))));
for (const e of found) if (!accepted.has(e) && !held.has(e)) skip.add(`${e.repo}|${e.path}`.toLowerCase());
writeFileSync(skipPath, JSON.stringify([...skip]));
// held skills stay unnoticed, so they still count as new next time
const retry = new Set([...held].map((e) => hash(`${e.repo}|${e.path}`)));
const noticedNow = mark.filter((h) => !retry.has(h));
if (noticedNow.length) appendFileSync(seenPath, noticedNow.join('\n') + '\n');
console.log(`discovery: added ${added.length}, rejected ${found.length - added.length - held.size}`);

for (const [i, x] of skills.entries()) {
  const old = rollback.get(x.id);
  if (!old) continue;
  const { sha, path, rawUrl, installCmd, description, compatibility, changedAt } = old;
  skills[i] = { ...x, sha, path, rawUrl, installCmd, description, compatibility, changedAt };
}

// when the skill's own folder last changed; `updatedAt` is the whole repo's last push and drives ranking
const stale = skills.filter((x) => {
  const old = prev.get(x.id);
  if (rollback.has(x.id)) return false;
  if (old?.changedAt && old.sha === x.sha) { x.changedAt = old.changedAt; return false; }
  x.changedAt = old?.changedAt ?? null;
  return !!x.sha;
});
for (let i = 0; i < stale.length; i += 10) {
  const batch = stale.slice(i, i + 10);
  // one slow or failed batch keeps the old dates and must not stop the sync
  const res = await fetchRepos(batch.map((x) => ({
    repo: x.repo,
    body: () => `object(expression:"${x.sha}") { ... on Commit { history(first:1${x.path ? `, path:"${x.path}"` : ''}) { nodes { committedDate } } } }`,
  })), 10).catch((e) => { console.warn(`dates: ${e.message.slice(0, 200)}`); return []; });
  batch.forEach((x, j) => { x.changedAt = res[j]?.object?.history?.nodes?.[0]?.committedDate ?? x.changedAt; });
}

skills.sort((a, b) => b.rankScore - a.rankScore);
// partial = our zip lacks some of the skill's files, so the page must not offer it as the folder
writeFileSync(indexPath, JSON.stringify(skills.map((x) => ({ ...x, hasScripts: x.hasScripts || scripted.has(x.id), open: open.has(x.id), warning: warned.get(x.id) ?? null, partial: incomplete.has(x.id) || linked.has(x.id) })), null, 2));

// the repo is public, so keep only the copies we may publish, and drop stale ones
const publishable = new Set(skills.filter((x) => open.has(x.id)).map((x) => x.id));
for (const [dir, ext] of [['src/data/skills', '.md'], ['public/dl', '.zip']])
  for (const f of readdirSync(dir)) if (!publishable.has(f.slice(0, -ext.length))) rmSync(`${dir}/${f}`);
console.log(`licenses: ${publishable.size} copied, ${skills.length - publishable.size} linked only`);

// ---------- mcp ----------
const mcpEntries = z.array(McpEntry).parse(parse(readFileSync('mcp.yml', 'utf8')));
const mcpRepos = await fetchRepos(
  mcpEntries.map((e) => ({
    repo: e.repo,
    body: () => `name description homepageUrl stargazerCount pushedAt isArchived licenseInfo { spdxId } ${TOPIC_FIELD}
      pkg: object(expression:"HEAD:package.json") { ... on Blob { text } }
      py: object(expression:"HEAD:pyproject.toml") { ... on Blob { text } }
      readme: object(expression:"HEAD:README.md") { ... on Blob { text } }`,
  })),
);

// MCP servers are not downloaded, so check what their README says to run and the packages they name
const mcpDeps = mcpRepos.map((r): Pkg[] => {
  const py = r?.py?.text?.match(/^name\s*=\s*["']([\w.-]+)["']/m)?.[1];
  return [
    ...packagesIn('package.json', r?.pkg?.text ?? ''),
    ...packagesIn('README.md', r?.readme?.text ?? ''),
    ...(py ? [{ ecosystem: 'PyPI' as const, name: pypiName(py) }] : []),
  ];
});
mcpEntries.forEach((e, i) => {
  if (e.config && 'command' in e.config) mcpDeps[i].push(...packagesIn('config.sh', `${e.config.command} ${e.config.args.join(' ')}`));
});
const badMcp = await osv(mcpDeps.flat());

const mcp = [];
for (const [i, e] of mcpEntries.entries()) {
  const r = mcpRepos[i];
  if (!r) { console.warn(`skip ${e.repo}: not found`); continue; }
  if (r.isArchived) { console.warn(`skip ${e.repo}: archived`); continue; }
  const hit = mcpDeps[i].find((p) => badMcp.has(pkgKey(p)));
  const why = scanFile(Buffer.from(r.readme?.text ?? '')) ?? (hit && `uses malicious package ${pkgKey(hit)}`);
  if (why) { console.log(`::warning::blocked MCP ${e.repo}: ${why}`); continue; }
  const id = e.repo.replace('/', '--');
  adopt(history, `mcp:${id}`, e.repo);
  const starsDelta7d = delta(e.repo, r.stargazerCount);
  mcp.push({
    id, repo: e.repo, name: e.name ?? r.name, description: e.description ?? r.description ?? '',
    category: e.category, tags: tagsFrom(e.tags, r), stars: r.stargazerCount, starsDelta7d, starsDelta30d: delta(e.repo, r.stargazerCount, 30), updatedAt: r.pushedAt,
    license: r.licenseInfo?.spdxId ?? null, url: `https://github.com/${e.repo}`, config: e.config ?? null,
    homepage: /^https?:\/\//.test(r.homepageUrl ?? '') ? r.homepageUrl : null,
    rankScore: rank(r.stargazerCount, starsDelta7d, r.pushedAt),
  });
}
mcp.sort((a, b) => b.rankScore - a.rankScore);
writeFileSync('src/data/mcp-index.json', JSON.stringify(mcp, null, 2));

pruneHistory(history, today);
writeFileSync(histPath, JSON.stringify(history));
console.log(`wrote ${skills.length}/${skillEntries.length} skills, ${mcp.length}/${mcpEntries.length} mcp`);
