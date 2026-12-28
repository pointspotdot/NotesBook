// SPDX-License-Identifier: GPL-3.0-or-later
// Home as it is drawn in the notebook. What it is told is in notebookHome.test.ts.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { type FakeElement, body, document } from './fakePage.ts';
import type { HomePage } from '../src/notebookHome.ts';

// @ts-expect-error: a page's module, plain JavaScript.
const { showGlance } = await import('../src/settings/static/page/homepage.js');
// @ts-expect-error: a page's module, plain JavaScript.
const app = await import('../src/settings/static/page/notebookapp.js');

let asked: string[];
let answers: Record<string, any>;
beforeEach(() => {
  asked = [];
  answers = {};
  globalThis.fetch = (async (url: string) => {
    asked.push(url);
    const found = answers[url.split('?')[0]] ?? { ok: true };
    const answer = await (typeof found === 'function' ? found(url.split('=')[1]) : found);
    return new Response(JSON.stringify(answer instanceof Error ? { error: answer.message } : answer), { status: answer instanceof Error ? 400 : 200 });
  }) as typeof fetch;
});

const TODAY = '2027-03-05';
const day = (date: string, more: object = {}) => ({ date, note: `Daily/${date}.md`, signs: [], done: 0, of: 0, ...more });
const home = (more: object = {}) => ({ month: '2027-03', today: TODAY, days: [day(TODAY, { done: 2, of: 4 })], going: [], week: null, apps: [], records: [], before: [], ...more }) as unknown as HomePage;
async function draw(h: HomePage, google: object | null = null, more: object = {}): Promise<FakeElement> {
  answers['/api/notebook/home'] = h;
  answers['/api/today'] ??= { google };
  answers['/api/notebook'] = { language: 'en', google: google !== null, linear: false, dividers: [], own: [], closed: [], lists: [], folded: [], ...more };
  app.setLanguage('en');
  await showGlance(app.nextTurn(), { turnTo: (_on: string, _colour: string, ...content: any[]) => body.replaceChildren(...content.flat().filter(Boolean)) });
  return body;
}
const spans = (e: FakeElement) => e.children.map((x) => x.textContent);

test('today in a line: the habits, the next event and the tasks left', async () => {
  const w = app.w;
  const events = [{ start: '00:00', state: 'next' }, { start: '99:20', state: 'next' }, { start: '99:10', state: 'next' }, { start: '99:05', state: 'over' }];
  const page = await draw(home(), { events, overdue: [{ checked: false }, { checked: true }], dueToday: [{ checked: false }] });
  const line = page.querySelector('.glance')!;
  assert.deepEqual(spans(line), [`✅ ${w.habitsDone(2, 4)}`, `🗓️ ${w.nextAt('99:10')}`, `📋 ${w.tasksLeft(2)}`, `${w.openToday} →`]);
  assert.deepEqual(line.all('strong').map((x) => x.textContent), ['2 of 4', '99:10', '2']);
  assert.ok((await (answers = {}, draw(home(), { events: [], overdue: [], dueToday: [] }))).textContent.includes(w.noMore));
});

test("without anything from outside it says only the habits; without the day's note, that there is none", async () => {
  const w = app.w;
  assert.equal((await draw(home())).querySelector('.glance')!.children.length, 2);
  answers = { '/api/today': new Error('Not now.') };
  assert.equal((await draw(home())).querySelector('.glance')!.children.length, 2);
  assert.ok((await draw(home({ days: [] }))).querySelector('.glance')!.textContent.startsWith(w.noDay));
});

test('the week: ready, with what is left to clear, or its days', async () => {
  const w = app.w;
  const week = { n: 9, from: '2027-03-01', to: '2027-03-07', note: 'Reviews/W9.md', ready: true, left: 2 };
  let line = (await draw(home({ week }))).querySelector('.week-line')!;
  assert.deepEqual([line.classList.contains('ready'), line.querySelector('.about')!.textContent, line.getAttribute('href')], [true, `${w.weekReady}${w.weekNumber(9)} · ${w.weekLeft(2)}`, '#/note/Reviews%2FW9.md']);
  line = (await draw(home({ week: { ...week, left: 0 } }))).querySelector('.week-line')!;
  assert.ok(line.querySelector('.about')!.textContent.endsWith(w.weekNumber(9)));
  line = (await draw(home({ week: { ...week, ready: false } }))).querySelector('.week-line')!;
  assert.deepEqual([line.classList.contains('ready'), line.querySelector('strong')!.textContent, /1.+7 March 2027/.test(line.textContent)], [false, w.weekNumber(9), true]);
  assert.equal((await draw(home())).querySelector('.week-line'), null);
});

test('what is on the go: a few covers, and all of them when asked', async () => {
  const w = app.w;
  const going = Array.from({ length: 9 }, (_, i) => ({ note: `Media/T${i}.md`, name: `T${i}`, kind: 'book' }));
  let page = await draw(home({ going }));
  const shelf = page.querySelector('.shelf')!;
  assert.equal(shelf.children.length, 7);
  await page.saying('button', w.showAll(9)).happens('click');
  assert.deepEqual([shelf.children.length, document.activeElement!.getAttribute('href'), page.all('button').some((b) => b.textContent === w.showAll(9))], [9, '#/note/Media%2FT7.md', false]);
  page = await draw(home({ going: going.slice(0, 7) }), null, { folded: ['home-now'] });
  assert.ok(!page.all('button').some((b) => b.textContent === w.showAll(7)));
  assert.equal(page.querySelector('.how-many')!.textContent, '7', 'folded, it says how many');
  page = await draw(home());
  assert.ok(page.textContent.includes(w.nothingOn));
  assert.equal(page.querySelector('.show-as'), null);
});

test('the apps open outside, with their sign where the image is missing', async () => {
  const page = await draw(home({ apps: [{ name: 'Songs', url: 'https://example.com/a', icon: '🎵', image: 'songs.png' }, { name: 'Films', url: 'https://example.com/b', icon: '🎬' }] }));
  const [songs, films] = page.querySelector('.my-apps')!.all('a');
  assert.deepEqual([songs.getAttribute('target'), songs.getAttribute('rel'), songs.getAttribute('href')], ['_blank', 'noopener noreferrer', 'https://example.com/a']);
  assert.equal(films.textContent, '🎬 Films ↗');
  await songs.querySelector('img')!.happens('error');
  assert.equal(songs.textContent, '🎵 Songs ↗');
});

test('the days in a row now and at their best, and this day in other years', async () => {
  const w = app.w;
  const records = [{ name: 'Read', current: 3, best: 9 }, { name: 'Run', current: 2, best: 2, weeks: true }, { name: 'Draw', current: 0, best: 0 }];
  let page = await draw(home({ records, before: [{ date: '2025-03-05', note: 'Daily/2025-03-05.md', text: 'Snow.' }] }));
  assert.deepEqual(spans(page.querySelector('.runs')!), [`Read🔥 ${w.runOf(3)}${w.bestRun(w.runOf(9))}`, `Run🔥 ${w.runOf(2, true)}`, `Draw${w.noStreak}`]);
  assert.deepEqual([page.querySelector('.years')!.textContent, page.querySelector('.years')!.querySelector('a')!.getAttribute('href')], ['2025Snow.', '#/note/Daily%2F2025-03-05.md']);
  assert.ok(page.textContent.includes(w.barMeans));
  page = await draw(home());
  assert.ok(page.textContent.includes(w.noneBefore) && !page.textContent.includes(w.barMeans));
  assert.equal(page.querySelector('.runs'), null);
});

test('the month has a cell for each day, from Monday, with its signs', async () => {
  const w = app.w;
  const page = await draw(home({ days: [day('2027-03-01', { signs: ['wrote', 'with'], done: 1, of: 2 }), day('2027-03-02')] }));
  const table = page.querySelector('table')!;
  assert.deepEqual(table.all('th').map((x) => x.textContent), ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
  const weeks = table.querySelector('tbody')!.children;
  assert.equal(weeks.length, 5);
  const [first, second, third] = weeks[0].children;
  assert.deepEqual([first.textContent, first.querySelector('a')!.getAttribute('href')], ['1✏️👥', '#/note/Daily%2F2027-03-01.md']);
  assert.ok(first.querySelector('a')!.getAttribute('aria-label')!.endsWith([w.signs.wrote, w.signs.with, w.habitsDone(1, 2)].join(', ')));
  assert.ok(first.querySelector('.glance-bar') && !second.querySelector('.glance-bar'));
  assert.equal((first.querySelector('.glance-bar')!.children[0].style as any).width, '50%');
  assert.equal(third.querySelector('a'), null, 'a day without a note opens nothing');
  const today = table.querySelector('[aria-current="date"]')!;
  assert.deepEqual([today.textContent, today.querySelector('a')!.getAttribute('href')], ['5', '#/today']);
  assert.deepEqual(weeks[4].children.map((x) => x.textContent), ['29', '30', '31', '', '', '', '']);
});

test('the arrows go to other months, and Home comes back on the one it was left on', async () => {
  const w = app.w;
  const month = (page: FakeElement) => page.querySelector('.heat-top')!.querySelector('strong')!.textContent;
  answers['/api/notebook/home-month'] = (m: string) => ({ month: m, days: [] });
  let page = await draw(home());
  let [before, after] = page.all('.heat-arrow');
  assert.deepEqual([month(page), after.disabled], ['March 2027', true]);
  await before.happens('click');
  await before.happens('click');
  await before.happens('click');
  assert.deepEqual([month(page), after.disabled], ['December 2026', false]);
  await after.happens('click');
  assert.equal(month(page), 'January 2027');
  page = await draw(home());
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(month(page), 'January 2027');
  answers['/api/notebook/home-month'] = new Error('Try again.');
  [before, after] = page.all('.heat-arrow');
  await before.happens('click');
  assert.deepEqual([month(page), page.querySelector('.status')!.textContent], ['January 2027', 'Try again.']);
  answers['/api/notebook/home-month'] = (m: string) => ({ month: m, days: [] });
  await after.happens('click');
  await after.happens('click');
  assert.deepEqual([month(page), page.querySelector('.status')!.textContent, after.disabled], ['March 2027', '', true]);
  asked = [];
  await draw(home());
  assert.ok(!asked.some((u) => u.includes('home-month')), 'left on this month, it asks for no other');
});

test('quick clicks on an arrow count each one, and never go past this month', async () => {
  const month = () => body.querySelector('.heat-top')!.querySelector('strong')!.textContent;
  // The first answer comes after the second one.
  let wait = 20;
  const answer = (m: string) => new Promise((r) => setTimeout(() => r({ month: m, days: [] }), wait -= 8));
  answers['/api/notebook/home-month'] = answer;
  const page = await draw(home());
  const [before, after] = page.all('.heat-arrow');
  await Promise.all([before.happens('click'), before.happens('click')]);
  await new Promise((r) => setTimeout(r, 25));
  assert.equal(month(), 'January 2027');
  answers['/api/notebook/home-month'] = new Error('Try again.');
  await before.happens('click');
  answers['/api/notebook/home-month'] = (m: string) => ({ month: m, days: [] });
  await after.happens('click');
  assert.equal(month(), 'February 2027', 'what failed is not counted');
  await before.happens('click');
  asked = [];
  await Promise.all([after.happens('click'), after.happens('click'), after.happens('click')]);
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual([month(), asked.length], ['March 2027', 2]);
});
