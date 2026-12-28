// SPDX-License-Identifier: GPL-3.0-or-later
// The pieces the notebook's pages share, each drawn by itself.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { document, FakeElement } from './fakePage.ts';

// @ts-expect-error: a page's module, plain JavaScript.
const { firstOnes, folding, monthSteps, sheet, tabLine } = await import('../src/settings/static/page/notebookparts.js');
// @ts-expect-error: a page's module, plain JavaScript.
const app = await import('../src/settings/static/page/notebookapp.js');

test('every sheet of a list says its day, the first one too; without it only when asked', () => {
  app.setBook({ language: 'en', dividers: [], own: [], closed: [] });
  const notes = ['Hat', 'Bag'].map((name) => ({ note: `Ideas/${name}.md`, name, changed: '2020-02-03T10:00:00Z', lines: [{ text: 'A green one' }], cut: false }));
  const days = (all: FakeElement[]) => all.map((x) => x.querySelector('.small')?.textContent ?? '');
  assert.deepEqual(days(notes.map(sheet)), ['3 Feb 2020', '3 Feb 2020']);
  assert.deepEqual(days(notes.map((n) => sheet(n, { dated: false }))), ['', '']);
});

test("a page's tabs: one is on, which the arrows, Home and End change too", () => {
  const panel = Object.assign(new FakeElement('div'), { id: 'titles' });
  const gone: string[] = [];
  const tabs = tabLine('Kinds', panel, [['', 'Recent'], ['book', 'Books'], ['film', 'Films']], (key: string) => {
    gone.push(key);
    tabs.show(key);
  });
  const on = () => tabs.dom.children.map((b: FakeElement) => [b.getAttribute('aria-selected'), (b as any).tabIndex].join());
  tabs.show('');
  assert.deepEqual(on(), ['true,0', 'false,-1', 'false,-1']);
  assert.equal(panel.getAttribute('aria-labelledby'), 'titles-first');
  const press = (key: string, at: number) => tabs.dom.listeners.get('keydown')[0]({ key, target: tabs.dom.children[at], preventDefault() {} });
  press('ArrowRight', 0);
  press('ArrowRight', 1);
  press('ArrowRight', 2);
  press('ArrowLeft', 0);
  press('Home', 2);
  press('End', 0);
  press('a', 2);
  assert.deepEqual(gone, ['book', 'film', '', 'film', '', 'film']);
  assert.deepEqual(on(), ['false,-1', 'false,-1', 'true,0']);
  assert.equal(document.activeElement, tabs.dom.children[2]);
});

test('a part folds with its title, says how many it has then, and stays so', async () => {
  const sent: unknown[] = [];
  globalThis.fetch = (async (_url: string, options: { body: string }) => {
    sent.push(JSON.parse(options.body));
    return new Response('{}');
  }) as typeof fetch;
  app.setBook({ language: 'en', dividers: [], own: [], closed: [], folded: [] });
  const beside = new FakeElement('span');
  const part = folding('agenda', 'Agenda', 3, new FakeElement('p'), beside);
  const [button, body] = [part.box.querySelector('button'), part.box.children[1]];
  assert.deepEqual([body.hidden, button.textContent, button.getAttribute('aria-expanded')], [false, 'Agenda', 'true']);
  await button.happens('click');
  assert.deepEqual([body.hidden, beside.hidden, button.textContent, button.getAttribute('aria-expanded')], [true, true, 'Agenda3', 'false']);
  assert.deepEqual(app.book.folded, ['agenda']);
  await button.happens('click');
  assert.deepEqual([sent, app.book.folded], [[{ part: 'agenda', folded: true }, { part: 'agenda', folded: false }], []]);
});

test('a list as long as what it shows has no button for the rest', () => {
  const li = (n: number) => Object.assign(new FakeElement('li'), { textContent: String(n) });
  assert.equal(firstOnes(new FakeElement('ul'), [1, 2, 3], li, 3).length, 1);
  assert.equal(firstOnes(new FakeElement('ul'), [1, 2, 3, 4], li, 3).length, 2);
});

test('from month to month: what is asked for last is drawn, and clicks count from it', async () => {
  const drawn: string[] = [];
  const said: string[] = [];
  const waiting = new Map<string, (x: string | null | Error) => void>();
  const read = (month: string) => new Promise((yes, no) => waiting.set(month, (x) => (x instanceof Error ? no(x) : yes(x))));
  const answer = async (month: string, x: string | null | Error = month) => {
    waiting.get(month)!(x);
    await new Promise((r) => setImmediate(r));
  };
  const steps = monthSteps('2026-02', app.nextTurn(), { read, draw: (m: string) => drawn.push(m), wrong: (e: Error) => said.push(e.message), last: '2026-03' });
  steps.by(-1);
  steps.by(-1);
  await answer('2025-12');
  await answer('2026-01');
  assert.deepEqual(drawn, ['2025-12'], 'the first answer came too late');
  steps.by(1);
  await answer('2026-01', new Error('Try again.'));
  steps.by(1);
  await answer('2026-01', null);
  steps.by(1);
  await answer('2026-01');
  assert.deepEqual([drawn, said], [['2025-12', '2026-01'], ['Try again.']], 'one that failed, or that was not to be, is not counted');
  steps.by(-1);
  steps.by(1);
  await answer('2025-12', new Error('Too late.'));
  assert.equal(said.length, 1);
  waiting.clear();
  steps.go('2026-03');
  steps.by(1);
  assert.deepEqual([...waiting.keys()], ['2026-03'], 'there is none after the last');
  app.nextTurn();
  await answer('2026-03');
  assert.equal(drawn.at(-1), '2026-01', 'another page is shown');
});
