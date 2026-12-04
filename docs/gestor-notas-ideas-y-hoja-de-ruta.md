# Gestor-notas --- Ideas, análisis de competencia y hoja de ruta

> Documento de referencia para conservar las ideas de evolución del
> proyecto **gestor-notas**.\
> Estado: diciembre de 2026.

## 1. Visión del proyecto

La idea es evolucionar **gestor-notas** hacia un agregador académico
multiplataforma: una aplicación web que reúna en un único lugar las
tareas, entregas, fechas, estados y calificaciones procedentes de
diferentes plataformas educativas.

El objetivo es que el estudiante no tenga que entrar en cada plataforma
por separado ni exportar archivos manualmente. Una extensión de
navegador detectaría la plataforma y sincronizaría la información con
gestor-notas.

### Flujo conceptual

1.  El estudiante instala la extensión.
2.  La extensión reconoce la plataforma educativa abierta.
3.  Un extractor específico obtiene los datos disponibles.
4.  Los datos se normalizan a un formato común.
5.  La extensión los sincroniza con gestor-notas.
6.  La aplicación muestra las actividades de todas las plataformas en un
    único espacio.

La aplicación debe evitar recopilar información innecesaria y no debe
almacenar contraseñas de las plataformas educativas.

## 2. Estado actual del proyecto

Según la revisión estática realizada del repositorio:

-   Existe una aplicación web de gestor-notas.
-   Existe una extensión de Chrome basada en Manifest V3.
-   La extensión contempla la sincronización con la aplicación web.
-   Hay extractores o lógica de integración para ThePower y Moodle.
-   Se contempla la importación de datos JSON y CSV.
-   La aplicación dispone de mecanismos para fusionar registros y evitar
    duplicados.
-   Existe una opción de sincronización automática.
-   Hay pruebas automatizadas relacionadas con la sincronización.

**Importante:** la revisión fue principalmente estática. La integración
con Moodle todavía debe probarse en una instalación real y no debe
considerarse validada hasta completar esas pruebas. La integración con
Google Classroom aún está pendiente de desarrollo.

## 3. Plataformas que se podrían integrar

### Prioridad inicial

  -----------------------------------------------------------------------
  Plataforma              Situación               Observaciones
  ----------------------- ----------------------- -----------------------
  ThePower                Implementada            Integración diferencial
                                                  del proyecto.

  Moodle                  Implementada, pendiente La estructura puede
                          de prueba real          variar según versión,
                                                  tema y configuración.

  Google Classroom        Pendiente               Puede requerir
                                                  extracción desde la web
                                                  o integración mediante
                                                  API oficial.

  Canvas LMS              Candidata               Dispone de API para
                                                  cursos, tareas y
                                                  entregas.

  Microsoft Teams for     Candidata               Microsoft Graph ofrece
  Education                                       recursos educativos,
                                                  sujetos a permisos.
  -----------------------------------------------------------------------

### Otras plataformas a investigar

-   Blackboard Learn.
-   D2L Brightspace.
-   Schoology.
-   Open edX.
-   ILIAS.
-   TalentLMS.
-   Educamos.
-   Alexia.
-   Clickedu.
-   Aules.

También se podrían estudiar plataformas de cursos online como Udemy,
Coursera y edX, aunque no todas funcionan como un LMS académico
tradicional ni ofrecen acceso sencillo a los datos del alumno.

**Precaución:** que una plataforma tenga una API no significa que
cualquier estudiante pueda utilizarla libremente. Hay que comprobar los
permisos, el tipo de cuenta, las restricciones institucionales y las
condiciones de uso.

## 4. Google Classroom: alternativas de integración

Google Classroom puede ser más complejo que Moodle por su interfaz
dinámica, la distribución de la información entre distintas vistas y los
mecanismos de autenticación y permisos de Google.

Se contemplan tres opciones:

### Opción A --- Extracción mediante la extensión

-   Crear un extractor específico para Classroom.
-   Analizar la información visible en las páginas de cursos y tareas.
-   Reutilizar la arquitectura de comunicación y sincronización
    existente.
-   Ventaja: no requiere inicialmente configurar un proyecto de Google
    Cloud.
-   Inconveniente: puede romperse si Google modifica la interfaz y no
    siempre estarán disponibles todos los datos.

### Opción B --- API oficial de Google Classroom

-   Utilizar Classroom API.
-   Configurar un proyecto en Google Cloud.
-   Implementar OAuth 2.0 y solicitar los permisos necesarios.
-   Consultar cursos, trabajos, entregas y calificaciones según los
    permisos concedidos.
-   Ventaja: datos estructurados y una integración potencialmente más
    robusta.
-   Inconveniente: configuración, autenticación, permisos y posibles
    restricciones institucionales.

### Opción C --- Sistema híbrido

Combinar la extensión y la API cuando resulte necesario. Ofrece
flexibilidad, pero aumenta la complejidad de desarrollo y mantenimiento.

**Recomendación inicial:** comenzar investigando la extracción mediante
extensión y validar qué información se puede obtener de forma fiable. Si
resulta insuficiente, evaluar la API oficial.

Documentación: https://developers.google.com/workspace/classroom

## 5. Competidores y productos similares

Existen aplicaciones que ya resuelven parte de esta necesidad. Conviene
estudiarlas antes de ampliar el desarrollo.

### StudentHub

Web: https://joinstudenthub.com/es

-   Agrega información académica y la presenta en un calendario.
-   Se orienta a estudiantes y dispone de aplicación móvil.
-   Se han anunciado integraciones con Canvas, Moodle, Microsoft Teams y
    Google Classroom, entre otras.
-   Incluye organización académica, notas, recordatorios y otras
    funciones.

Qué estudiar: calendario centralizado y seguimiento académico.

### Severn Planner

Web: https://www.severnplanner.com/es

-   Es uno de los competidores más cercanos a la idea de gestor-notas.
-   Ofrece extensión de navegador y herramientas de planificación.
-   Se han documentado conexiones con Canvas, Google Classroom y
    Schoology, además de integraciones mediante calendarios con otros
    sistemas.
-   Incluye tareas, calificaciones, planificación del estudio y
    estadísticas.

Qué estudiar: sincronización desde el navegador, gestión de tareas y
calificaciones.

### ClassTick

Chrome Web Store:
https://chromewebstore.google.com/detail/classtick-assignment-plan/afpdpgphelepajdkinifnoecnnnhhgnp

-   Extensión y organizador de tareas.
-   Se centra en plataformas como Moodle y Canvas.
-   Ayuda a reunir entregas y organizar fechas.

Qué estudiar: simplicidad de la extensión y experiencia de organización.

### Cinch

-   Organiza tareas y sesiones de estudio.
-   Se ha anunciado compatibilidad con varios LMS, entre ellos Moodle,
    Canvas, Blackboard y Brightspace.
-   Integra planificación con calendarios.

Qué estudiar: planificación del tiempo de estudio.

### Aluma

Web: https://aluma.fun/

-   Plataforma de apoyo al aprendizaje.
-   Anuncia integraciones con varios LMS, incluidos Classroom, Canvas,
    Moodle, Blackboard, Brightspace y Schoology.
-   Incorpora funciones de asistencia académica e IA.

Qué estudiar: arquitectura de conectores y posibles funciones
inteligentes.

> La información de compatibilidad y características procede de
> información pública consultada durante el análisis. Puede cambiar.
> Antes de tomar decisiones, comprobar las páginas oficiales, probar las
> aplicaciones y revisar sus condiciones y planes actuales.

## 6. Comparación y oportunidad de diferenciación

Los competidores ya cubren calendarios, tareas, recordatorios y
conexiones con LMS conocidos. Por tanto, gestor-notas no debería
diferenciarse únicamente por ofrecer otro listado de tareas.

La oportunidad más interesante es combinar:

1.  **Orientación al mercado español:** priorizar plataformas utilizadas
    por centros y academias de España.
2.  **Integración con ThePower:** conservar y reforzar una conexión que
    no se ha encontrado anunciada en los competidores revisados.
3.  **Sincronización sencilla:** reducir al mínimo la intervención del
    usuario; evitar copiar scripts, exportar CSV o importar manualmente.
4.  **Independencia de plataforma:** mostrar actividades de distintas
    fuentes con una estructura común.
5.  **Seguimiento académico:** reunir tareas, fechas, estados,
    calificaciones e historial.
6.  **Privacidad:** no almacenar contraseñas y limitar los datos
    recopilados a los estrictamente necesarios.

La integración con ThePower puede ser un elemento diferenciador, pero
conviene validar la demanda real y comprobar de forma periódica qué
plataformas ofrecen los competidores.

## 7. Arquitectura recomendada

Mantener una arquitectura modular con un extractor por plataforma:

``` text
extension/
├── content.js
├── background.js
└── platforms/
    ├── thepower.js
    ├── moodle.js
    ├── classroom.js
    ├── canvas.js
    └── teams.js
```

Cada extractor debería:

1.  Detectar si la página pertenece a su plataforma.
2.  Obtener únicamente la información necesaria y accesible.
3.  Transformarla a un modelo común.
4.  Entregar los datos al mecanismo de sincronización existente.

La aplicación web no debería necesitar conocer los detalles internos de
cada plataforma. Debería recibir registros normalizados.

### Modelo común orientativo

Cada actividad debería poder representar, cuando la fuente lo permita:

-   Plataforma de origen.
-   Identificador externo de la actividad.
-   Curso o asignatura.
-   Nombre de la tarea.
-   Descripción o instrucciones, si procede.
-   Fecha de entrega.
-   Estado (pendiente, entregada, calificada, etc.).
-   Calificación y nota máxima, si están disponibles.
-   Enlace a la actividad original.
-   Fecha de última sincronización.

Es importante conservar un identificador de origen para poder actualizar
una actividad existente sin crear duplicados.

## 8. Hoja de ruta propuesta

### Fase 1 --- Validar lo que ya existe

-   [ ] Probar ThePower de principio a fin.
-   [ ] Probar Moodle en una instalación real.
-   [ ] Verificar asignatura, tarea, fecha, estado y calificación.
-   [ ] Comprobar entregas pendientes y ya realizadas.
-   [ ] Comprobar actualización de actividades y prevención de
    duplicados.
-   [ ] Verificar la sincronización automática y manual.
-   [ ] Revisar errores y permisos de la extensión.

### Fase 2 --- Investigar la competencia

-   [ ] Instalar y probar Severn Planner.
-   [ ] Probar StudentHub.
-   [ ] Probar ClassTick.
-   [ ] Comparar qué información importan realmente.
-   [ ] Comparar cómo actualizan tareas y evitan duplicados.
-   [ ] Anotar funciones útiles y limitaciones.
-   [ ] Comprobar precios, planes y restricciones vigentes.

### Fase 3 --- Google Classroom

-   [ ] Investigar las páginas de cursos y tareas.
-   [ ] Crear un extractor experimental.
-   [ ] Probar qué datos se pueden obtener de forma fiable.
-   [ ] Evaluar si la extracción web es suficiente.
-   [ ] Si no lo es, estudiar Classroom API y OAuth 2.0.
-   [ ] Validar permisos y experiencia de conexión.

### Fase 4 --- Ampliar integraciones

Orden orientativo, sujeto a demanda y viabilidad técnica:

1.  Canvas.
2.  Microsoft Teams for Education.
3.  Blackboard.
4.  Brightspace.
5.  Schoology.
6.  Plataformas españolas seleccionadas tras investigar su acceso
    técnico.

### Fase 5 --- Diferenciación del producto

-   [ ] Mejorar el calendario unificado.
-   [ ] Añadir filtros por plataforma, curso, estado y fecha.
-   [ ] Incorporar historial de calificaciones.
-   [ ] Mostrar evolución académica.
-   [ ] Añadir recordatorios configurables.
-   [ ] Estudiar planificación de estudio.
-   [ ] Valorar funciones de IA solo cuando exista una necesidad clara.

## 9. Decisiones y principios que conviene mantener

-   No rehacer la arquitectura que ya funciona sin una razón técnica
    demostrada.
-   Añadir cada plataforma como módulo independiente.
-   Mantener un formato de datos común.
-   No asumir que una integración funciona hasta probarla con cuentas y
    cursos reales.
-   No guardar contraseñas de plataformas educativas.
-   Solicitar únicamente los permisos imprescindibles.
-   Respetar las condiciones de uso y las políticas de cada plataforma.
-   Priorizar la fiabilidad de la sincronización sobre la cantidad de
    integraciones.
-   Evitar desarrollar funcionalidades que ya estén suficientemente
    resueltas por otras herramientas, salvo que aporten una ventaja
    clara a los usuarios de gestor-notas.

## 10. Próxima acción recomendada

La siguiente tarea no debería ser añadir inmediatamente otra plataforma.

Primero:

1.  Validar Moodle y ThePower.
2.  Probar Severn Planner como competidor directo.
3.  Comparar su sincronización con la de gestor-notas.
4.  Documentar diferencias y oportunidades.
5.  Decidir si el siguiente desarrollo debe ser Google Classroom o
    Canvas.

**Objetivo final:** convertir gestor-notas en un agregador académico
sencillo, fiable y especialmente útil para estudiantes que utilizan
varias plataformas educativas, con una buena cobertura del ecosistema
español.

## 11. Nombre del proyecto 

**Aulink** 

Aula + Link

«Todo tu mundo académico, conectado».
- Corto y fácil de pronunciar en español e inglés.
- Transmite conexión entre plataformas.
- Tiene relación con la educación sin limitarse a las notas.
- Puede funcionar como marca de una aplicación tecnológica.
