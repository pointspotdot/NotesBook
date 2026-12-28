// SPDX-License-Identifier: GPL-3.0-or-later
// The notes that link to one, each with the line that does. Only what people write counts: the parts NotesBook keeps
// filled in link to most of the vault, and so do the templates, Home and the phone app's files. The phone finds the
// links in a note's text the same way (log/LinksHere.kt; test/fixtures/links-here.json is for both).

import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { Config } from './config.ts';
import { type NoteItem, filesIn, item, newestFirst, present } from './notebook.ts';
import { VaultFiles } from './noteLinks.ts';
import { phoneFiles } from './vault/roles.ts';

/** A link as written, and the words around it: none when it's a property, or has its line to itself. */
export interface Written {
  link: string;
  says: string;
}
export interface LinkHere extends NoteItem {
  folder: string;
  says: string;
}

const LONG = 140;
const LINKS = /\[\[([^[\]|#^\n\\]+)[^[\]\n]*\]\]|\]\((<[^>\n]+>|(?:[^\s()<>]|\([^\s()]*\))+)/g;
const nameOf = (link: string) => link.split('/').at(-1)!.replace(/\.md$/i, '');

/** A line as it reads, without the signs. */
const plain = (line: string) => line
  .replace(/%%.*?%%/g, '')
  .replace(/^[\s>]*(?:#{1,6}\s+|(?:[-*+]|\d+[.)])\s+(?:\[.\]\s+)?)?/, '')
  .replace(/!?\[\[([^[\]|]+)(?:\|([^[\]]*))?\]\]/g, (_, link: string, as?: string) => as || nameOf(link.split('#')[0].replace(/\\$/, '')))
  .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
  .replace(/\*\*|__|==|~~|`/g, '')
  .replace(/(^|[\s(])([*_])(\S(?:.*?\S)?)\2(?=$|[\s.,;:!?)])/g, '$1$3')
  .replace(/\s+/g, ' ')
  .trim();

/** The words near the link, when the line is a long one. */
function near(text: string, name: string): string {
  if (text.length <= LONG) return text;
  const from = Math.max(0, Math.min(text.indexOf(name) - 50, text.length - LONG));
  return `${from > 0 ? '…' : ''}${text.slice(from, from + LONG).trim()}${from + LONG < text.length ? '…' : ''}`;
}

/** The links a person wrote in a note, once each, with the first line that has it. */
export function writtenLinks(text: string): Written[] {
  const found = new Map<string, string>();
  const lines = text.replace(/\r/g, '').split('\n');
  const top = lines[0] === '---' ? lines.indexOf('---', 1) : -1;
  let fence = '';
  let made = false;
  lines.forEach((line, i) => {
    if (i > top) {
      const mark = /^[\s>]*(`{3,}|~{3,})/.exec(line)?.[1];
      if (mark && (!fence || mark.startsWith(fence))) {
        fence = fence ? '' : mark;
        return;
      }
      if (/^%% vault-sync:start .+ %%\s*$/.test(line)) made = true;
      else if (/^%% vault-sync:end .+ %%\s*$/.test(line)) made = false;
      if (fence || made) return;
    }
    for (const m of line.replace(/`[^`]*`/g, '').matchAll(LINKS)) {
      let link = m[1] ?? m[2].replace(/^<|>$/g, '').split('#')[0];
      if (m[2]) {
        if (!link || /^[a-z][a-z\d+.-]*:/i.test(link)) continue;
        try {
          link = decodeURIComponent(link);
        } catch { /* as it is */ }
      }
      link = link.trim();
      const says = i > top ? plain(line) : '';
      if (!found.get(link)) found.set(link, says === nameOf(link) ? '' : near(says, nameOf(link)));
    }
  });
  return [...found].map(([link, says]) => ({ link, says }));
}

const key = (p: string) => p.normalize('NFC').toLowerCase();

/** The notes that link to this one, the last changed first. */
export async function linksHere(c: Config, note: string): Promise<LinkHere[]> {
  const files: string[] = [];
  for await (const f of filesIn(c.vaultPath, '')) files.push(f);
  const vault = new VaultFiles(files);
  const name = key(nameOf(note));
  const { vault: v } = c;
  const apart = [v.templatesFolder, v.phone.folder].map((f) => key(f.replace(/\\/g, '/').replace(/^\/+|\/+$/g, ''))).filter(Boolean);
  const written = phoneFiles(v);
  const of = files.filter((f) => /\.md$/i.test(f) && f !== note && key(f) !== key(v.homeNote.replace(/\\/g, '/')) && !apart.some((d) => key(f).startsWith(`${d}/`)) && !written.some((p) => p.test(f.normalize('NFC'))));
  const all = await Promise.all(of.map(async (f): Promise<LinkHere | null> => {
    const text = await fs.readFile(path.join(c.vaultPath, f), 'utf8').catch(() => '');
    // Looked up among the files only when the name is the same.
    const its = writtenLinks(text).filter((l) => key(nameOf(l.link)) === name && vault.find(l.link, f) === note);
    const n = its.length ? await item(c.vaultPath, f) : null;
    return n && { ...n, folder: f.includes('/') ? f.split('/')[0] : '', says: its.find((l) => l.says)?.says ?? '' };
  }));
  return all.filter(present).sort(newestFirst);
}
