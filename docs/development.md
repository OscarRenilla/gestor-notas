# Documentación Técnica y Arquitectura

## 1. Principios de Diseño

- **JavaScript Vanilla (ES6 Modules):** Sin *frameworks*; compatible de forma nativa con navegadores modernos y con *build* de producción mediante Vite (`npm run build` → `dist/`).
- **Grafo de dependencias acíclico (DAG):** Ningún módulo importa de un nivel superior ni crea dependencias circulares.
- **Única fuente de verdad (`state.js`):** Todo el estado compartido en memoria reside en `state.js`.
- **Persistencia compatible (`storage.js`):** Centraliza `localStorage` respetando exactamente las claves y estructuras existentes.
- **Extensión desacoplada (`extension/`):** La extensión se comunica exclusivamente mediante `CustomEvent` en el DOM (`extension/content.js`), sin exponer tokens ni requerir acoplamiento interno con los módulos de la web.

---

## 2. Capas CSS (`assets/css/`)

`index.html` carga las hojas de estilo en orden estricto de cascada:

1. `base.css`: Variables CSS en `:root` (tema oscuro por defecto) y `[data-theme="light"]`, reset global, estabilidad de *scrollbar*, tipografía y clases utilitarias (`.hidden`, `.empty-state`, `.section-title`).
2. `layout.css`: Contenedor principal (`.container`), cabecera (`header`), menú desplegable de opciones (`.header-options-menu`), botón de ayuda y pie de página (`.app-footer`).
3. `components.css`: Botones, campos de formulario, *badges*, barras de progreso, *banner* de sincronización, modales generales y notificaciones *toast* (`.aulink-toast`).
4. `dashboard.css`: Barra de trimestres, panel editable de fechas, *dropzone*, guía de instalación, tarjetas KPI, tarjetas de asignaturas, barra de filtros y tabla de entregas.
5. `calendar.css`: Layout lateral + principal del calendario, mini calendario, *chips* de categoría, cabecera unificada, filtros avanzados colapsables, buscador desplegable, las 5 vistas (`month`, `year`, `week`, `day`, `agenda`), modales de creación/detalle/borrado y sus reglas *responsive*.
6. `notifications.css`: Botón, contador y panel desplegable de notificaciones con adaptación móvil/tablet.

---

## 3. Módulos JavaScript (`assets/js/`)

### Diagrama de dependencias

```text
app.js
 ├── state.js
 ├── parser.js
 ├── storage.js ──▶ state.js, parser.js
 ├── dashboard.js ──▶ state.js, parser.js, storage.js
 └── calendar/calendar.js
      ├── state.js
      ├── storage.js
      ├── calendar-navigation.js ──▶ state.js, calendar-render.js
      ├── calendar-render.js ──▶ state.js, calendar-utils.js, calendar-events.js
      └── calendar-events.js ──▶ state.js, parser.js, storage.js, calendar-utils.js
           └── calendar-utils.js
```

Para evitar ciclos entre `calendar-events.js` y `calendar-render.js`, `calendar.js` inyecta el *callback* `onCalendarChange: renderCalendar` al inicializar `initCalendarEvents(...)`.

### Responsabilidades por módulo

- **`assets/js/app.js`**
  - Orquesta el arranque (`init()`): restaura fechas de corte, inicializa dashboard y calendario, registra eventos globales y restaura la sesión guardada.
  - Gestiona el cambio entre la vista principal y la vista de calendario (`showCalendarView`, `showDashboardView`).
  - Coordina la comunicación con la extensión (`gestor-notas:ping`, `gestor-notas:request-sync`, `gestor-notas:extension-ready`, `gestor-notas:import`, `gestor-notas:sync-result`), el *banner* de estado y el modal de ayuda de instalación.
  - Gestiona atajos globales (`Escape`), cierre del menú de opciones y copia al portapapeles.

- **`assets/js/i18n.js`**: Sistema de internacionalización Español (`es`, predeterminado) / Inglés (`en`) con persistencia en `aulink_language`.
- **`assets/js/notifications.js`**: Centro de notificaciones persistente (`aulink_notifications_v1`), marcado como leído, borrado individual y deduplicación.
- **`assets/js/state.js`**
  - Define `DEFAULT_TERM_CUTOFFS`, `createDefaultCalendarFilters()`, `createDefaultCalendarAcademicFilters()`, `resetCalendarAcademicFiltersState()` y el objeto reactivo compartido `state`.

- **`assets/js/storage.js`**
  - Centraliza la lectura y escritura en `localStorage` con las claves originales:
    - `thepower_grades_data_v3`: `{ records, sourceName, date }`
    - `thepower_term_dates_v1`: `{ t1, t2, t3 }`
    - `aulink_calendar_events_v1`: lista de eventos manuales
    - `aulink_calendar_filters_v1`: filtros activos de categorías
  - Incluye `normalizeCalendarEvent()` para garantizar compatibilidad con eventos antiguos que pudieran carecer de `id`, `description` o tipo válido.

- **`assets/js/parser.js`**
  - `computeTerm(isoDate, cutoffs)`: clasifica entregas por trimestre según fechas de corte.
  - `normalizeRecord(raw, cutoffs)`: normaliza registros procedentes de JSON, CSV, extensiones y sesiones guardadas en `localStorage` (preservando tanto `Nota` como `NotaNum` al recargar).
  - `mergeRecords(existingRecords, incomingRecords)`: fusiona por `id` o clave alternativa `(Asignatura, Modulo, Tarea)` devolviendo estadísticas (`added`, `updated`, `unchanged`).
  - `parseCSV(text, cutoffs)` y `exportToCSV(records, filename)`.
  - Utilidades puras compartidas: `formatShortDate`, `formatDateTime`, `escapeHtml`.

- **`assets/js/dashboard.js`**
  - Renderiza tarjetas de asignaturas, KPIs, contadores por trimestre y tabla ordenable.
  - Gestiona los filtros del dashboard, lectura de archivos JSON/CSV (*drag & drop* e `<input type="file">`), recálculo de trimestres y modal de detalle/rúbrica (`openModal`, `closeModal`).

- **`assets/js/calendar/calendar.js`**
  - Carga eventos y filtros desde `storage.js` hacia `state` e inicializa `calendar-navigation.js` y `calendar-events.js`.

- **`assets/js/calendar/calendar-render.js`**
  - Renderiza el mini calendario lateral y las cinco vistas: `renderYearCalendar`, `renderMonthCalendar`, `renderWeekCalendar`, `renderDayCalendar` y `renderAgendaCalendar`.

- **`assets/js/calendar/calendar-navigation.js`**
  - Gestiona `changeCalendarPeriod`, `shiftMiniCalendarMonth`, `goToToday`, `setCalendarViewMode` y registra un único *listener* por control de navegación (corrigiendo el doble salto previo en el mini calendario).

- **`assets/js/calendar/calendar-events.js`**
  - Gestiona los filtros por categoría y filtros académicos del calendario, búsqueda global (`searchCalendarEvents`), detalles de entregas académicas (`showDeliveryDetails`) y CRUD completo de eventos manuales con confirmación de borrado.

- **`assets/js/calendar/calendar-utils.js`**
  - Constantes de días e iconos, claves de fecha locales (`getLocalDateKey`, `extractRecordDateKey`), formateo largo, normalización de texto sin diacríticos (`normalizeText`), generación de IDs y notificaciones `showToast`.

---

## 4. Extensión del Navegador (`extension/`)

- `manifest.json`: Manifest V3 con `background.type = "module"`, permisos `activeTab`, `scripting`, `tabs`, `storage`, `host_permissions` para ThePower, Vercel, GitHub Pages y `localhost`, y `optional_host_permissions` para instancias Moodle.
- `background.js`: Detecta pestañas compatibles, actualiza el *badge*, inyecta extractores en mundo `MAIN` mediante `chrome.scripting.executeScript` y entrega los registros a la web.
- `content.js`: Puente aislado entre la web y el *service worker* mediante `CustomEvent` y `chrome.runtime.sendMessage`.
- `platforms/index.js`: Registro `PLATFORMS` y utilidades `matchPlatformByUrl`, `isLikelyMoodleUrl`, `detectMoodleInPage`.
- `platforms/thepower.js` y `platforms/moodle.js`: Extractores autocontenidos por plataforma.
- `popup.html` y `popup.js`: Interfaz emergente para sincronización manual, autorización de Moodle y ajuste de *auto-sync*.
