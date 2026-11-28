# Controlli prima della build 0.35.1 (modalità automatica, 28/11/2026)

Richiesta dell'utente: una build pulita, senza errori, con tutti i controlli fatti in automatico e solo il
risultato finale da presentare. Spunto: il PDF di una lezione che non si apriva solo nella versione compilata
(regola di sicurezza CSP senza `asset:` in `connect-src`; in sviluppo la CSP non si applica).

## Scelte (consigliate, prese senza attesa)

- Il lavoro non salvato su main (posizione della vista di tab/PDF, cursore) si rivede riga per riga, si completa
  e si include, un commit per parte.
- Il ramo `midi` resta fuori da main finché l'utente non ha provato tutti i passi (regola della ROADMAP); il suo
  lavoro viene comunque salvato in git sul ramo e passa gli stessi controlli «solo build».
- Bug aperti di priorità media che rientrano (#14, #15): corretti se la soluzione è solida; i «Later» restano.
- La build di prova ha un identificativo suo (`com.thenexbit.looplab.prova`) e dati separati, così gira accanto
  alla portatile dell'utente senza chiuderla e senza toccarne i dati.

## Passi

1. `scripts\02-test.cmd` senza errori né avvisi.
2. Caccia ai guasti «solo build»: CSP contro ogni risorsa letta (fetch, worker pdf.js e alphaTab, caratteri,
   wasm, blob), permessi `asset:`, cartelle dati, FFmpeg e modelli nel pacchetto, rami `DEV`/`debug_assertions`.
3. Revisione del lavoro non salvato e commit.
4. Build di prova in modalità rilascio, guidata via CDP: collaudo completo con lezioni vere; registro errori e
   violazioni CSP letti alla fine.
5. Correzioni → verificatore; una sola riprova del collaudatore.
6. Versione 0.35.1, CHANGELOG, HANDOFF con «Cose per te», resoconto finale.
