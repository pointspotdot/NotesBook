// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.app.AlertDialog
import android.content.Context
import android.content.ContextWrapper
import android.graphics.Color
import android.graphics.Typeface
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.WindowManager
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.core.view.ViewCompat
import java.time.LocalDate
import java.time.YearMonth
import kotlinx.coroutines.CoroutineScope
import os.notesbook.health.log.Divider
import os.notesbook.health.log.Make

/** What is on the page now: nothing is redrawn while it stays the same. */
internal sealed interface Shown

/** Where the notebook is open: a divider's folder (null: Today), and the note of it being read, or written (a day's: filled in, as in Today; [text]: what is written in it). */
internal data class Place(val folder: String? = null, val note: String? = null, val writing: Boolean = false, val text: Boolean = false, /** Opened from Today, from Home or from another note, which is where it goes back to. */ val from: Place? = null,
    /** How far down that note was. */ val down: Int = 0, /** The recipe of the note, to cook from. */ val cooking: Boolean = false, /** The heading it was opened for. */ val part: String? = null) {
    /** Where to go back to from writing: the note, or the day's page. */
    fun written() = if (!text) copy(writing = false) else if (folder == null) Place() else copy(writing = false, text = false)
}

/** The page of everything at a glance, and the others that are no folder's: none in the vault can have these names. */
internal val HOME = Place("*home")
internal val FIND = Place("*find")
internal val INBOX = Place("*inbox")
internal val HABITS = Place("*habits")
internal val HELP = Place("*help")
internal val TRASH = Place("*trash")

/** What a page needs of the notebook it is in (MainActivity). */
internal interface Notebook {
    val context: Context
    val words: Words
    val prefs: Prefs
    /** Where a page puts what it shows, one thing under another. */
    val page: LinearLayout
    val dividers: List<Divider>
    /** Where the notebook is open. */
    val place: Place
    val shown: Shown?
    /** What was unfolded on this page, or is shown whole, by a name each part gives itself; another page starts without any. */
    val opened: MutableSet<String>
    /** The one of its [tabs] this page is on, null for the first; another page starts on its first. */
    var onlyKind: String?
    /** What is looked for in this page, where it has a box for it; another page starts with nothing. */
    var lookFor: String
    /** What is started here ends with the notebook. */
    val scope: CoroutineScope

    /** Does something in the vault off the main thread, then shows the day as it is; `why` it couldn't be is said. */
    fun change(/** When it was. */ done: () -> Unit = {}, what: (DayVault) -> Unit)

    /** As [change], for what is tapped many times in a row: only after the last tap is the page read again. */
    fun changeOften(what: (DayVault) -> Unit)

    /** Says why something couldn't be done. */
    fun sayWhy(problem: Throwable)

    /** Does something in the vault off the main thread, and gives what came of it; null without a vault. */
    suspend fun <T> inVault(what: (DayVault) -> T): Result<T>?

    /** The cards of this page, by their notes, in the order it opened with ([asOpened]). */
    var cardOrder: List<String>

    /** What [draw] puts on the page goes in [box] instead, in place of what it had. */
    fun within(box: LinearLayout, draw: () -> Unit)

    /** Draws the page. */
    fun draw(v: Shown)

    /** Draws the page again, from where it was scrolled to. */
    fun redraw(v: Shown)

    /** Reads something in the vault off the main thread, for [then]; `why` it couldn't be is said. */
    fun <T : Any> look(what: (DayVault) -> T, then: (T) -> Unit)

    /** The first [few], with a button for all of them; [show] draws them. */
    fun <T> some(key: String, all: List<T>, few: Int, v: Shown, show: (List<T>) -> Unit)

    /** The colour of a divider, by its folder; null when no divider has it. */
    fun colourOf(folder: String): Int?

    /** Opens a place, [backTo] so far down it. */
    fun go(to: Place, backTo: Int = 0)

    /** Shows another month of a [folder]'s page, where it stays. */
    fun goToMonth(folder: String, month: YearMonth)

    /** Goes to where this page was opened from. */
    fun back()

    /** Opens a note of any divider, at the heading [part] when it's for one, to come back to [from]. */
    fun fromHome(path: String, from: Place = HOME, part: String? = null)

    /** Opens what a link in a [note] names, to come back to the note from. */
    fun follow(note: String, link: String)

    /** Goes down to something just put on a page that opens. */
    fun goDownTo(row: View)

    /** Asks for a photo, from the camera or the gallery, for the Photos of a [note]. */
    fun askPhoto(note: String)

    /** At the foot of the page for a while: what was done, and a button to undo it. */
    fun offerUndo(said: String, onUndo: () -> Unit)

    /** Asks a new note's name, and its day when it has one, and opens it to write. */
    fun make(d: Divider, m: Make)

    /** First the section, then the folder in it. */
    fun pickFolder(name: String, sections: List<Divider>, takes: (String) -> Boolean = { true }, onPick: (Divider, String) -> Unit)
}

/** A page of the notebook, or something several do, in a class of its own: it is a Context too, so it uses the pieces (Pieces.kt) as they are. */
internal abstract class NotebookPage(notebook: Notebook) : ContextWrapper(notebook.context), Notebook by notebook

// --- What the pages have in common --------------------------------------------------------------------------------------

internal fun Notebook.title(d: Divider) = d.name.ifEmpty { words.loose }
internal fun Notebook.title(s: String) = page.addView(context.serif(s, 28f))
internal fun Notebook.heading(s: String) = page.addView(context.serif(s, 18f), context.column(26))
internal fun Notebook.quiet(s: String) = page.addView(context.run { text(s, 15f, soft) }, context.column(8))

private fun Context.serif(s: String, size: Float): TextView = text(s, size, face = Typeface.create("serif", Typeface.BOLD)).apply { ViewCompat.setAccessibilityHeading(this, true) }

/** Asks before doing something that can't be taken back at once. */
internal fun Notebook.sure(title: String, what: String, yes: String, onYes: () -> Unit) =
    AlertDialog.Builder(context).setTitle(title).setMessage(what).setPositiveButton(yes) { _, _ -> onYes() }.setNegativeButton(words.cancel, null).create().asPaper()

/** A window with a [field] to write in, and what goes [below] it. */
internal fun Notebook.ask(title: String, hint: String?, field: EditText, below: View? = null, /** False keeps the window open, with what is wrong said in it. */ check: () -> Boolean = { true }, /** One more button, which closes the window. */ other: Pair<String, () -> Unit>? = null, onSave: () -> Unit) {
    val box = LinearLayout(context).apply {
        orientation = LinearLayout.VERTICAL
        context.run { setPadding(dp(22), dp(8), dp(22), 0) }
        addView(field, MATCH_PARENT, WRAP_CONTENT)
        hint?.let { addView(context.run { text(it, 13f, soft) }) }
        below?.let { addView(it, context.column(8)) }
    }
    val dialog = AlertDialog.Builder(context).setTitle(title).setView(ScrollView(context).apply { addView(box) })
        .setPositiveButton(words.save, null).setNegativeButton(words.cancel, null).apply { other?.let { (name, act) -> setNeutralButton(name) { _, _ -> act() } } }.create()
    dialog.window?.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_VISIBLE)
    dialog.asPaper()
    dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener { if (check()) { dialog.dismiss(); onSave() } }
    field.requestFocus()
}

/** One of some names to choose, on a button that says which. */
internal fun Notebook.picker(title: String, names: List<String>, first: Int = 0, onPick: (Int) -> Unit) = context.run { text("$title: ${names[first]} ▾", 16f).apply {
    var picked = first
    gravity = Gravity.CENTER_VERTICAL
    minHeight = dp(48)
    setPadding(dp(14), dp(8), dp(14), dp(8))
    taps(Color.TRANSPARENT, 8, edge) {
        AlertDialog.Builder(context).setTitle(title).setSingleChoiceItems(names.toTypedArray(), picked) { dialog, i -> dialog.dismiss(); picked = i; text = "$title: ${names[i]} ▾"; onPick(i) }
            .setNegativeButton(words.cancel, null).create().asPaper()
    }
} }

/** Makes one of what a section makes, [of] a game or whatever it is for. */
internal fun Notebook.makePill(d: Divider, m: Make, of: String) = words.makes.getValue(m.kind).let { context.pill("+ $it", "$it: $of") { make(d, m) } }

/** Opens a note of a divider; what only the game master knows, only when that is wanted. */
internal fun Notebook.openToRead(d: Divider, n: DayVault.Listed) {
    if (!ScreenText.gmOnly(n.path)) return go(Place(d.folder, n.path))
    AlertDialog.Builder(context).setMessage(words.gmAsk).setPositiveButton(words.gmOpen) { _, _ -> go(Place(d.folder, n.path)) }.setNegativeButton(words.cancel, null).create().asPaper()
}

internal fun Notebook.shortDay(d: LocalDate) = words.shortDay(d)
internal fun Notebook.longDay(d: LocalDate) = words.longDay(d)
internal fun Notebook.capital(s: String) = words.capital(s)

/** The way back from a page that was opened from another: [name], when it was from no other. */
internal fun Notebook.backTo(name: String) = context.run { page.addView(text("‹ ${place.from?.takeIf { !place.writing }?.let { when (it) { HOME -> words.home.home; INBOX -> words.area.inbox; FIND -> words.find.find; HABITS -> words.habits; else -> it.note?.substringAfterLast('/')?.dropLast(3) ?: words.today } } ?: name}", 15f, C.accent).apply {
    gravity = Gravity.CENTER_VERTICAL
    minHeight = dp(48)
    contentDescription = "${words.back}: $name"
    taps(Color.TRANSPARENT, 8) { back() }
}, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT)) }
