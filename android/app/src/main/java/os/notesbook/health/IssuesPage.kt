// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.app.AlertDialog
import android.graphics.Color
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.TextView
import java.time.LocalDate
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import os.notesbook.health.log.Divider
import os.notesbook.health.log.Issue
import os.notesbook.health.log.Issues
import os.notesbook.health.log.LinearLayout as Linear

/** Linear's issues: their page, the top of an issue's note, and a new one. What is changed here is written in the notes, and the PC sends it to Linear. */
internal class IssuesPage(notebook: Notebook) : NotebookPage(notebook) {
    /** By state, in the order Linear has them: those done start folded. */
    fun show(d: Divider, l: Linear, all: List<Issue>, /** The words of those the PC hasn't made yet. */ coming: List<String>, today: LocalDate) {
        val w = words.issue
        if (coming.isNotEmpty()) {
            heading(w.coming)
            for (s in coming) page.addView(text(s, 16f, soft).apply { setPadding(dp(8), dp(6), dp(8), dp(6)) }, column())
        }
        if (all.isEmpty()) quiet(w.none)
        for ((state, some) in Issues.groups(l, all)) {
            if (!folding("issues $state", state.ifEmpty { w.noState }, some.size, folds = some.all { it.closed != null })) continue
            for (i in some) page.addView(line(d, l, i, today), column())
        }
    }

    private fun line(d: Divider, l: Linear, i: Issue, today: LocalDate) = LinearLayout(this).apply {
        gravity = Gravity.CENTER_VERTICAL
        val late = i.closed == null && i.due != null && i.due < today
        val says = words.issueSays(i)
        addView(LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_VERTICAL
            minimumHeight = dp(56)
            setPadding(dp(8), dp(6), dp(8), dp(6))
            addView(text(i.title, 16f, if (i.closed != null) soft else C.text))
            addView(text(says, 13f, if (late) ink(0x8F2F1B, 0xFFB5A3) else soft))
            contentDescription = "${i.title}, $says"
            taps(Color.TRANSPARENT, 8) { openToRead(d, DayVault.Listed(i.path, 0)) }
        }, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
        addView(statePill(l, i))
    }

    private fun statePill(l: Linear, i: Issue): TextView {
        val now = i.state.ifEmpty { words.issue.noState }
        return pill("$now ▾", words.issue.stateOf(i.title, now)) { pickOne(words.issue.state, (Issues.states(l, i) + i.state).filter(String::isNotEmpty).distinct().map { it to it }, i.state) { send(i, "state", it, it) } }
            .apply { maxWidth = dp(150); maxLines = 1; ellipsize = android.text.TextUtils.TruncateAt.END }
    }

    private fun pickOne(title: String, all: List<Pair<String, String>>, now: String, onPick: (String) -> Unit) =
        AlertDialog.Builder(this).setTitle(title).setSingleChoiceItems(all.map { it.second }.toTypedArray(), all.indexOfFirst { it.first == now }) { dialog, at -> dialog.dismiss(); onPick(all[at].first) }
            .setNegativeButton(words.cancel, null).create().asPaper()

    /** Writes it in the issue's note: the PC sends it to Linear. */
    private fun send(i: Issue, what: String, to: String, says: String) = change({ say(words.issue.moved(i.issue, says)) }) { it.changeNote(i.path) { t -> Issues.with(t, i.issue, what, to) } }

    /** At the top of an issue's note: its state, its priority, its day and its person, each changed with a tap. */
    fun top(l: Linear, i: Issue) {
        val w = words.issue
        page.addView(Flow(this, dp(8)).apply {
            addView(statePill(l, i))
            val priority = w.priorities.getValue(i.priority)
            addView(pill("$priority ▾", "${w.priority}: $priority") { pickOne(w.priority, Issues.PRIORITIES.map { it to w.priorities.getValue(it) }, i.priority) { send(i, "priority", it, w.priorities.getValue(it)) } })
            val day = i.due?.let(::longDay)
            addView(pill(i.due?.let { "${w.due}: ${shortDay(it)}" } ?: "+ ${w.due}", "${w.due}: ${day ?: words.taskGroups.getValue("noDate")}") {
                var due = i.due
                AlertDialog.Builder(context).setTitle(w.due).setView(LinearLayout(context).apply { setPadding(dp(22), dp(8), dp(22), 0); addView(dueOn(due) { due = it }, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT)) })
                    .setPositiveButton(words.save) { _, _ -> if (due != i.due) send(i, "due", due?.toString().orEmpty(), due?.let(::longDay) ?: words.taskGroups.getValue("noDate")) }
                    .setNegativeButton(words.cancel, null).create().asPaper()
            })
            addView(pill(if (i.assignee.isEmpty()) "+ ${w.person}" else "${w.person}: ${i.assignee}", "${w.person}: ${i.assignee.ifEmpty { "—" }}") {
                val who = field().apply { hint = i.assignee }
                ask(w.person, w.personHint, who, assigneesFor(who)) { who.text.toString().trim().let { if (it.isNotEmpty() && it != i.assignee) send(i, "assignee", it, it) } }
            })
            i.url?.let { addView(pill("Linear ↗", words.taskPen.inLinear(i.title)) { openWeb(it) }) }
        }, column(10))
    }

    /** The names other issues are given to, to tap. */
    private fun assigneesFor(who: EditText): View {
        var known = emptyList<Offer>()
        val (offers, again) = offered(who, atOnce = true) { known }
        prefs.vaultUri?.let { uri -> scope.launch {
            known = withContext(Dispatchers.IO) { runCatching { DayVault(context, uri).assignees() }.getOrDefault(emptyList()) }.map { Offer(it) }
            again()
        } }
        return offers
    }

    /** Asks for a new one: its words, its day, its team when there are several, and whose it is. */
    fun new(l: Linear) {
        val w = words.issue
        val title = field().apply { hint = w.what }
        var due: LocalDate? = null
        val team = choice(l.teams.map { it.name })
        val who = field().apply { hint = w.who }
        val below = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            addView(dueOn(null) { due = it }, column())
            if (l.teams.size > 1) { addView(text(w.team, 13f, soft), column(12)); addView(team, column()) }
            addView(who, column(8))
            addView(text(w.mine, 13f, soft))
            addView(assigneesFor(who), column(4))
            addView(text(w.said, 13f, soft), column(12))
        }
        ask(w.new, null, title, below) {
            val key = if (l.teams.size > 1) l.teams[team.checkedRadioButtonId - 1].key else null
            change({ say(w.sent) }) { it.newIssue(LocalDate.now(), Issues.line(title.text.toString(), key, who.text.toString(), due)) }
        }
    }
}

/** What is said under an issue's title: its number, whose it is, its day and its priority, those it has. */
internal fun Words.issueSays(i: Issue) =
    listOfNotNull(i.issue, i.assignee, i.due?.let(::shortDay), i.priority.takeIf(String::isNotEmpty)?.let(issue.priorities::getValue)).filter(String::isNotEmpty).joinToString(" · ")
