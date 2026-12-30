# Preparar a Google

O NotesBook lê os teus calendários e tarefas através de um **projeto teu na Google Cloud**: um projeto e um cliente
OAuth, para todas as tuas contas Google. Não há o servidor de mais ninguém no meio, e é grátis. Só se faz uma vez, e
leva uns quinze minutos.

Os nomes dos menus estão como a consola da Google os mostra em inglês.

## 1. Criar o projeto

1. Vai a <https://console.cloud.google.com/> e inicia sessão com a tua conta Google (a tua, não a do trabalho).
2. Usa o seletor de projetos no topo, e depois **New project**. Dá-lhe um nome, por exemplo `notesbook`. Sem
   organização.

Se também usas uma conta Google Workspace (do trabalho, da escola, de uma associação), cria o projeto na mesma com a
tua conta particular: assim não pertence à organização do Workspace, e as regras do administrador dela não se aplicam
ao projeto. Podem ainda aplicar-se quando a conta do Workspace inicia sessão: vê o passo 7.

## 2. Ligar as APIs

**APIs & Services → Library**. Procura cada uma e clica em **Enable**:

- Google Calendar API
- Google Tasks API

## 3. O ecrã de consentimento

**Google Auth Platform** (chamado **APIs & Services → OAuth consent screen** em consolas mais antigas):

- **Branding:** só é preciso preencher três campos. Da primeira vez, a Google pode pedi-los um a um, em **Get started**;
  depois ficam na página **Branding**:
  - **App name:** `NotesBook`, ou outro nome que reconheças.
  - **User support email:** escolhe o teu próprio endereço na lista.
  - **Developer contact information:** outra vez o teu endereço. É para lá que a Google escreve se algo mudar no projeto.
  - **Tudo o resto:** deixa vazio. O **logótipo**, os links de **App domain** (página inicial, política de privacidade,
    termos de serviço) e os **Authorized domains** são para apps que a Google verifica, e a tua não precisa disso (vê o
    passo 5). Um logótipo pode até dar início a uma verificação. No fim, **Save**.
- **Audience:** **External**, para qualquer das tuas contas poder iniciar sessão.
- **Data access (scopes):** junta estes:
  - `https://www.googleapis.com/auth/calendar.events.readonly` (ler os teus eventos)
  - `https://www.googleapis.com/auth/calendar.calendarlist.readonly` (a lista dos teus calendários, para as
    definições)
  - `https://www.googleapis.com/auth/calendar.events` (criar eventos), só se quiseres as consultas, o
    período ou os treinos num calendário
  - `https://www.googleapis.com/auth/tasks` (ler as tuas tarefas, marcá-las e desmarcá-las, criá-las e editá-las)
- **Audience → Test users:** junta cada conta Google com que vais iniciar sessão. Isto conta enquanto a app estiver em
  "Testing" (vê o passo 5).

## 4. O cliente para computador

**Clients** (ou **APIs & Services → Credentials → Create credentials → OAuth client ID**):

- **Application type:** **Desktop app**. Nome: `NotesBook`.
- **Descarrega o ficheiro JSON** do cliente novo. A página de preparação abre-o e preenche o ID e o segredo de
  cliente. Mais tarde podes mudá-los nas definições, em **Geral**.

A própria Google diz que o "segredo" de uma app para computador não é bem secreto. Mesmo assim, o NotesBook só o
guarda no ficheiro de definições do teu PC, nunca no vault, e nunca o mostra nas definições.

## 5. Deixar a app em Testing, ou publicá-la

**Não é obrigatório publicar.** Uma app nova começa em **Testing**, e o NotesBook faz tudo assim. Escolhe o que te der
mais jeito, e muda quando quiseres:

- **Deixá-la em Testing:** não há nada a fazer aqui. Só as contas em **Test users** podem iniciar sessão (até 100), e a
  Google termina cada sessão ao fim de **7 dias**, por isso inicias sessão todas as semanas. O NotesBook avisa-te.
- **Publicá-la ("In production"):** as sessões deixam de acabar ao fim de 7 dias. Isto não põe o NotesBook em nenhuma
  loja, nem dá a ninguém acesso aos teus calendários ou tarefas.

Para a publicares: **Audience → Publishing status → Publish app**, e confirma. Uma app usada só por quem a fez não precisa da verificação
da Google. O estado mostra "In production", talvez com "Needs verification": podes ignorar isso, só limita a app a 100
utilizadores.

Se publicares depois de teres iniciado sessão, inicia sessão mais uma vez, para a sessão nova não expirar.

## 6. Iniciar sessão

Nas definições, **Primeiros passos** (ou **Contas → Google**) → **Iniciar sessão**. O browser abre o início de sessão da
Google:

- Escolhe a conta Google certa.
- **"A Google não validou esta app"** é normal, porque a app é tua e não está verificada: **Continuar** (ou **Avançadas
  → Aceder a NotesBook**).
- Aceita **todas** as permissões: os eventos dos calendários, a lista dos calendários, e as tarefas. Se tirares uma, a
  conta mostra **Falta uma permissão** nas definições: usa **Dar permissão** e aceita-as todas.

As sessões ficam em `%LOCALAPPDATA%\notesbook-os\tokens\<account>.json`, só neste PC, cifradas pelo Windows para o teu
utilizador: outro utilizador do PC, uma cópia de segurança ou uma cópia do ficheiro não as conseguem ler. Não vão com **Exportar
definições**: noutro PC, cada conta inicia sessão outra vez.

## Iniciar sessão outra vez

Uma conta tem de voltar a iniciar sessão quando:

- a app está em **Testing** (passo 5): de 7 em 7 dias;
- tiraste o acesso do NotesBook na tua conta Google, ou mudaste a palavra-passe da Google;
- uma versão nova do NotesBook precisa de uma permissão nova.

O ícone junto ao relógio fica amarelo, e uma notificação do Windows diz que conta é. Clica com o botão direito no
ícone → **Accounts** → **<account>: Sign in**, ou usa **Iniciar sessão** nas definições (**Contas → Google**). Enquanto a app
estiver em Testing, uma conta ligada também mostra lá quando é que a sessão expira.

## Adicionar outra conta Google

Definições → **Contas → Google** → **Adicionar conta**: escolhe um nome curto (letras, algarismos, `-` e `_`), e inicia
sessão
com essa conta Google. Os calendários e as listas de tarefas dela aparecem nos ecrãs **Calendários** e **Tarefas**,
todos desligados, e o interruptor **Tarefas** dela também começa desligado.

Enquanto a app está em **Testing**, a Google só deixa iniciar sessão a utilizadores de teste: junta primeiro o
endereço da conta em **Google Auth Platform → Audience → Test users**, ou o início de sessão é recusado com "Access
blocked" ("Acesso bloqueado"). Uma conta do Workspace pode também precisar do administrador (passo 7).

**Remover**, ao lado da conta no mesmo ecrã, mostra primeiro os calendários e as listas de tarefas que a usam, e depois revoga e
apaga a sessão e remove as definições dela. Nada muda na Google nem no vault.

## 7. Contas do Workspace: o que o administrador pode ter de permitir

Se uma conta do Workspace não consegue iniciar sessão ("Access blocked", "admin_policy_enforced" ou "This app is
blocked"), um administrador do Workspace tem de permitir a app na **Admin console**:

- **Security → Access and data control → API controls → Manage Third-Party App Access → Configure new app**: procura o **ID
  de cliente** OAuth do passo 4, escolhe-o, e põe-no em **Trusted** (ou pelo menos "Limited", permitindo os scopes do
  Calendar e do Tasks) para o teu utilizador ou unidade organizacional.
- Em **API controls**, verifica que os serviços **Google Calendar** e **Google Tasks** não estão restringidos para
  apps de terceiros, ou que a app acima é de confiança.
- Verifica que **Apps → Google Workspace → Tasks** está em **ON** para o teu utilizador (pode ser desligado por
  unidade organizacional).

Se a administração é tua, podes fazer isto sem ajuda. Se não, envia a quem a tem o ID de cliente e os três scopes do
passo 3.

## Começar do zero

Para tirar o acesso do NotesBook: <https://myaccount.google.com/permissions> → NotesBook → **Remover acesso**. Depois,
nas definições, a conta mostra **É preciso iniciar sessão**; ou remove-a lá com **Remover**. A única conta não se pode remover; **Desligar** termina a sessão dela.
