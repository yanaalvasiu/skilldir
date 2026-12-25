import skills from '../data/skills-index.json';
import mcp from '../data/mcp-index.json';
import { markHot } from './rank';

export const skillItems = markHot(skills.map((s) => ({
  name: s.name, description: s.description, cat: s.domain, tags: s.tags, repo: s.repo, href: `/skills/${s.id}/`,
  stars: s.stars, delta: s.starsDelta7d, rank: s.rankScore, updatedAt: Date.parse(s.updatedAt),
})));

export const mcpItems = markHot(mcp.map((s) => ({
  name: s.name, description: s.description, cat: s.category, tags: s.tags as string[], repo: s.repo, href: `/mcp/${s.id}/`,
  stars: s.stars, delta: s.starsDelta7d, rank: s.rankScore, updatedAt: Date.parse(s.updatedAt),
})));
