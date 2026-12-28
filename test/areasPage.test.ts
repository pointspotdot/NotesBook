// SPDX-License-Identifier: GPL-3.0-or-later
// An area's page as it is drawn in the notebook, and what its buttons ask the service for.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { type FakeElement, body, document } from './fakePage.ts';
import type { Area, AreaPage, DatedNote } from '../src/notebookArea.ts';

// @ts-expect-error: a page's module, plain JavaScript.
const { showArea } = await import('../src/settings/static/page/areaspage.js');
// @ts-expect-error: a page's module, plain JavaScript.
const { showTasks } = await import('../src/settings/static/page/taskspage.js');
// @ts-expect-error: a page's module, plain JavaScript.
const { dayOf } = await import('../src/settings/static/page/notebookdates.js');
// @ts-expect-error: a page's module, plain JavaScript.
const app = await import('../src/settings/static/page/notebookapp.js');

const place = (globalThis as any).location as { hash: string };
let sent: [string, any][];
/** What the Inbox's tab says waits. */
let inTab = 0;
let answers: Record<string, any>;
beforeEach(() => {
  sent = [];
  answers = {};
  place.hash = '';
  globalThis.fetch = (async (url: string, options?: { body: string }) => {
    if (options) sent.push([url, JSON.parse(options.body)]);
    const found = answers[url.split('?')[0]] ?? { ok: true };
    const answer = typeof found === 'function' ? found(options && JSON.parse(options.body)) : found;
    return new Response(JSON.stringify(answer instanceof Error ? { error: answer.message } : answer), { status: answer instanceof Error ? 400 : 200 });
  }) as typeof fetch;
});

const D = 'Club';
const from = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return dayOf(d) as string;
};
const note = (name: string, more: object = {}, dir = 'Inbox') => ({ note: `${D}/${dir}/${name}.md`, name, changed: '2020-02-03T12:00:00Z', ...more }) as DatedNote;
const area = (more: Partial<Area> = {}): Area => ({
  folder: D, name: '', notes: [], coming: [], inbox: [], projects: [], roles: [], events: [], meetings: [], writing: [], ideas: [], makes: [],
  places: [{ folder: `${D}/Events`, name: 'Events' }, { folder: `${D}/Ideas`, name: 'Ideas' }], eventsIn: `${D}/Events`, ...more,
});
async function draw(areas: Area[], page: Partial<AreaPage> = {}, more: object = {}): Promise<FakeElement> {
  answers['/api/notebook/area'] = { areas, others: [], tasks: [], ...page };
  app.setBook({ language: 'en', readOnly: false, dividers: [{ folder: D, name: D, colour: 2 }, { folder: 'Tasks', name: 'Tasks', kind: 'tasks' }], own: [], closed: [], lists: [], waiting: 5, ...more });
  await showArea(D, app.nextTurn(), {
    turnTo: (_on: string, _colour: string, ...content: any[]) => body.replaceChildren(...content.flat().filter(Boolean)),
    folderTop: () => 'top',
    tabs: () => { inTab = app.book.waiting; },
  });
  return body;
}
const headings = (page: FakeElement) => page.all('h2').map((h) => h.textContent);

test("what's coming is said by day, the first three days and the rest when asked", async () => {
  const w = app.w;
  const page = await draw([area({ coming: [note('Meet', { date: from(0), time: '18:30', place: 'Library' }), note('Tea', { date: from(1) }), note('Fair', { date: from(1), cancelled: true }), note('Trip', { date: from(2) }), note('Party', { date: from(9) }), note('Walk', { date: from(9) })] })]);
  const days = page.querySelector('.ahead')!;
  assert.deepEqual(days.children.map((d) => d.querySelector('ul')!.children.length), [1, 2, 1]);
  assert.ok(days.children[0].querySelector('.now')!.textContent.startsWith(w.today.toLowerCase()));
  assert.ok(days.children[0].textContent.endsWith('18:30MeetLibrary'));
  assert.equal(days.querySelector('.cancelled')!.textContent, `Fair${w.cancelled}`);
  await page.saying('button', w.moreComing(2)).happens('click');
  assert.deepEqual([days.children.length, document.activeElement!.textContent], [4, 'Party']);
  assert.ok(page.querySelector('.at-a-glance')!.textContent.includes(w.comingCount(6)));
  assert.ok((await draw([area()])).textContent.includes(w.noneComing));
});

test('a note of the inbox is filed where it is chosen; it is said once, among what is coming or below', async () => {
  const w = app.w;
  const tea = note('Tea', { date: from(1) });
  const leaflet = note('Leaflet');
  const page = await draw([area({ coming: [tea], inbox: [tea, leaflet] })]);
  assert.ok(headings(page).includes(`${w.inbox} 1`));
  assert.equal(page.all('a').filter((a) => a.textContent === 'Tea').length, 1);
  const button = page.all('button').find((b) => b.getAttribute('aria-label') === w.file('Leaflet'))!;
  await button.happens('click');
  const box = page.querySelector('dialog')!;
  assert.equal(box.querySelector('[selected=""]'), null, 'without a day, no place is guessed');
  await box.saying('button', w.cancel).happens('click');
  await page.querySelector('.to-place')!.happens('click');
  assert.equal(page.querySelector('dialog')!.querySelector('[selected=""]')!.textContent, 'Events');
  await page.querySelector('dialog')!.saying('button', w.cancel).happens('click');
  await button.happens('click');
  page.querySelector('dialog')!.querySelector('select')!.value = '1';
  answers['/api/notebook/sort'] = { note: `${D}/Ideas/Leaflet.md` };
  answers['/api/notebook/area'].areas[0].inbox = [tea];
  await page.querySelector('dialog')!.querySelector('form')!.happens('submit');
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(sent, [['/api/notebook/sort', { divider: D, area: D, note: leaflet.note, to: `${D}/Ideas` }]]);
  assert.equal(page.querySelector('.just-filed')!.textContent, `${w.filed('Ideas')} Leaflet`);
  assert.equal(document.activeElement!.getAttribute('href'), `#/note/${encodeURIComponent(`${D}/Ideas/Leaflet.md`)}`);
  assert.ok(!headings(page).includes(`${w.inbox} 1`));
});

test('those with a day are filed together among the events', async () => {
  const w = app.w;
  const [tea, trip] = [note('Tea', { date: from(1) }), note('Trip', { date: from(2) })];
  const page = await draw([area({ coming: [tea, trip], inbox: [tea, trip] })]);
  await page.saying('button', w.fileAll(2, 'Events')).happens('click');
  // The second one fails: the page shows the first one gone.
  answers['/api/notebook/sort'] = (body: any) => (body.note === trip.note ? new Error('Try again.') : { note: 'x.md' });
  answers['/api/notebook/area'].areas[0].inbox = [trip];
  const box = page.querySelector('dialog')!;
  await box.querySelector('form')!.happens('submit');
  await new Promise((r) => setTimeout(r, 5));
  assert.ok(box.open && box.textContent.includes('Try again.'));
  assert.equal(inTab, 4, 'one of them is still waiting');
  assert.equal(page.all('.to-place').length, 1);
  const one = await draw([area({ coming: [tea], inbox: [tea] })]);
  assert.ok(!one.textContent.includes(w.fileAll(1, 'Events')), 'one alone has its own button');
});

test('projects and roles, with a few of their notes; a role is given a task or a note', async () => {
  const w = app.w;
  const notes = ['A', 'B', 'C', 'D', 'E', 'F'].map((n) => note(n));
  const page = await draw([area({
    projects: [{ name: 'Festival', note: `${D}/Projects/Festival.md`, says: 'A day of books.', notes }, { name: 'Bare', notes: [] }],
    roles: [{ name: 'Treasurer', note: `${D}/Roles/Treasurer/Treasurer.md`, folder: `${D}/Roles/Treasurer`, toDo: 2, notes: [] }, { name: 'Host', note: `${D}/Roles/Host.md`, notes: [] }],
  })]);
  const named = page.querySelector('.project')!.querySelector('.named')!;
  await named.saying('button', w.moreNotes(2)).happens('click');
  assert.deepEqual([named.textContent, document.activeElement!.textContent], ['ABCDEF', 'E']);
  assert.ok(page.querySelector('.show-as') !== null && page.querySelector('.roles')!.textContent.includes(w.toDoCount(2)));

  const [treasurer, host] = page.querySelector('.roles')!.children;
  const kind = treasurer.querySelector('select')!;
  const name = treasurer.querySelector('input')!;
  assert.deepEqual([kind.value, name.getAttribute('aria-label'), host.querySelector('select')!.value, host.querySelector('select')!.hidden], ['note', w.noteName, 'task', true]);
  await treasurer.querySelector('.plus')!.happens('click');
  kind.value = 'task';
  await kind.happens('change');
  assert.equal(name.getAttribute('aria-label'), w.whatToDo);
  name.value = 'Send the bill';
  answers['/api/notebook/add-to-role'] = { note: `${D}/Roles/Treasurer/Treasurer.md` };
  await treasurer.querySelector('form')!.happens('submit');
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(sent.at(-1), ['/api/notebook/add-to-role', { divider: D, area: D, role: `${D}/Roles/Treasurer`, kind: 'task', title: 'Send the bill' }]);
  assert.deepEqual([page.querySelector('.just-filed')!.textContent, document.activeElement!.textContent, place.hash], [`${w.taskAdded} Treasurer`, 'Treasurer', '']);
  const again = page.querySelector('.roles')!.children[0];
  answers['/api/notebook/add-to-role'] = { note: 'New.md' };
  await again.querySelector('form')!.happens('submit');
  assert.equal(place.hash, '#/note/New.md', 'a new note is opened');
});

test('what went by, the last one first: a few, all of them, or one kind', async () => {
  const w = app.w;
  const events = Array.from({ length: 7 }, (_, i) => note(`E${i}`, { date: `2020-01-0${i + 1}` }));
  const page = await draw([area({ events, ideas: [note('Swap', { says: 'A shelf' })] })]);
  const list = () => page.querySelector('.went-by')!.children.map((x) => x.querySelector('.name')!.textContent);
  assert.deepEqual(list(), ['SwapA shelf', 'E6', 'E5', 'E4', 'E3', 'E2']);
  await page.saying('button', w.showAll(8)).happens('click');
  assert.equal(list().length, 8);
  const [all, past] = page.querySelector('.of-lists')!.children;
  await past.happens('click');
  assert.deepEqual([list()[0], all.getAttribute('aria-pressed'), past.getAttribute('aria-pressed'), past.textContent], ['E6', 'false', 'true', `${w.pastEvents}7`]);
  assert.equal((await draw([area({ events })])).querySelector('.of-lists'), null, 'one kind only');
});

test('one button makes any of them; only an event or a meeting has a day', async () => {
  const w = app.w;
  const page = await draw([area({ makes: ['ideas', 'events'] })]);
  await page.saying('button', `+ ${w.newOne}`).happens('click');
  const form = page.querySelector('form')!;
  const [name, day] = form.all('input');
  assert.equal(day.hidden, true);
  form.querySelector('select')!.value = 'events';
  await form.querySelector('select')!.happens('change');
  assert.deepEqual([day.hidden, document.activeElement], [false, name]);
  [name.value, day.value] = ['Fair', '2026-12-30'];
  answers['/api/notebook/add-note'] = { note: 'Fair.md' };
  await form.happens('submit');
  assert.deepEqual([sent, place.hash], [[['/api/notebook/add-note', { divider: D, area: D, kind: 'events', title: 'Fair', date: '2026-12-30' }]], '#/note/Fair.md']);
  (await draw([area({ makes: ['ideas'] })])).saying('button', `+ ${w.makes.ideas}`);
});

test('several areas have a name each, and the lists of tasks are said once', async () => {
  const w = app.w;
  const tasks = [{ list: 'club', name: 'Club', open: 2 }];
  const others = [{ name: 'Loose', notes: [note('Paper')] }];
  let page = await draw([area({ folder: `${D}/Studio`, name: 'Studio', coming: [note('Tea', { date: from(1) })] }), area({ folder: `${D}/Office`, name: 'Office' })], { tasks, others });
  assert.equal(page.querySelector('h1')!.textContent, D);
  assert.deepEqual(page.all('.its-name').map((x) => [x.tagName, x.textContent]), [['H2', 'Studio'], ['H2', 'Office']]);
  assert.deepEqual(page.all('a').filter((a) => a.getAttribute('href') === '#/in/Tasks').map((a) => a.textContent), [`Club: ${w.toDoCount(2)}`]);
  assert.ok(headings(page).includes(w.otherNotes) && page.textContent.includes('Paper'));
  const projects = [{ name: 'Festival', notes: [] }];
  page = await draw([area({ folder: 'a', name: 'A' }), area({ folder: 'b', name: 'B', projects }), area({ folder: 'c', name: 'C', projects })]);
  assert.deepEqual(page.all('.area').map((a) => a.all('.show-as').length), [0, 1, 0], 'cards or a list, for the whole page');
  page = await draw([area()], { tasks });
  assert.ok(page.querySelector('h1')!.classList.contains('its-name'));
  assert.ok(page.querySelector('.at-a-glance')!.textContent.includes(`${w.tasks}: ${w.toDoCount(2)}`));
  assert.ok((await draw([])).textContent.includes(w.empty));
});

test('a list of tasks opens alone on the page of the tasks', async () => {
  const page = await draw([area()], { tasks: [{ list: 'club', name: 'Club', open: 2 }] });
  await page.all('a').find((a) => a.getAttribute('href') === '#/in/Tasks')!.happens('click');
  const t = (list: string) => ({ id: list, list, title: `In ${list}`, checked: false });
  answers['/api/notebook/tasks'] = { lists: [{ key: 'club', name: 'Club' }, { key: 'home', name: 'Home' }], overdue: [], today: [t('club'), t('home')], next: [], noDate: [], old: [], done: [] };
  answers['/api/notebook/divider'] = [];
  await showTasks('Tasks', app.nextTurn(), { turnTo: (_on: string, _colour: string, ...content: any[]) => body.replaceChildren(...content.flat().filter(Boolean)) });
  assert.ok(page.textContent.includes('In club') && !page.textContent.includes('In home'));
});

test('when it only reads, nothing is made or filed', async () => {
  const tea = note('Tea', { date: from(1) });
  const page = await draw([area({ makes: ['ideas'], coming: [tea], inbox: [tea, note('Leaflet')], roles: [{ name: 'Host', note: 'h.md', notes: [] }] })], {}, { readOnly: true });
  assert.deepEqual(page.all('button').filter((b) => b.getAttribute('type') === 'button').map((b) => b.textContent), []);
});
