// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.view.inputmethod.EditorInfo
import android.widget.CheckBox
import android.widget.LinearLayout
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import os.notesbook.health.log.DayNote
import os.notesbook.health.log.WhoWith
import os.notesbook.health.log.With

/** The people of a task or an event, to change: a name is one more with "Done" or a tap on one that is offered. */
internal class WhoPen(notebook: Notebook, private var now: With?, repeats: Boolean) : NotebookPage(notebook) {
    private var known = emptyList<String>()
    val field = field().apply {
        hint = words.who
        imeOptions = EditorInfo.IME_ACTION_DONE
        setOnEditorActionListener { _, _, _ -> text.isNotBlank().also { if (it) add(text.toString()) } }
    }
    private val pills = Flow(context, dp(8))
    private val once = if (repeats) CheckBox(context).apply { text = words.whoWith.once; textSize = 16f; minHeight = dp(48); isChecked = now?.once == true } else null
    val rest = LinearLayout(context).apply {
        orientation = LinearLayout.VERTICAL
        val (offers, again) = offered(field, onPick = ::add) { known.filter { k -> now?.who.orEmpty().none { DayNote.key(it) == DayNote.key(k) } }.map { Offer(it) } }
        addView(offers)
        addView(pills, column(8))
        once?.let { addView(it) }
        prefs.vaultUri?.let { uri -> scope.launch {
            known = withContext(Dispatchers.IO) { runCatching { DayVault(context, uri).people() }.getOrDefault(emptyList()) }
            again()
        } }
    }
    init { draw() }

    private fun add(said: String) {
        val name = DayNote.noteName(said)
        if (name.isNotEmpty()) now = WhoWith.plus(now, "[[${known.find { DayNote.key(it) == DayNote.key(name) } ?: name}]]")
        field.setText("")
        draw()
    }
    private fun draw() {
        pills.removeAllViews()
        for (link in now?.who.orEmpty()) DayNote.name(link).let { name -> pills.addView(pill("$name  ×", words.takeOut(name)) { now = WhoWith.minus(now, link); draw() }) }
    }
    /** With the name still being written too. */
    fun value(): With? {
        if (field.text.isNotBlank()) add(field.text.toString())
        return if (once == null) now else WhoWith.once(now, once.isChecked)
    }
}

/** Asks who a task or an event is with; [other] is one more button of the window. */
internal fun Notebook.askWho(title: String, hint: String?, now: With?, repeats: Boolean, other: Pair<String, () -> Unit>? = null, onSave: (With?) -> Unit) {
    val who = WhoPen(this, now, repeats)
    ask("${words.with} · $title", hint, who.field, who.rest, other = other) { who.value().let { if (it != now) onSave(it) } }
}
