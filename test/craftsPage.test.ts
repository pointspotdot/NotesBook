// SPDX-License-Identifier: GPL-3.0-or-later
// The page of the things made by hand as it is drawn in the notebook, the top of one's note, and what they ask for.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { FakeElement, body, document } from './fakePage.ts';
import type { Craft, CraftsPage, Pattern } from '../src/notebookCrafts.ts';

// @ts-expect-error: a page's module, plain JavaScript.
const { showCrafts } = await import('../src/settings/static/page/craftspage.js');
// @ts-expect-error: a page's module, plain JavaScript.
const { noteCraft } = await import('../src/settings/static/page/craftparts.js');
// @ts-expect-error: a page's module, plain JavaScript.
const app = await import('../src/settings/static/page/notebookapp.js');

const craft = (name: string, more: Partial<Craft> = {}): Craft => ({
  note: `Crafts/Projects/${name}.md`, name, status: 'in progress', state: 'now', leftOff: [], row: null, remember: '',
  craft: 'crochet', tools: '', materials: '', forWhom: '', pattern: null, days: 0, used: '2026-12-01', ...more,
});
const pattern = (name: string, more: Partial<Pattern> = {}): Pattern => ({ at: `Crafts/Patterns/${name}.md`, name, craft: 'knitting', difficulty: '', designer: '', ...more });
const pageOf = (more: Partial<CraftsPage> = {}): CraftsPage => ({ projects: [], patterns: [], ideas: [], materials: [], notes: [], others: [], makes: ['project', 'pattern', 'idea'], crafts: ['crochet'], ...more });

const place = (globalThis as any).location as { hash: string };

/** What was asked for, what the service answers, and the files opened beside the page. */
let sent: [string, any][];
let answers: Record<string, any>;
let shown: unknown[];

beforeEach(() => {
  sent = [];
  answers = {};
  shown = [];
  globalThis.fetch = (async (url: string, options?: { body: any }) => {
    if (options) sent.push([url, typeof options.body === 'string' ? JSON.parse(options.body) : options.body]);
    let answer = answers[url.split('?')[0]] ?? { ok: true };
    if (typeof answer === 'function') answer = await answer();
    return new Response(JSON.stringify(answer instanceof Error ? { error: answer.message } : answer), { status: answer instanceof Error ? 400 : 200 });
  }) as typeof fetch;
  (globalThis as any).window = { open: (url: string) => shown.push(url) };
  place.hash = '';
});

const open = (more: object = {}) => {
  app.setBook({ language: 'en', readOnly: false, linear: false, dividers: [{ folder: 'Crafts', name: 'Crafts', colour: 3 }], own: [], closed: [], ...more });
  app.setLanguage('en');
};
const showFile = (file: unknown, folder: string) => shown.push([file, folder]);
async function draw(p: Partial<CraftsPage>, more: object = {}): Promise<FakeElement> {
  answers['/api/notebook/crafts'] = pageOf(p);
  open(more);
  await showCrafts('Crafts', app.nextTurn(), { showFile, turnTo: (_on: string, _colour: string, ...content: any[]) => body.replaceChildren(...content.flat().filter(Boolean)) });
  return body;
}
const card = (page: FakeElement, name: string) => page.all('li').find((x) => x.getAttribute('data-note') === `Crafts/Projects/${name}.md`)!;
const field = (page: FakeElement, name: string) => page.all('input').find((x) => x.getAttribute('aria-label') === name)!;

test('what is on the go, waiting and finished, each part with how many it has', async () => {
  const page = await draw({
    projects: [craft('Scarf', { forWhom: 'Mia', days: 4 }), craft('Socks', { state: 'paused' }), craft('Hat', { state: 'other', status: 'Some day' }), craft('Bag', { state: 'finished', finished: '2020-02-03' })],
    ideas: [{ note: 'Crafts/Ideas/Rug.md', name: 'Rug', changed: '2020-02-03T10:00:00Z', lines: [{ text: 'A green one' }], cut: false }] as CraftsPage['ideas'],
  });
  const w = app.w;
  assert.deepEqual(page.all('h2').map((h) => h.textContent), [`${w.states.now} 1`, `${w.waitingOnes} 2`, `${w.states.finished} 1`, `${w.ideas} 1`]);
  assert.ok(card(page, 'Scarf').textContent.includes(`crochet · ${w.forWhom('Mia')} · ${w.daysOn(4)}`));
  assert.ok(card(page, 'Bag').textContent.includes('3 Feb 2020 · crochet'));
  assert.ok(page.querySelector('.sheet')!.textContent.includes('3 Feb 2020'));
  assert.ok((await draw({})).textContent.includes(w.noProjectsOn));
});

test('the row goes on at each click, even before the last one was written; what fails goes back', async () => {
  const page = await draw({ projects: [craft('Scarf', { row: '12 of 40' })] });
  const row = field(page, app.w.row);
  const on = page.all('button').find((b) => b.getAttribute('aria-label') === app.w.rowOn)!;
  let at = 12;
  const seen: string[] = [];
  answers['/api/notebook/left-off'] = () => (seen.push(row.value), { craft: { row: `${++at} of 40`, remember: '' } });
  const clicks = [on.happens('click'), on.happens('click')];
  assert.equal(row.value, '14 of 40');
  await Promise.all(clicks);
  assert.deepEqual(seen, ['14 of 40', '14 of 40'], 'the answer to the first click leaves the second one shown');
  assert.deepEqual(sent.map(([, x]) => x), Array(2).fill({ note: 'Crafts/Projects/Scarf.md', by: 1 }));
  assert.equal(row.value, '14 of 40');
  answers['/api/notebook/left-off'] = new Error('Try again.');
  await on.happens('click');
  assert.equal(row.value, '14 of 40');
  assert.ok(card(page, 'Scarf').textContent.includes('Try again.'));
});

test('what to remember is written once, and only when it changed; without rows there is no row', async () => {
  const page = await draw({ projects: [craft('Pouch', { remember: 'Blue thread' })] });
  assert.equal(page.querySelector('.count')!.hidden, true);
  const remember = field(page, app.w.remember);
  await remember.happens('change');
  remember.value = 'Red thread';
  answers['/api/notebook/left-off'] = { craft: { row: null, remember: 'Red thread' } };
  await remember.happens('change');
  await remember.happens('change');
  assert.deepEqual(sent, [['/api/notebook/left-off', { note: 'Crafts/Projects/Pouch.md', remember: 'Red thread' }]]);
});

test('a pattern opens on the web or beside the page; one that is only words has no button', async () => {
  const page = await draw({ projects: [craft('A', { pattern: { url: 'https://example.com/a' } }), craft('B', { pattern: { note: 'Crafts/Patterns/Leaf.md', name: 'Leaf' } }), craft('C', { pattern: { text: 'from a book' } }), craft('D')] });
  for (const name of ['A', 'B']) await card(page, name).saying('button', app.w.openPattern).happens('click');
  assert.deepEqual(shown, ['https://example.com/a', [{ note: 'Crafts/Patterns/Leaf.md', name: 'Leaf' }, 'Crafts']]);
  for (const name of ['C', 'D']) assert.ok(!card(page, name).all('button').some((b) => b.textContent === app.w.openPattern));
  assert.ok(card(page, 'C').textContent.includes('from a book'));
});

test('another status shows the project in its new part; one that fails goes back', async () => {
  const page = await draw({ projects: [craft('Scarf')] });
  answers['/api/notebook/project'] = new Error('Try again.');
  const pick = card(page, 'Scarf').querySelector('select')!;
  pick.value = 'finished';
  await pick.happens('change');
  assert.equal(pick.value, 'now');
  answers['/api/notebook/project'] = { ok: true };
  answers['/api/notebook/crafts'] = pageOf({ projects: [craft('Scarf', { state: 'finished' })] });
  pick.value = 'finished';
  await pick.happens('change');
  assert.deepEqual(sent.at(-1), ['/api/notebook/project', { note: 'Crafts/Projects/Scarf.md', state: 'finished' }]);
  assert.ok(page.textContent.includes(app.w.noProjectsOn));
  assert.equal(document.activeElement, card(page, 'Scarf').querySelector('a'));
});

test('the rest of the finished ones show when asked for', async () => {
  const page = await draw({ projects: Array.from({ length: 14 }, (_, i) => craft(`Bag ${i}`, { state: 'finished' })) });
  assert.equal(page.querySelector('.made')!.children.length, 12);
  await page.saying('button', app.w.showAll(14)).happens('click');
  assert.equal(page.querySelector('.made')!.children.length, 14);
  assert.equal(document.activeElement, card(page, 'Bag 12').querySelector('a'));
});

test('a photo is kept, and then written in the note; what is not an image says so', async () => {
  const page = await draw({ projects: [craft('Scarf')] });
  const file: any = card(page, 'Scarf').all('input').find((x) => x.getAttribute('type') === 'file')!;
  file.files = [{ type: 'text/plain', name: 'a.txt', size: 1 }];
  await file.happens('change');
  assert.deepEqual(sent, []);
  assert.ok(card(page, 'Scarf').textContent.includes(app.w.onlyImages));
  answers['/api/notebook/add-image'] = { image: 'Scarf 1.png' };
  file.files = [{ type: 'image/png', name: 'image.png', size: 1 }];
  await file.happens('change');
  assert.equal(sent[0][0], `/api/notebook/add-image?note=${encodeURIComponent('Crafts/Projects/Scarf.md')}&name=`);
  assert.deepEqual(sent[1], ['/api/notebook/photo', { note: 'Crafts/Projects/Scarf.md', image: 'Scarf 1.png' }]);
});

test('a project, a pattern and an idea are each asked for what they need, and then open', async () => {
  const page = await draw({ patterns: [pattern('Leaf')] });
  answers['/api/notebook/add-craft'] = { note: 'Crafts/Projects/Vest.md' };
  const w = app.w;
  const made = async (kind: 'project' | 'pattern' | 'idea') => {
    await page.saying('button', `+ ${w.craftKinds[kind]}`).happens('click');
    field(page, w.noteName).value = 'Vest';
    await page.querySelector('form')!.happens('submit');
    return sent.at(-1)![1];
  };
  field(page, w.forWho).value = 'Mia';
  const pick = page.all('select').find((x) => x.getAttribute('aria-label') === w.pattern)!;
  pick.value = 'Crafts/Patterns/Leaf.md';
  await pick.happens('change');
  assert.deepEqual(await made('project'), { divider: 'Crafts', kind: 'project', title: 'Vest', craft: 'knitting', url: '', for: 'Mia', pattern: 'Crafts/Patterns/Leaf.md' });
  assert.equal(place.hash, `#/note/${encodeURIComponent('Crafts/Projects/Vest.md')}`);
  assert.deepEqual(await made('idea'), { divider: 'Crafts', kind: 'idea', title: 'Vest' });
  assert.equal(field(page, w.whichCraft).hidden, true);
  field(page, w.patternUrl).value = 'https://example.com/vest';
  assert.deepEqual(await made('pattern'), { divider: 'Crafts', kind: 'pattern', title: 'Vest', craft: 'knitting', url: 'https://example.com/vest' });
  assert.equal(pick.hidden, true);
});

test('a pattern starts a project with its name; when it only reads, nothing can be made or changed', async () => {
  const p = { projects: [craft('Scarf', { row: '3' })], patterns: [pattern('Leaf'), pattern('Wave', { at: 'Crafts/Patterns/Wave.pdf' })] };
  let page = await draw(p);
  assert.ok(page.all('a').some((a) => a.getAttribute('href') === `#/book/${encodeURIComponent('Crafts/Patterns/Wave.pdf')}`));
  await page.saying('button', app.w.startIt).happens('click');
  assert.equal(page.querySelector('form')!.hidden, false);
  assert.deepEqual([field(page, app.w.noteName).value, field(page, app.w.whichCraft).value], ['Leaf', 'knitting']);
  page = await draw(p, { readOnly: true });
  const texts = page.all('button').filter((b) => !b.disabled && !b.closest('form')?.hidden).map((b) => b.textContent);
  assert.deepEqual(texts, []);
});

test("the top of a project's note: drawn again only when it changed, and gone when it isn't one any more", async () => {
  open();
  const said: boolean[] = [];
  let saves = 0;
  const { row, remember, ...is } = craft('Scarf', { row: '3', pattern: { book: 'Crafts/Patterns/Wave.pdf', name: 'Wave' } });
  answers['/api/notebook/craft'] = { craft: { ...is, row, remember } };
  const top = noteCraft('Crafts/Projects/Scarf.md', app.nextTurn(), { saved: async () => void saves++, found: (x: boolean) => said.push(x), showFile });
  await top.refresh();
  const inside = top.dom.querySelector('.inside');
  answers['/api/notebook/craft'] = { craft: { ...is, row: '4', remember } };
  await top.refresh();
  assert.equal(top.dom.querySelector('.inside'), inside);
  assert.equal(field(top.count, app.w.row).value, '4');
  await top.dom.saying('button', app.w.openPattern).happens('click');
  assert.deepEqual(shown, [[{ book: 'Crafts/Patterns/Wave.pdf', name: 'Wave' }, 'Crafts']]);
  const pick = top.dom.querySelector('select')!;
  pick.value = 'paused';
  answers['/api/notebook/craft'] = { craft: null };
  await pick.happens('change');
  assert.deepEqual(sent, [['/api/notebook/project', { note: 'Crafts/Projects/Scarf.md', state: 'paused' }]]);
  assert.equal(saves, 1);
  assert.deepEqual([top.dom.hidden, top.count.hidden, said.at(-1)], [true, true, false]);
});
