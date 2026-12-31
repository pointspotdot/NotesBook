# As definições

Clica com o botão direito no ícone junto ao relógio → **Settings**, ou usa **NotesBook settings** no menu Iniciar (que
também arranca o NotesBook se ele não estiver a correr). As definições abrem numa janela própria, servida pelo
NotesBook só neste PC. Como as definições do próprio Obsidian, têm uma lista de ecrãs ao lado. Alt+seta para a
esquerda volta atrás, e F5 abre a página outra vez.

### A janela das definições

A janela usa o WebView2 da Microsoft, o motor do Microsoft Edge, que vem com o Windows e é mantido em dia pelo Windows
Update. Está separada do teu browser:

- **O seu próprio perfil privado.** Não partilha cookies, histórico, palavras-passe guardadas nem extensões com o teu
  browser, e as extensões dele não conseguem ver as tuas definições. Não preenche nem guarda palavras-passe ou
  formulários.
- **Só a página do NotesBook.** Não mostra mais nada além da página do próprio NotesBook neste PC. Qualquer outra
  ligação (uma página de ajuda no GitHub, uma versão) abre no teu browser, e as ligações para as tuas notas abrem o
  Obsidian. O início de sessão da Google também abre no browser, como a Google quer.
- **Uma só janela.** **Settings** outra vez traz a janela aberta para a frente, no ecrã que pediste (se o Windows
  mantiver outro programa à frente, o botão do NotesBook na barra de tarefas pisca).
- **Onde a deixaste.** Abre com o tamanho e no sítio que tinha, também num segundo ecrã, e maximizada se estava assim.
  Quando esse ecrã não está ligado, abre ao centro.

Se faltar o WebView2 (faz parte do Windows 11 e do Microsoft Edge), as definições abrem no browser, num separador. Se
preferires o browser, escolhe-o em **Definições → Aspeto**, em **Abrir em**: a partir daí, o NotesBook abre lá.

### Um endereço próprio no browser

O endereço que o ícone abre muda sempre que o NotesBook arranca, por isso não dá para o guardar. Para teres um que dê,
escolhe **Lembrar o browser** em **Definições → Aspeto**. O caderno abre no browser em `http://notesbook.localhost`, e
podes fazer dele um favorito, a página inicial do browser ou um link numa nota tua no Obsidian. Não se configura nada no Windows.

- **Outro browser:** abre lá o endereço e ele diz como entrar. Para o lembrar, abre lá o caderno pelo ícone, com **Abrir
  em** em **Browser** e esse browser como o que o Windows usa, e escolhe o botão outra vez.
- **Com um número no fim:** quando outro programa já usa o sítio habitual, o endereço é
  `http://notesbook.localhost:31130`. Guarda o que o ecrã mostra.
- **Quem o pode abrir:** quem usar esse browser na tua conta do Windows, sem o ícone. Num PC partilhado, não o ligues:
  com o NotesBook parado, outro programa do PC podia ficar com o endereço.
- **Para o desligar:** **Esquecer os browsers**, no mesmo sítio. Um que não seja usado durante 400 dias é esquecido sozinho.

Só funciona com o NotesBook a correr: logo depois de o PC ligar, pode demorar uns segundos.

### Só como serviço, com o Obsidian

Se lês e escreves as tuas notas no Obsidian, o NotesBook pode ficar por trás dele. Em **Definições → Aspeto**, em
**Usar**, escolhe **Só como serviço, com o Obsidian**:

- O NotesBook continua a sincronizar, a preencher o dia e a mandar avisos, como antes.
- A janela dele tem só as Definições, sem os separadores do caderno. Uma ligação para uma nota abre o Obsidian.
- O duplo clique no ícone ao lado do relógio, ou **NotesBook** no menu Iniciar, abre o Obsidian. Com o botão direito
  tens também **Abrir a nota de hoje** e **Definições**.
- Os avisos abrem a nota no Obsidian.

Escolhe lá **Como o meu caderno** para teres o caderno de volta, como o deixaste. A app do telemóvel fica como está. Num
PC sem o Obsidian, abrem as Definições.

## No caderno

Com o caderno ligado, como o instalador o deixa, as definições estão em **Mais**, ao fundo dos separadores, por assunto. Os ecrãs descritos
abaixo são os mesmos, nestes sítios:

- **Definições → Início**: como estão as coisas, o que precisa de ti e a versão, com o **Resumo** e os **Primeiros passos**.
- **Definições → Aspeto**: a língua, o tema, como usas o NotesBook, os separadores e os modelos.
- **Definições → Contas**: aquilo a que o NotesBook se liga: o **Google**, com as contas, os **Calendários** e as
  **Tarefas** lá dentro, e o **Linear**.
- **Definições → Obsidian**: o que falta para o Obsidian abrir as mesmas notas, e a **Verificação do vault**.
- **Definições → Hábitos**, **Definições → Revisão da semana**, **Definições → Avisos** e **Definições → Telemóvel**.
- **Definições → Avançado**: as pastas e notas, as apps de media, o Geral, mudar de PC e o registo.
- **Definições → Ajuda**: as perguntas e estes guias.

A caixa no topo procura uma definição pelo nome, ou por outra palavra para a mesma coisa, e também na ajuda. **Sobre este
ecrã**, no topo de um ecrã, tem a explicação dele. A página **Hoje** do caderno fica no lugar do ecrã Hoje descrito abaixo.

## Os ecrãs

- **Primeiros passos:** o que falta preparar, por ordem (vê [Primeiros passos](getting-started.md)).
- **Hoje:** o dia num relance: os teus hábitos, os eventos e as tarefas de hoje, os projetos e os media em curso, e
  ligações para as notas do dia, da semana e do mês (abrem no Obsidian). Só mostra o dia: marca as tarefas e preenche
  os hábitos na nota de hoje, e eles aparecem aqui em menos de um minuto. Os eventos e as tarefas vêm da última
  atualização, cuja hora está em baixo; depois de o NotesBook arrancar, aparecem quando ele tiver lido a Google. **Today**,
  no menu do ícone, abre-o.
- **Resumo:** o estado de cada conta, a última atualização e o que precisa de atenção, a última sincronização do
  telemóvel, a contagem da verificação do vault, e a versão (a deste PC, e a da app do telemóvel quando está em uso),
  com **Atualizar agora** quando há uma nova, e uma nota quando saiu uma app do telemóvel mais nova. Cada ponto leva
  ao ecrã onde se resolve.
- **Google:** uma tabela das contas Google, uma linha para cada (o nome e o email, o estado, quando a sessão expira, e
  uma ligação para as Tarefas dela), com a única ação que faz sentido:
  - **Ligada:** quando a sessão expira (enquanto a app da Google está em Testing), e **Desligar** (revoga e apaga a
    sessão, mantém as definições).
  - **Falta uma permissão:** **Dar permissão** inicia sessão outra vez para a juntar.
  - **É preciso iniciar sessão** (expirou ou foi revogada): **Iniciar sessão**.

  **Adicionar conta** e **Remover conta**: vê [Preparar a Google](google-setup.md), "Adicionar outra conta Google".
- **Calendários:** todos os calendários, por baixo do título da sua conta (o email e um resumo; clica nele para fechar
  a conta): se aparece na agenda, o nome que mostra (só do NotesBook: na Google o calendário mantém o seu), e o que os
  eventos dele fazem no vault (sem notas, na Inbox, ou numa pasta; uma nota por série ou por ocorrência). **As regras
  de título**, escritas como frases ("Se o título contém *Book Club* → notas em *Clubs/Book Club*"), mandam alguns
  eventos para outro lado: **+ Regra de título**, por baixo de um calendário, junta uma, e ganha a primeira que
  corresponder; e **Pré-ver os próximos 14 dias** mostra onde ficaria a nota de cada evento que aí vem. Vê [Como
  funciona o NotesBook](how-it-works.md).
  No topo, **Consultas** é o calendário para onde vão as consultas do separador da saúde, e o prefixo dos eventos delas:
  vê [As consultas no calendário](how-it-works.md#as-consultas-no-calendário). Com o ciclo ligado, **Período** é o
  calendário onde estão os dias dele, e o título dos eventos: vê [O período no calendário](how-it-works.md#o-período-no-calendário).
  **Treinos** é o calendário para onde vão os teus treinos: vê [Os treinos no calendário](how-it-works.md#os-treinos-no-calendário).
- **Tarefas:** por baixo do título de cada conta (que se fecha, como em Calendários), o interruptor **Tarefas** e as
  listas de tarefas dela: sincronizada ou não, a etiqueta (`#gtask/<tag>`), a nota, e se se repete. Com as tarefas
  desligadas, as tarefas da conta não estão na agenda e nada é enviado para as listas dela. **Sincronizar listas
  novas** sincroniza as listas criadas mais tarde nessa conta, à medida que aparecem, cada uma com uma etiqueta e uma
  nota-espelho a partir do nome (para uma conta em que outra ferramenta cria uma lista por assunto, por exemplo). Ao
  ligá-lo, marcam-se as listas que lá estão agora; desmarca as que quiseres deixar de fora, e elas ficam de fora.
  Mudar mais tarde o nome de uma lista na Google não muda a etiqueta nem a nota.
- **Linear:** uma chave da API só tua, para que as tuas issues do Linear apareçam na agenda, e **Uma nota para cada
  issue**, que cria as notas e o quadro delas (vê [Linear](linear.md)).
- **Pastas e notas:** onde estão as coisas no vault, em grupos que se fecham (a linha de cada um diz o que está
  definido, ou Desligado; um grupo com um aviso abre-se e mostra quantos): vê [Pastas e notas e
  hábitos](vault-roles-and-habits.md).
- **Hábitos:** os teus hábitos, uma linha para cada (o tipo, de onde vem o valor e quando está feito); clica num para
  o editar. Vê [Pastas, notas e hábitos](vault-roles-and-habits.md).
- **Apps de media:** os teus perfis em apps de media (livros, filmes, séries, jogos, música), listados na nota principal dos
  media: uma linha para cada, com **Abrir ↗** para confirmar o endereço. As apps habituais (StoryGraph, Letterboxd,
  Serializd…) estão a um clique: acaba o endereço com o teu nome de utilizador.
- **Notificações:** que tipos de aviso aparecem (no ícone junto ao relógio e no menu dele, no Resumo e na app do
  telemóvel), em grupos que se fecham, como em Pastas e notas: avariado (vermelho), por fazer (amarelo) e pronto
  (azul), com a linha de cada um a dizer quantos aparecem. A definição própria de um tipo está na linha dele (os dois
  limites do telemóvel, os dias e a hora de uma sequência em risco, a procura diária de versões novas). O último grupo
  é o das notificações do Windows e do resumo da manhã.
- **Geral:** a pasta do vault, a **Cópia de segurança** (vê Uma cópia de segurança do vault, abaixo), a língua do que o NotesBook escreve, o intervalo entre atualizações, o ícone junto ao
  relógio, a **Sincronização do vault** e o seu **Comando de sincronizar já** (como o vault chega ao telemóvel: vê
  [App do telemóvel](phone-app.md)), a pasta do APK, e o cliente OAuth da Google (o segredo mostra **definido** ou **por
  definir**; pode ser substituído, nunca mostrado). Por baixo, **Exportar definições** e **Importar definições** (vê
  Mudar para outro PC, abaixo), e os plugins do Obsidian do vault com as definições deles, fechados numa linha que os
  conta.
- **Verificação do vault:** ✅, ⚠️ e ℹ️ para os plugins e as definições do Obsidian e para as notas e pastas de que o
  NotesBook precisa (vê [Definições do Obsidian](obsidian-settings.md)). Os totais estão no topo; em cada grupo, o que
  precisa de alguma coisa vem primeiro e o que está bem fica fechado. Cada ⚠️ diz como se corrige, e **Corrigir** ou **Corrigir
  tudo** trata do que se pode fazer em segurança (vê abaixo).
- **Telemóvel:** três cartões, cada um com uma marca a dizer como está: a **app do telemóvel** (a última
  sincronização, se os ficheiros dela estão a chegar a este PC, a versão; e, até ter sincronizado uma vez, os passos
  para a preparar), **o Obsidian neste PC** (com um plugin de sincronização, as notas do serviço só chegam ao
  telemóvel enquanto ele está aberto; quando está fechado, **Abrir o Obsidian** abre-o), e **a app** (o código QR da
  última versão, e **Copiar a app**, que copia a que foi feita neste PC para a pasta do APK).
- **Registo:** o fim do registo do NotesBook (as últimas 500 linhas) numa tabela com a hora, o nível e a mensagem, o
  mais recente em baixo, lido outra vez a cada 10 segundos enquanto o ecrã está aberto. Os pormenores de um erro estão
  na mensagem dele. Cada dia começa com a sua linha, e cada arranque do serviço tem a marca INÍCIO. Os avisos e os
  erros estão realçados. **Tudo**, **Avisos e erros** e **Erros** (cada um com quantos) escolhem o que aparece, a
  caixa de procura encontra uma palavra, a pasta do vault aparece encurtada para ‹vault› (a linha inteira vê-se ao
  passar o rato), e **Abrir o ficheiro do registo** abre o ficheiro todo. As mensagens estão em inglês. Vê O registo,
  abaixo.
- **Ajuda:** estes guias, com as secções ao lado (**Nesta página**, numa janela larga) e uma procura em todos eles: um
  resultado abre o guia na secção certa.

![O ecrã Hábitos](../images/habits.png)

**Tema:** em **Definições → Aspeto** com o caderno, ou no fundo da lista dos ecrãs sem ele: **Sistema** (segue o Windows), **Claro** ou **Escuro**.

**O guia ao lado do ecrã:** numa janela larga (maximizada, por exemplo), cada ecrã mostra à direita o que faz e as
perguntas sobre ele destes guias, como a razão por que os calendários não aparecem em Calendários. Clica numa pergunta
para a abrir.

**Guardar:** cada ecrã com definições tem o seu próprio **Guardar**, só para esse ecrã. Cada problema aparece ao lado
do seu campo. As definições anteriores ficam em `config.json.bak`, e o serviço usa as novas na atualização seguinte.
Se as mesmas definições tiverem mudado noutro lado desde que a página abriu, não é possível guardar: abre a página
outra vez. Sair de um ecrã com alterações por guardar pergunta primeiro.

**Segurança:** a página só é servida em `127.0.0.1`, nunca na rede. O endereço que o ícone dá funciona uma vez,
durante um minuto, e passa a um cookie de sessão; os pedidos de outros sites ou sem essa sessão são recusados. Um
browser que escolheste lembrar tem um cookie que dura, e o NotesBook só guarda a impressão digital dele (SHA-256). O
segredo de cliente OAuth nunca é enviado para a página, a não ser dentro de um ficheiro exportado, quando marcas **Incluir
o segredo de cliente OAuth da Google**.

## A verificação do vault e Corrigir

A verificação do vault só lê. **Corrigir** mostra exatamente o que vai juntar a que ficheiro, e não muda nada até
confirmares. Quase sempre só junta o que falta (propriedades no fim das propriedades de uma nota, um par de marcadores com o seu
título, um modelo ou uma nota em falta). Algumas vezes muda uma linha que o NotesBook escreveu antes, como uma lista que ganhou
uma coluna, e a pré-visualização mostra a linha antes e depois. Nunca mexe nas tuas palavras nem nas definições do próprio
Obsidian (`.obsidian`), guarda uma cópia de cada ficheiro que muda em `%LOCALAPPDATA%\notesbook-os\backups`, e recusa
se o ficheiro tiver mudado desde a pré-visualização. Um nome de propriedade com dois pontos escritos
nele (`"goal:"`) não pode ser lido, e Corrigir muda-lhe o nome, mantendo o valor.

## O ícone junto ao relógio

O NotesBook mostra o seu logótipo na área de notificação enquanto corre, com um ponto para a coisa mais urgente que
precisa de ti:

| Ponto | Quer dizer |
|---|---|
| nenhum | A correr, nada para ver. |
| 🔵 azul | Alguma coisa está pronta, como a revisão desta semana ou uma versão nova. |
| 🟠 amarelo | Há alguma coisa a fazer: uma conta por iniciar sessão, um aviso na agenda de hoje, os ficheiros do telemóvel que não chegam a este PC, alguma coisa na verificação do vault. |
| 🔴 vermelho | A última atualização falhou, ou o serviço parou ou não responde. |

Ao passar o rato por cima, vês quando se atualizou pela última vez e o aviso mais urgente. Com o botão direito (sem o
caderno, o menu está em inglês):

- **O que precisa de atenção**, uma linha para cada, no topo: clicar numa abre a nota dela no Obsidian ou o ecrã dela
  nas definições;
- **Today** (o dia, na janela do NotesBook), **Open Home**, **Refresh now**, **Open today's note** (clicar duas vezes
  no ícone faz o mesmo), **Open log**;
- **Accounts**, só quando uma conta precisa de alguma coisa: **<account>: Sign in** ou **<account>: Grant
  permission**;
- **Settings**;
- **Restart NotesBook (updated)**, só quando os ficheiros do próprio NotesBook mudaram enquanto ele corria (um
  `git pull` na pasta dele, por exemplo): o NotesBook que está a correr ainda é a versão antiga até reiniciar. Uma
  notificação di-lo uma vez;
- **Quit**: para o NotesBook até iniciares sessão no Windows outra vez, ou até abrires **NotesBook settings** no menu
  Iniciar, que o arranca outra vez.

**Com o caderno ligado**, o menu é mais curto, está na língua do caderno e abre tudo lá:

- um clique no ícone, ou **Abrir o NotesBook**, traz o caderno para a frente como o deixaste, ou abre-o no Hoje;
- **Nova nota na Inbox…** guarda a nota e não abre nada: uma notificação diz onde ficou, e clicar nela abre a nota;
- **Reiniciar o NotesBook (atualizado)** aparece quando o NotesBook mudou enquanto corria;
- o que precisa de atenção e o resumo da manhã abrem no caderno;
- **Abrir o Obsidian** abre lá o vault, quando este PC tem o Obsidian;
- a nota do dia e a Home não estão no menu, porque o Hoje já as tem, e o registo está em **Definições → Avançado → Registo**.
  **Abrir o registo** volta enquanto o serviço estiver parado;
- **Sair (deixa de sincronizar)** para o próprio NotesBook. Fechar a janela do caderno não.

Cada aviso amarelo ou vermelho mostra uma notificação do Windows, uma vez.

**O resumo da manhã** (desligado, a não ser que o ligues em Notificações, onde se define a hora): uma vez por dia, uma
notificação com o dia: quem faz anos, quantos eventos há hoje e o primeiro, as tarefas para hoje e as atrasadas, e
quantas coisas precisam de atenção. Clicar nela abre a nota de hoje. Vem com a primeira atualização depois da hora marcada, até ao
meio-dia (ou durante uma hora, quando a hora é 11:00 ou mais tarde), por isso um PC ligado às 10:00 ainda a recebe; um
que esteja desligado toda a manhã não a tem nesse dia. Espera por uma atualização que consiga ler todas as contas,
para que um problema de sessão não faça um dia cheio parecer vazio.

**Uma sequência em risco** (amarelo, ligado a não ser que o desligues em Notificações): ao fim do dia, um hábito que
fizeste vários dias seguidos e ainda não hoje aparece no ícone, como "Read: 12 days in a row, not done yet today", com uma
notificação; clicar nela abre a nota de hoje. Aparece das 19:00 à meia-noite para sequências de 3 dias ou mais (ambos
se definem na linha dele), uma vez por dia para cada hábito. A sequência é a da revisão semanal, e "feito" é a regra
do próprio hábito, a partir das notas diárias. Um hábito cujos dados só vêm do telemóvel (os passos, por exemplo)
espera até o telemóvel ter sincronizado nesse dia, para não contar como por fazer só porque os dados de hoje não
chegaram. Um hábito com uma meta semanal está em risco quando todos os dias que faltam na semana, hoje incluído, são
precisos para a cumprir, depois de uma ou mais semanas que a cumpriram: "Craft: 4 weeks in a row, 2 more days this
week". Um dia de descanso (a folga do hábito, ou uma nota diária com `rest: true`) nunca está em risco, e um que ficou
por fazer antes de hoje não interrompe a sequência. O sono também nunca está em risco: ao fim do dia, a noite dele já
passou.

**O Windows 11 põe os ícones novos no menu dos ícones escondidos** (o `^` junto ao relógio). Para o teres sempre à
vista: Definições → Personalização → Barra de tarefas → **Outros ícones do tabuleiro do sistema** → liga-o (está
listado como **Windows PowerShell**, porque o ícone é um script do PowerShell). Ou arrasta-o do menu para a barra de
tarefas.

Para esconder o ícone, desmarca **Ícone junto ao relógio** no ecrã Geral; o NotesBook continua a correr. Abre então as
definições a partir do menu Iniciar.

## Arrancar com o Windows

O instalador põe `NotesBook.lnk` na tua pasta de Arranque, por isso o NotesBook arranca escondido, com o seu ícone,
sempre que inicias sessão. Nunca há uma janela de consola. Só corre uma cópia de cada vez.

Para o arrancar sem iniciar sessão outra vez (depois de **Quit**, por exemplo), abre **NotesBook settings** no menu
Iniciar: arranca o NotesBook em segundo plano, como ao iniciar sessão, e depois abre as definições.

A partir de um clone do repositório, faz-se o mesmo com:

```powershell
npm run startup:install      # arrancar com a sessão, e NotesBook settings no menu Iniciar (pergunta se o arranca agora)
npm run startup:status       # instalado? a correr? última atualização?
npm run startup:start        # arrancar agora, em segundo plano
npm run startup:stop         # parar (e ao ícone)
npm run startup:uninstall    # deixar de arrancar com a sessão, e tirar a entrada do menu Iniciar
```

## O registo

O NotesBook escreve o que faz em `notesbook-os.log`, em `%LOCALAPPDATA%\notesbook-os`, uma linha de cada vez: a hora,
o nível (`INFO`, `WARN` ou `ERROR`) e a mensagem. O ecrã **Registo**, nas definições, mostra o fim dele. Para abrir o
ficheiro todo, usa lá **Abrir o ficheiro do registo**, o botão direito no ícone → **Abrir o registo** (com o caderno ligado, só enquanto o serviço está parado), ou no PowerShell:

```powershell
Get-Content "$env:LOCALAPPDATA\notesbook-os\notesbook-os.log" -Tail 50 -Wait
```

## Versões novas

Uma vez por dia, o NotesBook pergunta ao GitHub, anonimamente, se há uma versão nova (desliga-se no ecrã
Notificações). Uma versão nova aparece como um ponto azul no ícone e no Resumo, com as notas dela e **Atualizar
agora**: guarda a versão que tens, instala a nova e reinicia, e volta a pôr a antiga se a nova não arrancar em menos
de um minuto. Uma versão nova da app do telemóvel aparece na própria app: o NotesBook descarrega-a para a pasta do
APK, verificada com o SHA-256 da versão, e a app diz que ficheiro abrir.

A versão que tens está em **Definições → Início**, no caderno. Para verificar sem esperar pela procura do dia, clica lá em
**Procurar atualizações**, ou em **Verificar agora** no cartão Versão do Resumo (ficam escondidos enquanto a procura de
versões novas estiver desligada).

Se corres o NotesBook a partir de um clone do repositório, **Atualizar agora** não aparece: atualiza com `git pull`. A
cópia que está a correr mantém o seu código até reiniciar, por isso, em menos de um minuto, o ícone oferece **Restart
NotesBook (updated)**.

## Uma cópia de segurança do vault

Em **Definições → Avançado → Cópia de segurança** (sem o caderno, no ecrã Geral), escreve uma **Pasta das cópias**, como
`D:\Backups`, e guarda. A primeira cópia é feita logo, e depois uma por dia, com a primeira atualização do dia. Enquanto não
houver pasta, não há cópias.

Cada cópia é uma pasta com o dia no nome, `O meu vault 2026-12-28`, com tudo o que o vault tinha: notas, imagens, ficheiros, o
lixo e as definições do Obsidian. As pastas próprias do Git e do Syncthing (`.git`, `.stversions`) não vão, nem aquilo a que
leva uma ligação para outro sítio.

- **Onde:** o melhor é outro disco, porque uma cópia no mesmo perde-se com ele. A pasta tem de ficar fora do vault. Um disco que
  só ligas de vez em quando também serve: a cópia é feita quando ele lá está.
- **Quantas:** as 14 mais recentes, ou o número que estiver em **Cópias a guardar**. As mais antigas são apagadas; em mais nada
  dessa pasta se mexe. Se o vault ficar de repente com menos de metade dos ficheiros, a última cópia de antes disso também fica.
- **Quanto espaço:** as notas são copiadas todos os dias. Num disco NTFS, uma imagem ou um PDF que não mudou só ocupa espaço uma
  vez, embora apareça em todas as cópias.
- **As definições:** cada cópia tem também as do NotesBook, em `NotesBook settings.json`: o mesmo ficheiro que **Exportar
  definições…** guarda (vê Mudar para outro PC, abaixo), sem o segredo de cliente OAuth.
- **Quando falha**, o mesmo ecrã diz porquê, e o NotesBook volta a tentar de hora a hora. Ao fim de dois dias sem cópia, avisa-te
  como de tudo o que precisa de ti.

**Para recuperar uma nota**, abre a pasta de um dia antes de a perderes, e copia a nota para o sítio dela no vault. Para veres
primeiro o que lá está, abre essa pasta no Obsidian, com **Open folder as vault**. Não mudes nem tires nada de uma cópia: copia
a partir dela.

**Para recuperar tudo**, num PC novo, por exemplo, copia a pasta de um dia para onde o vault deve ficar, abre-a no Obsidian,
passa pela preparação do NotesBook com essa pasta, e escolhe o `NotesBook settings.json` dela em **Importar definições…**. As
sessões, o segredo de cliente OAuth e as chaves do TMDB, do IGDB e do Linear nunca vão nas cópias: inicia sessão e escreve-as
outra vez.

## Mudar para outro PC

Em **Definições → Avançado → Mudar de PC** (sem o caderno, no ecrã Geral), **Exportar definições…** guarda um ficheiro com as
definições dos ecrãs: contas e calendários, listas de tarefas, estrutura do vault, hábitos, apps, notificações, a língua
das notas, o ID de cliente OAuth da Google, e a ordem, as cores, as páginas e os modelos dos separadores. Não tem as sessões da Google, nem as chaves do TMDB, do IGDB ou do Linear, nem as
pastas do vault, do APK e das cópias deste PC. O segredo de cliente OAuth só lá está quando
marcas **Incluir o segredo de cliente OAuth da Google**: nesse caso, guarda o ficheiro como uma palavra-passe.

O ficheiro tem também as definições do Obsidian do vault: os plugins de base que estão ligados, cada plugin da
comunidade (a versão, se está ligado, e as definições dele) e os ficheiros de definições do próprio Obsidian. Os
valores com nome de palavra-passe, token ou chave são escritos como `(hidden)`. A mesma lista está em **Plugins do
Obsidian**, no mesmo ecrã.

No outro PC, instala o NotesBook e passa pela preparação (a pasta do vault e o cliente OAuth). Depois, no mesmo sítio, **Importar
definições…** e escolhe o ficheiro. Antes de mudar alguma coisa, mostra:

- as definições de que ecrãs vai mudar,
- em que diferem as definições do Obsidian deste vault das do ficheiro: plugins de base e da comunidade que aqui estão
  desligados ou por instalar, e cada definição diferente.

**Importar** substitui as definições do NotesBook pelas do ficheiro. Este PC mantém as suas pastas do vault, do APK e das
cópias, e o seu segredo de cliente OAuth, a não ser que o ficheiro traga um. As definições anteriores ficam em
`config.json.bak`, e as dos separadores em `notebook.json.bak`, na pasta do estado. Importar nunca muda as definições do Obsidian: muda no Obsidian o que ele listar. Depois inicia
sessão em cada conta no ecrã Google.

A partir de um clone do repositório, o mesmo com:

```powershell
node src/cli.ts settings export notesbook-settings.json [--with-secret]
node src/cli.ts settings import notesbook-settings.json --dry-run    # o que mudaria
node src/cli.ts settings import notesbook-settings.json
```

## Desinstalar

Definições do Windows → Aplicações → NotesBook → **Desinstalar** (ou no menu Iniciar). Pergunta se também queres
apagar as definições, as sessões da Google e o estado do NotesBook. O teu vault nunca é tocado.

## Onde estão as coisas

| O quê | Onde |
|---|---|
| O programa | `%LOCALAPPDATA%\Programs\NotesBook` (depois de **Atualizar agora**, a versão anterior está em `NotesBook.previous`) |
| As definições | `%APPDATA%\notesbook-os\config.json` |
| As sessões da Google | `%LOCALAPPDATA%\notesbook-os\tokens\`, cifradas pelo Windows para o teu utilizador neste PC: outro utilizador, uma cópia de segurança ou uma cópia do ficheiro não as conseguem ler |
| O estado, o registo, as cópias | `%LOCALAPPDATA%\notesbook-os\` (`state.json`, `notesbook-os.log`, `backups\`) |
| O arranque com a sessão | `NotesBook.lnk` na tua pasta de Arranque |
| O perfil da janela das definições | `%LOCALAPPDATA%\notesbook-os\settings-window\` (só o cookie dela para a página) |

Nunca se escreve nada secreto no vault.
