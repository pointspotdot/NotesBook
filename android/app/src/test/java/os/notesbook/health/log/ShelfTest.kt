// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.time.LocalDate

class ShelfTest {
    private val words = MediaWords(
        "Health/Phone/covers", mapOf("type" to "type", "status" to "status", "start" to "started", "end" to "finished", "rating" to "rating", "cover" to "cover", "creator" to "creator"),
        mapOf("now" to listOf("reading", "watching"), "want" to listOf("want"), "done" to listOf("read", "watched"), "dropped" to listOf("dropped")),
        mapOf("book" to "^(books?|livros?)$", "film" to "^(films?|movies?)$", "series" to "^(series|série)$"),
    )
    private fun note(vararg lines: String) = "---\n${lines.joinToString("\n")}\n---\n# Text\n"

    @Test fun `a title is what has a type or a cover`() {
        val t = Shelf.title("Media/Salt Roads.md", note("type: Book", "status: reading", "creator: \"[[People/Ana Reis|Ana Reis]]\"", "started: 2026-03-02", "cover: https://covers.example/one.jpg"), words)
        assertEquals(Title("Media/Salt Roads.md", "book", "now", "https://covers.example/one.jpg", "Ana Reis", null, LocalDate.of(2026, 3, 2), listOf(LocalDate.of(2026, 3, 2))), t)
        assertEquals("Salt Roads", t!!.name)
        assertEquals("series" to "none", Shelf.title("a.md", note("type: Série"), words)!!.let { it.kind to it.shelf })
        assertEquals("other", Shelf.title("a.md", note("cover: \"[[own.png]]\""), words)!!.kind)
        assertNull(Shelf.title("a.md", note("type: guide"), words))
        assertNull(Shelf.title("a.md", "No properties.", words))
    }

    @Test fun `an actual play is known by its type or its folder`() {
        val at = "RPG/Moonfall/Liveplays"
        assertEquals(Title("a.md", "liveplay", "now", null, "Moonfall", null, LocalDate.of(2026, 3, 2), listOf(LocalDate.of(2026, 3, 2))), Shelf.play("a.md", note("type: liveplay", "system: \"[[Moonfall]]\"", "status: watching", "start: 2026-03-02"), words))
        assertEquals("now" to null, Shelf.play("$at/Embers.md", note("status: watching"), words)!!.let { it.shelf to it.creator })
        assertNull(Shelf.play("$at/Liveplays.md", "What to look for.", words))
        assertNull(Shelf.play("$at/Emma.md", note("type: film"), words))
        assertNull(Shelf.play("RPG/Moonfall/Embers.md", note("status: watching"), words))
    }

    @Test fun `an album is called without its artist, and linked by its note's name`() {
        fun of(file: String, creator: String?, kind: String = "music") = Title("Media/Music/$file.md", kind, "now", creator = creator).let { it.name to it.file }
        assertEquals("Night Tide" to "Night Tide - Ana Réis", of("Night Tide - Ana Réis", "ana reis"))
        assertEquals("Night Tide" to "Ana Reis – Night Tide", of("Ana Reis – Night Tide", "Ana Reis, Rui"))
        for ((file, creator) in listOf("Night Tide" to "Ana Reis", "Night - Tide" to "Ana Reis", "Night Tide - Ana" to null)) assertEquals(file to file, of(file, creator))
        assertEquals("A Book - Ana Reis", of("A Book - Ana Reis", "Ana Reis", "book").first)
    }

    @Test fun `what is finished says its rating and when`() {
        fun of(rating: String) = Shelf.title("a.md", note("type: film", "status: Watched", "rating: $rating", "started: 2026-01-01", "finished: 2026-02-01"), words)!!
        assertEquals(LocalDate.of(2026, 2, 1), of("4").day)
        assertEquals(listOf(4, 5, null, null, null), listOf("4", "4,6", "9", "", "NaN").map { of(it).rating })
    }

    @Test fun `the day's list each kind goes in`() =
        assertEquals(listOf("reading", "watching", "watching", "playing", "playing", "watching", "listening", "listening", "listening", null), Shelf.KINDS.map(Shelf::list))

    /** The PC is tested on the same file (test/recentMedia.test.ts). */
    @Test fun `used lately, as on the PC`() {
        val f = Json(java.io.File("../../test/fixtures/media-recent.json").readText()).document() as Map<*, *>
        val days = f["days"] as Map<*, *>
        val recent = Recent(LocalDate.parse(f["today"] as String)) { days["$it"] as String? }
        for (t in f["titles"] as List<*>) (t as Map<*, *>).let {
            assertEquals(it["note"] as String, it["used"], recent.used(it["note"] as String, (it["own"] as List<*>).map { d -> LocalDate.parse(d as String) })?.toString())
        }
    }

    @Test fun `the last used come first, and words are found whatever their accents`() {
        fun t(name: String, used: String?, creator: String? = null) = Title("$name.md", "book", "now", creator = creator, used = used?.let(LocalDate::parse))
        val all = listOf(t("b", "2026-03-10"), t("Água", "2026-03-12", "Rui Sol"), t("a", "2026-03-10"), t("old", null))
        assertEquals(listOf("Água", "a", "b"), Shelf.lately(all).map { it.name })
        assertEquals(listOf("Água"), Shelf.found(all, " sol AGUA ").map { it.name })
        assertEquals(4, Shelf.found(all, " ").size)
    }

    @Test fun `the shelves' orders`() {
        fun t(name: String, day: String? = null) = Title("$name.md", "book", "now", day = day?.let(LocalDate::parse))
        val all = listOf(t("b"), t("C", "2026-01-01"), t("a"), t("d", "2026-02-01"))
        assertEquals(listOf("d", "C", "a", "b"), Shelf.sorted("now", all).map { it.name })
        assertEquals(listOf("a", "b", "C", "d"), Shelf.sorted("want", all).map { it.name })
    }

    /** The PC names its copies the same way (test/phoneCovers.test.ts). */
    @Test fun `a web cover's copy is named after its address`() = assertEquals("99e023c617796869", Shelf.coverName("https://covers.example/one.jpg"))

    @Test fun `an image of the vault`() {
        assertEquals("Files/own cover.png", Shelf.image("[[Files/own cover.png|200]]"))
        assertEquals("own.JPG", Shelf.image("own.JPG"))
        for (no in listOf("[[A note]]", "http://covers.example/a.jpg", "../out.png", ".hidden/a.png", "")) assertNull(no, Shelf.image(no))
        assertEquals("face.webp", Shelf.firstImage("Text ![[A note]] and ![[face.webp]]"))
        assertEquals(listOf("a.jpg", "my b.png"), Shelf.images("![[a.jpg]]\n![x](my%20b.png)\n![[Note]] ![[a.jpg|200]] ![](https://example.com/c.png)"))
    }

    @Test fun `NotesBook json gives the words, and an older one gives none`() {
        val json = """{"day":{"folder":"Daily","format":"YYYY-MM-DD"}%s}"""
        val media = ""","media":{"covers":"Health/Phone/covers","keys":{"type":"tipo"},"shelves":{"now":["a ler"]},"types":{"book":"^(livros?)$","bad":"("}}"""
        val w = DayLayout.parse(json.format(media))!!.media!!
        assertEquals(listOf("Health/Phone/covers", "tipo", listOf("a ler"), "book"), listOf(w.covers, w.keys["type"], w.shelves["now"], w.kind(" Livro ")))
        assertNull(DayLayout.parse(json.format(""))!!.media)
        assertNull(DayLayout.parse(json.format(media.replace("Health/Phone/covers", "../out")))!!.media)
    }
}

class PeopleTest {
    private val today = LocalDate.of(2026, 3, 14)

    @Test fun `birthdays as people write them`() {
        for (s in listOf("17/11/1990", "1990-11-17", "17 November 1990", "17 de novembro de 1990", "17.11.1990")) assertEquals(s, NextBirthday(LocalDate.of(2026, 11, 17), 36), People.next(s, today))
        for (s in listOf("17/11", "--11-17", "17 nov")) assertEquals(s, NextBirthday(LocalDate.of(2026, 11, 17), null), People.next(s, today))
        assertEquals(NextBirthday(today, 30), People.next("14/3/1996", today))
        assertEquals(LocalDate.of(2027, 3, 13), People.next("13/3", today)!!.date)
        assertEquals(LocalDate.of(2027, 2, 28), People.next("29/02/2000", today)!!.date)
        for (s in listOf("", "in spring", "31/02", "40/1")) assertNull(s, People.next(s, today))
    }

    @Test fun `a card says what the note says, and no more`() {
        val text = "---\nbirthday: 20/03/1992\nhow_we_met: At the [[Book Club]]\ncover: \"[[rita.jpg]]\"\n---\n# Rita\n\n## 💭 Things to remember\n- Allergic to **nuts**\n- %% not this %%\n![[else.png]]\n- [ ] Likes tea\n\n## Other\n- no\n"
        assertEquals(
            Person("People/Rita.md", "20/03/1992", NextBirthday(LocalDate.of(2026, 3, 20), 34), "At the Book Club", listOf("Allergic to nuts", "Likes tea"), "[[rita.jpg]]"),
            People.person("People/Rita.md", text, "People", "cover", today),
        )
        assertEquals("face.png", People.person("People/Rita.md", "![[face.png]]", "People", "cover", today)!!.cover)
        assertNull(People.person("40 👥 People/👥 People.md", "x", "40 👥 People", "cover", today))
        assertNull(People.person("People/How to.md", "---\ntype: guide\n---\n", "People", "cover", today))
    }

    @Test fun `the last day together, reading no more days than it takes`() {
        val people = listOf("Rita", "Tomás").map { Person("People/$it.md", "", null, "", emptyList()) }
        var read = 0
        val days = sequenceOf(listOf("rita"), listOf("Rita", "Tomás"), listOf("Tomás")).mapIndexed { i, names -> read++; today.minusDays(i.toLong()) to names }
        assertEquals(listOf(today, today.minusDays(1)), People.withLast(people, days).map { it.last })
        assertEquals(2, read)
    }

    @Test fun `one born on 29 February has that birthday in any year`() {
        val leo = People.person("People/Leo.md", "---\nbirthday: 29/02/2000\n---\n", "People", null, LocalDate.of(2026, 1, 10))!!
        assertEquals(java.time.MonthDay.of(2, 29), leo.on)
        assertEquals(NextBirthday(LocalDate.of(2026, 2, 28), 26), leo.next)
        assertEquals(LocalDate.of(2028, 2, 29), People.next("29/2", LocalDate.of(2027, 3, 1))!!.date)
        assertEquals(null, People.day("in spring"))
    }

    @Test fun `the next birthdays, the nearest first`() {
        val all = listOf("1/5", "", "20/3", "13/3").mapIndexed { i, b -> Person("$i.md", b, People.next(b, today), "", emptyList()) }
        assertEquals(listOf("2", "0", "3"), People.soon(all).map { it.name })
    }
}
