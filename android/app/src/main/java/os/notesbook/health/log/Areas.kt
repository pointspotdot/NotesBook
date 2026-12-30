// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import os.notesbook.health.ScreenText
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

/** An association, a job: its folder, its name ("" for the divider itself), and the folders of each part, by the part's name on the PC. */
data class AreaFolders(val folder: String, val name: String, val sections: Map<String, List<String>>) {
    /** Whether a note is in its inbox, or in a folder there. */
    fun inInbox(path: String) = sections["inbox"].orEmpty().any { path.startsWith("$it/") }

    /** The folders of its other parts, where what is in the inbox goes. */
    val places get() = sections.filterKeys { it != "inbox" }.values.flatten()

    /** What one of its folders is called on the page: without its own, and without the numbers that only sort them. */
    fun nameOf(f: String) = f.removePrefix("$folder/").split("/").joinToString(" / ", transform = Games::label)

    companion object {
        fun of(said: Any?, inside: (String) -> Boolean): List<AreaFolders> = (said as? List<*>).orEmpty().mapNotNull { a ->
            val m = a as? Map<*, *> ?: return@mapNotNull null
            val folder = (m["folder"] as? String)?.takeIf(inside) ?: return@mapNotNull null
            val parts = (m["sections"] as? Map<*, *>).orEmpty().entries.mapNotNull { (k, v) ->
                (k as? String)?.let { it to (v as? List<*>).orEmpty().filterIsInstance<String>().filter(inside) }
            }
            AreaFolders(folder, m["name"] as? String ?: "", parts.toMap())
        }
    }
}

/** What the page needs of a note, read once. [says]: how it begins, when that is words. */
data class AreaNote(val path: String, val date: LocalDate?, val time: String, val place: String, val cancelled: Boolean, val says: String?, /** The first thing written in it that isn't a heading. */ val first: String? = null, /** The tasks open in it. */ val toDo: Int = 0)

/** A project or a role: a folder with its notes, or a single note. [note]: the one with the folder's name. [toDo]: the tasks open in that one. */
data class AreaCard(val name: String, val note: String?, val says: String?, val changed: Long?, val notes: List<String>, val folder: String? = null, val toDo: Int = 0)

data class Area(
    val folders: AreaFolders, val main: String?, val notes: List<String>, val coming: List<DatedGame>, val inbox: List<DatedGame>,
    val projects: List<AreaCard>, val roles: List<AreaCard>,
    /** By part: what is of days gone by, or of none. */
    val past: Map<String, List<DatedGame>>,
    /** The first thing written in each of those, by its path. */
    val says: Map<String, String> = emptyMap(),
) {
    val folder get() = folders.folder
    val name get() = folders.name
    /** Those of [coming] that wait in the inbox, and where they go together. */
    val waiting get() = coming.filter { folders.inInbox(it.path) }
    val eventsIn get() = folders.sections["events"]?.firstOrNull()
    /** What is in the inbox and isn't said among what's coming. */
    val left get() = inbox.filter { it !in coming }
}

data class AreaPage(
    val areas: List<Area>,
    /** The task lists named as something here, and how much there is to do in each. */
    val tasks: List<Pair<DayTaskList, Int>>,
    /** The notes with a place on the page. */
    val placed: Set<String>,
)

/** The page of an association or a job of the notebook on the PC (src/notebookArea.ts). Both are tested on test/fixtures/area-page.json. */
object Areas {
    val PAST = listOf("events", "meetings", "writing", "ideas")
    private val DAY = Regex("""(?<!\d)\d{4}-\d{2}-\d{2}(?!\d)""")
    private fun same(name: String) = HealthNotes.fold(Games.label(name))

    fun read(path: String, text: String, w: EventWords): AreaNote {
        fun said(key: String?) = key?.let { DayNote.property(text, it) }?.trim().orEmpty()
        val date = DAY.find(Games.name(path))?.value?.let(Crafts::date) ?: Crafts.date(said(w.date))
        return AreaNote(path, date, said(w.time), said(w.place), w.cancelled != null && said(w.status) == w.cancelled, says(text, Games.label(Games.name(path))),
            // The PC takes the name whole here, without its day.
            Sheets.lines(text, Games.name(path)).first.firstOrNull { it.kind != "head" }?.text, RoleTasks.open(text))
    }

    /** A note's first line, when it's neither a heading nor in a list. */
    private fun says(text: String, name: String) = Sheets.lines(text, name).first.firstOrNull()?.takeIf { it.kind == null || it.kind == "quote" }?.text

    /** The day is shown apart from the name. */
    private fun dated(n: AreaNote): DatedGame {
        val name = Games.name(n.path)
        val left = n.date?.let { name.replaceFirst("$it", "").replace(Regex("""^[\s_.–-]+|[\s_–-]+$"""), "") }
        return DatedGame(n.path, left?.ifEmpty { null } ?: name, n.date, n.time, n.place, n.cancelled)
    }

    /** [folders]: every one in the divider. [tasks]: the lists' page, for how much there is to do. */
    fun page(divider: String, areas: List<AreaFolders>, notes: List<AreaNote>, folders: List<String>, changed: Map<String, Long>, tasks: TaskPage, today: LocalDate): AreaPage {
        val by = notes.associateBy { it.path }
        val paths = notes.map { it.path }
        fun parent(path: String) = path.substringBeforeLast('/', "")
        fun under(dir: String) = notes.filter { it.path.startsWith("$dir/") }
        val byName = Comparator<String> { a, b -> ScreenText.natural(Games.label(Games.name(a)), Games.label(Games.name(b))) }
        val newest = compareByDescending<String> { changed[it] ?: 0 }.then(byName)
        fun main(all: List<String>, folder: String) = all.find { parent(it) == folder && same(Games.name(it)) == same(folder) }
        fun cards(dirs: List<String>) = dirs.flatMap { dir ->
            folders.filter { parent(it) == dir }.sortedWith(byName).map { f ->
                val all = under(f).map { it.path }.sortedWith(newest)
                val main = main(all, f)
                AreaCard(Games.label(f), main, main?.let { by.getValue(it).says }, all.firstOrNull()?.let { changed[it] }, all - setOfNotNull(main), f, main?.let { by.getValue(it).toDo } ?: 0)
            } + paths.filter { parent(it) == dir }.sortedWith(byName).map { AreaCard(Games.label(Games.name(it)), it, by.getValue(it).says, changed[it], emptyList(), null, by.getValue(it).toDo) }
        }
        fun day(n: DatedGame) = n.date ?: Instant.ofEpochMilli(changed[n.path] ?: 0).atZone(ZoneId.systemDefault()).toLocalDate()
        val newestDated = Comparator<DatedGame> { a, b -> newest.compare(a.path, b.path) }
        val soonest = compareBy<DatedGame> { it.date }.thenBy { it.time }.then { a, b -> ScreenText.natural(a.name, b.name) }
        val first = notes.mapNotNull { n -> n.first?.let { n.path to it } }.toMap()
        val all = areas.map { a ->
            fun dirs(part: String) = a.sections[part].orEmpty()
            fun of(part: String) = dirs(part).flatMap(::under).map(::dated)
            val own = paths.filter { parent(it) == a.folder }.sortedWith(byName)
            val main = main(own, a.folder)
            val past = PAST.associateWith { part -> of(part).filter { it.date == null || it.date < today }.sortedWith(compareByDescending<DatedGame> { day(it) }.then(newestDated)) }
            Area(
                a, main, own - setOfNotNull(main), a.sections.keys.flatMap(::of).filter { it.date != null && it.date >= today }.sortedWith(soonest),
                of("inbox").sortedWith(compareBy<DatedGame> { it.date ?: LocalDate.MIN }.then(newestDated)), cards(dirs("projects")), cards(dirs("roles")),
                past, past.values.flatten().mapNotNull { n -> first[n.path]?.let { n.path to it } }.toMap(),
            )
        }
        val called = (listOf(divider) + all.flatMap { a -> listOf(a.name) + (a.projects + a.roles).map { it.name } }).filter(String::isNotEmpty).map(::same).toSet()
        val open = listOf("overdue", "today", "next", "noDate").flatMap { tasks.groups[it].orEmpty() }.filter { !it.checked }.groupingBy { it.list }.eachCount()
        val placed = paths.filter { p -> areas.any { a -> parent(p) == a.folder || a.sections.values.flatten().any { p.startsWith("$it/") } } }.toSet()
        return AreaPage(all, tasks.lists.filter { same(it.name) in called }.mapNotNull { l -> open[l.note]?.let { l to it } }, placed)
    }
}
