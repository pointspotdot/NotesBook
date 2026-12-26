// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { combine, DEFAULT_HABITS, dailyProperties, type HabitDef, type HabitSource, type HabitValue, habitDay, habitsNoteProperties, isDone, levelOf, parseValue, readThresholds, validateHabits } from '../src/habits.ts';
import { parseDataFile, parsePhoneLog } from '../src/vault/phoneLog.ts';
import { PT_SLEEP_HABIT, ptHabits } from './helpers.ts';

const pt = ptHabits();
const passos = pt.find((h) => h.property === 'passos')!;
const goals = new Map([['objetivo_ativo', 6100], ['objetivo_power', 8400]]);
const habitsNote = (active: string, power: string) => `---\nobjetivo_ativo: ${active}\nobjetivo_power: ${power}\n---\n# Hábitos\n`;
const note = (props: Record<string, string>) => `---\n${Object.entries(props).map(([k, v]) => `${k}: ${v}`).join('\n')}\n---\n# Dia\n`;
const DAILY = note({ ler: 'false', agua: '0', treino: 'false', passos: '"0"', nivel_atividade: '0', humor: '' });

/** A source reader from plain values: phone data by type, and whether the training log has the day. */
const reader = (phone: Partial<Record<string, HabitValue>>, inTrainingLog = false) => (s: Exclude<HabitSource, { kind: 'manual' }>) =>
  s.kind === 'vault' ? inTrainingLog : s.kind === 'media' || s.kind === 'making' || s.kind === 'task' ? undefined : phone[`${s.dataType}:${s.summary}`];

// --- The Portuguese example habits ----------------------------------------

test('steps levels: the same boundaries as nivel_atividade always had', () => {
  for (const [steps, level] of [[0, 0], [6099, 0], [6100, 1], [8399, 1], [8400, 2], [30000, 2]]) {
    assert.equal(levelOf(passos, steps, goals), level, String(steps));
  }
});

test('a workout with low steps: treino true, activity level 0', () => {
  const r = habitDay(pt, DAILY, '2026-12-02', reader({ 'steps:total': 2000, 'exercise:exists': true }), goals);
  assert.deepEqual(r.values, { treino: 'true', passos: '2000', nivel_atividade: '0' });
});

test('many steps without a workout: treino stays false', () => {
  const r = habitDay(pt, DAILY, '2026-12-02', reader({ 'steps:total': 12000, 'exercise:exists': false }), goals);
  assert.deepEqual(r.values, { treino: 'false', passos: '12000', nivel_atividade: '2' });
});

test('a workout in my own training log counts for treino', () => {
  assert.deepEqual(habitDay(pt, DAILY, '2026-12-02', reader({ 'exercise:exists': false }, true), goals).values, { treino: 'true' });
});

test('without steps for the day, passos and nivel_atividade are not set', () => {
  assert.deepEqual(habitDay(pt, DAILY, '2026-12-02', reader({ 'exercise:exists': true }), goals).values, { treino: 'true' });
  assert.deepEqual(habitDay(pt, DAILY, '2026-12-02', reader({ 'exercise:exists': false }), goals).values, { treino: 'false' });
});

test('manual-only habits (ler, agua, humor) are never touched', () => {
  const mine = note({ ler: 'true', agua: '1.5', humor: 'Calma', treino: 'false' });
  const r = habitDay(pt, mine, '2026-12-02', reader({ 'exercise:exists': false }), goals);
  assert.deepEqual(Object.keys(r.values), ['treino']);
});

// --- Targets and thresholds, from the habits note --------------------------------------------------------

test('thresholds set in the habits note override the defaults', () => {
  const r = readThresholds(pt, habitsNote('5000', '10000'), '📉 Hábitos.md');
  assert.deepEqual([...r.values], [['objetivo_ativo', 5000], ['objetivo_power', 10000]]);
  assert.deepEqual(r.warnings, []);
});

test('without the habits note, the defaults are used and one warning says so', () => {
  const r = readThresholds(pt, null, '📉 Hábitos.md');
  assert.deepEqual([...r.values], [['objetivo_ativo', 6100], ['objetivo_power', 8400]]);
  assert.equal(r.warnings.length, 1);
  assert.match(r.warnings[0], /Hábitos\.md não encontrado/);
});

test('a missing or invalid threshold uses its default, with a warning', () => {
  assert.deepEqual(readThresholds(pt, '---\nobjetivo_power: 9000\n---\n', '📉 Hábitos.md').warnings, ['objetivo_ativo em falta em 📉 Hábitos.md; a usar 6100']);
  for (const bad of ['muitos', '0', '-5', '']) {
    const r = readThresholds(pt, habitsNote(bad, '9000'), '📉 Hábitos.md');
    assert.equal(r.values.get('objetivo_ativo'), 6100, bad);
    assert.equal(r.values.get('objetivo_power'), 9000, bad);
    assert.equal(r.warnings.length, 1, bad);
    assert.match(r.warnings[0], /^objetivo_ativo /, bad);
  }
  // Decimals are fine (sleep hours, litres of water), with a comma too.
  assert.equal(readThresholds([PT_SLEEP_HABIT], '---\nsono_pouco: 5,5\nsono_bom: 7.5\n---\n', 'H').values.get('sono_pouco'), 5.5);
});

test('levels reached at or above a threshold must go up; otherwise both defaults', () => {
  const r = readThresholds(pt, habitsNote('9000', '8000'), '📉 Hábitos.md');
  assert.deepEqual([...r.values], [['objetivo_ativo', 6100], ['objetivo_power', 8400]]);
  assert.match(r.warnings.at(-1)!, /tem de ser menor/);
});

// --- Sleep: phone + manual, highest; levels; no data stays empty --------------------------------------------

const withSleep = [...pt, PT_SLEEP_HABIT];
const sleepLimits = new Map([...goals, ['sono_pouco', 6], ['sono_bom', 7]]);
const DAILY_SLEEP = note({ treino: 'false', passos: '0', nivel_atividade: '0', sono: '', sono_manual: '', sono_nivel: '' });

test('sleep from the phone, with its level', () => {
  const r = habitDay(withSleep, DAILY_SLEEP, '2026-12-05', reader({ 'sleep:duration': 7.42 }), sleepLimits);
  assert.equal(r.values.sono, '7.42');
  assert.equal(r.values.sono_nivel, '2', 'bom from 7');
  assert.equal(habitDay(withSleep, DAILY_SLEEP, 'd', reader({ 'sleep:duration': 5 }), sleepLimits).values.sono_nivel, '1', 'pouco below 6');
  assert.equal(habitDay(withSleep, DAILY_SLEEP, 'd', reader({ 'sleep:duration': 6.5 }), sleepLimits).values.sono_nivel, '0', 'between: no level');
});

test('a night with no data stays empty, not zero', () => {
  const r = habitDay(withSleep, DAILY_SLEEP, '2026-12-05', reader({}), sleepLimits);
  assert.equal(r.values.sono, undefined);
  assert.equal(r.values.sono_nivel, undefined);
});

test('sono_manual (the watch was charging) counts, and the highest wins', () => {
  const typed = note({ sono: '', sono_manual: '8', sono_nivel: '' });
  assert.equal(habitDay([PT_SLEEP_HABIT], typed, 'd', reader({}), sleepLimits).values.sono, '8', 'no phone data');
  assert.equal(habitDay([PT_SLEEP_HABIT], typed, 'd', reader({ 'sleep:duration': 6.2 }), sleepLimits).values.sono, '8');
  assert.equal(habitDay([PT_SLEEP_HABIT], typed, 'd', reader({ 'sleep:duration': 8.5 }), sleepLimits).values.sono, '8.5');
  // The manual property is the user's: never written.
  assert.equal(habitDay([PT_SLEEP_HABIT], typed, 'd', reader({ 'sleep:duration': 8.5 }), sleepLimits).values.sono_manual, undefined);
});

// --- The safeguard: a value typed into the final property is kept --------------------------------------------

test('a value typed over the service\'s moves to <name>_manual, and the habit is recalculated', () => {
  const typed = note({ sono: '9', sono_manual: '', sono_nivel: '2' });
  const r = habitDay([PT_SLEEP_HABIT], typed, '2026-12-05', reader({ 'sleep:duration': 6.5 }), sleepLimits, { sono: '6.5' });
  assert.equal(r.values.sono_manual, '9');
  assert.equal(r.values.sono, '9', 'highest of 6.5 and 9');
  assert.deepEqual(r.warnings, ['sono escrito à mão em 2026-12-05: movido para sono_manual']);
});

test('…even for a habit without a manual source (passos), so nothing typed is ever lost', () => {
  const typed = note({ passos: '5000', nivel_atividade: '0' });
  const r = habitDay([passos], typed, 'd', reader({ 'steps:total': 3000 }), goals, { passos: '3000' });
  assert.equal(r.values.passos_manual, '5000');
  assert.equal(r.values.passos, '5000');
});

test('typed over the service\'s value while <name>_manual has another: nothing is written, and a warning asks', () => {
  const typed = note({ sono: '9', sono_manual: '7', sono_nivel: '2' });
  const r = habitDay([PT_SLEEP_HABIT], typed, 'd', reader({ 'sleep:duration': 6.5 }), sleepLimits, { sono: '6.5' });
  assert.deepEqual(r.values, {});
  assert.match(r.warnings[0], /sono_manual já tem outro valor/);
});

test('the service\'s own value, or a note it never wrote (no record): overwritten as always', () => {
  const mine = note({ sono: '6.5', sono_manual: '' });
  assert.equal(habitDay([PT_SLEEP_HABIT], mine, 'd', reader({ 'sleep:duration': 7 }), sleepLimits, { sono: '6.5' }).values.sono, '7');
  assert.equal(habitDay([PT_SLEEP_HABIT], note({ sono: '3' }), 'd', reader({ 'sleep:duration': 7 }), sleepLimits).values.sono, '7');
});

// --- Combining, done, values ----------------------------------------------------------------------------------

test('combine: highest, sum, any; checkboxes are true when any source is', () => {
  assert.equal(combine('number', 'highest', [1, undefined, 2.5]), 2.5);
  assert.equal(combine('number', 'sum', [0.5, 1]), 1.5);
  assert.equal(combine('number', 'any', [undefined, 3, 4]), 3);
  assert.equal(combine('number', 'highest', [undefined, undefined]), undefined);
  assert.equal(combine('checkbox', 'any', [false, true]), true);
  assert.equal(combine('checkbox', 'any', [false]), false);
  assert.equal(combine('text', 'any', [undefined, 'Calma']), 'Calma');
});

test('done: ticked, filled, at least, at most, equal to a target', () => {
  const water = DEFAULT_HABITS.find((h) => h.property === 'water')!;
  const t = new Map([['water_goal', 1.5]]);
  assert.equal(isDone(water, 1.5, t), true);
  assert.equal(isDone(water, 1.2, t), false);
  assert.equal(isDone(water, undefined, t), false);
  const at = (when: HabitDef['done']['when']): HabitDef => ({ ...water, done: { when, target: { property: 'water_goal', default: 1.5 } } });
  assert.equal(isDone(at('atMost'), 1, t), true);
  assert.equal(isDone(at('equals'), 1.5, t), true);
  assert.equal(isDone(pt[0], true, t), true);
  assert.equal(isDone(pt[0], false, t), false);
  assert.equal(isDone(pt.at(-1)!, 'Calma', t), true, 'humor filled');
  assert.equal(isDone(pt[1], 0, t), false, "água 0: the template's value, not filled in");
  assert.equal(isDone(pt[1], 1.5, t), true);
});

test('values typed in notes: "7,5" and "7.5" are numbers; checkboxes only true/false', () => {
  assert.equal(parseValue('number', '7,5'), 7.5);
  assert.equal(parseValue('number', '"8"'.replaceAll('"', '')), 8);
  assert.equal(parseValue('number', 'muito'), undefined);
  assert.equal(parseValue('checkbox', 'yes'), undefined);
  assert.equal(parseValue('text', '  '), undefined);
});

// --- What the habits need in notes -----------------------------------------------------------------------------

test('daily-note properties and habits-note thresholds follow the habit list', () => {
  assert.deepEqual(dailyProperties(withSleep), [
    ['ler', 'false'], ['agua', ''], ['treino', 'false'], ['passos', ''], ['nivel_atividade', ''], ['humor', ''],
    ['sono', ''], ['sono_manual', ''], ['sono_nivel', ''],
  ]);
  assert.deepEqual(habitsNoteProperties(withSleep), [['objetivo_ativo', '6100'], ['objetivo_power', '8400'], ['sono_pouco', '6'], ['sono_bom', '7']]);
  assert.deepEqual(habitsNoteProperties(DEFAULT_HABITS), [['water_goal', '1.5'], ['steps_active', '6100'], ['steps_power', '8400']]);
});

// --- The settings ------------------------------------------------------------------------------------------------

test('the built-in habit lists are valid settings', () => {
  for (const list of [pt, DEFAULT_HABITS, withSleep]) {
    const errors: string[] = [];
    const back = validateHabits(JSON.parse(JSON.stringify(list)), (f, m) => errors.push(`${f}: ${m}`));
    assert.deepEqual(errors, []);
    assert.deepEqual(back, list);
  }
});

test('bad habit settings: each problem under its field', () => {
  const errors: string[] = [];
  validateHabits(
    [
      { name: 'Sono', property: 'sono', type: 'number', sources: [{ kind: 'phone', dataType: 'sleep', summary: 'total' }] },
      { name: 'Dup', property: 'sono', type: 'number', sources: [{ kind: 'manual' }] },
      { name: '', property: 'tem espaço', type: 'list', sources: [] },
      { name: 'Água', property: 'agua', type: 'checkbox', sources: [{ kind: 'phone', dataType: 'water', summary: 'total' }], done: { when: 'atLeast' } },
      { name: 'Run', property: 'run', type: 'checkbox', sources: [{ kind: 'phone', dataType: 'steps', summary: 'total', filter: { app: 'Hevy' } }] },
    ],
    (f) => errors.push(f),
  );
  assert.deepEqual(errors, [
    'habits[0].sources[0].summary',
    'habits[1]',
    'habits[2].name', 'habits[2].property', 'habits[2].type', 'habits[2].sources',
    'habits[3].sources[0].dataType', 'habits[3].done.target', 'habits[3].done.when',
    'habits[4].sources[0].filter',
  ]);
});

// --- The phone files ------------------------------------------------------------------------------------------------

test('reads the shared example of the phone log, with each workout\'s name, app and minutes', () => {
  const text = readFileSync(new URL('./fixtures/phone-log.md', import.meta.url), 'utf8');
  const days = parsePhoneLog(text);
  assert.deepEqual([...days.keys()], ['2026-12-02', '2026-12-01']);
  assert.equal(days.get('2026-12-02')!.steps, 7421);
  assert.equal(days.get('2026-12-02')!.workouts, 2);
  assert.equal(days.get('2026-12-01')!.workouts, 1);
  assert.ok(days.get('2026-12-02')!.sessions!.every((w) => w.name && w.app && w.minutes > 0));
});

test('the English phone log reads the same as the Portuguese one', () => {
  const read = (f: string) => parsePhoneLog(readFileSync(new URL(`./fixtures/${f}`, import.meta.url), 'utf8'));
  const pt = read('phone-log.md');
  const en = read('phone-log-en.md');
  assert.deepEqual([...en.keys()], [...pt.keys()]);
  for (const [day, p] of pt) {
    assert.equal(en.get(day)!.steps, p.steps);
    assert.equal(en.get(day)!.workouts, p.workouts);
    assert.deepEqual(en.get(day)!.sessions!.map((w) => w.minutes), p.sessions!.map((w) => w.minutes));
  }
});

test('a garbled phone log gives what it can and never throws', () => {
  const garbled = '### 2026-12-03\n- Passos: muitos\nsem lista\n### não é data\n- 10:00 · fora de um dia\n### 2026-12-04\r\n- Passos: 500\r\n\u0000\n';
  assert.deepEqual([...parsePhoneLog(garbled)], [
    ['2026-12-03', { workouts: 0 }],
    ['2026-12-04', { workouts: 0, steps: 500 }],
  ]);
  assert.deepEqual([...parsePhoneLog('')], []);
});

test('reads the shared example of a data file: summaries per day, and "no data"', () => {
  const text = readFileSync(new URL('./fixtures/phone-data-sleep.md', import.meta.url), 'utf8');
  assert.deepEqual([...parseDataFile(text)], [
    ['2026-12-05', { duration: 7.42 }],
    ['2026-12-04', null],
    ['2026-12-03', { duration: 6.08 }],
  ]);
  assert.deepEqual([...parseDataFile('- 2026-12-05 · last 61.2 kg · average 61.35 kg\n- 2026-12-04 · total muito\nlixo\n')], [
    ['2026-12-05', { last: 61.2, average: 61.35 }],
  ]);
});

test('a media source: one of the media types', () => {
  const errs: string[] = [];
  const habit = (mediaType: string) => [{ name: 'Read', property: 'read', type: 'checkbox', sources: [{ kind: 'manual' }, { kind: 'media', mediaType }], combine: 'any', done: { when: 'ticked' } }];
  assert.deepEqual(validateHabits(habit('book'), (f, m) => errs.push(`${f}: ${m}`))[0].sources, [{ kind: 'manual' }, { kind: 'media', mediaType: 'book' }]);
  assert.deepEqual(errs, []);
  const bad: string[] = [];
  validateHabits(habit('theatre'), (f) => bad.push(f));
  assert.deepEqual(bad, ['habits[0].sources[1].mediaType']);
});
