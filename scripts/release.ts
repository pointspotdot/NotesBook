// SPDX-License-Identifier: GPL-3.0-or-later
// release.ts
// Makes a GitHub release of this version: the PC installer and the phone app, as a draft to check and publish on GitHub.
//
//   npm run release [-- --notes <file.md>] [-- --publish] [-- --skip-apk] [-- --skip-ci]
//
// 1. Checks: the GitHub CLI (gh) signed in; no uncommitted changes; this commit pushed; its CI passed
//    (.github/workflows/ci.yml; --skip-ci to release anyway, saying so); no tag v<version> yet.
// 2. Builds the phone app (gradlew assembleRelease, release-signed: see docs/phone-app.md) unless --skip-apk, and checks
//    its signature with apksigner when the Android SDK has it.
// 3. Builds the installer (scripts/build-installer.ts).
// 4. gh release create v<version>: NotesBook-Setup-<version>.exe and NotesBook-<app version>.apk, with the notes
//    (--notes, or this version's commits). A draft unless --publish: the update check only sees published releases.
//
// The version is package.json's; the phone app's is android/app/build.gradle.kts's. Raise them before releasing.

import { execFileSync } from 'node:child_process';
import { existsSync, promises as fs, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RELEASES_REPO } from '../src/updates.ts';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const option = (name: string) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : undefined);
const version: string = JSON.parse(await fs.readFile(path.join(repo, 'package.json'), 'utf8')).version;
const tag = `v${version}`;
const out = path.join(repo, 'build', 'release');

const run = (file: string, argv: string[], opts: { cwd?: string; env?: NodeJS.ProcessEnv } = {}) =>
  execFileSync(file, argv, { cwd: opts.cwd ?? repo, env: opts.env ?? process.env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();
const fail = (message: string): never => {
  console.error(`Not released: ${message}`);
  process.exit(1);
};

// 1. Checks.
try {
  run('gh', ['auth', 'status']);
} catch {
  fail('the GitHub CLI (gh) is not installed or not signed in: https://cli.github.com/, then gh auth login.');
}
if (run('git', ['status', '--porcelain'])) fail('there are uncommitted changes.');
const head = run('git', ['rev-parse', 'HEAD']);
run('git', ['fetch', '--quiet', 'origin']);
if (!run('git', ['branch', '-r', '--contains', head])) fail('this commit is not pushed yet (git push).');
// CI on this very commit: every run of the CI workflow finished, and passed.
if (flag('skip-ci')) {
  console.warn('  --skip-ci: releasing without checking CI');
} else {
  const runs: { status: string; conclusion: string | null; url: string }[] = JSON.parse(
    run('gh', ['run', 'list', '--repo', RELEASES_REPO, '--workflow', 'ci.yml', '--commit', head, '--json', 'status,conclusion,url']),
  );
  if (!runs.length) fail("CI hasn't run on this commit (push it to main, or wait for it to start).");
  const failed = runs.find((r) => r.status === 'completed' && r.conclusion !== 'success');
  if (failed) fail(`CI failed on this commit: ${failed.url}`);
  if (runs.some((r) => r.status !== 'completed')) fail('CI is still running on this commit: try again when it has finished.');
  console.log('  CI passed on this commit');
}
if (run('git', ['tag', '--list', tag])) fail(`the tag ${tag} exists already: raise the version in package.json.`);

// 2. The phone app.
const apkDir = path.join(repo, 'android', 'app', 'build', 'outputs', 'apk', 'release');
// Both Gradle and apksigner need Java: without JAVA_HOME, Android Studio's own.
const studioJbr = 'C:\\Program Files\\Android\\Android Studio\\jbr';
const javaEnv = { ...process.env, JAVA_HOME: process.env.JAVA_HOME ?? (existsSync(studioJbr) ? studioJbr : undefined) };
if (!flag('skip-apk')) {
  console.log('Building the phone app (assembleRelease)…');
  // By its full path: cmd doesn't look in the current folder when NoDefaultCurrentDirectoryInExePath is set.
  const android = path.join(repo, 'android');
  execFileSync('cmd.exe', ['/c', path.join(android, 'gradlew.bat'), 'assembleRelease'], { cwd: android, env: javaEnv, stdio: 'inherit' });
}
const meta = JSON.parse(await fs.readFile(path.join(apkDir, 'output-metadata.json'), 'utf8').catch(() => 'null'));
const built = meta?.elements?.[0];
if (!built?.outputFile) fail('no release APK (build it, or leave out --skip-apk).');
const apkVersion: string = built.versionName;
const buildTools = path.join(process.env.LOCALAPPDATA ?? '', 'Android', 'Sdk', 'build-tools');
const apksigner = existsSync(buildTools)
  ? readdirSync(buildTools).sort().reverse().map((v) => path.join(buildTools, v, 'apksigner.bat')).find((f) => existsSync(f))
  : undefined;
if (apksigner) {
  run('cmd.exe', ['/c', apksigner, 'verify', path.join(apkDir, built.outputFile)], { env: javaEnv });
  console.log('  the APK is signed (apksigner verify)');
} else {
  console.warn('  apksigner not found: the signature was not checked');
}

// 3. The installer.
console.log('Building the installer…');
execFileSync(process.execPath, [path.join(repo, 'scripts', 'build-installer.ts')], { cwd: repo, stdio: 'inherit' });
const setup = path.join(repo, 'build', 'installer', `NotesBook-Setup-${version}.exe`);
if (!existsSync(setup)) fail(`${setup} was not made.`);

// 4. The release.
await fs.mkdir(out, { recursive: true });
const apk = path.join(out, `NotesBook-${apkVersion}.apk`);
await fs.copyFile(path.join(apkDir, built.outputFile), apk);
let notesFile = option('notes');
if (!notesFile) {
  const last = (() => {
    try {
      return run('git', ['describe', '--tags', '--abbrev=0', '--match', 'v[0-9]*']);
    } catch {
      return '';
    }
  })();
  const log = run('git', ['log', '--pretty=format:- %s', last ? `${last}..HEAD` : 'HEAD']);
  notesFile = path.join(out, `notes-${version}.md`);
  await fs.writeFile(notesFile, `## What changed\n\n${log}\n\nPhone app: ${apkVersion}.\n`);
}
console.log(`Creating the release ${tag} on ${RELEASES_REPO}${flag('publish') ? '' : ' (a draft)'}…`);
const url = run('gh', [
  'release', 'create', tag, setup, apk,
  '--repo', RELEASES_REPO, '--target', head, '--title', `NotesBook ${version}`, '--notes-file', notesFile,
  ...(flag('publish') ? [] : ['--draft']),
]);
console.log(`\n${url}\nNotesBook ${version} (phone app ${apkVersion}).${flag('publish') ? '' : ' Check it on GitHub, then publish it there: until then, no update check sees it.'}`);
