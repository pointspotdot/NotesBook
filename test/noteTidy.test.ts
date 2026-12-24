// SPDX-License-Identifier: GPL-3.0-or-later
// What a note's page leaves out of its text (static/page/noteeditor.js), and that writing never touches it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
// @ts-expect-error: a page's module, plain JavaScript.
import { headingsOf, signBefore, tidyState, untold } from '../src/settings/static/page/noteeditor.js';

/** The text as it's seen, with [days] for a list drawn. */
function seen(text: string, options: object = {}, at = -1): string {
  let out = text;
  for (const r of untold(text, options, at).reverse()) out = r.days ? `${out.slice(0, r.from)}[days]${out.slice(r.end)}` : out.slice(0, r.from) + out.slice(r.to);
  return out;
}
const QUERY = 'TABLE x\nFROM "Daily"';
const DAYS = { days: [{ query: QUERY, days: [] }] };

test("the page's own title isn't said again, and any other is", () => {
  assert.equal(seen('# Shawl\n\nWool\n', { title: 'Shawl' }), 'Wool\n');
  assert.equal(seen('\n# shawl \nWool\n', { title: 'Shawl' }), 'Wool\n');
  for (const text of ['# Another\n\nWool\n', 'Wool\n\n# Shawl\n', '## Shawl\nWool\n', '# Shawl']) assert.equal(seen(text, { title: 'Shawl' }), text);
});

test('a sign before the title goes to the top of the page with it', () => {
  for (const [sign, name] of [['ᚠ', 'Fehu'], ['🌙', 'Moon'], ['✍️', 'Letters']]) {
    assert.equal(signBefore(`${sign} ${name}`, name), sign);
    assert.equal(seen(`# ${sign} ${name}\n\nWool\n`, { title: name }), 'Wool\n');
  }
  for (const h of ['The Fehu', '2 Fehu', '- Fehu', 'ᚠ Uruz', 'Fehu']) assert.equal(signBefore(h, 'Fehu'), '', h);
});

test('asides with lines of their own are left out, and never the words around them', () => {
  assert.equal(seen('# A\n\n%% craft: one %%\n\n## Updates\n%% - day %%\n\n## Notes\n', { title: 'A' }), '## Updates\n\n## Notes\n');
  assert.equal(seen('a\n\n%% b\nc\nd %%\n\ne\n'), 'a\n\ne\n');
  for (const text of ['a %% b %% c\n', '%% a %% b\n', '%% a %% b %%\n', '%% open\nb\n', '%% a\nb %% c\n', '```\n%% a %%\n```\n', '%% a %%']) assert.equal(seen(text), text, text);
});

test('the row and what to remember are left out only where the page shows them', () => {
  const text = '## Where I left off\nRow / round: 3\nRemember: x\n\n## Notes\nRow: 4\n';
  assert.equal(seen(text), text);
  assert.equal(seen(text, { leftOff: true }), '## Notes\nRow: 4\n');
  assert.equal(seen(text.replace('x\n', 'x\nHalf a ball\n'), { leftOff: true }), '## Where I left off\nHalf a ball\n\n## Notes\nRow: 4\n');
  assert.equal(seen('## Onde parei\nCarreira: 3\nLembrar:\n\nfim\n', { leftOff: true }), '## Onde parei\n\nfim\n');
  assert.equal(seen('## Where I left off\n\n## Notes\n', { leftOff: true }), '## Where I left off\n\n## Notes\n');
});

test('a list of days is drawn in place of its own code only', () => {
  const block = `\`\`\`dataview\n${QUERY}\n\`\`\``;
  assert.equal(seen(`## Days\n${block}\n\nend`, DAYS), '## Days\n[days]\n\nend');
  assert.equal(seen(`## Days\n${block}`, DAYS), '## Days\n[days]');
  for (const text of [block.replace('x', 'y'), block.replace('dataview', 'js'), block.slice(0, -3)]) assert.equal(seen(text, DAYS), text);
});

test('what is being written stays in sight', () => {
  assert.equal(seen('a\n%% b %%\nc', {}, 9), 'a\n%% b %%\nc');
  assert.equal(seen('a\n%% b %%\nc', {}, 2), 'a\nc');
});

test("writing beside what isn't shown never changes it, and the cursor goes past it", () => {
  const text = 'a\n%% b %%\nc\n';
  const [{ from, to }] = untold(text);
  const at = (anchor: number, head = anchor) => tidyState(text, {}).update({ selection: { anchor, head } }).state;
  const write = (state: any, f: number, t: number, insert = '') => state.update({ changes: { from: f, to: t, insert } }).state.doc.toString();
  assert.equal(write(at(to), to - 1, to), text, 'rubbing out from the next line');
  assert.equal(write(at(from - 1), from - 1, from), text, 'or from the line before');
  assert.equal(write(at(to), from, to), text);
  assert.equal(write(at(to), to, to, 'x'), 'a\n%% b %%\nxc\n');
  assert.equal(write(at(from - 1), from - 1, from - 1, 'x'), 'ax\n%% b %%\nc\n');
  assert.equal(write(at(0, text.length), 0, text.length), '', 'all of it was chosen');
  assert.equal(at(from).selection.main.head, to);
  assert.equal(at(to).update({ selection: { anchor: from + 2 } }).state.selection.main.head, from - 1, 'going up');
  const last = `a\n\`\`\`dataview\n${QUERY}\n\`\`\``;
  const end = tidyState(last, DAYS).update({ selection: { anchor: last.length } }).state;
  assert.equal(write(end, last.length, last.length, 'x'), last, 'after a list at the end: only on a new line');
  assert.equal(write(end, last.length, last.length, '\nx'), `${last}\nx`);
});

test('the headings are read without their signs', () => {
  assert.deepEqual(headingsOf('# A\n\n## 1. The **big** `hdc` [[Leaf|one]] #\n```\n# no\n```\n### Row 4\n').map((h: any) => [h.level, h.text]), [[1, 'A'], [2, '1. The big hdc one'], [3, 'Row 4']]);
});
