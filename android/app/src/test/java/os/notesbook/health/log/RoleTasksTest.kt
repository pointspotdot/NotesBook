// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import org.junit.Assert.assertEquals
import org.junit.Test
import java.io.File

/** A task goes in a role's note where the PC puts it. */
class RoleTasksTest {
    @Test fun `a task goes to the to do of a note, as on the PC`() {
        val all = Json(File("../../test/fixtures/role-tasks.json").readText()).document() as List<*>
        assertEquals(7, all.size)
        for (x in all.map { it as Map<*, *> }) {
            val after = RoleTasks.with(x["text"] as String, "Call Ana", x["language"] == "pt")
            assertEquals(x["what"] as String, x["after"], after)
            assertEquals(x["what"] as String, x["open"], RoleTasks.open(after).toDouble())
        }
        assertEquals(listOf("One two", "%x%", ""), listOf("- [ ] One\n two ", " %%x%% ", " ").map(RoleTasks::said))
    }
}
