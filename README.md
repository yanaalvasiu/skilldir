# skilldir

A ranked directory of agent skills (`SKILL.md`) and MCP servers, refreshed daily.

- **Stack:** Astro (static output), hosted on Cloudflare Pages.
- **Data:** `skills.yml` and `mcp.yml` list the repos. `scripts/sync.ts` fetches stars, last-push dates and `SKILL.md` frontmatter from the GitHub API and writes `src/data/*.json`.
- **Ranking:** all-time stars, 7-day star growth, or recently updated. Category tabs are ordered by 7-day growth.
- **Daily update:** `.github/workflows/sync.yml` runs at 05:00 UTC. It syncs the data, commits it, builds the site and deploys it to Cloudflare Pages.

## Develop

```bash
npm ci
npm run dev        # local site
GITHUB_TOKEN=... npm run sync   # refresh data
npm run build      # static output in dist/
```

## Deploy secrets

The workflow needs two GitHub Actions secrets: `CLOUDFLARE_API_TOKEN` (Pages edit) and `CLOUDFLARE_ACCOUNT_ID`.

## Security notes

- The site is fully static: no server code, database or user input.
- Repo names and skill names from third-party data are validated by regex and schema before use, and all text is escaped by Astro.
- Security headers and a strict CSP are set in `public/_headers`.
- Skills run with your agent's permissions. Review a skill before installing it.
