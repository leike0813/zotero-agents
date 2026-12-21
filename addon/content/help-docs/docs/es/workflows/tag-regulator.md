# Regulador de etiquetas

## Objetivo

Este flujo normaliza las etiquetas de los elementos de Zotero según un vocabulario controlado y utiliza IA para proponer etiquetas nuevas. Para ello, invoca la habilidad `tag-regulator` en el backend Skill-Runner, que comprueba si las etiquetas pertenecen al vocabulario y recomienda las que corresponden a cada elemento.

## Cuándo utilizarlo

- Para depurar por lotes las etiquetas que se apartan del vocabulario.
- Para recomendar automáticamente etiquetas a partir de un vocabulario controlado existente.
- Para mantener el vocabulario al día y perfeccionarlo con el uso.

## Requisitos de entrada

| Requisito | Descripción |
|---------|------|
| Unidad de entrada | Elemento principal |
| Origen de los datos | Etiquetas actuales y metadatos del elemento principal (título, autores, resumen, etc.) |

Si `literature-analysis` ha generado un resumen en Markdown y su contenido está incrustado en el elemento, el flujo lo sube automáticamente como contexto opcional para afinar las recomendaciones.

### Cómo iniciarlo

- Selecciona uno o varios elementos principales en Zotero.
- Abre el menú contextual de la selección y elige «Tag Regulator».

## Etapas de ejecución

```
1. Cargar el vocabulario controlado
   └── Leer tagVocabularyJson de las preferencias de Zotero
       └── Extraer la lista de etiquetas válidas del vocabulario

2. Preparar la solicitud
   └── Recopilar los metadatos y las etiquetas actuales del elemento principal
       └── Escribir el vocabulario controlado en un archivo YAML temporal
       └── Enviarlo a Skill-Runner

3. Procesar la solicitud en Skill-Runner
   └── Invocar skill_id: "tag-regulator"
       └── Comprobar si las etiquetas pertenecen al vocabulario
       └── Generar propuestas de etiquetas (suggest_tags)

4. Devolver los resultados
   └── Aplicar los cambios (quitar las etiquetas no válidas y añadir las recomendadas)
       └── Contrastar las propuestas con el vocabulario local vigente
       └── Presentar las propuestas en un cuadro de diálogo
```

### Tratamiento de las etiquetas

- **remove_tags**: etiquetas actuales que se quitarán del elemento por estar fuera del vocabulario controlado.
- **add_tags**: etiquetas inferidas a partir de los metadatos que se añaden directamente al elemento.
- **suggest_tags**: etiquetas nuevas que propone la IA y requieren confirmación.
- **digest_markdown**: contexto opcional que solo se sube cuando el elemento contiene un resumen incrustado en Markdown.

### Sincronización en tiempo real

Al recibir los resultados, el flujo consulta el estado local más reciente.

- Si una propuesta `suggest_tag` ya pertenece al vocabulario controlado, se aplica al elemento como una etiqueta `add_tags` sin abrir el diálogo.
- Si una propuesta `suggest_tag` ya está pendiente de revisión, se conserva una sola copia en esa lista.
- El diálogo muestra únicamente las propuestas que quedan por tramitar.

### Duración estimada

| Situación | Tiempo estimado por artículo |
|------|-------------|
| Sin resumen (aún no se ha ejecutado el análisis de literatura) | Aproximadamente 1 minuto |
| Con resumen (ya se ha ejecutado el análisis de literatura) | Entre 1 y 3 minutos |

Cuando el elemento ya tiene un resumen, la IA dispone de más contexto. Esto aumenta la precisión de las recomendaciones y el tiempo de procesamiento.

### Diálogo de etiquetas propuestas

Para las etiquetas de `suggest_tags`, el diálogo ofrece estas opciones:

- **Añadir**: incorporar la etiqueta directamente al vocabulario controlado.
- **Dejar pendiente**: reservar la propuesta para revisarla más adelante.
- **Rechazar**: descartar la propuesta.
- **Añadir todas / Dejar todas pendientes / Rechazar todas**: aplicar la misma decisión a todo el lote.

El diálogo cuenta 10 segundos. Si se agota el tiempo, las propuestas quedan automáticamente pendientes de revisión.

## Resultados

### 1. Cambios en las etiquetas

- **remove_tags**: se quitan del elemento las etiquetas ajenas al vocabulario.
- **add_tags**: se añaden al elemento las etiquetas recomendadas.
- Los cambios se aplican directamente a los elementos seleccionados en Zotero.

### 2. Destino de las propuestas

- El usuario decide en el diálogo cómo tramitar cada propuesta.
- Las etiquetas aceptadas se guardan en la preferencia `tagVocabularyJson`.
- Las pendientes de revisión se guardan en la preferencia `tagVocabularyStagedJson`.

## Modelo recomendado

🟢 Basta con un modelo ligero. La tarea consiste principalmente en clasificar etiquetas y buscar coincidencias.

## Parámetros

| Parámetro | Tipo | Descripción | Valor predeterminado |
|------|------|------|--------|
| `infer_tag` | boolean | Activa la inferencia de etiquetas | `true` |
| `valid_tags_format` | string | Formato del vocabulario | `yaml` |
| `tag_note_language` | string | Idioma de las descripciones de las propuestas | `zh-CN` |

### Valores admitidos por valid_tags_format

- `yaml`: formato YAML.
- `json`: formato JSON.
- `auto`: detección automática del formato.

## Dependencias

- **Vocabulario controlado**: crea el vocabulario antes de ejecutar el flujo. Consulta la [gestión de etiquetas](#doc/synthesis%2Ftags).
- **Backend**: servicio Skill-Runner.
- **Configuración del backend**: configura un backend de tipo Skill-Runner en el gestor de backends.
- **Habilidad**: `tag-regulator` debe estar instalada en Skill-Runner.

## Flujos de trabajo relacionados

- [Gestión de etiquetas](#doc/synthesis%2Ftags) — Administra el vocabulario controlado.
