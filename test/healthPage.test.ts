// SPDX-License-Identifier: GPL-3.0-or-later
// The health page as it is drawn in the notebook, and what its buttons ask the service for.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { type FakeElement, body } from './fakePage.ts';
import type { HealthMonth, HealthPage } from '../src/notebookHealth.ts';
import { localDate } from '../src/dates.ts';

// @ts-expect-error: a page's module, plain JavaScript.
const { showHealth } = await import('../src/settings/static/page/healthpage.js');
// @ts-expect-error: a page's module, plain JavaScript.
const app = await import('../src/settings/static/page/notebookapp.js');

const TODAY = localDate(new Date());
const month = (more: Partial<HealthMonth> = {}): HealthMonth => ({
  month: TODAY.slice(0, 7), days: [{ date: TODAY, workouts: ['Run'], steps: 9000 }], sessions: 1, minutes: 75, before: { month: '2026-01', sessions: 0, minutes: 0 }, workouts: [], log: null, own: null, ...more,
});
const health = (more: Partial<HealthPage> = {}): HealthPage => ({
  week: [{ date: TODAY, workouts: ['Run'], steps: 9000 }], marks: { steps: [], sleep: [] }, habits: [], ticks: [], month: month(), medication: null, routine: null, goals: null,
  appointments: { coming: [], past: [] }, notes: [], others: [], months: [], phone: [], ...more,
});
const PLAN = { note: 'Health/Plan.md', words: [], plan: [{ name: 'Legs', days: [new Date().getDay()], exercises: ['Squats'] }, { name: 'Arms', days: [], exercises: [] }] };

/** What was asked for, and what the service answers. */
let sent: [string, any][];
let answers: Record<string, unknown>;
let shown: number;
let books: unknown[][];

beforeEach(() => {
  sent = [];
  answers = {};
  shown = 0;
  books = [];
  globalThis.fetch = (async (url: string, options?: { body: string }) => {
    if (options) sent.push([url, JSON.parse(options.body)]);
    const answer = answers[url.split('?')[0]] ?? { ok: true };
    return new Response(JSON.stringify(answer instanceof Error ? { error: answer.message } : answer), { status: answer instanceof Error ? 400 : 200 });
  }) as typeof fetch;
});

async function draw(p: HealthPage, readOnly = false): Promise<FakeElement> {
  answers['/api/notebook/health'] = p;
  answers['/api/today'] ??= { date: TODAY, habits: [] };
  app.setBook({ language: 'en', readOnly, dividers: [{ folder: 'Health', colour: 3 }], own: [], closed: [] });
  app.setLanguage('en');
  await showHealth('Health', app.nextTurn(), {
    turnTo: (_on: string, _colour: string, ...content: any[]) => body.replaceChildren(...content.flat().filter(Boolean)),
    folderTop: () => null,
    again: async () => void shown++,
    openBook: (...asked: unknown[]) => void books.push(asked),
  });
  return body;
}
const titles = (page: FakeElement) => page.all('h2').map((h) => h.childNodes[0]);

test('an almost empty page says so, and shows only the parts there are', async () => {
  const page = await draw(health());
  assert.ok(titles(page).includes('The last 7 days') && titles(page).includes('Appointments'));
  for (const absent of ['Cycle', 'Medication', 'Goals']) assert.ok(!titles(page).includes(absent), absent);
  assert.ok(page.textContent.includes('No workouts this month.'));
  assert.ok(page.textContent.includes('1 h 15 min'));
});

test("a workout's links open the PDF at its page, and the video", async () => {
  answers['/api/notebook/find-book'] = { book: 'Health/_files/Course.pdf' };
  const links = ['[[Course.pdf#page=20|exercises]] · [full video](https://example.com/v)'];
  const page = await draw(health({ routine: { ...PLAN, plan: [{ name: 'Legs', days: [], links, exercises: ['Squats, see https://example.com/s.'] }] } }));
  assert.equal(page.querySelector('.plan-links')!.textContent, 'exercises · full video');
  await page.saying('button', 'exercises').happens('click');
  assert.deepEqual(books, [['Health/_files/Course.pdf', '20', 'Health']]);
  const web = page.querySelector('.plan')!.all('a');
  assert.deepEqual(web.map((a) => [a.textContent, a.getAttribute('href')]), [['full video', 'https://example.com/v'], ['https://example.com/s', 'https://example.com/s']]);
  assert.equal(page.querySelector('.said-lines')!.textContent, 'Squats, see https://example.com/s.');
  answers['/api/notebook/find-book'] = { book: null };
  await page.saying('button', 'exercises').happens('click');
  assert.ok(page.textContent.includes('Course.pdf'), 'one that is not there is said');
});

test('a notebook that only reads has nothing to write with', async () => {
  const workouts = [{ date: TODAY, title: 'Run', words: 'Fine.', energy: 4, n: 0, record: 'Walking 18 min' }] as HealthMonth['workouts'];
  const page = await draw(health({ routine: PLAN, medication: { note: 'Health/M.md', now: null, changes: [] }, month: month({ log: 'Health/Log.md', workouts }) }), true);
  for (const writes of ['.adds', '.energy', '.plan-join', 'input.typed-here', 'textarea.typed-here']) assert.equal(page.all(writes).length, 0, writes);
  assert.ok(page.textContent.includes('Fine.') && page.textContent.includes('4/5'));
});

test("a workout's energy: a click keeps it, the same again takes it away, and a failure is said there", async () => {
  const page = await draw(health({ month: month({ log: 'Health/Log.md', workouts: [{ date: TODAY, title: 'Run', words: '', n: 2 }] as HealthMonth['workouts'] }) }));
  const three = page.querySelector('.energy')!.saying('button', '3');
  await three.happens('click');
  assert.deepEqual(sent.at(-1), ['/api/notebook/training', { date: TODAY, n: 2, energy: 3 }]);
  assert.equal(three.getAttribute('aria-pressed'), 'true');
  await three.happens('click');
  assert.equal(sent.at(-1)![1].energy, 0);
  assert.equal(three.getAttribute('aria-pressed'), 'false');
  answers['/api/notebook/training'] = new Error('Try again.');
  await three.happens('click');
  assert.equal(three.getAttribute('aria-pressed'), 'false');
  assert.ok(page.querySelector('.workout')!.textContent.includes('Try again.'));
});

test("today's workout of the plan is open, and is marked as done", async () => {
  const page = await draw(health({ routine: PLAN }));
  const [legs, arms] = page.querySelector('.plan')!.children;
  assert.deepEqual([legs, arms].map((x) => x.querySelector('details')!.getAttribute('open') !== null), [true, false]);
  await legs.saying('button', 'I did this workout').happens('click');
  assert.deepEqual(sent, [['/api/notebook/plan-done', { divider: 'Health', name: 'Legs', date: TODAY }]]);
  assert.equal(shown, 1, 'the page is shown again');
});

test('a workout of the plan that could not be marked can be tried again', async () => {
  const page = await draw(health({ routine: PLAN }));
  answers['/api/notebook/plan-done'] = new Error('Not now.');
  const button = page.saying('button', 'I did this workout');
  await button.happens('click');
  assert.equal(button.disabled, false);
  assert.ok(page.querySelector('.plan')!.textContent.includes('Not now.'));
  assert.equal(shown, 0);
});

test('what the phone recorded is joined to a workout of the plan', async () => {
  const workouts = [{ date: TODAY, title: 'Walking', words: 'Sunny.', n: 0, record: 'Walking 18 min' }] as HealthMonth['workouts'];
  const page = await draw(health({ routine: PLAN, month: month({ log: 'Health/Log.md', workouts }) }));
  const pick = page.querySelector('.plan-join')!.querySelector('select')!;
  assert.deepEqual(pick.options.map((o) => o.value), ['', 'Legs', 'Arms']);
  pick.value = 'Legs';
  await pick.happens('change');
  assert.deepEqual(sent, [['/api/notebook/plan-join', { divider: 'Health', date: TODAY, n: 0, name: 'Legs', was: 'Sunny.' }]]);
});

test('the cycle is hidden and shown again', async () => {
  const course = { property: 'period', day: 5, length: 28, bleeding: 4, periods: [{ start: '2026-01-02', end: '2026-01-05' }], during: {}, others: {} } as unknown as HealthPage['course'];
  const page = await draw(health({ course }));
  assert.equal(page.querySelector('.cycle-bar')!.children.length, 28);
  await page.saying('button', 'Hide').happens('click');
  assert.deepEqual(sent, [['/api/notebook/cycle', { hidden: true }]]);
  assert.equal(page.querySelector('.cycle-bar'), null);
  await page.saying('button', app.w.showAgain).happens('click');
  assert.deepEqual(sent.at(-1), ['/api/notebook/cycle', { hidden: false }]);
  assert.equal(shown, 1);
});

const ago = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return localDate(d); };

test('one of the last periods gets another first day', async () => {
  const course = { property: 'period', day: 12, bleeding: 4, lasts: 4, periods: [{ start: ago(11), end: ago(8) }] } as unknown as HealthPage['course'];
  const page = await draw(health({ course }));
  const row = page.querySelector('.periods')!.querySelector('li')!;
  assert.ok(row.textContent.includes('4 days'));
  const [first, last] = row.all('input');
  assert.deepEqual([first.value, last.value], [ago(11), ago(8)]);
  first.value = ago(13);
  await first.happens('change');
  assert.equal(last.value, ago(8), 'only the first day changes');
  await row.querySelector('form')!.happens('submit');
  assert.deepEqual(sent, [['/api/notebook/period', { from: ago(13), to: ago(8), was: { from: ago(11), to: ago(8) } }]]);
  assert.equal(shown, 1);
  for (const [c, readOnly] of [[course, true], [{ ...course, property: undefined }, false]] as const) {
    assert.equal((await draw(health({ course: c as HealthPage['course'] }), readOnly)).querySelector('.periods')!.querySelector('form'), null, 'nowhere to write it');
  }
});

test('the last day of a new period is suggested, up to today, until one is chosen', async () => {
  const course = { property: 'period', bleeding: 0, lasts: 5, periods: [] } as unknown as HealthPage['course'];
  let form = (await draw(health({ course }))).querySelector('.period-form')!;
  const [first, last] = form.all('input');
  assert.equal(last.value, TODAY);
  assert.ok(form.querySelector('.period-usual')!.textContent.includes('about 5 days'));
  first.value = ago(20);
  await first.happens('change');
  assert.equal(last.value, ago(16));
  first.value = ago(2);
  await first.happens('change');
  assert.equal(last.value, TODAY, 'not a day that is still to come');
  last.value = ago(1);
  await last.happens('change');
  first.value = ago(10);
  await first.happens('change');
  assert.equal(last.value, ago(1));
  form.querySelector('select')!.value = 'off';
  await form.querySelector('select')!.happens('change');
  assert.ok(form.querySelector('.period-usual')!.hidden, 'nothing to suggest for days taken out');
  form = (await draw(health({ course: { ...course!, lasts: undefined } }))).querySelector('.period-form')!;
  assert.ok(form.querySelector('.period-usual')!.hidden);
});

test('another month is asked for and drawn, but not once the page was left', async () => {
  const page = await draw(health());
  const before = month({ month: '2026-01', sessions: 7 });
  answers['/api/notebook/health-month'] = before;
  await page.saying('button', '‹').happens('click');
  assert.ok(titles(page).includes('January 2026') && page.textContent.includes('7 workouts'));
  answers['/api/notebook/health-month'] = { ...before, month: '2025-12' };
  const click = page.saying('button', '‹').happens('click');
  app.nextTurn();
  await click;
  assert.ok(titles(page).includes('January 2026'));
});

test('what is typed in the note of the month is saved, with what was there before', async () => {
  const page = await draw(health({ month: month({ own: { note: 'Health/Month.md', fields: [{ name: 'Weight', value: '60 kg' }], felt: null } }) }));
  const box = page.querySelector('.measures')!.querySelector('input')!;
  box.value = '61 kg';
  await box.happens('change');
  assert.deepEqual(sent, [['/api/notebook/month-note', { note: 'Health/Month.md', field: 'Weight', value: '61 kg', was: '60 kg' }]]);
});

test('quick clicks on the arrows of the month count each one, and never go past this month', async () => {
  const page = await draw(health({ month: month({ month: '2020-03' }) }));
  const title = () => page.querySelector('.month')!.querySelector('h2')!.textContent;
  const [before, after] = page.querySelector('.month')!.all('button');
  const asked: string[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (url: string) => {
    asked.push(url);
    answers['/api/notebook/health-month'] = month({ month: url.split('month=')[1] });
    return real(url);
  }) as typeof fetch;
  await Promise.all([before.happens('click'), before.happens('click')]);
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(title(), 'January 2020');
  await page.querySelector('.month')!.all('button')[2].happens('click');
  asked.length = 0;
  await after.happens('click');
  assert.deepEqual(asked, []);
});
