// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import os.notesbook.health.log.Divider

/** How many of a folder's notes show before "Show all". */
internal const val FEW = 6

/** A section's notes by their folders, only listed. [see]: the ones to show of a folder's, in their order. */
internal fun Notebook.noteLists(v: Shown, d: Divider, listed: List<DayVault.Listed>, see: (List<DayVault.Listed>) -> List<DayVault.Listed> = { it }) = context.run {
    val folders = listed.groupBy { it.folder.removePrefix(d.folder).trim('/') }
    // The divider's own notes first, then its folders as they're numbered; the days', the latest first.
    val order = folders.keys.sortedWith { a, b -> ScreenText.natural(a, b) }.let { all -> if (d.kind == "calendar") all.filter { it.isEmpty() } + all.filter { it.isNotEmpty() }.reversed() else all }
    for (folder in order) {
        val notes = see(folders.getValue(folder).sortedWith(if (d.kind == "calendar") compareByDescending { it.name } else compareByDescending<DayVault.Listed> { it.changed / 60_000 }.thenComparator { a, b -> ScreenText.natural(a.name, b.name) }))
        if (notes.isEmpty()) continue
        if (folder.isNotEmpty()) heading(folder.replace("/", " / "))
        val all = folder in opened || notes.size <= FEW + 1
        for (n in if (all) notes else notes.take(FEW)) page.addView(row(n.name) { openToRead(d, n) }, column(if (n === notes[0]) 8 else 0))
        if (!all) page.addView(row("${words.showAll} (${notes.size})", C.accent) { opened += folder; redraw(v) }, column())
    }
}
