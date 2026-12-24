// SPDX-License-Identifier: GPL-3.0-or-later
// Templates put together from pieces: what comes out is a plain note, and its lists are ones the notebook draws.
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { loadConfig } from '../src/config.ts';
import { texts } from '../src/i18n.ts';
import { newNote } from '../src/notebook.ts';
import { dayLists } from '../src/notebookDays.ts';
import { heatmaps } from '../src/notebookHeat.ts';
import { chooseTemplate, textFor } from '../src/notebookTemplates.ts';
import { entryTemplate, liveplayTemplate, projectTemplate } from '../src/settings/vaultRequirements.ts';
import { copyTemplate, heatHabits, makeTemplate, ownTemplates, templateText } from '../src/templateMaker.ts';
import { readProperty } from '../src/vault/frontmatter.ts';
import { fillTemplate } from '../src/vault/templates.ts';

let dir: string;
let vault: string;
let language: string;
const now = new Date(2026, 11, 5, 9, 30);
const configPath = () => path.join(dir, 'config.json');
const c = () => loadConfig(configPath());
const read = (note: string) => fs.readFile(path.join(vault, note), 'utf8');
const write = async (note: string, text: string) => {
  await fs.mkdir(path.dirname(path.join(vault, note)), { recursive: true });
  await fs.writeFile(path.join(vault, note), text);
};
const settings = () => fs.writeFile(configPath(), JSON.stringify({ vaultPath: vault, stateDir: path.join(dir, 'state'), language, oauth: { clientId: 'abc123', clientSecret: 'GOCSPX-super-secret-value' }, accounts: [{ key: 'personal', calendars: [] }], taskLists: [],
  vault: { dailyFolder: 'Daily', dailyTemplate: 'Templates/Daily.md', templatesFolder: 'Templates' } }));

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'nb-maker-'));
  vault = path.join(dir, 'vault');
  language = 'en';
  await fs.mkdir(path.join(vault, '.obsidian'), { recursive: true });
  await fs.mkdir(path.join(vault, 'Recipes'));
  await write('Templates/Daily.md', 'day');
  await write('Templates/📄 Trip.md', '# {{title}}\n<% kept as it is %>\n');
  await settings();
});
afterEach(() => fs.rm(dir, { recursive: true, force: true }));

test('the fields and the sections, in order, as Obsidian’s own templates have them', async () => {
  const note = await makeTemplate(c(), {
    name: 'Recipe',
    fields: [{ name: 'serves', kind: 'number' }, { name: 'made on', kind: 'today' }, { name: 'tried', kind: 'check' }, { name: 'status', kind: 'choice', options: ['to try', 'yes', ' yes '] }, { name: 'from', kind: 'text' }],
    sections: [{ kind: 'text', title: '# Method', text: 'step by step\n\n%% %%' }, { kind: 'tasks', title: 'To buy', text: '- [ ] onions\nrice' }, { kind: 'leftOff', title: 'ignored' }],
  });
  assert.equal(note, 'Templates/Recipe.md');
  assert.equal(await read(note), [
    '---', 'serves: ', 'made on: "{{date:YYYY-MM-DD}}"', 'tried: false', 'status: to try', 'from: ', '---', '# {{title}}', '',
    '%% made on: YYYY-MM-DD · status: to try, yes %%', '',
    '## Method', '%% step by step %%', '%% % % %%', '', '## To buy', '- [ ] onions', '- [ ] rice', '', '## Where I left off', 'Step: ', 'Remember: ', '',
  ].join('\n'));
  await chooseTemplate(c(), 'Recipes', note);
  const soup = await read(await newNote(c(), 'Recipes', 'Soup', await textFor(c(), 'Recipes', now)));
  assert.match(soup, /made on: "2026-12-05"\n/);
  assert.match(soup, /^# Soup$/m);
  assert.doesNotMatch(soup, /\{\{/);
});

test('its lists are answered: the days that mention the note, and a habit’s heatmap', async () => {
  const [habit] = heatHabits(c());
  const text = templateText(c(), { sections: [{ kind: 'days', title: '' }, { kind: 'heat', habit: habit.property }] });
  await write('Daily/2026-12-01.md', 'Made [[Soup]] today');
  await write('Daily/2026-12-02.md', '---\nmade:\n  - "[[Recipes/Soup|the soup]]"\n---\n');
  await write('Daily/2026-12-03.md', 'Soup, but no link, and [[Soup kitchen]]');
  const [list] = await dayLists(c(), 'Recipes/Soup.md', text);
  assert.deepEqual(list.days.map((d) => d.date), ['2026-12-02', '2026-12-01'], 'the newest first');
  assert.ok(text.includes(list.query));
  // Days that weren't ticked stay empty in the plugin too.
  const ticked = c().habits.find((h) => h.type === 'checkbox')!;
  assert.match(templateText(c(), { sections: [{ kind: 'heat', habit: ticked.property }] }), /intensityConfig:\n {2}excludeFalsy: true\n```/);
  const [heat] = await heatmaps(c(), text, now);
  assert.equal(heat.heat.property, habit.property);
  assert.ok(text.includes(heat.query));
});

test('in Portuguese, the note’s own words are Portuguese', async () => {
  language = 'pt';
  await settings();
  const text = templateText(c(), { fields: [{ name: 'dia', kind: 'date' }], sections: [{ kind: 'leftOff' }, { kind: 'days' }] });
  assert.match(text, /^## Onde parei\nPasso: \nLembrar: $/m);
  assert.match(text, /dia: AAAA-MM-DD/);
  assert.equal((await dayLists(c(), 'a.md', text)).length, 1);
});

test('nothing is made when a piece or the name is wrong', async () => {
  const field = (...fields: unknown[]) => ({ name: 'X', fields });
  for (const [body, why] of [
    [{ name: ' ' }, /a name/], [{ name: '../..' }, /a name/], [{ name: 'trip' }, /already a template/], [{ name: 'DAILY' }, /already a template/],
    [field({ name: 'a: b', kind: 'text' }), /only letters/], [field({ name: 'a\nb: c', kind: 'text' }), /only letters/], [field({ name: 'a', kind: 'nope' }), /kind of field/], [field({ name: 'A', kind: 'text' }, { name: 'a', kind: 'date' }), /same name/],
    [field({ name: 'a', kind: 'choice', options: ['one', 'one'] }), /two choices/], [{ name: 'X', fields: 'a' }, /too much/],
    [{ name: 'X', sections: [{ kind: 'text' }] }, /title/], [{ name: 'X', sections: [{ kind: 'heat', habit: 'nope' }] }, /habit/], [{ name: 'X', sections: [{ kind: 'x' }] }, /kind of section/],
  ] as [unknown, RegExp][]) await assert.rejects(makeTemplate(c(), body), why, JSON.stringify(body));
  assert.deepEqual((await fs.readdir(path.join(vault, 'Templates'))).sort(), ['Daily.md', '📄 Trip.md'].sort());
});

test('a copy is the same text, only of the person’s own templates', async () => {
  assert.deepEqual((await ownTemplates(c())).map((t) => t.name), ['Trip']);
  const note = await copyTemplate(c(), { template: 'Templates/📄 Trip.md', name: 'Long trip' });
  assert.equal(await read(note), await read('Templates/📄 Trip.md'));
  await assert.rejects(copyTemplate(c(), { template: 'Templates/Daily.md', name: 'Y' }), /not in the vault/);
  await assert.rejects(copyTemplate(c(), { template: '../config.json', name: 'Y' }), /not in the vault/);
  await assert.rejects(copyTemplate(c(), { template: 'Templates/📄 Trip.md', name: 'long trip' }), /already a template/);
});

test('the templates NotesBook makes have their dates in quotes, which Obsidian needs to change their properties', () => {
  for (const language of ['en', 'pt'] as const) {
    const t = texts(language);
    for (const text of [projectTemplate(t, 'Daily'), entryTemplate(t), liveplayTemplate(t)]) {
      const [, top] = /^---\n([^]*?)\n---/.exec(text)!;
      assert.match(top, /: "\{\{date/);
      assert.doesNotMatch(top, /: *\{\{/);
      const filled = fillTemplate(text, { title: 'X', date: '2026-12-05', now });
      assert.equal(readProperty(filled, /^(\w+): "\{\{date/m.exec(top)![1]), '2026-12-05');
    }
  }
});
