# Definições do Obsidian

Só se usares o Obsidian: o NotesBook funciona sem ele. O caminho mais fácil é **Definições → Obsidian**, no caderno:
mostra o que falta, acerta as definições do Obsidian, liga os plugins já instalados e abre os outros no Obsidian para os
instalares. A **Verificação do vault** também verifica tudo o que está abaixo, mas só lê as definições do Obsidian. Os nomes das pastas e dos modelos aqui são os
normais; usa os teus, de **Pastas e notas**.

Para o que lá fazes no dia a dia, vê [Usar o NotesBook no Obsidian](obsidian.md).

Os menus do Obsidian aparecem aqui em inglês.

## O que o caderno faz, e o que fazes tu

Em **Definições → Obsidian**:

- **As definições do Obsidian:** a lista mostra o que está diferente, e como está agora. Tira o visto ao que quiseres
  deixar como está. Fica uma cópia das definições antigas em `%LOCALAPPDATA%\notesbook-os\backups`. Se o Obsidian
  tiver este caderno aberto, fecha-o primeiro.
- **O aspeto do NotesBook:** os dias, os hábitos e a agenda em cartões, e o título de uma nota só uma vez. É um snippet
  CSS chamado `notesbook-calendar`: desliga-o no Obsidian, em **Settings → Appearance → CSS snippets**, se preferires
  tudo simples.
- **A pasta:** da primeira vez és tu que a abres, com **Open folder as vault**, no Obsidian.
- **Os plugins:** só aparecem os que as tuas notas usam. **Instalar** abre o plugin no Obsidian, e é lá que o instalas e
  ligas: os plugins são programas de outras pessoas, por isso o NotesBook nunca os descarrega. Da primeira vez, o
  Obsidian mostra antes **Exit Restricted mode**: se concordares, escolhe-o e carrega outra vez em **Instalar**.
- **As notas e os modelos** que faltem: vês quais são antes de serem juntos.

## Plugins da comunidade

Settings → **Community plugins** → desliga o Restricted mode se ele perguntar → **Browse**, e depois instala e liga:

- **Homepage**: põe como página inicial a tua nota Home (`Home`).
- **Dataview**: usado pelas notas principais, pelas notas de media e pelos kits.
- **Heatmap Tracker**: os mapas de calor dos hábitos, na nota dos hábitos.
- **Advanced URI** (recomendado quando a sincronização do vault tem um comando, como o Git; com o Syncthing não é
  preciso): deixa o **Abrir a Home** da app do telemóvel correr também esse comando, como o **Commit-and-sync** do plugin
  Git. A verificação do vault só o lista nesse caso.
- **Meld Encrypt** (opcional): para cifrar partes privadas das notas.

### A sincronização do vault

Para a app do telemóvel, o vault sincroniza-se entre o PC e o telemóvel com o que estiver em **Sincronização do
vault** (ecrã Geral): o **Syncthing** no PC e no telemóvel, o plugin **Git**, ou outra coisa. O Syncthing sincroniza
em segundo plano; os plugins só sincronizam **enquanto o Obsidian está aberto**, de cada lado: vê [App do
telemóvel](phone-app.md), "Como o vault chega ao telemóvel", e [Resolução de problemas](troubleshooting.md).

## Plugins de base e definições

Settings → **Core plugins**: liga **Templates** e **Daily notes**. Depois:

- Settings → **Templates** → Template folder location: `Templates`.
- Settings → **Daily notes**:
  - New file location: `Daily`
  - Date format: `YYYY-MM-DD`
  - Template file location: `Templates/Daily`
  - **Open daily note on startup: desligado.** É o NotesBook que cria as notas diárias; se o Obsidian também as
    criasse, haveria duplicados e cópias de conflito.
- Settings → **Files and links** → Default location for new notes: **In the folder specified below** → `Inbox`.
- Settings → **Files and links** → **Automatically update internal links: ligado.** A agenda tem uma ligação para a
  nota de cada evento, e o NotesBook só atualiza a agenda de hoje: quando moves ou mudas o nome da nota de um evento,
  é o Obsidian que atualiza as ligações nas notas dos dias passados.
- Para os [kits](kits.md) (opcional): Settings → **Files and links** → Default location for new attachments → **In
  subfolder under current folder** → `_files`.

Faz o mesmo no telemóvel: as definições do Obsidian sincronizam-se com o vault, mas confirma-as uma vez.

Para veres as definições de todos os plugins, ou para as comparares com as de outro PC, usa **Plugins do Obsidian** e **Exportar
definições** no ecrã Geral: vê [Mudar para outro PC](settings.md#mudar-para-outro-pc).

## Notas e pastas de que o NotesBook precisa

A verificação do vault lista o que falta, e quase tudo tem um botão **Corrigir**: mostra exatamente o que vai fazer,
só faz isso depois de confirmares, e guarda primeiro uma cópia de cada ficheiro (em
`%LOCALAPPDATA%\notesbook-os\backups`). Quase sempre só junta. Algumas vezes muda uma linha que o NotesBook escreveu antes, e a
pré-visualização mostra a linha antes e depois.

- **O modelo da nota diária** (`Templates/Daily.md`): uma propriedade para cada hábito (e as do nível e `_manual`
  dele), as listas `reading`, `watching`, `playing` e `listening`, a lista `making` (os projetos em que trabalhaste),
  e depois as duas linhas `%% vault-sync:start agenda %%` e `%% vault-sync:end agenda %%`. O NotesBook só preenche
  propriedades que já existam na nota.
- **O modelo dos eventos** (`Templates/Calendar event.md`), com as propriedades (`date`, `time`, `location`,
  `calendar`, `event_id`, `event_status`) e os marcadores `evento`.
- **A nota dos hábitos** (`Habits.md`), com os objetivos dos hábitos e os limites dos níveis como propriedades, e um
  bloco Heatmap Tracker para cada hábito de caixa de marcar ou de número.
- **A nota Home** (`Home.md`), os modelos da revisão semanal e dos media, e a nota principal dos media.
- **A pasta das tarefas** (`Tasks`, ou `✅ Tarefas` num caderno feito aqui), para as notas das listas de tarefas. Se faltar a nota de uma lista, o NotesBook
  cria-a.
- **Cada pasta que a regra de um calendário usa.** É criada com a primeira nota que vai para lá. Até isso, a
  verificação do vault diz que falta.
- **Os modelos das notas mensais** (`Templates/Health month.md`, `Templates/Training month.md`): a
  preparação cria-os quando escolhes lá a Saúde. Se não, escreve-os tu; qualquer nota serve.

Um nome de propriedade com dois pontos escritos nele (`"goal:"`) não pode ser lido: a verificação do vault encontra-o
no modelo e nas notas diárias, e Corrigir muda-lhe o nome (só o nome muda; o valor fica).
