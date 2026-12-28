// SPDX-License-Identifier: GPL-3.0-or-later
// Moving the settings to another PC: an export file with NotesBook's settings and, to compare, the vault's Obsidian
// settings (its core plugins, community plugins and each plugin's settings). Each day's backup of the vault has one too.
//
// What stays on each PC: the vault folder, the APK folder, the backup folder and the state folder (paths on this PC), and the Google
// sign-ins (never in the settings). The OAuth client secret is only in the file when asked for. Importing replaces
// NotesBook's settings, and the sections' order, colours, pages and templates, and keeps this PC's own; it never writes Obsidian's settings: it lists how this vault's differ.

import { existsSync, promises as fs } from 'node:fs';
import path from 'node:path';
import { type FieldError, validateConfig } from '../config.ts';
import { localDataDir } from '../paths.ts';
import { type SectionSettings, importSections, sectionSettings, withSections } from '../notebook.ts';
import { PC_VERSION } from '../updates.ts';
import { PARTS, type Part, type SaveResult, checkVaultPath, editSettings, hash, partOf } from './save.ts';

export const EXPORT_KIND = 'notesbook-settings';
export const EXPORT_FORMAT = 1;

/** Settings that belong to this PC: never exported, and an import keeps this PC's. */
// The TMDB key is this PC's too: a secret, never written into an export file.
export const LOCAL_FIELDS = ['vaultPath', 'apkFolder', 'backupFolder', 'stateDir', 'tmdbKey', 'igdbKey'] as const;

/** What a value is replaced with when its name says it's a secret (a token, a password, a key). */
export const HIDDEN = '(hidden)';
const SECRET_NAME = /token|secret|passw|passphrase|credential|api_?key|private_?key|cookie|session|auth(?!or)/i;

/** A plugin's settings file bigger than this isn't included (it's data more than settings). */
export const MAX_PLUGIN_SETTINGS_BYTES = 200_000;

export interface ObsidianPlugin {
  id: string;
  name: string;
  version: string | null;
  /** Its folder is in .obsidian/plugins (false: turned on, but not installed). */
  installed: boolean;
  /** Turned on in Settings → Community plugins. */
  enabled: boolean;
  /** Its data.json, with secrets hidden; null when it has none, or it's too big (see `note`). */
  settings: unknown;
  note?: string;
}

export interface ObsidianSettings {
  /** The core plugins turned on. */
  corePlugins: string[];
  /** The community plugins installed, turned on or not. */
  plugins: ObsidianPlugin[];
  /** Obsidian's own settings files (app.json, daily-notes.json, …), with secrets hidden. */
  files: Record<string, unknown>;
}

export interface SettingsExport {
  kind: typeof EXPORT_KIND;
  format: number;
  exportedAt: string;
  /** The NotesBook version that wrote it. */
  version: string;
  includesClientSecret: boolean;
  /** NotesBook's settings, without LOCAL_FIELDS (and without the client secret unless included). */
  settings: Record<string, unknown>;
  /** The sections' order, colours, pages and templates (notebook.ts). Older versions' files don't have them. */
  sections?: SectionSettings;
  /** The vault's Obsidian settings, or null when the vault has no .obsidian folder. */
  obsidian: ObsidianSettings | null;
}

/** One way this vault's Obsidian settings differ from the file's. */
export interface ObsidianDifference {
  /** The plugin or settings file it's about ("Dataview", "app.json"). */
  about: string;
  message: string;
  /** The settings that differ, like "renderNullAs" or "heatmaps.0.color". */
  settings?: string[];
}

/** Hides every value whose name says it's a secret, at any depth. */
export function hideSecrets(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(hideSecrets);
  if (typeof v !== 'object' || v === null) return v;
  return Object.fromEntries(
    Object.entries(v).map(([k, x]) => [k, SECRET_NAME.test(k) && x !== null && x !== '' && typeof x !== 'boolean' && typeof x !== 'object' ? HIDDEN : hideSecrets(x)]),
  );
}

async function readJson(file: string): Promise<{ value?: unknown; size: number } | null> {
  const text = await fs.readFile(file, 'utf8').catch(() => null);
  if (text === null) return null;
  try {
    return { value: JSON.parse(text), size: Buffer.byteLength(text) };
  } catch {
    return { size: Buffer.byteLength(text) };
  }
}

/** The vault's Obsidian settings (read only). Null when it has no .obsidian folder. */
export async function readObsidianSettings(vault: string): Promise<ObsidianSettings | null> {
  const obs = path.join(vault, '.obsidian');
  if (!existsSync(obs)) return null;
  // core-plugins.json: { "daily-notes": true, … } (older Obsidian: a list of the ones on).
  const core = (await readJson(path.join(obs, 'core-plugins.json')))?.value;
  const corePlugins = Array.isArray(core)
    ? core.filter((x): x is string => typeof x === 'string')
    : typeof core === 'object' && core !== null ? Object.entries(core).filter(([, on]) => on === true).map(([id]) => id) : [];
  const community = (await readJson(path.join(obs, 'community-plugins.json')))?.value;
  const enabled = new Set(Array.isArray(community) ? community.filter((x): x is string => typeof x === 'string') : []);

  const plugins: ObsidianPlugin[] = [];
  const dirs = await fs.readdir(path.join(obs, 'plugins'), { withFileTypes: true }).catch(() => []);
  for (const d of dirs) {
    if (!d.isDirectory()) continue;
    const manifest = (await readJson(path.join(obs, 'plugins', d.name, 'manifest.json')))?.value as any;
    const id = typeof manifest?.id === 'string' ? manifest.id : d.name;
    const data = await readJson(path.join(obs, 'plugins', d.name, 'data.json'));
    const plugin: ObsidianPlugin = {
      id,
      name: typeof manifest?.name === 'string' ? manifest.name : id,
      version: typeof manifest?.version === 'string' ? manifest.version : null,
      installed: true,
      enabled: enabled.has(id),
      settings: null,
    };
    if (data && data.size > MAX_PLUGIN_SETTINGS_BYTES) plugin.note = `Its settings file is too big to include (${Math.round(data.size / 1000)} KB).`;
    else if (data && data.value === undefined) plugin.note = "Its settings file isn't valid JSON.";
    else if (data) plugin.settings = hideSecrets(data.value);
    plugins.push(plugin);
  }
  // Enabled but not installed (its folder is gone): listed, so a comparison shows it.
  for (const id of enabled) if (!plugins.some((p) => p.id === id)) plugins.push({ id, name: id, version: null, installed: false, enabled: true, settings: null, note: "It's turned on, but not installed." });
  plugins.sort((a, b) => a.name.localeCompare(b.name));

  // Obsidian's own settings; not the open tabs (workspace*.json) or the two plugin lists above.
  const files: Record<string, unknown> = {};
  const top = await fs.readdir(obs, { withFileTypes: true }).catch(() => []);
  for (const f of top.map((e) => e.name).sort()) {
    if (!f.endsWith('.json') || f.startsWith('workspace') || f === 'core-plugins.json' || f === 'community-plugins.json') continue;
    const data = await readJson(path.join(obs, f));
    if (data?.value !== undefined && data.size <= MAX_PLUGIN_SETTINGS_BYTES) files[f] = hideSecrets(data.value);
  }
  return { corePlugins: corePlugins.sort(), plugins, files };
}

/** This PC's state folder, also when the settings have problems: an import may be what puts them right. */
export async function stateDirOf(configPath: string): Promise<string> {
  const { stateDir } = JSON.parse(await fs.readFile(configPath, 'utf8'));
  return typeof stateDir === 'string' && stateDir ? stateDir : localDataDir();
}

/** The export file's content, from the settings file and its vault, and the sections' from `stateDir`. */
export async function exportSettings(configPath: string, opts: { stateDir?: string; includeClientSecret?: boolean; now?: Date } = {}): Promise<SettingsExport> {
  const raw = JSON.parse(await fs.readFile(configPath, 'utf8'));
  const settings = structuredClone(raw);
  for (const k of LOCAL_FIELDS) delete settings[k];
  const includesClientSecret = !!opts.includeClientSecret && !!raw.oauth?.clientSecret;
  if (settings.oauth && !includesClientSecret) delete settings.oauth.clientSecret;
  return {
    kind: EXPORT_KIND,
    format: EXPORT_FORMAT,
    exportedAt: (opts.now ?? new Date()).toISOString(),
    version: PC_VERSION,
    includesClientSecret,
    settings,
    ...(opts.stateDir ? { sections: await sectionSettings(opts.stateDir) } : {}),
    obsidian: typeof raw.vaultPath === 'string' ? await readObsidianSettings(raw.vaultPath) : null,
  };
}

/** Checks that `data` is an export file this version can read. */
export function parseExport(data: unknown): { file: SettingsExport } | { error: string } {
  const d = data as any;
  if (typeof d !== 'object' || d === null || d.kind !== EXPORT_KIND) return { error: "This isn't a NotesBook settings file." };
  if (!Number.isInteger(d.format) || d.format > EXPORT_FORMAT) return { error: 'This settings file is from a newer NotesBook: update NotesBook on this PC first.' };
  if (typeof d.settings !== 'object' || d.settings === null || Array.isArray(d.settings)) return { error: 'This settings file has no settings in it.' };
  return { file: d as SettingsExport };
}

/** The settings an import would save: the file's, with this PC's own (paths, and the OAuth client unless the file has its secret). */
export function importedSettings(local: any, file: SettingsExport): { next: any; notes: string[] } {
  const next = structuredClone(file.settings) as any;
  const notes: string[] = [];
  for (const k of LOCAL_FIELDS) {
    if (local[k] === undefined) delete next[k];
    else next[k] = local[k];
  }
  const theirs = (file.settings as any).oauth;
  if (file.includesClientSecret && theirs?.clientSecret) {
    next.oauth = { ...theirs };
  } else {
    next.oauth = structuredClone(local.oauth);
    if (theirs?.clientId && theirs.clientId !== local.oauth?.clientId) {
      notes.push("The file's Google OAuth client is different from this PC's, and it has no client secret: this PC keeps its own. To use the file's, export it again with the client secret.");
    }
  }
  return { next, notes };
}

const PART_NAMES: Record<Part, string> = {
  calendars: 'Calendars', tasks: 'Tasks', structure: 'Folders and notes', habits: 'Habits', apps: 'Media apps', notifications: 'Notifications', general: 'General',
};

/** The settings paths that differ between two values (objects compared key by key, anything else as a whole). */
export function differingPaths(a: unknown, b: unknown, prefix = ''): string[] {
  const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
  if (isObj(a) && isObj(b)) {
    const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
    return keys.flatMap((k) => differingPaths(a[k], b[k], prefix ? `${prefix}.${k}` : k));
  }
  return JSON.stringify(a) === JSON.stringify(b) ? [] : [prefix || '(all)'];
}

/** How this vault's Obsidian settings differ from the file's: what's missing or off here, and settings that differ. */
export function compareObsidian(theirs: ObsidianSettings | null, here: ObsidianSettings | null): ObsidianDifference[] {
  if (!theirs) return [];
  if (!here) return [{ about: 'Obsidian', message: "This vault has no .obsidian folder: open it in Obsidian once, then compare again." }];
  const out: ObsidianDifference[] = [];
  for (const id of theirs.corePlugins) if (!here.corePlugins.includes(id)) out.push({ about: id, message: 'This core plugin is off here (Settings → Core plugins).' });
  for (const p of theirs.plugins) {
    const h = here.plugins.find((x) => x.id === p.id);
    if (!p.installed) continue;
    if (!h?.installed) {
      out.push({ about: p.name, message: `Not installed here${p.version ? ` (the file has version ${p.version})` : ''}.` });
      continue;
    }
    if (p.enabled && !h.enabled) out.push({ about: p.name, message: 'Installed here, but turned off (Settings → Community plugins).' });
    const settings = p.settings === null || h.settings === null ? [] : differingPaths(p.settings, h.settings);
    if (settings.length) out.push({ about: p.name, message: `${settings.length} ${settings.length === 1 ? 'setting differs' : 'settings differ'}.`, settings });
  }
  for (const [f, v] of Object.entries(theirs.files)) {
    if (!(f in here.files)) continue; // Obsidian writes a file only once a setting in it changes.
    const settings = differingPaths(v, here.files[f]);
    if (settings.length) out.push({ about: f, message: `${settings.length} ${settings.length === 1 ? 'setting differs' : 'settings differ'}.`, settings });
  }
  return out;
}

export interface ImportPreview {
  ok: boolean;
  /** Why it can't be imported as it is (the settings that would be saved have these problems). */
  errors: FieldError[];
  /** The settings screens it changes. */
  changes: string[];
  notes: string[];
  includesClientSecret: boolean;
  exportedAt: string;
  /** How this vault's Obsidian settings differ from the file's (never changed by the import). */
  obsidian: ObsidianDifference[];
  /** The settings file's version: the import is refused if it changed since. */
  version: string;
}

/** What importing `data` would do, without doing it. */
export async function previewImport(configPath: string, data: unknown, stateDir?: string): Promise<ImportPreview | { ok: false; error: string }> {
  const parsed = parseExport(data);
  if ('error' in parsed) return { ok: false, error: parsed.error };
  const local = JSON.parse(await fs.readFile(configPath, 'utf8'));
  const { next, notes } = importedSettings(local, parsed.file);
  const errors = [...validateConfig(next).errors, ...checkVaultPath(next.vaultPath)];
  const changes = PARTS.filter((p) => hash(partOf(local, p)) !== hash(partOf(next, p))).map((p) => PART_NAMES[p]);
  if ((local.theme ?? 'system') !== (next.theme ?? 'system')) changes.push('Theme');
  if ((local.tray ?? true) !== (next.tray ?? true) && !changes.includes('General')) changes.push('General');
  if (((local.notesIn ?? 'notesbook') !== (next.notesIn ?? 'notesbook') || (local.openIn ?? 'window') !== (next.openIn ?? 'window')) && !changes.includes('General')) changes.push('General');
  if (stateDir && parsed.file.sections && differingPaths(await sectionSettings(stateDir), await withSections(stateDir, parsed.file.sections)).length) changes.push('Sections');
  const here = typeof local.vaultPath === 'string' ? await readObsidianSettings(local.vaultPath) : null;
  return {
    ok: errors.length === 0,
    errors,
    changes,
    notes,
    includesClientSecret: parsed.file.includesClientSecret,
    exportedAt: String(parsed.file.exportedAt ?? ''),
    obsidian: compareObsidian(parsed.file.obsidian, here),
    version: hash(local),
  };
}

/**
 * Imports `data`: NotesBook's settings become the file's, keeping this PC's own (the previous file is kept as
 * config.json.bak), and the sections' in `stateDir` too. Refused if the settings file changed since `version` (from
 * previewImport).
 */
export async function applyImport(configPath: string, data: unknown, version: string, stateDir?: string): Promise<SaveResult | { ok: false; error: string }> {
  const parsed = parseExport(data);
  if ('error' in parsed) return { ok: false, error: parsed.error };
  const saved = await editSettings(configPath, (raw) => {
    if (hash(raw) !== version) return 'conflict';
    const { next } = importedSettings(raw, parsed.file);
    for (const k of Object.keys(raw)) delete raw[k];
    Object.assign(raw, next);
  });
  if (saved.ok && stateDir && parsed.file.sections) await importSections(stateDir, parsed.file.sections);
  return saved;
}
