// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.graphics.Color
import android.net.Uri
import android.text.TextUtils
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout

// A page of things with pictures is shown as cards or as a list, as each was left.

/** Whether what has this [key] is shown as a list. */
internal fun Notebook.asList(key: String) = key in prefs.lists

/** The two ways to show a page, side by side; each page keeps its own. */
internal fun Notebook.showAs(key: String) = context.run {
    LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        for ((list, icon) in listOf(false to R.drawable.ic_cards, true to R.drawable.ic_list)) addView(ImageView(context).apply {
            val on = asList(key) == list
            setImageDrawable(getDrawable(icon)?.mutate()?.apply { setTint(if (on) C.accent else soft) })
            scaleType = ImageView.ScaleType.CENTER
            contentDescription = if (list) words.view.list else words.view.cards
            isSelected = on
            taps(if (on) ink(0xF6E7DF, 0x4A3029) else Color.TRANSPARENT, 8) { if (!on) { prefs.lists = if (list) prefs.lists + key else prefs.lists - key; shown?.let(::redraw) } }
        }, LinearLayout.LayoutParams(dp(44), dp(44)))
    }
}

/** One thing in a line: its picture or its sign, its name, and what is said of it. */
internal fun Notebook.line(name: String, says: String?, sign: String?, picture: Uri?, fill: Int = Color.TRANSPARENT, onOpen: () -> Unit) = context.run {
    LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        minimumHeight = dp(56)
        // Without a picture, it begins where the other rows of the page do.
        setPadding(dp(if (sign != null || picture != null) 4 else 14), dp(5), dp(4), dp(5))
        contentDescription = listOfNotNull(name, says).joinToString(", ")
        taps(Color.TRANSPARENT, 8, onTap = onOpen)
        if (sign != null || picture != null) addView(FrameLayout(context).apply {
            background = shape(fill, 6)
            clipToOutline = true
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
            val drawn = text(sign.orEmpty(), 19f).apply { gravity = Gravity.CENTER }
            addView(drawn, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
            picture?.let { uri ->
                val image = ImageView(context).apply { scaleType = ImageView.ScaleType.CENTER_CROP }
                addView(image, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
                Pictures.show(context, scope, uri, dp(46), image) { drawn.visibility = View.INVISIBLE }
            }
        }, LinearLayout.LayoutParams(dp(46), dp(46)).apply { marginEnd = dp(12) })
        addView(LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            addView(text(name, 16f).apply { maxLines = 2; ellipsize = TextUtils.TruncateAt.END })
            says?.takeIf(String::isNotEmpty)?.let { addView(text(it, 13f, soft).apply { maxLines = 1; ellipsize = TextUtils.TruncateAt.END }) }
        }, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
    }
}
