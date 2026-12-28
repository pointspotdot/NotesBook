// SPDX-License-Identifier: GPL-3.0-or-later
// A week's review as it is drawn in the notebook, and what its buttons ask the service for. What the note says is read in
// notebookWeek.test.ts.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { FakeElement, body, document } from './fakePage.ts';
import type { WeekPage } from '../src/notebookWeek.ts';

// @ts-expect-error: a page's module, plain JavaScript.
const { showWeek } = await import('../src/settings/static/page/weekpage.js');
// @ts-expect-error: a page's module, plain JavaScript.
const { dayOf, longDay } = await import('../src/settings/static/page/notebookdates.js');
// @ts-expect-error: a page's module, plain JavaScript.
const app = await import('../src/settings/static/page/notebookapp.js');

const NOTE = 'Reviews/2026-W51 Review.md';
let sent: [string, any][];
let answers: Record<string, any>;
/** What the page gave notebook.js: the text to keep, and the menu. */
let kept: any;
let items: () => { text: string; run?: () => void; href?: string }[];
let whole: string[];
let on: string;
beforeEach(() => {
  sent = [];
  answers = {};
  whole = [];
  document.activeElement = null;
  app.setLive(null);
  globalThis.fetch = (async (url: string, options?: { body: string }) => {
    if (options) sent.push([url, JSON.parse(options.body)]);
    const answer = answers[url.split('?')[0]] ?? { ok: true };
    return new Response(JSON.stringify(answer instanceof Error ? { error: answer.message } : answer), { status: answer instanceof Error ? 400 : 200 });
  }) as typeof fetch;
});

const week = (more: object = {}) => ({ n: 51, from: '2026-12-14', to: '2026-12-20', numbers: [], days: [], issues: [], clears: false, inboxes: [], overdue: [], next: null, stalled: [], habits: [], cards: [], ...more }) as unknown as WeekPage;
async function draw(p: WeekPage, more: object = {}): Promise<FakeElement> {
  answers['/api/notebook/week'] = p;
  app.setBook({ language: 'en', readOnly: false, dividers: [{ folder: 'Reviews', name: 'Reviews', colour: 4 }], own: [], closed: [], taskLists: ['home'], ...more });
  app.setLanguage('en');
  await showWeek(NOTE, app.nextTurn(), 'text', {
    turnTo: (at: string, _colour: string, ...content: any[]) => { on = at; body.replaceChildren(...content.flat().filter(Boolean)); },
    wayBack: () => Object.assign(new FakeElement('a'), { hash: '#/in/Reviews' }),
    writing: () => ({ dom: new FakeElement('textarea') }),
    askImages: () => {},
    askFiles: () => {},
    places: () => [{ text: 'rename' }],
    more: (its: typeof items) => { items = its; return new FakeElement('div'); },
    whole: (note: string) => whole.push(note),
    keep: (its: any) => { kept = its; },
  });
  return body;
}
const settled = () => new Promise((r) => setTimeout(r, 5));
const headings = () => body.querySelector('.week')!.all('h2').map((h) => h.textContent);
const labelled = (label: string) => {
  const found = body.all('button').find((b) => b.getAttribute('aria-label') === label);
  assert.ok(found, `no button is called ${label}`);
  return found;
};

test('its top: the number, the days, the weeks beside it and the menu', async () => {
  const w = app.w;
  let page = await draw(week({ before: 'Reviews/2026-W50 Review.md' }));
  assert.equal(page.querySelector('h1')!.textContent, w.weekNumber(51));
  assert.match(page.querySelector('.named')!.textContent, /14.+20 December 2026/);
  assert.deepEqual(page.all('.heat-arrow').map((a) => a.getAttribute('href')), [`#/note/${encodeURIComponent('Reviews/2026-W50 Review.md')}`, null]);
  assert.deepEqual(items().map((x) => x.text), [w.addImage, w.addFile, w.showEverything, w.openObsidian, w.weekSettings, 'rename']);
  items()[2].run!();
  assert.deepEqual([whole, on, headings()], [[NOTE], 'in:Reviews', []]);
  page = await draw(week(), { readOnly: true, dividers: [] });
  assert.deepEqual([items().map((x) => x.text), on], [[w.showEverything, w.openObsidian, w.weekSettings], 'today']);
});

test('the days open their notes, and today opens Today', async () => {
  const w = app.w;
  const today = dayOf(new Date());
  const day = (date: string, more: object = {}) => ({ date, events: 0, tasks: 0, making: false, ...more });
  const page = await draw(week({ numbers: ['4 tasks', '3 events'], days: [day('2020-12-14', { note: 'Daily/2020-12-14', words: 'Snow.', events: 2, tasks: 1, making: true }), day('2020-12-15'), day(today, { note: 'x' })] }));
  const [first, second, third] = page.querySelector('.week-days')!.children;
  assert.ok(first.textContent.endsWith('Snow.📅 2  ✅ 1  🧶'));
  assert.deepEqual([first.querySelector('a')!.getAttribute('href'), first.querySelector('a')!.getAttribute('aria-label')], ['#/note/Daily%2F2020-12-14.md', `${longDay('2020-12-14')}: Snow.`]);
  assert.equal(second.querySelector('a'), null);
  assert.deepEqual([third.querySelector('a')!.getAttribute('href'), third.getAttribute('aria-current')], ['#/today', 'date']);
  assert.deepEqual([headings(), page.textContent.includes('4 tasks  ·  3 events')], [[w.weekDays], true]);
});

test('for an older week, what was to clear then; there is nothing to press', async () => {
  const w = app.w;
  const page = await draw(week({ clears: true, inboxes: [{ name: 'a', count: 12 }, { name: 'b', count: 1 }], overdue: [{ title: 'Renew', list: 'House', due: '1 Dec' }] }));
  assert.deepEqual(headings(), [`${w.weekToClear} · 14`]);
  assert.ok(page.textContent.includes(w.inboxWaits(13)) && page.textContent.includes('Renew') && page.textContent.includes('1 Dec'));
  const top = page.querySelector('.week')!;
  assert.deepEqual([top.all('input').length, top.all('.button').length], [0, 0]);
  assert.ok((await draw(week({ clears: true }))).textContent.includes(w.weekAllClear));
  const unread = await draw(week({ clears: true, unread: 'Google was not read.' }));
  assert.ok(unread.textContent.includes('Google was not read.') && !unread.textContent.includes(w.weekAllClear));
});

const late = (id: string, more: object = {}) => ({ id, list: 'home', listName: 'Home', title: `Task ${id}`, due: '2026-12-01', checked: false, ...more });

test('for the last one, what is to clear now: a tick is kept, or taken back with what went wrong', async () => {
  const w = app.w;
  const page = await draw(week({ clears: true, inboxes: [{ name: 'a', count: 9 }], now: { date: '2026-12-28', notes: 2, overdue: [late('a'), late('b', { list: '' }), late('c', { repeats: true }), late('d', { url: 'https://example.com/d' }), late('')] } }));
  assert.deepEqual(headings(), [`${w.weekToClear} · 7`]);
  assert.equal(page.querySelector('.week')!.querySelector('a')!.getAttribute('href'), '#/inbox');
  const rows = page.all('.task').slice(1);
  // The bin and the pencil: neither for a loose one, and what repeats or is Linear's isn't deleted here.
  assert.deepEqual(rows.map((r) => [r.all('input').length, r.all('button').length]), [[1, 2], [1, 1], [1, 1], [1, 1], [0, 0]]);
  const box = rows[0].querySelector('input')!;
  box.checked = true;
  await box.happens('change');
  assert.deepEqual(sent.at(-1), ['/api/notebook/tick', { date: '2026-12-28', list: 'home', id: 'a', title: 'Task a', checked: true }]);
  assert.ok(rows[0].querySelector('.line')!.classList.contains('ticked'));
  answers['/api/notebook/task'] = new Error('Not there.');
  const other = rows[1].querySelector('input')!;
  other.checked = true;
  await other.happens('change');
  assert.deepEqual([sent.at(-1)![0], other.checked, other.disabled, page.querySelector('.status')!.textContent], ['/api/notebook/task', false, false, 'Not there.']);
  box.checked = false;
  await box.happens('change');
  assert.deepEqual([rows[0].querySelector('.line')!.classList.contains('ticked'), page.querySelector('.status')!.textContent], [false, '']);
  const read = await draw(week({ clears: true, now: { date: 'x', notes: 0, overdue: [late('a')] } }), { readOnly: true });
  assert.equal(read.querySelector('.week')!.querySelector('input'), null);
});

const project = (name: string, more: object = {}) => ({ note: `Projects/${name}`, name, says: '45 days', about: [], ...more });

test('a stalled project takes an update, or is paused or finished, and then says so', async () => {
  const w = app.w;
  const page = await draw(week({ stalled: [project('Scarf', { about: [{ name: 'Last update', text: '4 Nov' }] }), project('Hat', { did: 'Paused' }), project('Shelf', { asked: 'pause' })] }));
  assert.deepEqual(headings(), [`${w.weekStalled} · 3`]);
  const [scarf, hat, shelf] = page.querySelector('.week-projects')!.children;
  assert.ok(scarf.textContent.includes('Last update: 4 Nov'));
  assert.deepEqual([hat, shelf].map((x) => [x.querySelector('.did')!.textContent, x.all('button').length]), [['✓ Paused', 0], [w.weekAsked, 0]]);
  answers['/api/notebook/week-project'] = new Error('Write something first.');
  await scarf.querySelector('form')!.happens('submit');
  assert.equal(page.querySelector('.status')!.textContent, 'Write something first.');
  assert.equal(labelled(`${w.save}: Scarf`).disabled, false);
  scarf.querySelector('input')!.value = 'New wool';
  answers['/api/notebook/week-project'] = { ok: true };
  answers['/api/notebook/week'] = week({ stalled: [project('Scarf', { did: 'Updated' })] });
  await scarf.querySelector('form')!.happens('submit');
  await settled();
  assert.deepEqual(sent.at(-1), ['/api/notebook/week-project', { note: NOTE, project: 'Projects/Scarf', action: 'update', text: 'New wool' }]);
  assert.deepEqual([page.querySelector('.did')!.textContent, page.querySelector('.status')!.textContent], ['✓ Updated', '']);
  await draw(week({ stalled: [project('Scarf')] }));
  await labelled(`${w.weekPause}: Scarf`).happens('click');
  await settled();
  assert.deepEqual(sent.at(-1), ['/api/notebook/week-project', { note: NOTE, project: 'Projects/Scarf', action: 'pause' }]);
  assert.equal((await draw(week({ stalled: [project('Scarf')] }), { readOnly: true })).querySelector('.week-projects')!.querySelector('button'), null);
});

test('an update being written in one project is not lost when another is paused, which says so', async () => {
  const w = app.w;
  const page = await draw(week({ stalled: [project('Scarf'), project('Hat')] }));
  const text = page.querySelector('.week-projects')!.querySelector('input')!;
  text.value = 'Half a senten';
  answers['/api/notebook/week'] = week({ stalled: [project('Scarf'), project('Hat', { did: 'Paused' })] });
  await labelled(`${w.weekPause}: Hat`).happens('click');
  await settled();
  assert.equal(sent.at(-1)![1].project, 'Projects/Hat');
  assert.equal(page.querySelector('.week-projects')!.querySelector('input'), text, 'the same field, with its words');
  assert.deepEqual(page.querySelector('.week-projects')!.all('.did').map((x) => x.textContent), ['✓ Paused']);
  assert.equal(page.querySelector('.week-projects')!.children.length, 2);
});

test('the issues, the habits, the titles and the next week', async () => {
  const w = app.w;
  const page = await draw(week({
    issues: [{ issue: 'ENG-7', url: 'https://example.com/7', title: 'Draw it', day: '18 Dec' }],
    habits: [{ name: 'Read', strip: '✓·-█▁', done: 5, of: 7, more: '3 days' }],
    cards: [{ name: 'Road', note: 'Media/Road.md', says: '3 days', kind: 'book' }, { name: 'Lamp', made: true, says: '' }, { name: 'Loose', says: '' }],
    next: [{ day: 'Mon', says: [{ text: '18:00 ' }, { text: 'Assembly', note: 'Club/Assembly' }] }, { says: [{ text: 'Holiday' }] }],
  }));
  assert.deepEqual(headings(), [`${w.weekIssues} · 1`, w.habits, w.weekCards, w.weekNext]);
  assert.equal(page.querySelector('.its-page')!.getAttribute('href'), 'https://example.com/7');
  const marks = page.querySelector('.week-marks')!.children;
  assert.deepEqual(marks.map((m) => m.className), ['yes', '', 'rest', 'bar', 'bar']);
  assert.deepEqual(marks.slice(3).map((m) => (m.style as any).height), ['16px', '2px']);
  assert.ok(page.querySelector('.week-habits')!.textContent.includes(`${w.weekOf(5, 7)}3 days`));
  assert.deepEqual(page.querySelector('.week-cards')!.children.map((x) => [x.querySelector('.photo')!.textContent, x.querySelector('a')?.getAttribute('href')]), [['📖', '#/note/Media%2FRoad.md'], ['🧶', undefined], ['🎬', undefined]]);
  assert.ok(page.querySelector('.two'), 'side by side');
  assert.deepEqual(page.querySelector('.week-next')!.children.map((x) => x.textContent), ['Mon18:00 Assembly', 'Holiday']);
  assert.equal(page.querySelector('.week-next')!.querySelector('a')!.getAttribute('href'), '#/note/Club%2FAssembly.md');
  const bare = await draw(week({ next: [], cards: [{ name: 'Road', says: '' }] }));
  assert.ok(bare.textContent.includes(w.weekNoneNext) && !bare.querySelector('.two'));
});

test('the note says when something is written above, and a review that changed is read again', async () => {
  const page = await draw(week());
  const above = page.all('p').find((p) => p.textContent.startsWith(app.w.weekAbove))!;
  assert.equal(above.hidden, true);
  const review = '%% vault-sync:start review %%\nx\n%% vault-sync:end review %%\n';
  answers['/api/notebook/week'] = week({ next: [] });
  kept.changed(`Mine.\n${review}`, { before: `Mine.\n${review}` });
  await settled();
  assert.deepEqual([above.hidden, headings()], [false, []], 'the first text is the one already read');
  await above.querySelector('button')!.happens('click');
  assert.deepEqual(whole, [NOTE]);
  kept.changed(review, { before: review });
  await settled();
  assert.deepEqual([above.hidden, headings()], [true, [app.w.weekNext]]);
  (globalThis as any).location.hash = '';
  kept.gone();
  assert.equal((globalThis as any).location.hash, '#/in/Reviews');
});

test('one opened while another page is asked for is not shown', async () => {
  await draw(week());
  body.replaceChildren();
  const real = globalThis.fetch;
  globalThis.fetch = (async (url: string) => {
    app.nextTurn();
    return real(url);
  }) as typeof fetch;
  await draw(week());
  assert.equal(body.children.length, 0);
});
