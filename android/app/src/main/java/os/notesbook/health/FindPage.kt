// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.graphics.Color
import android.graphics.Typeface
import android.text.InputType
import android.text.SpannableString
import android.text.TextUtils
import android.text.style.StyleSpan
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.widget.LinearLayout
import androidx.core.view.ViewCompat
import androidx.core.widget.doAfterTextChanged
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import os.notesbook.health.log.FoundNote
import os.notesbook.health.log.Search

/** The search in all the notes: what it found comes to it by itself. */
internal object Finding : Shown

/** The search in all the notes: what is written in its box is looked for as it is written. */
internal class FindPage(notebook: Notebook) : NotebookPage(notebook) {
    /** What is looked for: the notebook keeps it for when Android closes the app and opens it again. */
    var asked = ""
    /** What was found with it (null: still looking), and the looking itself. */
    private var found: Pair<String, List<FoundNote>>? = null
    private var looking: Job? = null

    private val keys get() = getSystemService(InputMethodManager::class.java)

    /** With nothing in it, for when it's opened again. */
    fun clear() {
        looking?.cancel()
        asked = ""
        found = null
    }

    fun show() {
        title(words.find.find)
        val said = text("", 14f, soft).apply { ViewCompat.setAccessibilityLiveRegion(this, ViewCompat.ACCESSIBILITY_LIVE_REGION_POLITE) }
        val all = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        fun fill() {
            all.removeAllViews()
            val now = asked.trim()
            val its = found?.takeIf { it.first == now }?.second
            said.text = words.searched(now, its?.size)
            for (n in its.orEmpty()) all.addView(note(n, now), column(8))
        }
        page.addView(box { wait, again -> fill(); look(wait, again, { said.text = it }, ::fill) }, column(8))
        page.addView(said, column(6))
        page.addView(all, column(4))
        fill()
        look(0, again = true, { said.text = it }, ::fill)
    }

    /** Looks for what is asked, [wait] later. [again]: the notes may have changed since the last time. */
    private fun look(wait: Long, again: Boolean, fails: (String) -> Unit, done: () -> Unit) {
        val now = asked.trim()
        looking?.cancel()
        if (now.isEmpty()) return done()
        looking = scope.launch {
            delay(wait)
            val its = inVault { it.search(now, again) } ?: return@launch
            // Something else is looked for by now, and its own answer is on the way.
            if (now != asked.trim() || shown !== Finding) return@launch
            its.onFailure { fails("${words.cantRead}: ${it.message}") }.onSuccess { if (found != now to it) { found = now to it; done() } }
        }
    }

    /** Where it's written, with a button to clear it; [onAsk]: how long to wait, and whether the notes are read again. */
    private fun box(onAsk: (Long, Boolean) -> Unit) = LinearLayout(this).apply {
        val field = field().apply {
            hint = words.find.hint
            inputType = InputType.TYPE_CLASS_TEXT
            imeOptions = EditorInfo.IME_ACTION_SEARCH
            setText(asked)
            setSelection(asked.length)
            setOnEditorActionListener { _, _, _ -> keys.hideSoftInputFromWindow(windowToken, 0); true }
        }
        fun write() { field.requestFocus(); keys.showSoftInput(field, 0) }
        val clear = barButton(R.drawable.ic_close, words.find.clear) { field.setText(""); write() }.apply { setColorFilter(C.text) }
        fun fits() { clear.visibility = if (asked.isEmpty()) View.INVISIBLE else View.VISIBLE }
        field.doAfterTextChanged { if (asked != it.toString()) { asked = it.toString(); fits(); onAsk(TYPING, false) } }
        fits()
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        addView(field, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
        addView(clear, LinearLayout.LayoutParams(dp(48), dp(48)))
        if (asked.isEmpty()) field.post { write() }
    }

    /** A note found: its name, where it is, and the words around what was looked for, which stand out. */
    private fun note(n: FoundNote, asked: String) = LinearLayout(this).apply {
        val folder = n.path.substringBefore('/', "")
        val d = dividers.find { it.folder == folder } ?: Search.apart(folder)
        fun marked(s: String) = SpannableString(s).apply { for (r in Search.places(Search.words(asked), s)) setSpan(StyleSpan(Typeface.BOLD), r.first, r.last + 1, 0) }
        orientation = LinearLayout.VERTICAL
        gravity = Gravity.CENTER_VERTICAL
        minimumHeight = dp(56)
        setPadding(dp(16), dp(8), dp(8), dp(8))
        taps(Color.TRANSPARENT, 4) {
            keys.hideSoftInputFromWindow(windowToken, 0)
            fromHome(n.path, FIND)
        }
        foreground = stripe(colourOf(folder) ?: line, 4)
        addView(text("", 16f).apply { text = marked(n.name) })
        addView(text(listOf(d.icon, title(d)).filter(String::isNotEmpty).joinToString(" "), 13f, soft))
        if (n.around.isNotEmpty()) addView(text("", 14f, soft).apply { text = marked("…${n.around}…"); maxLines = 3; ellipsize = TextUtils.TruncateAt.END }, column(2))
    }

    private companion object {
        /** How long after the last letter the search begins, in milliseconds. */
        const val TYPING = 300L
    }
}

/** What is said above what was [found] with the words [asked]; null: still looking. */
internal fun Words.searched(asked: String, found: Int?): String = when {
    asked.isEmpty() -> ""
    found == null -> reading
    found == 0 -> find.none(asked)
    found >= Search.MOST -> find.first(found)
    else -> find.found(found)
}
