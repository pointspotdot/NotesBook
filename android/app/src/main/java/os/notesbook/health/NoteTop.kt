// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.app.AlertDialog
import android.app.DatePickerDialog
import android.graphics.Color
import android.text.SpannableStringBuilder
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.LinearLayout
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import os.notesbook.health.log.FieldKind
import os.notesbook.health.log.Issues
import os.notesbook.health.log.NoteField
import os.notesbook.health.log.NoteFields
import os.notesbook.health.log.People
import os.notesbook.health.log.Person
import os.notesbook.health.log.Said

/** What is said at the top of a note, and changed there with a tap. [askFacts]: a birthday has its own way to be written. */
internal class NoteTop(notebook: Notebook, private val askFacts: (Person) -> Unit) : NotebookPage(notebook) {
    fun fact(v: Reading, name: String, value: Said) = text("", 14f, soft).apply { text = SpannableStringBuilder("${name.replace('_', ' ')}: ").append(rich(v.path, value)) }.withLinks()

    /** The fields at the top of a note, each changed with a tap; the ones its card says already ([said]) only when asked for. */
    fun show(v: Reading, said: List<String>, /** Whose note it is, when that is known. */ who: Person?) {
        val key = "fields ${v.path}"
        // The card's own button changes the status.
        // An issue's are the PC's, but for the ones with a button above.
        val all = if (v.issue != null) v.fields.filter { it.name !in Issues.KEYS } else if ("status" in said) v.fields.filter { it.name.lowercase() != "status" } else v.fields
        val some = if (key in opened) all else all.filter { it.name.lowercase() !in said }
        // A project's own fields have a name in the app's language.
        val names = if (v.divider.kind == "projects" && v.fields.any { it.name == "status" }) words.fields.project else emptyMap()
        fun name(f: NoteField) = names[f.name] ?: f.name.replace('_', ' ')
        fun set(f: NoteField, to: String) { if (to != f.value) change { it.changeNote(v.path) { t -> NoteFields.with(t, f.name, to) } } }
        // The short ones side by side; below them the stars and the ones with links, each on a line of its own.
        val pills = Flow(this, dp(8))
        val lines = mutableListOf<View>()
        for (f in some) {
            val links = v.facts.find { it.first == f.name }?.second?.takeIf { f.kind == FieldKind.TEXT && it.marks.any { m -> m.link.isNotEmpty() } }
            val label = "${name(f)}: ${f.value}"
            val fill = { pickField(f, name(f), who) { set(f, it) } }
            when {
                f.kind == FieldKind.STARS -> lines += stars(name(f), f.value.toIntOrNull() ?: 0) { n -> set(f, if (n == 0) "" else "$n") }
                // Its links go on opening: the pencil beside it changes it.
                links != null -> lines += LinearLayout(this).apply {
                    gravity = Gravity.CENTER_VERTICAL
                    addView(fact(v, f.name, links), LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
                    addView(barButton(R.drawable.ic_edit, words.fields.fill(name(f)), fill).apply { setColorFilter(soft); scaleX = 0.8f; scaleY = 0.8f }, LinearLayout.LayoutParams(dp(48), dp(48)))
                }
                f.kind == FieldKind.CHECK -> (f.value == "true").let { on -> pills.addView(pill("${if (on) "☑" else "☐"} ${name(f)}", "${name(f)}: ${if (on) words.fields.yes else words.fields.no}") { set(f, "${!on}") }) }
                f.value.isEmpty() -> pills.addView(pill("+ ${name(f)}", words.fields.fill(name(f)), fill).apply { setTextColor(soft) })
                f.kind == FieldKind.DAY -> LocalDate.parse(f.value).format(DateTimeFormatter.ofPattern("d MMM yyyy", words.locale)).replace(".", "").let { pills.addView(pill("${name(f)}: $it", "${name(f)}: $it", fill)) }
                else -> pills.addView(pill(if (f.kind == FieldKind.CHOICE) "$label ▾" else label, label, fill))
            }
        }
        if (some.size < all.size) pills.addView(pill("${words.fields.all} ▾", words.fields.all) { opened += key; redraw(v) }.apply { setTextColor(soft) })
        if (v.fields.isNotEmpty() && v.offers != null) pills.addView(pill(words.fields.add, words.fields.new) { newField(v, who) }.apply { setTextColor(soft) })
        if (pills.childCount > 0) page.addView(pills, column(8))
        for (l in lines) page.addView(l, column())
        if (pills.childCount > 0 || lines.isNotEmpty()) page.addView(View(this), LinearLayout.LayoutParams(MATCH_PARENT, dp(10)))
    }

    /** One more field: one its kind of note has, or another, asked for by its name and its kind. */
    fun newField(v: Reading, who: Person?) {
        val offers = v.offers ?: return
        val w = words.fields
        fun add(f: NoteField) {
            fun put(value: String) = change { it.changeNote(v.path) { t -> NoteFields.withNew(t, f.name, value) } }
            if (f.kind == FieldKind.CHECK) put("false") else pickField(f, f.name.replace('_', ' '), who, ::put)
        }
        fun other() {
            val kinds = w.kinds.keys.toList()
            var kind = kinds[0]
            val name = field().apply { hint = w.name }
            fun said() = name.text.toString().replace(Regex("\\s+"), " ").trim()
            ask(w.new, null, name, picker(w.kind, kinds.map(w.kinds::getValue)) { kind = kinds[it] }, check = { NoteFields.isName(said()).also { if (!it) name.error = w.nameIs } }) { add(NoteField(said(), "", kind)) }
        }
        if (offers.isEmpty()) return other()
        AlertDialog.Builder(this).setTitle(w.new).setItems((offers.map { (if (it.kind == FieldKind.STARS) "★ " else "") + it.name.replace('_', ' ') } + w.other).toTypedArray()) { _, i -> offers.getOrNull(i)?.let(::add) ?: other() }
            .setNegativeButton(words.cancel, null).create().asPaper()
    }

    /** Five stars to tap; the last one given takes them all away. */
    private fun stars(name: String, given: Int, onPick: (Int) -> Unit) = LinearLayout(this).apply {
        gravity = Gravity.CENTER_VERTICAL
        addView(text(name, 14f, soft).apply { setPadding(0, 0, dp(8), 0) })
        for (n in 1..5) addView(text(if (n <= given) "★" else "☆", 24f, if (n <= given) C.accent else soft).apply {
            gravity = Gravity.CENTER
            contentDescription = "$name: ${if (n == given) words.seen.noStars else words.stars(n)}"
            isSelected = n <= given
            taps(Color.TRANSPARENT, 22) { onPick(if (n == given) 0 else n) }
        }, LinearLayout.LayoutParams(dp(44), dp(48)))
    }

    /** Asks what a field is to say: from a list, a day, or in words. */
    private fun pickField(f: NoteField, name: String, who: Person?, onPick: (String) -> Unit) {
        when (f.kind) {
            FieldKind.CHOICE -> {
                val all = listOf("") + f.options
                AlertDialog.Builder(this).setTitle(name).setSingleChoiceItems(all.map { it.ifEmpty { "—" } }.toTypedArray(), all.indexOf(f.value)) { dialog, i -> dialog.dismiss(); onPick(all[i]) }
                    .setNegativeButton(words.cancel, null).create().asPaper()
            }
            FieldKind.DAY -> {
                val at = f.value.ifEmpty { null }?.let(LocalDate::parse) ?: LocalDate.now()
                DatePickerDialog(this, { _, y, month, day -> onPick("${LocalDate.of(y, month + 1, day)}") }, at.year, at.monthValue - 1, at.dayOfMonth).apply {
                    if (f.value.isNotEmpty()) setButton(AlertDialog.BUTTON_NEUTRAL, words.taskPen.noDay) { _, _ -> onPick("") }
                }.show()
            }
            FieldKind.STARS -> AlertDialog.Builder(this).setTitle(name).setItems((5 downTo 1).map { "★".repeat(it) }.toTypedArray()) { _, i -> onPick("${5 - i}") }
                .setNegativeButton(words.cancel, null).create().asPaper()
            else -> {
                // A birthday has its own way to be written, which is said there.
                if (who != null && People.isFact(f.name)) return askFacts(who)
                val field = field().apply { setText(f.value); setSelection(f.value.length) }
                ask(name, null, field) { onPick(field.text.toString()) }
            }
        }
    }
}
