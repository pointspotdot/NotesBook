# Building and releasing

For maintainers. How to build the phone app and the installer, the release signing key, and making a GitHub release.

## The phone app

`android/` holds the app (`os.notesbook.health`), in Kotlin. Build it on the PC, in PowerShell, from the repository
folder (the first build downloads what it needs):

```powershell
cd android
$env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
.\gradlew.bat test assembleRelease
```

Gradle needs to know where the Android SDK is. Opening `android/` once in Android Studio writes it to
`android/local.properties` (not committed, as it's this PC's path). Without Android Studio, create that file with one
line, `sdk.dir=C\:/Users/<you>/AppData/Local/Android/Sdk`, or set `ANDROID_HOME` to that folder.

The APK is in `android/app/build/outputs/apk/release/`. The settings page's **Copy the app** copies it to
the APK folder (General screen).

Every APK for a phone is a release build, signed with the release key below. The debug build (`assembleDebug`) is only
for development and is never installed on a phone: an APK signed with another key can't update the installed app.

The file formats the app writes are shared with the service: `test/fixtures/phone-log.md` and
`test/fixtures/phone-status.md` are checked by both the app's tests (it must write exactly that) and the service's
tests (they must read it).

### The signing key

The key lives outside the repository, in `%LOCALAPPDATA%\notesbook-os\keys\`:

- `notesbook-release.jks`: the key itself;
- `release.properties`: where the key is and its passwords, read by the build:

  ```properties
  storeFile=C:/Users/<you>/AppData/Local/notesbook-os/keys/notesbook-release.jks
  storePassword=<the keystore password>
  keyAlias=notesbook
  keyPassword=<the key password>
  ```

Without `release.properties`, `assembleRelease` stops and says so.

To create a key (once), in PowerShell; choose a password when it asks, then write `release.properties` as above:

```powershell
New-Item -ItemType Directory -Force "$env:LOCALAPPDATA\notesbook-os\keys"
& "C:\Program Files\Android\Android Studio\jbr\bin\keytool.exe" -genkeypair -v -keystore "$env:LOCALAPPDATA\notesbook-os\keys\notesbook-release.jks" -alias notesbook -keyalg RSA -keysize 4096 -validity 36500 -dname "CN=NotesBook"
```

**Back it up**, both files, somewhere that isn't this PC: a password manager (as attachments) or a USB stick kept
safe. If the key is lost, no later version can update the installed app: everyone would have to uninstall it, install
the new one, and choose the folder and grant access again. Never put the key in the repository or a vault.

To check a built APK's signature:

```powershell
& "$env:LOCALAPPDATA\Android\Sdk\build-tools\36.0.0\apksigner.bat" verify --print-certs android\app\build\outputs\apk\release\app-release.apk
```

## Icons

The icons come from the SVGs in `assets/logo`. After changing one, run `node scripts/build-icons.mjs` (it draws the
PNGs with headless Chrome or Edge) and commit what it writes: the Android launcher icons and logo
(`android/app/src/main/res`) and the tray icons (`assets/logo/tray`).

## The installer

```powershell
npm run build:installer      # build\installer\NotesBook-Setup-<version>.exe
```

It needs [Inno Setup 6](https://jrsoftware.org/isinfo.php) and the release APK. It downloads the official Node.js for
Windows (cached in `build/cache`), checks it against nodejs.org's `SHASUMS256.txt`, copies `src/`, `scripts/` and
`docs/` without development files, and compiles `installer/notesbook.iss`.

It also compiles `NotesBook.exe` (`installer/NotesBook.cs`), with the C# compiler that comes with Windows. The shortcuts
open it, and all it does is start the app's Node.js without a console window. It isn't signed: where Windows refuses to
run it, or when a new version doesn't start, `scripts/startup.ts` writes the shortcuts with `wscript.exe` and
`run-hidden.js` instead, as they are for a copy run from the repository.

The installer installs per user (no administrator rights) into `%LOCALAPPDATA%\Programs\NotesBook`, adds the Start menu
entries and the startup shortcut, and starts the service. Uninstalling asks whether to delete the settings, sign-ins and
state too; the vault is never touched.

To try the installer on a PC that has NotesBook, `npm run build:installer -- --test` builds
`NotesBook-Test-Setup-<version>.exe`: a separate "NotesBook Test", whose uninstaller never deletes the real settings.
Run it with folders of its own in the environment (`APPDATA`, `LOCALAPPDATA`, `USERPROFILE`, `NOTESBOOK_STARTUP_DIR` and
`NOTESBOOK_START_MENU_DIR`) and with `/DIR=`; without them, it would use the real settings and shortcuts.

## The wiki

Its pages and pictures are in `docs/wiki`: change them here, then copy the folder over a clone of
`https://github.com/pointspotdot/NotesBook.wiki.git` and push it. The pictures come from an example notebook, never a
real one.

## A release

```powershell
npm run release              # both builds, then a draft GitHub release with gh
```

1. Raise the version in `package.json`, and the phone app's in `android/app/build.gradle.kts` (`versionCode` and
   `versionName`).
2. Commit and push. `npm run release` refuses uncommitted changes, an unpushed commit, a commit whose CI didn't pass
   (or is still running), or an existing tag. `--skip-ci` releases anyway, for an emergency.
3. It builds the app (and checks its signature with `apksigner`), builds the installer, and creates a **draft**
   release `v<version>` with both files, using the GitHub CLI (`gh`, signed in). Options: `-- --notes <file.md>`,
   `-- --publish`, `-- --skip-apk` (see `scripts/release.ts`).
4. Check the draft on GitHub and publish it. From then on, the daily update checks see it.

The update checks ask anonymously, so they only see the releases of a public repository: a private copy's checks say
they can't read them.

The saved update check carries a format number (`CHECK_FORMAT` in `src/updates.ts`). When a version starts relying on
something new in it (the phone APK's checksum, at format 2), raise it: copies that update then check again at once,
instead of keeping an older check for up to a day.

**Update now** (on the Overview, for an installed copy) downloads the new installer from GitHub, checks it against the
release's SHA-256 digest, keeps the current version in `NotesBook.previous`, installs silently and restarts the
service. If the new version doesn't answer within 60 seconds, the previous one is put back.
