# Panoramica di Synthesis Workbench

Synthesis Workbench è una piattaforma di analisi approfondita della letteratura fornita da Zotero Agents. Trasforma la vostra libreria in una rete di conoscenza strutturata, supportando la sintesi per argomenti, l'analisi delle citazioni, la gestione dei concetti e la gestione del vocabolario controllato.

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/synthesis/home.webp" alt="Home di Synthesis Workbench" title="Home di Synthesis Workbench" loading="lazy" /><figcaption>Home di Synthesis Workbench</figcaption></figure>

## Come aprire

1. Aprire Dashboard / Synthesis Workspace tramite il **pulsante nella barra degli strumenti** o il **menu**
2. Passare alla vista **Synthesis** nel Workspace Tab

## Tutte le superfici (pagine)

Synthesis Workbench offre otto superfici di navigazione:

| Superficie | Funzione | Documentazione |
|------------|----------|----------------|
| **Home** | Dashboard panoramica della libreria: indicatori della libreria, stato della sincronizzazione WebDAV e card degli argomenti di tendenza | [Dettagli](#doc/synthesis%2Fhome) |
| **Topics** | Elenco e gestione degli argomenti: 3 modalità di visualizzazione (grafo / griglia / elenco), creazione e aggiornamento degli argomenti, ricerca e ordinamento degli argomenti | [Dettagli](#doc/synthesis%2Ftopic-synthesis) |
| **Concepts** | Gestione della base di conoscenza dei concetti: struttura a quattro livelli di concetti / sensi / alias / relazioni, sovrapponibile al grafo degli argomenti e al lettore | [Dettagli](#doc/synthesis%2Fconcepts) |
| **Graph** | Visualizzazione del grafo delle citazioni (forza-diretto / radiale / componenti — 3 layout), con filtraggio per argomento e interazione con nodi/archi | [Dettagli](#doc/synthesis%2Findex-and-citation) |
| **Index** | Indice dei riferimenti canonici: vista registro degli articoli (elenco articoli + righe di citazione + stato di associazione), vista riferimenti canonici (ricerca / unione / reindirizzamento / deduplicazione) | [Dettagli](#doc/synthesis%2Findex-and-citation) |
| **Ricerca vettoriale** | Ricerca semantica: ricerca di articoli e sezioni degli argomenti, ispezione del contenuto dell'indice pubblicato e mantenimento dell'indice | [Dettagli](#doc/synthesis%2Findex-and-citation#vector-search) |
| **Tags** | Gestione del vocabolario controllato dei tag + approvazione dei suggerimenti di tag automatici | [Dettagli](#doc/synthesis%2Ftags) |
| **Review** | Hub di revisione: proposte per corrispondenze di citazioni, concetti e relazioni del grafo degli argomenti | [Dettagli](#doc/synthesis%2Freview) |

Il Reader è la superficie di dettaglio di un argomento, aperta da Topics. Contiene le sezioni Overview, Taxonomy, Claims, Compare, Future Directions, Coverage, References e Report.

## Concetti fondamentali

### Stato persistente

La libreria Zotero resta la fonte autorevole per elementi, metadati, tag, collezioni, note, allegati e relazioni native. Synthesis conserva gli indici derivati e lo stato di revisione in un database SQLite ausiliario, mentre il contenuto applicato di ogni argomento risiede in directory versionate.

**Radice della persistenza:** `<Zotero Data>/zotero-agents/`

```text
zotero-agents/
├── state/
│   ├── zotero-agents.db
│   ├── synthesis.db          # Database SQLite attivo di Synthesis
│   ├── synthesis.lock
│   └── native-webdav-state.json
├── data/
│   └── synthesis/
│       ├── topics/<topicPathId>/current/**  # Fonte di riferimento dell'argomento applicato
│       ├── sidecar/**                        # File legacy, di migrazione, sincronizzazione o diagnostica
│       └── deleted/<deletedPathId>/current/**
└── runtime/
    └── synthesis/
        ├── webdav-sync/**
        └── service-runtime/current/**
```

`state/synthesis.db` contiene le righe ausiliarie degli artifact di Synthesis, i riferimenti canonici e le associazioni, le cache del grafo, le decisioni di revisione e gli altri stati di esecuzione derivati. Un albero `data/synthesis/topics/<topicPathId>/current` valido è l'unica autorità di esecuzione per il contenuto applicato di tale argomento. Se un albero `current` non è valido, diventa indisponibile solo quell'argomento; gli altri continuano in modo indipendente.

I file in `data/synthesis/sidecar/` servono per migrazioni legacy, esportazioni esplicite, preparazione della sincronizzazione o diagnostica. Non sono l'archivio normale di lettura e scrittura del Workbench. WebDAV scambia risorse durevoli e non replica il database SQLite attivo.

Per un backup locale completo, chiudi Zotero e copia la directory dei dati, inclusa la cartella `zotero-agents` con il database e i file dei Topic. Salva separatamente gli allegati collegati che si trovano fuori dalla directory dei dati.

### Reference Sidecar

Un Reference Sidecar è un indice degli artifact associati a ciascun articolo. Quando un workflow elabora un elemento di letteratura e genera un riassunto, un elenco di riferimenti e un'analisi delle citazioni, questi artifact vengono allegati all'elemento come note strutturate (Zotero Notes). Il sistema Sidecar esegue la scansione di queste note e registra lo stato degli artifact (completo / parziale / mancante) nell'indice.

**Ciclo di scansione del Sidecar:** La scansione del sidecar viene attivata nei seguenti momenti:

- Al completamento dell'esecuzione di un workflow con scrittura degli artifact
- Quando viene attivata un'operazione esplicita di aggiornamento del sidecar
- Quando il sistema rileva dati sidecar obsoleti all'avvio

**Tipi di artifact:**

| Artifact | Descrizione |
|----------|-------------|
| `digest` | Riassunto dell'articolo (Markdown) |
| `references` | Elenco dei riferimenti (JSON) |
| `citation_analysis` | Report di analisi delle citazioni (JSON) |

I dati del sidecar fungono da input principale per l'Indice dei Riferimenti Canonici — il sistema estrae i record di citazione dall'artifact dei riferimenti, stabilisce i riferimenti canonici e poi tenta di abbinarli e associarli agli elementi della libreria.

### Flusso dei dati

```text
Libreria Zotero
    │
    ├──→ Esecuzione Workflow (Analisi letteratura / Lettura approfondita)
    │         │
    │         ↓
    │   Note Artifact (Riassunto / Riferimenti / Analisi citazioni)
    │         │
    │         ↓
    │   Scansione del Reference Sidecar
    │         │
    │   state/synthesis.db
    │         ├──→ Indice dei Riferimenti Canonici e associazioni
    │         ├──→ Proiezioni del grafo delle citazioni e stato di revisione
    │         └──→ Proiezioni di concetti, grafo degli argomenti e tag
    │
    ├──→ Applicazione degli argomenti
    │         └──→ data/synthesis/topics/<id>/current/**
    │                   └──→ Topics e Reader
    │
    ├──→ Indice Vector Search (derivato dalle fonti selezionate di articoli e argomenti)
    │
    └──→ Scambio durevole WebDAV ←→ raccolta WebDAV remota
```

## Prerequisiti

Apri il Workbench per consultare la biblioteca. Per eseguire un workflow di sintesi, installa il [pacchetto ufficiale](#doc/installation) e seleziona un backend compatibile nelle impostazioni del workflow. La ricerca vettoriale usa una propria connessione per gli embedding e un indice dedicato.

## Prossimi passi

- [Dashboard Home](#doc/synthesis%2Fhome) — Visualizzare la panoramica della libreria, lo stato della sincronizzazione e la ricerca semantica
- [Ricerca vettoriale](#doc/synthesis%2Findex-and-citation#vector-search) — Configurare il servizio di embedding, creare l'indice ed eseguire ricerche semantiche
- [Preferenze](#doc/preferences#vector-retrieval) — Configurare le connessioni per la ricerca vettoriale e le fonti dell'indice
- [Gestione Tag](#doc/synthesis%2Ftags) — Gestire il vocabolario controllato dei tag
- [Indice e Grafo delle Citazioni](#doc/synthesis%2Findex-and-citation) — Conoscere l'indicizzazione dei riferimenti e le reti di citazioni
- [Creare una Sintesi di Argomento](#doc/synthesis%2Ftopic-synthesis) — Creare analisi per argomento
- [Hub di Revisione](#doc/synthesis%2Freview) — Revisionare le corrispondenze di citazione, i concetti e le proposte del grafo degli argomenti
- [Base di Conoscenza dei Concetti](#doc/synthesis%2Fconcepts) — Gestire i concetti fondamentali
- [WebDAV Sync](#doc/synthesis%2Fwebdav-sync) — Configurare la sincronizzazione durevole
