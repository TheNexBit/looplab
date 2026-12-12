# Novità di Looplab

Tutte le modifiche importanti, versione per versione. Il formato segue
[Keep a Changelog](https://keepachangelog.com/it/1.1.0/) e la numerazione segue
[Semantic Versioning](https://semver.org/lang/it/):

- **0.F.0**: la fase F della [ROADMAP](docs/ROADMAP.md) è chiusa e provata (il numero di mezzo è la fase).
- **0.F.C**: correzioni dopo la chiusura della fase F (C = 1, 2, 3…).
- **1.0.0**: la prima versione pubblicata. Fino ad allora si resta sotto 1.0.

Ogni versione ha un'etichetta git `vX.Y.Z` sul commit che la chiude.

## Non ancora uscita

## 0.36.3 — 2026-12-12

Correzioni dopo la 0.36.2.

### Cambiato

- **Count-in sulla griglia, come in Song Master**: il count-in conta le battute subito prima della prossima
  stanghetta e il brano entra dal cursore dentro il conteggio. Partendo dal silenzio prima della prima battuta
  analizzata, l'ultimo click porta dritto all'attacco (prima si sentiva il count-in e poi anche il silenzio). Da metà
  battuta i click seguono il tempo del brano; con meno di mezza battuta di click si conta una battuta in più. Vale
  anche prima di ogni ripetizione del loop.

## 0.36.2 — 2026-12-06

Correzioni dopo la 0.36.1.

### Corretto

- **Cambi di suono MIDI salvati anche durante il set**: in modalità Live le modifiche al brano (cambi di suono,
  marker, sezioni, tempo) non venivano salvate, così cambiando brano e tornando indietro sparivano. Ora si salvano;
  velocità, intonazione, loop e posizione del set restano fuori dal progetto di studio, come prima.

## 0.36.1 — 2026-12-06

Correzioni dopo la 0.36.0.

### Corretto

- **«Torna al punto di partenza» anche con la setlist**: in modalità Live l'opzione veniva ignorata mentre il suo
  tasto restava acceso, così dopo aver usato una setlist Play non tornava più al punto di partenza. Ora vale sempre,
  come in Reaper: Play riparte dall'inizio del brano del set o da dove si è cliccato (linea tratteggiata).

## 0.36.0 — 2026-11-29

Fase 36: cambi di suono MIDI lungo il brano (dettagli in `docs/ROADMAP.md`). Contiene tutte le correzioni della
0.35.1.

### Aggiunto

- **Destinazioni e suoni MIDI** (Impostazioni → MIDI): ogni plug-in o dispositivo ha un nome, una porta e un canale,
  e i suoi suoni con nome e colore («Clean», «Crunch»): programma, banco e controller. «Impara» prende il numero dal
  pedale, «Prova» manda subito il suono. Anticipo per i plug-in lenti a caricare.
- **Corsia «Cambi di suono»** sotto le sezioni: una bandierina per ogni cambio, una riga per destinazione. Si
  aggiunge col tasto destro o con «+», si sposta trascinando, si annulla con Ctrl+Z. Salvata nel progetto del brano.
- **Invio durante la riproduzione**: i cambi partono dal motore audio al momento giusto, anche con la finestra in
  secondo piano; dopo un salto, un loop o un altro brano ogni destinazione riceve il suono valido in quel punto.
- **Suono in Stage view**: il suono attivo e il prossimo («poi Lead tra 0:08»).

### Corretto

- La rotella del mouse non cambia più i valori mentre si scorre un elenco.
- Preferenze cambiate in rapida successione non lasciano più un valore vecchio.
- Con le stems da file le sezioni sono allineate alla forma d'onda.
- Lo zoom e lo scorrimento della forma d'onda si salvano subito, non solo alla prossima modifica o alla chiusura.
- I nomi corti nelle liste («lezione», «prova.wav») non hanno più uno spazio in mezzo.
- Un avviso innocuo del browser durante il ridimensionamento non finisce più nel registro errori.

## 0.35.1 — 2026-11-28

Correzioni dopo la 0.35.0, collaudate sulla versione compilata (registro
`docs/collaudo/2026-11-28_build-0.35.1.md`).

### Aggiunto

- **Ogni brano si riapre com'era stato lasciato**: lo zoom e lo scorrimento della forma d'onda e il punto della tab o
  del PDF in cui si leggeva (salvato appena si smette di scorrere, anche tornando alla Home). Finché non si preme Play
  la vista resta lì invece di saltare al cursore. Ridimensionare il pannello o fare zoom con Ctrl+rotella non la
  sposta più.
- **Tab Guitar Pro da fermo**: un salto del cursore (tasto Home, clic sulla forma d'onda) porta la vista al cursore se
  è fuori vista, come già faceva il PDF.

### Corretto

- **I PDF non si aprivano nella versione installata o portatile** («Questo PDF non si riesce ad aprire»): la regola
  di sicurezza dell'app bloccava la lettura del file. In sviluppo la regola non si applica, per questo non era
  emerso. Lo stesso blocco riguardava le tab Guitar Pro e il controllo di un file appena collegato.
- **PDF scansionati e PDF con caratteri non incorporati**: pdf.js ora ha i suoi decodificatori di immagini (JBIG2,
  JPEG 2000), i caratteri standard e le tabelle dei caratteri. Prima pagine così restavano bianche o non si aprivano.
- **Il cursore della tab non corre più avanti a velocità ridotta**: lo scorrimento tra una nota e l'altra dura
  quanto la nota alla velocità reale (#14).
- **La bandierina del tempo vicino all'inizio o alla fine del brano** non esce più dal bordo (#15).
- **Colori dei PDF in CMYK** (PDF pronti per la stampa) resi con il profilo colore vero, non approssimati.
- **Nomi lunghi tagliati in mezzo** nelle Lezioni e in «Aperti di recente»: la parte finale («Lick 04», «03.mp4»)
  resta sempre visibile, così lezioni simili si distinguono.
- **Tab Guitar Pro a zoom alto in un pannello stretto**: la pagina scorre di lato invece di tagliare il titolo fuori
  portata.
- Un PDF senza pentagrammi dice che le pagine girano con la musica, invece di «Trovata 1 battuta».
- La conferma del ripristino di un backup va su una riga sua: data, tipo e dimensione non vanno più a capo.
- **Finestra stretta**: nelle Lezioni il nome tiene sempre il suo spazio (i dettagli meno utili cedono per primi) e la
  barra della Home va a capo invece di coprire «Stai suonando».
- Trascinare uno spartito sul brano non scrive più un falso «file non trovato» nel registro errori.
- Aprendo un altro brano, la posizione di quello lasciato poteva essere salvata a 0 durante il caricamento.
- Se un PDF non si apre o qualcosa viene bloccato dalla regola di sicurezza, il motivo finisce nel registro errori
  (Impostazioni → Dati), invece di sparire.

## 0.35.0 — 2026-11-25

Fasi 32 (Looplab in inglese per tutti), 33 (dissolvenza al cue out), 34 (stems: cartella spostata ed esportazione
del mix) e 35 (modelli scaricati dall'app). Collaudate, registro `docs/collaudo/2026-11-24_fasi-32-34.md`.

### Aggiunto

- **I modelli si scaricano dall'app**: «Analizza tempo» e «Separa strumenti» la prima volta scaricano il loro modello
  (83 e 115 MB) dalla release `models-v1` su GitHub, controllato con SHA-256, con avanzamento e Annulla. Prima non
  erano né nell'installer né nella versione portatile, e le due funzioni non partivano.
- **Lingua alla prima apertura** uguale a quella di Windows: italiano su Windows italiano, inglese altrove. Si cambia
  sempre in Impostazioni → Generale.
- **Installer in inglese e in italiano**, scelto da Windows.
- **Tracce esportate in inglese** con l'app in inglese: `Documents\Looplab\Separated stems\<brano>\vocals.wav`…
  (una cartella «Tracce separate» già esistente resta in uso; esportando di nuovo, i file dell'altra lingua vengono
  tolti).
- **Dissolvenza al cue out** nel Live mode (issue #4): tasto «Fade out» nelle Live settings, durata da 1 a 12 s, mai
  più lunga del brano; la durata si vede sulla riga della setlist e nella Stage view.
- **Esporta audio con il mix delle stems** come lo senti (livelli, Mute e Solo), per le tracce separate e per le
  stems da file.

### Cambiato

- Testi inglesi riletti: inglese americano, virgolette inglesi, date della setlist e dei backup nella lingua dell'app.
- Mixer delle tracce separate: nomi sempre interi, le colonne vanno a capo se il pannello è stretto.

### Corretto

- Il cambio di lingua in Impostazioni non aveva effetto.
- Stems da file: se sposti tutta la cartella del brano, gli altri file vengono ritrovati da soli.
- Video MPEG-4 «vecchio tipo» (Xvid/DivX in .mp4) senza immagine: ora si prepara la copia compatibile.
- Recenti: un file spostato non lascia più la vecchia voce barrata.
- Due esportazioni delle tracce dello stesso brano insieme: una falliva.
- Le schede del pannello laterale e del metronomo non si toccano più a 1280 px (issue #3); «0:00» del righello
  leggibile accanto alla bandierina.

## 0.31.0 — 2026-11-24

Fase 31 (Stems da file), provata dall'utente e collaudata (registro `docs/collaudo/2026-11-24_fase-31-stems.md`).
Prima release pubblica su GitHub.

### Aggiunto

- **Stems da file** (come «Open as stems» di Song Master): più file insieme (es. il solo e la sua base) una corsia
  sotto l'altra, allineati dal suono, con Solo, Mute e volume per corsia e il selettore **«Ascolta»** (Tutte, o una
  corsia da sola) per passare dall'una all'altra senza fermare la musica. Si aprono dal menu Apri, da Ctrl+K, col
  tasto «Stems» delle lezioni con base o trascinando più file o una cartella; il brano se le ricorda.

### Progetto

- Pubblicato su GitHub (`TheNexBit/looplab`) con licenza **GPL-3.0-or-later**, README in inglese e in italiano,
  guida per chi collabora, codice di condotta e moduli per segnalazioni e proposte.
- **Sito** su GitHub Pages (`site/`), in inglese con tasto per l'italiano, screenshot veri e link a Ko-fi.

## 0.30.0 — 2026-11-24

Fase 30 (Setlist e Live mode), provata dall'utente e collaudata (registro `docs/collaudo/2026-11-24_fase-30-setlist.md`).

### Aggiunto

- **Setlist** (scheda nella Home): le scalette dei concerti con data, locale e conto alla rovescia; brani dal brano
  aperto, dai recenti, da file o senza file; ordine trascinando; durata del set con limite; impostazioni Live per
  brano (cue in/out, trasposizione, velocità, note da palco) che non toccano lo studio.
- **Setlist nel pannello laterale** (scheda «Setlist»): aggiungi il brano aperto o trascina file da Esplora risorse e
  brani dai recenti; «Aggiungi alla setlist» nei menu di recenti e lezioni.
- **Pause** tra i set, **Segue** (il brano dopo parte subito), **tonalità** di ogni brano e **stampa** della scaletta
  (anche in PDF).
- **Modalità Setlist**: si accende con «Attiva» (o «Riprendi dal N»), mostra la barra della setlist in alto e la scheda
  nel pannello, si chiude da sola aprendo un brano che non è in scaletta («Torna alla setlist»). **Avanti automatico**
  con pausa tra i brani, «Ferma dopo questo», Alt+frecce e tasti multimediali per cambiare brano.
- **Live mode** con **Stage view**: la setlist suonata di fila come sul palco, comandabile da tastiera o pedale
  voltapagina, con pausa tra i brani a scelta e la **prova dei cambi** (solo inizio e fine di ogni brano).

### Modificato

- Il tasto «Lezioni» della barra in alto si chiama «Home» (icona casa).

## 0.29.0 — 2026-11-24

Fase 29 (comodità delle lezioni), chiusa e provata.

### Aggiunto

- Menu «Tab» nella barra dello spartito: tutte le tab della lezione (.gp e PDF) a un clic, ognuna
  con la sua sincronizzazione; Alt+T passa alla successiva. Le tab usate prima con un brano restano
  ricordate.
- Tasto per togliere un corso dalla Home (i file restano sul disco), con conferma.
- Moduli dei corsi richiudibili uno per uno; tasto «Comprimi tutto / Espandi tutto» per tutti i corsi
  (accanto a «Aggiungi corso») e per ogni corso (sulla sua riga): comprime dalla radice, corsi e moduli,
  ed espande tutto allo stesso modo. La scelta si ricorda.
- Tasto gomma per svuotare l'elenco dei recenti (anche da «Ultime aperte» delle lezioni), con conferma
  e la scelta di togliere solo i file spariti; file, loop, marker e diario restano.
- «Ritrova le battute» nel menu di sincronizzazione dei PDF: le cerca di nuovo nelle pagine.
- Ricerca delle lezioni chiara: risultati raggruppati per corso e modulo come nella Home, parole cercate
  evidenziate, quante lezioni e in quanti corsi, più parole in qualsiasi ordine (accenti e maiuscole a
  parte), tasto × ed Esc per svuotarla. Le «Ultime aperte» dicono di che corso e modulo sono.
- Lezioni «fatte» e «da ripassare»: un clic sul cerchio della lezione la segna fatta, il tasto destro
  la segna da ripassare. Ogni corso e ogni modulo mostrano «3/8 fatte» con una barretta, e quante lezioni
  sono da ripassare.
- Lezione precedente / successiva del corso dalla barra in alto (Alt+← e Alt+→), con il tasto «Fatta»
  per segnare la lezione mentre la suoni.
- «Riprendi da dove eri» in cima alla Home: riapre l'ultima lezione com'era (file, punto, loop,
  velocità e tab); se è già fatta, propone la successiva.
- Avviso sopra un PDF quando le sue battute non sono quante quelle della tab .gp gemella, con
  «Ritrova le battute» e «Va bene così». Il numero di battute del PDF si legge nel menu Sincronia e in un
  messaggio dopo ogni ricerca.
- Panoramica e forma d'onda grande si regolano trascinando il loro bordo inferiore (doppio clic: misura
  normale). La forma d'onda grande ha una misura minima uguale in ogni brano: spartito e video si
  rimpiccioliscono prima di lei.
- Valori di fabbrica rivisti: volume del click 80% (come il metronomo da solo) e «Segui il playhead» a pagine.
  Nuovo lanciatore `12-prova-da-zero.cmd` per vedere l'app come alla prima apertura senza toccare i propri dati.
- «Ripristina tutto» in Impostazioni → Generale: riporta Looplab come alla prima apertura (impostazioni, aspetto,
  tasti, misure, metronomo) tenendo corsi, brani, loop, marker, diario, backup e ritmi salvati.
- Prima apertura più chiara: il pannello laterale compare solo con un brano aperto, i due inviti della Home sono
  allineati.
- Volumi, velocità e tonalità con manopole uguali e il valore in un display: il volume del brano sta sul titolo
  della forma d'onda, quello del click nel modulo del metronomo, velocità e tonalità nella barra in basso.
  Nuovi tasti «M» per silenziare il brano o il click senza perdere il livello. Preset di velocità, intonazione
  fine e accordatura col tasto destro sulle manopole.
- Nella Home ogni lezione mostra tutti i suoi file (video, inquadrature, audio, base, tab) e ognuno si apre da
  solo; tasto «Solo base» sulla riga della lezione.
- Home senza doppioni: a sinistra solo i corsi, a destra un solo «Riprendi» (o «Stai suonando» con «Torna al
  brano») e un solo elenco dei recenti, che dice da quale corso e modulo viene ogni brano.

### Tolto

- Il cambio al volo «Con chitarra / Solo base» dentro la lezione (e il suo tasto A): la base si apre dalla Home
  come brano a sé, con il tasto «Solo base».

### Corretto

- Qualsiasi cartella di video o audio diventa un corso, anche senza moduli, numeri o tab: una lezione
  per file, le sotto-cartelle come titoli. La cartella dà il nome alla lezione solo quando si chiama
  come lei (prima un file solo in una cartella prendeva sempre il nome della cartella).
- Formati: una lista unica per tutta l'app; aggiunti .m4v, .aif, .wave, .m4b, .mka e .oga.
  Cartelle lette fino a 16 livelli (prima 8).
- Battute dei PDF: travature, parentesi delle terzine e linee 8va lunghe venivano prese per righe del
  pentagramma, e alcune battute andavano perse (Exercise 03 ne aveva 7 su 8). Ora i 27 PDF del corso
  JTC hanno tutti le stesse battute dei loro file .gp.
- Nelle lezioni con video e spartito la forma d'onda grande poteva ridursi a pochi pixel.
- La forma d'onda, la panoramica e la vista note lampeggiavano mentre se ne cambiava la misura: la tela veniva
  svuotata e ridisegnata solo al giro di schermo dopo. Ora si ridisegna nello stesso istante.
- La finestra chiusa massimizzata si riapriva normale: una finestra ridotta a icona salvava una posizione
  finta (-32000) e alla riapertura veniva scartato anche «massimizzata». Ora una finestra ridotta a icona non
  cambia niente di ciò che è ricordato, e «massimizzata» vale sempre.

### Modificato

- Pannelli: video, spartito e panoramica hanno lo stesso titolo a sinistra (freccia giù = aperto, a destra =
  chiuso, icona e nome), come i corsi della Home; un clic sul titolo apre o chiude. Spariti i tasti freccia
  diversi sparsi a destra e al centro.
- Spartito senza tab: una riga sola (cosa fare, «Scegli file…», ×) invece di un pannello vuoto grande che
  tagliava il testo; la forma d'onda non viene più schiacciata dal video quando c'è questa riga.
- La Home occupa tutta la finestra anche al primo avvio.
- Con «Torna al punto di partenza» lo stop lascia il playhead dove sei arrivato; ripartendo si
  riparte dalla linea tratteggiata.

## 0.28.0 — 2026-11-23

Prima versione numerata: raccoglie le fasi 1-28. Il dettaglio di ogni fase è nella
[ROADMAP](docs/ROADMAP.md).

### Aggiunto

- **Ascolto e studio** (fasi 1-4): apertura di audio e video, motore audio, velocità e tonalità
  indipendenti, loop, marker e sezioni.
- **Suono** (fase 5): EQ e isolamento base dei canali.
- **Video** (fase 6): video sincronizzato, sopra o accanto, in finestra separata.
- **Distribuzione** (fase 7): rifinitura, installazione, versione portable (fase 12).
- **Pratica** (fasi 8-9, 11, 13-16): metronomo e conteggio, speed trainer, diario, scorciatoie per
  lo studio, finestra mini, appunti su loop e sezioni, sezioni come le region di Reaper, nota di
  riferimento, velatura, riga informazioni.
- **Esportazione e note** (fasi 10, 20): esportazione audio, vista delle note, manutenzione,
  esportazione delle tracce separate in WAV.
- **Tempo** (fase 17): mappa del tempo e rilevamento automatico dei battiti.
- **Separazione degli strumenti** (fase 18): voce, batteria, basso, chitarra, piano e resto.
- **Archivio** (fase 19): un'unica libreria SQLite e backup a rotazione.
- **Spartiti** (fasi 21-25): tab Guitar Pro, editor di sincronizzazione, spartiti PDF, synth e
  manico, lezione con video e tab affiancati.
- **Esercizi e lezioni** (fasi 26-27): inquadrature, basi e sincronia condivise tra i file dello
  stesso esercizio; Home delle lezioni con i corsi.

### Modificato

- **Rifinitura grafica** (fase 28): voci di menu sempre leggibili, titoli delle tab .gp su righe
  separate, carta dello spartito chiara o scura (Maiusc+P), panoramica nascondibile (Maiusc+O),
  zoom del PDF oltre il 100%, Lezioni a tutta larghezza, barra in alto che non perde mai un tasto.
- Pulizia del codice: funzioni doppie unite, codice mai usato tolto (nessun cambiamento visibile).
