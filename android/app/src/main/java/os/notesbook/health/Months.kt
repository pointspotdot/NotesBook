// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.graphics.Color
import android.graphics.Typeface
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.LinearLayout
import androidx.core.view.ViewCompat
import java.time.LocalDate
import java.time.YearMonth
import java.time.format.DateTimeFormatter

// A month on a page: the calendar's, Home's and Health's.

/** A month's name between the arrows to the ones next to it; there is none after the [last]. */
internal fun Notebook.monthTop(month: YearMonth, last: YearMonth?, goTo: (YearMonth) -> Unit) = context.run {
    fun arrow(sign: String, says: String, by: Long) = text(sign, 24f).apply {
        gravity = Gravity.CENTER
        contentDescription = says
        taps(Color.TRANSPARENT, 24) { goTo(month.plusMonths(by)) }
    }
    page.addView(LinearLayout(this).apply {
        gravity = Gravity.CENTER_VERTICAL
        addView(arrow("‹", words.monthBefore, -1), LinearLayout.LayoutParams(dp(48), dp(48)))
        addView(text(words.monthName(month), 19f, face = Typeface.create("serif", Typeface.BOLD)).apply {
            gravity = Gravity.CENTER
            ViewCompat.setAccessibilityHeading(this, true)
        }, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
        addView(if (last != null && month >= last) View(context) else arrow("›", words.monthAfter, 1), LinearLayout.LayoutParams(dp(48), dp(48)))
    }, column(10))
}

/** A month's weeks, Monday first, with a [cell] so tall for each of its days and what goes [under] each week. */
internal fun Notebook.monthWeeks(month: YearMonth, height: Int, under: (ClosedRange<LocalDate>) -> Unit = {}, cell: (LocalDate) -> View) = context.run {
    fun week(cells: List<View>, height: Int, top: Int) = page.addView(LinearLayout(this).apply {
        for (c in cells) addView(c, LinearLayout.LayoutParams(0, dp(height), 1f).apply { marginStart = dp(2); marginEnd = dp(2) })
    }, column(top))
    val monday = month.atDay(1).let { it.minusDays(it.dayOfWeek.value - 1L) }
    week((0L..6L).map { d -> text(monday.plusDays(d).format(DateTimeFormatter.ofPattern("EEE", words.locale)).take(3), 12f, soft).apply { gravity = Gravity.CENTER } }, 24, 6)
    for (start in generateSequence(monday) { it.plusDays(7) }.takeWhile { it <= month.atEndOfMonth() }) {
        week((0L..6L).map { d -> start.plusDays(d).let { if (YearMonth.from(it) == month) cell(it) else View(this) } }, height, 4)
        under(start..start.plusDays(6))
    }
}
