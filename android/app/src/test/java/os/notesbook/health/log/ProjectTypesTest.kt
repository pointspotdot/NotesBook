// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** The kinds of project the PC says there are (src/projectTypes.ts). */
class ProjectTypesTest {
    private fun types(json: String) = DayLayout.parse("""{"day":{"folder":"Daily","format":"YYYY-MM-DD"},"dividers":[{"folder":"Projects","name":"Projects","kind":"projects","types":$json}]}""")!!.dividers[0].types

    @Test
    fun `the kinds are read, and what can't be one is left out`() {
        assertEquals(
            listOf(ProjectType("Course", "Templates/Project - Course.md"), ProjectType("Pots", null, "text"), ProjectType("Out")),
            types("""[{"name":"Course","template":"Templates/Project - Course.md"},{"name":"Pots","text":"text"},{"name":"Out","template":"../x.md"},{"name":""},{},3]"""),
        )
        assertEquals(emptyList<ProjectType>(), types("null"))
    }

    @Test
    fun `a project says its kind, and can take another`() {
        val types = listOf(ProjectType("Course", "a.md"), ProjectType("Croché"))
        val note = "---\ncategory: croché\nstatus: em curso\n---\n# X\n\n%% category: de que tipo (croché, marcenaria, um curso...) %%\n"
        assertEquals("Croché", ProjectType.of(types, note)?.name)
        assertNull(ProjectType.of(types, "---\ncategory: \nstatus: em curso\n---\n"))
        val field = NoteFields.of("Projects/X.md", note, types = types.map { it.name }).first()
        assertEquals(NoteField("category", "croché", FieldKind.CHOICE, listOf("croché", "Course", "Croché")), field)
        assertEquals(listOf("category"), NoteFields.offers("Projects/X.md", "---\nstatus: x\n---\n", template = "---\ncategory: \n---\n", types = listOf("Course")).filter { it.kind == FieldKind.CHOICE }.map { it.name })
    }

    @Test
    fun `a kind without a template is written in the new note`() {
        assertEquals("---\ncategory: Pots\nstatus: in progress\n---\n# X\n", ProjectType.written("---\ncategory: \nstatus: in progress\n---\n# X\n", "Pots"))
        assertEquals("---\ncategory: \"C#: a\"\n---\n", ProjectType.written("", "C#: a"))
    }
}
