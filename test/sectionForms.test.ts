// SPDX-License-Identifier: GPL-3.0-or-later
// The forms of the sections in the settings: a new one, changes to one, and the ones that come back from the Archive.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { FakeElement, body, document } from './fakePage.ts';

const kept = new Map<string, string>();
Object.assign(globalThis, { sessionStorage: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v), removeItem: (k: string) => kept.delete(k) } });

// @ts-expect-error: a page's module, plain JavaScript.
const { changeForm, changeSections, moreSections, sayAfter, startIn } = await import('../src/settings/static/page/sectionforms.js');
// @ts-expect-error: a page's module, plain JavaScript.
const app = await import('../src/settings/static/page/notebookapp.js');

const choices = {
  kinds: ['list', 'projects', 'area', 'spirit', 'recipes'], withTemplate: ['list', 'projects', 'recipes'],
  templates: [{ template: 'Templates/Kit.md', name: 'Kit' }], folders: { area: ['Inbox', 'Ideas'], spirit: ['Study', 'Runes'] }, asked: { area: [], spirit: ['Runes'] }, bare: ['Garden'], missing: { Path: { crafts: [], spirit: ['Runes'] } },
};
const garden = { folder: 'Garden', name: 'Garden', icon: '🌱', kind: 'list', template: '', used: false, archive: false };
let sent: [string, any][];
/** What the service answers, by the request's last part. */
let answers: Record<string, any>;
let again: number;
beforeEach(() => {
  sent = [];
  answers = {};
  again = 0;
  kept.clear();
  (globalThis as any).location.reload = () => again++;
  const part = (tag: string, id: string) => Object.assign(new FakeElement(tag), { id });
  const toasts = part('div', 'toasts');
  const dialog = part('dialog', 'confirm-dialog');
  dialog.append(part('h2', 'confirm-title'), part('div', 'confirm-body'), part('button', 'confirm-cancel'), part('button', 'confirm-ok'));
  body.replaceChildren(toasts, dialog);
  document.querySelector = (s: string) => (s === '#page' ? body : body.all(s[0] === '#' ? `[id="${s.slice(1)}"]` : s)[0] ?? null);
  app.setBook({ language: 'en', dividers: [garden], own: [] });
  app.setLanguage('en');
  globalThis.fetch = (async (url: string, o: any) => {
    const what = url.split('/').pop()!;
    sent.push([what, JSON.parse(o.body)]);
    const answer = answers[what] ?? {};
    return new Response(JSON.stringify(answer instanceof Error ? { error: answer.message } : answer), { status: answer instanceof Error ? 400 : 200 });
  }) as typeof fetch;
});
const settled = () => new Promise((r) => setTimeout(r, 5));
const toast = () => body.all('.toast').map((t) => [t.className, t.querySelector('.toast-text')!.textContent]);
const said = () => JSON.parse(kept.get('said') ?? 'null');

/** A form as it's used: what can be seen of it, and its fields by name. */
function using(form: FakeElement) {
  const seen = (e: FakeElement): boolean => !e.hidden && (e === form || seen(e.parent!));
  const field = (name: string) => form.querySelector(`[name="${name}"]`)!;
  return {
    form, field,
    write: (name: string, value: string) => { field(name).value = value; return field(name).happens('change'); },
    texts: () => form.all('p').filter(seen).map((p) => p.textContent),
    folders: () => form.all('fieldset').filter(seen).flatMap((f) => f.all('input').map((x) => `${x.value}${x.checked ? ' ✓' : ''}`)),
    template: () => (seen(field('template')) ? field('template').value : null),
    send: () => form.happens('submit'),
    click: (text: string) => form.saying('button', text).happens('click'),
  };
}

const change = (d = {}) => {
  let closed = 0;
  const form = changeForm({ ...garden, ...d }, choices, () => closed++);
  body.append(form);
  return { ...using(form), closed: () => closed };
};

// --- Changes to one -------------------------------------------------------------------------------------------

test('the form of a section starts with what it has, and sends nothing when nothing changed', async () => {
  const its = change();
  assert.deepEqual(['name', 'icon', 'template'].map((n) => its.field(n).value), ['Garden', '🌱', '']);
  assert.deepEqual(its.texts(), [app.w.renameText]);
  assert.deepEqual(its.folders(), []);
  await its.send();
  assert.deepEqual([its.closed(), sent.length, again], [1, 0, 0]);
  await its.click(app.w.cancel);
  assert.equal(its.closed(), 2);
});

test('what changed is sent, its new name last, and the page starts again and says it', async () => {
  const its = change({ kind: 'area', template: 'Templates/Kit.md' });
  assert.equal(its.template(), null, 'a page with templates of its own');
  assert.deepEqual(its.folders(), ['Inbox', 'Ideas'], 'none is ticked: the section is there already');
  its.form.all('fieldset')[0].all('input')[1].checked = true;
  await its.write('name', ' Yard ');
  await its.write('icon', ' 🌿 ');
  answers['rename-divider'] = { left: ['Plan.md'] };
  await its.send();
  assert.deepEqual(sent, [['divider-folders', { folder: 'Garden', kind: 'area', folders: ['Ideas'] }], ['rename-divider', { folder: 'Garden', name: 'Yard', icon: '🌿' }]]);
  assert.deepEqual([again, said()], [1, { text: app.w.dividerRenamed('Yard'), left: ['Plan.md'] }]);
});

test('a template alone is sent alone, and only the emoji is a change too', async () => {
  let its = change({ icon: '' });
  await its.write('template', 'Templates/Kit.md');
  await its.send();
  assert.deepEqual(sent, [['template', { folder: 'Garden', template: 'Templates/Kit.md' }]]);
  assert.deepEqual(said(), { text: app.w.dividerSaved('Garden'), left: [] });
  its = change({ icon: '' });
  await its.write('icon', '🌿');
  await its.send();
  assert.equal(sent[1][0], 'rename-divider');
});

test('a section with folders is offered only those its page knows and does not find', async () => {
  assert.deepEqual(change({ folder: 'Yard', kind: 'area' }).folders(), []);
  assert.deepEqual(change({ folder: 'Path', kind: 'area' }).folders(), []);
  const its = change({ folder: 'Path', kind: 'spirit' });
  assert.deepEqual(its.folders(), ['Runes']);
  its.form.all('fieldset')[0].all('input')[0].checked = true;
  await its.send();
  assert.deepEqual(sent, [['divider-folders', { folder: 'Path', kind: 'spirit', folders: ['Runes'] }]]);
});

test('the template it has is chosen, also when it is not there any more', () => {
  assert.equal(change({ template: 'recipe' }).template(), 'recipe');
  const options = (d: object) => change(d).field('template').options.map((o) => [o.textContent, o.disabled]);
  const all = [app.w.blankNote, app.w.simpleProject, app.w.simpleRecipe, 'Kit'].map((n) => [n, false]);
  assert.deepEqual(options({ template: 'Templates/Kit.md' }), all);
  assert.deepEqual(options({ template: 'project' }), all);
  assert.deepEqual(options({ template: 'Templates/Gone.md' }), [...all, [app.w.templateGone, true]]);
  assert.equal(change({ template: 'Templates/Gone.md' }).template(), 'Templates/Gone.md');
  assert.deepEqual(change({ kind: 'spirit' }).texts(), [app.w.renameText, app.w.ownTemplates]);
});

test('without a name it goes back to it, and Escape closes the form and nothing else', async () => {
  const its = change();
  await its.write('name', '   ');
  await its.send();
  assert.deepEqual([sent.length, its.closed(), document.activeElement === its.field('name')], [0, 0, true]);
  let further = 0;
  await its.form.happens('keydown', { key: 'a', stopPropagation: () => further++ });
  assert.deepEqual([its.closed(), further], [0, 0]);
  await its.form.happens('keydown', { key: 'Escape', stopPropagation: () => further++ });
  assert.deepEqual([its.closed(), further], [1, 1]);
  document.activeElement = null;
  startIn(its.form);
  assert.equal(document.activeElement, its.field('name'));
});

test('while it changes nothing can be used; and when it fails it says why, and all is as it was', async () => {
  const its = change();
  await its.write('name', 'Yard');
  let answer = () => {};
  const then = globalThis.fetch;
  globalThis.fetch = (async (...all: [string, any]) => { await new Promise<void>((r) => { answer = r; }); return then(...all); }) as typeof fetch;
  answers['rename-divider'] = new Error('There is already a folder with this name.');
  const done = its.send();
  await settled();
  const off = () => its.form.all('button, input, select').map((x) => x.disabled);
  assert.ok(off().every(Boolean));
  assert.ok(its.texts().includes(app.w.changingFolders));
  answer();
  await done;
  assert.ok(!off().some(Boolean));
  assert.ok(!its.texts().includes(app.w.changingFolders));
  assert.deepEqual([toast(), again, said()], [[['toast err', 'There is already a folder with this name.']], 0, null]);
});

test('one after the other: what comes after one that failed is not asked for', async () => {
  answers.template = new Error('No.');
  await changeSections([['template', {}], ['rename-divider', {}]], new FakeElement('div'), 'Done');
  assert.deepEqual([sent.map(([what]) => what), again], [['template'], 0]);
});

test('removing asks first; a section that is in use, and the Archive, say why they stay', async () => {
  const its = change({ name: 'Garden' });
  let asked = its.click(app.w.removeDivider);
  assert.equal(document.querySelector('#confirm-title')!.textContent, app.w.removeAsk('Garden'));
  (document.querySelector('#confirm-cancel') as any).onclick();
  await asked;
  assert.equal(sent.length, 0);
  asked = its.click(app.w.removeDivider);
  (document.querySelector('#confirm-ok') as any).onclick();
  await asked;
  assert.deepEqual([sent, said().text], [[['archive-divider', { folder: 'Garden' }]], app.w.dividerRemoved('Garden')]);
  const [used, archive] = [change({ used: true }), change({ archive: true })];
  assert.deepEqual([used.texts().at(-1), archive.texts().at(-1)], [app.w.usedText, app.w.archiveStays]);
  assert.deepEqual([used, archive].map((x) => [x.form.all('.danger').length, x.field('template') !== null]), [[0, true], [0, false]]);
});

// --- A new one ------------------------------------------------------------------------------------------------

async function newOne(removed: object[] = []) {
  const box = moreSections(removed, choices);
  body.append(box);
  await box.saying('button', app.w.newDivider).happens('click');
  return { box, ...using(box.querySelector('form')!) };
}

test('a new section: its page says what it is, with the folders and the template that suit it', async () => {
  const its = await newOne();
  assert.equal(document.activeElement, its.field('name'));
  const now = () => [its.texts(), its.folders(), its.template()];
  const text = (kind: string, ...more: string[]) => [app.w.newDividerText, app.w.kindTexts[kind], ...more];
  assert.deepEqual(its.field('kind').options.map((o) => o.textContent), choices.kinds.map((k) => app.w.kinds[k]));
  assert.deepEqual(now(), [text('list'), [], '']);
  assert.ok(its.form.querySelector('fieldset')!.hidden, 'no empty box');
  await its.write('kind', 'projects');
  assert.deepEqual(now(), [text('projects'), [], 'project']);
  await its.write('kind', 'recipes');
  assert.deepEqual(now(), [text('recipes'), [], 'recipe']);
  await its.write('kind', 'spirit');
  assert.deepEqual(now(), [text('spirit', app.w.ownTemplates), ['Study ✓', 'Runes'], null], 'the cards and the runes are made only when asked for');
  await its.write('kind', 'list');
  assert.deepEqual(now(), [text('list'), [], '']);
  await its.write('template', 'Templates/Kit.md');
  await its.write('kind', 'projects');
  assert.equal(its.template(), 'Templates/Kit.md', 'the one chosen stays');
});

test('a new section is asked for with all that was chosen', async () => {
  const its = await newOne();
  await its.write('name', 'Garden');
  await its.write('kind', 'area');
  await its.send();
  assert.deepEqual(sent, [['add-divider', { name: 'Garden', icon: '', kind: 'area', folders: ['Inbox', 'Ideas'] }]]);
  assert.equal(said().text, app.w.dividerAdded('Garden'));
  await its.write('kind', 'projects');
  await its.send();
  assert.deepEqual(sent[1][1], { name: 'Garden', icon: '', kind: 'projects', folders: [], template: 'project' });
});

test('closed, the button is there again, with the keyboard on it', async () => {
  const its = await newOne();
  await its.click(app.w.cancel);
  assert.equal(its.box.querySelector('form'), null);
  assert.equal(document.activeElement, its.box.saying('button', app.w.newDivider));
  assert.equal(its.box.querySelector('details'), null, 'nothing in the Archive');
});

test('the ones in the Archive come back', async () => {
  const box = moreSections([{ folder: 'Archive/Old', name: 'Old', icon: '🌙' }, { folder: 'Archive/Plain', name: 'Plain', icon: '' }], choices);
  assert.equal(box.querySelector('summary').textContent, app.w.inArchive(2));
  assert.deepEqual(box.all('.named').map((x: FakeElement) => x.textContent), ['🌙 Old', 'Plain']);
  const back = box.all('.kind-line')[1].querySelector('button');
  assert.equal(back.getAttribute('aria-label'), `${app.w.backAsDivider}: Plain`);
  await back.happens('click');
  assert.deepEqual([sent, said().text, again], [[['restore-divider', { folder: 'Archive/Plain' }]], app.w.dividerBack('Plain'), 1]);
});

// --- After the page started again -----------------------------------------------------------------------------

test('what was done is said once, and stays when there are links to see to', () => {
  sayAfter();
  assert.deepEqual(toast(), []);
  kept.set('said', JSON.stringify({ text: 'Done.', left: [] }));
  sayAfter();
  assert.deepEqual([toast(), said()], [[['toast ok', 'Done.']], null]);
  const goes = () => body.querySelector('.toast')!.listeners.has('pointerleave');
  assert.ok(goes());
  kept.set('said', JSON.stringify({ text: 'Done.', left: ['Plan.md'] }));
  sayAfter();
  assert.deepEqual(toast(), [['toast ok', `Done. ${app.w.linksLeft(['Plan.md'])}`]]);
  assert.ok(!goes());
});
