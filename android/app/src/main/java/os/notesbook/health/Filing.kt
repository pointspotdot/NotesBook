// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.app.AlertDialog
import android.view.Gravity
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.LinearLayout
import java.time.LocalDate
import os.notesbook.health.log.AreaFolders
import os.notesbook.health.log.Divider
import os.notesbook.health.log.Games

/** Takes a note that waits to its place: from the inbox, from an area's, or a game played outside its system. */
internal class Filing(notebook: Notebook) : NotebookPage(notebook) {
    fun pill(name: String, onFile: () -> Unit) = pill(words.inbox.fileIn, words.inbox.file(name), onFile)

    /** A note to read, and beside it what files it. */
    fun row(name: String, says: String?, onOpen: () -> Unit, onFile: () -> Unit) = LinearLayout(this).apply {
        gravity = Gravity.CENTER_VERTICAL
        minimumHeight = dp(56)
        addView(if (says == null) row(name, onTap = onOpen) else noteRow(says, name, onOpen), LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
        addView(pill(name, onFile), LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { marginStart = dp(8) })
    }

    /** Files a note of the inbox in a section, or in a folder of it. */
    fun note(path: String, done: () -> Unit = {}) =
        pickFolder(words.inbox.file(name(path)), dividers.filter { it.folder.isNotEmpty() && it.kind != "tasks" }) { d, to -> file(path, to, title(d), done) }

    /** Files a note of an area's inbox in another of its folders. */
    fun sort(path: String, a: AreaFolders, done: () -> Unit = {}) = look({ v -> a.places.filter(v::hasFolder).flatMap(v::folders) }) { folders ->
        choose(name(path), folders.map { it to a.nameOf(it) }, path, done)
    }

    /** Files a game of one day in the system it was of. */
    fun play(d: Divider, path: String, done: () -> Unit = {}) = look({ it.games(it.notes(d.folder), d.folder, LocalDate.now()).systems }) { systems ->
        choose(Games.name(path), systems.map { it.folder to it.name }, path, done)
    }

    private fun name(path: String) = path.substringAfterLast('/').dropLast(3)

    /** Asks which of the [folders], each with its name. */
    private fun choose(name: String, folders: List<Pair<String, String>>, path: String, done: () -> Unit) {
        if (folders.isEmpty()) return say(words.moves.only)
        AlertDialog.Builder(this).setTitle(words.inbox.file(name)).setItems(folders.map { it.second }.toTypedArray()) { _, i -> file(path, folders[i].first, folders[i].second, done) }
            .setNegativeButton(words.cancel, null).create().asPaper()
    }

    private fun file(path: String, to: String, name: String, done: () -> Unit) = change({ say(words.inbox.filed(name)); done() }) { it.file(path, to) }
}
