# Extensión Gestor de Notas - ThePower Sync

## Requisitos
- Google Chrome o un navegador Chromium compatible con Manifest V3.
- La página publicada del gestor abierta en una pestaña:
  `https://oscarrenilla.github.io/gestor-notas/`
- Una sesión iniciada en `https://app.thepowermba.com/`, en la pantalla donde aparecen las tareas/entregas.

## Instalación para desarrollo
1. Abre `chrome://extensions`.
2. Activa **Modo de desarrollador**.
3. Pulsa **Cargar descomprimida**.
4. Selecciona la carpeta `extension` de este proyecto.

## Uso
1. Abre la página publicada del Gestor de Notas en una pestaña.
2. En otra pestaña, abre ThePower e inicia sesión.
3. Entra en la pantalla donde aparecen tus tareas/entregas.
4. Pulsa el icono de la extensión y después **Importar entregas**.
5. La extensión enviará los registros a la pestaña del gestor, que los normalizará y guardará en el `localStorage` del navegador.

## Privacidad y permisos
- La extracción solo comienza cuando el usuario pulsa el botón de la extensión.
- El token de sesión se lee en memoria en la pestaña de ThePower para realizar las mismas peticiones que el extractor manual.
- El token no se guarda, no se envía al gestor y no se incluye en los mensajes de la extensión.
- Los registros se transfieren a la pestaña del gestor y se guardan en el almacenamiento local del navegador.
- La extensión necesita `activeTab` y `scripting` para ejecutar la extracción tras la acción del usuario, y `tabs` para localizar la pestaña del gestor.

## Importante
El dominio de GitHub Pages está configurado para `oscarrenilla.github.io/gestor-notas`. Si publicas el gestor en otro dominio o ruta, actualiza `APP_URL` en `popup.js` y `host_permissions`/`content_scripts.matches` en `manifest.json`.

La extracción utiliza el endpoint observado en el extractor existente del proyecto (`api.thepowermba.com/api/challenges/...`). Es un endpoint interno de la plataforma, no una API pública documentada; podría cambiar y su uso está sujeto a las condiciones de ThePower.
