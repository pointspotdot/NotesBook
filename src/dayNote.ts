// SPDX-License-Identifier: GPL-3.0-or-later
// The top of a daily note (%% vault-sync:start day %% … %% vault-sync:end day %%, above the agenda): a callout with the
// day and its week, links to the day before and after (those that exist) and to the notes of the month and the week
// (the Home's), each habit as a chip (done or not, with its streak on today's note), the part of a habit's note for the day, and the notes a habit links to
// (the rune drawn, for example, or a card with its picture). Written in today's note and yesterday's (whose link to today appears then, and whose
// habits get their last values). A note without the markers is never written to: the Daily template has them.

import { inlineText, noteLink } from './agenda.ts';
import { addDays } from './dates.ts';
import { type HabitPart, habitParts, partLink } from './habitNote.ts';
import { type HabitRecord } from './habitRecords.ts';
import { readThresholds } from './habits.ts';
import { habitChips, isoWeek, monthLinks, type TodayHabit, todayHabits } from './home.ts';
import { type Texts, texts } from './i18n.ts';
import { type Cycle, cycleDay, cycleLine, readCycle } from './cycle.ts';
import type { RefreshContext } from './sync.ts';
import { readProperty } from './vault/frontmatter.ts';
import { dailyNotePath, habitsNotePath } from './vault/layout.ts';
import { dailyNote, vaultFile } from './vault/roles.ts';
import { nameKey, notesNamed } from './listedMedia.ts';
import { type Cover, pictures } from './notebook.ts';
import { deckOf, signOf } from './notebookDecks.ts';
import { replaceSection } from './vault/sections.ts';

export const DAY_SECTION = 'day';

/** What the top of a daily note shows. */
export interface DaySummary {
  /** The notes of the day before and after, without ".md", when they exist. */
  before?: string;
  after?: string;
  /** Notes of the month and the week (the Home's monthLinks). */
  links: { note: string; label: string }[];
  habits: TodayHabit[];
  /** The notes a habit's value links to: the rune drawn, a book. */
  linked: { habit: string; links: string[] }[];
  /** The day in the menstrual cycle, as a line (cycle.ts), when the vault reads it. */
  cycle?: string;
  /** A card for each linked note that says something of itself (noteSummary): the rune's meaning, say. */
  cards?: { habit: string; link: string; note: string; title: string; summary: string; picture?: Cover }[];
  /** The parts the habits' notes have for the day (habitNote.ts). */
  parts?: HabitPart[];
}

const withoutMd = (rel: string) => rel.replace(/\\/g, '/').replace(/\.md$/i, '');

/** A wikilink shown with a title: [[Ansuz]] as [[Ansuz|ᚨ Ansuz]]. */
const linkWithTitle = (link: string, title: string) => `[[${link.slice(2, -2).split('|')[0]}|${title.replace(/[|\]\[]/g, ' ').trim()}]]`;

/** The wikilinks in a property's raw value ("[[Ansuz]]", or a list of them). */
export function valueLinks(raw: string | undefined): string[] {
  return [...(raw ?? '').matchAll(/\[\[[^\]\n]+\]\]/g)].map((m) => m[0]);
}

/** The callout at the top of a daily note. */
export function dayLines(s: DaySummary, date: string, t: Texts): string[] {
  const weekday = t.weekdays[new Date(`${date}T12:00:00Z`).getUTCDay()];
  const lines = [`> [!tip|today] 📔 ${weekday}, ${t.dayMonth(date)} · ${t.weekNumber(isoWeek(date))}`];
  const nav = [
    ...(s.before ? [noteLink(s.before, `← ${t.dayMonth(addDays(date, -1))}`)] : []),
    ...(s.after ? [noteLink(s.after, `${t.dayMonth(addDays(date, 1))} →`)] : []),
    ...s.links.map((l) => noteLink(l.note, l.label)),
  ];
  if (nav.length) lines.push(`> - ${nav.join(' · ')}`);
  if (s.habits.length) lines.push(`> - ${habitChips(s.habits, t)}`);
  if (s.cycle) lines.push(`> - ${s.cycle}`);
  // A linked note with a card shows there, under the rest, instead of in the line.
  const carded = new Set((s.cards ?? []).map((c) => c.link));
  const linked = s.linked.map((l) => ({ ...l, links: l.links.filter((k) => !carded.has(k)) })).filter((l) => l.links.length);
  if (linked.length) lines.push(`> - ${linked.map((l) => `${inlineText(l.habit)}: ${l.links.join(', ')}`).join(' · ')}`);
  for (const c of s.cards ?? []) {
    lines.push('>', `> > [!quote|linked] ${inlineText(c.habit)} · ${linkWithTitle(c.link, c.title)}`, `> > ${[c.picture && pictureEmbed(c.picture), c.summary].filter(Boolean).join(' ')}`);
  }
  for (const p of s.parts ?? []) lines.push('>', `> > [!quote|linked] ${inlineText(p.habit)} · ${partLink(p)}`, ...(p.says ? [`> > ${inlineText(p.says)}`] : []));
  return lines;
}

/** Small beside its words: the snippet has it on the left, with them around it. */
const pictureEmbed = (p: Cover) => ('image' in p ? `![[${p.image}|60]]` : `![60](<${p.url}>)`);

/**
 * Fills the top of today's and yesterday's daily notes, those with the markers. `records` gives each habit's streak
 * (habitRecords.ts), shown on today's note only: yesterday's streak is part of today's.
 */
export async function updateDayNotes(
  ctx: Pick<RefreshContext, 'config' | 'io' | 'log'>, today: string, records: () => Promise<HabitRecord[]>,
): Promise<void> {
  const { config, io, log } = ctx;
  const t = texts(config.language ?? 'en');
  const exists = async (date: string) => (await io.read(dailyNotePath(config, date))) !== null;
  let thresholds: Map<string, number> | undefined;
  let cycle: Promise<Cycle | undefined> | undefined;
  for (const date of [addDays(today, -1), today]) {
    const file = dailyNotePath(config, date);
    const text = await io.read(file);
    if (text === null || !text.includes(`%% vault-sync:start ${DAY_SECTION} %%`)) continue;
    thresholds ??= readThresholds(config.habits, await io.read(habitsNotePath(config)), '').values;
    const summary: DaySummary = {
      before: (await exists(addDays(date, -1))) ? withoutMd(dailyNote(config.vault, addDays(date, -1))) : undefined,
      after: (await exists(addDays(date, 1))) ? withoutMd(dailyNote(config.vault, addDays(date, 1))) : undefined,
      links: await monthLinks(config, date),
      habits: todayHabits(config.habits, text, date, thresholds, date === today && config.habits.length ? await records() : []),
      linked: config.habits
        .map((h) => ({ habit: h.name, links: valueLinks(readProperty(text, h.property)) }))
        .filter((l) => l.links.length),
    };
    summary.cards = await linkedCards(config, io, summary.linked);
    summary.parts = await habitParts(config, io, date, thresholds);
    const c = await (cycle ??= readCycle(config, io, today));
    const line = c && cycleLine(cycleDay(c, date), date, t);
    if (line) summary.cycle = line;
    const next = replaceSection(text, DAY_SECTION, dayLines(summary, date, t));
    if (next === null || next === text) continue;
    if (await io.update(file, text, next, `day (${date})`)) log.info(`Updated the top of ${dailyNote(config.vault, date)}`);
  }
}

/** The cards of the linked notes that have a summary, or a picture if they are cards drawn; a name in more than one place, or none, gets no card. */
export async function linkedCards(
  config: Pick<RefreshContext['config'], 'vaultPath' | 'vault' | 'habits' | 'language'>, io: Pick<RefreshContext['io'], 'read'>, linked: DaySummary['linked'],
): Promise<DaySummary['cards']> {
  const wanted = linked.flatMap((l) => l.links.map((link) => ({ habit: l.habit, link, key: nameKey(link.slice(2, -2).split('|')[0]) })));
  if (!wanted.length) return [];
  const found = await notesNamed(config.vaultPath, new Set(wanted.map((w) => w.key)));
  const cards: NonNullable<DaySummary['cards']> = [];
  for (const w of wanted) {
    const there = found.get(w.key) ?? [];
    if (there.length !== 1) continue;
    const text = await io.read(vaultFile(config.vaultPath, there[0]));
    const { title, summary } = text === null ? {} : noteSummary(text);
    const deck = text !== null && deckOf(config, there[0]);
    const picture = deck && !signOf(text) ? (await pictures(config, [{ note: there[0], text }]))[there[0]] : undefined;
    if (summary || picture) cards.push({ habit: w.habit, link: w.link, note: there[0], title: title ?? there[0].split('/').at(-1)!.replace(/\.md$/i, ''), summary: inlineSummary(summary ?? ''), ...(picture ? { picture } : {}) });
  }
  return cards;
}

/** A summary on one line of a callout: what would end it or start a block, out. */
const inlineSummary = (s: string) => s.replace(/\s+/g, ' ').replace(/^(?:[>#]+\s*|[-*+]\s+)/, '');

/**
 * What a linked note says of itself, for its card: its "# " title, and its first paragraph under it (before any "##"), out
 * of the callout or the quote it can be in.
 */
export function noteSummary(text: string): { title?: string; summary?: string } {
  const body = text.replace(/\r\n/g, '\n').replace(/^---\n[\s\S]*?\n---\n/, '');
  const lines = body.split('\n');
  const h1 = lines.findIndex((l) => /^# \S/.test(l));
  const title = h1 >= 0 ? lines[h1].slice(2).trim() : undefined;
  const para: string[] = [];
  for (const l of lines.slice(h1 + 1)) {
    if (/^#{1,6} /.test(l)) break;
    const line = l.trim().replace(/^(?:>\s*)+/, '').replace(/^\[![^\]]*\].*$/, '');
    if (!line || line.startsWith('%%') || line.startsWith('![[') || /^!\[[^\]]*\]\(\S+\)$/.test(line) || line.startsWith('```')) {
      if (para.length) break;
      continue;
    }
    para.push(line);
  }
  let summary = para.join(' ').trim();
  if (summary.length > SUMMARY_MAX) summary = `${summary.slice(0, SUMMARY_MAX).replace(/\s+\S*$/, '')}…`;
  return { title, summary: summary || undefined };
}

/** How long a card's summary is at most, in characters. */
const SUMMARY_MAX = 220;

/** For the Daily template: the day's markers, above the agenda's. */
export const DAY_MARKERS = [`%% vault-sync:start ${DAY_SECTION} %%`, `%% vault-sync:end ${DAY_SECTION} %%`];
