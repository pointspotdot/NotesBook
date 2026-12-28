// SPDX-License-Identifier: GPL-3.0-or-later
// Who a task or an event is with: "@[[Ana]]" in its line, after its words. It's written by the notebook, by the phone app
// (WhoWith.kt, tested on the same lines) or by hand, and never sent to Google. What repeats keeps its people for every
// time, by the event's series or by the task's list and title; "@1×" says that these are only for this time.

/** `who`: the links as written, "[[Ana]]". `once`: only this time, for what repeats (then `who` can be empty). */
export interface With {
  who: string[];
  once?: true;
}

const TOKEN = String.raw`@(?:\[\[[^\[\]%]+\]\]|1[×x](?![\p{L}\p{N}]))`;
/** What a line has after its words, beside the people: the day, 🔁, the tag, the number, the calendar or list, the end of a strike. */
const AFTER = String.raw`📅\s?\d{4}-\d{2}-\d{2}|🔁|#gtask\/[A-Za-z0-9_-]+|%%t\d+%%|~~|· \*(?:\\.|[^*\\])+\*|· \d[^·🔁@%*#]*`;
const PEOPLE = new RegExp(String.raw`[ \t]*${TOKEN}(?=(?:\s|${TOKEN}|${AFTER})*$)`, 'gu');
/** Where the people go: before all that. */
const REST = new RegExp(String.raw`(?:\s|${AFTER})*$`, 'u');

const key = (link: string) => link.replace(/^\[\[|(?:\|[^\]]*)?\]\]$/g, '').normalize('NFC').toLowerCase();

/** The people of a line, and the line without them. In the middle of its words, "@[[Ana]]" is only a part of them. */
export function splitWith(line: string): { text: string; with?: With } {
  if (!line.includes('@')) return { text: line };
  const said: string[] = [];
  const text = line.replace(PEOPLE, (m) => {
    said.push(m.trim().slice(1));
    return '';
  });
  if (!said.length) return { text: line };
  const links = said.filter((s) => s.startsWith('[['));
  const who = links.filter((l, i) => links.findIndex((x) => key(x) === key(l)) === i);
  return { text, with: { who, ...(links.length < said.length ? { once: true as const } : {}) } };
}

/** As written after a line's words, with a space before; '' for no one. */
export const withText = (w: With | undefined): string => (w ? `${w.who.map((l) => ` @${l}`).join('')}${w.once ? ' @1×' : ''}` : '');

/** The line with these people, after its words, in place of the ones it has; as it was when they are the same. */
export function lineWith(line: string, w: With | undefined): string {
  const now = splitWith(line);
  if (withText(now.with) === withText(w)) return line;
  const eol = now.text.endsWith('\r') ? '\r' : '';
  const text = eol ? now.text.slice(0, -1) : now.text;
  const at = text.length - REST.exec(text)![0].length;
  return text.slice(0, at) + withText(w) + text.slice(at) + eol;
}

/** The people with one more, or without one; undefined when no one is left. */
export function withOne(w: With | undefined, link: string): With {
  return !w ? { who: [link] } : w.who.some((l) => key(l) === key(link)) ? w : { ...w, who: [...w.who, link] };
}
export function withoutOne(w: With | undefined, link: string): With | undefined {
  const who = (w?.who ?? []).filter((l) => key(l) !== key(link));
  return who.length || w?.once ? { who, ...(w?.once ? { once: true } : {}) } : undefined;
}
/** Only for this time, or for every time. */
export const withOnce = (w: With | undefined, once: boolean): With | undefined => (once ? { who: w?.who ?? [], once: true } : w?.who.length ? { who: w.who } : undefined);

/** A link's note and the name it shows. */
export function linkSaid(link: string): { name: string; target: string } {
  const [target, alias] = link.replace(/^\[\[|\]\]$/g, '').split('|');
  return { target: target.split('#')[0], name: (alias ?? target.split('#')[0].split('/').at(-1)!).trim() };
}

// --- What the service remembers ---------------------------------------------------------------------------------

/** `one`: this task or this event. `all`: every time of what repeats; left out for what doesn't. */
export interface WhoKeys {
  one: string;
  all?: string;
}
/** By key: the people, and the last day it was shown, to forget it a long time after. */
export type WhoStore = Record<string, { who: string[]; seen: string }>;

export const taskKeys = (id: string, list: { account: string; listId: string }, title: string, repeats: boolean): WhoKeys => ({
  one: `task:${id}`, ...(repeats ? { all: `titled:${list.account}/${list.listId}|${title}` } : {}),
});
export const eventKeys = (account: string, calendarId: string, e: { id?: string; seriesId?: string }): WhoKeys | undefined =>
  e.id ? { one: `event:${account}/${calendarId}/${e.id}`, ...(e.seriesId ? { all: `series:${account}/${calendarId}/${e.seriesId}` } : {}) } : undefined;

export function whoOf(store: WhoStore, k: WhoKeys, today: string): With | undefined {
  const [one, all] = [store[k.one], k.all ? store[k.all] : undefined];
  if (one) one.seen = today;
  if (all) all.seen = today;
  if (one) return k.all ? { who: one.who, once: true } : { who: one.who };
  return all ? { who: all.who } : undefined;
}

export function keepWho(store: WhoStore, k: WhoKeys, w: With | undefined, today: string): void {
  const put = (at: string, who: string[], empty = false) => {
    if (who.length || empty) store[at] = { who, seen: today };
    else delete store[at];
  };
  if (k.all && w?.once) return put(k.one, w.who, true);
  if (k.all) delete store[k.one];
  put(k.all ?? k.one, w?.who ?? []);
}

/** Forgets what has not been shown for long: an event two months, the rest over a year (something can be once a year). */
export function pruneWho(store: WhoStore, today: string): void {
  const days = (from: string) => (Date.parse(today) - Date.parse(from)) / 86_400_000;
  for (const [k, v] of Object.entries(store)) if (days(v.seen) > (k.startsWith('event:') ? 60 : 400)) delete store[k];
}
