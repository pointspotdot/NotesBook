// SPDX-License-Identifier: GPL-3.0-or-later
// A note's PDF and the page the reading is on, as they are drawn above its text. What the note says is read in
// notebookReading.test.ts.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { type FakeElement, body, document } from './fakePage.ts';

// @ts-expect-error: a page's module, plain JavaScript.
const { reading } = await import('../src/settings/static/page/notepdf.js');
// @ts-expect-error: a page's module, plain JavaScript.
const app = await import('../src/settings/static/page/notebookapp.js');

const NOTE = 'Crafts/Hat.md';
const NONE = { book: null, lost: null, page: null, pages: null, reads: false };
const PDFS = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ book: `Crafts/B${n}.pdf`, name: `B${n}`, folder: n > 6 ? 'Crafts/Óld' : 'Crafts' }));
let sent: [string, any][];
let answers: Record<string, any>;
let opened: any[][];
let saved: number;
beforeEach(() => {
  sent = [];
  answers = { '/api/notebook/pdfs': PDFS };
  opened = [];
  saved = 0;
  document.activeElement = null;
  globalThis.fetch = (async (url: string, options?: { body: any; headers: Record<string, string> }) => {
    if (options) sent.push([url, options.headers['Content-Type'] === 'application/json' ? JSON.parse(options.body) : options.body]);
    const answer = answers[url.split('?')[0]] ?? { ok: true };
    return new Response(JSON.stringify(answer instanceof Error ? { error: answer.message } : answer), { status: answer instanceof Error ? 400 : 200 });
  }) as typeof fetch;
});

async function draw(its: object, more: object = {}) {
  app.setBook({ language: 'en', readOnly: false, dividers: [{ folder: 'Crafts', name: 'Crafts' }], own: [], closed: [], ...more });
  app.setLanguage('en');
  answers['/api/notebook/reading'] = { ...NONE, ...its };
  const part = reading(NOTE, app.nextTurn(), () => saved++, (...args: any[]) => opened.push(args));
  body.replaceChildren(part.dom);
  await part.refresh();
  return part as { dom: FakeElement; refresh: () => Promise<void>; more: () => { text: string; run: () => Promise<void> }[] };
}
const settled = () => new Promise((r) => setTimeout(r, 5));
const wrong = (dom: FakeElement) => dom.querySelector('.bad')!.textContent;
const choose = (dom: FakeElement) => dom.querySelector('.choose')!;
const names = (dom: FakeElement) => choose(dom).all('.name').map((n) => n.childNodes[0]);

test('the PDF opens at the page the reading is on', async () => {
  const { dom } = await draw({ book: 'Crafts/Hat.pdf', page: 12, pages: 48, reads: true });
  await dom.saying('button', app.w.openBook).happens('click');
  assert.deepEqual(opened, [['Crafts/Hat.pdf', '12', 'Crafts', true]]);
  assert.equal(dom.querySelector('label')!.textContent, `${app.w.onPage}${app.w.ofPages(48, 25)}`);
  const none = await draw({ book: 'Crafts/Hat.pdf', reads: true });
  await none.dom.saying('button', app.w.openBook).happens('click');
  assert.deepEqual(opened[1], ['Crafts/Hat.pdf', undefined, 'Crafts', true]);
});

test('without one, nothing is shown, and the menu gives one', async () => {
  const { dom, more } = await draw({});
  assert.equal(dom.querySelector('.line')!.children.length, 0);
  assert.deepEqual(more().map((x) => x.text), [app.w.addPdf]);
  const lost = await draw({ lost: 'Gone.pdf' });
  assert.equal(lost.dom.querySelector('.line')!.textContent, app.w.noBook('Gone.pdf'));
  assert.deepEqual(lost.more().map((x) => x.text), [app.w.changePdf]);
  assert.deepEqual((await draw({ book: 'Crafts/Hat.pdf' }, { readOnly: true })).more(), []);
});

test('the page is written down, and read again with the note saved', async () => {
  const { dom } = await draw({ book: 'Crafts/Hat.pdf', page: 12, reads: true });
  const page = dom.querySelector('input')!;
  page.value = ' 13 ';
  page.focus();
  await page.happens('keydown', { key: '1' });
  assert.equal(document.activeElement, page);
  await page.happens('keydown', { key: 'Enter' });
  assert.equal(document.activeElement, null);
  answers['/api/notebook/reading'] = { ...NONE, book: 'Crafts/Hat.pdf', page: 13, reads: true };
  await page.happens('change');
  assert.deepEqual(sent, [['/api/notebook/page', { note: NOTE, page: '13' }]]);
  assert.equal(saved, 1);
  assert.equal(dom.querySelector('input')!.value, '13');
  answers['/api/notebook/page'] = new Error('Not a page.');
  await dom.querySelector('input')!.happens('change');
  assert.equal(wrong(dom), 'Not a page.');
  assert.equal(saved, 1);
});

test('read again with nothing new, what is being typed stays', async () => {
  const { dom, refresh } = await draw({ book: 'Crafts/Hat.pdf', page: 12, reads: true });
  const page = dom.querySelector('input')!;
  await refresh();
  assert.equal(dom.querySelector('input'), page);
  page.focus();
  answers['/api/notebook/reading'].pages = 40;
  await refresh();
  assert.notEqual(dom.querySelector('input'), page);
  assert.equal(document.activeElement, null, 'left, so that it is saved');
});

test('one is chosen by words of its name or folder, and opens', async () => {
  const { dom, more } = await draw({});
  await more()[0].run();
  assert.equal(choose(dom).hidden, false);
  assert.deepEqual(names(dom), ['B1', 'B2', 'B3', 'B4', 'B5', 'B6']);
  assert.ok(choose(dom).textContent.includes(app.w.morePdfs(2)));
  assert.ok(!choose(dom).all('button').some((b) => b.textContent === app.w.withoutPdf));
  const words = choose(dom).querySelector('input')!;
  assert.equal(document.activeElement, words);
  words.value = 'nothing';
  await words.happens('input');
  assert.ok(choose(dom).textContent.includes(app.w.noPdfs));
  words.value = 'OLD b7';
  await words.happens('input');
  assert.deepEqual(names(dom), ['B7']);
  answers['/api/notebook/reading'] = { ...NONE, book: 'Crafts/B7.pdf', reads: true };
  await choose(dom).querySelector('.row')!.happens('click');
  assert.deepEqual(sent, [['/api/notebook/source', { note: NOTE, book: 'Crafts/B7.pdf' }]]);
  assert.deepEqual([choose(dom).hidden, choose(dom).children.length], [true, 0]);
  assert.deepEqual(opened, [['Crafts/B7.pdf', undefined, 'Crafts', true]]);
  assert.equal(document.activeElement!.textContent, app.w.openBook);
});

test("one that couldn't be given is said, with the list still there; asking again closes it", async () => {
  const { dom, more } = await draw({ book: 'Crafts/Hat.pdf' });
  await more()[0].run();
  answers['/api/notebook/source'] = new Error('No.');
  await choose(dom).saying('button', app.w.withoutPdf).happens('click');
  assert.deepEqual(sent, [['/api/notebook/source', { note: NOTE, book: null }]]);
  assert.equal(wrong(dom), 'No.');
  assert.equal(choose(dom).hidden, false);
  assert.deepEqual(opened, []);
  await more()[0].run();
  assert.equal(choose(dom).hidden, true);
  answers['/api/notebook/pdfs'] = new Error('No list.');
  await more()[0].run();
  assert.equal(wrong(dom), 'No list.');
  assert.equal(choose(dom).hidden, true);
});

test('one from the computer is copied to the vault', async () => {
  answers['/api/notebook/pdfs'] = [];
  const { dom, more } = await draw({});
  await more()[0].run();
  assert.equal(document.activeElement!.textContent, app.w.fromPc);
  const file = choose(dom).all('input').find((i) => i.type === 'file')!;
  await file.happens('change');
  assert.equal(sent.length, 0);
  Object.assign(file, { files: [{ name: 'Big.pdf', size: 300_000_001 }] });
  await file.happens('change');
  assert.equal(wrong(dom), app.w.pdfTooBig);
  Object.assign(file, { files: [{ name: 'A b.pdf', size: 10 }] });
  answers['/api/notebook/reading'] = { ...NONE, book: 'Crafts/A b.pdf' };
  const copying = file.happens('change');
  assert.equal(wrong(dom), app.w.copying);
  await copying;
  await settled();
  assert.equal(sent[0][0], `/api/notebook/attach?note=${encodeURIComponent(NOTE)}&name=A%20b.pdf`);
  assert.equal(sent[0][1].name, 'A b.pdf');
  assert.equal(wrong(dom), '');
  assert.equal(opened.length, 1);
});

test('nothing is said on a page that was left', async () => {
  const { dom, more, refresh } = await draw({ book: 'Crafts/Hat.pdf', page: 1, reads: true });
  const choosing = more()[0].run();
  const page = dom.querySelector('input')!;
  const changing = page.happens('change');
  app.nextTurn();
  answers['/api/notebook/reading'] = { ...NONE };
  await Promise.all([choosing, changing, refresh()]);
  assert.equal(saved, 0);
  assert.equal(choose(dom).hidden, true);
  assert.equal(dom.querySelector('input'), page);
});
