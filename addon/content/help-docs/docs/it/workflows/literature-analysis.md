# Analisi della letteratura

## Scopo

Dal PDF o dal Markdown si ottengono il riassunto, la bibliografia, l’analisi delle citazioni e la valutazione dell’articolo.

**L'Analisi della letteratura è la pietra angolare della gestione della letteratura con agenti** — ogni articolo acquisito dovrebbe essere elaborato tramite questo Workflow. Stabilisce una base di conoscenza strutturata per ogni articolo e tutte le funzionalità avanzate come i grafi delle citazioni e la Sintesi degli argomenti dipendono dagli output di questo Workflow.

Nelle impostazioni di esecuzione scegli il backend Skill-Runner o ACP, il modello e la modalità prima di avviare il workflow.

:::tip Migliori pratiche
- **Estrai prima il Markdown**: Prima di eseguire l'Analisi della letteratura, si consiglia di usare [MinerU](#doc/workflows%2Fmineru) per convertire prima il PDF in Markdown. Il Markdown originale migliora significativamente la comprensione della struttura dell'articolo da parte dell'AI.
- **Inizializza prima il vocabolario dei tag**: Si consiglia di eseguire il [Bootstrapper dei tag](#doc/workflows%2Ftag-bootstrapper) per inizializzare un vocabolario controllato di tag prima della tua prima Analisi della letteratura. Questo permette alla regolazione automatica dei tag nella pipeline di analisi di raggiungere la massima efficacia.
:::

## Casi d'uso

- Ottenere rapidamente un riassunto dei contenuti chiave quando si legge un nuovo articolo
- Raccogliere l'elenco completo dei riferimenti di un articolo
- Analizzare il contesto delle citazioni e le intenzioni di citazione di un articolo

## Vincoli di input

| Tipo di vincolo | Descrizione |
|-----------------|-------------|
| Unità di input | Allegato |
| Tipi accettati | `text/markdown`, `text/x-markdown`, `text/plain`, `application/pdf` |
| Limite per elemento padre | Al massimo 1 allegato |

### Metodi di attivazione

- Selezionare direttamente un allegato PDF o Markdown
- Se selezioni insieme l’elemento padre e i suoi allegati, prevale il padre. I file sono ordinati per `createdAt` dal meno recente e, a parità di data, per nome. Il workflow sceglie il Markdown con lo stesso nome, esclusa l’estensione, del primo PDF. In sua assenza usa il primo Markdown disponibile e, se non ci sono Markdown, il primo PDF.

## Flusso di esecuzione

```
1. Costruisci la richiesta
   └── Invio della fonte al backend selezionato
       └── Invoca skill_id: "literature-analysis"

2. Elaborazione sul backend
   └── Analizza il contenuto del documento
       └── Risultati dell’analisi completa
           ├── digest.md          (Riassunto della letteratura)
           ├── references.json    (Elenco dei riferimenti)
           ├── citation_analysis.json (Analisi delle citazioni)
           └── literature_score.json (Valutazione dell’articolo)

3. Restituisci i risultati
   └── Scarica il bundle (zip)
       └── Contiene result.json e artifacts/
```

### Modalità di esecuzione

Completamente automatico, non richiede intervento dell'utente. Basta inviare e attendere il completamento.

Se i quattro risultati sono disponibili e il punteggio è valido, il workflow salta l’articolo. Se manca solo il punteggio o il suo valore non è valido, ricalcola solo quello, senza modificare le altre tre note né avviare Tag Regulator. Se manca il riassunto, la bibliografia o l’analisi delle citazioni, esegue l’analisi completa.

### Configurazione dell'esecuzione

- `execution.mode`: `auto` — Esecuzione automatica, non richiede intervento dell'utente
- `skillrunner_mode`: `auto` — Modalità non interattiva

## Durata stimata

| Scenario | Tempo stimato |
|----------|--------------|
| Formato dei riferimenti standard | 6-10 minuti |
| Formato dei riferimenti non standard | 12-18 minuti |

La durata dipende principalmente dal fatto che il formato dei riferimenti sia standard — più il formato è standardizzato (es. citazioni da ScienceDirect, IEEE e altre riviste principali), più rapida sarà l'analisi dell'AI. La lunghezza dell'articolo ha un impatto relativamente minore.

## Output

Un’analisi completa crea o aggiorna quattro note sotto l’elemento padre.

### 1. Nota del riassunto

- Tipo: `data-zs-note-kind="digest"`
- Contenuto: Riassunto della letteratura renderizzato in HTML che copre il contesto della ricerca, i metodi, i risultati e le conclusioni

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/workflows/literature-analysis_digest.webp" alt="Nota del riassunto dell&#39;Analisi della letteratura" title="Nota del riassunto dell&#39;Analisi della letteratura" loading="lazy" /><figcaption>Nota del riassunto dell&#39;Analisi della letteratura</figcaption></figure>

:::info Informazioni sul contenuto della nota
Il contenuto visualizzato nella nota è **renderizzato** dai dati del backend. Modificare direttamente il contenuto della nota in Zotero **non** cambierà i dati effettivi del backend. Per modificare i risultati dell'analisi, usa la funzionalità [Esporta/Importa note](#doc/workflows%2Fexport-import-notes) per esportare, modificare e poi reimportare.
:::

### 2. Nota dei riferimenti

- Tipo: `data-zs-note-kind="references"`
- Contenuto: Tabella HTML dei riferimenti (#, Anno, Titolo, Autori, Fonte, Localizzatore)

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/workflows/literature-analysis_references.webp" alt="Nota dei riferimenti dell&#39;Analisi della letteratura" title="Nota dei riferimenti dell&#39;Analisi della letteratura" loading="lazy" /><figcaption>Nota dei riferimenti dell&#39;Analisi della letteratura</figcaption></figure>

### 3. Nota dell'analisi delle citazioni

- Tipo: `data-zs-note-kind="citation-analysis"`
- Contenuto: Rapporto di analisi delle citazioni che include il contesto delle citazioni e la classificazione delle intenzioni di citazione

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/workflows/literature-analysis_citation-analysis.webp" alt="Nota dell&#39;analisi delle citazioni dell&#39;Analisi della letteratura" title="Nota dell&#39;analisi delle citazioni dell&#39;Analisi della letteratura" loading="lazy" /><figcaption>Nota dell&#39;analisi delle citazioni dell&#39;Analisi della letteratura</figcaption></figure>

### 4. Valutazione dell’articolo

`data-zs-note-kind="literature-score"`

La nota riporta il punteggio totale, il voto su cinque stelle, la confidenza, il punteggio corretto per la confidenza e il dettaglio per criterio. Può includere un grafico radar se sono supportate le immagini.

## Parametri

| Parametro | Tipo | Descrizione | Predefinito |
|-----------|------|-------------|-------------|
| `language` | string | Lingua di output | `zh-CN` |
| `auto_tag_regulator` | boolean | Se attivare automaticamente il [Regolatore dei tag](#doc/workflows%2Ftag-regulator) a cascata dopo l'analisi della letteratura. **Si consiglia di abilitarlo** | `true` |
| `auto_tag_infer_tag` | boolean | Quando si attiva la regolazione dei tag a cascata, se lasciare che l'AI inferisca nuovi tag (visibile solo quando `auto_tag_regulator` è abilitato) | `true` |

Valori disponibili per `language`: `zh-CN`, `en-US`, `ja-JP`, `ko-KR`, `de-DE`, `fr-FR`, `es-ES`, `ru-RU`. È supportato anche l'inserimento personalizzato.

## Raccomandazioni sul modello

🔴 Si raccomandano modelli con **forte comprensione del testo**. Se il backend supporta la delega di sotto-agent (es. Claude Code, Codex), il riassunto, i riferimenti e l'analisi delle citazioni possono essere elaborati in parallelo, riducendo significativamente il tempo totale.

## Dipendenze

- Sul backend scelto deve essere disponibile la skill `literature-analysis`

## Workflow correlati

- [Bootstrapper dei tag](#doc/workflows%2Ftag-bootstrapper) — Inizializza un vocabolario controllato di tag prima della tua prima analisi
- [MinerU](#doc/workflows%2Fmineru) — Converti prima il PDF in Markdown per la miglior qualità di analisi
- [Spiegatore interattivo della letteratura](#doc/workflows%2Fliterature-explainer) — Dialogo con l'AI per una comprensione approfondita della letteratura
- [Esporta/Importa note](#doc/workflows%2Fexport-import-notes) — Esporta gli artifact di analisi per la modifica o la migrazione tra istanze di Zotero
- [Regolatore dei tag](#doc/workflows%2Ftag-regulator) — Esegui la regolazione dei tag in modo indipendente (l'Analisi della letteratura può attivarla automaticamente a cascata)
