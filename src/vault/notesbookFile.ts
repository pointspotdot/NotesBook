// SPDX-License-Identifier: GPL-3.0-or-later
// NotesBook.json, at the vault root: the settings other NotesBook apps need, written by the service.
// The phone app reads it to know where its files go, and which note "Open Home" opens. It is visible (not a dot-file) so that the
// vault's sync (Syncthing, Git...: see vaultSync.ts) carries it to the phone like any other file.

import { readStatusProperty } from './phoneLog.ts';
import { appsByType } from '../apps.ts';
import type { Config } from '../config.ts';
import type { VaultIO } from './io.ts';
import { phoneStatusPath } from './layout.ts';
import { dividerPages, MEDIA_KINDS, windowLanguage } from '../notebook.ts';
import { type PhoneLinear, phoneLinear } from '../notebookIssues.ts';
import { localDate } from '../dates.ts';
import { type AheadEvent, loadState } from '../state.ts';
import { type Make, makesOf } from '../notebookMakes.ts';
import { type NewGames, newGames } from '../notebookGames.ts';
import { type PhoneArea, phoneAreas } from '../notebookArea.ts';
import { type PhoneSpirit, phoneSpirit } from '../notebookSpirit.ts';
import { dayLists } from '../dailyMedia.ts';
import { tasksOf } from '../habitTasks.ts';
import { OWN_PROJECT, OWN_RECIPE, ownTemplate } from '../notebookTemplates.ts';
import { liveplayTemplate, mediaKeys, mediaTypePatterns } from '../settings/vaultRequirements.ts';
import { detailKeys } from '../mediaDetails.ts';
import { type ProjectType, projectTypes } from '../projectTypes.ts';
import { templateFormats, templatesJsonPath } from './templates.ts';
import { join, mirrorNote, MONTH_TOKEN, phoneCoversFolder, phoneDataNote, phoneLogNote, trainingLogNote, TYPE_TOKEN, vaultFile } from './roles.ts';
import { PERIOD_LABEL, cycleOn } from '../cycle.ts';
import { healthHabits } from '../healthMonth.ts';
import { monthlyNotes } from '../monthlyNotes.ts';
import { type HabitDef, LOG_TYPES, mayBeUnknown, PHONE_TYPES, phoneTypesInUse, usersProperty } from '../habits.ts';
import { type PhoneMoves, phoneMoves } from '../phoneMoves.ts';
import { syncCommand } from '../vaultSync.ts';
import { texts } from '../i18n.ts';

export const NOTESBOOK_FILE = 'NotesBook.json';

/** The settings NotesBook.json is made from (the ones left out: as in a settings file without them). */
export type NotesbookFileSettings = Pick<Config, 'vault' | 'habits'> & Partial<Pick<Config, 'language' | 'vaultSync' | 'syncCommand' | 'taskLists' | 'tickLookbackDays' | 'apps' | 'healthTasks'>>;

/**
 * What NotesBook.json says for these settings. Kept in step with test/fixtures/notesbook.json.
 * `receivedSync`: the last sync the phone app's status file on this PC reports (its ultima_sincronizacao). The app
 * reads it back to know its files reached the PC, and then clears its "send to the PC" notification.
 * `capturesFile`: the app's file, in its folder, for what's shared to it (capture.ts), named in the vault's language.
 * `language`: what the app writes its files in (left out of the settings: Portuguese).
 * `sync`: how the vault reaches the PC (`method`), and the command that sends the app's files (`command`, left out when
 * the method has none): the app's Open Home runs it through Advanced URI.
 * `day`: what the app needs to show today's note and write in it: where it is, and what the note doesn't say of the
 * habits and the task lists, the template of a new day (`template`) and the property that says a note's day (`dateKey`). Its `language` is the notebook's own, which its Today on the phone speaks too. `choices`: by a text habit's property, the links it can be (notebookDay.ts).
 * `health`: with a health section, the files its numbers and its workouts are in (with YYYY-MM for the month), the
 * notes made each month and the medication's, when it is chosen, the
 * habits it shows and where their marks are, and where the period's days are, when the cycle is read.
 * `dividers`: the notebook's, in its order and without the ones turned off, for the app's tabs. `templates`: the
 * Templates plugin's formats, when it has its own, for the new notes the app makes from a divider's template.
 * `apps`: the user's own pages on media apps, for the app's Home.
 * `inbox`: the inbox's folder, for the app to list its notes and file them in the sections.
 * `reviews`: the weekly reviews' folder, for the week's page.
 * `linear`: with Linear, its teams and the states of their issues, and where the issues' notes are (notebookIssues.ts).
 * `who`: of who the events are with, what the notes don't say: today's that repeat (their lines, as lineKey has them), and
 * the next ones (whoAhead.ts); left out when there are none.
 * `moves`: what the app needs to ask for another name or place for a note, and how those went (phoneMoves.ts).
 */
export function notesbookFileContent(c: NotesbookFileSettings, receivedSync?: string, attention?: PhoneAttention[], choices: HabitLinks = {}, language?: string, dividers?: PhoneDivider[], templates: ReturnType<typeof templateFormats> = {}, moves?: PhoneMoves, linear?: PhoneLinear, who?: PhoneWho): string {
  const { folder, logFile, statusFile, dataFile } = c.vault.phone;
  // The Health Connect data the habits use: the app asks permission for these only. Steps and exercise go in
  // the monthly log; each other type in its own monthly file, named here.
  // And the period's days, when the cycle is read from the phone (cycle.ts).
  const dataTypes = [...phoneTypesInUse(c.habits), ...(cycleOn(c) && c.vault.cycle.phone ? (['period'] as const) : [])];
  const dataFiles = Object.fromEntries(
    dataTypes.filter((t) => !LOG_TYPES.includes(t)).map((t) => [t, dataFile.replaceAll(TYPE_TOKEN, PHONE_TYPES[t].label)]),
  );
  const capturesFile = texts(c.language ?? 'en').phoneCapturesFile;
  const phone = { folder, logFile, statusFile, capturesFile, dataTypes, dataFiles, ...(receivedSync ? { receivedSync } : {}) };
  const method = c.vaultSync ?? 'syncthing';
  const command = syncCommand(method, c.syncCommand);
  const sync = { method, ...(command ? { command } : {}) };
  const inbox = c.vault.inboxFolder.split(/[\\/]/).filter(Boolean).join('/');
  const reviews = c.vault.reviewsFolder.split(/[\\/]/).filter(Boolean).join('/');
  const apps = appsByType(c.apps, c.language ?? 'en');
  return JSON.stringify({ version: 1, language: c.language ?? 'en', phone, home: c.vault.homeNote, ...(inbox ? { inbox } : {}), ...(reviews ? { reviews } : {}), ...(apps.length ? { apps } : {}), day: { ...(language ? { language } : {}), ...phoneDay(c, choices) }, ...(dividers ? { dividers, media: phoneMedia(c) } : {}), ...(dividers?.some((d) => d.kind === 'health') ? { health: phoneHealth(c) } : {}), ...(templates.dateFormat || templates.timeFormat ? { templates } : {}), ...(moves ? { moves } : {}), ...(linear ? { linear } : {}), ...(who ? { who } : {}), sync, ...(attention?.length ? { attention } : {}) }, null, 2) + '\n';
}

/**
 * What the app needs for its shelf and its people's cards: the folder with the covers' copies (phoneCovers.ts), and the
 * vault's own words for a media note's properties, its statuses and its types (as patterns of what people write).
 */
function phoneMedia(c: NotesbookFileSettings): object {
  const t = texts(c.language ?? 'en');
  const { type, status, start, end, rating } = mediaKeys(t);
  const { cover, creator } = detailKeys(t);
  const s = t.mediaStatus;
  return {
    covers: phoneCoversFolder(c.vault), keys: { type, status, start, end, rating, cover, creator },
    shelves: { now: s.now, want: [s.want], done: s.done, dropped: [s.dropped] },
    // A new actual play starts from the vault's Liveplay template, or else from what it would be created with.
    plays: { template: join(c.vault.templatesFolder, 'Liveplay.md'), templateText: liveplayTemplate(t) },
    types: Object.fromEntries(mediaTypePatterns().map(([i, pattern]) => [MEDIA_KINDS[i], pattern])),
  };
}

/** What the app needs for its health page (notebookHealth.ts): the same files and marks as the PC's. */
function phoneHealth(c: NotesbookFileSettings): object {
  const marks = (type: string) => {
    const h = c.habits.find((x) => x.sources.some((s) => s.kind === 'phone' && s.dataType === type));
    const of = (name: string, t: { property: string; default: number }, rises = false) => ({ name, property: t.property, default: t.default, ...(rises ? { rises } : {}) });
    const levels = (h?.levels ?? []).flatMap((l) => (l.min ? [of(l.name, l.min, true)] : l.max ? [of(l.name, l.max)] : []));
    return levels.length ? levels : h?.done.target ? [of(h.name, h.done.target)] : [];
  };
  const { property, phone } = cycleOn(c) ? c.vault.cycle : {};
  return {
    training: trainingLogNote(c.vault, MONTH_TOKEN), log: phoneLogNote(c.vault, MONTH_TOKEN), sleep: phoneDataNote(c.vault, PHONE_TYPES.sleep.label, MONTH_TOKEN),
    months: monthlyNotes(c, MONTH_TOKEN).map((m) => m.note), ...(c.vault.medicationNote ? { medication: c.vault.medicationNote.replace(/\\/g, '/') } : {}),
    habits: healthHabits(c.habits).map((h) => h.property), ...(c.healthTasks?.length ? { tasks: c.healthTasks } : {}), marks: { steps: marks('steps'), sleep: marks('sleep') },
    ...(property || phone ? { cycle: { ...(property ? { property } : {}), ...(phone ? { file: phoneDataNote(c.vault, PERIOD_LABEL, MONTH_TOKEN) } : {}) } } : {}),
  };
}

/** A divider of the notebook. `kind`: the page it has on the PC (PAGE_KINDS); `archive`: for what's finished with. */
export interface PhoneDivider {
  folder: string;
  name: string;
  icon: string;
  /** Its colour's number, the same as on the PC; 0 is grey. */
  colour?: number;
  kind: string;
  archive?: boolean;
  /** What its new notes start from: a note of the vault, or a text of NotesBook's own (the project note). */
  template?: string;
  templateText?: string;
  /** On a projects' page: the kinds they can be, and what each starts from (projectTypes.ts). */
  types?: (ProjectType & { text?: string })[];
  /** The kinds of note its page makes, each from its own template (notebookMakes.ts). */
  makes?: Make[];
  /** On the games' page: what a new game needs (notebookGames.ts). */
  newGames?: NewGames;
  /** On the draws' page: its folders, and the runes' and cards' order (notebookSpirit.ts). */
  spirit?: PhoneSpirit;
  /** On an area's page: the areas, and what each of their folders is for (notebookArea.ts). */
  areas?: PhoneArea[];
}

async function phoneDividers(c: Pick<Config, 'vaultPath' | 'vault' | 'stateDir'> & Partial<Pick<Config, 'taskLists' | 'language' | 'habits'>>): Promise<PhoneDivider[]> {
  const all = (await dividerPages({ ...c, taskLists: c.taskLists ?? [] })).filter((d) => !d.hidden);
  const template = (t: string) => {
    const own = ownTemplate(t, { ...c, language: c.language ?? 'en' });
    return !t ? {} : own === null ? { template: t } : { templateText: own };
  };
  // As on the PC: the ones behind More come last.
  return Promise.all([...all.filter((d) => !d.more), ...all.filter((d) => d.more)].map(async (d) => {
    const makes = d.archive ? [] : await makesOf(c as Config, d.folder, d.kind);
    const games = d.archive || d.kind !== 'systems' ? null : await newGames({ ...c, language: c.language ?? 'en' }, d.folder);
    const spirit = d.archive || d.kind !== 'spirit' ? null : await phoneSpirit({ ...c, language: c.language ?? 'en', habits: c.habits ?? [] }, d.folder);
    const types = d.archive || d.kind !== 'projects' ? [] : (await projectTypes(c, d.folder)).map((x) => (x.template || d.template ? x : { ...x, text: ownTemplate(OWN_PROJECT, { ...c, language: c.language ?? 'en' })! }));
    const areas = d.archive || d.kind !== 'area' || !d.folder ? [] : await phoneAreas(c, d.folder);
    return { folder: d.folder, name: d.name, icon: d.icon, colour: d.colour, kind: d.kind, ...(d.archive ? { archive: true } : {}), ...template(d.template || (d.kind === 'recipes' ? OWN_RECIPE : '')), ...(types.length ? { types } : {}), ...(makes.length ? { makes } : {}), ...(games ? { newGames: games } : {}), ...(spirit ? { spirit } : {}), ...(areas.length ? { areas } : {}) };
  }));
}

/** The links a text habit can be, by its property: ["[[Algiz]]", …]. */
export type HabitLinks = Record<string, string[]>;

function phoneDay(c: NotesbookFileSettings, choices: HabitLinks): object {
  const habit = (h: HabitDef) => {
    const input = usersProperty(h);
    return {
      name: h.name, property: h.property, ...(input ? { input } : {}), ...(dayLists(h).length ? { lists: dayLists(h) } : {}), ...(tasksOf(h).length ? { tasks: tasksOf(h) } : {}), type: h.type, combine: h.combine, when: h.done.when,
      ...(h.done.target ? { target: h.done.target } : {}), ...(h.restDays?.length ? { restDays: h.restDays } : {}), ...(h.perWeek ? { perWeek: h.perWeek } : {}), ...(h.heatmap === false ? { heatmap: false } : {}), ...(mayBeUnknown(h) ? { gaps: true } : {}), ...(h.parts ? { parts: h.parts } : {}), ...(choices[h.property]?.length ? { choices: choices[h.property] } : {}),
    };
  };
  return {
    folder: c.vault.dailyFolder, format: c.vault.dailyFormat, template: c.vault.dailyTemplate, dateKey: c.vault.propertyNames.eventDate,
    // How an event's note says its hour, its place and that it was cancelled.
    event: { time: c.vault.propertyNames.eventTime, place: c.vault.propertyNames.eventPlace, status: c.vault.propertyNames.eventStatus, cancelled: c.vault.propertyNames.cancelled },
    habitsNote: c.vault.habitsNote, peopleFolder: c.vault.peopleFolder,
    lists: (c.taskLists ?? []).map((l) => ({ name: l.note, note: mirrorNote(c.vault, l.note) })), habits: c.habits.map(habit),
    // The days whose ticked tasks the PC still sends on: an older one's can't be ticked in the app.
    ...(c.tickLookbackDays ? { tickDays: c.tickLookbackDays } : {}),
    // After how many days without moving a project in progress says so.
    ...(c.vault.staleProjectDays ? { staleDays: c.vault.staleProjectDays } : {}),
  };
}

/** The phone app's last sync as its status file on this PC says it, if the file is there and says one. */
async function receivedSync(c: Pick<Config, 'vaultPath' | 'vault'>, io: VaultIO): Promise<string | undefined> {
  const text = await io.read(phoneStatusPath(c));
  const when = text === null ? '' : readStatusProperty(text, 'lastSync');
  return when && !Number.isNaN(new Date(when).getTime()) ? when : undefined;
}

/** What the app needs to say who the events are with. */
export interface PhoneWho {
  repeats: string[];
  ahead: AheadEvent[];
}
async function phoneWho(stateDir: string): Promise<PhoneWho | undefined> {
  const state = await loadState(stateDir).catch(() => null);
  const repeats = Object.entries(state?.notes[localDate(new Date())]?.who ?? {}).flatMap(([key, k]) => (k.all && key.startsWith('**') ? [key] : []));
  const ahead = state?.whoAhead?.events ?? [];
  return repeats.length || ahead.length ? { repeats, ahead } : undefined;
}

/** What needs attention, for the phone app to list (and notify for some): see attention.ts. */
export interface PhoneAttention {
  id: string;
  kind: string;
  level: string;
  text: string;
  /** A note to open (its path in the vault). */
  note?: string;
}

/** The attention items and the habits' choices the file has now (so a write that doesn't know them keeps them). */
function inFile(text: string | null): { attention?: PhoneAttention[]; choices?: HabitLinks } {
  try {
    const o = text === null ? {} : JSON.parse(text);
    const habits: { property: string; choices?: string[] }[] = Array.isArray(o.day?.habits) ? o.day.habits : [];
    return { ...(Array.isArray(o.attention) ? { attention: o.attention } : {}), choices: Object.fromEntries(habits.flatMap((h) => (h.choices ? [[h.property, h.choices]] : []))) };
  } catch {
    return {};
  }
}

/**
 * Writes NotesBook.json if it is missing or says something else; otherwise leaves it alone.
 * `attention`: what needs attention now (the service, after each refresh), and `choices`, what the text habits can be;
 * left out, the file keeps those it has.
 */
export async function writeNotesbookFile(c: NotesbookFileSettings & Pick<Config, 'vaultPath'> & Partial<Pick<Config, 'stateDir'>>, io: VaultIO, attention?: PhoneAttention[], choices?: HabitLinks): Promise<boolean> {
  const file = vaultFile(c.vaultPath, NOTESBOOK_FILE);
  const current = await io.read(file);
  const now = inFile(current);
  const next = notesbookFileContent(c, await receivedSync(c, io), attention ?? now.attention, choices ?? now.choices, c.stateDir && (await windowLanguage(c.stateDir)), c.stateDir ? await phoneDividers({ ...c, stateDir: c.stateDir }) : undefined,
    templateFormats(await io.read(templatesJsonPath(c.vaultPath))), c.stateDir ? await phoneMoves(c as Config) : undefined, c.stateDir ? await phoneLinear({ ...c, stateDir: c.stateDir }) : undefined, c.stateDir ? await phoneWho(c.stateDir) : undefined);
  if (current === next) return false;
  if (current === null) return io.create(file, next);
  return io.update(file, current, next, 'the phone app settings');
}
