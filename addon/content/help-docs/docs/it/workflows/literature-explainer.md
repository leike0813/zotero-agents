# Spiegatore interattivo della letteratura

## Scopo

Fai domande sull’articolo e chiedi una nota di studio sui passaggi che vuoi ripassare.

:::tip Verificare le fonti
Le risposte vengono confrontate con le fonti. Controlla i passaggi citati e le incertezze segnalate prima di usare una conclusione.
:::

## Casi d'uso

- Incontrare concetti o terminologie che non si comprendono durante la lettura di un articolo
- Voler approfondire una parte specifica dell'articolo (metodi, esperimenti, derivazioni)
- Lavorare con l'AI per seguire il ragionamento e i contributi dell'articolo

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
       └── Invoca skill_id: "literature-explainer"

2. Elaborazione sul backend
   └── Avvia la modalità interattiva
       └── Apri il pannello chat della Dashboard

3. Interazione dell'utente
   └── Dialoga con l'AI nella Dashboard delle attività
       └── Invia messaggi, visualizza le risposte

4. Termina la conversazione
   └── Comunica all’agente quando vuoi concludere.
```

### Flusso di interazione

1. Dopo l'avvio del Workflow, la Dashboard delle attività apre automaticamente il pannello chat
2. Digita domande o istruzioni nell'input della chat
3. Le risposte dell'AI vengono visualizzate in tempo reale nel pannello
4. Se vuoi conservare una nota di studio, chiedila in chat.
5. Comunica all’agente quando vuoi concludere.

## Durata stimata

Dipende dal numero di turni di conversazione. Il caricamento della letteratura e l'inizializzazione richiedono circa 1-2 minuti, dopodiché la conversazione procede in tempo reale.

## Raccomandazioni sul modello

🟡 Si raccomandano modelli con **funzionalità di ricerca web**. Lo Spiegatore della letteratura ha un meccanismo di verifica delle prove integrato — se il modello può cercare sul web per verificare citazioni e fatti nell'articolo, la qualità della verifica migliora significativamente. Quando l'accesso al web non è disponibile, la funzionalità di verifica è fortemente limitata, ma è comunque possibile ragionare e rispondere a domande basate sul contenuto della letteratura.

## Output

Se il workflow restituisce una nota di studio, Zotero la salva come nuova nota sotto l’elemento padre.

- Tipo: `data-zs-note-kind="conversation"`
- Contenuto: Cronologia di domande e risposte (formato HTML), che può essere conservata come note di studio

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/workflows/literature-explainer_note.webp" alt="Nota di studio dello Spiegatore della letteratura" title="Nota di studio dello Spiegatore della letteratura" loading="lazy" /><figcaption>Nota di studio dello Spiegatore della letteratura</figcaption></figure>

## Parametri

| Parametro | Tipo | Descrizione | Predefinito |
|-----------|------|-------------|-------------|
| `language` | string | Lingua della conversazione | `zh-CN` |

Valori disponibili: `zh-CN`, `en-US`, `ja-JP`, `ko-KR`, `de-DE`, `fr-FR`, `es-ES`, `ru-RU`. È supportato anche l'inserimento personalizzato.

## Dipendenze

- Nelle impostazioni di esecuzione scegli il backend Skill-Runner o ACP, il modello e la modalità prima di avviare il workflow.
- Sul backend scelto deve essere disponibile la skill `literature-explainer`

## Workflow correlati

- [Analisi della letteratura](#doc/workflows%2Fliterature-analysis) — Genera automaticamente riassunti della letteratura (si consiglia di eseguirlo prima)
- [Lettura approfondita](#doc/workflows%2Fliterature-deep-reading) — Genera una vista strutturata di lettura approfondita
