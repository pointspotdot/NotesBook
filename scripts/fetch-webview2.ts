// SPDX-License-Identifier: GPL-3.0-or-later
// fetch-webview2.ts
// Fetches Microsoft's WebView2 SDK, for the settings window (scripts/settings-window.ps1), into webview2/:
//
//   npm run webview2
//
// 1. The NuGet package Microsoft.Web.WebView2 of WEBVIEW2_VERSION, from nuget.org, checked against its SHA-512 (the
//    one nuget.org lists for that version, written here). Kept in build/cache, so it's downloaded once.
// 2. Only what the window needs: the .NET Framework DLLs (Windows PowerShell 5.1 runs on .NET Framework), the
//    64-bit loader, and the license.
// 3. Each DLL's Authenticode signature must be valid and Microsoft's; otherwise nothing is kept.
//
// The installer bundles webview2/ (scripts/build-installer.ts runs this first). Without it, the settings open in the
// browser, as before. The WebView2 Runtime itself (the engine) comes with Windows 11 and Microsoft Edge, and Microsoft
// updates it: nothing of it is bundled.

import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const WEBVIEW2_VERSION = '1.0.4370.26';
/** nuget.org's SHA-512 of microsoft.web.webview2.<WEBVIEW2_VERSION>.nupkg (base64). Change it with the version. */
const WEBVIEW2_SHA512 = '6y+vmgBDP/1YeSZiQt9JRSj3w5ffdiL/uu/SwIQ3hSgyvqcnRGunhOvwGGG5WOrDp150G6MP8JjRG8AtW5FZ5w==';

/** The package's files the window uses, and where they go in webview2/. */
export const WEBVIEW2_FILES: Record<string, string> = {
  'lib/net462/Microsoft.Web.WebView2.Core.dll': 'Microsoft.Web.WebView2.Core.dll',
  'lib/net462/Microsoft.Web.WebView2.WinForms.dll': 'Microsoft.Web.WebView2.WinForms.dll',
  'runtimes/win-x64/native/WebView2Loader.dll': 'WebView2Loader.dll',
  'LICENSE.txt': 'LICENSE.txt',
};

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const webview2Dir = (app = repo) => path.join(app, 'webview2');

export async function fetchWebView2(): Promise<string> {
  const target = webview2Dir();
  const stamp = path.join(target, 'VERSION');
  if (existsSync(stamp) && (await fs.readFile(stamp, 'utf8')).trim() === WEBVIEW2_VERSION && Object.values(WEBVIEW2_FILES).every((f) => existsSync(path.join(target, f)))) {
    return target;
  }
  const cache = path.join(repo, 'build', 'cache');
  const nupkg = path.join(cache, `microsoft.web.webview2.${WEBVIEW2_VERSION}.nupkg`);
  await fs.mkdir(cache, { recursive: true });
  if (!existsSync(nupkg)) {
    const url = `https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/${WEBVIEW2_VERSION}/microsoft.web.webview2.${WEBVIEW2_VERSION}.nupkg`;
    console.log(`Downloading the WebView2 SDK ${WEBVIEW2_VERSION} (${url})…`);
    const res = await fetch(url, { signal: AbortSignal.timeout(300_000) });
    if (!res.ok) throw new Error(`${url}: ${res.status}`);
    await fs.writeFile(nupkg, Buffer.from(await res.arrayBuffer()));
  }
  const actual = createHash('sha512').update(await fs.readFile(nupkg)).digest('base64');
  if (actual !== WEBVIEW2_SHA512) {
    await fs.rm(nupkg);
    throw new Error(`The WebView2 package doesn't match its SHA-512 (expected ${WEBVIEW2_SHA512}, got ${actual}): deleted, not used.`);
  }
  console.log('  SHA-512 matches nuget.org');

  // Unpacked next to the target, checked, then put in place: a failed check leaves no DLL behind.
  const temp = `${target}.new`;
  await fs.rm(temp, { recursive: true, force: true });
  await fs.mkdir(temp, { recursive: true });
  const script =
    'Add-Type -AssemblyName System.IO.Compression.FileSystem; $z = [IO.Compression.ZipFile]::OpenRead($env:NB_ZIP); ' +
    'try { foreach ($pair in ($env:NB_FILES -split ";")) { $from, $to = $pair -split "=", 2; $e = $z.GetEntry($from); ' +
    'if (-not $e) { throw "The package has no $from" }; [IO.Compression.ZipFileExtensions]::ExtractToFile($e, (Join-Path $env:NB_DIR $to), $true) } } ' +
    'finally { $z.Dispose() }; ' +
    // Each DLL: a valid Authenticode signature, by Microsoft.
    'foreach ($d in Get-ChildItem -LiteralPath $env:NB_DIR -Filter *.dll) { $s = Get-AuthenticodeSignature -LiteralPath $d.FullName; ' +
    'if ($s.Status -ne "Valid" -or $s.SignerCertificate.Subject -notmatch "O=Microsoft Corporation") { throw "$($d.Name): not signed by Microsoft ($($s.Status))" } }';
  try {
    execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
      env: { ...process.env, NB_ZIP: nupkg, NB_DIR: temp, NB_FILES: Object.entries(WEBVIEW2_FILES).map(([a, b]) => `${a}=${b}`).join(';') },
      stdio: 'inherit',
    });
  } catch (e) {
    await fs.rm(temp, { recursive: true, force: true });
    throw new Error(`The WebView2 SDK was not kept: ${(e as Error).message}`);
  }
  console.log('  the DLLs are signed by Microsoft');
  await fs.writeFile(path.join(temp, 'VERSION'), WEBVIEW2_VERSION + '\n');
  await fs.rm(target, { recursive: true, force: true });
  await fs.rename(temp, target);
  console.log(`WebView2 SDK ${WEBVIEW2_VERSION}: ${path.relative(repo, target)}\\`);
  return target;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await fetchWebView2();
  } catch (e) {
    console.error(`Error: ${(e as Error).message}`);
    process.exitCode = 1;
  }
}
