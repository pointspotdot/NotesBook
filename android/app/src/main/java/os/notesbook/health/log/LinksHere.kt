// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import java.net.URLDecoder

/** The links a person wrote in a note, to say which notes link to another, as the PC finds them (src/noteBacklinks.ts). */
object LinksHere {
    /** [says]: the words around it; none when it's a property, or has its line to itself. */
    data class Written(val link: String, val says: String)
    /** A note that links to the open one. */
    data class From(val note: String, val says: String)

    private const val LONG = 140
    private val LINKS = Regex("""\[\[([^\[\]|#^\n\\]+)[^\[\]\n]*\]\]|\]\((<[^>\n]+>|(?:[^\s()<>]|\([^\s()]*\))+)""")
    private val FENCE = Regex("""^[\s>]*(`{3,}|~{3,})""")
    private val START = Regex("""^%% vault-sync:start .+ %%\s*$""")
    private val END = Regex("""^%% vault-sync:end .+ %%\s*$""")
    private val ADDRESS = Regex("""^[a-z][a-z\d+.-]*:""", RegexOption.IGNORE_CASE)

    private fun name(link: String) = link.substringAfterLast('/').replace(Regex("""\.md$""", RegexOption.IGNORE_CASE), "")

    private fun plain(line: String) = line
        .replace(Regex("""%%.*?%%"""), "")
        .replace(Regex("""^[\s>]*(?:#{1,6}\s+|(?:[-*+]|\d+[.)])\s+(?:\[.\]\s+)?)?"""), "")
        .replace(Regex("""!?\[\[([^\[\]|]+)(?:\|([^\[\]]*))?\]\]""")) { m -> m.groupValues[2].ifEmpty { name(m.groupValues[1].substringBefore('#').removeSuffix("\\")) } }
        .replace(Regex("""!?\[([^\]]*)\]\([^)]*\)"""), "$1")
        .replace(Regex("""\*\*|__|==|~~|`"""), "")
        .replace(Regex("""(^|[\s(])([*_])(\S(?:.*?\S)?)\2(?=$|[\s.,;:!?)])"""), "$1$3")
        .replace(Regex("""\s+"""), " ")
        .trim()

    private fun near(text: String, name: String): String {
        if (text.length <= LONG) return text
        val from = maxOf(0, minOf(text.indexOf(name) - 50, text.length - LONG))
        return (if (from > 0) "…" else "") + text.substring(from, from + LONG).trim() + if (from + LONG < text.length) "…" else ""
    }

    /** Once each, with the first line that has it: not the parts NotesBook keeps filled in, nor code. */
    fun written(text: String): List<Written> {
        val found = linkedMapOf<String, String>()
        val lines = text.replace("\r", "").split("\n")
        val top = if (lines[0] == "---") lines.drop(1).indexOf("---").let { if (it < 0) -1 else it + 1 } else -1
        var fence = ""
        var made = false
        for ((i, line) in lines.withIndex()) {
            if (i > top) {
                val mark = FENCE.find(line)?.groupValues?.get(1)
                if (mark != null && (fence.isEmpty() || mark.startsWith(fence))) {
                    fence = if (fence.isEmpty()) mark else ""
                    continue
                }
                if (START.containsMatchIn(line)) made = true else if (END.containsMatchIn(line)) made = false
                if (fence.isNotEmpty() || made) continue
            }
            for (m in LINKS.findAll(line.replace(Regex("""`[^`]*`"""), ""))) {
                val address = m.groupValues[2].removePrefix("<").removeSuffix(">").substringBefore('#')
                if (m.groupValues[1].isEmpty() && (address.isEmpty() || ADDRESS.containsMatchIn(address))) continue
                // An address has its spaces and letters as %20; a plus sign in it is a plus sign.
                val link = m.groupValues[1].ifEmpty { runCatching { URLDecoder.decode(address.replace("+", "%2B"), "UTF-8") }.getOrDefault(address) }.trim()
                val says = if (i > top) plain(line) else ""
                if (found[link].isNullOrEmpty()) found[link] = if (says == name(link)) "" else near(says, name(link))
            }
        }
        return found.map { (link, says) -> Written(link, says) }
    }

    /** What the note [from] says of [note], among [all] the notes; null when it has no link to it. */
    fun to(note: String, from: String, its: List<Written>, all: List<String>): From? {
        val key = DayNote.key(name(note))
        // Looked up among all the notes only when the name is the same: that takes a while.
        val here = its.filter { DayNote.key(name(it.link)) == key && Rich.find(listOf(it.link), from, all).single() == note }
        return if (here.isEmpty()) null else From(from, here.firstOrNull { it.says.isNotEmpty() }?.says.orEmpty())
    }
}
