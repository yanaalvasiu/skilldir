import type { Domain } from './domains';

// one sentence per category page, so each has text of its own
export const INTROS: Record<Domain, string> = {
  Design: 'Skills for visual design: interfaces, typography, colour, motion, slides and brand work.',
  Frontend: 'Skills for building web front ends with React, Vue, Astro, CSS and the browser.',
  Backend: 'Skills for servers: APIs, databases, authentication and the code behind them.',
  Mobile: 'Skills for iOS, Android, Swift, Flutter and React Native apps.',
  DevOps: 'Skills for shipping and running software: CI, containers, cloud, git and releases.',
  Data: 'Skills for data work: queries, pipelines, notebooks, charts and machine learning.',
  Agents: 'Skills for working with agents: prompts, memory, subagents, MCP and skill writing.',
  Marketing: 'Skills for SEO, ads, social media, campaigns and growth.',
  Documents: 'Skills for writing and files: documents, PDFs, spreadsheets, articles and fiction.',
  Business: 'Skills for running a business: sales, finance, trading, meetings, hiring and legal work.',
  Coding: 'Skills for writing better code: review, testing, debugging and refactoring.',
  Media: 'Skills for making images, video and audio.',
  Security: 'Skills for security work: audits, threat modelling, pentesting and CTFs.',
  Research: 'Skills for research: searching, reading papers, science and analysis.',
  Automation: 'Skills that automate browsers, workflows and repeated tasks.',
  Other: 'Skills that do not fit one of the other categories yet.',
};
