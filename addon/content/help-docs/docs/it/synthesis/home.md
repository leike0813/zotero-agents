# Dashboard Home

La Home è la prima pagina visualizzata all'apertura di Synthesis Workbench. Riassume la copertura della libreria, i servizi di sincronizzazione e ricerca semantica, le revisioni in sospeso e gli argomenti di tendenza.

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/synthesis/home.webp" alt="Dashboard Home di Synthesis" title="Dashboard Home di Synthesis" loading="lazy" /><figcaption>Dashboard Home di Synthesis</figcaption></figure>

## Card di informazioni sulla libreria

Nella parte superiore della pagina viene mostrato un insieme di card con statistiche che illustrano lo stato corrente del sistema Synthesis:

| Metrica | Descrizione |
|---------|-------------|
| **Articoli registrati** | Numero totale di articoli inclusi nell'Indice dei Riferimenti Canonici |
| **Numero argomenti** | Numero di sintesi di argomenti create |
| **Nodi del grafo** | Numero totale di nodi nel grafo delle citazioni (articoli della libreria + riferimenti esterni) |
| **Archi del grafo** | Numero totale di relazioni di citazione nel grafo delle citazioni |
| **Stato sincronizzazione** | Stato corrente della coda di sincronizzazione WebDAV |

Queste metriche consentono di comprendere rapidamente il livello di strutturazione e il progresso della sintesi della vostra libreria.

## Sincronizzazione e recupero

La Home presenta card separate per WebDAV Sync e il recupero semantico.

### WebDAV Sync

La card di sincronizzazione mostra lo stato corrente della coda, ad esempio Ready, Queued, Syncing, Paused, Disabled, conflitto non risolto o errore. **Ready** significa che non è noto alcun lavoro di sincronizzazione in sospeso; non dimostra che un'operazione sia riuscita.

I pulsanti disponibili derivano dal valore `allowedActions` restituito dal server. Una coda configurata normalmente può mostrare **WebDAV Sync now**, **Pause WebDAV**, **Resume WebDAV** e, dopo un errore, **Retry WebDAV**. Se una risorsa è in conflitto, apri **Resolve conflicts** per esaminarla. Il comportamento dettagliato di ogni scelta è descritto nella pagina sulla [gestione dei conflitti di WebDAV Sync](#doc/synthesis%2Fwebdav-sync#gestione-dei-conflitti).

Auto Sync e Auto Retry sono disattivati per impostazione predefinita. Auto Sync attende cinque secondi dopo l'ultima scrittura canonica. Auto Retry segue una pianificazione limitata di 60 secondi, 5 minuti, 15 minuti e 30 minuti. I timer dei tentativi non sopravvivono al riavvio.

### Recupero semantico

La card **Ricerca semantica** indica se la ricerca vettoriale è abilitata, se esiste un indice pubblicato, le identità attive e in sospeso di modello e dimensione, lo stato di pubblicazione, l'avanzamento per gruppo di fonti e i conteggi di copertura o errore. Il relativo collegamento alle impostazioni apre **Zotero → Settings → Zotero Agents → Vector Retrieval**. Il percorso completo di configurazione, creazione e interrogazione è descritto in [Ricerca vettoriale](#doc/synthesis%2Findex-and-citation#vector-search).

## Pannello elementi da revisionare

La pagina Home può mostrare un'anteprima rapida degli elementi in attesa di revisione:

| Categoria di revisione | Descrizione |
|------------------------|-------------|
| **Corrispondenze citazioni** | Proposte di associazione citazione-elemento in sospeso |
| **Concetti** | Suggerimenti di concetti, sensi e alias in sospeso |
| **Relazioni grafo argomenti** | Relazioni inter-argomento in sospeso |
| **Suggerimenti tag** | Tag suggeriti dall'AI in attesa di approvazione |

Ogni categoria mostra un badge con il numero di elementi in sospeso. Fare clic per navigare alla sotto-scheda corrispondente nell'[Hub di Revisione](#doc/synthesis%2Freview).

## Argomenti di tendenza

La sezione inferiore della pagina mostra un elenco di card degli argomenti di tendenza, ordinati per numero di articoli associati. Ogni card contiene:

- **Nome dell'argomento** — Fare clic per accedere alla pagina di dettaglio dell'argomento
- **Numero di articoli** — Numero di articoli coperti dall'argomento
- **Anteprima riassunto** — Estratto della descrizione dell'argomento
- **Pulsanti azione** — Apri argomento, aggiorna argomento

Quando ci sono più argomenti attivi, utilizzare il link "Visualizza tutti" per sfogliare l'elenco completo nella pagina degli Argomenti.

## Prossimi passi

- [WebDAV Sync](#doc/synthesis%2Fwebdav-sync) — Configurare la sincronizzazione multi-dispositivo per i dati di Synthesis
- [Ricerca vettoriale](#doc/synthesis%2Findex-and-citation#vector-search) — Configurare gli embedding, creare l'indice e cercare articoli e Topics
- [Hub di Revisione](#doc/synthesis%2Freview) — Gestire gli elementi di revisione per corrispondenze di citazioni, concetti e grafo degli argomenti
- [Indice e Grafo delle Citazioni](#doc/synthesis%2Findex-and-citation) — Gestire l'Indice dei Riferimenti Canonici
