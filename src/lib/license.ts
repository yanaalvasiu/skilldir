// May we copy a skill's text and files onto this site? Unclear means no.
const OPEN = new Set([
  'mit', 'mit-0', '0bsd', 'isc', 'unlicense', 'apache-2.0', 'apache 2.0', 'bsd-2-clause', 'bsd-3-clause', 'mpl-2.0', 'epl-2.0',
  'gpl-2.0', 'gpl-3.0', 'lgpl-3.0', 'agpl-3.0', 'cc0-1.0', 'cc-by-4.0', 'cc-by-sa-4.0',
]);
// opening words of the common open licenses, for a LICENSE file inside a skill's own folder
const GRANTS = /Permission is hereby granted, free of charge|Permission to use, copy, modify, and\/or distribute|Apache License\s+Version 2\.0|Redistribution and use in source and binary forms|GNU (AFFERO |LESSER )?GENERAL PUBLIC LICENSE|Mozilla Public License|Creative Commons (Attribution|CC0)|This is free and unencumbered software/i;
const CLOSED = /proprietary|non-?commercial|all rights reserved\.?$|-nc(nd|sa)?\b|mitnc/i;

const listed = (value: string) =>
  value.toLowerCase().replace(/\s*[(.]\s*see [^)]*\)?\.?$/, '').replace(/\s+license$/, '').trim().split(/\s+(?:and|or)\s+/).every((v) => OPEN.has(v));

/** The `license:` line of a SKILL.md, read raw so an odd value cannot reject the skill. */
export const frontLicense = (md: string) =>
  md.match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1].match(/^license:[ \t]*["']?(.*?)["']?[ \t]*$/m)?.[1] || null;

/** The skill folder's own license file wins, then its frontmatter, then the repo's license. */
export function isOpen(repo: string | null, front: string | null, folder: string | null): boolean {
  if (front && CLOSED.test(front)) return false;
  if (folder !== null) return GRANTS.test(folder) && !/non-?commercial/i.test(folder.slice(0, 300));
  if (front) return listed(front);
  return !!repo && listed(repo);
}
