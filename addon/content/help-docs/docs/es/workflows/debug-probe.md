# Debug Probe

## Propósito

El paquete Debug Probe se utiliza principalmente para probar el desarrollo del sistema Workflow y diagnosticar problemas. Incluye varios workflows exclusivos de depuración que cubren el contrato de `applyResult`, la orquestación de secuencias, la ejecución interactiva y los escenarios de conectividad de Host Bridge.

Todos los workflows de depuración están marcados con `debug_only: true` y solo aparecen en el modo de depuración.

## Flujos de depuración incluidos

### Depuración del contrato Apply

Verificar diversas combinaciones de invocación de los hooks `buildRequest` / `applyResult`:

| Workflow | Descripción |
|---------|------|
| Debug: Apply Single Result | Un solo trabajo + método de recuperación del resultado |
| Debug: Apply Single Bundle | Un solo trabajo + método de recuperación del paquete |
| Debug: Apply Sequence Result | Secuencia de varios pasos + recuperación del resultado |
| Debug: Apply Sequence Bundle | Secuencia de varios pasos + recuperación del paquete |
| Debug: Apply Bundle Then Result | Invocación combinada: primero el paquete, después el resultado |
| Debug: Apply Result Then Bundle | Invocación combinada: primero el resultado, después el paquete |

### Depuración de secuencias

Verificar el mecanismo de coordinación de varios pasos de la orquestación de secuencias:

| Workflow | Descripción |
|---------|------|
| Debug Sequence Linear Probe | Verificar la ejecución en serie y el traspaso predeterminado de retransmisión (`pass_through`) |
| Debug Sequence Workspace Reuse Probe | Verificar la reutilización del espacio de trabajo entre pasos (`workspace: reuse-workflow`) |
| Debug Sequence Context Isolation Probe | Verificar el filtrado explícito de retransmisión y el espacio de trabajo aislado (`workspace: new` + mapeo selectivo de `handoff`) |

### Depuración interactiva

Verificar workflows interactivos que requieren respuestas del usuario:

| Workflow | Descripción |
|---------|------|
| Debug: Interactive Choice Probe | Verificar el flujo de selección interactiva |
| Debug: Interactive Then Result | Ejecución interactiva seguida de recuperación del resultado |

### Depuración de Host Bridge

| Workflow | Descripción |
|---------|------|
| Debug: Host Bridge Connectivity Probe | Verificar la conectividad y los permisos de Host Bridge |

### General

| Workflow | Descripción |
|---------|------|
| Workflow Debug Probe | Comprobar el estado de Workflow antes de la ejecución y abrir el panel de diagnóstico |

## Cuándo usarlos

- Verificar el comportamiento después de desarrollar o modificar el sistema Workflow
- Solucionar anomalías en la ejecución de Workflow
- Verificar el mecanismo de retransmisión de la orquestación de secuencias
- Verificar si el contrato del hook `applyResult` cumple lo esperado
- Verificar la conectividad de Host Bridge y la configuración de permisos

## Dependencias

- **Backend**: servicio Skill-Runner
- Todos están marcados como `debug_only` y solo aparecen en modo de depuración

## Próximos pasos

- [Depuración y pruebas](#doc/workflows%2Fcustom%2Fdebugging) — Métodos de depuración para workflows personalizados
- [Sistema de Hooks](#doc/workflows%2Fcustom%2Fhooks) — Firmas de la API de hooks y su uso
