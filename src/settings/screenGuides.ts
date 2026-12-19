// SPDX-License-Identifier: GPL-3.0-or-later
// The guide beside each settings screen, on a wide window: what the screen does (its line in the settings guide's
// "The screens") and the guides' sections about it, the troubleshooting questions first. All from docs/, so the
// panel says what the Help screen says.

import { renderMarkdown } from './markdown.ts';

/** A guide's section: [doc name, its heading's text as written]. */
type Section = readonly [doc: string, heading: string];

/** Each screen's line in settings.md ("- **Calendars:** ...") and its sections. Screens left out have no panel. */
export const SCREEN_GUIDES: Record<string, { label: string; sections: Section[] }> = {
  welcome: {
    label: 'Getting started',
    sections: [
      ['getting-started', '3. Getting started'],
      ['troubleshooting', 'Google refuses to sign in a new account ("Access blocked")'],
    ],
  },
  overview: {
    label: 'Overview',
    sections: [
      ['troubleshooting', 'The tray icon is amber'],
      ['troubleshooting', 'The tray icon is red and says "not answering"'],
      ['troubleshooting', "NotesBook isn't running (no tray icon)"],
      ['settings', 'Updates'],
    ],
  },
  accounts: {
    label: 'Accounts',
    sections: [
      ['troubleshooting', 'Google refuses to sign in a new account ("Access blocked")'],
      ['troubleshooting', 'Every week an account must sign in again'],
      ['troubleshooting', 'Every account must sign in again after going back to an older version'],
    ],
  },
  calendars: {
    label: 'Calendars',
    sections: [
      ['how-it-works', 'Calendar events create notes'],
      ['troubleshooting', "The settings page doesn't list my calendars"],
    ],
  },
  tasks: {
    label: 'Tasks',
    sections: [
      ['how-it-works', 'Two-way task sync'],
      ['troubleshooting', "An account's tasks aren't in the agenda"],
    ],
  },
  structure: {
    label: 'Vault structure',
    sections: [
      ['vault-roles-and-habits', 'Vault roles'],
      ['how-it-works', 'The weekly review'],
      ['how-it-works', 'The monthly and yearly reviews'],
      ['how-it-works', 'Media'],
    ],
  },
  habits: { label: 'Habits', sections: [['vault-roles-and-habits', 'Habits']] },
  apps: { label: 'Apps', sections: [['how-it-works', 'Media']] },
  notifications: {
    label: 'Notifications',
    sections: [
      ['settings', 'The tray icon'],
      ['troubleshooting', 'The tray icon is amber'],
    ],
  },
  general: {
    label: 'General',
    sections: [
      ['phone-app', 'How the vault reaches the phone'],
      ['troubleshooting', 'The settings open in the browser, not in their own window'],
      ['troubleshooting', 'After a `git pull`, nothing changed'],
      ['settings', 'Moving to another PC'],
    ],
  },
  vault: {
    label: 'Vault check',
    sections: [
      ['settings', 'The vault check and Fix'],
      ['obsidian-settings', 'Community plugins'],
      ['obsidian-settings', 'Notes and folders NotesBook needs'],
      ['troubleshooting', 'The phone app says the vault has no NotesBook.json, or no folder'],
    ],
  },
  phone: {
    label: 'Phone',
    sections: [
      ['phone-app', 'Installing the app'],
      ['phone-app', 'Setting up the app'],
      ['troubleshooting', "The phone app's files haven't reached the PC"],
      ['troubleshooting', "The phone app doesn't sync in the background"],
      ['troubleshooting', 'OneDrive conflict copies'],
      ['troubleshooting', "When notes reach the phone, and the phone's files reach the PC"],
    ],
  },
  log: { label: 'Log', sections: [['settings', 'The log']] },
};

const lines = (md: string) => md.replace(/\r\n?/g, '\n').split('\n');

/** A section of a guide: from its heading (without it) to the next heading of the same level or above. */
export function mdSection(md: string, heading: string): string | null {
  const all = lines(md);
  const at = all.findIndex((l) => /^#{1,6}\s/.test(l) && l.replace(/^#+\s+/, '').trim() === heading);
  if (at < 0) return null;
  const level = /^#+/.exec(all[at])![0].length;
  let end = at + 1;
  while (end < all.length && !(/^#{1,6}\s/.test(all[end]) && /^#+/.exec(all[end])![0].length <= level)) end++;
  return all.slice(at + 1, end).join('\n').trim();
}

/** A screen's line in the settings guide's list of screens, without its label, as its own markdown. */
export function screenLine(settingsMd: string, label: string): string | null {
  const list = mdSection(settingsMd, 'The screens');
  if (list === null) return null;
  const all = lines(list);
  const prefix = `- **${label}:**`;
  const at = all.findIndex((l) => l.startsWith(prefix));
  if (at < 0) return null;
  // It reads as a sentence of its own: "Every calendar of each account...".
  const first = all[at].slice(prefix.length).trim();
  const out = [first.charAt(0).toUpperCase() + first.slice(1)];
  // Its continuation: the lines indented under it, and blank lines between them.
  for (const l of all.slice(at + 1)) {
    if (l.trim() && !/^\s/.test(l)) break;
    out.push(l.replace(/^ {2}/, ''));
  }
  return out.join('\n').trim();
}

export interface ScreenGuide {
  /** What the screen does, as HTML; null when the settings guide doesn't list it. */
  about: string | null;
  /** titleHtml: the heading, with its inline markdown (`code`) as HTML. */
  sections: { doc: string; docTitle: string; titleHtml: string; html: string }[];
}

/** Each screen's guide, from the docs (name → markdown, title). Sections a doc doesn't have are left out. */
export function screenGuides(docs: Map<string, { md: string; title: string }>): Record<string, ScreenGuide> {
  const settings = docs.get('settings')?.md ?? '';
  const out: Record<string, ScreenGuide> = {};
  for (const [screen, g] of Object.entries(SCREEN_GUIDES)) {
    const about = screenLine(settings, g.label);
    const sections: ScreenGuide['sections'] = [];
    for (const [doc, heading] of g.sections) {
      const d = docs.get(doc);
      const body = d ? mdSection(d.md, heading) : null;
      if (d && body) sections.push({ doc, docTitle: d.title, titleHtml: renderMarkdown(heading).replace(/^<p>|<\/p>$/g, ''), html: renderMarkdown(body) });
    }
    out[screen] = { about: about === null ? null : renderMarkdown(about), sections };
  }
  return out;
}
