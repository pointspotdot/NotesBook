// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.graphics.Color
import android.graphics.Typeface
import android.net.Uri
import android.text.TextUtils
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import java.time.LocalDate
import os.notesbook.health.log.DayNote
import os.notesbook.health.log.Divider
import os.notesbook.health.log.People
import os.notesbook.health.log.Person
import os.notesbook.health.log.Refusal

/** The people's page: the next birthdays, and a card or a line for each person. */
internal class PeoplePage(notebook: Notebook) : NotebookPage(notebook) {
    /** [pictures]: by the path of each one's note. */
    fun show(d: Divider, all: List<Person>, pictures: Map<String, Uri>, today: LocalDate) {
        fun open(p: Person) = openToRead(d, DayVault.Listed(p.path, 0))
        val soon = People.soon(all)
        if (soon.isNotEmpty()) heading(words.birthdays)
        for ((i, p) in soon.withIndex()) page.addView(soonRow(p.name, words.birthday(p.next!!, today)) { open(p) }, column(if (i == 0) 6 else 0))
        val list = asList(d.folder)
        for ((i, p) in all.withIndex()) {
            val its = if (list) line(p.name, p.last?.let(::together), "👤", pictures[p.path]) { open(p) } else card(p, pictures[p.path]) { open(p) }
            page.addView(its, column(if (i == 0) 20 else if (list) 0 else 10))
        }
    }

    private fun together(last: LocalDate) = "${words.lastTogether}: ${shortDay(last)}"

    private fun soonRow(name: String, says: String, onOpen: () -> Unit) = LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        minimumHeight = dp(48)
        setPadding(dp(8), dp(6), dp(8), dp(6))
        addView(text(name, 16f), LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
        addView(text(says, 14f, soft), LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { marginStart = dp(10) })
        contentDescription = "$name, $says"
        taps(Color.TRANSPARENT, 8, onTap = onOpen)
    }

    private fun card(p: Person, picture: Uri?, onOpen: () -> Unit) = LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        setPadding(dp(12), dp(12), dp(12), dp(12))
        taps(Color.TRANSPARENT, 10, line, onOpen)
        addView(face(p.name, picture), LinearLayout.LayoutParams(dp(52), dp(52)))
        addView(facts(p), LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f).apply { marginStart = dp(12) })
        addView(barButton(R.drawable.ic_edit, "${p.name}: ${words.personFacts}") { askFacts(p) }.apply { setColorFilter(soft) }, LinearLayout.LayoutParams(dp(48), dp(48)))
    }

    /** The first letter of the name, in a colour that is always the same for it, under the picture when there is one. */
    private fun face(name: String, picture: Uri?) = FrameLayout(this).apply {
        val (light, dark) = COLOURS[Math.floorMod(DayNote.key(name).hashCode(), COLOURS.size)]
        background = shape(ink(light, dark), 26)
        clipToOutline = true
        importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
        val first = name.take(name.offsetByCodePoints(0, minOf(1, name.length))).uppercase()
        addView(text(first, 20f, ink(0x2B2B31, 0xFFFFFF), Typeface.create("serif", Typeface.BOLD)).apply { gravity = Gravity.CENTER }, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
        picture?.let { uri ->
            val image = ImageView(context).apply { scaleType = ImageView.ScaleType.CENTER_CROP }
            addView(image, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
            Pictures.show(context, scope, uri, dp(52), image)
        }
    }

    /** What the note says of the person, without what isn't written. */
    private fun facts(p: Person) = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        addView(text(p.name, 17f, face = Typeface.create("serif", Typeface.BOLD)))
        // Read as a day, it's said like the others; otherwise, as it was written.
        val birthday = p.on?.let(words::longDay) ?: p.birthday
        if (birthday.isNotEmpty()) addView(text("🎂 $birthday", 15f), column(3))
        if (p.met.isNotEmpty()) addView(text(p.met, 15f), column(3))
        p.last?.let { addView(text(together(it), 14f, soft), column(3)) }
        if (p.remember.isNotEmpty()) addView(text(p.remember.joinToString(" · "), 14f, soft).apply { maxLines = 4; ellipsize = TextUtils.TruncateAt.END }, column(3))
    }

    /** The birthday and how you met, to fill in or to change. */
    fun askFacts(p: Person) {
        val birthday = field().apply { hint = words.birthdayField; setText(p.birthday) }
        val met = field().apply { hint = words.howMet; setText(p.met) }
        ask(p.name, null, birthday, met, check = {
            birthday.text.toString().trim().let { it.isEmpty() || it == p.birthday || People.isBirthday(it) }.also { if (!it) birthday.error = words.refused.getValue(Refusal.NOT_A_BIRTHDAY) }
        }) {
            // What wasn't touched stays as the note has it by now.
            fun typed(f: EditText, was: String) = f.text.toString().takeIf { it.trim() != was }
            val (day, how) = typed(birthday, p.birthday) to typed(met, p.met)
            if (day != null || how != null) change { it.changeNote(p.path) { t -> People.withFacts(t, day, how) } }
        }
    }
}
