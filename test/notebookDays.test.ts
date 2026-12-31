// SPDX-License-Identifier: GPL-3.0-or-later
// The days a note is in, for the lists NotesBook writes with Dataview.
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { Config } from '../src/config.ts';
import { texts } from '../src/i18n.ts';
import { recipeDaysBlock } from '../src/cooking.ts';
import { projectDaysBlock } from '../src/making.ts';
import { dayLists } from '../src/notebookDays.ts';
import { ALL_DAY_MEDIA } from '../src/dailyMedia.ts';
import { NotebookApi } from '../src/settings/notebookApi.ts';
import { DEFAULT_ROLES, dailyNote } from '../src/vault/roles.ts';

test('the lists NotesBook writes get their days, and any other query is left alone', async (t) => {
  const vault = await fs.mkdtemp(path.join(os.tmpdir(), 'nb-days-'));
  t.after(() => fs.rm(vault, { recursive: true, force: true }));
  const write = async (note: string, text = '') => {
    await fs.mkdir(path.dirname(path.join(vault, note)), { recursive: true });
    await fs.writeFile(path.join(vault, note), text);
  };
  const c = { vaultPath: vault, vault: { ...DEFAULT_ROLES, dailyFolder: '50 Journal', dailyFormat: 'YYYY-MM-DD' } } as unknown as Config;
  await write('50 Journal/2027-03-09.md', '---\nmaking:\n  - "[[Shawl]]"\nreading:\n  - "[[Media/Dune|the book]]"\n---\nWith [[Ana]] and [[Nobody]], and [[Ana|her]]\n');
  await write('50 Journal/2027-03-08.md', '---\nmaking:\n  - "[[Projects/Shawl]]"\n---\n');
  await write('50 Journal/2027-03-07.md', '---\nmaking:\n  - "[[Scarf]]"\n---\n[[Shawl]]\n');
  await write('50 Journal/About 2027-03-06.md', '---\nmaking:\n  - "[[Shawl]]"\n---\n');
  await write('60 People/Friends/Ana.md');
  const block = projectDaysBlock('50 Journal', texts('en')).join('\n');
  const dates = async (note: string, text: string) => (await dayLists(c, note, text)).map((l) => l.days.map((d) => d.date));
  assert.deepEqual(await dates('Projects/Shawl.md', block), [['2027-03-08', '2027-03-09']]);
  assert.deepEqual(await dates('Projects/Shawl.md', block.replaceAll('\n', '\r\n').replace('ASC', 'DESC')), [['2027-03-09', '2027-03-08']]);
  await write('50 Journal/2027-03-05.md', '---\ncooking:\n  - "[[Soup]]"\nmaking: []\n---\n');
  await write('50 Journal/2027-03-06.md', '---\ncooking: ["[[Recipes/Soup|Soup]]"]\n---\n');
  assert.deepEqual(await dates('Recipes/Soup.md', recipeDaysBlock('50 Journal', texts('en')).join('\n')), [['2027-03-06', '2027-03-05']]);
  const media = `\`\`\`dataview\nTABLE WITHOUT ID file.link AS "Day", filter(file.outlinks, (l) => startswith(meta(l).path, "60 People/")) AS "Who with"\nFROM "50 Journal"\nWHERE contains(${ALL_DAY_MEDIA}, this.file.link)\nSORT file.day ASC\n\`\`\``;
  const [list] = await dayLists(c, 'Media/Dune.md', `x\n${media}\n`);
  assert.deepEqual([list.withWhom, list.days], ['Who with', [{ date: '2027-03-09', note: '50 Journal/2027-03-09.md', with: [{ note: '60 People/Friends/Ana.md', name: 'Ana' }] }]]);
  assert.ok(media.includes(list.query));
  for (const text of [block.replace('making', 'kit'), block.replace('50 Journal', 'Other'), `${block.slice(0, -4)}\nLIMIT 3\n\`\`\``, block.replace('dataview', 'js')]) assert.deepEqual(await dayLists(c, 'Projects/Shawl.md', text), []);
});

test('a page of another day writes in that day, and one of today never in the next', async () => {
  const vaultPath = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-other-day-'));
  try {
    const habits = [{ name: 'Water', property: 'water', type: 'number', sources: [{ kind: 'phone', phone: 'water' }, { kind: 'manual' }], combine: 'max', done: { when: 'filled' } }];
    const c: any = { vaultPath, stateDir: path.join(vaultPath, '.state'), vault: structuredClone(DEFAULT_ROLES), habits, accounts: [], taskLists: [], language: 'en', treinoLookbackDays: 14 };
    const now = new Date(2027, 2, 10, 9);
    const file = (date: string) => path.join(vaultPath, dailyNote(c.vault, date));
    await fs.mkdir(path.dirname(file('2027-03-10')), { recursive: true });
    for (const date of ['2027-01-05', '2027-03-08', '2027-03-10']) await fs.writeFile(file(date), '---\nwater:\nwater_manual:\nwith: []\n---\n');
    const api = new NotebookApi();
    const send = async (route: string, body: any) => {
      let code = 0;
      await api.handle(`POST /api/notebook/${route}`, new URL('http://x/'), body, c, now, (n) => { code = n; }, () => {});
      return code;
    };
    const read = (date: string) => fs.readFile(file(date), 'utf8');
    assert.equal(await send('habit', { date: '2027-03-08', property: 'water', value: '2' }), 422, 'a page left open since then');
    assert.equal(await send('habit', { date: '2027-03-08', other: true, property: 'water', value: '2' }), 200);
    assert.match(await read('2027-03-08'), /^water: *\nwater_manual: 2$/m, 'the service joins the last days');
    assert.equal(await send('habit', { date: '2027-01-05', other: true, property: 'water', value: '2' }), 200);
    assert.match(await read('2027-01-05'), /^water: 2\nwater_manual: 2$/m, 'nobody else would');
    assert.equal(await send('with', { date: '2027-03-08', other: true, name: 'Ana', how: 'name' }), 200);
    assert.match(await read('2027-03-08'), /Ana/);
    assert.equal(await send('habit', { date: '../x', other: true, property: 'water', value: '2' }), 422);
    assert.doesNotMatch(await read('2027-03-10'), /2|Ana/);
  } finally {
    await fs.rm(vaultPath, { recursive: true, force: true });
  }
});
