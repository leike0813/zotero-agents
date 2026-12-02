# Descripción general de los flujos de trabajo

## ¿Qué es un flujo de trabajo?

Los flujos de trabajo son la funcionalidad principal de Zotero Agents, que permiten combinar múltiples pasos de habilidades en pipelines de procesamiento automatizado. Un flujo de trabajo define una tarea completa: desde la recepción de datos de entrada, el procesamiento de información, hasta la generación de resultados.

## Estructura del flujo de trabajo

```
workflow.json (archivo de manifiesto)
├── manifest: declara metadatos, versión, nombre
├── parameters: define parámetros configurables
├── inputs: define tipos de entrada (adjuntos, elementos, notas, etc.)
├── hooks: scripts de hooks en JavaScript (filtrar entradas, construir solicitudes, aplicar resultados)
└── provider: especifica el tipo de backend requerido
```

### Tipos de unidades de entrada

| Tipo | Descripción |
|------|------|
| `attachment` | Archivos adjuntos de un elemento |
| `parent` | Elemento padre del elemento seleccionado |
| `child` | Elemento hijo |
| `selection` | Elemento seleccionado directamente |
| `note` | Elemento de nota |
| `generated-note` | Nota generada por un workflow |
| `digest-image-target` | Destino de imagen para representación del digest |
| `workflow` | Ámbito de procesamiento por lotes (no requiere selección) |

### Sistema de hooks

Los flujos de trabajo pueden ejecutar scripts personalizados de JavaScript en varias etapas de la ejecución:

- **validateSelection**: Filtrar y validar entradas de forma declarativa antes de que se ejecuten los hooks de JavaScript
- **preflight**: Inspeccionar la unidad de entrada resuelta, adjuntar contexto de ejecución, omitir, cortocircuitar a `applyResult` o expandir una entrada en múltiples unidades de solicitud
- **buildRequest**: Construir el contenido de la solicitud enviada al backend
- **normalizeSettings**: Normalizar la configuración del usuario
- **applyResult**: Aplicar los resultados devueltos por el backend a Zotero

## Cuatro backends de ejecución

Los flujos de trabajo se pueden ejecutar a través de cuatro tipos de backend:

| Backend | Tipo de solicitud | Caso de uso |
|---------|-------------------|-------------|
| **Skill-Runner** | `skillrunner.job.v1` / `skillrunner.sequence.v1` | Ejecución general de habilidades, admite modo interactivo |
| **ACP** | `acp.prompt.v1` / `acp.skill.run.v1` / `skillrunner.sequence.v1` | Conversación o ejecución de habilidades a través del backend ACP |
| **Generic HTTP** | `generic-http.request.v1` / `generic-http.steps.v1` | Llamadas a API HTTP |
| **Pass-through** | `pass-through.run.v1` | Operaciones puramente locales, sin backend remoto |

Los flujos con contrato de Skill-Runner pueden usar un backend Skill-Runner o ACP. Antes de enviar, selecciona backend, modelo y modo en los ajustes de ejecución del flujo.

## Paquete oficial de flujos de trabajo

Los flujos de trabajo oficiales se publican e instalan como **paquetes independientes**, desacoplados del propio complemento. Métodos de instalación:

- Menú contextual → **Zotero Agents** → **📦 Instalar paquete oficial de flujos de trabajo**
- Hacer clic en **Instalar paquete oficial de flujos de trabajo** en Preferencias

Los paquetes oficiales admiten tres canales de actualización: estable / beta / dev. El complemento busca actualizaciones automáticamente al iniciarse.

## Flujos de trabajo oficiales

El complemento incluye una serie de flujos de trabajo oficiales, agrupados por función:

### 📚 Kit de herramientas de análisis de literatura

| Flujo de trabajo | Propósito | Entrada | Backend | Docs |
|------------------|-----------|---------|---------|------|
| **Literature Analysis** ⭐ | Generar resumen, referencias, análisis de citas y puntuación del artículo a partir de PDF/MD. Puede desencadenar la regulación de etiquetas | Adjunto | Skill-Runner / ACP | [Detalles](#doc/workflows%2Fliterature-analysis) |
| **Literature Metadata Curator** | Consultar, corregir y completar metadatos bibliográficos de un elemento Zotero | Elemento padre | Skill-Runner | [Detalles](#doc/workflows%2Fliterature-metadata-curator) |
| **Literature Translator** | Traducir literatura académica con gestión de glosario y controles de calidad | Adjunto | Skill-Runner | [Detalles](#doc/workflows%2Fliterature-translator) |
| **Interactive Literature Explainer** | Preguntas y respuestas multirronda sobre literatura con evidencia de fuentes, citas y marcas de incertidumbre que puedes revisar | Adjunto | Skill-Runner / ACP | [Detalles](#doc/workflows%2Fliterature-explainer) |
| **Deep Reading** | Generar una vista HTML estructurada de lectura profunda con soporte de traducción | Adjunto | ACP | [Detalles](#doc/workflows%2Fliterature-deep-reading) |
| **Literature Search & Ingest** | Permitir que el agente busque literatura académica y la incorpore directamente en Zotero | workflow | ACP | [Detalles](#doc/workflows%2Fliterature-search-ingest) |
| **Collection Collector** | Seleccionar literatura existente de la biblioteca para una colección según un ámbito declarado | workflow | ACP | [Detalles](#doc/workflows%2Fcollection-collector) |
| **Export/Import Literature Bundle** | Exportar/importar paquetes ZIP portables de elementos Zotero con metadatos, adjuntos y notas | Elemento padre / workflow | Pass-through | [Detalles](#doc/workflows%2Fexport-import-literature-bundle) |
| **Export Research Bundle** | Ensamblar automáticamente un paquete de investigación de solo lectura para un proyecto a partir de la biblioteca y contexto Synthesis | workflow | Skill-Runner | [Detalles](#doc/workflows%2Fexport-research-bundle) |
| **Tag Auditor** | Escanear todos los elementos de la biblioteca contra el vocabulario de etiquetas controlado e informar cumplimiento | workflow | Pass-through | [Detalles](#doc/workflows%2Ftag-auditor) |
| **Tag Bootstrapper** | Crear interactivamente un vocabulario de etiquetas controlado para un dominio de investigación | workflow | Skill-Runner | [Detalles](#doc/workflows%2Ftag-bootstrapper) |
| **Tag Regulator** | Normalizar etiquetas según un vocabulario controlado e inferir nuevas etiquetas | Elemento padre | Skill-Runner | [Detalles](#doc/workflows%2Ftag-regulator) |
| **Export/Import Notes** | Exportar o importar notas de análisis con soporte para edición y reimportación | Elemento padre | Pass-through | [Detalles](#doc/workflows%2Fexport-import-notes) |
| **Add Digest Representative Image** | Añadir una imagen representativa a un digest de literatura | Elemento padre | ACP | — |

### 🛠️ Utilidades

| Flujo de trabajo | Propósito | Entrada | Backend | Docs |
|------------------|-----------|---------|---------|------|
| **MinerU PDF Parsing** | Llamar al servicio MinerU para analizar PDF en Markdown | Adjunto | Generic HTTP | [Detalles](#doc/workflows%2Fmineru) |
| **Topic Synthesis** | Pipeline de tres pasos para crear análisis e informes de síntesis temática | workflow | ACP | [Detalles](#doc/workflows%2Ftopic-synthesis) |
| **Manuscript Literature Framing** | Generar borradores LaTeX de Introducción / Trabajos relacionados | workflow | ACP | [Detalles](#doc/workflows%2Fmanuscript-literature-framing) |

### 🔧 Herramientas de depuración

| Flujo de trabajo | Propósito | Backend | Docs |
|------------------|-----------|---------|------|
| **Debug Probe** | Pruebas y diagnóstico del sistema de flujos de trabajo | Skill-Runner | [Detalles](#doc/workflows%2Fdebug-probe) |

## Próximos pasos

- [Invocación y configuración de flujos de trabajo](#doc/workflows%2Finvocation)
- [Configuración de backends](#doc/backends%2Findex) — Instrucciones detalladas para configurar backends
