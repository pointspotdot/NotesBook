// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.graphics.Color
import android.graphics.Typeface
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.ImageView
import android.widget.LinearLayout
import androidx.core.view.ViewCompat

/** A heading that folds what's under it, and keeps it so; folded, it says how many are [left]. True: what's under it shows. */
internal fun Notebook.folding(key: String, name: String, left: Int, /** Whether it starts folded. */ folds: Boolean = false, /** With the choice of a list or cards. */ shows: Boolean = false, /** Said beside its name while it's open. */ says: String? = null): Boolean = context.run {
    val turned = key in prefs.folded
    val folded = turned != folds
    val top = LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        minimumHeight = dp(48)
        if (says == null || folded) addView(text(name, 18f, face = Typeface.create("serif", Typeface.BOLD)), LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
        else {
            addView(text(name, 18f, face = Typeface.create("serif", Typeface.BOLD)), LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT))
            addView(text(says, 14f, soft), LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f).apply { marginStart = dp(10) })
        }
        if (folded && left > 0) addView(text("$left", 14f, face = Typeface.DEFAULT_BOLD).apply {
            gravity = Gravity.CENTER
            minWidth = dp(28)
            setPadding(dp(9), dp(3), dp(9), dp(3))
            background = shape(Color.TRANSPARENT, 14, edge)
        }, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { marginEnd = dp(8) })
        // Points down when there is more to open, up when it can be closed.
        addView(ImageView(context).apply {
            setImageDrawable(getDrawable(R.drawable.ic_fold)?.mutate()?.apply { setTint(C.text) })
            rotation = if (folded) 0f else 180f
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
        }, LinearLayout.LayoutParams(dp(30), dp(30)))
        ViewCompat.setAccessibilityHeading(this, true)
        contentDescription = if (folded && left > 0) "$name, $left" else if (says != null) "$name, $says" else name
        ViewCompat.setStateDescription(this, if (folded) words.folded else words.unfolded)
        taps(Color.TRANSPARENT, 8) {
            prefs.folded = if (turned) prefs.folded - key else prefs.folded + key
            shown?.let(::draw)
        }
    }
    page.addView(top, column(14))
    // Under the arrow, which stays at the edge as in every other part.
    if (shows && !folded) page.addView(showAs(key), LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { gravity = Gravity.END })
    !folded
}

/** A name in a [box] (the page, or a card) that opens and closes what comes under it, closed until it's tapped. True: it's open. */
internal fun Notebook.smallFold(box: LinearLayout, key: String, name: String, count: Int): Boolean = context.run {
    val open_ = key in opened
    box.addView(LinearLayout(this).apply {
        gravity = Gravity.CENTER_VERTICAL
        minimumHeight = dp(48)
        // In a card, in line with its words.
        setPadding(if (box === page) dp(8) else 0, 0, dp(4), 0)
        addView(text(name, 16f), LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
        addView(text("$count", 14f, soft))
        addView(ImageView(context).apply {
            setImageDrawable(getDrawable(R.drawable.ic_fold)?.mutate()?.apply { setTint(soft) })
            rotation = if (open_) 180f else 0f
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
        }, LinearLayout.LayoutParams(dp(26), dp(26)).apply { marginStart = dp(6) })
        contentDescription = "$name, $count"
        ViewCompat.setStateDescription(this, if (open_) words.unfolded else words.folded)
        taps(Color.TRANSPARENT, 8) { if (open_) opened -= key else opened += key; shown?.let(::redraw) }
    }, column())
    open_
}
