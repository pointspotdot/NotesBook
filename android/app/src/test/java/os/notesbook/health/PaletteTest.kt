// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Test
import java.io.File

/** The phone app's colours are the settings page's: a change to page.css must reach Palette.kt too. */
class PaletteTest {
    private val css: String = listOf("../../src/settings/static/page.css", "../src/settings/static/page.css", "src/settings/static/page.css")
        .map(::File).first { it.exists() }.readText()

    /** A page.css variable's light and dark colours, from `--name: light-dark(#light, #dark);`. */
    private fun lightDark(name: String): Pair<Int, Int> {
        val m = Regex("""${Regex.escape(name)}:\s*light-dark\(#([0-9a-fA-F]{6}),\s*#([0-9a-fA-F]{6})\)""").find(css)
        assertNotNull("$name in page.css", m)
        fun argb(hex: String) = (0xFF000000L or hex.toLong(16)).toInt()
        return argb(m!!.groupValues[1]) to argb(m.groupValues[2])
    }

    @Test fun matchesThePage() {
        for ((field, cssName) in Palette.CSS_NAMES) {
            val getter = Palette::class.java.getMethod("get" + field.replaceFirstChar { it.uppercase() })
            val (light, dark) = lightDark(cssName)
            assertEquals("$field (light) is $cssName", Integer.toHexString(light), Integer.toHexString(getter.invoke(Palette.LIGHT) as Int))
            assertEquals("$field (dark) is $cssName", Integer.toHexString(dark), Integer.toHexString(getter.invoke(Palette.DARK) as Int))
        }
    }
}
