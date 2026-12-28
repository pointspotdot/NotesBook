// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import java.security.MessageDigest
import java.text.Collator
import java.text.Normalizer
import java.time.LocalDate
import kotlin.math.roundToInt

/** The vault's words for the shelf, and the folder with the covers' copies: NotesBook.json's "media". */
data class MediaWords(
    val covers: String, val keys: Map<String, String>,
    /** By shelf ("now", "want", "done", "dropped"), the statuses that put a note there. */
    val shelves: Map<String, List<String>>,
    /** By kind ("book", "film"…), a pattern of what people write as the type. */
    val types: Map<String, String>,
    /** What a new actual play starts from: a note of the vault, or else a text of NotesBook's own. */
    val playTemplate: String? = null, val playText: String? = null,
) {
    /** Whether an actual play can be made; not from an older NotesBook on the PC. */
    val makesPlays get() = playText != null

    private val patterns by lazy { types.mapNotNull { (kind, p) -> runCatching { kind to Regex(p) }.getOrNull() } }

    fun kind(type: String): String? = Normalizer.normalize(type.trim().lowercase(), Normalizer.Form.NFC).takeIf(String::isNotEmpty)
        ?.let { t -> patterns.find { it.second.containsMatchIn(t) }?.first }

    companion object {
        fun of(m: Any?, inside: (String) -> Boolean): MediaWords? {
            val media = m as? Map<*, *> ?: return null
            fun words(key: String) = (media[key] as? Map<*, *>).orEmpty().entries.mapNotNull { (k, v) -> if (k is String && v is String) k to v else null }.toMap()
            val shelves = (media["shelves"] as? Map<*, *>).orEmpty().entries.mapNotNull { (k, v) -> (k as? String)?.let { it to (v as? List<*>).orEmpty().filterIsInstance<String>() } }.toMap()
            return MediaWords((media["covers"] as? String)?.takeIf(inside) ?: return null, words("keys"), shelves, words("types"), words("plays")["template"]?.takeIf(inside), words("plays")["templateText"])
        }
    }
}

/** A book, film or the like on the shelf. `cover`: as the note says it, a web address or an image of the vault. */
data class Title(
    val path: String, val kind: String, val shelf: String, val cover: String? = null, val creator: String? = null,
    /** 1 to 5. */
    val rating: Int? = null,
    /** Since when it's going on, or when it was finished. */
    val day: LocalDate? = null,
    /** When it was started and finished, as far as it says. */
    val own: List<LocalDate> = emptyList(),
    /** The last day it was used, when that's lately (Recent). */
    val used: LocalDate? = null,
) {
    /** Its note's name: what a link to it says. */
    val file get() = path.substringAfterLast('/').dropLast(3)
    /** What it's called: an album is said without its artist, as on the PC (shownTitle in src/mediaDetails.ts). */
    val name get() = creator?.takeIf { kind == "music" }?.let { Shelf.albumBy(file, it) ?: Shelf.albumBy(file, it.substringBefore(',')) } ?: file
}

/**
 * The titles used lately: in the last days' lists, or started or finished in those days. As on the PC
 * (src/recentMedia.ts); both are tested on test/fixtures/media-recent.json.
 */
class Recent(private val today: LocalDate, day: (LocalDate) -> String?) {
    private val from = today.minusDays(DAYS - 1)
    /** By a note's name, the last day it is listed. */
    private val listed = HashMap<String, LocalDate>().also { all ->
        for (back in DAYS - 1 downTo 0) today.minusDays(back).let { date ->
            val text = day(date) ?: return@let
            for (item in LISTS.flatMap { DayNote.list(text, it) }) if ("[[" in item) all[DayNote.key(item)] = date
        }
    }

    fun used(path: String, own: List<LocalDate>): LocalDate? = (own.filter { it in from..today } + listOfNotNull(listed[DayNote.key(path.substringAfterLast('/').dropLast(3))])).maxOrNull()

    companion object {
        const val DAYS = 7L
        private val LISTS = listOf("media", "reading", "watching", "playing", "listening")
    }
}

/** The shelf of the notebook on the PC (shelves in src/notebook.ts), from the same notes. */
object Shelf {
    /** In this order; "none" for what doesn't say. */
    val SHELVES = listOf("now", "want", "done", "dropped", "none")
    val KINDS = listOf("book", "film", "series", "game", "ttrpg", "liveplay", "music", "podcast", "artist", "other")

    /** The day's list a kind of title goes in. */
    fun list(kind: String) = when (kind) { "book" -> "reading"; "film", "series", "liveplay" -> "watching"; "game", "ttrpg" -> "playing"; "music", "podcast", "artist", "liveplayHeard" -> "listening"; else -> null }

    /** Null for a note that's of no title: without a type or a cover. */
    fun title(path: String, text: String, w: MediaWords): Title? {
        fun get(key: String) = w.keys[key]?.let { DayNote.property(text, it) }?.trim().orEmpty()
        val kind = w.kind(get("type"))
        if (kind == null && get("cover").isEmpty()) return null
        return made(path, kind ?: "other", get("creator").replace(Regex("""!?\[\[(?:[^\]|]*\|)?([^\]]+)\]\]"""), "$1"), w, ::get)
    }

    private val BOTH = Regex("""^(.*?\S)\s+[-–—]\s+(\S.*)$""")
    private fun plain(s: String) = Normalizer.normalize(s, Normalizer.Form.NFD).replace(Regex("""\p{M}"""), "").lowercase().replace("&", "and").replace(Regex("""[^\p{L}\p{N}]+"""), " ").trim()

    /** The album in "Artist - Album" or "Album - Artist", by who the artist is; null when neither side is them. */
    fun albumBy(name: String, creator: String): String? {
        val (a, b) = BOTH.find(name)?.destructured ?: return null
        return if (plain(a) == plain(creator)) b else if (plain(b) == plain(creator)) a else null
    }

    private val PLAYS = Regex("""(^|[^\p{L}])liveplays$""", RegexOption.IGNORE_CASE)

    /**
     * A tabletop game watched or listened to, with its system as whose it is (src/liveplay.ts); null for any other note.
     * Its properties are the same in every language. A note in a Liveplays folder is one too, unless it says otherwise.
     */
    fun play(path: String, text: String, w: MediaWords): Title? {
        fun said(key: String) = DayNote.property(text, key)?.trim().orEmpty()
        val type = said("type")
        val folder = path.substringBeforeLast('/', "").substringAfterLast('/')
        val there = type.isEmpty() && PLAYS.containsMatchIn(folder) && DayNote.key(path.substringAfterLast('/').dropLast(3)) != DayNote.key(folder)
        if (!there && !type.equals("liveplay", ignoreCase = true)) return null
        return made(path, "liveplay", DayNote.name(said("system")), w) { if (it == "cover") w.keys[it]?.let(::said).orEmpty() else said(it) }
    }

    private fun made(path: String, kind: String, creator: String, w: MediaWords, get: (String) -> String): Title {
        val status = get("status").lowercase()
        val shelf = SHELVES.dropLast(1).find { status in w.shelves[it].orEmpty() } ?: "none"
        fun day(key: String) = runCatching { LocalDate.parse(get(key).take(10)) }.getOrNull()
        return Title(
            path, kind, shelf, get("cover").takeIf(String::isNotEmpty), creator.takeIf { it.isNotEmpty() && it[0] !in "[{" },
            get("rating").replace(',', '.').toDoubleOrNull()?.takeIf { it.isFinite() }?.roundToInt()?.takeIf { it in 1..5 },
            day(if (shelf == "done" || shelf == "dropped") "end" else "start"), listOfNotNull(day("start"), day("end")),
        )
    }

    /** A shelf's titles: by name; what has a day, the newest first and before the rest. */
    fun sorted(shelf: String, titles: List<Title>): List<Title> {
        val names = Collator.getInstance().let { c -> Comparator<Title> { a, b -> c.compare(a.name, b.name) } }
        return titles.sortedWith(if (shelf == "want") names else compareByDescending<Title> { it.day ?: LocalDate.MIN }.then(names))
    }

    /** The ones used lately, the last used first. */
    fun lately(titles: List<Title>): List<Title> = sorted("want", titles.filter { it.used != null }).sortedByDescending { it.used }

    private fun flat(s: String) = Normalizer.normalize(s, Normalizer.Form.NFD).replace(Regex("[\u0300-\u036f]"), "").lowercase()

    /** The ones whose name or whose maker has every word of [asked]. */
    fun found(titles: List<Title>, asked: String): List<Title> {
        val words = flat(asked).split(Regex("\\s+")).filter(String::isNotEmpty)
        return titles.filter { t -> flat("${t.name} ${t.creator.orEmpty()}").let { its -> words.all { it in its } } }
    }

    fun isWeb(cover: String) = Regex("^https://[^\\s\"<>]+$", RegexOption.IGNORE_CASE).matches(cover)

    /** The name of the copy the PC made of a web cover, without its ending (coverName in src/phoneCovers.ts). */
    fun coverName(url: String): String =
        MessageDigest.getInstance("SHA-256").digest(url.toByteArray(Charsets.UTF_8)).joinToString("") { "%02x".format(it) }.take(16)

    /** The image of the vault a cover names, by its path or only its name; null when it names none. */
    fun image(cover: String): String? = cover.replace(Regex("""^!?\[\[([^\]|#]+).*$"""), "$1").trim().replace('\\', '/').trimStart('/').takeIf {
        Regex("\\.(png|jpe?g|webp|gif)$", RegexOption.IGNORE_CASE).containsMatchIn(it) && !it.contains("://") && it.split("/").none { p -> p.startsWith(".") }
    }

    /** The first image of the vault in a note's text, as ![[photo.jpg]] or ![](photo.jpg): a person's photo. */
    fun firstImage(text: String): String? = images(text).firstOrNull()

    /** Every image of the vault in a note's text, once each. */
    fun images(text: String): List<String> = Regex("""!\[\[([^\]|#]+)[^\]]*\]\]|!\[[^\]]*\]\(<?([^\s)>]+)[^)]*\)""").findAll(text).mapNotNull { m ->
        image(m.groupValues[1].ifEmpty { runCatching { java.net.URLDecoder.decode(m.groupValues[2].replace("+", "%2B"), "UTF-8") }.getOrDefault(m.groupValues[2]) })
    }.distinct().toList()
}
