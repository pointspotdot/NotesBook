// SPDX-License-Identifier: GPL-3.0-or-later
// What the box a note is written in does with the vault: its links, the images and files put in it and the time; and the
// menu of a note.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { FakeElement, body, document } from './fakePage.ts';

// @ts-expect-error: a page's module, plain JavaScript.
const { askFiles, askImages, forWriting, timed } = await import('../src/settings/static/page/notewriting.js');
// @ts-expect-error: a page's module, plain JavaScript.
const { dropDown } = await import('../src/settings/static/page/dropdown.js');
// @ts-expect-error: a page's module, plain JavaScript.
const app = await import('../src/settings/static/page/notebookapp.js');

const { location } = globalThis as any;
const NOTE = 'Crafts/Hat.md';
let asked: { url: string; type?: string; body?: any }[];
let answers: Record<string, any>;
let opened: any[][];
let windows: any[][];
beforeEach(() => {
  asked = [];
  answers = {};
  opened = [];
  windows = [];
  document.activeElement = null;
  body.replaceChildren();
  location.hash = '#/here';
  app.setBook({ language: 'en', readOnly: false, dividers: [{ folder: 'Crafts', name: 'Crafts' }], own: [], closed: ['Phone'] });
  app.setLanguage('en');
  Object.assign(globalThis, { window: { open: (...args: any[]) => windows.push(args) } });
  globalThis.fetch = (async (url: string, options?: { body: any; headers: Record<string, string> }) => {
    const type = options?.headers['Content-Type'];
    asked.push({ url, ...(options ? { type, body: type === 'application/json' ? JSON.parse(options.body) : options.body } : {}) });
    const answer = answers[url.split('?')[0]] ?? { ok: true };
    if (answer instanceof TypeError) throw answer;
    return new Response(JSON.stringify(answer instanceof Error ? { error: answer.message } : answer), { status: answer instanceof Error ? 400 : 200 });
  }) as typeof fetch;
});

const box = (mine: number | null = app.nextTurn()) => {
  const says = new FakeElement('p');
  return { says, ...forWriting(NOTE, says, mine, (...args: any[]) => opened.push(args)) };
};
const file = (name: string, type = '', size = 10) => ({ name, type, size }) as File;

// --- Links ----------------------------------------------------------------------------------------------------

test('a link opens its note here, and a web address in the browser', async () => {
  answers['/api/notebook/links'] = [{ note: 'People/Ana.md', name: 'Ana' }];
  const { open, says } = box();
  says.textContent = 'before';
  await open({ note: 'Ana' });
  assert.deepEqual(asked[0].body, { note: NOTE, text: '[[Ana]]' });
  assert.equal(location.hash, `#/note/${encodeURIComponent('People/Ana.md')}`);
  assert.equal(says.textContent, '');
  await open({ url: 'https://example.com' });
  assert.deepEqual(windows, [['https://example.com', '_blank', 'noopener']]);
  assert.equal(asked.length, 1);
});

test("a link to a note that isn't there, or that only the phone writes, says so", async () => {
  const { open, says } = box();
  answers['/api/notebook/links'] = [];
  await open({ note: 'Nobody' });
  assert.equal(says.textContent, app.w.noNote('Nobody'));
  answers['/api/notebook/links'] = [{ note: 'Phone/Health.md' }];
  await open({ note: 'Health' });
  assert.equal(says.textContent, app.w.phoneOwn);
  answers['/api/notebook/links'] = new TypeError('no answer');
  await open({ note: 'Health' });
  assert.equal(says.textContent, app.w.failed);
  assert.equal(location.hash, '#/here');
});

test('a locked note opens in Obsidian', async () => {
  answers['/api/notebook/links'] = [{ file: 'Crafts/Secret.md', name: 'Secret', locked: true }];
  const clicked: (string | null)[] = [];
  Object.assign(FakeElement.prototype, { click(this: FakeElement) { clicked.push(this.getAttribute('href')); } });
  await box().open({ note: 'Secret' });
  assert.equal(clicked.length, 1);
  assert.match(clicked[0]!, /^obsidian:.*Secret/);
});

test("a PDF opens at the page its link says, with the note's section", async () => {
  const { open, says } = box();
  answers['/api/notebook/find-book'] = { book: 'Crafts/Hat.pdf' };
  await open({ note: 'Hat.pdf#page=7' });
  await open({ note: 'Hat.PDF' });
  assert.deepEqual(asked.map((a) => a.url), ['/api/notebook/find-book?name=Hat.pdf', '/api/notebook/find-book?name=Hat.PDF']);
  assert.deepEqual(opened, [['Crafts/Hat.pdf', '7', 'Crafts'], ['Crafts/Hat.pdf', undefined, 'Crafts']]);
  answers['/api/notebook/find-book'] = { book: null };
  await open({ note: 'Gone.pdf' });
  assert.equal(says.textContent, app.w.noBook('Gone.pdf'));
  assert.equal(opened.length, 2);
});

test('any other file is opened by the computer, or shown in its folder', async () => {
  const { open, says } = box();
  answers['/api/notebook/links'] = [];
  answers['/api/notebook/open-file'] = { opens: true };
  await open({ note: 'Chart.xlsx' });
  assert.deepEqual(asked[1].body, { note: NOTE, name: 'Chart.xlsx' });
  assert.equal(says.textContent, '');
  answers['/api/notebook/open-file'] = { opens: false };
  await open({ note: 'Run.exe' });
  assert.equal(says.textContent, app.w.inItsFolder);
  // A name with a dot and a number isn't a file's.
  await open({ note: 'Version 1.2' });
  assert.equal(says.textContent, app.w.noNote('Version 1.2'));
});

test('a link asked for on a page that was left opens nothing; beside the notes it still does', async () => {
  answers['/api/notebook/links'] = [{ note: 'People/Ana.md' }];
  answers['/api/notebook/find-book'] = { book: 'Crafts/Hat.pdf' };
  const old = box();
  const asking = [old.open({ note: 'Ana' }), old.open({ note: 'Hat.pdf' })];
  app.nextTurn();
  await Promise.all(asking);
  assert.equal(location.hash, '#/here');
  assert.deepEqual(opened, []);
  const beside = box(null).open({ note: 'Ana' });
  app.nextTurn();
  await beside;
  assert.equal(location.hash, `#/note/${encodeURIComponent('People/Ana.md')}`);
});

// --- Images, files and the time -------------------------------------------------------------------------------

test('an image is shown in the text, a sound plays there, and another file is a name', async () => {
  const { keep, pictures } = box();
  answers['/api/notebook/add-image'] = { image: 'Hat.png' };
  assert.equal(await keep(file('Hat.png', 'image/png'), true), '![[Hat.png]]');
  answers['/api/notebook/add-file'] = { file: 'Song.mp3' };
  assert.equal(await keep(file('Song.mp3'), true), '![[Song.mp3]]');
  answers['/api/notebook/add-file'] = { file: 'Chart 2.xlsx' };
  assert.equal(await keep(file('Chart.xlsx'), true), '[[Chart 2.xlsx]]');
  assert.equal(asked[2].url, `/api/notebook/add-file?note=${encodeURIComponent(NOTE)}&name=Chart.xlsx`);
  assert.equal(asked[2].type, 'application/octet-stream');
  assert.equal(asked[2].body.name, 'Chart.xlsx');
  assert.equal(pictures.src('a b.png'), `/api/notebook/note-image?note=${encodeURIComponent(NOTE)}&name=a%20b.png`);
  assert.equal(pictures.none('x'), app.w.noImage('x'));
});

test("each file that couldn't be kept is said, while the others go in", async () => {
  const { keep, says } = box();
  says.textContent = 'before';
  assert.equal(await keep(file('Big.zip', '', 300_000_001), true), null);
  assert.equal(says.textContent, `Big.zip: ${app.w.fileTooBig}`);
  answers['/api/notebook/add-file'] = new Error('noSpace');
  assert.equal(await keep(file('B.zip'), false), null);
  assert.equal(says.textContent, `Big.zip: ${app.w.fileTooBig} B.zip: noSpace`);
  answers['/api/notebook/add-file'] = { file: 'C.zip' };
  assert.equal(await keep(file('C.zip'), false), '[[C.zip]]');
  assert.match(says.textContent, /Big\.zip.*B\.zip/);
});

test('files are asked for from the computer: images only, or any', async () => {
  const inputs: FakeElement[] = [];
  Object.assign(FakeElement.prototype, { click(this: FakeElement) { inputs.push(this); } });
  const got: any[] = [];
  const text = { files: (all: any[]) => got.push(all) };
  askImages(text);
  askFiles(text);
  assert.match(inputs[0].getAttribute('accept')!, /^image\/png,.*image\/avif$/);
  assert.equal(inputs[1].getAttribute('accept'), null);
  assert.ok(inputs[1].attributes.has('multiple'));
  Object.assign(inputs[1], { files: ['a', 'b'] });
  await inputs[1].happens('change');
  assert.deepEqual(got, [['a', 'b']]);
});

test('the time is written where the cursor is', async () => {
  const wrote: string[] = [];
  const says = new FakeElement('p');
  const text = timed(Object.assign(new EventTarget(), { write: (t: string) => wrote.push(t) }), NOTE, says);
  const stamp = async () => {
    const e = new Event('stamp', { cancelable: true });
    text.dispatchEvent(e);
    await new Promise((r) => setTimeout(r, 5));
    return e.defaultPrevented;
  };
  answers['/api/notebook/stamp'] = { text: '14:05 ' };
  assert.equal(await stamp(), true);
  assert.deepEqual([asked[0].url, wrote], [`/api/notebook/stamp?note=${encodeURIComponent(NOTE)}`, ['14:05 ']]);
  answers['/api/notebook/stamp'] = new TypeError('no answer');
  await stamp();
  assert.equal(says.textContent, app.w.failed);
  assert.equal(wrote.length, 1);
});

// --- The menu -------------------------------------------------------------------------------------------------

/** A menu on the page: its button, its list, and what was chosen in it. */
const menu = () => {
  const did: string[] = [];
  let times = 0;
  const dom: FakeElement = dropDown('⋯', { title: 'More' }, () => {
    times++;
    return [{ says: 'It stays' }, { text: 'One', run: () => did.push('one'), on: true }, { text: 'Two', run: () => did.push('two'), deep: 9 }, { text: 'Three', href: '#/three' }];
  });
  const elsewhere = new FakeElement('p');
  body.append(dom, elsewhere);
  const [button] = dom.all('button');
  const list = dom.querySelector('.drop')!;
  return { dom, button, list, did, elsewhere, times: () => times, click: () => button.happens('click') };
};
const on = () => document.activeElement?.textContent;

test('the menu asks what is in it each time it opens, and goes to the first', async () => {
  const m = menu();
  assert.equal(m.times(), 0);
  assert.equal(m.list.hidden, true);
  await m.click();
  assert.equal(m.list.hidden, false);
  assert.equal(m.button.getAttribute('aria-expanded'), 'true');
  assert.deepEqual(m.list.children.map((li) => [li.children[0].tagName, li.textContent]), [['P', 'It stays'], ['BUTTON', 'One'], ['BUTTON', 'Two'], ['A', 'Three']]);
  assert.deepEqual(m.list.all('button').map((b) => [b.getAttribute('aria-pressed'), b.className]), [['true', ''], [null, 'deep4']]);
  assert.equal(on(), 'One');
  await m.click();
  assert.equal(m.list.hidden, true);
  assert.equal(m.button.getAttribute('aria-expanded'), 'false');
  await m.click();
  assert.equal(m.times(), 2);
});

test('what is chosen in the menu closes it, and is done with the button in hand', async () => {
  const m = menu();
  await m.click();
  await m.list.saying('button', 'Two').happens('click');
  assert.deepEqual(m.did, ['two']);
  assert.equal(m.list.hidden, true);
  assert.equal(document.activeElement, m.button);
});

test('the arrows go around the menu, and Escape closes it', async () => {
  const m = menu();
  let kept = 0;
  const key = (name: string) => m.dom.happens('keydown', { key: name, preventDefault: () => kept++, stopPropagation: () => kept++ });
  await key('ArrowDown');
  await key('Escape');
  assert.equal(kept, 0);
  await m.click();
  await key('ArrowUp');
  assert.equal(on(), 'Three');
  await key('ArrowDown');
  await key('ArrowDown');
  assert.equal(on(), 'Two');
  await key('a');
  assert.equal(kept, 3);
  await key('Escape');
  assert.equal(kept, 4);
  assert.equal(m.list.hidden, true);
  assert.equal(document.activeElement, m.button);
});

test('a click or a Tab out of the menu closes it, and only that', async () => {
  const m = menu();
  await m.click();
  await document.happens('pointerdown', { target: m.list });
  await m.dom.happens('focusout', { relatedTarget: m.button });
  await m.dom.happens('focusout', { relatedTarget: null });
  assert.equal(m.list.hidden, false);
  await document.happens('pointerdown', { target: m.elsewhere });
  assert.equal(m.list.hidden, true);
  assert.notEqual(document.activeElement, m.button);
  await m.click();
  await m.dom.happens('focusout', { relatedTarget: m.elsewhere });
  assert.equal(m.list.hidden, true);
  assert.equal(document.listeners.get('pointerdown')!.length, 0);
});
