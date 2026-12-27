// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import android.content.Context
import android.content.res.Configuration
import java.util.Locale

/**
 * What the app's settings, its widget and its notifications say, in Portuguese. They are written in English in the code:
 * a sync's result is also kept, and read by the PC, in English. It is put in Portuguese only to be shown.
 */
object Portuguese {
    private val WORDS = mapOf(
        // The settings.
        "Settings" to "Definições", "Back to the notebook" to "Voltar ao caderno",
        "Health and sync" to "Saúde e sincronização", "Last sync" to "Última sincronização",
        "Sync now" to "Sincronizar agora", "Syncing…" to "A sincronizar…", "Open Home" to "Abrir a Home",
        "From the PC" to "Do PC", "Connection" to "Ligação", "Vault folder" to "Pasta do vault", "Not chosen" to "Por escolher",
        "Background sync" to "Em segundo plano", "Every 3 hours" to "De 3 em 3 horas", "When the app opens" to "Ao abrir a app",
        "Needs permission" to "Falta a permissão", "Off" to "Desligada", "Granted" to "Permitido", "Not granted" to "Por permitir",
        "Not available" to "Não disponível",
        "Health Connect access" to "Acesso ao Health Connect",
        "What the habits and the cycle on the PC read. Change them in Health Connect." to "O que os hábitos e o ciclo no PC leem. Muda-se no Health Connect.",
        "Allow the missing ones" to "Permitir os que faltam", "Open Health Connect" to "Abrir o Health Connect",
        "Allowed" to "Permitido", "Not allowed" to "Por permitir", "Not on this phone" to "Este telemóvel não tem",
        "Reading in the background" to "Leitura em segundo plano",
        "Widget look" to "Aspeto do widget", "Notifications" to "Notificações", "About" to "Sobre a app", "Help and permissions" to "Ajuda e permissões",
        "Remind me to send files to the PC" to "Lembrar-me de enviar os ficheiros para o PC",
        "After a background sync that changed them: a notification that opens Obsidian to send them. Not while the widget is on the home screen: its status line says it." to
            "Depois de uma sincronização em segundo plano que os mudou: uma notificação que abre o Obsidian para os enviar. Com o widget no ecrã principal não aparece: a linha de estado dele já o diz.",
        "Notifications from the PC" to "Notificações do PC",
        "When this week's review is ready, or the PC says this phone's files haven't reached it (that one not while the widget is on the home screen: its status line says it)." to
            "Quando a revisão desta semana está pronta, ou quando o PC diz que os ficheiros deste telemóvel não lhe chegaram (este não, com o widget no ecrã principal: a linha de estado dele já o diz).",
        "Notifications are off for NotesBook: allow them in Android's settings to get them." to "As notificações do NotesBook estão desligadas: permite-as nas definições do Android para as receberes.",
        "Notifications are off for NotesBook: allow them in Android's settings to get the reminder." to "As notificações do NotesBook estão desligadas: permite-as nas definições do Android para receberes o lembrete.",
        "Health Connect is not available on this phone." to "O Health Connect não está disponível neste telemóvel.",
        "Obsidian isn't installed on this phone." to "O Obsidian não está instalado neste telemóvel.",
        "No Home note found in the vault: opening the vault." to "O vault não tem a nota Home: abre-se só o vault.",
        "Tip: install the Advanced URI plugin in Obsidian on this phone, so Open Home also sends this app's files to the PC." to
            "Dica: instala o plugin Advanced URI no Obsidian deste telemóvel, para que Abrir a Home também envie os ficheiros da app para o PC.",
        "Choose the vault folder, under Connection" to "Escolhe a pasta do vault, em Ligação",
        "Allow Health Connect, under Connection" to "Permite o Health Connect, em Ligação",
        "Internal storage" to "Armazenamento interno",
        // The last sync.
        "Never" to "Nunca", "Just now" to "Agora mesmo",
        "synced" to "sincronizado", "late" to "atrasado", "never synced" to "nunca sincronizou", "failed" to "falhou", "syncing" to "a sincronizar",
        "Tap Sync now to bring your health data into the vault." to "Toca em Sincronizar agora para trazeres os dados de saúde para o vault.",
        "steps today" to "passos hoje", "no steps today" to "sem passos hoje",
        "Nothing changed." to "Nada mudou.", "Nothing read." to "Nada foi lido.", "No health data in use." to "Nenhum dado de saúde em uso.",
        "choose the vault folder first." to "escolhe primeiro a pasta do vault.",
        // The data.
        "Steps" to "Passos", "Exercise" to "Exercício", "Sleep" to "Sono", "Hydration" to "Água", "Weight" to "Peso",
        "Resting heart rate" to "Batimento em repouso", "Distance" to "Distância", "Active calories" to "Calorias ativas",
        "Mindfulness" to "Meditação", "Heart rate variability" to "Variabilidade do batimento", "Body fat" to "Gordura corporal",
        "Floors climbed" to "Andares subidos", "Period" to "Período", "Period (cycle)" to "Período (ciclo)",
        // The widget.
        "Nothing synced yet" to "Ainda nada sincronizado", "Not synced" to "Por sincronizar", "On the PC" to "No PC",
        "Your data is on the PC" to "Os teus dados estão no PC", "On its way" to "A caminho", "On its way to the PC" to "A caminho do PC",
        "Not on the PC" to "Por enviar", "All on the PC · nothing to do" to "Tudo no PC · nada a fazer",
        "Nothing needs attention on the PC." to "Nada precisa de atenção no PC.", "synced, nothing to do" to "sincronizado, nada a fazer",
        "New note in the inbox" to "Nota nova na inbox", "Open Home in Obsidian" to "Abrir a Home no Obsidian",
        "Open the app and sync" to "Abrir a app e sincronizar", "1 thing needs attention on the PC" to "1 coisa precisa de atenção no PC",
        "Background" to "Fundo", "Cards (when it's tall)" to "Cartões (quando é alto)", "Reset" to "Repor", "Done" to "Pronto",
        "0% is fully see-through: only the text and the buttons show over the wallpaper." to "Com 0% é todo transparente: só o texto e os botões aparecem sobre a imagem de fundo.",
        // The notifications.
        "Send files to the PC" to "Enviar ficheiros para o PC",
        "After a background sync that changed the app's files: tap to open Obsidian and send them." to "Depois de uma sincronização em segundo plano que mudou os ficheiros da app: toca para abrires o Obsidian e os enviares.",
        "New health data for the PC" to "Dados de saúde novos para o PC",
        "Tap to open Obsidian and send it." to "Toca para abrires o Obsidian e os enviares.",
        "Tap to open Obsidian, then sync the vault there." to "Toca para abrires o Obsidian, e sincroniza lá o vault.",
        "When the PC says the phone's files haven't reached it, or that this week's review is ready." to "Quando o PC diz que os ficheiros do telemóvel não lhe chegaram, ou que a revisão desta semana está pronta.",
        "Weekly review" to "Revisão semanal", "NotesBook on the PC" to "NotesBook no PC",
        "Choose the vault in NotesBook first." to "Escolhe primeiro o vault no NotesBook.",
        // The vault's folder.
        "The chosen folder can't be opened. Choose the vault folder again." to "Não dá para abrir a pasta escolhida. Escolhe outra vez a pasta do vault.",
        "The chosen folder has no NotesBook.json: choose the vault itself." to "A pasta escolhida não tem o NotesBook.json: escolhe a do próprio vault.",
        "The vault can't be used." to "Não dá para usar o vault.", "The PC's NotesBook doesn't do this yet." to "O NotesBook do PC ainda não faz isto.",
    )

    private val MONTHS = mapOf("Feb" to "fev", "Apr" to "abr", "May" to "mai", "Aug" to "ago", "Sep" to "set", "Oct" to "out", "Dec" to "dez")
    private fun day(s: String) = when (s) {
        "Today" -> "Hoje"
        "Yesterday" -> "Ontem"
        else -> s.split(" ").let { (d, m) -> "$d ${MONTHS[m] ?: m.lowercase()}" }
    }
    private fun kind(s: String) = WORDS[s.replaceFirstChar(Char::uppercase)]?.lowercase() ?: s
    private fun count(n: String, one: String, more: String) = "$n ${if (n == "1") one else more}"

    /** What can hold more than one sentence: told before the text is taken apart. */
    private val WHOLE = shapes(
        "OK: (.+)" to { g -> of(g[1]) },
        "Failed: (.+)" to { g -> "Falhou: ${of(g[1])}" },
        "⚠ (.+)" to { g -> "⚠ ${of(g[1])}" },
        "(\\S+) in the vault can't be read: (.+)\\. The NotesBook service on the PC rewrites it on its next refresh\\." to
            { g -> "Não dá para ler o ${g[1]} do vault: ${g[2]}. O NotesBook no PC volta a escrevê-lo na próxima atualização." },
        "The vault has no (\\S+) yet and no folder (.+)\\. Start the NotesBook service on the PC, let the vault sync to the phone, and try again\\." to
            { g -> "O vault ainda não tem o ${g[1]} nem a pasta ${g[2]}. Abre o NotesBook no PC, deixa o vault sincronizar para o telemóvel e tenta outra vez." },
        "The vault has no folder (.+): create it, or change the phone folder under Vault structure in NotesBook's settings on the PC\\." to
            { g -> "O vault não tem a pasta ${g[1]}: cria-a, ou muda a pasta do telemóvel em Pastas e notas, nas definições do NotesBook no PC." },
    )

    private val SHAPES = shapes(
        "(Today|Yesterday|\\d+ [A-Z][a-z]{2}) at (\\d\\d:\\d\\d)" to { g -> "${day(g[1])} às ${g[2]}" },
        "(\\d+) (min|h) ago" to { g -> "há ${g[1]} ${g[2]}" },
        "(\\d+) days? ago" to { g -> "há ${count(g[1], "dia", "dias")}" },
        "Last synced (.+) · tap (.+) to sync" to { g -> "Sincronizou ${of(g[1])} · toca em ${of(g[2])}" + if (g[2] == "Sync now") "" else " para sincronizar" },
        "Not on the PC yet · tap (.+) to send it" to { g -> "Ainda não está no PC · toca em ${of(g[1])} para enviar" },
        "Background (\\d+)% · cards (\\d+)%" to { g -> "Fundo ${g[1]}% · cartões ${g[2]}%" },
        "(\\d+) things need attention on the PC" to { g -> "${g[1]} coisas precisam de atenção no PC" },
        "(\\d+) more on the PC: open the app" to { g -> "Mais ${g[1]} no PC: abre a app" },
        "workouts in (\\d+) days" to { g -> "treinos em ${count(g[1], "dia", "dias")}" },
        "days with (.+)" to { g -> "dias com ${kind(g[1])}" },
        "(\\d+) workouts in (\\d+) days" to { g -> "${count(g[1], "treino", "treinos")} em ${count(g[2], "dia", "dias")}" },
        "(\\d+) steps today" to { g -> "${count(g[1], "passo", "passos")} hoje" },
        "([A-Za-z() ]+) on (\\d+) of (\\d+) days" to { g -> "${kind(g[1])} em ${g[2]} de ${count(g[3], "dia", "dias")}" },
        "Updated (.+)\\." to { g -> "Atualizado: ${g[1]}." },
        "Not allowed, so not read: (.+)\\." to { g -> "Por permitir, por isso não lidos: ${g[1].split(", ").joinToString { kind(it) }}." },
        "(\\S+) in the vault can't be opened\\." to { g -> "Não dá para abrir o ${g[1]} do vault." },
        "The vault has no folder (.+)\\." to { g -> "O vault não tem a pasta ${g[1]}." },
        "Could not create (.+?)( \\(the folder named it .+\\))?\\." to { g -> "Não deu para criar ${g[1]}." },
        "Could not open (.+) for writing\\." to { g -> "Não deu para escrever em ${g[1]}." },
    )

    private fun shapes(vararg all: Pair<String, (List<String>) -> String>) = all.map { (shape, to) -> Regex(shape, RegexOption.DOT_MATCHES_ALL) to to }
    private fun List<Pair<Regex, (List<String>) -> String>>.say(s: String): String? =
        firstNotNullOfOrNull { (shape, to) -> shape.matchEntire(s)?.let { to(it.groupValues) } }

    /** Those words in Portuguese; as they came when they aren't the app's own, such as what the PC says. */
    fun of(english: String): String {
        (WORDS[english] ?: WHOLE.say(english))?.let { return it }
        // A sync's result: a sentence after another, the first with a part for each kind of data.
        val sentences = english.split(Regex("(?<=\\.) "))
        if (sentences.size > 1) return sentences.joinToString(" ", transform = ::of)
        SHAPES.say(english)?.let { return it }
        if (!english.endsWith(".")) return english
        val parts = english.dropLast(1).split(", ").map { it.replaceFirstChar(Char::lowercase) }.map { WORDS[it] ?: SHAPES.say(it) ?: return english }
        return parts.joinToString(", ").replaceFirstChar(Char::uppercase) + "."
    }

    /** A number with its thousands apart, as Portuguese writes them. */
    fun number(english: String): String = english.replace(Regex("(?<=\\d),(?=\\d{3})"), "\u00A0")
}

private val Prefs.portuguese get() = Words.of(language).locale.language == "pt"

/** The app's own words in the notebook's language. */
fun Prefs.say(english: String): String = if (portuguese) Portuguese.of(english) else english
fun Prefs.number(english: String): String = if (portuguese) Portuguese.number(english) else english

/** The texts of the resources in the notebook's language, which can be other than the phone's. */
fun Prefs.texts(context: Context): Context =
    context.createConfigurationContext(Configuration(context.resources.configuration).apply { setLocale(Locale.forLanguageTag(if (portuguese) "pt" else "en")) })
