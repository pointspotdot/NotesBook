// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.app.DatePickerDialog
import android.graphics.Color
import android.view.Gravity
import java.time.LocalDate
import os.notesbook.health.log.TaskPage

/** Picks a task's day: one of the near ones, none, or another from the calendar. */
internal fun Notebook.dueOn(first: LocalDate?, onPick: (LocalDate?) -> Unit) = context.run { Flow(this, dp(8)).apply {
    val today = LocalDate.now()
    val near = TaskPage.nearDays(today).zip(listOf(words.today, words.taskPen.tomorrow, words.taskPen.nextWeek, words.taskGroups.getValue("noDate")))
    fun draw(now: LocalDate?) {
        removeAllViews()
        fun button(name: String, on: Boolean, says: String, onTap: () -> Unit) = addView(text(name, 15f, if (on) paper else C.text).apply {
            gravity = Gravity.CENTER_VERTICAL
            minHeight = dp(44)
            setPadding(dp(14), dp(8), dp(14), dp(8))
            isSelected = on
            contentDescription = says
            taps(if (on) C.text else Color.TRANSPARENT, 22, if (on) null else edge, onTap)
        })
        fun pick(to: LocalDate?) { onPick(to); draw(to) }
        for ((date, name) in near) button(name, date == now, listOfNotNull(name, date?.let(::longDay)).joinToString(", ")) { pick(date) }
        val other = now?.takeIf { d -> near.none { it.first == d } }
        button(other?.let(::longDay) ?: "${words.taskPen.otherDay}…", other != null, other?.let(::longDay) ?: words.taskPen.otherDay) {
            val at = now ?: today
            DatePickerDialog(context, { _, y, month, dayOfMonth -> pick(LocalDate.of(y, month + 1, dayOfMonth)) }, at.year, at.monthValue - 1, at.dayOfMonth).show()
        }
    }
    draw(first)
} }
