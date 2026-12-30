// SPDX-License-Identifier: GPL-3.0-or-later
// The page with what is drawn, the wheel of the year, the practices and the study, as it is drawn in the notebook.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { type FakeElement, body } from './fakePage.ts';
import type { Deck, Drawn, Sabbat, SpiritPage } from '../src/notebookSpirit.ts';

// @ts-expect-error: a page's module, plain JavaScript.
const { showSpirit } = await import('../src/settings/static/page/spiritpage.js');
// @ts-expect-error: a page's module, plain JavaScript.
const { daysCameUp } = await import('../src/settings/static/page/deckparts.js');
// @ts-expect-error: a page's module, plain JavaScript.
const { dayOf } = await import('../src/settings/static/page/notebookdates.js');
// @ts-expect-error: a page's module, plain JavaScript.
const { lastTab } = await import('../src/settings/static/page/notebookparts.js');
// @ts-expect-error: a page's module, plain JavaScript.
const app = await import('../src/settings/static/page/notebookapp.js');

const place = (globalThis as any).location as { hash: string };
/** What was asked for, what the service answers, and how often the page was opened again. */
let sent: [string, any][];
let answers: Record<string, any>;
let again: number;
beforeEach(() => {
  sent = [];
  answers = {};
  again = 0;
  place.hash = '';
  lastTab.clear();
  globalThis.fetch = (async (url: string, options?: { body: string }) => {
    if (options) sent.push([url, JSON.parse(options.body)]);
    const answer = answers[url.split('?')[0]] ?? { ok: true };
    return new Response(JSON.stringify(answer instanceof Error ? { error: answer.message } : answer), { status: answer instanceof Error ? 400 : 200 });
  }) as typeof fetch;
});

const from = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return dayOf(d) as string;
};
const rune = (name: string, more: Partial<Drawn> = {}): Drawn => ({ note: `Path/Runes/${name}.md`, name, sign: '', group: '', days: 0, ...more });
const deck = (all: Drawn[], more: Partial<Deck> = {}): Deck => ({ folder: 'Path/Runes', name: 'Runes', kind: 'runes', all, drawn: [], ...more });
const sabbat = (name: string, more: Partial<Sabbat> = {}): Sabbat => ({ note: `Path/Wheel/${name}.md`, name, when: '', around: false, year: 2026, about: '', ...more });
const today = (typed = '') => ({ date: from(0), habits: [{ name: 'Rune', property: 'rune', input: 'text', typed, streak: 0 }] });

async function draw(page: Partial<SpiritPage>, more: object = {}): Promise<FakeElement> {
  answers['/api/notebook/spirit'] = { notes: [], decks: [], wheel: null, practices: null, study: null, studying: null, others: [], moon: { names: ['New moon', 'Full moon'], today: 1 }, ...page };
  answers['/api/today'] ??= today();
  answers['/api/notebook/choices'] ??= {};
  app.setBook({ language: 'en', readOnly: false, dividers: [{ folder: 'Path', name: 'Path', colour: 4 }], own: [], closed: [], ...more });
  await showSpirit('Path', app.nextTurn(), {
    turnTo: (_on: string, _colour: string, ...content: any[]) => body.replaceChildren(...content.flat().filter(Boolean)),
    folderTop: () => null,
    again: async () => { again++; },
  });
  return body;
}
const field = (page: FakeElement, name: string, tag = 'input') => page.all(tag).find((x) => x.getAttribute('aria-label') === name)!;

test('the runes in their groups, on how many days each one came up, and the last seven days', async () => {
  const w = app.w;
  const page = await draw({ decks: [deck([rune('Fehu', { sign: 'ᚠ', group: 'Freyr', days: 2 }), rune('Algiz', { group: 'Hagal' }), rune('🦊 Fox', { group: 'Hagal' })], {
    drawn: Array.from({ length: 8 }, (_, i) => ({ date: `2020-02-0${9 - i}`, day: `Daily/${i}.md`, note: 'Path/Runes/Fehu.md' })),
  })] });
  assert.deepEqual(page.all('.aett').map((x) => x.textContent), [w.aett('Freyr'), w.aett('Hagal')]);
  assert.deepEqual(page.all('.rune-grid').map((x) => x.textContent), ['ᚠFehu×2', 'AAlgiz🦊🦊 Fox']);
  const lately = page.querySelector('.runes-lately')!.all('a');
  assert.deepEqual([lately.length, lately[0].textContent], [7, '9 Feb 2020 ᚠ Fehu']);
  assert.ok(page.textContent.includes(w.keepDrawn('Runes')), 'no habit keeps it yet');
  assert.ok((await draw({ decks: [deck([])] })).textContent.includes(w.noneToDraw.runes));
  assert.ok(!(await draw({ decks: [deck(Array.from({ length: 24 }, (_, i) => rune(`R${i}`)))] })).textContent.includes(w.addDrawn.runes), 'all of them are there');
});

test("the day's is written with its link, and the page shows it; one habit's field is only in its first deck", async () => {
  const w = app.w;
  const decks = [deck([rune('Fehu')], { habit: 'rune' }), deck([rune('Tide', { note: 'Path/Own/Tide.md' })], { folder: 'Path/Own', name: 'Own', kind: 'other', habit: 'rune' })];
  const page = await draw({ decks });
  assert.equal(page.all('datalist').length, 1);
  assert.deepEqual(page.querySelector('datalist')!.children.map((x) => x.value), ['Fehu', 'Tide']);
  const drawn = field(page, 'Rune');
  drawn.value = ' tide ';
  answers['/api/today'] = today('[[Tide]]');
  await drawn.happens('change');
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(sent, [['/api/notebook/habit', { date: from(0), property: 'rune', value: '[[Tide]]' }]]);
  assert.equal(page.querySelector('.told')!.querySelector('.title')!.textContent, 'Tide');
  await page.saying('button', w.changeIt).happens('click');
  answers['/api/notebook/habit'] = new Error('Try again.');
  field(page, 'Rune').value = 'Fehu';
  await field(page, 'Rune').happens('change');
  assert.ok(page.textContent.includes('Try again.'));
});

test("today's is not said twice: in its card, and not among the last days", async () => {
  answers['/api/today'] = today('[[Fehu]]');
  const lately = [0, -2].map((n) => ({ date: from(n), day: `Daily/${from(n)}.md`, note: 'Path/Runes/Fehu.md' }));
  const page = await draw({ decks: [deck([rune('Fehu')], { habit: 'rune', drawn: lately })] });
  assert.deepEqual(page.querySelector('.runes-lately')!.all('a').map((a) => a.getAttribute('href')), [`#/note/${encodeURIComponent(lately[1].day)}`]);
});

test('one more to draw is made in its folder', async () => {
  const page = await draw({ decks: [deck([rune('Fehu')])] });
  answers['/api/notebook/add-drawn'] = { note: 'Path/Runes/Uruz.md' };
  field(page, app.w.noteName).value = 'Uruz';
  await page.querySelector('form')!.happens('submit');
  assert.deepEqual(sent, [['/api/notebook/add-drawn', { divider: 'Path', deck: 'Path/Runes', title: 'Uruz' }]]);
  assert.equal(place.hash, `#/note/${encodeURIComponent('Path/Runes/Uruz.md')}`);
});

test('the cards a tarot does not have are made when asked, and the page shows them', async () => {
  const w = app.w;
  const tarot = (all: Drawn[]) => deck(all, { folder: 'Path/Tarot', name: 'Tarot', kind: 'tarot' });
  const fool = rune('The Fool', { suit: 'major', number: 0 });
  const page = await draw({ decks: [tarot([fool, rune('My card')])] });
  assert.deepEqual(page.all('.rune-grid').map((x) => x.textContent), ['0The Fool', 'MMy card'], 'its number, or its first letter');
  const button = page.saying('button', w.fillTarot(77));
  answers['/api/notebook/fill-tarot'] = new Error('Try again.');
  await button.happens('click');
  assert.deepEqual([button.disabled, page.querySelector('.keep-about')!.querySelector('.bad')!.textContent], [false, 'Try again.']);
  answers['/api/notebook/fill-tarot'] = { made: 77 };
  answers['/api/notebook/spirit'].decks = [tarot(Array.from({ length: 78 }, (_, i) => rune(`C${i}`, { suit: 'cups' })))];
  await button.happens('click');
  assert.deepEqual(sent.at(-1), ['/api/notebook/fill-tarot', { divider: 'Path', deck: 'Path/Tarot' }]);
  assert.deepEqual([page.all('.rune-grid li').length, page.querySelector('.keep-about')], [78, null]);
  assert.equal((await draw({ decks: [deck([])] })).querySelector('.keep-about'), null, 'not for runes');
  assert.equal((await draw({ decks: [tarot([fool])] }, { readOnly: true })).querySelector('.keep-about'), null);
});

const WHEEL = [sabbat('Imbolc', { when: '1 February', next: from(40), about: 'Candles.', last: '2025', year: 2025 }), sabbat('Litha', { next: from(200), around: true, about: 'The sun.', offered: true, year: 2024 }), sabbat('Yule', { next: from(360), year: 2026 }), sabbat('Own', { when: 'some day' })];

test('the wheel: the next sabbat first and how far it is; a celebration is of the nearest one', async () => {
  const w = app.w;
  const page = await draw({ wheel: WHEEL });
  const [first, second, , own] = page.querySelector('.each-one')!.children;
  assert.ok(first.classList.contains('next') && first.textContent.includes(w.toGo(40)) && first.textContent.endsWith('Candles.2025'));
  assert.ok(second.textContent.includes(w.around) && !second.classList.contains('next'));
  assert.equal(own.textContent, 'Ownsome day');
  const which = field(page, w.whichSabbat, 'select');
  assert.deepEqual([which.value, field(page, w.itsYear).value], ['Path/Wheel/Yule.md', '2026']);
  which.value = 'Path/Wheel/Litha.md';
  await which.happens('change');
  assert.equal(field(page, w.itsYear).value, '2024');
  field(page, w.whatDid).value = 'Walked';
  await page.querySelector('form')!.happens('submit');
  assert.deepEqual([sent, again], [[['/api/notebook/celebration', { note: 'Path/Wheel/Litha.md', year: '2024', did: 'Walked', how: '' }]], 1]);
});

test('what is celebrated is written in the notes that do not say it, when asked', async () => {
  const w = app.w;
  const page = await draw({ wheel: WHEEL });
  const keep = page.saying('button', w.keepAbout(1));
  answers['/api/notebook/explain'] = new Error('Try again.');
  await keep.happens('click');
  assert.deepEqual([keep.disabled, again, page.querySelector('.keep-about')!.querySelector('.bad')!.textContent], [false, 0, 'Try again.']);
  answers['/api/notebook/explain'] = { ok: true };
  await keep.happens('click');
  assert.deepEqual([sent.at(-1), again], [['/api/notebook/explain', { note: 'Path/Wheel/Litha.md' }], 1]);
  const read = await draw({ wheel: WHEEL }, { readOnly: true });
  assert.deepEqual([read.querySelector('.keep-about'), read.querySelector('.adds')], [null, null]);
});

test('the practices, the first dozen and the rest when asked; a new one has the moon of its day', async () => {
  const w = app.w;
  const practices = Array.from({ length: 14 }, (_, i) => ({ note: `Path/P/${i}.md`, name: `2020-02-03 Candle ${i}`, date: '2020-02-03', changed: '', type: 'Quiet', moon: 'Full moon', about: '' })) as unknown as SpiritPage['practices'];
  const page = await draw({ practices });
  const list = page.querySelector('.each-one')!;
  assert.deepEqual([list.children.length, list.children[0].textContent], [12, 'Candle 03 Feb 2020 · Quiet · 🌙 Full moon']);
  await page.saying('button', w.showAll(14)).happens('click');
  assert.equal(list.children.length, 14);
  const moon = field(page, w.moonPhase, 'select');
  assert.equal(moon.selectedIndex, 1);
  answers['/api/notebook/moon'] = { phase: 0 };
  field(page, w.itsDay).value = '2026-12-09';
  await field(page, w.itsDay).happens('change');
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(moon.selectedIndex, 0);
  field(page, w.practiceName).value = 'Walk';
  answers['/api/notebook/add-practice'] = { note: 'Path/P/Walk.md' };
  await page.querySelector('form')!.happens('submit');
  const [what, said] = sent[0];
  assert.deepEqual([what, said.divider, said.title, said.date, said.type, said.about], ['/api/notebook/add-practice', 'Path', 'Walk', '2026-12-09', '', '']);
  assert.equal(place.hash, `#/note/${encodeURIComponent('Path/P/Walk.md')}`);
});

test('what is being studied is changed in its line; the parts are tabs, and the last one is found again', async () => {
  const w = app.w;
  const all = { wheel: WHEEL, study: [], studying: { note: 'Path/Path.md', text: 'Birds' }, notes: [{ note: 'Path/Path.md', name: 'Path' }] as SpiritPage['notes'] };
  let page = await draw(all);
  const shown = () => page.all('[role="tab"]').filter((t) => t.getAttribute('aria-selected') === 'true').map((t) => t.textContent);
  const parts = () => page.children.find((x) => x.id === 'parts')!.children.map((x) => x.hidden);
  assert.deepEqual([shown(), parts()], [[w.celebrations], [false, true]]);
  await page.saying('button', w.study).happens('click');
  assert.deepEqual([shown(), parts()], [[w.study], [true, false]]);
  const line = field(page, w.studying);
  line.value = 'Signs of birds';
  await line.happens('change');
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(sent, [['/api/notebook/studying', { note: 'Path/Path.md', value: 'Signs of birds', was: 'Birds' }]]);
  // What couldn't be saved holds the page once, so that it can still be copied.
  answers['/api/notebook/studying'] = new Error('Try again.');
  line.value = 'Lost';
  await line.happens('change');
  await page.querySelector('form')!.happens('submit');
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual([sent.at(-1)![0], again, line.value], ['/api/notebook/celebration', 0, 'Lost']);
  page = await draw(all);
  assert.deepEqual(shown(), [w.study]);
  assert.equal(page.querySelector('.about')!.textContent, 'Path');
});

test('in the note of one that is drawn: its days, none yet, or nothing when it is not one', async () => {
  await draw({});
  const w = app.w;
  const ask = async (days: unknown) => {
    globalThis.fetch = (async () => new Response(JSON.stringify(days))) as typeof fetch;
    const dom = daysCameUp('Path/Runes/Fehu.md', app.nextTurn()) as FakeElement;
    await new Promise((r) => setTimeout(r, 5));
    return dom;
  };
  const its = await ask([{ date: '2020-02-03', note: 'Daily/2020-02-03.md' }]);
  assert.equal(its.querySelector('h2')!.textContent, `${w.daysDrawn} 1`);
  assert.equal(its.querySelector('.worked-day')!.getAttribute('href'), `#/note/${encodeURIComponent('Daily/2020-02-03.md')}`);
  assert.ok((await ask([])).textContent.endsWith(w.notDrawn));
  assert.equal((await ask(null)).textContent, '');
});
