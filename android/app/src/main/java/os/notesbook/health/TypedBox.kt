// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.graphics.Color
import android.text.InputType
import android.view.Gravity
import android.widget.LinearLayout

/** Boxes with a name and what is written of it, to change in a window. What couldn't be saved stays in its box until it is. */
internal class TypedBoxes(notebook: Notebook) : NotebookPage(notebook) {
    /** What was typed and couldn't be saved, by its box: it stays there, to try again or to copy. */
    private val unsaved = mutableMapOf<String, String>()

    /** What a note says in one of its places, in a box to tap and write in. */
    fun box(key: String, name: String, value: String, many: Boolean, write: (DayVault, String) -> Unit) = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        val left = unsaved[key]
        val now = left ?: value
        addView(text(now.ifEmpty { name }, 16f, if (now.isEmpty()) soft else C.text).apply {
            gravity = Gravity.CENTER_VERTICAL
            minHeight = dp(48)
            setPadding(dp(12), dp(8), dp(12), dp(8))
            contentDescription = "$name: $now"
            taps(Color.TRANSPARENT, 8, if (left == null) edge else C.warn) {
                val field = field().apply {
                    if (many) {
                        isSingleLine = false
                        inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_SENTENCES or InputType.TYPE_TEXT_FLAG_MULTI_LINE
                        minLines = 3
                    }
                    setText(now)
                    setSelection(text.length)
                }
                ask(name, left?.let { "${words.nowSays}: ${value.ifEmpty { "–" }}" }, field) {
                    val says = field.text.toString()
                    if (says.trim() == value) { if (unsaved.remove(key) != null) shown?.let(::redraw) }
                    else { unsaved[key] = says; change({ unsaved.remove(key) }) { write(it, says) } }
                }
            }
        }, column())
        if (left != null) addView(text(words.unsaved, 13f, C.warn), column(3))
    }
}
