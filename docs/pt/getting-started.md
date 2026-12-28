# Primeiros passos

Este guia segue o que vês da primeira vez: o instalador, umas perguntas sobre o teu caderno, e o primeiro dia dele.
Demora uns cinco minutos. Ligar o Google demora mais dez ou quinze, e pode ficar para depois.

Precisas do Windows 10 ou 11. O resto é opcional: uma conta Google, para veres os teus eventos e tarefas em cada dia;
o [Obsidian](https://obsidian.md/), para abrires lá as mesmas notas; e um telemóvel Android, para a app do telemóvel.

## 1. Instalar

Descarrega o `NotesBook-Setup-<version>.exe` da última versão no GitHub e abre-o.

- Instala-se só para ti, sem direitos de administrador, em `%LOCALAPPDATA%\Programs\NotesBook`.
- Traz a sua própria cópia do Node.js: não há mais nada para instalar.
- O SmartScreen do Windows pode dizer que o fabricante é desconhecido: **Mais informações → Executar mesmo assim**.

No fim, deixa **Open NotesBook** assinalado: abre numa janela própria, com as primeiras perguntas. Depois, abre-o no
menu Iniciar, em **NotesBook**.

## 2. O teu caderno

![Escolher os separadores](../images/setup.png)

Uma pergunta de cada vez. **Voltar** leva à anterior, e nada é criado até à última.

1. **A língua**, para a janela, as pastas e os hábitos.
2. **Onde ficam as tuas notas.** Escolhe uma pasta, e o NotesBook cria-a. Se já tens notas no Obsidian, escolhe a pasta
   delas: ficam como estão, as tuas pastas passam a ser os separadores, e as duas perguntas seguintes não aparecem.
3. **O que queres no teu caderno.** Cada escolha é um separador com a sua pasta: projetos, ideias, media, pessoas,
   saúde, trabalhos manuais e outros. Liga só o que quiseres. O Início, o Hoje e o diário estão sempre lá. Podes mudar tudo
   depois, em **Definições → Aspeto → Separadores**.
4. **O que queres acompanhar todos os dias.** Os hábitos para marcar ou preencher, e outros teus.
5. **O Google**, se usas o Google Calendar ou o Google Tasks. Escolhe **Deixar para depois** e tudo o resto funciona; ligas
   quando quiseres, em **Definições → Contas → Google**. Para ligar já, [Preparar a Google](google-setup.md) tem os passos:
   no fim descarregas um ficheiro, abre-lo aqui, e dás à tua conta um nome curto, como `personal`.

**Criar o meu caderno** cria as pastas, os modelos e as primeiras notas, e abre o caderno numa janela própria. Sem o
Google, abre no **Hoje**. Com o Google, ou com notas de antes, abre em **Primeiros passos**, para o que falta fazer.

## 3. O ecrã Primeiros passos

![O ecrã Primeiros passos](../images/getting-started.png)

**Definições → Início → Primeiros passos** mostra o que falta preparar, por ordem. Uma barra no topo mostra quantos dos
passos necessários estão feitos; sem o Google, os passos dele são opcionais. O passo a fazer agora tem um contorno e a marca **a seguir**; um
passo acabado fecha-se numa linha (clica nela para o voltar a abrir). Cada passo tem, à direita do título, uma ligação
para o seu ecrã, e a lista atualiza-se à medida que avanças. Podes voltar aqui em qualquer altura pela lista dos
ecrãs.

1. **Iniciar sessão na Google.** O NotesBook abre o início de sessão da Google no browser. Escolhe a tua conta e
   aceita todas as permissões que pede. A Google avisa que a app não está verificada: é normal, porque o projeto é
   teu. Escolhe **Continuar** (ou **Avançadas → Aceder a …**).
2. **Escolher os calendários.** Marca os calendários que queres na agenda da nota diária, e escolhe o que os eventos
   deles fazem no vault: nada, uma nota na Inbox, ou uma nota numa pasta à tua escolha. A Google só os lista depois de
   a conta iniciar sessão.
3. **Escolher as listas de tarefas** (opcional). Cada lista do Google Tasks que sincronizas tem uma nota no vault, e
   uma etiqueta (`#gtask/<tag>`) para as tarefas que escreves noutro sítio qualquer.
4. **Preparar o vault.** Num caderno feito aqui, já está. Com notas de antes, a **Verificação do vault** lista os modelos
   e as notas de que o NotesBook precisa e, se usas o Obsidian com a mesma pasta, os plugins e as definições dele.
   **Corrigir tudo** (neste passo, ou na verificação do vault) cria o que falta; mostra primeiro cada
   alteração, e guarda uma cópia de cada ficheiro que muda. Os plugins e as definições do próprio Obsidian mudam-se no Obsidian: cada ponto
   diz onde. Vê [Definições do Obsidian](obsidian-settings.md).
5. **Preparar o telemóvel** (opcional). Instala a app para Android a partir do código QR (ou com **Copiar a app**), e
   segue os passos no ecrã. Vê [App do telemóvel](phone-app.md).
6. **Tudo pronto.** O NotesBook atualiza o vault de poucos em poucos minutos enquanto o PC está ligado
   (**Atualização**, em Geral), e arranca quando inicias sessão no Windows.

![A verificação do vault, com tudo preparado](../images/vault-check.png)

## 4. O primeiro dia

- **A nota diária de hoje** aparece na pasta das notas diárias (`📅 Diário`, num caderno feito aqui), com a agenda no topo: a
  linha de estado (só quando alguma coisa precisa de atenção), e depois **📅 Agenda**: os eventos do dia, seguidos das
  tarefas. Marca lá uma tarefa e ela fica concluída na Google na atualização seguinte.
- **O ícone junto ao relógio** mostra o logótipo do NotesBook. Um ponto de cor quer dizer que alguma coisa precisa de
  ti: passa o rato por cima, ou clica com o botão direito para veres a lista. O Windows 11 pode esconder os ícones
  novos em `^`: vê [As definições](settings.md), "O ícone junto ao relógio".
- **Clica no ícone** para abrires o caderno. Com o botão direito tens uma nota nova na Inbox, **Atualizar agora**, o Obsidian
  e as **Definições**.
- **As notas dos eventos** aparecem na Inbox (ou na pasta que escolheste) para os próximos 14 dias. Escreve nelas à
  vontade: o NotesBook só mantém em dia as suas propriedades e a sua secção.

## O que vem a seguir

- [Usar o caderno](notebook.md): o que faz cada página.
- [Linear](linear.md): se o usas, as tuas issues na agenda e num quadro.
- [Pastas, notas e hábitos](vault-roles-and-habits.md): mudar onde ficam as coisas, e preparar os teus hábitos.
- [Como funciona o NotesBook](how-it-works.md): o que faz cada atualização, a sincronização das tarefas, a revisão
  semanal.
- [As definições](settings.md): cada ecrã, e o ícone junto ao relógio.
- [Resolução de problemas](troubleshooting.md): se alguma coisa não chegar.

## Sem o instalador

Quem programa pode correr o NotesBook a partir de um clone do repositório, com o Node 24: `npm install`,
`npm run webview2` (para a janela das definições), e depois `npm start`. Sem ficheiro de definições, abre-se a mesma
página de preparação. Depois de um `git pull`, o ícone junto ao relógio oferece **Restart NotesBook (updated)**, para
correr o código novo. Vê o `CONTRIBUTING.md` no repositório.
