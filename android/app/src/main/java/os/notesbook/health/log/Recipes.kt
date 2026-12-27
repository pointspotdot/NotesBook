// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import java.math.BigDecimal
import java.math.RoundingMode
import java.text.Normalizer
import java.time.Duration
import java.time.Instant
import kotlin.math.abs
import kotlin.math.floor
import kotlin.math.roundToInt

/** A line of a recipe, or a heading inside one of its parts ("For the sauce"). [done]: ticked in the note. */
data class RecipeLine(val text: String, val head: Boolean = false, val done: Boolean = false)

data class RecipeText(val ingredients: List<RecipeLine> = emptyList(), val steps: List<RecipeLine> = emptyList()) {
    val cooks get() = (ingredients + steps).any { !it.head }
}

/** A recipe on its section's page. [cover]: as the note says it, or its first picture. */
data class Recipe(val path: String, val status: String, val dish: String, val time: String, val rating: Int?, val cover: String?, val source: String) {
    val name get() = path.substringAfterLast('/').dropLast(3)
}

/** [groups]: by status, or by folder when no recipe has one. [coming]: the links the PC hasn't made into notes yet. */
data class RecipesPage(val groups: List<Pair<String, List<Recipe>>>, val coming: List<String> = emptyList()) {
    val all get() = groups.flatMap { it.second }
}

/**
 * What a recipe's note says, and its amounts for more or fewer people, as on the PC (static/page/recipes.js and
 * src/notebookRecipes.ts). Both are tested on test/fixtures/recipes.json.
 */
object Recipes {
    /** The names a recipe's properties can have, in either language. */
    val KEYS = mapOf(
        "status" to listOf("status", "estado"),
        "dish" to listOf("dish", "prato", "course", "category", "categoria"),
        "time" to listOf("time", "tempo", "total_time", "tempo_total", "duration"),
        "serves" to listOf("serves", "doses", "servings", "yield", "portions", "porções", "porcoes", "pessoas"),
        "rating" to listOf("rating", "classificacao", "classificação", "avaliacao", "avaliação"),
        "source" to listOf("source", "fonte", "link", "url"),
        "cover" to listOf("cover", "capa", "image", "imagem", "photo", "foto"),
    )
    private val INGREDIENTS = Regex("""^[^\p{L}]*ingredientes?\b|^[^\p{L}]*ingredients?\b""", RegexOption.IGNORE_CASE)
    private val STEPS = Regex("""^[^\p{L}]*(?:steps?|method|directions?|instructions?|preparation|passos?|instruções|prepara[çc][ãa]o|modo de (?:preparo|preparação|fazer))(?!\p{L})""", RegexOption.IGNORE_CASE)
    private val HEAD = Regex("""^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|\z)""")

    private fun bare(v: String): String {
        val s = v.trim()
        if (s.length > 1 && s.startsWith('"') && s.endsWith('"')) (runCatching { Json(s).document() }.getOrNull() as? String)?.let { return it.trim() }
        return if (s.length > 1 && s.startsWith('\'') && s.endsWith('\'')) s.substring(1, s.length - 1).replace("''", "'").trim() else s
    }

    /** What its properties say of it, by what they are: only the ones with a value. */
    fun facts(text: String): Map<String, String> {
        val its = HEAD.find(text)?.groupValues?.get(1).orEmpty().split(Regex("\r?\n")).mapNotNull { l ->
            Regex("""^([^\s:#][^:]*):(?:\s+(.*))?$""").find(l)?.let { Normalizer.normalize(it.groupValues[1].trim(), Normalizer.Form.NFC).lowercase() to bare(it.groupValues[2]) }
        }.toMap()
        return KEYS.mapNotNull { (what, names) -> names.firstNotNullOfOrNull { its[it]?.takeIf(String::isNotEmpty) }?.let { what to it } }.toMap()
    }

    /** A line's words, without what Markdown writes around them. */
    private fun words(s: String) = s
        .replace(Regex("""!\[\[[^\]]*\]\]|!\[[^\]]*\]\([^)]*\)"""), "")
        .replace(Regex("""\[\[(?:[^\]|]*\|)?([^\]]*)\]\]"""), "$1").replace(Regex("""\[([^\]]*)\]\([^)]*\)"""), "$1")
        .replace(Regex("""(\*\*|__|==|~~|`)(.+?)\1"""), "$2").replace(Regex("""(^|[\s(])[*_](\S(?:.*?\S)?)[*_](?=$|[\s.,;:!?)])"""), "$1$2")
        .replace(Regex("\\s+"), " ").trim()

    /** Its ingredients and steps, from under their headings. */
    fun read(text: String): RecipeText {
        val out = mapOf("ingredients" to mutableListOf<RecipeLine>(), "steps" to mutableListOf())
        var part: String? = null
        var level = 0
        var open = false
        val body = HEAD.replaceFirst(text, "").replace(Regex("%%[\\s\\S]*?%%"), "").replace(Regex("<!--[\\s\\S]*?-->"), "")
        for (raw in body.split(Regex("\r?\n"))) {
            val h = Regex("""^(#{1,6})\s+(.*?)\s*#*$""").find(raw)
            if (h != null) {
                val deep = h.groupValues[1].length
                val name = words(h.groupValues[2])
                val which = if (INGREDIENTS.containsMatchIn(name)) "ingredients" else if (STEPS.containsMatchIn(name)) "steps" else null
                if (which != null && (part == null || deep <= level)) { part = which; level = deep }
                else if (part != null && deep > level) out.getValue(part) += RecipeLine(name, head = true)
                else part = null
                open = false
                continue
            }
            val into = out[part ?: continue]!!
            val m = Regex("""^(\s*)(?:[-*+]|\d+[.)])\s*(?:\[(.)\]\s*)?(.*)$""").find(raw)
            val said = words(m?.groupValues?.get(3) ?: raw)
            if (said.isEmpty()) { open = false; continue }
            val last = into.lastOrNull()
            // A line that goes on with the one before it, in the same paragraph or step.
            if (m == null && open && last != null && !last.head) into[into.size - 1] = last.copy(text = "${last.text} $said")
            else into += RecipeLine(said, done = part == "ingredients" && m != null && m.groupValues[2].isNotBlank())
            open = part == "steps" || m != null
        }
        return RecipeText(out.getValue("ingredients"), out.getValue("steps"))
    }

    // --- Its amounts, for more or fewer ----------------------------------------------------------------------------

    private val SIGNS = linkedMapOf("¼" to 1 / 4.0, "½" to 1 / 2.0, "¾" to 3 / 4.0, "⅓" to 1 / 3.0, "⅔" to 2 / 3.0, "⅛" to 1 / 8.0, "⅜" to 3 / 8.0, "⅝" to 5 / 8.0, "⅞" to 7 / 8.0)
    private const val N = """(?:\d+\s+\d+/\d+|\d+/\d+|\d+\s?[¼½¾⅓⅔⅛⅜⅝⅞]|[¼½¾⅓⅔⅛⅜⅝⅞]|\d+(?:[.,]\d+)?)"""
    private const val SMALL = "g|gr|grs|grams?|gramas?|ml|millilit(?:er|re)s?|mililitros?"
    private const val METRIC = "$SMALL|kg|quilos?|mg|cl|dl|l|lt|lit(?:er|re)s?|litros?"
    private const val MEASURE = """$METRIC|cups?|tbsps?|tsps?|tablespoons?|teaspoons?|oz|ounces?|lbs?|pounds?|pints?|colher(?:es)?|c\.|chávenas?|chavenas?|xícaras?|xicaras?|copos?"""
    private const val END = """(?![\p{L}\d])"""
    private const val AMOUNT = """($N)(?:(\s*(?:-|–|—|\s(?:to|or|a|ou)\s)\s*)($N))?"""
    private val LEADS = Regex("""^((?:about|approx\.?|around|cerca de|aprox\.?|~|≈)?\s*)$AMOUNT(?!\s*%)(?!\d)(\s*($MEASURE)$END)?""", RegexOption.IGNORE_CASE)
    private val WITH_UNIT = Regex("""(^|[\s(:,])$AMOUNT(\s*)($MEASURE)$END""", RegexOption.IGNORE_CASE)
    private val MORE = Regex("""((?:\bplus|\+|/|\bmais|\band|\be|\()\s*(?:about |cerca de )?)$AMOUNT(\s*)($MEASURE)$END""", RegexOption.IGNORE_CASE)
    private val IS_SMALL = Regex(SMALL, RegexOption.IGNORE_CASE)
    private val IS_METRIC = Regex(METRIC, RegexOption.IGNORE_CASE)

    private fun valueOf(said: String, small: Boolean): Double {
        val s = said.trim()
        Regex("""(\d*)\s?([¼½¾⅓⅔⅛⅜⅝⅞])""").matchEntire(s)?.let { return (it.groupValues[1].toDoubleOrNull() ?: 0.0) + SIGNS.getValue(it.groupValues[2]) }
        Regex("""(?:(\d+)\s+)?(\d+)/(\d+)""").matchEntire(s)?.let { m ->
            val below = m.groupValues[3].toDouble()
            return (m.groupValues[1].toDoubleOrNull() ?: 0.0) + if (below == 0.0) 0.0 else m.groupValues[2].toDouble() / below
        }
        // 1,000 g is a thousand; 1,250 kg isn't.
        if (small && Regex("""\d{1,3}[.,]\d{3}""").matches(s)) return s.replace(Regex("[.,]"), "").toDouble()
        return s.replace(',', '.').toDouble()
    }

    private fun written(v: Double, unit: String, comma: Boolean): String {
        val small = IS_SMALL.matches(unit)
        if (!small && !IS_METRIC.matches(unit)) {
            val whole = floor(v + 0.03).toLong()
            val rest = v - whole
            if (abs(rest) <= 0.03 && whole > 0) return "$whole"
            val (sign, near) = SIGNS.map { (k, x) -> k to abs(x - rest) }.minBy { it.second }
            if (near <= 0.03) return "${if (whole > 0) "$whole" else ""}$sign"
        }
        val places = if (small && v >= 10) 0 else if (small || v >= 10) 1 else 2
        val said = BigDecimal(v).setScale(places, RoundingMode.HALF_UP).let { if (it.signum() == 0) BigDecimal.ZERO else it.stripTrailingZeros() }.toPlainString()
        return if (comma) said.replace('.', ',') else said
    }

    /**
     * An ingredient for [times] as many people. Its amount is the number it begins with, or else the first one with a
     * measure ("Flour: 500 g"). What says how big each one is stays: "2 x 400 g tins" becomes "4 x 400 g tins".
     */
    fun scaled(line: String, times: Double, comma: Boolean = false): String {
        if (!(times > 0) || times == 1.0) return line
        val text = line.replace('⁄', '/')
        fun grow(a: String, join: String, b: String, unit: String): String {
            val small = IS_SMALL.matches(unit)
            val both = "$a $b"
            val point = Regex("""\d,\d""").containsMatchIn(both) || comma && !Regex("""\d\.\d""").containsMatchIn(both)
            fun to(n: String) = written(valueOf(n, small) * times, unit, point)
            return to(a) + if (b.isNotEmpty()) join + to(b) else ""
        }
        LEADS.find(text)?.let { m ->
            val (before, a, join, b, after, unit) = m.destructured
            val rest = text.substring(m.value.length)
            // The same amount in another measure, or more of it. After a thing ("2 tins (400 g)"), it's the size of each.
            return before + grow(a, join, b, unit) + after + if (unit.isEmpty()) rest else MORE.replace(rest) { r ->
                val (sign, x, j, y, gap, u) = r.destructured
                sign + grow(x, j, y, u) + gap + u
            }
        }
        val m = WITH_UNIT.find(text) ?: return line
        val (sign, a, join, b, gap, unit) = m.destructured
        return text.substring(0, m.range.first) + sign + grow(a, join, b, unit) + gap + unit + text.substring(m.range.last + 1)
    }

    /** How many it serves: the first number of "4 people" or "4-6"; null when it doesn't say. */
    fun servesOf(said: String?): Int? = Regex("\\d+").find(said.orEmpty())?.value?.toIntOrNull()?.takeIf { it in 1..500 }

    // --- The section's page ----------------------------------------------------------------------------------------

    fun of(path: String, text: String): Recipe {
        val f = facts(text)
        val stars = f["rating"]?.replace(',', '.')?.toDoubleOrNull()?.takeIf { it.isFinite() }?.roundToInt()?.takeIf { it in 1..5 }
        val cover = f["cover"]?.takeIf { Shelf.isWeb(it) || Shelf.image(it) != null } ?: Shelf.firstImage(text)
        return Recipe(path, f["status"].orEmpty(), f["dish"].orEmpty(), f["time"].orEmpty(), stars, cover, f["source"].orEmpty())
    }

    /** The favourites first, then the ones to try: what is wanted when there's something to cook. */
    private fun rank(status: String) = when {
        status.isEmpty() -> 3
        Regex("^(?:fav|prefer)", RegexOption.IGNORE_CASE).containsMatchIn(status) -> 0
        Regex("""\btry\b|\bwant\b|experimentar|quero""", RegexOption.IGNORE_CASE).containsMatchIn(status) -> 1
        else -> 2
    }

    /** [recipes]: the last changed first. */
    fun page(folder: String, recipes: List<Recipe>, coming: List<String> = emptyList()): RecipesPage {
        if (recipes.any { it.status.isNotEmpty() }) return RecipesPage(recipes.groupBy { it.status }.toList().sortedWith(compareBy({ rank(it.first) }, { it.first.lowercase() })), coming)
        val by = recipes.groupBy { it.path.substringBeforeLast('/', "").removePrefix(folder).trim('/') }
        return RecipesPage(by.toList().sortedWith { a, b -> os.notesbook.health.ScreenText.natural(a.first, b.first) }, coming)
    }

    // --- Links, which the PC reads ---------------------------------------------------------------------------------

    /** The web address in what was shared or pasted; null when there is none. */
    fun address(said: String): String? = Regex("""https?://[^\s<>"]+""", RegexOption.IGNORE_CASE).find(said)?.value
        ?: said.trim().takeIf { Regex("""[\w-]+(\.[\w-]+)+/\S*""").matches(it) }?.let { "https://$it" }

    /** "example.com" */
    fun site(url: String) = url.replace(Regex("^https?://(?:www\\.)?", RegexOption.IGNORE_CASE), "").substringBefore('/').substringBefore('?')

    private fun same(a: String) = a.trim().replace(Regex("^https?://(?:www\\.)?", RegexOption.IGNORE_CASE), "").replace(Regex("[?#].*$"), "").removeSuffix("/").lowercase()

    /** The recipe that already has this link. Two of a site that tells them apart only by "?id=" aren't the same one. */
    fun from(url: String, recipes: List<Recipe>): Recipe? {
        val query = Regex("""[?&](?:id|p|recipe\w*|receita\w*)=""", RegexOption.IGNORE_CASE).containsMatchIn(url)
        return recipes.find { it.source.isNotEmpty() && same(it.source) == same(url) && (!query || url.substringAfter('?').substringBefore('#') in it.source) }
    }

    /** How long a link the PC hasn't taken is still said to be on its way: it may have become another note. */
    private val WAITS = Duration.ofDays(3)

    /** The links sent to this section that no recipe has yet. */
    fun coming(captures: String?, folder: String, recipes: List<Recipe>, now: Instant): List<String> =
        Captures.forRecipes(captures, folder).filter { (at, _) -> Duration.between(at, now) < WAITS }.map { it.second }.distinct().filter { from(it, recipes) == null }

    // --- The shopping ----------------------------------------------------------------------------------------------

    /** The list that looks like the shopping's, until one was chosen. */
    fun shopping(lists: List<DayTaskList>, last: String?): DayTaskList? = lists.find { it.note == last }
        ?: lists.find { Regex("shop|grocer|compra|supermerc", RegexOption.IGNORE_CASE).containsMatchIn(it.name) } ?: lists.firstOrNull()

    /** The list's note with what is missing at its end, except what is already open there; and how many were added. */
    fun withMissing(note: String, list: DayTaskList, missing: List<String>): Pair<String, Int> {
        val open = TaskPage.tasks(note, list).orEmpty().filter { !it.checked }.map { it.raw.lowercase() }.toSet()
        val fresh = missing.map(DayNote::taskWords).distinct().filter { it.lowercase() !in open }
        return fresh.fold(note) { text, i -> DayNote.withNewTask(text, i) } to fresh.size
    }
}
