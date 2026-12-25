import { mcpItems } from '../lib/items';
export const GET = () => new Response(JSON.stringify(mcpItems), { headers: { 'Content-Type': 'application/json' } });
