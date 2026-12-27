// SPDX-License-Identifier: GPL-3.0-or-later
// A week's review as a page: what the note says, what is still to clear, and its stalled projects' buttons.
import assert from 'node:assert/strict';
import { promises as fs, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import type { Config } from '../src/config.ts';
import { isWeek, lastWeek, projectSaid, readWeek, weekIn, weekOf, weekProject } from '../src/notebookWeek.ts';
import { projectActions } from '../src/projects.ts';
// @ts-expect-error: a page's module, plain JavaScript.
import { aboveWeek, weekParts } from '../src/settings/static/page/week.js';
import { notesbookFileContent } from '../src/vault/notesbookFile.ts';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';

/** The phone app reads the same reviews (WeeksTest.kt). */
const x = JSON.parse(readFileSync(new URL('./fixtures/week-review.json', import.meta.url), 'utf8'));

let vault: string;
let c: Config;
const REVIEW = 'Reviews/2026-W51 Review.md';
const SUNDAY = new Date(2026, 11, 20, 12);
const write = async (note: string, text = '') => {
  await fs.mkdir(path.dirname(path.join(vault, note)), { recursive: true });
  await fs.writeFile(path.join(vault, note), text);
};
const read = (note: string) => fs.readFile(path.join(vault, note), 'utf8');
const edit = async (note: string, to: (now: string) => string) => write(note, to(await read(note)));

beforeEach(async () => {
  vault = await fs.mkdtemp(path.join(os.tmpdir(), 'nb-week-'));
  c = { vaultPath: vault, stateDir: path.join(vault, '.state'), language: 'en', taskLists: [], vault: { ...DEFAULT_ROLES, reviewsFolder: 'Reviews', inboxFolder: 'Inbox' } } as unknown as Config;
  await write(REVIEW, x.weeks[0].text);
});
afterEach(() => fs.rm(vault, { recursive: true, force: true }));

test("a review's parts, in either language, and no page for other notes", () => {
  for (const w of x.weeks) {
    assert.deepEqual(weekIn(w.text, w.name), w.is);
    assert.deepEqual(weekIn(w.text.replaceAll('\n', '\r\n'), w.name), w.is);
  }
  for (const w of x.none) assert.equal(weekIn(w.text, w.name), null, w.name);
  assert.deepEqual(weekOf('2026-W01'), { n: 1, from: '2025-12-29', to: '2026-01-04' });
  assert.ok(isWeek(c, REVIEW, x.weeks[0].text));
  assert.ok(!isWeek(c, '2026-W51 Review.md', x.weeks[0].text), 'only in the reviews folder');
});

test('what is asked by hand in the note is what the service does', () => {
  for (const a of x.asks) {
    if (!a.is) continue;
    const text = x.weeks[a.week].text;
    const at = text.indexOf(a.was, text.indexOf(`[[${a.project}|`));
    assert.ok(at > 0, a.was);
    const asked = text.slice(0, at) + a.is + text.slice(at + a.was.length);
    const { line: _, ...did } = projectActions(asked).find((p) => p.note === a.project)!;
    assert.deepEqual(did, { note: a.project, action: a.action, ...(a.text ? { text: 'Row 60' } : {}) });
  }
});

test('the note is split into the review and the words of the person', () => {
  const { before, body } = weekParts(x.weeks[0].text);
  assert.equal(before + body, x.weeks[0].text);
  assert.ok(body.startsWith('## Mine'));
  assert.ok(!aboveWeek(x.weeks[0].text));
  assert.ok(aboveWeek(`Some words.\n${x.weeks[0].text}`));
});

test('the page has the days in words, the notes of the titles, the weeks beside it and what waits now', async () => {
  await write('Daily/2026-12-14.md', '# Monday\nA walk by the river.\n');
  await write('Media/A Quiet Road.md', '---\ntype: book\ncover: https://example.com/road.jpg\n---\n');
  await write('Inbox/One.md');
  await write('Inbox/Two.md');
  await write('Reviews/2026-W50 Review.md');
  await write('Reviews/2026-11 Review.md');
  const w = await readWeek(c, REVIEW, SUNDAY);
  assert.equal(w.days[0].words, 'A walk by the river.');
  assert.deepEqual(w.cards.map((k) => [k.note, k.kind]), [['Media/A Quiet Road.md', 'book'], [undefined, undefined], [undefined, undefined]], 'a link to no note leads nowhere');
  assert.deepEqual([w.before, w.after, w.now?.notes, w.now?.overdue], ['Reviews/2026-W50 Review.md', undefined, 2, []]);

  const home = async (now: Date) => {
    const l = (await lastWeek(c, now))!;
    return [l.n, l.ready, l.left];
  };
  assert.deepEqual(await home(SUNDAY), [51, true, 2]);
  assert.deepEqual(await home(new Date(2026, 11, 21, 12)), [51, true, 2], 'and on Monday');
  assert.deepEqual(await home(new Date(2026, 11, 22, 12)), [51, false, 0]);

  await write('Reviews/2026-W52 Review.md', x.weeks[2].text);
  const old = await readWeek(c, REVIEW, SUNDAY);
  assert.deepEqual([old.after, old.now], ['Reviews/2026-W52 Review.md', undefined], 'an old one says only what it said');
  await assert.rejects(readWeek(c, 'Reviews/2026-W50 Review.md', SUNDAY), /not a week/);
  assert.equal(await lastWeek({ ...c, vault: { ...c.vault, reviewsFolder: '' } }, SUNDAY), null);
});

test('a button changes the project and says it in the review, once', async () => {
  const project = '---\nstatus: in progress\n---\n# Scarf\n';
  await write('Projects/Scarf.md', project);
  await write('Projects/Hat.md', project);
  await write(REVIEW, x.weeks[1].text.replaceAll('2026-W51 Revisão', ''));
  const press = (body: object) => weekProject(c, { note: REVIEW, ...body }, SUNDAY, edit);
  await press({ project: 'Projects/Hat', action: 'pause' });
  assert.match(await read('Projects/Hat.md'), /status: "?paused/);
  assert.equal(weekIn(await read(REVIEW), '2026-W51 Review')!.stalled[0].did, 'Paused · 20 Dec');
  await write(REVIEW, x.weeks[0].text);
  await press({ project: 'Projects/Scarf', action: 'update', text: ' Row\n60 ' });
  assert.match(await read('Projects/Scarf.md'), /Row 60/);
  assert.equal(weekIn(await read(REVIEW), '2026-W51 Review')!.stalled[0].did, 'Updated · 20 Dec: Row 60');
  assert.deepEqual(projectActions(await read(REVIEW)).map((p) => p.note), ['Projects/Shelf'], 'the service has nothing left to do with it');
  await assert.rejects(press({ project: 'Projects/Other', action: 'pause' }), /not in the review/);
  await assert.rejects(press({ project: 'Projects/Scarf', action: 'constructor' }), /not in the review/);
  await assert.rejects(press({ project: 'Projects/Hat', action: 'finish' }), /not in progress/);
  assert.equal(projectSaid(x.weeks[0].text, 'Projects/Other', 'pause', 'x'), null);
});

test('the phone app is told where the reviews are', () => {
  const file = (reviewsFolder: string) => JSON.parse(notesbookFileContent({ vault: { ...DEFAULT_ROLES, reviewsFolder }, habits: [] }));
  assert.equal(file('Journal\\Reviews').reviews, 'Journal/Reviews');
  assert.ok(!('reviews' in file('')));
});
