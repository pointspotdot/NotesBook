// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.app.AlertDialog
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Paint
import android.view.Gravity
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.CheckBox
import android.widget.LinearLayout
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit
import os.notesbook.health.log.DayNote
import os.notesbook.health.log.DayTaskList
import os.notesbook.health.log.ListTask
import os.notesbook.health.log.TaskPage
import os.notesbook.health.log.WhoWith

/** The synced lists' page, and their tasks wherever they are shown: a line for each, to tick and to change. [lists]: the ones synced now. */
internal class TasksPage(notebook: Notebook, private val lists: () -> List<DayTaskList>) : NotebookPage(notebook) {
    /** The only list shown, by its note, or null for all. */
    var only: String? = null

    /** What was ticked since the page was opened, by number: it stays in its part. */
    val ticked = mutableSetOf<String>()

    /** Another page opens: this one starts afresh the next time. */
    fun leave() { only = null; ticked.clear() }

    /** Every synced list together, by when each task is due; the old ones and the done start folded. */
    fun show(p: TaskPage) {
        val only = only?.takeIf { o -> p.lists.any { it.note == o } }
        val open = p.groups.filterKeys { it != "old" && it != "done" }.values.flatten().filter { !it.checked }
        if (p.lists.size > 1) page.addView(Flow(this, dp(8)).apply {
            for ((note, name) in listOf(null to words.allLists) + p.lists.map { it.note to it.name }) addView(countButton(name, open.count { note == null || it.list == note }, note == only, dot = note?.let { inkOf(it, name) }) { this@TasksPage.only = note; shown?.let(::redraw) })
        }, column(16))
        var any = false
        for (g in TaskPage.GROUPS) {
            val all = p.groups[g].orEmpty().filter { only == null || it.list == only }
            if (all.isEmpty()) continue
            any = true
            val folds = g == "old" || g == "done"
            val done = all.count { it.checked }
            if (!folding("tasks-$g", words.taskGroups.getValue(g), if (g == "done") all.size else all.size - done, folds, says = if (g == "today" && done > 0) words.taskPen.doneOf(done, all.size) else null)) continue
            if (g == "old") quiet(words.oldTasks)
            for (t in all) line(t, dated = g != "today", late = g == "overdue")
        }
        if (!any) quiet(words.noTasksHere)
    }

    /** A task of a list, with its details below: two lines of them, until they are tapped. */
    fun line(t: ListTask, dated: Boolean, late: Boolean) {
        val below = listOfNotNull(
            WhoWith.names(t.with?.who)?.let(words.whoWith.and), t.from, t.older.size.takeIf { it > 0 }?.let(words.older), words.notSent.takeIf { t.id == null },
        )
        page.addView(row(t.title, t.list, t.listName, below, t.repeats, t.due?.takeIf { dated }?.let { runCatching { LocalDate.parse(it) }.getOrNull() }, late && !t.checked, t.checked, onEdit = { edit(t) }.takeIf { t.changes || t.givesWho }, url = t.url, onTick = t.id?.let { id -> { on ->
            // It stays where it was, struck through, until the page is opened again.
            if (on) ticked += id
            change { it.tickTask(id, t.title, t.list, on) }
        } }), column())
        t.details?.trim()?.takeIf(String::isNotEmpty)?.let { d ->
            page.addView(text(d, 14f, soft).apply {
                maxLines = 2
                ellipsize = android.text.TextUtils.TruncateAt.END
                setPadding(dp(8), dp(2), dp(8), dp(8))
                taps(Color.TRANSPARENT, 8) { maxLines = if (maxLines == 2) Int.MAX_VALUE else 2 }
            }, column().apply { marginStart = dp(30) })
        }
    }

    /** The colours of the lists, by their place among the synced ones: the PC has the same (notebook.css, .l0 to .l7). */
    private val inks by lazy {
        listOf(ink(0xD06A3C, 0xEC935F), ink(0x6D63C4, 0xA59DF0), ink(0x1D8F78, 0x55C4AB), ink(0xB8860B, 0xE6BD66), ink(0xC2487A, 0xEE8DB3), ink(0x2F77B5, 0x7DB9EA), ink(0x7A8B2A, 0xB9CB62), ink(0x7D5A44, 0xC79F86))
    }
    private fun inkOf(note: String?, name: String) = TaskPage.place(lists(), note, name).let { if (it < 0) edge else inks[it % inks.size] }

    /**
     * A task: a circle to tick, its words with its list below, and its day at the edge. Only the circle ticks it: a tap on the
     * rest changes it. [below] is said after the list.
     */
    fun row(title: String, list: String?, listName: String, below: List<String>, repeats: Boolean, due: LocalDate?, late: Boolean, checked: Boolean, onEdit: (() -> Unit)?, /** Its own page, opened from the arrow at the end. */ url: String? = null, onTick: ((Boolean) -> Unit)?) = LinearLayout(this).apply {
        gravity = Gravity.CENTER_VERTICAL
        minimumHeight = dp(56)
        val near = due?.let { words.dueSays(it, LocalDate.now(), late) }
        val said = listOf(listName) + below + listOfNotNull(words.taskPen.again.takeIf { repeats })
        addView(CheckBox(context).apply {
            buttonDrawable = android.graphics.drawable.StateListDrawable().apply {
                addState(intArrayOf(android.R.attr.state_checked), getDrawable(R.drawable.ic_task_done)?.mutate())
                addState(intArrayOf(), getDrawable(R.drawable.ic_task_open)?.mutate())
            }
            buttonTintList = ColorStateList(arrayOf(intArrayOf(android.R.attr.state_checked), intArrayOf()), intArrayOf(C.ok, edge))
            setPadding(0, 0, 0, 0)
            isChecked = checked
            isEnabled = onTick != null
            contentDescription = title
            setOnCheckedChangeListener { _, on -> onTick?.invoke(on) }
        }, LinearLayout.LayoutParams(dp(40), dp(48)).apply { marginStart = -dp(4) })
        addView(LinearLayout(context).apply {
            gravity = Gravity.CENTER_VERTICAL
            minimumHeight = dp(56)
            addView(LinearLayout(context).apply {
                orientation = LinearLayout.VERTICAL
                addView(text(title, 16f, if (checked) soft else C.text).apply { if (checked) paintFlags = paintFlags or Paint.STRIKE_THRU_TEXT_FLAG })
                addView(LinearLayout(context).apply {
                    gravity = Gravity.CENTER_VERTICAL
                    addView(dot(inkOf(list, listName)), LinearLayout.LayoutParams(dp(9), dp(9)).apply { marginEnd = dp(6) })
                    addView(text((listOf(listName + if (repeats) " ↻" else "") + below).joinToString(" · "), 13f, soft))
                })
            }, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
            near?.let {
                addView(text(it, 13f, if (late) ink(0x8F2F1B, 0xFFB5A3) else C.text).apply {
                    setPadding(dp(10), dp(3), dp(10), dp(3))
                    background = shape(if (late) ink(0xFBE4DE, 0x4A2A24) else ink(0xF3ECDD, 0x303038), 12)
                }, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { marginStart = dp(8) })
            }
            contentDescription = (listOf(if (onEdit != null) words.taskPen.change(title) else title) + said + listOfNotNull(near)).joinToString(", ")
            onEdit?.let { edit -> taps(Color.TRANSPARENT, 8, onTap = edit) }
        }, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
        url?.let { addView(barButton(R.drawable.ic_open_in_new, words.taskPen.inLinear(title)) { openWeb(it) }.apply { setColorFilter(soft); scaleX = 0.8f; scaleY = 0.8f }, LinearLayout.LayoutParams(dp(48), dp(48))) }
    }

    /** Asks for a new task: its words, its day and its list. */
    fun add(lists: List<DayTaskList>, picked: Int = 0) {
        if (lists.isEmpty()) return say(words.noLists)
        val title = field().apply { hint = words.whatTask }
        val list = choice(lists.map { it.name }, picked)
        var due: LocalDate? = TaskPage.nearDays(LocalDate.now())[lastDay]
        val day = dueOn(due) { due = it; TaskPage.nearDays(LocalDate.now()).indexOf(it).takeIf { i -> i >= 0 }?.let { i -> lastDay = i } }
        val below = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            addView(day, column())
            if (lists.size > 1) addView(list, column(8))
        }
        ask(words.task, null, title, below) {
            change { it.changeList(lists[list.checkedRadioButtonId - 1].note) { t -> DayNote.withNewTask(t, title.text.toString(), due) } }
        }
    }

    /** The day last given to a new task: its place in [TaskPage.nearDays]. */
    private var lastDay = 0

    /** Changes a task's words, its day and who it's with, in its list's note: the PC sends the first two to Google. */
    fun edit(t: ListTask) {
        val w = words.taskPen
        val delete = w.delete to { sure(w.deleteAsk, "${t.title}\n\n${w.deleteText}", w.delete) { change({ say(w.deleted(t.title)) }) { it.deleteTask(t) } } }
        if (t.from != null) return AlertDialog.Builder(this).setTitle(t.title).setMessage(w.inNote(t.from)).setNeutralButton(delete.first) { _, _ -> delete.second() }.setNegativeButton(words.cancel, null).create().asPaper()
        if (t.repeats || t.list.isEmpty()) return askWho(t.title, w.repeats.takeIf { t.repeats }, t.with, t.repeats, delete.takeIf { !t.repeats }) { to -> change { it.taskWho(t, to) } }
        val who = WhoPen(this, t.with, false)
        val first = t.due?.let { runCatching { LocalDate.parse(it) }.getOrNull() }
        var due = first
        val title = field().apply { setText(t.raw); setSelection(text.length) }
        val more = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            addView(dueOn(first) { due = it })
            addView(text(words.with, 14f, soft), column(16))
            addView(who.field, column())
            addView(who.rest, column(4))
        }
        ask(w.title, null, title, more, other = delete) {
            val with = who.value()
            if (title.text.toString() != t.raw || due != first || with != t.with)
                change({ if (due != first) say(due?.let { w.moved(longDay(it)) } ?: w.dayless) }) { it.changeList(t.list) { note -> TaskPage.changed(note, t, title.text.toString(), due, with) } }
        }
    }
}

/** Whether a task only the day has can be given who it's with: a Linear issue has its own. */
internal val ListTask.givesWho get() = id != null && !checked && list.isEmpty() && url == null

/** When a task is due, said from [today]: "3 days ago" of one that is late, "tomorrow", "Wed, 30 Dec" in the next days, or the day alone. */
internal fun Words.dueSays(day: LocalDate, today: LocalDate, late: Boolean): String {
    val n = ChronoUnit.DAYS.between(today, day)
    return when {
        late && n in -30..-1 -> taskPen.ago(-n)
        n == 1L -> taskPen.tomorrow.lowercase(locale)
        n in 2..13 -> day.format(DateTimeFormatter.ofPattern("EEE", locale)).take(3) + ", " + shortDay(day)
        else -> shortDay(day)
    }
}
