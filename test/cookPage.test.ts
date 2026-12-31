// SPDX-License-Identifier: GPL-3.0-or-later
// The page to cook from: its amounts, the shopping, the steps, and the screen that stays on.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { type FakeElement, body } from './fakePage.ts';

// @ts-expect-error: a page's module, plain JavaScript.
const { letSleep, showCook } = await import('../src/settings/static/page/cookpage.js');
// @ts-expect-error: a page's module, plain JavaScript.
const app = await import('../src/settings/static/page/notebookapp.js');

/** What was asked for, and what the service answers. */
let sent: [string, any][];
let answers: Record<string, any>;

beforeEach(() => {
  sent = [];
  answers = { '/api/notebook/shopping': { lists: [{ key: 'home', name: 'Home' }, { key: 'shop', name: 'Groceries' }], last: 'shop' } };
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

const PIE = '---\nserves: 4 people\ntime: 20 min\n---\n## Ingredients\n- [x] 250 g flour\n- 2 eggs\n### Top\n- 1.5 l milk\n\n## Steps\n1. Mix.\n2. Rest.\n### Serve\n1. Cut.\n';
async function cook(text: string | null, more: object = {}): Promise<FakeElement> {
  answers['/api/notebook/note'] = { text };
  open(more);
  await showCook('Recipes/Pie.md', app.nextTurn(), shell);
  return body;
}
const ticks = (page: FakeElement) => page.all('label').map((l) => l.textContent);
const labelled = (page: FakeElement, tag: string, name: string) => page.all(tag).find((x) => x.getAttribute('aria-label') === name)!;
const send = (page: FakeElement) => page.querySelector('.shopping')!.querySelector('button')!;

test('for more people, each amount changes; what is no number of people changes nothing', async () => {
  const page = await cook(PIE);
  assert.deepEqual(ticks(page), ['250 g flour', '2 eggs', '1.5 l milk']);
  const more = labelled(page, 'button', app.w.moreOf);
  for (let i = 0; i < 4; i++) await more.happens('click');
  assert.deepEqual(ticks(page), ['500 g flour', '4 eggs', '3 l milk']);
  const many = labelled(page, 'input', app.w.servesHow);
  assert.equal(many.value, '8');
  many.value = '';
  await many.happens('input');
  assert.deepEqual(ticks(page), ['500 g flour', '4 eggs', '3 l milk']);
  assert.equal(page.saying('p', app.w.amountsOnly).hidden, false);
  many.value = '1';
  await labelled(page, 'button', app.w.fewer).happens('click');
  assert.equal(many.value, '1');
  assert.deepEqual(ticks(await cook(PIE, { language: 'pt' }))[2], '1.5 l milk');
});

test('a recipe that does not say how many it serves is made so many times', async () => {
  const page = await cook('## Ingredients\n- 1 kg carrots\n');
  const much = labelled(page, 'select', app.w.howMuch);
  assert.equal(much.value, '1');
  much.value = '0.5';
  await much.happens('change');
  assert.deepEqual(ticks(page), ['0.5 kg carrots']);
});

test('what is not ticked goes to the shopping, as many as it says; an error says why', async () => {
  const page = await cook(PIE);
  assert.equal(send(page).textContent, app.w.sendMissing(2));
  await labelled(page, 'button', app.w.moreOf).happens('click');
  const eggs = page.all('input').filter((x) => x.getAttribute('type') === 'checkbox')[1];
  eggs.checked = true;
  await eggs.happens('change');
  assert.equal(send(page).textContent, app.w.sendMissing(1));
  answers['/api/notebook/shop'] = { added: 1, there: 0 };
  await send(page).happens('click');
  assert.deepEqual(sent, [['/api/notebook/shop', { list: 'shop', items: ['1.88 l milk'] }]]);
  assert.ok(page.textContent.includes(app.w.shopped(1, 0, 'Groceries')));
  answers['/api/notebook/shop'] = new Error('Try again.');
  await send(page).happens('click');
  assert.ok(page.textContent.includes('Try again.'));
  assert.equal(send(page).disabled, false);
  assert.equal((await cook(PIE, { readOnly: true })).querySelector('.shopping'), null);
});

test('the steps are counted in each part and crossed out with a click; a recipe without any says so', async () => {
  const page = await cook(PIE);
  assert.deepEqual(page.all('.n').map((x) => x.textContent), ['1', '2', '1']);
  const step = page.querySelector('.step')!;
  await step.happens('click');
  assert.equal(step.getAttribute('aria-pressed'), 'true');
  await step.happens('click');
  assert.equal(step.getAttribute('aria-pressed'), 'false');
  assert.ok((await cook('Hot water.')).textContent.includes(app.w.nothingToCook));
  await assert.rejects(cook(null), { message: app.w.notThere });
});

test('that it was cooked goes to today, once; an error can be tried again', async () => {
  const page = await cook(PIE);
  const button = page.saying('button', app.w.cookedThis);
  answers['/api/notebook/media'] = new Error('Try again.');
  await button.happens('click');
  assert.ok(page.textContent.includes('Try again.'));
  assert.equal(button.disabled, false);
  answers['/api/notebook/media'] = { note: 'Recipes/Pie.md', made: false };
  await button.happens('click');
  assert.deepEqual(sent.at(-1), ['/api/notebook/media', { kind: 'recipe', title: 'Pie', note: 'Recipes/Pie.md' }]);
  assert.ok(page.textContent.includes(app.w.cookedToday));
  assert.equal(button.disabled, true);
  assert.ok(!(await cook(PIE, { readOnly: true })).textContent.includes(app.w.cookedThis));
});

test('the screen stays on until the page is left, also when it was left before that began', async (t) => {
  let on = 0;
  let given = () => {};
  Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async () => {
    await new Promise<void>((r) => { given = r; });
    on++;
    return { release: async () => void on-- };
  } } });
  t.after(() => { delete (navigator as any).wakeLock; });
  const begin = async () => {
    const done = cook(PIE);
    await new Promise((r) => setTimeout(r, 20));
    return done;
  };
  let shown = begin();
  await new Promise((r) => setTimeout(r, 40));
  given();
  await shown;
  assert.equal(on, 1);
  letSleep();
  assert.equal(on, 0);
  shown = begin();
  await new Promise((r) => setTimeout(r, 40));
  letSleep();
  app.nextTurn();
  given();
  await shown;
  assert.equal(on, 0);
});
