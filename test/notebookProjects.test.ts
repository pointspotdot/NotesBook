// SPDX-License-Identifier: GPL-3.0-or-later
// The projects' page, and an update in a project's note, as the phone app has to make them too (ProjectsTest.kt).
// After a change that is meant: UPDATE_FIXTURES=1 node --test test/notebookProjects.test.ts
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { projectUpdated, projects } from '../src/notebook.ts';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';

test('the page the phone app has to make too', async () => {
  const vault = await fs.mkdtemp(path.join(os.tmpdir(), 'nb-projects-'));
  try {
    const now = new Date(2027, 2, 10, 12);
    const notes: Record<string, string> = {
      'Projects/Shelf.md': '---\nstatus: in progress\ncategory: "[[Home/DIY|DIY]]"\nstarted: 2027-03-01\n---\n# Shelf\n\n## Where I left off\n%% a tip %%\nStep:\n- [ ] Sand **it**\n1. Row: 3\n\n## Updates\n%% newest first %%\n- 2027-01-02 · Bought [[Wood|the wood]]\n- 2026-12-01 - Drew it\n\n## To do\n- [x] Measure\n- [ ] Cut [[Wood|the wood]] %% twice %%\n> - [ ] quoted\n- [ ]\n',
      'Projects/Course.md': '---\nstatus: em curso\n---\n%%\n- [ ] hidden\n%%\n```\n- [ ] code\n```\n%% vault-sync:start x %%\n- [ ] of the PC\n%% vault-sync:end x %%\n\n1. [X] Enrol\n  * [ ]  Read *one*\n',
      'Projects/Seen.md': '---\nstatus: In Progress\n---\n## Updates\n- 2026-11-01 · x\n',
      'Projects/Deep/Garden.md': '---\nstatus: on hold\nstarted: soon\n---\n- [x] Dig\n',
      'Projects/Idea.md': '---\nstatus: Some day\n---\n', 'Projects/Idea 2.md': '---\nstatus: some day\n---\n', 'Projects/Idea 10.md': '---\nstatus: waiting\n---\n',
      'Projects/Box.md': '---\nstatus: done\nfinished: 2027-02-01\n---\n', 'Projects/Bag.md': '---\nstatus: Acabado\nfinished: \n---\n', 'Projects/Lamp.md': '---\nstatus: finished\nfinished: 2027-02-20\n---\n',
      'Projects/Loose.md': '- [ ] no status',
    };
    const days = { '2027-03-08': ['[[Projects/Seen|it]]'], '2027-03-09': ['Course'], '2027-01-01': ['[[Shelf]]'], '2027-03-11': ['[[Shelf]]'] };
    const write = async (note: string, text: string) => {
      await fs.mkdir(path.dirname(path.join(vault, note)), { recursive: true });
      await fs.writeFile(path.join(vault, note), text);
    };
    const changed: Record<string, string> = {};
    for (const [i, [n, text]] of Object.entries(notes).entries()) {
      await write(n, text);
      changed[n] = `2027-03-0${1 + (i % 6)}`;
      const at = new Date(`${changed[n]}T12:00:00`);
      await fs.utimes(path.join(vault, n), at, at);
    }
    for (const [d, made] of Object.entries(days)) await write(`Daily/${d}.md`, `---\nmaking:\n${made.map((m) => `  - "${m}"\n`).join('')}---\n`);
    const page = await projects({ vaultPath: vault, vault: { ...DEFAULT_ROLES, dailyFolder: 'Daily', dailyFormat: 'YYYY-MM-DD' } }, 'Projects', now);
    const said = [notes['Projects/Shelf.md'], notes['Projects/Seen.md'], notes['Projects/Bag.md'], '## Atualizações', '## Updates\n%% a tip %%', '## Updates\n\n- 2027-01-01 · x\n', ''];
    const got = {
      today: '2027-03-10', stale: DEFAULT_ROLES.staleProjectDays, notes, changed, days,
      groups: page.groups.map((g) => ({
        state: g.state, status: g.status,
        items: g.items.map((p) => ({
          note: p.note, status: p.status, category: p.category ?? '', started: p.started ?? null, finished: p.finished ?? null, leftOff: p.leftOff, update: p.update ? [p.update.date, p.update.text] : null,
          done: p.tasks?.done ?? 0, tasks: p.tasks?.all ?? 0, next: p.tasks?.next ?? null, still: p.still ?? null,
        })),
      })),
      updates: said.flatMap((text) => (['en', 'pt'] as const).map((language) => ({ text, language, said: ' Cut\n the $& wood ', after: projectUpdated(text, ' Cut\n the $& wood ', '2027-03-10', language) }))),
    };
    assert.deepEqual(got.groups.map((g) => g.state), ['now', 'other', 'other', 'paused', 'finished']);
    assert.deepEqual(got.groups[0].items.map((p) => [p.note, p.next, p.still]), [['Projects/Course.md', 'Read one', null], ['Projects/Seen.md', null, null], ['Projects/Shelf.md', 'Sand it', 67]]);
    const file = new URL('./fixtures/projects-page.json', import.meta.url);
    if (process.env.UPDATE_FIXTURES) await fs.writeFile(file, `${JSON.stringify(got, null, 1)}\n`);
    assert.deepEqual(JSON.parse(JSON.stringify(got)), JSON.parse(await fs.readFile(file, 'utf8')));
  } finally {
    await fs.rm(vault, { recursive: true, force: true });
  }
});
