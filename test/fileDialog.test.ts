// SPDX-License-Identifier: GPL-3.0-or-later
// The window that asks where notes go, and two pieces the pages share: the choice of cards or a list, and a form with Create.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { FakeElement, body } from './fakePage.ts';

// @ts-expect-error: a page's module, plain JavaScript.
const { fileDialog } = await import('../src/settings/static/page/filedialog.js');
// @ts-expect-error: a page's module, plain JavaScript.
const { cardsOrList, creating } = await import('../src/settings/static/page/notebookparts.js');
// @ts-expect-error: a page's module, plain JavaScript.
const app = await import('../src/settings/static/page/notebookapp.js');

const PLACES = [{ folder: 'Club/Events', name: 'Events' }, { folder: 'Club/Ideas', name: 'Ideas' }];
const NOTES = [{ note: 'Club/Inbox/a.md', name: 'Tea', date: '2020-02-03' }, { note: 'Club/Inbox/b.md', name: 'Walk' }];
beforeEach(() => {
  app.setBook({ language: 'en', dividers: [], own: [], closed: [], lists: ['Shelf'] });
  body.replaceChildren();
});

test('the place is chosen; what fails is said and can be tried again', async () => {
  const w = app.w;
  const did: unknown[] = [];
  let fails = true;
  fileDialog('File “Tea”', [NOTES[0]], PLACES, async (notes: unknown, place: unknown) => {
    if (fails) throw new Error('Not there.');
    did.push(notes, place);
    return () => did.push(body.querySelector('dialog') ? 'open' : 'closed');
  }, 'Club/Ideas');
  const box = body.querySelector('dialog')!;
  assert.deepEqual([box.open, box.querySelector('select')!.value], [true, '1']);
  const go = box.saying('button', w.fileIt);
  await box.querySelector('form')!.happens('submit');
  assert.deepEqual([box.textContent.includes('Not there.'), go.disabled, box.open], [true, false, true]);
  fails = false;
  await box.querySelector('form')!.happens('submit');
  assert.deepEqual(did, [[NOTES[0]], PLACES[1], 'closed']);
});

test('several to one place: it says which, and Cancel leaves them', async () => {
  const w = app.w;
  fileDialog('File 2', NOTES, [PLACES[0]], async () => assert.fail('nothing is filed'));
  const box = body.querySelector('dialog')!;
  assert.deepEqual(box.all('li').map((x) => x.textContent), ['3 Feb 2020 · Tea', 'Walk']);
  assert.equal(box.querySelector('select'), null);
  box.saying('button', w.fileAll(2, 'Events'));
  await box.saying('button', w.cancel).happens('click');
  assert.equal(body.querySelector('dialog'), null);
});

test('a page is cards or a list, and is left so', async () => {
  const sent: unknown[] = [];
  globalThis.fetch = (async (_: string, options: { body: string }) => {
    sent.push(JSON.parse(options.body));
    return new Response('{}');
  }) as unknown as typeof fetch;
  const box = new FakeElement('div');
  const pick = cardsOrList('Shelf', box) as FakeElement;
  assert.ok(box.classList.contains('as-list'));
  await pick.all('button')[0].happens('click');
  assert.deepEqual([box.classList.contains('as-list'), app.book.lists, sent], [false, [], [{ page: 'Shelf', going: 'cards' }]]);
});

test('a form with Create sends once at a time, and says what went wrong until it is tried again', async () => {
  const says = new FakeElement('p');
  let times = 0;
  let end = (_: Error | null) => {};
  const form = creating(says, () => new Promise<void>((yes, no) => { times++; end = (e) => (e ? no(e) : yes()); })) as FakeElement;
  assert.equal(form.hidden, true);
  const first = form.happens('submit');
  const second = form.happens('submit');
  end(new Error('Give it a name.'));
  await Promise.all([first, second]);
  assert.deepEqual([times, says.textContent, form.querySelector('button')!.disabled], [1, 'Give it a name.', false]);
  const again = form.happens('submit');
  assert.equal(says.textContent, '');
  end(null);
  await again;
  assert.equal(times, 2);
});
