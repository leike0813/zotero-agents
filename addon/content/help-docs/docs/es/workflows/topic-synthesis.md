# Síntesis temática

## Objetivo

Este flujo analiza de forma sistemática un conjunto de artículos relacionados y sintetiza sus resultados en tres pasos automáticos. Sigue el mismo proceso de creación de temas que el banco de trabajo de síntesis, desde la descripción inicial del tema hasta el informe de análisis completo.

## Cuándo utilizarlo

- Para elaborar un análisis de conjunto sobre una línea de investigación.
- Para construir automáticamente una taxonomía y una cronología, extraer las afirmaciones principales e identificar futuras líneas de investigación.
- Para generar un informe de síntesis estructurado.

## Requisitos de entrada

| Requisito | Descripción |
|---------|------|
| Unidad de entrada | `workflow` (puede ejecutarse sin seleccionar elementos) |
| Inicio | Desde el panel de control o el banco de trabajo de síntesis |

## Etapas de ejecución

El flujo encadena **tres habilidades**. Cada una entrega automáticamente sus resultados a la siguiente.

```
1. create-topic-synthesis-prepare
   └── Recibir la descripción inicial del tema
       └── Definir el objetivo del tema
       └── Reunir los artículos que se van a analizar
       └── Preparar el contexto del análisis

2. topic-synthesis-core-enrichment
   └── Desarrollar el análisis principal
       └── Elaborar la taxonomía (sistema de clasificación)
       └── Construir la cronología
       └── Extraer las afirmaciones
       └── Analizar futuras líneas de investigación
       └── Generar un esquema para la revisión de la literatura
       └── Completar el grafo de conocimiento

3. topic-synthesis-finalize
   └── Determinar la cobertura
       └── Resumir el contexto externo
       └── Proponer mejoras para la selección y organización del material
       └── Generar el resumen final del análisis
```

## Resultados

Al finalizar, el sistema de síntesis guarda los resultados de forma persistente. Puedes consultarlos en las vistas de temas y de grafo del banco de trabajo de síntesis.

- **Metadatos del tema**: nombre, descripción y fecha y hora de creación.
- **Taxonomía**: clasificación jerárquica del tema.
- **Cronología**: acontecimientos relevantes ordenados por fecha.
- **Afirmaciones**: afirmaciones principales extraídas de los artículos y las evidencias que las respaldan.
- **Comparaciones**: análisis comparativo según varias dimensiones.
- **Líneas futuras**: propuestas para investigaciones posteriores.
- **Cobertura**: análisis de la bibliografía que abarca la síntesis.
- **Informe**: informe del análisis de síntesis.

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/workflows/topic-synthesis_overview.webp" alt="Vista general de la síntesis temática" title="Vista general de la síntesis temática" loading="lazy" /><figcaption>Vista general de la síntesis temática</figcaption></figure>

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/workflows/topic-synthesis_taxonomy.webp" alt="Taxonomía de la síntesis temática" title="Taxonomía de la síntesis temática" loading="lazy" /><figcaption>Taxonomía de la síntesis temática</figcaption></figure>

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/workflows/topic-synthesis_claims.webp" alt="Afirmaciones de la síntesis temática" title="Afirmaciones de la síntesis temática" loading="lazy" /><figcaption>Afirmaciones de la síntesis temática</figcaption></figure>

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/workflows/topic-synthesis_compare.webp" alt="Comparaciones de la síntesis temática" title="Comparaciones de la síntesis temática" loading="lazy" /><figcaption>Comparaciones de la síntesis temática</figcaption></figure>

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/workflows/topic-synthesis_future-directions.webp" alt="Líneas futuras de la síntesis temática" title="Líneas futuras de la síntesis temática" loading="lazy" /><figcaption>Líneas futuras de la síntesis temática</figcaption></figure>

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/workflows/topic-synthesis_coverage.webp" alt="Cobertura de la síntesis temática" title="Cobertura de la síntesis temática" loading="lazy" /><figcaption>Cobertura de la síntesis temática</figcaption></figure>

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/workflows/topic-synthesis_report.webp" alt="Informe de la síntesis temática" title="Informe de la síntesis temática" loading="lazy" /><figcaption>Informe de la síntesis temática</figcaption></figure>

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/workflows/topic-synthesis_references.webp" alt="Referencias de la síntesis temática" title="Referencias de la síntesis temática" loading="lazy" /><figcaption>Referencias de la síntesis temática</figcaption></figure>

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/workflows/topic-synthesis_subgraph.webp" alt="Subgrafo de artículos de la síntesis temática" title="Subgrafo de artículos de la síntesis temática" loading="lazy" /><figcaption>Subgrafo de artículos de la síntesis temática</figcaption></figure>

## Parámetros

| Parámetro | Tipo | Descripción | Valor predeterminado |
|------|------|------|--------|
| `topicSeed` | string | Descripción inicial del tema que se quiere crear | — |
| `language` | string | Idioma de salida | `auto` |

### Valores de language

- `auto`: detección automática. Normalmente se utiliza el idioma de la interfaz del complemento.
- `zh-CN`: chino.
- `en-US`: inglés.

## Dependencias

- **Backend**: un backend ACP.
- **Sistema de síntesis**: el banco de trabajo de síntesis debe estar inicializado.
- **Artículos de la biblioteca**: conviene que la biblioteca ya contenga suficientes artículos relacionados.

:::tip Preparación recomendada
Antes de crear un tema:

1. Comprueba que has ejecutado el [análisis de literatura](#doc/workflows%2Fliterature-analysis) en todos los artículos relacionados.
2. Comprueba que también has ejecutado el [regulador de etiquetas](#doc/workflows%2Ftag-regulator) en esos artículos.
3. En la página de índice del banco de trabajo de síntesis, ejecuta **Advance Matching** para cotejar citas y eliminar duplicados.
4. Revisa todos los elementos pendientes de aprobación en la página de revisión y pulsa «Apply» para aplicar las decisiones pendientes.

La precisión de las relaciones del grafo de citas influye directamente en el cálculo de la importancia de los artículos (PageRank, puntuación de frontera, etc.). Cuanto más fiables sean esas relaciones, mejor será la vista general del tema.
:::

## Duración estimada

| Tamaño del tema | Tiempo estimado |
|---------|---------|
| Pequeño (≤10 artículos) | De 8 a 12 minutos |
| Mediano (10–30 artículos) | De 12 a 18 minutos |
| Grande (30 artículos o más) | De 18 a 25 minutos |

Si hay muchos artículos, conviene utilizar la función de actualización para ampliar la síntesis de forma incremental.

## Modelo recomendado

🔴 Se recomienda un modelo con **buena comprensión de textos y una ventana de contexto amplia**. La síntesis exige analizar en conjunto numerosos resúmenes de artículos, relaciones entre citas, etiquetas y conceptos, por lo que requiere bastante capacidad de cómputo. Si el backend admite la delegación en subagentes, el flujo puede ejecutar sus etapas con mayor eficiencia.

## Flujos de trabajo relacionados

- [Introducción al banco de trabajo de síntesis](#doc/synthesis%2Findex) — Guía de uso del banco de trabajo.
- [Cómo situar un manuscrito en la literatura](#doc/workflows%2Fmanuscript-literature-framing) — Redacta la introducción de un artículo a partir de una síntesis temática.
