// SPDX-License-Identifier: GPL-3.0-or-later
// The filters above a section's notes: what they leave, and what is kept of them.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { document, type FakeElement } from './fakePage.ts';
import type { Filters } from '../src/notebookFilters.ts';

// @ts-expect-error: a page's module, plain JavaScript.
const { chaptersLeft, filterBar } = await import('../src/settings/static/page/filterbar.js');
// @ts-expect-error: a page's module, plain JavaScript.
const app = await import('../src/settings/static/page/notebookapp.js');

let sent: [string, any][];
let answer: unknown;
beforeEach(() => {
  sent = [];
  answer = { ok: true };
  globalThis.fetch = (async (url: string, options: { body: string }) => {
    sent.push([url, JSON.parse(options.body)]);
    return new Response(JSON.stringify(answer instanceof Error ? { error: answer.message } : answer), { status: answer instanceof Error ? 400 : 200 });
  }) as typeof fetch;
  app.setBook({ language: 'en', readOnly: false, vaultName: 'Example', dividers: [], own: [], closed: [] });
});

const notes = ['Soup', 'Tea', 'Cake'].map((name) => ({ note: `${name}.md`, name }));
const filters = (more: Partial<Filters> = {}): Filters => ({
  fields: [{ name: 'dish', kind: 'choice', options: ['dinner', 'drink'] }, { name: 'vegan', kind: 'check' }, { name: 'rating', kind: 'stars' }, { name: 'season', kind: 'choice', options: ['summer', 'winter'] }, { name: 'made', kind: 'date' }],
  values: { 'Soup.md': { dish: 'dinner', rating: '3', season: 'winter' }, 'Tea.md': { dish: 'drink', rating: '5', season: 'winter' }, 'Cake.md': { rating: '4' } },
  chosen: { by: {}, sort: '' }, base: null, takesBase: false, ...more,
});
const pick = (dom: FakeElement, name: string) => dom.all('select').find((x) => x.getAttribute('aria-label') === name)!;
const names = (bar: any) => bar.see(notes).map((n: { name: string }) => n.name);

test('what is chosen leaves some notes, in the order asked for, and is kept', async () => {
  let changes = 0;
  const bar = filterBar('Recipes', filters(), () => changes++);
  assert.deepEqual([names(bar), bar.on()], [['Soup', 'Tea', 'Cake'], false]);
  pick(bar.dom, 'rating').value = '4';
  await pick(bar.dom, 'rating').happens('change');
  pick(bar.dom, app.w.order).value = 'by:rating';
  await pick(bar.dom, app.w.order).happens('change');
  assert.deepEqual([names(bar), bar.on(), changes], [['Tea', 'Cake'], true, 2]);
  assert.deepEqual(sent.at(-1), ['/api/notebook/filters', { folder: 'Recipes', by: { rating: '4' }, sort: 'by:rating' }]);
  await bar.dom.saying('button', app.w.clearFilters).happens('click');
  assert.deepEqual(names(bar), ['Tea', 'Cake', 'Soup'], 'the order stays');
  assert.equal(document.activeElement, pick(bar.dom, 'dish'));
});

test('three are in sight and the rest wait, unless one of them is on', async () => {
  const bar = filterBar('Recipes', filters(), () => {});
  assert.equal(pick(bar.dom, 'season').hidden, true);
  await bar.dom.saying('button', app.w.moreFilters).happens('click');
  assert.equal(pick(bar.dom, 'season').hidden, false);
  const on = filterBar('Recipes', filters({ chosen: { by: { season: 'winter' }, sort: 'by:gone' } }), () => {});
  assert.equal(pick(on.dom, 'season').hidden, false);
  assert.equal(pick(on.dom, 'season').value, 'winter');
});

test('a value no note has any more is as if nothing was chosen, and a list without fields has no bar', () => {
  const bar = filterBar('Recipes', filters({ chosen: { by: { dish: 'starter' }, sort: '' } }), () => {});
  assert.deepEqual([names(bar).length, bar.on()], [3, false]);
  assert.equal(filterBar('Recipes', filters({ fields: [] }), () => {}).dom, null);
});

test('groups with none left are not there, and the bar says how many notes are', () => {
  const bar = filterBar('Recipes', filters({ chosen: { by: { dish: 'dinner' }, sort: '' } }), () => {});
  const groups = [{ name: 'a', items: [notes[0], notes[2]] }, { name: 'b', items: [notes[1]] }];
  assert.deepEqual(chaptersLeft(groups, bar, 'items'), [{ name: 'a', items: [notes[0]] }]);
  assert.equal(bar.dom.querySelector('.count')!.textContent, app.w.notesLeft(1));
});

test('its Base in Obsidian is made at a click, and then opens; an error says why', async () => {
  const bar = filterBar('Recipes', filters({ takesBase: true }), () => {});
  answer = new Error('Try again.');
  await bar.dom.saying('button', app.w.makeBase).happens('click');
  assert.ok(bar.dom.textContent.includes('Try again.'));
  answer = { base: 'Recipes/Recipes.base' };
  await bar.dom.saying('button', app.w.makeBase).happens('click');
  assert.equal(bar.dom.saying('a', app.w.openBase).getAttribute('href'), 'obsidian://open?vault=Example&file=Recipes%2FRecipes.base');
});
