// SPDX-License-Identifier: GPL-3.0-or-later
// Monthly notes, and filling templates the way Obsidian's Templates plugin does.

import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { type Config, validateConfig } from '../src/config.ts';
import type { Log } from '../src/log.ts';
import { createMonthlyNotes } from '../src/monthlyNotes.ts';
import type { RefreshContext } from '../src/sync.ts';
import { VaultIO } from '../src/vault/io.ts';
import { fillTemplate, formatMoment } from '../src/vault/templates.ts';
import { PT_SETTINGS } from './helpers.ts';

const HEALTH = '40 💪 Saúde/Mensal';
const TRAINING = '40 💪 Saúde/Treino/Diário';
const T = '80 🧩 Templates';

let vault: string;
let config: Config;
let logged: string[];
const log: Log = { info: (m) => logged.push(m), warn: (m) => logged.push(m) };

beforeEach(async () => {
  vault = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-os-month-'));
  for (const d of [HEALTH, TRAINING, T, '.obsidian']) await fs.mkdir(path.join(vault, d), { recursive: true });
  await fs.writeFile(path.join(vault, T, 'Saúde mensal.md'), '# Saúde {{title}}\n\nMês: {{date:MMMM YYYY}} · de {{date}}\n');
  await fs.writeFile(path.join(vault, T, 'Treinos do mês.md'), '# Treinos {{title}}\n');
  config = validateConfig({ vaultPath: vault, oauth: { clientId: 'x', clientSecret: 'y' }, accounts: [{ key: 'personal', calendars: [] }], ...PT_SETTINGS() }).config!;
  logged = [];
});
afterEach(async () => {
  await fs.rm(vault, { recursive: true, force: true });
});

async function run(now: Date, dryRun = false): Promise<{ warnings: string[]; printed: string[] }> {
  const printed: string[] = [];
  const io = new VaultIO(dryRun, (m) => printed.push(m));
  const warnings: string[] = [];
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  await createMonthlyNotes({ config, io, log, now } as RefreshContext, day, warnings);
  return { warnings, printed };
}
const read = (rel: string) => fs.readFile(path.join(vault, rel), 'utf8');
const exists = (rel: string) => fs.access(path.join(vault, rel)).then(() => true, () => false);

test('on the first refresh of the month, both notes are made from their templates, placeholders filled', async () => {
  const { warnings } = await run(new Date(2027, 0, 1, 0, 7));
  assert.deepEqual(warnings, []);
  assert.equal(await read(`${HEALTH}/2027-01 Saúde.md`), '# Saúde 2027-01 Saúde\n\nMês: January 2027 · de 2027-01-01\n');
  assert.equal(await read(`${TRAINING}/2027-01 Treinos.md`), '# Treinos 2027-01 Treinos\n');
});

test("later in the month, a missing note is made with the month's first day as its date", async () => {
  await run(new Date(2026, 11, 2, 13, 0));
  assert.match(await read(`${HEALTH}/2026-12 Saúde.md`), /Mês: December 2026 · de 2026-12-01\n$/);
});

test('a note that exists is never touched, and past months are never made', async () => {
  await fs.writeFile(path.join(vault, TRAINING, '2026-12 Treinos.md'), 'os meus treinos');
  await run(new Date(2026, 11, 2, 13, 0));
  assert.equal(await read(`${TRAINING}/2026-12 Treinos.md`), 'os meus treinos');
  assert.equal(await exists(`${TRAINING}/2026-11 Treinos.md`), false);
  // A second refresh changes nothing.
  const before = await read(`${HEALTH}/2026-12 Saúde.md`);
  await fs.writeFile(path.join(vault, HEALTH, '2026-12 Saúde.md'), before + 'escrito por mim\n');
  await run(new Date(2026, 11, 2, 13, 5));
  assert.equal(await read(`${HEALTH}/2026-12 Saúde.md`), before + 'escrito por mim\n');
});

test('an empty note (Obsidian made it from a link before NotesBook did) is filled from its template', async () => {
  await fs.writeFile(path.join(vault, TRAINING, '2026-12 Treinos.md'), '');
  await fs.writeFile(path.join(vault, HEALTH, '2026-12 Saúde.md'), ' \n');
  await run(new Date(2026, 11, 17, 13, 0));
  assert.equal(await read(`${TRAINING}/2026-12 Treinos.md`), '# Treinos 2026-12 Treinos\n');
  assert.match(await read(`${HEALTH}/2026-12 Saúde.md`), /^# Saúde 2026-12 Saúde\n/);
  assert.ok(logged.includes(`Filled the empty note ${TRAINING}/2026-12 Treinos.md from the template`));
});

test('a missing template or folder: nothing made, nothing created, and the status line says why', async () => {
  await fs.rm(path.join(vault, T, 'Treinos do mês.md'));
  await fs.rm(path.join(vault, HEALTH), { recursive: true });
  const { warnings } = await run(new Date(2026, 11, 2, 13, 0));
  assert.deepEqual(warnings, [
    'pasta "40 💪 Saúde/Mensal" não encontrada; a nota "2026-12 Saúde" não foi criada',
    'modelo "80 🧩 Templates/Treinos do mês.md" não encontrado; a nota "2026-12 Treinos" não foi criada',
  ]);
  assert.equal(await exists(HEALTH), false, 'the folder is not created');
  assert.equal(await exists(`${TRAINING}/2026-12 Treinos.md`), false);
});

test('dry run: says what it would create, creates nothing', async () => {
  const { printed } = await run(new Date(2026, 11, 2, 13, 0), true);
  assert.ok(printed.some((p) => p.includes('2026-12 Saúde.md')), printed.join('\n'));
  assert.equal(await exists(`${HEALTH}/2026-12 Saúde.md`), false);
  assert.equal(await exists(`${TRAINING}/2026-12 Treinos.md`), false);
});

test('the notes and templates are vault roles; a training log without a template is not created', async () => {
  await fs.writeFile(path.join(vault, T, 'Mês.md'), '{{title}}');
  config = validateConfig({
    vaultPath: vault,
    oauth: { clientId: 'x', clientSecret: 'y' },
    accounts: [{ key: 'personal', calendars: [] }],
    vault: {
      monthlyNotes: [{ note: `${HEALTH}/Saúde YYYY-MM.md`, template: `${T}/Mês.md` }],
      trainingLog: { note: `${TRAINING}/YYYY-MM Treinos.md`, template: '' },
    },
  }).config!;
  await run(new Date(2026, 11, 2));
  assert.equal(await read(`${HEALTH}/Saúde 2026-12.md`), 'Saúde 2026-12');
  assert.equal(await exists(`${TRAINING}/2026-12 Treinos.md`), false);
});

test('monthly notes need YYYY-MM in the note path, inside the vault', () => {
  const base = { vaultPath: vault, oauth: { clientId: 'x', clientSecret: 'y' }, accounts: [{ key: 'p', calendars: [] }] };
  const errors = (v: object) => validateConfig({ ...base, vault: v }).errors.map((e) => e.field);
  assert.deepEqual(errors({ monthlyNotes: [{ note: 'Health/Health.md', template: 'T/x.md' }] }), ['vault.monthlyNotes[0].note']);
  assert.deepEqual(errors({ trainingLog: { note: 'C:\\x\\YYYY-MM.md', template: '' } }), ['vault.trainingLog.note']);
  assert.deepEqual(errors({ monthlyNotes: [{ note: 'H/YYYY-MM.md', template: '' }] }), ['vault.monthlyNotes[0].template']);
  assert.deepEqual(errors({ monthlyNotes: [], trainingLog: { note: 'H/YYYY-MM.md', template: '' } }), []);
});

// --- Placeholders ------------------------------------------------------------------------------------------

test('placeholders: {{title}}, {{date}}, {{time}} and their :FORMAT forms, as Obsidian fills them', () => {
  const now = new Date(2026, 11, 2, 9, 5, 7);
  const v = { title: '2027-01 Saúde', date: '2027-01-01', now };
  assert.equal(fillTemplate('# {{title}} · {{TITLE}}', v), '# 2027-01 Saúde · 2027-01 Saúde');
  assert.equal(fillTemplate('{{date}} {{time}}', v), '2027-01-01 09:05');
  assert.equal(fillTemplate('{{date:dddd, D MMMM YYYY}} | {{date:[Semana] WW}} | {{time:HH:mm:ss}}', v), 'Friday, 1 January 2027 | Semana 53 | 09:05:07');
  // The Templates plugin's own formats (templates.json), when set.
  assert.equal(fillTemplate('{{date}} {{time}}', { ...v, dateFormat: 'DD/MM/YYYY', timeFormat: 'h:mm a' }), '01/01/2027 9:05 am');
  assert.equal(fillTemplate('{{other}} {date}', v), '{{other}} {date}');
  // A title is used as is, "$" and all (in a replacement string, "$$", "$&" and "$`" would be patterns).
  assert.equal(fillTemplate('# {{title}}', { ...v, title: 'Pay $$5, $& and $` too' }), '# Pay $$5, $& and $` too');
});

test('moment formats', () => {
  const d = new Date(2026, 11, 2, 21, 4, 9);
  assert.equal(formatMoment(d, 'YYYY-MM-DD HH:mm:ss'), '2026-12-02 21:04:09');
  assert.equal(formatMoment(d, 'YY M D Do ddd dd d E Q'), '26 12 2 2nd Wed We 3 3 4');
  assert.equal(formatMoment(d, 'MMM MMMM dddd DDD DDDD'), 'Dec December Wednesday 336 336');
  assert.equal(formatMoment(d, 'hh h A a'), '09 9 PM pm');
  assert.equal(formatMoment(d, 'W WW GGGG w ww gggg'), '49 49 2026 49 49 2026');
  assert.equal(formatMoment(new Date(2027, 0, 1), 'W GGGG w gggg'), '53 2026 1 2027');
  assert.equal(formatMoment(d, '[YYYY] YYYY'), 'YYYY 2026');
  assert.equal(formatMoment(new Date(2026, 0, 11), 'Do Do'), '11th 11th');
});
