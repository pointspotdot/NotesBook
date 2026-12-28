// SPDX-License-Identifier: GPL-3.0-or-later
// A section on a calendar as it is drawn in the notebook, and what its buttons ask the service for.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { type FakeElement, body } from './fakePage.ts';

// @ts-expect-error: a page's module, plain JavaScript.
const { showCalendar } = await import('../src/settings/static/page/calendarpage.js');
// @ts-expect-error: a page's module, plain JavaScript.
const { dayOf, longDay, monthName } = await import('../src/settings/static/page/notebookdates.js');
// @ts-expect-error: a page's module, plain JavaScript.
const { months } = await import('../src/settings/static/page/notebookparts.js');
// @ts-expect-error: a page's module, plain JavaScript.
const app = await import('../src/settings/static/page/notebookapp.js');

const place = (globalThis as any).location as { hash: string };
const now = new Date();
/** The month `by` months from this one. */
const at = (by: number): string => dayOf(new Date(now.getFullYear(), now.getMonth() + by, 1)).slice(0, 7);
let asked: string[];
let sent: [string, any][];
let answers: Record<string, any>;
beforeEach(() => {
  asked = [];
  sent = [];
  answers = {};
  place.hash = '';
  months.clear();
  globalThis.fetch = (async (url: string, options?: { body: string }) => {
    if (options) sent.push([url, JSON.parse(options.body)]);
    else asked.push(url);
    const found = answers[url.split('?')[0]] ?? { days: [], undated: [] };
    const answer = await (typeof found === 'function' ? found(url) : found);
    return new Response(JSON.stringify(answer instanceof Error ? { error: answer.message } : answer), { status: answer instanceof Error ? 400 : 200 });
  }) as typeof fetch;
});

async function draw(more: object = {}): Promise<FakeElement> {
  app.setBook({ language: 'en', readOnly: false, today: 'Daily/x.md', habits: 'Habits.md', dividers: [{ folder: 'Daily', name: 'Daily', colour: 1 }], own: [], closed: [], ...more });
  app.setLanguage('en');
  await showCalendar('Daily', app.nextTurn(), {
    turnTo: (_on: string, _colour: string, ...content: any[]) => body.replaceChildren(...content.flat().filter(Boolean)),
    folderTop: () => null,
  });
  return body;
}
const title = () => body.querySelector('.month')!.querySelector('h2')!.textContent;
const buttons = () => body.querySelector('.month')!.all('button');
const settled = () => new Promise((r) => setTimeout(r, 5));

test('the days with a note open it, and what else the day has is beside it; the same in a list', async () => {
  const [first, second] = [`${at(0)}-01`, `${at(0)}-02`];
  answers['/api/notebook/month'] = { days: [{ date: first, note: `Daily/${first}.md`, text: 'Snow.', others: [] }, { date: second, others: [{ note: `Daily/${second} Trip.md`, name: `${second} Trip` }] }], undated: [] };
  const page = await draw();
  assert.equal(title(), monthName(at(0)));
  assert.deepEqual(page.all('.words').map((x) => x.textContent), ['Snow.']);
  assert.equal(page.querySelector('.other')!.textContent, 'Trip');
  const list = page.querySelector('.days')!;
  assert.deepEqual(list.all('a').map((a) => a.getAttribute('href')), [`#/note/${encodeURIComponent(`Daily/${first}.md`)}`, `#/note/${encodeURIComponent(`Daily/${second} Trip.md`)}`]);
  assert.ok(list.children[0].textContent.startsWith(longDay(first)) && list.children[0].textContent.includes('Snow.') && list.children[1].textContent.includes(`${second} Trip`));
  assert.ok(!page.textContent.includes(app.w.otherNotes));
});

test('the notes of no day are under it, by chapter', async () => {
  answers['/api/notebook/month'] = { days: [], undated: [{ name: 'Old', notes: [{ note: 'Daily/Old/a.md', name: 'a', changed: '2020-01-02T10:00:00Z' }] }] };
  assert.deepEqual((await draw()).all('h2').map((h) => h.textContent), [monthName(at(0)), app.w.otherNotes, 'Old']);
});

test('a day without a note says so and makes it', async () => {
  const page = await draw();
  await page.querySelector('.day')!.happens('click');
  const empty = page.querySelector('.empty-day')!;
  assert.ok(empty.textContent.includes(app.w.noNoteYet));
  answers['/api/notebook/day'] = new Error('No template.');
  await empty.saying('button', app.w.makeDay).happens('click');
  assert.equal(empty.querySelector('.status')!.textContent, 'No template.');
  answers['/api/notebook/day'] = { note: 'Daily/new.md' };
  await empty.saying('button', app.w.makeDay).happens('click');
  assert.deepEqual([sent.at(-1), place.hash], [['/api/notebook/day', { date: `${at(0)}-01` }], '#/note/Daily%2Fnew.md']);
  await buttons()[0].happens('click');
  assert.equal(page.querySelector('.empty-day'), null, 'gone with the month');
  await (await draw({ readOnly: true })).querySelector('.day')!.happens('click');
  assert.equal(body.querySelector('.empty-day')!.querySelector('button'), null);
});

test('the arrows, the way back, and the month it was left on', async () => {
  await draw();
  const [before, , back] = buttons();
  assert.equal(back.disabled, true);
  await before.happens('click');
  assert.deepEqual([title(), back.disabled], [monthName(at(-1)), false]);
  assert.ok(asked.at(-1)!.endsWith(`month?folder=Daily&month=${at(-1)}`));
  await draw();
  assert.equal(title(), monthName(at(-1)));
  await buttons()[2].happens('click');
  assert.deepEqual([title(), buttons()[2].disabled], [monthName(at(0)), true]);
  await buttons()[1].happens('click');
  assert.equal(title(), monthName(at(1)), 'there may be notes of days to come');
  answers['/api/notebook/month'] = new Error('Try again.');
  await buttons()[0].happens('click');
  assert.ok(title() === monthName(at(1)) && body.textContent.includes('Try again.'));
});

test('quick clicks on an arrow count each one', async () => {
  await draw();
  const [before] = buttons();
  await Promise.all([before.happens('click'), before.happens('click'), before.happens('click')]);
  await settled();
  assert.equal(title(), monthName(at(-3)));
});

test('only the calendar of the daily notes has the way to the habits', async () => {
  assert.equal((await draw()).querySelector('.to-habits')!.querySelector('a')!.getAttribute('href'), '#/note/Habits.md');
  assert.equal((await draw({ today: 'Journal/x.md' })).querySelector('.to-habits'), null);
  assert.equal((await draw({ habits: '' })).querySelector('.to-habits'), null);
});

test('an answer that comes after another page was opened draws nothing', async () => {
  await draw();
  answers['/api/notebook/month'] = () => settled().then(() => ({ days: [], undated: [] }));
  const click = buttons()[0].happens('click');
  app.nextTurn();
  await click;
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(title(), monthName(at(0)));
});

test('one opened while another page is asked for is not shown', async () => {
  body.replaceChildren();
  answers['/api/notebook/month'] = () => {
    app.nextTurn();
    return { days: [], undated: [] };
  };
  await draw();
  assert.deepEqual([body.children.length, months.size], [0, 0]);
});
