// SPDX-License-Identifier: GPL-3.0-or-later
// An issue's description and comments, in its note (linearNotes.ts makes the notes). Three parts, added once at the end:
//
//   ## Description    Linear's; a change made here goes to Linear, once the note has been left alone for a minute
//   ## Comments       Linear's, only to read
//   ## New comment    what's written here goes to Linear when its box is ticked, and never before: others will read it
//
// A description changed on both sides stays as it is in Linear, and the note's own is kept below it. One that was emptied
// is put back: it's taken off in Linear. A part taken out of the note isn't put back.

import { createHash, randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { inlineText } from './agenda.ts';
import { localDate } from './dates.ts';
import { texts } from './i18n.ts';
import { LinearAuthError, type LinearComment, LinearError, type LinearTexts } from './linear.ts';
import { issueNotes, tidy } from './linearNotes.ts';
import type { State } from './state.ts';
import type { LinearRun, RefreshContext } from './sync.ts';
import { vaultFile } from './vault/roles.ts';
import { findSection, replaceSection } from './vault/sections.ts';

type Ctx = Pick<RefreshContext, 'config' | 'io' | 'log' | 'state' | 'now' | 'linear' | 'saveState'>;
type Entry = NonNullable<State['linear']>['notes'][string];

const ABOUT = 'linear-description';
const SAID = 'linear-comments';
const NEW = 'linear-new';
const STILL = 60_000;
const SEND = /^\s*[-*+] \[([ xX])\] (?:Send to Linear|Enviar para o Linear)\s*$/;

const hash = (s: string) => createHash('sha1').update(s).digest('hex').slice(0, 16);

// What others write in Linear must not run or hide anything in Obsidian: an aside (%%), a template (<%), an inline query
// (`= and `$=) are cut by a sign without width, and code in a language a plugin could run is only shown. All of it is
// taken off again on the way back.
const CUT = '\u200B';
const LANGUAGES = new Set('text txt plain plaintext markdown md bash sh shell zsh console powershell ps1 bat cmd js javascript jsx ts typescript tsx json jsonc yaml yml toml ini xml html css scss less sql graphql python py ruby rb go rust rs java kotlin kt swift c cpp c++ csharp cs php perl lua r scala dart elixir haskell diff patch dockerfile docker makefile nginx http csv regex log vue svelte mermaid'.split(' '));
const FENCE = /^((?:[ \t]|>|[-*+][ \t]|\d+[.)][ \t])*)(`{3,}|~{3,})[ \t]*([^\s`]+)([^\n`]*)$/gm;

export const toNote = (s: string): string => s.replace(/\r\n?/g, '\n').trimEnd()
  .replace(FENCE, (all, before: string, fence: string, lang: string, rest: string) => (LANGUAGES.has(lang.toLowerCase()) ? all : `${before}${fence}text ${lang}${rest}`))
  .replace(/%(?=%)/g, `%${CUT}`).replace(/<(?=%)/g, `<${CUT}`).replace(/`(?=\$?=)/g, `\`${CUT}`);
export const fromNote = (s: string): string => s
  .replaceAll(`%${CUT}`, '%').replaceAll(`<${CUT}%`, '<%').replace(/`\u200B(?=\$?=)/g, '`')
  .replace(/^((?:[ \t]|>|[-*+][ \t]|\d+[.)][ \t])*)(`{3,}|~{3,})text ([^\s`]+)([^\n`]*)$/gm, (all, before: string, fence: string, lang: string, rest: string) => (LANGUAGES.has(lang.toLowerCase()) ? all : `${before}${fence}${lang}${rest}`));

const linesOf = (s: string) => (s ? s.split('\n') : []);
/** The description's lines: an empty one has a line to write on, between the markers that the notebook doesn't show. */
const aboutLines = (s: string) => (s ? s.split('\n') : ['']);
const partIn = (text: string, name: string): string | null => findSection(text, name)?.lines.join('\n').trimEnd() ?? null;

/** The comment being written, and whether its box is ticked. */
export function newComment(text: string): { body: string; ticked: boolean } | null {
  const lines = findSection(text, NEW)?.lines;
  if (!lines) return null;
  const at = lines.findLastIndex((l) => SEND.test(l));
  return { body: lines.filter((_, i) => i !== at).join('\n').trim(), ticked: at >= 0 && SEND.exec(lines[at])![1] !== ' ' };
}

/** The comments as they are read: each thread together, its answers set in. */
export function commentLines(comments: LinearComment[], more: boolean, t: ReturnType<typeof texts>): string[] {
  if (!comments.length) return [`*${t.linearNoComments}*`];
  const byTime = comments.toSorted((a, b) => a.at.localeCompare(b.at));
  const ids = new Set(byTime.map((c) => c.id));
  const one = (c: LinearComment) => {
    const at = new Date(c.at);
    const time = `${localDate(at)} ${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;
    const quoted = c.quoted.replace(/\s+/g, ' ').trim();
    return [`**${inlineText(c.who || '?')}** · ${time}${c.resolved ? ` · ${t.linearResolved}` : ''}`, '', ...(quoted ? [`*“${inlineText(quoted)}”*`, ''] : []), ...linesOf(toNote(c.body))];
  };
  const out = more ? [`*${t.linearOlder}*`] : [];
  for (const c of byTime.filter((x) => !x.reply || !ids.has(x.reply))) {
    if (out.length) out.push('');
    out.push(...one(c));
    for (const r of byTime.filter((x) => x.reply === c.id)) out.push('', ...one(r).map((l) => `> ${l}`.trimEnd()));
  }
  return out;
}

/**
 * Both ways, for the issues that have a note. `first`: only those whose note was just made, so it has its texts at once.
 */
export async function syncIssueTexts(ctx: Ctx, linear: LinearRun, warnings: string[], first = false): Promise<void> {
  const { config, io, log, state } = ctx;
  const folder = tidy(config.vault.linearFolder);
  const kept = state.linear;
  if (!folder || !ctx.linear || kept?.folder !== folder || linear.refused || linear.unreadable || io.dryRun) return;
  const notes = await issueNotes(ctx, folder);
  const ones: { id: string; entry: Entry; note: { rel: string; text: string } }[] = [];
  for (const [id, entry] of Object.entries(kept.notes)) {
    const note = notes.get(entry.issue);
    if (!note || (first && entry.texts)) continue;
    // One that's done is only looked at again when something was written in its note.
    const about = partIn(note.text, ABOUT);
    if (entry.closed && (!entry.texts || ((about === null || hash(about) === entry.texts.mine) && !newComment(note.text)?.ticked))) continue;
    ones.push({ id, entry, note });
  }
  if (!ones.length) return;
  /** Something wasn't sent: true when nothing more can be, now. */
  const failed = (e: unknown, issue: string): boolean => {
    log.warn(`Linear, the texts of ${issue}: ${(e as Error).message}`);
    if (e instanceof LinearAuthError) linear.refused = true;
    if (e instanceof LinearError && e.status !== undefined && e.status !== 429 && e.status < 500 && !linear.refused) {
      warnings.push(texts(config.language).linearTextRefused(issue));
      return false;
    }
    linear.unsent.push(issue);
    return true;
  };
  let all: Map<string, LinearTexts>;
  try {
    all = await ctx.linear.texts(ones.map((o) => o.id));
  } catch (e) {
    if (e instanceof LinearAuthError) linear.refused = true;
    log.warn(`Could not read the texts of Linear's issues: ${(e as Error).message}`);
    // What was written waits, and the agenda says so.
    for (const { entry, note } of ones) {
      const about = partIn(note.text, ABOUT);
      if (entry.texts && ((about && hash(about) !== entry.texts.mine) || (newComment(note.text)?.ticked && newComment(note.text)!.body))) linear.unsent.push(entry.issue);
    }
    return;
  }
  for (const { id, entry, note } of ones) {
    const its = all.get(id);
    if (its && (await oneIssue(ctx, id, entry, note, its, warnings, failed))) return;
  }
}

/** True: Linear can't be asked anything more now. */
async function oneIssue(ctx: Ctx, id: string, entry: Entry, note: { rel: string; text: string }, its: LinearTexts, warnings: string[], failed: (e: unknown, issue: string) => boolean): Promise<boolean> {
  const { config, io, log } = ctx;
  const t = texts(config.language);
  const file = vaultFile(config.vaultPath, note.rel);
  const said = entry.texts;
  let next = note.text;
  const put = (name: string, lines: string[]) => { next = replaceSection(next, name, lines) ?? next; };
  let theirs = toNote(its.description);
  const known: NonNullable<Entry['texts']> = { ...said, mine: hash(theirs), theirs: hash(theirs) };
  delete known.seen;
  /** What's remembered when the note can't be written: what it says now. */
  let unwritten: Entry['texts'] = said;
  let stop = false;

  const about = partIn(note.text, ABOUT);
  if (about === null) {
    if (!said && !note.text.includes(`vault-sync:start ${ABOUT}`)) {
      const eol = note.text.includes('\r\n') ? '\r\n' : '\n';
      const part = (title: string, name: string, lines: string[]) => [`## ${title}`, `%% vault-sync:start ${name} %%`, ...lines, `%% vault-sync:end ${name} %%`, ''];
      next = `${note.text.trimEnd()}${eol}${eol}${[
        ...part(t.linearDescription, ABOUT, aboutLines(theirs)), ...part(t.linearComments, SAID, []), ...part(t.linearNewComment, NEW, ['', `- [ ] ${t.linearSend}`]),
      ].join(eol)}`;
    }
  } else if (hash(about) !== (said?.mine ?? hash(theirs)) && about !== theirs) {
    const now = hash(about);
    if (about) {
      // Someone may still be writing it.
      const at = (await fs.stat(file).catch(() => null))?.mtimeMs ?? Date.now();
      if (said && said.seen !== now && Date.now() - at < STILL) {
        entry.texts = { ...said, seen: now };
        return false;
      }
      if (said && said.theirs === hash(theirs)) {
        try {
          theirs = toNote(await ctx.linear!.describe(id, fromNote(about)));
          log.info(`Linear: ${entry.issue}, description changed from its note`);
          known.mine = known.theirs = hash(theirs);
          // Linear may write the same in its own way.
          unwritten = { ...said, mine: now, theirs: known.theirs };
        } catch (e) {
          stop = failed(e, entry.issue);
          theirs = about;
          known.mine = said.mine;
          known.theirs = said.theirs;
        }
      } else {
        warnings.push(t.linearBoth(entry.issue));
        const end = `%% vault-sync:end ${ABOUT} %%`;
        const eol = findSection(next, ABOUT)!.eol;
        next = next.replace(end, () => [end, '', `> [!warning] ${t.linearYours}`, ...about.split('\n').map((l) => `> ${l}`.trimEnd())].join(eol));
      }
    }
    put(ABOUT, aboutLines(theirs));
  } else put(ABOUT, aboutLines(theirs));

  let comments = its.comments;
  const mine = newComment(note.text);
  if (mine?.ticked && !stop) {
    const what = hash(mine.body);
    let clear = false;
    let waits = false;
    if (said?.comment?.sent) clear = said.comment.said === what;
    else if (mine.body) {
      const comment = said?.comment?.said === what ? said.comment : { id: randomUUID(), said: what };
      // Kept before Linear is asked, for when its answer is lost.
      entry.texts = { ...(said ?? known), comment };
      await ctx.saveState?.();
      try {
        const made = await ctx.linear!.comment({ id: comment.id, issueId: id, body: fromNote(mine.body) });
        log.info(`Linear: commented on ${entry.issue}, from its note`);
        comments = [...comments.filter((c) => c.id !== made.id), made];
        unwritten = { ...(unwritten ?? known), comment: { ...comment, sent: true } };
        clear = true;
      } catch (e) {
        stop = failed(e, entry.issue);
        waits = true;
        known.comment = comment;
        unwritten = { ...(unwritten ?? known), comment };
      }
    }
    if (!waits) {
      delete known.comment;
      // Sent before, and written on since: that stays, for another tick.
      put(NEW, clear ? ['', `- [ ] ${t.linearSend}`] : [...linesOf(mine.body), '', `- [ ] ${t.linearSend}`]);
    }
  } else if (!mine?.ticked) delete known.comment;
  put(SAID, commentLines(comments, its.more, t));

  if (next === note.text || (await io.update(file, note.text, next, "the issue's texts"))) entry.texts = known;
  else if (unwritten) entry.texts = unwritten;
  return stop;
}
