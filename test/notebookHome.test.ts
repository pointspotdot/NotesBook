// SPDX-License-Identifier: GPL-3.0-or-later
// The notebook's Home: what's on the go, the month, the days in a row and this day in other years.
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import type { Config } from '../src/config.ts';
import { DEFAULT_HABITS } from '../src/habits.ts';
import { daySigns, homeMonth, readHome, yearsBefore } from '../src/notebookHome.ts';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';

let vault: string;
let c: Config;
const NOW = new Date(2027, 2, 5, 12);
const put = async (note: string, text: string) => {
  await fs.mkdir(path.dirname(path.join(vault, note)), { recursive: true });
  await fs.writeFile(path.join(vault, note), text);
};

beforeEach(async () => {
  vault = await fs.mkdtemp(path.join(os.tmpdir(), 'nb-home-'));
  c = {
    vaultPath: vault, stateDir: path.join(vault, '..', `${path.basename(vault)}-state`), language: 'en', taskLists: [], habits: DEFAULT_HABITS.filter((h) => h.property === 'read'),
    vault: { ...DEFAULT_ROLES, dailyFolder: 'Daily', dailyFormat: 'YYYY-MM-DD', mediaFolder: 'Media', habitsNote: 'Habits.md' },
  } as unknown as Config;
  await put('Daily/2027-03-05.md', '---\nread: true\nreading:\n  - "[[Blue Harbour]]"\n---\n## Notes\nSoup.\n');
  await put('Daily/2027-03-04.md', '---\nread: true\n---\n');
  await put('Daily/2027-03-03.md', '---\nread: false\nmaking:\n  - "[[Green blanket]]"\n---\n');
  await put('Daily/2027-03-09.md', '---\nread: true\n---\n');
  await put('Daily/2027-02-10.md', '---\nread: true\n---\nA walk.\n');
  await put('Daily/2026-03-05.md', '---\nread: false\n---\nFirst swim of the year.\n');
  await put('Daily/2025-03-05.md', '---\nread: true\n---\n');
  await put('Media/Blue Harbour.md', '---\ntype: book\nstatus: reading\n---\n');
  await put('Projects/Green blanket.md', '---\nstatus: in progress\nstarted: 2027-01-02\n---\n![[blanket.png]]\n');
  await put('Projects/Old scarf.md', '---\nstatus: finished\n---\n');
  await put('Projects/blanket.png', 'x');
});
afterEach(() => fs.rm(vault, { recursive: true, force: true }));

test('what is on the go, the month so far, the days in a row and the same day in other years', async () => {
  const h = await readHome(c, NOW);
  assert.deepEqual(h.going.map((g) => [g.name, g.kind, g.cover ?? null]), [['Blue Harbour', 'book', null], ['Green blanket', 'project', { image: 'Projects/blanket.png' }]]);
  assert.deepEqual([h.today, h.month], ['2027-03-05', '2027-03']);
  assert.deepEqual(h.days.map((d) => [d.date.slice(8), d.signs, d.done, d.of]), [['03', ['making'], 0, 1], ['04', [], 1, 1], ['05', ['wrote', 'reading'], 1, 1]]);
  assert.deepEqual(h.records, [{ name: 'Read', current: 2, best: 2, weeks: false }]);
  assert.deepEqual(h.apps, []);
  const apps = [{ name: 'Letterboxd', type: 'films', url: 'https://films.example/me' }, { name: 'StoryGraph', type: 'books', url: 'https://books.example/me' }] as Config['apps'];
  assert.deepEqual((await readHome({ ...c, apps }, NOW)).apps, [{ icon: '📚', name: 'StoryGraph', url: 'https://books.example/me' }, { icon: '🎬', name: 'Letterboxd', url: 'https://films.example/me' }]);
  // A day with nothing written isn't there.
  assert.deepEqual(h.before, [{ date: '2026-03-05', note: 'Daily/2026-03-05.md', text: 'First swim of the year.' }]);
});

test('another month; one that is no month is refused', async () => {
  assert.deepEqual((await homeMonth(c, '2027-02', NOW)).days.map((d) => [d.date, d.signs]), [['2027-02-10', ['wrote']]]);
  assert.deepEqual((await homeMonth(c, '2020-01', NOW)).days, []);
  await assert.rejects(homeMonth(c, '2027-13', NOW), /month/);
});

test('29 February only in its own years', () => {
  assert.deepEqual(yearsBefore('2028-02-29', 2020), ['2024-02-29', '2020-02-29']);
  assert.deepEqual(yearsBefore('2027-03-05', 2025), ['2026-03-05', '2025-03-05']);
  assert.deepEqual(yearsBefore('2027-03-05', 2027), []);
});

test("the phone app's Home has the same signs for a day", async () => {
  const texts = [
    '', '---\nread: true\n---\n', '---\nread: true\n---\n\n## Notes\n\n', '---\nread: true\n---\n\n## Notes\nSoup, and a long walk.\n',
    '%% vault-sync:start tasks %%\n- [ ] Post the letter\n%% vault-sync:end tasks %%\n', '---\nreading: []\nwatching:\nmaking:\n---\n',
    '---\nreading:\n  - "[[Blue Harbour]]"\nwatching: ["[[Slow Trains]]"]\n---\n', '---\nplaying:\n  - "[[Moss]]"\nlistening:\n  - A radio play\nmaking:\n  - "[[Green blanket]]"\nwith:\n  - "[[Ana Example]]"\n---\nHome late.\n',
    '---\ncooking:\n  - "[[Tomato soup]]"\n---\n', '---\ncooking: true\n---\n',
    '---\r\nlistening:\r\n  - "[[Tides]]"\r\n---\r\n\r\n## Who with\r\n- [[Rui Example]]\r\n',
  ];
  const said = texts.map((text) => ({ text, signs: daySigns(text) }));
  assert.deepEqual(said.map((s) => s.signs.join(' ')), ['', '', '', 'wrote', '', '', 'reading watching', 'wrote playing listening making with', 'cooking', '', 'wrote listening with']);
  const file = new URL('./fixtures/home-signs.json', import.meta.url);
  const json = `${JSON.stringify(said, null, 1)}\n`;
  if (process.env.UPDATE_FIXTURES) await fs.writeFile(file, json);
  assert.deepEqual(JSON.parse(json), JSON.parse(await fs.readFile(file, 'utf8')), 'run it with UPDATE_FIXTURES=1, then the tests of the app');
});
