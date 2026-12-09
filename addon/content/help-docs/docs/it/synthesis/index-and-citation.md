# Indice e Grafo delle Citazioni

## Superficie Index

Nella pagina Synthesis Workbench → Index, è possibile gestire l'Indice dei Riferimenti Canonici. La superficie Index contiene **due sotto-viste**:

### Vista Registry

Mostra un elenco di tutti gli articoli tracciati nella libreria, con ogni riga che mostra un articolo e il suo stato di copertura:

- **Informazioni sull'articolo**: Titolo, autore, anno
- **Copertura**: Completa / Parziale / Mancante (stato di copertura dei tre tipi di artifact: riassunto, riferimenti, analisi delle citazioni)
- **Espandi riga**: Quando espansa, mostra l'elenco dei riferimenti dell'articolo, con ogni citazione contrassegnata dal suo stato di associazione (non associata / candidata / accettata / rifiutata)
- **Filtro**: Filtrare per ambito (tutti / libreria / citati), copertura o ricerca

Ricerca e filtri si applicano alla libreria e all'ambito selezionati. Ogni pagina mostra fino a 100 articoli corrispondenti; i riferimenti espansi non occupano slot della pagina. Usa i controlli a freccia in basso o inserisci un numero di pagina per navigare. Il totale viene contato in background; il controllo per l'ultima pagina e il salto diretto diventano disponibili quando il conteggio termina. Un indicatore rotante in fondo alla tabella segnala che la pagina corrente è ancora in caricamento.

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/synthesis/index.webp" alt="Vista Registry dell&#39;Indice di Synthesis" title="Vista Registry dell&#39;Indice di Synthesis" loading="lazy" /><figcaption>Vista Registry dell&#39;Indice di Synthesis</figcaption></figure>

### Vista Riferimenti Canonici

Visualizzata quando lo strumento di indicizzazione attivo viene cambiato in "Revise Canonical":

- **Elenco Riferimenti Canonici**: Record di riferimenti canonici deduplicati
- **Ricerca e filtro**: Filtrare per stato di associazione, visibilità nel grafo, stato di reindirizzamento o esistenza di candidati duplicati
- **Azioni**: Modifica dei metadati, unione di riferimenti duplicati, creazione di reindirizzamenti, visualizzazione degli elementi di revisione

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/synthesis/index_canonical-revision.webp" alt="Vista Revisione Riferimenti Canonici dell&#39;Indice di Synthesis" title="Vista Revisione Riferimenti Canonici dell&#39;Indice di Synthesis" loading="lazy" /><figcaption>Vista Revisione Riferimenti Canonici dell&#39;Indice di Synthesis</figcaption></figure>

## Indice dei Riferimenti Canonici

L'Indice dei Riferimenti Canonici è l'indice centrale del sistema Synthesis, che esegue la deduplicazione e la canonicalizzazione di tutti i riferimenti dagli articoli nella libreria. Ottiene i dati grezzi delle citazioni dal Reference Sidecar (vedere la sezione "Reference Sidecar" nella [Panoramica](#doc/synthesis%2Findex)) e forma l'indice attraverso estrazione, canonicalizzazione e associazione delle corrispondenze.

### Funzionalità

- **Ricerca full-text**: Cercare tra tutti i riferimenti canonicalizzati
- **Modifica metadati**: Modificare i metadati dei record di citazione
- **Unione**: Unire record di riferimento duplicati (crea automaticamente reindirizzamenti)
- **Reindirizzamento**: Puntare un riferimento a un altro record canonico
- **Revisione**: Visualizzare gli elementi di revisione qualitativa per la corrispondenza delle citazioni
- **Deduplicazione**: Scoprire potenziali riferimenti duplicati

### Tipi di record di riferimento

| Tipo | Descrizione |
|------|-------------|
| **Associato** | Collegato a un elemento nella libreria Zotero |
| **Esterno** | Letteratura nota non presente nella libreria Zotero corrente |
| **Non risolto** | Estratto dai riferimenti ma non ancora identificato |

## Pipeline di corrispondenza dei riferimenti

La corrispondenza dei riferimenti è il processo di associazione automatica tra i riferimenti estratti dagli articoli e gli elementi nella libreria Zotero. Il sistema utilizza un **modello a due stadi** per bilanciare prestazioni e accuratezza.

### Modello a due stadi

#### Stadio 1: Aggiornamento leggero del Sidecar

Viene eseguito durante le operazioni regolari (ad es., dopo l'applicazione di un riassunto), scansiona lo stato del sidecar, confronta gli hash degli artifact di citazione ed elabora solo i riferimenti che sono cambiati. **Non esegue deduplicazione avanzata né costruzione dell'indice**, effettua solo un'assegnazione canonica e un'associazione leggere.

- Trigger: Al completamento dell'esecuzione di un workflow con scrittura degli artifact, o tramite operazione esplicita di aggiornamento
- Ambito: Incrementale (solo riferimenti modificati)
- Confronta la `citeKey` o cerca una corrispondenza esatta per titolo normalizzato e anno.

#### Stadio 2: Corrispondenza avanzata delle citazioni

Un'operazione di corrispondenza approfondita attivata esplicitamente. Costruisce un indice completo di corrispondenza delle citazioni ed esegue algoritmi completi di corrispondenza e deduplicazione.

- Avvia la corrispondenza avanzata dei riferimenti nel Workbench e conferma l’esecuzione.
- Ambito: Completo
- Algoritmo: Corrispondenza multi-strategia + deduplicazione per clustering

:::caution Nota sulle prestazioni
La corrispondenza avanzata delle citazioni, l'aggiornamento dell'indice e la ricostruzione del Grafo delle Citazioni sono operazioni ad alta intensità computazionale. Poiché Zotero utilizza un'architettura a processo host singolo, queste operazioni possono causare brevi rallentamenti dell'interfaccia durante l'esecuzione. Si prega di attendere. È previsto di affrontare questo problema in una futura rifattorizzazione architetturale.
:::

### Strategie di corrispondenza

| Strategia | Base di corrispondenza | Confidenza | Descrizione |
|-----------|----------------------|------------|-------------|
| Corrispondenza DOI | Identificatore DOI | Deterministica | Corrispondenza esatta, accettata automaticamente |
| Corrispondenza arXiv | ID arXiv | Deterministica | Corrispondenza esatta, accettata automaticamente |
| Similarità del titolo | Corrispondenza fuzzy del titolo | Alta / Media / Bassa | Utilizza titoli standardizzati e titoli compatti per il calcolo della similarità |
| Autore + Anno | Nomi degli autori e anno di pubblicazione | Media / Bassa | Combina normalizzazione degli autori e intervallo di anni per la corrispondenza |

La corrispondenza avanzata dei riferimenti può usare anche DOI, identificatori derivati da arXiv e URL, `citeKey`, titolo compatto, evidenze di titolo/autore/anno e confronti fuzzy controllati. I fatti deterministici o ad alta confidenza possono essere registrati automaticamente. I risultati bassi, suggeriti o ambigui diventano proposte di revisione. La deduplicazione fuzzy dei riferimenti esterni è riservata alla revisione e non può creare reindirizzamenti automatici.

L'associazione leggera del Sidecar resta più limitata. Associa una `citeKey` normalizzata esatta e univoca oppure risolve un record univoco mediante la mappa esatta `normalized_title` più anno. Non esegue corrispondenze DOI, arXiv o ISBN e non avvia la pipeline avanzata di deduplicazione.

### Livelli di confidenza

| Livello | Descrizione | Azione raccomandata |
|---------|-------------|---------------------|
| `deterministic` | Corrispondenza deterministica | Accettazione automatica |
| `high` | Alta confidenza | Accettabile |
| `medium` | Confidenza media | Si raccomanda la revisione |
| `low` | Bassa confidenza | Richiede revisione |
| `review` | Richiede giudizio umano | Revisione obbligatoria |

### Deduplicazione per clustering

Lo stadio di corrispondenza avanzata esegue la deduplicazione per clustering sui riferimenti canonici. Il processo algoritmico:

1. Costruisce un record di deduplicazione per ogni riferimento canonico (incluso il filtro di ammissibilità e l'analisi del rumore bibliografico)
2. Il confronto a coppie produce archi di cluster (corrispondenza esatta per identificatore, corrispondenza canonica per titolo, corrispondenza fuzzy per titolo, ecc.)
3. Gli archi vengono aggregati in cluster e sotto-cluster
4. Registra i fatti deterministici o ad alta confidenza e crea proposte di revisione per i casi bassi, suggeriti o ambigui

Le corrispondenze a bassa confidenza (ad esempio `contained_extension_risk`) non attivano mai reindirizzamenti automatici e richiedono la revisione dell'utente. La deduplicazione fuzzy tra riferimenti esterni resta riservata alla revisione.

### Superficie di revisione

Nell'[Hub di Revisione](#doc/synthesis%2Freview), è possibile visualizzare ed elaborare le proposte di corrispondenza delle citazioni, accettandole o rifiutandole una per una.

## Ricerca vettoriale {#vector-search}

**Ricerca vettoriale** è la scheda di Synthesis Workbench dedicata alla ricerca semantica. Nelle Preferenze, la sezione di configurazione corrispondente si chiama **Vector Retrieval**; nella Home, la relativa card di servizio si chiama **Ricerca semantica**. Le tre viste usano la stessa configurazione degli embedding gestita dall'Host e lo stesso stato dell'indice pubblicato.

### Configurare e testare gli embedding

1. Apri **Zotero → Settings → Zotero Agents → Vector Retrieval** ([Preferenze](#doc/preferences#vector-retrieval)). Attiva **Enable vector retrieval**.
2. Aggiungi una connessione o selezionane una esistente. Assegna un nome che identifichi endpoint e modello.
3. Scegli il protocollo: compatibile OpenAI, Ollama, TEI, Cohere, Voyage o Gemini.
4. Inserisci l'URL del servizio e l'ID esatto del modello. **Rileva modelli** può elencare i modelli pubblicizzati dal servizio, ma il rilevamento non determina le dimensioni degli embedding.
5. Configura l'autenticazione come assente, token Bearer o un singolo header personalizzato. Le credenziali vengono archiviate separatamente e crittografate.
6. In **Advanced options**, imposta le dimensioni solo quando il servizio richiede una dimensione di output esplicita. Configura i prefissi facoltativi per query e documenti e i parametri JSON `common`, `query` e `document` quando il modello li richiede.
7. In **Connessioni principale e di riserva**, seleziona la connessione principale e aggiungi quelle di riserva nell'ordine desiderato.
8. Seleziona le fonti dell'indice: **Item metadata**, **Attachment full text**, **Analysis content** e **Include topic sections** in base alle esigenze. Per indicizzare solo gli argomenti, deseleziona tutte e tre le fonti degli articoli.
9. Scegli **Save** per salvare la bozza senza accesso di rete o lavoro di indicizzazione, oppure **Salva e verifica** per eseguire la sonda sintetica fissa query/documento.

Un test riuscito registra endpoint, autenticazione, modello, dimensioni effettive, prefissi e opzioni di codifica applicate. Un test fallito lascia la configurazione salvata ma non verificata. Modificare endpoint o credenziali invalida il test precedente. Modificare le opzioni di codifica cambia l'identità dell'indice e richiede una ricostruzione esplicita.

### Creare, pubblicare e mantenere l'indice

1. Apri **Ricerca vettoriale** dalla scheda del Workbench o dalla card **Ricerca semantica** della Home.
2. Espandi **Dettagli e manutenzione dell’indice**. Confronta l'ambito pubblicato con le impostazioni in sospeso prima di scegliere un'operazione.
3. Se non è pubblicato alcun indice utilizzabile, scegli **Crea indice**.
4. Se le identità e gli ambiti attivi e in sospeso sono compatibili con l'indice pubblicato, scegli **Aggiorna indice** per il lavoro incrementale.
5. Se l'identità o l'ambito differiscono, oppure è cambiata una qualsiasi opzione di codifica applicata, scegli **Ricrea indice**.
6. Durante un'operazione usa **Annulla** quando deve fermarsi. Se un'attività richiede una continuazione, usa **Continua**. Per un'attività non riuscita o annullata, usa **Riprova**.
7. **Pulisci / riprova i candidati** ripara separatamente lo stato dei candidati senza intervenire sulla pubblicazione.

Le operazioni di creazione e ricostruzione pubblicano un gruppo di fonti alla volta. I gruppi compatti di metadati e testo integrale vengono pubblicati in modo atomico con i rispettivi controlli di completezza; i gruppi degli argomenti e delle analisi usano lo stesso confine per gruppo di fonti. In un indice grande, la pubblicazione per gruppi può proseguire a lungo dopo che i primi gruppi sono diventati utilizzabili. La pulizia viene eseguita come coda indipendente successiva alla pubblicazione. Un errore dell'ultima manutenzione o della pulizia non invalida da solo una precedente pubblicazione utilizzabile. Completamento, lacune di copertura, errori e un problema separato della coda vengono segnalati in modo indipendente.

### Interrogare l'indice

1. In **Ricerca vettoriale → Ricerca semantica**, inserisci una domanda o una frase.
2. Scegli **Pubblicazioni** o **Argomenti** come destinazione.
3. Imposta facoltativamente **Similarità coseno minima** per filtrare i risultati deboli.
4. Apri un risultato in Zotero oppure la sezione pertinente dell'argomento nel Reader.

Il budget della query in primo piano è di cinque minuti, compreso l'accesso alla coda condivisa degli embedding. Entro tale limite, la codifica della query dispone di 90 secondi, il punteggio esatto di 30 secondi e la verifica delle fonti di 30 secondi. Una fase scaduta conserva i risultati verificati e segnala una copertura ridotta. **Contenuto dell’indice** filtra per libreria, tipo di fonte e stato prima della paginazione. Espandendo una riga vengono mostrati intervalli di frammenti navigabili solo per le fonti il cui contenuto attuale è ancora verificato rispetto all'indice pubblicato.

## Grafo delle Citazioni

Il Grafo delle Citazioni visualizza gli articoli nella libreria e i loro riferimenti come un grafo di rete. I dati del grafo sono costruiti come una proiezione SQLite e possono tollerare un certo grado di obsolescenza dei dati (non è uno specchio in tempo reale).

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/synthesis/citation-graph.webp" alt="Grafo delle Citazioni di Synthesis" title="Grafo delle Citazioni di Synthesis" loading="lazy" /><figcaption>Grafo delle Citazioni di Synthesis</figcaption></figure>

### Tipi di nodo

| Nodo | Colore | Descrizione |
|------|--------|-------------|
| `library_paper` | Blu | Articoli già presenti nella libreria Zotero |
| `external_reference` | Verde | Riferimenti noti non presenti nella libreria |
| `unresolved_reference` | Grigio | Riferimenti estratti ma non identificati |

### Informazioni sugli archi

Ogni arco di citazione contiene:

- **mention_count**: Numero di volte in cui viene citato
- **primary_role**: Ruolo di citazione principale (ad es., sfondo, confronto, supporto, contrasto)
- **aux_roles**: Elenco dei ruoli ausiliari
- **role_evidence**: Base per la determinazione del ruolo

### Metriche del grafo

Il grafo delle citazioni può calcolare varie metriche per aiutare a identificare gli articoli fondamentali e le opere influenti:

| Metrica | Descrizione |
|---------|-------------|
| **Conteggio citazioni** | Numero totale di volte in cui un articolo viene citato |
| **PageRank** | Punteggio di importanza del nodo basato sulla struttura del grafo |
| **Foundation Score** | Grado in cui funge da lavoro fondamentale nel campo |
| **Frontier Score** | Grado in cui rappresenta un lavoro di frontiera |

### Layout di visualizzazione

| Layout | Descrizione | Caso d'uso |
|--------|-------------|------------|
| **Force (Force-Directed)** | Layout ForceAtlas2 (Rust) | Esplorare la struttura complessiva |
| **Radial** | Espansione attorno a un nodo selezionato | Analizzare la rete di citazioni di un articolo |
| **Components** | Raggruppamento per componenti connesse | Scoprire cluster di citazioni indipendenti |

### Operazioni interattive

- **Zoom / Pan**: Navigare liberamente nel grafo
- **Hover**: Visualizzare le etichette dei nodi e le informazioni di base
- **Click su nodo**: Aprire l'elemento articolo corrispondente in Zotero
- **Filtro**: Filtrare le citazioni visualizzate per ruolo, argomento o tipo di nodo
- **Attiva/disattiva citazioni a basso segnale**: Mostrare/nascondere gli archi con basso conteggio di citazioni
- **Cursore di profondità**: Controllare la profondità di espansione della rete di citazioni

### Filtro per argomento

È possibile filtrare il grafo delle citazioni per argomento per mostrare solo gli articoli e le relazioni di citazione relative ad argomenti specifici. Gli ambiti degli argomenti vengono visualizzati nel grafo con colori e raggruppamenti diversi.

## Prossimi passi

- [Hub di Revisione](#doc/synthesis%2Freview) — Revisionare le proposte di corrispondenza e deduplicazione delle citazioni
- [Creare una Sintesi di Argomento](#doc/synthesis%2Ftopic-synthesis) — Creare analisi per argomento basate sulle reti di citazioni
- [Dashboard Home](#doc/synthesis%2Fhome) — Visualizzare le metriche di informazione sulla libreria
- [Ricerca vettoriale](#doc/synthesis%2Findex-and-citation#vector-search) — Configurare gli embedding, creare l'indice e cercare articoli e Topics
- [WebDAV Sync](#doc/synthesis%2Fwebdav-sync) — Sincronizzare i dati di associazione delle citazioni tra dispositivi
