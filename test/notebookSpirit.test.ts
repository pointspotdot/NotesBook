// SPDX-License-Identifier: GPL-3.0-or-later
// What is drawn (runes, cards) and on which days, the wheel of the year, practices and study.
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import type { Config } from '../src/config.ts';
import { dividerPages } from '../src/notebook.ts';
import { dayLines, linkedCards } from '../src/dayNote.ts';
import { TEXTS } from '../src/i18n.ts';
import { habitChoices, habitGiven, linkChosen } from '../src/notebookDay.ts';
import { deckKind, signOf, tarotCard } from '../src/notebookDecks.ts';
import { addDrawn, addPractice, addStudy, celebrationIn, drawnDays, explained, fillTarot, keptAsSpirit, moonNames, moonOn, phoneSpirit, readSpirit, studyingSet } from '../src/notebookSpirit.ts';
import { aboutOf, withAbout } from '../src/noteParts.ts';
import { tarotNotes, tarotSign } from '../src/tarot.ts';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';

let vault: string;
let c: Config;
const NOW = new Date(2026, 11, 23, 12);
const D = '65 🌙 Inner life';
const write = async (note: string, text = '') => {
  await fs.mkdir(path.dirname(path.join(vault, note)), { recursive: true });
  await fs.writeFile(path.join(vault, note), text);
};
const read = (note: string) => fs.readFile(path.join(vault, note), 'utf8');
const SABBAT = (when: string) => `---\nwhen: ${when}\n---\n# X\n\n## What it means to me\n\n## Celebrations\n%% One entry per year, newest at the top:\n### 2020 · an example\n%%\n`;

beforeEach(async () => {
  vault = await fs.mkdtemp(path.join(os.tmpdir(), 'nb-spirit-'));
  c = { vaultPath: vault, stateDir: path.join(vault, '.state'), language: 'en', taskLists: [], habits: [{ name: 'Rune', property: 'rune', type: 'text', sources: [{ kind: 'manual' }] }, { name: 'Steps', property: 'steps', type: 'number' }], vault: { ...DEFAULT_ROLES, templatesFolder: 'Templates', dailyFolder: 'Daily', dailyFormat: 'YYYY-MM-DD' } } as unknown as Config;
  await write(`${D}/Hub.md`, '## Now\n- Studying: The futhark\n- Next sabbat: \n');
  await write(`${D}/Guide.md`, '---\ntype: guide\n---\n- Studying: no\n');
  await write(`${D}/Runes/Algiz.md`, '---\nrune: ᛉ\naett: Heimdall\n---\n');
  await write(`${D}/Runes/Fehu.md`, '---\nrune: ᚠ\naett: Freyr\n---\n');
  await write(`${D}/Runes/Blank.md`);
  await write(`${D}/Wheel of the Year/Yule.md`, SABBAT('winter solstice (around 21 December)'));
  await write(`${D}/Wheel of the Year/Imbolc.md`, SABBAT('1 February') + '### 2026 · Candles\n');
  await write(`${D}/Practices/2026-12-01 Quiet.md`, '---\ndate: 2026-12-01\ntype: Meditation\nmoon_phase: Last quarter\n---\n# Quiet\n\nSitting **still**,\nwith [[Fehu|a rune]].\n\nMore.\n');
  await write(`${D}/Practices/2026-12-09 Dark.md`, '---\ndate: 2026-12-09\n---\n');
  await write(`${D}/Study/Leaves.md`);
  await write(`${D}/Old/Letter.md`);
  await write('Daily/2026-12-20.md', '---\nrune: "[[Algiz]]"\n---\n');
  await write('Daily/2026-12-21.md', '---\nrune: "[[Runes/Algiz|the elk]]"\n---\n[[Fehu]]\n');
  await write('Daily/2026-12-22.md', '---\nrune: Algiz\n---\n');
  await write('Daily/2026-12-23.md', `---\nrune: "[[${D}/Runes/Fehu|Fehu]]"\n---\n`);
  await write('Daily/2026-12-30.md', '---\nrune: "[[Fehu]]"\n---\n');
});
afterEach(() => fs.rm(vault, { recursive: true, force: true }));

test('the moon: new, full and the quarters on their own day, the rest between', () => {
  // Days of eclipses and of phases in the almanac, far from midnight in Europe.
  for (const [day, phase] of [['2026-08-12', 0], ['2024-12-15', 4], ['2024-12-14', 3], ['2024-12-16', 5], ['2025-01-29', 0], ['2025-01-30', 1], ['2025-01-28', 7], ['2025-03-14', 4]] as const) assert.equal(moonOn(day), phase, day);
  for (let i = 0; i < 60; i++) assert.ok(moonOn(new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10)) in moonNames('pt'));
});

test('the page: the runes in their order with their days, the next sabbat first, practices and study', async () => {
  assert.equal((await dividerPages(c)).find((d) => d.folder === D)!.kind, 'spirit');
  assert.ok(keptAsSpirit(['Runas', 'Estudo']) && !keptAsSpirit(['Runes']) && !keptAsSpirit(['Study', 'Practices']));
  assert.ok(keptAsSpirit(['Tarot', 'Study']) && !keptAsSpirit(['Oracles', 'Study']), 'an oracle can be a game’s');
  const p = await readSpirit(c, D, NOW);
  const [runes, ...more] = p.decks;
  assert.deepEqual([runes.kind, runes.folder, more], ['runes', `${D}/Runes`, []]);
  assert.deepEqual(runes.all.map((r) => [r.name, r.sign, r.group, r.days]), [['Fehu', 'ᚠ', 'Freyr', 1], ['Algiz', 'ᛉ', 'Heimdall', 2], ['Blank', '', '', 0]], 'neither a day to come, nor a link in the text, nor a name without a link');
  assert.deepEqual(runes.drawn.map((d) => d.date), ['2026-12-23', '2026-12-21', '2026-12-20']);
  assert.equal(runes.habit, 'rune');
  assert.deepEqual(p.wheel!.map((s) => [s.name, s.next, s.around, s.year, s.last]), [['Imbolc', '2027-02-01', false, 2026, '2026 · Candles'], ['Yule', '2027-12-21', true, 2026, undefined]], 'the example in the hint is no celebration');
  assert.equal((await readSpirit(c, D, new Date(2027, 0, 25))).wheel![0].year, 2027, 'near the day, the year it will be');
  assert.deepEqual(p.practices!.map((n) => [n.date, n.type, n.moon]), [['2026-12-09', '', ''], ['2026-12-01', 'Meditation', 'Last quarter']]);
  assert.deepEqual([p.study!.map((n) => n.name), p.others.map((n) => n.name), p.studying], [['Leaves'], ['Letter'], { note: `${D}/Hub.md`, text: 'The futhark' }]);
});

test('a rune’s note: the days it was drawn; nothing for another note', async () => {
  assert.deepEqual((await drawnDays(c, `${D}/Runes/Algiz.md`, NOW))!.map((d) => d.date), ['2026-12-21', '2026-12-20']);
  assert.deepEqual(await drawnDays(c, `${D}/Runes/Blank.md`, NOW), []);
  assert.equal(await drawnDays(c, `${D}/Study/Leaves.md`, NOW), null);
});

test('a tarot card is known by its name, in either language, with a number before it or not', () => {
  for (const [name, suit, at] of [['The Fool', 'major', 0], ['00 The Fool', 'major', 0], ['O Louco', 'major', 0], ['XIII. Death', 'major', 13], ['A Força', 'major', 8], ['Wheel of Fortune', 'major', 10], ['Ace of Cups', 'cups', 0], ['Ás de Copas', 'cups', 0], ['10 de Ouros', 'pentacles', 9], ['Queen of Swords', 'swords', 12], ['37 Two of Wands', 'wands', 1]] as const) assert.deepEqual(tarotCard(name), { suit, at }, name);
  for (const name of ['', 'My deck', '15 of Cups', 'Ace of Hearts', 'Ace of constructor', 'Of Cups']) assert.equal(tarotCard(name), null, name);
});

test('tarot, oracles and a deck of one’s own: in order, by suit, with their pictures; readings stay apart', async () => {
  c.habits.push({ name: 'Card of the day', property: 'card', type: 'text', sources: [{ kind: 'manual' }] } as any, { name: 'Dice', property: 'dice', type: 'text', sources: [{ kind: 'manual' }] } as any);
  await write(`${D}/Tarot/Cups/Ace of Cups.md`, '![[ace.png]]\n');
  await write(`${D}/Tarot/Cups/Two of Cups.md`);
  await write(`${D}/Tarot/Major/The Star.md`, '---\nsign: ★\n---\n');
  await write(`${D}/Tarot/Major/The Fool.md`);
  await write(`${D}/Tarot/My card.md`);
  await write(`${D}/Tarot/Readings/2026-12-01 Three cards.md`);
  await write(`${D}/Tarot/Cups/ace.png`, 'x');
  await write(`${D}/Oracle cards/Owl.md`, '---\nnumber: 2\n---\n');
  await write(`${D}/Oracle cards/Wolf.md`, '---\nnumber: 1\n---\n');
  await write(`${D}/Dice/Six.md`);
  await write('Daily/2026-12-19.md', '---\ncard: "[[The Star]]"\n---\n');
  const { decks, others } = await readSpirit(c, D, NOW);
  assert.deepEqual(decks.map((d) => [d.name, d.kind, d.habit]), [['Runes', 'runes', 'rune'], ['Dice', 'other', 'dice'], ['Oracle cards', 'cards', 'card'], ['Tarot', 'tarot', 'card']]);
  const [, , oracle, tarot] = decks;
  assert.deepEqual(tarot.all.map((x) => [x.name, x.suit, x.group, x.sign, x.days]), [['The Fool', 'major', '', '', 0], ['The Star', 'major', '', '★', 1], ['Ace of Cups', 'cups', '', '', 0], ['Two of Cups', 'cups', '', '', 0], ['My card', undefined, '', '', 0]]);
  assert.deepEqual(tarot.all[2].cover, { image: `${D}/Tarot/Cups/ace.png` });
  assert.deepEqual(oracle.all.map((x) => x.name), ['Wolf', 'Owl']);
  assert.deepEqual(others.map((n) => n.name).sort(), ['2026-12-01 Three cards', 'Letter']);

  const { card } = await habitChoices(c, NOW);
  assert.deepEqual(card.map((k) => k.name).sort(), ['Ace of Cups', 'My card', 'The Fool', 'The Star', 'Two of Cups'], 'the whole tarot, whatever the suit of the last one');
  assert.deepEqual([card.find((k) => k.name === 'The Star')!.mark, card.find((k) => k.name === 'Ace of Cups')!.cover], ['★', { image: `${D}/Tarot/Cups/ace.png` }]);

  assert.equal((await drawnDays(c, `${D}/Tarot/Major/The Star.md`, NOW))!.length, 1);
  assert.deepEqual(await drawnDays(c, `${D}/Tarot/Cups/Two of Cups.md`, NOW), []);
  assert.equal(await drawnDays(c, `${D}/Oracle cards/Owl.md`, NOW), null);
  assert.equal(await drawnDays(c, `${D}/Tarot/Readings/2026-12-01 Three cards.md`, NOW), null);
  // On the day's note, as Obsidian reads it: a card with its picture, a rune with its words only.
  await write(`${D}/Runes/Fehu.md`, '---\nrune: ᚠ\n---\n# ᚠ Fehu\n\n![[ace.png]]\n\nWealth.\n');
  const io = { read: (f: string) => fs.readFile(f, 'utf8').catch(() => null) };
  const cards = await linkedCards(c, io, [{ habit: 'Card', links: ['[[Ace of Cups]]'] }, { habit: 'Rune', links: ['[[Fehu]]'] }, { habit: 'Card', links: ['[[My card]]'] }]);
  assert.deepEqual(dayLines({ links: [], habits: [], linked: [], cards } as any, '2026-12-23', TEXTS.en).slice(-6), ['>', '> > [!quote|linked] Card · [[Ace of Cups|Ace of Cups]]', `> > ![[${D}/Tarot/Cups/ace.png|60]]`, '>', '> > [!quote|linked] Rune · [[Fehu|ᚠ Fehu]]', '> > Wealth.']);
  assert.equal(deckKind({ habits: [] }, `${D}/Dice`), undefined);

  assert.equal(await addDrawn(c, { divider: D, deck: `${D}/Oracle cards`, title: 'Fox' }), `${D}/Oracle cards/Fox.md`);
  for (const deck of [`${D}/Study`, 'Daily', '../x', undefined]) await assert.rejects(addDrawn(c, { divider: D, deck, title: 'Fox' }), /not in the vault/);
});

test('the phone app shows the same page, and writes the same', async () => {
  c.habits.push({ name: 'Card of the day', property: 'card', type: 'text', sources: [{ kind: 'manual' }] } as any);
  await write(`${D}/Tarot/Cups/Two of Cups.md`, '![[two.png]]\n');
  await write(`${D}/Tarot/Cups/Ace of Cups.md`);
  await write(`${D}/Tarot/Major/The Star.md`, '---\nsign: ★\n---\n');
  await write(`${D}/Tarot/My card.md`);
  await write(`${D}/Tarot/Readings/2026-12-01 Three cards.md`);
  await write(`${D}/Oracle cards/Owl.md`, '---\nnumber: 2\ngroup: Birds\n---\n');
  await write(`${D}/Oracle cards/Wolf.md`, '---\nnumber: 1\nsign: abcdef\n---\n');
  await write(`${D}/Runes/Guide.md`, '---\ntype: guide\n---\n');
  await write(`${D}/Wheel of the Year/Lughnasadh.md`, SABBAT('por volta de 1 de agosto').replace('# X\n', '# X\n\nMy own words.\n'));
  await write(`${D}/Wheel of the Year/Mine.md`, '');
  await write('Daily/2026-12-19.md', '---\ncard: "[[The Star]]"\nrune: "[[Fehu]]"\n---\n');
  await write('Daily/2026-12-18.md', '---\ncard: "[[Nobody]]"\nrune: \n---\n');
  const p = await readSpirit(c, D, NOW);
  const files: Record<string, string> = {};
  for (const e of await fs.readdir(vault, { recursive: true, withFileTypes: true })) {
    const note = path.relative(vault, path.join(e.parentPath, e.name)).replaceAll('\\', '/');
    if (e.isFile() && note.endsWith('.md')) files[note] = await read(note);
  }
  const drawn = await Promise.all([`${D}/Runes/Fehu.md`, `${D}/Runes/Blank.md`, `${D}/Oracle cards/Owl.md`, `${D}/Study/Leaves.md`, `${D}/Tarot/Readings/2026-12-01 Three cards.md`].map(async (note) => ({ note, days: (await drawnDays(c, note, NOW))?.map((d) => d.date) ?? null })));
  const sabbats = [SABBAT('1 May'), '## Celebrations\r\n\r\n## After\r\nx', '# X\n', '# X\n\n## Celebrações\n### 2027 · Um\na\n\n### 2025 · Dois\n\n## Fim\n'];
  const celebrations = sabbats.flatMap((text) => [['2026', 'Fire', 'Warm.\n\n# loud'], ['2025', '# Rest', ''], ['2027', '', 'Only words'], ['26', 'x', ''], ['2026', ' ', ' ']].map(([year, did, how]) => {
    let after: string | null = null;
    try { after = celebrationIn(text, { year, did, how }, 'pt'); } catch { /* refused */ }
    return { text, year, did, how, after };
  }));
  const studying = [['## Now\r\n- Studying: \r\n- Next: \r\n', 'Bind  runes', ''], ['* a estudar: x\n', '', 'x'], ['- Studying: x', 'y', 'z']].map(([text, value, was]) => {
    let after: string | null = null;
    try { after = studyingSet(text, value, was); } catch { /* refused */ }
    return { text, value, was, after };
  });
  const long = 'word '.repeat(80);
  const abouts = ['', '# X\n', '# X\r\n\r\nOne\r\ntwo.\r\n\r\nThree', '---\na: 1\n---\nPlain', 'Before\n# X\nAfter', '---\na: 1\n---\n\n# X\n> quote\n- list\nkey:: value\n%% aside %%\nWords\n## Y\nNot this', '# X\n## Y\nNot this', long, '# X\n```\ncode\n```\nNot this']
    .flatMap((text) => ['Light  comes\nback', '## - > 1. Marked %%x%%', ' '].map((about) => ({ text, about, has: aboutOf(text), after: withAbout(text, about) })));
  const said = {
    divider: D, today: '2026-12-23', files, spirit: await phoneSpirit(c, D),
    decks: p.decks.map((d) => ({ folder: d.folder, name: d.name, kind: d.kind, habit: d.habit ?? null, all: d.all.map((x) => [x.note, x.name, x.sign, x.group, x.suit ?? null, x.days]), drawn: d.drawn.map((x) => [x.date, x.note]) })),
    wheel: p.wheel!.map((s) => [s.note, s.name, s.next ?? null, s.around, s.year, s.last ?? null, s.about]), practices: p.practices!.map((n) => [n.note, n.name, n.date ?? null, n.type, n.moon, n.about]),
    study: p.study!.map((n) => n.note), studying: p.studying, drawn, celebrations, abouts, written: studying,
  };
  const file = new URL('./fixtures/spirit-page.json', import.meta.url);
  const json = `${JSON.stringify(said, null, 1)}\n`;
  if (process.env.UPDATE_FIXTURES) await fs.writeFile(file, json);
  assert.deepEqual(JSON.parse(json), JSON.parse(await fs.readFile(file, 'utf8')), 'run it with UPDATE_FIXTURES=1, then the app\'s tests');
});

test('a celebration goes in by its year, the newest first, and the hint stays', () => {
  const add = (text: string, year: string, did: string, how = '') => celebrationIn(text, { year, did, how }, 'en');
  const head = SABBAT('1 May');
  const one = add(head, '2026', 'Fire', 'Warm.\n# loud');
  assert.equal(one, `${head}\n### 2026 · Fire\nWarm.\n\\# loud\n`);
  const two = add(add(one, '2027', 'Walk'), '2025', 'Rest');
  assert.equal(two, `${head}\n### 2027 · Walk\n\n### 2026 · Fire\nWarm.\n\\# loud\n\n### 2025 · Rest\n`);
  assert.equal(add(two, '2026', 'Cake'), two.replace('loud\n', 'loud\n\nCake\n'), 'more of the same year goes under it');
  assert.equal(add('## Celebrations\r\n\r\n## After\r\nx', '2026', 'Fire'), '## Celebrations\r\n### 2026 · Fire\r\n\r\n## After\r\nx\r\n');
  assert.equal(celebrationIn('# X\n', { year: '2026', did: 'Fogo' }, 'pt'), '# X\n\n## Celebrações\n### 2026 · Fogo\n');
  assert.throws(() => add(head, '26', 'x'), /four numbers/);
  assert.throws(() => add(head, '2026', ' ', ' '), /something/);
});

test('what is celebrated: the note’s first words or, for one of the eight, what is offered; written in the note only when asked', async () => {
  await write(`${D}/Wheel of the Year/Beltane.md`, SABBAT('1 May').replace('# X\n', '# X\n\nMy fires.\n'));
  await write(`${D}/Wheel of the Year/Harvest supper.md`, SABBAT('3 October'));
  const its = Object.fromEntries((await readSpirit(c, D, NOW)).wheel!.map((s) => [s.name, [s.about, s.offered]]));
  assert.deepEqual([its.Beltane, its['Harvest supper']], [['My fires.', undefined], ['', undefined]]);
  assert.match(its.Imbolc[0] as string, /first signs of spring/);
  assert.equal(its.Imbolc[1], true);
  const yule = `${D}/Wheel of the Year/Yule.md`;
  const text = await read(yule);
  const after = explained(text, yule, 'pt');
  assert.match(after, /^---\nwhen: .*\n---\n# X\n\nO solstício de inverno.*\n\n## What it means to me\n\n## Celebrations\n/, 'its own part is there already');
  assert.equal(after.replace(/\nO solstício.*\n/, ''), text, 'the rest stays');
  assert.throws(() => explained(after, yule, 'pt'), /meantime/, 'never twice');
  assert.throws(() => explained('', `${D}/Wheel of the Year/Harvest supper.md`, 'en'), /meantime/);
  assert.match(explained('# Yule\n\n## Celebrations\n### 2025\n', yule, 'en'), /^# Yule\n\nThe winter solstice.*\n\n## My notes\n\n## Celebrations\n### 2025\n$/);
  assert.match(explained('', yule, 'en'), /^The winter solstice.*\n\n## My notes\n$/);
  assert.match(await read(await addPractice(c, { divider: D, title: 'Walk', about: 'A slow walk.' }, NOW)), /# 2026-12-23 Walk\n\nA slow walk\.\n\n## Intention/);
});

test('what’s being studied changes in its line, never over a change made elsewhere', () => {
  const text = '## Now\r\n- Studying: \r\n- Next sabbat: \r\n';
  assert.equal(studyingSet(text, 'Bind runes', ''), text.replace('Studying: ', 'Studying: Bind runes'));
  assert.equal(studyingSet(studyingSet(text, 'Bind runes', ''), '', 'Bind runes'), text);
  assert.throws(() => studyingSet(text, 'x', 'other'), /meantime/);
});

test('a practice’s note, from the template, with the moon of its day; and a study note', async () => {
  await write('Templates/Practice.md', '---\ndate: {{date:YYYY-MM-DD}}\ntype: \nmoon_phase: \n---\n# {{title}}\n\n## Intention\n');
  const note = await addPractice(c, { divider: D, title: 'Candle: one', date: '2024-12-15', type: 'Rite: small' }, NOW);
  assert.match(note, /Practices\/2024-12-15 Candle.? one\.md$/);
  assert.match(await read(note), /^---\ndate: 2024-12-15\ntype: "Rite: small"\nmoon_phase: Full moon\n---\n# 2024-12-15 Candle/);
  assert.match(await read(await addPractice(c, { divider: D, title: 'B', moon: 'New moon' }, NOW)), /date: 2026-12-23\ntype: \nmoon_phase: New moon\n/, 'the phase chosen by hand is kept');
  await fs.rm(path.join(vault, 'Templates'), { recursive: true });
  assert.match(await read(await addPractice({ ...c, language: 'pt' }, { divider: D, title: 'C', date: '2024-12-15' }, NOW)), /moon_phase: Lua cheia\n---\n# 2024-12-15 C\n\n## Intenção/);
  await assert.rejects(addPractice(c, { divider: D, title: 'x', date: '2026-02-31' }, NOW), /day/);
  await assert.rejects(addPractice(c, { divider: 'Daily', title: 'x' }, NOW), /not in the vault/);
  assert.equal(await addStudy(c, { divider: D, title: 'Bind runes' }), `${D}/Study/Bind runes.md`);
  await assert.rejects(addStudy(c, { divider: D, title: ' ' }), /name/);
});

// @ts-expect-error: a page's module, plain JavaScript.
const { definitionIn } = await import('../src/settings/static/page/noteeditor.js');
/** What a card's note says it is, out of its box. */
const meant = (text: string): string[] => definitionIn(text.replace(/^---\n[^]*?\n---\n/, '')).says;

test('the whole tarot: 78 cards known by their names, each with its explanation, in both languages', () => {
  for (const language of ['en', 'pt'] as const) {
    const cards = tarotNotes(language);
    assert.deepEqual([cards.length, new Set(cards.map((k) => k.name)).size, new Set(cards.map((k) => meant(k.text)[0])).size, new Set(cards.map((k) => signOf(k.text))).size], [78, 78, 78, 78], language);
    for (const k of cards) {
      assert.equal(signOf(k.text), tarotSign(k.suit, k.at), `${k.name}: its whole sign is read`);
      assert.deepEqual(tarotCard(k.name), { suit: k.suit, at: k.at }, k.name);
      assert.match(meant(k.text)[0], language === 'pt' ? /: .+\. Um dia .+\.$/ : /: .+\. A day .+\.$/, k.name);
      assert.match(meant(k.text)[1], /^\*\*(Traditionally|Tradicionalmente):\*\* [^|]+\.$/, k.name);
    }
  }
});

test('a tarot gets the cards it does not have, and the ones there stay as they are', async () => {
  const T = `${D}/Tarot`;
  await write(`${T}/Major/00 The Fool.md`, 'Mine');
  await write(`${T}/Cups/Ás de Copas.md`, 'Minha');
  await write(`${T}/My card.md`);
  await write(`${T}/Readings/The Sun.md`, 'A reading');
  const body = { divider: D, deck: T };
  // Asked twice at once: each card is still made once.
  const made = await Promise.all([fillTarot(c, body), fillTarot(c, body)]);
  assert.equal(made[0] + made[1], 76);
  assert.equal(await fillTarot(c, body), 0);
  assert.deepEqual([await read(`${T}/Major/00 The Fool.md`), await read(`${T}/Cups/Ás de Copas.md`)], ['Mine', 'Minha']);
  assert.match(await read(`${T}/The Sun.md`), /^---\nsign: ☉\uFE0E\nsuit: Major arcana\n---\n# The Sun\n\n> \[!abstract\] Meaning\n> The bright day/);
  const deck = (await readSpirit(c, D, NOW)).decks.find((d) => d.kind === 'tarot')!;
  assert.deepEqual([deck.all.length, deck.all.filter((x) => x.suit).length, deck.all[0].name, deck.all[21].name], [79, 78, '00 The Fool', 'The World']);
  const number = (name: string) => deck.all.find((x) => x.name === name)!.number;
  assert.deepEqual(['The World', 'Ten of Cups', 'Page of Cups', 'My card'].map(number), [21, 10, undefined, undefined]);
  await assert.rejects(fillTarot(c, { divider: D, deck: `${D}/Runes` }), /Only a tarot/);
  await assert.rejects(fillTarot(c, { divider: D, deck: `${D}/Study` }), /not in the vault/);
});

test('the first card ever drawn is linked too, by the folder its habit is named after', async () => {
  c.habits.push({ name: 'Tarot', property: 'tarot', type: 'text', sources: [{ kind: 'manual' }], combine: 'any' } as any, { name: 'Dice', property: 'dice', type: 'text', sources: [{ kind: 'manual' }] } as any, { name: 'Mood', property: 'mood', type: 'text', sources: [{ kind: 'manual' }] } as any);
  await write(`${D}/Tarot/Temperance.md`, '---\nsign: ♐\n---\n');
  await write(`${D}/Dice/Six.md`);
  await write('Templates/Tarot/Card.md');
  const choices = await habitChoices(c, NOW);
  assert.deepEqual(choices.tarot, [{ name: 'Temperance', note: `${D}/Tarot/Temperance.md`, mark: '♐', link: '[[Temperance]]' }]);
  assert.deepEqual([choices.dice.map((k) => k.name), choices.mood, choices.rune.length], [['Six'], undefined, 3]);
  const day = 'Daily/2026-12-23.md';
  await write(day, habitGiven(await read(day), c.habits, 'tarot', linkChosen('temperance', choices.tarot)));
  assert.match(await read(day), /^tarot: "\[\[Temperance\]\]"$/m);
  assert.deepEqual((await drawnDays(c, `${D}/Tarot/Temperance.md`, NOW))!.map((d) => d.date), ['2026-12-23']);
});
