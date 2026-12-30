// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.graphics.Typeface
import android.text.InputType
import android.view.View
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.widget.LinearLayout
import androidx.core.view.ViewCompat
import androidx.core.widget.doAfterTextChanged
import os.notesbook.health.log.Help
import os.notesbook.health.log.Part
import os.notesbook.health.log.Topic

/** The help; what it says of Linear only with [linear]. */
internal data class Helping(val linear: Boolean) : Shown

/** The guide the app carries, in the notebook's language: its subjects, each unfolded with a tap, and a box to look something up. */
internal class HelpPage(notebook: Notebook) : NotebookPage(notebook) {
    /** The subject to go down to, once. */
    private var goTo: Int? = null

    /** With one of its subjects unfolded, for when the help opens there. */
    fun openAt(topic: Int) {
        opened += key(topic)
        goTo = topic
    }

    fun show(v: Helping) {
        val portuguese = words === Words.PT
        val topics = Help.read(assets.open("help/${if (portuguese) "pt" else "en"}.md").bufferedReader().use { it.readText() }, portuguese)
        val all = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        title(words.help.help)
        page.addView(box { fill(all, topics, v) }, column(8))
        page.addView(all, column(8))
        fill(all, topics, v)
    }

    private fun box(onAsk: () -> Unit) = field().apply {
        hint = words.help.hint
        inputType = InputType.TYPE_CLASS_TEXT
        imeOptions = EditorInfo.IME_ACTION_SEARCH
        setText(lookFor)
        setSelection(lookFor.length)
        setOnEditorActionListener { _, _, _ -> getSystemService(InputMethodManager::class.java).hideSoftInputFromWindow(windowToken, 0); true }
        doAfterTextChanged { if (lookFor != it.toString()) { lookFor = it.toString(); onAsk() } }
    }

    /** The subjects with what is looked for, or all of them after the guide's first words. */
    private fun fill(all: LinearLayout, topics: List<Topic>, v: Helping) {
        all.removeAllViews()
        val asked = lookFor.trim()
        if (asked.isEmpty()) says(all, topics[0].parts)
        val its = Help.found(topics, asked).filter { v.linear || it != Help.LINEAR }
        if (its.isEmpty()) all.addView(text(words.help.none(asked), 16f, soft), column(8))
        for (i in its) {
            // The only one found is what was looked for.
            val open = key(i) in opened || asked.isNotEmpty() && its.size == 1
            val row = subject(topics[i].title, open) { if (!opened.remove(key(i))) opened += key(i); fill(all, topics, v) }
            all.addView(row, column(4))
            if (i == goTo) { goTo = null; goDownTo(row) }
            if (open) says(all, topics[i].parts)
        }
    }

    private fun subject(title: String, open: Boolean, onTap: () -> Unit): View = row(title, onTap = onTap).apply {
        typeface = Typeface.create("serif", Typeface.BOLD)
        textSize = 18f
        setCompoundDrawablesRelativeWithIntrinsicBounds(null, null, getDrawable(if (open) R.drawable.ic_unfold else R.drawable.ic_fold)?.mutate()?.apply { setTint(C.text) }, null)
        ViewCompat.setAccessibilityHeading(this, true)
        ViewCompat.setStateDescription(this, if (open) words.unfolded else words.folded)
    }

    /** A subject's words, each paragraph apart. */
    private fun says(to: LinearLayout, parts: List<Part>) {
        for (p in parts) {
            if (p.title.isNotEmpty()) to.addView(text(p.title, 16f, face = Typeface.DEFAULT_BOLD), column(16).apply { marginStart = dp(8) })
            for ((i, l) in p.lines.withIndex()) if (l.isNotEmpty()) to.addView(
                text("", 16f).apply { setLineSpacing(dp(3).toFloat(), 1.1f); setTextIsSelectable(true); text = rich("", p.said(i)) }.withLinks(),
                column(if (i > 0 && p.lines[i - 1].isEmpty()) 14 else 6).apply { marginStart = dp(8); marginEnd = dp(8) },
            )
        }
    }

    private fun key(topic: Int) = "help $topic"
}
