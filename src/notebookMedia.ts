// SPDX-License-Identifier: GPL-3.0-or-later
// What you watched, read, played or listened to today, written down from the notebook: the title goes to the day's list
// (dailyMedia.ts) and has a note in the media folder, made here from the Media template when there's none, as the
// service does for a listed title (listedMedia.ts), but with the type and the status you said. The service's next
// refresh fills in its card and cover. A project worked on goes to the day's `making` (making.ts), and has its note
// already; what was cooked goes to its `cooking` (cooking.ts), with a recipe's note, begun here when there's none.

import type { Config } from './config.ts';
import { linkAlias } from './agenda.ts';
import { safeName } from './capture.ts';
import { COOKING_PROPERTY, dayCooking } from './cooking.ts';
import { addDayMedia, DAILY_MEDIA_FIELDS, dayMediaItems, FIELD_OF_TYPE, linkTarget, mediaKey } from './dailyMedia.ts';
import { localDate } from './dates.ts';
import { type Texts, texts } from './i18n.ts';
import { liveplayFolder, liveplayText, systemOf, systemsAndLiveplays } from './liveplay.ts';
import { dayMaking, MAKING_PROPERTY } from './making.ts';
import { nameKey, notesNamed } from './listedMedia.ts';
import { mediaNotes, shownTitle } from './mediaDetails.ts';
import { ALBUM, ARTIST, folderFor, mediaNoteText } from './mediaLink.ts';
import { chapters, type Cover, createIn, dividerPages, MEDIA_KINDS, mustBeDivider, PAUSED, pictures, PLAY_KEYS } from './notebook.ts';
import { NoteError } from './noteEditor.ts';
import { textFor } from './notebookTemplates.ts';
import { inProgress, vaultNotes } from './projects.ts';
import { recipeTemplate } from './recipeTemplate.ts';
import { mediaKeys, mediaType } from './settings/vaultRequirements.ts';
import { readProperty, setOrAddProperties } from './vault/frontmatter.ts';
import { VaultIO } from './vault/io.ts';
import { dailyNote, join, vaultFile } from './vault/roles.ts';

type Where = Pick<Config, 'vaultPath' | 'vault' | 'language'>;
type WithSections = Where & Pick<Config, 'stateDir' | 'taskLists'> & Partial<Pick<Config, 'habits'>>;
type Kind = (typeof MEDIA_KINDS)[number] | 'project' | 'liveplay' | 'recipe';

export interface KnownMedia {
  note: string;
  name: string;
  kind: Kind;
  /** An actual play's game. */
  system?: string;
}

/** What a day's list has: with its note, how it stands, its stars and its cover, when there are any. */
export interface DayTitle extends Omit<KnownMedia, 'note'> {
  note?: string;
  /** An album's artist: its name is said without it. */
  creator?: string;
  status?: string;
  /** 1 to 5. */
  rating?: number;
  cover?: Cover;
}

const nameOf = (note: string) => note.split('/').at(-1)!.replace(/\.md$/i, '');

/** The projects in progress or paused, anywhere in the vault. */
async function openProjects(c: Where, io: VaultIO): Promise<KnownMedia[]> {
  const out: KnownMedia[] = [];
  for (const rel of await vaultNotes(c)) {
    const text = (await io.read(vaultFile(c.vaultPath, `${rel}.md`))) ?? '';
    if (inProgress(text) || PAUSED.test((readProperty(text, 'status') ?? '').trim())) out.push({ note: `${rel}.md`, name: nameOf(rel), kind: 'project' });
  }
  return out;
}

/** The recipes' sections, and the recipes in them. */
async function allRecipes(c: WithSections): Promise<{ sections: string[]; recipes: KnownMedia[] }> {
  const sections = (await dividerPages(c)).filter((d) => d.kind === 'recipes' && !d.archive && d.folder).map((d) => d.folder);
  const notes = (await Promise.all(sections.map((s) => chapters(c, s)))).flat().flatMap((ch) => ch.notes);
  return { sections, recipes: notes.map((n) => ({ note: n.note, name: nameOf(n.note), kind: 'recipe' })) };
}

/** The titles with a media note, the actual plays, the projects and the recipes, by name; the games' systems; whether there is a section of recipes; and what the day's lists have, with its note when there's one. */
export async function dayMedia(c: WithSections, now: Date): Promise<{ known: KnownMedia[]; systems: string[]; cooks: boolean; today: DayTitle[] }> {
  const io = new VaultIO(true, () => {});
  const t = texts(c.language);
  const known: KnownMedia[] = [];
  for (const note of c.vault.mediaFolder.trim() ? await mediaNotes(c as Config) : []) {
    const type = mediaType(readProperty((await io.read(vaultFile(c.vaultPath, note))) ?? '', mediaKeys(t).type) ?? '', t);
    if (type !== null) known.push({ note, name: nameOf(note), kind: MEDIA_KINDS[t.mediaTypes.indexOf(type)] });
  }
  const rpgs = await systemsAndLiveplays(c as Config, io);
  for (const l of rpgs.liveplays) {
    const system = systemOf(l, rpgs.systems);
    known.push({ note: l.rel, name: nameOf(l.rel), kind: 'liveplay', ...(system ? { system } : {}) });
  }
  known.push(...(await openProjects(c, io)));
  const { sections, recipes } = await allRecipes(c);
  known.push(...recipes);
  known.sort((a, b) => a.name.localeCompare(b.name));
  const day = (await io.read(vaultFile(c.vaultPath, dailyNote(c.vault, localDate(now))))) ?? '';
  const today = await Promise.all(dayMediaItems(day).map(async (item): Promise<DayTitle> => {
    const target = linkTarget(item);
    const its = target && known.find((k) => k.kind !== 'project' && k.kind !== 'recipe' && (target.includes('/') ? mediaKey(k.note) === mediaKey(target) : nameKey(k.note) === nameKey(target)));
    if (!its) return { name: target ? target.split('/').at(-1)! : item, kind: 'other' };
    const text = (await io.read(vaultFile(c.vaultPath, its.note))) ?? '';
    const keys = its.kind === 'liveplay' ? PLAY_KEYS : mediaKeys(t);
    const status = (readProperty(text, keys.status) ?? '').trim();
    const rating = Math.round(Number((readProperty(text, keys.rating) ?? '').replace(',', '.')));
    const cover = (await pictures(c, [{ note: its.note, text }]))[its.note];
    const { name, by } = shownTitle(its.note, text, t);
    return { ...its, name, ...(by ? { creator: by } : {}), ...(status ? { status } : {}), ...(rating >= 1 && rating <= 5 ? { rating } : {}), ...(cover ? { cover } : {}) };
  }));
  // A project may be finished by now, or have no status: its note is found by its name all the same.
  const made = [...dayMaking(day).map((item) => ({ item, kind: 'project' as Kind })), ...dayCooking(day).map((item) => ({ item, kind: 'recipe' as Kind }))]
    .map((m) => ({ ...m, target: linkTarget(m.item) }));
  const named = made.length ? await notesNamed(c.vaultPath, new Set(made.flatMap((m) => (m.target ? [nameKey(m.target)] : [])))) : new Map<string, string[]>();
  for (const { item, kind, target } of made) {
    const there = (target && named.get(nameKey(target))) || [];
    const note = there.find((n) => mediaKey(n) === mediaKey(target!)) ?? there.find((n) => known.some((k) => k.kind === kind && k.note === n)) ?? there[0];
    const cover = note && (await pictures(c, [{ note, text: (await io.read(vaultFile(c.vaultPath, note))) ?? '' }]))[note];
    today.push({ name: target ? nameOf(target) : item, kind, ...(note ? { note } : {}), ...(cover ? { cover } : {}) });
  }
  return { known, systems: rpgs.systems.map((s) => s.name).sort((a, b) => a.localeCompare(b)), cooks: sections.length > 0, today };
}

export interface Seen {
  kind?: unknown;
  title?: unknown;
  finished?: unknown;
  /** 1 to 5. */
  rating?: unknown;
  /** The game of an actual play with no note yet. */
  system?: unknown;
  /** The recipe that was cooked, from its own page: its name may be another's too. */
  note?: unknown;
}

/** An actual play is watched or listened to: which list it goes in. Its note is the same one. */
const PLAYS: Record<string, 'watching' | 'listening'> = { liveplay: 'watching', liveplayHeard: 'listening' };

/** The properties of a title's note that change when it goes on or is finished. `word`: its list's place among the statuses. */
function titleStates(text: string, k: typeof PLAY_KEYS, s: Texts['mediaStatus'], word: number, finished: boolean, rating: number, today: string): Record<string, string> {
  const get = (key: string) => (readProperty(text, key) ?? '').trim();
  const stars: Record<string, string> = rating && finished ? { [k.rating]: String(rating) } : {};
  const status = get(k.status).toLowerCase();
  // Again, after finishing it: the day it was finished first stays.
  if (s.done.includes(status)) return stars;
  const start: Record<string, string> = get(k.start) ? {} : { [k.start]: today };
  if (finished) return { [k.status]: s.done[word], ...start, [k.end]: today, ...stars };
  return s.now.includes(status) ? start : { [k.status]: s.now[word], ...start };
}

/**
 * A new title on a shelf, from its "New note": with its type, so that it's among the covers and not with the other notes.
 * It starts from the section's own template, or from the Media one. In the media folder it goes where the others of its
 * type are; on another shelf, in that section. Returns its path in the vault.
 */
export async function newTitle(c: Where & Pick<Config, 'stateDir'>, folder: unknown, title: unknown, kind: unknown, now: Date): Promise<string> {
  const type = MEDIA_KINDS.indexOf(kind as (typeof MEDIA_KINDS)[number]);
  if (type < 0) throw new NoteError('Unknown kind of media.');
  const name = safeName(typeof title === 'string' ? title : '').replace(/^[\s.]+/, '');
  if (!name) throw new NoteError('Give the note a name.');
  const section = await mustBeDivider(c, folder);
  const io = new VaultIO(true, () => {});
  const t = texts(c.language);
  const k = mediaKeys(t);
  const own = type === ARTIST ? '' : (await textFor(c, section, now))(name);
  const text = own || (await mediaNoteText(c, io, name, type, now));
  // Wanted until it says otherwise, as a title shared from the phone. An artist has no status.
  const wanted = type !== ARTIST && !(readProperty(text, k.status) ?? '').trim();
  const values = { [k.type]: t.mediaTypes[type], ...(wanted ? { [k.status]: t.mediaStatus.want } : {}) };
  // Null when they are there already, too: only a template without properties needs them on top.
  const whole = setOrAddProperties(text, values) ?? (readProperty(text, k.type) !== undefined ? text : `---\n${Object.entries(values).map(([key, v]) => `${key}: ${v}`).join('\n')}\n---\n${text}`);
  const media = c.vault.mediaFolder.split(/[\\/]/).filter(Boolean).join('/');
  const dir = media && `${media}/`.startsWith(`${section}/`) ? await folderFor(c, io, type, await mediaNotes(c as Config), type === ARTIST ? name : undefined) : section;
  return createIn(c, dir, name, () => whole);
}

/** `change` changes a note there already, joining what others changed meanwhile (noteEditor.ts). */
export async function addMedia(c: WithSections, seen: Seen, now: Date, change: (note: string, to: (text: string) => string) => Promise<unknown>): Promise<{ note: string; made: boolean }> {
  const project = seen.kind === 'project';
  const cooked = seen.kind === 'recipe';
  const type = MEDIA_KINDS.indexOf(seen.kind as (typeof MEDIA_KINDS)[number]);
  const heard = typeof seen.kind === 'string' && Object.hasOwn(PLAYS, seen.kind) ? PLAYS[seen.kind] : null;
  const field = project ? MAKING_PROPERTY : cooked ? COOKING_PROPERTY : (heard ?? FIELD_OF_TYPE[type]);
  if (!field) throw new NoteError('Unknown kind of media.');
  const title = safeName(typeof seen.title === 'string' ? seen.title : '');
  if (!title) throw new NoteError('Write its title first.');
  const rating = Number(seen.rating) || 0;
  if (![0, 1, 2, 3, 4, 5].includes(rating)) throw new NoteError('The rating is from 1 to 5.');
  if (!project && !cooked && !heard && !c.vault.mediaFolder.trim()) throw new NoteError('There is no media folder in the settings.');
  const io = new VaultIO(false, () => {});
  const t = texts(c.language);
  const k = mediaKeys(t);
  const today = localDate(now);
  const day = dailyNote(c.vault, today);
  const dayText = await io.read(vaultFile(c.vaultPath, day));
  if (dayText === null) throw new NoteError('Today’s note isn’t there yet.');
  if (addDayMedia(dayText, field, '[[x]]') === null) throw new NoteError('Today’s note has no properties to write in.');

  if (field === COOKING_PROPERTY) {
    if (c.habits?.some((h) => h.property === COOKING_PROPERTY)) throw new NoteError('A habit is kept in “cooking” already: give it another property first.');
    const { sections, recipes } = await allRecipes(c);
    const known = typeof seen.note === 'string';
    const its = recipes.filter((r) => (known ? r.note === seen.note : nameKey(r.note) === nameKey(title)));
    if (its.length > 1) throw new NoteError('More than one recipe has this name: say it from the one you cooked, in Cook.');
    if (!its.length && (known || !sections.length)) throw new NoteError('This recipe isn’t in a section of recipes.');
    const note = its[0]?.note ?? (await createIn(c, sections[0], title, await textFor(c, sections[0], now, recipeTemplate(c.language, c.vault.dailyFolder))));
    const name = nameOf(note);
    const alone = ((await notesNamed(c.vaultPath, new Set([nameKey(name)]))).get(nameKey(name)) ?? []).length < 2;
    await change(day, (text) => addDayMedia(text, field, alone ? `[[${name}]]` : `[[${note.replace(/\.md$/i, '')}|${name}]]`) ?? text);
    return { note, made: !its.length };
  }

  if (field === MAKING_PROPERTY) {
    const its = (await openProjects(c, io)).filter((p) => nameKey(p.note) === nameKey(title));
    if (!its.length) throw new NoteError('There is no project in progress with this name.');
    if (its.length > 1) throw new NoteError('More than one project has this name.');
    const { note, name } = its[0];
    // By its path when another note has the name too: a link alone would find either.
    const alone = ((await notesNamed(c.vaultPath, new Set([nameKey(name)]))).get(nameKey(name)) ?? []).length < 2;
    await change(day, (text) => addDayMedia(text, field, alone ? `[[${name}]]` : `[[${note.replace(/\.md$/i, '')}|${name}]]`) ?? text);
    return { note, made: false };
  }

  if (heard) {
    const { systems, liveplays } = await systemsAndLiveplays(c as Config, io);
    const asked = typeof seen.system === 'string' ? seen.system.trim() : '';
    const same = liveplays.filter((l) => nameKey(l.rel) === nameKey(title) && (!asked || nameKey(systemOf(l, systems)) === nameKey(asked)));
    if (same.length > 1) throw new NoteError('More than one actual play has this name: choose its game.');
    const states = (text: string) => titleStates(text, PLAY_KEYS, t.mediaStatus, DAILY_MEDIA_FIELDS.indexOf(heard), seen.finished === true, rating, today);
    let note = same[0]?.rel;
    const made = !note;
    const named = async (name: string) => (await notesNamed(c.vaultPath, new Set([nameKey(name)]))).get(nameKey(name)) ?? [];
    if (note) {
      await change(note, (text) => setOrAddProperties(text, states(text)) ?? text);
    } else {
      const system = systems.find((s) => nameKey(s.name) === nameKey(asked));
      if (!system) throw new NoteError('Choose the game it plays.');
      // A link finds a note by its name: another note's name (a film's) gets the game's before it.
      const name = (await named(title)).length ? safeName(`${system.name} - ${title}`) : title;
      note = join(liveplayFolder(system), `${name}.md`);
      const text = setOrAddProperties(await liveplayText(c as Config, io, name, system.name, now), { status: '', start: '' })!;
      if ((await named(name)).length || !(await io.create(vaultFile(c.vaultPath, note), setOrAddProperties(text, states(text)) ?? text))) throw new NoteError('There is another note with this name.');
    }
    const name = nameOf(note);
    const link = (await named(name)).length < 2 ? `[[${name}]]` : `[[${note.replace(/\.md$/i, '')}|${name}]]`;
    await change(day, (text) => addDayMedia(text, heard, link) ?? text);
    return { note, made };
  }

  const word = DAILY_MEDIA_FIELDS.indexOf(field);
  // As the service does: an album is listened to in a day, and an artist is never finished.
  const finished = type === ALBUM || (type !== ARTIST && seen.finished === true);
  const states = (text: string): Record<string, string> => (type === ARTIST ? {} : titleStates(text, k, t.mediaStatus, word, finished, rating, today));

  // Its note. A link finds a note by its name: when the name is another note's (the book, for a film), it says its type.
  const notes = await mediaNotes(c as Config);
  let note: string | undefined;
  let name = title;
  for (const as of [title, `${title} (${t.mediaTypes[type]})`]) {
    const there = (await notesNamed(c.vaultPath, new Set([nameKey(as)]))).get(nameKey(as)) ?? [];
    for (const rel of there) {
      const its = notes.some((n) => mediaKey(n) === mediaKey(rel)) ? mediaType(readProperty((await io.read(vaultFile(c.vaultPath, rel))) ?? '', k.type) ?? '', t) : null;
      if (its === t.mediaTypes[type]) note = rel;
    }
    name = as;
    if (note || !there.length) break;
    if (as !== title) throw new NoteError('There is another note with this name.');
  }
  const made = !note;
  let called = '';
  if (note) {
    await change(note, (text) => {
      called = shownTitle(note!, text, t).name;
      return setOrAddProperties(text, states(text)) ?? text;
    });
  } else {
    const text = await mediaNoteText(c, io, name, type, now);
    note = join(await folderFor(c, io, type, notes, type === ARTIST ? name : undefined), `${name}.md`);
    // The template's own status and dates are for a title just wanted.
    const values = { ...states(setOrAddProperties(text, { [k.status]: '', [k.start]: '' }) ?? text) };
    if (!(await io.create(vaultFile(c.vaultPath, note), setOrAddProperties(text, values) ?? text))) throw new NoteError('There is another note with this name.');
  }
  // The note first: the service makes one of its own for a listed title without one.
  // An album's says the album alone, for Obsidian to show it so.
  const its = note.split('/').at(-1)!.replace(/\.md$/i, '');
  const link = `[[${its}${called && called !== its ? `|${linkAlias(called)}` : ''}]]`;
  await change(day, (text) => addDayMedia(text, field, link) ?? text);
  return { note, made };
}
