// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { renderAgenda } from '../src/agenda.ts';
import { TEXTS } from '../src/i18n.ts';
import { inProgress, leftOffLines, projectsInProgress, staleProjects } from '../src/projects.ts';
import { entryTemplate, kitTemplate, projectTemplate } from '../src/settings/vaultRequirements.ts';
import { VaultIO } from '../src/vault/io.ts';
import { myRoles } from './helpers.ts';

const SCARF = `---
status: in progress
started: 2026-12-01
---
# Scarf

%% status: in progress, paused or finished %%

## Where I left off
Step: 12
Remember: switch to the blue yarn
- [ ] buy buttons

## Notes
Not shown.
`;

test('a project is in progress by its status property, whatever the case', () => {
  assert.equal(inProgress(SCARF), true);
  assert.equal(inProgress('---\nstatus: "In Progress"\n---\n'), true);
  assert.equal(inProgress('---\nstatus: em curso\n---\n'), true);
  assert.equal(inProgress('---\nstatus: paused\n---\n'), false);
  assert.equal(inProgress('---\nstatus: finished\n---\n'), false);
  assert.equal(inProgress('# No frontmatter\nstatus: in progress\n'), false);
});

test('"Where I left off" gives its filled lines, up to the next heading', () => {
  assert.deepEqual(leftOffLines(SCARF), ['Step: 12', 'Remember: switch to the blue yarn', 'buy buttons']);
  // As the template leaves it: labels with nothing after them, no lines.
  assert.deepEqual(leftOffLines('## Where I left off\nStep: \nRemember: \n\n## Notes\n'), []);
  assert.deepEqual(leftOffLines('# Scarf\n'), []);
  // At most three lines.
  assert.equal(leftOffLines('## Where I left off\na\nb\nc\nd\n').length, 3);
});

test('a kit made from the Kit template is a project in progress, and its "Where I left off" is read', () => {
  for (const t of Object.values(TEXTS)) {
    const kit = kitTemplate(t).replace('Current: ', 'Current: page 12').replace('Atual: ', 'Atual: página 12');
    assert.ok(inProgress(kit));
    assert.equal(leftOffLines(kit)[0].replace('Atual', 'Current').replace('página', 'page'), 'Current: page 12');
    // An entry has the same heading, but isn't a project.
    assert.ok(!inProgress(entryTemplate(t)));
    assert.ok(entryTemplate(t).split('\n').some((l) => /^## (Where I left off|Onde parei)$/.test(l)));
  }
});

test('a note made from the Project template is in progress, and its "Where I left off" is read', () => {
  for (const t of Object.values(TEXTS)) {
    const note = projectTemplate(t).replace('Step: ', 'Step: row 14').replace('Passo: ', 'Passo: carreira 14');
    assert.ok(inProgress(note));
    assert.equal(leftOffLines(note).length, 1, 'the empty "Remember:" is left out');
    assert.match(leftOffLines(note)[0], /^(Step: row 14|Passo: carreira 14)$/);
  }
});

test('finds the projects in progress anywhere in the vault, but not in the templates folder', async () => {
  const vault = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-projects-'));
  try {
    const roles = myRoles();
    const write = async (rel: string, text: string) => {
      await fs.mkdir(path.dirname(path.join(vault, rel)), { recursive: true });
      await fs.writeFile(path.join(vault, rel), text);
    };
    await write('Projects/Scarf.md', SCARF);
    await write('Projects/Old hat.md', '---\nstatus: finished\n---\n');
    await write('Book Club/Projects/Reading list.md', '---\nstatus: in progress\n---\n# Reading list\n');
    await write(`${roles.templatesFolder}/Project.md`, '---\nstatus: in progress\n---\n');
    await write('.obsidian/x.md', '---\nstatus: in progress\n---\n');
    const projects = await projectsInProgress({ vaultPath: vault, vault: roles }, new VaultIO(false, () => {}));
    for (const p of projects) assert.ok(Date.now() - p.changed.getTime() < 60_000, 'changed: the note\'s modification time');
    assert.deepEqual(projects.map(({ changed, ...p }) => p), [
      { note: 'Book Club/Projects/Reading list', name: 'Reading list', leftOff: [] },
      { note: 'Projects/Scarf', name: 'Scarf', leftOff: ['Step: 12', 'Remember: switch to the blue yarn', 'buy buttons'] },
    ]);
  } finally {
    await fs.rm(vault, { recursive: true, force: true });
  }
});

test('stalled: unchanged for more than the days given, the longest first', () => {
  const now = new Date(2026, 11, 20, 10);
  const ago = (d: number) => new Date(now.getTime() - d * 86_400_000);
  const p = (name: string, days: number) => ({ note: `Projects/${name}`, name, leftOff: [], changed: ago(days) });
  const stale = staleProjects([p('Fresh', 2), p('Edge', 30), p('Hat', 31), p('Scarf', 90)], now, 30);
  assert.deepEqual(stale.map((s) => [s.name, s.days]), [['Scarf', 90], ['Hat', 31]]);
});

test('the agenda lists the projects after the tasks, as cards, then each with where it was left off', () => {
  const base = { today: '2026-11-30', now: new Date(2026, 10, 30, 8), events: [], tasks: [], kept: [], warnings: [], language: 'en' as const };
  const changed = new Date(2026, 10, 29);
  const lines = renderAgenda({ ...base, projects: [{ note: 'Projects/Scarf', name: 'Scarf', leftOff: ['Step: 12', 'use *blue* yarn'], changed }] });
  assert.deepEqual(lines.slice(-9), [
    '',
    '> [!quote|progress small] ⏳ In progress · 1',
    '> |  |',
    '> |:-:|',
    '> | 🧶<br>**[[Projects/Scarf\\|Scarf]]**<br>*making* |',
    '>',
    '> 🧶 **[[Projects/Scarf|Scarf]]**',
    '> - Step: 12',
    '> - use \\*blue\\* yarn',
  ]);
  // No projects: no callout.
  assert.ok(!renderAgenda(base).some((l) => l.includes('[!quote')));
  const pt = renderAgenda({ ...base, language: 'pt', projects: [{ note: 'P', name: 'P', leftOff: [], changed }] });
  assert.equal(pt.at(-4), '> [!quote|progress small] ⏳ Em curso · 1');
  assert.equal(pt.at(-1), '> | 🧶<br>**[[P\\|P]]**<br>*a fazer* |', 'nothing to pick up: only the card');
});
