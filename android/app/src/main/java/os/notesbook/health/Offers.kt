// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.content.Context
import android.graphics.Color
import android.view.Gravity
import android.view.View
import android.widget.EditText
import androidx.core.widget.doAfterTextChanged
import os.notesbook.health.log.DayNote

/** A name to offer, and the sign shown before it. */
internal class Offer(val name: String, val sign: String? = null)

/** The names that match what is being written, to tap, and how to look at them again. [atOnce]: some before anything is written. */
internal fun Context.offered(field: EditText, atOnce: Boolean = false, /** What a tap on one does; it fills the field without this. */ onPick: ((String) -> Unit)? = null, names: () -> List<Offer>): Pair<View, () -> Unit> {
    val row = Flow(this, dp(8))
    fun fill() {
        row.removeAllViews()
        val said = DayNote.key(field.text.toString())
        if (said.isEmpty() && !atOnce) return
        for (o in names().filter { said in DayNote.key(it.name) && DayNote.key(it.name) != said }.sortedBy { !DayNote.key(it.name).startsWith(said) }.take(6)) {
            row.addView(text(listOfNotNull(o.sign, o.name).joinToString("  "), 15f).apply {
                gravity = Gravity.CENTER_VERTICAL
                minHeight = dp(44)
                setPadding(dp(14), dp(8), dp(14), dp(8))
                contentDescription = o.name
                taps(Color.TRANSPARENT, 22, edge) { if (onPick != null) onPick(o.name) else { field.setText(o.name); field.setSelection(o.name.length) } }
            })
        }
    }
    fill()
    field.doAfterTextChanged { fill() }
    return row to ::fill
}
