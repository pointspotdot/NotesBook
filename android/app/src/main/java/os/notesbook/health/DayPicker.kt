// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.app.AlertDialog
import android.app.DatePickerDialog
import android.app.TimePickerDialog
import android.graphics.Color
import android.view.Gravity
import android.view.View
import java.time.LocalDate
import java.time.LocalTime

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

/** An hour to choose, on a button that says it; none is the whole day, and so is taking it out again. */
internal fun Notebook.hourPicker(onPick: (LocalTime?) -> Unit): View = context.run {
    var hour: LocalTime? = null
    fun said() = "${words.visits.hour}: ${hour?.let { "%02d:%02d".format(java.util.Locale.ROOT, it.hour, it.minute) } ?: words.visits.allDay}"
    text(said(), 16f).apply {
        gravity = Gravity.CENTER_VERTICAL
        minHeight = dp(48)
        setPadding(dp(14), dp(8), dp(14), dp(8))
        fun pick(at: LocalTime?) { hour = at; onPick(at); text = said() }
        taps(Color.TRANSPARENT, 8, edge) {
            val at = hour ?: LocalTime.of(9, 0)
            TimePickerDialog(context, { _, h, min -> pick(LocalTime.of(h, min)) }, at.hour, at.minute, true).apply {
                setButton(AlertDialog.BUTTON_NEUTRAL, words.visits.allDay) { _, _ -> pick(null) }
            }.show()
        }
    }
}
