// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.app.AlertDialog
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.text.TextUtils
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.widget.LinearLayout
import android.widget.ScrollView

/**
 * The tabs below the page, and the list of all the sections. [waits]: how many notes wait in the inboxes, null when there
 * is none; [toTop]: the page back to its start.
 */
internal class SectionTabs(notebook: Notebook, private val waits: () -> Int?, private val toTop: () -> Unit, private val find: () -> Unit, private val help: () -> Unit) : NotebookPage(notebook) {
    /** A divider's place, name and colour, as on the PC. */
    private class Tab(val label: String, val colour: Int, val to: Place)

    /** Made again with the notebook, in another language. */
    lateinit var view: LinearLayout
        private set

    fun make(): View {
        view = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        show()
        return view
    }

    private fun all() = listOfNotNull(if (dividers.isEmpty()) null else Tab("🏠 ${words.home.home}", ink(0xD9A78F, 0x7A4B36), HOME), Tab(words.today, ink(0xE88D74, 0x97503D), Place())) + dividers.mapIndexed { i, d ->
        // An older NotesBook on the PC doesn't say the colour: then its place gives it.
        val n = d.colour ?: if (d.archive || d.folder.isEmpty()) 0 else i % COLOURS.size + 1
        val (light, dark) = COLOURS.getOrNull(n - 1) ?: GREY
        Tab(listOf(d.icon, title(d)).filter(String::isNotEmpty).joinToString(" "), ink(light, dark), Place(d.folder))
    } + listOfNotNull(waits()?.let { n -> Tab("📥 ${words.area.inbox}" + if (n > 0) " · $n" else "", ink(0xC3BDB0, 0x5B574F), INBOX) })

    /** The colour of a section, by its folder; null for one that isn't there. */
    fun colour(folder: String) = all().find { it.to.folder == folder }?.colour

    val today get() = all().first { it.to == Place() }.colour

    /** Below the page, all across it: Home, Today, the section that is open (or the last one that was), and the rest. */
    fun show() {
        view.removeAllViews()
        val all = this.all()
        // An older NotesBook on the PC says no dividers: only Today.
        val fixed = all.filter { it.to == HOME || it.to == Place() }
        val finding = place.folder == FIND.folder || place.from == FIND
        val helping = place.folder == HELP.folder
        val binned = place.folder == TRASH.folder
        val open = if (finding || helping || binned) null else all.find { it.to.folder == place.folder } ?: all.find { it.to == INBOX && place.from == INBOX }
        // An empty Inbox stays there only while it's open.
        val empty = (waits() ?: 0) == 0
        if (open != null && open !in fixed && !(empty && open.to == INBOX)) prefs.lastSection = open.to.folder
        val third = if (finding) Tab("🔍 ${words.find.find}", ink(0xD8D3C8, 0x45434A), FIND) else if (helping) Tab("❓ ${words.help.help}", ink(0xD8D3C8, 0x45434A), HELP) else if (binned) Tab("🗑️ ${words.trash.trash}", ink(0xD8D3C8, 0x45434A), TRASH) else open?.takeIf { it !in fixed } ?: all.find { it !in fixed && it.to.folder == prefs.lastSection && !(empty && it.to == INBOX) }
        val here = if (finding || helping || binned) third else open ?: fixed.find { it.to == HOME && place.from == HOME } ?: fixed.last()
        for ((i, t) in (fixed + listOfNotNull(third)).withIndex()) view.addView(tab(t.label, t.colour, ink(0x2B2B31, 0xFFFFFF), here = t === here) {
            // Tapped where it's open already, it goes back to the start of its own page.
            if (t !== here) go(t.to) else if (place.note != null) back() else toTop()
        }, LinearLayout.LayoutParams(0, if (t === here) MATCH_PARENT else dp(46), if (t === third) 1.35f else 1f).apply { if (i > 0) marginStart = dp(5) })
        if (all.size > fixed.size) view.addView(tab("${words.view.more} ▴", ink(0xD8D3C8, 0x45434A), ink(0x2B2B31, 0xECE6DA), here = false) { choose() }.apply { contentDescription = words.dividers }, LinearLayout.LayoutParams(0, dp(46), 1f).apply { marginStart = dp(5) })
    }

    /** Every divider at once, in two columns, just above the button. */
    private fun choose() {
        val all = this.all()
        val columns = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(12), dp(12), dp(12), dp(12)) }
        val whole = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        val dialog = AlertDialog.Builder(this).setView(ScrollView(this).apply { addView(whole) }).create()
        whole.addView(text("🔍  ${words.find.hint}", 16f, soft).apply {
            gravity = Gravity.CENTER_VERTICAL
            minHeight = dp(48)
            setPadding(dp(14), dp(8), dp(10), dp(8))
            contentDescription = words.find.hint
            taps(Color.TRANSPARENT, 24, edge) { dialog.dismiss(); find() }
        }, column(12).apply { marginStart = dp(12); marginEnd = dp(12) })
        whole.addView(columns, column())
        // Two columns, read down; the two side by side are as tall as the taller one.
        val half = (all.size + 1) / 2
        for (r in 0 until half) columns.addView(LinearLayout(this).apply {
            for ((c, t) in listOf(all[r], all.getOrNull(half + r)).withIndex()) addView(if (t == null) View(context) else text(t.label, 16f, ink(0x2B2B31, 0xFFFFFF), if (t.to.folder == place.folder) Typeface.DEFAULT_BOLD else null).apply {
                gravity = Gravity.CENTER_VERTICAL
                minHeight = dp(48)
                maxLines = 2
                ellipsize = TextUtils.TruncateAt.END
                setPadding(dp(14), dp(8), dp(10), dp(8))
                isSelected = t.to.folder == place.folder
                taps(t.colour, 8, if (isSelected) C.text else null) { dialog.dismiss(); go(t.to) }
            }, LinearLayout.LayoutParams(0, MATCH_PARENT, 1f).apply { if (c > 0) marginStart = dp(8) })
        }, column(if (r > 0) 8 else 0))
        if (dividers.isNotEmpty()) whole.addView(row("🗑️  ${words.trash.trash}") { dialog.dismiss(); go(TRASH) }, column().apply { marginStart = dp(18); marginEnd = dp(12) })
        whole.addView(row("❓  ${words.help.help}") { dialog.dismiss(); help() }, column().apply { marginStart = dp(18); marginEnd = dp(12); bottomMargin = dp(8) })
        dialog.window?.setGravity(Gravity.BOTTOM)
        dialog.window?.attributes = dialog.window?.attributes?.apply { y = dp(40) }
        dialog.asPaper()
    }

    /** A divider's tab, hanging from the page. */
    private fun tab(label: String, fill: Int, colour: Int, here: Boolean, onTap: () -> Unit) = text(label, 15f, colour, if (here) Typeface.DEFAULT_BOLD else null).apply {
        gravity = Gravity.CENTER
        // On one line, in smaller letters when it's long, before any is left out.
        maxLines = 1
        ellipsize = TextUtils.TruncateAt.END
        setAutoSizeTextTypeUniformWithConfiguration(11, 15, 1, TypedValue.COMPLEX_UNIT_SP)
        setPadding(dp(6), 0, dp(6), 0)
        val r = dp(10).toFloat()
        fun hanging(c: Int) = GradientDrawable().apply { setColor(c); cornerRadii = floatArrayOf(0f, 0f, 0f, 0f, r, r, r, r) }
        background = RippleDrawable(ColorStateList.valueOf(C.ripple), hanging(fill), hanging(Color.WHITE))
        isClickable = true
        isFocusable = true
        isSelected = here
        setOnClickListener { onTap() }
    }
}
