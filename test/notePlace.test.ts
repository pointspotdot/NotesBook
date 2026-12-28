// SPDX-License-Identifier: GPL-3.0-or-later
// Another name or place for the open note, or the trash: what is asked before it, and what the service is asked for.
// What is done to the files is tested in notebookMove.test.ts.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { FakeElement, body, document } from './fakePage.ts';

// @ts-expect-error: a page's module, plain JavaScript.
const { inInbox, isTemplate, placeItems, titleOf } = await import('../src/settings/static/page/noteplace.js');
// @ts-expect-error: a page's module, plain JavaScript.
const app = await import('../src/settings/static/page/notebookapp.js');

const NOTE = 'Projects/Garden/Pond.md';
const FOLDERS = [
  { folder: 'Crafts', name: 'Crafts', icon: '🧶', inside: [] },
  { folder: 'Projects', name: 'Projects', inside: [{ folder: 'Projects/Garden', name: 'Garden', deep: 0 }, { folder: 'Projects/Garden/Old', name: 'Old', deep: 1 }] },
];
let sent: [string, any][];
let answers: Record<string, any>;
/** What was done, in order: the note saved and closed, the address changed, the page shown again. */
let did: string[];
let open: any;
beforeEach(() => {
  sent = [];
  answers = { '/api/notebook/note-folders': FOLDERS, '/api/notebook/links-to': { count: 0 } };
  did = [];
  body.replaceChildren();
  document.activeElement = null;
  app.setBook({ language: 'en', readOnly: false, inbox: 'Inbox', templatesFolder: 'Templates', dividers: [{ folder: 'Projects', name: 'Making' }], own: [], closed: [] });
  app.setLanguage('en');
  app.nextTurn();
  open = { held: false, running: null, saves: true, saveAll: async () => (did.push('saved'), open.saves), close: () => did.push('closed') };
  app.setLive(open);
  Object.assign(globalThis, { history: { replaceState: (_: unknown, __: string, to: string) => did.push(`now ${to}`), pushState: (_: unknown, __: string, to: string) => did.push(`to ${to}`) } });
  globalThis.fetch = (async (url: string, options?: { body: string }) => {
    if (options) sent.push([url, JSON.parse(options.body)]);
    const answer = answers[url.split('?')[0]] ?? { ok: true };
    return new Response(JSON.stringify(answer instanceof Error ? { error: answer.message } : answer), { status: answer instanceof Error ? 400 : 200 });
  }) as typeof fetch;
});

const back = { hash: '#/in/Projects' };
const items = (place: object = {}, note = NOTE): { text: string; says?: string; run: () => void }[] => placeItems(note, place, back, async (again: boolean) => void did.push(`shown ${again}`));
const settled = () => new Promise((r) => setTimeout(r, 5));
const dialog = () => body.querySelector('dialog');
/** Opens one of the menu's dialogs. */
async function asked(text: string, place: object = {}): Promise<FakeElement> {
  items(place).find((x) => x.text === text)!.run();
  await settled();
  assert.ok(dialog()?.open, `${text} asks nothing`);
  return dialog()!;
}
const said = () => body.querySelector('.said-here')?.querySelector('span')?.textContent;
const at = (note: string) => `#/note/${encodeURIComponent(note)}`;

test('what can be done with a note goes by where it is', () => {
  const { w } = app;
  assert.deepEqual(items().map((x) => x.text), [w.renameNote, w.moveNote, w.archiveNote, w.deleteNote]);
  assert.deepEqual(items({ archived: true }).map((x) => x.text), [w.renameNote, w.moveNote, w.deleteNote]);
  assert.deepEqual(items({ archived: true, from: 'Projects/Pond.md' }).map((x) => x.text), [w.renameNote, w.moveNote, w.noteBack, w.deleteNote]);
  assert.deepEqual(items({ stays: true }), [{ says: w.noteStays }]);
});

test('a template and a note in the Inbox are told by their folder', () => {
  assert.deepEqual(['Templates/Project.md', 'Templates 2/Project.md', 'Projects/Pond.md'].map(isTemplate), [true, false, false]);
  assert.deepEqual(['Inbox/Idea.md', 'Inboxes/Idea.md', 'Projects/Pond.md'].map(inInbox), [true, false, false]);
  app.book.dividers.push({ folder: 'Inbox', name: 'Inbox' });
  assert.equal(inInbox('Inbox/Idea.md'), false, 'a section of its own');
  assert.equal(titleOf('Projects/A.b.MD'), 'A.b');
});

test('another name: the note is saved and still while it changes, and is shown with its new one', async () => {
  const box = await asked(app.w.renameNote);
  const input = box.querySelector('input')!;
  assert.equal(input.value, 'Pond');
  input.value = ' Lake ';
  open.running = Promise.reject(new Error('a save that failed'));
  answers['/api/notebook/rename-note'] = { note: 'Projects/Garden/Lake.md' };
  const done = box.querySelector('form')!.happens('submit');
  assert.equal(box.querySelector('.status')!.textContent, app.w.changingNote);
  // Once is enough, and it isn't left in the middle.
  await box.querySelector('form')!.happens('submit');
  let stayed = false;
  await box.happens('cancel', { preventDefault: () => { stayed = true; } });
  await done;
  await settled();
  assert.equal(stayed, true);
  assert.deepEqual(sent, [['/api/notebook/rename-note', { note: NOTE, name: 'Lake' }]]);
  assert.equal(open.held, true);
  assert.deepEqual(did, ['saved', 'closed', `now ${at('Projects/Garden/Lake.md')}`, 'shown true']);
  assert.equal(app.live, null);
  assert.equal(dialog(), null);
  assert.equal(said(), app.w.noteRenamed('Lake'));
});

test('the same name changes nothing, and Cancel too', async () => {
  let box = await asked(app.w.renameNote);
  await box.querySelector('form')!.happens('submit');
  assert.equal(dialog(), null);
  box = await asked(app.w.renameNote);
  await box.saying('button', app.w.cancel).happens('click');
  assert.equal(dialog(), null);
  assert.deepEqual([sent, did], [[], []]);
});

test("what goes wrong is said, and the note goes on as it was", async () => {
  const box = await asked(app.w.renameNote);
  box.querySelector('input')!.value = 'Lake';
  answers['/api/notebook/rename-note'] = new Error('There is one.');
  await box.querySelector('form')!.happens('submit');
  await settled();
  const says = box.querySelector('.status')!;
  assert.equal(says.textContent, 'There is one.');
  assert.ok(says.classList.contains('bad'));
  assert.equal(open.held, false);
  assert.equal(app.live, open);
  assert.ok(box.all('button').every((b) => !b.disabled));
  assert.deepEqual(did, ['saved']);
  // And it can be done again.
  answers['/api/notebook/rename-note'] = { note: 'Projects/Garden/Lake.md' };
  await box.querySelector('form')!.happens('submit');
  await settled();
  assert.equal(dialog(), null);
  assert.equal(sent.length, 2);
});

test("a note that can't be saved keeps its name, and asks by itself", async () => {
  const box = await asked(app.w.renameNote);
  box.querySelector('input')!.value = 'Lake';
  open.saves = false;
  await box.querySelector('form')!.happens('submit');
  assert.equal(dialog(), null);
  assert.deepEqual([sent, did], [[], ['saved']]);
});

test('the links that stayed as they were are said', async () => {
  const box = await asked(app.w.renameNote);
  box.querySelector('input')!.value = 'Lake';
  answers['/api/notebook/rename-note'] = { note: 'Projects/Garden/Lake.md', left: ['Home.md'] };
  await box.querySelector('form')!.happens('submit');
  await settled();
  assert.equal(said(), `${app.w.noteRenamed('Lake')} ${app.w.noteLinksLeft(['Home.md'])}`);
});

test('another place: its section and folder are chosen, and another can be', async () => {
  const box = await asked(app.w.moveNote);
  const [top, inner] = box.all('select');
  assert.deepEqual(top.options.map((o) => o.textContent), ['🧶 Crafts', 'Projects']);
  assert.deepEqual([top.value, inner.value], ['Projects', 'Projects/Garden']);
  assert.deepEqual(inner.options.map((o) => o.textContent), [app.w.noFolder, 'Garden', '\u2003Old']);
  top.value = 'Crafts';
  await top.happens('change');
  assert.equal(inner.parent!.hidden, true);
  assert.deepEqual(inner.options.map((o) => o.value), ['Crafts']);
  inner.value = 'Crafts';
  answers['/api/notebook/move-note'] = { note: 'Crafts/Pond.md' };
  await box.querySelector('form')!.happens('submit');
  await settled();
  assert.deepEqual(sent, [['/api/notebook/move-note', { note: NOTE, folder: 'Crafts' }]]);
  assert.ok(did.includes(`now ${at('Crafts/Pond.md')}`));
  assert.equal(said(), app.w.noteMoved('Pond'));
});

test('the same place changes nothing; without folders to choose from, it says why', async () => {
  const box = await asked(app.w.moveNote);
  await box.querySelector('form')!.happens('submit');
  assert.deepEqual([sent, dialog()], [[], null]);
  answers['/api/notebook/note-folders'] = new Error('No.');
  items().find((x) => x.text === app.w.moveNote)!.run();
  await settled();
  assert.equal(dialog(), null);
  assert.equal(said(), 'No.');
});

test('nothing is asked over another page, when the note was left meanwhile', async () => {
  for (const text of [app.w.moveNote, app.w.deleteNote]) {
    items().find((x) => x.text === text)!.run();
    app.nextTurn();
    await settled();
    assert.equal(dialog(), null, text);
  }
  answers['/api/notebook/links-to'] = new Error('No.');
  items().find((x) => x.text === app.w.deleteNote)!.run();
  app.nextTurn();
  await settled();
  assert.equal(said(), undefined);
});

test('to the Archive, and back to the section it came from', async () => {
  let box = await asked(app.w.archiveNote);
  await box.querySelector('form')!.happens('submit');
  await settled();
  assert.deepEqual(sent, [['/api/notebook/archive-note', { note: NOTE }]]);
  assert.ok(did.includes('now #/in/Projects'));
  assert.equal(said(), app.w.noteArchived('Pond'));
  app.setLive(open);
  const place = { archived: true, from: NOTE };
  box = await asked(app.w.noteBack, place);
  assert.ok(box.textContent.includes(app.w.noteBackText('Making / Garden')), box.textContent);
  answers['/api/notebook/back-note'] = { note: NOTE };
  await box.querySelector('form')!.happens('submit');
  await settled();
  assert.deepEqual(sent[1], ['/api/notebook/back-note', { note: NOTE }]);
  assert.ok(did.includes(`now ${at(NOTE)}`));
  box = await asked(app.w.noteBack, { archived: true, from: 'Pond.md' });
  assert.ok(box.textContent.includes(app.w.noteBackText(app.w.loose)));
});

test('to the trash: the notes that link to it are counted, and it can come back', async () => {
  answers['/api/notebook/links-to'] = { count: 3 };
  const box = await asked(app.w.deleteNote);
  assert.ok(box.textContent.includes(app.w.deleteNoteLinks(3)));
  answers['/api/notebook/delete-note'] = { trash: 't1' };
  const done = box.querySelector('form')!.happens('submit');
  assert.equal(box.querySelector('.status')!.textContent, app.w.deletingNote);
  await done;
  await settled();
  assert.equal(said(), app.w.noteDeleted('Pond'));
  assert.ok(did.includes('now #/in/Projects'));
  did = [];
  await body.querySelector('.said-here')!.saying('button', app.w.undo).happens('click');
  await settled();
  assert.deepEqual(sent[1], ['/api/notebook/undo-delete', { note: NOTE, trash: 't1' }]);
  assert.deepEqual(did, [`to ${at(NOTE)}`, 'shown true']);
  assert.equal(said(), app.w.noteIsBack('Pond'));
});

test("a note nothing links to says nothing of links; one that couldn't come back says why", async () => {
  const box = await asked(app.w.deleteNote);
  assert.equal(box.all('p')[0].textContent, app.w.deleteNoteText);
  answers['/api/notebook/delete-note'] = { trash: 't1' };
  await box.querySelector('form')!.happens('submit');
  await settled();
  did = [];
  answers['/api/notebook/undo-delete'] = new Error('It is not in the trash.');
  await body.querySelector('.said-here')!.saying('button', app.w.undo).happens('click');
  await settled();
  assert.equal(said(), 'It is not in the trash.');
  assert.deepEqual(did, []);
});
