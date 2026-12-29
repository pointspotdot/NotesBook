// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.content.Context
import android.graphics.Color
import android.graphics.Typeface
import android.net.Uri
import android.text.TextUtils
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import java.time.Instant
import java.time.temporal.ChronoUnit
import java.util.UUID
import os.notesbook.health.log.AllRecipes
import os.notesbook.health.log.Capture
import os.notesbook.health.log.Captures
import os.notesbook.health.log.Chosen
import os.notesbook.health.log.DayNote
import os.notesbook.health.log.Divider
import os.notesbook.health.log.Facts
import os.notesbook.health.log.NoteFilters
import os.notesbook.health.log.Recipe
import os.notesbook.health.log.RecipeText
import os.notesbook.health.log.Recipes
import os.notesbook.health.log.Refusal

/** What a recipe's note says of it, and its photo. */
internal data class RecipeNote(val facts: Map<String, String>, val its: RecipeText, val photo: Uri?)

/** The recipes, by status; what is above a recipe's note; and a new one. To cook from one is in CookPage. */
internal class RecipesPage(notebook: Notebook) : NotebookPage(notebook) {
    /** A card for each recipe, by status; and the links the PC is still to read. */
    fun show(d: Divider, all: AllRecipes, says: Facts?, pictures: Map<String, Uri>) {
        if (all.coming.isNotEmpty()) page.addView(text(words.recipe.coming(all.coming.map(Recipes::site).distinct().joinToString(", ")), 14f, soft).apply {
            setPadding(dp(14), dp(12), dp(14), dp(12))
            background = shape(Color.TRANSPARENT, 8, line)
        }, column(14))
        val facts = says ?: Facts(emptyList(), emptyMap())
        fun left(some: List<Recipe>, c: Chosen) = NoteFilters.left(some, facts, c, { it.path }, { it.name })
        val chosen = filters(d, facts, words.fields.filter.latest) { left(all.all, it).size }
        for ((name, some) in all.groups) {
            val its = left(some, chosen)
            val key = "recipes-$name"
            if (its.isEmpty() || (name.isNotEmpty() || all.groups.size > 1) && !folding(key, capital(name.ifEmpty { words.noStatus }), its.size)) continue
            group(d, key, its, pictures)
        }
    }

    private fun group(d: Divider, key: String, its: List<Recipe>, pictures: Map<String, Uri>) {
        val wide = resources.configuration.screenWidthDp
        val across = (wide / 180).coerceIn(2, 5)
        val list = asList(d.folder)
        val sign = d.icon.ifEmpty { "🍲" }
        val some = if (key in opened) its else its.take(if (list) LIST_FEW else across * SHELF_ROWS)
        fun open(r: Recipe) = openToRead(d, DayVault.Listed(r.path, 0))
        if (list) for (r in some) page.addView(line(r.name, listOfNotNull(r.about.takeIf(String::isNotEmpty), r.rating?.let("★"::repeat)).joinToString(" · "), sign, pictures[r.path], kindFill("making")) { open(r) }, column())
        else for (row in some.chunked(across)) page.addView(LinearLayout(this).apply {
            for (i in 0 until across) addView(row.getOrNull(i)?.let { r -> card(r, sign, pictures[r.path], wide / across) { open(r) } } ?: View(context),
                LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f).apply { if (i > 0) marginStart = dp(12) })
        }, column(10))
        if (some.size < its.size) page.addView(row("${words.showAll} (${its.size})", C.accent) { opened += key; shown?.let(::redraw) }, column())
    }

    private fun card(r: Recipe, sign: String, photo: Uri?, wide: Int, onOpen: () -> Unit) = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(0, 0, 0, dp(8))
        contentDescription = listOfNotNull(r.name, r.about.takeIf(String::isNotEmpty), r.rating?.let(words.stars)).joinToString(", ")
        taps(Color.TRANSPARENT, 8, onTap = onOpen)
        addView(Wide(context).apply {
            background = shape(kindFill("making"), 8)
            clipToOutline = true
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
            val drawn = text(sign, 34f).apply { gravity = Gravity.CENTER }
            addView(drawn, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
            photo?.let { uri ->
                val image = ImageView(context).apply { scaleType = ImageView.ScaleType.CENTER_CROP }
                addView(image, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
                Pictures.show(context, scope, uri, dp(wide), image) { drawn.visibility = View.INVISIBLE }
            }
        }, column())
        addView(text(r.name, 16f, face = Typeface.create("serif", Typeface.BOLD)).apply { maxLines = 2; ellipsize = TextUtils.TruncateAt.END }, column(6))
        r.about.takeIf(String::isNotEmpty)?.let { addView(text(it, 13f, soft).apply { maxLines = 1; ellipsize = TextUtils.TruncateAt.END }, column(2)) }
        r.rating?.let { addView(text("★".repeat(it), 13f, soft), column(2)) }
    }

    /** Three quarters as tall as it is wide. */
    private class Wide(context: Context) : FrameLayout(context) {
        override fun onMeasure(w: Int, h: Int) = super.onMeasure(w, MeasureSpec.makeMeasureSpec(MeasureSpec.getSize(w) * 3 / 4, MeasureSpec.EXACTLY))
    }

    /** A recipe from a link, which the PC reads: this app has no access to the internet. Or by its name, which starts its note. */
    fun new(d: Divider, all: AllRecipes) {
        val w = words.recipe
        val said = field().apply { hint = w.said }
        fun name() = DayNote.noteName(said.text.toString())
        ask(w.new, w.how, said, check = { (Recipes.address(said.text.toString()) != null || name().isNotEmpty()).also { if (!it) say(words.refused.getValue(Refusal.EMPTY)) } }) {
            val link = Recipes.address(said.text.toString())
            val title = name()
            if (link == null) return@ask look({ it.create(d, d.folder, title) }) { go(Place(d.folder, it, writing = true)) }
            Recipes.from(link, all.all)?.let { say(w.there(it.name)); return@ask go(Place(d.folder, it.path)) }
            send(link, d)
        }
    }

    private fun send(link: String, d: Divider) {
        val uri = prefs.vaultUri ?: return
        change({ say(words.recipe.sent) }) {
            val now = Instant.now()
            val vault = VaultWriter(this, uri)
            vault.writeCaptures(Captures.withNew(vault.readCaptures(), Capture(UUID.randomUUID().toString(), now.truncatedTo(ChronoUnit.SECONDS), "", link, d.folder), now))
        }
    }

    /** Above a recipe's note: its photo, the way to cook it, and the site it's from. */
    fun top(r: RecipeNote, name: String, onCook: () -> Unit) {
        r.photo?.let { uri ->
            page.addView(ImageView(this).apply {
                scaleType = ImageView.ScaleType.CENTER_CROP
                background = shape(kindFill("making"), 10)
                clipToOutline = true
                importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
                Pictures.show(context, scope, uri, dp(resources.configuration.screenWidthDp), this)
            }, LinearLayout.LayoutParams(MATCH_PARENT, dp(200)).apply { topMargin = dp(12) })
        }
        val link = Recipes.address(r.facts["source"].orEmpty())
        if (r.its.cooks || link != null) page.addView(Flow(this, dp(8)).apply {
            if (r.its.cooks) addView(filled(words.recipe.cook, "${words.recipe.cook}: $name", onCook))
            link?.let { addView(pill("${Recipes.site(it)} ↗", words.recipe.opens(Recipes.site(it))) { openWeb(it) }) }
        }, column(12))
    }
}

/** What dish it is and how long it takes. */
internal val Recipe.about get() = listOf(dish, time).filter(String::isNotEmpty).joinToString(" · ")
