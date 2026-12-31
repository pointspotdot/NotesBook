// SPDX-License-Identifier: GPL-3.0-or-later
// build-installer.ts
// Builds NotesBook-Setup-<version>.exe (installer/notesbook.iss, Inno Setup 6) into build/installer.
//
//   node scripts/build-installer.ts [--node-version 24.x.y] [--test]
//
// --test builds NotesBook-Test-Setup-<version>.exe instead: a separate "NotesBook Test", to try the installer on a PC
// that has NotesBook (docs/dev/building-and-releasing.md).
//
// 1. Node: the official win-x64 zip of this Node version (or --node-version), from nodejs.org, checked against that
//    release's SHASUMS256.txt. Kept in build/cache, so it's downloaded once. Only node.exe and its LICENSE are used.
// 2. The program: package.json, src, the scripts the installed program runs, the user docs, the logo, and the phone
//    app's release APK (built with the release key: run assembleRelease first), staged in build/installer/stage.
//    With them, the WebView2 SDK for the settings window (scripts/fetch-webview2.ts: from nuget.org, checked against
//    its SHA-512 and Microsoft's signature).
// 3. ISCC.exe compiles the installer. Inno Setup 6 must be installed (per user or for everyone).

import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildLauncher } from './build-launcher.ts';
import { fetchWebView2 } from './fetch-webview2.ts';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const build = path.join(repo, 'build');
const cache = path.join(build, 'cache');
const out = path.join(build, 'installer');
const stage = path.join(out, 'stage');
const args = process.argv.slice(2);
const test = args.includes('--test');
const nodeVersion = (args.includes('--node-version') ? args[args.indexOf('--node-version') + 1] : process.versions.node).replace(/^v/, '');
const version: string = JSON.parse(await fs.readFile(path.join(repo, 'package.json'), 'utf8')).version;

/** What the installed program needs, from the repository (folders whole, minus what's listed under skip). */
const PROGRAM = ['package.json', 'config.example.json', 'src', 'assets/logo', 'installer/notesbook.iss'];
const SCRIPTS = ['run-hidden.js', 'startup.ts', 'settings.ts', 'settings-window.ps1', 'tray.ps1', 'task-lists.ts', 'update.ts'];
const APK = path.join('android', 'app', 'build', 'outputs', 'apk', 'release');

async function download(url: string, to: string): Promise<void> {
  const res = await fetch(url, { signal: AbortSignal.timeout(300_000) });
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  await fs.writeFile(to, Buffer.from(await res.arrayBuffer()));
}

/** node.exe of nodeVersion, checked against its SHASUMS256.txt. */
async function nodeExe(): Promise<{ exe: string; license: string }> {
  const name = `node-v${nodeVersion}-win-x64`;
  const dir = path.join(cache, name);
  const exe = path.join(dir, 'node.exe');
  const license = path.join(dir, 'LICENSE');
  if (existsSync(exe) && existsSync(license)) return { exe, license };
  await fs.mkdir(cache, { recursive: true });
  const base = `https://nodejs.org/dist/v${nodeVersion}`;
  const zip = path.join(cache, `${name}.zip`);
  console.log(`Downloading Node ${nodeVersion} (${base}/${name}.zip)…`);
  const sums = await (await fetch(`${base}/SHASUMS256.txt`, { signal: AbortSignal.timeout(60_000) })).text();
  const expected = new RegExp(`^([0-9a-f]{64})\\s+${name}\\.zip$`, 'm').exec(sums)?.[1];
  if (!expected) throw new Error(`SHASUMS256.txt of Node ${nodeVersion} doesn't list ${name}.zip`);
  if (!existsSync(zip)) await download(`${base}/${name}.zip`, zip);
  const actual = createHash('sha256').update(await fs.readFile(zip)).digest('hex');
  if (actual !== expected) {
    await fs.rm(zip);
    throw new Error(`${name}.zip doesn't match its checksum (expected ${expected}, got ${actual}): deleted, not used.`);
  }
  console.log('  checksum matches SHASUMS256.txt');
  // Only node.exe and LICENSE, through .NET (paths in the environment, not in the command).
  await fs.mkdir(dir, { recursive: true });
  const script =
    'Add-Type -AssemblyName System.IO.Compression.FileSystem; $z = [IO.Compression.ZipFile]::OpenRead($env:NB_ZIP); ' +
    'foreach ($n in @("node.exe", "LICENSE")) { $e = $z.GetEntry("$env:NB_NAME/$n"); [IO.Compression.ZipFileExtensions]::ExtractToFile($e, (Join-Path $env:NB_DIR $n), $true) }; $z.Dispose()';
  execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { env: { ...process.env, NB_ZIP: zip, NB_NAME: name, NB_DIR: dir }, stdio: 'inherit' });
  return { exe, license };
}

async function copy(from: string, to: string) {
  await fs.mkdir(path.dirname(to), { recursive: true });
  await fs.cp(from, to, { recursive: true });
}

function iscc(): string {
  const candidates = [
    process.env.ISCC,
    path.join(process.env.LOCALAPPDATA ?? '', 'Programs', 'Inno Setup 6', 'ISCC.exe'),
    path.join(process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)', 'Inno Setup 6', 'ISCC.exe'),
    path.join(process.env.ProgramFiles ?? 'C:\\Program Files', 'Inno Setup 6', 'ISCC.exe'),
  ];
  const found = candidates.find((c) => c && existsSync(c));
  if (!found) throw new Error('Inno Setup 6 (ISCC.exe) not found: install it from https://jrsoftware.org/isdl.php, or set ISCC to its path.');
  return found;
}

const compiler = iscc(); // before any download: fail early
const node = await nodeExe();
const webview2 = await fetchWebView2();

console.log('Staging the program…');
await fs.rm(stage, { recursive: true, force: true });
for (const p of PROGRAM) await copy(path.join(repo, p), path.join(stage, p));
for (const s of SCRIPTS) await copy(path.join(repo, 'scripts', s), path.join(stage, 'scripts', s));
for (const d of await fs.readdir(path.join(repo, 'docs'), { withFileTypes: true })) {
  // The guides (the help pages); not docs/dev (developer notes) or docs/images (the screenshots, for GitHub).
  if (d.isFile() && d.name.endsWith('.md')) await copy(path.join(repo, 'docs', d.name), path.join(stage, 'docs', d.name));
}
await copy(path.join(repo, 'docs', 'pt'), path.join(stage, 'docs', 'pt')); // the same guides in Portuguese
await copy(path.join(repo, 'docs', 'snippets'), path.join(stage, 'docs', 'snippets')); // the look in Obsidian (src/obsidian.ts)
for (const f of ['LICENSE', 'THIRD-PARTY-NOTICES', 'README.md']) if (existsSync(path.join(repo, f))) await copy(path.join(repo, f), path.join(stage, f));
// What the shortcuts open.
await buildLauncher(path.join(stage, 'NotesBook.exe'), version);
await copy(node.exe, path.join(stage, 'node', 'node.exe'));
await copy(node.license, path.join(stage, 'node', 'LICENSE'));
// The settings window's WebView2 SDK (checked by fetch-webview2.ts): its DLLs, LICENSE.txt and VERSION.
await copy(webview2, path.join(stage, 'webview2'));
// The phone app, where the Phone screen looks for it (apkInfo).
const meta = JSON.parse(await fs.readFile(path.join(repo, APK, 'output-metadata.json'), 'utf8').catch(() => 'null'));
const apk = meta?.elements?.[0]?.outputFile;
if (!apk) throw new Error('No release APK: build it first (cd android; .\\gradlew.bat assembleRelease).');
await copy(path.join(repo, APK, 'output-metadata.json'), path.join(stage, APK, 'output-metadata.json'));
await copy(path.join(repo, APK, apk), path.join(stage, APK, apk));
const apkVersion: string = meta.elements[0].versionName;

console.log(`Compiling the installer (Inno Setup: ${compiler})…`);
execFileSync(compiler, ['/Qp', ...(test ? ['/DTest'] : []), `/DAppVersion=${version}`, `/DStage=${stage}`, `/DOutDir=${out}`, path.join(repo, 'installer', 'notesbook.iss')], { stdio: 'inherit' });
const setup = path.join(out, `NotesBook${test ? '-Test' : ''}-Setup-${version}.exe`);
const size = (await fs.stat(setup)).size;
console.log(`\n${setup} (${(size / 1048576).toFixed(1)} MB): NotesBook ${version}, Node ${nodeVersion}, phone app ${apkVersion}.`);
