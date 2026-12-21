# Cómo situar un manuscrito en la literatura

## Objetivo

Este flujo ayuda a redactar la introducción y la sección de trabajos relacionados de un artículo académico. A través del diálogo, se precisa cómo encaja el artículo en su campo, se reúne la bibliografía pertinente, se analizan posibles enfoques de redacción y se generan borradores en LaTeX.

## Cuándo utilizarlo

- Al preparar un artículo, para organizar la bibliografía que servirá de base a la redacción.
- Para precisar el lugar que ocupa el artículo en su campo y qué aporta de nuevo.
- Para generar borradores en LaTeX de la introducción y los trabajos relacionados.

## Requisitos de entrada

| Requisito | Descripción |
|---------|------|
| Unidad de entrada | `workflow` (puede ejecutarse sin seleccionar elementos) |
| Inicio | Directamente desde el panel de control |

## Etapas de ejecución

El flujo es interactivo y se desarrolla en cinco etapas.

```
1. Confirmar los datos del artículo
   └── Confirmar el título y el alcance de la investigación
       └── Precisar la revista o el foro de destino y el estilo de redacción

2. Recopilar material
   └── Buscar publicaciones pertinentes en la biblioteca de Zotero
       └── Obtener sus metadatos y los datos de las citas

3. Analizar posibles enfoques
   └── Examinar cómo encaja el artículo en su campo
       └── Identificar enfoques de redacción e hilos narrativos

4. Planificar la redacción
   └── Proponer una estructura para la introducción
       └── Organizar la sección de trabajos relacionados

5. Generar los borradores
   └── Generar el borrador de la introducción en LaTeX
       └── Generar el borrador de los trabajos relacionados en LaTeX
       └── Incluir la correspondencia entre citas y un inventario de evidencias
```

### Interacción

- Cada etapa requiere tu confirmación antes de pasar a la siguiente.
- Puedes cambiar de enfoque durante la conversación.
- Puedes seguir el progreso desde el panel de control.

## Duración estimada

La duración depende del número de intercambios y del tamaño de la biblioteca. El análisis con IA tarda entre 5 y 10 minutos aproximadamente, a los que se suma el tiempo que dediques a confirmar cada etapa.

## Resultados

Al finalizar, puedes guardar los resultados como notas en Zotero mediante el hook Apply Result o descargarlos.

| Archivo | Formato | Contenido |
|------|------|------|
| `introduction.tex` | LaTeX | Borrador de la introducción |
| `related-work.tex` | LaTeX | Borrador de la sección de trabajos relacionados |
| `framing-analysis.json` | JSON | Análisis del planteamiento del artículo desde varias perspectivas |
| `writing-plan.json` | JSON | Plan de redacción |
| `evidence-inventory.json` | JSON | Inventario de evidencias y citas |
| `citation-map.json` | JSON | Correspondencias entre citas |
| `intent-brief.json` | JSON | Resumen del lugar que ocupa el artículo en su campo |

:::tip Dónde encontrar los archivos
Los borradores en LaTeX y los demás archivos se encuentran en la **sección de archivos generados del panel de control**. Puedes incorporarlos directamente a tu manuscrito en LaTeX o exportarlos para seguir trabajando con ellos.
:::

## Parámetros

| Parámetro | Tipo | Descripción | Valor predeterminado |
|------|------|------|--------|
| `paperTitle` | string | Título del artículo | — |
| `language` | string | Idioma de salida | `auto` |
| `targetVenue` | string | Revista o foro de destino (opcional) | Vacío |
| `articleType` | string | Tipo de artículo | `original research` |
| `stylePreference` | string | Estilo de redacción preferido (opcional) | Vacío |

### Ejemplos de estilos de redacción

- `concise`: redacción concisa.
- `IEEE-like`: estilo de las publicaciones del IEEE.
- `Nature-like`: estilo de la revista *Nature*.
- `Chinese draft`: borrador en chino.

## Dependencias

- **Backend**: un backend ACP.
- **Biblioteca de Zotero**: debe contener artículos relacionados con el manuscrito.

:::tip Preparación recomendada
Para obtener mejores resultados, sigue estos pasos antes de ejecutar el flujo:

1. Reúne suficientes artículos relacionados e incorpóralos a la biblioteca.
2. Ejecuta el [análisis de literatura](#doc/workflows%2Fliterature-analysis) y el [regulador de etiquetas](#doc/workflows%2Ftag-regulator) en todos ellos.
3. Ejecuta Advance Matching en el banco de trabajo de síntesis y revisa los elementos pendientes de aprobación.
4. Crea varias [síntesis temáticas](#doc/workflows%2Ftopic-synthesis) relacionadas.
:::

## Modelo recomendado

🟡 Se recomienda un modelo con una **ventana de contexto amplia**. Para redactar la introducción y los trabajos relacionados, el modelo debe integrar resúmenes de numerosos artículos, análisis de citas y resultados de síntesis temáticas.

## Flujos de trabajo relacionados

- [Análisis de literatura](#doc/workflows%2Fliterature-analysis) — Organiza el conocimiento extraído de los artículos.
- [Síntesis temática](#doc/workflows%2Ftopic-synthesis) — Crea primero las síntesis temáticas y utiliza los resultados del análisis para redactar el artículo.
