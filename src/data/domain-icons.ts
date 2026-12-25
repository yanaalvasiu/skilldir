import Palette from '@lucide/astro/icons/palette';
import Monitor from '@lucide/astro/icons/monitor';
import Server from '@lucide/astro/icons/server';
import Smartphone from '@lucide/astro/icons/smartphone';
import Cloud from '@lucide/astro/icons/cloud';
import Database from '@lucide/astro/icons/database';
import Bot from '@lucide/astro/icons/bot';
import Megaphone from '@lucide/astro/icons/megaphone';
import FileText from '@lucide/astro/icons/file-text';
import FlaskConical from '@lucide/astro/icons/flask-conical';
import Zap from '@lucide/astro/icons/zap';
import Shapes from '@lucide/astro/icons/shapes';
import Code from '@lucide/astro/icons/code';
import Clapperboard from '@lucide/astro/icons/clapperboard';
import Lock from '@lucide/astro/icons/lock';
import Briefcase from '@lucide/astro/icons/briefcase';
import type { Domain } from './domains';

export const ICONS: Record<Domain, any> = {
  Design: Palette, Frontend: Monitor, Backend: Server, Mobile: Smartphone, DevOps: Cloud, Data: Database,
  Agents: Bot, Marketing: Megaphone, Documents: FileText, Research: FlaskConical, Automation: Zap, Other: Shapes,
  Coding: Code, Media: Clapperboard, Security: Lock, Business: Briefcase,
};

import CodeXml from '@lucide/astro/icons/code-xml';
import Globe from '@lucide/astro/icons/globe';
import BookOpen from '@lucide/astro/icons/book-open';
import Search from '@lucide/astro/icons/search';
import ShieldCheck from '@lucide/astro/icons/shield-check';
import type { McpCategory } from './domains';

export const MCP_ICONS: Record<McpCategory, any> = {
  Dev: CodeXml, Browser: Globe, Docs: BookOpen, Data: Database, Cloud: Cloud,
  Design: Palette, Productivity: Zap, Search: Search, Security: ShieldCheck, Other: Shapes,
};
