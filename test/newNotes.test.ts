// SPDX-License-Identifier: GPL-3.0-or-later
// The kinds of note each section makes, as the phone app gets them: what the PC makes of each is kept in
// fixtures/new-notes.json, which the app's own test (NewNoteTest.kt) makes again from `makes` alone.
// After a change that is meant: UPDATE_FIXTURES=1 node --test test/newNotes.test.ts
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { Config } from '../src/config.ts';
import { DEFAULT_HABITS } from '../src/habits.ts';
import { mediaNoteText } from '../src/mediaLink.ts';
import { addToArea } from '../src/notebookArea.ts';
import { addCraft } from '../src/notebookCrafts.ts';
import { addAppointment } from '../src/notebookHealth.ts';
import { type Make, makesOf } from '../src/notebookMakes.ts';
import { addPerson } from '../src/notebookPeople.ts';
import { addPractice, addStudy } from '../src/notebookSpirit.ts';
import { addToSystem } from '../src/notebookSystems.ts';
import type { PageKind } from '../src/notebook.ts';
import { VaultIO } from '../src/vault/io.ts';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';

const FIXTURE = new URL('./fixtures/new-notes.json', import.meta.url);
const FROM_PATTERN = new URL('./fixtures/craft-from-pattern.json', import.meta.url);
const NOW = new Date(2027, 2, 10, 9, 5);
// Between the new moon and the first quarter wherever the clock is.
const DAY = '2027-03-12';
const AREA = '10 Causes', GAMES = '20 Games', CRAFTS = '30 Crafts', HEALTH = '40 Health', SPIRIT = '65 Spirit';

const NOTES: Record<string, string> = {
  'Templates/Event.md': '---\ndate:\nplace: \n---\n# {{title}}\n',
  'Templates/🗣️ Meeting.md': '# {{title}}\n{{date:D MMMM}}\n',
  'Templates/Craft project.md': '---\ncraft: \nstarted: {{date:DD/MM/YYYY}}\n---\n# {{title}}\n\n## Photos\n',
  'Templates/Person.md': '---\nbirthday: \n---\n# {{title}}\n',
  'Templates/Practice.md': '---\r\ndate: "{{date}}"\r\nlua: \r\n---\r\n# {{title}}\r\n',
  'Templates/Session.md': '---\ndate: "{{date}}"\nsystem: \ncampaign: \n---\n# {{title}} at {{time}}\n',
  'Templates/Lanterns character.md': '---\ntype: character\nsystem: \nkit: set\n---\n# {{title}}\n',
  'Templates/One-shot.md': '---\nsystem:\n---\n# {{title}}\n',
  'Templates/Media.md': '---\ntype: \nstatus: want\n---\n# {{title}}\n',
  [`${AREA}/River/Events/.keep.md`]: '', [`${AREA}/River/Meetings/.keep.md`]: '', [`${AREA}/River/Ideas/.keep.md`]: '',
  [`${AREA}/Trees/Writing/.keep.md`]: '', [`${AREA}/Trees/Projects/.keep.md`]: '',
  [`${GAMES}/Lanterns/Lanterns.md`]: '---\nsystem: Lanterns\n---\n',
  [`${GAMES}/Lanterns/The Harbour/The Harbour.md`]: '---\ntype: kit\n---\n',
  [`${GAMES}/Lanterns/The Harbour/Sessions/2027-03-01 First.md`]: '', [`${GAMES}/Lanterns/The Harbour/Characters/Bo.md`]: '',
  [`${GAMES}/Ideas/Boats.md`]: '',
  [`${CRAFTS}/Projects/Scarf.md`]: '', [`${CRAFTS}/Patterns/Leaf.md`]: '', [`${CRAFTS}/Ideas/Hat.md`]: '',
  [`${HEALTH}/Goals.md`]: '',
  [`${SPIRIT}/Practices/Old.md`]: '', [`${SPIRIT}/Study/Old.md`]: '',
  'Media/Films/Dune.md': '---\ntype: film\n---\n',
};

test('each section says which notes it makes, and the PC makes them as the phone does', async () => {
  const vault = await fs.mkdtemp(path.join(os.tmpdir(), 'nb-new-'));
  try {
    for (const [note, text] of Object.entries(NOTES)) {
      await fs.mkdir(path.dirname(path.join(vault, note)), { recursive: true });
      await fs.writeFile(path.join(vault, note), text);
    }
    const c = { vaultPath: vault, stateDir: path.join(vault, '.state'), language: 'en', taskLists: [], habits: DEFAULT_HABITS, vault: { ...DEFAULT_ROLES, templatesFolder: 'Templates', mediaFolder: 'Media', mediaTemplate: 'Templates/Media.md', peopleFolder: 'People' } } as unknown as Config;
    const title = 'A "new" one', date = DAY;
    const made: Record<string, (divider: string, m: Make) => Promise<string>> = {
      area: (divider, m) => addToArea(c, { divider, area: path.posix.dirname(m.folder), kind: m.kind, title, date }, NOW),
      crafts: (divider, m) => addCraft(c, { divider, kind: m.kind, title }, NOW),
      health: (divider) => addAppointment(c, { divider, title, date }, NOW),
      people: () => addPerson(c, { name: title }, NOW),
      spirit: (divider, m) => (m.kind === 'study' ? addStudy(c, { divider, title }) : addPractice(c, { divider, title, date }, NOW)),
      systems: (divider, m) => {
        const game = /^Lanterns \/ /.test(m.group!) ? `${GAMES}/Lanterns/The Harbour` : undefined;
        return addToSystem(c, { divider, system: `${GAMES}/Lanterns`, game, kind: m.kind === 'ideas' ? 'idea' : m.kind, title, date }, NOW);
      },
    };
    const cases: object[] = [];
    for (const [divider, page] of [[AREA, 'area'], [GAMES, 'systems'], [CRAFTS, 'crafts'], [HEALTH, 'health'], ['People', 'people'], [SPIRIT, 'spirit'], ['Media', 'shelf']] as [string, PageKind][]) {
      for (const m of await makesOf(c, divider, page)) {
        let note: string, text: string;
        if (page === 'shelf') {
          const name = 'A new one';
          note = `${m.folder}/${name}.md`;
          text = await mediaNoteText(c, new VaultIO(true, () => {}), name, ['book', 'film', 'series', 'game', 'ttrpg', 'music', 'podcast', 'artist', 'other'].indexOf(m.kind), NOW);
        } else {
          note = await made[page](divider, m);
          text = await fs.readFile(path.join(vault, note), 'utf8');
          await fs.rm(path.join(vault, note));
        }
        cases.push({ make: m, template: m.template ? NOTES[m.template] : undefined, date: m.dated ? date : undefined, note, text: text.replace(/\r\n/g, '\n') });
      }
    }
    const now = `${JSON.stringify(cases, null, 1)}\n`;
    if (process.env.UPDATE_FIXTURES) await fs.writeFile(FIXTURE, now);
    assert.deepEqual(JSON.parse(now), JSON.parse(await fs.readFile(FIXTURE, 'utf8')));

    const said = JSON.parse(now) as { make: Make; note: string }[];
    assert.deepEqual(said.map((x) => `${x.make.group ?? ''}|${x.make.kind}`), [
      'River|events', 'River|meetings', 'River|ideas', 'Trees|writing',
      'Ideas|ideas', 'Lanterns|character', 'Lanterns|oneshot', 'Lanterns / The Harbour|session', 'Lanterns / The Harbour|character',
      '|project', '|pattern', '|idea', '|appointment', '|person', '|practice', '|study',
      '|book', '|film', '|series', '|game', '|ttrpg', '|music', '|podcast', '|other',
    ]);
    for (const x of said) assert.equal(path.posix.dirname(x.note), x.make.folder, 'where it says it goes');
    assert.equal(said.find((x) => x.make.kind === 'session')!.make.title, 'The Harbour Session 2');
    assert.equal(said.find((x) => x.make.kind === 'film')!.make.folder, 'Media/Films');
    assert.deepEqual(await makesOf(c, 'Projects', 'projects'), [], 'a page with no kinds of its own: its template, as before');
  } finally {
    await fs.rm(vault, { recursive: true, force: true });
  }
});

test('a project started from a pattern is the same on the PC and on the phone', async () => {
  const vault = await fs.mkdtemp(path.join(os.tmpdir(), 'nb-from-'));
  try {
    const P = `${CRAFTS}/Patterns`;
    const files = [`${CRAFTS}/Projects/Scarf.md`, `${P}/Leaf.md`, `${P}/Wave.md`, 'Notes/Wave.md', `${P}/Boat, big.pdf`, `${P}/Star.pdf`, 'Books/Star.pdf'];
    const template = '---\ncraft: \nfor: \nstarted: {{date:DD/MM/YYYY}}\n---\n# {{title}}\n';
    for (const f of [...files, 'Templates/Craft project.md']) {
      await fs.mkdir(path.dirname(path.join(vault, f)), { recursive: true });
      await fs.writeFile(path.join(vault, f), f.startsWith('Templates') ? template : '');
    }
    const cases: object[] = [];
    for (const templatesFolder of ['Templates', 'None']) {
      const c = { vaultPath: vault, stateDir: path.join(vault, '.state'), language: 'en', taskLists: [], habits: DEFAULT_HABITS, vault: { ...DEFAULT_ROLES, templatesFolder } } as unknown as Config;
      const make = (await makesOf(c, CRAFTS, 'crafts')).find((m) => m.kind === 'project')!;
      for (const [pattern, craft, whom, title = 'Gift'] of [[`${P}/Leaf.md`, 'knitting', 'Bo'], [`${P}/Wave.md`, '', ''], [`${P}/Boat, big.pdf`, 'paper', 'my friend: Bo'], [`${P}/Star.pdf`, 'crochet', ''], [`${P}/Leaf.md`, '', '', 'leaf']]) {
        const note = await addCraft(c, { divider: CRAFTS, kind: 'project', title, pattern, craft, for: whom }, NOW);
        cases.push({ make, template: make.template ? template : undefined, files, pattern, craft, whom, title, text: await fs.readFile(path.join(vault, note), 'utf8') });
        await fs.rm(path.join(vault, note));
      }
    }
    const now = `${JSON.stringify(cases, null, 1)}\n`;
    if (process.env.UPDATE_FIXTURES) await fs.writeFile(FROM_PATTERN, now);
    assert.deepEqual(JSON.parse(now), JSON.parse(await fs.readFile(FROM_PATTERN, 'utf8')));
    const links = (JSON.parse(now) as { text: string }[]).slice(0, 5).map((x) => /^pattern: (.*)$/m.exec(x.text)![1]);
    // One with another of the same name, the project itself too, is said by its whole path, or the link could open the other.
    assert.deepEqual(links, ['"[[Leaf]]"', `"[[${P}/Wave]]"`, '"[[Boat, big.pdf]]"', `"[[${P}/Star.pdf]]"`, `"[[${P}/Leaf]]"`]);
  } finally {
    await fs.rm(vault, { recursive: true, force: true });
  }
});
