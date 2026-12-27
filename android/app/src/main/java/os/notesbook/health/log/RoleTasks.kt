// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

/** The tasks written in a role's own note, as the PC writes them (src/roleTasks.ts). Both are tested on test/fixtures/role-tasks.json. */
object RoleTasks {
    private val HEADING = Regex("""^#{1,6}\s+(.+?)\s*#*\s*$""")
    private val NAMES = setOf("to do", "todo", "tasks", "a fazer", "por fazer", "tarefas")
    private val FENCE = Regex("""^\s*(`{3,}|~{3,})""")
    private val OPEN = Regex("""^\s*[-*+] \[ ]\s+\S""")
    private fun lines(text: String) = text.split("\r\n", "\n")

    /** The lines that aren't code or properties, by their place in the note. */
    private fun written(lines: List<String>): List<Int> {
        val out = mutableListOf<Int>()
        val end = if (lines[0].trim() == "---") (1 until lines.size).firstOrNull { lines[it].trim() == "---" } else null
        var fence = ""
        for (i in (end?.plus(1) ?: 0) until lines.size) {
            val mark = FENCE.find(lines[i])?.groupValues?.get(1).orEmpty()
            when {
                fence.isNotEmpty() -> if (mark.startsWith(fence)) fence = ""
                mark.isNotEmpty() -> fence = mark
                else -> out += i
            }
        }
        return out
    }

    /** How many tasks a note has open. */
    fun open(text: String) = lines(text).let { l -> written(l).count { OPEN.containsMatchIn(l[it]) } }

    /** What is written of a task, on one line and without a box of its own. */
    fun said(s: String) = s.replace(Regex("\\s+"), " ").trim().replace(Regex("""^[-*+] (\[.] ?)?"""), "").replace("%%", "%").take(300).trim()

    /** The note with a task at the end of its "To do", or of a new one at the end of the note. */
    fun with(text: String, task: String, pt: Boolean): String {
        val eol = if ("\r\n" in text) "\r\n" else "\n"
        val lines = lines(text).toMutableList()
        val heads = written(lines).filter { HEADING.matches(lines[it]) }
        val at = heads.firstOrNull { i -> HealthNotes.fold(Games.label(HEADING.find(lines[i])!!.groupValues[1])) in NAMES }
        val line = "- [ ] $task"
        if (at == null) {
            val body = text.trimEnd()
            return "$body${if (body.isEmpty()) "" else eol + eol}## ${if (pt) "A fazer" else "To do"}$eol$line$eol"
        }
        var end = heads.firstOrNull { it > at } ?: lines.size
        while (end > at + 1 && lines[end - 1].isBlank()) end--
        lines.add(end, line)
        return lines.joinToString(eol)
    }
}
