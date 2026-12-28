# Usar o NotesBook no telemóvel

Como fazer as coisas do dia a dia na app para Android, e para que são as permissões que ela pede. Para a instalares, ou
para procurares um pormenor, vê [App do telemóvel](phone-app.md).

A app mostra as notas que estão no telemóvel, por isso funciona sem internet e com o PC desligado. O que precisa de
internet, como o Google, o Linear ou as capas, é o PC que o faz, quando as notas lá chegam.

## Encontrar as coisas

- **Em baixo** estão o **Início**, o **Hoje**, o último separador que abriste, e o **Mais**, com todos os separadores.
- **Toca numa nota** para a leres. O **‹**, em cima, ou voltar atrás no telemóvel, leva-te para onde estavas.
- **A lupa**, nos separadores, encontra notas pelo nome e pelo que dizem.
- **A seta redonda** volta a ver as notas. **A roda dentada** abre as definições.

## Escrever

- **Na nota de hoje:** abre o **Hoje** e toca na caixa por baixo de **Notas**, ou no lápis em cima.
  A caixa está lá enquanto não tiveres escrito nada.
- **Noutra nota qualquer:** abre-a e toca no lápis. O **✓** guarda.
- **Uma coisa rápida, a partir de qualquer app:** partilha-a com a **Inbox do NotesBook**. O **＋** do widget faz o mesmo no ecrã principal.
- **Para mudares o nome a uma nota, a moveres, arquivares ou eliminares:** abre-a e toca em **⋯**.

## Juntar alguma coisa

Toca no **+**, em cima. No **Hoje**, propõe uma nota, uma tarefa, alguma coisa que leste ou viste, alguém com quem
estiveste e, com o Linear ligado, uma issue. Num separador, cria o que esse separador guarda: uma receita nas receitas, um
projeto nos projetos.

## Hábitos e tarefas

- **Um hábito com um círculo vazio** marca-se com um toque. Um com um número ou uma palavra pergunta-a. Os cinzentos, como
  os passos, preenchem-se sozinhos.
- **Uma tarefa** marca-se no círculo. Toca no texto para o mudares, ou ao dia, ou para dizeres com quem é. Toca num
  evento para dizeres com quem é.
- **Histórico ›**, ao lado dos hábitos, mostra como tem corrido cada um.

## Issues do Linear

Com o [Linear](linear.md) ligado no PC, e uma nota para cada issue ligada lá, o separador com essas notas mostra as issues
por estado. Toca no estado para o mudares, ou abre a issue para lhe mudares a prioridade, a data ou a pessoa.

## As mesmas notas no Obsidian

O Obsidian no telemóvel abre a mesma pasta, por isso o que escreves num aparece no outro.

- **Um hábito** é uma propriedade no cimo da nota do dia: marca-a, ou escreve o número.
- **Uma tarefa para o Google** é uma linha como `- [ ] Comprar lâmpadas #gtask/home`, com a etiqueta de uma das tuas listas.
- **Uma issue para o Linear** é uma linha como `- [ ] Corrigir o menu #linear`.
- **Não escrevas entre as linhas** que começam por `%% vault-sync`: o PC volta a escrever aí.

Vê [Usar o NotesBook no Obsidian](obsidian.md) para o resto.

## Quando falta alguma coisa

- **Falta uma nota do PC:** não é a app que traz as notas, é outro programa, como o Syncthing. Vê se está a correr dos dois
  lados.
- **O Google ou o Linear não têm o que mudei:** segue quando as notas chegam ao PC e o PC atualiza. Com o PC desligado,
  espera.
- **Faltam os passos ou o sono:** nas definições da app, em **Acesso ao Health Connect**, cada tipo de dados diz se está
  permitido. A app que os regista, como a Samsung Health, também tem de os escrever no Health Connect.
- **Falta uma capa:** é o PC que a vai buscar. Aparece depois de o PC atualizar e de as notas sincronizarem.

## As permissões, e para que são

Podes dizer que não a tudo menos à pasta, e o caderno funciona na mesma.

| O que o Android pede | Para quê | Se disseres que não |
| --- | --- | --- |
| **Instalar apps** a partir do browser ou do gestor de ficheiros | A app não está na Play Store: instala-se a partir de um ficheiro. Podes voltar a desligar isto no fim | A app não se instala |
| **Acesso a uma pasta** | É onde estão as tuas notas. A app lê-as, e escreve o que escreves, marcas ou juntas. Só vê a pasta que escolheres | Não há nada para mostrar |
| **Health Connect:** passos, exercício, sono e outros | Para preencher os teus hábitos. Só pede os tipos de dados que os teus hábitos usam, e o período só se seguires o teu ciclo. Lê-os e nunca os muda | Esses hábitos ficam vazios, ou escreve-los tu |
| **Health Connect, em segundo plano** | Para os ler de 3 em 3 horas, sem abrires a app | São lidos quando abres a app |
| **Notificações** | Para o que precisa de ti no PC, e os avisos que ligares nas definições da app | Não recebes avisos |
| **Bateria sem restrições**, que escolhes tu nas definições do Android | Para o Android não atrasar nem saltar a leitura em segundo plano | Pode chegar atrasada |

**O que nunca pede:**

- **Internet.** A app não tem essa permissão, por isso não consegue enviar as tuas notas nem os teus dados de saúde para lado
  nenhum.
- **A câmara ou as tuas fotografias.** Para juntares uma fotografia, abre-se a câmara ou a galeria do telemóvel, que dá à app só essa.
- **A tua localização, os contactos ou o calendário.** Os eventos vêm do PC, já escritos nas notas.

**Os teus dados de saúde ficam escritos na pasta das tuas notas**, para o PC os ler. Vão para onde essa pasta for: o teu PC,
e qualquer nuvem ou repositório Git com que a sincronizes.

**Na lista completa do Android** há mais algumas, que ele dá sem perguntar: ver ligações de rede, executar no arranque,
impedir que o telemóvel adormeça, e executar um serviço em primeiro plano. Vêm com a biblioteca do Android que faz a leitura
em segundo plano. Ver se há rede não é usá-la: para isso era precisa a permissão de internet, que a app não tem.

**Para mudares de ideias:** a pasta e o Health Connect estão nas definições da app, em **Ligação**. O resto está nas
definições do Android, em **Aplicações → NotesBook**. Para retirares o que permitiste no Health Connect, abre **Health
Connect → Permissões das apps → NotesBook**.
