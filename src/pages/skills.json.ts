import { skillItems } from '../lib/items';
export const GET = () => new Response(JSON.stringify(skillItems), { headers: { 'Content-Type': 'application/json' } });
