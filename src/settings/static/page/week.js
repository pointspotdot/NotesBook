// SPDX-License-Identifier: GPL-3.0-or-later
// What a week's review says (review.ts writes it), for its page in the notebook. The server reads it with this too, and
// the phone app the same way (Weeks.kt): both are tested on test/fixtures/week-review.json. Nothing here changes a note.

const NAME = /^(\d{4})-W(\d{2})(?!\d)/;
const SECTION = /^%% vault-sync:start review %%[ \t]*\n([^]*?)^%% vault-sync:end review %%[ \t]*(?:\n|$)/m;
const HEAD = /^---\n[^]*?\n---[ \t]*(?:\n|$)/;

/** The week a review's name says: its number, its Monday and its Sunday. Null for another note. */
export function weekOf(name) {
  const m = NAME.exec(name);
  const [year, n] = m ? [Number(m[1]), Number(m[2])] : [0, 0];
  if (n < 1 || n > 53) return null;
  // The first week of a year is the one with 4 January.
  const fourth = Date.UTC(year, 0, 4);
  const monday = fourth - ((new Date(fourth).getUTCDay() + 6) % 7) * 86_400_000 + (n - 1) * 7 * 86_400_000;
  const day = (i) => new Date(monday + i * 86_400_000).toISOString().slice(0, 10);
  return { n, from: day(0), to: day(6) };
}

const TOKEN = /\\(.)|!?\[\[([^\]|\\]+)(?:\\?\|([^\]]*))?\]\]|\[((?:\\.|[^\]\\])*)\]\([^)]*\)|\*\*|\*|==|~~|`|[^\\![*=~`]+|[^]/g;
/** A line as pieces, { text } or, for a link, { text, note }: without what Markdown writes around them. */
export function pieces(line) {
  const out = [];
  const put = (text, note) => {
    if (!text) return;
    if (!note && out.length && !out.at(-1).note) out.at(-1).text += text;
    else out.push(note ? { text, note } : { text });
  };
  for (const [all, escaped, note, name, label] of line.matchAll(TOKEN)) {
    if (escaped !== undefined) put(escaped);
    else if (note !== undefined) put(plain(name ?? note.split('/').at(-1)), note.trim());
    else if (label !== undefined) put(plain(label));
    else if (!/^(?:\*\*?|==|~~|`)$/.test(all)) put(all);
  }
  return out;
}
const plain = (s) => s.replace(/\\(.)/g, '$1');
const words = (line) => pieces(line).map((p) => p.text).join('').trim();
/** A table row's cells: a "|" of a link in it is escaped. */
const cells = (row) => row.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map((c) => c.trim());
const link = (line) => {
  const p = pieces(line).find((x) => x.note);
  return p ? { name: p.text.trim(), note: p.note } : { name: words(line) };
};
const count = (mark, sign) => (mark.startsWith(sign) ? Number(mark.slice(sign.length).trim() || 1) : 0);

function dayIn(cell) {
  const [first, ...marks] = cell.split('<br>').map((s) => s.trim());
  const { note } = link(first);
  return {
    ...(note ? { note } : {}),
    events: Math.max(0, ...marks.map((m) => count(m, '📅'))), tasks: Math.max(0, ...marks.map((m) => count(m, '✅'))), making: marks.includes('🔨'),
  };
}

function cardIn(cell) {
  const lines = cell.split('<br>').map((s) => s.trim());
  const at = Math.max(0, lines.findIndex((l) => l.startsWith('**')));
  const top = at > 0 ? lines[0] : '';
  return { ...link(lines[at]), ...(top === '🧶' ? { made: true } : {}), says: lines.slice(at + 1).join(' · ') };
}

/** One of a stalled project's lines, into what is known of it. */
function projectLine(p, line) {
  const box = /^\[(.)\] (.+)$/.exec(line);
  if (box) {
    if (box[1] === ' ') return;
    const action = /^(pause|pausar)$/i.test(box[2]) ? 'pause' : /^(finish|terminar)$/i.test(box[2]) ? 'finish' : null;
    if (action) p.asked = action;
    else p.did = words(box[2]);
    return;
  }
  const field = /^(?:update|atualiza[çc][ãa]o):\s*(.*)$/i.exec(line);
  if (field) {
    if (field[1]) Object.assign(p, { asked: 'update', update: words(field[1]) });
    return;
  }
  const said = /^\*([^*]+):\* (.*)$/.exec(line);
  if (!said) return;
  if (/^(?:updated|atualizado) · /i.test(said[1])) p.did = `${said[1]}: ${words(said[2])}`;
  else p.about.push({ name: said[1], text: words(said[2]) });
}

const PARTS = { calendar: 'week', 'success|issues': 'issues', 'todo|clear': 'clear', 'calendar|next': 'next', 'tip|habits': 'habits', 'quote|progress': 'cards' };

/**
 * The review's parts; null when there is no review as this page knows it: another note, or one of the first ones, which
 * were plain lists. `name`: the note's.
 */
export function weekIn(text, name) {
  const week = weekOf(name);
  const section = week && SECTION.exec(text.replace(/\r\n/g, '\n'))?.[1];
  if (!section?.trim() || /^### 📥/m.test(section)) return null;
  const out = { ...week, numbers: [], days: [], issues: [], clears: false, inboxes: [], overdue: [], next: null, stalled: [], habits: [], cards: [] };
  const dates = Array.from({ length: 7 }, (_, i) => new Date(Date.parse(`${week.from}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10));
  let part = '';
  let rows = [];
  const table = () => {
    // Under the heading and the line below it.
    const its = rows.length > 2 ? cells(rows[2]) : [];
    if (part === 'week' && its.length === 7) out.days = its.map((c, i) => ({ date: dates[i], ...dayIn(c) }));
    if (part === 'cards') out.cards = its.filter(Boolean).map(cardIn);
    rows = [];
  };
  for (const raw of section.split('\n')) {
    const called = /^> \[!([^\]]+)\]/.exec(raw)?.[1];
    if (called || raw.startsWith('### ')) {
      table();
      part = called ? PARTS[called] ?? '' : 'stalled';
      if (part === 'clear') out.clears = true;
      if (part === 'next') out.next = [];
      continue;
    }
    if (part === 'stalled') {
      const its = /^[-*] (\[\[.+?\]\]) · (.*)$/.exec(raw);
      if (its) out.stalled.push({ ...link(its[1]), says: words(its[2]), about: [] });
      else if (/^\s+[-*] /.test(raw) && out.stalled.length) projectLine(out.stalled.at(-1), raw.trim().slice(2).trim());
      continue;
    }
    const line = raw.replace(/^> ?/, '').trim();
    if (!line || !raw.startsWith('>')) continue;
    if (line.startsWith('|')) {
      rows.push(line);
      continue;
    }
    const item = line.startsWith('- ') ? line.slice(2) : null;
    if (part === 'week' && !line.startsWith('*')) out.numbers = line.split(' · ').map(words);
    else if (part === 'issues' && item) {
      const issue = /^\[((?:\\.|[^\]\\])+)\]\((https:\/\/linear\.app\/[^)\s]+)\) (.*) · (.+)$/.exec(item);
      if (issue) out.issues.push({ issue: plain(issue[1]), url: issue[2], title: words(issue[3]), day: issue[4].trim() });
    } else if (part === 'clear' && item) {
      const box = /^\[((?:\\.|[^\]\\])*)\]\(([^)]*)\) · \D*(\d+)/.exec(item);
      const task = /^⏰ (.*) · \*(.*)\* · (.+)$/.exec(item);
      if (box) out.inboxes.push({ name: plain(box[1]), count: Number(box[3]) });
      else if (task) out.overdue.push({ title: words(task[1]), list: words(task[2]), due: task[3].trim() });
      else out.unread = words(item.replace(/^⏰ /, ''));
    } else if (part === 'next' && item) {
      const day = /^\*\*(.+?)\*\* · (.*)$/.exec(item);
      out.next.push(day ? { day: day[1], says: pieces(day[2]) } : { says: pieces(item) });
    } else if (part === 'habits' && item) {
      const h = /^(.*?)(?: `([^`]*)`)? (\d+)\/(\d+)(?: · (.*))?$/.exec(item);
      if (h) out.habits.push({ name: words(h[1]), strip: h[2] ?? '', done: Number(h[3]), of: Number(h[4]), more: h[5] ?? '' });
    }
  }
  table();
  return out;
}

/** The note's parts, for a LiveNote: the review is kept as it is, and what follows it is the person's. */
export function weekParts(text) {
  const m = SECTION.exec(text);
  const end = m ? m.index + m[0].length : 0;
  const at = m ? end + /^\n*/.exec(text.slice(end))[0].length : 0;
  return { before: text.slice(0, at), yaml: null, between: '', body: text.slice(at) };
}

/** Whether something was written above the review, which its page doesn't show. */
export function aboveWeek(text) {
  const own = text.slice(0, SECTION.exec(text)?.index ?? 0).replace(HEAD, '').replace(/%%[^]*?%%/g, '');
  return own.split('\n').some((l) => l.trim() && !/^\s*#{1,6}\s/.test(l));
}
