// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.app.AlertDialog
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Typeface
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.CheckBox
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.view.ViewCompat
import java.time.LocalDate
import os.notesbook.health.log.DayTaskList
import os.notesbook.health.log.RecipeLine
import os.notesbook.health.log.RecipeText
import os.notesbook.health.log.Recipes

/** What was chosen and ticked while cooking, by the recipe's note: kept until the app closes, and never written in the note. */
private val COOKING = HashMap<String, Cooking>()

private class Cooking(val its: RecipeText, /** For how many the recipe is; null when it doesn't say. */ val usual: Int?) {
    var people = usual ?: 1
    var times = 1.0
    val has = its.ingredients.indices.filter { its.ingredients[it].done }.toMutableSet()
    val did = mutableSetOf<Int>()
}

/** A recipe to cook from: large letters, for as many as are eating, what is missing for the shopping, and that it was cooked. The screen stays on. */
internal class CookPage(notebook: Notebook) : NotebookPage(notebook) {
    fun show(path: String, r: RecipeNote, /** The lists the shopping can go to. */ lists: List<DayTaskList>) {
        val w = words.recipe
        val usual = Recipes.servesOf(r.facts["serves"])
        val now = COOKING[path]?.takeIf { it.its == r.its && it.usual == usual } ?: Cooking(r.its, usual).also { COOKING[path] = it }
        page.addView(text("‹ ${w.toNote}", 15f, C.accent).apply {
            gravity = Gravity.CENTER_VERTICAL
            minHeight = dp(48)
            taps(Color.TRANSPARENT, 8) { back() }
        }, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT))
        title(path.substringAfterLast('/').dropLast(3))
        r.facts["time"]?.let { page.addView(text("${w.takes} $it", 16f, soft), column(2)) }
        if (!r.its.cooks) { quiet(w.nothing); return cooked(path) }
        if (r.its.ingredients.any { !it.head }) ingredients(now, lists)
        if (r.its.steps.any { !it.head }) steps(now)
        cooked(path)
    }

    /** Says that it was cooked, in today's note. */
    private fun cooked(path: String) {
        val said = text(words.recipe.cookedToday, 15f, soft).apply { accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE; visibility = View.GONE }
        page.addView(filled(words.recipe.cookedThis) { look({ it.addCooked(LocalDate.now(), "", path) }) { said.visibility = View.VISIBLE } }, column(26))
        page.addView(said, column(8))
    }

    /** A heading inside the ingredients or the steps ("For the sauce"). */
    private fun part(l: RecipeLine) = page.addView(text(l.text, 17f, face = Typeface.create("serif", Typeface.BOLD)).apply { ViewCompat.setAccessibilityHeading(this, true) }, column(14))

    private fun ingredients(now: Cooking, lists: List<DayTaskList>) {
        val w = words.recipe
        val comma = words.locale.language == "pt"
        heading(w.ingredients)
        val amounts = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        val only = text(w.amountsOnly, 13f, soft)
        val boxes = mutableListOf<Pair<Int, CheckBox>>()
        lateinit var send: TextView
        fun missing() = boxes.filter { it.first !in now.has }.map { it.second.text.toString() }
        fun count() {
            val n = missing().size
            send.text = w.send(n)
            send.contentDescription = send.text
            send.isEnabled = n > 0
            send.alpha = if (n > 0) 1f else 0.5f
        }
        fun amount() {
            for ((i, box) in boxes) box.text = Recipes.scaled(now.its.ingredients[i].text, now.times, comma)
            only.visibility = if (now.times == 1.0) View.GONE else View.VISIBLE
            count()
        }
        fun draw() {
            amounts.removeAllViews()
            amounts.addView(text(if (now.usual != null) w.serves else w.howMuch, 14f, soft))
            amounts.addView(if (now.usual != null) LinearLayout(this).apply {
                gravity = Gravity.CENTER_VERTICAL
                val many = text("${now.people}", 24f, face = Typeface.DEFAULT_BOLD).apply { gravity = Gravity.CENTER; minWidth = dp(56); accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE }
                fun by(sign: String, says: String, n: Int) = text(sign, 26f, face = Typeface.DEFAULT_BOLD).apply {
                    gravity = Gravity.CENTER
                    contentDescription = says
                    taps(Color.TRANSPARENT, 26, edge) {
                        now.people = (now.people + n).coerceIn(1, 500)
                        now.times = now.people.toDouble() / now.usual
                        many.text = "${now.people}"
                        amount()
                    }
                }
                addView(by("−", w.fewer, -1), LinearLayout.LayoutParams(dp(52), dp(52)))
                addView(many, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT))
                addView(by("+", w.more, 1), LinearLayout.LayoutParams(dp(52), dp(52)))
            } else Flow(this, dp(8)).apply {
                for ((times, says) in listOf(0.5 to "½ ×", 1.0 to "1 ×", 2.0 to "2 ×", 3.0 to "3 ×", 4.0 to "4 ×")) {
                    val on = now.times == times
                    addView(pill(says, "${w.howMuch}: $says") { now.times = times; draw(); amount() }.apply {
                        isSelected = on
                        if (on) { setTextColor(paper); taps(C.text, 22) {} }
                    })
                }
            }, column(6))
        }
        page.addView(amounts, column(8))
        page.addView(only, column(8))
        page.addView(text(w.tick, 14f, soft), column(12))
        for ((i, l) in now.its.ingredients.withIndex()) {
            if (l.head) { part(l); continue }
            val box = CheckBox(this).apply {
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 20f)
                setTextColor(C.text)
                buttonTintList = ColorStateList.valueOf(C.accent)
                minHeight = dp(52)
                setPadding(dp(8), dp(6), 0, dp(6))
                isChecked = i in now.has
                setOnCheckedChangeListener { _, on -> if (on) now.has += i else now.has -= i; count() }
            }
            boxes += i to box
            page.addView(box, column())
        }
        val said = text("", 15f, soft).apply { accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE; visibility = View.GONE }
        var to = Recipes.shopping(lists, prefs.shopping)
        send = filled("") { to?.let { shop(it, missing(), said) } }
        if (to == null) page.addView(text(w.noLists, 14f, soft), column(12)) else {
            page.addView(send, column(14))
            if (lists.size > 1) {
                lateinit var which: TextView
                which = pill("${to.name} ▾", "${w.whichList}: ${to.name}") {
                    AlertDialog.Builder(this).setTitle(w.whichList).setItems(lists.map { it.name }.toTypedArray()) { _, i ->
                        to = lists[i]
                        which.text = "${lists[i].name} ▾"
                        which.contentDescription = "${w.whichList}: ${lists[i].name}"
                    }.setNegativeButton(words.cancel, null).create().asPaper()
                }
                page.addView(which, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { topMargin = dp(8) })
            }
            page.addView(said, column(8))
        }
        draw()
        amount()
    }

    /** What is missing goes to the end of a list's note; the PC sends it to Google. */
    private fun shop(list: DayTaskList, missing: List<String>, said: TextView) = look({ vault ->
        var added = 0
        vault.changeList(list.note) { note -> Recipes.withMissing(note, list, missing).let { (text, n) -> added = n; text } }
        added
    }) { added ->
        prefs.shopping = list.note
        said.text = words.recipe.sentTo(added, missing.distinct().size - added, list.name)
        said.visibility = View.VISIBLE
    }

    private fun steps(now: Cooking) {
        heading(words.recipe.steps)
        var n = 0
        for ((i, l) in now.its.steps.withIndex()) {
            if (l.head) { n = 0; part(l); continue }
            val number = text("${++n}", 20f, C.accent, Typeface.DEFAULT_BOLD)
            val says = text(l.text, 20f).apply { setLineSpacing(0f, 1.2f) }
            page.addView(LinearLayout(this).apply {
                setPadding(dp(4), dp(12), dp(4), dp(12))
                addView(number, LinearLayout.LayoutParams(dp(36), WRAP_CONTENT))
                addView(says, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
                fun show() {
                    val did = i in now.did
                    says.setTextColor(if (did) soft else C.text)
                    says.paintFlags = if (did) says.paintFlags or Paint.STRIKE_THRU_TEXT_FLAG else says.paintFlags and Paint.STRIKE_THRU_TEXT_FLAG.inv()
                    ViewCompat.setStateDescription(this, if (did) words.done else words.notDone)
                }
                taps(Color.TRANSPARENT, 8) { if (!now.did.add(i)) now.did.remove(i); show() }
                show()
            }, column())
        }
    }
}
