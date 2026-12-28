// SPDX-License-Identifier: GPL-3.0-or-later
// A note's properties as boxes on its page: what is chosen goes to the note, one more field, and another kind of project.
// How they are read and written in the note is tested in noteFields.test.ts.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { FakeElement, body, document } from './fakePage.ts';

// @ts-expect-error: a page's module, plain JavaScript.
const { fieldsPart, newField } = await import('../src/settings/static/page/fieldparts.js');
// @ts-expect-error: a page's module, plain JavaScript.
const { typeDialog } = await import('../src/settings/static/page/typedialog.js');
// @ts-expect-error: a page's module, plain JavaScript.
const { dayOf } = await import('../src/settings/static/page/notebookdates.js');
// @ts-expect-error: a page's module, plain JavaScript.
const app = await import('../src/settings/static/page/notebookapp.js');

const NOTE = 'Projects/Pond.md';
const SHAPES = [{ id: 'simple', name: 'Simple', fields: ['status'], leftOff: [], parts: [] }, { id: 'making', name: 'Making', fields: ['tools'], leftOff: ['Row'], parts: ['Notes'] }];
const GARDEN = { name: 'garden', text: '---\ncategory: garden\nsoil:\n---\n## Plants\n' };
let asked: string[];
let sent: [string, any][];
let answers: Record<string, any>;
beforeEach(() => {
  asked = [];
  sent = [];
  answers = { '/api/notebook/project-types': { types: [], shapes: SHAPES }, '/api/notebook/fields': {} };
  body.replaceChildren();
  document.activeElement = null;
  app.setBook({ language: 'en', readOnly: false, dividers: [{ folder: 'Projects', name: 'Projects', kind: 'projects' }], own: [], closed: [] });
  app.setLanguage('en');
  app.setLive(null);
  globalThis.fetch = (async (url: string, options?: { body: string }) => {
    asked.push(url.split('?')[0]);
    if (options) sent.push([url, JSON.parse(options.body)]);
    const answer = answers[url.split('?')[0]] ?? { ok: true };
    return new Response(JSON.stringify(answer instanceof Error ? { error: answer.message } : answer), { status: answer instanceof Error ? 400 : 200 });
  }) as typeof fetch;
});

const settled = () => new Promise((r) => setTimeout(r, 5));
const dialog = () => body.querySelector('dialog');

/** The part with a note open in it; `events`: what the box of the properties was told. */
async function draw(properties: string | null, text = 'Text.\n', known: object = {}) {
  answers['/api/notebook/fields'] = known;
  const yaml = new FakeElement('textarea');
  yaml.value = properties ?? '';
  const events: string[] = [];
  for (const name of ['input', 'change']) yaml.addEventListener(name, () => events.push(name));
  const note = { value: text };
  const did: any[] = [];
  app.setLive({ parts: { yaml: properties, body: text }, begin: () => true, write: (y: string, b: string) => { did.push('written'); yaml.value = y; note.value = b; }, sync: async () => did.push('saved') });
  const part = fieldsPart(NOTE, 'Projects', app.nextTurn(), yaml, note, async () => did.push('joined'));
  body.replaceChildren(part.dom, part.joins);
  part.show(properties, text);
  await part.refresh();
  const box = (name: string) => part.dom.all('input, select').find((x: FakeElement) => x.dataset.key === name) as FakeElement;
  const choose = async (name: string, value: string) => {
    const it = box(name);
    it.value = value;
    await it.happens('change');
    await settled();
  };
  return { part, yaml, note, events, did, box, choose };
}

test('what is chosen goes to the properties, and the note is told', async () => {
  const { yaml, events, choose } = await draw('status: paused\nseen: 2');
  await choose('status', 'done');
  assert.equal(yaml.value, 'status: done\nseen: 2');
  assert.deepEqual(events, ['input', 'change']);
});

test('what a note like it can have is asked for once, and again when its kind changes', async () => {
  const { part, yaml } = await draw('type: book\nstatus: x');
  await part.refresh();
  assert.equal(asked.length, 1);
  yaml.value = 'type: film\nstatus: x';
  await part.refresh();
  assert.equal(asked.length, 2);
  yaml.value = 'type: film\nstatus: y';
  await part.refresh();
  assert.equal(asked.length, 2);
  // One without a kind is asked for too.
  await draw('status: x');
  assert.equal(asked.length, 3);
});

test('what another part of the page says waits behind a button', async () => {
  const { part, box } = await draw('status: x\nseen: 2');
  part.saidElsewhere(['status']);
  assert.equal(box('status'), undefined);
  assert.ok(box('seen'));
  await part.dom.saying('button', app.w.allFields).happens('click');
  assert.ok(box('status'));
  part.saidElsewhere([]);
  assert.ok(!part.dom.all('button').some((b: FakeElement) => b.textContent === app.w.allFields));
});

test('one more field: those of its kind of note, or another with a name', async () => {
  const { part, yaml, box } = await draw('status: x', 'Text.\n', { template: '---\nstatus:\nyarn:\nrating:\n---\n' });
  part.add();
  assert.deepEqual(dialog()!.querySelector('.offers')!.all('button').map((b) => b.textContent.toLowerCase()), ['yarn', '★ rating']);
  await dialog()!.querySelector('.offers')!.all('button')[0].happens('click');
  assert.equal(dialog(), null);
  assert.equal(yaml.value, 'status: x\nyarn: ');
  assert.equal(document.activeElement, box('yarn'));
  part.add();
  await settled();
  const [name] = dialog()!.all('input');
  name.value = ' Bought  on ';
  dialog()!.querySelector('select')!.value = 'date';
  await dialog()!.querySelector('form')!.happens('submit');
  assert.equal(yaml.value, `status: x\nyarn: \nBought on: ${dayOf(new Date())}`);
});

test("a field that's there, or a name that isn't one, is said", async () => {
  const { part, yaml } = await draw('status: x');
  part.add();
  const [name] = dialog()!.all('input');
  assert.equal(document.activeElement, name, 'with nothing offered, the name comes first');
  const says = dialog()!.querySelector('.bad')!;
  const submit = async (text: string) => {
    name.value = text;
    await dialog()!.querySelector('form')!.happens('submit');
  };
  await submit('9: no');
  assert.equal(says.textContent, app.w.fieldNameIs);
  await submit('Status');
  assert.equal(says.textContent, app.w.fieldThere);
  assert.equal(yaml.value, 'status: x');
  // While the note can't be written in, nothing is put.
  app.live.begin = () => false;
  await submit('other');
  assert.equal(yaml.value, 'status: x');
  await dialog()!.saying('button', app.w.cancel).happens('click');
  assert.equal(dialog(), null);
});

test('a new field to tick starts as not done; another starts empty', async () => {
  const put: string[][] = [];
  const add = (...it: string[]) => (put.push(it), true);
  newField([{ name: 'done', kind: 'check' }, { name: 'row', kind: 'text' }], add);
  await dialog()!.saying('button', 'done').happens('click');
  newField([{ name: 'done', kind: 'check' }, { name: 'row', kind: 'text' }], add);
  await dialog()!.saying('button', 'row').happens('click');
  newField([], add);
  assert.equal(dialog()!.querySelector('.offers'), null);
  dialog()!.querySelector('input')!.value = 'sold';
  dialog()!.querySelector('select')!.value = 'check';
  await dialog()!.querySelector('form')!.happens('submit');
  assert.deepEqual(put, [['done', 'false'], ['row', ''], ['sold', 'false']]);
});

test("a project given another kind is offered what that kind's notes have", async () => {
  const known = { types: [GARDEN, { name: 'plain', text: '' }], about: { category: { kind: 'choice', options: ['garden', 'plain'] } } };
  const { part, yaml, note, did, choose } = await draw('category: plain', 'Text.\n', known);
  assert.equal(part.joins.hidden, true);
  await choose('category', 'garden');
  assert.equal(yaml.value, 'category: garden');
  assert.equal(part.joins.hidden, false);
  assert.match(part.joins.textContent, /soil.*Plants/);
  await part.joins.saying('button', app.w.notNow).happens('click');
  assert.equal(part.joins.hidden, true);
  assert.deepEqual(did, []);
  await choose('category', 'garden');
  await part.joins.saying('button', app.w.joinShape).happens('click');
  await settled();
  assert.deepEqual(did, ['written', 'saved', 'joined']);
  assert.match(yaml.value, /soil:/);
  assert.match(note.value, /Text\.\n+## Plants/);
  assert.equal(part.joins.hidden, true);
  await choose('category', 'plain');
  assert.equal(part.joins.hidden, true, 'nothing it does not have');
  // Another field with a kind's name offers nothing.
  const other = await draw('category: plain\nplace: here', 'Text.\n', known);
  await other.choose('place', 'garden');
  assert.equal(other.part.joins.hidden, true);
});

test('another kind is made from the list of kinds, and chosen', async () => {
  const known = { types: [], about: { category: { kind: 'choice', options: [''] } } };
  const { part, yaml, choose } = await draw('category: ', 'Text.\n', known);
  await choose('category', '+');
  assert.equal(yaml.value, 'category: ', 'not yet');
  dialog()!.querySelector('input')!.value = 'garden';
  answers['/api/notebook/add-project-type'] = { name: 'garden' };
  answers['/api/notebook/fields'] = { types: [GARDEN], about: { category: { kind: 'choice', options: ['garden'] } } };
  await dialog()!.querySelector('form')!.happens('submit');
  await settled();
  assert.equal(yaml.value, 'category: garden');
  assert.match(part.joins.textContent, /soil/);
});

test("the name of another kind follows what it's like, until one is written", async () => {
  const made: any[] = [];
  typeDialog('Projects', SHAPES, (type: object) => made.push(type));
  const box = dialog()!;
  const name = box.querySelector('input')!;
  const pick = (text: string) => box.saying('button', text).happens('click');
  assert.equal(name.value, '');
  await pick('Making');
  assert.equal(name.value, 'Making');
  assert.deepEqual(box.all('.chips').map((c) => c.textContent), ['tools', 'Row', 'Notes']);
  assert.deepEqual(['Simple', 'Making'].map((s) => box.saying('button', s).getAttribute('aria-pressed')), ['false', 'true']);
  await pick('Simple');
  assert.equal(name.value, '');
  assert.deepEqual(box.all('.chips').map((c) => c.textContent), ['status']);
  name.value = 'garden';
  await name.happens('input');
  await pick('Making');
  assert.equal(name.value, 'garden');
  answers['/api/notebook/add-project-type'] = new Error('There is one.');
  await box.querySelector('form')!.happens('submit');
  assert.equal(box.querySelector('.bad')!.textContent, 'There is one.');
  answers['/api/notebook/add-project-type'] = { name: 'garden' };
  await Promise.all([box.querySelector('form')!.happens('submit'), box.querySelector('form')!.happens('submit')]);
  assert.deepEqual(sent.map(([, x]) => x), Array(2).fill({ folder: 'Projects', name: 'garden', shape: 'making' }));
  assert.deepEqual([made, dialog()], [[{ name: 'garden' }], null]);
});
