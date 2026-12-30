// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.app.DatePickerDialog
import android.graphics.Color
import android.view.Gravity
import android.view.View
import java.time.LocalDate

/** A day to choose, on a button that says it. */
internal fun Notebook.dayPicker(first: LocalDate, last: LocalDate? = null, onPick: (LocalDate) -> Unit): View = context.run {
    var date = first
    fun said() = "${words.day}: ${longDay(date)}"
    text(said(), 16f).apply {
        gravity = Gravity.CENTER_VERTICAL
        minHeight = dp(48)
        setPadding(dp(14), dp(8), dp(14), dp(8))
        taps(Color.TRANSPARENT, 8, edge) {
            DatePickerDialog(context, { _, y, month, dayOfMonth -> date = LocalDate.of(y, month + 1, dayOfMonth); onPick(date); text = said() }, date.year, date.monthValue - 1, date.dayOfMonth).apply {
                if (last != null) datePicker.maxDate = last.atTime(12, 0).atZone(java.time.ZoneId.systemDefault()).toInstant().toEpochMilli()
            }.show()
        }
    }
}
