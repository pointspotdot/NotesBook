// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { docTitle } from '../src/settings/markdown.ts';
import { SCREEN_GUIDES, mdHeadings, mdSection, screenGuides, screenLabels, screenLine } from '../src/settings/screenGuides.ts';
import { HELP_DOCS } from '../src/settings/server.ts';

const MD = [
  '# Guide', '', '## The screens', '',
  '- **Overview:** the state.',
  '- **Accounts:** each account:',
  '  - **Connected:** fine.',
  '',
  '  More about accounts.',
  '- **Log:** the log.',
  '', '## Questions', '', 'Intro.', '', '### First', 'One.', '', '### Second', 'Two.', '', '## Last', 'End.',
].join('\n');

test("a section runs to the next heading of its level or above; a screen's line keeps what's indented under it", () => {
  assert.equal(mdSection(MD, 'Questions'), 'Intro.\n\n### First\nOne.\n\n### Second\nTwo.');
  assert.equal(mdSection(MD, 'First'), 'One.');
  assert.equal(mdSection(MD, 'Nothing'), null);
  assert.equal(screenLine(MD, 'Accounts'), 'Each account:\n- **Connected:** fine.\n\nMore about accounts.');
  assert.equal(screenLine(MD, 'Overview'), 'The state.');
  assert.equal(screenLine(MD, 'Phone'), null);
});

test("a screen's guide: its line as HTML, and the sections the docs have", () => {
  const docs = new Map([
    ['settings', { md: MD, title: 'Guide' }],
    ['troubleshooting', { md: '# Troubleshooting\n\n## The tray icon is amber\n\nSee `the menu`.\n', title: 'Troubleshooting' }],
  ]);
  const g = screenGuides(docs);
  assert.equal(g.overview.about, '<p>The state.</p>');
  assert.deepEqual(g.overview.sections.map((s) => [s.doc, s.titleHtml, s.html]), [['troubleshooting', 'The tray icon is amber', '<p>See <code>the menu</code>.</p>']]);
  assert.equal(g.phone.about, null);
});

test('a heading inside a code block is not one', () => {
  const md = '# A\n\n## One\n\n```markdown\n## Not one\n```\n\nText.\n\n````markdown\n```\n## Nor this\n```\n````\n\n## Two\n';
  assert.deepEqual(mdHeadings(md).map((h) => h.text), ['A', 'One', 'Two']);
  assert.match(mdSection(md, 'One')!, /Nor this\n```\n````$/);
});

test("every screen's guide is in the real docs: its line in the settings guide and each of its sections", async () => {
  const dir = path.join(import.meta.dirname, '..', 'docs');
  const docs = new Map<string, { md: string; title: string }>();
  for (const name of HELP_DOCS) {
    const md = await fs.readFile(path.join(dir, `${name}.md`), 'utf8');
    docs.set(name, { md, title: docTitle(md, name) });
  }
  for (const [screen, g] of Object.entries(SCREEN_GUIDES)) {
    if (g.label) assert.ok(screenLine(docs.get('settings')!.md, g.label), `settings.md lists "${g.label}" (${screen})`);
    for (const [doc, heading] of g.sections) assert.ok(mdSection(docs.get(doc)!.md, heading), `${doc}.md has "${heading}" (${screen})`);
  }
});

test('the guides in Portuguese have the same headings, lists, tables, examples and links, so each screen shows its own', async () => {
  const dir = path.join(import.meta.dirname, '..', 'docs');
  const read = async (folder: string) => new Map(await Promise.all(HELP_DOCS.map(async (name) => {
    const md = (await fs.readFile(path.join(folder, `${name}.md`), 'utf8')).replace(/\r\n/g, '\n');
    return [name, { md, title: docTitle(md, name) }] as const;
  })));
  const [en, pt] = [await read(dir), await read(path.join(dir, 'pt'))];
  // A link to a section of a guide has that language's heading: only the guide is compared.
  const shape = (md: string) => ({
    headings: mdHeadings(md).map((h) => h.level),
    fences: md.match(/^ *`{3,}/gm)?.length ?? 0,
    rows: md.match(/^\|/gm)?.length ?? 0,
    items: md.match(/^ *(?:-|\d+\.) /gm)?.length ?? 0,
    links: [...md.matchAll(/\]\(([^)\s]+)\)/g)].map((m) => m[1].replace(/#.*/, '').replace(/^\.\.\//, '')).sort(),
  });
  for (const name of HELP_DOCS) assert.deepEqual(shape(pt.get(name)!.md), shape(en.get(name)!.md), name);
  assert.equal(screenLabels(pt.get('settings')!.md, 'Os ecrãs').length, screenLabels(en.get('settings')!.md).length);
  const [a, b] = [screenGuides(en), screenGuides(en, pt)];
  for (const [screen, g] of Object.entries(b)) {
    if (SCREEN_GUIDES[screen].label) assert.ok(g.about && g.about !== a[screen].about, screen);
    else assert.equal(g.about, null, screen);
    assert.equal(g.sections.length, SCREEN_GUIDES[screen].sections.length, screen);
    for (const [i, s] of g.sections.entries()) {
      assert.notEqual(s.html, a[screen].sections[i].html, `${screen}: ${s.titleHtml}`);
    }
  }
  assert.match(b.calendars.about!, /^<p>Todos os calendários/);
});
