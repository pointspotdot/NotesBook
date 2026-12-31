# App do telemóvel

O **NotesBook** para Android faz duas coisas. Abre o teu caderno no **Hoje**, a partir do vault que está no telemóvel. E
lê do Health Connect os dados que os teus hábitos usam (passos, treinos, sono, água…) e escreve-os nesse vault, em
ficheiros próprios, que o serviço no PC lê para preencher os hábitos. A app é opcional: sem ela, os hábitos são o que
escreves na nota diária.

Para as coisas do dia a dia, e para que é cada permissão que a app pede, vê [Usar o NotesBook no
telemóvel](using-the-phone.md). A app tem o mesmo guia lá dentro, sem internet: **Mais → Ajuda**.

## O Hoje no telemóvel

O **Hoje** é a nota do dia do vault que está no teu telemóvel, a mesma que o Obsidian lá abre. O que escreves no Obsidian
aparece na app, e o que fazes na app fica logo no Obsidian, mesmo com o PC desligado. A página volta a ler a nota de
tempos a tempos; a seta redonda no canto superior direito fá-lo logo. Mostra o que já chegou ao telemóvel: a agenda continua a
ser atualizada pelo PC, ao ritmo dele.

- **Hábitos:** os que têm um círculo vazio são os que te faltam: toca num para o marcares; um com número ou palavra
  pergunta qual. Os que só o PC preenche, como os passos, estão a cinzento e sem contorno. **Histórico ›**, ao lado do
  título, mostra um quadrado para cada dia, desde as tuas primeiras notas (três anos no máximo); toca num para abrires o dia. Um que siga os teus media ou os trabalhos manuais, como a leitura, fica marcado assim que
  juntas um livro ao dia, e assim continua enquanto o livro lá estiver. Numa palavra, os nomes que servem, com o sinal, aparecem à medida que escreves. Quando a palavra é uma nota tua, como a runa que tiraste, um cartão por baixo mostra o sinal
  ou a imagem, o nome e o que a nota diz dela: toca no cartão para leres a nota, ou no hábito para a mudares.
  Um hábito com [uma nota própria](vault-roles-and-habits.md#hábitos) tem a parte do dia num cartão: toca nele para a leres toda.
  **Dia de descanso**, a seguir aos hábitos, é para um dia de doença ou uma viagem: um hábito por fazer nesse dia não interrompe a sequência.
- **Notas:** o que escreveste sobre o dia, tal como o escreveste, à parte e com letra de livro. O lápis no topo abre-as para escreveres, com os mesmos botões de qualquer nota; os hábitos e a
  agenda ficam de fora.
- **Agenda e tarefas:** como o PC as escreveu na nota da última vez. Risca uma tarefa e a caixa dela fica riscada na
  nota: o Google sabe quando o vault sincronizar e o PC atualizar. A seta ao lado de **Agenda** e de **Tarefas**
  mostra que se dobram: toca no título para fechar essa
  parte, e outra vez para a abrir: fechada, diz quantos eventos ainda decorrem ou estão por vir, ou quantas tarefas faltam fazer, e a app deixa-a assim.
- **Li, vi, joguei, ouvi, fiz, cozinhei:** o que o dia tem, em cartões ou, com os dois ícones pequenos, em lista. Toca num para leres a nota dele; ao voltar, estás no dia, no mesmo sítio. Um título com capa
  mostra-a, depois de o PC a mandar para o telemóvel. **Juntar**, a seguir a eles, põe mais um, como no
  PC: escolhe o que fizeste (vi um filme, ouvi um podcast, trabalhei num projeto…), depois toca num dos teus títulos ou
  escreve um novo, e diz se o terminaste e quantas estrelas leva. Esta parte também se dobra e, fechada, diz quantos são.
- **Com:** as pessoas que o dia tem. Toca numa para leres a nota dela. O **×** ao lado de um nome tira essa pessoa do dia.
  Por baixo de **Dos eventos:** estão as pessoas dos eventos do dia: um toque diz que estiveram lá.
- **Inbox:** no fim, uma linha diz quantas notas lá esperam, e abre [a Inbox](#a-inbox-e-a-página-da-semana).
- **Abrir no Obsidian**, o quadrado com uma seta no canto superior direito, abre lá a nota do dia.
- **+**, no canto superior direito, junta uma nota rápida para a Inbox, uma tarefa (numa das tuas listas sincronizadas, com dia se quiseres), algo que leste, viste,
  jogaste, ouviste ou fizeste, ou alguém com quem estiveste. Um título ainda sem nota fica com uma, e com a capa na
  atualização seguinte do PC.

A app muda só a linha em que tocas, e deixa o resto da nota como está. Antes de cada mudança guarda uma cópia da nota no
seu próprio espaço, as últimas durante um mês.

A nota de hoje é criada pelo que abrires primeiro, o PC ou o telemóvel, com o mesmo modelo. Quando os dois a criam antes
de sincronizar, o PC junta as duas na atualização seguinte, com o que escreveste em cada lado. Com o Git, a app pergunta
antes de criar a nota, porque o Git não junta sozinho duas notas novas.

O caderno fala a língua que tem no PC. A roda dentada no canto superior direito abre as definições da app, com a
sincronização dos dados de saúde.

## Início: tudo de relance

O **Início** é o primeiro separador em baixo, tal como no PC. Só lê as tuas notas: a nota Início do
próprio vault fica como está, e **Abrir no Obsidian** abre-a. De cima para baixo:

- **O dia:** a data de hoje é o título da página. Por baixo estão os hábitos feitos, quando é o próximo evento e quantas
  tarefas faltam. Toca aí, ou na seta ao lado, para ires ao Hoje.
- **A semana:** uma linha que abre a última [página da semana](#a-inbox-e-a-página-da-semana). Quando é feita uma nova,
  diz que a tua semana está pronta e quanto há por arrumar.
- **Em curso:** as capas do que andas a ler, a ver, a jogar ou a ouvir, e depois os teus projetos.
- **As tuas páginas noutras apps:** um link para cada uma das que tens no PC, em **Definições → Avançado → Apps de
  media**. Abre nessa app, se o telemóvel a tiver e ela aceitar o endereço, ou no navegador.
- **O mês:** cada dia tem um sinal para o que está na nota: ✏️ escreveste, 📖 leste, 🎬 viste, 🎮 jogaste, 🎵 ouviste, 🧶
  fizeste alguma coisa, 🍲 cozinhaste ou 👥 estiveste com alguém. A linha por baixo é a parte dos hábitos que fizeste. As setas vão para
  outros meses, e um dia abre a nota dele.
- **Dias seguidos:** há quanto tempo manténs cada hábito e o melhor até agora, em semanas quando a meta é por semana.
  Precisam que o PC tenha atualizado uma vez com esta versão, para saber os teus dias de descanso.
- **Neste dia:** as primeiras palavras que escreveste nesta data noutros anos.

## A Inbox e a página da semana

A **📥 Inbox** está em **Mais**, por baixo dos separadores. Tem tudo o que espera pelo seu lugar, como no PC: o que apontaste, e a inbox de cada
associação ou trabalho. **Arrumar** manda uma nota para um separador, e para uma pasta dele quando as há; se o nome já lá
existir, leva um número. **Eliminar** manda-a para o lixo do vault, e **Anular** trá-la de volta durante uns momentos. A app
faz as duas coisas logo, sem esperar pelo PC.

A **página da semana** é [a revisão semanal](how-it-works.md#a-revisão-semanal) que o PC faz: os dias, as issues do
Linear que acabaste, o que está por arrumar, os projetos parados, os hábitos, o que leste, viste e fizeste, a próxima semana, e as tuas notas. As setas vão para
as semanas ao lado, e **⋯** → **Mostrar tudo** mostra a nota como está escrita.

**+ Atualização**, **Pausar** e **Terminar**, num projeto parado, ficam na revisão, e o PC muda o projeto quando o vault
sincronizar. Aparecem nas duas últimas semanas; uma revisão mais antiga só mostra o que diz.

O que a revisão tem, e quando é feita, escolhe-se no PC, em **Definições → Revisão da semana**.

## Os separadores no telemóvel

Em baixo estão o **Início**, o **Hoje**, o último separador que abriste e **Mais**, que os mostra todos, os mesmos do PC,
pela mesma ordem, com as mesmas cores, e sem os que desligaste. Um separador mostra as suas notas por pasta, primeiro as que mudaram há menos tempo; **Mostrar
todas** abre uma pasta comprida. Toca numa nota para a leres; o quadrado com uma seta, em
cima, abre-a no Obsidian.

- **Cartões ou lista:** os dois ícones pequenos ao lado do título mostram as capas e os cartões tal como são, ou em lista,
  onde cabe mais. Cada separador fica como o deixaste.
- **Os actual plays** estão na estante, com os teus filmes e livros, e com o jogo que jogam. Para juntares um a um dia,
  escolhe **Vi um actual play** ou **Ouvi um actual play**, e o jogo. Aparecem quando tens um separador com jogos de
  mesa: vê **Liveplays** em [Como funciona](how-it-works.md).
- **Procurar:** **Procurar nas tuas notas**, no topo de **Mais**, procura nos nomes e no texto de todas as
  notas, também nos separadores que desligaste e na Inbox. A lupa em cima, no **Início** e em cada separador,
  faz o mesmo. Funciona como no PC: os acentos e as maiúsculas não contam, e com várias palavras encontra as notas que
  as têm todas. Primeiro vêm as que têm as palavras no nome. A primeira procura demora mais, enquanto a app lê as
  notas.
- **As ligações** de uma nota, sublinhadas, abrem com um toque: outra nota, um ficheiro, ou uma página no navegador do
  telemóvel. A seta em cima, ou o voltar do telemóvel, leva-te ao sítio onde estavas na primeira nota. As tuas notas no
  **Hoje** também as têm. No fim de uma nota, **Ligada a** mostra as notas a que ela tem ligações. Uma ligação para uma
  nota que não está no telemóvel avisa.
- **Como se lê:** o negrito, o itálico, os destaques, as palavras riscadas e o código aparecem como no PC. Uma
  tabela aparece em colunas; quando não cabe no ecrã, desliza-a para o lado. Enquanto escreves, vê-se como texto.
- **Índice**, o botão com as linhas em cima, leva-te a uma parte da nota, também enquanto escreves. Aparece quando a nota
  tem mais do que um título.
- **O lápis**, em cima, abre a nota para escreveres nela já com o aspeto que tem, como no PC: os títulos são grandes, o
  negrito é negrito, e uma lista tem as bolinhas e as caixas. Os sinais por trás, como `##` e `**`, só se veem onde está o
  cursor, e a nota guarda-os como sempre. Os botões por baixo da folha fazem um **título** (outra vez para um mais
  pequeno, e outra para nenhum), **negrito**, **itálico**, uma **lista** ou uma **lista com caixas**: do que está
  selecionado, ou da palavra ou da linha onde está o cursor. Numa lista, o Enter começa o ponto seguinte, e num ponto vazio acaba-a. Dois toques rápidos na página também a abrem. O relógio escreve a hora onde está o
  cursor, e também a data quando a nota não é de um dia. **✓** guarda, e **✕** sai, perguntando antes quando há alguma coisa por guardar.
- **Campos:** o que uma nota tem mesmo no topo, como o estado, uma data, as estrelas ou o autor, aparece por baixo do nome,
  e um toque preenche-o ou muda-o: uma lista para o estado, estrelas para tocar, um calendário para um dia, ou palavras
  tuas. Toca na última estrela dada para as tirares todas. Só essa linha da nota muda. Um campo com uma ligação abre-a, e o
  lápis ao lado muda-o. Num projeto, **Campos** mostra o que o cartão já diz. **+ Campo**, ao lado deles e em **⋯**,
  junta um que a nota não tem: um dos que esse tipo de nota costuma ter, estrelas, ou um teu. No Obsidian é uma das
  propriedades da nota.
- **Encontrar notas por um campo:** por cima das notas de uma lista simples ou das folhas soltas, um botão para cada
  estado, sim ou não, ou estrelas deixa só as que escolheres, e **↕** muda a ordem. A estante tem-no para as estrelas. A
  app guarda o que escolheste, à parte do PC.
- **Caixas:** toca numa para a marcares, sem abrir a nota para escrever.
- **+** cria uma nota nova no separador. Onde a página do PC cria vários tipos, a app pergunta qual: um projeto, uma
  receita ou uma ideia nos trabalhos manuais, uma sessão ou uma personagem em cada jogo, um filme ou um livro nos media,
  e assim por diante. A nota vai para a pasta dela e começa com o mesmo modelo que no PC, com o dia, quando o tem, antes
  do nome. **Outra nota** cria uma na pasta que escolheres, com o modelo do separador, se definiste um no PC. Se o nome
  já existir, a nota nova leva um número, ou a app avisa: nunca é escrita por cima de outra.

**A estante**, no separador dos media, tem os teus livros, filmes e outros títulos pelas capas, nas mesmas prateleiras do
PC: **Agora**, **Quero**, **Terminados**, **Desisti** e, quando não têm estado, **Na estante**. Como
no PC, a tab **Recentes** tem o que usaste nos últimos 7 dias, e cada tipo tem a sua; quando não cabem, deslizam para o lado.
A pesquisa procura em todos os títulos em **Recentes**, e só num tipo na tab dele. Toca no nome de uma prateleira para a dobrares; a dos terminados e a do que desististe começam dobradas. Toca
numa capa para leres a nota, e toca lá no estado, nas estrelas ou nos dias para os mudares. Um álbum tem o artista por
baixo do título.

A app não tem acesso à internet, por isso é o PC que vai buscar as capas: em cada atualização põe uma cópia pequena das
novas em `covers`, na pasta da app do telemóvel no vault, e elas chegam com a sincronização. Até lá, e quando um título
não tem capa, a app desenha uma com o nome. Uma cópia que nenhuma nota usa é apagada ao fim de um mês.

**Os cartões das pessoas**, no separador das pessoas, começam pelos próximos aniversários. Cada cartão tem o que a nota da
pessoa diz: o aniversário, como se conheceram, o último dia em que estiveram juntos e o que queres lembrar, com uma
fotografia quando a nota tem uma do vault. O lápis no cartão preenche ou muda o aniversário e como se conheceram; numa nota
aberta está em **⋯**. Toca no cartão para leres a nota. Por baixo dela estão os **Dias em comum**, os últimos, com **Mostrar todos** para os outros, e
em **Nestas notas** as outras notas com uma ligação para a dessa pessoa. O que há **Por fazer** com ela vem primeiro, para
marcares ali, e depois os **Próximos eventos**.

**O separador dos trabalhos manuais** começa pelo que estás a fazer: a fotografia de cada projeto, o que a nota diz dele
e a carreira em que vais. **+** e **−** mudam a carreira no **Onde parei** da nota, e um toque no número escreve outra;
por baixo está o que queres lembrar. O botão com o estado põe um projeto em pausa ou dá-o por acabado, **+ Atualização**
junta o que fizeste hoje às **Atualizações** da nota, e **Abrir a receita** abre a página da internet, a nota ou o PDF
que ele segue. O mesmo está no topo da nota do projeto. Mais abaixo estão os que esperam, os acabados, as tuas receitas
e as outras notas. **+ Projeto**, ao lado de uma receita, começa um projeto a partir dela: diz o nome, a técnica e para
quem é. A nota é igual à que o PC faz, já ligada à receita, por isso **Abrir a receita** está lá desde o princípio.

**+ Fotografia**, no cartão de um projeto e no topo da nota dele, tira uma fotografia com a câmara do telemóvel ou
deixa-te escolher uma que já tenhas. Uma cópia mais pequena vai para a pasta `_files` ao lado da nota, sem o sítio onde
foi tirada, e a ligação para o fim das **Fotografias** da nota. A primeira fotografia de um projeto sem capa passa a ser
a imagem dele, aqui e no **Hoje**, e a nota dele mostra-as todas, por baixo do cartão. A app não pede acesso à câmara
nem às tuas fotografias: são as apps do telemóvel que lhe dão só essa.

**O separador das receitas** tem um cartão para cada receita, como no PC: primeiro as favoritas, depois as que estão por
experimentar. No topo da nota de uma receita, **Cozinhar** abre-a para cozinhares: letras grandes, as quantidades para as
pessoas que disseres, e passos em que tocas quando estão feitos. O ecrã não se apaga. Assinala o que já tens, e o botão por
baixo dos ingredientes junta o resto à lista de tarefas que escolheres; o PC envia-o para o Google. A nota não muda.
**Cozinhei isto**, no fim, acrescenta a receita ao dia de hoje, e a nota dela diz os dias em que a cozinhaste.
O **＋** cria uma nova, pelo nome ou com um link. Um link é lido pelo PC, porque a app não tem acesso à internet: a receita
aparece aqui depois de o PC estar ligado e o vault sincronizar, e até lá a página diz que vem a caminho. Também podes
partilhar uma página do browser do telemóvel com a **Inbox do NotesBook** e escolher **Guardar em** e o nome do separador.
Se o PC não conseguir ler o site, a nota fica só com o link. Vê [Receitas](notebook.md#receitas).

**Fotografias e ficheiros em qualquer nota** em que possas escrever: **⋯** tem **+ Fotografia** e **+ Ficheiro**, que vão
para o fim da nota. Enquanto escreves, também nas notas do dia, o clipe no topo põe-nos onde está o cursor. Uma
fotografia fica mais pequena, como acima; qualquer outro ficheiro é copiado como está, para a mesma pasta `_files`.
Quando lês uma nota, as imagens aparecem no texto, e um toque abre-as; um ficheiro abre na app do telemóvel para ele. Se
algum não estiver no telemóvel, porque a sincronização do vault o deixa de fora, a nota di-lo.

**O separador dos projetos** tem um cartão para cada projeto em curso: onde ficaste, a última atualização, quantas das
tarefas dele estão feitas e, quando está parado há demasiado tempo, há quantos dias. A próxima tarefa está ali para a
marcares, e a seguinte toma o lugar dela. **+ Atualização** escreve o que fizeste nas **Atualizações** da nota, com a
data de hoje, e o botão com o estado põe o projeto em pausa ou dá-o por acabado. O mesmo cartão está no topo da nota do
projeto. Mais abaixo estão os projetos que esperam, os acabados e as notas sem estado. **+** pergunta o tipo do projeto
novo, entre os que tens. Vê [Projetos](projects.md#tipos-de-projeto).

**O separador dos jogos** começa pelo que vem aí: as sessões e os one-shots com data pela frente. Por baixo estão os
teus sistemas, o último usado primeiro: esse está aberto, e um toque no nome abre ou fecha os outros. Cada jogo tem um
cartão com o sítio onde paraste, a última atualização e a última sessão, e botões para o estado, para uma sessão ou uma
personagem nova, e para o oráculo, quando a nota do jogo diz qual é. Um jogo a solo sem nenhum tem
**+ Oráculo**, para o escolheres. **+ Sessão** e **+ Personagem** criam a nota na
pasta do jogo, a partir do teu modelo e já ligada a ele, e abrem-na para escreveres. Toca no nome do jogo para ler a
nota.

**+ Jogo**, no topo de um sistema, cria um jogo novo: a pasta, a nota a partir do teu modelo Kit, e as pastas das
sessões e das personagens. Diz se é solo ou campanha e, num solo, o que responde no lugar de quem mestra: um oráculo
simples que o NotesBook te escreve, uma nota ou um PDF que já tenhas, ou nenhum. **+ One-shot** cria a nota de um jogo
de um só dia, com a data, e **+ Personagem** uma que é do sistema e de nenhum jogo. Um sistema que é um só jogo não tem
**+ Jogo**.

Por baixo dos cartões estão os livros do sistema, que abrem na app de PDF do telemóvel, os one-shots, as personagens e
as outras notas. O que é de quem mestra (com `GM` ou `Secret` no nome ou no da pasta) fica à parte, fechado, e pergunta
antes de abrir. Um livro aberto no PC conta lá como uso do sistema, e o telemóvel não o sabe: a ordem pode ser um pouco
diferente. Ler um PDF ao lado de uma nota faz-se no PC.

Para dares outro oráculo a um jogo, abre a nota dele e escolhe **⋯** → **Mudar de oráculo**. Um one-shot já jogado que
ainda está fora do seu sistema espera em **Jogados, por arrumar num sistema**: **Arrumar em…**, ali ou na própria nota,
põe-no no sistema que escolheres. Vê [O caderno](notebook.md).

**O separador da saúde** começa pelos hábitos de saúde de hoje, para preencheres como no **Hoje**. Depois vêm os últimos
7 dias, com os passos e o sono em barras e um ponto nos dias com treino. Toca num dia para veres os números dele. Um dia
sem registo fica vazio. Por baixo está o mês, com as setas para os anteriores: quantos treinos, quanto tempo levaram, e
um calendário com os passos e o sono de cada dia e um ponto por treino. Toca num dia para o veres por extenso e abrires
a nota dele. Depois vem cada treino com a **Energia**, de 1 a 5, e **Como correu**. As duas coisas vão para o registo de treinos, tal como no PC; um
mês sem registo só mostra os treinos. A página mostra o que está escrito e não diz o que isso significa para a tua
saúde.

Entre os últimos 7 dias e o mês estão três partes que funcionam como no PC:

- **Hábitos de saúde** mostra os últimos 7 dias de cada hábito que marcas, e quantos este mês. Um hábito que segue uma
  tarefa conta aqui, e no **Hoje**, quando a tarefa está marcada na nota do dia. As tarefas que segues na página da Saúde
  do PC também aparecem, sem serem hábitos; escolhem-se lá.
- **Ciclo** mostra o dia em que estás, quando deve vir o próximo período, quanto deve durar e os últimos, quando as
  definições no PC leem o ciclo. **+ Período** escreve os dias nas notas diárias, ou tira-os, e sugere o último dia a
  partir de quanto costuma durar. Usa-o quando a app que tem o teu período não o escreve no Health Connect, como o Samsung
  Health. **Mudar**, ao lado de um dos últimos, dá-lhe outro primeiro ou último dia. Os dias que vieram do Health Connect
  não se tiram aqui: muda-os na app que os tem.
- **Plano de treinos** tem os teus treinos por dia da semana, a partir do que a nota das rotinas tem em **Atual**, com a
  hora, se lha deste. Toca num para veres os exercícios e os
  [links](notebook.md#um-plano-de-treinos-em-blocos): um vídeo abre na app dele ou no browser, e um PDF na app de PDF do
  telemóvel, na primeira página. **Fiz este treino** põe-no no registo de treinos. **+ Treino**,
  **Mudar** e **Tirar** escrevem na nota, que também podes editar no Obsidian. A hora é opcional, como 18:30 ou
  18:30–19:30; esvazia a caixa dela para a tirares. Num plano [em blocos](notebook.md#um-plano-de-treinos-em-blocos),
  **Passar ao bloco seguinte** muda para o próximo, depois de perguntar, e guarda o antigo na nota. Para dizeres que um
  treino que esta app registou era do plano, toca em **Unir a um treino do plano…**, na lista do mês, [como no
  PC](notebook.md#saúde).

**Objetivos** mostra a tabela da nota dos objetivos, quando o separador tem uma.

Mais abaixo está o que és tu a escrever. **Notas do mês** tem as medidas e como te sentiste, quando a nota do mês tem
essas partes: toca numa caixa para escreveres nela. **Medicação** mostra o que a nota tem em **Atual**, e **+ Mudança**
aponta o que começaste, paraste ou mudaste, com o dia. **Consultas** tem as que aí vêm, com o que queres perguntar, e
**+ Consulta** cria a nota de uma nova, com a hora, a duração e o local, se quiseres; as passadas estão dobradas por
baixo. Com um calendário escolhido no PC, **Pôr no calendário** diz se vai para lá: é o PC que a põe, quando a nota lhe
chegar. Se alguma coisa não ficar guardada,
continua na caixa, para tentares outra vez.

**O separador da espiritualidade** tem as mesmas tabs que no PC, uma para cada coisa que tiras. Nela, primeiro vem a do
dia, para preencheres como no **Hoje**, depois as dos últimos dias e, a seguir, todas pela sua ordem, cada uma com o
número de dias em que saiu. Num baralho grande, como um tarot inteiro, cada naipe abre com um toque. A nota de uma runa
ou de uma carta tem a lista dos dias em que saiu. **+ Runa** ou **+ Carta** cria a nota de uma que falte. As outras tabs são:

- as tuas **celebrações**, a próxima primeiro, cada uma com o que se celebra; **+ Celebração** escreve na nota dele o que fizeste, por ano;
- as tuas **práticas**, cada uma com o que é, e **+ Prática**, que aponta a fase da lua desse dia;
- o teu **estudo**: toca na caixa para mudares o que andas a estudar, ou cria uma nota com **+ Nota de estudo**.

A app só conta e põe por ordem: não diz o que significa uma runa ou uma carta. Vê [O caderno](notebook.md).

**O separador de uma associação ou de um trabalho** começa pelo que aí vem, de qualquer das pastas: cada evento uma vez, por
dia, com a hora e o sítio. Aparecem os três primeiros dias, e **Mostrar mais** abre o resto. Quando algumas dessas notas esperam
na Inbox, **Arrumar 3 em Eventos** manda-as todas para essa pasta: mostra primeiro quais são, e muda-as no vault, por
isso o Obsidian também as tem lá. Depois vem a Inbox, com as notas que não são eventos por vir, e **Arrumar em…**
manda cada uma para outra pasta.

**+ Novo**, no topo, cria um evento, uma reunião, um texto ou uma ideia, ao lado das notas principais e das tarefas por fazer:
um toque nestas abre as **Tarefas** nessa lista. Por baixo há um cartão para cada projeto e uma linha para cada papel, com as
notas deles à vista. O **+** de um papel cria uma nota na pasta dele, ou uma tarefa em **A fazer** na nota do papel. No fim, o que já passou e o que escreveste é uma lista só, com um botão para cada tipo e a primeira coisa
que cada nota diz. Se o separador tiver mais do que uma área, cada uma abre e fecha com o seu nome.

As **Folhas soltas** e a **Consulta** mostram o que diz cada nota, sem a abrires. Nas folhas soltas, as últimas que
mudaram vêm primeiro em cada pasta. Na Consulta, vão por nome e, com muitas notas, uma caixa no topo procura só nestas.
Uma nota encriptada mostra aí um cadeado, e abre no Obsidian: a app nunca a lê.

**O calendário**, no separador das notas do dia, mostra um mês de cada vez, com as setas para os outros. Um dia preenchido
tem nota: toca nele para a leres. O ponto diz que escreveste alguma coisa nela, ou que há outras notas desse dia. Um dia
sem nota oferece **Criar a nota deste dia**, com o mesmo modelo que no PC. Por baixo estão as
primeiras palavras de cada dia em que escreveste e, depois, as notas sem dia. Os eventos dos outros dias estão no Google
Calendar: a app mostra os que estão na nota de cada dia.

**O separador das listas de tarefas** junta todas as tuas listas, pela data de cada tarefa: atrasadas, hoje, a seguir e
sem data. Cada lista tem a sua cor, a mesma do PC. Os botões em cima mostram só uma lista, e dizem quantas tarefas lhe
faltam. O dia está à direita, a vermelho quando já passou, e **↻** marca uma tarefa que se repete.

Toca no círculo para marcar uma tarefa: ela passa para o fim da sua parte, riscada. Quando voltares a abrir a página, uma de outro dia já está nas feitas há pouco. **+** junta uma nova, à
lista que estás a ver. Começa com hoje escolhido, e depois com a última escolha que fizeste. As antigas e as feitas há pouco estão dobradas no fim. O Google
sabe do que fizeste quando o vault sincronizar e o PC atualizar.

Toca no texto de uma tarefa, aqui e no **Hoje**, para o mudares, ou ao dia dela: **Hoje**, **Amanhã**, **Próxima semana**
(a segunda-feira), **Sem data**, ou **Outro dia…** no calendário. Uma tarefa
que se repete muda-se no Google Tasks: aqui, um toque só diz **Com** quem é. Uma já marcada também não se muda, e uma escrita noutra nota muda-se nessa nota. Se o texto da tarefa, ou o dia,
também tiver mudado no Google antes de o PC atualizar, fica o do Google.

**Eliminar**, na mesma janela, pergunta primeiro e tira a tarefa da lista. O Google elimina-a quando o vault sincronizar e o
PC atualizar. Uma escrita noutra nota também se elimina aqui. Uma que se repete elimina-se no Google Tasks, e uma com
subtarefas também: o PC avisa e volta a pô-la. Desmarca uma já feita para a eliminares.

**Com**, por baixo do dia, diz com quem é a tarefa: escreve um nome e toca em **Concluído** no teclado, ou toca num dos
sugeridos. Um toque num nome já lá posto tira-o. Um evento do **Hoje** abre o mesmo com um toque. No que se repete, os nomes
ficam para todas as vezes, a não ser que marques **Só desta vez**. O Google não fica a saber.

Com o [Linear](linear.md), o **+** também cria uma issue, e o separador com as notas das issues mostra-as por estado, para lhes
mudares o estado, a prioridade, a data e a pessoa.

**Nada do que escreves se perde.** Quando a nota mudou noutro sítio enquanto escrevias, no PC ou no Obsidian, a app
junta as duas; quando ambas mudaram o mesmo sítio, mostra as duas e pergunta qual fica. O que estás a escrever fica
guardado na app de poucos em poucos momentos: se a app se fechar, volta a abrir aí.

Há notas que é o NotesBook que escreve, e a app di-lo em vez de mostrar o lápis: as listas de tarefas, em que podes na mesma marcar as caixas, e os ficheiros da própria app. Numa nota com
uma parte que o NotesBook escreve, entre linhas como `%% vault-sync:start card %%`, essa parte fica como estava.

**Outro nome ou outro sítio para uma nota.** O **⋯**, em cima numa nota aberta, tem **Mudar o nome**, **Mover para…**
outro separador ou uma pasta dentro dele, e **Arquivar**. No Archive, **Voltar a pôr** leva uma nota que arquivaste para onde
estava. É o PC que o faz, para as ligações para a nota a seguirem. Até lá:

- a nota diz que está **à espera do PC**, e podes cancelar aí a mudança;
- podes lê-la, mas não escrever nela no telemóvel;
- com o PC desligado, fica à espera. A mudança chega quando o PC estiver ligado, atualizar e o vault sincronizar.

Quando o PC não a pode fazer, por exemplo porque o nome já existe, a nota fica como estava e diz porquê. Nada é apagado
nem escrito por cima. A nota de um dia e as que o NotesBook encontra pelo nome, como a dos hábitos e os teus modelos, não
têm isto no **⋯**. Também nenhuma nota o tem enquanto o NotesBook do PC for uma versão mais antiga.

**A nota de um dia** abre como o dia no **Hoje**, para marcares os hábitos e preencheres o que falta; o lápis escreve
nas notas. Uma tarefa de um dia com mais de duas semanas marca-se na lista dela: o PC já não lê a desse dia.

**Notas que ligam a esta** estão no fim de uma nota, depois daquelas a que ela liga, cada uma com as palavras à volta da
ligação. Da primeira vez a lista demora um pouco a aparecer, porque a app lê todas as notas.

**Eliminar uma nota.** **Eliminar**, no mesmo **⋯**, leva-a para o lixo do vault, a pasta `.trash`, logo e mesmo com o PC
desligado. **Anular** trá-la de volta durante uns momentos. Se outras notas tiverem ligações para ela, a app diz quantas:
essas ligações ficam, mas sem destino.

**Recuperar uma mais tarde.** **Mais** → **Lixo** tem as notas eliminadas, também as do PC: podes **Ler** uma, e **Repor** leva-a
para onde estava, mesmo com o PC desligado. Quando não se sabe onde estava, **Repor em…** pergunta. Nada esvazia o lixo: vê
[O lixo](notebook.md#o-lixo).

Uma nota que pareça ser de quem conduz um jogo pergunta antes de abrir. Os separadores vêm do PC, no `NotesBook.json`:
com um NotesBook mais antigo no PC, só aparece o Hoje.

## O que a app escreve

Na pasta da app do telemóvel (`Health/Phone`, se não a mudares; vê [Pastas e notas e
hábitos](vault-roles-and-habits.md)):

- `YYYY-MM Phone log.md`, um por mês: os passos e os treinos de cada dia;
- um ficheiro por mês para cada um dos outros tipos de dados que um hábito usa (sono, água bebida, peso, batimento em
  repouso, distância, calorias ativas, minutos de meditação, variabilidade do batimento, gordura corporal, andares
  subidos), como `2026-12 Sleep (phone).md`: uma linha por dia, como `- 2026-12-05 · duration 7.42 h`, ou `no data`
  (nunca 0). A meditação precisa de um telemóvel cujo Health Connect a tenha (Android 15 ou posterior); nos outros
  fica `no data`;
- `YYYY-MM Period (phone).md`, só quando o ciclo é lido do telemóvel (Pastas e notas, Ciclo): os dias do período
  que o Health Connect tem, como `- 2026-12-03 · period 1 · flow 2` (fluxo 1 ligeiro, 2 médio, 3 forte, quando se
  sabe);
- `Phone app status.md`: quando sincronizou pela última vez, o resultado, a versão e se a sincronização em segundo
  plano está ligada. As definições no PC mostram-no;
- `Shared notes (phone).md` (com o nome na língua do NotesBook): o que partilhaste com a app, uma linha cada, para o
  PC pôr na Inbox (vê **Captura rápida**, abaixo). A app guarda um mês delas;
- `Changes to notes (phone).md` (também na língua do NotesBook): os nomes e os sítios que pediste, para o PC tratar deles.

Não edites estes ficheiros: a app volta a escrevê-los. Nas tuas notas, escreve só o que lá fazes: no **Hoje**, na nota do
dia e nas listas de tarefas, e nos separadores, nas notas em que escreves, que marcas ou que crias.

**Só o que os teus hábitos usam.** Os hábitos definem-se no PC (definições → **Hábitos**). O serviço escreve os tipos
de dados que eles usam em **`NotesBook.json`**, na raiz do vault, e a app só pede esses ao Health Connect. Depois de
adicionares um hábito com um tipo de dados novo (ou de ligares o ciclo a partir do telemóvel), abre as definições na
app (a roda dentada no canto superior direito): **Acesso ao Health Connect** lista cada acesso de que precisa, um por tipo de dados e a leitura em
segundo plano, como **Permitido**, **Por permitir** ou **Este telemóvel não tem**. **Permitir os que faltam** pede esses; em **Abrir
o Health Connect** podes retirar um. Um acesso que não deste não impede a sincronização: o resto é lido, o ficheiro
desse tipo fica como estava, e o resultado diz o que não foi lido. Os passos e os treinos partilham o registo mensal:
o que não tiver acesso mantém as linhas como estavam. Sem acesso nenhum, nada é lido, e a sincronização di-lo. O sono
conta no dia em que acordas: a noite, não as sestas.

O `NotesBook.json` também diz à app a pasta e os nomes dos ficheiros, por isso **tem de chegar ao telemóvel** com o
resto do vault. É um ficheiro normal e visível de propósito: o Obsidian e os plugins de sincronização saltam os
ficheiros cujo nome começa por um ponto.

## Como o vault chega ao telemóvel

O NotesBook não sincroniza o vault: há outra coisa que o leva do PC para o telemóvel e de volta, e **Sincronização do
vault** (no ecrã Geral, ou na página de preparação) diz ao NotesBook qual é. A app do telemóvel lê isso do
`NotesBook.json`.

| Sincronização do vault | No PC | No telemóvel | O que Abrir a Home corre (com o Advanced URI) |
|---|---|---|---|
| **Syncthing** (o normal) | O **Syncthing**, a partilhar a pasta do vault com o telemóvel | O **Syncthing-Fork**, com a mesma pasta | Nada: o Syncthing envia os ficheiros sozinho, à medida que mudam |
| **Git** | O vault é um repositório Git (privado, no GitHub ou noutro serviço Git), com o plugin **Git** | O plugin Git, com o mesmo repositório | O **Commit-and-sync** do plugin Git (gravar, receber, enviar) |
| **Outra coisa** | Obsidian Sync, Syncthing… | O mesmo | Nada de seu: define o **Comando de sincronizar já**, se o teu tiver um |

**Comando de sincronizar já** (ecrã Geral): o comando do Obsidian que Abrir a Home corre, como `plugin-id:command-id`
(por exemplo `obsidian-git:push`). Vazio, é o da tabela. O id de um comando do Obsidian está no código do plugin; o **Copy
URI for command**, do plugin Advanced URI, também o mostra.

### Preparar o Syncthing

O Syncthing corre no PC e no telemóvel, e sincroniza a pasta do vault diretamente entre os dois: sem conta, sem nuvem.
Os nomes abaixo são os da [documentação do Syncthing](https://docs.syncthing.net/intro/getting-started.html).

**No PC**

1. Instala o Syncthing de forma a arrancar com a sessão. O Syncthing não tem um instalador oficial para Windows; o
   [Syncthing Windows Setup](https://github.com/Bill-Stewart/SyncthingWindowsSetup) instala-o e arranca-o ao iniciares
   sessão (**Start Syncthing automatically when logging on**, já ligado).
2. Abre a página dele em `http://localhost:8384`. **Actions** → **Show ID** mostra o ID deste PC.

**No telemóvel**

3. Instala o **Syncthing-Fork** a partir do
   [F-Droid](https://f-droid.org/packages/com.github.catfriend1.syncthingfork/) (a app oficial para Android foi
   descontinuada; esta continua-a).
4. Deixa-o correr em segundo plano: na maior parte dos telemóveis, Definições → Aplicações → Syncthing-Fork → Bateria
   → **Sem restrições**. A poupança de bateria é a razão mais comum para uma sincronização não correr;
   [dontkillmyapp.com](https://dontkillmyapp.com) tem os passos de cada marca.
5. Na app, junta o PC como dispositivo, com o ID dele (a app pode lê-lo de um código QR). No PC, aceita o telemóvel
   quando o Syncthing perguntar.

**A pasta do vault**

6. No PC: **Add Folder**. **Folder Label**: o nome do vault. **Folder Path**: a pasta do vault. Partilha-a com o
   telemóvel, e depois **Save**.
7. No telemóvel, aceita a pasta quando a app a oferecer, e dá-lhe uma pasta nova e vazia (por exemplo
   `Documents/NotesBook`). Vazia, a primeira sincronização só copia, sem conflitos.
8. Deixa de fora os separadores abertos do Obsidian, que ele está sempre a reescrever de cada lado: nos padrões a
   ignorar da pasta (o ficheiro `.stignore` na raiz dela, que o Syncthing nunca sincroniza: junta-o nos dois
   dispositivos), põe

   ```
   /.obsidian/workspace.json
   /.obsidian/workspace-mobile.json
   ```

9. Quando a pasta estiver **Up to Date** no telemóvel, abre-a como vault no Obsidian, e escolhe-a como pasta do vault
   na app do NotesBook.

**O vault já está no telemóvel?** Começa na mesma com uma pasta vazia, e apaga a cópia antiga quando a nova estiver em
dia.

**Versões antigas (opcional):** com **Trash Can File Versioning** num dispositivo, o Syncthing guarda lá a versão
antiga de um ficheiro que outro dispositivo mudou ou apagou, numa pasta `.stversions`. Define-se por pasta, em cada
dispositivo; normalmente está desligado.

O que esperar:

- O Syncthing envia uma alteração em segundos, mas só enquanto **os dois dispositivos estão ligados** e a corrê-lo: o
  que muda com o PC desligado espera até ele voltar. No PC, o NotesBook também pede ao Syncthing que volte a ler o
  vault depois de cada atualização, assim que o vault esteja parado há 15 segundos (no máximo dois minutos depois da
  atualização), para que o que ele escreveu e o que estavas a escrever sigam juntos. Não há nada para configurar: lê o
  endereço da página do Syncthing, a chave da API e a pasta que tem o vault do `config.xml` do próprio Syncthing. A
  app do telemóvel não pede (não tem acesso à rede); lá, o Syncthing vê as alterações sozinho enquanto corre.
- Em redes diferentes, os dispositivos ligam-se na mesma, por intermediários (relays) se tiver de ser. As ligações são
  sempre cifradas de ponta a ponta: os relays não veem os ficheiros. Para sincronizar só em casa, nas opções do
  Syncthing no telemóvel desliga **NAT traversal**, **Global Discovery** e **Relaying**, e deixa ligado **Local
  discovery**.
- No Windows, uma rede definida como **Pública** pode obrigar a usar os relays: põe a rede de casa em **Privada**.
- O Syncthing guarda a sua própria pasta `.stfolder` (e `.stversions`) dentro da pasta; o Obsidian salta os nomes que
  começam por um ponto.

O Syncthing corre quer o Obsidian esteja aberto ou não, de qualquer dos lados. Os plugins do Obsidian só sincronizam **enquanto
o Obsidian está aberto**:

- o que o NotesBook escreve no PC chega ao telemóvel enquanto o Obsidian corre no PC;
- os ficheiros da app chegam ao PC depois de abrires o Obsidian no telemóvel, e enquanto o Obsidian corre no PC.

Com o Git, define o plugin Git para gravar e sincronizar de tantos em tantos minutos (Settings → Git → Automatic), dos
dois lados, ou os ficheiros esperam até correres **Commit-and-sync**. O Git não faz cópias de conflito: quando o PC e
o telemóvel mudam as mesmas linhas, a nota fica com as duas versões, entre linhas `<<<<<<<` e `>>>>>>>`, e a linha de
estado da agenda di-lo no caso de uma nota diária recente. Fica com o lado que queres e apaga os marcadores.

## Instalar a app

1. **Arranja o APK:**
   - com o código QR das definições (**Primeiros passos**, passo 5, ou o ecrã **Telemóvel**): abre a transferência da
     app da última versão no GitHub; ou
   - com **Copiar a app** (nos mesmos ecrãs): copia a que foi feita neste PC para a pasta do APK (em Geral;
     normalmente uma pasta `NotesBook-os` ao lado do vault), como `NotesBook-<version>.apk`; no telemóvel, abre-a a
     partir daí (com o Syncthing, partilha também essa pasta com o telemóvel).
2. **Toca no APK.** O Android pede para deixares o browser (ou o gestor de ficheiros) instalar apps: deixa, e depois **Instalar**
   (ou **Atualizar**).

### O Auto Blocker da Samsung

Nos telemóveis Samsung, o **Auto Blocker** bloqueia apps de fora da Galaxy Store e da Play Store. Para instalar:

1. Definições → Segurança e privacidade → **Auto Blocker** → desliga-o.
2. Instala a app.
3. Volta a ligar o Auto Blocker. A app instalada continua a funcionar; só precisas de o desligar outra vez para
   instalar uma atualização.

### O Google Play Protect

O Play Protect pode dizer que a app é desconhecida ou pedir para a analisar, por não vir da Play Store: escolhe **Mais
detalhes → Instalar mesmo assim** (ou **Instalar sem analisar**). Deixa o Play Protect ligado.

## Preparar a app

1. **Origens:** nas apps que registam os teus dados (Samsung Health, Google Fit, a tua app de treino…), deixa-as
   escrever no Health Connect: passos, exercício, e o mais que os teus hábitos usem.
2. **Pasta do vault:** na app, toca em **Escolher o vault**, depois em **Pasta do vault**, e escolhe a pasta
   do vault no telemóvel (por exemplo Armazenamento interno → Documents → o teu vault): a que tem o `NotesBook.json`, e
   a mesma que o Obsidian abre lá, se o usas. A app cria lá a pasta dela, se ainda não existir.
3. **Permissões do Health Connect:** nas definições da app, toca em **Health Connect** e aceita o que pede
   e, se for oferecido, **o acesso em segundo plano**. Para verificares mais tarde: Definições → Segurança e
   privacidade → Privacidade → **Health Connect** → Permissões das apps → NotesBook.
4. **Bateria:** Definições → Aplicações → NotesBook → Bateria → **Sem restrições**. Num Samsung, também Definições →
   Bateria → Limites da utilização em segundo plano → **Apps que nunca suspendem** → junta o NotesBook. Se não, o
   telemóvel pode atrasar ou saltar as sincronizações em segundo plano.

**As definições** (a roda dentada no canto superior direito) começam por mostrar quando a app sincronizou pela última vez, com uma marca como nas definições: **sincronizado**
(verde), **atrasado** (amarelo: sem sincronizar há um dia), **nunca sincronizou**, ou **falhou** (vermelho). São claras ou escuras
como o telemóvel, com as cores das definições do PC. Por baixo, como na linha de estado do widget, dizem se os teus dados
estão no PC (com **toca em Abrir a Home para enviar** quando não estão, e **toca em Sincronizar agora** depois de um dia sem
sincronizar), e depois o que a sincronização leu, em mosaicos (passos de hoje, treinos, os dias com cada um dos outros
tipos), e o que mudou. **Abrir a Home** abre a nota Home do vault no Obsidian. Enquanto a pasta do vault e o Health
Connect não estiverem preparados, uma linha por baixo diz o que falta. Mais abaixo estão a
ligação, em que cada linha abre o que a muda, o aspeto do widget, as notificações e o que a app faz.

**Com um plugin de sincronização (o Git, por exemplo), instala o plugin Advanced URI no Obsidian do telemóvel.** Os
plugins de sincronização não reparam nos ficheiros escritos fora do Obsidian, por isso os ficheiros da app ficam à
espera no telemóvel até alguma coisa os fazer sincronizar. Com o Advanced URI, **Abrir a Home** também corre o comando da
sincronização do vault (o **Commit-and-sync** do plugin Git, por exemplo). Sem ele, Abrir a Home só abre o Obsidian, e és
tu que corres o comando na paleta de comandos.

Com o Syncthing não há comando para correr, nem é preciso o Advanced URI: Abrir a Home só abre o Obsidian, e o Syncthing
envia os ficheiros da app à medida que mudam, enquanto o PC está ligado.

**Lembrar-me de enviar os ficheiros para o PC** (Definições → Notificações, normalmente desligado): depois de uma sincronização
em segundo plano que mudou os ficheiros, a app mostra uma notificação silenciosa; tocar nela faz o que Abrir a Home faz.
Desaparece quando tocas nela, quando usas Abrir a Home, ou assim que o PC tem os ficheiros. Ao ligá-la, a app pede para
deixares mostrar notificações. Com o Syncthing os ficheiros vão sozinhos, por isso a app esconde esta opção e nunca
mostra a notificação. Com o widget no ecrã principal também não há notificação: a linha de estado do widget diz o
mesmo, com o seu ↗.

**O ícone da app** é o caderno sem fundo e de capa escura, com um rebordo claro no modo escuro. Muda quando abres a app, ou
quando ela voltar a sincronizar. Alguns ecrãs principais põem um círculo deles por trás.

**O widget** (4×2, ou de 4×1 até mais alto): no ecrã principal, toca e mantém → Widgets → NotesBook. Mostra, claro ou
escuro como o telemóvel:

- a marca da última sincronização (sincronizado, atrasado, nunca sincronizou, falhou), e três botões: **＋**, uma nota nova para a
  Inbox do PC (vê **Captura rápida**, abaixo); **Abrir a Home**, que faz o que faz o botão da app (o Obsidian na Home e,
  com o Advanced URI, a sincronização do vault, que envia os ficheiros para o PC), e **sync**, que sincroniza ali
  mesmo quando o Health Connect deixa a app ler em segundo plano, e se não abre a app, que sincroniza ao abrir;
- uma linha de estado, quando há alguma coisa a fazer: **Sincronizou há 2 dias · toca em ⟳ para sincronizar** (amarelo) depois de
  um dia sem sincronizar; **A caminho do PC** (cinzento) na primeira hora depois de uma sincronização que o PC
  ainda não tem, enquanto a sincronização do vault a leva; depois **Ainda não está no PC · toca em ↗ para enviar** (amarelo):
  Abrir a Home abre outra vez o Obsidian, e a sincronização do vault envia os ficheiros. Quando o PC tem a última
  sincronização do telemóvel, a marca já diz **sincronizado**, por isso a linha dá lugar aos avisos do PC, ou diz **Tudo no
  PC · nada a fazer** quando não há nenhum (o widget 4×1 mostra então o nome da app e uma barra verde). O PC diz
  ao telemóvel o que tem através do `NotesBook.json`, que também volta com a sincronização do vault;
- o que precisa de atenção no PC, como no cartão **Do PC**: tocar numa linha abre a nota dela. O aviso do PC de
  que os ficheiros do telemóvel não lhe chegaram, ou de que o telemóvel não sincronizou, fica de fora, porque a linha
  de estado já o diz.

É desenhado outra vez depois de cada sincronização e de 30 em 30 minutos, por isso uma sincronização que parou aparece
como **atrasado** sem abrires a app. Tocar em qualquer outro sítio abre a app. A disposição segue a altura:

- **mais alto (3 linhas ou mais):** o estado e cada aviso em cartões que dividem a altura, cada um com uma barra da
  sua cor, como um widget de calendário marca os eventos;
- **4×2:** a linha de estado e o aviso mais urgente, ou os dois mais urgentes quando não há nada a fazer, com **+2**
  quando há mais;
- **4×1:** uma linha: **NotesBook** e uma barra verde quando está tudo bem; **NotesBook** e a marca enquanto
  sincroniza, ou quando está atrasado ou falhou; ou, com alguma coisa a fazer, a marca e o quê (**Por enviar**, **Por
  sincronizar**). Depois, quantas coisas precisam de atenção no PC, com a barra da cor da mais urgente, e os botões. Os
  dados a caminho do PC não são referidos: não há nada a fazer por eles.

**Aspeto do widget** (nas definições, ou nas definições do próprio widget, com um toque longo no Android 12 ou posterior)
define a transparência do fundo e dos cartões; o widget muda à medida que moves os controlos.

**Do PC:** a app mostra o que precisa de atenção no PC (a mesma lista do menu do ícone junto ao relógio) em **Do
PC**, como os cartões do widget; tocar num abre a nota dele no Obsidian. Como no widget, o aviso de que os
ficheiros do telemóvel não chegaram ao PC fica para a linha de estado, acima. **Notificações do PC** (Definições
→ Notificações) avisa uma vez quando a revisão desta semana está pronta, e quando os ficheiros deste telemóvel não
chegaram ao PC; este último não com o widget no ecrã principal, porque a linha de estado dele di-lo.

**Captura rápida:** partilha uma ligação ou um texto de qualquer app com a **Inbox do NotesBook** (o Partilhar do Android),
ou toca no **＋** do widget. Uma janela pequena recebe um título (opcional) e o texto; **Guardar na inbox** junta-o ao
ficheiro das notas partilhadas da app. Quando esse ficheiro chega ao PC com a sincronização do vault, a atualização
seguinte faz dele uma nota na Inbox: com o nome do título, ou da primeira linha do texto, ou do site e da página de
uma ligação (`example.com – lemon cake`), ou "Nota rápida" e a hora. Cada uma é feita uma só vez, mesmo que entretanto
tenhas tirado a nota da Inbox. Uma ligação para um livro, filme, série ou jogo (StoryGraph, Goodreads, Letterboxd,
Trakt, TMDB, Backloggd, IGDB) dá antes uma nota de media, e uma para um jogo de mesa a ser jogado (YouTube, Twitch) dá
a nota de um liveplay. Com um separador de receitas, um link pode ir antes para lá, com o botão **Guardar em** e o nome do
separador: vê **Captura rápida** e **Liveplays** em [Como funciona](how-it-works.md).

## Quando sincroniza

De 3 em 3 horas em segundo plano (quando o Health Connect do telemóvel deixa ler em segundo plano), quando abres a
app, e com **Sincronizar agora**. De cada vez, volta a escrever os últimos 7 dias, para apanhar dados atrasados e correções; os
dias mais antigos ficam como estão.

- **Os passos** são o total diário do Health Connect, que conta uma só vez os passos do telemóvel e do relógio.
- **Os treinos** registados por duas apps ao mesmo tempo (sobrepostos em pelo menos metade do mais curto) aparecem uma
  vez.

## Atualizações

Quando sai uma versão nova da app, o PC descarrega-a do GitHub e põe-na na pasta do APK (`NotesBook-os` ao lado do
vault, a não ser que a tenhas mudado no ecrã Geral), e só fica com ela se corresponder ao SHA-256 da versão. A app diz
então que ficheiro abrir: abre-o no gestor de ficheiros do telemóvel. O Android oferece **Atualizar**, e a app mantém
a pasta e as permissões.

A app em si nunca descarrega nada: não tem acesso à internet. Se o PC não conseguir pôr lá o ficheiro (não há pasta do
APK, ou a transferência falhou), a app mostra em vez disso o endereço da transferência, para o browser do telemóvel.

## Privacidade

A app não tem permissão para usar a internet: não pode enviar nada para lado nenhum. Só lê do Health Connect (os tipos
que os teus hábitos usam, com a tua permissão) e nunca lá escreve. Na pasta do vault que escolheste, lê o que o caderno
mostra e escreve os seus ficheiros e o que marcas, escreves ou juntas. As cópias das notas que mudou ficam no telemóvel,
e vão-se quando removeres a app.
