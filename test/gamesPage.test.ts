// SPDX-License-Identifier: GPL-3.0-or-later
// The page of tabletop games as it is drawn in the notebook, and what its buttons ask the service for.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { type FakeElement, body, document } from './fakePage.ts';
import type { Game, SystemPage, SystemsPage } from '../src/notebookSystems.ts';

// @ts-expect-error: a page's module, plain JavaScript.
const { showGames } = await import('../src/settings/static/page/gamespage.js');
// @ts-expect-error: a page's module, plain JavaScript.
const { dayOf } = await import('../src/settings/static/page/notebookdates.js');
// @ts-expect-error: a page's module, plain JavaScript.
const app = await import('../src/settings/static/page/notebookapp.js');

const place = (globalThis as any).location as { hash: string };
let sent: [string, any][];
let answers: Record<string, any>;
let opened: unknown[][];
beforeEach(() => {
  [sent, opened] = [[], []];
  answers = {};
  place.hash = '';
  globalThis.fetch = (async (url: string, options?: { body: string }) => {
    if (options) sent.push([url, JSON.parse(options.body)]);
    const answer = answers[url.split('?')[0]] ?? { ok: true };
    return new Response(JSON.stringify(answer instanceof Error ? { error: answer.message } : answer), { status: answer instanceof Error ? 400 : 200 });
  }) as typeof fetch;
});

const G = 'Tabletop';
const M = `${G}/Moonfall`;
const note = (at: string, more: object = {}) => ({ note: `${at}.md`, name: at.split('/').at(-1)!, changed: '2020-02-03T12:00:00Z', ...more });
const game = (name: string, more: object = {}) => ({
  ...note(`${M}/${name}/${name}`), folder: `${M}/${name}`, status: 'in progress', state: 'now', leftOff: [], used: '2020-02-03', sessions: [], characters: [], notes: [], gm: [],
  next: { title: `${name} Session 2`, dated: true }, makesCharacter: false, oracle: null, ...more,
}) as unknown as Game;
const system = (games: Game[], more: Partial<SystemPage> = {}): SystemPage => ({
  name: 'Moonfall', folder: M, note: `${M}/Moonfall.md`, used: '2020-02-03', games, oneShots: [], characters: [], liveplays: [], books: [], notes: [], gm: [], makesCharacter: false, ...more,
});
async function draw(page: object, more: object = {}): Promise<FakeElement> {
  answers['/api/notebook/systems'] = { coming: [], toFile: [], systems: [], notes: [], others: [], ideas: false, ...page } as unknown as SystemsPage;
  app.setBook({ language: 'en', readOnly: false, dividers: [{ folder: G, name: G, colour: 2 }], own: [], closed: [], ...more });
  await showGames(G, app.nextTurn(), {
    turnTo: (_on: string, _colour: string, ...content: any[]) => body.replaceChildren(...content.flat().filter(Boolean)),
    showFile: (...what: unknown[]) => opened.push(what),
  });
  return body;
}
const field = (page: FakeElement, name: string, tag = 'input') => page.all(tag).find((x) => x.getAttribute('aria-label') === name)!;
const card = (page: FakeElement, name: string) => page.all('.project').find((x) => x.getAttribute('data-note') === `${M}/${name}/${name}.md`)!;
const settled = () => new Promise((r) => setTimeout(r, 5));

test('what is coming, the systems with their games, and what is kept beside them', async () => {
  const w = app.w;
  const page = await draw({
    coming: [note(`${G}/Open table`, { date: '2020-02-03', time: '20:30', place: 'Library' })], others: [{ name: 'Ideas', notes: [note(`${G}/Ideas/Lake`)] }],
    systems: [system([game('Solo', { sessions: [note('a/Fog', { date: '2020-02-01' })], gm: [note('a/Secret')] }), game('Campaign', { leftOff: ['The harbour'] })], {
      books: ['A', 'B', 'C', 'D', 'E'].map((n) => ({ book: `${M}/${n}.pdf`, name: n })), liveplays: [note('a/Table four', { status: 'watching' })] as SystemPage['liveplays'],
    })],
  });
  assert.ok(page.textContent.includes('Open table20:30 · Library3 Feb 2020'));
  assert.equal(page.querySelector('.system')!.querySelector('h2')!.querySelector('a')!.textContent, 'Moonfall');
  assert.ok(card(page, 'Solo').textContent.includes(w.notLeft) && !card(page, 'Campaign').textContent.includes(w.notLeft));
  assert.deepEqual(card(page, 'Solo').all('summary').map((x) => x.textContent), [`${w.sessions} 1`, `${w.forGm} 1`]);
  const books = page.querySelector('.pair')!.querySelector('ul')!;
  assert.equal(books.children.length, 3);
  await page.saying('button', w.allBooks(5)).happens('click');
  assert.deepEqual([books.children.length, document.activeElement], [5, books.children[3].querySelector('a')]);
  assert.ok(page.textContent.includes('Table fourwatching') && page.textContent.includes('Lake'));
  assert.ok((await draw({})).textContent.includes(w.noGames));
});

test('a button opens the form for what it makes, one at a time', async () => {
  const w = app.w;
  const page = await draw({ systems: [system([game('Solo', { makesCharacter: true })])] });
  const [session, character, oneShot] = page.querySelector('.makes')!.children;
  assert.deepEqual([session.textContent, character.getAttribute('aria-label')], [`+ ${w.makes.session}`, `${w.makes.character}: Solo`]);
  const form = page.querySelector('.system')!.querySelector('form')!;
  await session.happens('click');
  const [title, day] = form.all('input');
  assert.deepEqual([form.hidden, title.value, day.value, day.hidden], [false, 'Solo Session 2', dayOf(new Date()), false]);
  await character.happens('click');
  assert.deepEqual([form.hidden, title.value, day.hidden, session.getAttribute('aria-expanded'), character.getAttribute('aria-expanded')], [false, '', true, 'false', 'true']);
  title.value = 'Ines';
  answers['/api/notebook/add-play'] = new Error('There is one already.');
  await form.happens('submit');
  assert.ok(page.textContent.includes('There is one already.'));
  answers['/api/notebook/add-play'] = { note: 'Ines.md' };
  await form.happens('submit');
  assert.deepEqual(sent.at(-1), ['/api/notebook/add-play', { divider: G, system: M, game: `${M}/Solo`, kind: 'character', title: 'Ines', date: '' }]);
  assert.equal(place.hash, '#/note/Ines.md');
  await oneShot.happens('click');
  assert.deepEqual([day.hidden, day.value], [false, '']);
  await oneShot.happens('click');
  assert.equal(form.hidden, true, 'pressed again, it closes');
});

test('with more games, each has its session; a character is of the system', async () => {
  const w = app.w;
  const page = await draw({ systems: [system([game('Solo', { makesCharacter: true }), game('Campaign')], { makesCharacter: true })] });
  assert.deepEqual(page.querySelector('.makes')!.children.map((b) => b.getAttribute('aria-label')), [`${w.makes.session}: Solo`, `${w.makes.session}: Campaign`, `${w.makes.character}: Moonfall`, 'One-shot: Moonfall', `${w.game}: Moonfall`]);
});

test('a new game has an oracle when it is played alone; a system that is one game has no other', async () => {
  const w = app.w;
  answers['/api/notebook/oracles'] = { simple: 'x', notes: [], pdfs: [{ at: 'a.pdf', name: 'a', folder: '' }] };
  let page = await draw({ systems: [system([])] });
  await page.saying('button', `+ ${w.game}`).happens('click');
  await settled();
  const play = field(page, w.howPlayed, 'select');
  const oracle = field(page, w.oracle, 'select');
  assert.equal(oracle.value, 'new');
  oracle.value = 'a.pdf';
  field(page, w.gameName).value = 'Fog';
  await page.all('form').find((f) => f.all('input').includes(field(page, w.gameName)))!.happens('submit');
  assert.deepEqual(sent, [['/api/notebook/add-game', { divider: G, system: M, title: 'Fog', play: 'solo', oracle: 'a.pdf' }]]);
  play.value = 'campaign';
  await play.happens('change');
  assert.equal(page.all('label').find((l) => l.all('select').includes(oracle))!.hidden, true);
  page = await draw({ systems: [system([{ ...game('Solo'), note: `${M}/Moonfall.md` }])] });
  assert.ok(!page.textContent.includes(`+ ${w.game}`));
  assert.equal(page.querySelector('.system')!.querySelector('h2')!.querySelector('a'), null);
});

test("a game's oracle opens beside the page, or is chosen in its card", async () => {
  const w = app.w;
  const oracle = { note: `${M}/Tools/Yes or no.md` };
  const page = await draw({ systems: [system([game('Solo', { oracle: 'ask' }), game('Campaign', { oracle })])] });
  await card(page, 'Campaign').saying('button', w.openOracle).happens('click');
  assert.deepEqual(opened, [[oracle, G]]);
  const add = card(page, 'Solo').saying('button', `+ ${w.oracle}`);
  answers['/api/notebook/oracles'] = new Error('Try again.');
  await add.happens('click');
  await settled();
  assert.ok(card(page, 'Solo').textContent.includes('Try again.'));
  await add.happens('click');
  answers['/api/notebook/oracles'] = { simple: 'x', notes: [], pdfs: [] };
  await add.happens('click');
  await settled();
  answers['/api/notebook/systems'].systems[0].games[0].oracle = oracle;
  await card(page, 'Solo').saying('button', w.useIt).happens('click');
  await settled();
  assert.deepEqual(sent, [['/api/notebook/oracle', { note: `${M}/Solo/Solo.md`, divider: G, system: M, game: `${M}/Solo`, oracle: 'new' }]]);
  assert.ok(card(page, 'Solo').textContent.includes(w.openOracle));
  assert.equal(document.activeElement, card(page, 'Solo').querySelector('a'));
});

test('a game that was played is filed in a system; what fails can be tried again', async () => {
  const w = app.w;
  const page = await draw({ toFile: [note(`${G}/Night`, { date: '2020-02-03' })], systems: [system([game('Solo')])] });
  const pick = field(page, w.file('Night'), 'select');
  answers['/api/notebook/sort-play'] = new Error('Try again.');
  pick.value = M;
  await pick.happens('change');
  assert.deepEqual([page.textContent.includes('Try again.'), pick.value, pick.disabled], [true, '', false]);
  answers['/api/notebook/sort-play'] = { note: `${M}/Night.md` };
  answers['/api/notebook/systems'].toFile = [];
  pick.value = M;
  await pick.happens('change');
  await settled();
  assert.deepEqual(sent.at(-1), ['/api/notebook/sort-play', { divider: G, note: `${G}/Night.md`, to: M }]);
  assert.deepEqual([page.textContent.includes('Try again.'), page.textContent.includes(w.toFile), page.textContent.includes(w.filed('Moonfall'))], [false, false, true]);
  assert.equal(document.activeElement!.getAttribute('href'), `#/note/${encodeURIComponent(`${M}/Night.md`)}`);
});

test('an idea is made where there is a folder for them; nothing is, when it only reads', async () => {
  const w = app.w;
  const all = { ideas: true, toFile: [note(`${G}/Night`, { date: '2020-02-03' })], systems: [system([game('Solo', { oracle: 'ask' })])] };
  const page = await draw(all);
  await page.saying('button', `+ ${w.makes.ideas}`).happens('click');
  const form = page.querySelector('form')!;
  form.querySelector('input')!.value = 'A lake';
  await form.happens('submit');
  assert.deepEqual(sent, [['/api/notebook/add-play', { divider: G, kind: 'idea', title: 'A lake', date: '' }]]);
  const read = await draw(all, { readOnly: true });
  assert.deepEqual([read.all('button').filter((b) => b.textContent.startsWith('+')).length, field(read, w.file('Night'), 'select')], [0, undefined]);
});
