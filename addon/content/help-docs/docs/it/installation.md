# Guida all'Installazione

## Requisiti di Sistema

- **Zotero**: da 7.0 a 10.x
- **Piattaforma**: Windows 10+, macOS 12+, Linux (x86_64 / x86 / ARM64 / ARM)

> **Informazioni sulle versioni di Zotero**: questo plugin supporta Zotero 7, 9 e 10. Su Windows e Linux vengono testate le versioni rappresentative 7.0.32, 9.0.6 e 10.0.1. Per Zotero 10 su macOS, l'evidenza attuale è uno smoke test formale dell'XPI non bloccante; non implica la copertura di tutte le precedenti versioni di manutenzione.
>
> Il manifest di sviluppo ammette Zotero 11. La verifica su 11.0.1 è ancora in sospeso. Il plugin pubblicato e i flussi ufficiali richiedono ancora Zotero 10 o precedente.

## Installazione del Plugin

### Da GitHub/Gitee Release (Consigliato)

1. Visita [GitHub Releases](https://github.com/leike0813/zotero-agents/releases) o [Mirror Releases Gitee](https://gitee.com/leike0813/zotero-agents/releases)
2. Scarica il file `.xpi` più recente
3. In Zotero, apri **Strumenti → Componenti aggiuntivi**
4. Clicca sull'icona dell'ingranaggio e seleziona **Installa componente aggiuntivo da file...**
5. Seleziona il file `.xpi` scaricato

### Tramite Zotero Plugin Marketplace

Se hai installato il plugin [Zotero Plugin Marketplace](https://github.com/syt2/zotero-addons), puoi cercare e installare Zotero Agents direttamente dal marketplace:

1. Clicca sull'icona <figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/zotero-addons_icon.webp" alt="" title="" loading="lazy" /></figure> nella barra degli strumenti di Zotero per aprire il marketplace
2. Cerca **Zotero Agents**
3. Clicca su installa

### Compilazione da Sorgente

La compilazione richiede Node.js 24 o successivo. Segui la [guida alla preparazione](https://github.com/leike0813/zotero-agents/blob/dev/.agents/skills/zotero-agents-build-preflight/SKILL.md) per la revisione scaricata e verifica i componenti nativi e i contenuti dei workflow prima di generare il file XPI.

## Installazione dei Pacchetti di Workflow Ufficiali

Il plugin viene distribuito **senza logica di business integrata**. Tutti i workflow sono forniti tramite pacchetti di workflow ufficiali separati.

### Metodo 1: Installazione da Menu (Consigliato)

1. Dopo aver riavviato Zotero, fai clic destro su qualsiasi elemento → **Zotero Agents** → **📦 Installa Pacchetti di Workflow Ufficiali**
2. Il plugin scarica automaticamente gli ultimi pacchetti ufficiali da GitHub / Gitee
3. Una notifica di successo appare al completamento; tutti i workflow ufficiali saranno quindi visibili nella Dashboard

### Metodo 2: Installazione dalle Preferenze

1. Apri **Zotero → Impostazioni → Zotero Agents**
2. In **Pacchetto ufficiale flussi di lavoro** scegli il canale e fai clic su **Verifica aggiornamenti**.
3. Controlla il pacchetto proposto e scegli **Installa** o **Aggiorna**.

### Meccanismo di Aggiornamento

- Il plugin verifica automaticamente la presenza di nuove versioni dei pacchetti ufficiali all'avvio
- Una finestra di dialogo di conferma appare quando è disponibile una nuova versione
- L'elenco dei workflow viene automaticamente ricaricato dopo l'aggiornamento

Repository dei Pacchetti di Workflow Ufficiali: [GitHub](https://github.com/leike0813/zotero-agents-workflows) · [Mirror Gitee](https://gitee.com/leike0813/zotero-agents-workflows)

Il plugin e il pacchetto ufficiale dei workflow hanno numeri di versione indipendenti. Per una versione pubblicata scegli `stable`. Usa `beta` o `dev` per provare il canale corrispondente. Nelle preferenze di Zotero Agents trovi la versione e il canale del pacchetto installato. Se un aggiornamento risulta incompatibile, verifica le versioni di Zotero e del plugin richieste dal messaggio e ripeti la ricerca. Dopo l’aggiornamento puoi esaminare nella [Dashboard](#doc/dashboard) i risultati di analisi precedenti rilevati nella tua biblioteca personale.

## Verifica dell'Installazione

1. Riavvia Zotero
2. Dovresti vedere l'icona **Zotero Agents** nella barra degli strumenti di Zotero
3. Fai clic destro su qualsiasi elemento — il sottomenu **Zotero Agents** dovrebbe apparire (con i workflow disponibili)

Se il menu contestuale mostra solo un'opzione **📦 Installa Pacchetti di Workflow Ufficiali**, i pacchetti ufficiali non sono ancora stati installati — segui le istruzioni sopra per installarli. Dopo l'installazione riuscita, procedi a [Primi Passi](#doc/getting-started) per configurare un backend ed eseguire il tuo primo workflow.
