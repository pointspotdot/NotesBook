// SPDX-License-Identifier: GPL-3.0-or-later
// The page of a shelf as it is drawn in the notebook: what was used lately, the tabs, and what is looked for.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { type FakeElement, body } from './fakePage.ts';
import type { Shelf, ShelfItem } from '../src/notebook.ts';

// @ts-expect-error: a page's module, plain JavaScript.
const { showShelf } = await import('../src/settings/static/page/shelfpage.js');
// @ts-expect-error: a page's module, plain JavaScript.
const { onShelf } = await import('../src/settings/static/page/titleparts.js');
// @ts-expect-error: a page's module, plain JavaScript.
const { lastTab } = await import('../src/settings/static/page/notebookparts.js');
// @ts-expect-error: a page's module, plain JavaScript.
const { dayOf } = await import('../src/settings/static/page/notebookdates.js');
// @ts-expect-error: a page's module, plain JavaScript.
const app = await import('../src/settings/static/page/notebookapp.js');

let filters: object;
beforeEach(() => {
  lastTab.clear();
  filters = { fields: [], values: {}, chosen: { by: {}, sort: '' } };
  app.setBook({ language: 'en', readOnly: false, folded: [], dividers: [{ folder: 'Media', name: 'Media', colour: 3 }], own: [], closed: [] });
});

const title = (name: string, kind: ShelfItem['kind'], more: Partial<ShelfItem> = {}): ShelfItem => ({ note: `Media/${name}.md`, name, kind, ...more });
/** Some days ago. */
const ago = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return dayOf(d) as string;
};
async function draw(shelves: { shelf: Shelf; items: ShelfItem[] }[], others: object[] = []): Promise<FakeElement> {
  globalThis.fetch = (async (url: string) => new Response(JSON.stringify(url.startsWith('/api/notebook/shelf?') ? { shelves, others } : url.startsWith('/api/notebook/filters?') ? filters : {}))) as typeof fetch;
  await showShelf('Media', app.nextTurn(), {
    turnTo: (_on: string, _colour: string, ...content: any[]) => body.replaceChildren(...content.flat().filter(Boolean)),
    folderTop: () => null,
  });
  return body;
}
const names = (page: FakeElement) => page.all('.title').map((x) => x.textContent);
const headings = (page: FakeElement) => page.all('h2').map((h) => h.textContent);
const by = (page: FakeElement) => page.all('.by').map((x) => x.textContent);
const look = async (page: FakeElement, words: string) => {
  const find = page.all('input').find((x) => x.getAttribute('type') === 'search')!;
  find.value = words;
  await find.happens('input');
};

const ALL: { shelf: Shelf; items: ShelfItem[] }[] = [
  { shelf: 'now', items: [title('Kites', 'book', { creator: 'Zoë Ramos', day: ago(3), used: ago(3) })] },
  { shelf: 'done', items: [title('Tides', 'book', { creator: 'Tom Vale', day: ago(0), used: ago(0), rating: 4 }), title('Harbour', 'film', { day: ago(1), used: ago(1) }), title('Mills', 'book', { day: '2020-02-03' })] },
];

test('it opens at the last days, the latest first, each with when it was', async () => {
  const page = await draw(ALL);
  const w = app.w;
  assert.deepEqual(headings(page), [`${w.lastDays} 3`]);
  assert.deepEqual(names(page), ['Tides', 'Harbour', 'Kites']);
  const weekday = new Date(`${ago(3)}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'long' });
  assert.deepEqual(by(page), [w.finishedThen(w.today), w.finishedThen(w.yesterday), weekday]);
  assert.deepEqual(page.all('[role="tab"]').map((t) => t.textContent), [`🕒 ${w.recent}`, `📖 ${w.media.book}`, `🎬 ${w.media.film}`]);
  const none = await draw([{ shelf: 'want', items: [title('Sand', 'book')] }]);
  assert.ok(none.textContent.includes(w.noneRecent));
});

test("a kind's tab has its titles by how they stand, and is there when you come back", async () => {
  let page = await draw(ALL);
  const w = app.w;
  await page.saying('[role="tab"]', `📖 ${w.media.book}`).happens('click');
  assert.deepEqual(headings(page), [`${w.shelves.now} 1`, `${w.shelves.done} 2`]);
  assert.deepEqual(names(page), ['Kites', 'Tides', 'Mills']);
  page = await draw(ALL);
  assert.deepEqual(names(page), ['Kites', 'Tides', 'Mills']);
  page = await draw([{ shelf: 'done', items: [title('Harbour', 'film', { used: ago(1) })] }]);
  assert.deepEqual(names(page), ['Harbour'], 'a kind that is gone leaves the last days');
  assert.equal(page.all('[role="tab"]')[0].getAttribute('aria-selected'), 'true');
});

test('words are looked for in the name and in whose it is, without accents: in every kind, or in the one of the tab', async () => {
  const page = await draw(ALL);
  const w = app.w;
  await look(page, 'ZOE ki');
  assert.deepEqual([names(page), headings(page)], [['Kites'], [`📖 ${w.media.book} 1`]]);
  assert.equal(page.querySelector('.count')!.textContent, w.notesLeft(1));
  await look(page, 'mills');
  assert.deepEqual(names(page), ['Mills'], 'also what was not used lately');
  await page.saying('[role="tab"]', `🎬 ${w.media.film}`).happens('click');
  assert.deepEqual(names(page), []);
  await look(page, '');
  assert.deepEqual([names(page), page.querySelector('.count')!.textContent], [['Harbour'], '']);
});

test('a folded part opens for what is looked for', async () => {
  app.book.folded = ['shelf:book:done'];
  lastTab.set('Media', 'book');
  const page = await draw(ALL);
  assert.equal(page.all('.folding')[1].children[1].hidden, true);
  await look(page, 'tides');
  assert.equal(page.all('.folding').length, 0);
  assert.deepEqual(names(page), ['Tides']);
});

test('the filters look in all of it, and the rest of a long shelf shows when asked for', async () => {
  filters = { fields: [{ name: 'rating', kind: 'stars' }], values: { 'Media/Tides.md': { rating: '4' }, 'Media/Mills.md': { rating: '5' } }, chosen: { by: { rating: '3' }, sort: '' } };
  assert.deepEqual(names(await draw(ALL)), ['Tides', 'Mills']);
  filters = { fields: [], values: {}, chosen: { by: {}, sort: '' } };
  lastTab.set('Media', 'book');
  const page = await draw([{ shelf: 'want', items: Array.from({ length: 30 }, (_, i) => title(`Volume ${i}`, 'book')) }]);
  assert.equal(names(page).length, 24);
  await page.saying('button', app.w.showAll(30)).happens('click');
  assert.equal(names(page).length, 30);
});

test('a shelf without titles says so, and has its other notes', async () => {
  const page = await draw([], [{ name: 'Lists', notes: [{ note: 'Media/Lists.md', name: 'Lists', changed: '2020-02-03T10:00:00Z' }] }]);
  assert.ok(page.textContent.includes(app.w.emptyShelf));
  assert.deepEqual(headings(page), [app.w.otherNotes, 'Lists']);
  assert.equal(page.querySelector('[role="tablist"]')!.hidden, true);
});

test('under a cover: the stars, the day or whose it is; an album always says its artist', () => {
  const said = (i: ShelfItem, shelf: Shelf) => onShelf(i, shelf).querySelector('.by').textContent;
  const w = app.w;
  assert.equal(said(title('A', 'book', { rating: 4, day: '2020-02-03', creator: 'Tom' }), 'done'), '★★★★');
  assert.equal(said(title('A', 'book', { day: '2020-02-03', creator: 'Tom' }), 'done'), '3 Feb 2020');
  assert.equal(said(title('A', 'book', { day: '2020-02-03' }), 'now'), w.since('3 Feb 2020'));
  assert.equal(said(title('A', 'book', { day: '2020-02-03', creator: 'Tom' }), 'want'), 'Tom');
  assert.equal(said(title('A', 'music', { rating: 3, creator: 'The Lamps' }), 'done'), 'The Lamps★★★');
  assert.equal(said(title('A', 'music', { creator: 'The Lamps' }), 'want'), 'The Lamps');
});
