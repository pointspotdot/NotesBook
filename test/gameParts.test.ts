// SPDX-License-Identifier: GPL-3.0-or-later
// The oracle of a note's game, as it is chosen and opened in the notebook.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { type FakeElement, document } from './fakePage.ts';

// @ts-expect-error: a page's module, plain JavaScript.
const { noteOracle } = await import('../src/settings/static/page/gameparts.js');
// @ts-expect-error: a page's module, plain JavaScript.
const app = await import('../src/settings/static/page/notebookapp.js');

const NOTE = 'Tabletop/Moonfall/Solo/Solo.md';
const GAME = { divider: 'Tabletop', system: 'Tabletop/Moonfall', game: 'Tabletop/Moonfall/Solo', own: true };
const YES = { note: 'Tabletop/Moonfall/Tools/Yes or no.md' };
let asked: string[];
let sent: [string, any][];
let answers: Record<string, any>;
/** What was opened beside the note, and how often what was typed was written. */
let opened: unknown[][];
let saved: number;
beforeEach(() => {
  [asked, sent, opened, saved] = [[], [], [], 0];
  answers = { '/api/notebook/oracles': { simple: 'Moonfall oracle', notes: [{ at: YES.note, name: 'Yes or no', folder: 'Tools' }], pdfs: [] } };
  globalThis.fetch = (async (url: string, options?: { body: string }) => {
    asked.push(url.split('?')[0]);
    if (options) sent.push([url, JSON.parse(options.body)]);
    const answer = answers[url.split('?')[0]] ?? { ok: true };
    return new Response(JSON.stringify(answer instanceof Error ? { error: answer.message } : answer), { status: answer instanceof Error ? 400 : 200 });
  }) as typeof fetch;
});
async function its(oracle: unknown, game: unknown = GAME, more: object = {}) {
  app.setBook({ language: 'en', readOnly: false, dividers: [{ folder: 'Tabletop', name: 'Tabletop', colour: 2 }], own: [], closed: [], ...more });
  answers['/api/notebook/note-oracle'] = { oracle, game };
  const part = noteOracle(NOTE, app.nextTurn(), () => { saved++; }, (...what: unknown[]) => opened.push(what));
  await part.refresh();
  return part as { dom: FakeElement; refresh: () => Promise<void>; more: () => { text: string; run: () => Promise<void> }[] };
}

test('it opens beside the note; it is changed from the game’s own note only, and not when it only reads', async () => {
  const w = app.w;
  const part = await its(YES);
  await part.dom.saying('button', w.openOracle).happens('click');
  assert.deepEqual(opened, [[YES, 'Tabletop']]);
  assert.deepEqual(part.more().map((m) => m.text), [w.changeOracle]);
  assert.deepEqual((await its(YES, { ...GAME, own: false })).more(), []);
  assert.deepEqual((await its('ask', { ...GAME, own: false })).more().map((m) => m.text), [`+ ${w.oracle}`]);
  assert.deepEqual((await its('ask', GAME, { readOnly: true })).more(), []);
  assert.equal((await its(null, null)).dom.textContent, '');
});

test('one is chosen from the vault: what was typed is written, and the oracle opens', async () => {
  const w = app.w;
  const part = await its('ask');
  answers['/api/notebook/oracles'] = new Error('Try again.');
  const [add] = part.more();
  await add.run();
  assert.ok(part.dom.textContent.includes('Try again.'));
  await add.run();
  assert.equal(part.dom.querySelector('.inline')!.hidden, true, 'pressed again, it closes');
  answers['/api/notebook/oracles'] = { simple: 'Moonfall oracle', notes: [{ at: YES.note, name: 'Yes or no', folder: 'Tools' }], pdfs: [] };
  await add.run();
  const pick = part.dom.querySelector('select')!;
  assert.deepEqual(pick.all('option').map((o) => o.value), ['new', YES.note, 'none']);
  assert.equal(document.activeElement, pick);
  pick.value = YES.note;
  const use = part.dom.saying('button', w.useIt);
  answers['/api/notebook/oracle'] = new Error('Not there.');
  await use.happens('click');
  assert.deepEqual([part.dom.textContent.includes('Not there.'), use.disabled, saved, opened], [true, false, 0, []]);
  answers['/api/notebook/oracle'] = { ok: true };
  answers['/api/notebook/note-oracle'] = { oracle: YES, game: GAME };
  await use.happens('click');
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(sent.at(-1), ['/api/notebook/oracle', { ...GAME, oracle: YES.note }]);
  assert.deepEqual([saved, opened, part.dom.querySelector('.inline')!.hidden], [1, [[YES, 'Tabletop']], true]);
});
