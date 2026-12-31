// SPDX-License-Identifier: GPL-3.0-or-later
// The notebook's requests (/api/notebook/…), behind the same checks as the settings page (server.ts).

import { withProperties } from '../noteParts.ts';
import { readProperty } from '../vault/frontmatter.ts';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { type Config, loadConfig } from '../config.ts';
import { hasLinearKey, type LinearApi, linearApi, LinearAuthError, LinearError, PRIORITIES, readLinearKey, safeLinearUrl } from '../linear.ts';
import { inOrder, said } from '../linearNotes.ts';
import { issueChanged, issuesPage } from '../notebookIssues.ts';
import { loadState } from '../state.ts';
import { type With, withOnce, withOne, withoutOne } from '../whoWith.ts';
import { setOrAddProperties } from '../vault/frontmatter.ts';
import { NoteEditor, NoteError } from '../noteEditor.ts';
import { addDays, localDate } from '../dates.ts';
import * as notebook from '../notebook.ts';
import { addToArea, addToRole, readArea, sortInArea } from '../notebookArea.ts';
import { habitChoices, habitGiven, linkChosen, restGiven, withTyped } from '../notebookDay.ts';
import { addMedia, dayMedia, newTitle } from '../notebookMedia.ts';
import { addCraft, craftOf, leftOffSet, readCrafts, withPhoto } from '../notebookCrafts.ts';
import { sameTask } from '../habitTasks.ts';
import { editSettings, tasksToFollow } from './save.ts';
import { cycleOn } from '../cycle.ts';
import { addAppointment, fromPhone, medicationChanged, monthNoteSet, periodChange, periodSet, planChange, planDone, planJoin, planStart, readHealth, readHealthMonth, trainingChange } from '../notebookHealth.ts';
import { phoneFiles } from '../vault/roles.ts';
import { habitsNotePath } from '../vault/layout.ts';
import { heatmaps } from '../notebookHeat.ts';
import { homeMonth, readHome } from '../notebookHome.ts';
import { readInbox, waiting, withInboxes } from '../notebookInbox.ts';
import { isWeek, readWeek, weekProject } from '../notebookWeek.ts';
import { boardIn, makeBase, readFilters } from '../notebookFilters.ts';
import { knownFields } from '../notebookFields.ts';
import { archiveNote, moveNoteTo, noteFolders, placeOf, putNoteBack, renameNote } from '../notebookMove.ts';
import { linksHere } from '../noteBacklinks.ts';
import { deleteNote, linksTo, restoreNote, trashed, trashedText, undoDelete } from '../notebookTrash.ts';
import { type ReadPage, addRecipe, readPage, readRecipes, shop, shoppingLists } from '../notebookRecipes.ts';
import { shelfPage } from '../notebookPlays.ts';
import { addMisc, lockedLinks, readMisc } from '../notebookMisc.ts';
import { addDrawn, addPractice, addStudy, celebrationIn, drawnDays, explained, fillTarot, moonOn, readSpirit, studyingSet } from '../notebookSpirit.ts';
import { addPerson, namesIn, personSet, readPeople, readPerson, readWith, whoToWrite, withoutSomeone, withSomeone } from '../notebookPeople.ts';
import { cookedDays, dayLists } from '../notebookDays.ts';
import { mediaLists } from '../notebookMediaLists.ts';
import { addDivider, archiveDivider, archived, finishMove, orderInNames, orderNames, renameDivider, restoreDivider } from '../notebookFolders.ts';
import type { World } from '../obsidian.ts';
import { obsidianRunning } from './phone.ts';
import { linearDir } from '../paths.ts';
import { sectionColours, showSectionColours, writeSectionColours } from '../sectionColours.ts';
import { addGame, chooseOracle, oracleFor, oracles } from '../notebookGames.ts';
import { MAX_FILE, addFile, fileIn, openFile } from '../notebookFiles.ts';
import { MAX_IMAGE, addImage, imageIn } from '../notebookImages.ts';
import { MAX_PDF, addPdf, linkName, onPage, readingOf, vaultPdfs, withBook } from '../notebookReading.ts';
import { addToSystem, findBook, gameIn, readSystems, sortInSystem } from '../notebookSystems.ts';
import { WITH_TEMPLATE, addFolders, chooseTemplate, dividerChoices, projectTextFor, textFor } from '../notebookTemplates.ts';
import { doPhoneMoves } from '../phoneMoves.ts';
import { addProjectType, projectTypes, shapes } from '../projectTypes.ts';
import { copyTemplate, heatHabits, makeTemplate, ownTemplates } from '../templateMaker.ts';
import { addToList, changeInList, changeWho, deleteTask, readTaskPage, tickInDay, tickInList } from '../notebookTasks.ts';

/** The biggest note that can be saved. */
export const MAX_NOTE_REQUEST = 20_000_000;

const SENDS_PDF = 'POST /api/notebook/attach';
const SENDS_IMAGE = 'POST /api/notebook/add-image';
const SENDS_ANY = 'POST /api/notebook/add-file';
/** The requests that send a file as it is, and not JSON, and how big it can be. */
export const SENDS_FILE: Record<string, number> = { [SENDS_PDF]: MAX_PDF, [SENDS_IMAGE]: MAX_IMAGE, [SENDS_ANY]: MAX_FILE };

/** Runs a job while the service isn't refreshing, with the settings as they are then; it refreshes after. */
export type Alone = <T>(job: () => Promise<T>) => Promise<T>;

const UUID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/;

/** The tasks page, with the names of who each is with. */
async function tasksNamed(c: Config, now: Date) {
  const p = await readTaskPage(c, now);
  const [overdue, today, next, noDate, old, done] = await Promise.all([p.overdue, p.today, p.next, p.noDate, p.old, p.done].map((l) => namesIn(c, l)));
  return { ...p, overdue, today, next, noDate, old, done };
}

export class NotebookApi {
  private editor: { vault: string; editor: NoteEditor } | null = null;
  /** Overridable in tests. */
  openFile = openFile;
  readPage: ReadPage = readPage;
  linearOn = (c: Config) => hasLinearKey(linearDir(c));
  linearWith = async (c: Config): Promise<LinearApi | null> => {
    const key = await readLinearKey(linearDir(c));
    return key ? linearApi(key) : null;
  };

  /** Something asked of Linear now, with what went wrong in words the page knows. */
  private async inLinear<T>(c: Config, ask: (linear: LinearApi) => Promise<T>): Promise<T> {
    const linear = await this.linearWith(c);
    if (!linear) throw new NoteError('Linear is not connected.');
    try {
      return await ask(linear);
    } catch (e) {
      if (e instanceof LinearAuthError) throw new NoteError('Linear refused the API key: enter a new one in Settings → Accounts → Linear.');
      if (e instanceof LinearError) throw new NoteError(e.status === undefined ? 'Linear can’t be reached now. Try again later.' : 'Linear did not accept it. Try it there.');
      throw e;
    }
  }

  /** At the start: a folder that was being moved when NotesBook ended. */
  finishMove(c: Config, configPath: string) {
    return finishMove(c, { configPath, editor: this.editorFor(c) });
  }

  /** The names and places asked for on the phone. Nothing else may be at work in the vault meanwhile. */
  phoneMoves(configPath: string, now: Date, log: Parameters<typeof doPhoneMoves>[3]) {
    return doPhoneMoves(() => loadConfig(configPath), (c) => ({ configPath, editor: this.editorFor(c) }), now, log);
  }

  /** One editor for as long as the vault is the same: it remembers what it wrote. */
  private editorFor(c: Config): NoteEditor {
    if (this.editor?.vault !== c.vaultPath) {
      this.editor = { vault: c.vaultPath, editor: new NoteEditor(c.vaultPath, path.join(c.stateDir, 'note-copies')) };
    }
    return this.editor.editor;
  }

  async handle(route: string, url: URL, body: any, c: Config, now: Date, json: (code: number, body: unknown) => void, send: (type: string, bytes: Buffer) => void, mode: { apart: boolean; readOnly: boolean; configPath?: string; obsidian?: World; alone?: Alone } = { apart: false, readOnly: false }): Promise<void> {
    const text = (key: string): string => {
      if (typeof body?.[key] !== 'string') throw new NoteError(`${key} is missing.`);
      return body[key];
    };
    /** A change made here and not in the editor goes the same safe way, and never decides a conflict. */
    const edit = async (note: string, to: (now: string) => string) => {
      const before = await this.editorFor(c).open(note);
      const done = before === null ? null : await this.editorFor(c).sync(note, before, to(before));
      if (done?.state !== 'ok') throw new NoteError('This note has just changed. Try again.');
    };
    const change = async (note: string, to: (now: string) => string) => {
      await edit(note, to);
      return json(200, { ok: true });
    };
    /** Today's note, when the page still shows today: never a tick in the next day's after midnight. `other`: the note of that day, whichever it is. */
    const sameDay = () => {
      if (body?.other === true) return notebook.dailyNoteOf(c, body.date);
      if (body?.date !== localDate(now)) throw new NoteError('A new day has started. Open Today again.');
      return notebook.todayNote(c, now);
    };
    const asked = (key: string) => url.searchParams.get(key) ?? '';
    const obsidian = mode.obsidian ?? { running: obsidianRunning };
    /** Obsidian's copy of the colours. When it can't be written now, the next update does it. */
    const recolour = (its = c) => writeSectionColours(its, obsidian).catch(() => {});
    /** The order chosen here, what it would change in the folders' names, and the colours in Obsidian. */
    const places = async () => ({ ordered: (await notebook.dividerOrder(c.stateDir)).length > 0, renames: await orderNames(c), colours: await sectionColours(c) });
    /** Now, or the middle of another day asked for. */
    const onDay = (date: unknown) => {
      if (!date) return now;
      notebook.dailyNoteOf(c, date);
      return new Date(`${date}T12:00:00`);
    };
    try {
      switch (route) {
        case 'GET /api/notebook': {
          const dividers = await notebook.dividerPages(c);
          return json(200, { language: await notebook.windowLanguage(c.stateDir), google: c.accounts.length > 0, linear: this.linearOn(c), taskLists: c.taskLists.map((l) => l.key), theme: c.theme, notesIn: c.notesIn, openIn: c.openIn, vaultName: path.basename(c.vaultPath), dividers, own: await notebook.ownTabs(c.stateDir), inbox: notebook.inboxOf(c), waiting: await waiting(c, withInboxes(dividers)), today: notebook.todayNote(c, now), templatesFolder: c.vault.templatesFolder.split(/[\\/]/).filter(Boolean).join('/'), habits: (await fs.stat(habitsNotePath(c)).catch(() => null))?.isFile() ? c.vault.habitsNote.replace(/\\/g, '/') : null, closed: phoneFiles(c.vault).map((p) => p.source), going: await notebook.goingAs(c.stateDir), lists: await notebook.pagesAsList(c.stateDir), columns: await notebook.pagesAsColumns(c.stateDir), folded: await notebook.foldedParts(c.stateDir), apart: mode.apart, readOnly: mode.readOnly });
        }
        case 'POST /api/notebook/language':
          await notebook.setWindowLanguage(c.stateDir, body?.language);
          return json(200, { ok: true });
        case 'POST /api/notebook/going':
          if (body?.page === undefined) await notebook.setGoingAs(c.stateDir, body?.going);
          else await notebook.setPageAs(c.stateDir, body.page, body.going);
          return json(200, { ok: true });
        case 'POST /api/notebook/folded':
          await notebook.setFolded(c.stateDir, body?.part, body?.folded);
          return json(200, { ok: true });
        case 'POST /api/notebook/kind':
          await notebook.setPageKind(c, body?.folder, body?.kind);
          return json(200, { ok: true });
        case 'POST /api/notebook/show':
          await notebook.showDivider(c, body?.folder, body?.shown);
          return json(200, { ok: true });
        case 'POST /api/notebook/order':
          // null: the one the folders' names say.
          await (body?.folders === null ? notebook.orderByNames(c.stateDir) : notebook.orderDividers(c, body?.folders));
          await recolour();
          return json(200, { ok: true });
        case 'POST /api/notebook/colour':
          await notebook.colourDivider(c, body?.folder, body?.colour);
          await recolour();
          return json(200, { ok: true });
        case 'POST /api/notebook/obsidian-colours':
          await showSectionColours(c, body?.on, obsidian);
          return json(200, { colours: await sectionColours(c) });
        case 'GET /api/notebook/divider-choices':
          return json(200, { ...(await dividerChoices(c, (await notebook.dividers(c)).map((d) => d.folder))), ...(await places()) });
        case 'GET /api/notebook/places':
          return json(200, await places());
        case 'GET /api/notebook/templates':
          return json(200, { templates: await ownTemplates(c), habits: heatHabits(c), withTemplate: WITH_TEMPLATE });
        case 'POST /api/notebook/make-template':
          return json(200, { note: await makeTemplate(c, body) });
        case 'POST /api/notebook/copy-template':
          return json(200, { note: await copyTemplate(c, body) });
        case 'POST /api/notebook/template':
          await chooseTemplate(c, body?.folder, body?.template);
          return json(200, { ok: true });
        case 'POST /api/notebook/divider-folders':
          await addFolders(c, body?.folder, body?.kind, body?.folders);
          return json(200, { ok: true });
        case 'GET /api/notebook/archived':
          return json(200, await archived(c));
        case 'GET /api/notebook/stamp':
          return json(200, { text: await notebook.stamp(c, asked('note'), now) });
        case 'GET /api/notebook/note-folders':
          return json(200, await noteFolders(c));
        case 'GET /api/notebook/links-here': {
          const note = asked('note');
          const its = await linksHere(c, note);
          // A person's note, and a rune's, say it their own way already.
          const person = its.length && (await readPerson(c, note, (await this.editorFor(c).open(note)) ?? '', now));
          if (person) return json(200, []);
          const drawn = new Set((its.length ? await drawnDays(c, note, now) : null)?.map((d) => d.note));
          return json(200, its.filter((n) => !drawn.has(n.note)));
        }
        case 'GET /api/notebook/links-to':
          return json(200, { count: await linksTo(c, asked('note')) });
        case 'POST /api/notebook/delete-note':
          return json(200, await (mode.alone ?? ((run) => run()))(() => deleteNote(c, body, now)));
        case 'POST /api/notebook/undo-delete':
          return json(200, await (mode.alone ?? ((run) => run()))(() => undoDelete(c, body)));
        case 'GET /api/notebook/trash':
          return json(200, await trashed(c));
        case 'GET /api/notebook/trash-note':
          return json(200, { text: await trashedText(c, asked('trash')) });
        case 'POST /api/notebook/restore-note':
          return json(200, await (mode.alone ?? ((run) => run()))(() => restoreNote(c, body)));
        case 'POST /api/notebook/rename-note':
        case 'POST /api/notebook/move-note':
        case 'POST /api/notebook/archive-note':
        case 'POST /api/notebook/back-note': {
          const { configPath } = mode;
          if (!configPath) throw new NoteError('The notes can’t be moved here.');
          const change = ({ rename: renameNote, move: moveNoteTo, archive: archiveNote, back: putNoteBack } as Record<string, typeof renameNote>)[route.slice('POST /api/notebook/'.length, -'-note'.length)];
          const { folder: note, ...done } = await (mode.alone ?? ((run) => run()))(async () => {
            const settings = loadConfig(configPath);
            return change(settings, body, { configPath, editor: this.editorFor(settings) }, now);
          });
          return json(200, { note, ...done });
        }
        case 'POST /api/notebook/add-divider':
        case 'POST /api/notebook/rename-divider':
        case 'POST /api/notebook/archive-divider':
        case 'POST /api/notebook/restore-divider':
        case 'POST /api/notebook/number-divider': {
          const { configPath } = mode;
          if (!configPath) throw new NoteError('The sections can’t be changed here.');
          const changes: Record<string, (c: Config, body: any, tools: { configPath: string; editor: NoteEditor }) => Promise<unknown>> = { add: addDivider, rename: renameDivider, archive: archiveDivider, restore: restoreDivider, number: orderInNames };
          const change = changes[route.slice('POST /api/notebook/'.length, -'-divider'.length)];
          const job = async () => {
            const now = loadConfig(configPath);
            const done = await change(now, body, { configPath, editor: this.editorFor(now) });
            await recolour(loadConfig(configPath));
            return done;
          };
          return json(200, await (mode.alone ?? ((run) => run()))(job));
        }
        case 'GET /api/notebook/home':
          return json(200, await readHome(c, now));
        case 'GET /api/notebook/home-month':
          return json(200, await homeMonth(c, asked('month'), now));
        case 'GET /api/notebook/month':
          return json(200, await notebook.calendarMonth(c, asked('folder'), asked('month')));
        case 'GET /api/notebook/shelf':
          return json(200, await shelfPage(c, asked('folder')));
        case 'GET /api/notebook/sheets':
          return json(200, await notebook.sheets(c, asked('folder')));
        case 'GET /api/notebook/area':
          return json(200, await readArea(c, asked('folder'), now));
        case 'POST /api/notebook/add-note':
          return json(200, { note: await addToArea(c, body, now) });
        case 'POST /api/notebook/add-to-role':
          return json(200, { note: await addToRole(c, body, edit) });
        case 'POST /api/notebook/sort':
          return json(200, { note: await sortInArea(c, body) });
        case 'GET /api/notebook/days': {
          const its = (await this.editorFor(c).open(asked('note'))) ?? '';
          return json(200, [...(await dayLists(c, asked('note'), its)), ...(await mediaLists(c, its, now)), ...(await heatmaps(c, its, now))]);
        }
        case 'GET /api/notebook/cooked':
          return json(200, await cookedDays(c, asked('note')));
        case 'GET /api/notebook/misc':
          return json(200, await readMisc(c, asked('folder'), asked('q')));
        case 'POST /api/notebook/add-misc':
          return json(200, { note: await addMisc(c, body, await textFor(c, body?.divider, now)) });
        case 'GET /api/notebook/spirit':
          return json(200, await readSpirit(c, asked('folder'), now));
        case 'GET /api/notebook/drawn':
          return json(200, await drawnDays(c, asked('note'), now));
        case 'GET /api/notebook/moon':
          if (!notebook.isDate(asked('date'))) throw new NoteError('Choose the day.');
          return json(200, { phase: moonOn(asked('date')) });
        case 'POST /api/notebook/studying':
          return await change(text('note'), (t) => studyingSet(t, body.value, body.was));
        case 'POST /api/notebook/celebration':
          return await change(text('note'), (t) => celebrationIn(t, body, c.language));
        case 'POST /api/notebook/explain':
          return await change(text('note'), (t) => explained(t, text('note'), c.language));
        case 'POST /api/notebook/add-practice':
          return json(200, { note: await addPractice(c, body, now) });
        case 'POST /api/notebook/add-drawn':
          return json(200, { note: await addDrawn(c, body) });
        case 'POST /api/notebook/fill-tarot':
          return json(200, { made: await fillTarot(c, body) });
        case 'POST /api/notebook/add-study':
          return json(200, { note: await addStudy(c, body) });
        case 'GET /api/notebook/people':
          return json(200, await readPeople(c, now));
        case 'GET /api/notebook/person': {
          const content = await this.editorFor(c).open(asked('note'));
          if (content === null) throw new NoteError('This note is not there any more.');
          return json(200, await readPerson(c, asked('note'), content, now));
        }
        case 'POST /api/notebook/person':
          return await change(text('note'), (t) => personSet(t, body));
        case 'POST /api/notebook/add-person':
          return json(200, { note: await addPerson(c, body, now) });
        case 'GET /api/notebook/with':
          return json(200, await readWith(c, notebook.todayNote(c, onDay(asked('date')))));
        case 'POST /api/notebook/with': {
          const day = sameDay();
          if ((await this.editorFor(c).open(day)) === null) throw new NoteError('Today’s note isn’t there yet.');
          const item = await whoToWrite(c, body, now);
          if (item === null) return json(200, { unknown: true });
          return await change(day, (t) => withSomeone(t, item));
        }
        // Who an event of the day or a task is with: someone more, someone less, or only for this time.
        case 'POST /api/notebook/who': {
          const link = typeof body?.remove === 'string' ? body.remove : typeof body?.name === 'string' ? await whoToWrite(c, body, now) : '';
          if (link === null) return json(200, { unknown: true });
          const item = link && !link.startsWith('[[') ? `[[${link}]]` : link;
          const to = (w: With | undefined) => (typeof body?.once === 'boolean' ? withOnce(w, body.once) : !item ? w : body.remove ? withoutOne(w, item) : withOne(w, item));
          const w = await changeWho(c, body, sameDay(), now, edit, to);
          return json(200, (await namesIn(c, [{ ...(w ? { with: w } : {}) }]))[0]);
        }
        case 'POST /api/notebook/without':
          return await change(sameDay(), (t) => withoutSomeone(t, body?.name));
        case 'GET /api/notebook/health':
          return json(200, await readHealth(c, asked('folder'), asked('month'), now));
        case 'GET /api/notebook/health-month':
          return json(200, await readHealthMonth(c, asked('month'), now));
        case 'POST /api/notebook/training': {
          const { note, change: how } = await trainingChange(c, body, now);
          return await change(note, how);
        }
        case 'POST /api/notebook/plan': {
          const { note, change: how } = await planChange(c, body);
          return await change(note, how);
        }
        case 'GET /api/notebook/follow':
          return json(200, (await tasksToFollow(c, c.vault)).filter((t) => !c.healthTasks?.some((x) => sameTask(x, t.title))));
        case 'POST /api/notebook/follow': {
          const { configPath } = mode;
          if (!configPath) throw new NoteError('The settings can’t be changed here.');
          const title = text('title').trim();
          if (!title) throw new NoteError('Choose the task to follow.');
          const r = await editSettings(configPath, (raw) => {
            const rest = (Array.isArray(raw.healthTasks) ? raw.healthTasks : []).filter((t: unknown) => typeof t === 'string' && !sameTask(t, title));
            raw.healthTasks = body?.off === true ? rest : [...rest, title];
            if (!raw.healthTasks.length) delete raw.healthTasks;
          });
          if (!r.ok) throw new NoteError('errors' in r ? r.errors[0].message : 'The settings have just changed. Try again.');
          return json(200, { ok: true });
        }
        case 'POST /api/notebook/cycle': {
          const { configPath } = mode;
          if (!configPath) throw new NoteError('The settings can’t be changed here.');
          // Only whether it shows: the days in the notes stay, and so do the settings that say where they are.
          const r = await editSettings(configPath, (raw) => {
            const { hidden: _, ...cycle } = raw.vault?.cycle ?? {};
            raw.vault = { ...raw.vault, cycle: { ...cycle, ...(body?.hidden === true ? { hidden: true } : {}) } };
          });
          if (!r.ok) throw new NoteError('errors' in r ? r.errors[0].message : 'The settings have just changed. Try again.');
          return json(200, { ok: true });
        }
        case 'POST /api/notebook/plan-done': {
          const { note, change: how } = await planDone(c, body, now);
          return await change(note, how);
        }
        case 'POST /api/notebook/plan-join': {
          const { note, change: how } = await planJoin(c, body, now);
          return await change(note, how);
        }
        case 'POST /api/notebook/plan-next': {
          const { note, change: how } = await planStart(c, body, now);
          return await change(note, how);
        }
        case 'POST /api/notebook/period': {
          const property = cycleOn(c) && c.vault.cycle.property?.trim();
          if (!property) throw new NoteError('Choose the property for the period first, in Settings.');
          const { on, off } = periodChange(body, localDate(now));
          // Before anything is written: a day the phone has would still count, whatever its note says.
          if ((await fromPhone(c, off)).length) throw new NoteError('Some of these days come from the phone. Change them in the app that has your period.');
          for (const [days, is] of [[on, true], [off, false]] as const) for (const date of days) {
            const day = notebook.dailyNoteOf(c, date);
            const there = (await this.editorFor(c).open(day)) !== null;
            // A day with no note has no period to take out.
            if (!there && !is) continue;
            if (!there) await notebook.newDayNote(c, date, now);
            await edit(day, (t) => periodSet(t, property, is));
          }
          return json(200, { ok: true });
        }
        case 'POST /api/notebook/medication':
          return await change(text('note'), (t) => medicationChanged(t, body, localDate(now)));
        case 'POST /api/notebook/month-note':
          return await change(text('note'), (t) => monthNoteSet(t, body));
        case 'POST /api/notebook/add-appointment':
          return json(200, { note: await addAppointment(c, body, now) });
        case 'GET /api/notebook/recipes':
          return json(200, await readRecipes(c, asked('folder')));
        case 'POST /api/notebook/add-recipe':
          return json(200, await addRecipe(c, body, now, this.readPage));
        case 'GET /api/notebook/shopping':
          return json(200, await shoppingLists(c));
        case 'POST /api/notebook/shop':
          return json(200, await shop(c, body, edit));
        case 'GET /api/notebook/crafts':
          return json(200, await readCrafts(c, asked('folder'), now));
        case 'GET /api/notebook/craft': {
          const content = await this.editorFor(c).open(asked('note'));
          if (content === null) throw new NoteError('This note is not there any more.');
          return json(200, { craft: await craftOf(c, asked('note'), content, now) });
        }
        case 'POST /api/notebook/add-craft':
          return json(200, { note: await addCraft(c, body, now) });
        case 'POST /api/notebook/left-off': {
          const { by, row, remember } = body ?? {};
          await edit(text('note'), (t) => leftOffSet(t, { by, row, remember }, c.language));
          return json(200, { craft: await craftOf(c, body.note, (await this.editorFor(c).open(body.note)) ?? '', now) });
        }
        case 'POST /api/notebook/photo': {
          const image = text('image');
          await imageIn(c, text('note'), image);
          return await change(text('note'), (t) => withPhoto(t, image, c.language));
        }
        case 'GET /api/notebook/systems':
          return json(200, await readSystems(c, asked('folder'), now));
        case 'POST /api/notebook/add-play':
          return json(200, { note: await addToSystem(c, body, now) });
        case 'POST /api/notebook/add-game':
          return json(200, { note: await addGame(c, body, now) });
        case 'GET /api/notebook/oracles':
          return json(200, await oracles(c, asked('folder'), asked('system')));
        case 'GET /api/notebook/note-oracle': {
          const content = await this.editorFor(c).open(asked('note'));
          if (content === null) throw new NoteError('This note is not there any more.');
          return json(200, await oracleFor(c, asked('note'), content));
        }
        case 'POST /api/notebook/oracle': {
          const chosen = await chooseOracle(c, body);
          return await change(chosen.note, chosen.change);
        }
        case 'POST /api/notebook/sort-play':
          return json(200, { note: await sortInSystem(c, body) });
        case 'POST /api/notebook/game':
          return await change(text('note'), (t) => gameIn(t, body.state, localDate(now), c.language));
        case 'GET /api/notebook/find-book':
          return json(200, { book: await findBook(c, asked('name')) });
        case 'GET /api/notebook/book': {
          const { type, bytes } = await notebook.vaultBook(c, asked('book'));
          // For the order by last use only: a book opens even if this can't be kept.
          await notebook.bookOpened(c.stateDir, asked('book'), now).catch(() => {});
          return send(type, bytes);
        }
        case 'GET /api/notebook/reading': {
          const content = await this.editorFor(c).open(asked('note'));
          if (content === null) throw new NoteError('This note is not there any more.');
          return json(200, await readingOf(c, content));
        }
        case 'GET /api/notebook/pdfs':
          return json(200, await vaultPdfs(c, asked('note')));
        case 'POST /api/notebook/source': {
          const name = body?.book === null ? null : await linkName(c, body?.book);
          return await change(text('note'), (t) => withBook(t, name));
        }
        case 'POST /api/notebook/page':
          return await change(text('note'), (t) => onPage(t, body.page, c.language));
        case SENDS_IMAGE: {
          // Only kept: the page writes its link where the cursor is.
          const note = asked('note');
          if (!Buffer.isBuffer(body) || (await this.editorFor(c).open(note)) === null) throw new NoteError('This note is not there any more.');
          return json(200, { image: await addImage(c, note, url.searchParams.get('name') ?? '', body, now) });
        }
        case SENDS_ANY: {
          const note = asked('note');
          if (!Buffer.isBuffer(body) || (await this.editorFor(c).open(note)) === null) throw new NoteError('This note is not there any more.');
          return json(200, { file: await addFile(c, note, asked('name'), body) });
        }
        case 'POST /api/notebook/open-file': {
          const { file, opens } = await fileIn(c, text('note'), text('name'));
          this.openFile(file, opens);
          return json(200, { opens });
        }
        case SENDS_PDF: {
          // The PDF itself is what's sent; which note it's for comes in the address.
          const note = asked('note');
          if (!Buffer.isBuffer(body) || (await this.editorFor(c).open(note)) === null) throw new NoteError('This note is not there any more.');
          const { book, made } = await addPdf(c, note, asked('name'), body);
          try {
            const name = await linkName(c, book);
            await edit(note, (t) => withBook(t, name));
          } catch (e) {
            if (made) await fs.rm(path.join(c.vaultPath, book), { force: true });
            throw e;
          }
          return json(200, { book });
        }
        case 'GET /api/notebook/projects':
          return json(200, { ...(await notebook.projects(c, asked('folder'), now)), board: await boardIn(c, asked('folder')) });
        case 'POST /api/notebook/project':
          return await change(text('note'), (t) => notebook.projectIn(t, body.state, localDate(now), c.language));
        case 'POST /api/notebook/update':
          return await change(text('note'), (t) => notebook.projectUpdated(t, body.text, localDate(now), c.language));
        case 'GET /api/notebook/note-image': {
          const { type, bytes } = await notebook.vaultImage(c, await imageIn(c, asked('note'), asked('name')));
          return send(type, bytes);
        }
        case 'GET /api/notebook/image': {
          const { type, bytes } = await notebook.vaultImage(c, asked('image'));
          return send(type, bytes);
        }
        case 'POST /api/notebook/day':
          return json(200, { note: await notebook.newDayNote(c, body?.date, now) });
        case 'GET /api/notebook/divider':
          return json(200, await notebook.chapters(c, asked('folder')));
        case 'GET /api/notebook/search':
          return json(200, await notebook.search(c, asked('q')));
        case 'GET /api/notebook/note': {
          const content = await this.editorFor(c).open(asked('note'));
          return json(200, { text: content, ...(content !== null && url.searchParams.has('place') ? { place: { ...(await placeOf(c, asked('note'), now)), ...(isWeek(c, asked('note'), content) ? { week: true } : {}) } } : {}) });
        }
        case 'GET /api/notebook/filters':
          return json(200, await readFilters(c, asked('folder')));
        case 'POST /api/notebook/filters':
          await notebook.setFilters(c, body);
          return json(200, { ok: true });
        case 'POST /api/notebook/base':
          return json(200, { base: await makeBase(c, body?.folder) });
        case 'GET /api/notebook/project-types':
          return json(200, { types: await projectTypes(c, await notebook.mustBeDivider(c, asked('folder'))), shapes: shapes(c.language) });
        case 'POST /api/notebook/add-project-type':
          return json(200, await addProjectType(c, body));
        case 'GET /api/notebook/fields': {
          const content = await this.editorFor(c).open(asked('note'));
          return json(200, content === null ? {} : await knownFields(c, asked('note'), content));
        }
        case 'POST /api/notebook/links':
          return json(200, [...(await notebook.linkedNotes(c, text('note'), text('text'))), ...(await lockedLinks(c, text('text'))).map((l) => ({ ...l, locked: true }))]);
        case 'POST /api/notebook/sync':
          return json(200, await this.editorFor(c).sync(text('note'), text('base'), text('mine')));
        case 'POST /api/notebook/put-back':
          return json(200, { made: await this.editorFor(c).putBack(text('note'), text('mine')) });
        case 'POST /api/notebook/new':
          if (body?.kind !== undefined) return json(200, { note: await newTitle(c, body?.folder, body?.title, body.kind, now) });
          return json(200, { note: await notebook.newNote(c, body?.folder, body?.title, await projectTextFor(c, body?.folder, now, body?.type)) });
        case 'GET /api/notebook/inboxes':
          return json(200, await readInbox(c));
        case 'GET /api/notebook/week':
          return json(200, await readWeek(c, asked('note'), now));
        case 'POST /api/notebook/week-project':
          await weekProject(c, body, now, edit);
          return json(200, { ok: true });
        case 'GET /api/notebook/inbox':
          return json(200, await notebook.inboxNotes(c));
        case 'POST /api/notebook/inbox':
          await notebook.addToInbox(c, body?.text, now);
          return json(200, await notebook.inboxNotes(c));
        case 'GET /api/notebook/media':
          return json(200, await dayMedia(c, onDay(asked('date'))));
        case 'POST /api/notebook/media':
          return json(200, await addMedia(c, body ?? {}, onDay(body?.date), edit));
        case 'GET /api/notebook/choices':
          return json(200, await habitChoices(c, now));
        case 'POST /api/notebook/habit': {
          const value = linkChosen(body?.value, (await habitChoices(c, now))[body?.property]);
          // The service only joins the last days' values: before them, the final one is written here too.
          const old = body?.other === true && body.date < addDays(localDate(now), -c.treinoLookbackDays);
          const given = (t: string) => habitGiven(t, c.habits, body.property, value);
          return await change(sameDay(), (t) => (old ? withTyped(c.habits.filter((h) => h.property === body.property), given(t)) : given(t)));
        }
        case 'POST /api/notebook/rest':
          return await change(sameDay(), (t) => restGiven(t, body?.rest));
        case 'POST /api/notebook/task':
          await tickInDay(c, body, sameDay(), edit, body.other === true && body.date !== localDate(now));
          return json(200, { ok: true });
        // Who a Linear issue in the day's tasks can be given to, and giving it: straight to Linear, then a refresh.
        case 'GET /api/notebook/linear-people':
        case 'POST /api/notebook/linear-assign': {
          const ref = (await loadState(c.stateDir)).tasks[route.startsWith('GET') ? asked('id') : text('id')];
          if (ref?.source !== 'linear') throw new NoteError('This task has just changed in the note. Try again.');
          if (route.startsWith('GET')) return json(200, { people: (await this.inLinear(c, (l) => l.people(ref.listId))).map(({ id, name }) => ({ id, name })) });
          const person = text('person');
          await (mode.alone ?? ((run) => run()))(() => this.inLinear(c, (l) => l.assign(ref.taskId, person)));
          return json(200, { ok: true });
        }
        // Where a new issue can go and to whom, and making it. The page chooses its ID, so sending it again makes no other.
        case 'GET /api/notebook/linear-teams':
          return json(200, await this.inLinear(c, async (l) => {
            const { id: me, teams } = await l.me();
            return { me, teams: await Promise.all(teams.map(async (t) => ({ id: t.id, name: t.name, people: (await l.people(t.id)).map(({ id, name }) => ({ id, name })) }))) };
          }));
        case 'POST /api/notebook/linear-create': {
          const [id, teamId, assigneeId, dueDate] = [text('id'), text('team'), text('person'), text('due')];
          const title = text('title').replace(/\s+/g, ' ').trim();
          if (!title) throw new NoteError('Write what is to be done.');
          if (!UUID.test(id) || (dueDate && !notebook.isDate(dueDate))) throw new NoteError('Unknown day.');
          const made = await (mode.alone ?? ((run) => run()))(() => this.inLinear(c, (l) => l.create({ id, teamId, title: title.slice(0, 500), assigneeId, ...(dueDate ? { dueDate } : {}) })));
          return json(200, { issue: made.identifier, url: safeLinearUrl(made.url) ?? null });
        }
        // The state of an issue in the day's tasks, straight to Linear too.
        case 'GET /api/notebook/linear-states':
        case 'POST /api/notebook/linear-state': {
          const ref = (await loadState(c.stateDir)).tasks[route.startsWith('GET') ? asked('id') : text('id')];
          if (ref?.source !== 'linear') throw new NoteError('This task has just changed in the note. Try again.');
          if (route.startsWith('GET')) return json(200, { states: inOrder(await this.inLinear(c, (l) => l.states(ref.listId))).map(({ id, name }) => ({ id, name })) });
          const to = text('state');
          await (mode.alone ?? ((run) => run()))(() => this.inLinear(c, (l) => l.setState(ref.taskId, to)));
          return json(200, { ok: true });
        }
        case 'GET /api/notebook/issues':
          return json(200, { ...(await issuesPage(c, asked('folder'), now)), board: await boardIn(c, asked('folder')) });
        // A comment on the issue a note is about. The page chooses its ID, so sending it again makes no other.
        case 'POST /api/notebook/linear-comment': {
          const issue = said((await this.editorFor(c).open(text('note'))) ?? '', 'issue');
          const issueId = Object.entries((await loadState(c.stateDir)).linear?.notes ?? {}).find(([, n]) => n.issue === issue)?.[0];
          if (!issue || !issueId) throw new NoteError('This note is not an issue’s.');
          const comment = text('text').trim();
          if (!comment || !UUID.test(text('id'))) throw new NoteError('Write the comment first.');
          await (mode.alone ?? ((run) => run()))(() => this.inLinear(c, (l) => l.comment({ id: text('id'), issueId, body: comment })));
          return json(200, { ok: true });
        }
        // The day or the priority of an issue in the day's tasks.
        case 'POST /api/notebook/linear-change': {
          const ref = (await loadState(c.stateDir)).tasks[text('id')];
          if (ref?.source !== 'linear') throw new NoteError('This task has just changed in the note. Try again.');
          const value = text('value');
          const priority = PRIORITIES.indexOf(value);
          if (body.what === 'due' ? value && !notebook.isDate(value) : body.what !== 'priority' || priority < 0) throw new NoteError('Unknown day.');
          await (mode.alone ?? ((run) => run()))(() => this.inLinear(c, (l) => l.change(ref.taskId, body.what === 'due' ? { dueDate: value || null } : { priority })));
          return json(200, { ok: true });
        }
        // In its note, as a card dragged in Obsidian: the refresh that follows sends it, or a later one when Linear can't be reached.
        case 'POST /api/notebook/issue-change': {
          const to = await issueChanged(c, text('what'), text('value'));
          await (mode.alone ?? ((run) => run()))(() => edit(text('note'), to));
          return json(200, { ok: true });
        }
        case 'GET /api/notebook/linear-projects':
          return json(200, { projects: (await this.inLinear(c, (l) => l.projects())).filter((p) => safeLinearUrl(p.url)) });
        case 'POST /api/notebook/linear-project': {
          const link = safeLinearUrl(text('url'));
          if (!link) throw new NoteError('This is not a Linear project.');
          await (mode.alone ?? ((run) => run()))(() => edit(text('note'), (t) => {
            const next = setOrAddProperties(t, { linear: link });
            if (next === null && readProperty(t, 'linear') === undefined) throw new NoteError('This note has no properties to write in.');
            return next ?? t;
          }));
          return json(200, { ok: true });
        }
        case 'GET /api/notebook/tasks':
          return json(200, await tasksNamed(c, now));
        case 'POST /api/notebook/tick':
          await tickInList(c, body, now, edit);
          return json(200, { ok: true });
        case 'POST /api/notebook/add-task':
          await addToList(c, body, edit);
          return json(200, await tasksNamed(c, now));
        case 'POST /api/notebook/change-task':
          await changeInList(c, body, edit);
          return json(200, await tasksNamed(c, now));
        case 'POST /api/notebook/delete-task':
          await deleteTask(c, body, now, edit);
          return json(200, await tasksNamed(c, now));
        case 'POST /api/notebook/file':
          return json(200, { note: await notebook.fileNote(c, body?.note, body?.folder) });
        default:
          return json(404, { error: 'not found' });
      }
    } catch (e) {
      if (!(e instanceof NoteError)) throw e;
      json(422, { error: e.message });
    }
  }
}
