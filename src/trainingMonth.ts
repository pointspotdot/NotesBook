// SPDX-License-Identifier: GPL-3.0-or-later
// The training log's month (vault role trainingLog), in a log whose template has the "training" markers:
//
// - between the markers, the month's sessions and time, by type and by week, and last month's to compare;
// - below them, an entry ready to fill in for each day gone by that the phone recorded a workout and the log has none:
//   "### 2026-12-20 · Walking 17 min" and "Energy: /5", in the log's order (newest at the top).
//
// The entries are only ever added, each once (the state remembers them): one deleted stays deleted, and nothing the
// user wrote is changed. Kept current through the month and its first days after, like the health note.
//
// A day the phone recorded counts its phone sessions; the log's entries count on the other days (a workout written
// by hand and recorded by the phone is one session).

import type { Config } from './config.ts';
import { texts } from './i18n.ts';
import { monthPeriod, REVIEW_DAYS } from './periodReview.ts';
import type { RefreshContext } from './sync.ts';
import { cycleDay, readCycle } from './cycle.ts';
import { trainingEntries } from './healthMonth.ts';
import { addDays } from './dates.ts';
import { parsePhoneLog, type PhoneDay } from './vault/phoneLog.ts';
import { phoneLogPath, trainingLogPath } from './vault/layout.ts';
import { trainingLogNote } from './vault/roles.ts';
import { findSection, replaceSection } from './vault/sections.ts';
import { inlineText } from './agenda.ts';

export const TRAINING = 'training';

type Texts = ReturnType<typeof texts>;

export interface Session {
  date: string;
  name: string;
  minutes?: number;
}

/** A day's phone sessions: those whose line could be read, or one unnamed session per other workout. */
const phoneSessions = (date: string, p: PhoneDay | undefined): Session[] =>
  p?.sessions?.length ? p.sessions.map((s) => ({ date, name: s.name, minutes: s.minutes })) : Array.from({ length: p?.workouts ?? 0 }, () => ({ date, name: '🏋️' }));

/** The title of the entry made for a day the phone recorded: its sessions, "Walking 17 min · Walking 31 min". */
export const stubTitle = (sessions: Session[]) => sessions.map((s) => (s.minutes === undefined ? s.name : `${s.name} ${s.minutes} min`)).join(' · ');

/**
 * An entry's title split where the phone's sessions begin, which are all of the rest: `plan` is what is before them, the
 * workout of the plan the record was joined to ("Legs · Strength training 45 min"), or ''. Null without the sessions.
 */
export function recordIn(title: string, sessions: string[]): { plan: string } | null {
  const whole = (rest: string): boolean => sessions.some((s) => rest === s || (rest.startsWith(`${s} · `) && whole(rest.slice(s.length + 3))));
  for (let at = 0; ; ) {
    if (whole(title.slice(at))) return { plan: title.slice(0, Math.max(0, at - 3)) };
    const next = title.indexOf(' · ', at);
    if (next < 0) return null;
    at = next + 3;
  }
}

/** The month's sessions up to `today`: the phone's on the days it recorded, the log's on the others. */
export function monthSessions(month: string, today: string, phone: Map<string, PhoneDay>, log: { date: string; routine: string }[]): Session[] {
  const out: Session[] = [];
  for (const date of monthPeriod(month).dates.filter((d) => d <= today)) {
    const fromPhone = phoneSessions(date, phone.get(date));
    out.push(...(fromPhone.length ? fromPhone : log.filter((e) => e.date === date).map((e) => ({ date, name: e.routine || '🏋️' }))));
  }
  return out;
}

/** "45 min", "1 h", "2 h 5 min". */
export function duration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? `${h} h${m ? ` ${m} min` : ''}` : `${m} min`;
}

const q = (line: string) => (line ? `> ${line}` : '>');
const total = (s: Session[]) => s.reduce((a, x) => a + (x.minutes ?? 0), 0);
const summary = (s: Session[], t: Texts) => [t.sessionsCount(s.length), ...(total(s) ? [duration(total(s))] : [])].join(' · ');

/** The training section's lines: the month's sessions and time, by type and by week (from Monday), and last month's. */
export function renderTraining(month: string, sessions: Session[], previous: Session[], language: Config['language'] = 'pt'): string[] {
  const t = texts(language ?? 'en');
  const out = [`> [!example|training] 🏋️ ${t.monthsLong[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)} · ${summary(sessions, t)}`];
  if (!sessions.length) out.push(q(t.noSessions));
  const types = new Map<string, Session[]>();
  for (const s of sessions) types.set(s.name, [...(types.get(s.name) ?? []), s]);
  for (const [name, s] of [...types].sort((a, b) => b[1].length - a[1].length || total(b[1]) - total(a[1]) || a[0].localeCompare(b[0]))) {
    out.push(q(`- ${inlineText(name)} · ${summary(s, t)}`));
  }
  const prevMonth = previousMonth(month);
  out.push(q(`📈 ${t.monthsLong[Number(prevMonth.slice(5, 7)) - 1]}: ${summary(previous, t)}`));
  if (sessions.length) {
    out.push('>', q(`| ${t.trainingWeek} | ${t.sessionsHeader} | ${t.timeHeader} |`), q('|:-|:-:|:-:|'));
    const dates = monthPeriod(month).dates;
    for (let i = 0; i < dates.length;) {
      // From this day to the Sunday, within the month.
      const days = [dates[i]];
      while (i + days.length < dates.length && new Date(`${days.at(-1)}T12:00`).getDay() !== 0) days.push(dates[i + days.length]);
      i += days.length;
      const these = sessions.filter((s) => days.includes(s.date));
      if (!these.length && days[0] > sessions.at(-1)!.date) break;
      out.push(q(`| ${t.dayMonth(days[0])}–${t.dayMonth(days.at(-1)!)} | ${these.length} | ${total(these) ? duration(total(these)) : '—'} |`));
    }
  }
  return out;
}

export const previousMonth = (month: string) => {
  const [y, m] = month.split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
};

/**
 * The log with an entry for each of `stubs` (newest first), each before the first entry of an earlier day, or at the
 * end. Entries in comments (the template's example) aren't entries.
 */
export function addStubs(text: string, stubs: { date: string; title: string; cycleDay?: number | '' }[], t: Texts): string {
  const nl = text.includes('\r\n') ? '\r\n' : '\n';
  let lines = text.split(/\r?\n/);
  for (const s of [...stubs].sort((a, b) => b.date.localeCompare(a.date))) {
    // The cycle's day, only when the vault reads the cycle (cycle.ts); '' when the day can't be told.
    const entry = [`### ${s.date} · ${s.title}`, `${t.trainingStub}${s.cycleDay === undefined ? '' : `${t.trainingCycle}${s.cycleDay}`}`, ''];
    let inComment = false;
    let at = -1;
    for (let i = 0; i < lines.length; i++) {
      const heading = !inComment && /^###[ \t]+(\d{4}-\d{2}-\d{2})\b/.exec(lines[i]);
      if (heading && heading[1] < s.date) {
        at = i;
        break;
      }
      if ((lines[i].match(/%%/g)?.length ?? 0) % 2) inComment = !inComment;
    }
    if (at < 0) {
      while (lines.length && lines.at(-1) === '') lines.pop();
      lines = [...lines, '', ...entry];
    } else lines.splice(at, 0, ...entry);
  }
  return lines.join(nl).replace(/(\r?\n)*$/, nl);
}

/**
 * Fills the training section of this month's log (and in the first days of a month, last month's), and adds the
 * entries for the days the phone recorded. Only a log with the training markers.
 */
export async function updateTrainingLogs(ctx: Pick<RefreshContext, 'config' | 'io' | 'log' | 'state'>, today: string): Promise<void> {
  const { config, io, log, state } = ctx;
  const t = texts(config.language ?? 'en');
  const months = [today.slice(0, 7)];
  if (Number(today.slice(8, 10)) <= REVIEW_DAYS) months.push(previousMonth(months[0]));
  const read = async (month: string) => {
    const logText = (await io.read(trainingLogPath(config, month))) ?? '';
    const phone = parsePhoneLog((await io.read(phoneLogPath(config, month))) ?? '');
    return { logText, phone, entries: trainingEntries(logText) };
  };
  const made = new Set(state.trainingStubs ?? []);
  const cycle = await readCycle(config, io, today);
  for (const month of months) {
    const file = trainingLogPath(config, month);
    let text = await io.read(file);
    if (text === null || !findSection(text, TRAINING)) continue;
    const { phone, entries } = await read(month);
    const before = text;

    // The entries for the days the phone recorded and the log hasn't.
    const logged = new Set(entries.map((e) => e.date));
    const stubs = monthPeriod(month).dates
      .filter((d) => d < today && !logged.has(d) && !made.has(d))
      .map((date) => ({ date, sessions: phoneSessions(date, phone.get(date)) }))
      .filter((s) => s.sessions.length)
      .map((s) => ({ date: s.date, title: stubTitle(s.sessions), ...(cycle ? { cycleDay: cycleDay(cycle, s.date).day ?? ('' as const) } : {}) }));
    if (stubs.length) text = addStubs(text, stubs, t);

    const prev = await read(previousMonth(month));
    const lines = renderTraining(month, monthSessions(month, today, phone, entries), monthSessions(previousMonth(month), today, prev.phone, prev.entries), config.language);
    const sec = findSection(text, TRAINING)!;
    if (!(lines.length === sec.lines.length && lines.every((l, i) => l === sec.lines[i]))) text = replaceSection(text, TRAINING, lines)!;
    if (text !== before && (await io.update(file, before, text, 'training'))) {
      for (const s of stubs) made.add(s.date);
      log.info(`Updated ${trainingLogNote(config.vault, month)}: the month${stubs.length ? ` and ${stubs.length} new entr${stubs.length === 1 ? 'y' : 'ies'}` : ''}`);
    }
  }
  // Remembered for 3 months: older logs are past changing.
  const oldest = addDays(today, -92);
  state.trainingStubs = [...made].filter((d) => d >= oldest).sort();
}
