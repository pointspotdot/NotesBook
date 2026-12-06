// SPDX-License-Identifier: GPL-3.0-or-later
// dev-vault.ts
// Creates an example vault for development in the temp folder, with its own settings file, so the service never
// touches a real vault while it is being developed. The vault is what a new user gets: the settings the setup page
// makes (English, the default vault roles and habits), Obsidian's core settings as the vault check asks, the folders,
// and everything the vault check's Fix all adds.
//
//   npm run dev:vault              create it (or reuse an existing one)
//   npm run dev:vault -- --fresh   delete the scratch folder and start again
//
// Then: npm run once -- --dev --dry-run   (or without --dry-run)
//
// The Google client and accounts are copied from the real settings file when there is one (its calendars without
// their folder and title rules, which point at folders of the real vault), so that signing in once covers both.

import { existsSync, promises as fs, readFileSync } from 'node:fs';
import path from 'node:path';
import { validateConfig } from '../src/config.ts';
import { defaultConfigPath, devDir } from '../src/paths.ts';
import { applyFixes, previewFixes } from '../src/settings/fixes.ts';
import { checkVault } from '../src/settings/vaultCheck.ts';
import { setupConfig } from '../src/setup.ts';
import { forMonth, vaultFile } from '../src/vault/roles.ts';

const dir = devDir();
const vault = path.join(dir, 'Example vault');
const configFile = path.join(dir, 'config.json');
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const write = async (file: string, text: string) => {
  await fs.mkdir(path.dirname(file), { recursive: true });
  if (!existsSync(file)) await fs.writeFile(file, text);
};

if (process.argv.includes('--fresh')) await fs.rm(dir, { recursive: true, force: true });
await fs.mkdir(dir, { recursive: true });

// The settings: the setup page's, with the real Google client and accounts when there are some. Never the real vault.
if (!existsSync(configFile)) {
  let real: any = {};
  try {
    real = JSON.parse(readFileSync(defaultConfigPath(), 'utf8'));
  } catch {
    console.log(`No settings in ${defaultConfigPath()} yet: fill in oauth and accounts in ${configFile}.`);
  }
  const made = setupConfig({
    language: 'en',
    vaultPath: vault,
    clientId: real.oauth?.clientId ?? 'PASTE-CLIENT-ID.apps.googleusercontent.com',
    clientSecret: real.oauth?.clientSecret ?? 'PASTE-CLIENT-SECRET',
    account: 'personal',
  });
  if (!made.config) throw new Error(`setup settings not valid: ${JSON.stringify(made.errors)}`);
  const config: any = { ...made.config, stateDir: path.join(dir, 'state'), refreshMinutes: 1 };
  if (Array.isArray(real.accounts) && real.accounts.length) {
    config.accounts = real.accounts.map((a: any) => ({
      ...a,
      calendars: (a.calendars ?? []).map(({ notes, titleRules, ...c }: any) => (notes === 'ignore' ? { ...c, notes } : c)),
    }));
  }
  await fs.writeFile(configFile, JSON.stringify(config, null, 2) + '\n');
  console.log(`Settings written: ${configFile}`);
} else {
  console.log(`Settings kept: ${configFile}`);
}

const { config, errors } = validateConfig(JSON.parse(await fs.readFile(configFile, 'utf8')));
if (!config) throw new Error(`${configFile} is not valid: ${errors.map((e) => e.message).join('; ')}`);
const v = config.vault;
if (path.resolve(config.vaultPath) !== path.resolve(vault)) {
  console.log(`${configFile} is for another vault (${config.vaultPath}), from an older dev:vault: run npm run dev:vault -- --fresh.`);
  process.exit(1);
}

if (!existsSync(path.join(vault, '.obsidian'))) {
  // Obsidian's core settings, as the vault check asks (community plugins are left to Obsidian: install them there).
  const obs = path.join(vault, '.obsidian');
  await fs.mkdir(obs, { recursive: true });
  const json = (name: string, value: unknown) => fs.writeFile(path.join(obs, name), JSON.stringify(value, null, 2));
  await json('core-plugins.json', { templates: true, 'daily-notes': true, 'file-explorer': true, search: true });
  await json('templates.json', { folder: v.templatesFolder });
  await json('daily-notes.json', { folder: v.dailyFolder, format: v.dailyFormat, template: v.dailyTemplate.replace(/\.md$/i, '') });
  await json('app.json', { newFileLocation: 'folder', newFileFolderPath: v.inboxFolder, alwaysUpdateLinks: true, attachmentFolderPath: './_files' });

  // The folders (NotesBook never creates them), and the monthly notes' templates (a user writes their own).
  const folders = [v.dailyFolder, v.templatesFolder, v.inboxFolder, v.tasksFolder, v.reviewsFolder, v.mediaFolder, v.peopleFolder, v.phone.folder];
  for (const note of [v.trainingLog.note, ...v.monthlyNotes.map((m) => m.note)]) folders.push(path.posix.dirname(note));
  for (const f of folders) if (f && f !== '.') await fs.mkdir(vaultFile(vault, f), { recursive: true });
  for (const t of [v.trainingLog.template, ...v.monthlyNotes.map((m) => m.template)]) if (t) await write(vaultFile(vault, t), '# {{date:MMMM YYYY}}\n\n');

  // A training log entry for yesterday.
  const yesterday = ymd(new Date(Date.now() - 86_400_000));
  await write(vaultFile(vault, forMonth(v.trainingLog.note, yesterday.slice(0, 7))), `# Training ${yesterday.slice(0, 7)}\n\n### ${yesterday} · Strength\nEnergy: 4/5\n`);

  // Everything the vault check can add: templates, the habits and Home notes, the hubs.
  const ids = (await checkVault(config)).map((i) => i.fix).filter((f): f is string => !!f);
  const preview = await previewFixes(config, ids);
  const applied = await applyFixes(config, ids, Object.fromEntries(preview.map((p) => [p.path, p.version])), path.join(dir, 'backups'));
  if (!applied.ok) throw new Error(`Fix all failed: ${applied.changed.join(', ')}`);
  console.log(`Example vault created: ${vault} (${applied.applied.length} notes and templates from the vault check)`);
} else {
  console.log(`Example vault already exists: ${vault}  (use --fresh to start again)`);
}

const left = (await checkVault(config)).filter((i) => i.status === 'warn').map((i) => `  - ${i.title}`);
console.log(left.length ? `The vault check still lists (do these in Obsidian, if you open the vault there):\n${left.join('\n')}` : 'The vault check is all green.');
console.log(`
Try it:
  npm run once -- --dev --dry-run
  npm run once -- --dev
  node src/cli.ts run --dev`);
