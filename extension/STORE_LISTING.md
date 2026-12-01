# Guía para publicar en Chrome Web Store

## 1. Generar el paquete `.zip` listo para la tienda
Ejecuta desde la raíz del repositorio:

```bash
node scripts/package-extension.mjs
```

Esto crea `dist/gestor-notas-extension-v1.1.0.zip` únicamente con los archivos de producción de la extensión (iconos, scripts y un `manifest.json` sin `localhost` ni `127.0.0.1`).

> **Importante antes de enviar a revisión:** Asegúrate de fusionar/desplegar la rama actual en GitHub Pages para que `https://oscarrenilla.github.io/gestor-notas/privacy.html` esté accesible públicamente antes de enviar la extensión a revisión.

---

## 2. Cuenta de desarrollador
1. Entra en [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole).
2. Regístrate como desarrollador (pago único de **\$5 USD** con tarjeta).
3. Pulsa **Nuevo elemento** y sube `dist/gestor-notas-extension-v1.1.0.zip`.

---

## 3. Textos para la ficha de la tienda (Store Listing)

- **Nombre:** `Gestor de Notas - Sync`
- **Resumen (máx. 132 caracteres):**
  `Sincroniza en un clic tus entregas, calificaciones y rúbricas desde ThePower hacia tu Gestor de Notas.`
- **Descripción:**
  ```text
  Gestor de Notas - Sync conecta tu sesión en plataformas educativas compatibles (como ThePower / Prometeo) con la aplicación web Gestor de Notas en un solo clic, evitando exportar archivos manualmente.

  Funciones principales:
  • Detección automática cuando tienes una pestaña compatible abierta.
  • Sincronización en un clic desde el icono de la extensión o directamente desde el Gestor de Notas.
  • Actualización incremental de asignaturas, calificaciones, rúbricas y comentarios del profesor.
  • Opción de sincronización automática al abrir el Gestor de Notas.

  Privacidad:
  El token de sesión se utiliza únicamente en memoria dentro de la pestaña de la plataforma educativa. No se almacena ni se envía a ningún servidor externo; tus notas se guardan exclusivamente en tu navegador.
  ```
- **Categoría:** Educación o Productividad (`Productivity` / `Education`)
- **Idioma:** Español
- **URL de página principal:** `https://oscarrenilla.github.io/gestor-notas/`
- **URL de política de privacidad:** `https://oscarrenilla.github.io/gestor-notas/privacy.html`

---

## 4. Justificación de permisos (pestaña Privacy)

- **Propósito único (Single Purpose):**
  `Detectar la plataforma educativa compatible abierta por el usuario, leer sus entregas y calificaciones autorizadas bajo su propia sesión y transferirlas localmente al Gestor de Notas.`
- **Permiso `scripting`:**
  `Necesario para ejecutar la lectura de entregas en la pestaña abierta de https://*.thepowermba.com/* cuando el usuario solicita sincronizar.`
- **Permiso `storage`:**
  `Se utiliza únicamente para almacenar de forma local en chrome.storage.local la preferencia de sincronización automática, la fecha/conteo de la última sincronización y transferencias temporales cuando se abre la pestaña del gestor.`
- **Permisos de host (`https://*.thepowermba.com/*`, `https://oscarrenilla.github.io/gestor-notas/*`):**
  `Limitados estrictamente a la plataforma educativa compatible (para obtener las entregas de la sesión activa del usuario) y a la aplicación web del Gestor de Notas (para entregar los datos sincronizados).`
- **¿Usa código remoto?** `No` (todo el código se incluye en el paquete de la extensión).
- **Uso de datos:** Declara que no se recopilan datos en servidores propios ni se venden/transfieren a terceros; los datos académicos permanecen en el dispositivo del usuario.

---

## 5. Recursos gráficos necesarios para subir
- **Icono de tienda (128x128 px):** ya incluido en `extension/icons/icon128.png`.
- **Capturas de pantalla (mínimo 1, recomendado 2 o 3 en `1280x800` o `640x400`):**
  1. Dashboard del Gestor de Notas mostrando las tarjetas de asignaturas y el botón **Sincronizar notas**.
  2. Popup de la extensión detectando ThePower listo para sincronizar.

---

## 6. Visibilidad recomendada
- **Pública:** cualquiera podrá encontrarla e instalarla desde la Chrome Web Store.
- **No listada (Unlisted):** solo accesible mediante el enlace directo que pongas en tu web o repositorio (ideal si solo la quieres para ti y tus compañeros).
