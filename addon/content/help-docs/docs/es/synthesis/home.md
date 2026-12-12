# Panel Home

Home es la primera página que ves al abrir Synthesis Workbench. Resume la cobertura de la biblioteca, los servicios de sincronización y recuperación semántica, el trabajo de revisión pendiente y los temas populares.

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/synthesis/home.webp" alt="Panel Home de Synthesis" title="Panel Home de Synthesis" loading="lazy" /><figcaption>Panel Home de Synthesis</figcaption></figure>

## Tarjetas de estadísticas de la biblioteca

La parte superior de la página muestra un conjunto de tarjetas de estadísticas que indican el estado actual del sistema Synthesis:

| Métrica | Descripción |
|---------|-------------|
| **Registered Papers** | Número total de artículos incluidos en el Índice de Referencias Canónicas |
| **Topic Count** | Número de síntesis de temas creadas |
| **Graph Nodes** | Número total de nodos en el grafo de citas (artículos de la biblioteca + referencias externas) |
| **Graph Edges** | Número total de relaciones de citación en el grafo de citas |
| **Sync Status** | Estado actual de la cola de sincronización de WebDAV |

Estas métricas te permiten comprender rápidamente el nivel de estructuración y el progreso de síntesis de tu biblioteca.

## Sincronización y recuperación

Home tiene tarjetas separadas para WebDAV Sync y la recuperación semántica.

### WebDAV Sync

La tarjeta de sincronización muestra el estado actual de la cola, como Ready, Queued, Syncing, Paused, Disabled, conflicto sin resolver o fallo. **Ready** significa que no se conoce trabajo de sincronización pendiente; no demuestra que una operación haya finalizado correctamente.

Los botones disponibles proceden del valor `allowedActions` que devuelve el servidor. Una cola configurada normalmente puede mostrar **WebDAV Sync now**, **Pause WebDAV**, **Resume WebDAV** y, tras un fallo, **Retry WebDAV**. Cuando un activo entra en conflicto, abre **Resolve conflicts** para inspeccionarlo. El comportamiento detallado de cada opción se documenta en [Gestión de conflictos de WebDAV Sync](#doc/synthesis%2Fwebdav-sync#gestión-de-conflictos).

Auto Sync y Auto Retry están desactivados de forma predeterminada. Auto Sync usa una espera de cinco segundos después de la última escritura canónica. Auto Retry sigue un calendario acotado de 60 segundos, 5 minutos, 15 minutos y 30 minutos. Los temporizadores de reintento no sobreviven a un reinicio.

### Recuperación semántica

La tarjeta **Recuperación semántica** informa si la recuperación vectorial está habilitada, si hay un índice publicado, las identidades activas y pendientes de modelo/dimensión, el estado de publicación, el progreso por grupo de fuentes y los recuentos de cobertura o fallos. Usa su enlace de ajustes para abrir **Zotero → Settings → Zotero Agents → Vector Retrieval**. El procedimiento completo de configuración, creación y consulta está en [Búsqueda vectorial](#doc/synthesis%2Findex-and-citation#vector-search).

## Panel de elementos a revisar

La página Home puede mostrar una vista previa rápida de los elementos pendientes de revisión:

| Categoría de revisión | Descripción |
|-----------------------|-------------|
| **Citation Matches** | Propuestas de vinculación cita-elemento pendientes |
| **Concepts** | Sugerencias de conceptos, acepciones y alias pendientes |
| **Topic Graph Relationships** | Relaciones entre temas pendientes |
| **Tag Suggestions** | Etiquetas sugeridas por la IA en espera de aprobación |

Cada categoría muestra una insignia con el número de elementos pendientes. Haz clic para navegar a la sub-pestaña correspondiente en el [Centro de revisión](#doc/synthesis%2Freview).

## Temas populares

La parte inferior de la página muestra una lista de tarjetas de temas populares, ordenados por número de artículos asociados. Cada tarjeta contiene:

- **Nombre del tema** — Haz clic para entrar en la página de detalle del tema
- **Cantidad de artículos** — Número de artículos cubiertos por el tema
- **Vista previa del resumen** — Extracto de la descripción del tema
- **Botones de acción** — Abrir tema, actualizar tema

Cuando hay múltiples temas activos, usa el enlace "View All" para explorar la lista completa en la página de Temas.

## Siguientes pasos

- [WebDAV Sync](#doc/synthesis%2Fwebdav-sync) — Configurar sincronización entre dispositivos para datos de Synthesis
- [Búsqueda vectorial](#doc/synthesis%2Findex-and-citation#vector-search) — Configurar embeddings, crear el índice y consultar papers y Topics
- [Centro de revisión](#doc/synthesis%2Freview) — Gestionar elementos de revisión de coincidencias de citas, conceptos y grafo de temas
- [Índice y Grafo de Citas](#doc/synthesis%2Findex-and-citation) — Gestionar el Índice de Referencias Canónicas
