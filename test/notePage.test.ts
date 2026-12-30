// SPDX-License-Identifier: GPL-3.0-or-later
// A note's page as it is drawn in the notebook: which parts it has for each kind of note, its menu, and what is read again
// when the note changes. Each part has tests of its own; the text is written in noteeditor.js.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { FakeElement, body, document } from './fakePage.ts';

// @ts-expect-error: a page's module, plain JavaScript.
const { showNotePage } = await import('../src/settings/static/page/notepage.js');
// @ts-expect-error: a page's module, plain JavaScript.
const { issueComment } = await import('../src/settings/static/page/linearparts.js');
// @ts-expect-error: a page's module, plain JavaScript.
const app = await import('../src/settings/static/page/notebookapp.js');

const place = (globalThis as any).location as { hash: string };
const at = (note: string) => `#/note/${encodeURIComponent(note)}`;
let asked: string[];
let sent: [string, any][];
let answers: Record<string, any>;
/** What the page gave notebook.js and the box of the text, and what it asked of them. */
let page: { on: string; colour: string; kept: any; tidied: any[]; did: string[]; menus: (() => any[])[]; text: any };
beforeEach(() => {
  asked = [];
  sent = [];
  answers = { '/api/notebook/links': [], '/api/notebook/links-here': [], '/api/notebook/drawn': null, '/api/notebook/person': null, '/api/notebook/craft': {}, '/api/notebook/note-oracle': null, '/api/notebook/fields': {}, '/api/notebook/reading': { book: null, lost: null, page: null, pages: null, reads: false } };
  document.activeElement = null;
  place.hash = '#/here';
  app.setLive(null);
  globalThis.fetch = (async (url: string, options?: { body: string }) => {
    asked.push(url.split('?')[0].replace('/api/notebook/', ''));
    if (options) sent.push([url, JSON.parse(options.body)]);
    const answer = answers[url.split('?')[0]] === undefined ? { ok: true } : answers[url.split('?')[0]];
    return new Response(JSON.stringify(answer instanceof Error ? { error: answer.message } : answer), { status: answer instanceof Error ? 400 : 200 });
  }) as typeof fetch;
});

const settled = () => new Promise((r) => setTimeout(r, 10));
const DIVIDERS = [{ folder: 'Projects', name: 'Projects', kind: 'projects', colour: 4 }, { folder: 'Tasks', name: 'Tasks', kind: 'tasks', colour: 5 }, { folder: 'Food', name: 'Food', kind: 'recipes', colour: 6 }, { folder: 'Phone', name: 'Phone' }];

async function draw(note: string, text = 'Text.\n', { its = {}, days = [], more = {}, headings = [] }: { its?: object; days?: object[]; more?: object; headings?: object[] } = {}) {
  app.setBook({ language: 'en', readOnly: false, inbox: 'Inbox', templatesFolder: 'Templates', dividers: DIVIDERS, own: [], closed: ['Phone'], ...more });
  app.setLanguage('en');
  const dom = new FakeElement('div');
  const box = Object.assign(new EventTarget(), { dom, value: text, headings: () => headings, goTo: (n: number) => page.did.push(`to ${n}`), writeAt: (n: number) => page.did.push(`write at ${n}`), tidy: (how: any) => page.tidied.push(how) });
  page = { on: '', colour: '', kept: null, tidied: [], did: [], menus: [], text: box };
  let again = days;
  showNotePage(note, app.nextTurn(), { text, place: its, days }, async () => (page.did.push('days'), again), {
    turnTo: (on: string, colour: string, ...content: any[]) => {
      Object.assign(page, { on, colour });
      body.replaceChildren(...content.flat().filter(Boolean));
    },
    wayBack: () => Object.assign(new FakeElement('a'), { hash: '#/back' }),
    writing: () => box,
    askImages: () => page.did.push('images'),
    askFiles: () => page.did.push('files'),
    places: () => [{ text: 'rename' }],
    more: (items: () => any[]) => (page.menus.push(items), new FakeElement('div')),
    whole: (n: string) => page.did.push(`whole ${n}`),
    showFile: () => page.did.push('file'),
    openBook: () => page.did.push('book'),
    keep: (kept: any) => { page.kept = kept; },
  });
  const parts = split(text);
  app.setLive({ parts, text: () => text, sync: async () => void page.did.push('saved') });
  const changed = async (whole: string) => {
    app.live.parts = split(whole);
    page.kept.changed(whole, app.live.parts);
    await settled();
  };
  page.kept.yaml.value = parts.yaml ?? '';
  await changed(text);
  return { changed, daysAre: (now: object[]) => { again = now; } };
}
/** As noteediting.js does it: the properties, and the text after them. */
const split = (whole: string) => {
  const its = /^---\n([^]*?)\n---\n/.exec(whole);
  return { yaml: its ? its[1] : null, body: its ? whole.slice(its[0].length) : whole };
};
const menu = () => page.menus[0]();
const choose = (text: string) => menu().find((x) => x.text === text)!.run();
const last = () => page.tidied.at(-1);

test('where it is, its name and its sign', async () => {
  await draw('Projects/Pond.md', '---\nstatus: x\n---\n# 🐟 Pond\nText.\n');
  assert.equal(body.querySelector('h1')!.textContent, '🐟 Pond');
  assert.equal(page.on, 'in:Projects');
  assert.match(page.colour, /^note c4$/);
  await draw('Templates/Project.md');
  assert.equal(body.querySelector('h1')!.textContent, 'Project');
  assert.equal(page.on, 'settings');
  await draw('Inbox/Idea.md');
  assert.deepEqual([page.on, page.colour], ['inbox', 'note inbox']);
  await draw('Loose.md');
  assert.equal(page.on, 'today');
  page.kept.gone();
  assert.equal(place.hash, '#/back');
});

test('its menu, and only what can be done when it is read only', async () => {
  const { w } = app;
  await draw('Projects/Pond.md', '---\nstatus: x\n---\nText.\n');
  assert.deepEqual(menu().map((x) => x.text), [w.addPdf, w.addField, w.addImage, w.addFile, w.addTime, w.properties, w.showEverything, w.openObsidian, 'rename']);
  choose(w.addImage);
  choose(w.addFile);
  let stamped = 0;
  page.text.addEventListener('stamp', () => stamped++);
  choose(w.addTime);
  assert.deepEqual([page.did.filter((d) => d !== 'days'), stamped], [['images', 'files'], 1]);
  await draw('Projects/Pond.md', '---\nstatus: x\n---\nText.\n', { more: { readOnly: true } });
  assert.deepEqual(menu().map((x) => x.text), [w.properties, w.showEverything, w.openObsidian]);
  // Without properties, there are none to see.
  await draw('Loose.md');
  assert.ok(!menu().some((x) => x.text === w.properties || x.text === w.addField));
});

test('the fields are for the notes of a section that have their own', async () => {
  const has = () => asked.includes('fields') && body.querySelector('.note-fields') !== null;
  await draw('Projects/Pond.md', '---\nstatus: x\n---\n');
  assert.equal(has(), true);
  assert.equal(body.querySelector('.note-fields')!.hidden, false);
  for (const [note, its] of [['Tasks/Home.md', {}], ['Projects/2026-01-01.md', { day: true, date: '2026-01-01' }], ['Loose.md', {}]] as const) {
    asked = [];
    await draw(note, '---\nstatus: x\n---\n', { its });
    assert.equal(has(), false, note);
  }
});

test('the properties open from the menu, and close when the note has none any more', async () => {
  const { changed } = await draw('Projects/Pond.md', '---\nstatus: x\n---\nText.\n');
  const details = body.querySelector('.details')!;
  const it = () => menu().find((x) => x.text === app.w.properties);
  assert.deepEqual([details.hidden, it().on], [true, false]);
  Object.assign(body, { scrollTo() {} });
  it().run();
  assert.deepEqual([details.hidden, it().on, document.activeElement === page.kept.yaml], [false, true, true]);
  document.activeElement = null;
  it().run();
  assert.deepEqual([details.hidden, document.activeElement], [true, null]);
  it().run();
  await changed('Text.\n');
  assert.equal(details.hidden, true);
});

test("what the page shows by itself isn't said again in the text, until everything is asked for", async () => {
  await draw('Projects/Pond.md');
  assert.deepEqual([last().title, last().leftOff, last().part], ['Pond', false, '']);
  choose(app.w.showEverything);
  assert.equal(last(), null);
  assert.equal(menu().find((x) => x.text === app.w.showEverything).on, true);
  choose(app.w.showEverything);
  assert.equal(last().title, 'Pond');
  // A day's and a week's are shown whole here, and go back to their own page.
  await draw('Reviews/Week.md', 'Text.\n', { its: { week: true } });
  assert.equal(last(), null);
  choose(app.w.showEverything);
  assert.deepEqual(page.did.filter((d) => d.startsWith('whole')), ['whole ']);
});

test('a craft project says what it is above, and its fields and its row are not said again', async () => {
  answers['/api/notebook/craft'] = { craft: { note: 'Projects/Hat.md', name: 'Hat', state: 'doing', row: 3, remember: '', photos: [] } };
  const { changed } = await draw('Projects/Hat.md', '---\nstatus: doing\nseen: 2\n---\nText.\n');
  assert.equal(last().leftOff, true);
  await changed('---\nstatus: doing\nseen: 3\n---\nText.\n');
  assert.equal(asked.filter((a) => a === 'craft').length, 2);
  assert.equal(page.tidied.length, 2, 'drawn again only when that changes');
  assert.deepEqual(body.querySelector('.note-fields')!.all('input').map((i) => i.dataset.key), ['seen']);
  assert.equal(body.querySelector('.sheet-top')!.hidden, false);
});

test("the parts are read again only when what they go by changes", async () => {
  const start = '---\nstatus: x\n---\n## Where I left off\nRow: 3\n\n## Notes\nText.\n';
  const { changed } = await draw('Projects/Hat.md', start);
  const read = async (whole: string) => {
    asked = [];
    await changed(whole);
    return asked.includes('craft') && asked.includes('person') && asked.includes('reading') && asked.includes('note-oracle');
  };
  assert.equal(await read(start), false);
  assert.equal(await read(start.replace('Text', 'More text')), false);
  assert.equal(await read(start.replace('Row: 3', 'Row: 4')), true);
  assert.equal(await read(start.replace('Row: 3', 'Row: 4').replace('x', 'y')), true);
  assert.equal(await read(`${start.replace('Row: 3', 'Row: 4').replace('x', 'y')}![[Hat.png]]\n`), true);
  asked = [];
  await page.kept.yaml.happens('change');
  await settled();
  assert.ok(page.did.includes('saved') && asked.includes('craft'), 'and when the properties are changed here');
});

test('what is drawn in place of its code is read again when the code changes', async () => {
  const code = '```dataview\nLIST\n```\n';
  const { changed, daysAre } = await draw('Projects/Hat.md', code, { days: [{ query: 'LIST', days: [] }] });
  assert.deepEqual(last().days, [{ query: 'LIST', days: [] }]);
  const times = page.tidied.length;
  await changed(`${code}Text.\n`);
  assert.deepEqual([page.did.includes('days'), page.tidied.length], [false, times]);
  daysAre([{ query: 'TABLE', days: [] }]);
  await changed(code.replace('LIST', 'TABLE'));
  assert.deepEqual(last().days, [{ query: 'TABLE', days: [] }]);
  await changed('```heatmap-tracker\nx\n```\n');
  await changed('```heatmap-tracker\ny\n```\n');
  assert.equal(page.did.filter((d) => d === 'days').length, 3);
  // On a page that was left, nothing is drawn.
  const before = page.tidied.length;
  daysAre([]);
  page.kept.changed('Text.\n', split('Text.\n'));
  app.nextTurn();
  await settled();
  assert.equal(page.tidied.length, before);
});

test('its headings, to go to one', async () => {
  const headings = [{ text: 'A', level: 2, at: 0 }, { text: 'B', level: 3, at: 9 }];
  await draw('Projects/Hat.md', 'Text.\n', { headings });
  const contents = body.querySelector('.dropping')!;
  assert.equal(contents.hidden, false);
  await contents.querySelector('button')!.happens('click');
  const items = contents.querySelector('.drop')!.all('button');
  assert.deepEqual(items.map((b) => [b.textContent, b.className]), [['A', ''], ['B', 'deep1']]);
  await items[1].happens('click');
  assert.ok(page.did.includes('to 9'));
  headings.pop();
  page.text.dispatchEvent(new Event('change'));
  assert.equal(contents.hidden, true, 'one heading is not worth a list');
});

test('the notes it links to: those of the phone are left out, and a locked one opens in Obsidian', async () => {
  answers['/api/notebook/links'] = [{ note: 'Projects/Ana.md', name: 'Ana', folder: 'Projects' }, { note: 'Phone/Health.md', name: 'Health', folder: 'Phone' }, { file: 'Projects/Secret.md', name: 'Secret', locked: true }];
  const { changed } = await draw('Projects/Hat.md', '[[Ana]] [[Health]] [[Secret]]\n');
  const links = () => body.querySelector('.links')?.all('a') ?? [];
  assert.deepEqual(links().map((a) => a.textContent), ['Ana', '🔒 Secret']);
  assert.equal(links()[0].getAttribute('href'), at('Projects/Ana.md'));
  assert.match(links()[1].getAttribute('href')!, /^obsidian:/);
  const times = sent.length;
  await changed('More. [[Ana]] [[Health]] [[Secret]]\n');
  assert.equal(sent.length, times, 'the same links are not looked for again');
  await changed('None.\n');
  assert.deepEqual([links().length, sent.length], [0, times]);
  // What was asked for a text that isn't there any more is left out.
  page.kept.changed('[[Ana]]\n', split('[[Ana]]\n'));
  await changed('None.\n');
  assert.equal(links().length, 0);
});

test('the notes that link to it, twelve and then all; a template has none', async () => {
  answers['/api/notebook/links-here'] = [...Array.from({ length: 14 }, (_, i) => ({ note: `Projects/N${i}.md`, name: `N${i}`, says: `about ${i}` })), { note: 'Phone/Health.md', name: 'Health', says: '' }];
  await draw('Projects/Hat.md');
  const here = body.all('section').at(-1)!;
  assert.equal(here.hidden, false);
  assert.equal(here.querySelector('h2')!.textContent, `${app.w.linksHere} 14`);
  assert.equal(here.all('li').length, 12);
  await here.saying('button', app.w.showAll(14)).happens('click');
  assert.equal(here.all('li').length, 14);
  assert.equal(document.activeElement!.getAttribute('href'), at('Projects/N12.md'));
  assert.ok(!here.all('button').some((b) => b.textContent === app.w.showAll(14)));
  asked = [];
  await draw('Templates/Project.md');
  assert.ok(!asked.includes('links-here'));
});

test('a recipe has its way to cook it above, and other notes have not', async () => {
  const text = '---\nsource: https://example.com/x\n---\n## Ingredients\n- 1 egg\n';
  await draw('Food/Eggs.md', text);
  assert.equal(body.querySelector('.recipe-top')!.hidden, false);
  await draw('Projects/Eggs.md', text);
  assert.equal(body.querySelector('.recipe-top'), null);
});

// --- A comment on an issue --------------------------------------------------------------------------------------

const COMMENTS = '%% vault-sync:start linear-comments %%\n%% vault-sync:end linear-comments %%\n';

test('a comment can be written under an issue, and its place in the text is not shown', async () => {
  await draw('Projects/WEB-1.md', COMMENTS, { more: { linear: true } });
  assert.equal(last().part, 'linear-new');
  const form = () => body.querySelector('.issue-comment')!;
  assert.equal(form().hidden, false);
  await draw('Projects/WEB-1.md', 'Text.\n', { more: { linear: true } });
  assert.equal(form().hidden, true);
  await draw('Projects/WEB-1.md', COMMENTS);
  assert.deepEqual([form().hidden, last().part], [true, '']);
  await draw('Projects/WEB-1.md', COMMENTS, { more: { linear: true, readOnly: true } });
  assert.deepEqual([form().hidden, last().part], [true, '']);
});

test('sent again after an error it is the same comment, and another is another', async () => {
  app.setBook({ language: 'en', linear: true, dividers: [], own: [], closed: [] });
  const { dom } = issueComment('Projects/WEB-1.md') as { dom: FakeElement };
  const words = dom.querySelector('textarea')!;
  const says = dom.querySelector('.status')!;
  await dom.happens('submit');
  assert.deepEqual([sent, document.activeElement], [[], words]);
  words.value = ' Hello ';
  answers['/api/notebook/linear-comment'] = new Error('No.');
  await dom.happens('submit');
  await settled();
  assert.deepEqual([says.textContent, says.className, words.value], ['No.', 'status bad', ' Hello ']);
  answers['/api/notebook/linear-comment'] = { ok: true };
  await Promise.all([dom.happens('submit'), dom.happens('submit')]);
  assert.deepEqual([says.textContent, says.className, words.value], [app.w.commentSent, 'status', '']);
  words.value = 'Hello';
  await dom.happens('submit');
  assert.deepEqual(sent.map(([, x]) => [x.note, x.text]), Array(3).fill(['Projects/WEB-1.md', 'Hello']));
  assert.equal(sent[0][1].id, sent[1][1].id);
  assert.notEqual(sent[1][1].id, sent[2][1].id);
});

test('what a rune or a card is: in a box, and in the text only after asking to change it', async () => {
  const { w } = app;
  const text = '---\nsuit: x\n---\n# The Sun\n\n> [!abstract] Meaning\n> The **bright** [[Day|day]].\n\n## Mine\n';
  const { changed } = await draw('Projects/The Sun.md', text, { its: { drawn: true } });
  const box = () => body.querySelector('.definition')!;
  assert.deepEqual([box().hidden, box().querySelector('.says')!.textContent, box().querySelector('strong')!.textContent, last().definition], [false, 'MeaningThe bright day.', 'bright', true]);
  page.text.value = split(text).body;
  await body.saying('button', w.changeIt).happens('click');
  assert.deepEqual([last().definition, page.did.at(-1)], [false, `write at ${split(text).body.indexOf('The **')}`]);
  await changed(text.replace('bright', 'clear'));
  assert.equal(last().definition, false, 'while it is being written');
  // What was written just now, before it is kept.
  page.text.value = split(text.replace('bright', 'warm')).body;
  await body.saying('button', w.definitionDone).happens('click');
  assert.deepEqual([last().definition, box().querySelector('strong')!.textContent], [true, 'warm']);
  choose(w.showEverything);
  assert.deepEqual([last(), box().classList.contains('told-below')], [null, true]);
  await changed('# The Sun\nOnly mine\n');
  assert.equal(box().hidden, true);
  await draw('Projects/The Sun.md', text, { its: { drawn: true }, more: { readOnly: true } });
  assert.deepEqual([box().hidden, box().querySelector('button')], [false, null]);
  await draw('Projects/The Sun.md', text);
  assert.equal(box(), null, 'any other note is all in its text');
});
