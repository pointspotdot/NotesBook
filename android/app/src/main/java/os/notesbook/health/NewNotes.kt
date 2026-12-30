// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.app.AlertDialog
import android.graphics.Color
import android.graphics.Typeface
import android.view.Gravity
import android.view.View
import android.widget.CheckBox
import android.widget.LinearLayout
import android.widget.ScrollView
import androidx.core.view.ViewCompat
import java.time.LocalDate
import java.time.LocalTime
import kotlinx.coroutines.launch
import os.notesbook.health.log.DayNote
import os.notesbook.health.log.Divider
import os.notesbook.health.log.Make
import os.notesbook.health.log.NewGame
import os.notesbook.health.log.NewGames
import os.notesbook.health.log.ProjectType
import os.notesbook.health.log.Refusal

/** Making a note: which kind, its name and what else is asked of it, and then it opens to be written. [newGame] asks for one of a system's. */
internal class NewNotes(notebook: Notebook, private val newGame: (Divider, NewGames, NewGame) -> Unit) : NotebookPage(notebook) {
    /** The days' notes are the PC's to make, the lists' notes come from Google's, and the archive is for what's finished. */
    fun takes(d: Divider) = d.kind != "calendar" && d.kind != "tasks" && !d.archive

    /** Which kind of note, when the divider's page makes some; and one of any other kind, as before. */
    fun choose(d: Divider) {
        if (d.makes.isEmpty()) return plain(d)
        val box = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(22), dp(6), dp(22), dp(4)) }
        val dialog = AlertDialog.Builder(this).setTitle(words.newNote).setView(ScrollView(this).apply { addView(box) }).setNegativeButton(words.cancel, null).create()
        fun kind(name: String, onTap: () -> Unit) = text(name, 16f).apply {
            gravity = Gravity.CENTER_VERTICAL
            minHeight = dp(48)
            setPadding(dp(16), dp(8), dp(16), dp(8))
            taps(Color.TRANSPARENT, 24, edge) { dialog.dismiss(); onTap() }
        }
        val groups = d.makes.groupBy { it.group }
        for ((group, makes) in groups) {
            if (group != null) box.addView(text(group, 14f, soft, Typeface.DEFAULT_BOLD).apply { ViewCompat.setAccessibilityHeading(this, true) }, column(14))
            box.addView(Flow(this, dp(8)).apply { for (m in makes) addView(kind(words.makes[m.kind] ?: m.kind) { ask(d, m) })
                d.newGames?.let { all -> all.systems.find { it.system.substringAfterLast('/') == group }?.let { g -> addView(kind(words.newGame) { newGame(d, all, g) }) } } }, column(8))
        }
        box.addView(row(words.emptyNew, C.accent) { dialog.dismiss(); plain(d) }, column(14))
        dialog.asPaper()
    }

    /** Asks a new note's name, and its day when it has one, and opens it to write. */
    fun ask(d: Divider, m: Make) {
        if (prefs.vaultUri == null) return
        var date = LocalDate.now()
        val name = field().apply { hint = words.noteName; m.title?.let { setText(it); setSelection(it.length) } }
        fun moon() = "🌙 ${m.moonNames.getOrNull(Make.moonOn(date)).orEmpty()}"
        val phase = if (m.moonKey == null) null else text(moon(), 14f, soft)
        val day = dayPicker(date) { date = it; phase?.text = moon() }
        // What else is asked, and the property it goes in.
        val more = mapOf("appointment" to ("specialty" to words.specialty), "practice" to ("type" to words.spirit.practiceKind))[m.kind]
        val specialty = more?.let { (_, says) -> field().apply { hint = says } }
        val about = if (m.kind == "practice") field().apply { hint = words.spirit.whatItIs } else null
        // An appointment's hour, how long it takes, where, and whether it goes to the calendar.
        var hour: LocalTime? = null
        var minutes = 60
        val where = m.visit?.let { field().apply { hint = words.visits.place } }
        val goes = m.visit?.calendar?.let { CheckBox(this).apply { text = words.visits.inCalendar(it); textSize = 16f; minHeight = dp(48); isChecked = true } }
        val long = m.visit?.let { val all = listOf(15, 30, 45, 60, 90, 120, 180); picker(words.visits.howLong, all.map(words.visits.minutes), all.indexOf(60)) { minutes = all[it] }.apply { visibility = View.GONE } }
        val below = if (specialty == null) day.takeIf { m.dated } else LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            addView(specialty, column())
            about?.let { addView(it, column(10)) }
            addView(day, column(10))
            if (m.visit != null) {
                addView(hourPicker { hour = it; long?.visibility = if (it == null) View.GONE else View.VISIBLE }, column(10))
                addView(long, column(10))
                addView(where, column(10))
                goes?.let { addView(it, column(6)) }
            }
            phase?.let { addView(it, column(6)) }
        }
        val from = m.template?.let { "${words.fromTemplate}: ${it.substringAfterLast('/').removeSuffix(".md")}" }
        ask(listOfNotNull(words.makes[m.kind] ?: m.kind, m.group).joinToString(" · "), from, name, below) {
            val title = DayNote.noteName(name.text.toString())
            if (title.isEmpty()) return@ask say(words.refused.getValue(Refusal.EMPTY))
            val its = specialty?.text?.toString()?.replace(Regex("\\s+"), " ")?.trim().orEmpty()
            val visit = m.visit?.values(hour, minutes, where?.text?.toString().orEmpty(), goes?.isChecked != false).orEmpty()
            val what = m.copy(set = m.set + visit + if (its.isEmpty()) emptyMap() else mapOf(more!!.first to DayNote.yaml(its)))
            look({ it.create(what, title, date, about?.text?.toString().orEmpty()) }) { go(Place(d.folder, it, writing = true)) }
        }
    }

    private fun plain(d: Divider) {
        if (prefs.vaultUri == null) return
        scope.launch {
            val folders = inVault { it.folders(d.folder) }?.getOrNull() ?: listOf(d.folder)
            val name = field().apply { hint = words.noteName }
            val folder = choice(folders.map { f -> f.removePrefix(d.folder).trim('/').replace("/", " / ").ifEmpty { title(d) } })
            val from = when {
                d.template != null -> "${words.fromTemplate}: ${d.template.substringAfterLast('/').dropLast(3)}"
                d.templateText == null && d.makes.isEmpty() && d.kind in OWN_KINDS -> words.plainNote
                else -> null
            }
            // A project's kind, whose template it starts from.
            var type: ProjectType? = null
            val kinds = if (d.types.isEmpty()) null else picker(words.fields.project.getValue("category"), listOf(words.fields.noType) + d.types.map { it.name }) { type = d.types.getOrNull(it - 1) }
            val below = if (kinds == null) folder.takeIf { folders.size > 1 } else LinearLayout(context).apply {
                orientation = LinearLayout.VERTICAL
                addView(kinds, column())
                if (folders.size > 1) addView(folder, column(10))
            }
            ask(words.newNote, from.takeIf { kinds == null }, name, below) {
                val title = DayNote.noteName(name.text.toString())
                if (title.isEmpty()) return@ask say(words.refused.getValue(Refusal.EMPTY))
                val to = folders[folder.checkedRadioButtonId - 1]
                look({ it.create(d, to, title, type) }) { go(Place(d.folder, it, writing = true)) }
            }
        }
    }

    private companion object {
        /** The pages whose notes start, on the PC, each kind from its own template. */
        val OWN_KINDS = setOf("area", "systems", "crafts", "people")
    }
}
