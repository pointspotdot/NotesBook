// SPDX-License-Identifier: GPL-3.0-or-later
// A habit's note with a part for each day: its parts, which one a day has, and where it's shown.

import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { updateDayNotes } from '../src/dayNote.ts';
import { addDays } from '../src/dates.ts';
import { moveInSettings, usedBySettings } from '../src/folderMove.ts';
import { habitParts, noteParts, partLink, partOn } from '../src/habitNote.ts';
import { type HabitDef, validateHabits } from '../src/habits.ts';
import { readToday } from '../src/today.ts';
import { VaultIO } from '../src/vault/io.ts';
import { notesbookFileContent } from '../src/vault/notesbookFile.ts';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';

const COURSE = `---
type: course
---
# Three calm days

Read one a day.

## Day 1 · Start small

A long first paragraph.
In two lines.

> **Today's reminder:** One *page* is enough.
> Really.

### More of it
Other words.

## Day 2 · A [[Garden|garden]] helps ##

![[tree.png]]

- [ ] Go outside for a while.

%% ## Not a part %%
\`\`\`
## Nor this
\`\`\`

## Day 3
`;
const pause = (more: Partial<HabitDef> = {}): HabitDef => ({
  name: 'Pause', property: 'pause', type: 'checkbox', sources: [{ kind: 'manual' }], combine: 'any', done: { when: 'ticked' }, parts: { note: 'Notes/Calm.md', since: '2026-12-01' }, ...more,
});
const day = (value: unknown, more = '') => `---\npause: ${value}\n${more}---\n`;

test('each "##" heading begins a part, and says itself in short', () => {
  assert.deepEqual(noteParts(COURSE), [
    { heading: 'Day 1 · Start small', title: 'Day 1 · Start small', says: 'One page is enough. Really.' },
    { heading: 'Day 2 · A [[Garden|garden]] helps', title: 'Day 2 · A garden helps', says: 'Go outside for a while.' },
    { heading: 'Day 3', title: 'Day 3' },
  ]);
  assert.deepEqual(noteParts('# Only a title\n\nwords\n'), []);
  assert.equal(partLink({ note: 'Notes/Calm.md', ...noteParts(COURSE)[1] }), '[[Notes/Calm#Day 2 · A Garden garden helps|Day 2 · A garden helps]]');
});

test('a day has the part after those done before it; one missed skips none, and the first comes again', () => {
  const said: (string | null)[] = [day(true), day(false), null, day(true), day(true), day('')];
  const on = said.map((_, i) => partOn(pause(), 3, said.slice(0, i).map((_x, j) => addDays('2026-12-01', j)), said.slice(0, i), new Map()));
  // Ticked on the day itself, it's still that day's.
  assert.deepEqual(on, [0, 1, 1, 1, 2, 0]);
});

test("the phone app reads and picks the same", async () => {
  const notes = {
    course: COURSE, windows: COURSE.replace(/\n/g, '\r\n'), none: '# Only a title\n\nwords\n',
    odd: `# Odd\n## 🌱 First\n> [!tip] A title\n> and words\n\n## **Second**\n\n---\n1. One\n2. Two\n\nlast\n\n##\nlost\n\n## Third\n__Note__: said\n\n# Other\nnot its\n\n## Fourth\n![x](y.png)\n> \n\n${'word '.repeat(80)}\n\n## Fifth\n> **All bold.**\n`,
  };
  const habits = [
    pause(), pause({ name: 'Calm', sources: [{ kind: 'phone', dataType: 'mindfulness', summary: 'exists' }, { kind: 'manual' }] }), pause({ name: 'Sugar', done: { when: 'unticked' } }),
    pause({ name: 'Minutes', type: 'number', combine: 'highest', done: { when: 'atLeast', target: { property: 'pause_goal', default: 5 } } }),
  ];
  const days = [day(true), day(false, 'pause_manual: true\n'), null, day(12), day(4), day(''), day(true, 'rest: true\n'), day(true)];
  const goals = new Map([['pause_goal', 10]]);
  const dates = days.map((_, i) => addDays('2026-12-01', i));
  const said = {
    notes: Object.values(notes).map((text) => ({ text, parts: noteParts(text) })), goals: Object.fromEntries(goals), first: dates[0], days,
    layout: JSON.parse(notesbookFileContent({ vault: DEFAULT_ROLES, habits })),
    picks: habits.map((h) => dates.map((_, i) => partOn(h, 3, dates.slice(0, i), days.slice(0, i), goals))),
  };
  assert.deepEqual(said.layout.day.habits[0].parts, { note: 'Notes/Calm.md', since: '2026-12-01' });
  const file = new URL('./fixtures/habit-note.json', import.meta.url);
  const json = `${JSON.stringify(said, null, 1)}\n`;
  if (process.env.UPDATE_FIXTURES) await fs.writeFile(file, json);
  assert.deepEqual(JSON.parse(json), JSON.parse(await fs.readFile(file, 'utf8')), 'run it with UPDATE_FIXTURES=1, then the tests of the app');
});

test("on the day's note and on Today: the part, or nothing without one", async () => {
  const vaultPath = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-os-parts-'));
  try {
    const io = new VaultIO(false, () => {});
    const log = { info() {}, warn() {} };
    const config = { vaultPath, vault: structuredClone(DEFAULT_ROLES), language: 'en', habits: [pause()], accounts: [], taskLists: [], stateDir: vaultPath } as any;
    const write = async (rel: string, text: string) => {
      await fs.mkdir(path.dirname(path.join(vaultPath, rel)), { recursive: true });
      await fs.writeFile(path.join(vaultPath, rel), text);
    };
    const top = '%% vault-sync:start day %%\n%% vault-sync:end day %%\n';
    await write('Daily/2026-12-01.md', day(true));
    await write('Daily/2026-12-02.md', day(true) + top);
    await write('Daily/2026-12-03.md', day(false) + top);
    const read = async () => (await readToday({ config, io, log } as any, undefined, new Date(2026, 11, 3, 12))).habits[0];
    assert.equal((await read()).part, undefined, 'its note is not there yet');
    await write('Notes/Calm.md', COURSE);
    assert.deepEqual((await read()).part, { title: 'Day 3', note: 'Notes/Calm.md' });
    await updateDayNotes({ config, io, log } as any, '2026-12-03', async () => []);
    const of = (d: string) => fs.readFile(path.join(vaultPath, `Daily/2026-12-0${d}.md`), 'utf8');
    assert.ok((await of('2')).includes('>\n> > [!quote|linked] Pause · [[Notes/Calm#Day 2 · A Garden garden helps|Day 2 · A garden helps]]\n> > Go outside for a while.\n%% vault-sync:end day %%'), await of('2'));
    assert.ok((await of('3')).includes('>\n> > [!quote|linked] Pause · [[Notes/Calm#Day 3|Day 3]]\n%% vault-sync:end day %%'), await of('3'));
    assert.deepEqual(await habitParts(config, io, '2026-11-30', new Map()), [], 'before its first day');
  } finally {
    await fs.rm(vaultPath, { recursive: true, force: true });
  }
});

test("the settings: the note's path and the first day are checked, and the path follows a folder that moves", () => {
  const check = (parts: unknown) => {
    const errs: string[] = [];
    const [h] = validateHabits([{ ...pause(), parts }], (f) => errs.push(f));
    return [h.parts, errs];
  };
  const good = { note: 'Notes/Calm.md', since: '2026-12-01' };
  assert.deepEqual(check(good), [good, []]);
  assert.deepEqual(check({ note: 'Notes\\Calm.md', since: '2026-12-01' }), [good, []]);
  assert.deepEqual(check(undefined), [undefined, []]);
  for (const note of ['', 'Notes/Calm', '../Calm.md', 'C:/Calm.md', '/Calm.md', '.obsidian/Calm.md', 7]) assert.deepEqual(check({ ...good, note }), [undefined, ['habits[0].parts.note']], String(note));
  for (const since of [undefined, '2026-02-30', 'today']) assert.deepEqual(check({ ...good, since }), [undefined, ['habits[0].parts.since']], String(since));

  const raw = { vaultPath: 'C:\\Vault', habits: [pause(), { ...pause(), parts: undefined }] };
  moveInSettings(raw, { from: 'Notes', to: 'Health/Notes' });
  assert.equal(raw.habits[0].parts!.note, 'Health/Notes/Calm.md');
  assert.deepEqual(['Notes', 'Notes/Calm.md', 'Other'].map((f) => usedBySettings({ vault: {}, habits: [pause()] }, f)), [true, true, false]);
});
