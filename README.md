# 📊 Gestor de Notas Académicas

![HTML5](https://img.shields.io/badge/HTML5-E34F26?style=for-the-badge&logo=html5&logoColor=white)
![CSS3](https://img.shields.io/badge/CSS3-1572B6?style=for-the-badge&logo=css3&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)
![Client-Side](https://img.shields.io/badge/Storage-LocalStorage-4CAF50?style=for-the-badge)

Aplicación web interactiva y herramienta de extracción automática diseñada para exportar, analizar y visualizar calificaciones académicas desde la plataforma educativa **ThePower / Prometeo**. Permite transformar los registros de evaluaciones en un panel de control visual con métricas en tiempo real, filtros por asignatura y cálculo automático de medias.

---

## ✨ Características Principales

*Instrucciones para añadir la extensión de chrome más adelante*

* **Arquitectura híbrida Web + Extensión (`extension/`):** La extensión de Chrome detecta plataformas compatibles abiertas (como ThePower / Prometeo), obtiene las entregas de la sesión activa y las sincroniza con la web en un clic (desde el botón **Sincronizar notas** del gestor o desde el popup de la extensión), sin copiar scripts ni importar CSV manualmente.
* **Actualización inteligente (`parser.js`):** Fusión incremental por identificador de entrega para actualizar calificaciones, estados, criterios y feedback manteniendo el historial en `localStorage`, además de lectura local de archivos JSON/CSV como respaldo.
* **Extractor manual de respaldo (`Script-Notas.js`):** Conservado como alternativa opcional desde consola para entornos donde no se instale la extensión.
* **Dashboard de Estadísticas:** Cálculo automático de nota media global, media por módulo/asignatura, total de entregas realizadas, pendientes y tasa de aprobados.
* **Filtrado y Búsqueda Dinámica:** Filtrado instantáneo por asignatura, estado de calificación (aprobado, suspenso, pendiente) y buscador por nombre de actividad.
* **Persistencia en el Navegador:** Almacenamiento automático en `localStorage` para conservar el historial cargado entre sesiones.
* **Interfaz Adaptable:** Diseño *responsive* con soporte de temas y visualización clara en escritorio y móvil.

---

## 🛠️ Estructura del Proyecto

```text
gestor-notas/
├── index.html          # Estructura principal de la interfaz web y paneles de métricas
├── styles.css          # Estilos, variables CSS, diseño responsive y modo oscuro
├── app.js              # Lógica de negocio, puente de sincronización, filtros y DOM
├── parser.js           # Lectura, normalización, fusión incremental y exportación CSV
├── Script-Notas.js     # Extractor manual de respaldo
├── extension/          # Extensión Chrome (Manifest V3) para sincronización en 1 clic
│   ├── manifest.json   # Permisos, hosts (GitHub Pages + localhost) y service worker
│   ├── platforms.js    # Registro de plataformas compatibles y extractores
│   ├── background.js   # Detección de pestañas, ejecución y entrega al gestor
│   ├── content.js      # Puente bidireccional entre la web y la extensión
│   ├── popup.html      # Interfaz emergente de estado y sincronización
│   ├── popup.js        # Control del popup y preferencia de auto-sync
│   └── README.md       # Guía de instalación y detalles de la extensión
├── tests/              # Pruebas automatizadas con node --test
└── README.md           # Documentación del proyecto
```

## Sincronización automática con Chrome

La carpeta `extension/` implementa la sincronización en un clic entre ThePower y el Gestor de Notas (tanto en GitHub Pages como en `localhost`). Consulta [`extension/README.md`](extension/README.md) para instalarla en modo desarrollador.

La extensión utiliza el endpoint interno observado en el extractor anterior de ThePower. No es una API pública documentada y puede cambiar; comprueba las condiciones de uso de la plataforma. El token de sesión se utiliza temporalmente en la pestaña de ThePower y no se guarda ni se transmite a la aplicación.

La importación manual JSON/CSV continúa disponible como alternativa. 

> [!IMPORTANT]
> **¿Por qué es importante añadir la extensión de Chrome?**
> Por motivos de seguridad del navegador (*Same-Origin Policy*), la web del Gestor de Notas no puede acceder directamente a tu sesión en las plataformas educativas. La extensión incluida en `extension/` actúa como puente seguro en tu propio navegador: detecta la plataforma abierta, lee únicamente las calificaciones accesibles para tu sesión (sin guardar ni enviar tu token) y te permite **sincronizar tus asignaturas y notas en un solo clic**, sin copiar scripts ni exportar archivos manualmente.

## Autor

- **Óscar Renilla Rodríguez** - [@OscarRenilla](https://github.com/OscarRenilla)
- **Prtfolio Web** - [PortfolioWeb](https://oscar-renilla-portfolio.vercel.app/)
