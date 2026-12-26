// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import os.notesbook.health.ScreenText

/** A field a section's notes can be found by; [options]: the answers of a choice that some note has. */
data class FilterField(val name: String, val kind: FieldKind, val options: List<String> = emptyList()) {
    /** What can be asked of it; nothing of a day, which only orders. */
    val asks: List<String> get() = when (kind) {
        FieldKind.CHOICE -> options
        FieldKind.CHECK -> listOf("true", "false")
        FieldKind.STARS -> listOf("3", "4", "5")
        else -> emptyList()
    }
}

/** [values]: by a note's path, what it has in each field. */
data class Facts(val fields: List<FilterField>, val values: Map<String, Map<String, String>>)

/** [sort]: none, as they came; "name"; or "by:" and a field. */
data class Chosen(val by: Map<String, String> = emptyMap(), val sort: String = "")

/** Finding a section's notes by their fields, as on the PC (static/page/notefilters.js). Both are tested on test/fixtures/note-filters.json. */
object NoteFilters {
    private const val ENOUGH = 2

    /** [template]: the fields of what new notes start from, whose order comes first. */
    fun facts(template: List<NoteField>, notes: List<Pair<String, List<NoteField>>>): Facts {
        class Found(val name: String, val kind: FieldKind) { val options = LinkedHashSet<String>(); val used = HashSet<String>() }
        val found = LinkedHashMap<String, Found>()
        val values = HashMap<String, MutableMap<String, String>>()
        fun read(path: String?, fields: List<NoteField>) {
            for (f in fields) {
                val key = f.name.lowercase()
                if (key !in found && f.kind != FieldKind.TEXT) found[key] = Found(f.name, f.kind)
                val at = found[key] ?: continue
                if (at.kind == FieldKind.CHOICE) at.options += f.options
                val fits = f.value.isNotEmpty() && (at.kind == FieldKind.CHOICE || at.kind == f.kind)
                if (path == null || !fits) continue
                if (at.kind == FieldKind.CHOICE) at.options += f.value
                at.used += f.value
                values.getOrPut(path) { HashMap() }[at.name] = f.value
            }
        }
        read(null, template)
        for ((path, fields) in notes) read(path, fields)
        return Facts(found.values.filter { f -> values.values.count { f.name in it } >= ENOUGH }.map { f -> FilterField(f.name, f.kind, f.options.filter { it in f.used }) }, values)
    }

    /** The ones chosen that can still be asked. */
    fun on(facts: Facts, chosen: Chosen) = facts.fields.filter { chosen.by[it.name] in it.asks }

    fun <T> left(notes: List<T>, facts: Facts, chosen: Chosen, path: (T) -> String, name: (T) -> String): List<T> {
        fun of(n: T, f: FilterField) = facts.values[path(n)]?.get(f.name).orEmpty()
        val on = on(facts, chosen)
        val some = notes.filter { n -> on.all { f -> if (f.kind == FieldKind.STARS) of(n, f) >= chosen.by.getValue(f.name) else of(n, f) == chosen.by[f.name] } }
        if (chosen.sort == "name") return some.sortedWith { a, b -> ScreenText.natural(name(a), name(b)) }
        val by = facts.fields.find { "by:${it.name}" == chosen.sort && (it.kind == FieldKind.STARS || it.kind == FieldKind.DAY) } ?: return some
        return some.sortedByDescending { of(it, by) }
    }
}
