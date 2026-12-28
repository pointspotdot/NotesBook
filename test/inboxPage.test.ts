// SPDX-License-Identifier: GPL-3.0-or-later
// The Inbox page as it is drawn in the notebook, what its buttons ask the service for, and its part on Today.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { type FakeElement, body, document } from './fakePage.ts';
import type { InboxPage } from '../src/notebookInbox.ts';

// @ts-expect-error: a page's module, plain JavaScript.
const { showInbox } = await import('../src/settings/static/page/inboxpage.js');
// @ts-expect-error: a page's module, plain JavaScript.
const { inboxPart } = await import('../src/settings/static/page/inboxparts.js');
// @ts-expect-error: a page's module, plain JavaScript.
const app = await import('../src/settings/static/page/notebookapp.js');

let sent: [string, any][];
let answers: Record<string, any>;
/** What the Inbox's tab says waits, each time the tabs are drawn. */
let inTab: number[];
beforeEach(() => {
  sent = [];
  answers = {};
  inTab = [];
  document.activeElement = null;
  globalThis.fetch = (async (url: string, options?: { body: string }) => {
    if (options) sent.push([url, JSON.parse(options.body)]);
    const answer = answers[url.split('?')[0]] ?? { ok: true };
    return new Response(JSON.stringify(answer instanceof Error ? { error: answer.message } : answer), { status: answer instanceof Error ? 400 : 200 });
  }) as typeof fetch;
});

const note = (name: string, dir = 'Inbox', more: object = {}) => ({ note: `${dir}/${name}.md`, name, changed: '2020-02-03T12:00:00Z', ...more });
const studio = (...notes: object[]) => ({ divider: 'Work', area: 'Work/Studio', name: 'Studio', waiting: notes.length, notes, places: [{ folder: 'Work/Studio/Ideas', name: 'Ideas' }, { folder: 'Work/Studio/Events', name: 'Events' }], eventsIn: 'Work/Studio/Events' }) as unknown as InboxPage['areas'][number];
const waits = (own: object[] | null, ...areas: InboxPage['areas']) => { answers['/api/notebook/inboxes'] = { own, areas }; };
const setBook = (more: object = {}) => app.setBook({ language: 'en', readOnly: false, waiting: 0, dividers: [{ folder: 'Work', name: 'Work', colour: 2 }, { folder: 'Ideas', name: 'Ideas', colour: 3 }, { folder: 'Old', name: 'Old', hidden: true }, { folder: '', name: 'Loose' }], own: [], closed: [], lists: [], ...more });
async function draw(more: object = {}): Promise<FakeElement> {
  setBook(more);
  await showInbox(app.nextTurn(), {
    turnTo: (_on: string, _colour: string, ...content: any[]) => body.replaceChildren(...content.flat().filter(Boolean)),
    tabs: () => inTab.push(app.book.waiting),
  });
  return body;
}
const labelled = (label: string) => {
  const found = body.all('button').find((b) => b.getAttribute('aria-label') === label);
  assert.ok(found, `no button is called ${label}`);
  return found;
};
const headings = () => body.all('h2').map((h) => h.textContent);

test('each inbox has its name and how many wait; one alone needs none', async () => {
  const w = app.w;
  waits([note('Kite'), note('Hat')], studio(note('Tea', 'Work/Studio/Inbox', { date: '2020-02-05' })));
  await draw();
  assert.deepEqual(headings(), [`${w.inboxOwn} 2`, 'Work / Studio 1']);
  assert.equal(app.book.waiting, 3);
  assert.equal(body.querySelector('.around')!.textContent, '5 Feb 2020');
  waits([note('Kite')]);
  await draw();
  assert.deepEqual(headings(), []);
  waits([]);
  assert.ok((await draw()).textContent.includes(w.inboxEmpty));
  waits(null);
  assert.equal((await draw()).querySelector('form'), null, 'without an inbox there is nowhere to write it');
});

test('one of the vault goes to a section: those shown, and not the hidden ones', async () => {
  const w = app.w;
  waits([note('Kite'), note('Hat')]);
  await draw();
  const where = labelled(`${w.fileIn} Kite`);
  const places = body.querySelector('.links')!;
  assert.equal(places.hidden, true);
  await where.happens('click');
  assert.deepEqual([places.hidden, where.getAttribute('aria-expanded'), document.activeElement!.textContent, places.children.map((b) => b.textContent)], [false, 'true', 'Work', ['Work', 'Ideas']]);
  answers['/api/notebook/file'] = new Error('There is one called Kite.');
  await places.saying('button', 'Ideas').happens('click');
  assert.ok(body.querySelector('.status')!.textContent.includes('There is one called Kite.'));
  answers['/api/notebook/file'] = { note: 'Ideas/Kite.md' };
  waits([note('Hat')]);
  await places.saying('button', 'Ideas').happens('click');
  assert.deepEqual(sent.at(-1), ['/api/notebook/file', { note: 'Inbox/Kite.md', folder: 'Ideas' }]);
  assert.deepEqual([body.querySelector('.just-filed')!.textContent, body.querySelector('.status')!.textContent, inTab], [`${w.filed('Ideas')} Kite`, '', [1]]);
});

test('one of an area goes to a folder of it, the events when it has a day', async () => {
  const w = app.w;
  waits([], studio(note('Tea', 'Work/Studio/Inbox', { date: '2020-02-05' })));
  await draw();
  await labelled(`${w.fileIn} Tea`).happens('click');
  const box = body.querySelector('dialog')!;
  assert.equal(box.querySelector('select')!.value, '1');
  answers['/api/notebook/sort'] = { note: 'Work/Studio/Events/Tea.md' };
  waits([]);
  await box.querySelector('form')!.happens('submit');
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(sent, [['/api/notebook/sort', { divider: 'Work', area: 'Work/Studio', note: 'Work/Studio/Inbox/Tea.md', to: 'Work/Studio/Events' }]]);
  assert.deepEqual([body.querySelector('.just-filed')!.textContent, document.activeElement!.textContent, inTab], [`${w.filed('Events')} Tea`, 'Tea', [0]]);
  waits([], { ...studio(note('Tea')), places: [] });
  await draw();
  assert.deepEqual(body.querySelector('.tidy')!.children.map((b) => b.textContent), [w.inboxDelete], 'an area without folders files nothing');
});

test('a note is deleted, which can be undone; when others link to it, it asks first', async () => {
  const w = app.w;
  waits([note('Kite')]);
  answers['/api/notebook/links-to'] = { count: 2 };
  answers['/api/notebook/delete-note'] = { trash: '.trash/Kite.md' };
  await draw();
  const press = async (value: string) => {
    void labelled(`${w.inboxDelete}: Kite`).happens('click');
    await new Promise((r) => setTimeout(r, 5));
    const box = body.querySelector('dialog')!;
    assert.ok(box.textContent.includes(w.deleteNoteLinks(2)));
    (box as any).returnValue = value;
    box.close();
    await new Promise((r) => setTimeout(r, 5));
  };
  await press('');
  assert.deepEqual(sent, []);
  await press('ok');
  assert.deepEqual(sent, [['/api/notebook/delete-note', { note: 'Inbox/Kite.md' }]]);
  assert.ok(body.querySelector('.said-here')!.textContent.includes(w.noteDeleted('Kite')));
  await body.querySelector('.said-here')!.saying('button', w.undo).happens('click');
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(sent.at(-1), ['/api/notebook/undo-delete', { note: 'Inbox/Kite.md', trash: '.trash/Kite.md' }]);
  assert.equal(body.querySelector('.said-here')!.textContent, w.noteIsBack('Kite'));

  answers['/api/notebook/links-to'] = { count: 0 };
  body.querySelector('.just-filed')!.textContent = 'Filed in Ideas: Hat';
  await labelled(`${w.inboxDelete}: Kite`).happens('click');
  assert.deepEqual([body.querySelector('dialog'), sent.at(-1)![0]], [null, '/api/notebook/delete-note']);
  assert.equal(body.querySelector('.just-filed')!.textContent, '', 'what was filed before is not said any more');
});

test('the focus stays by what was filed or deleted', async () => {
  const w = app.w;
  const [kite, hat, bag] = [note('Kite'), note('Hat'), note('Bag')];
  answers['/api/notebook/links-to'] = { count: 0 };
  answers['/api/notebook/delete-note'] = { trash: 'x' };
  const at = () => document.activeElement!.textContent;
  waits([kite, hat, bag]);
  await draw();
  waits([kite, bag]);
  await labelled(`${w.inboxDelete}: Hat`).happens('click');
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(at(), 'Bag', 'the next one');
  waits([kite]);
  await labelled(`${w.inboxDelete}: Bag`).happens('click');
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(at(), 'Kite', 'the one before, after the last');
  waits([kite, bag]);
  await body.querySelector('.said-here')!.saying('button', w.undo).happens('click');
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(at(), 'Bag', 'the one that is back');
  answers['/api/notebook/file'] = { note: 'Ideas/Bag.md' };
  waits([]);
  await body.all('.links')[1].saying('button', 'Ideas').happens('click');
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(at(), `${w.filed('Ideas')} Bag`, 'what was done, with none left');
});

test('what is written down is sent, and kept when it fails', async () => {
  waits([]);
  await draw();
  const form = body.querySelector('form')!;
  const text = form.querySelector('input')!;
  text.value = 'Buy thread';
  answers['/api/notebook/inbox'] = new Error('It is full.');
  await form.happens('submit');
  assert.deepEqual([text.value, body.querySelector('.status')!.textContent], ['Buy thread', 'It is full.']);
  answers['/api/notebook/inbox'] = { ok: true };
  waits([note('Buy thread')]);
  await form.happens('submit');
  assert.deepEqual([sent.at(-1), text.value, body.querySelector('.status')!.textContent, inTab], [['/api/notebook/inbox', { text: 'Buy thread' }], '', '', [1]]);
  assert.ok(body.textContent.includes('Buy thread'));
});

test('Enter twice writes it down once; something else can be written meanwhile, and the same again later', async () => {
  setBook();
  const form = (inboxPart(app.nextTurn(), () => {}) as FakeElement).querySelector('form')!;
  const text = form.querySelector('input')!;
  const send = (what: string) => {
    text.value = what;
    return form.happens('submit');
  };
  await Promise.all([send('Milk'), send('Milk'), send('Bread')]);
  await send('Milk');
  assert.deepEqual(sent.map(([, x]) => x.text), ['Milk', 'Bread', 'Milk']);
  answers['/api/notebook/inbox'] = new Error('It is full.');
  await send('Tea');
  await send('Tea');
  assert.equal(sent.length, 5, 'what failed can be tried again');
});

test('on Today it says how many wait, one more with each', async () => {
  const w = app.w;
  setBook({ waiting: 1 });
  const today = app.nextTurn();
  let told = 0;
  const part = inboxPart(today, () => told++) as FakeElement;
  assert.equal(part.querySelector('a')!.textContent, `${w.inboxWaits(1)} →`);
  await part.querySelector('form')!.happens('submit');
  assert.deepEqual([part.querySelector('a')!.textContent, told], [`${w.inboxWaits(2)} →`, 1]);
  app.nextTurn();
  await part.querySelector('form')!.happens('submit');
  assert.deepEqual([app.book.waiting, told], [3, 1], 'another page is shown: it counts, and draws nothing');
});

test('when it only reads, nothing is written, filed or deleted', async () => {
  waits([note('Kite')], studio(note('Tea')));
  const page = await draw({ readOnly: true });
  assert.deepEqual([page.all('form').length, page.all('.tidy').length], [0, 0]);
  assert.equal((inboxPart(app.turn, () => {}) as FakeElement).querySelector('form'), null);
});
