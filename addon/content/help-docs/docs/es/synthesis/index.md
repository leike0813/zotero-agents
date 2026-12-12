# Descripción general de Synthesis Workbench

Synthesis Workbench es una plataforma de análisis profundo de literatura proporcionada por Zotero Agents. Transforma tu biblioteca en una red de conocimiento estructurada, soportando síntesis de temas, análisis de citas, gestión de conceptos y gestión de vocabulario controlado.

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/synthesis/home.webp" alt="Inicio de Synthesis Workbench" title="Inicio de Synthesis Workbench" loading="lazy" /><figcaption>Inicio de Synthesis Workbench</figcaption></figure>

## Cómo abrirlo

1. Abre Dashboard / Synthesis Workspace mediante el **botón de la barra de herramientas** o el **menú**
2. Cambia a la vista **Synthesis** en la pestaña Workspace Tab

## Todas las superficies (páginas)

Synthesis Workbench tiene ocho superficies de navegación:

| Superficie | Función | Documentación |
|------------|---------|---------------|
| **Home** | Panel de visión general de la biblioteca: indicadores de la biblioteca, estado de sincronización de WebDAV y tarjetas de temas populares | [Detalles](#doc/synthesis%2Fhome) |
| **Topics** | Lista y gestión de temas: 3 modos de vista (grafo / cuadrícula / lista), crear y actualizar temas, búsqueda y ordenación de temas | [Detalles](#doc/synthesis%2Ftopic-synthesis) |
| **Concepts** | Gestión de la base de conocimiento de conceptos: estructura de cuatro capas de conceptos / acepciones / alias / relaciones, superponible sobre el grafo de temas y el lector | [Detalles](#doc/synthesis%2Fconcepts) |
| **Graph** | Visualización del grafo de citas (force-directed / radial / componentes — 3 disposiciones), con filtrado por tema e interacción con nodos/aristas | [Detalles](#doc/synthesis%2Findex-and-citation) |
| **Index** | Índice de referencias canónicas: vista de registro de artículos (lista de artículos + filas de citas + estado de vinculación), vista de referencia canónica (búsqueda / fusión / redirección / deduplicación) | [Detalles](#doc/synthesis%2Findex-and-citation) |
| **Búsqueda vectorial** | Recuperación semántica: buscas artículos y secciones de temas, inspeccionas el contenido del índice publicado y gestionas su mantenimiento | [Detalles](#doc/synthesis%2Findex-and-citation#vector-search) |
| **Tags** | Gestión de vocabulario controlado de etiquetas + aprobación automática de sugerencias de etiquetado | [Detalles](#doc/synthesis%2Ftags) |
| **Review** | Centro de revisión: coincidencias de citas, conceptos y propuestas de relaciones del grafo de temas | [Detalles](#doc/synthesis%2Freview) |

Reader es la superficie de detalle de un tema que se abre desde Topics. Contiene las secciones Overview, Taxonomy, Claims, Compare, Future Directions, Coverage, References y Report.

## Conceptos fundamentales

### Estado persistente

La biblioteca de Zotero sigue siendo la fuente autoritativa de elementos, metadatos, etiquetas, colecciones, notas, adjuntos y relaciones nativas. Synthesis guarda sus índices derivados y el estado de revisión en una base de datos SQLite auxiliar, y almacena el contenido aplicado de cada tema como directorios versionados.

**Raíz de persistencia:** `<Zotero Data>/zotero-agents/`

```text
zotero-agents/
├── state/
│   ├── zotero-agents.db
│   ├── synthesis.db          # Base de datos SQLite activa de Synthesis
│   ├── synthesis.lock
│   └── native-webdav-state.json
├── data/
│   └── synthesis/
│       ├── topics/<topicPathId>/current/**  # Fuente de referencia del tema aplicado
│       ├── sidecar/**                        # Archivos heredados, de migración, sincronización o depuración
│       └── deleted/<deletedPathId>/current/**
└── runtime/
    └── synthesis/
        ├── webdav-sync/**
        └── service-runtime/current/**
```

`state/synthesis.db` contiene las filas auxiliares de artefactos de Synthesis, las referencias canónicas y sus vinculaciones, las cachés del grafo, las decisiones de revisión y otro estado de ejecución derivado. Un árbol `data/synthesis/topics/<topicPathId>/current` válido es la única autoridad en tiempo de ejecución para el contenido aplicado de ese tema. Si un árbol `current` no es válido, solo ese tema queda no disponible; los demás temas continúan de forma independiente.

Los archivos de `data/synthesis/sidecar/` sirven para migraciones heredadas, exportaciones explícitas, preparación de sincronización o diagnóstico. No son el almacenamiento normal de lectura y escritura de Workbench. WebDAV intercambia activos duraderos y no replica la base de datos SQLite activa.

Para una copia de seguridad local completa, cierre Zotero y copie el directorio de datos, incluida la carpeta `zotero-agents` con la base de datos y los archivos de los temas. Guarde por separado los adjuntos enlazados que se encuentren fuera de ese directorio.

### Reference Sidecar

Un Reference Sidecar es un índice de los artefactos adjuntos de cada artículo. Cuando un workflow procesa un elemento de literatura y genera un resumen, lista de referencias y análisis de citas, estos artefactos se adjuntan al elemento como notas estructuradas (Zotero Notes). El sistema de Sidecar escanea estas notas y registra el estado de los artefactos (completo / parcial / ausente) en el índice.

**Ciclo de escaneo del Sidecar:** El sidecar se activa para escanear en los siguientes momentos:

- Después de que una ejecución de workflow complete y escriba artefactos
- Cuando se activa una operación explícita de actualización del sidecar
- Cuando el sistema detecta datos de sidecar obsoletos al inicio

**Tipos de artefactos:**

| Artefacto | Descripción |
|-----------|-------------|
| `digest` | Resumen del artículo (Markdown) |
| `references` | Lista de referencias (JSON) |
| `citation_analysis` | Informe de análisis de citas (JSON) |

Los datos del Sidecar sirven como entrada principal para el Índice de Referencias Canónicas — el sistema extrae registros de citas del artefacto de referencias, establece referencias canónicas y luego intenta hacerlas coincidir y vincularlas con elementos de la biblioteca.

### Flujo de datos

```text
Biblioteca de Zotero
    │
    ├──→ Ejecución de Workflow (Literature Analysis / Deep Reading)
    │         │
    │         ↓
    │   Notas de artefactos (Digest / References / Citation Analysis)
    │         │
    │         ↓
    │   Escaneo de Reference Sidecar
    │         │
    │   state/synthesis.db
    │         ├──→ Índice de Referencias Canónicas y vinculaciones
    │         ├──→ Proyecciones del grafo de citas y estado de revisión
    │         └──→ Proyecciones de conceptos, grafo de temas y etiquetas
    │
    ├──→ Aplicación de temas
    │         └──→ data/synthesis/topics/<id>/current/**
    │                   └──→ Topics y Reader
    │
    ├──→ Índice de Vector Search (derivado de fuentes seleccionadas de artículos y temas)
    │
    └──→ Intercambio duradero de WebDAV ←→ colección remota WebDAV
```

## Requisitos previos

Abra el Workbench para consultar su biblioteca. Para ejecutar un flujo de síntesis, instale el [paquete oficial](#doc/installation) y seleccione un backend compatible en los ajustes del flujo. La búsqueda vectorial utiliza su propia conexión de embeddings y su propio índice.

## Siguientes pasos

- [Panel Home](#doc/synthesis%2Fhome) — Ver la visión general de la biblioteca, el estado de sincronización y la recuperación semántica
- [Búsqueda vectorial](#doc/synthesis%2Findex-and-citation#vector-search) — Configurar el servicio de embeddings, crear el índice y ejecutar búsquedas semánticas
- [Preferencias](#doc/preferences#vector-retrieval) — Configurar conexiones de recuperación vectorial y fuentes del índice
- [Gestión de etiquetas](#doc/synthesis%2Ftags) — Gestionar el vocabulario controlado de etiquetas
- [Índice y Grafo de Citas](#doc/synthesis%2Findex-and-citation) — Conocer la indexación de referencias y las redes de citas
- [Crear síntesis de temas](#doc/synthesis%2Ftopic-synthesis) — Crear análisis temáticos
- [Centro de revisión](#doc/synthesis%2Freview) — Revisar coincidencias de citas, conceptos y propuestas del grafo de temas
- [Base de conocimiento de conceptos](#doc/synthesis%2Fconcepts) — Gestionar los conceptos fundamentales
- [WebDAV Sync](#doc/synthesis%2Fwebdav-sync) — Configurar sincronización duradera
