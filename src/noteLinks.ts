// SPDX-License-Identifier: GPL-3.0-or-later
// The links to one note that gets another name or place. A link can name a note by its whole path, by the end of it, or
// by its name alone, as Obsidian does; so each link is looked up among the vault's files as they were before the move,
// and written again only when it wouldn't lead to the same note any more. Doing it again changes nothing.

import path from 'node:path';
import type { Move } from './folderMove.ts';

const key = (p: string) => p.normalize('NFC').toLowerCase();
const base = (p: string) => p.split('/').at(-1)!;
const dirOf = (p: string) => p.split('/').slice(0, -1).join('/');
const noMd = (p: string) => p.replace(/\.md$/i, '');

/** The vault's files, to find the one a link leads to. */
export class VaultFiles {
  private readonly byPath = new Map<string, string>();
  private readonly byName = new Map<string, string[]>();
  constructor(files: string[]) {
    for (const f of files) {
      this.byPath.set(key(f), f);
      const name = key(base(f));
      this.byName.set(name, [...(this.byName.get(name) ?? []), f]);
    }
  }
  /** As Obsidian looks: the whole path; then any file whose path ends so, the ones near the note first, then the shortest. */
  find(link: string, from: string): string | null {
    let want = link.replace(/^\/+/, '');
    if (/^\.\.?\//.test(want)) {
      want = path.posix.normalize(path.posix.join(dirOf(from), want));
      return this.byPath.get(key(`${want}.md`)) ?? this.byPath.get(key(want)) ?? null;
    }
    const near = dirOf(from) ? `${key(dirOf(from))}/` : '';
    for (const end of [key(`${want}.md`), key(want)]) {
      const whole = this.byPath.get(end);
      if (whole) return whole;
      const ends = (this.byName.get(base(end)) ?? []).filter((f) => key(f).endsWith(`/${end}`));
      if (ends.length) return ends.sort((a, b) => Number(key(b).startsWith(near)) - Number(key(a).startsWith(near)) || a.length - b.length)[0];
    }
    return null;
  }
  only(name: string): boolean {
    return (this.byName.get(key(name)) ?? []).length === 1;
  }
  hasFolder(dir: string): boolean {
    return [...this.byPath.keys()].some((f) => f.startsWith(`${key(dir)}/`));
  }
}

const QUERIES = /^([ \t>]*)(`{3,}|~{3,})[ \t]*(?:dataview|dataviewjs|tasks|base|query|heatmap-tracker|tracker|contributionGraph)\b[^\n]*\n[\s\S]*?(?:^[ \t>]*\2|(?![\s\S]))/gim;
const INLINE = /`\$?=[^`\n]+`/g;
const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
const decoded = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

export class NoteLinks {
  private readonly before: VaultFiles;
  private readonly after: VaultFiles;
  private readonly move: Move;
  private readonly alsoFolder: boolean;

  /** `files`: every file of the vault, with the note already in its new place. */
  constructor(files: string[], move: Move) {
    this.move = move;
    this.after = new VaultFiles(files);
    this.before = new VaultFiles(files.map((f) => (f === move.to ? move.from : f)));
    this.alsoFolder = this.after.hasFolder(noMd(move.from));
  }

  /** The link as it has to be now, or null when it's right as it is. `source`: the note it is in, as it is now. */
  private link(link: string, source: string): string | null {
    const { from, to } = this.move;
    const was = this.before.find(link, source === to ? from : source);
    if (!was) return null;
    const now = was === from ? to : was;
    if (this.after.find(link, source) === now) return null;
    // By its name alone only when no other file has it: then there's nothing to mix it up with.
    const short = !link.includes('/') && this.after.only(base(now));
    const next = short ? base(now) : now;
    return /\.md$/i.test(next) && !/\.md$/i.test(link) ? noMd(next) : next;
  }

  private wikilinks(text: string, source: string): string {
    return text.replace(/(\[\[\s*)([^[\]|#^\n\\]+?)(?=\s*(?:\\*\||#|\]\]))/g, (all, open: string, link: string) => {
      const next = this.link(link, source);
      return next === null ? all : open + next;
    });
  }

  /** A note's text with its links put right. */
  text(text: string, source: string): string {
    let t = this.wikilinks(text, source);
    t = t.replace(/(\]\()(<[^>\n]+>|(?:[^\s()<>]|\([^\s()]*\))+)/g, (all, open: string, whole: string) => {
      const angled = whole.startsWith('<');
      const [link, ...rest] = (angled ? whole.slice(1, -1) : whole).split('#');
      if (!link || /^[a-z][a-z\d+.-]*:/i.test(link)) return all;
      const next = this.link(decoded(link), source);
      if (next === null) return all;
      const tail = rest.length ? `#${rest.join('#')}` : '';
      if (angled) return `${open}<${next}${tail}>`;
      // Written the way it was: every letter as an address has it, or only the spaces.
      const as = /%(?!20|28|29)[\da-f]{2}/i.test(link) ? encodeURI(next) : next.replace(/%/g, '%25').replace(/ /g, '%20');
      return `${open}${as.replace(/#/g, '%23').replace(/\(/g, '%28').replace(/\)/g, '%29')}${tail}`;
    });
    t = t.replace(/(obsidian:\/\/[^\s)>"]*?[?&](?:file|path)=)([^&\s)>"']+)/gi, (all, open: string, value: string) => {
      const [link, ...rest] = decoded(value).split('#');
      const next = link && this.link(link, source);
      return next ? `${open}${encodeURIComponent([next, ...rest].join('#')).replace(/\(/g, '%28').replace(/\)/g, '%29')}` : all;
    });
    return t.replace(QUERIES, (q) => this.queries(q)).replace(INLINE, (q) => this.queries(q));
  }

  /** The note's whole path in quotes, or after `path includes`. Its name alone could be any word. */
  queries(text: string): string {
    const { from, to } = this.move;
    if (!from.includes('/')) return text;
    let t = text.replace(new RegExp(`(["'])${escaped(from)}(?=\\1)`, 'giu'), (_, q: string) => q + to);
    t = t.replace(new RegExp(`(\\bincludes?[ \\t]+)${escaped(from)}(?=[ \\t]*$)`, 'gimu'), (_, q: string) => q + to);
    // A folder can have the same name, and then it's the folder that is meant.
    if (!this.alsoFolder) t = t.replace(new RegExp(`(["'])${escaped(noMd(from))}(?=\\1)`, 'giu'), (_, q: string) => q + noMd(to));
    return t;
  }

  /** A canvas: the notes on it, and the links written in its cards. */
  canvas(text: string): string {
    const t = text.replace(/("file"\s*:\s*)("(?:\\.|[^"\\])*")/g, (all, open: string, value: string) => {
      try {
        return key(JSON.parse(value)) === key(this.move.from) ? open + JSON.stringify(this.move.to) : all;
      } catch {
        return all;
      }
    });
    return this.wikilinks(t, '');
  }
}
