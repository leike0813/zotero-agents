<!-- hero banner -->
<p align="center">
  <img src="assets/poster.png" alt="Zotero Agents" width="600" />
</p>

<p align="center">
  <img src="addon/content/icons/icon_full.png" alt="Zotero Agents" width="96" />
</p>

<h1 align="center">Zotero Agents</h1>

<p align="center">
  <a href="https://github.com/leike0813/zotero-agents/releases"><img src="https://img.shields.io/github/v/release/leike0813/zotero-agents?style=flat-square" alt="Rilascio GitHub" /></a>
  <img src="https://img.shields.io/badge/Zotero-7|9|10-CC2936?style=flat-square&logo=zotero&logoColor=white" alt="Zotero 7/9/10" />
  <a href="https://github.com/leike0813/zotero-agents/blob/main/LICENSE"><img src="https://img.shields.io/github/license/leike0813/zotero-agents?style=flat-square" alt="AGPL-3.0" /></a>
  <img src="https://img.shields.io/badge/TypeScript-5.x-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Rust-Native_Sidecar_%26_CLI-DEA584?style=flat-square&logo=rust&logoColor=black" alt="Rust" />
</p>

<p align="center">
  <a href="README.md">English</a> ·
  <a href="README-zhCN.md">简体中文</a> ·
  <a href="README-zhTW.md">繁體中文</a> ·
  <a href="README-jaJP.md">日本語</a> ·
  <a href="README-frFR.md">Français</a> ·
  <a href="README-de.md">Deutsch</a> ·
  <a href="README-esES.md">Español</a> ·
  <a href="README-ptBR.md">Português</a> ·
  <a href="README-koKR.md">한국어</a> ·
  <strong>Italiano</strong> ·
  <a href="README-ruRU.md">Русский</a> ·
  <a href="https://leike0813.github.io/zotero-agents/">Documentazione</a> ·
  <a href="https://github.com/leike0813/zotero-agents">GitHub</a> ·
  <a href="https://gitee.com/leike0813/zotero-agents">Gitee</a>
</p>

> **Cronologia del repository:** Zotero Agents in precedenza si chiamava **Zotero Skills**. Il vecchio repository resta su https://github.com/leike0813/Zotero-Skills per le versioni storiche e i registri di migrazione.

---

<p align="center">
  <strong>La tua libreria Zotero, potenziata dagli AI Agent.</strong><br/>
  <sub>Trasforma la ricerca, la lettura, la cura, la sintesi e la preparazione alla scrittura in conoscenza di ricerca verificabile e riutilizzabile.</sub>
</p>

<p align="center">
  <a href="https://leike0813.github.io/zotero-agents/getting-started">
    <img src="https://img.shields.io/badge/Avvio_rapido-4_passaggi-2ea44f?style=for-the-badge" alt="Avvio rapido" />
  </a>
  &nbsp;
  <a href="https://github.com/leike0813/zotero-agents/releases">
    <img src="https://img.shields.io/badge/Scarica-Ultima_release-0366d6?style=for-the-badge" alt="Scarica" />
  </a>
</p>

---

Zotero Agents porta gli AI Agent direttamente dentro Zotero come banco di lavoro completo per la ricerca. Gli articoli smettono di essere PDF isolati: ogni sessione di lettura, corrispondenza di citazioni, decisione sui tag e revisione di argomenti si accumula nella tua libreria come evidenza strutturata e ispezionabile.

Sei tu a mantenere il controllo del giudizio di ricerca, mentre gli Agent si occupano del lavoro pesante. Esegui **Analisi della letteratura** per generare in un'unica passata un digest strutturato, una tabella dei riferimenti, un'analisi delle citazioni e un punteggio dell'articolo; usa **Ricerca e acquisizione della letteratura** per scoprire, filtrare e aggiungere articoli candidati dopo la tua approvazione; normalizza i tag e ripara i metadati bibliografici in base alle regole della libreria; apri **Lettura approfondita** per viste interattive di lettura ravvicinata in HTML; ed esegui **Pianificatore di argomenti** più **Sintesi di argomento** per mappare lavori fondamentali, metodi concorrenti e lacune aperte in rapporti strutturati e diapositive.

Quattro sottosistemi alimentano il plugin:

| 🔧 | 💬 | 🔬 | 🔌 |
|:--:|:--:|:--:|:--:|
| **Flussi di lavoro estensibili** | **Barra laterale Assistant e spazio di lavoro** | **Synthesis Workbench** | **Ecosistema Host Bridge** |
| Pacchetti di flussi di lavoro disaccoppiati, installati in modo indipendente dalla shell del plugin, con supporto per agente integrato, ACP, Skill-Runner, HTTP e passaggi locali | Chatta con gli Agent tramite agente integrato o ACP sul contesto live della libreria, monitora le esecuzioni delle skill, cambia modello all'interno dei gruppi e approva le azioni di scrittura | Sidecar nativo basato su Rust per grafi delle citazioni, riferimenti canonici, concetti, tag, rapporti e diapositive degli argomenti e ricerca vettoriale opzionale | CLI `zotero-bridge`, server MCP, skill Library Agent incluse e profilo Hermes Librarian per l'automazione esterna |

---

## Navigazione rapida

| Voglio... | Inizia qui |
| --- | --- |
| Installare ed eseguire il mio primo flusso di lavoro | → [Avvio rapido in 4 passaggi](#avvio-rapido-in-4-passaggi) |
| Elaborare articoli (digest, punteggi, traduzione, lettura approfondita) | → [Flussi di lavoro principali](#flussi-di-lavoro-principali) · [Catalogo completo dei flussi di lavoro ufficiali](#catalogo-completo-dei-flussi-di-lavoro-ufficiali) |
| Costruire grafi delle citazioni, concetti, ricerca vettoriale e revisioni di argomenti | → [Synthesis Workbench](#synthesis-workbench) |
| Chattare con gli Agent sulla mia libreria dentro Zotero | → [Spazio di lavoro Assistant e barra laterale](#spazio-di-lavoro-assistant-e-barra-laterale) |
| Collegare agenti esterni (CLI, MCP, Library Agent, Hermes) | → [Host Bridge, MCP e agenti esterni](#host-bridge-mcp-e-agenti-esterni) |
| Confrontare motori degli Agent e costi dei token | → [Motori AI e costi](#motori-ai-e-costi) |
| Capire l'architettura o contribuire | → [Panoramica dell'architettura](#panoramica-dellarchitettura) · [Documentazione per sviluppatori](#documentazione-per-sviluppatori) |
| Leggere il manuale utente completo (9 lingue) | → [Sito di documentazione](https://leike0813.github.io/zotero-agents/) |

---

## Installazione e requisiti di sistema

### Requisiti di sistema

- [Zotero 7, 9 o 10](https://www.zotero.org/download/) (`≥ 7.0`)
- **Agente integrato (consigliato)**: usa un piano ChatGPT o una chiave API di un servizio di modelli direttamente in Zotero; non servono CLI di agenti locali né un servizio backend separato
- **Backend ACP (facoltativo)**: qualsiasi CLI di Agent compatibile con ACP installata localmente, oppure Node.js/npm per i preset avviati con `npx`
- **Backend Skill-Runner (facoltativo)**: un'istanza [Skill-Runner](https://github.com/leike0813/Skill-Runner) in esecuzione (Docker consigliato)
- **Analisi PDF con MinerU (facoltativa)**: un token API [MinerU](https://mineru.net) (oppure un endpoint HTTP compatibile self-hosted)

> **Supporto delle versioni di Zotero:** il manifest di produzione è indirizzato a Zotero dalla 7 alla 10. I gate automatici su host reale verificano release rappresentative bloccate — **7.0.32**, **9.0.6** e **10.0.1** — su Windows x64 e Linux x64. Su macOS Intel e Apple Silicon vengono eseguiti smoke test con XPI formale su Zotero 10 come evidenza non bloccante. I gate sulle versioni rappresentative verificano esattamente quelle build, non ogni patch release storica.
>
> Il manifest di sviluppo ammette Zotero 11. La verifica su 11.0.1 è ancora in sospeso. Il plugin pubblicato e i flussi ufficiali richiedono ancora Zotero 10 o precedente.

### Tipi di backend

| Tipo di backend | Consiglio | Caso d'uso | Configurazione |
| --- | --- | --- | --- |
| **Agente integrato** | 🥇 Prima scelta | Collega un piano ChatGPT o una chiave API in Zotero e usalo per chat e flussi di lavoro compatibili senza installare una CLI locale | Impostazioni → Zotero Agents → **Apri impostazioni dell’agente integrato** (oppure Gestore backend → Built-in Agent) |
| **ACP** | Opzione esterna | Connessione diretta alle CLI di Agent locali tramite **38 preset integrati** (OpenCode, Codex, Claude Code, Gemini CLI, Hermes, Qwen Code, Copilot, Kilo, Cursor, ecc.), con cache gestita `npx` opzionale e ambienti isolati | Gestore backend → ACP → **Aggiungi da preset** |
| **Skill-Runner (Docker)** | Opzione esterna persistente | Servizio in background persistente, disaccoppiato dal ciclo di vita di Zotero; supporta la condivisione in LAN | Distribuisci con Docker Compose, poi aggiungi l'URL base nel Gestore backend |
| **Skill-Runner (locale con un clic)** | Alternativa locale | Si avvia e si arresta con Zotero; chiudendo Zotero i job in esecuzione vengono terminati | Distribuzione con un clic nelle Impostazioni |

> L’agente integrato usa il tuo piano ChatGPT o la chiave API del servizio; si applicano le condizioni del fornitore. Due tipi di backend aggiuntivi richiedono una configurazione minima o nulla: **HTTP generico** (usato dai flussi di lavoro con API HTTP come **MinerU**, con un preset integrato `MinerU Official`) e **Pass-Through** (operazioni puramente locali come esportazione/importazione delle note, trasferimento dei bundle e verifica dei tag).

---

## Avvio rapido in 4 passaggi

### 1️⃣ Installare il plugin

Scarica il file `.xpi` da [Releases](https://github.com/leike0813/zotero-agents/releases) → Zotero `Strumenti` → `Componenti aggiuntivi` → ⚙️ → `Installa componente aggiuntivo da file…` → riavvia Zotero.

### 2️⃣ Installare i pacchetti ufficiali dei flussi di lavoro

Il plugin viene distribuito come shell di esecuzione, senza logica di business codificata. Installa subito il pacchetto ufficiale di contenuti dopo la configurazione:

- Clic destro su qualsiasi elemento in Zotero → `Zotero Agents` → **Installa pacchetto ufficiale dei flussi di lavoro**
- Oppure installa/aggiorna in qualsiasi momento da `Zotero → Impostazioni → Zotero Agents`

I pacchetti ufficiali sono distribuiti in modo indipendente su tre canali di rilascio (`stable` / `beta` / `dev`) e il plugin controlla automaticamente gli aggiornamenti dei pacchetti all'avvio.

### 3️⃣ Configurare un backend

**Opzione A — Agente integrato (consigliato)**

Apri `Zotero → Impostazioni → Zotero Agents` → **Apri impostazioni dell’agente integrato** (oppure `Strumenti → Gestore backend → Built-in Agent`). Scegli **Usa un piano ChatGPT** e completa l’accesso nel browser e la conferma del piano, oppure scegli **Usa una chiave API di un servizio di modelli**, seleziona il servizio e salva la chiave API. Aggiungi un modello se necessario, scegli il modello predefinito per conversazioni e Skill Run, quindi chiudi le impostazioni. Non è necessario installare una CLI locale.

**Opzione B — Collegare un Agent ACP esterno**

Apri `Strumenti` → `Gestore backend` → scheda **ACP** → **Aggiungi da preset** → scegli il tuo Agent (per esempio OpenCode, Codex, Claude Code, Gemini CLI o Kilo Code) → attiva `Use npx` o `Isolated environment` se lo desideri → **Salva**.

**Opzione C — Configurare MinerU per PDF → Markdown (facoltativo, consigliato)**

Registrati su [mineru.net](https://mineru.net) per ottenere un token API → `Strumenti` → `Gestore backend` → scheda **HTTP generico** → **Aggiungi profilo Generic HTTP da preset** → seleziona `MinerU Official` → incolla il token → **Salva**.

**Opzione D — Skill-Runner con Docker (per un'esecuzione persistente in background)**

Segui la [guida alla distribuzione persistente con Docker](https://leike0813.github.io/zotero-agents/backends/skill-runner#recommended-docker-persistent-deployment), poi aggiungi l'URL base dell'istanza nella scheda **SkillRunner** del Gestore backend.

### 4️⃣ Inizia la prima conversazione e il primo flusso di lavoro

Apri la barra laterale dalla barra degli strumenti o `Strumenti → Apri barra laterale`, resta in **Conversazioni** e chiedi a **Zotero Agent** informazioni sull’elemento corrente o sulla libreria. Se non è configurato un modello utilizzabile, fai clic su **Configura** per aprire le impostazioni dell’agente integrato.

Poi fai clic destro su un articolo (o sul suo allegato Markdown) → `Zotero Agents` → **Analisi della letteratura**. Prima dell’invio, controlla backend e modello nelle impostazioni di esecuzione. Se non è stato scelto esplicitamente un backend, i flussi di lavoro compatibili con l’agente integrato lo preferiscono quando è disponibile un modello utilizzabile; i backend esterni salvati o scelti esplicitamente restano disponibili. In assenza di un modello utilizzabile, apri le impostazioni dal flusso di lavoro e torna senza perdere la bozza. Al termine compaiono quattro note strutturate sotto l’elemento: **Digest**, **Riferimenti**, **Analisi delle citazioni** e **Punteggio della letteratura**.

> Guida completa all'avvio: [Guida introduttiva](https://leike0813.github.io/zotero-agents/getting-started).

---

## Flussi di lavoro principali

Flussi di lavoro quotidiani, avviati dal menu contestuale di Zotero o dalla Dashboard:

| Flusso di lavoro | Cosa fa | Attivazione |
| --- | --- | --- |
| **Analisi della letteratura** ⭐ | Genera le note **Digest**, **Riferimenti**, **Analisi delle citazioni** e **Punteggio della letteratura**; può attivare in cascata il Regolatore di tag | Clic destro sull'articolo / `.md` → `Analisi della letteratura` |
| **Spiegatore della letteratura** | Domande e risposte multi-turno sull'articolo, basate su evidenze di origine, citazioni inline e indicatori espliciti di incertezza; su richiesta salva note di studio | Clic destro sull'articolo → `Spiegatore della letteratura` |
| **Lettura approfondita della letteratura** | Produce un documento HTML interattivo e autonomo di lettura ravvicinata, con analisi delle sezioni, concetti, citazioni e arricchimento opzionale dalla libreria | Clic destro sull'articolo → `Lettura approfondita` |
| **Traduzione della letteratura** | Traduce gli articoli accademici con controllo del glossario e gate di qualità, preservando la struttura | Clic destro sull'articolo → `Traduzione della letteratura` |
| **Cura metadati letteratura** | Verifica e ripara i metadati bibliografici usando identificatori ed evidenze da ricerche scientifiche | Clic destro sull'elemento → `Cura metadati letteratura` |
| **Ricerca e acquisizione della letteratura** | Cerca nelle fonti scientifiche, filtra i candidati con la tua revisione e acquisisce in Zotero gli articoli approvati | Dashboard → `Ricerca e acquisizione della letteratura` |
| **Inizializzatore di tag / Regolatore di tag / Verifica dei tag** | Costruisce un vocabolario controllato di tag, deduce/normalizza i tag di ogni elemento e verifica la conformità dei tag nell'intera libreria | Dashboard / Clic destro sull'elemento |
| **Pianificatore di argomenti e Sintesi di argomento** | Pianifica incrementalmente gli argomenti della libreria, esegue la pipeline di sintesi in 3 passaggi (Preparazione → Arricchimento centrale → Finalizzazione) e aggiorna gli argomenti quando gli articoli cambiano | Dashboard → `Pianificatore di argomenti` / `Crei una sintesi di argomento` o `Aggiorni la sintesi di argomento` |
| **Inquadramento della letteratura del manoscritto e pacchetto di ricerca** | Genera bozze LaTeX di Introduzione / Lavori correlati oppure esporta un pacchetto di ricerca portatile di rapporti, fonti ed evidenze | Dashboard → `Inquadramento della letteratura del manoscritto` / `Esporta pacchetto di ricerca` |
| **Analisi PDF con MinerU** | Converte gli allegati PDF in Markdown strutturato + immagini estratte | Clic destro sul PDF → `MinerU` |
| **Trasferimento di note e bundle bibliografici** | Esporta/importa note Markdown modificabili oppure sposta elementi padre completi, allegati, note e payload tra istanze Zotero tramite ZIP | Clic destro sugli elementi / menu Flusso di lavoro |

> **Informazioni sulle note generate:** le note di Analisi della letteratura sono renderizzate da payload strutturati memorizzati accanto all'elemento. Modificare direttamente l'HTML della nota non aggiorna il payload sottostante: usa **Esporti le note** → modifica il Markdown → **Importi le note** per mantenere entrambi sincronizzati.

<p align="center">
<table>
<tr>
<td width="33%" align="center"><img src="assets/literature-analysis_digest.png" alt="Nota Digest" width="100%" /><br/><sub>Digest — Abstract dell'articolo</sub></td>
<td width="33%" align="center"><img src="assets/literature-analysis_references.png" alt="Nota Riferimenti" width="100%" /><br/><sub>Riferimenti — Bibliografia</sub></td>
<td width="33%" align="center"><img src="assets/literature-analysis_citation-analysis.png" alt="Nota Analisi delle citazioni" width="100%" /><br/><sub>Analisi delle citazioni — Approfondimenti sulle citazioni</sub></td>
</tr>
</table>
</p>

---

## Flusso di ricerca consigliato

Per passare da PDF grezzi a una revisione strutturata, esegui i passaggi in ordine:

### 1. Definire il vocabolario controllato

Inizia con **Inizializzatore di tag**, così che le analisi successive mappino gli articoli su una tassonomia coerente:

```text
Dashboard → Inizializzatore di tag → Definisci interattivamente con l'Agent il vocabolario dei tag del tuo dominio
```

### 2. Acquisire, pulire e analizzare gli articoli

**Analisi della letteratura** costruisce gli artefatti strutturati che alimentano tutte le funzionalità di sintesi a valle:

```text
Aggiungi PDF (o scopri in batch con Ricerca e acquisizione della letteratura)
  → Clic destro sugli elementi → Cura metadati letteratura (pulizia opzionale dei metadati)
  → Clic destro sul PDF → MinerU (PDF → Markdown per la migliore qualità di estrazione)
  → Clic destro sull'articolo → Analisi della letteratura
     ├── Digest + Riferimenti + Analisi delle citazioni + Punteggio della letteratura
     └── Il Regolatore di tag viene eseguito automaticamente se abilitato
```

### 3. Risolvere le citazioni e costruire il grafo delle citazioni

Una volta analizzato un lotto di articoli:

```text
Synthesis Workbench → Indice
  → Aggiorna il sidecar dei riferimenti ed esegui la corrispondenza avanzata (deduplicazione delle citazioni)
  → Apri Revisione per approvare o rifiutare le corrispondenze incerte, poi applica le decisioni
  → Apri Grafico per ispezionare la rete di citazioni, il PageRank e i punteggi di frontiera
```

### 4. Pianificare e sintetizzare gli argomenti

Organizza il corpus analizzato in argomenti e genera rapporti di sintesi approfonditi:

```text
Dashboard → Pianificatore di argomenti (opzionale: raggruppa la libreria in Argomenti pianificati e relazioni del grafo degli argomenti)
  → Dashboard → Crei una sintesi di argomento (o Aggiorni la sintesi di argomento quando arrivano nuovi articoli)
  → L'Agent esegue Preparazione → Arricchimento centrale → Finalizzazione
  → Apri Synthesis Workbench → Argomenti → Topic Reader / Topic Slides
```

<p align="center">
  <img src="assets/topic-synthesis_overview.png" alt="Sintesi di argomento — pagina Panoramica" width="640" />
</p>

### 5. Redigere o impacchettare i risultati della ricerca

```text
Seleziona articoli analizzati e Argomenti
  → Dashboard → Inquadramento della letteratura del manoscritto → Genera bozze LaTeX di Introduzione e Lavori correlati
  → Oppure esegui Esporta pacchetto di ricerca → Esporta un bundle autonomo di rapporti, metadati ed evidenze di origine
```

### Altri scenari

<details>
<summary><b>Poni domande approfondite su un articolo — Spiegatore della letteratura</b></summary>

Clic destro su un articolo → `Spiegatore della letteratura`. La barra laterale apre una sessione interattiva le cui risposte si fondano su evidenze di origine con indicatori espliciti di incertezza. Al termine, chiedi all'Agent di salvare la sessione come nota di studio.

</details>

<details>
<summary><b>Chat libera con il contesto live della libreria — Chat ACP</b></summary>

Seleziona uno o più elementi → apri la scheda **Chat ACP** nella barra laterale → scegli un backend ACP configurato e un modello → poni domande sugli elementi selezionati o sull'intera libreria. Host Bridge fornisce automaticamente il contesto strutturato.

</details>

<details>
<summary><b>Ricerca semantica e ibrida tra articoli e argomenti — Ricerca vettoriale</b></summary>

Configura un provider di embedding in `Impostazioni → Zotero Agents` (6 protocolli, 13 preset tra cui servizi compatibili OpenAI e modelli Qwen3 locali) → apri `Synthesis Workbench → Ricerca vettoriale` → costruisci l'indice vettoriale e cerca semanticamente articoli o sezioni degli argomenti.

</details>

<details>
<summary><b>Curare le collezioni e verificare la conformità dei tag</b></summary>

Usa **Raccoglitore di collezione** per far corrispondere gli articoli della libreria all'ambito semantico di una collezione con revisione umana, ed esegui **Verifica dei tag** in qualsiasi momento per ispezionare la conformità del vocabolario nella libreria senza modificare i metadati.

</details>

---

## Catalogo completo dei flussi di lavoro ufficiali

<details>
<summary>Espandi tutti i 21 flussi di lavoro ufficiali + Debug Probe</summary>

I flussi di lavoro che usano il contratto Skill-Runner possono girare su **backend Agente integrato, ACP o Skill-Runner** — scegli backend, modello e modalità nelle impostazioni di esecuzione prima di inviare. La colonna «Backend» sotto elenca le opzioni esterne per ciascun flusso di lavoro.

### Elaborazione della letteratura

| Flusso di lavoro | Backend | Descrizione |
| --- | --- | --- |
| **Analisi della letteratura** ⭐ | `ACP / Skill-Runner` | Genera le note Digest, Riferimenti, Analisi delle citazioni e Punteggio della letteratura; facoltativamente attiva in cascata il Regolatore di tag |
| **Spiegatore della letteratura** | `ACP / Skill-Runner` | Domande e risposte multi-turno con stato, verifica delle evidenze e generazione di note di studio |
| **Lettura approfondita della letteratura** | `ACP / Skill-Runner` | Produce un documento HTML interattivo e autonomo di lettura ravvicinata, con concetti, citazioni e arricchimento opzionale dalla libreria |
| **Traduzione della letteratura** | `ACP / Skill-Runner` | Traduce la letteratura accademica con gestione del glossario e preservazione della struttura |
| **Cura metadati letteratura** | `ACP / Skill-Runner` | Verifica e ripara i metadati bibliografici usando identificatori ed evidenze da ricerche scientifiche |
| **Ricerca e acquisizione della letteratura** | `ACP / Skill-Runner` | Cerca nelle fonti scientifiche, revisiona i candidati, approfondisce gli articoli approvati e li acquisisce in Zotero |
| **MinerU** | `HTTP generico` | Converte gli allegati PDF in Markdown strutturato e artefatti immagine |

### Sintesi e scrittura

| Flusso di lavoro | Backend | Descrizione |
| --- | --- | --- |
| **Pianificatore di argomenti** | `ACP / Skill-Runner` | Organizza incrementalmente la letteratura della libreria in Argomenti pianificati e relazioni del grafo degli argomenti |
| **Crei una sintesi di argomento** | `ACP / Skill-Runner` | Sequenza in 3 passaggi (Preparazione → Arricchimento centrale → Finalizzazione) che crea una Sintesi di argomento strutturata |
| **Aggiorni la sintesi di argomento** | `ACP / Skill-Runner` | Aggiorna incrementalmente una Sintesi di argomento esistente in base all'ambito corrente e ai cambiamenti della libreria |
| **Inquadramento della letteratura del manoscritto** | `ACP / Skill-Runner` | Genera interattivamente bozze LaTeX di Introduzione e Lavori correlati dagli argomenti e dalle evidenze selezionate |
| **Esporta pacchetto di ricerca** | `ACP / Skill-Runner` | Assembla un pacchetto di ricerca portatile con rapporti degli argomenti, metadati, fonti principali e payload di analisi |

### Cura e utilità

| Flusso di lavoro | Backend | Descrizione |
| --- | --- | --- |
| **Inizializzatore di tag** | `ACP / Skill-Runner` | Crea interattivamente un vocabolario controllato di tag a partire dalle evidenze della libreria |
| **Regolatore di tag** | `ACP / Skill-Runner` | Normalizza i tag esistenti rispetto al vocabolario controllato e propone nuovi tag da revisionare |
| **Verifica dei tag** | `Pass-Through` | Verifica i tag della libreria rispetto al vocabolario controllato senza modificare i metadati |
| **Raccoglitore di collezione** | `ACP / Skill-Runner` | Trova gli articoli della libreria che corrispondono al significato di una collezione e aggiunge alla collezione le corrispondenze approvate |
| **Aggiunga un'immagine rappresentativa del digest** | `Pass-Through` | Sceglie un'immagine dalla letteratura analizzata e la allega come figura rappresentativa del digest |
| **Esporti le note** | `Pass-Through` | Esporta le note di analisi generate in Zotero in file Markdown esterni modificabili |
| **Importi le note** | `Pass-Through` | Importa i file di analisi esterni modificati e inserisce o aggiorna le note Zotero generate |
| **Esporta bundle bibliografico** | `Pass-Through` | Esporta elementi padre, collezioni o librerie selezionati con grafi figli e payload in un unico ZIP portatile |
| **Importa bundle bibliografico** | `Pass-Through` | Valida un ZIP di bundle bibliografico e riconcilia i suoi elementi, allegati e note nella libreria di destinazione |

### Diagnostica

| Flusso di lavoro | Backend | Descrizione |
| --- | --- | --- |
| **Debug Probe** | Multiplo | Suite di sonde diagnostiche che verificano il passaggio di consegne tra sequenze, i contratti di apply, le scelte interattive, la Host Queue e la connettività a Host Bridge |

</details>

---

## Synthesis Workbench

I flussi di lavoro principali aiutano ad analizzare i singoli articoli; il **Synthesis Workbench** organizza quei risultati in uno strato di conoscenza persistente e interrogabile.

Dietro le quinte, Synthesis gira su un **sidecar nativo in Rust** incluso direttamente nell'XPI universale per sette piattaforme. Le operazioni pesanti — scansione dei riferimenti, ricostruzione dei grafi, indicizzazione vettoriale e sincronizzazione WebDAV — vengono eseguite fuori dal thread UI di Zotero come **operazioni di manutenzione pubbliche** durevoli, con controlli espliciti di avanzamento, annullamento, nuovo tentativo e ripristino. Dopo un riavvio, il lavoro in sospeso attende una continuazione esplicita invece di rieseguire ciecamente effetti esterni.

Il Workbench si apre come scheda a tutto spazio di lavoro con **8 superfici di navigazione** più il **Topic Reader**:

| Superficie | Funzione |
| --- | --- |
| **Home** | Panoramica della libreria: schede di approfondimento, stato di sincronizzazione e manutenzione, riepilogo della revisione e argomenti attivi |
| **Argomenti** | Gestione degli argomenti (crea / aggiorna / esplora / cerca) nelle viste grafo, griglia ed elenco |
| **Concetti** | Base di conoscenza dei concetti a quattro livelli (concetto / accezione / alias / relazione), sovrapponibile ai grafi degli argomenti e al lettore |
| **Grafico** | Visualizzazione del grafo delle citazioni (layout force-directed / radiale / per componenti) con filtri per argomento, metriche di centralità/frontiera ed esportazione HTML autonoma |
| **Indice** | Indice canonico dei riferimenti: registro degli articoli, associazioni delle citazioni, ricerca globale, unione/deduplicazione/redirezione |
| **Ricerca vettoriale** | Recupero semantico e ibrido opzionale tra articoli e sezioni degli argomenti, supportato da connessioni di embedding configurabili (6 protocolli, 13 preset inclusi i modelli Qwen3 locali) |
| **Tag** | Gestione del vocabolario controllato di tag e approvazione delle proposte di tag dell'IA (Promuovi / Scarta) |
| **Revisione** | Coda di revisione unificata per corrispondenze di citazioni, proposte di concetti e relazioni del grafo degli argomenti (accetta / rifiuta / applica in blocco) |

Aprendo un argomento si entra nel **Topic Reader**, che offre 8 sezioni strutturate (*Panoramica*, *Tassonomia*, *Affermazioni*, *Confronto*, *Direzioni future*, *Copertura*, *Riferimenti*, *Rapporto*), una modalità di presentazione **Topic Slides** ed **esportazioni HTML / diapositive autonome** per la condivisione fuori da Zotero.

Il Workbench include anche la **sincronizzazione WebDAV dei bundle durevoli**, che scambia asset strutturati e deterministici (vocabolari di tag, sintesi degli argomenti, basi di conoscenza dei concetti, associazioni approvate) tra dispositivi senza replicare il database SQLite attivo.

<table>
<tr>
<td width="50%"><img src="assets/home.png" alt="Home del Synthesis Workbench" width="100%" /></td>
<td width="50%"><img src="assets/citation-graph.png" alt="Grafo delle citazioni" width="100%" /></td>
</tr>
</table>

---

## Spazio di lavoro Assistant e barra laterale

Collabora con gli Agent senza uscire da Zotero tramite tre modalità di interazione unificate, con un **selettore di modelli raggruppato e ricercabile con preferiti per backend**, una **modalità di esecuzione silenziosa**, intestazioni di stato comprimibili e approvazioni strutturate dei permessi di scrittura:

<table>
<tr>
<td width="33%" align="center"><img src="assets/acp-chat.png" alt="Chat ACP" width="100%" /><br/><sub>💬 Chat ACP — Conversazione persistente con il contesto live della libreria</sub></td>
<td width="33%" align="center"><img src="assets/acp-skills.png" alt="Skill ACP" width="100%" /><br/><sub>⚙️ Skill ACP — Esecuzioni locali end-to-end dei flussi di lavoro degli Agent con trascrizioni e approvazioni</sub></td>
<td width="33%" align="center"><img src="assets/skillrunner-tab.png" alt="SkillRunner" width="100%" /><br/><sub>🔧 SkillRunner — Monitora e interagisci con le esecuzioni Skill-Runner ospitate</sub></td>
</tr>
</table>

---

## Host Bridge, MCP e agenti esterni

All'avvio di Zotero, il plugin ospita un servizio **Host Bridge** locale, così che gli agenti esterni (Codex, OpenCode, Claude Code, Hermes, script personalizzati o runner di automazione) possano leggere la tua libreria, interrogare gli indici di Synthesis e avviare flussi di lavoro in sicurezza.

| Capacità | Descrizione |
| --- | --- |
| **Accesso alla libreria e al testo completo** | Legge elementi, note, allegati, tag e collezioni, effettua ricerca lessicale e acquisizione autorizzata del testo completo |
| **Controllo di flussi di lavoro e coda** | Scopre, valida, avvia e monitora i flussi di lavoro Zotero tramite la Host Queue nativa |
| **Query su Synthesis** | Interroga grafi delle citazioni, riferimenti canonici, concetti, argomenti, tag ed evidenze lessicali/semantiche |
| **Server MCP** | Server MCP integrato che rispecchia **100 capacità pubbliche** come strumenti strutturati per client ACP e MCP |
| **CLI nativa (`zotero-bridge`)** | **146 sottocomandi** distribuiti come binari Rust precompilati per 7 piattaforme (`win32-x64`, `darwin-x64`, `darwin-arm64`, `linux-x86`, `linux-x64`, `linux-arm`, `linux-arm64`) |
| **Sicurezza locale** | Autenticazione a token + approvazione delle scritture lato Zotero + handle con ambito limitato; la tua libreria resta locale |

```mermaid
graph TD
    Agent([Agenti esterni <br/> Codex / Claude Code / OpenCode / Hermes / CLI]) <-->|"CLI zotero-bridge / HTTP / MCP (token + approvazione)"| HB[Host Bridge <br/> localhost:port]

    subgraph Zotero [Processo host Zotero]
        HB --> API[API libreria e coda <br/> elementi / note / allegati / flussi di lavoro]
        HB --> Synth[Sidecar nativo Synthesis <br/> grafo / riferimenti / concetti / argomenti / ricerca]
        HB --> MCP[Server MCP <br/> 100 capacità pubbliche rispecchiate]
    end

    style Agent fill:#f9f,stroke:#333,stroke-width:2px
    style HB fill:#bbf,stroke:#333,stroke-width:2px
    style Zotero fill:#f5f5f5,stroke:#999,stroke-width:1px,stroke-dasharray: 5 5
```

### Tre livelli di superfici per gli agenti

Host Bridge pubblica un'architettura di skill a livelli, così che gli agenti esterni possano integrarsi esattamente al livello di autonomia che desideri:

| Livello | Superficie | Ruolo |
| --- | --- | --- |
| **Minimo** | [`zotero-bridge-cli`](https://leike0813.github.io/zotero-agents/backends/host-bridge) | CLI nativa `zotero-bridge` + contratti di comando offline leggibili dalla macchina (`surface describe` / `surface search`) |
| **Generico** | [`zotero-library-agent`](https://leike0813.github.io/zotero-agents/backends/zotero-library-agent) | Sei skill operative incluse nell'XPI (coordinatore `library-agent` + `query`, `acquisition`, `analysis`, `synthesis`, `curation`) |
| **Ospitato** | [`zotero-librarian`](https://leike0813.github.io/zotero-agents/backends/hermes-profiles) | Profilo Hermes residente con cache/journal locale, monitoraggio delle esecuzioni osservate, notifiche e manutenzione pianificata |

---

## Motore di flussi di lavoro estensibile

Il plugin stesso è una **shell di esecuzione generica**: tutti i flussi di lavoro di dominio arrivano in pacchetti esterni:

- **Pacchetti di contenuto disaccoppiati**: installa e aggiorna i flussi di lavoro ufficiali sui canali `stable`, `beta` e `dev` senza attendere un rilascio del plugin
- **Manifest e hook dichiarativi**: definisci metadati, parametri, regole `validateSelection`, hook `preflight`, `buildRequest` e `applyResult` in `workflow.json` + moduli JS leggeri
- **Orchestrazione di sequenze**: concatena più skill con passaggio di file, isolamento dello spazio di lavoro e ripristino
- **Instradamento multi-backend**: esegui lo stesso flusso di lavoro con contratto Skill-Runner su agente integrato, ACP o Skill-Runner, accanto a flussi HTTP generico e Pass-Through
- **Localizzazione in 11 lingue**: l'interfaccia integrata e i pacchetti ufficiali dei flussi di lavoro sono disponibili in `en-US`, `zh-CN`, `zh-TW`, `fr-FR`, `ja-JP`, `de`, `es-ES`, `pt-BR`, `ko-KR`, `it-IT` e `ru-RU`

> Guida ai flussi di lavoro personalizzati: [Documentazione sui flussi di lavoro personalizzati](https://leike0813.github.io/zotero-agents/workflows/custom/).

---

## Lettore Markdown integrato

**Fai doppio clic su qualsiasi allegato `.md`** in Zotero per leggerlo direttamente dentro Zotero, senza passare a un editor esterno.

| Funzionalità | Descrizione |
| --- | --- |
| **Navigazione con struttura** | Analizza la gerarchia dei titoli (`h1`–`h4`) in una struttura cliccabile nella barra laterale sinistra |
| **Ricerca full-text** | Ricerca per parole chiave con evidenziazione delle corrispondenze |
| **Formule matematiche** | Rendering KaTeX per equazioni LaTeX inline e in blocco |
| **Evidenziazione del codice** | Evidenziazione della sintassi con `highlight.js` per i linguaggi più diffusi |
| **Controlli di lettura** | Dimensione del carattere regolabile (`12px`–`24px`) e commutazione larghezza stretta (`860px`) / ampia (`1160px`) |
| **Azioni rapide** | Copia il sorgente Markdown o il percorso del file, oppure apri con l'app predefinita di sistema |
| **Tema automatico** | Segue automaticamente i temi chiaro e scuro di Zotero |

Renderizzato tramite `markdown-it` con sanificazione dell'HTML. Puoi disattivare il lettore integrato in qualsiasi momento nelle Impostazioni per tornare all'apri-file predefinito del sistema.

<p align="center">
  <img src="assets/markdown-reader.png" alt="Lettore Markdown integrato" width="640" />
</p>

---

## Motori AI e costi

Zotero Agents non ti vincola a nessun fornitore di modelli. Usa l’agente integrato con un piano ChatGPT o una chiave API di un servizio di modelli direttamente in Zotero, oppure collega il tuo abbonamento Agent, Coding Plan, piano gratuito o chiave API tramite un backend esterno: **nessun intermediario e nessun ricarico sui token**. Il Gestore backend include **38 preset ACP integrati** che coprono i principali Coding Agent e CLI.

### Preoccupato per i costi dei token?

Ogni skill ufficiale è progettata con contratti strutturati e gate di verifica, così che **anche modelli più piccoli o distribuiti localmente producano risultati affidabili**. Non serve il modello frontier più costoso per l'elaborazione ordinaria degli articoli.

### Riferimento costi

| Opzione | Costo | Descrizione |
| --- | --- | --- |
| **Kilo Code Auto Free** | Gratis | La modalità Auto Free integrata instrada ogni richiesta verso un modello gratuito disponibile, senza necessità di chiave API |
| **OpenCode Zen / OpenRouter Free** | Gratis | Modelli gratuiti integrati in OpenCode Zen o modelli del piano gratuito tramite OpenRouter (con limiti di frequenza, costo zero) |
| **DeepSeek V4 Flash** | ~￥2 / articolo | A consumo; un'esecuzione completa di Analisi della letteratura costa meno di ￥2 per articolo |
| **Coding Plan** | Prezzo mensile fisso | I Coding Plan a consumo (ad es. Bailian, Zhipu) invocati tramite i Coding Agent rendono economico il processamento in batch |
| **[OpenCode Go](https://opencode.ai/go?ref=SZDFT9GZKW)** | 10 $/mese (5 $ il primo mese) | Quota elevata per DeepSeek V4 Flash; abbonandoti tramite [questo link](https://opencode.ai/go?ref=SZDFT9GZKW) ricevi 5 $ di credito tu e l'autore |

### Limitazioni del piano gratuito

| Limitazione | Cosa aspettarsi |
| --- | --- |
| **Limite di frequenza** | Ridotto a circa 5–20 richieste/minuto a seconda del carico del provider; le esecuzioni in batch rallentano di conseguenza |
| **Concorrenza** | Di solito limitata a una singola richiesta concorrente; flussi di lavoro simultanei possono andare in coda o fallire |
| **Disponibilità dei modelli** | I pool gratuiti possono esaurirsi nelle ore di punta (`model unavailable` / `capacity exceeded`) |
| **Rotazione dei modelli** | I provider possono cambiare i modelli sottostanti senza preavviso, causando variazioni di qualità tra un'esecuzione e l'altra |
| **Nessun SLA** | Gli endpoint gratuiti non offrono garanzie di disponibilità |

> Per un'elaborazione in batch affidabile, un piano a pagamento economico (OpenCode Go o un Coding Plan) di solito si ripaga con il tempo risparmiato.

### Confronto dei motori più diffusi

| Motore | Ideale per | Costo | Consiglio |
| --- | --- | --- | --- |
| **Codex** | Buon equilibrio tra velocità e qualità analitica, con visualizzazione dello stream di ragionamento | Piano gratuito (limitato) / A pagamento | ⭐⭐⭐ Prima scelta |
| **Kilo Code** | Modalità Auto Free integrata e configurazione isolata XDG; supporta anche chiavi API a pagamento | **Gratis** (Auto Free) / A pagamento | ⭐⭐⭐ Migliore opzione gratuita |
| **OpenCode** | Ottime prestazioni sulla letteratura con Qwen3.5-Plus / Kimi-K2.5 / GLM-5; supporta il piano gratuito Zen, OpenRouter e [OpenCode Go](https://opencode.ai/go?ref=SZDFT9GZKW) | Gratis (Zen / OpenRouter) o costo contenuto (Go) | ⭐⭐⭐ Fortemente consigliato |
| **Qwen Code** | Utenti dell'ecosistema Alibaba abbinati al Bailian Coding Plan | Dipende dal piano | ⭐⭐ Facoltativo |
| **Gemini CLI** | Attività leggere o esplorative | Piano gratuito disponibile | ⭐ Generale |
| **Claude Code** | Alta fedeltà nel seguire le istruzioni, più lento/costoso sui grandi batch | A pagamento | Secondo necessità |

> Vedi [Configurazione del backend ACP](https://leike0813.github.io/zotero-agents/backends/acp) per tutti i 38 preset e [Sistema dei motori Skill-Runner](https://leike0813.github.io/zotero-agents/backends/skill-runner#engine-system) per la configurazione dei motori ospitati.

---

## Panoramica dell'architettura

<details>
<summary>Espandi il diagramma dell'architettura</summary>

```mermaid
flowchart TD
    Trigger([Utente / trigger esterno: menu · Dashboard · barra laterale · Host Bridge]) --> Context[Contesto della selezione]
    Context --> Validate[validateSelection + preflight]
    Validate --> Engine[Motore dei flussi di lavoro]

    subgraph Metadata [Pacchetti di contenuto disaccoppiati]
        Manifest[workflow.json + script degli hook]
        Config[Instradamento backend: Agente integrato · ACP · Skill-Runner · HTTP · Pass-Through]
    end

    Engine --> Manifest
    ProviderReg[Registro dei provider] --> Config
    Manifest --> BuildReq[buildRequest]
    Config --> ResolveProv[Risoluzione del provider]
    BuildReq --> ResolveProv
    ResolveProv --> Queue[(Coda delle attività <br/> FIFO + controllo della concorrenza)]

    Queue --> RunType{Tipo di esecuzione}
    RunType -->|Singola| Single[Esecuzione singola]
    RunType -->|Sequenza| Seq[Esecuzione a sequenza]
    RunType -->|Pass-Through| Pass[Pass-Through]

    Single --> ApplyHook[Hook applyResult]
    Seq --> ApplyHook
    ApplyHook --> Handlers[Handler host Zotero <br/> note · tag · allegati · elementi]
    Pass --> Handlers

    Handlers --> Sidecar[Sidecar Rust Synthesis <br/> SQLite · grafo delle citazioni · argomenti · indice vettoriale]

    style Trigger fill:#f9f,stroke:#333,stroke-width:2px
    style Handlers fill:#bbf,stroke:#333,stroke-width:2px
    style Sidecar fill:#d4f4dd,stroke:#333,stroke-width:2px
    style Queue fill:#ffd27f,stroke:#333,stroke-width:2px
    style Metadata fill:#fdfdfd,stroke:#ccc,stroke-width:1px,stroke-dasharray: 5 5
```

**Principio di progettazione:** la libreria Zotero resta la fonte di verità per i fatti della libreria; i pacchetti dei flussi di lavoro dichiarano la logica di dominio; il plugin orchestra esecuzione e approvazioni; il sidecar Rust incluso gestisce la persistenza e il calcolo pesante di Synthesis.

</details>

---

## Ambito attuale e note

| Area | Stato attuale |
| --- | --- |
| **Matrice delle piattaforme Zotero** | La CI bloccante su host reale copre Zotero 7.0.32, 9.0.6 e 10.0.1 su Windows x64 e Linux x64; su macOS Intel/Apple Silicon Zotero 10 esegue smoke test con XPI formale come evidenza non bloccante |
| **Recupero vettoriale (facoltativo)** | La configurazione degli embedding (6 protocolli, 13 preset), l'indice vettoriale locale e la ricerca ibrida sono implementati e disabilitati finché non vengono configurati; i benchmark sui provider live e i profili di latenza su disco freddo per librerie grandi sono ancora in raccolta |
| **Sincronizzazione WebDAV** | Scambia asset durevoli e deterministici senza copiare i file SQLite attivi; è consigliata la sincronizzazione manuale con backup locali periodici di `<Zotero Data>/zotero-agents/` |
| **Librerie su larga scala** | Lo scarico sul sidecar Rust mantiene reattiva l'interfaccia, mentre la messa a punto dei benchmark formali su 10k+ elementi è ancora in corso |

> Hai trovato un bug o un caso limite? Apri una issue su [GitHub Issues](https://github.com/leike0813/zotero-agents/issues).

---

## Documentazione per sviluppatori

<details>
<summary>Espandi la guida allo sviluppo locale e l'indice della documentazione</summary>

### Prerequisiti

- **Node.js ≥ 24** (`package.json` `engines.node`)
- **Toolchain Rust** (necessaria per compilare localmente il sidecar Synthesis, la CLI `zotero-bridge` o il bridge ACP WebSocket per Windows)
- Installazione locale di Zotero configurata in `.env` (per lo sviluppo sull'host reale e i test E2E di Zotero)

### Comandi comuni

```bash
npm install               # Installa le dipendenze del workspace
npm start                 # Server di sviluppo con watch + Mock Skill-Runner gestito automaticamente + avvio di Zotero
npm run start:direct      # Avvia Zotero con il plugin compilato (senza watch/mock)
npm run harness:ui        # Harness UI browser in sola lettura (http://127.0.0.1:5177, nessun Zotero necessario)
npm run lint:check        # Controllo Prettier + ESLint
npm run test:node         # Test unitari e di contratto Node in shard (loop locale veloce)
npm run test:lite         # Regressione Zotero lite reale (core / ui / workflow)
npm run test:full         # Regressione Zotero completa + E2E di sistema
npm test                  # Gate di routine completo (governance + stage1 nativo + Node + Rust + Zotero full/E2E)
npm run build             # Controlli di freschezza + documentazione help + build plugin/XPI + typecheck
```

Vedi `scriptComments` in [package.json](package.json) per il catalogo completo dei comandi raggruppati (prima i comandi per i maintainer, poi gli script interni e degli agenti).

### Indice della documentazione

| Documento | Descrizione |
| --- | --- |
| [Architecture Flow](docs/architecture-flow.md) | Panoramica della pipeline di esecuzione end-to-end |
| [Development Guide](docs/dev_guide.md) | Moduli principali, modello di configurazione e catena di esecuzione |
| [Workflow Components](docs/components/workflows.md) | Schema del manifest, hook, `validateSelection`, semantica di esecuzione |
| [Provider Components](docs/components/providers.md) | Contratti dei provider e tipi di richiesta |
| [ACP Backend Presets](docs/components/acp-backend-presets.md) | 38 preset ACP, cache `npx` gestita e regole di isolamento |
| [Host Bridge CLI Manual](docs/host-bridge-cli.md) | Connessione, comandi, handle, approvazioni e protocollo |
| [Host Bridge Agent Surfaces](docs/components/host-bridge-agent-surfaces.md) | Architettura a tre livelli rivolta agli agenti e governance |
| [Synthesis Layer](docs/synthesis-layer/README.md) | Sidecar nativo Rust, modello di dominio, grafo delle citazioni, concetti, recupero vettoriale, WebDAV |
| [Testing Framework](docs/testing-framework.md) | Suite a doppio runtime, shard Node, sonde di stress approfondite, gate CI |
| [Zotero E2E Guide](docs/dev/zotero-e2e.md) | Configurazione E2E su host reale, test di stress e diagnostica dei crash nativi |

</details>

---

## Documentazione utente

Il manuale utente completo è ospitato su [https://leike0813.github.io/zotero-agents/](https://leike0813.github.io/zotero-agents/) (disponibile in 9 lingue).

Copre installazione, pacchetti ufficiali di contenuti, configurazione dei backend Agente integrato / ACP / Skill-Runner / HTTP generico, Gestore backend, ogni flusso di lavoro ufficiale, Dashboard, barra laterale Assistant, Synthesis Workbench, Ricerca vettoriale, sincronizzazione WebDAV, Host Bridge / MCP / Hermes Librarian, Impostazioni e sviluppo di flussi di lavoro personalizzati.

---

## Licenza

[AGPL-3.0-or-later](LICENSE)

## Ringraziamenti

- Basato su [Zotero Plugin Template](https://github.com/windingwind/zotero-plugin-template)
- Usa [zotero-plugin-toolkit](https://github.com/windingwind/zotero-plugin-toolkit)
- Supportato dall'ecosistema di plugin di [@windingwind](https://github.com/windingwind)
