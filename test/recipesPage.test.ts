// SPDX-License-Identifier: GPL-3.0-or-later
// The recipes' page as it is drawn in the notebook, and the top of a recipe's note.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { type FakeElement, body, document } from './fakePage.ts';
import type { RecipeGroup, RecipeItem } from '../src/notebookRecipes.ts';

// @ts-expect-error: a page's module, plain JavaScript.
const { showRecipes } = await import('../src/settings/static/page/recipespage.js');
// @ts-expect-error: a page's module, plain JavaScript.
const { recipeTop } = await import('../src/settings/static/page/recipeparts.js');
// @ts-expect-error: a page's module, plain JavaScript.
const app = await import('../src/settings/static/page/notebookapp.js');

const place = (globalThis as any).location as { hash: string };
/** What was asked for, and what the service answers. */
let sent: [string, any][];
let answers: Record<string, any>;

beforeEach(() => {
  sent = [];
  answers = { '/api/notebook/filters': { fields: [], values: {}, chosen: { by: {}, sort: '' }, base: null, takesBase: false } };
  place.hash = '';
  globalThis.fetch = (async (url: string, options?: { body: string }) => {
    if (options) sent.push([url, JSON.parse(options.body)]);
    const answer = answers[url.split('?')[0]] ?? { ok: true };
    return new Response(JSON.stringify(answer instanceof Error ? { error: answer.message } : answer), { status: answer instanceof Error ? 400 : 200 });
  }) as typeof fetch;
});

const shell = { turnTo: (_on: string, _colour: string, ...content: any[]) => body.replaceChildren(...content.flat().filter(Boolean)) };
const open = (more: object = {}) => {
  app.setBook({ language: 'en', readOnly: false, dividers: [{ folder: 'Recipes', name: 'Recipes', colour: 3 }], own: [], closed: [], ...more });
  app.setLanguage(app.book.language);
};
const item = (name: string, more: Partial<RecipeItem> = {}): RecipeItem => ({ note: `Recipes/${name}.md`, name, ...more });
async function draw(groups: RecipeGroup[], more: object = {}): Promise<FakeElement> {
  answers['/api/notebook/recipes'] = { groups };
  open(more);
  await showRecipes('Recipes', app.nextTurn(), shell);
  return body;
}

test('by status, with what each one is; one group without a name has no heading', async () => {
  const page = await draw([{ name: 'made', items: [item('Soup', { dish: 'dinner', time: '40 min', rating: 3 })] }, { name: '', items: [item('Tea')] }]);
  assert.deepEqual(page.all('h2').map((h) => h.textContent), ['made 1', `${app.w.noStatus} 1`]);
  assert.ok(page.all('li')[0].textContent.includes('Soupdinner · 40 min★★★'));
  assert.equal((await draw([{ name: '', items: [item('Tea')] }])).all('h2').length, 0);
  assert.ok((await draw([])).textContent.includes(app.w.emptyRecipes));
});

test('the filters leave out the rest, and a long group shows its first ones', async () => {
  const items = Array.from({ length: 30 }, (_, i) => item(`Dish ${i}`));
  answers['/api/notebook/filters'] = { fields: [{ name: 'vegan', kind: 'check' }], values: { 'Recipes/Dish 3.md': { vegan: 'true' } }, chosen: { by: {}, sort: '' }, base: null, takesBase: false };
  const page = await draw([{ name: 'made', items }]);
  assert.equal(page.all('li').length, 24);
  await page.saying('button', app.w.showAll(30)).happens('click');
  assert.equal(page.all('li').length, 30);
  assert.equal(document.activeElement, page.all('li')[24].querySelector('a'));
  const vegan = page.all('select').find((x) => x.getAttribute('aria-label') === 'vegan')!;
  vegan.value = 'true';
  await vegan.happens('change');
  assert.deepEqual(page.all('.title').map((x) => x.textContent), ['Dish 3']);
});

test('a new one opens; one already there or not read says so here; an error stays to be tried again', async () => {
  const page = await draw([]);
  await page.saying('button', app.w.newRecipe).happens('click');
  const form = page.querySelector('form')!;
  const said = form.querySelector('input')!;
  const add = async (text: string, answer: unknown) => {
    said.value = text;
    answers['/api/notebook/add-recipe'] = answer;
    await form.happens('submit');
  };
  await form.happens('submit');
  assert.deepEqual(sent, [], 'nothing was written');
  await add('https://example.com/pie', new Error('Try again.'));
  assert.ok(page.textContent.includes('Try again.'));
  assert.equal(said.value, 'https://example.com/pie');
  await add('https://example.com/pie', { note: 'Recipes/Pie.md', there: true });
  assert.ok(page.textContent.includes(app.w.recipeThere));
  await add('https://example.com/bun', { note: 'Recipes/Bun.md', read: false });
  assert.ok(page.textContent.includes(app.w.recipeNotRead));
  assert.equal(page.saying('a', 'Bun').getAttribute('href'), `#/note/${encodeURIComponent('Recipes/Bun.md')}`);
  assert.equal(place.hash, '');
  await add('Stew', { note: 'Recipes/Stew.md' });
  assert.deepEqual(sent.at(-1), ['/api/notebook/add-recipe', { folder: 'Recipes', said: 'Stew' }]);
  assert.equal(place.hash, `#/note/${encodeURIComponent('Recipes/Stew.md')}`);
  assert.equal((await draw([], { readOnly: true })).querySelector('form'), null);
});

test("the top of a recipe's note: its picture, where it's from and the way to cook it, drawn again only when they change", () => {
  open();
  const top = recipeTop('Recipes/Pie.md');
  top.show('Only words.');
  assert.equal(top.dom.hidden, true);
  const text = '---\nsource: https://www.example.com/pie\ncover: "[[Pie.png|100]]"\n---\n## Ingredients\n- 1 egg\n';
  top.show(text);
  const img = top.dom.querySelector('img');
  assert.equal(img.getAttribute('src'), `/api/notebook/note-image?note=${encodeURIComponent('Recipes/Pie.md')}&name=Pie.png`);
  assert.equal(top.dom.saying('a', 'example.com').getAttribute('href'), 'https://www.example.com/pie');
  assert.equal(top.dom.saying('a', app.w.cook).getAttribute('href'), `#/cook/${encodeURIComponent('Recipes/Pie.md')}`);
  top.show(`${text}- 2 apples\n`);
  assert.equal(top.dom.querySelector('img'), img);
});

test("the days it was cooked, the latest first, unless the note lists them itself", async () => {
  open();
  const top = recipeTop('Recipes/Pie.md');
  top.show('Only words.');
  answers['/api/notebook/cooked'] = Array.from({ length: 8 }, (_, i) => ({ date: `2026-12-${20 - i}`, note: `Daily/2026-12-${20 - i}.md` }));
  await top.refresh();
  assert.equal(top.dom.hidden, false);
  assert.ok(top.dom.textContent.includes(app.w.cookedOn(8)) && top.dom.textContent.includes(app.w.cookedMore(2)));
  assert.equal(top.dom.all('a').length, 6);
  assert.equal(top.dom.all('a')[0].getAttribute('href'), `#/note/${encodeURIComponent('Daily/2026-12-20.md')}`);
  top.show('```dataview\nWHERE contains(cooking, this.file.link)\n```');
  assert.equal(top.dom.hidden, true);
});
