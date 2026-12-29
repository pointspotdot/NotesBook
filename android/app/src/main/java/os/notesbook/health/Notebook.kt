// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.content.Context
import android.content.ContextWrapper
import android.graphics.Typeface
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.view.ViewCompat
import java.time.LocalDate
import os.notesbook.health.log.Divider

/** What is on the page now: nothing is redrawn while it stays the same. */
internal sealed interface Shown

/** What a page needs of the notebook it is in (MainActivity). */
internal interface Notebook {
    val context: Context
    val words: Words
    /** Where a page puts what it shows, one thing under another. */
    val page: LinearLayout
    val dividers: List<Divider>
    val shown: Shown?

    /** Does something in the vault off the main thread, then shows the day as it is; `why` it couldn't be is said. */
    fun change(/** When it was. */ done: () -> Unit = {}, what: (DayVault) -> Unit)

    /** Reads something in the vault off the main thread, for [then]; `why` it couldn't be is said. */
    fun <T : Any> look(what: (DayVault) -> T, then: (T) -> Unit)

    /** The first [few], with a button for all of them; [show] draws them. */
    fun <T> some(key: String, all: List<T>, few: Int, v: Shown, show: (List<T>) -> Unit)

    /** First the section, then the folder in it. */
    fun pickFolder(name: String, sections: List<Divider>, takes: (String) -> Boolean = { true }, onPick: (Divider, String) -> Unit)
}

/** A page of the notebook, in a class of its own: it is a Context too, so it uses the pieces (Pieces.kt) as they are. */
internal abstract class NotebookPage(notebook: Notebook) : ContextWrapper(notebook.context), Notebook by notebook

// --- What the pages have in common --------------------------------------------------------------------------------------

internal fun Notebook.title(d: Divider) = d.name.ifEmpty { words.loose }
internal fun Notebook.title(s: String) = page.addView(context.serif(s, 28f))
internal fun Notebook.heading(s: String) = page.addView(context.serif(s, 18f), context.column(26))
internal fun Notebook.quiet(s: String) = page.addView(context.run { text(s, 15f, soft) }, context.column(8))

private fun Context.serif(s: String, size: Float): TextView = text(s, size, face = Typeface.create("serif", Typeface.BOLD)).apply { ViewCompat.setAccessibilityHeading(this, true) }

internal fun Notebook.shortDay(d: LocalDate) = words.shortDay(d)
internal fun Notebook.longDay(d: LocalDate) = words.longDay(d)
