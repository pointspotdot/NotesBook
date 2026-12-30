// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.graphics.Typeface
import android.text.TextUtils
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.LinearLayout
import android.widget.TextView

/** What each button of the bar does. */
internal class BarTaps(
    val add: () -> Unit, val contents: () -> Unit, val more: () -> Unit, val write: () -> Unit, val toObsidian: () -> Unit, val find: () -> Unit, val refresh: () -> Unit, val settings: () -> Unit,
    /** While a note is being written. */ val time: () -> Unit, val attach: () -> Unit, val stop: () -> Unit, val save: () -> Unit,
)

/** The bar above the page: the app's name, or the note's while it's written, and the buttons that fit what is open. */
internal class TopBar(notebook: Notebook, private val does: BarTaps) : NotebookPage(notebook) {
    private lateinit var name: TextView
    private lateinit var plus: View
    private lateinit var contents: View
    private lateinit var more: View
    private lateinit var pencil: View
    private lateinit var toObsidian: View
    private lateinit var glass: View
    private lateinit var pageButtons: List<View>
    private lateinit var writeButtons: List<View>

    /** Whether what is open can be written in. */
    val writes get() = pencil.visibility == View.VISIBLE

    /** Made again with the notebook, in another language. */
    fun make(): View = LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        setPadding(0, 0, dp(8), 0)
        name = text(getString(R.string.app_name), 17f, 0xFFECE6DA.toInt(), Typeface.create("serif", Typeface.BOLD)).apply {
            setPadding(dp(20), 0, dp(12), 0)
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
        }
        addView(name, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
        plus = barButton(R.drawable.ic_add, words.add, does.add)
        contents = barButton(R.drawable.ic_contents, words.pen.contents, does.contents)
        more = barButton(R.drawable.ic_more, words.moves.more, does.more)
        pencil = barButton(R.drawable.ic_edit, words.write, does.write)
        toObsidian = barButton(R.drawable.ic_open, words.openObsidian, does.toObsidian)
        glass = barButton(R.drawable.ic_search, words.find.find, does.find)
        pageButtons = listOf(refreshButton(), barButton(R.drawable.ic_settings, words.settings, does.settings))
        writeButtons = listOf(
            barButton(R.drawable.ic_time, words.pen.time, does.time), barButton(R.drawable.ic_attach, words.files.add, does.attach),
            barButton(R.drawable.ic_close, words.back, does.stop), barButton(R.drawable.ic_save, words.save, does.save),
        )
        val some = listOf(plus, contents, more, pencil, toObsidian, glass)
        for (b in some + writeButtons) b.visibility = View.GONE
        for (b in some + pageButtons + writeButtons) addView(b, LinearLayout.LayoutParams(dp(48), dp(48)))
    }

    /** [writing]: the note being written, which has buttons of its own; without it, which of the others fit the page. */
    fun show(writing: String?, adds: Boolean, writes: Boolean, hasMore: Boolean, opens: Boolean, finds: Boolean) {
        contents.showIf(false)
        plus.showIf(adds)
        pencil.showIf(writes)
        more.showIf(hasMore)
        toObsidian.showIf(opens)
        glass.showIf(finds)
        pageButtons.forEach { it.showIf(writing == null) }
        writeButtons.forEach { it.showIf(writing != null) }
        name.text = writing?.substringAfterLast('/')?.dropLast(3) ?: getString(R.string.app_name)
    }

    /** The button to go to a heading, where there are some. [named]: the note says its own name, just below. */
    fun showContents(on: Boolean, named: Boolean = false) {
        contents.showIf(on)
        // On a narrow phone the app's name would be cut.
        if (on && named && resources.configuration.screenWidthDp < 430) name.text = ""
    }

    /** Reads the note again now, rather than at the next look; it turns once, so the tap is seen even when nothing changed. */
    private fun refreshButton(): View {
        lateinit var button: View
        button = barButton(R.drawable.ic_refresh, words.refresh) {
            button.animate().rotationBy(360f).setDuration(500).start()
            does.refresh()
        }
        return button
    }
}

internal fun View.showIf(on: Boolean) { visibility = if (on) View.VISIBLE else View.GONE }
