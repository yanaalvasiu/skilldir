import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adopt, classify, copyKey, isScript, pruneHistory, isAlive, tooBig, pickBacklog, keepPrevious, tagsFrom } from './lib';
import { langOf, spread, markHot, order, topScore, BY, type Item } from '../src/lib/rank';

test('classify needs a clear winner', () => {
  assert.equal(classify('code-review', 'Review a pull request'), 'Coding');
  assert.equal(classify('blender-clothing', 'Make clothing follow a character'), 'Media');
  assert.equal(classify('ctf-pwn', 'Binary exploitation techniques'), 'Security');
  assert.equal(classify('trader-budget', 'Sizes every position to your budget'), 'Business');
  assert.equal(classify('story-cover', '小说封面生成与写作'), 'Documents');
  assert.equal(classify('discernment-nudge', 'Offers a gentle nudge'), 'Other');
});

test('"skill" and "claude" count in a name, not in a description', () => {
  assert.equal(classify('helper', 'A Claude Code skill. Use this skill with Codex.'), 'Other');
  assert.equal(classify('skill-creator', 'Make new ones'), 'Agents');
});

test('copyKey ignores case and spacing but not the name', () => {
  assert.equal(copyKey('pdf', 'Read  PDF files\n'), copyKey('pdf', 'read pdf files'));
  assert.notEqual(copyKey('pdf', 'x'), copyKey('docx', 'x'));
});

test('langOf judges how a description opens', () => {
  assert.equal(langOf('给一个主题，产出一条黑底 MG 风格的科普讲解视频（中文或英文；Remotion 代码动画）'), 'zh');
  assert.equal(langOf('AI가 쓴 한글 텍스트를 자연스럽게 윤문하는 진입 명령'), 'ko');
  assert.equal(langOf('AIが生成した日本語を推敲するスキル'), 'ja');
  assert.equal(langOf('UI design skill for Claude Code, Cursor, Codex and AI coding agents: design and refine. 中文界面设计'), undefined);
});

test('isScript reads the extension and the executable bit', () => {
  assert.ok(isScript({ path: 'x/run.sh', mode: '100644' }));
  assert.ok(isScript({ path: 'x/tool', mode: '100755' }));
  assert.ok(!isScript({ path: 'x/SKILL.md', mode: '100644' }));
});

test('pruneHistory keeps what the 30-day delta needs', () => {
  const h: Record<string, Record<string, number>> = { a: { '2026-01-01': 1, '2026-01-20': 2, '2026-01-27': 3 }, gone: { '2026-01-01': 1 } };
  pruneHistory(h, '2026-02-10');
  assert.deepEqual(h, { a: { '2026-01-20': 2, '2026-01-27': 3 } });
});

const item = (repo: string, stars: number, delta = 0): Item =>
  ({ name: `${repo}${stars}`, description: '', cat: 'Other', tags: [], repo, href: '', stars, delta, rank: stars, updatedAt: 0, added: '' });

test('spread allows two rows per repo on each page and loses nothing', () => {
  const list = [...[9, 8, 7, 6, 5].map((n) => item('big', n)), item('a', 4), item('b', 3)];
  assert.deepEqual(spread(list, 4).map((i) => i.name), ['big9', 'big8', 'a4', 'b3', 'big7', 'big6', 'big5']);
  assert.deepEqual(order([item('a', 1), item('b', 2)]).map((i) => i.repo), ['b', 'a']);
});

test('markHot flames only the fastest growing repos', () => {
  const list = Array.from({ length: 20 }, (_, i) => item(`r${i}`, 1, i));
  assert.deepEqual(markHot(list).filter((i) => i.hot).map((i) => i.repo), ['r19']);
});

test('adopt folds old keys into one history per repo', () => {
  const h: Record<string, Record<string, number>> = { 'o--a': { d1: 1 }, 'o/r': { d2: 2 } };
  adopt(h, 'o--a', 'o/r');
  adopt(h, 'missing', 'o/r');
  assert.deepEqual(h, { 'o/r': { d1: 1, d2: 2 } });
});

test('total stars outweigh one busy week, and trending is relative to size', () => {
  assert.ok(topScore(500_000, 100, 1) > topScore(2_000, 1_000, 1));
  assert.ok(topScore(10_000, 0, 1, 1) > topScore(10_000, 0, 1, 20));
  assert.deepEqual([item('giant', 500_000, 900), item('rising', 500, 300)].sort(BY.trending).map((i) => i.repo), ['rising', 'giant']);
});

test('a moved skill no longer counts as alive', () => {
  const tree = [{ type: 'blob', mode: '100644', path: 'new/x/SKILL.md', size: 1 }];
  assert.equal(isAlive(tree, 'old/x'), false);
  assert.equal(isAlive(tree, 'new/x'), true);
  assert.equal(isAlive(null, 'old/x'), true);
});

test('backlog is best-first, one per repo, without oversized skills', () => {
  const picked = pickBacklog([{ repo: 'a/a' }, { repo: 'b/b' }, { repo: 'b/b' }], (r) => (r === 'b/b' ? 2 : 1));
  assert.deepEqual(picked.map((e) => e.repo), ['b/b', 'a/a']);
  const tree = [{ type: 'blob', mode: '100644', path: 's/big.bin', size: 11 }];
  assert.equal(tooBig(tree, 's', { files: 5, file: 10, total: 100 }), true);
  assert.equal(tooBig(tree, 'other', { files: 5, file: 10, total: 100 }), false);
});

test('only an unscannable update of a clean listed skill is rolled back', () => {
  const now = { incomplete: true, blocked: false, isNew: false }, old = { partial: false, sha: 'abc' };
  assert.equal(keepPrevious(now, old), true);
  assert.equal(keepPrevious({ ...now, blocked: true }, old), false);
  assert.equal(keepPrevious(now, { ...old, partial: true }), false);
  assert.equal(keepPrevious(now, undefined), false);
});

test('tags come from topics unless written by hand', () => {
  const repo = { repositoryTopics: { nodes: [{ topic: { name: 'claude-code' } }, { topic: { name: 'pdf' } }] } };
  assert.deepEqual(tagsFrom([], repo), ['pdf']);
  assert.deepEqual(tagsFrom(['mine'], repo), ['mine']);
});
