// SPDX-License-Identifier: GPL-3.0-or-later
// A habit that is a text as it is drawn: a field while it's empty, a card once it's filled in.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { type FakeElement, body, document } from './fakePage.ts';

// @ts-expect-error: a page's module, plain JavaScript.
const { habitField, habitPart } = await import('../src/settings/static/page/habitparts.js');
// @ts-expect-error: a page's module, plain JavaScript.
const app = await import('../src/settings/static/page/notebookapp.js');

const FEHU = { name: 'Fehu', note: 'Path/Runes/Fehu.md', mark: 'ᚠ', link: '[[Fehu]]' };
const habit = (typed = '', more: object = {}) => ({ name: 'Rune', property: 'rune', input: 'text', typed, streak: 0, weeks: false, ...more });
let changes: unknown[][];
beforeEach(() => { changes = []; });
function draw(h: object, more: object = {}, choices: object = { rune: [FEHU] }): FakeElement {
  app.setBook({ language: 'en', readOnly: false, dividers: [{ folder: 'Path', name: 'Path', colour: 4 }], own: [], closed: [], ...more });
  body.replaceChildren(habitField(h, (...said: unknown[]) => changes.push(said.slice(0, 2)), choices));
  return body;
}

test('empty, a field with the notes to choose from; "Save" is there once something is written', async () => {
  const page = draw(habit('', { streak: 3 }));
  const field = page.querySelector('input')!;
  const save = page.saying('button', app.w.save);
  assert.deepEqual([field.getAttribute('list'), page.querySelector('datalist')!.id, save.hidden], ['choices-rune', 'choices-rune', true]);
  assert.ok(page.textContent.includes('🔥 3'));
  field.value = 'Fehu';
  await field.happens('input');
  assert.equal(save.hidden, false);
  await field.happens('change');
  assert.deepEqual(changes, [['habit', { property: 'rune', value: 'Fehu' }]]);
  field.value = ' ';
  await field.happens('change');
  assert.equal(changes.length, 1, 'nothing changed');
  assert.equal(draw(habit(), {}, {}).querySelector('datalist'), null);
});

test('filled in, a card with the sign and the name; "Change" opens the field, and Cancel or Escape puts it back', async () => {
  const w = app.w;
  const page = draw(habit('[[Fehu]]', { card: { title: 'ᚠ Fehu', summary: 'Cattle.', uri: 'obsidian://open?vault=x&file=Path%2FRunes%2FFehu' } }));
  const card = page.querySelector('.told')!;
  assert.deepEqual([card.querySelector('.sign')!.textContent, card.querySelector('.title')!.textContent, card.querySelector('p')!.textContent], ['ᚠ', 'Fehu', 'Cattle.']);
  assert.equal(card.querySelector('.title')!.getAttribute('href'), `#/note/${encodeURIComponent(FEHU.note)}`);
  for (const leave of ['cancel', 'escape']) {
    await page.saying('button', w.changeIt).happens('click');
    const field = page.querySelector('input')!;
    assert.deepEqual([field.value, document.activeElement, page.saying('button', w.save).hidden, page.querySelector('.told')], ['Fehu', field, false, null]);
    await field.happens('change');
    assert.equal(changes.length, 0, 'the same is not sent');
    field.value = 'Uruz';
    if (leave === 'cancel') await page.saying('button', w.cancel).happens('click');
    else await page.querySelector('form')!.happens('keydown', { key: 'Escape' });
    assert.deepEqual([page.querySelector('.told'), field.value, changes.length], [card, 'Fehu', 0]);
  }
  assert.equal(draw(habit('[[Fehu]]'), { readOnly: true }).all('button').length, 0);
  assert.equal(draw(habit('a word')).querySelector('.title')!.tagName, 'SPAN', 'no note of that name');
});

test("the day's part of a habit's note: its title opens the note at that part", async () => {
  // @ts-expect-error: a page's module, plain JavaScript.
  const { askedPart } = await import('../src/settings/static/page/notebooklinks.js');
  app.setBook({ language: 'en', readOnly: true, dividers: [{ folder: 'Path', name: 'Path', colour: 4 }], own: [], closed: [] });
  const card: FakeElement = habitPart('Pause', { title: 'Day 3 · Rest', says: 'One page is enough.', note: 'Path/Calm.md' });
  body.replaceChildren(card);
  const link = card.querySelector('.title')!;
  assert.deepEqual([card.className, card.querySelector('.small')!.textContent, link.textContent, card.querySelector('p')!.textContent], ['told c4', 'Pause', 'Day 3 · Rest', 'One page is enough.']);
  assert.equal(link.getAttribute('href'), `#/note/${encodeURIComponent('Path/Calm.md')}`);
  assert.equal(askedPart('Path/Calm.md'), null, 'not clicked: the note opens at its top');
  await link.happens('click');
  assert.equal(askedPart('Path/Calm.md'), 'Day 3 · Rest');
  assert.equal(askedPart('Path/Calm.md'), null, 'only once');
  assert.equal(habitPart('Pause', { title: 'Day 4', note: 'Calm.md' }).querySelector('p'), null);
});
