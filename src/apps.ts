// SPDX-License-Identifier: GPL-3.0-or-later
// The user's accounts on media apps (StoryGraph, Letterboxd…), set on the settings page's Apps screen (the settings'
// `apps` list). The service writes them, grouped by type, into the media hub's "accounts" section, so the Home can
// embed them (![[🎬 Media#As minhas contas]]). A hub without the markers is never written to.

import { appIcons, siteOf } from './appIcons.ts';
import type { Language } from './config.ts';
import { inAnyLanguage, TEXTS, texts } from './i18n.ts';
import { inlineText } from './agenda.ts';
import type { RefreshContext } from './sync.ts';
import { vaultFile } from './vault/roles.ts';
import { replaceSection } from './vault/sections.ts';

export const APP_TYPES = ['books', 'films', 'series', 'games', 'music', 'other'] as const;
export type AppType = (typeof APP_TYPES)[number];

export interface AppLink {
  name: string;
  type: AppType;
  /** http or https only. */
  url: string;
}

/** Each type's name on the settings page (in the vault, each type's label is in the vault's language: i18n.ts). */
export const APP_TYPE_LABELS: Record<AppType, string> = TEXTS.en.appTypes;

export const ACCOUNTS = 'accounts';
/** The heading the accounts' markers go under (the Home embeds the hub's section by it), in the vault's language. */
export const accountsHeading = (language: Language) => `## ${texts(language).accountsHeading}`;
/** The heading in every language: the Fix finds it whatever language it was written in. */
export const ACCOUNTS_HEADINGS = inAnyLanguage((t) => `## ${t.accountsHeading}`);

/** Checks the settings' `apps` list. */
export function validateApps(raw: unknown, err: (field: string, message: string) => void): AppLink[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    err('apps', '"apps" must be a list.');
    return [];
  }
  return raw.map((a: any, i: number) => {
    const f = `apps[${i}]`;
    if (typeof a !== 'object' || a === null) {
      err(f, `"${f}" must be { "name", "type", "url" }.`);
      return { name: '', type: 'other' as AppType, url: '' };
    }
    const name = typeof a.name === 'string' ? a.name.trim() : '';
    if (!name) err(`${f}.name`, 'Give the app a name, like StoryGraph.');
    const type: AppType = APP_TYPES.includes(a.type) ? a.type : 'other';
    if (!APP_TYPES.includes(a.type)) err(`${f}.type`, `The type must be one of: ${APP_TYPES.join(', ')}.`);
    const url = typeof a.url === 'string' ? a.url.trim() : '';
    if (!isWebUrl(url)) err(`${f}.url`, 'Paste the address of your profile, starting with https:// (or http://).');
    return { name, type, url };
  });
}

/** Whether `url` is an http or https address. */
export function isWebUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return (u.protocol === 'https:' || u.protocol === 'http:') && !!u.hostname;
  } catch {
    return false;
  }
}

/** An address that can go in a Markdown link as it is: spaces and parentheses would end it. */
const linkTarget = (url: string) => new URL(url).href.replace(/[()]/g, (c) => (c === '(' ? '%28' : '%29'));

/** The sites' own icons, by site: each one's path in the vault (appIcons.ts). */
export type Icons = ReadonlyMap<string, string>;
const NONE: Icons = new Map();
/** An app's link in a note, after its site's icon or, without one, after `emoji`. */
const appLink = (a: { name: string; url: string }, icons: Icons, emoji = '') => {
  const icon = icons.get(siteOf(a.url));
  return `${icon ? `![[${icon}|18]] ` : emoji && `${emoji} `}[${inlineText(a.name)}](${linkTarget(a.url)})`;
};

/** The accounts section's lines: one per type that has apps, in the order of APP_TYPES. */
export function renderApps(apps: AppLink[], language: Language = 'pt', icons: Icons = NONE): string[] {
  const tx = texts(language);
  const lines: string[] = [];
  for (const t of APP_TYPES) {
    const of = apps.filter((a) => a.type === t);
    if (of.length) lines.push(`- ${tx.appTypes[t]}: ${of.map((a) => appLink(a, icons)).join(' · ')}`);
  }
  return lines.length ? lines : [tx.noAccounts];
}

/** The accounts on one line, each after its site's icon, or its type's ("📚 [StoryGraph](…) · 📺 [Trakt](…)"); '' for none. */
export function appsLine(apps: AppLink[], language: Language = 'pt', icons: Icons = NONE): string {
  return appsByType(apps, language).map((a) => appLink(a, icons, a.icon)).join(' · ');
}

export interface AppShown {
  /** Its type's emoji. */
  icon: string;
  /** Its site's own icon, in the vault, when there is one. */
  image?: string;
  name: string;
  url: string;
}

/** The accounts as the notebook's Home shows them, here and on the phone: in the types' order, each with its type's icon. */
export function appsByType(apps: AppLink[] = [], language: Language = 'pt'): AppShown[] {
  const tx = texts(language);
  return APP_TYPES.flatMap((t) => apps.filter((a) => a.type === t && isWebUrl(a.url)).map((a) => ({ icon: tx.appTypes[t].split(' ')[0], name: a.name, url: a.url })));
}

/** Keeps the media hub's accounts section current, if media is on and the hub has the markers. */
export async function updateApps(ctx: Pick<RefreshContext, 'config' | 'io' | 'log'>): Promise<void> {
  const { config, io, log } = ctx;
  if (!config.vault.mediaFolder || !config.vault.mediaHub) return;
  const file = vaultFile(config.vaultPath, config.vault.mediaHub);
  const text = await io.read(file);
  if (text === null) return;
  const next = replaceSection(text, ACCOUNTS, renderApps(config.apps, config.language, await appIcons(config)));
  if (next === null || next === text) return;
  if (await io.update(file, text, next, 'accounts')) log.info(`Updated ${config.vault.mediaHub}: the accounts`);
}
