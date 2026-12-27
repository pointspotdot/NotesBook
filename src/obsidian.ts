// SPDX-License-Identifier: GPL-3.0-or-later
// Connecting the vault to Obsidian: what Obsidian needs to show the same notes well, what is there already, and the
// part of it NotesBook can write itself: Obsidian's own settings, its look for NotesBook's parts of a note (a CSS
// snippet), and turning on plugins that are installed.
//
// It never downloads a plugin, which is someone else's program: the page opens its place in Obsidian, where the person
// installs it. And it never reads or writes a plugin's data.json (sync plugins keep their tokens there).

import { existsSync, promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Config } from './config.ts';
import { filesIn } from './notebook.ts';
import { fileVersion } from './settings/fixes.ts';
import { noteRequirements } from './settings/vaultRequirements.ts';
import { vaultFile } from './vault/roles.ts';
import { syncCommand, VAULT_SYNC } from './vaultSync.ts';

const same = (a: string, b: string) => path.resolve(a).normalize('NFC').toLowerCase() === path.resolve(b).normalize('NFC').toLowerCase();
const folderName = (s: unknown) => (typeof s === 'string' ? s.replace(/\\/g, '/').normalize('NFC').replace(/^\/+|\/+$/g, '') : '');
const noMd = (s: string) => s.replace(/\.md$/i, '');
const isObject = (x: unknown): x is Record<string, any> => x !== null && typeof x === 'object' && !Array.isArray(x);

// --- What it needs ---------------------------------------------------------------------------------------------

/** What in a note only shows in Obsidian with a plugin. */
const SHOWN_BY: [string, RegExp][] = [
  ['dataview', /^[ \t>]*(?:`{3,}|~{3,})[ \t]*dataview(?:js)?\b|`\$?= ?\S/im],
  ['heatmap-tracker', /^[ \t>]*(?:`{3,}|~{3,})[ \t]*heatmap-tracker\b/im],
];

/** The plugins this vault's notes use, or will: the ones NotesBook has still to make count too. */
export async function pluginsUsed(config: Config): Promise<Set<string>> {
  const used = new Set<string>();
  const look = (text: string) => {
    for (const [id, sign] of SHOWN_BY) if (!used.has(id) && sign.test(text)) used.add(id);
  };
  for (const r of noteRequirements(config)) if (!r.optional && !r.missingInfo) look(r.create ?? '');
  for await (const f of filesIn(config.vaultPath, '')) {
    if (used.size === SHOWN_BY.length) break;
    if (/\.md$/i.test(f)) look(await fs.readFile(path.join(config.vaultPath, f), 'utf8').catch(() => ''));
  }
  return used;
}

export interface Plugin {
  id: string;
  name: string;
  state: 'on' | 'off' | 'missing';
}

async function pluginsFor(config: Config, enabled: string[]): Promise<Plugin[]> {
  const used = await pluginsUsed(config);
  const sync = VAULT_SYNC[config.vaultSync ?? 'syncthing'];
  const wanted: [string, string][] = [];
  if (used.has('dataview')) wanted.push(['dataview', 'Dataview']);
  if (used.has('heatmap-tracker')) wanted.push(['heatmap-tracker', 'Heatmap Tracker']);
  if (existsSync(vaultFile(config.vaultPath, config.vault.homeNote))) wanted.push(['homepage', 'Homepage']);
  if (sync.plugin) wanted.push([sync.plugin.id, sync.plugin.name]);
  if (syncCommand(config.vaultSync ?? 'syncthing', config.syncCommand)) wanted.push(['obsidian-advanced-uri', 'Advanced URI']);
  return wanted.map(([id, name]) => {
    const installed = existsSync(path.join(config.vaultPath, '.obsidian', 'plugins', id, 'manifest.json'));
    return { id, name, state: !installed ? 'missing' : enabled.includes(id) ? 'on' : 'off' };
  });
}

// --- Its settings ------------------------------------------------------------------------------------------------

const FILES = ['core-plugins.json', 'daily-notes.json', 'templates.json', 'app.json', 'community-plugins.json', 'appearance.json', 'snippets/notesbook-calendar.css'] as const;
type File = (typeof FILES)[number];

/** The look: a CSS snippet of NotesBook's own, turned on by its name. */
const LOOK = 'snippets/notesbook-calendar.css' satisfies File;
const LOOK_NAME = 'notesbook-calendar';
const ourLook = () => fs.readFile(path.join(import.meta.dirname, '..', 'docs', LOOK), 'utf8').catch(() => null);
const unix = (s: string) => s.replace(/\r\n/g, '\n');

type Held = Record<File, any>;
export interface Setting {
  id: string;
  /** How it is now, and how it would be: a folder, a format; '' for nothing; true and false for on and off. */
  now: string | boolean;
  want: string | boolean;
}
interface Rule extends Setting {
  file: File;
  /** Another file it changes too. */
  also?: File;
  set: (held: Held) => void;
}

/** Daily notes and Templates: on in Obsidian until someone turns them off. The older list has only the ones on. */
export const coreOn = (core: any, id: string): boolean => (Array.isArray(core) ? core.includes(id) : core?.[id] !== false);
function turnOnCore(held: Held, id: string): void {
  const core = held['core-plugins.json'];
  if (Array.isArray(core)) core.push(id);
  else core[id] = true;
}

/** Every setting that has to agree with NotesBook's folders, as it is and as it should be. */
function rules(config: Config, held: Held, plugins: Plugin[], look: string | null): Rule[] {
  const v = config.vault;
  const daily = held['daily-notes.json'];
  const templates = held['templates.json'];
  const app = held['app.json'];
  const core = held['core-plugins.json'];
  const snippets = held['appearance.json'].enabledCssSnippets;
  const lookOn = Array.isArray(snippets) && snippets.includes(LOOK_NAME);
  const text = (id: string, file: File, key: string, want: string, now = folderName(held[file][key])): Rule => ({ id, file, now, want, set: (h) => void (h[file][key] = want) });
  const on = (id: string, plugin: string): Rule => ({ id, file: 'core-plugins.json', now: coreOn(core, plugin), want: true, set: (h) => turnOnCore(h, plugin) });
  return [
    on('dailyOn', 'daily-notes'),
    text('dailyFolder', 'daily-notes.json', 'folder', folderName(v.dailyFolder)),
    // Obsidian's own, when none is set.
    text('dailyFormat', 'daily-notes.json', 'format', v.dailyFormat, daily.format || 'YYYY-MM-DD'),
    text('dailyTemplate', 'daily-notes.json', 'template', noMd(folderName(v.dailyTemplate)), noMd(folderName(daily.template))),
    { id: 'dailyStart', file: 'daily-notes.json', now: daily.autorun === true, want: false, set: (h) => void (h['daily-notes.json'].autorun = false) },
    on('templatesOn', 'templates'),
    { ...text('templatesFolder', 'templates.json', 'folder', folderName(v.templatesFolder)), now: folderName(templates.folder) },
    {
      id: 'newNotes', file: 'app.json', now: app.newFileLocation === 'folder' ? folderName(app.newFileFolderPath) : '', want: folderName(v.inboxFolder),
      set: (h) => void Object.assign(h['app.json'], { newFileLocation: 'folder', newFileFolderPath: folderName(v.inboxFolder) }),
    },
    { id: 'links', file: 'app.json', now: app.alwaysUpdateLinks === true, want: true, set: (h) => void (h['app.json'].alwaysUpdateLinks = true) },
    ...(look === null ? [] : [{
      id: 'look', file: 'appearance.json', also: LOOK, now: lookOn && unix(held[LOOK]) === unix(look), want: true,
      set: (h: Held) => {
        h[LOOK] = look;
        if (!lookOn) h['appearance.json'].enabledCssSnippets = [...(Array.isArray(snippets) ? snippets : []), LOOK_NAME];
      },
    } satisfies Rule]),
    ...plugins.filter((p) => p.state !== 'missing').map((p): Rule => ({ id: `plugin:${p.id}`, file: 'community-plugins.json', now: p.state === 'on', want: true, set: (h) => void h['community-plugins.json'].push(p.id) })),
  ];
}

interface Read {
  held: Held;
  texts: Record<File, string | null>;
  /** Files that can't be read as settings: they are left alone. */
  damaged: File[];
}
async function readAll(vault: string): Promise<Read> {
  const obs = path.join(vault, '.obsidian');
  const texts = {} as Read['texts'];
  const held = {} as Held;
  const damaged: File[] = [];
  for (const f of FILES) {
    texts[f] = await fs.readFile(path.join(obs, f), 'utf8').catch((e) => {
      if (e.code === 'ENOENT') return null;
      throw e;
    });
    held[f] = f === 'community-plugins.json' ? [] : {};
    if (f === LOOK) held[f] = texts[f] ?? '';
    if (f === LOOK || texts[f] === null) continue;
    try {
      const x = JSON.parse(texts[f]!.replace(/^\uFEFF/, ''));
      const right = f === 'community-plugins.json' ? Array.isArray(x) : isObject(x) || (f === 'core-plugins.json' && Array.isArray(x));
      if (!right) throw new Error();
      held[f] = x;
    } catch {
      damaged.push(f);
    }
  }
  return { held, texts, damaged };
}
const versionOf = (texts: Read['texts']) => fileVersion(JSON.stringify(FILES.map((f) => texts[f])));

// --- How it stands -----------------------------------------------------------------------------------------------

export interface World {
  env?: NodeJS.ProcessEnv;
  /** Whether Obsidian is running on this PC. */
  running: () => Promise<boolean>;
}

/** Whether Obsidian has this vault open now, so it could write its old settings over new ones. */
export async function openInObsidian(vault: string, world: World): Promise<boolean> {
  return (await inObsidian(vault, world.env ?? process.env))?.open === true && (await world.running());
}

/** Obsidian's list of vaults on this PC: null when it was never here. `open`: this folder's is one of the open ones. */
async function inObsidian(vault: string, env: NodeJS.ProcessEnv): Promise<{ known: boolean; open: boolean } | null> {
  const file = path.join(env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'obsidian', 'obsidian.json');
  const text = await fs.readFile(file, 'utf8').catch(() => null);
  if (text === null) return null;
  try {
    const its = Object.values(JSON.parse(text).vaults ?? {}).find((v: any) => typeof v?.path === 'string' && same(v.path, vault)) as any;
    return { known: Boolean(its), open: its?.open === true };
  } catch {
    return { known: false, open: false };
  }
}

export interface ObsidianState {
  /** Obsidian was opened on this PC at least once. */
  here: boolean;
  /** This folder is one of its vaults. */
  known: boolean;
  /** It has this folder open now, so it could write its old settings over the new ones. */
  open: boolean;
  vault: string;
  vaultName: string;
  plugins: Plugin[];
  /** What is different from what NotesBook needs. */
  settings: Setting[];
  damaged: string[];
  /** What the files hold, for `connect` to change only what was shown. */
  version: string;
}

export async function obsidianState(config: Config, world: World): Promise<ObsidianState> {
  const { held, texts, damaged } = await readAll(config.vaultPath);
  const its = await inObsidian(config.vaultPath, world.env ?? process.env);
  const plugins = await pluginsFor(config, held['community-plugins.json']);
  return {
    here: its !== null, known: its?.known ?? false, open: its?.open === true && (await world.running()),
    vault: config.vaultPath, vaultName: path.basename(config.vaultPath), plugins,
    settings: rules(config, held, plugins, await ourLook()).filter((r) => !damaged.includes(r.file) && r.now !== r.want).map(({ id, now, want }) => ({ id, now, want })),
    damaged, version: versionOf(texts),
  };
}

export type Connected = { ok: true; backupDir: string | null } | { ok: false; why: 'open' | 'changed' };

/** Writes the settings chosen (their ids), if nothing changed since they were shown. What was there is copied first. */
export async function connect(config: Config, ids: string[], version: unknown, world: World, backupRoot: string, now = new Date()): Promise<Connected> {
  if (await openInObsidian(config.vaultPath, world)) return { ok: false, why: 'open' };
  const { held, texts, damaged } = await readAll(config.vaultPath);
  if (version !== versionOf(texts)) return { ok: false, why: 'changed' };
  const plugins = await pluginsFor(config, held['community-plugins.json']);
  const chosen = rules(config, held, plugins, await ourLook()).filter((r) => ids.includes(r.id) && !damaged.includes(r.file) && r.now !== r.want);
  for (const r of chosen) r.set(held);
  const obs = path.join(config.vaultPath, '.obsidian');
  const files = FILES.filter((f) => chosen.some((r) => r.file === f || r.also === f));
  const backupDir = files.some((f) => texts[f] !== null) ? path.join(backupRoot, now.toISOString().replace(/[:.]/g, '-'), '.obsidian') : null;
  for (const f of files) {
    if (texts[f] === null) continue;
    await fs.mkdir(path.dirname(path.join(backupDir!, f)), { recursive: true });
    await fs.writeFile(path.join(backupDir!, f), texts[f]!);
  }
  for (const f of files) {
    await fs.mkdir(path.dirname(path.join(obs, f)), { recursive: true });
    await fs.writeFile(path.join(obs, f), f === LOOK ? held[f] : JSON.stringify(held[f], null, 2));
  }
  return { ok: true, backupDir };
}
