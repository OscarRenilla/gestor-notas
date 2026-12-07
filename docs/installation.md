# Guía de Instalación, Extensión y Despliegue

## 1. Requisitos

- Navegador moderno compatible con módulos ES6 (Chrome, Edge, Firefox, Brave).
- Para sincronización automática: Google Chrome o navegador basado en Chromium compatible con **Manifest V3**.
- Para pruebas automatizadas o servidor estático local: **Node.js 18+** (opcional).

---

## 2. Ejecución en Local

Debido a las restricciones CORS del navegador sobre `<script type="module">`, la aplicación debe servirse a través de un servidor HTTP local y no directamente con `file:///`.

### Opción A — Python
```bash
python -m http.server 8080
```
Abre `http://localhost:8080/` en el navegador.

### Opción B — Node.js
```bash
npx serve . -l 8080
```
Abre `http://127.0.0.1:8080/` o `http://localhost:8080/`.

---

## 3. Instalación de la Extensión (Chrome / Chromium)

1. Descarga o clona el repositorio en una carpeta fija de tu equipo (no la elimines tras cargar la extensión).
2. Abre una pestaña en Chrome y accede a `chrome://extensions`.
3. Activa el interruptor **Modo de desarrollador** en la esquina superior derecha.
4. Haz clic en **Cargar descomprimida** y selecciona la carpeta `extension/` dentro de `gestor-notas/`.
5. Verifica que aparece **Gestor de Notas - Sync** habilitada.
6. Abre o recarga el Gestor de Notas (`localhost`, GitHub Pages o Vercel): la insignia de estado pasará de naranja a azul o verde cuando detecte una plataforma compatible abierta.

### Uso con Moodle en dominios personalizados

1. Inicia sesión en tu instancia de Moodle.
2. Haz clic en el icono de la extensión en la barra de Chrome.
3. Si Moodle se detecta automáticamente o tras pulsar **Detectar Moodle en esta pestaña**, puedes sincronizar desde el popup o pulsar **Autorizar este Moodle (1 clic desde web)** para otorgar permiso de origen opcional (`optional_host_permissions`) y permitir la sincronización directa desde la web.

---

## 4. Despliegue en GitHub Pages

1. Asegúrate de que el repositorio esté publicado en GitHub.
2. En el repositorio, entra en **Settings → Pages**.
3. Configura:
   - **Source**: *Deploy from a branch*
   - **Branch**: `main` (o la rama de publicación elegida)
   - **Folder**: `/ (root)`
4. Guarda los cambios. GitHub Pages publicará `index.html` y resolverá todas las rutas relativas (`assets/css/...`, `assets/js/...`, `assets/images/...`) sin necesidad de *backend* ni herramientas de *build*.

### Compatibilidad de la extensión con GitHub Pages y Vercel

El archivo `extension/manifest.json` incluye permisos y `content_scripts` para:
- `https://gestor-notas-teal.vercel.app/*`
- `https://oscarrenilla.github.io/gestor-notas/*`
- `http://localhost/*`
- `http://127.0.0.1/*`

Si despliegas un *fork* bajo otro usuario u otra URL de GitHub Pages, añade tu URL en `host_permissions` y `content_scripts[0].matches` dentro de `extension/manifest.json` y en `APP_URL_PATTERNS` dentro de `extension/background.js`, y recarga la extensión en `chrome://extensions`.
