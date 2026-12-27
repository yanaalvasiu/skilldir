import { test } from 'node:test';
import assert from 'node:assert/strict';
import { search, view, newlyListed, rising, BY, type Item } from '../src/lib/rank';
import { relatedItems } from '../src/lib/related';

const item = (name: string, description = '', extra: Partial<Item> = {}): Item =>
  ({ name, description, cat: 'Coding', tags: [], repo: `o/${name}`, href: `/${name}/`, stars: 1, delta: 0, rank: 0, updatedAt: 0, added: '2026-01-10', ...extra });
const names = (items: Item[]) => items.map((i) => i.name);

test('search needs every word, in any order, and puts name matches first', () => {
  const list = [item('helper', 'review a pull request'), item('pull-request-review'), item('review', 'code')];
  assert.deepEqual(names(search(list, 'request pull')), ['pull-request-review', 'helper']);
  assert.deepEqual(names(search(list, 'review'))[0], 'review');
  assert.deepEqual(search(list, 'review zebra'), []);
  assert.equal(search(list, '  ').length, 3);
});

test('view keeps the chosen sort while searching', () => {
  const list = [item('a-test', '', { stars: 1, rank: 9 }), item('b-test', '', { stars: 5, rank: 1 })];
  assert.deepEqual(names(view(list, 'test', 'stars')), ['b-test', 'a-test']);
  assert.deepEqual(names(view(list, 'test')), ['a-test', 'b-test']);
});

test('newlyListed counts back from the newest date in the data', () => {
  const list = [item('old', '', { added: '2026-01-01' }), item('new', '', { added: '2026-01-10' }), item('edge', '', { added: '2026-01-04' }), item('unknown', '', { added: '' })];
  assert.deepEqual(names(newlyListed(list)), ['new', 'edge']);
});

test('related shares uncommon words within a category', () => {
  const list = [item('pdf-fill', 'fill pdf forms'), item('pdf-merge', 'merge pdf files'), item('git-helper', 'commit changes'), item('pdf-art', 'pdf posters', { cat: 'Design' })];
  assert.deepEqual(names(relatedItems(list).get('/pdf-fill/')!), ['pdf-merge']);
});

test('trending keeps only what grew, and a missing month counts as none', () => {
  const list = [item('week', '', { delta: 5 }), item('month', '', { delta: 0, month: 50 }), item('both', '', { delta: 1, month: 9 })];
  assert.deepEqual(names(rising(list, 'trending')), ['week', 'both']);
  assert.deepEqual(names(rising(list, 'month')), ['month', 'both']);
  assert.deepEqual(names([...list].sort(BY.month)), ['month', 'both', 'week']);
});
