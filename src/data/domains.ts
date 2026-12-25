// Single source of truth for categories. `hue` drives each domain's color (oklch hue angle).
export const DOMAINS = {
  Design: 340,
  Frontend: 250,
  Backend: 160,
  Mobile: 295,
  DevOps: 205,
  Data: 85,
  Agents: 25,
  Marketing: 50,
  Documents: 120,
  Business: 100,
  Coding: 140,
  Media: 5,
  Security: 65,
  Research: 320,
  Automation: 185,
  Other: 270,
} as const;
export type Domain = keyof typeof DOMAINS;
export const DOMAIN_NAMES = Object.keys(DOMAINS) as [Domain, ...Domain[]];

// MCP server categories (same shape as DOMAINS).
export const MCP_CATEGORIES = {
  Dev: 250,
  Browser: 205,
  Docs: 85,
  Data: 160,
  Cloud: 230,
  Design: 340,
  Productivity: 50,
  Search: 185,
  Security: 25,
  Other: 270,
} as const;
export type McpCategory = keyof typeof MCP_CATEGORIES;
export const MCP_CATEGORY_NAMES = Object.keys(MCP_CATEGORIES) as [McpCategory, ...McpCategory[]];
