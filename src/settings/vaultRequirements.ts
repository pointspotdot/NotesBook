// SPDX-License-Identifier: GPL-3.0-or-later
// What notesbook-os needs from notes in the vault, in one place: the vault check reports what's
// missing, and the settings page's "Fix" adds it.
//
// THE STANDARD PATH: when the service needs something new in a template or note (a property, a pair of
// markers), add it here. New and existing vaults then show it as a fixable ⚠️ in the vault check, instead
// of a manual step (npm run dev:vault makes its example vault with the same fixes).
//
// Fixes only ever ADD: properties at the end of the frontmatter, marker pairs (with the heading lines
// around them, if those headings aren't there yet) after the frontmatter or at the end, heatmap blocks at
// the end, or a whole note that doesn't exist. Existing text is never changed, reordered or removed: every
// fix is a list of insertions into the file's original text. The one exception, a fix of its own that says
// so: a property name broken by a colon inside it ("objetivo_power:") is renamed (brokenKeyEdits), and so is the
// old "Where I stopped" heading of kits (kitEdits).

import type { Config } from '../config.ts';
import { dailyProperties, type HabitDef, habitsNoteProperties } from '../habits.ts';
import { homeNoteText } from '../home.ts';
import { ALL_DAY_MEDIA, DAILY_MEDIA_FIELDS, titleLink } from '../dailyMedia.ts';
import { MAKING_PROPERTY, projectDaysBlock } from '../making.ts';
import { LEFT_OFF_HEADING, UPDATES_HEADING } from '../projects.ts';
import { ACCOUNTS, ACCOUNTS_HEADINGS, accountsHeading } from '../apps.ts';
import { inAnyLanguage, TEXTS, type Texts, texts } from '../i18n.ts';
import { PT_PROPERTIES } from '../vault/propertyNames.ts';
import { mirrorNote, noteName } from '../vault/roles.ts';
import { readProperty } from '../vault/frontmatter.ts';
import { findSection } from '../vault/sections.ts';
import { DAY_MARKERS } from '../dayNote.ts';

export interface PropertyReq {
  key: string;
  /** The value written when it's added (as in the setup script's template). */
  value: string;
}

export interface SectionReq {
  name: string;
  /**
   * afterTitle: under the note's "# " title line (after the frontmatter when it has none). underHeading: right under
   * the `heading` line, or at the end with that heading when the note doesn't have it.
   */
  place: 'afterFrontmatter' | 'afterTitle' | 'underHeading' | 'end';
  heading?: string;
  /** The same heading in other languages: the section goes under whichever the note has. */
  headingAliases?: string[];
  /** Lines around the markers (headings), added only if that exact line isn't in the note yet. */
  before?: string[];
  after?: string[];
}

/** A block added at the end of a note: a heatmap of one daily-note property (Heatmap Tracker plugin), or a query. */
export interface BlockReq {
  /** A heatmap's property; for other blocks, the name the vault check shows. */
  property: string;
  /** The lines added at the end of the note, starting with a blank line. */
  lines: string[];
  /** A block that isn't a heatmap: it's there when the note has this line (its heading). */
  marker?: string;
  /** The same marker line in other languages. */
  markerAliases?: string[];
  /** Whether a file it isn't in can take it at its end; without this, any can. */
  fits?: (text: string) => boolean;
}

export interface NoteReq {
  id: string;
  label: string;
  /** Path in the vault, with "/". */
  path: string;
  properties: PropertyReq[];
  sections: SectionReq[];
  /** Blocks at the end: heatmaps, found by the property they show, or others, by their marker line. */
  blocks?: BlockReq[];
  /** What the vault check calls the blocks (default: a heatmap for each habit). */
  blocksTitle?: string;
  /** The blocks are a gallery's views, which it is as good without. */
  blocksOptional?: true;
  /** The whole note, when it doesn't exist (undefined: not created by a fix). */
  create?: string;
  /** When missing is fine (the service creates it): an ℹ️ with this text instead of a ⚠️. */
  missingInfo?: string;
  /** A note that's useful but not needed: missing, an ℹ️ with this text, and Fix can create it. */
  optional?: string;
}

const slash = (p: string) => p.replace(/\\/g, '/');

/** The weekly review's template, as a fix creates it (and as the setup script writes it, with its own checklist). */
export const reviewTemplate = (t: Texts = TEXTS.pt) =>
  ['# {{title}}', '', '%% vault-sync:start review %%', '%% vault-sync:end review %%', '', ...t.reviewChecklist].join('\n') + '\n';
export const REVIEW_TEMPLATE = reviewTemplate();
/** The monthly and yearly reviews' templates, as a fix creates them. */
export const periodReviewTemplate = (kind: 'month' | 'year', t: Texts = TEXTS.pt) =>
  ['# {{title}}', '', '%% vault-sync:start review %%', '%% vault-sync:end review %%', '', ...(kind === 'month' ? t.monthReviewChecklist : t.yearReviewChecklist)].join('\n') + '\n';
const props = (pairs: [string, string][]): PropertyReq[] => pairs.map(([key, value]) => ({ key, value }));

/** Everything NotesBook needs in notes, for these settings. */
export function noteRequirements(config: Config): NoteReq[] {
  const t = texts(config.language);
  const n = config.vault.propertyNames ?? PT_PROPERTIES;
  // The habits' properties: each one's value, and what the service writes for it (level, _manual).
  // The media of the day: lists the user fills, by what you did (the service only reads them); and the projects
  // worked on (making.ts).
  const daily = props([...dailyProperties(config.habits), ...(config.vault.mediaFolder ? DAILY_MEDIA_FIELDS.map((f) => [f, '[]'] as [string, string]) : []), [MAKING_PROPERTY, '[]']]);
  const event = props([n.eventDate, n.eventTime, n.eventPlace, n.eventCalendar, n.eventId, n.eventStatus].map((k) => [k, ''] as [string, string]));
  const eventBody = ['%% vault-sync:start evento %%', '%% vault-sync:end evento %%', '', t.notesHeading];
  // Their targets and thresholds, with the default values; and a heatmap for each.
  const habits = props(habitsNoteProperties(config.habits));
  const blocks = heatmapBlocks(config.habits, config.vault.dailyFolder);
  const reqs: NoteReq[] = [
    {
      id: 'daily-template',
      label: 'Daily note template',
      path: slash(config.vault.dailyTemplate),
      properties: daily,
      sections: [{ name: 'agenda', place: 'afterFrontmatter' }],
      create: build(daily, [...DAY_MARKERS, '', '%% vault-sync:start agenda %%', '%% vault-sync:end agenda %%', '', t.notesHeading]),
    },
    // Events come from Google: without it, there's nothing to make from it.
    ...(config.accounts.length ? [{
      id: 'event-template',
      label: 'Event note template',
      path: slash(config.vault.eventTemplate),
      properties: event,
      sections: [{ name: 'evento', place: 'afterFrontmatter', after: ['', t.notesHeading] }],
      create: build(event, eventBody),
    } satisfies NoteReq] : []),
    {
      id: 'habits-note',
      label: 'Habits note',
      path: slash(config.vault.habitsNote),
      properties: habits,
      sections: [],
      blocks,
      create: build(habits, [`# ${noteName(config.vault.habitsNote)}`, ...blocks.flatMap((b) => b.lines), '', '%% Needs the Heatmap Tracker plugin. %%']),
    },
    {
      // Only the note itself is needed; its "home" markers (today's link) are optional.
      id: 'home-note',
      label: 'Home note',
      path: slash(config.vault.homeNote),
      properties: [],
      sections: [],
      create: homeNoteText(config),
    },
  ];
  if (config.vault.reviewsFolder) {
    reqs.push({
      id: 'review-template',
      label: 'Weekly review template',
      path: slash(config.vault.reviewTemplate),
      properties: [],
      sections: [{ name: 'review', place: 'afterTitle' }],
      create: reviewTemplate(t),
    });
    for (const [kind, rel] of [['month', config.vault.monthReviewTemplate], ['year', config.vault.yearReviewTemplate]] as const) {
      if (!rel) continue;
      reqs.push({
        id: `${kind}-review-template`,
        label: kind === 'month' ? 'Monthly review template' : 'Yearly review template',
        path: slash(rel),
        properties: [],
        sections: [{ name: 'review', place: 'afterTitle' }],
        create: periodReviewTemplate(kind, t),
      });
    }
  }
  if (config.vault.mediaFolder) {
    const m = mediaBlocks(config.vault, t);
    const heading = accountsHeading(config.language);
    reqs.push(
      {
        id: 'media-template',
        label: 'Media template',
        path: slash(config.vault.mediaTemplate),
        // Genre came after the template's first version: an older template gets it from the Fix.
        properties: props([[mediaKeys(t).genre, '']]),
        // The card (mediaDetails.ts): a book's, film's or series' details, looked up when the note is made.
        sections: [{ name: 'card', place: 'afterTitle' }],
        blocks: [m.days],
        blocksTitle: 'Media template lists the days a title appears',
        create: build(props(t.mediaProperties), ['# {{title}}', '%% vault-sync:start card %%', '%% vault-sync:end card %%', '', t.mediaHint, '', t.mediaThoughts, ...m.days.lines]),
      },
      {
        id: 'artist-template',
        label: 'Artist template',
        path: artistTemplatePath(config.vault),
        properties: [],
        sections: [],
        create: artistTemplate(t),
        optional: "A musical artist's note, with their albums. NotesBook makes artists' notes the same way without it: Fix creates it so you can change it.",
      },
      {
        id: 'media-hub',
        label: 'Media hub',
        path: slash(config.vault.mediaHub),
        properties: [],
        sections: [{ name: ACCOUNTS, place: 'underHeading', heading, headingAliases: ACCOUNTS_HEADINGS }],
        blocks: [m.week, m.now, m.want, m.month, m.finished, m.byType],
        blocksTitle: "Media hub shows what you're on, what you want, this week's and this month's media, this year's finished, and all of it by type",
        create: [`# ${noteName(config.vault.mediaHub)}`, '', heading, `%% vault-sync:start ${ACCOUNTS} %%`, `%% vault-sync:end ${ACCOUNTS} %%`, ...[m.week, m.now, m.want, m.month, m.finished, m.byType].flatMap((b) => b.lines)].join('\n') + '\n',
      },
      {
        id: 'media-base',
        label: 'Media gallery (Obsidian Bases)',
        path: mediaBasePath(config.vault),
        properties: [],
        sections: [],
        create: mediaBase(config.vault, t),
        blocks: mediaBaseViews(t),
        blocksTitle: 'Media gallery has a view for what is recent and one for each type',
        blocksOptional: true,
        optional: `The covers in a grid, in Obsidian's Bases core plugin (Obsidian 1.9 or later, no Dataview needed): now, want, finished this year, all, what you started or finished lately and one view for each type. Fix creates it next to the media hub; put ![[${mediaBasePath(config.vault).split('/').at(-1)}]] in the hub to show it there.`,
      },
    );
  }
  // Each title rule's own template: notes are made from it, so it needs what the event template needs.
  const ruleTemplates = new Set<string>();
  for (const a of config.accounts) {
    for (const c of a.calendars) {
      for (const r of c.titleRules ?? []) {
        if (!r.template || slash(r.template) === slash(config.vault.eventTemplate) || ruleTemplates.has(slash(r.template))) continue;
        ruleTemplates.add(slash(r.template));
        reqs.push({
          id: `rule-template:${slash(r.template)}`,
          label: `Title rule template (calendar "${c.name}", "${r.text}")`,
          path: slash(r.template),
          properties: event,
          sections: [{ name: 'evento', place: 'afterFrontmatter' }],
          create: build(event, eventBody),
        });
      }
    }
  }
  // Kits (docs/kits.md): optional templates.
  const templates = slash(config.vault.templatesFolder);
  reqs.push(
    { id: 'kit-template', label: 'Kit template', path: `${templates}/Kit.md`, properties: [], sections: [], create: kitTemplate(t), optional: 'For a kit (a game, a course, a manual, with its PDF): see Help → Kits. Fix creates it.' },
    { id: 'entry-template', label: 'Kit entry template', path: `${templates}/Entry.md`, properties: [], sections: [], create: entryTemplate(t), optional: "For a kit's entries (a session, a lesson…): see Help → Kits. Fix creates it." },
    // Liveplays (docs/how-it-works.md): an optional template too.
    { id: 'liveplay-template', label: 'Liveplay template', path: `${templates}/Liveplay.md`, properties: [], sections: [], create: liveplayTemplate(t), optional: 'For a tabletop game you watch (YouTube, Twitch…), with its link, episodes and your comments: see Help → How it works → Liveplays. Fix creates it.' },
    // Projects (docs/projects.md): an optional template for anything you come back to.
    { id: 'project-template', label: 'Project template', path: `${templates}/Project.md`, properties: [], sections: [], create: projectTemplate(t, config.vault.dailyFolder), optional: 'For a project you come back to (a scarf, a course, a repair), shown in the agenda while in progress: see Help → Projects. Fix creates it.' },
  );
  for (const l of config.taskLists) {
    reqs.push({
      id: `mirror:${l.key}`,
      label: `Mirror note "${l.note}"`,
      path: mirrorNote(config.vault, l.note),
      properties: [],
      sections: [
        { name: 'tarefas', place: 'end' },
        { name: 'outras', place: 'end', before: ['', `## ${t.fromOtherNotes}`] },
      ],
      missingInfo: 'NotesBook creates it at its next refresh.',
    });
  }
  return reqs;
}

/** A kit's index note (docs/kits.md): a project in progress, so today's agenda shows where you left off. */
export const kitTemplate = (t: Texts = TEXTS.pt) => t.kitTemplate.join('\n');

/**
 * A project (docs/projects.md): in progress, it's in today's agenda with where you left off. With the daily folder, it
 * ends with its days (the daily notes whose making list links it).
 */
export const projectTemplate = (t: Texts = TEXTS.pt, dailyFolder?: string) =>
  [...t.projectTemplate, ...(dailyFolder ? [...projectDaysBlock(dailyFolder, t).slice(1), ''] : [])].join('\n');

/**
 * A musical artist's note: the card, the discography, your own words and the days they or an album of theirs are listed
 * (discography.ts). Without
 * the Media template's status, start and end: you never finish an artist.
 */
export function artistTemplate(t: Texts = TEXTS.pt): string {
  const k = mediaKeys(t);
  const own = t.mediaProperties.filter(([key]) => ![k.status, k.start, k.end].includes(key)).map(([key, v]) => [key, key === k.type ? t.mediaTypes[7] : v] as [string, string]);
  return build(props(own), [
    '# {{title}}', '%% vault-sync:start card %%', '%% vault-sync:end card %%', '',
    '%% vault-sync:start discography %%', '%% vault-sync:end discography %%', '', t.mediaThoughts, '',
    t.mediaDays, '%% vault-sync:start listened %%', '%% vault-sync:end listened %%',
  ]);
}

/** Where the Artist template is, when there is one: without it, artists' notes are made from the text above. */
export const artistTemplatePath = (roles: Pick<Config['vault'], 'templatesFolder'>) => `${slash(roles.templatesFolder)}/Artist.md`;

/** One entry of a kit (a session, a lesson…): its `kit` property links the kit's index note. */
export const entryTemplate = (t: Texts = TEXTS.pt) => t.entryTemplate.join('\n');

/**
 * A liveplay you watch, kept in its system's folder. It has no `date` property: with one, a link in it to a TTRPG's note
 * would count as a session you played (ttrpg.ts).
 */
export const liveplayTemplate = (t: Texts = TEXTS.pt) => t.liveplayTemplate.join('\n');

/**
 * The Dataview blocks of the media notes: a title's days (and who was there); the hub's week and month (from the daily
 * notes), its lists of titles now, wanted and finished this year (from the media notes' status and end), and its index
 * of every title by type (the ones you're on first, then the wanted, then the rest).
 */
export function mediaBlocks(roles: Config['vault'], t: Texts = TEXTS.pt): Record<'days' | 'week' | 'month' | 'now' | 'want' | 'finished' | 'byType', BlockReq> {
  const daily = slash(roles.dailyFolder);
  const people = roles.peopleFolder ? slash(roles.peopleFolder).replace(/\/$/, '') + '/' : '';
  // Who was there: the day's links to people's notes (without a people folder, the day's other links).
  const who = people ? `filter(file.outlinks, (l) => startswith(meta(l).path, "${people}"))` : `filter(file.outlinks, (l) => !contains(${ALL_DAY_MEDIA}, l))`;
  const block = (pick: (x: Texts) => string, query: string[]): BlockReq => {
    const heading = pick(t);
    return { property: heading.replace(/^#+ /, ''), marker: heading, markerAliases: inAnyLanguage(pick), lines: ['', heading, '```dataview', ...query, '```'] };
  };
  const c = t.columns;
  const k = mediaKeys(t);
  const st = t.mediaStatus;
  const from = `FROM "${slash(roles.mediaFolder).replace(/\/$/, '')}"`;
  const anyOf = (values: string[]) => `list(${values.map((v) => `"${v}"`).join(', ')})`;
  const grouped = (where: string) => [`TABLE WITHOUT ID key AS "${c.media}", rows.file.link AS "${c.days}"`, `FROM "${daily}"`, `WHERE length(${ALL_DAY_MEDIA}) > 0 AND ${where}`, `FLATTEN ${ALL_DAY_MEDIA} AS m`, 'GROUP BY m'];
  return {
    days: block((x) => x.mediaDays, [`TABLE WITHOUT ID file.link AS "${c.day}", ${who} AS "${c.withWhom}"`, `FROM "${daily}"`, `WHERE contains(${ALL_DAY_MEDIA}, this.file.link)`, 'SORT file.day ASC']),
    week: block((x) => x.mediaWeek, grouped('file.day >= date(today) - dur(6 days)')),
    month: block((x) => x.mediaMonth, grouped('file.day.year = date(today).year AND file.day.month = date(today).month')),
    now: block((x) => x.mediaNow, [`TABLE WITHOUT ID ${titleLink(t)} AS "${c.title}", ${k.type} AS "${c.type}", ${k.start} AS "${c.since}"`, from, `WHERE contains(${anyOf(st.now)}, ${k.status})`, `SORT ${k.start} ASC`]),
    want: block((x) => x.mediaWant, [`TABLE WITHOUT ID ${titleLink(t)} AS "${c.title}", ${k.type} AS "${c.type}", ${k.link} AS "${c.link}"`, from, `WHERE ${k.status} = "${st.want}"`, 'SORT file.name ASC']),
    finished: block((x) => x.mediaFinished, [
      `TABLE WITHOUT ID ${titleLink(t)} AS "${c.title}", ${k.type} AS "${c.type}", ${k.rating} AS "${c.rating}", ${k.end} AS "${c.finished}"`, from,
      `WHERE contains(${anyOf(st.done)}, ${k.status}) AND ${k.end} AND ${k.end}.year = date(today).year`, `SORT ${k.end} DESC`,
    ]),
    byType: block((x) => x.mediaByType, [
      `TABLE WITHOUT ID key AS "${c.type}", map(rows, (r) => ${titleLink(t, 'r.')}) AS "${c.title}", rows.${k.genre} AS "${c.genre}", rows.${k.status} AS "${c.status}", rows.${k.rating} AS "${c.rating}"`, from,
      `WHERE ${k.type}`, `SORT choice(contains(${anyOf(st.now)}, ${k.status}), 0, choice(${k.status} = "${st.want}", 1, 2)) ASC, file.name ASC`,
      `GROUP BY ${k.type}`, 'SORT key ASC',
    ]),
  };
}

/** A view of the gallery: cards with each title's cover, its type and its stars. */
function cardsView(t: Texts, title: string, filters: string[], sort: [string, 'ASC' | 'DESC'][]): string[] {
  const k = mediaKeys(t);
  return [
    '  - type: cards',
    `    name: ${title}`,
    ...(filters.length ? ['    filters:', '      and:', ...filters] : []),
    '    order:', '      - file.name', `      - note.${k.type}`, `      - note.${k.rating}`,
    '    sort:', ...sort.flatMap(([p, d]) => [`      - property: ${p}`, `        direction: ${d}`]),
    `    image: note.${t.mediaDetailKeys.cover}`,
    '    imageFit: cover',
    '    imageAspectRatio: 1.5',
    '    cardSize: 160',
  ];
}

const TYPE_ICONS = ['📖', '🎬', '📺', '🎮', '🎲', '🎵', '🎙️', '🎤'];
/**
 * The gallery's views that came after the first ones, each added to a gallery that hasn't it: what was started or
 * finished in the last 7 days (a Base can't look in the days' lists: the hub's week does), and one for each type.
 */
export function mediaBaseViews(t: Texts = TEXTS.pt): BlockReq[] {
  const k = mediaKeys(t);
  const titled = (s: string) => (s.endsWith('rpgs') ? `${s.slice(0, -1).toUpperCase()}s` : s[0].toUpperCase() + s.slice(1));
  const names = (x: Texts) => [x.mediaRecent, ...TYPE_ICONS.map((icon, i) => `${icon} ${titled(x.mediaTypesPlural[i])}`)];
  const lately = (key: string) => ['            - and:', `                - 'note.${key}.isTruthy()'`, `                - 'date(note.${key}) >= today() - "6d"'`];
  const filters = [['        - or:', ...lately(k.start), ...lately(k.end)], ...TYPE_ICONS.map((_, i) => [`        - 'note.${k.type} == ${JSON.stringify(t.mediaTypes[i])}'`])];
  return names(t).map((name, i) => {
    // Obsidian writes a name without quotes when it saves the file.
    const said = Object.values(TEXTS).flatMap((x) => [JSON.stringify(names(x)[i]), names(x)[i], `'${names(x)[i]}'`]).map((n) => `    name: ${n}`);
    return {
      property: name, marker: said[0], markerAliases: said.slice(1),
      lines: ['', ...cardsView(t, JSON.stringify(name), filters[i], i === 0 ? [[`note.${k.start}`, 'DESC']] : [[`note.${k.status}`, 'ASC'], ['file.name', 'ASC']])],
      // Only where the views are the file's last part, written as here.
      fits: (text) => text.match(/^\S.*$/gm)?.at(-1)?.trim() === 'views:' && /^ {2}- type:/m.test(text),
    };
  });
}

/** The media gallery's file: next to the media hub, with its name ("Media/Media.base"). */
export const mediaBasePath = (roles: Pick<Config['vault'], 'mediaHub'>) => slash(roles.mediaHub).replace(/\.md$/i, '') + '.base';

/**
 * The media gallery, a file for Obsidian Bases: the media folder's notes as cards with their cover (the card's
 * `cover` property, mediaDetails.ts), in views like the hub's lists: now, want, finished this year and all. Each card
 * shows the title, type and rating. The view keys (image, imageFit, imageAspectRatio, cardSize) are the ones Obsidian
 * writes for a cards view; covers are portrait, so a card's image is 1.5 times as high as it is wide.
 */
export function mediaBase(roles: Pick<Config['vault'], 'mediaFolder'>, t: Texts = TEXTS.pt): string {
  const k = mediaKeys(t);
  const st = t.mediaStatus;
  const c = t.columns;
  const q = (s: string) => JSON.stringify(s);
  const name = (heading: string) => q(heading.replace(/^#+ /, ''));
  const view = (title: string, filters: string[], sort: [string, 'ASC' | 'DESC'][]) => cardsView(t, title, filters, sort);
  const anyOf = (values: string[], indent: string) => [`${indent}- or:`, ...values.map((v) => `${indent}    - 'note.${k.status} == ${q(v)}'`)];
  return [
    'filters:',
    '  and:',
    `    - file.inFolder(${q(slash(roles.mediaFolder).replace(/\/$/, ''))})`,
    '    - file.ext == "md"',
    'properties:',
    '  file.name:',
    `    displayName: ${q(c.title)}`,
    `  note.${k.type}:`,
    `    displayName: ${q(c.type)}`,
    `  note.${k.rating}:`,
    `    displayName: ${q(c.rating)}`,
    'views:',
    ...view(name(t.mediaNow), anyOf(st.now, '        '), [[`note.${k.start}`, 'ASC']]),
    ...view(name(t.mediaWant), [`        - 'note.${k.status} == ${q(st.want)}'`], [['file.name', 'ASC']]),
    ...view(name(t.mediaFinished), [
      ...anyOf(st.done, '        '),
      `        - 'note.${k.end}.isTruthy()'`,
      `        - 'date(note.${k.end}).year == today().year'`,
    ], [[`note.${k.end}`, 'DESC']]),
    ...view(q(t.mediaAll), [], [[`note.${k.type}`, 'ASC'], ['file.name', 'ASC']]),
    ...mediaBaseViews(t).flatMap((b) => b.lines.slice(1)),
  ].join('\n') + '\n';
}

/** A media note's property names, in the template's language. */
export function mediaKeys(t: Texts): Record<'type' | 'genre' | 'status' | 'start' | 'end' | 'rating' | 'link', string> {
  const [type, genre, status, start, end, rating, link] = t.mediaProperties.map(([key]) => key);
  return { type, genre, status, start, end, rating, link };
}

/**
 * A heatmap per habit, of its value, or of the level it reached when it has levels: one colour step per level, and
 * nothing on days without one. Text habits have none (a heatmap shows amounts), nor those set to go without.
 */
export function heatmapBlocks(habits: HabitDef[], dailyFolder: string): BlockReq[] {
  return habits.filter((h) => h.type !== 'text' && h.heatmap !== false).map((h) => {
    const levels = h.levels?.length && h.levelProperty ? h.levels.length : 0;
    const property = levels ? h.levelProperty! : h.property;
    const lines = ['', `## ${h.name}`, '```heatmap-tracker', `property: ${property}`, `path: "${slash(dailyFolder)}"`];
    if (levels) lines.push('intensityConfig:', '  scaleStart: 1', `  scaleEnd: ${levels}`, '  excludeFalsy: true');
    // A day that wasn't ticked is `false`, which the plugin would paint as a little done.
    else if (h.type === 'checkbox') lines.push('intensityConfig:', '  excludeFalsy: true');
    lines.push('```');
    return { property, lines };
  });
}

/** The properties the note's heatmap blocks show. */
export function heatmapProperties(text: string): Set<string> {
  const out = new Set<string>();
  for (const m of text.matchAll(/^```heatmap-tracker[ \t]*\r?\n([\s\S]*?)^```/gm)) {
    const p = /^property:[ \t]*["']?([^"'\r\n]*?)["']?[ \t]*$/m.exec(m[1]);
    if (p) out.add(p[1].trim().normalize('NFC'));
  }
  return out;
}

/**
 * The habits note after a change to which habits have a heatmap: one turned off loses its block, with its heading when
 * that leaves nothing under it; one turned on again gets it back at the end. The rest of the note stays as it is.
 */
export function withHeatmapsOf(text: string, before: HabitDef[], after: HabitDef[], dailyFolder: string): string {
  const had = (h: HabitDef) => before.find((b) => b.property === h.property);
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  let lines = text.split(/\r?\n/);
  for (const h of after.filter((x) => x.heatmap === false && had(x) && had(x)!.heatmap !== false)) {
    const its = new Set([h.property, h.levelProperty].filter((p) => p !== undefined).map((p) => p.normalize('NFC')));
    for (let i = 0; i < lines.length; i++) {
      if (!/^```heatmap-tracker[ \t]*$/.test(lines[i])) continue;
      const end = lines.findIndex((l, j) => j > i && /^```/.test(l));
      if (end < 0) break;
      if (![...heatmapProperties(lines.slice(i, end + 1).join('\n') + '\n')].some((p) => its.has(p))) { i = end; continue; }
      let from = i;
      let to = end + 1;
      while (to < lines.length && !lines[to].trim()) to++;
      let head = i - 1;
      while (head >= 0 && !lines[head].trim()) head--;
      const level = /^(#{2,6}) /.exec(lines[head] ?? '')?.[1].length;
      const next = /^(#{1,6}) /.exec(lines[to] ?? '')?.[1].length;
      if (level && (to >= lines.length || lines[to].startsWith('%%') || (next && next <= level))) from = head;
      lines = [...lines.slice(0, from), ...lines.slice(to)];
      i = from - 1;
    }
  }
  const there = heatmapProperties(lines.join('\n'));
  const back = heatmapBlocks(after.filter((h) => had(h)?.heatmap === false), dailyFolder).filter((b) => !there.has(b.property.normalize('NFC')));
  if (!back.length) return lines.join(eol);
  while (lines.length && !lines.at(-1)!.trim()) lines.pop();
  return [...lines, ...back.flatMap((b) => b.lines), ''].join(eol);
}

function build(p: PropertyReq[], body: string[]): string {
  return ['---', ...p.map(propertyLine), '---', ...body].join('\n') + '\n';
}
const propertyLine = (p: PropertyReq) => `${p.key}: ${p.value}`;

// --- Analysis ---------------------------------------------------------------------------------------

interface Frontmatter {
  /** Index where the closing "---" line starts. */
  closeStart: number;
  /** Index just after the closing line (and its line ending). */
  closeEnd: number;
}

/** The frontmatter's closing line; null if there's no frontmatter; 'unclosed' if it never closes. */
export function frontmatter(text: string): Frontmatter | null | 'unclosed' {
  const open = /^---\r?\n/.exec(text);
  if (!open) return null;
  let pos = open[0].length;
  while (pos <= text.length) {
    const nl = text.indexOf('\n', pos);
    const end = nl < 0 ? text.length : nl;
    if (text.slice(pos, end).replace(/\r$/, '') === '---') return { closeStart: pos, closeEnd: nl < 0 ? text.length : nl + 1 };
    if (nl < 0) break;
    pos = nl + 1;
  }
  return 'unclosed';
}

export interface Analysis {
  exists: boolean;
  frontmatterUnclosed: boolean;
  missingProperties: PropertyReq[];
  missingSections: SectionReq[];
  missingBlocks: BlockReq[];
  /** Sections whose markers are there but not as one valid pair: only fixable by hand. */
  brokenSections: string[];
}

export function analyse(req: NoteReq, text: string | null): Analysis {
  if (text === null) return { exists: false, frontmatterUnclosed: false, missingProperties: [], missingSections: [], missingBlocks: [], brokenSections: [] };
  const fm = frontmatter(text);
  const missingSections: SectionReq[] = [];
  const brokenSections: string[] = [];
  for (const s of req.sections) {
    if (findSection(text, s.name)) continue;
    if (text.includes(`%% vault-sync:start ${s.name} %%`) || text.includes(`%% vault-sync:end ${s.name} %%`)) brokenSections.push(s.name);
    else missingSections.push(s);
  }
  return {
    exists: true,
    frontmatterUnclosed: fm === 'unclosed',
    missingProperties: fm === 'unclosed' ? [] : req.properties.filter((p) => readProperty(text, p.key) === undefined),
    missingSections,
    missingBlocks: (req.blocks ?? []).filter((b) =>
      b.marker ? ![b.marker, ...(b.markerAliases ?? [])].some((m) => text.split(/\r?\n/).includes(m)) && (b.fits?.(text) ?? true) : !heatmapProperties(text).has(b.property.normalize('NFC'))),
    brokenSections,
  };
}

// --- Fixes: insertions into the original text ----------------------------------------------------------

/** What a fix may do to one note: create it, add its missing properties, add some of its missing sections. */
export interface FixParts {
  create?: boolean;
  properties?: boolean;
  sections?: string[];
  blocks?: boolean;
}

export interface Insertion {
  /** Index in the original text. */
  at: number;
  text: string;
  /** Characters of the original text it replaces (only the broken-property-name fix): none for an insertion. */
  remove?: number;
}

/**
 * The insertions that add what's missing. Never anything else: the result is always the original text
 * with these inserted. Null: nothing to do (or not safely fixable).
 */
export function plannedInsertions(req: NoteReq, text: string | null, parts: FixParts): Insertion[] | null {
  if (text === null) return parts.create && req.create ? [{ at: 0, text: req.create }] : null;
  const a = analyse(req, text);
  if (a.frontmatterUnclosed) return null;
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = (ls: string[]) => ls.map((l) => l + eol).join('');
  const out: Insertion[] = [];
  const fm = frontmatter(text) as Frontmatter | null;

  const addProps = parts.properties ? a.missingProperties : [];
  // Properties: at the end of the frontmatter, or a new frontmatter at the very top.
  if (addProps.length) out.push(fm ? { at: fm.closeStart, text: lines(addProps.map(propertyLine)) } : { at: 0, text: lines(['---', ...addProps.map(propertyLine), '---']) });

  const has = (line: string) => text.split(/\r?\n/).includes(line);
  // The end of the note as it will be, so that several sections added at the end follow each other.
  let tail = text;
  for (let s of a.missingSections.filter((x) => parts.sections?.includes(x.name))) {
    const block = [
      ...(s.before && !s.before.filter(Boolean).every(has) ? s.before : []),
      `%% vault-sync:start ${s.name} %%`,
      `%% vault-sync:end ${s.name} %%`,
      ...(s.after && !s.after.filter(Boolean).every(has) ? s.after : []),
    ];
    const from = fm ? fm.closeEnd : 0;
    const title = s.place === 'afterTitle' ? /^# .*$/m.exec(text.slice(from)) : null;
    // Under its heading, when the note has it; otherwise at the end, with the heading.
    const heading = s.place === 'underHeading' && s.heading
      ? [s.heading, ...(s.headingAliases ?? [])].map((h) => new RegExp(`^${h.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[ \t]*\r?$`, 'm').exec(text)).find(Boolean) ?? null
      : null;
    if (s.place === 'underHeading' && !heading) {
      s = { ...s, place: 'end', before: ['', s.heading!] };
      block.unshift('', s.heading!);
    }
    if (heading) {
      const nl = text.indexOf('\n', heading.index);
      out.push(nl < 0 ? { at: text.length, text: eol + lines(block) } : { at: nl + 1, text: lines(block) });
    } else if (title) {
      // Under the title line, after a blank line (the text that followed keeps its own).
      const end = from + title.index + title[0].length;
      const nl = text.indexOf('\n', end);
      out.push(nl < 0 ? { at: text.length, text: eol + eol + lines(block) } : { at: nl + 1, text: eol + lines(block) });
    } else if (s.place !== 'end') {
      // Just after the frontmatter (a new one, if just added above, also ends at index 0 + its length).
      out.push({ at: from, text: lines(block) });
    } else {
      // At the end: finish the last line if needed, then a blank line unless the block starts with one.
      let lead = tail.length && !tail.endsWith('\n') ? eol : '';
      const endsBlank = tail.length === 0 || /\n[ \t]*\r?\n$/.test(tail + lead);
      // (No blank line right under the section's own heading, when the note already ends with it.)
      const underHeading = !!s.before?.length && (tail + lead).replace(/\r?\n$/, '').split(/\r?\n/).at(-1) === s.before.at(-1);
      if (!endsBlank && !underHeading && block[0] !== '') lead += eol;
      if (endsBlank && block[0] === '') block.shift();
      out.push({ at: text.length, text: lead + lines(block) });
      tail += lead + lines(block);
    }
  }
  // Heatmaps: at the end, each with its heading (their lines start with a blank line).
  for (const b of parts.blocks ? a.missingBlocks : []) {
    const lead = tail.length && !tail.endsWith('\n') ? eol : '';
    const block = [...b.lines];
    if (tail.length === 0 || /\n[ \t]*\r?\n$/.test(tail + lead)) block.shift();
    out.push({ at: text.length, text: lead + lines(block) });
    tail += lead + lines(block);
  }
  return out.length ? out : null;
}

/** The original text with the insertions (applied from the end, so indices stay valid; same index: in order). */
export function applyInsertions(text: string, insertions: Insertion[]): string {
  const sorted = insertions.map((x, i) => ({ ...x, i })).sort((a, b) => b.at - a.at || b.i - a.i);
  let out = text;
  for (const x of sorted) out = out.slice(0, x.at) + x.text + out.slice(x.at + (x.remove ?? 0));
  return out;
}

/** For the preview: each insertion with the line number it goes before, and a line of context around it. */
export function describeInsertions(text: string, insertions: Insertion[]): { line: number; before?: string; removed?: string[]; added: string[]; after?: string }[] {
  const lines = text.split(/\r?\n/);
  return [...insertions]
    .sort((a, b) => a.at - b.at)
    .map((x) => {
      const line = text.slice(0, x.at).split('\n').length; // 1-based line where the insertion starts
      if (x.remove) {
        // A replacement inside one line: that line, before and after.
        const old = lines[line - 1];
        const start = text.lastIndexOf('\n', x.at - 1) + 1;
        const now = old.slice(0, x.at - start) + x.text + old.slice(x.at - start + x.remove);
        return { line, before: line > 1 ? lines[line - 2] : undefined, removed: [old], added: [now], after: lines[line] || undefined };
      }
      const added = x.text.replace(/\r?\n$/, '').split(/\r?\n/);
      return { line, before: line > 1 ? lines[line - 2] : undefined, added, after: lines[line - 1] || undefined };
    });
}

// --- A property name broken by a colon inside it ---------------------------------------------------------

/**
 * Obsidian's property editor keeps a colon typed into a property's name: `"objetivo_power:": "8400"`. Its value is
 * then lost to NotesBook (and Dataview). The fix renames it to `objetivo_power`, only in the properties block, and
 * only when the note has no property of that name already.
 */
export function brokenKeyEdits(text: string): Insertion[] {
  const fm = frontmatter(text);
  if (!fm || fm === 'unclosed') return [];
  const block = text.slice(0, fm.closeStart);
  const out: Insertion[] = [];
  for (const m of block.matchAll(/^"([\p{L}_][\p{L}\p{N}_-]*):"(?=[ \t]*:)/gmu)) {
    if (readProperty(text, m[1]) !== undefined) continue;
    out.push({ at: m.index!, text: m[1], remove: m[0].length });
  }
  return out;
}

// --- Kits made before "Where I left off" ------------------------------------------------------------------

/** The Kit and Entry templates' old heading, before they used the one today's projects are read from. */
const OLD_LEFT_OFF = /^(#{1,6}[ \t]+)(where i stopped)[ \t]*\r?$/gim;

/**
 * A kit's note (`type: kit`), an entry (a `kit` property) or the Kit or Entry template, as the templates used to be:
 * its "Where I stopped" heading becomes "Where I left off", which today's projects in progress show. The Kit template
 * (isKitTemplate) also gets the status property it now has. Nothing else: an existing kit's status is yours to set.
 */
export function kitEdits(text: string, isKitTemplate = false, t: Texts = TEXTS.pt): Insertion[] {
  const fm = frontmatter(text);
  if (fm === 'unclosed') return [];
  const out: Insertion[] = [];
  for (const m of text.matchAll(OLD_LEFT_OFF)) out.push({ at: m.index! + m[1].length, text: 'Where I left off', remove: m[2].length });
  if (isKitTemplate && readProperty(text, 'status') === undefined) {
    const status = t.kitTemplate.find((l) => l.startsWith('status:'))!;
    const eol = text.includes('\r\n') ? '\r\n' : '\n';
    out.push(fm ? { at: fm.closeStart, text: status + eol } : { at: 0, text: ['---', status, '---', ''].join(eol) });
  }
  return out;
}

// --- Projects made before the updates log ---------------------------------------------------------------------

/**
 * A project (or the Project template) without an Updates section: one, empty but for the template's hint, right after
 * its "Where I left off" section, or at the end of the note when it has none. Nothing else changes.
 */
export function projectUpdatesEdits(text: string, t: Texts = TEXTS.pt): Insertion[] {
  if (frontmatter(text) === 'unclosed') return [];
  const lines = text.split('\n');
  if (lines.some((l) => UPDATES_HEADING.test(l.trim()))) return [];
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const at = t.projectTemplate.findIndex((l) => UPDATES_HEADING.test(l));
  const section = t.projectTemplate.slice(at, at + 2);
  // Line starts, as indexes in the text.
  const starts: number[] = [];
  let i = 0;
  for (const l of lines) { starts.push(i); i += l.length + 1; }
  const leftOff = lines.findIndex((l) => LEFT_OFF_HEADING.test(l.trim()));
  const next = leftOff < 0 ? -1 : lines.findIndex((l, n) => n > leftOff && /^#{1,6}\s/.test(l));
  if (next >= 0) {
    const blankBefore = lines[next - 1].trim() === '';
    return [{ at: starts[next], text: (blankBefore ? '' : eol) + [...section, ''].join(eol) + eol }];
  }
  const body = text.replace(/\s*$/, '');
  return [{ at: body.length, text: eol + eol + section.join(eol) + (text.length > body.length ? '' : eol), remove: 0 }];
}

/**
 * A project (or the Project template) without its days: the block (making.ts projectDaysBlock) at the end of the
 * note. A note with the heading already (in any language) is left as it is.
 */
export function projectDaysEdits(text: string, dailyFolder: string, t: Texts = TEXTS.pt): Insertion[] {
  if (frontmatter(text) === 'unclosed') return [];
  const headings = inAnyLanguage((x) => x.mediaDays);
  if (text.split(/\r?\n/).some((l) => headings.includes(l.trim()))) return [];
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const body = text.replace(/\s*$/, '');
  return [{ at: body.length, text: eol + projectDaysBlock(dailyFolder, t).join(eol) + eol, remove: text.length - body.length }];
}

/** Whether a note is a kit's or one of its entries (by the properties the Kit and Entry templates give them). */
export const isKitNote = (text: string) => readProperty(text, 'type')?.trim().toLowerCase() === 'kit' || readProperty(text, 'kit') !== undefined;

// --- Media notes made before the template's fixed values ----------------------------------------------------------

/**
 * Type values people write, in any language, and the fixed type they are (an index into mediaTypes). Only words that
 * can't mean anything else: a "guide" may be a book or a note about the vault, so it's left for you.
 */
const MEDIA_TYPE_ALIASES: [RegExp, number][] = [
  [/^(books?|livros?|novels?|romances?|poetry|poems?|poesia|comics?|banda desenhada|manga|ebooks?|audiobooks?)$/, 0],
  [/^(films?|filmes?|movies?|cinema)$/, 1],
  [/^(series|série|séries|serie|tv|tv shows?|shows?|tv series|anime|documentary series)$/, 2],
  [/^(games?|jogos?|video ?games?|videojogos?|jogos? de v[íi]deo|board ?games?|jogos? de tabuleiro)$/, 3],
  [/^(rpgs?|ttrpgs?|rpgs? de mesa|tabletop rpgs?|tabletop role-?playing games?|role-?playing games?|jogos? de rpg)$/, 4],
  [/^(music|música|musica|albums?|álbuns|álbum|songs?|canç(ão|ões))$/, 5],
  [/^(podcasts?)$/, 6],
  [/^((musical )?artists?|artistas?|bands?|bandas?|musicians?|singers?)$/, 7],
  [/^(other|outros?|outras?)$/, 8],
];

/** Type words that say more than the type: kept as the note's genre when its type becomes the fixed one. */
const GENRE_WORDS = /^(poetry|poesia|poems?|poemas?|novels?|romances?|comics?|banda desenhada|manga|anime|documentar(y|ies)|document[aá]rios?|audiobooks?|audiolivros?)$/;

/** The same words for the phone app: each type (its place in mediaTypes) and its pattern, for a value in small letters. */
export const mediaTypePatterns = (): [number, string][] => MEDIA_TYPE_ALIASES.map(([re, i]) => [i, re.source]);

/** The fixed type a written type value is, or null when it isn't one we know. */
export function mediaType(value: string, t: Texts): string | null {
  const v = value.trim().replace(/^(["'])(.*)\1$/, '$2').trim().toLowerCase().normalize('NFC');
  if (!v) return null;
  const hit = MEDIA_TYPE_ALIASES.find(([re]) => re.test(v));
  return hit ? t.mediaTypes[hit[1]] : null;
}

/** A day written as dd/mm/yyyy (or with . or -), as YYYY-MM-DD; null if it isn't one, or isn't a real day. */
export function isoDay(value: string): string | null {
  const m = /^\s*["']?(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})["']?\s*$/.exec(value);
  if (!m) return null;
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/**
 * A media note (or the Media template) brought up to the template's values: its type as one of the fixed types, its
 * start and end as YYYY-MM-DD; the template also gets the line that says what each property takes, or its current
 * wording when it has an older one (without games or TTRPGs, say). Each change replaces one value in the properties
 * or that line; nothing else is touched. Types that aren't known are left (see unknownTypes).
 */
export function mediaEdits(text: string, t: Texts, isTemplate = false): Insertion[] {
  const fm = frontmatter(text);
  if (!fm || fm === 'unclosed') return [];
  const k = mediaKeys(t);
  const out: Insertion[] = [];
  const block = text.slice(0, fm.closeStart);
  const value = (key: string) => {
    const m = new RegExp(`^${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:[ \\t]*(.*?)[ \\t]*\\r?$`, 'm').exec(block);
    return m ? { at: m.index + /^[^:]*:[ \t]*/.exec(m[0])![0].length, raw: m[1] } : null;
  };
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const type = value(k.type);
  if (type?.raw) {
    const fixed = mediaType(type.raw, t);
    if (fixed && fixed !== type.raw) out.push({ at: type.at, text: fixed, remove: type.raw.length });
    // "Poetry" says more than book: it stays, as the genre, unless the note has one already.
    const word = type.raw.replace(/^(["'])(.*)\1$/, '$2').trim();
    const genre = value(k.genre);
    if (fixed && GENRE_WORDS.test(word.toLowerCase()) && !genre?.raw) {
      if (genre) out.push({ at: genre.at, text: word.toLowerCase() });
      else {
        const lineEnd = block.indexOf('\n', type.at);
        out.push({ at: lineEnd + 1, text: `${k.genre}: ${word.toLowerCase()}${eol}` });
      }
    }
  }
  for (const key of [k.start, k.end]) {
    const v = value(key);
    const day = v?.raw ? isoDay(v.raw) : null;
    if (v && day) out.push({ at: v.at, text: day, remove: v.raw.length });
  }
  // The values line, in any language and any version of it: a "%% type:" (or "%% tipo:") line.
  const hinted = Object.values(TEXTS).some((x) => text.split(/\r?\n/).some((l) => l.startsWith(`%% ${mediaKeys(x).type}:`)));
  // An older wording of the line, in the vault's language: NotesBook's own (it names the genre too), now out of date.
  const older = new RegExp(`^%% ${k.type.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:.* · ${k.genre}:.*%%\\r?$`, 'm').exec(text);
  if (isTemplate && older && older[0].replace(/\r$/, '') !== t.mediaHint) {
    out.push({ at: older.index, text: t.mediaHint, remove: older[0].replace(/\r$/, '').length });
  }
  if (isTemplate && !hinted) {
    const title = /^# .*$/m.exec(text.slice(fm.closeEnd));
    if (title) {
      const end = fm.closeEnd + title.index + title[0].replace(/\r$/, '').length;
      out.push({ at: end, text: eol + eol + t.mediaHint });
    } else out.push({ at: fm.closeEnd, text: t.mediaHint + eol + eol });
  }
  return out;
}

/** A media note's type value that isn't one of the fixed types and isn't known as one (left for you to set). */
export function unknownMediaType(text: string, t: Texts): string | null {
  const v = readProperty(text, mediaKeys(t).type)?.trim();
  return v && !t.mediaTypes.includes(v) && !mediaType(v, t) ? v : null;
}
