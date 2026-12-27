# Projetos

Um **projeto** é qualquer coisa que pousas e voltas a pegar: um cachecol, um curso, uma reparação, uma leitura longa.
O NotesBook mostra os que estão em curso na agenda de hoje, cada um com uma ou duas linhas de onde paraste, para que
pegar num comece pelo próximo passo, e não por ir à procura dele.

## O que faz de uma nota um projeto

Qualquer nota do vault, fora da pasta dos modelos, com:

- a propriedade `status: in progress` (ou `em curso`): enquanto lá estiver, a nota está na agenda;
- uma secção **Onde parei** (ou **Where I left off**): as três primeiras linhas preenchidas aparecem por baixo do nome
  do projeto. As etiquetas sem nada a seguir (`Step:` vazio) e os comentários do Obsidian ficam de fora;
- se quiseres, uma secção **Atualizações** (ou **Updates**): um registo do que fizeste, uma linha com data de cada
  vez, a mais recente em cima. A agenda mostra a mais recente por cima de onde paraste:

  ```markdown
  ## Atualizações
  - 2026-12-19 · Acabei o segundo novelo
  - 2026-12-02 · Carreira 40, mudei de agulhas
  ```

  Projetos feitos antes de haver uma: a verificação do vault lista-os, com o modelo Projeto, em **Os projetos têm uma
  secção de atualizações** (um ponto ℹ️), e Corrigir junta a secção vazia depois de **Onde parei**, ou no fim.

Muda o estado para `paused` ou `finished` (`em pausa` ou `acabado`) e ele sai da agenda na atualização seguinte. Não é
preciso mais nada: a nota principal de um kit ([Kits](kits.md)) também é um projeto.

## Os dias em que trabalhaste nele

A nota diária tem uma lista `making` para os projetos em que trabalhaste nesse dia, como ligações (`[[Scarf]]`) ou
texto simples:

```yaml
making:
  - "[[Scarf]]"
  - "[[Woodworking course]]"
```

- **Os dias do projeto:** o modelo Projeto acaba com um bloco **📅 Dias** (precisa do Dataview) que lista as notas
  diárias cujo `making` tem o projeto. Projetos feitos antes dele: a verificação do vault lista-os, com o modelo, em **Os
  projetos listam os dias em que trabalhaste neles** (um ponto ℹ️), e Corrigir junta o bloco no fim.
- **Avançar:** um dia que tem o projeto conta como ele ter avançado, por isso não aparece como parado (abaixo).
- **Um hábito:** um hábito pode seguir a lista (**Projetos na nota do dia**, no ecrã Hábitos): fica marcado num dia
  com alguma coisa nela. Vê [Pastas, notas e hábitos](vault-roles-and-habits.md).
- **As revisões:** a revisão semanal lista os projetos da semana com os dias de cada um (**🧶 Projetos da semana**), e
  as revisões mensal e anual os dias em cada um nesse período (**🧶 Dias em projetos**).

O modelo da nota diária recebe a lista vazia com Corrigir, na verificação do vault, como qualquer outra propriedade
dele.

## Projetos parados

Um projeto que não avança há mais de 30 dias aparece na revisão semanal, em **🧶 Projetos parados**, com há quanto
tempo, a última atualização e onde paraste, para que nenhum fique "em curso" para sempre sem uma decisão:

```markdown
- [[Projects/Scarf|Scarf]] · 45 dias sem mudanças
  - *Última atualização:* 04/11 · Mudei de agulhas
  - *Onde parei:* Segundo novelo · Carreira 40
  - Atualização: 
  - [ ] Pausar
  - [ ] Terminar
```

- **Atualização:** escreve o que fizeste a seguir a `Atualização:`. Na atualização seguinte do vault, o NotesBook
  junta-o, com a data de hoje, no topo da secção **Atualizações** do projeto (criando-a se não houver), e o projeto
  sai da lista.
- **Pausar:** marca, e na atualização seguinte o NotesBook põe o estado do projeto em `paused` (`em pausa` em
  português, como o modelo diz).
- **Terminar:** põe o estado em `finished` (`acabado`) e `finished:` com a data de hoje, para a revisão do mês o
  contar.
- **Continuar:** deixa tudo como está; volta a aparecer na semana seguinte.

Depois de feito, a linha di-lo (`Atualizado · 19/12`, `Pausado · 19/12`), e só é feito uma vez: se voltares a pegar no
projeto à mão, isso não é desfeito. Funciona a semana toda, na revisão desta semana e na da semana passada. Estas
caixas não fazem parte da lista de verificação da revisão: uma por marcar não mantém a revisão na lista do ícone.

**Avançar** é a última atualização na secção **Atualizações**, quando ele tem uma. Sem ela, conta qualquer alteração à
nota, como o Windows a vê (a última alteração do ficheiro). Um dia mais recente cuja lista `making` tem o projeto
também conta. O número de dias define-se em **Definições → Revisão da semana**.

## O modelo

A verificação do vault oferece-se para criar um modelo **Projeto** na pasta dos modelos (como um ponto ℹ️: é
opcional):

````markdown
---
category:
status: em curso
started: "{{date:YYYY-MM-DD}}"
finished:
---
# {{title}}

## Onde parei
Passo:
Lembrar:

## Atualizações
%% - AAAA-MM-DD · o que fizeste: a mais recente em cima %%

## Notas

## Fotos

## 📅 Dias
```dataview
TABLE WITHOUT ID file.link AS "Dia"
FROM "Daily"
WHERE contains(making, this.file.link)
SORT file.day ASC
```
````

- `category` diz que tipo de projeto é (croché, marcenaria, um curso), para uma só pasta poder ter todos os tipos e um
  bloco Dataview os poder agrupar.
- `started` e `finished` são dias como AAAA-MM-DD, que o Dataview sabe ordenar e filtrar.
- É feito na língua em que o NotesBook escreve. Os nomes das propriedades são os mesmos em todas as línguas: a agenda
  lê `status`.

Muda-o como quiseres. Mantém o `status` e o título **Onde parei**, e ele continua a aparecer na agenda.

## Tipos de projeto

No caderno, **Nova nota** no separador dos projetos pergunta o tipo. A lista tem os tipos que já usas, e
**+ Adicionar tipo…** cria outro: dás-lhe um nome e escolhes a forma das notas. Vês primeiro o que cada uma traz.

| Forma da nota | Campos no topo | Onde parei | Partes |
| --- | --- | --- | --- |
| **Escrita** | formato, meta de palavras, prazo | capítulo ou cena | Ideia, Estrutura, Rascunho, Notas |
| **Curso** | quem dá, ligação, prazo | aula | Aulas (para marcar), Apontamentos, Para praticar |
| **Croché e tricô** | receita, fio, agulha, para quem | carreira | Materiais, Atualizações, Fotos |
| **Pintura** | técnica, suporte, tamanho | passo | Referências, Cores usadas, Atualizações, Fotos |
| **Marcenaria** | madeira, medidas, para onde | passo | Materiais, Lista de cortes, Atualizações, Fotos |
| **Simples** | | passo | Atualizações, Notas, Fotos |

O nome és tu que escolhes: "Cerâmica" pode começar como uma pintura.

Cada tipo é uma nota na tua pasta de modelos, como `Projeto - Escrita`, com o nome dele em `category`. Muda-a lá, no caderno
ou no Obsidian, e os projetos seguintes já começam assim. No Obsidian, insere-a com o plugin Templates (Modelos).
Um modelo teu também conta como tipo, quando tem um `status` e diz uma `category`.

Para mudar o tipo de um projeto, escolhe outro em **Tipo**, no topo da nota. Se as notas desse tipo tiverem mais campos ou
partes, o NotesBook oferece-se para os juntar. O que escreveste fica como está.

No telemóvel, escolhes entre os mesmos tipos. Os novos criam-se no PC.

## Um quadro no Obsidian

**Fazer um quadro no Obsidian**, no topo do separador dos projetos no caderno, cria um quadro kanban: um cartão para cada
projeto e uma coluna para cada estado. A ligação passa depois a abri-lo no Obsidian. Precisa do Obsidian 1.14 ou mais
recente, com o plugin de base **Bases** ligado, e de mais nenhum plugin.

- **Arrasta um cartão** para outra coluna e o `status` da nota muda. O caderno também o mostra lá.
- **Arrastado para acabado**, o projeto recebe o dia em `finished` na atualização seguinte, para a revisão do mês. Se o
  arrastares de volta, perde-o. Também acontece quando escreves o estado à mão.
- **As notas da pasta sem estado** ficam numa coluna própria.
- **Um estado novo, teu,** precisa da sua coluna: o Obsidian só mostra as que estão na lista. Junta-a lá, no menu
  **Group** (Agrupar) da vista.

O quadro é um ficheiro na pasta dos projetos, como `Projetos.base`. Só é feito uma vez: muda-o no Obsidian como quiseres.
Para recomeçar, apaga-o e faz outro.

## Issues no Linear

Com o [Linear](linear.md#os-teus-projetos-e-as-issues-deles) ligado, um projeto pode mostrar as issues abertas de um projeto de lá:
escolhe **Ligar ao Linear** no cartão dele, ou junta a propriedade `linear` à nota.

## Listas de projetos

Uma nota principal pode listá-los com o Dataview. Todos os projetos acabados este ano, os mais recentes primeiro:

````markdown
```dataview
TABLE WITHOUT ID file.link AS "Projeto", category AS "Categoria", finished AS "Acabado"
FROM "Projects"
WHERE (status = "finished" OR status = "acabado") AND finished AND finished.year = date(today).year
SORT finished DESC
```
````
