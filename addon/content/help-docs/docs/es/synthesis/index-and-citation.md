# Índice y Grafo de Citas

## Superficie Index

En la página Synthesis Workbench → Index, puedes gestionar el Índice de Referencias Canónicas. La superficie Index contiene **dos sub-vistas**:

### Vista Registry

Muestra una lista de todos los artículos rastreados en la biblioteca, con cada fila mostrando un artículo y su estado de cobertura:

- **Información del artículo**: Título, autor, año
- **Cobertura**: Complete / Partial / Missing (estado de cobertura de los tres tipos de artefactos: digest, references, citation analysis)
- **Expandir fila**: Al expandirla, muestra la lista de referencias del artículo, con cada cita marcada por su estado de vinculación (unbound / candidate / accepted / rejected)
- **Filtro**: Filtrar por alcance (all / library / cited), cobertura o búsqueda

La búsqueda y los filtros se aplican a la biblioteca y al alcance seleccionados. Cada página muestra hasta 100 artículos coincidentes; las referencias expandidas no consumen plazas de página. Usa los controles de flecha inferior o introduce un número de página para navegar. El total se cuenta en segundo plano; el control de última página y el salto por número estarán disponibles cuando termine el recuento. Un indicador giratorio al final de la tabla significa que la página actual todavía se está cargando.

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/synthesis/index.webp" alt="Vista Registry del Índice de Synthesis" title="Vista Registry del Índice de Synthesis" loading="lazy" /><figcaption>Vista Registry del Índice de Synthesis</figcaption></figure>

### Vista Canonical Reference

Se muestra cuando la herramienta de indexación activa se cambia a "Revise Canonical":

- **Lista de referencias canónicas**: Registros de referencias canónicas deduplicados
- **Búsqueda y filtro**: Filtrar por estado de vinculación, visibilidad en el grafo, estado de redirección o si existen candidatos duplicados
- **Acciones**: Edición de metadatos, fusionar referencias duplicadas, crear redirecciones, ver elementos de revisión

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/synthesis/index_canonical-revision.webp" alt="Vista de revisión de referencias canónicas del Índice de Synthesis" title="Vista de revisión de referencias canónicas del Índice de Synthesis" loading="lazy" /><figcaption>Vista de revisión de referencias canónicas del Índice de Synthesis</figcaption></figure>

## Índice de Referencias Canónicas

El Índice de Referencias Canónicas es el índice central del sistema Synthesis, que realiza la deduplicación y canonización de todas las referencias de los artículos en la biblioteca. Obtiene datos de citas sin procesar del Reference Sidecar (consulta la sección "Reference Sidecar" en la [Descripción general](#doc/synthesis%2Findex)) y forma el índice mediante extracción, canonización y vinculación de coincidencias.

### Funciones

- **Búsqueda de texto completo**: Buscar en todas las referencias canonizadas
- **Edición de metadatos**: Modificar metadatos de registros de citas
- **Fusionar**: Fusionar registros de referencias duplicados (crea redirecciones automáticamente)
- **Redireccionar**: Apuntar una referencia a otro registro canónico
- **Revisar**: Ver elementos de revisión de calidad para coincidencia de citas
- **Deduplicación**: Descubrir referencias potencialmente duplicadas

### Tipos de registros de referencias

| Tipo | Descripción |
|------|-------------|
| **Bound** | Asociado con un elemento en la biblioteca de Zotero |
| **External** | Literatura conocida que no está en la biblioteca actual de Zotero |
| **Unresolved** | Extraída de referencias pero aún no identificada |

## Pipeline de coincidencia de referencias

La coincidencia de referencias es el proceso de establecer automáticamente asociaciones entre las referencias extraídas de los artículos y los elementos de la biblioteca de Zotero. El sistema utiliza un **modelo de dos etapas** para equilibrar rendimiento y precisión.

### Modelo de dos etapas

#### Etapa 1: Actualización ligera del Sidecar

Se ejecuta durante operaciones regulares (por ejemplo, después de la aplicación de un digest), escanea el estado del sidecar, compara hashes de artefactos de citas y solo procesa las referencias que han cambiado. **No ejecuta deduplicación avanzada ni construcción de índice**, solo realiza asignación canónica y vinculación ligeras.

- Activador: Después de que la ejecución del workflow complete y escriba artefactos, o mediante operación explícita de actualización
- Alcance: Incremental (solo referencias cambiadas)
- Busca coincidencias por `citeKey` o por título normalizado y año exactos.

#### Etapa 2: Coincidencia avanzada de citas

Una operación de coincidencia profunda activada explícitamente. Construye un índice completo de coincidencias de citas y ejecuta algoritmos exhaustivos de coincidencia y deduplicación.

- Inicie la coincidencia avanzada de referencias en el Workbench y confirme la ejecución.
- Alcance: Completo
- Algoritmo: Coincidencia multi-estrategia + deduplicación por agrupamiento

:::caution Nota de rendimiento
La coincidencia avanzada de citas, la actualización del índice y la reconstrucción del grafo de citas son operaciones intensivas en cómputo. Dado que Zotero utiliza una arquitectura de proceso host único, estas operaciones pueden causar breves titilaciones de la interfaz durante la ejecución. Por favor, ten paciencia. Se planea abordar este problema en una futura refactorización arquitectónica.
:::

### Estrategias de coincidencia

| Estrategia | Base de coincidencia | Confianza | Descripción |
|------------|---------------------|-----------|-------------|
| Coincidencia DOI | Identificador DOI | Determinista | Coincidencia exacta, aceptada automáticamente |
| Coincidencia arXiv | ID arXiv | Determinista | Coincidencia exacta, aceptada automáticamente |
| Similitud de título | Coincidencia difusa de títulos | Alta / Media / Baja | Utiliza títulos estandarizados y títulos compactos para el cálculo de similitud |
| Autor + Año | Nombres de autor y año de publicación | Media / Baja | Combina normalización de autores y rango de años para la coincidencia |

La coincidencia avanzada de referencias también puede usar DOI, identificadores derivados de arXiv y URL, `citeKey`, título compacto, evidencia de título/autor/año y comparaciones difusas controladas. Los hechos deterministas o de alta confianza pueden guardarse automáticamente. Los resultados bajos, sugeridos o ambiguos se convierten en propuestas de revisión. La deduplicación difusa de referencias externas solo admite revisión y no puede crear redirecciones automáticamente.

La vinculación ligera del Sidecar mantiene un alcance más estrecho. Vincula un `citeKey` normalizado exacto y único o resuelve un registro único mediante el mapa exacto de `normalized_title` más año. No realiza coincidencias por DOI, arXiv o ISBN ni ejecuta el pipeline avanzado de deduplicación.

### Niveles de confianza

| Nivel | Descripción | Acción recomendada |
|-------|-------------|-------------------|
| `deterministic` | Coincidencia determinista | Aceptar automáticamente |
| `high` | Alta confianza | Aceptable |
| `medium` | Confianza media | Se recomienda revisión |
| `low` | Baja confianza | Requiere revisión |
| `review` | Requiere juicio humano | Debe revisarse |

### Deduplicación por agrupamiento

La etapa de coincidencia avanzada realiza deduplicación por agrupamiento en las referencias canónicas. El proceso del algoritmo:

1. Construir un registro de deduplicación para cada referencia canónica (incluyendo filtrado de elegibilidad y análisis de ruido bibliográfico)
2. La comparación por pares produce aristas de clúster (coincidencia exacta de identificadores, coincidencia canónica de títulos, coincidencia difusa de títulos, etc.)
3. Las aristas se agregan en clústeres y sub-clústeres
4. Registra hechos deterministas o de alta confianza y crea propuestas de revisión para casos bajos, sugeridos o ambiguos

Las coincidencias de baja confianza (por ejemplo, `contained_extension_risk`) nunca activan redirecciones automáticas y requieren revisión del usuario. La deduplicación difusa entre referencias externas sigue siendo solo para revisión.

### Superficie de revisión

En el [Centro de revisión](#doc/synthesis%2Freview), puedes ver y procesar las propuestas de coincidencia de citas, aceptándolas o rechazándolas una por una.

## Búsqueda vectorial {#vector-search}

**Búsqueda vectorial** es la pestaña de Synthesis Workbench para recuperación semántica. En Preferences, la sección de configuración equivalente se llama **Vector Retrieval**; en Home, su tarjeta de servicio se llama **Recuperación semántica**. Las tres vistas usan la misma configuración de embeddings administrada por el Host y el mismo estado del índice publicado.

### Configurar y probar embeddings

1. Abre **Zotero → Settings → Zotero Agents → Vector Retrieval** ([Preferences](#doc/preferences#vector-retrieval)). Activa **Enable vector retrieval**.
2. Añade una conexión o selecciona una existente. Ponle un nombre que identifique el endpoint y el modelo.
3. Elige el protocolo: compatible con OpenAI, Ollama, TEI, Cohere, Voyage o Gemini.
4. Introduce la URL del servicio y el ID exacto del modelo. Puedes usar **Buscar modelos** para listar los modelos anunciados por el servicio, pero el descubrimiento no establece las dimensiones de los embeddings.
5. Configura la autenticación como ninguna, token Bearer o una cabecera personalizada. Las credenciales se guardan por separado y cifradas.
6. En **Advanced options**, define dimensiones solo cuando el servicio exija un tamaño de salida explícito. Configura prefijos opcionales para consultas y documentos, además de parámetros JSON `common`, `query` y `document`, cuando el modelo los espere.
7. En **Conexiones principal y de respaldo**, selecciona la conexión principal y añade suplentes en el orden deseado.
8. Selecciona las fuentes del índice: **Item metadata**, **Attachment full text**, **Analysis content** e **Include topic sections** según sea necesario. Para indexar solo temas, desmarca las tres fuentes de artículos.
9. Elige **Save** para guardar el borrador sin acceso a la red ni trabajo de indexación, o **Guardar y probar** para ejecutar la prueba sintética fija de consulta/documento.

Una prueba correcta registra el endpoint, la autenticación, el modelo, las dimensiones reales, los prefijos y las opciones de codificación efectivas. Una prueba fallida deja la configuración guardada y la marca como verificada pendiente. Cambiar el endpoint o la credencial invalida la prueba anterior. Cambiar opciones de codificación modifica la identidad del índice y exige una reconstrucción explícita.

### Crear, publicar y mantener el índice

1. Abre **Búsqueda vectorial** desde la pestaña de Workbench o desde la tarjeta **Recuperación semántica** de Home.
2. Expande **Detalles y mantenimiento del índice**. Compara el alcance publicado con los ajustes pendientes antes de elegir una operación.
3. Si no hay un índice utilizable publicado, elige **Crear índice**.
4. Si las identidades y alcances activos y pendientes son compatibles con el índice publicado, elige **Actualizar índice** para el trabajo incremental.
5. Si la identidad o el alcance difieren, o si cambió cualquier opción efectiva de codificación, elige **Reconstruir índice**.
6. Mientras haya trabajo en curso, usa **Cancelar** cuando deba detenerse. Si una tarea requiere continuar, usa **Continuar**. Para una tarea fallida o cancelada, usa **Reintentar**.
7. **Limpiar / reintentar candidatos** repara por separado el estado de los candidatos, sin afectar la publicación.

Las operaciones de creación y reconstrucción publican grupo de fuentes por grupo de fuentes. Los grupos compactos de metadatos y texto completo se publican de forma atómica con sus propias comprobaciones de integridad; los grupos de temas y análisis usan el mismo límite por grupo de fuentes. En un índice grande, la publicación por grupos puede prolongarse bastante después de que los primeros grupos estén disponibles. La limpieza se ejecuta como una cola posterior independiente de la publicación. Un fallo del último mantenimiento o de la limpieza no invalida por sí mismo una publicación anterior utilizable. La finalización, los huecos de cobertura, los fallos y un problema separado de la cola se informan de forma independiente.

### Consultar el índice

1. En **Búsqueda vectorial → Búsqueda semántica**, introduce una pregunta o una frase.
2. Elige **Publicaciones** o **Temas** como objetivo.
3. De forma opcional, define **Similitud coseno mínima** para filtrar resultados débiles.
4. Abre un resultado en Zotero o abre la sección correspondiente del tema en Reader.

El presupuesto de la consulta en primer plano es de cinco minutos, incluido el acceso a la cola compartida de embeddings. Dentro de ese límite, la codificación de la consulta dispone de 90 segundos, la puntuación exacta de 30 segundos y la verificación de la fuente de 30 segundos. Una fase agotada conserva las coincidencias verificadas y informa una cobertura reducida. **Contenido del índice** filtra por biblioteca, tipo de fuente y estado antes de paginar. Al expandir una fila solo se muestran rangos de fragmentos navegables para las fuentes cuyo contenido actual todavía se verifica contra el índice publicado.

## Grafo de Citas

El grafo de citas visualiza los artículos de la biblioteca y sus referencias como un grafo de red. Los datos del grafo se construyen como una proyección SQLite y pueden tolerar cierto grado de obsolescencia de datos (no es un espejo en tiempo real).

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/synthesis/citation-graph.webp" alt="Grafo de Citas de Synthesis" title="Grafo de Citas de Synthesis" loading="lazy" /><figcaption>Grafo de Citas de Synthesis</figcaption></figure>

### Tipos de nodos

| Nodo | Color | Descripción |
|------|-------|-------------|
| `library_paper` | Azul | Artículos ya en la biblioteca de Zotero |
| `external_reference` | Verde | Referencias conocidas que no están en la biblioteca |
| `unresolved_reference` | Gris | Referencias extraídas pero no identificadas |

### Información de aristas

Cada arista de citación contiene:

- **mention_count**: Número de veces que se cita
- **primary_role**: Rol de citación principal (por ejemplo, background, comparison, support, contrast)
- **aux_roles**: Lista de roles auxiliares
- **role_evidence**: Base para la determinación del rol

### Métricas del grafo

El grafo de citas puede calcular diversas métricas para ayudar a identificar artículos fundamentales y trabajos influyentes:

| Métrica | Descripción |
|---------|-------------|
| **Citation Count** | Número total de veces que un artículo es citado |
| **PageRank** | Puntuación de importancia del nodo basada en la estructura del grafo |
| **Foundation Score** | Grado en que sirve como trabajo fundamental en el campo |
| **Frontier Score** | Grado en que representa trabajo de frontera |

### Disposiciones de visualización

| Disposición | Descripción | Caso de uso |
|-------------|-------------|-------------|
| **Force (Force-Directed)** | Disposición ForceAtlas2 (Rust) | Explorar la estructura general |
| **Radial** | Expandir alrededor de un nodo seleccionado | Analizar la red de citas de un artículo |
| **Components** | Agrupar por componentes conectados | Descubrir clústeres de citas independientes |

### Operaciones interactivas

- **Zoom / Pan**: Navegar libremente por el grafo
- **Hover**: Ver etiquetas de nodos e información básica
- **Click Node**: Abrir el artículo correspondiente en Zotero
- **Filtro**: Filtrar las citas mostradas por rol, tema o tipo de nodo
- **Alternar citas de baja señal**: Mostrar/ocultar aristas con bajo recuento de citas
- **Control deslizante de profundidad**: Controlar la profundidad de expansión de la red de citas

### Filtrado por temas

Puedes filtrar el grafo de citas por tema para mostrar solo los artículos y relaciones de citación relacionados con temas específicos. Los alcances de los temas se muestran en el grafo con diferentes colores y agrupaciones.

## Siguientes pasos

- [Centro de revisión](#doc/synthesis%2Freview) — Revisar propuestas de coincidencia de citas y deduplicación
- [Crear síntesis de temas](#doc/synthesis%2Ftopic-synthesis) — Crear análisis temáticos basados en redes de citas
- [Panel Home](#doc/synthesis%2Fhome) — Ver métricas de estadísticas de la biblioteca
- [Búsqueda vectorial](#doc/synthesis%2Findex-and-citation#vector-search) — Configurar embeddings, crear el índice y buscar artículos y Topics
- [WebDAV Sync](#doc/synthesis%2Fwebdav-sync) — Sincronizar datos de vinculación de citas entre dispositivos
