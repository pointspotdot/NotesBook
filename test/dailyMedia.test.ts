// SPDX-License-Identifier: GPL-3.0-or-later
// The day's media in lists by what you did (reading, watching, playing, listening), and the Fix for the older `media`.

import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { Config } from '../src/config.ts';
import { TEXTS } from '../src/i18n.ts';
import { convertDailyMedia, dayMediaFields, dayMediaItems, titleLink, updateMediaQueries } from '../src/dailyMedia.ts';
import { weekFromNotes } from '../src/review.ts';
import { dailyMediaFiles } from '../src/settings/fixes.ts';
import { applyInsertions, mediaBlocks } from '../src/settings/vaultRequirements.ts';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';

// By name and by path: Piranesi a book (0), Arrival a film (1), Hades a game (3), Moonfall a TTRPG (4), a song (5).
const index = new Map([['piranesi', 0], ['books/piranesi', 0], ['arrival', 1], ['hades', 3], ['moonfall', 4], ['clair de lune', 5]]);

test("the day's media: every list's items, and which lists the day has something in (the older media by its notes' type)", () => {
  const note = '---\nreading:\n  - "[[Piranesi]]"\nwatching: [a show with no note]\nmedia:\n  - "[[Hades]]"\n  - "[[Piranesi]]"\n  - just some text\n---\n';
  assert.deepEqual(dayMediaItems(note), ['[[Piranesi]]', 'a show with no note', '[[Hades]]', 'just some text']);
  assert.deepEqual([...dayMediaFields(note, index)].sort(), ['playing', 'reading', 'watching']);
  assert.deepEqual([...dayMediaFields('---\nreading: []\nmedia: ["[[Arrival]]"]\n---\n', index)], ['watching']);
  // The weekly review lists them all.
  assert.deepEqual(weekFromNotes([], [note, '---\nlistening: [[[Clair de lune]]]\n---\n'], new Map()).media, ['[[Piranesi]]', 'a show with no note', '[[Hades]]', 'just some text', '[[Clair de lune]]']);
});

test("the Fix's change to a daily note: links to their type's list, the rest stays in media; an empty media goes", () => {
  const before = '---\nread: false\nreading:\n  - "[[Dune]]"\nmedia:\n  - "[[Books/Piranesi|Piranesi]]"\n  - "[[Arrival]]"\n  - "[[Moonfall]]"\n  - "[[Hades]]"\n  - a show with no note\n  - "[[Unknown]]"\nsleep: 7\n---\n# Day\n';
  assert.equal(convertDailyMedia(before, index), [
    '---', 'read: false', 'reading:', '  - "[[Dune]]"', '  - "[[Books/Piranesi|Piranesi]]"',
    'media:', '  - "a show with no note"', '  - "[[Unknown]]"', 'sleep: 7',
    'watching:', '  - "[[Arrival]]"', 'playing:', '  - "[[Moonfall]]"', '  - "[[Hades]]"', '---', '# Day', '',
  ].join('\n'));
  assert.equal(convertDailyMedia('---\r\nread: false\r\nmedia: []\r\n---\r\n', index), '---\r\nread: false\r\n---\r\n', "the template's empty media: removed");
  assert.equal(convertDailyMedia('---\nmedia: [a show, "[[Unknown]]"]\n---\n', index), null, 'nothing to move: unchanged');
  assert.equal(convertDailyMedia('---\nread: true\n---\n', index), null, 'no media: unchanged');
  assert.equal(convertDailyMedia('---\nwatching: []\nmedia: ["[[Arrival]]"]\n---\n', index), '---\nwatching:\n  - "[[Arrival]]"\n---\n', 'an empty list filled');
});

test("the older queries brought up to date, as today's media blocks write them; once", () => {
  const blocks = mediaBlocks({ ...DEFAULT_ROLES, peopleFolder: '' });
  const now = [...blocks.days.lines, ...blocks.week.lines].join('\n');
  const old = now
    .split('filter(flat(list(media, reading, watching, playing, listening)), (x) => x)').join('media')
    .replace('WHERE length(media) > 0 AND ', 'WHERE media AND ');
  assert.notEqual(old, now);
  assert.equal(updateMediaQueries(old), now);
  assert.equal(updateMediaQueries(now), null);
});

test("the hub's older tables say an album without its artist, in both languages and with any names for the columns; once", () => {
  for (const t of Object.values(TEXTS)) {
    const blocks = mediaBlocks({ ...DEFAULT_ROLES, peopleFolder: '' }, t);
    const now = [blocks.now, blocks.want, blocks.finished, blocks.byType].flatMap((b) => b.lines).join('\n').replaceAll(`AS "${t.columns.title}"`, 'AS "What"');
    const old = now.replaceAll(`map(rows, (r) => ${titleLink(t, 'r.')})`, 'rows.file.link').replaceAll(titleLink(t), 'file.link');
    assert.equal(old.split('file.link AS "What"').length, 5);
    assert.equal(updateMediaQueries(old), now);
    assert.equal(updateMediaQueries(now), null);
  }
  const own = 'TABLE WITHOUT ID file.link AS "Day", status AS "Status"\nTABLE file.link AS "Title", type AS "Type"';
  assert.equal(updateMediaQueries(own), null, 'any other table stays');
});

test('the Fix lists the daily notes and the template with media, and the media notes with the older queries', async () => {
  const vault = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-os-dailymedia-'));
  try {
    const write = async (rel: string, text: string) => {
      await fs.mkdir(path.dirname(path.join(vault, rel)), { recursive: true });
      await fs.writeFile(path.join(vault, rel), text);
    };
    await write('Media/Books/Piranesi.md', '---\ntype: book\n---\n## Days\n```dataview\nWHERE contains(media, this.file.link)\n```\n');
    await write('Media/Hades.md', '---\ntype: game\n---\n');
    await write('Templates/Daily.md', '---\nread: false\nmedia: []\n---\n');
    await write('Daily/2026-12-19.md', '---\nmedia:\n  - "[[Piranesi]]"\n  - "[[Hades]]"\n---\n');
    await write('Daily/2026-12-20.md', '---\nreading: []\n---\n');
    const config = {
      vaultPath: vault, language: 'en',
      vault: { ...DEFAULT_ROLES, mediaFolder: 'Media', mediaHub: 'Media/Media.md', mediaTemplate: 'Templates/Media.md', dailyFolder: 'Daily', dailyTemplate: 'Templates/Daily.md' },
    } as unknown as Config;
    const files = await dailyMediaFiles(config);
    assert.deepEqual(files.map((f) => f.path).sort(), ['Daily/2026-12-19.md', 'Media/Books/Piranesi.md', 'Templates/Daily.md']);
    const day = files.find((f) => f.path === 'Daily/2026-12-19.md')!;
    assert.equal(applyInsertions(day.text, day.edits), '---\nreading:\n  - "[[Piranesi]]"\nplaying:\n  - "[[Hades]]"\n---\n');
    const book = files.find((f) => f.path === 'Media/Books/Piranesi.md')!;
    assert.match(applyInsertions(book.text, book.edits), /WHERE contains\(filter\(flat\(list\(media, reading, watching, playing, listening\)\), \(x\) => x\), this\.file\.link\)/);
  } finally {
    await fs.rm(vault, { recursive: true, force: true });
  }
});
