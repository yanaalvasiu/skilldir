// Pure helpers for the sync, kept apart so they can be tested without running it.
import type { Domain } from '../src/data/domains';

// Stems, matched at the start of a word. A skill needs two points (one in its name counts double)
// and one clear winner, so a weak guess stays in Other.
const KEYWORDS: Partial<Record<Domain, string>> = {
  Security: 'secur|vulnerab|exploit|offensive|attack|pentest|malware|threat|ctf|owasp|xss|forensic|smart contract',
  Coding: 'code\\b|coding|refactor|debug|bug|test|lint|commit|pull request|prs?\\b|repositor|git\\b|github|gitlab|codebase|compiler|typescript|python',
  Media: 'video|audio|music|animat|film|podcast|subtitle|render|game|blender|3d\\b|sprite|image|photo|short drama',
  Design: 'design|typograph|logo|brand|figma|ui\\b|ux\\b|visual|layout|illustrat|slides?\\b|presentation',
  Frontend: 'frontend|front-end|react|vue\\b|svelte|css|tailwind|html|browser|web ?page|landing page|accessibility',
  Backend: 'backend|back-end|api\\b|apis\\b|server|graphql|webhook|microservice|authentication',
  Mobile: 'ios\\b|android|swift|flutter|react native|mobile|app store|iphone',
  DevOps: 'devops|deploy|kubernetes|k8s|docker|terraform|ci\\/cd|infrastructure|aws\\b|azure|cloud|monitoring|incident',
  Data: 'data\\b|dataset|sql\\b|database|analytics|spreadsheet|etl|warehouse|parquet|excel',
  Marketing: 'marketing|seo\\b|linkedin|social media|campaign|ads?\\b|audience|backlink|keyword|pricing|outreach|competitor',
  Business: 'business|founder|startup|sales|financ|invoice|trading|trader|stock|budget|crm\\b|legal|contract review|meeting|hiring|investor|revenue|product manag|okrs?\\b',
  Documents: 'document|docx?\\b|pdf|markdown|writing|write\\b|prose|article|blog|paper|novel|obsidian|wiki|notes?\\b|humaniz',
  Research: 'research|analysis|literature|scientific|clinical|protein|molecul|experiment|hypothes|investigat',
  Automation: 'automat|workflow|schedule|calendar|email|inbox|cron|pipeline',
  Agents: 'agents?\\b|subagent|prompt|llm|memory|context|mcp',
};
// Every description says "skill" or "for Claude Code", so these only mean something in a name
const NAME_ONLY: Partial<Record<Domain, string>> = { Agents: 'skills?\\b|claude|codex' };
// Chinese has no word boundaries, so these are matched anywhere
const CHINESE: Partial<Record<Domain, string>> = {
  Coding: '代码|编程|调试', Media: '视频|短剧|漫剧|图像|图片|动画|音频|配音', Documents: '小说|文章|写作|文档|网文|论文',
  Business: '商业|股票|交易|创业', Research: '研究|调研', Design: '设计|排版|封面',
};
const RULES = Object.entries(KEYWORDS).map(([d, k]) => {
  const chinese = CHINESE[d as Domain];
  const re = (words: string) => new RegExp(`\\b(?:${words})${chinese ? `|${chinese}` : ''}`, 'gi');
  const extra = NAME_ONLY[d as Domain];
  return [d as Domain, re(extra ? `${k}|${extra}` : k), re(k)] as const;
});

export function classify(name: string, description: string): Domain {
  const hits = (re: RegExp, s: string) => new Set([...s.matchAll(re)].map((m) => m[0].toLowerCase())).size;
  const scores = RULES.map(([d, inName, inText]) => [d, hits(inName, name) * 2 + hits(inText, description)] as const).sort((a, b) => b[1] - a[1]);
  const [best, second] = scores;
  return best[1] >= 2 && best[1] > second[1] ? best[0] : 'Other';
}

/** Two skills with the same name and description are one skill copied. */
export const copyKey = (name: string, description: string) => `${name}\n${description.toLowerCase().replace(/\s+/g, ' ').trim()}`;

/** Does this git tree entry look like something that runs? */
export const isScript = (t: { path: string; mode: string }) =>
  t.mode === '100755' || /\.(sh|bash|zsh|py|rb|pl|js|mjs|cjs|ts|ps1|bat|cmd)$/i.test(t.path);

/** Moves an old history key onto a repo key. Stars belong to the repo, so siblings share one history. */
export function adopt(history: Record<string, Record<string, number>>, from: string, repo: string) {
  if (!history[from]) return;
  history[repo] = { ...history[from], ...history[repo] };
  delete history[from];
}

/** Drops star snapshots older than `days`; the 30-day delta never needs more. */
export function pruneHistory(history: Record<string, Record<string, number>>, today: string, days = 35) {
  const oldest = new Date(Date.parse(today) - days * 864e5).toISOString().slice(0, 10);
  for (const [id, h] of Object.entries(history)) {
    for (const d in h) if (d < oldest) delete h[d];
    if (!Object.keys(h).length) delete history[id];
  }
}

type Blob = { path: string; type: string; mode: string; size?: number };

/** Is the SKILL.md still there? An unreadable tree (null) counts as yes. */
export const isAlive = (tree: Blob[] | null, path: string) =>
  !tree || tree.some((t) => t.path === (path ? `${path}/SKILL.md` : 'SKILL.md'));

/** Would the zip step have to skip files, so the skill could never be scanned in full? */
export function tooBig(tree: Blob[], path: string, caps: { files: number; file: number; total: number }) {
  const prefix = path ? `${path}/` : '';
  const folder = tree.filter((t) => t.type === 'blob' && t.mode !== '120000' && t.path.startsWith(prefix));
  return folder.length > caps.files || folder.some((t) => t.size! > caps.file) || folder.reduce((n, t) => n + t.size!, 0) > caps.total;
}

/** Most starred repos first, one skill per repo so no repo fills the day. */
export function pickBacklog<T extends { repo: string }>(list: T[], stars: (repo: string) => number): T[] {
  const taken = new Set<string>();
  return [...list].sort((a, b) => stars(b.repo) - stars(a.repo)).filter((e) => !taken.has(e.repo) && !!taken.add(e.repo));
}

/** Should a listed skill stay on its last fully scanned commit? */
export const keepPrevious = (now: { incomplete: boolean; blocked: boolean; isNew: boolean }, old?: { partial?: boolean; sha?: string | null }) =>
  now.incomplete && !now.blocked && !now.isNew && old?.partial === false && !!old.sha;

// topics nearly every listed repo has say nothing about it
const GENERIC = /^(ai|llm|agents?|ai-agents?|agent-?skills?|skills?|claude|claude-(ai|code|skills?|code-skills?)|codex(-skills)?|cursor|anthropic|openai|mcp|mcp-servers?|model-context-protocol|hacktoberfest)$/;

/** Hand-written tags win; otherwise the repo's GitHub topics. */
export const tagsFrom = (own: string[], repo: { repositoryTopics?: { nodes: { topic: { name: string } }[] } }) =>
  own.length ? own : (repo.repositoryTopics?.nodes ?? []).map((n) => n.topic.name).filter((t) => !GENERIC.test(t)).slice(0, 5);
