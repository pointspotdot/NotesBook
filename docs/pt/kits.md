# Kits

Um **kit** é tudo o que diz respeito a uma coisa a que vais voltando: um jogo a solo, um curso, um manual, um livro de
padrões. Guarda a origem (quase sempre um PDF), uma página que diz como se usa e onde paraste, e uma nota por cada vez
que o usas (uma sessão, uma aula, um mês de jogo). O NotesBook não faz os kits funcionar; isto é uma convenção, com
dois modelos para começar.

## A arrumação

```text
Games/Lantern Keep/                       ← a pasta do kit, com o nome dele
├── Lantern Keep.md                       ← a nota principal (do modelo Kit)
├── _files/
│   └── Lantern Keep.pdf                  ← a origem
└── Sessions/                             ← as entradas (do modelo Entry, ou de um do próprio kit)
    ├── 2026-12-06 First night.md
    └── 2026-12-13 The north tower.md
```

- **A nota principal** tem o mesmo nome da pasta. Diz o que é o kit, como começar, onde paraste, e tem ligações
  diretas para as páginas do PDF: `[[Lantern Keep.pdf#page=12|Random encounters]]` abre o PDF na página 12. O bloco **Entradas**
  dela lista todas as notas cuja propriedade `kit` tem uma ligação para ela.
- **A origem** vai para uma pasta `_files` ao lado da nota principal. Com **Files and links → Default location for new
  attachments → In subfolder under current folder → `_files`**, no Obsidian, um PDF largado em cima da nota principal
  vai lá parar sozinho. A verificação do vault mostra esta definição como informação.
- **As entradas** ligam de volta com uma propriedade `kit` (`kit: "[[Lantern Keep]]"`), para a nota principal as poder
  listar. Um kit pode ter o seu próprio modelo de entrada (um jogo de diário pode ter um por cada mês do jogo); o
  geral é **Entry**.

## Os modelos

A verificação do vault oferece-se para criar dois modelos na pasta dos modelos (como pontos ℹ️: são opcionais):

- **Kit**: `type: kit`, `system`, `source`, `status: in progress`; secções Onde parei, Como começar, Referência rápida
  (ligações para páginas), Entradas (um bloco Dataview) e As minhas notas.
- **Entry**: `kit`, `date`; secções O que aconteceu e Onde parei.

São feitos na língua em que o NotesBook escreve (em inglês: Where I left off, How to start…). Com
`status: in progress` (ou `em curso`), um kit é um projeto: a agenda de hoje mostra-o com as linhas preenchidas do **Onde
parei** dele (vê Como funciona). Muda o estado para `paused` ou `finished` (`em pausa` ou `acabado`) quando o puseres
de lado.

Os kits feitos a partir dos modelos antigos tinham **Where I stopped**, que a agenda não lê. A verificação do vault
mostra-os com um ⚠️, e Corrigir muda o nome do título nos modelos, nos kits e nas entradas, e junta
`status: in progress` ao modelo Kit. Um kit que já tenhas mantém as propriedades: põe-lhe tu `status: in progress` se
o estiveres a usar agora.

Para começar um kit: faz a pasta dele, cria lá a nota principal a partir do **Kit** com o nome da pasta, larga o PDF
em cima da nota (vai para `_files`), e depois acerta os números das páginas na Referência rápida. Para cada sessão ou
aula, cria uma nota a partir do **Entry** (ou do modelo do próprio kit) e preenche a propriedade `kit`.

## Passar um projeto que já existe para um kit

Nada precisa de mudar de sítio para as ligações continuarem a funcionar: o Obsidian encontra `[[Lantern Keep.pdf]]`
onde quer que o PDF esteja. A arrumação de um kit só põe as coisas onde as vais procurar. Com **Automatically update
internal links** ligado, mudar a nota principal ou as entradas de sítio mantém todas as ligações certas.
