// SPDX-License-Identifier: GPL-3.0-or-later
// The guide beside each settings screen, on a wide window: what the screen does (its line in the settings guide's
// "The screens") and the guides' sections about it, the troubleshooting questions first. All from docs/, so the
// panel says what the Help screen says.

import { renderMarkdown } from './markdown.ts';

/** A guide's section: [doc name, its heading's text as written]. */
type Section = readonly [doc: string, heading: string];

/**
 * Each screen's line in settings.md ("- **Calendars:** ...") and its sections. Screens left out have no panel.
 * Those without a label are the notebook's own (settingsmap.js), and so are the sections of `questions` and `notebook`:
 * without the notebook those guides aren't there, and neither are the sections.
 */
export const SCREEN_GUIDES: Record<string, { label?: string; sections: Section[] }> = {
  settings: { sections: [['screens', 'The settings on the PC'], ['questions', 'What does the dot on Settings mean?'], ['questions', "Something isn't working. Where do I start?"], ['questions', 'What happens if I close the window?']] },
  obsidian: { sections: [['questions', 'How do I connect the notebook to Obsidian?'], ['obsidian', 'Your day'], ['obsidian', 'What you can type'], ['obsidian', 'What to leave alone'], ['obsidian-settings', 'What the notebook does, and what you do'], ['obsidian-settings', 'Community plugins']] },
  look: { sections: [['questions', 'How do I hide a section?'], ['questions', "Can the notebook be my browser's home page?"], ['notebook', 'The page of each section'], ['notebook', 'The sections'], ['questions', 'What can I do on each page?'], ['questions', "Why can't I find a folder among the sections?"]] },
  templates: { sections: [['questions', 'How do I make a template of my own?'], ['questions', 'How do I make new notes start from a template?']] },
  trash: { sections: [['questions', 'How do I get a deleted note back?'], ['notebook', 'The trash']] },
  advanced: { sections: [['questions', "Something isn't working. Where do I start?"], ['questions', 'How do I move to another PC?']] },
  'general/phone': { sections: [['questions', "Why isn't a note on my phone yet?"], ['phone-app', 'How the vault reaches the phone']] },
  'general/backup': { sections: [['questions', 'How do I keep a backup of my notes?'], ['settings', 'A backup of the vault']] },
  'general/move': { sections: [['questions', 'How do I move to another PC?'], ['settings', 'Moving to another PC']] },
  welcome: {
    label: 'Getting started',
    sections: [
      ['getting-started', '3. Getting started'],
      ['troubleshooting', 'Google refuses to sign in a new account ("Access blocked")'],
    ],
  },
  today: { label: 'Today', sections: [['how-it-works', 'The agenda'], ['how-it-works', 'What a refresh does']] },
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
    label: 'Google',
    sections: [
      ['questions', 'How do I add a Google account?'],
      ['troubleshooting', 'Google refuses to sign in a new account ("Access blocked")'],
      ['troubleshooting', 'Every week an account must sign in again'],
      ['troubleshooting', 'Every account must sign in again after going back to an older version'],
    ],
  },
  calendars: {
    label: 'Calendars',
    sections: [
      ['questions', "Why don't I see a calendar?"],
      ['how-it-works', 'Calendar events create notes'],
      ['troubleshooting', "The settings page doesn't list my calendars"],
    ],
  },
  tasks: {
    label: 'Tasks',
    sections: [
      ['questions', "Why don't I see my tasks?"],
      ['questions', 'When does a task I ticked reach Google?'],
      ['questions', 'How do I make a new task?'],
      ['questions', 'How do I make an issue?'],
      ['questions', "Why don't I see an issue in my agenda?"],
      ['how-it-works', 'Two-way task sync'],
      ['troubleshooting', "An account's tasks aren't in the agenda"],
      ['troubleshooting', "My Linear issues aren't in the agenda"],
    ],
  },
  linear: {
    label: 'Linear',
    sections: [
      ['questions', 'How do I connect Linear?'],
      ['linear', 'Connecting'],
      ['linear', 'A note for each issue, and a board'],
      ['troubleshooting', "My Linear issues aren't in the agenda"],
    ],
  },
  structure: {
    label: 'Folders and notes',
    sections: [
      ['vault-roles-and-habits', 'Vault roles'],
      ['how-it-works', 'The weekly review'],
      ['how-it-works', 'The monthly and yearly reviews'],
      ['how-it-works', 'Media'],
      ['linear', 'A note for each issue, and a board'],
    ],
  },
  habits: { label: 'Habits', sections: [['questions', 'How do I add a habit?'], ['questions', 'Where do I see how a habit has been going?'], ['questions', 'How do I keep a rune or a tarot card each day?'], ['vault-roles-and-habits', 'Habits']] },
  apps: { label: 'Media apps', sections: [['how-it-works', 'Media']] },
  notifications: {
    label: 'Notifications',
    sections: [
      ['questions', 'How do I get fewer notifications?'],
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
      ['questions', 'How do I put NotesBook on my phone?'],
      ['phone-app', 'Installing the app'],
      ['phone-app', 'Setting up the app'],
      ['screens', 'The settings on the phone'],
      ['using-the-phone', 'The permissions, and why'],
      ['troubleshooting', "The phone app's files haven't reached the PC"],
      ['troubleshooting', "The phone app doesn't sync in the background"],
      ['troubleshooting', 'Conflict copies'],
      ['troubleshooting', "When notes reach the phone, and the phone's files reach the PC"],
    ],
  },
  log: { label: 'Log', sections: [['settings', 'The log']] },
};

const lines = (md: string) => md.replace(/\r\n?/g, '\n').split('\n');

/** A guide's headings: each one's line, level and text. What looks like one inside a code block isn't. */
export function mdHeadings(md: string): { line: number; level: number; text: string }[] {
  const out: { line: number; level: number; text: string }[] = [];
  let fence = '';
  lines(md).forEach((l, line) => {
    const f = /^\s*(`{3,})/.exec(l)?.[1];
    if (fence) {
      if (f?.startsWith(fence)) fence = '';
    } else if (f) fence = f;
    else {
      const h = /^(#{1,6})\s+(.*)$/.exec(l);
      if (h) out.push({ line, level: h[1].length, text: h[2].trim() });
    }
  });
  return out;
}

/** A section of a guide: from its heading (without it) to the next heading of the same level or above. */
export function mdSection(md: string, heading: string): string | null {
  const all = mdHeadings(md);
  const h = all.find((x) => x.text === heading);
  if (!h) return null;
  const next = all.find((x) => x.line > h.line && x.level <= h.level);
  return lines(md).slice(h.line + 1, next?.line).join('\n').trim();
}

/**
 * A heading of a guide, as its translation has it: the one in the same place. Null when the two don't have the same
 * headings (the test in screenGuides.test.ts sees that they do).
 */
export function headingIn(md: string, heading: string, translated: string): string | null {
  const [from, to] = [mdHeadings(md), mdHeadings(translated)];
  return from.length === to.length ? (to[from.findIndex((h) => h.text === heading)]?.text ?? null) : null;
}

/** The screens the settings guide lists under `heading`, by label, in order. */
export const screenLabels = (settingsMd: string, heading = 'The screens') =>
  [...(mdSection(settingsMd, heading) ?? '').matchAll(/^- \*\*([^*]+):\*\*/gm)].map((m) => m[1]);

/** A screen's line in the settings guide's list of screens, without its label, as its own markdown. */
export function screenLine(settingsMd: string, label: string, heading = 'The screens'): string | null {
  const list = mdSection(settingsMd, heading);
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

type Docs = Map<string, { md: string; title: string }>;

/**
 * Each screen's guide, from the docs (name → markdown, title). Sections a doc doesn't have are left out.
 * `shown` is the same docs in another language: what they don't have shows in English.
 */
export function screenGuides(docs: Docs, shown: Docs = docs): Record<string, ScreenGuide> {
  const settings = docs.get('settings')?.md ?? '';
  const settingsShown = shown.get('settings')?.md ?? settings;
  const listHeading = headingIn(settings, 'The screens', settingsShown);
  const labels = screenLabels(settings);
  const labelsShown = listHeading === null ? [] : screenLabels(settingsShown, listHeading);
  const out: Record<string, ScreenGuide> = {};
  for (const [screen, g] of Object.entries(SCREEN_GUIDES)) {
    const label = g.label && labels.length === labelsShown.length ? labelsShown[labels.indexOf(g.label)] : undefined;
    const about = (label && screenLine(settingsShown, label, listHeading!)) ?? (g.label ? screenLine(settings, g.label) : null);
    const sections: ScreenGuide['sections'] = [];
    for (const [doc, heading] of g.sections) {
      const en = docs.get(doc);
      if (!en) continue;
      const other = shown.get(doc) ?? en;
      const there = headingIn(en.md, heading, other.md);
      const [d, title] = there === null ? [en, heading] : [other, there];
      const body = mdSection(d.md, title);
      if (body) sections.push({ doc, docTitle: d.title, titleHtml: renderMarkdown(title).replace(/^<p>|<\/p>$/g, ''), html: renderMarkdown(body) });
    }
    out[screen] = { about: about === null ? null : renderMarkdown(about), sections };
  }
  return out;
}
