// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.app.AlertDialog
import android.content.Intent
import os.notesbook.health.log.DayTaskList
import os.notesbook.health.log.LinearLayout as Linear

/** What the + at the top adds, where there is more than one thing to choose from. */
internal class PlusButton(notebook: Notebook, private val dayPage: DayPage, private val dayMedia: DayMedia, private val tasksPage: TasksPage, private val issuesPage: IssuesPage) : NotebookPage(notebook) {
    fun quickNote() = startActivity(Intent(this, ShareActivity::class.java).setAction(ShareActivity.ACTION_CAPTURE))

    /** In Today and in Home; [l]: Linear's teams and states, null without it. */
    fun inDay(d: Day, l: Linear?) {
        val what = (listOf(words.quickNote, words.task, words.mediaAdd, words.withAdd) + listOfNotNull(words.issue.new.takeIf { l != null })).toTypedArray()
        AlertDialog.Builder(this).setTitle(words.add).setItems(what) { _, i ->
            when (i) {
                0 -> quickNote()
                1 -> tasksPage.add(d.layout.lists)
                2 -> dayMedia.add(d)
                4 -> l?.let(issuesPage::new)
                else -> dayPage.addWho(d)
            }
        }.create().asPaper()
    }

    /** On the tasks' page: in the list it shows alone, or an issue. */
    fun taskOrIssue(lists: List<DayTaskList>, l: Linear?) {
        fun task() = tasksPage.add(lists, lists.indexOfFirst { it.note == tasksPage.only }.coerceAtLeast(0))
        if (l == null) return task()
        if (lists.isEmpty()) return issuesPage.new(l)
        AlertDialog.Builder(this).setTitle(words.add).setItems(arrayOf(words.task, words.issue.new)) { _, i -> if (i == 0) task() else issuesPage.new(l) }.create().asPaper()
    }
}
