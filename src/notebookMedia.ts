// SPDX-License-Identifier: GPL-3.0-or-later
// What you watched, read, played or listened to today, written down from the notebook: the title goes to the day's list
// (dailyMedia.ts) and has a note in the media folder, made here from the Media template when there's none, as the
// service does for a listed title (listedMedia.ts), but with the type and the status you said. The service's next
// refresh fills in its card and cover. A project worked on goes to the day's `making` (making.ts), and has its note already.

import type { Config } from './config.ts';
import { safeName } from './capture.ts';
import { addDayMedia, DAILY_MEDIA_FIELDS, dayMediaItems, FIELD_OF_TYPE, linkTarget, mediaKey } from './dailyMedia.ts';
import { localDate } from './dates.ts';
import { texts } from './i18n.ts';
import { dayMaking, MAKING_PROPERTY } from './making.ts';
import { nameKey, notesNamed } from './listedMedia.ts';
import { mediaNotes } from './mediaDetails.ts';
import { ALBUM, ARTIST, folderFor, mediaNoteText } from './mediaLink.ts';
import { type Cover, MEDIA_KINDS, PAUSED, pictures } from './notebook.ts';
import { NoteError } from './noteEditor.ts';
import { inProgress, vaultNotes } from './projects.ts';
import { mediaKeys, mediaType } from './settings/vaultRequirements.ts';
import { readProperty, setOrAddProperties } from './vault/frontmatter.ts';
import { VaultIO } from './vault/io.ts';
import { dailyNote, join, vaultFile } from './vault/roles.ts';

type Where = Pick<Config, 'vaultPath' | 'vault' | 'language'>;
type Kind = (typeof MEDIA_KINDS)[number] | 'project';

export interface KnownMedia {
  note: string;
  name: string;
  kind: Kind;
}

/** What a day's list has: with its note, how it stands, its stars and its cover, when there are any. */
export interface DayTitle extends Omit<KnownMedia, 'note'> {
  note?: string;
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

/** The titles with a media note and the projects, by name; and what the day's lists have, with its note when there's one. */
export async function dayMedia(c: Where, now: Date): Promise<{ known: KnownMedia[]; today: DayTitle[] }> {
  const io = new VaultIO(true, () => {});
  const t = texts(c.language);
  const known: KnownMedia[] = [];
  for (const note of c.vault.mediaFolder.trim() ? await mediaNotes(c as Config) : []) {
    const type = mediaType(readProperty((await io.read(vaultFile(c.vaultPath, note))) ?? '', mediaKeys(t).type) ?? '', t);
    if (type !== null) known.push({ note, name: nameOf(note), kind: MEDIA_KINDS[t.mediaTypes.indexOf(type)] });
  }
  known.push(...(await openProjects(c, io)));
  known.sort((a, b) => a.name.localeCompare(b.name));
  const day = (await io.read(vaultFile(c.vaultPath, dailyNote(c.vault, localDate(now))))) ?? '';
  const today = await Promise.all(dayMediaItems(day).map(async (item): Promise<DayTitle> => {
    const target = linkTarget(item);
    const its = target && known.find((k) => k.kind !== 'project' && (target.includes('/') ? mediaKey(k.note) === mediaKey(target) : nameKey(k.note) === nameKey(target)));
    if (!its) return { name: target ? target.split('/').at(-1)! : item, kind: 'other' };
    const text = (await io.read(vaultFile(c.vaultPath, its.note))) ?? '';
    const status = (readProperty(text, mediaKeys(t).status) ?? '').trim();
    const rating = Math.round(Number((readProperty(text, mediaKeys(t).rating) ?? '').replace(',', '.')));
    const cover = (await pictures(c, [{ note: its.note, text }]))[its.note];
    return { ...its, ...(status ? { status } : {}), ...(rating >= 1 && rating <= 5 ? { rating } : {}), ...(cover ? { cover } : {}) };
  }));
  // A project may be finished by now, or have no status: its note is found by its name all the same.
  const made = dayMaking(day).map((item) => ({ item, target: linkTarget(item) }));
  const named = made.length ? await notesNamed(c.vaultPath, new Set(made.flatMap((m) => (m.target ? [nameKey(m.target)] : [])))) : new Map<string, string[]>();
  for (const { item, target } of made) {
    const there = (target && named.get(nameKey(target))) || [];
    const note = there.find((n) => mediaKey(n) === mediaKey(target!)) ?? there.find((n) => known.some((k) => k.kind === 'project' && k.note === n)) ?? there[0];
    const cover = note && (await pictures(c, [{ note, text: (await io.read(vaultFile(c.vaultPath, note))) ?? '' }]))[note];
    today.push({ name: target ? nameOf(target) : item, kind: 'project', ...(note ? { note } : {}), ...(cover ? { cover } : {}) });
  }
  return { known, today };
}

export interface Seen {
  kind?: unknown;
  title?: unknown;
  finished?: unknown;
  /** 1 to 5. */
  rating?: unknown;
}

/** `change` changes a note there already, joining what others changed meanwhile (noteEditor.ts). */
export async function addMedia(c: Where, seen: Seen, now: Date, change: (note: string, to: (text: string) => string) => Promise<unknown>): Promise<{ note: string; made: boolean }> {
  const project = seen.kind === 'project';
  const type = MEDIA_KINDS.indexOf(seen.kind as (typeof MEDIA_KINDS)[number]);
  const field = project ? MAKING_PROPERTY : FIELD_OF_TYPE[type];
  if (!field) throw new NoteError('Unknown kind of media.');
  const title = safeName(typeof seen.title === 'string' ? seen.title : '');
  if (!title) throw new NoteError('Write its title first.');
  const rating = Number(seen.rating) || 0;
  if (![0, 1, 2, 3, 4, 5].includes(rating)) throw new NoteError('The rating is from 1 to 5.');
  if (!project && !c.vault.mediaFolder.trim()) throw new NoteError('There is no media folder in the settings.');
  const io = new VaultIO(false, () => {});
  const t = texts(c.language);
  const k = mediaKeys(t);
  const today = localDate(now);
  const day = dailyNote(c.vault, today);
  const dayText = await io.read(vaultFile(c.vaultPath, day));
  if (dayText === null) throw new NoteError('Today’s note isn’t there yet.');
  if (addDayMedia(dayText, field, '[[x]]') === null) throw new NoteError('Today’s note has no properties to write in.');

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

  const word = DAILY_MEDIA_FIELDS.indexOf(field);
  // As the service does: an album is listened to in a day, and an artist is never finished.
  const finished = type === ALBUM || (type !== ARTIST && seen.finished === true);
  const stars: Record<string, string> = rating && finished ? { [k.rating]: String(rating) } : {};
  const states = (text: string): Record<string, string> => {
    if (type === ARTIST) return {};
    const get = (key: string) => (readProperty(text, key) ?? '').trim();
    const status = get(k.status).toLowerCase();
    // Again, after finishing it: the day it was finished first stays.
    if (t.mediaStatus.done.includes(status)) return stars;
    const start: Record<string, string> = get(k.start) ? {} : { [k.start]: today };
    if (finished) return { [k.status]: t.mediaStatus.done[word], ...start, [k.end]: today, ...stars };
    return t.mediaStatus.now.includes(status) ? start : { [k.status]: t.mediaStatus.now[word], ...start };
  };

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
  if (note) {
    await change(note, (text) => setOrAddProperties(text, states(text)) ?? text);
  } else {
    const text = await mediaNoteText(c, io, name, type, now);
    note = join(await folderFor(c, io, type, notes, type === ARTIST ? name : undefined), `${name}.md`);
    // The template's own status and dates are for a title just wanted.
    const values = { ...states(setOrAddProperties(text, { [k.status]: '', [k.start]: '' }) ?? text) };
    if (!(await io.create(vaultFile(c.vaultPath, note), setOrAddProperties(text, values) ?? text))) throw new NoteError('There is another note with this name.');
  }
  // The note first: the service makes one of its own for a listed title without one.
  const link = `[[${note.split('/').at(-1)!.replace(/\.md$/i, '')}]]`;
  await change(day, (text) => addDayMedia(text, field, link) ?? text);
  return { note, made };
}
