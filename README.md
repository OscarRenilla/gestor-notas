# 📊 Gestor de Notas Académicas

![HTML5](https://img.shields.io/badge/HTML5-E34F26?style=for-the-badge&logo=html5&logoColor=white)
![CSS3](https://img.shields.io/badge/CSS3-1572B6?style=for-the-badge&logo=css3&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)
![Client-Side](https://img.shields.io/badge/Storage-LocalStorage-4CAF50?style=for-the-badge)

Aplicación web interactiva y herramienta de extracción automática diseñada para exportar, analizar y visualizar calificaciones académicas desde la plataforma educativa **ThePower / Prometeo**. Permite transformar los registros de evaluaciones en un panel de control visual con métricas en tiempo real, filtros por asignatura y cálculo automático de medias.

---

## ✨ Características Principales

* **Extracción manual (`Script-Notas.js`):** Script de consola que consulta el endpoint utilizado actualmente por ThePower con la sesión activa y descarga un archivo JSON. Se conserva como alternativa.
* **Sincronización con extensión (`extension/`):** Extensión de Chrome que, tras una acción explícita del usuario, extrae las entregas de la pestaña activa de ThePower y las envía a la pestaña publicada del gestor.
* **Procesamiento local (`parser.js`):** Lectura e interpretación de archivos JSON/CSV directamente en el navegador, sin subir las notas a un backend.
* **Dashboard de Estadísticas:** Cálculo automático de nota media global, media por módulo/asignatura, total de entregas realizadas, pendientes y tasa de aprobados.
* **Filtrado y Búsqueda Dinámica:** Filtrado instantáneo por asignatura, estado de calificación (aprobado, suspenso, pendiente) y buscador por nombre de actividad.
* **Persistencia en el Navegador:** Almacenamiento automático en `localStorage` para conservar el historial cargado entre sesiones.
* **Interfaz Adaptable:** Diseño *responsive* con soporte de temas y visualización clara en escritorio y móvil.

---

## 🛠️ Estructura del Proyecto

```text
gestor-notas-main/
├── index.html        # Estructura principal de la interfaz web y paneles de métricas
├── styles.css        # Estilos, variables CSS, diseño responsive y modo oscuro
├── app.js            # Lógica de negocio, cálculo de estadísticas, filtros y DOM
├── parser.js         # Lectura, limpieza y normalización de archivos CSV
├── Script-Notas.js   # Extractor manual de respaldo
├── extension/       # Extensión Chrome para importar desde ThePower
│   ├── manifest.json
│   ├── popup.html
│   ├── popup.js
│   ├── content.js
│   └── README.md
└── README.md         # Documentación del proyecto
```

## Sincronización automática con Chrome

La carpeta `extension/` contiene una primera versión de la extensión para Chrome. Consulta [`extension/README.md`](extension/README.md) para instalarla en modo desarrollador y utilizarla con la página publicada en GitHub Pages.

La extensión utiliza el endpoint interno observado en el extractor anterior de ThePower. No es una API pública documentada y puede cambiar; comprueba las condiciones de uso de la plataforma. El token de sesión se utiliza temporalmente en la pestaña de ThePower y no se guarda ni se transmite a la aplicación.

La importación manual JSON/CSV continúa disponible como alternativa.

## Autor

- **Óscar Renilla Rodríguez** - [@OscarRenilla](https://github.com/OscarRenilla)
- **Prtfolio Web** - [PortfolioWeb](https://oscar-renilla-portfolio.vercel.app/)
