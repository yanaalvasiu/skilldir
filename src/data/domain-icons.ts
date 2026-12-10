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
import type { Domain } from './domains';

export const ICONS: Record<Domain, any> = {
  Design: Palette, Frontend: Monitor, Backend: Server, Mobile: Smartphone, DevOps: Cloud, Data: Database,
  Agents: Bot, Marketing: Megaphone, Documents: FileText, Research: FlaskConical, Automation: Zap, Other: Shapes,
};
