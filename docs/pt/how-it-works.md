# Como funciona o NotesBook

De poucos em poucos minutos, enquanto o PC está ligado (de 5 em 5, se não o mudares no ecrã Geral), o NotesBook
atualiza o vault. Os caminhos abaixo são os normais; os teus definem-se em Pastas e notas (vê [Pastas e notas
e hábitos](vault-roles-and-habits.md)).

Os exemplos mostram o que o NotesBook escreve em português. A língua do que ele escreve no vault escolhe-se no ecrã
Geral, à parte da língua do caderno.

## O que faz uma atualização

1. **Cria a nota diária de hoje** a partir do modelo, se ainda não existir (a app do telemóvel pode tê-la criado
   antes), ou preenche-a se lá estiver vazia (o Obsidian pode criar uma vazia quando ainda não consegue ler o modelo).
   Nunca para outros dias. Se existir uma cópia de conflito da nota de hoje, espera.
2. **Cria as notas mensais deste mês** (o registo de treino, a nota da saúde) a partir dos modelos, se não existirem,
   ou preenche-as se lá estiverem vazias (o Obsidian cria uma vazia quando segues uma ligação para ela antes disso).
   Só o mês atual; uma nota com alguma coisa nunca é tocada, e nunca se criam pastas.
3. **Preenche os hábitos automáticos** na nota de hoje e nas dos últimos 7 dias (vê [Pastas e notas e
   hábitos](vault-roles-and-habits.md)).
4. **Cria e atualiza as notas dos eventos** dos próximos 14 dias.
5. **Envia as marcas à Google:** uma tarefa marcada ou desmarcada na agenda de qualquer das notas dos últimos 14 dias
   fica concluída ou reaberta no Google Tasks.
6. **Sincroniza as listas de tarefas** nos dois sentidos com as suas notas e com as tarefas com etiqueta.
7. **Preenche a agenda de hoje:** os eventos de hoje, as tarefas para hoje ou atrasadas, os projetos em curso, e o que
   estás a ler, a ver ou a jogar.
8. Uma vez por semana, ao domingo se não escolheres outro dia, **faz a revisão semanal**.

As agendas dos dias passados nunca são escritas outra vez, mas o que marcares nelas continua a ser enviado. As
definições são lidas antes de cada atualização, por isso as alterações contam sem reiniciar.

## A agenda

Entre `%% vault-sync:start agenda %%` e `%% vault-sync:end agenda %%`, na nota diária, uma caixa com os eventos do dia
e as tarefas lado a lado (com o snippet: duas colunas, uma no telemóvel ou numa janela estreita):

```markdown
⚠️ NotesBook: 1 marcação por enviar ao Google
> [!calendar|day] 📅 Agenda · 3 eventos · 1 atrasada · 1 tarefa
> **📅 Eventos**
> - **dia todo** · Anos do Sam · *Personal*
> - ~~**09:00–10:00** · Dentista · *Personal*~~
> - ▶ **18:00–19:30** · [[Inbox/2026-12-02 Book club|Book club]] · *Events*
>
> <b class="nb-col">Atrasadas</b>
> - [ ] Renovar o passaporte · *Personal* · 28/11 %%t3%%
>
> **✅ Tarefas**
> - [ ] Regar as plantas · *Home* 🔁 %%t5%%
> - [x] Comprar pilhas · *Personal* %%t7%%

> [!quote|progress small] ⏳ Em curso · 2
> |  |  |
> |:-:|:-:|
> | ![\|80](https://…/a.jpg)<br>**[[Media/Books/Piranesi\|Piranesi]]**<br>*a ler* · há 12 dias | 🧶<br>**[[Projects/Scarf\|Scarf]]**<br>*a fazer* · 17/12 |
>
> 🧶 **[[Projects/Scarf|Scarf]]**
> - Passo: 12
```

- **A linha de estado**, no topo, só aparece quando alguma coisa precisa de atenção: cópias de conflito, marcas ainda
  por enviar, contas que têm de iniciar sessão outra vez, modelos ou pastas em falta, objetivos em falta na nota dos
  hábitos, valores escritos por cima de um hábito automático, falta de ligação à Google. O mesmo vai para o registo e
  para o ícone junto ao relógio.
- **Sem a Google** (sem internet, por exemplo), os eventos e as tarefas ficam como estavam, com as marcas, e a linha
  de estado diz desde quando; o que está em curso continua a ser posto em dia. O NotesBook tenta outra vez mais cedo,
  ao fim de 1, 2, 4… minutos.
- **Os eventos** que já acabaram ficam riscados, e o próximo tem um ▶, à hora da última atualização. Um evento com
  nota tem uma ligação para ela.
- **Um evento que lá está duas vezes** aparece e conta uma só, aqui, na Home e nas revisões: o mesmo título, início e
  fim, num só calendário ou em dois. Com dois, a linha traz os dois nomes: `Ioga · *personal, Book Club*`. Nada muda no
  Google Calendar.
- **Os aniversários** que estão nas notas da pasta das pessoas aparecem entre os eventos do seu dia, com 🎂 e a idade
  quando a nota tem o ano: `**dia todo** · [[Pessoas/Ana|🎂 Ana faz 34 anos]] · *Aniversários*`. Nada vai para o Google
  Calendar. Se um dos teus calendários já tiver esse aniversário como evento de dia todo, com o mesmo nome, só aparece esse.
- **Pessoas:** `@[[Ana]]` a seguir ao título de um evento, `Dentista @[[Ana]] · *Personal*`, diz com quem é. O NotesBook
  mantém-no nessa linha, e dá-o às próximas vezes de um evento que se repete; `@1×` a seguir aos nomes deixa-os só para
  esta vez. Nada é escrito no Google Calendar, e os convidados de lá não são lidos. A pessoa não conta como tendo lá
  estado até o dizeres, em **Com quem**.
- **As tarefas:** primeiro as atrasadas, depois as de hoje, e em cada parte as feitas passam para o fim na próxima atualização. 🔁 marca uma tarefa de uma lista sincronizada como
  repetida. `%%t7%%` é um ID curto da tarefa, escondido na vista de leitura. Marcar funciona dentro da caixa, no PC e
  no telemóvel.
- **Em curso:** o que o dia tem em mãos, em cartões pequenos numa só caixa: as notas a que as listas dele ligam. Os
  media: as notas de media em `reading`, `watching`, `playing` e `listening` (seja qual for o estado: também um livro
  acabado nesse dia), os cinco começados há menos tempo, cada um com a capa (do seu cartão), o estado e há quanto
  tempo é o `start`; o título conta-os todos. Os projetos: os de `making` que estão em curso (uma nota com a
  propriedade `status: in progress`, ou `em curso`, fora da pasta dos modelos), cada um com 🧶 e o dia da última
  atualização. A Home mostra tudo o que está em curso. Por baixo dos cartões, a última atualização de cada projeto e
  até três linhas preenchidas da secção **Onde parei** (ou **Where I left off**), para pegares nele a partir da nota
  diária. Muda o estado para `paused` ou `finished` e ele sai na atualização seguinte. Sem nada nas listas, não há
  caixa. Vê [Projetos](projects.md), com um modelo para começar.

## O topo da nota diária

Entre `%% vault-sync:start day %%` e `%% vault-sync:end day %%`, por cima da agenda, uma caixa com o dia e a semana;
ligações para o dia anterior e o seguinte (os que têm nota) e para as notas do mês e da semana (as mesmas do Hoje da
Home: as notas mensais, `homeLinks` e a última revisão semanal); cada hábito como uma etiqueta, feito ou não, com a
sua sequência; e as notas a que um hábito liga (a runa que saiu, um livro):

```markdown
> [!tip|today] 📔 seg, 21 dez · semana 52
> - [[Daily/2026/12/2026-12-20|← 20/12]] · [[Health/2026-12 Training|Training]] · [[Reviews/2026-W51 Review|📝 2026-W51 Review]]
> - <span class="nb-habit nb-done">✓ Read 🔥3</span> <span class="nb-habit">○ Water</span>
>
> > [!quote|linked] Rune · [[Ansuz|ᚨ Ansuz]]
> > **Tradicionalmente:** a voz, os sinais, as mensagens.
```

É escrita na nota de hoje e na de ontem, para a de ontem ficar com a ligação para hoje e os últimos valores dos
hábitos; as sequências só aparecem na de hoje. Uma nota ligada que diga alguma coisa de si tem um pequeno cartão no
fim: o título `# ` e o primeiro parágrafo a seguir (antes de qualquer `##`), como a nota de uma runa com o seu
significado; uma que não tenha, ou um nome que existe em mais de um sítio, fica como uma ligação numa linha. Uma carta de
tarot ou de um oráculo mostra também a sua imagem (vê
[Runas, tarot e outras coisas que tiras](notebook.md#runas-tarot-e-outras-coisas-que-tiras)). Um hábito com
[uma nota própria](vault-roles-and-habits.md#hábitos) tem um cartão com a parte do dia. Um modelo
da nota diária feito por Corrigir, na verificação do vault, já tem os marcadores; no teu, põe estas linhas por cima
das da agenda:

```
%% vault-sync:start day %%
%% vault-sync:end day %%
```

Com o snippet [notesbook-calendar.css](../snippets/notesbook-calendar.css) ligado, os hábitos são etiquetas, as
propriedades que o NotesBook guarda para si (`_level`, `_manual`) ficam escondidas no topo da nota, e as listas do dia
(`reading`, `watching`, `playing`, `listening`, `making`, e `cooking` quando o dia a tem) aparecem sempre, para preencheres. Com
`cssclasses: [nb-auto-ticks]` no modelo da nota diária, as propriedades de verdadeiro/falso também ficam escondidas,
para os hábitos que é o NotesBook a marcar (o topo da nota mostra-os); não o ponhas se marcas lá algum hábito à mão.
Só a agenda de hoje é atualizada, por isso liga **Automatically update internal links** no Obsidian: quando moves ou
mudas o nome da nota de um evento, o Obsidian mantém certas as ligações nas notas dos dias passados.

## Os eventos criam notas

No ecrã **Calendários**, cada calendário tem uma regra para os seus eventos: **sem notas**, **na Inbox**, ou **numa
pasta**, com uma nota por série ou uma por ocorrência nos eventos que se repetem.

**As regras de título** mandam alguns dos eventos de um calendário para outro lado: palavras que o título contém ou
por que começa, uma pasta, um modelo, e uma nota por série ou por ocorrência. As maiúsculas e os acentos não contam.
Ganha a primeira regra que corresponder; os outros eventos seguem a regra do calendário. **Pré-ver os próximos 14
dias** mostra onde ficaria a nota de cada evento que aí vem.

Os eventos que começam nos próximos 14 dias têm uma nota feita do modelo dos eventos, com um nome como
`2026-12-05 Dinner.md` (ou o da série, com uma nota por série). Os passados, os cancelados e os recusados não têm.

```markdown
---
date: 2026-12-05
time: "20:00–21:00"
location: 12 Example Street
calendar: Events
event_id: abc123
event_status: scheduled
---
%% vault-sync:start evento %%
A descrição do evento, em texto simples.
(Numa série: "### Próximas datas", as datas das próximas 8 semanas, com as que mudaram ou foram canceladas assinaladas.)
%% vault-sync:end evento %%

## Notas
```

- **Do NotesBook:** as seis propriedades (só enquanto essas linhas existirem; uma propriedade que apagues fica
  apagada) e a secção entre os marcadores, atualizadas quando o evento muda na Google. **Teu:** tudo o resto, nunca
  mudado.
- **`event_status`:** `scheduled`; `cancelled` quando o evento é cancelado ou apagado; `ended` quando uma série acaba.
  As notas nunca são apagadas nem mudam de nome.
- **Move e muda o nome à vontade:** as notas são encontradas pelo `event_id`. Se a pasta do vault na nuvem guarda
  ficheiros só online, define-a para ficar sempre neste dispositivo, para que procurar uma nota movida não descarregue
  todas as notas.
- **Apaga uma nota** e ela nunca mais é criada. Depois de um evento passar, a nota dele deixa de ser atualizada.

## As consultas no calendário

As consultas do separador da saúde também podem estar num calendário, nos dois sentidos. No ecrã **Calendários**, em
**Consultas**, escolhe o calendário e como começam os seus eventos, por exemplo `Consulta:`. A Google pede-te então que
deixes o NotesBook criar eventos: **Definições → Contas → Google → Contas**, **Dar permissão**. Sem um calendário
escolhido, o NotesBook só lê os teus eventos.

- **Do NotesBook para o calendário:** uma consulta de hoje em diante ganha um evento com o prefixo, o dia, a hora e o
  local. Podes criá-la no PC, no telemóvel ou no Obsidian; é o PC que junta o evento, na atualização seguinte, depois de
  a nota estar um minuto sem mudar. Sem hora, o evento fica para o dia todo; só com a hora de início, dura uma hora. O
  que queres perguntar, e o resto da nota, nunca vão para a Google.
- **Do calendário para o NotesBook:** um evento que comece com o prefixo ganha a sua nota, com o nome sem ele. O
  calendário é lido um ano para a frente, uma vez por hora; as consultas que se repetem têm cada nota 14 dias antes.
- **Depois disso**, o dia, a hora e o local são os do calendário: muda-os lá, e a nota acompanha. Se cancelares o
  evento, a nota diz **cancelada** e guarda o que escreveste.
- **Nada é apagado por ti:** sem a nota, o evento continua no calendário.

No Obsidian, cria uma nota na pasta `Consultas` com estas propriedades. `calendario: não` deixa-a fora da Google; as
outras é o NotesBook que as escreve.

```markdown
---
date: 2027-01-14
hora: 10:30–11:30
local: Clínica do Largo
---
```

## Os treinos no calendário

Os teus treinos podem ir para um calendário Google, os planeados e os feitos. No ecrã **Calendários**, em **Treinos**,
escolhe o calendário e como começam os eventos, por exemplo `Treino:` ou um emoji. Pode ser o mesmo calendário das consultas
ou do período. A Google pede-te então que deixes o NotesBook criar eventos: **Definições → Contas → Google → Contas**, **Dar
permissão**. É só num sentido: nada no calendário muda as tuas notas.

- **Planeados:** os treinos do [plano de treinos](notebook.md#saúde) que têm dias, nas próximas duas semanas. Com uma hora no
  plano (`### Segunda, Quinta 18:30 · Pernas`, ou `18:30–19:30`), o evento fica a essa hora, e dura uma hora se não disseres
  quando acaba; sem hora, fica para o dia todo. Se mudares o plano, os eventos que aí vêm acompanham.
- **Feitos:** um treino planeado ganha um **✓** quando está no registo de treinos. Feito noutro dia da semana, o evento passa
  para esse dia. Unido ao que o telemóvel registou, fica com as horas que o telemóvel diz. Um que não fizeste fica como
  estava planeado.
- **Fora do plano:** o que o telemóvel registou nos últimos sete dias, com as horas, a partir de 30 minutos (podes escolher
  lá outro número), e o que escreveste no registo de treinos nos dias em que o telemóvel não registou nada.
- **O que mudares no calendário fica:** um evento que mudes de sítio só volta a mudar se o plano mudar ou se fizeres o treino
  noutra altura. Um que apagues não volta a ser criado, a não ser que faças mesmo esse treino.

Acontece na atualização seguinte do PC. Só o nome do treino e o dia ou as horas vão para a Google, nunca os exercícios, a
energia ou o que escreveste. No Obsidian, escreve o plano na nota das rotinas e os treinos no registo, como sempre.

## Captura rápida

Uma nota nova na Inbox, sem abrir primeiro o Obsidian:

- **No PC:** o menu do ícone junto ao relógio → **Nova nota na Inbox…** (**New note in the inbox…** sem o caderno). Uma janela pequena recebe um título
  (opcional) e um texto: uma ligação que esteja copiada já lá vem. **Save and open** (ou Ctrl+Enter) cria a nota na
  Inbox e abre-a no Obsidian. Com o caderno ligado, o botão é **Guardar**, e uma notificação diz onde ficou a nota: clica
  nela para a abrires. Enter faz uma linha nova.
- **No telemóvel:** partilha uma ligação ou um texto com a **Inbox do NotesBook**, ou toca no **＋** do widget: vê [App do
  telemóvel](phone-app.md). Passa a nota na atualização seguinte do PC, depois de lá chegar.

A nota fica com o nome do título; sem ele, com a primeira linha do texto, o site e a página de uma ligação, ou "Nota
rápida" e a hora. Um nome já usado recebe um número ("Gift ideas 2"). A revisão semanal conta-a com as outras notas da
Inbox.

**Uma ligação para um livro, filme, série ou jogo** dá antes uma nota de media, quando é a única ligação da captura e
há no máximo uma linha de outro texto com ela:

- **Os sites:**
  - StoryGraph e Goodreads: um livro;
  - Letterboxd: um filme;
  - Trakt e TMDB: um filme ou uma série;
  - Backloggd e IGDB: um jogo.
- **O nome:** o título da captura, ou o título da página (sem o nome do site), ou as palavras do endereço. Um ano
  entre parênteses vai para `year`, e o "by …" de um livro vai para `creator`. Uma ligação do StoryGraph sem título, e
  uma página a que não se consegue chegar, dão uma nota na Inbox, como antes.
- **A nota:** feita a partir do modelo Media, ao pé das outras notas do seu tipo (Media/Films, por exemplo, quando é
  lá que estão os filmes), com `link` e o estado `want` (`quero`). O cartão é preenchido na atualização, como o de
  qualquer nota de media.
- **Já há uma nota com esse nome:** não se faz uma segunda. Fica com a ligação, se não tiver nenhuma, e o ícone
  abre-a.

**Uma ligação para um jogo de mesa a ser jogado** (YouTube, Twitch) dá a nota de um liveplay, ou junta-lhe o episódio:
vê [Liveplays](#liveplays).

## As tarefas nos dois sentidos

No ecrã **Tarefas**, escolhe que listas do Google Tasks sincronizar, cada uma com uma etiqueta e uma nota na pasta das
tarefas:

```markdown
%% vault-sync:start tarefas %%
- [ ] Comprar lâmpadas 📅 2026-12-05 %%t40%%
- [ ] Limpar o frigorífico 📅 2026-12-01 🔁 %%t31%%
- [x] Pagar a conta da luz %%t12%%
    > As notas da tarefa na Google (só para ler)
%% vault-sync:end tarefas %%

## De outras notas
%% vault-sync:start outras %%
- [ ] Telefonar ao canalizador · [[Daily/2026-12-01|2026-12-01]] %%t41%%
%% vault-sync:end outras %%
```

- **Na lista:** marca, edita o texto ou a data `📅`, **escreve uma linha nova** (passa a tarefa na Google), ou **apaga
  uma linha** (a tarefa fica concluída na Google). As tarefas criadas na Google aparecem aqui: primeiro as abertas,
  por data, depois as concluídas nos últimos 7 dias.
- **Eliminar uma tarefa:** escreve `- [-]` em vez de `- [ ]`, na lista, na agenda do dia ou numa linha com etiqueta. A
  atualização seguinte elimina-a na Google, sem perguntar, e tira a linha; uma linha com etiqueta fica na tua nota, como
  `- [-]`. No caderno, uma tarefa tem um caixote do lixo, no Hoje e na página das tarefas, que pergunta primeiro. Uma que se
  repete e uma issue do Linear não o têm. Sem internet, o sinal espera. Uma
  tarefa que se sabe que se repete, ou que tem subtarefas, não é eliminada: a linha de estado avisa, e isso faz-se no
  Google Tasks. A Google não diz ao NotesBook que tarefas se repetem, por isso marca as listas delas como recorrentes.
  Uma tarefa que escreves aqui nunca conta como repetida, seja qual for a lista.
- **Tarefas com etiqueta** em qualquer outro sítio do vault:
  `- [ ] Call [[Alex]] about the boiler #gtask/home 📅 2026-12-05`. Nestas linhas o NotesBook só muda a caixa e a data,
  e junta o ID escondido no fim. Tudo o resto é o título da tarefa, tal como o escreveste. Tirar a etiqueta conclui a
  tarefa. As linhas nos modelos e dentro de comentários `%% … %%` nunca são sincronizadas. São listadas em **De outras
  notas**, com uma ligação de volta.
- **A mesma tarefa em todo o lado:** a agenda, as notas das listas e as linhas com etiqueta partilham os IDs, por isso
  uma marca em qualquer delas, ou na Google, chega a todas.
- **Quando os dois lados mudaram** entre atualizações: uma tarefa concluída fica concluída; no texto e na data ganha a
  versão da Google, a linha de estado di-lo, e o registo guarda a versão do vault.
- **Tarefas que se repetem** (🔁): a API do Google Tasks não consegue ver nem definir a repetição, por isso, nas listas
  marcadas como repetidas, só as **marcas** vão do vault para a Google; muda o texto ou a data delas no Google Tasks. Um dia
  passado que o Google já não mostra na lista sai da nota quando há um mais recente, sem ser dado como feito no Google.
- **Tarefas reabertas:** uma tarefa concluída há muito, ou concluída por apagares a linha, volta à nota da lista se
  for reaberta no Google Tasks (à mão, ou por uma ferramenta que reabre uma tarefa quando há alguma coisa nova a
  fazer).
- **As subtarefas** não são sincronizadas: ficam no Google Tasks, e a linha de estado refere-as.
- **Pessoas:** `@[[Ana]]` a seguir ao texto de uma tarefa diz com quem é, em qualquer dos sítios dela:
  `- [ ] Devolver o livro @[[Ana]] 📅 2026-12-05`. Os outros seguem na atualização seguinte, e o Google nunca vê isto. Numa
  lista marcada como repetida, as pessoas ficam para as próximas vezes, pela lista e pelo título. `@1×`, ou `@1x`, a
  seguir a elas diz que são só para esta vez.

Nas outras listas, e nas contas com as **Tarefas** desligadas, nunca se escreve nada.

## A revisão semanal

Ao domingo, a partir das 06:00, ou no dia e na hora que escolheres, o NotesBook faz a revisão da semana, `Reviews/2026-W49 Review.md` (a semana ISO), a
partir do modelo da revisão semanal. A lista de verificação do modelo é tua; entre os marcadores `review`, o NotesBook
escreve um resumo da semana, posto em dia até o domingo acabar, em caixas a que o snippet
[notesbook-calendar.css](../snippets/notesbook-calendar.css) dá o aspeto das da Home:

- **📊 A semana:** a semana que passou em cartões, um por dia, como o calendário da Home: cada dia liga à sua nota, com
  quanto dos hábitos fez (○◔◑◕●), 🔨 quando um projeto avançou, 📅 os eventos e ✅ as tarefas feitas. Por cima, os
  números da semana: tarefas feitas, eventos, e os dias cuja nota diária tem alguma coisa escrita por ti (o que
  estiver fora das propriedades, das secções do NotesBook e dos títulos), como "✅ 12 tarefas feitas · 📅 9 eventos · ✍️
  5/7 dias escritos". Quando não é possível ler a Google, só os dias escritos;
- **☑️ Acabadas no Linear:** com o [Linear](linear.md) ligado, as tuas issues completadas na semana, cada uma com a ligação e
  o dia. Só quando há alguma;
- **🧹 Para arrumar:** a Inbox e a pasta de notas de cada calendário, com quantas notas esperam em cada uma, e as
  tarefas atrasadas de todas as contas sincronizadas;
- **📅 Próxima semana:** uma linha por dia com os eventos (as horas, com ligação para as notas) e os aniversários; um evento
  com o mesmo título e as mesmas horas em quatro dias ou mais aparece uma vez, depois dos dias ("🔁 18:00–18:15 Call · todos os
  dias");
- **🧶 Projetos parados:** os projetos em curso cuja nota não muda há mais de 30 dias (vê [Projetos](projects.md)), os
  parados há mais tempo primeiro, cada um com a última atualização e onde paraste, um campo para escreveres uma
  atualização (o NotesBook junta-a ao registo do projeto) e duas caixas, **Pausar** e **Terminar**, que mudam o
  estado. Só quando há algum; em linhas simples, sem caixa à volta, para as marcas e o campo funcionarem;
- **🎯 Hábitos:** a semana de cada hábito num relance: um sinal por dia (uma barra tão alta como o valor do dia num
  hábito de número, ✓ ou · nos outros), os dias feitos, a média num hábito de número (dos dias preenchidos), e os dias
  seguidos feitos até hoje (num hábito com meta semanal, se a semana a cumpriu e as semanas seguidas em que isso
  aconteceu), como "Steps `▂▅▇▃█▆·` 4/7 · média 7940 · 3 dias seguidos" ou "Read `✓✓·✓✓✓·` 5/7";
- **🎬 Esta semana:** os media e os projetos da semana em cartões, uma vez cada: os títulos em `reading`, `watching`,
  `playing` e `listening` (e na antiga `media`) das notas diárias, com em quantos dias; as notas de media começadas ou
  acabadas na semana (pelo `start`, ou pelo `end` com um estado de acabado), com a capa e ▶️ começado ou 🏁 acabado; e
  os projetos na lista `making` das notas diárias, com 🧶 e os seus dias.

Em **Definições → Revisão da semana** escolhes o dia (de sexta a segunda) e a hora, quais destas partes tem, ou **Nunca**
para não ser feita nenhuma. Feita à sexta ou ao sábado, vai sendo posta em dia até o domingo acabar; à segunda, é sobre a
semana anterior. O caderno e a app do telemóvel mostram-na como [a página da semana](notebook.md#a-página-da-semana).

Uma revisão que já existe nunca é feita outra vez, e as semanas passadas nunca recebem uma: se o PC estiver desligado
desde a hora escolhida até ao fim da semana (à segunda, até ao fim do dia), essa semana fica sem revisão. Sem pasta das
revisões definida, não há revisão.

**Marcada no telemóvel enquanto o PC a atualizava:** a sincronização do vault pode guardar as duas versões, a do
telemóvel como uma cópia de conflito ao lado da revisão (`2026-W51 Review.sync-conflict-….md`). Na atualização
seguinte, o NotesBook marca na revisão todas as caixas marcadas na cópia, e preenche o campo Atualização de um projeto
parado que lá tenha sido escrito. Depois tira a cópia do vault, para a pasta das cópias de conflito na sua pasta de
estado. Uma cópia com uma linha tua que a revisão não tenha fica onde está, e a linha de estado da agenda diz qual é.
Isto vale para todas as notas da pasta das revisões.

## As revisões mensal e anual

Nos primeiros 7 dias de um mês, o NotesBook faz a revisão do mês que acabou, `Reviews/2026-11 Review.md`, a partir do
modelo da revisão mensal; em janeiro, também a do ano, `Reviews/2026 Review.md`, a partir do modelo da revisão anual.
Ficam na pasta das revisões, e cada uma está ligada quando o seu modelo está definido (em **Definições → Revisão da
semana**). Como na revisão semanal, as secções do modelo são tuas, e entre os marcadores `review` o NotesBook escreve
um resumo, posto em dia durante esses 7 dias, para uma sincronização atrasada do telemóvel ainda contar no último dia.
Como na semanal, está em caixas a que o snippet [notesbook-calendar.css](../snippets/notesbook-calendar.css) dá o
aspeto das da Home:

- **📊 O mês (ou o ano) num relance:** os números (tarefas feitas, eventos, e os dias cuja nota diária tem alguma coisa
  escrita por ti), os dias mais cheios (num ano, os meses), e depois os dias em cartões, uma fila por semana a começar
  na segunda, como o calendário da Home: cada um liga à sua nota diária, com quanto dos hábitos fez (○◔◑◕●), 🔨 quando
  um projeto avançou, 📅 os eventos e ✅ as tarefas feitas. Um ano mostra antes os doze meses em cartões, cada um com os
  hábitos em média e as suas contagens, e com ligação para a revisão do mês quando há uma;
- **🎯 Hábitos:** cada hábito num relance, um sinal por dia num mês (como na revisão semanal) ou uma barra por mês num
  ano, tão alta como a parte dos dias feitos (· num mês sem notas diárias). Depois os dias feitos, a média num hábito
  de número, e a maior série de dias feitos, como "Read `✓✓✓·✓✓✓·✓✓…` 18/30 · no máximo 6 dias seguidos" (num hábito
  com meta semanal, as semanas inteiras do período que a cumpriram, e a maior série delas). Quando as tuas notas
  diárias começaram a meio do período, os dias contam a partir da primeira, e os números no topo dizem desde quando;
- **✅ Tarefas feitas:** as tarefas concluídas no período, por lista, de todas as contas que sincronizam tarefas (num
  ano, também o mês com mais). Uma tarefa marcada numa nota conta depois de ter sido enviada à Google; sem nenhuma
  conta a sincronizar tarefas, esta parte não existe;
- **🧶 Projetos:** as notas cuja data `started` ou `finished` está no período (como tem o modelo Projeto, vê
  [Projetos](projects.md)), e quantos projetos estão em curso agora. Por baixo, **🪡 O que avançou:** as linhas da
  secção **Atualizações** de cada projeto com data no período, por projeto, as mais recentes primeiro (num ano,
  quantas teve cada projeto; conta qualquer projeto, em curso ou não, por isso um acabado nesse mês também mostra os
  últimos passos); e **🧶 Dias em projetos:** os projetos na lista `making` das notas diárias, com os dias em cada um,
  os com mais primeiro. Cada parte só quando há alguma coisa;
- **🎬 Media acabados:** as notas de media acabadas no período (o estado di-lo e a data de fim está lá dentro), com
  quantas de cada tipo no título ("3 livros · 2 filmes"), em cartões: a capa (do cartão, vê [O cartão de um
  título](#o-cartão-de-um-título)), o título, que abre a nota, e o tipo;
- **🎲 Sessões jogadas:** as sessões de RPG de mesa no período, por jogo. Só quando há alguma.

Como na revisão semanal, uma revisão que já existe nunca é feita outra vez, e depois dos primeiros 7 dias, um mês que
não tem nenhuma já não a recebe.

## A saúde do mês

Uma nota mensal (Pastas e notas, Notas mensais) com `%% vault-sync:start health %%` e
`%% vault-sync:end health %%` no modelo recebe, entre os dois, a saúde do mês, posta em dia durante o mês e os 7 dias
a seguir (para a sincronização do telemóvel do último dia). Em caixas a que o snippet
[notesbook-calendar.css](../snippets/notesbook-calendar.css) dá o aspeto das da Home:

- **💪 O mês:** os dias com treino, os passos por dia e o sono por noite em média, e depois o mês em cartões, uma fila
  por semana a começar na segunda: cada dia liga à sua nota diária, com 🏃 num dia de treino (no registo de treino, ou
  registado pelo telemóvel), 👣 os passos em milhares e 😴 as horas de sono (dos ficheiros da app do telemóvel);
- **🏋️ Treinos:** uma linha por cada dia com treino, os mais recentes primeiro: a rotina do registo de treino
  (`### 2026-12-02 · Routine A`) e os treinos do telemóvel ("Walking 17 min");
- **🎯 Hábitos:** o mês dos hábitos de saúde, como na revisão mensal: os que o telemóvel ou o registo de treino
  preenchem, e os de número (como a água);
- **💊 Medicação:** com uma nota da medicação definida (Notas mensais, Nota da medicação), as mudanças com data no mês,
  das linhas `### 2026-12-03 · Started …` dela.

Uma nota na pasta da nota mensal, ou na pasta acima (como uma nota principal da saúde), pode ter mais duas secções:

- entre `%% vault-sync:start health-now %%` e `%% vault-sync:end health-now %%`, os últimos 7 dias nos mesmos cartões
  (hoje a negrito) com os seus números, e os hábitos de saúde em etiquetas, feitos hoje ou não, com as suas sequências
  (como no topo da nota diária);
- entre `%% vault-sync:start month-links %%` e `%% vault-sync:end month-links %%`, as notas deste mês em cartões: as
  notas mensais (📓, uma nota da saúde com os dias de treino), o registo de treino (🏋️, as sessões e o tempo), e os
  ficheiros da app do telemóvel (👣 passos por dia, 😴 sono por noite), as que existirem.

### O mês do registo de treino

Um registo de treino (Pastas e notas, Registo de treino) cujo modelo tem `%% vault-sync:start training %%` e
`%% vault-sync:end training %%` recebe, entre os dois, as sessões e o tempo do mês: por tipo (o que tem mais
primeiro), por semana (a começar na segunda, dentro do mês), e os do mês passado para comparar. Um dia que o telemóvel
registou conta os treinos dele; nos outros dias contam as entradas do registo, por isso um treino escrito e registado
é uma só sessão.

Por baixo dos marcadores, o NotesBook junta uma entrada por cada dia passado em que o telemóvel registou um treino e o
registo não tem nenhuma, pela ordem do registo (a mais recente em cima), pronta para as tuas notas:

```markdown
### 2026-12-09 · Walking 60 min
Energia: /5
```

A entrada de cada dia é feita uma só vez: apaga-a e ela fica apagada, e o NotesBook nunca muda o que escreves. Como
entrada do registo, marca um hábito que siga o registo de treino, como já faz o treino do telemóvel. Com o ciclo lido
(abaixo), a entrada traz também o dia do ciclo: `Energia: /5 · Ciclo: dia 12`.

### O ciclo menstrual

Está desligado até o ligares (Pastas e notas, Ciclo). Para o voltares a tirar, escolhe **Ocultar** ao lado de **Ciclo**, na
página da saúde, ou **Ocultar o ciclo** nas mesmas definições: a partir daí não aparece nada sobre ele no PC, no telemóvel
ou nas notas que o NotesBook escreve. Os dias que estão nas tuas notas ficam, e as tuas escolhas também, para quando o
voltares a mostrar. Os dias do período vêm:

- **das notas diárias:** uma propriedade a que dás o nome (como `period`); qualquer valor nela (`true`, `light`,
  `heavy`…), menos vazio, `false`, `no` ou `0`, faz do dia um dia do período;
- **do telemóvel:** com **Do telemóvel** marcado, a app do telemóvel também lê os períodos do Health Connect (uma app
  que siga o ciclo tem de os escrever lá) para `YYYY-MM Period (phone).md`, uma linha por dia como
  `- 2026-12-03 · period 1 · flow 2`. Precisa de mais um acesso do Health Connect (menstruação): abre a app e
  permite-o em Settings, como para os dados de um hábito novo; até lá o resto sincroniza na mesma, e o resultado diz
  que o período não foi lido. **O Samsung Health não partilha o período** com o Health Connect: regista os dias com
  **+ Período**, na página da saúde, ou nas notas diárias. Cada sincronização lê os últimos 7 dias, por isso regista assim
  também os mais antigos.

Um dia conta se um dos dois o tiver. Um período é uma série desses dias (com até dois dias em falta pelo meio, ainda é
o mesmo); o ciclo são os dias do início de um período ao início do seguinte, em média nos últimos seis (só os de 15 a
60 dias). Quanto costuma durar um período é a média dos últimos seis que já acabaram. A partir deles:

- o topo da nota diária: `🩸 Período · dia 2 de ~5` nos dias dele, e nos outros
  `🌙 Dia 12 do ciclo · próximo período ~03/01, durante ~5 dias` (em vez da duração, quantos dias de atraso, depois de
  passar);
- os cartões da saúde (os do mês e os dos últimos 7 dias) marcam os dias do período com 🩸; a saúde do mês diz os
  períodos e o ciclo médio (`🩸 Período 2–6 dez · ciclos de ~28 dias`), e os últimos 7 dias o dia do ciclo;
- as entradas novas do registo de treino recebem o dia do ciclo;
- a revisão mensal diz os períodos do mês, e o ciclo que cada um fechou (`🩸 Período 2–6 dez · ciclo de 29 dias`).

Nada disto é enviado para lado nenhum, a não ser que lhe escolhas um calendário: é lido do vault e escrito outra vez nele.

#### O período no calendário

O período também pode ser um evento num calendário Google, nos dois sentidos. Com a propriedade escolhida (**Pastas e
notas**, **Ciclo**), vai ao ecrã **Calendários** e, em **Período**, escolhe o calendário e o título dos eventos, como
`Período` ou um emoji. A Google pede-te então que deixes o NotesBook criar eventos: **Definições → Contas → Google →
Contas**, **Dar permissão**.

- **Do calendário para o NotesBook:** um evento com exatamente esse título faz dos dias dele, até hoje, dias do período nas
  notas diárias; um dia sem nota ganha uma. Os eventos que se repetem ficam como estão, porque dizem o que esperas.
- **Do NotesBook para o calendário:** um período que registes no PC, no telemóvel ou no Obsidian cria um evento de dia
  inteiro. Dá outro primeiro ou último dia ao período, de qualquer dos lados, e o outro acompanha.
- **Tirar um período** tira-o dos dois: sem nenhum dos dias nas notas, o evento é apagado (a Google guarda-o 30 dias no lixo
  do calendário), e apagar o evento escreve `false` nas notas desses dias. Apagar uma nota diária não mexe no evento. Os dias
  que vêm do ficheiro do telemóvel ficam: muda-os na app que os tem.

Vai até cerca de seis meses atrás, na atualização seguinte do PC; uma mudança num evento com mais de 40 dias pode demorar
uma hora. Só o título e os dias vão para a Google, e quem vê esse calendário vê-os.

## Media

Lista os media do dia na nota diária, pelo que fizeste: `reading` (livros), `watching` (filmes e séries), `playing`
(jogos e RPG de mesa) e `listening` (artistas, álbuns e podcasts). Cada uma é uma lista, de ligações (`[[Dune]]`) ou
de texto simples para um título sem nota: a lista diz o que é.

Uma ligação sem nota recebe uma na atualização seguinte (são lidas as listas dos últimos 7 dias): uma nota de media do
modelo Media, na pasta do seu tipo, com o tipo da lista (`reading` um livro, `playing` um jogo; `watching` um filme
quando o TMDB, com a sua chave, só encontra o título como filme, e se não uma série; `listening` como abaixo), o
estado em curso e `start` no primeiro dia em que aparece (um álbum fica `listened`, `ouvido`, também com esse dia como
`end`: não está em curso nos dias seguintes). O cartão é preenchido na mesma atualização. Se antes clicares na
ligação, o Obsidian cria uma nota vazia na pasta das notas novas: essa é retirada depois de feita a nota de media. Uma
nota com esse nome e com alguma coisa lá dentro não é tocada.

Em `listening`, uma ligação pode ser:

| Escreves | Tens |
| --- | --- |
| `[[Miles Davis]]` | a nota do artista, do tipo `artist` (`artista`). Não tem estado nem início: um artista nunca se acaba |
| `[[Miles Davis - Kind of Blue]]` ou `[[Kind of Blue - Miles Davis]]` | a nota desse álbum, do tipo `music` (`música`), com o seu artista |
| `[[Kind of Blue]]` | a nota do álbum, quando o nome é de um álbum |
| `[[Radiolab]]` | a nota do podcast, do tipo `podcast` |

Um álbum aparece pelo título, com o artista ao lado ou por baixo: no caderno, no telemóvel e, no Obsidian, nas tabelas da
nota Media, na nota Home e nas ligações que o NotesBook escreve no dia. A nota fica com o nome inteiro,
`Kind of Blue - Miles Davis`, e é esse que a lista de ficheiros do Obsidian mostra. Para isto, a nota precisa do `creator`.
Se a tua nota Media é de antes disto, a **Verificação do vault**, em **Definições → Obsidian**, tem um **Corrigir** para as tabelas.

Um nome que possa ser mais de uma destas coisas é, por esta ordem: um artista conhecido, um álbum conhecido, um
podcast conhecido, um artista qualquer, e só depois um álbum ou um podcast. Quando sair errado, muda o `type` da nota:
volta a ser procurada. Quando não se consegue chegar a um site, a nota espera por outra atualização desse dia; a
partir do dia seguinte, é um artista. Um nome com um traço espera até uma semana, porque o artista pode estar de
qualquer dos lados; depois é lido com o artista primeiro.

Estas notas ficam onde estão as outras do seu tipo, com os artistas e os álbuns juntos. Quando ainda não há nenhuma e
as outras notas de media estão em pastas por tipo, o NotesBook cria uma pasta **Música** e uma **Podcasts** na pasta
dos media (ou usa as que fizeste; em inglês, a primeira é **Music**); se não, ficam na própria pasta dos media. Na da
música, cada artista tem uma pasta, com a sua nota e as dos seus álbuns: `Music/Miles Davis/`. Um álbum cujo artista
não se conhece, ou que pode ter vários, fica solto na da música.

A nota de um artista vem do **modelo Artista** (`Artist.md`, na pasta dos modelos): o cartão, a **discografia**,
espaço para as tuas palavras, e os **dias** em que o ouviste. Não é obrigatório: sem ele a nota é igual, e Corrigir,
na verificação do vault, cria-o quando o quiseres mudar. Numa nota de artista feita antes, o Corrigir que junta os
cartões junta também a discografia.

A discografia são os álbuns de estúdio que o [MusicBrainz](https://musicbrainz.org) lista, por ano (sem álbuns ao
vivo, compilações, EPs, singles nem bootlegs). Um álbum com nota é uma ligação para ela, com o estado e a avaliação,
seja qual for o tipo de álbum:

```markdown
> [!abstract]+ 💿 Discografia · 17 álbuns
> - **1975** · Fleetwood Mac
> - **1977** · [[Media/Rumours|Rumours]] · *ouvido* · ⭐⭐⭐⭐⭐
```

Está entre `%% vault-sync:start discography %%` e o seu marcador de fim; apaga os dois para não a teres. É procurada
outra vez uma vez por mês, por causa de álbuns novos. Enquanto o MusicBrainz está ocupado, espera pela atualização
seguinte. De vários artistas com o mesmo nome, é o que tem muito mais discos; quando nenhum se destaca, só se listam
os álbuns com nota.

Ouvir um álbum é ouvir o artista: um dia que tem `[[Rumours]]` também é um dos dias dos Fleetwood Mac, com o álbum ao
lado. Para isso, a nota do álbum precisa do `creator`, que a procura preenche. Um álbum que pões na lista também dá
uma nota ao artista, quando não há nenhuma: logo, com `[[Fleetwood Mac - Rumours]]`; na atualização seguinte, com
`[[Rumours]]`, depois de ser procurado. Quando o `creator` tem uma vírgula, não se faz nota, porque podem ser vários
artistas. Os dias estão entre `%% vault-sync:start listened %%` e o seu marcador de fim, os 20 mais recentes.

As notas diárias de antes têm uma só lista `media`, que continua a ser lida. O ponto ℹ️ **Os media do dia estão em
reading, watching, playing e listening**, na verificação do vault, tem um Corrigir: cada ligação em `media` vai para a
lista do tipo da sua nota, e o que não tem nota fica em `media` (uma lista vazia é retirada, como no modelo da nota
diária). Também põe em dia os blocos Dias, Esta semana e Este mês, para lerem todas as listas.

**Corrigir**, na verificação do vault, junta:

- ao modelo Media, um bloco **📅 Dias**: os dias em que o título aparece, e as pessoas ligadas nesses dias;
- à nota principal dos media, **📅 Esta semana** (os últimos 7 dias), **▶️ Agora**, **📋 Quero**, **🗓️ Este mês**, **⭐ Acabados este ano** e **🗂️
  Por tipo**: todos os títulos com tipo, agrupados por ele, primeiro os que tens em curso, depois os que queres.

**As capas em grelha:** a verificação do vault também oferece uma **Galeria dos media** ao lado da nota principal
(`Media/Media.base`), para o plugin de base **Bases** do Obsidian (Obsidian 1.9 ou posterior; sem precisar do
Dataview). As vistas são como as listas da nota principal, **▶️ Agora**, **📋 Quero**, **⭐ Acabados este ano** e **🗂️
Todos**, em cartões com a capa, o tipo e a avaliação de cada título. **🕒 Recentes** tem o que começaste ou
terminaste nos últimos 7 dias, e cada tipo tem a sua vista. A uma galeria de antes disto, **Corrigir**, na verificação do
vault, junta-as a seguir às que já tem. É opcional: **Corrigir** cria-a. Abre-a como uma
nota, ou mostra-a na nota principal pondo lá `![[Media.base]]`. As definições de uma vista (o tamanho dos cartões, que
propriedades aparecem) mudam-se no Obsidian, que as guarda no ficheiro.

A nota de um título, feita do modelo Media, tem algumas propriedades com valores fixos, que as listas da nota
principal leem:

| Propriedade | Valores |
| --- | --- |
| `type` | book, film, series, game (um jogo de vídeo), ttrpg (um RPG de mesa), music (um álbum), podcast, artist (um artista musical), other |
| `genre` | o que quiseres: poesia, terror, documentário… |
| `status` | want; reading, watching, playing, listening (**▶️ Agora**); read, watched, played, listened (**⭐ Acabados este ano**, com um `end`); dropped |
| `rating` | 1 a 5 |
| `start`, `end` | dias, como AAAA-MM-DD |

Em português são `tipo` (livro, filme, série, jogo, rpg, música, podcast, artista, outro), `genero`, `estado` (quero;
a ler, a ver, a jogar, a ouvir; lido, visto, jogado, ouvido; desisti), `avaliacao`, `inicio` e `fim`. As notas de
media escritas antes, com tipos como Movie ou TV Show e dias como 16/12/2026, aparecem com um ⚠️ na verificação do
vault: Corrigir escreve-os como acima (os dias lidos como dia/mês/ano). Um tipo que diz mais do que isso, como Poetry,
passa a ser o tipo (livro) e o género (poesia). Um tipo que ele não conhece fica para ti, com o nome num ponto ℹ️.

**O estado segue as datas.** Quando uma atualização encontra um `end` que acabaste de escrever, o estado passa ao de
terminado desse tipo (read, watched, played, listened), a não ser que já esteja acabado ou que tenhas desistido. Um
`start` acabado de escrever numa nota `want` põe-na em curso (reading, watching, playing, listening). Só conta uma
mudança: um estado que ponhas à mão fica até uma data voltar a mudar. Para notas com datas de antes, a verificação do
vault tem um ponto ℹ️ cujo Corrigir faz o mesmo, depois de confirmares.

### O cartão de um título

A nota de um livro, filme, série, jogo (de vídeo), música, podcast ou artista pode ter um **cartão** por baixo do
título: a capa ao lado do autor (ou da realização, da criação, do estúdio), do ano, das páginas (ou da duração, das
temporadas, das plataformas) e do género, com uma ligação para o sítio de onde vieram, e por baixo do que se trata.

```markdown
> [!info]+ 🎬 Filme
> <img src="https://image.tmdb.org/t/p/w342/…" alt="" width="110" align="left" style="…">**Realização:** Denis Villeneuve
> **Ano:** 2021 · **Duração:** 155 min
> **Género:** ficção científica, aventura
> [TMDB ↗](https://www.themoviedb.org/movie/438631)
>
> Paul Atreides, um jovem brilhante e dotado…
```

- **Que notas:** as que têm os marcadores do cartão (`%% vault-sync:start card %%`). O modelo Media tem-nos (Corrigir
  junta-os a um modelo mais antigo), por isso uma nota nova já os traz. Para notas mais antigas, a verificação do
  vault lista as que não têm um, em **Livros, filmes, séries, jogos, RPG de mesa, música, podcasts e artistas têm um
  cartão** (um ponto ℹ️), e Corrigir junta-o.
- **Procurado uma vez,** pelo nome da nota, algumas notas em cada atualização:
  - os livros na [Open Library](https://openlibrary.org), ou no [Google Books](https://books.google.com) quando a Open
    Library não tem nada ou não se consegue lá chegar (algumas redes bloqueiam-na); nenhum precisa de chave. Uma
    tradução encontra-se pelo título dela, e fica com o autor e o primeiro ano do original. Muitos
    livros da Open Library não têm descrição: nesse caso a sinopse (e uma capa em falta) vem do Google Books, e se não
    houver, do artigo do livro na [Wikipedia](https://www.wikipedia.org) (o resumo dele, quando o artigo refere o
    autor; primeiro na língua do vault, depois em inglês). A Google lista edições: o NotesBook escolhe a obra cujas
    edições têm o título da nota, com o ano da edição mais antiga (a primeira publicação que a Google conhece; um ano
    que escrevas fica), e o resto de uma edição na língua do vault, quando há. O título é o nome da nota, sem os
    sinais que um nome de ficheiro não pode ter: um livro chamado «Um / Dois» encontra-se como «Um Dois»;
  - os filmes e as séries no [TMDB](https://www.themoviedb.org), com uma chave grátis no ecrã **Apps de media** (uma chave da
    API ou um token de leitura);
  - os jogos no [IGDB](https://www.igdb.com), com o **Client ID** e o **Client Secret** de uma app grátis da Twitch,
    ambos no ecrã **Apps de media**. Para a fazer: em [dev.twitch.tv](https://dev.twitch.tv/console/apps) (com a autenticação
    em dois passos ligada na Twitch), **Register Your Application**: um nome qualquer, OAuth Redirect URL
    `http://localhost`, categoria Application Integration, client type Confidential; depois **New Secret**;
  - os álbuns e EPs no [MusicBrainz](https://musicbrainz.org), com a capa do [Cover Art
    Archive](https://coverartarchive.org), ou do Deezer quando não está lá; sem chave. Um nome que muitos álbuns têm precisa do artista, em `creator`.
    O cartão também tem as **faixas** com as durações, da edição mais parecida com as outras (não uma de luxo); mais
    de 20 começam fechadas. Um álbum anotado antes também as recebe, pelo seu `link`. Quando o MusicBrainz está
    ocupado, a atualização seguinte volta a pedir;
  - os podcasts no diretório da Apple, com o que o próprio podcast diz de si, ou no [gpodder.net](https://gpodder.net);
    sem chave. Um que tenha o nome da rádio antes do título encontra-se só pelo título;
  - os artistas musicais no [Deezer](https://www.deezer.com), com a fotografia, e o que a
    [Wikipedia](https://www.wikipedia.org) diz deles (primeiro na língua do vault, depois em inglês); sem chave. De
    vários com o mesmo nome, o que tem muito mais seguidores do que os outros.

  A capa de um livro vem primeiro da página que está em `link` na nota, como a dele no StoryGraph ou no site da editora:
  é a edição que tens. Os sites acima preenchem o resto, e dão a capa quando a página não a tem. Nos outros tipos, a
  página só é lida quando esses sites não têm capa ou sinopse. O NotesBook só usa uma página quando o título da página
  começa pelo nome da nota. As notas de artistas ficam de fora.

  Como o segredo de cliente da Google, as chaves nunca saem do ficheiro de definições, nem numa exportação. Um site a
  que não se consegue chegar (sem internet, ou bloqueado pela rede) só atrasa as suas próprias notas, que são tentadas
  outra vez horas depois; o ecrã **Registo** diz quais.
- **As capas são verificadas** cerca de uma vez por mês. Quando o endereço de uma capa diz que a imagem já não existe,
  procura-se outra. Se não houver, a nota fica como está.
- **Só se preenchem propriedades vazias:** `cover`, `creator`, `year`, `pages`, `runtime`, `seasons`, `platforms`,
  `genre`, `synopsis` e `link` (em português `capa`, `autor`, `ano`, `paginas`, `duracao`, `temporadas`,
  `plataformas`, `genero`, `sinopse`, `link`). Um valor escrito por ti nunca é mudado. A capa é um endereço; nada é
  descarregado para o vault. A sinopse é cortada no fim de uma frase, a cerca de 600 caracteres; nos filmes e séries
  está na língua do vault quando o TMDB a tem, e em inglês se não. Os cartões feitos antes de haver sinopses recebem
  uma na atualização seguinte, uma só vez.
- **Os RPG de mesa** (`ttrpg`, em português `rpg`) recebem a capa do artigo deles na
  [Wikipedia](https://www.wikipedia.org) em inglês, uma vez; sem chave. Só serve um artigo com o nome do jogo, que diga
  que é um RPG: um jogo sem artigo fica sem capa até escreveres tu a `cover` (o endereço de uma imagem), como o
  resto. A nota principal dos media, a galeria e as revisões mostram-nos como aos outros.
  - **As sessões:** as notas que têm uma ligação para a nota do RPG e uma data, no nome (`2026-12-12 Session 4`) ou
    numa propriedade `date`. Uma nota diária cuja lista `playing` (ou a antiga `media`) tem o jogo também conta. Cada
    dia conta uma vez, a nota própria antes da diária, e as ligações nas secções do próprio NotesBook (a agenda, as
    revisões) não contam.
  - **O cartão** mostra o género, quantas sessões, a primeira e a última, e as dez mais recentes.
  - **As revisões mensal e anual** contam as sessões jogadas no período, por jogo (**🎲 Sessões jogadas**).
- **O cartão mostra as propriedades como estão,** por isso um valor que corrijas aparece lá na atualização seguinte.
- **Sem adivinhar:** quando o nome corresponde a mais de um título (dois filmes chamados Dune) ou a nenhum, o cartão
  di-lo. Escreve o ano (`year: 2021`, ou o nome `Dune (2021)`) ou quem o fez (`creator: Denis Villeneuve`), e ele
  volta a ser procurado; a nota recebe as propriedades `creator` e `year` vazias para os escreveres. Um nome que não é
  o título, ou que junta os títulos em duas línguas, não encontra nada: muda o nome da nota, ou escreve o autor.

Os teus perfis em apps de media definem-se no ecrã **Apps de media**; cada atualização lista-os, agrupados por tipo, em **As
minhas contas** na nota principal dos media, para a nota Home os poder mostrar. Uma Home feita por Corrigir, na
verificação do vault, mostra-os, e ao **▶️ Agora** da nota principal. Estes blocos precisam do plugin Dataview.

**O que está em curso na Home, em duas caixas:** põe estas linhas onde as quiseres, em qualquer Home (também numa
escrita por ti), e cada atualização preenche o espaço entre cada par: os media com as capas e desde quando, os
projetos com a última atualização e onde paraste. Mais nada na Home é alguma vez mudado.

```
%% vault-sync:start media %%
%% vault-sync:end media %%

%% vault-sync:start projects %%
%% vault-sync:end projects %%
```

**O dia de hoje na Home:** uma caixa com a data e o número da semana, ligações para a nota de hoje e para a Inbox (com
quantas notas tem), quantos eventos há hoje e quando começa o próximo, as tarefas feitas hoje e as que faltam (para
hoje ou antes), e cada hábito: ✓ feito, ○ ainda não, 💤 um dia de descanso, com a sua sequência (🔥12, ou 🔥3 sem numa
meta semanal). Os eventos e as tarefas são só contados, nunca pelo nome. Uma Home feita por Corrigir, na verificação
do vault, já a tem; em qualquer outra, põe estas linhas onde a quiseres:

```
%% vault-sync:start today %%
%% vault-sync:end today %%
```

Quando não é possível ler a Google, a linha dos eventos e das tarefas fica de fora até à atualização seguinte.

Por baixo das ligações, uma linha 🗓️ liga às notas do mês que existem: as notas mensais (o registo de treino e as
outras, com o nome sem o mês), e depois a última revisão semanal. Para ligar a mais notas do mês, lista-as no ficheiro
de definições como `homeLinks`, cada uma um caminho no vault em que `YYYY-MM` é o mês e um `*` no nome vale por
qualquer texto; `label` é o texto da ligação (sem ele, o nome da nota):

```json
"homeLinks": [
  { "note": "Book Club/Newsletter/YYYY-MM - *.md", "label": "✍️ Newsletter" }
]
```

**Os media e os projetos juntos na Home:** com estas linhas em vez das dos media e dos projetos, o que estás a ler, a
ver e a jogar e os teus projetos em curso são cartões lado a lado numa só caixa ⏳: cada título com a capa, o estado e
desde quando, cada projeto com 🧶 e o dia da última atualização.

```
%% vault-sync:start progress %%
%% vault-sync:end progress %%
```

Por baixo dos cartões, as tuas contas em apps de media (o ecrã **Apps de media**) estão numa linha, cada uma depois do ícone do
seu site. O NotesBook pede-o ao próprio site, de três em três meses, pela página inicial e nunca pelo endereço do teu
perfil, e guarda-o em `_files/apps`, ao pé dos media. Se um site não o tiver, ou recusar, fica o emoji do tipo.

**As áreas na Home:** um cartão para cada área, quatro por fila, com quantas notas mudaram na pasta da área (com as
subpastas) nos últimos 7 dias, ou, quando nenhuma mudou, 💤 e o dia da última alteração. Lista as áreas no ficheiro de
definições como `homeAreas`, cada uma com o caminho da nota da área (a pasta dela é a área) e o texto do cartão
(`label`; sem ele, o nome da nota). Depois põe estas linhas onde os quiseres:

```json
"homeAreas": [
  { "note": "Book Club/Book Club.md", "label": "📚 Book Club" },
  { "note": "Health/Health.md", "label": "💪 Health" }
]
```

```
%% vault-sync:start areas %%
%% vault-sync:end areas %%
```

**O calendário na Home:** as cinco semanas à volta de hoje (as duas antes desta, esta, e as duas depois), com a
segunda-feira primeiro, numa tabela que se lê da mesma forma no PC e no telemóvel, sem plugins. Cada dia diz o dia e o
mês, com cada marca na sua linha. Cada dia passado liga à sua nota e mostra quanto dos teus hábitos fizeste (○◔◑◕●, de
nenhum a todos) e 🔨 quando um projeto avançou (o `making` da nota). Todos os dias mostram 📅 com quantos eventos têm,
dos calendários que aparecem na agenda, e ✅ com as tarefas: as feitas nesse dia, nos dias passados; as que faltam para
esse dia, em hoje e nos que aí vêm. Os eventos e as tarefas são só contados, nunca pelo nome, para poderes mostrar a
Home a outras pessoas. Uma Home feita por Corrigir, na verificação do vault, já o tem; em qualquer outra, põe estas
linhas onde o quiseres:

```
%% vault-sync:start calendar %%
%% vault-sync:end calendar %%
```

Quando não é possível ler a Google, o calendário fica como estava até à atualização seguinte.

Para veres cada dia como um cartão, liga **O aspeto do NotesBook** em **Definições → Obsidian**, no caderno. Ou à mão:
copia [notesbook-calendar.css](../snippets/notesbook-calendar.css) para a pasta
`.obsidian/snippets` do vault e liga-o no Obsidian (**Settings → Appearance → CSS snippets**); um clique em qualquer
sítio do cartão de um dia abre então a nota dele. O mesmo snippet faz de cada hábito de hoje uma etiqueta (os feitos
na cor de destaque) e mantém inteira cada parte das linhas do dia, e faz cartões do ⏳ em curso e das áreas, tantos por
fila quantos couberem, em qualquer ecrã (nunca uma fila para deslizar). Nas notas diárias também esconde as
propriedades que o NotesBook guarda para si, e não deixa as listas da agenda saírem do ecrã no telemóvel. No
telemóvel, precisa que a sincronização do vault leve também a pasta `.obsidian`, e do snippet ligado lá.

**A sequência e o recorde de cada hábito na Home:** com estas linhas, cada atualização escreve uma linha por hábito:
os dias seguidos até hoje (🔥) e o recorde, das notas diárias dos últimos três anos, pela regra "feito quando" do
próprio hábito e os seus dias de descanso (um hábito com meta semanal conta semanas). Quando a sequência de agora é o
recorde, leva um 🏆. Uma Home feita por Corrigir, na verificação do vault, já as tem.

```
%% vault-sync:start habits %%
%% vault-sync:end habits %%
```

```markdown
> [!success] 🔥 Sequências
> - **Read** · 🔥 12 dias · recorde 30 dias
> - **Craft** · 🔥 4 semanas · recorde 4 semanas 🏆
```

## Kits

Uma convenção para jogos, cursos e manuais que vêm com um PDF: vê [Kits](kits.md).

## Liveplays

Para os jogos de mesa a que **assistes** (no YouTube, na Twitch…), uma nota para cada um, com o endereço e os teus
comentários, tenha um episódio ou cinquenta. Guarda-a na pasta do sistema:

```text
RPG/Moonfall/
├── Moonfall.md                  ← a nota do sistema
└── Liveplays/
    └── The Long Night.md        ← do modelo Liveplay
```

Não és tu que crias a nota: o NotesBook fá-la, na pasta `Liveplays` do sistema, quando fazes uma destas coisas.

- **Junta-o no caderno,** no **Hoje**: escolhe **Vi um actual play** ou **Ouvi um actual play**, escreve o título e escolhe
  o jogo. No telemóvel também.
- **Escreve-o no `watching` do dia,** com o sistema e um traço: `[[Moonfall - The Long Night]]` (qualquer dos lados
  primeiro). A atualização seguinte cria a nota, a contar desse dia. Para ficar também com o endereço, cola lá o
  endereço do vídeo, ou a seguir ao nome (`Moonfall - The Long Night https://youtu.be/…`): é lido como um partilhado
  (abaixo), e a lista passa a ter a ligação para a nota. Um endereço que não é de um liveplay fica como está.
- **Partilha ou captura o endereço** (vê [Captura rápida](#captura-rápida)). Uma ligação do YouTube ou da Twitch é de
  um liveplay quando o título ou a descrição tem o nome de um dos teus sistemas, e o vídeo diz que é um jogo a ser
  jogado: um número de episódio, "actual play", "liveplay", "one-shot", "campaign". Um resumo, uma reação, uma crítica
  ou um trailer não o são. O endereço, o canal (o do YouTube) e o episódio são preenchidos, com o dia em que o
  partilhaste como o dia em que o viste. **Os episódios seguintes vão para a mesma nota** quando o título tem o mesmo
  nome; um endereço que já lá está não é junto duas vezes.
- **Uma ligação que ele não reconhece** vai para a Inbox, como qualquer outra: um vídeo que não diz o sistema, por
  exemplo, ou cuja descrição fala de vários. Para a teres como liveplay, em qualquer site, dá à captura um título como
  o de cima: `Moonfall - The Long Night`.

No caderno chamam-se **Actual plays**, e estão na estante com os teus filmes e livros. Uma nota numa pasta `Liveplays`
conta como um mesmo sem `type: liveplay`.

**Os teus sistemas** são as notas com o mesmo nome da sua pasta, e com esse nome também na propriedade `system`:
`RPG/Moonfall/Moonfall.md` com `system: Moonfall`. Sem isso, o NotesBook não sabe para onde vai um liveplay.

Para mudar com que começam as notas, a verificação do vault oferece o modelo **Liveplay** (um ponto ℹ️: é opcional;
sem ele, são iguais). Tem:

- **Propriedades:** `system`, `channel`, `link` (o vídeo ou a playlist), `status` (quero, a ver, visto, desisti),
  `episode` (o último que viste), `start`, `end` e `rating`.
- **▶ Ver**, por baixo do título: abre o `link`, quando há um (precisa do plugin Dataview).
- **Onde parei**, para o episódio e o minuto.
- **Episódios:** um bloco para cada um, com o seu endereço, o dia em que o viste e os teus comentários. Um vídeo único
  tem só um.
- **O que achei**, e **Ideias para os meus jogos**.

Para listares os liveplays de um sistema na nota dele, junta lá um título e este bloco Dataview (precisa do plugin
Dataview). Encontra os que estão na pasta da nota e nas pastas dentro dela, por isso as mesmas linhas servem para
todos os sistemas:

```dataview
TABLE WITHOUT ID file.link AS "Liveplay", channel AS "Canal", status AS "Estado", episode AS "Episódio", rating AS "Avaliação", elink(link, "▶") AS "Link"
WHERE type = "liveplay" AND startswith(file.folder + "/", this.file.folder + "/")
SORT start DESC
```

Assistir não é jogar: um liveplay não conta como uma das sessões do jogo. Depois de ter nota, põe a ligação para ela,
pelo nome, no `watching` de qualquer dia, ou no `listening` quando o ouviste. Um nome sem nota e sem sistema passa a ser um filme ou uma série na pasta
dos media.

## Cópias de conflito

Quando uma nota muda em dois dispositivos antes de sincronizarem, a sincronização guarda as duas versões: a segunda
como uma cópia, tipo `2026-12-01.sync-conflict-20261201-142501-ABCDEFG.md` (Syncthing) ou
`2026-12-01-DESKTOP-ABC123.md` (alguns serviços na nuvem). Acontece mais quando mudas a nota do dia no telemóvel
enquanto o PC a atualiza.

Na atualização seguinte, o NotesBook junta a cópia de uma nota diária à nota: fica o que escreveste, preencheste ou
marcaste dos dois lados, e os valores que ele próprio escreve (passos, sono, agenda) voltam a ser escritos. Depois tira
a cópia do vault, para a pasta conflict-copies da pasta de estado, com a nota como estava antes. Quando os dois lados
mudaram a mesma linha, não sabe qual queres: a cópia fica onde está, e a linha de estado diz qual é. A nota de hoje não
é criada enquanto existir uma cópia dela sem ela. Quando a app do telemóvel e o PC criaram os dois a nota de hoje antes
de sincronizarem, ambas partiram do modelo, e fica o que escreveste de cada lado.

Com o Syncthing, a cópia de qualquer outra nota é juntada à nota da mesma forma: fica o que mudou de cada lado. Para
saber o que cada lado mudou, o NotesBook guarda as últimas versões de cada nota na pasta de estado (`note-versions`), só
neste PC. Uma cópia que não consegue juntar fica ao lado da nota, e a linha de estado diz qual é. A cópia de uma revisão também é juntada (vê
[A revisão semanal](#a-revisão-semanal)). Outras notas com o nome do dia, como
`2026-12-01 Dentist.md`, não são cópias. Vê [Resolução de problemas](troubleshooting.md).
