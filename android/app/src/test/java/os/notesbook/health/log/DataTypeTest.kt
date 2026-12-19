// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import org.junit.Assert.assertEquals
import org.junit.Test
import java.io.File

/** The app's data types are the PC's PHONE_TYPES (src/habits.ts): same keys, labels (they name the files) and units. */
class DataTypeTest {
    private val habits: String = listOf("../../src/habits.ts", "../src/habits.ts", "src/habits.ts")
        .map(::File).first { it.exists() }.readText()

    @Test fun matchesThePc() {
        val block = habits.substringAfter("export const PHONE_TYPES = {").substringBefore("} as const")
        val pc = Regex("""^\s*(\w+): \{ label: '([^']*)', summaries: \[[^\]]*\], unit: '([^']*)' \},""", RegexOption.MULTILINE)
            .findAll(block).map { Triple(it.groupValues[1], it.groupValues[2], it.groupValues[3]) }.toList()
        assertEquals(DataType.entries.map { Triple(it.key, it.label, it.unit) }, pc)
    }
}
