# Contributing to NotesBook

Thank you for helping. This page is short on purpose: how to run NotesBook from the repository, the tests, the commit
style, and the one rule that matters most. By taking part you agree to the [Code of Conduct](CODE_OF_CONDUCT.md).

## The rule: never write to a real vault in development

NotesBook writes into an Obsidian vault and into Google. While developing, use the **development vault** in your temp
folder, never your own vault, settings or Google data:

```powershell
npm run dev:vault                  # creates %TEMP%\notesbook-os-dev: an example vault, its settings and state
npm run once -- --dev --dry-run    # what a refresh would do; changes nothing
npm run once -- --dev              # one refresh, on the development vault
node src/cli.ts run --dev          # the service, on the development vault
```

`--dev` refuses to run if that settings file's vault isn't inside the temp folder. Prefer `--dry-run`, and test
against the development vault and tests' temporary folders.

The example setup has a made-up account (`example`) and Google client, so nothing of yours shows on its screens:
screenshots come from it. It can't sign in to Google, so its agenda has no events or tasks. Linear isn't connected in it
either, even when it is in your real setup: a key you enter there is kept with the example's state, and screenshots then
show whose it is.

To try Google itself, `npm run dev:vault -- --fresh --real-google` copies your real Google client and accounts instead.
Sign-ins are shared with your real setup, so a dev run then reads and can write your real calendars and tasks (keep that
to what you're testing), and its settings screens show your accounts and email addresses: never take screenshots of it.

## Running it

Requires Windows and **Node 24** (it runs the TypeScript sources directly). No runtime dependencies.

```powershell
npm install                  # TypeScript and Node's types, for the type check
npm start                    # the service, with the tray icon; with no settings yet, the setup page opens
npm run settings             # open the settings window of the running service
npm run webview2             # once: Microsoft's WebView2 SDK, for the settings window (else: the browser)
```

`npm run webview2` downloads the WebView2 SDK package from nuget.org, checks it against the SHA-512 in
`scripts/fetch-webview2.ts` and Microsoft's signature on each DLL, and keeps only what the window loads in `webview2\`
(not committed). `npm run build:installer` does it too.

The real settings are in `%APPDATA%\notesbook-os\config.json`, and state, sign-ins and the log in
`%LOCALAPPDATA%\notesbook-os`. `config.example.json` shows the settings file's shape. The sign-ins are encrypted with
Windows' data protection for your user (`src/secrets.ts`): open them through NotesBook, not by hand.

After a `git pull` (or changing code the service runs), the running service keeps its old code. Within a minute the
tray icon offers **Restart NotesBook (updated)**; or `npm run startup:stop`, then `npm run startup:start`. A
development service (`--dev`) and the real one share the tray icon's slot: the second one started has no tray icon.

## Tests

```powershell
npm test                     # the service's tests (node:test)
npm run typecheck            # tsc
```

The phone app, in `android/` (needs Android Studio's JDK):

```powershell
cd android
$env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
.\gradlew.bat test
```

Every change comes with tests, and both suites pass before a commit. GitHub runs them too, with the type check, on
every pull request and every push to main (`.github/workflows/ci.yml`: the service on Windows, the phone app on
Linux): a pull request is merged only when they pass, and `npm run release` refuses a commit whose run didn't pass.
The phone app's file formats are shared with the service through `test/fixtures/`: both sides' tests check them.
Some tests use Windows itself (the sign-ins' encryption, PowerShell), so the service's suite runs on Windows only.
The workflow's actions are pinned to a commit; Dependabot (`.github/dependabot.yml`) opens a weekly pull request when
any of them has a new version. Read what changed before merging it.

## Where things go

- **Something new in a note or template** (a property, a pair of markers): don't make it a manual step. Add it to the
  requirements in `src/settings/vaultRequirements.ts`, so existing vaults get it as a fixable ⚠️ in the vault check.
- **Text NotesBook writes into the vault** goes in `src/i18n.ts`, in every language.
- **The guides** in `docs/` are also in Portuguese, in `docs/pt/`, with the same headings in the same order (a test checks
  that the two match): change both.
- **The notebook's page** (`notebook.js`) is being taken apart, a page at a time: each goes to a module of its own
  (`healthpage.js`, `taskspage.js`, `issuespage.js`, `projectspage.js`, `craftspage.js`, `recipespage.js`,
  `cookpage.js`, `shelfpage.js`, `peoplepage.js`, `spiritpage.js`, `gamespage.js`, `areaspage.js`, `inboxpage.js`,
  `homepage.js`, `calendarpage.js`, `weekpage.js`, `todaypage.js` with `todaypeople.js` and `todaymedia.js`,
  `notepage.js` with `fieldparts.js`, `notepdf.js` and `notedrawn.js`, `bookpage.js` with `bookbeside.js`,
  `lookpage.js` with `sectionrows.js` and `sectionforms.js`, `listpage.js`, `miscpage.js`), with a function for each
  part. What pages share is in `notebookapp.js` (the notebook, its words, the page shown, the requests),
  `notebookdates.js`, `notebooklinks.js` and `notebookparts.js` (the pieces they are made of; `taskparts.js`,
  `linearparts.js`, `projectparts.js`, `craftparts.js`, `recipeparts.js`, `titleparts.js`, `personparts.js`,
  `habitparts.js`, `deckparts.js` and `gameparts.js` for theirs, `foldertop.js` at the top of a section,
  `filterbar.js` above a list, `filedialog.js` to file notes, `inboxparts.js` to write one down, `dropdown.js` for a
  menu, `notewriting.js` for what the box a note is written in does with the vault, `noteplace.js` to rename, move or
  delete one, `typedialog.js` for another kind of project). These have `// @ts-check` and their types in comments:
  `test/pageTypes.test.ts` checks those in `tsconfig.page.json`, and `test/fakePage.ts` lets a test draw a page and
  click in it.
- **The phone app's notebook** (`MainActivity.kt`) is being taken apart too, a page at a time: each goes to a class of
  its own (`HabitsPage.kt`, `InboxPage.kt`, `TrashPage.kt` and so on), a `NotebookPage`, which asks the notebook only
  for what `Notebook.kt` says. The colours, texts, buttons and windows all pages are made of are in `Pieces.kt`, a
  note's bold, links and boxes in `RichText.kt`, what folds in `Folding.kt`, what is shown as a list or as cards in
  `ListOrCards.kt`, a page's tabs in `Tabs.kt`, the sections' below it in `SectionTabs.kt`, the bar above it in
  `TopBar.kt`, notes only listed in `NoteLists.kt`, the fields a list is chosen by in `Filters.kt`, the covers in
  `Covers.kt`, a month's days in `Months.kt`, the status of what is on the go in `OnTheGo.kt`, how a day is said in
  `Dates.kt` and a day's health in `HealthSays.kt`, its habits in `HabitChips.kt`, its media in `DayMedia.kt`, picking a
  day or an hour in `DayPicker.kt` and a task's in `DueOn.kt`, who something is with in `WhoPen.kt`, the names offered
  while one is written in `Offers.kt`, what opens in another app in `OpenOutside.kt`, the photos and files put in a note
  in `Attachments.kt`, what the + adds in `PlusButton.kt`, what makes a note in `NewNotes.kt` and takes it to its place
  in `Filing.kt`, and a box with a name and what is written of it in `TypedBox.kt`. What each page shows is read from
  the vault in `VaultReader.kt`, and what a section has is said in `Shown.kt`. A day is `DayPage.kt`. A note's own page
  is `ReadingPage.kt`, with what it says in `NoteBody.kt`, its fields in `NoteTop.kt`, its menu in `NoteMenu.kt` and
  what the vault says of it in `AboutNote.kt`; it is written in `WritingPage.kt`. What needs no screen goes in `log/` or
  `ScreenText.kt`, with tests.
- **The settings page** is plain JavaScript in `src/settings/static`, no build step: `page.js` starts it, and each
  screen is a module in `page/` (`core.js` holds what they share: `el`, `api`, the state). A name another module
  uses is exported and imported where it's used. The server serves `page/<name>.js` (lowercase letters only).
- **A secret kept on the PC** (a sign-in, an API key) goes through `src/secrets.ts`, encrypted for the Windows user:
  never a plain JSON file.
- **User-facing docs** are in `docs/` (they're also the settings page's Help; a new guide goes in `HELP_DOCS` in
  `src/settings/server.ts`). When a screen in a picture changes, `npm run pictures` takes the pictures of `docs/images`
  and `docs/wiki/images` again, from a made-up notebook (`scripts/pictures/notes.ts`): look at each one that changed
  before committing it. Any other screenshot comes only from the example setup that plain `npm run dev:vault` makes (a
  made-up account), never from a `--real-google` one.
- **Building the app and the installer, the signing key, releases:**
  [docs/dev/building-and-releasing.md](docs/dev/building-and-releasing.md).

## Commit style

- One change per commit, with its tests and docs.
- The subject says what changed, in plain English, starting with the area: `Agenda: events and tasks in two
  callouts`, `Phone app 0.9.0: …`. No prefixes like `feat:`.
- A body when the reason isn't obvious.
- Every source file starts with `SPDX-License-Identifier: GPL-3.0-or-later` in a comment.

## License

NotesBook is licensed under the GNU General Public License, version 3 or later. By contributing, you agree that your
contributions are licensed the same way. See [LICENSE](LICENSE).
