# Interactive Literature Explainer

## Propósito

Haz preguntas sobre el artículo y pide una nota de estudio sobre los puntos que quieras repasar.

:::tip Revisa la evidencia
Las respuestas se contrastan con evidencia de las fuentes. Las citas y marcas de incertidumbre te permiten revisar la base y decidir en qué apoyarte.
:::

## Casos de uso

- Encontrar conceptos o terminología que no se entienden al leer un artículo
- Profundizar en una parte específica del artículo (métodos, experimentos, derivaciones)
- Trabajar con la IA para rastrear el razonamiento y las contribuciones del artículo

## Restricciones de entrada

| Tipo de restricción | Descripción |
|---------------------|-------------|
| Unidad de entrada | Adjunto |
| Tipos aceptados | `text/markdown`, `text/x-markdown`, `text/plain`, `application/pdf` |
| Límite por elemento padre | Como máximo 1 adjunto |
| Selección de fuente | Si se seleccionan juntos un elemento principal y sus adjuntos, el elemento principal tiene prioridad. Se prefiere Markdown frente a PDF. Los archivos se ordenan por el `createdAt` más antiguo y luego por un nombre de archivo estable; se prefiere el Markdown cuyo nombre base coincide con el del PDF más antiguo antes de otros Markdown. Se procesa una única fuente por elemento principal. |

### Métodos de activación

- Seleccionar directamente un adjunto PDF o Markdown cuando importe la fuente exacta
- Seleccionar el elemento principal para aplicar la selección determinista descrita arriba; se procesa una única fuente por elemento principal

## Flujo de ejecución

```
1. Construir solicitud
   └── Subir archivo fuente al backend Skill-Runner o ACP seleccionado
       └── Invocar skill_id: "literature-explainer"

2. Procesamiento en el backend
   └── Iniciar modo interactivo
       └── Abrir panel de chat del Panel de control

3. Interacción del usuario
   └── Conversar con la IA en el Panel de control de tareas
       └── Enviar mensajes, ver respuestas

4. Finalizar conversación
   └── Indica al agente cuándo quieres terminar la conversación.
```

### Flujo de interacción

1. Después de que el flujo de trabajo se inicia, el Panel de control de tareas abre automáticamente el panel de chat
2. Escribir preguntas o instrucciones en la entrada del chat
3. Las respuestas de la IA se muestran en tiempo real en el panel
4. Si quieres conservar una nota de estudio, pídela en el chat.
5. Indica al agente cuándo quieres terminar la conversación.

## Duración estimada

Depende del número de turnos de conversación. La carga de literatura y la inicialización toman aproximadamente 1-2 minutos, después de lo cual la conversación procede en tiempo real.

## Recomendación de modelo

🟡 Se recomiendan modelos con **capacidad de búsqueda web**. Literature Explainer tiene un mecanismo integrado de verificación de evidencia — si el modelo puede buscar en la web para verificar citas y hechos del artículo, la calidad de verificación mejora significativamente. Cuando el acceso web no está disponible, la funcionalidad de verificación se ve severamente limitada, pero aún es posible realizar razonamiento y preguntas basadas en el contenido de la literatura.

## Resultados

Si la ejecución devuelve una nota de estudio, Zotero la guarda como nota nueva bajo el elemento principal.

- Tipo: `data-zs-note-kind="conversation"`
- Contenido: Historial de preguntas y respuestas (formato HTML), que se puede conservar como notas de estudio

<figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/docs/workflows/literature-explainer_note.webp" alt="Nota de estudio de Literature Explainer" title="Nota de estudio de Literature Explainer" loading="lazy" /><figcaption>Nota de estudio de Literature Explainer</figcaption></figure>

## Parámetros

| Parámetro | Tipo | Descripción | Valor predeterminado |
|-----------|------|-------------|---------------------|
| `language` | string | Idioma de la conversación | `zh-CN` |

Valores disponibles: `zh-CN`, `en-US`, `ja-JP`, `ko-KR`, `de-DE`, `fr-FR`, `es-ES`, `ru-RU`. También se admite entrada personalizada.

## Dependencias

- **Backend**: Skill-Runner o ACP; selecciona uno en los ajustes de ejecución del flujo
- **Habilidad**: La habilidad `literature-explainer` debe estar disponible para el backend seleccionado

## Flujos de trabajo relacionados

- [Literature Analysis](#doc/workflows%2Fliterature-analysis) — Generar resúmenes de literatura automáticamente (se recomienda ejecutar primero)
- [Deep Reading](#doc/workflows%2Fliterature-deep-reading) — Generar una vista estructurada de lectura profunda
