// SPDX-License-Identifier: GPL-3.0-or-later
// How a note looks while it's written (static/page/noteeditor.js): what is hidden, and when it comes back.
import assert from 'node:assert/strict';
import { test } from 'node:test';
// @ts-expect-error: a page's module, plain JavaScript.
import { looksOf } from '../src/settings/static/page/noteeditor.js';

/** The text as it's seen: hidden signs gone, dots and boxes drawn. */
function seen(text: string, cursor = -1): string {
  const cuts = looksOf(text, cursor).filter((x: any) => x.hide || x.bullet || x.box).sort((a: any, b: any) => b.from - a.from);
  let out = text;
  for (const c of cuts) out = out.slice(0, c.from) + (c.bullet ? '• ' : c.box ? (c.ticked ? '☑ ' : '☐ ') : '') + out.slice(c.to);
  return out;
}
const lineClasses = (text: string, at = 0) => looksOf(text).filter((x: any) => x.line && x.from === at).map((x: any) => x.line);
const links = (text: string) => looksOf(text).filter((x: any) => x.link).map((x: any) => x.link);

test('the signs are hidden, and the words stay', () => {
  const cases: [string, string][] = [
    ['## What I did', 'What I did'], ['a **b** *c* ~~d~~ `e` ==f==', 'a b c d e f'], ['see [[Needles]]', 'see Needles'], ['[[Media/Dune|the book]]', 'the book'],
    ['[site](https://example.com/a)', 'site'], ['- one\n- two', '• one\n• two'], ['1. one', '1. one'], ['- [ ] a\n- [x] b', '☐ a\n☑ b'],
    ['> said', 'said'], ['> [!tip] Good\n> more', 'Good\nmore'], ['> [!tip]\n> more', '[!tip]\nmore'], ['a\n\n---\n\nb', 'a\n\n\n\nb'], ['\\*no\\*', '*no*'],
  ];
  for (const [text, want] of cases) assert.equal(seen(text), want, text);
});

test('what only looks like a sign is left alone', () => {
  for (const text of ['#tag', '2 * 3 * 4', 'a == b == c', '[only text]', '[[ ]', '[[]]', '50 %% of', '```\n**x** [[y]]\n```', '`[[y]]`'.replace(/`/g, '``'), 'snake_case_name']) {
    assert.equal(seen(text).replace(/`/g, ''), text.replace(/`/g, ''), text);
  }
});

test('the signs come back where the cursor is, and only there', () => {
  assert.equal(seen('**a** and **b**', 2), '**a** and b');
  assert.equal(seen('## One\n## Two', 4), '## One\nTwo');
  assert.equal(seen('x [[One]] [[Two]]', 5), 'x [[One]] Two');
  assert.equal(seen('- [ ] a', 7), '☐ a', 'writing the task itself keeps its box');
  assert.equal(seen('- [ ] a', 3), '- [ ] a');
});

test('lines have their looks', () => {
  assert.deepEqual(lineClasses('### T'), ['h3']);
  assert.deepEqual(lineClasses('- a\n\t- b', 4), ['item deep2']);
  assert.deepEqual(lineClasses('- [x] a').sort(), ['item deep1', 'ticked']);
  assert.deepEqual(lineClasses('> [!note] T\n> b').sort(), ['quote callout', 'title']);
  assert.deepEqual(lineClasses('> [!note] T\n> b', 12), ['quote callout']);
});

test('links know what they open; only web and Obsidian addresses do', () => {
  assert.deepEqual(links('[[A/B#Part|x]] [w](https://example.com) https://example.org'), [{ note: 'A/B#Part' }, { url: 'https://example.com' }, { url: 'https://example.org' }]);
  assert.deepEqual(links('[x](javascript:alert(1)) [y](file:///c:/a)'), []);
});

test('a table is drawn as cells: the bars and the line of dashes are hidden, and empty cells stay', () => {
  const text = '| A | B |\n|---|---|\n| **x** | [[N\\|n]] |\n| 1 | |\n';
  assert.equal(seen(text), 'A B \n\nx n \n1  \n');
  assert.deepEqual([lineClasses(text), lineClasses(text, 10), lineClasses(text, 20)], [['cells names'], ['dashes'], ['cells']]);
  assert.deepEqual(links(text), [{ note: 'N' }]);
  const cells = looksOf(text).filter((x: any) => x.cell);
  assert.equal(cells.length, 6);
  assert.ok(Math.abs(cells[0].cell + cells[1].cell - 99.5) < 0.1);
  // Inside a list it stays as it's written.
  assert.deepEqual(looksOf('- a\n\n  | A | B |\n  |---|---|\n  | x | y |').filter((x: any) => x.cell), []);
});

test("NotesBook's cards are read as cards: no HTML, no task's code, a card in another and a table under a title", () => {
  const habits = '> [!tip|today] 📔 Day\n> - <span class="nb-habit">○ Read</span> <span class="nb-habit nb-done">✓ Water</span>';
  assert.equal(seen(habits), '📔 Day\n• ○ Read ✓ Water');
  assert.deepEqual(looksOf(habits).filter((x: any) => x.text).map((x: any) => x.text), ['habit', 'habit done']);
  assert.equal(seen('> <b class="nb-col">Late</b>\n> - [ ] Wash 🔁 %%abc123%%'), 'Late\n☐ Wash 🔁 ');
  assert.equal(seen('- [x] Wash %%t12%%'), '☑ Wash ', 'also in the plain list older days have');
  assert.equal(seen('a <b>b</b>', 4), 'a <b>b', 'a sign comes back where the cursor is');
  assert.equal(seen('Said %%by me%%'), 'Said %%by me%%', 'outside a card a comment is words of the note');
  const inner = '> [!tip] Day\n> > [!quote|linked] Rune · [[Fehu]]\n> > start';
  assert.equal(seen(inner), 'Day\nRune · Fehu\nstart');
  assert.deepEqual(lineClasses(inner, 13).sort(), ['quote callout', 'title']);
  const table = '> [!example|now] Now · 2\n> |  |  |\n> |:-:|:-:|\n> | **[[A]]**<br>*book* | [[B]] |';
  assert.equal(looksOf(table).filter((x: any) => x.cell).length, 2, 'names that are all empty are not cells');
  assert.deepEqual([lineClasses(table, 25), lineClasses(table, 35)], [['quote callout', 'dashes'], ['quote callout', 'dashes']]);
  assert.ok(!/\|/.test(seen(table)));
  assert.deepEqual(links(table), [{ note: 'A' }, { note: 'B' }]);
});

test('places to mark are drawn, but not in an aside or in code', () => {
  const pips = (text: string) => looksOf(text).filter((x: any) => x.pip).map((x: any) => x.marked);
  assert.deepEqual(pips('- HP: [●][○] 01[○]'), [true, false, false]);
  assert.deepEqual(pips('| a |\n|---|\n| [○][●] |'), [false, true]);
  assert.deepEqual(pips('%% [○] free %% `[○]` [✗]\n\n```\n[○]\n```'), []);
});

test('an aside of several lines is all of it an aside, and a lone dash under words is a list', () => {
  const aside = 'a\n%% Newest at the top:\n### T\n- b\n%%\n\n## End';
  assert.deepEqual([lineClasses(aside, 2), lineClasses(aside, 24), lineClasses(aside, aside.indexOf('## End'))], [['sign'], ['sign'], ['h2']]);
  assert.deepEqual(lineClasses('%% one %%\n## T', 10), ['h2']);
  assert.equal(seen('Some words.\n- '), 'Some words.\n• ');
  assert.deepEqual(lineClasses('Some words.\n- '), []);
  assert.deepEqual(lineClasses('Title\n---'), ['h2']);
});
