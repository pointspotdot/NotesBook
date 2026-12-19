// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

/**
 * The settings page's colours (src/settings/static/page.css: its `light-dark()` variables), so the phone app looks like
 * the same app: light or dark as the phone is, as the page follows Windows. PaletteTest checks they still match.
 */
data class Palette(
    /** --bg */ val background: Int,
    /** --card */ val card: Int,
    /** --text */ val text: Int,
    /** --muted */ val muted: Int,
    /** --line: card borders, dividers, outlined buttons. */ val line: Int,
    /** --accent: the main button, switches. */ val accent: Int,
    /** --on-accent */ val onAccent: Int,
    /** --sidebar: the second button's fill. */ val secondaryFill: Int,
    /** --ok */ val ok: Int,
    /** --warn */ val warn: Int,
    /** --err */ val err: Int,
    /** --info: blue, "ready" (the tray icon's blue dot). */ val info: Int,
    /** A button's ripple. */ val ripple: Int,
) {
    companion object {
        private fun c(rgb: Long) = (0xFF000000L or rgb).toInt()

        val LIGHT = Palette(
            background = c(0xF6F2EA), card = c(0xFFFDF9), text = c(0x2B2B31), muted = c(0x67626B), line = c(0xDCD3C1),
            accent = c(0xA6472F), onAccent = c(0xFFFFFF), secondaryFill = c(0xEDE6D6),
            ok = c(0x2E7D32), warn = c(0x8A5A00), err = c(0xB0183D), info = c(0x2A6CB8), ripple = 0x22000000,
        )
        val DARK = Palette(
            background = c(0x1B1B20), card = c(0x28282F), text = c(0xECE6DA), muted = c(0xA8A2A6), line = c(0x3E3E48),
            accent = c(0xE8876D), onAccent = c(0x1B1B20), secondaryFill = c(0x212127),
            ok = c(0x6CC072), warn = c(0xE3A948), err = c(0xFF7A98), info = c(0x4A90E2), ripple = 0x33FFFFFF,
        )

        /** Each colour's variable in page.css, for the test. */
        val CSS_NAMES = mapOf(
            "background" to "--bg", "card" to "--card", "text" to "--text", "muted" to "--muted", "line" to "--line",
            "accent" to "--accent", "onAccent" to "--on-accent", "secondaryFill" to "--sidebar", "ok" to "--ok",
            "warn" to "--warn", "err" to "--err", "info" to "--info",
        )
    }
}
