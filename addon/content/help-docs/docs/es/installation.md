# Guía de instalación

## Requisitos del sistema

- **Zotero**: 7.0 a 10.x
- **Plataforma**: Windows 10+, macOS 12+, Linux (x86_64 / x86 / ARM64 / ARM)

> **Sobre las versiones de Zotero**: Este complemento es compatible con Zotero 7, 9 y 10. En Windows y Linux se prueban las versiones representativas 7.0.32, 9.0.6 y 10.0.1. Para Zotero 10 en macOS, la evidencia actual es una prueba de humo formal del XPI no bloqueante; no implica cobertura de todas las versiones de parche anteriores.
>
> El manifiesto de desarrollo admite Zotero 11. Falta validar la versión 11.0.1. El complemento publicado y los flujos oficiales aún requieren Zotero 10 o anterior.

## Instalación del complemento

### Desde GitHub/Gitee Release (recomendado)

1. Visita [GitHub Releases](https://github.com/leike0813/zotero-agents/releases) o [Gitee Releases Mirror](https://gitee.com/leike0813/zotero-agents/releases)
2. Descarga el archivo `.xpi` más reciente
3. En Zotero, abre **Tools → Add-ons**
4. Haz clic en el icono de engranaje y selecciona **Install Add-on From File...**
5. Selecciona el archivo `.xpi` descargado

### A través del Zotero Plugin Marketplace

Si tienes instalado el complemento [Zotero Plugin Marketplace](https://github.com/syt2/zotero-addons), puedes buscar e instalar Zotero Agents directamente desde el marketplace:

1. Haz clic en el icono <figure class="zs-doc-figure"><img src="chrome://zotero-skills/content/help-docs/assets/img/zotero-addons_icon.webp" alt="" title="" loading="lazy" /></figure> en la barra de herramientas de Zotero para abrir el marketplace
2. Busca **Zotero Agents**
3. Haz clic en instalar

### Compilación desde el código fuente

Para compilar desde el código fuente hace falta Node.js 24 o posterior. Siga la [guía de preparación](https://github.com/leike0813/zotero-agents/blob/dev/.agents/skills/zotero-agents-build-preflight/SKILL.md) de la revisión que descargó para comprobar los componentes nativos y los contenidos necesarios antes de generar el XPI.

## Instalación de paquetes de flujo de trabajo oficiales

El complemento se distribuye **sin lógica de negocio integrada**. Todos los flujos de trabajo se proporcionan a través de paquetes de flujo de trabajo oficiales separados.

### Método 1: Instalación desde el menú (recomendado)

1. Después de reiniciar Zotero, haz clic derecho en cualquier elemento → **Zotero Agents** → **📦 Install Official Workflow Packages**
2. El complemento descarga automáticamente los paquetes oficiales más recientes desde GitHub / Gitee
3. Una notificación de éxito aparece al completar; todos los flujos de trabajo oficiales serán visibles en el Dashboard

### Método 2: Instalación desde Preferencias

1. Abre **Zotero → Settings → Zotero Agents**
2. En **Paquete oficial de flujos de trabajo**, elija el canal y pulse **Buscar actualizaciones**.
3. Revise el paquete disponible y seleccione **Instalar** o **Actualizar**.

### Mecanismo de actualización

- El complemento busca automáticamente nuevas versiones de los paquetes oficiales al iniciarse
- Un cuadro de diálogo de confirmación aparece cuando hay una nueva versión disponible
- La lista de flujos de trabajo se recarga automáticamente después de la actualización

Repositorio de paquetes de flujo de trabajo oficiales: [GitHub](https://github.com/leike0813/zotero-agents-workflows) · [Espejo en Gitee](https://gitee.com/leike0813/zotero-agents-workflows)

El complemento y el paquete oficial de flujos tienen versiones independientes. Para una versión publicada, elija `stable`. Use `beta` o `dev` si está probando ese canal. Consulte la versión y el canal del paquete instalado en los ajustes de Zotero Agents. Si aparece una incompatibilidad, compruebe las versiones de Zotero y del complemento que indica el aviso y vuelva a buscar actualizaciones. Tras actualizar, puede revisar los resultados antiguos detectados en su biblioteca personal desde el [Dashboard](#doc/dashboard).

## Verificación de la instalación

1. Reinicia Zotero
2. Deberías ver el icono de **Zotero Agents** en la barra de herramientas de Zotero
3. Haz clic derecho en cualquier elemento — el submenú **Zotero Agents** debería aparecer (con los flujos de trabajo disponibles)

Si el menú de clic derecho solo muestra la opción **📦 Install Official Workflow Packages**, los paquetes oficiales aún no han sido instalados — sigue las instrucciones anteriores para instalarlos. Después de una instalación exitosa, dirígete a [Primeros pasos](#doc/getting-started) para configurar un backend y ejecutar tu primer flujo de trabajo.
