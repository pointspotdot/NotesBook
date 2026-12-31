// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ImageDecoder
import android.net.Uri
import android.provider.DocumentsContract
import android.provider.DocumentsContract.Document
import android.provider.OpenableColumns
import android.webkit.MimeTypeMap
import os.notesbook.health.log.NoteFilters
import os.notesbook.health.log.NoteFields
import os.notesbook.health.log.Facts
import os.notesbook.health.log.Attached
import os.notesbook.health.log.Box
import os.notesbook.health.log.Closed
import os.notesbook.health.log.Games
import os.notesbook.health.log.AllGames
import os.notesbook.health.log.Make
import os.notesbook.health.log.AreaPage
import os.notesbook.health.log.Areas
import os.notesbook.health.log.Recipes
import os.notesbook.health.log.AllRecipes
import os.notesbook.health.log.Sheets
import os.notesbook.health.log.SheetsPage
import os.notesbook.health.log.DayHabit
import os.notesbook.health.log.HabitNote
import os.notesbook.health.log.NotePart
import os.notesbook.health.log.Seen
import os.notesbook.health.log.HomeDay
import os.notesbook.health.log.DayMarks
import os.notesbook.health.log.HabitRecord
import os.notesbook.health.log.Glance
import os.notesbook.health.log.DayLayout
import os.notesbook.health.log.Rich
import os.notesbook.health.log.Search
import os.notesbook.health.log.FoundNote
import os.notesbook.health.log.DayNote
import os.notesbook.health.log.AreaFolders
import os.notesbook.health.log.Weeks
import os.notesbook.health.log.WeekDates
import os.notesbook.health.log.Week
import os.notesbook.health.log.Part
import os.notesbook.health.log.Divider
import os.notesbook.health.log.NewGame
import os.notesbook.health.log.NewGames
import os.notesbook.health.log.NoteMerge
import os.notesbook.health.log.NoteText
import os.notesbook.health.log.OracleChoice
import os.notesbook.health.log.People
import os.notesbook.health.log.AboutPerson
import os.notesbook.health.log.Person
import os.notesbook.health.log.Piece
import os.notesbook.health.log.Project
import os.notesbook.health.log.ProjectType
import os.notesbook.health.log.Projects
import os.notesbook.health.log.Captures
import os.notesbook.health.log.CalendarMonth
import os.notesbook.health.log.Craft
import os.notesbook.health.log.CraftPattern
import os.notesbook.health.log.Crafts
import os.notesbook.health.log.AllCrafts
import os.notesbook.health.log.Drawn
import os.notesbook.health.log.Health
import os.notesbook.health.log.HealthNotes
import os.notesbook.health.log.HealthPage
import os.notesbook.health.log.HealthPlan
import os.notesbook.health.log.LoggedWorkout
import os.notesbook.health.log.PeriodSpan
import os.notesbook.health.log.PlanWorkout
import os.notesbook.health.log.Cycle
import os.notesbook.health.log.MoveRequest
import os.notesbook.health.log.Moves
import os.notesbook.health.log.Issue
import os.notesbook.health.log.Issues
import os.notesbook.health.log.Refusal
import os.notesbook.health.log.Refused
import os.notesbook.health.log.Recent
import os.notesbook.health.log.Shelf
import os.notesbook.health.log.Spirit
import os.notesbook.health.log.SpiritPage
import os.notesbook.health.log.ListTask
import os.notesbook.health.log.TaskPage
import os.notesbook.health.log.Title
import os.notesbook.health.log.LinksHere
import os.notesbook.health.log.Trash
import os.notesbook.health.log.SETTINGS_FILE_NAME
import os.notesbook.health.log.With
import java.io.File
import java.lang.ref.SoftReference
import java.text.Normalizer
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.YearMonth
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.concurrent.Callable
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors

/**
 * The day's note in the vault on this phone, the same one Obsidian opens: read for Today, and written when something is
 * ticked, typed or added there. In the dividers' notes it ticks a box, or saves what was written in one (NoteText),
 * joined with what the note says by then; and it makes new ones, never over another. The notes NotesBook fills in by
 * itself (DayLayout.closed) aren't written in like that. Before each change it keeps a copy inside the app.
 */
class DayVault(private val context: Context, private val tree: Uri) {
    private val resolver = context.contentResolver
    private val rootId: String = DocumentsContract.getTreeDocumentId(tree)

    /** Null without a NotesBook.json, or with one from a NotesBook that doesn't say where the day is. */
    val layout: DayLayout? by lazy { read(SETTINGS_FILE_NAME)?.let(DayLayout::parse) }

    private class Doc(val id: String, val name: String, val isFolder: Boolean)

    private fun docs(uri: Uri): List<Doc> =
        resolver.query(uri, arrayOf(Document.COLUMN_DOCUMENT_ID, Document.COLUMN_DISPLAY_NAME, Document.COLUMN_MIME_TYPE), null, null, null)?.use { c ->
            buildList { while (c.moveToNext()) add(Doc(c.getString(0), c.getString(1).orEmpty(), c.getString(2) == Document.MIME_TYPE_DIR)) }
        }.orEmpty()

    private fun children(id: String) = docs(DocumentsContract.buildChildDocumentsUriUsingTree(tree, id))
    private fun nfc(s: String) = Normalizer.normalize(s, Normalizer.Form.NFC)

    /** A note or folder by its path. The phone's storage names its documents by their path; elsewhere, folder by folder. */
    private fun find(path: String): Doc? {
        val guess = if (rootId.endsWith(":")) rootId + path else "$rootId/$path"
        runCatching { docs(DocumentsContract.buildDocumentUriUsingTree(tree, guess)).firstOrNull() }.getOrNull()?.let { return it }
        var at = Doc(rootId, "", true)
        for (part in path.split("/").filter(String::isNotEmpty)) at = children(at.id).firstOrNull { nfc(it.name) == nfc(part) } ?: return null
        return at
    }

    private fun uri(doc: Doc) = DocumentsContract.buildDocumentUriUsingTree(tree, doc.id)

    private fun read(doc: Doc): String {
        val bytes = resolver.openInputStream(uri(doc))?.use { it.readBytes() } ?: error("${doc.name} can't be opened.")
        val text = bytes.toString(Charsets.UTF_8)
        // Written back, a file that isn't UTF-8 would lose letters.
        check(text.toByteArray(Charsets.UTF_8).contentEquals(bytes)) { "${doc.name} isn't a text this app can read." }
        return text
    }

    /** A note's text; null when it isn't in the vault. */
    fun read(path: String): String? = find(path)?.takeIf { !it.isFolder }?.let(::read)

    fun has(path: String): Boolean = find(path)?.isFolder == false

    fun hasFolder(path: String): Boolean = find(path)?.isFolder == true

    /** What the PC was asked to do with notes' names and places, and the app still keeps. */
    fun asked(): List<MoveRequest> = layout?.let { l -> l.moves?.let { m -> Moves.parse(read(listOf(l.phoneFolder, m.file).filter(String::isNotEmpty).joinToString("/"))) } }.orEmpty()

    /** Whether the PC did it and nothing of it is still on its way here. */
    fun settled(r: MoveRequest): Boolean {
        val to = layout?.moves?.done(r)?.note ?: return false
        if (to.equals(r.note, ignoreCase = true)) return has(to)
        val old = read(r.note)
        // Another note may have the old name by now; and the note itself may have moved on from where the PC put it.
        return if (old != null) Moves.textKey(old) != r.text else has(to) || r.at < Instant.now().minus(Duration.ofDays(1))
    }

    /** Between two names or places, a note isn't written in: it would come back with the old one. */
    private fun notMoving(path: String) {
        if (asked().any { it.note == path && layout?.moves?.done(it)?.why == null && !settled(it) }) throw Refused(Refusal.MOVING)
    }

    fun day(date: LocalDate): String? = layout?.note(date)?.let(::read)

    /** A note to list: its path in the vault, and when it last changed. */
    data class Listed(val path: String, val changed: Long, private val id: String = "") {
        internal fun doc() = id
        val name get() = path.substringAfterLast('/').dropLast(3)
        val folder get() = path.substringBeforeLast('/', "")
    }

    /** A divider's notes, its folders' included; for the divider of no folder, only the notes at the top. */
    fun notes(folder: String): List<Listed> = notes(folder, whole = folder.isNotEmpty())

    /** [whole]: with what is in the folders inside it. */
    private fun notes(folder: String, whole: Boolean): List<Listed> {
        val top = if (folder.isEmpty()) Doc(rootId, "", true) else find(folder)?.takeIf { it.isFolder } ?: return emptyList()
        fun under(id: String, path: String, depth: Int): List<Listed> =
            resolver.query(
                DocumentsContract.buildChildDocumentsUriUsingTree(tree, id),
                arrayOf(Document.COLUMN_DOCUMENT_ID, Document.COLUMN_DISPLAY_NAME, Document.COLUMN_MIME_TYPE, Document.COLUMN_LAST_MODIFIED), null, null, null,
            )?.use { c -> buildList { while (c.moveToNext()) add(Doc(c.getString(0), c.getString(1).orEmpty(), c.getString(2) == Document.MIME_TYPE_DIR) to c.getLong(3)) } }
                .orEmpty().filter { (d) -> !d.name.startsWith(".") }.flatMap { (d, changed) ->
                    val at = if (path.isEmpty()) d.name else "$path/${d.name}"
                    if (d.isFolder) (if (depth > 0 && whole) under(d.id, at, depth - 1) else emptyList())
                    else if (d.name.endsWith(".md", ignoreCase = true)) listOf(Listed(at, changed, d.id)) else emptyList()
                }
        return under(top.id, folder, 8)
    }

    /** What [make] says of a note, read again only when the note changed. */
    @Suppress("UNCHECKED_CAST")
    private fun <T> once(what: String, n: Listed, make: (String) -> T): T? {
        val key = "$tree $what ${n.path}"
        KNOWN[key]?.let { (changed, said) -> if (changed == n.changed && changed > 0) return said as T? }
        val said = runCatching { read(Doc(n.doc(), n.name, false)) }.getOrElse { return null }.let(make)
        KNOWN[key] = n.changed to said
        return said
    }

    /** A few at a time: the phone's storage answers each on its own, and one by one they add up. */
    private fun <T : Any> List<Listed>.together(what: (Listed) -> T?): List<T> {
        val pool = Executors.newFixedThreadPool(6)
        try { return map { n -> pool.submit(Callable { what(n) }) }.mapNotNull { it.get() } } finally { pool.shutdown() }
    }

    /** The titles among a divider's notes, and their covers' images on this phone, by note. */
    fun shelf(notes: List<Listed>, divider: Divider): Pair<List<Title>, Map<String, Uri>> {
        val words = layout?.media ?: return emptyList<Title>() to emptyMap()
        // The games' own, each in one place: on the first shelf there is.
        val plays = if (divider.folder == layout?.dividers?.find { it.kind == "shelf" && !it.archive }?.folder) plays() else emptyList()
        val apart = plays.map { it.path }.toSet()
        val recent = Recent(LocalDate.now(), ::day)
        val titles = (plays + notes.filter { it.path !in apart }.together { n -> once("title ${words.hashCode()}", n) { Shelf.title(n.path, it, words) } }).map { it.copy(used = recent.used(it.path, it.own)) }
        return titles to pictures(titles.mapNotNull { t -> t.cover?.let { t.path to it } })
    }

    private fun gameNotes() = layout?.dividers.orEmpty().filter { it.kind == "systems" && !it.archive && it.folder.isNotEmpty() }.flatMap { notes(it.folder) }

    /** The games' systems and their folders: each has a note with its folder's name, also as its `system`. */
    private fun systems(notes: List<Listed>): List<Pair<String, String>> = notes.filter { it.name == it.folder.substringAfterLast('/') }
        .together { n -> once("system", n) { DayNote.name(DayNote.property(it, "system")?.trim().orEmpty()) }?.takeIf { DayNote.key(it) == DayNote.key(n.name) }?.let { n.name to n.folder } }

    fun systems(): List<String> = systems(gameNotes()).map { it.first }.sortedBy(DayNote::key)

    /** The games watched or listened to, with their system. */
    private fun plays(): List<Title> {
        val words = layout?.media ?: return emptyList()
        val notes = gameNotes()
        val systems = systems(notes)
        return notes.together { n -> once("play ${words.hashCode()}", n) { Shelf.play(n.path, it, words) } }
            .map { t -> if (t.creator != null) t else t.copy(creator = systems.find { t.path.startsWith("${it.second}/") }?.first) }
    }

    /**
     * The notes with every word of [query], as the PC finds them: without the templates and this app's own files. What
     * they say is kept for the next search, for as long as the phone has room. [again]: looks for new notes first.
     */
    fun search(query: String, again: Boolean): List<FoundNote> {
        val words = Search.words(query)
        if (words.isEmpty() || layout == null) return emptyList()
        val all = LISTED?.takeIf { !again && it.first == tree }?.second ?: listed()
        val said = SAID.get() ?: ConcurrentHashMap<String, Pair<Long, String>>().also { SAID = SoftReference(it) }
        fun text(n: Listed) = runCatching { read(Doc(n.doc(), n.name, false)) }.getOrDefault("")
        val found = all.together { n ->
            val key = "$tree ${n.path}"
            val folded = said[key]?.takeIf { it.first == n.changed && n.changed > 0 }?.second ?: Search.fold(text(n)).also { said[key] = n.changed to it }
            Search.match(words, n.path, folded)?.let { n to it }
        }.associate { (n, at) -> n.path to (n to at) }
        return Search.sorted(found.mapValues { (_, f) -> f.second to f.first.changed }).map { p ->
            val (n, at) = found.getValue(p)
            // What only the game master knows isn't said before it's asked for.
            FoundNote(p, if (at < 0 || ScreenText.gmOnly(p)) "" else Search.around(text(n), at))
        }
    }

    /** All the notes, without the templates and this app's own files. */
    private fun listed(): List<Listed> {
        val apart = layout?.let { l -> l.moves?.templates.orEmpty() + l.phoneFolder }.orEmpty().filter(String::isNotEmpty)
        return notes("", whole = true).filter { n -> apart.none { n.path.startsWith("$it/", ignoreCase = true) } }.also { LISTED = tree to it }
    }

    /** The notes the links in a note open; null for one that isn't here. All are looked through again only when one is missing. */
    fun linked(note: String, links: List<String>): List<String?> {
        fun among(all: List<Listed>) = Rich.find(links, note, all.map { it.path })
        LISTED?.takeIf { it.first == tree }?.second?.let(::among)?.takeIf { l -> l.all { it != null && has(it) } }?.let { return it }
        return among(listed())
    }

    /** Every synced list together. A list whose note isn't here, or has lost its markers, isn't in it. */
    fun tasks(today: LocalDate, stay: Set<String>): TaskPage {
        val lists = layout?.lists.orEmpty().mapNotNull { l -> read(l.note)?.let { TaskPage.tasks(it, l) }?.let { l to it } }
        return TaskPage.of(lists.map { it.first }, lists.flatMap { it.second }, day(today)?.let { DayNote.agenda(it, "") }?.tasks, today, stay)
    }

    /** What the lists' notes say of each task now, by its number. */
    fun listTasks(): Map<String, ListTask> =
        layout?.lists.orEmpty().flatMap { l -> read(l.note)?.let { TaskPage.tasks(it, l) }.orEmpty() }.filter { it.id != null }.associateBy { it.id!! }

    /**
     * Ticks a task in its list, and in the day when it's there too: the two say the same without waiting for the PC.
     * [fromDay]: ticked in that day, whose tick is the one that counts; the other place only follows.
     */
    fun tickTask(id: String, title: String, list: String, on: Boolean, fromDay: LocalDate? = null) {
        fun inDay(date: LocalDate) = changeDay(date) { t -> DayNote.withTask(t, id, DayNote.agenda(t, "")?.tasks?.find { it.id == id && (fromDay == null && list.isNotEmpty() || DayNote.plain(it.title) == title) }?.title ?: throw Refused(Refusal.TASK_CHANGED), on) }
        fun inList(note: String, says: String = title) = changeList(note) { TaskPage.ticked(it, id, says, on) }
        if (fromDay != null || list.isEmpty()) {
            inDay(fromDay ?: LocalDate.now())
            // Its words may have changed in the list since the PC wrote the day.
            val there = listTasks()[id] ?: return
            runCatching { inList(there.list, there.title) }
        } else {
            inList(list)
            val today = LocalDate.now()
            if (day(today)?.let { DayNote.agenda(it, "") }?.tasks.orEmpty().any { it.id == id }) runCatching { inDay(today) }
        }
    }

    /** Marks a task to be deleted in Google by the PC's refresh, in its list and in today; without a list, from today. */
    fun deleteTask(t: ListTask) {
        val id = t.id!!
        fun inDay() = changeDay(LocalDate.now()) { n -> DayNote.withoutTask(n, id, DayNote.agenda(n, "")?.tasks?.find { it.id == id && (t.list.isNotEmpty() || DayNote.plain(it.title) == t.title) }?.title ?: throw Refused(Refusal.TASK_CHANGED)) }
        if (t.list.isEmpty()) return inDay()
        changeList(t.list) { TaskPage.deleted(it, id, t.title) }
        // The list's mark is the one that counts, and the task may not be in today.
        runCatching { inDay() }
    }

    /** The images of the notes with these names, for the day's cards (covers, and the photos of what was made), and what kind of title each is. */
    fun covers(names: Set<String>): Pair<Map<String, Uri>, Map<String, String>> {
        val cooked = layout?.dividers.orEmpty().filter { it.kind == "recipes" }.flatMap { d -> notes(d.folder).filter { DayNote.key(it.name) in names }.map { d.folder to it } }
        val dishes = cooked.mapNotNull { (_, n) -> once("recipe", n) { Recipes.of(n.path, it) }?.cover?.let { n.path to it } }
        val kitchens = cooked.associate { (folder, n) -> DayNote.key(n.name) to folder }
        fun named(all: Map<String, Uri>) = all.mapKeys { DayNote.key(it.key.removeSuffix(".md")) }
        val words = layout?.media ?: return named(pictures(dishes)) to kitchens
        val notes = layout?.dividers.orEmpty().filter { it.kind in listOf("shelf", "crafts", "projects") }.flatMap { d -> notes(d.folder).filter { DayNote.key(it.name) in names } }
        val kinds = notes.mapNotNull { n -> once("kind ${words.hashCode()}", n) { t -> words.keys["type"]?.let { DayNote.property(t, it) }?.let(words::kind) }?.let { DayNote.key(n.name) to it } }.toMap()
        // A project has the sign of its section.
        val sections = layout?.dividers.orEmpty().filter { it.kind == "crafts" || it.kind == "projects" }.map { it.folder }
        val places = notes.mapNotNull { n -> sections.find { n.path.startsWith("$it/") }?.let { DayNote.key(n.name) to it } }.toMap()
        val said = notes.mapNotNull { n -> once("cover ${words.hashCode()}", n) { t -> words.keys["cover"]?.let { DayNote.property(t, it) }?.trim()?.takeIf(String::isNotEmpty) ?: Shelf.firstImage(t) }?.let { n.path to it } }
        val plays = plays().filter { DayNote.key(it.name) in names }
        return named(pictures(dishes + said + plays.mapNotNull { t -> t.cover?.let { t.path to it } })) to kitchens + places + plays.associate { DayNote.key(it.name) to it.kind } + kinds
    }

    /** The albums with these names whose name says the artist too, by it: what each is called, and by whom. */
    fun albums(names: Set<String>): Map<String, Title> {
        val words = layout?.media ?: return emptyMap()
        return layout?.dividers.orEmpty().filter { it.kind == "shelf" }.flatMap { d -> notes(d.folder).filter { DayNote.key(it.name) in names } }
            .mapNotNull { n -> once("title ${words.hashCode()}", n) { Shelf.title(n.path, it, words) } }.filter { it.kind == "music" && it.creator != null }.associateBy { DayNote.key(it.file) }
    }

    /** The projects in progress or paused, by name. */
    private fun openProjects(): List<Project> = layout?.dividers.orEmpty().filter { it.kind in listOf("crafts", "projects", "area", "systems", "list") && !it.archive && it.folder.isNotEmpty() }
        .flatMap { d -> notes(d.folder).together { n -> once("project", n) { Projects.project(n.path, it) } } }.filter { it.state == "now" || it.state == "paused" }.sortedBy { DayNote.key(it.name) }

    private fun recipeSections() = layout?.dividers.orEmpty().filter { it.kind == "recipes" && !it.archive && it.folder.isNotEmpty() }
    private fun allRecipes(): List<Listed> = recipeSections().flatMap { notes(it.folder) }

    /** Writes in the day what was cooked: the recipe at [path], or the one called [title], which is begun when there is none. */
    fun addCooked(date: LocalDate, title: String, path: String? = null): Unit = synchronized(LOCK) {
        if (layout!!.habits.any { it.property == DayNote.COOKING }) throw Refused(Refusal.HABITS_OWN)
        // Before making a note for a day that can't take it.
        DayNote.withItem(day(date) ?: throw NoSuchNote(), DayNote.COOKING, "[[x]]")
        val its = allRecipes().filter { if (path != null) it.path == path else DayNote.key(it.name) == DayNote.key(title) }
        if (its.size > 1) throw Refused(Refusal.TWO_RECIPES)
        val note = its.firstOrNull()?.path ?: recipeSections().firstOrNull().takeIf { path == null }?.let { create(it, it.folder, title) } ?: throw Refused(Refusal.NO_RECIPE)
        val name = Games.name(note)
        // By its path when another note has the name too: a link alone would find either.
        val same = all("").count { !it.second && it.first.endsWith(".md", ignoreCase = true) && DayNote.key(Games.name(it.first)) == DayNote.key(name) }
        changeDay(date) { DayNote.withItem(it, DayNote.COOKING, if (same > 1) "[[${note.removeSuffix(".md")}|$name]]" else "[[$name]]") }
    }

    /** The days a recipe was cooked, the latest first. */
    fun cookedDays(path: String): List<LocalDate> {
        val l = layout!!
        val me = setOf(DayNote.pathKey(path), DayNote.pathKey(Games.name(path)))
        return notes(l.folder).filter { l.dailyOf(it.path) != null }.together { n -> l.dailyOf(n.path)!! to once("cooked", n) { DayNote.items(it, DayNote.COOKING) }.orEmpty() }
            .filter { (_, items) -> items.any { DayNote.pathKey(DayNote.link(it)) in me } }.map { it.first }.sortedDescending()
    }

    /** What there is of a kind to say it was watched, read or worked on: what's going on first, then what's wanted. */
    fun known(kind: String): List<String> = if (kind == "project") openProjects().map { it.name }.distinct() else if (kind == "recipe") allRecipes().map { it.name }.distinct().sortedBy(DayNote::key) else
        listOf("now", "want", "none", "done", "dropped").let { order -> titles().filter { it.kind == (if (kind in Seen.PLAYS) "liveplay" else kind) }.sortedWith(compareBy<Title> { order.indexOf(it.shelf) }.thenBy { DayNote.key(it.file) }) }.map { it.file }.distinct()

    /** Writes in the day what was watched, read, played, listened to or made. A title's note goes on, is finished, or is made. */
    fun addSeen(date: LocalDate, kind: String, title: String, finished: Boolean, rating: Int, /** An actual play's game, when it has no note yet. */ system: String? = null): Unit = synchronized(LOCK) {
        if (kind == "recipe") return addCooked(date, title)
        val l = layout!!
        val list = Seen.list(kind) ?: error("No list for $kind.")
        // Before making a note for a day that can't take it.
        DayNote.withItem(day(date) ?: throw NoSuchNote(), list, "[[x]]")
        fun put(link: String) = changeDay(date) { DayNote.withItem(it, list, "[[$link]]") }
        if (kind == "project") {
            val its = openProjects().filter { DayNote.key(it.name) == DayNote.key(title) }
            return put((its.firstOrNull() ?: throw Refused(Refusal.NO_PROJECT)).also { if (its.size > 1) throw Refused(Refusal.TWO_PROJECTS) }.name)
        }
        val words = l.media
        val make = l.dividers.filter { it.kind == "shelf" }.flatMap { it.makes }.find { it.kind == kind }
        val there = all("").filter { !it.second && it.first.endsWith(".md", ignoreCase = true) }.map { it.first }.groupBy { DayNote.key(Games.name(it)) }
        if (kind in Seen.PLAYS) {
            if (words == null) throw Refused(Refusal.NO_SYSTEM)
            val same = plays().filter { DayNote.key(it.name) == DayNote.key(title) && (system == null || DayNote.key(it.creator.orEmpty()) == DayNote.key(system)) }
            if (same.size > 1) throw Refused(Refusal.TWO_PLAYS)
            same.singleOrNull()?.let { its ->
                change(its.path) { t -> Seen.states(t, kind, finished, rating, words, date).let { if (it.isEmpty()) t else DayNote.withProperties(t, it) } }
                return put(if (there[DayNote.key(its.name)].orEmpty().size > 1) "${its.path.removeSuffix(".md")}|${its.name}" else its.name)
            }
            val home = systems(gameNotes()).find { it.first == system } ?: throw Refused(Refusal.NO_SYSTEM)
            // A link finds a note by its name: another note's name (a film's) gets the game's before it.
            val name = if (there[DayNote.key(title)] == null) title else DayNote.noteName("${home.first} - $title")
            if (there[DayNote.key(name)] != null) throw NameTaken()
            val new = Make("liveplay", "${home.second}/Liveplays", set = mapOf("type" to "liveplay", "system" to Captures.quote(home.first)))
            val template = words.playTemplate?.let { read(it) } ?: words.playText.orEmpty()
            writeNew(folder(new.folder), name, Seen.new(new.text(template, name, date, LocalTime.now(), l.dateFormat, l.timeFormat), kind, finished, rating, words, date))
            return put(name)
        }
        val shelf = titles()
        val type = make?.set?.get(words?.keys?.get("type"))
        for (name in listOfNotNull(title, type?.let { "$title ($it)" })) {
            val same = there[DayNote.key(name)].orEmpty()
            val its = shelf.find { it.kind == kind && it.path in same }
            if (its != null) {
                if (words != null) change(its.path) { t -> Seen.states(t, kind, finished, rating, words, date).let { if (it.isEmpty()) t else DayNote.withProperties(t, it) } }
                return put(its.name)
            }
            if (same.isNotEmpty()) continue
            // An artist's note, in a folder of their own, is the PC's to make, as is any from an older NotesBook.
            if (make == null || words == null) return put(name)
            val template = make.templateText ?: make.template?.let { read(it) ?: throw NoTemplate() }.orEmpty()
            writeNew(folder(make.folder), name, Seen.new(make.text(template, name, date, LocalTime.now(), l.dateFormat, l.timeFormat), kind, finished, rating, words, date))
            return put(name)
        }
        throw NameTaken()
    }

    /** The sign of what a habit can say, such as a rune's, by its name. */
    fun signs(h: DayHabit): Map<String, String> {
        val names = h.choices.map { DayNote.key(DayNote.name(it)) }.toSet()
        return layout?.dividers.orEmpty().filter { it.kind == "spirit" }.flatMap { d ->
            notes(d.folder).filter { DayNote.key(it.name) in names }.together { n -> once("sign ${h.property}", n) { Drawn.of(n.path, d.folder, it, h.property).sign ?: "" }?.takeIf(String::isNotEmpty)?.let { DayNote.key(n.name) to it } }
        }.toMap()
    }

    /**
     * What the day's text habits link to (the rune drawn), by the link, with the pictures of the ones without a sign, by
     * note. Only the ones that say something of themselves, as on the PC.
     */
    fun drawn(links: Map<String, String>): Pair<Map<String, Drawn>, Map<String, Uri>> {
        // Where they are drawn from first: a link says only the note's name.
        val order = layout?.dividers.orEmpty().sortedBy { it.kind != "spirit" }
        val all = links.mapNotNull { (link, property) ->
            val path = DRAWN["$tree $link"]?.takeIf { find(it) != null } ?: if ('/' in link) "$link.md".takeIf { find(it) != null } else
                order.firstNotNullOfOrNull { d -> notes(d.folder).find { DayNote.key(it.name) == DayNote.key(link) }?.path }
            val text = path?.let(::read) ?: return@mapNotNull null
            DRAWN["$tree $link"] = path
            val folder = path.substringBefore('/', "").let { top -> order.find { it.folder == top }?.folder } ?: return@mapNotNull null
            Triple(link, Drawn.of(path, folder, text, property), layout?.media?.keys?.get("cover")?.let { DayNote.property(text, it) }?.trim()?.takeIf(String::isNotEmpty) ?: Shelf.firstImage(text))
        }
        val pictures = pictures(all.filter { it.second.sign == null }.mapNotNull { (_, d, image) -> image?.let { d.path to it } })
        return all.filter { (_, d) -> d.sign != null || d.says != null || d.path in pictures }.associate { it.first to it.second } to pictures
    }

    /** The parts the habits' notes have for a day, each with its note, by the habit's property. */
    fun parts(date: LocalDate, targets: Map<String, Double>): Map<String, Pair<String, NotePart>> {
        val l = layout ?: return emptyMap()
        val own = l.habits.withIndex().mapNotNull { (i, h) -> h.parts?.takeIf { it.since <= date }?.let { Triple(i, h, it) } }
        if (own.isEmpty()) return emptyMap()
        val first = own.minOf { it.third.since }
        val by = notes(l.folder).mapNotNull { n -> l.dailyOf(n.path)?.takeIf { it >= first && it < date }?.let { n to it } }.toMap()
        val marks = by.keys.toList().together { n -> once("marks ${l.habits.hashCode()}", n) { Glance.marks(it, l.habits) }?.let { by.getValue(n) to it } }.toMap()
        return own.mapNotNull { (i, h, its) ->
            val parts = read(its.note)?.let(HabitNote::parts).orEmpty().ifEmpty { return@mapNotNull null }
            h.property to (its.note to parts[HabitNote.on(h, its.since, parts.size, date, targets[h.targetProperty] ?: h.targetDefault) { marks[it]?.values?.get(i) }])
        }.toMap()
    }

    /** How each note begins; [looks]: on the page to look things up in, with the encrypted notes, which are never read. */
    fun sheets(notes: List<Listed>, divider: Divider, looks: Boolean): SheetsPage {
        val read = notes.together { n -> once("sheet", n) { Sheets.read(n.path, it) } }
        val changed = notes.associate { it.path to it.changed }
        return if (looks) Sheets.toLookIn(divider.folder, read, all(divider.folder).filter { !it.second && Sheets.locked(it.first) }.map { it.first }, changed) else Sheets.loose(divider.folder, read, changed)
    }

    /** The recipes, with the photo of each. [captures]: what was shared and the PC may not have taken yet. */
    fun recipes(notes: List<Listed>, divider: Divider, captures: String?): Pair<AllRecipes, Map<String, Uri>> {
        val all = notes.sortedByDescending { it.changed }.together { n -> once("recipe", n) { Recipes.of(n.path, it) } }
        return Recipes.page(divider.folder, all, Recipes.coming(captures, divider.folder, all, Instant.now())) to pictures(all.mapNotNull { r -> r.cover?.let { r.path to it } })
    }

    /** What the notes of a section can be found by. */
    fun facts(notes: List<Listed>, divider: Divider): Facts {
        val template = templateOf(divider, "${divider.folder}/.md")
        return NoteFilters.facts(NoteFields.of("", template), notes.together { n -> once("fields ${template.hashCode()}", n) { n.path to NoteFields.of(n.path, it, template = template) } })
    }

    /** The page of an association or a job. */
    fun area(notes: List<Listed>, divider: Divider, today: LocalDate): AreaPage {
        val event = layout!!.event
        val read = notes.together { n -> once("area $event", n) { Areas.read(n.path, it, event) } }
        return Areas.page(divider.folder, divider.areas, read, all(divider.folder).filter { it.second }.map { it.first }, notes.associate { it.path to it.changed }, tasks(today, emptySet()), today)
    }

    /** The draws' page, the pictures of what has no sign, and what today's habits link to. */
    fun spirit(notes: List<Listed>, divider: Divider, today: LocalDate): Pair<SpiritPage, Map<String, Uri>> {
        val l = layout!!
        val f = divider.spirit!!
        val cover = l.media?.keys?.get("cover")
        val read = notes.together { n -> once("spirit $cover", n) { Spirit.read(n.path, it, l.dateKey, cover) } }
        val page = Spirit.page(divider.folder, read, notes.associate { it.path to it.changed }, f, draws(f.keys), today)
        val covers = read.associate { it.path to it.cover }
        return page to pictures(page.decks.flatMap { d -> d.all.filter { it.sign.isEmpty() }.mapNotNull { x -> covers[x.path]?.let { x.path to it } } })
    }

    /** What each day says was drawn. Every day is read, and then only the ones that change. */
    private fun draws(keys: List<Pair<String, String>>) = notes(layout!!.folder).mapNotNull { n -> layout!!.dailyOf(n.path)?.let { it to n } }.let { days ->
        val dates = days.associate { (d, n) -> n.path to d }
        days.map { it.second }.together { n -> once("draws $keys", n) { Spirit.drawn(it, keys) }?.let { dates.getValue(n.path) to it } }
    }

    /** The days a rune or a card was drawn; null for any other note. */
    fun drawnDays(note: String, divider: Divider, today: LocalDate): List<LocalDate>? {
        val f = divider.spirit?.takeIf { s -> s.decks.any { note.startsWith("${it.folder}/") } } ?: return null
        return Spirit.drawnDays(note, notes(divider.folder).map { it.path }, f, draws(f.keys), today)
    }

    /** A month of a divider's notes, each day with its first words. */
    fun month(notes: List<Listed>, month: YearMonth): CalendarMonth {
        val l = layout!!
        val by = notes.associateBy { it.path }
        // What has to be read is, side by side: the month's days, and the notes whose name says no day.
        val days = notes.associateWith { l.dailyOf(it.path) }
        days.filterValues { it != null && YearMonth.from(it) == month }.keys.toList().together { n -> once("words", n, CalendarMonth::words) }
        val dated = Regex("\\d{4}-\\d{2}-\\d{2}")
        val key = l.dateKey
        if (key != null) days.filter { (n, d) -> d == null && !dated.containsMatchIn(n.name) }.keys.toList().together { n -> once("day $key", n) { CalendarMonth.said(it, key) } }
        return CalendarMonth.of(month, notes.map { it.path }, l, { once("words", by.getValue(it), CalendarMonth::words).orEmpty() }) { p -> key?.let { k -> once("day $k", by.getValue(p)) { CalendarMonth.said(it, k) } } }
    }

    /** What every day says of the habits, up to today, and their days in a row. */
    fun habits(today: LocalDate, targets: Map<String, Double>): Pair<Map<LocalDate, DayMarks>, List<HabitRecord>> {
        val l = layout!!
        val by = notes(l.folder).mapNotNull { n -> l.dailyOf(n.path)?.takeIf { it <= today }?.let { n to it } }.toMap()
        val marks = by.keys.toList().together { n -> once("marks ${l.habits.hashCode()}", n) { Glance.marks(it, l.habits) }?.let { by.getValue(n) to it } }.toMap()
        return marks to Glance.records(l.habits, marks, today.minusDays(Glance.DAYS - 1), today, targets)
    }

    /** Everything at a glance, and the pictures of what's on the go. */
    fun home(month: YearMonth, today: LocalDate, targets: Map<String, Double>): Pair<Glance, Map<String, Uri>> {
        val l = layout!!
        val going = l.dividers.filter { !it.archive && it.folder.isNotEmpty() && it.kind in listOf("crafts", "projects", "systems") }.flatMap { d ->
            val all = notes(d.folder)
            all.together { n -> once("project", n) { Projects.project(n.path, it) }?.takeIf { it.state == "now" }?.let { n to it } }
        }.sortedBy { DayNote.key(it.second.name) }
        val media = l.media
        val said = if (media == null) emptyList() else going.map { it.first }.together { n -> once("cover ${media.hashCode()}", n) { t -> media.keys["cover"]?.let { DayNote.property(t, it) }?.trim()?.takeIf(String::isNotEmpty) ?: Shelf.firstImage(t) }?.let { n.path to it } }
        val titles = titles().filter { it.shelf == "now" }
        // The days there are, once each: they say the habits, and what was written on this day.
        val days = notes(l.folder).mapNotNull { n -> l.dailyOf(n.path)?.takeIf { it <= today }?.let { it to n } }.toMap()
        val first = today.minusDays(Glance.DAYS - 1)
        val by = days.entries.associate { (d, n) -> n to d }
        val marks = days.filterKeys { it >= first || YearMonth.from(it) == month }.values.toList()
            .together { n -> once("marks ${l.habits.hashCode()}", n) { Glance.marks(it, l.habits) }?.let { by.getValue(n) to it } }.toMap()
        val before = Glance.yearsBefore(today, days.keys.minOfOrNull { it.year } ?: today.year)
            .mapNotNull { d -> days[d]?.let { n -> once("words", n, CalendarMonth::words)?.takeIf(String::isNotEmpty)?.let { Triple(d, n.path, it) } } }
        return Glance(
            titles + going.map { (n, p) -> Title(n.path, "project", "now", day = p.started) }, month,
            marks.filterKeys { YearMonth.from(it) == month }.mapValues { (d, m) -> HomeDay(m.signs, Glance.day(d, m, l.habits, targets)) },
            Glance.records(l.habits, marks, first, today, targets), before,
        ) to pictures(titles.mapNotNull { t -> t.cover?.let { t.path to it } } + said)
    }

    /** Makes a day's note from the template of the days, as the PC does; the one there is stays. Returns its path. */
    fun createDay(date: LocalDate): String = synchronized(LOCK) {
        val l = layout ?: throw NoSuchNote()
        val path = l.note(date) ?: throw NoSuchNote()
        if (find(path) != null) return path
        val template = l.template?.let(::read) ?: throw NoTemplate()
        val dir = path.substringBeforeLast('/', "").let { if (it.isEmpty()) Doc(rootId, "", true) else folder(it) }
        writeNew(dir, path.substringAfterLast('/').removeSuffix(".md"), NoteText.fill(template.replace("\r\n", "\n"), date.toString(), date.atTime(LocalTime.now()), l.dateFormat, l.timeFormat))
        return path
    }

    /** Every title of the shelves, for what can be added to a day: what's going on first, then what's wanted. */
    fun titles(): List<Title> = layout?.dividers.orEmpty().filter { it.kind == "shelf" }.flatMap { shelf(notes(it.folder), it).first }
        .sortedWith(compareBy({ Shelf.SHELVES.indexOf(it.shelf) }, { DayNote.key(it.name) }))

    /** The people among a divider's notes, with the last day together, and their photos. */
    fun people(notes: List<Listed>, folder: String, today: LocalDate): Pair<List<Person>, Map<String, Uri>> {
        val l = layout ?: return emptyList<Person>() to emptyMap()
        val people = notes.together { n -> once("person $today", n) { People.person(n.path, it, folder, l.media?.keys?.get("cover"), today) } }.sortedBy { DayNote.key(it.name) }
        val days = notes(l.folder).mapNotNull { n -> l.dayOf(n.path)?.takeIf { it <= today }?.let { it to n } }.sortedByDescending { it.first }
        val all = People.withLast(people, days.asSequence().map { (date, n) -> date to once("with", n, DayNote::with).orEmpty() })
        return all to pictures(all.mapNotNull { p -> p.cover?.let { p.path to it } })
    }

    /** What the vault says of a person; null for a note that isn't one's. Every note is read for it, and then only the ones that change. */
    fun person(note: String, folder: String, today: LocalDate): AboutPerson? {
        val l = layout ?: return null
        val p = read(note)?.let { People.person(note, it, folder, null, today) } ?: return null
        val days = notes(l.folder).filter { l.dayOf(it.path) != null }.together { n -> Triple(l.dayOf(n.path)!!, n.path, once("with", n, DayNote::with).orEmpty()) }
        val all = listed().sortedWith(compareByDescending<Listed> { it.changed }.thenBy { DayNote.key(it.name) })
        val now = LocalTime.now().let { "%02d:%02d".format(it.hour, it.minute) }
        val (tasks, events) = People.plans(note, tasks(today, emptySet()), day(today)?.let { DayNote.agenda(it, now) }, l.eventsWho.ahead, today)
        val own = l.lists.map { it.note }.toSet() + listOfNotNull(l.note(today))
        return People.about(note, p.next, days, all.together { n -> n.path to (if (n.path in own) once("linksApart", n, People::linksApart) else once("links", n, People::links)).orEmpty() })
            .copy(who = p, tasks = tasks, events = events)
    }

    /** What is made by hand in a divider, its patterns, and the photos by note. */
    fun crafts(notes: List<Listed>, folder: String, today: LocalDate): Pair<AllCrafts, Map<String, Uri>> {
        val l = layout!!
        val paths = notes.map { it.path }
        fun notesIn(kind: Regex) = Crafts.folder(folder, paths, kind)?.let { f -> notes.filter { it.path.startsWith("$f/") } }.orEmpty()
        val pdfs = pdfs(folder)
        val key = l.media?.keys?.get("cover")
        val projects = notesIn(Crafts.PROJECTS).together { n -> once("craft $key", n) { Crafts.project(n.path, it, key) } }
        val made = if (projects.isEmpty()) emptyList() else notes(l.folder).filter { n -> l.dailyOf(n.path)?.let { it <= today && it > today.minusDays(Crafts.DAYS) } == true }
            .together { n -> l.dailyOf(n.path)!! to once("making", n) { DayNote.list(it, "making") }.orEmpty() }
        val changed = notes.associate { it.path to it.changed }
        val known = projects.map { Crafts.known(it, made, paths + pdfs, Instant.ofEpochMilli(changed.getValue(it.path)).atZone(ZoneId.systemDefault()).toLocalDate()) }
        val said = notesIn(Crafts.PATTERNS).together { n -> once("pattern", n) { Crafts.patternNote(n.path, it) to it } }
        val inPatterns = Crafts.folder(folder, paths + pdfs, Crafts.PATTERNS)
        val patterns = Crafts.patterns(said.map { it.first }, said.joinToString("\n") { it.second }, pdfs.filter { inPatterns != null && it.startsWith("$inPatterns/") })
        return AllCrafts(Crafts.sorted(known, changed), patterns) to pictures(known.mapNotNull { p -> p.cover?.let { p.path to it } })
    }

    /** The projects among a divider's notes: those with a status. */
    fun projects(notes: List<Listed>, today: LocalDate): List<Project> {
        val l = layout!!
        val all = notes.together { n -> once("project", n) { Projects.project(n.path, it) }?.let { n to it } }
        return Projects.sorted(moved(l, all, today))
    }

    /** The Linear issues of the issues' page, and the words of those the PC hasn't made yet. */
    fun issues(notes: List<Listed>, today: LocalDate): Pair<List<Issue>, List<String>> =
        notes.together { n -> once("issue", n) { Issues.read(n.path, it) } } to listOf(today, today.minusDays(1)).flatMap { d -> day(d)?.let(Issues::waiting).orEmpty() }

    /** Those Linear's issues are given to, by their notes. */
    fun assignees(): List<String> = layout?.linear?.folder?.let(::notes).orEmpty().together { n -> once("issue", n) { Issues.read(n.path, it) }?.assignee?.ifEmpty { null } }.groupingBy { it }.eachCount().entries.sortedByDescending { it.value }.map { it.key }

    /** Asks for a new issue in today's note, where the PC finds it. */
    fun newIssue(date: LocalDate, line: String) {
        if (day(date) == null) createDay(date)
        changeDay(date) { Issues.withLine(it, layout!!.notesHeading, line) }
    }

    /** What a project's own note shows at its top; null for a note without a status. */
    fun project(path: String, text: String, folder: String, today: LocalDate): Project? {
        val p = Projects.project(path, text) ?: return null
        val n = notes(folder).find { it.path == path } ?: return p
        return moved(layout!!, listOf(n to p), today).single()
    }

    /** With what the days say. */
    private fun moved(l: DayLayout, all: List<Pair<Listed, Project>>, today: LocalDate): List<Project> {
        val made = if (all.none { it.second.state == "now" || it.second.finished == null }) emptyList() else notes(l.folder).filter { n -> l.dailyOf(n.path)?.let { it <= today && it >= today.minusDays(l.staleDays.toLong()) } == true }
            .together { n -> l.dailyOf(n.path)!! to once("making", n) { DayNote.list(it, "making") }.orEmpty() }
        return all.map { (n, p) -> Projects.known(p, made, Instant.ofEpochMilli(n.changed).atZone(ZoneId.systemDefault()).toLocalDate(), today, l.staleDays) }
    }

    /** The last days, and a month with its workouts, as this app's files and the training log have them; and the user's own notes about them. */
    fun health(notes: List<Listed>, month: YearMonth, today: LocalDate): HealthPage {
        val l = layout!!
        val h = l.health!!
        // Each file once: the week and the month are in the same ones.
        val seen = mutableMapOf<String, String?>()
        fun said(pattern: String): (YearMonth) -> String? = { m -> Health.file(pattern, m).let { p -> seen.getOrPut(p) { read(p) } } }
        fun text(pattern: String): (YearMonth) -> String = said(pattern).let { f -> { f(it).orEmpty() } }
        val goals = l.habitsNote.takeIf(String::isNotEmpty)?.let(::read).orEmpty()
        val paths = notes.map { it.path }.sorted()
        val medication = HealthNotes.medicationNote(paths, h.medication)
        val (coming, past) = HealthNotes.sorted(notes.filter { it.path != medication && HealthNotes.isAppointment(it.path) }.together { n -> once("appointment ${l.event.hashCode()}", n) { HealthNotes.appointment(n.path, it, l.event) } }, today)
        val routine = HealthNotes.routineNote(paths)?.let { n -> read(n)?.let { n to it } }
        val ticked = l.habits.withIndex().filter { (_, x) -> x.property in h.habits && x.type == "checkbox" }
        val since = minOf(today.minusDays(6), today.withDayOfMonth(1))
        val near = if (ticked.isEmpty() && h.tasks.isEmpty()) emptyList() else notes(l.folder).filter { n -> l.dailyOf(n.path)?.let { it in since..today } == true }
        val marks = if (ticked.isEmpty()) emptyMap() else near.together { n -> once("marks ${l.habits.hashCode()}", n) { Glance.marks(it, l.habits) }?.let { l.dailyOf(n.path)!! to it } }.toMap()
        // A task that is followed is counted as a habit with nothing of its own in the days.
        val followed = h.tasks.map { DayHabit(it, "", null, "checkbox", "any", "ticked", tasks = listOf(it)) }
        val ticks = if (followed.isEmpty()) emptyMap() else near.together { n -> once("followed ${h.tasks.hashCode()}", n) { t -> followed.map { DayNote.listed(t, it).toString() } }?.let { l.dailyOf(n.path)!! to it } }.toMap()
        val course = if (h.cycleProperty == null && h.cycleFile == null) null else {
            val days = periodDays(today.minusDays(Health.CYCLE_DAYS - 1), today)
            val months = generateSequence(YearMonth.from(days.minOrNull() ?: today)) { it.plusMonths(1) }.takeWhile { it <= YearMonth.from(today) }.toList()
            val went = if (days.isEmpty()) null else Cycle.compared(days, months.map { Health.sleep(text(h.sleep)(it)) }.fold(emptyMap()) { a, b -> a + b }, months.flatMap { Health.logged(text(h.training)(it)) }.mapNotNull { e -> e.energy?.let { e.date to it } }, today)
            Cycle.course(days, today).copy(during = went?.first, others = went?.second, writes = h.cycleProperty != null, phoneHasNone = days.isEmpty() && h.cycleFile != null)
        }
        return HealthPage(
            Health.days((6L downTo 0L).map(today::minusDays), text(h.log), text(h.sleep), text(h.training)),
            Health.marks(h.steps, goals), Health.marks(h.sleepMarks, goals), Health.month(
                month, today, text(h.log), said(h.training), text(h.sleep), minOf(month.atEndOfMonth(), today).let { if (h.cycleProperty == null && h.cycleFile == null) emptySet() else periodDays(month.atDay(1), it) },
                notes(l.folder).mapNotNull { n -> l.dailyOf(n.path)?.takeIf { YearMonth.from(it) == month }?.let { it to n.path } }.toMap(),
            ),
            h.months.firstNotNullOfOrNull { p -> said(p)(month)?.let { HealthNotes.month(Health.file(p, month), it) } },
            medication?.let { m -> read(m)?.let { HealthNotes.medication(m, it) } }, coming, past,
            routine?.let { (n, t) -> HealthNotes.routine(n, t) }, HealthNotes.goalsNote(paths)?.let { n -> read(n)?.let { HealthNotes.goals(n, it) } },
            Health.ticks(ticked.map { it.value }, today) { d, x -> marks[d]?.values?.get(l.habits.indexOf(x)) } + Health.ticks(followed, today) { d, x -> ticks[d]?.get(followed.indexOf(x)) }, course,
            routine?.let { (_, t) -> HealthPlan.week(HealthPlan.read(t), listOf(HealthPlan.monday(today), today).map(YearMonth::from).distinct().map(text(h.training)), today) }.orEmpty(),
            routine?.let { (_, t) -> HealthPlan.currentBlock(t) }, routine?.let { (_, t) -> HealthPlan.nextBlock(t) },
        )
    }

    /**
     * Writes the days of a period in their notes, or takes them out. A day without a note gets it, as on the PC. With [was], a
     * period there is gets other first and last days.
     */
    fun period(from: LocalDate, to: LocalDate, on: Boolean, today: LocalDate, was: PeriodSpan? = null) {
        val l = layout!!
        val key = l.health!!.cycleProperty!!
        val (its, notIts) = Cycle.change(from, to, was, on, today)
        // Before anything is written: a day this app's own files have would still count, whatever its note says.
        val mine = l.health!!.cycleFile?.let { f -> notIts.map(YearMonth::from).distinct().flatMap { Health.periodDays(read(Health.file(f, it)).orEmpty()) } }.orEmpty()
        if (notIts.any { it in mine }) throw Refused(Refusal.PHONE_DAYS)
        // With Git, a note made on both sides doesn't join by itself: every day has to be here before any is written.
        if (l.git && its.any { day(it) == null }) throw NoSuchNote()
        for (d in its) {
            if (day(d) == null) createDay(d)
            change(l.note(d)!!) { Health.withPeriod(it, key, true) }
        }
        // A day with no note has no period to take out.
        for (d in notIts) if (day(d) != null) change(l.note(d)!!) { Health.withPeriod(it, key, false) }
    }

    /** Adds a workout to the plan, changes the one at [at] called [was], or takes it out. Its note is made when there is none. */
    fun changePlan(divider: Divider, note: String?, to: PlanWorkout?, at: Int? = null, was: String = "") = synchronized(LOCK) {
        val l = layout!!
        val pt = l.written == "pt"
        if (note != null) return@synchronized change(note) { HealthPlan.with(it, to, at, was, pt) }
        val name = if (pt) "Rotinas" else "Routines"
        val text = HealthPlan.with("# $name\n\n## ${if (pt) "Atual" else "Current"}\n", to, at, was, pt)
        val training = l.health!!.training.substringBeforeLast('/', "")
        val dir = folder(if (training == divider.folder || training.startsWith("${divider.folder}/")) training else divider.folder)
        writeNew(dir, free(dir, name), text)
    }

    /** The plan's next block, called [name], started today. */
    fun startBlock(note: String, name: String, today: LocalDate) = change(note) { HealthPlan.next(it, name, today) }

    /** A workout of the plan, done today: it goes in the training log. */
    fun planDone(note: String, name: String, today: LocalDate) {
        val l = layout!!
        val h = l.health!!
        val workout = read(note)?.let(HealthPlan::read)?.find { it.name == name } ?: throw Refused(Refusal.NOTE_CHANGED)
        val log = Health.file(h.training, YearMonth.from(today))
        if (read(log) == null) throw Refused(Refusal.NO_LOG)
        val cycle = if (h.cycleProperty == null && h.cycleFile == null) null else Health.cycleDay(periodDays(today.minusDays(Health.CYCLE_DAYS - 1), today), today)?.toString().orEmpty()
        change(log) { Health.withPlanned(it, today, workout, l.written == "pt", cycle) }
    }

    /** A workout of the plan in [note] joined to what this app recorded that day, in one entry of the training log; without a [name], apart again. */
    fun joinPlan(note: String, w: LoggedWorkout, name: String?, today: LocalDate) {
        val l = layout!!
        val h = l.health!!
        val month = YearMonth.from(w.date)
        val log = Health.file(h.training, month)
        if (read(log) == null) throw Refused(Refusal.NO_LOG)
        val plan = read(note)?.let(HealthPlan::read).orEmpty()
        val sessions = Health.sessionsOf(Health.phoneLog(read(Health.file(h.log, month)).orEmpty())[w.date])
        val cycle = if (h.cycleProperty == null && h.cycleFile == null) null else Health.cycleDay(periodDays(today.minusDays(Health.CYCLE_DAYS - 1), today), w.date)?.toString().orEmpty()
        change(log) { Health.joined(it, w.date, w.n ?: 0, name, w.words, plan, sessions, l.written == "pt", cycle) }
    }

    /** Writes the energy or the words of a workout in the training log. A day only this app has gets its entry there first. */
    fun changeWorkout(date: LocalDate, n: Int, energy: Int? = null, words: String? = null, was: String = "", today: LocalDate) {
        val l = layout!!
        val h = l.health!!
        val month = YearMonth.from(date)
        val title = Health.title(Health.phoneLog(read(Health.file(h.log, month)).orEmpty())[date])
        val cycle = if (h.cycleProperty == null && h.cycleFile == null) null else Health.cycleDay(periodDays(today.minusDays(Health.CYCLE_DAYS - 1), today), date)?.toString().orEmpty()
        change(Health.file(h.training, month)) { Health.written(it, date, n, energy, words, was, title, l.written == "pt", cycle) }
    }

    private fun periodDays(from: LocalDate, today: LocalDate): Set<LocalDate> {
        val l = layout!!
        val said = l.health?.cycleProperty?.let { key ->
            notes(l.folder).filter { n -> l.dailyOf(n.path)?.let { it in from..today } == true }.together { n -> l.dailyOf(n.path)!!.takeIf { once("period $key", n) { Health.isPeriod(DayNote.property(it, key)) } == true } }
        }.orEmpty()
        val file = l.health?.cycleFile?.let { f -> generateSequence(YearMonth.from(from)) { it.plusMonths(1) }.takeWhile { it <= YearMonth.from(today) }.flatMap { Health.periodDays(read(Health.file(f, it)).orEmpty()) }.filter { it in from..today }.toList() }.orEmpty()
        return (said + file).toSet()
    }

    /** What a craft project's own note shows at its top, with its photo; null for any other note. */
    fun craft(path: String, text: String, folder: String): Pair<Craft, Uri?>? {
        val c = Crafts.project(path, text, layout?.media?.keys?.get("cover"))?.takeIf { it.craft.isNotEmpty() } ?: return null
        val files = if ("[[" in c.patternSaid) notes(folder).map { it.path } + pdfs(folder) else emptyList()
        return c.copy(pattern = Crafts.pattern(c.patternSaid, files)) to c.cover?.let { pictures(listOf(path to it))[path] }
    }

    /** The photos in a note's text, in its order; one that isn't on this phone is left out. */
    fun photos(path: String, text: String): List<Uri> = Shelf.images(text).mapNotNull { pictures(listOf(path to it))[path] }.distinct()

    /** Changes a project's note. `often`: a tap of many, such as one more row, for which one copy in a while is enough. */
    fun changeNote(note: String, often: Boolean = false, to: (String) -> String) = change(note, often, to)

    /**
     * Keeps a photo of a project in the _files folder next to its note, as the PC does, and its link in the note's Photos.
     * It's a smaller copy, turned the right way up and without what the camera wrote in it, such as the place.
     */
    fun addPhoto(note: String, photo: Uri, pt: Boolean) = attach(note, photo, photo = true) { text, name -> Crafts.withPhoto(text, name, pt) }

    /** Keeps a photo or a file next to a note, and its link in it: at its end, or as [to] says. */
    fun attach(note: String, from: Uri, photo: Boolean, to: (String, String) -> String = { text, name -> Attached.atEnd(text, Attached.link(name)) }) = synchronized(LOCK) {
        notMoving(note)
        val (made, name) = if (photo) keepPhoto(note, from) else keepFile(note, from)
        try {
            change(note) { text ->
                check(layout?.closed(note, text).let { it == null || it == Closed.DAY }) { "${note.substringAfterLast('/')} is filled in by NotesBook." }
                to(text, name)
            }
        } catch (e: Exception) {
            // Without its link, no one would find it.
            runCatching { DocumentsContract.deleteDocument(resolver, made) }
            throw e
        }
    }

    /** Keeps a photo or a file next to a note being written, and gives its link. */
    fun keepBeside(note: String, from: Uri, photo: Boolean): String = synchronized(LOCK) { Attached.link((if (photo) keepPhoto(note, from) else keepFile(note, from)).second) }

    private fun filesOf(note: String): Doc {
        find(note)?.takeIf { !it.isFolder } ?: throw NoSuchNote()
        return folder(listOf(note.substringBeforeLast('/', ""), "_files").filter(String::isNotEmpty).joinToString("/"))
    }

    /** A copy of a file as it is; its link says its folder too when another one of the vault has its name. */
    private fun keepFile(note: String, from: Uri): Pair<Uri, String> {
        val said = resolver.query(from, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { if (it.moveToFirst()) it.getString(0) else null }.orEmpty()
        val ending = Attached.ending(said) ?: MimeTypeMap.getSingleton().getExtensionFromMimeType(resolver.getType(from))?.let { ".$it" } ?: throw Refused(Refusal.NO_ENDING)
        if (ending == ".md") throw Refused(Refusal.IS_A_NOTE)
        val title = DayNote.noteName(nfc(if (Attached.ending(said) == null) said else said.dropLast(ending.length))).ifEmpty { "File" }
        val dir = filesOf(note)
        val taken = children(dir.id).map { nfc(it.name).lowercase() }.toSet()
        val name = (1..99).map { if (it == 1) "$title$ending" else "$title $it$ending" }.first { nfc(it).lowercase() !in taken }
        val made = DocumentsContract.createDocument(resolver, uri(dir), "application/octet-stream", name) ?: error("$name can't be made.")
        try {
            resolver.openInputStream(from).use { its -> resolver.openOutputStream(made, "wt").use { (its ?: error("$name can't be read.")).copyTo(it ?: error("$name can't be written.")) } }
            val kept = docs(made).single().name
            val path = "${note.substringBeforeLast('/', "")}/_files/$kept".trimStart('/')
            imagesSeen = null
            return made to if (all("").any { (p, isFolder) -> !isFolder && nfc(p.substringAfterLast('/')).equals(nfc(kept), ignoreCase = true) && nfc(p) != nfc(path) }) path else kept
        } catch (e: Exception) {
            runCatching { DocumentsContract.deleteDocument(resolver, made) }
            throw e
        }
    }

    private fun keepPhoto(note: String, photo: Uri): Pair<Uri, String> {
        val dir = filesOf(note)
        val image = ImageDecoder.decodeBitmap(ImageDecoder.createSource(resolver, photo)) { d, info, _ ->
            val long = maxOf(info.size.width, info.size.height)
            if (long > PHOTO) d.setTargetSize(maxOf(1, info.size.width * PHOTO / long), maxOf(1, info.size.height * PHOTO / long))
            d.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
        }
        // What is see-through would be black in a JPEG.
        val opaque = if (!image.hasAlpha()) image else Bitmap.createBitmap(image.width, image.height, Bitmap.Config.ARGB_8888).also { Canvas(it).apply { drawColor(Color.WHITE); drawBitmap(image, 0f, 0f, null) } }
        val taken = children(dir.id).map { nfc(it.name).lowercase() }.toSet()
        val title = "${note.substringAfterLast('/').dropLast(3)} ${LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH.mm.ss"))}"
        val name = (1..99).map { if (it == 1) "$title.jpg" else "$title $it.jpg" }.first { nfc(it).lowercase() !in taken }
        val made = DocumentsContract.createDocument(resolver, uri(dir), "image/jpeg", name) ?: error("$name can't be made.")
        try {
            check(resolver.openOutputStream(made, "wt")?.use { opaque.compress(Bitmap.CompressFormat.JPEG, 85, it) } == true) { "$name can't be written." }
            // The new one has to be found by its name.
            imagesSeen = null
            return made to docs(made).single().name
        } catch (e: Exception) {
            runCatching { DocumentsContract.deleteDocument(resolver, made) }
            throw e
        }
    }

    /** The PDFs in a divider's folders. */
    private fun pdfs(folder: String): List<String> = all(folder).filter { (path, isFolder) -> !isFolder && path.endsWith(".pdf", ignoreCase = true) }.map { it.first }

    /** What is in a folder and in its own, or in the whole vault (""): each path, and whether it's a folder. */
    private fun all(folder: String): List<Pair<String, Boolean>> {
        fun under(id: String, path: String, depth: Int): List<Pair<String, Boolean>> = children(id).filter { !it.name.startsWith(".") }.flatMap {
            val at = if (path.isEmpty()) it.name else "$path/${it.name}"
            listOf(at to it.isFolder) + if (it.isFolder && depth > 0) under(it.id, at, depth - 1) else emptyList()
        }
        return if (folder.isEmpty()) under(rootId, "", 8) else find(folder)?.takeIf { it.isFolder }?.let { under(it.id, folder, 8) }.orEmpty()
    }

    /** The games of a divider, by system. */
    fun games(notes: List<Listed>, folder: String, today: LocalDate): AllGames {
        val l = layout!!
        val read = notes.together { n -> once("game ${l.event}", n) { Games.read(n.path, it, l.event) } }
        val files = all(folder)
        val pdfs = files.filter { !it.second && it.first.endsWith(".pdf", ignoreCase = true) }.map { it.first }
        val days = notes(l.folder).filter { n -> l.dailyOf(n.path)?.let { it <= today && it > today.minusDays(Games.DAYS) } == true }
            .together { n -> l.dailyOf(n.path)!! to (once("played", n) { t -> DayNote.list(t, "making") to PLAYED.flatMap { DayNote.list(t, it) } } ?: (emptyList<String>() to emptyList())) }
        // An oracle is mostly beside its games: the rest of the vault is only looked through when it isn't.
        val near = notes.map { it.path } + pdfs
        val everywhere by lazy { all("").filter { !it.second }.map { it.first } }
        return Games.page(
            folder, read, files.filter { it.second }.map { it.first }, pdfs, notes.associate { it.path to it.changed },
            days.map { it.first to it.second.first }, Games.played(days.map { it.first to it.second.first + it.second.second }), today, l.staleDays,
        ) { said -> Games.oracle(said, near) ?: if (said.startsWith("[[")) Games.oracle(said, everywhere) else null }
    }

    /** What can be an oracle in a divider of games: its notes and its PDFs. */
    fun oracles(folder: String): List<String> {
        val event = layout!!.event
        val read = notes(folder).together { n -> once("game $event", n) { Games.read(n.path, it, event) } }
        return NewGames.oracles(read, all(folder).filter { !it.second && it.first.endsWith(".pdf", ignoreCase = true) }.map { it.first })
    }

    /** Says in a game's note what answers in the game master's place, as the PC does (src/notebookGames.ts, chooseOracle); the simple oracle is made when it isn't there yet. */
    fun choose(note: String, all: NewGames, game: NewGame, oracle: OracleChoice) = synchronized(LOCK) {
        val l = layout!!
        if (find(note)?.isFolder != false) throw NoSuchNote()
        if (oracle is OracleChoice.At && find(oracle.path)?.isFolder != false) throw NoSuchFile()
        val files = all("").filter { !it.second }.map { it.first }
        val said = NewGames.said(oracle, game, files, l.written == "pt")
        if (oracle == OracleChoice.Simple) simpleOracle(all, game, files, LocalDateTime.now())
        change(note) { NewGames.withOracle(it, said) }
    }

    /** Makes a system's simple oracle, unless there is one. */
    private fun simpleOracle(all: NewGames, game: NewGame, files: List<String>, now: LocalDateTime) {
        if (files.none { DayNote.key(it.substringAfterLast('/')) == DayNote.key("${game.oracleName}.md") })
            writeNew(folder(game.oracleFolder), game.oracleName, NoteText.fill(all.oracleText, game.oracleName, now, layout?.dateFormat, layout?.timeFormat))
    }

    /** A file of the vault, for another app to open. */
    fun file(path: String): Uri = uri(find(path)?.takeIf { !it.isFolder } ?: throw NoSuchNote())

    class NoSuchFile : Exception()

    /** The file a note's text names: by its path, from the vault or from the note, or only by its name, the note's own first. */
    fun named(note: String, name: String): Uri {
        val from = note.substringBeforeLast('/', "")
        val near = listOf(name, "$from/$name", "$from/_files/$name").firstNotNullOfOrNull { p -> find(p.trimStart('/'))?.takeIf { !it.isFolder } }
        return uri(near ?: (if ('/' in name) null else all("").firstOrNull { (p, isFolder) -> !isFolder && nfc(p.substringAfterLast('/')).equals(nfc(name), ignoreCase = true) }?.first?.let(::find)) ?: throw NoSuchFile())
    }

    /** An image a note's text names; null when it isn't on this phone. */
    fun picture(note: String, name: String): Uri? = pictures(listOf(note to name))[note]

    /** Where each note's image is on this phone: the copy the PC made of a web one, or the vault's own. */
    private fun pictures(said: List<Pair<String, String>>): Map<String, Uri> {
        val copies by lazy { layout?.media?.covers?.let(::find)?.takeIf { it.isFolder }?.let { f -> children(f.id).associateBy { it.name.substringBeforeLast('.') } }.orEmpty() }
        val named by lazy { images() }
        fun own(name: String, from: String): Doc? =
            listOf(name, "$from/$name", "$from/_files/$name").firstNotNullOfOrNull { p -> p.takeIf { ".." !in it.split("/") }?.let(::find)?.takeIf { !it.isFolder } } ?: named[nfc(name.substringAfterLast('/')).lowercase()]
        return said.mapNotNull { (note, cover) ->
            val doc = if (Shelf.isWeb(cover)) copies[Shelf.coverName(cover)] else Shelf.image(cover)?.let { own(it, note.substringBeforeLast('/', "")) }
            doc?.let { note to uri(it) }
        }.toMap()
    }

    /** The vault's images by name, for one that's named without its folder. Looked through once in a while: it's every folder. */
    private fun images(): Map<String, Doc> {
        val now = System.currentTimeMillis()
        imagesSeen?.let { (at, of, all) -> if (of == tree && now - at < IMAGES_FOR) return all }
        fun under(id: String, depth: Int): List<Doc> = children(id).filter { !it.name.startsWith(".") }
            .flatMap { if (it.isFolder) (if (depth > 0) under(it.id, depth - 1) else emptyList()) else if (Shelf.image(it.name) != null) listOf(it) else emptyList() }
        return under(rootId, 8).reversed().associateBy { nfc(it.name).lowercase() }.also { imagesSeen = Triple(now, tree, it) }
    }

    /** The people with a note, by the file's name, the folders inside the people's included. */
    fun people(): List<String> {
        val folder = layout?.peopleFolder?.takeIf(String::isNotEmpty)?.let(::find)?.takeIf { it.isFolder } ?: return emptyList()
        fun notes(id: String, depth: Int): List<String> = children(id).filter { !it.name.startsWith(".") }.flatMap {
            if (it.isFolder) (if (depth > 0) notes(it.id, depth - 1) else emptyList())
            else if (it.name.endsWith(".md", ignoreCase = true)) listOf(it.name.dropLast(3)) else emptyList()
        }
        return notes(folder.id, 1).distinct().sortedBy { DayNote.key(it) }
    }

    fun changeDay(date: LocalDate, to: (String) -> String) = change(layout?.note(date) ?: throw NoSuchNote(), to = to)

    fun changeList(note: String, to: (String) -> String) {
        require(layout?.lists.orEmpty().any { it.note == note }) { "Not one of the task lists: $note" }
        change(note, to = to)
    }

    /** Changes who a task is with: in its list, for one that has it, and in today. The PC gives them to the next times of one that repeats. */
    fun taskWho(t: ListTask, to: With?) {
        fun inDay() = changeDay(LocalDate.now()) { DayNote.withWho(it, t.id!!, to) }
        if (t.list.isEmpty()) return inDay()
        changeList(t.list) { TaskPage.withWho(it, t, to) }
        runCatching { inDay() }
    }

    /** Ticks or unticks a box of any note. */
    fun tick(note: String, box: Box, on: Boolean) = change(note) { NoteText.withBox(it, box.line, box.raw, on) }

    /** What came of saving a note written here. */
    sealed interface Saved {
        /** It's in the note, which says [text] now: with others' changes too, when [joined]. */
        data class Ok(val text: String, val joined: Boolean) : Saved
        /** Something else changed the same place meanwhile. Nothing was written; the note says [theirs]. */
        data class Ask(val pieces: List<Piece>, val theirs: String) : Saved
    }

    /** Saves [mine], a day's note or another's, written from [base], into the note as it is now: what neither side lost, or a question. */
    fun save(note: String, base: String, mine: String, day: Boolean = false): Saved = synchronized(LOCK) {
        notMoving(note)
        val doc = find(note)?.takeIf { !it.isFolder } ?: throw NoSuchNote()
        repeat(TRIES) {
            val raw = read(doc)
            val now = NoteText.toEdit(raw) ?: error("${doc.name} has line ends this app would change.")
            check(layout?.closed(note, now).let { it == null || day && it == Closed.DAY }) { "${doc.name} is filled in by NotesBook." }
            val pieces = NoteMerge.merge(base, NoteText.withPcSections(base, mine), now)
            val text = NoteMerge.joined(pieces) ?: return Saved.Ask(pieces, now)
            if (text == now) return Saved.Ok(text, joined = now != base)
            keep(doc.name, raw)
            // Obsidian or the vault's sync wrote just now: joined again, with that too.
            if (read(doc) != raw) return@repeat
            put(doc, NoteText.toFile(raw, text), orElse = raw)
            return Saved.Ok(text, joined = now != base)
        }
        error("${doc.name} keeps changing. Try again in a moment.")
    }

    /** What waits in the inbox, the newest first; null when this app isn't told where it is. */
    fun inbox(): List<Listed>? = layout?.inbox?.let { f -> notes(f, whole = false).sortedWith(compareByDescending<Listed> { it.changed }.then { a, b -> ScreenText.natural(a.name, b.name) }) }

    /** What waits in an area's inbox, by day. */
    class Waiting(val divider: Divider, val area: AreaFolders, val notes: List<Listed>) {
        override fun equals(other: Any?) = other is Waiting && other.divider == divider && other.area == area && other.notes == notes
        override fun hashCode() = notes.hashCode()
    }

    /** What waits in the areas' own inboxes. */
    fun areaInboxes(): List<Waiting> = layout?.let { l ->
        l.withInbox.map { (d, a) -> Waiting(d, a, a.sections["inbox"].orEmpty().filter { it != l.inbox }.flatMap { notes(it) }.sortedByDescending { it.changed }) }
    }.orEmpty()

    /** How many notes wait in all the inboxes; null when there is none. */
    fun waiting(): Int? = layout?.takeIf { it.inbox != null || it.withInbox.isNotEmpty() }?.let { inbox().orEmpty().size + areaInboxes().sumOf { it.notes.size } }

    /** Every week's review, the oldest first. */
    private fun weeks(): List<Listed> = layout?.let { l -> l.reviews?.let { f -> notes(f, whole = false).filter { l.weekOf(it.path) != null }.sortedBy { it.path } } }.orEmpty()

    /** What there is to clear now, in the inboxes and among the tasks. */
    data class ToClear(val notes: Int, val late: List<ListTask>) { val all get() = notes + late.count { !it.checked } }
    private fun toClear(today: LocalDate, stay: Set<String> = emptySet()) = ToClear(waiting() ?: 0, tasks(today, stay).groups["overdue"].orEmpty())

    /** The last review, for Home. [left]: how much there is to clear, on the days it's new; null on the others. */
    data class LastWeek(val path: String, val dates: WeekDates, val left: Int?)
    fun lastWeek(today: LocalDate): LastWeek? {
        val path = weeks().lastOrNull()?.path ?: return null
        val dates = layout!!.weekOf(path)!!
        if (dates.to < today.minusDays(1)) return LastWeek(path, dates, null)
        return LastWeek(path, dates, if (read(path)?.let { Weeks.read(it, path.substringAfterLast('/')) }?.clears == true) toClear(today).all else 0)
    }

    /** A week's review as its page shows it. [words]: how each day's note begins; [notes]: where each title's note is, and [kinds] what each of those is; [now]: what is still to clear, for the last one. */
    data class WeekNote(val its: Week, val words: Map<LocalDate, String>, val notes: Map<String, String>, val kinds: Map<String, String>, val pictures: Map<String, Uri>, val before: String?, val after: String?, val now: ToClear?, val acts: Boolean, val rest: List<Part>)
    fun week(path: String, text: String, today: LocalDate, stay: Set<String>): WeekNote? {
        if (layout?.weekOf(path) == null) return null
        val its = Weeks.read(text, path.substringAfterLast('/')) ?: return null
        val all = weeks().map { it.path }
        val at = all.indexOf(path)
        val links = its.cards.mapNotNull { it.note }.distinct()
        val found = if (links.isEmpty()) emptyMap() else links.zip(linked(path, links)).mapNotNull { (l, p) -> p?.let { l to it } }.toMap()
        val media = layout?.media
        val by = LISTED?.takeIf { it.first == tree }?.second.orEmpty().associateBy { it.path }
        val titles = if (media == null) emptyList() else found.values.mapNotNull(by::get).together { n -> once("week's title ${media.hashCode()}", n) { Shelf.title(n.path, it, media) } }
        return WeekNote(
            its, its.days.mapNotNull { d -> d.note?.let { read("$it.md") }?.let(CalendarMonth::words)?.takeIf(String::isNotEmpty)?.let { d.date to it } }.toMap(), found, titles.associate { it.path to it.kind }, pictures(titles.mapNotNull { t -> t.cover?.let { t.path to it } }),
            all.getOrNull(at - 1), if (at < 0) null else all.getOrNull(at + 1), if (its.clears && at == all.lastIndex) toClear(today, stay) else null, Weeks.acts(its.dates, today), DayNote.page(Weeks.rest(text)),
        )
    }

    /**
     * Files a note of an inbox in a folder, as the PC does (src/notebook.ts, moveNote): with a number after its name when
     * that's taken there, never over another. The storage moves the file itself. Returns its new path.
     */
    fun file(note: String, to: String): String = synchronized(LOCK) {
        notMoving(note)
        val doc = find(note)?.takeIf { !it.isFolder } ?: throw NoSuchNote()
        val dir = find(to)?.takeIf { it.isFolder } ?: throw NoSuchNote()
        val here = note.substringBeforeLast('/', "")
        if (here == to) return note
        val parent = if (here.isEmpty()) Doc(rootId, "", true) else find(here) ?: throw NoSuchNote()
        val name = shift(doc, parent, dir, doc.name.dropLast(3))
        KNOWN.keys.removeIf { it.endsWith(" $note") }
        return "$to/$name.md"
    }

    /** Moves the file itself to another folder, as [title] or with a number after it when that's taken. Returns the name it got. */
    private fun shift(doc: Doc, parent: Doc, dir: Doc, title: String): String {
        fun key(name: String) = nfc(name).lowercase()
        val there = children(dir.id).map { key(it.name) }.toSet()
        val here = children(parent.id).filter { it.id != doc.id }.map { key(it.name) }.toSet()
        // It has one name on the way, free on both sides.
        val way = Trash.free(title, there + if (doc.name == "$title.md") emptySet() else here, ::key)
        var at = uri(doc)
        if ("$way.md" != doc.name) at = DocumentsContract.renameDocument(resolver, at, "$way.md") ?: at
        try {
            DocumentsContract.moveDocument(resolver, at, uri(parent), uri(dir)) ?: error("${doc.name} can't be moved.")
        } catch (e: Exception) {
            if ("$way.md" != doc.name) runCatching { DocumentsContract.renameDocument(resolver, at, doc.name) }
            throw e
        }
        LISTED = null
        return way
    }

    /** How many other notes link to this one. */
    fun linksTo(note: String): Int {
        val all = listed()
        val paths = all.map { it.path }
        return all.together { n -> n.path.takeIf { it != note && Trash.links(runCatching { read(Doc(n.doc(), n.name, false)) }.getOrDefault(""), it, note, paths) } }.size
    }

    /** The notes that link to this one, the last changed first; those that are only the PC's or the app's are left out. */
    fun linksHere(note: String): List<LinksHere.From> {
        val all = listed().sortedWith(compareByDescending<Listed> { it.changed }.thenBy { DayNote.key(it.name) })
        val paths = all.map { it.path }
        return all.filter { it.path != note && it.path != layout?.home }.together { n -> LinksHere.to(note, n.path, once("written", n, LinksHere::written).orEmpty(), paths) }
    }

    /** The day a note is the day's of; null for any other. */
    fun dayOf(note: String): LocalDate? = layout?.dailyOf(note)

    /** Takes a note to the vault's trash, as the PC does. Returns its name there. */
    fun trash(note: String): String = synchronized(LOCK) {
        notMoving(note)
        if (layout?.moves?.stays(note) != false) throw Refused(Refusal.NOT_BY_HAND)
        val doc = find(note)?.takeIf { !it.isFolder } ?: throw NoSuchNote()
        val here = note.substringBeforeLast('/', "")
        val parent = if (here.isEmpty()) Doc(rootId, "", true) else find(here) ?: throw NoSuchNote()
        val bin = folder(Trash.FOLDER)
        check(bin.name == Trash.FOLDER) { "The trash can't be made." }
        val name = shift(doc, parent, bin, doc.name.dropLast(3))
        KNOWN.keys.removeIf { it.endsWith(" $note") }
        keepWhere(Trash.Was(Instant.now().truncatedTo(java.time.temporal.ChronoUnit.SECONDS), "$name.md", note))
        return name
    }

    /** Adds one to what this app deleted, and takes out those no longer in the trash. Without it, a note is only asked where it goes. */
    private fun keepWhere(one: Trash.Was? = null) {
        runCatching {
            val bin = find(Trash.FOLDER) ?: return
            val there = children(bin.id)
            val file = there.find { it.name == Trash.KEPT }
            val names = there.map { nfc(it.name) }.toSet()
            val all = file?.let(::read).orEmpty().let(Trash::parse).filter { nfc(it.name) in names && it.name != one?.name } + listOfNotNull(one)
            if (file == null && all.isEmpty()) return
            val to = file ?: docs(DocumentsContract.createDocument(resolver, uri(bin), "application/octet-stream", Trash.KEPT) ?: return).single()
            write(to, Trash.write(all))
        }
    }

    /** The notes in the trash, whoever put them there. */
    fun trashed(): List<Trash.Gone> {
        val bin = find(Trash.FOLDER)?.takeIf { it.isFolder } ?: return emptyList()
        val kept = children(bin.id).filter { !it.isFolder && Trash.keeps(it.name) }.flatMap { f -> Trash.parse(runCatching { read(f) }.getOrDefault("")) }
        return Trash.list(notes(Trash.FOLDER).map { it.path.removePrefix("${Trash.FOLDER}/") }, kept)
    }

    /** What one says, to know it before it is put back. */
    fun trashedText(path: String): String = read("${Trash.FOLDER}/$path") ?: throw NoSuchNote()

    /** Puts one back in a [folder]: with a number after its name when that is taken there. Returns its path. */
    fun restore(gone: Trash.Gone, folder: String): String = synchronized(LOCK) {
        val doc = find("${Trash.FOLDER}/${gone.path}")?.takeIf { !it.isFolder } ?: throw NoSuchNote()
        val from = find("${Trash.FOLDER}/${gone.path}".substringBeforeLast('/')) ?: throw NoSuchNote()
        val dir = if (folder.isEmpty()) Doc(rootId, "", true) else folder(folder)
        val free = free(dir, gone.name)
        val got = shift(doc, from, dir, free)
        fun at(name: String) = listOf(folder, "$name.md").filter(String::isNotEmpty).joinToString("/")
        // An older one with its name is in the trash too: it takes its own back only here.
        val back = got == free || find(at(got))?.let { runCatching { DocumentsContract.renameDocument(resolver, uri(it), "$free.md") }.isSuccess } == true
        LISTED = null
        keepWhere()
        return at(if (back) free else got)
    }

    /** Takes it out of the trash, to where it was, if no other note has its place by now. */
    fun untrash(name: String, note: String) = synchronized(LOCK) {
        if (has(note)) throw NameTaken()
        val doc = find("${Trash.FOLDER}/$name.md")?.takeIf { !it.isFolder } ?: throw NoSuchNote()
        val bin = find(Trash.FOLDER) ?: throw NoSuchNote()
        val here = note.substringBeforeLast('/', "")
        val title = note.substringAfterLast('/').dropLast(3)
        val dir = if (here.isEmpty()) Doc(rootId, "", true) else folder(here)
        val got = shift(doc, bin, dir, title)
        // An older one with its name is in the trash too: it takes its own back only here.
        if (got != title) find(listOf(here, "$got.md").filter(String::isNotEmpty).joinToString("/"))?.let { DocumentsContract.renameDocument(resolver, uri(it), "$title.md") }
        LISTED = null
        keepWhere()
    }

    /** A divider's folders, its own first: where a new note can go. */
    fun folders(folder: String): List<String> {
        val top = find(folder)?.takeIf { it.isFolder } ?: return listOf(folder)
        fun under(id: String, path: String, depth: Int): List<String> = children(id).filter { it.isFolder && !it.name.startsWith(".") && !it.name.startsWith("_") }
            .sortedWith { a, b -> ScreenText.natural(a.name, b.name) }.flatMap { listOf("$path/${it.name}") + if (depth > 0) under(it.id, "$path/${it.name}", depth - 1) else emptyList() }
        return listOf(folder) + if (folder.isEmpty()) emptyList() else under(top.id, folder, 3)
    }

    /** Makes a note, with a number after its name when that's taken, from the divider's template or its [type]'s. Returns its path. */
    fun create(divider: Divider, folder: String, title: String, type: ProjectType? = null): String = synchronized(LOCK) {
        val dir = if (folder.isEmpty()) Doc(rootId, "", true) else find(folder)?.takeIf { it.isFolder } ?: throw NoSuchNote()
        val name = free(dir, title)
        // A template that's gone is said, and not taken for none.
        val template = type?.template?.let { read(it) ?: throw NoTemplate() } ?: divider.templateText ?: divider.template?.let { read(it) ?: throw NoTemplate() } ?: type?.text.orEmpty()
        val filled = NoteText.fill(template.replace("\r\n", "\n"), name, LocalDateTime.now(), layout?.dateFormat, layout?.timeFormat)
        val text = if (type == null || type.template != null) filled else ProjectType.written(filled, type.name)
        writeNew(dir, name, text)
        return if (folder.isEmpty()) "$name.md" else "$folder/$name.md"
    }

    /** The text a note of this kind starts from, by where it is; empty when none is known. */
    fun templateOf(divider: Divider, note: String, text: String = ""): String {
        if (text.isNotEmpty()) ProjectType.of(divider.types, text)?.template?.let(::read)?.let { return it }
        val make = divider.makes.filter { note.startsWith("${it.folder}/") }.maxByOrNull { it.folder.length } ?: divider.makes.firstOrNull().takeIf { divider.kind == "shelf" }
        return (divider.templateText ?: divider.template?.let(::read) ?: make?.templateText ?: make?.template?.let(::read)).orEmpty()
    }

    /** Makes a note of one of the kinds the divider's page makes, in its folder. Returns its path. */
    fun create(make: Make, title: String, date: LocalDate, about: String = ""): String = synchronized(LOCK) {
        val template = make.templateText ?: make.template?.let { read(it) ?: throw NoTemplate() }.orEmpty()
        val dir = folder(make.folder)
        val now = LocalTime.now()
        val name = free(dir, make.name(title, date))
        if (make.once && name != title) throw NameTaken()
        writeNew(dir, name, HealthNotes.withAbout(make.text(template, name, date, now, layout?.dateFormat, layout?.timeFormat), about))
        return "${make.folder}/$name.md"
    }

    /** Starts a project from the pattern at [pattern], a note or a PDF. Returns its path. */
    fun createFrom(make: Make, title: String, pattern: String, craft: String, forWhom: String, today: LocalDate): String = synchronized(LOCK) {
        if (find(pattern)?.isFolder != false) throw NoSuchNote()
        val link = Crafts.patternLink(pattern, all("").filter { !it.second }.map { it.first }, title) ?: throw Refused(Refusal.NOT_LINKED)
        return create(Crafts.from(make, link, craft, forWhom), title, today)
    }

    /** Makes a game in a system: its folder, its note, its folders for sessions and characters and, when it's chosen and isn't there yet, the simple oracle. Returns the note's path. */
    fun create(all: NewGames, game: NewGame, title: String, solo: Boolean, oracle: OracleChoice): String = synchronized(LOCK) {
        val l = layout!!
        if (Games.isKept(title)) throw Refused(Refusal.KEPT_NAME)
        val there = all("")
        // Its sessions and characters link to it by its name.
        if (there.any { (p, isFolder) -> (!isFolder && p.endsWith(".md", ignoreCase = true) && DayNote.key(Games.name(p)) == DayNote.key(title)) || nfc(p).equals(nfc("${game.system}/$title"), ignoreCase = true) }) throw NameTaken()
        val template = all.template?.let { read(it) ?: throw NoTemplate() } ?: all.templateText.orEmpty()
        val now = LocalDateTime.now()
        val files = there.filter { !it.second }.map { it.first }
        val said = if (solo) NewGames.said(oracle, game, files, l.written == "pt") else null
        val note = all.text(template, title, game.system, solo, said, now, l.dateFormat, l.timeFormat)
        if (find(game.system)?.isFolder != true) throw NoSuchNote()
        if (solo && oracle == OracleChoice.Simple) simpleOracle(all, game, files, now)
        val home = "${game.system}/$title"
        writeNew(folder(home), title, note)
        for (f in game.folders) folder("$home/$f")
        return "$home/$title.md"
    }

    /** A folder of the vault, made when it isn't there. */
    private fun folder(path: String): Doc {
        find(path)?.let { return if (it.isFolder) it else throw NoSuchNote() }
        val parent = path.substringBeforeLast('/', "")
        val made = DocumentsContract.createDocument(resolver, uri(if (parent.isEmpty()) Doc(rootId, "", true) else folder(parent)), DocumentsContract.Document.MIME_TYPE_DIR, path.substringAfterLast('/')) ?: error("$path can't be made.")
        return docs(made).single()
    }

    /** The name, or it with a number when it's taken. */
    private fun free(dir: Doc, title: String): String {
        val taken = children(dir.id).map { nfc(it.name).lowercase() }.toSet()
        return (1..99).map { if (it == 1) title else "$title $it" }.first { nfc("$it.md").lowercase() !in taken }
    }

    private fun writeNew(dir: Doc, name: String, text: String) {
        val made = DocumentsContract.createDocument(resolver, uri(dir), "application/octet-stream", "$name.md") ?: error("$name can't be made.")
        val doc = docs(made).single()
        if (nfc(doc.name) != nfc("$name.md")) {
            DocumentsContract.deleteDocument(resolver, made)
            error("The folder named it ${doc.name}.")
        }
        if (text.isNotEmpty()) write(doc, text)
    }

    class NameTaken : Exception()
    class NoSuchNote : Exception()
    class NoTemplate : Exception()

    private fun change(path: String, often: Boolean = false, to: (String) -> String) = synchronized(LOCK) {
        notMoving(path)
        val doc = find(path)?.takeIf { !it.isFolder } ?: throw NoSuchNote()
        val before = read(doc)
        val next = to(before)
        if (next == before) return@synchronized
        keep(doc.name, before, often)
        // Obsidian (or the vault's sync) may have written meanwhile: then the change is made in what is there now.
        val now = read(doc)
        put(doc, if (now == before) next else to(now), orElse = now)
        // Read again even if the storage says the same time for two changes in a row.
        KNOWN.keys.removeIf { it.endsWith(" $path") }
    }

    private fun put(doc: Doc, text: String, orElse: String) = try {
        write(doc, text)
        check(read(doc) == text) { "${doc.name} wasn't saved." }
    } catch (e: Exception) {
        // Half written would be worse than not at all.
        runCatching { write(doc, orElse) }
        throw e
    }

    private fun write(doc: Doc, text: String) {
        resolver.openOutputStream(uri(doc), "wt")?.use { it.write(text.toByteArray(Charsets.UTF_8)) } ?: error("${doc.name} can't be written.")
    }

    /** The note as it was, in the app's own storage: the last ones, for a month. */
    private fun keep(name: String, text: String, often: Boolean = false) {
        val dir = File(context.filesDir, "note-copies").apply { mkdirs() }
        val now = System.currentTimeMillis()
        // A row at a time would soon push every other note's copies out.
        if (often && dir.listFiles().orEmpty().any { it.name.endsWith(" $name") && now - it.lastModified() < OFTEN }) return
        File(dir, "$now $name").writeText(text)
        val old = dir.listFiles().orEmpty().sortedByDescending { it.lastModified() }
        old.filterIndexed { i, f -> i >= COPIES || now - f.lastModified() > 30L * 86_400_000 }.forEach { it.delete() }
    }

    private companion object {
        /** What was read of each note, and when the note had last changed. */
        /** Where each link of a day was found: looking for it goes through every section. */
        private val DRAWN = java.util.concurrent.ConcurrentHashMap<String, String>()
        /** For the search: every note there is, and what each says, folded. */
        @Volatile private var LISTED: Pair<Uri, List<Listed>>? = null
        @Volatile private var SAID = SoftReference<ConcurrentHashMap<String, Pair<Long, String>>>(null)
        val KNOWN = ConcurrentHashMap<String, Pair<Long, Any?>>()
        /** The day's lists that say a game was played (src/dailyMedia.ts). */
        private val PLAYED = listOf("reading", "watching", "playing", "listening", "media")
        const val IMAGES_FOR = 600_000L
        @Volatile private var imagesSeen: Triple<Long, Uri, Map<String, Doc>>? = null
        const val COPIES = 200
        const val OFTEN = 600_000L
        /** The longest side of a photo kept in the vault, in pixels. */
        const val PHOTO = 2048
        const val TRIES = 5
        val LOCK = Any()
    }
}
