// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import java.time.DayOfWeek
import java.time.LocalDate
import java.time.LocalTime
import java.time.temporal.IsoFields
import java.time.temporal.WeekFields

/**
 * A habit, as NotesBook.json says it. `input`: the property that is the person's to fill in; null when only the PC
 * fills it. `choices`: the links a text habit can be ("[[Algiz]]").
 */
data class DayHabit(
    val name: String, val property: String, val input: String?, val type: String, val combine: String, val whenDone: String,
    /** The habits note's property with the target, and the value used without it. */
    val targetProperty: String? = null, val targetDefault: Double? = null, val choices: List<String> = emptyList(),
    /** The days of the week it rests, from Sunday (0), and how many days a week are its goal. */
    val restDays: List<Int> = emptyList(), val perWeek: Int? = null,
    /** The day's lists that tick it when there is something in them: "reading", for one that follows books. */
    val lists: List<String> = emptyList(),
    /** The tasks that tick it when they are ticked in the day, by their titles. */
    val tasks: List<String> = emptyList(),
    /** Whether it has its squares in the history. */
    val heatmap: Boolean = true,
    /** Whether a day without a value says nothing of it (sleep, a night the watch was charging), so it doesn't break the days in a row. */
    val gaps: Boolean = false,
    /** Its note with a part for each day. */
    val parts: PartsNote? = null,
)

/** A divider of the notebook: a top folder of the vault ("" for the notes in none). `kind`: its page on the PC. */
data class Divider(
    val folder: String, val name: String, val icon: String, val kind: String, val archive: Boolean = false,
    /** What its new notes start from: a note of the vault, or a text of NotesBook's own. */
    val template: String? = null, val templateText: String? = null,
    /** On a projects' page: the kinds they can be; none on the others, or from an older NotesBook. */
    val types: List<ProjectType> = emptyList(),
    /** The kinds of note its page makes on the PC; none for a page without them, or from an older NotesBook. */
    val makes: List<Make> = emptyList(),
    /** What a new game needs; null when no system takes one, or from an older NotesBook. */
    val newGames: NewGames? = null,
    /** What the draws' page needs; null on the others, or from an older NotesBook. */
    val spirit: SpiritFolders? = null,
    /** On the page of an association or a job; none on the others, or from an older NotesBook. */
    val areas: List<AreaFolders> = emptyList(),
    /** Its colour's number, the same as on the PC, from 1; 0 is grey. Null from an older NotesBook. */
    val colour: Int? = null,
)

/** A kind of project (its `category`), and the template its notes start from; null for one that is only written in some. */
data class ProjectType(val name: String, val template: String? = null, /** Without one, the simple project, when the section has no template either. */ val text: String? = null) {
    companion object {
        /** The one this project says it is, whatever its capitals. */
        fun of(types: List<ProjectType>, text: String): ProjectType? {
            val said = NoteFields.of("", text).find { it.name == "category" }?.value?.trim().orEmpty()
            return types.find { said.isNotEmpty() && it.name.equals(said, ignoreCase = true) }
        }

        /** A new note's text with the kind written in it. */
        fun written(text: String, name: String) = DayNote.withProperties(text, mapOf("category" to DayNote.yaml(name)))
    }
}

/** Why a note isn't written in here: it's a day's (Today does it), a synced task list, or a file of this app's. */
enum class Closed { DAY, LIST, PHONE }

/** A synced list of tasks, and its note in the vault. */
data class DayTaskList(val name: String, val note: String)

/** One of the user's pages on a media app, with its type's sign. */
data class AppPage(val icon: String, val name: String, val url: String) {
    companion object {
        /** Only pages of the web: nothing else is opened from the vault's file. */
        fun of(o: Any?): List<AppPage> = (o as? List<*>).orEmpty().mapNotNull { a ->
            val m = a as? Map<*, *> ?: return@mapNotNull null
            AppPage(m["icon"] as? String ?: "", m["name"] as? String ?: return@mapNotNull null, m["url"] as? String ?: return@mapNotNull null).takeIf { it.name.isNotBlank() && Regex("^https?://[^/]", RegexOption.IGNORE_CASE).containsMatchIn(it.url) }
        }
    }
}

/**
 * Where the day's note is, and what it doesn't say of the habits and the task lists: NotesBook.json's "day", which the
 * PC writes (src/vault/notesbookFile.ts).
 */
data class DayLayout(
    val folder: String, val format: String, val habitsNote: String, val peopleFolder: String,
    val lists: List<DayTaskList>, val habits: List<DayHabit>,
    /** The notebook's language on the PC ("en" or "pt"), which this app's Today speaks too. */
    val language: String = "en",
    /** The notebook's dividers, in its order; none from an older NotesBook on the PC. */
    val dividers: List<Divider> = emptyList(),
    /** This app's own folder, and the Templates plugin's formats for {{date}} and {{time}}. */
    val phoneFolder: String = "", val dateFormat: String? = null, val timeFormat: String? = null,
    /** How many days back the PC still reads the tasks ticked in a day's note. */
    val tickDays: Int = 14,
    /** What the shelf and the people's cards need; null from an older NotesBook on the PC. */
    val media: MediaWords? = null,
    /** What a new day's note starts from, and the property that says a note's day; null from an older NotesBook on the PC. */
    val template: String? = null, val dateKey: String? = null,
    /** After how many days without moving a project in progress says so. */
    val staleDays: Int = 30,
    /** What the health page needs; null without a health section, or from an older NotesBook on the PC. */
    val health: HealthWords? = null,
    /** The language the vault's notes are written in, which can be other than the screens'. */
    val written: String = language,
    /** How an event's note says when and where it is; only its day from an older NotesBook on the PC. */
    val event: EventWords = EventWords(dateKey, null, null, null, null),
    /** Whether the vault travels with Git, where two notes made apart don't join by themselves. */
    val git: Boolean = false,
    /** The vault's own Home note. */
    val home: String? = null,
    /** What can be asked of the PC for a note's name and place; null from an older NotesBook there. */
    val moves: MoveLayout? = null,
    /** The inbox's folder; null from an older NotesBook on the PC. */
    val inbox: String? = null,
    /** The weekly reviews' folder; null without them, or from an older NotesBook on the PC. */
    val reviews: String? = null,
    /** The user's own pages on media apps, for Home. */
    val apps: List<AppPage> = emptyList(),
    /** Linear's teams and where its issues are; null without it, or from an older NotesBook on the PC. */
    val linear: LinearLayout? = null,
    /** Who the events are with; empty from an older NotesBook on the PC. */
    val eventsWho: EventsWho = EventsWho(),
) {
    /** A day's note, as a path in the vault; null when its name has something this app doesn't know (a locale's week). */
    fun note(date: LocalDate): String? = format(date, format)?.let { listOf(folder.trim('/'), "$it.md").filter(String::isNotEmpty).joinToString("/") }

    /** Whether a note is in the inbox itself, and waits to be filed. */
    fun inInbox(path: String) = inbox != null && path.substringBeforeLast('/', "") == inbox

    /** The week of a review, by its note; null for another note. */
    fun weekOf(path: String): WeekDates? = if (reviews != null && path.substringBeforeLast('/', "") == reviews) Weeks.of(path.substringAfterLast('/').removeSuffix(".md")) else null

    /** The areas with an inbox of their own, each with its section. */
    val withInbox: List<Pair<Divider, AreaFolders>> get() = dividers.filter { it.kind == "area" }.flatMap { d -> d.areas.filter { it.sections["inbox"].orEmpty().any { i -> i != inbox } }.map { d to it } }

    /** The heading of what a person writes in a day. */
    val notesHeading get() = if (language == "pt") "## Notas" else "## Notes"

    /** The day whose note is at [path], or null when it's another note. */
    fun dayOf(path: String): LocalDate? {
        val name = Regex("\\d{4}-\\d{2}-\\d{2}").find(path.substringAfterLast('/'))?.value
        return name?.let { runCatching { LocalDate.parse(it) }.getOrNull() }?.takeIf { note(it) == path }
    }

    /** The day whose note is at [path], for any format: the days are named, as some names can't be read back. */
    fun dailyOf(path: String): LocalDate? {
        dayOf(path)?.let { return it }
        // With the whole date in the note's name, the look above is enough.
        if ("YYYY-MM-DD" in format.substringAfterLast('/')) return null
        return NAMES.getOrPut("$folder\n$format") {
            generateSequence(LocalDate.of(1990, 1, 1)) { it.plusDays(1) }.takeWhile { it.year < 2061 }.mapNotNull { d -> note(d)?.let { named(it) to d } }.toMap()
        }[named(path)]
    }

    /** Whether a task ticked in a day's note still reaches its list. */
    fun ticks(day: LocalDate, today: LocalDate) = day >= today.minusDays(tickDays.toLong())

    /** Why a note can't be written in here, or null when it can. */
    fun closed(path: String, text: String): Closed? {
        return when {
            lists.any { it.note == path } -> Closed.LIST
            phoneFolder.isNotEmpty() && path.startsWith("$phoneFolder/") -> Closed.PHONE
            dayOf(path) != null || "%% vault-sync:start agenda %%" in text -> Closed.DAY
            else -> null
        }
    }

    companion object {
        private val MONTHS = listOf("January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December")
        private val DAYS = listOf("Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday")
        /** The daily notes' names and their days, by format. */
        private val NAMES = java.util.concurrent.ConcurrentHashMap<String, Map<String, LocalDate>>()
        private fun named(path: String) = java.text.Normalizer.normalize(path, java.text.Normalizer.Form.NFC).lowercase()
        private fun pad(n: Int, width: Int = 2) = n.toString().padStart(width, '0')
        private fun weekday(d: LocalDate) = d.dayOfWeek.value % 7

        /** The English weeks: from Sunday, the first with 1 January. */
        private val LOCALE_WEEK = WeekFields.of(DayOfWeek.SUNDAY, 1)
        private fun ordinal(n: Int) = if (n % 100 in 11..13) "th" else listOf("th", "st", "nd", "rd").getOrElse(n % 10) { "th" }

        /** Moment.js's signs for a day (src/vault/templates.ts), the longest first. */
        private val TOKENS: List<Pair<String, (LocalDate) -> String?>> = listOf(
            "YYYY" to { d -> pad(d.year, 4) }, "GGGG" to { d -> pad(d.get(IsoFields.WEEK_BASED_YEAR), 4) }, "gggg" to { d -> pad(d.get(LOCALE_WEEK.weekBasedYear()), 4) },
            "MMMM" to { d -> MONTHS[d.monthValue - 1] }, "dddd" to { d -> DAYS[weekday(d)] }, "DDDD" to { d -> pad(d.dayOfYear, 3) },
            "MMM" to { d -> MONTHS[d.monthValue - 1].take(3) }, "ddd" to { d -> DAYS[weekday(d)].take(3) }, "DDD" to { d -> "${d.dayOfYear}" },
            "YY" to { d -> pad(d.year % 100) }, "MM" to { d -> pad(d.monthValue) }, "DD" to { d -> pad(d.dayOfMonth) }, "Do" to { d -> "${d.dayOfMonth}${ordinal(d.dayOfMonth)}" },
            "dd" to { d -> DAYS[weekday(d)].take(2) }, "WW" to { d -> pad(d.get(IsoFields.WEEK_OF_WEEK_BASED_YEAR)) }, "ww" to { d -> pad(d.get(LOCALE_WEEK.weekOfWeekBasedYear())) },
            "HH" to { null }, "hh" to { null }, "mm" to { null }, "ss" to { null },
            "M" to { d -> "${d.monthValue}" }, "D" to { d -> "${d.dayOfMonth}" }, "d" to { d -> "${weekday(d)}" }, "E" to { d -> "${d.dayOfWeek.value}" },
            "W" to { d -> "${d.get(IsoFields.WEEK_OF_WEEK_BASED_YEAR)}" }, "w" to { d -> "${d.get(LOCALE_WEEK.weekOfWeekBasedYear())}" }, "Q" to { d -> "${(d.monthValue - 1) / 3 + 1}" },
            "H" to { null }, "h" to { null }, "m" to { null }, "s" to { null }, "A" to { null }, "a" to { null },
        )

        /** The hours' signs, only for a moment of the day. */
        private val TIMES: Map<String, (LocalTime) -> String> = mapOf(
            "HH" to { t -> pad(t.hour) }, "hh" to { t -> pad((t.hour + 11) % 12 + 1) }, "mm" to { t -> pad(t.minute) }, "ss" to { t -> pad(t.second) },
            "H" to { t -> "${t.hour}" }, "h" to { t -> "${(t.hour + 11) % 12 + 1}" }, "m" to { t -> "${t.minute}" }, "s" to { t -> "${t.second}" },
            "A" to { t -> if (t.hour < 12) "AM" else "PM" }, "a" to { t -> if (t.hour < 12) "am" else "pm" },
        )

        fun format(date: LocalDate, format: String, time: LocalTime? = null): String? {
            val out = StringBuilder()
            var i = 0
            while (i < format.length) {
                val end = if (format[i] == '[') format.indexOf(']', i) else -1
                if (end > i) {
                    out.append(format, i + 1, end)
                    i = end + 1
                    continue
                }
                val token = TOKENS.firstOrNull { format.startsWith(it.first, i) }
                if (token == null) { out.append(format[i++]); continue }
                out.append(token.second(date) ?: time?.let { TIMES[token.first]?.invoke(it) } ?: return null)
                i += token.first.length
            }
            return out.toString()
        }

        /** A path of a note or folder inside the vault: never up, hidden or with signs a file can't have. */
        private fun inside(path: String): Boolean =
            path.split("/").all { p -> p.isNotBlank() && !p.startsWith(".") && p.none { it < ' ' || it in "\\:*?\"<>|" } }

        /** Reads it from NotesBook.json; null when it has none (an older NotesBook on the PC) or it can't be read. */
        fun parse(json: String): DayLayout? {
            val file = runCatching { Json(json).document() }.getOrNull() as? Map<*, *> ?: return null
            val day = file["day"] as? Map<*, *> ?: return null
            fun path(key: String) = (day[key] as? String).orEmpty().replace('\\', '/').trim('/')
            val lists = (day["lists"] as? List<*>).orEmpty().mapNotNull { l ->
                val m = l as? Map<*, *> ?: return@mapNotNull null
                val note = (m["note"] as? String)?.takeIf(::inside) ?: return@mapNotNull null
                DayTaskList(m["name"] as? String ?: return@mapNotNull null, note)
            }
            val habits = (day["habits"] as? List<*>).orEmpty().mapNotNull { h ->
                val m = h as? Map<*, *> ?: return@mapNotNull null
                val target = m["target"] as? Map<*, *>
                DayHabit(
                    m["name"] as? String ?: return@mapNotNull null, m["property"] as? String ?: return@mapNotNull null, m["input"] as? String,
                    m["type"] as? String ?: "text", m["combine"] as? String ?: "highest", m["when"] as? String ?: "filled",
                    target?.get("property") as? String, target?.get("default") as? Double, (m["choices"] as? List<*>).orEmpty().filterIsInstance<String>(),
                    (m["restDays"] as? List<*>).orEmpty().filterIsInstance<Double>().map { it.toInt() }, (m["perWeek"] as? Double)?.toInt()?.takeIf { it > 0 },
                    (m["lists"] as? List<*>).orEmpty().filterIsInstance<String>(), (m["tasks"] as? List<*>).orEmpty().filterIsInstance<String>(), m["heatmap"] != false, m["gaps"] == true,
                    (m["parts"] as? Map<*, *>)?.let { p -> (p["note"] as? String)?.takeIf(::inside)?.let { note -> runCatching { LocalDate.parse(p["since"] as String) }.getOrNull()?.let { PartsNote(note, it) } } },
                )
            }
            val dividers = (file["dividers"] as? List<*>).orEmpty().mapNotNull { d ->
                val m = d as? Map<*, *> ?: return@mapNotNull null
                val at = (m["folder"] as? String)?.takeIf { it.isEmpty() || inside(it) } ?: return@mapNotNull null
                Divider(at, m["name"] as? String ?: at, m["icon"] as? String ?: "", m["kind"] as? String ?: "list", m["archive"] == true, (m["template"] as? String)?.takeIf(::inside), m["templateText"] as? String,
                    (m["types"] as? List<*>).orEmpty().mapNotNull { t -> (t as? Map<*, *>)?.let { x -> (x["name"] as? String)?.takeIf(String::isNotBlank)?.let { ProjectType(it, (x["template"] as? String)?.takeIf(::inside), x["text"] as? String) } } },
                    (m["makes"] as? List<*>).orEmpty().mapNotNull { Make.of(it, ::inside) }, NewGames.of(m["newGames"], ::inside), SpiritFolders.of(m["spirit"], ::inside), AreaFolders.of(m["areas"], ::inside), (m["colour"] as? Double)?.toInt()?.takeIf { it >= 0 })
            }
            val folder = path("folder")
            val formats = file["templates"] as? Map<*, *>
            val format = day["format"] as? String ?: return null
            if (folder.isNotEmpty() && !inside(folder)) return null
            return DayLayout(folder, format, path("habitsNote"), path("peopleFolder"), lists, habits, if (day["language"] == "pt") "pt" else "en", dividers, ((file["phone"] as? Map<*, *>)?.get("folder") as? String).orEmpty().replace('\\', '/').trim('/'), formats?.get("dateFormat") as? String, formats?.get("timeFormat") as? String, (day["tickDays"] as? Double)?.toInt() ?: 14, MediaWords.of(file["media"], ::inside),
                (day["template"] as? String)?.replace('\\', '/')?.takeIf(::inside), (day["dateKey"] as? String)?.takeIf(String::isNotBlank), (day["staleDays"] as? Double)?.toInt()?.takeIf { it > 0 } ?: 30, HealthWords.of(file["health"], ::inside), if (file["language"] == "en") "en" else "pt",
                (day["event"] as? Map<*, *>).let { e -> EventWords(day["dateKey"] as? String, e?.get("time") as? String, e?.get("place") as? String, e?.get("status") as? String, e?.get("cancelled") as? String) }, eventsWho = EventsWho.of(file["who"]), inbox = (file["inbox"] as? String)?.takeIf(::inside), reviews = (file["reviews"] as? String)?.takeIf(::inside), apps = AppPage.of(file["apps"]), home = (file["home"] as? String)?.replace('\\', '/')?.takeIf(::inside), moves = MoveLayout.of(file["moves"], ::inside), git = (file["sync"] as? Map<*, *>)?.get("method") == "git", linear = LinearLayout.of(file["linear"], ::inside))
        }
    }
}
