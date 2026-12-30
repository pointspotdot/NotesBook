// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.app.AlertDialog
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Typeface
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.LinearLayout
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import kotlinx.coroutines.launch
import os.notesbook.health.log.Area
import os.notesbook.health.log.AreaCard
import os.notesbook.health.log.AreaPage
import os.notesbook.health.log.Areas
import os.notesbook.health.log.DatedGame
import os.notesbook.health.log.DayNote
import os.notesbook.health.log.DayTaskList
import os.notesbook.health.log.Divider
import os.notesbook.health.log.Games
import os.notesbook.health.log.Refusal
import os.notesbook.health.log.RoleTasks

/** The days that are coming shown before the rest is asked for, as on the PC. */
private const val DAYS_AHEAD = 3
/** How many of the notes of a project or of a role are named before the rest is asked for, as on the PC. */
private const val NAMED = 4
private val PART_SIGNS = mapOf("events" to "📅", "meetings" to "💬", "writing" to "✍️", "ideas" to "💡")

/** An association, a job, or several in one section: what is coming, the inbox, the projects, the roles, and what went by. [openList]: goes to a list of the tasks. */
internal class AreasPage(notebook: Notebook, private val filing: Filing, private val openList: (DayTaskList) -> Unit) : NotebookPage(notebook) {
    /** Each area folds, when there's more than one. */
    fun show(v: Shown, d: Divider, p: AreaPage, notes: List<DayVault.Listed>) {
        val alone = p.areas.size == 1
        if (!alone && p.tasks.isNotEmpty()) page.addView(Flow(this, dp(8)).apply { areaTasks(p, true).forEach(::addView) }, column(12))
        val shows = p.areas.find { it.projects.isNotEmpty() }
        for (a in p.areas) if (alone || folding("area ${a.folder}", areaName(d, a), 0)) area(v, d, a, notes, if (alone) areaTasks(p, p.tasks.size > 1) else emptyList(), a === shows)
    }

    private fun areaName(d: Divider, a: Area) = a.name.ifEmpty { title(d) }

    private fun areaTasks(p: AreaPage, /** Says which list each is. */ named: Boolean) = p.tasks.map { (list, n) ->
        "${if (named) list.name else words.tasks}: ${words.area.toDo(n)}".let { says -> pill(says, says) { openList(list) } }
    }

    /** What is coming by day, the inbox, the projects and the roles with their notes, and together what went by and what was written. */
    private fun area(v: Shown, d: Divider, a: Area, notes: List<DayVault.Listed>, tasks: List<View>, /** With the choice of a list or cards. */ shows: Boolean) {
        fun open(path: String) = openToRead(d, DayVault.Listed(path, 0))
        val w = words.area
        if (a.coming.isNotEmpty()) page.addView(text(w.coming(a.coming.size), 15f, soft), column(4))
        val makes = d.makes.filter { m -> a.folders.sections[m.kind].orEmpty().contains(m.folder) }
        page.addView(Flow(this, dp(8)).apply {
            if (makes.size == 1) addView(makePill(d, makes[0], areaName(d, a)))
            if (makes.size > 1) addView(pill("+ ${w.newOne}", "${w.newOne}: ${areaName(d, a)}") {
                AlertDialog.Builder(context).setTitle(w.newOne).setItems(makes.map { words.makes.getValue(it.kind) }.toTypedArray()) { _, i -> make(d, makes[i]) }
                    .setNegativeButton(words.cancel, null).create().asPaper()
            })
            a.main?.let { addView(pill(w.about, "${w.about}: ${areaName(d, a)}") { open(it) }) }
            for (n in a.notes) addView(pill(Games.name(n), Games.name(n)) { open(n) })
            tasks.forEach(::addView)
        }, column(12))

        heading(words.nextGames)
        if (a.coming.isEmpty()) quiet(w.none)
        val days = a.coming.groupBy { it.date!! }.toList()
        val whole = "${a.folder} coming" in opened || days.size <= DAYS_AHEAD
        for ((date, all) in if (whole) days else days.take(DAYS_AHEAD)) page.addView(dayAhead(d, date, all, ::open), column(10))
        if (!whole) page.addView(row(w.moreComing(days.drop(DAYS_AHEAD).sumOf { it.second.size }), C.accent) { opened += "${a.folder} coming"; redraw(v) }, column())
        val to = a.eventsIn
        if (to != null && a.waiting.isNotEmpty()) page.addView(Flow(this, 0).apply { w.fileAll(a.waiting.size, Games.label(to)).let { says -> addView(pill(says, says) { fileEvents(a.waiting, to, says) }) } }, column(10))

        if (a.left.isNotEmpty()) heading("${w.inbox} (${a.left.size})")
        some("${a.folder} inbox", a.left, 6, v) { few ->
            for (n in few) page.addView(filing.row(n.name, n.date?.let { words.whenGame(n, false) }, { open(n.path) }) { filing.sort(n.path, a.folders) }, column())
        }

        if (a.projects.isNotEmpty()) {
            heading(w.projects)
            if (shows) page.getChildAt(page.childCount - 1).let { name ->
                page.removeView(name)
                page.addView(LinearLayout(this).apply {
                    gravity = Gravity.CENTER_VERTICAL
                    addView(name, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
                    addView(showAs(d.folder))
                }, column(20))
            }
            for (c in a.projects) if (asList(d.folder) && c.note != null) page.addView(line(c.name, c.says?.lineSequence()?.firstOrNull(), null, null) { open(c.note) }, column())
            else page.addView(card(v, "${a.folder} ${w.projects} ${c.name}", c, true, ::open), column(10))
        }
        if (a.roles.isNotEmpty()) heading(w.roles)
        for (c in a.roles) page.addView(LinearLayout(this).apply {
            addView(card(v, "${a.folder} ${w.roles} ${c.name}", c, false, ::open), LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
            addView(pill("+", w.newIn(c.name)) { addToRole(d, c) }.apply { gravity = Gravity.CENTER; minWidth = dp(44) }, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { marginStart = dp(8); topMargin = dp(4) })
        }, column(4))
        wentBy(v, a, notes, ::open)
    }

    /** Makes a note in a role's folder, or adds a task to the role's own note, which is made if it has none. */
    private fun addToRole(d: Divider, c: AreaCard) {
        val w = words.area
        val name = field().apply { hint = if (c.folder == null) w.whatToDo else words.noteName }
        val kind = if (c.folder == null) null else choice(w.roleMakes).apply { setOnCheckedChangeListener { _, id -> name.hint = if (id == 2) w.whatToDo else words.noteName } }
        val isTask = { kind == null || kind.checkedRadioButtonId == 2 }
        val said = { name.text.toString().let { if (isTask()) RoleTasks.said(it) else DayNote.noteName(it) } }
        ask(w.newIn(c.name), null, name, kind, { said().isNotEmpty().also { if (!it) say(words.refused.getValue(Refusal.EMPTY)) } }) {
            val what = said()
            val pt = isPt()
            // An empty note, as the PC makes it.
            val plain = d.copy(template = null, templateText = null)
            if (isTask()) change({ say(w.taskAdded(c.name)) }) { vault -> vault.changeNote(c.note ?: vault.create(plain, c.folder!!, c.name)) { RoleTasks.with(it, what, pt) } }
            else scope.launch { inVault { it.create(plain, c.folder!!, what) }?.onFailure(::sayWhy)?.onSuccess { go(Place(d.folder, it, writing = true)) } }
        }
    }

    /** A day that's coming: its date, and what there is, each once. */
    private fun dayAhead(d: Divider, date: LocalDate, all: List<DatedGame>, open: (String) -> Unit) = LinearLayout(this).apply {
        fun said(pattern: String) = date.format(DateTimeFormatter.ofPattern(pattern, words.locale))
        addView(LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            setPadding(0, dp(5), 0, dp(6))
            background = shape(colourOf(d.folder) ?: C.accent, 8, if (date == LocalDate.now()) C.text else null)
            val ink = ink(0x2B2B31, 0xFFFDF9)
            for ((s, size) in listOf((if (date == LocalDate.now()) words.today.lowercase(words.locale) else said("EEE").take(3)) to 13f, "${date.dayOfMonth}" to 20f, said("MMM").replace(".", "") to 13f)) addView(text(s, size, ink, if (size > 13f) Typeface.create("serif", Typeface.BOLD) else null).apply { gravity = Gravity.CENTER; includeFontPadding = false; setPadding(0, dp(1), 0, dp(1)) }, column())
            contentDescription = said("EEEE, d MMMM")
        }, LinearLayout.LayoutParams(dp(54), WRAP_CONTENT).apply { topMargin = dp(2) })
        addView(LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            for (n in all) addView(LinearLayout(context).apply {
                gravity = Gravity.CENTER_VERTICAL
                minimumHeight = dp(if (all.size == 1) 68 else 48)
                setPadding(dp(12), dp(4), dp(4), dp(4))
                if (n.time.isNotEmpty()) addView(text(n.time, 14f, soft), LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { marginEnd = dp(12) })
                addView(LinearLayout(context).apply {
                    orientation = LinearLayout.VERTICAL
                    addView(text(n.name, 16f).apply { if (n.cancelled) paintFlags = paintFlags or Paint.STRIKE_THRU_TEXT_FLAG })
                    words.aheadSays(n)?.let { addView(text(it, 13f, soft)) }
                }, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
                contentDescription = listOf(n.name, words.whenGame(n, false)).joinToString(", ")
                taps(Color.TRANSPARENT, 8) { open(n.path) }
            }, column())
        }, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
    }

    /** Sends the events that wait in the inbox to their folder, once the person has seen which. */
    private fun fileEvents(all: List<DatedGame>, to: String, says: String) = AlertDialog.Builder(this).setTitle(says)
        .setMessage(words.area.fileAllText(Games.label(to)) + "\n\n" + all.joinToString("\n") { n -> "• " + listOfNotNull(n.date?.let(::shortDay), n.name).joinToString(" · ") })
        .setPositiveButton(says) { _, _ -> change({ say(words.area.filedAll(all.size, Games.label(to))) }) { vault -> for (n in all) vault.file(n.path, to) } }
        .setNegativeButton(words.cancel, null).create().asPaper()

    /** Which part each area's past shows alone, by its folder. */
    private val onlyPart = mutableMapOf<String, String>()

    /** The past events, the meetings, the texts and the ideas, the last one first, each with the first thing it says. */
    private fun wentBy(v: Shown, a: Area, notes: List<DayVault.Listed>, open: (String) -> Unit) {
        val parts = Areas.PAST.filter { !a.past[it].isNullOrEmpty() }
        if (parts.isEmpty()) return
        val w = words.area
        heading(w.wentBy)
        val only = onlyPart[a.folder]?.takeIf { it in parts }
        if (parts.size > 1) page.addView(Flow(this, dp(8)).apply {
            for ((part, name) in listOf(null to w.all) + parts.map { it to w.past.getValue(it) }) addView(countButton(name, part?.let { a.past.getValue(it).size } ?: parts.sumOf { a.past.getValue(it).size }, part == only) {
                if (part == null) onlyPart -= a.folder else onlyPart[a.folder] = part
                redraw(v)
            })
        }, column(10))
        val changed = notes.associate { it.path to it.changed }
        fun day(n: DatedGame) = n.date ?: java.time.Instant.ofEpochMilli(changed[n.path] ?: 0).atZone(java.time.ZoneId.systemDefault()).toLocalDate()
        val all = parts.filter { only == null || it == only }.flatMap { part -> a.past.getValue(part).map { part to it } }.sortedByDescending { day(it.second) }
        some("${a.folder} past ${only.orEmpty()}", all, 6, v) { few -> for ((part, n) in few) page.addView(LinearLayout(this).apply {
            gravity = Gravity.CENTER_VERTICAL
            minimumHeight = dp(56)
            setPadding(dp(4), dp(6), dp(4), dp(6))
            addView(text(PART_SIGNS.getValue(part), 16f), LinearLayout.LayoutParams(dp(32), WRAP_CONTENT))
            val says = words.pastSays(n, a.says[n.path])
            addView(LinearLayout(context).apply {
                orientation = LinearLayout.VERTICAL
                addView(text(n.name, 16f))
                if (says.isNotEmpty()) addView(text(says, 13f, soft).apply { maxLines = 1; ellipsize = android.text.TextUtils.TruncateAt.END })
            }, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
            addView(text(shortDay(day(n)), 13f, soft), LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { marginStart = dp(10) })
            contentDescription = listOf(w.past.getValue(part), n.name, says, shortDay(day(n))).filter(String::isNotEmpty).joinToString(", ")
            taps(Color.TRANSPARENT, 8) { open(n.path) }
        }, column()) }
    }

    /** A project or a role: how its note begins, and its other notes, the first few until the rest is asked for. */
    private fun card(v: Shown, key: String, c: AreaCard, /** A project's has a frame. */ framed: Boolean, open: (String) -> Unit) = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        if (framed) { setPadding(dp(12), dp(2), dp(12), dp(10)); background = shape(Color.TRANSPARENT, 10, line) } else setPadding(0, 0, 0, dp(6))
        addView(LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_VERTICAL
            minimumHeight = dp(44)
            setPadding(0, dp(8), 0, dp(4))
            addView(text(c.name, if (framed) 17f else 16f, face = Typeface.create("serif", Typeface.BOLD)))
            c.says?.let { addView(text(it, if (framed) 15f else 14f, if (framed) C.text else soft).apply { maxLines = if (framed) 4 else 2; ellipsize = android.text.TextUtils.TruncateAt.END }, column(3)) }
            if (!framed && c.toDo > 0) addView(text(words.area.toDo(c.toDo), 13f, soft), column(2))
            c.note?.let { n -> taps(Color.TRANSPARENT, 8) { open(n) } }
        }, column())
        val whole = key in opened || c.notes.size <= NAMED
        if (c.notes.isNotEmpty()) addView(Flow(context, dp(8)).apply {
            for (n in if (whole) c.notes else c.notes.take(NAMED)) addView(pill(Games.name(n), Games.name(n)) { open(n) })
            if (!whole) words.area.moreNotes(c.notes.size - NAMED).let { says -> addView(pill(says, "${c.name}: $says") { opened += key; redraw(v) }.apply { setTextColor(C.accent); background = null }) }
        }, column(6))
    }
}

/** What is said under something that's coming: whether it was cancelled, and where it is. */
internal fun Words.aheadSays(n: DatedGame) = listOfNotNull(cancelled.takeIf { n.cancelled }, n.place.ifEmpty { null }).joinToString(" · ").ifEmpty { null }

/** What is said under something that went by: whether it was cancelled, and the [first] thing written in it. */
internal fun Words.pastSays(n: DatedGame, first: String?) = listOfNotNull(cancelled.takeIf { n.cancelled }, first).joinToString(" · ")
