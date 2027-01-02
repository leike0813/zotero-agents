<!-- hero banner -->
<p align="center">
  <img src="assets/poster.png" alt="Zotero Agents" width="600" />
</p>

<p align="center">
  <img src="addon/content/icons/icon_full.png" alt="Zotero Agents" width="96" />
</p>

<h1 align="center">Zotero Agents</h1>

<p align="center">
  <a href="https://github.com/leike0813/zotero-agents/releases"><img src="https://img.shields.io/github/v/release/leike0813/zotero-agents?style=flat-square" alt="Versión de GitHub" /></a>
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
  <strong>Español</strong> ·
  <a href="README-ptBR.md">Português</a> ·
  <a href="README-koKR.md">한국어</a> ·
  <a href="README-itIT.md">Italiano</a> ·
  <a href="README-ruRU.md">Русский</a> ·
  <a href="https://leike0813.github.io/zotero-agents/">Documentación</a> ·
  <a href="https://github.com/leike0813/zotero-agents">GitHub</a> ·
  <a href="https://gitee.com/leike0813/zotero-agents">Gitee</a>
</p>

> **Historial del repositorio:** Zotero Agents se llamaba antes **Zotero Skills**. El repositorio anterior permanece en https://github.com/leike0813/Zotero-Skills para las versiones históricas y los registros de migración.

---

<p align="center">
  <strong>Su biblioteca de Zotero, impulsada por agentes de IA.</strong><br/>
  <sub>Convierta la búsqueda, lectura, curación y síntesis de literatura, y la preparación de la escritura, en conocimiento de investigación auditable y reutilizable.</sub>
</p>

<p align="center">
  <a href="https://leike0813.github.io/zotero-agents/getting-started">
    <img src="https://img.shields.io/badge/Quick_Start-4_steps-2ea44f?style=for-the-badge" alt="Inicio rápido" />
  </a>
  &nbsp;
  <a href="https://github.com/leike0813/zotero-agents/releases">
    <img src="https://img.shields.io/badge/Download-Latest_Release-0366d6?style=for-the-badge" alt="Descargar" />
  </a>
</p>

---

Zotero Agents lleva los agentes de IA directamente a Zotero como un banco de trabajo de investigación de extremo a extremo. Los artículos dejan de ser PDF dispersos: cada pasada de lectura, cada coincidencia de citas, cada decisión sobre etiquetas y cada revisión de temas se acumula en su biblioteca como evidencia estructurada e inspeccionable.

Usted mantiene el criterio de investigación mientras los agentes se encargan del trabajo pesado. Ejecute **Análisis de literatura** para generar en una sola pasada un resumen estructurado, una tabla de referencias, un análisis de citas y una puntuación del artículo; use **Búsqueda e importación de literatura** para descubrir y filtrar artículos candidatos y añadirlos tras su aprobación; normalice etiquetas y repare los metadatos bibliográficos según las reglas de la biblioteca; abra **Lectura profunda** para obtener vistas interactivas de lectura detallada en HTML; y ejecute **Planificador de temas** más **Síntesis de temas** para convertir los trabajos fundacionales, los métodos competidores y las lagunas abiertas en informes estructurados y diapositivas de presentación.

Cuatro subsistemas impulsan el complemento:

| 🔧 | 💬 | 🔬 | 🔌 |
|:--:|:--:|:--:|:--:|
| **Flujos de trabajo conectables** | **Barra lateral y espacio de trabajo del asistente** | **Banco de trabajo de Synthesis** | **Ecosistema Host Bridge** |
| Paquetes de flujos de trabajo desacoplados que se instalan de forma independiente del núcleo del complemento y admiten agente integrado, ACP, Skill-Runner, HTTP y pasos locales | Converse con los agentes mediante el agente integrado o ACP sobre el contexto en vivo de la biblioteca, supervise las ejecuciones de skills, cambie entre modelos agrupados y apruebe las acciones de escritura | Sidecar nativo basado en Rust para grafos de citas, referencias canónicas, conceptos, etiquetas, informes y diapositivas de temas, además de búsqueda vectorial opcional | CLI `zotero-bridge`, servidor MCP, skills de Library Agent incluidas y perfil Hermes Librarian para la automatización externa |

---

## Navegación rápida

| Quiero... | Empiece aquí |
| --- | --- |
| Instalar y ejecutar mi primer flujo de trabajo | → [Inicio rápido en 4 pasos](#inicio-rápido-en-4-pasos) |
| Procesar artículos (resúmenes, puntuaciones, traducción, lectura profunda) | → [Flujos de trabajo principales](#flujos-de-trabajo-principales) · [Catálogo completo de flujos de trabajo oficiales](#catálogo-completo-de-flujos-de-trabajo-oficiales) |
| Crear grafos de citas, conceptos, búsqueda vectorial y revisiones de temas | → [Banco de trabajo de Synthesis](#banco-de-trabajo-de-synthesis) |
| Conversar con agentes sobre mi biblioteca dentro de Zotero | → [Espacio de trabajo del asistente y barra lateral](#espacio-de-trabajo-del-asistente-y-barra-lateral) |
| Conectar agentes externos (CLI, MCP, Library Agent, Hermes) | → [Host Bridge, MCP y agentes externos](#host-bridge-mcp-y-agentes-externos) |
| Comparar motores de agentes y costes de tokens | → [Motores de IA y costes](#motores-de-ia-y-costes) |
| Entender la arquitectura o contribuir | → [Resumen de la arquitectura](#resumen-de-la-arquitectura) · [Documentación para desarrolladores](#documentación-para-desarrolladores) |
| Leer el manual de usuario completo (9 idiomas) | → [Sitio de documentación](https://leike0813.github.io/zotero-agents/) |

---

## Instalación y requisitos del sistema

### Requisitos del sistema

- [Zotero 7, 9 o 10](https://www.zotero.org/download/) (`≥ 7.0`)
- **Agente integrado (recomendado)**: use un plan de ChatGPT o la clave API de un servicio de modelos directamente en Zotero; no hace falta instalar un CLI de agente local ni un servicio de backend aparte
- **Backend ACP (opcional)**: cualquier CLI de agente compatible con ACP instalada localmente, o Node.js/npm para los preajustes lanzados con `npx`
- **Backend Skill-Runner (opcional)**: una instancia de [Skill-Runner](https://github.com/leike0813/Skill-Runner) en ejecución (se recomienda Docker)
- **Análisis de PDF con MinerU (opcional)**: un token de API de [MinerU](https://mineru.net) (o un endpoint HTTP compatible autoalojado)

> **Compatibilidad de versiones de Zotero:** el manifiesto de producción está dirigido a Zotero 7 a 10. Las puertas automatizadas con hosts reales verifican versiones representativas fijadas — **7.0.32**, **9.0.6** y **10.0.1** — en Windows x64 y Linux x64. macOS Intel y Apple Silicon ejecutan pruebas de humo de Zotero 10 con XPI formal como evidencia no bloqueante. Las puertas de versiones representativas verifican esas compilaciones exactas y no todas las versiones de parche históricas.
>
> El manifiesto de desarrollo admite Zotero 11. Falta validar la versión 11.0.1. El complemento publicado y los flujos oficiales aún requieren Zotero 10 o anterior.

### Tipos de backend

| Tipo de backend | Recomendación | Caso de uso | Configuración |
| --- | --- | --- | --- |
| **Agente integrado** | 🥇 Primera opción | Conecte un plan de ChatGPT o la clave API de un servicio de modelos en Zotero; úselo para conversar y ejecutar flujos compatibles sin instalar un CLI local | Configuración → Zotero Agents → **Abrir ajustes del agente integrado** (o Gestor de backends → Built-in Agent) |
| **ACP** | Opción externa | Conexión directa a CLIs de agentes locales mediante **38 preajustes integrados** (OpenCode, Codex, Claude Code, Gemini CLI, Hermes, Qwen Code, Copilot, Kilo, Cursor, etc.), con caché gestionada de `npx` y entornos aislados opcionales | Gestor de backends → ACP → **Añadir desde preajuste** |
| **Skill-Runner (Docker)** | Opción externa persistente | Servicio en segundo plano persistente y desacoplado del ciclo de vida de Zotero; permite compartirlo en la LAN | Despliegue con Docker Compose y añada la URL base en el Gestor de backends |
| **Skill-Runner (local en un clic)** | Alternativa local | Se inicia y detiene con Zotero; al cerrar Zotero se terminan los trabajos en curso | Despliegue en un clic desde la Configuración |

> El agente integrado usa su plan de ChatGPT o la clave API de un servicio de modelos, por lo que se aplican las condiciones del proveedor. Hay dos tipos de backend adicionales que requieren una configuración mínima o nula: **HTTP genérico** (usado por los flujos de trabajo de API HTTP como **MinerU**, con un preajuste integrado `MinerU Official`) y **Pass-Through** (operaciones puramente locales como la exportación e importación de notas, la transferencia de paquetes y la auditoría de etiquetas).

---

## Inicio rápido en 4 pasos

### 1️⃣ Instalar el complemento

Descargue el archivo `.xpi` desde [Releases](https://github.com/leike0813/zotero-agents/releases) → Zotero `Herramientas` → `Complementos` → ⚙️ → `Instalar complemento desde archivo…` → reinicie Zotero.

### 2️⃣ Instalar los paquetes oficiales de flujos de trabajo

El complemento se distribuye como un núcleo de ejecución sin lógica de negocio predefinida. Instale el paquete oficial de contenido justo después de la configuración:

- Haga clic derecho en cualquier elemento de Zotero → `Zotero Agents` → **Instalar paquete oficial de flujos de trabajo**
- También puede instalarlo o actualizarlo en cualquier momento desde `Zotero → Configuración → Zotero Agents`

Los paquetes oficiales se distribuyen de forma independiente por tres canales de publicación (`stable` / `beta` / `dev`), y el complemento busca actualizaciones de paquetes automáticamente al iniciarse.

### 3️⃣ Configurar un backend

**Opción A — Agente integrado (recomendado)**

Abra `Zotero → Configuración → Zotero Agents` → **Abrir ajustes del agente integrado** (o `Herramientas → Gestor de backends → Built-in Agent`). Elija **Usar un plan de ChatGPT** y complete el inicio de sesión en el navegador y la confirmación del plan, o elija **Usar una clave API de un servicio de modelos**, seleccione el servicio y guarde su clave API. Añada un modelo si es necesario, elija el modelo predeterminado para conversaciones y Skill Runs y cierre la configuración. No necesita instalar un CLI de agente local.

**Opción B — Conectar un agente ACP externo**

Abra `Herramientas` → `Gestor de backends` → pestaña **ACP** → **Añadir desde preajuste** → elija su agente (por ejemplo OpenCode, Codex, Claude Code, Gemini CLI o Kilo Code) → active `Use npx` o `Isolated environment` si lo desea → **Guardar**.

**Opción C — Configurar MinerU para PDF → Markdown (opcional, recomendado)**

Regístrese en [mineru.net](https://mineru.net) para obtener un token de API → `Herramientas` → `Gestor de backends` → pestaña **HTTP genérico** → **Añadir perfil Generic HTTP desde preajuste** → seleccione `MinerU Official` → pegue su token → **Guardar**.

**Opción D — Skill-Runner con Docker (para ejecución persistente en segundo plano)**

Siga la [guía de despliegue persistente con Docker](https://leike0813.github.io/zotero-agents/backends/skill-runner#recommended-docker-persistent-deployment) y añada la URL base de la instancia en la pestaña **SkillRunner** del Gestor de backends.

### 4️⃣ Inicie su primera conversación y flujo de trabajo

Abra la barra lateral desde la barra de herramientas o `Herramientas → Abrir barra lateral`, mantenga **Conversaciones** seleccionado y pregunte a **Zotero Agent** sobre el elemento actual o la biblioteca. Si no hay un modelo utilizable configurado, haga clic en **Configurar** para abrir los ajustes del agente integrado.

Después, haga clic derecho en un artículo (o en su adjunto Markdown) → `Zotero Agents` → **Análisis de literatura**. Antes de enviar, confirme el backend y el modelo en la configuración de ejecución. Si no se eligió un backend de forma explícita, los flujos compatibles con el agente integrado lo prefieren cuando hay un modelo utilizable; los backends externos guardados o elegidos explícitamente siguen disponibles. Si no hay un modelo utilizable, abra la configuración desde el flujo y vuelva sin perder su borrador. Al terminar, aparecen cuatro notas estructuradas bajo el elemento: **Resumen**, **Referencias**, **Análisis de citas** y **Puntuación de literatura**.

> Recorrido completo de incorporación: [Guía de inicio](https://leike0813.github.io/zotero-agents/getting-started).

---

## Flujos de trabajo principales

Flujos de trabajo cotidianos que se lanzan desde el menú contextual de Zotero o desde el Dashboard:

| Flujo de trabajo | Qué hace | Activación |
| --- | --- | --- |
| **Análisis de literatura** ⭐ | Genera las notas **Resumen**, **Referencias**, **Análisis de citas** y **Puntuación de literatura**; puede encadenar con el Regulador de etiquetas | Clic derecho en el artículo / `.md` → `Análisis de literatura` |
| **Explicador de literatura** | Preguntas y respuestas multiturno sobre un artículo, respaldadas por evidencia de origen, citas en línea e indicadores explícitos de incertidumbre; guarda notas de estudio cuando se le pide | Clic derecho en el artículo → `Explicador de literatura` |
| **Lectura profunda de literatura** | Genera un documento HTML interactivo e independiente de lectura detallada con análisis por secciones, conceptos, citas y enriquecimiento opcional de la biblioteca | Clic derecho en el artículo → `Lectura profunda` |
| **Traducción de literatura** | Traduce artículos académicos con control de glosario y puertas de calidad, preservando la estructura | Clic derecho en el artículo → `Traducción de literatura` |
| **Curar metadatos de literatura** | Audita y repara los metadatos bibliográficos usando identificadores y evidencia de búsqueda académica | Clic derecho en el elemento → `Curar metadatos de literatura` |
| **Búsqueda e importación de literatura** | Busca en fuentes académicas, filtra los candidatos con su revisión e importa en Zotero los artículos aprobados | Dashboard → `Búsqueda e importación de literatura` |
| **Inicializador / Regulador / Auditor de etiquetas** | Crea un vocabulario controlado de etiquetas, infiere y normaliza las etiquetas de cada elemento y audita el cumplimiento en toda la biblioteca | Dashboard / clic derecho en el elemento |
| **Planificador de temas y síntesis de temas** | Planifica incrementalmente los temas de la biblioteca, ejecuta la secuencia de síntesis de 3 pasos (Preparar → Análisis central → Finalizar) y actualiza los temas cuando cambian los artículos | Dashboard → `Planificador de temas` / `Crear síntesis de tema` o `Actualizar síntesis de tema` |
| **Enmarcado de literatura del manuscrito y paquete de investigación** | Genera borradores LaTeX de introducción y trabajos relacionados o exporta un paquete de investigación portátil con informes, fuentes y evidencia | Dashboard → `Enmarcado de literatura del manuscrito` / `Exportar paquete de investigación` |
| **Análisis de PDF con MinerU** | Convierte los adjuntos PDF en Markdown estructurado e imágenes extraídas | Clic derecho en el PDF → `MinerU` |
| **Transferencia de notas y paquetes bibliográficos** | Exporta e importa notas Markdown editables o traslada elementos principales completos, adjuntos, notas y cargas útiles entre instancias de Zotero mediante ZIP | Clic derecho en los elementos / menú de flujos de trabajo |

> **Sobre las notas generadas:** las notas de Análisis de literatura se generan a partir de cargas útiles estructuradas almacenadas junto al elemento. Editar directamente el HTML de la nota no actualiza la carga útil subyacente: use **Exportar notas** → editar el Markdown → **Importar notas** para mantener ambos sincronizados.

<p align="center">
<table>
<tr>
<td width="33%" align="center"><img src="assets/literature-analysis_digest.png" alt="Nota de resumen" width="100%" /><br/><sub>Resumen — Sinopsis del artículo</sub></td>
<td width="33%" align="center"><img src="assets/literature-analysis_references.png" alt="Nota de referencias" width="100%" /><br/><sub>Referencias — Bibliografía</sub></td>
<td width="33%" align="center"><img src="assets/literature-analysis_citation-analysis.png" alt="Nota de análisis de citas" width="100%" /><br/><sub>Análisis de citas — Perspectivas de citación</sub></td>
</tr>
</table>
</p>

---

## Flujo de investigación recomendado

Para pasar de PDF sin procesar a una revisión estructurada, ejecute los pasos en orden:

### 1. Definir el vocabulario controlado

Comience con el **Inicializador de etiquetas** para que las siguientes ejecuciones de análisis asignen los artículos a una taxonomía coherente:

```text
Dashboard → Inicializador de etiquetas → Defina interactivamente con el agente el vocabulario de etiquetas de su dominio
```

### 2. Importar, limpiar y analizar artículos

**Análisis de literatura** crea los artefactos estructurados que alimentan todas las funciones de síntesis posteriores:

```text
Añadir PDF (o descubrir en lote mediante Búsqueda e importación de literatura)
  → Clic derecho en los elementos → Curar metadatos de literatura (limpieza opcional de metadatos)
  → Clic derecho en el PDF → MinerU (PDF → Markdown para obtener la mejor calidad de extracción)
  → Clic derecho en el artículo → Análisis de literatura
     ├── Resumen + Referencias + Análisis de citas + Puntuación de literatura
     └── El Regulador de etiquetas se ejecuta automáticamente cuando está activado
```

### 3. Resolver citas y construir el grafo de citas

Una vez analizado un lote de artículos:

```text
Banco de trabajo de Synthesis → Índice
  → Actualizar el sidecar de referencias y ejecutar la coincidencia avanzada (deduplicación de citas)
  → Abrir Revisión para aprobar o rechazar las coincidencias inciertas y, después, aplicar las decisiones
  → Abrir Grafo para inspeccionar la red de citas, PageRank y las puntuaciones de frontera
```

### 4. Planificar y sintetizar temas

Organice el corpus analizado en temas y genere informes de síntesis en profundidad:

```text
Dashboard → Planificador de temas (opcional: agrupar la biblioteca en temas planificados y relaciones del grafo de temas)
  → Dashboard → Crear síntesis de tema (o Actualizar síntesis de tema cuando lleguen nuevos artículos)
  → El agente ejecuta Preparar → Análisis central → Finalizar
  → Abrir Banco de trabajo de Synthesis → Temas → Lector / Diapositivas del tema
```

<p align="center">
  <img src="assets/topic-synthesis_overview.png" alt="Síntesis de tema — Página de resumen" width="640" />
</p>

### 5. Redactar o empaquetar los resultados de investigación

```text
Seleccionar los artículos analizados y los temas
  → Dashboard → Enmarcado de literatura del manuscrito → Generar borradores LaTeX de introducción y trabajos relacionados
  → O ejecutar Exportar paquete de investigación → Exportar un paquete autocontenido con informes, metadatos y evidencia de origen
```

### Más escenarios

<details>
<summary><b>Preguntas en profundidad sobre un artículo — Explicador de literatura</b></summary>

Haga clic derecho en un artículo → `Explicador de literatura`. La barra lateral abre una sesión interactiva cuyas respuestas se fundamentan en evidencia de origen con indicadores explícitos de incertidumbre. Cuando termine, pida al agente que guarde la sesión como nota de estudio.

</details>

<details>
<summary><b>Chat libre con el contexto de la biblioteca en vivo — Chat ACP</b></summary>

Seleccione uno o varios elementos → abra la pestaña **Chat ACP** de la barra lateral → elija cualquier backend ACP y modelo configurados → formule preguntas sobre los elementos seleccionados o sobre el conjunto de la biblioteca. Host Bridge proporciona automáticamente el contexto estructurado.

</details>

<details>
<summary><b>Búsqueda semántica e híbrida en artículos y temas — Búsqueda vectorial</b></summary>

Configure un proveedor de embeddings en `Configuración → Zotero Agents` (6 protocolos, 13 preajustes, incluidos servicios compatibles con OpenAI y modelos Qwen3 locales) → abra `Banco de trabajo de Synthesis → Búsqueda vectorial` → cree el índice vectorial y busque artículos o secciones de temas de forma semántica.

</details>

<details>
<summary><b>Curar colecciones y auditar el cumplimiento de etiquetas</b></summary>

Use **Recolector de colección** para vincular los artículos de la biblioteca con el alcance semántico de una colección mediante revisión humana, y ejecute **Auditor de etiquetas** en cualquier momento para inspeccionar el cumplimiento del vocabulario en toda la biblioteca sin modificar los metadatos.

</details>

---

## Catálogo completo de flujos de trabajo oficiales

<details>
<summary>Desplegar los 21 flujos de trabajo oficiales + Sonda de depuración</summary>

Los flujos de trabajo que usan el contrato de Skill-Runner pueden ejecutarse en **backends del agente integrado, ACP o Skill-Runner**: elija el backend, el modelo y el modo en la configuración de ejecución antes de enviarlo. La columna «Backend» siguiente muestra las opciones externas de cada flujo de trabajo.

### Procesamiento de literatura

| Flujo de trabajo | Backend | Descripción |
| --- | --- | --- |
| **Análisis de literatura** ⭐ | `ACP / Skill-Runner` | Genera notas de Resumen, Referencias, Análisis de citas y Puntuación de literatura; opcionalmente encadena con el Regulador de etiquetas |
| **Explicador de literatura** | `ACP / Skill-Runner` | Preguntas y respuestas multiturno con estado, verificación de evidencia y generación de notas de estudio |
| **Lectura profunda de literatura** | `ACP / Skill-Runner` | Genera un documento HTML interactivo e independiente de lectura detallada con conceptos, citas y enriquecimiento opcional de la biblioteca |
| **Traducción de literatura** | `ACP / Skill-Runner` | Traduce literatura académica con gestión de glosarios y preservación de la estructura |
| **Curar metadatos de literatura** | `ACP / Skill-Runner` | Audita y repara los metadatos bibliográficos usando identificadores y evidencia de búsqueda académica |
| **Búsqueda e importación de literatura** | `ACP / Skill-Runner` | Busca en fuentes académicas, revisa candidatos, investiga los artículos aprobados y los importa en Zotero |
| **MinerU** | `HTTP genérico` | Convierte los adjuntos PDF en Markdown estructurado y artefactos de imagen |

### Síntesis y redacción

| Flujo de trabajo | Backend | Descripción |
| --- | --- | --- |
| **Planificador de temas** | `ACP / Skill-Runner` | Organiza incrementalmente la literatura de la biblioteca en temas planificados y relaciones del grafo de temas |
| **Crear síntesis de tema** | `ACP / Skill-Runner` | Secuencia de 3 pasos (Preparar → Análisis central → Finalizar) que crea una síntesis de tema estructurada |
| **Actualizar síntesis de tema** | `ACP / Skill-Runner` | Actualiza incrementalmente una síntesis de tema existente a partir del alcance actual y los cambios de la biblioteca |
| **Enmarcado de literatura del manuscrito** | `ACP / Skill-Runner` | Genera interactivamente borradores LaTeX de introducción y trabajos relacionados a partir de los temas y la evidencia seleccionados |
| **Exportar paquete de investigación** | `ACP / Skill-Runner` | Ensambla un paquete de investigación portátil con informes de temas, metadatos, fuentes principales y cargas útiles de análisis |

### Curación y utilidades

| Flujo de trabajo | Backend | Descripción |
| --- | --- | --- |
| **Inicializador de etiquetas** | `ACP / Skill-Runner` | Crea interactivamente un vocabulario controlado de etiquetas a partir de la evidencia de la biblioteca |
| **Regulador de etiquetas** | `ACP / Skill-Runner` | Normaliza las etiquetas existentes según el vocabulario controlado y propone nuevas etiquetas para su revisión |
| **Auditor de etiquetas** | `Pass-Through` | Audita las etiquetas de la biblioteca frente al vocabulario controlado sin modificar los metadatos |
| **Recolector de colección** | `ACP / Skill-Runner` | Encuentra artículos de la biblioteca que coinciden con el significado de una colección y añade a ella las coincidencias aprobadas |
| **Agregar imagen representativa al resumen** | `Pass-Through` | Elige una imagen de la literatura analizada y la adjunta como figura representativa del resumen |
| **Exportar notas** | `Pass-Through` | Exporta las notas de análisis generadas en Zotero a archivos Markdown externos editables |
| **Importar notas** | `Pass-Through` | Importa archivos de análisis externos editados y actualiza sus notas generadas en Zotero |
| **Exportar paquete bibliográfico** | `Pass-Through` | Exporta los elementos principales, colecciones o bibliotecas seleccionados, junto con sus grafos de elementos secundarios y sus cargas útiles, en un único ZIP portátil |
| **Importar paquete bibliográfico** | `Pass-Through` | Valida un ZIP de paquete bibliográfico y reconcilia sus elementos, adjuntos y notas en la biblioteca de destino |

### Diagnóstico

| Flujo de trabajo | Backend | Descripción |
| --- | --- | --- |
| **Sonda de depuración** | Múltiples | Conjunto de sondas de diagnóstico que verifican los traspasos de secuencia, los contratos de aplicación, las opciones interactivas, la cola del host y la conectividad con Host Bridge |

</details>

---

## Banco de trabajo de Synthesis

Los flujos de trabajo principales le ayudan a analizar artículos individuales; el **Banco de trabajo de Synthesis** organiza esos resultados en una capa de conocimiento persistente y consultable.

En segundo plano, Synthesis se ejecuta sobre un **sidecar nativo de Rust** incluido directamente en el XPI universal para siete plataformas. Las operaciones pesadas —escaneos de referencias, reconstrucciones de grafos, indexación vectorial y sincronización WebDAV— se ejecutan fuera del hilo de interfaz de Zotero como **Operaciones de mantenimiento públicas** duraderas, con controles explícitos de progreso, cancelación, reintento y recuperación. Tras un reinicio, el trabajo pendiente espera una continuación explícita en lugar de repetir a ciegas los efectos secundarios externos.

El banco de trabajo se abre como una pestaña de espacio de trabajo completa con **8 superficies de navegación** más el **Lector de temas**:

| Superficie | Función |
| --- | --- |
| **Inicio** | Vista general de la biblioteca: tarjetas de perspectivas, estado de sincronización y mantenimiento, resumen de revisión y temas activos |
| **Temas** | Gestión de temas (crear / actualizar / explorar / buscar) en vistas de grafo, cuadrícula y lista |
| **Conceptos** | Base de conocimiento de conceptos en cuatro capas (concepto / sentido / alias / relación), superponible en los grafos de temas y en el lector |
| **Grafo** | Visualización del grafo de citas (diseños dirigido por fuerzas / radial / por componentes) con filtrado por tema, métricas de centralidad y frontera, y exportación HTML independiente |
| **Índice** | Índice de referencias canónicas: registro de artículos, vinculaciones de citas, búsqueda global y operaciones de fusión, deduplicación y redirección |
| **Búsqueda vectorial** | Recuperación semántica e híbrida opcional en artículos y secciones de temas, respaldada por conexiones de embeddings configurables (6 protocolos, 13 preajustes, incluidos modelos Qwen3 locales) |
| **Etiquetas** | Gestión del vocabulario controlado de etiquetas y aprobación de propuestas de etiquetas de IA (Promocionar / Descartar) |
| **Revisión** | Cola de revisión unificada para coincidencias de citas, propuestas de conceptos y relaciones del grafo de temas (aceptar / rechazar / aplicar en lote) |

Al abrir cualquier tema se entra en el **Lector de temas**, que ofrece 8 secciones estructuradas (*Resumen*, *Taxonomía*, *Afirmaciones*, *Comparar*, *Direcciones futuras*, *Cobertura*, *Referencias*, *Informe*), un modo de presentación **Diapositivas del tema** y **exportaciones HTML y de diapositivas independientes** para compartir el contenido fuera de Zotero.

El banco de trabajo también incluye la **sincronización WebDAV de paquetes duraderos**, que intercambia recursos estructurados deterministas (vocabularios de etiquetas, síntesis de temas, bases de conocimiento de conceptos y vinculaciones aprobadas) entre dispositivos sin replicar la base de datos SQLite activa.

<table>
<tr>
<td width="50%"><img src="assets/home.png" alt="Inicio del Banco de trabajo de Synthesis" width="100%" /></td>
<td width="50%"><img src="assets/citation-graph.png" alt="Grafo de citas" width="100%" /></td>
</tr>
</table>

---

## Espacio de trabajo del asistente y barra lateral

Colabore con los agentes sin salir de Zotero mediante tres modos de interacción unificados, con un **selector de modelos agrupado y con búsqueda que admite favoritos por backend**, **modo de ejecución silenciosa**, encabezados de estado plegables y aprobaciones estructuradas de permisos de escritura:

<table>
<tr>
<td width="33%" align="center"><img src="assets/acp-chat.png" alt="Chat ACP" width="100%" /><br/><sub>💬 Chat ACP — Conversación persistente con el contexto de la biblioteca en vivo</sub></td>
<td width="33%" align="center"><img src="assets/acp-skills.png" alt="Skills ACP" width="100%" /><br/><sub>⚙️ Skills ACP — Ejecuciones de flujos de trabajo de agentes locales de extremo a extremo con transcripciones y aprobaciones</sub></td>
<td width="33%" align="center"><img src="assets/skillrunner-tab.png" alt="SkillRunner" width="100%" /><br/><sub>🔧 SkillRunner — Supervise e interactúe con las ejecuciones alojadas de Skill-Runner</sub></td>
</tr>
</table>

---

## Host Bridge, MCP y agentes externos

Cuando Zotero se inicia, el complemento aloja un servicio local **Host Bridge** para que los agentes externos (Codex, OpenCode, Claude Code, Hermes, scripts personalizados o ejecutores de automatización) puedan leer su biblioteca, consultar los índices de Synthesis y lanzar flujos de trabajo de forma segura.

| Capacidad | Descripción |
| --- | --- |
| **Acceso a la biblioteca y al texto completo** | Lectura de elementos, notas, adjuntos, etiquetas y colecciones, búsqueda léxica y adquisición autorizada de texto completo |
| **Control de flujos de trabajo y colas** | Descubrir, validar, lanzar y supervisar flujos de trabajo de Zotero mediante la cola nativa del host |
| **Consultas de Synthesis** | Consultar grafos de citas, referencias canónicas, conceptos, temas, etiquetas y evidencia léxica y semántica |
| **Servidor MCP** | Servidor MCP integrado que replica **100 capacidades públicas** como herramientas estructuradas para clientes ACP y MCP |
| **CLI nativa (`zotero-bridge`)** | **146 subcomandos** distribuidos como binarios Rust precompilados para 7 plataformas (`win32-x64`, `darwin-x64`, `darwin-arm64`, `linux-x86`, `linux-x64`, `linux-arm`, `linux-arm64`) |
| **Seguridad local** | Autenticación por token + aprobación de escritura en Zotero + identificadores con ámbito; su biblioteca permanece local |

```mermaid
graph TD
    Agent([Agentes externos <br/> Codex / Claude Code / OpenCode / Hermes / CLI]) <-->|"CLI zotero-bridge / HTTP / MCP (token + aprobación)"| HB[Host Bridge <br/> localhost:port]

    subgraph Zotero [Proceso host de Zotero]
        HB --> API[API de biblioteca y cola <br/> elementos / notas / adjuntos / flujos de trabajo]
        HB --> Synth[Sidecar nativo de Synthesis <br/> grafo / referencias / conceptos / temas / búsqueda]
        HB --> MCP[Servidor MCP <br/> 100 capacidades públicas replicadas]
    end

    style Agent fill:#f9f,stroke:#333,stroke-width:2px
    style HB fill:#bbf,stroke:#333,stroke-width:2px
    style Zotero fill:#f5f5f5,stroke:#999,stroke-width:1px,stroke-dasharray: 5 5
```

### Superficies de tres capas para agentes

Host Bridge publica una arquitectura de skills por capas para que los agentes externos se integren en el nivel exacto de autonomía que usted desee:

| Capa | Superficie | Rol |
| --- | --- | --- |
| **Mínima** | [`zotero-bridge-cli`](https://leike0813.github.io/zotero-agents/backends/host-bridge) | CLI nativa `zotero-bridge` + contratos de comandos legibles por máquina sin conexión (`surface describe` / `surface search`) |
| **Genérica** | [`zotero-library-agent`](https://leike0813.github.io/zotero-agents/backends/zotero-library-agent) | Seis skills de tareas incluidas en el XPI (coordinador `library-agent` + `query`, `acquisition`, `analysis`, `synthesis`, `curation`) |
| **Alojada** | [`zotero-librarian`](https://leike0813.github.io/zotero-agents/backends/hermes-profiles) | Perfil residente de Hermes con caché y registro local, supervisión de ejecuciones vigiladas, notificaciones y mantenimiento programado |

---

## Motor de flujos de trabajo conectable

El complemento en sí es un **núcleo de ejecución genérico**: todos los flujos de trabajo de dominio se distribuyen en paquetes externos:

- **Paquetes de contenido desacoplados**: instale y actualice los flujos de trabajo oficiales a través de los canales `stable`, `beta` y `dev` sin esperar a una nueva versión del complemento
- **Manifiestos y hooks declarativos**: defina metadatos, parámetros, reglas `validateSelection`, hooks `preflight`, `buildRequest` y `applyResult` en `workflow.json` + módulos JS ligeros
- **Orquestación de secuencias**: encadene varios skills con traspaso de archivos, aislamiento del espacio de trabajo y recuperación
- **Enrutamiento multi-backend**: ejecute el mismo flujo de trabajo del contrato de Skill-Runner en el agente integrado, ACP o Skill-Runner, junto con flujos de trabajo HTTP genérico y Pass-Through
- **Localización en 11 idiomas**: la interfaz integrada y los paquetes oficiales de flujos de trabajo se distribuyen en `en-US`, `zh-CN`, `zh-TW`, `fr-FR`, `ja-JP`, `de`, `es-ES`, `pt-BR`, `ko-KR`, `it-IT` y `ru-RU`

> Guía de flujos de trabajo personalizados: [Documentación de flujos de trabajo personalizados](https://leike0813.github.io/zotero-agents/workflows/custom/).

---

## Lector de Markdown integrado

**Haga doble clic en cualquier adjunto `.md`** de Zotero para leerlo directamente dentro de Zotero sin cambiar a un editor externo.

| Función | Descripción |
| --- | --- |
| **Navegación por esquema** | Analiza la jerarquía de encabezados (`h1`–`h4`) y la convierte en un esquema navegable en la barra lateral izquierda |
| **Búsqueda de texto completo** | Búsqueda por palabras clave con coincidencias resaltadas |
| **Fórmulas matemáticas** | Renderizado KaTeX para ecuaciones LaTeX en línea y en bloque |
| **Resaltado de código** | Resaltado de sintaxis con `highlight.js` para los lenguajes más habituales |
| **Controles de lectura** | Tamaño de fuente ajustable (`12px`–`24px`) y alternancia entre ancho estrecho (`860px`) y amplio (`1160px`) |
| **Acciones rápidas** | Copiar el código Markdown de origen o la ruta del archivo, o abrirlo en la aplicación predeterminada del sistema |
| **Tema automático** | Sigue automáticamente los temas claro y oscuro de Zotero |

Renderizado mediante `markdown-it` con saneamiento de HTML. Puede desactivar el lector integrado en cualquier momento desde la Configuración para volver al abridor predeterminado del sistema operativo.

<p align="center">
  <img src="assets/markdown-reader.png" alt="Lector de Markdown integrado" width="640" />
</p>

---

## Motores de IA y costes

Zotero Agents no le ata a ningún proveedor de modelos. Use el agente integrado con un plan de ChatGPT o la clave API de un servicio de modelos directamente en Zotero, o conecte su propia suscripción de agente, Coding Plan, nivel gratuito o clave de API mediante un backend externo: **sin intermediarios y sin recargo por tokens**. El Gestor de backends incluye **38 preajustes ACP integrados** que cubren los principales agentes de programación y CLIs.

### ¿Le preocupan los costes de tokens?

Cada skill oficial está diseñado con contratos estructurados y puertas de verificación para que **los modelos más pequeños o desplegados localmente sigan produciendo resultados fiables**. No necesita el modelo frontera más caro para el procesamiento rutinario de artículos.

### Referencia de costes

| Opción | Coste | Descripción |
| --- | --- | --- |
| **Kilo Code Auto Free** | Gratis | El modo Auto Free integrado dirige cada solicitud a un modelo gratuito disponible sin necesidad de clave de API |
| **OpenCode Zen / OpenRouter Free** | Gratis | Modelos gratuitos integrados en OpenCode Zen o modelos del nivel gratuito mediante OpenRouter (con límite de velocidad y coste cero) |
| **DeepSeek V4 Flash** | ~￥2 / artículo | Pago por uso; una ejecución completa de Análisis de literatura cuesta menos de ￥2 por artículo |
| **Coding Plan** | Precio mensual fijo | Los Coding Plans basados en uso (p. ej., Bailian, Zhipu) invocados mediante agentes de programación abaratan el procesamiento por lotes |
| **[OpenCode Go](https://opencode.ai/go?ref=SZDFT9GZKW)** | $10/mes ($5 el primer mes) | Cuota de alto volumen de DeepSeek V4 Flash; suscribirse mediante [este enlace](https://opencode.ai/go?ref=SZDFT9GZKW) otorga $5 de crédito tanto a usted como al autor |

### Limitaciones de la versión gratuita

| Limitación | Qué esperar |
| --- | --- |
| **Límite de velocidad** | Se limita a unas 5–20 solicitudes por minuto según la carga del proveedor; las ejecuciones por lotes se ralentizan en consecuencia |
| **Concurrencia** | Suele limitarse a una sola solicitud simultánea; los flujos de trabajo simultáneos pueden quedar en cola o fallar |
| **Disponibilidad de modelos** | Los fondos gratuitos pueden agotarse en horas punta (`model unavailable` / `capacity exceeded`) |
| **Rotación de modelos** | Los proveedores pueden rotar los modelos subyacentes sin avisar, lo que provoca variaciones de calidad entre ejecuciones |
| **Sin SLA** | Los endpoints gratuitos no ofrecen garantía de disponibilidad |

> Para un procesamiento por lotes fiable, un plan de pago de bajo coste (OpenCode Go o un Coding Plan) suele amortizarse con el tiempo que ahorra.

### Comparación de motores populares

| Motor | Ideal para | Coste | Recomendación |
| --- | --- | --- | --- |
| **Codex** | Buen equilibrio entre velocidad y calidad analítica, con visualización del flujo de pensamiento | Nivel gratuito (limitado) / De pago | ⭐⭐⭐ Primera opción |
| **Kilo Code** | Modo Auto Free integrado y configuración aislada con XDG; también admite claves de API de pago | **Gratis** (Auto Free) / De pago | ⭐⭐⭐ Mejor opción gratuita |
| **OpenCode** | Buen rendimiento en literatura con Qwen3.5-Plus / Kimi-K2.5 / GLM-5; admite el nivel gratuito de Zen, OpenRouter y [OpenCode Go](https://opencode.ai/go?ref=SZDFT9GZKW) | Gratis (Zen / OpenRouter) o coste bajo (Go) | ⭐⭐⭐ Muy recomendado |
| **Qwen Code** | Usuarios del ecosistema de Alibaba combinados con Bailian Coding Plan | Según el plan | ⭐⭐ Opcional |
| **Gemini CLI** | Tareas ligeras o exploratorias | Nivel gratuito disponible | ⭐ General |
| **Claude Code** | Alta fidelidad al seguimiento de instrucciones, más lento y costoso en lotes grandes | De pago | Según necesidad |

> Consulte [Configuración del backend ACP](https://leike0813.github.io/zotero-agents/backends/acp) para ver los 38 preajustes y [Sistema de motores de Skill-Runner](https://leike0813.github.io/zotero-agents/backends/skill-runner#engine-system) para la configuración de motores alojados.

---

## Resumen de la arquitectura

<details>
<summary>Desplegar el diagrama de arquitectura</summary>

```mermaid
flowchart TD
    Trigger([Usuario / disparador externo: menú · Dashboard · barra lateral · Host Bridge]) --> Context[Contexto de selección]
    Context --> Validate[validateSelection + preflight]
    Validate --> Engine[Motor de flujos de trabajo]

    subgraph Metadata [Paquetes de contenido desacoplados]
        Manifest[workflow.json + scripts de hook]
        Config[Enrutamiento de backends: Agente integrado · ACP · Skill-Runner · HTTP · Pass-Through]
    end

    Engine --> Manifest
    ProviderReg[Registro de proveedores] --> Config
    Manifest --> BuildReq[buildRequest]
    Config --> ResolveProv[Resolver proveedor]
    BuildReq --> ResolveProv
    ResolveProv --> Queue[(Cola de tareas <br/> FIFO + control de concurrencia)]

    Queue --> RunType{Tipo de ejecución}
    RunType -->|Simple| Single[Ejecución simple]
    RunType -->|Secuencia| Seq[Ejecución en secuencia]
    RunType -->|Pass-Through| Pass[Pass-Through]

    Single --> ApplyHook[Hook applyResult]
    Seq --> ApplyHook
    ApplyHook --> Handlers[Manejadores del host de Zotero <br/> Notas · Etiquetas · Adjuntos · Elementos]
    Pass --> Handlers

    Handlers --> Sidecar[Sidecar de Synthesis en Rust <br/> SQLite · Grafo de citas · Temas · Índice vectorial]

    style Trigger fill:#f9f,stroke:#333,stroke-width:2px
    style Handlers fill:#bbf,stroke:#333,stroke-width:2px
    style Sidecar fill:#d4f4dd,stroke:#333,stroke-width:2px
    style Queue fill:#ffd27f,stroke:#333,stroke-width:2px
    style Metadata fill:#fdfdfd,stroke:#ccc,stroke-width:1px,stroke-dasharray: 5 5
```

**Principio de diseño:** la biblioteca de Zotero sigue siendo la fuente de verdad de los hechos de la biblioteca; los paquetes de flujos de trabajo declaran la lógica de dominio; el complemento orquesta la ejecución y las aprobaciones; y el sidecar de Rust incluido se encarga de la persistencia y el cálculo pesado de Synthesis.

</details>

---

## Alcance actual y notas

| Área | Estado actual |
| --- | --- |
| **Matriz de plataformas de Zotero** | La CI bloqueante con hosts reales cubre Zotero 7.0.32, 9.0.6 y 10.0.1 en Windows x64 y Linux x64; en macOS Intel y Apple Silicon, Zotero 10 ejecuta pruebas de humo con XPI formal como evidencia no bloqueante |
| **Recuperación vectorial (opcional)** | La configuración de embeddings (6 protocolos, 13 preajustes), el índice vectorial local y la búsqueda híbrida están implementados y desactivados hasta que se configuren; aún se recopilan benchmarks de proveedores en vivo y perfiles de latencia en frío para bibliotecas grandes |
| **Sincronización WebDAV** | Intercambia recursos duraderos deterministas sin copiar archivos SQLite activos; se recomienda la sincronización manual con copias de seguridad locales periódicas de `<Zotero Data>/zotero-agents/` |
| **Bibliotecas a gran escala** | La descarga al sidecar de Rust mantiene la interfaz fluida, mientras continúa el ajuste formal de benchmarks con más de 10k elementos |

> ¿Ha encontrado un fallo o un caso límite? Abra una incidencia en [GitHub Issues](https://github.com/leike0813/zotero-agents/issues).

---

## Documentación para desarrolladores

<details>
<summary>Desplegar la guía de desarrollo local y el índice de documentación</summary>

### Requisitos previos

- **Node.js ≥ 24** (`package.json` `engines.node`)
- **Cadena de herramientas de Rust** (necesaria para compilar localmente el sidecar de Synthesis, la CLI `zotero-bridge` o el puente WebSocket ACP para Windows)
- Instalación local de Zotero configurada en `.env` (para el desarrollo con host real y las pruebas E2E de Zotero)

### Comandos habituales

```bash
npm install               # Instalar las dependencias del espacio de trabajo
npm start                 # Servidor de desarrollo con watch + Mock Skill-Runner gestionado automáticamente + lanzamiento de Zotero
npm run start:direct      # Lanzar Zotero con el complemento compilado directamente (sin watch ni mock)
npm run harness:ui        # UI Harness de navegador de solo lectura (http://127.0.0.1:5177, no requiere Zotero)
npm run lint:check        # Comprobación de Prettier + ESLint
npm run test:node         # Pruebas unitarias y de contrato de Node fragmentadas (bucle local rápido)
npm run test:lite         # Regresión ligera con Zotero real (core / ui / workflow)
npm run test:full         # Regresión completa de Zotero + System E2E
npm test                  # Puerta rutinaria completa (gobernanza + native stage1 + Node + Rust + Zotero full/E2E)
npm run build             # Comprobaciones de frescura + documentación de ayuda + compilación del complemento/XPI + typechecks
```

Consulte `scriptComments` en [package.json](package.json) para ver el catálogo completo de comandos agrupados (primero los comandos de mantenimiento y después los scripts internos y para agentes).

### Índice de documentación

| Documento | Descripción |
| --- | --- |
| [Flujo de arquitectura](docs/architecture-flow.md) | Descripción general del flujo de ejecución de extremo a extremo |
| [Guía de desarrollo](docs/dev_guide.md) | Módulos principales, modelo de configuración y cadena de ejecución |
| [Componentes de flujos de trabajo](docs/components/workflows.md) | Esquema del manifiesto, hooks, `validateSelection` y semántica de ejecución |
| [Componentes de proveedores](docs/components/providers.md) | Contratos de proveedores y tipos de solicitud |
| [Preajustes de backend ACP](docs/components/acp-backend-presets.md) | 38 preajustes ACP, caché gestionada de `npx` y reglas de aislamiento |
| [Manual de la CLI de Host Bridge](docs/host-bridge-cli.md) | Conexión, comandos, identificadores, aprobaciones y protocolo |
| [Superficies de agentes de Host Bridge](docs/components/host-bridge-agent-surfaces.md) | Arquitectura de tres capas orientada a agentes y su gobernanza |
| [Capa de Synthesis](docs/synthesis-layer/README.md) | Sidecar nativo de Rust, modelo de dominio, grafo de citas, conceptos, recuperación vectorial y WebDAV |
| [Marco de pruebas](docs/testing-framework.md) | Suites de doble entorno de ejecución, fragmentos de Node, sondas de estrés profundo y puertas de CI |
| [Guía E2E de Zotero](docs/dev/zotero-e2e.md) | Configuración E2E en host real, pruebas de estrés y diagnóstico de fallos nativos |

</details>

---

## Documentación de usuario

El manual de usuario completo está alojado en [https://leike0813.github.io/zotero-agents/](https://leike0813.github.io/zotero-agents/) (disponible en 9 idiomas).

Cubre la instalación, los paquetes oficiales de contenido, la configuración de los backends Agente integrado / ACP / Skill-Runner / HTTP genérico, el Gestor de backends, todos los flujos de trabajo oficiales, el Dashboard, la barra lateral del asistente, el Banco de trabajo de Synthesis, la Búsqueda vectorial, la sincronización WebDAV, Host Bridge / MCP / Hermes Librarian, la Configuración y el desarrollo de flujos de trabajo personalizados.

---

## Licencia

[AGPL-3.0-or-later](LICENSE)

## Reconocimientos

- Basado en [Zotero Plugin Template](https://github.com/windingwind/zotero-plugin-template)
- Usa [zotero-plugin-toolkit](https://github.com/windingwind/zotero-plugin-toolkit)
- Respaldado por el ecosistema de complementos de [@windingwind](https://github.com/windingwind)
