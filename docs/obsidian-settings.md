# Obsidian settings

Only if you use Obsidian: NotesBook works without it. With both, NotesBook works with the vault as Obsidian sees it. The easy way is
**Settings → Obsidian**, in the notebook: it shows what is missing, puts Obsidian's settings in place, turns on plugins
that are installed, and opens the others in Obsidian for you to install. **Vault check** checks everything below too, but
only reads Obsidian's settings. The folder and template names here are the defaults; use
yours from **Folders and notes**.

For what to do there each day, see [Using NotesBook in Obsidian](obsidian.md).

## What the notebook does, and what you do

In **Settings → Obsidian**:

- **Obsidian's settings:** the list shows what is different, and how it is now. Untick what you want to keep as it is. A
  copy of the old settings is kept in `%LOCALAPPDATA%\notesbook-os\backups`. Close Obsidian first if it has this
  notebook open.
- **NotesBook's look:** the days, habits and agenda as cards, and a note's title only once. It is a CSS snippet, called
  `notesbook-calendar`: turn it off in Obsidian, under **Settings → Appearance → CSS snippets**, if you prefer it plain.
- **The folder:** the first time, you open it yourself, with Obsidian's **Open folder as vault**.
- **Plugins:** only the ones your notes use are listed. **Install** opens a plugin in Obsidian, and you install and
  enable it there: plugins are other people's programs, so NotesBook never downloads them. The first time, Obsidian
  shows **Exit Restricted mode** instead: if you agree, choose it, and then **Install** in the notebook again.
- **Notes and templates** that are missing: you see them before they are added.

## Community plugins

Settings → **Community plugins** → turn off Restricted mode if asked → **Browse**, then install and enable:

- **Homepage**: set its homepage to your Home note (`Home`).
- **Dataview**: used by the hub notes, the media notes and the kits.
- **Heatmap Tracker**: the habit heatmaps in the habits note.
- **Advanced URI** (recommended when the vault sync has a command, such as Git; not needed with Syncthing): lets the
  phone app's **Open Home** also run that command, such as the Git plugin's **Commit-and-sync**. The vault check lists
  it only then.
- **Meld Encrypt** (optional): to encrypt private parts of notes.

### The vault's sync

For the phone app, the vault syncs between the PC and the phone with whatever **Vault sync** says (General screen):
**Syncthing** on the PC and the phone, the **Git** plugin, or something else. Syncthing syncs in the background; the
plugins sync **only while Obsidian is open**, on each side: see [Phone app](phone-app.md), "How the vault reaches the phone", and [Troubleshooting](troubleshooting.md).

## Core plugins and settings

Settings → **Core plugins**: turn on **Templates** and **Daily notes**. Then:

- Settings → **Templates** → Template folder location: `Templates`.
- Settings → **Daily notes**:
  - New file location: `Daily`
  - Date format: `YYYY-MM-DD`
  - Template file location: `Templates/Daily`
  - **Open daily note on startup: off.** NotesBook creates the daily notes; Obsidian creating them too would make
    duplicates and conflict copies.
- Settings → **Files and links** → Default location for new notes: **In the folder specified below** → `Inbox`.
- Settings → **Files and links** → **Automatically update internal links: on.** The agenda links each event to its
  note, and NotesBook only refreshes today's agenda: when you move or rename an event note, Obsidian updates the links
  in past days' notes.
- For [kits](kits.md) (optional): Settings → **Files and links** → Default location for new attachments → **In
  subfolder under current folder** → `_files`.

Do the same on the phone: Obsidian's settings sync with the vault, but check them once.

To see every plugin's settings, or to compare them with another PC's, use **Obsidian plugins** and **Export settings**
on the General screen: see [Moving to another PC](settings.md#moving-to-another-pc).

## Notes and folders NotesBook needs

The vault check lists what's missing, and most of it has a **Fix** button: it previews exactly what it will do, does
only that after you confirm, and keeps a backup of each file first (in `%LOCALAPPDATA%\notesbook-os\backups`). Most
fixes only add. A few change a line NotesBook wrote before, and the preview shows the line before and after.

- **The daily note template** (`Templates/Daily.md`): a property for each habit (and its level and `_manual`
  properties), the `reading`, `watching`, `playing` and `listening` lists, the `making` list (the projects you worked
  on), then the two lines `%% vault-sync:start agenda %%` and
  `%% vault-sync:end agenda %%`. NotesBook only fills properties that are already in a note.
- **The calendar event template** (`Templates/Calendar event.md`), with its properties (`date`, `time`, `location`,
  `calendar`, `event_id`, `event_status`) and the `evento` markers.
- **The habits note** (`Habits.md`), with the habits' targets and level thresholds as properties, and a Heatmap
  Tracker block for each checkbox or number habit.
- **The Home note** (`Home.md`), the weekly review and media templates, and the media hub.
- **The tasks folder** (`Tasks`, or `✅ Tasks` in a notebook made here), for the task lists' notes. NotesBook creates a missing list note itself.
- **Each folder a calendar's rule uses.** It is made with the first note that goes in it. Until then the
  vault check says it is missing.
- **The monthly notes' templates** (`Templates/Health month.md`, `Templates/Training month.md`): the setup makes them
  when you choose Health there. Otherwise write them yourself; any note works.

A property name with a colon typed into it (`"goal:"`) can't be read: the vault check finds it in the template and the
daily notes, and its Fix renames it (only the name changes; the value stays).
