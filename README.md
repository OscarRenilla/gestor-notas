# 📊 Aulink — Gestor de Notas Académicas

![HTML5](https://img.shields.io/badge/HTML5-E34F26?style=for-the-badge&logo=html5&logoColor=white)
![CSS3](https://img.shields.io/badge/CSS3-1572B6?style=for-the-badge&logo=css3&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)
![Client-Side](https://img.shields.io/badge/Storage-LocalStorage-4CAF50?style=for-the-badge)

Aplicación web interactiva (100 % *client-side*) y extensión de navegador Manifest V3 diseñadas para sincronizar, analizar y visualizar calificaciones y entregas académicas desde plataformas educativas como **ThePower / Prometeo** y **Moodle**, junto con un calendario académico integrado.

---

## ✨ Funcionalidades Principales

- **Sincronización en un clic con extensión (`extension/`):** Detecta pestañas abiertas compatibles (ThePower / Prometeo y Moodle), extrae entregas y calificaciones desde la sesión activa del navegador (sin almacenar contraseñas ni enviar tokens fuera de la pestaña) y las sincroniza con la aplicación web.
- **Fusión incremental e importación/exportación:** Actualiza notas, estados, rúbricas y *feedback* por identificador sin perder registros anteriores (`assets/js/parser.js`). Incluye carga manual de archivos `.json` / `.csv` (*drag & drop* o selector) y exportación a `.csv`.
- **Extractor manual de respaldo (`Script-Notas.js`):** Script opcional para ejecutar desde la consola del navegador en ThePower si no se instala la extensión.
- **Dashboard académico:**
  - Pestañas por trimestre con fechas de corte editables.
  - Indicadores KPI (media global, entregas totales, aprobadas, pendientes, nota máxima y mínima).
  - Tarjetas resumen interactivas por asignatura.
  - Buscador, filtros combinados y tabla ordenable con modal de rúbrica y *feedback*.
- **Calendario académico (`assets/js/calendar/`):**
  - Cinco vistas completas: **Año**, **Mes**, **Semana**, **Día** y **Agenda**.
  - Mini calendario lateral y navegación rápida con botón **Hoy**.
  - Creación, edición, consulta de detalles y eliminación confirmada de eventos manuales (Exámenes, Estudio, Personal, Recordatorios).
  - Visualización integrada de entregas académicas importadas, filtros por categoría/asignatura/estado/nota y búsqueda global.
- **Persistencia local:** Conservación de calificaciones, fechas de trimestres, eventos manuales y filtros en `localStorage`.
- **Soporte de variables CSS y temas:** Sistema centralizado de variables en `assets/css/base.css` (tema oscuro por defecto y definición preparada para tema claro `[data-theme="light"]`).

---

## 🛠️ Tecnologías Utilizadas

- **HTML5** semántico y accesible.
- **CSS3** modular con variables CSS, Grid, Flexbox y diseño *responsive*.
- **JavaScript Vanilla (ES6 Modules)** sin *frameworks* ni dependencias de compilación.
- **Chrome Extension Manifest V3** (`scripting`, `tabs`, `activeTab`, `storage`).
- **Node.js `node:test`** para pruebas unitarias y de integración.

---

## 📁 Estructura del Proyecto

```text
gestor-notas/
├── index.html                           # Punto de entrada HTML de la aplicación web
├── README.md                            # Documentación principal
├── Script-Notas.js                      # Extractor manual de respaldo para consola
│
├── assets/
│   ├── css/
│   │   ├── base.css                     # Variables CSS, temas, reset y tipografía
│   │   ├── layout.css                   # Contenedor principal, cabecera, menú y footer
│   │   ├── components.css               # Botones, formularios, badges, modales y toasts
│   │   ├── dashboard.css                # Onboarding, KPIs, asignaturas, filtros y tabla
│   │   └── calendar.css                 # Layout, mini calendario, 5 vistas y modales
│   │
│   ├── js/
│   │   ├── app.js                       # Inicialización, puente con extensión y eventos globales
│   │   ├── state.js                     # Estado centralizado compartido
│   │   ├── storage.js                   # Persistencia en localStorage y compatibilidad
│   │   ├── parser.js                    # Normalización, fusión incremental y CSV
│   │   ├── dashboard.js                 # Lógica del dashboard y modal de entregas
│   │   └── calendar/
│   │       ├── calendar.js              # Coordinación e inicialización del calendario
│   │       ├── calendar-render.js       # Renderizado de las 5 vistas y mini calendario
│   │       ├── calendar-navigation.js   # Navegación temporal y selector de vista
│   │       ├── calendar-events.js       # CRUD de eventos, filtros, búsqueda y detalles
│   │       └── calendar-utils.js        # Utilidades de fechas, constantes y toasts
│   │
│   └── images/                          # Recursos gráficos de marca e iconos
│
├── extension/                           # Extensión de navegador (Manifest V3)
│   ├── manifest.json                    # Permisos, hosts y service worker
│   ├── background.js                    # Detección de pestañas y entrega de datos
│   ├── content.js                       # Puente bidireccional web <-> extensión
│   ├── popup.html                       # Interfaz emergente de la extensión
│   ├── popup.js                         # Control del popup y auto-sync
│   ├── README.md                        # Guía rápida de la extensión
│   └── platforms/
│       ├── index.js                     # Registro de plataformas y detección de URLs
│       ├── thepower.js                  # Extractor de ThePower / Prometeo
│       └── moodle.js                    # Extractor de Moodle (3.x / 4.x)
│
├── docs/
│   ├── installation.md                  # Guía de instalación, uso local y GitHub Pages
│   ├── development.md                   # Arquitectura modular y dependencias técnicas
│   └── gestor-notas-ideas-y-hoja-de-ruta.md
│
└── tests/
    └── sync.test.mjs                    # Batería de pruebas con node --test
```

---

## 🚀 Instalación y Ejecución Local

La aplicación utiliza módulos ES6 (`<script type="module">`), por lo que en local debe servirse mediante HTTP (no abriendo `index.html` con `file://`).

```bash
# Clonar el repositorio
git clone https://github.com/OscarRenilla/gestor-notas.git
cd gestor-notas

# Servir en local (cualquiera de las siguientes opciones)
npx serve .
# o con Python:
python -m http.server 8080
```

Luego abre `http://localhost:8080` (o el puerto indicado) en tu navegador.

Para instalar la extensión en Chrome y configurar entornos locales o despliegue estático, consulta:
- [Guía de instalación y despliegue](docs/installation.md)
- [Documentación técnica de arquitectura](docs/development.md)

---

## 🧩 Configuración de la Extensión

1. Abre `chrome://extensions` en Google Chrome o navegador Chromium.
2. Activa **Modo de desarrollador**.
3. Pulsa **Cargar descomprimida** y selecciona la carpeta `extension/`.
4. Recarga la pestaña de Gestor de Notas para activar el puente (`extension/content.js`).

> [!IMPORTANT]
> Por seguridad del navegador (*Same-Origin Policy*), la web no accede directamente a tu sesión en plataformas educativas. La extensión lee únicamente los datos de tu sesión dentro de la propia pestaña, sin almacenar contraseñas ni transmitir tokens.

---

## 🌐 Despliegue en GitHub Pages

1. Sube el repositorio a GitHub.
2. Ve a **Settings → Pages**.
3. En **Build and deployment**, selecciona **Deploy from a branch**, rama `main` y carpeta `/ (root)`.
4. Todas las rutas de CSS, JS e imágenes son relativas desde la raíz publicada, por lo que funciona sin *backend* ni paso de compilación.

---

## 🧪 Pruebas Automatizadas

```bash
node --test tests/sync.test.mjs
```

---

## 👤 Autor

- **Óscar Renilla Rodríguez** — [@OscarRenilla](https://github.com/OscarRenilla)
- **Portfolio Web** — [oscar-renilla-portfolio.vercel.app](https://oscar-renilla-portfolio.vercel.app/)
