# Using NotesBook on your phone

How to do the everyday things in the Android app, and what it asks your permission for. To install it, or to look
something up, see [Phone app](phone-app.md).

The app shows the notes that are on your phone, so it also works with no internet and with the PC off. What needs the
internet, such as Google, Linear or covers, is done by the PC once your notes get there.

## Finding your way

- **At the bottom** are **Home**, **Today**, the last section you opened, and **More**, with all the sections.
- **Tap a note** to read it. **‹**, at its top, or going back on the phone, takes you to where you were.
- **The magnifying glass**, in the sections, finds notes by their name and by what they say.
- **The round arrow** looks at the notes again. **The gear** opens the settings.

## Writing

- **In today's note:** open **Today** and tap the box under **Notes**, or the pencil at the top.
  The box is there while you have written nothing.
- **In any other note:** open it and tap the pencil. **✓** saves it.
- **Something quick, from any app:** share it to **NotesBook inbox**. The widget's **＋** does the same from the home screen.
- **To rename, move, archive or delete a note:** open it and tap **⋯**.

## Adding something

Tap **+** at the top. In **Today** it offers a note, a task, something you read or watched, someone you were with and,
with Linear connected, an issue. In a section, it makes what that section holds: a recipe among the recipes, a project
among the projects.

## Habits and tasks

- **A habit with an empty circle** is ticked with a tap. One with a number or a word asks for it. The grey ones, such as
  steps, fill themselves in.
- **A task** is ticked in its circle. Tap its words to change them, its day, or who it is with. Tap an event
  to say who it is with.
- **History ›**, beside the habits, shows how each one has been going.

## Linear issues

With [Linear](linear.md) connected on the PC, and a note for each issue turned on there, the section with those notes
shows the issues by state. Tap the state to change it, or open the issue to change its priority, date or person.

## The same notes in Obsidian

Obsidian on the phone opens the same folder, so what you write in one shows in the other.

- **A habit** is a property at the top of the day's note: tick it, or write its number.
- **A task for Google** is a line such as `- [ ] Buy light bulbs #gtask/home`, with the tag of one of your lists.
- **An issue for Linear** is a line such as `- [ ] Fix the menu #linear`.
- **Don't write between the lines** that begin with `%% vault-sync`: the PC writes there again.

See [Using NotesBook in Obsidian](obsidian.md) for the rest.

## When something isn't there

- **A note from the PC is missing:** the app doesn't carry your notes, another program does, such as Syncthing. See that
  it's running on both sides.
- **Google or Linear doesn't have what I changed:** it goes when your notes have reached the PC and the PC has refreshed.
  With the PC off, it waits.
- **Steps or sleep are missing:** in the app's settings, under **Health Connect access**, each kind of data says whether
  it's allowed. The app that records it, such as Samsung Health, also has to write it to Health Connect.
- **A cover is missing:** the PC gets it. It shows once the PC has refreshed and your notes have synced.

## The permissions, and why

You can say no to everything except the folder, and the notebook still works.

| What Android asks | Why | If you say no |
| --- | --- | --- |
| **Install apps** from your browser or file manager | The app isn't in the Play Store: you install it from a file. You can turn this off again afterwards | The app can't be installed |
| **Access to a folder** | It's where your notes are. The app reads them, and writes what you type, tick or add. It sees only the folder you choose | There is nothing to show |
| **Health Connect:** steps, exercise, sleep and others | To fill in your habits. It asks only for the kinds of data your habits use, and for the period only if you follow your cycle. It reads them and never changes them | Those habits stay empty, or you write them yourself |
| **Health Connect, in the background** | To read them every 3 hours without you opening the app | They are read when you open the app |
| **Notifications** | For what needs you on the PC, and the notices you turn on in the app's settings | You get no notices |
| **Battery without restrictions**, which you choose yourself in Android's settings | So that Android doesn't delay or skip the reading in the background | It can come late |

**What it never asks for:**

- **Internet.** The app has no such permission, so it can't send your notes or your health data anywhere.
- **The camera or your photos.** To add a photo, the phone's own camera or gallery opens and gives the app only that one.
- **Your location, contacts or calendar.** Your events come from the PC, already written in the notes.

**Your health data is written in your notes' folder**, for the PC to read. It goes wherever that folder goes: your PC,
and any cloud or Git repository you sync it with.

**In Android's full list** there are a few more that it gives without asking: view network connections, run at startup,
prevent the phone from sleeping, and run a foreground service. They come with the Android library that runs the reading in
the background. Seeing whether there is a network is not using it: that would be the internet permission, which the app
doesn't have.

**To change your mind:** the folder and Health Connect are in the app's settings, under **Connection**. The rest is in
Android's settings, under **Apps → NotesBook**. To take back what you allowed in Health Connect, open **Health Connect →
App permissions → NotesBook**.
