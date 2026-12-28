# Primi Passi

## 1. Installa i Pacchetti di Workflow Ufficiali

Il plugin stesso non contiene logica di business. Dopo aver installato il plugin, devi prima installare il pacchetto ufficiale di contenuti per i flussi di lavoro:

1. Fai clic destro su qualsiasi elemento Zotero → **Zotero Agents** → **📦 Installa Pacchetti di Workflow Ufficiali**
2. Attendi il completamento del download e dell'installazione
3. Dopo l'installazione riuscita, tutti i workflow ufficiali saranno visibili nella Dashboard

Puoi anche installare o aggiornare i pacchetti ufficiali in qualsiasi momento da **Zotero → Impostazioni → Zotero Agents**.

I pacchetti ufficiali di contenuti sono distribuiti in modo indipendente sui canali `stable` / `beta` / `dev` e il plugin controlla gli aggiornamenti all'avvio.

## 2. Configura un Backend

### Agente integrato (consigliato)

Non servono una CLI di agenti locale né un servizio backend separato. L’agente integrato si collega direttamente ai servizi di modelli in Zotero, usando il piano ChatGPT o una chiave API.

1. Apri **Zotero → Impostazioni → Zotero Agents** e fai clic su **Apri impostazioni dell’agente integrato** (oppure **Strumenti → Gestore backend → Built-in Agent**)
2. In **Per iniziare**, scegli **Usa un piano ChatGPT** e completa l’accesso nel browser e la conferma del piano, oppure scegli **Usa una chiave API di un servizio di modelli**, seleziona il servizio e salva la chiave API
3. Aggiungi un modello se necessario, scegli il modello predefinito per conversazioni e Skill Run, quindi chiudi la finestra delle impostazioni

L’utilizzo del piano ChatGPT e gli addebiti del fornitore del modello si applicano a conversazioni, flussi di lavoro e test di connessione.

I backend esterni restano disponibili nel Gestore backend:

### Backend ACP

Scegli ACP se usi già un agente compatibile. Prima di aggiungerlo nel gestore dei backend, verifica i requisiti di installazione e accesso della preimpostazione.

1. Apri **Strumenti → [Gestione Backend](#doc/backends%2Fbackend-manager)**
2. Passa alla scheda **ACP**
3. Seleziona il tuo strumento agent dal menu a tendina **Aggiungi da Preimpostazione** (Codex / OpenCode / Claude Code, ecc.)
4. Il preset compila automaticamente il comando; clicca su **Salva** nell'angolo in basso a destra

**Prima volta che usi uno strumento agent?** Fai riferimento alla documentazione ufficiale dello strumento rispettivo per l'installazione:

| Agent | Guida all'Installazione |
|-------|-------------------|
| **OpenCode** | [Documentazione opencode.ai](https://opencode.ai/docs) |
| **Codex** | [Documentazione OpenAI Codex](https://platform.openai.com/docs) |
| **Claude Code** | [Documentazione Anthropic](https://docs.anthropic.com/en/docs/claude-code) |
| **Gemini CLI** | [Documentazione Google](https://github.com/google-gemini/gemini-cli) |
| **Qwen Code** | [Documentazione Alibaba Cloud](https://help.aliyun.com/zh/model-studio/qwen-code) |

→ Vedi [Configurazione Backend ACP](#doc/backends%2Facp) per i dettagli

### Backend MinerU (per il Parsing di PDF)

Il workflow MinerU può convertire PDF in Markdown, rendendolo il passo di pre-elaborazione ideale per tutta la successiva analisi della letteratura. La configurazione è semplice:

1. Visita [mineru.net](https://mineru.net) per registrare un account e ottenere un Token API da **API → Gestione API**
2. Apri **Strumenti → [Gestione Backend](#doc/backends%2Fbackend-manager)**
3. Nella scheda **Generic HTTP**, fai clic su **Aggiungi profilo Generic HTTP da preset** e scegli `MinerU Official`.
4. Inserisci il token API. Mantieni l’autenticazione `bearer` e il timeout di `600000` ms.
5. Clicca su **Salva** nell'angolo in basso a destra

→ Vedi [Guida all'Uso di MinerU](#doc/workflows%2Fmineru) per i dettagli

### Alternativa: Skill-Runner Distribuito con Docker

Se hai bisogno di esecuzione persistente in background o condivisione in LAN, puoi [distribuire Skill-Runner con Docker](#doc/backends%2Fskill-runner#recommended-docker-persistent-deployment). Dopo la distribuzione, aggiungi un'istanza backend nella scheda SkillRunner.

> Per istruzioni operative dettagliate, vedi [Gestione Backend](#doc/backends%2Fbackend-manager).

## 3. Prima conversazione e flusso di lavoro

### Inizia la prima conversazione

Apri la barra laterale dalla barra degli strumenti o **Strumenti → Apri barra laterale**. In **Conversazioni**, seleziona **Zotero Agent**, scegli un modello predefinito nella barra degli strumenti se necessario, seleziona un elemento e fai una domanda. Se non è configurato un modello utilizzabile, fai clic su **Configura** per aprire le impostazioni dell’agente integrato.

### Esegui il primo flusso di lavoro

Fai clic destro su un articolo (o sul suo allegato `.md`) → **Zotero Agents → Analisi della letteratura**. Prima dell’invio, controlla backend e modello nelle impostazioni di esecuzione. Se non è stato scelto esplicitamente un backend, i flussi di lavoro compatibili con l’agente integrato lo preferiscono quando è disponibile un modello utilizzabile; i backend esterni salvati o scelti esplicitamente restano disponibili. In assenza di un modello utilizzabile, apri le impostazioni dal flusso di lavoro e torna senza perdere la bozza. Un’analisi completa crea o aggiorna quattro note: **Digest**, **Riferimenti**, **Analisi delle citazioni** e **Punteggio della letteratura**.

## 4. Workflow Completo

Di seguito è riportato un workflow completo end-to-end. Si consiglia di provare ogni passo in ordine. Per prima cosa, seleziona un articolo con un allegato PDF dalla tua biblioteca.

### Passo 1: PDF → Markdown (MinerU)

Fai clic destro su questo articolo (o direttamente sul suo allegato PDF) e seleziona **Zotero Agents → MinerU**. Dopo una breve attesa, verrà generato un file `.md` del contenuto dell'articolo nella stessa directory del PDF.

Per la prima prova seleziona il profilo MinerU ed elabora un solo PDF. Apri l’allegato Markdown e verifica che contenga il testo dell’articolo prima di elaborare un gruppo di documenti.

### Passo 2: Prova il Lettore Markdown Integrato

Trova il nuovo file `.md` generato nell'elenco degli allegati di Zotero e **doppio clic per aprirlo nel lettore integrato** — con navigazione della struttura, ricerca, rendering di formule matematiche ed evidenziazione della sintassi del codice. Se preferisci non utilizzare il lettore integrato, puoi disabilitarlo nelle Preferenze e ripristinare l'apritore predefinito di sistema.

→ Vedi [Lettore Markdown Integrato](#doc/markdown-reader) per i dettagli

### Passo 3: Esegui l'Analisi della Letteratura

Nelle impostazioni di esecuzione scegli il backend Agente integrato, ACP o Skill-Runner, il modello e la modalità prima di avviare il workflow.

Fai clic destro su questo articolo (o direttamente sull'allegato `.md`) e seleziona **Zotero Agents → Analisi Letteratura**. Un’analisi completa crea o aggiorna quattro note sotto l’elemento padre.

| Nota | Contenuto |
|------|---------|
| **Riassunto** | Riassunto dell'articolo — background di ricerca, metodi, risultati e conclusioni |
| **Riferimenti** | Riferimenti strutturati — un elenco di citazioni tabellare |
| **Analisi delle Citazioni** | Rapporto di analisi delle citazioni — contesto delle citazioni e classificazione dell'intento di citazione |
| **Valutazione dell’articolo** | Punteggio totale, livello di confidenza e valutazione per criterio. |

Se i quattro risultati sono disponibili e il punteggio è valido, il workflow salta l’articolo. Se manca solo il punteggio o il suo valore non è valido, ricalcola solo quello, senza modificare le altre tre note né avviare Tag Regulator. Se manca il riassunto, la bibliografia o l’analisi delle citazioni, esegue l’analisi completa.

→ Vedi [Analisi della Letteratura](#doc/workflows%2Fliterature-analysis) per i dettagli

### Passo 4: Explainer Interattivo della Letteratura

Se hai domande su questo articolo, fai clic destro e seleziona **Zotero Agents → Explainer Letteratura**. Le risposte vengono confrontate con le fonti. Controlla i passaggi citati e le incertezze segnalate prima di usare una conclusione. Nella barra laterale puoi chiedere una nota di studio prima di concludere la conversazione.

→ Vedi [Explainer Letteratura](#doc/workflows%2Fliterature-explainer) per i dettagli

### Passo 5: Lettura Approfondita

Quando hai bisogno di leggere in modo sistematico e approfondito un articolo importante, fai clic destro e seleziona **Zotero Agents → Lettura Approfondita**. L'agent produrrà un documento HTML standalone curato — inclusa analisi delle sezioni, concetti chiave, riferimenti e traduzioni bilingue. Arricchito con le informazioni della tua biblioteca (se disponibili), questo documento porterà anche il contesto di ricerca più ampio, i concetti correlati e le domande chiave.

→ Vedi [Lettura Approfondita](#doc/workflows%2Fliterature-deep-reading) per i dettagli

### Passo 6: Sintesi Tematica — Dai Singoli Articoli alla Visione d'Insieme

Una volta che la tua biblioteca ha raggiunto una certa dimensione e gli articoli pertinenti hanno subito l'analisi della letteratura e la normalizzazione dei tag, puoi creare una Sintesi Tematica.

Avvia **Crea Sintesi Tematica** dalla Dashboard e descrivi la domanda di ricerca. Consulta i riferimenti del rapporto per verificare quali articoli sostengono ogni conclusione e dove la tua biblioteca presenta lacune.

→ Vedi [Sintesi Tematica](#doc/workflows%2Ftopic-synthesis) per i dettagli

## Prossimi Passi

- **Elaborazione Batch**: Esegui [Analisi della Letteratura](#doc/workflows%2Fliterature-analysis) sugli articoli nella tua biblioteca in blocco per costruire le fondamenta per la Sintesi
- **Sistema di Tag**: Usa [Tag Bootstrapper](#doc/workflows%2Ftag-bootstrapper) per creare un vocabolario controllato e standardizzare i tuoi metadati
- **Esplorazione del Grafo**: Visualizza la tua rete di citazioni nel [Synthesis Workbench](#doc/synthesis%2Findex)
- **Sviluppo Personalizzato**: Fai riferimento a [Workflow Personalizzati](#doc/workflows%2Fcustom%2Findex) per creare i tuoi workflow
- **Segnala Problemi**: Segnala problemi su [GitHub](https://github.com/leike0813/zotero-agents/issues) o [Gitee](https://gitee.com/leike0813/zotero-agents/issues)
