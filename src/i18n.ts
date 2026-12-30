// SPDX-License-Identifier: GPL-3.0-or-later
// The text the service writes, in each language it can write in (config.language): into the vault (the agenda, event
// notes, the review, mirror notes, the Home…) and into the status line's warnings. Settings page and log text is
// English only. Section marker names (agenda, evento, tarefas…) are not text: they never change with the language.

import type { Language } from './config.ts';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export interface Texts {
  // Dates
  /** 'YYYY-MM-DD' as a short day and month: 07/12, 7 Dec. */
  dayMonth: (date: string) => string;
  /** Short weekday names, Sunday first. */
  weekdays: string[];

  // The agenda
  noTitle: string;
  /** The birthdays among the events: the name their calendar shows, and what each says; `turns` when the year is known. */
  birthdays: string;
  birthday: (name: string, turns?: number) => string;
  allDay: string;
  since: (dayMonth: string) => string;
  now: string;
  nothingToday: string;
  agendaTitle: string;
  events: (n: number) => string;
  tasksTitle: string;
  projectsTitle: string;
  /** The agenda's media callout: what you're reading, watching, playing or listening to. */
  mediaNowTitle: string;
  /** How long a title has been in progress, from its start. */
  mediaSince: (days: number) => string;
  overdueCount: (n: number) => string;
  todayCount: (n: number) => string;
  tasksCount: (n: number) => string;
  eventsHeading: string;
  overdueGroup: string;
  todayGroup: string;

  // Event notes
  eventFallbackName: string;
  eventSuffix: string;
  cancelled: string;
  movedFrom: (date: string) => string;
  nextDates: string;
  noNextDates: string;

  // The review
  reviewName: string;
  inboxes: (n: number) => string;
  notes: (n: number) => string;
  overdueTasks: string;
  tasksUnreadable: string;
  none: string;
  nextWeek: (from: string, to: string) => string;
  nothingPlanned: string;
  habitsHeading: string;
  noHabits: string;
  /** A number habit's average over the week: "avg 7940". */
  average: (value: string) => string;
  /** Days done in a row up to today. */
  inARow: (n: number) => string;
  /** The monthly and yearly reviews: a habit's longest run of days done. */
  bestStreak: (n: number) => string;
  /** A habit's weekly goal (HabitDef.perWeek), reached or not; its weeks in a row; a period's weeks that reached it. */
  weekGoal: (n: number, reached: boolean) => string;
  weeksInARow: (n: number) => string;
  weeksReached: (reached: number, total: number) => string;
  bestWeekStreak: (n: number) => string;
  /** The Home's habits section (habitRecords.ts): its title, a count of weeks, and the best run ("best 30 days"). */
  streaksTitle: string;
  weeksCount: (n: number) => string;
  bestRecord: (count: string) => string;
  tasksDoneHeading: string;
  mostTasksMonth: string;
  projectsHeading: string;
  projectsStarted: string;
  projectsFinished: string;
  projectsInProgress: string;
  /** The monthly and yearly reviews' "what moved": the projects' updates in the period (projects.ts updates). */
  movedHeading: string;
  projectsCount: (n: number) => string;
  updatesCount: (n: number) => string;
  /** The reviews' projects worked on (the daily notes' making list, making.ts), and a count of days. */
  makingWeekHeading: string;
  makingPeriodHeading: string;
  daysCount: (n: number) => string;
  mediaFinishedHeading: string;
  calendarHeading: string;
  calendarUnreadable: string;
  busiestDays: string;
  busiestMonths: string;
  months: string[];
  /** What the monthly and yearly review templates hold below the summary. */
  monthReviewChecklist: string[];
  yearReviewChecklist: string[];
  mediaHeading: string;
  /** The weekly review's media finished and started that week (by their end and start). */
  mediaFinishedWeek: string;
  mediaStartedWeek: string;
  nothingRecorded: string;
  /** The weekly review's callouts: the week gone by as cards, what's to clear, the week's media and projects. */
  weekTitle: (from: string, to: string) => string;
  toClear: (n: number) => string;
  daysWritten: (n: number, of: number) => string;
  /** The months' full names, January first. */
  monthsLong: string[];
  /** The monthly health note (healthMonth.ts). */
  workoutDays: (n: number) => string;
  stepsPerDay: (n: number) => string;
  sleepPerNight: (h: string) => string;
  healthLegend: string;
  workoutsHeading: string;
  noWorkouts: string;
  medicationHeading: string;
  noMedicationChanges: string;
  /** The health hub's last 7 days (healthMonth.ts). */
  lastDays: (from: string, to: string) => string;
  /** The menstrual cycle (cycle.ts). */
  cyclePeriod: (day: number, of?: number) => string;
  cycleDay: (day: number) => string;
  nextPeriod: (date: string, days?: number) => string;
  periodLate: (days: number) => string;
  periodsIn: (ranges: string) => string;
  cyclesAverage: (days: number) => string;
  cycleLength: (days: number) => string;
  periodLegend: string;
  /** The training log's month (trainingMonth.ts). */
  noSessions: string;
  trainingWeek: string;
  sessionsHeader: string;
  timeHeader: string;
  /** The line under an entry made for a day the phone recorded, to fill in. */
  trainingStub: string;
  /** After it, only when the vault reads the cycle. */
  trainingCycle: string;
  /** An event on many of next week's days, listed once: on how many. */
  repeatsOn: (n: number) => string;
  /** The Linear issues finished in the week, in its review. */
  issuesFinished: (n: number) => string;
  weekMediaTitle: string;
  finishedBadge: string;
  startedBadge: string;
  /** The review's projects whose note hasn't changed for a while. */
  staleProjects: (n: number) => string;
  daysUntouched: (days: number) => string;
  staleProjectsHint: string;
  /** Under a stalled project: what its "Where I left off" says. */
  leftOff: string;
  /** The boxes under a stalled project; ticking one sets its status (projects.ts, PROJECT_ACTIONS). */
  pauseProject: string;
  finishProject: string;
  /** A project's updates log: its heading (without "## "), the last entry's label, the review's field to write one. */
  updatesHeading: string;
  lastUpdate: string;
  updateField: string;
  /** What the review's field becomes once its text is in the project, with the day. */
  updated: (dayMonth: string) => string;
  /** The status values Pause and Finish set, as the Project template says them. */
  statusPaused: string;
  statusFinished: string;
  /** The projects' board in Obsidian: its view, and its file when the folder's name is taken. */
  board: string;
  /** What a ticked box becomes once done, with the day. */
  projectPaused: (dayMonth: string) => string;
  projectFinished: (dayMonth: string) => string;

  // The Home, the media hub, mirror notes
  todayNote: string;
  reviewsLink: string;
  onThisDay: string;
  /** The line under the Home's calendar that says what its marks mean. */
  calendarLegend: string;
  /** The Home's today section: its title, the week's number, the next event's time, tasks done and to do. */
  todayTitle: string;
  /** The Home's progress section: media and projects as cards, and a project's status on its card. */
  inProgressTitle: string;
  makingStatus: string;
  /** The Home's areas section: its title, and how many of an area's notes changed in the last 7 days. */
  areasTitle: string;
  changedThisWeek: (n: number) => string;
  weekNumber: (n: number) => string;
  nextAt: (time: string) => string;
  tasksDone: (n: number) => string;
  tasksToDo: (n: number) => string;
  /** A weekly goal's streak, short: "3 wk". */
  weeksShort: (n: number) => string;
  accountsHeading: string;
  noAccounts: string;
  appTypes: Record<'books' | 'films' | 'series' | 'games' | 'music' | 'other', string>;
  mirrorComment: (key: string) => string;
  fromOtherNotes: string;

  // Notes a Fix creates (vaultRequirements.ts).
  /** The weekly review template's checklist, under its markers. */
  reviewChecklist: string[];
  /** The daily template's headings, under the agenda. */
  /** The Kit and Entry templates (docs/kits.md), whole. Their headings are what projects.ts reads ("Where I left off"). */
  kitTemplate: string[];
  entryTemplate: string[];
  /** The Liveplay template (docs/how-it-works.md, Liveplays), whole: a tabletop game watched, of one episode or more. */
  liveplayTemplate: string[];
  /** An episode added to a liveplay's note (liveplay.ts), as the template's: its heading and lines. */
  liveplay: { episodes: string; episode: (n: string) => string; link: string; watchedOn: string; comments: string };
  /** The Project template (docs/projects.md), whole: a project in progress, with where you left off. */
  projectTemplate: string[];
  /** The heading under an event note's section. */
  notesHeading: string;
  /** A media note's properties, as the template has them. */
  mediaProperties: [string, string][];
  mediaDays: string;
  mediaWeek: string;
  mediaMonth: string;
  /** The hub's lists of media notes, by their status (and, finished, by their end date). */
  mediaNow: string;
  mediaWant: string;
  mediaFinished: string;
  /** The hub's index of the media notes, grouped by type. */
  mediaByType: string;
  /** A media note's type values, in the order the code counts on: book, film, series, game, ttrpg, music, podcast, artist, other. */
  mediaTypes: string[];
  /** The folders made in the media folder for what you listen to: albums and artists, and podcasts. */
  listeningFolders: [string, string];
  /** mediaTypes in the plural, in the same order (the reviews' totals). */
  mediaTypesPlural: string[];
  /** The media gallery's (Obsidian Bases) view of every title. */
  mediaAll: string;
  /** The gallery's view of the last 7 days. */
  mediaRecent: string;
  /** A media note's status values: want; now, by medium; done, by medium; dropped. */
  mediaStatus: { want: string; now: string[]; done: string[]; dropped: string };
  /** The Media template's line saying what its properties take, and its heading for your own words. */
  mediaHint: string;
  mediaThoughts: string;
  /** Quick capture (capture.ts): a note's name when it has no title, before the time; the phone app's captures file. */
  quickNote: string;
  phoneCapturesFile: string;
  /** The phone app's file for the names and places it asks for (phoneMoves.ts). */
  phoneMovesFile: string;
  /** The properties a looked-up media note gets (mediaDetails.ts), besides the template's genre and link. */
  mediaDetailKeys: { cover: string; creator: string; year: string; pages: string; runtime: string; seasons: string; platforms: string; synopsis: string };
  /** A media note's card: its title and labels by kind (book, film, series), and what it says when nothing was filled. */
  /** An album's tracks, in its card. */
  tracks: { title: string; disc: (n: number) => string };
  /** An artist's albums (discography.ts). */
  discography: { title: string; count: (n: number) => string; ambiguous: (name: string) => string; none: (name: string) => string };
  /** A TTRPG note's card (ttrpg.ts): its sessions. */
  ttrpgCard: { title: string; sessions: string; first: string; last: string; none: string; more: (n: number) => string };
  /** The monthly and yearly reviews' TTRPG sessions, by game. */
  sessionsHeading: string;
  sessionsCount: (n: number) => string;
  mediaCard: {
    /** By kind: book, film, series, game, music, podcast, artist (mediaDetails.ts KINDS). An artist has no creator. */
    title: [string, string, string, string, string, string, string];
    creator: [string, string, string, string, string, string, string];
    year: string; pages: string; runtime: string; seasons: string; platforms: string; genre: string;
    minutes: (n: string) => string;
    needsKey: string;
    needsIgdb: string;
    /** A podcast's own site, as its link says it. */
    website: string;
    /** Who made it, by kind, as the card's messages say it. */
    who: [string, string, string, string, string, string, string];
    ambiguous: (title: string, who: string) => string;
    /** The same for a podcast, which has no year to tell it by. */
    ambiguousPodcast: (title: string, who: string) => string;
    /** An artist there are several of, or none: nothing written in the note tells which. */
    noArtist: (name: string, several: boolean) => string;
    notFound: (title: string, who: string) => string;
  };
  columns: { media: string; days: string; day: string; withWhom: string; title: string; type: string; genre: string; status: string; since: string; rating: string; finished: string; link: string };

  // Warnings (the status line)
  conflictCopy: (name: string) => string;
  gitConflict: (name: string) => string;
  needsSignIn: (account: string) => string;
  unsentTicks: (n: number) => string;
  /** Linear refused the API key (linear.ts). */
  linearRefused: string;
  linearUnsent: (n: number) => string;
  /** A status typed in an issue's note that its team doesn't have. */
  /** An issue's description and comments, in its note (linearTexts.ts); `linearSend` is read back there. */
  linearDescription: string;
  linearComments: string;
  linearNewComment: string;
  linearSend: string;
  linearNoComments: string;
  linearOlder: string;
  linearResolved: string;
  linearYours: string;
  linearBoth: (issue: string) => string;
  linearTextRefused: (issue: string) => string;
  linearNoState: (issue: string, state: string) => string;
  linearNoDay: (issue: string, said: string) => string;
  linearNoPriority: (issue: string, said: string, all: string) => string;
  /** Someone an issue was given to: no one in the team, or more than one, has that name. */
  linearNoPerson: (issue: string, name: string) => string;
  linearManyPeople: (issue: string, name: string, who: string) => string;
  linearNotGiven: (issue: string, name: string) => string;
  linearNoProject: (note: string, said: string) => string;
  /** A line with #linear that didn't become an issue: which team, no such person, or what Linear says. */
  linearWhichTeam: (title: string, keys: string) => string;
  linearNewNoPerson: (title: string, name: string) => string;
  linearNewManyPeople: (title: string, name: string, who: string) => string;
  linearNotMade: (title: string) => string;
  linearManyProjects: (note: string, said: string) => string;
  /** A project's open issues in Linear, at the top of its part (read back by linearIssuesIn). */
  linearOpen: (n: string) => string;
  linearMore: (n: string) => string;
  /** Google couldn't be reached (no internet, or Google failing) since this time: the agenda's events and tasks are older. */
  googleUnreachable: (since: string) => string;
  unsentTaskChanges: (n: number) => string;
  folderMissingEvents: (folder: string, calendar: string) => string;
  appointmentName: string;
  appointmentsNoSection: string;
  appointmentsPermission: (account: string, calendar: string) => string;
  periodNoProperty: string;
  appointmentHour: (note: string) => string;
  eventTemplateMissing: (template: string) => string;
  eventTemplateNoMarkers: (template: string, marker: string) => string;
  eventTemplateNoId: (template: string, property: string) => string;
  folderMissingNote: (folder: string, note: string) => string;
  templateMissingNote: (template: string, note: string) => string;
  reviewTemplateMissing: (template: string) => string;
  periodTemplateMissing: (kind: 'month' | 'year', template: string) => string;
  reviewNoMarkers: (note: string, marker: string) => string;
  habitsNoteMissing: (note: string, goals: string) => string;
  habitValueMissing: (key: string, raw: string | null, note: string, used: number) => string;
  habitThresholdOrder: (a: string, av: number, b: string, bv: number, note: string, used: string) => string;
  typedByHand: (property: string, date: string) => string;
  typedByHandConflict: (property: string, date: string) => string;
  subtasks: (n: number) => string;
  tasksFolderMissing: (folder: string) => string;
  mirrorNoMarkers: (note: string, list: string) => string;
  unknownTag: (tag: string, file: string) => string;
  taskOnManyLines: (id: string, file: string) => string;
  taskListMove: (title: string, key: string) => string;
  taskBothChanged: (title: string, what: 'text' | 'date') => string;
  taskRepeats: (title: string) => string;
  taskDeleteRepeats: (title: string) => string;
  taskDeleteSubtasks: (title: string) => string;
  unknownTaskId: (note: string, id: string) => string;
  invalidSettings: (message: string) => string;

  // The browser page after signing in
  signedIn: string;
  signInFailed: string;
}

export const TEXTS: Record<Language, Texts> = {
  pt: {
    dayMonth: (d) => `${d.slice(8, 10)}/${d.slice(5, 7)}`,
    weekdays: ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'],

    noTitle: '(sem título)',
    birthdays: 'Aniversários',
    birthday: (name, turns) => (turns ? `${name} faz ${plural(turns, 'ano', 'anos')}` : `${name} faz anos`),
    allDay: 'dia todo',
    since: (d) => `desde ${d}`,
    now: 'agora',
    nothingToday: 'Nada para hoje',
    agendaTitle: 'Agenda',
    events: (n) => plural(n, 'evento', 'eventos'),
    tasksTitle: 'Tarefas',
    projectsTitle: 'Projetos em curso',
    mediaNowTitle: 'A ler, ver e jogar',
    mediaSince: (n) => (n <= 0 ? 'desde hoje' : n === 1 ? 'há 1 dia' : `há ${n} dias`),
    overdueCount: (n) => plural(n, 'atrasada', 'atrasadas'),
    todayCount: (n) => `${n} hoje`,
  tasksCount: (n) => plural(n, 'tarefa', 'tarefas'),
  eventsHeading: 'Eventos',
    overdueGroup: 'Atrasadas',
    todayGroup: 'Hoje',

    eventFallbackName: 'Evento',
    eventSuffix: ' (evento)',
    cancelled: 'cancelado',
    movedFrom: (d) => `mudou de ${d}`,
    nextDates: 'Próximas datas',
    noNextDates: '(nenhuma nas próximas semanas)',

    reviewName: 'Revisão',
    inboxes: (n) => `📥 Caixas de entrada · ${plural(n, 'nota', 'notas')}`,
    notes: (n) => plural(n, 'nota', 'notas'),
    overdueTasks: '⏰ Tarefas atrasadas',
    tasksUnreadable: 'Não foi possível ler o Google Tasks.',
    none: 'Nenhuma',
    nextWeek: (from, to) => `📅 Próxima semana (${from}–${to})`,
    nothingPlanned: 'Nada marcado',
    habitsHeading: '🎯 Hábitos',
    noHabits: 'Sem hábitos',
    average: (v) => `média ${v}`,
    inARow: (n) => `${n} dias seguidos`,
    bestStreak: (n) => `no máximo ${n} dias seguidos`,
    weekGoal: (n, reached) => `objetivo ${n} por semana${reached ? ' ✓' : ''}`,
    weeksInARow: (n) => `${n} semanas seguidas`,
    weeksReached: (r, total) => `cumprido em ${r}/${total} semanas`,
    bestWeekStreak: (n) => `no máximo ${n} semanas seguidas`,
    streaksTitle: '🔥 Sequências',
    weeksCount: (n) => plural(n, 'semana', 'semanas'),
    bestRecord: (count) => `recorde ${count}`,
    tasksDoneHeading: '✅ Tarefas feitas',
    mostTasksMonth: 'Mês com mais',
    projectsHeading: '🧶 Projetos',
    projectsStarted: 'Começados',
    projectsFinished: 'Acabados',
    projectsInProgress: 'Em curso agora',
    movedHeading: '🪡 O que avançou',
    projectsCount: (n) => plural(n, 'projeto', 'projetos'),
    updatesCount: (n) => plural(n, 'atualização', 'atualizações'),
    makingWeekHeading: '🧶 Projetos da semana',
    makingPeriodHeading: '🧶 Dias em projetos',
    daysCount: (n) => plural(n, 'dia', 'dias'),
    mediaFinishedHeading: '🎬 Media acabados',
    calendarHeading: '📅 Calendário',
    calendarUnreadable: 'Não foi possível ler os calendários.',
    busiestDays: 'Dias mais cheios',
    busiestMonths: 'Meses mais cheios',
    months: ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'],
    monthReviewChecklist: ['## O que correu bem', '', '## O que mudar no próximo mês', ''],
    yearReviewChecklist: ['## O ano em poucas palavras', '', '## O que correu bem', '', '## Para o próximo ano', ''],
    mediaHeading: '🎬 Media da semana',
    mediaFinishedWeek: '🏁 Acabados esta semana',
    mediaStartedWeek: '▶️ Começados esta semana',
    nothingRecorded: 'Nada registado',
  weekTitle: (from, to) => `📊 A semana (${from}–${to})`,
  toClear: (n) => `🧹 Para arrumar · ${n}`,
  daysWritten: (n, of) => `✍️ ${n}/${of} dias escritos`,
  workoutDays: (n) => `🏃 ${plural(n, 'dia com treino', 'dias com treino')}`,
  stepsPerDay: (n) => `👣 ${n} passos por dia`,
  sleepPerNight: (h) => `😴 ${h} h por noite`,
  healthLegend: '🏃 treino · 👣 milhares de passos · 😴 horas de sono',
  workoutsHeading: '🏋️ Treinos',
  noWorkouts: 'Nenhum treino',
  medicationHeading: '💊 Medicação',
  noMedicationChanges: 'Sem mudanças',
  lastDays: (from, to) => `💪 Últimos 7 dias (${from}–${to})`,
  cyclePeriod: (n, of) => `🩸 Período · dia ${n}${of ? ` de ~${of}` : ''}`,
  cycleDay: (n) => `🌙 Dia ${n} do ciclo`,
  nextPeriod: (d, n) => `próximo período ~${d}${n ? `, durante ~${n} ${n === 1 ? 'dia' : 'dias'}` : ''}`,
  periodLate: (n) => (n === 1 ? '1 dia de atraso' : `${n} dias de atraso`),
  periodsIn: (r) => `🩸 Período ${r}`,
  cyclesAverage: (n) => `ciclos de ~${n} dias`,
  cycleLength: (n) => `ciclo de ${n} dias`,
  periodLegend: '🩸 período',
  noSessions: 'Ainda nenhuma sessão',
  trainingWeek: 'Semana',
  sessionsHeader: 'Sessões',
  timeHeader: 'Tempo',
  trainingStub: 'Energia: /5',
  trainingCycle: ' · Ciclo: dia ',
  monthsLong: ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'],
  repeatsOn: (n) => (n >= 7 ? 'todos os dias' : `em ${n} dias`),
  issuesFinished: (n) => `☑️ Acabadas no Linear · ${n}`,
  weekMediaTitle: '🎬 Esta semana',
  finishedBadge: '🏁 acabado',
  startedBadge: '▶️ começado',
    staleProjects: (n) => `🧶 Projetos parados · ${n}`,
    daysUntouched: (days) => `${plural(days, 'dia', 'dias')} sem mudanças`,
    staleProjectsHint: 'Escreve a seguir a Atualização e o NotesBook junta-a ao projeto; ou marca Pausar ou Terminar.',
    leftOff: 'Onde parei',
    updatesHeading: 'Atualizações',
    lastUpdate: 'Última atualização',
    updateField: 'Atualização',
    updated: (d) => `Atualizado · ${d}`,
    statusPaused: 'em pausa',
    statusFinished: 'acabado',
    board: 'Quadro',
    pauseProject: 'Pausar',
    finishProject: 'Terminar',
    projectPaused: (d) => `Pausado · ${d}`,
    projectFinished: (d) => `Terminado · ${d}`,

    todayNote: 'Nota de hoje',
    reviewsLink: 'Revisões',
    onThisDay: 'Neste dia',
    todayTitle: '☀️ Hoje',
    inProgressTitle: '⏳ Em curso',
    makingStatus: 'a fazer',
    areasTitle: '🧭 Áreas',
    changedThisWeek: (n) => `✏️ ${n} esta semana`,
    weekNumber: (n) => `semana ${n}`,
    nextAt: (time) => `o próximo às ${time}`,
    tasksDone: (n) => plural(n, 'tarefa feita', 'tarefas feitas'),
    tasksToDo: (n) => `${n} por fazer`,
    weeksShort: (n) => `${n} sem`,
    calendarLegend: '○◔◑◕● hábitos feitos · 🔨 projetos · 📅 eventos · ✅ tarefas (feitas no dia, ou por fazer)',
    accountsHeading: 'As minhas contas',
    noAccounts: 'Nenhuma conta: acrescenta-as no ecrã Apps das definições do NotesBook.',
    appTypes: { books: '📚 Livros', films: '🎬 Filmes', series: '📺 Séries', games: '🎮 Jogos', music: '🎵 Música', other: '🔗 Outras' },
    mirrorComment: (key) =>
      `%% Uma lista do Google Tasks, sincronizada pelo NotesBook. Entre os marcadores "tarefas":\n` +
      `marcar, editar o texto ou a data (📅 AAAA-MM-DD), escrever uma linha nova (cria a tarefa) ou apagar uma\n` +
      `(conclui-a); - [-] elimina a tarefa no Google. Noutras notas: - [ ] tarefa #gtask/${key} %%`,
    fromOtherNotes: 'De outras notas',
    reviewChecklist: ['## Esvaziar', '- [ ] Inbox: mover cada nota para o seu lugar, ou apagar', '', '## Próxima semana', '- [ ] Alguma coisa com prazo?', '', '## Pessoal', '- [ ] Olhar para os hábitos'],
    kitTemplate: [
      '---', 'type: kit', 'system: ', 'source: ', 'status: em curso', '---',
      '# {{title}}', '', '> O que é, numa ou duas linhas.', '',
      '## Onde parei', 'Atual: ', 'Próximo: ', '',
      '## Como começar', '1. ', '',
      '## Referência rápida', 'Ligações para as páginas do PDF, quando estiver na pasta _files desta pasta:', '- [[{{title}}.pdf#page=1|Preparação]]', '',
      '## Entradas', '```dataview', 'TABLE WITHOUT ID file.link AS "Entrada", date AS "Data"', 'WHERE kit = this.file.link', 'SORT date DESC', '```', '',
      '## As minhas notas', '',
    ],
    entryTemplate: ['---', 'kit: ', 'date: "{{date}}"', '---', '# {{title}}', '', '## O que aconteceu', '', '## Onde parei', 'Próximo: ', ''],
    liveplayTemplate: [
      '---', 'type: liveplay', 'system: ', 'channel: ', 'link: ', 'status: a ver', 'episode: ', 'start: "{{date:YYYY-MM-DD}}"', 'end: ', 'rating: ', '---',
      '# {{title}}', '', '`= choice(this.link, elink(this.link, "▶ Ver"), "")`', '',
      '%% link: o vídeo ou a playlist (YouTube, Twitch…) · status: quero, a ver, visto, desisti · episode: o último que viste · rating: 1 a 5 %%', '',
      '## Onde parei', '', '## Episódios',
      '%% Um bloco por episódio (copia o de baixo); se for só um vídeo, fica só este. %%', '',
      '### Episódio 1', '- Link: ', '- Visto em: ', '- Comentários: ', '',
      '## O que achei', '', '## Ideias para os meus jogos', '',
    ],
    liveplay: { episodes: '## Episódios', episode: (n) => `Episódio ${n}`, link: 'Link', watchedOn: 'Visto em', comments: 'Comentários' },
    projectTemplate: [
      '---', 'category: ', 'status: em curso', 'started: "{{date:YYYY-MM-DD}}"', 'finished: ', '---',
      '# {{title}}', '',
      '%% category: de que tipo (croché, marcenaria, um curso…) · status: em curso, em pausa ou acabado · started, finished: AAAA-MM-DD %%', '',
      '## Onde parei', 'Passo: ', 'Lembrar: ', '',
      '## Atualizações', '%% - AAAA-MM-DD · o que fizeste: a mais recente em cima %%', '',
      '## Notas', '',
      '## Fotos', '',
    ],
    notesHeading: '## Notas',
    mediaProperties: [['tipo', ''], ['genero', ''], ['estado', 'quero'], ['inicio', ''], ['fim', ''], ['avaliacao', ''], ['link', '']],
    mediaDays: '## 📅 Dias',
    mediaWeek: '## 📅 Esta semana',
    mediaMonth: '## 🗓️ Este mês',
    mediaNow: '## ▶️ Agora',
    mediaWant: '## 📋 Quero',
    mediaFinished: '## ⭐ Acabados este ano',
    mediaByType: '## 🗂️ Por tipo',
    listeningFolders: ['Música', 'Podcasts'],
    mediaTypes: ['livro', 'filme', 'série', 'jogo', 'rpg', 'música', 'podcast', 'artista', 'outro'],
    mediaTypesPlural: ['livros', 'filmes', 'séries', 'jogos', 'rpgs', 'músicas', 'podcasts', 'artistas', 'outros'],
    mediaAll: '🗂️ Todos',
    mediaRecent: '🕒 Recentes',
    mediaStatus: { want: 'quero', now: ['a ler', 'a ver', 'a jogar', 'a ouvir'], done: ['lido', 'visto', 'jogado', 'ouvido'], dropped: 'desisti' },
    mediaHint: '%% tipo: livro, filme, série, jogo (de vídeo), rpg (de mesa), música (um álbum), podcast, artista ou outro · genero: o que quiseres (poesia, terror…) · estado: quero; a ler, a ver, a jogar, a ouvir; lido, visto, jogado, ouvido; desisti · avaliacao: 1 a 5 · inicio, fim: AAAA-MM-DD %%',
    mediaThoughts: '## O que achei',
    quickNote: 'Nota rápida',
    phoneCapturesFile: 'Notas partilhadas (telemóvel).md',
    phoneMovesFile: 'Mudanças de notas (telemóvel).md',
    mediaDetailKeys: { cover: 'capa', creator: 'autor', year: 'ano', pages: 'paginas', runtime: 'duracao', seasons: 'temporadas', platforms: 'plataformas', synopsis: 'sinopse' },
    tracks: { title: '🎶 Faixas', disc: (n) => `Disco ${n}` },
    discography: {
      title: '💿 Discografia', count: (n) => (n === 1 ? '1 álbum' : `${n} álbuns`),
      ambiguous: (name) => `Há mais de um artista chamado «${name}» no MusicBrainz: aqui ficam só os álbuns dele que têm nota.`,
      none: (name) => `O MusicBrainz não tem álbuns de «${name}»: aqui ficam só os que têm nota.`,
    },
    ttrpgCard: {
      title: '🎲 RPG de mesa', sessions: 'Sessões', first: 'Primeira', last: 'Última',
      none: 'Ainda sem sessões: uma nota com data que tenha um link para esta conta como sessão.', more: (n) => `e mais ${n}`,
    },
    sessionsHeading: '🎲 Sessões jogadas',
    sessionsCount: (n) => (n === 1 ? '1 sessão' : `${n} sessões`),
    mediaCard: {
      title: ['📖 Livro', '🎬 Filme', '📺 Série', '🎮 Jogo', '🎵 Álbum', '🎙️ Podcast', '🎤 Artista'],
      creator: ['Autor', 'Realização', 'Criação', 'Estúdio', 'Artista', 'De', ''],
      year: 'Ano', pages: 'Páginas', runtime: 'Duração', seasons: 'Temporadas', platforms: 'Plataformas', genre: 'Género',
      minutes: (n) => `${n} min`,
      needsKey: 'Para filmes e séries, põe uma chave do TMDB no ecrã Apps do NotesBook.',
      needsIgdb: 'Para jogos, põe o Client ID e o Client Secret do IGDB (uma app da Twitch) no ecrã Apps do NotesBook.',
      website: 'Site',
      who: ['o autor', 'a realização', 'a criação', 'o estúdio', 'o artista', 'quem o faz', ''],
      ambiguous: (title, who) => `Há mais de um «${title}»: escreve ${who} na propriedade «autor» ou o ano em «ano», e o NotesBook procura outra vez.`,
      ambiguousPodcast: (title, who) => `Há mais de um «${title}»: escreve ${who} na propriedade «autor», e o NotesBook procura outra vez.`,
      noArtist: (name, several) => (several ? `Há mais de um artista chamado «${name}»` : `Nenhum artista encontrado com o nome «${name}»`) + ': podes escrever tu a capa e a sinopse nas propriedades.',
      notFound: (title, who) => `Nada encontrado para «${title}»: confirma que o nome da nota é o título (numa só língua), escreve ${who} na propriedade «autor», ou põe a página dele em «link».`,
    },
    columns: { media: 'Media', days: 'Dias', day: 'Dia', withWhom: 'Com quem', title: 'Título', type: 'Tipo', genre: 'Género', status: 'Estado', since: 'Desde', rating: 'Avaliação', finished: 'Acabado', link: 'Link' },

    conflictCopy: (name) => `cópia de conflito: ${name}`,
    gitConflict: (name) => `conflito do Git por resolver em ${name}`,
    needsSignIn: (a) => `conta "${a}" precisa de iniciar sessão (npm run auth -- ${a})`,
    unsentTicks: (n) => `${n} ${n === 1 ? 'marcação' : 'marcações'} por enviar ao Google`,
    linearRefused: 'o Linear recusou a chave da API: põe uma nova no ecrã Linear',
    linearUnsent: (n) => `${n} ${n === 1 ? 'mudança' : 'mudanças'} por enviar ao Linear`,
    linearNoDay: (issue, said) => `${issue}: "${said}" não é um dia; escreve-o como 2026-12-31`,
    linearNoPriority: (issue, said, all) => `${issue}: "${said}" não é uma prioridade do Linear (${all}); ficou como estava`,
    linearDescription: 'Descrição',
    linearComments: 'Comentários',
    linearNewComment: 'Novo comentário',
    linearSend: 'Enviar para o Linear',
    linearNoComments: 'Ainda sem comentários.',
    linearOlder: 'Os mais antigos estão no Linear.',
    linearResolved: 'resolvido',
    linearYours: 'A tua versão: a descrição também mudou no Linear, e em cima está a de lá',
    linearBoth: (issue) => `${issue}: a descrição mudou na nota e no Linear; ficou a do Linear, e a tua está por baixo, na nota`,
    linearTextRefused: (issue) => `${issue}: o Linear não aceitou o que escreveste na nota`,
    linearNoState: (issue, state) => `${issue}: a equipa não tem o estado "${state}" no Linear; ficou como estava`,
    linearNoPerson: (issue, name) => `${issue}: não há ninguém chamado "${name}" na equipa do Linear; não foi atribuída`,
    linearManyPeople: (issue, name, who) => `${issue}: "${name}" pode ser ${who}; escreve o nome completo`,
    linearNotGiven: (issue, name) => `${issue}: o Linear não deixou atribuí-la a ${name}`,
    linearWhichTeam: (title, keys) => `"${title}" não foi para o Linear: escreve a equipa na etiqueta (${keys})`,
    linearNewNoPerson: (title, name) => `"${title}" não foi para o Linear: não há ninguém chamado "${name}" na equipa`,
    linearNewManyPeople: (title, name, who) => `"${title}" não foi para o Linear: "${name}" pode ser ${who}`,
    linearNotMade: (title) => `"${title}": o Linear não aceitou esta issue`,
    linearNoProject: (note, said) => `${note}: não há nenhum projeto "${said}" no Linear`,
    linearManyProjects: (note, said) => `${note}: há mais do que um projeto "${said}" no Linear; usa o endereço dele`,
    linearOpen: (n) => `${n} ${n === '1' ? 'issue aberta' : 'issues abertas'}`,
    linearMore: (n) => `e mais ${n}`,
    googleUnreachable: (since) => `sem ligação ao Google desde ${since}: eventos e tarefas podem estar desatualizados`,
    unsentTaskChanges: (n) => (n === 1 ? '1 alteração de tarefa por enviar ao Google' : `${n} alterações de tarefas por enviar ao Google`),
    appointmentName: 'Consulta',
    periodNoProperty: 'o período tem um calendário, mas não uma propriedade nas notas diárias: escolhe-a em Pastas e notas, Ciclo',
    appointmentsNoSection: 'não há um separador de saúde no caderno; as consultas não são ligadas ao calendário',
    appointmentsPermission: (a, c) => `a conta "${a}" ainda não deixa criar eventos no calendário "${c}": dá a permissão em Contas`,
    appointmentHour: (n) => `a hora da consulta "${n}" não se percebe; escreve-a como 10:30 ou 10:30–11:30`,
    folderMissingEvents: (f, c) => `pasta "${f}" não encontrada; não foram criadas notas do calendário "${c}"`,
    eventTemplateMissing: (t) => `modelo "${t}" não encontrado; não foram criadas notas de eventos`,
    eventTemplateNoMarkers: (t, m) => `o modelo "${t}" não tem os marcadores ${m}; não foram criadas notas de eventos`,
    eventTemplateNoId: (t, p) => `o modelo "${t}" não tem a propriedade ${p}; não foram criadas notas de eventos`,
    folderMissingNote: (f, n) => `pasta "${f}" não encontrada; a nota "${n}" não foi criada`,
    templateMissingNote: (t, n) => `modelo "${t}" não encontrado; a nota "${n}" não foi criada`,
    reviewTemplateMissing: (t) => `modelo "${t}" não encontrado; a revisão da semana não foi criada`,
    periodTemplateMissing: (k, t) => `modelo "${t}" não encontrado; a revisão ${k === 'month' ? 'do mês' : 'do ano'} não foi criada`,
    reviewNoMarkers: (n, m) => `a revisão "${n}" não tem os marcadores ${m}: o resumo da semana não foi escrito (o Fix da verificação do cofre acrescenta-os ao modelo)`,
    habitsNoteMissing: (n, g) => `${n} não encontrado; objetivos dos hábitos das definições (${g})`,
    habitValueMissing: (k, raw, n, used) => `${k} ${raw === null ? 'em falta' : `inválido ("${raw}")`} em ${n}; a usar ${used}`,
    habitThresholdOrder: (a, av, b, bv, n, used) => `${a} (${av}) tem de ser menor que ${b} (${bv}) em ${n}; a usar ${used}`,
    typedByHand: (p, d) => `${p} escrito à mão em ${d}: movido para ${p}_manual`,
    typedByHandConflict: (p, d) => `${p} escrito à mão em ${d}, e ${p}_manual já tem outro valor: escolhe um e apaga o outro`,
    subtasks: (n) => `${n} ${n === 1 ? 'subtarefa não sincronizada' : 'subtarefas não sincronizadas'} (as subtarefas ficam só no Google Tasks)`,
    tasksFolderMissing: (f) => `pasta "${f}" não encontrada; as notas das listas de tarefas não foram atualizadas`,
    mirrorNoMarkers: (n, l) => `a nota "${n}" não tem os marcadores tarefas e outras; a lista "${l}" não foi sincronizada`,
    unknownTag: (t, f) => `#gtask/${t} não está nas definições (em ${f})`,
    taskOnManyLines: (id, f) => `a tarefa ${id} aparece em mais do que uma linha (${f})`,
    taskListMove: (t, k) => `mudar uma tarefa de lista não é possível: "${t}" fica em #gtask/${k}`,
    taskBothChanged: (t, w) => `tarefa "${t}": ${w === 'text' ? 'o texto' : 'a data'} mudou no Google e no cofre; ficou a versão do Google`,
    taskRepeats: (t) => `"${t}" repete-se: altera o texto e a data no Google Tasks`,
    taskDeleteRepeats: (t) => `"${t}" repete-se: elimina-a no Google Tasks`,
    taskDeleteSubtasks: (t) => `"${t}" tem subtarefas: elimina-a no Google Tasks`,
    unknownTaskId: (n, id) => `tarefa com um ID desconhecido na nota "${n}": ${id}`,
    invalidSettings: (m) => `definições inválidas, a usar as últimas válidas: ${m}`,

    signedIn: 'NotesBook: sessão iniciada. Pode fechar esta janela.',
    signInFailed: 'NotesBook: o início de sessão falhou.',
  },
  en: {
    dayMonth: (d) => `${Number(d.slice(8, 10))} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(d.slice(5, 7)) - 1]}`,
    weekdays: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],

    noTitle: '(no title)',
    birthdays: 'Birthdays',
    birthday: (name, turns) => (turns ? `${name} turns ${turns}` : `${name}'s birthday`),
    allDay: 'all day',
    since: (d) => `since ${d}`,
    now: 'now',
    nothingToday: 'Nothing today',
    agendaTitle: 'Agenda',
    events: (n) => plural(n, 'event', 'events'),
    tasksTitle: 'Tasks',
    projectsTitle: 'Projects in progress',
    mediaNowTitle: 'Reading, watching, playing',
    mediaSince: (n) => (n <= 0 ? 'since today' : n === 1 ? '1 day' : `${n} days`),
    overdueCount: (n) => `${n} overdue`,
    todayCount: (n) => `${n} today`,
  tasksCount: (n) => plural(n, 'task', 'tasks'),
  eventsHeading: 'Events',
    overdueGroup: 'Overdue',
    todayGroup: 'Today',

    eventFallbackName: 'Event',
    eventSuffix: ' (event)',
    cancelled: 'cancelled',
    movedFrom: (d) => `moved from ${d}`,
    nextDates: 'Next dates',
    noNextDates: '(none in the coming weeks)',

    reviewName: 'Review',
    inboxes: (n) => `📥 Inboxes · ${plural(n, 'note', 'notes')}`,
    notes: (n) => plural(n, 'note', 'notes'),
    overdueTasks: '⏰ Overdue tasks',
    tasksUnreadable: "Google Tasks couldn't be read.",
    none: 'None',
    nextWeek: (from, to) => `📅 Next week (${from}–${to})`,
    nothingPlanned: 'Nothing planned',
    habitsHeading: '🎯 Habits',
    noHabits: 'No habits',
    average: (v) => `avg ${v}`,
    inARow: (n) => `${n} days in a row`,
    bestStreak: (n) => `best ${n} days in a row`,
    weekGoal: (n, reached) => `goal ${n} a week${reached ? ' ✓' : ''}`,
    weeksInARow: (n) => `${n} weeks in a row`,
    weeksReached: (r, total) => `met ${r}/${total} weeks`,
    bestWeekStreak: (n) => `best ${n} weeks in a row`,
    streaksTitle: '🔥 Streaks',
    weeksCount: (n) => plural(n, 'week', 'weeks'),
    bestRecord: (count) => `best ${count}`,
    tasksDoneHeading: '✅ Tasks done',
    mostTasksMonth: 'Most in',
    projectsHeading: '🧶 Projects',
    projectsStarted: 'Started',
    projectsFinished: 'Finished',
    projectsInProgress: 'In progress now',
    movedHeading: '🪡 What moved',
    projectsCount: (n) => plural(n, 'project', 'projects'),
    updatesCount: (n) => plural(n, 'update', 'updates'),
    makingWeekHeading: "🧶 This week's projects",
    makingPeriodHeading: '🧶 Days on projects',
    daysCount: (n) => plural(n, 'day', 'days'),
    mediaFinishedHeading: '🎬 Media finished',
    calendarHeading: '📅 Calendar',
    calendarUnreadable: "The calendars couldn't be read.",
    busiestDays: 'Busiest days',
    busiestMonths: 'Busiest months',
    months: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
    monthReviewChecklist: ['## What went well', '', '## What to change next month', ''],
    yearReviewChecklist: ['## The year in a few words', '', '## What went well', '', '## For next year', ''],
    mediaHeading: "🎬 This week's media",
    mediaFinishedWeek: '🏁 Finished this week',
    mediaStartedWeek: '▶️ Started this week',
    nothingRecorded: 'Nothing recorded',
  weekTitle: (from, to) => `📊 The week (${from}–${to})`,
  toClear: (n) => `🧹 To clear · ${n}`,
  daysWritten: (n, of) => `✍️ ${n}/${of} days written`,
  workoutDays: (n) => `🏃 ${plural(n, 'day with a workout', 'days with a workout')}`,
  stepsPerDay: (n) => `👣 ${n} steps a day`,
  sleepPerNight: (h) => `😴 ${h} h a night`,
  healthLegend: '🏃 workout · 👣 thousands of steps · 😴 hours of sleep',
  workoutsHeading: '🏋️ Workouts',
  noWorkouts: 'No workouts',
  medicationHeading: '💊 Medication',
  noMedicationChanges: 'No changes',
  lastDays: (from, to) => `💪 Last 7 days (${from}–${to})`,
  cyclePeriod: (n, of) => `🩸 Period · day ${n}${of ? ` of ~${of}` : ''}`,
  cycleDay: (n) => `🌙 Cycle day ${n}`,
  nextPeriod: (d, n) => `next period ~${d}${n ? `, for ~${n} ${n === 1 ? 'day' : 'days'}` : ''}`,
  periodLate: (n) => (n === 1 ? '1 day late' : `${n} days late`),
  periodsIn: (r) => `🩸 Period ${r}`,
  cyclesAverage: (n) => `cycles ~${n} days`,
  cycleLength: (n) => `cycle of ${n} days`,
  periodLegend: '🩸 period',
  noSessions: 'No sessions yet',
  trainingWeek: 'Week',
  sessionsHeader: 'Sessions',
  timeHeader: 'Time',
  trainingStub: 'Energy: /5',
  trainingCycle: ' · Cycle: day ',
  monthsLong: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  repeatsOn: (n) => (n >= 7 ? 'every day' : `on ${n} days`),
  issuesFinished: (n) => `☑️ Finished in Linear · ${n}`,
  weekMediaTitle: '🎬 This week',
  finishedBadge: '🏁 finished',
  startedBadge: '▶️ started',
    staleProjects: (n) => `🧶 Stalled projects · ${n}`,
    daysUntouched: (days) => `${plural(days, 'day', 'days')} without changes`,
    staleProjectsHint: 'Write after Update and NotesBook adds it to the project; or tick Pause or Finish.',
    leftOff: 'Where I left off',
    updatesHeading: 'Updates',
    lastUpdate: 'Last update',
    updateField: 'Update',
    updated: (d) => `Updated · ${d}`,
    statusPaused: 'paused',
    statusFinished: 'finished',
    board: 'Board',
    pauseProject: 'Pause',
    finishProject: 'Finish',
    projectPaused: (d) => `Paused · ${d}`,
    projectFinished: (d) => `Finished · ${d}`,

    todayNote: "Today's note",
    reviewsLink: 'Reviews',
    onThisDay: 'On this day',
    todayTitle: '☀️ Today',
    inProgressTitle: '⏳ In progress',
    makingStatus: 'making',
    areasTitle: '🧭 Areas',
    changedThisWeek: (n) => `✏️ ${n} this week`,
    weekNumber: (n) => `week ${n}`,
    nextAt: (time) => `next at ${time}`,
    tasksDone: (n) => plural(n, 'task done', 'tasks done'),
    tasksToDo: (n) => `${n} to do`,
    weeksShort: (n) => `${n} wk`,
    calendarLegend: '○◔◑◕● habits done · 🔨 projects · 📅 events · ✅ tasks (done that day, or to do)',
    accountsHeading: 'My accounts',
    noAccounts: 'No accounts: add them on the Apps screen of the NotesBook settings.',
    appTypes: { books: '📚 Books', films: '🎬 Films', series: '📺 Series', games: '🎮 Games', music: '🎵 Music', other: '🔗 Other' },
    mirrorComment: (key) =>
      `%% A Google Tasks list, synced by NotesBook. Between the "tarefas" markers:\n` +
      `tick, edit the text or the date (📅 YYYY-MM-DD), write a new line (creates the task) or delete one\n` +
      `(completes it); - [-] deletes the task in Google. In other notes: - [ ] task #gtask/${key} %%`,
    fromOtherNotes: 'From other notes',
    reviewChecklist: ['## Clear out', '- [ ] Inbox: move each note to its place, or delete it', '', '## Next week', '- [ ] Anything with a deadline?', '', '## Personal', '- [ ] Look at the habits'],
    kitTemplate: [
      '---', 'type: kit', 'system: ', 'source: ', 'status: in progress', '---',
      '# {{title}}', '', '> What it is, in a line or two.', '',
      '## Where I left off', 'Current: ', 'Next: ', '',
      '## How to start', '1. ', '',
      '## Quick reference', "Links to the PDF's pages, once it's in this folder's _files folder:", '- [[{{title}}.pdf#page=1|Setup]]', '',
      '## Entries', '```dataview', 'TABLE WITHOUT ID file.link AS "Entry", date AS "Date"', 'WHERE kit = this.file.link', 'SORT date DESC', '```', '',
      '## My notes', '',
    ],
    entryTemplate: ['---', 'kit: ', 'date: "{{date}}"', '---', '# {{title}}', '', '## What happened', '', '## Where I left off', 'Next: ', ''],
    liveplayTemplate: [
      '---', 'type: liveplay', 'system: ', 'channel: ', 'link: ', 'status: watching', 'episode: ', 'start: "{{date:YYYY-MM-DD}}"', 'end: ', 'rating: ', '---',
      '# {{title}}', '', '`= choice(this.link, elink(this.link, "▶ Watch"), "")`', '',
      '%% link: the video or the playlist (YouTube, Twitch…) · status: want, watching, watched, dropped · episode: the last one you watched · rating: 1 to 5 %%', '',
      '## Where I left off', '', '## Episodes',
      '%% A block for each episode (copy the one below); for a single video, just this one. %%', '',
      '### Episode 1', '- Link: ', '- Watched on: ', '- Comments: ', '',
      '## What I thought', '', '## Ideas for my own games', '',
    ],
    liveplay: { episodes: '## Episodes', episode: (n) => `Episode ${n}`, link: 'Link', watchedOn: 'Watched on', comments: 'Comments' },
    projectTemplate: [
      '---', 'category: ', 'status: in progress', 'started: "{{date:YYYY-MM-DD}}"', 'finished: ', '---',
      '# {{title}}', '',
      '%% category: what kind (crochet, woodwork, a course…) · status: in progress, paused or finished · started, finished: YYYY-MM-DD %%', '',
      '## Where I left off', 'Step: ', 'Remember: ', '',
      '## Updates', '%% - YYYY-MM-DD · what you did: the latest at the top %%', '',
      '## Notes', '',
      '## Photos', '',
    ],
    notesHeading: '## Notes',
    mediaProperties: [['type', ''], ['genre', ''], ['status', 'want'], ['start', ''], ['end', ''], ['rating', ''], ['link', '']],
    mediaDays: '## 📅 Days',
    mediaWeek: '## 📅 This week',
    mediaMonth: '## 🗓️ This month',
    mediaNow: '## ▶️ Now',
    mediaWant: '## 📋 Want',
    mediaFinished: '## ⭐ Finished this year',
    mediaByType: '## 🗂️ By type',
    listeningFolders: ['Music', 'Podcasts'],
    mediaTypes: ['book', 'film', 'series', 'game', 'ttrpg', 'music', 'podcast', 'artist', 'other'],
    mediaTypesPlural: ['books', 'films', 'series', 'games', 'ttrpgs', 'music', 'podcasts', 'artists', 'other'],
    mediaAll: '🗂️ All',
    mediaRecent: '🕒 Recent',
    mediaStatus: { want: 'want', now: ['reading', 'watching', 'playing', 'listening'], done: ['read', 'watched', 'played', 'listened'], dropped: 'dropped' },
    mediaHint: '%% type: book, film, series, game (video game), ttrpg (tabletop roleplaying game), music (an album), podcast, artist or other · genre: anything (poetry, horror…) · status: want; reading, watching, playing, listening; read, watched, played, listened; dropped · rating: 1 to 5 · start, end: YYYY-MM-DD %%',
    mediaThoughts: '## What I thought',
    quickNote: 'Quick note',
    phoneCapturesFile: 'Shared notes (phone).md',
    phoneMovesFile: 'Changes to notes (phone).md',
    mediaDetailKeys: { cover: 'cover', creator: 'creator', year: 'year', pages: 'pages', runtime: 'runtime', seasons: 'seasons', platforms: 'platforms', synopsis: 'synopsis' },
    tracks: { title: '🎶 Tracks', disc: (n) => `Disc ${n}` },
    discography: {
      title: '💿 Discography', count: (n) => (n === 1 ? '1 album' : `${n} albums`),
      ambiguous: (name) => `More than one artist is called "${name}" on MusicBrainz: only their albums with a note are listed here.`,
      none: (name) => `MusicBrainz has no albums by "${name}": only the ones with a note are listed here.`,
    },
    ttrpgCard: {
      title: '🎲 TTRPG', sessions: 'Sessions', first: 'First', last: 'Last',
      none: 'No sessions yet: a note with a date that links here counts as one.', more: (n) => `and ${n} more`,
    },
    sessionsHeading: '🎲 Sessions played',
    sessionsCount: (n) => (n === 1 ? '1 session' : `${n} sessions`),
    mediaCard: {
      title: ['📖 Book', '🎬 Film', '📺 Series', '🎮 Game', '🎵 Album', '🎙️ Podcast', '🎤 Artist'],
      creator: ['Author', 'Director', 'Created by', 'Developer', 'Artist', 'By', ''],
      year: 'Year', pages: 'Pages', runtime: 'Runtime', seasons: 'Seasons', platforms: 'Platforms', genre: 'Genre',
      minutes: (n) => `${n} min`,
      needsKey: "For films and series, set a TMDB key on NotesBook's Apps screen.",
      needsIgdb: "For games, set IGDB's Client ID and Client Secret (a Twitch app) on NotesBook's Apps screen.",
      website: 'Website',
      who: ['the author', 'the director', 'the creator', 'the developer', 'the artist', 'who makes it', ''],
      ambiguous: (title, who) => `More than one "${title}": write ${who} in the "creator" property or the year in "year", and NotesBook looks again.`,
      ambiguousPodcast: (title, who) => `More than one "${title}": write ${who} in the "creator" property, and NotesBook looks again.`,
      noArtist: (name, several) => (several ? `More than one artist called "${name}"` : `No artist found called "${name}"`) + ': you can write the cover and the synopsis in the properties yourself.',
      notFound: (title, who) => `Nothing found for "${title}": check that the note's name is the title (in one language), write ${who} in the "creator" property, or put its page in "link".`,
    },
    columns: { media: 'Media', days: 'Days', day: 'Day', withWhom: 'Who with', title: 'Title', type: 'Type', genre: 'Genre', status: 'Status', since: 'Since', rating: 'Rating', finished: 'Finished', link: 'Link' },

    conflictCopy: (name) => `Conflict copy: ${name}`,
    gitConflict: (name) => `unresolved Git conflict in ${name}`,
    needsSignIn: (a) => `account "${a}" needs to sign in (npm run auth -- ${a})`,
    unsentTicks: (n) => `${plural(n, 'tick', 'ticks')} not sent to Google yet`,
    linearRefused: 'Linear refused the API key: enter a new one on the Linear screen',
    linearUnsent: (n) => `${plural(n, 'change', 'changes')} not sent to Linear yet`,
    linearNoDay: (issue, said) => `${issue}: "${said}" is not a day; write it as 2026-12-31`,
    linearNoPriority: (issue, said, all) => `${issue}: "${said}" is not a priority in Linear (${all}); it stays as it was`,
    linearDescription: 'Description',
    linearComments: 'Comments',
    linearNewComment: 'New comment',
    linearSend: 'Send to Linear',
    linearNoComments: 'No comments yet.',
    linearOlder: 'The older ones are in Linear.',
    linearResolved: 'resolved',
    linearYours: 'Your version: the description also changed in Linear, and the one from there is above',
    linearBoth: (issue) => `${issue}: the description changed in its note and in Linear; Linear's was kept, and yours is below it in the note`,
    linearTextRefused: (issue) => `${issue}: Linear did not accept what you wrote in its note`,
    linearNoState: (issue, state) => `${issue}: its team has no "${state}" status in Linear; it stays as it was`,
    linearNoPerson: (issue, name) => `${issue}: no one in its Linear team is called "${name}"; it was not assigned`,
    linearManyPeople: (issue, name, who) => `${issue}: "${name}" could be ${who}; write the full name`,
    linearNotGiven: (issue, name) => `${issue}: Linear did not let it be assigned to ${name}`,
    linearWhichTeam: (title, keys) => `"${title}" is not in Linear yet: write the team in the tag (${keys})`,
    linearNewNoPerson: (title, name) => `"${title}" is not in Linear yet: no one in the team is called "${name}"`,
    linearNewManyPeople: (title, name, who) => `"${title}" is not in Linear yet: "${name}" could be ${who}`,
    linearNotMade: (title) => `"${title}": Linear did not accept this issue`,
    linearNoProject: (note, said) => `${note}: there is no project "${said}" in Linear`,
    linearManyProjects: (note, said) => `${note}: more than one project in Linear is called "${said}"; use its address`,
    linearOpen: (n) => `${n} open ${n === '1' ? 'issue' : 'issues'}`,
    linearMore: (n) => `and ${n} more`,
    googleUnreachable: (since) => `no connection to Google since ${since}: events and tasks may be out of date`,
    unsentTaskChanges: (n) => `${plural(n, 'task change', 'task changes')} not sent to Google yet`,
    appointmentName: 'Appointment',
    periodNoProperty: 'the period has a calendar but no property in the daily notes: choose it in Folders and notes, Cycle',
    appointmentsNoSection: 'the notebook has no health section; appointments are not linked to the calendar',
    appointmentsPermission: (a, c) => `account "${a}" does not allow adding events to the calendar "${c}" yet: grant the permission in Accounts`,
    appointmentHour: (n) => `the hour of the appointment "${n}" can't be read; write it like 10:30 or 10:30–11:30`,
    folderMissingEvents: (f, c) => `folder "${f}" not found; no notes made for calendar "${c}"`,
    eventTemplateMissing: (t) => `template "${t}" not found; no event notes made`,
    eventTemplateNoMarkers: (t, m) => `template "${t}" has no ${m} markers; no event notes made`,
    eventTemplateNoId: (t, p) => `template "${t}" has no ${p} property; no event notes made`,
    folderMissingNote: (f, n) => `folder "${f}" not found; note "${n}" not made`,
    templateMissingNote: (t, n) => `template "${t}" not found; note "${n}" not made`,
    reviewTemplateMissing: (t) => `template "${t}" not found; the weekly review wasn't made`,
    periodTemplateMissing: (k, t) => `template "${t}" not found; the ${k === 'month' ? 'monthly' : 'yearly'} review wasn't made`,
    reviewNoMarkers: (n, m) => `review "${n}" has no ${m} markers: the week's summary wasn't written (the vault check's Fix adds them to the template)`,
    habitsNoteMissing: (n, g) => `${n} not found; habit targets from the settings (${g})`,
    habitValueMissing: (k, raw, n, used) => `${k} ${raw === null ? 'missing' : `not valid ("${raw}")`} in ${n}; using ${used}`,
    habitThresholdOrder: (a, av, b, bv, n, used) => `${a} (${av}) must be less than ${b} (${bv}) in ${n}; using ${used}`,
    typedByHand: (p, d) => `${p} typed by hand on ${d}: moved to ${p}_manual`,
    typedByHandConflict: (p, d) => `${p} typed by hand on ${d}, and ${p}_manual already has another value: keep one and delete the other`,
    subtasks: (n) => `${plural(n, 'subtask', 'subtasks')} not synced (subtasks stay in Google Tasks only)`,
    tasksFolderMissing: (f) => `folder "${f}" not found; the task lists' notes weren't updated`,
    mirrorNoMarkers: (n, l) => `note "${n}" has no tarefas and outras markers; list "${l}" wasn't synced`,
    unknownTag: (t, f) => `#gtask/${t} isn't in the settings (in ${f})`,
    taskOnManyLines: (id, f) => `task ${id} is on more than one line (${f})`,
    taskListMove: (t, k) => `a task can't move to another list: "${t}" stays in #gtask/${k}`,
    taskBothChanged: (t, w) => `task "${t}": the ${w} changed in Google and in the vault; Google's version was kept`,
    taskRepeats: (t) => `"${t}" repeats: change its text and date in Google Tasks`,
    taskDeleteRepeats: (t) => `"${t}" repeats: delete it in Google Tasks`,
    taskDeleteSubtasks: (t) => `"${t}" has subtasks: delete it in Google Tasks`,
    unknownTaskId: (n, id) => `task with an unknown ID in note "${n}": ${id}`,
    invalidSettings: (m) => `settings not valid, using the last valid ones: ${m}`,

    signedIn: 'NotesBook: signed in. You can close this window.',
    signInFailed: 'NotesBook: signing in failed.',
  },
};

/** The text for a language. */
export const texts = (language: Language = 'pt'): Texts => TEXTS[language] ?? TEXTS.pt;

/** A heading's text in every language (for finding headings a Fix or the service placed, whatever the language then). */
export const inAnyLanguage = (pick: (t: Texts) => string): string[] => [...new Set(Object.values(TEXTS).map(pick))];
