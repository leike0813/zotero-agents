# Primeros pasos

## 1. Instalar paquetes de flujo de trabajo oficiales

El complemento en sí no contiene lógica de negocio. Después de instalar el complemento, primero instala el paquete oficial de contenido para flujos de trabajo:

1. Haz clic derecho en cualquier elemento de Zotero → **Zotero Agents** → **📦 Install Official Workflow Packages**
2. Espera a que se complete la descarga e instalación
3. Después de una instalación exitosa, todos los flujos de trabajo oficiales serán visibles en el Dashboard

También puedes instalar o actualizar los paquetes oficiales en cualquier momento desde **Zotero → Settings → Zotero Agents**.

Los paquetes oficiales de contenido se distribuyen de forma independiente por los canales `stable` / `beta` / `dev`, y el complemento busca actualizaciones al iniciarse.

## 2. Configurar un backend

### Agente integrado (recomendado)

No se requiere un CLI de agente local ni un servicio de backend aparte. El agente integrado se conecta directamente a servicios de modelos dentro de Zotero, usando tu plan de ChatGPT o una clave API.

1. Abre **Zotero → Configuración → Zotero Agents** y haz clic en **Abrir ajustes del agente integrado** (o **Herramientas → Gestor de backends → Built-in Agent**)
2. En **Primeros pasos**, elige **Usar un plan de ChatGPT** y completa el inicio de sesión en el navegador y la confirmación del plan, o elige **Usar una clave API de un servicio de modelos**, selecciona el servicio y guarda la clave API
3. Añade un modelo si es necesario, elige el modelo predeterminado para conversaciones y Skill Runs y cierra la ventana de configuración

El uso del plan de ChatGPT y los cargos del proveedor del modelo se aplican a conversaciones, flujos de trabajo y pruebas de conexión.

Los backends externos siguen disponibles en el Gestor de backends:

### Backend ACP

Elige ACP si ya utilizas un agente compatible. Antes de añadirlo en el gestor de backends, consulta los requisitos de instalación y acceso del preajuste.

1. Abre **Tools → [Backend Manager](#doc/backends%2Fbackend-manager)**
2. Cambia a la pestaña **ACP**
3. Selecciona tu herramienta de agente en el menú desplegable **Add from Preset** (Codex / OpenCode / Claude Code, etc.)
4. El preset autocompleta el comando; haz clic en **Save** en la esquina inferior derecha

**¿Es la primera vez que usas una herramienta de agente?** Consulta la documentación oficial de la herramienta correspondiente para la instalación:

| Agente | Guía de instalación |
|--------|---------------------|
| **OpenCode** | [Documentación de opencode.ai](https://opencode.ai/docs) |
| **Codex** | [Documentación de OpenAI Codex](https://platform.openai.com/docs) |
| **Claude Code** | [Documentación de Anthropic](https://docs.anthropic.com/en/docs/claude-code) |
| **Gemini CLI** | [Documentación de Google](https://github.com/google-gemini/gemini-cli) |
| **Qwen Code** | [Documentación de Alibaba Cloud](https://help.aliyun.com/zh/model-studio/qwen-code) |

→ Consulta [Configuración del backend ACP](#doc/backends%2Facp) para más detalles

### Backend MinerU (para análisis de PDF)

El flujo de trabajo MinerU puede convertir PDFs a Markdown, convirtiéndolo en el paso de preprocesamiento ideal para todo análisis de literatura posterior. La configuración es sencilla:

1. Visita [mineru.net](https://mineru.net) para registrar una cuenta y obtener un API Token desde **API → API Management**
2. Abre **Tools → [Backend Manager](#doc/backends%2Fbackend-manager)**
3. Cambia a la pestaña **Generic HTTP**, haz clic en **Añadir perfil Generic HTTP desde preajuste** y elige `MinerU Official`
4. Sustituye el marcador de token por tu API Token y conserva Authentication `bearer` y Timeout `600000`
5. Haz clic en **Save** en la esquina inferior derecha

→ Consulta la [Guía de uso de MinerU](#doc/workflows%2Fmineru) para más detalles

### Alternativa: Skill-Runner desplegado con Docker

Si necesitas ejecución persistente en segundo plano o compartición en red local, puedes [desplegar Skill-Runner con Docker](#doc/backends%2Fskill-runner#recommended-docker-persistent-deployment). Después del despliegue, añade una instancia de backend en la pestaña SkillRunner.

> Para instrucciones de operación detalladas, consulta [Backend Manager](#doc/backends%2Fbackend-manager).

## 3. Primera conversación y flujo de trabajo

### Inicia tu primera conversación

Abre la barra lateral desde la barra de herramientas o **Herramientas → Abrir barra lateral**. En **Conversaciones**, selecciona **Zotero Agent**, elige un modelo predeterminado en la barra de herramientas si es necesario, selecciona un elemento y pregunta sobre él. Si no hay un modelo utilizable configurado, haz clic en **Configurar** para abrir los ajustes del agente integrado.

### Ejecuta tu primer flujo de trabajo

Haz clic derecho en un artículo (o en su adjunto `.md`) → **Zotero Agents → Análisis de literatura**. Antes de enviar, confirma el backend y el modelo en la configuración de ejecución. Si no se eligió un backend explícitamente, los flujos compatibles con el agente integrado lo prefieren cuando hay un modelo utilizable; los backends externos guardados o elegidos explícitamente siguen disponibles. Si no hay un modelo utilizable, abre la configuración desde el flujo y vuelve sin perder tu borrador. Una ejecución completa crea o actualiza cuatro notas: **Resumen**, **Referencias**, **Análisis de citas** y **Puntuación de literatura**.

## 4. Flujo de trabajo completo

A continuación se presenta un flujo de trabajo completo de principio a fin. Se recomienda probar cada paso en orden. Primero, selecciona un artículo con un archivo adjunto PDF de tu biblioteca.

### Paso 1: PDF → Markdown (MinerU)

Haz clic derecho en este artículo (o directamente en su archivo adjunto PDF) y selecciona **Zotero Agents → MinerU**. Después de una breve espera, se generará un archivo `.md` con el contenido del artículo en el mismo directorio que el PDF.

### Paso 2: Probar el lector de Markdown integrado

Busca el archivo `.md` recién generado en la lista de adjuntos de Zotero y **haz doble clic para abrirlo en el lector integrado** — con navegación por esquema, búsqueda, renderizado de fórmulas matemáticas y resaltado de sintaxis de código. Si prefieres no usar el lector integrado, puedes desactivarlo en Preferencias y volver al abridor predeterminado del sistema.

→ Consulta [Lector de Markdown integrado](#doc/markdown-reader) para más detalles

Antes de iniciar un flujo de trabajo, confirma en sus ajustes de ejecución que el backend, el modelo y el modo sean los correctos. En la primera ejecución con MinerU, procesa un solo artículo y abre el Markdown generado para verificarlo antes de procesar un lote.

### Paso 3: Ejecutar análisis de literatura

Haz clic derecho en este artículo (o directamente en el archivo adjunto `.md`) y selecciona **Zotero Agents → Literature Analysis**. Una ejecución completa genera cuatro artefactos y crea o actualiza cuatro notas bajo el elemento:

| Nota | Contenido |
|------|-----------|
| **Digest** | Resumen del artículo — contexto de investigación, métodos, resultados y conclusiones |
| **References** | Referencias estructuradas — lista de citas en formato tabular |
| **Citation Analysis** | Informe de análisis de citas — contexto de citación y clasificación de intenciones de cita |
| **Literature Score** | Puntuación del artículo — puntuación total, confianza y dimensiones de evaluación |

El flujo omite un elemento cuando ya existen los cuatro resultados válidos. Si solo falta la puntuación o no es válida, regenera únicamente la puntuación y deja intactas las demás notas. Si falta cualquiera de los tres primeros resultados, ejecuta el análisis completo.

→ Consulta [Literature Analysis](#doc/workflows%2Fliterature-analysis) para más detalles

### Paso 4: Literature Explainer interactivo

Si tienes alguna pregunta sobre este artículo, haz clic derecho y selecciona **Zotero Agents → Literature Explainer**. La barra lateral abre el panel de chat, donde puedes conversar con el agente sobre el contenido del artículo. Las respuestas se contrastan con evidencia de las fuentes; las citas y marcas de incertidumbre te permiten revisar la base y decidir en qué apoyarte. Si quieres conservar una nota de estudio, pídela en el chat.

→ Consulta [Literature Explainer](#doc/workflows%2Fliterature-explainer) para más detalles

### Paso 5: Lectura profunda

Cuando necesites leer de manera exhaustiva y sistemática un artículo importante, haz clic derecho y selecciona **Zotero Agents → Deep Reading**. El agente producirá un documento HTML independiente y pulido — incluyendo análisis de secciones, conceptos clave, referencias y traducciones bilingües. Enriquecido con la información de tu biblioteca (si está disponible), este documento también llevará el contexto de investigación más amplio, conceptos relacionados y preguntas clave.

→ Consulta [Deep Reading](#doc/workflows%2Fliterature-deep-reading) para más detalles

### Paso 6: Topic Synthesis — De artículos individuales a la visión global

Una vez que tu biblioteca haya alcanzado un tamaño considerable y los artículos relevantes hayan pasado por análisis de literatura y normalización de etiquetas, puedes crear una Topic Synthesis.

Ejecuta **Create Topic Synthesis** desde el Dashboard y describe la pregunta que quieres investigar. Consulta las referencias del informe para comprobar qué artículos respaldan cada afirmación y dónde falta bibliografía.

→ Consulta [Topic Synthesis](#doc/workflows%2Ftopic-synthesis) para más detalles

## Siguientes pasos

- **Procesamiento por lotes**: Ejecuta [Literature Analysis](#doc/workflows%2Fliterature-analysis) en artículos de tu biblioteca de forma masiva para construir la base de Synthesis
- **Sistema de etiquetas**: Usa [Tag Bootstrapper](#doc/workflows%2Ftag-bootstrapper) para crear un vocabulario controlado y estandarizar tus metadatos
- **Exploración de grafos**: Visualiza tu red de citaciones en el [Synthesis Workbench](#doc/synthesis%2Findex)
- **Desarrollo personalizado**: Consulta [Custom Workflows](#doc/workflows%2Fcustom%2Findex) para crear tus propios flujos de trabajo
- **Reportar problemas**: Reporta problemas en [GitHub](https://github.com/leike0813/zotero-agents/issues) o [Gitee](https://gitee.com/leike0813/zotero-agents/issues)
