// SPDX-License-Identifier: GPL-3.0-or-later
// The recipes' page: a card for each one, a new one from a link, and what is missing sent to a tasks list. A recipe is
// a plain note: its properties, its ingredients and its steps (recipes.js reads them, here and on the page).

import { lookup } from 'node:dns/promises';
import { promises as fs } from 'node:fs';
import { BlockList, isIP } from 'node:net';
import path from 'node:path';
import type { Config } from './config.ts';
import { decodeEntities, slugTitle } from './mediaLink.ts';
import { detailKeys, yaml } from './mediaDetails.ts';
import { texts } from './i18n.ts';
import { type Cover, chapters, newNote, pictures, saveShopping, shoppingList } from './notebook.ts';
import { listAdded, listTasks } from './notebookTasks.ts';
import { textFor } from './notebookTemplates.ts';
import { NoteError } from './noteEditor.ts';
// @ts-expect-error: a page's module, plain JavaScript.
import { KEYS, PARTS, recipeFacts } from './settings/static/page/recipes.js';
import { recipeTemplate } from './recipeTemplate.ts';
import { setOrAddProperties } from './vault/frontmatter.ts';
import { mirrorNote } from './vault/roles.ts';

export interface RecipeItem {
  note: string;
  name: string;
  status?: string;
  dish?: string;
  time?: string;
  serves?: string;
  rating?: number;
  cover?: Cover;
}
export interface RecipeGroup {
  /** A status, a folder, or '' for the ones with neither. */
  name: string;
  items: RecipeItem[];
}
type Facts = Partial<Record<keyof typeof KEYS, string>>;
const factsOf = (text: string): Facts => recipeFacts(text);

/** The favourites first, then the ones to try: what is wanted when there's something to cook. */
const FIRST = [/^(?:fav|prefer)/i, /\btry\b|\bwant\b|experimentar|quero/i];
const rank = (status: string) => (status ? (FIRST.findIndex((re) => re.test(status)) + FIRST.length + 1) % (FIRST.length + 1) : FIRST.length + 1);

/** The section's recipes by their status; by folder when none has one. */
export async function readRecipes(c: Config, folder: string): Promise<{ groups: RecipeGroup[] }> {
  const all = await chapters(c, folder);
  const read = (await Promise.all(all.flatMap((ch) => ch.notes.map(async (n) => ({ ...n, chapter: ch.name, text: await fs.readFile(path.join(c.vaultPath, n.note), 'utf8').catch(() => '') })))));
  const covers = await pictures(c, read);
  const items = read.map((n) => {
    const { status, dish, time, serves, rating } = factsOf(n.text);
    const stars = Math.round(Number(rating?.replace(',', '.')));
    return { chapter: n.chapter, item: { note: n.note, name: n.name, ...(status ? { status } : {}), ...(dish ? { dish } : {}), ...(time ? { time } : {}), ...(serves ? { serves } : {}),
      ...(stars >= 1 && stars <= 5 ? { rating: stars } : {}), ...(covers[n.note] ? { cover: covers[n.note] } : {}) } as RecipeItem };
  });
  const byStatus = items.some((i) => i.item.status);
  const groups = Map.groupBy(items, (i) => (byStatus ? i.item.status ?? '' : i.chapter));
  const out = [...groups].map(([name, its]) => ({ name, items: its.map((i) => i.item) }));
  return { groups: byStatus ? out.sort((a, b) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name)) : out };
}

/** What a page on the web says of its recipe. */
export interface WebRecipe {
  name?: string;
  ingredients: string[];
  /** `head`: a part of the method, with its own steps after it. */
  steps: { text?: string; head?: string }[];
  time?: string;
  serves?: string;
  image?: string;
  category?: string;
}

/**
 * Words from the web as they can go in a note: one line, without HTML, and without what Obsidian or its plugins would
 * take for a link, a comment or code to run.
 */
export function plainWords(v: unknown): string {
  if (typeof v !== 'string' && typeof v !== 'number') return '';
  // Twice: many sites write their signs as "&amp;frac12;" and their tags as "&lt;p&gt;".
  let s = String(v).slice(0, 5000);
  for (let i = 0; i < 2; i++) s = decodeEntities(s.replace(/&frac12;/g, '½').replace(/&frac14;/g, '¼').replace(/&frac34;/g, '¾').replace(/&deg;/g, '°')).replace(/<[^<>]*>/g, ' ');
  return s.replace(/<(?=[\w!/%?])/g, '‹ ').replace(/`/g, "'").replace(/%{2,}/g, '%').replace(/!?\[\[+/g, '[').replace(/\]\]+/g, ']').replace(/!\[/g, '[').replace(/[{}]{2,}/g, '')
    .replace(/[\s\u0000-\u001f\u200b-\u200f\u2028-\u202e]+/g, ' ').replace(/ ([,.;:)])/g, '$1').trim();
}

/** "PT1H30M" as it's written in a note. */
export function duration(v: unknown): string | undefined {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+(?:\.\d+)?)M)?(?:\d+(?:\.\d+)?S)?)?$/i.exec(String(v ?? '').trim());
  const all = m ? Math.round(Number(m[1] ?? 0) * 1440 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0)) : 0;
  if (!all) return undefined;
  const h = Math.floor(all / 60);
  return [h ? `${h} h` : '', all % 60 ? `${all % 60} min` : ''].filter(Boolean).join(' ');
}

const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);
const isType = (v: any, type: string) => list(v?.['@type']).some((t) => String(t).replace(/^.*[/:]/, '') === type);

function findRecipe(v: unknown, deep = 0): any {
  if (!v || typeof v !== 'object' || deep > 8) return null;
  if (!Array.isArray(v) && isType(v, 'Recipe')) return v;
  for (const x of Object.values(v)) {
    const found = findRecipe(x, deep + 1);
    if (found) return found;
  }
  return null;
}

function stepsOf(v: unknown, deep = 0): WebRecipe['steps'] {
  if (deep > 4) return [];
  if (typeof v === 'string') return v.split(/\r?\n|<\/(?:p|li)>|<br\s*\/?>/i).map((s) => plainWords(s).replace(/^\d+[.)]\s+/, '')).filter(Boolean).map((text) => ({ text }));
  return list(v).flatMap((s: any) => {
    if (typeof s === 'string') return stepsOf(s, deep + 1);
    if (!s || typeof s !== 'object') return [];
    if (s.itemListElement) {
      const inside = stepsOf(s.itemListElement, deep + 1);
      const head = isType(s, 'HowToSection') ? plainWords(s.name) : '';
      return head && inside.length ? [{ head }, ...inside] : inside;
    }
    const text = plainWords(s.text) || plainWords(s.name);
    return text ? [{ text }] : [];
  });
}

/** The recipe a page describes for search engines (schema.org, as JSON-LD); null when it has none. */
export function recipeOn(html: string, url: string): WebRecipe | null {
  for (const [, said] of html.matchAll(/<script\b[^>]*\btype\s*=\s*["']?application\/ld\+json\b[^>]*>([^]*?)<\/script>/gi)) {
    let data: unknown;
    try {
      // Line breaks inside a text are common, and not JSON.
      data = JSON.parse(said.trim().replace(/^<!--|-->$/g, '').replace(/[\r\n\t]+/g, ' '));
    } catch {
      continue;
    }
    const r = findRecipe(data);
    if (!r) continue;
    const ingredients = list(r.recipeIngredient ?? r.ingredients).flatMap((i) => (typeof i === 'string' ? i.split(/\r?\n/) : [])).map(plainWords).filter(Boolean).slice(0, 100);
    const steps = stepsOf(r.recipeInstructions).slice(0, 100);
    if (!ingredients.length && !steps.length) continue;
    const [image] = list(r.image).map((i: any) => (typeof i === 'string' ? i : i?.url ?? i?.contentUrl)).filter((i) => typeof i === 'string');
    const time = duration(r.totalTime) ?? duration(r.cookTime) ?? duration(r.prepTime);
    // The longest says more: ["4", "4 servings"].
    const serves = list(r.recipeYield).map(plainWords).filter((s) => /\d/.test(s)).sort((a, b) => b.length - a.length)[0]?.slice(0, 60);
    const category = list(r.recipeCategory).map(plainWords).filter(Boolean).join(', ').slice(0, 200);
    const name = plainWords(r.name).slice(0, 120);
    return { ingredients, steps, ...(name ? { name } : {}), ...(time ? { time } : {}), ...(serves ? { serves } : {}), ...(webImage(image, url) ? { image: webImage(image, url) } : {}), ...(category ? { category } : {}) };
  }
  return null;
}

function webImage(said: string | undefined, url: string): string | undefined {
  try {
    const u = new URL(decodeEntities(said ?? ''), url);
    u.protocol = u.protocol === 'http:' ? 'https:' : u.protocol;
    return said && u.protocol === 'https:' && !/["<>\s]/.test(u.href) ? u.href : undefined;
  } catch {
    return undefined;
  }
}

const titleOn = (html: string) => plainWords(/<meta\b[^>]*\bproperty=["']og:title["'][^>]*\bcontent="([^"]*)"/i.exec(html)?.[1] ?? /<title[^>]*>([^<]*)<\/title>/i.exec(html)?.[1])
  .replace(/\s+[|•–—-]\s+[^|•–—]*$/, '').slice(0, 120);

/** Puts lines under a heading, over the empty ones that wait there; with no such heading, at the end under a new one. */
function fillPart(text: string, part: 'ingredients' | 'steps', name: string, lines: string[]): string {
  if (!lines.length) return text;
  const all = text.split('\n');
  const at = all.findIndex((l) => /^#{1,6}\s/.test(l) && PARTS[part].test(l.replace(/^#+\s+/, '')));
  if (at < 0) return `${text.trimEnd()}\n\n## ${name}\n${lines.join('\n')}\n`;
  const next = all.findIndex((l, i) => i > at && /^#{1,6}\s/.test(l));
  const end = next < 0 ? all.length : next;
  const kept = all.slice(at + 1, end).filter((l) => !/^\s*(?:[-*+]|\d+[.)])\s*(?:\[.\]\s*)?$/.test(l));
  while (kept.length && !kept[0].trim()) kept.shift();
  return [...all.slice(0, at + 1), ...lines, '', ...kept, ...all.slice(end)].join('\n');
}

/** The one of the template's own words that the site's category says, if any. */
function dishFor(category: string | undefined, text: string, key: string): string | undefined {
  const options = new RegExp(`%%[^%]*?(?:^|[\\s·])${key}:([^%·]*)`, 'im').exec(text)?.[1].split(',').map((o) => o.trim()).filter(Boolean) ?? [];
  const said = (category ?? '').toLowerCase();
  return options.find((o) => o.toLowerCase().split(/\s+(?:and|e)\s+/).some((x) => x.length > 2 && said.includes(x.replace(/s$/, ''))));
}

/** The note's text with what the site says. What the template or the person already wrote stays. */
export function filledIn(text: string, url: string, r: WebRecipe | null, language: Config['language']): string {
  const eol = text.includes('\r\n');
  let out = text.replace(/\r\n/g, '\n');
  if (!/^---\n[^]*?\n---[ \t]*(?:\n|$)/.test(out)) out = `---\n${KEYS.source[language === 'pt' ? 1 : 0]}: \n---\n${out}`;
  const has = (key: string) => new RegExp(`^${key}:`, 'im').test(/^---\n([^]*?)\n---/.exec(out)![1]);
  const facts = factsOf(out);
  const keyOf = (what: keyof typeof KEYS): string => (what === 'cover' ? [detailKeys(texts(language)).cover, ...KEYS.cover] : KEYS[what]).find(has)
    ?? (what === 'cover' ? detailKeys(texts(language)).cover : KEYS[what][language === 'pt' ? 1 : 0]);
  const set: Record<string, string> = {};
  const put = (what: keyof typeof KEYS, value?: string) => { if (value && !facts[what]) set[keyOf(what)] = yaml(value); };
  put('source', url);
  put('time', r?.time);
  put('serves', r?.serves);
  put('cover', r?.image);
  const dish = has(keyOf('dish')) ? dishFor(r?.category, out, keyOf('dish')) : undefined;
  if (dish) set[keyOf('dish')] = yaml(dish);
  out = setOrAddProperties(out, set) ?? out;
  const pt = language === 'pt';
  out = fillPart(out, 'ingredients', pt ? 'Ingredientes' : 'Ingredients', (r?.ingredients ?? []).map((i) => `- [ ] ${i}`));
  let n = 0;
  const steps = (r?.steps ?? []).flatMap((s, i) => {
    if (!s.head) return [`${++n}. ${s.text}`];
    n = 0;
    return [...(i ? [''] : []), `### ${s.head}`];
  });
  out = fillPart(out, 'steps', pt ? 'Passos' : 'Steps', steps);
  return eol ? out.replace(/\n/g, '\r\n') : out;
}

/** The address in what was pasted; null when it isn't one on the web. */
export function webAddress(said: unknown): URL | null {
  const found = /https?:\/\/[^\s<>"]+/i.exec(typeof said === 'string' ? said : '')?.[0] ?? (typeof said === 'string' && /^[\w-]+(\.[\w-]+)+\/\S*$/.test(said.trim()) ? `https://${said.trim()}` : '');
  try {
    const u = new URL(found);
    const host = u.hostname;
    if (!/^https?:$/.test(u.protocol) || u.username || u.password || !host.includes('.') || isIP(host.replace(/^\[|\]$/g, '')) || /\.(?:local|localhost|internal|lan|home)$/i.test(host)) return null;
    u.hash = '';
    return u;
  } catch {
    return null;
  }
}

const HOME_NETWORK = new BlockList();
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.168.0.0', 16], ['224.0.0.0', 3]] as const) HOME_NETWORK.addSubnet(net, bits, 'ipv4');
for (const [net, bits] of [['::', 127], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]] as const) HOME_NETWORK.addSubnet(net, bits, 'ipv6');

/** Reads a page's text; null when it can't be. Overridable in tests. */
export type ReadPage = (url: URL) => Promise<string | null>;
const MAX_PAGE = 6_000_000;

/** Only pages on the web, wherever they lead: never what is on this PC or on the home network. */
export const readPage: ReadPage = async (first) => {
  const signal = AbortSignal.timeout(15_000);
  let url: URL | null = first;
  try {
    for (let hop = 0; hop < 6 && url; hop++) {
      const at = await lookup(url.hostname, { all: true });
      if (at.some((a) => HOME_NETWORK.check(a.address, a.family === 6 ? 'ipv6' : 'ipv4'))) return null;
      const res: Response = await fetch(url, { redirect: 'manual', signal, headers: { Accept: 'text/html,application/xhtml+xml', 'User-Agent': 'Mozilla/5.0 (compatible; NotesBook)' } });
      const next = res.status >= 300 && res.status < 400 ? res.headers.get('location') : null;
      if (next) {
        await res.body?.cancel();
        url = webAddress(new URL(next, url).href);
        continue;
      }
      if (!res.ok || !res.body || !/html/i.test(res.headers.get('content-type') ?? 'html')) return null;
      const parts: Uint8Array[] = [];
      let size = 0;
      for await (const part of res.body) {
        parts.push(part);
        if ((size += part.length) > MAX_PAGE) break;
      }
      const bytes = Buffer.concat(parts);
      const charset = /charset=["']?([\w-]+)/i.exec(res.headers.get('content-type') ?? '')?.[1] ?? /<meta[^>]+charset=["']?([\w-]+)/i.exec(bytes.toString('latin1', 0, 4096))?.[1] ?? 'utf-8';
      try {
        return new TextDecoder(charset).decode(bytes);
      } catch {
        return bytes.toString('utf8');
      }
    }
  } catch { /* No internet, or a site that doesn't answer. */ }
  return null;
};

const sameAddress = (a: string) => a.trim().replace(/^https?:\/\/(?:www\.)?/i, '').replace(/[?#].*$/, '').replace(/\/$/, '').toLowerCase();

/**
 * A new recipe, by its name or from a link. `there`: the note that already has this link, and no other is made.
 * `read`: whether the site said what the recipe is. `called`: its name when the site can't be read, as the phone has it.
 */
export async function addRecipe(c: Config, body: any, now: Date, page: ReadPage = readPage): Promise<{ note: string; there?: true; read?: boolean }> {
  const said = typeof body?.said === 'string' ? body.said.trim() : '';
  if (!said) throw new NoteError('Paste a link, or write the recipe’s name.');
  const linked = /https?:\/\//i.test(said) || /^[\w-]+(\.[\w-]+)+\/\S*$/.test(said);
  const template = await textFor(c, body?.folder, now, recipeTemplate(c.language, c.vault.dailyFolder));
  if (!linked) return { note: await newNote(c, body?.folder, said, template) };
  const url = webAddress(said);
  if (!url) throw new NoteError('This isn’t the address of a page on the web.');
  // Two recipes of a site that tells them apart only by "?id=" are not the same one.
  const same = (s: string) => sameAddress(s) === sameAddress(url.href) && (!/[?&](?:id|p|recipe\w*|receita\w*)=/i.test(url.search) || s.includes(url.search));
  for (const n of (await chapters(c, body?.folder)).flatMap((ch) => ch.notes)) {
    const source = factsOf(await fs.readFile(path.join(c.vaultPath, n.note), 'utf8').catch(() => '')).source;
    if (source && same(source)) return { note: n.note, there: true };
  }
  const html = await page(url);
  const r = html === null ? null : recipeOn(html, url.href);
  const slug = decodeURI(url.pathname).split('/').filter((p) => /\p{L}{3}/u.test(p)).at(-1)?.replace(/\.\w{2,5}$/, '') ?? '';
  const name = r?.name || (html && titleOn(html)) || plainWords(body?.called).slice(0, 120) || slugTitle(slug).title || url.hostname;
  return { note: await newNote(c, body?.folder, name, (its) => filledIn(template(its), url.href, r, c.language)), read: r !== null };
}

/** The lists there are for the shopping, and the one used last. */
export async function shoppingLists(c: Config): Promise<{ lists: { key: string; name: string }[]; last: string }> {
  const lists = c.taskLists.map((l) => ({ key: l.key, name: l.note.split(/[\\/]/).at(-1)!.replace(/\.md$/i, '') }));
  const last = await shoppingList(c.stateDir);
  return { lists, last: lists.some((l) => l.key === last) ? last : lists.find((l) => /shop|grocer|compra|supermerc/i.test(l.name))?.key ?? lists[0]?.key ?? '' };
}

/** Adds each thing to a tasks list, unless it's already open there. */
export async function shop(c: Config, body: any, edit: (note: string, to: (now: string) => string) => Promise<void>): Promise<{ added: number; there: number }> {
  const its = c.taskLists.find((l) => l.key === body?.list);
  if (!its) throw new NoteError('This list is not synced any more.');
  if (!Array.isArray(body?.items) || body.items.length > 100 || body.items.some((i: unknown) => typeof i !== 'string' || i.length > 300)) throw new NoteError('Choose what is missing first.');
  const items = [...new Set((body.items as string[]).map((i) => i.replace(/\s+/g, ' ').trim()).filter(Boolean))];
  if (!items.length) throw new NoteError('Choose what is missing first.');
  let added = 0;
  await edit(mirrorNote(c.vault, its.note), (now) => {
    const open = new Set(listTasks(now, its.key).filter((t) => !t.checked).map((t) => t.title.toLowerCase()));
    const fresh = items.filter((i) => !open.has(i.toLowerCase()));
    added = fresh.length;
    return fresh.reduce((text, i) => listAdded(text, i, null), now);
  });
  await saveShopping(c.stateDir, its.key);
  return { added, there: items.length - added };
}
