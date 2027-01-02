# Resolução de problemas

## O NotesBook não está a correr (não há ícone junto ao relógio)

Abre **NotesBook settings** no menu Iniciar: arranca o NotesBook em segundo plano, como ao iniciar sessão, com o seu
ícone, e depois abre a janela das definições. O NotesBook também arranca sozinho da próxima vez que iniciares sessão
no Windows.

Se o ícone mesmo assim não aparecer, vê primeiro no menu dos ícones escondidos (o `^` junto ao relógio): o Windows 11
põe lá os ícones novos, e o ícone está desligado se desmarcaste **Ícone junto ao relógio** no ecrã Geral. Se o
NotesBook não arrancar, uma mensagem di-lo, e diz onde está o registo: as últimas linhas dele dizem porquê.

A partir de um clone do repositório, `npm run startup:install` cria a mesma entrada no menu Iniciar.
`npm run startup:status` diz se o NotesBook está a correr, e `npm run startup:start` arranca-o.

Se o NotesBook tinha parado sem o teres fechado, o arranque seguinte di-lo no registo (o ecrã **Registo**): "The
previous run ... ended without stopping", com a última vez que foi visto. Alguma coisa de fora acabou com o processo,
sem ele poder registar porquê; um encerramento ou reinício do Windows só é anotado, sem aviso. Uma causa comum: o
NotesBook foi arrancado de um terminal dentro de outro programa (um editor, uma app de IA), e esse programa acabou com
ele ao fechar ou ao atualizar-se. `npm run startup:start` evita isto: com o atalho de arranque instalado, pede ao
Explorador que o abra, por isso é o Windows que arranca o NotesBook, como ao iniciar sessão. Se continuar a acontecer,
abre um issue com essas linhas.

## O ícone está vermelho e diz "not answering"

O NotesBook está a correr, mas não respondeu em 2 segundos, por isso o ícone só volta a perguntar ao fim de 30
segundos (perguntar sempre bloquearia o menu). Costuma voltar sozinho, depois de uma atualização longa ou de o PC
acordar. Se ficar assim mais do que uns minutos, termina sessão no Windows e volta a entrar: o NotesBook arranca outra
vez. A partir de um clone, `npm run startup:stop` para-o, ou diz que processo terminar se ele não responder.

## Quando chegam as notas ao telemóvel, e os ficheiros do telemóvel ao PC

Com o Syncthing (o normal em **Sincronização do vault**), o vault sincroniza-se diretamente entre o PC e o telemóvel,
com o Obsidian aberto ou não, segundos depois de uma alteração, mas só enquanto ambos estão ligados e em contacto. Se
alguma coisa não chegou, verifica que o Syncthing corre nos dois, e que cada um mostra o outro como ligado.

Com o plugin Git, o vault sincroniza-se através de um plugin do Obsidian, que só funciona **enquanto o Obsidian está
aberto**:

- As notas que o NotesBook escreve no PC (a nota de hoje e a agenda dela, as notas dos eventos, as notas-espelho, os
  hábitos) só chegam ao telemóvel **enquanto o Obsidian corre no PC**. O ecrã Telemóvel, nas definições, diz se está a
  correr.
- Os ficheiros da app do telemóvel (passos, treinos, o estado dela) só chegam ao PC **depois de abrires o Obsidian no
  telemóvel**, e enquanto o Obsidian corre no PC.
- Uma tarefa marcada no telemóvel chega ao PC da mesma maneira, e é enviada à Google na atualização seguinte.

Por isso, se alguma coisa não chegou: abre o Obsidian do lado que a tem, espera que o plugin sincronize, e abre depois
o Obsidian do outro lado.

## O ícone está amarelo

Alguma coisa precisa da tua atenção. Passa o rato por cima do ícone para veres o mais urgente, clica com o botão
direito para teres a lista, ou abre a nota de hoje: a linha no topo da agenda lista os avisos. Os mais comuns:

- **Uma conta tem de voltar a iniciar sessão, ou falta-lhe uma permissão:** botão direito no ícone → **Accounts** → **<account>:
  Sign in** (ou **Grant permission**). Vê [Preparar a Google](google-setup.md), "Iniciar sessão outra vez".
- **Uma tarefa marcada não pôde ser enviada à Google:** quase sempre é a internet que falhou por um momento; é enviada
  na atualização seguinte.
- **Sem ligação à Google desde certa hora:** não há internet, ou é a Google que está a falhar. A agenda mantém os
  eventos e as tarefas que tinha (podes continuar a marcar: as marcas esperam), e os projetos continuam em dia. O
  NotesBook tenta outra vez ao fim de 1, 2, 4… minutos, até ao intervalo habitual, e a linha desaparece quando a
  Google responder.
- **Uma cópia de conflito** (vê abaixo).
- **Falta um modelo, uma pasta ou um objetivo:** abre as definições → **Verificação do vault**, que diz como corrigir
  cada um.
- **A última atualização falhou:** o registo diz porquê (**Definições → Avançado → Registo**, ou botão direito no ícone → **Open log**).

## A app do telemóvel diz que o vault não tem o NotesBook.json, ou a pasta

A app do telemóvel encontra a sua pasta através do `NotesBook.json`, na raiz do vault, que o serviço no PC escreve (a
partir de Pastas e notas → App do telemóvel). Se a app disser que falta, verifica que o serviço está a correr, que
o ficheiro está na pasta do vault no PC, e que chegou ao telemóvel (abre o Obsidian no PC, e depois no telemóvel). Se
a app falar de uma pasta que não existe, cria-a no vault (vê abaixo), ou muda a pasta do telemóvel em **Pastas e
notas**, no PC.

## As pastas vazias não aparecem no telemóvel

Algumas sincronizações levam ficheiros, e não pastas vazias, por isso uma pasta nova e vazia no PC pode ainda não
existir no telemóvel. Isto conta para as pastas de que o telemóvel precisa, como a da app (`Health/Phone`, se não a
mudares): a app recusa um vault sem ela. Põe uma nota na pasta, no PC (ou cria a pasta no Obsidian do telemóvel), e
deixa sincronizar dos dois lados.

## Cópias de conflito

Quando uma nota muda dos dois lados antes de sincronizarem, a sincronização guarda as duas versões: a segunda como uma
cópia, tipo `2026-12-01.sync-conflict-20261201-142501-ABCDEFG.md` (Syncthing) ou `2026-12-01-DESKTOP-ABC123.md`
(alguns serviços na nuvem). O NotesBook junta sozinho a cópia à nota (a de uma nota diária sempre, a de qualquer outra com o Syncthing), na atualização seguinte, e tira
a cópia do vault, para a pasta conflict-copies da pasta de estado. As que não consegue juntar, porque os dois lados
mudaram a mesma linha, deixa-as, e lista-as na linha de estado da agenda. Outras notas com o nome do dia, como `2026-12-01 Dentist.md`, não são cópias.

Para resolver uma da lista: abre as duas, copia para a nota o que quiseres da cópia, e apaga a cópia. Para teres menos conflitos:
edita de um lado de cada vez, quando puderes, e deixa sincronizar antes de trocares.

## Os ficheiros da app do telemóvel não chegaram ao PC

A app do telemóvel volta a escrever o seu ficheiro de estado sempre que corre, e com a sincronização em segundo plano
ligada corre de poucas em poucas horas. Por isso, quando nenhum dos ficheiros dela muda no vault do PC há mais de 6
horas (muda-se em Notificações), o ecrã Telemóvel avisa: o mais provável é os ficheiros ainda estarem no telemóvel.
Para resolver: na app do NotesBook no telemóvel, toca em **Abrir a Home**, e verifica no Syncthing, no telemóvel e no PC,
que os dois estão ligados. Com o Git e o plugin Advanced URI, Abrir a Home corre o **Commit-and-sync**; sem ele, corre **Commit-and-sync**
na paleta de comandos.

Os ficheiros levam uns minutos a chegar (com o Git, só enquanto o Obsidian corre no PC); depois clica em **Verificar
outra vez**. Se nada mudar, foi a app que não correu: abre-a no telemóvel, e vê a secção seguinte.

Porque acontece: o Syncthing só os envia enquanto os dois dispositivos estão ligados, e só quando o Android o deixa
correr em segundo plano: põe a bateria do Syncthing-Fork em **Sem restrições**, e vê se está definido para correr só
em Wi-Fi ou a carregar. Os plugins de sincronização no telemóvel não reparam em ficheiros escritos fora do Obsidian,
como os da app do NotesBook: o Git só os envia quando corre. Para não teres de te lembrar:

- Com o Git, instala o plugin **Advanced URI** no Obsidian do telemóvel: o **Abrir a Home** da app passa também a enviar
  os ficheiros (**Sincronização do vault**, no ecrã Geral, diz como).
- Com o Git, ou outra sincronização que precise do Obsidian aberto, liga **Lembrar-me de enviar os ficheiros para o PC** na app:
  depois de uma sincronização em segundo plano que mudou os ficheiros, uma notificação faz o mesmo que Abrir a Home
  quando lhe tocas. Com o Syncthing a app esconde-a: não há nada para enviar à mão. Com o widget do NotesBook no ecrã
  principal, é a linha de estado dele que o diz (**Ainda não está no PC · toca em ↗ para enviar**).

Vê [App do telemóvel](phone-app.md).

## A app do telemóvel não sincroniza em segundo plano

O ecrã Telemóvel, nas definições, mostra quando a app sincronizou pela última vez, e avisa ao fim de 12 horas (muda-se
em Notificações). Verifica, no telemóvel:

1. Abre a app: o ecrã dela diz se a sincronização em segundo plano está ligada. Se disser "When the app opens", o
   Health Connect desse telemóvel não pode ser lido em segundo plano: a app sincroniza quando a abres. "Needs
   permission": toca em **Health Connect permissions** e deixa o acesso em segundo plano.
2. **Health Connect → Permissões das apps → NotesBook:** passos, exercício e acesso em segundo plano permitidos.
3. **Bateria: Sem restrições**, e num Samsung, o NotesBook em **Apps que nunca suspendem** (vê [App do
   telemóvel](phone-app.md)).
4. Depois abre o Obsidian no telemóvel, para os ficheiros chegarem ao PC.

## As definições abrem no browser, e não na sua própria janela

A janela das definições precisa do WebView2 Runtime, que faz parte do Windows 11 e do Microsoft Edge. Sem ele, ou se a
tua organização o bloquear, as definições abrem no browser. Instala o Evergreen WebView2 Runtime da Microsoft (procura
"WebView2 Runtime download"), e abre outra vez **Settings**.

Se corres o NotesBook a partir de um clone do repositório, a janela também precisa do WebView2 SDK:
`npm run webview2`.

## A janela das definições abriu atrás de outras janelas

Abrir **Settings** outra vez traz a janela aberta para a frente, no ecrã que pediste. Às vezes o Windows mantém outro
programa à frente, e só faz piscar o botão do NotesBook na barra de tarefas: clica nele.

## As definições dizem que o endereço expirou

O endereço que o ícone dá funciona uma vez e só durante um minuto, e uma sessão acaba ao fim de 8 horas sem uso ou
quando o serviço reinicia. A janela do NotesBook volta então a ligar-se sozinha, e o que estavas a escrever fica. Se a
mensagem não desaparecer, botão direito no ícone → **Settings** outra vez. Num browser, escolhe **Lembrar o browser** em
**Definições → Aspeto** e usa o endereço que te dá: aí o caderno não expira.

## As definições não mostram os meus calendários

A conta mostra **Falta uma permissão** no ecrã Google: clica em **Dar permissão** (vê [Preparar a
Google](google-setup.md), "Iniciar sessão outra vez"). Até lá, só aparecem os calendários que já estão nas definições.

## A Google recusa iniciar sessão com uma conta nova ("Access blocked")

Enquanto a app da Google está em Testing, só os utilizadores de teste podem iniciar sessão. Junta a conta na Google
Cloud → **Audience → Test users**, e depois **Iniciar sessão** outra vez (vê [Preparar a Google](google-setup.md),
"Adicionar outra conta Google").

## As tarefas de uma conta não estão na agenda

O interruptor **Tarefas** dela está desligado (definições → Tarefas). Com ele desligado, as listas não são lidas e as
tarefas marcadas não são enviadas; uma marca feita entretanto é enviada quando as tarefas voltarem a estar ligadas
(dentro dos últimos 14 dias).

## As minhas issues do Linear não estão na agenda

A agenda só tem as que estão atribuídas a ti e em curso, ou para hoje ou para antes. Se essas também faltarem, vê
**Definições → Contas → Linear**: quando o Linear recusou a chave, cria uma nova lá. Vê
[Linear](linear.md#quando-alguma-coisa-corre-mal).

## Todas as contas têm de iniciar sessão outra vez depois de voltar a uma versão antiga

As versões depois da 0.2.0 guardam as sessões cifradas pelo Windows para o teu utilizador. A versão 0.2.0 e as
anteriores não as conseguem ler, por isso as contas mostram **É preciso iniciar sessão**: inicia sessão outra vez, ou
instala a versão atual, que ainda as lê. O mesmo acontece quando as sessões vêm de outro utilizador do Windows ou de
outro PC (uma cópia de segurança, por exemplo): só quem iniciou a sessão as consegue ler, e só lá.

## Depois de um `git pull`, nada mudou

Se corres o NotesBook a partir de um clone, a cópia que está a correr mantém o código com que arrancou. Um minuto
depois do pull, no máximo, o ícone oferece **Restart NotesBook (updated)** (com o botão direito), com uma notificação;
ou corre `npm run startup:stop`, e depois `npm run startup:start`.

## Todas as semanas uma conta tem de iniciar sessão outra vez

A app da Google está em Testing, em que a Google termina cada sessão ao fim de 7 dias. Podes deixá-la assim e iniciar
sessão todas as semanas, ou publicá-la para isso acabar (vê [Preparar a Google](google-setup.md), passo 5).
