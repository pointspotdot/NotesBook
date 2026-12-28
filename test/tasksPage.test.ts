// SPDX-License-Identifier: GPL-3.0-or-later
// The tasks page as it is drawn in the notebook, and what its boxes and its form ask the service for.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { type FakeElement, body } from './fakePage.ts';
import type { PageTask, TaskPage } from '../src/notebookTasks.ts';
import { localDate } from '../src/dates.ts';

// @ts-expect-error: a page's module, plain JavaScript.
const { seeList, showTasks } = await import('../src/settings/static/page/taskspage.js');
// @ts-expect-error: a page's module, plain JavaScript.
const app = await import('../src/settings/static/page/notebookapp.js');

const TODAY = localDate(new Date());
const task = (id: string, more: Partial<PageTask> = {}): PageTask => ({ id, title: `Task ${id}`, list: 'home', checked: false, ...more });
const tasks = (more: Partial<TaskPage> = {}): TaskPage => ({ date: TODAY, lists: [{ key: 'home', name: 'Home' }, { key: 'work', name: 'Work' }], overdue: [], today: [], next: [], noDate: [], old: [], done: [], ...more });

/** What was asked for, and what the service answers. */
let sent: [string, any][];
let answers: Record<string, unknown>;

beforeEach(() => {
  sent = [];
  answers = { '/api/notebook/divider': [] };
  globalThis.fetch = (async (url: string, options?: { body: string }) => {
    if (options) sent.push([url, JSON.parse(options.body)]);
    const answer = answers[url.split('?')[0]] ?? { ok: true };
    return new Response(JSON.stringify(answer instanceof Error ? { error: answer.message } : answer), { status: answer instanceof Error ? 400 : 200 });
  }) as typeof fetch;
});

async function draw(p: TaskPage, more: { readOnly?: boolean; linear?: boolean } = {}): Promise<FakeElement> {
  answers['/api/notebook/tasks'] = p;
  app.setBook({ language: 'en', readOnly: false, linear: false, taskLists: ['home', 'work'], dividers: [{ folder: 'Tasks', colour: 3 }], own: [], closed: [], ...more });
  app.setLanguage('en');
  await showTasks('Tasks', app.nextTurn(), { turnTo: (_on: string, _colour: string, ...content: any[]) => body.replaceChildren(...content.flat().filter(Boolean)) });
  return body;
}
/** The tasks shown, in their order. */
const shown = (page: FakeElement) => page.all('.what').map((x) => x.children[0].textContent);
const field = (page: FakeElement, name: string) => page.querySelector('.new-task')!.all(`[aria-label="${name}"]`)[0];

test('a task written in another note is there with its link, which the form does not get in the way of', async () => {
  const page = await draw(tasks({ noDate: [task('t9', { title: 'Buy wool', from: { note: 'Projects/Scarf.md', name: 'Scarf' } })] }));
  assert.equal(page.saying('a', 'Scarf').getAttribute('href'), '#/note/Projects%2FScarf.md');
  assert.equal(page.all('.pencil').length, 1, 'only its bin: its words are changed in its note');
});

test('what is ticked is kept, goes to the end of its part and is no longer counted', async () => {
  const page = await draw(tasks({ today: [task('a'), task('b', { list: 'work' }), task('c')] }));
  const [box] = page.all('[type="checkbox"]');
  box.checked = true;
  await box.happens('change');
  assert.deepEqual(sent, [['/api/notebook/tick', { date: TODAY, list: 'home', id: 'a', title: 'Task a', checked: true }]]);
  assert.deepEqual(shown(page), ['Task b', 'Task c', 'Task a']);
  assert.ok(page.querySelector('.how-done')!.textContent.includes('1 of 3'));
  assert.deepEqual(page.querySelector('.of-lists')!.children.map((b) => b.textContent), ['All lists2', 'Home1', 'Work1']);
});

test('a tick that could not be kept is taken back, and says why', async () => {
  const page = await draw(tasks({ today: [task('a'), task('b')] }));
  answers['/api/notebook/tick'] = new Error('Try again.');
  const [box] = page.all('[type="checkbox"]');
  box.checked = true;
  await box.happens('change');
  assert.deepEqual([box.checked, box.disabled], [false, false]);
  assert.deepEqual(shown(page), ['Task a', 'Task b']);
  assert.ok(page.textContent.includes('Try again.'));
});

test('one list alone, and all of them again when a task is added to another', async () => {
  const p = tasks({ today: [task('a'), task('b', { list: 'work' })] });
  const page = await draw(p);
  const [all, , work] = page.querySelector('.of-lists')!.children;
  await work.happens('click');
  assert.deepEqual(shown(page), ['Task b']);
  assert.equal(field(page, app.w.toList).value, 'work', 'what is added goes there');
  field(page, app.w.toList).value = 'home';
  field(page, app.w.newTask).value = 'Paint';
  answers['/api/notebook/add-task'] = { ...p, today: [...p.today, task('n', { title: 'Paint' })] };
  await page.querySelector('.new-task')!.happens('submit');
  assert.deepEqual(sent, [['/api/notebook/add-task', { list: 'home', title: 'Paint', due: TODAY }]]);
  assert.deepEqual(shown(page), ['Task a', 'Task b', 'Paint']);
  assert.equal(field(page, app.w.newTask).value, '');
  assert.equal(all.getAttribute('aria-pressed'), 'true');
});

test('another day that was not written adds nothing', async () => {
  const page = await draw(tasks());
  field(page, app.w.newTask).value = 'Paint';
  const days = field(page, app.w.dueOn);
  days.value = 'other';
  await days.happens('change');
  await page.querySelector('.new-task')!.happens('submit');
  assert.deepEqual(sent, []);
  assert.equal(field(page, app.w.newTask).value, 'Paint');
});

test('a new one can go to Linear, to the person chosen', async () => {
  answers['/api/notebook/linear-teams'] = { me: 'u1', teams: [{ id: 'team1', name: 'Web', people: [{ id: 'u1', name: 'Mia' }, { id: 'u2', name: 'Tom' }] }] };
  answers['/api/notebook/linear-create'] = { issue: 'WEB-7' };
  const page = await draw(tasks(), { linear: true });
  const list = field(page, app.w.toList);
  list.value = 'linear:';
  await list.happens('change');
  field(page, app.w.giveTo).value = 'u2';
  field(page, app.w.newTask).value = 'Fix the login';
  await page.querySelector('.new-task')!.happens('submit');
  const [[url, { id, ...issue }]] = sent;
  assert.deepEqual([url, issue], ['/api/notebook/linear-create', { title: 'Fix the login', due: TODAY, team: 'team1', person: 'u2' }]);
  assert.ok(id && page.textContent.includes('WEB-7'));
});

test('what can be done to a task depends on where it is kept', async () => {
  const buttons = async (t: PageTask) => (await draw(tasks({ next: [t] }))).all('.pencil').map((b) => b.getAttribute('title'));
  const [who, change, remove] = [app.w.withWhom, app.w.changeIt, app.w.inboxDelete];
  assert.deepEqual(await buttons(task('a')), [who, change, remove]);
  assert.deepEqual(await buttons(task('a', { checked: true })), [remove]);
  assert.deepEqual(await buttons(task('a', { repeats: true })), [who, change], 'the pencil says why it is only ticked');
  assert.deepEqual(await buttons({ ...task('a'), id: undefined }), [], 'Google does not have it yet');
  const page = await draw(tasks({ next: [task('a')] }), { readOnly: true });
  assert.equal(page.all('.pencil').length + page.all('input').length, 0);
});

test('it opens on the list another page asked for, and on all of them when that one is gone', async () => {
  const p = tasks({ today: [task('a'), task('b', { list: 'work' })] });
  seeList('work');
  assert.deepEqual(shown(await draw(p)), ['Task b']);
  seeList('old');
  assert.deepEqual(shown(await draw(p)), ['Task a', 'Task b']);
});
