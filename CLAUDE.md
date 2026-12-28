# NotesBook: notes for Claude

This repository is public. CONTRIBUTING.md covers running, testing and the commit style; read it first.

## Never commit personal data

- No real person's name, email or account in code, tests, docs, screenshots or commit messages. The one exception is
  the contact address in CODE_OF_CONDUCT.md.
- No real calendar or task list IDs, calendar names, vault paths or folder names from the maintainer's own vault.
  Examples use neutral names: `personal`, `work`, `Book Club`, `C:\Users\YOU\...`, fake IDs like `abc123`.
- No secrets: OAuth client IDs and secrets, tokens, signing keys or `release.properties`. Test values are obvious
  fakes (`GOCSPX-super-secret-value`).
- Screenshots come only from `npm run pictures` (a made-up notebook) or from the example vault made by plain
  `npm run dev:vault` (a made-up account), never from a real vault and never from one made with `--real-google`, whose screens show real accounts and email addresses.
  `npm run dev:vault` warns when the example setup holds real accounts.
- The maintainer's own words to keep out are listed in `CLAUDE.local.md`, which is not committed. Before each
  commit, search the staged changes for them (`git diff --cached`) and for the kinds above.
- Keep the docs guard passing: the test in `test/settings.test.ts` that checks the guides, the README and
  CONTRIBUTING.md hold no one's own vault or accounts. Don't weaken it to make a change pass; change the text.

## Working here

- Node 24 runs the `.ts` files directly: `npm test` and `npx tsc` before every commit. Android: `gradlew.bat test` in
  `android/`.
- Try changes on the example vault (`npm run dev:vault`, then `node src/cli.ts run --dev`), never on a real vault.
- The background service runs from this folder (`npm run startup:status`). After changing service code, restart it:
  `node scripts/startup.ts stop`, then `node scripts/startup.ts start`.
