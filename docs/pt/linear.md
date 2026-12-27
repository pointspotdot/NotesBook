# Linear

O NotesBook pode mostrar as tuas issues do [Linear](https://linear.app/) com as tarefas do dia, e dar uma como feita no
Linear quando a marcas. Funciona com ou sem conta Google.

## O que faz

- **Que issues:** as que estão atribuídas a ti e estão **em curso**, ou são **para hoje ou para antes**. As outras ficam
  no Linear. Uma issue passada a outra pessoa sai da tua agenda.
- **Marcar** uma issue passa-a para o primeiro estado *completed* da equipa no Linear. Desmarcá-la devolve-a ao primeiro
  estado *unstarted* da equipa (normalmente, Todo).
- **Feita ou cancelada no Linear:** uma issue concluída lá aparece marcada até ao fim do dia, e depois sai da agenda. Uma
  cancelada sai logo.

O NotesBook não muda nada no Linear além do estado de uma issue que marcas. O título, o dia e a pessoa a quem está
atribuída mudam-se no Linear.

## Onde as vês

- **No caderno:** em **Hoje** e na página **Tarefas**, com o nome da equipa. **↗** abre a issue no Linear.
- **No telemóvel:** o mesmo, como o PC as escreveu da última vez. O que marcas chega ao Linear depois de o vault
  sincronizar e de o PC atualizar.
- **No Obsidian:** na agenda da nota do dia, para marcar também lá. O número da issue é uma ligação para a página dela:

  `- [ ] [ENG-12](https://linear.app/…) Corrigir a página de entrada · *Linear ENG* %%t42%%`

Atualiza a app do telemóvel ao mesmo tempo que o PC: uma mais antiga mostra o endereço da ligação no título.

## Ligar

1. No Linear, abre **Settings → Account → Security & Access** e cria uma chave da API só tua. Precisa de permissão para
   ler e para escrever, porque marcar uma issue muda-a. Se não consegues criar uma, os administradores do workspace
   podem ter desligado isso para os membros: fala com eles.
2. No NotesBook, abre **Definições → Google → Contas**. Em **Linear**, cola a chave e escolhe **Ligar**. O NotesBook
   experimenta-a primeiro com o Linear, e só a guarda se o Linear a aceitar.

As issues aparecem na próxima atualização, dentro de poucos minutos.

**Remover a chave** tira o Linear da agenda. A chave continua válida até a revogares no Linear.

## Privacidade

- A chave fica só neste PC, em `%LOCALAPPDATA%\notesbook-os\linear\key.json`, encriptada pelo Windows para o teu
  utilizador, como as sessões da Google. Nunca está no ficheiro das definições, numa exportação, no vault ou no
  `NotesBook.json`.
- Os números e os títulos das issues ficam escritos nas tuas notas do dia, por isso vão para onde o vault sincronizar: o
  telemóvel, um repositório Git. Pensa nisso se as issues do teu trabalho forem confidenciais.
- O NotesBook só fala com a API do Linear (`api.linear.app`).

## Quando alguma coisa corre mal

- **"o Linear recusou a chave da API"**, na linha de estado da agenda e no ícone junto ao relógio: a chave foi revogada,
  ou as chaves da API foram desligadas no workspace. Cria uma nova e põe-na no ecrã Contas. O que marcaste entretanto
  fica guardado, e é enviado quando o Linear aceitar a chave nova.
- **"por enviar ao Linear"**: há uma marcação à espera, porque não foi possível chegar ao Linear ou a chave só deixa ler. A
  próxima atualização tenta outra vez.
- **Sem internet**, as issues ficam na agenda como estavam.
