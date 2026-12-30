// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.app.AlertDialog
import java.time.LocalDate
import os.notesbook.health.log.Crafts
import os.notesbook.health.log.Games

// What is on the go, waiting or finished, whatever it is: a project, something made by hand or a game.

/** In the order the page opened with: one that is changed would go to the top, from under the finger. */
internal fun <T> Notebook.asOpened(all: List<T>, path: (T) -> String): List<T> {
    cardOrder = cardOrder + all.map(path).filter { it !in cardOrder }
    return all.sortedBy { cardOrder.indexOf(path(it)) }
}

/** Whether what goes in the notes is in Portuguese: the vault's language, which can be other than the screens'. */
internal fun Notebook.isPt() = prefs.written?.let { it == "pt" } ?: (words.locale.language == "pt")

/** Asks for a line of its [note], and writes it. */
internal fun Notebook.askLine(note: String, title: String, hint: String?, now: String, with: (String, String, Boolean) -> String) {
    val field = context.field().apply { this.hint = hint; setText(now); setSelection(now.length) }
    ask(title, null, field) {
        val said = field.text.toString()
        val pt = isPt()
        change { it.changeNote(note) { text -> with(text, said, pt) } }
    }
}

/** Its status, to choose another. */
internal fun Notebook.pickState(name: String, note: String, state: String) {
    val all = words.states.keys.toList()
    val pt = isPt()
    AlertDialog.Builder(context).setTitle(name).setSingleChoiceItems(all.map(words.states::getValue).toTypedArray(), all.indexOf(state)) { dialog, i ->
        dialog.dismiss()
        if (all[i] != state) change { it.changeNote(note) { t -> if (state == "none") Games.withState(t, all[i], LocalDate.now(), pt) else Crafts.withState(t, all[i], LocalDate.now(), pt) } }
    }.setNegativeButton(words.cancel, null).create().asPaper()
}

/** What was done today, for its updates. */
internal fun Notebook.askUpdate(note: String) = LocalDate.now().let { today -> askLine(note, words.whatDone, null, "") { text, said, pt -> Crafts.withUpdate(text, said, today, pt) } }
