# Exportar/Importar notas

## Propósito

Exporta e importa los cuatro tipos de notas estructuradas generadas por `literature-analysis` (resumen, referencias, análisis de citas y puntuación del artículo) para facilitar la migración entre instancias de Zotero.

:::info Editar resultados del análisis
Las notas generadas por [Literature Analysis](#doc/workflows%2Fliterature-analysis) se **renderizan** a partir de datos del backend; modificar directamente su contenido no cambia esos datos. Para editar los resultados, **exporta las notas** → modifica los archivos exportados → usa **Importar notas** para volver a importarlos.
:::

## export-notes (Exportar notas)

### Casos de uso

- Compartir resultados del análisis de literatura con colaboradores
- Importar resultados del análisis en otra instancia de Zotero
- Crear copias de seguridad de los artefactos del análisis

### Restricciones de entrada

| Tipo de restricción | Descripción |
|---------|------|
| Unidad de entrada | Elemento principal |
| Método de selección | Admite la selección mixta de elementos principales y cuatro tipos de notas |
| Comportamiento de selección múltiple | Solo se muestra un diálogo de directorio de exportación para la selección múltiple |

### Artefactos exportados

| Archivo | Descripción |
|------|------|
| `digest.md` | Markdown del resumen de literatura |
| `references.json` | JSON de la lista de referencias |
| `citation_analysis.json` | JSON de datos del análisis de citas |
| `citation_analysis.md` | Markdown del informe de análisis de citas |
| `literature_score.json` | JSON original de la puntuación del artículo |
| `representative_image.jpg` | Imagen representativa (cuando la nota de resumen contiene una imagen incrustada) |

La imagen representativa se inserta en `digest.md` como un bloque de comentario Markdown `zs:representative-image:v1`, referenciado mediante una ruta relativa en el mismo directorio. Un fallo al exportar la imagen no bloquea la exportación de los artefactos de texto y JSON.

## Duración estimada

Se completa en segundos (operaciones de archivos totalmente locales, sin backend).

## import-notes (Importar notas)

### Casos de uso

- Restaurar resultados del análisis en otra instancia de Zotero
- Importar artefactos del análisis compartidos por colaboradores

### Restricciones de entrada

| Tipo de restricción | Descripción |
|---------|------|
| Unidad de entrada | Un único elemento principal |
| Método de importación | Selecciona un directorio que contenga artefactos exportados |

### Flujo de importación

```
1. Seleccionar el directorio de importación
   └── El directorio puede contener uno o varios de digest.md, references.json, citation_analysis.json y literature_score.json

2. Validación estructural
   └── references.json, citation_analysis.json y literature_score.json se validan antes de convertirse en candidatos
       └── Un fallo de validación muestra una advertencia, pero no bloquea la importación de otros artefactos

3. Análisis de imágenes
   └── Si digest.md contiene un bloque marcador zs:representative-image:v1
       └── Se analiza automáticamente la imagen representativa del mismo directorio
       └── También puedes seleccionar o quitar manualmente la imagen representativa

4. Escritura
   └── Crear o actualizar las notas correspondientes bajo el elemento principal
```

Un fallo al importar la imagen no bloquea la importación de la nota de resumen.

## Dependencias

- No requiere conexión con un backend
- Solo depende del almacenamiento local de Zotero

## Flujos de trabajo relacionados

- [Literature Analysis](#doc/workflows%2Fliterature-analysis) — Generar los cuatro tipos de notas exportables
