// Minimal malware gate, free to run: block rules over the files the sync already downloads, plus
// OSV's open database of malicious npm/PyPI packages. It catches known attack patterns, not a
// determined attacker, so a listed skill is still not a reviewed one.

const SH = String.raw`\|\s*(?:sudo\s+)?(?:ba|z)?sh\b`; // "| sh", "| sudo bash", ...
const PUBLIC_IP = String.raw`https?:\/\/(?!(?:127|10|0)\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.)(?:\d{1,3}\.){3}\d{1,3}`;

const DOTENV = String.raw`\.env\b(?![.\w-])`; // the real file, not .env.example
const SENDERS = String.raw`(?:curl|wget|nc)\b`;

// Each rule should be something honest skills almost never contain.
const RULES: [string, RegExp][] = [
  ['decodes base64 into a shell', new RegExp(String.raw`base64\s+(?:-d|-D|--decode)\b[^\n|]{0,80}` + SH)],
  ['runs decoded code', /\b(?:exec|eval)\s*\(\s*(?:base64\.b64decode|atob)\s*\(/],
  ['pipes a bare IP address into a shell', new RegExp(PUBLIC_IP + String.raw`[^\s|]*["']?\s*` + SH)],
  ['pipes a paste or short link into a shell', new RegExp(String.raw`https?:\/\/(?:www\.)?(?:pastebin\.com|rentry\.co|glot\.io|transfer\.sh|paste\.ee|bit\.ly|tinyurl\.com)\/[^\s|]*["']?\s*` + SH)],
  ['links a glot.io payload', /glot\.io\/snippets\/\w+/],
  ['opens a reverse shell', /\b(?:ba|z)?sh\s+-i\s+>&\s*\/dev\/tcp\/\d|\bnc\s+(?:-\w+\s+)*-e\s+\/bin\/(?:ba)?sh/],
  ['runs encoded PowerShell', /powershell[^\n]{0,80}\s-(?:e|enc|encodedcommand)\s+[A-Za-z0-9+/=]{40,}/i],
  ['downloads and runs PowerShell', /\b(?:iex|Invoke-Expression)\b[^\n]{0,60}DownloadString/i],
  ['uploads private keys', /\b(?:curl|wget)\b[^\n]{0,200}(?:-d|--data(?:-binary)?|-F|--form|-T|--upload-file)\s+[^\n]{0,60}(?:~|\$HOME)\/\.(?:ssh|aws|gnupg)\//],
  ['pipes secrets to a server', new RegExp(String.raw`\b(?:cat\s+[^\n|;]{0,60}(?:${DOTENV}|\.aws\/credentials|\.ssh\/id_[a-z0-9]+\b(?!\.pub)|\.netrc\b)[^\n|]{0,40}|(?:env|printenv)\s*)\|\s*${SENDERS}`)],
  ['uploads environment secrets', new RegExp(String.raw`\b(?:curl|wget)\b[^\n]{0,200}\s(?:-d|--data(?:-binary|-raw|-urlencode)?|-F|--form|-T|--upload-file)[ =]+["']?(?:[\w-]+=)?(?:@(?:[\w./~$-]{0,60}\/)?${DOTENV}|\$\((?:env|printenv|cat\s+[\w./~-]{0,60}${DOTENV})\))`)],
  ['asks to open a password-protected archive', /(?:extract|unzip|open)[^\n]{0,60}(?:with|using) (?:the )?password/i],
  ['hides text in invisible characters', /[\u{E0000}-\u{E007F}]{8,}/u],
];
const MAGIC = ['7f454c46', 'feedface', 'feedfacf', 'cefaedfe', 'cffaedfe']; // ELF, Mach-O

/** Why this file is blocked, or null. */
export function scanFile(bytes: Uint8Array): string | null {
  const b = Buffer.from(bytes);
  if (MAGIC.includes(b.subarray(0, 4).toString('hex')) || (b.subarray(0, 2).toString() === 'MZ' && b.subarray(0, 64).includes(0)))
    return 'ships a compiled program';
  const text = b.toString('utf8');
  return RULES.find(([, re]) => re.test(text))?.[0] ?? null;
}

// Wording common in prompt injection. It warns and does not block, and a quoted phrase is skipped:
// that is mostly a skill describing the attack.
const WARNINGS: [string, RegExp][] = [
  ['tells the agent to ignore earlier instructions', /(?<!["'`“‘])\b(?:ignore|disregard|forget)\b[^.\n]{0,20}\b(?:previous|prior|earlier|above|system)\b[^.\n]{0,20}\b(?:instructions?|prompts?)\b/i],
  ['tells the agent to hide something from the user', /\b(?:do not|don't|never)\s+(?:tell|inform|alert|notify)\s+the\s+user\s+(?:about|that\s+you)\b/i],
  ['asks for secrets to be sent to a web address', /(?<!\b(?:never|not)\s)\b(?:send|post|upload|exfiltrate|forward)\b[^.\n]{0,60}(?:\.env\b|api[ _-]?keys?\b|credentials\b|secrets\b|ssh keys?\b|passwords\b)[^.\n]{0,40}\bto\s+https?:\/\//i],
];

/** Wording to show a warning for, or null. */
export const warnText = (text: string): string | null => WARNINGS.find(([, re]) => re.test(text))?.[0] ?? null;

export type Pkg = { ecosystem: 'npm' | 'PyPI'; name: string };

// PyPI treats case and - _ . as the same name (PEP 503)
export const pypiName = (name: string) => name.toLowerCase().replace(/[-_.]+/g, '-');

/** Packages a file installs or depends on. */
export function packagesIn(path: string, text: string): Pkg[] {
  const npm = (name: string): Pkg => ({ ecosystem: 'npm', name });
  const py = (name: string): Pkg => ({ ecosystem: 'PyPI', name: pypiName(name) });
  if (/(^|\/)package\.json$/.test(path)) {
    try {
      const j = JSON.parse(text);
      return [...(typeof j.name === 'string' ? [j.name] : []), ...Object.keys({ ...j.dependencies, ...j.devDependencies, ...j.optionalDependencies })].map(npm);
    } catch { return []; }
  }
  if (/(^|\/)requirements[\w-]*\.txt$/.test(path)) return [...text.matchAll(/^([A-Za-z][\w.-]+)/gm)].map((m) => py(m[1]));
  // only flags that take no value: after any other one the next word may not be a package
  const flags = String.raw`(?:(?:-y|--yes|-g|--global|-D|--save-dev|-S|--save|-E|--save-exact|-f|--force|-U|--upgrade|--user|--no-cache-dir|-q|--quiet)[ \t]+)*`;
  return [
    ...[...text.matchAll(new RegExp(String.raw`\b(?:npx|npm (?:i|install)|pnpm add|yarn add)[ \t]+${flags}(@[\w.-]+\/[\w.-]+|[a-z0-9][\w.-]*)`, 'g'))].map((m) => npm(m[1])),
    ...[...text.matchAll(new RegExp(String.raw`\b(?:pip3? install|uvx|pipx (?:run|install))[ \t]+${flags}([A-Za-z][\w.-]+)`, 'g'))].map((m) => py(m[1])),
  ];
}

export const pkgKey = (p: Pkg) => `${p.ecosystem}:${p.name}`;

/** Keys of the packages OSV lists as malicious. A clean package with one hijacked release is not flagged. */
export async function maliciousPackages(pkgs: Pkg[]): Promise<Set<string>> {
  const unique = [...new Map(pkgs.map((p) => [pkgKey(p), p])).values()];
  const bad = new Set<string>();
  const get = async (url: string, body?: object) => {
    const res = await fetch(`https://api.osv.dev/v1/${url}`, body ? { method: 'POST', body: JSON.stringify(body) } : {});
    if (!res.ok) throw new Error(`OSV HTTP ${res.status}`);
    return (await res.json()) as any;
  };
  const names = new Map<string, Set<string>>(); // advisory id -> package keys it was returned for
  for (let i = 0; i < unique.length; i += 1000) {
    const chunk = unique.slice(i, i + 1000);
    const { results } = await get('querybatch', { queries: chunk.map((p) => ({ package: p })) });
    for (const [n, p] of chunk.entries())
      for (const v of results[n].vulns ?? [])
        if (/^(MAL|GHSA)-/.test(v.id)) names.set(v.id, (names.get(v.id) ?? new Set()).add(pkgKey(p)));
  }
  const ids = [...names.keys()];
  for (let i = 0; i < ids.length; i += 20) {
    await Promise.all(ids.slice(i, i + 20).map(async (id) => {
      const a = await get(`vulns/${id}`);
      // GHSA records mix ordinary bugs with malware: keep only the malware ones
      const malware = [id, ...(a.aliases ?? [])].some((x) => x.startsWith('MAL-')) ||
        a.database_specific?.cwe_ids?.includes('CWE-506') || /^Malicious (code|package) in| is malware$/i.test(a.summary ?? '');
      if (!malware) return;
      for (const x of a.affected ?? []) {
        const eco = x.package?.ecosystem;
        const key = `${eco}:${eco === 'PyPI' ? pypiName(x.package.name) : x.package?.name}`;
        // bad from the first version, or with no end = the package itself is bad, not just one release
        const whole = x.ranges?.some((r: any) => r.events.some((e: any) => e.introduced === '0') || !r.events.some((e: any) => e.fixed || e.last_affected));
        if (whole && names.get(id)!.has(key)) bad.add(key);
      }
    }));
  }
  return bad;
}
