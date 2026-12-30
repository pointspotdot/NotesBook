# Pastas, notas e hábitos

O NotesBook não conta com uma arrumação certa do teu vault. Tudo o que encontra ou cria está num caminho definido por
ti: é a **estrutura do vault**, no ecrã **Pastas e notas** das definições. Os teus **hábitos** definem-se no ecrã **Hábitos**.

## Pastas e notas

![O ecrã Pastas e notas](../images/structure.png)

Os caminhos são relativos à pasta do vault, com `/` entre pastas. Estes são os que o NotesBook
usa numa pasta que já tem notas. Um caderno feito na preparação tem outros, na língua dele e com emoji:

| O quê | Normal | Para que serve |
|---|---|---|
| Pasta das notas diárias | `Daily` | Onde se cria a nota de hoje. |
| Nome do ficheiro da nota diária | `YYYY-MM-DD` | Como no plugin Daily notes do Obsidian (moment.js). Uma `/` cria subpastas: `YYYY/MM/YYYY-MM-DD`. |
| Modelo da nota diária | `Templates/Daily.md` | As notas diárias novas são feitas a partir dele. Tem os marcadores da agenda e uma propriedade para cada hábito. |
| Pasta dos modelos | `Templates` | Como está no plugin Templates do Obsidian. As tarefas com etiqueta que lá estiverem nunca são sincronizadas. |
| Inbox | `Inbox` | Onde o Obsidian põe as notas novas, e para onde vão normalmente as notas dos eventos. |
| Pasta das tarefas | `Tasks` | As notas das listas de tarefas sincronizadas. |
| Modelo dos eventos | `Templates/Calendar event.md` | As notas dos eventos são feitas a partir dele. |
| Nota dos hábitos | `Habits.md` | As propriedades dela são os objetivos dos hábitos e os limites dos níveis; mostra os mapas de calor. |
| Nota Home | `Home.md` | A página inicial do vault: é a que abre com **Open Home**, no ícone junto ao relógio, e com **Abrir a Home**, na app do telemóvel. |
| Pasta e modelo da revisão semanal | `Reviews`, `Templates/Weekly review.md` | A revisão da semana (pasta vazia: sem revisão). |
| Modelos das revisões mensal e anual | `Templates/Monthly review.md`, `Templates/Yearly review.md` | A revisão de cada mês e de cada ano, na pasta das revisões (vazio: não há desse tipo). |
| Projetos parados depois de (dias) | `30` | A revisão lista os projetos em curso cuja nota não muda há mais tempo do que isto. |
| Pasta, nota principal e modelo dos media | `Media`, `Media/Media.md`, `Templates/Media.md` | As notas de filmes, livros, séries, jogos e do que ouves, e a nota que as lista. A nota de um artista musical pode ter o seu próprio modelo, `Artist.md`, na pasta dos modelos. |
| Pasta das pessoas | `People` | Usada pelas notas de media, para mostrar com quem estavas. |
| Pasta das issues do Linear | nenhuma | É para lá que vão uma nota para cada issue aberta do Linear e o quadro delas (vê [Linear](linear.md)). Vazio: não são criadas. |
| Registo de treino | `Health/Training/YYYY-MM Training.md`, de `Templates/Training month.md` | Uma nota mensal dos teus treinos, lida para os hábitos; criada todos os meses quando tem modelo. Com os marcadores `training`, recebe as sessões do mês e uma entrada por cada dia que o telemóvel registou (vê [Como funciona](how-it-works.md#o-mês-do-registo-de-treino)). |
| Notas mensais | `Health/YYYY-MM Health.md`, de `Templates/Health month.md` | Outras notas criadas no início de cada mês (junta-as ou tira-as). Com os marcadores `health`, a saúde do mês é escrita nelas (vê [Como funciona](how-it-works.md#a-saúde-do-mês)). |
| Nota da medicação | nenhuma | Opcional: as linhas `### YYYY-MM-DD · …` dela são as mudanças de medicação que a saúde do mês lista. |
| Ciclo | desligado | A propriedade das notas diárias que marca um dia do período, e/ou os períodos do telemóvel (Do telemóvel): vê o ciclo menstrual em [Como funciona](how-it-works.md). |
| Pasta e ficheiros da app do telemóvel | `Health/Phone` | Onde a app do telemóvel escreve os ficheiros (vê [App do telemóvel](phone-app.md)). |

Um erro, como um caminho fora do vault ou um formato de nome sem o dia, é recusado ao lado do campo. Uma pasta ou um
modelo que ainda não está no vault dá um ⚠️ que não impede de guardar; a verificação do vault também o mostra.

O NotesBook só cria uma pasta quando escreve uma nota que vai para lá. As outras, como uma vazia para mais tarde, cria-las tu
no Obsidian ou com **+ Novo separador**. **Corrigir**, na verificação do vault, cria os modelos e as
notas de que ele precisa (os modelos da nota diária e dos eventos, a nota dos hábitos, a Home, os modelos das revisões
e dos media), mostrando primeiro cada um. Os modelos das notas mensais vêm com a preparação, quando
escolhes lá a Saúde. Se não, escreve-os tu: qualquer nota serve, e
`{{date:MMMM YYYY}}` põe o mês.

**Os modelos** são preenchidos como faz o plugin Templates do Obsidian: `{{title}}` é o nome da nota nova, `{{date}}`
o dia dela (nas notas mensais, o dia 1), `{{time}}` a hora atual, e `{{date:FORMAT}}` / `{{time:FORMAT}}` recebem um
formato do moment.js. Os nomes dos meses e dos dias ficam em inglês.

### O NotesBook.json

O serviço escreve o `NotesBook.json` na raiz do vault sempre que mudam as definições da app do telemóvel: a pasta e os
nomes dos ficheiros, os tipos de dados que os teus hábitos usam, a nota Home, a língua, e o que precisa de atenção no
PC. A app do telemóvel lê-o lá, por isso tem de se sincronizar com o vault. Não o edites: o NotesBook volta a
escrevê-lo.

### Os nomes das propriedades

Quando o NotesBook cria as tuas definições, escolhe os nomes das propriedades que escreve nas notas dos eventos
(`date`, `time`, `location`, `calendar`, `event_id`, `event_status`; em português, `data`, `hora`, `local`,
`calendario`, `evento_id`, `estado_evento`) pela língua que escolheste. Depois ficam sempre os mesmos, para as notas
que já existem continuarem a funcionar se mudares a língua mais tarde.

## Hábitos

Cada hábito é uma **propriedade da nota diária**. O valor vem do que escreves na nota, da app do telemóvel (Health
Connect), ou do registo de treino. Estes são os habituais; a preparação pergunta quais queres:

| Hábito | Propriedade | De onde vem | Feito quando |
|---|---|---|---|
| Read | `read` | escrito (uma caixa de marcar) | marcado |
| Water | `water` | escrito, ou o total de água bebida do telemóvel (L) | pelo menos `water_goal` (1.5) |
| Steps | `steps` | o total diário do telemóvel | pelo menos `steps_active` (6100); níveis em `steps_level`: 1 a partir de `steps_active`, 2 a partir de `steps_power` (8400) |
| Exercise | `exercise` | um treino nesse dia, do telemóvel | marcado |

Muda-os, tira-os ou junta os teus no ecrã **Hábitos**. Cada hábito tem:

- **Nome** (o que aparece nos ecrãs) e **propriedade** (na nota diária).
- **Tipo:** caixa de marcar, número ou texto.
- **De onde vem o valor**, um ou mais:
  - **Escrito na nota**;
  - **Telemóvel (Health Connect)**: passos, exercício, sono, água bebida, peso, batimento em repouso, distância,
    calorias ativas, minutos de meditação, variabilidade do batimento, gordura corporal ou andares subidos, com a
    forma de resumir o dia (o total, a duração, o último valor, a média, ou se houve algum). O exercício pode ser
    filtrado pelo nome do treino ou pela app que o registou;
  - **O registo de treino**: um dia com uma entrada no registo de treino.
  - **Media na nota do dia**: um dia com alguma coisa na lista da nota para um tipo que escolhes: um livro em
    `reading`, um filme ou uma série em `watching`, um jogo ou um RPG de mesa em `playing`, um artista, um álbum ou um
    podcast em `listening` (com nota ou sem ela); na lista antiga `media`, uma ligação para uma nota desse tipo. Com **Read**
    a seguir os livros e a ser escrito na nota, a caixa fica marcada num dia em que pões um livro em `reading`, e uma
    marca tua continua a contar.
  - **Projetos na nota do dia**: um dia com um projeto na lista `making` da nota (vê
    [Projetos](projects.md#os-dias-em-que-trabalhaste-nele)): um hábito **Craft** fica marcado num dia em que
    trabalhaste no cachecol.
  - **Uma tarefa**: escolhe uma das tarefas das tuas listas, como "Vitaminas" a repetir-se todos os dias. Marca-a no
    Google Tasks, no NotesBook ou na nota do dia, e o hábito fica marcado nesse dia. É encontrada pelo título: se mudares
    o nome da tarefa, volta a escolhê-la aqui.
- **Com mais de um valor, usar:** o mais alto, a soma, ou "qualquer" (nas caixas de marcar: marcado se algum estiver).
- **Feito quando:** marcado, preenchido, pelo menos o objetivo, no máximo o objetivo, ou igual ao objetivo. É o que
  usam a revisão semanal ("Read 5/7") e os mapas de calor.
- **Um hábito a evitar:** uma caixa de marcar, feito quando **não está marcada**. Marca-a num dia em que fizeste a
  coisa ("Açúcar"), e os dias sem ela são os feitos: as revisões e as sequências da Home contam os dias seguidos sem
  ela, e uma sequência nunca está em risco (um dia por marcar ao fim da tarde já está feito). Um dia sem nota diária
  não conta. O mapa de calor continua a mostrar os dias marcados, os que a fizeste.
- **Meta:** todos os dias, ou um número de dias por semana (1 a 6). Com uma meta semanal, a semana (de segunda a
  domingo) está feita quando o hábito é feito nesse número de dias: a revisão semanal diz se foi ("Craft `··✓·✓✓·` 3/7
  · objetivo 3 por semana ✓ · 4 semanas seguidas"), as revisões mensal e anual contam as semanas inteiras que a
  cumpriram e a maior série delas, e uma sequência em risco é de semanas (vê [As definições](settings.md)).
- **Dias de descanso:** dias da semana em que o hábito descansa (o fim de semana, por exemplo). Num deles, não o fazer
  não interrompe uma sequência nem conta contra: as revisões mostram-no como `-` e contam os dias dentro dos outros
  ("Run 5/5"). Se o fizeres na mesma, conta. Uma nota diária com `rest: true` é um dia de descanso para todos os
  hábitos (um dia de doença, uma viagem): **Dia de descanso**, a seguir aos hábitos no **Hoje**, no PC e no telemóvel,
  escreve-a por ti. No Obsidian, junta a propriedade à nota quando precisares.
- **Mapa de calor:** se o hábito tem um, na nota dos hábitos e no histórico da app do telemóvel. Desligado, o bloco dele
  sai da nota dos hábitos quando guardas; ligado outra vez, volta para o fim da nota. O hábito continua a contar nas
  revisões, nos dias seguidos e em todo o lado.
- **Na página da Saúde:** mostra lá o hábito com os últimos 7 dias, e na nota de saúde do mês. Os números, e os hábitos
  que vêm do telemóvel ou do registo de treino, começam com isto ligado.
- **Uma nota com uma parte para cada dia** (opcional): uma nota tua para seguires um dia de cada vez, como um curso ou
  trinta leituras curtas, com um título `##` para cada parte. Escolhe-a, e o dia para que é a primeira parte. O **Hoje**,
  no PC e na app do telemóvel, e o topo da nota do dia no Obsidian passam a mostrar a parte do dia: o título, que a abre,
  e a primeira citação, ou o primeiro parágrafo quando não tem nenhuma. Uma parte fica até fazeres o hábito; no dia
  seguinte vem a próxima, por isso um dia em falta não salta nenhuma. Depois da última vem outra vez a primeira.

  ```markdown
  ## Dia 1 · Começa pequeno
  Para começar, uma página chega.

  > **Lembrete de hoje:** uma página conta.

  ## Dia 2 · Vai à rua
  ```
- **Níveis** (opcional): níveis com nome, cada um atingido a partir de um limite (ou abaixo dele). O nível atingido
  escreve-se como um número (0 nenhum, 1 o primeiro nível…) numa propriedade própria, para um mapa de calor com um tom
  por nível.

**Os objetivos e os limites** são propriedades da nota dos hábitos, como `water_goal: 2`, lidas em cada atualização. O
número no ecrã Hábitos só é usado enquanto a nota não tiver a propriedade; a linha de estado di-lo nesse caso.

### Quem escreve o quê

- Um hábito que é **só escrito** é teu: o NotesBook nunca o muda.
- Um hábito com uma **origem automática** (o telemóvel, o registo de treino) é escrito pelo NotesBook, na nota de hoje
  e nas dos últimos 7 dias, e só quando o valor mudou. Se também puder ser escrito, o que escreves vai em
  `<property>_manual` (por exemplo `water_manual`), que o NotesBook só lê e junta ao valor automático.
- **Um valor que escrevas numa propriedade automática nunca se perde:** o NotesBook passa-o para `<property>_manual`,
  volta a calcular, e di-lo na linha de estado.
- Um dia sem dados fica vazio, nunca 0.

O NotesBook só preenche propriedades que já existam na nota. **Corrigir**, na verificação do vault, junta as
propriedades de cada hábito ao modelo da nota diária, os objetivos à nota dos hábitos, e um bloco Heatmap Tracker para
cada hábito de caixa de marcar ou de número.

**O sono** conta no dia em que acordas: o sono da noite, não as sestas. Uma noite sem dados (o relógio estava a
carregar) não interrompe a sequência nem a aumenta. Se souberes quanto dormiste, escreve as horas na nota.

Quando um hábito usa um tipo de dados novo do telemóvel, abre a app do telemóvel uma vez e permite-o em **Health
Connect permissions**.
