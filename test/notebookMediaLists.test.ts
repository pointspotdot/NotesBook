// SPDX-License-Identifier: GPL-3.0-or-later
// The media hub's lists, for the notebook, which has no Dataview.
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import type { Config } from '../src/config.ts';
import { TEXTS } from '../src/i18n.ts';
import { type ListPart, mediaLists } from '../src/notebookMediaLists.ts';
import { mediaBlocks, mediaKeys } from '../src/settings/vaultRequirements.ts';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';
// @ts-expect-error: a page's module, plain JavaScript.
import { untold } from '../src/settings/static/page/noteeditor.js';

let vault: string;
let c: Config;
const now = new Date(2027, 2, 3, 9);
const KINDS = ['now', 'want', 'finished', 'byType', 'week', 'month'] as const;
const write = async (note: string, text = '') => {
  await fs.mkdir(path.dirname(path.join(vault, note)), { recursive: true });
  await fs.writeFile(path.join(vault, note), text);
};
const block = (kind: (typeof KINDS)[number], language: 'en' | 'pt' = 'en') => mediaBlocks(c.vault, TEXTS[language])[kind].lines.join('\n');
const cell = (parts: ListPart[]) => parts.map((p) => p.date ?? p.text).join('+');
const shown = async (text: string) => (await mediaLists(c, text, now)).map((l) => l.table.groups.map((g) => [...(g.name ? [g.name] : []), ...g.rows.map((r) => r.map(cell).join(' | '))]));

beforeEach(async () => {
  vault = await fs.mkdtemp(path.join(os.tmpdir(), 'nb-lists-'));
  c = { vaultPath: vault, vault: { ...DEFAULT_ROLES, dailyFolder: 'Daily', dailyFormat: 'YYYY-MM-DD', mediaFolder: '📚 Media' } } as unknown as Config;
});
afterEach(() => fs.rm(vault, { recursive: true, force: true }));

test('every list NotesBook writes in the hub has its titles, in both languages', async () => {
  for (const language of ['en', 'pt'] as const) {
    const t = TEXTS[language];
    const k = mediaKeys(t);
    const note = (name: string, p: Partial<Record<keyof typeof k, string>>) => write(`📚 Media/${name}.md`, `---\n${Object.entries(p).map(([key, v]) => `${k[key as keyof typeof k]}: ${v}`).join('\n')}\n---\n`);
    const [book, film] = t.mediaTypes;
    await note('Books/Emma', { type: book, status: t.mediaStatus.now[0], start: '2027-02-10', genre: '[classic, romance]' });
    await note('Books/Dune', { type: book, status: t.mediaStatus.want, link: 'https://www.example.com/dune?a=1' });
    await note('Alien', { type: film, status: t.mediaStatus.done[1], end: '2027-01-04', rating: '5' });
    await note('Metropolis', { type: film, status: t.mediaStatus.done[1], end: '2026-01-04' });
    await write('📚 Media/Media.md', '# Media\n');
    const text = KINDS.slice(0, 4).map((kind) => block(kind, language)).join('\n');
    assert.deepEqual(await shown(text), [
      [[`Emma | ${book} | 2027-02-10`]],
      [[`Dune | ${book} | example.com`]],
      [[`Alien | ${film} | 5 | 2027-01-04`]],
      [[film, `Alien |  | ${t.mediaStatus.done[1]} | 5`, `Metropolis |  | ${t.mediaStatus.done[1]} | `], [book, `Emma | classic, romance | ${t.mediaStatus.now[0]} | `, `Dune |  | ${t.mediaStatus.want} | `]].sort((a, b) => a[0].localeCompare(b[0])),
    ]);
    const [going, want] = await mediaLists(c, text, now);
    assert.deepEqual(going.table.columns, [t.columns.title, t.columns.type, t.columns.since]);
    assert.equal(going.table.groups[0].rows[0][0][0].note, '📚 Media/Books/Emma.md');
    assert.equal(want.table.groups[0].rows[0][2][0].url, 'https://www.example.com/dune?a=1');
  }
});

test('the week goes back 6 days, into the month before, and the month only from its first', async () => {
  await write('📚 Media/Emma.md');
  await write('Other/Emma.md');
  await write('Daily/2027-02-24.md', '---\nreading:\n  - "[[Emma]]"\n---\n');
  await write('Daily/2027-02-25.md', '---\nreading:\n  - "[[Emma]]"\n---\n');
  await write('Daily/2027-03-01.md', '---\nreading:\n  - "[[📚 Media/Emma|the book]]"\nmedia:\n  - "A talk"\nwatching:\n  - "[[Not made yet]]"\n---\n');
  assert.deepEqual(await shown(`${block('week')}\n${block('month', 'pt')}`), [
    [['A talk | 2027-03-01', 'Emma | 2027-02-25+2027-03-01', 'Not made yet | 2027-03-01']],
    [['A talk | 2027-03-01', 'Emma | 2027-03-01', 'Not made yet | 2027-03-01']],
  ]);
  const old = block('week').replace(/WHERE length\(.*\) > 0 AND /, 'WHERE media AND ').replace(/FLATTEN .* AS m/, 'FLATTEN media AS m');
  assert.equal((await shown(old)).length, 1, 'the ones written before the lists of each kind');
});

test('columns may have other names; an empty list is one too; any other query is left alone', async () => {
  const [list] = await mediaLists(c, block('want').replace('"Title"', '"What"').replaceAll('\n', '\r\n'), now);
  assert.equal(list.table.columns[0], 'What');
  assert.deepEqual(list.table.groups, []);
  for (const other of [block('want').replace('ASC', 'DESC'), block('want').replace('Media"', 'Other"'), block('now').replace('```dataview', '```dataviewjs'), 'FROM "📚 Media"']) assert.deepEqual(await mediaLists(c, other, now), []);
});

test('the page puts a list in place of its code, and not over one whose fence is broken', async () => {
  const text = `# Hub\n${block('now')}\n${block('want')}\n\nmine\n`;
  const lists = await mediaLists(c, text, now);
  assert.deepEqual(untold(text, { days: lists }).filter((r: any) => r.days).map((r: any) => r.days.query), lists.map((l) => l.query));
  const broken = text.replace('```dataview\nTABLE', 'TABLE');
  assert.deepEqual(untold(broken, { days: await mediaLists(c, broken, now) }).filter((r: any) => r.days), []);
});
