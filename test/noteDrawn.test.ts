// SPDX-License-Identifier: GPL-3.0-or-later
// What a note shows in place of its code for Obsidian's plugins, as it is drawn: a year of a habit, the lists of the
// media hub and the days a note is in. What is in them is read in notebookHeat, notebookMediaLists and notebookDays.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { type FakeElement, body, document } from './fakePage.ts';

// @ts-expect-error: a page's module, plain JavaScript.
const { drawn } = await import('../src/settings/static/page/notedrawn.js');
// @ts-expect-error: a page's module, plain JavaScript.
const app = await import('../src/settings/static/page/notebookapp.js');

beforeEach(() => {
  app.setBook({ language: 'en', readOnly: false, dividers: [], own: [], closed: [] });
  app.setLanguage('en');
  document.activeElement = null;
  Object.assign(globalThis, { requestAnimationFrame: (run: () => void) => run() });
});

let properties = 0;
const day = (date: string, more: object = {}) => ({ date, note: `Daily/${date}.md`, shade: 2, value: true, done: true, ...more });
/** A heatmap of its own property each time: the year one is left on is kept. */
const heat = (days: object[], more: object = {}): FakeElement => {
  const dom = drawn({ query: 'x', heat: { property: `p${properties++}`, name: 'Reading', days, streak: 0, weeks: false, today: '2026-12-28', ...more } });
  body.replaceChildren(dom);
  return dom;
};
const square = (dom: FakeElement, date: string) => dom.all('.heat-day').find((x) => x.dataset.date === date)!;
const says = (dom: FakeElement) => dom.querySelector('.heat-says')!.textContent;

test('a year has a square for each of its days, from Monday, with today and what is to come', () => {
  const dom = heat([day('2026-01-01'), day('2026-12-28', { shade: 4 })]);
  const grid = dom.querySelector('.heat-grid')!;
  assert.equal(grid.getAttribute('aria-label'), 'Reading 2026');
  assert.equal(grid.all('.heat-day').length, 365);
  assert.equal(grid.all('.to-come').length, 3);
  assert.deepEqual(grid.all('.heat-month').map((m) => m.textContent).slice(0, 2), ['Jan', 'Feb']);
  const first = square(dom, '2026-01-01');
  // 1 January 2026 is a Thursday: the fourth of the first column, under the months.
  assert.equal(first.styles.get('grid-area'), '5 / 1');
  assert.equal(first.getAttribute('href'), `#/note/${encodeURIComponent('Daily/2026-01-01.md')}`);
  const today = square(dom, '2026-12-28');
  assert.equal(today.styles.get('grid-area'), '2 / 53');
  assert.ok(today.classList.contains('s4') && today.classList.contains('is-today'));
  assert.equal(grid.all('a').length, 2, 'only a day with a note opens one');
});

test('what each day had is said: a tick, a number, words or nothing', () => {
  const dom = heat([day('2026-03-02'), day('2026-03-03', { value: 1.25 }), day('2026-03-04', { value: 'a little' }), day('2026-03-05', { value: undefined, done: false })]);
  assert.deepEqual(['02', '03', '04', '05'].map((d) => square(dom, `2026-03-${d}`).getAttribute('aria-label')!.split(' · ')[1]), ['✓ Reading', 'Reading: 1.3', 'a little', app.w.nothingThere]);
  assert.match(square(dom, '2026-03-02').getAttribute('aria-label')!, /^Monday,? 2 March/);
});

test('the day under the hand, or with the keyboard on it, is written below', async () => {
  const dom = heat([day('2026-03-02')]);
  const grid = dom.querySelector('.heat-grid')!;
  await grid.happens('pointerover', { target: square(dom, '2026-03-02') });
  assert.match(says(dom), /2 March/);
  await grid.happens('pointerover', { target: grid });
  assert.equal(says(dom), '');
  await grid.happens('focusin', { target: square(dom, '2026-03-02') });
  assert.match(says(dom), /2 March/);
  await grid.happens('focusout');
  assert.equal(says(dom), '');
});

test('its arrows go from day to day and from week to week, over the days with nothing', async () => {
  const dom = heat(['02', '03', '05', '20'].map((d) => day(`2026-03-${d}`)));
  const grid = dom.querySelector('.heat-grid')!;
  const stops = () => grid.all('a').filter((a) => a.getAttribute('tabindex') === '0').map((a) => a.dataset.date);
  assert.deepEqual(stops(), ['2026-03-20'], 'one stop for Tab: the last');
  let kept = 0;
  const key = (date: string, name: string) => grid.happens('keydown', { key: name, target: square(dom, date), preventDefault: () => kept++ });
  await key('2026-03-02', 'ArrowDown');
  assert.equal(document.activeElement!.dataset.date, '2026-03-03');
  await key('2026-03-03', 'ArrowRight');
  assert.equal(document.activeElement!.dataset.date, '2026-03-20', 'a week later there is nothing: the next day there is');
  await key('2026-03-20', 'ArrowLeft');
  assert.equal(document.activeElement!.dataset.date, '2026-03-05');
  await key('2026-03-03', 'ArrowUp');
  assert.equal(document.activeElement!.dataset.date, '2026-03-02');
  assert.deepEqual(stops().includes('2026-03-02') && !stops().includes('2026-03-03'), true);
  await key('2026-03-02', 'ArrowUp');
  assert.equal(document.activeElement!.dataset.date, '2026-03-02');
  assert.equal(kept, 5);
  await key('2026-03-02', 'Enter');
  assert.equal(kept, 5);
});

test('another year, and it stays there when it is drawn again', async () => {
  const days = [day('2025-05-01'), day('2026-05-01'), day('2026-05-02', { done: false })];
  const dom = heat(days, { property: 'again', streak: 4 });
  const [before, after] = dom.all('.heat-arrow');
  const top = dom.querySelector('.heat-top')!;
  assert.equal(top.querySelector('strong')!.textContent, '2026');
  assert.equal(top.querySelector('.soft')!.textContent, `${app.w.daysCounted(1)} · 🔥 4`);
  assert.equal((top.querySelector('.soft') as any).title, app.w.inARow(4, false));
  assert.deepEqual([before.disabled, after.disabled], [false, true]);
  await before.happens('click');
  assert.equal(top.querySelector('strong')!.textContent, '2025');
  assert.equal(top.querySelector('.soft')!.textContent, app.w.daysCounted(1), 'the days in a row are up to today');
  assert.deepEqual([before.disabled, after.disabled], [true, false]);
  assert.equal(heat(days, { property: 'again' }).querySelector('strong')!.textContent, '2025');
  assert.equal(heat(days).querySelector('strong')!.textContent, '2026');
});

test("what each strength is: the habit's own numbers, or from less to more, or nothing", () => {
  const keys = (more: object) => heat([], more).querySelector('.heat-keys')!;
  const marks = keys({ marks: [5, 10, 20] });
  assert.deepEqual(marks.all('.heat-key').map((k) => [k.textContent, k.children[0].className]), [['< 5', 'heat-day s1'], ['5+', 'heat-day s2'], ['10+', 'heat-day s3'], ['20+', 'heat-day s4']]);
  assert.equal(keys({ amount: true }).textContent, `${app.w.less}${app.w.more2}`);
  assert.equal(keys({ amount: true }).all('.heat-day').length, 4);
  assert.equal(keys({}).textContent, '');
});

test('a list of titles is a table, in parts when it has them', () => {
  const dom: FakeElement = drawn({ query: 'x', table: { columns: ['Title', 'By'], groups: [{ name: 'Books', rows: [[[{ text: 'Kites', note: 'Media/Kites.md' }], [{ text: 'Ana' }, { text: 'a site', url: 'https://example.com' }]]] }, { rows: [[[{ date: `${new Date().getFullYear()}-03-02` }], []]] }] } });
  assert.deepEqual(dom.all('th').map((t) => t.textContent), ['Title', 'By', 'Books']);
  assert.deepEqual(dom.all('td').map((t) => t.textContent), ['Kites', 'Ana, a site', '2 Mar', '']);
  assert.deepEqual(dom.all('a').map((a) => [a.getAttribute('href'), a.getAttribute('target')]), [[`#/note/${encodeURIComponent('Media/Kites.md')}`, null], ['https://example.com', '_blank']]);
  assert.equal(drawn({ query: 'x', table: { columns: ['Title'], groups: [] } }).textContent, app.w.emptyList);
});

test('the days a note is in, or that there are none yet', () => {
  const dom: FakeElement = drawn({ query: 'x', withWhom: 'With', days: [{ date: '2026-03-02', note: 'Daily/2026-03-02.md', with: [{ note: 'People/Ana.md', name: 'Ana' }] }] });
  assert.match(dom.textContent, /March 2026.*2 Mar.*Ana/);
  assert.equal((dom.querySelector('.worked-with') as any).getAttribute('title'), 'With');
  assert.equal(drawn({ query: 'x', days: [] }).textContent, app.w.noDaysYet);
});
