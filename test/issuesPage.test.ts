// SPDX-License-Identifier: GPL-3.0-or-later
// The page of Linear's issues as it is drawn in the notebook, and what is asked of the service when one is changed.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { type FakeElement, body } from './fakePage.ts';
import type { IssueItem } from '../src/notebookIssues.ts';

// @ts-expect-error: a page's module, plain JavaScript.
const { showIssues } = await import('../src/settings/static/page/issuespage.js');
// @ts-expect-error: a page's module, plain JavaScript.
const app = await import('../src/settings/static/page/notebookapp.js');

const WEB = ['Todo', 'In Progress', 'Done'];
const issue = (n: number, more: Partial<IssueItem> = {}): IssueItem => ({ note: `Linear/WEB-${n}.md`, issue: `WEB-${n}`, title: `Issue ${n}`, state: 'Todo', states: WEB, ...more });
const LOGO = issue(4, { issue: 'DES-4', title: 'Logo', note: 'Linear/DES-4.md', state: 'Ideas', states: ['Ideas', 'Done'] });

/** What was asked for, and what the service answers. */
let sent: [string, any][];
let answers: Record<string, unknown>;

beforeEach(() => {
  sent = [];
  answers = {};
  globalThis.fetch = (async (url: string, options?: { body: string }) => {
    if (options) sent.push([url, JSON.parse(options.body)]);
    const answer = answers[url.split('?')[0]] ?? { ok: true };
    return new Response(JSON.stringify(answer instanceof Error ? { error: answer.message } : answer), { status: answer instanceof Error ? 400 : 200 });
  }) as typeof fetch;
});

async function draw(items: IssueItem[], more: { readOnly?: boolean; linear?: boolean; lists?: string[]; columns?: string[] } = {}): Promise<FakeElement> {
  answers['/api/notebook/issues'] = { columns: [...WEB, 'Ideas'], items, others: [] };
  app.setBook({ language: 'en', readOnly: false, linear: true, lists: [], columns: [], dividers: [{ folder: 'Linear', colour: 3 }], own: [], closed: [], ...more });
  app.setLanguage('en');
  await showIssues('Linear', app.nextTurn(), {
    turnTo: (_on: string, _colour: string, ...content: any[]) => body.replaceChildren(...content.flat().filter(Boolean)),
    folderTop: () => null,
  });
  return body;
}
const headings = (page: FakeElement) => page.all('h2').map((h) => h.textContent);
const rowOf = (page: FakeElement, note: string) => page.all('.issue').find((x) => x.getAttribute('data-note') === note)!;
const columnOf = (page: FakeElement, state: string) => page.all('.column').find((x) => x.getAttribute('aria-label') === state)!;

test('in groups, only the states with issues; in columns, every one', async () => {
  assert.deepEqual(headings(await draw([issue(1), LOGO])), ['Todo 1', 'Ideas 1']);
  assert.deepEqual(headings(await draw([issue(1), LOGO], { columns: ['Linear'] })), ['Todo 1', 'In Progress 0', 'Done 0', 'Ideas 1']);
  assert.deepEqual(headings(await draw([issue(1), LOGO], { lists: ['Linear'] })), []);
  assert.ok((await draw([])).textContent.includes(app.w.noIssues));
});

test('the way chosen is drawn and kept', async () => {
  const page = await draw([issue(1)]);
  const [groups, , columns] = page.querySelector('.show-as')!.children;
  await columns.happens('click');
  assert.equal(page.all('.column').length, 4);
  assert.deepEqual([groups, columns].map((b) => b.getAttribute('aria-pressed')), ['false', 'true']);
  await groups.happens('click');
  assert.equal(page.all('.column').length, 0);
  assert.deepEqual(sent, [['/api/notebook/going', { page: 'Linear', going: 'columns' }], ['/api/notebook/going', { page: 'Linear', going: 'cards' }]]);
});

test('another state moves it at once, and is written in its note', async () => {
  const page = await draw([issue(1)]);
  const pick = page.querySelector('.state')!;
  assert.deepEqual(pick.options.map((o) => o.value), WEB, 'only those its team has');
  pick.value = 'Done';
  await pick.happens('change');
  assert.deepEqual(sent, [['/api/notebook/issue-change', { note: 'Linear/WEB-1.md', what: 'state', value: 'Done' }]]);
  assert.deepEqual(headings(page), ['Done 1']);
});

test('a change that could not be written is taken back, and says why', async () => {
  const page = await draw([issue(1, { priority: 'High' })]);
  answers['/api/notebook/issue-change'] = new Error('Try again.');
  const pick = page.querySelector('.priority')!;
  pick.value = 'Low';
  await pick.happens('change');
  assert.deepEqual(sent, [['/api/notebook/issue-change', { note: 'Linear/WEB-1.md', what: 'priority', value: 'Low' }]]);
  assert.equal(page.querySelector('.priority')!.value, 'High');
  assert.ok(page.textContent.includes('Try again.'));
  answers['/api/notebook/issue-change'] = { ok: true };
  page.querySelector('.priority')!.value = 'Low';
  await page.querySelector('.priority')!.happens('change');
  assert.equal(sent.length, 2, 'and it can be tried again');
  assert.equal(page.querySelector('.priority')!.value, 'Low');
});

test('one is dragged to another column, only where its team has that state', async () => {
  const page = await draw([issue(1), LOGO], { columns: ['Linear'] });
  await rowOf(page, 'Linear/DES-4.md').happens('dragstart');
  await columnOf(page, 'Todo').happens('drop');
  assert.deepEqual(sent, []);
  await columnOf(page, 'Done').happens('drop');
  assert.deepEqual(sent, [['/api/notebook/issue-change', { note: 'Linear/DES-4.md', what: 'state', value: 'Done' }]]);
  assert.ok(rowOf(columnOf(page, 'Done'), 'Linear/DES-4.md'));
});

test('one already closed keeps its day and priority to itself, and a notebook that only reads changes nothing', async () => {
  const closed = await draw([issue(3, { state: 'Done', closed: '2026-01-02', due: '2026-01-02' })]);
  assert.equal(closed.all('.priority').length + closed.all('.its-day').length + closed.all('.day-tag').length, 0);
  const page = await draw([issue(1, { due: '2026-01-02' })], { readOnly: true });
  assert.equal(page.all('.priority').length + page.all('form').length, 0);
  assert.equal(page.querySelector('.state')!.getAttribute('disabled') !== null || page.querySelector('.state')!.disabled, true);
  assert.equal(page.all('.day-tag').length, 1);
});

test('a new issue is made for the person chosen, and the page then waits for its note', async (t) => {
  answers['/api/notebook/linear-teams'] = { me: 'u1', teams: [{ id: 'team1', name: 'Web', people: [{ id: 'u1', name: 'Mia' }] }] };
  answers['/api/notebook/linear-create'] = { issue: 'WEB-9' };
  const page = await draw([issue(1)]);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  await page.saying('button', app.w.newIssue).happens('click');
  const form = page.querySelector('.adding')!;
  form.querySelector('input')!.value = 'Fix the login';
  await form.happens('submit');
  const [[url, { id, ...made }]] = sent;
  assert.deepEqual([url, made], ['/api/notebook/linear-create', { title: 'Fix the login', due: '', team: 'team1', person: 'u1' }]);
  assert.ok(id && page.textContent.includes('WEB-9'));
  answers['/api/notebook/issues'] = { columns: WEB, items: [issue(1), issue(9)], others: [] };
  t.mock.timers.tick(1500);
  for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
  assert.deepEqual(headings(page), ['Todo 2']);
});
