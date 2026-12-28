// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health.log

import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import kotlin.math.PI
import kotlin.math.floor
import kotlin.math.sin

/** A kind of note a divider's page makes on the PC, as NotesBook.json says it: src/notebookMakes.ts says what each is. */
data class Make(
    val kind: String, val folder: String, val group: String? = null, val template: String? = null, val templateText: String? = null,
    val dated: Boolean = false, val title: String? = null, val once: Boolean = false,
    val set: Map<String, String> = emptyMap(), val day: List<String> = emptyList(), val need: Map<String, String> = emptyMap(), val fill: Map<String, String> = emptyMap(),
    val moonKey: String? = null, val moonNames: List<String> = emptyList(), val visit: Visit? = null,
) {
    /** The properties an appointment's hour and place go in and, when there is a calendar for them, its name and what keeps a note out of it. */
    data class Visit(val time: String, val place: String, val calendar: String?, val calendarKey: String?, val no: String?) {
        fun values(from: LocalTime?, minutes: Int, where: String, inCalendar: Boolean): Map<String, String> = buildMap {
            if (from != null) put(time, DayNote.yaml("%02d:%02d–%02d:%02d".format(java.util.Locale.ROOT, from.hour, from.minute, from.plusMinutes(minutes.toLong()).hour, from.plusMinutes(minutes.toLong()).minute)
                .let { if (from.plusMinutes(minutes.toLong()) > from) it else it.substringBefore('–') }))
            val its = where.replace(Regex("\\s+"), " ").trim()
            if (its.isNotEmpty()) put(place, DayNote.yaml(its))
            if (!inCalendar && calendarKey != null && no != null) put(calendarKey, no)
        }
    }


    /** The note's text, from its template's; the same the PC would write. */
    fun text(template: String, name: String, date: LocalDate, now: LocalTime, dateFormat: String?, timeFormat: String?): String {
        fun filled(s: String) = NoteText.fill(s, name, date.atTime(now), dateFormat, timeFormat)
        var text = filled(template.replace("\r\n", "\n"))
        fun value(key: String) = DayNote.property(text, key)?.trim()
        val values = linkedMapOf<String, String>()
        for ((k, v) in set) values[k] = filled(v)
        for (k in day) if (value(k) != date.toString()) values[k] = date.toString()
        for ((k, v) in need) if (value(k).isNullOrEmpty()) values[k] = v
        for ((k, v) in fill) if (value(k) == "") values[k] = v
        if (moonKey != null) moonNames.getOrNull(moonOn(date))?.let { values[moonKey] = it }
        if (values.isNotEmpty()) text = DayNote.withProperties(text, values)
        return text
    }

    /** The note's name, its day before it. */
    fun name(title: String, date: LocalDate) = if (dated) "$date $title" else title

    companion object {
        /** How far the moon is ahead of the sun, in degrees, as on the PC (src/notebookSpirit.ts). */
        private fun elongation(date: LocalDate, zone: ZoneId): Double {
            val t = (date.atStartOfDay(zone).toInstant().toEpochMilli() / 86_400_000.0 + 2440587.5 - 2451545) / 36525
            fun sinOf(deg: Double) = sin(deg * PI / 180)
            val d = 297.8501921 + 445267.1114034 * t
            val sun = 357.5291092 + 35999.0502909 * t
            val moon = 134.9633964 + 477198.8675055 * t
            val deg = d + 6.289 * sinOf(moon) - 2.1 * sinOf(sun) + 1.274 * sinOf(2 * d - moon) + 0.658 * sinOf(2 * d) + 0.214 * sinOf(2 * moon) + 0.11 * sinOf(d)
            return ((deg % 360) + 360) % 360
        }

        /** A day's phase, from the new moon (0): new, full and the quarters are only on their own day. */
        fun moonOn(date: LocalDate, zone: ZoneId = ZoneId.systemDefault()): Int {
            val quarter = floor(elongation(date.plusDays(1), zone) / 90).toInt()
            return if (quarter != floor(elongation(date, zone) / 90).toInt()) quarter * 2 else quarter * 2 + 1
        }

        /** Null when it has no kind, or a place a note can't go. */
        fun of(o: Any?, inside: (String) -> Boolean): Make? {
            val m = o as? Map<*, *> ?: return null
            fun says(key: String) = (m[key] as? Map<*, *>).orEmpty().entries.mapNotNull { (k, v) -> if (k is String && v is String) k to v else null }.toMap()
            val moon = m["moon"] as? Map<*, *>
            return Make(
                m["kind"] as? String ?: return null, (m["folder"] as? String)?.takeIf(inside) ?: return null, m["group"] as? String,
                // A template that can't be one of the vault's is kept, to be said when it isn't found.
                m["template"] as? String, m["templateText"] as? String, m["dated"] == true, m["title"] as? String, m["once"] == true,
                says("set"), (m["day"] as? List<*>).orEmpty().filterIsInstance<String>(), says("need"), says("fill"),
                moon?.get("key") as? String, (moon?.get("names") as? List<*>).orEmpty().filterIsInstance<String>(),
                (m["visit"] as? Map<*, *>)?.let { v ->
                    val to = v["calendar"] as? Map<*, *>
                    Visit(v["time"] as? String ?: return@let null, v["place"] as? String ?: return@let null, to?.get("name") as? String, to?.get("key") as? String, to?.get("no") as? String)
                },
            )
        }
    }
}
