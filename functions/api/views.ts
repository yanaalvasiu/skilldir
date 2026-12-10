// GET  /api/views        -> { "<skill-id>": count, ... }
// POST /api/views?id=ID  -> { id, n }   (increments; only ids that exist in the catalog)
// Stores only a per-skill integer: no IPs, cookies or user data.
import skills from '../../src/data/skills-index.json';

const IDS = new Set(skills.map((s: { id: string }) => s.id));
const json = (body: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(body), { ...init, headers: { 'content-type': 'application/json', ...init.headers } });

export const onRequestGet = async ({ env }: { env: { DB: any } }) => {
  const { results } = await env.DB.prepare('SELECT id, n FROM views').all();
  return json(Object.fromEntries(results.map((r: { id: string; n: number }) => [r.id, r.n])), {
    headers: { 'cache-control': 'public, max-age=60' },
  });
};

export const onRequestPost = async ({ request, env }: { request: Request; env: { DB: any } }) => {
  const id = new URL(request.url).searchParams.get('id') ?? '';
  if (!IDS.has(id)) return json({ error: 'unknown skill' }, { status: 404 });
  const row = await env.DB.prepare(
    'INSERT INTO views (id, n) VALUES (?, 1) ON CONFLICT(id) DO UPDATE SET n = n + 1 RETURNING n',
  ).bind(id).first();
  return json({ id, n: row.n });
};
