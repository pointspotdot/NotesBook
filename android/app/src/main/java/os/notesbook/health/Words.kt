// SPDX-License-Identifier: GPL-3.0-or-later
package os.notesbook.health

import os.notesbook.health.log.FieldKind
import os.notesbook.health.log.Closed
import os.notesbook.health.log.MoveKind
import os.notesbook.health.log.Refusal
import java.util.Locale

/** What the page of the runes and cards says. */
data class SpiritWords(
    val runes: String, val lately: String, val aett: (String) -> String, val cameUp: (Int) -> String, val count: String, val daysDrawn: String, val notDrawn: String,
    val suits: Map<String, String>, val none: Map<String, String>, val keep: (String) -> String,
    val wheel: String, val next: String, val around: String, val addCelebration: String, val sabbat: String, val year: String, val whatDid: String,
    val practices: String, val practiceKind: String, val study: String, val studying: String, val celebrations: String, val whatItIs: String,
)

/** What the page of an association or a job says. */
data class AreaWords(
    val none: String, val inbox: String, val projects: String, val roles: String, val past: Map<String, String>, val changed: (String) -> String, val toDo: (Int) -> String,
    val about: String, val newOne: String, val coming: (Int) -> String, val moreComing: (Int) -> String, val moreNotes: (Int) -> String,
    val fileAll: (Int, String) -> String, val fileAllText: (String) -> String, val filedAll: (Int, String) -> String, val wentBy: String, val all: String,
    val newIn: (String) -> String, val roleMakes: List<String>, val whatToDo: String, val taskAdded: (String) -> String,
)

/** What was watched, read, played, listened to, made or cooked, to add to a day. */
data class SeenWords(val did: Map<String, String>, val finished: String, val rating: String, val noStars: String, val whichProject: String, val whichSystem: String, val newNote: String, val newPlay: String)

/** What the page of everything at a glance says. */
data class HomeWords(
    val home: String, val nothingOn: String, val habitsDone: (Int, Int) -> String, val nextAt: (String) -> String, val noMore: String, val left: (Int) -> String,
    val month: String, val signs: Map<String, String>, val monthMeans: String, val streaks: String, val days: (Int) -> String, val weeks: (Int) -> String, val best: (String) -> String, val noStreak: String,
    val before: String, val noneBefore: String, val noDay: String, val openToday: String,
)

/** What is said of a note's other name or place, which the PC gives it. */
data class MoveWords(
    val more: String, val rename: String, val renameText: String, val move: String, val moveTo: (String) -> String, val whichFolder: String, val noFolder: String, val only: String,
    val archive: String, val archiveAsk: (String) -> String, val archiveText: String, val back: String, val backAsk: (String) -> String, val backText: (String) -> String,
    val waits: Map<MoveKind, (String) -> String>, val waitsMore: String, val notAnyMore: String, val arriving: String, val stayed: (String) -> String, val fine: String,
    val delete: String, val deleteAsk: (String) -> String, val deleteText: String, val deleteLinks: (Int) -> String, val deleted: (String) -> String, val undo: String,
)

/** What the search in all the notes says. */
data class FindWords(val find: String, val clear: String, val hint: String, val found: (Int) -> String, val first: (Int) -> String, val none: (String) -> String)

/** What a new appointment asks. */
data class VisitWords(val hour: String, val allDay: String, val howLong: String, val place: String, val inCalendar: (String) -> String) {
    val minutes: (Int) -> String = { n -> if (n < 60) "$n min" else if (n % 60 == 0) "${n / 60} h" else "${n / 60} h ${n % 60}" }

    companion object {
        val EN = VisitWords("Hour", "all day", "How long", "Where (optional)", { "Add to the calendar $it" })
        val PT = VisitWords("Hora", "o dia todo", "Duração", "Local (opcional)", { "Pôr no calendário $it" })
    }
}

/** What a shelf's tabs say, and the search beside them. */
data class TabWords(val recent: String, val lastDays: String, val yesterday: String, val finished: (String) -> String, val find: String, val findIn: (String) -> String, val none: String, val tab: String) {
    companion object {
        val EN = TabWords("Recent", "Last 7 days", "Yesterday", { "Finished · $it" }, "Search all titles", { "Search in $it" }, "Nothing in the last 7 days. Every title is in the other tabs.", "tab")
        val PT = TabWords("Recentes", "Últimos 7 dias", "Ontem", { "Terminado · $it" }, "Procurar em todos", { "Procurar em $it" }, "Nada nos últimos 7 dias. Os títulos todos estão nas outras tabs.", "tab")
    }
}

/** What is asked to start a project from a pattern. */
data class StartWords(val start: String, val craft: String, val forWhom: String, val from: (String) -> String)

/** What is said while a note is written or a habit is tapped. */
data class PenWords(val contents: String, val time: String, val byList: String, val title: String, val bold: String, val italic: String, val list: String, val boxes: String)

/** Changing a task: its words and its day. */
data class TaskWords(val change: (String) -> String, val title: String, val noDay: String, val repeats: String, val inNote: (String) -> String, val moved: (String) -> String, val dayless: String,
    /** A day before today, by how many. */ val ago: (Long) -> String, val tomorrow: String, val nextWeek: String, val otherDay: String, val again: String, val doneOf: (Int, Int) -> String, val inLinear: (String) -> String,
    val delete: String, val deleteAsk: String, val deleteText: String, val deleted: (String) -> String)

/** What files a note of the inbox. */
data class InboxWords(val fileIn: String, val file: (String) -> String, val filed: (String) -> String)

/** Who the tasks and the events are with. */
data class WhoWords(val once: String, val fromEvents: String, val toDo: String, val next: String, val and: (String) -> String, /** Of an event, to change it. */ val change: (String) -> String)

/** What is said of a note's links to others. */
data class LinkWords(val linked: String, val here: String, val none: (String) -> String)

/** What the bar below, the habits' page and the ways to show a page say. */
data class ViewWords(
    val more: String, val history: String, val meaning: String, val thisYear: (Int) -> String, val noHabits: String,
    val cards: String, val list: String, /** A day off, for every habit. */ val rest: String,
)

/** The fields at the top of a note. */
data class FieldWords(val all: String, val fill: (String) -> String, val yes: String, val no: String,
    val add: String, val new: String, val other: String, val name: String, val kind: String, val kinds: Map<FieldKind, String>, val nameIs: String, val filter: FilterWords,
    /** The fields every project has, by their property. */ val project: Map<String, String>, val noType: String)

/** What is said above a list, to find its notes by their fields. */
data class FilterWords(val any: String, val latest: String, val shelf: String, val byName: String, val by: (String, Boolean) -> String, val order: String, val stars: (Int) -> String, val more: String, val none: String)

/** What is said of the photos and files in the notes. */
data class FileWords(
    val add: String, val addFile: String, val chooseFile: String, val saving: String, val saved: String, val notSaved: String,
    val gone: String, val noApp: String, val noImage: (String) -> String, val runs: String, val image: String,
)

/** What the sheets of short notes say. */
data class SheetWords(val empty: String, val look: String, val none: (String) -> String, val locked: String)

/** The recipes, and the view to cook from. */
data class RecipeWords(
    val new: String, val said: String, val how: String, val there: (String) -> String, val sent: String, val keepIn: (String) -> String, val coming: (String) -> String, val empty: String,
    val cook: String, val toNote: String, val takes: String, val ingredients: String, val steps: String, val serves: String, val howMuch: String, val fewer: String, val more: String, val amountsOnly: String,
    val tick: String, val send: (Int) -> String, val whichList: String, val noLists: String, val sentTo: (Int, Int, String) -> String, val nothing: String, val opens: (String) -> String,
    val cookedThis: String, val cookedToday: String, val daysCooked: String, val which: String, val newOne: String,
) {
    companion object {
        val EN = RecipeWords(
            "New recipe", "Paste a link, or write its name", "The PC reads a link and makes the note, when it's on. A name starts the note here.", { "You already have this one: $it." },
            "Sent. The PC makes the recipe the next time it's on and the vault syncs.", { "Save to $it" }, { "On its way: $it. The PC makes the recipe, and it shows here once the vault syncs." }, "No recipes here yet: tap ＋ to add one, from a link or by its name.",
            "Cook", "The recipe's note", "Takes", "Ingredients", "Steps", "For how many", "How much", "One fewer", "One more", "Only this list changes. The note, and any amounts written in the steps, stay as they are.",
            "Tick what you already have.", { if (it == 0) "Nothing is missing" else if (it == 1) "Add the missing one to the shopping" else "Add the $it missing to the shopping" }, "Which list",
            "With a Google Tasks list synced, what is missing can go there, for the shopping.",
            { n, there, list -> listOf(if (n > 0) "$n added to $list. The PC sends ${if (n == 1) "it" else "them"} to Google." else "", if (there > 0) "$there ${if (there == 1) "was" else "were"} already there." else "").filter(String::isNotEmpty).joinToString(" ") },
            "This note has no ingredients or steps yet: they go under the headings Ingredients and Steps.", { "Open the recipe at $it" },
            "I cooked this", "Added to today.", "Days cooked", "Which recipe", "A name without a recipe starts a new one, for you to fill in.",
        )
        val PT = RecipeWords(
            "Nova receita", "Cola um link, ou escreve o nome", "O PC lê o link e cria a nota, quando estiver ligado. Com um nome, a nota começa aqui.", { "Já tens esta: $it." },
            "Enviado. O PC cria a receita da próxima vez que estiver ligado e o vault sincronizar.", { "Guardar em $it" }, { "A caminho: $it. O PC cria a receita, e ela aparece aqui quando o vault sincronizar." }, "Ainda não há receitas aqui: toca em ＋ para juntar uma, com um link ou pelo nome.",
            "Cozinhar", "A nota da receita", "Demora", "Ingredientes", "Passos", "Para quantas pessoas", "Quantidade", "Menos uma", "Mais uma", "Só muda esta lista. A nota, e as quantidades escritas nos passos, ficam como estão.",
            "Assinala o que já tens.", { if (it == 0) "Não falta nada" else if (it == 1) "Juntar o que falta às compras" else "Juntar os $it que faltam às compras" }, "Que lista",
            "Com uma lista do Google Tasks sincronizada, o que falta pode ir para lá, para as compras.",
            { n, there, list -> listOf(if (n > 0) "$n ${if (n == 1) "acrescentado" else "acrescentados"} a $list. O PC envia-${if (n == 1) "o" else "os"} para o Google." else "", if (there > 0) "$there já lá ${if (there == 1) "estava" else "estavam"}." else "").filter(String::isNotEmpty).joinToString(" ") },
            "Esta nota ainda não tem ingredientes nem passos: vão por baixo dos títulos Ingredientes e Passos.", { "Abrir a receita em $it" },
            "Cozinhei isto", "Acrescentado a hoje.", "Dias em que foi cozinhada", "Que receita", "Um nome sem receita começa uma nova, para preencheres.",
        )
    }
}

/** What the page of the deleted notes says. */
data class TrashWords(
    val trash: String, val text: String, val empty: String, val read: String, val back: String, val backIn: String, val close: String,
    val was: (String, String) -> String, val unknown: String, val isBack: (String, String) -> String, val blank: String,
) {
    companion object {
        val EN = TrashWords(
            "Trash", "The notes deleted here, on the PC or in Obsidian, when its deleted files go to the vault's trash. NotesBook never empties it.", "There are no notes in the trash.",
            "Read", "Put back", "Put back in…", "Close", { where, day -> "Was in $where · deleted $day" }, "Not deleted by NotesBook: choose where it goes.", { name, where -> "$name is back in $where." }, "This note is empty.",
        )
        val PT = TrashWords(
            "Lixo", "As notas eliminadas aqui, no PC ou no Obsidian, se os ficheiros apagados dele forem para o lixo do vault. O NotesBook nunca o esvazia.", "Não há notas no lixo.",
            "Ler", "Repor", "Repor em…", "Fechar", { where, day -> "Estava em $where · eliminada a $day" }, "Não foi eliminada pelo NotesBook: escolhe para onde vai.", { name, where -> "$name está de volta a $where." }, "Esta nota está vazia.",
        )
    }
}

/** The help, and what opens it. */
data class HelpWords(val help: String, val hint: String, val none: (String) -> String, val here: String, val permissions: String) {
    companion object {
        val EN = HelpWords("Help", "Search the help", { "Nothing in the help with “$it”." }, "How this works", "What the app asks for, and why")
        val PT = HelpWords("Ajuda", "Procurar na ajuda", { "Nada na ajuda com “$it”." }, "Como funciona", "O que a app pede, e para quê")
    }
}

/** Linear's issues: their page, what changes in them and making one. */
data class IssueWords(
    val new: String, val what: String, val who: String, val mine: String, val team: String, val said: String, val sent: String,
    val coming: String, val none: String, val noState: String, val state: String, val priority: String, val due: String, val person: String, val personHint: String,
    val priorities: Map<String, String>, val stateOf: (String, String) -> String, val moved: (String, String) -> String,
) {
    companion object {
        val EN = IssueWords(
            "Linear issue", "What is to be done?", "Who does it", "Left empty, it's yours.", "Team", "It's written in today's note, and the PC makes it in Linear once the vault has synced.", "Written in today's note. The PC makes it in Linear once the vault has synced.",
            "On their way to Linear", "No issues here yet. The PC brings them from Linear.", "No state", "State", "Priority", "Due", "Person", "A name, as Linear has it",
            mapOf("" to "No priority", "Urgent" to "Urgent", "High" to "High", "Medium" to "Medium", "Low" to "Low"), { title, state -> "State of $title: $state" }, { issue, now -> "$issue: $now. The PC tells Linear once the vault has synced." },
        )
        val PT = IssueWords(
            "Issue do Linear", "O que há para fazer?", "Quem a faz", "Se ficar vazio, é tua.", "Equipa", "Fica escrita na nota de hoje, e o PC cria-a no Linear depois de o vault sincronizar.", "Ficou na nota de hoje. O PC cria-a no Linear depois de o vault sincronizar.",
            "A caminho do Linear", "Ainda não há issues aqui. É o PC que as traz do Linear.", "Sem estado", "Estado", "Prioridade", "Para", "Pessoa", "Um nome, como está no Linear",
            mapOf("" to "Sem prioridade", "Urgent" to "Urgente", "High" to "Alta", "Medium" to "Média", "Low" to "Baixa"), { title, state -> "Estado de $title: $state" }, { issue, now -> "$issue: $now. O PC diz ao Linear depois de o vault sincronizar." },
        )
    }
}

/** The Inbox's page, and a week's review. */
data class WeekWords(
    val file: String, val delete: String, val own: String, val empty: String, val waits: (Int) -> String,
    val number: (Int) -> String, val ready: String, val left: (Int) -> String, val before: String, val after: String,
    val days: String, val clear: String, val allClear: String, val issues: String, val stalled: String, val update: String, val pause: String, val finish: String, val asked: String, val sent: String,
    val of: (Int, Int) -> String, val cards: String, val next: String, val noneNext: String, val mine: String, val all: String, val page: String,
) {
    companion object {
        val EN = WeekWords(
            "File", "Delete", "Written down", "Nothing waits in the Inbox.", { if (it == 1) "1 note in the Inbox" else "$it notes in the Inbox" },
            { "Week $it" }, "Your week is ready", { if (it == 1) "1 thing to clear" else "$it things to clear" }, "The week before", "The week after",
            "The days", "To clear", "All clear.", "Finished in Linear", "Stalled projects", "What did you do in it?", "Pause", "Finish", "Waiting for the PC, which changes the project.", "Kept in the review. The PC changes the project once it syncs.",
            { n, of -> "$n of $of" }, "Read, watched and made", "Next week", "Nothing planned.", "My notes", "Show everything", "Show the week",
        )
        val PT = WeekWords(
            "Arrumar", "Eliminar", "Apontadas", "Não há nada na Inbox por arrumar.", { if (it == 1) "1 nota na Inbox" else "$it notas na Inbox" },
            { "Semana $it" }, "A tua semana está pronta", { if (it == 1) "1 coisa por arrumar" else "$it coisas por arrumar" }, "A semana anterior", "A semana seguinte",
            "Os dias", "Para arrumar", "Está tudo arrumado.", "Acabadas no Linear", "Projetos parados", "O que fizeste nele?", "Pausar", "Terminar", "À espera do PC, que muda o projeto.", "Ficou na revisão. O PC muda o projeto quando sincronizar.",
            { n, of -> "$n de $of" }, "Li, vi e fiz", "A próxima semana", "Nada marcado.", "As minhas notas", "Mostrar tudo", "Mostrar a semana",
        )
    }
}

/** The health habits, the cycle and the training plan. */
data class CourseWords(
    val habits: String, val counts: (Int, Int) -> String,
    val cycle: String, val addPeriod: String, val hadIt: List<String>, val firstDay: String, val lastDay: String, val none: String, val cycleDay: (Int) -> String, /** With how many days it should last, while it isn't past them. */ val periodDay: (Int, Int?) -> String,
    val next: (String) -> String, val late: (Int) -> String, val lastOnes: String, val about: (Int) -> String, val needTwo: String, val during: String, val others: String, val energyIs: (String) -> String, val sleepIs: (String) -> String, val chooseProperty: String,
    val plan: String, val addWorkout: String, val change: String, val takeOut: String, val takeOutAsk: (String) -> String, val didIt: String, val name: String, val exercises: String, val doneOf: (Int, Int) -> String, val doneOn: (String) -> String, val anyDay: String, val planDays: String, val noExercises: String,
    val nextBlock: String, val nextBlockSays: (String) -> String, val startBlock: String,
    val joinPlan: String = "Join to a workout of the plan…", val joinedTo: String = "Workout of the plan", val notJoined: String = "Not from the plan", val joinRecord: (String) -> String = { "Join to $it" },
    val phoneHasNone: String = "Nothing about it in Health Connect. Samsung Health doesn’t share the period there: write its days here instead.",
    val daysLong: (Int) -> String = { "$it ${if (it == 1) "day" else "days"}" }, val forAbout: (Int) -> String = { "for about $it ${if (it == 1) "day" else "days"}" },
    val usual: (Int, String) -> String = { n, day -> "Yours usually last about $n ${if (n == 1) "day" else "days"}: until around $day." }, val changePeriod: (String) -> String = { "Change the period of $it" },
    val planHour: String = "Hour (optional): 18:30–19:30",
) {
    companion object {
        val EN = CourseWords(
            "Health habits", { n, month -> "$n of 7 · $month this month" },
            "Cycle", "+ Period", listOf("I had my period", "Take these days out"), "First day", "Last day", "No period written down yet.", { "Day $it of the cycle" }, { n, of -> "Day $n${of?.let { " of about $it" }.orEmpty()} of the period" },
            { "next period around $it" }, { "$it ${if (it == 1) "day" else "days"} late" }, "The last ones", { "cycles of about $it days" }, "The next one is worked out from two periods on.", "During the period", "On the other days", { "workout energy $it" }, { "sleep $it" }, "To write it here, choose the property for the period on the PC, in Folders and notes.",
            "Training plan", "+ Workout", "Change", "Take out", { "Take $it out of the plan? What is in the training log stays." }, "I did this workout", "Name of the workout", "One exercise on each line, like: Squats · 3 × 10 · 20 kg", { n, of -> "$n of $of done this week" }, { "done on $it" }, "Any day", "Days of the week", "No exercises written yet.",
            "Start the next block", { "“$it” becomes the current plan. The workouts you have now go under “Before”, in the same note." }, "Start it",
        )
        val PT = CourseWords(
            "Hábitos de saúde", { n, month -> "$n de 7 · $month este mês" },
            "Ciclo", "+ Período", listOf("Tive o período", "Tirar estes dias"), "Primeiro dia", "Último dia", "Ainda não há nenhum período registado.", { "Dia $it do ciclo" }, { n, of -> "Dia $n${of?.let { " de cerca de $it" }.orEmpty()} do período" },
            { "próximo período por volta de $it" }, { "$it ${if (it == 1) "dia" else "dias"} de atraso" }, "Os últimos", { "ciclos de cerca de $it dias" }, "O próximo calcula-se a partir de dois períodos.", "Durante o período", "Nos outros dias", { "energia nos treinos $it" }, { "sono $it" }, "Para registar aqui, escolhe a propriedade do período no PC, em Pastas e notas.",
            "Plano de treinos", "+ Treino", "Mudar", "Tirar", { "Tirar $it do plano? O que está no registo de treinos fica." }, "Fiz este treino", "Nome do treino", "Um exercício em cada linha, como: Agachamento · 3 × 10 · 20 kg", { n, of -> "$n de $of ${if (n == 1) "feito" else "feitos"} esta semana" }, { "feito $it" }, "Qualquer dia", "Dias da semana", "Ainda sem exercícios.",
            "Passar ao bloco seguinte", { "“$it” passa a ser o plano atual. Os treinos que tens agora vão para “Anteriores”, na mesma nota." }, "Começar",
            "Unir a um treino do plano…", "Treino do plano", "Não é do plano", { "Unir a $it" },
            "Não há nada sobre ele no Health Connect. O Samsung Health não partilha o período: regista os dias aqui.",
            { "$it ${if (it == 1) "dia" else "dias"}" }, { "durante cerca de $it ${if (it == 1) "dia" else "dias"}" },
            { n, day -> "Costuma durar cerca de $n ${if (n == 1) "dia" else "dias"}: até por volta de $day." }, { "Mudar o período de $it" },
            "Hora (opcional): 18:30–19:30",
        )
    }
}

/** What the notebook's screens say, in its language on the PC; before the vault is read, the phone's. */
data class Words(
    val locale: Locale, val today: String, val dividers: String, val refresh: String, val settings: String, val openObsidian: String, val habits: String, val agenda: String, val allDay: List<String>,
    val nothingToday: String, val tasks: String, val noTasks: String, val since: String, val media: String, val with: String, val page: String, val writeHere: String,
    val agendaWaits: String, val add: String, val quickNote: String, val task: String, val mediaAdd: String, val withAdd: String,
    val kinds: Map<String, String>, val save: String, val cancel: String, val list: String, val whatTask: String, val whatMedia: String, val who: String,
    val filledByPc: String, val done: String, val notDone: String, val target: String,
    val chooseVault: String, val chooseVaultButton: String, val updatePc: String, val noNote: String, val noNoteGit: String, val cantRead: String, val noLists: String, val noObsidian: String,
    val captureTitle: String, val captureName: String, val captureText: String, val captureHint: String, val captureSave: String, val captureSaved: String, val notSaved: String,
    val refused: Map<Refusal, String>, val gone: String,
    val loose: String, val onlyRead: String, val onPc: Map<String, String>, val showAll: String, val empty: String, val emptyNote: String, val back: String,
    val gmAsk: String, val gmOpen: String,
    val write: String, val keepWriting: String, val discard: String, val leaveAsk: String, val bothChanged: String, val yours: String, val inNote: String, val keepBoth: String,
    val takenOut: String, val joined: String, val draftBack: String, val newNote: String, val noteName: String, val fromTemplate: String, val plainNote: String, val noTemplate: String,
    val makes: Map<String, String>, val emptyNew: String, val day: String, val nameTaken: String,
    val closed: Map<Closed, String>, val oddNote: String, val unfolded: String, val folded: String,
    val shelves: Map<String, String>, val titles: Map<String, String>, val stars: (Int) -> String, val otherNotes: String,
    val birthdays: String, val inDays: (Long) -> String, val turns: (Int) -> String, val lastTogether: String, val together: String, val speaksOf: String, val noPeople: String, val reading: String,
    val takeOut: (String) -> String, val personFacts: String, val birthdayField: String, val howMet: String, val goals: String,
    val taskGroups: Map<String, String>, val allLists: String, val older: (Int) -> String, val notSent: String, val oldTasks: String, val noTasksHere: String, val dueOn: String,
    val noNoteYet: String, val makeDay: String, val thisMonth: String, val monthBefore: String, val monthAfter: String, val written: String, val dotMeans: String,
    val states: Map<String, String>, val waiting: String, val nothingOn: String, val row: String, val rowBack: String, val rowOn: String, val remember: String, val rememberWhat: String,
    val openPattern: String, val patterns: String, val forWhom: (String) -> String, val finishedOn: (String) -> String, val daysOn: (Int) -> String, val finishedOnes: String, val addPhoto: String, val takePhoto: String, val choosePhoto: String, val savingPhoto: String, val photoSaved: String, val photoNotSaved: String, val tryAgain: String, val noCamera: String, val addUpdate: String, val whatDone: String, val leftOff: String, val tasksDone: (Int, Int) -> String, val still: (Long) -> String, val noProjects: String,
    val lastWeek: String, val steps: String, val sleep: String, val workouts: String, val aWorkout: String, val monthLegend: String, val period: String, val openDay: String, val notRecorded: String, val noneRecorded: String, val meanOf: (String, Int) -> String,
    val workoutsCount: (Int) -> String, val noWorkouts: String, val energy: String, val howItWent: String, val noLog: String,
    val monthNotes: (String) -> String, val howFelt: String, val medication: String, val addChange: String, val whatChanged: String, val medChanges: List<String>, val medicine: String, val medMore: String, val nothingWritten: String,
    val appointments: String, val addAppointment: String, val specialty: String, val noAppointments: String, val toAsk: String, val nextSteps: String, val pastOnes: String, val openIt: String, val unsaved: String, val nowSays: String, val lastUpdate: String, val status: String,
    val nextGames: String, val noNextGames: String, val toFile: String, val lastUsed: String, val aboutSystem: (String) -> String, val gameBooks: String, val characters: String, val forGm: String,
    val cancelled: String, val notLeft: String, val lastSession: String, val sessionsBefore: String, val noStatus: String, val oracle: String, val openOracle: String, val changeOracle: String,
    val newGame: String, val gameName: String, val solo: String, val campaign: String, val simpleOracle: String, val noOracle: String,
    val spirit: SpiritWords,
    val area: AreaWords, val sheets: SheetWords, val seen: SeenWords, val home: HomeWords, val moves: MoveWords, val files: FileWords, val start: StartWords, val find: FindWords, val pen: PenWords, val link: LinkWords, val whoWith: WhoWords, val inbox: InboxWords, val taskPen: TaskWords, val view: ViewWords, val fields: FieldWords,
) {
    val course get() = if (this === PT) CourseWords.PT else CourseWords.EN
    val week get() = if (this === PT) WeekWords.PT else WeekWords.EN
    val issue get() = if (this === PT) IssueWords.PT else IssueWords.EN
    val tabs get() = if (this === PT) TabWords.PT else TabWords.EN
    val visits get() = if (this === PT) VisitWords.PT else VisitWords.EN
    val trash get() = if (this === PT) TrashWords.PT else TrashWords.EN
    val help get() = if (this === PT) HelpWords.PT else HelpWords.EN
    val recipe get() = if (this === PT) RecipeWords.PT else RecipeWords.EN

    companion object {
        fun of(language: String?): Words = if ((language ?: Locale.getDefault().language) == "pt") PT else EN

        val EN = Words(
            Locale.ENGLISH, "Today", "Sections", "Refresh", "Settings", "Open in Obsidian", "Habits", "Agenda", listOf("all day", "dia todo"),
            "Nothing on the agenda.", "Tasks", "No tasks for today.", "since", "Read, watched, played, listened, made, cooked", "With", "Notes", "Write something about the day…",
            "The PC hasn't written today's agenda yet.", "Add", "Quick note", "Task", "Something I read, watched, played, heard, made or cooked", "Someone I was with",
            mapOf("reading" to "Read", "watching" to "Watched", "playing" to "Played", "listening" to "Listened to", "making" to "Made", "cooking" to "Cooked"),
            "Save", "Cancel", "List", "What is there to do?", "Title", "Name",
            "The PC fills this one in.", "done", "not done", "goal",
            "Choose the folder of your vault, the one Obsidian opens on this phone.", "Choose the vault",
            "NotesBook on the PC is older than this app, or hasn't refreshed since you updated it. Once it has, and the vault has synced, your day is here.",
            "Today's note isn't in the vault on this phone yet, and it can't be made here. The PC makes it, or Obsidian does when you open today's note.",
            "Today's note isn't in the vault on this phone yet. The PC may have made it already: bring in its changes with Git first, so that there aren't two.",
            "The vault can't be read", "There are no synced task lists yet: choose them in NotesBook on the PC.", "Obsidian isn't installed on this phone.",
            "New note in the inbox", "Title (optional)", "Text", "It goes to the PC with the app's other files, and becomes a note in the inbox there.", "Save to the inbox",
            "Saved. It reaches the PC's inbox with the next sync.", "Not saved",
            mapOf(
                Refusal.NOT_BY_HAND to "The PC fills this one in.", Refusal.MOVING to "This note is waiting for the PC to change its name or place. Open it to cancel that.", Refusal.NOT_A_NUMBER to "This has to be a number.",
                Refusal.NO_PROPERTIES to "Today's note has no properties to write this in.", Refusal.TASK_CHANGED to "The agenda has just changed. Look at it again.", Refusal.TASK_REPEATS to "This task repeats: it is deleted in Google Tasks.",
                Refusal.NO_MARKERS to "This list's note has lost its markers. The vault check, on the PC, can put them back.",
                Refusal.ISSUE_SIGNS to "An issue can't have 📅, #linear or #gtask in its words, or begin with a link to Linear.",
                Refusal.TASK_SIGNS to "A task can't have 📅, 🔁 or #gtask in its text.", Refusal.EMPTY to "Write something first.", Refusal.NO_PROJECT to "There is no project in progress with this name.", Refusal.TWO_PROJECTS to "More than one project has this name.",
                Refusal.NO_SYSTEM to "Choose the game it plays.", Refusal.TWO_PLAYS to "More than one actual play has this name. Write it in the day's note, on the PC.",
                Refusal.NO_RECIPE to "This recipe isn't in a section of recipes.", Refusal.TWO_RECIPES to "More than one recipe has this name: say it from the one you cooked, in Cook.", Refusal.HABITS_OWN to "A habit is kept in “cooking” already: give it another property first, on the PC.",
                Refusal.FIELD_THERE to "This note has it already.", Refusal.NOT_LINKED to "This pattern has signs in its name that a link can't have ([ ] | # ^): give it another name first.",
                Refusal.NO_ENDING to "This file has no ending in its name (.docx, .mp3…), and a link needs one.", Refusal.IS_A_NOTE to "This file is a note: copy it to one of the folders of your vault.",
                Refusal.NOTE_CHANGED to "The note has just changed. Look at it again.",
                Refusal.BAD_DAYS to "Choose up to 15 days, none after today.", Refusal.PHONE_DAYS to "Some of these days come from Health Connect. Change them in the app that has your period.",
                Refusal.BAD_HOUR to "Write the hour like 18:30, or 18:30–19:30.", Refusal.HOUR_ALONE to "Choose the days for that hour.", Refusal.LOGGED to "This workout is already in today's log.", Refusal.NO_LOG to "This month's training log isn't here yet: the PC makes it at its next refresh.",
                Refusal.HALF_SECTION to "One of the %% vault-sync %% lines was changed or taken out. NotesBook finds its part of the note by them: put it back as it was, or take the whole part out.",
                Refusal.OLD_TASK to "The PC no longer reads this day's tasks. Tick it in its list.",
                Refusal.LINE_SAYS_MORE to "Take this name out in the day's text: its line says more.", Refusal.NOT_A_BIRTHDAY to "Write the birthday as 17/11 or 17/11/1990.",
                Refusal.KEPT_NAME to "This name is for another kind of folder: choose another one.", Refusal.NOT_A_YEAR to "Write the year with four numbers.",
            ),
            "This note isn't in the vault on this phone.",
            "Loose notes",
            "Tap a note to read it, and the pencil at the top to write in it. To rename, move, archive or delete it, open it and tap ⋯.",
            mapOf(
                "calendar" to "These are the vault's notes, by day: the events of other days are in Google Calendar.", "shelf" to "The covers come from the PC, as this app has no access to the internet: a new one shows here once the PC has refreshed and the vault has synced.",
 
                "issues" to "What you change here reaches Linear once the vault has synced and the PC has refreshed.",
                "tasks" to "What you tick, add or change here reaches Google once the vault has synced and the PC has refreshed.",
                "systems" to "Reading a PDF beside a note is done in the notebook on the PC.",
                "people" to "Who you were with is written in a day: with + in Today.",
            ),
            "Show all", "No notes here on this phone yet.", "This note has nothing written yet.", "Back",
            "This looks like a game master's note, with secrets of the game. Open it?", "Open",
            "Write", "Keep writing", "Discard", "What you wrote isn't saved.", "This changed somewhere else while you were writing. Which one stays?", "Yours", "In the note now", "Keep both",
            "(taken out)", "Saved, together with what changed meanwhile.", "This is what you were writing. It isn't saved yet.", "New note", "Name", "Starts from your template",
            "On the PC, each kind of note here starts from its own template. This one starts empty.", "This template isn't in the vault on this phone.",
            mapOf(
                "events" to "Event", "meetings" to "Meeting", "writing" to "Text", "ideas" to "Idea", "session" to "Session", "character" to "Character", "oneshot" to "One-shot",
                "project" to "Project", "pattern" to "Pattern", "idea" to "Idea", "appointment" to "Appointment", "person" to "Person", "practice" to "Practice", "rune" to "Rune", "card" to "Card", "thing" to "Note", "study" to "Study note",
                "book" to "Book", "film" to "Film", "series" to "Series", "game" to "Game", "ttrpg" to "TTRPG", "liveplay" to "Actual play", "music" to "Music", "podcast" to "Podcast", "other" to "Other",
            ),
            "Another note", "Day", "There's a note with this name already.",
            mapOf(
                Closed.DAY to "NotesBook fills in the days' notes as it goes. The pencil opens the day as in Today, to tick, fill in and write.",
                Closed.LIST to "This list is kept the same as Google's: tick its tasks here, and add new ones with + in Today or in the lists' section.",
                Closed.PHONE to "This app writes this file by itself.",
            ),
            "This note has line ends this app would change, so it's written in Obsidian.", "Open", "Closed",
            mapOf("now" to "Now", "want" to "Want", "done" to "Finished", "dropped" to "Dropped", "none" to "On the shelf"),
            mapOf("book" to "Books", "film" to "Films", "series" to "Series", "game" to "Games", "ttrpg" to "TTRPGs", "liveplay" to "Actual plays", "music" to "Music", "podcast" to "Podcasts", "artist" to "Artists", "other" to "Other"),
            { "$it out of 5" }, "Other notes",
            "Next birthdays", { if (it == 0L) "today" else if (it == 1L) "tomorrow" else "in $it days" }, { "turns $it" }, "Last together", "Days together", "In these notes", "No one here yet.", "Reading the notes…",
            { "Take $it out of this day" }, "Birthday and how you met", "Birthday (17/11 or 17/11/1990)", "How you met", "Goals",
            mapOf("overdue" to "Overdue", "today" to "Today", "next" to "Next", "noDate" to "No date", "old" to "Old ones, still open", "done" to "Done lately"),
            "All lists", { "$it older" }, "goes to Google at the PC's next refresh", "From before today, and no longer in Google's lists.", "No tasks here.", "Day (optional)",
            "no note yet", "Make this day's note", "This month", "The month before", "The month after", "Written this month", "A filled day has a note. The dot: you wrote in it, or it has other notes.",
            mapOf("now" to "In progress", "paused" to "Paused", "finished" to "Finished"), "Waiting", "Nothing on the go.", "Row", "One row back", "One more row", "Remember", "What to remember next time",
            "Open pattern", "Patterns", { "for $it" }, { "finished $it" }, { "worked on $it days" }, "Finished", "+ Photo", "Take a photo", "Choose from the phone", "Saving the photo…", "The photo is in the note.", "The photo wasn't saved", "Try again", "There is no camera app on this phone.", "+ Update", "What did you do?", "Where I left off",
            { done, all -> "$done of $all ${if (all == 1) "task" else "tasks"} done" }, { "$it days without changes" },
            "No projects here yet: a note needs a status in its properties, such as “in progress”.",
            "The last 7 days", "Steps", "Sleep", "Workouts", "Workout", "first the steps, then the sleep", "Period", "Open this day's note", "not recorded", "Nothing recorded.", { mean, n -> "$mean on average, with $n of 7 days recorded" },
            { "$it ${if (it == 1) "workout" else "workouts"}" }, "No workouts this month.", "Energy", "How it went", "This month has no training log, so there is nowhere to write how they went.",
            { "Notes for $it" }, "How I felt", "Medication", "+ Change", "What changed", listOf("Started", "Stopped", "Changed the dose"), "Name of the medication", "Dose, or why (optional)", "Nothing written here yet.",
            "Appointments", "+ Appointment", "Specialty (optional)", "No appointments coming.", "To ask", "Next steps", "Past appointments", "Open the note", "Not saved yet: tap to try again.", "The note now says", "Last update", "Status",
            "Coming up", "No games with a day ahead.", "Played, to file in a system", "Last used", { "About $it" }, "Books", "Characters", "For the GM",
            "cancelled", "Where I left off: nothing written yet.", "Last session", "Earlier sessions", "No status", "Oracle", "Open the oracle", "Change oracle",
            "Game", "The name of the game", "Solo", "Campaign", "A simple oracle (a new note)", "None: it has its own rules",
            SpiritWords(
                "Runes", "Lately", { "$it’s aett" }, { "drawn on $it ${if (it == 1) "day" else "days"}" }, "The number is on how many days each one was drawn.", "Days drawn", "Not drawn yet.",
                mapOf("major" to "Major arcana", "wands" to "Wands", "cups" to "Cups", "swords" to "Swords", "pentacles" to "Pentacles"),
                mapOf("runes" to "No runes yet: each one is a note here.", "other" to "Nothing here yet: each one is a note.", "cards" to "No cards yet: each one is a note here."),
                { "To keep what you draw each day, make a habit of the text type called “$it” on the PC." },
                "Wheel of the year", "Next", "around", "+ Celebration", "Which sabbat", "Year", "What I did", "Practices", "Type (optional)", "Study", "Studying", "Celebrations", "What it is, in a line or two (optional)",
            ),
            AreaWords(
                "Nothing with a day ahead.", "Inbox", "Projects", "Roles", mapOf("events" to "Past events", "meetings" to "Meetings", "writing" to "Writing", "ideas" to "Ideas"),
                { "Changed $it" }, { "$it to do" }, "About", "New", { "$it coming up" }, { "Show $it more" }, { if (it == 1) "1 more note" else "$it more notes" },
                { n, place -> "File $n in $place" }, { "These notes move from the inbox to $it, in the vault:" }, { n, place -> if (n == 1) "1 note filed in $place." else "$n notes filed in $place." }, "What happened and what you wrote", "All",
                { "New in $it" }, listOf("Note", "Task"), "What there is to do", { "Task added to $it" },
            ),
            SheetWords("Nothing written yet.", "Look in these notes", { "No notes with “$it”." }, "Encrypted: NotesBook doesn’t read it. A tap opens it in Obsidian."),
            SeenWords(
                mapOf("film" to "🎬 Watched a film", "series" to "📺 Watched a series", "book" to "📖 Read", "game" to "🎮 Played", "ttrpg" to "🎲 Played a TTRPG", "liveplay" to "🎭 Watched an actual play", "liveplayHeard" to "🎭 Listened to an actual play", "music" to "🎵 Listened to an album", "podcast" to "🎙️ Listened to a podcast", "artist" to "🎤 Listened to an artist", "project" to "🧶 Worked on a project", "recipe" to "🍲 Cooked"),
                "Finished", "Rating", "No stars", "Which project", "Which game", "A title without a note gets one. Its cover comes at the PC's next refresh.", "One without a note gets one, with the others of its game.",
            ),
            HomeWords(
                "Home", "Nothing on the go: what you're reading, watching or making shows here.", { n, of -> "$n of $of habits" }, { "next event at $it" }, "no more events",
                { if (it == 0) "no tasks left" else if (it == 1) "1 task left" else "$it tasks left" },
                "The month", mapOf("wrote" to "Wrote", "reading" to "Read", "watching" to "Watched", "playing" to "Played", "listening" to "Listened", "making" to "Made", "cooking" to "Cooked", "with" to "Was with someone"),
                "The line is the habits done. Tap a day to open it.", "Days in a row", { if (it == 1) "1 day" else "$it days" }, { if (it == 1) "1 week" else "$it weeks" },
                { "best $it" }, "none now", "On this day", "Nothing written on this day in other years yet.", "Today's note isn't here yet.", "Open Today",
            ),
            MoveWords(
                "More for this note", "Rename", "The PC changes it, so the links to this note get the new name too.", "Move to…", { "Move $it" }, "Which folder", "In no folder", "This section has no other folder.",
                "Archive", { "Archive $it?" }, "The PC takes the note to the Archive. Nothing is deleted, the links to it keep working, and you can put it back.",
                "Put back", { "Put $it back?" }, { "The PC takes it back to where it was: $it." },
                mapOf(
                    MoveKind.RENAME to { "Waiting for the PC, to be called “$it”." }, MoveKind.MOVE to { "Waiting for the PC, to go to $it." },
                    MoveKind.ARCHIVE to { _ -> "Waiting for the PC, to go to the Archive." }, MoveKind.BACK to { _ -> "Waiting for the PC, to go back to where it was." },
                ),
                "It changes once the PC is on and your vault has synced. Until then, you can't write in it here.", "Cancel the change",
                "The PC has changed this note. The change still has to reach this phone.", { "The PC couldn't change this note. $it" }, "OK",
                "Delete", { "Delete $it?" }, "The note goes to your vault's trash, the .trash folder, which NotesBook never empties: you can put it back from Trash, under More. Its photos and files stay where they are.",
                { if (it == 1) "One note links to it: that link will lead nowhere." else "$it notes link to it: those links will lead nowhere." }, { "$it is in the vault's trash." }, "Undo",
            ),
            FileWords(
                "Add a photo or a file", "+ File", "Choose a file", "Saving the file…", "The file is in the note.", "The file wasn't saved",
                "This file isn't on this phone.", "There is no app on this phone for this file.", { "The image “$it” isn't on this phone." }, "This kind of file isn't opened from a note.", "Image",
            ),
            StartWords("Start a project", "Craft (crochet, knitting…)", "Who it is for", { "Pattern: $it" }),
            FindWords("Search", "Clear", "Search your notes", { if (it == 1) "1 note" else "$it notes" }, { "The first $it notes" }, { "No notes with “$it”." }),
            PenWords("Contents", "Add the time", "Ticked by what you added to this day.", "Heading", "Bold", "Italics", "List", "List with boxes"),
            LinkWords("Linked to", "Notes that link here", { "There is no other note called “$it” on this phone." }),
            WhoWords("Only this time", "From the events:", "To do", "Next events", { "with $it" }, { "Who is $it with?" }),
            InboxWords("File in…", { "File $it in" }, { "Filed in $it." }),
            TaskWords({ "Change $it" }, "Change the task", "Without a day", "This task repeats: its words and days are changed in Google Tasks.", { "This task is written in $it: change it there." }, { "Now due $it." }, "Now without a day.",
                { if (it == 1L) "yesterday" else "$it days ago" }, "Tomorrow", "Next week", "Another day", "repeats", { n, all -> "$n of $all done" }, { "Open in Linear: $it" },
                "Delete", "Delete this task?", "It is deleted in Google Tasks too, when the PC refreshes.", { "“$it” was deleted. It leaves Google Tasks when the PC refreshes." }),
            ViewWords("More", "History", "A square is a day: full when the habit was done, pale when there was some of it. Tap one to open its day.", { if (it == 1) "1 day this year" else "$it days this year" }, "There are no habits yet. They are set on the PC.", "Cards", "List", "Rest day"),
            FieldWords("Fields", { "Fill in: $it" }, "yes", "no", "+ Field", "A new field", "Another one…", "Name of the field", "Kind",
                mapOf(FieldKind.TEXT to "Text or a number", FieldKind.DAY to "Date", FieldKind.CHECK to "Yes or no"), "Only letters, numbers, spaces and dashes, starting with a letter.",
                FilterWords("Any", "Last changed", "As usual", "Name", { f, stars -> if (stars) "$f, most first" else "$f, latest first" }, "Order", { "★".repeat(it) + if (it < 5) " or more" else "" }, "More filters", "No notes like that."),
                mapOf("category" to "Type", "status" to "Status", "started" to "Started", "finished" to "Finished"), "No type"),
        )

        val PT = Words(
            Locale.forLanguageTag("pt-PT"), "Hoje", "Separadores", "Atualizar", "Definições", "Abrir no Obsidian", "Hábitos", "Agenda", listOf("dia todo", "all day"),
            "Nada na agenda.", "Tarefas", "Sem tarefas para hoje.", "desde", "Li, vi, joguei, ouvi, fiz, cozinhei", "Com", "Notas", "Escreve alguma coisa sobre o dia…",
            "O PC ainda não escreveu a agenda de hoje.", "Adicionar", "Nota rápida", "Tarefa", "O que li, vi, joguei, ouvi, fiz ou cozinhei", "Com quem estive",
            mapOf("reading" to "Li", "watching" to "Vi", "playing" to "Joguei", "listening" to "Ouvi", "making" to "Fiz", "cooking" to "Cozinhei"),
            "Guardar", "Cancelar", "Lista", "O que há para fazer?", "Título", "Nome",
            "Este é o PC que preenche.", "feito", "por fazer", "objetivo",
            "Escolhe a pasta do teu vault, a que o Obsidian abre neste telemóvel.", "Escolher o vault",
            "O NotesBook do PC é mais antigo do que esta app, ou ainda não atualizou desde que o mudaste. Quando o fizer, e o vault sincronizar, o teu dia aparece aqui.",
            "A nota de hoje ainda não está no vault deste telemóvel, e não dá para a criar aqui. Cria-a o PC, ou o Obsidian, quando abres a nota do dia.",
            "A nota de hoje ainda não está no vault deste telemóvel. O PC pode já a ter criado: traz primeiro as mudanças com o Git, para não ficarem duas.",
            "Não consigo ler o vault", "Ainda não há listas de tarefas sincronizadas: escolhe-as no NotesBook do PC.", "O Obsidian não está instalado neste telemóvel.",
            "Nota nova na inbox", "Título (opcional)", "Texto", "Vai para o PC com os outros ficheiros da app, e lá torna-se uma nota na inbox.", "Guardar na inbox",
            "Guardado. Chega à inbox do PC na próxima sincronização.", "Não ficou guardado",
            mapOf(
                Refusal.NOT_BY_HAND to "Este é o PC que preenche.", Refusal.MOVING to "Esta nota está à espera de que o PC lhe mude o nome ou o sítio. Abre-a para cancelares isso.", Refusal.NOT_A_NUMBER to "Isto tem de ser um número.",
                Refusal.NO_PROPERTIES to "A nota de hoje não tem propriedades onde escrever isto.", Refusal.TASK_CHANGED to "A agenda acabou de mudar. Vê outra vez.", Refusal.TASK_REPEATS to "Esta tarefa repete-se: elimina-se no Google Tasks.",
                Refusal.NO_MARKERS to "A nota desta lista perdeu as marcas. A verificação do vault, no PC, pode repô-las.",
                Refusal.ISSUE_SIGNS to "Uma issue não pode ter 📅, #linear ou #gtask no texto, nem começar por uma ligação ao Linear.",
                Refusal.TASK_SIGNS to "Uma tarefa não pode ter 📅, 🔁 ou #gtask no texto.", Refusal.EMPTY to "Escreve alguma coisa primeiro.", Refusal.NO_PROJECT to "Não há nenhum projeto em curso com este nome.", Refusal.TWO_PROJECTS to "Há mais do que um projeto com este nome.",
                Refusal.NO_SYSTEM to "Escolhe que jogo é.", Refusal.TWO_PLAYS to "Há mais do que um actual play com este nome. Escreve-o na nota do dia, no PC.",
                Refusal.NO_RECIPE to "Esta receita não está numa secção de receitas.", Refusal.TWO_RECIPES to "Há mais do que uma receita com este nome: di-lo na que cozinhaste, em Cozinhar.", Refusal.HABITS_OWN to "Já há um hábito guardado em “cooking”: dá-lhe primeiro outra propriedade, no PC.",
                Refusal.FIELD_THERE to "Esta nota já o tem.", Refusal.NOT_LINKED to "Esta receita tem no nome sinais que uma ligação não pode ter ([ ] | # ^): muda-lhe o nome primeiro.",
                Refusal.NO_ENDING to "Este ficheiro não tem terminação no nome (.docx, .mp3…), e uma ligação precisa dela.", Refusal.IS_A_NOTE to "Este ficheiro é uma nota: copia-o para uma das pastas do teu vault.",
                Refusal.NOTE_CHANGED to "A nota acabou de mudar. Vê outra vez.",
                Refusal.BAD_DAYS to "Escolhe até 15 dias, nenhum depois de hoje.", Refusal.PHONE_DAYS to "Alguns destes dias vêm do Health Connect. Muda-os na app que tem o teu período.",
                Refusal.BAD_HOUR to "Escreve a hora como 18:30, ou 18:30–19:30.", Refusal.HOUR_ALONE to "Escolhe os dias para essa hora.", Refusal.LOGGED to "Este treino já está no registo de hoje.", Refusal.NO_LOG to "O registo de treinos deste mês ainda não está aqui: o PC cria-o na próxima atualização.",
                Refusal.HALF_SECTION to "Uma das linhas %% vault-sync %% foi mudada ou apagada. É por elas que o NotesBook encontra a sua parte da nota: põe-na como estava, ou apaga a parte toda.",
                Refusal.OLD_TASK to "O PC já não lê as tarefas deste dia. Marca-a na lista dela.",
                Refusal.LINE_SAYS_MORE to "Tira este nome no texto do dia: a linha dele diz mais.", Refusal.NOT_A_BIRTHDAY to "Escreve o aniversário como 17/11 ou 17/11/1990.",
                Refusal.KEPT_NAME to "Este nome é de outro tipo de pasta: escolhe outro.", Refusal.NOT_A_YEAR to "Escreve o ano com quatro algarismos.",
            ),
            "Esta nota não está no vault deste telemóvel.",
            "Notas soltas",
            "Toca numa nota para a ler, e no lápis em cima para escreveres nela. Para lhe mudares o nome, a moveres, arquivares ou eliminares, abre-a e toca em ⋯.",
            mapOf(
                "calendar" to "Isto são as notas do vault, por dia: os eventos dos outros dias estão no Google Calendar.", "shelf" to "As capas vêm do PC, porque esta app não tem acesso à internet: uma nova aparece aqui depois de o PC atualizar e o vault sincronizar.",
 
                "issues" to "O que mudas aqui chega ao Linear depois de o vault sincronizar e o PC atualizar.",
                "tasks" to "O que marcas, juntas ou mudas aqui chega ao Google depois de o vault sincronizar e o PC atualizar.",
                "systems" to "Ler um PDF ao lado de uma nota faz-se no caderno, no PC.",
                "people" to "Com quem estiveste escreve-se num dia: com o + do Hoje.",
            ),
            "Mostrar todas", "Ainda não há notas aqui neste telemóvel.", "Esta nota ainda não tem nada escrito.", "Voltar",
            "Esta parece ser uma nota de quem conduz o jogo, com segredos. Abrir?", "Abrir",
            "Escrever", "Continuar a escrever", "Deitar fora", "O que escreveste não está guardado.", "Isto mudou noutro sítio enquanto escrevias. Qual fica?", "O teu", "Na nota, agora", "Ficar com os dois",
            "(apagado)", "Guardado, com o que mudou entretanto.", "Isto é o que estavas a escrever. Ainda não está guardado.", "Nota nova", "Nome", "Começa com o teu modelo",
            "No PC, cada tipo de nota começa aqui com o seu próprio modelo. Esta começa vazia.", "Este modelo não está no vault deste telemóvel.",
            mapOf(
                "events" to "Evento", "meetings" to "Reunião", "writing" to "Texto", "ideas" to "Ideia", "session" to "Sessão", "character" to "Personagem", "oneshot" to "One-shot",
                "project" to "Projeto", "pattern" to "Receita", "idea" to "Ideia", "appointment" to "Consulta", "person" to "Pessoa", "practice" to "Prática", "rune" to "Runa", "card" to "Carta", "thing" to "Nota", "study" to "Nota de estudo",
                "book" to "Livro", "film" to "Filme", "series" to "Série", "game" to "Jogo", "ttrpg" to "RPG", "liveplay" to "Actual play", "music" to "Música", "podcast" to "Podcast", "other" to "Outro",
            ),
            "Outra nota", "Dia", "Já existe uma nota com este nome.",
            mapOf(
                Closed.DAY to "O NotesBook vai preenchendo as notas dos dias. O lápis abre o dia como no Hoje, para marcares, preencheres e escreveres.",
                Closed.LIST to "Esta lista está sempre igual à do Google: marca aqui as tarefas, e junta novas com o + do Hoje ou do separador das listas.",
                Closed.PHONE to "É esta app que escreve este ficheiro sozinha.",
            ),
            "Esta nota tem fins de linha que esta app mudaria, por isso escreve-se no Obsidian.", "Aberto", "Fechado",
            mapOf("now" to "Agora", "want" to "Quero", "done" to "Terminados", "dropped" to "Desisti", "none" to "Na estante"),
            mapOf("book" to "Livros", "film" to "Filmes", "series" to "Séries", "game" to "Jogos", "ttrpg" to "RPGs", "liveplay" to "Actual plays", "music" to "Música", "podcast" to "Podcasts", "artist" to "Artistas", "other" to "Outros"),
            { "$it em 5" }, "Outras notas",
            "Próximos aniversários", { if (it == 0L) "hoje" else if (it == 1L) "amanhã" else "daqui a $it dias" }, { "faz $it" }, "Última vez juntos", "Dias em comum", "Nestas notas", "Ainda não há ninguém aqui.", "A ler as notas…",
            { "Tirar $it deste dia" }, "Aniversário e como se conheceram", "Aniversário (17/11 ou 17/11/1990)", "Como se conheceram", "Objetivos",
            mapOf("overdue" to "Atrasadas", "today" to "Hoje", "next" to "A seguir", "noDate" to "Sem data", "old" to "Antigas, ainda por marcar", "done" to "Feitas há pouco"),
            "Todas as listas", { if (it == 1) "1 antiga" else "$it antigas" }, "vai para o Google na próxima atualização do PC", "De antes de hoje, e já fora das listas do Google.", "Sem tarefas aqui.", "Dia (opcional)",
            "ainda sem nota", "Criar a nota deste dia", "Este mês", "O mês anterior", "O mês seguinte", "Escrito neste mês", "Um dia preenchido tem nota. O ponto: escreveste nela, ou há outras notas desse dia.",
            mapOf("now" to "Em curso", "paused" to "Em pausa", "finished" to "Acabado"), "À espera", "Nada em curso.", "Carreira", "Menos uma carreira", "Mais uma carreira", "Lembrar", "O que lembrar da próxima vez",
            "Abrir a receita", "Receitas", { "para $it" }, { "acabado a $it" }, { "$it dias de trabalho" }, "Acabados", "+ Fotografia", "Tirar uma fotografia", "Escolher do telemóvel", "A guardar a fotografia…", "A fotografia está na nota.", "A fotografia não ficou guardada", "Tentar outra vez", "Não há uma app de câmara neste telemóvel.", "+ Atualização", "O que fizeste?", "Onde parei",
            { done, all -> "$done de $all ${if (all == 1) "tarefa feita" else "tarefas feitas"}" }, { "$it dias sem mudanças" },
            "Ainda não há projetos aqui: a nota precisa de um estado (status) nas propriedades, como “em curso”.",
            "Os últimos 7 dias", "Passos", "Sono", "Treinos", "Treino", "primeiro os passos, depois o sono", "Período", "Abrir a nota deste dia", "sem registo", "Sem registos.", { mean, n -> "$mean em média, com $n de 7 dias registados" },
            { "$it ${if (it == 1) "treino" else "treinos"}" }, "Sem treinos neste mês.", "Energia", "Como correu", "Este mês não tem registo de treinos, por isso não há onde escrever como correram.",
            { "Notas de $it" }, "Como me senti", "Medicação", "+ Mudança", "O que mudou", listOf("Comecei", "Parei", "Mudei a dose"), "Nome do medicamento", "Dose, ou porquê (opcional)", "Ainda não há nada escrito aqui.",
            "Consultas", "+ Consulta", "Especialidade (opcional)", "Sem consultas marcadas.", "Para perguntar", "Próximos passos", "Consultas passadas", "Abrir a nota", "Ainda não ficou guardado: toca para tentar outra vez.", "A nota agora diz", "Última atualização", "Estado",
            "O que vem aí", "Sem jogos com data pela frente.", "Jogados, por arrumar num sistema", "Último uso", { "Sobre $it" }, "Livros", "Personagens", "Para quem mestra",
            "cancelado", "Onde parei: ainda sem nada escrito.", "Última sessão", "Sessões anteriores", "Sem estado", "Oráculo", "Abrir o oráculo", "Mudar de oráculo",
            "Jogo", "O nome do jogo", "Solo", "Campanha", "Um oráculo simples (uma nota nova)", "Nenhum: tem regras próprias",
            SpiritWords(
                "Runas", "Últimas", { "Aett de $it" }, { "saiu em $it ${if (it == 1) "dia" else "dias"}" }, "O número diz em quantos dias saiu cada uma.", "Dias em que saiu", "Ainda não saiu.",
                mapOf("major" to "Arcanos maiores", "wands" to "Paus", "cups" to "Copas", "swords" to "Espadas", "pentacles" to "Ouros"),
                mapOf("runes" to "Ainda sem runas: cada uma é uma nota aqui.", "other" to "Ainda sem nada: cada coisa é uma nota aqui.", "cards" to "Ainda sem cartas: cada uma é uma nota aqui."),
                { "Para guardar o que tiras em cada dia, cria no PC um hábito do tipo texto chamado “$it”." },
                "Roda do ano", "A seguir", "por volta de", "+ Celebração", "Que sabbat", "Ano", "O que fiz", "Práticas", "Tipo (opcional)", "Estudo", "A estudar", "Celebrações", "O que é, numa linha ou duas (opcional)",
            ),
            AreaWords(
                "Nada com data pela frente.", "Inbox", "Projetos", "Papéis", mapOf("events" to "Eventos passados", "meetings" to "Reuniões", "writing" to "Escrita", "ideas" to "Ideias"),
                { "Mudou: $it" }, { "$it por fazer" }, "Sobre", "Novo", { "$it a seguir" }, { "Mostrar mais $it" }, { if (it == 1) "mais 1 nota" else "mais $it notas" },
                { n, place -> "Arrumar $n em $place" }, { "Estas notas passam da Inbox para $it, no vault:" }, { n, place -> if (n == 1) "1 nota arrumada em $place." else "$n notas arrumadas em $place." }, "O que já passou e o que escreveste", "Tudo",
                { "Novo em $it" }, listOf("Nota", "Tarefa"), "O que há a fazer", { "Tarefa junta a $it" },
            ),
            SheetWords("Ainda sem nada escrito.", "Procurar nestas notas", { "Nenhuma nota com “$it”." }, "Encriptada: o NotesBook não a lê. Um toque abre-a no Obsidian."),
            SeenWords(
                mapOf("film" to "🎬 Vi um filme", "series" to "📺 Vi uma série", "book" to "📖 Li", "game" to "🎮 Joguei", "ttrpg" to "🎲 Joguei RPG de mesa", "liveplay" to "🎭 Vi um actual play", "liveplayHeard" to "🎭 Ouvi um actual play", "music" to "🎵 Ouvi um álbum", "podcast" to "🎙️ Ouvi um podcast", "artist" to "🎤 Ouvi um artista", "project" to "🧶 Trabalhei num projeto", "recipe" to "🍲 Cozinhei"),
                "Terminei", "Avaliação", "Sem estrelas", "Que projeto", "Que jogo", "Um título sem nota fica com uma. A capa vem na próxima atualização do PC.", "Um sem nota fica com uma, junto dos outros do mesmo jogo.",
            ),
            HomeWords(
                "Início", "Nada em curso: o que estás a ler, a ver ou a fazer aparece aqui.", { n, of -> "$n de $of hábitos" }, { "próximo evento às $it" }, "sem mais eventos",
                { if (it == 0) "sem tarefas por fazer" else if (it == 1) "1 tarefa por fazer" else "$it tarefas por fazer" },
                "O mês", mapOf("wrote" to "Escrevi", "reading" to "Li", "watching" to "Vi", "playing" to "Joguei", "listening" to "Ouvi", "making" to "Fiz", "cooking" to "Cozinhei", "with" to "Estive com alguém"),
                "A linha são os hábitos feitos. Toca num dia para o abrir.", "Dias seguidos", { if (it == 1) "1 dia" else "$it dias" }, { if (it == 1) "1 semana" else "$it semanas" },
                { "melhor $it" }, "nenhum agora", "Neste dia", "Ainda não há nada escrito neste dia noutros anos.", "A nota de hoje ainda não está aqui.", "Abrir o Hoje",
            ),
            MoveWords(
                "Mais para esta nota", "Mudar o nome", "É o PC que o muda, para as ligações para esta nota ficarem também com o nome novo.", "Mover para…", { "Mover $it" }, "Que pasta", "Em nenhuma pasta", "Este separador não tem outra pasta.",
                "Arquivar", { "Arquivar $it?" }, "O PC leva a nota para o Archive. Nada é apagado, as ligações continuam a funcionar, e podes voltar a pô-la no sítio.",
                "Voltar a pôr", { "Voltar a pôr $it no sítio?" }, { "O PC leva-a para onde estava: $it." },
                mapOf(
                    MoveKind.RENAME to { "À espera do PC, para se chamar “$it”." }, MoveKind.MOVE to { "À espera do PC, para ir para $it." },
                    MoveKind.ARCHIVE to { _ -> "À espera do PC, para ir para o Archive." }, MoveKind.BACK to { _ -> "À espera do PC, para voltar para onde estava." },
                ),
                "Muda quando o PC estiver ligado e o vault sincronizar. Até lá, não podes escrever nela aqui.", "Cancelar a mudança",
                "O PC já mudou esta nota. Falta a mudança chegar a este telemóvel.", { "O PC não pôde mudar esta nota. $it" }, "Está bem",
                "Eliminar", { "Eliminar $it?" }, "A nota vai para o lixo do teu vault, a pasta .trash, que o NotesBook nunca esvazia: podes repô-la a partir do Lixo, em Mais. As fotografias e os ficheiros dela ficam onde estão.",
                { if (it == 1) "Uma nota tem uma ligação para ela, que fica sem destino." else "$it notas têm ligações para ela, que ficam sem destino." }, { "$it está no lixo do vault." }, "Anular",
            ),
            FileWords(
                "Juntar uma fotografia ou um ficheiro", "+ Ficheiro", "Escolher um ficheiro", "A guardar o ficheiro…", "O ficheiro está na nota.", "O ficheiro não ficou guardado",
                "Este ficheiro não está neste telemóvel.", "Não há uma app neste telemóvel para este ficheiro.", { "A imagem “$it” não está neste telemóvel." }, "Este tipo de ficheiro não se abre a partir de uma nota.", "Imagem",
            ),
            StartWords("Começar um projeto", "Técnica (crochet, tricot…)", "Para quem é", { "Receita: $it" }),
            FindWords("Procurar", "Limpar", "Procurar nas tuas notas", { if (it == 1) "1 nota" else "$it notas" }, { "As primeiras $it notas" }, { "Nenhuma nota com “$it”." }),
            PenWords("Índice", "Juntar a hora", "Marcado pelo que juntaste a este dia.", "Título", "Negrito", "Itálico", "Lista", "Lista com caixas"),
            LinkWords("Ligada a", "Notas que ligam a esta", { "Não há outra nota chamada “$it” neste telemóvel." }),
            WhoWords("Só desta vez", "Dos eventos:", "Por fazer", "Próximos eventos", { "com $it" }, { "Com quem é $it?" }),
            InboxWords("Arrumar em…", { "Arrumar $it em" }, { "Arrumada em $it." }),
            TaskWords({ "Mudar $it" }, "Mudar a tarefa", "Sem dia", "Esta tarefa repete-se: o texto e os dias mudam-se no Google Tasks.", { "Esta tarefa está escrita em $it: muda-a lá." }, { "Fica para $it." }, "Fica sem dia.",
                { if (it == 1L) "ontem" else "há $it dias" }, "Amanhã", "Próxima semana", "Outro dia", "repete-se", { n, all -> "$n de $all feitas" }, { "Abrir no Linear: $it" },
                "Eliminar", "Eliminar esta tarefa?", "É eliminada também no Google Tasks, quando o PC atualizar.", { "«$it» foi eliminada. Sai do Google Tasks quando o PC atualizar." }),
            ViewWords("Mais", "Histórico", "Um quadrado é um dia: cheio quando o hábito foi feito, claro quando houve alguma coisa. Toca num para abrires o dia.", { if (it == 1) "1 dia este ano" else "$it dias este ano" }, "Ainda não há hábitos. Definem-se no PC.", "Cartões", "Lista", "Dia de descanso"),
            FieldWords("Campos", { "Preencher: $it" }, "sim", "não", "+ Campo", "Um campo novo", "Outro…", "Nome do campo", "Tipo",
                mapOf(FieldKind.TEXT to "Texto ou número", FieldKind.DAY to "Data", FieldKind.CHECK to "Sim ou não"), "Só letras, números, espaços e traços, a começar por uma letra.",
                FilterWords("Qualquer", "Últimas mudadas", "A de sempre", "Nome", { f, stars -> if (stars) "$f, mais primeiro" else "$f, recentes primeiro" }, "Ordem", { "★".repeat(it) + if (it < 5) " ou mais" else "" }, "Mais filtros", "Nenhuma nota assim."),
                mapOf("category" to "Tipo", "status" to "Estado", "started" to "Começado", "finished" to "Acabado"), "Sem tipo"),
        )
    }
}
