// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.app.AlertDialog
import android.graphics.Color
import android.graphics.Typeface
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.CheckBox
import android.widget.EditText
import android.widget.LinearLayout
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import os.notesbook.health.log.DayNote
import os.notesbook.health.log.Divider
import os.notesbook.health.log.HealthPage
import os.notesbook.health.log.HealthPlan
import os.notesbook.health.log.LoggedWorkout
import os.notesbook.health.log.PlanWorkout
import os.notesbook.health.log.Refusal
import os.notesbook.health.log.Rich

/** The training plan, and the workouts of the month with how they went. */
internal class Training(notebook: Notebook, private val typed: TypedBoxes) : NotebookPage(notebook) {
    /** The training plan: today's workout open, the others with a tap. What was written there without being one shows as it is. */
    fun plan(v: Shown, d: Divider, h: HealthPage) {
        val w = words.course
        val today = LocalDate.now()
        heading(w.plan)
        if (h.plan.isEmpty()) for (l in h.routine?.words.orEmpty()) page.addView(text("•  ${DayNote.plain(l)}", 16f), column(6))
        else page.addView(text(listOfNotNull(h.block, w.doneOf(h.plan.count { it.done != null }, h.plan.size)).joinToString(" · "), 14f, soft), column(4))
        for ((i, p) in h.plan.withIndex()) {
            val x = p.workout
            val now = today.dayOfWeek.value % 7 in x.days && p.done == null
            // Turned by hand, it's the other way round.
            val key = "plan-$i ${x.name} $now"
            val open = now != (key in opened)
            page.addView(LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                background = shape(Color.TRANSPARENT, 10, line)
                addView(LinearLayout(context).apply {
                    orientation = LinearLayout.HORIZONTAL
                    gravity = Gravity.CENTER_VERTICAL
                    minimumHeight = dp(56)
                    setPadding(dp(12), dp(8), dp(12), dp(8))
                    val days = x.days.joinToString(", ") { words.weekday(it) }.ifEmpty { w.anyDay }
                    val done = p.done?.let { on -> listOfNotNull(w.doneOn(words.weekday(on.dayOfWeek.value % 7)), p.energy?.let { "${words.energy.lowercase(words.locale)} $it/5" }).joinToString(" · ") }
                    contentDescription = listOfNotNull(x.name, days, x.time, done, if (open) words.unfolded else words.folded).joinToString(", ")
                    taps(Color.TRANSPARENT, 10) { if (!opened.remove(key)) opened += key; redraw(v) }
                    addView(text(if (p.done != null) "✓" else "○", 18f, if (p.done != null) C.ok else soft, Typeface.DEFAULT_BOLD), LinearLayout.LayoutParams(dp(28), WRAP_CONTENT))
                    addView(LinearLayout(context).apply {
                        orientation = LinearLayout.VERTICAL
                        addView(text(x.name, 16f, face = Typeface.DEFAULT_BOLD))
                        addView(text(listOfNotNull(capital(days), x.time, done).joinToString(" · "), 13f, soft))
                    }, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
                    addView(text(if (open) "▾" else "▸", 16f, soft))
                }, column())
                if (open) addView(LinearLayout(context).apply {
                    orientation = LinearLayout.VERTICAL
                    setPadding(dp(40), 0, dp(12), dp(12))
                    // The page of a PDF or the video it is in.
                    fun said(line: String) = text("", 16f).apply { setLineSpacing(dp(4).toFloat(), 1.1f); text = rich(h.routine!!.note, Rich.line(line)) }.withLinks()
                    for (l in x.links) addView(said(l).apply { setPadding(0, dp(8), 0, dp(8)) }, column())
                    if (x.exercises.isEmpty()) addView(text(w.noExercises, 15f, soft))
                    for (e in x.exercises) addView(said(e), column(4))
                    addView(Flow(context, dp(8)).apply {
                        val note = h.routine!!.note
                        if (p.done != today) addView(pill(w.didIt, "${w.didIt}: ${x.name}") { change { it.planDone(note, x.name, LocalDate.now()) } }.apply {
                            if (now) { setTextColor(C.onAccent); typeface = Typeface.DEFAULT_BOLD; background = shape(C.accent, 22) }
                        })
                        addView(pill(w.change, "${w.change}: ${x.name}") { askWorkout(d, note, x, i) })
                        addView(pill(w.takeOut, "${w.takeOut}: ${x.name}") {
                            AlertDialog.Builder(context).setMessage(w.takeOutAsk(x.name)).setPositiveButton(w.takeOut) { _, _ -> change { it.changePlan(d, note, null, i, x.name) } }.setNegativeButton(words.cancel, null).create().asPaper()
                        })
                    }, column(12))
                }, column())
            }, column(8))
        }
        page.addView(Flow(this, dp(8)).apply {
            addView(pill(w.addWorkout, w.addWorkout) { askWorkout(d, h.routine?.note, null, null) })
            // A plan in blocks: the next one starts after saying what happens to this one.
            h.nextBlock?.let { next ->
                val note = h.routine!!.note
                addView(pill(w.nextBlock, "${w.nextBlock}: $next") {
                    AlertDialog.Builder(context).setMessage(w.nextBlockSays(next)).setPositiveButton(w.startBlock) { _, _ -> change { it.startBlock(note, next, LocalDate.now()) } }.setNegativeButton(words.cancel, null).create().asPaper()
                })
            }
        }, column(12))
        h.routine?.let { r -> page.addView(row(words.openIt, C.accent) { openToRead(d, DayVault.Listed(r.note, 0)) }, column(2)) }
    }

    private fun askWorkout(d: Divider, note: String?, old: PlanWorkout?, at: Int?) {
        val w = words.course
        val name = field().apply { hint = w.name; setText(old?.name.orEmpty()); setSelection(text.length) }
        val boxes = listOf(1, 2, 3, 4, 5, 6, 0).map { n -> n to CheckBox(this).apply { text = words.weekday(n).take(3); contentDescription = words.weekday(n); textSize = 15f; minHeight = dp(44); isChecked = old?.days.orEmpty().contains(n) } }
        val hour = field().apply { inputType = InputType.TYPE_CLASS_TEXT; hint = w.planHour; setText(old?.time.orEmpty()) }
        val exercises = field().apply {
            isSingleLine = false
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_SENTENCES or InputType.TYPE_TEXT_FLAG_MULTI_LINE
            minLines = 4
            hint = w.exercises
            setText(old?.exercises.orEmpty().joinToString("\n"))
        }
        val below = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            addView(text(w.planDays, 13f, soft), column(4))
            addView(Flow(context, dp(8)).apply { for ((_, b) in boxes) addView(b) }, column(2))
            addView(hour, column(8))
            addView(exercises, column(8))
        }
        fun time() = hour.text.toString().trim()
        fun wrong(box: EditText, says: String) = false.also { box.error = says; box.requestFocus() }
        ask(w.plan, null, name, below, {
            when {
                name.text.isBlank() -> wrong(name, w.name)
                time().isNotEmpty() && HealthPlan.hour(time()) == null -> wrong(hour, words.refused.getValue(Refusal.BAD_HOUR))
                time().isNotEmpty() && boxes.none { it.second.isChecked } -> wrong(hour, words.refused.getValue(Refusal.HOUR_ALONE))
                else -> true
            }
        }) {
            // An empty hour takes out the one it had.
            val to = PlanWorkout(boxes.filter { it.second.isChecked }.map { it.first }, name.text.toString(), exercises.text.toString().lines(), time())
            change { it.changePlan(d, note, to, at, old?.name.orEmpty()) }
        }
    }

    /** A workout, with how much energy there was for it and how it went, when there is a log to write that in. */
    fun card(w: LoggedWorkout, log: Boolean, h: HealthPage) = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(12), dp(12), dp(12), dp(12))
        background = shape(Color.TRANSPARENT, 10, line)
        val day = capital(w.date.format(DateTimeFormatter.ofPattern("EEE, d MMM", words.locale)).replace(".", ""))
        addView(text(day, 13f, soft))
        addView(text(w.title.ifEmpty { words.aWorkout }, 17f, face = Typeface.create("serif", Typeface.BOLD)), column(1))
        if (!log) return@apply
        val energy = text(words.energy, 15f, soft)
        // The five numbers and the margins take the rest: on a narrow phone, or with large letters, the word goes above them.
        val above = resources.displayMetrics.widthPixels - dp(334) < energy.paint.measureText(words.energy)
        if (above) addView(energy, column(8))
        addView(LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            if (!above) addView(energy, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
            for (n in 1..5) addView(text("$n", 16f, if (n <= (w.energy ?: 0)) C.onAccent else C.text, Typeface.DEFAULT_BOLD).apply {
                gravity = Gravity.CENTER
                contentDescription = "${words.energy} $n/5"
                isSelected = n == w.energy
                // The same one again takes it out.
                taps(if (n <= (w.energy ?: 0)) C.accent else Color.TRANSPARENT, 22, if (n <= (w.energy ?: 0)) null else edge) { changeWorkout(w, energy = if (n == w.energy) 0 else n) }
            }, LinearLayout.LayoutParams(dp(44), dp(44)).apply { marginStart = if (above && n == 1) 0 else dp(6) })
        }, column(if (above) 4 else 8))
        joins(w, h)?.let { addView(it, column(10)) }
        addView(typed.box("${w.date} ${w.n ?: 0}", words.howItWent, w.words, true) { v, says -> v.changeWorkout(w.date, w.n ?: 0, null, says, w.words, LocalDate.now()) }, column(10))
    }

    /** What was recorded and a workout of the plan, as one entry of the log: a button to join them, or to change that. */
    private fun joins(w: LoggedWorkout, h: HealthPage): View? {
        val note = h.routine?.note ?: return null
        val names = h.plan.map { it.workout.name }
        val c = words.course
        fun join(name: String?) = change { it.joinPlan(note, w, name, LocalDate.now()) }
        // A workout of the plan written by itself, on a day this app recorded too.
        w.beside?.let { record -> return names.find { it.equals(w.title, ignoreCase = true) }?.let { own -> pill(c.joinRecord(record), c.joinRecord(record)) { join(own) } } }
        if (w.record == null || (names.isEmpty() && w.plan == null)) return null
        val choices = names.filter { it != w.plan }.map { it to it } + listOfNotNull(w.plan?.let { null to c.notJoined })
        val says = w.plan?.let { "${c.joinedTo}: $it" } ?: c.joinPlan
        return pill(says, "$says, ${w.title}") {
            AlertDialog.Builder(this).setTitle(c.joinedTo).setItems(choices.map { it.second }.toTypedArray()) { _, i -> join(choices[i].first) }.setNegativeButton(words.cancel, null).create().asPaper()
        }
    }

    private fun changeWorkout(w: LoggedWorkout, energy: Int) = change { it.changeWorkout(w.date, w.n ?: 0, energy, null, w.words, LocalDate.now()) }
}
