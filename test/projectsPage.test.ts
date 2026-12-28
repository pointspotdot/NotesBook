// SPDX-License-Identifier: GPL-3.0-or-later
// The projects' page as it is drawn in the notebook, and what a project's card asks the service for.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { FakeElement, body, document } from './fakePage.ts';
import type { ProjectItem, ProjectState } from '../src/notebook.ts';

// @ts-expect-error: a page's module, plain JavaScript.
const { showProjects } = await import('../src/settings/static/page/projectspage.js');
// @ts-expect-error: a page's module, plain JavaScript.
const { project } = await import('../src/settings/static/page/projectparts.js');
// @ts-expect-error: a page's module, plain JavaScript.
const app = await import('../src/settings/static/page/notebookapp.js');

const item = (name: string, more: Partial<ProjectItem> = {}): ProjectItem => ({ note: `Projects/${name}.md`, name, status: 'in progress', leftOff: [], ...more });
const group = (state: ProjectState, items: ProjectItem[], status = state as string) => ({ state, status, items });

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

const open = (more: object = {}) => {
  app.setBook({ language: 'en', readOnly: false, linear: false, dividers: [{ folder: 'Projects', colour: 3 }], own: [], closed: [], ...more });
  app.setLanguage('en');
};
async function draw(groups: ReturnType<typeof group>[], more: object = {}): Promise<FakeElement> {
  answers['/api/notebook/projects'] = { groups, others: [], board: null };
  open(more);
  await showProjects('Projects', app.nextTurn(), {
    turnTo: (_on: string, _colour: string, ...content: any[]) => body.replaceChildren(...content.flat().filter(Boolean)),
    folderTop: () => null,
  });
  return body;
}
const headings = (page: FakeElement) => page.all('h2').map((h) => h.textContent);
const card = (page: FakeElement, name: string) => page.all('.project').find((x) => x.getAttribute('data-note') === `Projects/${name}.md`)!;

test('in groups by status, one of your own words with its name; an empty page says so', async () => {
  const page = await draw([group('now', [item('Blanket')]), group('other', [item('Idea')], 'Some day')]);
  assert.deepEqual(headings(page), [`${app.w.states.now} 1`, 'Some day 1']);
  assert.deepEqual(card(page, 'Idea').querySelector('select')!.options.length, 4, 'its own word is there, to be changed from');
  assert.ok((await draw([])).textContent.includes(app.w.emptyProjects));
});

test('a card says where it was left, its last update, its tasks and its issues; a finished one, only when', async () => {
  const all: Partial<ProjectItem> = {
    leftOff: ['Row 30'], update: { date: '2026-12-20', text: 'Chose the yarn' }, tasks: { done: 1, all: 3, next: 'Knit' }, finished: '2026-12-21', still: 40,
    linear: { url: 'https://linear.app/example/project/x', open: 4, issues: [1, 2, 3, 4].map((n) => ({ id: `WEB-${n}`, url: `https://linear.app/example/issue/WEB-${n}`, title: `Issue ${n}`, says: '' })) },
  };
  const page = await draw([group('now', [item('Blanket', all)]), group('finished', [item('Bag', { ...all, still: undefined })])]);
  const said = card(page, 'Blanket').textContent;
  for (const x of ['Row 30', 'Chose the yarn', app.w.tasksDone(1, 3), app.w.nextTask('Knit'), 'WEB-3', app.w.still(40)]) assert.ok(said.includes(x), x);
  assert.ok(!said.includes('WEB-4'));
  const bag = card(page, 'Bag');
  assert.equal(bag.all('.part').length, 0);
  assert.ok(!bag.all('button').some((b) => b.textContent === app.w.addUpdate));
});

test('a long group shows its first ones, and the rest when asked for', async () => {
  const page = await draw([group('finished', Array.from({ length: 14 }, (_, i) => item(`Bag ${i}`)))]);
  assert.equal(page.all('.project').length, 12);
  await page.saying('button', app.w.showAll(14)).happens('click');
  assert.equal(page.all('.project').length, 14);
  assert.equal(document.activeElement, card(page, 'Bag 12').querySelector('a'));
});

test('another status is written, and the project is shown where it is then', async () => {
  const page = await draw([group('now', [item('Blanket'), item('Hat')])]);
  answers['/api/notebook/projects'] = { groups: [group('now', [item('Hat')]), group('paused', [item('Blanket')])], others: [] };
  const pick = card(page, 'Blanket').querySelector('select')!;
  pick.value = 'paused';
  await pick.happens('change');
  assert.deepEqual(sent, [['/api/notebook/project', { note: 'Projects/Blanket.md', state: 'paused' }]]);
  assert.deepEqual(headings(page), [`${app.w.states.now} 1`, `${app.w.states.paused} 1`]);
  assert.equal(document.activeElement, card(page, 'Blanket').querySelector('a'));
});

test('a status or an update that could not be written says why, and can be tried again', async () => {
  const page = await draw([group('now', [item('Blanket')])]);
  answers['/api/notebook/project'] = answers['/api/notebook/update'] = new Error('Try again.');
  const pick = card(page, 'Blanket').querySelector('select')!;
  pick.value = 'finished';
  await pick.happens('change');
  assert.equal(pick.value, 'now');
  assert.ok(card(page, 'Blanket').textContent.includes('Try again.'));
  await page.saying('button', app.w.addUpdate).happens('click');
  const form = card(page, 'Blanket').querySelector('form')!;
  assert.equal(form.hidden, false);
  form.querySelector('input')!.value = 'Ten rows';
  await form.happens('submit');
  await form.happens('submit');
  assert.deepEqual(sent.slice(1), Array(2).fill(['/api/notebook/update', { note: 'Projects/Blanket.md', text: 'Ten rows' }]));
  assert.equal(form.querySelector('input')!.value, 'Ten rows', 'what was written stays');
});

test('one still to link goes to a project in Linear; not one linked, finished, or when it only reads', async () => {
  const links = (page: FakeElement) => page.all('.linear-pick').length;
  const linked = item('Hat', { linear: { url: 'https://linear.app/example/project/x', open: 0, issues: [] } });
  const groups = [group('now', [item('Blanket'), linked]), group('finished', [item('Bag')])];
  assert.equal(links(await draw(groups, { linear: true, readOnly: true })), 0);
  const page = await draw(groups, { linear: true });
  assert.equal(links(page), 1);
  answers['/api/notebook/linear-projects'] = { projects: [{ name: 'Web', url: 'https://linear.app/example/project/web' }] };
  await card(page, 'Blanket').saying('button', app.w.toLinear).happens('click');
  const pick = card(page, 'Blanket').querySelector('.linear-pick')!.querySelector('select')!;
  pick.value = '0';
  await pick.happens('change');
  assert.deepEqual(sent, [['/api/notebook/linear-project', { note: 'Projects/Blanket.md', url: 'https://linear.app/example/project/web' }]]);
});

test("a game's card has what is only its own, and its status is written as a game's", async () => {
  open({ linear: true });
  const asked: unknown[] = [];
  const extra = new FakeElement('p');
  extra.textContent = 'Three sessions';
  const game: FakeElement = project(item('Ruins'), 'now', async (...a: unknown[]) => void asked.push(a), extra);
  assert.ok(game.textContent.includes('Three sessions'));
  assert.equal(game.all('.linear-pick').length, 0);
  game.querySelector('select')!.value = 'finished';
  await game.querySelector('select')!.happens('change');
  assert.deepEqual(asked, [['/api/notebook/game', 'Projects/Ruins.md', { state: 'finished' }]]);
});
