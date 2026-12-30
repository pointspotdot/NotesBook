// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.app.AlertDialog
import android.graphics.Typeface
import android.view.View
import android.widget.LinearLayout
import android.widget.ScrollView
import java.time.LocalDate
import os.notesbook.health.log.Course
import os.notesbook.health.log.HowItWent

/** The cycle, on the page of the health. */
internal class Cycle(notebook: Notebook) : NotebookPage(notebook) {
    /** Where the cycle is, and the last periods: only what is written. */
    fun show(c: Course) {
        val w = words.course
        heading(w.cycle)
        if (c.day != null) {
            page.addView(text(c.periodDay?.let(w.periodDay) ?: w.cycleDay(c.day), 17f, face = Typeface.DEFAULT_BOLD), column(6))
            c.next?.let { next ->
                val late = java.time.temporal.ChronoUnit.DAYS.between(next, LocalDate.now()).toInt()
                page.addView(text(capital(w.next(shortDay(next))) + if (late > 0) " (${w.late(late)})" else "", 15f, soft), column(1))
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
        else page.addView(text("${w.lastOnes}: " + (c.periods.map { if (it.start == it.end) shortDay(it.start) else "${shortDay(it.start)} – ${shortDay(it.end)}" } + listOfNotNull(c.length?.let(w.about))).joinToString(" · "), 14f, soft), column(8))
        if (c.length == null) page.addView(text(w.needTwo, 14f, soft), column(4))
        fun went(x: HowItWent?) = listOfNotNull(x?.sleep?.let { w.sleepIs(words.tenths(it)) }, x?.energy?.let { w.energyIs(java.text.NumberFormat.getInstance(words.locale).format(it)) }).joinToString(" · ")
        // Only with both to look at: one alone says nothing.
        if (went(c.during).isNotEmpty() && went(c.others).isNotEmpty()) for ((name, x) in listOf(w.during to c.during, w.others to c.others)) {
            page.addView(text(name, 14f, soft), column(8))
            page.addView(text(capital(went(x)), 15f), column(1))
        }
        if (c.writes) page.addView(Flow(this, dp(8)).apply { addView(pill(w.addPeriod, w.addPeriod, ::askPeriod)) }, column(10))
        else page.addView(text(w.chooseProperty, 14f, soft), column(6))
    }

    private fun askPeriod() {
        val w = words.course
        val today = LocalDate.now()
        var from = today
        var to = today
        val what = choice(w.hadIt)
        val dialog = AlertDialog.Builder(this).setTitle(w.cycle).setView(ScrollView(this).apply {
            addView(LinearLayout(context).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(dp(22), dp(8), dp(22), 0)
                addView(what, column())
                addView(text(w.firstDay, 13f, soft), column(8))
                addView(dayPicker(from, today) { from = it }, column(2))
                addView(text(w.lastDay, 13f, soft), column(10))
                addView(dayPicker(to, today) { to = it }, column(2))
            })
        }).setPositiveButton(words.save) { _, _ -> change { it.period(from, to, what.checkedRadioButtonId == 1, LocalDate.now()) } }.setNegativeButton(words.cancel, null).create()
        dialog.asPaper()
    }
}
