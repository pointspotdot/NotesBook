// SPDX-License-Identifier: GPL-3.0-or-later
// Fixing what the vault check finds: each fix, the "only adds" rule, the backup, the refusal when a file
// changed since the preview, and never .obsidian.

import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { type Config, validateConfig } from '../src/config.ts';

import { applyFixes, previewFixes } from '../src/settings/fixes.ts';
import { checkVault } from '../src/settings/vaultCheck.ts';
import { type NoteReq, analyse, applyInsertions, mediaBase, noteRequirements, plannedInsertions } from '../src/settings/vaultRequirements.ts';
import { texts } from '../src/i18n.ts';
import { PT_SETTINGS, PT_SLEEP_HABIT } from './helpers.ts';

let dir: string;
let vault: string;
let backups: string;
let config: Config;

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-os-test-'));
  vault = path.join(dir, 'NotesBook');
  backups = path.join(dir, 'backups');
  await fs.mkdir(path.join(vault, '.obsidian'), { recursive: true });
  config = validateConfig({
    vaultPath: vault,
    oauth: { clientId: 'x', clientSecret: 'y' },
    accounts: [{ key: 'personal', calendars: [] }],
    taskLists: [{ key: 'casa', account: 'personal', listId: 'L1', note: 'Casa' }],
    ...PT_SETTINGS(),
  }).config!;
});
afterEach(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

const req = (id: string): NoteReq => noteRequirements(config).find((r) => r.id === id)!;
const write = async (rel: string, text: string) => {
  await fs.mkdir(path.dirname(path.join(vault, rel)), { recursive: true });
  await fs.writeFile(path.join(vault, rel), text);
};
const read = (rel: string) => fs.readFile(path.join(vault, rel), 'utf8');
/** Fixes everything fixable in one note, as "Fix all" would. */
const fixAll = (id: string, text: string | null) =>
  plannedInsertions(req(id), text, { create: true, properties: true, sections: req(id).sections.map((s) => s.name) });

/** The "only adds" rule: every line of the old text is in the new one, in order and unchanged. */
function onlyAdded(before: string, after: string) {
  const a = before.split('\n');
  const b = after.split('\n');
  let j = 0;
  for (const line of a) {
    while (j < b.length && b[j] !== line) j++;
    assert.ok(j < b.length, `line ${JSON.stringify(line)} is missing or changed`);
    j++;
  }
  assert.ok(after.length > before.length);
}

const DAILY = '80 🧩 Templates/Diário.md';
const EVENT = '80 🧩 Templates/Evento do calendário.md';
const HABITS = '50 📔 Diário/📉 Hábitos.md';
const MIRROR = '05 ✅ Tarefas/Casa.md';

// --- Each fix ------------------------------------------------------------------------------------------

test('Diário template: missing properties are added at the end of the properties, with their defaults', () => {
  const text = '---\nler: false\ntreino: true\n# a comment\npassos: 0\n---\n%% vault-sync:start agenda %%\n%% vault-sync:end agenda %%\n\n## O que fiz\n';
  const out = applyInsertions(text, fixAll('daily-template', text)!);
  assert.equal(out, '---\nler: false\ntreino: true\n# a comment\npassos: 0\nagua: \nnivel_atividade: \nhumor: \nmaking: []\n---\n%% vault-sync:start agenda %%\n%% vault-sync:end agenda %%\n\n## O que fiz\n');
});

test('Diário template: missing agenda markers are added right after the properties', () => {
  const text = '---\nler: false\nagua: 0\ntreino: false\npassos: 0\nnivel_atividade: 0\nhumor: \nmaking: []\n---\n## O que fiz\nescrevi aqui\n';
  const out = applyInsertions(text, fixAll('daily-template', text)!);
  assert.equal(out, text.replace('---\n## O que fiz', '---\n%% vault-sync:start agenda %%\n%% vault-sync:end agenda %%\n## O que fiz'));
});

test('event template: markers with the "## Notas" heading after them, unless the note already has that heading', () => {
  const props = '---\ndata: \nhora: \nlocal: \ncalendario: \nevento_id: \nestado_evento: \n---\n';
  let out = applyInsertions(props, fixAll('event-template', props)!);
  assert.equal(out, props + '%% vault-sync:start evento %%\n%% vault-sync:end evento %%\n\n## Notas\n');
  const withNotas = props + '## Notas\nas minhas notas\n';
  out = applyInsertions(withNotas, fixAll('event-template', withNotas)!);
  assert.equal(out, props + '%% vault-sync:start evento %%\n%% vault-sync:end evento %%\n## Notas\nas minhas notas\n');
});

test('habits note: a missing goal is added with the settings value; a wrong one is left alone', () => {
  const text = '---\nobjetivo_ativo: muitos\ncssclasses: wide\n---\n# 📉 Hábitos\n\nheatmaps…\n';
  const out = applyInsertions(text, fixAll('habits-note', text)!);
  assert.equal(out, text.replace('cssclasses: wide\n---', 'cssclasses: wide\nobjetivo_power: 8400\n---'));
});

test('a note without properties gets a properties block at the very top', () => {
  const text = '# 📉 Hábitos\n\ntexto\n';
  assert.equal(applyInsertions(text, fixAll('habits-note', text)!), '---\nobjetivo_ativo: 6100\nobjetivo_power: 8400\n---\n' + text);
  const noProps = 'texto meu\n';
  assert.equal(
    applyInsertions(noProps, fixAll('daily-template', noProps)!),
    '---\nler: false\nagua: \ntreino: false\npassos: \nnivel_atividade: \nhumor: \nmaking: []\n---\n%% vault-sync:start agenda %%\n%% vault-sync:end agenda %%\ntexto meu\n',
  );
});

test('mirror note: missing markers at the end, with "## De outras notas" only if it isn\'t there', () => {
  const text = '# ✅ Casa\n\nnotas minhas';
  assert.equal(
    applyInsertions(text, fixAll('mirror:casa', text)!),
    '# ✅ Casa\n\nnotas minhas\n\n%% vault-sync:start tarefas %%\n%% vault-sync:end tarefas %%\n\n## De outras notas\n%% vault-sync:start outras %%\n%% vault-sync:end outras %%\n',
  );
  const withHeading = '%% vault-sync:start tarefas %%\n%% vault-sync:end tarefas %%\n\n## De outras notas\n';
  assert.equal(
    applyInsertions(withHeading, fixAll('mirror:casa', withHeading)!),
    withHeading + '%% vault-sync:start outras %%\n%% vault-sync:end outras %%\n',
  );
});

test('a missing note is created from its requirement', () => {
  assert.equal(applyInsertions('', fixAll('event-template', null)!), req('event-template').create);
  assert.equal(fixAll('mirror:casa', null), null, 'mirror notes are created by the service, not by a fix');
});

// --- The "only adds" rule, on awkward notes --------------------------------------------------------------

test('only adds: Windows line endings, odd spacing, content everywhere, nothing reordered', () => {
  const notes: [string, string][] = [
    ['daily-template', '---\r\nler: false\r\naliases: [a, b]\r\n---\r\n## O que fiz\r\n\r\n- [ ] x #gtask/casa\r\n'],
    ['daily-template', '---\nhumor: "[[Calma]]"\nler:   true\n---\n\n\n%% comentário %%\nfim sem quebra de linha'],
    ['event-template', '---\nevento_id: abc\n---\n%% vault-sync:start evento %%\n%% vault-sync:end evento %%\n'],
    ['habits-note', '---\nobjetivo_power: 9000\n---\n```heatmap-tracker\nproperty: ler\n```\n'],
    ['mirror:casa', '%% vault-sync:start tarefas %%\n- [ ] Comprar %%t1%%\n%% vault-sync:end tarefas %%'],
  ];
  for (const [id, text] of notes) {
    const ins = fixAll(id, text)!;
    assert.ok(ins, id);
    const out = applyInsertions(text, ins);
    onlyAdded(text.replace(/\r\n/g, '\n'), out.replace(/\r\n/g, '\n'));
    // And literally: taking the inserted text back out gives the original, byte for byte.
    let back = '';
    let from = 0;
    let shift = 0;
    for (const x of ins.map((x, i) => ({ ...x, i })).sort((a, b) => a.at - b.at || a.i - b.i)) {
      back += out.slice(from, x.at + shift);
      shift += x.text.length;
      from = x.at + shift;
    }
    back += out.slice(from);
    assert.equal(back, text, id);
    if (text.includes('\r\n')) assert.ok(!/[^\r]\n/.test(out), 'Windows line endings kept for the added lines');
    // A second fix finds nothing left to do.
    assert.equal(fixAll(id, out), null, `${id}: nothing left`);
  }
});

test('not fixable safely: an unclosed properties block, or broken markers', () => {
  const unclosed = '---\nler: false\n## O que fiz\n';
  assert.equal(analyse(req('daily-template'), unclosed).frontmatterUnclosed, true);
  assert.equal(fixAll('daily-template', unclosed), null);
  const broken = '---\nler: false\nagua: 0\ntreino: false\npassos: 0\nnivel_atividade: 0\nhumor: \nmaking: []\n---\n%% vault-sync:start agenda %%\nsem fim\n';
  assert.deepEqual(analyse(req('daily-template'), broken).brokenSections, ['agenda']);
  assert.equal(fixAll('daily-template', broken), null, 'markers are not added next to broken ones');
});

// --- Preview, apply, backup, refusal ------------------------------------------------------------------------

test('preview, then apply: exactly what was previewed, with a backup of each file', async () => {
  const before = '---\nler: false\n---\n%% vault-sync:start agenda %%\n%% vault-sync:end agenda %%\n## O que fiz\n';
  await write(DAILY, before);
  const ids = ['daily-template|properties', 'event-template|create'];
  const preview = await previewFixes(config, ids);
  assert.deepEqual(preview.map((p) => [p.path, p.action]), [[DAILY, 'add'], [EVENT, 'create']]);
  assert.deepEqual(preview[0].changes, [{ line: 3, before: 'ler: false', added: ['agua: ', 'treino: false', 'passos: ', 'nivel_atividade: ', 'humor: ', 'making: []'], after: '---' }]);
  const versions = Object.fromEntries(preview.map((p) => [p.path, p.version]));

  const r = await applyFixes(config, ids, versions, backups, new Date('2026-12-01T22:00:00Z'));
  assert.equal(r.ok, true);
  assert.ok(r.ok && r.backupDir);
  assert.equal(await read(DAILY), before.replace('ler: false\n', 'ler: false\nagua: \ntreino: false\npassos: \nnivel_atividade: \nhumor: \nmaking: []\n'));
  assert.equal(await read(EVENT), req('event-template').create);
  // The backup: the file as it was, outside the vault; nothing to back up for a new note.
  assert.equal(await fs.readFile(path.join(backups, '2026-12-01T22-00-00-000Z', ...DAILY.split('/')), 'utf8'), before);
  await assert.rejects(fs.stat(path.join(backups, '2026-12-01T22-00-00-000Z', ...EVENT.split('/'))));
});

// --- Habits: their properties, the habits note's thresholds and heatmaps, a broken property name ---------------

test('the habits decide the daily properties and the habits note: adding sono needs sono, sono_manual, sono_nivel and its thresholds', () => {
  config = { ...config, habits: [...config.habits, PT_SLEEP_HABIT] };
  const daily = '---\nler: false\nagua: \ntreino: false\npassos: \nnivel_atividade: \nhumor: \nmaking: []\n---\n%% vault-sync:start agenda %%\n%% vault-sync:end agenda %%\n';
  assert.deepEqual(analyse(req('daily-template'), daily).missingProperties.map((p) => p.key), ['sono', 'sono_manual', 'sono_nivel']);
  const habits = '---\nobjetivo_ativo: 6100\nobjetivo_power: 8400\n---\n';
  assert.deepEqual(analyse(req('habits-note'), habits).missingProperties, [{ key: 'sono_pouco', value: '6' }, { key: 'sono_bom', value: '7' }]);
});

test('heatmaps: one per habit (its level when it has levels, one colour step each), added at the end; text habits have none', () => {
  config = { ...config, habits: [...config.habits, PT_SLEEP_HABIT] };
  // The owner's note: ler, agua, treino and nivel_atividade already have theirs (quoted or not); humor is text.
  const text = '---\nobjetivo_ativo: 6100\n---\n## 📖 Ler\n```heatmap-tracker\nproperty: ler\npath: "50 📔 Diário"\n```\n\n## 💧 Água\n```heatmap-tracker\nproperty: "agua"\n```\n```heatmap-tracker\nproperty: treino\n```\n```heatmap-tracker\nproperty: nivel_atividade\n```\n\n%% Precisa dos plugins. %%';
  assert.deepEqual(analyse(req('habits-note'), text).missingBlocks.map((b) => b.property), ['sono_nivel']);
  const out = applyInsertions(text, plannedInsertions(req('habits-note'), text, { blocks: true })!);
  onlyAdded(text, out);
  assert.equal(out, text + '\n\n## Sono\n```heatmap-tracker\nproperty: sono_nivel\npath: "50 📔 Diário"\nintensityConfig:\n  scaleStart: 1\n  scaleEnd: 2\n  excludeFalsy: true\n```\n');
  assert.deepEqual(analyse(req('habits-note'), out).missingBlocks, []);
  // A new habits note has them all.
  assert.deepEqual(analyse(req('habits-note'), req('habits-note').create!).missingBlocks, []);
});

test('a property name with a colon in it ("objetivo_power:") is renamed in the template and the daily notes, value kept', async () => {
  const broken = '---\nler: false\nobjetivo_ativo: "6100"\n"objetivo_power:": "8400"\nnivel_atividade:\n---\n%% vault-sync:start agenda %%\n%% vault-sync:end agenda %%\n';
  const day = '50 📔 Diário/2026/12/2026-12-01.md';
  await write(DAILY, broken);
  await write(day, broken.replace('ler: false', 'ler: true'));
  // Already has the right name too: left alone (nothing to rename into).
  await write('50 📔 Diário/2026/12/2026-12-02.md', '---\nobjetivo_power: 8400\n"objetivo_power:": "8400"\n---\n');
  const item = (await checkVault(config)).find((i) => i.fix === 'broken-keys|rename')!;
  assert.match(item.detail!, /"objetivo_power:" in 80 🧩 Templates\/Diário\.md, 50 📔 Diário\/2026\/12\/2026-12-01\.md: /);
  const preview = await previewFixes(config, ['broken-keys|rename']);
  assert.deepEqual(preview.map((p) => p.path), [DAILY, day]);
  assert.deepEqual(preview[0].changes, [{ line: 4, before: 'objetivo_ativo: "6100"', removed: ['"objetivo_power:": "8400"'], added: ['objetivo_power: "8400"'], after: 'nivel_atividade:' }]);
  const r = await applyFixes(config, ['broken-keys|rename'], Object.fromEntries(preview.map((p) => [p.path, p.version])), backups);
  assert.equal(r.ok, true);
  assert.equal(await read(DAILY), broken.replace('"objetivo_power:": "8400"', 'objetivo_power: "8400"'));
  assert.equal(await read(day), broken.replace('ler: false', 'ler: true').replace('"objetivo_power:"', 'objetivo_power'));
  assert.ok(!(await checkVault(config)).some((i) => i.fix === 'broken-keys|rename'));
});

test('kits from the old templates: "Where I stopped" becomes "Where I left off"; the Kit template gets its status', async () => {
  // The Kit and Entry templates as the Fix used to make them, and a kit and an entry made from them (CRLF, as on Windows).
  const oldKit = '---\ntype: kit\nsystem: \nsource: \n---\n# {{title}}\n\n## Where I stopped\nCurrent: \nNext: \n\n## My notes\n';
  const oldEntry = '---\nkit: \ndate: {{date}}\n---\n# {{title}}\n\n## What happened\n\n## Where I stopped\nNext: \n';
  const kit = 'Jogos/Lantern Keep/Lantern Keep.md';
  const entry = 'Jogos/Lantern Keep/Sessions/2026-12-06 First night.md';
  await write('80 🧩 Templates/Kit.md', oldKit);
  await write('80 🧩 Templates/Entry.md', oldEntry);
  await write(kit, oldKit.replace('{{title}}', 'Lantern Keep').replace('Current: ', 'Current: page 12').replace(/\n/g, '\r\n'));
  await write(entry, oldEntry.replace('kit: ', 'kit: "[[Lantern Keep]]"'));
  // Not a kit: its "Where I stopped" is left alone.
  await write('Notas/Leitura.md', '# Leitura\n\n## Where I stopped\nCap. 3\n');

  const item = (await checkVault(config)).find((i) => i.fix === 'kits|update')!;
  assert.ok(item, 'the vault check shows it');
  const preview = await previewFixes(config, ['kits|update']);
  assert.deepEqual(preview.map((p) => p.path).sort(), ['80 🧩 Templates/Entry.md', '80 🧩 Templates/Kit.md', entry, kit].sort());
  const r = await applyFixes(config, ['kits|update'], Object.fromEntries(preview.map((p) => [p.path, p.version])), backups);
  assert.equal(r.ok, true);

  // The settings are in Portuguese: the Kit template's status is "em curso". A kit's own status is left to you.
  assert.equal(await read('80 🧩 Templates/Kit.md'), oldKit.replace('source: \n', 'source: \nstatus: em curso\n').replace('Where I stopped', 'Where I left off'));
  assert.equal(await read('80 🧩 Templates/Entry.md'), oldEntry.replace('Where I stopped', 'Where I left off'));
  assert.equal(await read(kit), oldKit.replace('{{title}}', 'Lantern Keep').replace('Current: ', 'Current: page 12').replace('Where I stopped', 'Where I left off').replace(/\n/g, '\r\n'));
  assert.equal(await read('Notas/Leitura.md'), '# Leitura\n\n## Where I stopped\nCap. 3\n');
  assert.ok(!(await checkVault(config)).some((i) => i.fix === 'kits|update'));
});

test('projects from before the updates log: an empty Updates section after "Where I left off", or at the end', async () => {
  const HINT = '%% - AAAA-MM-DD · o que fizeste: a mais recente em cima %%';
  // The Project template as the Fix used to make it (Portuguese, as the settings are).
  const oldTemplate = '---\ncategory: \nstatus: em curso\n---\n# {{title}}\n\n## Onde parei\nPasso: \n\n## Notas\n';
  await write('80 🧩 Templates/Project.md', oldTemplate);
  // A project with its left-off section (CRLF, as on Windows), one without, one already with a log, one paused.
  const scarf = '---\nstatus: em curso\n---\n# Scarf\n\n## Onde parei\nCarreira 40\n\n## Notas\nLã merino\n';
  await write('Projetos/Scarf.md', scarf.replace(/\n/g, '\r\n'));
  await write('Projetos/Mug.md', '---\nstatus: in progress\n---\nGlaze it');
  await write('Projetos/Hat.md', '---\nstatus: em curso\n---\n## Updates\n- 2026-12-01 · Cast on\n');
  await write('Projetos/Old.md', '---\nstatus: acabado\n---\n# Old\n');

  const item = (await checkVault(config)).find((i) => i.fix === 'projects|updates')!;
  assert.equal(item?.status, 'info', 'optional');
  const preview = await previewFixes(config, ['projects|updates']);
  assert.deepEqual(preview.map((p) => p.path).sort(), ['80 🧩 Templates/Project.md', 'Projetos/Mug.md', 'Projetos/Scarf.md']);
  const r = await applyFixes(config, ['projects|updates'], Object.fromEntries(preview.map((p) => [p.path, p.version])), backups);
  assert.equal(r.ok, true);

  assert.equal(await read('80 🧩 Templates/Project.md'), oldTemplate.replace('## Notas', `## Atualizações\n${HINT}\n\n## Notas`));
  assert.equal(await read('Projetos/Scarf.md'), scarf.replace('## Notas', `## Atualizações\n${HINT}\n\n## Notas`).replace(/\n/g, '\r\n'));
  assert.equal(await read('Projetos/Mug.md'), `---\nstatus: in progress\n---\nGlaze it\n\n## Atualizações\n${HINT}\n`);
  assert.equal(await read('Projetos/Old.md'), '---\nstatus: acabado\n---\n# Old\n');
  assert.ok(!(await checkVault(config)).some((i) => i.fix === 'projects|updates'));
});

test('refused if a file changed since the preview: nothing is changed, nothing is backed up', async () => {
  await write(HABITS, '---\nobjetivo_ativo: 6100\n---\n');
  const preview = await previewFixes(config, ['habits-note|properties', 'event-template|create']);
  const versions = Object.fromEntries(preview.map((p) => [p.path, p.version]));
  await write(HABITS, '---\nobjetivo_ativo: 7000\n---\n'); // edited in Obsidian meanwhile
  const r = await applyFixes(config, ['habits-note|properties', 'event-template|create'], versions, backups);
  assert.deepEqual(r, { ok: false, changed: [HABITS] });
  assert.equal(await read(HABITS), '---\nobjetivo_ativo: 7000\n---\n');
  await assert.rejects(fs.stat(path.join(vault, ...EVENT.split('/'))), 'the other fix was not applied either');
  await assert.rejects(fs.stat(backups));
});

test('refused if a note to be created appeared meanwhile, or if what is fixed differs from the preview', async () => {
  const preview = await previewFixes(config, ['event-template|create']);
  await write(EVENT, 'feito à mão\n');
  const r = await applyFixes(config, ['event-template|create'], { [EVENT]: preview[0].version }, backups);
  assert.equal(r.ok, false);
  assert.equal(await read(EVENT), 'feito à mão\n');
  // Applying with no preview at all, or for other files than previewed, is refused.
  assert.equal((await applyFixes(config, ['habits-note|create'], {}, backups)).ok, false);
});

test('never anything in .obsidian (or any hidden folder)', async () => {
  const evil = { ...config, vault: { ...config.vault, habitsNote: '.obsidian/plugins/remotely-save/data.json.md' } };
  await assert.rejects(previewFixes(evil, ['habits-note|create']), /Refusing to touch/);
  await assert.rejects(applyFixes(evil, ['habits-note|create'], { '.obsidian/plugins/remotely-save/data.json.md': 'missing' }, backups), /Refusing to touch/);
  assert.deepEqual(await fs.readdir(path.join(vault, '.obsidian')), []);
});

// --- The standard path ---------------------------------------------------------------------------------------

test('the vault check offers Fix for what it can fix, and after Fix all there is nothing left', async () => {
  await write(DAILY, '---\nler: false\n---\n');
  await write(HABITS, '# Hábitos\n');
  await write(MIRROR, 'sem marcadores\n');
  await fs.mkdir(path.join(vault, config.vault.inboxFolder), { recursive: true }); // a set-up vault has its inbox
  // Monthly notes off: their templates are the vault's own, never made by a fix (see the vault check tests).
  config = { ...config, vault: { ...config.vault, monthlyNotes: [], trainingLog: { ...config.vault.trainingLog, template: '' } } };
  const fixes = (await checkVault(config)).filter((i) => i.fix).map((i) => i.fix!);
  assert.deepEqual(fixes.sort(), [
    'daily-template|properties',
    'daily-template|section:agenda',
    'entry-template|create',
    'event-template|create',
    'habits-note|blocks',
    'habits-note|properties',
    'home-note|create',
    'kit-template|create',
    'liveplay-template|create',
    'mirror:casa|section:outras',
    'mirror:casa|section:tarefas',
    'project-template|create',
  ]);
  const preview = await previewFixes(config, fixes);
  const r = await applyFixes(config, fixes, Object.fromEntries(preview.map((p) => [p.path, p.version])), backups);
  assert.equal(r.ok, true);
  const after = await checkVault(config);
  assert.deepEqual(after.filter((i) => i.fix), []);
  assert.deepEqual(after.filter((i) => i.group === 'Notes and folders' && i.status === 'warn'), []);
});

test('the media gallery: an ℹ️ with Fix, which makes the .base file next to the hub; then all is well', async () => {
  config = { ...config, vault: { ...config.vault, mediaFolder: 'Media', mediaHub: 'Media/Media.md', mediaTemplate: `${config.vault.templatesFolder}/Media.md` } };
  const item = (await checkVault(config)).find((i) => i.title.startsWith('Media gallery'))!;
  assert.equal(item.status, 'info');
  assert.equal(item.fix, 'media-base|create');
  assert.match(item.detail!, /!\[\[Media\.base\]\]/);
  const preview = await previewFixes(config, [item.fix!]);
  assert.deepEqual(preview.map((p) => p.path), ['Media/Media.base']);
  assert.equal((await applyFixes(config, [item.fix!], { 'Media/Media.base': preview[0].version }, backups)).ok, true);
  assert.equal(await fs.readFile(path.join(vault, 'Media', 'Media.base'), 'utf8'), mediaBase(config.vault, texts(config.language)));
  const gallery = async () => (await checkVault(config)).filter((i) => i.title.startsWith('Media gallery'));
  assert.deepEqual((await gallery()).map((i) => i.status), ['ok', 'ok']);

  // One from before the views for what is recent and for each type, saved by Obsidian and with a view of one's own: they're added after it.
  const file = path.join(vault, 'Media', 'Media.base');
  const whole = await fs.readFile(file, 'utf8');
  const old = `${whole.slice(0, whole.indexOf('  - type: cards\n    name: "🕒')).replace(/name: "(.*)"/g, 'name: $1')}  - type: table\n    name: Mine\n`;
  await fs.writeFile(file, old);
  const views = (await gallery()).find((i) => i.fix)!;
  assert.equal(views.status, 'info');
  const seen = await previewFixes(config, [views.fix!]);
  assert.equal((await applyFixes(config, [views.fix!], { 'Media/Media.base': seen[0].version }, backups)).ok, true);
  const now = await fs.readFile(file, 'utf8');
  assert.ok(now.startsWith(old));
  assert.equal(now.match(/^ {2}- type: cards$/gm)!.length, 4 + 9);
  assert.ok((await gallery()).every((i) => i.status === 'ok'));
  // A file whose views aren't its last part is left alone.
  await fs.writeFile(file, `${old}formulas:\n  x: 1\n`);
  assert.ok((await gallery()).every((i) => !i.fix));
});
