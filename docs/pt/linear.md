# Linear

O NotesBook pode trazer as tuas issues do [Linear](https://linear.app/) para os teus dias: na agenda com as tarefas, num
quadro, nos teus projetos e na revisão semanal. Também as podes criar e mudar a partir daqui. Funciona com ou sem conta
Google.

Para começar, [liga-o](#ligar). As issues passam a aparecer na agenda. As [notas e o
quadro](#uma-nota-para-cada-issue-e-um-quadro) estão desligados até os ligares.

## O que faz

- **Que issues:** as que estão atribuídas a ti e estão **em curso**, ou são **para hoje ou para antes**. As outras ficam
  no Linear. Uma issue passada a outra pessoa sai da tua agenda.
- **Marcar** uma issue passa-a para o primeiro estado *completed* da equipa no Linear. Desmarcá-la devolve-a ao primeiro
  estado *unstarted* da equipa (normalmente, Todo).
- **Feita ou cancelada no Linear:** uma issue concluída lá aparece marcada até ao fim do dia, e depois sai da agenda. Uma
  cancelada sai logo.

O NotesBook cria as issues que lhe pedires. Nas outras só muda o estado, quando marcas uma, arrastas o cartão dela ou
escolhes outro, a pessoa a quem está atribuída, quando a dás a alguém, e a data e a prioridade, quando as mudas. Envia
também a descrição e os comentários que escreveres na nota de uma issue. O título muda-se no Linear.

## Ligar

1. No Linear, abre **Settings → Account → Security & Access** e cria uma chave da API só tua. Precisa de permissão para
   ler e para escrever, porque marcar uma issue muda-a. Se não consegues criar uma, os administradores do workspace
   podem ter desligado isso para os membros: fala com eles.
2. No NotesBook, abre **Definições → Contas → Linear**, cola a chave e escolhe **Ligar**. O NotesBook
   experimenta-a primeiro com o Linear, e só a guarda se o Linear a aceitar.

As issues aparecem na próxima atualização, dentro de poucos minutos.

**Remover a chave** tira o Linear da agenda. A chave continua válida até a revogares no Linear.

## Onde as vês

- **No caderno:** em **Hoje** e na página **Tarefas**, com o nome da equipa. **↗** abre a issue no Linear.
- **No telemóvel:** o mesmo, como o PC as escreveu da última vez, e todas no separador com as notas das issues. O que marcas chega ao Linear depois de o vault
  sincronizar e de o PC atualizar.
- **No Obsidian:** na agenda da nota do dia, para marcar também lá. O número da issue é uma ligação para a página dela:

  `- [ ] [ENG-12](https://linear.app/…) Corrigir a página de entrada · *Linear ENG* %%t42%%`

Atualiza a app do telemóvel ao mesmo tempo que o PC: uma mais antiga mostra o endereço da ligação no título.

## Criar uma issue

- **No caderno:** em **Tarefas**, escolhe **Linear** como a lista quando juntas uma tarefa. No separador com as notas das
  issues, escolhe **Nova issue**. A issue é tua, a não ser que escolhas outra pessoa, e fica logo no Linear.
- **No telemóvel:** toca em **+**, no **Hoje**, nas **Tarefas** ou no separador com as notas das issues, e escolhe **Issue
  do Linear**. Fica escrita na nota do dia, como no Obsidian, e o PC cria-a depois de o vault sincronizar.
- **No Obsidian:** escreve uma tarefa com `#linear`, em qualquer nota:

  ```md
  - [ ] Corrigir o menu #linear
  - [ ] Corrigir o menu #linear/eng @Ana 📅 2026-12-30
  ```

  A segunda diz a equipa, pela chave dela no Linear (`ENG`), dá a issue a alguém e marca o dia. Com uma só equipa, a chave
  não é precisa. O nome vem logo a seguir à etiqueta.

Uma linha no Obsidian espera até a nota estar parada há um minuto, ou pela atualização a seguir, para a poderes acabar de
escrever. Depois recebe o link da issue, e o visto dela e o da issue acompanham-se. Deixa ficar o `#linear`: é o que as
liga. Se apagares a linha, a issue fica no Linear.

Se a equipa ou a pessoa não for clara, não se cria nada, e a linha de estado da agenda diz porquê. Sem internet, a linha
espera. Uma issue sem dia aparece na tua agenda quando estiver em curso.

**Se já usas `#linear` para outra coisa,** atenção: todas as tarefas por fazer com essa etiqueta passam a issues assim que o
Linear estiver ligado.

## Mudar o estado de uma issue

O visto só diz que uma issue está feita. Para os outros estados (In Progress, In Review e outros que a tua equipa tenha),
escolhe **Mudar** ao lado da issue em **Hoje** ou em **Tarefas**, no caderno, e depois **Mudar o estado**. O Linear muda logo.
No telemóvel, toca no estado, no separador das issues; segue na atualização seguinte. No Obsidian, usa
o quadro aqui em baixo, ou o `state` na nota da issue.

## Mudar a data e a prioridade

- **No caderno:** em **Hoje** ou em **Tarefas**, escolhe **Mudar** ao lado da issue, e depois a prioridade, **Para quando** ou
  **Sem data**. O Linear muda logo. Na página **Issues do Linear** (mais abaixo), estão as duas debaixo do título.
- **No telemóvel:** abre a nota da issue, e toca na prioridade ou na data, em cima. Segue depois de o vault sincronizar.
- **No Obsidian:** na nota da issue (mais abaixo), muda `due` ou `priority`. A prioridade fica com a palavra do Linear
  (`Urgent`, `High`, `Medium` ou `Low`), mas podes escrever `Urgente`, `Alta`, `Média` ou `Baixa`. Para a tirares, deixa a
  propriedade vazia. Segue na atualização seguinte.

Um dia ou uma prioridade que o Linear não tenha volta ao que era, e a linha de estado da agenda di-lo. Uma issue para
depois de hoje sai da agenda de hoje, a não ser que esteja em curso.

## Dar uma issue a outra pessoa

- **No caderno:** ao lado da issue, em **Hoje** ou em **Tarefas**, escolhe **Mudar**, **Atribuir a** e depois a pessoa. O Linear muda
  logo.
- **No Obsidian:** escreve `@` e o nome no fim da linha da issue, na agenda. Segue na atualização seguinte:

  `- [ ] [ENG-12](https://linear.app/…) Corrigir a página de entrada · *Linear ENG* %%t42%% @Ana`

- **Na nota da issue** (mais abaixo): muda `assignee` para o nome da outra pessoa. No telemóvel, toca em **Pessoa**, em cima.

O primeiro nome chega, quando só uma pessoa da equipa o tem. Se ninguém tiver esse nome, ou se houver mais do que uma
pessoa com ele, nada muda, e a linha de estado da agenda di-lo até à atualização seguinte. A pessoa tem de ser membro da equipa da issue no Linear.

Uma issue dada a outra pessoa sai da tua agenda. Se foste tu que a criaste, ou se tem uma nota, continua no quadro aqui em
baixo. A app do telemóvel não tem a lista de pessoas: propõe os nomes que as tuas issues já têm, e podes escrever outro.

## Uma nota para cada issue, e um quadro

Está desligado até o ligares: em **Definições → Contas → Linear**, escolhe **Criar** ao lado de **Uma nota
para cada issue**. Na atualização seguinte, uma pasta `Linear` no teu vault (`📋 Linear`, se
as outras pastas tiverem ícones) recebe:

- **Uma nota para cada issue aberta** atribuída a ti, e para cada uma que criaste e deste a outra pessoa. As propriedades
  dizem o título, o estado (`state`), a equipa, a quem está atribuída, para quando é e a prioridade.
- **Um quadro kanban**, `Linear.base`, com uma coluna para cada estado das tuas equipas. Precisa do Obsidian 1.14 ou mais
  recente, com o plugin de base **Bases** ligado.

**Arrasta um cartão** para outra coluna, e a issue fica com esse estado no Linear na atualização seguinte. Sem internet,
espera e segue depois. Se o estado também tiver mudado no Linear entretanto, fica o do cartão que arrastaste. Com várias
equipas no quadro, um cartão arrastado para um estado que a equipa dele não tem volta atrás, e a linha de estado da agenda
di-lo.

### No caderno

O separador com as notas abre numa página própria, **Issues do Linear**. Os três botões em cima escolhem o aspeto dela:

- **Grupos:** as issues debaixo de cada estado em que estão.
- **Lista:** todas juntas, primeiro as que têm o dia mais próximo.
- **Colunas:** uma coluna para cada estado, e arrastas as issues entre elas, como no Obsidian.

![As issues em colunas, uma para cada estado](../images/linear.png)

Em **Grupos** e **Lista**, cada issue tem também um menu com o estado. Nas três, podes mudar lá a prioridade e a data. O que
mudas segue para o Linear, e sem internet segue mais tarde. Esta página é para uma pasta no topo do vault, como a `Linear`, e não para uma dentro de outra.

### No telemóvel

O separador com as notas mostra as issues debaixo de cada estado em que estão. Toca no estado ao lado de uma issue para lhe
dares outro, e no título para abrires a nota, onde estão também a prioridade, a data e a pessoa. Uma issue que cries no
telemóvel fica em **A caminho do Linear** até o PC a criar. A app não tem acesso à internet: o que mudas fica escrito na
nota, e é o PC que o envia.

### Bom saber

- **O que escreves numa nota é teu:** o NotesBook só atualiza as propriedades, e delas só o `state`, o `assignee`, o
  `due` e a `priority` vão para o Linear. A descrição e os comentários têm
  partes próprias (mais abaixo).
- **As issues feitas ou canceladas** saem do quadro ao fim de 14 dias. As notas ficam.
- **Muda o nome de uma nota, ou põe-na numa pasta lá dentro**, e ela continua a seguir a issue, pela propriedade `issue`.
  Uma nota que apagues não volta a ser criada.
- **O quadro só é feito uma vez:** muda-o no Obsidian como quiseres. Um estado novo no Linear ganha uma coluna no fim. Um
  quadro feito antes de as notas terem prioridade não a mostra: junta-a em **Propriedades**, no quadro.

Para teres as notas noutra pasta, muda a **Pasta das issues do Linear** em **Definições → Avançado → Pastas e notas**.
**Deixar de criar** deixa ficar as notas que lá estão.

## A descrição e os comentários

A nota de cada issue recebe também três partes no fim, por baixo do que lá tenhas escrito. São as mesmas no Obsidian e na
página da nota, no caderno:

- **Descrição:** a do Linear, e podes mudá-la. Segue para o Linear numa atualização, depois de a nota estar parada há cerca
  de um minuto.
- **Comentários:** os do Linear, só para ler: os últimos 50, cada um com as respostas. Acompanham o Linear em cada
  atualização.
- **Novo comentário:** no Obsidian, escreve-o aí e marca **Enviar para o Linear**. Nada segue antes de o marcares, porque
  outras pessoas o vão ler. No caderno há uma caixa para isso no fim da página, e segue logo.

O que convém saber:

- **Se a descrição também tiver mudado no Linear** entretanto, fica a do Linear, e a tua fica logo por baixo, para as poderes
  juntar. A linha de estado da agenda di-lo.
- **Uma descrição esvaziada volta.** Para a tirares, fá-lo no Linear.
- **Tira uma parte da nota,** com as duas linhas `%%` dela, e ela não volta.
- **As partes de uma issue acabada** ficam como estavam, mas o que lá escreveres ainda segue.
- **As imagens** postas no Linear não aparecem na nota: precisam da tua entrada lá.
- **O código que os plugins do Obsidian correriam** (como `dataviewjs`) só é mostrado, porque outras pessoas podem escrever
  nas tuas issues.

As partes têm o que os teus colegas escrevem no Linear, que fica assim também no teu vault e onde o sincronizares.

## Na revisão semanal

[A revisão semanal](how-it-works.md#a-revisão-semanal) lista as tuas issues completadas nessa semana, em **Acabadas no
Linear**: na nota, na página da semana do caderno e na app do telemóvel. As canceladas e as de outras pessoas não estão lá.
Para não ter esta parte, desmarca-a em **Definições → Revisão da semana**.

## Os teus projetos e as issues deles

Um [projeto](projects.md) teu pode mostrar as issues abertas de um projeto do Linear. No cartão dele, no caderno, escolhe
**Ligar ao Linear** e depois o projeto. No Obsidian, junta a propriedade `linear` à nota, com o endereço do projeto no
Linear, ou o nome dele:

```yaml
status: em curso
linear: https://linear.app/example/project/new-site-0a1b2c3d4e5f
```

Na atualização seguinte, a nota recebe no fim uma parte **Linear**, com as issues abertas desse projeto, de toda a gente:
até 20, primeiro as que estão em curso. O cartão no caderno mostra quantas são e as três primeiras. Podes mudar essa parte
de sítio na nota. Se a apagares, não volta.

- **Só os projetos em curso e em pausa** são atualizados. Um acabado fica como estava.
- **Para o desligares,** apaga a propriedade: a parte fica vazia.
- **Quando é que um projeto conta como parado:** sem uma secção de **Atualizações**, qualquer mudança na nota conta como
  movimento, e por isso uma mudança nas issues do Linear também.

## Privacidade

- A chave fica só neste PC, em `%LOCALAPPDATA%\notesbook-os\linear\key.json`, encriptada pelo Windows para o teu
  utilizador, como as sessões da Google. Nunca está no ficheiro das definições, numa exportação, no vault ou no
  `NotesBook.json`.
- Os números e os títulos das issues ficam escritos nas tuas notas do dia, por isso vão para onde o vault sincronizar: o
  telemóvel, um repositório Git. Com uma nota para cada issue, vão também os nomes das pessoas a quem estão
  atribuídas. Pensa nisso se as issues do teu trabalho forem confidenciais.
- O NotesBook só fala com a API do Linear (`api.linear.app`).

## Quando alguma coisa corre mal

- **"o Linear recusou a chave da API"**, na linha de estado da agenda e no ícone junto ao relógio: a chave foi revogada,
  ou as chaves da API foram desligadas no workspace. Cria uma nova e põe-na no ecrã Linear. O que marcaste entretanto
  fica guardado, e é enviado quando o Linear aceitar a chave nova.
- **"por enviar ao Linear"**: há uma marcação ou um cartão arrastado à espera, porque não foi possível chegar ao Linear ou a chave só deixa ler. A
  próxima atualização tenta outra vez.
- **Sem internet**, as issues ficam na agenda como estavam.
