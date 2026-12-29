# skilldir

A ranked directory of agent skills (`SKILL.md`) and MCP servers, refreshed daily.

- **Stack:** Astro (static output), hosted on Cloudflare Pages.
- **Data:** `skills.yml` and `mcp.yml` list the repos. Each sync also adds new skills to `skills.yml` on its own: new `SKILL.md` files in listed repos, plus repos with a skills topic and 100+ stars. Newly published ones are added first (up to 50 a day), the older backlog trickles in at 10 a day, most starred repos first. A listed skill whose update cannot be scanned in full stays on its last fully scanned commit. Set `hide: true` on an entry to remove a skill. `scripts/sync.ts` fetches stars, last-push dates and `SKILL.md` frontmatter from the GitHub API and writes `src/data/*.json`.
- **Ranking:** a "Top" score (stars, 7-day growth, recent pushes), repo stars, 7-day trending, newly listed or recently updated, with at most two skills per repo in each page of 15. Category tabs are ordered by 7-day growth.
- **Pinning:** each sync pins every repo to one commit. That commit is what gets scanned, zipped and installed.
- **Daily update:** `.github/workflows/sync.yml` runs daily at 04:23 UTC and on every push to `main`. It tests, syncs the data, commits it, builds the site and deploys it to Cloudflare Pages. Push runs do not discover new skills.

## Add a skill

[Open an issue](https://github.com/yanaalvasiu/skilldir/issues/new?template=add-skill.yml) with the repository link.

## Develop

```bash
npm ci
npm run dev        # local site
npm test           # scanner and ranking tests
GITHUB_TOKEN=... npm run sync   # refresh data
npm run build      # static output in dist/
```

## Deploy secrets

The workflow needs two GitHub Actions secrets: `CLOUDFLARE_API_TOKEN` (Pages edit) and `CLOUDFLARE_ACCOUNT_ID`.

## License

The site's code is MIT (see `LICENSE`). That does not cover listed skills: each belongs to its author. The sync copies a skill's text and files only when its license clearly allows it, and links to GitHub otherwise. To have a skill removed, open an issue.

## Security notes

- The site is fully static: no server code, database or user input.
- Repo names and skill names from third-party data are validated by regex and schema before use, and all text is escaped by Astro at build time and set with `textContent` in the browser.
- Security headers and a strict CSP are set in `public/_headers`.
- Auto-added skills are not reviewed by a person. Every sync runs a free malware check (`scripts/scan.ts`): block rules over each skill's files (download-and-run tricks, reverse shells, key theft, compiled programs, hidden text) and OSV's malicious-package list for skills and MCP servers. Blocked entries are delisted and show as warnings on the workflow run. Wording common in prompt injection does not block a skill, it adds a warning to its page. It catches known patterns only, so it is not proof of safety.
- Skills run with your agent's permissions. Review a skill before installing it.
