// SPDX-License-Identifier: GPL-3.0-or-later
// A section as a list or as loose sheets, Reference, what a search found, and the top of a section with its new note.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { FakeElement, body, document } from './fakePage.ts';

// @ts-expect-error: a page's module, plain JavaScript.
const { showFound, showList, showSheets } = await import('../src/settings/static/page/listpage.js');
// @ts-expect-error: a page's module, plain JavaScript.
const { showMisc } = await import('../src/settings/static/page/miscpage.js');
// @ts-expect-error: a page's module, plain JavaScript.
const { folderTop } = await import('../src/settings/static/page/foldertop.js');
// @ts-expect-error: a page's module, plain JavaScript.
const app = await import('../src/settings/static/page/notebookapp.js');

const place = (globalThis as any).location as { hash: string };
const D = 'Garden';
let sent: [string, any][];
/** What was read, with what it was asked. */
let read: string[];
let answers: Record<string, any>;
let on: string[];
beforeEach(() => {
  [sent, read, answers, on] = [[], [], { filters: { fields: [], values: {}, chosen: { by: {}, sort: '' } } }, []];
  place.hash = '';
  document.activeElement = null;
  body.replaceChildren();
  open('list');
  globalThis.fetch = (async (url: string, options?: { body: string }) => {
    const [what, asked] = url.replace('/api/notebook/', '').split('?');
    if (options) sent.push([what, JSON.parse(options.body)]);
    else read.push(`${what} ${new URLSearchParams(asked)}`);
    let answer = answers[what] ?? { ok: true };
    if (typeof answer === 'function') answer = await answer(new URLSearchParams(asked));
    if (answer instanceof TypeError) throw answer;
    return new Response(JSON.stringify(answer instanceof Error ? { error: answer.message } : answer), { status: answer instanceof Error ? 400 : 200 });
  }) as typeof fetch;
});
const open = (kind: string, more: object = {}) => {
  app.setBook({ language: 'en', vaultName: 'Notes', readOnly: false, dividers: [{ folder: D, name: 'The garden', colour: 2, kind }, { folder: 'Books', name: 'Books', colour: 4 }], own: [], closed: [], lists: [], ...more });
  app.setLanguage('en');
  app.setLive(null);
};
const settled = (ms = 5) => new Promise((r) => setTimeout(r, ms));
const shell = {
  turnTo: (at: string, cls: string, ...content: any[]) => {
    on = [at, cls];
    body.replaceChildren(...content.flat().filter(Boolean));
  },
  folderTop: (folder: string) => Object.assign(new FakeElement('h1'), { textContent: `top of ${folder}` }),
};
const notes = (n: number, dir = D) => Array.from({ length: n }, (_, i) => ({ note: `${dir}/N${i}.md`, name: `N${i}`, folder: dir.split('/')[0], changed: '2020-02-03T12:00:00Z', lines: [{ text: `Says ${i}` }], cut: false }));
const links = (box: FakeElement = body) => box.all('a').map((a) => a.textContent);
const button = (text: string) => body.saying('button', text);
const type = (x: FakeElement, text: string, what = 'input') => { x.value = text; return x.happens(what); };

// --- A list and loose sheets ----------------------------------------------------------------------------------

for (const [name, show, what, first] of [['a list', showList, 'divider', 12], ['loose sheets', showSheets, 'sheets', 24]] as const) {
  test(`${name}: a part for each folder, the first notes of a long one, and then all`, async () => {
    answers[what] = [{ name: '', notes: notes(30) }, { name: 'Trees', notes: notes(2, `${D}/Trees`) }];
    await show(D, app.nextTurn(), shell);
    assert.deepEqual([on, body.children[0].textContent, read.sort()], [[`in:${D}`, 'c2'], `top of ${D}`, [`${what} folder=${D}`, `filters folder=${D}`].sort()]);
    const parts = () => body.all('section').map((s) => [s.querySelector('h2')?.textContent ?? '', s.all('li').length]);
    assert.deepEqual(parts(), [['', first], ['Trees', 2]]);
    await button(app.w.showAll(30)).happens('click');
    assert.deepEqual([parts()[0], body.all('button').length, new Set(links()).size], [['', 30], 0, 30]);
  });

  test(`${name}: only the notes chosen, and a section with none says so`, async () => {
    answers[what] = [{ name: '', notes: notes(3) }, { name: 'Trees', notes: notes(1, `${D}/Trees`) }];
    answers.filters = { fields: [{ name: 'dish', kind: 'choice', options: ['soup', 'cake'] }], values: { [`${D}/N1.md`]: { dish: 'soup' } }, chosen: { by: {}, sort: '' } };
    await show(D, app.nextTurn(), shell);
    assert.equal(body.all('li').length, 4);
    await type(body.querySelector('.filters')!.querySelector('select')!, 'soup', 'change');
    assert.deepEqual([body.all('section').length, body.all('section')[0].all('li').length, body.querySelector('.count')!.textContent], [1, 1, app.w.notesLeft(1)]);
    answers[what] = [];
    await show(D, app.nextTurn(), shell);
    assert.deepEqual([body.all('section').length, body.children.at(-1)!.textContent], [0, app.w.empty]);
  });

  test(`${name}: an answer for a page that was left is dropped`, async () => {
    answers[what] = [];
    const mine = app.nextTurn();
    app.nextTurn();
    await show(D, mine, shell);
    assert.deepEqual(on, []);
  });
}

test('loose sheets are cards, with how each note begins; the keyboard goes to the first of the rest', async () => {
  answers.sheets = [{ name: '', notes: notes(25) }];
  await showSheets(D, app.nextTurn(), shell);
  assert.ok(body.querySelector('.cards-here')!.querySelector('.sheets'));
  assert.match(body.querySelector('.sheet')!.textContent, /^N0Says 0.+/, 'with its day');
  await button(app.w.showAll(25)).happens('click');
  assert.equal(document.activeElement!.textContent, 'N24');
});

// --- The search -----------------------------------------------------------------------------------------------

test('what a search found, and how much', async () => {
  const says = () => body.querySelector('[role="status"]')!.textContent;
  answers.search = notes(2, 'Books').map((n) => ({ ...n, around: 'by the sea' }));
  await showFound('sea & sky', app.nextTurn(), shell);
  assert.deepEqual([on, read, says()], [['find', 'settings'], ['search q=sea+%26+sky'], app.w.found(2)]);
  assert.deepEqual([body.querySelector('.around')!.textContent, body.querySelector('.swatch')!.className], ['…by the sea…', 'swatch c4']);
  answers.search = notes(59);
  await showFound('sea', app.nextTurn(), shell);
  assert.equal(says(), app.w.found(59));
  answers.search = notes(60);
  await showFound('sea', app.nextTurn(), shell);
  assert.equal(says(), app.w.foundMany(60));
  answers.search = [];
  await showFound('sea', app.nextTurn(), shell);
  assert.deepEqual([says(), body.all('li').length], [app.w.none('sea'), 0]);
  on = [];
  const mine = app.nextTurn();
  app.nextTurn();
  await showFound('sea', mine, shell);
  assert.deepEqual(on, []);
});

// --- Reference ------------------------------------------------------------------------------------------------

const misc = (more: object = {}) => ({
  all: 20, guides: [{ note: `${D}/Guide.md`, name: 'Guide' }],
  groups: [{ name: '', folder: D, notes: notes(2), locked: [{ name: 'Codes', file: `${D}/Codes.mdenc` }] }, { name: 'Trees', folder: `${D}/Trees`, notes: notes(1, `${D}/Trees`), locked: [] }, { name: 'Bare', folder: `${D}/Bare`, notes: [], locked: [] }], ...more,
});
const drawMisc = async (more: object = {}) => {
  answers.misc = misc(more);
  await showMisc(D, app.nextTurn(), shell);
  const field = (label: string) => body.querySelector(`[aria-label="${label}"]`)!;
  return { form: body.querySelector('form')!, title: field(app.w.noteName), where: field(app.w.whichFolder), text: field(app.w.text), look: body.querySelector('.look-here')!, wrong: body.querySelector('.bad')!, open: () => button(app.w.addNote).happens('click') };
};

test('Reference shows what each note says, by folder; an encrypted one is a lock that opens Obsidian', async () => {
  await drawMisc();
  assert.deepEqual([on, body.querySelector('h1')!.textContent, body.querySelector('.about')!.textContent], [[`in:${D}`, 'c2'], 'The garden', 'Guide']);
  assert.deepEqual(body.all('section').map((s) => [s.querySelector('h2')?.textContent, links(s)]), [[undefined, ['N0', 'N1', 'Codes']], ['Trees', ['N0']]]);
  assert.equal(body.querySelector('.sheet')!.textContent, 'N0Says 0', 'with no day');
  const locked = body.querySelector('.locked-sheet')!;
  assert.match(locked.querySelector('a')!.getAttribute('href')!, /^obsidian:.*Codes\.mdenc$/);
  assert.match(locked.textContent, new RegExp(app.w.lockedNote));
  await drawMisc({ guides: [], groups: [{ name: '', folder: D, notes: [], locked: [] }] });
  assert.deepEqual([body.querySelector('.about'), body.children.at(-1)!.textContent, body.querySelector('select')], [null, app.w.empty, null]);
});

test('Reference: an answer for a page that was left is dropped', async () => {
  answers.misc = misc();
  const mine = app.nextTurn();
  app.nextTurn();
  await showMisc(D, mine, shell);
  assert.deepEqual([on, app.live], [[], null]);
});

test('with many notes there is a field to look in them, asked once the typing stops', async () => {
  assert.equal((await drawMisc({ all: 12 })).look, null);
  const { look } = await drawMisc({ all: 13 });
  read = [];
  answers.misc = misc({ groups: [] });
  void type(look, 's');
  await type(look, ' sea ');
  assert.deepEqual([read, body.children.at(-1)!.textContent], [[`misc folder=${D}&q=sea`], app.w.none('sea')]);
  answers.misc = new Error('No.');
  await type(look, 'x');
  assert.equal(body.children.at(-1)!.textContent, app.w.none('sea'), 'what is there stays');
});

test('an older answer never comes over a newer one, nor over another page', async () => {
  const { look } = await drawMisc();
  const waiting: Record<string, () => void> = {};
  answers.misc = async (asked: URLSearchParams) => {
    const q = asked.get('q')!;
    await new Promise<void>((r) => { waiting[q] = r; });
    return misc({ groups: [{ name: '', folder: D, notes: [{ ...notes(1)[0], name: `for ${q}` }], locked: [] }] });
  };
  void type(look, 'a');
  await settled(170);
  void type(look, 'b');
  await settled(170);
  waiting.b();
  await settled();
  waiting.a();
  await settled();
  assert.deepEqual(links(body.children.at(-1)!), ['for b']);
  void type(look, 'c');
  await settled(170);
  app.nextTurn();
  waiting.c();
  await settled();
  assert.deepEqual(links(body.children.at(-1)!), ['for b']);
});

test('a note is written down there, in the folder chosen, and the page has it', async () => {
  const its = await drawMisc();
  assert.ok(its.form.hidden);
  await its.open();
  assert.deepEqual(its.where.options.map((o) => [o.value, o.textContent]), [[D, 'The garden'], [`${D}/Trees`, 'Trees'], [`${D}/Bare`, 'Bare']]);
  [its.title.value, its.text.value, its.where.value, its.look.value] = ['Pine', 'Tall.', `${D}/Trees`, 'old'];
  answers['add-misc'] = new Error('No.');
  await its.form.happens('submit');
  assert.deepEqual([its.wrong.textContent, its.text.value, its.form.hidden], ['No.', 'Tall.', false]);
  answers['add-misc'] = { note: 'x' };
  answers.misc = misc({ groups: [{ name: '', folder: D, notes: [{ ...notes(1)[0], name: 'Pine' }], locked: [] }] });
  await its.form.happens('submit');
  assert.deepEqual(sent[1], ['add-misc', { divider: D, folder: `${D}/Trees`, title: 'Pine', text: 'Tall.' }]);
  assert.deepEqual([its.title.value, its.text.value, its.look.value, its.form.hidden, its.wrong.textContent, links(body.children.at(-1)!)], ['', '', '', true, '', ['Pine']]);
  assert.equal(document.activeElement, button(app.w.addNote));
  // With one folder there is nothing to choose.
  const one = await drawMisc({ all: 1, groups: [misc().groups[0]] });
  assert.equal(one.where, null);
  await one.form.happens('submit');
  assert.equal(sent[2][1].folder, D);
});

test('what was being looked for when a note is kept is not shown over it', async () => {
  const its = await drawMisc();
  await its.open();
  void type(its.look, 'sea');
  read = [];
  await its.form.happens('submit');
  await settled(170);
  assert.deepEqual(read, [`misc folder=${D}&q=`]);
});

test('what is written and not kept is said once, before the page turns', async () => {
  const its = await drawMisc();
  const { leave } = app.live;
  its.text.value = 'Tall.';
  assert.deepEqual([await leave(), app.live.stuck], [true, false], 'the form is closed');
  await its.open();
  its.text.value = '  ';
  assert.deepEqual([await leave(), app.live.stuck], [true, false]);
  await type(its.text, 'Tall.');
  assert.deepEqual([app.live.stuck, await leave(), its.wrong.textContent, document.activeElement === its.text], [true, false, app.w.notKept, true]);
  assert.equal(await leave(), true, 'the second time it turns');
  await type(its.text, 'Taller.');
  assert.equal(await leave(), false, 'but not with more written');
  body.replaceChildren();
  assert.equal(app.live.stuck, false);
});

test('a notebook that is only read has nowhere to write', async () => {
  open('misc', { readOnly: true });
  await drawMisc();
  assert.deepEqual([body.querySelector('.top')!.children.length, body.querySelector('form')!.hidden, await app.live.leave()], [1, true, true]);
});

// --- The top of a section -------------------------------------------------------------------------------------

const top = (kind: string, more: object = {}, ...tools: FakeElement[]) => {
  open(kind, more);
  body.replaceChildren(...folderTop(D, ...tools));
  return { form: body.querySelector('form')!, name: body.querySelector('input')!, pick: body.querySelector('select')!, says: body.querySelector('.bad')! };
};

test('a new note is asked for by its name, and opens', async () => {
  const its = top('list', {}, new FakeElement('i'));
  assert.deepEqual([body.children[0].children.map((x) => x.tagName), body.querySelector('h1')!.textContent, its.pick, its.form.hidden], [['H1', 'I', 'BUTTON'], 'The garden', null, true]);
  const start = button(app.w.newNote);
  await start.happens('click');
  assert.deepEqual([its.form.hidden, start.getAttribute('aria-expanded'), document.activeElement === its.name], [false, 'true', true]);
  its.name.value = 'Pine';
  answers.new = new Error('There is one already.');
  await its.form.happens('submit');
  assert.deepEqual([its.says.textContent, place.hash], ['There is one already.', '']);
  answers.new = { note: `${D}/Pine.md` };
  await its.form.happens('submit');
  assert.deepEqual([sent[1], place.hash], [['new', { folder: D, title: 'Pine' }], `#/note/${encodeURIComponent(`${D}/Pine.md`)}`]);
  document.activeElement = null;
  await start.happens('click');
  assert.deepEqual([its.form.hidden, start.getAttribute('aria-expanded'), document.activeElement], [true, 'false', null]);
});

test('a new note is made once, however many times it is asked for, and says why when it is not', async () => {
  const its = top('list');
  let go = () => {};
  answers.new = async () => { await new Promise<void>((r) => { go = r; }); return new Error('There is one already.'); };
  const first = its.form.happens('submit');
  void its.form.happens('submit');
  await settled();
  assert.equal(sent.length, 1);
  go();
  await first;
  assert.equal(its.says.textContent, 'There is one already.');
  answers.new = new TypeError('Failed to fetch');
  const second = its.form.happens('submit');
  assert.equal(its.says.textContent, '');
  await second;
  assert.deepEqual([sent.length, its.says.textContent], [2, app.w.failed]);
});

test('a notebook that is only read has no new note', () => {
  top('projects', { readOnly: true });
  assert.deepEqual([body.all('button, form, select').length, body.querySelector('h1')!.textContent, read.length], [0, 'The garden', 0]);
});

test('on a shelf, what the title is has to be said, or that it is only a note', async () => {
  const { pick, form } = top('shelf');
  assert.ok(pick.attributes.has('required'));
  assert.deepEqual([pick.options[0].value, pick.options.at(-1)!.textContent, pick.options.length], ['', app.w.justNote, Object.keys(app.w.oneMedia).length + 2]);
  const film = Object.keys(app.w.oneMedia)[1];
  pick.value = film;
  await form.happens('submit');
  pick.value = pick.options.at(-1)!.value;
  await form.happens('submit');
  assert.deepEqual(sent.map(([, x]) => x.kind), [film, undefined]);
});

test('a project has a kind, one of those there are or a new one', async () => {
  answers['project-types'] = new Error('No.');
  const { pick, form } = top('projects');
  await settled();
  const kinds = () => pick.options.map((o) => o.textContent);
  assert.deepEqual(kinds(), [app.w.noType, app.w.addTypeHere]);
  await form.happens('submit');
  assert.ok(!('type' in sent[0][1]));
  // A kind can be called anything.
  answers['project-types'] = { types: [{ name: 'Knitting' }, { name: '+' }], shapes: [{ id: 'simple', name: 'Simple', fields: [], leftOff: [], parts: [] }] };
  const another = async () => {
    Object.defineProperty(pick, 'selectedOptions', { configurable: true, get: () => [pick.options.at(-1)] });
    pick.value = '+';
    await pick.happens('change');
    delete (pick as any).selectedOptions;
  };
  await another();
  assert.deepEqual([kinds(), pick.value], [[app.w.noType, 'Knitting', '+', app.w.addTypeHere], ''], 'read again, and the one chosen before is back');
  await type(pick, 'Knitting', 'change');
  await form.happens('submit');
  assert.equal(sent[1][1].type, 'Knitting');
  body.querySelector('dialog')!.remove();
  read = [];
  await another();
  assert.deepEqual([pick.value, read], ['Knitting', []], 'known by now');
  // The new one is chosen as soon as it's made.
  const dialog = body.querySelector('dialog')!;
  dialog.querySelector('button')!.happens('click');
  dialog.querySelector('input')!.value = 'Sewing';
  answers['add-project-type'] = { name: 'Sewing' };
  answers['project-types'].types.push({ name: 'Sewing' });
  await dialog.querySelector('form')!.happens('submit');
  await settled();
  assert.deepEqual([pick.value, document.activeElement === pick], ['Sewing', true]);
});
