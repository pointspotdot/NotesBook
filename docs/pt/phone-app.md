# App do telemóvel

O **NotesBook** para Android lê do Health Connect os dados que os teus hábitos usam (passos, treinos, sono, água…) e
escreve-os no teu vault, no telemóvel, em ficheiros próprios. O serviço no PC lê esses ficheiros e preenche os
hábitos. A app é opcional: sem ela, os hábitos são o que escreves na nota diária.

A app está em inglês, por isso os nomes dos botões dela aparecem aqui em inglês.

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
  PC pôr na Inbox (vê **Captura rápida**, abaixo). A app guarda um mês delas.

Não edites estes ficheiros: a app volta a escrevê-los.

**Só o que os teus hábitos usam.** Os hábitos definem-se no PC (definições → **Hábitos**). O serviço escreve os tipos
de dados que eles usam em **`NotesBook.json`**, na raiz do vault, e a app só pede esses ao Health Connect. Depois de
adicionares um hábito com um tipo de dados novo (ou de ligares o ciclo a partir do telemóvel), abre **Settings** na
app (a roda dentada): **Health Connect access** lista cada acesso de que precisa, um por tipo de dados e a leitura em
segundo plano, como **Allowed**, **Not allowed** ou **Not on this phone**. **Allow the missing ones** pede esses; em **Open
Health Connect** podes retirar um. Um acesso que não deste não impede a sincronização: o resto é lido, o ficheiro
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

| Sincronização do vault | No PC | No telemóvel | O que Open Home corre (com o Advanced URI) |
|---|---|---|---|
| **Syncthing** (o normal) | O **Syncthing**, a partilhar a pasta do vault com o telemóvel | O **Syncthing-Fork**, com a mesma pasta | Nada: o Syncthing envia os ficheiros sozinho, à medida que mudam |
| **Git** | O vault é um repositório Git (privado, no GitHub ou noutro serviço Git), com o plugin **Git** | O plugin Git, com o mesmo repositório | O **Commit-and-sync** do plugin Git (gravar, receber, enviar) |
| **Outra coisa** | Obsidian Sync, Syncthing… | O mesmo | Nada de seu: define o **Comando de sincronizar já**, se o teu tiver um |

**Comando de sincronizar já** (ecrã Geral): o comando do Obsidian que Open Home corre, como `plugin-id:command-id`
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
2. **Pasta do vault:** na app, abre **Settings** (a roda dentada), toca em **Change vault folder** e escolhe a pasta
   que o Obsidian usa para o vault no telemóvel (por exemplo Armazenamento interno → Documents → o teu vault). A app
   só aceita uma pasta com `.obsidian` e com a sua pasta (a do `NotesBook.json`).
3. **Permissões do Health Connect:** em Settings, na app, toca em **Health Connect permissions** e aceita o que pede
   e, se for oferecido, **o acesso em segundo plano**. Para verificares mais tarde: Definições → Segurança e
   privacidade → Privacidade → **Health Connect** → Permissões das apps → NotesBook.
4. **Bateria:** Definições → Aplicações → NotesBook → Bateria → **Sem restrições**. Num Samsung, também Definições →
   Bateria → Limites da utilização em segundo plano → **Apps que nunca suspendem** → junta o NotesBook. Se não, o
   telemóvel pode atrasar ou saltar as sincronizações em segundo plano.

O ecrã principal da app mostra quando sincronizou pela última vez, com uma marca como nas definições: **synced**
(verde), **late** (amarelo: sem sincronizar há um dia), **never synced**, ou **failed** (vermelho). É claro ou escuro
como o telemóvel, com as cores das definições. Por baixo, como na linha de estado do widget, diz se os teus dados
estão no PC (com **tap Open Home to send it** quando não estão, e **tap Sync now to sync** depois de um dia sem
sincronizar), e depois o que a sincronização leu, em mosaicos (passos de hoje, treinos, os dias com cada um dos outros
tipos), e o que mudou. **Open Home** abre a nota Home do vault no Obsidian. Enquanto a pasta do vault e o Health
Connect não estiverem preparados, uma linha por baixo diz o que falta e abre **Settings** (a roda dentada no topo): a
ligação, em que cada linha abre o que a muda, o aspeto do widget, as notificações e o que a app faz.

**Com um plugin de sincronização (o Git, por exemplo), instala o plugin Advanced URI no Obsidian do telemóvel.** Os
plugins de sincronização não reparam nos ficheiros escritos fora do Obsidian, por isso os ficheiros da app ficam à
espera no telemóvel até alguma coisa os fazer sincronizar. Com o Advanced URI, **Open Home** também corre o comando da
sincronização do vault (o **Commit-and-sync** do plugin Git, por exemplo). Sem ele, Open Home só abre o Obsidian, e és
tu que corres o comando na paleta de comandos.

Com o Syncthing não há comando para correr, nem é preciso o Advanced URI: Open Home só abre o Obsidian, e o Syncthing
envia os ficheiros da app à medida que mudam, enquanto o PC está ligado.

**Remind me to send files to the PC** (Settings → Notifications, normalmente desligado): depois de uma sincronização
em segundo plano que mudou os ficheiros, a app mostra uma notificação silenciosa; tocar nela faz o que Open Home faz.
Desaparece quando tocas nela, quando usas Open Home, ou assim que o PC tem os ficheiros. Ao ligá-la, a app pede para
deixares mostrar notificações. Com o Syncthing os ficheiros vão sozinhos, por isso a app esconde esta opção e nunca
mostra a notificação. Com o widget no ecrã principal também não há notificação: a linha de estado do widget diz o
mesmo, com o seu ↗.

**O widget** (4×2, ou de 4×1 até mais alto): no ecrã principal, toca e mantém → Widgets → NotesBook. Mostra, claro ou
escuro como o telemóvel:

- a marca da última sincronização (synced, late, never synced, failed), e três botões: **＋**, uma nota nova para a
  Inbox do PC (vê **Captura rápida**, abaixo); **Open Home**, que faz o que faz o botão da app (o Obsidian na Home e,
  com o Advanced URI, a sincronização do vault, que envia os ficheiros para o PC), e **sync**, que sincroniza ali
  mesmo quando o Health Connect deixa a app ler em segundo plano, e se não abre a app, que sincroniza ao abrir;
- uma linha de estado, quando há alguma coisa a fazer: **Last synced 2 days ago · tap ⟳ to sync** (amarelo) depois de
  um dia sem sincronizar; **On its way to the PC** (cinzento) na primeira hora depois de uma sincronização que o PC
  ainda não tem, enquanto a sincronização do vault a leva; depois **Not on the PC yet · tap ↗ to send it** (amarelo):
  Open Home abre outra vez o Obsidian, e a sincronização do vault envia os ficheiros. Quando o PC tem a última
  sincronização do telemóvel, a marca já diz **synced**, por isso a linha dá lugar aos avisos do PC, ou diz **All on
  the PC · nothing to do** quando não há nenhum (o widget 4×1 mostra então o nome da app e uma barra verde). O PC diz
  ao telemóvel o que tem através do `NotesBook.json`, que também volta com a sincronização do vault;
- o que precisa de atenção no PC, como no cartão **From the PC**: tocar numa linha abre a nota dela. O aviso do PC de
  que os ficheiros do telemóvel não lhe chegaram, ou de que o telemóvel não sincronizou, fica de fora, porque a linha
  de estado já o diz.

É desenhado outra vez depois de cada sincronização e de 30 em 30 minutos, por isso uma sincronização que parou aparece
como **late** sem abrires a app. Tocar em qualquer outro sítio abre a app. A disposição segue a altura:

- **mais alto (3 linhas ou mais):** o estado e cada aviso em cartões que dividem a altura, cada um com uma barra da
  sua cor, como um widget de calendário marca os eventos;
- **4×2:** a linha de estado e o aviso mais urgente, ou os dois mais urgentes quando não há nada a fazer, com **+2**
  quando há mais;
- **4×1:** uma linha: **NotesBook** e uma barra verde quando está tudo bem; **NotesBook** e a marca enquanto
  sincroniza, ou quando está atrasado ou falhou; ou, com alguma coisa a fazer, a marca e o quê (**Not on the PC**, **Not
  synced**). Depois, quantas coisas precisam de atenção no PC, com a barra da cor da mais urgente, e os botões. Os
  dados a caminho do PC não são referidos: não há nada a fazer por eles.

**Widget look** (em Settings, ou nas definições do próprio widget, com um toque longo no Android 12 ou posterior)
define a transparência do fundo e dos cartões; o widget muda à medida que moves os controlos.

**From the PC:** a app mostra o que precisa de atenção no PC (a mesma lista do menu do ícone junto ao relógio) em **From
the PC**, como os cartões do widget; tocar num abre a nota dele no Obsidian. Como no widget, o aviso de que os
ficheiros do telemóvel não chegaram ao PC fica para a linha de estado, acima. **Notifications from the PC** (Settings
→ Notifications) avisa uma vez quando a revisão desta semana está pronta, e quando os ficheiros deste telemóvel não
chegaram ao PC; este último não com o widget no ecrã principal, porque a linha de estado dele di-lo.

**Captura rápida:** partilha uma ligação ou um texto de qualquer app com **NotesBook inbox** (o Partilhar do Android),
ou toca no **＋** do widget. Uma janela pequena recebe um título (opcional) e o texto; **Save to the inbox** junta-o ao
ficheiro das notas partilhadas da app. Quando esse ficheiro chega ao PC com a sincronização do vault, a atualização
seguinte faz dele uma nota na Inbox: com o nome do título, ou da primeira linha do texto, ou do site e da página de
uma ligação (`example.com – lemon cake`), ou "Nota rápida" e a hora. Cada uma é feita uma só vez, mesmo que entretanto
tenhas tirado a nota da Inbox. Uma ligação para um livro, filme, série ou jogo (StoryGraph, Goodreads, Letterboxd,
Trakt, TMDB, Backloggd, IGDB) dá antes uma nota de media, e uma para um jogo de mesa a ser jogado (YouTube, Twitch) dá
a nota de um liveplay: vê **Captura rápida** e **Liveplays** em [Como funciona](how-it-works.md).

## Quando sincroniza

De 3 em 3 horas em segundo plano (quando o Health Connect do telemóvel deixa ler em segundo plano), quando abres a
app, e com **Sync now**. De cada vez, volta a escrever os últimos 7 dias, para apanhar dados atrasados e correções; os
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

A app não tem permissão de internet: não consegue enviar nada para lado nenhum. Só lê o Health Connect (os tipos que
os teus hábitos usam, com a tua permissão), nunca escreve nele, e só abre os seus próprios ficheiros na pasta do vault
que escolheste.
