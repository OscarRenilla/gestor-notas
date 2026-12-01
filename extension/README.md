# Extensión Gestor de Notas - Sync

Extensión Manifest V3 para detectar plataformas educativas compatibles (como **ThePower / Prometeo**), extraer las entregas accesibles para la sesión del usuario y sincronizarlas en un clic con el **Gestor de Notas**.

## Requisitos
- Google Chrome o navegador Chromium compatible con Manifest V3.
- Gestor de Notas abierto en `https://oscarrenilla.github.io/gestor-notas/` o en entorno local (`http://localhost/...`, `http://127.0.0.1/...`) — o bien la extensión lo abrirá automáticamente al sincronizar.
- Una sesión iniciada en `https://app.thepowermba.com/` en la pantalla donde aparecen tus tareas/entregas.

## Instalación para desarrollo
1. Abre `chrome://extensions`.
2. Activa **Modo de desarrollador**.
3. Pulsa **Cargar descomprimida**.
4. Selecciona la carpeta `extension` de este proyecto.

## Cómo funciona (Arquitectura híbrida)
1. **Detección automática de plataformas (`platforms.js`, `background.js`):**
   - El *service worker* detecta las pestañas abiertas de plataformas compatibles y muestra el indicador `ON` en el icono de la extensión.
2. **Sincronización en un clic (desde la web o desde el popup):**
   - **Desde el Gestor de Notas:** pulsa **Sincronizar notas** en la cabecera o en la pantalla inicial. El puente (`content.js`) solicita la extracción al *service worker*, que consulta la pestaña abierta de ThePower y actualiza las asignaturas y calificaciones directamente.
   - **Desde el icono de la extensión (`popup.html` / `popup.js`):** pulsa **Sincronizar notas ahora**. Si el Gestor de Notas no está abierto, la extensión lo abre automáticamente y transfiere las entregas al terminar de cargar.
3. **Actualización incremental y auto-sync opcional:**
   - El gestor fusiona las entregas recibidas por `id`, actualizando notas, estados, criterios y feedback sin perder registros previos.
   - Desde el popup puedes activar **Sincronizar al abrir el Gestor** para actualizar tus notas automáticamente cada vez que abras la web mientras tengas la plataforma abierta.

## Privacidad y permisos
- El token de sesión se lee únicamente en memoria dentro de la pestaña de ThePower durante la extracción; nunca se guarda en `storage` ni se envía al Gestor de Notas.
- La extensión utiliza `activeTab`, `scripting`, `tabs` y `storage` (para guardar el último resumen de sincronización, la preferencia de auto-sync y transferencias pendientes cuando se abre una nueva pestaña del gestor).

## Importante
La extracción utiliza el endpoint observado en el extractor original del proyecto (`api.thepowermba.com/api/challenges/...`). No es una API pública documentada; podría cambiar y su uso está sujeto a las condiciones de la plataforma.
