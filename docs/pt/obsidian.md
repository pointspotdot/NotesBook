# Usar o NotesBook no Obsidian

Podes fazer o teu dia no Obsidian e deixar o NotesBook a trabalhar por trás. Este guia diz o que ele faz lá, o que podes
escrever e no que não deves mexer. Os nomes das pastas, das propriedades e das listas são os habituais em inglês; os teus
podem ser outros.

Se o Obsidian ainda não está preparado, começa por **Definições → Obsidian**, no caderno: vê [Definições do
Obsidian](obsidian-settings.md).

## Como trabalham os dois

O Obsidian e o caderno abrem os mesmos ficheiros, por isso não há nada para importar. O NotesBook passa por eles de poucos
em poucos minutos, com o PC ligado: lê o que mudaste e preenche o que é dele. O Obsidian mostra-o sozinho.

- **O que escreves segue na atualização seguinte**, até cinco minutos depois. Para seguir logo, clica com o botão direito no
  ícone junto ao relógio e escolhe **Atualizar agora**.
- **O Obsidian pode estar fechado.** O NotesBook não precisa dele aberto.
- **Quando alguma coisa precisa de ti**, uma linha que começa por ⚠️ di-lo no topo da agenda do dia.

## O teu dia

O NotesBook cria a nota diária de hoje, a partir do teu modelo. Abre-a a partir da nota **Início**, ou com **Open today's daily
note**, do Obsidian.

- **Os hábitos** são as propriedades no topo. Marca uma caixa, ou escreve um número. Os que o telemóvel preenche, como os
  passos, podes deixar.
- **A agenda** tem os eventos e as tarefas do dia. Marca lá uma tarefa, e fica feita também no Google Tasks ou no Linear. Um
  evento com nota tem uma ligação para ela. Um aniversário aparece lá no seu dia, quando a nota da pessoa o tem em
  `birthday`, como `17/11` ou `17/11/1990`.
- **O que leste, viste, jogaste ou ouviste** vai para as listas `reading`, `watching`, `playing` e `listening`. Escreve uma
  ligação, como `[[Dune]]`: se não houver uma nota com esse nome, o NotesBook cria-a e procura a capa e os detalhes.
- **Aquilo em que trabalhaste** vai para `making`, como ligação para o projeto.
- **O que cozinhaste** vai para `cooking`, como ligação para a receita. Da primeira vez, acrescenta a propriedade, como lista.
- **As tuas palavras** vão para onde quiseres, por baixo da agenda.

Um dia em que estiveste doente ou fora não tem de quebrar os teus dias seguidos: junta a propriedade `rest` à nota desse dia
e marca-a.

## O que podes escrever

| Para isto | Escreve isto | Onde |
|---|---|---|
| Criar uma tarefa no Google Tasks | `- [ ] Comprar lâmpadas #gtask/home` | Em qualquer nota |
| Dar-lhe um dia | `📅 2026-12-30`, no fim da linha | Na mesma linha |
| Juntar a uma lista que sincronizas | `- [ ] Limpar o frigorífico` | Na nota da lista, na pasta `Tasks` |
| Criar uma issue no Linear | `- [ ] Corrigir o menu #linear` | Em qualquer nota |
| Dar uma issue a alguém | `@Ana`, no fim da linha | Na agenda |
| Dizer com quem é uma tarefa ou um evento | `@[[Ana]]`, a seguir às palavras | Na agenda, na nota de uma lista, ou numa tarefa de qualquer nota |
| Dizer que leste um livro | `[[Dune]]` | Em `reading`, na nota do dia |
| Dizer que trabalhaste num projeto | `[[Scarf]]` | Em `making`, na nota do dia |
| Dizer que cozinhaste uma receita | `[[Sopa de tomate]]` | Em `cooking`, na nota do dia |
| Descansar dos hábitos por um dia | `rest`, marcada | Nas propriedades do dia |

Em `#gtask/home`, `home` é a etiqueta da lista, escolhida em **Definições → Contas → Google → Tarefas**. O NotesBook junta um código
como `%%t12%%` ao fim da linha de uma tarefa. Deixa-o ficar: é assim que sabe que tarefa é.

**Apagar uma linha conclui a tarefa** no Google, na nota de uma lista, e tirar a etiqueta a uma tarefa também. No Linear,
a issue fica. Vê [As tarefas nos dois sentidos](how-it-works.md#as-tarefas-nos-dois-sentidos) e [Linear](linear.md).

## Propriedades que podes mudar

O NotesBook lê estas em cada atualização:

- **Num projeto:** `status` é `em curso`, `em pausa` ou `acabado`. Só os que estão em curso aparecem no teu dia. Quando
  acabas um, o NotesBook escreve a data.
- **Num livro, num filme ou num jogo:** `estado`, `inicio`, `fim` e `avaliacao`. Com um `fim`, o estado muda
  sozinho.
- **Numa issue do Linear:** `state`, `assignee`, `due` e `priority`.
- **Na nota dos hábitos:** as tuas metas, como `water_goal`.

## Quadros e listas

Abrem como notas e não precisam de plugins da comunidade, só do **Bases**, do próprio Obsidian:

- **Os teus projetos:** escolhe **Fazer um quadro no Obsidian** no separador Projetos do caderno. Arrasta um cartão, e o
  estado do projeto muda. Vê [Um quadro no Obsidian](projects.md#um-quadro-no-obsidian).
- **As tuas issues do Linear:** `Linear.base`, com as notas das issues ligadas. Arrasta um cartão, e o Linear acompanha. Vê
  [Uma nota para cada issue, e um quadro](linear.md#uma-nota-para-cada-issue-e-um-quadro).
- **Os teus livros, filmes e jogos:** `Media.base`, com as capas, uma vista para cada tipo e uma para o que é recente. A **Verificação do vault** propõe criá-lo.

Os dois quadros precisam do Obsidian 1.14 ou mais recente, e as capas do 1.9 ou mais recente. As listas na nota **Início**, nas
notas de media e nos projetos usam o plugin **Dataview**, e os mapas de calor dos hábitos usam o **Heatmap Tracker**.

## As revisões

A revisão semanal é uma nota na tua pasta `Reviews`. Em cada projeto parado podes escrever a seguir a **Atualização:**, ou
marcar **Pausar** ou **Terminar**, e a nota do projeto muda na atualização seguinte. O resto do modelo é teu, para
escreveres e marcares como quiseres.

## No que não deves mexer

O NotesBook só escreve entre as linhas dele, que vêm aos pares:

```
%% vault-sync:start agenda %%
…
%% vault-sync:end agenda %%
```

- **Não escrevas entre elas.** O que lá está é escrito de novo em cada atualização, e as tuas palavras perdiam-se. Marcar
  uma caixa não faz mal, nem escrever lá o que este guia diz.
- **Podes mudar um par de sítio** na nota, com tudo o que está no meio.
- **Se não queres uma parte,** apaga as duas linhas e o que está entre elas. Não volta a aparecer nessa nota. Para ficar de
  fora também das novas, tira-a do modelo.
- **Deixa ficar as propriedades que identificam uma nota,** como `evento_id` e `issue`. Com elas podes mudar o nome à nota ou
  movê-la, e o NotesBook continua a encontrá-la.
- **Deixa "Open daily note on startup" desligado,** em **Daily notes**, no Obsidian. É o NotesBook que cria a nota do dia.
- **Para mudares o nome a uma pasta que o NotesBook usa,** fá-lo no caderno, em **Definições → Aspeto**, para as definições
  acompanharem. Se o mudares no Obsidian, muda-o também em **Definições → Avançado → Pastas e notas**.

## O que só há num deles

**Só no Obsidian:** os teus plugins, o grafo e as notas encriptadas.

**Só no caderno:** as definições, as páginas à medida de cada separador, como a estante das capas, e as mudanças que chegam
logo ao Linear. No Obsidian esperam pela atualização seguinte.

## Usar só o Obsidian

Se nunca abres o caderno, escolhe **Só como serviço, com o Obsidian** em **Definições → Aspeto**. O NotesBook continua a
trabalhar, a janela dele tem só as definições, e o ícone e os avisos abrem o Obsidian. Vê [Só como serviço, com o
Obsidian](settings.md#só-como-serviço-com-o-obsidian).

## No telemóvel

O Obsidian no telemóvel abre o mesmo vault, depois de a tua sincronização o levar para lá. O que escreves chega ao Google e
ao Linear quando voltar ao PC e o PC atualizar. Vê [App do telemóvel](phone-app.md).
