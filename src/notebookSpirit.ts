// SPDX-License-Identifier: GPL-3.0-or-later
// The divider with what is drawn (runes, tarot, oracle cards; notebookDecks.ts), the wheel of the year, the practices and
// what's being studied: on how many days each one was drawn, the next sabbat, and the notes as they were written. It
// only counts and orders: nothing is read into a rune, a card or a day. The moon's phase is worked out from the date alone.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { safeName } from './capture.ts';
import type { Config } from './config.ts';
import { linkTarget, mediaKey } from './dailyMedia.ts';
import { addDays, localDate } from './dates.ts';
import { manualProperty } from './habits.ts';
import { nameKey } from './listedMedia.ts';
import { yaml } from './mediaDetails.ts';
import { type Cover, type NoteItem, type Where, byName, createIn, folderLabel, isDate, mustBeDivider, newestFirst, pictures, plain, said } from './notebook.ts';
import { type DatedNote, datedNotes, inside, itemsOf, latest, under } from './notebookArea.ts';
import { dayNotes } from './notebookDays.ts';
import { type DeckKind, type Suit, deckKind, deckNamed, deckNotes, deckOf, habitFor, inOrder, signOf, tarotCard } from './notebookDecks.ts';
import { birthdayIn, nextBirthday } from './notebookPeople.ts';
import { templatesOf } from './notebookSystems.ts';
import { NoteError } from './noteEditor.ts';
import { aboutOf, eolOf, oneLine, partOf, typed, withAbout, withoutAsides, withProperties } from './noteParts.ts';
import { sabbatAbout } from './sabbats.ts';
import { tarotNotes } from './tarot.ts';
import { readProperty } from './vault/frontmatter.ts';
import { VaultIO } from './vault/io.ts';
import type { Make } from './notebookMakes.ts';
import { fillTemplate, templateFormats, templatesJsonPath } from './vault/templates.ts';

type C = Where & Pick<Config, 'language' | 'habits'>;
const FOLDERS = {
  wheel: /^(wheel of the year|sabbats?|roda do ano)$/i,
  practices: /^(practices?|rituals?|pr[áa]ticas?|rituais)$/i,
  study: /^(study|studies|estudos?)$/i,
};
type Folder = keyof typeof FOLDERS;
const CELEBRATIONS = /^(celebrations?|celebra[çc](?:[ãa]o|[õo]es))$/i;
const STUDYING = /^(\s*[-*+]\s+(?:Studying|Estudo agora|A estudar)\s*:)[ \t]*(.*)$/im;
const MOON_KEYS = ['moon_phase', 'moon', 'fase_da_lua', 'lua'];

const label = (rel: string) => folderLabel(path.posix.basename(rel).normalize('NFC')).name;
const nameOf = (note: string) => path.posix.basename(note).replace(/\.md$/i, '');
const read = (c: Where, rel: string) => fs.readFile(path.join(c.vaultPath, rel), 'utf8').catch(() => '');
const isGuide = (text: string) => /^(guide|guia)$/i.test(said(text, 'type'));
const kindOf = (folder: string) => (Object.keys(FOLDERS) as Folder[]).find((k) => FOLDERS[k].test(label(folder)));

/** What a folder's name says it is on this page: the wheel, the practices, the study, or something drawn. */
export const spiritPart = (folder: string): string | undefined => kindOf(folder) ?? deckNamed(folder);

/** Whether a divider's folders are these: the runes, the tarot or the wheel, and one more. An oracle alone can be a game's. */
export function keptAsSpirit(folders: string[]): boolean {
  const kept = new Set(folders.map(spiritPart));
  return (kept.has('runes') || kept.has('tarot') || kept.has('wheel')) && [...kept].filter(Boolean).length > 1;
}

// --- The moon ------------------------------------------------------------------------------------------------

const MOON = {
  en: ['New moon', 'Waxing crescent', 'First quarter', 'Waxing gibbous', 'Full moon', 'Waning gibbous', 'Last quarter', 'Waning crescent'],
  pt: ['Lua nova', 'Crescente côncava', 'Quarto crescente', 'Crescente gibosa', 'Lua cheia', 'Minguante gibosa', 'Quarto minguante', 'Minguante côncava'],
};
export const moonNames = (language: Config['language']) => MOON[language === 'pt' ? 'pt' : 'en'];

/** How far the moon is ahead of the sun, in degrees (Meeus, Astronomical Algorithms, ch. 48): right within an hour. */
function elongation(at: Date): number {
  const t = (at.getTime() / 86_400_000 + 2440587.5 - 2451545) / 36525;
  const sin = (deg: number) => Math.sin((deg * Math.PI) / 180);
  const d = 297.8501921 + 445267.1114034 * t;
  const sun = 357.5291092 + 35999.0502909 * t;
  const moon = 134.9633964 + 477198.8675055 * t;
  const deg = d + 6.289 * sin(moon) - 2.1 * sin(sun) + 1.274 * sin(2 * d - moon) + 0.658 * sin(2 * d) + 0.214 * sin(2 * moon) + 0.11 * sin(d);
  return ((deg % 360) + 360) % 360;
}
/** A day's phase, as a place in `moonNames`: new, full and the quarters are only on their own day. */
export function moonOn(date: string): number {
  const from = elongation(new Date(`${date}T00:00:00`));
  const to = elongation(new Date(`${addDays(date, 1)}T00:00:00`));
  const quarter = Math.floor(to / 90);
  return quarter !== Math.floor(from / 90) ? quarter * 2 : quarter * 2 + 1;
}

// --- Reading -------------------------------------------------------------------------------------------------

/** One of the things drawn: a rune, a card. `days`: on how many it was. */
export interface Drawn { note: string; name: string; sign: string; cover?: Cover; group: string; suit?: Suit; number?: number; days: number }
export interface Deck {
  folder: string;
  name: string;
  kind: DeckKind;
  all: Drawn[];
  drawn: { date: string; day: string; note: string }[];
  /** The day's property that has the one drawn. */
  habit?: string;
}
export interface Sabbat {
  note: string;
  name: string;
  /** As written; `next` when a day could be read in it, `around` when it isn't the same every year. */
  when: string;
  next?: string;
  around: boolean;
  /** The year a celebration written today is most likely of. */
  year: number;
  last?: string;
  /** What is celebrated: the note's first paragraph or, `offered`, what is known of it by its name. */
  about: string;
  offered?: true;
}
export interface SpiritPage {
  notes: NoteItem[];
  decks: Deck[];
  wheel: Sabbat[] | null;
  practices: (DatedNote & { type: string; moon: string; about: string })[] | null;
  study: NoteItem[] | null;
  /** What's being studied, in the note that has the line for it. */
  studying: { note: string; text: string } | null;
  others: NoteItem[];
  moon: { names: string[]; today: number };
}

/** The days' properties that can have what was drawn, by their habit's. */
const drawKeys = (c: C) => new Map([['rune', 'rune'], ...c.habits.filter((h) => h.type === 'text').flatMap((h) => [[h.property, h.property], [manualProperty(h), h.property]])] as [string, string][]);

/** The days each of these notes was drawn, the newest first. */
async function draws(c: C, notes: string[], today: string): Promise<{ date: string; day: string; note: string; habit: string }[]> {
  const known = new Map(notes.flatMap((n) => [[nameKey(n), n], [mediaKey(n), n]] as const));
  const keys = drawKeys(c);
  return (await dayNotes(c)).filter((d) => d.date <= today).reverse().flatMap((d) => {
    const seen = new Map<string, string>();
    for (const [key, habit] of keys) {
      const target = linkTarget(readProperty(d.text, key) ?? '');
      const note = target && (known.get(mediaKey(target)) ?? known.get(nameKey(target)));
      if (note && !seen.has(note)) seen.set(note, habit);
    }
    return [...seen].map(([note, habit]) => ({ date: d.date, day: d.note, note, habit }));
  });
}

/** The days a rune's note, or a card's, was drawn; null for any other. An oracle's may be a game's: nothing until it's drawn. */
export async function drawnDays(c: C, note: string, now: Date): Promise<{ date: string; note: string }[] | null> {
  const deck = deckOf(c, note);
  if (!deck) return null;
  const { notes } = await deckNotes(c.vaultPath, deck.folder);
  const days = (await draws(c, notes, localDate(now))).filter((d) => d.note === note).map((d) => ({ date: d.date, note: d.day }));
  return days.length || deck.kind === 'runes' || deck.kind === 'tarot' ? days : null;
}

function sabbat(note: string, text: string, today: string, language: Config['language']): Sabbat {
  const when = said(text, 'when') || said(text, 'quando');
  const day = [...when.matchAll(/\d{1,2}(?:[/.-]\d{1,2}|(?: de)? \p{L}{3,})/gu)].map((m) => birthdayIn(m[0])).find(Boolean);
  const next = day ? nextBirthday(day, today).date : undefined;
  const year = Number((next ?? today).slice(0, 4)) - (next && next > addDays(today, 14) ? 1 : 0);
  const p = partOf(text, CELEBRATIONS);
  const seen = withoutAsides(text).split(/\r?\n/);
  const last = p && seen.slice(p.from, p.to).map((l) => /^###\s+(\d{4}.*)$/.exec(l)?.[1]).find(Boolean);
  const name = label(nameOf(note));
  const own = aboutOf(text);
  const about = own || sabbatAbout(name, language);
  return { note, name, when, about, ...(about && !own ? { offered: true as const } : {}), ...(next ? { next } : {}), around: /around|about|cerca|volta de|solst|equin|~/i.test(when), year, ...(last ? { last: plain(last) } : {}) };
}

/** What the phone app needs for the same page: the decks, with each note's place, the days' properties and the other folders. */
export interface PhoneSpirit {
  decks: { folder: string; name: string; kind: DeckKind; habit?: string; notes: { note: string; group?: string; suit?: Suit }[] }[];
  keys: [string, string][];
  /** What is celebrated, for the notes that don't say it. */
  about?: Record<string, string>;
  wheel?: string;
  practices?: string;
  study?: string;
}
export async function phoneSpirit(c: C, divider: string): Promise<PhoneSpirit> {
  const { folders } = await inside(c.vaultPath, divider);
  const decks = await Promise.all(folders.flatMap((folder) => {
    const kind = kindOf(folder) ? undefined : deckKind(c, folder);
    return kind ? [deckNotes(c.vaultPath, folder).then(async ({ notes }) => {
      const texts = (await Promise.all(notes.map(async (note) => ({ note, text: await read(c, note) })))).filter((n) => !isGuide(n.text));
      const habit = habitFor(c, folder, kind);
      return { folder, name: folderLabel(path.posix.basename(folder)).name, kind, ...(habit ? { habit } : {}), notes: inOrder(folder, kind, texts).map(({ note, group, suit }) => ({ note, ...(group ? { group } : {}), ...(suit ? { suit } : {}) })) };
    })] : [];
  }));
  const at = (k: Folder) => folders.find((f) => kindOf(f) === k);
  const [wheel, practices, study] = [at('wheel'), at('practices'), at('study')];
  const offered = wheel ? (await Promise.all((await inside(c.vaultPath, wheel)).notes.map(async (note) => {
    const text = await read(c, note);
    return isGuide(text) || aboutOf(text) ? [] : [[note, sabbatAbout(label(nameOf(note)), c.language)] as const];
  }))).flat().filter(([, says]) => says) : [];
  return { decks: runesFirst(decks), keys: [...drawKeys(c)], ...(offered.length ? { about: Object.fromEntries(offered) } : {}), ...(wheel ? { wheel } : {}), ...(practices ? { practices } : {}), ...(study ? { study } : {}) };
}
const runesFirst = <T extends { kind: DeckKind }>(decks: T[]): T[] => [...decks.filter((d) => d.kind === 'runes'), ...decks.filter((d) => d.kind !== 'runes')];

/** The folders things are drawn from, the runes first; and the readings kept in them. */
async function readDecks(c: C, folders: string[], today: string): Promise<{ decks: Deck[]; readings: string[] }> {
  const found = await Promise.all(folders.flatMap((folder) => {
    const kind = deckKind(c, folder);
    return kind ? [deckNotes(c.vaultPath, folder).then(async ({ notes, readings }) => ({
      folder, kind, readings, notes: (await Promise.all(notes.map(async (note) => ({ note, text: await read(c, note) })))).filter((n) => !isGuide(n.text)),
    }))] : [];
  }));
  const all = found.flatMap((d) => d.notes);
  const [drawn, covers] = await Promise.all([draws(c, all.map((n) => n.note), today), pictures(c, all)]);
  const decks = found.map(({ folder, kind, notes }) => {
    const its = new Set(notes.map((n) => n.note));
    const days = drawn.filter((d) => its.has(d.note));
    return {
      folder, kind, name: folderLabel(path.posix.basename(folder)).name,
      all: inOrder(folder, kind, notes).map(({ text, ...n }) => ({ ...n, sign: signOf(text), ...(covers[n.note] ? { cover: covers[n.note] } : {}), days: days.filter((d) => d.note === n.note).length })),
      drawn: days.slice(0, 8).map(({ date, day, note }) => ({ date, day, note })),
      habit: days[0]?.habit ?? habitFor(c, folder, kind),
    };
  });
  return { decks: runesFirst(decks), readings: found.flatMap((d) => d.readings) };
}

export async function readSpirit(c: C, divider: unknown, now: Date): Promise<SpiritPage> {
  const folder = await mustBeDivider(c, divider);
  const today = localDate(now);
  const own = await inside(c.vaultPath, folder);
  const find = (k: Folder) => own.folders.find((f) => kindOf(f) === k);
  const texts = async (dir: string, deep: boolean) => Promise.all((await (deep ? under : inside)(c.vaultPath, dir)).notes.map(async (note) => ({ note, text: await read(c, note) })));
  const [wheel, practices, study] = [find('wheel'), find('practices'), find('study')];
  const { decks, readings } = await readDecks(c, own.folders.filter((f) => !kindOf(f)), today);
  const practised = practices ? (await texts(practices, true)).filter((n) => !isGuide(n.text)) : [];
  const about = new Map(practised.map((n) => [n.note, n.text]));
  const heads = await Promise.all(own.notes.map(async (note) => ({ note, text: await read(c, note) })));
  const holder = heads.find((n) => !isGuide(n.text) && STUDYING.test(withoutAsides(n.text)));
  const rest = await Promise.all(own.folders.filter((f) => ![wheel, practices, study, ...decks.map((d) => d.folder)].includes(f)).map((f) => under(c.vaultPath, f)));
  return {
    notes: await itemsOf(c.vaultPath, own.notes),
    decks,
    wheel: wheel ? (await texts(wheel, false)).filter((n) => !isGuide(n.text)).map((n) => sabbat(n.note, n.text, today, c.language)).sort((a, b) => (a.next ?? '9').localeCompare(b.next ?? '9') || byName(a.name, b.name)) : null,
    practices: practices ? (await datedNotes(c, practised.map((n) => n.note))).sort(latest).map((n) => ({ ...n, type: said(about.get(n.note)!, 'type'), moon: MOON_KEYS.map((k) => said(about.get(n.note)!, k)).find(Boolean) ?? '', about: aboutOf(about.get(n.note)!) })) : null,
    study: study ? (await itemsOf(c.vaultPath, (await under(c.vaultPath, study)).notes)).sort(newestFirst) : null,
    studying: holder ? { note: holder.note, text: STUDYING.exec(holder.text)![2].trim() } : null,
    others: (await itemsOf(c.vaultPath, [...readings, ...rest.flatMap((r) => r.notes)])).sort(newestFirst),
    moon: { names: moonNames(c.language), today: moonOn(today) },
  };
}

// --- Writing -------------------------------------------------------------------------------------------------

/** The note with what's being studied, as typed; `was` is what the page showed. */
export function studyingSet(text: string, value: unknown, was: unknown): string {
  const m = STUDYING.exec(text);
  if (!m || m[2].trim() !== oneLine(was)) throw new NoteError('This was changed in the meantime. Open the page again.');
  const next = oneLine(value).replaceAll('%%', '%');
  return text.slice(0, m.index) + `${m[1]} ${next}` + text.slice(m.index + m[0].length);
}

/** A sabbat's note with a celebration, the newest year first; more of a year that is there already goes under it. */
export function celebrationIn(text: string, body: any, language: Config['language']): string {
  const year = String(body?.year ?? '').trim();
  const did = oneLine(body?.did).replaceAll('%%', '%');
  const how = typed(body?.how).filter((l, i, all) => l || all.length > 1);
  if (!/^(19|20)\d{2}$/.test(year)) throw new NoteError('Write the year with four numbers.');
  if (!did && !how.length) throw new NoteError('Write something first.');
  const eol = eolOf(text);
  if (!partOf(text, CELEBRATIONS)) text = `${text.trimEnd()}${eol}${eol}## ${language === 'pt' ? 'Celebrações' : 'Celebrations'}${eol}`;
  const { lines, from, to } = partOf(text, CELEBRATIONS)!;
  const seen = withoutAsides(text).split(/\r?\n/);
  const years = seen.flatMap((l, i) => {
    const y = i >= from && i < to && /^###\s+(\d{4})\b/.exec(l)?.[1];
    return y ? [{ at: i, year: y }] : [];
  });
  const same = years.findIndex((y) => y.year === year);
  const older = years.find((y) => y.year < year);
  let at = same >= 0 ? years[same + 1]?.at ?? to : older?.at ?? to;
  while (at > from && !lines[at - 1].trim()) at--;
  const said = same >= 0 ? ['', ...(did ? [did.replace(/^#/, '\\#')] : []), ...how] : ['', `### ${year}${did ? ` · ${did}` : ''}`, ...how];
  // Nothing between the heading and the first one: as the other parts of the note are.
  if (at === from) said.shift();
  const blank = at < lines.length && lines[at].trim() ? [''] : [];
  lines.splice(at, 0, ...said, ...blank);
  return lines.join(eol) + (lines.at(-1) ? eol : '');
}

/** A celebration's note with what is celebrated under its title, and a place for one's own notes when it has none. */
export function explained(text: string, note: string, language: Config['language']): string {
  const about = sabbatAbout(label(nameOf(note)), language);
  if (!about || aboutOf(text)) throw new NoteError('This was changed in the meantime. Open the page again.');
  const eol = eolOf(text);
  const own = withoutAsides(text).split(/\r?\n/).some((l) => /^##\s/.test(l) && !CELEBRATIONS.test(folderLabel(l.replace(/^##\s+/, '').trim()).name));
  if (!own) {
    const heading = `## ${language === 'pt' ? 'As minhas notas' : 'My notes'}`;
    const p = partOf(text, CELEBRATIONS);
    if (p) {
      p.lines.splice(p.from - 1, 0, heading, '');
      text = p.lines.join(eol);
    } else text = `${text.trimEnd()}${text.trim() ? eol + eol : ''}${heading}${eol}`;
  }
  return withAbout(text, about);
}

const inFolder = async (c: Where, divider: unknown, kind: Folder): Promise<string> => {
  const at = (await inside(c.vaultPath, await mustBeDivider(c, divider))).folders.find((f) => kindOf(f) === kind);
  if (!at) throw new NoteError('This folder is not in the vault any more.');
  return at;
};
const titled = (v: unknown) => {
  const name = safeName(oneLine(v, 80)).replace(/^[\s.]+/, '');
  if (!name) throw new NoteError('Give the note a name.');
  return name;
};

const PRACTICE = /^(practice|pr[áa]tica)$/i;
const practiceText = (pt: boolean) => `---\ndate: \ntype: \nmoon_phase: \n---\n# {{title}}\n\n${(pt ? ['Intenção', 'O que usei', 'O que fiz', 'Como correu'] : ['Intention', 'What I used', 'What I did', 'How it went']).map((h) => `## ${h}\n`).join('\n')}`;
const moonKey = (text: string) => MOON_KEYS.find((k) => readProperty(text, k) !== undefined) ?? MOON_KEYS[0];

/** What addPractice and addStudy make, for the phone app. */
export async function spiritMakes(c: C, divider: string): Promise<Make[]> {
  const { folders } = await inside(c.vaultPath, divider);
  const at = (kind: Folder) => folders.find((f) => kindOf(f) === kind);
  const [practices, study] = [at('practices'), at('study')];
  const own = (await templatesOf(c)).find((t) => PRACTICE.test(t.name));
  const text = own?.text || practiceText(c.language === 'pt');
  return [
    ...(practices ? [{ kind: 'practice', folder: practices, ...(own?.text ? { template: own.note } : { templateText: text }), dated: true, set: { date: '{{date:YYYY-MM-DD}}' }, moon: { key: moonKey(text), names: moonNames(c.language) } }] : []),
    ...(study ? [{ kind: 'study', folder: study }] : []),
  ];
}

/** Makes a practice's note from the Practice template, its day before its name, with the moon's phase. */
export async function addPractice(c: C, body: any, now: Date): Promise<string> {
  const dir = await inFolder(c, body?.divider, 'practices');
  const name = titled(body?.title);
  const date = oneLine(body?.date) || localDate(now);
  if (!isDate(date)) throw new NoteError('Choose the day.');
  const names = moonNames(c.language);
  const moon = names.includes(body?.moon) ? body.moon : names[moonOn(date)];
  const template = (await templatesOf(c)).find((t) => PRACTICE.test(t.name))?.text || practiceText(c.language === 'pt');
  const formats = templateFormats(await fs.readFile(templatesJsonPath(c.vaultPath), 'utf8').catch(() => null));
  const type = oneLine(body?.type, 60);
  return createIn(c, dir, `${date} ${name}`, (title) => {
    const text = fillTemplate(template, { title, date, now, ...formats });
    return withProperties(withAbout(text, body?.about), { date, ...(type ? { type: yaml(type) } : {}), [moonKey(text)]: moon });
  });
}

const deckIn = async (c: C, body: any): Promise<string> => {
  const { folders } = await inside(c.vaultPath, await mustBeDivider(c, body?.divider));
  const deck = folders.find((f) => f === body?.deck && !kindOf(f) && deckKind(c, f));
  if (!deck) throw new NoteError('This folder is not in the vault any more.');
  return deck;
};

/** Makes a note in a folder things are drawn from: a card, a rune. */
export async function addDrawn(c: C, body: any): Promise<string> {
  return createIn(c, await deckIn(c, body), titled(body?.title), () => '');
}

/** Makes the cards a tarot doesn't have yet, each with its explanation (tarot.ts); the ones there stay as they are. */
export async function fillTarot(c: C, body: any): Promise<number> {
  const deck = await deckIn(c, body);
  if (deckKind(c, deck) !== 'tarot') throw new NoteError('Only a tarot can be filled in.');
  const place = (card: { suit: Suit; at: number } | null) => card && `${card.suit} ${card.at}`;
  const has = new Set((await deckNotes(c.vaultPath, deck)).notes.map((n) => place(tarotCard(nameOf(n)))));
  const io = new VaultIO(false, () => {});
  let made = 0;
  for (const card of tarotNotes(c.language)) {
    if (!has.has(place(card)) && (await io.create(path.join(c.vaultPath, deck, `${card.name}.md`), card.text))) made++;
  }
  return made;
}

/** Makes a note in the study folder. */
export async function addStudy(c: Where, body: any): Promise<string> {
  const dir = await inFolder(c, body?.divider, 'study');
  return createIn(c, dir, titled(body?.title), () => '');
}
