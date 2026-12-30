// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.app.AlertDialog
import android.widget.LinearLayout
import java.time.ZoneId
import os.notesbook.health.log.Trash

/** The deleted notes. */
internal data class Binned(val notes: List<Trash.Gone>) : Shown

/** The deleted notes: each to read, and to put back where it was, or in a folder when that isn't known. */
internal class TrashPage(notebook: Notebook) : NotebookPage(notebook) {
    fun show(v: Binned) {
        val w = words.trash
        title("🗑️ ${w.trash}")
        quiet(if (v.notes.isEmpty()) "${w.empty} ${w.text}" else w.text)
        some("trash", v.notes, 30, v) { few -> for (n in few) page.addView(note(n), column(4)) }
    }

    private fun note(n: Trash.Gone) = LinearLayout(this).apply {
        val w = words.trash
        orientation = LinearLayout.VERTICAL
        setPadding(dp(8), dp(10), dp(8), dp(10))
        addView(text(n.name, 16f))
        addView(text(n.was?.let { w.was(place(it.folder), shortDay(it.at.atZone(ZoneId.systemDefault()).toLocalDate())) } ?: w.unknown, 13f, soft))
        val back = back(n)
        addView(Flow(this@TrashPage, dp(8)).apply {
            addView(pill(w.read, "${w.read}: ${n.name}") { read(n) })
            addView(pill(back, "$back ${n.name}") { putBack(n) })
        }, column(6))
    }

    private fun back(n: Trash.Gone) = if (n.was != null) words.trash.back else words.trash.backIn

    private fun place(folder: String) = ScreenText.place(folder, dividers, words.loose)

    private fun putBack(n: Trash.Gone) {
        fun to(folder: String) {
            var at = ""
            change({ say(words.trash.isBack(at.substringAfterLast('/').dropLast(3), place(folder))) }) { at = it.restore(n, folder) }
        }
        if (n.was != null) to(n.was.folder) else pickFolder(words.moves.moveTo(n.name), dividers.filter { it.folder.isNotEmpty() && !it.archive && it.kind != "tasks" }) { _, folder -> to(folder) }
    }

    private fun read(n: Trash.Gone) = look({ it.trashedText(n.path) }) { says ->
        // Another page was opened meanwhile.
        if (shown is Binned) AlertDialog.Builder(this).setTitle(n.name).setMessage(says.trim().ifEmpty { words.trash.blank }).setPositiveButton(back(n)) { _, _ -> putBack(n) }.setNegativeButton(words.trash.close, null).create().asPaper()
    }
}
