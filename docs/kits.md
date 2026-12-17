# Kits

A **kit** is everything for one thing you come back to: a solo game, a course, a manual, a pattern book. It keeps
the source (usually a PDF), a page that says how to use it and where you stopped, and one note per time you use it
(a session, a lesson, a month of play). NotesBook doesn't run kits; this is a convention, with two templates to
start from.

## The layout

```text
Games/Lantern Keep/                       ← the kit's folder, named after it
├── Lantern Keep.md                       ← its index note (from the Kit template)
├── _files/
│   └── Lantern Keep.pdf                  ← the source
└── Sessions/                             ← its entries (from the Entry template, or the kit's own)
    ├── 2026-12-06 First night.md
    └── 2026-12-13 The north tower.md
```

- **The index note** has the same name as the folder. It says what the kit is, how to start, where you stopped,
  and links straight to the PDF's pages: `[[Lantern Keep.pdf#page=12|Random encounters]]` opens the PDF at page 12.
  Its **Entries** block lists every note whose `kit` property links to it.
- **The source** goes in a `_files` folder next to the index note. With Obsidian's **Files and links → Default
  location for new attachments → In subfolder under current folder → `_files`**, a PDF dropped onto the index note
  lands there by itself. The vault check shows this setting as information.
- **Entries** link back with a `kit` property (`kit: "[[Lantern Keep]]"`), so the index note can list them.
  A kit can have its own entry template (a journaling game might have one per in-game month); the generic one
  is **Entry**.

## The templates

The vault check offers to create two templates in the templates folder (as ℹ️ items: they're optional):

- **Kit**: `type: kit`, `system`, `source`, `status: in progress`; sections Where I left off, How to start, Quick
  reference (page links), Entries (a Dataview block) and My notes.
- **Entry**: `kit`, `date`; sections What happened and Where I left off.

They're made in the language NotesBook is set to (in Portuguese: Onde parei, Como começar…). With `status: in
progress` (or `em curso`) a kit is a project: today's agenda lists it with the filled lines of its **Where I left
off** (see How it works). Change the status to `paused` or `finished` when you put it aside.

Kits made from the templates as they were before had **Where I stopped**, which the agenda doesn't read. The vault
check shows them as a ⚠️, and its Fix renames the heading in the templates, the kits and their entries, and adds
`status: in progress` to the Kit template. A kit you already have keeps its properties: give it `status: in progress`
yourself if you're using it now.

To start a kit: make its folder, create the index note in it from **Kit** with the folder's name, drop the PDF onto
the note (it goes to `_files`), then fix the page numbers in Quick reference. For each session or lesson, create a
note from **Entry** (or the kit's own template) and set its `kit` property.

## Moving an existing project into a kit

Nothing has to move for links to keep working: Obsidian finds `[[Lantern Keep.pdf]]` wherever the PDF is.
The kit layout only puts things where you'll look for them. With **Automatically update internal links** on,
moving the index note or its entries keeps every link right.
