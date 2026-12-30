// SPDX-License-Identifier: GPL-3.0-or-later
// One refresh: create today's note, set the derived habits, send ticks to Google, fill today's agenda.

import path from 'node:path';
import { type Texts, texts } from './i18n.ts';
import {
  keepCancelled,
  type AgendaDay,
  eventLine,
  dayEvents,
  lineKey,
  markWho,
  whoChanges,
  whoWritten,
  type AgendaTask,
  type CalendarEvent,
  type GoogleTask,
  baseline,
  eventsForDay,
  eventsOnce,
  markProcessed,
  readTicks,
  patchAgenda,
  renderAgenda,
  sectionKey,
  showTask,
  taskLines,
  userChanges,
} from './agenda.ts';
import type { Config, TaskListConfig } from './config.ts';
import { addDays, daysBack, hhmm, localDate, startOfLocalDay, taskDueDate } from './dates.ts';
import type { GoogleApi } from './google/api.ts';
import { AuthError, GoogleError } from './google/errors.ts';
import type { Log } from './log.ts';
import { type State, findShortId, pruneState, shortId } from './state.ts';
import type { VaultIO } from './vault/io.ts';
import { birthdayEvents } from './birthdays.ts';
import { eventKeys, keepWho, taskKeys, type WhoKeys, whoOf } from './whoWith.ts';
import { updateWhoAhead } from './whoAhead.ts';
import { type HabitSource, type HabitValue, habitDay, isAutomatic, LOG_TYPES, manualProperty, MEDIA_SOURCE_TYPES, PHONE_TYPES, type PhoneType, phoneTypesInUse, readThresholds } from './habits.ts';
import { syncAppointments } from './appointments.ts';
import { syncPeriod } from './periodCalendar.ts';
import { syncWorkouts } from './workoutCalendar.ts';
import { eventNotePath, updateEventNotes } from './eventNotes.ts';
import { createListedMedia } from './listedMedia.ts';
import { createMonthlyNotes } from './monthlyNotes.ts';
import { updateHome, updateHomeDays } from './home.ts';
import { updateDayNotes } from './dayNote.ts';
import { updateHealthNotes } from './healthMonth.ts';
import { updateTrainingLogs } from './trainingMonth.ts';
import { readHabitRecords } from './habitRecords.ts';
import { type Project, projectsInProgress } from './projects.ts';
import { updateAppIcons } from './appIcons.ts';
import { updateApps } from './apps.ts';
import { detailKeys, mediaNotes, shownTitle, updateMediaNotes } from './mediaDetails.ts';
import type { MediaNow } from './agenda.ts';
import { mediaKeys, mediaType } from './settings/vaultRequirements.ts';
import { importPhoneCaptures } from './capture.ts';
import { updateTtrpgCards } from './ttrpg.ts';
import { updateDiscographies } from './discography.ts';
import { followMediaDates } from './mediaStatus.ts';
import { followProjects } from './projectDates.ts';
import { rememberTeams, syncIssueLines } from './linearNew.ts';
import { sendAssigned } from './linearPeople.ts';
import { updateLinearProjects } from './linearProjects.ts';
import { sendIssueMoves, updateIssueNotes } from './linearNotes.ts';
import { syncIssueTexts } from './linearTexts.ts';
import { applyReviewActions, fillReview, makeReview } from './review.ts';
import { mergeReviewConflicts } from './reviewConflicts.ts';
import { mergeDayConflicts, rememberDays } from './dayConflicts.ts';
import { mergeNoteConflicts, rememberNotes } from './noteConflicts.ts';
import { fillPeriodReviews, makePeriodReviews } from './periodReview.ts';
import { type DaySummary, daySummary } from './morning.ts';
import { writeNotesbookFile } from './vault/notesbookFile.ts';
import { savePhoneCovers } from './phoneCovers.ts';
import { addNewTaskLists } from './tasks/newLists.ts';
import { type DayDeletes, dayDeletes, deleteUnsynced } from './tasks/deletes.ts';
import { syncTasks, taskRepeats } from './tasks/sync.ts';
import { hasConflictMarkers } from './vaultSync.ts';
import { type LinearApi, type LinearIssue, LinearAuthError, safeLinearUrl, showIssue } from './linear.ts';
import { fillTemplate, templateFormats, templatesJsonPath } from './vault/templates.ts';
import { readListProperty, readProperty, setOrAddProperties, setProperties } from './vault/frontmatter.ts';
import { dayMaking } from './making.ts';
import { type DailyMediaField, dayMediaFields, dayMediaItems, FIELD_OF_TYPE, linkTarget, MEDIA_PROPERTY, mediaKey, mediaTypeIndex } from './dailyMedia.ts';
import {
  conflictCopies,
  dailyNotePath,
  dailyTemplatePath,
  habitsNotePath,
  phoneDataPath,
  phoneLogPath,
  trainingLogPath,
} from './vault/layout.ts';
import { habitChoices } from './notebookDay.ts';
import { type DataDay, type PhoneDay, parseDataFile, parsePhoneLog } from './vault/phoneLog.ts';
import { findSection, replaceSection } from './vault/sections.ts';
import { taskTickedIn, tasksOf } from './habitTasks.ts';
import { trainingDates } from './vault/treino.ts';
import { vaultFile } from './vault/roles.ts';

const AGENDA = 'agenda';
const RENDERS_KEPT = 10;

export interface RefreshContext {
  config: Config;
  google: GoogleApi;
  /** Linear, when an API key is saved (linear.ts); left out: no Linear. */
  linear?: LinearApi | null;
  state: State;
  io: VaultIO;
  log: Log;
  now: Date;
  /** Warnings from before the refresh (e.g. invalid settings), shown in the status line too. */
  warnings?: string[];
  /** Adds task lists to the settings file (new lists of accounts with "sync new lists" on). False: not saved. */
  saveTaskLists?: (lists: TaskListConfig[]) => Promise<boolean>;
  /** Keeps the state on disk before the refresh ends, for what must not be lost if it doesn't. */
  saveState?: () => Promise<void>;
  /**
   * Filled in by the refresh: what the tray icon and startup:status show. `offline`: Google couldn't be read for the
   * agenda (no internet, for example), so the service tries again sooner.
   */
  report?: { warnings: string[]; needsSignIn: string[]; offline?: boolean; today?: DaySummary; day?: AgendaDay };
}

/** Runs one refresh. The caller saves the state afterwards (unless dry-run). */
export async function refresh(ctx: RefreshContext): Promise<void> {
  const { config, state, io, log } = ctx;
  const today = localDate(ctx.now);
  const warnings: string[] = [...(ctx.warnings ?? [])];

  // First of all: a day's conflict copy may hold what was written, or ticked, on the phone.
  const days = daysBack(today, config.tickLookbackDays);
  const conflicted = await mergeDayConflicts(ctx, days, warnings);
  await rememberDays(ctx, days);
  const allNotes = (what: () => Promise<void>) => what().catch((e) => log.warn(`The notes' conflict copies weren't looked at: ${(e as Error).message}`));
  await allNotes(() => mergeNoteConflicts(ctx, days, warnings));
  await allNotes(() => rememberNotes(ctx, days));
  for (const date of days) {
    // With Git, a merge that stopped leaves both sides in the note, between conflict markers.
    if (config.vaultSync === 'git') {
      const file = dailyNotePath(config, date);
      const text = await io.read(file);
      if (text !== null && hasConflictMarkers(text)) warnings.push(texts(ctx.config.language).gitConflict(path.basename(file)));
    }
  }

  try {
    const choices = await habitChoices(config, ctx.now).catch(() => null);
    await writeNotesbookFile(config, io, undefined, choices ? Object.fromEntries(Object.entries(choices).map(([k, all]) => [k, all.map((x) => x.link)])) : undefined);
  } catch (e) {
    log.warn(`NotesBook.json not written: ${(e as Error).message}`);
  }
  await createTodayNote(ctx, today);
  await updateHome(ctx, today, () => listMediaNow(ctx), () => listProjects(ctx), () => readHabitRecords(config, io, today));
  await updateApps(ctx);
  try {
    await importPhoneCaptures(ctx);
  } catch (e) {
    log.warn(`Notes shared on the phone not made: ${(e as Error).stack ?? e}`);
  }
  try {
    await createListedMedia(ctx, today);
  } catch (e) {
    log.warn(`Media notes from the day's lists not made: ${(e as Error).stack ?? e}`);
  }
  try {
    await followMediaDates(ctx);
  } catch (e) {
    log.warn(`Media statuses not updated: ${(e as Error).stack ?? e}`);
  }
  try {
    await followProjects(ctx);
  } catch (e) {
    log.warn(`Projects' finish days not updated: ${(e as Error).stack ?? e}`);
  }
  try {
    await updateAppIcons(ctx);
  } catch (e) {
    log.warn(`The apps' icons not updated: ${(e as Error).stack ?? e}`);
  }
  try {
    await updateMediaNotes(ctx);
  } catch (e) {
    log.warn(`Media notes not updated: ${(e as Error).stack ?? e}`);
  }
  try {
    await updateDiscographies(ctx);
  } catch (e) {
    log.warn(`Artists' albums not updated: ${(e as Error).stack ?? e}`);
  }
  try {
    await updateTtrpgCards(ctx);
  } catch (e) {
    log.warn(`TTRPG sessions not updated: ${(e as Error).stack ?? e}`);
  }
  await createMonthlyNotes(ctx, today, warnings);
  await updateDerivedHabits(ctx, today, warnings, conflicted);
  try {
    await updateEventNotes(ctx, warnings);
  } catch (e) {
    log.warn(`Event notes not updated: ${(e as Error).message}`);
  }
  try {
    await syncAppointments(ctx, warnings);
  } catch (e) {
    log.warn(`Appointments not synced: ${(e as Error).stack ?? e}`);
  }
  try {
    await syncPeriod(ctx, warnings);
  } catch (e) {
    log.warn(`The period not synced: ${(e as Error).stack ?? e}`);
  }
  try {
    await syncWorkouts(ctx, warnings);
  } catch (e) {
    log.warn(`The workouts not sent: ${(e as Error).stack ?? e}`);
  }

  const authFailed = new Set<string>();
  const unsent: string[] = [];
  const linear: LinearRun = { refused: false, unsent: [] };
  try {
    await sendIssueMoves(ctx, linear, warnings);
  } catch (e) {
    log.warn(`Linear's issue notes not read: ${(e as Error).stack ?? e}`);
  }
  try {
    await syncIssueTexts(ctx, linear, warnings);
  } catch (e) {
    log.warn(`Linear's descriptions and comments not updated: ${(e as Error).stack ?? e}`);
  }
  try {
    await sendAssigned(ctx, daysBack(today, config.tickLookbackDays), linear, warnings);
  } catch (e) {
    log.warn(`Linear's issues given to someone not read: ${(e as Error).stack ?? e}`);
  }
  for (const date of daysBack(today, config.tickLookbackDays)) {
    await sendTicks(ctx, date, authFailed, unsent, linear);
    await takeDayWho(ctx, date);
  }
  try {
    // After the agenda's ticks, and before the agenda is filled: an issue made now is already there.
    await syncIssueLines(ctx, linear, warnings);
  } catch (e) {
    log.warn(`Lines with #linear not read: ${(e as Error).stack ?? e}`);
  }
  try {
    await updateLinearProjects(ctx, linear, warnings);
  } catch (e) {
    log.warn(`The projects' Linear issues not updated: ${(e as Error).stack ?? e}`);
  }

  // The tasks marked `- [-]` in the days: those still here at the end wait to be deleted.
  const deletes = await dayDeletes(ctx, daysBack(today, config.tickLookbackDays));
  try {
    await deleteUnsynced(ctx, deletes, warnings, authFailed);
  } catch (e) {
    log.warn(`Tasks not deleted: ${(e as Error).stack ?? e}`);
  }

  // Feature 3 after the agenda's ticks were sent, and before the agenda is filled, so all agree.
  try {
    await addNewTaskLists(ctx);
  } catch (e) {
    log.warn(`New task lists not looked for: ${(e as Error).stack ?? e}`);
  }
  try {
    await syncTasks(ctx, warnings, authFailed, deletes);
  } catch (e) {
    log.warn(`Tasks not synced: ${(e as Error).stack ?? e}`);
  }

  try {
    // Before the boxes are read: a conflict copy may hold the ones ticked on the phone.
    await mergeReviewConflicts(ctx, warnings);
  } catch (e) {
    log.warn(`Reviews' conflict copies not merged: ${(e as Error).stack ?? e}`);
  }
  try {
    await applyReviewActions(ctx);
  } catch (e) {
    log.warn(`Stalled projects' boxes not applied: ${(e as Error).stack ?? e}`);
  }
  let review: string | undefined;
  try {
    review = await makeReview(ctx, warnings);
  } catch (e) {
    log.warn(`Weekly review not made: ${(e as Error).stack ?? e}`);
  }
  let periodReviews: Awaited<ReturnType<typeof makePeriodReviews>> = [];
  try {
    periodReviews = await makePeriodReviews(ctx, warnings);
  } catch (e) {
    log.warn(`Monthly or yearly review not made: ${(e as Error).stack ?? e}`);
  }

  const tasks = await refreshAgenda(ctx, today, authFailed, unsent, warnings, linear, deletes);
  try {
    if (!state.googleOfflineSince) await updateWhoAhead(ctx, today, authFailed);
  } catch (e) {
    log.warn(`The next events with someone not read: ${(e as Error).message}`);
  }
  try {
    await updateIssueNotes(ctx, linear);
    await syncIssueTexts(ctx, linear, warnings, true);
    await rememberTeams(ctx, linear);
  } catch (e) {
    log.warn(`Linear's issue notes not updated: ${(e as Error).stack ?? e}`);
  }
  try {
    await updateHomeDays(ctx, today, authFailed, () => readHabitRecords(config, io, today));
  } catch (e) {
    log.warn(`The Home's today and calendar not updated: ${(e as Error).stack ?? e}`);
  }
  try {
    await updateDayNotes(ctx, today, () => readHabitRecords(config, io, today));
  } catch (e) {
    log.warn(`The top of the daily notes not updated: ${(e as Error).stack ?? e}`);
  }
  try {
    await updateHealthNotes(ctx, today);
  } catch (e) {
    log.warn(`The month's health not updated: ${(e as Error).stack ?? e}`);
  }
  try {
    await updateTrainingLogs(ctx, today);
  } catch (e) {
    log.warn(`The training log's month not updated: ${(e as Error).stack ?? e}`);
  }
  try {
    if (review) await fillReview(ctx, review, tasks, authFailed, linear);
  } catch (e) {
    log.warn(`Weekly review not updated: ${(e as Error).stack ?? e}`);
  }
  try {
    if (periodReviews.length) await fillPeriodReviews(ctx, periodReviews, authFailed);
  } catch (e) {
    log.warn(`Monthly or yearly review not updated: ${(e as Error).stack ?? e}`);
  }
  try {
    await savePhoneCovers(ctx);
  } catch (e) {
    log.warn(`Covers for the phone not saved: ${(e as Error).stack ?? e}`);
  }

  warnings.push(...attentionWarnings(authFailed, unsent, texts(ctx.config.language), linear));
  if (ctx.report) {
    ctx.report.warnings = [...warnings];
    ctx.report.needsSignIn = [...authFailed];
  }

  await rememberDays(ctx, days);
  // Again, for what this refresh wrote in them.
  await allNotes(() => rememberNotes(ctx, days));
  if (io.dryRun) {
    for (const w of warnings) io.print(`[dry-run] warning: ${w}`);
  } else {
    for (const w of warnings) if (!state.lastWarnings.includes(w)) log.warn(w);
    state.lastWarnings = warnings;
    pruneState(state, today, Math.max(config.tickLookbackDays, config.treinoLookbackDays));
  }
}

/** Linear in this refresh: whether it refused the key, and the changes not sent to it. */
export interface LinearRun {
  refused: boolean;
  /** Read failed for another reason (offline): its lines stay as they are. */
  unreadable?: boolean;
  unsent: string[];
  /** Your issues, once read for the agenda. */
  issues?: LinearIssue[];
  /** What was changed in an issue's note ("<id> state", "<id> assignee") and waits to be sent, and what Linear doesn't have. */
  held?: Set<string>;
  unknown?: Set<string>;
}

function attentionWarnings(authFailed: Set<string>, unsent: string[], t: Texts, linear?: LinearRun): string[] {
  const out = [...authFailed].map((a) => t.needsSignIn(a));
  if (unsent.length) out.push(t.unsentTicks(unsent.length));
  if (linear?.refused) out.push(t.linearRefused);
  if (linear?.unsent.length) out.push(t.linearUnsent(linear.unsent.length));
  return out;
}

async function createTodayNote(ctx: RefreshContext, today: string): Promise<void> {
  const { config, io, log } = ctx;
  const file = dailyNotePath(config, today);
  const existing = await io.read(file);
  // An empty note (made by Obsidian before the template could be read, for example) is filled; any other is left alone.
  if (existing !== null && existing.trim() !== '') return;
  if (existing === null && (await conflictCopies(config, today)).length) {
    log.warn(`Today's note was not created: conflict copies of it exist (${file})`);
    return;
  }
  const template = await io.read(dailyTemplatePath(config));
  if (template === null) {
    log.warn(`Today's note was not created: template not found (${dailyTemplatePath(config)})`);
    return;
  }
  const formats = templateFormats(await io.read(templatesJsonPath(config.vaultPath)));
  const content = fillTemplate(template, { title: today, date: today, now: ctx.now, ...formats });
  // What it starts from, in case the phone makes one too before they sync (dayConflicts.ts).
  if (!io.dryRun) (ctx.state.dayMade ??= {})[today] = [content];
  if (existing === null) {
    if (await io.create(file, content)) log.info(`Created ${file}`);
  } else if (await io.update(file, existing, content, 'the empty note filled from the template')) {
    log.info(`Filled the empty note ${file} from the template`);
  }
}

/** Sets the habits with automatic sources (phone, training log) in the daily notes of today and the past few days. */
async function updateDerivedHabits(ctx: RefreshContext, today: string, warnings: string[], conflicted: Set<string>): Promise<void> {
  const { config, io, log, state } = ctx;
  const habits = config.habits.filter(isAutomatic);
  if (!habits.length) return;
  const { values: thresholds, warnings: thresholdWarnings } = readThresholds(
    config.habits,
    await io.read(habitsNotePath(config)),
    config.vault.habitsNote.split(/[\\/]/).at(-1)!,
    texts(config.language),
  );
  warnings.push(...thresholdWarnings);
  const dataTypes = phoneTypesInUse(habits).filter((t) => !LOG_TYPES.includes(t));

  // The logs and data files are read per month, only from disk: the service never writes them.
  const months = new Map<string, MonthInputs>();
  const monthInputs = async (month: string): Promise<MonthInputs> => {
    let m = months.get(month);
    if (!m) {
      const data = new Map<PhoneType, Map<string, DataDay>>();
      for (const t of dataTypes) data.set(t, parseDataFile((await io.read(phoneDataPath(config, PHONE_TYPES[t].label, month))) ?? ''));
      m = {
        training: trainingDates((await io.read(trainingLogPath(config, month))) ?? ''),
        phone: parsePhoneLog((await io.read(phoneLogPath(config, month))) ?? ''),
        data,
      };
      months.set(month, m);
    }
    return m;
  };

  // The day's media: the lists with something in them, and the older media's links by their note's type. The media
  // notes' types are read once, only when a habit follows media.
  let mediaIndex: Map<string, number> | undefined;
  const followsMedia = habits.some((h) => h.sources.some((s) => s.kind === 'media'));
  const dayMedia = async (text: string): Promise<DayMedia> => {
    const making = dayMaking(text).length > 0;
    if (!followsMedia) return { fields: new Set(), types: new Set(), making };
    mediaIndex ??= await mediaTypeIndex(config, io);
    const types = new Set<number>();
    for (const item of readListProperty(text, MEDIA_PROPERTY)) {
      const target = linkTarget(item);
      const type = target === null ? undefined : mediaIndex.get(mediaKey(target));
      if (type !== undefined) types.add(type);
    }
    return { fields: dayMediaFields(text, mediaIndex), types, making };
  };

  for (const date of daysBack(today, config.treinoLookbackDays)) {
    const file = dailyNotePath(config, date);
    const text = await io.read(file);
    if (text === null) continue;
    const inputs = await monthInputs(date.slice(0, 7));
    const written = state.habitWrites?.[date] ?? {};
    const media = await dayMedia(text);
    // After a conflict, the note may hold the service's own earlier values.
    const earlier = conflicted.has(date) ? state.habitEarlier?.[date] : undefined;
    const day = habitDay(habits, text, date, (s) => (s.kind === 'task' ? taskTickedIn(text, s.title) : sourceValue(s, date, inputs, media)), thresholds, written, texts(ctx.config.language), earlier);
    warnings.push(...day.warnings);
    // Values go only into properties the note has (as always); a value typed over one, kept as "<property>_manual",
    // may add that property, so it's never lost.
    const moved = Object.fromEntries(Object.entries(day.values).filter(([k, v]) => habits.some((h) => manualProperty(h) === k ||
      // A task's tick is the person's own: a day from before the habit was made gets its property then.
      (h.property === k && v === 'true' && tasksOf(h).length > 0 && readProperty(text, k) === undefined))));
    const set = Object.fromEntries(Object.entries(day.values).filter(([k]) => !(k in moved)));
    const afterSet = setProperties(text, set) ?? text;
    const next = setOrAddProperties(afterSet, moved) ?? (afterSet === text ? null : afterSet);
    if (next !== null) {
      const what = Object.entries(day.values).map(([k, v]) => `${k}: ${v}`).join(', ');
      if (!(await io.update(file, text, next, what))) {
        log.info(`${file} changed while refreshing; habits will be set next time`);
        continue;
      }
      log.info(`Set ${what} in ${file}`);
    }
    // Remembered only where the value is in the note: a property the note doesn't have (yet: an empty note, filled
    // later from its template) never got it, so its value there later isn't one typed over the service's.
    const final = next ?? text;
    const owned = Object.fromEntries(Object.entries(day.owned).filter(([k, v]) => readProperty(final, k)?.trim() === v));
    if (!io.dryRun && Object.keys(owned).length) {
      (state.habitWrites ??= {})[date] = { ...written, ...owned };
      for (const [k, v] of Object.entries(owned)) {
        const seen = ((state.habitEarlier ??= {})[date] ??= {});
        if (!seen[k]?.includes(v)) seen[k] = [...(seen[k] ?? []), v].slice(-100);
      }
    }
  }
}

interface MonthInputs {
  training: Set<string>;
  phone: Map<string, PhoneDay>;
  data: Map<PhoneType, Map<string, DataDay>>;
}

/** What one automatic source says about a day; undefined when it has no data. */
/** The day's media for a habit: the lists with an item, and the types of the older media list's notes. */
interface DayMedia {
  fields: Set<DailyMediaField>;
  types: Set<number>;
  /** Whether the day's making list has a project in it. */
  making: boolean;
}

function sourceValue(s: Exclude<HabitSource, { kind: 'manual' | 'task' }>, date: string, m: MonthInputs, media: DayMedia): HabitValue | undefined {
  if (s.kind === 'vault') return m.training.has(date);
  if (s.kind === 'making') return media.making;
  if (s.kind === 'media') {
    const type = MEDIA_SOURCE_TYPES.indexOf(s.mediaType);
    const field = FIELD_OF_TYPE[type];
    return (field !== null && media.fields.has(field)) || media.types.has(type);
  }
  const day = m.phone.get(date);
  if (s.dataType === 'steps') {
    if (s.summary === 'exists') return (day?.steps ?? 0) > 0;
    return day?.steps;
  }
  if (s.dataType === 'exercise') {
    const filtered = s.filter && (s.filter.name || s.filter.app);
    const has = (x: string, part: string) => x.toLocaleLowerCase().includes(part.toLocaleLowerCase());
    const sessions = (day?.sessions ?? []).filter((w) => (!s.filter?.name || has(w.name, s.filter.name)) && (!s.filter?.app || has(w.app, s.filter.app)));
    const count = filtered ? sessions.length : (day?.workouts ?? 0);
    if (s.summary === 'exists') return count > 0;
    if (s.summary === 'total') return count > 0 ? count : undefined;
    return sessions.length ? sessions.reduce((a, w) => a + w.minutes, 0) : undefined; // duration, in minutes
  }
  const d = m.data.get(s.dataType)?.get(date);
  if (s.summary === 'exists') return !!d && Object.keys(d).length > 0;
  return d?.[s.summary]; // "no data" and missing days: undefined, so the property stays empty
}

/** Who the user wrote that the day's tasks and events are with, or took out: remembered, for the lists and the next times. */
async function takeDayWho(ctx: RefreshContext, date: string): Promise<void> {
  const { config, state, io } = ctx;
  const ns = state.notes[date];
  if (!ns?.who) return;
  const text = await io.read(dailyNotePath(config, date));
  const lines = (text && findSection(text, AGENDA)?.lines) || [];
  for (const c of whoChanges(ns, lines)) {
    keepWho((state.who ??= {}), c.keys, c.with, localDate(ctx.now));
    markWho(ns, lines, c.key, c.with);
  }
}

async function sendTicks(ctx: RefreshContext, date: string, authFailed: Set<string>, unsent: string[], linear: LinearRun): Promise<void> {
  const { config, state, io, log, google } = ctx;
  const ns = state.notes[date];
  if (!ns) return;
  const text = await io.read(dailyNotePath(config, date));
  const sec = text === null ? null : findSection(text, AGENDA);
  if (!sec) return;

  for (const change of userChanges(ns, sec.lines)) {
    const ref = state.tasks[change.id];
    if (!ref) continue;
    if (ref.source === 'linear') {
      await sendLinearTick(ctx, date, ns, sec.lines, change, linear);
      continue;
    }
    // Tasks off for that account (or the account removed): nothing is sent to Google. The tick stays, and is
    // sent if they're turned on again within the look-back days.
    if (!config.accounts.find((a) => a.key === ref.account)?.taskSync) continue;
    const what = `${change.checked ? 'completed' : 'reopened'} task ${change.id} (note ${date})`;
    if (io.dryRun) {
      io.print(`[dry-run] would mark in Google: ${what}`);
      continue;
    }
    if (authFailed.has(ref.account)) {
      unsent.push(change.id);
      continue;
    }
    try {
      await google.setTaskDone(ref.account, ref.listId, ref.taskId, change.checked);
      markProcessed(ns, sec.lines, change);
      log.info(`Google: ${what}`);
    } catch (e) {
      if (e instanceof AuthError) {
        authFailed.add(ref.account);
        unsent.push(change.id);
      } else if (e instanceof GoogleError && e.status === 404) {
        markProcessed(ns, sec.lines, change);
        log.warn(`Task ${change.id} no longer exists in Google; its tick in ${date} was ignored`);
      } else {
        unsent.push(change.id);
        log.warn(`Could not send ${what}: ${(e as Error).message}`);
      }
    }
  }
}

/** A tick on a Linear issue: completes or reopens it. Without a key (removed), the tick stays, as for Google. */
async function sendLinearTick(
  ctx: RefreshContext,
  date: string,
  ns: NonNullable<State['notes'][string]>,
  lines: string[],
  change: { id: string; checked: boolean },
  linear: LinearRun,
): Promise<void> {
  const { state, io, log } = ctx;
  const ref = state.tasks[change.id];
  if (!ctx.linear) return;
  const what = `${change.checked ? 'completed' : 'reopened'} issue ${change.id} (note ${date})`;
  if (io.dryRun) return void io.print(`[dry-run] would mark in Linear: ${what}`);
  if (linear.refused) return void linear.unsent.push(change.id);
  try {
    await ctx.linear.setDone(ref.taskId, ref.listId, change.checked);
    markProcessed(ns, lines, change);
    log.info(`Linear: ${what}`);
  } catch (e) {
    if (e instanceof LinearAuthError) linear.refused = true;
    else log.warn(`Could not send ${what}: ${(e as Error).message}`);
    linear.unsent.push(change.id);
  }
}

interface FetchedTask extends GoogleTask {
  account: string;
  listId: string;
  listTitle: string;
}

async function refreshAgenda(
  ctx: RefreshContext,
  today: string,
  authFailed: Set<string>,
  unsent: string[],
  warnings: string[],
  linear: LinearRun,
  deletes: DayDeletes,
): Promise<FetchedTask[] | undefined> {
  const { config, state, io, log, google } = ctx;
  const file = dailyNotePath(config, today);
  if ((await io.read(file)) === null) return undefined;

  // Read Google first. A failure other than sign-in (e.g. offline) skips this refresh of the agenda.
  const read: CalendarEvent[] = [];
  const tasks: FetchedTask[] = [];
  const dayStart = startOfLocalDay(today);
  const dayEnd = startOfLocalDay(addDays(today, 1));
  const completedSince = startOfLocalDay(addDays(today, -1));
  for (const account of config.accounts) {
    if (authFailed.has(account.key)) continue;
    try {
      const accountEvents: CalendarEvent[] = [];
      for (const cal of account.calendars.filter((c) => c.agenda)) {
        for (const e of await google.events(account.key, cal.id, dayStart, dayEnd)) {
          // The title links to the event's note, when it has one.
          const whoKeys = eventKeys(account.key, cal.id, e);
          accountEvents.push({ ...e, calendar: cal.name, ...(whoKeys ? { whoKeys } : {}), note: await eventNotePath(ctx, account.key, cal.id, e) });
        }
      }
      const accountTasks: FetchedTask[] = [];
      // Tasks off for this account: none of its lists in the agenda.
      for (const list of account.taskSync ? await google.taskLists(account.key) : []) {
        for (const t of await google.tasks(account.key, list.id, completedSince)) {
          accountTasks.push({ ...t, account: account.key, listId: list.id, listTitle: list.title });
        }
      }
      read.push(...accountEvents);
      tasks.push(...accountTasks);
    } catch (e) {
      if (e instanceof AuthError) {
        authFailed.add(account.key);
        continue;
      }
      log.warn(`Could not read Google data for "${account.key}"; agenda's events and tasks not refreshed: ${(e as Error).message}`);
      await agendaWithoutGoogle(ctx, today, file, authFailed, unsent, warnings);
      return undefined;
    }
  }
  if (!io.dryRun) delete state.googleOfflineSince;
  const events = eventsOnce(read, ({ whoKeys: k }) => Boolean(k && (state.who?.[k.one] ?? (k.all && state.who?.[k.all]))));
  const birthdays = await birthdayEvents(ctx, [today], events);
  // For the morning summary: what's on today, as read now; only when every account could be read (one that needs to
  // sign in would make a busy day look empty).
  if (ctx.report && !config.accounts.some((a) => authFailed.has(a.key))) ctx.report.today = daySummary(today, events, tasks, birthdays.map((e) => e.title));
  events.push(...birthdays);

  // Linear's issues: a failure only leaves its lines as they are (Google's part of the agenda is still refreshed).
  let issues: LinearIssue[] = [];
  if (ctx.linear && !linear.refused && !linear.unreadable) {
    try {
      issues = linear.issues = await ctx.linear.issues(completedSince);
    } catch (e) {
      if (e instanceof LinearAuthError) linear.refused = true;
      else {
        linear.unreadable = true;
        log.warn(`Could not read Linear; its issues in the agenda are left as they are: ${(e as Error).message}`);
      }
    }
  }

  // Written since the start of the refresh.
  await takeDayWho(ctx, today);
  const who = (state.who ??= {});
  for (const e of events) {
    const w = e.whoKeys && whoOf(who, e.whoKeys, today);
    if (w) e.with = w;
  }

  // Read the note again now (treino may have changed it, the vault's sync may have brought a new copy).
  const text = await io.read(file);
  const sec = text === null ? null : findSection(text, AGENDA);
  const agendaTask = (t: FetchedTask, id: string, checked = t.status === 'completed'): AgendaTask => {
    const recurring = config.taskLists.some((l) => l.account === t.account && l.listId === t.listId && taskRepeats(state.taskSync, l, id, t.title));
    const whoKeys = id ? taskKeys(id, t, t.title, recurring) : undefined;
    const w = whoKeys && whoOf(who, whoKeys, today);
    return { id, title: t.title, list: t.listTitle, due: taskDueDate(t.due!), checked, recurring, ...(whoKeys ? { whoKeys } : {}), ...(w ? { with: w } : {}) };
  };
  // For the Today screen: the same events and tasks as the agenda, also when the note has no agenda section.
  const reportDay = (dayTasks: AgendaTask[]) => {
    if (ctx.report) ctx.report.day = { date: today, readAt: ctx.now, events: eventsForDay(events, today), tasks: dayTasks, missing: config.accounts.map((a) => a.key).filter((a) => authFailed.has(a)) };
  };
  if (text === null || !sec) {
    reportDay(tasks.filter((t) => showTask(t, today, false)).map((t) => agendaTask(t, '')));
    return tasks;
  }

  const ns = state.notes[today];
  const base = baseline(ns, sec.lines);
  const pending = new Map(userChanges(ns, sec.lines).map((c) => [c.id, c.checked]));
  const listedNow = readTicks(sec.lines);

  const agendaTasks: AgendaTask[] = [];
  for (const t of tasks) {
    const ref = { account: t.account, listId: t.listId, taskId: t.id };
    const known = findShortId(state, ref);
    if (!showTask(t, today, known !== undefined && listedNow.has(known))) continue;
    const id = shortId(state, ref);
    // A tick the user made that isn't sent yet wins over Google.
    agendaTasks.push(agendaTask(t, id, pending.get(id)));
  }
  for (const i of issues) {
    const ref = { source: 'linear' as const, account: '', listId: i.teamId, taskId: i.id };
    const known = findShortId(state, ref);
    if (!showIssue(i, today, known !== undefined && listedNow.has(known), localDate)) continue;
    const id = shortId(state, ref);
    state.tasks[id].source = 'linear';
    agendaTasks.push({
      id,
      title: `${i.identifier} ${i.title}`,
      list: i.teamKey ? `Linear ${i.teamKey}` : 'Linear',
      // Without a due date (in progress): today's.
      due: i.dueDate && i.dueDate < today ? i.dueDate : today,
      checked: pending.get(id) ?? i.stateType === 'completed',
      url: safeLinearUrl(i.url),
    });
  }

  reportDay(agendaTasks);

  // Keep lines Google or Linear can't account for right now: unsent ticks, tasks of accounts that must sign in again,
  // and Linear's issues when Linear couldn't be read.
  const shown = new Set(agendaTasks.map((t) => t.id));
  const kept: string[] = [];
  const linearDown = ctx.linear && (linear.refused || linear.unreadable);
  for (const [id, line] of taskLines(sec.lines)) {
    if (shown.has(id)) continue;
    const ref = state.tasks[id];
    if (pending.has(id) || (ref && (ref.source === 'linear' ? linearDown : authFailed.has(ref.account)))) kept.push(line);
  }

  const status = [...warnings, ...attentionWarnings(authFailed, unsent, texts(config.language), linear)];

  // What the day is on: the media and projects its lists name, as cards.
  const listed = dayListed(text);
  const projects = (await listProjects(ctx)).filter((p) => listed.has(nameKey(p.name)));
  const media = await listMediaNow(ctx, listed);
  const agenda = renderAgenda({ today, now: ctx.now, events: eventsForDay(events, today), tasks: agendaTasks, kept, warnings: status, language: config.language, projects, media });
  const lines = keepCancelled(agenda, deletes);
  if (!io.dryRun) {
    const t = texts(config.language);
    const its: [string | undefined, WhoKeys | undefined][] = [
      ...dayEvents(eventsForDay(events, today), today, ctx.now).map((e) => [lineKey(eventLine(e, t)), e.event.whoKeys] as [string | undefined, WhoKeys | undefined]),
      ...agendaTasks.map((k) => [k.id, k.whoKeys] as [string, WhoKeys | undefined]),
    ];
    // The ones from before stay: an older copy of the note may still come from the phone.
    const kept = (state.notes[today] ??= { renders: [] });
    kept.who = { ...kept.who, ...Object.fromEntries(its.filter((x) => x[0] && x[1])) };
  }
  // Unsent ticks keep their old value, so they stay pending.
  await writeAgenda(ctx, today, file, text, sec.lines, lines, (id, checked) => (pending.has(id) || !shown.has(id) ? (base?.ticks[id] ?? checked) : checked));
  return tasks;
}

/** Projects in progress: a failure to read them never holds up the agenda. */
async function listProjects(ctx: RefreshContext): Promise<Project[]> {
  try {
    return await projectsInProgress(ctx.config, ctx.io);
  } catch (e) {
    ctx.log.warn(`Could not list the projects in progress: ${(e as Error).message}`);
    return [];
  }
}

/** How many media in progress the agenda shows (the most recently started). */
const MEDIA_SHOWN = 5;

/** A note's name as a link names it: no folder, no .md, NFC, lowercase. */
const nameKey = (s: string) => s.replace(/\\/g, '/').split('/').at(-1)!.replace(/\.md$/i, '').normalize('NFC').toLowerCase();

/** The notes a day's lists link to (reading, watching, playing, listening, the older media, making), by nameKey. */
export function dayListed(text: string | null): Set<string> {
  const out = new Set<string>();
  if (text === null) return out;
  for (const item of [...dayMediaItems(text), ...readListProperty(text, 'making')]) {
    const target = linkTarget(item);
    if (target) out.add(nameKey(target));
  }
  return out;
}

/**
 * The media notes in progress (reading, watching, playing, listening): a failure never holds up the agenda. With
 * `only`, the notes of those names instead, whatever their status: a day's own (dayListed).
 */
export async function listMediaNow(ctx: Pick<RefreshContext, 'config' | 'io' | 'log'>, only?: Set<string>): Promise<MediaNow | undefined> {
  const { config, io } = ctx;
  if (!config.vault.mediaFolder?.trim()) return undefined;
  try {
    const t = texts(config.language);
    const k = mediaKeys(t);
    const cover = detailKeys(t).cover;
    const now = new Set(t.mediaStatus.now.map((s) => s.toLowerCase()));
    const found: MediaNow['shown'] = [];
    for (const rel of await mediaNotes(config)) {
      const text = await io.read(path.join(config.vaultPath, ...rel.split('/')));
      if (text === null) continue;
      const status = (readProperty(text, k.status) ?? '').trim();
      if (only ? !only.has(nameKey(rel)) : !now.has(status.toLowerCase())) continue;
      const start = /^\d{4}-\d{2}-\d{2}/.exec((readProperty(text, k.start) ?? '').trim())?.[0];
      // A note without a status (an artist's) says its type instead.
      found.push({ note: rel.replace(/\.md$/i, ''), ...shownTitle(rel, text, t), status: status || (readProperty(text, k.type) ?? '').trim(), cover: readProperty(text, cover), start });
    }
    // The most recently started first; those without a start after them.
    found.sort((a, b) => (b.start ?? '').localeCompare(a.start ?? '') || a.name.localeCompare(b.name));
    // One that's finished (a day's own) doesn't say how long since it started.
    const done = new Set(t.mediaStatus.done.map((s) => s.toLowerCase()));
    const shown = found.slice(0, MEDIA_SHOWN).map((m) => (done.has(m.status.toLowerCase()) ? { ...m, start: undefined } : m));
    return { total: found.length, shown };
  } catch (e) {
    ctx.log.warn(`Could not list the media in progress: ${(e as Error).message}`);
    return undefined;
  }
}

/**
 * Writes the agenda's new lines, if they differ, and remembers what was written: `tick` gives the value recorded for
 * each tick (for one not sent yet, the value before the user's change, so it stays pending).
 */
async function writeAgenda(
  ctx: RefreshContext,
  today: string,
  file: string,
  text: string,
  old: string[],
  lines: string[],
  tick: (id: string, checked: boolean) => boolean,
): Promise<void> {
  const { state, io, log } = ctx;
  if (lines.length === old.length && lines.every((l, i) => l === old[i])) return;
  const next = replaceSection(text, AGENDA, lines)!;
  if (!(await io.update(file, text, next, `agenda (${lines.length} lines)\n${lines.map((l) => '    ' + l).join('\n')}`))) {
    log.info(`${file} changed while refreshing; agenda will be refreshed next time`);
    return;
  }
  if (io.dryRun) return;
  const ticks: Record<string, boolean> = {};
  for (const [id, checked] of readTicks(lines)) ticks[id] = tick(id, checked);
  const noteState = (state.notes[today] ??= { renders: [] });
  const who = whoWritten(lines);
  noteState.renders.push({ key: sectionKey(lines), ticks, ...(Object.keys(who).length ? { who } : {}) });
  noteState.renders.splice(0, Math.max(0, noteState.renders.length - RENDERS_KEPT));
}

/**
 * Google can't be read (no internet, or Google failing): the agenda keeps its events and tasks, and says since when
 * they may be out of date; the projects are still brought up to date. The service tries again sooner.
 */
async function agendaWithoutGoogle(ctx: RefreshContext, today: string, file: string, authFailed: Set<string>, unsent: string[], warnings: string[]): Promise<void> {
  const { config, state, io } = ctx;
  if (ctx.report) ctx.report.offline = true;
  const since = state.googleOfflineSince ? new Date(state.googleOfflineSince) : ctx.now;
  if (!io.dryRun && !state.googleOfflineSince) state.googleOfflineSince = ctx.now.toISOString();
  const t = texts(config.language);
  warnings.push(t.googleUnreachable(localDate(since) === today ? hhmm(since) : `${t.dayMonth(localDate(since))} ${hhmm(since)}`));

  const text = await io.read(file);
  const sec = text === null ? null : findSection(text, AGENDA);
  if (text === null || !sec) return;
  const ns = state.notes[today];
  const base = baseline(ns, sec.lines);
  const pending = new Set(userChanges(ns, sec.lines).map((c) => c.id));
  const status = [...warnings, ...attentionWarnings(authFailed, unsent, t)];
  const listed = dayListed(text);
  const projects = (await listProjects(ctx)).filter((p) => listed.has(nameKey(p.name)));
  const lines = patchAgenda(sec.lines, { warnings: status, projects, media: await listMediaNow(ctx, listed), language: config.language, today });
  // The tasks are the ones already there: a tick not sent yet keeps its old value, so it stays pending.
  await writeAgenda(ctx, today, file, text, sec.lines, lines, (id, checked) => (pending.has(id) ? (base?.ticks[id] ?? checked) : checked));
}
