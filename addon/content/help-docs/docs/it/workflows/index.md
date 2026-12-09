# Panoramica sui Workflow

## Cos'è un Workflow?

I Workflow sono la funzionalità principale di Zotero Agents e consentono di combinare più passaggi di skill in pipeline di elaborazione automatizzate. Un Workflow definisce un'attività completa: dall' Ricezione dell'input, all'elaborazione dei dati, fino alla produzione dell'output.

## Struttura di un Workflow

```
workflow.json (file manifesto)
├── manifest: dichiara metadati, versione, nome
├── parameters: definisce i parametri configurabili
├── inputs: definisce i tipi di input (allegati, elementi, note, ecc.)
├── hooks: script hook JavaScript (filtrano gli input, costruiscono le richieste, applicano i risultati)
└── provider: specifica il tipo di backend richiesto
```

### Tipi di unità di input

| Tipo | Descrizione |
|------|-------------|
| `attachment` | File allegati di un elemento |
| `parent` | Elemento padre dell'elemento selezionato |
| `child` | Elemento figlio |
| `selection` | Elemento selezionato direttamente |
| `note` | Elemento nota |
| `generated-note` | Nota generata da un workflow |
| `digest-image-target` | Destinazione immagine per il riassunto |
| `workflow` | Ambito batch (nessuna selezione richiesta) |

### Sistema di hook

I Workflow possono eseguire script JavaScript personalizzati in varie fasi dell'esecuzione:

- **validateSelection**: Filtrare e convalidare gli input in modo dichiarativo prima dell'esecuzione degli hook JavaScript
- **preflight**: Ispezionare l'unità di input risolta, allegare il contesto di esecuzione, saltare, cortocircuitare su `applyResult` o espandere un input in più unità di richiesta
- **buildRequest**: Costruire il contenuto della richiesta inviata al backend
- **normalizeSettings**: Normalizzare le impostazioni dell'utente
- **applyResult**: Applicare i risultati restituiti dal backend a Zotero

## Quattro backend di esecuzione

I Workflow possono essere eseguiti tramite quattro tipi di backend:

| Backend | Tipo di richiesta | Caso d'uso |
|---------|------------------|------------|
| **Skill-Runner** | `skillrunner.job.v1` / `skillrunner.sequence.v1` | Esecuzione generica di skill, supporta la modalità interattiva |
| **ACP** | `acp.prompt.v1` / `acp.skill.run.v1` / `skillrunner.sequence.v1` | Esecuzione di conversazioni o skill tramite backend ACP |
| **Generic HTTP** | `generic-http.request.v1` / `generic-http.steps.v1` | Chiamate API HTTP |
| **Pass-through** | `pass-through.run.v1` | Operazioni puramente locali, nessun backend remoto necessario |

Nelle impostazioni di esecuzione scegli il backend Skill-Runner o ACP, il modello e la modalità prima di avviare il workflow.

## Pacchetto ufficiale dei Workflow

I Workflow ufficiali sono pubblicati e installati come **pacchetti standalone**, disaccoppiati dal plugin stesso. Metodi di installazione:

- Menu contestuale → **Zotero Agents** → **📦 Installa pacchetto ufficiale dei Workflow**
- Fai clic su **Installa pacchetto ufficiale dei Workflow** nelle Preferenze

I pacchetti ufficiali supportano tre canali di aggiornamento: stabile / beta / dev. Il plugin verifica automaticamente la presenza di aggiornamenti all'avvio.

## Workflow ufficiali

Il plugin include una serie di workflow ufficiali, raggruppati per funzione:

### 📚 Strumenti per l'analisi della letteratura

| Workflow | Scopo | Input | Backend | Docs |
|----------|-------|-------|---------|------|
| **Analisi della letteratura** ⭐ | Dal PDF o dal Markdown si ottengono il riassunto, la bibliografia, l’analisi delle citazioni e la valutazione dell’articolo. Può avviare anche la normalizzazione dei tag. | Allegato | Skill-Runner / ACP | [Dettagli](#doc/workflows%2Fliterature-analysis) |
| **Literature Metadata Curator** | Interrogare, correggere e completare i metadati bibliografici di un elemento Zotero | Elemento padre | Skill-Runner | [Dettagli](#doc/workflows%2Fliterature-metadata-curator) |
| **Literature Translator** | Tradurre letteratura accademica con gestione del glossario e controlli di qualità | Allegato | Skill-Runner | [Dettagli](#doc/workflows%2Fliterature-translator) |
| **Spiegatore interattivo della letteratura** | Domande e risposte sull’articolo con citazioni e indicazioni di incertezza da verificare. | Allegato | Skill-Runner / ACP | [Dettagli](#doc/workflows%2Fliterature-explainer) |
| **Lettura approfondita** | Genera una vista HTML strutturata di lettura approfondita con supporto per la traduzione | Allegato | ACP | [Dettagli](#doc/workflows%2Fliterature-deep-reading) |
| **Ricerca e acquisizione della letteratura** | Lascia che l'Agent cerchi letteratura accademica e la acquisisca direttamente in Zotero | workflow | ACP | [Dettagli](#doc/workflows%2Fliterature-search-ingest) |
| **Collection Collector** | Selezionare letteratura esistente dalla libreria per una raccolta in base a un ambito dichiarato | workflow | ACP | [Dettagli](#doc/workflows%2Fcollection-collector) |
| **Export/Import Literature Bundle** | Esportare/importare bundle ZIP portabili di elementi Zotero con metadati, allegati e note | Elemento padre / workflow | Pass-through | [Dettagli](#doc/workflows%2Fexport-import-literature-bundle) |
| **Export Research Bundle** | Assemblare automaticamente un bundle di ricerca di sola lettura per un progetto dalla libreria e dal contesto Synthesis | workflow | Skill-Runner | [Dettagli](#doc/workflows%2Fexport-research-bundle) |
| **Tag Auditor** | Scansionare tutti gli elementi della libreria rispetto al vocabolario di tag controllato e segnalare la conformità | workflow | Pass-through | [Dettagli](#doc/workflows%2Ftag-auditor) |
| **Bootstrapper dei tag** | Crea in modo interattivo un vocabolario controllato di tag per un dominio di ricerca | workflow | Skill-Runner | [Dettagli](#doc/workflows%2Ftag-bootstrapper) |
| **Regolatore dei tag** | Normalizza i tag in base a un vocabolario controllato e inferisce nuovi tag | Elemento padre | Skill-Runner | [Dettagli](#doc/workflows%2Ftag-regulator) |
| **Esporta/Importa note** | Esporta o importa note di analisi con supporto per la modifica e la reimportazione | Elemento padre | Pass-through | [Dettagli](#doc/workflows%2Fexport-import-notes) |
| **Add Digest Representative Image** | Aggiungere un'immagine rappresentativa a un riassunto della letteratura | Elemento padre | ACP | — |

### 🛠️ Utilità

| Workflow | Scopo | Input | Backend | Docs |
|----------|-------|-------|---------|------|
| **Analisi PDF MinerU** | Chiama il servizio MinerU per analizzare il PDF in Markdown | Allegato | Generic HTTP | [Dettagli](#doc/workflows%2Fmineru) |
| **Sintesi dell'argomento** | Pipeline in tre passaggi per creare analisi e rapporti di sintesi dell'argomento | workflow | ACP | [Dettagli](#doc/workflows%2Ftopic-synthesis) |
| **Strutturazione della letteratura per il manoscritto** | Genera bozze LaTeX per Introduzione / Lavori correlati | workflow | ACP | [Dettagli](#doc/workflows%2Fmanuscript-literature-framing) |

### 🔧 Strumenti di debug

| Workflow | Scopo | Backend | Docs |
|----------|-------|---------|------|
| **Debug Probe** | Test di sviluppo e diagnostica del sistema di Workflow | Skill-Runner | [Dettagli](#doc/workflows%2Fdebug-probe) |

## Passi successivi

- [Invocazione e configurazione dei Workflow](#doc/workflows%2Finvocation)
- [Configurazione dei backend](#doc/backends%2Findex) — Istruzioni dettagliate per la configurazione dei backend
