// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.app.AlertDialog
import android.graphics.Typeface
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import java.time.LocalDate
import java.time.temporal.ChronoUnit
import os.notesbook.health.log.Course
import os.notesbook.health.log.HowItWent
import os.notesbook.health.log.PeriodSpan
import os.notesbook.health.log.Cycle as CycleDays

/** The cycle, on the page of the health. */
internal class Cycle(notebook: Notebook) : NotebookPage(notebook) {
    /** Where the cycle is, and the last periods: only what is written. */
    fun show(c: Course) {
        val w = words.course
        heading(w.cycle)
        if (c.day != null) {
            page.addView(text(c.periodDay?.let { n -> w.periodDay(n, c.lasts?.takeIf { n <= it }) } ?: w.cycleDay(c.day), 17f, face = Typeface.DEFAULT_BOLD), column(6))
            c.next?.let { next ->
                val late = ChronoUnit.DAYS.between(next, LocalDate.now()).toInt()
                page.addView(text(capital(w.next(shortDay(next))) + if (late > 0) " (${w.late(late)})" else c.lasts?.let { ", ${w.forAbout(it)}" }.orEmpty(), 15f, soft), column(1))
            }
            if (c.length != null) page.addView(LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
                for (i in 1..maxOf(c.length, c.day)) addView(View(context).apply {
                    background = shape(if (i <= c.bleeding) ink(0xC2456F, 0xDC6B91) else ink(0xE5DDCD, 0x3C3C45), 3, if (i == c.day) C.text else null)
                }, LinearLayout.LayoutParams(0, dp(18), 1f).apply { marginEnd = dp(1) })
            }, column(10))
        }
        if (c.periods.isEmpty()) {
            quiet(w.none)
            if (c.phoneHasNone) page.addView(text(w.phoneHasNone, 14f, soft), column(4))
        }
        else {
            page.addView(text(listOfNotNull(w.lastOnes, c.length?.let(w.about)).joinToString(" · "), 14f, soft), column(8))
            for (p in c.periods) page.addView(period(p, c.writes), column(4))
        }
        if (c.length == null) page.addView(text(w.needTwo, 14f, soft), column(4))
        fun went(x: HowItWent?) = listOfNotNull(x?.sleep?.let { w.sleepIs(words.tenths(it)) }, x?.energy?.let { w.energyIs(java.text.NumberFormat.getInstance(words.locale).format(it)) }).joinToString(" · ")
        // Only with both to look at: one alone says nothing.
        if (went(c.during).isNotEmpty() && went(c.others).isNotEmpty()) for ((name, x) in listOf(w.during to c.during, w.others to c.others)) {
            page.addView(text(name, 14f, soft), column(8))
            page.addView(text(capital(went(x)), 15f), column(1))
        }
        if (c.writes) page.addView(Flow(this, dp(8)).apply { addView(pill(w.addPeriod, w.addPeriod) { askPeriod(c.lasts) }) }, column(10))
        else page.addView(text(w.chooseProperty, 14f, soft), column(6))
    }

    /** One of the last periods; when its days can be written, its first and last ones can be others. */
    private fun period(p: PeriodSpan, writes: Boolean) = LinearLayout(this).apply {
        val w = words.course
        val says = if (p.start == p.end) shortDay(p.start) else "${shortDay(p.start)} – ${shortDay(p.end)}"
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        addView(text("$says · ${w.daysLong(ChronoUnit.DAYS.between(p.start, p.end).toInt() + 1)}", 15f), LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
        if (writes) addView(pill(w.change, w.changePeriod(says)) { askPeriod(null, p) })
    }

    /**
     * Asks for the days of a period to write or to take out, or for the other days of an [old] one. The last day is suggested from
     * how many days one usually [lasts], until one is chosen.
     */
    private fun askPeriod(lasts: Int?, old: PeriodSpan? = null) {
        val w = words.course
        val today = LocalDate.now()
        var from = old?.start ?: today
        var to = old?.end ?: today
        var chosen = false
        val what = if (old == null) choice(w.hadIt) else null
        val usual = text("", 13f, soft)
        val last = FrameLayout(this)
        fun suggest() {
            val days = lasts?.takeIf { what?.checkedRadioButtonId == 1 }
            if (days != null && !chosen) to = CycleDays.lastDay(from, days, today)
            if (to < from) to = from
            last.removeAllViews()
            last.addView(dayPicker(to, today) { to = it; chosen = true })
            usual.visibility = if (days == null) View.GONE else View.VISIBLE
            if (days != null) usual.text = w.usual(days, shortDay(from.plusDays(days - 1L)))
        }
        what?.setOnCheckedChangeListener { _, _ -> suggest() }
        suggest()
        AlertDialog.Builder(this).setTitle(w.cycle).setView(ScrollView(this).apply {
            addView(LinearLayout(context).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(dp(22), dp(8), dp(22), 0)
                what?.let { addView(it, column()) }
                addView(text(w.firstDay, 13f, soft), column(8))
                addView(dayPicker(from, today) { from = it; suggest() }, column(2))
                addView(text(w.lastDay, 13f, soft), column(10))
                addView(last, column(2))
                addView(usual, column(6))
            })
        }).setPositiveButton(words.save) { _, _ -> change { it.period(from, to, what == null || what.checkedRadioButtonId == 1, LocalDate.now(), old) } }.setNegativeButton(words.cancel, null).create().asPaper()
    }
}
